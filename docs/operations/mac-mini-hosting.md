# Self-hosting on the Mac mini (Vercel account blocked)

> Status: **CURRENT OPERATIONAL HANDOFF** (2026-11-07). Verify against
> `deploy/mac-mini/` before acting. Same shape as the Oracle plan
> (`docs/operations/oracle-cloud.md`); read that for the Cloudflare cache
> rule, Bot Fight Mode and the app changes, which apply unchanged.
>
> Live since 2026-11-08 16:54Z (first deploy in `/opt/wasfun/log/deploy.log`); DNS, tunnel,
> secrets and the Cloudflare cache rule are done (2026-11-11), so the owner steps at the
> end are a record for a rebuild, not a to-do. Is the live site current? Line 1 of
> <https://wasfun.lol/.well-known/wasfun-release.txt> is the deployed commit (it should
> equal `main` once a build finishes), line 3 the host.

## Why

Vercel blocked the whole account on 2026-11-07 (between 16:47Z and 18:05Z;
the site and the overlay APIs answer 402). The one-time unblock was spent on
2026-11-02 and the owner will not pay for Pro. The Oracle VM was never
created (Always Free ARM "Out of capacity", 2026-11-05). The Mac mini is on
all day already (CI runners, LoL client), so it can serve the site for $0
until Oracle has capacity. Cost: the site is down whenever the Mini is off,
asleep or offline.

## Shape

```
visitor ──HTTPS──> Cloudflare (free: DNS, CDN cache, TLS)
                      │  Cloudflare Tunnel (outbound from the Mini; no open port, home IP hidden)
                      ▼
Mac mini (macOS, Apple silicon)
  cloudflared ──> 127.0.0.1:3300  lol.wasfun.web     (launchd daemon, user _wasfun, next start)
                                  lol.wasfun.deploy  (launchd daemon, every 5 min: pull main, build, switch)
```

| Choice | Picked | Why |
| --- | --- | --- |
| Service manager | launchd **LaunchDaemons** | Run from boot without a login, restart on exit. |
| User | hidden `_wasfun` (id 400-499) | The internet-facing server cannot read the owner's home folder, keys or browser data. |
| Port | 3300 live, 3301 smoke | 3000 is the usual `npm run dev` port on this Mac. |
| Build priority | `taskpolicy -b` (background QoS) | Builds stay on the efficiency cores and yield disk and CPU, so a game on the Mini does not stutter. `WASFUN_BUILD_PRIORITY=normal` in `/etc/wasfun/deploy.env` builds faster. |
| Releases kept | 2 | Disk on the Mini is shared with replays and CI. |
| Power | `pmset -a sleep 0 disksleep 0 autorestart 1 womp 1` | Never sleep; start again after a power cut. The display may still sleep. |

Production secrets: 16 of Vercel's production variables are type
"Sensitive" (checked 2026-11-07). `vercel env pull` writes `"[SENSITIVE]"` for them
(not empty; seen on the first Mini run) and the dashboard cannot reveal them. Only six are read by the app; `setup-mac.sh`
prompts for those (`NEEDED`, with where each comes from), copies the public
Supabase twins from the integration's unmarked `SUPABASE_URL` /
`SUPABASE_ANON_KEY`, and drops every placeholder or empty value: `[SENSITIVE]`
would be baked into `NEXT_PUBLIC_*` at build time, and `process.env.X ?? default`
treats `""` as set (`src/lib/site.ts`; a dropped `NEXT_PUBLIC_SITE_URL` falls back
to `https://wasfun.lol`).

The deploy contract is `deploy/oracle/deploy.sh`'s, ported: build only when
a web path changed, build beside the live release, smoke-test 9 pages on
3301, switch `/opt/wasfun/current`, restart, switch back by itself if the new
release does not answer, purge Cloudflare, never retry a failed commit.
`/.well-known/wasfun-release.txt` has a third line `mac-mini`.

Logs: `/opt/wasfun/log/deploy.log`, `/opt/wasfun/log/web.log` (rotated by
newsyslog), `/opt/wasfun/state/last-result`, `/opt/wasfun/state/build.log`.

Did Google read the sitemap? Every fetch of `/robots.txt`, `/sitemap.xml` and
`/sitemaps/*.xml` leaves a `crawl-file {json}` line in `web.log` (time, file,
address, user agent; `src/proxy.ts`). Summarise them, with each Googlebot or
Bingbot claim checked by reverse and forward DNS:

```bash
python3 /Users/jason/Desktop/wasfun.lol/scripts/crawl_file_log.py /opt/wasfun/log/web.log
```

Search Console's "Couldn't fetch" does not say whether Google tried: a
verified Googlebot line here does, and no line means it never asked.

Force a rebuild of the same commit (after editing `/etc/wasfun/web.env`):

```bash
sudo touch /opt/wasfun/state/force && sudo launchctl kickstart system/lol.wasfun.deploy
```

Rollback one release: `sudo -u _wasfun bash /opt/wasfun/bin/rollback.sh`
(holds deploys until `/opt/wasfun/state/hold` is deleted or a forced deploy
succeeds). Remove everything: `sudo bash deploy/mac-mini/setup-mac.sh --uninstall`
and `sudo cloudflared service uninstall`.

SSD wear. Measured 2026-11-15: about 592 GB a day written (7.59 TB in 12.8
days, SMART 4% used, so roughly 15% a year), about half of it unattributed.
The builds the Mini runs are the lever it controls:

- `deploy/mac-mini/build-lock.sh` gives every large build one slot on the Mini.
  CI, the deploy loop, data refreshes and overlay Cargo builds wait for each
  other instead of overlapping (overlap meant swap: 138 GB a day). A holder
  that died is taken over. If the lock directory is unusable, the lock cannot
  be created, or the hour-long wait expires, the wrapper exits 75 and never
  runs unlocked. CI/data jobs fail visibly; the deploy loop records a waiting
  result (not a failed commit), deletes its temporary release and retries on
  its next five-minute pass.
- `scripts/install-deps.sh` replaces `npm ci`: the same lockfile restores
  `node_modules` from an APFS clone (`cp -c`, nearly no writes) instead of
  writing 0.57 GB again. Cache: `~/.cache/wasfun/node-modules` for CI,
  `/opt/wasfun/shared/node-modules-cache` for deploys. `WASFUN_NODE_MODULES_CACHE_OFF=1`
  forces a plain install.
- `ci.yml` skips the site build and its two checks when the change touches no
  web path (`scripts/ci-changed-paths.sh`, a superset of `deploy.sh`'s list,
  pinned by `mac-mini-build-slot.test.ts`). The data publishers never skip.
- `deploy/mac-mini/io-sampler.py` (run as root, read-only) writes
  `/Users/Shared/wasfun-io/report.txt`: SSD writes by user and command plus the
  exact system counters (swap-outs, SMART). Run it for a day before and after a
  change to see what moved.

Known limits:

- FileVault on: after a restart nothing runs until someone logs in once.
- macOS updates can restart the Mini; the daemons come back by themselves.
- The CI runners and builds share the Mini; a deploy during a CI job is
  slower, not broken.
- Moving to Oracle later is a tunnel change only: install the same tunnel
  token on the VM, then `sudo cloudflared service uninstall` here.

## Owner steps (zh-TW)

Vercel 已經整站封鎖，所以不用「先灰雲指向 Vercel」那一步，可以直接切。

1. **Mac mini 安裝（貼一次，要輸入 Mac 密碼）**

   ```bash
   git -C ~/Desktop/wasfun.lol fetch origin main && rm -rf /tmp/wasfun-setup && mkdir /tmp/wasfun-setup && git -C ~/Desktop/wasfun.lol archive origin/main deploy/mac-mini | tar -x -C /tmp/wasfun-setup && sudo bash /tmp/wasfun-setup/deploy/mac-mini/setup-mac.sh
   ```

   第一次會印出一把 **deploy key**。GitHub → wasfun.lol → Settings → Deploy keys →
   Add deploy key → 標題 `mac-mini`，**不要**勾 Allow write access → 貼上 → 再跑一次同一行。
   不要在 Desktop 那份 checkout 上 git switch（它有未提交的變更）。

2. **環境變數**（第一次會開瀏覽器登入 Vercel）：

   ```bash
   cd ~/Desktop/wasfun.lol && npx --yes vercel@latest link --yes --project mayhem-oracle && npx --yes vercel@latest env pull --yes --environment=production /tmp/wasfun.env && sudo bash /tmp/wasfun-setup/deploy/mac-mini/setup-mac.sh --import-env /tmp/wasfun.env
   ```

   Vercel 標成「敏感（Sensitive）」的值下載回來是空的，**Vercel 網頁上也看不到**，所以腳本會接著
   一個一個問你（輸入不顯示，按 Enter 可跳過），並寫出每個值在哪裡找：
   `SUPABASE_SERVICE_ROLE_KEY`（Supabase）、`NEXT_PUBLIC_GOOGLE_CLIENT_ID`（Google Cloud）、
   `R2_ACCOUNT_ID` / `R2_BUCKET` / `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY`（Cloudflare R2，
   就是你今天換的那組）。Supabase 網址與公開金鑰會自動從整合帶進來；程式沒用到的空值直接略過。
   之後要補：`sudo bash /tmp/wasfun-setup/deploy/mac-mini/setup-mac.sh --fill-missing`。填完第一次建置會自動開始。

3. **網域搬到 Cloudflare**：照 `docs/operations/oracle-cloud-setup.zh-TW.md` 第 5 節
   （先關 Porkbun 的 DNSSEC，再換 nameserver）。指向 Vercel 的兩筆紀錄可以直接刪。

4. **Tunnel**：Zero Trust → 網路 → 通道 → 建立通道 → Cloudflared → 名稱 `wasfun-mac`
   → 環境選 **macOS** → 只複製 `sudo cloudflared service install eyJ...` 那一行貼到 Mac mini。
   公用主機名稱新增兩筆：網域 `wasfun.lol`（子網域留空）、`www.wasfun.lol`，服務都是
   HTTP `localhost:3300`。

5. **快取規則、清快取 Token、Bot Fight Mode 關閉**：照 Oracle 指南第 6 節 6–8 步，
   Token 填在 Mac mini 的 `sudo nano /etc/wasfun/deploy.env`。
   檢查方式：`curl -sI https://wasfun.lol/zh-TW | grep -i cf-cache-status`，顯示 `HIT` 或 `MISS` 才代表快取規則生效；`DYNAMIC` 代表規則還沒設好，每次瀏覽都打到 Mac mini。另外 `curl -s -o /dev/null -w '%{content_type}\n' https://wasfun.lol/` 必須是 `text/html`；若是 `text/x-component`，代表規則漏了 RSC 標頭排除，立刻停用規則並清除全部快取。

6. 打開 <https://wasfun.lol/.well-known/wasfun-release.txt>，第三行是 `mac-mini` 就是切好了。
