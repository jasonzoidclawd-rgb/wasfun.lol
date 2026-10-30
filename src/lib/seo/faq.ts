/**
 * A page's questions and answers, written from the numbers the page itself
 * shows. Answer engines (Copilot, ChatGPT search, Perplexity, AI Overviews)
 * quote short question-and-answer text more readily than tables, so each
 * answer is one or two complete sentences with the live figure in it. Pure:
 * callers pass finished sentences, and a question whose data is missing (the
 * kill switch, thin data) is simply not passed.
 */

export type FaqItem = { question: string; answer: string };

/** schema.org FAQPage for the same questions, word for word as rendered. */
export function buildFaqJsonLd(items: readonly FaqItem[], url: string, locale: string): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    "@id": `${url}#faq`,
    inLanguage: locale,
    mainEntity: items.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: { "@type": "Answer", text: item.answer },
    })),
  };
}

/** "2026-10-28T16:39:59Z" → "October 28, 2026" / "2026年10月28日", in the page's language (UTC day). */
export function longDate(value: string | null | undefined, locale: string): string | null {
  if (!value) return null;
  const date = new Date(value.length === 10 ? `${value}T00:00:00Z` : value);
  return Number.isNaN(date.getTime()) ? null : new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" }).format(date);
}
