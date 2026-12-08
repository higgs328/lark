<script setup lang="ts">
import { ref } from 'vue'
import Button from 'primevue/button'
import { basemaps, type BasemapId } from '@/config/basemaps'

defineProps<{
  modelValue: BasemapId
  provider: string
  status: string
  offlineOnly: boolean
  usingOffline: boolean
}>()

const emit = defineEmits<{
  'update:modelValue': [value: BasemapId]
  offlineMaps: []
  'update:offlineOnly': [value: boolean]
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
    <span class="basemap-source" role="status">{{ status }}</span>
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
          <img v-if="!usingOffline" :src="basemap.online.thumbnail" alt="" draggable="false" />
          <i v-else :class="id === 'satellite' ? 'pi pi-image' : 'pi pi-map'" aria-hidden="true" />
          <span>{{ basemap.label }}</span>
        </button>
      </div>
      <div v-if="!usingOffline" class="basemap-provider">{{ provider }}</div>
      <label class="offline-preference">
        <input
          type="checkbox"
          :checked="offlineOnly"
          @change="emit('update:offlineOnly', ($event.target as HTMLInputElement).checked)"
        />
        Use offline maps
      </label>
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

.basemap-source {
  position: absolute;
  right: 0;
  bottom: calc(100% + 4px);
  padding: 2px 5px;
  background: var(--p-button-secondary-background);
  color: var(--p-button-secondary-color);
  border-radius: 4px;
  font-size: 11px;
  white-space: nowrap;
}

.basemap-panel {
  position: absolute;
  right: 0;
  bottom: calc(100% + 26px);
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

.offline-preference {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-top: 8px;
  font-size: 12px;
}

.basemap-option i {
  display: block;
  margin: 4px 0;
}

.basemap-provider {
  margin-top: 6px;
  font-size: 11px;
}
</style>
