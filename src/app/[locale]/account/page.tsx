import { ClientMessages } from "@/components/i18n/ClientMessages";
import type { Metadata } from "next";
import { ManageBillingButton, MembershipPricing, type ViewerState } from "@/components/membership/MembershipPricing";
import { AuthErrorBanner } from "@/components/auth/AuthErrorBanner";
import { SignInOptions } from "@/components/auth/SignInOptions";
import { Link } from "@/i18n/navigation";
import { pickActiveMemberEntitlement } from "@/lib/entitlements/core";
import { summarizeAccount, type AccountRow } from "@/lib/membership/account-state";
import { augmentStatsEnabled } from "@/lib/stats/kill-switch";
import { createClient } from "@/lib/supabase/server";
import { isAuthRetryableFetchError, type User } from "@supabase/supabase-js";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { SavedGames } from "@/components/member/SavedGames";
import { memberExtrasEnabled, memberPickEnabled } from "@/lib/plans/flags";
import { readAugmentsFile, readChampionsFile } from "@/lib/data/read-public-file";
import { localizedName, type LocalizedNameRecord } from "@/lib/i18n/localized-name";
import { getStatsProvider, providerMessageKey } from "@/lib/data/stats-provider";
import { checkoutEnabled, displayPrices, trialOffered, TRIAL_DAYS } from "@/lib/billing/config";
import { FREE_PLANS_ANON, SIGN_IN_BONUS } from "@/lib/champion-plans/meter";
import { safeNextPath } from "@/lib/auth/redirects";
import { pageMetadata } from "@/lib/seo/page-metadata";

// Who is signed in decides the whole page.
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "nav" });
  // Personal page: kept out of search (robots.ts disallows it too).
  return { ...pageMetadata({ locale, path: "/account", title: t("account") }), robots: { index: false, follow: true } };
}

/** Champion and augment names for saved games: names only, no statistics. */
async function savedGameNames(locale: string): Promise<Record<string, string>> {
  const [{ augments }, { champions }] = await Promise.all([
    readAugmentsFile<{ augments: (LocalizedNameRecord & { augmentId?: string })[] }>(),
    readChampionsFile<{ champions: (LocalizedNameRecord & { slug: string })[] }>(),
  ]);
  const names: Record<string, string> = {};
  for (const a of augments) if (a.augmentId) names[a.augmentId] = localizedName(a, locale);
  for (const c of champions) names[c.slug] = localizedName(c, locale);
  return names;
}

type BillingRow = { status: string; trial_end: string | null; current_period_end: string | null; cancel_at_period_end: boolean; updated_at: string | null };

interface SessionRow {
  id: string;
  champion_slug: string;
  mode: string;
  round: number;
  created_at: string;
  result_summary: { candidates?: Array<{ augmentSlug: string; grade: string }> };
}

type Account = {
  viewer: ViewerState;
  user: User | null;
  entitlements: AccountRow[];
  billing: BillingRow | null;
  hasCustomer: boolean;
  history: SessionRow[];
};

async function readAccount(): Promise<Account> {
  const none: Account = { viewer: "anon", user: null, entitlements: [], billing: null, hasCustomer: false, history: [] };
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();
    // Slow or unreachable auth is unknown, not signed out: a member must not be asked to sign in.
    if (!user) return isAuthRetryableFetchError(error) ? { ...none, viewer: "unknown" } : none;
    const [ents, customer, subs, sessions] = await Promise.all([
      supabase.from("entitlements").select("kind,status,starts_at,expires_at,note").eq("user_id", user.id),
      supabase.from("billing_customers").select("user_id").eq("user_id", user.id).maybeSingle(),
      supabase
        .from("billing_subscriptions")
        .select("status,trial_end,current_period_end,cancel_at_period_end,updated_at")
        .eq("user_id", user.id)
        .order("updated_at", { ascending: false })
        .limit(1),
      supabase
        .from("decision_sessions")
        .select("id,champion_slug,mode,round,created_at,result_summary")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(20),
    ]);
    const base = {
      user,
      billing: ((subs.data as BillingRow[] | null) ?? [])[0] ?? null,
      hasCustomer: !!customer.data,
      history: (sessions.data as SessionRow[] | null) ?? [],
    };
    // A failed lookup is unknown, never "free": a member must not be offered a second purchase.
    if (ents.error) return { ...base, viewer: "unknown", entitlements: [] };
    const entitlements = (ents.data as AccountRow[]) ?? [];
    // Membership decides the plan cards; an overlay tester entitlement is not membership.
    const verdict = pickActiveMemberEntitlement(entitlements, new Date());
    const viewer: ViewerState = !verdict.active ? "free" : verdict.entitlement.kind === "member" || verdict.entitlement.kind === "vip" ? "member" : "trial";
    return { ...base, viewer, entitlements };
  } catch {
    return { ...none, viewer: "unknown" };
  }
}

/**
 * Account (one page for sign-in, plan and membership; /membership redirects
 * here). Signed out: sign in, then go back to the page you came from
 * (?next=). Signed in: status, overlay, billing, the plan cards and history.
 * With checkout on, the Member card starts a Stripe Checkout trial; money only
 * moves through the signed Stripe webhook.
 */
export default async function AccountPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ error?: string | string[]; next?: string | string[]; checkout?: string }>;
}) {
  const { locale } = await params;
  const { error, next, checkout: returned } = await searchParams;
  setRequestLocale(locale);
  const t = await getTranslations("membership");
  const tn = await getTranslations("nav");
  const tb = await getTranslations("memberPage");
  const tGames = await getTranslations("myGames");

  const { viewer, user, entitlements, billing, hasCustomer, history } = await readAccount();
  const signedIn = user !== null && viewer !== "anon";
  const signed = FREE_PLANS_ANON + SIGN_IN_BONUS;
  const checkout = checkoutEnabled();
  // Signing in from the header comes back to the page it was opened on.
  const afterSignIn = typeof next === "string" ? safeNextPath(next) : "/account";

  const billingDate = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(locale, { timeZone: "UTC" }) : "");
  // One line per Stripe status; terminal statuses say what happened, never "renews".
  const billingLine = !billing
    ? null
    : billing.status === "trialing"
      ? billing.cancel_at_period_end
        ? tb("billingTrialEnds", { date: billingDate(billing.trial_end) })
        : tb("billingTrial", { date: billingDate(billing.trial_end) })
      : billing.status === "active"
        ? billing.cancel_at_period_end
          ? tb("billingEnds", { date: billingDate(billing.current_period_end) })
          : tb("billingRenews", { date: billingDate(billing.current_period_end) })
        : billing.status === "past_due"
          ? tb("billingPastDue")
          : billing.status === "unpaid" || billing.status === "paused"
            ? tb("billingUnpaid")
            : billing.status === "incomplete"
              ? tb("billingIncomplete")
              : tb("billingEnded", { date: billingDate(billing.updated_at) });

  // What kind of account this is, how it got that, until when, and what it holds today.
  const tr = await getTranslations();
  const account = summarizeAccount({
    rows: entitlements,
    admin: (user?.app_metadata as { role?: string } | undefined)?.role === "admin",
    now: new Date(),
    flags: { memberExtras: memberExtrasEnabled(), memberPick: memberPickEnabled(), augmentStats: augmentStatsEnabled() },
  });
  const statusLabel =
    account.kind === "vip"
      ? t("statusActiveVip")
      : account.kind === "member"
        ? t("statusActiveMember")
        : account.kind === "trial"
          ? t("statusActiveTrial")
          : account.kind === "overlay_tester"
            ? t("statusActiveOverlayTester")
            : t("statusFree");
  const kindLabel = (kind: string) =>
    kind === "vip" ? t("kindVip") : kind === "member" ? t("kindMember") : kind === "trial" ? t("kindTrial") : t("kindOverlayTester");
  const day = (iso: string) => new Date(iso).toLocaleDateString(locale, { timeZone: "UTC" });
  // Free accounts see the plan cards; a code trial only while checkout can actually keep it going.
  const showPitch = !signedIn || (account.pitch && (account.kind !== "trial" || checkout));
  const statusChips = [
    statusLabel,
    account.source === "subscription" ? t("sourceSubscription") : account.source === "code" ? t("sourceCode") : account.source === "granted" ? t("sourceGranted") : null,
    account.kind ? (account.expiresAt ? `${t("expiresLabel")} ${day(account.expiresAt)}` : t("noExpiry")) : null,
    account.admin ? t("roleAdmin") : null,
  ].filter((c): c is string => c !== null);

  const meta = (user?.user_metadata ?? {}) as Record<string, unknown>;
  const displayName = [meta.full_name, meta.name, user?.email].find((v): v is string => typeof v === "string" && v.trim() !== "") ?? "";
  const initial = displayName ? Array.from(displayName.trim())[0].toUpperCase() : "✓";
  const historyNames = history.length > 0 || memberExtrasEnabled() ? await savedGameNames(locale) : {};

  // localePrefix is "as-needed": en lands on /, other locales keep their prefix.
  const signoutNext = locale === "en" ? "/" : `/${locale}`;

  const faqs: [string, string][] = [
    [tb("faqPlanQ"), tb("faqPlanA", { free: FREE_PLANS_ANON, signed })],
    ...(checkout
      ? ([
          [tb("faqTrialQ"), tb("faqTrialA", { days: TRIAL_DAYS })],
          [tb("faqCancelQ"), tb("faqCancelA")],
        ] as [string, string][])
      : !showPitch
        ? []
        : ([[tb("faqSoonQ"), tb("faqSoonA")]] as [string, string][])),
    [tb("faqDataQ"), tb(providerMessageKey("faqDataA", getStatsProvider()))],
    [tb("faqRiotQ"), tb("faqRiotA")],
  ];

  return (
    <ClientMessages scope="account"><div className="mx-auto max-w-[1100px] pb-[72px] pt-[clamp(32px,5vw,52px)]">
      {returned === "success" && signedIn && (
        <div role="status" className="mb-8 border border-[oklch(0.74_0.19_295_/_0.55)] bg-[var(--color-bg-card)] px-6 py-5">
          <div className="bc-kicker">
            {billing?.status === "trialing" ? tb("successKicker") : billing?.status === "active" ? tb("successKickerPaid") : tb("successKickerPending")}
          </div>
          <div className="mt-2 font-display text-[40px] font-extrabold uppercase leading-[.9] text-[var(--color-text-primary)]">{tb("successTitle")}</div>
          <p className="mt-2 text-[15.5px] text-[var(--color-text-secondary)]">{viewer === "member" ? tb("successBody") : tb("successPending")}</p>
        </div>
      )}
      {returned === "cancel" && (
        <p role="status" className="mb-8 text-[15px] text-[var(--color-text-secondary)]">
          {tb("cancelNote")}
        </p>
      )}

      {viewer === "unknown" ? (
        // Auth too slow to answer: say so instead of asking a signed-in player to sign in again.
        <section>
          <h1 className="bc-h1">{tn("account")}</h1>
          <p role="status" className="bc-lead mt-4">{t("accountSlow")}</p>
        </section>
      ) : !signedIn ? (
        <section className="max-w-[640px]">
          <div className="bc-kicker">{tn("account")}</div>
          <h1 className="bc-h1 mt-2.5">{tn("signIn")}</h1>
          <p className="bc-lead mt-4">{t("signInPrompt", { free: FREE_PLANS_ANON, signed })}</p>
          <div className="mt-4">
            <AuthErrorBanner error={error} />
          </div>
          <div className="mt-6">
            <SignInOptions next={afterSignIn} label={t("signInCta")} />
          </div>
        </section>
      ) : (
        <>
          <header className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-4">
              <span
                aria-hidden="true"
                className="flex h-14 w-14 shrink-0 items-center justify-center bg-[var(--color-neon-primary)] font-display text-[28px] font-extrabold text-[#0b0a10]"
              >
                {initial}
              </span>
              <div className="min-w-0">
                <h1 className="bc-h1 leading-none">{tn("account")}</h1>
                {user?.email && <p className="mt-2 truncate text-[15px] text-[var(--color-text-secondary)]">{user.email}</p>}
                <ul aria-label={t("statusTitle")} className="mt-2.5 flex flex-wrap gap-2" data-account-status>
                  {statusChips.map((chip, i) => (
                    <li
                      key={chip}
                      className={`border px-2 py-1 font-display text-[13px] font-bold uppercase leading-none tracking-[.08em] ${
                        i === 0
                          ? "border-[var(--color-neon-primary)] text-[var(--color-text-primary)]"
                          : "border-[var(--color-border-hover)] text-[var(--color-text-secondary)]"
                      }`}
                    >
                      {chip}
                    </li>
                  ))}
                </ul>
                {account.lapsed && (
                  <p className="mt-2 text-[13.5px] text-[var(--color-text-muted)]">
                    {t("expiredNote", { kind: kindLabel(account.lapsed.kind), date: day(account.lapsed.at) })}
                  </p>
                )}
              </div>
            </div>
            <form action={`/api/auth/signout?next=${encodeURIComponent(signoutNext)}`} method="post">
              <button type="submit" className="bc-btn bc-btn-ghost h-10 px-4 text-[14px]">
                {t("signOut")}
              </button>
            </form>
          </header>

          <AuthErrorBanner error={error} />

          <div className="mt-7 grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(320px,100%),1fr))]">
            {/* One path to the overlay: download, setup tips and device link all live on /overlay. */}
            <section className="bc-card p-5">
              <h2 className="bc-label">{t("overlayTitle")}</h2>
              <p className="mt-2.5 text-[15px] text-[var(--color-text-secondary)]">{t("overlayHasAccess")}</p>
              <Link href="/overlay" className="bc-link mt-3.5 inline-block text-[13px]">
                {t("overlayOpen")} →
              </Link>
            </section>
            {account.admin && (
              <section className="bc-card p-5">
                <h2 className="bc-label">{t("roleAdmin")}</h2>
                <p className="mt-2.5 text-[15px] text-[var(--color-text-secondary)]">{t("adminNote")}</p>
                <Link href="/admin" className="bc-link mt-3.5 inline-block text-[13px]">
                  {t("adminOpen")} →
                </Link>
              </section>
            )}
            {billingLine && (
              <section className="bc-card p-5">
                <h2 className="bc-label">{tb("billingTitle")}</h2>
                <p className="mt-2.5 text-[15px]">{billingLine}</p>
                <div className="mt-4">
                  <ManageBillingButton label={tb("manageBilling")} errorLabel={tb("errPortal")} />
                </div>
              </section>
            )}
            {!billingLine && viewer === "member" && hasCustomer && (
              <section className="bc-card p-5">
                <h2 className="bc-label">{tb("billingTitle")}</h2>
                <p className="mt-2.5 text-[15px] text-[var(--color-text-secondary)]">{tb("manageNote")}</p>
                <div className="mt-4">
                  <ManageBillingButton label={tb("manageBilling")} errorLabel={tb("errPortal")} />
                </div>
              </section>
            )}
          </div>
        </>
      )}

      {signedIn && account.kind && account.benefits.length > 0 && (
        // A paid or granted tier is told what it holds, not sold it again.
        <section id={showPitch ? undefined : "plans"} className="scroll-mt-24 pt-[clamp(40px,6vw,64px)]" data-account-plan>
          <h2 className="bc-h2">{t("planTitle", { plan: kindLabel(account.kind) })}</h2>
          <ul className="mt-5 grid gap-x-8 gap-y-3 border-t border-[var(--color-border-hover)] pt-5 text-[15.5px] font-medium leading-[1.4] text-[var(--color-text-primary)] [grid-template-columns:repeat(auto-fit,minmax(min(320px,100%),1fr))]">
            {account.benefits.map((key) => (
              <li key={key} className="flex gap-2.5">
                <span aria-hidden="true" className="text-[var(--color-neon-primary)]">✓</span>
                <span>{tr(key)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {showPitch && (
      <section id="plans" className="scroll-mt-24 pt-[clamp(40px,6vw,64px)]">
        <h2 className="bc-h2">{tb("title")}</h2>
        <p className="mt-2 max-w-[640px] text-[15.5px] text-[var(--color-text-secondary)]">{tb("lead", { free: FREE_PLANS_ANON, signed })}</p>
        <MembershipPricing
          prices={displayPrices()}
          checkout={checkout}
          viewer={viewer}
          trialDays={TRIAL_DAYS}
          trialEligible={!billing && trialOffered()}
          freePlans={FREE_PLANS_ANON}
          signedInPlans={signed}
          signInNext={afterSignIn}
        />
      </section>
      )}

      {history.length > 0 && (
        <section className="bc-card mt-8 p-5">
          <h2 className="bc-label">{t("historyTitle")}</h2>
          <ul className="mt-2">
            {history.map((row) => (
              <li key={row.id} className="bc-row flex items-center justify-between gap-3 py-2.5 text-sm last:border-b-0">
                <span className="font-semibold">{historyNames[row.champion_slug] ?? row.champion_slug}</span>
                <span className="text-right text-[var(--color-text-muted)]">
                  {t("historyRow", {
                    round: row.round,
                    mode: row.mode === "competitive" ? t("advModeCompetitive") : row.mode === "exploration" ? t("advModeExploration") : row.mode,
                    date: new Date(row.created_at).toLocaleDateString(locale),
                  })}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {signedIn && memberExtrasEnabled() && (
        <div className="mt-8">
          <Link href="/my-games" className="bc-link">
            {tGames("accountLink")} →
          </Link>
          <SavedGames names={historyNames} />
        </div>
      )}

      <h2 className="mb-2 mt-11 font-display text-[34px] font-extrabold uppercase leading-none text-[var(--color-text-primary)]">{tb("faqTitle")}</h2>
      <div className="border-t border-[var(--color-border-default)]">
        {faqs.map(([q, a]) => (
          <details key={q} className="group border-b border-[var(--color-border-default)]">
            <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between font-display text-[19px] font-bold uppercase leading-[1.2] text-[var(--color-text-primary)] marker:hidden">
              {q}
              <span className="text-[var(--color-text-muted)] group-open:hidden">+</span>
              <span className="hidden text-[var(--color-text-muted)] group-open:inline">−</span>
            </summary>
            <p className="pb-[18px] pt-1 text-[15.5px] leading-[1.55] text-[var(--color-text-secondary)]">{a}</p>
          </details>
        ))}
      </div>
    </div></ClientMessages>
  );
}
