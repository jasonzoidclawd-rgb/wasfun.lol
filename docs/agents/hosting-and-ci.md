# Hosting, CI and releases

Moved verbatim from the always-on `CLAUDE.md` / `AGENTS.md` on 2026-12-02 so agents read it on demand; `AGENTS.md` keeps the short form. CURRENT STANDING CONTRACT: same authority as before the move.

## Hosting, CI, Releases

- Production runs on the Mac mini behind a Cloudflare Tunnel (`deploy/mac-mini/`,
  runbook `docs/operations/mac-mini-hosting.md`): a launchd loop checks `main`
  every 5 minutes and rebuilds only when a web path changed and a commit is green (the head, else the newest green one on main)
  (`ci.yml` or a data publisher recorded it: `deploy/mac-mini/mark-ci-green.sh`;
  a forced deploy skips the wait). Vercel is not used
  (account blocked 2026-11-07). The Cloudflare cache rule text lives in
  `docs/operations/oracle-cloud.md`; RSC payloads are never cached (Cloudflare
  ignores `Vary`).
- Every workflow runs on self-hosted runners on the same Mini
  (`[self-hosted, macOS, wasfun-ci]`, user `ci`; `docs/operations/mac-ci-runner.md`).
  The Actions budget is spent: never move a job to GitHub-hosted runners. Mini
  off means jobs queue and nothing refreshes or deploys.
- Overlay changes target Windows and macOS together. `overlay-builds.yml` builds
  both on the Mini (Windows cross-compiled with cargo-xwin) and copies PR test
  builds to `/Users/Shared/wasfun-test-builds/pr-<n>/`. Players get merged
  overlay code only from the next Actions → Release Overlay run.
- `main` has no branch protection and every green push ships to production: change it
  only by merging a PR with green CI (`docs/agents/data-and-contracts.md` "Update Pipeline
  Is Product Infrastructure").
