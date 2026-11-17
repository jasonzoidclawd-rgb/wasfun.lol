import type { PatchNote } from "@/lib/types";

export interface PatchHeroChrome {
  heading: string;
  intro: string;
  originalArticle: {
    title: string;
    intro: string;
  } | null;
}

export function formatPatchDate(value: string | null | undefined, locale: string): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  // A bare "2026-11-03" is a calendar day, parsed as UTC midnight: format it in
  // UTC so a build in a zone west of UTC does not show the day before.
  const timeZone = /^\d{4}-\d{2}-\d{2}$/.test(value) ? "UTC" : undefined;
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone }).format(date);
}

export function buildPatchHeroChrome(
  patch: PatchNote,
  locale: string,
  localizedHeading: string,
): PatchHeroChrome {
  const sourceTitle = patch.title ?? "";
  const title = sourceTitle || localizedHeading;
  const intro = patch.intro ?? "";
  if (locale === "en") {
    return {
      heading: title,
      intro,
      originalArticle: null,
    };
  }

  return {
    heading: localizedHeading,
    intro: "",
    originalArticle:
      sourceTitle || intro
        ? {
            title: sourceTitle,
            intro,
          }
        : null,
  };
}
