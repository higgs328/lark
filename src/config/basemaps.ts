export type BasemapId = 'satellite' | 'topo'
export type BasemapMode = 'online' | 'offline'
export type BasemapPreference = 'auto' | 'offline'

interface RasterBasemapSource {
  provider: 'esri' | 'usgs'
  label: string
  service: string
  type: 'raster'
  url: string
  thumbnail: string
  attribution: string
  minZoom: number
  maxZoom: number
}

interface BasemapDefinition {
  label: string
  online: RasterBasemapSource
  offline: RasterBasemapSource
}

const esriEndpoint = 'https://server.arcgisonline.com/ArcGIS/rest/services'
const usgsEndpoint = 'https://basemap.nationalmap.gov/arcgis/rest/services'
const bearMountainPreviewTile = '13/3061/2412'

const usgsTopo = {
  provider: 'usgs',
  type: 'raster',
  label: 'USGS Topo',
  service: 'USGSTopo',
  url: `${usgsEndpoint}/USGSTopo/MapServer/tile/{z}/{y}/{x}`,
  thumbnail: `${usgsEndpoint}/USGSTopo/MapServer/tile/${bearMountainPreviewTile}`,
  attribution: 'USGS The National Map',
  minZoom: 0,
  maxZoom: 16,
} as const satisfies RasterBasemapSource

export const basemaps = {
  satellite: {
    label: 'Satellite',
    online: {
      provider: 'esri',
      type: 'raster',
      label: 'Esri World Imagery',
      service: 'World_Imagery',
      url: `${esriEndpoint}/World_Imagery/MapServer/tile/{z}/{y}/{x}`,
      thumbnail: `${esriEndpoint}/World_Imagery/MapServer/tile/${bearMountainPreviewTile}`,
      attribution: 'Esri, Vantor, Earthstar Geographics, and the GIS User Community',
      minZoom: 0,
      maxZoom: 19,
    },
    offline: {
      provider: 'usgs',
      type: 'raster',
      label: 'USGS Imagery',
      service: 'USGSImageryOnly',
      url: `${usgsEndpoint}/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}`,
      thumbnail: `${usgsEndpoint}/USGSImageryOnly/MapServer/tile/${bearMountainPreviewTile}`,
      attribution: 'USDA and USGS The National Map: Orthoimagery',
      minZoom: 0,
      maxZoom: 16,
    },
  },
  topo: {
    label: 'Topo',
    online: usgsTopo,
    offline: usgsTopo,
  },
} as const satisfies Record<BasemapId, BasemapDefinition>

export const defaultBasemap: BasemapId = 'topo'
export const defaultBasemapPreference: BasemapPreference = 'auto'

export function resolveBasemapSource(id: BasemapId, mode: BasemapMode) {
  return basemaps[id][mode]
}
