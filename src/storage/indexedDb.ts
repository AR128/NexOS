import { reportAppError } from '../errorHandling'

const DATABASE_NAME = 'nexos'
const DATABASE_VERSION = 1
const OBJECT_STORE = 'key-value'
const LEGACY_KEYS = ['nexos:vfs-tree', 'nexos:theme-settings', 'nexos:notepad-settings']
const CHANGE_CHANNEL = 'nexos-indexeddb-changes'

let databasePromise: Promise<IDBDatabase> | null = null
let changeChannel: BroadcastChannel | null = null

function reportStorageError(error: unknown): void {
  reportAppError(error, 'Browser storage')
}

function migrateLegacyValues(database: IDBDatabase): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve()

  const legacyValues: Array<{ key: string; value: unknown }> = []
  for (const key of LEGACY_KEYS) {
    try {
      const raw = window.localStorage.getItem(key)
      if (raw !== null) legacyValues.push({ key, value: JSON.parse(raw) })
    } catch (error) {
      if (error instanceof DOMException && error.name === 'SecurityError') continue
      if (error instanceof SyntaxError) {
        reportAppError(new Error(`Legacy data for "${key}" is invalid and could not be migrated.`), 'Storage migration')
        try {
          window.localStorage.removeItem(key)
        } catch (removeError) {
          if (!(removeError instanceof DOMException && removeError.name === 'SecurityError')) {
            reportAppError(removeError, 'Storage migration')
          }
        }
        continue
      }
      throw error
    }
  }
  if (legacyValues.length === 0) return Promise.resolve()

  return new Promise((resolve, reject) => {
    const transaction = database.transaction(OBJECT_STORE, 'readwrite')
    const store = transaction.objectStore(OBJECT_STORE)
    for (const { key, value } of legacyValues) {
      const request = store.get(key)
      request.onsuccess = () => {
        if (request.result === undefined) store.put(value, key)
      }
    }
    transaction.oncomplete = () => {
      try {
        for (const { key } of legacyValues) window.localStorage.removeItem(key)
      } catch (error) {
        if (!(error instanceof DOMException && error.name === 'SecurityError')) {
          reject(error)
          return
        }
      }
      resolve()
    }
    transaction.onerror = () => reject(transaction.error ?? new Error('Legacy storage migration failed.'))
    transaction.onabort = () => reject(transaction.error ?? new Error('Legacy storage migration was aborted.'))
  })
}

function openDatabase(): Promise<IDBDatabase> {
  if (databasePromise) return databasePromise

  const pendingDatabase = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION)
    request.onupgradeneeded = () => {
      const database = request.result
      if (!database.objectStoreNames.contains(OBJECT_STORE)) {
        database.createObjectStore(OBJECT_STORE)
      }
    }
    request.onerror = () => reject(request.error ?? new Error('Unable to open NexOS IndexedDB.'))
    request.onblocked = () => reject(new Error('NexOS IndexedDB upgrade is blocked by another open tab.'))
    request.onsuccess = () => {
      const database = request.result
      database.onversionchange = () => database.close()
      void migrateLegacyValues(database).then(
        () => resolve(database),
        (error: unknown) => {
          database.close()
          databasePromise = null
          reject(error)
        },
      )
    }
  }).catch((error: unknown) => {
    databasePromise = null
    throw error
  })

  databasePromise = pendingDatabase
  return pendingDatabase
}

export async function getStoredValue<T>(key: string): Promise<T | undefined> {
  const database = await openDatabase()
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(OBJECT_STORE, 'readonly')
    const request = transaction.objectStore(OBJECT_STORE).get(key)
    request.onsuccess = () => resolve(request.result as T | undefined)
    request.onerror = () => reject(request.error ?? new Error(`Unable to read "${key}" from IndexedDB.`))
  })
}

export async function setStoredValue<T>(key: string, value: T): Promise<void> {
  const database = await openDatabase()
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(OBJECT_STORE, 'readwrite')
    transaction.objectStore(OBJECT_STORE).put(value, key)
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transaction.error ?? new Error(`Unable to write "${key}" to IndexedDB.`))
    transaction.onabort = () => reject(transaction.error ?? new Error(`Writing "${key}" to IndexedDB was aborted.`))
  })
}

export async function setStoredValues(entries: Array<{ key: string; value: unknown }>): Promise<void> {
  if (entries.length === 0) return
  const database = await openDatabase()
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(OBJECT_STORE, 'readwrite')
    const store = transaction.objectStore(OBJECT_STORE)
    for (const { key, value } of entries) {
      store.put(value, key)
    }
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transaction.error ?? new Error('Unable to write values to IndexedDB.'))
    transaction.onabort = () => reject(transaction.error ?? new Error('Writing values to IndexedDB was aborted.'))
  })
}

export function persistStoredValue<T>(key: string, value: T, onSaved?: () => void): void {
  void setStoredValue(key, value)
    .then(() => onSaved?.())
    .catch(reportStorageError)
}

export function notifyStoredValueChanged(key: string): void {
  if (typeof BroadcastChannel === 'undefined') return
  changeChannel ??= new BroadcastChannel(CHANGE_CHANNEL)
  changeChannel.postMessage(key)
}

export function subscribeToStoredValue(key: string, callback: () => void): () => void {
  if (typeof BroadcastChannel === 'undefined') return () => undefined
  try {
    const channel = new BroadcastChannel(CHANGE_CHANNEL)
    channel.onmessage = (event: MessageEvent<unknown>) => {
      if (event.data === key) callback()
    }
    return () => channel.close()
  } catch (error) {
    reportAppError(error, 'Cross-tab synchronization')
    return () => undefined
  }
}

export function notifyStorageFailure(error: unknown): void {
  reportStorageError(error)
}
