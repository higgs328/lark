<script setup lang="ts">
import { ref, watch } from 'vue'
import { readPhotos } from '@/services/observationPhotos'
const props = defineProps<{ id: string }>()
const url = ref('')
const failed = ref(false)
watch(
  () => props.id,
  async (id, _, cleanup) => {
    let active = true
    url.value = ''
    failed.value = false
    cleanup(() => {
      active = false
      if (url.value) URL.revokeObjectURL(url.value)
    })
    try {
      const photos = await readPhotos([id])
      if (active) url.value = URL.createObjectURL(photos[0]!.blob)
    } catch {
      if (active) failed.value = true
    }
  },
  { immediate: true },
)
</script>
<template>
  <img v-if="url" :src="url" alt="Field photo" loading="lazy" /><small v-else-if="failed"
    >Photo unavailable</small
  >
</template>
