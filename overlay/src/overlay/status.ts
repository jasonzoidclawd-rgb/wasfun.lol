// Plain-language status for the tray menu and the diagnostics panel. Pure.

import type { ItemSetSwitch } from "./useItemSetSwitch";
import { describeItemSetImport, type ItemSetImportState } from "../model/itemSet";
import type { ChampionTiers } from "../model/presentation";
import { poolIsCurrent } from "../model/reroll";
import { OWN_WORK_BUDGET_MS, ownWorkMs, type PickLatency } from "./offer";
import { describeDataVersion, type DataSource, type DataVersion } from "./dataSource";
import type { PickOnScreen } from "./pickCount";
import type { RatesState } from "./useChampionRates";
import { describeIcons, type IconStatus } from "./clientIcons";
import {
  isMayhemInProgress,
  isPlaying,
  type DetectedAugment,
  type DisplayMode,
  type CardReading,
  type GameDetection,
  type GameWindowState,
  type LivePlayerData,
  type ScanStages,
} from "./types";

export type UpdateState = "idle" | "installing";

/** Desktop platform the overlay runs on; some blockers only exist on one. */
export type Platform = "windows" | "macos" | "other";

/** The platform from the webview's user agent (WebView2 or WKWebView). */
export function platformOf(userAgent: string): Platform {
  if (/Windows/i.test(userAgent)) return "windows";
  if (/Macintosh|Mac OS X/i.test(userAgent)) return "macos";
  return "other";
}

export interface StatusInput {
  platform: Platform;
  /** macOS Screen Recording; null where there is no such permission. */
  captureAllowed: boolean | null;
  detection: GameDetection | null;
  windowState: GameWindowState | null;
  /** League is the window in front right now. */
  inFront: boolean;
  displayMode: DisplayMode | null;
  /** null while the check is still running. */
  ocrReady: boolean | null;
  /** The card reader against the client's language; null until it answers. */
  cardReading?: CardReading | null;
  dataError: string | null;
  /** The catalog in use and where it came from; null/absent until it has loaded. */
  dataVersion?: { version: DataVersion; source: DataSource } | null;
  update: UpdateState;
  updateWaiting?: boolean;
  /** Where the builds for the game's shop stand in champion select. */
  itemSets?: ItemSetImportState;
  /** Where the champion select panel stands (champ_select_window.rs); null outside champion select. */
  panel?: PanelState | null;
}

/** The champion select panel's window and its last read of the client. */
export interface PanelState {
  window: "idle" | "shown" | "clientBehind" | "clientNotFound" | "hiddenByPlayer";
  view: "notRead" | "read" | "readFailed";
}

/** Why the panel is or is not on screen, after the builds' line. */
function panelNote(panel: PanelState | null | undefined): string {
  if (!panel) return "";
  if (panel.view === "readFailed") return " · panel: champion select unreadable";
  switch (panel.window) {
    case "shown":
      return " · panel shown";
    case "clientBehind":
      return " · panel hidden: another window is over League";
    case "clientNotFound":
      return " · panel hidden: League's window not found";
    case "hiddenByPlayer":
      return " · panel hidden (hide key)";
    default:
      return "";
  }
}

const builds = (count: number) => `${count} ${count === 1 ? "build" : "builds"}`;

/** The champion-select line: what became of the builds for the game's shop. */
function champSelectLine(state: ItemSetImportState): string {
  const prefix = "Champion select · ";
  switch (state.step) {
    case "waiting":
      return state.for === "champion"
        ? `${prefix}pick your champion`
        : `${prefix}waiting for your champion's builds`;
    case "idle":
      return `${prefix}waiting for your champion's builds`;
    case "working":
      return `${prefix}adding builds to the shop`;
    case "answered":
      switch (state.outcome) {
        case "written":
        case "unverified":
          return `${prefix}${builds(state.sets)} added to the shop's Recommended tab`;
        case "unchanged":
          return `${prefix}${builds(state.sets)} ${state.sets === 1 ? "is" : "are"} in the shop's Recommended tab`;
        case "disabled":
          return `${prefix}builds for the shop are off in the tray`;
        case "restoreFailed":
          return `${prefix}the client dropped one of your item sets and refused to take your list back`;
        default:
          return `${prefix}builds not added yet (${state.outcome})`;
      }
  }
}

const DATA_SOURCE_NAMES: Record<DataSource, string> = {
  bundled: "installed with the app",
  cached: "saved copy",
  fresh: "just downloaded",
};

/** "26.22 (2026-11-04), saved copy": the patch and day of the data in use, and where it came from. */
function dataInUse(input: Pick<StatusInput, "dataVersion" | "updateWaiting">): string | null {
  const { dataVersion } = input;
  return dataVersion
    ? `${describeDataVersion(dataVersion.version)}, ${DATA_SOURCE_NAMES[dataVersion.source]}${input.updateWaiting ? " · update waiting" : ""}`
    : null;
}

/** One line for the tray menu: what the overlay is doing, or what blocks it. */
export function statusLine(input: StatusInput): string {
  const line = statusLineWithoutData(input);
  const data = dataInUse(input);
  return data ? `${line} · data ${data}` : line;
}

function statusLineWithoutData(input: StatusInput): string {
  if (input.update === "installing") return "Installing an update…";
  if (input.dataError) return "Overlay data failed to load";
  if (input.captureAllowed === false) {
    return "Allow Screen Recording for wasfun.lol in System Settings, then reopen it";
  }
  if (input.ocrReady === false) {
    return input.platform === "macos"
      ? "Card reading unavailable: needs macOS 10.15 or later"
      : "Card reading unavailable: install a Windows OCR language pack";
  }

  const { detection } = input;
  if (!detection?.client_found) return "League is not running";
  if (input.cardReading?.state === "missing-language") {
    return `Card reading needs the ${languageName(ocrPackLanguage(input.cardReading.game_language))} OCR language pack`;
  }
  if (input.cardReading?.client_locale && !input.cardReading.game_language) {
    return `League's language (${input.cardReading.client_locale}) has no card names yet: switch League to English or another of our 13 languages`;
  }

  if (isMayhemInProgress(detection)) {
    // On macOS the overlay sits above League's Fullscreen level.
    if (input.displayMode === "fullscreen" && input.platform !== "macos") {
      return "Mayhem game · League is in Fullscreen, switch to Borderless to see grades";
    }
    return input.inFront
      ? "Mayhem game · reading the augment screen"
      : "Mayhem game · shows when League is in front";
  }
  if (isPlaying(detection)) return "In a game that is not ARAM: Mayhem · idle";

  if (detection.is_mayhem && detection.phase === "champSelect" && input.itemSets) {
    return champSelectLine(input.itemSets) + panelNote(input.panel);
  }
  return detection.is_mayhem
    ? "Mayhem queue · waiting for the game to load"
    : "League is open · waiting for an ARAM: Mayhem game";
}

const LANGUAGE_NAMES: Record<string, string> = {
  "zh-TW": "Traditional Chinese",
  "zh-CN": "Simplified Chinese",
  ja: "Japanese",
  ko: "Korean",
  en: "English",
  es: "Spanish",
  "pt-BR": "Portuguese (Brazil)",
  de: "German",
  fr: "French",
  ru: "Russian",
  vi: "Vietnamese",
  tr: "Turkish",
  pl: "Polish",
};

/**
 * The text-recognition pack to install for a game language. Windows has none
 * for Vietnamese; the English one reads its Latin letters.
 */
export const ocrPackLanguage = (code: string | null): string | null => (code === "vi" ? "en" : code);

/** The language to install, as Windows' language list names it. */
export const languageName = (code: string | null) =>
  (code && LANGUAGE_NAMES[code]) || "game-language";

/** The card reader's state and, when known, the languages behind it. */
function cardReadingLine(input: StatusInput): string {
  const reading = input.cardReading;
  if (reading?.state === "missing-language") {
    const installed = reading.installed.join(", ") || "none";
    return `missing the ${reading.game_language} pack (installed: ${installed})`;
  }
  const state = input.ocrReady === null ? "checking" : input.ocrReady ? "ready" : "unavailable";
  if (!reading || reading.installed.length === 0) return state;
  const language =
    reading.game_language ??
    (reading.client_locale ? `${reading.client_locale}, not supported` : "unknown");
  return `${state} (game language ${language}, installed: ${reading.installed.join(", ")})`;
}

/** The queue's own type and mode, so a queue id nobody has listed yet can be told apart. */
function queueRecord(detection: GameDetection | null): string {
  const fields = [detection?.queue_type, detection?.queue_mode].filter(Boolean);
  return fields.length ? ` (${fields.join(", ")})` : "";
}

function pickNote(pick: PickOnScreen): string {
  if (pick.stats === null) return " (extra, all-picks WR)";
  return pick.stats === pick.screen ? "" : ` (WR for pick ${pick.stats})`;
}

export interface DiagnosticsInput extends StatusInput {
  /** Overlay window size in CSS pixels and the display's pixel ratio. */
  viewport: { width: number; height: number; pixelRatio: number };
  live: LivePlayerData | null;
  championSlug: string | null;
  pickOpen: boolean;
  /** Which augment screen of the game this is and the pick its win rates are for; null between games. */
  pick: PickOnScreen | null;
  /** The bundled tiers, which the grades come from until the site's arrive. */
  grades: ChampionTiers | null;
  /** The champion's win and pick rates, fetched from wasfun.lol. */
  rates: RatesState;
  /** Whether the champion's builds have been put into the game's shop tab. */
  itemSets: ItemSetImportState;
  /** In game: the last switch of the shop's sets to a taken augment's build (useItemSetSwitch). */
  itemSetSwitch?: ItemSetSwitch | null;
  /** In game: the augments read as taken, in pick order (useTakenAugments). */
  takenAugments?: readonly string[];
  /** How fast the badges followed the button on the last pick. */
  latency: PickLatency | null;
  /** From the badges being decided to the frame that showed them; null until drawn. */
  paintMs: number | null;
  /** What the last OCR pass read, per card slot, and what it matched, and its timing. */
  lastFrame: {
    read: DetectedAugment[];
    matched: string[];
    stages: ScanStages;
    lookMs: number;
  } | null;
  scanning: boolean;
  /** Cards the augment screen offered at the last offer (3, or 4). */
  cardCount?: number;
  /** The champion is the one locked in champion select: none of the game's names matched. */
  championFromPick?: boolean;
  /** In game: what became of the build card's item icons (clientIcons.ts iconStatus). */
  itemIcons?: IconStatus | null;
}

/** The ids the game reports the player's items under, so a card that ticks too few can be checked against them. */
const itemIds = (live: LivePlayerData) => (live.items.length ? ` (${live.items.map((item) => item.id).join(", ")})` : "");

const yesNo = (value: boolean) => (value ? "yes" : "no");

/** Milliseconds for reading off a screenshot: whole numbers, one decimal under 10. */
const ms = (value: number) => (value >= 10 ? Math.round(value) : Math.round(value * 10) / 10);

/** Where a look's time went, stage by stage; the stages are what the backend timed. */
function stageSplit(stages: ScanStages): string {
  return [
    `window ${ms(stages.window_ms)}`,
    `screen list ${ms(stages.monitors_ms)}`,
    `button ${ms(stages.button_ms)}`,
    `names ${ms(stages.names_ms)}`,
    `enlarge ${ms(stages.upscale_ms)}`,
    `recognize ${ms(stages.read_ms)}`,
  ].join(" + ");
}

function latencyLines(latency: PickLatency | null, paintMs: number | null): string[] {
  if (!latency) return [];
  const own = ownWorkMs(latency, paintMs);
  const verdict = own <= OWN_WORK_BUDGET_MS ? "met" : "over";
  return [
    `pick timeline: first card text read at ${latency.firstTextMs} ms, badges decided at ${latency.badgesMs} ms, ${latency.looks} ${
      latency.looks === 1 ? "look" : "looks"
    } (clock starts at the last look without the button; until the first text it is mostly the game revealing the cards)`,
    `our work: ${own} ms from the first card text read to the badges ${
      paintMs === null ? "decided (not drawn yet)" : "drawn"
    }, budget ${OWN_WORK_BUDGET_MS} ms: ${verdict}`,
    `deciding look: ${latency.lookMs} ms = ${stageSplit(latency.stages)} (backend ${ms(
      latency.stages.total_ms,
    )}, ${latency.stages.cards_remembered} of 3 cards remembered) + page and backend ${ms(
      latency.ipcMs,
    )} + matching ${ms(latency.matchMs)}`,
    `drawing: ${paintMs === null ? "not measured yet" : `${paintMs} ms from decided to the frame that shows the badges`}`,
  ];
}

function gradeSource(
  tiers: ChampionTiers | null,
  championSlug: string | null,
  rates: RatesState,
): string {
  if (rates.status === "ready" && rates.rates.tiers) {
    const { provider, patch, dataDate } = rates.rates;
    const count = Object.keys(rates.rates.tiers).length;
    return `from wasfun.lol, ${provider ?? "?"} ${patch ?? "?"} (${dataDate ?? "?"}), ${count} augments`;
  }
  if (!tiers?.provider) return "none bundled";
  const source = `${tiers.provider} ${tiers.patch ?? "?"} (${tiers.dataDate ?? "?"})`;
  if (!championSlug) return source;
  const count = Object.keys(tiers.champions[championSlug] ?? {}).length;
  return `${source}, ${count} augments for ${championSlug}`;
}

function rateSource(state: RatesState): string {
  switch (state.status) {
    case "idle":
      return "waiting for the champion";
    case "loading":
      return "fetching";
    case "failed":
      return `not available (${state.error}), tiers only`;
    case "ready": {
      const { provider, patch, dataDate, augments, live, gamePatch, builds, changeSince } = state.rates;
      const reroll = poolIsCurrent(state.rates)
        ? "reroll on"
        : `reroll off (game ${gamePatch ?? "?"})`;
      const buildFamilies = builds ? `${builds.families.length} build families` : "no builds";
      const moved = Object.values(augments).filter((rate) => rate.wrChange !== null).length;
      const changes = changeSince ? `${moved} moves since ${changeSince}` : "no moves";
      return `${provider ?? "?"} ${patch ?? "?"} (${dataDate ?? "?"}), ${
        Object.keys(augments).length
      } augments, ${live.length} live names, ${changes}, ${reroll}, ${buildFamilies}`;
    }
  }
}

/** The facts needed to tell, from one screenshot, why the overlay is not working. */
export function diagnosticLines(input: DiagnosticsInput): string[] {
  const { viewport, detection, windowState, live, lastFrame } = input;
  const physical = `${Math.round(viewport.width * viewport.pixelRatio)}x${Math.round(
    viewport.height * viewport.pixelRatio,
  )}`;

  const lines = [
    `overlay window ${physical} px (${viewport.width}x${viewport.height} css, ratio ${viewport.pixelRatio})`,
    `game window: ${windowState?.found ? "found" : "not found"}, in front ${yesNo(input.inFront)}`,
    `screen mode: ${input.displayMode ?? "unknown"}`,
    ...(input.captureAllowed === null
      ? []
      : [`screen recording: ${input.captureAllowed ? "allowed" : "not allowed"}`]),
    `client: ${detection?.client_found ? "found" : "not found"}, phase ${
      detection?.phase ?? "unknown"
    }, queue ${detection?.queue_id ?? "none"}${queueRecord(detection)}`,
    `card reading: ${cardReadingLine(input)}`,
    `player: ${
      live ? `${live.champion} level ${live.level}, ${live.items.length} items${itemIds(live)}, ${live.gold} gold` : "no live data"
    }${
      input.championSlug ? ` (${input.championSlug})` : ""
    }`,
    ...(live && (!input.championSlug || input.championFromPick)
      ? [
          `champion not recognised: the game sent ${JSON.stringify(live.raw_champion ?? live.champion)}${
            live.champion_names?.length ? ` (tried ${live.champion_names.map((name) => JSON.stringify(name)).join(", ")})` : ""
          }; ${
            input.championFromPick
              ? `using the champion locked in champion select (${input.championSlug})`
              : "no badges until a catalog champion matches"
          }`,
        ]
      : []),
    `pick screen: ${input.pickOpen ? "up" : "not up"}${input.cardCount === 4 ? ", four-card offer" : ""}, scanning ${yesNo(input.scanning)}${
      input.pick === null
        ? ""
        : `, augment pick ${input.pick.screen}${pickNote(input.pick)}`
    }`,
    ...(dataInUse(input) ? [`overlay data: ${dataInUse(input)}`] : []),
    `grades: ${gradeSource(input.grades, input.championSlug, input.rates)}`,
    `rates: ${rateSource(input.rates)}`,
    `item sets: ${describeItemSetImport(input.itemSets)}`,
    ...(input.itemIcons ? [`item icons: ${describeIcons(input.itemIcons)}`] : []),
    ...(input.takenAugments?.length ? [`augments taken: ${input.takenAugments.join(", ")}`] : []),
    ...(input.itemSetSwitch
      ? [`shop switch: ${input.itemSetSwitch.first} (${input.itemSetSwitch.outcome ?? "writing"})`]
      : []),
    `badge delay: ${
      input.latency
        ? `${input.latency.badgesMs} ms at most after the button (capture ${input.latency.captureMs} ms, reading ${input.latency.ocrMs} ms${
            input.latency.engineMs > 0 ? `, of it ${input.latency.engineMs} ms building the reader` : ""
          })`
        : "no pick yet"
    }`,
    ...latencyLines(input.latency, input.paintMs),
  ];

  if (lastFrame) {
    const cards = Math.max(3, input.cardCount ?? 3, ...lastFrame.read.map((entry) => entry.region_index + 1));
    const slots = Array.from({ length: cards }, (_, slot) => slot).map((slot) => {
      const read = lastFrame.read.find((entry) => entry.region_index === slot)?.text;
      return `${slot + 1}: ${read ? `"${read}"` : "(nothing)"}`;
    });
    lines.push(`last read  ${slots.join("  ")}`);
    lines.push(
      `last look  ${lastFrame.lookMs} ms (${stageSplit(lastFrame.stages)}; backend ${ms(
        lastFrame.stages.total_ms,
      )})`,
    );
    lines.push(`matched    ${lastFrame.matched.length ? lastFrame.matched.join(", ") : "(none)"}`);
  } else {
    lines.push("last read  (no pass yet)");
  }
  if (input.dataError) lines.push(`data error: ${input.dataError}`);
  return lines;
}
