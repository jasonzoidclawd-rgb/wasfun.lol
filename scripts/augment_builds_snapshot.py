#!/usr/bin/env python3
"""Public snapshot of the finished items players held with an augment.

The augment pages answer "what do people build with <augment>?" from our own
collected matches. Two steps, the same pattern as playstyles_snapshot.py:

  --sql     print the read-only query for the augments in
            src/content/augment-builds/augments.txt. Its finished-item list
            (and the Manamune -> Muramana style canonical ids) is copied from
            the item catalog in scripts/telemetry/routes/routes.sql, so both
            queries count the same items. Run it on the match store and save
            the JSON it returns as data/internal/augment-builds/<patch>.json.
  (default) copy that output into src/content/augment-builds/snapshot.json:
            only counts, nothing computed here beyond picking the top items.
  --check   fail when the checked-in snapshot differs from the query output.

A row is one player in one game who held the augment at the end. Items are
counted once per row, finished items only (no boots, components, consumables
or Poro-Snax). Shares are over the rows that ended with at least 2 finished
items, so very short games don't thin them out. No win rates (Riot policy).

usage: augment_builds_snapshot.py [--patch 26.23] [--sql | --check]
"""
import argparse, json, pathlib, re, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
MIN_ELIGIBLE_ROWS = 300  # an augment with fewer eligible rows is left out
MIN_ITEM_SHARE = 0.10  # an item held by fewer than 10% of eligible rows is not listed
MAX_ITEMS = 6

ap = argparse.ArgumentParser()
ap.add_argument("--patch", default="26.23")
mode = ap.add_mutually_exclusive_group()
mode.add_argument("--sql", action="store_true")
mode.add_argument("--check", action="store_true")
a = ap.parse_args()
if not re.fullmatch(r"\d{2}\.\d{1,2}", a.patch):
    sys.exit(f"--patch must look like 26.23, got {a.patch!r}")

wanted = [s for s in (ROOT / "src/content/augment-builds/augments.txt").read_text().split() if s]
for s in wanted:
    if not re.fullmatch(r"[a-z0-9-]+", s):
        sys.exit(f"bad augment slug {s!r}")


def finished_items():
    """(item_id, canonical_id) for every finished item in routes.sql's catalog."""
    sql = (ROOT / "scripts/telemetry/routes/routes.sql").read_text()
    rows = re.findall(r"^\s+\('(\d+)', '(?:[^']|'')*', (true|false), '(\d+)'\)", sql, re.M)
    if len(rows) < 800:
        sys.exit(f"routes.sql item catalog looks wrong: {len(rows)} rows")
    return [(i, c) for i, fin, c in rows if fin == "true"]


if a.sql:
    # "id" or "id:canonical_id" when the item counts as another (Manamune -> Muramana)
    fin = ",".join(i if i == c else f"{i}:{c}" for i, c in finished_items())
    targets = ", ".join(f"'{s}'" for s in wanted)
    print(f"""-- augment_builds_snapshot.py --sql --patch {a.patch} (read-only)
WITH fin AS (
  SELECT split_part(x, ':', 1) AS item_id, COALESCE(NULLIF(split_part(x, ':', 2), ''), x) AS canonical_id
  FROM unnest(string_to_array('{fin}', ',')) AS x
),
targets AS (SELECT unnest(ARRAY[{targets}]::text[]) AS slug),
r AS (
  SELECT
    t.slug,
    tp.champion_slug,
    ARRAY(
      SELECT DISTINCT f.canonical_id
      FROM unnest(COALESCE(tp.item_ids, ARRAY[]::text[])) AS u(item_id)
      JOIN fin f ON f.item_id = u.item_id
    ) AS items
  FROM telemetry_participants tp
  JOIN telemetry_matches tm ON tm.game_hash = tp.game_hash
  JOIN targets t ON t.slug = ANY(tp.augment_slugs)
  WHERE tm.patch = '{a.patch}'
    AND tp.augment_slugs && ARRAY[{targets}]::text[]
),
per_aug AS (
  SELECT
    slug,
    COUNT(*)::int AS total_rows,
    COUNT(*) FILTER (WHERE cardinality(items) >= 2)::int AS eligible_rows,
    COUNT(DISTINCT champion_slug) FILTER (WHERE cardinality(items) >= 2)::int AS champions
  FROM r GROUP BY slug
),
top_champ AS (
  SELECT DISTINCT ON (slug) slug, champion_slug, n
  FROM (
    SELECT slug, champion_slug, COUNT(*)::int AS n
    FROM r WHERE cardinality(items) >= 2 GROUP BY slug, champion_slug
  ) x
  ORDER BY slug, n DESC, champion_slug
),
item_rows AS (
  SELECT r.slug, i.item_id, COUNT(*)::int AS rows
  FROM r CROSS JOIN LATERAL unnest(r.items) AS i(item_id)
  WHERE cardinality(r.items) >= 2
  GROUP BY r.slug, i.item_id
)
SELECT jsonb_build_object(
  'patch', '{a.patch}',
  'augments', jsonb_object_agg(p.slug, jsonb_build_object(
    'total_rows', p.total_rows,
    'eligible_rows', p.eligible_rows,
    'champions', p.champions,
    'top_champion', tc.champion_slug,
    'top_champion_rows', tc.n,
    'items', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object('id', ir.item_id, 'rows', ir.rows) ORDER BY ir.rows DESC, ir.item_id), '[]'::jsonb)
      FROM item_rows ir WHERE ir.slug = p.slug
    )
  ))
) AS result
FROM per_aug p LEFT JOIN top_champ tc ON tc.slug = p.slug;""")
    sys.exit(0)

src = json.loads((ROOT / f"data/internal/augment-builds/{a.patch}.json").read_text())
assert src["patch"] == a.patch, src["patch"]
out = {"patch": a.patch, "minEligibleRows": MIN_ELIGIBLE_ROWS, "augments": {}}
for slug in wanted:
    r = src["augments"].get(slug)
    if not r or r["eligible_rows"] < MIN_ELIGIBLE_ROWS:
        print(f"skip {slug}: {r and r['eligible_rows']} eligible rows")
        continue
    items = [x for x in r["items"] if x["rows"] / r["eligible_rows"] >= MIN_ITEM_SHARE][:MAX_ITEMS]
    out["augments"][slug] = {
        "totalRows": r["total_rows"],
        "eligibleRows": r["eligible_rows"],
        "champions": r["champions"],
        "topChampion": r["top_champion"],
        "topChampionRows": r["top_champion_rows"],
        "items": [{"id": x["id"], "rows": x["rows"]} for x in items],
    }

text = json.dumps(out, ensure_ascii=False, indent=1) + "\n"
target = ROOT / "src/content/augment-builds/snapshot.json"
if a.check:
    if not target.exists() or target.read_text() != text:
        sys.exit("snapshot.json differs from the query output: rerun scripts/augment_builds_snapshot.py")
    print("snapshot.json matches")
else:
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(text)
    print(f"wrote {target.relative_to(ROOT)}: {len(out['augments'])} augments")
