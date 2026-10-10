/**
 * Clip toolbox. One command per stage so a person or an agent can run, inspect and
 * redo any step; `make` runs them all.
 *
 *   npx jiti scripts/shorts/cli.ts candidates [--locale en] [--limit 8] [--json]
 *   npx jiti scripts/shorts/cli.ts pick    [--locale en] [--max 3]     (ids worth making now, one per line)
 *   npx jiti scripts/shorts/cli.ts plan    <candidate-id> [--locale en] [--out dir]
 *   npx jiti scripts/shorts/cli.ts render  <dir> [render options]
 *   npx jiti scripts/shorts/cli.ts qa      <dir> [--allow-fixture-art]
 *   npx jiti scripts/shorts/cli.ts package <dir> [--base https://wasfun.lol]
 *   npx jiti scripts/shorts/cli.ts make    <candidate-id> [--locale en] [--out dir] [render options]
 *
 * Candidate ids: augment:<slug> · reword:<augment|item>:<slug> · patch:<version|latest>
 * · pbe-new (always listed; blocked until the files hold readable text).
 *
 * Render options (passed to render-short.mjs): --icons-dir --fixture-art --block-art
 * --exe --fps --jpeg-quality --base
 *
 * `candidates` lists what the data can support with an information score and, for
 * anything blocked, why. `plan` exits 3 when a candidate is blocked: no thin clip is
 * made. `make` writes everything a reviewer needs into one folder: storyboard.json,
 * plan.json, clip.mp4, report.json (renderer audit), qa.json, package.json, review.md,
 * contact-sheet.png and stills/.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { listCandidates, planCandidate, type PlannedClip } from "./formats";
import { loadDataContext, readRepoJson, REPO_ROOT } from "./data";
import { buildPackage, type ClipPackage, type PackageInput } from "./package";
import { checkFresh, checkRenderReport, checkShape, lintCopy, summarize, verifyFacts, type Finding, type RenderReport } from "./qa";
import { LOCALES, type Locale, type Storyboard } from "./storyboards";

const args = process.argv.slice(2);
const command = args[0];
const option = (name: string): string | undefined => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const has = (name: string) => args.includes(`--${name}`);
const locale = (option("locale") ?? "en") as Locale;
if (!LOCALES.includes(locale)) {
  console.error(`unknown locale ${locale}; use ${LOCALES.join(", ")}`);
  process.exit(2);
}
const baseUrl = option("base") ?? "https://wasfun.lol";

const readJson = <T>(file: string): T => JSON.parse(readFileSync(file, "utf8")) as T;
const writeJson = (file: string, data: unknown) => writeFileSync(file, JSON.stringify(data, null, 2) + "\n");
const defaultDir = (id: string) => path.join("clips", id.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, ""), locale);

/** What a rendered folder remembers about how it was planned. */
interface PlanFile {
  id: string;
  locale: Locale;
  score: number;
  notes: string[];
  package: PackageInput;
}

// ---------------------------------------------------------------- candidates

function candidates() {
  const ranked = listCandidates(locale, loadDataContext());
  if (has("json")) {
    console.log(JSON.stringify(ranked, null, 2));
    return;
  }
  const limit = Number(option("limit") ?? 8);
  const formats = [...new Set(ranked.map((c) => c.format))];
  for (const format of formats) {
    const group = ranked.filter((c) => c.format === format);
    const ready = group.filter((c) => c.ready);
    const blocked = group.filter((c) => !c.ready);
    console.log(`${format} (${locale}): ${ready.length} ready, ${blocked.length} blocked`);
    for (const c of ready.slice(0, limit)) {
      console.log(`  ${c.id.padEnd(44)} score ${c.score.toFixed(1).padStart(5)}  ${c.label}${c.notes.length ? `  [${c.notes.join("; ")}]` : ""}`);
    }
    if (ready.length > limit) console.log(`  … ${ready.length - limit} more ready (--limit N)`);
    const reasons = new Map<string, number>();
    for (const c of blocked) {
      for (const r of c.reasons) {
        const key = r.replace(/\(.*\)/, "").trim();
        reasons.set(key, (reasons.get(key) ?? 0) + 1);
      }
    }
    if (blocked.length && blocked.length <= 3 && !ready.length) {
      for (const c of blocked) console.log(`  blocked ${c.id}: ${c.reasons.join("; ")}`);
    } else if (blocked.length) {
      console.log("  blocked because:");
      for (const [reason, count] of [...reasons].sort((a, b) => b[1] - a[1])) console.log(`    ${String(count).padStart(4)}  ${reason}`);
    }
  }
}

/**
 * What is worth making now: every ready wording change and patch-day clip (they are news),
 * plus the best few augment explainers. Prints one candidate id per line.
 */
function pick() {
  const ranked = listCandidates(locale, loadDataContext()).filter((c) => c.ready);
  const max = Number(option("max") ?? 3);
  const news = ranked.filter((c) => c.format === "reword" || c.format === "patch-day");
  const explainers = ranked.filter((c) => c.format === "augment-explainer").slice(0, max);
  for (const c of [...news, ...explainers]) console.log(c.id);
}

// ---------------------------------------------------------------------- plan

function plan(id: string, outDir: string): PlannedClip {
  const result = planCandidate(id, locale, loadDataContext());
  if (!result.ok) {
    console.error(`blocked: ${id} (${locale})\n  - ${result.reasons.join("\n  - ")}`);
    process.exit(3);
  }
  const { clip } = result;
  mkdirSync(outDir, { recursive: true });
  writeJson(path.join(outDir, "storyboard.json"), clip.storyboard);
  const planFile: PlanFile = { id, locale, score: clip.score, notes: clip.notes, package: clip.package };
  writeJson(path.join(outDir, "plan.json"), planFile);
  const seconds = clip.storyboard.scenes.reduce((sum, s) => sum + s.dur, 0);
  console.error(`planned ${id} (${locale}): ${clip.storyboard.scenes.length} scenes, ${seconds.toFixed(1)}s, score ${clip.score.toFixed(1)} -> ${outDir}/storyboard.json`);
  for (const note of clip.notes) console.error(`  note: ${note}`);
  return clip;
}

// -------------------------------------------------------------------- render

const RENDER_FLAGS = ["fixture-art", "block-art"];
const RENDER_VALUES = ["icons-dir", "exe", "fps", "jpeg-quality", "base"];

function render(dir: string): boolean {
  const passthrough: string[] = [];
  for (const f of RENDER_FLAGS) if (has(f)) passthrough.push(`--${f}`);
  for (const v of RENDER_VALUES) if (option(v)) passthrough.push(`--${v}`, option(v) as string);
  const result = spawnSync(
    process.execPath,
    [
      path.join(__dirname, "render-short.mjs"),
      path.join(dir, "storyboard.json"),
      path.join(dir, "clip.mp4"),
      "--report", path.join(dir, "report.json"),
      "--stills", path.join(dir, "stills"),
      ...passthrough,
    ],
    { stdio: "inherit", cwd: REPO_ROOT },
  );
  if (result.status !== 0) console.error(`render failed (exit ${result.status})`);
  return result.status === 0;
}

function contactSheet(dir: string) {
  const stillsDir = path.join(dir, "stills");
  if (!existsSync(stillsDir)) return;
  const stills = readdirSync(stillsDir).filter((f) => f.endsWith(".png")).sort();
  if (!stills.length) return;
  const inputs = stills.flatMap((f) => ["-i", path.join(stillsDir, f)]);
  const filter = stills.map((_, i) => `[${i}:v]scale=360:-1[s${i}]`).join(";") + ";" + stills.map((_, i) => `[s${i}]`).join("") + `hstack=inputs=${stills.length}`;
  spawnSync("ffmpeg", ["-y", "-loglevel", "error", ...inputs, "-filter_complex", filter, path.join(dir, "contact-sheet.png")], { stdio: "inherit" });
}

// ------------------------------------------------------------------------ qa

function qa(dir: string, allowFixtureArt: boolean): Finding[] {
  const storyboard = readJson<Storyboard>(path.join(dir, "storyboard.json"));
  const planFile = existsSync(path.join(dir, "plan.json")) ? readJson<PlanFile>(path.join(dir, "plan.json")) : null;
  const findings = [...lintCopy(storyboard), ...checkShape(storyboard), ...verifyFacts(storyboard, (file) => readRepoJson(file))];
  if (planFile) {
    // Re-plan from today's data: a clip rendered before a refresh must not go out stale.
    const again = planCandidate(planFile.id, planFile.locale, loadDataContext());
    findings.push(...checkFresh(storyboard, again.ok ? again.clip.storyboard : null));
  } else {
    findings.push({ severity: "error", check: "fresh", message: "no plan.json: cannot confirm the clip still matches the data" });
  }
  const reportFile = path.join(dir, "report.json");
  if (existsSync(reportFile)) findings.push(...checkRenderReport(readJson<RenderReport>(reportFile), { allowFixtureArt }));
  else findings.push({ severity: "error", check: "render", message: "no report.json: the clip has not been rendered" });
  writeJson(path.join(dir, "qa.json"), { ...summarize(findings), findings });
  return findings;
}

function printFindings(findings: Finding[]) {
  const s = summarize(findings);
  console.error(`QA: ${s.ok ? "pass" : "FAIL"} (${s.errors} errors, ${s.warnings} warnings)`);
  for (const f of findings) console.error(`  [${f.severity}] ${f.check}${f.scene !== undefined ? ` scene ${f.scene}` : ""}: ${f.message}`);
}

// ------------------------------------------------------------------- package

function packageClip(dir: string): ClipPackage {
  const planFile = readJson<PlanFile>(path.join(dir, "plan.json"));
  const pkg = buildPackage(planFile.package, { baseUrl });
  writeJson(path.join(dir, "package.json"), pkg);
  return pkg;
}

function review(dir: string, storyboard: Storyboard, pkg: ClipPackage, findings: Finding[], notes: string[]) {
  const s = summarize(findings);
  const seconds = storyboard.scenes.reduce((sum, sc) => sum + sc.dur, 0);
  const lines = [
    `# ${storyboard.id} (${storyboard.locale})`,
    "",
    `- Length: ${seconds.toFixed(1)} s, ${storyboard.scenes.length} scenes`,
    `- QA: **${s.ok ? "pass" : "FAIL"}** (${s.errors} errors, ${s.warnings} warnings)`,
    ...findings.map((f) => `  - ${f.severity}: ${f.check}${f.scene !== undefined ? ` (scene ${f.scene})` : ""}: ${f.message}`),
    ...notes.map((n) => `- Note: ${n}`),
    "",
    "## What the clip quotes, and where it comes from",
    ...((storyboard.facts ?? []).length
      ? (storyboard.facts ?? []).map((f) => `- \`${f.source.file}\` → \`${f.source.key}.${f.source.field}\`:\n  > ${f.value}`)
      : ["- (numbers and names read from the data files; no quoted game text)"]),
    "",
    "## YouTube",
    `Title: ${pkg.platforms.youtube.title}`,
    "",
    "```",
    pkg.platforms.youtube.description,
    "```",
    "",
    "## TikTok",
    pkg.platforms.tiktok.caption,
    "",
    "## Before posting",
    ...pkg.checklist.map((c) => `- [ ] ${c}`),
    "",
  ];
  writeFileSync(path.join(dir, "review.md"), lines.join("\n"));
}

// ---------------------------------------------------------------------- main

function main() {
  if (command === "candidates") return candidates();
  if (command === "pick") return pick();
  if (command === "plan") {
    const id = args[1];
    if (!id || id.startsWith("--")) throw new Error("usage: cli.ts plan <candidate-id> [--locale en] [--out dir]");
    plan(id, option("out") ?? defaultDir(id));
    return;
  }
  if (command === "render") {
    const dir = args[1];
    if (!dir || dir.startsWith("--")) throw new Error("usage: cli.ts render <dir> [render options]");
    if (!render(dir)) process.exit(1);
    contactSheet(dir);
    return;
  }
  if (command === "qa") {
    const dir = args[1];
    if (!dir || dir.startsWith("--")) throw new Error("usage: cli.ts qa <dir> [--allow-fixture-art]");
    const findings = qa(dir, has("allow-fixture-art"));
    printFindings(findings);
    if (!summarize(findings).ok) process.exit(1);
    return;
  }
  if (command === "package") {
    const dir = args[1];
    if (!dir || dir.startsWith("--")) throw new Error("usage: cli.ts package <dir> [--base URL]");
    packageClip(dir);
    return;
  }
  if (command === "make") {
    const id = args[1];
    if (!id || id.startsWith("--")) throw new Error("usage: cli.ts make <candidate-id> [--locale en] [--out dir] [render options]");
    const dir = option("out") ?? defaultDir(id);
    const clip = plan(id, dir);
    const rendered = render(dir);
    if (!rendered) process.exit(1);
    contactSheet(dir);
    const findings = qa(dir, has("fixture-art") && has("allow-fixture-art"));
    const pkg = packageClip(dir);
    review(dir, clip.storyboard, pkg, findings, clip.notes);
    printFindings(findings);
    console.error(`review: ${path.join(dir, "review.md")}`);
    if (!summarize(findings).ok) process.exit(1);
    return;
  }
  throw new Error("usage: cli.ts <candidates|pick|plan|render|qa|package|make> ...");
}

try {
  main();
} catch (error) {
  console.error((error as Error).message);
  process.exit(2);
}
