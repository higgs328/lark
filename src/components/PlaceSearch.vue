<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref } from 'vue'
import { PhInfo, PhMagnifyingGlass, PhX } from '@phosphor-icons/vue'
import { searchPlaces, type PlaceResult } from '@/services/placeSearch'
import type { ResearchLocation } from '@/services/research'

const props = defineProps<{ center?: ResearchLocation }>()
const emit = defineEmits<{ select: [place: PlaceResult] }>()
const open = defineModel<boolean>('open', { required: true })
const input = ref<HTMLInputElement>()
const trigger = ref<HTMLButtonElement>()
const query = ref('')
const results = ref<PlaceResult[]>([])
const status = ref('')
const searching = ref(false)
const canClear = computed(() => !!(query.value || results.value.length || status.value))
let request: AbortController | undefined

async function toggle() {
  if (open.value) {
    close()
    return
  }
  open.value = true
  await nextTick()
  input.value?.focus()
}

function reset() {
  request?.abort()
  request = undefined
  query.value = ''
  results.value = []
  status.value = ''
  searching.value = false
}

function close() {
  if (!open.value) return
  reset()
  open.value = false
  trigger.value?.focus()
}

function clearOrClose() {
  if (!canClear.value) {
    close()
    return
  }
  reset()
  input.value?.focus()
}

async function submit() {
  const text = query.value.trim()
  if (!text || searching.value) return
  const controller = new AbortController()
  request = controller
  searching.value = true
  results.value = []
  status.value = 'Searching...'
  try {
    const matches = await searchPlaces(text, props.center, controller.signal)
    if (request !== controller) return
    results.value = matches
    status.value = matches.length ? '' : 'No matching locations.'
  } catch {
    if (request === controller)
      status.value = 'Place search is unavailable. Try again or enter coordinates.'
  } finally {
    if (request === controller) {
      searching.value = false
      request = undefined
    }
  }
}

function select(result: PlaceResult) {
  emit('select', result)
  close()
}

onBeforeUnmount(() => request?.abort())
</script>

<template>
  <div class="place-search" @keydown.esc.stop="close">
    <button
      ref="trigger"
      class="search-trigger"
      type="button"
      aria-label="Search locations"
      aria-controls="place-search"
      :aria-expanded="open"
      @click="toggle"
    >
      <PhMagnifyingGlass :size="21" aria-hidden="true" />
    </button>
    <Teleport to="#map-surface" defer>
      <section v-if="open" id="place-search" aria-label="Location search" @keydown.esc.stop="close">
        <form @submit.prevent="submit">
          <input
            ref="input"
            v-model="query"
            type="search"
            enterkeyhint="search"
            aria-label="Place, address, or coordinates"
            placeholder="Search places"
            maxlength="160"
          />
          <button
            type="button"
            :aria-label="canClear ? 'Clear location search' : 'Close location search'"
            :title="canClear ? 'Clear' : 'Close'"
            @click="clearOrClose"
          >
            <PhX :size="14" aria-hidden="true" />
          </button>
        </form>
        <p v-if="status" role="status">{{ status }}</p>
        <template v-if="results.length">
          <ul>
            <li v-for="result in results" :key="result.label + result.location.join(',')">
              <button type="button" @click="select(result)">{{ result.label }}</button>
            </li>
          </ul>
          <details class="search-credit">
            <summary
              aria-label="Search data attribution"
              title="Search by Photon · © OpenStreetMap contributors"
            >
              <PhInfo :size="17" aria-hidden="true" />
            </summary>
            <span>
              Photon ·
              <a
                href="https://www.openstreetmap.org/copyright"
                target="_blank"
                rel="noopener noreferrer"
              >
                © OpenStreetMap contributors
              </a>
            </span>
          </details>
        </template>
      </section>
    </Teleport>
  </div>
</template>

<style scoped>
.place-search {
  margin-left: auto;
  flex-shrink: 0;
}
.search-trigger {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--lark-header-accent);
  cursor: pointer;
}
.search-trigger:hover,
.search-trigger[aria-expanded='true'] {
  background: rgb(255 255 255 / 14%);
}
section {
  position: absolute;
  z-index: 15;
  top: calc(var(--map-header-offset, 0px) + 12px);
  left: 50%;
  transform: translateX(-50%);
  width: min(420px, calc(100% - 2 * (var(--map-control-width) + var(--map-control-inset) + 8px)));
  overflow: hidden;
  background: var(--map-control-surface);
  color: var(--map-control-ink);
  border: 1px solid var(--lark-line);
  border-radius: 12px;
  box-shadow: var(--map-control-shadow);
}
form {
  display: flex;
}
input {
  flex: 1;
  min-width: 0;
  padding: 0 10px;
  border: 0;
  background: transparent;
  color: inherit;
  font-size: 16px;
}
input::-webkit-search-cancel-button {
  appearance: none;
}
form button {
  display: grid;
  place-items: center;
  flex: 0 0 44px;
  height: 44px;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  cursor: pointer;
}
section:has(input:focus) {
  outline: 1px solid var(--lark-muted);
  outline-offset: 2px;
}
input:focus {
  outline: none;
}
section :is(button, summary):focus-visible {
  outline: 2px solid var(--map-control-ink);
  outline-offset: -2px;
}
p,
ul {
  margin: 0;
  font-size: 13px;
}
p {
  padding: 9px 10px;
  border-top: 1px solid var(--lark-line);
}
ul {
  max-height: min(48dvh, 320px);
  overflow-y: auto;
  list-style: none;
  padding: 0;
}
li button {
  width: 100%;
  min-height: 44px;
  padding: 8px 10px;
  border: 0;
  border-top: 1px solid var(--lark-line);
  background: transparent;
  color: inherit;
  text-align: left;
  cursor: pointer;
}
form button:hover,
li button:hover,
summary:hover {
  background: var(--map-control-hover);
}
.search-credit {
  border-top: 1px solid var(--lark-line);
  color: var(--lark-muted);
  font-size: 12px;
}
summary {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  margin-left: auto;
  list-style: none;
  cursor: pointer;
}
summary::-webkit-details-marker {
  display: none;
}
.search-credit span {
  display: block;
  padding: 0 10px 8px;
}
.search-credit a {
  color: inherit;
}
</style>
