import {
  describeMetricLabel,
  diffRanks,
  diffTags,
  diffText,
  formatNumber,
  parseMetricValue,
  type MetricFieldKey,
} from "@/lib/patch-notes/metric-format";

type Translate = (key: string, values?: Record<string, string | number>) => string;

/** "W · Cooldown", "Attack damage per level", or the raw path when unnamed. */
export function metricLabelText(label: string, t: Translate): string {
  const parsed = describeMetricLabel(label);
  const field = parsed.field ? t(`fields.${parsed.field satisfies MetricFieldKey}`) : null;
  if (parsed.ability) return field ? `${parsed.ability} · ${field}` : parsed.raw.replace(/^abilities\./, "");
  return field ?? parsed.raw;
}

const ARROW = (
  <span aria-hidden="true" className="mx-1.5 text-[var(--color-neon-primary)]">
    →
  </span>
);

/**
 * One field change, written the way Riot's notes read: "24/22/20 → 24/22/18"
 * with the changed ranks lit, tag lists as +added / −removed, and text as a
 * redline (struck removals, highlighted additions).
 */
export function MetricValueDiff({ before, after, locale }: { before: unknown; after: unknown; locale: string }) {
  const a = parseMetricValue(before);
  const b = parseMetricValue(after);

  if (a.type === "number" && b.type === "number") {
    return (
      <span className="font-display tabular text-[16px] font-bold">
        <span className="text-[var(--color-text-muted)]">{formatNumber(a.value, locale)}</span>
        {ARROW}
        <span className="text-[var(--color-text-primary)]">{formatNumber(b.value, locale)}</span>
      </span>
    );
  }

  if (a.type === "numbers" && b.type === "numbers") {
    const ranks = diffRanks(a.values, b.values, locale);
    if (ranks) {
      return (
        <span className="font-display tabular text-[16px] font-bold">
          <span className="text-[var(--color-text-muted)]">{ranks.before.join("/")}</span>
          {ARROW}
          {ranks.after.map((value, idx) => (
            <span key={idx}>
              {idx > 0 ? <span className="text-[var(--color-text-muted)]">/</span> : null}
              <span className={ranks.changed[idx] ? "text-[var(--color-neon-primary)]" : "text-[var(--color-text-primary)]"}>
                {value}
              </span>
            </span>
          ))}
        </span>
      );
    }
  }

  if (a.type === "tags" && b.type === "tags") {
    const { added, removed } = diffTags(a.values, b.values);
    return (
      <span className="flex flex-wrap gap-1.5 text-[13px]">
        {removed.map((tag) => (
          <span key={`-${tag}`} className="border border-[var(--color-accent-god)]/40 px-1.5 py-0.5 text-[var(--color-accent-god)]">
            − {tag}
          </span>
        ))}
        {added.map((tag) => (
          <span key={`+${tag}`} className="border border-[var(--color-wr-high)]/40 px-1.5 py-0.5 text-[var(--color-wr-high)]">
            + {tag}
          </span>
        ))}
      </span>
    );
  }

  const beforeText = a.type === "text" ? a.value : a.type === "empty" ? "" : valueText(a, locale);
  const afterText = b.type === "text" ? b.value : b.type === "empty" ? "" : valueText(b, locale);
  const parts = diffText(beforeText, afterText);
  // A rewrite (no shared text kept) reads better as old above new than inline.
  const rewrite = parts.length === 2 && parts[0].op === "removed" && parts[1].op === "added";
  return (
    <span className="text-[14px] leading-[1.55] text-[var(--color-text-secondary)]">
      {parts.map((part, idx) =>
        part.op === "same" ? (
          <span key={idx}>{part.text}</span>
        ) : part.op === "removed" ? (
          <del key={idx} className={`text-[var(--color-text-muted)] decoration-[var(--color-accent-god)]/70 ${rewrite ? "mb-1 block" : ""}`}>
            {part.text}
          </del>
        ) : (
          <ins key={idx} className={rewrite ? "block text-[var(--color-text-primary)] no-underline" : "bg-[var(--color-neon-primary)]/15 text-[var(--color-text-primary)] no-underline"}>
            {part.text}
          </ins>
        ),
      )}
    </span>
  );
}

function valueText(value: ReturnType<typeof parseMetricValue>, locale: string): string {
  switch (value.type) {
    case "number":
      return formatNumber(value.value, locale);
    case "numbers":
      return value.values.map((number) => formatNumber(number, locale)).join("/");
    case "tags":
      return value.values.join(", ");
    case "text":
      return value.value;
    default:
      return "";
  }
}
