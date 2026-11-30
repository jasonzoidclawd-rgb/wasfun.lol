import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { REPORT_ID_PATTERN } from "@/lib/feedback/limits";
import { readReportStatus, type ReportStatus } from "@/lib/feedback/store";
import { pageMetadata } from "@/lib/seo/page-metadata";

// Read on every visit: replies arrive through the Feedback to Issues workflow,
// and the page answers `private, no-store`, so Cloudflare never keeps it.
export const dynamic = "force-dynamic";

type Params = { locale: string; id: string };

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { locale, id } = await params;
  const t = await getTranslations({ locale, namespace: "feedback" });
  return {
    ...pageMetadata({ locale, path: `/feedback/r/${REPORT_ID_PATTERN.test(id) ? id : ""}`, title: t("statusTitle") }),
    robots: { index: false, follow: false },
  };
}

async function load(id: string): Promise<ReportStatus | null> {
  if (!REPORT_ID_PATTERN.test(id)) return null;
  try {
    return await readReportStatus(id);
  } catch (error) {
    console.error("feedback status: read failed", error);
    return null;
  }
}

/**
 * One report's page, linked from the thank-you page (and from reply emails):
 * when it came in, whether it is closed, and the replies the team marked for
 * the reporter. It shows nothing the visitor wrote, so a guessed link reveals
 * only the team's answers.
 */
export default async function FeedbackStatusPage({ params }: { params: Promise<Params> }) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("feedback");
  const status = await load(id);
  const day = (iso: string) => new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" }).format(new Date(iso));

  return (
    <section className="mx-auto max-w-[1100px] pb-[72px] pt-[clamp(32px,5vw,52px)]">
      <h1 className="font-display text-[clamp(36px,6vw,72px)] font-extrabold uppercase leading-[.9] text-[var(--color-text-primary)]">
        {t("statusTitle")}
      </h1>
      {!status ? (
        <p className="bc-lead mt-4 max-w-[640px]">{t("statusNotFound")}</p>
      ) : (
        <div className="mt-6 flex max-w-[720px] flex-col gap-5">
          <p className="text-[15.5px] leading-normal text-[var(--color-text-secondary)]">
            {t("statusReceived", { date: day(status.receivedAt) })}
            {status.state === "closed" ? ` · ${t("statusClosed")}` : ""}
          </p>
          <h2 className="bc-label">{t("statusRepliesTitle")}</h2>
          {status.replies.length === 0 ? (
            <p className="text-[15.5px] leading-normal text-[var(--color-text-muted)]">{t("statusNoReply")}</p>
          ) : (
            <ol className="flex flex-col gap-3" role="list">
              {status.replies.map((reply) => (
                <li key={`${reply.at}-${reply.body.length}`} className="bc-card p-5">
                  <div className="text-[13px] text-[var(--color-text-muted)]">{day(reply.at)}</div>
                  <p className="mt-2 whitespace-pre-line text-[15.5px] leading-normal text-[var(--color-text-primary)]">{reply.body}</p>
                </li>
              ))}
            </ol>
          )}
          {status.publicIssueUrl && (
            <a href={status.publicIssueUrl} rel="noopener" target="_blank" className="w-fit font-medium text-[var(--color-neon-primary)] hover:underline">
              {t("statusPublicLink")}
            </a>
          )}
          <p className="text-[13.5px] leading-normal text-[var(--color-text-muted)]">{t("statusKeep")}</p>
        </div>
      )}
      <div className="mt-8">
        <Link href="/feedback" className="bc-btn bc-btn-ghost">
          {t("thanksAnother")}
        </Link>
      </div>
    </section>
  );
}
