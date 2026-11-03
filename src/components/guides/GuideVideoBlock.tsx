import { getTranslations } from "next-intl/server";
import { GUIDE_VIDEOS } from "@/content/guides/videos";
import { VideoFacade } from "@/components/guides/VideoFacade";

/** `{{video:<key>}}`: a credited third-party clip that loads only on press. */
export async function GuideVideoBlock({ videoKey }: { videoKey: string }) {
  const video = GUIDE_VIDEOS[videoKey];
  if (!video) return null;
  const t = await getTranslations("guides");
  return (
    <figure className="flex flex-col gap-2">
      <VideoFacade id={video.id} start={video.start} end={video.end} title={video.title} playLabel={t("videoPlay")} />
      <figcaption className="text-[12.5px] leading-normal text-[var(--color-text-muted)]">
        {t("videoBy", { creator: video.creator })}{" "}
        <a
          href={`https://www.youtube.com/watch?v=${video.id}&t=${video.start}s`}
          target="_blank"
          rel="noopener noreferrer"
          className="text-[var(--color-neon-primary)] underline-offset-2 hover:underline"
        >
          {t("videoOpen")}
        </a>
      </figcaption>
    </figure>
  );
}
