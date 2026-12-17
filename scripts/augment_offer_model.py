#!/usr/bin/env python3
"""Fit the augment offer model (which cards a champion is shown each round) from overlay OCR screens.

Input: a JSON list exported from Supabase, one object per overlay round row:

    select left(r.game_hash,12) g, r.round k, r.ocr_confidence c, r.offered_augment_slugs f,
           r.rerolled_from rf, r.selected_augment_slug s, p.champion_slug ch, r.offset_seconds t
    from telemetry_round_choices r join telemetry_matches m using (game_hash)
    left join telemetry_participants p on p.game_hash=m.game_hash and p.slot=m.contributor_slot
    where m.patch='<patch>' order by 1,2;

`f` is the final screen, `rf` the earlier screens in order (rf[0] is the first screen shown).

Output: data/internal/augment-offer-model.json (internal: never copied to public/data).

What the model is, and what each part rests on (labels from CLAUDE.md "Claims about correctness"):
- deck = the champion's ARAMKit augment list (champion-build-feed.json) of the round's rarity,
  limited to ARAMKit availableStages, minus every card already shown this game ("dead cards").
  Pool membership and stage limits are checked against our OCR screens (two independent sources).
  Dead cards rarely reappear on our screens (checks.deadCards), but merge_split_rounds already assumes
  a card never comes back, so that count is not independent proof: unverified, our data only.
- round 1's rarity is counted on our first screens (our OCR of real games). Later rounds follow the
  rarity of the round before: counted on our first screens, or, with --picks, on the end-of-game
  augment lists of every player with exactly four augments in our uploaded games (pick order =
  list order, checked 799/803 against the overlay's screens). The pick counts cover ~800k players
  on 26.23 against ~1k games of screens; `python3 scripts/augment_offer_model.py --picks-sql
  --patch <patch>` prints their read-only query (one row per rarity sequence like "gsps").
- cards are drawn without replacement with one weight per augment, fitted here with shrinkage
  toward 1 (tau chosen by two-fold cross-validation on games) - a fit, unverified, our data only.
Everything the model then predicts per champion is unverified.

A new patch: pools come from the ARAMKit feed, which can still be the previous patch's (poolSource
says which). Screens of the previous patch may be pooled with the new one's (--rounds-patches) while
end-of-game lists show no augment added or removed; picks are always the new patch's own.

Usage: python3 scripts/augment_offer_model.py --rounds rounds.json --patch 26.23 [--picks picks.json]
       [--rounds-patches 26.23,26.24]
"""
from __future__ import annotations

import argparse
import collections
import json
import math
import os
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RARITIES = ("silver", "gold", "prismatic")
MERGE_GAP_SECONDS = 60
# Round 1 opens at level 3, under a minute in (median 38 s on 26.23). A first screen later than
# this means the overlay started late and missed round 1, so its rounds cannot be numbered.
MAX_FIRST_ROUND_START = 120
# Cards left out of every deck: too rare on our screens to weigh, offer rule unknown.
# 26.23: 0 of ~32 expected first-screen sightings each; picked in 243 and 278 of 1,156,090
# end-of-game augment lists (bees: 10,926). Both effects need Flash; whether the game offers
# them only with Flash is not measured (telemetry has no summoner spells).
UNMODELLED = ("flash-2", "flashbang")
# Headliner upgrades stored as roster-317x slugs (wasfun_stats_client.EXCLUDED_AUGMENT_PREFIX): not augments a
# player is offered, so they never block pooling and are never listed as unpooled.
HEADLINER_PREFIX = "roster-317"


def offered_counts(counts: dict) -> dict:
    return {s: n for s, n in counts.items() if not s.startswith(HEADLINER_PREFIX)}
TAUS = (2, 5, 10, 20, 40, 80)


def row_cards(row: dict) -> set[str]:
    cards = {x for x in row["f"] if x}
    for screen in row.get("rf") or []:
        cards |= {x for x in screen if x}
    return cards


def row_screens(row: dict) -> list[list[str]]:
    return [[x or "" for x in screen] for screen in (row.get("rf") or [])] + [[x or "" for x in row["f"]]]


def physical_rounds(rows: list[dict]) -> list[dict]:
    """Merge overlay rows that are one real round.

    The overlay sometimes splits one offer screen into two `round` rows: the second shares
    cards with the first and starts seconds later. Real rounds are minutes apart and never
    share a card (dead cards), so a shared card within MERGE_GAP_SECONDS means the same round.
    """
    out: list[dict] = []
    for row in sorted(rows, key=lambda r: r["k"]):
        cards = row_cards(row)
        if out:
            prev = out[-1]
            if (prev["cards"] & cards and row.get("t") is not None and prev["t_last"] is not None
                    and row["t"] - prev["t_last"] < MERGE_GAP_SECONDS):
                prev["screens"] += row_screens(row)
                prev["cards"] |= cards
                prev["t_last"] = row["t"]
                prev["conf"] = min(prev["conf"], row.get("c") or 0)
                if row.get("s"):
                    prev["sel"] = row["s"]
                continue
        out.append({"screens": row_screens(row), "cards": cards, "t_first": row.get("t"), "t_last": row.get("t"),
                    "conf": row.get("c") or 0, "sel": row.get("s")})
    for p in out:
        p["init"] = p["screens"][0]
    return out


def screen_rarity(screen: list[str], rarity: dict[str, str]) -> str | None:
    """The rarity of a three-card screen, or None when it is unreadable or mixed."""
    if len(screen) != 3 or not all(screen) or len(set(screen)) != 3:
        return None
    found = {rarity.get(x) for x in screen}
    return found.pop() if len(found) == 1 and None not in found else None


def load_catalog():
    augments = json.loads((ROOT / "data/internal/augments.json").read_text())["augments"]
    rarity = {a["slug"]: a["rarity"] for a in augments}
    by_roster = {a["cdragon"]["rosterId"]: a["slug"] for a in augments
                 if a.get("cdragon") and a["cdragon"].get("rosterId") is not None}
    feed = json.loads((ROOT / "data/internal/champion-build-feed.json").read_text())
    champions = feed["feed"]["champions"] if "champions" in feed.get("feed", {}) else feed["champions"]
    pools: dict[str, set[str]] = {}
    stages: dict[tuple[str, str], tuple[int, ...]] = {}
    for champ, data in champions.items():
        pools[champ] = set()
        for row in data["augments"]:
            slug = by_roster.get(int(row["sourceSlug"]))
            if slug is None or slug not in rarity:
                continue
            pools[champ].add(slug)
            stages[(champ, slug)] = tuple(row.get("availableStages") or (1, 2, 3, 4))
    return rarity, pools, stages, feed.get("patch")


def p_in_three(weights: dict[str, float], cands: list[str]) -> dict[str, float]:
    """Approximate chance each candidate is among three weighted draws (used only for fitting)."""
    total = sum(weights.get(a, 1.0) for a in cands)
    return {a: 1 - (1 - weights.get(a, 1.0) / total) ** 3 for a in cands}


def screens_for(games, rarity, pools, stages):
    """(candidates, first-screen cards) for every readable first screen, with dead cards removed."""
    out = []
    for g in games:
        dead: set[str] = set()
        for i, p in enumerate(g["rounds"]):
            lab = screen_rarity(p["init"], rarity)
            if lab:
                cands = [a for a in pools[g["ch"]] if rarity[a] == lab
                         and (i + 1) in stages[(g["ch"], a)] and a not in dead]
                if set(p["init"]) <= set(cands):
                    out.append((cands, set(p["init"])))
            dead |= p["cards"]
    return out


def fit_weights(screens, tau: float, iters: int = 40) -> dict[str, float]:
    weights: dict[str, float] = collections.defaultdict(lambda: 1.0)
    observed = collections.Counter(a for _, seen in screens for a in seen)
    for _ in range(iters):
        expected: collections.Counter = collections.Counter()
        for cands, _ in screens:
            for a, p in p_in_three(weights, cands).items():
                expected[a] += p
        new = {a: (observed[a] + tau) / (expected[a] / weights[a] + tau) for a in expected}
        mean = sum(new.values()) / len(new)
        weights = collections.defaultdict(lambda: 1.0, {a: v / mean for a, v in new.items()})
    return dict(weights)


def log_likelihood(screens, weights) -> float:
    total = 0.0
    for cands, seen in screens:
        for a, p in p_in_three(weights, cands).items():
            p = min(max(p, 1e-6), 1 - 1e-6)
            total += math.log(p) if a in seen else math.log(1 - p)
    return total


def fit_rarity_joint_from_initial_offers(games: list[dict], rarity: dict[str, str]) -> tuple[dict, int]:
    """81-state 4-stage joint counts J[t1][t2][t3][t4] fitted strictly from overlay initial-offer tiers.

    DATA INTEGRITY RULE: Never fit J from post-game Riot/LCU picked tiers (telemetry_participants.augment_slugs),
    because Golden Reroll and tier-upgrade rerolls contaminate picked tiers. Only clean 4-round games whose four
    initial screens (`p["init"]`, before any reroll) each have a single readable rarity enter J.
    """
    table = {t1: {t2: {t3: {t4: 0 for t4 in RARITIES} for t3 in RARITIES} for t2 in RARITIES} for t1 in RARITIES}
    counted = 0
    for g in games:
        if len(g["rounds"]) != 4:
            continue
        labels = [screen_rarity(p["init"], rarity) for p in g["rounds"]]
        if all(lab in RARITIES for lab in labels):
            t1, t2, t3, t4 = labels  # type: ignore[misc]
            table[t1][t2][t3][t4] += 1
            counted += 1
    return table, counted


def reroll_rarity(rounds: list[dict], rarity: dict[str, str]) -> tuple[dict, dict]:
    """What rarity a reroll brings, counted on single-rarity first screens.

    A reroll usually draws the screen's rarity, but our screens show it changing about one time
    in twenty (a Golden or Hacked Reroll goes one tier up; downgrades are seen too, cause
    unknown). Only a card still of the screen's rarity counts as the one rerolled, so a card a
    reroll just brought up and is rerolled again does not count as a downgrade. Also counts
    rounds where one slot changed more than once, which a single reroll per offering cannot do
    (a split or merged round row), as a data check.
    """
    counts: dict[str, collections.Counter] = collections.defaultdict(collections.Counter)
    repeats = rounds_seen = 0
    for p in rounds:
        base = screen_rarity(p["init"], rarity)
        if not base:
            continue
        rounds_seen += 1
        changed: collections.Counter = collections.Counter()
        for before, after in zip(p["screens"], p["screens"][1:]):
            if len(before) != 3 or len(after) != 3:
                continue
            for slot, (old, new) in enumerate(zip(before, after)):
                if not old or not new or old == new:
                    continue
                changed[slot] += 1
                if rarity.get(old) == base and rarity.get(new):
                    counts[base][rarity[new]] += 1
        repeats += any(n > 1 for n in changed.values())
    return ({r: dict(c) for r, c in sorted(counts.items())},
            {"rounds": rounds_seen, "slotChangedTwice": repeats})


def build(rows: list[dict], patch: str) -> dict:
    rarity, pools, stages, feed_patch = load_catalog()
    by_game: dict[str, list[dict]] = collections.defaultdict(list)
    for row in rows:
        by_game[row["g"]].append(row)
    games = [{"g": g, "ch": rs[0].get("ch"), "rounds": physical_rounds(rs)} for g, rs in by_game.items()]
    clean = [g for g in games if g["ch"] in pools and len(g["rounds"]) <= 4
             and all(p["conf"] == 1 for p in g["rounds"])
             and g["rounds"][0]["t_first"] is not None and g["rounds"][0]["t_first"] <= MAX_FIRST_ROUND_START]

    # rarity chain on first screens
    first: collections.Counter = collections.Counter()
    nxt: dict[str, dict[str, collections.Counter]] = collections.defaultdict(lambda: collections.defaultdict(collections.Counter))
    sync = collections.Counter()
    for g in clean:
        labels = [screen_rarity(p["init"], rarity) for p in g["rounds"]]
        for i, lab in enumerate(labels):
            sync["single" if lab else "other"] += 1
            if i == 0 and lab:
                first[lab] += 1
            if i > 0 and lab and labels[i - 1]:
                nxt[f"{i}-{i + 1}"][labels[i - 1]][lab] += 1

    # dead cards: a card shown earlier coming back in a later first screen of its rarity
    back = expected_back = 0.0
    for g in clean:
        for i, p in enumerate(g["rounds"]):
            for later in g["rounds"][i + 1:]:
                lab = screen_rarity(later["init"], rarity)
                if not lab:
                    continue
                n = sum(1 for a in pools[g["ch"]] if rarity[a] == lab)
                for x in p["cards"]:
                    if rarity.get(x) == lab and x in pools[g["ch"]]:
                        back += x in later["init"]
                        expected_back += 3 / n

    # pool and stage coverage of first-screen cards
    cards = in_pool = off_stage = 0
    for g in clean:
        for i, p in enumerate(g["rounds"]):
            if not screen_rarity(p["init"], rarity):
                continue
            for x in p["init"]:
                cards += 1
                in_pool += x in pools[g["ch"]]
                off_stage += x in pools[g["ch"]] and (i + 1) not in stages[(g["ch"], x)]

    reroll_counts, reroll_check = reroll_rarity([p for g in clean for p in g["rounds"]], rarity)
    joint_counts, joint_games = fit_rarity_joint_from_initial_offers(clean, rarity)

    # weights with tau chosen by two-fold cross-validation over games
    half_a = [g for g in clean if int(g["g"][:2], 16) % 2 == 0]
    half_b = [g for g in clean if int(g["g"][:2], 16) % 2 == 1]
    sa, sb = screens_for(half_a, rarity, pools, stages), screens_for(half_b, rarity, pools, stages)
    base = log_likelihood(sa, {}) + log_likelihood(sb, {})
    cv = {}
    for tau in TAUS:
        cv[tau] = round(log_likelihood(sb, fit_weights(sa, tau)) + log_likelihood(sa, fit_weights(sb, tau)) - base, 1)
    tau = max(cv, key=cv.get)
    all_screens = screens_for(clean, rarity, pools, stages)
    weights = fit_weights(all_screens, tau)

    pools = {c: p - set(UNMODELLED) for c, p in pools.items()}
    slugs = sorted({a for p in pools.values() for a in p})
    index = {s: i for i, s in enumerate(slugs)}
    return {
        "schemaVersion": 1,
        "patch": patch,
        "poolSource": {"provider": "aramkit", "file": "data/internal/champion-build-feed.json", "patch": feed_patch},
        "sample": {"source": "telemetry_round_choices (overlay OCR)", "games": len(games), "cleanGames": len(clean),
                   "cleanRounds": sum(len(g["rounds"]) for g in clean), "fittedScreens": len(all_screens)},
        "rarityChain": {"first": dict(first), "next": {k: {r: dict(c) for r, c in v.items()} for k, v in sorted(nxt.items())}},
        "rarityJointScreens": {"games": joint_games, "table": joint_counts},
        "rerollRarity": reroll_counts,
        "tau": tau,
        "crossValidation": {"logLikelihoodGainVsUniform": cv},
        "weights": {a: round(w, 4) for a, w in sorted(weights.items())},
        "checks": {
            "singleRarityScreens": dict(sync),
            "deadCards": {"reappeared": int(back), "expectedIfNotRemoved": round(expected_back, 1)},
            "firstScreenCards": {"total": cards, "inChampionList": in_pool, "outsideAvailableStages": off_stage},
            "rerolls": reroll_check,
        },
        "unmodelled": list(UNMODELLED),
        "slugs": slugs,
        "rarity": {s: rarity[s] for s in slugs},
        "pools": {c: sorted(index[a] for a in p) for c, p in sorted(pools.items())},
        "stageLimits": {c: {a: list(st) for (cc, a), st in sorted(stages.items()) if cc == c and st != (1, 2, 3, 4)}
                        for c in sorted(pools)},
    }


RARITY_LETTER = {"silver": "s", "gold": "g", "prismatic": "p"}


def picks_sql(patch: str) -> str:
    """Read-only query: how many four-augment players picked each rarity sequence (e.g. "gsps")."""
    rarity = load_catalog()[0]
    values = ",".join(f"('{slug}','{RARITY_LETTER[r]}')" for slug, r in sorted(rarity.items()) if r in RARITY_LETTER)
    return (
        f"with r(slug, rar) as (values {values}), p as (select tp.augment_slugs a from public.telemetry_participants tp "
        f"join public.telemetry_matches m on m.game_hash = tp.game_hash where m.patch = '{patch}' "
        "and cardinality(tp.augment_slugs) = 4) select r1.rar||r2.rar||r3.rar||r4.rar seq, count(*) n from p "
        "join r r1 on r1.slug = p.a[1] join r r2 on r2.slug = p.a[2] join r r3 on r3.slug = p.a[3] "
        "join r r4 on r4.slug = p.a[4] group by 1 order by 1;"
    )


def pick_chain(sequences: dict[str, int]) -> dict[str, dict[str, dict[str, int]]]:
    """Rarity of pick i+1 by rarity of pick i, from counts of four-letter rarity sequences."""
    names = {v: k for k, v in RARITY_LETTER.items()}
    out: dict[str, dict[str, collections.Counter]] = collections.defaultdict(lambda: collections.defaultdict(collections.Counter))
    for seq, n in sequences.items():
        if len(seq) != 4 or any(ch not in names for ch in seq):
            raise ValueError(f"not a rarity sequence: {seq!r}")
        for i in range(3):
            out[f"{i + 1}-{i + 2}"][names[seq[i]]][names[seq[i + 1]]] += int(n)
    return {k: {r: dict(c) for r, c in sorted(v.items())} for k, v in sorted(out.items())}


def apply_picks(model: dict, sequences: dict[str, int]) -> dict:
    """Later rounds' rarity chain from end-of-game pick counts; `rarityJoint` / `rarityJointScreens` stay
    strictly initial-offer-only (never overwritten from picked tiers, which tier-upgrade rerolls contaminate)."""
    model["rarityChainScreens"] = model["rarityChain"]
    model["rarityChain"] = {"first": model["rarityChain"]["first"], "next": pick_chain(sequences)}
    model["sample"]["picks"] = {
        "source": "telemetry_participants augment_slugs, players with exactly four augments",
        "players": sum(int(n) for n in sequences.values()),
    }
    return model


# --- rebuilding from the match store (Update Data, scripts/update-data.sh's step in update-data.yml) ---------------
# A patch store label (26.24) is checked before it reaches any SQL text.
PATCH_LABEL = re.compile(r"^\d{2}\.\d{1,2}$")
# Below these the new patch's model is a gap: the old model stays and the overlay panel hides on the new patch.
MIN_PICK_PLAYERS = 20_000
MIN_CLEAN_GAMES = 100
# Pooling an earlier patch's screens is refused when an augment picked this often there is gone on the new one.
VANISHED_MIN_PICKS = 300
# A new-patch augment picked this often but in no champion pool is listed as a gap in the model.
UNPOOLED_MIN_PICKS = 50


def checked_label(patch: str) -> str:
    if not PATCH_LABEL.match(patch or ""):
        raise ValueError(f"{patch!r} is not a store patch label like 26.24")
    return patch


def rounds_sql(patches: list[str], project: str | None = None) -> str:
    """Read-only query: every overlay round row of these patches as one JSON array (module docstring's columns).
    `project`: the BigQuery copy's project (match_store.py), else Postgres; both answer the same JSON."""
    labels = ",".join(f"'{checked_label(p)}'" for p in patches)
    if project is not None:
        from match_store import table
        return (
            "SELECT TO_JSON_STRING(ARRAY(SELECT JSON_OBJECT('g', LEFT(r.game_hash, 12), 'k', r.round, "
            "'c', r.ocr_confidence, 'f', r.offered_augment_slugs, "
            # the copy stores this JSON column as JSON text (bigquery_mirror.to_row): unwrap it
            "'rf', COALESCE(SAFE.PARSE_JSON(JSON_VALUE(r.rerolled_from)), r.rerolled_from), "
            "'s', r.selected_augment_slug, 'ch', p.champion_slug, 't', r.offset_seconds) "
            f"FROM {table(project, 'telemetry_round_choices')} r JOIN {table(project, 'telemetry_matches')} m "
            f"USING (game_hash) LEFT JOIN {table(project, 'telemetry_participants')} p "
            f"ON p.game_hash = m.game_hash AND p.slot = m.contributor_slot WHERE m.patch IN ({labels}) "
            "ORDER BY LEFT(r.game_hash, 12), r.round))"
        )
    return (
        "select coalesce(json_agg(rr order by g, k), '[]'::json)::text from (select left(r.game_hash,12) g, r.round k, "
        "r.ocr_confidence c, r.offered_augment_slugs f, r.rerolled_from rf, r.selected_augment_slug s, "
        "p.champion_slug ch, r.offset_seconds t from public.telemetry_round_choices r "
        "join public.telemetry_matches m using (game_hash) left join public.telemetry_participants p "
        f"on p.game_hash = m.game_hash and p.slot = m.contributor_slot where m.patch in ({labels})) rr;"
    )


def picks_json_sql(patch: str, project: str | None = None) -> str:
    """picks_sql folded into one JSON object {"gsps": n, ...}."""
    if project is not None:
        from match_store import table
        rarity = load_catalog()[0]
        values = ", ".join(f"STRUCT('{slug}' AS slug, '{RARITY_LETTER[r]}' AS rar)"
                           for slug, r in sorted(rarity.items()) if r in RARITY_LETTER)
        return (
            f"WITH r AS (SELECT * FROM UNNEST([{values}])), p AS (SELECT tp.augment_slugs a "
            f"FROM {table(project, 'telemetry_participants')} tp JOIN {table(project, 'telemetry_matches')} m "
            f"ON m.game_hash = tp.game_hash WHERE m.patch = '{checked_label(patch)}' AND ARRAY_LENGTH(tp.augment_slugs) = 4), "
            "s AS (SELECT CONCAT(r1.rar, r2.rar, r3.rar, r4.rar) seq, COUNT(*) n FROM p "
            "JOIN r r1 ON r1.slug = p.a[OFFSET(0)] JOIN r r2 ON r2.slug = p.a[OFFSET(1)] "
            "JOIN r r3 ON r3.slug = p.a[OFFSET(2)] JOIN r r4 ON r4.slug = p.a[OFFSET(3)] GROUP BY 1) "
            "SELECT TO_JSON_STRING(JSON_OBJECT(IFNULL(ARRAY_AGG(seq ORDER BY seq), ARRAY<STRING>[]), "
            "IFNULL(ARRAY_AGG(n ORDER BY seq), ARRAY<INT64>[]))) FROM s"
        )
    inner = picks_sql(checked_label(patch)).rstrip().rstrip(";")
    return f"select coalesce(json_object_agg(seq, n), '{{}}'::json)::text from ({inner}) s;"


def augment_counts_sql(patches: list[str], project: str | None = None) -> str:
    """End-of-game picks per augment per patch: {"26.24": {"slug": n}}."""
    labels = ",".join(f"'{checked_label(p)}'" for p in patches)
    if project is not None:
        from match_store import table
        return (
            "WITH c AS (SELECT m.patch, slug, COUNT(*) n "
            f"FROM {table(project, 'telemetry_participants')} tp "
            f"JOIN {table(project, 'telemetry_matches')} m ON m.game_hash = tp.game_hash "
            "CROSS JOIN UNNEST(tp.augment_slugs) slug "
            f"WHERE m.patch IN ({labels}) GROUP BY 1, 2), "
            "x AS (SELECT patch, JSON_OBJECT(ARRAY_AGG(slug ORDER BY slug), ARRAY_AGG(n ORDER BY slug)) slugs "
            "FROM c GROUP BY patch) "
            "SELECT TO_JSON_STRING(JSON_OBJECT(IFNULL(ARRAY_AGG(patch ORDER BY patch), ARRAY<STRING>[]), "
            "IFNULL(ARRAY_AGG(slugs ORDER BY patch), ARRAY<JSON>[]))) FROM x"
        )
    return (
        "select coalesce(json_object_agg(patch, slugs), '{}'::json)::text from (select patch, json_object_agg(slug, n) "
        "slugs from (select m.patch, unnest(tp.augment_slugs) slug, count(*) n from public.telemetry_participants tp "
        f"join public.telemetry_matches m on m.game_hash = tp.game_hash where m.patch in ({labels}) "
        "group by 1, 2) c group by patch) x;"
    )


class ModelGap(Exception):
    """The new patch's model cannot be built yet; the reason is printed and the old model is kept."""


def rebuild_from_store(patch: str, previous: str | None, run, project: str | None = None) -> dict:
    """The new patch's model straight from the match store; `run` executes one read-only statement (`project`: the
    BigQuery copy's project, else Postgres)."""
    patch = checked_label(patch)
    picks = json.loads(run(picks_json_sql(patch, project)) or "{}")
    players = sum(int(n) for n in picks.values())
    if players < MIN_PICK_PLAYERS:
        raise ModelGap(f"{patch}: {players} four-augment players, the rarity chain needs {MIN_PICK_PLAYERS}")
    patches = [patch]
    counts: dict = {}
    if previous and previous != patch:
        counts = json.loads(run(augment_counts_sql([checked_label(previous), patch], project)) or "{}")
        old, new = offered_counts(counts.get(previous, {})), offered_counts(counts.get(patch, {}))
        vanished = sorted(s for s, n in old.items() if n >= VANISHED_MIN_PICKS and not new.get(s))
        if vanished:
            print(f"not pooling {previous} screens: gone on {patch}: {', '.join(vanished)}")
        else:
            patches = [previous, patch]
    model = build(json.loads(run(rounds_sql(patches, project)) or "[]"), patch)
    if model["sample"]["cleanGames"] < MIN_CLEAN_GAMES:
        raise ModelGap(f"{patch}: {model['sample']['cleanGames']} clean games of screens ({'+'.join(patches)}), "
                       f"the weights need {MIN_CLEAN_GAMES}")
    model["sample"]["patches"] = patches
    model = apply_picks(model, picks)
    pooled = set(model["slugs"])
    new = offered_counts(counts.get(patch) or json.loads(run(augment_counts_sql([patch], project)) or "{}").get(patch, {}))
    model["unpooled"] = sorted(s for s, n in new.items()
                               if n >= UNPOOLED_MIN_PICKS and s not in pooled and s not in UNMODELLED)
    return model


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--rounds", help="exported rows JSON (see module docstring)")
    ap.add_argument("--patch", required=True)
    ap.add_argument("--picks", help='end-of-game rarity sequence counts JSON {"gsps": n, ...} (--picks-sql)')
    ap.add_argument("--picks-sql", action="store_true", help="print the read-only query for --picks and stop")
    ap.add_argument("--rounds-patches", help="patches the --rounds rows come from, comma-separated, recorded in "
                    "sample (screens of earlier patches can be pooled while the augment set is unchanged)")
    ap.add_argument("--from-db", action="store_true",
                    help="rebuild for --patch from the match store's BigQuery copy (match_store.py) when --out is another "
                         "patch's; exit 3 with the reason when the data is not there yet")
    ap.add_argument("--out", default=str(ROOT / "data/internal/augment-offer-model.json"))
    args = ap.parse_args()
    if args.picks_sql:
        print(picks_sql(args.patch))
        return
    if args.from_db:
        from match_store import store_reader

        out = Path(args.out)
        existing = json.loads(out.read_text()) if out.exists() else {}
        current = existing.get("patch")
        feed_patch = load_catalog()[3]
        # also rebuilt when ARAMKit catches up, so the decks move to the new patch's champion lists
        # and when the model predates a field the overlay reads (rerollRarity, 2026-12-12)
        if (current == args.patch and (existing.get("poolSource") or {}).get("patch") == feed_patch
                and "rerollRarity" in existing):
            print(f"offer model already {args.patch} (pools {feed_patch})")
            return
        previous = existing.get("sample", {}).get("patches", [current])[0] if current == args.patch else current
        try:
            project, run = store_reader()  # the BigQuery copy: Supabase keeps only recent days
        except RuntimeError as gap:
            raise SystemExit(f"--from-db: {gap}")
        try:
            model = rebuild_from_store(args.patch, previous, run, project)
        except ModelGap as gap:
            print(f"offer model stays {current}: {gap}")
            raise SystemExit(3)
        out.write_text(json.dumps(model, ensure_ascii=False, separators=(",", ":")) + "\n")
        print(json.dumps({k: model[k] for k in ("patch", "sample", "tau", "checks", "unpooled")}, indent=1))
        return
    if not args.rounds:
        ap.error("--rounds is required")
    model = build(json.loads(Path(args.rounds).read_text()), args.patch)
    if args.rounds_patches:
        model["sample"]["patches"] = [patch.strip() for patch in args.rounds_patches.split(",") if patch.strip()]
    if args.picks:
        model = apply_picks(model, json.loads(Path(args.picks).read_text()))
    Path(args.out).write_text(json.dumps(model, ensure_ascii=False, separators=(",", ":")) + "\n")
    print(json.dumps({k: model[k] for k in ("patch", "sample", "tau", "checks")}, indent=1))


if __name__ == "__main__":
    main()
