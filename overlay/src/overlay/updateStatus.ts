// The tray's update line, under "Check for updates": which version runs and
// what the last check found, so a check that finds nothing still answers. Pure.

import type { GuideLanguage } from "../setup/strings";
import { TRAY_WORDS, type UpdateWords } from "./trayWords";

export type UpdateProgress =
  | { step: "idle" }
  /**
   * Built without the release key (a test build): the updater cannot run, so
   * "Check for updates" installs the latest release (`release`, when known)
   * over it instead (release_install.rs).
   */
  | { step: "local-build"; release: string | null }
  /** Installed from the Microsoft Store, which updates it. */
  | { step: "store" }
  | { step: "checking" }
  | { step: "current"; at: Date }
  /** Found, and held until the game ends. */
  | { step: "waiting"; version: string }
  | { step: "downloading"; version: string; percent: number | null }
  | { step: "installing"; version: string }
  | { step: "failed"; reason: string; at: Date };

const clock = (at: Date) =>
  `${String(at.getHours()).padStart(2, "0")}:${String(at.getMinutes()).padStart(2, "0")}`;

/** A reason from failureReason in `words`' language; the updater's own text stays as it is. */
function localReason(reason: string, words: UpdateWords): string {
  const english = TRAY_WORDS.en.update.reasons;
  const key = (Object.keys(english) as (keyof UpdateWords["reasons"])[]).find((name) => english[name] === reason);
  return key ? words.reasons[key] : reason;
}

/** The update line in `language` (the client's, uiLocale.tsx; English by default). */
export function updateLine(version: string | null, progress: UpdateProgress, language: GuideLanguage = "en"): string {
  const words = TRAY_WORDS[language].update;
  const running = version ? words.version(version) : words.thisVersion;
  switch (progress.step) {
    case "idle":
      return running;
    case "local-build":
      return words.testBuild(running, progress.release);
    case "store":
      return `${running} · ${words.store}`;
    case "checking":
      return `${running} · ${words.checking}`;
    case "current":
      return `${running} · ${words.current(clock(progress.at))}`;
    case "waiting":
      return `${running} · ${words.waiting(progress.version)}`;
    case "downloading":
      return `${running} · ${words.downloading(progress.version)}${progress.percent === null ? "" : ` ${progress.percent}%`}`;
    case "installing":
      return words.installing(progress.version);
    case "failed":
      return `${running} · ${words.failed(clock(progress.at), localReason(progress.reason, words))}`;
  }
}

/** The updater's error in a few words (tauri-plugin-updater's messages). */
export function failureReason(error: unknown): string {
  const message = String(error instanceof Error ? error.message : error);
  if (/platform/i.test(message)) return TRAY_WORDS.en.update.reasons.platform;
  if (/signature|minisign|pubkey|base64/i.test(message)) return TRAY_WORDS.en.update.reasons.signature;
  if (/valid release JSON|status code|404|50\d/i.test(message)) return TRAY_WORDS.en.update.reasons.server;
  if (/network|dns|connect|timed? ?out|request|offline/i.test(message)) return TRAY_WORDS.en.update.reasons.connection;
  const line = message.split("\n")[0].trim();
  return line.length > 40 ? `${line.slice(0, 39)}…` : line || TRAY_WORDS.en.update.reasons.unknown;
}

/** Whole percent of a download, null while its size is unknown. */
export function downloadPercent(received: number, total: number | undefined): number | null {
  if (!total || total <= 0) return null;
  return Math.min(100, Math.floor((received / total) * 100));
}
