import Link from 'next/link'
import NavBar from '@/components/NavBar'
import MapShell from '@/components/MapShell'
import { getLocationsFromSheet } from '@/lib/getLocations'
import { buildItemListSchema } from '@/lib/structuredData'

export const revalidate = 300 // revalidate every 5 minutes

export default async function HomePage() {
  const locations = await getLocationsFromSheet()
  const itemList = buildItemListSchema(locations, 'Phoenix Holiday Light Displays')

  return (
    <main className="relative w-screen h-screen overflow-hidden">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(itemList) }}
      />
      <NavBar />
      <MapShell locations={locations} />

      {/* Bottom pill — location count */}
      <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-10">
        <Link
          href="/locations"
          className="pointer-events-auto bg-holiday-dark/85 backdrop-blur border border-holiday-green/40 rounded-full px-4 py-2 text-sm text-white/70 shadow-lg hover:text-white hover:border-holiday-green transition-colors inline-flex items-center gap-2"
        >
          {locations.length > 0
            ? `${locations.length} light display${locations.length === 1 ? '' : 's'} mapped`
            : 'No displays yet — be the first to submit!'}
          <span className="text-white/40">→</span>
        </Link>
      </div>

      {/* The map is full-screen with no footer, so the policy link lives in a corner.
          The site runs analytics and collects submissions, so it has to be reachable. */}
      <div className="absolute bottom-2 right-3 z-10 flex items-center gap-2">
        <a
          href="/privacy"
          className="text-[10px] text-white/35 hover:text-white/70 underline underline-offset-2 transition-colors"
        >
          Privacy
        </a>
        <span className="text-[10px] text-white/20" aria-hidden="true">&middot;</span>
        <a
          href="/accessibility"
          className="text-[10px] text-white/35 hover:text-white/70 underline underline-offset-2 transition-colors"
        >
          Accessibility
        </a>
      </div>
    </main>
  )
}
