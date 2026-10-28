"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { SynergyPanel } from "@/components/augments/SynergyPanel";

/**
 * The members' synergy panel behind a tap, as on /augments where it opens with
 * the row: the gated API is only asked when someone wants the answer, and the
 * prerendered page carries none of the panel's text.
 */
export function SynergyReveal({ augmentId, name, wr }: { augmentId: string; name: string; wr: number | null }) {
  const t = useTranslations("augList");
  const [open, setOpen] = useState(false);
  if (open) return <SynergyPanel augmentId={augmentId} name={name} wr={wr} />;
  return (
    <button type="button" onClick={() => setOpen(true)} data-track="augment_synergy_open" className="bc-btn bc-btn-ghost gap-2.5">
      {t("synTitle")}
      <span className="border border-[oklch(0.74_0.19_295_/_0.6)] px-1.5 py-0.5 font-display text-[11px] font-bold uppercase leading-none tracking-[.08em] text-[var(--color-neon-primary)]">
        {t("synMembers")}
      </span>
    </button>
  );
}
