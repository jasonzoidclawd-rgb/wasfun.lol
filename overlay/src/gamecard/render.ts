import type { TierLetter } from "../model/presentation";
import { formatRate, type CardModel } from "./model";
import { BRAND, SOURCE_NAME, type GameCardStrings } from "./strings";

export const CARD_WIDTH = 1200;
const HEADER = 190;
const ROW = 76;
const FOOTER = 96;

/** The grade colors, close to the site's grade frames. */
const TIER_COLOR: Record<TierLetter, string> = {
  "S+": "#ff6b6b",
  S: "#ff9f43",
  A: "#feca57",
  B: "#54a0ff",
  C: "#8395a7",
};

const FONT = 'system-ui, -apple-system, "Segoe UI", "Microsoft JhengHei", "Microsoft YaHei", "Yu Gothic UI", "Malgun Gothic", sans-serif';

export function cardHeight(rows: number): number {
  return HEADER + Math.max(rows, 1) * ROW + FOOTER;
}

/** Draws the card on `canvas`: champion and result, the augments in order with tier and win rate, then the branding. */
export function drawCard(
  canvas: HTMLCanvasElement,
  model: CardModel,
  strings: GameCardStrings,
  language: string,
): void {
  const height = cardHeight(model.rows.length);
  canvas.width = CARD_WIDTH;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const background = ctx.createLinearGradient(0, 0, CARD_WIDTH, height);
  background.addColorStop(0, "#14161c");
  background.addColorStop(1, "#1f2430");
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, CARD_WIDTH, height);

  const accent = model.won ? "#2ecc71" : "#e74c3c";
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, 14, height);

  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#e8eaf0";
  ctx.font = `700 64px ${FONT}`;
  ctx.fillText(model.champion, 64, 98);
  ctx.fillStyle = accent;
  ctx.font = `700 40px ${FONT}`;
  ctx.fillText(model.won ? strings.victory : strings.defeat, 64, 150);
  ctx.fillStyle = "#aab0c0";
  ctx.font = `500 26px ${FONT}`;
  ctx.textAlign = "right";
  ctx.fillText(strings.augments, CARD_WIDTH - 64, 150);

  model.rows.forEach((row, index) => {
    const top = HEADER + index * ROW;
    ctx.fillStyle = "rgba(255,255,255,0.05)";
    ctx.fillRect(64, top, CARD_WIDTH - 128, ROW - 10);

    ctx.textAlign = "left";
    ctx.fillStyle = "#6c7389";
    ctx.font = `600 26px ${FONT}`;
    ctx.fillText(String(index + 1), 84, top + 44);

    if (row.tier) {
      ctx.fillStyle = TIER_COLOR[row.tier];
      ctx.fillRect(132, top + 10, 64, 46);
      ctx.fillStyle = "#14161c";
      ctx.font = `800 30px ${FONT}`;
      ctx.textAlign = "center";
      ctx.fillText(row.tier, 164, top + 44);
    }

    ctx.textAlign = "left";
    ctx.fillStyle = "#e8eaf0";
    ctx.font = `600 32px ${FONT}`;
    ctx.fillText(row.name, 224, top + 45, 560);

    if (row.winRate !== null) {
      ctx.textAlign = "right";
      ctx.fillStyle = "#e8eaf0";
      ctx.font = `700 32px ${FONT}`;
      ctx.fillText(formatRate(row.winRate, language), CARD_WIDTH - 84, top + 45);
      ctx.fillStyle = "#6c7389";
      ctx.font = `500 20px ${FONT}`;
      ctx.fillText(strings.winRate, CARD_WIDTH - 84 - 130, top + 45);
    }
  });

  const footer = height - FOOTER + 50;
  ctx.textAlign = "left";
  ctx.fillStyle = "#e8eaf0";
  ctx.font = `800 34px ${FONT}`;
  ctx.fillText(BRAND, 64, footer);
  if (model.showSource) {
    ctx.textAlign = "right";
    ctx.fillStyle = "#6c7389";
    ctx.font = `500 22px ${FONT}`;
    ctx.fillText(`${strings.source}: ${SOURCE_NAME}`, CARD_WIDTH - 64, footer);
  }
}
