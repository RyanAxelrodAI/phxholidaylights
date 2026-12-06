'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import type { Location } from '@/lib/types'
import { citySlug } from '@/lib/slug'

/* The browsable list, with search.
   /locations had no search at all, which is odd given it is the page people actually browse.
   The map's search already matched descriptions as well as addresses; this brings the same
   behaviour to the list, because the descriptions are where the useful words live: of 84
   displays 36 carry one, and "music" alone hits 11 of them.

   Rendered on the server for the first paint like any other client component, so the addresses
   and descriptions still reach crawlers. The search only changes what is shown afterwards. */

function matches(loc: Location, q: string): boolean {
  if (!q) return true
  const hay = `${loc.street} ${loc.city} ${loc.address} ${loc.description ?? ''}`.toLowerCase()
  // Every word has to appear somewhere, so "chandler music" narrows instead of widening.
  return q.toLowerCase().split(/\s+/).filter(Boolean).every((w) => hay.includes(w))
}

function Item({ loc, showCity }: { loc: Location; showCity?: boolean }) {
  return (
    <li className="border-b border-white/5 pb-2">
      <div className="text-white/95 text-sm font-medium">
        {loc.street}
        {showCity && loc.city && <span className="text-white/40 font-normal"> · {loc.city}</span>}
        {loc.isNew && (
          <span className="ml-1.5 inline-block text-[9px] font-bold uppercase tracking-wider bg-holiday-red text-white px-1.5 py-0.5 rounded align-middle">
            New
          </span>
        )}
      </div>
      {loc.description && <p className="text-white/60 text-xs mt-1">{loc.description}</p>}
      <a
        href={`https://www.google.com/maps/dir/?api=1&destination=${loc.lat},${loc.lng}`}
        target="_blank"
        rel="noopener noreferrer"
        className="text-holiday-green text-xs hover:underline mt-1 inline-block"
      >
        Get directions →
      </a>
    </li>
  )
}

export default function LocationsBrowser({ locations }: { locations: Location[] }) {
  const [q, setQ] = useState('')
  const searching = q.trim().length > 0

  const hits = useMemo(() => locations.filter((l) => matches(l, q.trim())), [locations, q])

  const byCity = useMemo(() => {
    const m = new Map<string, Location[]>()
    for (const loc of hits) {
      const key = loc.city || 'Other'
      if (!m.has(key)) m.set(key, [])
      m.get(key)!.push(loc)
    }
    return m
  }, [hits])

  const cities = useMemo(() => [...byCity.keys()].sort(), [byCity])

  return (
    <>
      <div className="mb-6">
        <label htmlFor="loc-search" className="sr-only">
          Search displays
        </label>
        <div className="relative">
          <input
            id="loc-search"
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder='Search street, city, or "music"…'
            /* text-base is 16px on purpose: anything smaller makes iOS Safari zoom the page
               when the field takes focus. */
            className="w-full bg-white/5 border border-white/20 rounded-xl pl-10 pr-10 py-3 text-base text-white placeholder-white/35 focus:outline-none focus:border-holiday-green"
          />
          <span
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-white/35 text-sm"
            aria-hidden="true"
          >
            🔍
          </span>
          {searching && (
            <button
              type="button"
              onClick={() => setQ('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full text-white/45 hover:text-white hover:bg-white/10 transition-colors"
            >
              ×
            </button>
          )}
        </div>
        {searching && (
          <p className="text-white/50 text-xs mt-2" role="status">
            {hits.length === 0
              ? 'Nothing matches that.'
              : `${hits.length} display${hits.length === 1 ? ' matches' : 's match'} “${q.trim()}”`}
          </p>
        )}
      </div>

      {hits.length === 0 ? (
        <p className="text-white/55 text-sm py-6">
          Try a street, a city, or something you would expect in a description, like{' '}
          <button type="button" onClick={() => setQ('music')} className="text-holiday-green hover:underline">
            music
          </button>
          {' or '}
          <button type="button" onClick={() => setQ('santa')} className="text-holiday-green hover:underline">
            Santa
          </button>
          .
        </p>
      ) : searching ? (
        // Flat list while searching: the city grouping just gets in the way of a short result set.
        <ul className="space-y-2">
          {hits.map((loc) => (
            <Item key={loc.id} loc={loc} showCity />
          ))}
        </ul>
      ) : (
        <>
          <h2 className="text-xl font-bold text-white/90 mb-5">Browse by City</h2>
          {cities.map((city) => {
            const items = byCity.get(city)!
            return (
              <section key={city} className="mb-8">
                <h3 className="text-lg font-bold text-holiday-green mb-3">
                  <Link href={`/city/${citySlug(city)}`} className="hover:underline">
                    {city}, AZ
                  </Link>
                  <span className="ml-2 text-white/40 font-normal text-sm">
                    ({items.length} display{items.length === 1 ? '' : 's'})
                  </span>
                </h3>
                <ul className="space-y-2">
                  {items.map((loc) => (
                    <Item key={loc.id} loc={loc} />
                  ))}
                </ul>
              </section>
            )
          })}
        </>
      )}
    </>
  )
}
