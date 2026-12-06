import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase'
import type { Feedback } from '@/lib/types'
import { FEEDBACK_LABELS } from '@/lib/types'

const VALID_TYPES: Feedback['type'][] = [
  'still_active', 'no_longer_active', 'update_needed', 'note',
]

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

  const { location_id, location_address, type, message, submitted_by } = body as Record<string, unknown>

  if (!location_id || typeof location_id !== 'string') {
    return NextResponse.json({ error: 'location_id is required' }, { status: 400 })
  }
  if (!type || !VALID_TYPES.includes(type as Feedback['type'])) {
    return NextResponse.json({ error: 'Invalid feedback type' }, { status: 400 })
  }

  const admin = createAdminClient()
  const { error } = await admin.from('feedback').insert({
    location_id,
    type,
    message: typeof message === 'string' ? message.trim() || null : null,
    submitted_by: typeof submitted_by === 'string' ? submitted_by.trim() || null : null,
  })

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  return NextResponse.json({ success: true }, { status: 201 })
}
