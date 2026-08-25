import { useRef, useState, type DragEvent } from 'react'
import {
  AudioWaveform,
  Check,
  ChevronRight,
  Download,
  FileAudio,
  LoaderCircle,
  Music2,
  Sparkles,
  UploadCloud,
  Zap,
  X,
} from 'lucide-react'
import type { SongAnalysisState } from '../analysis/types'
import type { Lesson } from '../domain/lesson'
import type { ToneSuggestion } from '../domain/tone'
import { TranscriptionEditor } from './TranscriptionEditor'

type Props = {
  state: SongAnalysisState
  onFile: (file: File) => void
  onFiles: (files: File[]) => Promise<{ saved: number; matched: number; unmatched: number }>
  onInstallEngine: () => void
  onSeparate: () => void
  onTranscribe: () => void
  onCreateLessons: (lessons: Lesson[]) => void | Promise<void>
  onSuggestTone: (startSeconds: number, endSeconds: number) => ToneSuggestion | null
  onReset: () => void
  onClose: () => void
}

const ACCEPTED_EXTENSIONS = ['mp3', 'wav', 'flac', 'ogg', 'm4a']

export function ImportStudio({ state, onFile, onFiles, onInstallEngine, onSeparate, onTranscribe, onCreateLessons, onSuggestTone, onReset, onClose }: Props) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const [loadingDemo, setLoadingDemo] = useState(false)
  const [savingBatch, setSavingBatch] = useState(false)
  const [batchSummary, setBatchSummary] = useState<{ saved: number; matched: number; unmatched: number; rejected: number } | null>(null)
  const [batchError, setBatchError] = useState<string | null>(null)
  const metadata = state.metadata
  const hasSong = metadata !== null

  const chooseFiles = async (selected: FileList | File[]) => {
    const all = Array.from(selected)
    const accepted = all.filter((file) => ACCEPTED_EXTENSIONS.includes(file.name.split('.').pop()?.toLowerCase() ?? ''))
    if (!accepted.length) return
    setSavingBatch(true)
    setBatchError(null)
    try {
      const result = await onFiles(accepted)
      setBatchSummary({ ...result, rejected: all.length - accepted.length })
    } catch (cause) {
      setBatchError(cause instanceof Error ? cause.message : 'Importazione multipla non riuscita.')
    } finally {
      setSavingBatch(false)
    }
  }

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setDragging(false)
    void chooseFiles(event.dataTransfer.files)
  }

  const loadDemo = async () => {
    setLoadingDemo(true)
    try {
      const response = await fetch(new URL('demo/riffpath-original-guitar-demo.wav', document.baseURI))
      if (!response.ok) throw new Error('Demo non disponibile')
      const bytes = await response.arrayBuffer()
      onFile(new File([bytes], 'RiffPath Guitar Demo.wav', { type: 'audio/wav' }))
    } finally {
      setLoadingDemo(false)
    }
  }

  return (
    <div className="import-overlay" role="dialog" aria-modal="true" aria-labelledby="import-title">
      <div className="import-studio">
        <header className="import-header">
          <div className="import-lockup">
            <span><Music2 size={18} /></span>
            <div>
              <small>SONG INTAKE / LOCAL 01</small>
              <h2 id="import-title">Trasforma un brano in una lezione</h2>
            </div>
          </div>
          <div className="import-safety"><i /> Il file resta su questo PC</div>
          <button className="close-import" onClick={onClose} aria-label="Chiudi importazione"><X /></button>
        </header>

        <div className={`import-body ${state.notes.length > 0 ? 'has-transcription' : ''}`}>
          <aside className="intake-column">
            <span className="column-index">01 / SORGENTE</span>
            <div
              className={`drop-zone ${dragging ? 'dragging' : ''} ${hasSong ? 'has-file' : ''}`}
              onDragEnter={() => setDragging(true)}
              onDragLeave={() => setDragging(false)}
              onDragOver={(event) => event.preventDefault()}
              onDrop={onDrop}
            >
              {metadata ? (
                <>
                  <div className="file-disc"><AudioWaveform /><i /></div>
                  <strong>{metadata.name}</strong>
                  <span>{formatBytes(metadata.sizeBytes)} · {formatDuration(metadata.durationSeconds)}</span>
                  <button onClick={() => inputRef.current?.click()} disabled={savingBatch}>{savingBatch ? 'Archivio i file…' : 'Aggiungi altri file'}</button>
                </>
              ) : (
                <>
                  <UploadCloud size={30} />
                  <strong>Trascina qui uno o tutti i brani</strong>
                  <span>MP3, WAV, FLAC, OGG o M4A · selezione multipla</span>
                  <div className="source-actions">
                    <button onClick={() => inputRef.current?.click()} disabled={savingBatch}>{savingBatch ? 'Copio nell’archivio…' : 'Scegli tutti dal PC'}</button>
                    <button className="demo-file-button" onClick={loadDemo} disabled={loadingDemo}>
                      {loadingDemo ? 'Carico il demo…' : 'Demo chitarra isolata'}
                    </button>
                  </div>
                </>
              )}
              <input
                ref={inputRef}
                type="file"
                multiple
                accept="audio/mpeg,audio/wav,audio/flac,audio/ogg,audio/mp4,.mp3,.wav,.flac,.ogg,.m4a"
                onChange={(event) => { if (event.target.files) void chooseFiles(event.target.files); event.target.value = '' }}
                hidden
              />
            </div>

            {batchSummary && <div className="batch-import-summary" role="status"><Check /><div><strong>{batchSummary.saved} file conservati</strong><span>{batchSummary.matched} associati automaticamente · {batchSummary.unmatched} da associare{batchSummary.rejected ? ` · ${batchSummary.rejected} ignorati` : ''}</span></div></div>}
            {batchError && <div className="analysis-error" role="alert">{batchError}</div>}

            <div className="format-note">
              <FileAudio size={16} />
              <p><strong>Niente cloud.</strong> I file vengono copiati nell’archivio stabile di RiffPath e restano disponibili nelle Alpha successive.</p>
            </div>
          </aside>

          <section className="analysis-column">
            <span className="column-index">02 / ANALISI</span>
            {!hasSong && state.phase !== 'decoding' ? (
              <EmptyAnalysis />
            ) : state.phase === 'decoding' ? (
              <div className="analysis-loading">
                <LoaderCircle className="spin" />
                <strong>Sto leggendo la struttura audio</strong>
                <span>Decodifica, resampling e analisi del ritmo…</span>
              </div>
            ) : metadata ? (
              <>
                <div className="waveform-panel">
                  <div className="waveform-ruler"><span>00:00</span><span>{formatDuration(metadata.durationSeconds / 2)}</span><span>{formatDuration(metadata.durationSeconds)}</span></div>
                  <div className="song-waveform" aria-label="Forma d’onda del brano">
                    {metadata.waveform.map((peak, index) => (
                      <i key={index} style={{ height: `${Math.max(4, peak * 100)}%` }} />
                    ))}
                  </div>
                </div>

                <div className="audio-facts">
                  <Fact value={metadata.estimatedBpm ? String(metadata.estimatedBpm) : '—'} label="BPM stimati" accent />
                  <Fact value={`${(metadata.originalSampleRate / 1000).toFixed(1)}k`} label="decode rate" />
                  <Fact value={metadata.channels === 1 ? 'Mono' : 'Stereo'} label="canali" />
                  <Fact value={formatDuration(metadata.durationSeconds)} label="durata" />
                </div>

                <Pipeline state={state} />
              </>
            ) : null}
          </section>

          <aside className="result-column">
            <span className="column-index">03 / OUTPUT DIDATTICO</span>
            {state.notes.length > 0 ? (
              <TranscriptionEditor state={state} onCreateLessons={onCreateLessons} onSuggestTone={onSuggestTone} />
            ) : (
              <div className="result-placeholder">
                <div className="ghost-tab" aria-hidden="true">
                  {Array.from({ length: 6 }, (_, index) => <i key={index} />)}
                  <span>?</span>
                </div>
                <h3>La tablatura nascerà qui.</h3>
                <p>Separa prima la chitarra con Demucs, poi Basic Pitch trasformerà lo stem isolato in note e diteggiature.</p>
              </div>
            )}

            {hasSong && state.phase !== 'complete' && (
              <AnalysisActions state={state} onInstallEngine={onInstallEngine} onSeparate={onSeparate} onTranscribe={onTranscribe} />
            )}

            {state.phase === 'complete' && (
              <button className="reset-analysis" onClick={onReset}>Analizza un altro brano</button>
            )}
            {state.error && <div className="analysis-error">{state.error}</div>}
          </aside>
        </div>
      </div>
    </div>
  )
}

function EmptyAnalysis() {
  return (
    <div className="empty-analysis">
      <div className="radar-rings"><AudioWaveform /></div>
      <strong>In attesa del segnale</strong>
      <span>Carica un file per costruire la sua impronta didattica.</span>
    </div>
  )
}

function Pipeline({ state }: { state: SongAnalysisState }) {
  const transcribing = state.phase === 'transcribing'
  const complete = state.phase === 'complete'
  const separating = state.phase === 'separating'
  const separated = state.source === 'guitar'
  return (
    <div className="analysis-pipeline">
      <PipelineStep index="A" title="Decodifica audio" detail="Completata" status="done" />
      <PipelineStep index="B" title="Ritmo e struttura" detail="BPM stimato" status="done" />
      <PipelineStep
        index="C"
        title="Separa chitarra"
        detail={separated ? state.backingSource === 'no-guitar' ? 'Chitarra isolata + backing pulita' : 'Stem guitar isolato' : separating ? `${Math.round(state.progress * 100)}% · elaborazione locale` : state.demucs.message}
        status={separated ? 'done' : separating ? 'running' : state.demucs.status === 'ready' ? 'ready' : 'queued'}
      />
      <PipelineStep
        index="D"
        title="Note e tablatura"
        detail={complete ? `${state.notes.length} eventi trovati` : transcribing ? `${Math.round(state.progress * 100)}% completato` : 'Pronta per l’avvio'}
        status={complete ? 'done' : transcribing ? 'running' : 'ready'}
      />
    </div>
  )
}

function AnalysisActions({ state, onInstallEngine, onSeparate, onTranscribe }: {
  state: SongAnalysisState
  onInstallEngine: () => void
  onSeparate: () => void
  onTranscribe: () => void
}) {
  const installing = state.demucs.status === 'installing'
  const separating = state.phase === 'separating'
  const transcribing = state.phase === 'transcribing'
  const engineReady = state.demucs.status === 'ready'
  const guitarReady = state.source === 'guitar'

  if (!engineReady && !guitarReady) {
    return (
      <div className="transcribe-actions">
        <button className="transcribe-button" onClick={onInstallEngine} disabled={installing || state.demucs.status === 'checking' || state.demucs.status === 'unavailable'}>
          {installing ? <LoaderCircle className="spin" /> : <Download />}
          <span>{installing ? `${state.demucs.message} · ${Math.round(state.demucs.progress * 100)}%` : 'Installa motore chitarra'}</span>
          {!installing && <ChevronRight />}
        </button>
        <button className="mix-fallback" onClick={onTranscribe} disabled={installing}>Trascrivi comunque il mix</button>
        <p>Una tantum: PyTorch CUDA e Demucs restano sul PC. Il modello viene scaricato al primo utilizzo.</p>
      </div>
    )
  }

  return (
    <div className="transcribe-actions">
      <button className="transcribe-button" onClick={guitarReady ? onTranscribe : onSeparate} disabled={separating || transcribing}>
        {separating || transcribing ? <LoaderCircle className="spin" /> : guitarReady ? <Sparkles /> : <Zap />}
        <span>{separating ? `Separazione ${Math.round(state.progress * 100)}%` : transcribing ? `Trascrizione ${Math.round(state.progress * 100)}%` : guitarReady ? 'Trascrivi la chitarra isolata' : 'Separa la chitarra · GPU'}</span>
        {!separating && !transcribing && <ChevronRight />}
      </button>
      {!guitarReady && !separating && <button className="mix-fallback" onClick={onTranscribe}>Trascrivi invece il mix</button>}
      <p>{guitarReady ? 'Stem guitar pronto: la trascrizione userà solo questo segnale.' : state.demucs.message}</p>
    </div>
  )
}

function PipelineStep({ index, title, detail, status }: { index: string; title: string; detail: string; status: 'done' | 'queued' | 'running' | 'ready' }) {
  return (
    <div className={`pipeline-step ${status}`}>
      <span>{status === 'done' ? <Check size={13} /> : index}</span>
      <div><strong>{title}</strong><small>{detail}</small></div>
      {status === 'running' && <LoaderCircle className="spin" />}
    </div>
  )
}

function Fact({ value, label, accent = false }: { value: string; label: string; accent?: boolean }) {
  return <div className={accent ? 'accent' : ''}><strong>{value}</strong><span>{label}</span></div>
}

function formatDuration(seconds: number) {
  const safeSeconds = Number.isFinite(seconds) ? Math.max(0, seconds) : 0
  const minutes = Math.floor(safeSeconds / 60)
  return `${String(minutes).padStart(2, '0')}:${String(Math.floor(safeSeconds % 60)).padStart(2, '0')}`
}

function formatBytes(bytes: number) {
  if (bytes < 1_000_000) return `${Math.round(bytes / 1_000)} KB`
  return `${(bytes / 1_000_000).toFixed(1)} MB`
}
