<script setup lang="ts">
import { ref, watch } from 'vue'
import { getCenter, getHeight, getWidth } from 'ol/extent'
import { createXYZ } from 'ol/tilegrid'
import { readOfflineTile, type OfflineArea } from '@/services/offlineMapStorage'
import { offlineTile } from '@/services/offlineTiles'

const props = defineProps<{ area: OfflineArea }>()
const canvas = ref<HTMLCanvasElement>()
const grid = createXYZ()
const width = 320
const height = 240
const padding = 14

watch(
  [canvas, () => props.area],
  async ([target, area], _, onCleanup) => {
    const context = target?.getContext('2d')
    if (!context) return

    let cancelled = false
    onCleanup(() => {
      cancelled = true
    })
    context.clearRect(0, 0, width, height)

    const extent = area.extent
    const extentWidth = getWidth(extent)
    const extentHeight = getHeight(extent)
    if (!(extentWidth > 0 && extentHeight > 0)) return

    const center = getCenter(extent)
    const scale = Math.min(
      (width - padding * 2) / extentWidth,
      (height - padding * 2) / extentHeight,
    )
    const screenX = (x: number) => (x - center[0]!) * scale + width / 2
    const screenY = (y: number) => (center[1]! - y) * scale + height / 2

    function drawBoundary() {
      if (cancelled || !context) return
      const left = screenX(extent[0]!)
      const top = screenY(extent[3]!)
      const w = extentWidth * scale
      const h = extentHeight * scale
      context.lineWidth = 6
      context.strokeStyle = 'rgb(0 0 0 / 72%)'
      context.strokeRect(left, top, w, h)
      context.lineWidth = 2
      context.strokeStyle = '#fff'
      context.strokeRect(left, top, w, h)
    }

    drawBoundary()
    const basemapId = area.basemapIds.includes('satellite') ? 'satellite' : area.basemapIds[0]
    if (!basemapId) return

    const zoom = area.minZoom
    const range = grid.getTileRangeForExtentAndZ(extent, zoom)
    const worldWidth = 2 ** zoom
    for (let y = Math.max(0, range.minY); y <= Math.min(worldWidth - 1, range.maxY); y++) {
      for (let x = range.minX; x <= range.maxX; x++) {
        if (cancelled) return
        const wrappedX = ((x % worldWidth) + worldWidth) % worldWidth
        try {
          const blob = await readOfflineTile(offlineTile(basemapId, zoom, wrappedX, y).key)
          if (!blob || cancelled) continue
          const image = await createImageBitmap(blob)
          if (!cancelled) {
            const tileExtent = grid.getTileCoordExtent([zoom, x, y])
            context.drawImage(
              image,
              screenX(tileExtent[0]!),
              screenY(tileExtent[3]!),
              getWidth(tileExtent) * scale,
              getHeight(tileExtent) * scale,
            )
            drawBoundary()
          }
          image.close()
        } catch {
          // The coverage outline remains available if a saved tile cannot be read.
        }
      }
    }
  },
  { immediate: true },
)
</script>

<template>
  <canvas
    ref="canvas"
    :width="width"
    :height="height"
    role="img"
    aria-label="Saved map coverage"
    class="extent-preview"
  ></canvas>
</template>

<style scoped>
.extent-preview {
  display: block;
  width: 100%;
  height: auto;
  aspect-ratio: 4 / 3;
  border-radius: 6px;
  background: var(--lark-page);
}
</style>
