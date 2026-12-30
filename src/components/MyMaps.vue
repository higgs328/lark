<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import type { HistoricalSheet } from '@/services/research'
import LayerRow from './LayerRow.vue'
import Button from 'primevue/button'
import ListHeading from '@/components/ListHeading.vue'
import { importMyMap, listMyMaps, removeMyMap, type MyMap } from '@/services/myMaps'

const props = defineProps<{
  selected?: MyMap | HistoricalSheet
  active: boolean
  editions: HistoricalSheet[]
  looking: boolean
  canFind: boolean
  status: string
}>()
const emit = defineEmits<{ select: [item?: MyMap]; find: []; compare: [item?: HistoricalSheet] }>()
const items = ref<MyMap[]>([])
const layers = computed(() => [...items.value, ...props.editions])
function toggle(item: MyMap | HistoricalSheet) {
  const hide = item.id === props.selected?.id
  if ('scale' in item) emit('compare', hide ? undefined : item)
  else emit('select', hide ? undefined : item)
}
const picker = ref<HTMLInputElement>()
const file = ref<File>()
const name = ref('')
const year = ref<number>()
const progress = ref(0)
const error = ref('')
const busy = ref(false)
let controller: AbortController | undefined

onMounted(async () => {
  try {
    items.value = await listMyMaps()
  } catch {
    error.value = 'Could not open local map storage.'
  }
})

function choose(event: Event) {
  const input = event.target as HTMLInputElement
  const picked = input.files?.[0]
  if (!picked) return
  input.value = ''
  error.value = ''
  file.value = picked
  const base = picked.name.replace(/\.tiff?$/i, '').replace(/[_-]+/g, ' ')
  const date = base.match(/\b(1\d{3}|20\d{2})\b/)
  year.value = date ? Number(date[0]) : undefined
  name.value = (date ? base.replace(date[0], '').trim() : '') || base
}
function cancel() {
  controller?.abort()
  file.value = undefined
  error.value = ''
}
async function save() {
  if (!file.value || !year.value || !name.value.trim() || busy.value) return
  void navigator.storage?.persist?.().catch(() => undefined)
  busy.value = true
  progress.value = 0
  error.value = ''
  controller = new AbortController()
  try {
    const item = await importMyMap(
      file.value,
      name.value.trim(),
      year.value,
      (p) => (progress.value = p),
      controller.signal,
    )
    items.value.push(item)
    file.value = undefined
    if (props.active) emit('select', item)
  } catch (e) {
    if (!controller.signal.aborted)
      error.value =
        e instanceof DOMException && e.name === 'QuotaExceededError'
          ? 'Not enough browser storage.'
          : e instanceof Error && e.message.startsWith('Choose')
            ? e.message
            : 'Could not save this map. Check storage and use a north-up GeoTIFF with square pixels.'
  } finally {
    busy.value = false
    controller = undefined
  }
}
async function remove(item: MyMap, active: boolean) {
  if (
    !window.confirm(
      'Remove “' +
        item.name +
        '” from this browser? Your original file and research targets will stay intact.',
    )
  )
    return
  try {
    await removeMyMap(item.id)
    if (active) emit('select')
    items.value = items.value.filter((m) => m.id !== item.id)
  } catch {
    error.value = 'Could not remove the saved map.'
  }
}
</script>

<template>
  <div class="my-maps">
    <ListHeading v-if="!file" class="actions" title="Map layers">
      <Button
        text
        rounded
        icon="pi pi-search"
        label="Find"
        title="Find maps"
        :loading="looking"
        :aria-label="looking ? 'Finding maps' : 'Find maps'"
        :disabled="looking || !canFind"
        @click="emit('find')"
      />
      <Button
        text
        rounded
        icon="pi pi-plus"
        label="Add"
        title="Add a map"
        aria-label="Add a map"
        :disabled="busy || looking"
        @click="picker?.click()"
      />
    </ListHeading>
    <input
      v-if="active"
      ref="picker"
      hidden
      type="file"
      accept=".tif,.tiff,image/tiff"
      @change="choose"
    />

    <form v-if="file" @submit.prevent="save">
      <small>{{ file.name }} · {{ (file.size / 1048576).toFixed(1) }} MB</small>
      <label>Map name<input v-model="name" required maxlength="100" :disabled="busy" /></label>
      <label
        >Year<input
          v-model.number="year"
          type="number"
          min="1"
          max="9999"
          required
          :disabled="busy"
      /></label>
      <template v-if="busy"
        ><progress max="100" :value="progress" /><small role="status">{{
          progress === 100 ? 'Saving map…' : 'Preparing map · ' + progress + '%'
        }}</small></template
      >
      <footer>
        <Button
          text
          icon="pi pi-check"
          v-if="!busy"
          type="submit"
          label="Save map"
          size="small"
          :disabled="!name.trim()"
        />
        <Button
          type="button"
          label="Cancel"
          text
          size="small"
          :disabled="busy && progress === 100"
          @click="cancel"
        />
      </footer>
    </form>
    <template v-else>
      <p v-if="status" role="status">{{ status }}</p>
      <ul v-if="layers.length" aria-label="Historical layers">
        <LayerRow
          v-for="item in layers"
          :key="item.id"
          :selected="item.id === selected?.id"
          :label="item.name + ' · ' + item.year"
          :detail="
            'scale' in item ? 'USGS · 1:' + item.scale.toLocaleString() : 'Saved on this device'
          "
          @toggle="toggle(item)"
        >
          <template v-if="!('scale' in item)">
            <Button
              icon="pi pi-expand"
              text
              :aria-label="'Zoom to ' + item.name"
              @click="emit('select', item)"
            />
            <Button
              icon="pi pi-trash"
              text
              severity="secondary"
              :aria-label="'Remove ' + item.name"
              @click="remove(item, item.id === selected?.id)"
            />
          </template>
        </LayerRow>
      </ul>
      <p v-else-if="!status && !looking && !error">
        Find USGS maps at the map center or add a GeoTIFF from your device.
      </p>
    </template>
    <p v-if="error" role="alert">{{ error }}</p>
  </div>
</template>
<style scoped>
.my-maps {
  min-width: 0;
  overflow-wrap: anywhere;
}
.actions {
  margin: -10px -2px 0 0;
}
ul {
  list-style: none;
  padding: 0;
  margin: 10px 0 0;
}

p {
  font-size: 13px;
  color: var(--lark-muted);
  line-height: 1.5;
}
form {
  padding: 12px 0;
}
footer {
  display: flex;
  gap: 6px;
}
small {
  color: var(--lark-muted);
  font-size: 13px;
  line-height: 1.45;
  margin: 4px 0;
}
form,
label {
  display: grid;
  gap: 8px;
  min-width: 0;
  font-size: 14px;
}
input:not([hidden]) {
  width: 100%;
  min-width: 0;
  font: inherit;
  font-size: 16px;
  background: var(--lark-page);
  color: inherit;
  border: 1px solid var(--lark-line);
  border-radius: 8px;
  padding: 10px;
}
progress {
  width: 100%;
  accent-color: var(--research-accent);
}
</style>
