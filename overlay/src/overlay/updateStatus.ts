// The tray's update line, under "Check for updates": which version runs and
// what the last check found, so a check that finds nothing still answers. Pure.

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

export function updateLine(version: string | null, progress: UpdateProgress): string {
  const running = version ? `Version ${version}` : "This version";
  switch (progress.step) {
    case "idle":
      return running;
    case "local-build":
      return `${running} (test build) · Check for updates installs ${progress.release ? `release ${progress.release}` : "the latest release"}`;
    case "store":
      return `${running} · updates come from the Microsoft Store`;
    case "checking":
      return `${running} · checking for updates…`;
    case "current":
      return `${running} · up to date (checked ${clock(progress.at)})`;
    case "waiting":
      return `${running} · ${progress.version} installs when this game ends`;
    case "downloading":
      return `${running} · downloading ${progress.version}…${progress.percent === null ? "" : ` ${progress.percent}%`}`;
    case "installing":
      return `Installing ${progress.version}…`;
    case "failed":
      return `${running} · update check failed at ${clock(progress.at)} (${progress.reason})`;
  }
}

/** The updater's error in a few words (tauri-plugin-updater's messages). */
export function failureReason(error: unknown): string {
  const message = String(error instanceof Error ? error.message : error);
  if (/platform/i.test(message)) return "no update for this computer yet";
  if (/signature|minisign|pubkey|base64/i.test(message)) return "the download's signature did not match";
  if (/valid release JSON|status code|404|50\d/i.test(message)) return "the update server did not answer";
  if (/network|dns|connect|timed? ?out|request|offline/i.test(message)) return "no connection";
  const line = message.split("\n")[0].trim();
  return line.length > 40 ? `${line.slice(0, 39)}…` : line || "unknown error";
}

/** Whole percent of a download, null while its size is unknown. */
export function downloadPercent(received: number, total: number | undefined): number | null {
  if (!total || total <= 0) return null;
  return Math.min(100, Math.floor((received / total) * 100));
}
