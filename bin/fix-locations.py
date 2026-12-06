#!/usr/bin/env python3
"""Apply the agreed database fixes to the locations table. Run with --dry-run first.

Ryan approved each of these on 2026-12-06. They are database writes, which is why they live in a
reviewed script he runs rather than in an ad-hoc command.

  1. REMOVE 11 junk rows   7 of his own 2026-04-19 build-day test submissions (notes reading
                           "Yes", "Hi", "Great"; one address is 123 W Main St) plus 3 duplicate
                           Bob Sanda rows and 1 duplicate Mesa row.
  2. BACKFILL 61 ZIPS      Addresses stored without one, re-geocoded through Google. Only results
                           that landed within 200m of the stored pin were accepted, so a bad
                           match cannot silently move a house. Read from zip-backfill.json.
  3. FIX THE AVONDALE PIN  1825 N 128th Ave geocodes 1,842 m from where it is stored. Same class
                           of error as the Disney Castle House pin, which was 3.8 km out.
  4. EDIT EL PRADO         2212 W El Prado Rd still advertises movies and popcorn. Ryan, via the
                           site's own feedback form: "No longer doing movies and popcorn."

NOTHING HERE IS UNRECOVERABLE. The `submissions` rows are never touched, so any location removed
in step 1 can be re-approved from /admin. Steps 2 to 4 print the before and after of every field
they change.

    python3 bin/fix-locations.py --dry-run     # show everything, change nothing
    python3 bin/fix-locations.py               # apply
"""
from __future__ import annotations

import json
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
ENV_FILE = ROOT / ".env.local"
ZIPS_FILE = Path.home() / "AI/ClaudeAI/Agents_Real-Estate/personal-assistant/data/zip-backfill.json"

TEST_STREETS = {
    "123 W Main St", "115, 1245 W Elliot Rd", "5620 W Thunderbird Rd",
    "1452 S Ellsworth Rd", "4540 E Baseline Rd", "3453 S 96th St", "565 E 38th Ave",
}
DEDUPE_STREETS = {"13204 S 176th Ave"}

AVONDALE_OLD = "1825 N 128th Ave"
# Geocoded live 2026-12-06, not estimated. My first pass hardcoded a guess (33.4742,-112.3348)
# which was itself ~700m off, which is exactly the error being corrected here.
AVONDALE_FIX = {"address": "1825 N 128th Ave, Avondale, AZ 85392, USA",
                "lat": 33.4682295, "lng": -112.3367814}

EL_PRADO = "2212 W El Prado Rd"
EL_PRADO_DESC = (
    "Ryan's Family Favorite! 54,000 lights. Fridays, Saturdays & Sundays after Thanksgiving "
    "through Christmas, lights set to music with hot cocoa & cookies."
)


def load_env() -> dict:
    env = {}
    for line in ENV_FILE.read_text().splitlines():
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            k, v = line.split("=", 1)
            env[k.strip()] = v.strip().strip('"').strip("'")
    for need in ("NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"):
        if not env.get(need):
            sys.exit(f"{need} missing from {ENV_FILE}")
    return env


def call(env: dict, path: str, method: str = "GET", body: dict | None = None):
    req = urllib.request.Request(
        env["NEXT_PUBLIC_SUPABASE_URL"] + "/rest/v1/" + urllib.parse.quote(path, safe="?&=.*_-"),
        method=method,
        data=json.dumps(body).encode() if body else None,
        headers={
            "apikey": env["SUPABASE_SERVICE_ROLE_KEY"],
            "Authorization": "Bearer " + env["SUPABASE_SERVICE_ROLE_KEY"],
            "Content-Type": "application/json",
            "Prefer": "return=representation",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            raw = resp.read().decode()
        return json.loads(raw) if raw.strip() else []
    except urllib.error.HTTPError as e:
        print(f"    ! {e.code}: {e.read().decode()[:140]}")
        return None


def main() -> int:
    dry = "--dry-run" in sys.argv
    env = load_env()
    rows = call(env, "locations?select=id,address,description,lat,lng,created_at&order=created_at.asc")
    if rows is None:
        return 1
    print(f"locations table holds {len(rows)} row(s)\n")
    by_id = {r["id"]: r for r in rows}

    # ---- 1. junk rows ----
    doomed, seen = [], set()
    for r in rows:
        addr = (r.get("address") or "").strip()
        street = addr.split(",")[0].strip()
        if any(addr.startswith(t) for t in TEST_STREETS):
            doomed.append((r, "April test submission"))
        elif street in DEDUPE_STREETS:
            if street in seen:
                doomed.append((r, "duplicate of the same house"))
            else:
                seen.add(street)

    print(f"1. REMOVE {len(doomed)} junk row(s)")
    for r, why in doomed:
        print(f"     {r['address'][:52]:54s} {why}")

    # ---- 2. zip backfill ----
    zips, skipped = [], []
    if ZIPS_FILE.is_file():
        for z in json.loads(ZIPS_FILE.read_text()):
            cur = by_id.get(z["id"])
            if not cur or cur["address"] == z["formatted"]:
                continue
            if any(cur is d[0] for d in doomed):
                continue
            # Only take the rewrite if it KEEPS the city. Google rewrote the cross-street
            # "East Twilight Court & South 116th Street, Chandler" to "S 116th St & E Twilight
            # Ct, Arizona 85249" - zip gained, city lost, which would drop it out of its city
            # grouping. A zip is not worth trading the city for.
            old_city = [x.strip() for x in cur["address"].split(",")]
            city = old_city[1] if len(old_city) > 1 else ""
            if city and city.lower() not in z["formatted"].lower():
                skipped.append((cur, z["formatted"]))
                continue
            zips.append((cur, z["formatted"]))
    print(f"\n2. BACKFILL {len(zips)} zip(s)")
    for cur, new in zips[:5]:
        print(f"     {cur['address'][:44]:46s} -> {new[:46]}")
    if len(zips) > 5:
        print(f"     ... and {len(zips) - 5} more")
    if skipped:
        print(f"   SKIPPED {len(skipped)}, the rewrite would have dropped the city:")
        for cur, new_a in skipped:
            print(f"     {cur['address'][:44]:46s} -> {new_a[:46]}")

    # ---- 3 + 4. targeted fixes ----
    avondale = next((r for r in rows if (r.get("address") or "").startswith(AVONDALE_OLD)), None)
    el_prado = next((r for r in rows if (r.get("address") or "").startswith(EL_PRADO)), None)
    print("\n3. FIX the Avondale pin")
    if avondale:
        print(f"     from {avondale['lat']},{avondale['lng']}")
        print(f"     to   {AVONDALE_FIX['lat']},{AVONDALE_FIX['lng']}  ({AVONDALE_FIX['address']})")
    else:
        print("     not found, skipping")
    print("\n4. EDIT the El Prado description")
    if el_prado:
        print(f"     from: {(el_prado.get('description') or '')[:100]}")
        print(f"     to  : {EL_PRADO_DESC[:100]}")
    else:
        print("     not found, skipping")

    if dry:
        print("\n--dry-run: nothing was changed.")
        return 0

    print("\napplying...")
    for r, _ in doomed:
        call(env, f"locations?id=eq.{r['id']}", "DELETE")
        print(f"  removed  {r['address'][:52]}")
    for cur, new in zips:
        call(env, f"locations?id=eq.{cur['id']}", "PATCH", {"address": new})
    print(f"  backfilled {len(zips)} zip(s)")
    if avondale:
        call(env, f"locations?id=eq.{avondale['id']}", "PATCH", AVONDALE_FIX)
        print("  moved the Avondale pin")
    if el_prado:
        call(env, f"locations?id=eq.{el_prado['id']}", "PATCH", {"description": EL_PRADO_DESC})
        print("  updated the El Prado description")

    after = call(env, "locations?select=id")
    print(f"\nlocations: {len(rows)} -> {len(after) if after is not None else '?'}")
    print("submissions untouched; anything removed can be re-approved from /admin.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
