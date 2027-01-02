<script setup lang="ts">
import PhotoCarousel from './PhotoCarousel.vue'
import { onBeforeUnmount, ref, watch } from 'vue'
import Button from 'primevue/button'
import { preparePhoto, readPhotos, type Photo } from '@/services/observationPhotos'

const props = defineProps<{
  ids?: string[]
  draft?: Photo[]
  disabled?: boolean
  canRemove?: boolean
}>()
const emit = defineEmits<{
  add: [photos: Photo[]]
  remove: [id: string]
  processing: [value: boolean]
}>()
const picker = ref<HTMLInputElement>()
const camera = ref<HTMLInputElement>()
const viewer = ref<HTMLDialogElement>()
const enlarged = ref('')
const previews = ref<{ id: string; url: string }[]>([])
const error = ref('')
const processing = ref(false)
let mounted = true
onBeforeUnmount(() => {
  if (processing.value) emit('processing', false)
  mounted = false
})

watch(
  () => [props.ids, props.draft] as const,
  async ([ids, draft], _, cleanup) => {
    let active = true
    const urls: string[] = []
    cleanup(() => {
      active = false
      urls.forEach((url) => URL.revokeObjectURL(url))
    })
    try {
      const photos = draft ?? (await readPhotos(ids ?? []))
      if (!active) return
      previews.value = photos.map(({ id, blob }) => {
        const url = URL.createObjectURL(blob)
        urls.push(url)
        return { id, url }
      })
    } catch {
      if (active) error.value = 'Could not load photos on this device.'
    }
  },
  { immediate: true },
)

async function choose(event: Event) {
  const input = event.target as HTMLInputElement
  const files = Array.from(input.files ?? [])
  input.value = ''
  if (!files.length) return
  error.value = ''
  processing.value = true
  emit('processing', true)
  try {
    const photos: Photo[] = []
    for (const file of files) {
      if (!mounted) return
      photos.push(await preparePhoto(file))
    }
    if (mounted) emit('add', photos)
  } catch {
    error.value = 'Could not open the selected photos. Try JPEG or PNG.'
  } finally {
    processing.value = false
    if (mounted) emit('processing', false)
  }
}

function show(url: string) {
  enlarged.value = url
  viewer.value?.showModal()
}
</script>
<template>
  <div class="photos">
    <PhotoCarousel v-if="previews.length">
      <div class="thumbnail" v-for="(photo, index) in previews" :key="photo.id">
        <button type="button" class="preview" @click="show(photo.url)">
          <img :src="photo.url" :alt="'View field photo ' + (index + 1)" loading="lazy" />
        </button>
        <button
          v-if="canRemove"
          type="button"
          class="remove"
          :disabled="disabled || processing"
          :aria-label="'Remove photo ' + (index + 1)"
          @click="emit('remove', photo.id)"
        >
          <i class="pi pi-times" />
        </button>
      </div>
    </PhotoCarousel>
    <div class="actions">
      <Button
        type="button"
        icon="pi pi-image"
        label="Add photos"
        size="small"
        text
        :disabled="disabled || processing"
        @click="picker?.click()"
      />
      <Button
        class="camera"
        type="button"
        icon="pi pi-camera"
        label="Take photo"
        size="small"
        text
        :disabled="disabled || processing"
        @click="camera?.click()"
      />
      <input hidden ref="picker" type="file" accept="image/*" multiple @change="choose" />
      <input
        hidden
        ref="camera"
        type="file"
        accept="image/*"
        capture="environment"
        @change="choose"
      />
    </div>
    <small v-if="processing" role="status">Preparing photos…</small>
    <small v-if="error" role="alert">{{ error }}</small>
    <dialog
      ref="viewer"
      aria-label="Field photo"
      @click.self="viewer?.close()"
      @close="enlarged = ''"
    >
      <img v-if="enlarged" :src="enlarged" alt="Field observation" />
      <button type="button" class="close" aria-label="Close photo" @click="viewer?.close()">
        <i class="pi pi-times" />
      </button>
    </dialog>
  </div>
</template>
<style scoped>
.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.actions :deep(.p-button) {
  min-height: 40px;
  color: var(--research-accent);
}
.thumbnail {
  position: relative;
}
button.preview,
.remove,
.close {
  padding: 0;
  border: none;
  cursor: pointer;
  display: grid;
  place-items: center;
}
.preview img {
  width: 104px;
  height: 104px;
  object-fit: cover;
  border-radius: 8px;
}
.remove,
.close {
  position: absolute;
  right: 3px;
  top: 3px;
  color: white;
  background: #000b;
  border-radius: 50%;
  width: 30px;
  height: 30px;
}
.remove i {
  font-size: 12px;
}
.close {
  width: 42px;
  height: 42px;
}
dialog {
  border: 0;
  padding: 0;
  background: transparent;
  max-width: 96vw;
  max-height: 95dvh;
  margin: auto;
}
dialog::backdrop {
  background: #000c;
}
dialog img {
  display: block;
  max-width: 96vw;
  max-height: 94dvh;
  object-fit: contain;
}
[role='alert'] {
  color: var(--lark-error);
}
@media (pointer: fine) {
  .camera {
    display: none;
  }
}
</style>
