<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref, watch } from 'vue'
import { PhX } from '@phosphor-icons/vue'

const props = defineProps<{ open: boolean; journal?: boolean; title: string; headingId: string }>()
const emit = defineEmits<{ close: []; resize: [height: number] }>()

const panel = ref<HTMLElement>()

const expanded = ref(false)
const compact = ref(false)
watch(
  () => props.journal,
  () => {
    expanded.value = false
    compact.value = false
  },
)
function toggleSize() {
  compact.value = false
  expanded.value = !expanded.value
}
defineExpose({
  panel,
  restore: () => {
    compact.value = false
    expanded.value = false
  },
})
const dragOffset = ref(0)
const dragging = ref(false)
let observer: ResizeObserver | undefined
let gesture: { pointer: number; x: number; y: number } | undefined

watch(
  () => props.open,
  (open) => {
    if (open) return
    expanded.value = false
    resetDrag()
  },
)

onMounted(() => {
  if (!panel.value) return
  observer = new ResizeObserver(() => emit('resize', panel.value?.offsetHeight ?? 0))
  observer.observe(panel.value, { box: 'border-box' })
})

onBeforeUnmount(() => observer?.disconnect())

function resetDrag() {
  gesture = undefined
  dragging.value = false
  dragOffset.value = 0
}

function startSwipe(event: PointerEvent) {
  if (
    event.pointerType !== 'touch' ||
    !event.isPrimary ||
    !matchMedia('(max-width: 767px)').matches
  )
    return
  if ((event.target as Element).closest('button')) return

  gesture = { pointer: event.pointerId, x: event.clientX, y: event.clientY }
}

function moveSwipe(event: PointerEvent) {
  if (gesture?.pointer !== event.pointerId) return
  const delta = event.clientY - gesture.y
  if (!dragging.value) {
    if (Math.abs(delta) < 10 || Math.abs(delta) < Math.abs(event.clientX - gesture.x)) return
    dragging.value = true
    const header = event.currentTarget as HTMLElement
    header.setPointerCapture(event.pointerId)
  }
  dragOffset.value = delta
}

function finishSwipe(event: PointerEvent) {
  if (event.type === 'lostpointercapture' && event.target !== event.currentTarget) return
  if (gesture?.pointer !== event.pointerId) return
  const delta = dragOffset.value
  resetDrag()
  if (event.type !== 'pointerup') return

  if (delta <= -48) {
    if (compact.value) compact.value = false
    else expanded.value = true
  }
  if (delta >= 48) {
    if (expanded.value) expanded.value = false
    else if (props.journal && !compact.value) compact.value = true
    else emit('close')
  }
}
</script>

<template>
  <Transition name="map-panel">
    <aside
      v-show="open"
      ref="panel"
      class="map-panel"
      :class="{
        'journal-panel': journal,
        compact: compact,
        'is-expanded': expanded,
        'is-dragging': dragging,
      }"
      :style="{ '--panel-drag': Math.max(0, dragOffset) + 'px' }"
      :aria-labelledby="headingId"
    >
      <header
        class="panel-header"
        @pointerdown="startSwipe"
        @pointermove="moveSwipe"
        @pointerup="finishSwipe"
        @pointercancel="finishSwipe"
        @lostpointercapture="finishSwipe"
      >
        <div class="panel-title">
          <h2 :id="headingId">{{ title }}</h2>
          <button
            v-if="journal"
            class="panel-close size"
            :aria-label="expanded ? 'Restore journal' : 'Expand journal'"
            @click="toggleSize"
          >
            <i :class="expanded ? 'pi pi-window-minimize' : 'pi pi-expand'" />
          </button>
          <button
            type="button"
            class="panel-close"
            :aria-label="'Close ' + title.toLowerCase() + ' panel'"
            @click="emit('close')"
          >
            <PhX :size="18" aria-hidden="true" />
          </button>
        </div>
      </header>
      <div class="panel-content"><slot /></div>
    </aside>
  </Transition>
</template>

<style scoped>
.size {
  margin-left: auto;
}
@media (min-width: 768px) {
  .map-panel.journal-panel.is-expanded {
    width: min(57vw, 920px);
  }
}
.map-panel {
  padding-bottom: var(--app-safe-bottom);
  background: var(--lark-panel);
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
  color: var(--map-control-ink);
}

.panel-header {
  position: relative;
  flex-shrink: 0;
  background: var(--lark-panel);
  border-bottom: 1px solid var(--lark-line);
}

.panel-title {
  min-height: 44px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 0 8px 0 16px;
}

.panel-title h2 {
  margin: 0;
  font:
    700 20px / 1.2 Georgia,
    'Times New Roman',
    serif;
}

.panel-close {
  display: grid;
  place-items: center;
  border: 0;
  background: transparent;
  color: inherit;
  cursor: pointer;
}

.panel-close {
  width: 44px;
  height: 44px;
  border-radius: 8px;
}

.panel-close:hover {
  background: var(--map-control-hover);
}

.panel-header button:focus-visible {
  outline: 2px solid var(--map-control-ink);
  outline-offset: -2px;
}

.panel-content {
  flex: 1 1 auto;
  min-height: 0;
  background: var(--lark-panel);
  overflow-y: auto;
  overscroll-behavior-y: contain;
  padding: 16px;
}

@media (max-width: 767px) {
  .map-panel {
    position: absolute;
    inset: auto 0 0;
    width: auto;
    max-height: min(57%, calc(100% - var(--map-header-offset, 0px) - var(--map-panel-peek, 12px)));
    border-radius: 16px 16px 0 0;
    box-shadow: var(--map-control-shadow);
    transform: translateY(var(--panel-drag));
    transition: transform var(--map-chrome-slide) ease;
  }

  .map-panel.is-expanded {
    height: min(86%, calc(100% - var(--map-header-offset, 0px) - var(--map-panel-peek, 12px)));
    max-height: none;
  }

  .journal-panel:not(.is-expanded) {
    --photo-preview: 22dvh;
    height: 55%;
    max-height: calc(100% - var(--map-header-offset) - 60px);
  }
  .journal-panel.is-expanded {
    --photo-preview: 52dvh;
    height: calc(100% - var(--map-header-offset));
  }
  .journal-panel.compact {
    height: 60px;
  }
  .compact .panel-content {
    visibility: hidden;
  }
  .map-panel.is-dragging {
    transition: none;
  }

  .panel-header {
    touch-action: none;
    user-select: none;
  }

  .map-panel-enter-active {
    transition-duration: var(--map-panel-enter-duration, var(--map-chrome-slide));
    transition-timing-function: cubic-bezier(0.22, 1, 0.36, 1);
  }

  .map-panel-enter-from,
  .map-panel-leave-to {
    transform: translateY(100%);
  }

  .map-panel-leave-active {
    pointer-events: none;
  }
}
</style>
