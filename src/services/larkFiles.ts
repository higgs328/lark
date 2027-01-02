import {
  journalPrefix,
  parseEntry,
  readJournal,
  refreshJournal,
  type JournalEntry,
} from './journal'
import { readPhotos, savePhotos, discardUnused, photoIds, type Photo } from './observationPhotos'
import { categories, palette } from '@/config/targetAppearance'
import {
  placesKey,
  storedPlaces,
  targetPrefix,
  writeNotebook,
  type NotebookPlace,
  type RemovedTarget,
  historicalMapService,
  type HistoricalSheet,
  type ResearchTarget,
} from './research'

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function text(value: unknown, limit: number) {
  if (typeof value !== 'string' || !value.trim() || value.length > limit) throw new Error()
  return value
}

function coordinate(value: unknown, limit: number) {
  if (typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) > limit)
    throw new Error()
  return value
}

function positive(value: unknown) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value <= 0) throw new Error()
  return value
}

function evidence(value: unknown): HistoricalSheet | undefined {
  if (value === undefined) return
  if (!record(value) || !Array.isArray(value.bounds) || value.bounds.length !== 4) throw new Error()
  const [w, s, e, n] = value.bounds
  const bounds: HistoricalSheet['bounds'] = [
    coordinate(w, 180),
    coordinate(s, 90),
    coordinate(e, 180),
    coordinate(n, 90),
  ]
  if (bounds[0] >= bounds[2] || bounds[1] >= bounds[3]) throw new Error()
  const sourceUrl = text(value.sourceUrl, 512)
  if (
    sourceUrl !== historicalMapService &&
    !/^https:\/\/ims\.er\.usgs\.gov\/gda_services\/download\?item_id=\d+$/.test(sourceUrl)
  )
    throw new Error()
  return {
    id: positive(value.id),
    name: text(value.name, 512),
    year: positive(value.year),
    scale: positive(value.scale),
    bounds,
    sourceUrl,
  }
}

function photoList(value: unknown) {
  if (value === undefined) return
  if (
    !Array.isArray(value) ||
    value.some((id) => typeof id !== 'string' || !/^[a-f0-9-]{36}$/.test(id))
  )
    throw new Error()
  return value.length ? [...new Set<string>(value)] : undefined
}

// Rebuild only known fields. Never save arbitrary objects or links from a shared file.
function target(value: unknown): ResearchTarget {
  if (
    !record(value) ||
    !Array.isArray(value.location) ||
    value.location.length !== 2 ||
    !Array.isArray(value.observations) ||
    typeof value.question !== 'string' ||
    value.question.length > 1000
  )
    throw new Error()
  const id = text(value.id, 128)
  if (!/^[a-zA-Z0-9_-]+$/.test(id)) throw new Error()
  const category = categories.find((item) => item === value.category)
  if (value.category !== undefined && !category) throw new Error()
  if (value.tags !== undefined && !Array.isArray(value.tags)) throw new Error()
  const tags = value.tags?.map((tag) => text(tag, 60).trim())
  return {
    id,
    updatedAt: optionalTime(value.updatedAt),
    removedObservations: removedTimes(value.removedObservations),
    observationDeletedAt: optionalTime(value.observationDeletedAt),
    place: value.place === undefined ? undefined : text(value.place, 100).trim(),
    placeColor: value.place ? palette.find((color) => color === value.placeColor) : undefined,
    category,
    tags: tags?.length ? tags : undefined,
    name: text(value.name, 100),
    question: value.question,
    location: [coordinate(value.location[0], 180), coordinate(value.location[1], 90)],
    evidence: evidence(value.evidence),
    observations: value.observations.map((entry) => {
      if (!record(entry)) throw new Error()
      const recordedAt = text(entry.recordedAt, 40)
      if (new Date(recordedAt).toISOString() !== recordedAt) throw new Error()
      const photos = photoList(entry.photos)
      const removedPhotos = photoList(entry.removedPhotos)
      if (photos?.some((id) => removedPhotos?.includes(id))) throw new Error()
      return {
        text: photos && entry.text === '' ? '' : text(entry.text, 3000),
        recordedAt,
        photos,
        removedPhotos,
        photosUpdatedAt: optionalTime(entry.photosUpdatedAt),
      }
    }),
  }
}

function time(value: unknown) {
  const iso = text(value, 24)
  if (new Date(iso).toISOString() !== iso) throw new Error()
  return iso
}
function optionalTime(value: unknown) {
  return value === undefined ? undefined : time(value)
}
function removedTimes(value: unknown) {
  if (value === undefined) return
  if (!Array.isArray(value)) throw new Error()
  return [...new Set(value.map(time))]
}

type Entry = ResearchTarget | RemovedTarget
interface Notebook {
  journal: Map<string, JournalEntry>
  photos: Photo[]
  entries: Map<string, Entry>
  places: Map<string, NotebookPlace>
}

function parseNotebook(rows: unknown[], places: unknown[]): Notebook {
  const entries = new Map<string, Entry>()
  const byName = new Map<string, NotebookPlace>()
  for (const row of rows) {
    if (!record(row)) throw new Error()
    const id = text(row.id, 128)
    if (!/^[a-zA-Z0-9_-]+$/.test(id) || entries.has(id)) throw new Error()
    if (row.deletedAt !== undefined) {
      if (row.location !== undefined || row.observations !== undefined) throw new Error()
      entries.set(id, { id, deletedAt: time(row.deletedAt) })
    } else entries.set(id, target(row))
  }
  for (const row of places) {
    if (!record(row)) throw new Error()
    const name = text(row.name, 100).trim()
    if (byName.has(name)) throw new Error()
    const color = palette.find((c) => c === row.color)
    if (row.color !== undefined && !color) throw new Error()
    byName.set(
      name,
      row.deletedAt !== undefined
        ? { name, deletedAt: time(row.deletedAt) }
        : { name, color, updatedAt: optionalTime(row.updatedAt) },
    )
  }
  for (const entry of entries.values()) {
    if ('place' in entry && entry.place && !byName.has(entry.place))
      byName.set(entry.place, { name: entry.place, color: entry.placeColor })
  }
  return { entries, places: byName, photos: [], journal: new Map() }
}

function deviceNotebook() {
  const snapshot = new Map<string, string>()
  for (const key of Object.keys(localStorage)) {
    if (key.startsWith(targetPrefix)) snapshot.set(key, localStorage.getItem(key)!)
  }
  const raw = localStorage.getItem(placesKey)
  const rows = Array.from(snapshot, ([key, value]) => {
    const item = JSON.parse(value)
    if (key !== targetPrefix + item.id) throw new Error()
    return item
  })
  const data = parseNotebook(rows, storedPlaces(raw))
  data.journal = readJournal()
  for (const id of data.journal.keys()) {
    const key = journalPrefix + id
    snapshot.set(key, localStorage.getItem(key)!)
  }
  return { data, snapshot, raw }
}

function notebookPhotos(book: Notebook) {
  const ids = photoIds(
    [...book.entries.values()].filter((item): item is ResearchTarget => !('deletedAt' in item)),
  )
  for (const item of book.journal.values()) if (item.kind === 'photo') ids.add(item.id)
  return ids
}

// Compare portable content, independent of device storage order and export time.
// Photos have immutable IDs, so opening the panel never reads the image blobs.
function canonicalNotebook(book: Notebook) {
  const entries = [...book.entries.keys()].sort().map((id) => {
    const entry = book.entries.get(id)!
    if ('deletedAt' in entry) return entry
    return {
      ...entry,
      placeColor: entry.place ? book.places.get(entry.place)?.color : undefined,
      removedObservations: entry.removedObservations?.slice().sort(),
      observations: entry.observations
        .map((o) =>
          JSON.stringify({
            ...o,
            photos: o.photos?.slice().sort(),
            removedPhotos: o.removedPhotos?.slice().sort(),
          }),
        )
        .sort(),
    }
  })
  const places = [...book.places.keys()].sort().map((name) => book.places.get(name))
  const journal = book.journal.size
    ? [...book.journal.keys()].sort().map((id) => book.journal.get(id))
    : undefined
  return JSON.stringify({ entries, places, journal })
}

async function fingerprint(content: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(content))
  return Array.from(new Uint8Array(bytes), (n) => n.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase()
}

export function revisionLabel(revision: string) {
  return revision.slice(0, 4) + '-' + revision.slice(4, 8)
}

export async function notebookSummary() {
  const { data } = deviceNotebook()
  let targets = 0,
    observations = 0,
    places = 0,
    modified = ''
  function note(date?: string) {
    if (date && date > modified) modified = date
  }
  for (const entry of data.entries.values()) {
    note(lastChange(entry))
    if ('deletedAt' in entry) continue
    targets++
    observations += entry.observations.length
  }
  for (const place of data.places.values()) {
    note(place.deletedAt ?? place.updatedAt)
    if (!place.deletedAt) places++
  }
  for (const item of data.journal.values()) {
    note(item.updatedAt)
    if (item.kind === 'photo') observations++
  }
  return {
    revision: await fingerprint(canonicalNotebook(data)),
    modified,
    targets,
    observations,
    places,
    photos: notebookPhotos(data).size,
    empty: !data.entries.size && !data.places.size && !data.journal.size,
  }
}

// Version 3 prefixes the JSON manifest with its byte length and appends JPEGs in order.
// Blob slices keep large photo collections out of the JSON parser.
const maxManifest = 16 * 1024 * 1024
export async function createLarkFile() {
  const { data } = deviceNotebook()
  const [photos, revision] = await Promise.all([
    readPhotos([...notebookPhotos(data)]),
    fingerprint(canonicalNotebook(data)),
  ])
  const now = new Date()
  const exportedAt = now.toISOString()
  const localDate = [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map((part) => String(part).padStart(2, '0'))
    .join('-')
  const version = data.journal.size ? 4 : photos.length ? 3 : 2
  const manifest = new Blob([
    JSON.stringify({
      format: 'lark',
      version,
      journal: version === 4 ? [...data.journal.values()] : undefined,
      exportedAt,
      places: [...data.places.values()],
      targets: [...data.entries.values()],
      photos: version >= 3 ? photos.map(({ id, blob }) => ({ id, size: blob.size })) : undefined,
    }),
  ])
  if (manifest.size > maxManifest)
    throw new Error('Notebook metadata exceeds the 16 MB import limit.')
  const parts =
    version >= 3
      ? [
          'LARK' + version + ':' + String(manifest.size).padStart(8, '0'),
          manifest,
          ...photos.map((p) => p.blob),
        ]
      : [manifest]
  const file = new File(
    parts,
    'Lark notebook ' + localDate + ' ' + revisionLabel(revision) + '.lark',
    {
      type: 'application/octet-stream',
    },
  )
  return { file, revision }
}

export async function readLarkFile(file: File) {
  try {
    const header = await file.slice(0, 14).text()
    const binary = /^LARK[34]:\d{8}$/.test(header)
    const size = binary ? Number(header.slice(6)) : file.size
    if (size > maxManifest) throw new Error()
    const start = binary ? 14 : 0
    let offset = start + size
    const data: unknown = JSON.parse(await file.slice(start, offset).text())
    if (!record(data) || data.format !== 'lark' || !Array.isArray(data.targets)) throw new Error()
    if (binary) {
      if (
        data.version !== Number(header[4]) ||
        !Array.isArray(data.places) ||
        !Array.isArray(data.photos)
      )
        throw new Error()
      const book = parseNotebook(data.targets, data.places)
      if (data.version === 4) {
        if (!Array.isArray(data.journal)) throw new Error()
        for (const value of data.journal) {
          const item = parseEntry(value)
          if (book.journal.has(item.id)) throw new Error()
          book.journal.set(item.id, item)
        }
      }
      const missing = notebookPhotos(book)
      for (const row of data.photos) {
        if (!record(row) || typeof row.id !== 'string' || !missing.delete(row.id)) throw new Error()
        const length = positive(row.size)
        if (length > maxManifest || offset + length > file.size) throw new Error()
        const blob = file.slice(offset, offset + length, 'image/jpeg')
        const signature = new Uint8Array(await blob.slice(0, 3).arrayBuffer())
        if (signature[0] !== 255 || signature[1] !== 216 || signature[2] !== 255) throw new Error()
        const image = await createImageBitmap(blob)
        const oversized = image.width > 2048 || image.height > 2048
        image.close()
        if (oversized) throw new Error()
        book.photos.push({ id: row.id, blob })
        offset += length
      }
      if (missing.size || offset !== file.size) throw new Error()
      return book
    }
    if (data.version === 1) {
      if (
        !data.targets.length ||
        data.targets.some(
          (row) =>
            !record(row) ||
            row.deletedAt !== undefined ||
            row.updatedAt !== undefined ||
            row.removedObservations !== undefined,
        )
      )
        throw new Error()
      data.places = []
    }
    if ((data.version !== 1 && data.version !== 2) || !Array.isArray(data.places)) throw new Error()
    const book = parseNotebook(data.targets, data.places)
    if (notebookPhotos(book).size) throw new Error()
    return book
  } catch {
    throw new Error('Invalid or unsupported .lark file. Nothing was imported.')
  }
}

// Observation activity should never replace more recent edits to a target's notes.
function lastChange(entry: Entry) {
  if ('deletedAt' in entry) return entry.deletedAt
  return entry.observations.reduce(
    (date, o) => [date, o.recordedAt, o.photosUpdatedAt ?? ''].sort()[2]!,
    [entry.updatedAt ?? '', entry.observationDeletedAt ?? ''].sort()[1]!,
  )
}

function mergeTarget(local: Entry | undefined, file: Entry): Entry {
  if (!local) return file
  if ('deletedAt' in local || 'deletedAt' in file)
    return lastChange(file) > lastChange(local) ? file : local
  const details = (file.updatedAt ?? '') > (local.updatedAt ?? '') ? file : local
  const removed = new Set([
    ...(local.removedObservations ?? []),
    ...(file.removedObservations ?? []),
  ])
  const observations = new Map<string, ResearchTarget['observations'][number]>()
  for (const entry of [...local.observations, ...file.observations]) {
    if (removed.has(entry.recordedAt)) continue
    const key = JSON.stringify([entry.recordedAt, entry.text])
    const existing = observations.get(key)
    if (!existing) {
      observations.set(key, entry)
      continue
    }
    const removedPhotos = new Set([
      ...(existing.removedPhotos ?? []),
      ...(entry.removedPhotos ?? []),
    ])
    const photos = [...new Set([...(existing.photos ?? []), ...(entry.photos ?? [])])].filter(
      (id) => !removedPhotos.has(id),
    )
    if (!entry.text && !photos.length) {
      observations.delete(key)
      removed.add(entry.recordedAt)
      continue
    }
    observations.set(key, {
      ...existing,
      photos: photos.length ? photos : undefined,
      removedPhotos: removedPhotos.size ? [...removedPhotos] : undefined,
      photosUpdatedAt:
        [entry.photosUpdatedAt ?? '', existing.photosUpdatedAt ?? ''].sort()[1] || undefined,
    })
  }
  return {
    ...details,
    observationDeletedAt:
      [local.observationDeletedAt ?? '', file.observationDeletedAt ?? ''].sort()[1] || undefined,
    removedObservations: removed.size ? [...removed] : undefined,
    observations: [...observations.values()].sort((a, b) =>
      a.recordedAt.localeCompare(b.recordedAt),
    ),
  }
}

export async function previewImport(incoming: Notebook) {
  const { data, snapshot, raw } = deviceNotebook()
  const localContent = canonicalNotebook(data)
  const fileContent = canonicalNotebook(incoming)
  const beforePhotos = notebookPhotos(data)
  const changes: Parameters<typeof writeNotebook>[0] = []
  const counts = {
    journal: 0,
    removedJournal: 0,
    added: 0,
    updated: 0,
    unchanged: 0,
    deleted: 0,
    places: 0,
    removedPlaces: 0,
    removedNotes: 0,
  }
  for (const [name, place] of incoming.places) {
    const local = data.places.get(name)
    if (
      local &&
      (local.deletedAt ?? local.updatedAt ?? '') >= (place.deletedAt ?? place.updatedAt ?? '')
    )
      continue
    data.places.set(name, place)
    if (place.deletedAt) {
      if (local && !local.deletedAt) counts.removedPlaces++
    } else counts.places++
  }
  // Apply explicit deletions only. An absent target stays on the device.
  for (const id of new Set([...incoming.entries.keys(), ...data.entries.keys()])) {
    const local = data.entries.get(id)
    const file = incoming.entries.get(id)
    let next = file ? mergeTarget(local, file) : local!
    if ('place' in next && next.place) {
      const place = data.places.get(next.place)
      if (place?.deletedAt) next = { ...next, place: undefined, placeColor: undefined }
      else if (place?.color) next = { ...next, placeColor: place.color }
    }
    data.entries.set(id, next)
    if (JSON.stringify(local) === JSON.stringify(next)) {
      if (file && !('deletedAt' in file)) counts.unchanged++
      continue
    }
    if ('deletedAt' in next) {
      if (local && !('deletedAt' in local)) counts.deleted++
    } else if (!local || 'deletedAt' in local) counts.added++
    else {
      counts.updated++
      counts.removedNotes += local.observations.filter((o) =>
        next.removedObservations?.includes(o.recordedAt),
      ).length
    }
    const key = targetPrefix + id
    changes.push({ key, before: snapshot.get(key) ?? null, after: JSON.stringify(next) })
  }
  for (const [id, item] of incoming.journal) {
    const old = data.journal.get(id)
    if (old && old.updatedAt >= item.updatedAt) continue
    if (item.kind === 'removed' && old && old.kind !== 'removed') counts.removedJournal++
    else counts.journal++
    data.journal.set(id, item)
    const key = journalPrefix + id
    changes.push({ key, before: snapshot.get(key) ?? null, after: JSON.stringify(item) })
  }
  const afterPhotos = notebookPhotos(data)
  const additions = incoming.photos.filter(
    (photo) => afterPhotos.has(photo.id) && !beforePhotos.has(photo.id),
  )
  const removals = [...beforePhotos].filter((id) => !afterPhotos.has(id))
  const after = JSON.stringify([...data.places.values()])
  if (after !== (raw ?? '[]')) changes.push({ key: placesKey, before: raw, after })
  const mergedContent = canonicalNotebook(data)
  return {
    fileRevision: await fingerprint(fileContent),
    identical: localContent === fileContent,
    keepsLocal: mergedContent !== fileContent,
    counts,
    hasChanges: mergedContent !== localContent,
    addedPhotos: additions.length,
    removedPhotos: removals.length,
    async apply() {
      await savePhotos(additions)
      try {
        const current = deviceNotebook()
        if (
          current.raw !== raw ||
          snapshot.size !== current.snapshot.size ||
          [...snapshot].some(([key, value]) => current.snapshot.get(key) !== value)
        )
          throw new Error('Notebook changed. Choose the file again.')
        writeNotebook(changes)
        refreshJournal()
      } catch (error) {
        discardUnused(additions.map((p) => p.id))
        throw error
      }
      discardUnused(removals)
    },
  }
}

type Transfer = 'export' | 'import'
const transferKey = (kind: Transfer) => 'lark-notebook-' + kind
export function recordTransfer(kind: Transfer, revision: string) {
  try {
    localStorage.setItem(
      transferKey(kind),
      JSON.stringify({ date: new Date().toISOString(), revision }),
    )
  } catch {
    // Transfer history is optional when storage is full.
  }
}

export function lastTransfer(kind: Transfer) {
  try {
    const entry = JSON.parse(localStorage.getItem(transferKey(kind)) ?? 'null')
    if (record(entry)) return { date: time(entry.date), revision: text(entry.revision, 64) }
  } catch {
    return undefined
  }
}
