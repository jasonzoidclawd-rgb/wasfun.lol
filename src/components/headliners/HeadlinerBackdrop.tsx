import { headlinerArt } from "@/lib/headliner-art";

/**
 * A Headliner band's Riot art behind its card or button: the art fills the box,
 * the band logo (when the art is a logo) sits on the right, and a scrim keeps
 * the text on the left readable. The parent needs `relative isolate
 * overflow-hidden`, and `LOGO_CLEARANCE` on the text when the band has a logo. Decorative only: lazy, no alt, hidden from screen readers.
 * Renders nothing for a band without art, which leaves the plain card.
 */
export function HeadlinerBackdrop({ bandId, scrim = "side" }: { bandId: string; scrim?: "side" | "banner" | "even" }) {
  const art = headlinerArt(bandId);
  if (!art) return null;
  return (
    <span aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
      {art.art && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={art.art.src}
          width={art.art.width}
          height={art.art.height}
          alt=""
          loading="lazy"
          decoding="async"
          className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
          style={{ objectPosition: art.kind === "keyart" ? "center 30%" : "center" }}
        />
      )}
      {art.logo && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={art.logo.src}
          width={art.logo.width}
          height={art.logo.height}
          alt=""
          loading="lazy"
          decoding="async"
          className="absolute right-[5%] top-1/2 h-[72%] w-auto max-w-[30%] -translate-y-1/2 object-contain opacity-75 transition-opacity duration-300 group-hover:opacity-100"
        />
      )}
      <span className={`absolute inset-0 ${SCRIM[scrim]}`} />
    </span>
  );
}

/** Right padding that keeps text off the logo (the logo takes at most 30% + 5%). */
export const LOGO_CLEARANCE = "pr-[36%]";

// The card colour (--color-bg-elevated #221e2e) fading out, so text always sits on
// at least ~70% card colour whatever the art behind it.
const SCRIM = {
  side: "bg-[linear-gradient(90deg,rgb(34_30_46/0.95)_0%,rgb(34_30_46/0.82)_50%,rgb(34_30_46/0.35)_100%)]",
  // a page card (--color-bg-card #13111b): the art fades into the card below the title
  banner: "bg-[linear-gradient(0deg,rgb(19_17_27/1)_0%,rgb(19_17_27/0.8)_45%,rgb(19_17_27/0.25)_100%)]",
  even: "bg-[rgb(34_30_46/0.72)]",
} as const;
