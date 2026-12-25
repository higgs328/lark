<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref, watch } from 'vue'
import { PhX } from '@phosphor-icons/vue'

const props = defineProps<{ open: boolean; title: string; headingId: string }>()
const emit = defineEmits<{ close: []; resize: [height: number] }>()

const panel = ref<HTMLElement>()
defineExpose({ panel })
const expanded = ref(false)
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
  if ((event.target as Element).closest('.panel-close')) return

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

  if (delta <= -48) expanded.value = true
  if (delta >= 48) {
    if (expanded.value) expanded.value = false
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
      :class="{ 'is-expanded': expanded, 'is-dragging': dragging }"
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
.map-panel {
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
  color: var(--map-control-ink);
}

.panel-header {
  position: relative;
  flex-shrink: 0;
  background: color-mix(in srgb, var(--lark-panel) 86%, transparent);
  border-bottom: 1px solid var(--lark-line);
  backdrop-filter: blur(14px);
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

@media (display-mode: standalone), (prefers-reduced-transparency: reduce) {
  .panel-header {
    background: var(--lark-panel);
    backdrop-filter: none;
  }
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
