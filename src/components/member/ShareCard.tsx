"use client";

import { useEffect, useRef, useState } from "react";
import { assetSrc } from "@/lib/assets/asset-src";

/**
 * The recap as one picture to post: drawn in the browser from numbers the page
 * already shows, so nothing about the member leaves the device until they
 * press Share themselves. Phones get the system share sheet with the picture
 * attached; where that is missing the picture is saved instead.
 */

export type ShareCardData = {
  /** Small line under the wordmark, e.g. "ARAM: Mayhem recap · 26.24". */
  tag: string;
  hero: { value: string; label: string };
  /** Up to four. */
  stats: Array<{ value: string; label: string }>;
  /** Up to three, most played first. */
  champions: Array<{ name: string; icon?: string }>;
  /** The line that tells a friend where to get their own. */
  cta: string;
  shareText: string;
  fileName: string;
};

const W = 1080;
const H = 1350;
const PAD = 84;
const NEON = "#b08cff";
const INK = "#f4f2f7";
const MUTED = "#857e93";
const SITE = "wasfun.lol";

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = src;
  });
}

/** Shrinks the type until the text fits the width; canvas has no text wrapping. */
function fitText(ctx: CanvasRenderingContext2D, text: string, family: string, weight: number, size: number, maxWidth: number): number {
  let px = size;
  ctx.font = `${weight} ${px}px ${family}`;
  while (px > 24 && ctx.measureText(text).width > maxWidth) {
    px -= 4;
    ctx.font = `${weight} ${px}px ${family}`;
  }
  return px;
}

async function draw(canvas: HTMLCanvasElement, data: ShareCardData, display: string, body: string): Promise<void> {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  await document.fonts?.ready;
  const icons = await Promise.all(data.champions.slice(0, 3).map((c) => (c.icon ? loadImage(assetSrc(c.icon)) : Promise.resolve(null))));

  ctx.fillStyle = "#0b0a10";
  ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W * 0.82, H * 0.12, 0, W * 0.82, H * 0.12, W * 0.9);
  glow.addColorStop(0, "rgba(176,140,255,0.32)");
  glow.addColorStop(1, "rgba(176,140,255,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = "alphabetic";

  ctx.fillStyle = NEON;
  ctx.fillRect(PAD, PAD + 6, 26, 26);
  ctx.fillStyle = INK;
  ctx.font = `800 50px ${display}`;
  ctx.fillText("WASFUN.LOL", PAD + 44, PAD + 34);
  ctx.fillStyle = NEON;
  fitText(ctx, data.tag.toUpperCase(), display, 700, 34, W - 2 * PAD);
  ctx.fillText(data.tag.toUpperCase(), PAD, PAD + 104);

  ctx.fillStyle = NEON;
  const heroPx = fitText(ctx, data.hero.value, display, 800, 300, W - 2 * PAD);
  ctx.fillText(data.hero.value, PAD - 6, 300 + heroPx * 0.86);
  ctx.fillStyle = INK;
  fitText(ctx, data.hero.label, body, 500, 44, W - 2 * PAD);
  ctx.fillText(data.hero.label, PAD, 300 + heroPx * 0.86 + 70);

  const stats = data.stats.slice(0, 4);
  const top = 720;
  const cell = (W - 2 * PAD) / 2;
  stats.forEach((stat, i) => {
    const x = PAD + (i % 2) * cell;
    const y = top + Math.floor(i / 2) * 170;
    ctx.fillStyle = INK;
    fitText(ctx, stat.value, display, 800, 92, cell - 30);
    ctx.fillText(stat.value, x, y + 84);
    ctx.fillStyle = MUTED;
    fitText(ctx, stat.label, body, 500, 30, cell - 30);
    ctx.fillText(stat.label, x, y + 128);
  });

  const row = 1090;
  const size = 104;
  data.champions.slice(0, 3).forEach((champion, i) => {
    const x = PAD + i * (size + 22);
    ctx.fillStyle = "#221e2e";
    ctx.fillRect(x, row, size, size);
    const icon = icons[i];
    if (icon) ctx.drawImage(icon, x + 3, row + 3, size - 6, size - 6);
    else {
      ctx.fillStyle = INK;
      ctx.font = `800 54px ${display}`;
      ctx.fillText(champion.name.slice(0, 1), x + 34, row + 72);
    }
  });

  ctx.fillStyle = "#221e2e";
  ctx.fillRect(PAD, H - 118, W - 2 * PAD, 2);
  ctx.fillStyle = MUTED;
  fitText(ctx, data.cta, body, 500, 32, W - 2 * PAD - 260);
  ctx.fillText(data.cta, PAD, H - 62);
  ctx.fillStyle = NEON;
  ctx.font = `800 40px ${display}`;
  ctx.fillText(SITE, W - PAD - ctx.measureText(SITE).width, H - 60);
}

const toBlob = (canvas: HTMLCanvasElement): Promise<Blob | null> => new Promise((resolve) => canvas.toBlob(resolve, "image/png"));

export function ShareCard({ data, labels }: { data: ShareCardData; labels: { title: string; lead: string; share: string; save: string; alt: string } }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const displayProbe = useRef<HTMLSpanElement>(null);
  const bodyProbe = useRef<HTMLSpanElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let live = true;
    const el = canvas.current;
    if (!el || !displayProbe.current || !bodyProbe.current) return;
    // The site's font stacks are nested CSS variables; a canvas needs the resolved family names.
    const display = getComputedStyle(displayProbe.current).fontFamily;
    const body = getComputedStyle(bodyProbe.current).fontFamily;
    void draw(el, data, display, body).then(() => {
      if (live) setReady(true);
    });
    return () => {
      live = false;
    };
  }, [data]);

  const save = (blob: Blob) => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = data.fileName;
    link.click();
    URL.revokeObjectURL(url);
  };

  const onShare = async (preferSheet: boolean) => {
    const blob = canvas.current ? await toBlob(canvas.current) : null;
    if (!blob) return;
    const file = new File([blob], data.fileName, { type: "image/png" });
    if (preferSheet && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], text: data.shareText });
      } catch {
        // The member closed the share sheet: nothing to do.
      }
      return;
    }
    save(blob);
  };

  return (
    <section aria-labelledby="share-card" className="border-t border-[var(--color-border-default)] py-[clamp(40px,9vw,96px)]">
      <span ref={displayProbe} className="font-display" hidden />
      <span ref={bodyProbe} style={{ fontFamily: "var(--font-body)" }} hidden />
      <h2 id="share-card" className="bc-h2">{labels.title}</h2>
      <p className="bc-lead mt-3 max-w-[620px]">{labels.lead}</p>
      <canvas
        ref={canvas}
        width={W}
        height={H}
        role="img"
        aria-label={labels.alt}
        className="mt-6 block h-auto w-full max-w-[420px] border border-[var(--color-border-default)]"
      />
      <div className="mt-4 flex w-full max-w-[420px] gap-3">
        <button type="button" className="bc-btn bc-btn-primary flex-1" disabled={!ready} onClick={() => void onShare(true)}>
          {labels.share}
        </button>
        <button type="button" className="bc-btn bc-btn-ghost" disabled={!ready} onClick={() => void onShare(false)}>
          {labels.save}
        </button>
      </div>
    </section>
  );
}
