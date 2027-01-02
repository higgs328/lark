import Feature from 'ol/Feature'
import Point from 'ol/geom/Point'
import MultiLineString from 'ol/geom/MultiLineString'
import VectorLayer from 'ol/layer/Vector'
import VectorSource from 'ol/source/Vector'
import { Icon, Style, Stroke } from 'ol/style'
import { fromLonLat } from 'ol/proj'
import { ref, watch, type Ref } from 'vue'
import { shots, type Shot, type Trip } from './journal'

function symbol(svg: string, rotation?: number, size = 60) {
  return new Style({
    image: new Icon({
      src:
        'data:image/svg+xml,' +
        encodeURIComponent(
          `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="-30 -30 60 60">` +
            svg +
            '</svg>',
        ),
      rotation,
      rotateWithView: rotation !== undefined,
    }),
  })
}
const cameraColor = '#24749d'
const camera = symbol(
  `<circle r="10" fill="#69b9ed" opacity=".28"/><circle r="5" fill="${cameraColor}" stroke="#d3edff" stroke-width="1.5"/>`,
)
const focusedCamera = symbol(
  '<circle r="13" fill="#48aff2" opacity=".4"/><circle r="7" fill="#09648f" stroke="white" stroke-width="2"/>',
)
const route = [
  new Style({ stroke: new Stroke({ width: 6, color: 'rgba(255,255,255,.85)' }) }),
  new Style({ stroke: new Stroke({ width: 3.5, color: '#ae551d' }) }),
]
export function fieldLayers(
  trip: Ref<Trip | undefined>,
  draft: Ref<Shot | undefined>,
  selectedTarget: Ref<string | undefined>,
  outing: Ref<string>,
) {
  const path = new Feature(new MultiLineString([]))
  const line = new VectorLayer({
    source: new VectorSource({ features: [path] }),
    style: route,
    zIndex: 2.5,
  })
  const source = new VectorSource<Feature<Point>>()
  const photos = new VectorLayer({ source, zIndex: 4 })
  const marker = new Feature<Point>()
  const editing = new Feature<Point>()
  const aim = new VectorLayer({ source: new VectorSource({ features: [marker] }), zIndex: 1001 })
  const editor = new VectorLayer({
    source: new VectorSource({ features: [editing] }),
    zIndex: 1000.5,
  })
  const cone = new Style({
    image: new Icon({
      src:
        'data:image/svg+xml,' +
        encodeURIComponent(
          `<svg xmlns="http://www.w3.org/2000/svg" width="190" height="190" viewBox="-95 -95 190 190"><path d="M0 0L-42 -68Q0 -92 42 -68Z" fill="${cameraColor}" fill-opacity=".35" stroke="white" stroke-width="2"/><path d="M0 0V-80" stroke="${cameraColor}" stroke-width="3"/><circle cy="-80" r="10" fill="${cameraColor}" stroke="white" stroke-width="3"/></svg>`,
        ),
      rotateWithView: true,
    }),
  })
  const aimedId = ref<string>()
  const viewedId = ref<string>()
  function preview(item?: Shot, direction?: number) {
    if (!item?.location) {
      aimedId.value = undefined
      marker.setGeometry(undefined)
      return
    }
    if (aimedId.value !== item.id) {
      aimedId.value = item.id
      marker.setId(item.id)
      marker.setGeometry(new Point(fromLonLat(item.location)))
    }
    cone.getImage()!.setRotation(((direction ?? 0) * Math.PI) / 180)
    marker.setStyle(direction === undefined ? [focusedCamera] : [cone, focusedCamera])
  }
  watch(
    trip,
    (item) => {
      path.setGeometry(
        new MultiLineString(
          (item?.segments ?? []).map((segment) => segment.map(([x, y]) => fromLonLat([x, y]))),
        ),
      )
    },
    { immediate: true },
  )
  function photoStyle(shot: Shot, focused = false) {
    const dot = focused ? focusedCamera : camera
    if (shot.direction === undefined) return dot
    const fan = symbol(
      `<path d="M0 0L-17 -23A28.6 28.6 0 0 1 17 -23Z" fill="#479eef" fill-opacity="${focused ? 0.36 : 0.22}" stroke="${cameraColor}" stroke-opacity=".8" stroke-width="1.2"/>`,
      (shot.direction * Math.PI) / 180,
      focused ? 88 : 68,
    )
    const styles = [fan, dot]
    // Web Mercator zoom 14 is about 9.55 map units per pixel.
    return (_feature: unknown, resolution: number) => {
      if (resolution > 10) return dot
      fan.getImage()!.setScale(Math.min(1, 0.5 + 1.2 / resolution))
      return styles
    }
  }
  watch([draft, () => draft.value?.location, () => draft.value?.direction, aimedId], () => {
    const item = draft.value
    if (!item?.location || aimedId.value) {
      editing.setGeometry(undefined)
      return
    }
    editing.setId(item.id)
    editing.setGeometry(new Point(fromLonLat(item.location)))
    editing.setStyle(photoStyle(item, true))
  })
  watch(
    [shots, aimedId, draft, selectedTarget, viewedId, outing],
    () => {
      source.clear()
      for (const shot of shots.value) {
        if (!shot.location || shot.id === aimedId.value || shot.id === draft.value?.id) continue
        if (outing.value && shot.trip !== outing.value) continue
        const focused = shot.id === viewedId.value
        if (shot.target && shot.target !== selectedTarget.value && !focused) continue
        const feature = new Feature(new Point(fromLonLat(shot.location)))
        feature.setId(shot.id)
        feature.setStyle(photoStyle(shot, focused))
        source.addFeature(feature)
      }
    },
    { immediate: true },
  )
  return { line, photos, aim, editor, draft, preview, viewedId }
}
