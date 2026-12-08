<script setup lang="ts">
import { ref } from 'vue'
import Button from 'primevue/button'
import { basemaps, type BasemapId } from '@/config/basemaps'

defineProps<{
  modelValue: BasemapId
  provider: string
}>()

const emit = defineEmits<{
  'update:modelValue': [value: BasemapId]
  offlineMaps: []
}>()

const expanded = ref(false)
const selector = ref<HTMLDivElement | null>(null)

function closeSelector() {
  if (!expanded.value) return

  expanded.value = false
  selector.value?.querySelector('button')?.focus()
}

function openOfflineMaps() {
  closeSelector()
  emit('offlineMaps')
}

function selectBasemap(id: BasemapId) {
  emit('update:modelValue', id)
  closeSelector()
}
</script>

<template>
  <div ref="selector" class="basemap-toggle" @keydown.esc="closeSelector">
    <Button
      severity="secondary"
      icon="pi pi-map"
      label="Basemap"
      :aria-controls="expanded ? 'basemap-options' : undefined"
      :aria-expanded="expanded"
      @click="expanded = !expanded"
    />

    <div
      v-if="expanded"
      id="basemap-options"
      class="basemap-panel"
      role="group"
      aria-label="Basemaps"
    >
      <div class="basemap-options">
        <button
          v-for="(basemap, id) in basemaps"
          :key="id"
          type="button"
          class="basemap-option"
          :aria-pressed="modelValue === id"
          @click="selectBasemap(id)"
        >
          <img :src="basemap.online.thumbnail" alt="" draggable="false" />
          <span>{{ basemap.label }}</span>
        </button>
      </div>
      <div class="basemap-provider">{{ provider }}</div>
      <Button
        label="Offline Maps"
        icon="pi pi-download"
        severity="secondary"
        size="small"
        text
        @click="openOfflineMaps"
      />
    </div>
  </div>
</template>

<style scoped>
.basemap-toggle {
  position: absolute;
  bottom: 24px;
  right: 12px;
  z-index: 5;
}

.basemap-panel {
  position: absolute;
  right: 0;
  bottom: calc(100% + 8px);
  padding: 8px;
  background: var(--p-button-secondary-background);
  color: var(--p-button-secondary-color);
  border: 1px solid var(--p-button-secondary-border-color);
  border-radius: 6px;
  box-shadow: 0 2px 4px rgb(0 0 0 / 20%);
}

.basemap-options {
  display: flex;
  gap: 6px;
}

.basemap-option {
  width: 86px;
  padding: 4px;
  background: transparent;
  color: inherit;
  border: 2px solid transparent;
  border-radius: 4px;
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}

.basemap-option[aria-pressed='true'] {
  border-color: var(--p-primary-color);
}

.basemap-option:focus-visible {
  outline: 2px solid var(--lark-brass);
  outline-offset: 2px;
}

.basemap-option img {
  display: block;
  width: 100%;
  aspect-ratio: 1;
  object-fit: cover;
  border-radius: 3px;
  margin-bottom: 4px;
}

.basemap-provider {
  margin-top: 6px;
  font-size: 11px;
}
</style>
