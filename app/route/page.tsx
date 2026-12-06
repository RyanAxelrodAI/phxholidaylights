import NavBar from '@/components/NavBar'
import RoutePlanner from '@/components/RoutePlanner'

export const metadata = {
  title: 'Plan a Route — PHX Holiday Lights',
  description:
    'Build a driving route through Phoenix holiday light displays. Pick a start and end, say how many homes you want or how long you have, and open it in Google Maps.',
  alternates: { canonical: '/route' },
}

export default function RoutePage() {
  return (
    <main className="min-h-screen bg-holiday-dark">
      <NavBar />

      <div className="max-w-lg mx-auto px-4 pb-12 page-below-nav">
        <div className="text-center mb-8">
          <div className="text-5xl mb-3">🗺️</div>
          <h1 className="text-2xl font-bold text-white mb-2">Plan a Route</h1>
          <p className="text-white/60 text-sm leading-relaxed">
            Tell us where you are starting and how long you have. We will pick the displays that
            fit best along the way and hand the whole route to Google Maps.
          </p>
        </div>

        <div className="bg-white/5 border border-white/10 rounded-2xl p-6">
          <RoutePlanner />
        </div>

        {/* Location notice at the point of collection, matching /submit. The route planner can
            read device location through the same button as the submit form, so the same
            disclosure belongs here. */}
        <div className="mt-4 bg-white/5 border border-white/10 rounded-xl p-4">
          <p className="text-xs text-white/50 leading-relaxed">
            Nothing you enter here is saved. Your start and end points are used to build the
            route and then discarded. If you tap <span className="text-white/70">Use my current
            location</span>, your browser asks permission first and the location is only used to
            fill in the address. See our{' '}
            <a href="/privacy" className="text-white/70 underline underline-offset-2 hover:text-white">Privacy Policy</a>.
          </p>
        </div>

        <div className="mt-4 bg-holiday-green/20 border border-holiday-green/30 rounded-xl p-4">
          <p className="text-xs text-white/60 leading-relaxed">
            <span className="text-holiday-gold font-semibold">Please drive kindly:</span> these are
            people's homes. Keep the music down, do not block driveways, and go slow on the street.
          </p>
        </div>
      </div>
    </main>
  )
}
