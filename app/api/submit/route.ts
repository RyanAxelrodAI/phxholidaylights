import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase'

/* Notifications are NOT sent from here. A Slack webhook used to fire on every submission; Ryan
   does not use Slack, and postToSlack never rejected (it resolve()d on errors into a variable
   nothing read), so a revoked webhook was indistinguishable from a working one. Fifteen
   submissions sat unapproved for a season before anyone noticed. 2026-12-05.

   Alerting now lives on the Studio: personal-assistant/runners/lights_watch.py polls this table
   and emails ryan@soldphx.com, and reports once a day even when nothing is new, so silence means
   "quiet" and never "broken". Do not add a fire-and-forget webhook back into this handler. */
export async function POST(req: NextRequest) {
  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 })
  }

  const { address, lat, lng, description, name, email } = body as Record<string, unknown>

  if (!address || typeof address !== 'string' || address.trim().length < 5) {
    return NextResponse.json({ error: 'Address is required' }, { status: 400 })
  }
  if (typeof lat !== 'number' || typeof lng !== 'number' || !lat || !lng) {
    return NextResponse.json({ error: 'Please select an address from the autocomplete dropdown.' }, { status: 400 })
  }

  const admin = createAdminClient()
  const { error } = await admin.from('submissions').insert({
    address: address.trim(),
    description: typeof description === 'string' ? description.trim() || null : null,
    lat,
    lng,
    submitted_by: typeof name === 'string' ? name.trim() || null : null,
    email: typeof email === 'string' ? email.trim() || null : null,
    status: 'pending',
  })

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  return NextResponse.json({ success: true }, { status: 201 })
}
