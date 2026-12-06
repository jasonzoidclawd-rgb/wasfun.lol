# 付費方案與廣告上線清單（Jason 用）

日期 2026-12-06。對應 `docs/plans/2026-12-06-monetization-and-tiered-plans.md` 的 M1–M6（草稿 PR #599）。
這是待驗證的交接：照做前先對一次 repo 現況。順序不能換：**資料庫先，Paddle 後，旗標最後**。

## 0. 先決條件

- PR #599 已合併並部署到 Mini。
- Riot 政策風險自己知道：任何收費（含贊助）都要 Riot 註冊核可；網站顯示增幅裝置勝率本身就在 Riot 禁止範圍（記憶 2026-11-28）。這份清單不處理這件事。

## 1. Supabase（必須第一步）

1. 套用 `supabase/migrations/20261206_vip_tier_and_prepaid_codes.sql`（Supabase SQL Editor 貼上執行，或 `supabase db push`）。
   沒套就開 Paddle：webhook 會寫 `plan_tier` 欄位而失敗，付了錢拿不到權益。
2. Authentication → Email Templates → Magic Link：內文要有 `{{ .Token }}`，Email 驗證碼登入才收得到 6 位數碼（中國訪客的登入方式）。
3. 正式上線前在 Authentication → SMTP 設定自訂寄件（Supabase 內建寄件每小時只有幾封）。

## 2. Paddle 後台

1. Catalog → 建 6 個 Price：Member 月 / 年 / 30 天、VIP 月 / 年 / 30 天。30 天的兩個是 **one-time**（不續訂）。
2. Checkout → Payment methods：打開 Alipay、KakaoPay、Naver Pay、Apple Pay、Google Pay、PayPal（網站上的錢包標章只是提示，實際能付什麼由這裡決定）。
3. 各 Price 設 Country price overrides（土耳其、越南、巴西、墨西哥等低物價市場）。「Smart Pricing 自動換算」是否夠用 未驗證。
4. Developer Tools → Notifications：webhook 指到 `https://wasfun.lol/api/billing/paddle-webhook`，勾 subscription.* 與 transaction.completed，抄下 secret。
5. Developer Tools → Authentication：建 API key（伺服器用）與 client-side token（瀏覽器用）。
6. 先用 sandbox 走一次：買 Member 月、升 VIP、買 30 天通行證、在 /plans 兌換一組預付碼。這四條路徑目前只有程式測試，沒有任何真實付款驗證。

## 3. AdSense

1. 廣告 → 依單元 → 為每個版位建一個 Display 單元（至少 `v3-augment-mid`、`v3-home`、`v3-champion`、`rail`），抄下單元 ID。
2. 隱私權和訊息 → 啟用 Google 認證的 GDPR CMP（歐洲訪客必要）。
3. Auto ads 建議關閉（記憶 11/26 的建議，仍是你的決定）。

## 4. Mac mini `/etc/wasfun/web.env`

`NEXT_PUBLIC_*` 是建置時寫進網頁的，改完要重新部署（重跑一次 main 的部署），不是只重啟。

```
# 資料庫
SUPABASE_SERVICE_ROLE_KEY=（已有就不用動）

# 顯示價格（數字，不是 Paddle ID）
WASFUN_PRICE_CURRENCY=USD
WASFUN_PRICE_MEMBER_MONTHLY=
WASFUN_PRICE_MEMBER_YEARLY=
WASFUN_PRICE_VIP_MONTHLY=
WASFUN_PRICE_VIP_YEARLY=
WASFUN_PRICE_MEMBER_PASS_30D=
WASFUN_PRICE_VIP_PASS_30D=

# Paddle
WASFUN_BILLING_PROVIDER=paddle
PADDLE_API_KEY=
PADDLE_WEBHOOK_SECRET=
PADDLE_PRICE_MEMBER_MONTHLY=pri_...
PADDLE_PRICE_MEMBER_YEARLY=pri_...
PADDLE_PRICE_MEMBER_PASS_30D=pri_...
PADDLE_PRICE_VIP_MONTHLY=pri_...
PADDLE_PRICE_VIP_YEARLY=pri_...
PADDLE_PRICE_VIP_PASS_30D=pri_...
NEXT_PUBLIC_PADDLE_CLIENT_TOKEN=
NEXT_PUBLIC_PADDLE_ENV=sandbox   # 只有寫成 production 才會收真錢

# AdSense
NEXT_PUBLIC_ADSENSE_SLOTS=v3-augment-mid:單元ID,v3-home:單元ID,v3-champion:單元ID,rail:單元ID

# 旗標（只有你能開）
NEXT_PUBLIC_ADS_ENABLED=true
NEXT_PUBLIC_WASFUN_PLANS=on
NEXT_PUBLIC_WASFUN_CHECKOUT=on
NEXT_PUBLIC_WASFUN_MEMBER_PICK=on
NEXT_PUBLIC_WASFUN_MEMBER_EXTRAS=on
NEXT_PUBLIC_WASFUN_DEVICE_LINK=on
```

## 5. 開完之後看哪裡

- `/plans`：三張卡、月 / 年 / 30 天切換、兌換碼框。俄羅斯與白俄羅斯只顯示兌換碼。
- `/admin/vitals` → Revenue：Paddle 完成交易（只算 production）、廣告填充率、可見率、頁面 RPM、中國站內推廣點擊。
- 預付碼：`npx jiti scripts/mint_prepaid_codes.ts --kind vip --days 30 --count 20 > codes.sql`，SQL 從 stdout 貼到 Supabase，明碼在 stderr，資料庫只存 SHA-256。

## 6. 尚未做、要你決定的

- overlay 的 VIP 專屬模組（This game 自動紀錄、重抽機率、出裝推送、隊友卡、HUD 位置）目前**沒有鎖**：
  伺服器已在 `access.kind` 回傳 `vip`，overlay 端有 `overlayTier()` 可判斷，但鎖住會讓現有免費使用者在下一版失去功能，所以等你決定。
- 已登入免費使用者看到較長英雄清單（你 2026-10-28 的規則）與「最佳選擇回合」一句仍公開。
- 英雄頁的 ChampionPickStages 與各增幅裝置高分段欄位尚未移到 Member。
