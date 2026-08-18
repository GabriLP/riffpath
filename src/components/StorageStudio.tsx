import { useCallback, useEffect, useRef, useState } from 'react'
import { AlertTriangle, Database, Download, HardDrive, Layers3, RefreshCw, ShieldCheck, Trash2, Upload, X } from 'lucide-react'
import { deleteBackingAudios, exportBackingAudios, listBackingAudio, saveBackingAudio } from '../audio/backingAudioStore'
import type { PersonalLesson } from '../domain/personalLessons'
import { savePersonalLessons } from '../domain/personalLessons'
import { buildStorageInventory, type StorageInventory } from '../domain/storageInventory'
import { decodeBackup, encodeBackup, type BackupPayload, type BackupPreview } from '../domain/projectBackup'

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
  const fileInput = useRef<HTMLInputElement>(null)

  const refresh = useCallback(async () => {
    setError(null)
    try {
      const [audioFiles, browserEstimate] = await Promise.all([
        listBackingAudio(),
        navigator.storage?.estimate?.() ?? Promise.resolve({ usage: 0, quota: 0 }),
      ])
      setInventory(buildStorageInventory(audioFiles, personalLessons))
      setEstimate({ usage: browserEstimate.usage ?? 0, quota: browserEstimate.quota ?? 0 })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Non riesco a leggere l’archivio locale.')
    }
  }, [personalLessons])

  useEffect(() => { void refresh() }, [refresh])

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

  const createBackup = async () => {
    setBusy(true); setError(null); setNotice(null)
    try {
      const referencedIds = [...new Set(personalLessons.map(({ lesson }) => lesson.backingTrack?.audioId).filter((id): id is string => Boolean(id)))]
      const audio = await exportBackingAudios(referencedIds)
      const settings = Object.fromEntries(PORTABLE_SETTING_KEYS.flatMap((key) => { const value = localStorage.getItem(key); return value === null ? [] : [[key, value]] }))
      const bytes = encodeBackup({ lessons: personalLessons, settings, audio })
      const url = URL.createObjectURL(new Blob([bytes], { type: 'application/x-riffpath-backup' }))
      const anchor = document.createElement('a'); anchor.href = url; anchor.download = `RiffPath-backup-${new Date().toISOString().slice(0, 10)}.riffpath`; anchor.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1_000)
      setNotice(`Backup creato: ${personalLessons.length} missioni e ${audio.length} backing.`)
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Creazione backup non riuscita.') } finally { setBusy(false) }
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

        {inventory?.missingAudioIds.length ? <div className="storage-warning"><AlertTriangle /><p><strong>{inventory.missingAudioIds.length} backing non disponibile.</strong> Le relative missioni restano praticabili con tablatura e metronomo; reimporta il file per ripristinare l’audio.</p></div> : null}

        <div className="storage-toolbar">
          <div><span>PROGETTI AUDIO</span><strong>{inventory?.projects.length ?? 0} file · {linkedLessons} collegamenti</strong></div>
          <button onClick={() => void refresh()} disabled={busy}><RefreshCw /> Aggiorna</button>
          <button onClick={() => void createBackup()} disabled={busy}><Download /> Esporta backup</button>
          <button onClick={() => fileInput.current?.click()} disabled={busy}><Upload /> Ripristina</button>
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

const PORTABLE_SETTING_KEYS = ['riffpath-xp', 'riffpath-completed-lessons', 'riffpath-session-history', 'riffpath-last-report', 'riffpath-fps', 'riffpath-backing-volume', 'riffpath-tone-preset', 'riffpath-monitor-volume', 'riffpath-audio-profile', 'riffpath-audio-backend', 'riffpath-asio-driver', 'riffpath-song-practice-v1']

function StorageMetric({ icon, value, label, accent = false }: { icon: React.ReactNode; value: string; label: string; accent?: boolean }) {
  return <div className={accent ? 'accent' : ''}><span>{icon}</span><strong>{value}</strong><small>{label}</small></div>
}

function formatBytes(bytes: number) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB'
  if (bytes < 1_000_000) return `${Math.max(1, Math.round(bytes / 1_000))} KB`
  if (bytes < 1_000_000_000) return `${(bytes / 1_000_000).toFixed(bytes < 10_000_000 ? 1 : 0)} MB`
  return `${(bytes / 1_000_000_000).toFixed(1)} GB`
}
