// These IDs also identify layers in existing offline downloads.
export type BasemapId = 'satellite' | 'topo'
export type BasemapMode = 'online' | 'offline'
export type BasemapPreference = 'auto' | 'offline'

const token = import.meta.env.VITE_MAPBOX_TOKEN?.trim()
const usgsEndpoint = 'https://basemap.nationalmap.gov/arcgis/rest/services'

function usgs(service: string, label: string, attribution: string) {
  const tiles = `${usgsEndpoint}/${service}/MapServer/tile`
  return {
    provider: 'usgs',
    service,
    label,
    url: `${tiles}/{z}/{y}/{x}`,
    thumbnail: `${tiles}/13/3061/2412`,
    attribution,
    tileSize: 256,
    minZoom: 0,
    maxZoom: 16,
  }
}

function mapbox(style: string, label: string, fallback: ReturnType<typeof usgs>) {
  if (!token?.startsWith('pk.')) return fallback
  const tiles = `https://api.mapbox.com/styles/v1/${style}/tiles/512`
  const query = '?access_token=' + encodeURIComponent(token)
  return {
    provider: 'mapbox',
    label,
    url: `${tiles}/{z}/{x}/{y}${query}`,
    thumbnail: `${tiles}/13/2412/3061${query}`,
    attribution:
      '<a href="https://www.mapbox.com/">© Mapbox</a> <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a>' +
      (style === 'mapbox/satellite-v9' ? ' <a href="https://www.maxar.com/">© Maxar</a>' : ''),
    tileSize: 512,
    minZoom: 0,
    maxZoom: 22,
  }
}

const imagery = usgs(
  'USGSImageryOnly',
  'USGS Imagery',
  'USDA and USGS The National Map: Orthoimagery',
)
const topo = usgs('USGSTopo', 'USGS Topo', 'USGS The National Map')

export const basemaps = {
  satellite: {
    online: mapbox('mapbox/satellite-v9', 'Satellite', imagery),
    offline: imagery,
  },
  topo: {
    online: mapbox('rhiggins-cvfd/cmawnbdd500sq01r2bztoclel', 'Wildland', topo),
    offline: topo,
  },
}

export const defaultBasemap: BasemapId = 'topo'
export const defaultBasemapPreference: BasemapPreference = 'auto'

export function resolveBasemapSource<M extends BasemapMode>(id: BasemapId, mode: M) {
  return basemaps[id][mode]
}
