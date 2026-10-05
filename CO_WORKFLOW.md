# Codex + Claude Cowork Workflow

Use this when two agents are working in the same repo.

## Principles

Derived from the Karpathy-style `CLAUDE.md` rules:

- Think before coding: state assumptions, scope, and success criteria first.
- Simplicity first: prefer the minimum change that solves the task.
- Surgical changes: touch only the files needed for the request.
- Goal-driven execution: end every handoff with concrete verification steps.

## Default Split

- This split is a per-task default, not a standing ownership map: no agent
  permanently owns any file or repo area, and no area is exempt from review.
- Use Claude for exploration, problem framing, research, and broad code reading.
- Use Codex for surgical implementation, patching, lint/test/build loops, and final verification.
- While a handoff is in flight, only the assigned agent edits the files in
  scope; the lock ends when the handoff completes.

## Shared Rules

- Sync through diffs, not memory.
- Do not make adjacent “cleanup” changes unless the task requires them.
- If you notice unrelated issues, note them separately instead of folding them into the patch.
- Keep handoffs small: one task, one owner, one validation target.

## Handoff Packet

Every handoff should include:

1. Canonical contract / owner decision
2. Goal
3. Files in scope
4. Current verified base (commit)
5. Ships-now slice
6. Blocked/future slice
7. Assumptions
8. Requested change
9. Product/data/disclosure boundaries
10. Intentional deviations
11. Verification
12. Done criteria
13. Open risks

If Ships-now and Blocked/future are independently actionable, they default to
separate PRs.

## Copy/Paste Template

```md
## Handoff

**Canonical Contract / Owner Decision**
- [doc path or decision date; or "none"]

**Goal**
- [one concrete outcome]

**Files In Scope**
- `path/to/file`

**Current Verified Base**
- [commit sha the packet was verified against]

**Ships-Now Slice**
- [what can ship truthfully today]

**Blocked / Future Slice**
- [what is blocked, and on what]

**Assumptions**
- [assumption]

**Requested Change**
- [specific code/doc/test change]

**Product / Data / Disclosure Boundaries**
- [ladder level, locale, compliance limits]

**Intentional Deviations**
- [deviation from the canonical contract, or "none"]

**Verification**
- `npm test`
- `npx eslint src scripts`

**Done Criteria**
- [observable condition]

**Open Risks**
- [risk or question]
```

## Recommended Loop

1. Explorer agent reads and frames the task.
2. Implementer agent edits only the agreed files.
3. Implementer runs the narrowest useful validation first, then broader validation.
4. Reviewer agent checks the diff against the original goal.
5. If scope expanded, stop and rewrite the handoff before continuing.

## Repo-Specific Notes

- `CLAUDE.md` is the standing repo context and should stay stable.
- `CO_WORKFLOW.md` is the reusable handoff contract between agents.
- Handoff/plan docs (e.g. `docs/handoffs/current-github-context.md`,
  `docs/handoffs/overlay-current-state.md`,
  `docs/plans/riot-api-bigquery-discovery.md`) are context to VERIFY against
  code and git, not authority. Check `docs/README.md` for a doc's lifecycle;
  cite the verified base commit in handoff packets.
- For this repo, validate web changes with `npx eslint src scripts`, `npm test`, and `npm run build`.
- For overlay changes, also validate with `cd overlay && npm run build`.
