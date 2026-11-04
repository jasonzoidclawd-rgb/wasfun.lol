"use client";

// Keep the repeated SVG tree out of Flight; positions are its only variable data.
export function PerformanceTicks({ positions }: { positions: number[] }) {
  return (
    <svg className="absolute inset-0 h-full w-full overflow-visible" preserveAspectRatio="none" viewBox="0 0 100 28">
      <g stroke="#5d566b" strokeOpacity={0.55} strokeWidth={0.35}>
        {positions.map((x, i) => (
          <path key={i} d={`M${x} 9v10`} vectorEffect="non-scaling-stroke" />
        ))}
      </g>
    </svg>
  );
}
