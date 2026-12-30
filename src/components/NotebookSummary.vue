<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { PhBinoculars, PhCamera, PhFolder, PhMagnifyingGlass } from '@phosphor-icons/vue'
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
})
const times = new Intl.DateTimeFormat(undefined, {
  hour: 'numeric',
  minute: '2-digit',
})
const activity = computed(() => {
  const events = [
    { label: 'Modified', icon: 'pi-pencil', date: summary.value?.modified },
    { label: 'Exported', icon: 'pi-download', date: saved.value?.date },
    { label: 'Imported', icon: 'pi-upload', date: imported.value?.date },
  ].flatMap(({ label, icon, date }) => {
    if (!date) return []
    const stamp = Date.parse(date)
    if (!Number.isFinite(stamp)) return []
    return [{ label, icon, date, stamp, time: times.format(stamp) }]
  })
  const days = new Map<string, typeof events>()
  for (const event of events.sort((a, b) => b.stamp - a.stamp)) {
    const day = dates.format(event.stamp)
    days.set(day, [...(days.get(day) ?? []), event])
  }
  return days
})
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
const metrics = [
  { key: 'places', label: 'Places', icon: PhFolder },
  { key: 'targets', label: 'Targets', icon: PhMagnifyingGlass },
  { key: 'observations', label: 'Observations', icon: PhBinoculars },
  { key: 'photos', label: 'Photos', icon: PhCamera },
] as const
const revision = computed(() =>
  summary.value && !failed.value ? revisionLabel(summary.value.revision) : '',
)
defineExpose({
  revision,
  expanded,
  toggle: () => (expanded.value = !expanded.value),
})
</script>
<template>
  <p v-if="failed" role="status">Notebook details unavailable.</p>
  <div v-else-if="summary && expanded" class="notebook-summary">
    <div class="counts">
      <div v-for="metric in metrics" :key="metric.key">
        <component :is="metric.icon" :size="18" aria-hidden="true" />
        <b :class="{ empty: !summary[metric.key] }">{{ summary[metric.key] }}</b>
        {{ metric.label }}
      </div>
    </div>
    <div class="revision">
      <h4>Revision</h4>
      <code>{{ revision }}</code>
    </div>
    <div class="transfer" :class="{ changed }">
      <i :class="changed ? 'pi pi-circle-fill' : 'pi pi-check-circle'" aria-hidden="true" />
      {{ message }}
    </div>
    <div v-if="activity.size" class="activity">
      <div v-for="([day, events], index) in activity" :key="day">
        <div class="day">
          <h4 v-if="index === 0">Recent activity</h4>
          {{ day }}
        </div>
        <div v-for="event in events" :key="event.label" class="event">
          <i class="pi" :class="event.icon" aria-hidden="true" />
          {{ event.label }}
          <time :datetime="event.date">{{ event.time }}</time>
        </div>
      </div>
    </div>
    <p class="revision-note">
      Compare the revision code on both devices. Different codes mean the notebooks differ.
    </p>
  </div>
</template>
<style scoped>
.notebook-summary {
  padding-top: 12px;
  font-size: 13px;
  color: var(--lark-muted);
  font-variant-numeric: tabular-nums;
}
.counts {
  display: grid;
  grid-template-columns: 1fr 1fr minmax(max-content, 1.35fr) 1fr;
  gap: 4px;
  padding-bottom: 20px;
  border-bottom: 1px solid var(--lark-line);
  font-size: 12px;
}
.counts > div {
  display: grid;
  justify-items: center;
  gap: 5px;
}
.counts svg,
.event i {
  color: color-mix(in srgb, var(--research-accent) 45%, var(--lark-muted));
}
.counts b {
  font-size: 23px;
  font-weight: 600;
  line-height: 1.2;
  color: var(--map-control-ink);
}
.counts .empty {
  color: color-mix(in srgb, var(--lark-muted) 68%, var(--lark-panel));
}
.revision,
.transfer,
.day,
.event {
  display: flex;
  align-items: center;
  gap: 8px;
}
h4 {
  font-size: 15px;
  font-weight: 600;
  color: var(--map-control-ink);
  margin: 0 auto 0 0;
}
.revision {
  padding-top: 14px;
  gap: 0;
  color: var(--research-accent);
}
code {
  user-select: all;
  font: inherit;
  font-size: 15px;
  font-weight: 500;
  background: color-mix(in srgb, var(--research-accent) 7%, transparent);
  padding: 6px;
  border-radius: 6px;
}
.transfer {
  margin: 10px 0 18px;
  color: var(--research-accent);
  font-weight: 500;
}
.changed {
  color: light-dark(#895311, #edbc72);
}
.pi-circle-fill {
  font-size: 8px;
}
.activity {
  border-top: 1px solid var(--lark-line);
  padding-top: 8px;
}
.day {
  justify-content: flex-end;
  padding: 10px 0;
}
.event {
  min-height: 36px;
  color: var(--map-control-ink);
}
.event i {
  font-size: 13px;
}
time {
  margin-left: auto;
  color: var(--lark-muted);
}
.revision-note {
  font-size: 12px;
  line-height: 1.5;
  margin: 10px 0 4px;
}
</style>
