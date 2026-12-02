<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from 'vue'
import Button from 'primevue/button'
import MapCanvas from '@/components/MapCanvas.vue'

const baseUrl = import.meta.env.BASE_URL

const desktopQuery = window.matchMedia('(min-width: 768px)')
const sidebarOpen = ref(desktopQuery.matches)

function handleViewportChange(event: MediaQueryListEvent) {
  sidebarOpen.value = event.matches
}

onMounted(() => {
  desktopQuery.addEventListener('change', handleViewportChange)
})

onBeforeUnmount(() => {
  desktopQuery.removeEventListener('change', handleViewportChange)
})

function toggleSidebar() {
  sidebarOpen.value = !sidebarOpen.value
}
</script>

<template>
  <div class="app-shell">
    <header class="app-header">
      <Button
        icon="pi pi-bars"
        severity="secondary"
        text
        class="sidebar-toggle"
        aria-label="Toggle layers panel"
        :aria-expanded="sidebarOpen"
        @click="toggleSidebar"
      />

      <img
        :src="`${baseUrl}branding/logo.png`"
        alt="Lark"
        class="app-logo"
      />

      <span class="app-title">Lark</span>
    </header>

    <main class="app-content">
      <div
        v-if="sidebarOpen"
        class="sidebar-backdrop"
        @click="sidebarOpen = false"
      ></div>

      <aside v-show="sidebarOpen" class="app-sidebar">
        <div class="sidebar-header">
          <h3>Layers</h3>

          <Button
            icon="pi pi-times"
            severity="secondary"
            text
            rounded
            aria-label="Close layers panel"
            @click="sidebarOpen = false"
          />
        </div>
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
  padding: 0 16px;
  flex-shrink: 0;
  padding: 0 16px;
  background: var(--lark-forest);
  color: var(--lark-parchment);
}

.sidebar-toggle {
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
  border-right: 1px solid #d7d5ca;
  overflow-y: auto;
}

.sidebar-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.sidebar-header h3 {
  margin: 0;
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
    top: 0;
    bottom: 0;
    left: 0;
    width: min(280px, 85%);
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
    background: #000;
    position: sticky;
    top: 0;
    width: 100%;
    z-index: 100;
  }
}
</style>