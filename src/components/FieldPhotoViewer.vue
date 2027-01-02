<script setup lang="ts">
import { computed, ref } from 'vue'
import { PhArrowsOut, PhCaretLeft, PhCaretRight, PhX } from '@phosphor-icons/vue'
import JournalImage from './JournalImage.vue'

const props = defineProps<{ id: string; sequence: string[] }>()
const viewer = ref<HTMLDialogElement>()
const index = ref<number>()
const current = computed(() =>
  index.value === undefined ? undefined : props.sequence[index.value],
)

function expand() {
  index.value = props.sequence.indexOf(props.id)
  viewer.value?.showModal()
}
function step(delta: number) {
  const length = props.sequence.length
  if (index.value === undefined || length < 2) return
  index.value = (index.value + delta + length) % length
}
</script>

<template>
  <button type="button" class="preview" aria-label="View photo full screen" @click="expand">
    <JournalImage :id="id" class="large" />
    <span><PhArrowsOut :size="18" /></span>
  </button>
  <dialog
    ref="viewer"
    aria-label="Full screen field photo"
    @keydown.stop
    @keydown.left.prevent="step(-1)"
    @keydown.right.prevent="step(1)"
    @close="index = undefined"
  >
    <JournalImage v-if="current" :id="current" class="full" />
    <button type="button" class="close" aria-label="Close full screen" @click="viewer?.close()">
      <PhX :size="22" />
    </button>
    <nav v-if="index !== undefined && sequence.length > 1" aria-label="Browse photos">
      <button type="button" aria-label="Previous full screen photo" @click="step(-1)">
        <PhCaretLeft :size="21" />
      </button>
      <span aria-live="polite">{{ index + 1 }} of {{ sequence.length }}</span>
      <button type="button" aria-label="Next full screen photo" @click="step(1)">
        <PhCaretRight :size="21" />
      </button>
    </nav>
  </dialog>
</template>

<style scoped>
button {
  display: grid;
  place-items: center;
  border: 0;
  padding: 0;
  min-width: 44px;
  min-height: 44px;
  background: transparent;
  color: inherit;
  cursor: pointer;
}
.preview {
  position: relative;
  cursor: zoom-in;
  width: 100%;
}
.large {
  width: 100%;
  max-height: var(--photo-preview, 44dvh);
  object-fit: cover;
  border-radius: 8px;
}
.preview span,
.close,
nav {
  position: absolute;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 24px;
  background: rgb(0 0 0 / 68%);
  color: white;
}
.preview span {
  bottom: 8px;
  right: 8px;
  padding: 7px;
}
dialog {
  inset: 0;
  margin: 0;
  border: 0;
  padding: 0;
  width: 100%;
  max-width: none;
  height: 100dvh;
  max-height: none;
  background: #080a09;
  color: white;
  overflow: hidden;
  overscroll-behavior: contain;
}
dialog[open] {
  display: grid;
  place-items: center;
}
.full {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: contain;
}
.close {
  top: calc(12px + env(safe-area-inset-top));
  right: calc(12px + env(safe-area-inset-right));
}
nav {
  bottom: calc(12px + env(safe-area-inset-bottom));
  gap: 12px;
  font-variant-numeric: tabular-nums;
}
</style>
