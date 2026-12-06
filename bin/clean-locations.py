#!/usr/bin/env python3
"""Remove Ryan's April build-day test rows and duplicate houses from the locations table.

Context (2026-12-05): the map rendered a Google Sheet while /admin approvals wrote Supabase, so
every approval ever made was invisible. Ryan approved 15 submissions to clear the backlog, but 11
of those were not real displays: 7 were his own 2026-04-19 test submissions from when he built the
site (notes reading "Yes", "Hi", "Great", and an address of 123 W Main St), and the rest were
duplicates. One homeowner, Bob Sanda, submitted the same Goodyear display FOUR times over three
weeks because the broken notification path meant he never heard back.

This removes those rows so the map can be switched to Supabase without publishing test data.

NOTHING IS PERMANENTLY LOST: the `submissions` rows are untouched and still say "approved", so any
row removed here can be re-approved from /admin if a judgement call was wrong.

    python3 bin/clean-locations.py --dry-run     # list what would go, change nothing
    python3 bin/clean-locations.py               # do it
"""
from __future__ import annotations

import json
import sys
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
ENV_FILE = HERE.parent / ".env.local"

# Ryan's 2026-04-19 test submissions, by street.
TEST_STREETS = {
    "123 W Main St",
    "115, 1245 W Elliot Rd",
    "5620 W Thunderbird Rd",
    "1452 S Ellsworth Rd",
    "4540 E Baseline Rd",
    "3453 S 96th St",
    "565 E 38th Ave",
}
# Real display, submitted four times. Keep the oldest, drop the rest.
DEDUPE_STREETS = {"13204 S 176th Ave"}


def load_env() -> dict:
    env = {}
    for line in ENV_FILE.read_text().splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, val = line.split("=", 1)
        env[key.strip()] = val.strip().strip('"').strip("'")
    for need in ("NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"):
        if not env.get(need):
            sys.exit(f"{need} missing from {ENV_FILE}")
    return env


def call(env: dict, path: str, method: str = "GET"):
    req = urllib.request.Request(
        env["NEXT_PUBLIC_SUPABASE_URL"] + "/rest/v1/" + path,
        method=method,
        headers={
            "apikey": env["SUPABASE_SERVICE_ROLE_KEY"],
            "Authorization": "Bearer " + env["SUPABASE_SERVICE_ROLE_KEY"],
            "Content-Type": "application/json",
        },
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        body = resp.read().decode()
    return json.loads(body) if body.strip() else []


def main() -> int:
    dry = "--dry-run" in sys.argv
    env = load_env()

    rows = call(env, "locations?select=id,address,created_at&order=created_at.asc")
    print(f"locations table currently holds {len(rows)} row(s)")

    doomed = []
    seen_dupe = set()
    for row in rows:
        addr = (row.get("address") or "").strip()
        # Match on the ADDRESS PREFIX, not a comma-split "street": one of these test entries is
        # "115, 1245 W Elliot Rd, Tempe, ..." whose first comma-field is just "115".
        street = addr.split(",")[0].strip()
        if any(addr.startswith(t) for t in TEST_STREETS):
            doomed.append((row, "April test submission"))
        elif street in DEDUPE_STREETS:
            if street in seen_dupe:
                doomed.append((row, "duplicate of the same house"))
            else:
                seen_dupe.add(street)

    if not doomed:
        print("Nothing to remove. Already clean.")
        return 0

    print(f"\n{len(doomed)} row(s) to remove:\n")
    for row, why in doomed:
        print(f"  {row['address'][:56]:58s} {why}")

    if dry:
        print("\n--dry-run: nothing was changed.")
        return 0

    print()
    for row, _ in doomed:
        call(env, "locations?id=eq." + row["id"], method="DELETE")
        print(f"  removed  {row['address'][:56]}")

    after = call(env, "locations?select=id")
    print(f"\nlocations: {len(rows)} -> {len(after)}")
    print("submissions rows untouched; anything here can be re-approved from /admin.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
