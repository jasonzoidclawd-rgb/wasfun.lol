export type FrameVariant = "chrome" | "tab" | "bar";
export type FrameGrade = "S+" | "S" | "A" | "B" | "C";

const GRADE_CLASS: Record<FrameGrade, string> = { "S+": "g-splus", S: "g-s", A: "g-a", B: "g-b", C: "g-c" };

export const frameGrade = (tier: string | null | undefined): FrameGrade =>
  tier === "S+" || tier === "S" || tier === "A" || tier === "B" ? tier : "C";

/**
 * Champion or item art framed by its strength grade (globals.css `.ent`).
 * `label` names the grade for screen readers, since the frame's color alone
 * carries it visually.
 */
export function EntityFrame({
  src,
  name,
  grade,
  label,
  variant,
  size = 40,
}: {
  src?: string | null;
  name: string;
  grade: FrameGrade;
  label: string;
  variant: FrameVariant;
  size?: number;
}) {
  const b = variant === "chrome" ? (grade === "S+" ? 2.5 : 2) : 0;
  const tile = variant === "chrome" ? { left: b, top: b, width: size - 2 * b, height: size - 2 * b } : undefined;
  return (
    <span
      role="img"
      aria-label={`${name}, ${label}`}
      title={label}
      className={`ent v-${variant} ${GRADE_CLASS[grade]}`}
      style={{ width: size, height: size }}
    >
      {variant === "chrome" && <span className="ring" aria-hidden="true" />}
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" width={size} height={size} loading="lazy" decoding="async" draggable={false} className="tile" style={tile} />
      ) : (
        <span className="tile initials" style={{ ...tile, inset: tile ? undefined : 0, fontSize: Math.round(size * 0.38) }} aria-hidden="true">
          {(name.trim()[0] ?? "?").toUpperCase()}
        </span>
      )}
      {variant === "chrome" && (grade === "S+" || grade === "S") && <span className="sheen" aria-hidden="true" />}
      {variant === "tab" && size >= 28 && (
        <span className="tab" aria-hidden="true" style={{ ["--tab-size" as string]: `${Math.max(9, Math.round(size * 0.22))}px` }}>
          {grade}
        </span>
      )}
      {variant === "bar" && <span className="bar" aria-hidden="true" />}
    </span>
  );
}
