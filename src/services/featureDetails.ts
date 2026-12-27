import { researchLayers, type ResearchLayerId } from '@/config/researchLayers'
import { identifyLand } from './publicLands'
import type { ResearchLocation } from './research'

type FeatureLayer = 'soils' | 'surficial' | 'bedrock' | 'publicLands'

export function hasFeatures(id?: ResearchLayerId): id is FeatureLayer {
  return id === 'soils' || id === 'surficial' || id === 'bedrock' || id === 'publicLands'
}

export interface FeatureSelection {
  layer: FeatureLayer
  location: ResearchLocation
  x: number
  y: number
}

export interface FeatureDetails {
  code?: string
  name: string
  fields: Record<string, string | undefined>
  link?: string
}

async function soil(point: string, signal: AbortSignal): Promise<FeatureDetails | undefined> {
  // Symbols repeat between surveys. Resolve the map unit at the actual point.
  const query = `SELECT m.musym, m.muname, m.mukey, l.areasymbol, a.drclassdcd,
    a.hydgrpdcd, a.slopegraddcp, a.flodfreqdcd
    FROM mapunit m JOIN legend l ON l.lkey = m.lkey
    LEFT JOIN muaggatt a ON a.mukey = m.mukey
    WHERE m.mukey IN (SELECT * FROM SDA_Get_Mukey_from_intersection_with_WktWgs84('POINT(${point})'))`
  const response = await fetch('https://sdmdataaccess.nrcs.usda.gov/Tabular/post.rest', {
    method: 'POST',
    body: JSON.stringify({ query, format: 'JSON' }),
    signal,
  })
  if (!response.ok) throw new Error()
  const data = (await response.json()) as { Table?: (string | null)[][] }
  const row = data.Table?.[0]
  if (!row) return
  const [code, name, key, survey, drainage, group, slope, flooding] = row
  return {
    code: code ?? undefined,
    name: name || 'Soil map unit',
    fields: {
      Drainage: drainage || undefined,
      'Hydrologic group': group || undefined,
      'Representative slope': slope != null && slope !== '' ? slope + '%' : undefined,
      'Flooding frequency': flooding || undefined,
      'Survey area': survey || undefined,
      'Map unit key': key || undefined,
    },
  }
}

export async function identifyFeature(
  { layer, location }: FeatureSelection,
  signal: AbortSignal,
): Promise<FeatureDetails | undefined> {
  if (!location.every(Number.isFinite)) throw new Error()
  const point = location.map((value) => value.toFixed(7))
  if (layer === 'soils') return soil(point.join(' '), signal)

  if (layer === 'publicLands') return identifyLand(point.join(','), signal)
  const config = researchLayers[layer]
  const id = config.params.layers.split(':')[1]
  const params = new URLSearchParams({
    f: 'json',
    geometry: point.join(','),
    inSR: '4326',
    geometryType: 'esriGeometryPoint',
    outFields: layer === 'bedrock' ? 'Name,PopupInfo' : 'MATERIAL,DESCRIP',
    returnGeometry: 'false',
  })
  const response = await fetch(`${config.url}/${id}/query?${params}`, { signal })
  if (!response.ok) throw new Error()
  const data = (await response.json()) as {
    features?: { attributes: Record<string, string | null> }[]
  }
  if (!Array.isArray(data.features)) throw new Error()
  const attributes = data.features[0]?.attributes
  if (!attributes) return
  if (layer === 'surficial') {
    return {
      code: attributes.MATERIAL?.trim(),
      name: attributes.DESCRIP?.trim() || 'Surficial deposit',
      fields: {},
    }
  }

  const title = attributes.Name?.trim() || 'Bedrock unit'
  const separator = title.indexOf(':')
  // PopupInfo contains truncated third-party HTML. Only use its USGS unit identifier.
  const unit = attributes.PopupInfo?.match(/sgmc-unit\.php\?unit=([\w.;-]+)/)?.[1]
  return {
    code: separator > 0 ? title.slice(0, separator) : undefined,
    name: title.slice(separator + 1).trim(),
    fields: {},
    link: unit ? 'https://mrdata.usgs.gov/geology/state/sgmc-unit.php?unit=' + unit : undefined,
  }
}
