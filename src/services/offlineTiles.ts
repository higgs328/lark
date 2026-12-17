import { createXYZ } from 'ol/tilegrid'
import type { Extent } from 'ol/extent'
import type { Coordinate } from 'ol/coordinate'
import { basemaps, resolveBasemapSource, type BasemapId } from '@/config/basemaps'

export interface OfflineAreaSelection {
  extent: Extent
  basemapIds: BasemapId[]
  minZoom: number
  maxZoom: number
}

export interface OfflineTile {
  key: string
  url: string
}

const maxTiles = 512
const estimatedBytesPerTile = 32_768
const grid = createXYZ()

export function offlineTile(basemapId: BasemapId, z: number, x: number, y: number): OfflineTile {
  const source = resolveBasemapSource(basemapId, 'offline')
  return {
    key: `${source.provider}/${source.service}/${z}/${x}/${y}`,
    url: source.url.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y)),
  }
}

export function offlineTileAt(basemapId: BasemapId, center: Coordinate, zoom: number) {
  const [, column, row] = grid.getTileCoordForCoordAndZ(center, zoom)
  const width = 2 ** zoom
  const x = ((column! % width) + width) % width
  const y = Math.min(width - 1, Math.max(0, row!))
  return offlineTile(basemapId, zoom, x, y)
}

class OfflineTileLimitError extends Error {}

export function selectOfflineView(extent: Extent, viewZoom: number): OfflineAreaSelection {
  const basemapIds = ['topo', 'satellite'] satisfies BasemapId[]
  const sources = basemapIds.map((id) => basemaps[id].offline)
  const minNativeZoom = Math.max(...sources.map((source) => source.minZoom))
  const maxNativeZoom = Math.min(...sources.map((source) => source.maxZoom))
  const zoom = Math.max(minNativeZoom, Math.min(maxNativeZoom, Math.floor(viewZoom)))
  const minZoom = Math.max(minNativeZoom, zoom - 2)

  // Keep the overview levels and drop detail first when the extent exceeds the tile budget.
  for (let maxZoom = Math.min(maxNativeZoom, zoom + 2); maxZoom >= minZoom; maxZoom--) {
    const selection = { extent, basemapIds, minZoom, maxZoom }
    try {
      planOfflineArea(selection)
      return selection
    } catch (error) {
      if (!(error instanceof OfflineTileLimitError) || maxZoom === minZoom) throw error
    }
  }

  throw new Error('Choose a valid map zoom.')
}

export function planOfflineArea(selection: OfflineAreaSelection) {
  const { extent, basemapIds, minZoom, maxZoom } = selection
  const [west, south, east, north] = extent
  if (extent.length !== 4 || !extent.every(Number.isFinite) || west! >= east! || south! >= north!) {
    throw new Error('Select a valid map area.')
  }

  const ids = [...new Set(basemapIds)]
  if (
    !ids.length ||
    !Number.isInteger(minZoom) ||
    !Number.isInteger(maxZoom) ||
    minZoom > maxZoom
  ) {
    throw new Error('Select at least one basemap and a valid zoom range.')
  }

  const tiles: OfflineTile[] = []
  for (const id of ids) {
    const source = basemaps[id].offline
    if (minZoom < source.minZoom || maxZoom > source.maxZoom) {
      throw new Error(
        `Choose native zoom levels ${source.minZoom}–${source.maxZoom} for ${source.label}.`,
      )
    }

    for (let z = minZoom; z <= maxZoom; z++) {
      const range = grid.getTileRangeForExtentAndZ(extent, z)
      const last = 2 ** z - 1
      const minY = Math.max(0, range.minY)
      const maxY = Math.min(last, range.maxY)
      const rows = Math.max(0, maxY - minY + 1)
      const columns = Math.min(last + 1, range.getWidth())
      if (tiles.length + rows * columns > maxTiles) {
        throw new OfflineTileLimitError(
          `This area exceeds the ${maxTiles}-tile limit. Zoom in or lower the maximum download zoom.`,
        )
      }
      if (!rows) continue

      // Wrap across the antimeridian while visiting each column only once.
      const firstX = ((range.minX % (last + 1)) + last + 1) % (last + 1)
      for (let column = 0; column < columns; column++) {
        const x = (firstX + column) % (last + 1)
        for (let y = minY; y <= maxY; y++) {
          tiles.push(offlineTile(id, z, x, y))
        }
      }
    }
  }

  if (!tiles.length) throw new Error('This area has no downloadable tiles.')
  return { tiles, estimatedBytes: tiles.length * estimatedBytesPerTile }
}

export async function fetchOfflineTile(tile: OfflineTile, signal: AbortSignal) {
  const response = await fetch(tile.url, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(20_000)]),
    credentials: 'omit',
    cache: 'no-store',
  })
  if (!response.ok || !response.headers.get('Content-Type')?.startsWith('image/')) {
    throw new Error(`USGS tile download failed (HTTP ${response.status}). Try again to resume.`)
  }
  const blob = await response.blob()
  if (!blob.size) throw new Error('USGS returned an empty tile. Try again to resume.')
  return blob
}
