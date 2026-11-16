import { useEffect, useState } from "react";
import { Badge, type BadgeCombo, type BadgeSwap } from "../overlay/Badge";
import { BADGE_ANCHORS } from "../calibration";
import type { TierLetter } from "../model/presentation";
import type { AugmentRate, RerollOdds } from "../model/reroll";
import { PanelView } from "../champselect/ChampSelectPanel";
import { panelRows, parseChampionStrength, teamRows, teamStrength, type ChampionCatalog } from "../model/champSelect";
import "../fonts.css";
import "../overlay/overlay.css";
import "./shots.css";

/**
 * Pictures of the overlay for the website (scripts/render-shots.mjs), drawn by
 * the real Badge over stand-in cards: no game art, and the numbers are samples
 * (the website captions them so). Only `vite dev` serves this page; the
 * overlay build ships index.html alone.
 *
 * ?scene=cards   three cards, no overlay (the "before")
 * ?scene=badges  the same cards with their badges (the "after")
 * ?scene=reroll  the badges, then a reroll replaces the third card 2 s in
 * ?scene=panel   the champion select panel with the build path and best augment pairs
 * ?scene=combo   the badges on a second pick, two cards naming the earlier card they pair with
 */

const rate = (wr: number, pr: number, wrChange: number | null, prChange: number | null): AugmentRate => ({
  wr,
  pr,
  rarity: "gold",
  picks: { "2": wr },
  prPicks: { "2": pr },
  wrChange,
  prChange,
});

type Card = { tier: TierLetter; rate: AugmentRate; reroll: RerollOdds | null; swap?: BadgeSwap | null };

const FIRST: Card[] = [
  { tier: "A", rate: rate(53.8, 9.2, 0.6, -0.3), reroll: null },
  { tier: "S", rate: rate(56.4, 14.1, 1.4, 0.8), reroll: { up: 0.18, poolSize: 34, best: 1 } },
  { tier: "C", rate: rate(47.9, 3.6, -1.1, -0.2), reroll: null },
];
const REROLLED: Card = {
  tier: "A",
  rate: rate(54.6, 8.7, 0.4, 0.1),
  reroll: null,
  swap: { fromTier: "C", change: { direction: "up", points: 6.7 } },
};

// Jax on 26.21: 轟鳴低音 and 祕術拳擊 were offered on the first screen.
const COMBO_PARTNERS: Record<string, string[]> = {
  "zh-TW": ["轟鳴低音", "祕術拳擊"],
  en: ["The Boom and the Bass", "Mystic Punch"],
};
const comboFor = (index: number): BadgeCombo | null => {
  const [boom, punch] = COMBO_PARTNERS[navigator.language] ?? COMBO_PARTNERS.en;
  if (index === 0) return { partner: boom, vs: 1.8 };
  if (index === 2) return { partner: punch, vs: -1.0 };
  return null;
};

function StandInCard({ x, tint }: { x: number; tint: number }) {
  return (
    <div className="shot-card" style={{ left: `${x * 100}%`, ["--tint" as string]: tint }}>
      <span className="shot-icon" />
      <span className="shot-line wide" />
      <span className="shot-line" />
      <span className="shot-text first" />
      <span className="shot-text" />
      <span className="shot-text" />
      <span className="shot-text short" />
      <span className="shot-gem" />
    </div>
  );
}

// Jax on 26.21, with his best augment pairs as the site served them.
const PANEL_CATALOG = parseChampionStrength({
  champions: [
    { id: 24, slug: "jax", tier: "S", rank: 20, wr: 53.8, pr: 8.1 },
    { id: 4, slug: "twistedfate", tier: "S+", rank: 2, wr: 57.2, pr: 10.8 },
    { id: 17, slug: "teemo", tier: "C", rank: 160, wr: 46.5, pr: 2 },
  ],
}) as ChampionCatalog;
const PANEL_VIEW = { own: 24, team: [24], bench: [4, 17] };
const PANEL_NAMES: Record<string, Record<number, string>> = {
  "zh-TW": { 24: "賈克斯", 4: "逆命", 17: "提摩" },
  en: { 24: "Jax", 4: "Twisted Fate", 17: "Teemo" },
};
const PANEL_KEYS: Record<string, { styles: [string, string]; keys: [string, string, string] }> = {
  "zh-TW": { styles: ["戰士", "暴擊"], keys: ["轟鳴低音", "全面擊潰", "小蜜蜂！"] },
  en: { styles: ["Bruiser", "Crit"], keys: ["The Boom and the Bass", "Take'em Down Down Down", "BEES!"] },
};

function Panel() {
  const lang = navigator.language in PANEL_KEYS ? navigator.language : "en";
  const { styles, keys } = PANEL_KEYS[lang];
  const core = [
    { id: "3078", name: "Trinity Force" },
    { id: "3053", name: "Sterak's Gage" },
    { id: "3065", name: "Spirit Visage" },
  ];
  return (
    <PanelView
      rows={panelRows(PANEL_VIEW, PANEL_CATALOG)}
      team={teamRows(PANEL_VIEW, PANEL_CATALOG)}
      teamSum={teamStrength(PANEL_VIEW, PANEL_CATALOG)}
      own={24}
      build={null}
      styles={[
        {
          key: "bruiser",
          name: styles[0],
          pr: 62.4,
          core,
          coreWr: 51.2,
          augments: [
            { slug: "a", name: keys[0], wr: 54.3, why: "played" },
            { slug: "b", name: keys[1], wr: 52.8, why: "played" },
          ],
        },
        { key: "crit", name: styles[1], pr: 30.1, core, coreWr: 50.3, augments: [{ slug: "c", name: keys[2], wr: 61.2, why: "best" }] },
      ]}
      icons={new Map()}
      nameOf={(id) => PANEL_NAMES[lang][id] ?? String(id)}
      locale={navigator.language}
      failure={null}
    />
  );
}

export function Shots() {
  // The page is the game window: shoot it at the resolution to show (1920 x 1080 reads like a real screen).
  const W = window.innerWidth;
  const H = window.innerHeight;
  const scene = new URLSearchParams(location.search).get("scene") ?? "badges";
  const [rolled, setRolled] = useState(false);
  useEffect(() => {
    if (scene !== "reroll") return;
    const id = setTimeout(() => setRolled(true), 2000);
    return () => clearTimeout(id);
  }, [scene]);
  if (scene === "panel") return <Panel />;
  const cards = rolled ? [FIRST[0], FIRST[1], REROLLED] : FIRST;
  return (
    <div className="shot-stage" style={{ width: W, height: H }} data-ready="">
      {BADGE_ANCHORS.map((a, i) => (
        <StandInCard key={`${i}-${rolled && i === 2}`} x={a.x} tint={i === 2 && rolled ? 200 : 30 + i * 60} />
      ))}
      {scene !== "cards" &&
        cards.map((c, i) => (
          <Badge
            key={`${i}-${c.tier}-${!!c.swap}`}
            tier={c.tier}
            rate={c.rate}
            reroll={c.reroll}
            pick={2}
            swap={c.swap ?? null}
            combo={scene === "combo" ? comboFor(i) : null}
            position={{ left: `${BADGE_ANCHORS[i].x * W}px`, top: `${BADGE_ANCHORS[i].y * H}px` }}
          />
        ))}
    </div>
  );
}
