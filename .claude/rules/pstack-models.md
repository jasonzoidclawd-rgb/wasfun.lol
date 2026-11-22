# pstack model configuration for wasfun.lol. One line per role; a missing line falls back to the skill default, mapped by .claude/docs/harness/claude-code.md.
# Values are `<model> <effort>` (model: opus, sonnet, haiku, fable). `inherit-parent` runs the role on the session model.
# Chosen 2026-11-22 for a token-conscious owner: Sonnet does checking and bulk work, Opus writes code, Fable only when the owner names it.
# A user-level ~/.claude/rules/pstack-models.md written by /setup-pstack is also loaded; delete one so they don't disagree.
# defaults: 3
# budget: medium (high)
feature, refactoring: opus high
bug-fix: opus high
perf-issue: opus high
hillclimb: opus high
judgment and prose: sonnet high
swarm workers: sonnet high
arena runners: opus high, sonnet high
interrogate reviewers: opus high, sonnet high
