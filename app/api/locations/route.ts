import { NextResponse } from 'next/server'
import { getLocations } from '@/lib/getLocations'

export const revalidate = 60

/* Goes through getLocations(), NOT straight to Supabase.
   It used to query the table directly, so it returned RAW rows while every page rendered the
   filtered, deduped set. That meant the route planner could pick a stop the map does not show:
   one of Ryan's old test addresses, or the same house four times. The map said 72 while this
   said 81, and both were "right" about different data.
   One loader, one answer. revalidate is 60 rather than the pages' 300 because the map polls
   this to pick up newly approved displays without a reload. */
export async function GET() {
  try {
    const locations = await getLocations()
    return NextResponse.json(locations, {
      headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300' },
    })
  } catch (err) {
    console.error('api/locations failed:', err)
    return NextResponse.json({ error: 'Could not load locations' }, { status: 500 })
  }
}
