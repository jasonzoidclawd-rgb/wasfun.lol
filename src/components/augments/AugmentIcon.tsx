"use client";

import { useMemo, useState } from "react";
import { assetSrc } from "@/lib/assets/asset-src";

export type AugmentIconRarity = "prismatic" | "gold" | "silver";

/**
 * CommunityDragon moved augment art between the `cherry` (Arena) and `kiwi`
 * (Mayhem) folders and between `_small` / `_large` files; when one 404s, try
 * the other size, then the other folder, before falling back to initials.
 */
export function iconAlternates(url: string): string[] {
  const i = url.indexOf("/augments/icons/");
  if (i < 0) return [];
  const head = url.slice(0, i);
  const file = url.slice(i + 16);
  const set = head.endsWith("/cherry") ? "cherry" : head.endsWith("/kiwi") ? "kiwi" : "";
  if (!set) return [];
  const root = head.slice(0, head.length - set.length);
  const other = set === "cherry" ? "kiwi" : "cherry";
  const base = file.replace("_small.png", "").replace("_large.png", "");
  const otherSize = file.endsWith("_small.png") ? "large" : "small";
  return [
    `${head}/augments/icons/${base}_${otherSize}.png`,
    `${root}${other}/augments/icons/${base}_small.png`,
    `${root}${other}/augments/icons/${base}_large.png`,
  ];
}

const initials = (s: string) =>
  s
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase() || "?";

/**
 * Augment icon (Broadcast): Riot's art in grayscale inside a rarity ring.
 * `label` is the localized rarity name; `note` (e.g. "Balance in 26.19") marks
 * a change this patch with the corner notch; `retired` swaps the ring for the
 * hatched border and dims the art.
 */
export function AugmentIcon({
  src,
  name,
  rarity,
  label,
  note,
  retired = false,
  size = 40,
}: {
  src?: string | null;
  name: string;
  rarity: string;
  label: string;
  note?: string | null;
  retired?: boolean;
  size?: number;
}) {
  const list = useMemo(() => (src ? [src, ...iconAlternates(src)].map((u) => assetSrc(u)) : []), [src]);
  const [n, setN] = useState(0);
  const tone = retired ? "retired" : rarity === "prismatic" || rarity === "gold" ? rarity : "silver";
  const b = tone === "prismatic" ? 2.5 : 2;
  const inner = size - 2 * b;
  const current = list[n];
  const title = [label, note].filter(Boolean).join(" · ");
  const tile = { left: b, top: b, width: inner, height: inner };
  const notch = Math.max(8, Math.round(size * 0.3));

  return (
    <span role="img" aria-label={`${name}, ${title}`} title={title} className={`aug-icon is-${tone}`} style={{ width: size, height: size }}>
      <span className="ring" aria-hidden="true" />
      {current ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={current}
          src={current}
          alt={name}
          width={size}
          height={size}
          draggable={false}
          loading="lazy"
          decoding="async"
          onError={() => setN((x) => x + 1)}
          className="tile"
          style={tile}
        />
      ) : (
        <span className="tile initials" style={{ ...tile, fontSize: Math.round(size * 0.38) }} aria-hidden="true">
          {initials(name)}
        </span>
      )}
      {note && !retired && <span className="notch" aria-hidden="true" style={{ borderTopWidth: notch, borderLeftWidth: notch }} />}
      {!retired && <span className="sheen" aria-hidden="true" />}
    </span>
  );
}
