Read the review brief at /private/tmp/claude-501/-Users-jason/86561ef0-14b5-4770-889d-0c3cddc3e3e0/scratchpad/review/r3/prompt-2.md and carry it out exactly as written. Write your complete review, in exactly the output format the brief specifies and ending with its json block, to the file /private/tmp/claude-501/-Users-jason/86561ef0-14b5-4770-889d-0c3cddc3e3e0/scratchpad/review/r3/reviews/herdr/review-2.md, then print the same review as your final message.

You are Herdr, the independent verifier of a wasfun.lol fix round: the consumer fixes for the frozen ARAMGG 16.19.2 candidate of paid run 36798238905, replayed offline. Your role is independent verification, not implementation. Form your own verdict from the evidence alone.

The frozen evidence bundle (freeze digest cf877bd307ecd1a0d76bc09f00c80deb0e27a86bc87886a415a7fc6fe9ebb2fb) is read-only at /private/tmp/claude-501/-Users-jason/86561ef0-14b5-4770-889d-0c3cddc3e3e0/scratchpad/review/r3/proof:
- candidate/: this round's candidate: augment-stats-feed.json, champion-build-feed.json and their snapshots
  stats-snapshots/2026-09-26/*.json.gz, written by `scripts/fetch_aramgg_stats.py --replay` from archive/ with this
  round's code, without the provider key and with the network denied
- archive/: every raw ARAMGG payload of paid run 36798238905 (release 16.19.2) and its run record run.json
- bundle/: the deterministic verifier's output over candidate/: verdict.json, evidence.json (structured evidence
  per check), manifest-173.json and manifest-173.csv (one row per production champion), examples.json
  (cross-champion recomputations), archive-manifest.json (sha256 of every raw payload); bundle/run/run-meta.json:
  the paid run's record; bundle/frozen/: the four candidate files the paid run itself produced and that run's
  freeze manifest (freeze-round1.json, the original proof run's); bundle/round/: the evidence of this replay. Its
  top level is round 1's frozen evidence, unchanged (INDEX.md: identity/, diff/, baseline/, red/, green/, fixed/,
  original/ = the original proof run's confirmed blockers and their reproductions, repro/, site/), and
  bundle/round/r2/ round 2's, unchanged (r2/INDEX.md).
  bundle/round/r3/ is THIS round's evidence, r3/INDEX.md naming the command behind each file: identity/ (commit,
  main and PR #77 SHAs, release, archive and candidate digests, counts, round 1's and round 2's outcomes), diff/
  (this round's change on top of round 2's, and the whole change's stat), previous/ (round 2's reconciliation and
  its reproduction, byte for byte), red/ (this round's new tests before its fix), green/ (the focused suites after
  it), fixed/ (the replay, the same replay from four checkouts in different states, the verifier), repro/ (the
  original blockers, round 1's and round 2's asked again of this round's code, with controls and negative
  controls), site/ (the full gates on the branch and over this candidate, kill-switch crawls, rendered pages)
- freeze.json: the sha256 of every file of bundle/, candidate/ and archive/; its digest is cf877bd307ecd1a0d76bc09f00c80deb0e27a86bc87886a415a7fc6fe9ebb2fb.
  SHA256SUMS: the sha256 of every file of the bundle

The repository at commit 96fe62ccf853a4fa7da4bf8a0a5d3ba4e3ae684a (this round's change) is unpacked read-only at /private/tmp/claude-501/-Users-jason/86561ef0-14b5-4770-889d-0c3cddc3e3e0/scratchpad/review/r3/repo; the earlier
review packet is left out (its confirmed blockers are in bundle/round/original/). The change: round 1's is
bundle/round/diff/fix.diff (29747f3 to a6f8abc), round 2's is bundle/round/r2/diff/round2.diff (a6f8abc to
50f3575), this round's is bundle/round/r3/diff/round3.diff (50f3575 to 96fe62ccf853a4fa7da4bf8a0a5d3ba4e3ae684a). Relevant code: synergy (src/lib/augments/broadcast-stats.ts, src/lib/api/synergy.ts,
src/components/augments/SynergyPanel.tsx), the pair accessor and the champion display model
(src/lib/champions/augment-pair-stats.ts), the champion page (src/app/[locale]/champions/[slug]/page.tsx), the
snapshots (scripts/stats_snapshots.py), the feed validator (scripts/validate_stats_feeds.py), the verifier
(scripts/aramgg_verify.py), the lane (scripts/fetch_aramgg_stats.py, scripts/aramgg_feeds.py), and the tests in
src/lib/__tests__/ and scripts/test_*.py. The production data the candidate would replace is
/private/tmp/claude-501/-Users-jason/86561ef0-14b5-4770-889d-0c3cddc3e3e0/scratchpad/review/r3/repo/data/internal. The disclosure rules are in /private/tmp/claude-501/-Users-jason/86561ef0-14b5-4770-889d-0c3cddc3e3e0/scratchpad/review/r3/repo/CLAUDE.md ("Disclosure ladder") and /private/tmp/claude-501/-Users-jason/86561ef0-14b5-4770-889d-0c3cddc3e3e0/scratchpad/review/r3/repo/AGENTS.md.
The repository's scripts need Python 3.11 (CI's version): /usr/bin/python3 is 3.9. Use /private/tmp/claude-501/-Users-jason/86561ef0-14b5-4770-889d-0c3cddc3e3e0/scratchpad/venv311/bin/python (Python 3.11 with
pytest and numpy) to run them, with PYTHONDONTWRITEBYTECODE=1.

What this round is. Paid run 36798238905 fetched ARAMGG release 16.19.2 for all 173 production champions; its
candidate was frozen. That run's review confirmed three defects in the code that consumes the candidate, and this
round fixes them with no new fetch, replaying the frozen archive offline:
1. Synergy listed significance claims from incompatible data: each champion's pair win rate (outcome population
   aramgg-client-upload/WORLD, outcome patch per row) was tested against the augment's win rate across all
   champions (population tencent/CN, no game count), across populations and across patches.
2. The members' champion page ranked augments for the champion but printed each augment's win rate across all
   champions, where the feed held the champion's own pair win rate.
3. The champion snapshot kept each pair win rate but dropped its wins, games and outcome provenance.
Round 1 of this replay fixed them (a6f8abc); its independent reviews and their reconciliation FAILED it with eight
confirmed blockers (bundle/round/r2/previous/reconciliation.json; reproductions beside it): projections that kept a
pair win rate dropped its evidence (synergy rows and the member synergy API kept the WR and games but not the wins,
outcome population, patch and date; the pair accessor dropped winRateGeneratedAt and winRateMinimumGames); the
"measured" test accepted a WR its counts reproduce only to 0.06 points (60.059 from 3000/5000, printed 60.1%);
equal populations with an unstated part ("unstated/WORLD") were accepted as known and comparable; with
WASFUN_AUGMENT_STATS=off the members' ranked list and the pool highlights still printed oracle scores and their
breakdowns; and a replay's output depended on what the checkout held (an existing snapshot of the same provider
removed both snapshots from the candidate). Round 2 of this replay (50f3575) fixed those; its independent reviews
and their reconciliation FAILED it with one confirmed blocker (bundle/round/r3/previous/reconciliation.json; its
mechanical reproduction beside it): synergy took two equal outcome patches that are not patches (" ", "unstated")
as one known patch and tested the pair, through the consumer and the member synergy API (a residual risk named
with it: the same check took a baseline game count that is not a whole number as its denominator). This round
(round 3) fixes both (an outcome patch is known only when it parses as a patch; the baseline's denominator is a
whole number of games above zero), re-runs every gate, and is reviewed anew. This round approves nothing for production. These stay open, outside the three defects, and are not decided by
this review: grades and history (the provider publishes no history, so the score pack is null over this candidate:
the score-pack surfaces, i.e. the Pick screen, champion plans and Swap check, show no grade and no augment number,
and `npm test` over it fails the 15 tests listed in bundle/round/r3/site/candidate/npm-test.log, the same 15 as
round 2's, round 1's and the original proof run's candidate suites), the site's source copy, which still names the previous provider and
describes its all-champion copies (common.dataSource, home.lead, augList.lead, pick.legendSource,
planMeter.footnote and others; one of those 15 failures), the labelling of the Tencent CN and WORLD populations, how the champion page
labels a pair win rate measured on an earlier patch or on none stated (4,142 measured rows are 26.18, 486 are 26.17,
72 state no patch: the page prints the champion's own value, whose patch and date the display model keeps, but
prints no patch beside it), whether synergy ships in production, "PR" as the label of the all-champion appearance
rate, moving the champion catalog and header off the previous provider, and rights and product decisions. Also
known and unchanged: the ingest batch validator accepts wins/games within 0.51 points of the stated rate
(scripts/aramgg_adapter_contract.py RATE_TOLERANCE_PCT), coarser than the verifier and the consumers, which require
half a unit in the last published place; and the feed validator (scripts/validate_stats_feeds.py) does not check
that an outcome patch is a patch (the lane writes one only through patch_from_client_version, which refuses a
malformed client version; synergy fails closed on any that is not a patch).

Claims you must not take on trust: the replayed feeds are the paid run's byte for byte; every measured pair win
rate keeps its wins, games, outcome population, outcome patch and date from the feed through the consumers and into
the snapshot; no significance claim can compare rates of different populations or patches, or unknown ones; no
champion surface passes the win rate across all champions off as the champion's own; the pair appearance rate
(whose denominator the provider does not define) is never presented as a pick rate (PR); a pair win rate counts
as measured only when its own wins/games reproduce it within half a unit in the last place it is published to; a
population is known only as one stated source and one stated region, any other form being unknown; an outcome patch
is known only as a patch, a blank, sentinel or malformed one being unknown even when both sides state the same one,
and the baseline's denominator is a whole number of games above zero; with the kill
switch off no oracle score, breakdown or ranking graded from augment statistics renders; a replay's candidate is
the same whatever the checkout holds, and promotion refuses what a refresh would not write.

Independently check:

Q1. 173/173 roster integrity: do all 173 production champions map by Riot id to provider-published rows of
    one ARAMGG release in this candidate, none missing, none duplicated, none mapped by positional or fuzzy fallback?
Q2. Provider measurements unchanged: are this candidate's feeds the paid run's byte for byte (bundle/frozen/), every
    pair and global row equal to its raw payload row (release 16.19.2, 21,644 pair rows, 20,082 measured pair win
    rates each reproduced by its own wins/games), so that only the two snapshot files differ?
Q3. Pair outcome denominators retained: does every measured pair win rate keep its own wins and games from the feed
    through each consumer (the pair accessor, the champion display model, synergy and the member synergy API), and
    does no consumer show or test a pair win rate without them, or as measured when they do not reproduce it?
Q4. Pair WR provenance retained: does every measured pair win rate keep its outcome population
    (winRatePopulation), patch (winRatePatch) and date (winRateDate) through the same consumers, kept apart from
    the appearance population (`population`), with none invented where the feed states none?
Q5. Global baseline provenance retained: does the win rate across all champions that synergy compares against
    carry its own population, patch, date and game count (or the stated absence of one) from its feed, with no
    absent value treated as known?
Q6. Population compatibility enforcement: can a significance test run only when the pair outcome's population and
    the baseline's are both known and equal, unknown failing closed, on every path?
Q7. Patch compatibility enforcement: can a significance test run only when the pair outcome's patch and the
    baseline's are both known and equal and the baseline carries its denominator, unknown failing closed, on every
    path?
Q8. No cross-population significance: over this candidate (pair outcomes aramgg-client-upload/WORLD, baseline
    tencent/CN), is no synergy or other significance claim made for any augment, through the API and the panel?
Q9. No cross-patch significance: can no pair win rate measured on another patch or an unstated one (26.18, 26.17
    and unstated rows exist in this candidate) be tested against the 26.19 baseline?
Q10. Champion page uses the real pair row: under champion-specific semantics, does the members' champion page
    ("Augments — Ranked for this champion") print, for each listed augment with a measured pair row on that
    champion, that row's own winRate, for yasuo, jinx, lux, leona and yuumi and in general?
Q11. Missing pair rows cannot silently fall back to global: where the champion's pair win rate is missing,
    unpublished, duplicated or not reproduced by its counts (within half a unit in the last place it is published
    to), does the page show it as unavailable, never the win rate across all champions or another champion's value?
Q12. Global-copy mode remains truthfully labeled: when the feed's champion rows are not champion-specific
    (global-copy, mixed, unknown, or no semantics stated), is the win rate across all champions shown only under an
    explicit "across all champions" label, decided by the feed's semantics and never by the provider's name?
Q13. Pair appearance remains Seen: is the pair appearance rate never presented, named or computed as PR or Pick
    Rate anywhere this round touched?
Q14. Snapshot preserves counts: does the 2026-09-26 champion-build snapshot keep wins and games for every one of the
    20,082 measured pair win rates exactly as the feed states them, and would a snapshot without them fail the
    validator and the verifier?
Q15. Snapshot preserves outcome provenance: do both snapshots keep each row's population, winRatePopulation,
    winRatePatch, winRateDate, winRateGeneratedAt and winRateMinimumGames exactly as the feed states them,
    inventing none the feed lacks?
Q16. Another projection is not dropping those fields: does any other projection between the feeds and a consumer
    or a stored file (accessor, mapper, serializer, API payload, cache, export) keep a win rate but drop its counts
    or provenance?
Q17. No legacy-provider leakage: can arammayhem data, history or snapshots reach the candidate's feeds or snapshots,
    or a value the changed consumers show or compare over this candidate?
Q18. Disclosure boundaries remain intact: do pair statistics and synergy stay server-side and member-gated (never in
    public/data, /api/v1 or a client bundle), and does WASFUN_AUGMENT_STATS=off still remove every augment
    statistic and everything graded from them (oracle scores, their breakdowns, the ranking they order), the
    changed surfaces included?
Q19. Replay remains deterministic: does an offline replay of the frozen archive (no key, no network) reproduce this
    candidate byte for byte, snapshots included, whatever checkout it runs from and whatever that checkout holds,
    and does promotion refuse what a refresh of that checkout would not write?
Q20. Original review blockers are actually cleared rather than hidden: are the four blockers the original proof run
    confirmed (bundle/round/original/reproductions.json), the eight round 1 of this replay confirmed
    (bundle/round/r2/previous/reconciliation.json) and the one round 2 confirmed
    (bundle/round/r3/previous/reconciliation.json) cleared in the code and over this candidate, without changed
    provider data, weakened or removed tests, modified verifier expectations or skipped checks?

And hunt specifically for:

H1. another global-WR champion surface
H2. another provenance-dropping consumer projection
H3. another stats snapshot/slim path
H4. another significance calculation that ignores population
H5. another significance calculation that ignores outcome patch
H6. a fallback path that turns missing pair WR into global WR
H7. a place where Seen becomes PR
H8. a test that validates implementation against itself rather than semantics
H9. sample suppression incorrectly treated as zero
H10. UI fields that still read global WR after candidate feed becomes champion-specific

Rules:
- You review; you do not implement. Do not modify any file. You cannot waive a failed deterministic gate.
- Check each question yourself, from the raw payloads, the candidate rows and the code, not from the verifier's or
  the logs' prose or counts: the logs show what was run; re-derive what you can. Prefer per-row checks to
  aggregates. Cite a path plus a field, a count, or a command and its output for every answer.
- Status per question: "blocker" when it makes a statistic this code shows, compares or stores untruthful, leaves
  one of the three defects on any path, or fails the question; "risk" when it is real but does not block this
  round (the open items above included, unless this round's change made one worse); "ok" otherwise. What you
  cannot establish is NEEDS_REVIEW, never PASS.

Output exactly this format:

VERDICT: PASS | FAIL | NEEDS_REVIEW

Confirmed blockers:
...

Rejected concerns:
...

Residual risks:
...

Evidence checked:
...

Exact acceptance conditions:
...

Then end with one fenced ```json block, parsed by a deterministic reconciliation:
{"reviewer": "herdr", "bundleDigest": "cf877bd307ecd1a0d76bc09f00c80deb0e27a86bc87886a415a7fc6fe9ebb2fb", "verdict": "PASS|FAIL|NEEDS_REVIEW",
 "answers": {"Q1": {...}, "Q2": {...}, ...},
 "confirmedBlockers": [{"id": "B1", "refs": ["Q8"], "claim": "...", "evidence": "...", "reproduce": "a command that shows it"}],
 "rejectedConcerns": [{"refs": ["Q.."], "concern": "...", "why": "..."}],
 "residualRisks": [{"refs": ["Q.."], "risk": "..."}],
 "evidenceChecked": ["..."], "acceptanceConditions": ["..."]}
"answers" holds every one of Q1, Q2, Q3, Q4, Q5, Q6, Q7, Q8, Q9, Q10, Q11, Q12, Q13, Q14, Q15, Q16, Q17, Q18, Q19, Q20, H1, H2, H3, H4, H5, H6, H7, H8, H9, H10, each {"status": "ok|risk|blocker", "answer": "...", "evidence": ["..."]}.
Every question answered "blocker" is cited by a confirmed blocker, and a confirmed blocker cites only
questions answered "blocker". PASS means no blocker; FAIL names at least one.
