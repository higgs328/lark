import type { ResearchLocation } from '@/services/research'

interface PhotonFeature {
  geometry: { coordinates: number[] }
  properties: {
    name?: string
    street?: string
    housenumber?: string
    city?: string
    state?: string
    country?: string
    extent?: number[]
  }
}

export interface PlaceResult {
  label: string
  location: ResearchLocation
  bounds?: [number, number, number, number]
}

export async function searchPlaces(
  query: string,
  center: ResearchLocation | undefined,
  signal: AbortSignal,
): Promise<PlaceResult[]> {
  const coordinates = query.match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/)
  if (coordinates) {
    const latitude = Number(coordinates[1])
    const longitude = Number(coordinates[2])
    return Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180
      ? [{ label: query, location: [longitude, latitude] }]
      : []
  }

  const params = new URLSearchParams({ q: query, limit: '6' })
  if (center) {
    params.set('lon', String(center[0]))
    params.set('lat', String(center[1]))
  }
  const response = await fetch('https://photon.komoot.io/api/?' + params, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]),
  })
  if (!response.ok) throw new Error('Place search is unavailable.')
  const { features } = (await response.json()) as { features: PhotonFeature[] }

  return features.flatMap(({ geometry, properties }): PlaceResult[] => {
    const [longitude, latitude] = geometry.coordinates
    if (
      longitude === undefined ||
      latitude === undefined ||
      !Number.isFinite(longitude) ||
      !Number.isFinite(latitude)
    )
      return []

    const { name, street, housenumber, city, state, country, extent } = properties
    const address = [housenumber, street].filter(Boolean).join(' ')
    const label = [...new Set([name || address, city, state, country].filter(Boolean))].join(', ')
    if (!label) return []

    // Photon orders bounding boxes west, north, east, south.
    const [west, north, east, south] = extent ?? []
    const bounds: PlaceResult['bounds'] =
      west !== undefined &&
      north !== undefined &&
      east !== undefined &&
      south !== undefined &&
      [west, north, east, south].every(Number.isFinite) &&
      west < east &&
      south < north
        ? [west, south, east, north]
        : undefined
    return [{ label, location: [longitude, latitude], bounds }]
  })
}
