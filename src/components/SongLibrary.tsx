import { useEffect, useMemo, useState } from 'react'
import { Archive, BookAudio, CheckCircle2, ChevronRight, Download, ExternalLink, FileAudio, FileSearch, Headphones, Library, ListMusic, LoaderCircle, Play, Search, ShieldCheck, ShoppingBag, Sparkles, Trash2, Upload, X } from 'lucide-react'
import { filterCatalog, type Technique } from '../domain/songCatalog'
import { buildSongJourney, journeyAlternatives, type SongJourneyEntry, type SongJourneyStatus } from '../domain/songJourney'
import { buildSongSourceLinks } from '../domain/songSources'
import type { PersonalLesson } from '../domain/personalLessons'
import type { Lesson } from '../domain/lesson'
import { sectionKindLabel } from '../domain/songSections'

type MusicBrainzResult = {
  id: string
  title: string
  artist: string
  firstReleaseDate: string | null
  score: number
  identityConfidence: number
  disambiguation: string | null
  albumVariant: boolean
  albumLikely: boolean
  releaseType: string | null
  releaseTitle: string | null
  matchReason: string
}
type OpenAudioResult = { id: string; title: string; creator: string; license: string; licenseVersion: string | null; sourceUrl: string; durationMs: number | null; provider: string }
type View = 'journey' | 'personal' | 'curated' | 'files' | 'metadata' | 'open' | 'archive'

export function SongLibrary({ recommendedSongId, playerLevel = 1, focus, personalLessons, onOpenPersonal, onDeletePersonal, onImportLocal, onAnalyzeFile, onClose }: {
  recommendedSongId?: string
  playerLevel?: number
  focus?: Technique
  personalLessons: PersonalLesson[]
  onOpenPersonal: (lesson: Lesson) => void
  onDeletePersonal: (lessonId: string) => void
  onImportLocal: (songId?: string) => void
  onAnalyzeFile: (file: File) => void
  onClose: () => void
}) {
  const [view, setView] = useState<View>('journey')
  const [query, setQuery] = useState('')
  const [difficulty, setDifficulty] = useState(5)
  const [technique, setTechnique] = useState<Technique | ''>('')
  const [metadata, setMetadata] = useState<MusicBrainzResult[]>([])
  const [openAudio, setOpenAudio] = useState<OpenAudioResult[]>([])
  const [archiveAudio, setArchiveAudio] = useState<ArchiveAudioCandidate[]>([])
  const [archiveJobs, setArchiveJobs] = useState<Record<string, { jobId: string; progress: number }>>({})
  const [busy, setBusy] = useState(false)
  const [downloadingId, setDownloadingId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [wishlist, setWishlist] = useState<Set<string>>(() => new Set(readWishlist()))
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null)
  const [storedSongs, setStoredSongs] = useState<StoredSongFile[]>([])
  const [loadingStoredId, setLoadingStoredId] = useState<string | null>(null)
  const curated = useMemo(() => filterCatalog(query, difficulty, technique || undefined), [difficulty, query, technique])
  const journey = useMemo(() => buildSongJourney(curated, playerLevel, focus), [curated, focus, playerLevel])
  const storedCatalogIds = useMemo(() => new Set(storedSongs.map((file) => file.catalogId).filter(Boolean)), [storedSongs])

  useEffect(() => {
    let active = true
    window.riffPath?.listStoredSongs().then((files) => { if (active) setStoredSongs(files) }).catch((cause) => { if (active) setError(cause instanceof Error ? cause.message : 'Archivio brani non leggibile.') })
    return () => { active = false }
  }, [])

  useEffect(() => window.riffPath?.onArchiveDownloadProgress((update) => {
    const itemId = Object.entries(archiveJobs).find(([, job]) => job.jobId === update.jobId)?.[0]
    if (itemId && update.status === 'downloading') setArchiveJobs((previous) => ({ ...previous, [itemId]: { jobId: update.jobId, progress: update.progress ?? 0 } }))
    if (update.status === 'failed' || update.status === 'cancelled') {
      setArchiveJobs((previous) => Object.fromEntries(Object.entries(previous).filter(([, job]) => job.jobId !== update.jobId)))
      setError(update.error || 'Download Archive interrotto.')
    }
    if (update.status === 'completed' && update.result) {
      setArchiveJobs((previous) => Object.fromEntries(Object.entries(previous).filter(([, job]) => job.jobId !== update.jobId)))
      void window.riffPath?.listStoredSongs().then(setStoredSongs)
      void window.riffPath?.loadStoredSong(update.result.id).then((loaded) => onAnalyzeFile(new File([loaded.bytes], loaded.originalName, { type: loaded.mimeType }))).catch((cause) => setError(cause instanceof Error ? cause.message : 'Il download è completo, ma non riesco ad aprirlo.'))
    }
  }), [archiveJobs, onAnalyzeFile])

  const analyzeStored = async (stored: StoredSongFile) => {
    if (!window.riffPath) return
    setLoadingStoredId(stored.id); setError(null)
    try {
      const loaded = await window.riffPath.loadStoredSong(stored.id)
      onAnalyzeFile(new File([loaded.bytes], loaded.originalName, { type: loaded.mimeType }))
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Non riesco ad aprire il brano archiviato.') }
    finally { setLoadingStoredId(null) }
  }

  const searchOnline = async () => {
    if (query.trim().length < 2) { setError('Inserisci almeno due caratteri.'); return }
    if (!window.riffPath) { setError('La ricerca online è disponibile nell’app Windows.'); return }
    setBusy(true); setError(null)
    try {
      if (view === 'metadata') {
        const results = await window.riffPath.searchMusicBrainz(query)
        setMetadata(results)
        if (!results.length) setError('Nessuna versione album sufficientemente identificata. Prova con “artista - titolo” e controlla di non cercare live/remix.')
      }
      if (view === 'open') setOpenAudio(await window.riffPath.searchOpenAudio(query))
      if (view === 'archive') setArchiveAudio(await window.riffPath.searchArchive(query))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Ricerca non riuscita.')
    } finally { setBusy(false) }
  }

  const download = async (item: OpenAudioResult) => {
    if (!window.riffPath) return
    setDownloadingId(item.id); setError(null)
    try {
      const result = await window.riffPath.downloadOpenAudio(item.id)
      onAnalyzeFile(new File([result.bytes], result.name, { type: result.mimeType }))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Download non riuscito.')
    } finally { setDownloadingId(null) }
  }

  const downloadArchive = async (item: ArchiveAudioCandidate) => {
    if (!window.riffPath || !item.files[0]) return
    const file = item.files[0]
    const acknowledged = !item.requiresAcknowledgement || window.confirm(`Internet Archive non dichiara i diritti per “${file.name}”. Confermi il download di questo singolo file mantenendo fonte e provenienza?`)
    if (!acknowledged) return
    setError(null)
    try {
      const { jobId } = await window.riffPath.downloadArchiveAudio({ identifier: item.identifier, fileName: file.name, acknowledgeUnknownRights: acknowledged, expectedIdentity: { artist: item.creator, title: item.title, versionKind: 'unknown', confidence: .4 } })
      setArchiveJobs((previous) => ({ ...previous, [item.identifier]: { jobId, progress: 0 } }))
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Download Archive non avviato.') }
  }

  const toggleWishlist = (id: string) => {
    setWishlist((previous) => {
      const next = new Set(previous)
      if (next.has(id)) next.delete(id); else next.add(id)
      localStorage.setItem('riffpath-song-wishlist', JSON.stringify([...next]))
      return next
    })
  }

  return (
    <div className="feature-overlay" role="dialog" aria-modal="true" aria-labelledby="library-title">
      <section className="library-studio">
        <header className="feature-header"><div className="feature-lockup"><span><Library /></span><div><small>SONG DECK / 03</small><h2 id="library-title">Musica da trasformare in abilità</h2></div></div><div className="library-count"><strong>{curated.length}</strong><span>brani compatibili</span></div><button onClick={onClose} aria-label="Chiudi libreria"><X /></button></header>
        <div className="library-tabs" role="tablist">
          <button className={view === 'journey' ? 'active' : ''} onClick={() => setView('journey')}>Playlist per me</button>
          <button className={view === 'personal' ? 'active' : ''} onClick={() => setView('personal')}>Le mie missioni <small>{personalLessons.length}</small></button>
          <button className={view === 'curated' ? 'active' : ''} onClick={() => setView('curated')}>Catalogo didattico</button>
          <button className={view === 'files' ? 'active' : ''} onClick={() => setView('files')}>File caricati <small>{storedSongs.length}</small></button>
          <button className={view === 'metadata' ? 'active' : ''} onClick={() => setView('metadata')}>Trova brani famosi</button>
          <button className={view === 'open' ? 'active' : ''} onClick={() => setView('open')}>Audio libero</button>
          <button className={view === 'archive' ? 'active' : ''} onClick={() => setView('archive')}>Internet Archive</button>
        </div>
        {view === 'personal' ? <div className="library-toolbar personal-library-toolbar"><div><strong>Estratti salvati sul PC</strong><span>Timing, durata e diteggiatura rimangono disponibili anche dopo il riavvio.</span></div><button className="local-file-button" onClick={() => onImportLocal()}><FileAudio /> Nuova missione</button></div> : view === 'files' ? <div className="library-toolbar personal-library-toolbar"><div><strong>Archivio permanente dei brani</strong><span>Copiato nei dati RiffPath: non dipende dalla cartella della singola Alpha.</span></div><button className="local-file-button" onClick={() => onImportLocal()}><Upload /> Carica molti file</button></div> : <div className="library-toolbar">
          <label className="library-search"><Search /><input value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && (view === 'metadata' || view === 'open' || view === 'archive') && void searchOnline()} placeholder={view === 'open' || view === 'archive' ? 'Cerca artista e titolo…' : 'Artista o titolo…'} /></label>
          {view === 'curated' || view === 'journey' ? <><label><span>Difficoltà</span><select value={difficulty} onChange={(event) => setDifficulty(Number(event.target.value))}>{[1,2,3,4,5].map((value) => <option value={value} key={value}>fino a {value}/5</option>)}</select></label><label><span>Tecnica</span><select value={technique} onChange={(event) => setTechnique(event.target.value as Technique | '')}><option value="">Tutte</option><option value="single-notes">Note singole</option><option value="string-crossing">Cambio corda</option><option value="alternate-picking">Pennata alternata</option><option value="power-chords">Power chord</option><option value="palm-muting">Palm muting</option><option value="syncopation">Sincopi</option></select></label></> : <button className="online-search-button" onClick={searchOnline} disabled={busy}>{busy ? <LoaderCircle className="spin" /> : <Search />} Cerca online</button>}
          <button className="local-file-button" onClick={() => onImportLocal()}><FileAudio /> Carica uno o tutti</button>
        </div>}

        {view === 'open' && <div className="license-banner"><ShieldCheck /><p><strong>Solo fonti aperte.</strong> RiffPath esclude licenze ND, mostra attribuzione e pagina originale. Verifica sempre la licenza dichiarata prima di riutilizzare o pubblicare il risultato.</p></div>}
        {view === 'archive' && <div className="license-banner"><Archive /><p><strong>Internet Archive con provenienza verificabile.</strong> Licenze aperte e pubblico dominio sono immediati; i diritti non dichiarati richiedono conferma per ogni file. Gli item ristretti o senza audio non vengono mostrati.</p></div>}
        {view === 'metadata' && <div className="license-banner source-guide"><Headphones /><p><strong>Trova il brano, poi importa una copia utilizzabile.</strong> Spotify e YouTube Music servono per ascoltare; Bandcamp e Qobuz possono offrire file acquistabili. I download offline protetti delle app di streaming non sono file importabili in RiffPath.</p></div>}
        {error && <div className="library-error" role="alert">{error}</div>}

        <div className="song-deck">
          {view === 'journey' && <div className="journey-intro"><ListMusic /><div><span>PLAYLIST CONTESTUALE · LIVELLO {playerLevel}</span><h3>Suona musica adesso. Costruisci il resto.</h3><p>Il riff, le sezioni, il brano completo e l’assolo hanno difficoltà separate. Sono consigli, non blocchi: puoi importare qualunque brano.</p></div></div>}
          {view === 'journey' && <JourneyGroup title="Suonabili ora" subtitle="Il punto d’ingresso è compatibile con le tue abilità" status="playable-now" entries={journeyAlternatives(journey, 'playable-now')} recommendedSongId={recommendedSongId} storedCatalogIds={storedCatalogIds} onOpen={onImportLocal} />}
          {view === 'journey' && <JourneyGroup title="Progetti vicini" subtitle="Una competenza in più li renderà affrontabili" status="project" entries={journeyAlternatives(journey, 'project')} recommendedSongId={recommendedSongId} storedCatalogIds={storedCatalogIds} onOpen={onImportLocal} />}
          {view === 'journey' && <JourneyGroup title="Obiettivi futuri" subtitle="Dream Theater, Opeth e sfide da costruire per gradi" status="future-goal" entries={journeyAlternatives(journey, 'future-goal')} recommendedSongId={recommendedSongId} storedCatalogIds={storedCatalogIds} onOpen={onImportLocal} />}
          {view === 'personal' && personalLessons.map(({ lesson, savedAt }) => <article className="personal-lesson-row" key={lesson.id}>
            <span className="personal-lesson-icon"><FileAudio /></span>
            <div><small>SALVATA {new Date(savedAt).toLocaleDateString('it-IT')} · {lesson.notes.length} NOTE{lesson.sourceSection ? ` · ${sectionKindLabel(lesson.sourceSection.kind).toUpperCase()} ${formatSectionTime(lesson.sourceSection.startSeconds)}` : ''}</small><h3>{lesson.title}</h3><p>{lesson.subtitle}</p></div>
            <dl><div><dt>BPM</dt><dd>{lesson.bpm}</dd></div><div><dt>BATTUTE</dt><dd>{Math.ceil(Math.max(...lesson.notes.map((note) => note.beat + note.duration)) / 4)}</dd></div></dl>
            <div className="personal-lesson-actions">
              <button className={pendingDeleteId === lesson.id ? 'confirm-delete' : ''} onClick={() => pendingDeleteId === lesson.id ? (onDeletePersonal(lesson.id), setPendingDeleteId(null)) : setPendingDeleteId(lesson.id)}>{pendingDeleteId === lesson.id ? 'Conferma' : <><Trash2 /> Elimina</>}</button>
              <button onClick={() => onOpenPersonal(lesson)}><Play /> Apri missione</button>
            </div>
          </article>)}
          {view === 'personal' && personalLessons.length === 0 && <LibraryEmpty icon={<FileAudio />} title="Nessuna missione personale" copy="Importa un brano, scegli l’estratto e salvalo: lo ritroverai qui." />}
          {view === 'curated' && curated.map((song) => <article className={`song-card ${song.id === recommendedSongId ? 'recommended' : ''}`} key={song.id}>
            <div className="song-index">{song.id === recommendedSongId ? <Sparkles /> : String(song.difficulty).padStart(2,'0')}</div>
            <div className="song-title"><span>{song.artist}</span><h3>{song.title}</h3><p>{song.lessonFit}</p></div>
            <div className="difficulty-dots" aria-label={`Difficoltà ${song.difficulty} su 5`}>{[1,2,3,4,5].map((dot) => <i className={dot <= song.difficulty ? 'on' : ''} key={dot} />)}</div>
            <div className="technique-tags">{song.techniques.slice(0,3).map((tag) => <span key={tag}>{translateTechnique(tag)}</span>)}</div>
            <div className="song-actions"><button className={wishlist.has(song.id) ? 'saved' : ''} onClick={() => toggleWishlist(song.id)}>{wishlist.has(song.id) ? 'In lista' : 'Salva'}</button><button className={storedCatalogIds.has(song.id) ? 'file-loaded' : ''} onClick={() => onImportLocal(song.id)}>{storedCatalogIds.has(song.id) ? <><CheckCircle2 /> Caricato</> : <>Ho il file <ChevronRight /></>}</button></div>
          </article>)}

          {view === 'files' && storedSongs.map((stored) => <article className="stored-song-row" key={stored.id}><span className="source-symbol"><Archive /></span><div><small>{stored.catalogId ? 'ASSOCIATO AL CATALOGO' : 'DA ASSOCIARE'} · {formatBytes(stored.sizeBytes)}</small><h3>{stored.title ?? stored.originalName}</h3><p>{stored.artist ? `${stored.artist} · ${stored.originalName}` : stored.originalName}</p></div><span className={stored.catalogId ? 'stored-match matched' : 'stored-match'}>{stored.catalogId ? <><CheckCircle2 /> Riconosciuto</> : 'Nome non riconosciuto'}</span><button onClick={() => void analyzeStored(stored)} disabled={loadingStoredId === stored.id}>{loadingStoredId === stored.id ? <LoaderCircle className="spin" /> : <Play />} Analizza</button></article>)}
          {view === 'files' && storedSongs.length === 0 && <LibraryEmpty icon={<Archive />} title="Nessun file caricato" copy="Puoi selezionare l’intera cartella musicale in una sola volta. RiffPath copierà e assocerà automaticamente i nomi riconosciuti." />}

          {view === 'metadata' && metadata.map((song) => <article className="online-song-row metadata-song-row" key={song.id}><span className="source-symbol"><BookAudio /></span><div><small>ALBUM MUSICBRAINZ · {song.firstReleaseDate?.slice(0,4) ?? 'DATA N/D'} · IDENTITÀ {Math.round(song.identityConfidence * 100)}%</small><h3>{song.title}</h3><p>{song.artist}{song.releaseTitle ? ` · ${song.releaseTitle}` : ''}{song.disambiguation ? ` · ${song.disambiguation}` : ''}</p><small className="metadata-match-reason">{song.matchReason}</small></div><div className="commercial-source-actions">{buildSongSourceLinks(song.title, song.artist).map((source) => <button className={source.purpose === 'buy-file' ? 'store-source' : source.purpose === 'tab-reference' ? 'tab-source' : ''} onClick={() => window.riffPath?.openSourceUrl(source.url)} title={source.purpose === 'buy-file' ? 'Cerca una copia digitale acquistabile' : source.purpose === 'tab-reference' ? 'Cerca una tablatura di riferimento da confrontare' : 'Ascolta sul servizio ufficiale'} key={source.id}>{source.purpose === 'buy-file' ? <ShoppingBag /> : source.purpose === 'tab-reference' ? <FileSearch /> : <Headphones />}{source.label}</button>)}</div><button className="associate-file" onClick={() => onImportLocal()}>Associa file locale <ChevronRight /></button></article>)}
          {view === 'metadata' && !busy && metadata.length === 0 && <LibraryEmpty icon={<BookAudio />} title="Cerca una discografia" copy="Trova il brano sulle fonti ufficiali, quindi associa il file che possiedi." />}

          {view === 'open' && openAudio.map((song) => <article className="online-song-row open-audio-row" key={song.id}><span className="source-symbol"><Download /></span><div><small>{song.provider} · CC {song.license} {song.licenseVersion ?? ''}</small><h3>{song.title}</h3><p>{song.creator}</p></div><button className="source-link" onClick={() => window.riffPath?.openSourceUrl(song.sourceUrl)}><ExternalLink /> Fonte</button><button onClick={() => download(song)} disabled={downloadingId === song.id}>{downloadingId === song.id ? <LoaderCircle className="spin" /> : <Download />} Scarica e analizza</button></article>)}
          {view === 'open' && !busy && openAudio.length === 0 && <LibraryEmpty icon={<ShieldCheck />} title="Cerca musica apertamente licenziata" copy="I risultati provengono da Openverse e restano attribuiti alla fonte originale." />}
          {view === 'archive' && archiveAudio.map((item) => { const job = archiveJobs[item.identifier]; const file = item.files[0]; return <article className="online-song-row open-audio-row" key={item.identifier}><span className="source-symbol"><Archive /></span><div><small>INTERNET ARCHIVE · {item.rightsStatus === 'open-license' ? 'LICENZA APERTA' : item.rightsStatus === 'public-domain' ? 'PUBBLICO DOMINIO' : 'DIRITTI NON DICHIARATI'} · {file?.format || 'AUDIO'}</small><h3>{item.title}</h3><p>{item.creator} · uploader: {item.uploader || 'non indicato'} · {file ? formatBytes(file.sizeBytes) : 'nessun file'}</p>{job && <small>Download e verifica {Math.round(job.progress * 100)}%</small>}</div><button className="source-link" onClick={() => window.riffPath?.openSourceUrl(item.sourceUrl)}><ExternalLink /> Fonte</button>{job ? <button onClick={() => void window.riffPath?.cancelArchiveDownload(job.jobId)}><X /> Annulla</button> : <button onClick={() => void downloadArchive(item)} disabled={!file}><Download /> Scarica e analizza</button>}</article> })}
          {view === 'archive' && !busy && archiveAudio.length === 0 && <LibraryEmpty icon={<Archive />} title="Cerca su Internet Archive" copy="RiffPath ispeziona i file reali, preferisce FLAC/WAV originali e verifica il fingerprint dopo il download." />}
        </div>
      </section>
    </div>
  )
}

function JourneyGroup({ title, subtitle, status, entries, recommendedSongId, storedCatalogIds, onOpen }: { title: string; subtitle: string; status: SongJourneyStatus; entries: SongJourneyEntry[]; recommendedSongId?: string; storedCatalogIds: Set<string | null>; onOpen: (songId?: string) => void }) {
  if (!entries.length) return null
  return <section className={`journey-group is-${status}`}><header><div><span>{status === 'playable-now' ? 'ORA' : status === 'project' ? 'PROSSIMO' : 'ORIZZONTE'}</span><h3>{title}</h3><p>{subtitle}</p></div><strong>{entries.length} alternative</strong></header><div className="journey-grid">{entries.map((entry) => <article className={entry.song.id === recommendedSongId ? 'recommended' : ''} key={entry.song.id}>
    <div className="journey-card-top"><span>{entry.genre} · {entry.tuning}</span><i>{entry.milestone.difficulty}/5</i></div>
    <h4>{entry.song.title}</h4><small>{entry.song.artist}</small>
    <div className="journey-milestone"><span>PUNTO D’INGRESSO</span><strong>{entry.milestone.label}</strong><p>{entry.milestone.scope}</p></div>
    <p className="journey-reason">{entry.matchReason}</p>
    <footer><span>{entry.nextMilestone ? `Poi: ${entry.nextMilestone.label}` : 'Percorso completo'}</span><button className={storedCatalogIds.has(entry.song.id) ? 'file-loaded' : ''} onClick={() => onOpen(entry.song.id)}>{storedCatalogIds.has(entry.song.id) ? <><CheckCircle2 /> Caricato</> : <>Usa il mio file <ChevronRight /></>}</button></footer>
  </article>)}</div></section>
}

function LibraryEmpty({ icon, title, copy }: { icon: React.ReactNode; title: string; copy: string }) { return <div className="library-empty"><span>{icon}</span><h3>{title}</h3><p>{copy}</p></div> }
function translateTechnique(value: Technique) { return ({ 'single-notes':'note singole','string-crossing':'cambio corda','alternate-picking':'pennata alternata','power-chords':'power chord','palm-muting':'palm muting','syncopation':'sincopi','chords':'accordi','slides':'slide','bends':'bending' })[value] }

function formatSectionTime(seconds: number) {
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`
}
function formatBytes(bytes: number) { return bytes < 1_000_000 ? `${Math.max(1, Math.round(bytes / 1_000))} KB` : `${(bytes / 1_000_000).toFixed(bytes < 10_000_000 ? 1 : 0)} MB` }
function readWishlist(): string[] { try { const value = JSON.parse(localStorage.getItem('riffpath-song-wishlist') ?? '[]'); return Array.isArray(value) ? value : [] } catch { return [] } }
