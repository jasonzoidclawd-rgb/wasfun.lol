# Mac mini CI runner

> Status: **CURRENT OPERATIONAL HANDOFF** (2026-10-14). Verify against `.github/workflows/` before acting.

Owner decision 2026-10-14: the GitHub Actions budget was spent and the
repository is private, so every Linux job (CI, Update Data, PBE preview,
freshness, telemetry, live SEO, diagnostics) runs on Jason's Mac mini as a
self-hosted runner, at no cost. Jobs ask for the labels
`[self-hosted, macOS, wasfun-ci]`. The Windows overlay jobs still need
GitHub's `windows-latest` machines and wait for the monthly free minutes.

The runner executes every pushed branch and every npm/pip package those jobs
install, so it runs as a separate standard macOS user, `ci`, that cannot read
the owner's home (the Tauri signing key in `~/.tauri`, Google Drive). Owner
chose "Mac, separate user" over running it under his own account.

When the Mac is off or asleep, jobs queue and nothing refreshes.

## Setup in one paste

From the owner's own account in Terminal (asks for the Mac password, and for a
GitHub sign-in if `gh` is not signed in):

```bash
cd ~/Desktop/wasfun.lol && git fetch origin claude/ci-mac-runner && git show origin/claude/ci-mac-runner:scripts/setup-mac-runner.sh > /tmp/setup-mac-runner.sh && bash /tmp/setup-mac-runner.sh
```

`scripts/setup-mac-runner.sh` does every step below and is safe to re-run.

## Setup by hand (once, about 10 minutes, from the owner's admin account)

1. Keep the Mac awake: System Settings → Energy → turn on "Prevent automatic
   sleeping when the display is off".
2. Create the user: System Settings → Users & Groups → Add User → Standard,
   name `ci`. It never needs to log in.
3. Tools the jobs call: `brew install gh` (git ships with Xcode's command line
   tools). Homebrew in `/opt/homebrew` is readable by `ci`.
4. Python builds from `actions/setup-python` expect GitHub's tool-cache path:
   ```bash
   sudo mkdir -p /Users/runner/hostedtoolcache && sudo chown -R ci /Users/runner
   ```
5. GitHub → this repo → Settings → Actions → Runners → New self-hosted runner →
   macOS, ARM64. In Terminal, become `ci` and paste GitHub's download commands,
   then configure with the extra label:
   ```bash
   sudo -iu ci
   export PATH=/opt/homebrew/bin:$PATH
   # paste GitHub's "Download" commands here (mkdir actions-runner … tar xzf …)
   ./config.sh --url https://github.com/jasonzoidclawd-rgb/wasfun.lol --token <TOKEN> --labels wasfun-ci --unattended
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
       <key>PATH</key><string>/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin</string>
       <key>AGENT_TOOLSDIRECTORY</key><string>/Users/runner/hostedtoolcache</string>
     </dict>
     <key>RunAtLoad</key><true/>
     <key>KeepAlive</key><true/>
     <key>StandardOutPath</key><string>/Users/ci/actions-runner/runner.log</string>
     <key>StandardErrorPath</key><string>/Users/ci/actions-runner/runner.log</string>
   </dict></plist>
   PLIST
   sudo launchctl bootstrap system /Library/LaunchDaemons/lol.wasfun.ci-runner.plist
   ```
7. Check: the runner shows "Idle" under Settings → Actions → Runners. Then
   Actions → Update Data → Run workflow.

## Undo

`sudo launchctl bootout system/lol.wasfun.ci-runner`, remove the runner under
Settings → Actions → Runners, delete the `ci` user, and point the workflows
back at `ubuntu-latest`.
