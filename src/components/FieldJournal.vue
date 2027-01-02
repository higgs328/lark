<script setup lang="ts">
import { computed, ref } from 'vue'
import { PhCamera, PhCaretDown, PhImages, PhMapPin } from '@phosphor-icons/vue'
import { trips, type Trip, type Shot } from '@/services/journal'
import PhotoDirection from './PhotoDirection.vue'
import JournalImage from './JournalImage.vue'

const props = defineProps<{
  outing: string
  photos: Shot[]
  busy: boolean
  status: string
  pending?: string
}>()
const emit = defineEmits<{
  outing: [id: string]
  review: [item: Trip]
  edit: [id: string]
  pin: [item?: Shot]
  dropPhoto: [item: Shot, event: PointerEvent]
  importPhotos: []
}>()
const noDirection = defineModel<boolean>('noDirection')
const unplaced = defineModel<boolean>('unplaced')
const unlinked = defineModel<boolean>('unlinked')
function resetFilters() {
  noDirection.value = false
  unplaced.value = false
  unlinked.value = false
}
const collapsed = ref(new Set<string>())
const pageSize = 24
const limits = ref(new Map<string, number>())
function toggleDay(date: string) {
  if (collapsed.value.has(date)) collapsed.value.delete(date)
  else collapsed.value.add(date)
}
const outingDetails = computed(() => trips.value.find((t) => t.id === props.outing))
const dates = new Intl.DateTimeFormat(undefined, { month: 'long', day: 'numeric', year: 'numeric' })
const days = computed(() => {
  const result = new Map<string, Shot[]>()
  for (const item of props.photos) {
    const date = dates.format(item.captured)
    if (!result.has(date)) result.set(date, [])
    result.get(date)!.push(item)
  }
  return result
})
const drag = ref<{
  item: Shot
  pointer: number
  x: number
  y: number
  startX: number
  startY: number
  moving: boolean
}>()
const preview = computed(() => (drag.value?.moving ? drag.value : undefined))
let suppressClick = false
function start(e: PointerEvent, item: Shot, handle = false) {
  suppressClick = false
  if (!e.isPrimary || e.button !== 0 || (!handle && e.pointerType === 'touch')) return
  const el = e.currentTarget as HTMLElement
  el.setPointerCapture(e.pointerId)
  drag.value = {
    item,
    pointer: e.pointerId,
    x: e.clientX,
    y: e.clientY,
    startX: e.clientX,
    startY: e.clientY,
    moving: false,
  }
}
function move(e: PointerEvent) {
  const d = drag.value
  if (!d || d.pointer !== e.pointerId) return
  d.x = e.clientX
  d.y = e.clientY
  if (Math.hypot(d.x - d.startX, d.y - d.startY) > 6) d.moving = true
}
function finish(e: PointerEvent) {
  const d = drag.value
  if (!d || d.pointer !== e.pointerId) return
  drag.value = undefined
  if (e.type === 'pointerup' && d.moving) {
    suppressClick = true
    emit('dropPhoto', d.item, e)
  }
}
function activate(e: MouseEvent, item: Shot, handle = false) {
  if (suppressClick && e.detail) return
  if (handle) emit('pin', item)
  else emit('edit', item.id)
}
</script>
<template>
  <div
    class="journal"
    @pointermove="move"
    @pointerup="finish"
    @pointercancel="finish"
    @lostpointercapture="finish"
  >
    <div class="tools">
      <button :disabled="busy" @click="emit('importPhotos')">
        <PhImages :size="19" />Import photos
      </button>
    </div>
    <div v-if="trips.length" class="tools">
      <select
        :value="outing"
        aria-label="Filter by outing"
        @change="emit('outing', ($event.target as HTMLSelectElement).value)"
      >
        <option value="">All outings</option>
        <option v-for="trip in trips" :key="trip.id" :value="trip.id">
          {{ trip.name }} · {{ dates.format(trip.start) }}
        </option>
      </select>
      <button v-if="outingDetails?.end" @click="emit('review', outingDetails)">Details</button>
    </div>
    <div class="filters">
      <button :aria-pressed="!unplaced && !unlinked && !noDirection" @click="resetFilters">
        All
      </button>
      <button :aria-pressed="unlinked" @click="unlinked = !unlinked">Unlinked</button>
      <button :aria-pressed="unplaced" @click="unplaced = !unplaced">Unplaced</button>
      <button :aria-pressed="noDirection" @click="noDirection = !noDirection">No direction</button>
    </div>
    <button v-if="pending" class="cancel" @click="emit('pin')">Tap map to place · Cancel</button>
    <p v-else role="status">
      {{
        status ||
        (photos.length
          ? 'Drag a photo onto the map, or tap its pin and then tap the map.'
          : noDirection || unplaced || unlinked
            ? 'No matching photos.'
            : 'No photos here yet.')
      }}
    </p>
    <section v-for="[date, items] in days" :key="date">
      <h3>
        <button class="day" :aria-expanded="!collapsed.has(date)" @click="toggleDay(date)">
          {{ date }}
          <small>{{ items.length }} {{ items.length === 1 ? 'photo' : 'photos' }}</small>
          <PhCaretDown :size="16" aria-hidden="true" />
        </button>
      </h3>
      <template v-if="!collapsed.has(date)">
        <div class="grid">
          <div
            v-for="item in items.slice(0, limits.get(date) ?? pageSize)"
            :key="item.id"
            class="tile"
            :class="{ active: item.id === pending }"
          >
            <button
              class="photo"
              @dragstart.prevent
              @pointerdown="start($event, item)"
              @click="activate($event, item)"
            >
              <JournalImage :id="item.id" />
              <span
                class="status"
                :class="{ manual: item.source === 'manual', missing: !item.location }"
              >
                <PhMapPin weight="fill" :size="13" />{{
                  !item.location ? 'Unplaced' : item.source === 'manual' ? 'Placed' : 'GPS'
                }}
              </span>
              <i
                v-if="item.target"
                class="pi pi-link"
                title="Linked to a target"
                aria-label="Linked to a target"
              />
              <div class="caption">
                <small>{{
                  new Date(item.captured).toLocaleTimeString(undefined, {
                    hour: 'numeric',
                    minute: '2-digit',
                  })
                }}</small
                ><PhotoDirection :photo="item" />
              </div>
            </button>
            <button
              class="pin"
              :aria-label="item.location ? 'Move photo pin' : 'Place photo on map'"
              @pointerdown="start($event, item, true)"
              @click="activate($event, item, true)"
            >
              <PhMapPin :size="20" weight="fill" />
            </button>
          </div>
        </div>
        <button
          v-if="items.length > (limits.get(date) ?? pageSize)"
          @click="limits.set(date, (limits.get(date) ?? pageSize) + pageSize)"
        >
          More photos
        </button>
      </template>
    </section>
    <Teleport to="body">
      <div
        v-if="preview"
        class="preview"
        :style="{ left: preview.x + 'px', top: preview.y + 'px' }"
      >
        <JournalImage :id="preview.item.id" /><PhCamera :size="16" />
      </div>
    </Teleport>
  </div>
</template>
<style scoped>
.cancel {
  position: sticky;
  top: 0;
  background: var(--lark-panel);
  z-index: 1;
  width: 100%;
}
h3 {
  font: 600 19px Georgia;
  margin: 8px 0 6px;
  color: var(--map-control-ink);
}
.day {
  display: flex;
  align-items: center;
  width: 100%;
  gap: 8px;
  font: inherit;
  text-align: left;
}
.day small {
  margin-left: auto;
  font: 500 12px system-ui;
  color: var(--lark-muted);
  white-space: nowrap;
}
.day svg {
  color: var(--lark-action);
  flex: none;
}
.day[aria-expanded='false'] svg {
  transform: rotate(-90deg);
}
.filters {
  display: flex;
  flex-wrap: wrap;
  gap: 3px;
  background: light-dark(#eff3f5, #28343c);
  padding: 4px;
  border-radius: 12px;
  margin: 12px 0;
}
.filters button {
  justify-content: center;
  font-size: 13px;
  padding: 0 3px;
  flex: 1 0 auto;
  color: light-dark(#435d6b, #c8dce5);
  border-radius: 9px;
  min-height: 38px;
}
.filters button[aria-pressed='true'] {
  background: var(--lark-panel);
  box-shadow: 0 1px 4px #16283621;
  color: var(--lark-action);
}
.tools select {
  flex: 1;
  min-width: 0;
  font: inherit;
  background: var(--lark-panel);
  color: inherit;
  padding: 6px;
  border: 1px solid var(--lark-line);
  border-radius: 6px;
}
.journal {
  padding: 10px 18px 22px;
  font-size: 14px;
  color: var(--lark-action);
}
.tools,
button,
span {
  display: flex;
  align-items: center;
  gap: 5px;
}
.tools {
  justify-content: space-between;
  flex-wrap: wrap;
  min-height: 42px;
}
.tools:first-child {
  border-bottom: 1px solid var(--lark-line);
}
button {
  cursor: pointer;
  min-height: 42px;
  border: none;
  background: none;
  color: inherit;
  font-weight: 600;
  padding: 0;
}
p {
  font-size: 13px;
  color: var(--lark-muted);
  margin: 4px 0 14px;
  line-height: 1.45;
}
.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 139px), 1fr));
  gap: 17px 12px;
}
.tile {
  position: relative;
  user-select: none;
  -webkit-touch-callout: none;
}
.tile.active,
.tile:hover {
  outline: 2px solid var(--lark-action);
  outline-offset: 2px;
  border-radius: 8px;
}
.photo small {
  font-size: 12px;
  white-space: nowrap;
  color: var(--lark-muted);
}
.photo {
  display: grid;
  width: 100%;
  justify-items: start;
  font-weight: 400;
}
.photo :deep(img),
.preview :deep(img) {
  width: 100%;
  aspect-ratio: 1;
  object-fit: cover;
  border-radius: 11px;
  pointer-events: none;
}
.status,
.pin,
.pi-link {
  position: absolute;
  border-radius: 6px;
  box-shadow: 0 1px 4px #0003;
}
.caption {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 3px;
  width: 100%;
  font-variant-numeric: tabular-nums;
  flex-wrap: wrap;
}
.caption small {
  font-size: 11px;
}
.pi-link {
  right: 6px;
  top: 6px;
  background: #173e32;
  color: white;
  padding: 6px;
  font-size: 12px;
}
.status {
  top: 6px;
  left: 5px;
  background: #096244;
  color: white;
  font-size: 11px;
  font-weight: 600;
  padding: 3px 5px;
}
.status.missing {
  background: #493822;
  color: #ffe2a8;
}
.manual {
  background: #435469;
}
.pin {
  bottom: 31px;
  right: 4px;
  width: 36px;
  min-height: 36px;
  justify-content: center;
  background: var(--lark-panel);
  touch-action: none;
  cursor: grab;
  border-radius: 50%;
}
.preview {
  position: fixed;
  pointer-events: none;
  z-index: 9999;
  transform: translate(-50%, calc(-100% - 6px));
  width: 58px;
  background: white;
  padding: 3px;
  border-radius: 9px;
  box-shadow: 0 2px 8px #0005;
  text-align: center;
  color: #096244;
}
.preview::after {
  content: '';
  position: absolute;
  bottom: -12px;
  left: 23px;
  border: 6px solid transparent;
  border-top-color: white;
  border-bottom: none;
}
</style>
