<script setup lang="ts">
import PhotoTargetLink from './PhotoTargetLink.vue'
import PhotoDirection from './PhotoDirection.vue'
import { nextTick, ref, computed, watch, onBeforeUnmount } from 'vue'
import {
  PhCompass,
  PhCamera,
  PhMapPin,
  PhX,
  PhPause,
  PhPlay,
  PhStop,
  PhArrowLeft,
  PhCaretLeft,
  PhCaretRight,
} from '@phosphor-icons/vue'
import type { Exploration } from './useExploration'
import {
  trips,
  shots,
  duration,
  stats,
  journalError,
  saveEntry,
  type Shot,
  type Trip,
} from '@/services/journal'
import { importShot, type Fix } from '@/services/fieldPhoto'
import { discardUnused } from '@/services/observationPhotos'
import {
  listResearchTargets,
  type ResearchTarget,
  type ResearchLocation,
} from '@/services/research'
import JournalStrip from './JournalStrip.vue'
import FieldJournal from './FieldJournal.vue'
import FieldPhotoViewer from './FieldPhotoViewer.vue'
import JournalImage from './JournalImage.vue'
const props = defineProps<{
  session: Exploration
  hidden: boolean
  aiming: boolean
  stripHost?: HTMLElement
  journalHost?: HTMLElement
  journalOpen: boolean
  dropLocation: (event: PointerEvent) => ResearchLocation | undefined
}>()
const emit = defineEmits<{
  viewPhoto: [id: string]
  focusPhoto: [location: ResearchLocation]
  aim: [photo: Shot]
  restoreJournal: []
  showJournal: []
  closeJournal: []
  fit: [locations: ResearchLocation[]]
  reviewLocations: [locations: ResearchLocation[]]
  refresh: []
  openTarget: [target: ResearchTarget]
  mark: [location: ResearchLocation]
}>()
const route = defineModel<string>('route', { required: true })
const placing = defineModel<boolean>('placing', { required: true })
const { current, recording, elapsed, fix, error } = props.session
const docked = ref(false)
const picking = defineModel<ResearchTarget[]>('picking')
const draft = defineModel<Shot>('draft')
function closeDetails() {
  if (docked.value && changed.value && !saveShot()) return
  picking.value = undefined
  if (docked.value) {
    docked.value = false
    placing.value = false
    draft.value = undefined
  }
  dialog.value?.close()
}
const dialog = ref<HTMLDialogElement>()
const camera = ref<HTMLInputElement>()
const picker = ref<HTMLInputElement>()
const track = ref<HTMLInputElement>()
const total = ref(0)
const processed = ref(0)
const busy = computed(() => total.value > 0)
const progress = computed(
  () => 'Importing photo ' + Math.min(processed.value + 1, total.value) + ' of ' + total.value,
)
const status = ref('')
const page = ref<'home' | 'trip' | 'detail'>('home')
const tripId = ref('')
const trip = computed(() => trips.value.find((t) => t.id === tripId.value))
const title = ref('')
const notes = ref('')
const selected = ref<Shot>()
const name = ref('')
const targets = ref(listResearchTargetsSafe())
function listResearchTargetsSafe() {
  try {
    return listResearchTargets()
  } catch {
    return []
  }
}
const latest = ref('')
const limit = ref(24)
const outing = defineModel<string>('outing', { required: true })
const unlinked = ref(false)
const noDirection = ref(false)
const unplaced = ref(false)
const filtered = computed(() =>
  shots.value.filter(
    (s) =>
      (!outing.value || s.trip === outing.value) &&
      (!unlinked.value || !s.target) &&
      (!noDirection.value || s.direction == null) &&
      (!unplaced.value || !s.location),
  ),
)
function selectOuting(id: string) {
  if (pending.value) pin()
  outing.value = id
  const trip = trips.value.find((t) => t.id === id)
  if (!trip) return
  const points = trip.segments.flatMap((segment) =>
    segment.map(([lon, lat]): ResearchLocation => [lon, lat]),
  )
  for (const photo of filtered.value) if (photo.location) points.push(photo.location)
  if (points.length) emit('reviewLocations', points)
}
watch(trips, () => {
  if (outing.value && !trips.value.some((t) => t.id === outing.value)) selectOuting('')
})
const items = computed(() => shots.value.filter((s) => s.trip === tripId.value))
function showJournal() {
  dialog.value?.close()
  emit('showJournal')
}
const pending = ref<Shot>()
function pin(item?: Shot) {
  if (item) emit('restoreJournal')
  pending.value = pending.value?.id === item?.id ? undefined : item
  placing.value = !!pending.value
}
watch(
  () => props.journalOpen,
  (open) => {
    if (!open && pending.value) pin()
    if (!open && docked.value) closeDetails()
  },
)
function dropPhoto(item: Shot, event: PointerEvent) {
  const point = props.dropLocation(event)
  if (point) positionPhoto(item, point)
}
function positionPhoto(item: Shot, location: ResearchLocation) {
  pin()
  if (item.location && !confirm('Replace the saved location for this photo?')) return
  try {
    saveEntry({ ...item, location, source: 'manual', accuracy: undefined })
    notify('Photo placed on map')
  } catch {
    notify('Could not place photo. Check storage or reload the journal.')
  }
}
function panelEdit(id: string) {
  if (docked.value) {
    const index = sequence.value.indexOf(id)
    if (index >= 0 && index !== position.value) cycle(index - position.value)
    return
  }
  pin()
  origin.value = 'photos'
  sequence.value = filtered.value.map((item) => item.id)
  loadPhoto(id)
}
function targetCount(item: Trip) {
  const ids = new Set(item.targets)
  for (const photo of shots.value) if (photo.trip === item.id && photo.target) ids.add(photo.target)
  return ids.size
}
function quantity(n: number, label: string) {
  return n + ' ' + label + (n === 1 ? '' : 's')
}
const count = computed(() => shots.value.filter((s) => s.trip === current.value?.id).length)
const metrics = computed(() => (current.value ? stats(current.value) : undefined))
const details = computed(() => (trip.value ? stats(trip.value) : undefined))
const date = (value: number) =>
  new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
let capture: { fix?: Fix; time: number; trip?: string } | undefined
let timer: number | undefined
function notify(message: string) {
  clearTimeout(timer)
  status.value = message
  timer = window.setTimeout(() => {
    status.value = ''
  }, 6000)
}
onBeforeUnmount(() => clearTimeout(timer))
watch(error, (value) => {
  if (value) notify(value)
})
function open(next: 'home' | 'trip' | 'detail' = 'home') {
  page.value = next
  if (next === 'detail') {
    dialog.value?.close()
    docked.value = true
    draft.value = selected.value
    if (!props.journalOpen) emit('showJournal')
    nextTick(() => props.journalHost?.scrollTo(0, 0))
    return
  }
  if (docked.value) {
    closeDetails()
    emit('closeJournal')
  }
  limit.value = 24
  if (!dialog.value?.open) dialog.value?.showModal()
  dialog.value?.scrollTo(0, 0)
}
function review(item: Trip) {
  tripId.value = item.id
  notes.value = item.note
  title.value = item.name
  open('trip')
}
const sequence = ref<string[]>([])
const position = computed(() => sequence.value.indexOf(selected.value?.id ?? ''))
const origin = ref<'photos' | 'trip'>('photos')
const original = ref<Shot>()
const changed = computed(() => JSON.stringify(selected.value) !== JSON.stringify(original.value))
function edit(id: string, gallery = false) {
  if (docked.value && (id === selected.value?.id || (changed.value && !saveShot()))) return
  if (pending.value) pin()
  origin.value = gallery && page.value === 'trip' ? 'trip' : 'photos'
  const list = gallery
    ? items.value
    : props.journalOpen && filtered.value.some((s) => s.id === id)
      ? filtered.value
      : shots.value
  sequence.value = list.map((s) => s.id)
  loadPhoto(id)
}
function cycle(step: number) {
  const ids = sequence.value
  const next = ids[(position.value + step + ids.length) % ids.length]
  if (!next || ids.length < 2 || placing.value) return
  if (name.value.trim() && !confirm('Discard the new target name?')) return
  if (changed.value && !saveShot()) return
  loadPhoto(next)
}
function navigate(event: KeyboardEvent) {
  if (page.value !== 'detail' || (event.target as HTMLElement).matches('input,textarea,select'))
    return
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault()
    cycle(event.key === 'ArrowLeft' ? -1 : 1)
  }
}
function loadPhoto(id: string) {
  const shot = shots.value.find((s) => s.id === id)
  if (!shot) return
  saved.value = false
  saveError.value = ''
  selected.value = { ...shot }
  targets.value = listResearchTargetsSafe()
  if (!targets.value.some((t) => t.id === shot.target)) selected.value.target = undefined
  if (!trips.value.some((t) => t.id === shot.trip)) selected.value.trip = undefined
  original.value = { ...selected.value }
  name.value = ''
  status.value = ''
  open('detail')
  const location = shot.location
  if (location) nextTick(() => emit('focusPhoto', location))
}
function back() {
  if (docked.value && origin.value === 'trip') open('trip')
  else if (props.journalOpen) closeDetails()
  else if (page.value === 'detail' && origin.value === 'photos') showJournal()
  else if (page.value === 'detail') open('trip')
  else open()
}
function start() {
  props.session.start()
  if (current.value) {
    outing.value = ''
    route.value = ''
    latest.value = ''
    dialog.value?.close()
    if (fix.value && Date.now() - fix.value.time < 30000) emit('fit', [fix.value.location])
  }
}
function finish() {
  const item = current.value
  if (!item || !confirm('Finish this exploration and save it to the journal?')) return
  if (props.session.finish()) {
    route.value = item.id
    review(trips.value.find((t) => t.id === item.id)!)
  }
}
function capturePhoto() {
  const time = Date.now()
  capture = {
    time,
    fix: fix.value && time - fix.value.time < 30000 ? fix.value : undefined,
    trip: recording.value ? current.value?.id : undefined,
  }
  camera.value?.click()
}
async function add(event: Event, fromCamera = false) {
  const input = event.target as HTMLInputElement
  const files = Array.from(input.files ?? [])
  input.value = ''
  if (!files.length || busy.value) return
  processed.value = 0
  total.value = files.length
  let added = 0,
    skipped = 0,
    failed = 0,
    missing = 0
  try {
    for (const file of files) {
      try {
        const id = await importShot(file, fromCamera ? capture : undefined)
        if (id) {
          latest.value = id
          added++
          if (!shots.value.find((s) => s.id === id)?.location) missing++
        } else skipped++
      } catch {
        failed++
      } finally {
        processed.value++
      }
    }
    notify(
      [
        added ? added + ' saved' : '',
        missing ? missing + ' without GPS' : '',
        skipped ? skipped + ' duplicates skipped' : '',
        failed ? failed + ' failed. Check format and storage.' : '',
      ]
        .filter(Boolean)
        .join(' · '),
    )
    if (fromCamera && added && dialog.value?.open) edit(latest.value)
    if (!fromCamera && added) {
      if (outing.value) selectOuting('')
      unlinked.value = false
      unplaced.value = false
      noDirection.value = false
      if (dialog.value?.open && page.value === 'home') showJournal()
    }
  } finally {
    total.value = 0
    capture = undefined
  }
}
function saveTrip() {
  if (!trip.value) return
  try {
    saveEntry({ ...trip.value, name: title.value.trim() || trip.value.name, note: notes.value })
    notify('Outing saved')
    open()
  } catch {
    notify('Could not save the outing. Check storage.')
  }
}
const saveError = ref('')
const saved = ref(false)
let saveTimer: number | undefined

function saveShot(newTarget?: ResearchTarget) {
  clearTimeout(saveTimer)
  const item = selected.value
  if (!item || !docked.value || (!newTarget && !changed.value)) return true
  try {
    if (!shots.value.some((shot) => shot.id === item.id && shot.updatedAt === item.updatedAt)) {
      saveError.value = 'Photo changed elsewhere. Reopen it before editing.'
      return false
    }
    saveEntry({ ...item, target: newTarget?.id ?? item.target }, newTarget)
    const stored = shots.value.find((shot) => shot.id === item.id)!
    Object.assign(item, stored)
    original.value = { ...item }
    saveError.value = ''
    saved.value = true
    if (newTarget) {
      emit('refresh')
      notify('Research target created')
      back()
    }
    return true
  } catch {
    saveError.value = 'Could not save. Check the direction and device storage.'
    return false
  }
}
function discardEdits() {
  if (selected.value && confirm('Discard unsaved photo changes?')) loadPhoto(selected.value.id)
}
function flushPhoto() {
  if (docked.value && changed.value) saveShot()
}
watch(
  () => JSON.stringify(selected.value),
  () => {
    clearTimeout(saveTimer)
    saveError.value = ''
    if (!docked.value || !changed.value) return
    saved.value = false
    saveTimer = window.setTimeout(flushPhoto, 450)
  },
)
function saveWhenHidden() {
  if (document.hidden) flushPhoto()
}
document.addEventListener('visibilitychange', saveWhenHidden)
onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', saveWhenHidden)
  clearTimeout(saveTimer)
  flushPhoto()
})
function linkTarget(id?: string) {
  const target = targets.value.find((t) => t.id === id)
  if (id && !target) return
  if (!selected.value) return
  selected.value.target = id
  saveShot()
}
function chooseOnMap() {
  emit('restoreJournal')
  picking.value = targets.value
}
function finishPicking(id?: string) {
  picking.value = undefined
  if (id) linkTarget(id)
}
function makeTarget() {
  const s = selected.value
  if (!s?.location || !name.value.trim()) return
  const id = crypto.randomUUID()
  const now = new Date().toISOString()
  const target = {
    id,
    updatedAt: now,
    name: name.value.trim(),
    location: s.location,
    question: s.note.slice(0, 1000),
    observations: [],
  }
  saveShot(target)
}
function remove(item: Trip | Shot) {
  if (
    !confirm(
      item.kind === 'photo'
        ? 'Delete this journal photo?'
        : 'Delete the outing and its route? Photos will stay in the journal.',
    )
  )
    return
  try {
    saveEntry({ kind: 'removed', id: item.id, updatedAt: item.updatedAt })
    if (item.kind === 'photo') {
      original.value = { ...item }
      discardUnused([item.id])
    }
    if (route.value === item.id) route.value = ''
    if (props.journalOpen) closeDetails()
    else open()
  } catch {
    notify('Could not delete. Check storage.')
  }
}
function place(location: ResearchLocation) {
  if (pending.value) return positionPhoto(pending.value, location)
  if (!selected.value) return
  selected.value.location = location
  selected.value.source = 'manual'
  selected.value.accuracy = undefined
  placing.value = false
  saveShot()
}
function cancelPlacement() {
  if (pending.value) return pin()
  placing.value = false
}
function mark() {
  if (!fix.value || Date.now() - fix.value.time > 30000) {
    notify('Waiting for a recent GPS fix. Use the location button and try again.')
    return
  }
  emit('mark', fix.value.location)
  dialog.value?.close()
}
function openLinkedTarget() {
  if (!clearPhotoSelection()) return
  const target = targets.value.find((t) => t.id === selected.value?.target)
  if (!target) return
  dialog.value?.close()
  emit('openTarget', target)
}
function locatePhoto() {
  const mobile = matchMedia('(max-width:767px)').matches
  if (mobile && !clearPhotoSelection()) return
  if (mobile) emit('closeJournal')
  if (!selected.value?.location) return
  const id = selected.value.id
  if (mobile) nextTick(() => emit('viewPhoto', id))
  emit('fit', [selected.value.location])
  dialog.value?.close()
}
function aimPhoto() {
  if (!selected.value?.location || !saveShot()) return
  if (docked.value) closeDetails()
  if (props.journalOpen) emit('closeJournal')
  dialog.value?.close()
  emit('aim', { ...selected.value })
}
function endAim(saved: boolean) {
  if (!saved) open('detail')
  else {
    if (docked.value) closeDetails()
    if (noDirection.value && !props.journalOpen) emit('showJournal')
    notify('Photo details saved')
  }
}
function movePhoto() {
  emit('restoreJournal')

  placing.value = true
  dialog.value?.close()
}
function showMap() {
  if (!trip.value) return
  route.value = trip.value.id
  const points = trip.value.segments.flatMap((segment) =>
    segment.map(([x, y]): ResearchLocation => [x, y]),
  )
  for (const item of items.value) if (item.location) points.push(item.location)
  dialog.value?.close()
  emit('fit', points)
}
async function gpx(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  try {
    const { importTrack } = await import('@/services/fieldGpx')
    const id = await importTrack(file)
    review(trips.value.find((t) => t.id === id)!)
  } catch {
    notify('Could not import. Choose a GPX track with timestamps.')
  }
}
async function download(item: Trip) {
  const { downloadTrack } = await import('@/services/fieldGpx')
  downloadTrack(item)
}
function clearPhotoSelection() {
  if (!docked.value) return true
  if (name.value.trim() && !confirm('Discard the new target name?')) return false
  if (changed.value && !saveShot()) return false
  closeDetails()
  return true
}
defineExpose({ clearPhotoSelection, finishPicking, edit, place, open, endAim })
</script>
<template>
  <div class="explore">
    <input
      hidden
      ref="picker"
      type="file"
      accept="image/*,.heic,.heif"
      multiple
      @change="add($event)"
    />
    <input
      hidden
      ref="camera"
      type="file"
      accept="image/*"
      capture="environment"
      @change="add($event, true)"
    />
    <input hidden ref="track" type="file" accept=".gpx" @change="gpx" />
    <Teleport v-if="journalOpen && journalHost" :to="journalHost">
      <FieldJournal
        v-show="!docked"
        :photos="filtered"
        :outing="outing"
        @outing="selectOuting"
        @review="review"
        :busy="busy"
        :status="journalError || status"
        :pending="pending?.id"
        v-model:no-direction="noDirection"
        v-model:unplaced="unplaced"
        v-model:unlinked="unlinked"
        @edit="panelEdit"
        @pin="pin"
        @drop-photo="dropPhoto"
        @import-photos="picker?.click()"
      />
    </Teleport>
    <Teleport
      v-if="stripHost && journalOpen && !picking && !placing && !aiming && filtered.length"
      :to="stripHost"
    >
      <JournalStrip
        :ids="docked ? sequence : filtered.map((s) => s.id)"
        :selected="docked ? selected?.id : undefined"
        @select="panelEdit"
      />
    </Teleport>
    <Teleport v-if="busy && !dialog?.open" to="body">
      <div class="importing" role="status">
        {{ progress }}<progress :value="processed" :max="total" aria-label="Photos processed" />
      </div>
    </Teleport>
    <button v-if="placing && docked" class="launch pick-target" @click="cancelPlacement">
      Tap map to place · Cancel
    </button>
    <button v-else-if="picking" class="launch pick-target" @click="finishPicking()">
      Tap a research target · Cancel
    </button>
    <template v-else-if="!hidden">
      <button v-if="placing" class="launch" @click="cancelPlacement">
        Tap map to place · Cancel
      </button>
      <div v-else-if="current" class="dock">
        <button class="readout" @click="open()">
          <strong>{{ recording ? 'Exploring' : 'Paused' }} · {{ duration(elapsed) }}</strong>
          <small
            >{{ metrics?.miles }} mi · {{ count }} {{ count === 1 ? 'photo' : 'photos' }}</small
          >
          <small v-if="recording && (!fix || fix.accuracy > 50)" class="danger"
            >Waiting for GPS</small
          >
        </button>
        <button
          v-if="latest && shots.some((s) => s.id === latest)"
          class="thumb"
          aria-label="Review latest photo"
          @click="edit(latest)"
        >
          <JournalImage :id="latest" />
        </button>
        <button v-if="fix" class="mark-here" aria-label="Mark my location" @click="mark">
          <PhMapPin :size="21" />
        </button>
        <button class="snap" :disabled="busy" aria-label="Take field photo" @click="capturePhoto">
          <PhCamera :size="24" />
        </button>
        <button v-if="recording" aria-label="Pause exploration" @click="session.pause">
          <PhPause :size="20" />
        </button>
        <button v-else aria-label="Resume exploration" @click="session.resume">
          <PhPlay :size="20" />
        </button>
        <button aria-label="Finish exploration" @click="finish"><PhStop :size="20" /></button>
      </div>

      <div v-if="!busy && (status || error)" class="toast" role="status">
        {{ status || error }}
      </div>
    </template>
    <dialog ref="dialog" aria-labelledby="explore-heading" @click.self="dialog?.close()">
      <Teleport v-if="journalHost" :to="journalHost" :disabled="!docked">
        <div class="sheet" :inert="aiming || !!picking" :class="{ docked }" @keydown="navigate">
          <div v-if="busy" class="importing" role="status">
            {{ progress }}
            <progress :value="processed" :max="total" aria-label="Photos processed" />
          </div>
          <header v-if="!docked">
            <button v-if="page !== 'home'" aria-label="Back" @click="back">
              <PhArrowLeft :size="20" />
            </button>
            <h3 id="explore-heading">
              {{ page === 'home' ? 'Explore' : page === 'detail' ? 'Field photo' : 'Exploration' }}
            </h3>
            <button aria-label="Close Explore" @click="closeDetails">
              <PhX :size="20" />
            </button>
          </header>
          <p v-if="journalError || error || (!docked && status)" role="status">
            {{ journalError || error || status }}
          </p>
          <template v-if="page === 'home'">
            <div v-if="current">
              <button class="wide" @click="dialog?.close()">
                {{ recording ? 'Exploring' : 'Paused' }} · {{ duration(elapsed) }} ·
                {{ metrics?.miles }} mi
              </button>
              <p>
                {{ quantity(count, 'photo') }} · {{ quantity(targetCount(current), 'target') }} · ↑
                {{ metrics?.up }} ft · ↓ {{ metrics?.down }} ft
              </p>
              <div class="row">
                <button @click="recording ? session.pause() : session.resume()">
                  {{ recording ? 'Pause' : 'Resume' }}
                </button>
                <button @click="finish">Finish</button>
                <button v-if="fix" @click="mark"><PhMapPin />Mark here</button>
              </div>
            </div>
            <button v-else class="wide" @click="start"><PhPlay /> Start exploration</button>
            <p>
              Keep Lark open with the screen awake. Locking your phone or switching apps can leave
              gaps in the route.
            </p>
            <p>
              {{
                fix
                  ? 'GPS accuracy ±' + Math.round(fix.accuracy * 3.28084) + ' ft'
                  : 'No GPS fix yet'
              }}
              · Routes and photos stay on this device until you export.
            </p>
            <div class="row">
              <button :disabled="busy" @click="capturePhoto"><PhCamera /> Take photo</button
              ><button :disabled="busy" @click="picker?.click()">
                <i class="pi pi-images" /> Import photos
              </button>
            </div>
            <button class="link" @click="showJournal">
              Field journal <span>{{ quantity(shots.length, 'photo') }} ›</span>
            </button>
            <details class="history">
              <summary>Outings &amp; GPX</summary>
              <div class="row">
                <h4>Explorations</h4>
                <button @click="track?.click()">Import GPX</button>
              </div>
              <button v-if="route" @click="route = ''">Hide saved route</button>
              <p v-if="!trips.length">Your first outing will appear here.</p>
              <template v-for="item in trips" :key="item.id">
                <button v-if="item.end" class="link" @click="review(item)">
                  {{ item.name }} <span>{{ stats(item).miles }} mi ›</span>
                </button>
              </template>
            </details>
          </template>
          <template v-if="page === 'trip' && trip">
            <label>Name<input v-model="title" maxlength="120" /></label>
            <p>{{ date(trip.start) }} · {{ duration(trip.elapsed) }}</p>
            <div class="row">
              <strong>{{ details?.miles }} mi</strong><span>↑ {{ details?.up }} ft</span
              ><span>↓ {{ details?.down }} ft</span
              ><span>{{ quantity(items.length, 'photo') }}</span
              ><span>{{ quantity(targetCount(trip), 'target') }}</span>
            </div>
            <p v-if="!trip.segments.length">No GPS positions recorded.</p>
            <p v-else-if="trip.segments.length > 1">
              {{ trip.segments.length }} separate route segments. Distance excludes gaps.
            </p>
            <label>Notes<textarea rows="2" v-model="notes" maxlength="3000" /></label>
            <div class="row">
              <button @click="saveTrip">Save</button><button @click="showMap">View map</button
              ><button :disabled="!trip.segments.length" @click="download(trip)">GPX</button
              ><button class="danger" @click="remove(trip)">Delete</button>
            </div>
          </template>
          <template v-if="page === 'trip'">
            <div class="gallery">
              <button
                v-for="item in items.slice(0, limit)"
                :key="item.id"
                @click="edit(item.id, true)"
              >
                <JournalImage :id="item.id" /><PhotoDirection :photo="item" />
                <span
                  v-if="item.location"
                  class="badge"
                  :class="{ manual: item.source === 'manual' }"
                >
                  <PhMapPin weight="fill" :size="16" />{{
                    item.source === 'manual' ? 'Placed' : 'GPS'
                  }} </span
                ><small
                  >{{ new Date(item.captured).toLocaleDateString()
                  }}{{ item.location ? '' : ' · Unplaced' }}</small
                >
              </button>
            </div>
            <button v-if="items.length > limit" @click="limit += 24">More photos</button>
          </template>
          <template v-if="page === 'detail' && selected">
            <div class="row cycle">
              <button @click="clearPhotoSelection"><i class="pi pi-th-large" />Gallery</button>
              <span class="save-state" role="status">{{
                saveError ? 'Unsaved' : changed ? 'Saving…' : saved ? 'Saved ✓' : ''
              }}</span>
              <button
                :disabled="placing || sequence.length < 2"
                aria-label="Previous photo"
                @click="cycle(-1)"
              >
                <PhCaretLeft :size="21" />
              </button>
              <span aria-live="polite">{{ position + 1 }} of {{ sequence.length }}</span>
              <button
                :disabled="placing || sequence.length < 2"
                aria-label="Next photo"
                @click="cycle(1)"
              >
                <PhCaretRight :size="21" />
              </button>
            </div>
            <div class="photo-stage">
              <FieldPhotoViewer :id="selected.id" :sequence="sequence" />
              <button
                v-if="selected.location && !placing"
                class="locate"
                @click="locatePhoto"
                aria-label="View map"
              >
                <PhMapPin :size="14" weight="fill" />{{
                  selected.source === 'manual' ? 'Placed' : 'GPS'
                }}
                · View map
              </button>
            </div>
            <div class="photo-meta">
              <span>{{ date(selected.captured) }}</span
              ><PhotoDirection :photo="selected" />
            </div>
            <div v-if="saveError" role="alert" class="save-error">
              {{ saveError }} <button @click="flushPhoto">Retry</button
              ><button @click="discardEdits">Discard changes</button>
            </div>
            <div class="geo-actions">
              <button v-if="placing" @click="cancelPlacement">Tap map to place · Cancel</button>
              <template v-else>
                <button @click="movePhoto">
                  <PhMapPin :size="17" />{{ selected.location ? 'Move pin' : 'Place on map' }}
                </button>
                <button v-if="selected.location" @click="aimPhoto">
                  <PhCompass :size="18" />{{
                    selected.direction == null ? 'Add direction' : 'Update direction'
                  }}
                </button>
              </template>
            </div>
            <label class="note"
              >Field note<textarea
                v-model="selected.note"
                @change="flushPhoto"
                rows="3"
                maxlength="3000"
                placeholder="What did you notice?"
              />
            </label>
            <PhotoTargetLink
              v-if="!placing && (targets.length || selected.location)"
              :key="selected.id"
              v-model:name="name"
              :photo="selected"
              :targets="targets"
              @open="openLinkedTarget"
              @link="linkTarget"
              @pick="chooseOnMap"
              @create="makeTarget"
            />
            <details :key="selected.id" class="metadata">
              <summary>Photo details</summary>
              <p>
                {{ date(selected.captured) }} ·
                {{
                  selected.source === 'manual'
                    ? 'Placed manually'
                    : selected.location
                        ?.map((n) => n.toFixed(5))
                        .reverse()
                        .join(', ') || 'No location'
                }}
                <span v-if="selected.accuracy != null">
                  · ±{{ Math.round(selected.accuracy * 3.28084) }} ft</span
                >
                <span v-if="selected.altitude != null">
                  · {{ Math.round(selected.altitude * 3.28084) }} ft elevation</span
                >
              </p>
              <p v-if="selected.source === 'gps'">
                Position estimated from GPS when the camera opened.
              </p>
              <label
                >Direction °{{ selected.magnetic ? 'M' : 'T'
                }}<input
                  :value="
                    selected.direction === undefined ? '' : Number(selected.direction.toFixed(1))
                  "
                  @input="
                    selected.direction =
                      ($event.target as HTMLInputElement).value === ''
                        ? undefined
                        : ($event.target as HTMLInputElement).valueAsNumber
                  "
                  @change="flushPhoto"
                  type="number"
                  min="0"
                  max="360"
                  step="any"
                  placeholder="—"
              /></label>
              <label
                >Exploration<select v-model="selected.trip" @change="flushPhoto">
                  <option :value="undefined">None</option>
                  <option v-for="item in trips" :value="item.id" :key="item.id">
                    {{ item.name }}
                  </option>
                </select></label
              >
              <button class="danger" @click="remove(selected)">Delete photo</button>
            </details>
            <div v-if="status && !placing" class="saved-note" role="status">{{ status }}</div>
          </template>
        </div>
      </Teleport>
    </dialog>
  </div>
</template>
<style scoped>
.explore {
  font-size: 14px;
  color: var(--map-control-ink);
}
button,
.row,
header,
.dock {
  display: flex;
  align-items: center;
  gap: 8px;
}
button {
  background: none;
  color: var(--lark-action);
  border: none;
  min-height: 44px;
  min-width: 44px;
  padding: 6px;
  cursor: pointer;
  justify-content: center;
  font-weight: 600;
}
label.row {
  justify-content: flex-start;
  min-height: 40px;
}
input[type='checkbox'] {
  width: 18px;
  height: 18px;
  accent-color: var(--lark-action);
}
button:disabled {
  opacity: 0.5;
  cursor: default;
}
button:hover {
  background: var(--map-control-hover);
}
.launch,
.dock,
.toast {
  position: absolute;
  z-index: 6;
  background: var(--map-control-surface);
  box-shadow: var(--map-control-shadow);
  left: 50%;
  transform: translateX(-50%);
  border-radius: 24px;
  bottom: calc(12px + var(--app-safe-bottom));
}
.launch {
  padding: 0 16px;
  white-space: nowrap;
}
@media (max-width: 410px) {
  .launch {
    bottom: calc(65px + var(--app-safe-bottom));
  }
}
.dock button,
.dock small {
  color: #f8f7ed;
}
.dock .snap {
  background: #efca7e;
  color: #173e32;
  width: 54px;
  height: 54px;
}
.dock {
  background: #173e32;
  bottom: calc(70px + var(--app-safe-bottom));
  padding: 6px 8px;
  border-radius: 16px;
  width: min(430px, calc(100% - 16px));
  gap: 2px;
}
.readout {
  flex: 1;
  display: grid;
  gap: 3px;
  justify-content: start;
  text-align: left;
  font-size: 13px;
}
small,
p {
  color: var(--lark-muted);
  line-height: 1.45;
  font-size: 12px;
  font-weight: 400;
}
@media (max-width: 380px) {
  .dock {
    padding-inline: 4px;
    gap: 0;
  }
  .dock .mark-here {
    display: none;
  }
}
.thumb {
  padding: 2px;
}
.thumb :deep(img) {
  width: 40px;
  height: 40px;
  border-radius: 8px;
  object-fit: cover;
}
.snap,
.wide {
  background: var(--lark-action);
  color: var(--lark-action-ink);
  border-radius: 50%;
}
.snap:hover,
.wide:hover {
  background: var(--lark-header);
  color: white;
}
.toast {
  bottom: calc(156px + var(--app-safe-bottom));
  width: max-content;
  max-width: 85%;
  padding: 8px 14px;
}
dialog {
  width: min(430px, 100%);
  max-width: 100%;
  max-height: min(86dvh, 820px);
  margin: auto;
  border: 0;
  border-radius: 16px;
  padding: 0;
  background: var(--lark-panel);
  color: inherit;
  overscroll-behavior: contain;
}
@media (max-width: 767px) {
  dialog {
    margin: auto auto 0;
    border-radius: 18px 18px 0 0;
    padding-bottom: var(--app-safe-bottom);
  }
}
dialog::backdrop {
  background: rgb(10 25 19 / 0.32);
}
.photo-stage {
  position: relative;
  background: var(--steel-surface);
  border-radius: 12px;
  overflow: hidden;
}
.photo-stage .locate {
  position: absolute;
  left: 8px;
  bottom: 8px;
  min-height: 34px;
  border-radius: 20px;
  padding: 0 12px;
  color: white;
  background: #142f32e8;
  font-size: 12px;
  gap: 5px;
}
.geo-actions {
  display: flex;
  gap: 8px;
}
.geo-actions button {
  background: var(--steel-surface);
  color: var(--steel-ink);
  border: 1px solid var(--lark-line);
  border-radius: 10px;
  font-size: 13px;
  gap: 5px;
  flex: 1 1 auto;
}
.geo-actions button:hover {
  background: var(--map-control-hover);
  border-color: var(--lark-action);
}
.geo-actions svg {
  flex: none;
}
.pick-target {
  top: calc(var(--map-header-offset, 0px) + 10px);
  height: 44px;
  bottom: auto;
  z-index: 12;
}
.history summary {
  cursor: pointer;
  min-height: 40px;
  color: var(--lark-action);
  font-weight: 600;
  padding-top: 8px;
}
.save-error {
  color: var(--lark-error);
  font-size: 13px;
}
.saved-note {
  font-size: 12px;
  color: var(--lark-muted);
  text-align: center;
}
@media (max-width: 767px) {
  .sheet.docked {
    gap: 7px;
  }
  .docked .cycle {
    gap: 2px;
  }
  .docked .cycle button {
    padding: 0 3px;
  }
  .docked .row button {
    font-size: 13px;
  }
}
.photo-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 4px;
  font-size: 12px;
  color: var(--steel-ink);
  font-variant-numeric: tabular-nums;
}
.metadata summary {
  cursor: pointer;
  min-height: 36px;
  font-weight: 600;
  color: var(--lark-muted);
}
.metadata[open] {
  display: grid;
  gap: 12px;
}
.note {
  padding-top: 4px;
  font-size: 14px;
}
.note textarea {
  margin-top: 4px;
  padding: 10px 12px;
  background: var(--steel-surface);
  border: 1px solid transparent;
  border-radius: 10px;
  line-height: 1.4;
}
.note textarea:focus {
  outline: 2px solid var(--lark-action);
  background: var(--lark-panel);
}
.sheet.docked {
  --steel-surface: light-dark(#eff3f5, #28343c);
  --steel-ink: light-dark(#385264, #c8dce5);
  padding: 0 18px;
  color: var(--map-control-ink);
  font-size: 14px;
}
.docked header {
  margin: 0;
  padding: 0;
}
.sheet {
  display: grid;
  gap: 12px;
  padding: 0 16px 16px;
  grid-template-columns: minmax(0, 1fr);
}
header {
  position: sticky;
  top: 0;
  background: var(--lark-panel);
  margin: 0 -16px;
  padding: 5px 10px 5px 16px;
  border-bottom: 1px solid var(--lark-line);
  z-index: 1;
}
h3 {
  font:
    700 21px Georgia,
    serif;
  color: var(--lark-action);
  margin: 0 auto 0 0;
}
p,
h4 {
  margin: 0;
}
.row {
  justify-content: space-between;
  flex-wrap: wrap;
}
.row label {
  max-width: 112px;
}
.row > input:not([type='checkbox']) {
  flex: 1;
  min-width: 110px;
}
.wide {
  width: 100%;
  border-radius: 9px;
}
.link {
  border-top: 1px solid var(--lark-line);
  width: 100%;
  justify-content: space-between;
  text-align: left;
  overflow-wrap: anywhere;
}
.link span {
  white-space: nowrap;
  color: var(--lark-muted);
  font-weight: 400;
}
label {
  display: grid;
  gap: 4px;
  font-size: 13px;
  font-weight: 600;
}
input:not([type='checkbox']),
textarea,
select {
  min-width: 0;
  width: 100%;
  font: 400 16px system-ui;
  padding: 9px;
  border: 1px solid var(--lark-line);
  border-radius: 8px;
  color: inherit;
  background: var(--lark-page);
}
.gallery {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}
.cycle .save-state {
  margin-right: auto;
  font-size: 12px;
  color: var(--lark-muted);
}
.cycle button:not(:first-child) {
  border-radius: 50%;
  color: var(--steel-ink);
}
.cycle span {
  font-size: 13px;
  color: var(--steel-ink);
  font-variant-numeric: tabular-nums;
}
.cycle {
  justify-content: space-between;
  color: var(--lark-action);
  font-weight: 600;
}
.importing {
  position: fixed;
  top: calc(env(safe-area-inset-top, 0px) + 10px);
  bottom: auto;
  left: 50%;
  transform: translateX(-50%);
  width: min(360px, 90vw);
  padding: 12px 16px;
  border-radius: 12px;
  box-shadow: var(--map-control-shadow);
  background: var(--lark-panel);
  color: var(--lark-action);
  font-weight: 600;
  z-index: 50;
  pointer-events: none;
}
.explore:has(dialog[open]) .toast {
  display: none;
}
progress {
  display: block;
  width: 100%;
  height: 8px;
  margin-top: 5px;
  accent-color: var(--lark-action);
}
.badge {
  position: absolute;
  top: 5px;
  left: 5px;
  display: flex;
  align-items: center;
  gap: 3px;
  background: #096244;
  color: white;
  padding: 3px 6px;
  border-radius: 6px;
  font-size: 12px;
  box-shadow: 0 0 0 1px #ffffffaa;
}
.badge.manual {
  background: #435469;
}
.gallery button {
  position: relative;
  padding: 0;
  display: block;
  text-align: left;
}
.gallery :deep(img) {
  width: 100%;
  aspect-ratio: 1;
  object-fit: cover;
  border-radius: 7px;
}
.danger {
  color: var(--lark-error);
}
</style>
