# Hosting, CI and releases

**Status** — CURRENT STANDING CONTRACT. See [AGENTS.md](../../AGENTS.md)
for the branch and review rules.

- Production runs on the Mac mini behind a Cloudflare Tunnel (`deploy/mac-mini/`,
  runbook `docs/operations/mac-mini-hosting.md`): a launchd loop checks `main`
  every 5 minutes and rebuilds only when a web path changed and a commit is green (the head, else the newest green one on main)
  (`ci.yml` or a data publisher recorded it: `deploy/mac-mini/mark-ci-green.sh`;
  a forced deploy skips the wait). Vercel is not used
  (account blocked 2026-11-07). The Cloudflare cache rule text lives in
  `docs/operations/oracle-cloud.md`; RSC payloads are never cached (Cloudflare
  ignores `Vary`).
- All jobs use self-hosted macOS runners on the Mini. The standard label is
  `wasfun-ci` (user `ci`). `ci.yml` routes PRs from `claude/lead-*` to
  `wasfun-ci-pr` (user `cipr`) with no fallback. `overlay-builds.yml` skips
  those branches. See the [runner guide](../operations/mac-ci-runner.md).
  Never move a job to a GitHub-hosted runner.
- Overlay changes target Windows and macOS together. `overlay-builds.yml` builds
  both on the Mini (Windows cross-compiled with cargo-xwin) and copies PR test
  builds to `/Users/Shared/wasfun-test-builds/pr-<n>/`. Players get merged
  overlay code only from the next Actions → Release Overlay run.
- `main` has no branch protection. Only the owner merges green PRs. Normal
  CI records a green push after its required jobs. Publishers run their own
  [pre-push checks](data-and-contracts.md#update-pipeline-is-product-infrastructure).
  A docs-only merge can leave the deployed SHA unchanged. Compare the
  [release marker](https://wasfun.lol/.well-known/wasfun-release.txt) with
  `WEB_PATHS` in `deploy/mac-mini/deploy.sh` before diagnosing a missed release.
