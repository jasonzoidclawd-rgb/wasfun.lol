import type { Metadata } from "next";
import { headers } from "next/headers";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { LinkDeviceForm } from "@/components/membership/AccountClient";
import { OverlayDownloadButtons, visitorPlatform } from "@/components/overlay/OverlayDownloadButtons";
import { Link } from "@/i18n/navigation";
import { getGuide } from "@/lib/guides/catalog";
import { LATEST_RELEASE, createOverlayDownloadDeps } from "@/lib/api/deps";
import { availableOverlayPlatforms } from "@/lib/api/downloads";
import { fetchLatestOverlayRelease } from "@/lib/overlay/latest-release";
import { changelogFor } from "@/lib/overlay/changelog";
import { OVERLAY_BADGE_SIZE, OVERLAY_CARDS_SHOT, OVERLAY_REAL_SHOT, OVERLAY_REAL_SHOT_MASKED, OVERLAY_REAL_SHOT_SIZE, OVERLAY_SHOT_SIZE, overlayShot } from "@/lib/overlay/shots";
import { deviceLinkEnabled, overlayDownloadEnabled } from "@/lib/plans/flags";
import { pageMetadata } from "@/lib/seo/page-metadata";
import { augmentStatsEnabled } from "@/lib/stats/kill-switch";
import { createClient } from "@/lib/supabase/server";
import { isAuthRetryableFetchError } from "@supabase/supabase-js";

// The download step depends on who is signed in, so the page renders per request.
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "overlay" });
  return {
    ...pageMetadata({ locale, path: "/overlay", title: t("metaTitle"), description: t("metaDescription") }),
    // not indexed until there is something to download
    ...(overlayDownloadEnabled() ? {} : { robots: { index: false, follow: true } }),
  };
}

/** A failed session lookup leaves the public download available. */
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

/** The visitor's browser, to put their computer's download first; null outside a request. */
async function readUserAgent(): Promise<string | null> {
  try {
    return (await headers()).get("user-agent");
  } catch {
    return null;
  }
}

/**
 * The overlay (v3): what it looks like, what it does and never does, and the
 * one path to it: the download buttons. The pictures are the overlay's real
 * badges over stand-in cards (lib/overlay/shots), captioned as such. Anyone
 * may download without signing in (owner decision 2026-11-04, superseding
 * 2026-10-28 "Sign-in only"); a signed-in visitor also gets the device link
 * and the account link.
 */
export default async function OverlayPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("overlay");
  const tm = await getTranslations("membership");
  const tn = await getTranslations("nav");
  const features = ["letters", "rates", "reroll", "champSelect", "itemSets"] as const;
  const legend = ["letter", "wr", "pr", "change", "reroll", "swap", "collecting"] as const;
  const trust = ["automate", "hidden", "inject", "updates", "riot"] as const;
  const macSteps = ["install", "open", "terms", "record", "update"] as const;
  const badges = overlayShot(locale, "badges");
  const changelog = changelogFor(locale);
  const shot = { width: OVERLAY_SHOT_SIZE.width, height: OVERLAY_SHOT_SIZE.height };
  const open = overlayDownloadEnabled();
  const statsOn = augmentStatsEnabled();
  // how the other in-game helpers compare, in the languages that guide is written in
  const comparison = getGuide("aram-mayhem-overlay-apps-compared", locale);
  const signedIn = open ? await readSignedIn() : false;
  const platforms = availableOverlayPlatforms(createOverlayDownloadDeps().artifactUrl);
  const release = open && platforms.length > 0 ? await fetchLatestOverlayRelease(`${LATEST_RELEASE}/latest.json`) : null;

  return (
    <div className="mx-auto max-w-[1100px] pb-[72px] pt-[clamp(32px,5vw,52px)]">
      <div>
        <div className="bc-kicker">{tn("tools")}</div>
        <h1 className="mt-2.5 max-w-[960px] font-display text-[clamp(40px,6vw,72px)] font-extrabold uppercase leading-[.9] text-[var(--color-text-primary)]">{t("title")}</h1>
        <p className="bc-lead mt-4 max-w-[640px]">{t("lead")}</p>
        {open && (
          <a href="#get" className="bc-btn bc-btn-primary mt-6 inline-flex">
            {t("heroCta")}
          </a>
        )}
      </div>
      {/* The game itself, across the full width so the badges read at about their in-game size */}
      <figure className="mt-8">
        <div className="bc-card overflow-hidden">
          {/* A real in-game screenshot, see public/overlay/real; its badges are covered while augment statistics are off */}
          {/* eslint-disable-next-line @next/next/no-img-element -- a fixed screenshot, not a user upload */}
          <img src={statsOn ? OVERLAY_REAL_SHOT : OVERLAY_REAL_SHOT_MASKED} alt={t("realShotAlt")} {...OVERLAY_REAL_SHOT_SIZE} className="block h-auto w-full" />
        </div>
        <figcaption className="mt-2.5 text-[12.5px] leading-normal text-[var(--color-text-muted)]">{t(statsOn ? "realShotCaption" : "realShotCaptionMasked")}</figcaption>
      </figure>

      <section className="mt-14" aria-labelledby="overlay-legend">
        <h2 id="overlay-legend" className="bc-h2">{t("legendTitle")}</h2>
        <div className="mt-5 grid items-start gap-x-10 gap-y-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="grid grid-cols-2 gap-3">
            <figure className="col-span-2">
              {/* eslint-disable-next-line @next/next/no-img-element -- a fixed rendered picture, see lib/overlay/shots */}
              <img
                src={overlayShot(locale, "badge")}
                alt={t("badgeAlt")}
                width={OVERLAY_BADGE_SIZE.width / 2}
                height={OVERLAY_BADGE_SIZE.height / 2}
                loading="lazy"
                className="block h-auto w-full max-w-[576px]"
              />
            </figure>
            {[
              { src: OVERLAY_CARDS_SHOT, label: t("beforeLabel"), alt: t("beforeAlt") },
              { src: badges, label: t("afterLabel"), alt: t("shotAlt") },
            ].map((f) => (
              <figure key={f.label} className="min-w-0">
                <figcaption className="bc-label mb-2">{f.label}</figcaption>
                {/* eslint-disable-next-line @next/next/no-img-element -- a fixed rendered picture, see lib/overlay/shots */}
                <img src={f.src} alt={f.alt} {...shot} loading="lazy" className="bc-card block h-auto w-full" />
              </figure>
            ))}
            <p className="col-span-2 text-[12.5px] leading-normal text-[var(--color-text-muted)]">{t("shotCaption")}</p>
          </div>
          <dl className="grid gap-3.5">
            {legend.map((k) => (
              <div key={k}>
                <dt className="font-display text-[15px] font-bold uppercase tracking-[.04em] text-[var(--color-text-primary)]">{t(`legend_${k}_term`)}</dt>
                <dd className="mt-0.5 text-[14.5px] leading-normal text-[var(--color-text-secondary)]">{t(`legend_${k}`)}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <div className="mt-14 grid items-start gap-4 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <section id="get" data-track-section={open && platforms.length ? "overlay-download" : undefined}
          className="bc-card scroll-mt-24 p-[clamp(18px,3vw,28px)]" aria-labelledby="overlay-get">
          <h2 id="overlay-get" className="bc-h2">{t("getTitle")}</h2>
          {!open ? (
            <p className="mt-4 text-[15.5px] text-[var(--color-text-secondary)]">{t("notYet")}</p>
          ) : (
            <>
              <div className="mt-5 flex flex-col items-start gap-3">
                <p className="text-[15.5px] leading-normal text-[var(--color-text-secondary)]">{t("readyBody")}</p>
                {platforms.length === 0 ? (
                  <p className="text-[15.5px] text-[var(--color-text-secondary)]">{tm("downloadUnavailable")}</p>
                ) : (
                  <OverlayDownloadButtons
                    platforms={platforms}
                    preferred={visitorPlatform(await readUserAgent())}
                    labels={{
                      windows: { label: t("download"), note: t("downloadWindowsNote") },
                      mac: { label: tm("downloadMac"), note: t("downloadMacNote") },
                    }}
                  />
                )}
                {platforms.includes("mac") && (
                  <p className="text-[13px] leading-normal text-[var(--color-text-muted)]">{t("downloadMacGatekeeper")}</p>
                )}
                {platforms.includes("windows") && (
                  <p className="text-[14px] leading-relaxed text-[var(--color-text-secondary)]">
                    {t("weGameNote")}{" "}
                    <a className="bc-link" href="#overlay-setup">{t("setupTitle")}</a>
                  </p>
                )}
                {release && (
                  <p className="text-[13px] leading-normal text-[var(--color-text-muted)]">
                    {t("currentVersion", {
                      version: release.version,
                      date: new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(release.publishedAt)),
                    })}
                  </p>
                )}
              </div>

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
            <h2 id="overlay-setup" tabIndex={-1} className="bc-label scroll-mt-24">{t("setupTitle")}</h2>
            <ul className="mt-3.5 space-y-2.5 text-[15px] leading-normal text-[var(--color-text-secondary)]" role="list">
              <li>• {t("setupBorderless")}</li>
              <li>• {t("setupFront")}</li>
              <li>• {t("setupHideKey")}</li>
              <li>• {t("setupSmartScreen")}</li>
            </ul>
          </section>
          {platforms.includes("mac") && (
            <section className="bc-card p-[clamp(18px,3vw,28px)]" aria-labelledby="overlay-mac">
              <h2 id="overlay-mac" className="bc-label">{t("macTitle")}</h2>
              <ol className="mt-3.5 list-decimal space-y-2.5 pl-5 text-[15px] leading-normal text-[var(--color-text-secondary)]">
                {macSteps.map((step) => (
                  <li key={step}>{t(`macStep_${step}`)}</li>
                ))}
              </ol>
            </section>
          )}
        </div>
      </div>

      <section className="bc-card mt-4 p-[clamp(18px,3vw,28px)]" aria-labelledby="overlay-changelog">
        <h2 id="overlay-changelog" className="bc-label">{t("changelogTitle")}</h2>
        <p className="mt-2 text-[13px] leading-normal text-[var(--color-text-muted)]">{t("changelogNote")}</p>
        <div className="mt-4 grid gap-6">
          {changelog.map((entry) => (
            <div key={entry.version}>
              <h3 className="font-display text-[15px] font-bold uppercase tracking-[.04em] text-[var(--color-text-primary)]">
                {t("changelogVersion", {
                  version: entry.version,
                  date: new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${entry.date}T00:00:00Z`)),
                })}
              </h3>
              <ul className="mt-2 space-y-2 text-[15px] leading-normal text-[var(--color-text-secondary)]" role="list">
                {entry.items.map((line) => (
                  <li key={line}>• {line}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      <section className="bc-card mt-4 p-[clamp(18px,3vw,28px)]" aria-labelledby="overlay-trust">
        <h2 id="overlay-trust" className="bc-label">{t("trustTitle")}</h2>
        <ul className="mt-3.5 grid gap-x-10 gap-y-2.5 text-[15px] leading-normal text-[var(--color-text-secondary)] md:grid-cols-2" role="list">
          {trust.map((k) => (
            <li key={k}>• {t(`trust_${k}`)}</li>
          ))}
        </ul>
      </section>
      {comparison && (
        <p className="mt-4 text-[14px]">
          <Link href={`/guides/${comparison.slug}`} className="bc-link">
            {comparison.title} →
          </Link>
        </p>
      )}
    </div>
  );
}
