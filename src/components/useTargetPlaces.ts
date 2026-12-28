import { computed, ref, type Ref } from 'vue'
import { saveResearchTargets, type ResearchTarget } from '@/services/research'
import { palette, placeColors, targetTags } from '@/config/targetAppearance'

const placesKey = 'lark-research-places'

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
  const collapsed = ref(new Set<string>())
  const lastPlace = ref('')
  const menu = ref<string>()
  let snapshot: string | null = null
  const savedPlaces = ref(new Map<string, string>())
  function loadPlaces() {
    const raw = localStorage.getItem(placesKey)
    const entries = JSON.parse(raw ?? '[]')
    if (!Array.isArray(entries)) throw new Error('Invalid saved places')
    const colors = new Map<string, string>()
    for (const entry of entries) {
      const name = typeof entry === 'string' ? entry : entry.name
      if (typeof name !== 'string' || !name.trim()) throw new Error('Invalid saved place')
      colors.set(name, palette.includes(entry.color) ? entry.color : '')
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
    collapsed.value.delete(place)
  }
  function changePlace(place: string | undefined, next: string, color: string) {
    const changes = targets.value
      .filter((t) => place !== undefined && t.place === place)
      .map((t) => ({ ...t, place: next || undefined, placeColor: next ? color : undefined }))
    const names = places.value.filter((name) => name && name !== place)
    if (next) names.push(next)
    const previous = localStorage.getItem(placesKey)
    if (previous !== snapshot) throw new Error('Places changed')
    const entries = names.map((name) => ({ name, color: name === next ? color : colorFor(name) }))
    localStorage.setItem(placesKey, JSON.stringify(entries))
    try {
      saveResearchTargets(changes, targets.value)
    } catch (error) {
      if (previous === null) localStorage.removeItem(placesKey)
      else localStorage.setItem(placesKey, previous)
      throw error
    }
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
    collapsed,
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
