"use client";

import { useState, type CSSProperties } from "react";
import { assetSrc } from "@/lib/assets/asset-src";

/**
 * The art tile inside an EntityFrame. Served from our own /assets/cd mirror
 * (src/lib/assets/asset-src.ts); when it still fails, the tile shows the
 * initial instead of a broken or empty image.
 */
export function EntityArt({
  src,
  name,
  decorative,
  size,
  priority,
  tile,
}: {
  src?: string | null;
  name: string;
  decorative: boolean;
  size: number;
  priority: boolean;
  tile: CSSProperties;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  if (src && src !== failed) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={assetSrc(src)}
        alt={decorative ? "" : name}
        width={size}
        height={size}
        loading={priority ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : undefined}
        decoding="async"
        draggable={false}
        onError={() => setFailed(src)}
        className="tile"
        style={tile}
      />
    );
  }
  return (
    <span className="tile initials" style={{ ...tile, fontSize: Math.round(size * 0.38) }} aria-hidden="true">
      {(name.trim()[0] ?? "?").toUpperCase()}
    </span>
  );
}
