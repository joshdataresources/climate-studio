import maplibregl from 'maplibre-gl'
import { toCanvas, canvasToPngBytes } from './tileCanvas'

/**
 * Flood maps published by a state, county or city rather than by FEMA.
 *
 * There is no national set of these, so each one is listed here by hand. Every entry is
 * the publisher's own live service, fetched by the browser. Each measures something
 * different from FEMA and from the others, which is why `shows` is on screen.
 */
export interface LocalFloodMap {
  id: string
  /** Name on the button that takes you there. */
  place: string
  publisher: string
  shows: string
  url: string
  /** West, south, east, north. Nothing is requested outside it. */
  bounds: [number, number, number, number]
  /** Where the place button goes: a spot with mapped flood areas. */
  view: { center: { lat: number; lng: number }; zoom: number }
  tileSize: 256 | 512
  tile: (z: number, x: number, y: number) => string
}

/** Below this the shapes are too small to read. */
export const LOCAL_FLOOD_MIN_ZOOM = 10

/**
 * One colour for every local map. The publishers' own colours clash with each other and
 * with the layers here (New York's is the wildfire orange), and the question the map
 * answers is "FEMA or local?", so local gets a colour nothing else uses.
 */
export const LOCAL_FLOOD_COLOR = [219, 39, 119] as const

const HALF = 20037508.342789244

/** Large tiles, so a screen needs about a quarter as many requests. */
const EXPORT_SIZE = 512

/** An ArcGIS MapServer draws any box rather than serving z/x/y tiles. */
function exportUrl(server: string, layers: string, z: number, x: number, y: number, dpi = 96): string {
  const size = (2 * HALF) / 2 ** z
  const query = new URLSearchParams({
    bbox: [x * size - HALF, HALF - (y + 1) * size, (x + 1) * size - HALF, HALF - y * size].join(','),
    bboxSR: '3857',
    imageSR: '3857',
    size: `${EXPORT_SIZE},${EXPORT_SIZE}`,
    format: 'png32',
    transparent: 'true',
    layers: `show:${layers}`,
    dpi: String(dpi),
    f: 'image',
  })
  return `${server}/export?${query}`
}

const CALIFORNIA = 'https://utility.arcgis.com/usrsvcs/servers/69889c3b9c13475eb3fdb3c78363a369/rest/services/Boundaries/BAM/MapServer'
const NEW_YORK = 'https://tiles.arcgis.com/tiles/8cuieNI8NbqQZQVJ/arcgis/rest/services/DEP_Stormwater_Flood_Extreme_SLR_2080s/MapServer'
const AUSTIN = 'https://maps.austintexas.gov/arcgis/rest/services/Shared/Floodplain/MapServer'
const CHARLOTTE = 'https://meckgis.mecklenburgcountync.gov/server/rest/services/CommunityFloodplain/MapServer'

export const LOCAL_FLOOD_MAPS: readonly LocalFloodMap[] = [
  {
    id: 'california',
    place: 'California',
    publisher: 'California Department of Water Resources',
    shows: '100- and 200-year floodplains from state, regional and Army Corps studies',
    url: 'https://gis.bam.water.ca.gov/bam/',
    bounds: [-124.5, 32.5, -114.1, 42.05],
    view: { center: { lat: 38.6, lng: -121.5 }, zoom: 11 },
    // The service also carries FEMA's own maps. Left out: they are the layer beneath.
    // 7 regional studies, 8 state awareness maps, 9 and 11 Army Corps 100- and 200-year.
    tileSize: EXPORT_SIZE,
    tile: (z, x, y) => exportUrl(CALIFORNIA, '7,8,9,11', z, x, y),
  },
  {
    id: 'new-york',
    place: 'New York City',
    publisher: 'NYC Department of Environmental Protection',
    shows: 'Extreme rain (about 3.5 inches in an hour) with 2080 sea level: water 4 inches or deeper, or future high tides',
    url: 'https://data.cityofnewyork.us/d/9i7c-xyvv',
    bounds: [-74.26, 40.49, -73.69, 40.92],
    view: { center: { lat: 40.61, lng: -73.85 }, zoom: 12 },
    tileSize: 256,
    tile: (z, x, y) => `${NEW_YORK}/tile/${z}/${y}/${x}`,
  },
  {
    id: 'austin',
    place: 'Austin',
    publisher: 'City of Austin',
    shows: 'Floodplain if all land were built out as zoning allows',
    url: 'https://www.austintexas.gov/watershed-protection/floodplain-management',
    bounds: [-98.2, 30.0, -97.3, 30.7],
    view: { center: { lat: 30.27, lng: -97.74 }, zoom: 12 },
    // Drawn only at scales closer than 1:20,000. ArcGIS works the scale out from the dpi,
    // so a lower dpi brings a wider tile under the limit (as in femaFloodTiles.ts).
    tileSize: EXPORT_SIZE,
    tile: (z, x, y) => exportUrl(AUSTIN, '0', z, x, y, Math.min(96, Math.max(3, 96 / 2 ** (14 - z)))),
  },
  {
    id: 'charlotte',
    place: 'Charlotte',
    publisher: 'Mecklenburg County',
    shows: 'Community floodplain under future development',
    url: 'https://www.charlottenc.gov/Services/Stormwater/Flood-Preparedness/Flooding-and-Maps',
    bounds: [-81.07, 35.0, -80.54, 35.52],
    view: { center: { lat: 35.2, lng: -80.83 }, zoom: 12 },
    tileSize: EXPORT_SIZE,
    tile: (z, x, y) => exportUrl(CHARLOTTE, '0', z, x, y),
  },
]

export const localFloodLayerId = (id: string) => `local-flood-${id}`

const PROTOCOL = 'localflood'

export const localFloodTileUrl = (id: string) => `${PROTOCOL}://${id}/{z}/{x}/{y}`

/** Repaint every drawn pixel in the local colour, keeping how solid each one is. */
export function recolorLocalFloodPixels(pixels: Uint8ClampedArray): void {
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] === 0) continue
    pixels[i] = LOCAL_FLOOD_COLOR[0]
    pixels[i + 1] = LOCAL_FLOOD_COLOR[1]
    pixels[i + 2] = LOCAL_FLOOD_COLOR[2]
  }
}

let registered = false

/**
 * Register the `localflood://` protocol. Idempotent.
 *
 * A failed request throws, so the map reports it and the card can say so. A blank tile
 * would read as "no flood risk here".
 */
export function registerLocalFloodTileProtocol(): void {
  if (registered) return
  registered = true

  // The map loads 16 images at a time by default, across every layer. Slow FEMA and Earth
  // Engine tiles fill those slots and these never start: after a jump they stayed blank for
  // over 15 seconds. The browser still limits how many go to any one server.
  maplibregl.setMaxParallelImageRequests(64)

  maplibregl.addProtocol(PROTOCOL, async (params, abortController) => {
    const [, id, z, x, y] = params.url.match(/^localflood:\/\/([a-z-]+)\/(\d+)\/(\d+)\/(\d+)$/) ?? []
    const source = LOCAL_FLOOD_MAPS.find(m => m.id === id)
    if (!source) throw new Error(`Unknown local flood map: ${params.url}`)

    const response = await fetch(source.tile(Number(z), Number(x), Number(y)), { signal: abortController.signal })
    // New York's tiles are pre-drawn, and a tile with nothing on it does not exist.
    if (response.status === 404 && source.id === 'new-york') return { data: new ArrayBuffer(0) }
    // ArcGIS can answer an error as JSON with status 200.
    if (!response.ok || !response.headers.get('content-type')?.startsWith('image/')) {
      throw new Error(`${source.publisher}: HTTP ${response.status}`)
    }

    const bitmap = await createImageBitmap(await response.blob())
    try {
      const canvas = toCanvas(bitmap.width, bitmap.height)
      const ctx = canvas.getContext('2d') as OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D | null
      if (!ctx) throw new Error('No 2D canvas for local flood tiles')
      ctx.drawImage(bitmap, 0, 0)
      const image = ctx.getImageData(0, 0, bitmap.width, bitmap.height)
      recolorLocalFloodPixels(image.data)
      ctx.putImageData(image, 0, 0)
      return { data: await canvasToPngBytes(canvas) }
    } finally {
      bitmap.close()
    }
  })
}
