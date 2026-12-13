# 版本日 Checklist（每個版本重複使用）

**狀態**　CURRENT OPERATIONAL HANDOFF。數字與狀態一律從來源讀，不要抄這份文件裡的快照。
來源：`public/data/pipeline-status.json`、`public/data/augments.json`、
`data/internal/patch-metadata.json`、`data/internal/augment-riot-releases.json`。

## A. 版本日之前（T-1 天）

- [ ] Riot 英文版本說明已出？（`patch-watch.yml` 每小時看，會自動帶起資料更新）
- [ ] 版本說明格式有沒有變？新增增幅裝置的寫法在 26.22 從「New Augments 標題」改成
      「綠色 NEW 標籤」。打開 `data/internal/patch-metadata.json` 的
      `modeNotes.mayhem.newAugments`，數量要和 Riot 頁面一致。若官方有列但結果為 0，
      先查解析器與原文。官方沒有列出新卡時，0 可能正確。
- [ ] 指南文章（`src/content/guides/patch-XX-XX-*.ts`）已合併，`published` 是版本當天。
- [ ] 概念上會變動的舊指南（例如 Rumble 的小蜜蜂數值）列出清單，版本日後逐一對數字。
- [ ] 確認最近一次 Update Data 的發布步驟與 `data-publish-failure` 議題。
      Freshness Check 成功只代表時效檢查通過，發布失敗需等後續成功發布才會結案。
      `guide-drift` 另行追蹤隱藏的內容。

## B. 自動發生的（只確認，不要手動插手）

| 項目 | 何時 | 怎麼確認 |
|---|---|---|
| 結構資料換新版（CDragon + Riot 說明） | Patch Watch 每小時檢查，另計排隊、更新與部署時間 | `pipeline-status.json` 的 `structural.patch` 變成新版 |
| 新增增幅裝置進目錄 | CDragon 上線該增幅裝置之後的下一次刷新 | `augments.json` 出現該 slug，且 `flags.lifecycle_patch` 是新版 |
| 統計資料 | ARAMKit 未提供結構版本時，先查 wasfun 自家對局，未達門檻再查 AramHex | 對照 `statistics.patch`、`statistics.augment_stats.provider` 與資料日期。補位失敗時可能沿用先前快照，見[來源切換規則](../pipeline/lane-contract.md#statistics-providers) |
| 英雄增幅裝置池 | Update Data 的 **Refresh own champion augment lists** 可獨立失敗 | 核對 `data/internal/own-champion-augments.json` 的主次版號是否符合統計或結構版本。會員頁採用符合條件的觀察紀錄，Pick 還需有評級。這一步不會切換勝率來源。 |
| 定時刷新 | UTC 22:00（台北 06:00），每天一次 | `generated_at` 往前走、`overall` 為 `ok` |
| IndexNow | 每天 UTC 23:30（台北 07:30）Verify Live SEO 線上檢查通過後 | 依 D 區第 11 項核對。指南和版本頁看更新時間，資料頁按結構版發布日分批送出。單純刷新統計不會重啟批次 |
| PBE 預覽 | 每 6 小時 | 不影響正式目錄 |

沒有自動發生的情況先看：CDragon 是否已含新增幅裝置（沒有就是外部來源還沒出，等）、
`overall` 是否 `degraded`、Update Data 是否被測試擋住。

## C. 需要 Jason 動手

- [ ] 先確認解析器與版本指南 PR 的檢查結果，由 Jason 按 Ready 並合併。刷新只會讀到已合併的版本。
- [ ] 若要使用 Mini 本機的 TW 爬蟲或重播工具，先確認所在分支與工作目錄，再更新工具。網站由獨立的部署流程處理。
- [ ] 查 Actions → Release Overlay。只有 `OVERLAY_AUTO_RELEASE=on`、
      main 的 Update Data 成功且遊戲版本與上次發行不同時，才走自動發行。
      Mac 與 Windows 都要能建。
- [ ] 舊版重播在換版後打不開：要錄的話在換版**之前**決定。
- [ ] 金流／廣告旗標只有 Jason 能開，這份清單不碰。

## D. 版本日後驗證（逐項打勾）

1. **結構版本**：`structural.patch` 是新版。
2. **池子清單**：Update Data 的輸出有一行 `kiwi pool: N entries; admitted by pool only: [...]`。
   新卡字串只有雜湊鍵時是靠這行進目錄；看到 `[WARN] kiwi.bin augment pool unreadable` 代表 CDragon 改了格式，新卡會進不來，先修。
   `kiwi key but not in pool` 只是報告，不會把卡標成移除。
2a. **只改數字的增幅改動**：每次刷新會把每張增幅的技能數值（CDragon `kiwi.bin` 的 DataValues）和
   計算公式裡的數字（mSpellCalculations）存進快照，和上一版正式服、以及 PBE 逐項比對。說明文字沒變、
   只有數字變的改動會以 `values.<名稱>`（26.22 命定武器的四項穿透）或 `formulas.<公式>.<位置>`
   （26.22 小蜜蜂 75-200 → 75-140）出現在 `patch-events.json`／`pbe-preview.json` 和版本頁。
   Update Data 輸出若有 `augment numbers not read ... carried forward` 代表這次沒抓到 `kiwi.bin`，
   這一輪沿用上次的數字、不會報改動，下一輪抓到就會比出來。
   版本日前一天看 PBE 預覽頁有沒有 `values.`／`formulas.` 開頭的改動，逐項對照 Riot 說明。
2c. **停用觀察名單（伺服器端開關）**：Riot 會在伺服器端把增幅關掉或開回來，遊戲檔案完全不變
   （26.22 有 9 張一直在 `kiwi.bin` 池子清單內、沒有 `Enabled: false`，卻沒有任何對局）。所以分兩層看：
   - 檔案層：快照的 `pool.listed`（在不在池子清單）和 `pool.enabled`（有沒有 `Enabled: false`）每次刷新都會比對，
     改動只寫進內部的 `data/internal/patch-events.json`／`pbe-preview.json`（`pool.` 開頭），**不上版本頁**，
     因為檔案狀態不等於實際能不能抽到。
   - 實際層：列出 `augments.json` 裡 `availability.status == "disabled"` 的每一張，逐一看
     `data/internal/augment-stats-feed.json` 在新版本有沒有對局數。有對局 = 已開回來，下一次刷新會自動改成
     在對局中（`signals.provider.releasedWikiDisable`），不必等 LoL Wiki 拿掉「currently disabled」。
     反過來，上一版有對局、新版本整張消失的，就是可能被關掉，對照 Riot 說明與 Wiki。
   - 站上標示：增幅裝置清單（`/augments`）每一列的「暗改」徽章（`src/lib/augments/pool-shifts.ts`）拿上一版最後一份統計快照
     和這一版的統計比對，標出開始出現／不再出現在對局中的增幅。Riot 說明沒列的標「暗改」，這一版第一份快照之後才發生的標熱補丁。
     版本日統計還是上一版時不顯示；這一版統計筆數不到上一版八成時只標「開始出現」。
     不放在 `/patch-notes`：那一頁只准讀公開資料（`scripts/verify_public_bundle_boundary.py`）。
   - 社群說「某幾張解禁」而檔案看不出來時：記在「本次預備」，標明來源與「檔案無法驗證」，版本日用對局數驗。
2b. **NEW 標籤解析**：`newAugments` 數量 = Riot 頁面綠色 NEW 的數量；沒有稜彩／黃金
   資訊時，名稱要能對上資料庫並帶出稀有度（`riot_release_manifests` 的名稱比對）。
3. **增幅裝置版本標籤**：新增的、以及人工覆核名單（`data/internal/augment-playable-patch.json`）
   裡的，`lifecycle_patch` 都是新版；標籤依「實際上線的版本」，不是 Riot 列出的版本。
   增幅裝置頁應顯示「X 版新增」。
4. **新增增幅裝置的分類**：`type` 要人工補（ability / quest / standalone）。新進來的預設
   是 standalone，要對照卡面文字確認。
5. **多語系名稱**　按 `src/i18n/locales.json` 核對所有語系的顯示名稱。
   命定之武器（Weapon of Destiny）這類有官方譯名的，確認用的是官方 zh-TW。
   wiki 文字翻譯要重新對雜湊，否則會退回 Riot 卡面文字。
6. **改動表**：Riot 列出的數值改動（削弱／加強）和版本頁、增幅裝置頁、overlay 的
   「本版新增」清單一致。**任何受影響的詞條要同時反映在所有相關頁面**。
7. **不亂寫移除**：Riot 沒列的移除不要寫；PBE 與正式服不一致的（例如 PBE 移除但正式服還在）
   以正式服為準並標註。
8. **指南頁**：zh-TW 與 en 都能打開、連結 token 解析正常、沒有被 GUIDE_RULES
   測試擋住的詞（練習模式／木樁／「Riot 的說明沒有」／「實戰已確認」）。
9. **舊指南數字**：A 區清單上的舊指南逐一對新數值，不確定就先下架那段，不要留舊數字。
10. **部署與快取**　核對[線上版本](https://wasfun.lol/.well-known/wasfun-release.txt)第 1 行的 commit、
    第 2 行的發行識別碼和第 3 行的主機名稱。比對要驗收的資料發布版本、CI 與
    `deploy/mac-mini/deploy.sh` 的 `WEB_PATHS`。只有文件改動時，線上 commit 可能落後 `main`。
    查看 `/opt/wasfun/log/deploy.log`。一般部署預設兩次清除快取至少間隔 6 小時，
    `Cloudflare cache purge skipped` 可能正常。強制部署或 `pipeline-status.json` 等
    指定檔案變動時會嘗試立即清除。遇到警告先比對實際頁面和[主機設定](mac-mini-hosting.md)。
11. **搜尋索引**　依[收錄條件](site-behavior-loop.md#which-pages-should-appear-in-search)
    核對 sitemap、canonical、語系連結及 robots。新增卡片若缺少仍有效的自撰重點，
    且未列入 `search-kept.json`，預期是 `noindex, follow`。指南只列實際有文章的語系。
    `verify-live-seo.yml` 每日 23:30 UTC 排程的線上檢查通過，且 `WASFUN_INDEXNOW`
    未設為 `off` 時，才執行 IndexNow。指南與版本頁看最近 26 小時，資料頁依
    `structural.published_at` 每日最多 2,000 個網址。可用
    `python3 scripts/indexnow_submit.py --all-locales --dry-run` 預覽當天的數量。
    個別網址未排進第一批可能正常。另至 Search Console 查 Google 實際收錄情形。
12. **統計開關**：`WASFUN_AUGMENT_STATS` 沒被誤開關；統計還是舊版時，頁面不要宣稱是新版數據。

## E. 常見卡關對照

| 現象 | 先查 |
|---|---|
| 資料沒更新 | `update-data.yml` 最近一次是否被測試擋；`overall`；CDragon 是否已更新 |
| 新增幅裝置沒出現 | CDragon latest 有沒有；有的話看名稱比對（`!`、大小寫、稀有度） |
| `newAugments` 為空 | 先確認 Riot 原文是否有新卡，再查格式和解析器 |
| 標籤顯示舊版本 | `augment-playable-patch.json` 與 `riot_patch_notes` 誰在覆蓋；下一次刷新才生效 |
| 網頁看不出改動 | 比對[部署版本](https://wasfun.lol/.well-known/wasfun-release.txt)、CI、`generated_at` 和快取。合併時間與上線時間可能不同 |

## 歷史紀錄 26.22（台北 2026-11-05）

- 結構資料 `structural.patch` 26.22 自 UTC 11/4 起。
- 目錄已含 One Hit Wonder（一片歌手）、RISE（崛起），`lifecycle_patch` 26.22、
  來源 `riot_patch_notes`；拯救、搔癢怪獸、彈跳蜜蜂 `lifecycle_patch` 26.22、
  來源 `owner_review`。
- 統計資料在 ARAMKit 放出 26.22 前仍是 26.21，屬正常。
- 待人工：RISE 與 One Hit Wonder 的 `type` 目前都是 standalone，需對照卡面確認；
  Rumble 指南裡小蜜蜂的舊數值需對新版。

## 歷史預備紀錄 26.23（台北 2026-11-18；PBE 2026-11-11 查）

- PBE 池子加 4 張：全面強化 Fortified、祕術衛士 MysticGuard、亦加堅定 SteadfastPresence、史萊姆時間 ARAM_SlimeTime。
  字串都是雜湊鍵 → 靠池子清單進目錄（上面 D-2）。上線後確認四張都在 `augments.json`、`lifecycle_patch` 26.23、`type` 人工確認（四張看起來都是 standalone）。
- PBE 池子少 3 張：鯊魚風暴、高能量場域、拍拍鼓勵。26.22 已是停用，站上不必改；Riot 沒列就不寫移除。
- 4 個新主秀（決勝賭豪 劫、巨擘 燼、幻靈夜總會、Bit Rush）：主秀頁資料來自正式服字串，上線後下一次刷新才會有。
- 官方預告沒提大亂鬥；英雄改動以 Riot 正式說明為準。
- 史萊姆時間的數字 PBE 沒給，上線後再補翻譯。
- 社群消息（小紅書 像素脆皮，11/12 Jason 轉來）：26.23「9 個舊海克斯解禁」＝牙仙 BurstingTeeth、大師鑄造 ForgedByTheMaster、
  靈魂炸彈 ARAM_SpiritBomb、陰魂不散 ARAM_Hellbent、無盡屠滅 EndlessDecimation、雪爆 Snowbomb、自然治療 NatureIsHealing、
  鯊魚誘餌 FishBait、伸縮手掌黏黏樂 SquishySlappyGrab。11/12 在 Mini 比 `kiwi.bin`（正式服 16.22.8348910 對 PBE 16.23.8377539）：
  9 張在兩邊都在池子清單內、都沒有 `Enabled: false`、沒有任何欄位不同，**檔案無法證實也無法否定**。
  我們標停用的依據只有 LoL Wiki 註記，加上統計來源 26.22 沒有這 9 張的對局（檔案池子 240、有對局 222）。
  版本日照 D-2c 用 26.23 的對局數逐張驗；另外 3 張停用的（鯊魚風暴、高能量場域、拍拍鼓勵）PBE 已從檔案刪掉。
- 只改數字（11/11 在 Mini 比 CDragon `kiwi.bin`）：
  - PBE 16.23.8373184 對正式服：GroupHug MinRange 500 → 600、Salvation AuraCooldown 90 → 70、
    The Boom and the Bass 傷害 50-200 → 50-175 且係數 0.5 → 0.4、0.3 → 0.25、Firefox 35-160 → 45-200 且係數 0.25 → 0.4、
    彈跳蜜蜂 0.5-1.0 → 固定 0.6、No Mana No Problem 0.8 → 1.0。上線與否以 Riot 26.23 說明為準。
  - 26.22 補記（當時快照只比文字，版本頁沒抓到）：命定武器 UpgradeArmorPenFlat 35 → 20、UpgradeMagicPenFlat 25 → 15、
    UpgradeArmorPenPercent 0.25 → 0.15、UpgradeMagicPenPercent 0.15 → 0.09；小蜜蜂 75-200 → 75-140；
    Armored Impact 50-125 → 25-125；Dark Wind 治療 50-200 → 75-300；Squishy Slappy Grab 護盾 50-200 → 100-300、係數 0.5 → 0.7；
    Take'em Down Down Down 改為固定 17%；Titan's Pulse 成長改動；Dawnbringer's Resolve HealAmount 0.30 → 0.35；
    I'm the Juggernaut Stacks_Max 10 → 7；Soul Eater HealthGainPerStack 20 → 30。
