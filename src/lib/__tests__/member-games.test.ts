import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import type { SafeMatchExport } from "@/lib/contracts/telemetry";
import { handleTelemetryUpload, type TelemetryDeps } from "@/lib/api/telemetry";
import { buildCommunityRecap } from "@/lib/member-games/community";
import { buildRecap, newestFirst, type RecapGame } from "@/lib/member-games/recap";
import { toMemberGameRows, type MemberGameRow } from "@/lib/member-games/rows";
import { toStoreRows } from "@/lib/telemetry/store-rows";
import { parseBatch } from "@/lib/telemetry/validate";

const root = process.cwd();
const read = (p: string) => readFileSync(path.join(root, p), "utf8");
const HASH_A = "ab12cd34".repeat(8);
const HASH_B = "fe98dc76".repeat(8);

/** Ten rows; s0 (team 100, won) is the uploader's when a slot is named. */
function match(overrides: Record<string, unknown> = {}) {
  return {
    schemaVersion: 1,
    gameHash: HASH_A,
    patch: "26.24",
    queueId: 2400,
    durationSeconds: 1200,
    collectedAt: "2026-12-18T10:00:00Z",
    source: "owned-history",
    participants: Array.from({ length: 10 }, (_, i) => ({
      slot: `s${i}`,
      team: i < 5 ? 100 : 200,
      championSlug: i === 0 ? "jinx" : "brand",
      augmentSlugs: i === 0 ? ["bees", "recursion"] : ["chain-reaction"],
      itemIds: ["3020"],
      won: i < 5,
      stats: { kills: i === 0 ? 12 : 2, deaths: 4, assists: 10, damageToChampions: i === 0 ? 40_000 : 10_000 + i },
    })),
    ...overrides,
  };
}

const parsed = (raw: unknown): SafeMatchExport[] => {
  const result = parseBatch([raw]);
  if (!result.ok) throw new Error(result.error);
  return result.matches;
};

describe("which row of an upload is the member's", () => {
  test("the uploader's own game names their row without augment screens", () => {
    const [m] = parsed(match({ contributorSlot: "s0" }));
    expect(m.contributorSlot).toBe("s0");
  });

  test("a teammate-lane game never names an uploader, and a slot must be one of the ten rows", () => {
    expect(parseBatch([match({ source: "snowball", contributorSlot: "s0" })]).ok).toBe(false);
    expect(parseBatch([match({ contributorSlot: "nobody" })]).ok).toBe(false);
  });

  test("the match store keeps its meaning: a slot there still means the game carries augment screens", () => {
    const rows = toStoreRows(parsed(match({ contributorSlot: "s0" })), "batch-1");
    expect(rows.matches[0].contributor_slot).toBeNull();
    const round = { round: 1, offeredAugmentSlugs: ["bees", "b", "c"], selectedAugmentSlug: "bees", offsetSeconds: 180, ocrConfidence: 0.9 };
    const withRounds = toStoreRows(parsed(match({ contributorSlot: "s0", contributorRounds: [round] })), "batch-1");
    expect(withRounds.matches[0].contributor_slot).toBe("s0");
  });
});

describe("member game rows", () => {
  test("keeps the member's own row with the team totals and their damage place", () => {
    const [row] = toMemberGameRows(parsed(match({ contributorSlot: "s0" })), "u1");
    expect(row).toMatchObject({
      user_id: "u1",
      game_hash: HASH_A,
      patch: "26.24",
      duration_seconds: 1200,
      collected_at: "2026-12-18T10:00:00.000Z",
      champion_slug: "jinx",
      augment_slugs: ["bees", "recursion"],
      won: true,
      kills: 12,
      deaths: 4,
      assists: 10,
      damage_to_champions: 40_000,
      team_kills: 12 + 2 * 4,
      team_damage: 40_000 + 10_001 + 10_002 + 10_003 + 10_004,
      damage_rank: 1,
      picks: null,
    });
  });

  test("a number the upload did not send is null, never zero", () => {
    const [row] = toMemberGameRows(parsed(match({ contributorSlot: "s0" })), "u1");
    expect([row.gold_earned, row.damage_taken, row.penta_kills, row.largest_critical_strike, row.champ_level]).toEqual([null, null, null, null, null]);
  });

  test("a game that does not say which row is the uploader's is left out, not guessed", () => {
    expect(toMemberGameRows(parsed(match()), "u1")).toEqual([]);
  });

  test("keeps the member's augment screens with the reroll count", () => {
    const round = {
      round: 1,
      offeredAugmentSlugs: ["bees", null, "c"],
      rerolledFrom: [["x", "y", "z"]],
      selectedAugmentSlug: "bees",
      offsetSeconds: 180,
      ocrConfidence: 0.9,
    };
    const [row] = toMemberGameRows(parsed(match({ contributorSlot: "s0", contributorRounds: [round] })), "u1");
    expect(row.picks).toEqual([{ round: 1, offered: ["bees", null, "c"], selected: "bees", rerolls: 1 }]);
  });

  test("no name, account id or other player's row is in a member game row", () => {
    const [row] = toMemberGameRows(parsed(match({ contributorSlot: "s0" })), "u1");
    const text = JSON.stringify(row);
    expect(text).not.toContain("brand");
    expect(text).not.toContain("chain-reaction");
    expect(Object.keys(row)).not.toContain("slot");
  });
});

const game = (over: Partial<RecapGame> = {}): RecapGame => ({
  game_hash: HASH_A,
  patch: "26.24",
  duration_seconds: 1200,
  collected_at: "2026-12-18T10:00:00.000Z",
  champion_slug: "jinx",
  augment_slugs: ["bees"],
  item_ids: [],
  won: true,
  kills: 10,
  deaths: 5,
  assists: 20,
  damage_to_champions: 30_000,
  team_kills: 40,
  team_damage: 100_000,
  damage_rank: 2,
  damage_taken: null,
  gold_earned: null,
  champ_level: null,
  double_kills: null,
  triple_kills: null,
  quadra_kills: null,
  penta_kills: null,
  largest_critical_strike: null,
  picks: null,
  ...over,
});

describe("recap", () => {
  test("no games is no recap, not a page of zeros", () => {
    expect(buildRecap([])).toBeNull();
  });

  test("counts games, wins and the ratios from the member's own rows", () => {
    const recap = buildRecap([
      game(),
      game({ game_hash: HASH_B, won: false, kills: 2, deaths: 5, assists: 8, damage_to_champions: 10_000, team_kills: 20, team_damage: 100_000, damage_rank: 1, champion_slug: "shen" }),
    ])!;
    expect(recap.games).toBe(2);
    expect([recap.wins, recap.losses, recap.winRate]).toEqual([1, 1, 0.5]);
    expect([recap.kills, recap.deaths, recap.assists]).toEqual([12, 10, 28]);
    expect(recap.kda).toBe(4);
    expect(recap.killParticipation).toBeCloseTo(40 / 60);
    expect(recap.damageShare).toBeCloseTo(0.2);
    expect(recap.topDamageGames).toBe(1);
    expect(recap.secondsPlayed).toBe(2400);
    expect(recap.champions.map((c) => [c.slug, c.games])).toEqual([["jinx", 1], ["shen", 1]]);
  });

  test("a deathless member has no KDA ratio rather than an invented one", () => {
    expect(buildRecap([game({ deaths: 0 })])!.kda).toBeNull();
  });

  test("a measure only some uploads carry is summed over those games and says how many", () => {
    const recap = buildRecap([game({ gold_earned: 15_000 }), game({ game_hash: HASH_B })])!;
    expect(recap.gold).toEqual({ value: 15_000, games: 1 });
    expect(recap.damageTaken).toBeNull();
    expect(recap.multikills).toBeNull();
    const withMulti = buildRecap([game({ double_kills: 3, triple_kills: 1, quadra_kills: 0, penta_kills: 0 }), game({ game_hash: HASH_B })])!;
    expect(withMulti.multikills).toEqual({ double: 3, triple: 1, quadra: 0, penta: 0, games: 1 });
  });

  test("augments are counted once a game and screens are counted with their rerolls", () => {
    const recap = buildRecap([
      game({ augment_slugs: ["bees", "bees", "recursion"], picks: [{ round: 1, offered: ["bees", "b", "c"], selected: "bees", rerolls: 2 }] }),
      game({ game_hash: HASH_B, augment_slugs: ["bees"], picks: [{ round: 1, offered: ["bees", "b", "c"], selected: "bees", rerolls: 0 }] }),
    ])!;
    expect(recap.augments).toEqual([{ slug: "bees", games: 2 }, { slug: "recursion", games: 1 }]);
    expect(recap.picks).toEqual({ screens: 2, rerolled: 1 });
  });

  test("records name the game they come from and skip measures nobody sent", () => {
    const recap = buildRecap([game(), game({ game_hash: HASH_B, kills: 31, champion_slug: "shen", duration_seconds: 900 })])!;
    expect(recap.records.kills).toEqual({ value: 31, champion: "shen", gameHash: HASH_B });
    expect(recap.records.longest).toEqual({ value: 1200, champion: "jinx", gameHash: HASH_A });
    expect(recap.records.crit).toBeNull();
  });

  test("patches are newest first by number, and games by collection time", () => {
    const recap = buildRecap([game({ patch: "26.9" }), game({ game_hash: HASH_B, patch: "26.24" })])!;
    expect(recap.patches).toEqual(["26.24", "26.9"]);
    const ordered = newestFirst([game({ collected_at: "2026-12-01T00:00:00.000Z" }), game({ game_hash: HASH_B, collected_at: "2026-12-18T00:00:00.000Z" }), game({ game_hash: "c".repeat(64), collected_at: null })]);
    expect(ordered.map((g) => g.game_hash)).toEqual([HASH_B, HASH_A, "c".repeat(64)]);
  });
});

describe("an upload from a linked device fills the member's collection", () => {
  function deps(overrides: Partial<TelemetryDeps> = {}): TelemetryDeps {
    return {
      resolveDeviceToken: async (token) => (token === "member-token" ? { deviceId: "d1", userId: "u1" } : token === "anon-token" ? { deviceId: "d2", userId: null } : null),
      knownGameHashes: async () => new Set<string>(),
      putBatch: async () => {},
      recordBatch: async () => {},
      registerDevice: async () => ({ deviceToken: "x" }),
      gamesInLastDay: async () => 0,
      gameIdKey: () => null,
      createDeviceCode: async () => ({ code: "WXYZ-1234", expiresInSeconds: 600 }),
      linkDevice: async () => ({ approved: true }),
      exchangeDeviceCode: async () => null,
      getUserId: async () => "u1",
      ...overrides,
    };
  }
  const upload = (token: string, body: unknown, overrides: Partial<TelemetryDeps>) =>
    handleTelemetryUpload(
      new Request("http://test.local", { method: "POST", headers: { authorization: `Bearer ${token}` }, body: JSON.stringify(body) }),
      deps(overrides),
    );

  test("saves the member's row, also for a game another install already uploaded", async () => {
    const saved: MemberGameRow[][] = [];
    const response = await upload("member-token", [match({ contributorSlot: "s0" })], {
      knownGameHashes: async () => new Set([HASH_A]),
      saveMemberGames: async (rows) => void saved.push(rows),
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ accepted: 0, duplicates: 1 });
    expect(saved).toHaveLength(1);
    expect(saved[0][0]).toMatchObject({ user_id: "u1", game_hash: HASH_A, champion_slug: "jinx" });
  });

  test("an anonymous install saves nothing under any account", async () => {
    const saved: MemberGameRow[][] = [];
    const response = await upload("anon-token", [match({ contributorSlot: "s0" })], { saveMemberGames: async (rows) => void saved.push(rows) });
    expect(response.status).toBe(200);
    expect(saved).toEqual([]);
  });

  test("when the collection cannot be written the overlay keeps the batch (503), and nothing else is stored", async () => {
    const stored: string[] = [];
    const response = await upload("member-token", [match({ contributorSlot: "s0" })], {
      saveMemberGames: async () => {
        throw new Error("member_games write failed");
      },
      putBatch: async (key) => void stored.push(key),
    });
    expect(response.status).toBe(503);
    expect(response.headers.get("Retry-After")).toBe("3600");
    expect(stored).toEqual([]);
  });
});

describe("everyone's recap, shown until a member has games of their own", () => {
  const champs = [
    { slug: "jinx", name: "Jinx" },
    { slug: "shen", name: "Shen" },
  ];
  const band = (patch: string, champion_slug: string, games: number) => ({
    patch,
    champion_slug,
    games,
    dpm: [1, 2, 3],
    taken_games: games,
    taken_pm: [1, 2, 3],
    gold_games: games,
    gold_pm: [1, 2, 3],
  });

  test("tells the newest patch with enough games, most played champion first, and counts player rows", () => {
    const recap = buildCommunityRecap(
      [band("26.24", "jinx", 300), band("26.24", "shen", 420), band("26.24", "not-in-catalog", 50), band("26.23", "jinx", 9000)],
      [{ patch: "26.24", measure: "kills", place: 1, champion_slug: "shen", value: 44, duration_seconds: 1500, out_of: 770 }],
      champs,
    )!;
    expect(recap.patch).toBe("26.24");
    expect(recap.playerGames).toBe(770);
    expect(recap.championsSeen).toBe(3);
    expect(recap.champions.map((c) => [c.slug, c.games])).toEqual([["shen", 420], ["jinx", 300]]);
    expect(recap.records[0]).toMatchObject({ measure: "kills", entries: [{ value: 44, champion: { slug: "shen" } }] });
  });

  test("unread snapshots are a gap, and unread records leave the rest standing", () => {
    expect(buildCommunityRecap(null, null, champs)).toBeNull();
    expect(buildCommunityRecap([band("26.24", "jinx", 10)], null, champs)).toBeNull();
    expect(buildCommunityRecap([band("26.24", "jinx", 300)], null, champs)!.records).toEqual([]);
  });
});

describe("sharing", () => {
  test("both recaps offer the share card, and the card is drawn in the browser, not sent anywhere", () => {
    const page = read("src/app/[locale]/my-games/page.tsx");
    expect(page.match(/<ShareCard /g)).toHaveLength(2);
    const card = read("src/components/member/ShareCard.tsx");
    expect(card).toContain('"use client"');
    expect(card).toContain("navigator.share({ files: [file]");
    expect(card).not.toMatch(/fetch\(/);
    expect(card).toContain("WASFUN.LOL");
  });

  test("every language has every string of the page", () => {
    const keys = (locale: string) => Object.keys(JSON.parse(read(`messages/${locale}.json`)).myGames).sort();
    const locales: string[] = JSON.parse(read("src/i18n/locales.json")).locales.map((l: { code: string }) => l.code);
    expect(locales.length).toBe(13);
    for (const locale of locales) expect(keys(locale), locale).toEqual(keys("en"));
    const used = [...read("src/app/[locale]/my-games/page.tsx").matchAll(/\bt\("([A-Za-z]+)"/g)].map((m) => m[1]);
    for (const key of used) expect(keys("en"), key).toContain(key);
  });
});

describe("the page and its table stay on the member rung", () => {
  const page = () => read("src/app/[locale]/my-games/page.tsx");

  test("the member gate runs before any game is read, and the page is off with the member-extras flag", () => {
    const code = page();
    expect(code).toContain("if (!memberExtrasEnabled()) notFound()");
    expect(code.indexOf("requireActiveEntitlement()")).toBeGreaterThan(-1);
    expect(code.indexOf("requireActiveEntitlement()")).toBeLessThan(code.indexOf("readMemberGames("));
    expect(code).toContain("readMemberGames(gate.user.id");
    expect(code).toContain("robots: { index: false, follow: false }");
  });

  test("the augment section checks the augment-statistics kill switch", () => {
    expect(page()).toContain("augmentStatsEnabled()");
  });

  test("rates go through formatDecimal, never toFixed", () => {
    expect(page()).not.toContain("toFixed");
  });

  test("the table is service-role only and goes with the account", () => {
    const sql = read("supabase/migrations/20261218_member_games.sql");
    expect(sql).toContain("alter table public.member_games enable row level security");
    expect(sql).not.toMatch(/create policy/i);
    expect(sql).toMatch(/revoke all on public\.member_games from anon, authenticated/);
    expect(sql).toMatch(/user_id uuid not null references auth\.users\(id\) on delete cascade/);
    expect(sql).toMatch(/primary key \(user_id, game_hash\)/);
    // The match store is pruned to recent games; a collection must outlive it.
    expect(sql).not.toMatch(/references public\.telemetry_/);
  });

  test("the reader asks only for the signed-in member's rows", () => {
    const reader = read("src/lib/member-games/read.ts");
    expect(reader).toContain("user_id: `eq.${userId}`");
    expect(reader).toContain("supabaseServiceHeaders");
  });
});

describe("account link disclosure", () => {
  const root = process.cwd();
  const text = (file: string) => readFileSync(path.join(root, file), "utf-8");

  test("the privacy page says what linking saves, in every language, whenever the link form is offered", () => {
    const codes = (JSON.parse(text("src/i18n/locales.json")) as { locales: { code: string }[] }).locales.map((l) => l.code);
    expect(codes.length).toBe(13);
    for (const code of codes) {
      const privacy = (JSON.parse(text(`messages/${code}.json`)) as { privacy: Record<string, string> }).privacy;
      expect(privacy.s2Linked?.trim().length, code).toBeGreaterThan(80);
      expect(privacy.s2Linked, code).toMatch(/Riot[ -]ID/);
    }
    const page = text("src/app/[locale]/privacy/page.tsx");
    expect(page).toContain('{n === 2 && deviceLinkEnabled() ? <p className="mt-2">{t("s2Linked")}</p> : null}');
  });

  test("the overlay names the player's row only on a linked install, which the upload route then saves", () => {
    const collector = text("overlay/src-tauri/src/collector.rs");
    expect(collector).toContain("if own_row || !rounds.is_empty() {");
    expect(collector).toContain("state.account_linked()");
    // The routes the overlay's link uses exist on the site.
    for (const route of ["code", "token", "link"]) {
      expect(text(`src/app/api/device/${route}/route.ts`).length, route).toBeGreaterThan(0);
    }
    expect(collector).toContain('pub const LINK_CODE_PATH: &str = "/api/device/code";');
    expect(collector).toContain('pub const LINK_TOKEN_PATH: &str = "/api/device/token";');
  });
});
