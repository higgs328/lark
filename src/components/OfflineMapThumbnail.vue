<script setup lang="ts">
import { ref, watch } from 'vue'
import { getCenter } from 'ol/extent'
import type { BasemapId } from '@/config/basemaps'
import { readOfflineTile, type OfflineArea } from '@/services/offlineMapStorage'
import { offlineTileAt } from '@/services/offlineTiles'

const props = defineProps<{ area: OfflineArea; basemapId?: BasemapId }>()
const imageUrl = ref<string>()

watch(
  [() => props.area, () => props.basemapId],
  async ([area, basemapId], _, onCleanup) => {
    let cancelled = false
    let objectUrl: string | undefined
    imageUrl.value = undefined
    onCleanup(() => {
      cancelled = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    })

    const id = basemapId ?? (area.basemapIds.includes('topo') ? 'topo' : area.basemapIds[0])
    if (!id || !area.basemapIds.includes(id)) return

    try {
      const tile = offlineTileAt(id, getCenter(area.extent), area.maxZoom)
      const image = await readOfflineTile(tile.key)
      if (!cancelled && image) {
        objectUrl = URL.createObjectURL(image)
        imageUrl.value = objectUrl
      }
    } catch {
      // Keep the plain card when browser storage cannot provide a thumbnail.
    }
  },
  { immediate: true },
)
</script>

<template>
  <img v-if="imageUrl" :src="imageUrl" alt="" draggable="false" />
</template>
