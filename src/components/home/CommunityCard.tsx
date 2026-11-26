import { getTranslations } from "next-intl/server";
import { communityLinks } from "@/lib/community/channels";

/**
 * The home page's way into WASFUN.LOL's Discord, with the video channel for
 * the reader's language beside it. Clicks count as `community_click`
 * (`from` = home); each link says which site it leaves to.
 */
export async function CommunityCard({ locale }: { locale: string }) {
  const t = await getTranslations("home");
  const links = communityLinks(locale);
  const discord = links.find((l) => l.channel === "discord");
  const youtube = links.find((l) => l.channel === "youtube");
  if (!discord) return null;
  return (
    <section aria-labelledby="home-community" className="pt-10" data-track-section="community">
      <div className="bc-card flex flex-wrap items-center justify-between gap-x-8 gap-y-5 p-[clamp(18px,3vw,28px)]">
        <div className="min-w-0 max-w-[620px] flex-[1_1_320px]">
          <div className="bc-kicker">{t("communityKicker")}</div>
          <h2 id="home-community" className="bc-h2 mt-2">{t("communityTitle")}</h2>
          <p className="mt-2.5 text-[15px] leading-normal text-[var(--color-text-secondary)]">{t("communityBody")}</p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <a
            href={discord.href}
            target="_blank"
            rel="noopener noreferrer"
            data-track="community_click"
            data-track-channel="discord"
            data-track-from="home"
            className="bc-btn bc-btn-primary"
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
              className="bc-btn bc-btn-ghost"
            >
              {t("communityYoutube")}{" ↗"}
            </a>
          )}
        </div>
      </div>
    </section>
  );
}
