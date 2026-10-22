/**
 * Dev-key probe (owner decision 2026-10-12): do Match-V5 payloads for ARAM
 * Mayhem carry each player's augments in pick order, so that slot k can stand
 * for selection round k in our own crawl?
 *
 * One personal development key (24 h, 20 req/s, 100 req/2 min) is enough: the
 * probe reads about `--count` matches plus a few id lists. It prints a verdict
 * and writes a sanitized JSON report (no PUUIDs, no names) to --out, which
 * lives under the gitignored `riot-discovery/` folder by default.
 *
 *   RIOT_API_KEY=RGAPI-... npx --yes tsx scripts/riot/probe_mayhem_augments.ts \
 *     --game-name "Name" --tag-line TW2 --platform tw2 [--count 30] [--timelines 2]
 *
 * Raw payloads are kept under riot-discovery/raw (gitignored) so the analysis can
 * be re-run offline after a fix without spending another key:
 *
 *   npx --yes tsx scripts/riot/probe_mayhem_augments.ts --match-dir ./riot-discovery/raw
 *
 * Analysis lives in src/lib/riot/augment-slots.ts (tested); this file is I/O.
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { RiotApiClient, RiotApiError } from "../../src/lib/riot/client";
import {
  aggregateSlotEvidence,
  analyzeMatchSlots,
  buildAugmentLookup,
  summarizeTimelineAugmentEvents,
  type MatchSlotAnalysis,
  type TimelineAugmentEvidence,
} from "../../src/lib/riot/augment-slots";
import { regionalRouteForPlatform, type RiotPlatformRoute, type RiotRegionalRoute } from "../../src/lib/riot/routing";

type Args = Record<string, string | boolean>;

function parseArgs(argv: string[]): Args {
  const parsed: Args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith("--")) continue;
    const body = token.slice(2);
    const eq = body.indexOf("=");
    if (eq >= 0) {
      parsed[body.slice(0, eq)] = body.slice(eq + 1);
      continue;
    }
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith("--")) {
      parsed[body] = next;
      i += 1;
    } else {
      parsed[body] = true;
    }
  }
  return parsed;
}

const strArg = (args: Args, key: string): string | undefined => {
  const v = args[key];
  return typeof v === "string" && v.trim() !== "" ? v : undefined;
};
const numArg = (args: Args, key: string, fallback: number): number => {
  const v = Number(strArg(args, key));
  return Number.isFinite(v) ? v : fallback;
};

function usage(): string {
  return [
    "Usage:",
    '  RIOT_API_KEY=... npx --yes tsx scripts/riot/probe_mayhem_augments.ts --game-name "Name" --tag-line TW2 --platform tw2',
    "  RIOT_API_KEY=... npx --yes tsx scripts/riot/probe_mayhem_augments.ts --puuid <puuid> --platform tw2",
    "  npx --yes tsx scripts/riot/probe_mayhem_augments.ts --match-dir ./riot-discovery/raw",
    "",
    "Options: --count 30 (matches to read) · --queue <id> (skip discovery) · --timelines 2 · --hop 1 (other players' recent matches)",
    "         --out riot-discovery/mayhem-probe-<date>.json · raw payloads are saved under riot-discovery/raw (local only, gitignored) so the",
    "         analysis can be re-run offline without a key; --no-raw skips that",
  ].join("\n");
}

/**
 * Personal keys allow 20 requests per second and 100 per two minutes. One
 * request every 1.25 s stays under both; 429s honour Retry-After once each.
 */
function throttledFetch(minGapMs: number): typeof fetch {
  let last = 0;
  const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
  return async (input, init) => {
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const wait = last + minGapMs - Date.now();
      if (wait > 0) await sleep(wait);
      last = Date.now();
      const response = await fetch(input, init);
      if (response.status !== 429 && (response.status < 500 || attempt === 3)) return response;
      const retryAfter = Number(response.headers.get("retry-after"));
      await response.text();
      await sleep(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 2000 * (attempt + 1));
    }
    throw new Error("unreachable");
  };
}

function readJson(path: string): unknown {
  return JSON.parse(readFileSync(path, "utf8")) as unknown;
}

function loadLookup() {
  return buildAugmentLookup(readJson(join(process.cwd(), "data/internal/augment-base-catalog.json")));
}

function todayStamp(): string {
  return new Date().toISOString().slice(0, 10);
}

type Report = {
  generatedAt: string;
  mode: "live" | "offline";
  platform?: RiotPlatformRoute;
  regional?: RiotRegionalRoute;
  requests?: number;
  matchKinds: Record<string, number>;
  evidence: ReturnType<typeof aggregateSlotEvidence>;
  timelines: Array<{ matchId: string | null } & TimelineAugmentEvidence>;
  matches: MatchSlotAnalysis[];
};

function printSummary(report: Report): void {
  const e = report.evidence;
  const lines = [
    "",
    `Mayhem augment-order probe (${report.mode}${report.platform ? `, ${report.platform}` : ""}) — ${report.generatedAt}`,
    `Matches read by kind: ${JSON.stringify(report.matchKinds)}`,
    `Mayhem-like matches: ${e.matches} · participants with picks: ${e.filledParticipants} of ${e.participants} · excluded from order tests (Transmute/Pandora's Box/K/DA extra pick): ${e.excludedParticipants}`,
    `queueIds: ${JSON.stringify(e.queueIds)} · gameVersions: ${JSON.stringify(e.gameVersions)}`,
    `Headliners (26.21+): ${e.headlinerMatches} matches · K/DA extra-pick candidates: ${e.kdaCandidates} · rows with Pentakill upgrade ids 3170-3173/3176 (dropped before counting): ${e.pentakillParticipants} · band-naming keys found: ${e.headlinerFieldCandidates.length ? e.headlinerFieldCandidates.join(", ") : "none"}`,
    `Fill shape: prefix share ${e.prefixShare === null ? "n/a" : e.prefixShare.toFixed(3)} · participants with holes: ${e.holeParticipants}`,
    `Slot rarity agreement (tier sync): ${e.perSlot
      .map((s) => `slot${s.slot} ${s.meanAgreement === null ? "n/a" : s.meanAgreement.toFixed(2)} (${s.filled} picks, ${s.matchesMeasured} matches)`)
      .join(" · ")}`,
    `Silver→silver first two picks: ${e.silverSilverViolations} of ${e.silverSilverPairs} · over-level participants: ${e.overLevelParticipants}`,
    `playerAugment ids unknown to the catalog: ${e.unmappedIds.length}${e.unmappedIds.length ? ` (${e.unmappedIds.slice(0, 12).join(", ")}${e.unmappedIds.length > 12 ? ", …" : ""})` : ""}`,
    `Timelines read: ${report.timelines.length} · augment events in them: ${report.timelines.reduce((s, t) => s + t.augmentEvents.length, 0)}`,
    "",
    `VERDICT slot = pick order: ${e.verdict.toUpperCase()}`,
    ...e.reasons.map((r) => `  - ${r}`),
    "",
  ];
  process.stdout.write(lines.join("\n"));
}

function writeReport(report: Report, outPath: string): void {
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`);
  process.stdout.write(`Report written to ${outPath} (sanitized: no PUUIDs or names)\n`);
}

function kinds(matches: MatchSlotAnalysis[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const m of matches) out[m.kind] = (out[m.kind] ?? 0) + 1;
  return out;
}

async function offline(matchDir: string, outPath: string): Promise<void> {
  const lookup = loadLookup();
  const files = readdirSync(matchDir).filter((f) => f.endsWith(".json"));
  const matches: MatchSlotAnalysis[] = [];
  const timelines: Report["timelines"] = [];
  for (const file of files) {
    const payload = readJson(join(matchDir, file));
    if (/timeline/i.test(file)) {
      const matchId = (payload as { metadata?: { matchId?: string } })?.metadata?.matchId ?? null;
      timelines.push({ matchId, ...summarizeTimelineAugmentEvents(payload) });
    } else {
      matches.push(analyzeMatchSlots(payload, lookup));
    }
  }
  const report: Report = {
    generatedAt: new Date().toISOString(),
    mode: "offline",
    matchKinds: kinds(matches),
    evidence: aggregateSlotEvidence(matches),
    timelines,
    matches,
  };
  printSummary(report);
  writeReport(report, outPath);
}

async function live(args: Args, outPath: string): Promise<void> {
  const apiKey = process.env.RIOT_API_KEY;
  if (!apiKey) throw new Error(`RIOT_API_KEY is required for a live probe.\n\n${usage()}`);

  const platform = (strArg(args, "platform") ?? "tw2") as RiotPlatformRoute;
  const regional = (strArg(args, "regional") as RiotRegionalRoute | undefined) ?? regionalRouteForPlatform(platform);
  const count = numArg(args, "count", 30);
  const timelinesWanted = numArg(args, "timelines", 2);
  const hops = numArg(args, "hop", 1);
  const queueArg = strArg(args, "queue");
  let queue = queueArg ? Number(queueArg) : undefined;
  const keepRaw = args["no-raw"] !== true;

  let requests = 0;
  const counting: typeof fetch = (input, init) => {
    requests += 1;
    return throttle(input, init);
  };
  const throttle = throttledFetch(1250);
  const client = new RiotApiClient({ apiKey, regionalRoute: regional, platformRoute: platform, fetchImpl: counting });
  const lookup = loadLookup();

  let seed = strArg(args, "puuid");
  const gameName = strArg(args, "game-name");
  const tagLine = strArg(args, "tag-line");
  if (!seed && gameName && tagLine) {
    seed = (await client.accountByRiotId(gameName, tagLine)).puuid;
  }
  if (!seed) throw new Error(`Provide --puuid or --game-name/--tag-line.\n\n${usage()}`);

  const rawDir = join(dirname(outPath), "raw");
  if (keepRaw) mkdirSync(rawDir, { recursive: true });

  const seen = new Set<string>();
  const matches: MatchSlotAnalysis[] = [];
  const timelines: Report["timelines"] = [];
  const otherPlayers = new Set<string>(); // in memory only; never written
  const log = (line: string) => process.stderr.write(`${line}\n`);

  const readMatches = async (ids: string[]) => {
    for (const id of ids) {
      if (matches.length >= count) return;
      if (seen.has(id)) continue;
      seen.add(id);
      const match = await client.matchById(id);
      if (keepRaw) writeFileSync(join(rawDir, `${id}.riot-raw.json`), JSON.stringify(match));
      const analysis = analyzeMatchSlots(match, lookup);
      matches.push(analysis);
      log(`  ${id}: ${analysis.kind} queue=${analysis.queueId} mode=${analysis.gameMode} map=${analysis.mapId} slots=${analysis.slotKeys.length} picks=${analysis.participants.reduce((s, p) => s + p.filled, 0)}`);
      if (analysis.kind === "mayhem-like") {
        if (queue === undefined && analysis.queueId !== null) {
          queue = analysis.queueId;
          log(`  → Mayhem queueId discovered: ${queue}; later id lists filter on it`);
        }
        const participants = (match as { metadata?: { participants?: unknown } }).metadata?.participants;
        if (Array.isArray(participants)) for (const p of participants) if (typeof p === "string" && p !== seed) otherPlayers.add(p);
        if (timelines.length < timelinesWanted) {
          const timeline = await client.timelineByMatchId(id);
          if (keepRaw) writeFileSync(join(rawDir, `${id}.riot-timeline-raw.json`), JSON.stringify(timeline));
          timelines.push({ matchId: analysis.matchId, ...summarizeTimelineAugmentEvents(timeline) });
        }
      }
    }
  };

  log(`Seed player resolved on ${platform}/${regional}; reading up to ${count} matches${queue !== undefined ? ` in queue ${queue}` : " (queue discovery on)"}`);
  const seedIds = await client.matchIdsByPuuid({ puuid: seed, start: 0, count: Math.min(100, Math.max(20, count)), queue });
  await readMatches(seedIds);

  let hop = 0;
  const frontier = [...otherPlayers];
  while (matches.length < count && hop < hops && frontier.length) {
    hop += 1;
    log(`Hop ${hop}: widening through ${Math.min(frontier.length, 5)} other players' recent matches`);
    for (const puuid of frontier.splice(0, 5)) {
      if (matches.length >= count) break;
      const ids = await client.matchIdsByPuuid({ puuid, start: 0, count: 20, queue });
      await readMatches(ids);
    }
  }

  const report: Report = {
    generatedAt: new Date().toISOString(),
    mode: "live",
    platform,
    regional,
    requests,
    matchKinds: kinds(matches),
    evidence: aggregateSlotEvidence(matches),
    timelines,
    matches,
  };
  printSummary(report);
  writeReport(report, outPath);
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  if (args.help === true) {
    process.stdout.write(`${usage()}\n`);
    return;
  }
  const outPath = strArg(args, "out") ?? join("riot-discovery", `mayhem-probe-${todayStamp()}.json`);
  const matchDir = strArg(args, "match-dir");
  if (matchDir) await offline(matchDir, outPath);
  else await live(args, outPath);
}

main().catch((error: unknown) => {
  if (error instanceof RiotApiError) {
    const hint =
      error.status === 403
        ? " (403: the key is expired or wrong; personal keys last 24 h, regenerate at developer.riotgames.com)"
        : error.status === 404
          ? " (404: Riot ID not found on this platform; check --tag-line and --platform)"
          : "";
    process.stderr.write(`${error.message}${hint}\n${error.bodyPreview}\n`);
  } else if (error instanceof Error) {
    process.stderr.write(`${error.message}\n`);
  } else {
    process.stderr.write("Unknown probe error.\n");
  }
  process.exit(1);
});
