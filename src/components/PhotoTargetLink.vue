<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { getDistance } from 'ol/sphere'
import {
  PhMagnifyingGlass,
  PhMapTrifold,
  PhLink,
  PhPlus,
  PhCaretRight,
  PhX,
} from '@phosphor-icons/vue'
import type { ResearchTarget } from '@/services/research'
import type { Shot } from '@/services/journal'
const props = defineProps<{ photo: Shot; targets: ResearchTarget[] }>()
const emit = defineEmits<{ link: [id?: string]; open: []; pick: []; create: [] }>()
const name = defineModel<string>('name', { required: true })
const input = ref<HTMLInputElement>()
const creating = ref(false)
const linked = computed(() => props.targets.find((t) => t.id === props.photo.target))
const nearby = computed(() => {
  const location = props.photo.location
  if (!location || linked.value) return []
  return props.targets
    .map((target) => ({ target, metres: getDistance(location, target.location) }))
    .filter(({ metres }) => metres <= 500)
    .sort((a, b) => a.metres - b.metres)
    .slice(0, 3)
})
function change(event: Event) {
  const select = event.target as HTMLSelectElement
  emit('link', select.value)
  select.value = ''
}
async function toggleCreate() {
  creating.value = !creating.value
  if (!creating.value) name.value = ''
  else {
    await nextTick()
    input.value?.focus()
  }
}
</script>
<template>
  <section class="links" aria-label="Research target">
    <div class="heading">
      <strong>{{ linked ? 'Linked target' : 'Research target' }}</strong>
      <button v-if="linked" @click="emit('link')"><PhX :size="16" />Unlink</button>
      <button v-else-if="photo.location" @click="toggleCreate">
        <PhX v-if="creating" :size="16" /><PhPlus v-else :size="16" />{{
          creating ? 'Cancel' : 'New target'
        }}
      </button>
    </div>
    <form v-if="creating && !linked" @submit.prevent="emit('create')">
      <input
        ref="input"
        v-model="name"
        maxlength="100"
        placeholder="New target name"
        aria-label="New target name"
      />
      <button :disabled="!name.trim()">Create target</button>
    </form>
    <template v-else>
      <div v-if="linked" class="linked">
        <button class="target" @click="emit('open')" :aria-label="'Open ' + linked.name">
          <PhLink :size="18" weight="bold" /><span :title="linked.name"
            >{{ linked.name }}<small v-if="linked.place">{{ linked.place }}</small></span
          ><PhCaretRight :size="16" />
        </button>
      </div>
      <template v-else>
        <small v-if="nearby.length">Nearby · Tap to link</small>
        <button
          v-for="{ target, metres } in nearby"
          :key="target.id"
          class="target near-target"
          @click="emit('link', target.id)"
          :aria-label="'Link to ' + target.name"
        >
          <PhMagnifyingGlass :size="17" /><span :title="target.name"
            >{{ target.name
            }}<small
              >{{ Math.round(metres * 3.28084) }} ft{{
                target.place ? ' · ' + target.place : ''
              }}</small
            ></span
          ><PhLink :size="16" />
        </button>
      </template>
      <div v-if="targets.length" class="tools">
        <label
          ><PhLink :size="17" />{{ linked ? 'Change target' : 'All targets' }}
          <select aria-label="Choose a research target" @change="change">
            <option value="" disabled selected>Choose a target</option>
            <option v-for="target in targets" :key="target.id" :value="target.id">
              {{ target.name }}{{ target.place ? ' · ' + target.place : '' }}
            </option>
          </select>
        </label>
        <button @click="emit('pick')"><PhMapTrifold :size="17" />Pick on map</button>
      </div>
      <small v-else>Create a target at this photo’s location.</small>
    </template>
  </section>
</template>
<style scoped>
.links {
  border-block: 1px solid var(--lark-line);
  padding: 2px 0 12px;
}
.heading,
.linked,
.tools,
form,
button,
label {
  display: flex;
  align-items: center;
  gap: 8px;
}
.heading {
  min-height: 42px;
  justify-content: space-between;
}
button,
label {
  min-height: 42px;
  justify-content: center;
  background: none;
  border: 0;
  color: var(--lark-action);
  font: 600 13px system-ui;
  cursor: pointer;
  padding: 0 4px;
}
button:disabled {
  opacity: 0.45;
}
small {
  display: block;
  color: var(--lark-muted);
  font: 400 12px/1.5 system-ui;
}
.target {
  width: 100%;
  text-align: left;
  min-height: 48px;
  padding: 7px 5px;
  gap: 10px;
}
.target span {
  flex: 1;
  color: var(--map-control-ink);
  font-size: 14px;
  font-weight: 550;
}
.target,
.target span,
.target small {
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.target svg {
  flex: none;
}
.near-target + .near-target {
  border-top: 1px solid var(--lark-line);
}
.linked {
  padding: 2px 5px;
  border-left: 3px solid var(--lark-action);
  background: color-mix(in srgb, var(--lark-action) 9%, var(--lark-panel));
  border-radius: 9px;
}
.linked .target {
  flex: 1;
}
.tools {
  margin-top: 7px;
  background: var(--steel-surface);
  border-radius: 10px;
  gap: 0;
}
.tools > * {
  flex: 1;
  position: relative;
  color: var(--steel-ink);
  border-radius: 9px;
}
.tools label:after {
  content: '';
  position: absolute;
  right: 0;
  height: 20px;
  border-right: 1px solid var(--lark-line);
}
select {
  cursor: pointer;
  opacity: 0;
  position: absolute;
  inset: 0;
  width: 100%;
  font-size: 16px;
}
label:focus-within {
  outline: 2px solid var(--lark-action);
}
form input {
  flex: 1;
  min-width: 0;
  background: var(--steel-surface);
  border: 1px solid var(--lark-line);
  border-radius: 8px;
  padding: 10px;
  color: inherit;
  font-size: 16px;
}
button:hover,
label:hover {
  background: var(--map-control-hover);
}
</style>
