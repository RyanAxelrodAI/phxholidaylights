'use client'

/* The address field, lifted out of SubmitForm so /submit and /route share ONE copy.
   It carries the "use my current location" work from 2026-12-01: GPS fix, reverse geocode,
   and FILL the field rather than commit, because a phone fix is good to a few car lengths and
   in a subdivision that is the wrong house. Duplicating this for the route planner would have
   meant two copies of the permission handling to keep in step. */

import { useState, useRef, useEffect } from 'react'
import { useMapsLibrary } from '@vis.gl/react-google-maps'

export default function AddressField({
  onPlaceSelect,
  label = 'Street Address',
  placeholder = 'Start typing an address in Phoenix, AZ...',
  required = true,
  initialValue = '',
  id = 'address',
}: {
  onPlaceSelect: (address: string, lat: number, lng: number) => void
  label?: string
  placeholder?: string
  required?: boolean
  initialValue?: string
  id?: string
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [inputValue, setInputValue] = useState(initialValue)
  const placesLib = useMapsLibrary('places')
  const geocodingLib = useMapsLibrary('geocoding')
  const [locating, setLocating] = useState(false)
  const [geoNote, setGeoNote] = useState('')

  // "Use my current location". People submit these while parked in front of the
  // house, so typing an address is the worst part of the form. Phone GPS is only
  // accurate to a few car lengths though, so this FILLS the field rather than
  // committing silently: the house number is the one thing they must eyeball.
  function useMyLocation() {
    if (!navigator.geolocation) {
      setGeoNote('This browser cannot share a location. Please type the address.')
      return
    }
    if (!geocodingLib) {
      setGeoNote('Still loading maps, try again in a second.')
      return
    }
    setLocating(true)
    setGeoNote('')
    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        const { latitude: lat, longitude: lng } = coords
        try {
          const { results } = await new geocodingLib.Geocoder().geocode({
            location: { lat, lng },
          })
          const hit = results.find((r) => r.types.includes('street_address')) ?? results[0]
          if (!hit) throw new Error('no match')
          setInputValue(hit.formatted_address)
          // Use the GEOCODED point, not the raw GPS fix: it snaps to the parcel
          // instead of wherever the phone thought it was standing.
          const loc = hit.geometry.location
          onPlaceSelect(hit.formatted_address, loc.lat(), loc.lng())
          setGeoNote('Check the house number is right before you submit.')
        } catch {
          setGeoNote('Could not turn that location into an address. Please type it.')
        } finally {
          setLocating(false)
        }
      },
      (err) => {
        setLocating(false)
        setGeoNote(
          err.code === err.PERMISSION_DENIED
            ? 'Location permission denied. You can still type the address.'
            : 'Could not get your location. Please type the address.'
        )
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    )
  }

  useEffect(() => {
    if (!placesLib || !inputRef.current) return

    const autocomplete = new placesLib.Autocomplete(inputRef.current, {
      componentRestrictions: { country: 'us' },
      fields: ['formatted_address', 'geometry'],
      types: ['address'],
      bounds: {
        north: 34.0,
        south: 32.8,
        east: -111.0,
        west: -113.0,
      },
      strictBounds: false,
    })

    autocomplete.addListener('place_changed', () => {
      const place = autocomplete.getPlace()
      if (!place.geometry?.location || !place.formatted_address) return
      const lat = place.geometry.location.lat()
      const lng = place.geometry.location.lng()
      setInputValue(place.formatted_address)
      onPlaceSelect(place.formatted_address, lat, lng)
    })

    return () => {
      google.maps.event.clearInstanceListeners(autocomplete)
    }
  }, [placesLib, onPlaceSelect])

  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-white/70 mb-1.5">
        {label} {required && <span className="text-holiday-red">*</span>}
      </label>
      <input
        ref={inputRef}
        id={id}
        type="text"
        value={inputValue}
        onChange={(e) => {
          setInputValue(e.target.value)
          if (!e.target.value) onPlaceSelect('', 0, 0)
        }}
        placeholder={placeholder}
        required={required}
        className="w-full bg-white/5 border border-white/20 rounded-xl px-4 py-3 text-white placeholder-white/30 focus:outline-none focus:border-holiday-gold"
      />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-2">
        <button
          type="button"
          onClick={useMyLocation}
          disabled={locating}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-holiday-gold hover:text-white disabled:opacity-50 disabled:cursor-wait transition-colors"
        >
          <span aria-hidden="true">📍</span>
          {locating ? 'Finding you...' : 'Use my current location'}
        </button>
        <p className="text-xs text-white/40">or select an address from the dropdown.</p>
      </div>
      {geoNote && (
        <p className="text-xs text-holiday-gold/80 mt-1.5" role="status">{geoNote}</p>
      )}
    </div>
  )
}
