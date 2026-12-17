<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { PhMoon, PhSun } from '@phosphor-icons/vue'
import Button from 'primevue/button'
import MapCanvas from '@/components/MapCanvas.vue'

const baseUrl = import.meta.env.BASE_URL

const sidebarOpen = ref(false)
const mapControlsIdle = ref(false)
const systemAppearance = window.matchMedia('(prefers-color-scheme: dark)')
const systemDark = ref(systemAppearance.matches)
const appearanceKey = 'lark-appearance'
const appearance = ref<'light' | 'dark'>()

try {
  const saved = window.localStorage.getItem(appearanceKey)
  if (saved === 'light' || saved === 'dark') appearance.value = saved
} catch {
  // The appearance control still works when browser storage is unavailable.
}

const isDark = computed(() => (appearance.value ? appearance.value === 'dark' : systemDark.value))
const appearanceLabel = computed(() =>
  isDark.value ? 'Switch to light mode' : 'Switch to dark mode',
)

watch(
  isDark,
  (dark) => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    const color = getComputedStyle(document.documentElement).getPropertyValue('--lark-header').trim()
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color)
  },
  { immediate: true },
)

function syncSystemAppearance(event: MediaQueryListEvent) {
  systemDark.value = event.matches
}

onMounted(() => systemAppearance.addEventListener('change', syncSystemAppearance))
onUnmounted(() => systemAppearance.removeEventListener('change', syncSystemAppearance))

function toggleAppearance() {
  appearance.value = isDark.value ? 'light' : 'dark'
  try {
    window.localStorage.setItem(appearanceKey, appearance.value)
  } catch {
    // Keep the in-memory choice for this session.
  }
}

function toggleSidebar() {
  sidebarOpen.value = !sidebarOpen.value
}
</script>

<template>
  <div class="app-shell" :class="{ 'map-controls-idle': mapControlsIdle }">
    <header class="app-header">
      <img :src="`${baseUrl}branding/logo.png`" alt="" class="app-logo" />

      <span class="app-title">Lark</span>
      <Button
        class="appearance-toggle"
        severity="secondary"
        text
        :aria-label="appearanceLabel"
        :title="appearanceLabel"
        @click="toggleAppearance"
      >
        <PhSun v-if="isDark" :size="20" aria-hidden="true" />
        <PhMoon v-else :size="20" aria-hidden="true" />
      </Button>
    </header>

    <main class="app-content" @keydown.esc="sidebarOpen = false">
      <div v-if="sidebarOpen" class="sidebar-backdrop" @click="sidebarOpen = false"></div>

      <section class="app-map">
        <MapCanvas
          :layers-open="sidebarOpen"
          @toggle-layers="toggleSidebar"
          @controls-idle-change="mapControlsIdle = $event"
        />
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
  --map-header-height: 56px;
  --map-control-inset: 12px;
  --map-control-width: 48px;
  --map-chrome-slide: 240ms;
  display: flex;
  flex-direction: column;
  height: 100dvh;
  overflow: hidden;
}

.app-header {
  display: flex;
  align-items: center;
  gap: 12px;
  height: var(--map-header-height);
  flex-shrink: 0;
  padding: 0 var(--map-control-inset) 0 16px;
  background: var(--lark-header);
  color: var(--lark-header-ink);
  border-bottom: 1px solid var(--lark-header-accent);
}

.app-logo {
  width: 34px;
  height: 34px;
  object-fit: contain;
  border-radius: 6px;
}

.app-title {
  font-family: Georgia, 'Times New Roman', serif;
  font-size: 26px;
  font-weight: 700;
  letter-spacing: -0.025em;
  line-height: 1;
}

.app-header .appearance-toggle {
  margin-left: auto;
  width: var(--map-control-width);
  height: 44px;
  padding: 0;
  color: var(--lark-header-accent);
}

.app-header .appearance-toggle:hover {
  background: rgb(255 255 255 / 10%);
  color: var(--lark-header-ink);
}

.app-header .appearance-toggle:focus-visible {
  outline: 2px solid var(--lark-header-accent);
  outline-offset: -2px;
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
  background: var(--lark-panel);
  color: var(--map-control-ink);
  border-left: 1px solid var(--lark-line);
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
  .app-shell {
    --map-header-offset: var(--map-header-height);
    position: relative;
  }

  .app-header {
    position: absolute;
    inset: 0 0 auto;
    z-index: 30;
    transition:
      transform var(--map-chrome-slide) ease,
      visibility 0s;
  }

  .app-shell.map-controls-idle:not(:has(:focus-visible)) .app-header {
    transform: translateY(-100%);
    visibility: hidden;
    transition-delay: 0s, var(--map-chrome-slide);
  }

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
@media (min-width: 768px) and (display-mode: standalone) {
  .app-header {
    position: sticky;
    top: 0;
    width: 100%;
    z-index: 100;
  }
}
@media (prefers-reduced-motion: reduce) {
  .app-shell {
    --map-chrome-slide: 0ms;
  }
}
</style>
