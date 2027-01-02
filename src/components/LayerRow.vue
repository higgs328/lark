<script setup lang="ts">
import { onMounted, onUnmounted, ref, useId, watch } from 'vue'
const props = defineProps<{ label: string; detail?: string; selected: boolean }>()
defineEmits<{ toggle: [] }>()
const popoverId = useId()
const copy = ref<HTMLElement>()
const info = ref<HTMLButtonElement>()
const clipped = ref(false)
let observer: ResizeObserver | undefined
function measure() {
  if (!copy.value) return
  const available = copy.value.clientWidth + (info.value?.offsetWidth ?? 0)
  clipped.value = Array.from(copy.value.children).some((line) => line.scrollWidth > available)
}
onMounted(() => {
  observer = new ResizeObserver(measure)
  if (copy.value) observer.observe(copy.value)
})
watch(() => [props.label, props.detail], measure, { flush: 'post' })
onUnmounted(() => observer?.disconnect())
</script>
<template>
  <li class="map-row">
    <button
      type="button"
      class="layer"
      :title="detail ? label + ' · ' + detail : label"
      :aria-pressed="selected"
      @click="$emit('toggle')"
    >
      <i :class="selected ? 'pi pi-check-circle' : 'pi pi-map'" aria-hidden="true" />
      <span ref="copy" class="copy">
        <span>{{ label }}</span>
        <small v-if="detail">{{ detail }}</small>
      </span>
    </button>
    <template v-if="clipped">
      <button
        ref="info"
        class="info"
        type="button"
        :popovertarget="popoverId"
        :aria-label="'Show full name for ' + label"
      >
        <i class="pi pi-info-circle" aria-hidden="true" />
      </button>
      <div :id="popoverId" popover="auto" class="full-name">
        <strong>{{ label }}</strong>
        <small v-if="detail">{{ detail }}</small>
      </div>
    </template>
    <slot />
  </li>
</template>
<style scoped>
.map-row,
.layer {
  display: flex;
  align-items: center;
}
.map-row + .map-row {
  border-top: 1px solid var(--lark-line);
}
.layer {
  flex: 1;
  min-width: 0;
  min-height: 44px;
  gap: 12px;
  padding: 9px 6px;
  background: none;
  border: 0;
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  color: inherit;
  text-align: left;
  cursor: pointer;
}
.layer:focus-visible {
  outline-offset: -3px;
}
.layer i {
  color: var(--lark-muted);
}
.layer[aria-pressed='true'],
.layer[aria-pressed='true'] i {
  color: var(--research-accent);
}
.copy {
  flex: 1;
  min-width: 0;
}
.copy > * {
  display: block;
  white-space: nowrap;
  text-overflow: ellipsis;
  overflow: hidden;
}
.info {
  display: none;
}
@media (any-pointer: coarse), (hover: none) {
  .info {
    display: grid;
    place-items: center;
    flex: 0 0 44px;
    height: 44px;
    color: var(--research-accent);
    background: none;
    border: 0;
  }
}
.full-name {
  margin: auto;
  width: min(340px, 85vw);
  padding: 18px;
  border: 1px solid var(--lark-line);
  border-radius: 12px;
  color: var(--map-control-ink);
  background: var(--lark-panel);
  box-shadow: 0 6px 24px #0003;
  overflow-wrap: anywhere;
}
.full-name::backdrop {
  background: #0003;
}
.full-name small,
.layer small {
  color: var(--lark-muted);
  line-height: 1.45;
  display: block;
  margin: 2px 0 0;
  font-weight: 400;
  font-size: 12px;
}
.map-row :deep(.p-button) {
  flex-shrink: 0;
}
</style>
