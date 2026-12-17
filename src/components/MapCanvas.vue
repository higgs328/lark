<script setup lang="ts">
import { computed, ref, watch, onMounted, onBeforeUnmount } from 'vue'

import Button from 'primevue/button'
import MapIcon from '@/components/MapIcon.vue'
import Map from 'ol/Map'
import View from 'ol/View'
import TileLayer from 'ol/layer/Tile'
import VectorLayer from 'ol/layer/Vector'
import VectorSource from 'ol/source/Vector'
import XYZ from 'ol/source/XYZ'
import Geolocation from 'ol/Geolocation'
import Feature from 'ol/Feature'
import Point from 'ol/geom/Point'
import { fromLonLat } from 'ol/proj'
import { getCenter } from 'ol/extent'
import type { Coordinate } from 'ol/coordinate'
import { Style, Fill, Stroke, Circle } from 'ol/style'
import { defaults as defaultControls } from 'ol/control/defaults'
import { defaults as defaultInteractions } from 'ol/interaction/defaults'

import {
  createOfflineArea,
  deleteOfflineArea,
  downloadOfflineArea,
  listOfflineAreas,
  refreshOfflineArea,
  type OfflineArea,
} from '@/services/offlineMapStorage'
import { createLocalBasemap, findOfflineArea } from '@/services/localBasemap'
import MapControls from '@/components/MapControls.vue'
import BasemapToggle from '@/components/BasemapToggle.vue'

import { defaultBasemap, resolveBasemapSource, type BasemapId } from '@/config/basemaps'

import 'ol/ol.css'

const props = defineProps<{ layersOpen: boolean }>()
const emit = defineEmits<{
  toggleLayers: []
  controlsIdleChange: [idle: boolean]
}>()

// Map state
const mapTarget = ref<HTMLDivElement | null>(null)
const selectedBasemap = ref<BasemapId>(defaultBasemap)
const locating = ref(false)
const mapRotation = ref(0)
const basemapsOpen = ref(false)
const controlsVisible = ref(true)
let hideControlsTimer: ReturnType<typeof setTimeout> | undefined

function revealControls() {
  controlsVisible.value = true
  clearTimeout(hideControlsTimer)
  hideControlsTimer = setTimeout(() => {
    controlsVisible.value = false
  }, 4000)
}

function onBasemapTrayChange(expanded: boolean) {
  basemapsOpen.value = expanded
  revealControls()
}

const locationError = ref('')
const controlsIdle = computed(
  () => !controlsVisible.value && !basemapsOpen.value && !props.layersOpen && !locating.value,
)
watch(controlsIdle, (idle) => emit('controlsIdleChange', idle))
watch([() => props.layersOpen, locating], revealControls)
const offlineAreas = ref<OfflineArea[]>([])
const mapCenter = ref<Coordinate>()
const connected = ref(navigator.onLine)
const selectedAreaId = ref<string>()
const viewingOfflineArea = computed(() => Boolean(selectedAreaId.value))
const useOffline = computed(() => !connected.value || viewingOfflineArea.value)
const offlineArea = computed(() => offlineAreas.value[0])
const offlineOperation = ref<'download' | 'refresh' | 'delete'>()
const progress = ref<{ done: number; total: number }>()
const downloadError = ref('')
let downloadController: AbortController | undefined
const maxDownloadZoom = Math.min(
  resolveBasemapSource('topo', 'offline').maxZoom,
  resolveBasemapSource('satellite', 'offline').maxZoom,
)
function downloadZoom(zoom: number) {
  return Math.min(maxDownloadZoom, Math.max(0, Math.floor(zoom)))
}
const localArea = computed(() => {
  const center = mapCenter.value
  if (!useOffline.value || !center) return undefined

  const candidates = selectedAreaId.value
    ? offlineAreas.value.filter((area) => area.id === selectedAreaId.value)
    : offlineAreas.value
  return findOfflineArea(candidates, selectedBasemap.value, center)
})

async function refreshOfflineAreas() {
  try {
    offlineAreas.value = (await listOfflineAreas()).sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt),
    )
  } catch {
    offlineAreas.value = []
  }
}

let map: Map | undefined
let geolocation: Geolocation | undefined

const basemapLayer = new TileLayer({ zIndex: 0 })
let sourceVersion = 0
let reconnectTimer: ReturnType<typeof setInterval> | undefined
let connectivityProbe: AbortController | undefined

function setOfflineMode(enabled: boolean) {
  const area = offlineArea.value
  selectedAreaId.value = enabled && area?.completedAt ? area.id : undefined
}

function openOfflineArea(area: OfflineArea) {
  const view = map?.getView()
  if (!view) return

  const center = getCenter(area.extent)
  mapCenter.value = center
  view.setCenter(center)
  view.setZoom(area.maxZoom)
}

async function runOfflineOperation(
  operation: 'download' | 'refresh' | 'delete',
  work: (signal: AbortSignal) => Promise<void>,
) {
  if (offlineOperation.value) return

  offlineOperation.value = operation
  downloadError.value = ''
  const controller = new AbortController()
  downloadController = controller

  async function run() {
    await refreshOfflineAreas()
    controller.signal.throwIfAborted()
    await work(controller.signal)
  }

  try {
    if (navigator.locks) {
      await navigator.locks.request('lark-offline-map', { ifAvailable: true }, async (lock) => {
        if (!lock) throw new Error('An offline map operation is already running in another tab.')
        await run()
      })
    } else {
      await run()
    }
  } catch (error) {
    if (!controller.signal.aborted) {
      downloadError.value = error instanceof Error ? error.message : 'Offline map operation failed.'
    }
  } finally {
    await refreshOfflineAreas()
    progress.value = undefined
    offlineOperation.value = undefined
    downloadController = undefined
  }
}

function startDownload() {
  const size = map?.getSize()
  const view = map?.getView()
  if (!size || !view || offlineOperation.value) return

  const extent = view.calculateExtent(size)
  const zoom = downloadZoom(view.getZoom() ?? 0)
  void navigator.storage?.persist?.().catch(() => undefined)

  void runOfflineOperation('download', async (signal) => {
    if (offlineArea.value?.completedAt) return

    const area =
      offlineArea.value ??
      (await createOfflineArea('Offline map', {
        extent,
        basemapIds: ['topo', 'satellite'],
        minZoom: zoom,
        maxZoom: zoom,
      }))
    progress.value = { done: area.savedTiles, total: area.tileCount }
    await downloadOfflineArea(area, signal, ({ savedTiles, tileCount }) => {
      progress.value = { done: savedTiles, total: tileCount }
    })
  })
}

function refreshSavedArea(id: string) {
  void runOfflineOperation('refresh', async (signal) => {
    const area = offlineArea.value
    if (area?.id !== id || !area.completedAt) return

    await refreshOfflineArea(area, signal, (done, total) => {
      progress.value = { done, total }
    })
  })
}

function removeOfflineArea(id: string) {
  void runOfflineOperation('delete', async () => {
    await deleteOfflineArea(id)
    if (selectedAreaId.value === id) selectedAreaId.value = undefined
  })
}

function cancelDownload() {
  downloadController?.abort()
}

function updateBasemap() {
  const version = ++sourceVersion

  if (useOffline.value) {
    const area = localArea.value
    const source = area ? createLocalBasemap(selectedBasemap.value, area) : null
    if (area && source) {
      basemapLayer.setMaxResolution(source.getTileGrid()!.getResolution(area.minZoom) * 4)
    }
    basemapLayer.setSource(source)
    return
  }

  const config = resolveBasemapSource(selectedBasemap.value, 'online')
  const source = new XYZ({
    url: config.url,
    attributions: config.attribution,
    minZoom: config.minZoom,
    maxZoom: config.maxZoom,
  })
  let failures = 0
  source.on('tileloadend', () => {
    failures = 0
  })
  source.on('tileloaderror', () => {
    if (version === sourceVersion && ++failures >= 3) connected.value = false
  })
  basemapLayer.setMaxResolution(Infinity)
  basemapLayer.setSource(source)
}

watch([selectedBasemap, useOffline, localArea], updateBasemap, { immediate: true })

function updateConnectivity() {
  connected.value = navigator.onLine
}

async function checkConnection() {
  if (connected.value || !navigator.onLine || connectivityProbe) return

  const controller = new AbortController()
  connectivityProbe = controller
  try {
    const response = await fetch(resolveBasemapSource(selectedBasemap.value, 'online').thumbnail, {
      cache: 'no-store',
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5_000)]),
    })
    if (response.ok && !controller.signal.aborted) {
      connected.value = navigator.onLine
    }
  } catch {
    // Stay on offline maps until the online service answers.
  } finally {
    connectivityProbe = undefined
  }
}

// GPS position marker
const positionFeature = new Feature()

positionFeature.setStyle(
  new Style({
    image: new Circle({
      radius: 7,
      fill: new Fill({
        color: '#4285F4',
      }),
      stroke: new Stroke({
        color: '#FFFFFF',
        width: 2,
      }),
    }),
  }),
)

// GPS accuracy circle
const accuracyFeature = new Feature()

accuracyFeature.setStyle(
  new Style({
    fill: new Fill({
      color: 'rgba(66, 133, 244, 0.15)',
    }),
    stroke: new Stroke({
      color: 'rgba(66, 133, 244, 0.5)',
      width: 1,
    }),
  }),
)

// GPS location layer
const locationLayer = new VectorLayer({
  source: new VectorSource({
    features: [accuracyFeature, positionFeature],
  }),
  zIndex: 1000,
})

// Zoom controls
function changeZoom(delta: number) {
  if (!map) return

  const view = map.getView()
  const zoom = view.getZoom()

  if (zoom === undefined) return

  view.cancelAnimations()

  view.animate({
    zoom: view.getConstrainedZoom(zoom + delta),
    duration: 250,
  })
}

function resetNorth() {
  map?.getView().animate({ rotation: 0, duration: 200 })
}

function zoomIn() {
  changeZoom(1)
}

function zoomOut() {
  changeZoom(-1)
}

// Request current location
function locate() {
  if (!geolocation || locating.value) return

  locationError.value = ''
  locating.value = true
  geolocation.setTracking(true)
}

// Initialize map
onMounted(() => {
  if (!mapTarget.value) return

  void refreshOfflineAreas()
  window.addEventListener('online', updateConnectivity)
  window.addEventListener('offline', updateConnectivity)
  reconnectTimer = setInterval(() => {
    void checkConnection()
  }, 15_000)

  const view = new View({
    center: fromLonLat([-73.94, 41.35]),
    zoom: 13,
  })

  map = new Map({
    target: mapTarget.value,
    layers: [basemapLayer, locationLayer],
    controls: defaultControls({
      zoom: false,
      attribution: true,
      rotate: false,
    }),
    // Touch drags can start before the focusable map receives focus.
    interactions: defaultInteractions({ onFocusOnly: false }),
    view,
  })

  function updateViewport() {
    mapCenter.value = view.getCenter()
  }
  updateViewport()
  revealControls()
  map.on('moveend', updateViewport)
  view.on('change:rotation', () => {
    mapRotation.value = view.getRotation()
  })

  // Initialize geolocation
  geolocation = new Geolocation({
    projection: view.getProjection(),
    trackingOptions: {
      enableHighAccuracy: true,
      timeout: 15000,
      maximumAge: 0,
    },
  })

  // Handle successful location lookup
  geolocation.on('change', () => {
    if (!geolocation || !locating.value) return

    const position = geolocation.getPosition()

    if (!position) return

    positionFeature.setGeometry(new Point(position))

    accuracyFeature.setGeometry(geolocation.getAccuracyGeometry() ?? undefined)

    view.animate({
      center: position,
      zoom: Math.max(view.getZoom() ?? 17, 17),
      duration: 750,
    })

    locating.value = false
    geolocation.setTracking(false)
  })

  // Handle location errors
  geolocation.on('error', (error) => {
    locationError.value = error.message
    locating.value = false
    geolocation?.setTracking(false)
  })
})

// Cleanup
onBeforeUnmount(() => {
  sourceVersion++
  clearTimeout(hideControlsTimer)
  window.removeEventListener('online', updateConnectivity)
  window.removeEventListener('offline', updateConnectivity)
  clearInterval(reconnectTimer)
  connectivityProbe?.abort()
  cancelDownload()
  geolocation?.setTracking(false)
  geolocation?.dispose()
  map?.dispose()
})
</script>

<template>
  <div class="map-container" @focusin="revealControls" @keydown="revealControls">
    <div
      ref="mapTarget"
      class="map-canvas"
      tabindex="0"
      aria-label="Map"
      @click="revealControls"
    ></div>

    <div
      class="map-tool-overlay"
      :class="{ 'controls-idle': controlsIdle }"
      @pointerdown="revealControls"
    >
      <MapControls
        :locating="locating"
        :rotation="mapRotation"
        @zoom-in="zoomIn"
        @zoom-out="zoomOut"
        @locate="locate"
        @reset-north="resetNorth"
      />

      <BasemapToggle
        v-model="selectedBasemap"
        :using-offline="useOffline"
        :offline-area="offlineArea"
        :offline-enabled="viewingOfflineArea"
        :offline-operation="offlineOperation"
        :progress="progress"
        :download-error="downloadError"
        @update:offline-enabled="setOfflineMode"
        @download="startDownload"
        @refresh-offline-area="refreshSavedArea"
        @delete-offline-area="removeOfflineArea"
        @cancel-download="cancelDownload"
        @open-offline-area="openOfflineArea"
        @expanded-change="onBasemapTrayChange"
      />
      <Button
        class="layers-trigger map-circle-button"
        severity="secondary"
        aria-label="Layers"
        title="Layers"
        aria-controls="map-layers"
        :aria-expanded="layersOpen"
        @click="emit('toggleLayers')"
      >
        <MapIcon name="layers" />
      </Button>
    </div>

    <div v-if="viewingOfflineArea && !localArea" class="offline-coverage" role="status">
      Outside downloaded area
    </div>

    <!-- GPS error message -->
    <div v-if="locationError" class="location-error" role="alert">
      {{ locationError }}
    </div>
  </div>
</template>

<style scoped>
.map-container {
  position: relative;
  width: 100%;
  height: 100%;
}

.map-canvas {
  background: var(--lark-page);
  width: 100%;
  height: 100%;
}

.map-canvas :deep(.ol-viewport) {
  touch-action: none;
}

.map-tool-overlay {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.map-tool-overlay :deep(.map-circle-button) {
  width: var(--map-control-width);
  height: var(--map-control-width);
  padding: 0;
  border-radius: 50%;
  border: 1px solid var(--lark-line);
  background: var(--map-control-surface);
  color: var(--map-control-ink);
  box-shadow: var(--map-control-shadow);
}

.map-tool-overlay :deep(.map-circle-button .pi) {
  font-size: 21px;
}

@media (hover: hover) {
  .map-tool-overlay :deep(.map-circle-button:hover) {
    background: var(--map-control-hover);
  }
}

.map-tool-overlay :deep(button:focus-visible) {
  outline: 2px solid var(--map-control-ink);
  outline-offset: 2px;
}

.layers-trigger {
  position: absolute;
  right: var(--map-control-inset);
  bottom: max(12px, env(safe-area-inset-bottom));
  z-index: 5;
  pointer-events: auto;
}

@media (max-width: 767px) {
  .map-tool-overlay :deep(.basemap-trigger),
  .map-tool-overlay :deep(.map-controls),
  .layers-trigger {
    transition:
      transform var(--map-chrome-slide) ease,
      visibility 0s;
  }

  .map-tool-overlay.controls-idle:not(:has(:focus-visible)) :deep(.basemap-trigger),
  .map-tool-overlay.controls-idle:not(:has(:focus-visible)) :deep(.map-controls),
  .map-tool-overlay.controls-idle:not(:has(:focus-visible)) .layers-trigger {
    visibility: hidden;
    pointer-events: none;
    transition-delay: 0s, var(--map-chrome-slide);
  }

  .map-tool-overlay.controls-idle:not(:has(:focus-visible)) :deep(.basemap-trigger) {
    transform: translateX(calc(-100% - 24px));
  }

  .map-tool-overlay.controls-idle:not(:has(:focus-visible)) :deep(.map-controls),
  .map-tool-overlay.controls-idle:not(:has(:focus-visible)) .layers-trigger {
    transform: translateX(calc(100% + 24px));
  }
}

.offline-coverage {
  position: absolute;
  left: 12px;
  bottom: max(52px, calc(env(safe-area-inset-bottom) + 40px));
  z-index: 4;
  padding: 5px 8px;
  border-radius: 6px;
  background: var(--map-control-surface);
  color: var(--map-control-ink);
  font-size: 12px;
  pointer-events: none;
}

.location-error {
  position: absolute;
  top: calc(200px + var(--map-header-offset, 0px));
  right: 12px;
  max-width: 250px;
  padding: 12px;
  border-radius: 6px;
  background: var(--lark-panel);
  color: var(--lark-error);
  z-index: 5;
}

:deep(.ol-attribution) {
  left: 12px;
  right: auto;
  bottom: max(12px, env(safe-area-inset-bottom));
  text-align: left;
  max-width: calc(100% - 108px);
}

:deep(.ol-attribution:not(.ol-collapsed)) {
  background: var(--lark-panel);
}

:deep(.ol-attribution ul),
:deep(.ol-attribution a) {
  color: var(--map-control-ink);
  text-shadow: none;
}

:deep(.ol-attribution button) {
  background: var(--p-button-secondary-background);
  color: var(--p-button-secondary-color);
  border: 1px solid var(--p-button-secondary-border-color);
  border-radius: 6px;
  width: 32px;
  height: 32px;
  margin: 0;
  cursor: pointer;
}

:deep(.ol-attribution button:hover) {
  background: var(--p-button-secondary-hover-background);
}

:deep(.ol-attribution.ol-collapsed) {
  background: transparent;
}
</style>
