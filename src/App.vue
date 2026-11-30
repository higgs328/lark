<script setup lang="ts">
import MapCanvas from '@/components/MapCanvas.vue'
const baseUrl = import.meta.env.BASE_URL
</script>

<template>
  <div class="app-shell">
    <header class="app-header">
      <img
        :src="`${baseUrl}branding/logo.png`"
        alt="Lark"
        class="app-logo"
      />
      <span class="app-title">Lark</span>
    </header>

    <main class="app-content">
      <aside class="app-sidebar">
        <h3>Layers</h3>
      </aside>

      <section class="app-map">
        <MapCanvas />
      </section>
    </main>
  </div>
</template>

<style scoped>
.app-shell {
  display: flex;
  flex-direction: column;
  height: 100dvh;
  overflow: hidden;
}

.app-header {
  display: flex;
  align-items: center;
  gap: 12px;
  height: 56px;
  flex-shrink: 0;
  padding: 0 16px;
  background: #243d32;
  color: #f3efe4;
}

.app-logo {
  width: 36px;
  height: 36px;
  object-fit: contain;
  border-radius: 6px;
}

.app-title {
  font-size: 22px;
  font-weight: 600;
}

.app-content {
  display: flex;
  flex: 1;
  min-height: 0;
}

.app-sidebar {
  width: 280px;
  flex-shrink: 0;
  padding: 16px;
  background: #f3efe4;
  color: #242825;
  border-right: 1px solid #d7d5ca;
  overflow-y: auto;
}

.app-map {
  flex: 1;
  min-width: 0;
  min-height: 0;
  position: relative;
}
</style>