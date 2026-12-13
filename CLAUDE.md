# CLAUDE.md

@AGENTS.md

`AGENTS.md` above is the only copy of the always-on rules, shared with
Antigravity/agy and Codex. Only Claude-specific lines live here.

## pstack (owner request 2026-11-22)

Lauren Tan's pstack (MIT) is vendored into `.claude/` at the commit in
`.claude/pstack.lock`; update it only with `bash scripts/vendor_pstack.sh
<commit>`, never by hand. Start rigorous work with `/poteto-mode`; read
`.claude/docs/harness/claude-code.md` once per session for the Cursor→Claude
name map. Here names have no `pstack:` prefix (`/poteto-mode`, subagent
`poteto-agent`), and the model roles are `.claude/rules/pstack-models.md`.
Where pstack and this file differ, this file wins:

- PRs are drafts and agents never merge. A green merge to `main` that
  changes web paths can deploy automatically. Skip the
  Shipping and Autopilot-full playbooks; Autopilot-stack and Babysit are fine.
- Claims use the four labels above, not pstack's measured/inferred/guess.
- Replies to Jason are short zh-TW. Cursor-only steps (Bugbot, Automations,
  `/deslop`, `control-ui`) are skipped with pstack's one-line note.
- Prove web changes with `verify-wasfun`, the overlay with
  `test-league-augment-overlay`. When a rule is broken twice, run `/correct`
  and update `docs/agents/rules-enforcement.md`.
