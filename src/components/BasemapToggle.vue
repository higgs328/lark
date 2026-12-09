<script setup lang="ts">
import { ref, watch } from 'vue'
import Button from 'primevue/button'
import MapIcon from '@/components/MapIcon.vue'
import { basemaps, type BasemapId } from '@/config/basemaps'

defineProps<{
  modelValue: BasemapId
  provider: string
  offlineOnly: boolean
  usingOffline: boolean
}>()

const emit = defineEmits<{
  'update:modelValue': [value: BasemapId]
  offlineMaps: []
  'update:offlineOnly': [value: boolean]
  'expanded-change': [value: boolean]
}>()

const expanded = ref(false)
const selector = ref<HTMLDivElement | null>(null)
watch(expanded, (value) => emit('expanded-change', value))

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
      aria-label="Basemaps"
      title="Basemaps"
      class="basemap-trigger map-circle-button"
      :aria-controls="expanded ? 'basemap-options' : undefined"
      :aria-expanded="expanded"
      @click="expanded = !expanded"
    >
      <MapIcon name="basemaps" />
    </Button>

    <div
      v-if="expanded"
      id="basemap-options"
      class="basemap-panel"
      role="group"
      aria-label="Basemaps"
    >
      <div class="tray-header">
        <h2>Basemaps</h2>
        <Button
          icon="pi pi-times"
          severity="secondary"
          text
          aria-label="Close basemaps"
          @click="closeSelector"
        />
      </div>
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
          <span>{{ id === 'topo' ? 'Topo' : basemap.label }}</span>
          <i v-if="modelValue === id" class="pi pi-check selection-check" aria-hidden="true" />
        </button>
      </div>
      <div class="basemap-provider">{{ provider }}</div>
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
  inset: 0;
  z-index: 6;
  pointer-events: none;
}

.basemap-trigger,
.basemap-panel {
  pointer-events: auto;
  position: absolute;
}

.basemap-trigger {
  top: calc(var(--map-header-offset, 0px) + 12px);
  left: 12px;
}

.basemap-panel {
  top: 68px;
  left: 12px;
  width: min(320px, calc(100% - 24px));
  max-height: calc(100% - 76px);
  overflow: auto;
  padding: 12px;
  background: var(--lark-parchment);
  color: var(--lark-charcoal);
  border: 1px solid var(--p-button-secondary-border-color);
  border-radius: 16px;
  box-shadow: var(--map-control-shadow);
}

.tray-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
}

.tray-header h2 {
  font-size: 16px;
  margin: 0;
}

.basemap-options {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.basemap-option {
  display: grid;
  grid-template-columns: 1fr auto;
  align-items: center;
  gap: 4px;
  padding: 4px 6px;
  background: #fff;
  color: inherit;
  border: 2px solid transparent;
  border-radius: 8px;
  font: inherit;
  font-size: 14px;
  text-align: left;
  cursor: pointer;
}

.basemap-option[aria-pressed='true'] {
  border-color: var(--lark-forest);
}

.basemap-option:focus-visible {
  outline: 2px solid var(--lark-brass);
  outline-offset: 2px;
}

.basemap-option img,
.basemap-option > i:first-child {
  grid-column: 1 / -1;
  display: grid;
  place-items: center;
  width: 100%;
  aspect-ratio: 2.4;
  object-fit: cover;
  border-radius: 4px;
  background: var(--p-button-secondary-background);
}

.selection-check {
  color: var(--lark-forest);
}

.offline-preference {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  font-size: 14px;
}

.basemap-provider {
  margin-top: 8px;
  font-size: 12px;
}

@media (max-width: 767px) {
  .basemap-panel {
    inset: auto 8px max(8px, env(safe-area-inset-bottom));
    width: auto;
    max-height: calc(100% - 16px);
  }
}
</style>
