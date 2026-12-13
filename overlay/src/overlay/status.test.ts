import { describe, expect, it } from "vitest";
import { diagnosticLines, platformOf, statusLine, type PanelState, type StatusInput } from "./status";
import type { GameDetection } from "./types";
import type { ItemSetImportState } from "../model/itemSet";
import type { RatesState } from "./useChampionRates";

const detection = (overrides: Partial<GameDetection> = {}): GameDetection => ({
  client_found: true,
  phase: "inProgress",
  queue_id: 2400,
  queue_type: "ARAM_MAYHEM",
  queue_mode: "ARAM",
  is_mayhem: true,
  game_id: "1",
  ...overrides,
});

const base: StatusInput = {
  platform: "windows",
  captureAllowed: null,
  detection: detection(),
  windowState: { found: true, foreground: true },
  inFront: true,
  displayMode: "borderless",
  ocrReady: true,
  dataError: null,
  update: "idle",
};

describe("platformOf", () => {
  it("reads WebView2 and WKWebView user agents", () => {
    expect(
      platformOf("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Edg/129.0"),
    ).toBe("windows");
    expect(platformOf("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15")).toBe(
      "macos",
    );
    expect(platformOf("Mozilla/5.0 (X11; Linux x86_64)")).toBe("other");
  });
});

describe("statusLine", () => {
  it("says the overlay is reading during a Mayhem game", () => {
    expect(statusLine(base)).toBe("Mayhem game · reading the augment screen");
  });

  it("explains when League is in the background", () => {
    expect(statusLine({ ...base, inFront: false })).toContain("shows when League is in front");
  });

  it("warns about Fullscreen, the one mode it cannot draw over", () => {
    expect(statusLine({ ...base, displayMode: "fullscreen" })).toContain("switch to Borderless");
    expect(statusLine({ ...base, displayMode: "windowed" })).not.toContain("Fullscreen");
    expect(statusLine({ ...base, displayMode: "unknown" })).not.toContain("Fullscreen");
  });

  it("names the blockers before anything else", () => {
    expect(statusLine({ ...base, update: "installing" })).toBe("Installing an update…");
    expect(statusLine({ ...base, dataError: "x" })).toBe("Overlay data failed to load");
    expect(statusLine({ ...base, ocrReady: false })).toContain("OCR language pack");
  });

  it("asks for Screen Recording on a Mac that has not allowed it", () => {
    const mac = { ...base, platform: "macos" as const };
    expect(statusLine({ ...mac, captureAllowed: false })).toContain("Allow Screen Recording");
    expect(statusLine({ ...mac, captureAllowed: true })).toBe("Mayhem game · reading the augment screen");
  });

  it("names the missing OCR language pack when engines run but none reads the game's language", () => {
    const missing = {
      state: "missing-language" as const,
      game_language: "zh-TW",
      client_locale: "zh_TW",
      installed: ["en-US"],
    };
    expect(statusLine({ ...base, cardReading: missing })).toBe(
      "Card reading needs the Traditional Chinese OCR language pack",
    );
    // Not running League is still the first thing to say.
    expect(
      statusLine({ ...base, cardReading: missing, detection: { ...detection(), client_found: false } }),
    ).toBe("League is not running");
    const ready = {
      state: "ready" as const,
      game_language: "zh-TW",
      client_locale: "zh_TW",
      installed: ["zh-Hant-TW"],
    };
    expect(statusLine({ ...base, cardReading: ready })).not.toContain("OCR");
  });

  it("says so when League's language has no card names the overlay can match", () => {
    const italian = { state: "ready" as const, game_language: null, client_locale: "it_IT", installed: ["it-IT"] };
    expect(statusLine({ ...base, cardReading: italian })).toBe(
      "League's language (it_IT) has no card names yet: switch League to English or another of our 13 languages",
    );
    // An unreadable client language is not a fault.
    expect(statusLine({ ...base, cardReading: { ...italian, client_locale: null } })).not.toContain("language");
  });

  it("asks Vietnamese players for the English pack, which Windows has instead of a Vietnamese one", () => {
    const vietnamese = {
      state: "missing-language" as const,
      game_language: "vi",
      client_locale: "vi_VN",
      installed: ["zh-Hant-TW"],
    };
    expect(statusLine({ ...base, cardReading: vietnamese })).toBe(
      "Card reading needs the English OCR language pack",
    );
    const russian = { ...vietnamese, game_language: "ru", client_locale: "ru_RU" };
    expect(statusLine({ ...base, cardReading: russian })).toBe(
      "Card reading needs the Russian OCR language pack",
    );
    const german = { ...vietnamese, game_language: "de", client_locale: "de_DE" };
    expect(statusLine({ ...base, cardReading: german })).toBe(
      "Card reading needs the German OCR language pack",
    );
  });

  it("names the Mac's own OCR blocker and never asks it to leave Fullscreen", () => {
    const mac = { ...base, platform: "macos" as const, captureAllowed: true };
    expect(statusLine({ ...mac, ocrReady: false })).toContain("macOS 10.15");
    expect(statusLine({ ...mac, displayMode: "fullscreen" })).toBe(
      "Mayhem game · reading the augment screen",
    );
  });

  it("does not claim a blocker while the OCR check is still running", () => {
    expect(statusLine({ ...base, ocrReady: null })).toBe("Mayhem game · reading the augment screen");
  });

  it("tracks the client before and after a game", () => {
    expect(statusLine({ ...base, detection: null })).toBe("League is not running");
    expect(statusLine({ ...base, detection: detection({ client_found: false }) })).toBe(
      "League is not running",
    );
    expect(
      statusLine({ ...base, detection: detection({ phase: "lobby", is_mayhem: false, queue_id: 450 }) }),
    ).toBe("League is open · waiting for an ARAM: Mayhem game");
    expect(statusLine({ ...base, detection: detection({ phase: "champSelect" }) })).toBe(
      "Mayhem queue · waiting for the game to load",
    );
  });

  it("tells in champion select why the panel is or is not on screen", () => {
    const select = detection({ phase: "champSelect" });
    const line = (panel: PanelState | null) =>
      statusLine({ ...base, detection: select, itemSets: { step: "waiting", for: "champion" }, panel });
    expect(line(null)).toBe("Champion select · pick your champion");
    expect(line({ window: "shown", view: "read" })).toBe("Champion select · pick your champion · panel shown");
    expect(line({ window: "clientBehind", view: "read" })).toBe(
      "Champion select · pick your champion · panel hidden: another window is over League",
    );
    expect(line({ window: "clientNotFound", view: "read" })).toBe(
      "Champion select · pick your champion · panel hidden: League's window not found",
    );
    expect(line({ window: "hiddenByPlayer", view: "read" })).toBe(
      "Champion select · pick your champion · panel hidden (hide key)",
    );
    expect(line({ window: "shown", view: "readFailed" })).toBe(
      "Champion select · pick your champion · panel: champion select unreadable",
    );
  });

  it("tells in champion select what became of the builds for the shop", () => {
    const select = detection({ phase: "champSelect" });
    const line = (itemSets: ItemSetImportState) => statusLine({ ...base, detection: select, itemSets });
    expect(line({ step: "idle" })).toBe("Champion select · waiting for your champion's builds");
    expect(line({ step: "waiting" })).toBe("Champion select · waiting for your champion's builds");
    expect(line({ step: "waiting", for: "champion" })).toBe("Champion select · pick your champion");
    expect(line({ step: "waiting", for: "builds" })).toBe("Champion select · waiting for your champion's builds");
    expect(line({ step: "working", attempt: 1 })).toBe("Champion select · adding builds to the shop");
    expect(line({ step: "answered", outcome: "written", sets: 2 })).toBe(
      "Champion select · 2 builds added to the shop's Recommended tab",
    );
    expect(line({ step: "answered", outcome: "unchanged", sets: 1 })).toBe(
      "Champion select · 1 build is in the shop's Recommended tab",
    );
    expect(line({ step: "answered", outcome: "disabled", sets: 2 })).toBe(
      "Champion select · builds for the shop are off in the tray",
    );
    expect(line({ step: "answered", outcome: "chinaClient", sets: 2 })).toBe(
      "Champion select · builds are not added to the shop on the China client",
    );
    expect(line({ step: "answered", outcome: "listUnreadable", sets: 2 })).toBe(
      "Champion select · builds not added yet (listUnreadable)",
    );
    expect(line({ step: "answered", outcome: "restoreFailed", sets: 2 })).toBe(
      "Champion select · the client dropped one of your item sets and refused to take your list back",
    );
  });

  it("stays idle in other game modes", () => {
    expect(
      statusLine({ ...base, detection: detection({ is_mayhem: false, queue_id: 450 }) }),
    ).toBe("In a game that is not ARAM: Mayhem · idle");
  });
});

const stages = {
  window_ms: 1.2,
  monitors_ms: 0.1,
  button_ms: 3.4,
  names_ms: 4.6,
  upscale_ms: 5.1,
  read_ms: 61.8,
  cards_remembered: 1,
  total_ms: 76.4,
};

const latency = {
  badgesMs: 640,
  captureMs: 8,
  ocrMs: 68,
  engineMs: 0,
  looks: 9,
  firstTextMs: 560,
  lookMs: 82,
  stages,
  ipcMs: 3.2,
  matchMs: 0.6,
  decidedAt: 123456,
};

describe("data in use", () => {
  const dataVersion = {
    source: "cached" as const,
    version: { patch: "26.22", scrapedAt: "2026-11-04T10:00:00+00:00" },
  };

  it("the tray line ends with the patch and day of the data, and where it came from", () => {
    expect(statusLine({ ...base, dataVersion })).toBe(
      "Mayhem game · reading the augment screen · data 26.22 (2026-11-04), saved copy",
    );
    expect(statusLine({ ...base, dataVersion: { ...dataVersion, source: "fresh" } })).toMatch(/data 26\.22 \(2026-11-04\), just downloaded$/);
    expect(statusLine({ ...base, dataVersion: { ...dataVersion, source: "bundled" } })).toMatch(/data 26\.22 \(2026-11-04\), installed with the app$/);
  });

  it("keeps the active version visible while an update waits", () => {
    expect(statusLine({ ...base, dataVersion, updateWaiting: true })).toBe(
      "Mayhem game · reading the augment screen · data 26.22 (2026-11-04), saved copy · update waiting",
    );
  });

  it("is left off before the data has loaded", () => {
    expect(statusLine(base)).toBe("Mayhem game · reading the augment screen");
  });

  it("is a diagnostics line too", () => {
    const lines = diagnosticLines({
      ...base,
      dataVersion,
      viewport: { width: 1280, height: 720, pixelRatio: 1 },
      live: null,
      championSlug: null,
      pickOpen: false,
      pick: null,
      grades: null,
      rates: { status: "idle" },
      itemSets: { step: "idle" },
      latency: null,
      paintMs: null,
      lastFrame: null,
      scanning: false,
    });
    expect(lines).toContain("overlay data: 26.22 (2026-11-04), saved copy");
  });
});

describe("diagnosticLines", () => {
  const input = {
    ...base,
    viewport: { width: 1280, height: 720, pixelRatio: 1.5 },
    live: { champion: "Garen", level: 7, is_dead: false, game_time: 600, game_mode: "KIWI", gold: 850, items: [{ id: 3078, count: 1, slot: 0 }] },
    championSlug: "garen",
    pickOpen: true,
    pick: { screen: 2, stats: 2 },
    latency: { ...latency, badgesMs: 320, captureMs: 6, ocrMs: 180, firstTextMs: 240 },
    paintMs: 7,
    rates: {
      status: "ready",
      rates: {
        provider: "aramkit",
        patch: "26.20",
        dataDate: "2026-10-17",
        augments: {
          deft: { wr: 47.1, pr: null, rarity: "silver", picks: {}, prPicks: {}, wrChange: null, prChange: null },
        },
        tiers: null,
        live: [{ slug: "deft", rarity: "silver", names: ["Deft"] }],
        pool: { deft: 2 },
        changeSince: null,
        gamePatch: "26.21",
        builds: null,
        pairs: [],
        offer: null,
      },
    } as RatesState,
    grades: {
      provider: "aramkit",
      patch: "26.20",
      dataDate: "2026-10-17",
      champions: { garen: { deft: 2, goliath: 4 } },
    },
    itemSets: { step: "answered", outcome: "written", sets: 2 } as ItemSetImportState,
    scanning: true,
    lastFrame: {
      read: [
        { text: "Sonic Boom", region_index: 0 },
        { text: "Goliath", region_index: 2 },
      ],
      matched: ["sonic-boom", "goliath"],
      stages,
      lookMs: 79,
    },
  };

    it("for a champion the catalog does not know, says what the game sent and what was tried, so a screenshot shows why no badges came", () => {
      const lines = diagnosticLines({
        ...input,
        live: {
          champion: "Name",
          champion_names: ["Name", "displayname", "game"],
          raw_champion: "game_character_displayname_Name",
          level: 3,
          is_dead: false,
          game_time: 81,
          game_mode: "KIWI",
          gold: 1570,
          items: [],
        },
        championSlug: null,
      });
      expect(lines).toContain(
        'champion not recognised: the game sent "game_character_displayname_Name" (tried "Name", "displayname", "game"); no badges until a catalog champion matches',
      );
    });

    it("says when the locked-in champion stands in for names the catalog does not know", () => {
    const lines = diagnosticLines({
      ...input,
      live: { champion: "Name", raw_champion: "game_character_displayname_Name", champion_names: ["Name"], level: 3, is_dead: false, game_time: 81, game_mode: "KIWI", gold: 0, items: [] },
      championSlug: "seraphine",
      championFromPick: true,
    });
    expect(lines).toContain(
      'champion not recognised: the game sent "game_character_displayname_Name" (tried "Name"); using the champion locked in champion select (seraphine)',
    );
  });

  it("stays quiet when the champion is known or there is no live data", () => {
      const quiet = diagnosticLines({ ...input, live: null, championSlug: null });
      expect(quiet.some((line) => line.startsWith("champion not recognised"))).toBe(false);
    });

  it("reports the physical size the OCR crops are cut from", () => {
    const lines = diagnosticLines(input);
    expect(lines[0]).toContain("1920x1080 px");
    expect(lines.join("\n")).toContain("screen mode: borderless");
    expect(lines.join("\n")).toContain("Garen level 7, 1 items (3078), 850 gold (garen)");
    expect(lines.join("\n")).toContain("pick screen: up, scanning yes, augment pick 2");
    expect(lines.join("\n")).toContain("grades: aramkit 26.20 (2026-10-17), 2 augments for garen");
    expect(lines.join("\n")).toContain("rates: aramkit 26.20 (2026-10-17), 1 augments, 1 live names, no moves, reroll off (game 26.21), no builds");
    expect(lines.join("\n")).toContain(
      "badge delay: 320 ms at most after the button (capture 6 ms, reading 180 ms)",
    );
  });

  it("splits a pick into the game's reveal and our own work, stage by stage", () => {
    const text = diagnosticLines({ ...input, latency, paintMs: 9 }).join("\n");
    expect(text).toContain(
      "pick timeline: first card text read at 560 ms, badges decided at 640 ms, 9 looks",
    );
    // 640 - 560 + 9: from the first text to the frame that shows the badges.
    expect(text).toContain(
      "our work: 89 ms from the first card text read to the badges drawn, budget 100 ms: met",
    );
    expect(text).toContain(
      "deciding look: 82 ms = window 1.2 + screen list 0.1 + button 3.4 + names 4.6 + enlarge 5.1 + recognize 62 (backend 76, 1 of 3 cards remembered) + page and backend 3.2 + matching 0.6",
    );
    expect(text).toContain("drawing: 9 ms from decided to the frame that shows the badges");
    expect(text).toContain("last look  79 ms (window 1.2 + screen list 0.1 + button 3.4 + names 4.6");
  });

  it("says the budget is missed, and that drawing is not measured yet, when so", () => {
    const text = diagnosticLines({
      ...input,
      latency: { ...latency, badgesMs: 900, firstTextMs: 500 },
      paintMs: null,
    }).join("\n");
    expect(text).toContain(
      "our work: 400 ms from the first card text read to the badges decided (not drawn yet), budget 100 ms: over",
    );
    expect(text).toContain("drawing: not measured yet");
  });

  it("says how much of the reading was the reader being built, when any was", () => {
    const text = diagnosticLines({
      ...input,
      latency: { ...latency, badgesMs: 3400, captureMs: 40, ocrMs: 2900, engineMs: 2600 },
    }).join("\n");
    expect(text).toContain(
      "badge delay: 3400 ms at most after the button (capture 40 ms, reading 2900 ms, of it 2600 ms building the reader)",
    );
  });

  it("counts the win rates that have a move since the previous release", () => {
    const ready = input.rates as Extract<RatesState, { status: "ready" }>;
    const rate = { ...ready.rates.augments.deft, wrChange: 0.2, prChange: -0.1 };
    const text = diagnosticLines({
      ...input,
      rates: {
        ...ready,
        rates: {
          ...ready.rates,
          changeSince: "2026-10-26",
          augments: { deft: rate, other: { ...rate, wrChange: null, prChange: null } },
        },
      },
    }).join("\n");
    expect(text).toContain("2 augments, 1 live names, 1 moves since 2026-10-26,");
  });

  it("shows the queue record beside the queue id, so an unlisted queue can be told apart", () => {
    expect(diagnosticLines(input).join("\n")).toContain(
      "client: found, phase inProgress, queue 2400 (ARAM_MAYHEM, ARAM)",
    );
    const unlisted = detection({ queue_id: 3270, queue_type: null, queue_mode: "KIWI" });
    expect(diagnosticLines({ ...input, detection: unlisted }).join("\n")).toContain(
      "queue 3270 (KIWI)",
    );
    const bare = detection({ queue_type: null, queue_mode: null });
    expect(diagnosticLines({ ...input, detection: bare }).join("\n")).toMatch(/queue 2400$/m);
  });

  it("lists the installed OCR languages beside the game's language", () => {
    const text = (cardReading: StatusInput["cardReading"]) =>
      diagnosticLines({ ...input, cardReading }).join("\n");
    const reading = (
      state: "ready" | "missing-language",
      game_language: string | null,
      client_locale: string | null,
      installed: string[],
    ) => ({ state, game_language, client_locale, installed });
    expect(text(reading("ready", "zh-TW", "zh_TW", ["en-US", "zh-Hant-TW"]))).toContain(
      "card reading: ready (game language zh-TW, installed: en-US, zh-Hant-TW)",
    );
    expect(text(reading("missing-language", "zh-TW", "zh_TW", ["en-US"]))).toContain(
      "card reading: missing the zh-TW pack (installed: en-US)",
    );
    expect(text(reading("ready", "zh-TW", "zh_TW", []))).toContain("card reading: ready\n");
    expect(text(reading("ready", null, "it_IT", ["it-IT"]))).toContain(
      "card reading: ready (game language it_IT, not supported, installed: it-IT)",
    );
    expect(text(null)).toMatch(/card reading: ready$/m);
  });

  it("says what became of the build card's item icons", () => {
    expect(diagnosticLines(input).join("\n")).not.toContain("item icons:");
    const icons = { wanted: 14, drawn: 11, without: 1, waiting: 2, lastError: "the League client is not reachable" };
    expect(diagnosticLines({ ...input, itemIcons: icons }).join("\n")).toContain(
      "item icons: 11 of 14 drawn, 1 the client has none for, 2 waiting (last error: the League client is not reachable)",
    );
  });

  it("says what became of the item sets", () => {
    expect(diagnosticLines(input).join("\n")).toContain("item sets: 2 sets written");
    expect(
      diagnosticLines({ ...input, itemSets: { step: "idle" } }).join("\n"),
    ).toContain("item sets: not in champion select");
  });

  it("names the site as the grade source once its tiers arrive", () => {
    const ready = input.rates as Extract<RatesState, { status: "ready" }>;
    const text = diagnosticLines({
      ...input,
      rates: { ...ready, rates: { ...ready.rates, patch: "26.21", tiers: { deft: 2, goliath: 4, bonk: 1 } } },
    }).join("\n");
    expect(text).toContain("grades: from wasfun.lol, aramkit 26.21 (2026-10-17), 3 augments");
  });

  it("shows what each card slot read, including an empty slot", () => {
    const text = diagnosticLines(input).join("\n");
    expect(text).toContain('1: "Sonic Boom"  2: (nothing)  3: "Goliath"');
    expect(text).toContain("matched    sonic-boom, goliath");
  });

  it("copes with no data at all", () => {
    const lines = diagnosticLines({
      ...input,
      detection: null,
      windowState: null,
      live: null,
      championSlug: null,
      pickOpen: false,
      pick: null,
      latency: null,
      paintMs: null,
      rates: { status: "failed", error: "Rates request failed: HTTP 503" },
      grades: null,
      scanning: false,
      lastFrame: null,
      displayMode: null,
      ocrReady: null,
      dataError: "boom",
    });
    const text = lines.join("\n");
    expect(text).toContain("no live data");
    expect(text).toContain("pick screen: not up, scanning no");
    expect(text).toContain("grades: none bundled");
    expect(text).toContain("badge delay: no pick yet");
    expect(text).not.toContain("pick timeline");
    expect(text).toContain("rates: not available (Rates request failed: HTTP 503), tiers only");
    expect(text).toContain("card reading: checking");
    expect(text).toContain("(no pass yet)");
    expect(text).toContain("data error: boom");
  });
});
