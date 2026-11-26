import { getTranslations } from "next-intl/server";
import { CHANNEL_LABELS, communityLinks } from "@/lib/community/channels";

/**
 * The home page's way into WASFUN.LOL's Discord, with the video channel for
 * the reader's language beside it. Clicks count as `community_click`
 * (`from` = home); each link says which site it leaves to. On desktop it is a
 * card under the hero; on phones it shrinks to one row of two buttons (about
 * 70 px with its gap) so the champions below stay near the first screen, and
 * the heading stays for screen readers.
 */
export async function CommunityCard({ locale }: { locale: string }) {
  const t = await getTranslations("home");
  const links = communityLinks(locale);
  const discord = links.find((l) => l.channel === "discord");
  const youtube = links.find((l) => l.channel === "youtube");
  if (!discord) return null;
  return (
    <section aria-labelledby="home-community" className="pt-6 md:pt-10" data-track-section="community">
      <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-5 md:border md:border-[var(--color-border-default)] md:bg-[var(--color-bg-card)] md:p-[clamp(18px,3vw,28px)]">
        <div className="min-w-0 max-w-[620px] flex-[1_1_320px] max-md:sr-only">
          <div className="bc-kicker">{t("communityKicker")}</div>
          <h2 id="home-community" className="bc-h2 mt-2">{t("communityTitle")}</h2>
          <p className="mt-2.5 text-[15px] leading-normal text-[var(--color-text-secondary)]">{t("communityBody")}</p>
        </div>
        <div className="flex gap-2.5 max-md:w-full md:flex-wrap">
          <a
            href={discord.href}
            target="_blank"
            rel="noopener noreferrer"
            data-track="community_click"
            data-track-channel="discord"
            data-track-from="home"
            className="bc-btn bc-btn-primary max-md:flex-1 max-md:px-3"
          >
            {t("communityDiscord")}{" ↗"}
          </a>
          {youtube && (
            <a
              href={youtube.href}
              target="_blank"
              rel="noopener noreferrer"
              data-track="community_click"
              data-track-channel="youtube"
              data-track-from="home"
              className="bc-btn bc-btn-ghost max-md:px-4"
            >
              {/* on phones the brand alone, so both buttons fit one row in every language */}
              <span className="md:hidden">{CHANNEL_LABELS.youtube}</span>
              <span className="hidden md:inline">{t("communityYoutube")}</span>{" ↗"}
            </a>
          )}
        </div>
      </div>
    </section>
  );
}
