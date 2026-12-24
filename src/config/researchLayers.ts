const elevation = 'https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer'
const geology =
  'https://gisportaldev.dot.ny.gov/server/rest/services/Environmental/Geology/MapServer'
const soils = 'https://sdmdataaccess.nrcs.usda.gov/Spatial/SDM.wms'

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
    description:
      'Zoom in for soil boundaries and codes. Open Web Soil Survey for drainage and soil properties.',
    attribution: 'USDA NRCS Soil Survey',
    information: 'https://websoilsurvey.nrcs.usda.gov/',
    url: soils,
    params: { LAYERS: 'MapunitPoly', VERSION: '1.1.1' },
  },
  surficial: {
    label: 'Surficial geology (NY)',
    description: 'Surface deposits such as alluvium, glacial till, sand, and gravel.',
    attribution: 'New York State Museum / NYSDOT',
    information: geology + '/legend',
    url: geology,
    params: { layers: 'show:2' },
  },
  bedrock: {
    label: 'Bedrock geology (NY)',
    description: 'Regional rock formations beneath the surface deposits.',
    attribution: 'New York State Museum / NYSDOT',
    information: geology + '/legend',
    url: geology,
    params: { layers: 'show:1' },
  },
}

export type ResearchLayerId = keyof typeof researchLayers
