import type { Location } from '@/lib/types'

const SHEET_CSV_URL =
  'https://docs.google.com/spreadsheets/d/e/2PACX-1vTyH_PyMng8DZS45V0eZRfpfuuGGwHOec0kpx1xcPW1JLtJwLDlfD0nSwWKt3LirkJEh99Es_s0Rbjf/pub?output=csv'

function parseCSV(text: string): Location[] {
  const lines = text.trim().split('\n')
  if (lines.length < 2) return []

  // Skip header row
  const rows = lines.slice(1)

  return rows
    .map((line, index) => {
      // Handle quoted fields with commas inside
      const fields: string[] = []
      let current = ''
      let inQuotes = false

      for (let i = 0; i < line.length; i++) {
        const char = line[i]
        if (char === '"') {
          inQuotes = !inQuotes
        } else if (char === ',' && !inQuotes) {
          fields.push(current.trim())
          current = ''
        } else {
          current += char
        }
      }
      fields.push(current.trim())

      const [street, city, state, zip, description, newFlag, latStr, lngStr] = fields
      const lat = parseFloat(latStr)
      const lng = parseFloat(lngStr)

      if (!street || isNaN(lat) || isNaN(lng)) return null

      const address = `${street}, ${city}, ${state} ${zip}`.trim()
      const isNew = /^(yes|y|true|1)$/i.test((newFlag || '').trim())

      return {
        id: `sheet-${index}`,
        address,
        street: street || '',
        city: city || '',
        state: state || '',
        zip: zip || '',
        description: description || null,
        lat,
        lng,
        verified: true,
        created_at: new Date().toISOString(),
        isNew,
      } as Location
    })
    .filter((loc): loc is Location => loc !== null)
}

const STATIC_LOCATIONS: Location[] = [
  {
    id: 'static-disney-castle-house',
    address: '8414 E Valley Vista Dr, Phoenix, AZ 85250',
    street: '8414 E Valley Vista Dr',
    city: 'Phoenix',
    state: 'AZ',
    zip: '85250',
    description: 'Disney Castle House — 250,000 lights, Frozen-themed walk-through, 3-story castle, artificial snow every 15 mins! Cookies & hot cocoa for sale. Free (donations appreciated). Dec 5–Jan 4, 6–10 pm nightly. Get there early, it\'s in a neighborhood.',
    lat: 33.5597,
    lng: -111.8936,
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

export async function getLocationsFromSheet(): Promise<Location[]> {
  try {
    const res = await fetch(SHEET_CSV_URL, { next: { revalidate: 300 } })
    if (!res.ok) throw new Error(`Failed to fetch sheet: ${res.status}`)
    const text = await res.text()
    const sheetLocations = parseCSV(text)
    const sheetAddresses = new Set(sheetLocations.map(l => l.address))
    const extras = STATIC_LOCATIONS.filter(l => !sheetAddresses.has(l.address))
    return [...sheetLocations, ...extras]
  } catch (err) {
    console.error('Failed to load locations from Google Sheet:', err)
    return STATIC_LOCATIONS
  }
}
