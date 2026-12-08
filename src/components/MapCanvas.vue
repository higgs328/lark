<script setup lang="ts">
import { computed, defineAsyncComponent, ref, watch, onMounted, onBeforeUnmount } from 'vue'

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
import { Style, Fill, Stroke, Circle } from 'ol/style'
import { defaults as defaultControls } from 'ol/control/defaults'

import type { OfflineAreaSelection } from '@/services/offlineTiles'
import MapControls from '@/components/MapControls.vue'
import BasemapToggle from '@/components/BasemapToggle.vue'

import {
  defaultBasemap,
  resolveBasemapSource,
  type BasemapId,
} from '@/config/basemaps'

import 'ol/ol.css'

const OfflineMaps = defineAsyncComponent(() => import('@/components/OfflineMaps.vue'))

// Map state
const mapTarget = ref<HTMLDivElement | null>(null)
const selectedBasemap = ref<BasemapId>(defaultBasemap)
const locating = ref(false)
const locationError = ref('')
const offlineSelection = ref<OfflineAreaSelection>()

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

const activeBasemap = computed(() => resolveBasemapSource(selectedBasemap.value, 'online'))

function createBasemapSource(source: (typeof activeBasemap)['value']) {
  return new XYZ({
    url: source.url,
    attributions: source.attribution,
    minZoom: source.minZoom,
    maxZoom: source.maxZoom,
  })
}

const basemapLayer = new TileLayer({
  source: createBasemapSource(activeBasemap.value),
  zIndex: 0,
})

watch(activeBasemap, (source) => {
  basemapLayer.setSource(createBasemapSource(source))
})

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

  const view = new View({
    center: fromLonLat([-73.94, 41.35]),
    zoom: 13,
  })

  map = new Map({
    target: mapTarget.value,
    layers: [
      basemapLayer,
      locationLayer,
    ],
    controls: defaultControls({
      zoom: false,
      attribution: true,
      rotate: false,
    }),
    view,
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

    accuracyFeature.setGeometry(
      geolocation.getAccuracyGeometry() ?? undefined,
    )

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
    <MapControls
      :locating="locating"
      @zoom-in="zoomIn"
      @zoom-out="zoomOut"
      @locate="locate"
    />

    <!-- Basemap toggle -->
    <BasemapToggle
      v-model="selectedBasemap"
      :provider="activeBasemap.label"
      @offline-maps="openOfflineMaps"
    />
    <OfflineMaps
      v-if="offlineSelection"
      :selection="offlineSelection"
      @close="offlineSelection = undefined"
    />

    <!-- GPS error message -->
    <div
      v-if="locationError"
      class="location-error"
      role="alert"
    >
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