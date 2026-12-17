<script setup lang="ts">
import Button from 'primevue/button'
import MapIcon from '@/components/MapIcon.vue'
import ButtonGroup from 'primevue/buttongroup'

defineProps<{
  locating: boolean
  rotation: number
}>()

const emit = defineEmits<{
  zoomIn: []
  zoomOut: []
  locate: []
  resetNorth: []
}>()
</script>

<template>
  <ButtonGroup class="map-controls">
    <Button severity="secondary" aria-label="Zoom in" title="Zoom in" @click="emit('zoomIn')">
      <MapIcon name="zoom-in" />
    </Button>

    <Button severity="secondary" aria-label="Zoom out" title="Zoom out" @click="emit('zoomOut')">
      <MapIcon name="zoom-out" />
    </Button>

    <Button
      severity="secondary"
      :loading="locating"
      aria-label="Go to my location"
      title="Go to my location"
      @click="emit('locate')"
    >
      <i v-if="locating" class="pi pi-spinner pi-spin" aria-hidden="true" />
      <MapIcon v-else name="locate" />
    </Button>
    <Button
      severity="secondary"
      aria-label="Reset map to north"
      title="Reset map to north"
      @click="emit('resetNorth')"
    >
      <span
        class="compass-dial"
        :style="{ transform: 'rotate(' + rotation + 'rad)' }"
        aria-hidden="true"
      >
        <span class="compass-needle"></span>
        <span class="compass-north">N</span>
      </span>
    </Button>
  </ButtonGroup>
</template>

<style scoped>
.map-controls {
  position: absolute;
  top: calc(var(--map-header-offset, 0px) + 12px);
  right: var(--map-control-inset);
  display: flex;
  flex-direction: column;
  border-radius: 14px;
  overflow: hidden;
  background: var(--map-control-surface);
  pointer-events: auto;
  box-shadow: var(--map-control-shadow);
  z-index: 5;
}

.map-controls :deep(.p-button) {
  width: var(--map-control-width);
  height: 44px;
  margin: 0;
  padding: 0;
  border: none;
  border-radius: 0;
  background: var(--map-control-surface);
  color: var(--map-control-ink);
}

.map-controls :deep(.p-button + .p-button) {
  border-top: 1px solid var(--lark-line);
}

@media (hover: hover) {
  .map-controls :deep(.p-button:hover) {
    background: var(--map-control-hover);
  }
}

.map-controls :deep(.p-button:focus-visible) {
  outline-offset: -3px;
}

.map-controls :deep(.p-button-icon) {
  font-size: 19px;
}
.compass-dial {
  position: relative;
  display: grid;
  place-content: center;
  justify-items: center;
  gap: 1px;
  width: 27px;
  height: 27px;
}

.compass-dial::before {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  background: repeating-conic-gradient(
    from -2deg,
    var(--lark-muted) 0deg 4deg,
    transparent 4deg 30deg
  );
  mask: radial-gradient(circle, transparent 58%, #000 60%);
  content: '';
}

.compass-needle {
  width: 9px;
  height: 7px;
  background: #bd372f;
  clip-path: polygon(50% 0, 100% 100%, 0 100%);
}

.compass-north {
  color: var(--map-control-ink);
  font-size: 8px;
  font-weight: 700;
  line-height: 1;
}
</style>
