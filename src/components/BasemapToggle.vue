<script setup lang="ts">
import { ref, watch } from 'vue'
import Button from 'primevue/button'
import ToggleSwitch from 'primevue/toggleswitch'
import { PhCheck } from '@phosphor-icons/vue'
import type { OfflineArea } from '@/services/offlineMapStorage'
import MapIcon from '@/components/MapIcon.vue'
import OfflineExtentPreview from '@/components/OfflineExtentPreview.vue'
import { basemaps, type BasemapId } from '@/config/basemaps'

defineProps<{
  modelValue: BasemapId
  offlineArea?: OfflineArea
  offlineEnabled: boolean
  offlineOperation?: 'download' | 'refresh' | 'delete'
  progress?: { done: number; total: number }
  downloadError: string
}>()

const emit = defineEmits<{
  'update:modelValue': [value: BasemapId]
  'expanded-change': [value: boolean]
  'update:offlineEnabled': [value: boolean]
  download: []
  refreshOfflineArea: [id: string]
  deleteOfflineArea: [id: string]
  cancelDownload: []
  openOfflineArea: [area: OfflineArea]
}>()

const basemapOrder = ['topo', 'satellite'] as const

const expanded = ref(false)
const selector = ref<HTMLDivElement | null>(null)
const dragOffset = ref(0)
const dragging = ref(false)
let gesture: { id: number; x: number; y: number } | undefined

watch(expanded, (value) => emit('expanded-change', value))

function closeSelector() {
  if (!expanded.value) return

  expanded.value = false
  selector.value?.querySelector('button')?.focus()
}

function confirmDelete(area: OfflineArea) {
  if (window.confirm('Delete the saved offline map from this device?')) {
    emit('deleteOfflineArea', area.id)
  }
}

function startSwipe(event: PointerEvent) {
  if (
    event.pointerType !== 'touch' ||
    !event.isPrimary ||
    !matchMedia('(max-width: 767px)').matches
  )
    return

  gesture = { id: event.pointerId, x: event.clientX, y: event.clientY }
}

function moveSwipe(event: PointerEvent) {
  if (gesture?.id !== event.pointerId) return

  const dy = event.clientY - gesture.y
  if (!dragging.value) {
    if (dy < 10 || dy < Math.abs(event.clientX - gesture.x)) return
    dragging.value = true
    const panel = event.currentTarget as HTMLElement
    panel.setPointerCapture(event.pointerId)
  }
  dragOffset.value = Math.max(0, dy)
}

function finishSwipe(event: PointerEvent) {
  if (gesture?.id !== event.pointerId) return

  if (event.type === 'pointerup' && dragOffset.value >= 56) closeSelector()
  gesture = undefined
  dragging.value = false
  dragOffset.value = 0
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

    <Transition name="basemap-tray">
      <div
        v-if="expanded"
        id="basemap-options"
        class="basemap-panel"
        :class="{ dragging }"
        :style="{ '--tray-drag': dragOffset + 'px' }"
        role="group"
        aria-label="Basemaps"
        @pointerdown="startSwipe"
        @pointermove="moveSwipe"
        @pointerup="finishSwipe"
        @pointercancel="finishSwipe"
      >
        <button
          type="button"
          class="tray-handle"
          aria-label="Close basemaps"
          @click="closeSelector"
        >
          <span aria-hidden="true"></span>
        </button>
        <div class="basemap-options">
          <button
            v-for="id in basemapOrder"
            :key="id"
            type="button"
            class="basemap-option"
            :aria-pressed="modelValue === id"
            @click="emit('update:modelValue', id)"
          >
            <img
              class="basemap-preview"
              :src="basemaps[id].online.thumbnail"
              alt=""
              draggable="false"
            />
            <span class="basemap-label">{{ basemaps[id].label }}</span>
            <span v-if="modelValue === id" class="card-badge selection-check" aria-hidden="true">
              <PhCheck :size="13" weight="bold" />
            </span>
          </button>
        </div>

        <section class="offline-section" aria-label="Offline maps">
          <div
            v-if="offlineOperation === 'download' || offlineOperation === 'refresh'"
            class="basemap-option offline-card offline-progress"
            :class="{ 'offline-placeholder': !offlineArea?.completedAt }"
          >
            <label for="offline-download-progress" class="basemap-label">
              {{
                offlineOperation === 'refresh'
                  ? 'Replacing offline map...'
                  : 'Downloading offline map...'
              }}
            </label>
            <Button
              icon="pi pi-times"
              text
              severity="secondary"
              size="small"
              aria-label="Cancel download"
              @click="emit('cancelDownload')"
            />
            <progress
              id="offline-download-progress"
              :value="progress?.done"
              :max="progress?.total ?? 1"
            />
          </div>
          <button
            v-else-if="offlineArea?.completedAt"
            type="button"
            class="basemap-option offline-card offline-summary"
            :class="{ 'offline-summary-active': offlineEnabled }"
            :disabled="offlineOperation === 'delete'"
            @click="emit('openOfflineArea', offlineArea)"
          >
            <span class="offline-summary-details">
              <span class="offline-name">{{ offlineArea.name }}</span>
              <span class="offline-saved">
                <PhCheck :size="14" weight="bold" aria-hidden="true" />
                {{ offlineArea.basemapIds.map((id) => basemaps[id].label).join(' + ') }} saved
              </span>
            </span>
            <OfflineExtentPreview :area="offlineArea" />
          </button>
          <button
            v-else
            type="button"
            class="basemap-option offline-card offline-placeholder"
            :disabled="offlineOperation === 'delete'"
            @click="emit('download')"
          >
            <span class="basemap-label">
              {{ offlineArea ? 'Resume offline download' : 'Save this area offline' }}
            </span>
            <span class="card-badge" aria-hidden="true"><i class="pi pi-download" /></span>
          </button>
          <div v-if="offlineArea && !offlineOperation" class="offline-actions">
            <label v-if="offlineArea.completedAt" class="offline-switch" for="use-offline-map">
              <ToggleSwitch
                input-id="use-offline-map"
                :model-value="offlineEnabled"
                @update:model-value="emit('update:offlineEnabled', $event)"
              />
              <span>Use offline map</span>
            </label>
            <details class="offline-options">
              <summary aria-label="Offline map options" title="Offline map options">
                <i class="pi pi-ellipsis-h" aria-hidden="true" />
              </summary>
              <div class="offline-menu">
                <Button
                  v-if="offlineArea.completedAt"
                  label="Replace"
                  severity="secondary"
                  icon="pi pi-refresh"
                  text
                  size="small"
                  @click="emit('refreshOfflineArea', offlineArea.id)"
                />
                <Button
                  label="Delete"
                  icon="pi pi-trash"
                  text
                  severity="danger"
                  size="small"
                  @click="confirmDelete(offlineArea)"
                />
              </div>
            </details>
          </div>
          <p v-if="downloadError" class="download-error" role="alert">{{ downloadError }}</p>
        </section>
      </div>
    </Transition>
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
  left: var(--map-control-inset);
}

.basemap-panel {
  top: 68px;
  left: var(--map-control-inset);
  width: min(360px, calc(100% - 24px));
  max-height: calc(100% - 76px);
  overflow: auto;
  padding: 0 14px 14px;
  background: var(--lark-panel);
  color: var(--map-control-ink);
  border-radius: 16px;
  box-shadow: var(--map-control-shadow);
}

.tray-handle {
  display: grid;
  place-items: center;
  width: 100%;
  height: 24px;
  padding: 0;
  border: 0;
  background: transparent;
  cursor: pointer;
  touch-action: none;
}

.tray-handle span {
  width: 36px;
  height: 4px;
  border-radius: 4px;
  background: var(--lark-muted);
}

.basemap-options {
  display: grid;
  gap: 8px;
}

.basemap-option {
  position: relative;
  isolation: isolate;
  display: flex;
  align-items: end;
  width: 100%;
  height: 94px;
  overflow: hidden;
  padding: 8px 10px;
  border: 1px solid var(--lark-line);
  border-radius: 12px;
  background: var(--map-control-hover);
  color: var(--map-control-ink);
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.basemap-option[aria-pressed='true'] {
  padding: 7px 9px;
  border: 2px solid var(--lark-action);
}

.basemap-option:focus-visible {
  outline: 2px solid var(--map-control-ink);
  outline-offset: 2px;
}

.basemap-option img {
  position: absolute;
  inset: 0;
  z-index: -1;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.basemap-option .basemap-preview {
  object-position: center 75%;
}

.basemap-label {
  padding: 4px 10px;
  border-radius: 999px;
  background: rgb(13 18 15 / 84%);
  color: #fff;
  font-size: 13px;
  font-weight: 500;
  line-height: 1.3;
}

.card-badge {
  position: absolute;
  top: 8px;
  right: 8px;
  display: grid;
  place-items: center;
  width: 26px;
  height: 26px;
  border-radius: 50%;
  background: rgb(13 18 15 / 84%);
  color: #fff;
  font-size: 12px;
}

.selection-check {
  width: 22px;
  height: 22px;
  border: 1px solid var(--lark-panel);
  background: var(--lark-action);
  color: var(--lark-action-ink);
}

.offline-section {
  display: grid;
  gap: 6px;
  margin-top: 12px;
  padding-top: 10px;
  border-top: 1px solid var(--lark-line);
}

.offline-actions,
.offline-switch {
  display: flex;
  align-items: center;
  gap: 8px;
}

.offline-switch {
  min-height: 40px;
  font-size: 14px;
  cursor: pointer;
}

.offline-switch :deep(.p-toggleswitch) {
  --p-toggleswitch-background: var(--lark-switch-track);
  --p-toggleswitch-hover-background: var(--lark-switch-track);
  --p-toggleswitch-checked-background: var(--lark-action);
  --p-toggleswitch-checked-hover-background: var(--lark-action);
  --p-toggleswitch-focus-ring-color: var(--map-control-ink);
}

.offline-options {
  position: relative;
  margin-left: auto;
}

.offline-options summary {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: 6px;
  cursor: pointer;
}

.offline-options summary::-webkit-details-marker {
  display: none;
}

.offline-options[open] summary {
  background: var(--map-control-hover);
}

.offline-menu {
  position: absolute;
  right: 0;
  bottom: calc(100% + 4px);
  z-index: 2;
  display: grid;
  min-width: 120px;
  padding: 4px;
  border-radius: 8px;
  background: var(--map-control-surface);
  box-shadow: var(--map-control-shadow);
}

.offline-menu :deep(.p-button) {
  justify-content: flex-start;
}

.offline-placeholder {
  border-style: dashed;
  background-color: var(--lark-page);
  background-image:
    linear-gradient(32deg, transparent 44%, var(--lark-panel) 44% 47%, transparent 47%),
    linear-gradient(105deg, transparent 57%, var(--lark-panel) 57% 60%, transparent 60%),
    repeating-linear-gradient(0deg, transparent 0 18px, var(--lark-line) 18px 19px),
    repeating-linear-gradient(90deg, transparent 0 24px, var(--lark-line) 24px 25px);
}

.offline-summary {
  display: grid;
  grid-template-columns: minmax(0, 1fr) min(34%, 112px);
  align-items: center;
  gap: 12px;
  height: auto;
  min-height: 72px;
  padding: 12px 14px;
}

.offline-summary-details {
  display: grid;
  gap: 5px;
}

.offline-summary-active {
  border-color: var(--lark-action);
  background: color-mix(in srgb, var(--lark-action) 9%, var(--map-control-surface));
}

.offline-name {
  font-size: 15px;
  font-weight: 600;
  overflow-wrap: anywhere;
}

.offline-saved {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 13px;
  color: var(--lark-muted);
}

.offline-saved :deep(svg) {
  color: var(--lark-action);
  flex-shrink: 0;
}

.offline-progress {
  display: grid;
  grid-template-columns: 1fr auto;
}

.offline-progress label {
  justify-self: start;
}

.offline-progress :deep(.p-button) {
  background: var(--map-control-surface);
}

.offline-progress progress {
  grid-column: 1 / -1;
  width: 100%;
  accent-color: var(--lark-action);
}

.download-error {
  margin: 0;
  font-size: 13px;
  color: var(--lark-error);
}

@media (max-width: 767px) {
  .basemap-option:not(.offline-summary) {
    height: 86px;
  }

  .basemap-panel {
    inset: auto 0 0;
    width: auto;
    max-height: calc(100% - 12px);
    padding: 0 14px max(14px, env(safe-area-inset-bottom));
    border-radius: 16px 16px 0 0;
    transform: translateY(var(--tray-drag, 0px));
    transition: transform var(--map-chrome-slide) ease;
    touch-action: pan-y;
  }

  .basemap-panel.dragging {
    transition: none;
  }

  .basemap-tray-enter-from,
  .basemap-tray-leave-to {
    transform: translateY(100%);
  }

  .basemap-tray-leave-active {
    pointer-events: none;
  }
}
</style>
