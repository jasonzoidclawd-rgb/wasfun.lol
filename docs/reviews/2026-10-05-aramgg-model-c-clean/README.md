# Clean Model C integration: review record

Branch `integrate/aramgg-model-c`, cut from `main` at `7d14de3`. It brings Model C, the ARAMGG champion augment board
compiler, and its verifier to `main` as a clean port. The contaminated `feature/aramgg-data-ready` branch is deliberately
not merged, rebased, squashed or cherry-picked wholesale. This directory is the review record.

## What the branch changes

| Commit | Change |
|---|---|
| `d551f35` | `test(aramgg)`: the lane's seven-day refusal is tested at the wall clock (8 days old: refused; 1 hour old: accepted), so the suite does not expire with a fixture. |
| `394df9e` | `fix(aramgg)`: `scripts/patch_version.py` parses patches with the TypeScript twin's grammar, pinned for both by `scripts/fixtures/patch_grammar.json`. |
| `5214d35` | `feat(aramgg)`: `scripts/aramgg_present.py`, the Model C compiler, with its tests and synthetic fixtures. |
| `c98b019` | `test(aramgg)`: `scripts/verify_aramgg_present.py`, the deterministic verifier of the compiled artifacts against the frozen source. |
| `ce6d448` | `fix(aramgg)`: the compiler orders each column by `sourceTier` first, whatever the ranks, then by `sourceRank`; the verifier's check 31 compiles the candidate with ranks that contradict the tiers and requires every board to keep its tiers in order. |

The clean branch changes no production ARAMGG acquisition, promotion, UI, or lane-enablement behavior. Its
intentional production semantic change outside the offline Model C tooling is stricter Python patch parsing to match
the existing TypeScript grammar. It adds no workflow, no paid or full-ingest path, no identity diagnostic, no UI and no
generated data. The paid acquisition lane stays off.

It carries none of these:

- the old branch's #77 history;
- the 2026-10-01 paid proof packet or the 2026-10-02 frozen replay packet;
- raw provider payloads, member evidence artifacts or generated data snapshots;
- the manual full-ingest workflow or the identity-diagnostic workflow;
- the legacy champion UI.

## Model C, in counts

On the frozen candidate (paid run 36798238905, release 16.19.2), with `main`'s catalog and roster:

- **Rows.** 21,644 source rows: 20,161 on boards (14,212 measured + 5,949 censored) and 1,483 excluded (unresolved
  1,193, not live 277, catalog conflict 13).
- **Coverage.** 173 of 173 champions and 519 of 519 columns graded.
- **Recovered listings.** Model A omitted 5,949 listed rows; Model C restores them: not-published 1,499, off-patch
  4,387, invalid patch 63.
- **Missing WR.** It never means "augment absent".

`MODEL.md` states the model, `CENSORING.md` the accounting and `KNOWN-CASES.md` the five named augments. The last two
are generated from `analysis/analysis.json`; every count is of rows, never a row's outcome.

## The documents

| Path | What it is |
|---|---|
| `MODEL.md`, `CENSORING.md`, `KNOWN-CASES.md` | The model, what a measured-only board removes, the known cases. |
| `candidate-pin.json` | The frozen candidate's hashes and row counts. The candidate itself is paid data and is never committed. |
| `analysis/` | The script that counts the boards and the one that renders the two generated documents. |
| `determinism/` | The compile matrix: Python 3.11 and 3.9, hash seeds, input order and output directory, all byte-identical. |
| `gates/` | The repository gates on the exact committed head (`run-gates.sh`), their record `gates.json` and `logs/`, the clock-shift, patch-parity and lane fail-closed gates, and the evidence scan with its self-tests. |
| `negative-controls/` | `negctl.py`, which tampers with the artifacts one control at a time and requires the verifier to catch each, and `summary.json`. |
| `review/` | The independent review's tools: bundle builder, prompt, output schema, reviewer runner, seals, blindness auditor, reconciliation. |
| `review/FORENSICS.md` | Why the second review ended `NOT_READY`, and the auditor this round froze before reviewer A started. |

## How the review runs

1. **Gates and checks.** On the exact committed head:
   - the repository gates;
   - the evidence scan (no paid-derived value, no secret) and its self-tests;
   - the negative controls (all caught);
   - the determinism matrix;
   - the deterministic verifier (31 of 31 checks).
2. **Frozen bundle.** `review/build_bundle.py` freezes the reviewer bundle off the repository: `git archive` of the head
   plus the paid-derived inputs, which are never published. Its digest is the sha256 of its `MANIFEST.sha256`.
3. **Reviewer A.** `review/run-review.sh REVIEW_DIR A` runs reviewer A, GPT-6 Astra (`gpt-6-astra`) at reasoning
   effort medium, through `codex exec`. It records the model at three levels: requested (codex's telemetry), sent (each
   request on the wire) and served (the server's own response objects). Any reroute or fallback fails the proof.
4. **Seal A.** `review/seal.py` seals A unread: mode 000, listing refused, and no file outside A's directory naming A's
   thread.
5. **Reviewer B.** `review/run-review.sh REVIEW_DIR B` runs reviewer B the same way, on the same bundle and prompt.
6. **Blindness.** `review/seal_check.py` proves every seal held for B's whole run. The frozen `review/blindness.py`
   proves that B read nothing outside its own copy. There is no manual waiver.
7. **Unseal and reconcile.** `review/unseal.py` unseals A only after a clean blindness audit. `review/reconcile.py` then
   passes only when:
   - both reviewers pass, with 0 blockers and 0 contradictions;
   - FORENSICS.md documents the auditor that ran (`review/forensics_check.py`);
   - that auditor reproduces B's blindness audit.

The reviewers' full answers and the bundle stay outside the repository, in `~/wasfun-preservation/`, because they cite
paid-derived values.
