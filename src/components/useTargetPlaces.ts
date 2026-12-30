import { computed, ref, type Ref } from 'vue'
import {
  placesKey,
  storedPlaces,
  writeNotebook,
  targetPrefix,
  type ResearchTarget,
} from '@/services/research'
import { palette, placeColors, targetTags } from '@/config/targetAppearance'

export function useTargetPlaces(targets: Ref<ResearchTarget[]>) {
  const filter = ref('')
  const allTags = computed(() => {
    const names = new Map<string, string>()
    for (const target of targets.value) {
      for (const tag of targetTags(target)) names.set(tag.toLowerCase(), tag)
    }
    return [...names.values()].sort((a, b) => a.localeCompare(b))
  })
  const hidden = ref(new Set<string>())
  const expandedPlaces = ref(new Set<string>())
  const lastPlace = ref('')
  const menu = ref<string>()
  let snapshot: string | null = null
  const savedPlaces = ref(new Map<string, string>())
  function loadPlaces() {
    const raw = localStorage.getItem(placesKey)
    const colors = new Map<string, string>()
    for (const entry of storedPlaces(raw)) {
      if (!entry.deletedAt)
        colors.set(entry.name, entry.color && palette.includes(entry.color) ? entry.color : '')
    }
    snapshot = raw
    savedPlaces.value = colors
  }
  const places = computed(() =>
    [...new Set([...savedPlaces.value.keys(), ...targets.value.map((t) => t.place ?? '')])].sort(
      (a, b) => (a && b ? a.localeCompare(b) : a ? -1 : 1),
    ),
  )
  const colors = computed(() => {
    const map = new Map(savedPlaces.value)
    for (const t of targets.value) {
      if (t.place && !map.get(t.place) && t.placeColor && palette.includes(t.placeColor))
        map.set(t.place, t.placeColor)
    }
    for (const name of places.value) {
      if (name && !map.get(name)) map.set(name, availableColor(map))
    }
    return map
  })
  function availableColor(map: Map<string, string>) {
    const used = new Set(map.values())
    return palette.find((color) => !used.has(color)) ?? palette[map.size % palette.length]!
  }
  function colorFor(name: string) {
    return colors.value.get(name) || placeColors.Slate
  }
  const groups = computed(() => {
    const matches = new Map<string, ResearchTarget[]>()
    for (const t of targets.value) {
      if (
        filter.value &&
        !targetTags(t).some((tag) => tag.toLowerCase() === filter.value.toLowerCase())
      )
        continue
      const key = t.place ?? ''
      if (!matches.has(key)) matches.set(key, [])
      matches.get(key)!.push(t)
    }
    return places.value.flatMap((place) => {
      const items = matches.get(place)
      if (!items && !filter.value) return [{ place, items: [] }]
      return items ? [{ place, items }] : []
    })
  })
  const visible = computed(() =>
    groups.value.flatMap((group) => (hidden.value.has(group.place) ? [] : group.items)),
  )
  function resetFilters() {
    filter.value = ''
  }
  function toggle(set: Set<string>, key: string) {
    if (set.has(key)) set.delete(key)
    else set.add(key)
  }
  function reveal(place: string) {
    hidden.value.delete(place)
    expandedPlaces.value.add(place)
  }
  function changePlace(place: string | undefined, next: string, color: string) {
    const now = new Date().toISOString()
    const entries = storedPlaces(snapshot).filter((row) => row.name !== place && row.name !== next)
    if (place && place !== next) entries.push({ name: place, deletedAt: now })
    if (next) entries.push({ name: next, color, updatedAt: now })
    const changes = targets.value
      .filter((t) => place && t.place === place)
      .map((t) => ({
        key: targetPrefix + t.id,
        before: JSON.stringify(t),
        after: JSON.stringify({
          ...t,
          place: next || undefined,
          placeColor: next ? color : undefined,
          updatedAt: place === next ? t.updatedAt : now,
        }),
      }))
    writeNotebook([
      ...changes,
      { key: placesKey, before: snapshot, after: JSON.stringify(entries) },
    ])
    if (lastPlace.value === place) lastPlace.value = next
    if (place) reveal(place)
    reveal(next)
    menu.value = undefined
    resetFilters()
  }
  return {
    allTags,
    colorFor,
    nextColor: () => availableColor(colors.value),
    filter,
    hidden,
    expandedPlaces,
    lastPlace,
    menu,
    places,
    groups,
    visible,
    resetFilters,
    toggle,
    reveal,
    changePlace,
    loadPlaces,
  }
}
