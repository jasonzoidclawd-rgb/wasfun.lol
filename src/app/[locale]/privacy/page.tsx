import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { LegalArticle, LegalSection } from "@/components/legal/LegalArticle";
import { CONTACT_EMAIL, PRIVACY_LAST_UPDATED } from "@/lib/site";
import { feedbackEmailEnabled, feedbackPublicEnabled } from "@/lib/feedback/store";
import { deviceLinkEnabled } from "@/lib/plans/flags";
import { pageMetadata } from "@/lib/seo/page-metadata";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "privacy" });
  return pageMetadata({ locale, path: "/privacy", title: t("title"), description: t("intro") });
}

// 9 (reports you send) comes before 8 (contact).
const SECTIONS = [1, 2, 3, 4, 5, 6, 7, 9, 8] as const;

const GOOGLE_AD_SETTINGS_URL = "https://adssettings.google.com";
const ABOUTADS_OPTOUT_URL = "https://www.aboutads.info/choices/";
const GOOGLE_PARTNER_SITES_URL = "https://policies.google.com/technologies/partner-sites";

export default async function PrivacyPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("privacy");
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" }).format(
    new Date(PRIVACY_LAST_UPDATED), // a calendar day: UTC, or a build west of UTC shows the day before
  );

  return (
    <LegalArticle
      title={t("title")}
      subtitle={t("lastUpdated", { date })}
      intro={t("intro")}
    >
      {SECTIONS.map((n) => (
        <LegalSection key={n} heading={t(`s${n}Title`)}>
          {t(`s${n}Body`, { email: CONTACT_EMAIL })}
          {/* What the report form offers right now: said here whenever the form asks for it. */}
          {/* Account-linked games: said whenever /overlay offers the link form. */}
          {n === 2 && deviceLinkEnabled() ? <p className="mt-2">{t("s2Linked")}</p> : null}
          {n === 9 ? <p className="mt-2">{t("s9Status")}</p> : null}
          {n === 9 && feedbackPublicEnabled() ? <p className="mt-2">{t("s9Public")}</p> : null}
          {n === 9 && feedbackEmailEnabled() ? <p className="mt-2">{t("s9Email")}</p> : null}
          {n === 4 ? (
            // AdSense policy: third-party cookie disclosure + ad settings & vendor opt-outs.
            <>
              <p className="mt-2">
                {t.rich("s4Optout", {
                  link: (chunks) => (
                    <a
                      href={GOOGLE_AD_SETTINGS_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline underline-offset-2 hover:text-[var(--color-text-primary)]"
                    >
                      {chunks}
                    </a>
                  ),
                })}
              </p>
              <p className="mt-2">
                {t.rich("s4ThirdParty", {
                  aboutads: (chunks) => (
                    <a
                      href={ABOUTADS_OPTOUT_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline underline-offset-2 hover:text-[var(--color-text-primary)]"
                    >
                      {chunks}
                    </a>
                  ),
                  partner: (chunks) => (
                    <a
                      href={GOOGLE_PARTNER_SITES_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline underline-offset-2 hover:text-[var(--color-text-primary)]"
                    >
                      {chunks}
                    </a>
                  ),
                })}
              </p>
            </>
          ) : null}
        </LegalSection>
      ))}
    </LegalArticle>
  );
}
