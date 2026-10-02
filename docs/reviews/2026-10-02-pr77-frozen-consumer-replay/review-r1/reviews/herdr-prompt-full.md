Read the review brief at /private/tmp/claude-501/-Users-jason/86561ef0-14b5-4770-889d-0c3cddc3e3e0/scratchpad/review/r1/prompt-2.md and carry it out exactly as written. Write your complete review, in exactly the output format the brief specifies and ending with its json block, to the file /private/tmp/claude-501/-Users-jason/86561ef0-14b5-4770-889d-0c3cddc3e3e0/scratchpad/review/r1/reviews/herdr/review-2.md, then print the same review as your final message.

You are Herdr, the independent verifier of a wasfun.lol fix round: the consumer fixes for the frozen ARAMGG 16.19.2 candidate of paid run 36798238905, replayed offline. Your role is independent verification, not implementation. Form your own verdict from the evidence alone.

The frozen evidence bundle (freeze digest 152323ed82a3a42f4e0bb700c5ea4d187c0fffb086d0ca0c719b684bd65a0c04) is read-only at /private/tmp/claude-501/-Users-jason/86561ef0-14b5-4770-889d-0c3cddc3e3e0/scratchpad/review/r1/proof:
- candidate/: this round's candidate: augment-stats-feed.json, champion-build-feed.json and their snapshots
  stats-snapshots/2026-09-26/*.json.gz, written by `scripts/fetch_aramgg_stats.py --replay` from archive/ with this
  round's code, without the provider key and with the network denied
- archive/: every raw ARAMGG payload of paid run 36798238905 (release 16.19.2) and its run record run.json
- bundle/: the deterministic verifier's output over candidate/: verdict.json, evidence.json (structured evidence
  per check), manifest-173.json and manifest-173.csv (one row per production champion), examples.json
  (cross-champion recomputations), archive-manifest.json (sha256 of every raw payload); bundle/run/run-meta.json:
  the paid run's record; bundle/frozen/: the four candidate files the paid run itself produced and that run's
  freeze manifest (freeze-round1.json); bundle/round/: this round's evidence, INDEX.md naming the command behind
  each file: identity/ (commit, main and PR #77 SHAs, release, archive and candidate digests, counts), diff/ (the
  change), baseline/ (the replay and verifier before the change), red/ and green/ (the new tests before and after
  it), fixed/ (the replays and verifier runs after it), original/ (the original proof run's confirmed blockers and
  their reproductions), repro/ (the same blockers reproduced after the change), site/ (the full gates on the branch
  and over this candidate, kill-switch crawls, rendered pages)
- freeze.json: the sha256 of every file of bundle/, candidate/ and archive/; its digest is 152323ed82a3a42f4e0bb700c5ea4d187c0fffb086d0ca0c719b684bd65a0c04.
  SHA256SUMS: the sha256 of every file of the bundle

The repository at commit a6f8abcdebd9addf1eeb4b7a4e6bc01b0ac4eb90 (this round's change) is unpacked read-only at /private/tmp/claude-501/-Users-jason/86561ef0-14b5-4770-889d-0c3cddc3e3e0/scratchpad/review/r1/repo; the earlier
review packet is left out (its confirmed blockers are in bundle/round/original/). The change is
bundle/round/diff/fix.diff. Relevant code: synergy (src/lib/augments/broadcast-stats.ts, src/lib/api/synergy.ts,
src/components/augments/SynergyPanel.tsx), the pair accessor and the champion display model
(src/lib/champions/augment-pair-stats.ts), the champion page (src/app/[locale]/champions/[slug]/page.tsx), the
snapshots (scripts/stats_snapshots.py), the feed validator (scripts/validate_stats_feeds.py), the verifier
(scripts/aramgg_verify.py), the lane (scripts/fetch_aramgg_stats.py, scripts/aramgg_feeds.py), and the tests in
src/lib/__tests__/ and scripts/test_*.py. The production data the candidate would replace is
/private/tmp/claude-501/-Users-jason/86561ef0-14b5-4770-889d-0c3cddc3e3e0/scratchpad/review/r1/repo/data/internal. The disclosure rules are in /private/tmp/claude-501/-Users-jason/86561ef0-14b5-4770-889d-0c3cddc3e3e0/scratchpad/review/r1/repo/CLAUDE.md ("Disclosure ladder") and /private/tmp/claude-501/-Users-jason/86561ef0-14b5-4770-889d-0c3cddc3e3e0/scratchpad/review/r1/repo/AGENTS.md.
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
This round approves nothing for production. These stay open, outside the three defects, and are not decided by
this review: grades and history (the provider publishes no history, so the score pack is null over this candidate:
the score-pack surfaces, i.e. the Pick screen, champion plans and Swap check, show no grade and no augment number,
and `npm test` over it fails the 15 tests listed in bundle/round/site/candidate/npm-test.log, the same 15 as the
original proof run's candidate suite), the site's source copy, which still names the previous provider and
describes its all-champion copies (common.dataSource, home.lead, augList.lead, pick.legendSource,
planMeter.footnote and others; one of those 15 failures), the labelling of the Tencent CN and WORLD populations, how the champion page
labels a pair win rate measured on an earlier patch or on none stated (4,142 measured rows are 26.18, 486 are 26.17,
72 state no patch: the page prints the champion's own value, whose patch and date the display model keeps, but
prints no patch beside it), whether synergy ships in production, "PR" as the label of the all-champion appearance
rate, moving the champion catalog and header off the previous provider, and rights and product decisions.

Claims you must not take on trust: the replayed feeds are the paid run's byte for byte; every measured pair win
rate keeps its wins, games, outcome population, outcome patch and date from the feed through the consumers and into
the snapshot; no significance claim can compare rates of different populations or patches, or unknown ones; no
champion surface passes the win rate across all champions off as the champion's own; the pair appearance rate
(whose denominator the provider does not define) is never presented as a pick rate (PR).

Independently check:

Q1. 173/173 roster integrity: do all 173 production champions map by Riot id to provider-published rows of
    one ARAMGG release in this candidate, none missing, none duplicated, none mapped by positional or fuzzy fallback?
Q2. Provider measurements unchanged: are this candidate's feeds the paid run's byte for byte (bundle/frozen/), every
    pair and global row equal to its raw payload row (release 16.19.2, 21,644 pair rows, 20,082 measured pair win
    rates each reproduced by its own wins/games), so that only the two snapshot files differ?
Q3. Pair outcome denominators retained: does every measured pair win rate keep its own wins and games from the feed
    through each consumer this round changed (the pair accessor, the champion display model, synergy), and does no
    consumer show or test a pair win rate without them?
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
    unpublished, duplicated or not reproduced by its counts, does the page show it as unavailable, never the win
    rate across all champions or another champion's value?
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
    statistic, the changed surfaces included?
Q19. Replay remains deterministic: does an offline replay of the frozen archive (no key, no network) reproduce this
    candidate byte for byte, snapshots included, whatever checkout it runs from?
Q20. Original review blockers are actually cleared rather than hidden: are the four blockers the original proof run
    confirmed (bundle/round/original/reproductions.json) cleared in the code and over this candidate, without
    changed provider data, weakened or removed tests, modified verifier expectations or skipped checks?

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
{"reviewer": "herdr", "bundleDigest": "152323ed82a3a42f4e0bb700c5ea4d187c0fffb086d0ca0c719b684bd65a0c04", "verdict": "PASS|FAIL|NEEDS_REVIEW",
 "answers": {"Q1": {...}, "Q2": {...}, ...},
 "confirmedBlockers": [{"id": "B1", "refs": ["Q8"], "claim": "...", "evidence": "...", "reproduce": "a command that shows it"}],
 "rejectedConcerns": [{"refs": ["Q.."], "concern": "...", "why": "..."}],
 "residualRisks": [{"refs": ["Q.."], "risk": "..."}],
 "evidenceChecked": ["..."], "acceptanceConditions": ["..."]}
"answers" holds every one of Q1, Q2, Q3, Q4, Q5, Q6, Q7, Q8, Q9, Q10, Q11, Q12, Q13, Q14, Q15, Q16, Q17, Q18, Q19, Q20, H1, H2, H3, H4, H5, H6, H7, H8, H9, H10, each {"status": "ok|risk|blocker", "answer": "...", "evidence": ["..."]}.
Every question answered "blocker" is cited by a confirmed blocker, and a confirmed blocker cites only
questions answered "blocker". PASS means no blocker; FAIL names at least one.
