import type { ValidationTelemetrySession } from './validationTelemetry'

const DATABASE_NAME = 'riffpath-validation'
const DATABASE_VERSION = 1
const STORE_NAME = 'sessions'
const FALLBACK_KEY = 'riffpath-validation-telemetry-v1'

export async function saveValidationSession(session: ValidationTelemetrySession) {
  if (typeof indexedDB === 'undefined') {
    writeFallback(session)
    return
  }
  try {
    const database = await openDatabase()
    try {
      await transaction(database, 'readwrite', (store) => store.put(session))
    } finally {
      database.close()
    }
  } catch {
    // Browsers can disable IndexedDB in private or restricted contexts. Keep a
    // small local fallback so a validation session is not silently lost.
    writeFallback(session)
  }
}

export async function listValidationSessions(): Promise<ValidationTelemetrySession[]> {
  if (typeof indexedDB === 'undefined') return readFallback()
  try {
    const database = await openDatabase()
    try {
      const sessions = await transaction<ValidationTelemetrySession[]>(database, 'readonly', (store) => store.getAll())
      return sessions.sort((left, right) => right.startedAt.localeCompare(left.startedAt))
    } finally {
      database.close()
    }
  } catch {
    return readFallback()
  }
}

export async function deleteValidationSessions() {
  if (typeof indexedDB === 'undefined') {
    localStorage.removeItem(FALLBACK_KEY)
    return
  }
  try {
    const database = await openDatabase()
    try {
      await new Promise<void>((resolve, reject) => {
        const request = database.transaction(STORE_NAME, 'readwrite').objectStore(STORE_NAME).clear()
        request.onsuccess = () => resolve()
        request.onerror = () => reject(request.error ?? new Error('Impossibile cancellare la telemetria.'))
      })
    } finally {
      database.close()
    }
  } catch {
    localStorage.removeItem(FALLBACK_KEY)
  }
}

function writeFallback(session: ValidationTelemetrySession) {
  const sessions = readFallback()
  const next = [...sessions.filter((item) => item.id !== session.id), session].slice(-30)
  try { localStorage.setItem(FALLBACK_KEY, JSON.stringify(next)) } catch { /* quota is best-effort in restricted contexts */ }
}

function readFallback() {
  try {
    const value = JSON.parse(localStorage.getItem(FALLBACK_KEY) ?? '[]')
    return Array.isArray(value) ? value as ValidationTelemetrySession[] : []
  } catch { return [] }
}

function openDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION)
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) request.result.createObjectStore(STORE_NAME, { keyPath: 'id' })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('Archivio telemetria non disponibile.'))
  })
}

function transaction<T = undefined>(
  database: IDBDatabase,
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>,
) {
  return new Promise<T>((resolve, reject) => {
    const current = database.transaction(STORE_NAME, mode)
    const request = operation(current.objectStore(STORE_NAME))
    let result: T
    request.onsuccess = () => { result = request.result }
    request.onerror = () => reject(request.error ?? new Error('Operazione telemetria non riuscita.'))
    current.oncomplete = () => resolve(result)
    current.onabort = () => reject(current.error ?? new Error('Scrittura telemetria interrotta.'))
  })
}
