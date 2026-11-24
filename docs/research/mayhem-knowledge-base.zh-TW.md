# 隨機單中：大混戰（ARAM: Mayhem）模式知識庫 + 待驗清單

**Status:** RESEARCH / EVIDENCE ONLY · 建立 2026-11-07 · 持續更新（每條都有自己的日期）

這份是「我們對這個模式知道什麼、還不知道什麼」的單一清單。它不是規格：
程式、資料和測試永遠比它優先（見 `CLAUDE.md` Source of Truth）。
機制的長篇說明在 [`GAME_MECHANICS.md`](../../GAME_MECHANICS.md)，這裡只摘要並指過去，不重寫。

---

## 0. 怎麼加一條（給 Jason）

打完幾場，在專案對話裡貼一行就好，格式：

```
日期 | 版本 | 英雄 | 增幅 | 看到什麼 | 有沒有截圖
```

例子：

```
11/8 | 26.22 | 藍寶 | 一片歌手（指定 Q） | 拿了土司和奶油之後 Q 的冷卻沒變 | 有
```

Claude 會做三件事：

1. 收進下面 **§7 玩家觀察**，照你寫的原文保留，加上日期。
2. 如果它回答了 **§8 待驗清單** 的某一條，就把那條改成「已確認」並寫上是哪一場。
3. 需要改網站的，轉給負責那塊的串，不在這份文件裡直接改產品。

收錄規則（跟 `src/lib/guides/catalog.ts` 的 GUIDE_RULES 同一套精神）：

- 只寫查得到來源的事。沒有來源的數字不寫，不用「大概」「好像」帶過。
- 推測要標 **推測**，單場看到的標 **單場**。單場不等於規則。
- 勝率只用資料源的數字，不收任何人口頭說的勝率（包括創作者）。
- 這份是內部文件。上短影音或指南之前，照各自的規則再篩一次（例如短影音不講「勝率」）。

## 1. 來源代號

| 代號 | 是什麼 | 去哪看 |
| --- | --- | --- |
| [RIOT] | Riot 官方更新公告（英文版通常最早） | leagueoflegends.com patch notes；整理在 `data/internal/augment-riot-releases.json` |
| [CDRAGON] | CommunityDragon 從遊戲檔案拆出的資料 | `data/internal/cdragon-augment-latest.json` / `-pbe.json`（雲端連不到，要在 Mac mini 抓） |
| [WIKI] | LoL wiki 的英文增幅說明 | `public/data/augments.json` 的 `wikiDescription` |
| [ARAMKIT] | ARAMKit 公開統計（中國伺服器） | `data/internal/augment-stats-feed.json`、`champion-build-feed.json` |
| [ARAMHEX] | AramHex 統計（中國伺服器，CC BY-NC） | 只在 ARAMKit 缺版本時補位 |
| [LCU] | 自己的遊戲客戶端本機 API 讀到的 | overlay 或 Jason 的電腦 |
| [JASON] | Jason 本人在台服的實戰觀察 | §7 |
| [VIDEO id mm:ss] | YouTube 影片畫面上看得到的卡面或數字 | 只收畫面，不收口頭結論 |
| [POLICY] | Riot 開發者政策頁 | developer.riotgames.com；原文副本在 Mac mini `.claude/research/riot-policy-2026-11-07/` |
| [OWNER] | Jason 的決定 | 決定日期寫在條目上 |

---

## 2. 模式機制（已知）

詳細內容與各段的驗證狀態見 `GAME_MECHANICS.md`。這裡只列重點：

| 事實 | 來源 · 日期 | 可信度 |
| --- | --- | --- |
| 選增幅在 3 / 7 / 11 / 15 級；第 2-4 次要等商店可用（死亡或回泉水）才跳出，會排隊依序出現 | GAME_MECHANICS §1（玩家修正 + wiki，2026-04-02） | 已驗證，26.12 前；之後未見反例 |
| 26.21 起一場最多 6 個增幅（主秀獎勵多出的三選一畫面） | 玩家回報 2026-10-22；`src/lib/contracts/decision.ts` | 已驗證 |
| 每一輪全場同一個稀有度；第 1、2 輪不會都是銀色 | GAME_MECHANICS §2（wiki） | 已驗證；各輪機率權重未知 → V14 |
| 每張卡可各自重骰一次，重骰結果同稀有度、不會跟現有卡重複 | GAME_MECHANICS §3（2026-04-02） | 已驗證，26.12 前 |
| 26.12 起取消增幅套組；增幅分 ability / quest / standalone 三類 | `CLAUDE.md` Contracts；Riot 26.12 | 已驗證 |
| 很多增幅是英雄限定。資料源沒有某英雄的某增幅列 = 那張不在該英雄的池子裡，不是「樣本少」 | ARAMGG 59 位英雄：5,268 個規則推定組合只出現 6 個（2026-10-29） | 已驗證（統計） |
| 稜彩 / 混沌 / 黃金轉化與潘朵拉魔盒會給隨機增幅，所以「手上有 = 自己選的」不成立 | Fable 數學分析 2026-10-12（`/mnt/project-files/wasfun-champion-page/game-math-2026-10-12/fable-angles.md`） | 已驗證（機制） |
| 台服大混戰的佇列 ID 有 3270，也有 2400；overlay 兩個都認 | [LCU] 網咖測試 2026-10-28；overlay #154 | 已驗證 3270 存在；2400 是否還出現 → V12 |
| 對戰紀錄裡 `playerAugment1-6` 有值；那場 10 人的稀有度順序一致，所以欄位順序很可能 = 選的順序 | [LCU] Jason 的 Mac，2026-10-19，一場 | **單場**，未證明 → V13 |

已知 `GAME_MECHANICS.md` 有兩段過時：§4 的有效池大小表和 §5 的 P=k/N 公式假設抽卡平均，實際不是（2026-10-12 分析）。→ V15

### 主秀（Headliner）

| 主秀 | 對增幅的影響 | 來源 · 日期 |
| --- | --- | --- |
| K/DA | 集滿 4 張小卡多一次普通三選一，沒有固定等級 | PBE 影片畫面 2026-10-15 |
| Pentakill | 第一次選完後另有技能強化畫面（重金屬 Q / 力量金屬 W / 鞭擊金屬 E，不能重骰），18 級可能再一次（含末日金屬 R，僅見於檔案）。這些不是增幅 | PBE 2026-10-15；[CDRAGON] id 3170-3173 |
| HEARTSTEEL | 三張卡中一張有貼紙，附成員加成（例：Aphelios 給兩次屬性鐵砧，K'Sante 給 +1 等級和 +1 等級上限） | PBE 2026-10-15 |
| Command Line | 第一次重骰會升稀有度，所以同一畫面可能混不同稀有度 | PBE 2026-10-15 |
| 超級粉絲（Superfans，26.22 新） | 等級上限 21、額外經驗、21 級多選一張增幅 | [CDRAGON] 26.22 字串，2026-11-06；Riot 公告沒寫 |
| True Damage、Cafe Cuties、Space Groove、Bee Band | 對增幅規則沒影響 | PBE 2026-10-15 |
| 數量 | 26.21 共 8 個主秀，26.22 加超級粉絲變 9 個 | [CDRAGON] 2026-11-06 |

---

## 3. 版本變化 26.21 → 26.23

### 26.21（Riot 公告列表日 2026-10-20）

- 新增 35 張、移除 12 張 [RIOT]（`data/internal/augment-riot-releases.json`）。移除：Combusting Interest、Crit 'n Cast、Critical Missile、Dimension Shift、DropBear、Dropkick、Hide on Bush、High Roller、Our Healing、Poro Stampede、Spiritual Purification、Ult Bot。
- 救贖、搔癢怪獸、彈跳蜜蜂雖然列在 26.21 公告，但鎖在世界賽通行證最後一頁，26.22 才開；所有實戰畫面都是 PBE [RIOT 26.22 + 影片清查，2026-11-03]。站上依 [OWNER 2026-11-03] 標「26.22 加入」。
- 拍拍鼓勵疑似在 26.21 中途被關：ARAMKit 累計選取率 0.29%（10/25）→ 0.17%（10/28）→ 0.08%（11/2），勝率穩在約 47.7%，像是「沒有新場次」[ARAMKIT]。線索來自創作者寧靜的小貓咪（m2lWFHv2BNI）。**未證實** → V6

### 26.22（Riot 英文公告 2026-11-03 19:00Z；台服 11/5 上線；ARAMKit 26.22 統計 11/6 進來）

新卡（Riot 只列這兩張）：

| 增幅 | 稀有度 | 效果 | 來源 |
| --- | --- | --- | --- |
| 崛起 RISE! | 稜彩 | 大絕擊殺英雄後 5 秒內可重施，最多再施 2 次（共 3 發），每發比上一發多 25% 傷害 | [RIOT]「up to 3 times」；[WIKI] |
| 一片歌手 One Hit Wonder | 金色 | 指定的一個技能不再吃技能加速，改成每 10 點技能加速 +7.5% 傷害 | [RIOT]；[WIKI] |

平衡改動（數字照 [RIOT] 原文）：

| 增幅 | 改動 |
| --- | --- |
| 裝甲衝擊 Armored Impact | 傷害 50-125 + 250% 額外護甲 → 25-125 + 220% 額外護甲 |
| 蜜蜂來襲！！！BEES!!! | 基礎傷害 75-200 → 75-140（150% 額外物攻、70% 魔攻不變）；蜂巢飛行 0.75 秒 → 1.1 秒 |
| Brass Blast | 冷卻 75 → 50 秒；不再傷害小兵 |
| Crimson Cobalt | 標記特效只有自己看得到 |
| 貪婪束縛 Ravenous Bind | 治療：額外生命係數 0.10 → 0.12；基礎 50-200 → 75-300 |
| 伸縮手掌黏黏樂 Squishy Slappy Grab | 每拉到一個目標的護盾 50-200 + 50% 額外護甲 + 50% 額外魔抗 → 100-300 + 70% + 70% |
| Soul Eater | 每層生命 20 → 30 |
| 果斷 Stay Resolute | 每次技能命中的雙抗：1/7/11 級給 1/2/3 → 1/11 級給 2/3 |
| 全面擊潰 Take'em Down Down Down | 第五下的損失生命傷害（15% + 5% 額外攻速 + 0.15% 總技能加速）→ 固定 17% |
| Titan's Resolve | 每級層數 10 → 7 |
| 命定武器 Weapon of Destiny | 固定物穿 35 → 20；固定法穿 25 → 15；% 物穿 0.25 → 0.15；% 法穿 0.15 → 0.09；另有 bug 修正（原文我們沒有） |

其他 [RIOT]：赫克林技能加速 10 → 0；屠夫之橋和 Koeshin's Crossing 隨主秀回歸。
設計說明（轉述）：鬥士收尾太強、早期消耗太強、坦克太脆，所以加強生存型增幅。

不在 Riot 公告、只在 PBE 檔案或影片：黎明使者之決意治療 30% → 35%。指南不寫（GUIDE_RULES）。

### 26.22 池子的疑點（PBE 檔案，2026-11-03 Mac mini 查）

- [CDRAGON] 大混戰池（KIWI 清單）正式服 249 張 → PBE 242 張；只加了崛起和一片歌手，拿掉 9 張：Adamant、Devil on Your Shoulder、Perseverance、Quantum Computing、Double Strike、Snowball Upgrade、Support Main、Vampirism、Void Dash。正式服 26.22 是否同樣拿掉 → V7。
- 我們標「正式服可用」的 258 張裡，有 36 張在 ARAMKit 26.22（資料日 11/6）沒有列（清單見 V7）。沒有列可能是低於門檻、名字對不上、或真的不在池子裡。

### 26.23（PBE，2026-11-11 Mac mini 查；11/18 上線）

來源：CDragon PBE 16.23.8373184（`cherry-augments.json`、`kiwi.bin.json`、en_us / zh_tw `lol.stringtable.json`），
Riot Phroxzon 11/10 預告（x.com/RiotPhroxzon/status/2120080366765502972）。

- [CDRAGON] 大混戰池（kiwi.bin AugmentList）正式服 242 → PBE 243：加 4 張，少 3 張。
  - 新增：全面強化 Fortified（銀，20 物防，額外物防 +25%）、祕術衛士 Mystic Guard（銀，同樣換成魔防）、
    亦加堅定 Steadfaster Presence（金，20% 韌性、額外雙抗 +16%；生命低於 40% 時 32% 雙抗、40% 韌性）、
    史萊姆時間 Slime Time（銀，每 6 秒對 450 範圍噴史萊姆造成魔法傷害，命中英雄留下黏液，踩到回血；
    傷害與回血數字 PBE 未給 → V19）。
  - 不在 PBE 池子：鯊魚風暴、高能量場域、拍拍鼓勵。三張在 26.22 已是停用（ARAMKit 26.22 無對局，
    站上標停用），不是正式服可用卡被拿掉。Riot 沒公告前不寫「移除」。
  - 新卡字串只有雜湊鍵（例 `Fortified_Name`），舊的 kiwi_ 字串比對看不到 → 爬蟲改讀 AugmentList（26.22 串的 draft PR）。
- [CDRAGON] PBE 新主秀 4 個（kiwi.bin Guest-of-Honor）：決勝賭豪 劫（增幅給額外金錢和帽子）、
  巨擘 燼（從 4 種增幅選擇）、幻靈夜總會（友軍死亡掉蠟燭，撿起給護盾）、Bit Rush（擊殺收代幣，4 枚可死亡復活）。
  另有「樂團爭霸戰」字串，用途不明 → V20。V5 的「4 個新主秀」由此證實。
- [RIOT] 官方預告沒提大亂鬥。加強 Akshan、Annie、Azir、Bard、Ezreal、Galio、Gnar、K'Sante、Mel、Vel'Koz、Vi；
  削弱 LeBlanc、Master Yi、Syndra、Voltaic Cyclosword。PBE 已見 Azir 普攻距離 525 → 550、Vel'Koz R 三級 925 → 950。
- [CDRAGON] 疑點：正式服站上標可用的 246 張裡，22 張不在正式服 AugmentList，ARAMKit 26.22 也都 0 場
  （13 張只在 kiwi_jade 清單，如 7001-7010 系列）。可能目前多算 → V21。

---

## 4. 套路與騷套路

### 有數據的組合（ARAMKit 26.21，內部用）

協同分數 = （該英雄拿這張的勝率 − 英雄勝率）−（這張全英雄勝率 − 49.79% 基準），只算 15,000 場以上（2026-11-02 高玩專區串的算法）。

| 組合 | 數據 | 來源 |
| --- | --- | --- |
| 藍寶 + 蜜蜂來襲！！！ | 53.0% 對藍寶整體 49.6%（+3.4），209,651 場；協同排名 12,282 組裡第 1,577 | [ARAMKIT] 26.21 |
| 協同最高幾組 | Ashe + Archmage、Katarina + Third Times the Harm、Volibear + Mystic Punch、Dr. Mundo + Circle of Death、Kai'Sa + BEES!!!（+10.8） | [ARAMKIT] 26.21 |

這些是 26.21 的數字。26.22 BEES 被削（§3），藍寶小蜜蜂指南的數字已經過時 → V4。

### 26.22 新卡的套路候選（全部是 **推測**，還沒有實戰數據）

| 增幅 | 候選英雄 | 理由 | 來源 |
| --- | --- | --- | --- |
| 崛起 | 卡爾瑟斯、科加斯、墨菲特、凱特琳 | 全圖大 / 斬殺大 / 開團大 | 創作者推薦 [VIDEO NkduIZSyy38 02:18]；PBE 凱特琳 [VIDEO beOcmcA2sYw 08:58] |
| 一片歌手 | 藍寶 Q、阿姆姆、卡爾瑟斯、辛吉德 | 本來就常開著的技能，冷卻不重要 | [VIDEO V772ojs1VBQ]（藍寶 Q）；[VIDEO NkduIZSyy38 02:27] |
| 搔癢怪獸 | 寇格魔、法洛士、汎、凱莎 | 攻擊力轉攻速（1 攻擊力 → 1.8% 攻速），普攻附魔法傷害 | [VIDEO LN2ah56b0SY 00:24] |
| 彈跳蜜蜂 | 伊澤瑞爾、犽宿、犽凝、蒙多 | 放技能後普攻彈跳；任務 10 / 30 / 123 次彈跳 | [VIDEO beOcmcA2sYw 00:24, 08:14] |
| 救贖 | 後排對突進陣容 | 低血量震退 + 補隊友 | [VIDEO NkduIZSyy38 02:34] |

完整腳本：`/mnt/project-files/traffic-growth/2026-11-04-26-22-combo-shorts.md`。

### 玩家用語

| 用語 | 意思 | 來源 · 狀態 |
| --- | --- | --- |
| 藍寶 | Rumble | [OWNER 2026-11-02]；已用在高玩專區 |
| 小蜜蜂 | BEES!!!（台服「蜜蜂來襲！！！」，簡中正式名「小蜜蜂！！！」） | 遊戲內名稱 |
| 熱補丁 | Riot 的 Mid-Patch Updates | [OWNER] |
| 幾批踢 | ChatGPT | [OWNER] |
| 紅溫 | **推測**：藍寶熱能 ≥ 50%（危險禁區）；100% 是「系統過熱」，技能鎖幾秒 | 2026-11-02 高玩專區串的解讀，Jason 還沒確認 → V10 |

---

## 5. 數據來源與限制

| 來源 | 用途 | 限制 | 權利狀態 |
| --- | --- | --- | --- |
| ARAMKit | 主力統計（2026-10-13 起）：勝率、選取率、各階段選取、出裝 | 中國伺服器資料（2026-10-19 比對：跟 AramHex 對同版本 Spearman 0.9995）；它的 16.xx = 我們的 26.xx；每版發一次；**沒有列 = 低於門檻，不是 0 場** | 沒有授權，Jason 接受的條款風險（2026-10-13） |
| AramHex | ARAMKit 缺當前版本時整批補位 | 沒有出裝、沒有分階段、沒有 tier（從排名切） | CC BY-NC；商用需作者 czgreat 同意，還沒問（開放） |
| ARAMGG | 備援 | API 曾停在 2026-09-26 的資料 | 不能外流原始或大量資料 |
| arammayhem.com | 英雄名單 | 授權只涵蓋選取率（CC BY 4.0），不含勝率 | 勝率是 Jason 接受的風險（2026-10-09，不去問） |
| CDragon | 卡面、池子、字串、PBE 預覽 | 看不出伺服器端暗中關卡；雲端連不到 | 公開檔案 |
| Riot 公告 | 新增、移除、平衡 | 會漏寫（例：超級粉絲、黎明使者） | 官方 |
| 自己的對局（overlay 上傳） | 台服數據、校正 | **目前 0 場**：Vercel 的 `R2_ACCESS_KEY_ID` 填錯（長度 53，應為 32），Mini 上排隊的批次一直上傳失敗 | 匿名、使用者同意 |
| 台服 LCU 小帳爬蟲 | 曾評估 | 2026-10-19 只做到試跑腳本、沒提交；Riot 條款與封號風險 | 未進行 |

重點：我們手上 **沒有任何台服或自己的對局數據**，所有勝率都是中國伺服器的。台服打法是否不同，現在無法回答 → V1。

---

## 6. Riot 規則邊界

| 規則 | 原文 / 出處 | 我們的狀況 |
| --- | --- | --- |
| 增幅勝率 | 「Products cannot display win rates for Augments or Arena Mode items. This applies to all websites, applications and overlays.」[POLICY developer.riotgames.com/docs/lol，2026-11-07 讀] | 跟站上公開的增幅勝率衝突（[OWNER 2026-09-27] 決定公開）。是否涵蓋大混戰增幅 **未確認** → V8 |
| 個別玩家數據 | 核准：自己的數據、匿名的總體數據。不核准：「MMR or ELO calculators」、去匿名化 [POLICY general，2026-11-07] | 隊友實力分（draft #296）是 Jason 接受的風險（[OWNER 2026-11-07] 選項 C）→ V9 |
| 登記 | 所有產品（包括只用 LCU 的）都要在 Developer Portal 登記並審核 [POLICY] | 還沒登記 |
| 非 Riot 數據來源 | 產品「should use supported services from Riot Games for data ingestion」[POLICY] | Jason 接受的風險（2026-10-09） |
| 選人匿名 | 只有積分單雙排匿名；大混戰看得到名字，但實況模式會在第三方程式隱藏 | [RIOT 12.22、25.20 公告] |

---

## 7. 玩家觀察（Jason 填）

| 日期 | 版本 | 英雄 | 增幅 | 看到什麼 | 截圖 | 對應待驗 |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-10-22 | 26.21 | — | — | 一場看到 6 次選增幅畫面（4 次升級 + 2 次額外） | — | 已收進 §2 |
| 2026-10-28 | 26.21 | — | 痛恨一擊、追求力量 | 網咖 Windows：遊戲內是大混戰選增幅畫面，overlay 診斷顯示佇列 3270 | 有 | 已收進 §2；V12 |

---

## 8. 待驗清單

「誰能驗」代號：**J** = Jason 台服實戰 · **PBE** = PBE 帳號 · **R** = Riot 公告 · **M** = Mac mini（CDragon / wiki / LCU） · **AK** = 等 ARAMKit 下一次發布 · **RP** = 回放

| # | 待驗 | 為什麼重要 | 怎麼驗 | 誰 | 狀態 |
| --- | --- | --- | --- | --- | --- |
| V1 | 自己 / 台服對局數據 | 所有勝率都是中國伺服器的；隊友分數的輸出佔比基準、出裝基準都要自己的資料校正 | 修好 R2 金鑰：新建 R2 token，把 Access Key ID（32 字）和 Secret 貼進 Vercel，Redeploy；之後看 Supabase `ingested_games` > 0 | J（金鑰）→ M | 開放；R2 串負責 |
| V2 | 崛起、一片歌手、彈跳蜜蜂的類型 | 目錄三張都是 `standalone`。崛起改大絕、一片歌手改指定技能，可能該是 `ability`；彈跳蜜蜂卡面有任務，可能該是 `quest`；類型會影響評分 | 拿到時截圖卡面：有沒有寫技能名（`{{SpellName}}` 代入哪招）、有沒有任務進度條 | J | 已解（#303，11/7）：崛起、彈跳蜜蜂維持 standalone，一片歌手改 ability |
| V3 | 命定武器等 24 張的翻譯過時 | wiki 英文改了，12 種語言的翻譯全部失效，非英文頁退回 Riot 一句話卡面；崛起、一片歌手沒有翻譯 | 在 Mini 抓新 wiki → 草稿 → `scripts/augment_wiki_translations.py check-draft` → `import-draft`。過時名單：`status` 指令（2026-11-07：ARAM_Firebrand、ARAM_ImTheJuggernaut、ARAM_InfernoTriggered、ARAM_JeweledGauntlet、ARAM_LightemUp、ARAM_Vulnerability、ArmoredImpact、BEES、BigShot、BrassBlast、CrimsonCobalt、DarkWind、GetJinxed、JeweledBracelet、Quest_UltraHydra、SoulEater、SquishySlappyGrab、TakeemDownDownDown、TheBoomAndTheBass、ThirdTimesTheHarm、TitansPulse、TrustyWeapon、Upgrade_Stormsurge、WeaponOfDestiny） | M | 已解（#303，11/7）：12 語系 241 條全部最新 |
| V4 | 藍寶小蜜蜂指南數字過時 | `src/content/guides/rumble-bees-combo.ts` 還寫「75 到 200」，26.22 已改 75-140、蜂巢飛行 1.1 秒；文中「約 300」的估算也要重算 | 照 [RIOT] 26.22 改數字，重算估算 | R（已有）→ 高玩專區串 | 開放，可直接做 |
| V5 | 26.23 新卡說明與新主秀 | PBE 11/11：4 張新卡有說明、4 個新主秀（§3 26.23） | Riot 26.23 版本說明確認上線內容 | R | 等 11/18 |
| V6 | 拍拍鼓勵是否被關 | 站上還標「正式服可用」，計畫頁會推薦它 | 26.22 ARAMKit（11/6）沒有它的列；Mini 讀正式服 KIWI 池；Jason 只要看到一次就截圖（看到一次 = 還在池裡） | J、M、AK | 已解（11/11）：正式服 kiwi.bin 雖列入但站上已標停用，PBE 26.23 池子已無此卡 |
| V7 | 36 張「正式服可用」但 ARAMKit 26.22 沒有列 | 可能不在池子裡卻還顯示在站上 | Mini 讀正式服 26.22 KIWI 清單逐張對；等 ARAMKit 下一次發布再比。名單（2026-11-07）：Spirit Bomb、Forged By The Master、Tooth Fairy、Yowch, My Coins!、Endless Decimation、Shark Bait、Nature is Healing、Hellbent、Shark Tempest、Snowblast、Surge Field、Devil on Your Shoulder、Guilty Pleasure、Orbital Laser、Pat On The Back、Perseverance、Quantum Computing、Slow Cooker、Squishy Slappy Grab、Upgrade Mikael's Blessing、Fully Automated、ReEnergize、Snap Back、Virtuous Cycle、Dust To Diamonds、Do or Die、Don't Stop Cleavin'、Doran's Biggest Fan、Drink Up、Time Warp: Heartsteel、Haste Makes Waste、Stabby Stabby、Upgrade: Deathfire Grasp、Upgrade: Innervating Locket、Upgrade: Zz'Rot Portal、Reload | M、AK | 開放；增幅池串負責 |
| V8 | 增幅勝率禁令是否涵蓋大混戰 | 涵蓋的話，站上和 overlay 的增幅勝率都要拿掉才過得了審 | Developer Portal 登記時直接問 | J | 開放；等 Jason 決定由哪條串負責 |
| V9 | 隊友實力分能不能過審 | Riot 禁 MMR/ELO 計算器 | 同 V8，一起問 | J | 開放 |
| V10 | 「紅溫」的意思 | 指南和短影音要用 | Jason 回一句 | J | 開放 |
| V11 | 一片歌手 + 土司和奶油 | 創作者說還能減冷卻，卡面文字說不行 | 拿到一片歌手時，對照拿土司和奶油前後那招的冷卻數字，截圖 | J、RP | 開放 |
| V12 | 佇列 2400 是否還會出現 | 只認一個 ID 會讓 overlay 整個不動 | overlay 診斷面板每場記一下佇列 ID | J | 開放 |
| V13 | `playerAugment1-6` 順序 = 選的順序？ | 分階段統計要靠這個 | 自己的對局進來後（V1）看多場；或 Jason 記下自己的選卡順序對照戰績 | J、M | 開放，等 V1 |
| V14 | 每一輪出各稀有度的機率 | 機率模型目前是估的 | 自己的對局累積（V1） | M | 開放，等 V1 |
| V15 | `GAME_MECHANICS.md` §4、§5 過時 | 抽卡不是平均分布 | 改寫或標成歷史 | M | 開放，低優先 |
| V16 | 主秀是否兩隊共用 | 影響主秀相關增幅的評分 | 有主秀的場次截圖兩隊的主秀標示 | J、RP | 開放 |
| V17 | No Mana, No Problem 該標 26.21 還是 26.22 | 26.21 ARAMKit 沒有列，26.22 有 1,188,914 場 [ARAMKIT 11/6] | 有無 26.21 正式服畫面；或照 Riot 公告維持 26.21 | J 決定 | 開放 |
| V18 | 創作者影片片段 | 2 個 Varus 片段待看、15 個 26.21 回放打不開 | 見短影音串 | J | 短影音串負責 |
| V19 | 史萊姆時間的傷害與回血數字 | PBE DataValues 沒有這兩個數字，卡面無法完整翻譯 | 11/18 正式服 CDragon 或 Riot 說明 | M | 開放；等 26.23 |
| V20 | 「樂團爭霸戰」字串用途 | PBE 新增，可能是新活動或新主秀 | 11/18 後看正式服字串與畫面 | M、J | 開放 |
| V21 | 22 張站上「可用」卻不在正式服 AugmentList（ARAMKit 26.22 都 0 場） | 可能多算可用卡（例 7001-7010 系列、Virtuous Cycle、Fully Automated） | 對照 26.23 ARAMKit 與池子清單；kiwi_jade 清單用途待查 | M、AK | 開放；增幅池串 |
| V22 | 寶石手鍊 + 寶石手套的大招暴傷是相乘還是相加（creator lead 6aec39a100000000160121da 0:11） | 創作者說相乘（凱特琳大招約 4 倍以上），wiki 寫加法：100% + 2 ×（45% + 額外暴傷）；影響寶石兩張卡的評分與指南數字 | 自訂遊戲：凱特琳只出無盡，拿寶石手鍊（再加寶石手套），對同一木樁放大，暴擊 ÷ 未暴擊：只拿手鍊應為 1.75；兩張都拿，加法 2.5、相乘 3.06，對上哪個就是哪個公式 | J | 開放 |
| V23 | 雪球（標記）能不能觸發小蜜蜂（creator lead 6aeed79c000000001a026e06 0:11） | 卡面只寫「技能」命中；能的話任何帶雪球的英雄都多一個觸發方式（影片：烏迪爾覺醒 Q 後丟雪球） | 自訂遊戲：帶雪球、拿小蜜蜂，冷卻好時只用雪球打中英雄，看有沒有丟出蜂巢 | J | 開放 |
| V24 | 純粹 - 法師會不會把臨時或百分比攻速換成急速（creator lead 6af0342f000000001201d498 0:46） | 「居家辦公」組合（低音轟鳴 + 純粹、沉重王冠 + 純粹）全靠這點 | 自訂遊戲：拿純粹 + 低音轟鳴，放技能前後看屬性面板的技能急速；沉重王冠疊層前後同樣比對 | J | 開放 |
| V25 | 彈跳蜜蜂任務做滿後一下普攻幾倍傷害（creator lead 6af41f51000000002b0024e2 0:21） | 影片說約 11 倍；舊 wiki（每次 100%）推算 1 + 4 次彈跳 = 5 倍，2026-11-18 起 wiki 改寫每次 60% = 3.4 倍；CDragon 沒這張卡的數值，影響評分與指南數字 | 自訂遊戲：伊澤瑞爾 18 級、三階任務做完，對 5 個擠在一起的敵方機器人放 W 後普攻一次：總傷害 ÷ 一般普攻傷害，5 = 舊 wiki、3.4 = 現行 wiki、11 = 影片 | J | 開放 |
| V26 | 伊澤瑞爾 Q 能不能觸發彈跳蜜蜂（creator lead 6af41f51000000002b0024e2 0:26） | 卡面只寫「下一次普攻」；能的話帶攻擊特效的技能都多一個觸發方式 | 自訂遊戲：放 W 後不普攻，只用 Q 打中前排，看有沒有蜜蜂彈到後排（1 次 = 能、0 次 = 不能） | J | 開放 |
| V27 | 打防禦塔能不能觸發彈跳蜜蜂（creator lead 6af41f51000000002b0024e2 0:36） | 卡面寫「從主目標」彈出，沒說塔算不算 | 和 V26 同一場：放技能後普攻敵方塔，塔下 700 內站一個敵方機器人，看有沒有蜜蜂 | J | 開放 |
| V28 | 大法師會不會減艾希 E 的充能計時（creator lead 6af6bec00000000026027d6b 0:23） | 影片說 E 3 級配大法師就能泉水循環放技能；E 3 級每放一次給別招減 21 秒已算出 | 自訂遊戲：艾希 E 3 級、拿大法師，泉水裡輪流放 E、W、R，數 60 秒內 R 放了幾次，並看 E 充能計時有沒有被減 | J | 開放 |
| V29 | 魔切變形時命定武器會不會轉到第 1 格（creator lead 6af96b01000000002b0056ad 0:38） | 影片的「先綁眼淚裝再轉」技巧；wiki 只寫烏莉特法帽的轉移規則 | 自訂遊戲：魔切放第 3 格、另一件傳說裝放第 1 格，魔切變形後拿一次擊殺，看哪件升級（第 1 格升 1 次 = 會轉） | J | 開放 |
| V30 | 命定灰燼的灼燒會不會把命定武器的 3 秒窗口拉到 6 秒（creator lead 6af96b01000000002b0056ad 0:58） | 影響命定武器疊層速度與出裝建議 | 自訂遊戲：帶命定灰燼，技能打一次敵方機器人後不再出手，讓隊友在第 5 秒擊殺：升級 1 次 = 灼燒算、0 次 = 不算 | J | 開放 |
| V31 | 大法師退的是基礎冷卻還是急速後的冷卻（creator lead y2E-C6-KRVs 2:56） | 艾克等高急速組合能不能接近無限放大招就看這點；V28 的 21 秒是按基礎算 | 自訂大混戰（任何英雄）：拿大法師、記下面板急速，另一招在冷卻時放一招，看那招冷卻少幾秒：急速 100、基礎 7 秒時 2.1 秒 = 基礎、1.05 秒 = 急速後 | J | 開放 |
| V32 | 回歸基本封住的大招還會不會被大法師抽中（creator lead y2E-C6-KRVs 15:32） | 決定回歸基本 + 大法師是不是好組合 | 自訂大混戰：拿這兩張，先讓 W、E 進冷卻，放 Q 30 次，數 W 或 E 被退還的比例：約 2/3 = 大招還算、全部 = 不算 | J | 開放 |
| V33 | 雷茲被動的「法強 → 最大魔力」算式（creator lead 6afab21c000000002b0043da 0:28） | 雙招連擊 + 因心成體 + 峽谷製造者 / 巫妖思維的循環只缺這一環；定下來就能算「循環增益」與後期法強，不必再測整套 | 訓練模式或自訂遊戲：1 級雷茲買藍水晶 + 無用大棒 + 爆裂魔杖（110 法強），讀面板最大魔力：666 = 每 100 法強 +10% 總魔力、633 = 只乘額外魔力、660 = 每滿 100 才跳 | J | 開放 |
| V34 | 命定灰燼的灼燒會不會延長命定武器的 3 秒判定（creator lead e3cpL_FY_Ac 1:08） | 影片說灼燒讓判定從 3 秒變 6 秒；Riot 說明只寫「過去 3 秒內受過你傷害」，灼燒每跳算不算沒寫 | 自訂大混戰：帶命定武器 + 命定灰燼，技能打敵方機器人一下就停手，4–5 秒後讓隊友擊殺，看升級數有沒有 +1（+1 = 灼燒算） | J | 開放 |
| V35 | 一轉就贏（ARAM_SpinToWin）哪些技能算「旋轉技能」 | Riot 資料沒有名單：kiwi.bin 條目只有數值與 RootSpell，Arena 的 map30.bin 條目也一樣，261 個英雄檔沒有旋轉標籤或只出現在選過這張卡的 25 位英雄身上的未解雜湊（2026-11-20 在 CDragon latest 查，雜湊以 SpinDamageAmp_Ult = {90a024ae} 驗過算法）；站上目前只標 Riot 技能說明寫到旋轉的 13 招（25 位中 11 位），另 14 位一招都沒標 | 自訂大混戰：拿到一轉就贏後，對木樁逐一只放 Q、W、E、R（被動能觸發的也試），每放一招看卡片上的「造成傷害」計數有沒有增加：增加 = 這招算、不動 = 不算。先測沒標到技能的 14 位（安比薩、劫、夜曲、拉姆斯、阿姆姆、阿璃、埃可尚、娜菲芮、賈克斯、雷尼克頓、雷玟、雷珂煞、赫克林、趙信），再抽查已標的 13 招 | J | 開放 |
| V36 | 沒有魔力也沒問題把裝備法力轉成 AP 後，大天使 / 熾天使的「敬畏」還讀不讀得到那些法力（creator lead 6afd5440000000001c031cf1 0:11） | 影片說一件熾天使給 180 AP，只有敬畏仍讀到 1000 法力（1%）時才成立；決定這張增幅配眼淚裝的實際 AP | 自訂大混戰、1 級、無 AP 符文：拿這張增幅、只買大天使之杖、不放技能，讀面板 AP：156.4 = 敬畏仍算、149.5 = 不算 | J | 開放 |
| V37 | 拿沒有魔力也沒問題後，大天使 / 低語之環的「法力湧流」還會不會累積並轉型（creator lead 6afd5440000000001c031cf1 0:11） | 影片的出裝直接用熾天使、冠冕的數字；不會轉型的話這套出裝的 AP 要重算 | 自訂大混戰：拿這張增幅、只買大天使之杖，對敵方英雄命中技能 40 次（36 次就該轉），看是否變成熾天使之擁 | J | 開放 |
| V38 | 純粹 - 法師的 10% 冷卻縮減和技能急速怎麼疊（creator lead 6afea6d50000000025013e11 0:24） | 影片說 310 急速 + 純粹 = 減 86% 冷卻；相乘只有 78%，提莫蘑菇、大招循環的節奏都看這點 | 自訂大混戰、提莫 1 級、不買攻速裝：拿純粹、把面板急速湊到 100，讀 Q（基礎 7 秒）冷卻：2.8 秒 = 相加、3.15 = 相乘、3.32 = 換成約 11 急速 | J | 開放 |
| V39 | 彈跳蜜蜂的蜜蜂算不算第 4 發子彈的暴擊（燼，creator lead 6afff74a000000002b03a98d 0:20） | 影片說燼第 4 發彈出的蜜蜂一樣痛；wiki 只寫「觸發那次普攻傷害的 60%」，暴擊算不算沒寫，決定燼和暴擊英雄拿這張的價值 | 自訂大混戰、燼不買暴擊裝：兩個滿血同護甲的敵方機器人站近，放 W 後用第 4 發打其中一個，蜜蜂傷害 ÷ 主目標傷害：0.6 = 含暴擊、0.4 = 不含（以 FourthShotDamageMult 1.5 算） | J | 開放 |
| V40 | 輕舞飛揚的跑速層數有沒有上限（creator lead 6b0143e3000000001b01ec62 0:36） | 影片說配搔癢怪獸一波小兵攻速疊上千；tooltip 寫無限疊，CDragon 有 MaxStack 100，上限決定這張卡在長團戰能疊多高 | 自訂大混戰：拿輕舞飛揚，對假人 5 秒內連續普攻累計 150 下以上，讀增益圖示層數：100 = 上限生效、150 = 無上限 | J | 開放 |
| V41 | 大法師退冷卻時，充能技（凱特琳 W 陷阱）用哪個「基礎冷卻」（creator lead fytzjy HTHWKB-Fyjc 2:46） | 影片說五個陷阱剛好刷回一次大招；用 0.5 秒施放冷卻算每次只退 0.15 秒，用充能時間算才可能刷大，結論適用所有充能技 | 自訂大混戰：凱特琳拿大法師、W 1 級，先讀 W 充能總秒數 T，放大後連放陷阱，退到大招時記跳掉秒數：≈ 0.3T = 用充能時間、≈ 0.15 秒 = 用施放冷卻 | J | 開放 |
| V42 | 大混戰版公理弧刃還有沒有擊殺退大招（Flux）（creator lead fytzjy diJHOZqTnAg 0:58） | 影片說牙仙子疊高後參與擊殺能退 100% 大招；226696 版說明只剩大招傷害 +20%，wiki 同段寫 Flux 已移除 | 自訂大混戰：只買公理弧刃（18 穿甲），放大後參與擊殺，讀大招冷卻退回比例：14.5% = 有 Flux、0 = 沒有 | J | 開放 |
| V43 | 塔姆體型變大（心之鋼）會不會讓 Q 距離變長（creator lead xianyanbao GsoniQSNkvM 0:47） | 影片說心之鋼越疊舌頭越長；我們的檔案沒有 Q 施放距離，心之鋼「巨人」只寫依總生命變大、沒有倍率，體型影不影響技能距離決定塔姆該不該硬出心之鋼 | 自訂大混戰：塔姆 Q 1 級，沒買心之鋼時退到 Q 剛好打不到敵方機器人處做記號；買心之鋼、總生命 4000 以上後站回記號放 Q 10 次：0 次打中 = 距離固定、10 次 = 隨體型變長 | J | 開放 |

### 已確認（從待驗移過來的放這裡，寫上怎麼確認的）

| # | 結論 | 怎麼確認 · 日期 |
| --- | --- | --- |
| — | 26.22 新卡只有 2 張（崛起、一片歌手），不是 6 張 | [RIOT] 26.22 公告 + [CDRAGON] PBE 比對，2026-11-03 |
