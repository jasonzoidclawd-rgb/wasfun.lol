import { getTranslations } from "next-intl/server";

/** An augment's hand-written key points, numbered, above its effect text. */
export async function AugmentGuide({ name, points }: { name: string; points: string[] }) {
  const t = await getTranslations("augments");
  return (
    <section aria-labelledby="augment-guide">
      <h2 id="augment-guide" className="bc-h2">{t("guideTitle", { name })}</h2>
      <ol className="mt-4 flex max-w-[68ch] flex-col gap-3">
        {points.map((p, i) => (
          <li key={i} className="grid grid-cols-[auto_1fr] items-baseline gap-x-3">
            <span className="font-display text-[20px] font-extrabold leading-none text-[var(--color-neon-primary)] tabular">{i + 1}</span>
            <span className="text-[16.5px] font-medium leading-[1.6] text-[var(--color-text-primary)]">{p}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
