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
  const zip = m?.[2] || ''
  const city = parts[1] || ''
  return {
    street: parts[0] || '',
    city,
    state: m?.[1]?.toUpperCase() || 'AZ',
    zip,
  }
}

/** "New" is derived from when the row landed, not a hand-maintained flag like the sheet had.
    A flag nobody remembers to clear is worse than no flag. */
/* Ahwatukee is part of the city of Phoenix, so every address there geocodes as "Phoenix" and
   the map grouped them with displays 25 miles north. Nobody local calls it that. Ryan,
   2026-12-06: "all these are in Phoenix, but part of Ahwatukee... Ahwatukee are zip codes
   85044, 85045 and 85048."

   The zip alone is not enough: 16 of the 18 Phoenix rows carry NO zip, because the older
   entries are just "4451 E Graythorn St, Phoenix, AZ". So fall back to the geography, which is
   unusually clean here: Ahwatukee sits in a pocket south of South Mountain, west of I-10 and
   north of the Gila River Indian Community. The box is only ever consulted for rows that
   already parsed as Phoenix, so it cannot pull in Tempe or Chandler. */
const AHWATUKEE_ZIPS = new Set(['85044', '85045', '85048'])
const AHWATUKEE_BOX = { minLat: 33.27, maxLat: 33.37, minLng: -112.09, maxLng: -111.94 }

function isAhwatukee(zip: string, lat: number, lng: number): boolean {
  if (AHWATUKEE_ZIPS.has(zip)) return true
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false
  const b = AHWATUKEE_BOX
  return lat >= b.minLat && lat <= b.maxLat && lng >= b.minLng && lng <= b.maxLng
}

const NEW_DAYS = 14

/* Repair mojibake on the way out.
   5 of 74 descriptions render "‚Äî" to every visitor: an em dash that was written as UTF-8 and
   then read back as Latin-1 somewhere upstream, probably the original Google Sheet export. The
   bad bytes are in the database and I cannot rewrite them from here, so this repairs them at
   display time. It is a band-aid over a data problem, but visible garbage on a public page is
   worse than a band-aid. If the rows are ever cleaned, this can go. */
const MOJIBAKE: [RegExp, string][] = [
  /* Ryan's standing rule is no em dashes in his copy, so these never resolve to the character
     that was originally intended. But a blanket comma is wrong: a SPACED dash joins clauses
     ("Christmas — movies in the driveway") while an UNSPACED one is a range ("Dec 5–Jan 4",
     "6–10 pm"). Commas there would read "Dec 5, Jan 4, 6, 10 pm", which is not just ugly, it
     tells people the wrong dates. Spaced becomes a comma, unspaced becomes a plain hyphen. */
  [/ +(‚Äî|‚Äì|—|–) +/g, ', '],
  [/(‚Äî|‚Äì|—|–)/g, '-'],
  [/‚Äô/g, '’'],
  [/‚Äú/g, '“'],
  [/‚Äù/g, '”'],
  [/‚Ä¶/g, '…'],
  [/Â /g, ' '],
]

function repairText(v: string | null): string | null {
  if (!v) return v
  const fixed = MOJIBAKE.reduce((acc, [re, to]) => acc.replace(re, to), v)
  // Collapse the doubles a substitution can create, e.g. "lights. , movies" or "a,, b".
  return fixed.replace(/,\s*,/g, ',').replace(/([.,;:])\s*,\s*/g, '$1 ').trim()
}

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
      const lat = Number(r.lat)
      const lng = Number(r.lng)
      return {
        id: r.id,
        address: r.address,
        street,
        city: /^phoenix$/i.test(city) && isAhwatukee(zip, lat, lng) ? 'Ahwatukee' : city,
        state,
        zip,
        description: repairText(r.description ?? null),
        lat,
        lng,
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
    for (const l of rows) {
      const k = `${l.lat.toFixed(5)},${l.lng.toFixed(5)}`
      const held = byPlace.get(k)
      /* Keep the FULLEST description, not the oldest row. Bob Sanda submitted the same display
         four times in three weeks, improving the wording each time because he never heard back;
         oldest-wins published his roughest draft ("Winter Bethlehem scene  lights in 5 stages to
         music and 50,000  lights") over his best one. Someone who resubmits is correcting
         themselves, so later and longer wins. */
      if (!held || (l.description?.length ?? 0) > (held.description?.length ?? 0)) {
        byPlace.set(k, l)
      }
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
      // Run the curated entries through the same repair: they are hand-typed, so they are the
      // most likely place for an em dash to appear, and they were skipping the filter entirely.
      const clean = { ...l, description: repairText(l.description) }
      const k = `${l.lat.toFixed(4)},${l.lng.toFixed(4)}`
      const at = out.findIndex((x) => `${x.lat.toFixed(4)},${x.lng.toFixed(4)}` === k)
      if (at >= 0) out[at] = clean
      else out.push(clean)
    }
    return out.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
  } catch (err) {
    console.error('Failed to load locations from Supabase:', err)
    return STATIC_LOCATIONS
  }
}

/** @deprecated kept so nothing breaks mid-rename; it no longer touches a sheet. */
export const getLocationsFromSheet = getLocations
