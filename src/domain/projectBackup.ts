import { isPersonalLesson, type PersonalLesson } from './personalLessons'

const MAGIC = 'RIFFPATH'
const MAX_MANIFEST_BYTES = 5 * 1024 * 1024
const MAX_ARCHIVE_BYTES = 1024 * 1024 * 1024
const MAX_AUDIO_BYTES = 512 * 1024 * 1024
const MIN_AUDIO_BYTES = 44

export type BackupAudio = { id: string; name: string; mimeType: string; savedAt: number; bytes: ArrayBuffer }
export type BackupPayload = { lessons: PersonalLesson[]; settings: Record<string, string>; audio: BackupAudio[] }
export type BackupPreview = { lessons: number; audioFiles: number; audioBytes: number; createdAt: string }

type Manifest = {
  format: 'riffpath-backup'; version: 1; createdAt: string
  lessons: PersonalLesson[]; settings: Record<string, string>
  audio: Array<{ id: string; name: string; mimeType: string; savedAt: number; offset: number; length: number }>
}

export function encodeBackup(payload: BackupPayload) {
  let offset = 0
  const manifest: Manifest = {
    format: 'riffpath-backup', version: 1, createdAt: new Date().toISOString(),
    lessons: payload.lessons, settings: payload.settings,
    audio: payload.audio.map((file) => {
      const entry = { id: file.id, name: file.name, mimeType: file.mimeType, savedAt: file.savedAt, offset, length: file.bytes.byteLength }
      offset += file.bytes.byteLength
      return entry
    }),
  }
  const manifestBytes = new TextEncoder().encode(JSON.stringify(manifest))
  if (manifestBytes.byteLength > MAX_MANIFEST_BYTES) throw new Error('Metadati del backup troppo grandi.')
  validateManifest(manifest, offset)
  if (12 + manifestBytes.byteLength + offset > MAX_ARCHIVE_BYTES) throw new Error('Il backup supera il limite di 1 GB.')
  const archive = new Uint8Array(12 + manifestBytes.byteLength + offset)
  archive.set(new TextEncoder().encode(MAGIC), 0)
  new DataView(archive.buffer).setUint32(8, manifestBytes.byteLength, true)
  archive.set(manifestBytes, 12)
  let cursor = 12 + manifestBytes.byteLength
  payload.audio.forEach((file) => { archive.set(new Uint8Array(file.bytes), cursor); cursor += file.bytes.byteLength })
  return archive.buffer
}

export function decodeBackup(buffer: ArrayBuffer): BackupPayload & { preview: BackupPreview } {
  if (buffer.byteLength < 12 || buffer.byteLength > MAX_ARCHIVE_BYTES) throw new Error('Dimensione del backup non valida.')
  const bytes = new Uint8Array(buffer)
  if (new TextDecoder().decode(bytes.subarray(0, 8)) !== MAGIC) throw new Error('Questo non è un backup RiffPath valido.')
  const manifestLength = new DataView(buffer).getUint32(8, true)
  if (!manifestLength || manifestLength > MAX_MANIFEST_BYTES || 12 + manifestLength > buffer.byteLength) throw new Error('Manifest del backup danneggiato.')
  let manifest: Manifest
  try { manifest = JSON.parse(new TextDecoder().decode(bytes.subarray(12, 12 + manifestLength))) as Manifest } catch { throw new Error('Manifest del backup non leggibile.') }
  validateManifest(manifest, buffer.byteLength - 12 - manifestLength)
  const dataStart = 12 + manifestLength
  const audio = manifest.audio.map((entry) => ({ ...entry, bytes: buffer.slice(dataStart + entry.offset, dataStart + entry.offset + entry.length) }))
  return {
    lessons: manifest.lessons, settings: manifest.settings, audio,
    preview: { lessons: manifest.lessons.length, audioFiles: audio.length, audioBytes: audio.reduce((sum, file) => sum + file.bytes.byteLength, 0), createdAt: manifest.createdAt },
  }
}

function validateManifest(value: Manifest, availableAudioBytes: number) {
  if (value?.format !== 'riffpath-backup' || value.version !== 1 || !Array.isArray(value.lessons) || !Array.isArray(value.audio) || !value.settings || typeof value.settings !== 'object') throw new Error('Versione o struttura del backup non supportata.')
  if (value.lessons.length > 30 || value.audio.length > 30) throw new Error('Il backup supera i limiti locali.')
  if (!value.lessons.every(isPersonalLesson) || !Object.entries(value.settings).every(([key, setting]) => key.length > 0 && typeof setting === 'string')) throw new Error('Dati del profilo nel backup non validi.')
  if (!Number.isFinite(Date.parse(value.createdAt))) throw new Error('Data del backup non valida.')
  const ids = new Set<string>()
  let expectedOffset = 0
  value.audio.forEach((entry) => {
    if (!entry.id || !entry.name || ids.has(entry.id) || !Number.isSafeInteger(entry.offset) || !Number.isSafeInteger(entry.length) || entry.offset !== expectedOffset || entry.length < MIN_AUDIO_BYTES || entry.length > MAX_AUDIO_BYTES || entry.offset + entry.length > availableAudioBytes) throw new Error('Indice audio del backup danneggiato.')
    if (typeof entry.mimeType !== 'string' || !Number.isFinite(entry.savedAt)) throw new Error('Metadati audio del backup non validi.')
    ids.add(entry.id)
    expectedOffset += entry.length
  })
  if (expectedOffset !== availableAudioBytes) throw new Error('Contenuto audio del backup incompleto.')
}
