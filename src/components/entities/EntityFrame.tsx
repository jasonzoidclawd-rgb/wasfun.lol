export type FrameGrade = "S+" | "S" | "A" | "B" | "C";

const GRADE_CLASS: Record<FrameGrade, string> = { "S+": "g-splus", S: "g-s", A: "g-a", B: "g-b", C: "g-c" };

/** A champion's tier as a frame grade; anything unknown is ungraded. */
export const frameGrade = (tier: string | null | undefined): FrameGrade | null =>
  tier === "S+" || tier === "S" || tier === "A" || tier === "B" || tier === "C" ? tier : null;

/**
 * Champion or item art in a chrome ring colored by its strength grade
 * (globals.css `.ent`), the counterpart of the augment rarity ring. `label`
 * names the grade for screen readers and the tooltip, since the ring's color
 * alone carries it visually; ungraded art gets a plain edge.
 */
export function EntityFrame({
  src,
  name,
  grade,
  label,
  size = 40,
  priority = false,
  decorative = false,
  className = "",
}: {
  src?: string | null;
  name: string;
  grade: FrameGrade | null;
  label?: string;
  size?: number;
  /** Load the art at once (a page's hero image) instead of when it scrolls near. */
  priority?: boolean;
  /** Hide from screen readers when the name and grade are already written next to it. */
  decorative?: boolean;
  className?: string;
}) {
  const b = grade === "S+" ? 2.5 : grade ? 2 : 1;
  const tile = { left: b, top: b, width: size - 2 * b, height: size - 2 * b };
  return (
    <span
      role={decorative ? undefined : "img"}
      aria-hidden={decorative || undefined}
      aria-label={decorative ? undefined : label ? `${name}, ${label}` : name}
      title={label || undefined}
      className={`ent ${grade ? GRADE_CLASS[grade] : "g-none"} ${className}`}
      style={{ width: size, height: size }}
    >
      <span className="ring" aria-hidden="true" />
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={decorative ? "" : name}
          width={size}
          height={size}
          loading={priority ? "eager" : "lazy"}
          fetchPriority={priority ? "high" : undefined}
          decoding="async"
          draggable={false}
          className="tile"
          style={tile}
        />
      ) : (
        <span className="tile initials" style={{ ...tile, fontSize: Math.round(size * 0.38) }} aria-hidden="true">
          {(name.trim()[0] ?? "?").toUpperCase()}
        </span>
      )}
      {(grade === "S+" || grade === "S") && <span className="sheen" aria-hidden="true" />}
    </span>
  );
}
