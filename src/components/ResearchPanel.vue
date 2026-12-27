<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  PhBookOpenText,
  PhCaretRight,
  PhCheck,
  PhMagnifyingGlass,
  PhMountains,
} from '@phosphor-icons/vue'
import Button from 'primevue/button'
import TargetFiles from '@/components/TargetFiles.vue'
import { terrainSources, type TerrainProvider } from '@/config/terrain'
import { landAccess, researchLayers, type ResearchLayerId } from '@/config/researchLayers'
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
  terrainProvider?: TerrainProvider
}>()

const views = [
  { id: 'reference', label: 'Reference', title: 'Reference layers', icon: PhMountains },
  { id: 'historical', label: 'Historical', title: 'Historical maps', icon: PhBookOpenText },
  { id: 'targets', label: 'Targets', title: 'Research targets', icon: PhMagnifyingGlass },
] as const
const view = defineModel<(typeof views)[number]['id']>('view', { required: true })
const activeView = computed(() => views.find((item) => item.id === view.value) ?? views[0])
const viewContent = ref<HTMLElement>()
watch(view, () => viewContent.value?.scrollTo(0, 0))

const referenceLayer = defineModel<ResearchLayerId>('referenceLayer')
const referenceOpacity = defineModel<number>('referenceOpacity', { required: true })
const emit = defineEmits<{
  compare: [sheet?: HistoricalSheet]
  opacity: [value: number]
  place: []
  discardPoint: []
  jump: [location: ResearchLocation]
  targets: [targets: ResearchTarget[]]
}>()

const sheets = ref<HistoricalSheet[]>([])
const editions = computed(() => {
  const selected = props.sheet
  return selected && !sheets.value.some(({ id }) => id === selected.id)
    ? [selected, ...sheets.value]
    : sheets.value
})

const layerInfo = computed(() => {
  if (view.value === 'reference' && referenceLayer.value) {
    const layer = researchLayers[referenceLayer.value]
    const terrain = referenceLayer.value === 'slope' || referenceLayer.value === 'hillshade'
    const provider = terrain
      ? terrainSources.find((source) => source.state === props.terrainProvider)
      : undefined
    return {
      description: layer.description,
      source: terrain && !props.terrainProvider ? undefined : (provider ?? layer).information,
      sourceLabel: (provider ?? layer).attribution,
    }
  }
  if (view.value === 'historical' && props.sheet) {
    return {
      description:
        'USGS historical topographic map at 1:' + props.sheet.scale.toLocaleString() + '.',
      source: props.sheet.sourceUrl,
      sourceLabel: 'USGS Historical Topographic Map Collection',
    }
  }
  return undefined
})

const layerOpacity = computed({
  get: () => (view.value === 'reference' ? referenceOpacity.value : props.opacity),
  set: (opacity) => {
    if (view.value === 'reference') referenceOpacity.value = opacity
    else emit('opacity', opacity)
  },
})

const lookupStatus = ref('')
const looking = ref(false)
let lookup: AbortController | undefined
const targets = ref<ResearchTarget[]>([])
const activeId = defineModel<string>('activeId', { required: true })
const targetList = ref<HTMLUListElement>()
const name = ref('')
const notes = ref('')
const editing = ref(false)
const observation = ref('')
watch(activeId, () => {
  observation.value = ''
  editing.value = false
  viewContent.value?.scrollTo(0, 0)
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
const formHeading = ref<HTMLElement>()

watch(
  [() => props.point, editing, () => props.open, view],
  async ([point, editingTarget, open, section], [previousPoint]) => {
    if (!open || section !== 'targets' || (!point && !editingTarget)) return
    if (point && point !== previousPoint) {
      name.value = ''
      notes.value = ''
      editing.value = false
    }
    await nextTick()
    formHeading.value?.focus({ preventScroll: true })
    formHeading.value?.scrollIntoView({ block: 'start' })
  },
  { flush: 'post' },
)

watch(
  [activeId, view, () => props.open],
  async ([id, section, open]) => {
    if (!id || section !== 'targets' || !open || props.point) return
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
  try {
    sheets.value = await findHistoricalSheets(props.center, controller.signal, () => {
      lookupStatus.value = 'Retrying historical catalog…'
    })
    lookupStatus.value = ''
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
    editions.value.find((sheet) => sheet.id === id),
  )
}

function saveTarget() {
  const point = props.point
  if (!point || !name.value.trim()) return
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
    question: notes.value.trim(),
    location: point,
    evidence,
    observations: [],
  }
  if (!persist(target)) return
  activeId.value = target.id
  name.value = ''
  notes.value = ''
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

async function backToTargets() {
  const id = activeId.value
  activeId.value = ''
  await nextTick()
  targetList.value
    ?.querySelector<HTMLButtonElement>(`[data-target-id="${CSS.escape(id)}"]`)
    ?.focus()
}

function editTarget() {
  const target = activeTarget.value
  if (!target) return
  name.value = target.name
  notes.value = target.question
  editing.value = true
}

function saveTargetEdits() {
  if (!name.value.trim()) return
  try {
    const latest = listResearchTargets().find((target) => target.id === activeId.value)
    if (!latest) {
      reloadTargets()
      editing.value = false
      return
    }

    if (persist({ ...latest, name: name.value.trim(), question: notes.value.trim() }))
      editing.value = false
  } catch {
    storageError.value = 'Could not save this target.'
  }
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
    <div class="research-view-heading">
      <h3 id="research-view-title" class="research-title">
        <span class="research-title-icon">
          <component :is="activeView.icon" :size="16" weight="duotone" aria-hidden="true" />
        </span>
        {{ activeView.title }}
      </h3>
    </div>
    <div ref="viewContent" class="research-view-content">
      <section
        v-if="view !== 'targets'"
        :id="view === 'reference' ? 'reference-settings' : 'historical-settings'"
        aria-labelledby="research-view-title"
      >
        <template v-if="view === 'historical'">
          <Button
            :label="looking ? 'Finding maps...' : 'Find maps'"
            icon="pi pi-search"
            size="small"
            title="Find historical maps at the center of the map"
            :disabled="looking || !center"
            @click="lookUpMaps"
          />
          <p v-if="lookupStatus" role="status">{{ lookupStatus }}</p>
        </template>

        <label v-if="view === 'reference' || editions.length" class="layer-selection">
          Selected layer
          <select v-if="view === 'reference'" v-model="referenceLayer">
            <option :value="undefined">None</option>
            <option v-for="(layer, id) in researchLayers" :key="id" :value="id">
              {{ layer.label }}
            </option>
          </select>
          <select v-else :value="sheet?.id ?? ''" @change="chooseSheet">
            <option value="">None</option>
            <option v-for="edition in editions" :key="edition.id" :value="edition.id">
              {{ edition.name }} · {{ edition.year }} · 1:{{ edition.scale.toLocaleString() }}
            </option>
          </select>
        </label>

        <template v-if="layerInfo">
          <label class="layer-detail layer-opacity">
            <span class="opacity-heading">
              Opacity
              <span>{{ Math.round(layerOpacity * 100) }}%</span>
            </span>
            <input v-model.number="layerOpacity" type="range" min="0" max="1" step="0.05" />
          </label>
          <div class="layer-detail">
            <h4>Description</h4>
            <p>{{ layerInfo.description }}</p>
            <ul
              v-if="view === 'reference' && referenceLayer === 'publicLands'"
              class="access-key"
              aria-label="Reported public access"
            >
              <li v-for="item in landAccess" :key="item.label">
                <span :style="{ backgroundColor: item.color }"></span>{{ item.label }}
              </li>
            </ul>
            <a
              v-if="layerInfo.source"
              :href="layerInfo.source"
              target="_blank"
              rel="noopener noreferrer"
            >
              {{ layerInfo.sourceLabel }}
            </a>
          </div>
          <p v-if="view === 'reference' && referenceStatus" role="status">{{ referenceStatus }}</p>
        </template>
      </section>

      <section v-else aria-labelledby="research-view-title">
        <form
          v-if="point || editing"
          class="target-form"
          @submit.prevent="point ? saveTarget() : saveTargetEdits()"
        >
          <h4 ref="formHeading" tabindex="-1">
            {{ point ? 'New research target' : 'Edit target' }}
          </h4>
          <p v-if="point" class="target-coordinates">
            {{ point[1].toFixed(5) }}, {{ point[0].toFixed(5) }}
          </p>
          <label>Target name<input v-model="name" required maxlength="100" /></label>
          <label>
            <span>What makes this spot worth checking? <small>Optional</small></span>
            <textarea
              v-model="notes"
              maxlength="1000"
              rows="3"
              placeholder="An old map shows a road crossing here. Look for stone abutments."
            />
          </label>
          <div class="research-actions">
            <Button type="submit" :label="point ? 'Save target' : 'Save changes'" size="small" />
            <Button
              label="Cancel"
              text
              size="small"
              @click="point ? emit('discardPoint') : (editing = false)"
            />
          </div>
        </form>
        <div v-else-if="activeTarget" class="target-detail">
          <div class="target-toolbar">
            <Button
              label="Back to targets"
              icon="pi pi-arrow-left"
              type="button"
              size="small"
              text
              @click="backToTargets"
            />
            <div class="research-actions target-actions">
              <Button
                label="Edit"
                icon="pi pi-pencil"
                type="button"
                size="small"
                text
                @click="editTarget"
              />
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
          </div>
          <div class="target-summary">
            <h4 ref="targetHeading" tabindex="-1">{{ activeTarget.name }}</h4>
            <dl class="target-fields">
              <div>
                <dt>Coordinates</dt>
                <dd class="target-coordinates">
                  {{ activeTarget.location[1].toFixed(5) }},
                  {{ activeTarget.location[0].toFixed(5) }}
                </dd>
              </div>
              <div v-if="activeTarget.question">
                <dt>Research notes</dt>
                <dd class="target-notes">{{ activeTarget.question }}</dd>
              </div>
            </dl>
          </div>
          <TargetFiles :key="activeTarget.id" :target="activeTarget" />
          <div v-if="activeTarget.evidence" class="target-source">
            <h5>Historical source</h5>
            <div class="research-actions">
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
          </div>
          <div class="target-journal">
            <h5>Field observations</h5>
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
            <p v-else class="observation-empty">No field observations yet.</p>
            <form class="observation-form" @submit.prevent="recordObservation">
              <label
                >What did you find?<textarea
                  v-model="observation"
                  required
                  maxlength="3000"
                  rows="3"
                />
              </label>
              <Button type="submit" label="Save observation" size="small" />
            </form>
          </div>
        </div>
        <template v-else>
          <Button
            label="Mark a location"
            icon="pi pi-map-marker"
            size="small"
            @click="emit('place')"
          />
          <TargetFiles :count="targets.length" @imported="reloadTargets" />
          <ul v-if="targets.length" ref="targetList" class="target-list">
            <li v-for="target in targets" :key="target.id">
              <button type="button" :data-target-id="target.id" @click="openTarget(target)">
                <span class="target-list-icon" aria-hidden="true">
                  <PhMagnifyingGlass :size="19" />
                  <span v-if="target.observations.length" class="target-list-check">
                    <PhCheck :size="9" weight="bold" />
                  </span>
                </span>
                <span class="target-row-text">
                  <strong>{{ target.name }}</strong>
                  <small v-if="target.observations.length">
                    {{ target.observations.length }}
                    {{ target.observations.length === 1 ? 'observation' : 'observations' }}
                  </small>
                  <small v-else>Unobserved</small>
                </span>
                <PhCaretRight :size="15" aria-hidden="true" />
              </button>
            </li>
          </ul>
          <p v-else class="empty-targets">No saved targets.</p>
        </template>
        <p v-if="storageError" role="alert" class="storage-error">{{ storageError }}</p>
      </section>
    </div>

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
  </div>
</template>

<style scoped>
.research-panel section,
form,
label,
.target-detail {
  display: grid;
  gap: 10px;
}

.research-panel {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  min-height: 0;
}

.research-view-heading {
  flex-shrink: 0;
}

.research-view-content {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior-y: contain;
  padding: 16px;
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
  flex-shrink: 0;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 4px;
  padding: 4px 8px;
  border-top: 1px solid var(--lark-line);
  background: var(--lark-panel);
}

.research-views button {
  display: grid;
  justify-items: center;
  gap: 3px;
  min-height: 46px;
  padding: 5px 4px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--lark-muted);
  font-size: 12px;
  cursor: pointer;
}

.research-views button:hover {
  background: var(--map-control-hover);
}

.research-views button[aria-pressed='true'] {
  background: var(--research-title-surface);
  color: var(--research-accent);
  font-weight: 600;
}

.research-views button:focus-visible {
  outline: 2px solid var(--research-accent);
  outline-offset: -2px;
}

.target-files.reviewing + .empty-targets,
.target-files.reviewing + .target-list {
  display: none;
}

.target-detail {
  gap: 16px;
}

.target-toolbar {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 4px;
  border-bottom: 1px solid var(--lark-line);
}

.target-toolbar :deep(.p-button) {
  min-height: 38px;
}

.target-summary,
.target-fields {
  display: grid;
  gap: 10px;
}

.target-fields,
.target-fields dd {
  margin: 0;
}

.target-fields dd {
  margin-top: 3px;
  font-size: 13px;
  overflow-wrap: anywhere;
}

.target-fields dt {
  color: var(--lark-muted);
  font-size: 12px;
  font-weight: 600;
}

.target-summary h4 {
  font:
    700 21px / 1.2 Georgia,
    'Times New Roman',
    serif;
}

.target-coordinates {
  color: var(--lark-muted);
  font-variant-numeric: tabular-nums;
}

.target-source,
.target-journal {
  display: grid;
  gap: 8px;
}

.target-source,
.target-journal {
  padding-top: 12px;
  border-top: 1px solid var(--lark-line);
}

.target-source a {
  overflow-wrap: anywhere;
}

.target-detail h5 {
  margin: 0;
  color: var(--research-accent);
  font-size: 13px;
}

.observation-empty {
  color: var(--lark-muted);
}

.observation-form {
  padding-top: 10px;
  border-top: 1px solid var(--lark-line);
}

.observation-form :deep(.p-button) {
  justify-self: start;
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
  gap: 8px;
  overflow: hidden;
  min-height: 36px;
  padding: 4px 16px;
  border-bottom: 1px solid var(--lark-line);
  color: var(--research-accent);
  background: var(--research-title-surface);
  font:
    700 16px / 1.2 Georgia,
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
  flex: 0 0 24px;
  width: 24px;
  height: 24px;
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

form {
  gap: 12px;
}

.target-form h4 {
  font:
    700 19px / 1.2 Georgia,
    'Times New Roman',
    serif;
}

.target-form .target-coordinates {
  margin-top: -6px;
}

label {
  gap: 6px;
  font-weight: 600;
  line-height: 1.4;
}

label small {
  margin-inline-start: 4px;
  color: var(--lark-muted);
  font-size: 11px;
  font-weight: 400;
}

input:not([type='range']),
textarea,
select {
  width: 100%;
  min-height: 42px;
  border: 1px solid color-mix(in srgb, var(--lark-muted) 40%, transparent);
  border-radius: 8px;
  padding: 9px 11px;
  color: var(--map-control-ink);
  background: color-mix(in srgb, var(--lark-page) 62%, var(--lark-panel));
  font-size: 16px;
  font-weight: 400;
  line-height: 1.4;
}

textarea {
  resize: vertical;
}

textarea::placeholder {
  color: var(--lark-muted);
  opacity: 1;
}

:is(input:not([type='range']), textarea, select):focus {
  border-color: var(--research-accent);
  outline: 2px solid color-mix(in srgb, var(--research-accent) 25%, transparent);
  outline-offset: 1px;
}

.target-form .research-actions,
.observation-form :deep(.p-button) {
  margin-top: 2px;
}

.target-form :deep(.p-button),
.observation-form :deep(.p-button) {
  min-height: 40px;
  border-radius: 8px;
}

.layer-detail {
  display: grid;
  gap: 5px;
  padding-top: 10px;
  border-top: 1px solid var(--lark-line);
}

.access-key {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
  list-style: none;
  padding: 0;
  margin: 6px 0;
  font-size: 13px;
}
.access-key li {
  display: flex;
  align-items: center;
  gap: 6px;
}
.access-key span {
  width: 12px;
  height: 12px;
  border-radius: 3px;
}

.layer-detail h4 {
  font-size: 13px;
}

.layer-detail a {
  justify-self: start;
}

.opacity-heading {
  display: flex;
  justify-content: space-between;
  gap: 8px;
}

.opacity-heading span {
  color: var(--lark-muted);
  font-variant-numeric: tabular-nums;
}

input[type='range'] {
  width: 100%;
  margin: 0;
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
.target-list {
  gap: 0;
}

.target-list li + li {
  border-top: 1px solid var(--lark-line);
}

.target-list button {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 54px;
  padding: 8px 4px;
  border: 0;
  background: transparent;
  color: var(--map-control-ink);
  text-align: left;
  cursor: pointer;
}

.target-list button:hover {
  background: var(--map-control-hover);
}

.target-list-icon {
  display: grid;
  position: relative;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: var(--research-title-surface);
  color: var(--research-accent);
}

.target-list-check {
  position: absolute;
  right: -2px;
  bottom: -1px;
  display: grid;
  place-items: center;
  width: 15px;
  height: 15px;
  border: 1px solid var(--lark-panel);
  border-radius: 50%;
  background: var(--lark-action);
  color: var(--lark-action-ink);
}

.target-row-text {
  display: grid;
  gap: 2px;
  overflow-wrap: anywhere;
  font-size: 14px;
}

.target-row-text small,
.target-list button > svg {
  color: var(--lark-muted);
}
.observation-list li {
  padding-bottom: 6px;
}

.observation-list li + li {
  border-top: 1px solid var(--lark-line);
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

.target-actions {
  gap: 2px;
}

.target-notes,
.observation-list p {
  white-space: pre-wrap;
  line-height: 1.5;
}
.storage-error {
  color: var(--lark-error);
}
</style>
