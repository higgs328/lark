<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { PhMoon, PhSun, PhMapTrifold, PhCompass, PhGraph } from '@phosphor-icons/vue'
import Button from 'primevue/button'
import type { MyMap } from '@/services/myMaps'
import MapCanvas from '@/components/MapCanvas.vue'
import MapPanel from '@/components/MapPanel.vue'
import PlaceSearch from '@/components/PlaceSearch.vue'
import type { PlaceResult } from '@/services/placeSearch'
import ResearchPanel from '@/components/ResearchPanel.vue'
import { researchLayers, type ResearchLayerId } from '@/config/researchLayers'
import type { HistoricalSheet, ResearchLocation, ResearchTarget } from '@/services/research'

const baseUrl = import.meta.env.BASE_URL

const sidebarOpen = ref(false)
const journalHost = ref<HTMLElement>()
const stripHost = ref<HTMLElement>()
const destinations = [
  { name: 'Research', icon: PhMapTrifold },
  { name: 'Explore', icon: PhCompass },
  { name: 'Connect', icon: PhGraph },
] as const
type Workspace = (typeof destinations)[number]['name']
const workspace = ref<Workspace>('Research')
const journalOpen = computed(() => workspace.value === 'Connect' && sidebarOpen.value)
function navigate(name: Workspace) {
  if (!mapCanvas.value?.leaveEditor()) return
  if (movingPin.value) finishMove(false)
  placingTarget.value = false
  searchOpen.value = false
  workspace.value = name
  sidebarOpen.value = name !== 'Explore'
  if (name === 'Explore') mapCanvas.value?.openExplore()
  if (name === 'Connect') researchDrawer.value?.restore()
}

const researchDrawer = ref<InstanceType<typeof MapPanel>>()
const researchSidebarHeight = ref(0)
const mapCanvas = ref<InstanceType<typeof MapCanvas>>()
const researchCenter = ref<ResearchLocation>()
const researchPoint = ref<ResearchLocation>()
const researchTargets = ref<ResearchTarget[]>([])
const activeTargetId = ref('')
const searchOpen = ref(false)
const myMap = ref<MyMap>()
const historicalSheet = ref<HistoricalSheet>()
const historicalOpacity = ref(0.9)
const referenceLayer = ref<ResearchLayerId>()
const referenceOpacity = ref(0.9)
const placingTarget = ref(false)
const researchPanel = ref<InstanceType<typeof ResearchPanel>>()
const movingPin = ref<ResearchLocation>()
const moveError = ref('')

async function startMove(location: ResearchLocation) {
  sidebarOpen.value = false
  movingPin.value = location
  moveError.value = ''
  await nextTick()
  mapCanvas.value?.focusResearchLocation(location, 0, true)
}

function finishMove(save: boolean) {
  if (!movingPin.value) return
  let location = movingPin.value
  if (save) {
    const error = researchPanel.value?.moveTarget(location)
    if (error) {
      moveError.value = error
      return
    }
  } else {
    location =
      researchTargets.value.find((t) => t.id === activeTargetId.value)?.location ?? location
  }
  movingPin.value = undefined
  sidebarOpen.value = true
  void focusSavedTarget(location, false)
}

const researchView = ref<'reference' | 'historical' | 'targets'>('reference')
watch(
  [researchPoint, sidebarOpen, researchSidebarHeight, researchView],
  ([point, open, height, view]) => {
    if (point && open && height && view === 'targets' && matchMedia('(max-width: 767px)').matches)
      mapCanvas.value?.keepDraftVisible(point, height)
  },
  { flush: 'post' },
)

const overlayKind = ref<'reference' | 'historical'>('reference')
watch(researchView, (view) => {
  if (view === 'historical' || view === 'reference') overlayKind.value = view
})

const activeHistoricalSheet = computed(() =>
  overlayKind.value === 'historical' ? historicalSheet.value : undefined,
)
const activeReferenceLayer = computed(() =>
  overlayKind.value === 'reference' ? referenceLayer.value : undefined,
)
const activeMyMap = computed(() => (overlayKind.value === 'historical' ? myMap.value : undefined))
function selectMyMap(item?: MyMap) {
  myMap.value = item
  if (!item) return
  historicalSheet.value = undefined
  if (matchMedia('(max-width: 767px)').matches) sidebarOpen.value = false
  nextTick(() => mapCanvas.value?.fitMyMap(item))
}
const mapTitle = computed(() => {
  if (activeMyMap.value) return activeMyMap.value.name + ' · ' + activeMyMap.value.year
  if (mapCanvas.value?.showingHistoricalMap && activeHistoricalSheet.value)
    return activeHistoricalSheet.value.name + ' · ' + activeHistoricalSheet.value.year
  if (mapCanvas.value?.showingReference && activeReferenceLayer.value)
    return researchLayers[activeReferenceLayer.value].label
  return ''
})

function selectHistoricalSheet(sheet?: HistoricalSheet) {
  myMap.value = undefined
  historicalSheet.value = sheet
  if (sheet && researchView.value === 'targets') overlayKind.value = 'historical'
}

async function focusSavedTarget(location: ResearchLocation, zoomIn = true) {
  await nextTick()
  const panelHeight = matchMedia('(max-width: 767px)').matches
    ? (researchDrawer.value?.panel?.offsetHeight ?? 0)
    : 0
  mapCanvas.value?.focusResearchLocation(location, panelHeight, zoomIn)
}

async function fitTargets(locations: ResearchLocation[]) {
  if (matchMedia('(max-width: 767px)').matches) sidebarOpen.value = false
  await nextTick()
  mapCanvas.value?.fitTargets(locations)
}

function showJournal() {
  workspace.value = 'Connect'
  sidebarOpen.value = true
}
function openJournal(id?: string) {
  mapCanvas.value?.openJournal(id)
}
function openLinkedTarget(target: ResearchTarget) {
  researchPoint.value = undefined
  workspace.value = 'Research'
  researchView.value = 'targets'
  sidebarOpen.value = true
  researchPanel.value?.openTarget(target, false)
}
function openMapTarget(id: string) {
  if (!mapCanvas.value?.leaveEditor()) return
  const target = researchTargets.value.find((item) => item.id === id)
  if (!target) return
  researchPoint.value = undefined
  activeTargetId.value = id
  workspace.value = 'Research'
  researchView.value = 'targets'
  sidebarOpen.value = true
  void focusSavedTarget(target.location, false)
}

function locatePlace(place: PlaceResult) {
  if (!mapCanvas.value?.leaveEditor()) return
  movingPin.value = undefined
  sidebarOpen.value = false
  placingTarget.value = false
  mapCanvas.value?.focusPlace(place)
}

function startPlacement() {
  researchPoint.value = undefined
  sidebarOpen.value = false
  placingTarget.value = true
}

function placeTarget(location: ResearchLocation) {
  workspace.value = 'Research'
  researchView.value = 'targets'
  if (movingPin.value) {
    movingPin.value = location
    moveError.value = ''
    return
  }
  researchPoint.value = location
  placingTarget.value = false
  sidebarOpen.value = true
}

function dismissPanel() {
  if (movingPin.value) return finishMove(false)
  if (!mapCanvas.value?.leaveEditor()) return
  sidebarOpen.value = false
  placingTarget.value = false
}
const systemAppearance = window.matchMedia('(prefers-color-scheme: dark)')
const systemDark = ref(systemAppearance.matches)
const appearanceKey = 'lark-appearance'
const appearance = ref<'light' | 'dark'>()

try {
  const saved = window.localStorage.getItem(appearanceKey)
  if (saved === 'light' || saved === 'dark') appearance.value = saved
} catch {
  // The appearance control still works when browser storage is unavailable.
}

const isDark = computed(() => (appearance.value ? appearance.value === 'dark' : systemDark.value))
const appearanceLabel = computed(() =>
  isDark.value ? 'Switch to light mode' : 'Switch to dark mode',
)

watch(
  isDark,
  (dark) => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    const color = getComputedStyle(document.documentElement)
      .getPropertyValue('--lark-header')
      .trim()
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color)
  },
  { immediate: true },
)

function syncSystemAppearance(event: MediaQueryListEvent) {
  systemDark.value = event.matches
}

onMounted(() => systemAppearance.addEventListener('change', syncSystemAppearance))
onUnmounted(() => systemAppearance.removeEventListener('change', syncSystemAppearance))

function toggleAppearance() {
  appearance.value = isDark.value ? 'light' : 'dark'
  try {
    window.localStorage.setItem(appearanceKey, appearance.value)
  } catch {
    // Keep the in-memory choice for this session.
  }
}

function toggleSidebar() {
  if (movingPin.value) return finishMove(false)
  if (workspace.value !== 'Research') navigate('Research')
  else sidebarOpen.value = !sidebarOpen.value
}
</script>

<template>
  <div class="app-shell">
    <header class="app-header" :data-research-view="mapTitle ? overlayKind : undefined">
      <img :src="`${baseUrl}branding/logo.png`" alt="" class="app-logo" />

      <span v-if="mapTitle" class="overlay-title" :title="mapTitle">{{ mapTitle }}</span>
      <span v-else class="app-title">Lark</span>
      <PlaceSearch v-model:open="searchOpen" :center="researchCenter" @select="locatePlace" />
      <Button
        class="appearance-toggle"
        severity="secondary"
        text
        :aria-label="appearanceLabel"
        :title="appearanceLabel"
        @click="toggleAppearance"
      >
        <PhSun v-if="isDark" :size="20" aria-hidden="true" />
        <PhMoon v-else :size="20" aria-hidden="true" />
      </Button>
    </header>

    <nav class="workspaces" aria-label="Lark workspaces">
      <button
        v-for="item in destinations"
        :key="item.name"
        :aria-pressed="workspace === item.name"
        @click="navigate(item.name)"
      >
        <component :is="item.icon" :size="20" />{{ item.name }}
        <span
          v-if="item.name === 'Explore' && mapCanvas?.outingState"
          class="outing-status"
          :class="{ paused: mapCanvas.outingState === 'Paused' }"
          :title="mapCanvas.outingState"
          role="status"
          :aria-label="mapCanvas.outingState"
        ></span>
      </button>
    </nav>
    <main class="app-content" @keydown.esc="dismissPanel">
      <div
        v-if="sidebarOpen && !journalOpen && !(researchView === 'targets' && activeTargetId)"
        class="sidebar-backdrop"
        @click="sidebarOpen = false"
      ></div>

      <section
        id="map-surface"
        class="app-map"
        :class="{ 'research-open': sidebarOpen }"
        :style="{ '--research-sidebar-height': researchSidebarHeight + 'px' }"
      >
        <MapCanvas
          ref="mapCanvas"
          :selected-target="
            workspace === 'Research' && researchView === 'targets' ? activeTargetId : undefined
          "
          :my-map="activeMyMap"
          :historical-sheet="activeHistoricalSheet"
          :historical-opacity="historicalOpacity"
          :reference-layer="activeReferenceLayer"
          :reference-opacity="referenceOpacity"
          :research-targets="researchTargets"
          :research-point="researchPoint"
          :placing-target="placingTarget || !!movingPin"
          :moving-pin="movingPin"
          :move-error="moveError"
          @save-move="finishMove(true)"
          @research-center="researchCenter = $event"
          @place-target="placeTarget"
          @open-target="openMapTarget"
          @clear-selection="researchPanel?.clearTargetSelection()"
          @linked-target="openLinkedTarget"
          @refresh-targets="researchPanel?.reloadTargets()"
          @cancel-placement="movingPin ? finishMove(false) : (placingTarget = false)"
          :layers-open="sidebarOpen"
          :journal-host="journalHost"
          :strip-host="stripHost"
          @restore-journal="researchDrawer?.restore()"
          :journal-open="journalOpen"
          @show-journal="showJournal"
          @close-journal="sidebarOpen = false"
          @toggle-layers="toggleSidebar"
        />
        <div ref="stripHost" class="filmstrip-host"></div>
      </section>

      <MapPanel
        id="map-layers"
        ref="researchDrawer"
        class="app-sidebar"
        :class="{ 'notebook-open': !journalOpen && researchView === 'targets' }"
        :open="sidebarOpen"
        :title="journalOpen ? 'Field Journal' : 'Research'"
        :journal="journalOpen"
        heading-id="research-panel-title"
        @resize="researchSidebarHeight = $event"
        @close="dismissPanel"
      >
        <section
          id="journal-panel"
          ref="journalHost"
          v-show="journalOpen"
          aria-label="Field Journal"
        ></section>
        <ResearchPanel
          v-show="!journalOpen"
          ref="researchPanel"
          :open="sidebarOpen && !journalOpen"
          :center="researchCenter"
          :point="researchPoint"
          :my-map="myMap"
          @local-map="selectMyMap"
          :sheet="historicalSheet"
          :opacity="historicalOpacity"
          v-model:reference-layer="referenceLayer"
          v-model:reference-opacity="referenceOpacity"
          :terrain-provider="mapCanvas?.terrainProvider"
          :reference-status="mapCanvas?.referenceStatus"
          v-model:view="researchView"
          v-model:active-id="activeTargetId"
          @compare="selectHistoricalSheet"
          @opacity="historicalOpacity = $event"
          @place="startPlacement"
          @move-pin="startMove"
          @discard-point="researchPoint = undefined"
          @jump="focusSavedTarget"
          @fit="fitTargets"
          @journal="openJournal"
          @target-created="mapCanvas?.linkTarget($event)"
          @targets="researchTargets = $event"
        />
      </MapPanel>
    </main>
  </div>
</template>

<style scoped>
.app-shell {
  --map-header-height: 56px;
  --map-control-inset: 12px;
  --map-control-width: 48px;
  --map-chrome-slide: 240ms;
  --app-safe-top: env(safe-area-inset-top, 0px);
  --app-safe-right: env(safe-area-inset-right, 0px);
  --app-safe-bottom: env(safe-area-inset-bottom, 0px);
  --app-safe-left: env(safe-area-inset-left, 0px);
  display: flex;
  flex-direction: column;
  height: 100%;
  position: relative;
  padding: var(--app-safe-top) var(--app-safe-right) 0 var(--app-safe-left);
  overflow: hidden;
  background: var(--lark-header);
}

.app-header {
  position: relative;
  z-index: 30;
  display: flex;
  align-items: center;
  gap: 12px;
  height: var(--map-header-height);
  flex-shrink: 0;
  padding: 0 var(--map-control-inset) 0 16px;
  background: var(--lark-header);
  color: var(--lark-header-ink);
  border-bottom: 1px solid var(--overlay-accent, var(--lark-header-accent));
}

.app-logo {
  width: 34px;
  height: 34px;
  object-fit: contain;
  border-radius: 6px;
}

.app-title {
  font-family: Georgia, 'Times New Roman', serif;
  font-size: 26px;
  font-weight: 700;
  letter-spacing: -0.025em;
  line-height: 1;
}

.app-header[data-research-view='reference'] {
  --overlay-accent: #8bd4cd;
}

.app-header[data-research-view='historical'] {
  --overlay-accent: var(--lark-header-accent);
}

.overlay-title {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font:
    700 19px / 1.2 Georgia,
    'Times New Roman',
    serif;
  color: var(--overlay-accent, var(--lark-header-ink));
}

.app-logo,
.app-header .appearance-toggle {
  flex-shrink: 0;
}

.app-header .appearance-toggle {
  margin-left: 0;
  width: var(--map-control-width);
  height: 44px;
  padding: 0;
  color: var(--lark-header-accent);
}

.app-header .appearance-toggle:hover {
  background: rgb(255 255 255 / 10%);
  color: var(--lark-header-ink);
}

.app-header .appearance-toggle:focus-visible {
  outline: 2px solid var(--lark-header-accent);
  outline-offset: -2px;
}

.app-content {
  display: flex;
  flex: 1;
  min-height: 0;
  position: relative;
}

.app-sidebar {
  width: clamp(340px, 32vw, 560px);
  flex-shrink: 0;
  border-left: 1px solid var(--lark-line);
}

@media (min-width: 768px) {
  .app-sidebar.notebook-open {
    width: clamp(390px, 36vw, 610px);
  }
}
.app-sidebar :deep(.panel-content) {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  padding: 0;
}

.workspaces {
  position: absolute;
  z-index: 31;
  display: flex;
  top: var(--app-safe-top);
  left: 50%;
  transform: translateX(-50%);
  height: var(--map-header-height);
}
.outing-status {
  position: absolute;
  top: 12px;
  right: 6px;
  width: 8px;
  height: 8px;
  background: #ff946c;
  box-shadow: 0 0 0 3px #ff946c30;
  border-radius: 50%;
}
.outing-status.paused {
  background: #efca7e;
  box-shadow: none;
}
.workspaces button {
  position: relative;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  color: var(--lark-header-ink);
  background: transparent;
  border: 0;
  border-bottom: 3px solid transparent;
  font: 600 14px system-ui;
  padding: 3px 18px 0;
}
.workspaces button:hover {
  background: #ffffff12;
}
.workspaces [aria-pressed='true'] {
  border-color: #edc67d;
  color: #ffda90;
}
.overlay-title {
  max-width: calc(50% - 270px);
}
#journal-panel {
  flex: 1;
  min-height: 0;
  overflow: auto;
  overscroll-behavior: contain;
  scroll-padding: 48px 0 66px;
}
.filmstrip-host:empty {
  display: none;
}
.app-map {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
  min-height: 0;
  position: relative;
}

.sidebar-backdrop {
  display: none;
}

/* Mobile layout */
@media (max-width: 767px) {
  .app-shell {
    --app-safe-bottom: 0px;
    --map-header-offset: var(--map-header-height);
    position: relative;
  }

  .workspaces {
    position: static;
    transform: none;
    order: 3;
    flex: none;
    height: auto;
    padding-bottom: env(safe-area-inset-bottom, 0px);
  }
  .outing-status {
    right: calc(50% - 23px);
    top: 8px;
  }
  .workspaces button {
    flex: 1;
    flex-direction: column;
    font-size: 12px;
    gap: 3px;
    height: 56px;
    padding: 4px 0;
  }
  .overlay-title {
    max-width: none;
  }
  .filmstrip-host {
    display: none;
  }
  .app-header {
    position: absolute;
    inset: var(--app-safe-top) var(--app-safe-right) auto var(--app-safe-left);
    z-index: 30;
  }

  .app-map.research-open {
    --map-loading-bottom: calc(var(--research-sidebar-height) + 8px);
  }

  .app-sidebar {
    --map-panel-enter-duration: 420ms;
    --map-panel-peek: 64px;
    width: auto;
    border: 0;
    z-index: 20;
  }

  .sidebar-backdrop {
    display: block;
    position: absolute;
    inset: 0;
    background: rgb(0 0 0 / 30%);
    z-index: 10;
  }
}

@media (prefers-reduced-motion: reduce) {
  .app-shell {
    --map-chrome-slide: 0ms;
  }

  .app-sidebar {
    --map-panel-enter-duration: 0ms;
  }
}
</style>
