import type { Location } from '@/lib/types'
import { supabase } from '@/lib/supabase'

/* SOURCE OF TRUTH IS SUPABASE.
   Until 2026-12-05 this file parsed a published Google Sheet CSV while /admin approvals wrote to
   the Supabase `locations` table. The two were never connected, so EVERY approval ever made went
   somewhere the map does not read. Ryan approved 15 submissions and saw no change, which is how
   it surfaced. One of them, Bob Sanda's Goodyear display, had been submitted four separate times
   over three weeks because he never heard back.

   If a second source is ever added, make the map read it. A loader named for one store while the
   writes go to another is what caused this. */

/** Supabase stores one formatted address; the pages want its parts.
    Google's formatter gives "5620 W Thunderbird Rd, Glendale, AZ 85306, USA", sometimes without
    the zip or the country. Split on commas and read from the known end rather than assuming a
    fixed field count. */
function splitAddress(address: string): { street: string; city: string; state: string; zip: string } {
  const parts = (address || '').split(',').map((p) => p.trim()).filter(Boolean)
  const tail = parts[parts.length - 1]
  if (tail && /^(usa|us|united states)$/i.test(tail)) parts.pop()
  const stateZip = parts.length > 2 ? parts.pop()! : ''
  const m = stateZip.match(/^([A-Za-z]{2})\s*(\d{5})?/)
  return {
    street: parts[0] || '',
    city: parts[1] || '',
    state: m?.[1]?.toUpperCase() || 'AZ',
    zip: m?.[2] || '',
  }
}

/** "New" is derived from when the row landed, not a hand-maintained flag like the sheet had.
    A flag nobody remembers to clear is worse than no flag. */
const NEW_DAYS = 14

/* TEMPORARY EXCLUSION LIST — delete this and the filter below once the rows are gone.

   These are Ryan's own 2026-04-19 build-day test submissions. They sat in `submissions` for
   months and were approved in bulk on 12-05 while he was clearing a 15-item backlog, so they are
   real rows in `locations` that would otherwise appear on the public map. Their notes read
   "Yes", "Hi", "Great", and one address is literally 123 W Main St.

   They SHOULD be deleted from the database, and PhxHolidayLights.com/bin/clean-locations.py does
   exactly that. This list exists only because the map switch was ready while Ryan was away from
   the machine that can run it, and shipping with the test data visible was the worse option.

   Matched on address prefix, not a comma-split street: one of them is
   "115, 1245 W Elliot Rd, Tempe, ..." whose first comma-field is just "115". */
const EXCLUDED_PREFIXES = [
  '123 W Main St',
  '115, 1245 W Elliot Rd',
  '5620 W Thunderbird Rd',
  '1452 S Ellsworth Rd',
  '4540 E Baseline Rd',
  '3453 S 96th St',
  '565 E 38th Ave',
]

function isExcluded(address: string): boolean {
  return EXCLUDED_PREFIXES.some((p) => (address || '').startsWith(p))
}

const STATIC_LOCATIONS: Location[] = [
  {
    id: 'static-disney-castle-house',
    address: '8414 E Valley Vista Dr, Scottsdale, AZ 85250',
    street: '8414 E Valley Vista Dr',
    city: 'Scottsdale',
    state: 'AZ',
    zip: '85250',
    description: 'Disney Castle House — 250,000 lights, Frozen-themed walk-through, 3-story castle, artificial snow every 15 mins! Cookies & hot cocoa for sale. Free (donations appreciated). Dec 5–Jan 4, 6–10 pm nightly. Get there early, it\'s in a neighborhood.',
    // Google geocodes this address to 33.5262909,-111.8995444. The previous 33.5597,-111.8936
    // was 3.8 KM away and labelled Phoenix, though 85250 is a Scottsdale zip, so the pin for
    // the biggest display on the map was in the wrong place. Verified 2026-12-05.
    lat: 33.5262909,
    lng: -111.8995444,
    verified: true,
    created_at: '2026-12-05T00:00:00.000Z',
    isNew: true,
  },
  {
    id: 'static-phoenix-winter-wonderland',
    address: '4237 W State Ave, Phoenix, AZ 85051',
    street: '4237 W State Ave',
    city: 'Phoenix',
    state: 'AZ',
    zip: '85051',
    description: 'Free walk-through residential display — outside covered in lights, plus tour inside room after room of Christmas trees, glowing villages, and holiday decorations. 2026 dates/hours TBD.',
    lat: 33.5433128,
    lng: -112.1509482,
    verified: true,
    created_at: '2026-11-28T00:00:00.000Z',
    isNew: true,
  },
]

export async function getLocations(): Promise<Location[]> {
  try {
    const { data, error } = await supabase
      .from('locations')
      .select('*')
      .order('created_at', { ascending: false })
    if (error) throw new Error(error.message)

    const cutoff = Date.now() - NEW_DAYS * 86400000
    const rows: Location[] = (data ?? []).map((r) => {
      const { street, city, state, zip } = splitAddress(r.address)
      return {
        id: r.id,
        address: r.address,
        street,
        city,
        state,
        zip,
        description: r.description ?? null,
        lat: Number(r.lat),
        lng: Number(r.lng),
        verified: r.verified ?? true,
        created_at: r.created_at,
        isNew: r.created_at ? new Date(r.created_at).getTime() > cutoff : false,
      }
    }).filter(
      (l) =>
        Number.isFinite(l.lat) && Number.isFinite(l.lng) && !!l.street && !isExcluded(l.address),
    )

    /* One house, one pin. Nothing stops the same display being submitted twice, and one
       homeowner submitted his four times over three weeks because the broken notification
       path meant he never heard back. Dedupe on rounded coordinates rather than the address
       string, since "13204 S 176th Ave, Goodyear, AZ 85338, USA" and the same place without
       the country are the same house. Oldest row wins, so the original description survives. */
    const byPlace = new Map<string, Location>()
    for (const l of [...rows].reverse()) {
      byPlace.set(`${l.lat.toFixed(5)},${l.lng.toFixed(5)}`, l)
    }
    const unique = [...byPlace.values()].sort(
      (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at),
    )

    /* Fold the hardcoded extras through the SAME coordinate key, not an exact address match.
       Disney Castle House is in STATIC_LOCATIONS and was also added to Supabase by another
       session; the two strings differ by a trailing ", USA", so a string comparison kept both
       and the house appeared twice. Coordinates do not care how Google formatted the address. */
    /* STATIC_LOCATIONS are hand-written for the marquee displays, so where one collides with a
       database row for the same spot it REPLACES it rather than being dropped. The Supabase row
       for Disney Castle House says only "Open Dec 1 - Dec 31, 6PM to 10PM", while the curated
       one carries the lights count, the walk-through and the hours. Keeping the thin row and
       discarding the written one was the wrong way round. */
    const out = [...unique]
    for (const l of STATIC_LOCATIONS) {
      const k = `${l.lat.toFixed(4)},${l.lng.toFixed(4)}`
      const at = out.findIndex((x) => `${x.lat.toFixed(4)},${x.lng.toFixed(4)}` === k)
      if (at >= 0) out[at] = l
      else out.push(l)
    }
    return out.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
  } catch (err) {
    console.error('Failed to load locations from Supabase:', err)
    return STATIC_LOCATIONS
  }
}

/** @deprecated kept so nothing breaks mid-rename; it no longer touches a sheet. */
export const getLocationsFromSheet = getLocations
