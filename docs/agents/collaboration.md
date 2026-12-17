# Collaboration, scope and review

**Status** — CURRENT STANDING CONTRACT. [AGENTS.md](../../AGENTS.md) keeps the short form.

## Working Rules (from AGENTS.md)

1. **Think before coding.** State the assumptions that matter. When a request
   has competing readings, name them instead of silently picking one. Ask only
   when the ambiguity changes the implementation.
2. **Simplicity first.** Write the minimum code that solves the task: no
   speculative features, single-use abstractions or unrequested settings.
3. **Surgical changes.** Touch only what the task needs and match the existing
   style. Mention unrelated dead code instead of deleting it; remove only
   orphans your own change created.
4. **Goal-driven.** Define the success criterion and verify it. Reproduce a bug
   before fixing it. For scoring changes, write the red test first and change
   web and overlay together (the cross-parity suite enforces this).
5. **Earn the work.** Check the task against `AGENTS.md` "Priorities" first.
   Paused work needs the owner's go-ahead.

## Verification Floor

Run the narrowest check that proves the change, then, before handoff, the
`AGENTS.md` "Verification" commands (overlay build for overlay changes; Rust
release build plus binary timestamp for Rust). Report every skipped or blocked
gate.

## Repository Safety

- Run `git status --short --branch` before editing. Keep unrelated changes, and
  point out suspicious ones that were already there.
- Never hand-edit `public/data/` (generated; curated fields are pipeline-owned).
- New user-facing copy goes into every `messages/<locale>.json` in one commit.
- New configuration uses `WASFUN_*`, never new `MAYHEM_*` names (the existing
  ones are legacy names listed in the brand guard).
- Tag before risky overlay work; the overlay's working state is sacred.
- Data workflows commit to `main` (Update Data, PBE preview): rebase before
  pushing, and resolve data-file conflicts by regenerating, never by
  hand-merging JSON.
- Check [document status](../README.md) before acting. Some files under
  `docs/plans/` record standing owner decisions. Verify implementation and
  handoff claims against code and git. Correct stale guidance in the same
  change, keeping dated evidence and review records intact.

## Shipping Separation

A blocked requirement blocks only the code that needs it: ship the ready slice
in one PR and track the blocked part separately. Never fabricate, substitute,
infer or relabel unavailable data to make blocked work look complete. (PR #79
bundled the canonical Champion Overview with per-champion win rates the
provider could not supply; it closed unmerged, and the Overview only shipped
later in #90.)

## Scope and Escalation

- No agent owns any part of the repo; nothing is exempt from review.
- If a task grows beyond its brief, stop and re-scope before continuing.
- After crossing a subsystem boundary, re-review the slice end to end
  (generation → payload → UI → tests).
- Ask the owner (a short question, options and a default) before changing the
  public/member ladder, adding or removing languages, changing entitlement or
  trial semantics, adding public data surfaces, compliance-sensitive overlay
  behavior, or starting paused work. Don't silently pick long-term strategy.

## Multi-Agent Work and Codex Handoffs

The orchestrator decomposes; each subagent gets exact paths, constraints and
the expected output. Avoid parallel edits to the same files outside separate
worktrees, and avoid nested agents. Advisory output is input, not truth: the
orchestrator decides and records what it accepted.

Route by fit: crisp multi-file mechanical work to Codex; ambiguous product or
architecture calls to the orchestrator and the owner; risky or cross-cutting
changes to an independent read-only review before merge. Hand Codex one task
with one owner and one validation target, covering:

1. Owner decision or contract (or "none") and the verified base commit
2. Goal, files in scope, and what ships now versus what is blocked
3. Requested change and the data/disclosure/compliance boundaries
4. Verification commands and the observable done criterion
5. Open risks

While a handoff is in flight only the assigned agent edits its files. Sync
through diffs, not memory, and note unrelated issues separately.

## Review Gates

1. **Spec:** exactly the requested behavior, nothing missing, no scope creep.
2. **Quality:** simple, consistent, tested; i18n, data freshness and
   web/overlay parity handled.
3. **Integration:** tests, lint and build green; scoring-twin boundary respected.

The author of a substantial change is not its only verifier. Don't pass a failed
gate without fixing it or documenting the deferral.

## Working Rules (from CLAUDE.md)

- Inspect current data and behavior before choosing a fix; the repo is the
  source of truth, so don't restate what it can tell you.
- Smallest change that meets an observable success criterion; red test first.
- PRs open as drafts (the owner presses Ready). Stage explicit paths, never
  `git add -A`.
- Leave a test, fresh state or a one-line handoff behind, not a new doc. A new
  doc under `docs/handoffs|plans|design|operations|pipeline` needs a row in
  `docs/README.md` (`docs-lifecycle.test.ts`).
- Agent rules (ladder, localization, pipeline, review gates, Codex handoffs):
  `AGENTS.md`.
- Do it now (owner rule 2026-11-18): a step that is needed and that nothing
  blocks gets done in the same session, not listed as a follow-up or left for
  a later run. Only an owner decision, an outside limit (quota, a running
  job) or a step that needs approval (production change outside the normal
  pipeline, deletion, secrets, money) may wait; say which one it is.

### Claims about correctness (owner rule 2026-11-17)

1. Every percentage, count or "done" says what was counted and how it was
   checked. Output coverage (a number came out) is not correctness.
2. Label each computed game number as one of: measured in game, two
   independent implementations agree, matched an official source (Riot's notes,
   or a value or whole formula Riot's live game files state for that patch),
   unverified (ours only). A game-file value is Riot's own number, not ours
   (owner 2026-12-17). What the files do not state stays unverified or a named
   gap: how values stack or combine, what triggers or crits, what counts as a
   damage type, our names for unnamed `{hash}` fields or stat codes, wiki mode
   overrides, PBE values before they ship, and whether the game uses the file
   value. Only "measured in
   game" is "verified".
3. Tests written on the same assumptions as the code are not verification.
4. When a piece is unknown, report a gap; never fill a default.
5. Every number the site or overlay shows traces to its source. When one error
   is found, sweep its whole class before calling it fixed.
6. Controlled Mayhem testing does not exist (owner 2026-12-17): no custom
   Mayhem lobby, no Howling Abyss practice tool, dummies or bots, no way to
   force a champion or augment, and no client or game automation (only
   replay download and recording are allowed). Answer from existing game
   files, telemetry and replays first; when none can settle a claim, keep it
   an open gap naming the reading that would. Never assign the owner to hit a
   specific roll. The Rift Practice Tool covers only pure champion or item
   mechanics with no augment and no Mayhem-only item.

## Pointers

- `AGENTS.md` — agent rules · `docs/README.md` — doc index and statuses
- `docs/pipeline/lane-contract.md` — data lanes, providers, feeds
- `docs/operations/` — hosting, CI runner, patch-day checklist (zh-TW), signing, Store
- `docs/handoffs/overlay-current-state.md` — overlay auth, collector, item sets, compliance; verify against code
- `GAME_MECHANICS.md` — selection mechanics; patch-specific sections are dated
- `docs/research/mayhem-knowledge-base.zh-TW.md` — sourced game facts and the open verification list
- `.claude/skills/` — slice-contract, test-league-augment-overlay, creator-distill, shorts-cut, verify-wasfun, code-mode (MCP tools from sandboxed code, `mcp/`), project-lead (the Mini's headless lead run, `deploy/mac-mini/setup-project-lead.sh`), plus pstack's skills
- `.claude/skills/shorts-cut/taste.md` — Jason's current Shorts editing taste (his words, dated); overrides older rules in `docs/shorts/`
