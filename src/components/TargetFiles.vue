<script setup lang="ts">
import { computed, ref } from 'vue'
import Button from 'primevue/button'
import {
  createLarkFile,
  importChanges,
  previewImport,
  readLarkFile,
  type ImportRow,
} from '@/services/larkFiles'
import { saveResearchTargets, listResearchTargets, type ResearchTarget } from '@/services/research'

const props = defineProps<{ target?: ResearchTarget; count?: number; place?: string }>()
const emit = defineEmits<{ imported: [] }>()
const picker = ref<HTMLInputElement>()
const rows = ref<ImportRow[]>([])
const filename = ref('')
const exporting = ref(false)
const busy = ref(false)
const error = ref('')
const status = ref('')
let snapshot: ResearchTarget[] = []
const changes = computed(() => importChanges(rows.value))
const canShare = typeof navigator.share === 'function' && typeof navigator.canShare === 'function'

function reset() {
  error.value = ''
  status.value = ''
  exporting.value = false
  rows.value = []
  snapshot = []
}

function startExport() {
  reset()
  exporting.value = true
}

async function readFile() {
  const file = picker.value?.files?.[0]
  if (!file) return
  picker.value!.value = ''
  reset()
  busy.value = true
  try {
    const targets = await readLarkFile(file)
    snapshot = listResearchTargets()
    rows.value = previewImport(targets, snapshot)
    filename.value = file.name
  } catch (e) {
    error.value =
      e instanceof Error && e.message
        ? e.message
        : 'Cannot preview this file. Check browser storage.'
  } finally {
    busy.value = false
  }
}

function apply() {
  const count = changes.value.length
  try {
    saveResearchTargets(changes.value, snapshot)
    reset()
    status.value = `Imported ${count} ${count === 1 ? 'target' : 'targets'}.`
    emit('imported')
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Could not import targets.'
  }
}

async function send(share: boolean) {
  error.value = ''
  status.value = ''
  try {
    const all = listResearchTargets()
    const selected = props.target
      ? all.filter((item) => item.id === props.target?.id)
      : props.place !== undefined
        ? all.filter((item) => (item.place ?? '') === props.place)
        : all
    const file = createLarkFile(selected, !!props.target, props.place || undefined)
    if (share) {
      if (!navigator.canShare({ files: [file] })) {
        error.value =
          'This browser cannot share .lark files directly. Save the file and share it from Files.'
        return
      }
      await navigator.share({ files: [file] })
      return
    }
    const link = document.createElement('a')
    link.href = URL.createObjectURL(file)
    link.download = file.name
    document.body.append(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(link.href), 60000)
    status.value = 'Download requested. Check Downloads for ' + file.name + '.'
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') return
    error.value = share
      ? 'Sharing failed. Try saving the file first.'
      : 'Could not export targets. Check browser storage and try again.'
  }
}
</script>

<template>
  <div class="target-files" :class="{ reviewing: rows.length > 0 }">
    <input
      v-if="!target && place === undefined"
      ref="picker"
      type="file"
      hidden
      aria-label="Choose a Lark file"
      @change="readFile"
    />
    <template v-if="rows.length">
      <strong
        >Review import · {{ rows.length }} {{ rows.length === 1 ? 'target' : 'targets' }}</strong
      >
      <small>{{ filename }}</small>
      <p v-if="rows.some((row) => row.local)">
        Matching targets keep saved observations. Only new observations are added.
      </p>
      <ul>
        <li v-for="row in rows" :key="row.file.id">
          <label>
            <input
              v-model="row.include"
              type="checkbox"
              :disabled="!!row.local && !row.conflict && !row.additions.length"
            />
            <span
              >{{ row.file.name }}
              <small v-if="!row.local"
                >New target · {{ row.file.observations.length }}
                {{ row.file.observations.length === 1 ? 'observation' : 'observations' }}</small
              >
              <small v-else-if="row.conflict && !row.additions.length"
                >Replace device details with file details</small
              >
              <small v-else-if="row.conflict"
                >Different details · {{ row.additions.length }} new
                {{ row.additions.length === 1 ? 'observation' : 'observations' }}</small
              >
              <small v-else-if="row.additions.length"
                >{{ row.additions.length }} new
                {{ row.additions.length === 1 ? 'observation' : 'observations' }}</small
              >
              <small v-else>Already saved</small></span
            >
          </label>
          <template v-if="row.local && row.conflict">
            <details>
              <summary>Compare versions</summary>
              <div v-for="(version, index) in [row.local, row.file]" :key="index">
                <strong>{{ index ? 'File' : 'Device' }} · {{ version.name }}</strong>
                <small>{{ version.location[1] }}, {{ version.location[0] }}</small>
                <small>{{
                  [version.place || 'Unassigned', version.category, ...(version.tags ?? [])]
                    .filter(Boolean)
                    .join(' · ')
                }}</small>
                <p>{{ version.question || 'No research notes' }}</p>
                <small v-if="version.evidence"
                  >{{ version.evidence.name }} · {{ version.evidence.year }}</small
                >
              </div>
            </details>
            <label v-if="row.include && row.additions.length"
              ><input v-model="row.useFile" type="checkbox" />Replace device details with file
              details</label
            >
          </template>
        </li>
      </ul>
      <div class="actions">
        <Button
          size="small"
          :disabled="!changes.length"
          :label="changes.length ? 'Import ' + changes.length : 'Import'"
          @click="apply"
        />
        <Button size="small" text label="Cancel" @click="reset" />
      </div>
    </template>
    <template v-else-if="exporting">
      <strong>{{
        target
          ? 'Export this target'
          : place !== undefined
            ? 'Export ' + (place || 'Unassigned')
            : 'Export all targets (' + count + ')'
      }}</strong>
      <p>
        The .lark file includes exact coordinates, research notes, saved observations and historical
        map references.
      </p>
      <div class="actions">
        <Button label="Save file" icon="pi pi-download" size="small" @click="send(false)" />
        <Button
          v-if="canShare"
          label="Share"
          icon="pi pi-share-alt"
          outlined
          size="small"
          @click="send(true)"
        />
        <Button label="Close" text size="small" @click="reset" />
      </div>
    </template>
    <div v-else class="actions">
      <Button
        v-if="!target && place === undefined"
        :label="busy ? 'Reading…' : 'Import .lark'"
        icon="pi pi-upload"
        outlined
        size="small"
        :disabled="busy"
        @click="picker?.click()"
      />
      <Button
        v-if="target || count || place !== undefined"
        :label="target ? 'Export target' : place !== undefined ? 'Export place' : 'Export all'"
        icon="pi pi-download"
        outlined
        size="small"
        :disabled="busy"
        @click="startExport"
      />
    </div>
    <p v-if="status" role="status">{{ status }}</p>
    <p v-if="error" role="alert">{{ error }}</p>
  </div>
</template>

<style scoped>
.target-files {
  display: grid;
  gap: 8px;
  font-size: 13px;
  overflow-wrap: anywhere;
  min-width: 0;
}
.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.actions :deep(.p-button) {
  min-height: 40px;
  flex: auto;
}
p,
ul {
  margin: 0;
  line-height: 1.45;
}
ul {
  list-style: none;
  padding: 0;
  max-height: min(32dvh, 300px);
  overflow-y: auto;
}
li {
  border-top: 1px solid var(--lark-line);
  padding: 6px 0;
}
label {
  display: flex;
  gap: 8px;
  align-items: center;
  min-height: 40px;
  cursor: pointer;
}
input {
  width: 18px;
  height: 18px;
  flex-shrink: 0;
  accent-color: var(--research-accent);
}
small {
  display: block;
  color: var(--lark-muted);
  font-size: 12px;
}
summary {
  cursor: pointer;
  color: var(--research-accent);
  padding: 8px 0;
}
details div {
  padding: 6px;
  background: var(--map-control-hover);
}
[role='alert'] {
  color: var(--lark-error);
}
</style>
