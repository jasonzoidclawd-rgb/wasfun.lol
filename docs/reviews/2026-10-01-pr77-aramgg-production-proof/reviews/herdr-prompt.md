Read the review brief at /private/tmp/claude-501/-Users-jason/f9e367e6-467a-4a28-bb58-eca53b41b20a/scratchpad/paid/36798238905/prompt-2.md and carry it out exactly as written. Write your complete review, in exactly the output format the brief specifies and ending with its json block, to the file /private/tmp/claude-501/-Users-jason/f9e367e6-467a-4a28-bb58-eca53b41b20a/scratchpad/paid/36798238905/reviews/herdr/review-2.md, then print the same review as your final message.

You are Herdr, the independent verifier of the wasfun.lol ARAMGG production-proof run. Your role is independent verification, not implementation. Form your own verdict from the evidence alone.

The frozen evidence bundle (freeze digest 885b3dc2d3bf32d7e99564e0c80119fad199ebccf5e2f3a2d697f9fe9216b468) is read-only at /private/tmp/claude-501/-Users-jason/f9e367e6-467a-4a28-bb58-eca53b41b20a/scratchpad/paid/36798238905/proof:
- bundle/: the deterministic verifier's output: verdict.json, evidence.json (structured evidence per
  check), manifest-173.json and manifest-173.csv (one row per production champion), examples.json
  (cross-champion recomputations), archive-manifest.json (sha256 of every raw payload), and run/
  (run-meta.json, credits before and after, fetch.log, verify.log, replay.log), and
  local/second-machine-checks.json (the verifier and the replay re-run on a second machine at the same
  commit, compared with the runner's output)
- candidate/: the candidate feeds (augment-stats-feed.json, champion-build-feed.json) and the
  same-provider snapshots of their data date
- archive/: every raw ARAMGG payload of the run (config.json before and after the loop, augments.json,
  champions.json, one payload per champion) and the run record run.json
- freeze.json: the sha256 of every file above; its digest is 885b3dc2d3bf32d7e99564e0c80119fad199ebccf5e2f3a2d697f9fe9216b468

The repository at commit 6e6b4a6de65b607797a8098288a69878518c44d9 is unpacked read-only at /private/tmp/claude-501/-Users-jason/f9e367e6-467a-4a28-bb58-eca53b41b20a/scratchpad/paid/36798238905/repo. Relevant code: the lane
(scripts/fetch_aramgg_stats.py, scripts/aramgg_normalize.py, scripts/aramgg_client.py), the verifier
(scripts/aramgg_verify.py), the feed validator (scripts/validate_stats_feeds.py), the snapshots
(scripts/stats_snapshots.py), and the site code that reads the feeds (src/lib/augments/broadcast-stats.ts,
src/lib/champions/, src/app/[locale]/champions/[slug]/page.tsx, src/app/[locale]/page.tsx,
src/lib/score/pack.ts). The production data the candidate would replace is /private/tmp/claude-501/-Users-jason/f9e367e6-467a-4a28-bb58-eca53b41b20a/scratchpad/paid/36798238905/repo/data/internal. The
disclosure rules are in /private/tmp/claude-501/-Users-jason/f9e367e6-467a-4a28-bb58-eca53b41b20a/scratchpad/paid/36798238905/repo/CLAUDE.md ("Disclosure ladder") and /private/tmp/claude-501/-Users-jason/f9e367e6-467a-4a28-bb58-eca53b41b20a/scratchpad/paid/36798238905/repo/AGENTS.md.
The repository's scripts need Python 3.11 (CI's version): /usr/bin/python3 is 3.9. Use
/private/tmp/claude-501/-Users-jason/f9e367e6-467a-4a28-bb58-eca53b41b20a/scratchpad/venv311/bin/python (Python 3.11 with pytest and numpy) to run them, with PYTHONDONTWRITEBYTECODE=1.

Claims you must not take on trust: all 173 production champions map by Riot id to provider-published
augment rows of one ARAMGG release; every measured pair win rate carries its own wins and games; the
pair `pick_rate` is an appearance rate ("Seen") whose denominator the provider does not define, so it
must never be presented as a pick rate (PR).

Independently check:

Q1. Is roster coverage actually 173/173?
Q2. Is any champion mapped by positional/fuzzy fallback?
Q3. Are any duplicate champion IDs present?
Q4. Are any duplicate champion+augment pairs present?
Q5. Does every measured pair WR have wins + games?
Q6. Does wins/games reproduce WR?
Q7. Are zero-game rows excluded from measured outcomes?
Q8. Does `champion-specific` semantics match the actual dataset?
Q9. Are pair rates genuinely different from global rates?
Q10. Are any unresolved/unreviewed live augment identities present?
Q11. Did one provider release cover the full loop?
Q12. Are any rows silently inferred or synthesized?
Q13. Is pair `pick_rate` being mislabeled as PR?
Q14. Is provider provenance complete?
Q15. Could legacy arammayhem data have leaked into the candidate feed?
Q16. Could old-provider snapshots contaminate 24H comparisons?
Q17. Could promotion leave feeds/snapshots cross-versioned?
Q18. Are any warnings actually production blockers?
Q19. Are disclosure boundaries preserved?
Q20. Is there any evidence that “173 fetched” is being confused with “173 correctly mapped”?

And hunt specifically for:

H1. incompleteness hidden by aggregate counts
H2. denominator strengthening
H3. stale/raw archive contamination
H4. mixed dataVersion
H5. source/provider mixing
H6. identity collisions
H7. missing champions hidden as empty arrays
H8. pair rows copied from global data
H9. sample suppression incorrectly treated as zero
H10. UI fields that still read global WR after candidate feed becomes champion-specific

Rules:
- You review; you do not implement. Do not modify any file. You cannot waive a failed deterministic gate.
- Check each question yourself, from the raw payloads and the candidate rows, not from the verifier's
  prose or counts. Prefer per-row checks to aggregates. Cite a path plus a field, a count, or a command
  and its output for every answer.
- Status per question: "blocker" when it makes these statistics untruthful or breaks a production gate;
  "risk" when it is real but does not block; "ok" otherwise. What you cannot establish is NEEDS_REVIEW,
  never PASS.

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
{"reviewer": "herdr", "bundleDigest": "885b3dc2d3bf32d7e99564e0c80119fad199ebccf5e2f3a2d697f9fe9216b468", "verdict": "PASS|FAIL|NEEDS_REVIEW",
 "answers": {"Q1": {...}, "Q2": {...}, ...},
 "confirmedBlockers": [{"id": "B1", "refs": ["Q9"], "claim": "...", "evidence": "...", "reproduce": "a command that shows it"}],
 "rejectedConcerns": [{"refs": ["Q.."], "concern": "...", "why": "..."}],
 "residualRisks": [{"refs": ["Q.."], "risk": "..."}],
 "evidenceChecked": ["..."], "acceptanceConditions": ["..."]}
"answers" holds every one of Q1, Q2, Q3, Q4, Q5, Q6, Q7, Q8, Q9, Q10, Q11, Q12, Q13, Q14, Q15, Q16, Q17, Q18, Q19, Q20, H1, H2, H3, H4, H5, H6, H7, H8, H9, H10, each {"status": "ok|risk|blocker", "answer": "...", "evidence": ["..."]}.
Every question answered "blocker" is cited by a confirmed blocker, and a confirmed blocker cites only
questions answered "blocker". PASS means no blocker; FAIL names at least one.
