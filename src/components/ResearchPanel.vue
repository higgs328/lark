<script setup lang="ts">
import PhotoCarousel from './PhotoCarousel.vue'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { PhBookOpenText, PhCheck, PhMountains, PhNotebook } from '@phosphor-icons/vue'
import Button from 'primevue/button'
import ListHeading from '@/components/ListHeading.vue'
import Menu from 'primevue/menu'
import { placeColors, searchPath, targetTags } from '@/config/targetAppearance'
import { useTargetPlaces } from './useTargetPlaces'
import { shots } from '@/services/journal'
import JournalImage from './JournalImage.vue'
import PlaceRow from './PlaceRow.vue'
import LayerRow from './LayerRow.vue'
import MyMaps from './MyMaps.vue'
import type { MyMap } from '@/services/myMaps'
import ObservationPhotos from './ObservationPhotos.vue'
import { savePhotos, discardUnused, photoIds, type Photo } from '@/services/observationPhotos'
import NotebookSummary from './NotebookSummary.vue'
import TargetFiles from '@/components/TargetFiles.vue'
import { terrainSources, type TerrainProvider } from '@/config/terrain'
import { landAccess, researchLayers, type ResearchLayerId } from '@/config/researchLayers'
import {
  deleteResearchTarget,
  findHistoricalSheets,
  listResearchTargets,
  saveResearchTarget,
  type FieldObservation,
  type HistoricalSheet,
  type ResearchLocation,
  type ResearchTarget,
} from '@/services/research'

const props = defineProps<{
  open: boolean
  center?: ResearchLocation
  point?: ResearchLocation
  myMap?: MyMap
  sheet?: HistoricalSheet
  opacity: number
  referenceStatus?: string
  terrainProvider?: TerrainProvider
}>()

const views = [
  { id: 'reference', label: 'Reference', title: 'Reference layers', icon: PhMountains },
  { id: 'historical', label: 'Historical', title: 'Historical maps', icon: PhBookOpenText },
  { id: 'targets', label: 'Notebook', title: 'Notebook', icon: PhNotebook },
] as const
const view = defineModel<(typeof views)[number]['id']>('view', { required: true })
const activeView = computed(() => views.find((item) => item.id === view.value) ?? views[0])
const viewContent = ref<HTMLElement>()
watch(view, () => viewContent.value?.scrollTo(0, 0))

const referenceLayer = defineModel<ResearchLayerId>('referenceLayer')
const referenceOpacity = defineModel<number>('referenceOpacity', { required: true })
const emit = defineEmits<{
  journal: [id?: string]
  targetCreated: [id: string]
  localMap: [item?: MyMap]
  compare: [sheet?: HistoricalSheet]
  opacity: [value: number]
  place: []
  movePin: [location: ResearchLocation]
  discardPoint: []
  jump: [location: ResearchLocation, zoomIn: boolean]
  fit: [locations: ResearchLocation[]]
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
  if (view.value === 'historical' && props.myMap)
    return {
      description: props.myMap.filename + ' · Saved in this browser',
      source: undefined,
      sourceLabel: '',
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
const targetList = ref<HTMLElement>()
const {
  allTags,
  colorFor,
  nextColor,
  filter,
  hidden,
  expandedPlaces,
  lastPlace,
  places,
  groups,
  visible,
  resetFilters,
  toggle,
  reveal,
  changePlace,
  loadPlaces,
} = useTargetPlaces(targets)
const place = ref('')
const creatingPlace = ref(false)
const placeNameInput = ref<HTMLInputElement>()
function cancelPlace() {
  creatingPlace.value = false
  storageError.value = ''
}
function markLocation(key = lastPlace.value) {
  lastPlace.value = key
  emit('place')
}
const editingPlace = ref<string>()
const chosenColor = ref('')
const showTags = ref(false)
const notebookVersion = ref(0)
const notebook = ref<InstanceType<typeof NotebookSummary>>()
const files = ref<InstanceType<typeof TargetFiles>>()
const addMenu = ref<InstanceType<typeof Menu>>()
const targetActions = [
  { label: 'Mark a location', icon: 'pi pi-map-marker', command: () => markLocation() },
  { label: 'Add a place', icon: 'pi pi-folder-plus', command: () => startPlace() },
]
async function startPlace(key?: string) {
  editingPlace.value = key
  chosenColor.value = key ? colorFor(key) : nextColor()
  newPlace.value = key ?? ''
  storageError.value = ''
  creatingPlace.value = true
  await nextTick()
  placeNameInput.value?.focus()
}
function selectPlace(event: Event) {
  const select = event.target as HTMLSelectElement
  if (select.selectedIndex === select.options.length - 1) {
    select.value = place.value
    startPlace()
  } else place.value = select.value
}
watch([activeId, () => props.point, view, () => props.open], () => {
  creatingPlace.value = false
})
const newPlace = ref('')
const namedPlaces = computed(() => places.value.filter(Boolean))
const tags = ref<string[]>([])
const tagInput = ref('')
const suggestions = computed(() =>
  allTags.value.filter((tag) => !tags.value.some((t) => t.toLowerCase() === tag.toLowerCase())),
)
const markers = computed(() =>
  visible.value.map((t) => ({ ...t, placeColor: colorFor(t.place ?? '') })),
)
watch(markers, (items) => emit('targets', items), { immediate: true })
watch(allTags, (names) => {
  if (!names.some((name) => name.toLowerCase() === filter.value.toLowerCase())) resetFilters()
})

function tagKey(event: KeyboardEvent) {
  if (event.isComposing || !['Enter', ','].includes(event.key)) return
  event.preventDefault()
  addTag()
}
function addTag() {
  const next = tagInput.value.trim()
  if (next && !tags.value.some((t) => t.toLowerCase() === next.toLowerCase())) tags.value.push(next)
  tagInput.value = ''
}

function organization() {
  addTag()
  const value = place.value.trim()
  return {
    place: places.value.find((p) => p.toLowerCase() === value.toLowerCase()) || value || undefined,
    placeColor: value ? colorFor(value) : undefined,
    category: undefined,
    tags: tags.value.length ? [...tags.value] : undefined,
  }
}

function savedOrganization(target: ResearchTarget) {
  lastPlace.value = target.place ?? ''
  reveal(lastPlace.value)
  if (!visible.value.some((t) => t.id === target.id)) resetFilters()
}

function zoomGroup(key: string, items: ResearchTarget[]) {
  hidden.value.delete(key)
  emit(
    'fit',
    items.map((t) => t.location),
  )
}

function showAll() {
  hidden.value.clear()
  resetFilters()
}
async function togglePlace(key: string) {
  storageError.value = ''
  toggle(expandedPlaces.value, key)
  if (!expandedPlaces.value.has(key)) return
  await nextTick()
  const group = targetList.value?.querySelector(`[data-place="${CSS.escape(key)}"]`)
  group?.querySelector('.target-list li, .empty-targets')?.scrollIntoView({ block: 'nearest' })
}
function updatePlace(key?: string, remove = false) {
  const next = remove ? '' : newPlace.value.trim()
  if (!remove && !next) return
  if (remove && !window.confirm('Remove “' + key + '” and move all its targets to Unassigned?'))
    return
  if (next && places.value.some((p) => p !== key && p.toLowerCase() === next.toLowerCase())) {
    storageError.value = 'That place already exists.'
    return
  }
  try {
    changePlace(key, next, chosenColor.value)
    if (key === undefined) {
      place.value = lastPlace.value = next
    }
    creatingPlace.value = false
    reloadTargets()
    storageError.value = ''
  } catch {
    storageError.value = 'Could not update the place. Reload and try again.'
  }
}
const name = ref('')
const notes = ref('')
const editing = ref(false)
const observation = ref('')
const draftPhotos = ref<Photo[]>([])
const savingPhotos = ref(false)
const preparingPhotos = ref(false)
const observationForm = ref<HTMLFormElement>()

async function addDraftPhotos(photos: Photo[]) {
  draftPhotos.value = [...draftPhotos.value, ...photos]
  // The thumbnail row can push Save below the visible edge of the sheet.
  await nextTick()
  if (props.open && view.value === 'targets') {
    observationForm.value?.scrollIntoView({ block: 'end' })
  }
}

// Keep unfinished field notes with their target while browsing this session.
const drafts = new Map<string, { text: string; photos: Photo[] }>()
watch(activeId, (id, previous) => {
  if (
    previous &&
    targets.value.some((t) => t.id === previous) &&
    (observation.value || draftPhotos.value.length)
  )
    drafts.set(previous, { text: observation.value, photos: draftPhotos.value })
  const draft = drafts.get(id)
  drafts.delete(id)
  draftPhotos.value = draft?.photos ?? []
  preparingPhotos.value = false
  observation.value = draft?.text ?? ''
  storageError.value = ''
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
const linkedPhotos = computed(() => shots.value.filter((s) => s.target === activeId.value))
const targetHeading = ref<HTMLElement>()
const formHeading = ref<HTMLElement>()

watch(
  [() => props.point, editing, () => props.open, view],
  async ([point, editingTarget, open, section], [previousPoint]) => {
    if (!open || section !== 'targets' || (!point && !editingTarget)) return
    if (point && point !== previousPoint) {
      name.value = ''
      notes.value = ''
      place.value = namedPlaces.value.includes(lastPlace.value) ? lastPlace.value : ''
      newPlace.value = ''
      tags.value = []
      tagInput.value = ''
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
    if (!navigation.value?.contains(document.activeElement))
      targetHeading.value?.focus({ preventScroll: true })
    targetHeading.value?.scrollIntoView({ block: 'nearest' })
  },
  { flush: 'post' },
)

function reloadTargets() {
  notebookVersion.value++
  loadPlaces()
  targets.value = listResearchTargets()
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
    if (controller.signal.aborted) return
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

function chooseLocal(item?: MyMap) {
  lookup?.abort()
  lookupStatus.value = ''
  emit('localMap', item)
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
    updatedAt: new Date().toISOString(),
    ...organization(),
    name: name.value.trim(),
    question: notes.value.trim(),
    location: point,
    evidence,
    observations: [],
  }
  if (!persist(target)) return
  emit('targetCreated', target.id)
  savedOrganization(target)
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

const navigation = ref<HTMLElement>()
const targetIndex = computed(() => visible.value.findIndex((t) => t.id === activeId.value))
function cycleTarget(step: -1 | 1) {
  const items = visible.value
  if (items.length < 2 || targetIndex.value < 0) return
  const next = items[(targetIndex.value + step + items.length) % items.length]
  if (next) openTarget(next, false)
}

function openTarget(target: ResearchTarget, zoomIn = true) {
  reveal(target.place ?? '')
  activeId.value = target.id
  emit('jump', target.location, zoomIn)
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
  place.value = target.place ?? ''
  newPlace.value = ''
  tags.value = [...targetTags(target)]
  tagInput.value = ''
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

    const updated = {
      ...latest,
      updatedAt: new Date().toISOString(),
      name: name.value.trim(),
      question: notes.value.trim(),
      ...organization(),
    }
    if (persist(updated)) {
      savedOrganization(updated)
      editing.value = false
    }
  } catch {
    storageError.value = 'Could not save this target.'
  }
}

function moveTarget(location: ResearchLocation) {
  try {
    const latest = listResearchTargets().find((item) => item.id === activeId.value)
    const previous = activeTarget.value
    if (
      !latest ||
      !previous ||
      latest.location.some((value, index) => value !== previous.location[index])
    ) {
      reloadTargets()
      return 'The target changed. Cancel and reopen it.'
    }
    if (!persist({ ...latest, location, updatedAt: new Date().toISOString() }))
      return 'Could not save this location. Check browser storage.'
  } catch {
    return 'Could not update this pin. Try again.'
  }
}
function clearTargetSelection() {
  if (
    editing.value ||
    creatingPlace.value ||
    props.point ||
    preparingPhotos.value ||
    savingPhotos.value
  )
    return
  activeId.value = ''
}
defineExpose({ clearTargetSelection, moveTarget, reloadTargets, openTarget })

function removeTarget() {
  const target = activeTarget.value
  if (!target || !window.confirm('Delete this research target and all its field observations?'))
    return

  try {
    deleteResearchTarget(target.id)
    discardUnused(photoIds([target]))
    reloadTargets()
    activeId.value = ''
    storageError.value = ''
  } catch {
    storageError.value = 'Could not delete this target.'
  }
}

async function saveObservation(
  entry?: FieldObservation,
  photos = draftPhotos.value,
  removeId?: string,
) {
  const target = activeTarget.value
  const text = observation.value.trim()
  if (
    !target ||
    savingPhotos.value ||
    (!entry && (preparingPhotos.value || (!text && !photos.length)))
  )
    return
  if (removeId && !window.confirm('Remove this photo from the observation?')) return
  const ids = photos.map((p) => p.id)
  let committed = false
  savingPhotos.value = true
  try {
    await savePhotos(photos)
    const latest = listResearchTargets().find((t) => t.id === target.id)
    if (!latest) throw new Error()
    const now = new Date().toISOString()
    if (entry) {
      const current = latest.observations.find(
        (o) => o.recordedAt === entry.recordedAt && o.text === entry.text,
      )
      if (!current) throw new Error()
      const remaining = [...(current.photos ?? []), ...ids].filter((id) => id !== removeId)
      if (!remaining.length && !current.text) throw new Error()
      current.photos = remaining.length ? remaining : undefined
      if (removeId) current.removedPhotos = [...(current.removedPhotos ?? []), removeId]
      current.photosUpdatedAt = now
    } else {
      latest.observations.push({ text, recordedAt: now, photos: ids.length ? ids : undefined })
    }
    committed = persist(latest)
    if (committed && !entry && activeId.value === target.id) {
      observation.value = ''
      draftPhotos.value = []
    }
    if (committed && removeId) discardUnused([removeId])
  } catch {
    storageError.value = 'Could not save this observation. Check available storage and try again.'
  } finally {
    if (!committed) discardUnused(ids)
    savingPhotos.value = false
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

    if (
      persist({
        ...latest,
        observationDeletedAt: new Date().toISOString(),
        removedObservations: [...(latest.removedObservations ?? []), entry.recordedAt],
        observations: latest.observations.filter((_, index) => index !== entryIndex),
      })
    )
      discardUnused(entry.photos ?? [])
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
        <button
          v-if="view === 'targets' && notebook"
          class="revision-toggle"
          type="button"
          :aria-expanded="notebook.expanded"
          :disabled="files?.reviewing"
          :aria-label="
            notebook.revision
              ? 'Notebook details, revision ' + notebook.revision
              : 'Notebook details'
          "
          @click="notebook.toggle()"
        >
          <code v-if="!notebook.expanded">{{ notebook.revision || 'Details' }}</code>
          <i
            :class="notebook.expanded ? 'pi pi-chevron-up' : 'pi pi-chevron-down'"
            aria-hidden="true"
          />
        </button>
      </h3>
    </div>
    <div ref="viewContent" class="research-view-content">
      <section
        v-show="view === 'reference' || view === 'historical'"
        :id="view === 'reference' ? 'reference-settings' : 'historical-settings'"
        aria-labelledby="research-view-title"
      >
        <ul v-if="view === 'reference'" class="reference-list" aria-label="Reference layers">
          <LayerRow
            v-for="(layer, id) in researchLayers"
            :key="id"
            :label="layer.label"
            :selected="id === referenceLayer"
            @toggle="referenceLayer = referenceLayer === id ? undefined : id"
          />
        </ul>
        <MyMaps
          :active="open && view === 'historical'"
          v-show="view === 'historical'"
          :selected="myMap ?? sheet"
          :editions="editions"
          :looking="looking"
          :can-find="!!center"
          :status="lookupStatus"
          @find="lookUpMaps"
          @select="chooseLocal"
          @compare="emit('compare', $event)"
        />
        <template v-if="layerInfo">
          <label class="layer-detail layer-opacity">
            <span class="opacity-heading">
              Opacity
              <span>{{ Math.round(layerOpacity * 100) }}%</span>
            </span>
            <input v-model.number="layerOpacity" type="range" min="0" max="1" step="0.05" />
          </label>
          <div class="layer-detail layer-description">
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

      <!-- Keep the photo picker alive while a camera image is being decoded across tab changes. -->
      <section
        v-if="view === 'targets' || activeTarget"
        v-show="view === 'targets'"
        aria-labelledby="research-view-title"
      >
        <form v-if="creatingPlace" class="target-form" @submit.prevent="updatePlace(editingPlace)">
          <h4>{{ editingPlace ? 'Edit place' : 'Add a place' }}</h4>
          <label
            >Place name
            <input
              ref="placeNameInput"
              v-model="newPlace"
              required
              maxlength="100"
              placeholder="e.g. Button Bush Preserve"
            />
          </label>
          <fieldset class="swatches">
            <legend>Place color</legend>
            <div>
              <button
                v-for="(color, title) in placeColors"
                :key="color"
                type="button"
                :style="{ '--swatch': color }"
                :title="title"
                :aria-label="title"
                :aria-pressed="chosenColor === color"
                @click="chosenColor = color"
              >
                <PhCheck v-if="chosenColor === color" weight="bold" :size="18" />
              </button>
            </div>
          </fieldset>
          <div class="research-actions">
            <Button
              text
              icon="pi pi-check"
              type="submit"
              :label="editingPlace ? 'Save place' : 'Create place'"
              :disabled="!newPlace.trim()"
              size="small"
            />
            <Button type="button" text label="Cancel" size="small" @click="cancelPlace" />
          </div>
        </form>
        <form
          v-else-if="point || editing"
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
          <label
            >Place
            <select :value="place" aria-label="Place" @change="selectPlace">
              <option value="">Unassigned</option>
              <option v-for="p in namedPlaces" :key="p" :value="p">{{ p }}</option>
              <option>+ Add a place</option>
            </select>
          </label>
          <label>
            <span>What makes this spot worth checking? <small>Optional</small></span>
            <textarea
              v-model="notes"
              maxlength="1000"
              rows="6"
              placeholder="An old map shows a road crossing here. Look for stone abutments."
            />
          </label>
          <div class="tag-field">
            <label for="target-tag">Tags</label>
            <div class="tag-entry">
              <input
                id="target-tag"
                v-model="tagInput"
                list="known-tags"
                maxlength="60"
                placeholder="Add a tag"
                autocomplete="off"
                @keydown="tagKey"
              /><button
                type="button"
                aria-label="Add tag"
                :disabled="!tagInput.trim()"
                @click="addTag"
              >
                <i class="pi pi-plus" />
              </button>
            </div>
          </div>
          <datalist id="known-tags">
            <option v-for="tag in suggestions" :key="tag" :value="tag" />
          </datalist>
          <div v-if="tags.length" class="chips">
            <button
              v-for="(tag, i) in tags"
              :key="tag"
              type="button"
              :aria-label="'Remove tag ' + tag"
              @click="tags.splice(i, 1)"
            >
              {{ tag }} ×
            </button>
          </div>
          <div class="research-actions">
            <Button
              text
              icon="pi pi-check"
              type="submit"
              :label="point ? 'Save target' : 'Save changes'"
              size="small"
            />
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
              aria-label="Back to targets"
              title="Back to targets"
              icon="pi pi-arrow-left"
              type="button"
              size="small"
              text
              @click="backToTargets"
            />
            <div
              ref="navigation"
              v-if="targetIndex >= 0 && visible.length > 1"
              class="target-cycle"
              role="group"
              aria-label="Browse targets"
            >
              <Button
                icon="pi pi-chevron-left"
                text
                size="small"
                aria-label="Previous target"
                title="Previous target"
                :disabled="savingPhotos || preparingPhotos"
                @click="cycleTarget(-1)"
              />
              <span aria-live="polite">{{ targetIndex + 1 }} of {{ visible.length }}</span>
              <Button
                icon="pi pi-chevron-right"
                text
                size="small"
                aria-label="Next target"
                title="Next target"
                :disabled="savingPhotos || preparingPhotos"
                @click="cycleTarget(1)"
              />
            </div>
            <div class="research-actions target-actions">
              <Button
                aria-label="Edit"
                title="Edit"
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
            <h4 ref="targetHeading" aria-live="polite" tabindex="-1">{{ activeTarget.name }}</h4>
            <small
              v-if="activeTarget.place"
              class="place-caption"
              :style="{ '--place': colorFor(activeTarget.place) }"
              >{{ activeTarget.place }}</small
            >
            <div v-if="targetTags(activeTarget).length" class="chips">
              <span v-for="tag in targetTags(activeTarget)" :key="tag">{{ tag }}</span>
            </div>
            <dl class="target-fields">
              <div class="pin-location">
                <dt>Coordinates</dt>
                <dd class="target-coordinates">
                  {{ activeTarget.location[1].toFixed(5) }},
                  {{ activeTarget.location[0].toFixed(5) }}
                </dd>
                <dd class="move-pin">
                  <Button
                    size="small"
                    text
                    label="Move pin"
                    icon="pi pi-map-marker"
                    @click="emit('movePin', activeTarget.location)"
                  />
                </dd>
              </div>
              <div v-if="activeTarget.question">
                <dt>Research notes</dt>
                <dd class="target-notes">{{ activeTarget.question }}</dd>
              </div>
            </dl>
          </div>
          <div v-if="activeTarget.evidence" class="target-source">
            <h5>Historical source</h5>
            <div class="research-actions">
              <a :href="activeTarget.evidence.sourceUrl" target="_blank" rel="noopener noreferrer">
                {{ activeTarget.evidence.name }} · {{ activeTarget.evidence.year }}
              </a>
              <Button
                label="Show source map"
                text
                size="small"
                @click="emit('compare', activeTarget.evidence)"
              />
            </div>
          </div>
          <div class="target-journal">
            <h5>Field observations</h5>
            <PhotoCarousel v-if="linkedPhotos.length" :key="activeTarget.id">
              <button
                v-for="(shot, index) in linkedPhotos"
                :key="shot.id"
                class="linked-photo"
                :title="shot.note || undefined"
                :aria-label="shot.note || 'Open field photo ' + (index + 1)"
                @click="emit('journal', shot.id)"
              >
                <JournalImage :id="shot.id" /><span v-if="shot.note">{{ shot.note }}</span>
              </button>
            </PhotoCarousel>
            <ul v-if="activeTarget.observations.length" class="observation-list">
              <li
                v-for="(entry, index) in activeTarget.observations"
                :key="activeTarget.id + entry.recordedAt"
              >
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
                <p v-if="entry.text">{{ entry.text }}</p>
                <ObservationPhotos
                  :ids="entry.photos"
                  :disabled="savingPhotos"
                  :can-remove="!!entry.text || (entry.photos?.length ?? 0) > 1"
                  @add="saveObservation(entry, $event)"
                  @remove="saveObservation(entry, [], $event)"
                />
              </li>
            </ul>
            <p v-else-if="!linkedPhotos.length" class="observation-empty">
              No field observations yet.
            </p>
            <form
              ref="observationForm"
              class="observation-form"
              @submit.prevent="saveObservation()"
            >
              <label
                >What did you find?<textarea
                  v-model="observation"
                  :disabled="savingPhotos"
                  :required="!draftPhotos.length"
                  maxlength="3000"
                  rows="3"
                />
              </label>
              <ObservationPhotos
                :key="activeTarget.id"
                :draft="draftPhotos"
                can-remove
                :disabled="savingPhotos"
                @processing="preparingPhotos = $event"
                @add="addDraftPhotos"
                @remove="draftPhotos = draftPhotos.filter((photo) => photo.id !== $event)"
              />
              <Button
                text
                icon="pi pi-check"
                type="submit"
                label="Save observation"
                size="small"
                :disabled="
                  savingPhotos || preparingPhotos || (!observation.trim() && !draftPhotos.length)
                "
              />
            </form>
          </div>
        </div>
        <template v-else>
          <NotebookSummary ref="notebook" :version="notebookVersion" />
          <TargetFiles
            v-show="notebook?.expanded"
            class="notebook-files"
            ref="files"
            @imported="reloadTargets"
            @exported="notebookVersion++"
          />
          <template v-if="!notebook?.expanded">
            <ListHeading class="targets-heading" title="Research targets">
              <Button
                v-if="allTags.length"
                text
                rounded
                icon="pi pi-tags"
                label="Tags"
                :title="showTags ? 'Hide tags' : 'Filter by tag'"
                aria-label="Tags"
                :aria-pressed="showTags"
                :disabled="files?.busy || files?.reviewing"
                @click="showTags = !showTags"
              />
              <Button
                text
                rounded
                icon="pi pi-plus"
                label="Add"
                title="Add a location or place"
                aria-label="Add a location or place"
                aria-haspopup="menu"
                aria-controls="target-add-menu"
                :disabled="files?.busy || files?.reviewing"
                @click="addMenu?.toggle($event)"
              />
              <Menu ref="addMenu" id="target-add-menu" popup :model="targetActions" />
            </ListHeading>
            <div
              v-if="allTags.length && (showTags || filter)"
              class="chips tag-filters"
              aria-label="Filter by tag"
              role="group"
            >
              <button
                v-for="tag in showTags ? allTags : [filter]"
                :key="tag"
                type="button"
                :aria-pressed="filter.toLowerCase() === tag.toLowerCase()"
                @click="filter = filter.toLowerCase() === tag.toLowerCase() ? '' : tag"
              >
                {{ tag }} <span v-if="filter.toLowerCase() === tag.toLowerCase()">×</span>
              </button>
            </div>
            <div class="filter-summary">
              {{ visible.length }} of {{ targets.length }} on map
              <Button
                v-if="visible.length"
                label="Fit results"
                text
                size="small"
                @click="
                  emit(
                    'fit',
                    visible.map((t) => t.location),
                  )
                "
              />
              <Button
                label="Show all"
                text
                size="small"
                :disabled="!filter && !hidden.size"
                @click="showAll"
              />
            </div>
            <div v-if="groups.length" ref="targetList" class="place-groups">
              <div
                v-for="group in groups"
                :key="group.place"
                class="place-group"
                :data-place="group.place"
                :style="{ '--place': colorFor(group.place) }"
              >
                <PlaceRow
                  :label="group.place || 'Unassigned'"
                  :detail="group.items.length + (group.items.length === 1 ? ' target' : ' targets')"
                  :open="expandedPlaces.has(group.place)"
                  @toggle="togglePlace(group.place)"
                >
                  <template v-if="group.items.length">
                    <Button
                      text
                      size="small"
                      :icon="hidden.has(group.place) ? 'pi pi-eye' : 'pi pi-eye-slash'"
                      :label="hidden.has(group.place) ? 'Show' : 'Hide'"
                      @click="toggle(hidden, group.place)"
                    />
                    <Button
                      text
                      size="small"
                      icon="pi pi-expand"
                      label="Zoom"
                      @click="zoomGroup(group.place, group.items)"
                    />
                  </template>
                  <Button
                    v-else
                    text
                    size="small"
                    label="Mark a location"
                    @click="markLocation(group.place)"
                  />
                  <template v-if="group.place">
                    <Button
                      text
                      size="small"
                      icon="pi pi-pencil"
                      aria-label="Edit place"
                      title="Edit place"
                      @click="startPlace(group.place)"
                    />
                    <Button
                      text
                      size="small"
                      severity="danger"
                      icon="pi pi-trash"
                      aria-label="Remove place"
                      title="Remove place"
                      @click="updatePlace(group.place, true)"
                    />
                  </template>
                </PlaceRow>
                <p
                  v-if="expandedPlaces.has(group.place) && !group.items.length"
                  class="empty-targets"
                >
                  No targets in this place yet.
                </p>
                <ul v-else-if="expandedPlaces.has(group.place)" class="target-list">
                  <li v-for="target in group.items" :key="target.id">
                    <button type="button" :data-target-id="target.id" @click="openTarget(target)">
                      <span class="target-list-icon" aria-hidden="true">
                        <svg
                          width="13"
                          height="13"
                          viewBox="0 0 24 24"
                          stroke="currentColor"
                          fill="none"
                          stroke-width="2.2"
                          stroke-linecap="round"
                          stroke-linejoin="round"
                        >
                          <path :d="searchPath" />
                        </svg>
                      </span>
                      <span class="target-row-text">
                        <strong>
                          <span :title="target.name">{{ target.name }}</span>
                          <PhCheck
                            v-if="target.observations.length"
                            class="target-list-check"
                            :size="13"
                            weight="bold"
                            aria-label="Has observations"
                          />
                        </strong>
                        <small v-if="targetTags(target).length">{{
                          targetTags(target).join(' · ')
                        }}</small>
                        <small v-else-if="target.observations.length"
                          >{{ target.observations.length }}
                          {{
                            target.observations.length === 1 ? 'observation' : 'observations'
                          }}</small
                        >
                      </span>
                    </button>
                  </li>
                </ul>
              </div>
            </div>
            <p v-else class="empty-targets">
              {{ targets.length ? 'No matching targets.' : 'No saved targets.' }}
            </p>
          </template>
        </template>
        <p v-if="storageError" role="alert" class="storage-error">{{ storageError }}</p>
      </section>
    </div>

    <div id="notebook-actions" v-show="notebook?.expanded && !files?.reviewing"></div>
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

.research-view-content:has(.reference-list, .my-maps .actions, .targets-heading) {
  padding-top: 6px;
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

#notebook-actions {
  flex-shrink: 0;
  padding: 2px 16px;
  border-top: 1px solid var(--lark-line);
}
.notebook-files {
  margin-inline: -16px;
  padding: 0 16px 4px;
  border-bottom: 1px solid var(--lark-line);
}
.linked-photo {
  display: grid;
  align-content: start;
  gap: 5px;
  width: 104px;
  padding: 0;
  border: 0;
  background: none;
  text-align: left;
  cursor: pointer;
  font-size: 12px;
  color: var(--lark-muted);
}
.linked-photo span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.linked-photo img {
  width: 104px;
  height: 104px;
  object-fit: cover;
  border-radius: 8px;
}
.targets-heading {
  margin: 0 -16px -8px;
  padding: 0 14px 0 16px;
}
.tag-entry button {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 42px;
  padding: 0 6px;
  color: var(--research-accent);
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  background: none;
  border: none;
  border-radius: 8px;
  cursor: pointer;
}
.tag-field {
  display: grid;
  gap: 10px;
  min-width: 0;
}
.tag-entry {
  display: flex;
  gap: 6px;
}
.tag-entry input {
  min-width: 0;
  flex: 1;
}
.tag-entry button {
  width: 42px;
  background: var(--research-title-surface);
}
.tag-entry button:disabled {
  opacity: 0.5;
}
.swatches {
  margin: 0;
  border: 0;
  padding: 0;
  min-width: 0;
}
.swatches legend {
  font-size: 14px;
  font-weight: 600;
  padding: 0 0 6px;
}
.swatches div {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
}
.swatches button {
  display: grid;
  place-items: center;
  height: 42px;
  width: 12.5%;
  min-width: 32px;
  border: 0;
  color: white;
  cursor: pointer;
  background: radial-gradient(circle, var(--swatch) 14px, transparent 15px);
}
.swatches button[aria-pressed='true'] {
  background: radial-gradient(
    circle,
    var(--swatch) 14px,
    transparent 15px 16px,
    var(--swatch) 17px 18px,
    transparent 19px
  );
}
.place-caption {
  display: flex;
  align-items: center;
  gap: 6px;
}
.place-caption::before {
  content: '';
  background: var(--place);
  border-radius: 50%;
  width: 10px;
  height: 10px;
}
.chips,
.filter-summary {
  display: flex;
  align-items: center;
  gap: 6px;
}
.filter-summary {
  justify-content: space-between;
  font-size: 13px;
}
.chips {
  flex-wrap: wrap;
}
.chips > * {
  background: none;
  border: 0;
  color: inherit;
  cursor: pointer;
}
.chips > * {
  background: var(--research-title-surface);
  color: var(--research-accent);
  padding: 6px 9px;
  font-size: 13px;
  border-radius: 14px;
  overflow-wrap: anywhere;
}
.chips span {
  cursor: default;
}
.tag-filters button {
  min-height: 36px;
  padding-inline: 12px;
  border-radius: 20px;
}
.tag-filters button[aria-pressed='true'] {
  background: var(--lark-action);
  color: var(--lark-action-ink);
}
.place-group {
  background: color-mix(in srgb, var(--place) 8%, transparent);
  border-left: 4px solid var(--place);
  border-radius: 4px 0 0 4px;
}
.target-row-text strong > span {
  flex: 1;
  min-width: 0;
  font-size: 14px;
  overflow-wrap: anywhere;
}
.place-groups,
.target-list {
  grid-template-columns: minmax(0, 1fr);
}
.place-groups {
  display: grid;
  gap: 8px;
  min-width: 0;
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

.target-cycle {
  display: flex;
  align-items: center;
  font-size: 13px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  color: var(--lark-muted);
}
.target-toolbar :deep(.p-button) {
  width: 42px;
  min-height: 44px;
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

.pin-location {
  display: grid;
  grid-template-columns: 1fr auto;
  align-items: center;
}
.pin-location .move-pin {
  grid-column: 2;
  grid-row: 1/3;
  margin: 0;
}
.move-pin :deep(.p-button) {
  min-height: 42px;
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
  scroll-margin-bottom: 16px;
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

.revision-toggle {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: -4px -16px -4px auto;
  padding: 0 16px;
  min-height: 35px;
  background: transparent;
  border: 0;
  cursor: pointer;
  color: inherit;
  font:
    600 12px system-ui,
    sans-serif;
}
.revision-toggle i {
  font-size: 11px;
}
.revision-toggle:focus-visible {
  outline-offset: -3px;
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

@media (min-width: 768px) and (pointer: fine) {
  input:not([type='range']),
  textarea,
  select {
    font-size: 14px;
  }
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

.reference-list {
  margin: 0;
  padding: 0;
  list-style: none;
}
.layer-detail {
  display: grid;
  gap: 5px;
  font-size: 13px;
  line-height: 1.4;
  overflow-wrap: anywhere;
}
.layer-description,
.layer-opacity {
  margin-inline: -16px;
  border-top: 2px solid color-mix(in srgb, var(--research-accent) 22%, var(--lark-panel));
}
.layer-description {
  padding: 14px 16px 4px;
  gap: 8px;
}
.layer-opacity {
  order: 1;
  position: sticky;
  bottom: -16px;
  background: var(--lark-panel);
  padding: 12px 16px;
  z-index: 1;
  display: flex;
  align-items: center;
  gap: 12px;
}
.opacity-heading {
  display: contents;
}
.opacity-heading span {
  order: 1;
  color: var(--lark-muted);
  font-variant-numeric: tabular-nums;
  min-width: 4ch;
  text-align: right;
}
.layer-opacity input[type='range'] {
  min-width: 0;
  flex: 1;
  min-height: 28px;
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
  grid-template-columns: auto minmax(0, 1fr);
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 44px;
  padding: 7px 10px 7px 15px;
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
  place-items: center;
  width: 14px;
  color: var(--place);
}
.target-list-check {
  color: var(--lark-action);
  vertical-align: middle;
}
.target-row-text strong {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  font-weight: 300;
}
.target-row-text strong > span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.target-row-text .target-list-check {
  flex-shrink: 0;
}
.target-row-text {
  display: grid;
  min-width: 0;
  gap: 6px;
  overflow-wrap: anywhere;
  font-size: 14px;
}

.target-row-text small {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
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
