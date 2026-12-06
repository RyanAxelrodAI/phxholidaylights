import type { Metadata } from 'next'
import Link from 'next/link'
import NavBar from '@/components/NavBar'
import { getLocations } from '@/lib/getLocations'
import LocationsBrowser from '@/components/LocationsBrowser'
import { buildItemListSchema } from '@/lib/structuredData'

export const revalidate = 300

export async function generateMetadata(): Promise<Metadata> {
  const locations = await getLocations()
  return {
    title: `All Phoenix Holiday Light Displays (${locations.length})`,
    description: `Browse all ${locations.length} Christmas and holiday light displays across the Phoenix metro area, grouped by city. Community-maintained map updated throughout the holiday season.`,
    alternates: { canonical: 'https://phxholidaylights.com/locations' },
  }
}

export default async function LocationsPage() {
  const locations = await getLocations()
  const itemList = buildItemListSchema(locations, 'All Phoenix Holiday Light Displays')

  const currentYear = new Date().getFullYear()

  return (
    <main className="relative w-full min-h-screen bg-holiday-dark text-white">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(itemList) }}
      />
      <NavBar />

      <div className="max-w-4xl mx-auto px-5 pb-16 page-below-nav">
        <h1 className="text-3xl sm:text-4xl font-bold text-holiday-red mb-3">
          Phoenix Holiday Light Displays
        </h1>
        <p className="text-white/80 text-base leading-relaxed mb-6">
          Explore {locations.length} of the Valley's best Christmas and holiday light
          displays for the {currentYear} season. From Chandler and Gilbert to Scottsdale
          and North Phoenix, this community-maintained map helps local families find the
          brightest houses, holiday lanes, and neighborhood spectacles every December.
          New submissions are reviewed regularly, so check back often.
        </p>

        <div className="flex flex-wrap gap-3 mb-10">
          <Link
            href="/"
            className="inline-flex items-center gap-2 bg-holiday-green hover:bg-holiday-green-light text-white font-semibold px-4 py-2 rounded-full text-sm transition-colors"
          >
            🗺️ Open the map
          </Link>
          <Link
            href="/submit"
            className="inline-flex items-center gap-2 bg-holiday-red hover:bg-holiday-red-light text-white font-semibold px-4 py-2 rounded-full text-sm transition-colors"
          >
            + Submit a location
          </Link>
        </div>

        <LocationsBrowser locations={locations} />

        <div className="mt-12 pt-6 border-t border-white/10 text-white/50 text-sm">
          <Link href="/" className="hover:text-white transition-colors">
            ← Back to the map
          </Link>
        </div>
      </div>
    </main>
  )
}
