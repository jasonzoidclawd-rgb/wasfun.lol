import type { OverlayPlatform } from "@/lib/api/downloads";

/** Windows 11's four panes and Apple's logo (Simple Icons, CC0), drawn in the button's text color. */
const ICONS: Record<OverlayPlatform, string> = {
  windows: "M0 0h11.377v11.372H0Zm12.623 0H24v11.372H12.623ZM0 12.623h11.377V24H0Zm12.623 0H24V24H12.623Z",
  mac: "M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701",
};

/** The platform a visitor's browser runs on, to put its download first; null when it is neither. */
export function visitorPlatform(userAgent: string | null): OverlayPlatform | null {
  if (!userAgent) return null;
  if (/Windows/i.test(userAgent)) return "windows";
  if (/Macintosh|Mac OS X/i.test(userAgent) && !/iPhone|iPad|iPod/i.test(userAgent)) return "mac";
  return null;
}

export interface OverlayDownloadButtonsProps {
  platforms: readonly OverlayPlatform[];
  /** Drawn first and filled; the others are outlined. Windows when the visitor's platform is unknown. */
  preferred: OverlayPlatform | null;
  labels: Record<OverlayPlatform, { label: string; note: string }>;
}

/**
 * One wide button per platform with an installer, each with its logo and
 * what it runs on. The links go through the download route, which checks the
 * sign-in and redirects to the file.
 */
export function OverlayDownloadButtons({ platforms, preferred, labels }: OverlayDownloadButtonsProps) {
  const first = preferred && platforms.includes(preferred) ? preferred : platforms[0];
  const ordered = [first, ...platforms.filter((p) => p !== first)];
  return (
    <div className={`grid w-full gap-2.5 ${ordered.length > 1 ? "sm:grid-cols-2" : "sm:max-w-[360px]"}`}>
      {ordered.map((platform) => (
        <a
          key={platform}
          href={`/api/downloads/overlay?platform=${platform}`}
          data-platform={platform}
          className={`bc-dl ${platform === first ? "bc-dl-primary" : "bc-dl-ghost"}`}
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" className="bc-dl-icon">
            <path d={ICONS[platform]} fill="currentColor" />
          </svg>
          <span className="flex min-w-0 flex-col gap-1">
            <span className="bc-dl-label">{labels[platform].label}</span>
            <span className="bc-dl-note">{labels[platform].note}</span>
          </span>
          <span aria-hidden="true" className="bc-dl-arrow">
            ↓
          </span>
        </a>
      ))}
    </div>
  );
}
