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
 */

export const ROUND_LEVELS = [3, 7, 11, 15] as const;
export const SLOT_KEY_PATTERN = /^playerAugment(\d+)$/;

export type Rarity = "silver" | "gold" | "prismatic";

/** augments that grant or re-roll augments outside the selection screens */
export const EXTRA_AUGMENT_IDS: ReadonlySet<string> = new Set([
  "ARAM_TransmuteGold",
  "ARAM_TransmutePrismatic",
  "ARAM_TransmuteChaos",
  "ARAM_PandorasBox",
]);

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
  filled: number;
  pattern: FillPattern;
  /** rarity per filled slot, null when the id is not in the lookup */
  rarities: (Rarity | null)[];
  augmentIds: (string | null)[];
  /** numeric ids the catalog does not know */
  unmapped: number[];
  /** Transmute / Pandora's Box augments held: this row is excluded from the order tests */
  extraGranters: string[];
  /** filled slots exceed the rounds the final level could have opened (clean rows only) */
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
  /** participants holding a Transmute or Pandora's Box, left out of the order tests */
  excludedParticipants: number;
};

export type MatchKind = "mayhem-like" | "arena" | "augments-other-map" | "no-augments";

export type ProbeVerdict = "supported" | "contradicted" | "inconclusive";

export type SlotEvidence = {
  matches: number;
  participants: number;
  filledParticipants: number;
  /** filled participants holding a Transmute or Pandora's Box, excluded from the order tests */
  excludedParticipants: number;
  /** filled participants the order tests ran on */
  cleanParticipants: number;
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

function analyzeParticipant(p: Record<string, unknown>, slotKeys: string[], lookup: AugmentLookup): ParticipantSlots {
  const slots = slotKeys.map((key) => num(p[key]) ?? 0);
  const filledSlots = slots.filter((v) => v !== 0);
  const rarities: (Rarity | null)[] = [];
  const augmentIds: (string | null)[] = [];
  const unmapped: number[] = [];
  for (const id of filledSlots) {
    const entry = lookup.get(id);
    rarities.push(entry?.rarity ?? null);
    augmentIds.push(entry?.augmentId ?? null);
    if (!entry) unmapped.push(id);
  }
  const champLevel = num(p.champLevel);
  const extraGranters = augmentIds.filter((id): id is string => id !== null && EXTRA_AUGMENT_IDS.has(id));
  return {
    participantId: num(p.participantId),
    championName: str(p.championName),
    teamId: num(p.teamId),
    win: typeof p.win === "boolean" ? p.win : null,
    champLevel,
    slots,
    filled: filledSlots.length,
    pattern: fillPattern(slots),
    rarities,
    augmentIds,
    unmapped,
    extraGranters,
    overLevel: extraGranters.length === 0 && filledSlots.length > roundsOpenedAtLevel(champLevel),
  };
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
  const participants = rawParticipants.map((p) => analyzeParticipant(p, slotKeys, lookup));
  const hasAugments = participants.some((p) => p.filled > 0);
  const gameMode = str(info.gameMode);
  const mapId = num(info.mapId);

  const clean = participants.filter((p) => p.extraGranters.length === 0);
  const slotRarityAgreement: SlotRarityAgreement[] = slotKeys.map((_, index) => {
    const values = clean
      .filter((p) => p.slots[index] !== 0)
      .map((p) => {
        // rarity of this positional slot: filled slots are indexed by fill order, so walk back to the position
        const positional = p.slots.slice(0, index + 1).filter((v) => v !== 0).length - 1;
        return p.rarities[positional] ?? null;
      })
      .filter((r): r is Rarity => r !== null);
    const { modal, agreement } = modalRarity(values);
    return { slot: index + 1, filled: clean.filter((p) => p.slots[index] !== 0).length, modal, agreement };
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
    gameVersion: str(info.gameVersion),
    gameDurationSeconds: num(info.gameDuration),
    slotKeys,
    hasAugments,
    kind: classifyMatch(gameMode, mapId, hasAugments),
    participants,
    slotRarityAgreement,
    silverSilverViolations,
    overLevelParticipants: participants.filter((p) => p.overLevel).length,
    excludedParticipants: participants.length - clean.length,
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
  const cleanFilled = filledParticipants.filter((p) => p.extraGranters.length === 0);
  const excludedParticipants = filledParticipants.length - cleanFilled.length;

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
    reasons.push(`${cleanFilled.length} participants without a Transmute or Pandora's Box; ${minClean} needed for the order tests`);
  } else {
    const agreementRows = perSlot.filter((s) => s.matchesMeasured >= 3 && s.meanAgreement !== null);
    const weakest = agreementRows.length ? Math.min(...agreementRows.map((s) => s.meanAgreement ?? 0)) : null;
    const violationShare = silverSilverPairs ? silverSilverViolations / silverSilverPairs : 0;
    const overLevelShare = cleanFilled.length ? overLevelParticipants / cleanFilled.length : 0;
    const mappedShare = 1 - unmappedIds.length / Math.max(1, new Set(participants.flatMap((p) => p.slots.filter((v) => v !== 0))).size);

    const fails: string[] = [];
    if ((prefixShare ?? 0) < 0.98) fails.push(`fill shape: ${holeParticipants} participants have a hole before a filled slot (prefix share ${fmt(prefixShare)})`);
    if (weakest !== null && weakest < 0.9) fails.push(`rarity sync: weakest slot agreement ${fmt(weakest)} (tier sync predicts ≥ 0.90 after Golden Rerolls)`);
    if (violationShare > 0.02) fails.push(`silver-silver: ${silverSilverViolations} of ${silverSilverPairs} first two picks both silver (rule says never)`);
    if (overLevelShare > 0.02) fails.push(`levels: ${overLevelParticipants} participants hold more augments than their final level could open`);
    if (mappedShare < 0.9) fails.push(`ids: ${unmappedIds.length} playerAugment values are not CDragon roster ids the catalog knows`);

    if (fails.length === 0) {
      verdict = "supported";
      reasons.push(
        `${mayhem.length} matches, ${cleanFilled.length} participants with picks and no Transmute/Pandora (${excludedParticipants} excluded): no holes beyond 2%, slot rarity agreement ≥ 0.90, silver-silver ≤ 2%, levels consistent, ids known`,
      );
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
