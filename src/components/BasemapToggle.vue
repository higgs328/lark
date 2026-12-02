<script setup lang="ts">
import { computed } from 'vue'
import { basemaps, type BasemapId } from '@/config/basemaps'

const props = defineProps<{
  modelValue: BasemapId
}>()

const emit = defineEmits<{
  'update:modelValue': [value: BasemapId]
}>()

const nextBasemap = computed(() =>
  basemaps.find((basemap) => basemap.id !== props.modelValue)!
)

function toggleBasemap() {
  emit('update:modelValue', nextBasemap.value.id)
}
</script>

<template>
  <button
    type="button"
    class="basemap-toggle"
    :aria-label="`Switch to ${nextBasemap.label}`"
    :title="`Switch to ${nextBasemap.label}`"
    @click="toggleBasemap"
  >
    <img
      :src="nextBasemap.thumbnail"
      alt=""
      draggable="false"
    />
    <span>{{ nextBasemap.label }}</span>
  </button>
</template>

<style scoped>
.basemap-toggle {
  position: absolute;
  bottom: calc(12px + env(safe-area-inset-bottom, 0px));
  right: calc(12px + env(safe-area-inset-right, 0px));
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 72px;
  padding: 4px;
  gap: 3px;
  background: var(--p-button-secondary-background);
  color: var(--p-button-secondary-color);
  border: 1px solid var(--p-button-secondary-border-color);
  border-radius: 6px;
  box-shadow: 0 2px 4px rgb(0 0 0 / 20%);
  cursor: pointer;
  overflow: hidden;
  z-index: 5;
}

.basemap-toggle img {
  display: block;
  width: 100%;
  aspect-ratio: 1;
  object-fit: cover;
  border-radius: 3px;
}

.basemap-toggle span {
  font-size: 11px;
  font-weight: 500;
  line-height: 16px;
}

.basemap-toggle:hover {
  background: #e5e2d8;
}

.basemap-toggle:focus-visible {
  outline: 2px solid var(--lark-brass);
  outline-offset: 2px;
}
</style>