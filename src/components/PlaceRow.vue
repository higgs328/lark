<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue'

const props = defineProps<{
  label: string
  detail?: string
  open: boolean
}>()
defineEmits<{ toggle: [] }>()
const name = ref<HTMLElement>()
const clipped = ref(false)
let observer: ResizeObserver | undefined
function measure() {
  clipped.value = !!name.value && name.value.scrollWidth > name.value.clientWidth
}
onMounted(() => {
  observer = new ResizeObserver(measure)
  if (name.value) observer.observe(name.value)
})
watch(() => props.label, measure, { flush: 'post' })
onUnmounted(() => observer?.disconnect())
</script>
<template>
  <div class="heading">
    <button
      type="button"
      class="layer"
      :title="label"
      :aria-expanded="open"
      @click="$emit('toggle')"
    >
      <span ref="name">{{ label }}</span>
    </button>
  </div>
  <div v-if="open" class="actions">
    <strong v-if="clipped">{{ label }}</strong>
    <small v-if="detail">{{ detail }}</small>

    <slot />
  </div>
</template>
<style scoped>
.heading,
.actions {
  display: flex;
  align-items: center;
}
.heading button {
  min-height: 44px;
  background: none;
  border: 0;
  color: inherit;
  cursor: pointer;
  font: 600 14px system-ui;
}
.heading button:hover {
  background: var(--map-control-hover);
}
.heading .layer {
  flex: 1;
  min-width: 0;
  text-align: left;
  padding: 0 10px;
  color: color-mix(in srgb, var(--place, currentColor) 25%, var(--map-control-ink));
}
.layer span {
  display: block;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.actions {
  padding: 0 6px 6px;
  flex-wrap: wrap;
  gap: 2px;
}
.actions strong {
  flex-basis: 100%;
  font-size: 13px;
  overflow-wrap: anywhere;
  padding: 4px;
}
.actions small {
  margin-right: auto;
  padding: 0 4px;
  font-size: 12px;
  color: var(--lark-muted);
}
.actions :deep(.p-button) {
  min-height: 42px;
  padding: 6px 8px;
  font-size: 13px;
}
</style>
