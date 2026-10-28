// Decides whether and as which version the Release Overlay workflow ships.
//
//   tag     a pushed `overlay-v<semver>` tag releases exactly that version.
//   data    after a data refresh: release only when the game patch in
//           public/data/pipeline-status.json differs from the one the last
//           release carried (read from its latest.json notes), as the next
//           patch version.
//   manual  a "Run workflow" press always releases, past the last release.
//
// A version in tauri.conf.json ahead of the last release is used as is, so a
// hand bump (0.3.0 for new overlay code) still wins over the automatic one.

import { appendFileSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const LATEST_JSON_URL =
  "https://github.com/jasonzoidclawd-rgb/wasfun.lol-releases/releases/latest/download/latest.json";

const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/;

function parse(version) {
  const match = SEMVER.exec(String(version ?? ""));
  return match ? match.slice(1, 4).map(Number) : null;
}

function compare(a, b) {
  for (let index = 0; index < 3; index += 1) {
    if (a[index] !== b[index]) return a[index] - b[index];
  }
  return 0;
}

/** The game patch a release's latest.json says it carries (`· data 26.22` in its notes). */
export function releasedDataPatch(latest) {
  const match = /· data (\d+\.\d+)\b/.exec(String(latest?.notes ?? ""));
  return match ? match[1] : null;
}

export function releaseNotes(version, dataPatch) {
  return dataPatch ? `wasfun.lol overlay ${version} · data ${dataPatch}` : `wasfun.lol overlay ${version}`;
}

function nextVersion(configVersion, latest) {
  const config = parse(configVersion);
  if (!config) throw new Error(`tauri.conf.json version ${JSON.stringify(configVersion)} is not semver`);
  const released = parse(latest?.version);
  if (!released || compare(config, released) > 0) return config.join(".");
  return [released[0], released[1], released[2] + 1].join(".");
}

export function planRelease({ trigger, tag, configVersion, latest, dataPatch }) {
  if (trigger === "tag") {
    const version = String(tag ?? "").replace(/^overlay-v/, "");
    if (!String(tag ?? "").startsWith("overlay-v") || !parse(version)) {
      throw new Error(`tag ${JSON.stringify(tag)} must be overlay-v<semver>`);
    }
    return { release: true, version, tag, reason: `tag ${tag}` };
  }
  if (trigger === "data") {
    if (!dataPatch) return { release: false, reason: "no game patch in public/data/pipeline-status.json" };
    const carried = releasedDataPatch(latest);
    if (carried === dataPatch) {
      return { release: false, reason: `overlay ${latest.version} already carries data patch ${dataPatch}` };
    }
    const version = nextVersion(configVersion, latest);
    return {
      release: true,
      version,
      tag: `overlay-v${version}`,
      reason: `data patch ${dataPatch}, last release carried ${carried ?? "none"}`,
    };
  }
  if (trigger === "manual") {
    const version = nextVersion(configVersion, latest);
    return { release: true, version, tag: `overlay-v${version}`, reason: "manual run" };
  }
  throw new Error(`unknown trigger ${JSON.stringify(trigger)}`);
}

async function fetchLatest() {
  const response = await fetch(LATEST_JSON_URL, { redirect: "follow" });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`latest.json: HTTP ${response.status}`);
  return response.json();
}

async function main() {
  const [trigger, tag] = process.argv.slice(2);
  const overlayRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const readJson = (file) => JSON.parse(readFileSync(path.resolve(overlayRoot, file), "utf-8"));
  const configVersion = readJson("src-tauri/tauri.conf.json").version;
  let dataPatch = null;
  try {
    dataPatch = readJson("../public/data/pipeline-status.json")?.structural?.patch ?? null;
  } catch {
    dataPatch = null;
  }
  const latest = await fetchLatest();
  const plan = planRelease({ trigger, tag, configVersion, latest, dataPatch });
  console.log(JSON.stringify({ ...plan, dataPatch, lastRelease: latest?.version ?? null }));
  if (process.env.GITHUB_OUTPUT) {
    const lines = [
      `release=${plan.release}`,
      `version=${plan.version ?? ""}`,
      `tag=${plan.tag ?? ""}`,
      `notes=${plan.release ? releaseNotes(plan.version, dataPatch) : ""}`,
      `reason=${plan.reason}`,
    ];
    appendFileSync(process.env.GITHUB_OUTPUT, `${lines.join("\n")}\n`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
