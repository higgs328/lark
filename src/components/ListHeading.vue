<script setup lang="ts">
defineProps<{ title: string }>()
</script>

<template>
  <div class="list-heading">
    <h4>{{ title }}</h4>
    <slot />
  </div>
</template>

<style scoped>
.list-heading {
  display: flex;
  align-items: center;
  color: var(--research-accent);
}
h4 {
  margin: 0 auto 0 0;
  font-size: 15px;
  font-weight: 650;
}
.list-heading :deep(.p-button) {
  flex-shrink: 0;
  min-height: 44px;
  padding: 0 8px;
  gap: 5px;
  font-size: 13px;
}
.list-heading :deep(.p-button-icon) {
  font-size: 14px;
}
.list-heading :deep([aria-pressed='true']) {
  background: var(--research-title-surface);
}
</style>
