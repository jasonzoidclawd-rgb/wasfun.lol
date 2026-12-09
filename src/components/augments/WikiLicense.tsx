/**
 * The attribution CC BY-SA asks of LoL Wiki text we show or translate: who
 * wrote it, the licence, and a link to the page it came from.
 */
export function WikiLicense({ text, href, className = "mt-2" }: { text: string; href: string; className?: string }) {
  return (
    <p className={`${className} text-[12.5px] font-medium text-[var(--color-text-muted)]`}>
      <a href={href} target="_blank" rel="noopener noreferrer" className="bc-link">
        {text}
      </a>
    </p>
  );
}
