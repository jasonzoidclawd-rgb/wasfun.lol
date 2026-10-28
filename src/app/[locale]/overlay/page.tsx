import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { GoogleSignInButton } from "@/components/auth/GoogleSignInButton";
import { LinkDeviceForm, RedeemForm } from "@/components/membership/AccountClient";
import { Link } from "@/i18n/navigation";
import { createOverlayDownloadDeps } from "@/lib/api/deps";
import { availableOverlayPlatforms } from "@/lib/api/downloads";
import { pickActiveOverlayDownloadEntitlement, type EntitlementRow } from "@/lib/entitlements/core";
import { deviceLinkEnabled, overlayDownloadEnabled } from "@/lib/plans/flags";
import { CONTACT_EMAIL } from "@/lib/site";
import { pageMetadata } from "@/lib/seo/page-metadata";
import { createClient } from "@/lib/supabase/server";

// The download step depends on who is signed in, so the page renders per request.
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "overlay" });
  return {
    ...pageMetadata({ locale, path: "/overlay", title: t("title"), description: t("lead") }),
    // not indexed until there is something to download
    ...(overlayDownloadEnabled() ? {} : { robots: { index: false, follow: true } }),
  };
}

/** anon: sign in first · locked: signed in without a code · ready: may download · unknown: lookup failed, the route still gates. */
type OverlayViewer = { step: "anon" | "locked" | "ready" | "unknown"; expiresAt: string | null };

async function readOverlayViewer(): Promise<OverlayViewer> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return { step: "anon", expiresAt: null };
    const { data, error } = await supabase.from("entitlements").select("kind,status,starts_at,expires_at").eq("user_id", user.id);
    if (error) return { step: "unknown", expiresAt: null };
    const rows = (data as EntitlementRow[]) ?? [];
    const verdict = pickActiveOverlayDownloadEntitlement(rows, new Date());
    if (!verdict.active) return { step: "locked", expiresAt: null };
    const row = rows.find((r) => r.kind === verdict.entitlement.kind && r.status === "active");
    return { step: "ready", expiresAt: row?.expires_at ?? null };
  } catch {
    return { step: "unknown", expiresAt: null };
  }
}

/**
 * The overlay (v3): what it does, and the one path to it. While the overlay is
 * tester-only the path is sign in → tester code → download; the download route
 * still checks the entitlement, and its refusals land back here.
 */
export default async function OverlayPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("overlay");
  const tm = await getTranslations("membership");
  const tn = await getTranslations("nav");
  const features = ["letters", "topOutlined", "closeCall", "hide"] as const;
  const open = overlayDownloadEnabled();
  const { step, expiresAt } = open ? await readOverlayViewer() : { step: "anon" as const, expiresAt: null };
  const platforms = availableOverlayPlatforms(createOverlayDownloadDeps().artifactUrl);
  const requestHref = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent("wasfun.lol overlay tester code")}`;
  const current = step === "anon" ? 0 : step === "locked" ? 1 : 2;
  const steps = [t("stepSignIn"), t("stepCode"), t("stepDownload")];

  return (
    <div className="mx-auto max-w-[1100px] pb-[72px] pt-[clamp(32px,5vw,52px)]">
      <div className="bc-kicker">{tn("tools")}</div>
      <h1 className="mt-2.5 font-display text-[clamp(40px,7vw,84px)] font-extrabold uppercase leading-[.9] text-[var(--color-text-primary)]">{t("title")}</h1>
      <p className="bc-lead mt-4 max-w-[640px]">{t("lead")}</p>

      <div className="mt-8 grid items-start gap-4 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <section id="get" className="bc-card scroll-mt-24 p-[clamp(18px,3vw,28px)]" aria-labelledby="overlay-get">
          <h2 id="overlay-get" className="bc-h2">{t("getTitle")}</h2>
          {!open ? (
            <p className="mt-4 text-[15.5px] text-[var(--color-text-secondary)]">{t("notYet")}</p>
          ) : (
            <>
              <ol className="mt-5 grid grid-cols-3 gap-px border border-[var(--color-border-default)] bg-[var(--color-border-default)]">
                {steps.map((label, i) => {
                  const state = step === "unknown" ? "todo" : i < current ? "done" : i === current ? "now" : "todo";
                  return (
                    <li
                      key={label}
                      aria-current={state === "now" ? "step" : undefined}
                      className={`flex min-h-12 items-center gap-2 bg-[var(--color-bg-card)] px-3 font-display text-[13px] font-bold uppercase leading-tight tracking-[.06em] ${
                        state === "now"
                          ? "text-[var(--color-text-primary)] shadow-[inset_0_-3px_0_var(--color-neon-primary)]"
                          : state === "done"
                            ? "text-[var(--color-text-secondary)]"
                            : "text-[var(--color-text-muted)]"
                      }`}
                    >
                      <span aria-hidden="true" className={state === "done" ? "text-[var(--color-neon-primary)]" : ""}>
                        {state === "done" ? "✓" : i + 1}
                      </span>
                      {label}
                    </li>
                  );
                })}
              </ol>

              {step === "anon" && (
                <div className="mt-5 flex flex-col items-start gap-3">
                  <p className="text-[15.5px] leading-normal text-[var(--color-text-secondary)]">{t("signInBody")}</p>
                  <GoogleSignInButton next="/overlay" label={tm("signInCta")} />
                </div>
              )}

              {step === "locked" && (
                <div className="mt-5 flex flex-col gap-3">
                  <p className="text-[15.5px] leading-normal text-[var(--color-text-secondary)]">{t("codeBody")}</p>
                  <RedeemForm
                    copy={{
                      redeemTitle: "",
                      redeemPlaceholder: tm("redeemPlaceholder"),
                      redeemButton: tm("redeemButton"),
                      redeemSuccess: tm("redeemSuccess"),
                      redeemError: tm("redeemError"),
                      redeemInvalidExpired: tm("redeemInvalidExpired"),
                      redeemAlreadyUsed: tm("redeemAlreadyUsed"),
                      redeemNeedsDevice: tm("redeemNeedsDevice"),
                    }}
                  />
                  <a href={requestHref} className="bc-link text-[13px]">
                    {t("requestCode")}
                  </a>
                </div>
              )}

              {(step === "ready" || step === "unknown") && (
                <div className="mt-5 flex flex-col items-start gap-3">
                  {step === "ready" && (
                    <p className="text-[15.5px] leading-normal text-[var(--color-text-secondary)]">
                      {t("readyBody")}{" "}
                      {expiresAt
                        ? t("accessUntil", { date: new Date(expiresAt).toLocaleDateString(locale, { timeZone: "UTC" }) })
                        : null}
                    </p>
                  )}
                  {platforms.length === 0 ? (
                    <p className="text-[15.5px] text-[var(--color-text-secondary)]">{tm("downloadUnavailable")}</p>
                  ) : (
                    <div className="flex flex-wrap gap-2.5">
                      {platforms.includes("windows") && (
                        // eslint-disable-next-line @next/next/no-html-link-for-pages -- API route returns a file redirect, not an app page.
                        <a href="/api/downloads/overlay?platform=windows" className="bc-btn bc-btn-primary">
                          {t("download")}
                        </a>
                      )}
                      {platforms.includes("mac") && (
                        // eslint-disable-next-line @next/next/no-html-link-for-pages -- API route returns a file redirect, not an app page.
                        <a href="/api/downloads/overlay?platform=mac" className="bc-btn bc-btn-ghost">
                          {tm("downloadMac")}
                        </a>
                      )}
                    </div>
                  )}
                  <p className="text-[13px] leading-normal text-[var(--color-text-muted)]">{tm("alphaWarningTesterOnly")}</p>
                </div>
              )}

              {step !== "anon" && deviceLinkEnabled() && (
                <div className="mt-6 border-t border-[var(--color-border-default)] pt-5">
                  <LinkDeviceForm
                    copy={{
                      linkDeviceTitle: tm("linkDeviceTitle"),
                      linkDeviceHelp: tm("linkDeviceHelp"),
                      linkDevicePlaceholder: tm("linkDevicePlaceholder"),
                      linkDeviceButton: tm("linkDeviceButton"),
                      linkDeviceSuccess: tm("linkDeviceSuccess"),
                      linkDeviceError: tm("linkDeviceError"),
                      linkDeviceInvalidExpired: tm("linkDeviceInvalidExpired"),
                    }}
                  />
                </div>
              )}

              {step !== "anon" && (
                <Link href="/account" className="bc-link mt-6 inline-block text-[13px]">
                  {t("accountLink")}
                </Link>
              )}
            </>
          )}
        </section>

        <div className="flex flex-col gap-4">
          <section className="bc-card p-[clamp(18px,3vw,28px)]" aria-labelledby="overlay-free">
            <h2 id="overlay-free" className="bc-label">{t("freeHeading")}</h2>
            <ul className="mt-3.5 space-y-2 text-[15px] text-[var(--color-text-primary)]" role="list">
              {features.map((f) => (
                <li key={f}>• {t(`free_${f}`)}</li>
              ))}
            </ul>
            <p className="mt-3.5 text-[13px] leading-normal text-[var(--color-text-muted)]">{t("rules")}</p>
          </section>
          <section className="bc-card p-[clamp(18px,3vw,28px)]" aria-labelledby="overlay-setup">
            <h2 id="overlay-setup" className="bc-label">{t("setupTitle")}</h2>
            <ul className="mt-3.5 space-y-2.5 text-[15px] leading-normal text-[var(--color-text-secondary)]" role="list">
              <li>• {t("setupBorderless")}</li>
              <li>• {t("setupFront")}</li>
              <li>• {t("setupSmartScreen")}</li>
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
