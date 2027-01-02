import { readJournal } from './journal'
import { listResearchTargets, type ResearchTarget } from './research'

export interface Photo {
  id: string
  blob: Blob
}

const storeName = 'photos'
const maxEdge = 2048

export async function preparePhoto(file: File): Promise<Photo> {
  const image = new Image()
  image.src = URL.createObjectURL(file)
  const canvas = document.createElement('canvas')
  try {
    await image.decode()
    const ratio = Math.min(1, maxEdge / Math.max(image.naturalWidth, image.naturalHeight))
    canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio))
    canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio))
    const context = canvas.getContext('2d')
    if (!context) throw new Error()
    context.fillStyle = '#fff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((value) => (value ? resolve(value) : reject(new Error())), 'image/jpeg', 0.86),
    )
    return { id: crypto.randomUUID(), blob }
  } finally {
    URL.revokeObjectURL(image.src)
    canvas.width = 0
  }
}

function result<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}
async function transaction<T>(
  mode: IDBTransactionMode,
  work: (store: IDBObjectStore) => Promise<T>,
) {
  const open = indexedDB.open('lark-observation-photos', 1)
  open.onupgradeneeded = () => open.result.createObjectStore(storeName)
  const db = await result(open)
  try {
    const tx = db.transaction(storeName, mode)
    const done = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve()
      tx.onabort = () => reject(tx.error)
    })
    const [value] = await Promise.all([work(tx.objectStore(storeName)), done])
    return value
  } finally {
    db.close()
  }
}

export async function readPhotos(ids: string[]): Promise<Photo[]> {
  if (!ids.length) return []
  return transaction('readonly', (store) =>
    Promise.all(
      ids.map(async (id) => {
        const blob: Blob = await result(store.get(id))
        if (!blob) throw new Error('A saved photo is missing on this device.')
        return { id, blob }
      }),
    ),
  )
}

export function photoIds(targets: Iterable<ResearchTarget>) {
  const ids = new Set<string>()
  for (const target of targets)
    for (const entry of target.observations) for (const id of entry.photos ?? []) ids.add(id)
  return ids
}

// Photos are immutable. A repeated import must never overwrite an existing image.
export async function savePhotos(photos: Photo[]) {
  if (!photos.length) return
  await transaction('readwrite', (store) =>
    Promise.all(
      photos.map(async ({ id, blob }) => {
        if ((await result(store.getKey(id))) === undefined) await result(store.add(blob, id))
      }),
    ),
  )
}

export function discardUnused(ids: Iterable<string>) {
  const candidates = [...ids]
  if (!candidates.length) return
  void transaction('readwrite', async (store) => {
    const used = photoIds(listResearchTargets())
    for (const item of readJournal().values()) if (item.kind === 'photo') used.add(item.id)
    await Promise.all(
      candidates.filter((id) => !used.has(id)).map((id) => result(store.delete(id))),
    )
  }).catch(() => undefined)
}
