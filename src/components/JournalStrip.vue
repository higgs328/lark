<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import JournalImage from './JournalImage.vue'
const props = defineProps<{ ids: string[]; selected?: string }>()
defineEmits<{ select: [id: string] }>()
const start = ref(0)
const count = 6
const end = computed(() => Math.max(0, props.ids.length - count))
watch(
  [() => props.selected, () => props.ids],
  () => {
    const index = props.ids.indexOf(props.selected ?? '')
    if (index < 0) start.value = Math.min(start.value, end.value)
    else if (index < start.value || index >= start.value + count)
      start.value = Math.min(end.value, Math.max(0, index - 2))
  },
  { immediate: true },
)
</script>
<template>
  <nav aria-label="Field photos" class="strip">
    <button
      v-if="end"
      aria-label="Earlier thumbnails"
      :disabled="!start"
      @click="start = Math.max(0, start - count)"
    >
      <i class="pi pi-chevron-left" />
    </button>
    <button
      v-for="(id, i) in ids.slice(start, start + count)"
      :key="id"
      class="frame"
      :aria-label="'Field photo ' + (start + i + 1) + ' of ' + ids.length"
      :aria-pressed="selected === id"
      @click="$emit('select', id)"
    >
      <JournalImage :id="id" />
    </button>
    <button
      v-if="end"
      aria-label="More thumbnails"
      :disabled="start >= end"
      @click="start = Math.min(end, start + count)"
    >
      <i class="pi pi-chevron-right" />
    </button>
  </nav>
</template>
<style scoped>
.strip {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 12px 14px;
  background: var(--lark-panel);
  border-top: 1px solid var(--lark-line);
}
button {
  min-width: 0;
  padding: 0;
  border: none;
  background: transparent;
  color: var(--lark-action);
  cursor: pointer;
  min-height: 36px;
}
button:disabled {
  opacity: 0.35;
}
.frame {
  width: clamp(60px, 8vw, 118px);
  aspect-ratio: 1.45;
  border-radius: 8px;
  overflow: hidden;
  background: var(--lark-page);
}
.frame :deep(img) {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.frame:hover {
  outline: 2px solid var(--lark-action);
}
.frame[aria-pressed='true'] {
  outline: 3px solid #cd9636;
  outline-offset: 2px;
}
</style>
