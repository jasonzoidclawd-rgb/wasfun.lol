import { getTranslations } from "next-intl/server";

/**
 * A clip in a guide (`{{video:id:start:end}}`), played by YouTube's own player
 * so nothing is re-hosted. The player refuses to load without a referrer
 * (error 153), so the policy is set here. The guide's text says what the clip
 * shows and whose it is.
 */
export async function GuideVideo({ id, start, end }: { id: string; start: string; end: string }) {
  const t = await getTranslations("guides");
  return (
    <iframe
      src={`https://www.youtube-nocookie.com/embed/${id}?start=${start}&end=${end}&rel=0`}
      title={t("videoTitle")}
      loading="lazy"
      referrerPolicy="strict-origin-when-cross-origin"
      allow="encrypted-media; picture-in-picture; fullscreen"
      className="aspect-video w-full border border-[var(--color-border-default)]"
    />
  );
}
