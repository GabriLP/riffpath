const DATABASE_NAME = 'riffpath-local-audio'
const DATABASE_VERSION = 1
const STORE_NAME = 'backing-tracks'
const MAX_AUDIO_BYTES = 512 * 1024 * 1024

type StoredBackingAudio = {
  id: string
  blob: Blob
  name: string
  mimeType: string
  savedAt: number
}

export type BackingAudioInfo = {
  id: string
  name: string
  mimeType: string
  sizeBytes: number
  savedAt: number
}

export type BackingAudioExport = BackingAudioInfo & { bytes: ArrayBuffer }

export async function saveBackingAudio(id: string, file: File) {
  if (!id.trim()) throw new Error('Identificatore audio non valido.')
  if (file.size < 44) throw new Error('Il file audio è vuoto o incompleto.')
  if (file.size > MAX_AUDIO_BYTES) throw new Error('Il file audio supera il limite locale di 512 MB.')
  const database = await openDatabase()
  await transactionPromise(database, 'readwrite', (store) => store.put({
    id,
    blob: file,
    name: file.name,
    mimeType: file.type || 'application/octet-stream',
    savedAt: Date.now(),
  } satisfies StoredBackingAudio))
  database.close()
}

export async function loadBackingAudio(id: string): Promise<ArrayBuffer | null> {
  if (!id) return null
  const database = await openDatabase()
  const record = await transactionPromise<StoredBackingAudio | undefined>(database, 'readonly', (store) => store.get(id))
  database.close()
  return record?.blob ? record.blob.arrayBuffer() : null
}

export async function deleteBackingAudio(id: string) {
  if (!id) return
  const database = await openDatabase()
  await transactionPromise(database, 'readwrite', (store) => store.delete(id))
  database.close()
}

export async function listBackingAudio(): Promise<BackingAudioInfo[]> {
  const database = await openDatabase()
  let records: StoredBackingAudio[]
  try {
    records = await transactionPromise<StoredBackingAudio[]>(database, 'readonly', (store) => store.getAll())
  } finally {
    database.close()
  }
  return records
    .map((record) => ({ id: record.id, name: record.name, mimeType: record.mimeType, sizeBytes: record.blob.size, savedAt: record.savedAt }))
    .sort((left, right) => right.savedAt - left.savedAt)
}

export async function exportBackingAudios(ids?: readonly string[]): Promise<BackingAudioExport[]> {
  const allowed = ids ? new Set(ids) : null
  const database = await openDatabase()
  try {
    const records = await transactionPromise<StoredBackingAudio[]>(database, 'readonly', (store) => store.getAll())
    const selected = allowed ? records.filter((record) => allowed.has(record.id)) : records
    return Promise.all(selected.map(async (record) => ({
      id: record.id, name: record.name, mimeType: record.mimeType,
      sizeBytes: record.blob.size, savedAt: record.savedAt, bytes: await record.blob.arrayBuffer(),
    })))
  } finally { database.close() }
}

export async function deleteBackingAudios(ids: readonly string[]) {
  const uniqueIds = [...new Set(ids.filter((id) => id.trim()))]
  if (!uniqueIds.length) return
  const database = await openDatabase()
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, 'readwrite')
      const store = transaction.objectStore(STORE_NAME)
      uniqueIds.forEach((id) => store.delete(id))
      transaction.oncomplete = () => resolve()
      transaction.onerror = () => reject(transaction.error ?? new Error('Pulizia archivio non riuscita.'))
      transaction.onabort = () => reject(transaction.error ?? new Error('Pulizia archivio interrotta.'))
    })
  } finally {
    database.close()
  }
}

function openDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION)
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) request.result.createObjectStore(STORE_NAME, { keyPath: 'id' })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('Archivio audio locale non disponibile.'))
  })
}

function transactionPromise<T = undefined>(
  database: IDBDatabase,
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>,
) {
  return new Promise<T>((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, mode)
    const request = operation(transaction.objectStore(STORE_NAME))
    let result: T
    request.onsuccess = () => { result = request.result }
    request.onerror = () => reject(request.error ?? new Error('Operazione audio locale non riuscita.'))
    transaction.oncomplete = () => resolve(result)
    transaction.onabort = () => reject(transaction.error ?? new Error('Scrittura audio interrotta.'))
  })
}
