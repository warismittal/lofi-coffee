// The record vault: the audio of songs you add is kept in this browser's IndexedDB,
// so your real tracks survive a reload. Every call is best-effort — private windows
// and blocked storage simply fall back to "this session only".

const DB = 'lofi-vault', STORE = 'audio'

function open(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB, 1)
      req.onupgradeneeded = () => req.result.createObjectStore(STORE)
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => resolve(null)
    } catch { resolve(null) }
  })
}

export async function keep(id: string, blob: Blob): Promise<boolean> {
  const db = await open()
  if (!db) return false
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, 'readwrite')
      tx.objectStore(STORE).put(blob, id)
      tx.oncomplete = () => resolve(true)
      tx.onerror = () => resolve(false)
    } catch { resolve(false) }
  })
}

export async function fetchBlob(id: string): Promise<Blob | null> {
  const db = await open()
  if (!db) return null
  return new Promise((resolve) => {
    try {
      const req = db.transaction(STORE).objectStore(STORE).get(id)
      req.onsuccess = () => resolve((req.result as Blob) || null)
      req.onerror = () => resolve(null)
    } catch { resolve(null) }
  })
}

export async function forget(id: string): Promise<void> {
  const db = await open()
  if (!db) return
  try { db.transaction(STORE, 'readwrite').objectStore(STORE).delete(id) } catch { /* noop */ }
}
