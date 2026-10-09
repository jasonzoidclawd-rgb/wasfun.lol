import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";

// The overlay finds the League client through files only (Riot's install
// metadata, the client's lockfile and settings) and never reads another
// process's memory; on Windows it opens no other process at all. Opening or
// reading the game process is what anti-cheat flags, so these checks fail if
// such crates or calls come back without review.
//
// Coverage: the overlay's own Cargo.toml, Cargo.lock for the named crates,
// and first-party Rust under src-tauri/src. Dependencies' internals are not
// covered: tao and xcap enable Win32 process features on their own `windows`
// dependency for windowing and capture. xcap opens a window's owner process
// to name its app (`app_name`) or to capture that window, so the overlay
// calls `app_name` only in macOS-only functions and captures monitors only.
const TAURI_DIR = path.join(process.cwd(), "overlay", "src-tauri");

const FORBIDDEN_CRATES = ["sysinfo", "procfs", "ntapi", "process_memory", "read-process-memory"];

const FORBIDDEN_WINDOWS_FEATURES = [
  "Win32_System_Threading",
  "Win32_System_ProcessStatus",
  "Win32_System_Diagnostics_ToolHelp",
  "Win32_System_Diagnostics_Debug",
];

const FORBIDDEN_SOURCE_TOKENS = [
  "sysinfo",
  "OpenProcess",
  "ReadProcessMemory",
  "PROCESS_VM_READ",
  "PROCESS_QUERY_INFORMATION",
  "NtQueryInformationProcess",
  "CreateToolhelp32Snapshot",
  "EnumProcesses",
  "task_for_pid",
  "proc_pidinfo",
  "KERN_PROCARGS",
];

const MACOS_ONLY = '#[cfg(target_os = "macos")]';
const FN_LINE = /^\s*(pub(\([^)]*\))?\s+)?((async|unsafe|const|extern\s+"[^"]*")\s+)*fn\s/;

function rustSources(directory: string): string[] {
  return readdirSync(directory, { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".rs"))
    .map((file) => path.join(directory, file));
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Lines calling `.app_name(` whose enclosing fn is not macOS-only. */
function appNameCallsOutsideMacos(content: string): number[] {
  const lines = content.split("\n");
  const offenders: number[] = [];
  lines.forEach((line, index) => {
    if (!line.includes(".app_name(")) return;
    let fnLine = index;
    while (fnLine >= 0 && !FN_LINE.test(lines[fnLine])) fnLine -= 1;
    if (fnLine <= 0 || lines[fnLine - 1].trim() !== MACOS_ONLY) offenders.push(index + 1);
  });
  return offenders;
}

describe("overlay does not open or read other processes", () => {
  const manifest = readFileSync(path.join(TAURI_DIR, "Cargo.toml"), "utf8");
  const lockfile = readFileSync(path.join(TAURI_DIR, "Cargo.lock"), "utf8");

  test.each(FORBIDDEN_CRATES)("Cargo.toml does not depend on %s", (crate) => {
    const name = escapeRegExp(crate);
    expect(manifest).not.toMatch(new RegExp(`^\\s*"?${name}"?\\s*[.=]`, "m"));
    expect(manifest).not.toMatch(new RegExp(`package\\s*=\\s*"${name}"`));
    expect(manifest).not.toMatch(new RegExp(`^\\[(?:target\\.[^\\]]+\\.)?(?:dev-|build-)?dependencies\\.${name}\\]`, "m"));
  });

  test.each(FORBIDDEN_CRATES)("Cargo.lock does not pull in %s", (crate) => {
    expect(lockfile).not.toMatch(new RegExp(`^name = "${escapeRegExp(crate)}"$`, "m"));
  });

  test.each(FORBIDDEN_WINDOWS_FEATURES)("Cargo.toml does not enable the windows feature %s", (feature) => {
    expect(manifest).not.toContain(`"${feature}"`);
  });

  test("Rust sources use no process listing, opening or memory APIs", () => {
    const sources = rustSources(path.join(TAURI_DIR, "src"));
    expect(sources.length).toBeGreaterThan(0);

    const hits = sources.flatMap((file) => {
      const content = readFileSync(file, "utf8");
      return FORBIDDEN_SOURCE_TOKENS.filter((token) => content.includes(token)).map(
        (token) => `${path.relative(TAURI_DIR, file)}: ${token}`,
      );
    });

    expect(hits).toEqual([]);
  });

  test("window app names are read only on macOS, where no process is opened", () => {
    const offenders = rustSources(path.join(TAURI_DIR, "src")).flatMap((file) =>
      appNameCallsOutsideMacos(readFileSync(file, "utf8")).map(
        (line) => `${path.relative(TAURI_DIR, file)}:${line}`,
      ),
    );

    expect(offenders).toEqual([]);
  });

  test("the app-name check catches a call outside a macOS-only function", () => {
    const unguarded = 'fn find(window: &Window) {\n    let name = window.app_name();\n}\n';
    const guarded = `${MACOS_ONLY}\nfn owner(window: &Window) -> String {\n    window.app_name().unwrap_or_default()\n}\n`;

    const unsafeAfterGuarded = `${guarded}pub(crate) unsafe fn find(window: &Window) {\n    window.app_name();\n}\n`;

    expect(appNameCallsOutsideMacos(unguarded)).toEqual([2]);
    expect(appNameCallsOutsideMacos(guarded)).toEqual([]);
    expect(appNameCallsOutsideMacos(unsafeAfterGuarded)).toEqual([6]);
  });
});
