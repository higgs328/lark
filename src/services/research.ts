import type { TargetCategory } from '@/config/targetAppearance'
import { researchRequest, ServiceError } from './researchRequest'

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

export interface FieldObservation {
  text: string
  recordedAt: string
  photos?: string[]
  removedPhotos?: string[]
  photosUpdatedAt?: string
}

export interface ResearchTarget {
  updatedAt?: string
  removedObservations?: string[]
  observationDeletedAt?: string
  id: string
  name: string
  place?: string
  placeColor?: string
  category?: TargetCategory
  tags?: string[]
  question: string
  location: ResearchLocation
  evidence?: HistoricalSheet
  observations: FieldObservation[]
}

export const placesKey = 'lark-research-places'
export interface NotebookPlace {
  name: string
  color?: string
  updatedAt?: string
  deletedAt?: string
}
export interface RemovedTarget {
  id: string
  deletedAt: string
}
export const targetPrefix = 'lark-research-target:'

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
  localStorage.setItem(
    targetPrefix + id,
    JSON.stringify({ id, deletedAt: new Date().toISOString() }),
  )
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

const catalog = new Map<string, HistoricalSheet[]>()

export async function findHistoricalSheets(
  location: ResearchLocation,
  signal: AbortSignal,
  retrying: () => void,
) {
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
  const url = `${historicalMapService}/query?${query}`
  const cached = catalog.get(url)
  if (cached) return cached
  const features = await researchRequest(
    signal,
    15000,
    async (attempt) => {
      const response = await fetch(url, { signal: attempt })
      if (!response.ok) {
        if ([400, 401, 403, 404].includes(response.status))
          throw new ServiceError('The historical catalog rejected this search.')
        throw new Error()
      }
      const data = (await response.json()) as { features?: { attributes: CatalogAttributes }[] }
      if (!Array.isArray(data.features)) throw new Error()
      return data.features
    },
    retrying,
  )

  const seenEditions = new Set<string>()
  const sheets = features.flatMap(({ attributes: row }): HistoricalSheet[] => {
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
  // Cache exact query bounds so nearby sheet edges never share results.
  if (catalog.size >= 32) catalog.delete(catalog.keys().next().value!)
  catalog.set(url, sheets)
  return sheets
}

// A batch either matches the preview and commits, or restores the original records.
export function writeNotebook(changes: { key: string; before: string | null; after: string }[]) {
  for (const change of changes) {
    if (localStorage.getItem(change.key) !== change.before)
      throw new Error('Notebook changed. Reload and try again.')
  }
  const written: typeof changes = []
  try {
    for (const change of changes) {
      localStorage.setItem(change.key, change.after)
      written.push(change)
    }
  } catch {
    for (const { key, before } of written.reverse()) {
      if (before === null) localStorage.removeItem(key)
      else localStorage.setItem(key, before)
    }
    throw new Error('Could not save the notebook. Check available browser storage.')
  }
}

export function storedPlaces(raw: string | null): NotebookPlace[] {
  const rows = JSON.parse(raw ?? '[]')
  if (!Array.isArray(rows)) throw new Error('Invalid saved places')
  return rows.map((row) => {
    const place = typeof row === 'string' ? { name: row } : row
    if (typeof place.name !== 'string' || !place.name.trim()) throw new Error('Invalid saved place')
    return place
  })
}
