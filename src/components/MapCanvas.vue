<script setup lang="ts">
import { computed, ref, watch, onMounted, onBeforeUnmount } from 'vue'

import Button from 'primevue/button'
import ExplorePanel from './ExplorePanel.vue'
import { useExploration } from './useExploration'
import { fieldLayers } from '@/services/fieldMap'
import { usePhotoAim } from './usePhotoAim'
import { shots, trips, type Shot } from '@/services/journal'
import FeaturePopup from '@/components/FeaturePopup.vue'
import { hasFeatures, type FeatureSelection } from '@/services/featureDetails'
import MapIcon from '@/components/MapIcon.vue'
import Map from 'ol/Map'
import View from 'ol/View'
import Translate from 'ol/interaction/Translate'
import type RenderEvent from 'ol/render/Event'
import { myMapSource, mapExtent, type MyMap } from '@/services/myMaps'
import TileLayer from 'ol/layer/Tile'
import ImageLayer from 'ol/layer/Image'
import type { TerrainProvider } from '@/config/terrain'
import { createResearchImage } from '@/services/researchImage'
import type { PlaceResult } from '@/services/placeSearch'
import VectorLayer from 'ol/layer/Vector'
import VectorSource from 'ol/source/Vector'
import XYZ from 'ol/source/XYZ'
import Geolocation from 'ol/Geolocation'
import { getDistance } from 'ol/sphere'
import Feature from 'ol/Feature'
import Point from 'ol/geom/Point'
import MultiPoint from 'ol/geom/MultiPoint'
import { searchPath, placeColors } from '@/config/targetAppearance'
import { fromLonLat, toLonLat, transformExtent } from 'ol/proj'
import type { Coordinate } from 'ol/coordinate'
import { getRenderPixel } from 'ol/render'
import { easeOut } from 'ol/easing'
import { Style, Fill, Stroke, Circle, Icon } from 'ol/style'
import { defaults as defaultControls } from 'ol/control/defaults'
import { defaults as defaultInteractions } from 'ol/interaction/defaults'

import {
  createOfflineArea,
  deleteOfflineArea,
  downloadOfflineArea,
  listOfflineAreas,
  refreshOfflineArea,
  type OfflineArea,
} from '@/services/offlineMapStorage'
import {
  historicalMapService,
  type HistoricalSheet,
  type ResearchLocation,
  type ResearchTarget,
} from '@/services/research'
import { selectOfflineView } from '@/services/offlineTiles'
import { createLocalBasemap, findOfflineArea } from '@/services/localBasemap'
import MapControls from '@/components/MapControls.vue'
import BasemapToggle from '@/components/BasemapToggle.vue'

import { researchLayers, type ResearchLayerId } from '@/config/researchLayers'
import { defaultBasemap, resolveBasemapSource, type BasemapId } from '@/config/basemaps'

import 'ol/ol.css'

const props = defineProps<{
  stripHost?: HTMLElement
  journalHost?: HTMLElement
  journalOpen: boolean
  layersOpen: boolean
  selectedTarget?: string
  myMap?: MyMap
  historicalSheet?: HistoricalSheet
  historicalOpacity: number
  referenceLayer?: ResearchLayerId
  referenceOpacity: number
  researchTargets: ResearchTarget[]
  researchPoint?: ResearchLocation
  placingTarget: boolean
  movingPin?: ResearchLocation
  moveError?: string
}>()
const emit = defineEmits<{
  restoreJournal: []
  showJournal: []
  closeJournal: []
  toggleLayers: []
  refreshTargets: []
  linkedTarget: [target: ResearchTarget]
  researchCenter: [location: ResearchLocation]
  placeTarget: [location: ResearchLocation]
  cancelPlacement: []
  saveMove: []
  openTarget: [id: string]
  clearSelection: []
}>()

// Map state
const mapTarget = ref<HTMLDivElement | null>(null)
const selectedBasemap = ref<BasemapId>(defaultBasemap)
const locating = ref(false)
const mapRotation = ref(0)
const basemapsOpen = ref(false)
const locationError = ref('')
const offlineAreas = ref<OfflineArea[]>([])
const mapCenter = ref<Coordinate>()
const basemapConnected = ref(navigator.onLine)
const selectedAreaId = ref<string>()
const viewingOfflineArea = computed(() => Boolean(selectedAreaId.value))
const useOffline = computed(() => !basemapConnected.value || viewingOfflineArea.value)
const usingMapbox = computed(
  () =>
    !useOffline.value &&
    resolveBasemapSource(selectedBasemap.value, 'online').provider === 'mapbox',
)
const mapboxLogo = import.meta.env.BASE_URL + 'branding/mapbox.svg'
const offlineArea = computed(() => offlineAreas.value[0])
const offlineOperation = ref<'download' | 'refresh' | 'delete'>()
const progress = ref<{ done: number; total: number }>()
const downloadError = ref('')
let downloadController: AbortController | undefined
const localArea = computed(() => {
  const center = mapCenter.value
  if (!useOffline.value || !center) return undefined

  const candidates = selectedAreaId.value
    ? offlineAreas.value.filter((area) => area.id === selectedAreaId.value)
    : offlineAreas.value
  return findOfflineArea(candidates, selectedBasemap.value, center)
})

async function refreshOfflineAreas() {
  try {
    offlineAreas.value = (await listOfflineAreas()).sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt),
    )
  } catch {
    offlineAreas.value = []
  }
}

let map: Map | undefined
let geolocation: Geolocation | undefined
let startupLocation = false
const liveLocation = matchMedia('(pointer: coarse)').matches
let resumeLocation = false

const exploration = useExploration()
const explorePanel = ref<InstanceType<typeof ExplorePanel>>()
const placingPhoto = ref(false)
const route = ref('')
const outing = ref('')
const displayedTrip = computed(
  () =>
    trips.value.find((t) => t.id === (props.journalOpen ? outing.value : route.value)) ??
    exploration.current.value,
)
const pickingTarget = ref<ResearchTarget[]>()
const photoDraft = ref<Shot>()
const field = fieldLayers(
  displayedTrip,
  photoDraft,
  computed(() => (props.movingPin ? undefined : props.selectedTarget)),
  computed(() => (props.journalOpen ? outing.value : '')),
)
watch([() => props.selectedTarget, () => props.layersOpen, photoDraft], () => {
  field.viewedId.value = undefined
})
const {
  photo: aiming,
  bearing,
  error: aimError,
  begin,
  finish: finishAim,
  point: pointAim,
  interaction: aimInteraction,
} = usePhotoAim(
  field,
  () =>
    props.placingTarget ||
    placingPhoto.value ||
    !!pickingTarget.value ||
    (props.layersOpen && !props.journalOpen) ||
    basemapsOpen.value,
  (saved) => explorePanel.value?.endAim(saved),
)
watch(aiming, (item) => {
  if (item && props.journalOpen && matchMedia('(max-width:767px)').matches) emit('closeJournal')
})
function aimPhoto(photo: Shot) {
  if (!photo.location) return
  begin(photo)
  focusResearchLocation(photo.location, 100, true)
}
function photoDropLocation(event: PointerEvent): ResearchLocation | undefined {
  const element = document.elementFromPoint(event.clientX, event.clientY)
  if (!map || !element || !mapTarget.value?.contains(element)) return
  const [lon, lat] = toLonLat(map.getEventCoordinate(event))
  return [lon!, lat!]
}
function openJournal(id?: string) {
  if (id) explorePanel.value?.edit(id)
  else emit('showJournal')
}
watch(exploration.recording, (recording) => {
  if (!geolocation) return
  if (recording) {
    route.value = ''
    if (!navigator.geolocation) {
      exploration.error.value = 'GPS unavailable. You can still add photos.'
      return
    }
    if (!document.hidden) geolocation.setTracking(true)
  } else if (!liveLocation && !locating.value) {
    geolocation.setTracking(false)
    resumeLocation = false
  }
})

const basemapLayer = new TileLayer({ zIndex: 0 })
const localLayer = new TileLayer({ zIndex: 1, visible: false })
watch(
  () => props.myMap,
  (item) => {
    localLayer.setVisible(!!item)
    localLayer.setSource(item ? myMapSource(item) : null)
    localLayer.setExtent(item ? mapExtent(item) : undefined)
  },
  { immediate: true },
)
watch(
  () => props.historicalOpacity,
  (value) => localLayer.setOpacity(value),
  { immediate: true },
)
function fitMyMap(item: MyMap) {
  if (!map || !mapTarget.value) return
  map.updateSize()
  map.getView().fit(mapExtent(item), {
    padding: [mapHeaderOffset(mapTarget.value) + 48, 42, 54, 42],
    maxZoom: 20,
    duration: reducedMotion.matches ? 0 : 450,
  })
}
const overlay = new ImageLayer({ zIndex: 1 })
const comparisonPercent = ref(50)
const online = ref(navigator.onLine)
const retry = ref(0)
const overlayLoading = ref('')
const overlayError = ref('')
const overlayLabel = computed(() =>
  props.historicalSheet
    ? 'historical map'
    : props.referenceLayer
      ? researchLayers[props.referenceLayer].label
      : '',
)
const terrainProvider = ref<TerrainProvider>()
const referenceStatus = computed(() => (props.referenceLayer ? overlayError.value : ''))
const showingHistoricalMap = computed(
  () => !!props.historicalSheet && online.value && !viewingOfflineArea.value,
)
const showingReference = computed(
  () => !!props.referenceLayer && online.value && !viewingOfflineArea.value,
)
const comparisonTarget = computed(
  () =>
    (!!props.myMap && (!useOffline.value || !!localArea.value)) ||
    showingHistoricalMap.value ||
    showingReference.value,
)

const selection = ref<FeatureSelection>()
function dismissFeature() {
  selection.value = undefined
}
function clearSelection() {
  dismissFeature()
  field.viewedId.value = undefined
  explorePanel.value?.clearPhotoSelection()
  if (props.selectedTarget) emit('clearSelection')
}
// Keep the direction fans from intercepting taps on the map or nearby targets.
function photoAtPixel(viewMap: Map, pixel: number[]) {
  return viewMap.forEachFeatureAtPixel(
    pixel,
    (feature, _, geometry) => {
      if (!(geometry instanceof Point)) return
      const center = viewMap.getPixelFromCoordinate(geometry.getCoordinates())
      if (Math.hypot(center[0]! - pixel[0]!, center[1]! - pixel[1]!) <= 15) return feature.getId()
    },
    {
      layerFilter: (layer) => layer === field.photos || layer === field.editor,
      hitTolerance: 5,
    },
  )
}

function canInspect(x: number) {
  return (
    showingReference.value &&
    hasFeatures(props.referenceLayer) &&
    props.referenceOpacity > 0 &&
    !overlayLoading.value &&
    !overlayError.value &&
    x < ((mapTarget.value?.clientWidth ?? 0) * comparisonPercent.value) / 100
  )
}
watch(
  [
    () => props.referenceLayer,
    () => props.placingTarget,
    () => props.layersOpen,
    () => props.referenceOpacity === 0,
    comparisonPercent,
    showingReference,
    basemapsOpen,
  ],
  dismissFeature,
)

watch(
  [() => props.historicalSheet, () => props.referenceLayer, online, viewingOfflineArea, retry],
  ([sheet, id, connected, offline], previous, onCleanup) => {
    overlayLoading.value = ''
    overlayError.value = ''
    // Keep the last georeferenced image during refreshes, never across editions.
    if (sheet !== previous[0] || id !== previous[1]) {
      terrainProvider.value = undefined
      overlay.clearRenderer()
    }
    overlay.setVisible(comparisonTarget.value)
    overlay.setSource(null)
    if (!sheet && !id) return
    if (!connected || offline) {
      overlayError.value = offline
        ? 'Research layers are unavailable in offline mode.'
        : 'No connection. Waiting to reconnect…'
      return
    }
    const layer = sheet
      ? {
          url: historicalMapService,
          attribution: 'USGS Historical Topographic Map Collection, Esri',
          params: {
            mosaicRule: JSON.stringify({
              mosaicMethod: 'esriMosaicLockRaster',
              lockRasterIds: [sheet.id],
            }),
          },
        }
      : researchLayers[id!]
    const image = createResearchImage(
      layer,
      id,
      (message, failed) => {
        overlayError.value = failed ? message : ''
        overlayLoading.value = message && !failed ? message + ' ' + overlayLabel.value + '…' : ''
      },
      (provider) => {
        terrainProvider.value = provider
      },
    )
    onCleanup(image.cancel)
    overlay.setExtent(sheet ? transformExtent(sheet.bounds, 'EPSG:4326', 'EPSG:3857') : undefined)
    overlay.setSource(image.source)
  },
  { immediate: true },
)
watch(
  () => (props.historicalSheet ? props.historicalOpacity : props.referenceOpacity),
  (opacity) => overlay.setOpacity(opacity),
  { immediate: true },
)

let clippedContext: CanvasRenderingContext2D | undefined
function clipOverlay(event: RenderEvent) {
  if (
    !comparisonTarget.value ||
    !(event.context instanceof CanvasRenderingContext2D) ||
    !event.frameState
  )
    return

  const [width, height] = event.frameState.size
  if (width === undefined || height === undefined) return
  const edge = (width * comparisonPercent.value) / 100
  const context = event.context
  clippedContext = context
  context.save()
  context.beginPath()
  for (const pixel of [
    [0, 0],
    [edge, 0],
    [edge, height],
    [0, height],
  ]) {
    const [x, y] = getRenderPixel(event, pixel)
    if (x !== undefined && y !== undefined) context.lineTo(x, y)
  }
  context.closePath()
  context.clip()
}
function restoreOverlay() {
  clippedContext?.restore()
  clippedContext = undefined
}
overlay.on('prerender', clipOverlay)
overlay.on('postrender', restoreOverlay)
localLayer.on('prerender', clipOverlay)
localLayer.on('postrender', restoreOverlay)

watch([comparisonTarget, comparisonPercent], () => map?.render())

const researchSource = new VectorSource()
watch(
  pickingTarget,
  (picking) => {
    field.photos.setVisible(!picking)
    field.editor.setVisible(!picking)
  },
  { immediate: true },
)
const selectableTargets = computed(() => {
  if (!pickingTarget.value) return props.researchTargets
  const visible = new globalThis.Map(props.researchTargets.map((t) => [t.id, t]))
  return pickingTarget.value.map((t) => visible.get(t.id) ?? t)
})
const researchLayer = new VectorLayer({ source: researchSource, zIndex: 3 })

const moveStyle = new Style({
  image: new Icon({
    src:
      'data:image/svg+xml;charset=utf-8,' +
      encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="-24 -24 48 48">
 <circle r="15" fill="white" fill-opacity=".1" stroke="white" stroke-width="5"/>
 <circle r="15" fill="none" stroke="#184936" stroke-width="2.5"/>
 <path d="M-22 0h16M6 0h16M0 -22v16M0 6v16" stroke="white" stroke-width="5"/>
 <path d="M-22 0h16M6 0h16M0 -22v16M0 6v16" stroke="#184936" stroke-width="2.5"/>
 <circle r="3" fill="#b43f25" stroke="white" stroke-width="1.5"/></svg>`),
  }),
  zIndex: 2,
})
const selectedResearchTarget = computed(() =>
  props.researchTargets.find((t) => t.id === props.selectedTarget),
)
const changedLocation = computed(() =>
  props.movingPin?.some((v, i) => v !== selectedResearchTarget.value?.location[i]),
)
const translate = new Translate({
  layers: [researchLayer],
  filter: (feature) => feature.getId() === props.selectedTarget,
  hitTolerance: 6,
})
translate.setActive(false)
watch(
  () => props.movingPin,
  (location) => translate.setActive(!!location),
)
translate.on('translateend', (event) => {
  const point = event.features.item(0)?.getGeometry()
  if (!props.movingPin || !(point instanceof Point)) return
  const [lon, lat] = toLonLat(point.getCoordinates())
  emit('placeTarget', [lon!, lat!])
})
const targetsWithPhotos = computed(() => {
  const ids = new Set<string>()
  for (const shot of shots.value) if (shot.target) ids.add(shot.target)
  return ids
})
const photoFocus = computed(() => {
  if (props.movingPin || pickingTarget.value) return
  const id = props.selectedTarget ?? photoDraft.value?.target
  if (id && targetsWithPhotos.value.has(id)) {
    return props.researchTargets.find((target) => target.id === id)
  }
})
const markerStyles = new globalThis.Map<string, Style>()
researchLayer.setStyle((feature) => {
  const color: string = feature.get('color') ?? placeColors.Forest
  const observed = !!feature.get('observed')
  const hasPhotos = targetsWithPhotos.value.has(String(feature.getId()))
  const selected = feature.getId() !== undefined && feature.getId() === props.selectedTarget
  if (selected && props.movingPin) return moveStyle
  const underPhoto = !!photoFocus.value && feature.getId() === photoFocus.value.id
  const key = [color, observed, selected, hasPhotos, underPhoto].join(':')
  const existing = markerStyles.get(key)
  if (existing) return existing
  if (underPhoto) {
    // Center the lens on the target so a photo at the same coordinates sits inside it.
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="-20 -20 40 40" fill="none" stroke-linecap="round">
      <g transform="scale(1.05) translate(-10 -10)">
        <path d="${searchPath}" stroke="white" stroke-width="3.2"/>
        <path d="${searchPath}" stroke="${color}" stroke-width="1.7"/>
      </g>
    </svg>`
    const lens = new Style({
      image: new Icon({ src: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg) }),
      zIndex: 1,
    })
    markerStyles.set(key, lens)
    return lens
  }
  const size = selected ? 64 : 42
  const halo = selected
    ? `<circle r="31" fill="${color}" fill-opacity=".18"/>
       <circle r="26" fill="${color}" fill-opacity=".22" stroke="white" stroke-width="4"/>
       <circle r="26" fill="none" stroke="${color}" stroke-width="2"/>`
    : ''
  const photoBadge = hasPhotos
    ? `<g transform="translate(32 10)">
      <circle r="9" fill="${color}" stroke="white" stroke-width="1.6"/>
      <path d="M-5 -3H-3L-2 -4.5H2L3 -3H5V3.5H-5Z" fill="none" stroke="white" stroke-width="1.4"/>
      <circle r="1.9" fill="none" stroke="white" stroke-width="1.3"/>
    </g>`
    : ''
  const badge = observed
    ? `<circle cx="32" cy="32" r="7" fill="white" stroke="${color}" stroke-width="1.5"/>
    <path d="m29 32 2 2 4-4" fill="none" stroke="${color}" stroke-width="2"/>`
    : ''
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">
    <g transform="translate(${size / 2} ${size / 2})">
    ${halo}
    <g transform="scale(${selected ? 1.25 : 1}) translate(-21 -21)">
    <circle cx="21" cy="21" r="15" fill="${color}" stroke="white" stroke-width="2"/>
    <path transform="translate(11 11) scale(.833)" d="${searchPath}" stroke="white" stroke-width="2.3" stroke-linejoin="round" stroke-linecap="round" fill="none"/>
    ${badge}${photoBadge}</g></g></svg>`
  const style = new Style({
    image: new Icon({
      scale: 0.8,
      src: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg),
    }),
    zIndex: selected ? 1 : 0,
  })
  markerStyles.set(key, style)
  return style
})
watch([() => props.selectedTarget, targetsWithPhotos, photoFocus], () => researchLayer.changed())

watch(
  [selectableTargets, () => props.researchPoint, () => props.movingPin],
  ([targets, draft, moving]) => {
    researchSource.clear()
    for (const target of targets) {
      const marker = new Feature({
        geometry: new Point(
          fromLonLat(moving && target.id === props.selectedTarget ? moving : target.location),
        ),
        color: target.placeColor,
        observed: target.observations.length > 0,
      })
      marker.setId(target.id)
      researchSource.addFeature(marker)
    }
    if (draft) researchSource.addFeature(new Feature(new Point(fromLonLat(draft))))
  },
  { immediate: true },
)

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')

function mapHeaderOffset(target: HTMLElement) {
  return Number.parseFloat(getComputedStyle(target).getPropertyValue('--map-header-offset')) || 0
}

function fitTargets(locations: ResearchLocation[], panelHeight = 0) {
  if (!map || !mapTarget.value || !locations.length) return
  map.updateSize()
  const view = map.getView()
  view.cancelAnimations()
  view.fit(new MultiPoint(locations.map((point) => fromLonLat(point))), {
    maxZoom: 17,
    padding: [mapHeaderOffset(mapTarget.value) + 40, 64, panelHeight + 44, 44],
    duration: reducedMotion.matches ? 0 : 500,
    easing: easeOut,
  })
}

function focusResearchLocation(location: ResearchLocation, panelHeight: number, zoomIn: boolean) {
  if (!map || !mapTarget.value) return
  map.updateSize()
  const view = map.getView()
  const zoom = view.getZoom() ?? 15
  const position = fromLonLat(location, view.getProjection())
  view.cancelAnimations()
  view.fit(new Point(position), {
    maxZoom: zoomIn ? Math.max(15, zoom) : zoom,
    padding: [mapHeaderOffset(mapTarget.value), 0, panelHeight, 0],
    duration: reducedMotion.matches ? 0 : 500,
    easing: easeOut,
  })
}

function keepDraftVisible(location: ResearchLocation, panelHeight: number) {
  if (!map || !mapTarget.value) return
  const size = map.getSize()
  if (!size) return
  const height = size?.[1]
  if (height === undefined) return

  const view = map.getView()
  const coordinate = fromLonLat(location, view.getProjection())
  const pixel = map.getPixelFromCoordinate(coordinate)
  const [x, y] = pixel
  if (x === undefined || y === undefined) return

  const top = mapHeaderOffset(mapTarget.value)
  const bottom = height - panelHeight
  const markerClearance = 24
  if (bottom <= top || (y >= top + markerClearance && y <= bottom - markerClearance)) return

  const visibleCenterY = (top + bottom) / 2
  const center = map.getCoordinateFromPixel([x, height / 2 + y - visibleCenterY])
  view.cancelAnimations()
  view.animate({ center, duration: reducedMotion.matches ? 0 : 500, easing: easeOut })
}

function focusPlace(place: PlaceResult) {
  const view = map?.getView()
  if (!view) return
  view.cancelAnimations()
  if (place.bounds) {
    view.fit(transformExtent(place.bounds, 'EPSG:4326', view.getProjection()), {
      padding: [70, 30, 40, 30],
      maxZoom: 17,
      duration: 250,
    })
  } else {
    view.animate({ center: fromLonLat(place.location), zoom: 16, duration: 250 })
  }
}

let dragStart: { pointer: number; x: number; percent: number } | undefined

function startComparisonDrag(event: PointerEvent) {
  if (!event.isPrimary || event.button !== 0) return
  const handle = event.currentTarget as HTMLElement
  handle.setPointerCapture(event.pointerId)
  dragStart = { pointer: event.pointerId, x: event.clientX, percent: comparisonPercent.value }
}

function setComparisonPercent(percent: number) {
  comparisonPercent.value = Math.min(100, Math.max(0, percent))
}

function moveComparisonDrag(event: PointerEvent) {
  const width = mapTarget.value?.clientWidth
  if (!width || dragStart?.pointer !== event.pointerId) return
  setComparisonPercent(dragStart.percent + ((event.clientX - dragStart.x) / width) * 100)
}

function endComparisonDrag(event: PointerEvent) {
  if (dragStart?.pointer === event.pointerId) dragStart = undefined
}

function moveComparisonWithKey(event: KeyboardEvent) {
  switch (event.key) {
    case 'ArrowLeft':
    case 'ArrowDown':
      setComparisonPercent(comparisonPercent.value - 5)
      break
    case 'ArrowRight':
    case 'ArrowUp':
      setComparisonPercent(comparisonPercent.value + 5)
      break
    case 'Home':
      setComparisonPercent(0)
      break
    case 'End':
      setComparisonPercent(100)
      break
    default:
      return
  }
  event.preventDefault()
}

function leaveEditor() {
  if (aiming.value || pickingTarget.value || placingPhoto.value) return false
  return explorePanel.value?.clearPhotoSelection() ?? true
}
function reviewLocations(locations: ResearchLocation[]) {
  if (matchMedia('(max-width:767px)').matches) emit('restoreJournal')
  requestAnimationFrame(() => fitTargets(locations, journalHeight()))
}
function journalHeight() {
  return props.journalOpen && matchMedia('(max-width:767px)').matches
    ? (props.journalHost?.closest('aside')?.offsetHeight ?? 0)
    : 0
}
function focusPhoto(location: ResearchLocation) {
  const mobile = matchMedia('(max-width:767px)').matches
  if (mobile) emit('restoreJournal')
  requestAnimationFrame(() => {
    focusResearchLocation(location, journalHeight(), true)
  })
}
const outingState = computed(() =>
  exploration.recording.value ? 'Recording' : exploration.current.value ? 'Paused' : undefined,
)
function openExplore() {
  if (!exploration.current.value) explorePanel.value?.open()
  else route.value = ''
}
defineExpose({
  outingState,
  openExplore,
  leaveEditor,
  openJournal,
  linkTarget: exploration.linkTarget,
  fitMyMap,
  fitTargets,
  focusResearchLocation,
  keepDraftVisible,
  focusPlace,
  showingHistoricalMap,
  showingReference,
  referenceStatus,
  terrainProvider,
})
let sourceVersion = 0
let reconnectTimer: ReturnType<typeof setInterval> | undefined
let connectivityProbe: AbortController | undefined

function setOfflineMode(enabled: boolean) {
  const area = offlineArea.value
  selectedAreaId.value = enabled && area?.completedAt ? area.id : undefined
}

function openOfflineArea(area: OfflineArea) {
  const view = map?.getView()
  if (!view) return

  view.fit(area.extent, { maxZoom: area.maxZoom })
  mapCenter.value = view.getCenter()
}

async function runOfflineOperation(
  operation: 'download' | 'refresh' | 'delete',
  work: (signal: AbortSignal) => Promise<void>,
) {
  if (offlineOperation.value) return

  offlineOperation.value = operation
  downloadError.value = ''
  const controller = new AbortController()
  downloadController = controller

  async function run() {
    await refreshOfflineAreas()
    controller.signal.throwIfAborted()
    await work(controller.signal)
  }

  try {
    if (navigator.locks) {
      await navigator.locks.request('lark-offline-map', { ifAvailable: true }, async (lock) => {
        if (!lock) throw new Error('An offline map operation is already running in another tab.')
        await run()
      })
    } else {
      await run()
    }
  } catch (error) {
    if (!controller.signal.aborted) {
      downloadError.value = error instanceof Error ? error.message : 'Offline map operation failed.'
    }
  } finally {
    await refreshOfflineAreas()
    progress.value = undefined
    offlineOperation.value = undefined
    downloadController = undefined
  }
}

function startDownload() {
  const size = map?.getSize()
  const view = map?.getView()
  if (!size || !view || offlineOperation.value) return

  const extent = view.calculateExtent(size)
  const zoom = view.getZoom() ?? 0
  void navigator.storage?.persist?.().catch(() => undefined)

  void runOfflineOperation('download', async (signal) => {
    if (offlineArea.value?.completedAt) return

    const area =
      offlineArea.value ?? (await createOfflineArea('Offline map', selectOfflineView(extent, zoom)))
    progress.value = { done: area.savedTiles, total: area.tileCount }
    await downloadOfflineArea(area, signal, ({ savedTiles, tileCount }) => {
      progress.value = { done: savedTiles, total: tileCount }
    })
  })
}

function refreshSavedArea(id: string) {
  const size = map?.getSize()
  const view = map?.getView()
  if (!size || !view) return

  const extent = view.calculateExtent(size)
  const zoom = view.getZoom() ?? 0
  void runOfflineOperation('refresh', async (signal) => {
    const area = offlineArea.value
    if (area?.id !== id || !area.completedAt) return

    await refreshOfflineArea(area, selectOfflineView(extent, zoom), signal, (done, total) => {
      progress.value = { done, total }
    })
  })
}

function removeOfflineArea(id: string) {
  void runOfflineOperation('delete', async () => {
    await deleteOfflineArea(id)
    if (selectedAreaId.value === id) selectedAreaId.value = undefined
  })
}

function cancelDownload() {
  downloadController?.abort()
}

function updateBasemap() {
  const version = ++sourceVersion

  if (useOffline.value) {
    const area = localArea.value
    const source = area ? createLocalBasemap(selectedBasemap.value, area) : null
    if (area && source) {
      basemapLayer.setMaxResolution(source.getTileGrid()!.getResolution(area.minZoom) * 4)
    }
    basemapLayer.setSource(source)
    return
  }

  const config = resolveBasemapSource(selectedBasemap.value, 'online')
  const source = new XYZ({
    url: config.url,
    tileSize: config.tileSize,
    attributions:
      config.provider === 'mapbox'
        ? ({ viewState }) => {
            const [lng, lat] = toLonLat(viewState.center)
            const feedback = `https://apps.mapbox.com/feedback/#/${lng}/${lat}/${viewState.zoom}`
            return [
              config.attribution,
              `<a href="${feedback}" target="_blank" rel="noopener">Improve this map</a>`,
            ]
          }
        : config.attribution,
    minZoom: config.minZoom,
    maxZoom: config.maxZoom,
  })
  let failures = 0
  source.on('tileloadend', () => {
    failures = 0
  })
  source.on('tileloaderror', () => {
    if (version === sourceVersion && ++failures >= 3) basemapConnected.value = false
  })
  basemapLayer.setMaxResolution(Infinity)
  basemapLayer.setSource(source)
}

watch([selectedBasemap, useOffline, localArea], updateBasemap, { immediate: true })

function updateConnectivity() {
  online.value = navigator.onLine
  basemapConnected.value = navigator.onLine
}

async function checkConnection() {
  if (basemapConnected.value || !navigator.onLine || connectivityProbe) return

  const controller = new AbortController()
  connectivityProbe = controller
  try {
    const response = await fetch(resolveBasemapSource(selectedBasemap.value, 'online').thumbnail, {
      cache: 'no-store',
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5_000)]),
    })
    if (response.ok && !controller.signal.aborted) {
      basemapConnected.value = navigator.onLine
    }
  } catch {
    // Stay on offline maps until the online service answers.
  } finally {
    connectivityProbe = undefined
  }
}

// GPS position marker
const positionFeature = new Feature()

positionFeature.setStyle(
  new Style({
    image: new Circle({
      radius: 7,
      fill: new Fill({
        color: '#4285F4',
      }),
      stroke: new Stroke({
        color: '#FFFFFF',
        width: 2,
      }),
    }),
  }),
)

// The arrow points north at zero rotation and follows the map when it rotates.
const direction = new Icon({
  src:
    'data:image/svg+xml,' +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48"><path d="M24 2L32 15L24 12L16 15Z" fill="#246fe5" stroke="white" stroke-width="1.6" stroke-linejoin="round"/></svg>',
    ),
  rotateWithView: true,
})
const directionFeature = new Feature()
directionFeature.setStyle(new Style({ image: direction }))

// Keep just one in-memory reference fix for phones that omit course information.
let referenceFix: { position: Coordinate; accuracy: number } | undefined
function updateDirection(gps: Geolocation, position: Coordinate) {
  const previous = referenceFix
  const accuracy = gps.getAccuracy() ?? Infinity
  let heading = gps.getHeading()
  if (gps.getSpeed() === 0) {
    heading = undefined
  } else if (!Number.isFinite(heading) && previous) {
    const distance = getDistance(toLonLat(previous.position), toLonLat(position))
    if (distance < Math.max(5, accuracy, previous.accuracy)) {
      // Keep the last course aligned with the moving dot between reliable fixes.
      if (directionFeature.getGeometry()) directionFeature.setGeometry(new Point(position))
      if (accuracy < previous.accuracy) referenceFix = { position, accuracy }
      return
    }
    heading = Math.atan2(position[0]! - previous.position[0]!, position[1]! - previous.position[1]!)
  }
  referenceFix = { position, accuracy }
  if (heading === undefined || !Number.isFinite(heading)) {
    directionFeature.setGeometry(undefined)
    return
  }
  direction.setRotation(heading)
  directionFeature.setGeometry(new Point(position))
}

// GPS accuracy circle
const accuracyFeature = new Feature()

accuracyFeature.setStyle(
  new Style({
    fill: new Fill({
      color: 'rgba(66, 133, 244, 0.15)',
    }),
    stroke: new Stroke({
      color: 'rgba(66, 133, 244, 0.5)',
      width: 1,
    }),
  }),
)

// GPS location layer
const locationLayer = new VectorLayer({
  source: new VectorSource({
    features: [accuracyFeature, directionFeature, positionFeature],
  }),
  zIndex: 1000,
})

// Zoom controls
function changeZoom(delta: number) {
  if (!map) return

  const view = map.getView()
  const zoom = view.getZoom()

  if (zoom === undefined) return

  view.cancelAnimations()

  view.animate({
    zoom: view.getConstrainedZoom(zoom + delta),
    duration: 250,
  })
}

function resetNorth() {
  map?.getView().animate({ rotation: 0, duration: 200 })
}

function zoomIn() {
  changeZoom(1)
}

function zoomOut() {
  changeZoom(-1)
}

function centerOnLocation(position: Coordinate) {
  const view = map?.getView()
  if (!view) return
  view.animate({ center: position, zoom: Math.max(view.getZoom() ?? 17, 17), duration: 750 })
}

function clearLiveLocation() {
  referenceFix = undefined
  directionFeature.setGeometry(undefined)
  positionFeature.setGeometry(undefined)
  accuracyFeature.setGeometry(undefined)
}

function updateLocationVisibility() {
  if (!geolocation) return
  if (document.hidden) {
    resumeLocation = geolocation.getTracking()
    geolocation.setTracking(false)
    clearLiveLocation()
  } else if (resumeLocation) {
    resumeLocation = false
    geolocation.setTracking(true)
  }
}

// Request current location
function locate(onStartup = false) {
  if (!geolocation || locating.value) return

  if (!navigator.geolocation) {
    if (!onStartup) locationError.value = 'Location is unavailable in this browser.'
    return
  }
  const current = positionFeature.getGeometry()
  if (!onStartup && geolocation.getTracking() && current instanceof Point) {
    centerOnLocation(current.getCoordinates())
    return
  }
  startupLocation = onStartup
  locationError.value = ''
  locating.value = true
  if (liveLocation && document.hidden) resumeLocation = true
  else geolocation.setTracking(true)
}

// Initialize map
onMounted(() => {
  if (!mapTarget.value) return

  void refreshOfflineAreas()
  window.addEventListener('online', updateConnectivity)
  window.addEventListener('offline', updateConnectivity)
  reconnectTimer = setInterval(() => {
    void checkConnection()
  }, 15_000)

  const view = new View()

  map = new Map({
    target: mapTarget.value,
    layers: [
      basemapLayer,
      localLayer,
      overlay,
      field.line,
      field.photos,
      field.aim,
      field.editor,
      locationLayer,
      researchLayer,
    ],
    controls: defaultControls({
      zoom: false,
      attribution: true,
      rotate: false,
    }),
    // Touch drags can start before the focusable map receives focus.
    interactions: defaultInteractions({ onFocusOnly: false }),
    view,
  })

  // Fit the world without blank bands on portrait screens or repeated worlds on desktop.
  view.fit(view.getProjection().getExtent())

  function updateViewport() {
    mapCenter.value = view.getCenter()
    if (mapCenter.value) {
      const [longitude, latitude] = toLonLat(mapCenter.value)
      emit('researchCenter', [longitude!, latitude!])
    }
  }
  map.addInteraction(translate)
  map.addInteraction(aimInteraction)
  updateViewport()
  map.on('moveend', updateViewport)
  map.on('movestart', dismissFeature)
  map.on('change:size', dismissFeature)
  map.on('singleclick', (event) => {
    dismissFeature()
    field.viewedId.value = undefined
    if (aiming.value) {
      pointAim(event)
      return
    }
    if (placingPhoto.value) {
      const [lon, lat] = toLonLat(event.coordinate)
      explorePanel.value?.place([lon!, lat!])
      return
    }
    if (props.placingTarget) {
      const [longitude, latitude] = toLonLat(event.coordinate)
      emit('placeTarget', [longitude!, latitude!])
      return
    }

    if (!props.movingPin && !pickingTarget.value) {
      const shot = photoAtPixel(event.map, event.pixel)
      if (typeof shot === 'string') {
        explorePanel.value?.edit(shot)
        return
      }
    }
    const id = event.map.forEachFeatureAtPixel(event.pixel, (feature) => feature.getId(), {
      layerFilter: (layer) => layer === researchLayer,
      hitTolerance: 9,
    })
    if (pickingTarget.value) {
      if (typeof id === 'string') explorePanel.value?.finishPicking(id)
      return
    }
    if (typeof id === 'string') {
      emit('openTarget', id)
      return
    }
    const [x, y] = event.pixel
    const size = event.map.getSize()
    const layer = props.referenceLayer
    if (!size || !hasFeatures(layer) || !canInspect(x!)) return clearSelection()
    const [lon, lat] = toLonLat(event.coordinate)
    selection.value = {
      layer,
      location: [lon!, lat!],
      x: (100 * x!) / size[0]!,
      y: (100 * y!) / size[1]!,
    }
  })
  map.on('pointermove', (event) => {
    if (event.dragging || !mapTarget.value) return
    const overTarget =
      !props.placingTarget &&
      (event.map.hasFeatureAtPixel(event.pixel, {
        layerFilter: (layer) => layer === researchLayer,
        hitTolerance: 4,
      }) ||
        (!props.movingPin && !!photoAtPixel(event.map, event.pixel)))
    mapTarget.value.classList.toggle(
      'over-target',
      overTarget || (!props.placingTarget && canInspect(event.pixel[0]!)),
    )
  })
  view.on('change:rotation', () => {
    mapRotation.value = view.getRotation()
  })

  // Initialize geolocation
  geolocation = new Geolocation({
    projection: view.getProjection(),
    trackingOptions: {
      enableHighAccuracy: true,
      timeout: 15000,
      maximumAge: 0,
    },
  })

  // Handle successful location lookup
  geolocation.on('change', () => {
    if (!geolocation?.getTracking()) return

    const position = geolocation.getPosition()

    if (!position) return

    locationError.value = ''
    positionFeature.setGeometry(new Point(position))

    accuracyFeature.setGeometry(geolocation.getAccuracyGeometry() ?? undefined)

    const [lon, lat] = toLonLat(position)
    exploration.receive({
      location: [lon!, lat!],
      time: Date.now(),
      accuracy: geolocation.getAccuracy() ?? Infinity,
      altitude: geolocation.getAltitude(),
    })
    if (liveLocation) updateDirection(geolocation, position)
    if (!locating.value) return
    const opening = startupLocation
    finishLookup()
    if (opening) {
      view.setZoom(13)
      view.setCenter(position)
    } else {
      centerOnLocation(position)
    }
  })

  function finishLookup() {
    startupLocation = false
    locating.value = false
    if (!liveLocation && !exploration.recording.value) geolocation?.setTracking(false)
  }

  geolocation.on('error', (error) => {
    if (!geolocation?.getTracking()) return
    if (locating.value && !startupLocation) locationError.value = error.message
    finishLookup()
    if (liveLocation) clearLiveLocation()
    exploration.interrupt()
    if (error.code === 1) {
      geolocation.setTracking(false)
      if (exploration.recording.value) {
        exploration.pause()
        exploration.error.value = 'Location permission denied. Enable location and resume.'
      }
    }
  })

  // A late GPS fix must not override a pan, search, or selected target.
  function cancelStartupLocation() {
    if (startupLocation) finishLookup()
  }
  document.addEventListener('visibilitychange', updateLocationVisibility)
  view.once(['change:center', 'change:resolution'], cancelStartupLocation)
  map.once('pointerdrag', cancelStartupLocation)
  locate(true)
})

// Cleanup
onBeforeUnmount(() => {
  sourceVersion++
  window.removeEventListener('online', updateConnectivity)
  window.removeEventListener('offline', updateConnectivity)
  clearInterval(reconnectTimer)
  connectivityProbe?.abort()
  cancelDownload()
  geolocation?.setTracking(false)
  document.removeEventListener('visibilitychange', updateLocationVisibility)
  geolocation?.dispose()
  map?.dispose()
})
</script>

<template>
  <div class="map-container" @keydown.esc="dismissFeature">
    <div
      ref="mapTarget"
      class="map-canvas"
      :class="{ 'placing-target': placingTarget || placingPhoto || !!aiming }"
      tabindex="0"
      aria-label="Map"
    ></div>

    <FeaturePopup
      v-if="selection"
      :selection="selection"
      @empty="clearSelection"
      @close="dismissFeature"
    />
    <div v-if="comparisonTarget" class="map-comparison">
      <div
        class="comparison-divider"
        :style="{ left: comparisonPercent + '%' }"
        aria-hidden="true"
      ></div>
      <div
        class="comparison-handle"
        :class="{ 'moving-handle': movingPin }"
        :style="{ left: 'clamp(22px, ' + comparisonPercent + '%, calc(100% - 22px))' }"
        role="slider"
        tabindex="0"
        aria-label="Overlay reveal"
        aria-valuemin="0"
        aria-valuemax="100"
        :aria-valuenow="Math.round(comparisonPercent)"
        @pointerdown="startComparisonDrag"
        @pointermove="moveComparisonDrag"
        @lostpointercapture="endComparisonDrag"
        @keydown="moveComparisonWithKey"
      >
        <span class="comparison-grip" aria-hidden="true"></span>
      </div>
    </div>

    <ExplorePanel
      ref="explorePanel"
      :session="exploration"
      :strip-host="stripHost"
      :journal-host="journalHost"
      @restore-journal="emit('restoreJournal')"
      :journal-open="journalOpen"
      :drop-location="photoDropLocation"
      @show-journal="emit('showJournal')"
      @close-journal="emit('closeJournal')"
      :aiming="!!aiming"
      v-model:picking="pickingTarget"
      v-model:draft="photoDraft"
      @view-photo="field.viewedId.value = $event"
      @focus-photo="focusPhoto"
      @aim="aimPhoto"
      :hidden="placingTarget || layersOpen || basemapsOpen || !!aiming"
      v-model:placing="placingPhoto"
      v-model:route="route"
      v-model:outing="outing"
      @review-locations="reviewLocations"
      @fit="fitTargets"
      @mark="emit('placeTarget', $event)"
      @refresh="emit('refreshTargets')"
      @open-target="emit('linkedTarget', $event)"
    />
    <div v-if="aiming" class="research-status move-status aim-status">
      <strong
        >Photo direction {{ bearing === undefined ? '' : Math.round(bearing) + '° T' }}</strong
      >
      <span>Tap a landmark or drag from the camera.</span>
      <span v-if="aimError" role="alert">{{ aimError }}</span>
      <div>
        <Button label="Cancel" size="small" text @click="finishAim()" />
        <Button
          label="Save photo"
          size="small"
          :disabled="bearing === undefined"
          @click="finishAim(true)"
        />
      </div>
    </div>
    <div v-show="!aiming && !pickingTarget" class="map-tool-overlay">
      <MapControls
        :locating="locating"
        :rotation="mapRotation"
        @zoom-in="zoomIn"
        @zoom-out="zoomOut"
        @locate="locate"
        @reset-north="resetNorth"
      />

      <BasemapToggle
        v-model="selectedBasemap"
        :offline-area="offlineArea"
        :offline-enabled="viewingOfflineArea"
        :use-offline="useOffline"
        :offline-operation="offlineOperation"
        :progress="progress"
        :download-error="downloadError"
        @update:offline-enabled="setOfflineMode"
        @download="startDownload"
        @refresh-offline-area="refreshSavedArea"
        @delete-offline-area="removeOfflineArea"
        @cancel-download="cancelDownload"
        @open-offline-area="openOfflineArea"
        @expanded-change="basemapsOpen = $event"
      />
      <Button
        v-if="!journalOpen"
        class="layers-trigger map-circle-button"
        severity="secondary"
        aria-label="Research layers"
        title="Research"
        aria-controls="map-layers"
        :aria-expanded="layersOpen"
        @click="emit('toggleLayers')"
      >
        <MapIcon name="layers" />
      </Button>
    </div>

    <a
      v-if="usingMapbox"
      class="mapbox-logo"
      href="https://www.mapbox.com/"
      target="_blank"
      rel="noopener"
    >
      <img :src="mapboxLogo" alt="Mapbox" width="88" height="23" />
    </a>

    <div v-if="overlayLoading" class="reference-loading" role="status">
      <i class="pi pi-spinner pi-spin" aria-hidden="true" />
      {{ overlayLoading }}
    </div>

    <div v-if="viewingOfflineArea && !localArea" class="offline-coverage" role="status">
      Outside downloaded area
    </div>

    <div v-if="movingPin" class="research-status move-status">
      <strong>{{ selectedResearchTarget?.name }}</strong>
      <span>Tap the map or drag the crosshair.</span>
      <span aria-live="polite">{{ movingPin[1].toFixed(6) }}, {{ movingPin[0].toFixed(6) }}</span>
      <span v-if="moveError" role="alert">{{ moveError }}</span>
      <div>
        <Button label="Cancel" size="small" text @click="emit('cancelPlacement')" />
        <Button
          text
          icon="pi pi-check"
          label="Save location"
          size="small"
          :disabled="!changedLocation"
          @click="emit('saveMove')"
        />
      </div>
    </div>
    <div v-else-if="placingTarget" class="research-status" role="status">
      Tap the map to mark a location.
      <Button
        label="Cancel"
        size="small"
        text
        severity="secondary"
        @click="emit('cancelPlacement')"
      />
    </div>
    <div v-else-if="overlayError" class="research-status overlay-error" role="status">
      {{ overlayError }}
      <Button
        v-if="online && !viewingOfflineArea"
        label="Retry"
        size="small"
        text
        @click="retry++"
      />
    </div>

    <!-- GPS error message -->
    <div v-if="locationError" class="location-error" role="alert">
      {{ locationError }}
    </div>
  </div>
</template>

<style scoped>
.map-container {
  flex: 1;
  min-height: 0;
  position: relative;
  width: 100%;
  height: 100%;
}

.map-canvas {
  background: var(--lark-page);
  width: 100%;
  height: 100%;
}

.map-canvas :deep(.ol-viewport) {
  touch-action: none;
}

.map-canvas.over-target {
  cursor: pointer;
}

.map-canvas.placing-target {
  cursor: crosshair;
}

.map-comparison {
  position: absolute;
  inset: 0;
  z-index: 3;
  overflow: hidden;
  pointer-events: none;
}

.comparison-divider {
  position: absolute;
  inset-block: 0;
  width: 2px;
  transform: translateX(-50%);
  background: #fff;
  box-shadow: 0 0 3px #000;
}

.comparison-handle {
  position: absolute;
  top: 50%;
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  transform: translate(-50%, -50%);
  cursor: ew-resize;
  pointer-events: auto;
  touch-action: none;
  user-select: none;
}

.comparison-grip {
  width: 8px;
  height: 14px;
  border-inline: 2px solid currentColor;
}

.comparison-handle.moving-handle {
  top: 30%;
}
.comparison-handle:focus-visible {
  outline: 2px solid var(--map-control-ink);
  outline-offset: 2px;
}

.reference-loading {
  position: absolute;
  z-index: 11;
  bottom: var(--map-loading-bottom, calc(12px + var(--app-safe-bottom)));
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 8px;
  max-width: calc(100% - 2 * (var(--map-control-width) + var(--map-control-inset) + 6px));
  padding: 8px 12px;
  border: 1px solid var(--lark-line);
  border-radius: 10px;
  background: var(--map-control-surface);
  box-shadow: var(--map-control-shadow);
  color: var(--map-control-ink);
  font-size: 13px;
  pointer-events: none;
}

.reference-loading i {
  color: var(--lark-action);
}

@media (prefers-reduced-motion: reduce) {
  .reference-loading i {
    animation: none;
  }
}

.research-status.move-status {
  display: grid;
  gap: 5px;
  left: 50%;
  transform: translateX(-50%);
  width: 300px;
  max-width: calc(100% - 24px);
  padding: 12px 16px;
  border-radius: 12px;
  box-shadow: var(--map-control-shadow);
  font-variant-numeric: tabular-nums;
}
.move-status strong {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.move-status > div {
  display: flex;
  justify-content: space-between;
  margin-top: 4px;
}
.move-status :deep(.p-button) {
  min-height: 42px;
}
.research-status {
  position: absolute;
  z-index: 5;
  left: 12px;
  bottom: calc(84px + var(--app-safe-bottom));
  max-width: calc(100% - 80px);
  padding: 5px 8px;
  border-radius: 6px;
  background: var(--lark-panel);
  color: var(--map-control-ink);
  font-size: 13px;
}

.overlay-error {
  z-index: 11;
  bottom: var(--map-loading-bottom, calc(84px + var(--app-safe-bottom)));
}

.map-tool-overlay {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.map-tool-overlay :deep(.map-circle-button) {
  width: var(--map-control-width);
  height: var(--map-control-width);
  padding: 0;
}

.comparison-handle,
.map-tool-overlay :deep(.map-circle-button) {
  border-radius: 50%;
  border: 1px solid var(--lark-line);
  background: var(--map-control-surface);
  color: var(--map-control-ink);
  box-shadow: var(--map-control-shadow);
}

.map-tool-overlay :deep(.map-circle-button .pi) {
  font-size: 21px;
}

@media (hover: hover) {
  .comparison-handle:hover,
  .map-tool-overlay :deep(.map-circle-button:hover) {
    background: var(--map-control-hover);
  }
}

.map-tool-overlay :deep(button:focus-visible) {
  outline: 2px solid var(--map-control-ink);
  outline-offset: 2px;
}

.layers-trigger {
  position: absolute;
  right: var(--map-control-inset);
  bottom: calc(12px + var(--app-safe-bottom));
  z-index: 5;
  pointer-events: auto;
}

.offline-coverage {
  position: absolute;
  left: 12px;
  bottom: calc(52px + var(--app-safe-bottom));
  z-index: 4;
  padding: 5px 8px;
  border-radius: 6px;
  background: var(--map-control-surface);
  color: var(--map-control-ink);
  font-size: 12px;
  pointer-events: none;
}

.location-error {
  position: absolute;
  top: calc(200px + var(--map-header-offset, 0px));
  right: 12px;
  max-width: 250px;
  padding: 12px;
  border-radius: 6px;
  background: var(--lark-panel);
  color: var(--lark-error);
  z-index: 5;
}

.mapbox-logo {
  position: absolute;
  bottom: calc(16px + var(--app-safe-bottom));
  left: 52px;
  height: 23px;
}

.map-container:has(.ol-attribution:not(.ol-collapsed)) .mapbox-logo,
.map-container:has(.reference-loading) .mapbox-logo {
  bottom: calc(54px + var(--app-safe-bottom));
}

:deep(.ol-attribution) {
  left: 12px;
  right: auto;
  bottom: calc(12px + var(--app-safe-bottom));
  text-align: left;
  max-width: calc(100% - 108px);
}

:deep(.ol-attribution:not(.ol-collapsed)) {
  background: var(--lark-panel);
}

:deep(.ol-attribution ul),
:deep(.ol-attribution a) {
  color: var(--map-control-ink);
  text-shadow: none;
}

:deep(.ol-attribution button) {
  background: var(--p-button-secondary-background);
  color: var(--p-button-secondary-color);
  border: 1px solid var(--p-button-secondary-border-color);
  border-radius: 6px;
  width: 32px;
  height: 32px;
  margin: 0;
  cursor: pointer;
}

:deep(.ol-attribution button:hover) {
  background: var(--p-button-secondary-hover-background);
}

:deep(.ol-attribution.ol-collapsed) {
  background: transparent;
}
</style>
