<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, shallowRef } from 'vue'
import Button from 'primevue/button'
import { createLarkFile, previewImport, readLarkFile } from '@/services/larkFiles'

const emit = defineEmits<{ imported: [] }>()
const panel = ref<HTMLElement>()
const picker = ref<HTMLInputElement>()
const preview = shallowRef<ReturnType<typeof previewImport>>()
const filename = ref('')
const busy = ref(false)
const error = ref('')
const status = ref('')
let dismissTimer: number | undefined

function dismissStatus() {
  window.clearTimeout(dismissTimer)
  status.value = ''
}
onBeforeUnmount(dismissStatus)

const deletions = computed(() => {
  if (!preview.value) return ''
  const { deleted, removedPlaces, removedNotes } = preview.value.counts
  return [
    [deleted, 'target'],
    [removedPlaces, 'place'],
    [removedNotes, 'observation'],
    [preview.value.removedPhotos, 'photo'],
  ]
    .filter(([count]) => count)
    .map(([count, label]) => count + ' ' + label + (count === 1 ? '' : 's'))
    .join(' · ')
})

function reset() {
  preview.value = undefined
  error.value = ''
  dismissStatus()
}

async function readFile() {
  const file = picker.value?.files?.[0]
  if (!file) return
  picker.value!.value = ''
  reset()
  busy.value = true
  try {
    const incoming = await readLarkFile(file)
    filename.value = file.name
    preview.value = previewImport(incoming)
  } catch (e) {
    error.value = e instanceof Error && e.message ? e.message : 'Cannot preview this notebook.'
  } finally {
    busy.value = false
    await nextTick()
    panel.value?.scrollIntoView({ block: 'nearest' })
  }
}

async function apply() {
  if (!preview.value) return
  try {
    busy.value = true
    await preview.value.apply()
    reset()
    status.value = 'Notebook imported.'
    emit('imported')
  } catch (e) {
    preview.value = undefined
    error.value = e instanceof Error ? e.message : 'Could not import this notebook.'
  } finally {
    busy.value = false
  }
}

async function save() {
  reset()
  busy.value = true
  try {
    const file = await createLarkFile()
    if (
      navigator.share &&
      navigator.canShare?.({ files: [file] }) &&
      matchMedia('(pointer: coarse)').matches
    ) {
      try {
        await navigator.share({ files: [file] })
        return
      } catch (e) {
        if (e instanceof DOMException && e.name === 'AbortError') return
      }
    }
    const link = document.createElement('a')
    link.href = URL.createObjectURL(file)
    link.download = file.name
    document.body.append(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(link.href), 60000)
    status.value = 'Download requested. Check Downloads for ' + file.name + '.'
    dismissTimer = window.setTimeout(dismissStatus, 6000)
  } catch {
    error.value = 'Could not save the notebook. Check browser storage and try again.'
  } finally {
    busy.value = false
  }
}
defineExpose({
  busy,
  reviewing: computed(() => !!preview.value),
  pick: () => picker.value?.click(),
  save,
})
</script>
<template>
  <div v-show="preview || status || error || busy" ref="panel" class="notebook">
    <input hidden ref="picker" type="file" accept=".lark" @change="readFile" />
    <template v-if="preview">
      <strong>{{ preview.hasChanges ? 'Import notebook?' : 'Notebook is up to date.' }}</strong>
      <small>{{ filename }}</small>
      <p>
        Targets · {{ preview.counts.added }} new · {{ preview.counts.updated }} updated ·
        {{ preview.counts.unchanged }} unchanged
      </p>
      <p v-if="preview.counts.places">New or updated places · {{ preview.counts.places }}</p>
      <p v-if="preview.addedPhotos">New photos · {{ preview.addedPhotos }}</p>
      <p v-if="deletions" class="warning">Will delete {{ deletions }}</p>
      <div class="tools">
        <Button
          size="small"
          text
          :disabled="busy"
          :label="preview.hasChanges ? 'Cancel' : 'Close'"
          @click="reset"
        />
        <Button
          v-if="preview.hasChanges"
          size="small"
          :disabled="busy"
          label="Import"
          @click="apply"
        />
      </div>
    </template>
    <div v-if="status" class="notice">
      <p role="status">{{ status }}</p>
      <Button
        icon="pi pi-times"
        text
        size="small"
        aria-label="Dismiss message"
        @click="dismissStatus"
      />
    </div>
    <p role="alert" v-if="error">{{ error }}</p>
  </div>
</template>
<style scoped>
.notebook {
  display: grid;
  gap: 8px;
  font-size: 14px;
  overflow-wrap: anywhere;
}
.notice,
.tools {
  display: flex;
  gap: 8px;
}
.notice {
  align-items: center;
  justify-content: space-between;
}
.notice :deep(.p-button) {
  flex: 0 0 44px;
  height: 44px;
}
.tools :deep(.p-button) {
  flex: 1;
  min-height: 44px;
  padding-inline: 4px;
  font-size: 13px;
}
p {
  margin: 0;
  line-height: 1.45;
  font-size: 13px;
}
small,
[role='status'] {
  color: var(--lark-muted);
}
.warning,
[role='alert'] {
  font-weight: 600;
  color: light-dark(#a5372b, #ffa69c);
}
</style>
