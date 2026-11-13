import { assetSrc } from "@/lib/assets/asset-src";
import { getTranslations } from "next-intl/server";
import { AugmentIcon } from "@/components/augments/AugmentIcon";
import { EntityFrame, frameGrade } from "@/components/entities/EntityFrame";
import type { PatchEntityInfo } from "@/lib/patch-notes/entity-index";

/**
 * Square art for a patch row: augments keep their rarity ring, champions wear
 * their tier in the same chrome frame, items its plain edge, and anything else
 * an initial tile. Items stay ungraded here: build-rate grades read internal
 * data, which the patch-notes routes must never trace
 * (scripts/verify_public_bundle_boundary.py).
 */
export async function PatchEntityIcon({
  type,
  info,
  name,
  rarityLabel,
  retired = false,
  size = 40,
}: {
  type: string;
  info: PatchEntityInfo | null;
  name: string;
  rarityLabel?: string;
  retired?: boolean;
  size?: number;
}) {
  if (type === "augment") {
    return (
      <AugmentIcon
        src={info?.icon}
        name={name}
        rarity={info?.rarity ?? "silver"}
        label={rarityLabel ?? ""}
        retired={retired}
        size={size}
      />
    );
  }
  if (info?.icon && (type === "champion" || type === "item")) {
    const tb = await getTranslations("bc");
    const grade = type === "champion" ? frameGrade(info.tier) : null;
    const label = grade ? tb("tierGrade", { grade }) : undefined;
    return (
      <EntityFrame
        src={info.icon}
        name={name}
        grade={retired ? null : grade}
        label={retired ? undefined : label}
        size={size}
        className={retired ? "opacity-50 grayscale" : ""}
      />
    );
  }
  if (info?.icon) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={assetSrc(info.icon)}
        alt=""
        width={size}
        height={size}
        loading="lazy"
        decoding="async"
        className={`block flex-none border border-[var(--color-border-hover)] bg-[#1f1b2a] object-cover ${retired ? "opacity-50 grayscale" : ""}`}
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className="font-display flex flex-none items-center justify-center border border-[var(--color-border-hover)] bg-[var(--color-bg-elevated)] font-extrabold text-[var(--color-text-muted)]"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.4) }}
    >
      {(name.trim()[0] ?? "?").toUpperCase()}
    </span>
  );
}
