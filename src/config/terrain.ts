// Smaller coverage areas go first where their bounding boxes overlap New York.
export const terrainSources = [
  {
    state: 'CT',
    bounds: [-73.73, 40.97, -71.78, 42.06],
    url: 'https://cteco.uconn.edu/ctraster/rest/services/elevation/Elevation/ImageServer',
    attribution: 'CT ECO · UConn / CT DEEP',
    information: 'https://maps.cteco.uconn.edu/data/flight2023/',
  },
  {
    state: 'MA',
    bounds: [-73.52, 41.2, -69.9, 42.89],
    url: 'https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/LiDAR/DEM_lidar_2013to2021_32bitFloat/ImageServer',
    attribution: 'MassGIS',
    information: 'https://www.mass.gov/info-details/massgis-data-lidar-terrain-data',
  },
  {
    state: 'NY',
    bounds: [-79.8, 40.45, -71.8, 45.05],
    url: 'https://elevation.its.ny.gov/arcgis/rest/services/Latest_DEM/ImageServer',
    attribution: 'NYS ITS Geospatial Services',
    information: 'https://gis.ny.gov/nys-dem',
  },
] as const

export type TerrainProvider = (typeof terrainSources)[number]['state'] | 'USGS'

export function terrainRule(
  state: (typeof terrainSources)[number]['state'],
  kind: 'hillshade' | 'slope',
  latitude: number,
) {
  // NY uses UTM meters. CT and MA use Web Mercator horizontal distances
  // with elevations in feet and meters respectively.
  const scale = Math.cos((latitude * Math.PI) / 180)
  const ZFactor = state === 'NY' ? 1 : (state === 'CT' ? 0.3048 : 1) / scale
  // MassGIS also exposes a mask band. Render only the elevation band.
  const input =
    state === 'MA'
      ? {
          Raster: { rasterFunction: 'ExtractBand', rasterFunctionArguments: { BandIDs: [0] } },
        }
      : {}
  if (kind === 'hillshade')
    return JSON.stringify({
      rasterFunction: 'Hillshade',
      rasterFunctionArguments: { HillshadeType: 1, ZFactor, ...input },
    })

  const slope = {
    rasterFunction: 'Slope',
    rasterFunctionArguments: { SlopeType: 1, ZFactor, ...input },
  }

  const classes = {
    rasterFunction: 'Remap',
    rasterFunctionArguments: {
      Raster: slope,
      InputRanges: [0, 3, 3, 6, 6, 10, 10, 15, 15, 20, 20, 25, 25, 30, 30, 40, 40, 91],
      OutputValues: [0, 1, 2, 3, 4, 5, 6, 7, 8],
    },
    outputPixelType: 'U8',
  }

  return JSON.stringify({
    rasterFunction: 'Colormap',
    rasterFunctionArguments: {
      Raster: classes,
      Colormap: [
        [0, 205, 205, 205],
        [1, 255, 255, 215],
        [2, 255, 250, 128],
        [3, 255, 225, 55],
        [4, 255, 183, 25],
        [5, 255, 138, 15],
        [6, 234, 91, 20],
        [7, 181, 65, 14],
        [8, 110, 35, 8],
      ],
    },
  })
}
