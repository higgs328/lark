import { computed, ref, shallowRef, onBeforeUnmount } from 'vue'
import { getDistance } from 'ol/sphere'
import { trips, saveEntry, type Trip, type Sample } from '@/services/journal'
import type { Fix } from '@/services/fieldPhoto'

export function useExploration() {
  const running = ref('')
  const current = computed(
    () =>
      trips.value.find((t) => t.id === running.value && !t.end) ?? trips.value.find((t) => !t.end),
  )
  const recording = computed(() => !!running.value && current.value?.id === running.value)
  const fix = shallowRef<Fix>()
  const error = ref('')
  const now = ref(Date.now())
  let since = 0
  let split = true
  const elapsed = computed(
    () => (current.value?.elapsed ?? 0) + (recording.value ? Math.max(0, now.value - since) : 0),
  )
  const timer = window.setInterval(() => {
    if (recording.value) now.value = Date.now()
  }, 1000)
  function commit(trip: Trip) {
    try {
      saveEntry(trip)
      since = now.value
      error.value = ''
      return true
    } catch {
      running.value = ''
      error.value =
        'Recording paused. Check device storage or reload if another tab edited this outing.'
      return false
    }
  }
  function resume() {
    if (!current.value || recording.value) return
    split = true
    since = now.value = Date.now()
    running.value = current.value.id
    error.value = ''
  }
  function linkTarget(id: string) {
    const trip = current.value
    if (!trip || !recording.value) return
    now.value = Date.now()
    commit({ ...trip, elapsed: elapsed.value, targets: [...(trip.targets ?? []), id] })
  }
  function start() {
    if (current.value) return
    const start = Date.now()
    const date = new Date(start)
    if (
      commit({
        id: crypto.randomUUID(),
        kind: 'trip',
        start,
        updatedAt: date.toISOString(),
        name: 'Exploration · ' + date.toLocaleDateString(),
        note: '',
        elapsed: 0,
        segments: [],
      })
    ) {
      resume()
      // Record a fresh foreground position even if the phone stays still.
      if (fix.value && start - fix.value.time < 10000) receive({ ...fix.value, time: start })
    }
  }
  function checkpoint(end = false) {
    const t = current.value
    if (!t) return
    now.value = Date.now()
    const saved = commit({ ...t, elapsed: elapsed.value, end: end ? now.value : undefined })
    if (end) running.value = ''
    return saved
  }
  function pause() {
    if (recording.value) checkpoint()
    running.value = ''
  }
  function receive(next: Fix) {
    fix.value = next
    const trip = current.value
    if (!recording.value || !trip || document.hidden || next.accuracy > 50) return
    const segment = trip.segments.at(-1)
    const last = segment?.at(-1)
    if (last && next.time - last[2] > 60000) split = true
    if (last && !split) {
      const distance = getDistance([last[0], last[1]], next.location)
      if (distance < Math.max(4, next.accuracy / 2)) return
    }
    const point: Sample = [
      Number(next.location[0].toFixed(6)),
      Number(next.location[1].toFixed(6)),
      next.time,
      next.altitude == null ? null : Math.round(next.altitude),
    ]
    const segments = trip.segments.slice()
    if (!segment || split) segments.push([point])
    else segments[segments.length - 1] = [...segment, point]
    now.value = next.time
    if (commit({ ...trip, elapsed: elapsed.value, segments })) split = false
  }
  function interrupt() {
    fix.value = undefined
    split = true
    if (recording.value) checkpoint()
  }
  function visibility() {
    if (document.hidden) interrupt()
  }
  document.addEventListener('visibilitychange', visibility)
  window.addEventListener('pagehide', interrupt)
  onBeforeUnmount(() => {
    pause()
    window.clearInterval(timer)
    document.removeEventListener('visibilitychange', visibility)
    window.removeEventListener('pagehide', interrupt)
  })
  return {
    current,
    recording,
    fix,
    error,
    elapsed,
    start,
    linkTarget,
    pause,
    resume,
    finish: () => checkpoint(true),
    receive,
    interrupt,
  }
}
export type Exploration = ReturnType<typeof useExploration>
