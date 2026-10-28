/**
 * Evidence the per-round augment plan depends on (owner decision 2026-10-12,
 * "dev key probe first"): whether a Match-V5 participant's `playerAugmentN`
 * slots are filled in pick order, so that slot k can stand for selection
 * round k. Nothing here knows a hidden fact: it reads the same end-of-game
 * payload Riot gives every key holder, and emits no identity-bearing field.
 *
 * The tests it runs come from the mode's own rules (GAME_MECHANICS.md §1–§2):
 *  - rounds open at levels 3 / 7 / 11 / 15, so a participant can hold at most
 *    as many augments as thresholds their final level reached;
 *  - every player is offered the same rarity on a given selection screen, so
 *    if slots are rounds, slot k carries one rarity across the ten players
 *    (a Golden Reroll tier-up is the only documented exception);
 *  - screens one and two never both offer silver.
 * Order evidence also comes from the fill shape: picks in order leave trailing
 * zeros, never holes.
 *
 * Four augments hand out augments the player never picked from a screen:
 * Transmute: Gold / Prismatic (one random), Transmute: Chaos (two random) and
 * Pandora's Box (one random prismatic, and every held augment re-rolled into a
 * prismatic). Their holders break every rule above by design, so they are
 * excluded from the level, silver-silver and rarity-sync tests and counted
 * separately; the fill-shape test still applies to them.
 *
 * Patch 26.21 (Headliners, PBE read 2026-10-15) adds two more ways a row can
 * stray from "one slot per level round":
 *  - a Pentakill game shows a separate ability-upgrade screen (HEAVY / POWER /
 *    THRASH, DOOM at 18) whose choices are augment registry rows 3170–3173 plus
 *    a blank 3176. They are not augment cards, so they are dropped from the
 *    pick list before any test and counted on their own (`pentakillUpgrades`);
 *  - a K/DA game grants an extra, normal 3-card pick for each photocard
 *    reward, at no fixed level; a player has seen six screens in one game
 *    (four regular picks plus two extras). A row holding one or two more
 *    augments than its level opened, and never more than six, on a Headliner
 *    patch is read as that grant (`extraPick === "kda-candidate"`): the
 *    position of an extra pick is not knowable from the payload, so the row
 *    leaves the rarity-sync and silver-silver tests like a Transmute holder,
 *    while the fill-shape test still applies. Before 26.21 the same shape
 *    stays an over-level failure.
 * Whether Match-V5 names the band that headlined is unknown until live data
 * exists; `findHeadlinerFieldCandidates` lists any key that looks like it.
 */

export const ROUND_LEVELS = [3, 7, 11, 15] as const;
/** K/DA photocard rewards add at most this many picks beyond the level rounds */
export const MAX_EXTRA_PICKS = 2;
/** the most augment cards a Mayhem game holds: four level rounds plus two extras */
export const MAX_PICKS = ROUND_LEVELS.length + MAX_EXTRA_PICKS;
export const SLOT_KEY_PATTERN = /^playerAugment(\d+)$/;

export type Rarity = "silver" | "gold" | "prismatic";

/** augments that grant or re-roll augments outside the selection screens */
export const EXTRA_AUGMENT_IDS: ReadonlySet<string> = new Set([
  "ARAM_TransmuteGold",
  "ARAM_TransmutePrismatic",
  "ARAM_TransmuteChaos",
  "ARAM_PandorasBox",
]);

/**
 * Pentakill ability-upgrade rows in the CDragon augment registry (26.21 PBE):
 * 3170 HEAVY [Q], 3171 POWER [W], 3172 THRASH [E], 3173 DOOM [R], 3176 blank
 * `GoH_PentakillAug_Generic`. 3174–3175 do not exist. Never augment cards, never
 * in statistics (plan 26.21 P4).
 */
export const PENTAKILL_UPGRADE_ROSTER_IDS: ReadonlySet<number> = new Set([3170, 3171, 3172, 3173, 3176]);
export const PENTAKILL_UPGRADE_ID_PATTERN = /^GoH_PentakillAug_/;

/**
 * First live patch with Headliners (K/DA extra pick, Pentakill upgrades), in
 * both numberings: Match-V5 `info.gameVersion` counts seasons ("16.21.8282428.…"),
 * the repo's patch labels count years ("26.21").
 */
export const HEADLINER_FIRST_PATCH = {
  gameVersion: { major: 16, minor: 21 },
  label: { major: 26, minor: 21 },
} as const;

export function isPentakillUpgradeSlot(rosterId: number, augmentId: string | null): boolean {
  return PENTAKILL_UPGRADE_ROSTER_IDS.has(rosterId) || (augmentId !== null && PENTAKILL_UPGRADE_ID_PATTERN.test(augmentId));
}

/** Unparsable → null, which callers read as "not a Headliner patch". */
export function isHeadlinerPatch(gameVersion: string | null): boolean | null {
  const match = /^(\d+)\.(\d+)/.exec(gameVersion ?? "");
  if (!match) return null;
  const major = Number(match[1]);
  const minor = Number(match[2]);
  const { gameVersion: season, label } = HEADLINER_FIRST_PATCH;
  if (major === season.major) return minor >= season.minor;
  if (major === label.major) return minor >= label.minor;
  // later seasons in either numbering; anything older than season 16 predates Mayhem itself
  return major > season.major;
}

export type AugmentLookupEntry = { augmentId: string; name: string; rarity: Rarity | null };
export type AugmentLookup = Map<number, AugmentLookupEntry>;

export type FillPattern = "empty" | "prefix" | "holes";

export type ParticipantSlots = {
  participantId: number | null;
  championName: string | null;
  teamId: number | null;
  win: boolean | null;
  champLevel: number | null;
  /** raw numeric ids per slot, index 0 = playerAugment1; 0 means empty */
  slots: number[];
  /** slots with Pentakill upgrade rows removed and empties kept, so positions still mean rounds */
  cardSlots: number[];
  /** augment cards picked, in slot order (cardSlots without the empties) */
  picks: number[];
  /** number of augment cards (picks.length) */
  filled: number;
  pattern: FillPattern;
  /** rarity per pick, null when the id is not in the lookup */
  rarities: (Rarity | null)[];
  augmentIds: (string | null)[];
  /** numeric ids the catalog does not know */
  unmapped: number[];
  /** Transmute / Pandora's Box augments held: this row is excluded from the order tests */
  extraGranters: string[];
  /** Pentakill ability-upgrade rows (3170–3173, 3176) found in the slots; never counted as picks */
  pentakillUpgrades: number[];
  /**
   * "kda-candidate": one or two picks more than the level opened (at most six)
   * on a Headliner patch, read as K/DA photocard grants; excluded from
   * rarity-sync and silver-silver.
   */
  extraPick: "none" | "kda-candidate";
  /** picks exceed what the level could open (plus two on a Headliner patch, six at most); clean rows only */
  overLevel: boolean;
};

export type SlotRarityAgreement = {
  slot: number;
  filled: number;
  modal: Rarity | null;
  /** share of filled, mapped slots agreeing with the modal rarity; null when fewer than 2 */
  agreement: number | null;
};

export type MatchSlotAnalysis = {
  matchId: string | null;
  queueId: number | null;
  gameMode: string | null;
  mapId: number | null;
  gameVersion: string | null;
  gameDurationSeconds: number | null;
  slotKeys: string[];
  hasAugments: boolean;
  kind: MatchKind;
  participants: ParticipantSlots[];
  slotRarityAgreement: SlotRarityAgreement[];
  silverSilverViolations: number;
  overLevelParticipants: number;
  /** participants holding a Transmute or Pandora's Box, or a K/DA extra-pick candidate, left out of the order tests */
  excludedParticipants: number;
  /** participants whose slots carry a Pentakill ability-upgrade row */
  pentakillParticipants: number;
  /** participants read as holding the K/DA photocard grant */
  kdaCandidates: number;
  /** gameVersion is 26.21 (16.21) or later, so K/DA grants are possible */
  headlinerPatch: boolean;
  /** payload keys that look like they name the headlining band; empty until Riot adds one */
  headlinerFieldCandidates: string[];
};

export type MatchKind = "mayhem-like" | "arena" | "augments-other-map" | "no-augments";

export type ProbeVerdict = "supported" | "contradicted" | "inconclusive";

export type SlotEvidence = {
  matches: number;
  participants: number;
  filledParticipants: number;
  /** filled participants holding a Transmute or Pandora's Box, or a K/DA extra-pick candidate, excluded from the order tests */
  excludedParticipants: number;
  /** filled participants the order tests ran on */
  cleanParticipants: number;
  /** participants whose slots carry a Pentakill ability-upgrade row (dropped before counting) */
  pentakillParticipants: number;
  /** participants read as holding the K/DA photocard grant (Headliner patches only) */
  kdaCandidates: number;
  /** Mayhem-like matches on a Headliner patch (26.21 / 16.21 or later) */
  headlinerMatches: number;
  /** payload keys that look like they name the headlining band, across all matches */
  headlinerFieldCandidates: string[];
  prefixShare: number | null;
  holeParticipants: number;
  perSlot: Array<{ slot: number; filled: number; meanAgreement: number | null; matchesMeasured: number }>;
  silverSilverViolations: number;
  silverSilverPairs: number;
  overLevelParticipants: number;
  unmappedIds: number[];
  queueIds: Record<string, number>;
  gameVersions: Record<string, number>;
  verdict: ProbeVerdict;
  reasons: string[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function str(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function asRarity(value: unknown): Rarity | null {
  return value === "silver" || value === "gold" || value === "prismatic" ? value : null;
}

/**
 * `data/internal/augment-base-catalog.json` → numeric CDragon roster id →
 * augment. Match-V5 writes the roster id into `playerAugmentN` (Arena has done
 * so since the field appeared); the probe verifies that reading on Mayhem by
 * counting unmapped ids.
 */
export function buildAugmentLookup(baseCatalog: unknown): AugmentLookup {
  const lookup: AugmentLookup = new Map();
  const rows = isRecord(baseCatalog) && Array.isArray(baseCatalog.augments) ? baseCatalog.augments : [];
  for (const row of rows) {
    if (!isRecord(row)) continue;
    const cdragon = isRecord(row.cdragon) ? row.cdragon : {};
    const rosterId = num(cdragon.rosterId);
    const augmentId = str(row.augmentId);
    if (rosterId === null || !augmentId) continue;
    lookup.set(rosterId, { augmentId, name: str(row.name) ?? augmentId, rarity: asRarity(row.rarity) });
  }
  return lookup;
}

function slotKeysOf(participants: Record<string, unknown>[]): string[] {
  const keys = new Set<string>();
  for (const p of participants) for (const key of Object.keys(p)) if (SLOT_KEY_PATTERN.test(key)) keys.add(key);
  return [...keys].sort((a, b) => Number(a.match(SLOT_KEY_PATTERN)![1]) - Number(b.match(SLOT_KEY_PATTERN)![1]));
}

function fillPattern(slots: number[]): FillPattern {
  const filled = slots.filter((v) => v !== 0).length;
  if (filled === 0) return "empty";
  const firstZero = slots.indexOf(0);
  const lastFilled = slots.length - 1 - [...slots].reverse().findIndex((v) => v !== 0);
  return firstZero !== -1 && firstZero < lastFilled ? "holes" : "prefix";
}

export function roundsOpenedAtLevel(level: number | null): number {
  if (level === null) return ROUND_LEVELS.length;
  return ROUND_LEVELS.filter((threshold) => level >= threshold).length;
}

function analyzeParticipant(
  p: Record<string, unknown>,
  slotKeys: string[],
  lookup: AugmentLookup,
  headlinerPatch: boolean,
): ParticipantSlots {
  const slots = slotKeys.map((key) => num(p[key]) ?? 0);
  const cardSlots: number[] = [];
  const picks: number[] = [];
  const pentakillUpgrades: number[] = [];
  const rarities: (Rarity | null)[] = [];
  const augmentIds: (string | null)[] = [];
  const unmapped: number[] = [];
  for (const id of slots) {
    const entry = id === 0 ? undefined : lookup.get(id);
    if (id !== 0 && isPentakillUpgradeSlot(id, entry?.augmentId ?? null)) {
      pentakillUpgrades.push(id);
      continue;
    }
    cardSlots.push(id);
    if (id === 0) continue;
    picks.push(id);
    rarities.push(entry?.rarity ?? null);
    augmentIds.push(entry?.augmentId ?? null);
    if (!entry) unmapped.push(id);
  }
  const champLevel = num(p.champLevel);
  const extraGranters = augmentIds.filter((id): id is string => id !== null && EXTRA_AUGMENT_IDS.has(id));
  const opened = roundsOpenedAtLevel(champLevel);
  const clean = extraGranters.length === 0;
  const allowed = Math.min(MAX_PICKS, opened + (headlinerPatch ? MAX_EXTRA_PICKS : 0));
  const kdaCandidate = clean && headlinerPatch && picks.length > opened && picks.length <= allowed;
  return {
    participantId: num(p.participantId),
    championName: str(p.championName),
    teamId: num(p.teamId),
    win: typeof p.win === "boolean" ? p.win : null,
    champLevel,
    slots,
    cardSlots,
    picks,
    filled: picks.length,
    pattern: fillPattern(cardSlots),
    rarities,
    augmentIds,
    unmapped,
    extraGranters,
    pentakillUpgrades,
    extraPick: kdaCandidate ? "kda-candidate" : "none",
    overLevel: clean && picks.length > allowed,
  };
}

/** a row the order tests may run on: no Transmute / Pandora's Box, no K/DA extra-pick reading */
function isOrderTestRow(p: ParticipantSlots): boolean {
  return p.extraGranters.length === 0 && p.extraPick === "none";
}

// no "kda": Match-V5 challenges already carry a kills/deaths/assists `kda`
const HEADLINER_FIELD_PATTERN = /headlin|band|photocard|audition|fame|pentakill|heartsteel|truedamage/i;

/**
 * Keys anywhere in the payload (info, participants, their `challenges` and
 * `missions`) whose name suggests the headlining band. Values are never read,
 * so nothing identity-bearing leaves this function.
 */
export function findHeadlinerFieldCandidates(match: unknown): string[] {
  const found = new Set<string>();
  const walk = (value: unknown, path: string, depth: number): void => {
    if (depth > 4 || !isRecord(value)) return;
    for (const [key, child] of Object.entries(value)) {
      const here = path ? `${path}.${key}` : key;
      if (HEADLINER_FIELD_PATTERN.test(key)) found.add(here);
      if (isRecord(child)) walk(child, here, depth + 1);
      else if (Array.isArray(child) && child.length && isRecord(child[0])) walk(child[0], `${here}[]`, depth + 1);
    }
  };
  const root = isRecord(match) ? match : {};
  walk(isRecord(root.info) ? root.info : {}, "info", 0);
  return [...found].sort();
}

function modalRarity(values: Rarity[]): { modal: Rarity | null; agreement: number | null } {
  if (values.length < 2) return { modal: values[0] ?? null, agreement: null };
  const counts = new Map<Rarity, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  let modal: Rarity | null = null;
  let best = 0;
  for (const [rarity, count] of counts) if (count > best) [modal, best] = [rarity, count];
  return { modal, agreement: best / values.length };
}

export function classifyMatch(gameMode: string | null, mapId: number | null, hasAugments: boolean): MatchKind {
  if (gameMode === "CHERRY") return "arena";
  if (!hasAugments) return "no-augments";
  // 12 = Howling Abyss. A Mayhem-tagged mode name is accepted too, whatever the map id says.
  if (mapId === 12 || /aram|kiwi|mayhem/i.test(gameMode ?? "")) return "mayhem-like";
  return "augments-other-map";
}

export function analyzeMatchSlots(match: unknown, lookup: AugmentLookup): MatchSlotAnalysis {
  const root = isRecord(match) ? match : {};
  const metadata = isRecord(root.metadata) ? root.metadata : {};
  const info = isRecord(root.info) ? root.info : {};
  const rawParticipants = Array.isArray(info.participants) ? info.participants.filter(isRecord) : [];
  const slotKeys = slotKeysOf(rawParticipants);
  const gameVersion = str(info.gameVersion);
  const headlinerPatch = isHeadlinerPatch(gameVersion) === true;
  const participants = rawParticipants.map((p) => analyzeParticipant(p, slotKeys, lookup, headlinerPatch));
  const hasAugments = participants.some((p) => p.filled > 0 || p.pentakillUpgrades.length > 0);
  const gameMode = str(info.gameMode);
  const mapId = num(info.mapId);

  const clean = participants.filter(isOrderTestRow);
  // "slot k" is positional over cardSlots (Pentakill upgrade rows removed, empties kept): a hole
  // means a skipped round, so the next card still counts for the slot it sits in
  const slotRarityAgreement: SlotRarityAgreement[] = slotKeys.map((_, index) => {
    const holders = clean.filter((p) => (p.cardSlots[index] ?? 0) !== 0);
    const values = holders
      .map((p) => p.rarities[p.cardSlots.slice(0, index + 1).filter((v) => v !== 0).length - 1] ?? null)
      .filter((r): r is Rarity => r !== null);
    const { modal, agreement } = modalRarity(values);
    return { slot: index + 1, filled: holders.length, modal, agreement };
  });

  let silverSilverViolations = 0;
  for (const p of clean) {
    if (p.pattern !== "prefix" || p.filled < 2) continue;
    if (p.rarities[0] === "silver" && p.rarities[1] === "silver") silverSilverViolations += 1;
  }

  return {
    matchId: str(metadata.matchId),
    queueId: num(info.queueId),
    gameMode,
    mapId,
    gameVersion,
    gameDurationSeconds: num(info.gameDuration),
    slotKeys,
    hasAugments,
    kind: classifyMatch(gameMode, mapId, hasAugments),
    participants,
    slotRarityAgreement,
    silverSilverViolations,
    overLevelParticipants: participants.filter((p) => p.overLevel).length,
    excludedParticipants: participants.length - clean.length,
    pentakillParticipants: participants.filter((p) => p.pentakillUpgrades.length > 0).length,
    kdaCandidates: participants.filter((p) => p.extraPick === "kda-candidate").length,
    headlinerPatch,
    headlinerFieldCandidates: findHeadlinerFieldCandidates(match),
  };
}

function count(map: Record<string, number>, key: string | number | null): void {
  const k = key === null ? "unknown" : String(key);
  map[k] = (map[k] ?? 0) + 1;
}

/**
 * Pool the Mayhem-like matches into one verdict. "supported" needs the picks
 * to behave like rounds on every test at once; a single test failing beyond
 * what Golden Rerolls explain reads "contradicted"; too little data reads
 * "inconclusive". The thresholds are stated in `reasons` so a reader can judge
 * them against the raw counts.
 */
export function aggregateSlotEvidence(
  analyses: MatchSlotAnalysis[],
  options: { minMatches?: number; minClean?: number } = {},
): SlotEvidence {
  const minMatches = options.minMatches ?? 10;
  const minClean = options.minClean ?? 40;
  const mayhem = analyses.filter((a) => a.kind === "mayhem-like");
  const participants = mayhem.flatMap((a) => a.participants);
  const filledParticipants = participants.filter((p) => p.filled > 0);
  const holeParticipants = participants.filter((p) => p.pattern === "holes").length;
  const prefixShare = filledParticipants.length ? (filledParticipants.length - holeParticipants) / filledParticipants.length : null;
  const cleanFilled = filledParticipants.filter(isOrderTestRow);
  const excludedParticipants = filledParticipants.length - cleanFilled.length;
  const pentakillParticipants = participants.filter((p) => p.pentakillUpgrades.length > 0).length;
  const kdaCandidates = participants.filter((p) => p.extraPick === "kda-candidate").length;
  const headlinerMatches = mayhem.filter((a) => a.headlinerPatch).length;
  const headlinerFieldCandidates = [...new Set(analyses.flatMap((a) => a.headlinerFieldCandidates))].sort();

  const slotCount = Math.max(0, ...mayhem.map((a) => a.slotKeys.length));
  const perSlot = Array.from({ length: slotCount }, (_, index) => {
    const rows = mayhem.map((a) => a.slotRarityAgreement[index]).filter((r): r is SlotRarityAgreement => !!r);
    const measured = rows.filter((r) => r.agreement !== null);
    const meanAgreement = measured.length ? measured.reduce((s, r) => s + (r.agreement ?? 0), 0) / measured.length : null;
    return { slot: index + 1, filled: rows.reduce((s, r) => s + r.filled, 0), meanAgreement, matchesMeasured: measured.length };
  });

  const silverSilverPairs = cleanFilled.filter((p) => p.pattern === "prefix" && p.filled >= 2 && p.rarities[0] && p.rarities[1]).length;
  const silverSilverViolations = mayhem.reduce((s, a) => s + a.silverSilverViolations, 0);
  const overLevelParticipants = mayhem.reduce((s, a) => s + a.overLevelParticipants, 0);
  const unmappedIds = [...new Set(participants.flatMap((p) => p.unmapped))].sort((a, b) => a - b);

  const queueIds: Record<string, number> = {};
  const gameVersions: Record<string, number> = {};
  for (const a of mayhem) {
    count(queueIds, a.queueId);
    count(gameVersions, a.gameVersion);
  }

  const reasons: string[] = [];
  let verdict: ProbeVerdict = "inconclusive";
  if (mayhem.length < minMatches) {
    reasons.push(`${mayhem.length} Mayhem-like matches with augments; ${minMatches} needed for a verdict`);
  } else if (filledParticipants.length === 0) {
    reasons.push("no participant carries a playerAugment value");
  } else if (cleanFilled.length < minClean) {
    reasons.push(`${cleanFilled.length} participants without a Transmute, Pandora's Box or K/DA extra pick; ${minClean} needed for the order tests`);
  } else {
    const agreementRows = perSlot.filter((s) => s.matchesMeasured >= 3 && s.meanAgreement !== null);
    const weakest = agreementRows.length ? Math.min(...agreementRows.map((s) => s.meanAgreement ?? 0)) : null;
    const violationShare = silverSilverPairs ? silverSilverViolations / silverSilverPairs : 0;
    const overLevelShare = cleanFilled.length ? overLevelParticipants / cleanFilled.length : 0;
    const mappedShare = 1 - unmappedIds.length / Math.max(1, new Set(participants.flatMap((p) => p.picks)).size);

    const fails: string[] = [];
    if ((prefixShare ?? 0) < 0.98) fails.push(`fill shape: ${holeParticipants} participants have a hole before a filled slot (prefix share ${fmt(prefixShare)})`);
    if (weakest !== null && weakest < 0.9) fails.push(`rarity sync: weakest slot agreement ${fmt(weakest)} (tier sync predicts ≥ 0.90 after Golden Rerolls)`);
    if (violationShare > 0.02) fails.push(`silver-silver: ${silverSilverViolations} of ${silverSilverPairs} first two picks both silver (rule says never)`);
    if (overLevelShare > 0.02) fails.push(`levels: ${overLevelParticipants} participants hold more augments than their final level could open`);
    if (mappedShare < 0.9) fails.push(`ids: ${unmappedIds.length} playerAugment values are not CDragon roster ids the catalog knows`);

    if (fails.length === 0) {
      verdict = "supported";
      reasons.push(
        `${mayhem.length} matches, ${cleanFilled.length} participants with picks and no Transmute/Pandora/K/DA extra (${excludedParticipants} excluded): no holes beyond 2%, slot rarity agreement ≥ 0.90, silver-silver ≤ 2%, levels consistent, ids known`,
      );
      if (headlinerMatches) {
        reasons.push(
          `${headlinerMatches} Headliner-patch matches: ${kdaCandidates} rows read as K/DA extra picks, ${pentakillParticipants} rows carried Pentakill upgrade ids (dropped before counting)`,
        );
      }
    } else if (weakest !== null && weakest < 0.6 || (prefixShare ?? 1) < 0.9 || violationShare > 0.1) {
      verdict = "contradicted";
      reasons.push(...fails);
    } else {
      reasons.push(...fails);
    }
  }

  return {
    matches: mayhem.length,
    participants: participants.length,
    filledParticipants: filledParticipants.length,
    excludedParticipants,
    cleanParticipants: cleanFilled.length,
    pentakillParticipants,
    kdaCandidates,
    headlinerMatches,
    headlinerFieldCandidates,
    prefixShare,
    holeParticipants,
    perSlot,
    silverSilverViolations,
    silverSilverPairs,
    overLevelParticipants,
    unmappedIds,
    queueIds,
    gameVersions,
    verdict,
    reasons,
  };
}

function fmt(value: number | null): string {
  return value === null ? "n/a" : value.toFixed(2);
}

export type TimelineAugmentEvidence = {
  frames: number;
  eventTypes: Record<string, number>;
  /** events whose type or keys mention augments, with timestamp and participant only */
  augmentEvents: Array<{ type: string | null; timestamp: number | null; participantId: number | null; keys: string[] }>;
};

/** Does the timeline say when a pick happened? Arena timelines never have; Mayhem is unverified. */
export function summarizeTimelineAugmentEvents(timeline: unknown): TimelineAugmentEvidence {
  const root = isRecord(timeline) ? timeline : {};
  const info = isRecord(root.info) ? root.info : {};
  const frames = Array.isArray(info.frames) ? info.frames.filter(isRecord) : [];
  const eventTypes: Record<string, number> = {};
  const augmentEvents: TimelineAugmentEvidence["augmentEvents"] = [];
  for (const frame of frames) {
    const events = Array.isArray(frame.events) ? frame.events.filter(isRecord) : [];
    for (const event of events) {
      const type = str(event.type);
      count(eventTypes, type);
      const keys = Object.keys(event);
      if (/augment/i.test(type ?? "") || keys.some((k) => /augment/i.test(k))) {
        augmentEvents.push({ type, timestamp: num(event.timestamp), participantId: num(event.participantId), keys: keys.sort() });
      }
    }
  }
  return { frames: frames.length, eventTypes, augmentEvents };
}
