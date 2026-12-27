import { containsExtent, getCenter } from 'ol/extent'
import { toLonLat, transformExtent } from 'ol/proj'
import { terrainRule, terrainSources } from '@/config/terrain'

const sources = terrainSources.map((source) => ({
  ...source,
  bounds: transformExtent([...source.bounds], 'EPSG:4326', 'EPSG:3857'),
}))

export async function tryStateTerrain(
  kind: 'hillshade' | 'slope',
  usgsUrl: string,
  parent: AbortSignal,
) {
  const params = new URL(usgsUrl).searchParams
  const extent = params.get('bbox')?.split(',').map(Number)
  if (!extent || extent.length !== 4 || !extent.every(Number.isFinite)) return
  const latitude = toLonLat(getCenter(extent))[1]!
  const signal = AbortSignal.any([parent, AbortSignal.timeout(5000)])
  for (const source of sources) {
    if (!containsExtent(source.bounds, extent) || signal.aborted) continue
    params.set('renderingRule', terrainRule(source.state, kind, latitude))
    try {
      const response = await fetch(`${source.url}/exportImage?${params}`, { signal })
      if (!response.ok) continue
      const image = await coveredImage(await response.blob())
      if (image && !signal.aborted) return { image, source }
    } catch {
      parent.throwIfAborted()
    }
  }
}

// Reject blank or partial views at state borders and gaps between surveys.
async function coveredImage(blob: Blob) {
  const image = new Image()
  image.src = URL.createObjectURL(blob)
  try {
    await image.decode()

    const sample = document.createElement('canvas')
    sample.width = sample.height = 32
    const context = sample.getContext('2d')
    if (!context) return
    context.drawImage(image, 0, 0, 32, 32)
    const pixels = context.getImageData(0, 0, 32, 32).data
    for (let i = 3; i < pixels.length; i += 4) {
      if (pixels[i]! < 255) return
    }
    return image
  } finally {
    URL.revokeObjectURL(image.src)
  }
}
