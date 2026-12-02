export type BasemapId = 'satellite' | 'topo'

const endpoint =
  'https://server.arcgisonline.com/ArcGIS/rest/services'

export const basemaps = [
  {
    id: 'satellite',
    label: 'Satellite',
    service: 'World_Imagery',
    url: `${endpoint}/World_Imagery/MapServer/tile/{z}/{y}/{x}`,
    thumbnail: `${endpoint}/World_Imagery/MapServer/tile/12/1530/1206`,
    attribution:
      'Esri, Vantor, Earthstar Geographics, and the GIS User Community',
    maxZoom: 19,
  },
  {
    id: 'topo',
    label: 'Topo',
    service: 'World_Topo_Map',
    url: `${endpoint}/World_Topo_Map/MapServer/tile/{z}/{y}/{x}`,
    thumbnail: `${endpoint}/World_Topo_Map/MapServer/tile/12/1530/1206`,
    attribution:
      'Esri, HERE, Garmin, Intermap, USGS, FAO, NPS, NRCan, GeoBase, IGN, Kadaster NL, Ordnance Survey, Esri Japan, METI, Esri China (Hong Kong), © OpenStreetMap contributors, and the GIS User Community',
    maxZoom: 19,
  },
] as const

export const defaultBasemap: BasemapId = 'satellite'