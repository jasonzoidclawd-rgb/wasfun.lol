// Riot's localized augment text still carries the template slots CDragon has
// not resolved for that language (`@Haste@`, `@DamageAmp*100@`).
const SLOT = /(@[^@\s]+@)/;

export const hasUnfilledValues = (text: string) => SLOT.test(text);

/**
 * Augment effect text with each unresolved value slot drawn as a muted "?"
 * box instead of the raw token, so a translation missing its numbers reads as
 * missing numbers rather than as broken markup.
 */
export function GameText({ text }: { text: string }) {
  return (
    <>
      {text.split(SLOT).map((part, i) =>
        i % 2 === 1 ? (
          <span
            key={i}
            aria-label="?"
            className="mx-0.5 inline-flex h-[1.15em] min-w-[1.15em] items-center justify-center border border-dashed border-[var(--color-border-hover)] px-0.5 align-[-0.15em] font-display text-[.8em] font-bold leading-none text-[var(--color-text-muted)]"
          >
            ?
          </span>
        ) : (
          part
        ),
      )}
    </>
  );
}
