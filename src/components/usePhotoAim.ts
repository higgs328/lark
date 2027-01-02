import { shallowRef, ref, watch } from 'vue'
import PointerInteraction from 'ol/interaction/Pointer'
import { primaryAction } from 'ol/events/condition'
import { fromLonLat } from 'ol/proj'
import type MapBrowserEvent from 'ol/MapBrowserEvent'
import type { fieldLayers } from '@/services/fieldMap'
import { shots, saveEntry, type Shot } from '@/services/journal'

export function usePhotoAim(
  field: ReturnType<typeof fieldLayers>,
  blocked: () => boolean,
  done: (saved: boolean) => void,
) {
  const photo = shallowRef<Shot>()
  const bearing = ref<number>()
  const error = ref('')
  let fromDetails = false
  let drag: Shot | undefined

  function begin(item: Shot, details = true) {
    if (!item.location) return
    fromDetails = details
    photo.value = item
    bearing.value = item.magnetic ? undefined : item.direction
    error.value = ''
  }
  function finish(save = false) {
    const item = photo.value
    if (!item) return
    if (save) {
      if (bearing.value === undefined) return
      try {
        saveEntry({ ...item, direction: bearing.value, magnetic: undefined })
      } catch {
        error.value = 'Could not save. Check storage or reload the journal.'
        return
      }
    }
    photo.value = undefined
    drag = undefined
    if (fromDetails) done(save)
  }
  watch([photo, bearing], () => field.preview(photo.value, bearing.value))

  function point(event: MapBrowserEvent, item = photo.value) {
    if (!item?.location) return
    const origin = event.map.getPixelFromCoordinate(fromLonLat(item.location))
    const dx = event.pixel[0]! - origin[0]!
    const dy = event.pixel[1]! - origin[1]!
    if (Math.hypot(dx, dy) < 15) return
    if (!photo.value) begin({ ...item }, item.id === field.draft.value?.id)
    const radians = Math.atan2(dx, -dy) - event.map.getView().getRotation()
    bearing.value = (Math.round((radians * 180) / Math.PI) + 360) % 360
  }
  const interaction = new PointerInteraction({
    handleDownEvent(event) {
      drag = undefined
      if (blocked() || !primaryAction(event) || (event.activePointers?.length ?? 0) > 1)
        return false
      const id = event.map.forEachFeatureAtPixel(event.pixel, (f) => f.getId(), {
        layerFilter: (layer) =>
          layer === field.aim ||
          (field.draft.value ? layer === field.editor : layer === field.photos),
        hitTolerance: 4,
      })
      if (typeof id !== 'string') return false
      drag = photo.value
        ? photo.value.id === id
          ? photo.value
          : undefined
        : (field.draft.value ?? shots.value.find((s) => s.id === id))
      return !!drag
    },
    handleDragEvent(event) {
      if ((event.activePointers?.length ?? 0) > 1) drag = undefined
      if (drag && !blocked()) point(event, drag)
    },
    handleUpEvent() {
      drag = undefined
      return false
    },
  })
  return { photo, bearing, error, begin, finish, point, interaction }
}
