<script setup lang="ts">
import { computed, defineAsyncComponent, ref, watch, onMounted, onBeforeUnmount } from 'vue'

import DataTile from 'ol/DataTile'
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

import { listOfflineAreas, type OfflineArea } from '@/services/offlineMapStorage'
import { createLocalBasemap, findOfflineArea } from '@/services/localBasemap'
import type { OfflineAreaSelection } from '@/services/offlineTiles'
import MapControls from '@/components/MapControls.vue'
import BasemapToggle from '@/components/BasemapToggle.vue'

import { defaultBasemap, resolveBasemapSource, type BasemapId } from '@/config/basemaps'

import 'ol/ol.css'

const OfflineMaps = defineAsyncComponent(() => import('@/components/OfflineMaps.vue'))

// Map state
const mapTarget = ref<HTMLDivElement | null>(null)
const selectedBasemap = ref<BasemapId>(defaultBasemap)
const locating = ref(false)
const locationError = ref('')
const offlineSelection = ref<OfflineAreaSelection>()
const offlineAreas = ref<OfflineArea[]>([])
const storageStatus = ref('loading')
const mapCenter = ref<Coordinate>()
const mapZoom = ref<number>()
const connected = ref(navigator.onLine)
const offlineOnly = ref(false)
const preferenceKey = 'lark-use-offline-maps'
try {
  offlineOnly.value = localStorage.getItem(preferenceKey) === 'true'
} catch {
  // The preference still works for the current page.
}

const useOffline = computed(() => offlineOnly.value || !connected.value)
const localArea = computed(() => {
  const center = mapCenter.value
  return useOffline.value && center
    ? findOfflineArea(offlineAreas.value, selectedBasemap.value, center)
    : undefined
})

function setOfflinePreference(enabled: boolean) {
  offlineOnly.value = enabled
  if (enabled) connectivityProbe?.abort()
  else connected.value = navigator.onLine
  try {
    localStorage.setItem(preferenceKey, String(enabled))
  } catch {
    // The in-memory preference is already set.
  }
}

async function refreshOfflineAreas() {
  try {
    offlineAreas.value = await listOfflineAreas()
    storageStatus.value = 'ready'
  } catch {
    storageStatus.value = 'unavailable'
  }
}

function closeOfflineMaps() {
  offlineSelection.value = undefined
  void refreshOfflineAreas()
}

function zoomToOfflineArea(area: OfflineArea) {
  const view = map?.getView()
  if (view) {
    view.setCenter(getCenter(area.extent))
    view.setZoom(area.maxZoom)
  }
  closeOfflineMaps()
}

let map: Map | undefined
let geolocation: Geolocation | undefined

function openOfflineMaps() {
  const size = map?.getSize()
  if (!map || !size) return

  const view = map.getView()
  const maxNativeZoom = Math.min(
    resolveBasemapSource('satellite', 'offline').maxZoom,
    resolveBasemapSource('topo', 'offline').maxZoom,
  )
  const nativeZoom = Math.min(maxNativeZoom, Math.max(0, Math.floor(view.getZoom() ?? 0)))
  offlineSelection.value = {
    extent: view.calculateExtent(size),
    basemapIds: ['satellite', 'topo'],
    minZoom: nativeZoom,
    maxZoom: nativeZoom,
  }
}

const activeBasemap = computed(() =>
  resolveBasemapSource(selectedBasemap.value, useOffline.value ? 'offline' : 'online'),
)
const hasRenderedTile = ref(false)
const missingTiles = ref(false)
const storageError = ref(false)
const basemapStatus = computed(() => {
  if (!useOffline.value) return 'Esri · Web tiles'
  if (storageStatus.value === 'loading') return 'Checking offline maps'
  if (storageStatus.value === 'unavailable' || storageError.value)
    return 'Offline storage unavailable'
  if (!localArea.value) return 'No offline coverage'
  if ((mapZoom.value ?? 0) <= localArea.value.minZoom - 2) return 'Zoom in to offline area'
  if (!hasRenderedTile.value && missingTiles.value) return 'No offline coverage'
  return hasRenderedTile.value
    ? 'Downloaded · ' + activeBasemap.value.label
    : 'Loading offline tiles'
})

const basemapLayer = new TileLayer({ zIndex: 0 })
let sourceVersion = 0
let reconnectTimer: ReturnType<typeof setInterval> | undefined
let connectivityProbe: AbortController | undefined

function updateBasemap() {
  const version = ++sourceVersion
  hasRenderedTile.value = false
  missingTiles.value = false
  storageError.value = false

  if (useOffline.value) {
    const area = localArea.value
    const source = area ? createLocalBasemap(selectedBasemap.value, area) : null
    source?.on('tileloadend', (event) => {
      if (version !== sourceVersion || !(event.tile instanceof DataTile)) return
      if (event.tile.getData() instanceof ImageBitmap) hasRenderedTile.value = true
      else missingTiles.value = true
    })
    source?.on('tileloaderror', () => {
      if (version === sourceVersion) storageError.value = true
    })
    if (area && source) {
      basemapLayer.setMaxResolution(source.getTileGrid()!.getResolution(area.minZoom) * 4)
    }
    basemapLayer.setSource(source)
    return
  }

  const config = activeBasemap.value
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
  if (connected.value || !navigator.onLine || offlineOnly.value || connectivityProbe) return

  const controller = new AbortController()
  connectivityProbe = controller
  try {
    const response = await fetch(resolveBasemapSource(selectedBasemap.value, 'online').thumbnail, {
      cache: 'no-store',
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5_000)]),
    })
    if (response.ok && !controller.signal.aborted && !offlineOnly.value) {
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
    view,
  })

  function updateViewport() {
    mapCenter.value = view.getCenter()
    mapZoom.value = view.getZoom()
  }
  updateViewport()
  map.on('moveend', updateViewport)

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
  window.removeEventListener('online', updateConnectivity)
  window.removeEventListener('offline', updateConnectivity)
  clearInterval(reconnectTimer)
  connectivityProbe?.abort()
  geolocation?.setTracking(false)
  geolocation?.dispose()
  map?.dispose()
})
</script>

<template>
  <div class="map-container">
    <!-- OpenLayers map -->
    <div ref="mapTarget" class="map-canvas"></div>

    <!-- Navigation controls -->
    <MapControls :locating="locating" @zoom-in="zoomIn" @zoom-out="zoomOut" @locate="locate" />

    <!-- Basemap toggle -->
    <BasemapToggle
      v-model="selectedBasemap"
      :provider="activeBasemap.label"
      :status="basemapStatus"
      :offline-only="offlineOnly"
      :using-offline="useOffline"
      @update:offline-only="setOfflinePreference"
      @offline-maps="openOfflineMaps"
    />
    <OfflineMaps
      v-if="offlineSelection"
      :selection="offlineSelection"
      @close="closeOfflineMaps"
      @zoom-to="zoomToOfflineArea"
    />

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
  width: 100%;
  height: 100%;
}

.location-error {
  position: absolute;
  top: 156px;
  right: 12px;
  max-width: 250px;
  padding: 12px;
  border-radius: 6px;
  background: var(--lark-parchment);
  color: #b91c1c;
  z-index: 5;
}

:deep(.ol-attribution) {
  left: 12px;
  right: auto;
  bottom: 24px;
  text-align: left;
  max-width: calc(100% - 108px);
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
