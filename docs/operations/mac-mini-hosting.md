# Self-hosting on the Mac mini (Vercel account blocked)

> Status: **CURRENT OPERATIONAL HANDOFF** (2026-11-07). Verify against
> `deploy/mac-mini/` before acting. Same shape as the Oracle plan
> (`docs/operations/oracle-cloud.md`); read that for the Cloudflare cache
> rule, Bot Fight Mode and the app changes, which apply unchanged.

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

The deploy contract is `deploy/oracle/deploy.sh`'s, ported: build only when
a web path changed, build beside the live release, smoke-test 9 pages on
3301, switch `/opt/wasfun/current`, restart, switch back by itself if the new
release does not answer, purge Cloudflare, never retry a failed commit.
`/.well-known/wasfun-release.txt` has a third line `mac-mini`.

Logs: `/opt/wasfun/log/deploy.log`, `/opt/wasfun/log/web.log` (rotated by
newsyslog), `/opt/wasfun/state/last-result`, `/opt/wasfun/state/build.log`.

Force a rebuild of the same commit (after editing `/etc/wasfun/web.env`):

```bash
sudo touch /opt/wasfun/state/force && sudo launchctl kickstart system/lol.wasfun.deploy
```

Rollback one release: `sudo -u _wasfun bash /opt/wasfun/bin/rollback.sh`
(holds deploys until `/opt/wasfun/state/hold` is deleted or a forced deploy
succeeds). Remove everything: `sudo bash deploy/mac-mini/setup-mac.sh --uninstall`
and `sudo cloudflared service uninstall`.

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
   cd ~/Desktop/wasfun.lol && git switch main && git pull --ff-only && sudo bash deploy/mac-mini/setup-mac.sh
   ```

   第一次會印出一把 **deploy key**。GitHub → wasfun.lol → Settings → Deploy keys →
   Add deploy key → 標題 `mac-mini`，**不要**勾 Allow write access → 貼上 → 再跑一次同一行。

2. **環境變數**（第一次會開瀏覽器登入 Vercel）：

   ```bash
   cd ~/Desktop/wasfun.lol && npx --yes vercel@latest link --yes --project mayhem-oracle && npx --yes vercel@latest env pull --yes --environment=production /tmp/wasfun.env && sudo bash deploy/mac-mini/setup-mac.sh --import-env /tmp/wasfun.env
   ```

   列出的「EMPTY」是 Vercel 不給下載的敏感變數：到 Vercel → Settings → Environment Variables
   複製值，`sudo nano /etc/wasfun/web.env` 填上。匯入後第一次建置會自動開始。

3. **網域搬到 Cloudflare**：照 `docs/operations/oracle-cloud-setup.zh-TW.md` 第 5 節
   （先關 Porkbun 的 DNSSEC，再換 nameserver）。指向 Vercel 的兩筆紀錄可以直接刪。

4. **Tunnel**：Zero Trust → 網路 → 通道 → 建立通道 → Cloudflared → 名稱 `wasfun-mac`
   → 環境選 **macOS** → 只複製 `sudo cloudflared service install eyJ...` 那一行貼到 Mac mini。
   公用主機名稱新增兩筆：網域 `wasfun.lol`（子網域留空）、`www.wasfun.lol`，服務都是
   HTTP `localhost:3300`。

5. **快取規則、清快取 Token、Bot Fight Mode 關閉**：照 Oracle 指南第 6 節 6–8 步，
   Token 填在 Mac mini 的 `sudo nano /etc/wasfun/deploy.env`。

6. 打開 <https://wasfun.lol/.well-known/wasfun-release.txt>，第三行是 `mac-mini` 就是切好了。
