<script setup lang="ts">
import { PhNavigationArrow, PhCompass } from '@phosphor-icons/vue'
import type { Shot } from '@/services/journal'
defineProps<{ photo: Shot }>()
</script>
<template>
  <span
    v-if="photo.direction != null"
    class="bearing"
    :title="photo.magnetic ? 'Magnetic north' : 'True north'"
  >
    <PhNavigationArrow
      weight="fill"
      :size="14"
      :style="{ transform: 'rotate(' + (photo.direction + 45) + 'deg)' }"
    />
    {{ Math.round(photo.direction) % 360 }}°{{ photo.magnetic ? 'M' : 'T' }}
  </span>
  <span v-else class="bearing missing"><PhCompass :size="14" />No direction</span>
</template>
<style scoped>
.bearing {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
  color: var(--lark-action);
}
.missing {
  color: light-dark(#586977, #adbfcb);
  font-weight: 500;
}
</style>
