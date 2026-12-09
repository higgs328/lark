<script setup lang="ts">
import { PhMapTrifold, PhMinus, PhNavigationArrow, PhPlus, PhStack } from '@phosphor-icons/vue'

defineProps<{
  name: 'basemaps' | 'layers' | 'locate' | 'zoom-in' | 'zoom-out'
}>()

const phosphor = {
  basemaps: PhMapTrifold,
  layers: PhStack,
  locate: PhNavigationArrow,
  'zoom-in': PhPlus,
  'zoom-out': PhMinus,
}
</script>

<template>
  <component
    :is="phosphor[name]"
    :size="name === 'locate' ? 18 : 20"
    :weight="name === 'locate' ? 'fill' : 'regular'"
    aria-hidden="true"
  />
</template>
