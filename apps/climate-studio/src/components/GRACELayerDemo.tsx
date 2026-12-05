/**
 * GRACE Groundwater Layer - Proof of Concept
 *
 * This component demonstrates how to add a GRACE groundwater depletion layer
 * to the map using real data from NASA's GRACE satellite.
 *
 * Usage: Import this component and add it to your map view
 */

import { useEffect, useState } from 'react'
import mapboxgl from 'maplibre-gl'

interface GRACELayerProps {
  map: mapboxgl.Map | null
  aquifer?: 'high_plains' | 'central_valley' | 'mississippi_embayment' | 'all'
  resolution?: number
}

// The groundwater endpoint accepts H3 resolutions 6-8 for viewport queries.
function graceResolution(zoom: number): number {
  if (zoom < 7) return 6
  if (zoom < 9) return 7
  return 8
}

export function GRACELayer({ map, aquifer = 'high_plains', resolution = 6 }: GRACELayerProps) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Bumped by pan/zoom to refetch; the effect must not depend on its own result.
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    if (!map) return

    // Adaptive resolution based on zoom level
    const currentZoom = map.getZoom()
    const adaptiveResolution = graceResolution(currentZoom)

    console.log(`📊 GRACE: zoom=${currentZoom.toFixed(1)}, resolution=${adaptiveResolution}`)

    const loadGRACEData = async () => {
      setLoading(true)
      setError(null)

      try {
        const bounds = map.getBounds()
        const boundsParam = encodeURIComponent(JSON.stringify({
          west: bounds.getWest(),
          east: bounds.getEast(),
          south: bounds.getSouth(),
          north: bounds.getNorth()
        }))

        // Same-origin /api goes through the Vite proxy to the Flask server.
        const response = await fetch(
          `/api/climate/groundwater?bounds=${boundsParam}&resolution=${adaptiveResolution}`,
          { signal: AbortSignal.timeout(60000) }
        )
        if (!response.ok) {
          throw new Error(`Groundwater service returned ${response.status}`)
        }
        const data = await response.json()
        if (data.error) {
          throw new Error(data.error)
        }

        console.log('🌍 GRACE data loaded:', {
          features: data.features?.length,
          aquifer,
          resolution
        })

        // Add the GRACE data source
        if (!map.getSource('grace-groundwater')) {
          map.addSource('grace-groundwater', {
            type: 'geojson',
            data: data
          })
        } else {
          const source = map.getSource('grace-groundwater') as mapboxgl.GeoJSONSource
          source.setData(data)
        }

        // Find the first label layer to insert GRACE layers before labels
        const layers = map.getStyle().layers
        let firstLabelLayerId: string | undefined
        for (const layer of layers) {
          if (layer.type === 'symbol' && layer.layout && layer.layout['text-field']) {
            firstLabelLayerId = layer.id
            break
          }
        }

        // Add fill layer showing depletion with color gradient
        if (!map.getLayer('grace-groundwater-fill')) {
          map.addLayer({
            id: 'grace-groundwater-fill',
            type: 'fill',
            source: 'grace-groundwater',
            paint: {
              'fill-color': [
                'interpolate',
                ['linear'],
                ['get', 'trendCmPerYear'],
                -3,   '#8b0000',  // Dark red - severe depletion
                -2,   '#dc143c',  // Crimson - high depletion
                -1,   '#ff6347',  // Tomato - moderate depletion
                -0.5, '#ffa500',  // Orange - mild depletion
                0,    '#90ee90',  // Light green - stable
                0.5,  '#32cd32',  // Lime green - recharge
                1,    '#228b22'   // Forest green - strong recharge
              ],
              'fill-opacity': 0.7  // Slightly more opaque to stand out
            }
          }, firstLabelLayerId) // Insert before labels so text is readable
        }

        // Add border layer for hexagons (hexacomb pattern) - on top of fill
        if (!map.getLayer('grace-groundwater-border')) {
          map.addLayer({
            id: 'grace-groundwater-border',
            type: 'line',
            source: 'grace-groundwater',
            paint: {
              'line-color': '#ffffff',  // White borders for better contrast
              'line-width': [
                'interpolate',
                ['linear'],
                ['zoom'],
                3, 1.5,     // Thicker lines when zoomed out
                6, 2,
                10, 2.5     // Even thicker when zoomed in
              ],
              'line-opacity': 0.9  // Very visible borders for hexacomb pattern
            }
          }, firstLabelLayerId) // Also before labels
        }

        // Add click handler for popup
        map.on('click', 'grace-groundwater-fill', (e) => {
          if (!e.features || e.features.length === 0) return

          const feature = e.features[0]
          const props = feature.properties

          if (!props) return

          const html = `
            <div style="padding: 10px; min-width: 200px;">
              <h3 style="margin: 0 0 10px 0; font-size: 14px; font-weight: bold;">
                ${props.aquifer || 'GRACE Groundwater Data'}
              </h3>
              <div style="font-size: 12px;">
                <div style="margin: 5px 0;">
                  <strong>Trend:</strong> ${parseFloat(props.trendCmPerYear).toFixed(2)} cm/year
                </div>
                <div style="margin: 5px 0;">
                  <strong>Total Change:</strong> ${parseFloat(props.totalChangeCm).toFixed(1)} cm
                </div>
                <div style="margin: 5px 0;">
                  <strong>Status:</strong>
                  <span style="color: ${getStatusColor(props.status)};">
                    ${formatStatus(props.status)}
                  </span>
                </div>
              </div>
              <div style="margin-top: 10px; font-size: 10px; color: #666;">
                Data: NASA GRACE satellite
              </div>
            </div>
          `

          new mapboxgl.Popup()
            .setLngLat(e.lngLat)
            .setHTML(html)
            .addTo(map)
        })

        // Change cursor on hover
        map.on('mouseenter', 'grace-groundwater-fill', () => {
          map.getCanvas().style.cursor = 'pointer'
        })

        map.on('mouseleave', 'grace-groundwater-fill', () => {
          map.getCanvas().style.cursor = ''
        })

        setLoading(false)
      } catch (err) {
        console.error('❌ Failed to load GRACE data:', err)
        setError(err instanceof Error ? err.message : 'Failed to load GRACE data')
        setLoading(false)
      }
    }

    loadGRACEData()

    // Track current resolution to reload when it changes
    let currentResolution = adaptiveResolution

    // Add zoom listener to reload data when crossing resolution boundaries
    const handleZoom = () => {
      const zoom = map.getZoom()

      // Calculate what resolution we should be at
      const newResolution = graceResolution(zoom)

      // Reload if resolution changed
      if (newResolution !== currentResolution) {
        console.log(`🔄 Resolution changed: ${currentResolution} → ${newResolution}`)
        currentResolution = newResolution
        setReloadKey(k => k + 1)
      }
    }

    // Add moveend listener to reload data when panning (but not on every tiny move)
    let moveTimeout: NodeJS.Timeout
    const handleMoveEnd = () => {
      clearTimeout(moveTimeout)
      moveTimeout = setTimeout(() => {
        setReloadKey(k => k + 1) // Force reload after pan
      }, 500) // Debounce 500ms
    }

    map.on('zoom', handleZoom)
    map.on('moveend', handleMoveEnd)

    // Cleanup
    return () => {
      map.off('zoom', handleZoom)
      map.off('moveend', handleMoveEnd)

      if (map.getLayer('grace-groundwater-fill')) {
        map.removeLayer('grace-groundwater-fill')
      }
      if (map.getLayer('grace-groundwater-border')) {
        map.removeLayer('grace-groundwater-border')
      }
      if (map.getSource('grace-groundwater')) {
        map.removeSource('grace-groundwater')
      }
    }
  }, [map, aquifer, resolution, reloadKey])

  // Helper functions
  function getStatusColor(status: string): string {
    switch (status) {
      case 'severe_depletion': return '#dc143c'
      case 'moderate_depletion': return '#ff6347'
      case 'stable': return '#90ee90'
      case 'recharge': return '#32cd32'
      default: return '#666'
    }
  }

  function formatStatus(status: string): string {
    return status.split('_').map(word =>
      word.charAt(0).toUpperCase() + word.slice(1)
    ).join(' ')
  }

  if (!error && !loading) return null

  return (
    <div
      role={error ? 'alert' : 'status'}
      data-testid="grace-status"
      style={{
        position: 'absolute',
        top: 10,
        left: 10,
        zIndex: 1000,
        background: error ? 'rgba(120, 0, 0, 0.9)' : 'rgba(0, 0, 0, 0.7)',
        color: 'white',
        padding: '10px 14px',
        borderRadius: 5,
        fontSize: 12,
        maxWidth: 360
      }}
    >
      {error
        ? `Could not load GRACE groundwater data: ${error}`
        : 'Loading GRACE groundwater data…'}
    </div>
  )
}
