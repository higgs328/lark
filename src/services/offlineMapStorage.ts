import { fetchOfflineTile, planOfflineArea, type OfflineAreaSelection } from './offlineTiles'

export interface OfflineArea extends OfflineAreaSelection {
  id: string
  name: string
  createdAt: string
  completedAt?: string
  tileCount: number
  savedTiles: number
  bytes: number
}

interface StoredTile {
  key: string
  blob: Blob
  areaIds: string[]
}

const areas = 'areas'
const tiles = 'tiles'
const activeDownloads = new Set<string>()

function result<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function transaction<T>(
  stores: string[],
  mode: IDBTransactionMode,
  work: (transaction: IDBTransaction) => Promise<T>,
) {
  const request = indexedDB.open('lark-offline-maps', 1)
  request.onupgradeneeded = () => {
    request.result.createObjectStore(areas, { keyPath: 'id' })
    const tileStore = request.result.createObjectStore(tiles, { keyPath: 'key' })
    tileStore.createIndex('areaIds', 'areaIds', { multiEntry: true })
  }

  const db = await result(request)
  try {
    const tx = db.transaction(stores, mode)
    const done = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve()
      tx.onabort = () => reject(tx.error ?? new Error('Offline storage transaction aborted.'))
    })
    const [value] = await Promise.all([work(tx), done])
    return value
  } finally {
    db.close()
  }
}

export async function listOfflineAreas() {
  return transaction([areas], 'readonly', async (tx) => {
    const records: OfflineArea[] = await result(tx.objectStore(areas).getAll())
    return records
  })
}

export async function offlineStorageBytes() {
  return transaction(
    [tiles],
    'readonly',
    (tx) =>
      new Promise<number>((resolve, reject) => {
        let bytes = 0
        const request = tx.objectStore(tiles).openCursor()
        request.onerror = () => reject(request.error)
        request.onsuccess = () => {
          const cursor = request.result
          if (!cursor) {
            resolve(bytes)
            return
          }
          bytes += (cursor.value as StoredTile).blob.size
          cursor.continue()
        }
      }),
  )
}

export async function createOfflineArea(name: string, selection: OfflineAreaSelection) {
  if (!name.trim()) throw new Error('Enter a name for this area.')
  const plan = planOfflineArea(selection)
  const area: OfflineArea = {
    ...selection,
    extent: [...selection.extent],
    basemapIds: [...selection.basemapIds],
    id: crypto.randomUUID(),
    name: name.trim(),
    createdAt: new Date().toISOString(),
    tileCount: plan.tiles.length,
    savedTiles: 0,
    bytes: 0,
  }
  await transaction([areas], 'readwrite', async (tx) => {
    await result(tx.objectStore(areas).add(area))
  })
  return area
}

async function readStoredTile(key: string): Promise<StoredTile | undefined> {
  return transaction([tiles], 'readonly', (tx) => result(tx.objectStore(tiles).get(key)))
}

export async function readOfflineTile(key: string) {
  return (await readStoredTile(key))?.blob
}

async function saveAreaTile(id: string, key: string, blob: Blob) {
  return transaction([areas, tiles], 'readwrite', async (tx) => {
    const areaStore = tx.objectStore(areas)
    const tileStore = tx.objectStore(tiles)
    const area: OfflineArea | undefined = await result(areaStore.get(id))
    if (!area) throw new Error('This offline area was deleted.')

    const tile: StoredTile = (await result(tileStore.get(key))) ?? { key, blob, areaIds: [] }
    if (!tile.areaIds.includes(id)) {
      tile.areaIds.push(id)
      area.savedTiles++
      area.bytes += tile.blob.size
      if (area.savedTiles === area.tileCount) area.completedAt = new Date().toISOString()
      await Promise.all([result(tileStore.put(tile)), result(areaStore.put(area))])
    }
    return area
  })
}

export async function downloadOfflineArea(
  area: OfflineArea,
  signal: AbortSignal,
  onProgress: (area: OfflineArea) => void,
) {
  if (activeDownloads.has(area.id)) throw new Error('This area is already downloading.')
  activeDownloads.add(area.id)
  try {
    // Sequential requests bound load and leave a resumable checkpoint after each tile.
    for (const tile of planOfflineArea(area).tiles) {
      signal.throwIfAborted()
      const saved = await readStoredTile(tile.key)
      if (saved?.areaIds.includes(area.id)) continue
      const blob = saved?.blob ?? (await fetchOfflineTile(tile, signal))
      signal.throwIfAborted()
      onProgress(await saveAreaTile(area.id, tile.key, blob))
    }
  } finally {
    activeDownloads.delete(area.id)
  }
}

export async function refreshOfflineArea(
  area: OfflineArea,
  selection: OfflineAreaSelection,
  signal: AbortSignal,
  onProgress: (completed: number, total: number) => void,
) {
  const { tiles: plannedTiles } = planOfflineArea(selection)
  const downloaded = new Map<string, Blob>()
  onProgress(0, plannedTiles.length)

  // Keep the saved area readable until all replacement tiles are ready.
  for (const tile of plannedTiles) {
    signal.throwIfAborted()
    downloaded.set(tile.key, await fetchOfflineTile(tile, signal))
    onProgress(downloaded.size, plannedTiles.length)
  }
  signal.throwIfAborted()

  await transaction([areas, tiles], 'readwrite', async (tx) => {
    const areaStore = tx.objectStore(areas)
    const tileStore = tx.objectStore(tiles)
    const current: OfflineArea | undefined = await result(areaStore.get(area.id))
    if (!current) throw new Error('This offline area was deleted.')

    const oldTiles: StoredTile[] = await result(tileStore.index('areaIds').getAll(area.id))
    const sharedByteChanges = new Map<string, number>()
    const replacements: StoredTile[] = []
    let bytes = 0
    for (const [key, blob] of downloaded) {
      const existing: StoredTile | undefined = await result(tileStore.get(key))
      const owners = existing?.areaIds.filter((id) => id !== area.id) ?? []
      const delta = blob.size - (existing?.blob.size ?? 0)
      for (const id of owners) {
        sharedByteChanges.set(id, (sharedByteChanges.get(id) ?? 0) + delta)
      }
      replacements.push({ key, blob, areaIds: [...owners, area.id] })
      bytes += blob.size
    }

    const updatedOwners = await Promise.all(
      [...sharedByteChanges.entries()].map(async ([id, delta]) => {
        const owner: OfflineArea | undefined = await result(areaStore.get(id))
        return owner ? { ...owner, bytes: owner.bytes + delta } : undefined
      }),
    )

    signal.throwIfAborted()
    await Promise.all([
      ...oldTiles
        .filter(({ key }) => !downloaded.has(key))
        .map((tile) => {
          const areaIds = tile.areaIds.filter((id) => id !== area.id)
          return areaIds.length
            ? result(tileStore.put({ ...tile, areaIds }))
            : result(tileStore.delete(tile.key))
        }),
      ...replacements.map((tile) => result(tileStore.put(tile))),
      ...updatedOwners
        .filter((owner) => owner !== undefined)
        .map((owner) => result(areaStore.put(owner))),
      result(
        areaStore.put({
          ...current,
          ...selection,
          completedAt: new Date().toISOString(),
          tileCount: downloaded.size,
          savedTiles: downloaded.size,
          bytes,
        }),
      ),
    ])
  })
}

export async function deleteOfflineArea(id: string) {
  return transaction([areas, tiles], 'readwrite', async (tx) => {
    const store = tx.objectStore(tiles)
    const sharedTiles: StoredTile[] = await result(store.index('areaIds').getAll(id))
    await Promise.all([
      result(tx.objectStore(areas).delete(id)),
      ...sharedTiles.map((tile) => {
        tile.areaIds = tile.areaIds.filter((areaId) => areaId !== id)
        return tile.areaIds.length ? result(store.put(tile)) : result(store.delete(tile.key))
      }),
    ])
  })
}
