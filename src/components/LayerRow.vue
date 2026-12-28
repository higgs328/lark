<script setup lang="ts">
defineProps<{ label: string; detail?: string; selected: boolean }>()
defineEmits<{ toggle: [] }>()
</script>
<template>
  <li class="map-row">
    <button type="button" class="layer" :aria-pressed="selected" @click="$emit('toggle')">
      <i :class="selected ? 'pi pi-check-circle' : 'pi pi-map'" aria-hidden="true" />
      <span
        >{{ label }}<small v-if="detail">{{ detail }}</small></span
      >
    </button>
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
