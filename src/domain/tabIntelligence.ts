export type TabAccessMode = 'direct-import' | 'user-export' | 'local-file' | 'external-search'
export type TabFormat = 'musicxml' | 'guitar-pro' | 'alphatab-json' | 'unknown'
export type TabTechnique = 'hammer-on' | 'pull-off' | 'slide' | 'bend' | 'vibrato' | 'palm-mute' | 'harmonic' | 'dead-note' | 'let-ring' | 'staccato' | 'tap' | 'accent'

export type TabProvenance = {
  sourceId: string
  provider: string
  license: string | null
  sourceUrl: string | null
  importedAt: string
  confidence: number
}

export type TabNoteEvent = {
  id: string
  startBeat: number
  durationBeats: number
  pitchMidi: number
  string: number | null
  fret: number | null
  voice: number
  simultaneousGroup: string
  tie: 'start' | 'stop' | 'continue' | null
  techniques: TabTechnique[]
  provenance: TabProvenance[]
}

export type TabTrack = {
  id: string
  name: string
  instrument: 'guitar' | 'bass' | 'unknown'
  tuning: number[]
  capo: number
  notes: TabNoteEvent[]
}

export type TabDocument = {
  schema: 'riffpath-tab-document/v1'
  id: string
  title: string
  artist: string | null
  sourceFingerprint: string
  format: TabFormat
  tempos: Array<{ beat: number; bpm: number }>
  meters: Array<{ beat: number; numerator: number; denominator: number }>
  repeats: Array<{ beat: number; direction: 'forward' | 'backward'; times: number }>
  tracks: TabTrack[]
  provenance: TabProvenance[]
}

export type TabCandidate = {
  id: string
  provider: string
  artist: string
  title: string
  versionKind: 'studio' | 'live' | 'remix' | 'cover' | 'unknown'
  guitarTracks: number
  tuning: number[] | null
  difficulty: number | null
  semanticFormat: TabFormat | null
  accessMode: TabAccessMode
  sourceUrl: string
  license: string | null
  sourceFingerprint: string
  identityConfidence: number
  coverage: number
  timingQuality: number
  providerIndependence: number
  qualityScore?: number
}

export type VerifiedTabNote = TabNoteEvent & { confidence: number; decisionSources: string[]; requiresReview: boolean }
export type VerifiedTabVersion = { schema: 'riffpath-verified-tab/v1'; confidence: number; documents: string[]; tracks: Array<Omit<TabTrack, 'notes'> & { notes: VerifiedTabNote[] }> }

const clamp01 = (value: number) => Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0))
const text = (xml: string, tag: string) => xml.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i'))?.[1]?.replace(/<[^>]+>/g, '').trim() || ''
const numberText = (xml: string, tag: string) => { const value = Number(text(xml, tag)); return Number.isFinite(value) ? value : null }
const attribute = (xml: string, name: string) => xml.match(new RegExp(`${name}=["']([^"']+)["']`, 'i'))?.[1] || null
const hashString = (value: string) => {
  let hash = 2166136261
  for (let index = 0; index < value.length; index += 1) { hash ^= value.charCodeAt(index); hash = Math.imul(hash, 16777619) }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

export function scoreTabCandidate(candidate: TabCandidate) {
  const format = candidate.semanticFormat === 'guitar-pro' || candidate.semanticFormat === 'musicxml' ? 1 : candidate.semanticFormat === 'alphatab-json' ? .85 : .25
  const access = candidate.accessMode === 'direct-import' || candidate.accessMode === 'local-file' ? 1 : candidate.accessMode === 'user-export' ? .62 : .28
  return clamp01(candidate.identityConfidence * .36 + candidate.coverage * .19 + candidate.timingQuality * .15 + format * .14 + candidate.providerIndependence * .1 + access * .06)
}

export function deduplicateAndRankTabs(candidates: TabCandidate[]) {
  const byFingerprint = new Map<string, TabCandidate>()
  for (const candidate of candidates) {
    const scored = { ...candidate, qualityScore: scoreTabCandidate(candidate) }
    const key = candidate.sourceFingerprint || `${candidate.provider}:${candidate.id}`
    const previous = byFingerprint.get(key)
    if (!previous || (previous.qualityScore || 0) < scored.qualityScore) byFingerprint.set(key, scored)
  }
  return [...byFingerprint.values()].sort((left, right) => (right.qualityScore || 0) - (left.qualityScore || 0))
}

export function createExternalTabCandidates(artist: string, title: string): TabCandidate[] {
  const query = encodeURIComponent(`${artist} ${title}`)
  const base = { artist, title, versionKind: 'unknown' as const, guitarTracks: 0, tuning: null, difficulty: null, semanticFormat: null, license: null, identityConfidence: .55, coverage: 0, timingQuality: 0, providerIndependence: .75 }
  return [
    { ...base, id: `songsterr-${query}`, provider: 'Songsterr', accessMode: 'external-search', sourceUrl: `https://www.songsterr.com/?pattern=${query}`, sourceFingerprint: `search:songsterr:${query}` },
    { ...base, id: `ultimate-guitar-${query}`, provider: 'Ultimate Guitar', accessMode: 'external-search', sourceUrl: `https://www.ultimate-guitar.com/search.php?search_type=title&value=${query}`, sourceFingerprint: `search:ug:${query}` },
    { ...base, id: `musescore-${query}`, provider: 'MuseScore', accessMode: 'external-search', sourceUrl: `https://musescore.com/sheetmusic?text=${query}`, sourceFingerprint: `search:musescore:${query}` },
    { ...base, id: `soundslice-${query}`, provider: 'Soundslice', accessMode: 'external-search', sourceUrl: `https://www.soundslice.com/search/?q=${query}`, sourceFingerprint: `search:soundslice:${query}` },
  ]
}

export function normalizeMusicXml(xml: string, provenance: TabProvenance): TabDocument {
  if (!/<score-partwise\b/i.test(xml)) throw new Error('MusicXML partwise non valido.')
  const title = text(xml, 'movement-title') || text(xml, 'work-title') || 'Tablatura importata'
  const partNames = new Map<string, string>()
  for (const match of xml.matchAll(/<score-part\s+id=["']([^"']+)["'][^>]*>([\s\S]*?)<\/score-part>/gi)) partNames.set(match[1], text(match[2], 'part-name'))
  const parts = [...xml.matchAll(/<part\s+id=["']([^"']+)["'][^>]*>([\s\S]*?)<\/part>/gi)]
  const tracks: TabTrack[] = []; const tempos: TabDocument['tempos'] = []; const meters: TabDocument['meters'] = []; const repeats: TabDocument['repeats'] = []
  for (const [partIndex, part] of parts.entries()) {
    const name = partNames.get(part[1]) || `Traccia ${partIndex + 1}`
    if (!/guitar|chitarra/i.test(name) && !/<technical>[\s\S]*?<string>/i.test(part[2])) continue
    let divisions = 1; let cursor = 0; let measureStart = 0; let numerator = 4; let denominator = 4; let capo = 0; let previousOnset = 0; const tuning: number[] = []; const notes: TabNoteEvent[] = []
    const measures = [...part[2].matchAll(/<measure\b[^>]*>([\s\S]*?)<\/measure>/gi)]
    for (const [, measure] of measures) {
      const foundDivisions = numberText(measure, 'divisions'); if (foundDivisions) divisions = foundDivisions
      const beats = numberText(measure, 'beats'); const beatType = numberText(measure, 'beat-type')
      if (beats && beatType && (beats !== numerator || beatType !== denominator || !meters.length)) { numerator = beats; denominator = beatType; meters.push({ beat: measureStart, numerator, denominator }) }
      for (const sound of measure.matchAll(/<sound\b[^>]*tempo=["']([^"']+)["'][^>]*>/gi)) { const bpm = Number(sound[1]); if (bpm > 0) tempos.push({ beat: measureStart, bpm }) }
      for (const direction of measure.matchAll(/<per-minute[^>]*>([^<]+)<\/per-minute>/gi)) { const bpm = Number(direction[1]); if (bpm > 0) tempos.push({ beat: measureStart, bpm }) }
      capo = numberText(measure, 'capo') ?? capo
      for (const tuningNode of measure.matchAll(/<staff-tuning\b[^>]*line=["'](\d+)["'][^>]*>([\s\S]*?)<\/staff-tuning>/gi)) {
        const line = Number(tuningNode[1]); const step = text(tuningNode[2], 'tuning-step'); const alter = numberText(tuningNode[2], 'tuning-alter') || 0; const octave = numberText(tuningNode[2], 'tuning-octave')
        if (octave !== null) tuning[line - 1] = pitchMidi(step, alter, octave)
      }
      for (const repeat of measure.matchAll(/<repeat\b([^>]*)\/?\s*>/gi)) { const direction = attribute(repeat[1], 'direction'); if (direction === 'forward' || direction === 'backward') repeats.push({ beat: direction === 'forward' ? measureStart : measureStart + numerator * 4 / denominator, direction, times: Number(attribute(repeat[1], 'times')) || 2 }) }
      const tokens = measure.match(/<(?:backup|forward|note)\b[\s\S]*?<\/(?:backup|forward|note)>/gi) || []
      for (const token of tokens) {
        const duration = Math.max(.0625, (numberText(token, 'duration') || 0) / divisions)
        if (/^<backup/i.test(token)) { cursor -= (numberText(token, 'duration') || 0) / divisions; continue }
        if (/^<forward/i.test(token)) { cursor += (numberText(token, 'duration') || 0) / divisions; continue }
        const chord = /<chord\s*\/>/i.test(token); const onset = chord ? previousOnset : cursor; previousOnset = onset
        if (!/<rest\b/i.test(token)) {
          const step = text(token, 'step'); const octave = numberText(token, 'octave'); const alter = numberText(token, 'alter') || 0
          if (step && octave !== null) {
            const string = numberText(token, 'string'); const fret = numberText(token, 'fret'); const tieStart = /<tie\b[^>]*type=["']start["']/.test(token); const tieStop = /<tie\b[^>]*type=["']stop["']/.test(token)
            const techniques: TabTechnique[] = []
            const patterns: Array<[TabTechnique, RegExp]> = [['hammer-on', /<hammer-on\b/i], ['pull-off', /<pull-off\b/i], ['slide', /<slide\b/i], ['bend', /<bend\b/i], ['vibrato', /<vibrato\b/i], ['harmonic', /<harmonic\b/i], ['palm-mute', /<palm-mute\b/i], ['staccato', /<staccato\b/i], ['accent', /<accent\b/i]]
            for (const [technique, pattern] of patterns) if (pattern.test(token)) techniques.push(technique)
            const startBeat = Math.max(0, measureStart + onset); const voice = numberText(token, 'voice') || 1
            notes.push({ id: `${partIndex}:${notes.length}`, startBeat, durationBeats: duration, pitchMidi: pitchMidi(step, alter, octave), string, fret, voice, simultaneousGroup: `${partIndex}:${startBeat.toFixed(5)}`, tie: tieStart && tieStop ? 'continue' : tieStart ? 'start' : tieStop ? 'stop' : null, techniques, provenance: [provenance] })
          }
        }
        if (!chord) cursor += duration
      }
      measureStart += numerator * 4 / denominator; cursor = 0
    }
    tracks.push({ id: part[1], name, instrument: /bass/i.test(name) ? 'bass' : 'guitar', tuning: tuning.length ? tuning : [64, 59, 55, 50, 45, 40], capo, notes })
  }
  if (!tracks.length || !tracks.some((track) => track.notes.length)) throw new Error('Nessuna traccia chitarra leggibile nel MusicXML.')
  return { schema: 'riffpath-tab-document/v1', id: `musicxml-${hashString(xml)}`, title, artist: null, sourceFingerprint: `musicxml:${hashString(xml.replace(/\s+/g, ''))}`, format: 'musicxml', tempos: uniqueByBeat(tempos.length ? tempos : [{ beat: 0, bpm: 120 }]), meters: uniqueByBeat(meters.length ? meters : [{ beat: 0, numerator: 4, denominator: 4 }]), repeats, tracks, provenance: [provenance] }
}

export function normalizeAlphaTabScore(score: any, provenance: TabProvenance): TabDocument {
  const tracks: TabTrack[] = (score?.tracks || []).map((track: any, trackIndex: number) => {
    const notes: TabNoteEvent[] = []
    for (const staff of track.staves || []) for (const bar of staff.bars || []) for (const voice of bar.voices || []) for (const beat of voice.beats || []) for (const note of beat.notes || []) {
      const startBeat = Number(beat.absolutePlaybackStart || beat.absoluteDisplayStart || 0) / 960
      notes.push({ id: `${trackIndex}:${notes.length}`, startBeat, durationBeats: Math.max(.0625, Number(beat.playbackDuration || beat.displayDuration || 240) / 960), pitchMidi: Number(note.realValue ?? note.realValueWithoutHarmonic ?? note.stringTuning + note.fret), string: Number.isFinite(note.string) ? note.string : null, fret: Number.isFinite(note.fret) ? note.fret : null, voice: Number(voice.index || 0) + 1, simultaneousGroup: `${trackIndex}:${startBeat.toFixed(5)}`, tie: note.isTieDestination ? 'stop' : note.isTieOrigin ? 'start' : null, techniques: alphaTabTechniques(note, beat), provenance: [provenance] })
    }
    return { id: String(track.index ?? trackIndex), name: track.name || `Chitarra ${trackIndex + 1}`, instrument: /bass/i.test(track.name || '') ? 'bass' : 'guitar', tuning: [...(track.staves?.[0]?.tuning || [64, 59, 55, 50, 45, 40])], capo: Number(track.staves?.[0]?.capo || 0), notes }
  }).filter((track: TabTrack) => track.notes.length)
  if (!tracks.length) throw new Error('Guitar Pro senza tracce leggibili.')
  const fingerprintSeed = tracks.flatMap((track) => track.notes.map((note) => `${note.startBeat}:${note.pitchMidi}:${note.string}:${note.fret}`)).join('|')
  return { schema: 'riffpath-tab-document/v1', id: `guitar-pro-${hashString(fingerprintSeed)}`, title: score?.title || 'Guitar Pro importato', artist: score?.artist || null, sourceFingerprint: `semantic:${hashString(fingerprintSeed)}`, format: 'guitar-pro', tempos: [{ beat: 0, bpm: Number(score?.tempo || 120) }], meters: [{ beat: 0, numerator: 4, denominator: 4 }], repeats: [], tracks, provenance: [provenance] }
}

export function buildVerifiedTab(evidence: Array<{ document: TabDocument; candidate: TabCandidate }>): VerifiedTabVersion {
  const independent = new Map<string, { document: TabDocument; candidate: TabCandidate }>()
  for (const item of evidence) {
    const key = item.document.sourceFingerprint || item.candidate.sourceFingerprint
    const existing = independent.get(key); if (!existing || scoreTabCandidate(item.candidate) > scoreTabCandidate(existing.candidate)) independent.set(key, item)
  }
  const sources = [...independent.values()]; if (!sources.length) throw new Error('Nessuna tablatura da verificare.')
  const primary = sources.sort((a, b) => scoreTabCandidate(b.candidate) - scoreTabCandidate(a.candidate))[0]
  const tracks = primary.document.tracks.map((track, trackIndex) => ({ ...track, notes: track.notes.map((note) => {
    const votes = new Map<string, { weight: number; sources: string[] }>()
    for (const source of sources) {
      const candidateTrack = source.document.tracks[trackIndex] || source.document.tracks[0]; if (!candidateTrack) continue
      const match = candidateTrack.notes.find((item) => item.pitchMidi === note.pitchMidi && Math.abs(item.startBeat - note.startBeat) <= .18)
      if (!match || match.string === null || match.fret === null) continue
      const key = `${match.string}:${match.fret}`; const vote = votes.get(key) || { weight: 0, sources: [] }; vote.weight += scoreTabCandidate(source.candidate); vote.sources.push(source.candidate.id); votes.set(key, vote)
    }
    const winner = [...votes.entries()].sort((a, b) => b[1].weight - a[1].weight)[0]; const total = sources.reduce((sum, source) => sum + scoreTabCandidate(source.candidate), 0); const confidence = winner ? clamp01(winner[1].weight / Math.max(.01, total)) : 0
    const [string, fret] = winner ? winner[0].split(':').map(Number) : [note.string, note.fret]
    return { ...note, string, fret, confidence, decisionSources: winner?.[1].sources || [], requiresReview: confidence < .66 }
  }) }))
  const confidence = tracks.flatMap((track) => track.notes).reduce((sum, note) => sum + note.confidence, 0) / Math.max(1, tracks.flatMap((track) => track.notes).length)
  return { schema: 'riffpath-verified-tab/v1', confidence: clamp01(confidence), documents: sources.map((source) => source.document.id), tracks }
}

function pitchMidi(step: string, alter: number, octave: number) { return (octave + 1) * 12 + ({ C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[step.toUpperCase() as 'C'] ?? 0) + alter }
function uniqueByBeat<T extends { beat: number }>(values: T[]) { const seen = new Set<string>(); return values.filter((value) => { const key = `${value.beat}:${JSON.stringify(value)}`; if (seen.has(key)) return false; seen.add(key); return true }).sort((a, b) => a.beat - b.beat) }
function alphaTabTechniques(note: any, beat: any): TabTechnique[] {
  const result: TabTechnique[] = []; if (note.isHammerPullOrigin || note.isHammerPullDestination) result.push(note.hammerPullOrigin?.fret < note.fret ? 'hammer-on' : 'pull-off'); if (note.slideOutType || note.slideInType) result.push('slide'); if (note.bendPoints?.length) result.push('bend'); if (note.vibrato) result.push('vibrato'); if (note.isPalmMute || beat.isPalmMute) result.push('palm-mute'); if (note.isHarmonic) result.push('harmonic'); if (note.isDead) result.push('dead-note'); if (note.isLetRing) result.push('let-ring'); return [...new Set(result)]
}
