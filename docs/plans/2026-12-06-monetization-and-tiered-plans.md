# Market-Segmented AdSense, Tiered Plans (`Free` / `Member` / `VIP`) & Paddle Regional Monetization — Claude Code Max Execution Spec

**Status:** CURRENT STANDING CONTRACT, 2026-12-06 (owner decision 2026-12-06).
Supersedes the 2026-11-15 pause on extra AdSense optimization, `/plans`, `VIP`,
device linking, and Paddle checkout. Keeps the pause on short-video, BigQuery
expansion, and new languages; **freezes Stripe multi-tier expansion**.

---

## 1. Canonical Owner Decisions (In Force)

1. **Unpaused to live launch:** Build and wire the complete monetization stack
   through production launch readiness (flags, server gates, database
   migrations, Paddle webhooks, regional payment paths, AdSense market tuning,
   and `/admin/vitals` monetization telemetry).
2. **Three-tier product & data ladder (`Free` / `Member` / `VIP`):**
   - **`Free` (SEO Acquisition & Core Reference — 100% static & CDN-cached):**
     - Public `/augments/<slug>` and `/champions/<slug>` pages keep full
       Riot/Wiki mechanics, key points, verified interactions, patch history,
       global win rate / pick rate / tier letter, top-3 champion core builds,
       top-3 strong/weak champion previews, and up to 3 S-tier combo teasers per
       champion (`public/data/combos.json`).
     - Free basic `/pick` single-round lookup and basic `wasfun.app` overlay
       card letters.
     - **Sacred caching constraint:** Static pages MUST NEVER call Next.js
       `headers()` or `cookies()` at render time (doing so disables Cloudflare
       static HTML caching and hurts Googlebot crawl budget). Visitor plan and
       country are resolved client-side from `GET /api/me/plan`.
   - **`Member` (Ad-Free + Server-Gated Web Depth — `entitlement.kind in ('member', 'vip', 'trial')`):**
     - **Zero ads site-wide** (`AdSlot` renders nothing).
     - **Server-gated web depth** (fetched from authenticated `/api/member/*`
       routes protected by `requireActiveEntitlement()`, **never** bundled into
       `public/data/` or static HTML; enforced by
       `src/lib/__tests__/public-data-boundary.test.ts` and
       `scripts/verify_public_bundle_boundary.py`):
       1. **Full Champion × Augment Combos & Trap Combos:** `A`/`B`/`C` trap
          tiers, pair lift, and internal curated notes from
          `data/internal/combos.json` and `data/internal/champion-build-feed.json`.
       2. **Rank-Bracket Splits:** High-rank (`high`) vs all-rank (`all`) win
          rates and deltas on augment and champion pages (remove `high` rate
          numbers from public static HTML on `/augments/[slug]` and
          `/champions/[slug]`; show a compact Member teaser lock chip for Free
          visitors and hydrate real numbers for `Member`/`VIP` via
          `/api/member/augment-depth` and `/api/member/champion-depth`).
       3. **Pick-Round Win-Rate Curves & Full Champion Matrix:** Round 1 / 2 /
          3 / 4 win-rate breakdown (`rounds`) and full qualifying champion list
          beyond the free top-3/bottom-3 preview.
       4. **Interactive Web Extras:** Multi-round `This game` Pick tracker,
          reroll odds, Pandora's Box graded for held augments, Following with
          patch-drift alerts, and saved match history.
   - **`VIP` (Full Desktop Overlay + Everything in Member — `entitlement.kind = 'vip'`):**
     - Includes 100% of `Member` web benefits (`ad-free` + full server-gated web
       depth).
     - Grants `vip` desktop lease on linked devices (`devices` table + `/account`
       device-link code) unlocking full `wasfun.app` features: live LCU
       auto-logging, real-time reroll probability bar, dynamic item-set / build
       order sync, teammate synergy/contribution view, and overlay layout
       controls.
3. **Billing provider rule (`Paddle` only; freeze `Stripe`):**
   - Seller is based in Taiwan (`Stripe` does not open Taiwan accounts; `Paddle`
     is Merchant of Record, handles global VAT/GST, and settles to Taiwan).
   - All new multi-tier (`member` / `vip`), upgrade/downgrade proration,
     one-time pass, and regional payment work targets **`Paddle` exclusively**
     (`src/lib/billing/paddle.ts`, `src/lib/billing/paddle-handlers.ts`).
   - Do **not** delete existing `Stripe` files or break existing `Stripe` tests,
     and do **not** spend engineering work adding `VIP` or regional tiers to
     `Stripe`.
4. **Market-by-market monetization & payment segregation:**
   - Every market is monetized according to its measured traffic share, device
     mix, AdSense reachability/eCPM, and local payment habits (Section 2).

---

## 2. Measured Country Traffic & Market Monetization Matrix

### 2.1 Measured Baseline (Clarity + Search Console, Dec 2026, Verified Repo Artifacts)

- **Device mix (Clarity 24h snapshot, 2026-12-02):** **78.9% PC** (`86 / 109`
  sessions) vs **21.1% Mobile** (`23 / 109` sessions). Desktop and laptop
  viewports (`1024px–1920px+`) are the primary monetization surface.
- **Geographic traffic & search demand:**
  - **Mainland China (`CN` / `zh-CN`):** `48 / 109` Clarity sessions (**44.0%**,
    #1 live traffic market, driven by Bing + direct; top landing pages
    `/zh-CN/overlay`, `/zh-CN`, `/zh-CN/augments/weapon-of-destiny`).
  - **South Korea (`KR` / `ko`):** **#1 Google Search market** (`109` clicks,
    `5,997` impressions, mean pos `7.6` over 28d; `23 / 109` Clarity sessions =
    **21.1%**).
  - **Taiwan & Hong Kong (`TW` / `HK`, `zh-TW`):** **#2 Google Search clicks**
    (`44 + 8 = 52` clicks, `1,523` impressions, pos `7.0–8.1`).
  - **North America (`US` / `CA`, `en`):** `28` clicks, **`3,905` impressions**
    (#2 search impression pool, pos `10.4` — highest AdSense RPM upside as
    rankings climb).
  - **Europe & Japan (`FR`, `DE`, `PL`, `GB`, `JP`):** steady search + AI-referral
    (`chatgpt.com`) sessions; high eCPM; EEA/UK/CH subject to GDPR TCF v2.2.
  - **Emerging PPP Markets (`TR`, `VN`, `BR`, `ES`/LATAM):** `TR` `932` GSC
    impressions, `VN` `313`, `BR` `472`; low AdSense eCPM, strong LoL player
    bases sensitive to USD subscription pricing.
  - **Sanctioned Rail Market (`RU`):** `174` GSC impressions; international card
    networks & Paddle checkout reject `RU` billing cards.

### 2.2 Market Segregation Rules (Ads + Auth + Payments)

| Market Group | ISO Countries (`CF-IPCountry`) | AdSense Strategy (`src/lib/ads/market-policy.ts`) | Auth & Payment Rails |
| --- | --- | --- | --- |
| **M-CN (GFW / Direct Conversion)** | `CN` | **Suppress AdSense completely** (`pagead2.googlesyndication.com` is blocked in `CN`; loading it stalls sockets and yields `$0`). Render zero-CLS **House Conversion Card** (`VIP Overlay` / `Member Depth`) in primary slot. | **Email OTP Sign-In** prioritized over Google OAuth (blocked in `CN`). Payments: **(1) Paddle Alipay (`支付宝`)** (`month`/`year` + **One-Time 30d/90d Pass**) + **(2) SHA-256 Prepaid Redeem Codes** (`member` / `vip` 30d/90d/365d keys). |
| **M-TIER1 (High eCPM + Card/Wallet)** | `US`, `CA`, `TW`, `HK`, `JP`, `SG`, `AU`, `NZ` | **Full High-Viewability AdSense:** Desktop sticky `rail` (`≥1760px`), `rail-augment` (`1200–1759px`), new `v3-augment-mid` (`<1200px` after first-screen answers), plus per-placement AdSense unit IDs & `400px` lazy rootMargin so Active View stays `>65%`. | Google OAuth + Email OTP. **Paddle Overlay Checkout** in automatic local currency (`USD`, `CAD`, `TWD`, `HKD`, `JPY`) with Cards, Apple Pay, Google Pay, PayPal. |
| **M-KR (#1 Search Market)** | `KR` | **Full High-Viewability AdSense** (no GDPR gate; high gaming RPM on PC + mobile). | Google OAuth + Email OTP. **Paddle Overlay Checkout in `KRW`** with **KakaoPay, Naver Pay, Samsung Pay, Korean local cards** enabled in Paddle portal, plus One-Time 30d Pass option. |
| **M-EEA (GDPR / TCF Consent)** | EEA (`DE`, `FR`, `PL`, `ES`, …) + `GB`, `CH` | Load AdSense strictly with Google certified TCF v2.2 CMP; observe `data-ad-status="unfilled"` and collapse unconsented/unfilled slots immediately so pages never hold dead boxes. | Google OAuth + Email OTP. **Paddle Overlay Checkout** in `EUR` / `PLN` / `GBP` with Cards, PayPal, Apple Pay, Google Pay, **iDEAL, Bancontact, BLIK**. |
| **M-PPP (Emerging / Cash-First)** | `TR`, `VN`, `BR`, `MX`, `AR`, `CO`, `CL`, `PE`, `PH`, `ID`, `TH` | **Smart-Pricing Protected AdSense:** Serve **high-viewability primary slots only** (`rail`, `rail-augment`, `v3-augment-mid`, `v3-champion`, `v3-home`); skip low-CTR bottom/deep-list slots (`v3-augments-low`, `v3-tier-list-mid-2`, `v3-augment` footer) so low-eCPM/low-CTR tail impressions do not depress domain-wide AdSense Smart Pricing. | Google OAuth + Email OTP. **Paddle Country Price Overrides (PPP)** (`TRY`, `BRL`, `MXN`, USD-PPP) + **One-Time 30d / 90d Non-Recurring Pass** + Prepaid Redeem Codes. |
| **M-SANCTIONED** | `RU`, `BY` | Primary-only display slots where AdSense serves; collapse immediately if unfilled. | **Hide Paddle checkout buttons** (cards rejected by Paddle compliance); show **Redeem Code** activation box only, never a broken checkout modal. |

---

## 3. Claude Code Max Autonomous Execution Plan (Phases M1 → M6)

### Operating Rules for Claude Code Max

1. **Workflow:** Run in `/poteto-mode` (`CLAUDE.md`). Execute Phases **M1 → M6**
   in order as **separate atomic Draft PRs** (`claude/monetize-m1-*` through
   `claude/monetize-m6-*`). Never push to `main` and never merge (`AGENTS.md`).
   If the previous phase's PR has not merged to `main` yet, stack the next
   branch on the previous branch and set `--base` accordingly (pstack
   `Autopilot-stack`), or rebase onto `origin/main` once merged.
2. **Red test first:** Every phase MUST begin by writing its failing Vitest /
   Python unit test, running it to confirm **RED**, then implementing the
   smallest clean code to turn it **GREEN**.
3. **13-locale & formatting invariants:**
   - Every user-facing string goes into all 13 `messages/<locale>.json` files
     (`i18n-messages.test.ts`), respecting `riot-mode-terms.test.ts` (`增幅裝置`
     in `zh-TW`, `强化符文` in `zh-CN`, `Aprimoramento` in `pt-BR`,
     `аугментация` in `ru`, `eklenti` in `tr`; no forbidden `Mayhem` in `ja`,
     `ko`, `es`, `pt-BR`, `ru`, `tr`).
   - Never use `.toFixed()` in `src/` (`formatDecimal` or `Intl.NumberFormat`).
   - Never use the retired brand name (`brand-identity.test.ts`).
   - Stage explicit file paths only (`git add <paths>`).
4. **Verification gates per PR:**
   ```bash
   npm test
   npx eslint src scripts
   npx tsc -p tsconfig.build.json --noEmit
   npm run build
   python3 scripts/verify_public_bundle_boundary.py
   python3 scripts/lint_rendered_html.py
   ```
   (Plus `(cd overlay && npm run build)` when `overlay/` is touched in M6.)

---

### Phase M1 — Entitlement `vip` Tier, Prepaid `vip` Codes, Geo Context & Email OTP Auth

- **Branch:** `claude/monetize-m1-vip-entitlements-geo-auth`
- **Goal:** Establish the database, entitlement, geo-detection, and CN-compatible
  authentication foundation without touching static page cacheability.
- **Files to create / modify:**
  1. `supabase/migrations/20261206_vip_tier_and_prepaid_codes.sql`:
     - Update `entitlements_kind_check` on `public.entitlements`:
       `check (kind in ('member', 'vip', 'trial', 'overlay_tester'))`.
     - Update `invite_codes_kind_check` on `public.invite_codes`:
       `check (kind in ('member', 'vip', 'trial', 'overlay_tester'))`.
     - Add `plan_tier text check (plan_tier in ('member', 'vip'))` to
       `public.billing_subscriptions` (nullable, default `'member'` for existing
       rows).
     - Update `public.redeem_invite(p_code_hash text, p_device_id uuid default null)`
       so `v_invite.kind = 'vip'` inserts an active `'vip'` entitlement for
       `member_duration_days` (same atomic `for update` lock and
       `invite_redemptions` audit row as `'member'`). Keep `revoke execute ... from public; grant execute ... to authenticated;` (`definer-view-and-rpc-grants.test.ts`).
  2. `src/lib/entitlements/core.ts`:
     - `export type EntitlementKind = "vip" | "member" | "trial" | "overlay_tester";`
     - `ENTITLEMENT_PRIORITY: EntitlementKind[] = ["vip", "member", "trial", "overlay_tester"];`
     - `pickActiveMemberEntitlement`: allow `["vip", "member", "trial"]`.
     - Add `pickActiveVipEntitlement(rows, now)`: allow `["vip"]`.
     - `pickActiveOverlayDownloadEntitlement`: allow `["vip", "member", "overlay_tester"]`.
  3. `src/lib/plans/plan.ts`:
     - `planFromEntitlement("vip") === "vip"`, `"member" | "trial" => "member"`,
       else `"free"`.
  4. `src/lib/geo/country.ts` + `src/app/api/me/plan/route.ts` + `src/lib/plans/usePlan.ts`:
     - Extract two-letter ISO country code from request headers (`cf-ipcountry`,
       fallback `x-vercel-ip-country`, validated against `/^[A-Z]{2}$/`, ignoring
       `"XX"` / `"T1"`).
     - Return `{ plan, signedIn, country }` from `GET /api/me/plan` (`private, no-store`).
     - Expose `useCountry(): string | null` from `src/lib/plans/usePlan.ts` fed
       by the same `/api/me/plan` fetch (zero extra network requests, zero
       `headers()` calls on static pages).
  5. `src/components/auth/EmailOtpSignIn.tsx` + wire into `/account`,
     `/membership`, and `/plans`:
     - Passwordless Email 6-digit OTP (`supabase.auth.signInWithOtp({ email })`
       + `supabase.auth.verifyOtp({ email, token, type: "email" })`) alongside
       `GoogleSignInButton`.
     - When `country === "CN"` or `locale === "zh-CN"`, render Email OTP first
       and show Google Sign-In secondary (since Google OAuth is unreachable in
       `CN` without a proxy).
  6. `scripts/mint_prepaid_codes.ts`:
     - Offline CLI (`npx jiti scripts/mint_prepaid_codes.ts --kind vip --days 30 --count 20`)
       that prints plaintext codes `WASFUN-VIP-XXXX-XXXX` to stdout once and
       outputs parameterized SQL `insert into public.invite_codes (code_hash, kind, member_duration_days, max_redemptions)`
       using `hashInviteCode` (`sha256`), never storing plaintext in git or DB.
- **Red tests first:**
  - `src/lib/__tests__/vip-entitlements-and-geo.test.ts`:
    - `pickActiveEntitlement` prefers `vip` over `member` and `trial`; expired
      `vip` falls back to active `member`.
    - `planFromEntitlement("vip")` returns `"vip"`.
    - `GET /api/me/plan` returns normalized `country` from `cf-ipcountry` and
      `null` for `"XX"` or missing header.
    - Migration SQL passes `definer-view-and-rpc-grants.test.ts` invariants.

---

### Phase M2 — Market-Segmented AdSense Optimization, `CN` House Promo & Ad Yield Vitals

- **Branch:** `claude/monetize-m2-market-adsense`
- **Goal:** Maximize AdSense viewability and RPM in Tier-1/KR/TW/EEA markets,
  stop rendering dead AdSense boxes in `CN`, protect domain Smart Pricing in
  low-eCPM markets, and close the loop in `/admin/vitals`.
- **Files to create / modify:**
  1. `src/lib/ads/market-policy.ts`:
     - Pure classifier `adPolicyForMarket(country: string | null, locale: string)`:
       - `mode: "house-only"` when `country === "CN"` (never load
         `adsbygoogle.js` in Mainland China).
       - `mode: "primary-only"` for `M-PPP` & `M-SANCTIONED` (`TR`, `VN`, `BR`,
         `MX`, `AR`, `CO`, `CL`, `PE`, `PH`, `ID`, `TH`, `RU`, `BY`): allows
         high-viewability primary slots (`rail`, `rail-augment`,
         `v3-augment-mid`, `v3-home`, `home-plans`, `v3-champion`,
         `v3-champions`, `v3-augments`, `v3-tier-list`, `v3-patch-notes`) and
         suppresses low-CTR deep/footer slots (`v3-augment`, `v3-augments-mid`,
         `v3-augments-low`, `v3-champion-stats`, `v3-champion-pool`,
         `v3-tier-list-mid-1`, `v3-tier-list-mid-2`, `patch-notes-end`).
       - `mode: "full"` for `M-TIER1`, `M-KR`, `M-EEA`, and `null` (unknown
         country before `/api/me/plan` resolves — wait for `plan === "free"` as
         `AdSlot` already does!).
  2. `src/lib/ads/adsense.ts`:
     - Add `resolveAdUnitSlot(placement: string, env)`: reads optional
       `NEXT_PUBLIC_ADSENSE_SLOTS` (`placement:slotId,placement2:slotId2`) so
       each placement can carry its own AdSense ad unit ID for per-slot RPM
       reporting, falling back cleanly to `NEXT_PUBLIC_ADSENSE_SLOT`.
     - Add `"v3-augment-mid": "augment under 1200px: after first-screen answers, before Who should take it"`
       to `AD_PLACEMENTS`.
  3. `src/components/ads/AdSlot.tsx` & `src/components/ads/HousePromoSlot.tsx`:
     - **Viewport-gated lazy push (Active View boost):** Below-fold inline slots
       call `adsbygoogle.push({})` only once within `400px` of the viewport
       (`IntersectionObserver` with `rootMargin: "400px 0px"`), keeping Active
       View % high instead of firing unseen bottom-of-page ad requests on page
       load. Preserve the `offsetWidth` check (`ad-slots.test.ts`!).
     - **Unfilled / blocked collapse + telemetry:** Observe `ins.adsbygoogle`
       `data-ad-status` attribute (`"filled"` vs `"unfilled"`): emit closed-list
       GA4 events `ad_slot_filled` / `ad_slot_unfilled` (`{ slot: placement }`)
       in `src/lib/analytics.ts`, and collapse wrapper height when `"unfilled"`
       so EEA non-consent or unfilled auctions leave zero blank box.
     - **`CN` House Promo fallback:** When `adPolicyForMarket` returns
       `"house-only"` on primary slots (`v3-augment-mid`, `v3-champion`,
       `v3-home`), render `<HousePromoSlot />` promoting `VIP wasfun.app` /
       `Member` (localized in all 13 languages, linking to `/plans` or
       `/overlay` with `data-track="house_promo_click"`).
  4. `src/app/[locale]/augments/[slug]/page.tsx`:
     - Place `<div className="mt-8 xl:hidden"><V3AdSlot slot="v3-augment-mid" /></div>`
       between the top two-column answers grid and the full-width `Who should take it`
       section (only `<1200px` where `rail-augment` is hidden, so `<1200px`
       visitors see an ad right after reading the augment's effect/interactions
       instead of only at the bottom of the page).
  5. `src/lib/vitals/` (`behavior.ts` + `revenue.ts` + `page.tsx` + `site-changes.json`):
     - Track `ad_slot_viewable`, `ad_slot_filled`, `ad_slot_unfilled`, and
       `house_promo_click` in `/admin/vitals` (`Behavior` / `Revenue`), computing
       **effective Page RPM** (`adsenseRevenue / (freeViews / 1000)`) when
       AdSense revenue is connected.
     - Add ledger row `"market-aware adsense + augment-mid"` to
       `src/lib/vitals/site-changes.json`.
- **Red tests first:**
  - Update `src/lib/__tests__/ad-slots.test.ts` + new
    `src/lib/__tests__/ad-market-policy.test.ts`:
    - `AD_PLACEMENTS` matches every placed slot across `src/`.
    - `country = "CN"` never injects `pagead2.googlesyndication.com` and renders
      `HousePromoSlot` on primary placements.
    - `country = "TR"` (`primary-only`) renders `v3-augment-mid` and suppresses
      `v3-augments-low`.
    - Per-placement `NEXT_PUBLIC_ADSENSE_SLOTS` overrides `data-ad-slot` while
      falling back to `NEXT_PUBLIC_ADSENSE_SLOT`.

---

### Phase M3 — Three-Tier Data Ladder Migration (Server-Gated `Member` Web Depth)

- **Branch:** `claude/monetize-m3-member-web-depth`
- **Goal:** Move high-depth analytical surfaces (`full combos + C-tier traps`,
  `high-rank bracket splits`, `pick-round win-rate curves`, and `full champion × augment rows`)
  behind `requireActiveEntitlement()` (`member` / `vip` / `trial`) while keeping
  all public SEO text, global WR/PR/tier letters, top-3 builds, and ≤3 S-tier
  combo teasers 100% intact for Googlebot and Free users.
- **Files to create / modify:**
  1. `src/app/api/member/augment-depth/[slug]/route.ts` (`private, no-store`):
     - Calls `requireActiveEntitlement()`; returns `401` / `403` when not an
       active `member`, `vip`, or `trial`.
     - Returns server-computed depth from `data/internal/`:
       - `highRank`: `{ wr: number; allWr: number; delta: number } | null`
       - `rounds`: `{ pick: number; wr: number | null; games?: undefined }[]`
         (rates rounded to 1 decimal, never raw game counts unless permitted by
         `lint_rendered_html.py` rules)
       - `fullChampions`: `{ best: Row[]; worst: Row[] }` (all qualifying
         champions beyond the free top-3/bottom-3 preview)
       - `trapAndSynergyCombos`: `{ slug: string; tier: "S" | "A" | "B" | "C" }[]`
  2. `src/app/api/member/champion-depth/[slug]/route.ts` (`private, no-store`):
     - Calls `requireActiveEntitlement()`; returns full combos (including
       `A`/`B`/`C` trap augments from `data/internal/combos.json`), high-rank
       bracket augment deltas, and round-by-round augment curves for that
       champion.
  3. `src/app/[locale]/augments/[slug]/page.tsx` & `src/components/augments/MemberAugmentDepth.tsx`:
     - Remove `high` (`perfHigh`) and multi-bar `rounds` / expanded champion
       rows from the public static HTML payload of `/augments/[slug]` (keep
       global `wr`, `pr`, `tier`, `key-points`, `effect`, `interactions`,
       `who` top-3/bottom-3 summary sentence, `whoBuilds` top-3 builds, and FAQ
       untouched so SEO quality stays 100% intact!).
     - Render `<MemberAugmentDepth slug={augment.slug} />`:
       - When `usePlan()` is `"member"` or `"vip"`, fetches
         `/api/member/augment-depth/${slug}` and renders High-Rank WR delta,
         Pick-Round (Round 1–4) win-rate curve, Full Champion table, and Trap
         combos.
       - When `usePlan()` is `"free"`, renders a concise, Broadcast-styled
         **Member Depth Preview Card** showing what `Member` unlocks (High-Rank
         splits, Pick-Round curves, Trap combos, Ad-Free) with a localized CTA
         to `/plans` (`data-track-section="member-upsell"`).
  4. `src/components/champions/` (`ChampionOverview.tsx` / combos panel, respecting `champion-overview-prototype.test.ts`!):
     - Keep the canonical Champion Overview layout and its ≤3 S-tier combo
       teasers intact (`champion-overview-prototype.test.ts` must stay green!).
     - Add `<MemberChampionDepth slug={champion.slug} />` fetching
       `/api/member/champion-depth/${slug}` for `Member`/`VIP` to unlock full
       `S`/`A`/`B`/`C` combos & trap warnings + high-rank bracket splits, with a
       compact `/plans` upsell CTA for Free users.
- **Red tests first:**
  - `src/lib/__tests__/member-depth-ladder.test.ts`:
    - Unauthenticated and `free` requests to `/api/member/augment-depth/[slug]`
      and `/api/member/champion-depth/[slug]` return `401` / `403` with zero
      data payload.
    - Active `member`, `vip`, and `trial` entitlements receive `200` with
      `Cache-Control: private, no-store`.
    - Static HTML / `public/data/*` still passes `public-data-boundary.test.ts`
      and `champion-overview-prototype.test.ts` with zero leaks.
    - Respects `WASFUN_AUGMENT_STATS=off` kill switch (`augmentStatsEnabled()`
      returns `404` / empty stats on member depth routes too, per `AGENTS.md`
      Hard Rules!).

---

### Phase M4 — Paddle Multi-Tier (`Member` + `VIP`), One-Time Passes & Prorated Upgrades

- **Branch:** `claude/monetize-m4-paddle-tiered-billing`
- **Goal:** Upgrade `Paddle` billing (`src/lib/billing/paddle.ts`,
  `paddle-handlers.ts`, `sync.ts`) from single-tier `member` to full 2-paid-tier
  (`member` + `vip`), recurring (`month` / `year`) + non-recurring **One-Time
  30-Day Pass** (`pass_30d` for `CN`/`KR`/`PPP` cash/Alipay buyers), plus
  in-place `Member → VIP` prorated upgrades. **Leave `Stripe` untouched.**
- **Environment contract (all configuration, zero hardcoded prices):**
  ```bash
  WASFUN_BILLING_PROVIDER=paddle
  NEXT_PUBLIC_WASFUN_PLANS=on
  NEXT_PUBLIC_WASFUN_CHECKOUT=on
  NEXT_PUBLIC_PADDLE_ENV=production          # or sandbox
  NEXT_PUBLIC_PADDLE_CLIENT_TOKEN=live_...
  PADDLE_API_KEY=pdl_live_apikey_...
  PADDLE_WEBHOOK_SECRET=pdl_ntfset_...
  # Recurring prices (Paddle Country Price Overrides handle TWD/KRW/EUR/TRY/BRL PPP on these same IDs)
  PADDLE_PRICE_MEMBER_MONTHLY=pri_...
  PADDLE_PRICE_MEMBER_YEARLY=pri_...
  PADDLE_PRICE_VIP_MONTHLY=pri_...
  PADDLE_PRICE_VIP_YEARLY=pri_...
  # Optional one-time 30-day non-recurring passes (Alipay / KakaoPay / PPP friendly)
  PADDLE_PRICE_MEMBER_PASS_30D=pri_...
  PADDLE_PRICE_VIP_PASS_30D=pri_...
  # Fallback display prices before Paddle.PricePreview resolves localized buyer currency
  WASFUN_PRICE_CURRENCY=USD
  WASFUN_PRICE_MEMBER_MONTHLY=3.99
  WASFUN_PRICE_MEMBER_YEARLY=29.99
  WASFUN_PRICE_VIP_MONTHLY=6.99
  WASFUN_PRICE_VIP_YEARLY=49.99
  WASFUN_PRICE_MEMBER_PASS_30D=4.99
  WASFUN_PRICE_VIP_PASS_30D=7.99
  ```
- **Files to create / modify:**
  1. `src/lib/billing/paddle.ts`:
     - Extend `PaddleConfig.prices` to map `{ member: { month, year, pass30d }, vip: { month, year, pass30d } }`
       (keep backward-compatible accessor if only `member` is set in existing
       unit tests!).
     - Add `paddleTierAndInterval(priceId, cfg): { tier: "member" | "vip"; interval: "month" | "year" | "pass30d" } | null`.
     - Add `upgradePaddleSubscription(cfg, subscriptionId, newPriceId)` calling
       `PATCH /subscriptions/{id}` with
       `{ items: [{ price_id: newPriceId, quantity: 1 }], proration_billing_mode: "prorated_immediately" }`.
  2. `src/lib/billing/sync.ts` & `src/lib/billing/deps.ts`:
     - Add optional `tier?: "member" | "vip"` to `SubscriptionSnapshot` and
       `EntitlementTarget` (`default: "member"` so every existing Stripe test
       passes unchanged!).
     - Update `applyEntitlement` in `deps.ts` so a subscription's `entitlements`
       row sets `kind = target.tier ?? 'member'` (and updates `kind` from
       `'member'` to `'vip'` atomically when a user upgrades their subscription!).
     - Support one-time `transaction.completed` (`pass30d` where
       `txn.subscription_id` is `null` and `txn.items[0].price.id` matches
       `pass30d`): grant a bounded `'member'` or `'vip'` entitlement row keyed by
       `billing_subscription_id = txn.id` with
       `expiresAt = eventAt + 30 days + GRACE_HOURS`!
  3. `src/lib/billing/paddle-handlers.ts` & `src/app/api/billing/upgrade/route.ts`:
     - Update `POST /api/billing/checkout` body to accept
       `{ tier: "member" | "vip", interval: "month" | "year" | "pass30d", locale }`.
     - If a signed-in `'member'` requests `tier: "vip"` while holding an active
       recurring Paddle subscription, route `POST /api/billing/upgrade` previews
       or executes `upgradePaddleSubscription` (`prorated_immediately`); if they
       already hold `'vip'`, return `409 already-vip`.
- **Red tests first:**
  - `src/lib/__tests__/paddle-tiered-billing.test.ts`:
    - `Member` monthly/yearly and `VIP` monthly/yearly webhooks grant `'member'`
      and `'vip'` entitlements respectively, with out-of-order timestamp safety.
    - `Member → VIP` `subscription.updated` + `transaction.completed` upgrades
      the existing entitlement row's `kind` from `'member'` to `'vip'` without
      creating duplicate rows.
    - One-time `pass30d` `transaction.completed` (no `subscription_id`) grants
      exact `30d + 48h grace` access and is idempotent on webhook retry.
    - Existing `src/lib/__tests__/billing.test.ts` (Stripe + Paddle baseline)
      passes 100% untouched.

---

### Phase M5 — Country-Segregated `/plans` Storefront, `Paddle.PricePreview` & Unified `/membership`

- **Branch:** `claude/monetize-m5-plans-storefront-by-market`
- **Goal:** Turn `/plans` (`src/app/[locale]/plans/page.tsx`) into the live,
  Broadcast-styled, market-adaptive storefront across all 13 languages, and
  connect `/membership` + `/account` seamlessly.
- **Files to create / modify:**
  1. `src/lib/plans/market-rails.ts`:
     - Maps `(country, locale)` to `MarketCheckoutProfile`:
       - `CN`: highlights **Alipay (`支付宝`) 30-Day / 90-Day Pass** + **Redeem
         Code (`兌換碼 / 兑换码`)** box inline on `/plans`, Email OTP sign-in, and
         yearly/monthly Alipay checkout.
       - `KR`: highlights `KRW` local pricing (`Paddle.PricePreview` client call
         resolves exact buyer-country `KRW` tax-inclusive prices from Paddle.js!)
         + KakaoPay / Naver Pay / Card badges.
       - `TW` / `HK` / `JP` / `US` / `CA` / `EEA`: `Paddle.PricePreview` local
         currency (`TWD`, `HKD`, `JPY`, `USD`, `EUR`, `PLN`, `GBP`), annual
         savings badge, Apple Pay / Google Pay / PayPal / local bank badges.
       - `TR` / `VN` / `BR` / `LATAM`: displays Paddle PPP localized price via
         `Paddle.PricePreview` + prominent **30-Day Pass (No Auto-Renew)** tab
         alongside Monthly/Yearly.
       - `RU` / `BY`: hides Paddle card/wallet buttons (`checkoutAvailable: false`)
         and displays the **Prepaid Redeem Code** activation card cleanly.
  2. `src/components/plans/PlansStorefront.tsx` & `src/app/[locale]/plans/page.tsx`:
     - Replace the placeholder disabled `notOnSale` buttons on `/plans` when
       `checkoutEnabled()` is `true` with live Paddle.js Checkout buttons
       (`Member` & `VIP`, Monthly / Yearly / 30-Day Pass toggle), current-plan
       badges (`Current plan`, `Upgrade to VIP`), and inline Redeem Code
       input (`POST /api/entitlements/redeem`).
     - Update `PLAN_FEATURES` and `messages/<locale>.json` (`plans.*`) in all 13
       languages to accurately state the 2026-12-06 ladder (`Free` public
       grades, key points & verified interactions; `Member` ad-free + full
       combos/traps, high-rank splits, pick-round curves & Pick extras; `VIP`
       full `wasfun.app` overlay + everything in `Member`), removing the old
       `"Paid plans never lock a grade or a number"` line that conflicted with
       gated Member web depth!
  3. `src/app/admin/vitals/` (`revenue.ts` + `page.tsx` + `readable.ts`):
     - Add Paddle revenue & active subscription count by tier (`member` vs `vip`
       from `billing_subscriptions`) to `/admin/vitals#revenue` (keep
       `revenue.paddle` / subscription counts excluded from `vitals-neon.txt` in
       `NEON_SECTION_PARTS_LEFT_OUT`, matching the owner's 2026-12-01 rule that
       Neon sees AdSense revenue only, never subscription revenue!).
- **Red tests first:**
  - `src/lib/__tests__/plans-market-storefront.test.ts`:
    - `marketCheckoutProfile` selects Alipay + Redeem Code priority for `CN`,
      `KRW` wallet badges for `KR`, PPP + 30d Pass tab for `TR`/`VN`/`BR`, and
      redeem-only for `RU`.
    - `readable.test.ts` confirms `vitals-neon.txt` still excludes all paid
      subscription revenue (`stripe` and `paddle`), exposing only `adsense`.
    - All 13 `messages/<locale>.json` files pass `i18n-messages.test.ts` and
      `riot-mode-terms.test.ts`.

---

### Phase M6 — `VIP` Desktop Overlay Gate, Device Linking Activation & Production Launch Checklist

- **Branch:** `claude/monetize-m6-vip-overlay-and-launch`
- **Goal:** Connect `VIP` entitlements to `wasfun.app` device leases on Windows
  and macOS (`AGENTS.md`: *"Overlay changes target Windows and macOS together"*),
  enable `/account` device linking, and provide the owner's 10-minute Paddle +
  AdSense launch checklist.
- **Files to create / modify:**
  1. `src/app/api/overlay/` (device token / lease endpoints) & `src/lib/entitlements/server.ts`:
     - Return `tier: "free" | "member" | "vip"` in the signed/authenticated
       overlay device lease response (`vip` when `pickActiveVipEntitlement` is
       active, `member` when `pickActiveMemberEntitlement` is active, `free` for
       anonymous or unentitled devices).
     - Honour `WASFUN_AUGMENT_STATS=off` kill switch across all tiers (`AGENTS.md`
       Step 5).
  2. `overlay/src/` (TypeScript UI, Windows + macOS shared):
     - Free / unlinked `wasfun.app` shows basic card tier letters + current
       patch (`overlayBasic`), never nagging mid-combat (`freeParity` in-game
       rule: zero popups during active match; quiet account/link status lives in
       the desktop `SetupGuide` / settings window out of game!).
     - Linked `VIP` device unlocks pro overlay modules: `This game` auto-logger,
       reroll probability bar, build-order / item-set push, teammate
       contribution, and HUD placement controls.
  3. `docs/operations/monetization-launch.zh-TW.md` (indexed in `docs/README.md` as `CURRENT OPERATIONAL HANDOFF`):
     - Exact owner checklist in `zh-TW` for:
       1. Creating the 6 Paddle Prices (`Member` M/Y/30d, `VIP` M/Y/30d),
          enabling **Alipay**, **KakaoPay / Naver Pay**, **Apple Pay / Google Pay / PayPal**,
          and **Country Price Overrides (PPP)** in Paddle Dashboard.
       2. Creating per-placement AdSense Display Ad Units + enabling Google
          certified GDPR CMP in AdSense *Privacy & messaging*.
       3. Setting `/etc/wasfun/web.env` on the Mac mini and flipping
          `NEXT_PUBLIC_ADS_ENABLED=true`, `WASFUN_BILLING_PROVIDER=paddle`,
          `NEXT_PUBLIC_WASFUN_PLANS=on`, `NEXT_PUBLIC_WASFUN_CHECKOUT=on`,
          `NEXT_PUBLIC_WASFUN_MEMBER_PICK=on`,
          `NEXT_PUBLIC_WASFUN_MEMBER_EXTRAS=on`, and
          `NEXT_PUBLIC_WASFUN_DEVICE_LINK=on`.
- **Red tests first:**
  - `src/lib/__tests__/vip-overlay-lease.test.ts` + `overlay/src/` unit test:
    - Linked device with active `vip` entitlement receives `tier: "vip"` lease;
      `member`-only account receives `tier: "member"` (ad-free web, basic
      overlay); expired `vip` downgrades cleanly to `free` / `member`.
    - `(cd overlay && npm run build)` passes cleanly.

---

## 4. Ready-to-Run Prompt for Claude Code Max

Paste the block below directly into Claude Code Max to execute Phases M1 → M6:

```text
/poteto-mode
Read AGENTS.md and docs/plans/2026-12-06-monetization-and-tiered-plans.md in full.
Execute Phases M1 through M6 in order using Autopilot-stack (one atomic claude/monetize-m<N>-* Draft PR per phase; never push to main and never merge).
For every phase:
1. Write the phase's failing tests first and run Vitest to confirm RED.
2. Implement the minimal surgical code meeting all 13-locale, zero-CLS, static-cacheability (no headers()/cookies() in static pages), disclosure-boundary, and Paddle-only (Stripe frozen) rules.
3. Run npm test, npx eslint src scripts, npx tsc -p tsconfig.build.json --noEmit (plus overlay build in M6), stage explicit paths, push the claude/monetize-m<N>-* branch, and open a Draft PR summarizing verified counts and any external env/secret blockers.
Start now with Phase M1 (claude/monetize-m1-vip-entitlements-geo-auth).
```
