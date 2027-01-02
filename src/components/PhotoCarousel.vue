<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'

const track = ref<HTMLElement>()
const strip = ref<HTMLElement>()
const previous = ref(false)
const next = ref(false)
let observer: ResizeObserver | undefined

function measure() {
  const el = track.value
  if (!el) return
  previous.value = el.scrollLeft > 1
  next.value = el.scrollLeft + el.clientWidth < el.scrollWidth - 1
}

function page(direction: number) {
  const el = track.value
  if (el) el.scrollBy({ left: direction * el.clientWidth })
}

onMounted(() => {
  observer = new ResizeObserver(measure)
  if (track.value) observer.observe(track.value)
  if (strip.value) observer.observe(strip.value)
})
onUnmounted(() => observer?.disconnect())
</script>
<template>
  <div class="carousel" role="group" aria-label="Field photos">
    <div
      ref="track"
      class="track"
      @scroll="measure"
      @keydown.left.prevent="page(-1)"
      @keydown.right.prevent="page(1)"
    >
      <div ref="strip" class="strip"><slot /></div>
    </div>
    <button v-if="previous" type="button" aria-label="Previous photos" @click="page(-1)">
      <i class="pi pi-chevron-left" />
    </button>
    <button v-if="next" type="button" class="next" aria-label="Next photos" @click="page(1)">
      <i class="pi pi-chevron-right" />
    </button>
  </div>
</template>
<style scoped>
.carousel {
  position: relative;
  contain: inline-size;
}
.track {
  overflow-x: auto;
  overscroll-behavior-x: contain;
  scroll-snap-type: x mandatory;
  scrollbar-width: none;
}
@media (prefers-reduced-motion: no-preference) {
  .track {
    scroll-behavior: smooth;
  }
}
.strip {
  display: flex;
  gap: 8px;
  width: max-content;
  padding: 3px;
}
.strip > :slotted(*) {
  scroll-snap-align: start;
}
.carousel > button {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  left: 0;
  width: 36px;
  height: 40px;
  border: 0;
  border-radius: 0 20px 20px 0;
  background: #142b29cc;
  color: white;
  cursor: pointer;
}
.carousel > button.next {
  left: auto;
  right: 0;
  border-radius: 20px 0 0 20px;
}
</style>
