# Brand migration: Mayhem Oracle → wasfun.lol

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

## Intentionally kept (identifiers; renaming breaks things)

| Identifier | Why kept |
| --- | --- |
| Tauri `identifier` `com.mayhem-oracle.overlay` | The OS keys app data, the Windows install and auto-update on it; changing it orphans existing installs and saved consent/collector state. |
| Rust crate/lib names `mayhem-oracle-overlay`, `mayhem_oracle_lib`; overlay npm name | Build-internal; the release binary path in CLAUDE.md's verification step depends on it. |
| Root npm package name `mayhem-oracle` | Private, never published; renaming only churns the lockfile. |
| CI artifact name `mayhem-oracle-overlay-windows-unsigned` | Download URLs (`MAYHEM_OVERLAY_*` env) may point at it. |
| Env var names `MAYHEM_*` | Deployment config; renaming needs a coordinated Vercel/GitHub change. |
| Test fixture host `mayhem-oracle.vercel.app` | Only exercises URL handling. |
| Historical docs under `docs/` (plans, reviews, handoffs) | Records of what was true at the time. |
| Icons `public/icons/*` | Carry no brand text. |

## Needs a product-owner decision

1. **Overlay `productName`** (`overlay/src-tauri/tauri.conf.json`, still "Mayhem Oracle"): this names the installer, Start-menu entry and install folder. Changing it makes the next release install side by side with the old one on testers' machines unless the installer handles the rename. Recommend changing it together with the next overlay release plus a release note.
2. **Contact email fallback** `hello@mayhemoracle.com` (`src/lib/site.ts`): production should set `NEXT_PUBLIC_CONTACT_EMAIL`. Pick the new address (e.g. hello@wasfun.lol) once that inbox exists; the fallback then follows.
3. **Outside the repo:** Google OAuth consent screen app name, Supabase auth email templates and sender name, the Stripe product/statement descriptor, and Vercel project name.
