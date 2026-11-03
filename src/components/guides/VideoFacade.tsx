"use client";

import { useState } from "react";

/**
 * A third-party video that loads nothing from the video site until the reader
 * presses play (no cookies, no player script, no extra requests on page load).
 */
export function VideoFacade({
  id,
  start,
  end,
  title,
  playLabel,
}: {
  id: string;
  start: number;
  end: number;
  title: string;
  playLabel: string;
}) {
  const [playing, setPlaying] = useState(false);
  if (playing) {
    return (
      <iframe
        className="aspect-video w-full rounded-[var(--radius-card,8px)] border border-[var(--color-border-default)]"
        src={`https://www.youtube-nocookie.com/embed/${id}?start=${start}&end=${end}&autoplay=1&rel=0`}
        title={title}
        allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
      />
    );
  }
  return (
    <button
      type="button"
      onClick={() => setPlaying(true)}
      aria-label={`${playLabel}: ${title}`}
      className="bc-card flex aspect-video w-full flex-col items-center justify-center gap-3 px-4 text-center text-[var(--color-text-primary)] hover:border-[var(--color-neon-primary)]"
    >
      <span aria-hidden="true" className="text-4xl">▶</span>
      <span className="line-clamp-3 text-[14.5px] font-semibold leading-snug">{title}</span>
      <span className="bc-label">{playLabel}</span>
    </button>
  );
}
