import ImageSource from 'ol/source/Image'
import { getHeight, getWidth } from 'ol/extent'
import { landAccess, researchLayers } from '@/config/researchLayers'
import { researchRequest, ServiceError } from './researchRequest'

const layer = researchLayers.publicLands
const owners = { FED: 'Federal', STAT: 'State', LOC: 'Local', TERR: 'Territorial' }

interface Parcel {
  attributes: {
    Pub_Access: keyof typeof landAccess
    Own_Type: keyof typeof owners
    Loc_Own?: string
    Loc_Mang?: string
    Unit_Nm?: string
    Loc_Nm?: string
    Loc_Ds?: string
  }
  geometry?: { rings: [number, number][][] }
}

async function query(params: Record<string, string>, signal: AbortSignal) {
  const search = new URLSearchParams({ f: 'json', ...layer.params, ...params })
  const response = await fetch(layer.url + '?' + search, { signal })
  if (!response.ok) throw new Error()
  const data = (await response.json()) as { features?: Parcel[]; exceededTransferLimit?: boolean }
  if (!Array.isArray(data.features)) throw new Error()
  if (data.exceededTransferLimit) throw new ServiceError('Zoom in to see public lands.')
  return data.features
}

export async function identifyLand(point: string, signal: AbortSignal) {
  const parcels = await query(
    {
      geometry: point,
      geometryType: 'esriGeometryPoint',
      inSR: '4326',
      returnGeometry: 'false',
      outFields: 'Pub_Access,Own_Type,Loc_Own,Loc_Mang,Unit_Nm,Loc_Nm,Loc_Ds',
    },
    signal,
  )
  const record = parcels[0]?.attributes
  if (!record) return
  const owner = record.Loc_Own?.trim()
  const manager = record.Loc_Mang?.trim()
  return {
    name: record.Unit_Nm?.trim() || record.Loc_Nm?.trim() || record.Loc_Ds?.trim() || 'Public land',
    fields: {
      'Reported access': (landAccess[record.Pub_Access] ?? landAccess.UK).label,
      Ownership: owners[record.Own_Type],
      Owner: owner,
      Manager: manager === owner ? undefined : manager,
      Designation: record.Loc_Ds?.trim(),
    },
  }
}

// PAD-US publishes polygons. Draw the current view at screen resolution so the
// same opacity and comparison controls work as for the image services.
export function createPublicLands(report: (message: string, failed?: boolean) => void) {
  let current: AbortController | undefined
  const source = new ImageSource({
    projection: 'EPSG:3857',
    attributions: layer.attribution,
    loader: async (extent, resolution) => {
      current?.abort()
      const { signal } = (current = new AbortController())
      const canvas = document.createElement('canvas')
      canvas.width = Math.ceil(getWidth(extent) / resolution)
      canvas.height = Math.ceil(getHeight(extent) / resolution)
      const result = { image: canvas, extent, pixelRatio: 1 }
      report('Loading')
      try {
        if (resolution > 160) throw new ServiceError('Zoom in to see public lands.')
        const parcels = await researchRequest(
          signal,
          15000,
          (attempt) =>
            query(
              {
                geometry: extent.join(','),
                geometryType: 'esriGeometryEnvelope',
                inSR: '3857',
                outSR: '3857',
                outFields: 'Pub_Access',
                returnGeometry: 'true',
                maxAllowableOffset: String(resolution / 2),
              },
              attempt,
            ),
          () => report('Retrying'),
        )
        signal.throwIfAborted()
        const context = canvas.getContext('2d')!
        for (const parcel of parcels) {
          if (!parcel.geometry) continue
          const { color } = landAccess[parcel.attributes.Pub_Access] ?? landAccess.UK
          context.fillStyle = color + '80'
          context.strokeStyle = color
          context.beginPath()
          for (const ring of parcel.geometry.rings) {
            ring.forEach(([x, y], i) => {
              const px = (x - extent[0]!) / resolution
              const py = (extent[3]! - y) / resolution
              if (i === 0) context.moveTo(px, py)
              else context.lineTo(px, py)
            })
            context.closePath()
          }
          context.fill('evenodd')
          context.stroke()
        }
        report('')
      } catch (error) {
        if (!signal.aborted)
          report(error instanceof Error ? error.message : 'Public lands unavailable.', true)
      }
      return result
    },
  })
  return { source, cancel: () => current?.abort() }
}
