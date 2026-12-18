# 付費方案與廣告上線清單

**狀態**　CURRENT OPERATIONAL HANDOFF，2026-12-14。
[方案決策](../plans/2026-12-06-monetization-and-tiered-plans.md)的 M1–M6 已隨
[PR #599](https://github.com/jasonzoidclawd-rgb/wasfun.lol/pull/599) 合併。
合併紀錄只證明程式進了 `main`。正式環境的資料庫、收款設定、廣告收益與實際權益仍須分別核對。

**建議先暫緩新增收費。** 先處理下列政策、授權、文案及升級扣款問題。通過後優先驗證網頁 Member 的付款與權益。VIP 桌面功能尚未完成端到端驗收。現有廣告及贊助也要列入政策檢查。

## 1. 上線前的決策

| 項目 | 判斷依據與通過條件 |
| --- | --- |
| AdSense 站點審核 | [PR #640](https://github.com/jasonzoidclawd-rgb/wasfun.lol/pull/640) 記錄 2026-12-09 第三次未通過，當時未指出特定頁面。`/admin/vitals` 顯示網站審核狀態與查詢時間。到 [AdSense「網站」](https://support.google.com/adsense/answer/12170222) 確認原因、決定日期及 `ads.txt` 狀態。送審前逐類檢查[內容與版位](site-behavior-loop.md#which-pages-can-request-ads)。搜尋流量只影響索引例外，不會額外開放廣告。 |
| Riot | [一般政策](https://developer.riotgames.com/policies/general#_monetization)要求登記且狀態為 Approved 或 Acknowledged，保留免費層，收費內容須提供原創加值。核對登記範圍是否涵蓋目前網站、桌面版和新增功能。 |
| 增幅裝置勝率 | [League 政策](https://developer.riotgames.com/docs/lol#game-policy_examples-of-unapproved-use-cases)將網站、應用程式與 overlay 顯示增幅裝置勝率列為不予核准的用途。移到會員區或改用自家資料也無法解決。由 Jason 決定移除或調整顯示範圍，取得適用的審核結果。若採用 `WASFUN_AUGMENT_STATS=off`，須重建並用 `scripts/verify_kill_switch.py` 檢查，另驗桌面版。 |
| 資料來源 | [ARAMKit 條款](https://aramkit.com/en-US/terms)要求轉載署名並限制造成不合理負載的自動存取。[AramHex](https://github.com/czgreat/aramhex-data) 採 CC BY-NC 4.0。逐一核對主來源、補位來源和既有快照。未取得商用許可的來源須先排除。AramHex 補位已於 2026-12-18 依 Jason 決定在兩個 workflow 關閉，取得商用授權前不再開啟。切換流程見[資料合約](../pipeline/lane-contract.md#statistics-providers)。 |
| 對外承諾 | 對照 `src/i18n/locales.json` 逐檔查 `messages/<locale>.json`。13 個語系的 `terms.s3Body`、`privacy.s6Body` 已在 #717 改寫為 Paddle 或 Stripe；`memberPage` 的付款文案已於 2026-12-18 改為不提供應商名稱、不在未提供試用時承諾試用。Paddle 流程不提供程式設定的七天試用。`nav.donateNote` 同日改為「百科內容永遠免費」。另核對 `plans.features.overlayFull`。 |
| 升級扣款 | 在沙盒驗收[六種升級組合](../plans/2026-12-06-monetization-and-tiered-plans.md#vip-upgrade-blocker)。既有 Member 訂閱只能選相同週期的 VIP。先顯示本期差額與續訂金額，確認時重新查價。跨週期、通行證、取消或金額變動都不應扣款。確認後比對 Paddle [立即按比例計費](https://developer.paddle.com/api-reference/subscriptions/update-subscription/)的實際金額、續訂週期及權益。 |
| 會員價值 | 英雄頁仍公開部分分次選取資料及完整增幅裝置表。會員池依 [#684 的觀察資料規則](../agents/data-and-contracts.md#champion-pages)產生，無法保證抽到特定卡片。驗收時用未登入、免費、Member、VIP 和到期帳號對照實際差異。 |

## 2. 分開驗證每個開關

Mini 的主機設定在 `/etc/wasfun/web.env`。先查 `.env.production` 的公開預設與主機覆寫。修改 `NEXT_PUBLIC_*` 後要重建，單純重啟無法更新瀏覽器裡的值。下表供核對，請勿整批開啟。

| 功能 | 必要條件與常見誤判 |
| --- | --- |
| 方案頁 | `NEXT_PUBLIC_WASFUN_PLANS=on` 且 `WASFUN_PRICE_MEMBER_MONTHLY`、`WASFUN_PRICE_VIP_MONTHLY` 都有正數才顯示 `/plans`。`/plan` 是選英雄工具。關閉方案頁仍可能從 `/account` 進入結帳。 |
| Paddle 結帳 | `WASFUN_BILLING_PROVIDER=paddle`、`NEXT_PUBLIC_WASFUN_CHECKOUT=on`，以及第 3 節的必要設定。未指定 Paddle 會走既有 Stripe 路徑。`/membership` 會轉到 `/account`。 |
| 會員網頁 | `NEXT_PUBLIC_WASFUN_MEMBER_PICK` 和 `NEXT_PUBLIC_WASFUN_MEMBER_EXTRAS` 分別控制 Pick 與其他功能。`/api/member/*` 由伺服器驗權，另受統計開關控制。 |
| 桌面版 | `NEXT_PUBLIC_WASFUN_OVERLAY_DOWNLOAD` 控制頁面下載連結。`NEXT_PUBLIC_WASFUN_DEVICE_LINK` 控制 `/overlay` 綁定表單。下載可免登入，匿名上傳金鑰沒有 VIP 權益。先維持綁定關閉，待 Windows 和 macOS 都能取得代碼、綁定、啟用與到期降級。[桌面版現況](../handoffs/overlay-current-state.md#auth) |
| 贊助 | `NEXT_PUBLIC_WASFUN_DONATE` 預設開啟，設為 `off` 才隱藏。點擊贊助連結不代表入帳。 |

## 3. 先驗資料庫，再驗 Paddle 沙盒

1. **資料庫。** 在獨立測試環境確認既有 billing migrations 與
   `supabase/migrations/20261206_vip_tier_and_prepaid_codes.sql` 已套用。
   核對 `billing_subscriptions.plan_tier`、`vip` 和 `redeem_invite`。
   核對 Email OTP 的信件範本含 `{{ .Token }}`，確認寄件服務和實際收信。
   帳戶頁對 CN 或簡體中文優先顯示信箱驗證。英雄池、出裝、增幅裝置英雄清單與
   Advisor 的部分入口仍直接使用 Google 登入。逐個驗證能否登入並返回原頁。
2. **設定。** 核對 `NEXT_PUBLIC_SUPABASE_URL`、`NEXT_PUBLIC_SUPABASE_ANON_KEY`、
   `SUPABASE_SERVICE_ROLE_KEY`、`PADDLE_API_KEY`、`PADDLE_WEBHOOK_SECRET`、
   `NEXT_PUBLIC_PADDLE_CLIENT_TOKEN`。依 [Paddle 沙盒說明](https://developer.paddle.com/sdks/sandbox/)
   分開兩套帳號、價目、金鑰與通知目的地。`NEXT_PUBLIC_PADDLE_ENV=sandbox` 用於測試。
   只有明確設為 `production` 才選正式環境。不要把金鑰、兌換碼或個資貼進 PR。
3. **價格。** 確認 `WASFUN_PRICE_CURRENCY`。下表每格需對照顯示金額和實際商品，
   例如 `WASFUN_PRICE_MEMBER_MONTHLY` 對 `PADDLE_PRICE_MEMBER_MONTHLY`。
   `checkoutEnabled()` 要求 Member 月、年兩組都齊全。其他選項逐項檢查，
   缺少對應 ID 仍可能顯示價格，送出後才收到 `bad-interval`。

   | `WASFUN_PRICE_` 和 `PADDLE_PRICE_` 共用的後綴 | Member | VIP |
   | --- | --- | --- |
   | 月繳 | `MEMBER_MONTHLY` | `VIP_MONTHLY` |
   | 年繳 | `MEMBER_YEARLY` | `VIP_YEARLY` |
   | 單次 30 天，無自動續訂 | `MEMBER_PASS_30D` | `VIP_PASS_30D` |

4. **通知。** 在沙盒將 `subscription.*` 與 `transaction.completed` 送往測試站的
   `/api/billing/paddle-webhook`。用沙盒測月繳、年繳、升級、到期、取消、重送通知及通行證。
   核對交易、webhook 的 `result`、權益到期時間、`/api/me/plan` 和實際功能。
   HTTP 200 也可能是 `ignored` 或 `no-user`。通行證從事件時間起算 30 天，
   權益另加 `GRACE_HOURS` 的緩衝。退款與拒付後的處理需要另驗。
5. **市場。** `/plans` 依 `CF-IPCountry` 選擇呈現方式。CN 優先顯示兌換碼及已定價的
   30 天方案。RU、BY 隱藏購買按鈕。核對實際可用的付款方式、幣別、價格預覽和結帳總額，
   不以錢包圖示推定可付款。預付碼由 `scripts/mint_prepaid_codes.ts` 離線產生，
   明碼只印在 stderr，SQL 只存雜湊。發碼和兌換不可重複認列為銷售。

程式依據為 `src/lib/plans/config.ts`、`src/lib/billing/config.ts`、
`src/lib/billing/paddle-handlers.ts` 和 `src/components/plans/PlansStorefront.tsx`。

## 4. 驗收與回復

- **廣告。** `.env.production` 已設定廣告開關、發佈商和預設版位。建置需有
  `NEXT_PUBLIC_ADS_ENABLED=true`、`NEXT_PUBLIC_ADSENSE_CLIENT` 和
  `NEXT_PUBLIC_ADSENSE_SLOT=預設單元數字ID`。`NEXT_PUBLIC_ADSENSE_SLOTS`
  只覆寫個別版位，例如 `v3-home:1234567890,rail:2345678901`（示例）。
  核對 `public/ads.txt` 與[Google 同意管理要求](https://support.google.com/adsense/answer/13554116?hl=en)。
  EEA、英國、瑞士的個人化廣告需確認 Google 認證的 CMP。
- **分眾。** 免費訪客在 CN 且廣告設定完整時，先驗首頁 `v3-home` 和英雄頁
  `v3-champion`。再以 1199、1200 及 1760 CSS 像素寬度查看同一個上線中的增幅裝置頁。
  `v3-augment-mid` 在 1200 以上會隱藏，兩個側欄都不放站內推廣。
  沒有曝光的頁面不能拿來算點擊率。方案旗標關閉時連到 `/overlay`，
  開啟後連到 `/plans`，另驗語系與落地頁。Member、VIP 及權益查詢失敗時不應載入廣告。
  測試時不要點自己的廣告。
- **CN 桌面版。** 推廣連到 `/overlay` 時，先比對下載檔版本與
  [WeGame 偵測條件](../handoffs/overlay-current-state.md#client-discovery)。
  12 月 10 日發布的 0.3.20 早於 #693。測試 WeGame 前先在系統匣關閉商店匯入。
  用含 #693 的版本在 Windows 實機驗收啟動、卡片評級及商店清單是否維持原狀。
  中國大陸版用戶端不支援「道具組合」匯入及重排，不能列為當地賣點。
  將下載點擊、[同意分享後的首週紀錄](site-behavior-loop.md#windows-downloads-and-first-use)
  與付款分開記錄。國家取自上傳時最後一次可辨識的位置，尚未上傳的裝置可能缺值。
  不能拿 CN 筆數除以下載點擊數推算付費轉換率。
- **收款。** 只有 Jason 核准且上述條件通過才切換正式設定。若帳已扣、權益未到或金額錯誤，
  先停新結帳及升級，保留 webhook、訂閱管理和既有權益。重建後確認 `/account` 和
  `/plans` 都無法新增付款，逐筆對帳後再評估恢復。單獨隱藏 `/plans` 不足以停收。

## 5. 損益兩平與下一步

每月用[收益與成本核對表](site-behavior-loop.md#profitability)對一次帳。
`/admin/vitals` 的 Paddle 數字是完成交易的 `grand_total`，廣告是估算值。
缺少結算、退款、手續費或營運成本時，損益維持未知。

先驗 CN 桌面訪客能否從站內推廣完成下載與啟用。若推廣連到方案頁，則驗登入與結帳。
其他市場先比對各版位的填充、可見次數和實際收益。
每次只改一項，另看搜尋點擊與閱讀深度。
若付款與權益無法對上，或無法證明新增毛利足以抵銷流失的廣告與服務成本，先不擴大投放。
