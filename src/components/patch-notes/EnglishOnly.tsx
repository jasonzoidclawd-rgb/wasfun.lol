import type { ReactNode } from "react";

/**
 * A sentence only the English game files carry, folded away on another
 * language's page instead of printed as a wall of English among translated rows.
 * The summary is in the reader's language; what opens is marked as English.
 */
export function EnglishOnly({
  label,
  locale,
  children,
}: {
  label: string;
  locale: string;
  children: ReactNode;
}) {
  return (
    <details lang="en">
      <summary className="cursor-pointer text-[13px] text-[var(--color-text-muted)] hover:text-[var(--color-text-secondary)]">
        <span lang={locale}>{label}</span>
      </summary>
      <div className="mt-2">{children}</div>
    </details>
  );
}
