"use client";

import { useId, useState } from "react";
import { formatDecimal } from "@/lib/i18n/format-decimal";
import type { Metric } from "@/lib/vitals/reports";
import { summarizeSeries } from "@/lib/vitals/overview";
import styles from "./vitals.module.css";

const dateFormat = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "Asia/Taipei" });
const number = new Intl.NumberFormat("en");
const dayMs = 86_400_000;
const coord = (n: number) => String(Math.round(n * 10) / 10);

function contiguousSpans(points: Metric[], x: (day: string) => number, y: (value: number) => number) {
  const spans: { line: string; area: string }[] = [];
  let coords: string[] = [];
  let areaStartX = 0;
  let lastX = 0;
  const baseline = 116;

  const flush = () => {
    if (coords.length >= 2) {
      spans.push({
        line: `M ${coords.join(" L ")}`,
        area: `M ${coord(areaStartX)} ${baseline} L ${coords.join(" L ")} L ${coord(lastX)} ${baseline} Z`,
      });
    }
    coords = [];
  };

  for (let i = 0; i < points.length; i++) {
    const prev = points[i - 1];
    if (prev && Date.parse(points[i].day) - Date.parse(prev.day) !== dayMs) flush();
    const px = x(points[i].day);
    const py = y(points[i].value);
    if (!coords.length) areaStartX = px;
    lastX = px;
    coords.push(`${coord(px)} ${coord(py)}`);
  }
  flush();
  return spans;
}

export function ChartCard({
  title,
  note,
  points,
  accent,
  bars = false,
  mode = "flow",
}: {
  title: string;
  note: string;
  points: Metric[];
  accent: "jade" | "violet";
  bars?: boolean;
  mode?: "flow" | "cumulative";
}) {
  const gradId = useId();
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const stats = summarizeSeries(points, mode);
  const sorted = [...points].sort((a, b) => a.day.localeCompare(b.day));
  const max = Math.max(4, ...sorted.map(({ value }) => value));
  const step = Math.ceil(max / 4);
  const start = Date.parse(sorted[0]?.day ?? "");
  const elapsed = (Date.parse(sorted.at(-1)?.day ?? "") - start) / dayMs;
  const x = (day: string) => (elapsed > 0 ? 46 + ((Date.parse(day) - start) / dayMs / elapsed) * 459 : 275);
  const y = (value: number) => 116 - (value / (step * 4)) * 98;
  const barWidth = Math.max(3, Math.min(22, 300 / Math.max(1, elapsed)));

  const hovered = hoverIndex !== null ? sorted[hoverIndex] ?? null : null;
  const displayPoint = hovered ?? stats.latest;
  const displayValue =
    displayPoint && !(displayPoint.capped && displayPoint.value === 0)
      ? `${number.format(displayPoint.value)}${displayPoint.capped ? "+" : ""}`
      : "—";
  const displayDay = displayPoint ? dateFormat.format(new Date(displayPoint.day)) : null;

  const spans = !bars && sorted.length > 1 ? contiguousSpans(sorted, x, y) : [];
  const tickIndices = new Set<number>();
  if (sorted.length > 0) {
    tickIndices.add(0);
    tickIndices.add(sorted.length - 1);
    if (sorted.length >= 6) {
      tickIndices.add(Math.floor((sorted.length - 1) / 3));
      tickIndices.add(Math.floor(((sorted.length - 1) * 2) / 3));
    } else if (sorted.length >= 4) {
      tickIndices.add(Math.floor((sorted.length - 1) / 2));
    }
  }

  return (
    <figure className={styles.chart} data-accent={accent}>
      <figcaption>
        <div className={styles.chartTop}>
          <h3>{title}</h3>
          {displayDay && <span className={styles.chartHover}>{hovered ? `${displayDay}: ${displayValue}` : `Latest ${displayDay}`}</span>}
        </div>
        <div className={styles.chartHeadRow}>
          <strong>{displayValue}</strong>
          <div className={styles.chartChips}>
            {mode === "flow" && stats.total !== null && (
              <span className={styles.chip}>
                Total {number.format(stats.total)}{stats.hasCapped ? "+" : ""}
              </span>
            )}
            {mode === "flow" && stats.avg !== null && (
              <span className={styles.chip}>
                Avg/d {stats.avg < 10 ? formatDecimal(stats.avg, 1, "en") : number.format(Math.round(stats.avg))}
              </span>
            )}
            {mode === "flow" && stats.trend && stats.trend.deltaPct !== null && (
              <span
                className={styles.chip}
                data-tone={stats.trend.deltaPct > 2 ? "jade" : stats.trend.deltaPct < -2 ? "rose" : "neutral"}
              >
                {stats.trend.deltaPct > 0 ? "+" : ""}
                {formatDecimal(stats.trend.deltaPct, 0, "en")}% vs prior {stats.trend.windowSize}d
              </span>
            )}
            {mode === "cumulative" && stats.periodGain !== null && (
              <span className={styles.chip} data-tone={stats.periodGain > 0 ? "jade" : "neutral"}>
                {stats.periodGain > 0 ? "+" : ""}
                {number.format(stats.periodGain)} in {stats.count}d
              </span>
            )}
          </div>
        </div>
        <span>{note}</span>
      </figcaption>
      {sorted.length > 0 ? (
        <svg viewBox="0 0 540 152" aria-label={`${title} chart`} onMouseLeave={() => setHoverIndex(null)}>
          {!bars && spans.length > 0 && (
            <defs>
              <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--series)" stopOpacity="0.26" />
                <stop offset="100%" stopColor="var(--series)" stopOpacity="0.01" />
              </linearGradient>
            </defs>
          )}
          {[0, 1, 2, 3, 4].map((tick) => (
            <g key={tick}>
              <line x1="36" x2="519" y1={y(tick * step)} y2={y(tick * step)} className={styles.gridline} />
              <text x="30" y={y(tick * step) + 4} textAnchor="end">
                {number.format(tick * step)}
              </text>
            </g>
          ))}
          {!bars &&
            spans.map((span, idx) => (
              <g key={idx}>
                <path d={span.area} fill={`url(#${gradId})`} />
                <path d={span.line} fill="none" className={styles.seriesLine} />
              </g>
            ))}
          {hovered && (
            <line
              x1={x(hovered.day)}
              x2={x(hovered.day)}
              y1="16"
              y2="116"
              className={styles.chartCrosshair}
            />
          )}
          {sorted.map((point, index) => {
            const active = hoverIndex === index;
            const px = x(point.day);
            const py = y(point.value);
            return (
              <g
                key={point.day}
                tabIndex={0}
                onMouseEnter={() => setHoverIndex(index)}
                onFocus={() => setHoverIndex(index)}
                onBlur={() => setHoverIndex(null)}
                className={styles.chartPoint}
              >
                <title>
                  {[dateFormat.format(new Date(point.day)), number.format(point.value) + (point.capped ? "+" : "")].join(" · ")}
                </title>
                <rect x={px - 6} y="16" width="12" height="104" fill="transparent" />
                {bars ? (
                  <rect
                    x={px - barWidth / 2}
                    y={py}
                    width={barWidth}
                    height={Math.max(2, 116 - py)}
                    rx="2.5"
                    opacity={active ? 1 : point.capped ? 0.38 : 0.88}
                  />
                ) : (
                  <circle cx={px} cy={py} r={active ? 4.5 : sorted.length > 22 ? 2.2 : 3} />
                )}
                {tickIndices.has(index) ? (
                  <text x={px} y={142} textAnchor="middle">
                    {dateFormat.format(new Date(point.day))}
                  </text>
                ) : null}
              </g>
            );
          })}
        </svg>
      ) : null}
      {sorted.length > 0 ? (
        <details className={styles.chartDetails}>
          <summary>
            {title} · {sorted.length} snapshots (newest first)
          </summary>
          <dl className={styles.rows}>
            {[...sorted].reverse().map(({ day, value, capped }) => (
              <div key={day}>
                <dt>{day}</dt>
                <dd>
                  {number.format(value)}
                  {capped ? "+" : ""}
                </dd>
              </div>
            ))}
          </dl>
        </details>
      ) : null}
    </figure>
  );
}
