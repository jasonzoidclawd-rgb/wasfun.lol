# 全 repo 審計 — 2026-11-10

範圍：deploy / ops、伺服器安全與資料分級、網站正確性與 i18n、Python 資料管線、
overlay、所有 markdown、使用者層級 skills（`~/.claude/skills`）。基準 `origin/main`
4074d095（Mac mini 正在服務的同一個 commit）。六個唯讀審計員各負責一塊，
修補由 Sonnet 在互不重疊的檔案上進行，每一項我都對照程式碼確認過才派出去。

這是一份**有日期的審計紀錄**（`docs/reviews/**`），不是現行規格；採用前請對照
當下的程式碼再驗證。

## 已修（本分支）

程式碼修補（網站、API、管線、overlay）都有對應測試（先紅後綠）；`deploy.sh` 只在暫存目錄演練過，
**從未在 Mac mini 上跑過，merge 後下一輪（≤300 秒）就會生效**；文件 commit 沒有測試。
不碰 `public/data/`、`data/internal/`。

1. **部署（`deploy/mac-mini/deploy.sh`，d5b8b025）**
   - smoke 確認回應的是**新** release（`wasfun-release.txt` 第 2 行 = 新 id），
     而不是舊 server 還佔著 port；`wait_live` 也要求 live id 相符且 `/en` 通過。
   - 失敗切回後 `switched=false`，不會再做第二次錯誤的切換。
   - 成功時寫 `$STATE/previous-release`，prune 一定保留它 — 回滾目標不再被清掉。
   - 從上一版帶過最近 3 天的 `.next/static` chunk，部署當下開著頁面的訪客不會 404 chunk。
   - `WEB_PATHS` 加入 `data/internal`（server 端統計讀它；舊版只靠 repo 內殘留檔案）。
2. **文件（6d5144c3、d424a524）**：CLAUDE.md / AGENTS.md / README / handoffs 中
   過期的託管（Vercel → Mac mini）、provider 順序、語系數量、per-champion WR 語意、
   `/membership` → `/account` 等事實已改正；Oracle 文件標為 FUTURE PLAN。
3. **Overlay（11709901）**：上傳 401 時重新註冊匿名裝置；註冊/上傳走與會員相同的
   API base（dev build 不會打到 production）；隊友戰績查詢失敗快取 60 秒，不再每次重問。
4. **網站（a64fd308）**：45 MB build feed 全站共用一份快取（之前三處各讀一次）；
   Service Worker 的離線 Pick 頁涵蓋所有語系；過期 patch 網址 308 到索引；
   sitemap 移除已不存在的 `/advisor`。
5. **API 安全（c2f79215）**
   - 所有未驗證 JSON body 都有串流位元組上限（自架沒有平台層 body limit）。
   - IPv6 用 /64 當限流 key（之前一個用戶可在自己的 /64 內換位址繞過所有限流）。
   - 邀請碼兌換與裝置綁定碼加嘗試次數上限（防猜碼）。
   - Telemetry 物件 key 不再嵌入 `gameHash`，且 `gameHash` 必須是 64 位 hex
     （之前可用 `../` 寫到 bucket 任意路徑）；R2 寫入失敗回 503 + Retry-After。
   - 裝置/權益查詢在資料庫故障時回 "lookup-failed"，不再被當成無效 token 讓 overlay 清掉憑證。
   - 新 migration `20261110_revoke_anon_trial_rpc_and_release_view.sql`：
     撤銷 anon/authenticated 對試用額度 RPC 的 EXECUTE（Supabase 預設權限讓
     先前的 `revoke from public` 無效）。**需要你手動套用。**
6. **資料管線（3c6cf47a）**
   - Wiki feed 改為 optional lane：Fandom 502（2026-10-21 那次）不再讓整個刷新停下。
   - `patch_lag` 跨年正確：26.24 → 27.1 = 1，不再判成 stale。
   - AramHex 以解析後比較 patch（"27.01" == "27.1"）。
   - `champion_catalog_provider` 與 step 17 gate 遵守 `MAYHEM_DATA_DIR`
     （scratch run 之前會寫進真的 `data/internal`）。
   - `run_stats_v3` 備份失敗即停，restore 不會刪掉沒有備份的 live feed。

**仍未處理（已知）**：scratch run 仍會寫 `ROOT/public/data`（step 19 / 19b 沒傳目錄）；
`run_stats_v3` restore 分支的 `cp` 沒檢查回傳值；`check_data_freshness` 的上游統計
仍看 arammayhem 而非已 promote 的 provider（政策決定，見 C 段）。

## 需要你決定（依影響排序）

### A. 營收與合規（最優先）

1. **Riot 政策：augment 勝率。** Riot 的 LoL 開發者政策把「顯示 Augments 或 Arena
   道具的勝率」列為未核准用途（適用網站、應用與 overlay）。網站公開頁與 overlay
   選擇畫面的徽章（`overlay/src/overlay/Badge.tsx:107`）都在做這件事，而產品尚未
   向 Riot 註冊。是否涵蓋 Mayhem augments 未確認（`docs/research/mayhem-knowledge-base.zh-TW.md` §6）。
   一封投訴就可能讓網站與 overlay 同時下架。建議：註冊前先寫信問 Riot，或先改成只顯示 tier。
   緊急開關 `WASFUN_AUGMENT_STATS=off` 有效，但 overlay 的 tier 不吃這個開關（見 C3）。
2. **Riot 政策：隊友評分。** 選角時對具名隊友顯示 0–100 分與「大哥/上等馬/…/下等馬」
   標籤，預設開啟（`overlay/src-tauri/src/settings.rs:35`、`teammates.rs`）。
   Riot 禁止 MMR/ELO 計算器、只允許顯示自己或匿名彙總。建議預設關閉或移除該表。
3. **隊友對局上傳 = 未同意者的個資。** 上傳隊友對局（每日最多 160 場），`gameHash`
   是未加鹽的 SHA-256(game_id)，game_id 幾近連號可暴力還原 → 可查回 PUUID。
   建議伺服器端以 HMAC(pepper) 取代儲存的 hash，並決定是否保留隊友上傳。
4. **`/api/overlay/data` 是公開的整包下載。** 一次 GET 拿到 222 個 augment 的
   ARAMKit 勝率與 21,281 筆 champion×augment tier（約 780 KB，無驗證）。這正是
   `scripts/aramkit_contract.py` `rights.basis` 承諾不做的「bulk / download」，
   也違反 public/data 不放勝率的分級。ARAMKit 一旦封鎖，網站就失去自動跟 patch 的能力。
   建議：會員 bearer 才給，或公開版去掉 `win_rate`/`tiers`，改走有限流的 `champion-rates`。
5. **付費牆只在瀏覽器端。** 「無限方案」計數存在 localStorage
   （`src/lib/champion-plans/meter.ts`），pick/plan 頁是含完整內容的靜態頁。
   開 Stripe 前先決定哪個賣點移到伺服器端，否則清 storage 就繞過。
6. **授權衝突：AramHex 是 CC BY-NC。** CLAUDE.md 說 gap lane 會把它推上正式頁，
   `overlay/README.md` 說「永不進 release」。有營收（會員、廣告）時這是最尖銳的授權風險，
   請定一個規則，兩份文件引用同一個 `rights.basis`。
7. **沒有任何文件追蹤錢。** 會員只靠邀請碼、Stripe/廣告/Donate 全是 flag-off。
   廣告當初被 Vercel Hobby 的非商用條款擋住 — 搬到 Mac mini 後這個限制已不存在。
   建議一段「營收開關」清單（flag、狀態、卡住的決定），讓自動化的工作朝目標走。

### B. 上線與可靠性

1. **Mac mini 掛了沒人知道。** 部署失敗只寫進 `state/last-result`；所有監控
   workflow 都跑在同一台 Mac mini 的 self-hosted runner 上。建議加一個 GitHub-hosted
   `ubuntu-latest` 每小時 workflow 抓 `/.well-known/wasfun-release.txt`，
   不符或非 200 就開 `site-down` issue（或用免費外部 uptime 監控）。
2. **斷電復原依賴 FileVault。** `autorestart=1` 在 FileVault 開啟時，斷電後要有人
   登入才會啟動。請 `fdesetup status` 確認；必要時用 `fdesetup authrestart` 或 UPS。
3. **R2 telemetry 403。** 變數都在（不是 "not configured"），是權限：token 綁錯 bucket、
   只有 Read、或 account id 不對。到 Cloudflare R2 → API tokens 確認
   「Object Read & Write」且包含 `R2_BUCKET`；改 `/etc/wasfun/web.env` 後
   `sudo launchctl kickstart -k system/lol.wasfun.web`。GitHub secrets `R2_*`
   （`ingest-telemetry.yml`）也要一起改。overlay 端的批次會排隊，修好後自動補傳。
   另外請確認這個 token **只**能存取 telemetry bucket（見已修的路徑穿越）。
4. **Cloudflare HTML 快取沒生效。** 回應是 `cf-cache-status: DYNAMIC`，文件化的
   Cache Rule 沒建；每次部署（每天 4–6 次）重啟時訪客會看到幾秒 502，
   `/api/overlay/data` 每次 overlay 啟動都打到 Mac mini。照
   `docs/operations/mac-mini-hosting.md` 第 5 步建規則，再加一條 `/api/*` 的免費 rate-limit 規則。
5. **沒有 CI 閘門的部署。** 人手 push 到 main 5 分鐘內上線，不管 CI 紅綠。
   建議給 Mac mini 一個唯讀 token（`checks:read`），只部署 CI 通過或 bot 的 commit。
6. **部署環境的秘密對 npm install script 可見。** `deploy.sh` 在 `npm ci` 前載入
   `web.env`/`deploy.env`。`deploy.env` 也放了建置用設定（`WASFUN_BUILD_PRIORITY` 等），
   所以沒有搬動；建議把 `CF_API_TOKEN` 分到只在 purge 前載入的檔案。
7. **web 與 deployer 同一個使用者 `_wasfun`。** web 被攻破可在 `repo.git/hooks`
   植入持久化。便宜的緩解：`wasfun-deploy` 用 `git -c core.hooksPath=/dev/null fetch`
   （這支是 `/opt/wasfun/bin` 的安裝副本，需要 sudo 重裝）。
8. **`rollback.sh` 等待失敗時不會回非 0**，且預設目標應改讀 `state/previous-release`
   （本分支的 `deploy.sh` 已開始寫這個檔）。同樣是安裝副本，需 sudo 重裝。
9. **`wasfun.app` 沒有 NS 紀錄。** overlay 的品牌網域可能沒註冊，約 $15/年可防仿冒下載站。
10. **Supabase：**任何免費帳號可無限寫入 `decision_sessions`/`decision_feedback`
    （RLS 只檢查 `user_id = auth.uid()`，jsonb 無上限）→ 免費額度滿了整個專案唯讀，
    會員閘門 fail-closed，付費會員被鎖。建議移除 insert policy、改由伺服器 service client 寫入並加大小限制。
    本分支新增的 migration 只收回 trial RPC 的 anon/authenticated 執行權，需要你手動套用。

### C. 資料管線與 overlay

1. **AramHex gap lane 沒有樣本量下限。** 它在 patch 日（ARAMKit lag 約 3 天）
   會用很薄的早期資料整包取代 ARAMKit。從未真的上線過，第一次會是 26.23。
   請定 matches / 每英雄中位場次門檻。
2. **新鮮度監控讀的是要退休的 arammayhem。** arammayhem 一壞，每次都會是 "unknown"
   → 永遠紅的 CI。改成讀已 promote 的 provider 自己的 release 清單。
3. **overlay tier 不受 kill switch 控制。** 關閉後 payload 版本相同，客戶端不會換；
   安裝檔也內建 `champion-tiers.json`。需要在版本比較加入開關狀態或 `statsDisabled` 旗標。
4. **每 patch 邊界都會觸發 staleness 警報**（72h/48h 門檻 vs ARAMKit 正常的換 patch 空窗），
   會讓你習慣忽略它。degraded lane 也從不通知任何人。
5. **新 augment 沒有分類**：78/246 個 live augment `kit_tags` 為空（含 26.22 新增的兩個），
   空 = 全池通用。Groq 斷線或 key 過期時會默默把新 augment 當成通用。
6. **overlay 簽章：**updater 私鑰在整個 `tauri build`（含所有 build.rs）期間都在環境變數裡，
   跑在同時是正式主機的 self-hosted runner 上。Windows 安裝檔沒有 Authenticode
   （SmartScreen「未知發行者」），macOS 未 notarize — 大部分訪客會在警告處離開。
7. **已發佈的 overlay 無法對應 commit**：線上 0.3.5，`tauri.conf.json` 寫 0.3.0，
   唯一 tag 是 `overlay-v0.2.0`。每次 release 打 tag。

### D. 網站

1. **英雄頁每次請求都動態渲染**（為了會員區塊而呼叫 `cookies()`），而它是 SEO 主力頁。
   公開版改 static/ISR、會員區塊改 client fetch，是全 repo CP 值最高的改動之一。
2. **道具頁在 12/13 語系顯示英文內文**（`description`、`wikiPassives`、`wikiNotes`），
   hreflang 卻宣稱是翻譯 — 約 7k 頁可能被當作重複內容。需要管線輸出各語系描述。
3. **patch notes 只保留 6 個 patch**：本分支只讓比保留窗口更舊的 patch 網址 308 導向索引頁止血
   （窗口內但資料缺漏的仍是 404）；
   長期應保留歸檔，每個 patch 頁變成永久資產。
4. **sitemap `lastModified` 每天都變**（全用 `meta.json scraped_at`），沒有訊號價值。
5. 只有 en / zh-TW / ja / ko / de 預先渲染；es、pt-BR（BR、TR、VN、RU 是 ARAM 大市場）首次爬取走冷渲染。

### E. Skills（`~/.claude/skills`，未修改，請你自己決定）

- **graphify**：會用 `pip --break-system-packages` 自動安裝 `graphifyy`（名稱像 typosquat）；
  設了 `MOONSHOT_API_KEY` 時會把語料（預設 `.`，含 `data/internal/`）送到 Kimi；
  `graphify claude install` 會改寫 CLAUDE.md、`hook install` 會加 post-commit hook。
  不要在 repo 根目錄跑它。
- **gstack**（v1.57.10.0）：preamble 會提議把 routing 規則寫進 CLAUDE.md 並直接
  `git commit` 到目前分支（違反「main 只透過 PR」）；`land-and-deploy` 會偵測到主
  checkout 殘留的 `.vercel` 而假設 Vercel；`ship` 會自動解「簡單」合併衝突（違反資料衝突要重生）；
  瀏覽器元件未建置（缺 `browse/dist/browse` 與 bun）。建議
  `gstack-config set routing_declined true`、`set proactive false`，並刪掉過期的 `.vercel`。
- `synced/` 是從 Anthropic 同步的副本，不是你的，未審。

## 洞見（你可能沒注意到的）

1. **一台 Mac mini 是整個事業的單點。** 它同時是正式主機、全部 13 個 workflow 的 runner、
   overlay 簽章環境，也是你打 LoL 的電腦。CLAUDE.md 的「$0 架構」掩蓋了這件事：
   停一次電 = 網站、資料更新、CI 同時停，而且沒有外部監控會通知你。
2. **最大的獲利風險不是駭客，是失去資料來源或被 Riot 拒絕。** 統計 100% 來自 ARAMKit
   （條款風險自擔）；備援 AramHex 是 CC BY-NC、沒有出裝與分段；公開整包 API 正好給了
   ARAMKit 封鎖的理由。而 augment 勝率本身可能踩到 Riot 政策。先處理 A1、A4，
   再擴大流量。
3. **R2 修好 = 唯一不依賴第三方的資料護城河。** 自家 overlay telemetry 至今 0 場。
   它是唯一能自動跟 patch、又不受他人條款約束的來源；overlay 已排隊的批次會自動補傳。
4. **overlay 不賺錢、維護成本最高。** 免費、無驗證下載、API 無 entitlement；OCR 座標、
   語言包、未簽章安裝檔都要人力。最低風險版本：只顯示 tier、隊友表預設關、只上傳自己
   的對局（伺服器端 HMAC）、以「商店一鍵匯入出裝」為主打（資料驅動、跨 patch、免 OCR）。
5. **文件把「狀態」寫成「歷史」。** 每次換 provider 就在 CLAUDE.md 多加一段，最新事實
   埋在最下面、標題卻是舊的；兩份「CURRENT」handoff 落後 5 週、約 230 個 PR。
   會變的事實應該只指向產生它的檔案（`pipeline-status.json`、`locales.json`），
   並加一個測試：常載文件裡反引號包住的 repo 路徑必須存在、CURRENT handoff 的
   `Verified at` 不得落後 N 天。
6. **PR 積壓。** 目前 22 個 open PR，最舊的從 2026-07 開到現在（#35、#37、#39、#40、#44…），
   包含 #97 這種跟本次文件修正重疊的。關掉不會合的，WIP 才不會互相打架。
7. **每次資料刷新都是一次正式部署，而且多數只是時間戳變動**（4074d095 碰了 30+ 檔，
   diff 幾乎都是 `scraped_at`/`checkedAt`），在同一台機器上 CI 建一次、部署再建一次。
   只有時間戳變動且距上次發佈 < 24h 時跳過發佈，可以省掉大半重建與停機。
8. **年度換版在你的兩個月目標內。** 26.24 → 27.1 會讓 `patch_lag` 判成 stale
   （本分支已修），而 `scrape_patch_notes.py` 不認得 Riot 2025 年用過的 season 式網址
   （`patch-25-s1-1-notes`）—若 2027 重用，必要步驟會整個停下。
