<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { lastTransfer, notebookSummary, revisionLabel } from '@/services/larkFiles'

const props = defineProps<{ version: number }>()
const expanded = ref(false)
const summary = ref<Awaited<ReturnType<typeof notebookSummary>>>()
const saved = ref<ReturnType<typeof lastTransfer>>()
const imported = ref<ReturnType<typeof lastTransfer>>()
const failed = ref(false)

watch(
  () => props.version,
  async (_, __, onCleanup) => {
    let current = true
    onCleanup(() => (current = false))
    try {
      const details = await notebookSummary()
      if (!current) return
      summary.value = details
      saved.value = lastTransfer('export')
      imported.value = lastTransfer('import')
      failed.value = false
    } catch {
      if (current) failed.value = true
    }
  },
  { immediate: true },
)

const dates = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
})
function date(value?: string) {
  return value ? dates.format(new Date(value)) : '—'
}
const transfer = computed(() => {
  const last = saved.value
  const received = imported.value
  if (received && (!last || received.date > last.date)) return { kind: 'import', ...received }
  if (last) return { kind: 'export', ...last }
  return undefined
})
const changed = computed(() => summary.value?.revision !== transfer.value?.revision)
const message = computed(() => {
  const last = transfer.value
  if (summary.value?.empty && !last) return 'New notebook'
  if (!last) return 'Not yet exported'
  if (!changed.value) return last.kind === 'export' ? 'Matches last export' : 'Matches last import'
  return last.kind === 'export' ? 'Changes since last export' : 'Changes since last import'
})
defineExpose({
  revision: computed(() =>
    summary.value && !failed.value ? revisionLabel(summary.value.revision) : '',
  ),
  expanded,
  toggle: () => (expanded.value = !expanded.value),
})
</script>
<template>
  <p v-if="failed" role="status">Notebook details unavailable.</p>
  <div v-else-if="summary && expanded" class="notebook-summary">
    <span class="counts">
      <span
        ><b>{{ summary.places }}</b
        >Places</span
      >
      <span
        ><b>{{ summary.targets }}</b
        >Targets</span
      >
      <span
        ><b>{{ summary.observations }}</b
        >Observations</span
      >
      <span
        ><b>{{ summary.photos }}</b
        >Photos</span
      >
    </span>
    <span class="heading">
      <span class="transfer" :class="{ changed }">
        <i :class="changed ? 'pi pi-circle-fill' : 'pi pi-check'" aria-hidden="true" />
        {{ message }}
      </span>
    </span>
    <dl>
      <dt>Last modified</dt>
      <dd>{{ date(summary.modified) }}</dd>
      <dt>Last export</dt>
      <dd>{{ date(saved?.date) }}</dd>
      <dt>Last import</dt>
      <dd>{{ date(imported?.date) }}</dd>
    </dl>
    <p class="revision-note">
      Compare the revision code on both devices. Different codes mean the notebooks differ.
    </p>
  </div>
</template>
<style scoped>
.notebook-summary {
  font-size: 13px;
  color: var(--lark-muted);
}
.heading,
.transfer {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--research-accent);
  font-weight: 600;
}
.counts {
  display: grid;
  grid-template-columns: 1fr 1fr 1.45fr 1fr;
  text-align: center;
  font-size: 12px;
}
.counts span {
  display: grid;
  gap: 3px;
}
.counts span + span {
  border-left: 1px solid var(--lark-line);
}
.counts b {
  color: var(--map-control-ink);
  font-family: inherit;
  font-size: 16px;
  font-weight: 600;
  line-height: 1.2;
  font-variant-numeric: tabular-nums;
}
.heading {
  min-height: 40px;
  font-size: 12px;
}
.changed {
  color: light-dark(#895311, #edbc72);
}
.pi-circle-fill {
  font-size: 8px;
}
dl {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 8px;
}
dd {
  margin: 0;
  text-align: right;
  font-variant-numeric: tabular-nums;
  color: var(--map-control-ink);
}
.revision-note {
  font-size: 12px;
}
p {
  line-height: 1.5;
  margin: 6px 0;
}
</style>
