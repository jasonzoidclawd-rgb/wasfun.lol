/**
 * The overlay's installer and update files, served from wasfun.lol itself
 * (owner request 2026-12-17: mainland Chinese players must be able to
 * download, and GitHub, where releases are published, is often slow or
 * blocked there; whether wasfun.lol is reachable there is unverified, but
 * the site already has mainland visitors).
 *
 * The release workflow (release-overlay.yml, "Publish to wasfun.lol
 * downloads") runs on the Mac mini that hosts the site and copies each
 * release into a folder the site reads:
 *
 *   <root>/current.json        {"version": "0.3.21"}, written last
 *   <root>/latest.json         the updater manifest, with wasfun.lol URLs
 *   <root>/<version>/<file>    installer, update archive, Mac zip
 *
 * The files carry the same updater signatures as the GitHub copies: an
 * installed overlay checks them against its built-in key wherever they come
 * from. The installer the website button gives has no such check (neither
 * does GitHub's), so a folder or file anyone could write is never served.
 */
import { createReadStream, promises as fs } from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import type { OverlayPlatform } from "./downloads";

export const OVERLAY_FILES_DIR = "/Users/Shared/wasfun-downloads";

export function overlayFilesDir(): string {
  return process.env.WASFUN_OVERLAY_DOWNLOADS_DIR?.trim() || OVERLAY_FILES_DIR;
}

const VERSION = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/;

/** The version-free installer names the release carries (release-overlay.yml). */
export const INSTALLER_NAME: Record<OverlayPlatform, string> = {
  windows: "wasfun.lol_x64-setup.exe",
  mac: "wasfun.lol_aarch64.zip",
};

/** The update files latest.json points at: `wasfun.lol_<version>_<suffix>`. */
const UPDATE_FILE = /^wasfun\.lol_(\d{1,4}\.\d{1,4}\.\d{1,4})_(x64-setup\.exe|aarch64\.app\.tar\.gz)$/;

export function updateFilePlatform(version: string, name: string): OverlayPlatform | null {
  const match = UPDATE_FILE.exec(name);
  if (!match || match[1] !== version) return null;
  return match[2] === "x64-setup.exe" ? "windows" : "mac";
}

export interface LocalFile {
  path: string;
  size: number;
}

/** Only what the release workflow's user can write is served. */
async function trusted(target: string, kind: "dir" | "file"): Promise<{ size: number } | null> {
  try {
    const stat = await fs.lstat(target);
    if (kind === "dir" ? !stat.isDirectory() : !stat.isFile()) return null;
    if (stat.mode & 0o002) return null;
    return { size: stat.size };
  } catch {
    return null;
  }
}

/** The release the folder holds now, or null when it holds none. */
export async function currentVersion(root: string): Promise<string | null> {
  if (!(await trusted(root, "dir"))) return null;
  const file = path.join(root, "current.json");
  if (!(await trusted(file, "file"))) return null;
  try {
    const version = (JSON.parse(await fs.readFile(file, "utf8")) as { version?: unknown }).version;
    return typeof version === "string" && VERSION.test(version) ? version : null;
  } catch {
    return null;
  }
}

/** One file of one release, when the name is one the release publishes. */
export async function releaseFile(root: string, version: string, name: string): Promise<LocalFile | null> {
  if (!VERSION.test(version)) return null;
  if (name !== INSTALLER_NAME.windows && name !== INSTALLER_NAME.mac && !updateFilePlatform(version, name)) return null;
  if (!(await trusted(root, "dir"))) return null;
  const directory = path.join(root, version);
  if (!(await trusted(directory, "dir"))) return null;
  const file = path.join(directory, name);
  const found = await trusted(file, "file");
  return found && found.size > 0 ? { path: file, size: found.size } : null;
}

/** The current release's installer for the website button. */
export async function currentInstaller(root: string, platform: OverlayPlatform): Promise<LocalFile | null> {
  const version = await currentVersion(root);
  return version ? releaseFile(root, version, INSTALLER_NAME[platform]) : null;
}

/** The updater manifest the folder holds, as its text, when it parses and names the current release. */
export async function currentManifest(root: string): Promise<string | null> {
  const version = await currentVersion(root);
  if (!version) return null;
  const file = path.join(root, "latest.json");
  if (!(await trusted(file, "file"))) return null;
  try {
    const text = await fs.readFile(file, "utf8");
    const manifest = JSON.parse(text) as { version?: unknown; platforms?: unknown };
    if (manifest.version !== version || typeof manifest.platforms !== "object" || !manifest.platforms) return null;
    return text;
  } catch {
    return null;
  }
}

/** A file as a download response. */
export function fileResponse(file: LocalFile, downloadName: string, cacheControl: string): Response {
  const body = Readable.toWeb(createReadStream(file.path)) as ReadableStream<Uint8Array>;
  return new Response(body, {
    status: 200,
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Length": String(file.size),
      "Content-Disposition": `attachment; filename="${downloadName}"`,
      "Cache-Control": cacheControl,
      "X-Content-Type-Options": "nosniff",
    },
  });
}
