'use client'

import { useState, useCallback, useEffect, useRef } from 'react'
import {
  APIProvider,
  Map,
  AdvancedMarker,
  InfoWindow,
  useAdvancedMarkerRef,
  useMap,
} from '@vis.gl/react-google-maps'
import type { Location } from '@/lib/types'
import FeedbackModal from './FeedbackModal'

function NewBadge({ className = '' }: { className?: string }) {
  return (
    <span
      className={`inline-block text-[9px] font-bold uppercase tracking-wider bg-holiday-red text-white px-1.5 py-0.5 rounded ${className}`}
    >
      New
    </span>
  )
}

const PHOENIX_CENTER = { lat: 33.4484, lng: -111.9 }
const NEAR_ME_RADIUS_MILES = 10

const DARK_MAP_STYLE = [
  { elementType: 'geometry', stylers: [{ color: '#1a2e1a' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#8ec07c' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#0d1a0f' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#2d4a2d' }] },
  { featureType: 'road', elementType: 'geometry.stroke', stylers: [{ color: '#1a2e1a' }] },
  { featureType: 'road', elementType: 'labels.text.fill', stylers: [{ color: '#9ca3af' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#3d6b3d' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#0d2e3a' }] },
  { featureType: 'poi.park', elementType: 'geometry', stylers: [{ color: '#1a3a1a' }] },
  { featureType: 'administrative', elementType: 'geometry.stroke', stylers: [{ color: '#2d4a2d' }] },
  { featureType: 'transit', stylers: [{ visibility: 'off' }] },
  { featureType: 'poi', stylers: [{ visibility: 'simplified' }] },
]

// Haversine distance in miles
function distanceMiles(lat1: number, lng1: number, lat2: number, lng2: number) {
  const R = 3958.8
  const dLat = ((lat2 - lat1) * Math.PI) / 180
  const dLng = ((lng2 - lng1) * Math.PI) / 180
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
    Math.cos((lat2 * Math.PI) / 180) *
    Math.sin(dLng / 2) ** 2
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

/* "Zoom to me" is a different job from "Near Me".
   Near Me is a RADIUS FILTER: it opens the list and zooms OUT to 12 to show everything within
   NEAR_ME_RADIUS_MILES. Ryan asked for the opposite, to zoom IN on where you are standing, so
   this is its own control and deliberately does not touch the filter or open the list.
   Keyed by a counter so tapping it again re-centres even when the coordinates have not moved. */
function MapFlyTo({ to }: { to: { lat: number; lng: number; zoom: number; key: number } | null }) {
  const map = useMap()
  useEffect(() => {
    if (!map || !to) return
    map.panTo({ lat: to.lat, lng: to.lng })
    map.setZoom(to.zoom)
  }, [map, to])
  return null
}

// Pans map when selectedLocation or userCoords changes
function MapPanner({
  location,
  userCoords,
}: {
  location: Location | null
  userCoords: { lat: number; lng: number } | null
}) {
  const map = useMap()
  useEffect(() => {
    if (map && location) {
      map.panTo({ lat: location.lat, lng: location.lng })
      map.setZoom(15)
    }
  }, [map, location])

  useEffect(() => {
    if (map && userCoords && !location) {
      map.panTo(userCoords)
      map.setZoom(12)
    }
  }, [map, userCoords, location])

  return null
}

interface MarkerWithInfoProps {
  location: Location
  onClick: (loc: Location) => void
  selected: boolean
  onClose: () => void
  onFeedback: (loc: Location) => void
  distanceLabel?: string
}

function LocationMarker({ location, onClick, selected, onClose, onFeedback, distanceLabel }: MarkerWithInfoProps) {
  const [markerRef, marker] = useAdvancedMarkerRef()

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: location.lat, lng: location.lng }}
        onClick={() => onClick(location)}
        title={location.address}
      >
        <div className="holiday-marker">🎄</div>
      </AdvancedMarker>

      {selected && marker && (
        <InfoWindow anchor={marker} onCloseClick={onClose} headerDisabled>
          <div className="bg-holiday-green-dark text-white rounded-xl overflow-hidden min-w-[220px] max-w-[280px]">
            <div className="bg-holiday-green px-4 py-3 flex items-start gap-2">
              <span className="text-lg flex-shrink-0 mt-0.5">📍</span>
              <div className="flex-1">
                <p className="text-sm font-semibold leading-snug">
                  {location.address}
                  {location.isNew && <NewBadge className="ml-1.5 align-middle" />}
                </p>
                {distanceLabel && (
                  <p className="text-xs text-white/60 mt-0.5">📏 {distanceLabel}</p>
                )}
              </div>
              <button
                onClick={onClose}
                className="flex-shrink-0 text-white/60 hover:text-white text-lg leading-none ml-1 -mt-0.5"
                aria-label="Close"
              >
                ×
              </button>
            </div>
            {location.description && (
              <p className="px-4 py-3 text-sm text-white/80 leading-relaxed border-t border-white/10">
                {location.description}
              </p>
            )}
            <div className="px-4 py-3 border-t border-white/10 space-y-2">
              <a
                href={`https://www.google.com/maps/dir/?api=1&destination=${location.lat},${location.lng}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-1.5 w-full text-sm bg-holiday-green hover:bg-holiday-green-light text-white font-medium py-2 px-3 rounded-lg transition-colors"
              >
                🗺️ Get Directions
              </a>
              <button
                onClick={() => onFeedback(location)}
                className="w-full text-sm bg-white/10 hover:bg-white/20 text-white font-medium py-2 px-3 rounded-lg transition-colors"
              >
                💬 Give Feedback / Report
              </button>
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  )
}

interface MapViewProps {
  locations: Location[]
}

export default function MapView({ locations: initial }: MapViewProps) {
  /* Pick up newly approved displays without a reload.
     The pages are ISR at revalidate=300, so a new visitor sees an approval within ~5 minutes,
     but someone who already has the map open sees nothing until they refresh. That is the case
     people actually hit: they open it, drive, and Ryan approves submissions behind them.
     Polls /api/locations, which now goes through the same loader the pages use, so it returns
     the same filtered and deduped set rather than raw rows.
     Only while the tab is visible: polling a backgrounded phone browser burns battery for
     nothing, and iOS throttles it anyway. */
  const [locations, setLocations] = useState<Location[]>(initial)
  useEffect(() => setLocations(initial), [initial])
  useEffect(() => {
    let stop = false
    async function refresh() {
      if (document.hidden) return
      try {
        const r = await fetch('/api/locations', { cache: 'no-store' })
        if (!r.ok) return
        const next = (await r.json()) as Location[]
        // Replace only on a real change, so React is not handed a new array every 3 minutes
        // and asked to re-render every marker for nothing.
        if (!stop && Array.isArray(next) && next.length) {
          setLocations((prev) =>
            prev.length === next.length && prev.every((p, i) => p.id === next[i].id) ? prev : next,
          )
        }
      } catch {
        /* offline or a blip: keep showing what we have, try again next tick */
      }
    }
    const id = setInterval(refresh, 180000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      stop = true
      clearInterval(id)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])

  const [selectedLocation, setSelectedLocation] = useState<Location | null>(null)
  const [feedbackLocation, setFeedbackLocation] = useState<Location | null>(null)
  const [showList, setShowList] = useState(false)
  const [search, setSearch] = useState('')
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(null)
  const [nearMeActive, setNearMeActive] = useState(false)
  const [flyTo, setFlyTo] = useState<{ lat: number; lng: number; zoom: number; key: number } | null>(null)
  const [locating, setLocating] = useState(false)
  const [geoError, setGeoError] = useState<string | null>(null)
  const [geoLoading, setGeoLoading] = useState(false)
  const activeItemRef = useRef<HTMLButtonElement>(null)

  const handleMarkerClick = useCallback((loc: Location) => setSelectedLocation(loc), [])
  const handleInfoClose = useCallback(() => setSelectedLocation(null), [])
  const handleFeedback = useCallback((loc: Location) => {
    setFeedbackLocation(loc)
    setSelectedLocation(null)
  }, [])
  const handleListClick = useCallback((loc: Location) => {
    setSelectedLocation(loc)
    if (window.innerWidth < 768) setShowList(false)
  }, [])

  useEffect(() => {
    if (selectedLocation && activeItemRef.current) {
      activeItemRef.current.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    }
  }, [selectedLocation])

  function handleLocate() {
    if (!navigator.geolocation) {
      setGeoError('This browser cannot share a location.')
      return
    }
    setLocating(true)
    setGeoError(null)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const here = { lat: pos.coords.latitude, lng: pos.coords.longitude }
        setUserCoords(here)          // drops the "You are here" marker that already exists
        setFlyTo({ ...here, zoom: 15, key: Date.now() })
        setLocating(false)
      },
      (err) => {
        setGeoError(
          err.code === err.PERMISSION_DENIED
            ? 'Location permission denied. You can still search or browse the map.'
            : 'Could not get your location.',
        )
        setLocating(false)
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 },
    )
  }

  function handleNearMe() {
    if (nearMeActive) {
      // Toggle off
      setNearMeActive(false)
      setUserCoords(null)
      setGeoError(null)
      return
    }
    if (!navigator.geolocation) {
      setGeoError('Geolocation not supported by your browser.')
      return
    }
    setGeoLoading(true)
    setGeoError(null)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude })
        setNearMeActive(true)
        setGeoLoading(false)
        setShowList(true)
        setSearch('')
      },
      () => {
        setGeoError('Location access denied. Please allow location in your browser.')
        setGeoLoading(false)
      },
      { timeout: 10000 }
    )
  }

  // Build list: filter by search, optionally by proximity, then sort
  const withDistance = locations.map(loc => ({
    ...loc,
    distance: userCoords ? distanceMiles(userCoords.lat, userCoords.lng, loc.lat, loc.lng) : null,
  }))

  const filtered = withDistance
    .filter(loc => {
      const matchesSearch =
        loc.address.toLowerCase().includes(search.toLowerCase()) ||
        (loc.description ?? '').toLowerCase().includes(search.toLowerCase())
      const withinRadius = nearMeActive && loc.distance !== null ? loc.distance <= NEAR_ME_RADIUS_MILES : true
      return matchesSearch && withinRadius
    })
    .sort((a, b) => {
      if (nearMeActive && a.distance !== null && b.distance !== null) {
        return a.distance - b.distance
      }
      return 0
    })

  // Group by city unless Near Me is active (then show flat sorted list)
  /* Use the city the loader already worked out, do not re-derive it here.
     This used to be `address.split(', ')[1]`, a second, dumber implementation of something
     getLocations() already does properly. So the sidebar showed AHWATUKEE (2) while /locations
     showed 11: the loader maps Phoenix addresses in 85044/85045/85048, and in the Ahwatukee
     pocket south of South Mountain, to Ahwatukee, and this split() knew nothing about that. The
     only two it caught were the ones with "Ahwatukee" literally in the address string.
     Same shape as the Google-Sheet-versus-Supabase split: two implementations of one idea, and
     the quieter one wins silently. (Ryan: "Why is Ahwatukee only showing 2?", 2026-12-06) */
  const getCity = (loc: Location) => loc.city || 'Other'

  const groupedByCity = !nearMeActive
    ? filtered.reduce<Record<string, typeof filtered>>((acc, loc) => {
        const city = getCity(loc)
        if (!acc[city]) acc[city] = []
        acc[city].push(loc)
        return acc
      }, {})
    : {}

  const sortedCities = Object.keys(groupedByCity).sort()

  const formatDistance = (d: number) =>
    d < 1 ? `${(d * 5280).toFixed(0)} ft` : `${d.toFixed(1)} mi`

  return (
    <APIProvider apiKey={process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY!}>
      <div className="w-full h-full flex">

        {/* ── Sidebar list ── */}
        <div
          className={`
            absolute md:relative z-20 inset-y-0 left-0
            flex flex-col
            bg-holiday-dark border-r border-holiday-green/30
            transition-all duration-300 ease-in-out
            ${showList ? 'w-80' : 'w-0'}
            overflow-hidden
          `}
        >
          <div className="flex flex-col h-full w-80 list-panel-offset">
            {/* Header */}
            <div className="px-4 pt-4 pb-3 border-b border-holiday-green/20 flex-shrink-0 space-y-2">
              <div className="flex items-center justify-between">
                <h2 className="text-white font-semibold text-sm">
                  🎄 {nearMeActive ? 'Near Me' : 'All Locations'}
                  <span className="ml-2 text-white/40 font-normal">({filtered.length})</span>
                </h2>
                <button
                  onClick={() => setShowList(false)}
                  className="text-white/40 hover:text-white transition-colors text-lg leading-none"
                >
                  ✕
                </button>
              </div>

              {/* Near Me button */}
              <button
                onClick={handleNearMe}
                disabled={geoLoading}
                className={`w-full flex items-center justify-center gap-2 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                  nearMeActive
                    ? 'bg-holiday-green text-white'
                    : 'bg-white/10 hover:bg-white/20 text-white/80'
                }`}
              >
                {geoLoading ? (
                  <span className="animate-pulse">Locating…</span>
                ) : (
                  <>
                    <span>📍</span>
                    {nearMeActive ? `Within ${NEAR_ME_RADIUS_MILES} miles — tap to clear` : 'Near Me'}
                  </>
                )}
              </button>

              {geoError && (
                <p className="text-xs text-holiday-red leading-snug">{geoError}</p>
              )}

              <input
                type="text"
                /* It has always matched the DESCRIPTION as well as the address, and nobody could have
                    known from "Search locations". 36 of 84 displays carry a description, and
                    "music" alone hits 11 of them, so the capability was worth advertising.
                    (Ryan asked whether descriptions were searchable, 2026-12-05.) */
                placeholder='Search street, city, or "music"…'
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="w-full bg-white/10 border border-white/20 rounded-lg px-3 py-2 text-sm text-white placeholder-white/40 focus:outline-none focus:border-holiday-green/60"
              />
            </div>

            {/* List */}
            <div className="flex-1 overflow-y-auto">
              {filtered.length === 0 ? (
                <p className="text-white/40 text-sm text-center mt-8 px-4">
                  {nearMeActive ? `No displays within ${NEAR_ME_RADIUS_MILES} miles.` : 'No locations match your search.'}
                </p>
              ) : nearMeActive ? (
                // Flat sorted list when Near Me is active
                filtered.map(loc => {
                  const isActive = selectedLocation?.id === loc.id
                  const street = loc.address.split(', ')[0]
                  const city = getCity(loc)
                  return (
                    <button
                      key={loc.id}
                      ref={isActive ? activeItemRef : null}
                      onClick={() => handleListClick(loc)}
                      className={`w-full text-left px-4 py-2 border-b border-white/10 transition-colors ${isActive ? 'bg-holiday-green/25 border-l-2 border-l-holiday-green' : 'hover:bg-white/5'}`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm text-white leading-tight">
                            {street}
                            {loc.isNew && <NewBadge className="ml-1.5 align-middle" />}
                          </p>
                          <p className="text-xs text-white/40 mt-0.5">{city}</p>
                        </div>
                        {loc.distance !== null && (
                          <span className="text-xs text-holiday-green/80 whitespace-nowrap flex-shrink-0 mt-0.5">
                            {formatDistance(loc.distance)}
                          </span>
                        )}
                      </div>
                    </button>
                  )
                })
              ) : (
                // Grouped by city
                sortedCities.map(city => (
                  <div key={city}>
                    <div className="sticky top-0 z-10 px-4 py-1.5 bg-holiday-dark/95 backdrop-blur border-b border-holiday-green/20 flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-widest text-holiday-green/80">{city}</span>
                      <span className="text-xs text-white/30">{groupedByCity[city].length}</span>
                    </div>
                    {groupedByCity[city].map(loc => {
                      const isActive = selectedLocation?.id === loc.id
                      const street = loc.address.split(', ')[0]
                      return (
                        <button
                          key={loc.id}
                          ref={isActive ? activeItemRef : null}
                          onClick={() => handleListClick(loc)}
                          className={`w-full text-left px-4 py-1.5 border-b border-white/10 transition-colors ${isActive ? 'bg-holiday-green/25 border-l-2 border-l-holiday-green' : 'hover:bg-white/5'}`}
                        >
                          <p className="text-sm text-white leading-tight">
                            {street}
                            {loc.isNew && <NewBadge className="ml-1.5 align-middle" />}
                          </p>
                        </button>
                      )
                    })}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* ── Map ── */}
        <div className="relative flex-1 h-full">
          {/* Toggle button */}
          <button
            onClick={() => setShowList(v => !v)}
            className="absolute below-nav left-4 z-10 flex items-center gap-2 bg-holiday-dark/90 hover:bg-holiday-dark border border-holiday-green/40 text-white text-sm font-medium px-3 py-2 rounded-lg shadow-lg transition-all duration-300"
          >
            {showList ? '◀ Hide List' : '☰ View All'}
          </button>

          {/* Sits directly under View All, both clearing the nav via --nav-h. */}
          <a
            href="/route"
            className="absolute below-nav left-4 z-10 mt-[46px] flex items-center gap-2 bg-holiday-dark/90 hover:bg-holiday-dark border border-holiday-green/40 text-white text-sm font-medium px-3 py-2 rounded-lg shadow-lg transition-all duration-300"
          >
            🗺️ Plan a Route
          </a>

          {/* Bottom right is where people look for "locate me", but Google's zoom control already
              owns that corner: measured at 24px to 105px from the bottom, right-aligned 10px in,
              identically on phone and desktop. So this stacks ABOVE it on the same right edge
              rather than on top of it, which is what the first attempt did. */}
          <button
            type="button"
            onClick={handleLocate}
            disabled={locating}
            aria-label="Zoom to my location"
            title="Zoom to my location"
            className="absolute bottom-32 right-2.5 z-10 w-11 h-11 flex items-center justify-center rounded-full bg-holiday-dark/90 hover:bg-holiday-dark border border-holiday-green/40 text-lg shadow-lg transition-colors disabled:opacity-60 disabled:cursor-wait"
          >
            {locating ? (
              <span className="block w-4 h-4 rounded-full border-2 border-white/30 border-t-white animate-spin" />
            ) : (
              <span aria-hidden="true">📍</span>
            )}
          </button>

          {/* Every Google control used to be on and they fight this layout: mapType and
              fullscreen sit top-left / top-right, straight under the nav, and streetView and
              camera crowd the stats pill bottom-right. Street View is daytime imagery too,
              which is no help for finding a lit-up house at night. zoomControl stays: it is
              bottom-right, clear of everything, and the only way to zoom on a desktop with
              no scroll wheel. (Ryan, 2026-12-05: "2. Yes") */}
          <Map
            defaultCenter={PHOENIX_CENTER}
            defaultZoom={11}
            mapId="phx-holiday-lights"
            styles={DARK_MAP_STYLE}
            disableDefaultUI={false}
            mapTypeControl={false}
            fullscreenControl={false}
            streetViewControl={false}
            cameraControl={false}
            zoomControl={true}
            gestureHandling="greedy"
            className="w-full h-full"
          >
            <MapPanner location={selectedLocation} userCoords={nearMeActive ? userCoords : null} />
            <MapFlyTo to={flyTo} />

            {/* User location marker */}
            {userCoords && (
              <AdvancedMarker position={userCoords} title="You are here">
                <div className="w-4 h-4 rounded-full bg-blue-500 border-2 border-white shadow-lg" />
              </AdvancedMarker>
            )}

            {locations.map((loc) => {
              const d = userCoords ? distanceMiles(userCoords.lat, userCoords.lng, loc.lat, loc.lng) : null
              return (
                <LocationMarker
                  key={loc.id}
                  location={loc}
                  onClick={handleMarkerClick}
                  selected={selectedLocation?.id === loc.id}
                  onClose={handleInfoClose}
                  onFeedback={handleFeedback}
                  distanceLabel={d !== null ? formatDistance(d) : undefined}
                />
              )
            })}
          </Map>

          {locations.length === 0 && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div className="bg-holiday-dark/90 border border-holiday-green/40 rounded-2xl p-6 text-center max-w-xs mx-4">
                <div className="text-4xl mb-3">🎄</div>
                <p className="text-white font-semibold mb-1">No locations yet!</p>
                <p className="text-white/60 text-sm">Be the first to submit a holiday light display.</p>
              </div>
            </div>
          )}
        </div>
      </div>

      {feedbackLocation && (
        <FeedbackModal location={feedbackLocation} onClose={() => setFeedbackLocation(null)} />
      )}
    </APIProvider>
  )
}
