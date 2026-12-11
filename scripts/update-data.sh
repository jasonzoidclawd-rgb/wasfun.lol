#!/usr/bin/env bash
# wasfun.lol — per-patch data refresh
#
# Lane failure policy
# -------------------
# Lanes marked `required` produce the catalog that must stay internally
# coherent (augments, champions, items, pool rules, public export). If one of
# them fails, nothing publishes — a half-built catalog is worse than an old one.
#
# Lanes marked `optional` are on a different clock or are pure enrichment. Their
# failure degrades the run but must never discard the other lanes' work. This is
# the failure-coupling fix: before it, one CDragon 404 in an optional lane threw
# away every successful acquisition, which stopped publishing for 59 days
# (2026-07-12 → 2026-09-10).
#
# Every lane still promotes atomically; isolation is between lanes, never inside
# one.
#
# Usage:
#   ./scripts/update-data.sh
#   npm run update-data

set -euo pipefail

cd "$(dirname "$0")/.."

# Overridable so an isolated run can be pointed at a scratch directory; the
# public projection is only written for the canonical directory.
DATA_DIR="${MAYHEM_DATA_DIR:-data/internal}"
export MAYHEM_DATA_DIR="$DATA_DIR"
export MAYHEM_PUBLISH_STATUS=$([ "$DATA_DIR" = "data/internal" ] && echo 1 || echo 0)
META=$DATA_DIR/meta.json
mkdir -p "$DATA_DIR"
OLD_PATCH=$(python3 -c "import json; print(json.load(open('$META'))['patch'])" 2>/dev/null || echo "unknown")
AUGMENT_SNAPSHOT=$(mktemp -t mayhem-augment-snapshot.XXXXXX)
ENRICH_SNAPSHOT=$(mktemp -d -t mayhem-enrich-snapshot.XXXXXX)
PIPELINE_COMPLETED=0

step() { printf "\n\033[1;36m▶ %s\033[0m\n" "$1"; }

DEGRADED_LANES=()

# run_lane <lane-name> <required|optional> <command...>
run_lane() {
  local lane="$1" policy="$2"; shift 2
  local code=0
  # `|| code=$?` keeps errexit from aborting here AND preserves the real exit
  # status (a bare `if cmd; then ... fi` resets $? to 0 once the block ends).
  "$@" || code=$?
  if [ "$code" -eq 0 ]; then
    return 0
  fi
  if [ "$policy" = "required" ]; then
    printf "\n\033[1;31m✗ required lane '%s' failed (exit %d); refusing to publish an incoherent catalog.\033[0m\n" \
      "$lane" "$code" >&2
    exit "$code"
  fi
  printf "\n\033[1;33m⚠ optional lane '%s' failed (exit %d); continuing with its previous data.\033[0m\n" \
    "$lane" "$code" >&2
  DEGRADED_LANES+=("$lane")
  return 0
}

# Writes to the internal dir AND to public/data when it exists, so the
# externally consumed status is the one produced by the FINAL write rather than
# a snapshot taken before the remaining required gates had run.
write_pipeline_status() {
  local overall="$1" detail="${2:-}"
  DEGRADED_LIST="$(IFS=,; echo "${DEGRADED_LANES[*]:-}")" \
  PIPELINE_OVERALL="$overall" \
  PIPELINE_DETAIL="$detail" \
  python3 - <<'PY'
import json, os
from datetime import datetime, timezone
from pathlib import Path

data_dir = Path(os.environ["MAYHEM_DATA_DIR"])
degraded = [lane for lane in os.environ.get("DEGRADED_LIST", "").split(",") if lane]


def read(name):
    path = data_dir / name
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return {}


augment_feed = read("augment-stats-feed.json")

# Carry-forward is a real loss of freshness even though the lane exits 0: base
# stats that were not observed this run are still published under the new patch
# label. It must not be reported as a fully current structural lane.
champion_snapshot = read("cdragon-champion-latest.json")
snapshot_degraded = champion_snapshot.get("degraded") or {}
carried = snapshot_degraded.get("base_stats_retained") or []
bootstrapped = snapshot_degraded.get("bootstrapped_without_base_stats") or []
# A champion bootstrapped without base stats shows none at all: also a gap.
missing_base_stats = bool(carried or bootstrapped)
if missing_base_stats and "cdragon-live" not in degraded:
    degraded = [*degraded, "cdragon-live"]

now = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
structural_patch = read("patch-metadata.json").get("patch")


def structural_published_at(previous, patch):
    """The first run that wrote this structural patch (test_structural_clock.py).

    The sitemap dates every champion, augment and item page by the later of this
    and the statistics clock (src/lib/sitemap/entries.ts): on patch day the game
    text of every page changes while the statistics clock stays put. A run on the
    same patch keeps the earlier date, so a daily refresh never re-dates the pages.
    With no earlier date for this patch, this run's time is used: late, never early.
    """
    if not isinstance(patch, str) or not patch.strip():
        return None
    prior = previous.get("structural") if isinstance(previous, dict) else None
    if isinstance(prior, dict) and prior.get("patch") == patch and prior.get("published_at"):
        return prior["published_at"]
    return now


status = {
    "schema_version": 1,
    "generated_at": now,
    "overall": os.environ["PIPELINE_OVERALL"],
    "degraded_lanes": degraded,
    "structural_lane": {
        "status": "degraded" if missing_base_stats else "ok",
        "carriedForward": len(carried),
        "missingCurrentObservation": carried,
        "bootstrappedWithoutBaseStats": bootstrapped,
    },
    # The two clocks, recorded separately and never reconciled into one number.
    "structural": {
        "patch": structural_patch,
        "source": "riot_patch_notes",
        "published_at": structural_published_at(read("pipeline-status.json"), structural_patch),
    },
    "statistics": {
        "patch": read("meta.json").get("patch"),
        "observed_at": read("meta.json").get("scraped_at"),
        "source": read("meta.json").get("source"),
        # Augment statistics have their own provider (ARAMGG once promoted, the
        # legacy scrape before that), read from the promoted feed itself so the
        # recorded source switches with the data and never by hand.
        "augment_stats": {
            "provider": (augment_feed.get("provenance") or {}).get("provider"),
            "patch": augment_feed.get("patch"),
            "data_date": augment_feed.get("dataDate"),
        },
    },
}
detail = os.environ.get("PIPELINE_DETAIL", "")
if detail:
    status["detail"] = detail

# The shell chose ok/degraded from lane exit codes alone; carry-forward is only
# visible here, so it downgrades the verdict rather than being lost.
if status["overall"] == "ok" and degraded:
    status["overall"] = "degraded"

payload = json.dumps(status, ensure_ascii=False, indent=2) + "\n"
(data_dir / "pipeline-status.json").write_text(payload, encoding="utf-8")

# Publish the same status directly. The export step runs before the final
# required gates, so copying this file through the export would freeze an
# optimistic "ok" that later failures could not correct.
public_dir = Path("public/data")
if os.environ.get("MAYHEM_PUBLISH_STATUS") == "1" and public_dir.is_dir():
    (public_dir / "pipeline-status.json").write_text(payload, encoding="utf-8")
print(
    f"  structural={status['structural']['patch']} "
    f"statistics={status['statistics']['patch']} "
    f"overall={status['overall']} degraded={degraded or 'none'}"
)
PY
}

# Any exit before the final gate — a required lane, the export, the roster
# gate, or a kill — must leave a status that says so. Previously the status was
# written mid-run, so an "ok" artifact survived later required failures.
on_pipeline_exit() {
  local code=$1
  rm -f "$AUGMENT_SNAPSHOT"
  rm -rf "$ENRICH_SNAPSHOT"
  if [ "$PIPELINE_COMPLETED" -ne 1 ]; then
    write_pipeline_status failed "exited with code ${code} before completing required gates" || true
  fi
}
trap 'on_pipeline_exit $?' EXIT

# Mark the run in-flight immediately: a consumer reading during the run must
# never see a stale "ok" from the previous run.
write_pipeline_status running

step "1/19  snapshot augment classifications"
AUGMENT_SNAPSHOT="$AUGMENT_SNAPSHOT" python3 - <<'PY'
import json
import os
from pathlib import Path

path = Path(os.environ["MAYHEM_DATA_DIR"]) / "augments.json"
data = json.loads(path.read_text(encoding="utf-8"))
snapshot = {
    a["slug"]: {k: a[k] for k in ("kit_tags", "set", "flags") if k in a}
    for a in data.get("augments", [])
}
Path(os.environ["AUGMENT_SNAPSHOT"]).write_text(
    json.dumps(snapshot, ensure_ascii=False),
    encoding="utf-8",
)
print(f"Snapshotted {sum(1 for v in snapshot.values() if v.get('kit_tags'))} classified augments")
PY

step "2/19  CommunityDragon  →  authoritative augment base catalog"
if ! python3 scripts/scrape_mayhem_augments_cdragon.py --base-catalog-only; then
  printf "\n\033[1;31m✗ CDragon augment base fetch failed; keeping committed augment artifacts and aborting rebuild.\033[0m\n" >&2
  exit 1
fi

step "3/19  CDragon/Wiki/Tencent/arammayhem  →  augment identity map"
python3 scripts/augment_identity_resolver.py

step "4/19  LoL Wiki augment feed  →  internal augment-wiki-feed/reports"
# Optional: the wiki is one availability signal among several (CDragon, Tencent,
# the statistics feed). It fetches before it writes, so a Fandom outage (a 502
# stopped the 2026-10-21 refresh) keeps the committed feed and reports, which
# assemble_augments.py reads as before; only wiki-derived notes go stale.
run_lane augment-wiki-feed optional python3 scripts/augment_wiki_feed.py

step "5/19  Tencent current patch notes  →  augment-tencent-feed"
python3 scripts/build_tencent_feed.py

step "5b/19 Tencent hero list  →  hero names + search keywords (entity aliases)"
# Optional: a failure keeps the previous tencent-hero-list.json, and the alias
# matrix (step 19b) only loses the Tencent rows it would have refreshed.
run_lane tencent-hero-list optional python3 scripts/fetch_tencent_hero_list.py

step "5c/19 Item and augment name sources  →  Tencent item/augment lists, Spain-Spanish names (entity aliases)"
# Optional, per source: a source that fails keeps its previous file.
run_lane alias-sources optional python3 scripts/fetch_alias_sources.py

step "6/19  arammayhem.com  →  internal champions/augment win-rate feed/combos/meta"
# Statistics run on their own clock; a stats-provider outage must not block
# publishing current structural truth.
run_lane statistics optional python3 scripts/scrape_arammayhem.py

step "7/19  Data Dragon  →  active champion identities + base stats"
python3 scripts/scrape_base_stats.py

step "7b/19 LoL Wiki  →  per-champion ARAM + Mayhem balance (enrich)"
# Riot applies these server side, so no game-data source carries them. On a
# failed fetch or validation the previous file stays in place.
run_lane mode-balance optional python3 scripts/scrape_mode_balance.py

step "8/19  CommunityDragon  →  internal abilities/items"
# step 8 rebuilds both files without what steps 9 and 10 add; the copies let
# carry_enrichment.py put back what those lanes do not write again
for f in abilities.json items.json; do
  if [ -f "$DATA_DIR/$f" ]; then cp "$DATA_DIR/$f" "$ENRICH_SNAPSHOT/$f"; fi
done
python3 scripts/scrape_community_dragon.py

step "8b/19 CommunityDragon  →  internal summoner-spells.json (names for the provider's spell pairs)"
run_lane summoner-spells optional python3 scripts/scrape_summoner_spells.py

step "9/19  CommunityDragon ability stats  →  internal abilities.json (enrich)"
run_lane ability-stats-enrich optional npx --yes tsx scripts/scrape_ability_stats.ts

step "10/19 LoL Wiki item passives  →  internal items.json (enrich)"
run_lane item-passive-enrich optional python3 scripts/enrich_wiki.py
python3 scripts/carry_enrichment.py "$ENRICH_SNAPSHOT"

step "10b/19 Data Dragon  →  localized champion, ability & item names (enrich)"
# Required, not enrichment: step 8 has just rebuilt abilities/items with English
# fields only, and this lane is what puts their translations back. The locale
# coverage gate below checks champions/augments only, so a failure here would
# otherwise publish de-localized abilities and items as a merely degraded run.
run_lane locale-name-enrich required python3 scripts/enrich_locale_names.py

step "10c/19 CommunityDragon  →  item stats & effects in each language"
# Riot's item text per language, kept only where its numbers match English
# (scripts/item_text_locales.py). A failed read keeps the previous file and the
# item pages show the English text.
run_lane item-text-locales optional python3 scripts/item_text_locales.py

step "11/19 Riot prose  →  patch title/date/canonical metadata only"
# Structural patch authority: labels the catalog. Required.
run_lane riot-patch-metadata required python3 scripts/scrape_patch_notes.py

# CommunityDragon is the structural source of truth for all three entities.
# Each lane promotes only after its full branch transaction validates; PBE never
# falls back to latest and latest is never relabeled as preview.
step "12/19 CommunityDragon latest  →  live snapshots + patch/hotfix events"
run_lane cdragon-live required python3 scripts/cdragon_patch_pipeline.py --branch latest

step "13/19 CommunityDragon pbe  →  preview snapshots + lifecycle reconciliation"
# Preview is advisory; a PBE outage must never block the live catalog.
run_lane pbe-preview optional python3 scripts/cdragon_patch_pipeline.py --branch pbe

# Dates an augment by the patch whose live game files first carried it, for the
# ones the snapshot diff cannot see (admitted by the Mayhem pool alone).
python3 scripts/augment_first_seen.py

step "13b/19 CommunityDragon string tables  →  Headliner bands and rules (reference)"
# Riot's own band names and rules in five locales; live client first, PBE as a
# labelled preview. A failed fetch keeps the previous file.
run_lane headliners optional python3 scripts/build_headliners.py

step "13c/19 Data Dragon + CommunityDragon  →  patch-note text in each language"
# A changed item description in every language (Data Dragon keeps each patch's
# files) and the game's own names for augments the catalog does not list yet.
# A failed read keeps the previous file and the page shows the English text.
run_lane patch-text-locales optional python3 scripts/patch_text_locales.py

step "13d/19 CommunityDragon bins + string tables  →  in-game tooltips with Mayhem numbers"
# Riot's own tooltip text in every language with each number computed from the
# Kiwi (Mayhem) data. A failed fetch keeps the previous files.
run_game_tooltips() {
  local raw code=0
  raw="$(mktemp -d)"
  python3 scripts/tooltip_raw_dump.py "$raw" --all-strings \
    && python3 scripts/game_tooltips.py --raw "$raw" --report data/internal/game-tooltips-report.json || code=$?
  rm -rf "$raw"
  return "$code"
}
run_lane game-tooltips optional run_game_tooltips

step "13e/19 CommunityDragon latest  →  Weapon of Destiny upgrade values"
# Riot's gold per takedown and stat per 1000 gold for the augment page's
# item-by-item table (src/lib/augments/weapon-of-destiny.ts). A failed read
# keeps the previous file.
run_lane weapon-of-destiny optional python3 scripts/weapon_of_destiny.py

step "14/19 patch-note removed augment tombstones  →  augment resolver input"
python3 scripts/apply_removed_augment_tombstones.py

step "15/19 assemble augments.json  →  resolved availability"
python3 scripts/assemble_augments.py

step "16/19 restore augment classifications"
AUGMENT_SNAPSHOT="$AUGMENT_SNAPSHOT" python3 - <<'PY'
import json
import os
from pathlib import Path

snapshot = json.loads(Path(os.environ["AUGMENT_SNAPSHOT"]).read_text(encoding="utf-8"))
path = Path(os.environ["MAYHEM_DATA_DIR"]) / "augments.json"
data = json.loads(path.read_text(encoding="utf-8"))
restored = 0
for aug in data.get("augments", []):
    saved = snapshot.get(aug["slug"])
    if not saved:
        continue
    if "kit_tags" in saved:
        aug["kit_tags"] = saved["kit_tags"]
    if saved.get("set") and not aug.get("set"):
        aug["set"] = saved["set"]
    if "flags" in saved:
        saved_flags = {
            k: v for k, v in saved["flags"].items()
            if k not in {
                "lifecycle",
                "availability_override",
                "availability_label",
                "availability_source",
                "availability_observed_at",
            }
        }
        aug.setdefault("flags", {}).update(saved_flags)
    restored += 1
path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
missing = sum(1 for a in data["augments"] if not a.get("kit_tags"))
print(f"Restored {restored} augments. Unclassified or universal: {missing}")
PY

step "16b/19 augment reconciliation report  ←  augments.json availability"
# The report is pinned by augment-authority-model.test.ts, a publish gate: it
# must move with augments.json whenever upstream moves an augment between
# availability statuses, or every refresh is blocked (2026-09-26 onward).
python3 scripts/refresh_augment_reconciliation.py

step "17/19 classify internal champions/augments  →  kit_tags"
# --allow-partial: a handful of champions that fail deterministic derivation (and
# can't reach the optional LLM in CI) must NOT abort the whole refresh — an
# untagged champion degrades to a universal augment pool, which is far better
# than freezing all data (and blocking hotfix propagation). Mirrors augments.
python3 scripts/classify_champions.py --allow-partial
python3 scripts/classify_augments.py --skip-classified --allow-partial
python3 - <<'PY'
import json
import os
import sys
from pathlib import Path

sys.path.insert(0, "scripts")
from locale_registry import SUFFIXES

data_dir = Path(os.environ["MAYHEM_DATA_DIR"])
champions = json.loads((data_dir / "champions.json").read_text())["champions"]
augments = json.loads((data_dir / "augments.json").read_text())["augments"]

champion_tagged = sum(1 for c in champions if c.get("kit_tags"))
augment_tagged = sum(1 for a in augments if a.get("kit_tags"))
missing_breakers = [
    slug
    for slug in {
        "draw-your-sword", "jeweled-gauntlet", "master-of-duality",
        "mystic-punch", "tap-dancer", "marksmage",
        "slow-and-steady", "vulnerability",
    }
    if not next((a for a in augments if a.get("slug") == slug and a.get("flags", {}).get("system_breaker") is True), None)
]
locale_failures = []
for suffix in SUFFIXES:
    champion_field = f"name_{suffix}"
    augment_field = f"name_{suffix}"
    champion_count = sum(1 for c in champions if str(c.get(champion_field) or "").strip())
    augment_count = sum(1 for a in augments if str(a.get(augment_field) or "").strip())
    champion_coverage = champion_count / len(champions) if champions else 0
    augment_coverage = augment_count / len(augments) if augments else 0
    if champion_coverage < 0.9:
        locale_failures.append(f"champion {champion_field}={champion_count}/{len(champions)}")
    if augment_coverage < 0.8:
        locale_failures.append(f"augment {augment_field}={augment_count}/{len(augments)}")

if champion_tagged == 0 or augment_tagged == 0 or missing_breakers or locale_failures:
    raise SystemExit(
        "classification validation failed: "
        f"champion kit_tags={champion_tagged}/{len(champions)}, "
        f"augment kit_tags={augment_tagged}/{len(augments)}, "
        f"missing system breakers={missing_breakers}, "
        f"locale coverage failures={locale_failures}"
    )
PY

step "17b/19 generate internal pool rules  →  pool-rules.json"
python3 scripts/generate_pool_rules.py

step "17c/19 generate current internal combos  →  combos.json"
npx --yes tsx scripts/generate_internal_combos.ts

step "18/19 v3 statistics  →  augment-stats/champion-build feeds, changed augments, snapshots"
# Internal only: nothing here is exported to public/data. Optional: on any
# failure the lane restores its previous files (so a bad scrape is never
# published or snapshotted) and the run is marked degraded.
run_stats_v3() {
  # Every file this lane can write is backed up first and restored on ANY
  # failure (scrape, changed list, tags or schema gate), so nothing unchecked
  # reaches the commit. A file that did not exist before is removed. Works for
  # MAYHEM_DATA_DIR outside the repo too: no git involved.
  local backup f
  backup="$(mktemp -d)"
  local files=(augment-stats-feed.json champion-build-feed.json changed-augments.json augment-kit-tags.json)
  # run_lane calls this as `"$@" || code=$?`, so errexit is off in here: a backup
  # that fails to copy must stop the lane, or the restore below would delete a
  # live feed that has no backup.
  for f in "${files[@]}"; do
    if [ -f "$DATA_DIR/$f" ]; then cp "$DATA_DIR/$f" "$backup/$f" || { rm -rf "$backup"; return 1; }; fi
  done
  # the ARAMKit/ARAMGG lanes promote their snapshots with their feeds: they go back together
  if [ -d "$DATA_DIR/stats-snapshots" ]; then
    cp -a "$DATA_DIR/stats-snapshots" "$backup/stats-snapshots" || { rm -rf "$backup"; return 1; }
  fi
  # ARAMGG developer API first (its own atomic refresh). 0 = promoted (or the
  # release is unchanged), so the legacy scrape must not overwrite it; 2 = not
  # enabled or not configured (WASFUN_ARAMGG_LANE off, no confirmed contract or
  # no ARAMGG_DATA_API_KEY), so the legacy scrape runs as before; anything
  # else = ARAMGG failed. Either way a promoted ARAMGG snapshot is never
  # replaced by another provider's numbers: the previous feeds are kept. Until
  # ARAMGG has promoted once, a failed ARAMGG refresh falls back to the legacy
  # scrape (whole feeds from one provider, never mixed row by row) and the
  # run records the "aramgg" lane as degraded.
  #
  # ARAMKit's public files come before both (owner decision "Switch now",
  # 2026-10-13, an owner-accepted terms risk: scripts/aramkit_contract.py).
  # 0 = promoted or unchanged: ARAMGG is not called (no credits spent) and the
  # legacy scrape does not run. Once the feeds are ARAMKit's, a failed ARAMKit
  # refresh keeps them (degraded) rather than switching provider for a day;
  # only switching the ARAMKit lane off (exit 2) hands the feeds back to
  # ARAMGG, as a whole.
  #
  # AramHex gap lane (owner decision "Gap filler, ship now", 2026-11-06; an
  # owner-accepted licence risk: scripts/aramhex_contract.py). With
  # WASFUN_ARAMHEX_LANE=on the ARAMKit lane exits 4, touching nothing, while
  # ARAMKit has no release for Riot's patch (or only one older than the promoted
  # feeds). AramHex then promotes its release for Riot's patch, whole feeds; if it
  # has none (2) or fails (3), the ARAMKit lane reruns without the Riot-patch
  # check, and a 4 then means the promoted feeds are newer than ARAMKit's and stay.
  # Once ARAMKit publishes Riot's patch it takes the feeds back on the next run.
  #
  # Own-data gap lane (owner decision 2026-12-11, "use our own data 去重";
  # scripts/fetch_own_stats.py): with WASFUN_OWN_STATS_LANE=on it runs first in
  # the gap, before AramHex, and promotes our own deduplicated games for Riot's
  # patch once they pass its readiness gate; below the gate (2) or on a failure
  # (3) AramHex gets the gap as before.
  local aramkit=0
  python3 scripts/fetch_aramkit_stats.py || aramkit=$?
  if [ "$aramkit" -eq 4 ]; then
    local own=0
    python3 scripts/fetch_own_stats.py || own=$?
    if [ "$own" -eq 0 ]; then
      aramkit=0
    else
      [ "$own" -ne 2 ] && DEGRADED_LANES+=("wasfun")
      local aramhex=0
      python3 scripts/fetch_aramhex_stats.py || aramhex=$?
      if [ "$aramhex" -eq 0 ]; then
        aramkit=0
      else
        [ "$aramhex" -ne 2 ] && DEGRADED_LANES+=("aramhex")
        aramkit=0
        WASFUN_ARAMHEX_GAP=off python3 scripts/fetch_aramkit_stats.py || aramkit=$?
        [ "$aramkit" -eq 4 ] && aramkit=0
      fi
    fi
  fi
  # the feeds count as a production provider's when ARAMKit's or a gap lane's (AramHex, own data)
  local promoted_aramkit=0
  grep -Eq '"provider": *"(aramkit|aramhex|wasfun)"' "$DATA_DIR/augment-stats-feed.json" "$DATA_DIR/champion-build-feed.json" 2>/dev/null \
    && promoted_aramkit=1
  local aramgg=2
  if [ "$aramkit" -eq 0 ]; then
    aramgg=0
  elif [ "$aramkit" -ne 2 ] && [ "$promoted_aramkit" -eq 1 ]; then
    rm -rf "$backup"
    echo "✗ ARAMKit statistics refresh failed (exit $aramkit); the promoted ARAMKit feeds are kept" >&2
    return 1
  else
    if [ "$aramkit" -ne 2 ]; then
      echo "⚠ ARAMKit statistics refresh failed (exit $aramkit) before any ARAMKit promotion; trying ARAMGG" >&2
      DEGRADED_LANES+=("aramkit")
    fi
    aramgg=0
    python3 scripts/fetch_aramgg_stats.py || aramgg=$?
  fi
  local acquire="python3 scripts/scrape_mayhem_stats.py"
  local promoted_aramgg=0
  grep -Eq '"provider": *"aramgg"' "$DATA_DIR/augment-stats-feed.json" "$DATA_DIR/champion-build-feed.json" 2>/dev/null \
    && promoted_aramgg=1
  if [ "$aramgg" -eq 0 ]; then
    acquire=true
  elif [ "$promoted_aramgg" -eq 1 ] || [ "$promoted_aramkit" -eq 1 ]; then
    rm -rf "$backup"
    if [ "$aramgg" -eq 2 ]; then
      echo "✗ the feeds are a production provider's but no production lane is enabled/configured; not replacing them with the legacy scrape" >&2
    else
      echo "✗ ARAMGG statistics refresh failed (exit $aramgg); the promoted feeds are kept" >&2
    fi
    return 1
  elif [ "$aramgg" -ne 2 ]; then
    echo "⚠ ARAMGG statistics refresh failed (exit $aramgg) before any ARAMGG promotion; falling back to the legacy scrape" >&2
    DEGRADED_LANES+=("aramgg")
  fi
  if $acquire \
      && python3 scripts/changed_augments.py \
      && python3 scripts/augment_kit_tags.py \
      && python3 scripts/validate_stats_feeds.py; then
    rm -rf "$backup"
    python3 scripts/stats_snapshots.py
    return $?
  fi
  for f in "${files[@]}"; do
    if [ -f "$backup/$f" ]; then cp "$backup/$f" "$DATA_DIR/$f"; else rm -f "$DATA_DIR/$f"; fi
  done
  rm -rf "$DATA_DIR/stats-snapshots"
  [ -d "$backup/stats-snapshots" ] && cp -a "$backup/stats-snapshots" "$DATA_DIR/stats-snapshots"
  rm -rf "$backup"
  echo "✗ v3 statistics lane failed; restored the previous feeds and snapshots" >&2
  return 1
}
run_lane statistics-v3 optional run_stats_v3

# ARAMKit's item, rarity-odds and map files for the release the feeds came from
# (scripts/fetch_aramkit_extras.py → data/internal/aramkit-extras.json). Exit 2
# (lane off, or the feeds are not ARAMKit's) is a skip, not a degraded lane; on a
# failure the previous file stays.
run_aramkit_extras() {
  local code=0
  python3 scripts/fetch_aramkit_extras.py || code=$?
  [ "$code" -eq 2 ] && return 0
  return "$code"
}
run_lane aramkit-extras optional run_aramkit_extras

# Intel (owner request 2026-11-18): what the game files changed that Riot's notes did
# not say (scripts/intel_undocumented.py → undocumented-changes.json), then one claim
# ledger over it, the creator claims and the knowledge base §8 (intel_ledger.py →
# intel-ledger.json). changed_augments.py runs here too so a patch-day refresh reads
# Riot's Mayhem section even when no statistics release came with it; its failure
# (the article unreachable) keeps the previous entry. Optional: on failure the
# previous files stay, and the patch page shows no "not in Riot's notes" labels.
run_intel() {
  python3 scripts/changed_augments.py || echo "⚠ changed_augments failed; using the previous entry" >&2
  python3 scripts/intel_undocumented.py && python3 scripts/intel_ledger.py
}
run_lane intel optional run_intel

step "18b/19 champion catalog  ←  the promoted statistics provider"
# Owner decision 2026-10-07 (full switch): once ARAMGG's (or, since 2026-10-13,
# ARAMKit's) feeds are promoted the champion catalog and meta.json follow them as
# a whole; no-op on arammayhem feeds.
python3 scripts/champion_catalog_provider.py

step "19/19 export bounded public catalogs + patch/PBE presentation projections"
python3 scripts/export_public_catalog.py

step "19b/19 entity aliases  →  public/data/aliases/<locale>.json (names players search)"
# Reads the catalogs step 19 just exported, data/aliases/ and the Tencent hero
# list. Optional: on failure the previous alias files stay published.
run_lane entity-aliases optional python3 scripts/build_entity_aliases.py

step "19c/19 Weapon of Destiny  →  per-item gains on this patch and the one before"
# Reads the exported items.json and game tooltips plus step 13e's values, so the
# augment page can mark the rows a patch moved (scripts/weapon_of_destiny_changes.ts).
run_lane weapon-of-destiny-changes optional npx --yes tsx scripts/weapon_of_destiny_changes.ts

step "20/20 Data Dragon  →  active champion roster coverage gate"
python3 scripts/check_roster_coverage.py

step "21/21 finalize lane + clock status"
# Last write wins, and it happens only after every required gate has passed.
PIPELINE_COMPLETED=1
if [ ${#DEGRADED_LANES[@]} -eq 0 ]; then
  write_pipeline_status ok
else
  write_pipeline_status degraded
fi

STRUCTURAL_PATCH=$(python3 -c "import json; print(json.load(open('$DATA_DIR/patch-metadata.json')).get('patch') or 'unknown')" 2>/dev/null || echo unknown)
NEW_PATCH=$(python3 -c "import json; print(json.load(open('$META'))['patch'])")

# Clear Next.js cache — large data rewrites corrupt HMR state if the dev server was running.
rm -rf .next

printf "\n\033[1;32m✓ Data refresh complete\033[0m\n"
printf "  STRUCTURAL: %s (Riot patch notes)\n" "$STRUCTURAL_PATCH"
printf "  STATISTICS: %s (%s → %s)\n" "$NEW_PATCH" "$OLD_PATCH" "$NEW_PATCH"
if [ ${#DEGRADED_LANES[@]} -gt 0 ]; then
  printf "\033[1;33m  DEGRADED lanes: %s\033[0m\n" "${DEGRADED_LANES[*]}"
fi
printf "  Next: review 'git diff data/internal public/data/', run 'npm run build', commit.\n"
