// Older targets may have a category. Present it as an editable tag.
export const categories = [
  'Archaeology',
  'History',
  'Geology',
  'Water',
  'Terrain',
  'Roads & Trails',
  'Other',
] as const
export type TargetCategory = (typeof categories)[number]

export function targetTags(target: { category?: string; tags?: string[] }) {
  const tags = target.tags ?? []
  const category = target.category
  return category && !tags.some((t) => t.toLowerCase() === category.toLowerCase())
    ? [category, ...tags]
    : tags
}

export const placeColors = {
  Forest: '#247052',
  Lake: '#2869a5',
  Clay: '#b44e31',
  Violet: '#7952a0',
  Ochre: '#996412',
  Teal: '#08777c',
  Berry: '#ae4267',
  Slate: '#526277',
}
export const palette = Object.values(placeColors)
export const searchPath = 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0z M15 15l6 6'
