import { categories, palette } from '@/config/targetAppearance'
import { historicalMapService, type HistoricalSheet, type ResearchTarget } from './research'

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
      return { text: text(entry.text, 3000), recordedAt }
    }),
  }
}

export function createLarkFile(targets: ResearchTarget[], single: boolean, place?: string) {
  if (!targets.length) throw new Error()
  const exportedAt = new Date().toISOString()
  const title = single ? targets[0]!.name : place
  const name = title
    ? title
        .replace(/[^\p{L}\p{N} _-]/gu, '_')
        .trim()
        .slice(0, 70)
    : 'Lark targets'
  const data = { format: 'lark', version: 1, exportedAt, targets: targets.map(target) }
  return new File([JSON.stringify(data)], `${name} ${exportedAt.slice(0, 10)}.lark`, {
    type: 'application/octet-stream',
  })
}

export async function readLarkFile(file: File) {
  if (file.size > 16 * 1024 * 1024) throw new Error('This file exceeds the 16 MB import limit.')
  let data: unknown
  try {
    data = JSON.parse(await file.text())
  } catch {
    throw new Error('Could not read this file. Choose a .lark export.')
  }
  if (!record(data) || data.format !== 'lark') throw new Error('Choose a .lark research file.')
  if (data.version !== 1) throw new Error('This version of Lark cannot open that file version.')
  if (!Array.isArray(data.targets) || !data.targets.length)
    throw new Error('This file contains no targets.')
  const ids = new Set<string>()
  return data.targets.map((item, index) => {
    let parsed: ResearchTarget
    try {
      parsed = target(item)
    } catch {
      throw new Error(`Target ${index + 1} is invalid. No targets were imported.`)
    }
    if (ids.has(parsed.id))
      throw new Error('Duplicate target IDs in file. No targets were imported.')
    ids.add(parsed.id)
    return parsed
  })
}

export function previewImport(incoming: ResearchTarget[], saved: ResearchTarget[]) {
  const byId = new Map(saved.map((item) => [item.id, item]))
  return incoming.map((file) => {
    const existing = byId.get(file.id)
    const local = existing && target(existing)
    const conflict =
      !!local &&
      JSON.stringify({ ...local, observations: [] }) !==
        JSON.stringify({ ...file, observations: [] })
    const seen = new Set(local?.observations.map((entry) => JSON.stringify(entry)))
    const additions = file.observations.filter((entry) => !seen.has(JSON.stringify(entry)))
    return {
      file,
      local,
      conflict,
      additions,
      useFile: conflict && !additions.length,
      include: !local || (!conflict && additions.length > 0),
    }
  })
}

export type ImportRow = ReturnType<typeof previewImport>[number]

export function importChanges(rows: ImportRow[]) {
  return rows.flatMap(({ file, local, additions, include, useFile }) => {
    if (!include) return []
    if (!local) return [file]
    if (!additions.length && !useFile) return []
    const observations = [...local.observations, ...additions].sort((a, b) =>
      a.recordedAt.localeCompare(b.recordedAt),
    )
    return [{ ...(useFile ? file : local), observations }]
  })
}
