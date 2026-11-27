"use client";

// Keep the repeated SVG tree out of Flight; positions are its only variable data.
// All ticks share one path: a path element per tick was 13 KB per row.
export function PerformanceTicks({ positions }: { positions: number[] }) {
  return (
    <svg className="absolute inset-0 h-full w-full overflow-visible" preserveAspectRatio="none" viewBox="0 0 100 28">
      <path
        d={positions.map((x) => `M${x} 9v10`).join("")}
        stroke="#5d566b"
        strokeOpacity={0.55}
        strokeWidth={0.35}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
