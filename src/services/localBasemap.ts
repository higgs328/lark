import ImageTileSource from 'ol/source/ImageTile'
import { containsCoordinate, getWidth } from 'ol/extent'
import { get } from 'ol/proj'
import type { Coordinate } from 'ol/coordinate'
import { resolveBasemapSource, type BasemapId } from '@/config/basemaps'
import { readOfflineTile, type OfflineArea } from './offlineMapStorage'
import { offlineTile } from './offlineTiles'

const worldWidth = getWidth(get('EPSG:3857')!.getExtent())

export function findOfflineArea(areas: OfflineArea[], id: BasemapId, center: Coordinate) {
  return areas
    .filter((area) => {
      if (!area.completedAt || !area.basemapIds.includes(id)) return false
      const west = area.extent[0]!
      const offset = (center[0]! - west) % worldWidth
      const x = west + (offset < 0 ? offset + worldWidth : offset)
      return containsCoordinate(area.extent, [x, center[1]!])
    })
    .sort((a, b) => b.maxZoom - a.maxZoom)[0]
}

export function createLocalBasemap(id: BasemapId, area: OfflineArea) {
  return new ImageTileSource({
    attributions: resolveBasemapSource(id, 'offline').attribution,
    minZoom: area.minZoom,
    maxZoom: area.maxZoom,
    wrapX: true,
    loader: async (z, x, y) => {
      const blob = await readOfflineTile(offlineTile(id, z, x, y).key)
      if (blob) return createImageBitmap(blob)

      const empty = document.createElement('canvas')
      empty.width = empty.height = 256
      return empty
    },
  })
}
