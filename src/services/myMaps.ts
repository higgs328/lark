import ImageTileSource from 'ol/source/ImageTile'
import TileGrid from 'ol/tilegrid/TileGrid'
import { transformExtent } from 'ol/proj'
import type { Extent } from 'ol/extent'

export interface MyMap {
  id: string
  name: string
  year: number
  filename: string
  projection: string
  extent: Extent
  resolutions: number[]
}

const size = 512
const maps = 'maps'
const tiles = 'tiles'

function result<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function store<T>(mode: IDBTransactionMode, work: (tx: IDBTransaction) => IDBRequest<T>) {
  const request = indexedDB.open('lark-my-maps', 1)
  request.onupgradeneeded = () => {
    request.result.createObjectStore(maps, { keyPath: 'id' })
    request.result.createObjectStore(tiles)
  }
  const db = await result(request)
  try {
    const tx = db.transaction([maps, tiles], mode)
    const done = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve()
      tx.onabort = () => reject(tx.error)
    })
    const [value] = await Promise.all([result(work(tx)), done])
    return value
  } finally {
    db.close()
  }
}

export function listMyMaps(): Promise<MyMap[]> {
  return store('readonly', (tx) => tx.objectStore(maps).getAll())
}

export function removeMyMap(id: string) {
  return store('readwrite', (tx) => {
    tx.objectStore(tiles).delete(IDBKeyRange.bound([id], [id, []]))
    return tx.objectStore(maps).delete(id)
  })
}

export function mapExtent(item: MyMap) {
  return transformExtent(item.extent, item.projection, 'EPSG:3857')
}

export function myMapSource(item: MyMap) {
  const { extent, resolutions, projection, id } = item
  return new ImageTileSource({
    projection,
    wrapX: false,
    transition: 0,
    tileGrid: new TileGrid({ extent, resolutions, tileSize: size }),
    loader: async (z, x, y) => {
      const tile: Blob = await store('readonly', (tx) => tx.objectStore(tiles).get([id, z, x, y]))
      if (!tile) throw new Error('Missing map tile')
      return createImageBitmap(tile)
    },
  })
}

export async function importMyMap(
  file: File,
  name: string,
  year: number,
  progress: (percent: number) => void,
  signal: AbortSignal,
) {
  const { fromBlob } = await import('geotiff')
  const image = await (await fromBlob(file)).getImage()
  const keys = image.getGeoKeys()
  const code = keys?.ProjectedCSTypeGeoKey ?? keys?.GeographicTypeGeoKey
  const directory = image.getFileDirectory()
  if ((code !== 3857 && code !== 4326) || directory.getValue('ModelTransformation'))
    throw new Error('Choose a north-up GeoTIFF in EPSG:3857 or EPSG:4326.')
  const [dx, dy] = image.getResolution()
  const extent = image.getBoundingBox()
  if (
    !dx ||
    !dy ||
    dx <= 0 ||
    dy >= 0 ||
    Math.abs(dx + dy) > dx * 0.00001 ||
    !extent.every(Number.isFinite)
  )
    throw new Error('This map needs north-up, square pixels.')
  const bands = image.getSamplesPerPixel()
  const photo = directory.getValue('PhotometricInterpretation')
  if (
    !((photo === 2 && (bands === 3 || bands === 4)) || (photo === 1 && bands === 1)) ||
    Array.from({ length: bands }, (_, i) => image.getBitsPerSample(i)).some((bits) => bits !== 8)
  )
    throw new Error('Choose an 8-bit RGB or grayscale GeoTIFF.')
  const width = image.getWidth(),
    height = image.getHeight()
  const maxZoom = Math.max(0, Math.ceil(Math.log2(Math.max(width, height) / size)))
  const resolutions = Array.from({ length: maxZoom + 1 }, (_, i) => dx * 2 ** (maxZoom - i))
  const id = crypto.randomUUID()
  const item: MyMap = {
    id,
    name,
    year,
    filename: file.name,
    projection: 'EPSG:' + code,
    extent,
    resolutions,
  }
  const nodata = image.getGDALNoData()
  const pending: { key: IDBValidKey[]; blob: Blob }[] = []
  const total = Math.ceil(width / size) * Math.ceil(height / size)
  let count = 0

  // Build each parent from four children. Keep only one decoded branch in memory.
  async function build(z: number, x: number, y: number) {
    signal.throwIfAborted()
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    const ctx = canvas.getContext('2d')!
    if (z === maxZoom) {
      const left = x * size,
        top = y * size
      const w = Math.min(size, width - left),
        h = Math.min(size, height - top)
      const pixels = await image.readRasters({
        window: [left, top, left + w, top + h],
        interleave: true,
      })
      const rgba = ctx.createImageData(w, h)
      for (let i = 0, j = 0; i < pixels.length; i += bands, j += 4) {
        const r = pixels[i]!,
          g = bands === 1 ? r : pixels[i + 1]!,
          b = bands === 1 ? r : pixels[i + 2]!
        rgba.data[j] = r
        rgba.data[j + 1] = g
        rgba.data[j + 2] = b
        rgba.data[j + 3] =
          r === nodata && g === nodata && b === nodata ? 0 : bands === 4 ? pixels[i + 3]! : 255
      }
      ctx.putImageData(rgba, 0, 0)
      progress(Math.floor((++count / total) * 99))
    } else {
      const span = size * 2 ** (maxZoom - z - 1)
      for (let k = 0; k < 4; k++) {
        const col = k % 2,
          row = Math.floor(k / 2)
        const cx = x * 2 + col,
          cy = y * 2 + row
        if (cx * span >= width || cy * span >= height) continue
        const child = await build(z + 1, cx, cy)
        ctx.drawImage(child, (col * size) / 2, (row * size) / 2, size / 2, size / 2)
        child.width = 0
      }
    }
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not encode tile.')))),
    )
    pending.push({ key: [id, z, x, y], blob })
    return canvas
  }
  await build(0, 0, 0)
  signal.throwIfAborted()
  progress(100)
  await store('readwrite', (tx) => {
    const table = tx.objectStore(tiles)
    for (const tile of pending) table.add(tile.blob, tile.key)
    return tx.objectStore(maps).add(item)
  })
  return item
}
