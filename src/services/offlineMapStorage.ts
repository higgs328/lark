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
  signal: AbortSignal,
  onProgress: (completed: number, total: number) => void,
) {
  const { tiles: plannedTiles } = planOfflineArea(area)
  onProgress(0, plannedTiles.length)

  for (const [index, tile] of plannedTiles.entries()) {
    signal.throwIfAborted()
    const blob = await fetchOfflineTile(tile, signal)
    signal.throwIfAborted()

    await transaction([areas, tiles], 'readwrite', async (tx) => {
      const areaStore = tx.objectStore(areas)
      const tileStore = tx.objectStore(tiles)
      const previous: StoredTile | undefined = await result(tileStore.get(tile.key))
      if (!previous?.areaIds.includes(area.id)) {
        throw new Error('A saved tile is missing. Delete the area and download it again.')
      }

      // Refresh shared tiles in place and keep every linked area's size accurate.
      const delta = blob.size - previous.blob.size
      const owners: OfflineArea[] = await Promise.all(
        previous.areaIds.map((id) => result(areaStore.get(id))),
      )
      await Promise.all([
        result(tileStore.put({ ...previous, blob })),
        ...owners.map((owner) => result(areaStore.put({ ...owner, bytes: owner.bytes + delta }))),
      ])
    })

    onProgress(index + 1, plannedTiles.length)
  }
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
