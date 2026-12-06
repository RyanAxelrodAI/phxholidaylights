#!/usr/bin/env bash
# Open the PhxHolidayLights admin panel without the key ever being printed.
#
# /admin is gated by ?key=<ADMIN_SECRET_KEY> and fails closed: a wrong key, or no key, redirects
# to the homepage (verified 2026-12-05). The key lives only in Vercel's env. Echoing it into a
# terminal would put it in scrollback and shell history, and into a Claude transcript if an agent
# ran this, so this pulls it, hands it straight to the browser, and shreds the copy on exit.
#
#   ./bin/open-admin.sh           open the panel
#   ./bin/open-admin.sh --check   say whether the key resolves; prints NOTHING of its value
set -euo pipefail

cd "$(dirname "$0")/.."
TMP="$(mktemp -t phxadmin)"
trap 'rm -f "$TMP" "$TMP".bak 2>/dev/null || true' EXIT

vercel env pull "$TMP" --environment=production --yes >/dev/null 2>&1 \
  || { echo "Could not pull env from Vercel. Run 'vercel login' and try again." >&2; exit 1; }

KEY="$(grep -m1 '^ADMIN_SECRET_KEY=' "$TMP" | cut -d= -f2- | tr -d '"'"'"'' | tr -d '\r\n')"

if [ -z "$KEY" ]; then
  echo "ADMIN_SECRET_KEY is not set on the production environment." >&2
  exit 1
fi

if [ "${1:-}" = "--check" ]; then
  echo "ADMIN_SECRET_KEY resolves OK (${#KEY} characters). Value not shown."
  exit 0
fi

# Hand it straight to the browser. It shows in the URL bar, which is unavoidable for a
# query-string gate, but it never reaches scrollback or shell history.
open "https://www.phxholidaylights.com/admin?key=${KEY}"
echo "Opened the admin panel in your browser."
