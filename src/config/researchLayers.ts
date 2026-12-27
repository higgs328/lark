const elevation = 'https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer'
const geology =
  'https://gisportaldev.dot.ny.gov/server/rest/services/Environmental/Geology/MapServer'
const soils = 'https://sdmdataaccess.nrcs.usda.gov/Spatial/SDM.wms'

export const landAccess = {
  OA: { label: 'Open', color: '#16865d' },
  RA: { label: 'Restricted', color: '#d58a0b' },
  XA: { label: 'Closed', color: '#bd4043' },
  UK: { label: 'Unknown', color: '#687687' },
}

export const researchLayers = {
  hillshade: {
    label: 'Bare-earth hillshade',
    description: 'Relief for spotting terraces, benches, and breaks in slope.',
    attribution: 'USGS 3D Elevation Program',
    information: 'https://www.usgs.gov/3d-elevation-program/about-3dep-products-services',
    url: elevation,
    params: { renderingRule: JSON.stringify({ rasterFunction: 'Hillshade Multidirectional' }) },
  },
  slope: {
    label: 'Slope',
    description: 'Gray marks flatter ground. Yellow through red-brown marks steeper ground.',
    attribution: 'USGS 3D Elevation Program',
    information: 'https://www.usgs.gov/3d-elevation-program/about-3dep-products-services',
    url: elevation,
    params: { renderingRule: JSON.stringify({ rasterFunction: 'Slope Map' }) },
  },
  soils: {
    label: 'Soil map units',
    description: 'Zoom in for soil boundaries and codes. Select a map unit for soil properties.',
    attribution: 'USDA NRCS Soil Survey',
    information: 'https://websoilsurvey.nrcs.usda.gov/',
    url: soils,
    params: { LAYERS: 'MapunitPoly', VERSION: '1.1.1' },
  },
  surficial: {
    label: 'Surficial geology (NY)',
    description: 'Select a deposit on the map to see its material and code.',
    attribution: 'New York State Museum / NYSDOT',
    information: geology + '/legend',
    url: geology,
    // NYSDOT applies 45% transparency by default. Leave opacity to the slider.
    params: {
      layers: 'show:2',
      dynamicLayers: JSON.stringify([
        { id: 2, source: { type: 'mapLayer', mapLayerId: 2 }, drawingInfo: { transparency: 0 } },
      ]),
    },
  },
  bedrock: {
    label: 'Bedrock geology (NY)',
    description: 'Select a bedrock unit on the map to see its formation and age.',
    attribution: 'New York State Museum / NYSDOT',
    information: geology + '/legend',
    url: geology,
    params: { layers: 'show:1' },
  },
  publicLands: {
    label: 'Public lands (US)',
    description:
      'Select a shaded area for ownership and reported public access. Coverage is incomplete. Check local rules before visiting.',
    attribution: 'USGS Protected Areas Database (PAD-US)',
    information: 'https://www.usgs.gov/programs/gap-analysis-project/science/pad-us-web-services',
    url: 'https://services.arcgis.com/v01gqwM5QqNysAAi/arcgis/rest/services/Fee_Managers_PADUS/FeatureServer/0/query',
    params: { where: "Category = 'Fee' AND Own_Type IN ('FED','STAT','LOC','TERR')" },
  },
}

export type ResearchLayerId = keyof typeof researchLayers
