import MultiLineString from 'ol/geom/MultiLineString'
import GPX from 'ol/format/GPX'
import { saveEntry, type Trip, type Sample } from './journal'
export function downloadTrack(trip: Trip) {
  const tracks = trip.segments
    .map(
      (segment) =>
        '<trkseg>' +
        segment
          .map(
            ([lon, lat, ms, alt]) =>
              '<trkpt lat="' +
              lat +
              '" lon="' +
              lon +
              '">' +
              (alt === null ? '' : '<ele>' + alt + '</ele>') +
              '<time>' +
              new Date(ms).toISOString() +
              '</time></trkpt>',
          )
          .join('') +
        '</trkseg>',
    )
    .join('')
  const xml =
    '<?xml version="1.0" encoding="UTF-8"?><gpx version="1.1" creator="Lark" xmlns="http://www.topografix.com/GPX/1/1"><trk>' +
    tracks +
    '</trk></gpx>'
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([xml], { type: 'application/gpx+xml' }))
  link.download = trip.name + '.gpx'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 60000)
}
export async function importTrack(file: File) {
  if (file.size > 16 * 1024 * 1024) throw new Error('Choose a smaller GPX file.')
  const segments: Sample[][] = []
  for (const feature of new GPX().readFeatures(await file.text())) {
    const geometry = feature.getGeometry()
    if (!(geometry instanceof MultiLineString)) continue
    for (const line of geometry.getLineStrings()) {
      const layout = line.getLayout()
      if (!layout.endsWith('M')) throw new Error('Choose a GPX track with times.')
      const points = line
        .getCoordinates()
        .map((p): Sample => [
          p[0]!,
          p[1]!,
          Math.round(p.at(-1)! * 1000),
          layout === 'XYZM' ? p[2]! : null,
        ])
      if (points.length) segments.push(points)
    }
  }
  const start = segments[0]?.[0]?.[2],
    end = segments.at(-1)?.at(-1)?.[2]
  if (!start || !end) throw new Error('No timed track in this GPX file.')
  const id = crypto.randomUUID()
  saveEntry({
    kind: 'trip',
    name: file.name.slice(0, 120),
    id,
    start,
    end,
    elapsed: segments.reduce((sum, s) => sum + s.at(-1)![2] - s[0]![2], 0),
    segments,
    note: '',
    updatedAt: new Date().toISOString(),
  })
  return id
}
