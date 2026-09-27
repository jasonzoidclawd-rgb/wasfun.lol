# Prototype Baseline + Red-Team Contract

> Status: **canonical product/UI baseline going forward**  
> Adopted: 2026-09-27  
> Source artifact: `wasfun.lol Prototype (standalone).html` supplied by the product owner  
> Scope: website presentation, interaction model, information architecture, responsive behavior, and product UX direction

This document turns the supplied standalone prototype into a durable repository contract.

The prototype is **normative for product/UI direction**. Existing repository contracts remain normative for data correctness, scoring, disclosure boundaries, localization architecture, entitlement enforcement, accessibility, security, and overlay compliance. When the prototype contains demo behavior that conflicts with a repository safety/data contract, preserve the contract and reproduce the prototype's user-facing intent without weakening the underlying rule.

## 1. Decision

The supplied prototype is the website baseline from this point forward.

Do not treat the current production UI as the visual source of truth when implementing or reviewing website changes. The implementation may remain incremental, but each touched surface should converge toward this prototype unless a newer product-owner artifact explicitly supersedes it.

This is not permission for a blind rewrite. Prefer surgical convergence:
- reuse the existing Next.js/i18n/data/scoring architecture;
- preserve public/member/internal disclosure boundaries;
- preserve current statistical semantics and confidence/freshness handling;
- preserve server-side entitlement gates;
- preserve reduced-motion and accessibility behavior;
- preserve overlay compliance constraints;
- replace visual/interaction patterns deliberately, with tests where behavior changes.

## 2. What the prototype establishes

### Brand and visual language

The prototype is a dark, restrained, purple-accented product UI rather than the repo's current cyan/blue gaming dashboard.

Canonical cues:
- near-black base: `#0b0a10`;
- elevated dark surfaces around `#13111b` / `#1b1824`;
- primary ink: `#f4f2f7`;
- secondary ink: `#b9b3c6`;
- muted ink: `#857e93` / `#5d566b`;
- borders around `#2c2739`;
- principal accent: `oklch(0.74 0.19 295)` (purple);
- destructive/error red: `#ff4655`;
- typography is Barlow / Barlow Condensed-led in the prototype, with platform/CJK fallbacks as needed;
- active states are mostly purple rules, edges, dots, chips, or restrained tinted fills;
- animation is subtle and functional: sheen, rarity rings, reveal/transition, never constant visual noise;
- `prefers-reduced-motion` must remain respected.

Do not preserve cyan merely because the current repository defines `--color-neon-primary: #00d4ff`. That is legacy presentation unless a specific surface has a functional reason to retain it.

### Desktop information architecture

Primary navigation:
1. Champions
2. Augments
3. Plan
4. Patch
5. Tools

Global chrome also includes:
- wasfun.lol home/brand action;
- universal search for champions **and augments**;
- free-plan/member status counter;
- language control;
- sign-in/account access;
- membership entry point.

### Mobile information architecture

Bottom tabs:
1. Home
2. Champions
3. Plan
4. Augments
5. More

`More` exposes at least Patch Notes, Tools, Membership/account actions, and relevant auth/reset actions.

The prototype switches to the mobile model below roughly 760 px. Implementation does not need to copy that exact pixel value if the responsive result is demonstrably better across supported devices, but it must preserve the same navigation hierarchy and compact behavior.

### Home

The prototype makes Home a fast way to answer:
- "Where is my champion?"
- "What is strongest now?"
- "What changed?"

Core elements:
- dominant champion/search entry;
- recent champions;
- top-of-patch / S+ champion summary;
- changed-in-current-patch augments;
- freshness/update context;
- routes into tiers, plans, augment detail, and patch notes.

Current repo dashboard cards can supply the data, but should be reorganized to the prototype's hierarchy rather than forcing the prototype into the existing bento dashboard structure.

### Champions / tier list

Expected behavior:
- champion tier list grouped by tier;
- role filter: All / Fighter / Mage / Marksman / Tank / Support / Assassin;
- name search/filter;
- top tier emphasized without turning the entire page into a decorative hero;
- rows lead to champion detail;
- champion detail can lead directly to Plan.

### Champion detail

Two primary modes:
- Overview
- Plan

Overview includes champion identity, core standing/stats, useful synergies, and routes to related augments.

Plan is a focused decision surface. The prototype's demo access-meter/membership behavior is UX reference only; production access rules remain governed by repository entitlement/disclosure contracts.

### Plan picker

A dedicated champion picker is part of the baseline:
- search/filter champions;
- show recently/opened plans where relevant;
- show access status clearly;
- avoid burying the plan workflow inside generic navigation.

### Augments

The baseline is a dense, decision-oriented list, not a decorative card gallery.

Expected controls:
- search by name;
- rarity tabs: All / Prismatic / Gold / Silver / Retired;
- sorting: Win rate / Pick rate / Name where the underlying data legally and statistically supports those fields;
- clear retired state;
- expandable row detail;
- rarity icon treatment with restrained rings/sheens;
- localized names;
- freshness/data-semantics copy adjacent to statistics.

Important: the prototype includes sample/demo statistics language. Production must continue to obey the repository's actual provider semantics, kill switch, confidence, disclosure, and public/member contracts.

### Patch

Patch has a first-class destination:
- latest patch prominent;
- release date;
- changes organized for scanning;
- older patch history below;
- routes from "changed" content back into relevant champion/augment surfaces.

### Tools

Tools is a first-class destination in the information architecture. Existing/future tools should inherit the same shell and density rather than creating a separate visual system.

### Membership / checkout

The prototype establishes the intended UX vocabulary:
- free allowance/status is visible;
- membership is a convenience/unlimited/ad-free proposition rather than hiding core factual grades/numbers;
- yearly/monthly selection;
- code redemption;
- clear multi-step checkout;
- success state returns the player to a useful product action.

Production payment/auth logic must not be inferred from the prototype. Existing feature flags, entitlement code, and server gates are the source of truth until explicitly changed.

### Localization

The prototype carries the same five primary locales as the repo:
- en
- zh-TW
- zh-CN
- ja
- ko

Keep canonical IDs language-neutral. Use the repo's locale resolver and message architecture. The prototype's embedded translations are reference copy, not a replacement localization subsystem.

## 3. Existing repo contracts that survive unchanged

The prototype does **not** override:
- `AGENTS.md` working rules;
- public < member < internal disclosure ladder;
- `requireActiveEntitlement()` server-side access enforcement;
- generated-data ownership and public-data boundary tests;
- augment-statistics kill switch;
- score confidence/statistical semantics;
- web/overlay scoring parity;
- freshness provenance;
- locale architecture and five-message-file parity;
- overlay no-automation / no-hidden-information / no-client-injection boundaries;
- reduced-motion behavior;
- accessibility target sizes and semantic labels;
- consent/privacy behavior.

If a prototype element cannot be implemented without violating one of these, keep the invariant and adapt the UI.

## 4. Current implementation delta

Deep-scan snapshot on adoption date:

### Shell/theme delta — **large**
Current `src/styles/globals.css` still defines the older Mayhem Oracle language:
- `#0a0e17` blue-black background;
- cyan `#00d4ff` interactive accent;
- violet secondary accent;
- glassmorphism cards;
- Inter as primary Latin UI font.

The prototype instead uses a neutral/purple system, flatter dark surfaces, Barlow-family typography, and purple active rules/edges. New UI work should converge to the prototype tokens rather than extend the legacy cyan/glass vocabulary.

### Home delta — **large**
Current `src/app/[locale]/page.tsx` is a v3 dashboard composed of PatchPulseBanner, HomeSearch, MovedSinceLastPatch, FollowingCard, ad slot, PlanLine, and MoversCarousel.

Useful data concepts survive, but the composition is not the baseline. Recompose toward the prototype's champion-first search, recent champions, top-of-patch, and changed-augment hierarchy.

### Search delta — **medium/large**
Current `HomeSearch` searches champions only.

Prototype baseline requires a global search that can resolve both champions and augments, with keyboard submission and mobile/desktop behavior.

### Navigation delta — **medium**
The repo already has Navbar + MobileTabBar, which is structurally compatible. Review their actual labels, priorities, active treatment, search placement, account/status controls, and More behavior against the prototype rather than replacing them automatically.

### Data/scoring architecture delta — **small / preserve**
Recent phase-4 work contains careful handling for:
- covariance-aware rank ranges;
- stale/live game-log separation;
- stored-game validation;
- directional mover alerts;
- public/member gating.

Those are product correctness improvements and should not be simplified away during UI convergence.

### Product naming delta — **intentional migration needed**
Repository copy and metadata still use "Mayhem Oracle" broadly. The prototype and domain baseline are `wasfun.lol`. Do not do a blind string replacement: metadata, app manifest, structured data, overlay product names, store packaging, and auth/email surfaces need an explicit migration pass.

## 5. Red-team operating style for prototype convergence

The referenced Threads post could not be fetched reliably during this adoption pass because Threads returned rate limiting. Therefore this section records the adversarial review mode requested by the product owner without pretending to quote or reproduce inaccessible post text.

For every meaningful UI implementation, red-team it as if the reviewer is trying to prove the feature is misleading, fragile, inaccessible, inconsistent, or only works in the happy path.

### Attack the product claim
Ask:
- What does this label imply that the underlying data does not actually prove?
- Is a sample/demo number being mistaken for a real statistic?
- Does a "best", "top", rank, grade, delta, freshness, or recommendation overstate confidence?
- Does a provider-global statistic look champion-specific?
- Does a stale snapshot look live?

### Attack the interaction
Try:
- empty query;
- typo;
- no matches;
- keyboard-only;
- repeated Enter;
- rapid taps;
- back/forward navigation;
- browser refresh on a deep route;
- losing network after initial render;
- stale localStorage;
- corrupted localStorage;
- signed-out → signed-in transition;
- member → expired member transition;
- feature flag on/off without changing the client bundle assumption.

### Attack responsive behavior
Test at minimum:
- 320 px portrait;
- common 360/390 px phones;
- phone landscape;
- tablet portrait/landscape;
- 1024-ish laptop;
- wide desktop.

Look for:
- bottom tabs covering controls;
- search dropdown clipping;
- sticky header collisions;
- tables forcing sideways scroll;
- 44 px targets being lost in compact modes;
- CJK labels wrapping into unusable navigation;
- safe-area failures on iOS.

### Attack accessibility
Check:
- semantic heading order;
- visible keyboard focus;
- accessible names for icon-only controls;
- input labels;
- screen-reader announcement of expanded/collapsed content;
- color is not the only state cue;
- grade/rarity contrast;
- reduced-motion;
- touch target floor;
- modal focus trap and return;
- no hidden content that remains tabbable.

### Attack localization
For every changed surface:
- all five locales present;
- long Japanese/Korean/Chinese strings;
- no raw English field rendered when a localized resolver exists;
- no locale embedded in canonical IDs/cache keys incorrectly;
- dates/numbers format correctly;
- search matches localized display names and useful canonical aliases;
- language switching preserves route/context.

### Attack data boundaries
Inspect rendered HTML, RSC payloads, JSON, static assets, network responses, and client state:
- no internal fields;
- no member-only reconstruction path;
- no entitlement enforced only by hidden UI;
- kill switch actually removes augment statistics;
- no source/provider metadata accidentally exposing pipeline internals;
- ads/analytics honor consent and protected surfaces.

### Attack failure states
Force:
- absent icons/images;
- missing augment statistics;
- retired augment;
- new augment not yet in source stats;
- stale patch feed;
- patch boundary before the first trustworthy new-patch observation;
- unavailable score pack;
- failed auth;
- failed checkout;
- feature-disabled plans/member surface.

The UI should become less specific when evidence weakens, not manufacture certainty.

### Attack continuity
Compare:
- Home → champion → Plan;
- global search → augment;
- Augments → expanded detail → champion context;
- Patch change → affected augment/champion;
- desktop → mobile;
- web → overlay where scoring is shared.

Terminology, grades, freshness, and access state must agree.

## 6. Acceptance criteria for new website work

A website change is not complete merely because it "looks closer."

For any touched baseline surface:
1. visual tokens converge toward this document;
2. navigation/IA follows the prototype;
3. mobile and desktop paths are both tested;
4. all five locales remain valid;
5. no disclosure/entitlement boundary weakens;
6. statistical copy matches actual semantics;
7. reduced-motion and keyboard use remain functional;
8. existing relevant tests pass;
9. add/update focused tests for behavior that changed;
10. perform the red-team pass above and record any intentional deviation.

## 7. Suggested convergence sequence

This is an implementation order, not permission for an unreviewed rewrite.

1. **Design tokens + shell**
   - palette, typography, surface/border tokens;
   - Navbar, MobileTabBar, global spacing;
   - active/hover/focus treatment;
   - universal search container.

2. **Home**
   - champion-first hierarchy;
   - recent;
   - top-of-patch;
   - current patch changes;
   - freshness line.

3. **Champions + champion detail**
   - tiers, role filters, search;
   - Overview / Plan tabs;
   - reusable dense rows.

4. **Plan picker / Plan**
   - champion selection;
   - current access/member state;
   - decision layout.

5. **Augments**
   - rarity tabs;
   - sort/search;
   - expandable rows;
   - retired/missing-stat states.

6. **Patch + Tools**
   - bring into the same shell and token system.

7. **Membership/account/checkout**
   - only when product flags/payment semantics are ready;
   - keep server entitlement authoritative.

8. **Brand migration**
   - Mayhem Oracle → wasfun.lol only after inventorying metadata, PWA, structured data, overlay, assets, email/auth, and store packaging.

## 8. Non-goals

This baseline does not by itself authorize:
- changing scoring math;
- publishing additional internal/member data;
- enabling currently-off monetization flags;
- changing plan prices;
- changing trial/entitlement semantics;
- enabling overlay automation;
- replacing the localization stack;
- deleting existing correctness tests;
- copying demo/sample numbers into production.

## 9. Review rule

When reviewing future website work, ask:

> "Does this move the real product toward the supplied wasfun.lol prototype while preserving the repo's stronger correctness, safety, data, and accessibility contracts?"

If not, it needs either a product-owner-approved deviation or another iteration.
