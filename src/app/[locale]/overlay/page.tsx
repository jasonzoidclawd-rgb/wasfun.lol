import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { GoogleSignInButton } from "@/components/auth/GoogleSignInButton";
import { LinkDeviceForm } from "@/components/membership/AccountClient";
import { Link } from "@/i18n/navigation";
import { createOverlayDownloadDeps } from "@/lib/api/deps";
import { availableOverlayPlatforms } from "@/lib/api/downloads";
import { deviceLinkEnabled, overlayDownloadEnabled } from "@/lib/plans/flags";
import { pageMetadata } from "@/lib/seo/page-metadata";
import { createClient } from "@/lib/supabase/server";
import { isAuthRetryableFetchError } from "@supabase/supabase-js";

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

/** null: the session lookup failed; the page then offers the download and the route still asks for sign-in. */
async function readSignedIn(): Promise<boolean | null> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();
    return user ? true : isAuthRetryableFetchError(error) ? null : false;
  } catch {
    return null;
  }
}

/**
 * The overlay (v3): what it does, and the one path to it: sign in → download.
 * Any signed-in account may download (owner decision 2026-10-28); the download
 * route checks the sign-in again, and its refusals land back here.
 */
export default async function OverlayPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("overlay");
  const tm = await getTranslations("membership");
  const tn = await getTranslations("nav");
  const features = ["letters", "topOutlined", "closeCall", "hide"] as const;
  const open = overlayDownloadEnabled();
  const signedIn = open ? await readSignedIn() : false;
  const platforms = availableOverlayPlatforms(createOverlayDownloadDeps().artifactUrl);
  const steps = [t("stepSignIn"), t("stepDownload")];
  const current = signedIn === false ? 0 : 1;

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
              <ol className="mt-5 grid grid-cols-2 gap-px border border-[var(--color-border-default)] bg-[var(--color-border-default)]">
                {steps.map((label, i) => {
                  const state = i < current ? "done" : i === current ? "now" : "todo";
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

              {signedIn === false ? (
                <div className="mt-5 flex flex-col items-start gap-3">
                  <p className="text-[15.5px] leading-normal text-[var(--color-text-secondary)]">{t("signInBody")}</p>
                  <GoogleSignInButton next="/overlay" label={tm("signInCta")} />
                </div>
              ) : (
                <div className="mt-5 flex flex-col items-start gap-3">
                  <p className="text-[15.5px] leading-normal text-[var(--color-text-secondary)]">{t("readyBody")}</p>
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
                </div>
              )}

              {signedIn !== false && deviceLinkEnabled() && (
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

              {signedIn !== false && (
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
