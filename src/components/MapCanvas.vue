<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from 'vue'
import Button from 'primevue/button'

import Map from 'ol/Map'
import View from 'ol/View'
import TileLayer from 'ol/layer/Tile'
import VectorLayer from 'ol/layer/Vector'
import VectorSource from 'ol/source/Vector'
import OSM from 'ol/source/OSM'
import Geolocation from 'ol/Geolocation'
import Feature from 'ol/Feature'
import Point from 'ol/geom/Point'
import { fromLonLat } from 'ol/proj'
import { Style, Fill, Stroke, Circle } from 'ol/style'

import 'ol/ol.css'

const mapTarget = ref<HTMLDivElement | null>(null)
const locating = ref(false)
const locationError = ref('')

let map: Map | undefined
let geolocation: Geolocation | undefined

const positionFeature = new Feature()

positionFeature.setStyle(
  new Style({
    image: new Circle({
      radius: 7,
      fill: new Fill({ color: '#4285F4' }),
      stroke: new Stroke({
        color: '#FFFFFF',
        width: 2,
      }),
    }),
  }),
)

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

function locate() {
  if (!geolocation || locating.value) return

  locationError.value = ''
  locating.value = true
  geolocation.setTracking(true)
}

onMounted(() => {
  if (!mapTarget.value) return

  const view = new View({
    center: fromLonLat([-73.94, 41.35]),
    zoom: 13,
  })

  map = new Map({
    target: mapTarget.value,
    layers: [
      new TileLayer({
        source: new OSM(),
      }),
      new VectorLayer({
        source: new VectorSource({
          features: [accuracyFeature, positionFeature],
        }),
        zIndex: 1000,
      }),
    ],
    view,
  })

  geolocation = new Geolocation({
    projection: view.getProjection(),
    trackingOptions: {
      enableHighAccuracy: true,
      timeout: 15000,
      maximumAge: 0,
    },
  })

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

  geolocation.on('error', (error) => {
    locationError.value = error.message
    locating.value = false
    geolocation?.setTracking(false)
  })
})

onBeforeUnmount(() => {
  geolocation?.setTracking(false)
  geolocation?.dispose()
  map?.dispose()
})
</script>

<template>
  <div class="map-container">
    <div ref="mapTarget" class="map-canvas"></div>

    <Button
      icon="pi pi-map-marker"
      class="location-button"
      severity="secondary"
      raised
      :loading="locating"
      aria-label="Go to my location"
      title="Go to my location"
      @click="locate"
    />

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

.location-button {
  position: absolute;
  top: 12px;
  right: 12px;
  width: 44px;
  height: 44px;
  z-index: 5;
}

.location-error {
  position: absolute;
  top: 64px;
  right: 12px;
  max-width: 250px;
  padding: 12px;
  border-radius: 6px;
  background: var(--lark-parchment);
  color: #b91c1c;
  z-index: 5;
}
</style>