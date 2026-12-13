# Mac mini CI runner

> **CURRENT OPERATIONAL HANDOFF**. Original setup on 2026-10-14.
> Routing and runner names checked against `.github/workflows/` and
> `scripts/setup-mac-runner.sh` on 2026-12-13 UTC. Verify current registrations on the Mini.

The owner moved jobs to the Mac mini on 2026-10-14 after the hosted
Actions budget ran out. Jobs use `[self-hosted, macOS, wasfun-ci]`, except
for CI on `claude/lead-*` pull requests, which uses `wasfun-ci-pr` under
`cipr`. See the separate runner setup below. The Windows overlay builds
run here too: `overlay-builds.yml` and `release-overlay.yml` cross-compile the
Windows installer with cargo-xwin (one-time runner setup, as `ci`:
`scripts/setup-overlay-cross-build.sh`). No workflow uses a GitHub-hosted
machine.

The standard runner executes checked-out code and installed packages, so it runs as a separate standard macOS user, `ci`, that cannot read
the owner's home (the Tauri signing key in `~/.tauri`, Google Drive). Owner
chose "Mac, separate user" over running it under his own account.

When the Mac is off or asleep, jobs queue and nothing refreshes.

## Setup in one paste

On the Mini, in a verified wasfun.lol checkout under the owner's account,
run the following in Terminal. Setup asks for the Mac password and a GitHub
sign-in if `gh` is signed out.

```bash
git fetch origin main && git show origin/main:scripts/setup-mac-runner.sh > /tmp/setup-mac-runner.sh && bash /tmp/setup-mac-runner.sh
```

The setup script restarts the selected service. Check that runner is idle
before repeating setup. The Windows toolchain has its own setup step above.

## A second runner (2026-10-21)

One runner runs one job at a time. `ci.yml` sequences `test-and-lint`,
`python-pipeline-tests` and `paused-pipeline-tests`. The `record-green` job
on pushes to `main` depends on all three. Other workflows and PRs can
compete for the runner. To allow two independent jobs at once on
the same Mac, add runner 2 under the same `ci` user and label:

```bash
RUNNER_NUMBER=2 bash /tmp/setup-mac-runner.sh
```

It installs `/Users/ci/actions-runner-2`, registers `mac-mini-ci-2` and starts
`lol.wasfun.ci-runner-2`; runner 1 is never touched, so it is safe while a job
runs. A `next build` peaks around 3-4 GB of memory and every core, so two at
once can slow a game on the same Mac. Undo: `sudo launchctl bootout
system/lol.wasfun.ci-runner-2` and remove `mac-mini-ci-2` under Settings →
Actions → Runners.

## The runner for the project lead's pull requests (2026-11-27)

The project lead (`deploy/mac-mini/project-lead.sh`) opens pull requests from
`claude/lead-*` branches whose code a model wrote, and CI runs that code. As
`ci` it could leave something in `ci`'s home for a later job that holds the
release or data secrets. So `ci.yml` sends those pull requests to a third
runner, `mac-mini-ci-pr` (label `wasfun-ci-pr`), which runs as the user `cipr`:
its own group (not staff), its own tool cache, no secret any workflow uses.
`overlay-builds.yml` skips lead branches.
`workflow-lead-pr-runner.test.ts` pins this. If this runner is busy or
offline, lead PRs wait in the queue with no fallback to `ci`. Check the
label and status under Settings → Actions → Runners before setup. To install
it from the owner's account, run the following on the Mini.

```bash
RUNNER_POOL=pr bash scripts/setup-mac-runner.sh
```

This covers lead-written code only. Other pull requests still run as `ci`,
and `ci` is in staff.

## Setup by hand (once, about 10 minutes, from the owner's admin account)

1. Keep the Mac awake: System Settings → Energy → turn on "Prevent automatic
   sleeping when the display is off".
2. Create the user: System Settings → Users & Groups → Add User → Standard,
   name `ci`. It never needs to log in.
3. Tools the jobs call: `brew install gh openssl@3` (git ships with Xcode's
   command line tools; the model-signing tests need OpenSSL 3, and macOS ships
   LibreSSL). Homebrew in `/opt/homebrew` is readable by `ci`.
4. Python builds from `actions/setup-python` expect GitHub's tool-cache path,
   and setup-python can only install a missing Python with `sudo`, which `ci`
   cannot use. So pre-install Python 3.11 and 3.12 there as `ci`, from
   [python-build-standalone](https://github.com/astral-sh/python-build-standalone/releases)
   (`cpython-<version>+<tag>-aarch64-apple-darwin-install_only.tar.gz`, checked
   against the release's `SHA256SUMS`):
   ```bash
   sudo mkdir -p /Users/runner/hostedtoolcache && sudo chown -R ci /Users/runner
   # for each version, e.g. 3.11.17:
   sudo -u ci mkdir -p /Users/runner/hostedtoolcache/Python/3.11.17/arm64
   sudo -u ci tar xzf <tarball> -C /Users/runner/hostedtoolcache/Python/3.11.17/arm64 --strip-components 1
   sudo -u ci touch /Users/runner/hostedtoolcache/Python/3.11.17/arm64.complete
   ```
5. GitHub → this repo → Settings → Actions → Runners → New self-hosted runner →
   macOS, ARM64. In Terminal, become `ci` and paste GitHub's download commands,
   then configure with the extra label:
   ```bash
   sudo -iu ci
   export PATH=/opt/homebrew/bin:$PATH
   # paste GitHub's "Download" commands here (mkdir actions-runner … tar xzf …)
   # the token as an environment variable, not --token: other accounts can list command lines
   read -rs ACTIONS_RUNNER_INPUT_TOKEN && export ACTIONS_RUNNER_INPUT_TOKEN   # paste <TOKEN>, Enter
   ./config.sh --url https://github.com/jasonzoidclawd-rgb/wasfun.lol --labels wasfun-ci --unattended
   unset ACTIONS_RUNNER_INPUT_TOKEN
   exit
   ```
6. Start it at boot as a background service owned by `ci` (back in the admin
   account):
   ```bash
   sudo tee /Library/LaunchDaemons/lol.wasfun.ci-runner.plist >/dev/null <<'PLIST'
   <?xml version="1.0" encoding="UTF-8"?>
   <!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
   <plist version="1.0"><dict>
     <key>Label</key><string>lol.wasfun.ci-runner</string>
     <key>UserName</key><string>ci</string>
     <key>WorkingDirectory</key><string>/Users/ci/actions-runner</string>
     <key>ProgramArguments</key><array><string>/Users/ci/actions-runner/run.sh</string></array>
     <key>EnvironmentVariables</key><dict>
       <key>PATH</key><string>/opt/homebrew/opt/openssl@3/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin</string>
       <key>AGENT_TOOLSDIRECTORY</key><string>/Users/runner/hostedtoolcache</string>
       <key>RUNNER_TOOL_CACHE</key><string>/Users/runner/hostedtoolcache</string>
     </dict>
     <key>RunAtLoad</key><true/>
     <key>KeepAlive</key><true/>
     <key>StandardOutPath</key><string>/Users/ci/actions-runner/runner.log</string>
     <key>StandardErrorPath</key><string>/Users/ci/actions-runner/runner.log</string>
   </dict></plist>
   PLIST
   sudo launchctl bootstrap system /Library/LaunchDaemons/lol.wasfun.ci-runner.plist
   ```
7. Check the exact runner name and labels under Settings → Actions →
   Runners. Verify a normal CI job runs there. Update Data can publish
   to `main`, so use the CI run for this check.

## Retire a runner

Confirm the runner is idle and another runner can serve the required
labels before taking it offline. Without one, affected jobs queue.
Keep the standard and project-lead queues separate.

| GitHub runner | launchd service | User |
| --- | --- | --- |
| `mac-mini-ci` | `lol.wasfun.ci-runner` | `ci` |
| `mac-mini-ci-2` | `lol.wasfun.ci-runner-2` | `ci` |
| `mac-mini-ci-pr` | `lol.wasfun.ci-pr-runner` | `cipr` |

For an authorized removal, stop only the matching launchd service and
retire its plist and GitHub registration. Standard runners share a user
and tool cache. Keep those while another runner depends on them. The
[self-hosted runner rule](../agents/hosting-and-ci.md) still applies.
