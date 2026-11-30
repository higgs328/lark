<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from 'vue'

import Map from 'ol/Map'
import View from 'ol/View'
import TileLayer from 'ol/layer/Tile'
import OSM from 'ol/source/OSM'
import { fromLonLat } from 'ol/proj'

import 'ol/ol.css'

const mapTarget = ref<HTMLDivElement | null>(null)

let map: Map | undefined

onMounted(() => {
  if (!mapTarget.value) return

  map = new Map({
    target: mapTarget.value,
    layers: [
      new TileLayer({
        source: new OSM(),
      }),
    ],
    view: new View({
      center: fromLonLat([-73.94, 41.35]),
      zoom: 13,
    }),
  })
})

onBeforeUnmount(() => {
  map?.dispose()
})
</script>

<template>
  <div ref="mapTarget" class="map-canvas"></div>
</template>

<style scoped>
.map-canvas {
  width: 100%;
  height: 100%;
}
</style>