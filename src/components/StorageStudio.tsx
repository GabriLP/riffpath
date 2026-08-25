import { useCallback, useEffect, useRef, useState } from 'react'
import { AlertTriangle, Database, Download, HardDrive, Layers3, RefreshCw, ShieldCheck, Trash2, Upload, X } from 'lucide-react'
import { deleteBackingAudios, exportBackingAudios, listBackingAudio, saveBackingAudio } from '../audio/backingAudioStore'
import type { PersonalLesson } from '../domain/personalLessons'
import { savePersonalLessons } from '../domain/personalLessons'
import { buildStorageInventory, type StorageInventory } from '../domain/storageInventory'
import { decodeBackup, encodeBackup, type BackupPayload, type BackupPreview } from '../domain/projectBackup'
import { deleteValidationSessions, listValidationSessions } from '../domain/validationTelemetryStore'
import { serializeValidationExport, summarizeValidationSessions, validationCsv, type ValidationTelemetrySession } from '../domain/validationTelemetry'

type StorageEstimate = { usage: number; quota: number }

export function StorageStudio({ personalLessons, onLessonsChange, onClose }: { personalLessons: PersonalLesson[]; onLessonsChange: (lessons: PersonalLesson[]) => void; onClose: () => void }) {
  const [inventory, setInventory] = useState<StorageInventory | null>(null)
  const [estimate, setEstimate] = useState<StorageEstimate>({ usage: 0, quota: 0 })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [pendingDelete, setPendingDelete] = useState<string | null>(null)
  const [confirmCleanup, setConfirmCleanup] = useState(false)
  const [restore, setRestore] = useState<{ payload: BackupPayload; preview: BackupPreview } | null>(null)
  const [validationSessions, setValidationSessions] = useState<ValidationTelemetrySession[]>([])
  const [confirmTelemetryCleanup, setConfirmTelemetryCleanup] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)

  const refresh = useCallback(async () => {
    setError(null)
    try {
      const [audioFiles, browserEstimate, sessions] = await Promise.all([
        listBackingAudio(),
        navigator.storage?.estimate?.() ?? Promise.resolve({ usage: 0, quota: 0 }),
        listValidationSessions(),
      ])
      setInventory(buildStorageInventory(audioFiles, personalLessons))
      setEstimate({ usage: browserEstimate.usage ?? 0, quota: browserEstimate.quota ?? 0 })
      setValidationSessions(sessions)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Non riesco a leggere l’archivio locale.')
    }
  }, [personalLessons])

  useEffect(() => { void refresh() }, [refresh])
  useEffect(() => window.riffPath?.onBackupV2Progress((update) => {
    if (update.status === 'completed') setNotice(`Backup v2 completato: ${update.destination || 'file selezionato'}.`)
    if (update.status === 'failed' || update.status === 'cancelled') setError(update.error || 'Backup v2 interrotto.')
    if (update.status === 'writing' && update.totalBytes) setNotice(`Backup v2 in scrittura · ${Math.round((update.progress || 0) * 100)}% · ${update.file || ''}`)
  }), [])

  const removeIds = async (ids: string[]) => {
    setBusy(true)
    setError(null)
    try {
      await deleteBackingAudios(ids)
      setPendingDelete(null)
      setConfirmCleanup(false)
      await refresh()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Pulizia archivio non riuscita.')
    } finally {
      setBusy(false)
    }
  }

  const linkedLessons = inventory?.projects.reduce((sum, project) => sum + project.lessons.length, 0) ?? 0
  const quotaRatio = estimate.quota ? Math.min(100, estimate.usage / estimate.quota * 100) : 0
  const validationSummary = summarizeValidationSessions(validationSessions)

  const exportValidation = (format: 'json' | 'csv') => {
    const content = format === 'json' ? serializeValidationExport(validationSessions) : validationCsv(validationSessions)
    const blob = new Blob([content], { type: format === 'json' ? 'application/json' : 'text/csv' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `RiffPath-validation-${new Date().toISOString().slice(0, 10)}.${format}`
    anchor.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1_000)
    setNotice(`Export ${format.toUpperCase()} creato: ${validationSummary.sessions} sessioni, ${validationSummary.frames} frame.`)
  }

  const clearValidation = async () => {
    if (!confirmTelemetryCleanup) { setConfirmTelemetryCleanup(true); return }
    setBusy(true)
    try {
      await deleteValidationSessions()
      setValidationSessions([])
      setConfirmTelemetryCleanup(false)
      setNotice('Telemetria di validazione eliminata dall’archivio locale.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Pulizia telemetria non riuscita.')
    } finally { setBusy(false) }
  }

  const createBackup = async (legacyV1 = false) => {
    setBusy(true); setError(null); setNotice(null)
    try {
      if (!legacyV1 && window.riffPath?.exportBackupV2) {
        const result = await window.riffPath.exportBackupV2()
        if (!result.cancelled) setNotice('Backup v2 avviato: database, manifest e asset vengono copiati in streaming.')
        return
      }
      const referencedIds = [...new Set(personalLessons.map(({ lesson }) => lesson.backingTrack?.audioId).filter((id): id is string => Boolean(id)))]
      const audio = await exportBackingAudios(referencedIds)
      const settings = Object.fromEntries(PORTABLE_SETTING_KEYS.flatMap((key) => { const value = localStorage.getItem(key); return value === null ? [] : [[key, value]] }))
      const bytes = encodeBackup({ lessons: personalLessons, settings, audio })
      const url = URL.createObjectURL(new Blob([bytes], { type: 'application/x-riffpath-backup' }))
      const anchor = document.createElement('a'); anchor.href = url; anchor.download = `RiffPath-backup-${new Date().toISOString().slice(0, 10)}.riffpath`; anchor.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1_000)
      setNotice(`Backup v1 compatibile creato: ${personalLessons.length} missioni e ${audio.length} backing.`)
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Creazione backup non riuscita.') } finally { setBusy(false) }
  }

  const restoreBackupV2 = async () => {
    if (!window.riffPath?.restoreBackupV2) return
    setBusy(true); setError(null); setNotice(null)
    try {
      const result = await window.riffPath.restoreBackupV2()
      if (!result.cancelled) setNotice('Backup v2 verificato e preparato. Chiudi e riapri RiffPath per applicarlo; i dati attuali saranno conservati in una cartella pre-restore recuperabile.')
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Ripristino v2 non riuscito.') } finally { setBusy(false) }
  }

  const inspectBackup = async (file: File) => {
    setError(null); setNotice(null)
    try { const decoded = decodeBackup(await file.arrayBuffer()); setRestore({ payload: decoded, preview: decoded.preview }) }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Backup non leggibile.'); setRestore(null) }
  }

  const applyRestore = async () => {
    if (!restore) return
    setBusy(true); setError(null); setNotice(null)
    try {
      for (const audio of restore.payload.audio) await saveBackingAudio(audio.id, new File([audio.bytes], audio.name, { type: audio.mimeType }))
      const next = savePersonalLessons(localStorage, restore.payload.lessons.map((item) => item.lesson))
      Object.entries(restore.payload.settings).forEach(([key, value]) => { if (PORTABLE_SETTING_KEYS.includes(key)) localStorage.setItem(key, value) })
      onLessonsChange(next); setRestore(null); setNotice('Ripristino completato. Missioni e audio sono già disponibili; le preferenze saranno attive al prossimo avvio.'); await refresh()
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Ripristino non riuscito.') } finally { setBusy(false) }
  }

  return <div className="feature-overlay" role="dialog" aria-modal="true" aria-labelledby="storage-title">
    <section className="storage-studio">
      <header className="feature-header">
        <div className="feature-lockup"><span><HardDrive /></span><div><small>SETUP · LOCAL FIRST</small><h2 id="storage-title">Archivio locale</h2></div></div>
        <div className="storage-header-total"><strong>{formatBytes(inventory?.totalAudioBytes ?? 0)}</strong><span>audio RiffPath</span></div>
        <button onClick={onClose} aria-label="Chiudi archivio"><X /></button>
      </header>

      <div className="storage-summary">
        <StorageMetric icon={<Database />} value={formatBytes(inventory?.totalAudioBytes ?? 0)} label="Backing salvate" />
        <StorageMetric icon={<Layers3 />} value={String(inventory?.projects.length ?? 0)} label="File condivisi" />
        <StorageMetric icon={<ShieldCheck />} value={String(linkedLessons)} label="Missioni protette" />
        <StorageMetric icon={<Trash2 />} value={formatBytes(inventory?.reclaimableBytes ?? 0)} label="Recuperabili" accent={Boolean(inventory?.reclaimableBytes)} />
      </div>

      <div className="storage-body">
        <div className="storage-quota-card">
          <div><span>SPAZIO DEL SITO / WINDOWS</span><strong>{formatBytes(estimate.usage)} <small>su {formatBytes(estimate.quota)}</small></strong></div>
          <div className="storage-quota-track"><i style={{ width: `${quotaRatio}%` }} /></div>
          <p>La quota comprende IndexedDB, cache e altri dati locali dell’app. Nessun contenuto viene caricato online.</p>
        </div>

        <div className="storage-quota-card validation-data-card">
          <div><span>VALIDAZIONE LOCALE · SCHEMA {1}</span><strong>{validationSummary.sessions} sessioni <small>· {validationSummary.frames} frame · {validationSummary.attempts} tentativi</small></strong></div>
          <p>Raccoglie solo telemetria strutturata del detector: note, onset, confidenza, timing, latenza e diagnostica ASIO/WASAPI. Nessun audio del microfono viene salvato.</p>
          <div className="storage-toolbar">
            <button onClick={() => exportValidation('json')} disabled={!validationSummary.sessions}><Download /> Esporta JSON</button>
            <button onClick={() => exportValidation('csv')} disabled={!validationSummary.frames}><Download /> Esporta CSV</button>
            <button className={confirmTelemetryCleanup ? 'confirm' : ''} onClick={() => void clearValidation()} disabled={busy || !validationSummary.sessions}>{confirmTelemetryCleanup ? 'Conferma eliminazione' : 'Elimina dati'}</button>
          </div>
        </div>

        {inventory?.missingAudioIds.length ? <div className="storage-warning"><AlertTriangle /><p><strong>{inventory.missingAudioIds.length} backing non disponibile.</strong> Le relative missioni restano praticabili con tablatura e metronomo; reimporta il file per ripristinare l’audio.</p></div> : null}

        <div className="storage-toolbar">
          <div><span>PROGETTI AUDIO</span><strong>{inventory?.projects.length ?? 0} file · {linkedLessons} collegamenti</strong></div>
          <button onClick={() => void refresh()} disabled={busy}><RefreshCw /> Aggiorna</button>
          <button onClick={() => void createBackup()} disabled={busy}><Download /> Esporta backup v2</button>
          <button onClick={() => void createBackup(true)} disabled={busy}><Download /> Esporta v1 compatibilità</button>
          <button onClick={() => void restoreBackupV2()} disabled={busy || !window.riffPath}><Upload /> Ripristina v2</button>
          <button onClick={() => fileInput.current?.click()} disabled={busy}><Upload /> Leggi backup v1</button>
          <input ref={fileInput} type="file" accept=".riffpath,application/x-riffpath-backup" hidden onChange={(event) => { const file = event.target.files?.[0]; if (file) void inspectBackup(file); event.target.value = '' }} />
          <button className={confirmCleanup ? 'confirm' : ''} disabled={busy || !inventory?.orphanIds.length} onClick={() => confirmCleanup ? void removeIds(inventory?.orphanIds ?? []) : setConfirmCleanup(true)}><Trash2 /> {confirmCleanup ? `Conferma · ${formatBytes(inventory?.reclaimableBytes ?? 0)}` : 'Pulisci orfani'}</button>
        </div>

        {restore && <div className="restore-preview"><ShieldCheck /><div><span>BACKUP VERIFICATO · {new Date(restore.preview.createdAt).toLocaleString('it-IT')}</span><strong>{restore.preview.lessons} missioni · {restore.preview.audioFiles} audio · {formatBytes(restore.preview.audioBytes)}</strong><p>Il ripristino unisce i progetti al profilo attuale; gli elementi con lo stesso ID vengono aggiornati.</p></div><button onClick={() => setRestore(null)}>Annulla</button><button className="confirm" disabled={busy} onClick={() => void applyRestore()}>Ripristina ora</button></div>}

        <div className="storage-project-list" aria-live="polite">
          {!inventory ? <div className="storage-loading"><RefreshCw className="spin" /> Leggo IndexedDB…</div> : inventory.projects.length === 0 ? <div className="storage-empty"><HardDrive /><strong>Archivio audio vuoto</strong><span>Le backing importate appariranno qui.</span></div> : inventory.projects.map((project) => <article className={project.orphan ? 'orphan' : ''} key={project.id}>
            <span className="storage-file-icon"><Database /></span>
            <div className="storage-file-copy"><small>{project.orphan ? 'ORFANO · ELIMINABILE' : `${project.lessons.length} MISSIONI COLLEGATE`}</small><h3>{project.name}</h3><p>{project.lessons.length ? project.lessons.map((lesson) => lesson.sectionName ?? lesson.title).join(' · ') : 'Nessuna missione usa più questo file.'}</p></div>
            <div className="storage-file-meta"><strong>{formatBytes(project.sizeBytes)}</strong><span>{new Date(project.savedAt).toLocaleDateString('it-IT')}</span></div>
            {project.orphan ? <button className={pendingDelete === project.id ? 'confirm' : ''} disabled={busy} onClick={() => pendingDelete === project.id ? void removeIds([project.id]) : setPendingDelete(project.id)}>{pendingDelete === project.id ? 'Conferma' : <><Trash2 /> Elimina</>}</button> : <span className="storage-protected"><ShieldCheck /> Protetto</span>}
          </article>)}
        </div>
        {notice && <p className="storage-notice" role="status"><ShieldCheck /> {notice}</p>}
        {error && <p className="storage-error" role="alert">{error}</p>}
      </div>
    </section>
  </div>
}

const PORTABLE_SETTING_KEYS = ['riffpath-xp', 'riffpath-completed-lessons', 'riffpath-session-history', 'riffpath-last-report', 'riffpath-fps', 'riffpath-backing-volume', 'riffpath-tone-preset', 'riffpath-monitor-volume', 'riffpath-noise-reduction', 'riffpath-audio-profile', 'riffpath-audio-backend', 'riffpath-asio-driver', 'riffpath-song-practice-v1']

function StorageMetric({ icon, value, label, accent = false }: { icon: React.ReactNode; value: string; label: string; accent?: boolean }) {
  return <div className={accent ? 'accent' : ''}><span>{icon}</span><strong>{value}</strong><small>{label}</small></div>
}

function formatBytes(bytes: number) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB'
  if (bytes < 1_000_000) return `${Math.max(1, Math.round(bytes / 1_000))} KB`
  if (bytes < 1_000_000_000) return `${(bytes / 1_000_000).toFixed(bytes < 10_000_000 ? 1 : 0)} MB`
  return `${(bytes / 1_000_000_000).toFixed(1)} GB`
}
