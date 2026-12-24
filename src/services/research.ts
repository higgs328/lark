export const historicalMapService =
  'https://historical1.arcgis.com/arcgis/rest/services/USGS_Historical_Topographic_Maps/ImageServer'

export type ResearchLocation = [longitude: number, latitude: number]

export interface HistoricalSheet {
  id: number
  name: string
  year: number
  scale: number
  sourceUrl: string
  bounds: [west: number, south: number, east: number, north: number]
}

export interface ResearchTarget {
  id: string
  name: string
  question: string
  location: ResearchLocation
  evidence?: HistoricalSheet
  observations: { text: string; recordedAt: string }[]
}

const targetPrefix = 'lark-research-target:'

export function listResearchTargets(): ResearchTarget[] {
  return Object.keys(localStorage)
    .filter((key) => key.startsWith(targetPrefix))
    .flatMap((key) => {
      const raw = localStorage.getItem(key)
      if (!raw) return []
      try {
        const target = JSON.parse(raw) as ResearchTarget
        return Array.isArray(target.location) && Array.isArray(target.observations) ? [target] : []
      } catch {
        return []
      }
    })
    .sort((a, b) => a.name.localeCompare(b.name))
}

export function saveResearchTarget(target: ResearchTarget) {
  localStorage.setItem(targetPrefix + target.id, JSON.stringify(target))
}

export function deleteResearchTarget(id: string) {
  localStorage.removeItem(targetPrefix + id)
}

interface CatalogAttributes {
  OBJECTID: number
  Map_Name: string
  Date_On_Map: number
  Map_Scale: number
  Download_GeoPDF: string
  W_Long: number
  S_Lat: number
  E_Long: number
  N_Lat: number
}

export async function findHistoricalSheets(location: ResearchLocation, signal: AbortSignal) {
  const [longitude, latitude] = location
  if (!Number.isFinite(longitude) || !Number.isFinite(latitude)) return []

  const query = new URLSearchParams({
    f: 'json',
    where: `Category=1 AND Date_On_Map > 0 AND Map_Scale <= 62500 AND W_Long <= ${longitude.toFixed(6)} AND E_Long >= ${longitude.toFixed(6)} AND S_Lat <= ${latitude.toFixed(6)} AND N_Lat >= ${latitude.toFixed(6)}`,
    outFields: 'OBJECTID,Map_Name,Date_On_Map,Map_Scale,Download_GeoPDF,W_Long,S_Lat,E_Long,N_Lat',
    returnGeometry: 'false',
    orderByFields: 'Date_On_Map ASC,Map_Scale ASC,OBJECTID ASC',
    resultRecordCount: '1000',
  })
  const response = await fetch(`${historicalMapService}/query?${query}`, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
  })
  if (!response.ok) throw new Error('Could not reach the historical map catalog.')
  const data = (await response.json()) as { features?: { attributes: CatalogAttributes }[] }
  if (!Array.isArray(data.features))
    throw new Error('The historical map catalog did not return results.')

  const seenEditions = new Set<string>()
  return data.features.flatMap(({ attributes: row }): HistoricalSheet[] => {
    if (!Number.isInteger(row.OBJECTID) || !row.Map_Name || !row.Date_On_Map) return []
    // The catalog can return multiple scans for the same name, year, and scale.
    const name = row.Map_Name.trim().replace(/\s+/g, ' ')
    const editionKey = JSON.stringify([name.toLowerCase(), row.Date_On_Map, row.Map_Scale])
    if (seenEditions.has(editionKey)) return []
    seenEditions.add(editionKey)

    const pdf = String(row.Download_GeoPDF).match(
      /^https?:\/\/ims\.er\.usgs\.gov\/gda_services\/download\?item_id=(\d+)$/,
    )
    return [
      {
        id: row.OBJECTID,
        name,
        year: row.Date_On_Map,
        scale: row.Map_Scale,
        sourceUrl: pdf
          ? `https://ims.er.usgs.gov/gda_services/download?item_id=${pdf[1]}`
          : historicalMapService,
        bounds: [row.W_Long, row.S_Lat, row.E_Long, row.N_Lat],
      },
    ]
  })
}
