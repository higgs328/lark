import { computed, shallowRef } from 'vue'
import { getDistance } from 'ol/sphere'
import { writeNotebook, targetPrefix, type ResearchLocation, type ResearchTarget } from './research'

export const journalPrefix = 'lark-field:'
interface Base {
  id: string
  updatedAt: string
}
export type Sample = [longitude: number, latitude: number, time: number, altitude: number | null]
export interface Trip extends Base {
  kind: 'trip'
  name: string
  note: string
  start: number
  end?: number
  elapsed: number
  targets?: string[]
  segments: Sample[][]
}
export interface Shot extends Base {
  kind: 'photo'
  captured: number
  location?: ResearchLocation
  direction?: number
  magnetic?: boolean
  accuracy?: number
  altitude?: number
  source: 'camera' | 'file' | 'manual' | 'gps'
  note: string
  trip?: string
  target?: string
  digest: string
}
export type JournalEntry = Trip | Shot | (Base & { kind: 'removed' })

function valid(condition: unknown): asserts condition {
  if (!condition) throw new Error('Invalid field journal entry.')
}
function number(value: unknown, min: number, max: number) {
  valid(typeof value === 'number' && value >= min && value <= max)
  return value
}
function date(value: unknown) {
  return number(value, 0, 8640000000000000)
}
function string(value: unknown, max: number) {
  valid(typeof value === 'string' && value.length <= max)
  return value
}
function key(value: unknown) {
  const id = string(value, 128)
  valid(/^[a-zA-Z0-9_-]+$/.test(id))
  return id
}
function point(value: unknown): ResearchLocation {
  valid(Array.isArray(value))
  return [number(value[0], -180, 180), number(value[1], -90, 90)]
}
export function parseEntry(value: unknown): JournalEntry {
  valid(value && typeof value === 'object')
  const row = value as Record<string, unknown>
  const id = key(row.id)
  valid(/^[a-f0-9-]{36}$/.test(id))
  const updatedAt = string(row.updatedAt, 24)
  valid(new Date(updatedAt).toISOString() === updatedAt)
  const base = { id, updatedAt }
  if (row.kind === 'removed') return { ...base, kind: 'removed' }
  const note = string(row.note, 3000)
  if (row.kind === 'trip') {
    valid(Array.isArray(row.segments))
    valid(row.targets === undefined || Array.isArray(row.targets))
    const start = date(row.start)
    const end = row.end === undefined ? undefined : date(row.end)
    valid(end === undefined || end >= start)
    const segments = row.segments.map((segment) => {
      valid(Array.isArray(segment) && segment.length)
      return segment.map((p): Sample => {
        valid(Array.isArray(p) && p.length === 4)
        return [...point(p), date(p[2]), p[3] === null ? null : number(p[3], -12000, 100000)]
      })
    })
    return {
      ...base,
      kind: 'trip',
      name: string(row.name, 120),
      note,
      start,
      end,
      elapsed: date(row.elapsed),
      targets: row.targets?.map(key),
      segments,
    }
  }
  const source = row.source
  valid(
    row.kind === 'photo' &&
      (source === 'camera' || source === 'gps' || source === 'manual' || source === 'file'),
  )
  const digest = string(row.digest, 64)
  valid(/^[a-f0-9]{64}$/.test(digest))
  return {
    ...base,
    kind: 'photo',
    captured: date(row.captured),
    note,
    source,
    digest,
    location: row.location === undefined ? undefined : point(row.location),
    direction: row.direction === undefined ? undefined : number(row.direction, 0, 360),
    magnetic: row.magnetic === true || undefined,
    accuracy: row.accuracy === undefined ? undefined : number(row.accuracy, 0, 50000000),
    altitude: row.altitude === undefined ? undefined : number(row.altitude, -12000, 100000),
    trip: row.trip === undefined ? undefined : key(row.trip),
    target: row.target === undefined ? undefined : key(row.target),
  }
}

export function readJournal() {
  const entries = new Map<string, JournalEntry>()
  for (const key of Object.keys(localStorage)) {
    if (!key.startsWith(journalPrefix)) continue
    const item = parseEntry(JSON.parse(localStorage.getItem(key)!))
    valid(key === journalPrefix + item.id)
    entries.set(item.id, item)
  }
  return entries
}
const entries = shallowRef<JournalEntry[]>([])
export const journalError = shallowRef('')
export const journalVersion = shallowRef(0)
export function refreshJournal() {
  try {
    entries.value = [...readJournal().values()]
    journalError.value = ''
    journalVersion.value++
  } catch {
    journalError.value = 'Could not read the field journal on this device.'
  }
}
refreshJournal()
export const trips = computed(() =>
  entries.value.filter((e): e is Trip => e.kind === 'trip').sort((a, b) => b.start - a.start),
)
// A GPS checkpoint changes the trip but must not rebuild every photo marker.
export const shots = computed<Shot[]>((previous) => {
  const next = entries.value
    .filter((e): e is Shot => e.kind === 'photo')
    .sort((a, b) => b.captured - a.captured)
  return previous &&
    previous.length === next.length &&
    next.every((item, i) => item === previous[i])
    ? previous
    : next
})
export function saveEntry(entry: JournalEntry, newTarget?: ResearchTarget) {
  const item = parseEntry({
    ...entry,
    updatedAt: new Date(Math.max(Date.now(), Date.parse(entry.updatedAt) + 1)).toISOString(),
  })
  const key = journalPrefix + item.id
  const stored = localStorage.getItem(key)
  if (stored && JSON.parse(stored).updatedAt !== entry.updatedAt)
    throw new Error('Journal changed in another tab. Reload before editing.')
  const changes: Parameters<typeof writeNotebook>[0] = [
    { key, before: stored, after: JSON.stringify(item) },
  ]
  if (newTarget)
    changes.push({
      key: targetPrefix + newTarget.id,
      before: null,
      after: JSON.stringify(newTarget),
    })
  writeNotebook(changes)
  entries.value = [item, ...entries.value.filter((e) => e.id !== item.id)]
  journalVersion.value++
}
export function stats(trip: Trip) {
  let metres = 0,
    up = 0,
    down = 0
  for (const segment of trip.segments) {
    let previous: Sample | undefined,
      elevation: number | null = null
    for (const sample of segment) {
      if (previous) metres += getDistance([previous[0], previous[1]], [sample[0], sample[1]])
      previous = sample
      const altitude = sample[3]
      if (altitude === null) continue
      if (elevation === null) elevation = altitude
      const delta = altitude - elevation
      if (Math.abs(delta) >= 5) {
        if (delta > 0) up += delta
        else down -= delta
        elevation = altitude
      }
    }
  }
  return {
    miles: (metres / 1609.344).toFixed(2),
    up: Math.round(up * 3.28084),
    down: Math.round(down * 3.28084),
  }
}
export function duration(ms: number) {
  const seconds = Math.floor(ms / 1000)
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((n) => String(n).padStart(2, '0'))
    .join(':')
}
