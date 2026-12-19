import type { SafeMatchExport, StatSample, TierLetter } from "../contracts/telemetry";

// Server-side re-validation of an uploaded batch. The desktop collector
// sanitizes before upload, but the server MUST NOT trust that — this rebuilds
// each record from an allowlist so any identity field (PUUID, Riot ID, name,
// chat) or unknown key is dropped, and rejects anything malformed or off-queue.

// Long, unambiguous identity tokens match as substrings; short ones (name, ip)
// match only as a whole key so legitimate fields like "participants" pass.
const FORBIDDEN_SUBSTRING = /puuid|riotid|summoner|displayname|accountid|chat|email/i;
const FORBIDDEN_EXACT = new Set(["name", "ip", "ipaddress", "account"]);

function isForbiddenKey(key: string): boolean {
  if (FORBIDDEN_SUBSTRING.test(key)) return true;
  return FORBIDDEN_EXACT.has(key.toLowerCase().replace(/_/g, ""));
}

export type BatchParse =
  | { ok: true; matches: SafeMatchExport[] }
  | { ok: false; error: string };

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === "string");
}

function finiteInt(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/** Any forbidden key anywhere in the object graph fails the whole batch. */
function hasForbiddenKey(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(hasForbiddenKey);
  if (value && typeof value === "object") {
    return Object.entries(value).some(
      ([key, child]) => isForbiddenKey(key) || hasForbiddenKey(child),
    );
  }
  return false;
}

type Stats = SafeMatchExport["participants"][number]["stats"];
type StyleField = Exclude<keyof Stats, "kills" | "deaths" | "assists" | "damageToChampions">;

// The play-style numbers a newer overlay adds, each with the most a real game
// can show (lowest, highest). Generous on purpose: a forged number fails the
// batch, so a true outlier must never reach the ceiling.
const STYLE_BOUNDS: Record<StyleField, [number, number]> = {
  damageTaken: [0, 10_000_000],
  damageSelfMitigated: [0, 10_000_000],
  healsOnTeammates: [0, 10_000_000],
  damageShieldedOnTeammates: [0, 10_000_000],
  timeCcingOthers: [0, 36_000],
  goldEarned: [0, 500_000],
  champLevel: [1, 30],
  largestCriticalStrike: [0, 1_000_000],
  doubleKills: [0, 1_000],
  tripleKills: [0, 1_000],
  quadraKills: [0, 1_000],
  pentaKills: [0, 1_000],
  physicalDamageToChampions: [0, 10_000_000],
  magicDamageToChampions: [0, 10_000_000],
  trueDamageToChampions: [0, 10_000_000],
};

/** The play-style numbers that were sent; undefined when one is not a plausible whole number. */
function parseStyle(stats: Record<string, unknown>): Partial<Pick<Stats, StyleField>> | undefined {
  const style: Partial<Pick<Stats, StyleField>> = {};
  for (const [field, [low, high]] of Object.entries(STYLE_BOUNDS) as Array<[StyleField, [number, number]]>) {
    const value = stats[field];
    if (value === undefined) continue;
    if (typeof value !== "number" || !Number.isInteger(value) || value < low || value > high) return undefined;
    style[field] = value;
  }
  return style;
}

function parseParticipant(raw: unknown): SafeMatchExport["participants"][number] | null {
  if (!raw || typeof raw !== "object") return null;
  const p = raw as Record<string, unknown>;
  const stats = p.stats as Record<string, unknown> | undefined;
  if (
    typeof p.slot !== "string" ||
    (p.team !== 100 && p.team !== 200) ||
    typeof p.championSlug !== "string" ||
    !isStringArray(p.augmentSlugs) ||
    !isStringArray(p.itemIds) ||
    typeof p.won !== "boolean" ||
    !stats ||
    !finiteInt(stats.kills) ||
    !finiteInt(stats.deaths) ||
    !finiteInt(stats.assists) ||
    !finiteInt(stats.damageToChampions)
  ) {
    return null;
  }
  const style = parseStyle(stats);
  if (!style) return null;
  const spellIds = parseSpellIds(p.spellIds);
  return {
    slot: p.slot,
    team: p.team,
    championSlug: p.championSlug,
    augmentSlugs: p.augmentSlugs,
    itemIds: p.itemIds,
    won: p.won,
    ...(spellIds ? { spellIds } : {}),
    stats: {
      kills: stats.kills as number,
      deaths: stats.deaths as number,
      assists: stats.assists as number,
      damageToChampions: stats.damageToChampions as number,
      ...style,
    },
  };
}

// Summoner spell ids as the client numbers them (4 = Flash, 32 = Mark). A bad
// pair is dropped rather than costing the whole game, like the server code.
const MAX_SPELL_ID = 100_000;

function parseSpellIds(raw: unknown): [number, number] | undefined {
  if (!Array.isArray(raw) || raw.length !== 2) return undefined;
  const valid = raw.every((id) => typeof id === "number" && Number.isInteger(id) && id > 0 && id <= MAX_SPELL_ID);
  return valid ? [raw[0] as number, raw[1] as number] : undefined;
}

// The champion level at a screen; a bad one is dropped, the round kept.
function parseRoundLevel(raw: unknown): number | undefined {
  return typeof raw === "number" && Number.isInteger(raw) && raw >= 1 && raw <= 30 ? raw : undefined;
}

type ContributorRound = NonNullable<SafeMatchExport["contributorRounds"]>[number];
type Offer = ContributorRound["offeredAugmentSlugs"];

// Plausibility bounds for one participant: a real game never comes near them.
const MAX_ITEMS = 7;
const MAX_AUGMENTS = 6;
const MAX_COUNT_STAT = 200;
const MAX_DAMAGE = 2_000_000;
const MAX_DURATION_SECONDS = 2 * 3600;
// The screens one pick can show: the first plus rerolls.
const MAX_REROLLED_SCREENS = 8;

/** Three cards left to right; null for the one card the overlay could not match. */
function parseOffer(raw: unknown): Offer | null {
  if (!Array.isArray(raw) || raw.length !== 3) return null;
  if (!raw.every((card) => card === null || (typeof card === "string" && card.length > 0))) return null;
  if (raw.filter((card) => card === null).length > 1) return null;
  return raw as Offer;
}

const TIER_LETTERS = new Set<string>(["S+", "S", "A", "B", "C"]);
const TIER_VERSION_PATTERN = /^[A-Za-z0-9._:+-]{1,80}$/;

/**
 * The grade shown on each card, lined up with the offer: a letter or null,
 * and never a letter on the card that was not read. Undefined when not sent,
 * null when malformed.
 */
function parseShownTiers(raw: unknown, offered: Offer): (TierLetter | null)[] | undefined | null {
  if (raw === undefined) return undefined;
  if (!Array.isArray(raw) || raw.length !== offered.length) return null;
  const valid = raw.every(
    (tier, index) => tier === null || (typeof tier === "string" && TIER_LETTERS.has(tier) && offered[index] !== null),
  );
  return valid ? (raw as (TierLetter | null)[]) : null;
}

const STAT_KEY_PATTERN = /^[a-z][A-Za-z0-9]{1,39}$/;
const MAX_SAMPLE_STATS = 48;
const MAX_SAMPLE_ITEMS = 8;
const MAX_SAMPLE_RUNES = 12;
// The clock can run a little past the recorded length (the nexus falling).
const SAMPLE_CLOCK_SLACK_SECONDS = 600;

function wholeNumbers(raw: unknown, most: number, highest: number): number[] | undefined {
  if (!Array.isArray(raw) || raw.length > most) return undefined;
  return raw.every((id) => Number.isInteger(id) && id >= 1 && id <= highest) ? (raw as number[]) : undefined;
}

/**
 * A stat panel reading, rebuilt field by field. A malformed one is dropped
 * rather than costing its round or game: undefined when not sent or not usable.
 */
function parseStatSample(raw: unknown, durationSeconds: number): StatSample | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  const champLevel = parseRoundLevel(r.champLevel);
  const itemIds = wholeNumbers(r.itemIds, MAX_SAMPLE_ITEMS, 999_999);
  const runeIds = r.runeIds === undefined ? [] : wholeNumbers(r.runeIds, MAX_SAMPLE_RUNES, 99_999);
  if (
    champLevel === undefined ||
    !Number.isInteger(r.gameSeconds) ||
    (r.gameSeconds as number) < 0 ||
    (r.gameSeconds as number) > durationSeconds + SAMPLE_CLOCK_SLACK_SECONDS ||
    !itemIds ||
    !runeIds ||
    !r.stats ||
    typeof r.stats !== "object" ||
    Array.isArray(r.stats)
  ) {
    return undefined;
  }
  const entries = Object.entries(r.stats as Record<string, unknown>);
  if (
    entries.length === 0 ||
    entries.length > MAX_SAMPLE_STATS ||
    !entries.every(([key, value]) => STAT_KEY_PATTERN.test(key) && finiteInt(value) && Math.abs(value) <= 10_000_000)
  ) {
    return undefined;
  }
  return {
    champLevel,
    gameSeconds: r.gameSeconds as number,
    itemIds,
    ...(runeIds.length > 0 ? { runeIds } : {}),
    stats: Object.fromEntries(entries) as Record<string, number>,
  };
}

function parseContributorRounds(raw: unknown, durationSeconds: number): SafeMatchExport["contributorRounds"] | null {
  if (raw === undefined) return undefined;
  if (!Array.isArray(raw)) return null;
  // A real Mayhem game has at most 6 picks (4 rounds plus up to two 26.21 K/DA
  // Headliner photocard extra augments); cap length to prevent a single
  // upload inflating BqRoundRow output (amplification/DoS surface).
  if (raw.length > 6) return null;
  const rounds: ContributorRound[] = [];
  const seen = new Set<number>();
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") return null;
    const r = entry as Record<string, unknown>;
    const offered = parseOffer(r.offeredAugmentSlugs);
    const rerolled = r.rerolledFrom === undefined ? [] : r.rerolledFrom;
    if (
      ![1, 2, 3, 4, 5, 6].includes(r.round as number) ||
      seen.has(r.round as number) ||
      !offered ||
      !Array.isArray(rerolled) ||
      rerolled.length > MAX_REROLLED_SCREENS ||
      (r.selectedAugmentSlug !== undefined &&
        (typeof r.selectedAugmentSlug !== "string" || !offered.includes(r.selectedAugmentSlug))) ||
      !finiteInt(r.offsetSeconds) ||
      (r.offsetSeconds as number) < 0 ||
      (r.offsetSeconds as number) > durationSeconds ||
      !finiteInt(r.ocrConfidence) ||
      (r.ocrConfidence as number) < 0 ||
      (r.ocrConfidence as number) > 1
    ) {
      return null;
    }
    const rerolledFrom = rerolled.map(parseOffer);
    if (rerolledFrom.some((screen) => screen === null)) return null;
    const shownTiers = parseShownTiers(r.shownTiers, offered);
    if (shownTiers === null) return null;
    // A grade table's name only makes sense next to the grades it names.
    if (
      r.tierVersion !== undefined &&
      (shownTiers === undefined || typeof r.tierVersion !== "string" || !TIER_VERSION_PATTERN.test(r.tierVersion))
    ) {
      return null;
    }
    seen.add(r.round as number);
    const champLevel = parseRoundLevel(r.champLevel);
    const liveStats = parseStatSample(r.liveStats, durationSeconds);
    rounds.push({
      round: r.round as ContributorRound["round"],
      offeredAugmentSlugs: offered,
      ...(rerolledFrom.length > 0 ? { rerolledFrom: rerolledFrom as Offer[] } : {}),
      ...(typeof r.selectedAugmentSlug === "string"
        ? { selectedAugmentSlug: r.selectedAugmentSlug }
        : {}),
      offsetSeconds: r.offsetSeconds as number,
      ocrConfidence: r.ocrConfidence as number,
      ...(shownTiers ? { shownTiers } : {}),
      ...(typeof r.tierVersion === "string" ? { tierVersion: r.tierVersion } : {}),
      ...(champLevel !== undefined ? { champLevel } : {}),
      ...(liveStats ? { liveStats } : {}),
    });
  }
  return rounds;
}

/**
 * A game as it can really end: five players a side, one side winning, and
 * nothing out of range. Anything else is a broken or forged upload.
 */
function plausibleGame(match: SafeMatchExport): boolean {
  const { participants } = match;
  if (participants.length !== 10) return false;
  const blue = participants.filter((p) => p.team === 100);
  const red = participants.filter((p) => p.team === 200);
  if (blue.length !== 5 || red.length !== 5) return false;
  const blueWon = blue.every((p) => p.won);
  const redWon = red.every((p) => p.won);
  if (blueWon === redWon || !(blueWon ? red : blue).every((p) => !p.won)) return false;
  if (new Set(participants.map((p) => p.slot)).size !== 10) return false;
  return participants.every(
    (p) =>
      p.itemIds.length <= MAX_ITEMS &&
      p.augmentSlugs.length <= MAX_AUGMENTS &&
      [p.stats.kills, p.stats.deaths, p.stats.assists].every((n) => n >= 0 && n <= MAX_COUNT_STAT) &&
      p.stats.damageToChampions >= 0 &&
      p.stats.damageToChampions <= MAX_DAMAGE,
  );
}

// The overlay and the crawler send the lowercase SHA-256 hex of the game id
// (sanitize.rs game_hash, lcu_crawler.py game_hash). Anything else is refused.
const GAME_HASH_PATTERN = /^[0-9a-f]{64}$/;
// A server code (sanitize.rs platform_code): 2 to 6 upper-case letters and
// digits. A bad one is dropped rather than costing the whole game.
const PLATFORM_ID_PATTERN = /^[A-Z0-9]{2,6}$/;

function parseMatch(raw: unknown): SafeMatchExport | null {
  if (!raw || typeof raw !== "object") return null;
  const m = raw as Record<string, unknown>;
  if (m.schemaVersion !== 1) return null;
  if (m.queueId !== 2400) return null;
  if (
    typeof m.gameHash !== "string" ||
    !GAME_HASH_PATTERN.test(m.gameHash) ||
    typeof m.patch !== "string" ||
    !finiteInt(m.durationSeconds) ||
    m.durationSeconds <= 0 ||
    m.durationSeconds > MAX_DURATION_SECONDS ||
    typeof m.collectedAt !== "string" ||
    (m.source !== "owned-history" && m.source !== "snowball") ||
    !Array.isArray(m.participants)
  ) {
    return null;
  }
  const participants = m.participants.map(parseParticipant);
  if (participants.some((p) => p === null)) return null;
  const contributorRounds = parseContributorRounds(m.contributorRounds, m.durationSeconds);
  if (contributorRounds === null) return null;
  // The uploader's own row, by its random slot. Only their own history has
  // one: a teammate-lane game was played by someone else. It no longer needs
  // augment screens, so a linked member's game can be told apart from the
  // other nine rows even when the overlay saw no screen
  // (src/lib/member-games/rows.ts).
  const slots = (participants as SafeMatchExport["participants"]).map((p) => p.slot);
  if (
    m.contributorSlot !== undefined &&
    (typeof m.contributorSlot !== "string" || m.source !== "owned-history" || !slots.includes(m.contributorSlot))
  ) {
    return null;
  }

  const finalStats = parseStatSample(m.contributorFinalStats, m.durationSeconds);

  const match: SafeMatchExport = {
    schemaVersion: 1,
    gameHash: m.gameHash,
    patch: m.patch,
    queueId: 2400,
    durationSeconds: m.durationSeconds,
    collectedAt: m.collectedAt,
    source: m.source,
    participants: participants as SafeMatchExport["participants"],
    ...(contributorRounds ? { contributorRounds } : {}),
    ...(typeof m.contributorSlot === "string" ? { contributorSlot: m.contributorSlot } : {}),
    // The last reading is stored on the uploader's own row, so it needs one.
    ...(typeof m.contributorSlot === "string" && finalStats ? { contributorFinalStats: finalStats } : {}),
    ...(typeof m.platformId === "string" && PLATFORM_ID_PATTERN.test(m.platformId)
      ? { platformId: m.platformId }
      : {}),
  };
  return plausibleGame(match) ? match : null;
}

export function parseBatch(raw: unknown): BatchParse {
  if (!Array.isArray(raw)) return { ok: false, error: "batch must be an array of matches" };
  if (raw.length === 0) return { ok: false, error: "empty batch" };
  if (raw.length > 100) return { ok: false, error: "batch exceeds 100 matches" };
  if (hasForbiddenKey(raw)) return { ok: false, error: "identity field present" };

  const matches: SafeMatchExport[] = [];
  for (const entry of raw) {
    const match = parseMatch(entry);
    if (!match) return { ok: false, error: "malformed or off-queue match" };
    matches.push(match);
  }
  return { ok: true, matches };
}
