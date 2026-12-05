'use client'

import { useState, useCallback } from 'react'
import { APIProvider, useMapsLibrary } from '@vis.gl/react-google-maps'
import AddressField from './AddressField'

type Pt = { lat: number; lng: number }
type Display = { id: string; address: string; description: string | null; lat: number; lng: number }
type Stop = Display & { arriveMin: number }

// Google's universal Maps URL takes at most 9 intermediate waypoints, and an evening of lights
// is not a 20-stop affair anyway. Capping here keeps the "Open in Google Maps" handoff working,
// which is the only part people actually navigate with.
const MAX_STOPS = 9
const MIN_STOPS = 2
// Rough budget per stop: drive between houses plus a minute idling to look at it. Only used to
// pick a STARTING guess in time mode; the real duration always comes back from Directions.
const MIN_PER_STOP = 8

/** Straight-line miles. Good enough to rank candidates; never shown to the user as a distance. */
function haversine(a: Pt, b: Pt): number {
  const R = 3958.8
  const dLat = ((b.lat - a.lat) * Math.PI) / 180
  const dLng = ((b.lng - a.lng) * Math.PI) / 180
  const la1 = (a.lat * Math.PI) / 180
  const la2 = (b.lat * Math.PI) / 180
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

/* Pick WHICH houses go in the route. This is the actual problem: ordering a given set is
   something Google does for us, but choosing 7 out of 65 is not. Each candidate is scored by
   its insertion cost against the direct line, dist(A,P) + dist(P,B) - dist(A,B): a house right
   on the way scores ~0, one far off the corridor scores high. Pure arithmetic, so trying a
   different stop count costs nothing and we only spend a billable Directions call on the final
   set. A round trip (A == B) degenerates to "nearest to home first", which is the right
   behaviour for a loop. */
function pickCandidates(all: Display[], a: Pt, b: Pt, n: number): Display[] {
  const base = haversine(a, b)
  return [...all]
    .map((d) => ({ d, cost: haversine(a, d) + haversine(d, b) - base }))
    .sort((x, y) => x.cost - y.cost)
    .slice(0, n)
    .map((x) => x.d)
}

function RoutePlannerInner() {
  const routesLib = useMapsLibrary('routes')

  const [start, setStart] = useState<(Pt & { address: string }) | null>(null)
  const [end, setEnd] = useState<(Pt & { address: string }) | null>(null)
  const [roundTrip, setRoundTrip] = useState(true)
  const [mode, setMode] = useState<'homes' | 'time'>('homes')
  const [homes, setHomes] = useState(5)
  const [budget, setBudget] = useState(60)

  const [status, setStatus] = useState<'idle' | 'working' | 'done' | 'error'>('idle')
  const [msg, setMsg] = useState('')
  const [stops, setStops] = useState<Stop[]>([])
  const [totals, setTotals] = useState<{ min: number; mi: string } | null>(null)
  const [mapsUrl, setMapsUrl] = useState('')

  const onStart = useCallback((address: string, lat: number, lng: number) => {
    setStart(lat && lng ? { address, lat, lng } : null)
  }, [])
  const onEnd = useCallback((address: string, lat: number, lng: number) => {
    setEnd(lat && lng ? { address, lat, lng } : null)
  }, [])

  async function runDirections(
    svc: google.maps.DirectionsService, a: Pt, b: Pt, picks: Display[],
  ) {
    const res = await svc.route({
      origin: a,
      destination: b,
      waypoints: picks.map((p) => ({ location: { lat: p.lat, lng: p.lng }, stopover: true })),
      optimizeWaypoints: true,
      travelMode: google.maps.TravelMode.DRIVING,
    })
    const legs = res.routes[0].legs
    const order = res.routes[0].waypoint_order ?? picks.map((_, i) => i)
    const totalSec = legs.reduce((s, l) => s + (l.duration?.value ?? 0), 0)
    const totalM = legs.reduce((s, l) => s + (l.distance?.value ?? 0), 0)
    // Running arrival time per stop, so the list answers "when am I there".
    let acc = 0
    const ordered: Stop[] = order.map((idx, i) => {
      acc += legs[i]?.duration?.value ?? 0
      return { ...picks[idx], arriveMin: Math.round(acc / 60) }
    })
    return { ordered, min: Math.round(totalSec / 60), mi: (totalM / 1609.34).toFixed(1) }
  }

  async function plan(e: React.FormEvent) {
    e.preventDefault()
    const a = start
    const b = roundTrip ? start : end
    if (!a) { setMsg('Pick a starting point first.'); setStatus('error'); return }
    if (!b) { setMsg('Pick an ending point, or switch on "End where I started".'); setStatus('error'); return }
    if (!routesLib) { setMsg('Still loading maps. Try again in a second.'); setStatus('error'); return }

    setStatus('working'); setMsg('Finding the best displays along your way...'); setStops([])

    try {
      const r = await fetch('/api/locations', { cache: 'no-store' })
      const data = await r.json()
      const all: Display[] = (Array.isArray(data) ? data : data.locations ?? []).filter(
        (d: Display) => typeof d.lat === 'number' && typeof d.lng === 'number',
      )
      if (!all.length) throw new Error('No displays are on the map yet.')

      const svc = new routesLib.DirectionsService()
      let want = mode === 'homes'
        ? Math.min(homes, MAX_STOPS, all.length)
        : Math.max(MIN_STOPS, Math.min(MAX_STOPS, Math.round(budget / MIN_PER_STOP), all.length))

      let best = await runDirections(svc, a, b, pickCandidates(all, a, b, want))

      // Time mode: the only honest way to hit a budget is to ask Google and adjust. Capped at
      // 4 calls total — each one is billable and the user is waiting.
      if (mode === 'time') {
        for (let i = 0; i < 3; i++) {
          if (best.min > budget && want > MIN_STOPS) want -= Math.max(1, Math.round((best.min - budget) / MIN_PER_STOP))
          else if (best.min < budget * 0.75 && want < Math.min(MAX_STOPS, all.length)) want += 1
          else break
          want = Math.max(MIN_STOPS, Math.min(MAX_STOPS, all.length, want))
          best = await runDirections(svc, a, b, pickCandidates(all, a, b, want))
        }
      }

      setStops(best.ordered)
      setTotals({ min: best.min, mi: best.mi })
      const wp = best.ordered.map((s) => `${s.lat},${s.lng}`).join('|')
      setMapsUrl(
        `https://www.google.com/maps/dir/?api=1&origin=${a.lat},${a.lng}` +
        `&destination=${b.lat},${b.lng}&waypoints=${encodeURIComponent(wp)}&travelmode=driving`,
      )
      setStatus('done')
      setMsg(
        mode === 'time' && best.min > budget
          ? `Closest fit is ${best.min} minutes. Even the ${best.ordered.length} nearest displays run over ${budget}.`
          : '',
      )
    } catch (err) {
      setStatus('error')
      setMsg(err instanceof Error ? err.message : 'Could not build a route. Try again.')
    }
  }

  return (
    <div className="space-y-5">
      <form onSubmit={plan} className="space-y-5">
        <AddressField id="route-start" label="Starting point" onPlaceSelect={onStart}
          placeholder="Where are you setting off from?" />

        <label className="flex items-center gap-2.5 text-sm text-white/70 cursor-pointer">
          <input type="checkbox" id="round-trip" checked={roundTrip}
            onChange={(e) => setRoundTrip(e.target.checked)}
            className="w-4 h-4 rounded accent-holiday-red" />
          End where I started
        </label>

        {!roundTrip && (
          <AddressField id="route-end" label="Ending point" onPlaceSelect={onEnd}
            placeholder="Where do you want to finish?" />
        )}

        <fieldset className="space-y-3">
          <legend className="block text-sm font-medium text-white/70 mb-1.5">Plan around</legend>
          <div className="grid grid-cols-2 gap-2">
            {(['homes', 'time'] as const).map((m) => (
              <button key={m} type="button" onClick={() => setMode(m)}
                className={`py-2.5 rounded-xl text-sm font-semibold border transition-colors ${
                  mode === m
                    ? 'bg-holiday-red border-holiday-red text-white'
                    : 'bg-white/5 border-white/20 text-white/70 hover:border-white/40'
                }`}>
                {m === 'homes' ? 'Number of homes' : 'Time I have'}
              </button>
            ))}
          </div>

          {mode === 'homes' ? (
            <div>
              <label htmlFor="homes" className="flex justify-between text-sm text-white/70 mb-2">
                <span>How many homes</span>
                <span className="font-semibold text-white tabular-nums">{homes}</span>
              </label>
              <input id="homes" type="range" min={MIN_STOPS} max={MAX_STOPS} value={homes}
                onChange={(e) => setHomes(Number(e.target.value))}
                className="w-full accent-holiday-red" />
            </div>
          ) : (
            <div className="grid grid-cols-4 gap-2">
              {[30, 45, 60, 90].map((t) => (
                <button key={t} type="button" onClick={() => setBudget(t)}
                  className={`py-2.5 rounded-xl text-sm font-semibold border transition-colors tabular-nums ${
                    budget === t
                      ? 'bg-holiday-red border-holiday-red text-white'
                      : 'bg-white/5 border-white/20 text-white/70 hover:border-white/40'
                  }`}>
                  {t}m
                </button>
              ))}
            </div>
          )}
        </fieldset>

        <button type="submit" disabled={status === 'working'}
          className="w-full bg-holiday-green hover:bg-holiday-green-light disabled:opacity-60 disabled:cursor-wait text-white font-semibold py-3.5 rounded-xl transition-colors">
          {status === 'working' ? 'Building your route...' : '🎄 Plan my route'}
        </button>
      </form>

      {msg && (
        <p className={`text-sm ${status === 'error' ? 'text-holiday-red' : 'text-holiday-gold'}`} role="status">
          {msg}
        </p>
      )}

      {status === 'done' && stops.length > 0 && totals && (
        <div className="space-y-4">
          <div className="flex items-baseline gap-4 pt-1">
            <div>
              <div className="text-3xl font-bold text-white tabular-nums">{totals.min}<span className="text-base font-medium text-white/50 ml-1">min</span></div>
              <div className="text-xs text-white/40 mt-0.5">driving time</div>
            </div>
            <div>
              <div className="text-3xl font-bold text-white tabular-nums">{totals.mi}<span className="text-base font-medium text-white/50 ml-1">mi</span></div>
              <div className="text-xs text-white/40 mt-0.5">{stops.length} stops</div>
            </div>
          </div>

          <ol className="space-y-2">
            {stops.map((s, i) => (
              <li key={s.id} className="flex gap-3 p-3 bg-white/5 border border-white/10 rounded-xl">
                <span className="flex-shrink-0 w-7 h-7 rounded-full bg-holiday-red text-white text-sm font-bold flex items-center justify-center tabular-nums">
                  {i + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-white text-sm font-medium break-words">{s.address}</p>
                  {s.description && <p className="text-white/50 text-xs mt-1 break-words">{s.description}</p>}
                </div>
                <span className="flex-shrink-0 text-xs text-white/40 tabular-nums pt-1.5">~{s.arriveMin}m</span>
              </li>
            ))}
          </ol>

          {/* The handoff that matters: nobody navigates from a web page. */}
          <a href={mapsUrl} target="_blank" rel="noopener noreferrer"
            className="block w-full text-center bg-holiday-red hover:bg-holiday-red-light text-white font-semibold py-3.5 rounded-xl transition-colors">
            Open in Google Maps
          </a>
          <p className="text-xs text-white/40 text-center">
            Drive times are estimates and do not include time spent looking.
          </p>
        </div>
      )}
    </div>
  )
}

export default function RoutePlanner() {
  return (
    <APIProvider apiKey={process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY!}>
      <RoutePlannerInner />
    </APIProvider>
  )
}
