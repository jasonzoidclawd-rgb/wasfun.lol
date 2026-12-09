"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { formatDecimal } from "@/lib/i18n/format-decimal";
import { nextRoundOdds, RARITIES, type DeckCard, type GameOddsRow, type OfferModelInputs, type Rarity, type ScreenOdds } from "@/lib/offer-odds/model";
import { copy } from "./copy";

const TEXT: Record<Rarity, string> = {
  silver: "text-[var(--color-rarity-silver)]",
  gold: "text-[var(--color-rarity-gold)]",
  prismatic: "text-[var(--color-rarity-prismatic)]",
};

const pct = (p: number) => formatDecimal(p * 100, 1, "zh-TW");

function Pair({ odds, strong = false }: { odds: ScreenOdds; strong?: boolean }) {
  return (
    <td className="px-2 py-1 text-right tabular-nums whitespace-nowrap">
      <span className={strong ? "font-bold" : ""}>{pct(odds.three)}</span>
      <span className="text-[var(--color-text-muted)]"> / {pct(odds.six)}</span>
    </td>
  );
}

export function OfferOddsClient({ champion, champions, cards, rows, model }: {
  champion: string;
  champions: { slug: string; name: string }[];
  cards: (DeckCard & { name: string })[];
  rows: GameOddsRow[];
  model: OfferModelInputs;
}) {
  const router = useRouter();
  const [filter, setFilter] = useState<Rarity | "all">("all");
  const [done, setDone] = useState(0);
  const [last, setLast] = useState<Rarity | undefined>(undefined);
  const [dead, setDead] = useState<ReadonlySet<string>>(new Set());

  const nextRound = done + 1;
  const live = done < 4 && (done === 0 || last !== undefined);
  const next = useMemo(
    () => (live ? nextRoundOdds({ model, cards, round: nextRound, previous: last, dead, trials: 6000 }) : null),
    [live, model, cards, nextRound, last, dead],
  );
  const byslug = new Map(rows.map((r) => [r.slug, r]));
  const shown = cards
    .filter((c) => filter === "all" || c.rarity === filter)
    .sort((a, b) => (next ? next.cards.get(b.slug)!.three - next.cards.get(a.slug)!.three : 0) || byslug.get(b.slug)!.game.three - byslug.get(a.slug)!.game.three);

  const toggle = (slug: string) => setDead((d) => {
    const n = new Set(d);
    if (n.has(slug)) n.delete(slug);
    else n.add(slug);
    return n;
  });

  const button = (active: boolean) =>
    `border px-2 py-1 text-sm ${active ? "border-[var(--color-text-primary)] font-bold" : "border-[var(--color-border-default)] text-[var(--color-text-secondary)]"}`;

  return (
    <section className="mt-4">
      <div className="flex flex-wrap items-center gap-3">
        <label className="text-sm">
          {copy.champion}{" "}
          <select
            className="ml-1 border border-[var(--color-border-default)] bg-transparent px-2 py-1"
            value={champion}
            onChange={(e) => router.push(`?champion=${encodeURIComponent(e.target.value)}`)}
          >
            {champions.map((c) => <option key={c.slug} value={c.slug} className="bg-black">{c.name}</option>)}
          </select>
        </label>
        <div className="flex gap-1">
          {(["all", ...RARITIES] as const).map((r) => (
            <button key={r} type="button" className={button(filter === r)} onClick={() => setFilter(r)}>
              {r === "all" ? copy.rarityAll : copy.rarity[r]}
            </button>
          ))}
        </div>
      </div>

      <div className="glass-card mt-4 p-3">
        <h2 className="font-bold">{copy.liveTitle}</h2>
        <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
          <span>{copy.roundsDone}</span>
          <div className="flex gap-1">
            {[0, 1, 2, 3, 4].map((n) => (
              <button key={n} type="button" className={button(done === n)} onClick={() => { setDone(n); if (n === 0) setLast(undefined); }}>
                {copy.roundsDoneOption(n)}
              </button>
            ))}
          </div>
          {done > 0 && done < 4 && (
            <>
              <span>{copy.lastRarity}</span>
              <div className="flex gap-1">
                {RARITIES.map((r) => (
                  <button key={r} type="button" className={`${button(last === r)} ${TEXT[r]}`} onClick={() => setLast(r)}>{copy.rarity[r]}</button>
                ))}
              </div>
            </>
          )}
          <span className="text-[var(--color-text-muted)]">{copy.deadCount(dead.size)}</span>
          {dead.size > 0 && <button type="button" className={button(false)} onClick={() => setDead(new Set())}>{copy.clear}</button>}
        </div>
        {next && (
          <p className="mt-2 text-sm">
            {copy.nextLabel(nextRound)}：{RARITIES.map((r) => copy.nextRarity(copy.rarity[r], formatDecimal(next.rarity[r] * 100, 0, "zh-TW"))).join(" · ")}
          </p>
        )}
        {done === 4 && <p className="mt-2 text-sm">{copy.over}</p>}
      </div>

      <div className="mt-4 overflow-x-auto">
        <table className="w-full border-collapse text-sm">
          <thead className="text-left text-xs text-[var(--color-text-secondary)]">
            <tr>
              <th className="px-2 py-1">{copy.dead}</th>
              <th className="px-2 py-1">{copy.card}</th>
              {next && <th className="px-2 py-1 text-right">{copy.next}</th>}
              {[1, 2, 3, 4].map((n) => <th key={n} className="px-2 py-1 text-right">{copy.round(n)}</th>)}
              <th className="px-2 py-1 text-right">{copy.game}</th>
            </tr>
            <tr>
              <th colSpan={next ? 8 : 7} className="px-2 pb-2 text-right font-normal">{copy.noReroll} / {copy.rerollAll}（%）</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((c) => {
              const row = byslug.get(c.slug)!;
              const isDead = dead.has(c.slug);
              return (
                <tr key={c.slug} className={`border-t border-[var(--color-border-default)] ${isDead ? "opacity-40" : ""}`}>
                  <td className="px-2 py-1"><input type="checkbox" aria-label={`${copy.dead} ${c.name}`} checked={isDead} onChange={() => toggle(c.slug)} /></td>
                  <td className={`px-2 py-1 font-semibold ${TEXT[c.rarity]}`}>{c.name}</td>
                  {next && <Pair odds={next.cards.get(c.slug)!} strong />}
                  {row.rounds.map((r, i) => <Pair key={i} odds={r} />)}
                  <Pair odds={row.game} strong />
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
