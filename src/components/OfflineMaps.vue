<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref } from 'vue'
import Button from 'primevue/button'
import Dialog from 'primevue/dialog'
import InputText from 'primevue/inputtext'
import { resolveBasemapSource } from '@/config/basemaps'
import {
  createOfflineArea,
  deleteOfflineArea,
  downloadOfflineArea,
  listOfflineAreas,
  offlineStorageBytes,
  type OfflineArea,
} from '@/services/offlineMapStorage'
import { planOfflineArea, type OfflineAreaSelection } from '@/services/offlineTiles'

const props = defineProps<{ selection: OfflineAreaSelection }>()
const emit = defineEmits<{ close: []; zoomTo: [area: OfflineArea] }>()

const name = ref('')
const sources = props.selection.basemapIds.map((id) => resolveBasemapSource(id, 'offline'))
const minNativeZoom = Math.max(...sources.map((source) => source.minZoom))
const maxNativeZoom = Math.min(...sources.map((source) => source.maxZoom))
const zoomOptions = Array.from(
  { length: maxNativeZoom - minNativeZoom + 1 },
  (_, index) => minNativeZoom + index,
)
const nativeZoom = ref(props.selection.maxZoom)
const downloadSelection = computed(() => ({
  ...props.selection,
  minZoom: nativeZoom.value,
  maxZoom: nativeZoom.value,
}))
const areas = ref<OfflineArea[]>([])
const storageBytes = ref(0)
const error = ref('')
const busy = ref(false)
const downloadingId = ref('')
let controller: AbortController | undefined

const estimate = computed(() => {
  try {
    return { plan: planOfflineArea(downloadSelection.value) }
  } catch (cause) {
    return { error: describeError(cause) }
  }
})

function describeError(cause: unknown) {
  if (cause instanceof DOMException && cause.name === 'QuotaExceededError') {
    return 'Browser storage is full. Delete an offline area or free up storage, then try again.'
  }
  return cause instanceof Error ? cause.message : 'Offline map storage is unavailable.'
}

function size(bytes: number) {
  if (bytes === 0) return '0 KB'
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 ** 2).toFixed(1)} MB`
}

async function refresh() {
  const [records, bytes] = await Promise.all([listOfflineAreas(), offlineStorageBytes()])
  areas.value = records.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  storageBytes.value = bytes
}

async function run(work: () => Promise<void>) {
  busy.value = true
  error.value = ''
  try {
    await work()
  } catch (cause) {
    if (controller?.signal.aborted !== true) error.value = describeError(cause)
  } finally {
    controller = undefined
    downloadingId.value = ''
    try {
      await refresh()
    } catch (cause) {
      error.value ||= describeError(cause)
    }
    busy.value = false
  }
}

function start(area?: OfflineArea) {
  void run(async () => {
    controller = new AbortController()
    void navigator.storage?.persist?.().catch(() => undefined)
    if (!area) {
      area = await createOfflineArea(name.value, downloadSelection.value)
      areas.value.unshift(area)
      name.value = ''
    }
    downloadingId.value = area.id
    await downloadOfflineArea(area, controller.signal, (updated) => {
      areas.value = areas.value.map((item) => (item.id === updated.id ? updated : item))
    })
  })
}

function remove(area: OfflineArea) {
  if (window.confirm(`Delete the downloaded area “${area.name}”?`)) {
    void run(() => deleteOfflineArea(area.id))
  }
}

onMounted(() => {
  void run(async () => {})
})
onBeforeUnmount(() => controller?.abort())
</script>

<template>
  <Dialog
    :visible="true"
    modal
    header="Offline Maps"
    :closable="!busy"
    :close-on-escape="!busy"
    class="offline-maps"
    :style="{ width: 'min(30rem, calc(100vw - 2rem))' }"
    @update:visible="emit('close')"
  >
    <form class="offline-form" @submit.prevent="start()">
      <label for="offline-area-name">Area name</label>
      <InputText id="offline-area-name" v-model="name" maxlength="100" required :disabled="busy" />
      <label for="offline-area-zoom">Download zoom</label>
      <select
        id="offline-area-zoom"
        v-model="nativeZoom"
        class="offline-zoom"
        :disabled="busy"
        aria-describedby="offline-zoom-help"
      >
        <option v-for="zoom in zoomOptions" :key="zoom" :value="zoom">
          {{ zoom }}{{ zoom === maxNativeZoom ? ' (most detail)' : '' }}
        </option>
      </select>
      <p id="offline-zoom-help">
        Save USGS Imagery and USGS Topo for the current view. Higher download zooms use more
        storage. For a smaller download at the same detail, close this panel and zoom in on the map.
      </p>
      <p v-if="estimate.plan">
        {{ estimate.plan.tiles.length }} tiles · about {{ size(estimate.plan.estimatedBytes) }}
      </p>
      <p v-else>{{ estimate.error }}</p>
      <div class="offline-actions">
        <Button
          text
          type="submit"
          label="Download area"
          icon="pi pi-download"
          :disabled="busy || !name.trim() || !estimate.plan"
        />
        <Button
          text
          v-if="downloadingId"
          label="Cancel download"
          severity="secondary"
          @click="controller?.abort()"
        />
      </div>
    </form>

    <p v-if="error" role="alert">{{ error }}</p>
    <h3>Saved areas</h3>
    <p>
      {{ size(storageBytes) }} saved on this device. Turn on Use offline maps in the basemap picker
      to check coverage before heading out.
    </p>
    <ul class="offline-areas">
      <li v-for="area in areas" :key="area.id">
        <strong>{{ area.name }}</strong>
        <span aria-live="polite">
          Zoom {{ area.maxZoom }} · {{ area.savedTiles }}/{{ area.tileCount }} tiles ·
          {{ size(area.bytes) }} ·
          {{
            area.completedAt ? 'Saved' : downloadingId === area.id ? 'Downloading...' : 'Incomplete'
          }}
        </span>
        <div class="offline-actions">
          <Button
            v-if="!area.completedAt"
            label="Resume"
            text
            :disabled="busy"
            @click="start(area)"
          />
          <Button
            v-if="area.completedAt"
            label="Zoom to area"
            text
            :disabled="busy"
            @click="emit('zoomTo', area)"
          />
          <Button label="Delete" severity="danger" text :disabled="busy" @click="remove(area)" />
        </div>
      </li>
    </ul>
  </Dialog>
</template>

<style scoped>
.offline-form,
.offline-areas li {
  display: grid;
  gap: 8px;
}

.offline-zoom {
  width: 100%;
  padding: 8px;
  background: var(--p-inputtext-background);
  color: var(--p-inputtext-color);
  border: 1px solid var(--p-inputtext-border-color);
  border-radius: var(--p-inputtext-border-radius);
  font: inherit;
}

.offline-form p {
  margin: 0;
}

.offline-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.offline-areas {
  padding: 0;
  list-style: none;
}

.offline-areas li {
  padding: 8px 0;
  border-bottom: 1px solid var(--p-content-border-color);
}
</style>
