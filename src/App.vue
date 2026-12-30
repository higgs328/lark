<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { PhMoon, PhSun } from '@phosphor-icons/vue'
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
  if (view !== 'targets') overlayKind.value = view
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

function openMapTarget(id: string) {
  const target = researchTargets.value.find((item) => item.id === id)
  if (!target) return
  researchPoint.value = undefined
  activeTargetId.value = id
  researchView.value = 'targets'
  sidebarOpen.value = true
  void focusSavedTarget(target.location, false)
}

function locatePlace(place: PlaceResult) {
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
  sidebarOpen.value = false
  placingTarget.value = false
}
const mapControlsIdle = ref(false)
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
  sidebarOpen.value = !sidebarOpen.value
}
</script>

<template>
  <div class="app-shell" :class="{ 'map-controls-idle': mapControlsIdle && !searchOpen }">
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

    <main class="app-content" @keydown.esc="dismissPanel">
      <div v-if="sidebarOpen" class="sidebar-backdrop" @click="sidebarOpen = false"></div>

      <section
        id="map-surface"
        class="app-map"
        :class="{ 'research-open': sidebarOpen }"
        :style="{ '--research-sidebar-height': researchSidebarHeight + 'px' }"
      >
        <MapCanvas
          ref="mapCanvas"
          :selected-target="researchView === 'targets' ? activeTargetId : undefined"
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
          @cancel-placement="movingPin ? finishMove(false) : (placingTarget = false)"
          :layers-open="sidebarOpen"
          @toggle-layers="toggleSidebar"
          @controls-idle-change="mapControlsIdle = $event"
        />
      </section>

      <MapPanel
        id="map-layers"
        ref="researchDrawer"
        class="app-sidebar"
        :open="sidebarOpen"
        title="Research"
        heading-id="research-panel-title"
        @resize="researchSidebarHeight = $event"
        @close="sidebarOpen = false"
      >
        <ResearchPanel
          ref="researchPanel"
          :open="sidebarOpen"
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

.app-sidebar :deep(.panel-content) {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  padding: 0;
}

.app-map {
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
    --map-header-offset: var(--map-header-height);
    position: relative;
  }

  .app-header {
    position: absolute;
    inset: var(--app-safe-top) var(--app-safe-right) auto var(--app-safe-left);
    z-index: 30;
    transition:
      transform var(--map-chrome-slide) ease,
      visibility 0s;
  }

  .app-shell.map-controls-idle:not(:has(:focus-visible)) .app-header {
    transform: translateY(calc(-100% - var(--app-safe-top)));
    visibility: hidden;
    transition-delay: 0s, var(--map-chrome-slide);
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
