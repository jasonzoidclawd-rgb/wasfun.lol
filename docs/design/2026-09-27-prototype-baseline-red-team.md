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

The prototype establishes a dark, restrained, purple-accented product UI. See `src/styles/globals.css` for the Broadcast theme.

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

The shared Overview implementation is `src/components/champions/ChampionOverview.tsx`; `src/lib/__tests__/champion-overview-prototype.test.ts` pins the route-level contract. A later experiment or decision surface must not silently replace that Overview or demote it into a collapsed legacy section. If the product owner intentionally supersedes the Champion information architecture, update this contract and its regression test together.

Plan is a focused decision surface. The prototype's demo access-meter/membership behavior is UX reference only; production access rules remain governed by repository entitlement/disclosure contracts.

**Shipping separation rule:** data readiness for a future member-only enhancement is not a release gate for an otherwise complete canonical free surface. Split blocked member/data work into a follow-up rather than leaving approved baseline UI stranded on a long-lived Draft branch. The inverse is also true: never weaken disclosure or invent substitute member statistics just to make a UI slice look complete.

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

The prototype describes the September experience. Apply the
[December tier decision](../plans/2026-12-06-monetization-and-tiered-plans.md)
and [current access rules](../agents/data-and-contracts.md#data-ladder--anti-scraping)
when writing copy or testing a purchase. The design goals remain useful.
- Show the remaining free allowance and current status.
- Distinguish free reference information from paid convenience, ad-free browsing and advanced analysis.
- Make the billing interval and renewal terms clear before checkout.
- Keep code redemption accessible.
- Show the steps in checkout and return the player to a useful action after success.

Production payment/auth logic must not be inferred from the prototype. Existing feature flags, entitlement code, and server gates are the source of truth until explicitly changed.

### Localization

The prototype covered en, zh-TW, zh-CN, ja and ko. Review all 13 locales
in `src/i18n/locales.json`, including those rendered on first request.
Check each corresponding file in `messages/`.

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
- locale architecture and message parity across the registry;
- overlay no-automation / no-hidden-information / no-client-injection boundaries;
- reduced-motion behavior;
- accessibility target sizes and semantic labels;
- consent/privacy behavior.

If a prototype element cannot be implemented without violating one of these, keep the invariant and adapt the UI.

## 4. Implementation delta at adoption

The following observations describe the 2026-09-27 checkout. Compare new
work with the design goals above and inspect current components before
acting on a gap.

### Shell/theme delta — **large**
At adoption, `src/styles/globals.css` defined the older Mayhem Oracle theme.
- `#0a0e17` blue-black background;
- cyan `#00d4ff` interactive accent;
- violet secondary accent;
- glassmorphism cards;
- Inter as primary Latin UI font.

The prototype instead uses a neutral/purple system, flatter dark surfaces, Barlow-family typography, and purple active rules/edges. New UI work should converge to the prototype tokens rather than extend the legacy cyan/glass vocabulary.

### Home delta — **large**
At adoption, `src/app/[locale]/page.tsx` was a v3 dashboard composed of PatchPulseBanner, HomeSearch, MovedSinceLastPatch, FollowingCard, ad slot, PlanLine, and MoversCarousel.

Useful data concepts survive, but the composition is not the baseline. Recompose toward the prototype's champion-first search, recent champions, top-of-patch, and changed-augment hierarchy.

### Search delta — **medium/large**
The original `HomeSearch` searched champions only.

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

### Product naming delta — migration completed

Repository copy and metadata used "Mayhem Oracle" broadly. The migration
to `wasfun.lol` ran from 2026-09-27 through 2026-10-05. Review the
[brand ledger](../plans/2026-09-27-brand-migration.md) and the surviving
technical identifiers in `src/lib/__tests__/brand-identity.test.ts`
before changing app identities, packaging, auth or metadata.

## 5. PR review / red-team operating protocol

This section is based on the product owner's supplied description of the open-source `claude-pr-review` workflow. This is the review model to emulate for non-trivial website and product changes.

The core command model is conceptually:

```text
/pr-review <PR URL>
```

The goal is not "ask one model to review harder." The goal is to create **multiple independent review perspectives with deliberately different information access**, then cross-validate their findings before a human decides what to accept.

### Reviewer axes

Use up to five independent review perspectives when the change is large or risky. The exact available models/tools can change; preserve the **roles and independence**, not a hard dependency on a vendor.

1. **Repository-context reviewer**
   - May search the entire repository.
   - Focuses on cross-file integration errors, forgotten call sites, stale contracts, hidden coupling, generated-data boundaries, i18n propagation, and behavior that the PR diff alone cannot reveal.
   - This is the "cc subagent" role in the source workflow.

2. **Diff-only reviewer**
   - Receives the PR diff with minimal or no repository context.
   - Reviews it like someone receiving a PR email cold.
   - Useful specifically because it cannot rationalize a suspicious change using surrounding implementation context.
   - This is the Codex diff-only role in the source workflow.

3. **Adversarial / red-team reviewer**
   - Actively tries to break the change rather than merely check style or correctness.
   - Prioritize fail-open behavior, authorization/entitlement gaps, stale-state handling, date/patch boundaries, empty/missing data, malformed persisted state, feature-flag transitions, and claims that become stronger than the evidence.
   - This is the Codex red-team role in the source workflow.

4. **Independent low-cost reviewer**
   - A separate model/perspective used to increase diversity cheaply.
   - Do not dismiss findings because the reviewer is considered "weaker"; the source workflow explicitly reports cases where the only ultimately confirmed finding came from this axis.
   - Gemini Flash filled this role in the source workflow.

5. **Optional fifth reviewer**
   - Add only when it contributes a genuinely different failure model or information boundary.
   - Do not add a reviewer merely to reach five.
   - The source workflow explicitly disabled Gemini Pro because it was not producing useful review value; model count is not the objective.

### Independence rule: the finder may not verify itself

A reviewer that discovers a finding **must not be the reviewer that decides whether that finding is valid**.

Required cross-check pattern:
- a finding discovered with full-repo context should be verified by a reviewer with a narrower/diff-only perspective when possible;
- a finding discovered from the diff should be verified against repository context by a different reviewer;
- a red-team finding should be verified by a non-red-team reviewer against actual code/contracts/tests;
- when reviewer tooling permits, do not send the verifier the finder's conclusion as unquestioned truth; send the concrete claim and evidence to reproduce.

This is borrowed from security-audit logic: discovery and validation are separate jobs.

### Consensus does not waive verification

If every reviewer independently flags the same issue, **verify it again anyway**.

Reviewer agreement raises priority; it does not substitute for reproduction.

A high-confidence finding should have:
- the concrete behavior or invariant allegedly violated;
- file/path/line or diff evidence;
- a reproduction or reasoning chain;
- independent verifier evidence;
- expected impact;
- proposed disposition: fix / accept risk / false positive / needs human decision.

### Rejected findings stay in the report

Do not silently delete a finding because another reviewer disputes it.

For each rejected or unresolved finding, preserve:
- the original claim;
- evidence **for** the claim;
- evidence **against** the claim;
- verifier conclusion;
- remaining uncertainty;
- the human decision, if one has been made.

The review report is an audit trail, not a cleaned-up list designed to make the PR look good.

### Human remains the final decision-maker

The multi-reviewer system produces evidence and disagreement; it does not replace product/engineering judgment.

The final report should make it easy for a human to answer:
- What definitely breaks?
- What is probably wrong but not fully reproduced?
- What was raised and disproved?
- What disagreement remains?
- Which issue is a product tradeoff rather than a code defect?

### wasfun.lol attack checklist

The following are high-value attack categories for this repository. They are **inputs to the reviewer roles above**, not a replacement for independent reviewers and cross-validation.

#### Product/statistical claims
Try to disprove:
- whether a label implies more certainty than the data supports;
- sample/demo numbers being rendered as production statistics;
- "best", "top", rank, grade, delta, freshness, or recommendation claims without matching confidence;
- provider-global statistics appearing champion-specific;
- stale snapshots appearing live;
- a missing-data state being converted into a confident fallback.

#### Interaction/state
Exercise:
- empty query, typo, no matches;
- keyboard-only use and repeated Enter;
- rapid/repeated taps;
- back/forward navigation;
- refresh on deep routes;
- network loss after initial render;
- stale/corrupt localStorage;
- signed-out → signed-in;
- member → expired member;
- feature flag on/off transitions;
- previous-patch data crossing into a new patch;
- persisted game state for the wrong champion or patch.

#### Responsive/accessibility
Test at minimum:
- 320 px portrait;
- 360/390 px phones;
- phone landscape;
- tablet portrait/landscape;
- 1024-ish laptop;
- wide desktop.

Look for:
- bottom tabs covering controls;
- search dropdown clipping;
- sticky-header collisions;
- accidental horizontal scrolling;
- <44 px touch targets;
- CJK navigation breakage;
- iOS safe-area failures;
- invisible keyboard focus;
- unnamed icon controls;
- broken modal focus;
- state conveyed by color alone;
- reduced-motion violations;
- hidden content remaining tabbable.

#### Localization
Verify:
- all registry locales;
- long Japanese/Korean/Chinese strings;
- localized-name resolver use;
- canonical IDs remain locale-neutral;
- date/number formatting;
- search against localized display names plus useful canonical aliases;
- route/context preservation when switching language.

#### Data/entitlement boundaries
Inspect rendered HTML, RSC payloads, JSON, static assets, network responses, and client state for:
- internal fields;
- member-only reconstruction paths;
- UI-only entitlement enforcement;
- augment-statistics kill-switch leaks;
- pipeline/provider internals;
- consent failures;
- protected-surface ad/analytics leaks.

#### Failure states
Force:
- missing icons/images;
- missing augment statistics;
- retired augments;
- new augments without source statistics;
- stale feeds;
- patch boundary before trustworthy new-patch observations;
- unavailable score pack;
- failed auth;
- failed checkout;
- disabled member/plan flags.

As evidence weakens, the UI should become less specific rather than manufacture certainty.

#### Cross-surface continuity
Compare:
- Home → Champion → Plan;
- global search → Augment;
- Augments → detail → champion context;
- Patch change → affected augment/champion;
- desktop ↔ mobile;
- web ↔ overlay where scoring is shared.

Terminology, grades, freshness, access state, and statistical meaning must agree.

### Minimum review report shape

For a non-trivial PR, the final synthesized report should contain:

| Field | Required content |
| --- | --- |
| Finding | concise concrete claim |
| Finder | which independent reviewer axis found it |
| Severity | impact if true, not reviewer confidence |
| Evidence for | code/diff/runtime/test evidence supporting it |
| Independent verifier | a different reviewer axis |
| Evidence against | contradictory evidence or failed reproduction |
| Status | confirmed / rejected / unresolved / product decision |
| Human disposition | fix / defer / accept / investigate |

Do not collapse "rejected" into "deleted." Do not collapse "everyone agrees" into "verified."

## 6. Acceptance criteria for new website work

A website change is not complete merely because it "looks closer."

For any touched baseline surface:
1. visual tokens converge toward this document;
2. navigation/IA follows the prototype;
3. mobile and desktop paths are both tested;
4. all registry locales remain valid;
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
   - Mayhem Oracle → wasfun.lol only after inventorying metadata, PWA, structured data, overlay, assets, email/auth, and store packaging. *Executed 2026-09-27..10-05: see `docs/plans/2026-09-27-brand-migration.md`; survivors are allowlisted in `src/lib/__tests__/brand-identity.test.ts`.*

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
