# Reviewer bundle: ARAMGG champion-specific presentation data

Frozen for the independent review. Read `PROMPT.md` for the task; this file maps the bundle.

| Path | What it is |
|---|---|
| `PROMPT.md` | The review task (the same bytes for every reviewer). |
| `review-output.schema.json` | The JSON schema of the reviewer's final answer. |
| `repo/` | `git archive` of the reviewed commit `fd2060e8b75468daa70d0c8b541f65191a436dc7` (branch `feature/aramgg-data-ready`). The base checkpoint is `d3c890ef5eb25fa674d6b710bccb4b9ab8ffc22e`; this branch adds only `repo/scripts/aramgg_present.py` (compiler), `repo/scripts/test_aramgg_present.py` + `repo/scripts/fixtures/aramgg_present/` (its unit tests, synthetic data), and `repo/scripts/verify_aramgg_present.py` (verifier). |
| `candidate/` | The frozen candidate: `champion-build-feed.json` (sha256 `e3c152d3528324f7d44462ae140ec75a4c0f4cda78e6761a29087143539e7a16`) and `augment-stats-feed.json` (the global feed, sha256 `80804590b1eec68b9f52b0bd64a0ce198953086cf5bbdc1b7cb591b3ffa3bc81`). Pinned by `repo/docs/reviews/2026-10-02-pr77-frozen-consumer-replay/r3/fixed/sha256.txt` and `r3/identity/identity.json`. Paid-derived data: review only, never published. |
| `artifacts/` | The compiler's output on that candidate with `repo/public/data/augments.json` and `repo/public/data/champions.json`: `champion-augment-grades.json` (free), `champion-augment-evidence.json` (member), `presentation-report.json`. |
| `current-catalog/` | The catalog and roster production serves now (`origin/main` 545133a), which give byte-identical artifacts (verifier check 29). |
| `reference/src-9831921/` | The reference model's sources at `98319211084f29d787480b4f9ea1e0f477f36082` (`buildChampionAugmentGrades` in `src/lib/champions/augment-grades.ts`, with `src/lib/score/lift.ts`, `close-npmle.ts`, `src/lib/decision/grade.ts`). |
| `reference/harness/` | The two vitest files that dumped the reference: copied into a disposable worktree at 9831921 as `src/lib/__tests__/zz-ref-*.test.ts`, run once each network-denied with `REF_FEED=candidate/champion-build-feed.json REF_CATALOG=repo/public/data/augments.json REF_CHAMPIONS=repo/public/data/champions.json`, then removed. |
| `reference/reference-dump.json` | Every roster champion's reference board, with the catalog as given (`asGiven`) and with the catalog's conflicting augmentIds removed (`conflictsRemoved`). |
| `reference/reference-posteriors.json` | The reference's posterior means (IEEE-754 bits, hex) of every graded column. |
| `verifier/` | The deterministic verifier's run on exactly these files: `verdict.json` (PASS, 29/29 checks), `stdout.txt`, `command.txt`. |
| `gates/` | The repository gates: `run-gates.sh` (the runner), `sandbox-control.py`, `gates.json` (each gate's command, exit code, log sha256), `gates.tsv`, `logs/`. Base = `d3c890e` (worktree), head = `fd2060e`. |
| `negative-controls/` | `negctl.py` and 6 negative controls the verifier must FAIL: inputs tampered in one place, and the verifier run in a checkout of an earlier compiler commit; each `verdict.json` is the verifier's answer. nc1-free-grade-swap (aatrox prismatic: grades of ARAM_Goliath (order 4) and ARAM_HighRoller (order 5) swapped): FAIL on checks [5, 10, 12, 20, 21, 23]. nc2-free-rate-injected (aatrox gold BurstingTeeth: winRate 55.5 added to the free row): FAIL on checks [5, 9, 10, 21, 23, 24]. nc3-member-wins-plus-one (aatrox ARAM_ApexInventor: member wins + 1): FAIL on checks [5, 10, 21, 23]. nc4-candidate-one-byte (champion-build-feed.json: one space byte appended (the same JSON, another sha256)): FAIL on checks [1, 23, 25]. nc5-member-population-slip (aatrox ARAM_ApexInventor: member population set to unknown/unknown): FAIL on checks [5, 10, 13, 16, 21, 23]. nc6-round1-compiler (the verifier at fd2060e run in a checkout of 0793028, the compiler round 1 reviewed (population and identity rules that fail open); the artifacts are the frozen ones, which that compiler also produces): FAIL on checks [1, 10, 13, 14, 15, 16, 17, 21, 23, 26]. |
| `MANIFEST.sha256` | sha256 of every file above. The bundle digest is the sha256 of this file. |
| `scratch/` | Empty and writable: the reviewer's working area. |

Report counts: 173 active champions, 519/519 columns graded,
21644 source rows = 14212 graded + 7432 excluded.

Commands (paths as on the build machine):

```
python3 scripts/aramgg_present.py --feed .frozen-fixed-r3/champion-build-feed.json \
    --augments public/data/augments.json --champions public/data/champions.json --out <dir>
```

```
(cd /Users/jason/Desktop/mayhem-oracle-worktrees/wasfun-aramgg-frozen-fix && env -u ARAMGG_DATA_API_KEY -u WASFUN_ARAMGG_LANE /private/tmp/claude-501/-Users-jason/86561ef0-14b5-4770-889d-0c3cddc3e3e0/scratchpad/venv311/bin/python -B scripts/verify_aramgg_present.py --candidate .frozen-fixed-r3 --artifacts /private/tmp/claude-501/-Users-jason/86561ef0-14b5-4770-889d-0c3cddc3e3e0/scratchpad/dr/r2/run1 --reference /private/tmp/claude-501/-Users-jason/86561ef0-14b5-4770-889d-0c3cddc3e3e0/scratchpad/dr/ref/reference-dump.json --reference-posteriors /private/tmp/claude-501/-Users-jason/86561ef0-14b5-4770-889d-0c3cddc3e3e0/scratchpad/dr/ref/reference-posteriors.json --gates /private/tmp/claude-501/-Users-jason/86561ef0-14b5-4770-889d-0c3cddc3e3e0/scratchpad/dr/r2/gates/gates.json --out /private/tmp/claude-501/-Users-jason/86561ef0-14b5-4770-889d-0c3cddc3e3e0/scratchpad/dr/r2/v/verdict.json --current-augments /private/tmp/claude-501/-Users-jason/86561ef0-14b5-4770-889d-0c3cddc3e3e0/scratchpad/dr/variants/augments-origin_main.json --current-champions /private/tmp/claude-501/-Users-jason/86561ef0-14b5-4770-889d-0c3cddc3e3e0/scratchpad/dr/variants/champions-origin_main.json --second-python /Library/Developer/CommandLineTools/usr/bin/python3)
```
