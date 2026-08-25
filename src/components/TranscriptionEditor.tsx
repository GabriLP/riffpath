import { useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, Check, ChevronRight, Download, ExternalLink, FileCheck2, FileSearch, Grid2X2, Headphones, Layers3, MousePointer2, Plus, Scissors, Search, ShieldCheck, Trash2 } from 'lucide-react'
import type { SongAnalysisState, TranscribedNote } from '../analysis/types'
import { lessonFromTranscription, type Lesson } from '../domain/lesson'
import { tonePresets, type TonePresetId, type ToneSuggestion } from '../domain/tone'
import { GUITAR_TECHNIQUES, techniqueCopy, type GuitarTechnique } from '../domain/guitarTechnique'
import {
  beatToSeconds,
  beatsToDuration,
  durationToBeats,
  earliestPlayableSecond,
  gridLabel,
  notesInSection,
  secondsToBeat,
  type BeatGrid,
} from '../domain/transcriptionEditing'
import {
  SONG_SECTION_KINDS,
  resolveSongSection,
  sectionKindLabel,
  suggestSongSectionsFromReference,
  validateSongSections,
  type NamedSongSection,
  type SectionBars,
  type SongSectionKind,
} from '../domain/songSections'
import { buildFingeringPreferences, readTranscriptionCorrections, recordTranscriptionCorrections } from '../domain/transcriptionLearning'
import { applyReferenceConsensus, compareWithReference, compareWithReferences, parseMusicXmlReferences, selectBestReferenceSource, type ReferenceSetComparison, type ReferenceTab, type ReferenceTabSource } from '../analysis/referenceTab'
import { buildTabReferenceLinks } from '../domain/songSources'
import { songCatalog } from '../domain/songCatalog'
import { matchSongFile } from '../domain/songFileMatching'
import { parseGuitarProReferences } from '../analysis/guitarProTab'
import { parseMidiReferences } from '../analysis/midiTab'
import { ScreenshotTabImporter } from './ScreenshotTabImporter'
import { optimizeTabWithNativeCore } from '../analysis/nativeTabOptimizer'

type Props = {
  state: SongAnalysisState
  onCreateLessons: (lessons: Lesson[]) => void | Promise<void>
  onSuggestTone: (startSeconds: number, endSeconds: number) => ToneSuggestion | null
}

export function TranscriptionEditor({ state, onCreateLessons, onSuggestTone }: Props) {
  const referenceInputRef = useRef<HTMLInputElement>(null)
  const evidenceAudioRef = useRef<HTMLAudioElement>(null)
  const automaticReferenceQueryRef = useRef('')
  const onlineSearchSequenceRef = useRef(0)
  const initialBpm = state.metadata?.estimatedBpm ?? 90
  const [notes, setNotes] = useState<TranscribedNote[]>(state.notes)
  const [selected, setSelected] = useState(0)
  const [title, setTitle] = useState(() => cleanTitle(state.metadata?.name ?? 'Brano importato'))
  const [bpm, setBpm] = useState(initialBpm)
  const [sections, setSections] = useState<NamedSongSection[]>(() => [initialSection(state.notes)])
  const [selectedSectionId, setSelectedSectionId] = useState(() => initialSection(state.notes).id)
  const [grid, setGrid] = useState<BeatGrid>(.5)
  const [saving, setSaving] = useState(false)
  const [manualTones, setManualTones] = useState<Record<string, TonePresetId>>({})
  const [saveError, setSaveError] = useState<string | null>(null)
  const [reference, setReference] = useState<{ name: string; tab: ReferenceTab } | null>(null)
  const [referenceSources, setReferenceSources] = useState<ReferenceTabSource[]>([])
  const [referenceError, setReferenceError] = useState<string | null>(null)
  const [referenceSearchBusy, setReferenceSearchBusy] = useState(false)
  const [referenceSearchInfo, setReferenceSearchInfo] = useState<string | null>(null)
  const [onlineReferences, setOnlineReferences] = useState<OnlineTabCandidate[]>([])
  const [archiveReferences, setArchiveReferences] = useState<ArchiveTabCandidate[]>([])
  const [archiveDownloading, setArchiveDownloading] = useState<string | null>(null)
  const [onlineSearchBusy, setOnlineSearchBusy] = useState(false)
  const [onlineSearchError, setOnlineSearchError] = useState<string | null>(null)
  const [referenceQuery, setReferenceQuery] = useState(() => cleanTitle(state.metadata?.name ?? ''))
  const [referenceIdentityInfo, setReferenceIdentityInfo] = useState<string | null>(null)
  const [screenshotImportOpen, setScreenshotImportOpen] = useState(false)
  const [confirmedNotes, setConfirmedNotes] = useState<Set<string>>(() => new Set())
  const songDuration = state.metadata?.durationSeconds ?? 0
  const resolvedSections = useMemo(() => sections.map((item) => resolveSongSection(item, bpm, songDuration)), [bpm, sections, songDuration])
  const selectedSection = sections.find((item) => item.id === selectedSectionId) ?? sections[0] ?? initialSection(state.notes)
  const section = resolvedSections.find((item) => item.id === selectedSection?.id) ?? resolveSongSection(initialSection(state.notes), bpm, songDuration)
  const sectionBars = selectedSection?.bars ?? 4
  const validation = useMemo(() => validateSongSections(sections, bpm, songDuration), [bpm, sections, songDuration])
  const indexedSectionNotes = useMemo(() => notes
    .map((note, originalIndex) => ({ note, originalIndex }))
    .filter(({ note }) => notesInSection([note], section).length > 0)
    .filter(({ note }) => secondsToBeat(note.startTimeSeconds, section.startSeconds, bpm, grid) < sectionBars * 4),
  [bpm, grid, notes, section, sectionBars])
  const playable = indexedSectionNotes.filter(({ note }) => note.string !== null && note.fret !== null)
  const reviewCount = playable.filter(({ note }) => (note.confidence ?? 1) < .55 || (note.reviewReasons?.length ?? 0) > 0).length
  const current = notes[selected] ?? null
  const preview = playable.slice(0, 64)
  const sectionDuration = Math.max(.001, section.endSeconds - section.startSeconds)
  const maxStart = Math.max(0, songDuration - sectionDuration)
  const sectionTone = onSuggestTone(section.startSeconds, section.endSeconds) ?? state.toneSuggestion
  const tonePreset = manualTones[selectedSection.id] ?? sectionTone?.preset ?? 'clean'
  const activeReferences = referenceSources.length ? referenceSources : reference ? [reference] : []
  const referenceSetComparison = useMemo<ReferenceSetComparison | null>(() => compareWithReferences(notes, activeReferences), [activeReferences, notes])
  const referenceComparison = referenceSetComparison?.primary ?? null
  const referenceLinks = useMemo(() => referenceIdentityInfo ? buildTabReferenceLinks(referenceQuery, '') : [], [referenceIdentityInfo, referenceQuery])
  const verification = useMemo(() => {
    const mapped = notes.filter((note) => note.string !== null && note.fret !== null)
    const averageConfidence = mapped.length ? mapped.reduce((sum, note) => sum + (note.confidence ?? .5), 0) / mapped.length : 0
    const needsReview = mapped.filter((note) => ((note.confidence ?? 1) < .55 || note.reviewReasons?.length) && !confirmedNotes.has(noteKey(note)))
    const confirmed = mapped.filter((note) => confirmedNotes.has(noteKey(note))).length
    const mappingRatio = notes.length ? mapped.length / notes.length : 0
    const reviewRatio = mapped.length ? 1 - needsReview.length / mapped.length : 0
    const manualRatio = mapped.length ? confirmed / mapped.length : 0
    // A source is trustworthy only when pitch agreement, temporal coverage and
    // monotonic timing all agree. Pitch-only matches are useful suggestions,
    // never enough to train the model.
    const externalRatio = referenceSetComparison
      ? Math.min(referenceSetComparison.primary.agreement, referenceSetComparison.primary.coverage, referenceSetComparison.primary.timingAgreement, referenceSetComparison.consensusCoverage)
      : 0
    const score = Math.round(averageConfidence * 30 + mappingRatio * 20 + reviewRatio * 15 + manualRatio * 15 + externalRatio * 20)
    const verified = mapped.length > 0 && needsReview.length === 0 && (manualRatio === 1 || externalRatio >= .9)
    return { averageConfidence, mapped: mapped.length, needsReview, confirmed, score, externalRatio, status: verified ? 'verified' as const : score >= 55 ? 'review' as const : 'draft' as const }
  }, [confirmedNotes, notes, referenceSetComparison])

  useEffect(() => {
    setNotes(state.notes)
    const next = state.notes.findIndex((note) => note.string !== null && note.fret !== null)
    const first = initialSection(state.notes)
    setSelected(Math.max(0, next))
    setSections([first])
    setSelectedSectionId(first.id)
    setReference(null)
    setReferenceSources([])
    setReferenceError(null)
    setReferenceSearchInfo(null)
    setOnlineReferences([])
    setArchiveReferences([])
    setArchiveDownloading(null)
    setOnlineSearchError(null)
    setReferenceQuery(cleanTitle(state.metadata?.name ?? ''))
    setReferenceIdentityInfo(null)
    onlineSearchSequenceRef.current += 1
    setConfirmedNotes(new Set())
  }, [state.notes])

  const adoptReferenceSections = (source: ReferenceTabSource | null) => {
    if (!source?.tab.sections?.length || !isUntouchedInitialMap(sections, state.notes)) return
    const comparison = compareWithReference(notes, source.tab)
    const suggestions = suggestSongSectionsFromReference(source.tab, comparison, notes, bpm, songDuration)
    if (!suggestions.length) return
    setSections(suggestions)
    setSelectedSectionId(suggestions[0].id)
  }

  const loadReferenceEntries = async (entries: Array<{ name: string; xml: string }>, merge = false) => {
    if (!entries.length) return 0
    setReferenceError(null)
    const parsed = entries.map((entry) => {
      try {
        return selectBestReferenceSource(notes, parseMusicXmlReferences(entry.xml, entry.name))
          ?? { name: entry.name, error: 'Nessuna traccia con note leggibili.' }
      } catch (error) {
        return { name: entry.name, error: error instanceof Error ? error.message : 'Tablatura non leggibile.' }
      }
    })
    const valid = parsed.filter((item): item is ReferenceTabSource => 'tab' in item)
    const invalid = parsed.filter((item): item is { name: string; error: string } => 'error' in item)
    setReferenceSources((previous) => merge ? dedupeReferenceSources([...previous, ...valid]) : valid)
    setReference((previous) => merge ? previous ?? valid[0] ?? null : valid[0] ?? null)
    if (!merge || !reference) adoptReferenceSections(selectBestReferenceSource(notes, valid))
    if (invalid.length) setReferenceError(`Ignorati ${invalid.length} file: ${invalid.map(({ name, error }) => `${name}: ${error}`).join(' · ')}`)
    else if (!valid.length) setReferenceError('Nessuna tablatura MusicXML leggibile.')
    return valid.length
  }

  const loadReferences = async (files: File[]) => {
    if (!files.length) return
    const xmlFiles = files.filter((file) => /\.(?:musicxml|xml)$/i.test(file.name))
    const guitarProFiles = files.filter((file) => /\.(?:gp3|gp4|gp5|gpx|gp)$/i.test(file.name))
    const midiFiles = files.filter((file) => /\.(?:mid|midi)$/i.test(file.name))
    const entries = await Promise.all(xmlFiles.map(async (file) => ({ name: file.name, xml: await file.text() })))
    const xmlCount = entries.length ? await loadReferenceEntries(entries) : 0
    const guitarProSources: ReferenceTabSource[] = []
    const guitarProErrors: string[] = []
    for (const file of guitarProFiles) {
      try {
        const tracks = await parseGuitarProReferences(await file.arrayBuffer(), file.name)
        const best = selectBestReferenceSource(notes, tracks)
        if (best) guitarProSources.push(best)
        else guitarProErrors.push(`${file.name}: nessuna traccia chitarra`)
      } catch (error) {
        guitarProErrors.push(`${file.name}: ${error instanceof Error ? error.message : 'formato non leggibile'}`)
      }
    }
    const midiSources: ReferenceTabSource[] = []
    for (const file of midiFiles) {
      try {
        const best = selectBestReferenceSource(notes, parseMidiReferences(await file.arrayBuffer(), file.name))
        if (best) midiSources.push(best)
        else guitarProErrors.push(`${file.name}: nessuna traccia con note`)
      } catch (error) {
        guitarProErrors.push(`${file.name}: ${error instanceof Error ? error.message : 'formato non leggibile'}`)
      }
    }
    const semanticSources = [...guitarProSources, ...midiSources]
    if (semanticSources.length) {
      setReferenceSources((previous) => dedupeReferenceSources([...(xmlCount ? previous : []), ...semanticSources]))
      setReference((previous) => xmlCount ? previous ?? semanticSources[0] : semanticSources[0])
      adoptReferenceSections(selectBestReferenceSource(notes, semanticSources))
    }
    if (guitarProErrors.length) setReferenceError(`Ignorati ${guitarProErrors.length} file · ${guitarProErrors.join(' · ')}`)
    if (!xmlCount && !semanticSources.length && !guitarProErrors.length) setReferenceError('Formato non supportato. Usa MusicXML, Guitar Pro 3–8 o MIDI.')
  }

  const addScreenshotReference = (source: ReferenceTabSource) => {
    setReferenceSources((previous) => dedupeReferenceSources([...previous, source]))
    setReference((previous) => previous ?? source)
    setReferenceError(null)
  }

  const discoverReferences = async () => {
    if (!window.riffPath?.findMusicXml) {
      setReferenceError('La ricerca automatica richiede la versione desktop di RiffPath.')
      return
    }
    setReferenceSearchBusy(true)
    setReferenceSearchInfo(null)
    setReferenceError(null)
    try {
      const root = localStorage.getItem('riffpath-musicxml-root') ?? undefined
      const result = await window.riffPath.findMusicXml({ query: title, root })
      if (result.cancelled) return
      if (result.root) localStorage.setItem('riffpath-musicxml-root', result.root)
      if (!result.files.length) {
        setReferenceError('Nessun MusicXML trovato nella cartella delle fonti. Metti qui le tab esportate legalmente e riprova.')
        return
      }
      const loaded = await loadReferenceEntries(result.files)
      setReferenceSearchInfo(`${loaded} fonti leggibili · cartella riutilizzata automaticamente`)
    } catch (error) {
      setReferenceError(error instanceof Error ? error.message : 'Ricerca MusicXML non riuscita.')
    } finally {
      setReferenceSearchBusy(false)
    }
  }

  const applyReferenceEvidence = async () => {
    if (!referenceSetComparison) return
    const evidence = referenceSetComparison.consensusMatches.map((match) => ({
      noteIndex: match.audioIndex,
      string: match.string,
      fret: match.fret,
      weight: 1 + match.votes / Math.max(1, referenceSetComparison.sources.length) * 2,
      source: match.sourceIndices.map((index) => referenceSetComparison.sources[index]?.name).filter(Boolean).join(' + '),
    }))
    const preferences = buildFingeringPreferences(readTranscriptionCorrections(localStorage))
    const optimized = await optimizeTabWithNativeCore(notes, preferences, evidence)
    setNotes(optimized ?? applyReferenceConsensus(notes, referenceSetComparison))
  }

  const openReferencePicker = () => {
    referenceInputRef.current?.click()
  }

  const runOnlineSearch = async (query: string) => {
    const normalizedQuery = query.trim()
    if (!window.riffPath?.searchOnlineTabs || normalizedQuery.length < 3) return
    const sequence = ++onlineSearchSequenceRef.current
    setOnlineSearchBusy(true)
    setOnlineSearchError(null)
    try {
      const [results, archive] = await Promise.all([
        window.riffPath.searchOnlineTabs(normalizedQuery),
        window.riffPath.searchArchiveTabs?.(normalizedQuery).catch(() => [] as ArchiveTabCandidate[]) ?? Promise.resolve([] as ArchiveTabCandidate[]),
      ])
      if (sequence !== onlineSearchSequenceRef.current) return
      setOnlineReferences(results)
      setArchiveReferences(archive)
      if (!results.length && !archive.length) setOnlineSearchError('Nessuna tablatura con artista e titolo esattamente coincidenti. Nessun risultato parziale è stato mostrato.')
    } catch (error) {
      if (sequence === onlineSearchSequenceRef.current) setOnlineSearchError(error instanceof Error ? error.message : 'Ricerca online non riuscita.')
    } finally {
      if (sequence === onlineSearchSequenceRef.current) setOnlineSearchBusy(false)
    }
  }

  const downloadArchiveReference = async (candidate: ArchiveTabCandidate) => {
    const file = candidate.files[0]
    if (!file || !window.riffPath?.downloadArchiveTab) return
    setArchiveDownloading(candidate.identifier)
    setReferenceError(null)
    try {
      const result = await window.riffPath.downloadArchiveTab({ identifier: candidate.identifier, fileName: file.name })
      await loadReferences([new File([result.bytes], result.name, { type: result.mimeType })])
      setReferenceSearchInfo(`Importata da Internet Archive · ${result.provenance.creator} · licenza e provenienza verificate`)
    } catch (error) {
      setReferenceError(error instanceof Error ? error.message : 'Download della tablatura non riuscito.')
    } finally {
      setArchiveDownloading(null)
    }
  }

  const searchManualIdentity = () => {
    setReferenceIdentityInfo('Identità inserita manualmente · verifica artista e titolo')
    void runOnlineSearch(referenceQuery)
  }

  useEffect(() => {
    const rawQuery = state.identity?.artist && state.identity.title ? `${state.identity.artist} - ${state.identity.title}` : cleanTitle(state.metadata?.name ?? title)
    const key = `${rawQuery}:${state.metadata?.sizeBytes ?? 0}`
    const bridge = window.riffPath
    if (!bridge || rawQuery.length < 2 || automaticReferenceQueryRef.current === key) return
    automaticReferenceQueryRef.current = key
    let cancelled = false
    void (async () => {
      const identified = state.identity?.artist && state.identity.title && state.identity.confidence >= .68 ? state.identity : null
      const catalogMatch = identified ? null : matchSongFile(state.metadata?.name ?? rawQuery, songCatalog)
      let identity: { artist: string; title: string; source: string } | null = identified
        ? { artist: identified.artist!, title: identified.title!, source: `${identified.recordingMbid ? 'Chromaprint / MusicBrainz' : 'tag e catalogo locale'} · ${Math.round(identified.confidence * 100)}%${identified.status === 'needs-confirmation' ? ' · da confermare' : ''}` }
        : catalogMatch
        ? { artist: catalogMatch.song.artist, title: catalogMatch.song.title, source: `catalogo RiffPath · ${catalogMatch.confidence}` }
        : null

      if (!identity) {
        try {
          const candidates = (await bridge.searchMusicBrainz(rawQuery))
            .filter((candidate) => !candidate.alternateVersion && candidate.albumLikely && candidate.identityConfidence >= .82)
          const first = candidates[0]
          const competing = candidates.find((candidate) => candidate.artist.toLowerCase() !== first?.artist.toLowerCase() || candidate.title.toLowerCase() !== first?.title.toLowerCase())
          if (first && (!competing || first.identityConfidence - competing.identityConfidence >= .06)) {
            identity = { artist: first.artist, title: first.title, source: `MusicBrainz · ${Math.round(first.identityConfidence * 100)}%` }
          }
        } catch { /* manual identity remains available */ }
      }

      if (cancelled) return
      if (!identity) {
        setOnlineReferences([])
        setReferenceIdentityInfo(null)
        setOnlineSearchError('Identità del brano non abbastanza certa. Inserisci “Artista - Titolo” e avvia la ricerca esatta.')
        return
      }

      const query = `${identity.artist} - ${identity.title}`
      setReferenceQuery(query)
      setReferenceIdentityInfo(`Identità confermata · ${identity.source}`)
      await runOnlineSearch(query)

      const root = localStorage.getItem('riffpath-musicxml-root')
      if (cancelled || !root) return
      try {
        const result = await bridge.findMusicXml({ query, root })
        if (cancelled || result.cancelled || !result.files.length) return
        const loaded = await loadReferenceEntries(result.files, true)
        if (!cancelled && loaded) setReferenceSearchInfo(`${loaded} MusicXML locali caricati automaticamente`)
      } catch { /* online discovery remains available without a local folder */ }
    })()
    return () => { cancelled = true }
  }, [state.identity, state.metadata?.name, state.metadata?.sizeBytes])

  useEffect(() => {
    if (!indexedSectionNotes.some(({ originalIndex }) => originalIndex === selected)) {
      setSelected(indexedSectionNotes[0]?.originalIndex ?? 0)
    }
  }, [indexedSectionNotes, selected])

  const updateCurrent = (patch: Partial<TranscribedNote>) => {
    setNotes((previous) => previous.map((note, index) => index === selected ? { ...note, ...patch } : note))
  }

  const playCurrentEvidence = () => {
    if (!current || !evidenceAudioRef.current) return
    const audio = evidenceAudioRef.current
    audio.currentTime = Math.max(0, current.startTimeSeconds - .25)
    void audio.play()
    window.setTimeout(() => audio.pause(), Math.max(650, (current.durationSeconds + .65) * 1_000))
  }

  const confirmCurrent = () => {
    if (!current) return
    setConfirmedNotes((previous) => new Set(previous).add(noteKey(current)))
  }

  const reviewNext = () => {
    const next = verification.needsReview[0]
    if (!next) return
    const index = notes.indexOf(next)
    if (index >= 0) setSelected(index)
  }

  const removeCurrent = () => {
    setNotes((previous) => previous.filter((_, index) => index !== selected))
    setSelected(0)
  }

  const updateSelectedSection = (patch: Partial<NamedSongSection>) => {
    setSections((previous) => previous.map((item) => item.id === selectedSectionId ? { ...item, ...patch } : item))
  }

  const addSection = () => {
    if (sections.length >= 8) return
    const index = sections.length + 1
    const id = `section-${Date.now()}-${index}`
    setSections((previous) => {
      const current = previous.find((item) => item.id === selectedSectionId) ?? previous[0]
      const resolved = resolveSongSection(current, bpm, songDuration)
      const remainingSeconds = Math.max(0, songDuration - resolved.endSeconds)
      const secondsPerBar = 240 / Math.max(40, bpm)
      const bars: SectionBars = remainingSeconds >= secondsPerBar * 4 ? 4 : 2
      const next: NamedSongSection = { id, name: `Sezione ${index}`, kind: 'custom', startSeconds: Math.min(songDuration, resolved.endSeconds), bars }
      return [...previous, next]
    })
    setSelectedSectionId(id)
  }

  const removeSection = () => {
    if (sections.length <= 1) return
    const index = sections.findIndex((item) => item.id === selectedSectionId)
    const next = sections.filter((item) => item.id !== selectedSectionId)
    setSections(next)
    setSelectedSectionId(next[Math.max(0, index - 1)]?.id ?? next[0].id)
  }

  const currentBeat = current ? secondsToBeat(current.startTimeSeconds, section.startSeconds, bpm, grid) : 0
  const currentDuration = current ? durationToBeats(current.durationSeconds, bpm, grid) : 0
  const sectionPlayableCount = (item: NamedSongSection) => {
    const resolved = resolveSongSection(item, bpm, songDuration)
    return notesInSection(notes, resolved).filter((note) => note.string !== null && note.fret !== null).length
  }
  const allSectionsPlayable = sections.every((item) => sectionPlayableCount(item) > 0)
  const createLessons = async (items: NamedSongSection[]) => {
    const createdAt = Date.now()
    const sharedAudioId = `backing-project-${createdAt}`
    const lessons = items.map((item, index) => {
      const resolved = resolveSongSection(item, bpm, songDuration)
      const built = lessonFromTranscription({ title: `${title} · ${item.name.trim()}`, bpm, notes, section: resolved, grid })
      const suggestion = onSuggestTone(resolved.startSeconds, resolved.endSeconds) ?? state.toneSuggestion
      const selectedTone = manualTones[item.id] ?? suggestion?.preset ?? 'clean'
      return {
        ...built,
        id: `imported-${createdAt}-${index}`,
        tone: {
          preset: selectedTone,
          confidence: suggestion?.confidence ?? 0,
          source: manualTones[item.id] ? 'manual' : 'estimated',
          rationale: suggestion?.rationale ?? 'Preset scelto durante l’importazione.',
        },
        subtitle: `${sectionKindLabel(item.kind)} · ${built.subtitle}`,
        sourceSection: { id: item.id, name: item.name.trim(), kind: item.kind, startSeconds: resolved.startSeconds, endSeconds: resolved.endSeconds, bars: item.bars },
        backingTrack: {
          audioId: sharedAudioId,
          sourceName: state.metadata?.name ?? 'Audio importato',
          kind: state.backingSource,
          startTimeSeconds: resolved.startSeconds,
          endTimeSeconds: resolved.endSeconds,
          durationSeconds: state.metadata?.durationSeconds,
        },
      } satisfies Lesson
    })
    setSaving(true)
    setSaveError(null)
    try {
      await onCreateLessons(lessons)
      // Only feed the local fingering model with explicit evidence: an event
      // listened-to and confirmed by the user, or a high-agreement reference
      // (>=90%) with an exact pitch match. Untouched low-confidence guesses do
      // not become training data by accident.
      const trusted = notes.map((note, index) => {
        const confirmed = confirmedNotes.has(noteKey(note))
        const referenceMatch = referenceSetComparison
          && referenceSetComparison.primary.agreement >= .9
          && referenceSetComparison.primary.coverage >= .9
          && referenceSetComparison.primary.timingAgreement >= .9
          && referenceSetComparison.consensusCoverage >= .9
          && referenceSetComparison.consensusMatches.some((match) => match.audioIndex === index)
        return confirmed || referenceMatch ? note : state.notes[index] ?? note
      })
      recordTranscriptionCorrections(localStorage, state.notes, trusted)
      setSaving(false)
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Non riesco a salvare l’audio del progetto.')
      setSaving(false)
    }
  }

  return (
    <div className="transcription-editor">
      <div className="editor-heading">
        <span className="editor-kicker"><MousePointer2 size={12} /> EDITOR RITMICO</span>
        <div><strong>{playable.length}</strong><span>note nell’estratto</span></div>
        <div className={reviewCount ? 'editor-review-count has-review' : 'editor-review-count'}><strong>{reviewCount}</strong><span>da verificare</span></div>
      </div>

      <section className={`tab-verification is-${verification.status}`}>
        <div className="verification-score"><ShieldCheck /><div><span>STATO TABLATURA</span><strong>{verification.status === 'verified' ? 'Verificata' : verification.status === 'review' ? 'Da controllare' : 'Bozza automatica'}</strong></div><b>{verification.score}/100</b></div>
        <div className="verification-checks">
          <span className={verification.averageConfidence >= .7 ? 'ok' : ''}><i /> Segnale {Math.round(verification.averageConfidence * 100)}%</span>
          <span className={verification.mapped === notes.length ? 'ok' : ''}><i /> {verification.mapped}/{notes.length} posizioni suonabili</span>
          <span className={verification.needsReview.length === 0 ? 'ok' : ''}><i /> {verification.needsReview.length} eventi dubbi</span>
          <span className={referenceSetComparison && verification.externalRatio >= .9 ? 'ok' : ''}><i /> Fonti esterne {referenceSetComparison ? `${activeReferences.length} · ${Math.round(verification.externalRatio * 100)}%` : 'assenti'}</span>
          <span className={verification.confirmed === verification.mapped && verification.mapped > 0 ? 'ok' : ''}><i /> {verification.confirmed}/{verification.mapped} ascoltate</span>
        </div>
        <div className="verification-actions">
          {state.previewUrl && <><audio ref={evidenceAudioRef} src={state.previewUrl} preload="metadata" /><button onClick={playCurrentEvidence} disabled={!current}><Headphones /> Ascolta evento selezionato</button></>}
          <button onClick={confirmCurrent} disabled={!current || confirmedNotes.has(noteKey(current))}><Check /> {current && confirmedNotes.has(noteKey(current)) ? 'Evento confermato' : 'Conferma dopo l’ascolto'}</button>
          <button onClick={reviewNext} disabled={verification.needsReview.length === 0}><AlertTriangle /> Prossimo dubbio</button>
        </div>
        <p>“Verificata” richiede l’ascolto di tutti gli eventi oppure un confronto esterno con almeno il 90% di accordo. La confidenza AI da sola resta una bozza.</p>
      </section>

      <section className={`reference-compare ${referenceSetComparison ? 'has-reference' : ''}`}>
        <div className="reference-compare-copy">{reference ? <FileCheck2 /> : <FileSearch />}<div><span>TAB DI RIFERIMENTO</span><strong>{reference ? reference.tab.title : 'Confronta una fonte esterna'}</strong><small>{reference ? `${reference.name} · ${referenceComparison?.exactMatches ?? 0} pitch identici · copertura ${Math.round((referenceComparison?.coverage ?? 0) * 100)}% · diteggiature ${referenceComparison?.fingeringMatches ?? 0}` : 'Importa MusicXML, Guitar Pro o MIDI da una fonte autorizzata.'}</small></div></div>
        {referenceSetComparison ? <button onClick={() => void applyReferenceEvidence()} disabled={referenceSetComparison.consensusMatches.length === 0}>Ottimizza col consenso ({referenceSetComparison.consensusMatches.length})</button> : <button onClick={openReferencePicker}>Importa tab</button>}
        {referenceSetComparison && <small className="metadata-match-reason">{activeReferences.length} fonti confrontate · consenso diteggiatura {Math.round(referenceSetComparison.consensusAgreement * 100)}%</small>}
        {referenceSetComparison && <button className="change-reference" onClick={openReferencePicker}>Cambia</button>}
        <input ref={referenceInputRef} type="file" multiple accept=".musicxml,.xml,.gp3,.gp4,.gp5,.gpx,.gp,.mid,.midi,application/vnd.recordare.musicxml+xml,application/xml,text/xml,audio/midi" onChange={(event) => void loadReferences(Array.from(event.target.files ?? []))} hidden />
        {referenceError && <p role="alert">{referenceError}</p>}
      </section>

      <details className="reference-tools">
        <summary><span>Fonti e validazione esterna</span><b>{onlineSearchBusy ? 'ricerca in corso' : `${onlineReferences.length} tab online`}</b></summary>
        <div className="reference-tools-body">
          <section className="reference-sources" aria-label="Fonti esterne per la tablatura">
            <div><span className="eyebrow">FONTI CONTROLLATE</span><strong>MusicXML, Guitar Pro, MIDI o screenshot</strong><small>Importa un file che possiedi oppure ricalca localmente ciò che puoi vedere. RiffPath confronta la fonte con lo stem audio senza trattarla come verità automatica.</small></div>
            <div className="reference-source-links">{referenceLinks.map((link) => <button key={link.id} onClick={() => window.riffPath?.openSourceUrl(link.url)} title={link.note}><ExternalLink /> {link.label}</button>)}</div>
            <div className="reference-auto-actions"><button onClick={openReferencePicker}><FileSearch /> Importa file</button><button onClick={() => setScreenshotImportOpen((value) => !value)}><MousePointer2 /> Ricalca screenshot</button><button onClick={() => void discoverReferences()} disabled={referenceSearchBusy}><Search /> {referenceSearchBusy ? 'Cerco file…' : 'Cerca nella cartella'}</button>{referenceSearchInfo && <small>{referenceSearchInfo}</small>}</div>
          </section>

          {screenshotImportOpen && <ScreenshotTabImporter bpm={bpm} bars={sectionBars} onImport={addScreenshotReference} onClose={() => setScreenshotImportOpen(false)} />}

          <section className="online-reference-results" aria-label="Tablature trovate online">
            <div className="online-reference-heading"><span className="eyebrow">RISCONTRO ONLINE</span><strong>{onlineSearchBusy ? 'Cerco automaticamente…' : `${onlineReferences.length + archiveReferences.length} candidati per il brano`}</strong><small>I file con licenza aperta si importano direttamente; i cataloghi commerciali restano collegamenti esterni.</small></div>
            <div className="reference-query-control">
              <label><span>ARTISTA - TITOLO</span><input value={referenceQuery} onChange={(event) => setReferenceQuery(event.target.value)} placeholder="Deep Purple - Smoke on the Water" /></label>
              <button onClick={searchManualIdentity} disabled={onlineSearchBusy || referenceQuery.trim().length < 3}><Search /> Ricerca esatta</button>
              {referenceIdentityInfo && <small>{referenceIdentityInfo}</small>}
            </div>
            {onlineSearchError && <p role="alert">{onlineSearchError}</p>}
            <div className="online-reference-list">{onlineReferences.slice(0, 6).map((candidate) => <article key={candidate.id}><div><strong>{candidate.artist} · {candidate.title}</strong><small>{candidate.provider} · {candidate.candidateType === 'search' ? 'archivio esterno' : `identità ${Math.round(candidate.identityConfidence * 100)}% · ${candidate.guitarTracks} tracce chitarra`} · {candidate.matchReason}</small></div><button onClick={() => window.riffPath?.openSourceUrl(candidate.url)}><ExternalLink /> {candidate.candidateType === 'search' ? 'Cerca' : 'Apri tab'}</button></article>)}</div>
            <div className="online-reference-list">{archiveReferences.map((candidate) => { const file = candidate.files[0]; return <article key={`archive-${candidate.identifier}`}><div><strong>{candidate.creator} · {candidate.title}</strong><small>Internet Archive · {candidate.rightsStatus === 'public-domain' ? 'pubblico dominio' : 'licenza aperta'} · {file?.extension.toUpperCase()} · {file ? formatBytes(file.sizeBytes) : ''}</small></div><button className="source-link" onClick={() => window.riffPath?.openSourceUrl(candidate.sourceUrl)}><ExternalLink /> Fonte</button><button onClick={() => void downloadArchiveReference(candidate)} disabled={!file || archiveDownloading === candidate.identifier}><Download /> {archiveDownloading === candidate.identifier ? 'Importo…' : 'Scarica e importa'}</button></article> })}</div>
          </section>
        </div>
      </details>

      <label className="editor-title-field">
        <span>Titolo progetto</span>
        <input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={48} />
      </label>

      <section className="section-cutter" aria-label="Selezione dell’estratto">
        <div className="section-cutter-heading"><span><Layers3 /> MAPPA BRANO · {sections.length}/8</span><b>{formatTime(section.startSeconds)} — {formatTime(section.endSeconds)}</b></div>
        <div className="section-mini-waveform">
          {state.metadata?.waveform.map((peak, index) => <i key={index} style={{ height: `${Math.max(7, peak * 100)}%` }} />)}
          {resolvedSections.map((item) => <button
            className={`section-region ${item.id === selectedSectionId ? 'active' : ''} ${validation.has(item.id) ? 'invalid' : ''}`}
            style={{ left: `${songDuration ? item.startSeconds / songDuration * 100 : 0}%`, width: `${songDuration ? (item.endSeconds - item.startSeconds) / songDuration * 100 : 100}%` }}
            onClick={() => setSelectedSectionId(item.id)}
            aria-label={`${item.name}, ${formatTime(item.startSeconds)}–${formatTime(item.endSeconds)}`}
            key={item.id}
          />)}
        </div>
        <div className="section-map-list">
          {resolvedSections.map((item) => <button className={`${item.id === selectedSectionId ? 'active' : ''} ${validation.has(item.id) ? 'invalid' : ''}`} onClick={() => setSelectedSectionId(item.id)} key={item.id}><span>{sectionKindLabel(item.kind)}</span><strong>{item.name}</strong><small>{formatTime(item.startSeconds)}</small></button>)}
          <button className="add-section" onClick={addSection} disabled={sections.length >= 8}><Plus /> Aggiungi</button>
        </div>
        <div className="section-identity-fields">
          <label><span>Tipo</span><select value={selectedSection.kind} onChange={(event) => updateSelectedSection({ kind: event.target.value as SongSectionKind })}>{SONG_SECTION_KINDS.map((kind) => <option value={kind} key={kind}>{sectionKindLabel(kind)}</option>)}</select></label>
          <label><span>Nome</span><input value={selectedSection.name} maxLength={28} onChange={(event) => updateSelectedSection({ name: event.target.value })} /></label>
          <button onClick={removeSection} disabled={sections.length <= 1} aria-label="Elimina sezione"><Trash2 /></button>
        </div>
        <input
          className="section-range"
          type="range"
          min="0"
          max={Math.max(.01, maxStart)}
          step="0.05"
          value={Math.min(section.startSeconds, maxStart)}
          onChange={(event) => updateSelectedSection({ startSeconds: Number(event.target.value) })}
          aria-label="Inizio sezione"
        />
        {validation.get(selectedSection.id)?.map((error) => <p className="section-validation" role="alert" key={error}>{error}</p>)}
      </section>

      <div className="editor-tab" aria-label="Eventi della trascrizione">
        <div className="editor-time-ruler"><span>0</span><span>{sectionBars * 2} beat</span><span>{sectionBars * 4} beat</span></div>
        {Array.from({ length: 6 }, (_, stringIndex) => (
          <div className="editor-string" key={stringIndex}>
            <span>{['E', 'B', 'G', 'D', 'A', 'E'][stringIndex]}</span><i />
            {preview.map(({ note, originalIndex }) => note.string === stringIndex + 1 && note.fret !== null ? (
              <button
                key={`${note.startTimeSeconds}-${originalIndex}`}
                className={`${originalIndex === selected ? 'selected' : ''} ${(note.confidence ?? 1) < .55 || note.reviewReasons?.length ? 'needs-review' : ''} ${confirmedNotes.has(noteKey(note)) ? 'confirmed' : ''}`}
                style={{ left: `${2 + ((note.startTimeSeconds - section.startSeconds) / sectionDuration) * 96}%` }}
                onClick={() => setSelected(originalIndex)}
                aria-label={`Modifica nota ${originalIndex + 1}, beat ${secondsToBeat(note.startTimeSeconds, section.startSeconds, bpm, grid)}`}
              >{note.fret}</button>
            ) : null)}
          </div>
        ))}
      </div>

      {current && indexedSectionNotes.some(({ originalIndex }) => originalIndex === selected) && (
        <div className="note-inspector rhythm-inspector">
          <div className="inspector-index"><span>EVENTO</span><strong>{String(selected + 1).padStart(2, '0')}</strong></div>
          <div className={`transcription-confidence ${(current.confidence ?? 1) < .55 || current.reviewReasons?.length ? 'needs-review' : ''}`}>
            <span>AFFIDABILITÀ</span>
            <strong>{Math.round((current.confidence ?? 1) * 100)}%</strong>
            <small>{reviewLabel(current.reviewReasons)}</small>
          </div>
          <label><span>Corda</span><select value={current.string ?? 6} onChange={(event) => updateCurrent({ string: Number(event.target.value) })}>{[1, 2, 3, 4, 5, 6].map((value) => <option value={value} key={value}>{value}</option>)}</select></label>
          <label><span>Tasto</span><input type="number" min="0" max="24" value={current.fret ?? 0} onChange={(event) => updateCurrent({ fret: Math.min(24, Math.max(0, Number(event.target.value))) })} /></label>
          <label><span>Beat</span><input type="number" min="0" max={sectionBars * 4 - .125} step={grid === 'free' ? .125 : grid} value={currentBeat} onChange={(event) => updateCurrent({ startTimeSeconds: beatToSeconds(Number(event.target.value), section.startSeconds, bpm) })} /></label>
          <label><span>Durata</span><input type="number" min="0.125" max="8" step={grid === 'free' ? .125 : grid} value={currentDuration} onChange={(event) => updateCurrent({ durationSeconds: beatsToDuration(Number(event.target.value), bpm) })} /></label>
          <label><span>Tecnica</span><select value={current.technique ?? 'normal'} onChange={(event) => updateCurrent({ technique: event.target.value as GuitarTechnique })}>{GUITAR_TECHNIQUES.map((technique) => <option value={technique} key={technique}>{techniqueCopy[technique].label}</option>)}</select></label>
          <button onClick={removeCurrent} aria-label="Elimina evento"><Trash2 /></button>
        </div>
      )}

      <div className="lesson-build-row rhythm-build-row">
        <label><span>BPM</span><input type="number" min="40" max="220" value={bpm} onChange={(event) => setBpm(Math.min(220, Math.max(40, Number(event.target.value))))} /></label>
        <label><span>Lunghezza</span><select value={sectionBars} onChange={(event) => updateSelectedSection({ bars: Number(event.target.value) as SectionBars })}><option value="1">1 battuta</option><option value="2">2 battute</option><option value="4">4 battute</option><option value="8">8 battute</option></select></label>
        <label><span>Griglia</span><select value={grid} onChange={(event) => setGrid(event.target.value === 'free' ? 'free' : Number(event.target.value) as BeatGrid)}><option value="1">1/4</option><option value="0.5">1/8</option><option value="0.25">1/16</option><option value="free">Libera</option></select></label>
        <label><span>Suono · {manualTones[selectedSection.id] ? 'manuale' : `auto ${Math.round((sectionTone?.confidence ?? 0) * 100)}%`}</span><select value={tonePreset} onChange={(event) => setManualTones((previous) => ({ ...previous, [selectedSection.id]: event.target.value as TonePresetId }))}>{Object.values(tonePresets).map((preset) => <option value={preset.id} key={preset.id}>{preset.label}</option>)}</select></label>
        <div><Grid2X2 size={13} /><span>{gridLabel(grid)} · {sectionBars * 4} beat</span></div>
      </div>

      <button className="build-lesson-button" onClick={() => void createLessons(sections)} disabled={!allSectionsPlayable || validation.size > 0 || saving}>
        <span>{saving ? 'Salvataggio audio locale…' : sections.length > 1 ? `Salva le ${sections.length} sezioni` : 'Salva e apri la missione'}</span><ChevronRight />
      </button>
      {sections.length > 1 && <button className="build-current-section" onClick={() => void createLessons([selectedSection])} disabled={playable.length === 0 || validation.has(selectedSection.id) || saving}><Scissors /> Salva solo “{selectedSection.name || 'sezione'}”</button>}
      {saveError && <p className="editor-save-error" role="alert">{saveError}</p>}
      <p className="editor-disclaimer"><Check /> Le sezioni condividono una sola copia dell’audio e restano collegate alla loro posizione nel brano.</p>
    </div>
  )
}

function initialSection(notes: TranscribedNote[]): NamedSongSection {
  return { id: 'section-1', name: 'Riff 1', kind: 'riff', startSeconds: earliestPlayableSecond(notes), bars: 4 }
}

function isUntouchedInitialMap(sections: NamedSongSection[], notes: TranscribedNote[]) {
  if (sections.length !== 1) return false
  const initial = initialSection(notes)
  const current = sections[0]
  return current.id === initial.id && current.name === initial.name && current.kind === initial.kind
    && current.bars === initial.bars && Math.abs(current.startSeconds - initial.startSeconds) < .01
}

function cleanTitle(name: string) {
  return name.replace(/\.[^.]+$/, '').replace(/\s*·\s*guitar$/i, '').trim()
}

function formatTime(seconds: number) {
  const safe = Math.max(0, seconds)
  return `${String(Math.floor(safe / 60)).padStart(2, '0')}:${String(Math.floor(safe % 60)).padStart(2, '0')}`
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function reviewLabel(reasons: TranscribedNote['reviewReasons']) {
  if (!reasons?.length) return 'evento stabile'
  const labels = { weak: 'segnale debole', short: 'nota molto breve', 'unstable-bend': 'altezza instabile', 'low-model-confidence': 'riconoscimento incerto', 'crowded-onset': 'attacco polifonico ambiguo', unplayable: 'posizione da correggere' }
  return reasons.map((reason) => labels[reason]).join(' · ')
}

function noteKey(note: TranscribedNote) {
  return `${note.startTimeSeconds.toFixed(4)}:${note.pitchMidi}:${note.string ?? 'x'}:${note.fret ?? 'x'}`
}

function dedupeReferenceSources(sources: ReferenceTabSource[]) {
  const seen = new Set<string>()
  return sources.filter((source) => {
    const key = `${source.name.toLowerCase()}:${source.tab.title.toLowerCase()}:${source.tab.notes.length}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}
