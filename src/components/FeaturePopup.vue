<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { PhX } from '@phosphor-icons/vue'
import { researchLayers } from '@/config/researchLayers'
import {
  identifyFeature,
  type FeatureSelection,
  type FeatureDetails,
} from '@/services/featureDetails'

const props = defineProps<{ selection: FeatureSelection }>()
const emit = defineEmits<{ close: []; empty: [] }>()
const info = ref<FeatureDetails>()
const message = ref('')
const failed = ref(false)
const attempt = ref(0)
const layer = computed(() => researchLayers[props.selection.layer])

watch(
  [() => props.selection, attempt],
  async ([selected], _, cleanup) => {
    const controller = new AbortController()
    cleanup(() => controller.abort())
    info.value = undefined
    failed.value = false
    message.value = 'Looking up this location…'
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(12000)])
    try {
      const result = await identifyFeature(selected, signal)
      signal.throwIfAborted()
      if (!result) return emit('empty')
      info.value = result
      message.value = ''
    } catch {
      if (controller.signal.aborted) return
      failed.value = true
      message.value = signal.aborted ? 'Lookup timed out.' : 'Could not load details.'
    }
  },
  { immediate: true },
)
</script>

<template>
  <span
    class="point"
    aria-hidden="true"
    :style="{ left: selection.x + '%', top: selection.y + '%' }"
  ></span>
  <aside class="feature-popup" :class="{ above: selection.y > 50 }" aria-labelledby="feature-title">
    <header>
      <strong id="feature-title">{{ layer.label }}</strong>
      <button type="button" aria-label="Close feature details" @click="$emit('close')">
        <PhX :size="18" />
      </button>
    </header>
    <div aria-live="polite">
      <p v-if="message">
        {{ message }} <button v-if="failed" type="button" @click="attempt++">Retry</button>
      </p>
      <template v-if="info">
        <h3>
          <span v-if="info.code">{{ info.code }}</span
          >{{ info.name }}
        </h3>
        <dl>
          <template v-for="(value, label) in info.fields" :key="label">
            <dt v-if="value">{{ label }}</dt>
            <dd v-if="value">{{ value }}</dd>
          </template>
        </dl>
        <a :href="info.link || layer.information" target="_blank" rel="noopener noreferrer">{{
          info.link ? 'USGS unit description' : layer.attribution
        }}</a>
      </template>
    </div>
  </aside>
</template>

<style scoped>
.point {
  position: absolute;
  z-index: 4;
  transform: translate(-50%, -50%);
  width: 15px;
  height: 15px;
  background: #174b39;
  border: 3px solid white;
  border-radius: 50%;
  box-shadow: 0 1px 5px #0009;
  pointer-events: none;
}
.feature-popup {
  position: absolute;
  z-index: 8;
  left: 12px;
  bottom: calc(58px + var(--app-safe-bottom));
  width: min(340px, calc(100% - 88px));
  max-height: calc(50% - 72px - var(--app-safe-bottom));
  overflow: auto;
  overscroll-behavior: contain;
  border: 1px solid var(--lark-line);
  border-radius: 14px;
  background: var(--lark-panel);
  color: var(--map-control-ink);
  box-shadow: var(--map-control-shadow);
  font-size: 13px;
}
.above {
  top: calc(68px + var(--map-header-offset, 0px));
  bottom: auto;
  max-height: calc(50% - 80px - var(--map-header-offset, 0px));
}
header {
  position: sticky;
  top: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-left: 14px;
  background: var(--lark-panel);
  border-bottom: 1px solid var(--lark-line);
}
button {
  min-width: 44px;
  min-height: 44px;
  border: none;
  background: transparent;
  cursor: pointer;
  color: var(--lark-action);
}
.feature-popup > div {
  padding: 12px 14px;
}
h3,
p,
dl,
dd {
  margin: 0;
}
h3 {
  font-size: 15px;
  line-height: 1.4;
}
h3 span {
  color: var(--lark-action);
  margin-right: 8px;
}
dl {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 6px 12px;
  margin: 12px 0;
}
dd {
  text-align: right;
  font-weight: 600;
  overflow-wrap: anywhere;
}
a {
  color: var(--lark-action);
}
@media (max-height: 520px) {
  .feature-popup,
  .above {
    top: calc(8px + var(--map-header-offset, 0px));
    bottom: auto;
    left: auto;
    right: 72px;
    max-height: calc(100% - 24px - var(--map-header-offset, 0px) - var(--app-safe-bottom));
    width: min(300px, 45%);
  }
}
</style>
