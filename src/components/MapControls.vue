<script setup lang="ts">
import Button from 'primevue/button'
import ButtonGroup from 'primevue/buttongroup'

defineProps<{
  locating: boolean
}>()

const emit = defineEmits<{
  zoomIn: []
  zoomOut: []
  locate: []
}>()
</script>

<template>
  <ButtonGroup class="map-controls">
    <Button
      icon="pi pi-plus"
      severity="secondary"
      aria-label="Zoom in"
      title="Zoom in"
      @click="emit('zoomIn')"
    />

    <Button
      icon="pi pi-minus"
      severity="secondary"
      aria-label="Zoom out"
      title="Zoom out"
      @click="emit('zoomOut')"
    />

    <Button
      icon="pi pi-compass"
      severity="secondary"
      :loading="locating"
      aria-label="Go to my location"
      title="Go to my location"
      @click="emit('locate')"
    />
  </ButtonGroup>
</template>

<style scoped>
.map-controls {
  position: absolute;
  top: 12px;
  right: calc(12px + env(safe-area-inset-right, 0px));
  display: flex;
  flex-direction: column;
  border-radius: 6px;
  overflow: hidden;
  box-shadow: 0 2px 4px rgb(0 0 0 / 20%);
  z-index: 5;
}

.map-controls :deep(.p-button) {
  width: 44px;
  height: 44px;
  margin: 0;
  padding: 0;
  border: none;
  border-radius: 0 !important;
}

.map-controls :deep(.p-button:not(:first-child)) {
  border-top: 1px solid var(--p-button-secondary-border-color);
}

.map-controls :deep(.p-button-icon) {
  font-size: 16px;
}
</style>