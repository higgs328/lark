import type { TerrainProvider } from '@/config/terrain'
import ImageSource from 'ol/source/Image'
import { createLoader as arcgis } from 'ol/source/arcgisRest'
import { createLoader as wms } from 'ol/source/wms'
import type { ResearchLayerId } from '@/config/researchLayers'
import { tryStateTerrain } from './stateTerrain'
import { createPublicLands } from './publicLands'
import { researchRequest } from './researchRequest'

interface Overlay {
  url: string
  params: Record<string, string>
  attribution: string
}

export function createResearchImage(
  layer: Overlay,
  id: ResearchLayerId | undefined,
  report: (message: string, failed?: boolean) => void,
  onTerrain: (provider: TerrainProvider) => void,
) {
  if (id === 'publicLands') return createPublicLands(report)
  const soils = id === 'soils'
  let attribution = layer.attribution
  let current: AbortController | undefined
  async function load(image: HTMLImageElement, url: string) {
    current?.abort()
    const controller = new AbortController()
    current = controller
    report('Loading')
    try {
      if (id === 'hillshade' || id === 'slope') {
        const terrain = await tryStateTerrain(id, url, controller.signal)
        controller.signal.throwIfAborted()
        if (terrain) {
          attribution = `<a href="${terrain.source.information}">${terrain.source.attribution}</a>`
          onTerrain(terrain.source.state)
          report('')
          return terrain.image
        }
        report('Loading USGS')
      }
      const result = await researchRequest(
        controller.signal,
        25000,
        async (signal) => {
          // Native image loading also works with services that restrict cross-origin fetch.
          const cancel = () => image.removeAttribute('src')
          signal.addEventListener('abort', cancel, { once: true })
          try {
            image.src = url
            await image.decode()
            signal.throwIfAborted()
            return image
          } finally {
            signal.removeEventListener('abort', cancel)
          }
        },
        () => report('Retrying'),
      )
      controller.signal.throwIfAborted()
      if (id === 'hillshade' || id === 'slope') onTerrain('USGS')
      attribution = layer.attribution
      report('')
      return result
    } catch (error) {
      if (!controller.signal.aborted) {
        report(error instanceof Error ? error.message : 'Map unavailable.', true)
      }
      throw error
    }
  }
  const projection = soils ? 'EPSG:4326' : 'EPSG:3857'
  const loader = soils ? wms : arcgis
  const source = new ImageSource({
    projection,
    attributions: () => [attribution],
    loader: loader({
      url: layer.url,
      params: layer.params,
      projection,
      hidpi: false,
      ratio: 1,
      load,
    }),
  })
  return { source, cancel: () => current?.abort() }
}
