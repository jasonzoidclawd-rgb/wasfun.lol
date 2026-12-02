import { GoogleSignInButton } from "@/components/auth/GoogleSignInButton";
import type { PlaystyleLabels } from "@/content/playstyles";

/**
 * The playstyle section for a visitor who is not signed in (and the static
 * render, which never knows who is looking): a closed card with the sign-in
 * button, carrying no route counts and no points.
 */
export function ChampionPlaystylesGate({
  championName,
  labels,
  signInNextPath,
}: {
  championName: string;
  labels: PlaystyleLabels;
  /** where sign-in returns to: the champion page rendered with the session */
  signInNextPath: string;
}) {
  return (
    <section aria-labelledby="champion-playstyles-gate" className="border-t border-[var(--color-border-default)] py-10">
      <h2 id="champion-playstyles-gate" className="bc-h2">
        {labels.gateTitle(championName)}
      </h2>
      <div className="mt-4 flex max-w-[640px] flex-col items-start gap-3 border border-[var(--color-border-hover)] bg-[var(--color-bg-card)] p-6 sm:p-8">
        <svg className="h-6 w-6 text-[var(--color-neon-primary)]" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24" aria-hidden>
          <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z" />
        </svg>
        <p className="max-w-[46ch] text-[14.5px] leading-[1.5] text-[var(--color-text-secondary)]">{labels.gateDescription}</p>
        <GoogleSignInButton next={signInNextPath} label={labels.gateSignIn} size="medium" deferScript />
      </div>
    </section>
  );
}
