import { RedeemForm } from "@/components/membership/AccountClient";
import { ManageBillingButton } from "@/components/membership/MembershipPricing";
import { AuthErrorBanner } from "@/components/auth/AuthErrorBanner";
import { GoogleSignInButton } from "@/components/auth/GoogleSignInButton";
import { Link } from "@/i18n/navigation";
import {
  pickActiveEntitlement,
  type EntitlementRow,
} from "@/lib/entitlements/core";
import { createClient } from "@/lib/supabase/server";
import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { SavedGames } from "@/components/member/SavedGames";
import { memberExtrasEnabled } from "@/lib/plans/flags";
import { readAugmentsFile, readChampionsFile } from "@/lib/data/read-public-file";
import { localizedName, type LocalizedNameRecord } from "@/lib/i18n/localized-name";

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

export default async function AccountPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ error?: string | string[] }>;
}) {
  const { locale } = await params;
  const { error } = await searchParams;
  setRequestLocale(locale);
  const t = await getTranslations("membership");
  const tn = await getTranslations("nav");

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  // Auth too slow to answer: say so instead of asking a signed-in player to sign in again.
  if (!user && isAuthRetryableFetchError(authError)) {
    return (
      <div className="mx-auto max-w-[760px] pb-[72px] pt-[clamp(32px,5vw,52px)]">
        <h1 className="bc-h1">{tn("account")}</h1>
        <p role="status" className="bc-lead mt-4">{t("accountSlow")}</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-[760px] pb-[72px] pt-[clamp(32px,5vw,52px)]">
        <h1 className="bc-h1">{tn("account")}</h1>
        <div className="mt-4">
          <AuthErrorBanner error={error} />
        </div>
        <p className="bc-lead mt-4">{t("signInPrompt")}</p>
        <div className="mt-6 flex flex-wrap items-center gap-4">
          <GoogleSignInButton next="/account" label={t("signInCta")} />
          <Link href="/membership" className="bc-link text-[13px]">
            {t("lockedCta")} →
          </Link>
        </div>
      </div>
    );
  }

  const [{ data: entitlementRows }, { data: sessionRows }, { data: billingRows }] = await Promise.all([
    supabase.from("entitlements").select("kind,status,starts_at,expires_at").eq("user_id", user.id),
    supabase
      .from("decision_sessions")
      .select("id,champion_slug,mode,round,created_at,result_summary")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(20),
    supabase
      .from("billing_subscriptions")
      .select("status,trial_end,current_period_end,cancel_at_period_end,updated_at")
      .eq("user_id", user.id)
      .order("updated_at", { ascending: false })
      .limit(1),
  ]);
  const tb = await getTranslations("memberPage");
  const billing = ((billingRows as BillingRow[] | null) ?? [])[0] ?? null;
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

  const rows = (entitlementRows as EntitlementRow[]) ?? [];
  const now = new Date();
  const verdict = pickActiveEntitlement(rows, now);
  const activeRow = verdict.active
    ? rows.find((row) => row.kind === verdict.entitlement.kind && row.status === "active")
    : undefined;

  const statusLabel = !verdict.active
    ? t("statusInactive")
    : verdict.entitlement.kind === "member"
      ? t("statusActiveMember")
      : verdict.entitlement.kind === "overlay_tester"
        ? t("statusActiveOverlayTester")
        : t("statusActiveTrial");

  const history = (sessionRows as SessionRow[] | null) ?? [];
  const historyNames = history.length > 0 ? await savedGameNames(locale) : {};
  const isMember = verdict.active && verdict.entitlement.kind === "member";

  // localePrefix is "as-needed": en lands on /, other locales keep their prefix.
  const signoutNext = locale === "en" ? "/" : `/${locale}`;

  return (
    <div className="mx-auto flex max-w-[760px] flex-col gap-4 pb-[72px] pt-[clamp(32px,5vw,52px)]">
      <header className="mb-2 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="bc-h1">{tn("account")}</h1>
          <p className="bc-lead mt-3">{t("subtitle")}</p>
        </div>
        <form action={`/api/auth/signout?next=${encodeURIComponent(signoutNext)}`} method="post">
          <button type="submit" className="bc-btn bc-btn-ghost h-10 px-4 text-[14px]">
            {t("signOut")}
          </button>
        </form>
      </header>

      <AuthErrorBanner error={error} />

      <section className="bc-card p-5">
        <h2 className="bc-label">{t("statusTitle")}</h2>
        <p className="bc-name mt-2.5 text-[22px]">{statusLabel}</p>
        {verdict.active ? (
          <p className="mt-1.5 text-sm text-[var(--color-text-secondary)]">
            {t("expiresLabel")}: {activeRow?.expires_at
              ? new Date(activeRow.expires_at).toLocaleDateString(locale)
              : t("noExpiry")}
          </p>
        ) : null}
        {!isMember ? (
          <Link href="/membership" className="bc-link mt-3.5 inline-block text-[13px]">
            {t("lockedCta")} →
          </Link>
        ) : null}
      </section>

      {/* One path to the overlay: download, tester code and device link all live on /overlay. */}
      <section className="bc-card p-5">
        <h2 className="bc-label">{t("overlayTitle")}</h2>
        <p className="mt-2.5 text-[15px] text-[var(--color-text-secondary)]">
          {t("overlayHasAccess")}
        </p>
        <Link href="/overlay" className="bc-link mt-3.5 inline-block text-[13px]">
          {t("overlayOpen")} →
        </Link>
      </section>

      {billingLine && (
        <section className="bc-card p-5">
          <h2 className="bc-label">{tb("billingTitle")}</h2>
          <p className="mt-2.5 text-[15px]">{billingLine}</p>
          <div className="mt-4">
            <ManageBillingButton label={tb("manageBilling")} errorLabel={tb("errPortal")} />
          </div>
        </section>
      )}

      {!isMember && (
        <section className="bc-card p-5">
          <RedeemForm
            copy={{
              redeemTitle: t("redeemTitle"),
              redeemPlaceholder: t("redeemPlaceholder"),
              redeemButton: t("redeemButton"),
              redeemSuccess: t("redeemSuccess"),
              redeemError: t("redeemError"),
              redeemInvalidExpired: t("redeemInvalidExpired"),
              redeemAlreadyUsed: t("redeemAlreadyUsed"),
              redeemNeedsDevice: t("redeemNeedsDevice"),
            }}
          />
        </section>
      )}

      <section className="bc-card p-5">
        <h2 className="bc-label">{t("historyTitle")}</h2>
        {history.length === 0 ? (
          <p className="mt-2.5 text-sm text-[var(--color-text-muted)]">{t("historyEmpty")}</p>
        ) : (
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
        )}
      </section>

      {memberExtrasEnabled() && <SavedGames names={await savedGameNames(locale)} />}
    </div>
  );
}
