<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { PhBookOpenText, PhMagnifyingGlass, PhMountains } from '@phosphor-icons/vue'
import Button from 'primevue/button'
import { researchLayers, type ResearchLayerId } from '@/config/researchLayers'
import {
  deleteResearchTarget,
  findHistoricalSheets,
  listResearchTargets,
  saveResearchTarget,
  type HistoricalSheet,
  type ResearchLocation,
  type ResearchTarget,
} from '@/services/research'

const props = defineProps<{
  open: boolean
  center?: ResearchLocation
  point?: ResearchLocation
  sheet?: HistoricalSheet
  opacity: number
  referenceStatus?: string
}>()

const views = [
  { id: 'reference', label: 'Reference', icon: PhMountains },
  { id: 'historical', label: 'Historical', icon: PhBookOpenText },
  { id: 'targets', label: 'Targets', icon: PhMagnifyingGlass },
] as const
const view = defineModel<(typeof views)[number]['id']>('view', { required: true })

const referenceLayer = defineModel<ResearchLayerId>('referenceLayer')
const referenceOpacity = defineModel<number>('referenceOpacity', { required: true })
const referenceDetails = computed(
  () => referenceLayer.value && researchLayers[referenceLayer.value],
)

const emit = defineEmits<{
  compare: [sheet?: HistoricalSheet]
  opacity: [value: number]
  place: []
  discardPoint: []
  jump: [location: ResearchLocation]
  targets: [targets: ResearchTarget[]]
}>()

const sheets = ref<HistoricalSheet[]>([])
const lookupStatus = ref('')
const looking = ref(false)
let lookup: AbortController | undefined
const targets = ref<ResearchTarget[]>([])
const activeId = defineModel<string>('activeId', { required: true })
const name = ref('')
const question = ref('')
const observation = ref('')
watch(activeId, () => {
  observation.value = ''
})
const observationDateTime = new Intl.DateTimeFormat(undefined, {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  timeZoneName: 'short',
})

function formatObservationDateTime(recordedAt: string) {
  const date = new Date(recordedAt)
  return Number.isNaN(date.getTime()) ? 'Date unavailable' : observationDateTime.format(date)
}

const storageError = ref('')
const activeTarget = computed(() => targets.value.find((target) => target.id === activeId.value))
const targetHeading = ref<HTMLElement>()

watch(
  [activeId, view, () => props.open],
  async ([id, section, open]) => {
    if (!id || section !== 'targets' || !open) return
    await nextTick()
    targetHeading.value?.focus({ preventScroll: true })
    targetHeading.value?.scrollIntoView({ block: 'nearest' })
  },
  { flush: 'post' },
)

function reloadTargets() {
  targets.value = listResearchTargets()
  emit('targets', targets.value)
}

onMounted(() => {
  try {
    reloadTargets()
  } catch {
    storageError.value = 'Research storage is unavailable on this device.'
  }
})
onBeforeUnmount(() => lookup?.abort())

async function lookUpMaps() {
  if (!props.center || looking.value) return
  const controller = new AbortController()
  lookup = controller
  looking.value = true
  lookupStatus.value = ''
  sheets.value = []
  try {
    sheets.value = await findHistoricalSheets(props.center, controller.signal)
    const first = sheets.value[0]
    if (first) emit('compare', first)
    else lookupStatus.value = 'No historical sheets found at this map center.'
  } catch (error) {
    if (!controller.signal.aborted) {
      lookupStatus.value =
        error instanceof Error ? error.message : 'Historical maps are unavailable.'
    }
  } finally {
    looking.value = false
    lookup = undefined
  }
}

function chooseSheet(event: Event) {
  const id = Number((event.target as HTMLSelectElement).value)
  emit(
    'compare',
    sheets.value.find((sheet) => sheet.id === id),
  )
}

function saveTarget() {
  const point = props.point
  if (!point || !name.value.trim() || !question.value.trim()) return
  const sheet = props.sheet
  const evidence =
    sheet &&
    point[0] >= sheet.bounds[0] &&
    point[0] <= sheet.bounds[2] &&
    point[1] >= sheet.bounds[1] &&
    point[1] <= sheet.bounds[3]
      ? sheet
      : undefined
  const target: ResearchTarget = {
    id: crypto.randomUUID(),
    name: name.value.trim(),
    question: question.value.trim(),
    location: point,
    evidence,
    observations: [],
  }
  if (!persist(target)) return
  activeId.value = target.id
  name.value = ''
  question.value = ''
  emit('discardPoint')
}

function persist(target: ResearchTarget) {
  storageError.value = ''
  try {
    saveResearchTarget(target)
    reloadTargets()
    return true
  } catch {
    storageError.value = 'Could not save to this device. Your entry is still here.'
    return false
  }
}

function openTarget(target: ResearchTarget) {
  activeId.value = target.id
  observation.value = ''
  emit('jump', target.location)
}

function removeTarget() {
  const target = activeTarget.value
  if (!target || !window.confirm('Delete this research target and all its field observations?'))
    return

  try {
    deleteResearchTarget(target.id)
    reloadTargets()
    activeId.value = ''
    storageError.value = ''
  } catch {
    storageError.value = 'Could not delete this target.'
  }
}

function recordObservation() {
  const target = activeTarget.value
  if (!target || !observation.value.trim()) return
  try {
    const latest = listResearchTargets().find((item) => item.id === target.id) ?? target
    if (
      persist({
        ...latest,
        observations: [
          ...latest.observations,
          { text: observation.value.trim(), recordedAt: new Date().toISOString() },
        ],
      })
    )
      observation.value = ''
  } catch {
    storageError.value = 'Could not save to this device. Your entry is still here.'
  }
}
function deleteObservation(entry: ResearchTarget['observations'][number]) {
  const target = activeTarget.value
  if (!target || !window.confirm('Delete this field observation?')) return

  try {
    const latest = listResearchTargets().find((item) => item.id === target.id)
    if (!latest) {
      reloadTargets()
      return
    }

    const entryIndex = latest.observations.findIndex(
      ({ recordedAt, text }) => recordedAt === entry.recordedAt && text === entry.text,
    )
    if (entryIndex === -1) {
      reloadTargets()
      return
    }

    persist({
      ...latest,
      observations: latest.observations.filter((_, index) => index !== entryIndex),
    })
  } catch {
    storageError.value = 'Could not delete this observation.'
  }
}
</script>

<template>
  <div class="research-panel" :data-view="view">
    <nav class="research-views" aria-label="Research views">
      <button
        v-for="item in views"
        :key="item.id"
        type="button"
        :aria-pressed="view === item.id"
        @click="view = item.id"
      >
        <component :is="item.icon" :size="22" aria-hidden="true" />
        {{ item.label }}
      </button>
    </nav>

    <section v-if="view === 'reference'" aria-labelledby="reference-heading">
      <h3 id="reference-heading" class="research-title">
        <span class="research-title-icon"
          ><PhMountains :size="22" weight="duotone" aria-hidden="true"
        /></span>
        Reference layers
      </h3>
      <label>
        Terrain, soils, and geology
        <select v-model="referenceLayer">
          <option :value="undefined">None</option>
          <option v-for="(layer, id) in researchLayers" :key="id" :value="id">
            {{ layer.label }}
          </option>
        </select>
      </label>
      <template v-if="referenceDetails">
        <p>{{ referenceDetails.description }}</p>
        <label>
          Layer opacity · {{ Math.round(referenceOpacity * 100) }}%
          <input v-model.number="referenceOpacity" type="range" min="0" max="1" step="0.05" />
        </label>
        <a :href="referenceDetails.information" target="_blank" rel="noopener noreferrer">
          {{ referenceLayer === 'soils' ? 'Web Soil Survey' : 'Source and legend' }}
        </a>
        <p v-if="referenceStatus" role="status">{{ referenceStatus }}</p>
      </template>
    </section>

    <section v-else-if="view === 'historical'" aria-labelledby="history-heading">
      <h3 id="history-heading" class="research-title">
        <span class="research-title-icon"
          ><PhBookOpenText :size="22" weight="duotone" aria-hidden="true"
        /></span>
        Historical maps
      </h3>
      <Button
        :label="looking ? 'Finding maps...' : 'Find maps at center'"
        size="small"
        :disabled="looking || !center"
        @click="lookUpMaps"
      />
      <p v-if="lookupStatus" role="status">{{ lookupStatus }}</p>
      <label v-if="sheets.length">
        Map edition
        <select :value="sheet?.id ?? ''" @change="chooseSheet">
          <option value="">Modern basemap only</option>
          <option v-for="edition in sheets" :key="edition.id" :value="edition.id">
            {{ edition.name }} · {{ edition.year }} · 1:{{ edition.scale.toLocaleString() }}
          </option>
        </select>
      </label>
      <template v-if="sheet">
        <p>{{ sheet.name }} · {{ sheet.year }} · 1:{{ sheet.scale.toLocaleString() }}</p>
        <label>
          Historical opacity · {{ Math.round(opacity * 100) }}%
          <input
            type="range"
            min="0"
            max="1"
            step="0.05"
            :value="opacity"
            @input="emit('opacity', Number(($event.target as HTMLInputElement).value))"
          />
        </label>
        <div class="research-actions">
          <a :href="sheet.sourceUrl" target="_blank" rel="noopener noreferrer">USGS source</a>
          <Button label="Hide map" text size="small" @click="emit('compare')" />
        </div>
      </template>
    </section>

    <section v-else aria-labelledby="targets-heading">
      <h3 id="targets-heading" class="research-title">
        <span class="research-title-icon"
          ><PhMagnifyingGlass :size="22" weight="duotone" aria-hidden="true"
        /></span>
        Research targets
      </h3>
      <Button label="Mark a location" icon="pi pi-map-marker" size="small" @click="emit('place')" />
      <form v-if="point" @submit.prevent="saveTarget">
        <p>{{ point[1].toFixed(5) }}, {{ point[0].toFixed(5) }}</p>
        <label>Target name<input v-model="name" required maxlength="100" /></label>
        <label
          >Research question<textarea v-model="question" required maxlength="1000" rows="3" />
        </label>
        <div class="research-actions">
          <Button type="submit" label="Save target" size="small" />
          <Button label="Cancel" text size="small" @click="emit('discardPoint')" />
        </div>
      </form>
      <ul v-if="targets.length" class="target-list">
        <li v-for="target in targets" :key="target.id">
          <button type="button" :aria-pressed="target.id === activeId" @click="openTarget(target)">
            {{ target.name }}
          </button>
        </li>
      </ul>
      <p v-else-if="!point">No saved targets.</p>
      <div v-if="activeTarget" class="target-detail">
        <div class="observation-heading">
          <h4 ref="targetHeading" tabindex="-1">{{ activeTarget.name }}</h4>
          <Button
            icon="pi pi-trash"
            type="button"
            size="small"
            severity="danger"
            text
            aria-label="Delete research target"
            title="Delete research target"
            @click="removeTarget"
          />
        </div>
        <p>{{ activeTarget.question }}</p>
        <div v-if="activeTarget.evidence" class="research-actions">
          <a :href="activeTarget.evidence.sourceUrl" target="_blank" rel="noopener noreferrer">
            {{ activeTarget.evidence.name }} · {{ activeTarget.evidence.year }}
          </a>
          <Button
            label="Show source map"
            outlined
            size="small"
            @click="emit('compare', activeTarget.evidence)"
          />
        </div>
        <h4>Field observations</h4>
        <ul v-if="activeTarget.observations.length" class="observation-list">
          <li v-for="(entry, index) in activeTarget.observations" :key="index">
            <div class="observation-heading">
              <time :datetime="entry.recordedAt">{{
                formatObservationDateTime(entry.recordedAt)
              }}</time>
              <Button
                icon="pi pi-trash"
                size="small"
                severity="danger"
                text
                type="button"
                :aria-label="'Delete observation ' + (index + 1)"
                title="Delete observation"
                @click="deleteObservation(entry)"
              />
            </div>
            <p>{{ entry.text }}</p>
          </li>
        </ul>
        <p v-else>No field observations yet.</p>
        <form @submit.prevent="recordObservation">
          <label
            >What did you find?<textarea v-model="observation" required maxlength="3000" rows="3" />
          </label>
          <Button type="submit" label="Save observation" size="small" />
        </form>
      </div>
      <p v-if="storageError" role="alert" class="storage-error">{{ storageError }}</p>
    </section>
  </div>
</template>

<style scoped>
.research-panel,
.research-panel section,
form,
label,
.target-detail {
  display: grid;
  gap: 10px;
}

.research-panel {
  gap: 14px;
}

.research-panel[data-view='reference'] {
  --research-accent: light-dark(#116762, #8bd4cd);
  --research-title-surface: light-dark(#e5eeea, #233733);
}

.research-panel[data-view='historical'] {
  --research-accent: light-dark(#82531e, #e3bc73);
  --research-title-surface: light-dark(#f4ead7, #3a3023);
}

.research-panel[data-view='targets'] {
  --research-accent: var(--lark-action);
  --research-title-surface: light-dark(#e7eee3, #243629);
}

.research-views {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
}

.research-views button {
  display: grid;
  justify-items: center;
  gap: 4px;
  padding: 8px 4px;
  border: 1px solid var(--lark-line);
  border-radius: 10px;
  background: var(--lark-page);
  color: var(--map-control-ink);
  font-size: 12px;
  cursor: pointer;
}

.research-views button[aria-pressed='true'] {
  border-color: var(--research-accent);
  background: color-mix(in srgb, var(--research-accent) 9%, var(--lark-panel));
  color: var(--research-accent);
  font-weight: 600;
}

.research-views button:focus-visible {
  outline: 2px solid var(--research-accent);
  outline-offset: 2px;
}

.target-detail {
  padding-top: 14px;
  border-top: 1px solid var(--lark-line);
}

h3,
h4,
p {
  margin: 0;
  overflow-wrap: anywhere;
}

.research-title {
  position: relative;
  isolation: isolate;
  display: flex;
  align-items: center;
  gap: 10px;
  overflow: hidden;
  padding: 9px 12px;
  min-height: 62px;
  border: 1px solid color-mix(in srgb, var(--research-accent) 30%, transparent);
  border-inline-start: 3px solid var(--research-accent);
  border-radius: 6px 12px 12px 6px;
  color: var(--research-accent);
  background: var(--research-title-surface);
  font:
    700 clamp(20px, 4vw, 24px) / 1.1 Georgia,
    'Times New Roman',
    serif;
}

.research-title::after {
  position: absolute;
  z-index: -1;
  inset: 0 0 0 46%;
  background: repeating-radial-gradient(
    ellipse at 105% 125%,
    transparent 0 9px,
    currentColor 9px 10px,
    transparent 10px 15px
  );
  mask-image: linear-gradient(to right, transparent, #000);
  opacity: 0.16;
  pointer-events: none;
  content: '';
}

.research-title-icon {
  display: grid;
  flex: 0 0 36px;
  width: 36px;
  height: 36px;
  place-items: center;
  border: 1px solid color-mix(in srgb, currentColor 26%, transparent);
  border-radius: 50%;
  background: color-mix(in srgb, var(--lark-panel) 58%, transparent);
}
h4 {
  font-size: 14px;
}
p,
label,
a,
time {
  font-size: 13px;
}

label {
  gap: 4px;
}
input:not([type='range']),
textarea,
select {
  width: 100%;
  border: 1px solid var(--lark-line);
  border-radius: 6px;
  padding: 7px;
  color: var(--map-control-ink);
  background: var(--lark-page);
}
input[type='range'] {
  width: 100%;
  accent-color: var(--research-accent);
}
a {
  color: var(--research-accent);
}
.research-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  align-items: center;
}
.target-list,
.observation-list {
  display: grid;
  gap: 6px;
  list-style: none;
  padding: 0;
  margin: 0;
}
.target-list button {
  width: 100%;
  min-height: 40px;
  padding: 6px 8px;
  text-align: left;
  background: var(--lark-page);
  color: var(--map-control-ink);
  border: 1px solid var(--lark-line);
  border-radius: 6px;
  cursor: pointer;
}
.target-list button[aria-pressed='true'] {
  border-color: var(--lark-action);
}
.observation-list li {
  border-block-start: 1px solid var(--lark-line);
  padding-block-start: 5px;
}
.observation-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.observation-heading time {
  font-variant-numeric: tabular-nums;
  font-weight: 600;
}

.observation-heading :deep(.p-button) {
  min-width: 36px;
  min-height: 36px;
}

.observation-list p {
  white-space: pre-wrap;
}
.storage-error {
  color: var(--lark-error);
}
</style>
