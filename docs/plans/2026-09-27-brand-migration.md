# Brand migration: Mayhem Oracle → wasfun.lol

**Status** — CURRENT OPERATIONAL HANDOFF. The first inventory reflects
September 2026. The October update records the rename. For current values
check `overlay/src-tauri/tauri.conf.json` (product `wasfun.lol`, legacy
identifier retained), `overlay/src-tauri/Cargo.toml` (`wasfun-overlay`)
and `src/lib/site.ts` (fallback `hello@wasfun.lol`). Confirm the sender,
OAuth name, payment descriptors and mailbox separately. See the
[overlay handoff](../handoffs/overlay-current-state.md) for release checks.

## September inventory

Inventory-first migration, as required by
`docs/design/2026-09-27-prototype-baseline-red-team.md` §4 ("Product naming
delta") and §7.8. Inventory command:

```bash
grep -rIl -i "mayhem oracle\|mayhem-oracle\|mayhemoracle\|mayhem_oracle" \
  --exclude-dir=node_modules --exclude-dir=.next --exclude-dir=.git --exclude-dir=target .
```

plus the localized brand names (大亂鬥神諭, 大乱斗神谕, メイヘムオラクル, 메이헴 오라클)
and the "Oracle" feature vocabulary.

## Migrated

| Surface | Where | Notes |
| --- | --- | --- |
| Site chrome, metadata, OpenGraph siteName, JSON-LD publisher/breadcrumbs | `src/lib/site.ts` (`SITE_NAME`), layout, `src/lib/seo/*`, `src/lib/patch-notes/seo.ts` | PR #71 |
| English copy (titles, legal, About, footer) | `messages/en.json` | PR #71 |
| **Localized brand names** in zh-TW / zh-CN / ja / ko (page titles, home hero, About) | `messages/*.json` | Missed by #71's string replace; fixed here |
| "Oracle" feature vocabulary (Oracle score, The Oracle, Oracle-ranked, Oracle access) | `messages/*.json` | → "fit score", "the Advisor", "ranked for this champion", "membership". Keys kept (renaming keys is churn) |
| Augments SEO description promising "Oracle scores" | `augments.metaDescription` | Now describes what the page shows (WR/PR, rarity, changes) |
| PWA manifest name, short name, description, theme/background colours | `public/manifest.json` | |
| Share image | `public/og.png` | Re-rendered in the Broadcast style; old one advertised mayhemoracle.com |
| Public API attribution | `src/lib/api/public-catalog.ts`, `src/app/api/v1/route.ts` | PR #71 |
| Live SEO verifier expectation | `scripts/verify_live_patch_seo.py` (+ test) | PR #71 |
| Overlay user-visible text: startup title, window titles (main, consent, collector), tray menu/tooltip, collector prompt | `overlay/src/**`, `overlay/src-tauri/src/lib.rs`, `tauri.conf.json` window title | |
| Crawler/API User-Agent strings seen by third parties (wiki, CDragon, Riot, own verifiers) | `scripts/**` | |
| Code/module header comments | `src/lib/types.ts`, overlay scoring headers, `scripts/**` | |
| Top-level doc titles | `README.md`, `CLAUDE.md`, `AGENTS.md` | |

## Identifiers retained in September

| Identifier | Why kept |
| --- | --- |
| Tauri `identifier` `com.mayhem-oracle.overlay` | The OS keys app data, the Windows install and auto-update on it; changing it orphans existing installs and saved consent/collector state. |
| Rust crate/lib names `mayhem-oracle-overlay`, `mayhem_oracle_lib` | Build-internal; the release binary path in CLAUDE.md's verification step depends on it. (The overlay **npm** name was migrated 2026-10-05, see below.) |
| ~~Root npm package name `mayhem-oracle`~~ | **Migrated 2026-10-05** to `wasfun` (lockfile edited surgically). |
| CI artifact name `mayhem-oracle-overlay-windows-unsigned` | Download URLs (`MAYHEM_OVERLAY_*` env) may point at it. |
| Env var names `MAYHEM_*` | Deployment config; renaming needs a coordinated Vercel/GitHub change. |
| ~~Test fixture host `mayhem-oracle.vercel.app`~~ | **Migrated 2026-10-05** to `https://wasfun.lol`. |
| Historical docs under `docs/` (plans, reviews, handoffs) | Records of what was true at the time. |
| Icons `public/icons/*` | Carry no brand text. |

## Decisions pending in September

1. **Overlay `productName`** (`overlay/src-tauri/tauri.conf.json`, still "Mayhem Oracle"): this names the installer, Start-menu entry and install folder. Changing it makes the next release install side by side with the old one on testers' machines unless the installer handles the rename. Recommend changing it together with the next overlay release plus a release note.
2. **Contact email fallback** `hello@mayhemoracle.com` (`src/lib/site.ts`): production should set `NEXT_PUBLIC_CONTACT_EMAIL`. Pick the new address (e.g. hello@wasfun.lol) once that inbox exists; the fallback then follows.
3. **Outside the repo:** Google OAuth consent screen app name, Supabase auth email templates and sender name, the Stripe product/statement descriptor, and Vercel project name.

## 2026-10-05 update

### Migrated in this pass

| Surface | Change |
| --- | --- |
| a. Root npm package | `package.json` / `package-lock.json` name `mayhem-oracle` → `wasfun` |
| b. Overlay npm package | `overlay/package.json` / lockfile `mayhem-oracle-overlay` → `wasfun-overlay` |
| c. `overlay/README.md` | Title → wasfun.lol (`MAYHEM_API_BASE` kept) |
| d. `prototype/companion.html`, `prototype/dashboard.html` | Title and header comment → "wasfun.lol (formerly Mayhem Oracle) — … (superseded June 2026 prototype)"; the "formerly" wording was intentional (both files deleted 2026-11-15) |
| e. `auth-routes.test.ts` | Fixture host → `https://wasfun.lol` |
| f. `CoachPanel.tsx` (former overlay component, since removed) | Visible heading "Oracle Coach" → "Coach" |
| g. `src/app/api/v1/route.ts` | "oracle scores" → "fit scores" |
| h. `overlay/graphify-out/.graphify_*` | Untracked (`git rm --cached`; already covered by `.gitignore`) |
| i. Overlay build identity | `tauri.conf.json` `productName` "Mayhem Oracle" → "wasfun.lol"; Cargo package `mayhem-oracle-overlay` → `wasfun-overlay` and lib `mayhem_oracle_lib` → `wasfun_overlay_lib` (`main.rs`, `tests/*.rs`, `Cargo.lock`); `windows-overlay.yml` artifact → `wasfun-overlay-windows-unsigned`; CLAUDE.md release-binary path → `wasfun-overlay`. Tester note: the installer/install folder is now wasfun.lol, so a new install may sit beside the old one; uninstall "Mayhem Oracle" (app data is kept, see the identifier row below; `overlay/README.md` carries the note) |

### Still kept (allowlisted)

| Identifier | Reason | Migration path |
| --- | --- | --- |
| `overlay/src-tauri/tauri.conf.json` `identifier` `com.mayhem-oracle.overlay` | The OS app-data dir (consent and collector state) is keyed on it | Permanent compat until a release moves app data, then rename |
| `MAYHEM_*` env names (`MAYHEM_DATA_DIR`, `MAYHEM_MODEL_SIGNING_KEY`, `MAYHEM_OVERLAY_*`, `MAYHEM_API_BASE`, `MAYHEM_TELEMETRY_ENDPOINT`, `MAYHEM_DEVICE_TOKEN`, `MAYHEM_PUBLISH_STATUS`) | Compatibility debt: deployment config | Coordinated Vercel env / GitHub secret rename plus code change; new config must use `WASFUN_*` |
| `docs/reviews/2026-10-05-aramgg-model-c-clean/**` (local path `/Users/jason/Desktop/mayhem-oracle…` and npm script banners only) | Hash-bound evidence; the verifier re-hashes the logs | None (immutable) |
| Historical docs prose | Records of what was true at the time | None |
| This doc and `docs/design/2026-09-27-prototype-baseline-red-team.md` | Old name is the subject matter | None |

Not brand, out of scope for the guard: "Mayhem" alone (game mode), "Oracle's Elixir" (game item), `oracleScore` / `oracle-score.ts` identifiers, message keys.

### Owner items as of October 5

- **Contact fallback** → `hello@wasfun.lol` in `src/lib/site.ts` (owner decision 2026-10-05; the old `hello@mayhemoracle.com` domain has no MX). The owner provisions the inbox/forwarding or sets `NEXT_PUBLIC_CONTACT_EMAIL`.
- **Out-of-repo labels**: Vercel project name `mayhem-oracle`, Google OAuth consent screen name, Supabase auth email sender and templates, Stripe statement descriptor.

### Enforcement

`src/lib/__tests__/brand-identity.test.ts` fails on any unallowlisted former-brand occurrence, on a stale or wrong allowlist count, and on any new `MAYHEM_*` name. Shrink its allowlist when an item above lands.
