import exifr from 'exifr'
import { getDistance } from 'ol/sphere'
import { preparePhoto, savePhotos, discardUnused } from './observationPhotos'
import { shots, trips, saveEntry, type Shot } from './journal'
import type { ResearchLocation } from './research'

export interface Fix {
  location: ResearchLocation
  time: number
  accuracy: number
  altitude?: number
}

// Native HEIC support avoids downloading a decoder on iOS. Decode locally elsewhere.
async function prepareImage(file: File) {
  try {
    return await preparePhoto(file)
  } catch (error) {
    if (!/\.hei[cf]$/i.test(file.name) && !/image\/hei[cf]/.test(file.type)) throw error
    const { heicTo } = await import('heic-to')
    const jpeg = await heicTo({ blob: file, type: 'image/jpeg', quality: 0.95 })
    return preparePhoto(new File([jpeg], 'photo.jpg', { type: 'image/jpeg' }))
  }
}
export async function importShot(file: File, camera?: { fix?: Fix; trip?: string; time: number }) {
  const bytes = await file.arrayBuffer()
  const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (n) =>
    n.toString(16).padStart(2, '0'),
  ).join('')
  if (shots.value.some((s) => s.digest === digest)) return
  const meta = await exifr.parse(bytes, { gps: true, reviveValues: false }).catch(() => undefined)
  const raw = meta?.DateTimeOriginal?.replace(/^(\d{4}):(\d\d):(\d\d) /, '$1-$2-$3T')
  const stamp = Date.parse(raw + (meta?.OffsetTimeOriginal ?? ''))
  const captured = Number.isFinite(stamp)
    ? stamp
    : (camera?.time ?? (file.lastModified || Date.now()))
  const fix = camera?.fix
  const gps = Number.isFinite(meta?.longitude) && Number.isFinite(meta?.latitude)
  const location: ResearchLocation | undefined = gps
    ? [meta.longitude, meta.latitude]
    : fix?.location
  const match =
    !camera && location && Number.isFinite(stamp)
      ? trips.value.find(
          (t) =>
            t.start <= captured &&
            captured <= (t.end ?? Date.now()) &&
            t.segments.some((seg) =>
              seg.some(([lon, lat]) => getDistance([lon, lat], location) < 150),
            ),
        )
      : undefined
  const photo = await prepareImage(file)
  const shot: Shot = {
    id: photo.id,
    kind: 'photo',
    updatedAt: new Date().toISOString(),
    note: '',
    digest,
    captured,
    location,
    source: gps ? 'file' : fix ? 'gps' : camera ? 'camera' : 'file',
    trip: camera?.trip ?? match?.id,
    direction: Number.isFinite(meta?.GPSImgDirection) ? meta.GPSImgDirection : undefined,
    magnetic: meta?.GPSImgDirectionRef === 'M',
    accuracy: gps ? meta.GPSHPositioningError : fix?.accuracy,
    altitude:
      gps && Number.isFinite(meta.GPSAltitude)
        ? (Number(meta.GPSAltitudeRef) === 1 ? -1 : 1) * meta.GPSAltitude
        : fix?.altitude,
  }
  await savePhotos([photo])
  try {
    saveEntry(shot)
  } catch (error) {
    discardUnused([shot.id])
    throw error
  }
  return shot.id
}
