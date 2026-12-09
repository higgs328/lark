<script setup lang="ts">
import { ref } from 'vue'
import Button from 'primevue/button'
import MapCanvas from '@/components/MapCanvas.vue'

const baseUrl = import.meta.env.BASE_URL

const sidebarOpen = ref(false)

function toggleSidebar() {
  sidebarOpen.value = !sidebarOpen.value
}
</script>

<template>
  <div class="app-shell">
    <header class="app-header">
      <img :src="`${baseUrl}branding/logo.png`" alt="Lark" class="app-logo" />

      <span class="app-title">Lark</span>
    </header>

    <main class="app-content" @keydown.esc="sidebarOpen = false">
      <div v-if="sidebarOpen" class="sidebar-backdrop" @click="sidebarOpen = false"></div>

      <section class="app-map">
        <MapCanvas :layers-open="sidebarOpen" @toggle-layers="toggleSidebar" />
      </section>

      <aside v-show="sidebarOpen" id="map-layers" class="app-sidebar" aria-label="Map layers">
        <div class="sidebar-header">
          <h2>Layers</h2>

          <Button
            icon="pi pi-times"
            severity="secondary"
            text
            rounded
            aria-label="Close layers panel"
            @click="sidebarOpen = false"
          />
        </div>
        <p>No overlays added.</p>
      </aside>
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
  background: var(--lark-forest);
  color: var(--lark-parchment);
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
  position: relative;
}

.app-sidebar {
  width: 280px;
  flex-shrink: 0;
  padding: 16px;
  background: var(--lark-parchment);
  color: var(--lark-charcoal);
  border-left: 1px solid #d7d5ca;
  overflow-y: auto;
}

.sidebar-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.sidebar-header h2 {
  margin: 0;
  font-size: 16px;
}

.app-map {
  flex: 1;
  min-width: 0;
  min-height: 0;
  position: relative;
}

.sidebar-backdrop {
  display: none;
}

/* Mobile layout */
@media (max-width: 767px) {
  .app-sidebar {
    position: absolute;
    inset: auto 8px max(8px, env(safe-area-inset-bottom));
    width: auto;
    border: 0;
    border-radius: 16px;
    z-index: 20;
    box-shadow: 4px 0 16px rgb(0 0 0 / 15%);
  }

  .sidebar-backdrop {
    display: block;
    position: absolute;
    inset: 0;
    background: rgb(0 0 0 / 30%);
    z-index: 10;
  }
}

/* iOS PWA blur fix */
@media (display-mode: standalone) {
  .app-header {
    position: sticky;
    top: 0;
    width: 100%;
    z-index: 100;
  }
}
</style>
