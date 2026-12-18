import { useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { augmentItemNames } from "../model/augmentItems";
import { comboFor } from "../model/combos";
import { cardDirection, heldDirection, type CardDirection } from "../model/direction";
import { allNames, displayName } from "../model/names";
import { keyAugments } from "../model/keyAugments";
import { badgeLocale, cardTier, tierLetter } from "../model/presentation";
import { poolIsCurrent, rerollBeatsBest, withheldRates } from "../model/reroll";
import { gameOffer, screenRarity, weightedReroll } from "../model/offerOdds";
import { comboOdds, pickCombos } from "../model/comboOdds";
import { badgeVerdict, mechanicBadge, offerPanelLines, pickBadgeOdds } from "./offerPanel";
import { mechanicCombo } from "../model/mechanicTags";
import { rerollVerdict } from "../model/rerollEv";
import { useOfferMemory } from "./useOfferMemory";
import { useOwnerPreview } from "./useOwnerPreview";
import { compareSwap } from "../model/swap";
import { problemKey, problemsOf, setupChecks } from "../setup/checks";
import { Badge, type BadgeCombo, type BadgeDirection, type BadgeSwap } from "./Badge";
import { BuildCardView } from "./BuildCard";
import { buildCard, buildCardShown, cardItemIds } from "../model/buildCard";
import { useBuildCardMode } from "./useBuildCardMode";
import { useBuildCardVisible } from "./useBuildCardVisible";
import { itemIconCache, useItemIcons } from "./useItemIcons";
import { iconStatus } from "./clientIcons";
import { collectorCatalog, collectorGrades, collectorOffer, offerConfidence, tierTableName } from "./contribution";
import {
  knownAugmentNames,
  itemSetTarget,
  makeChampionIdResolver,
  makeChampionSlugResolver,
  championInGame,
  makeChampionResolver,
  resolveLiveChampion,
  withGradedAugments,
  withLiveAugments,
} from "./engine";
import {
  useClock,
  useCommandOnce,
  useOverlayData,
  usePaintTime,
  usePolledCommand,
  useTauriEvent,
  useToggleOnEvent,
  useViewport,
} from "./hooks";
import { LockOnFrame } from "./LockOnFrame";
import { RatesNote } from "./RatesNote";
import { badgeRow } from "./placement";
import { BadgeRow } from "./BadgeRow";
import { useSelfUpdate } from "./selfUpdate";
import { freshSwap, useCardSwaps } from "./swaps";
import { diagnosticLines, platformOf, statusLine, type PanelState, type UpdateState } from "./status";
import {
  GAME_DETECTION_EVENT,
  GAME_WINDOW_EVENT,
  ITEM_SETS_ENABLED_EVENT,
  TOGGLE_DIAGNOSTICS_EVENT,
  isMayhemInProgress,
  isPlaying,
  type CardReading,
  type DisplayMode,
  type GameDetection,
  type GameWindowState,
  type LivePlayerData,
} from "./types";
import { useAugmentScan } from "./useAugmentScan";
import { useChampionEngine } from "./useChampionEngine";
import { useChampionRates } from "./useChampionRates";
import { useEarlierCards } from "./useEarlierCards";
import { useItemSetImport } from "./useItemSetImport";
import { useItemSetSwitch } from "./useItemSetSwitch";
import { useTakenAugments } from "./useTakenAugments";
import { hasAugmentSet, hasAugmentSynergy, nameLocale, shopChampionAfter } from "../model/itemSet";
import { usePickNumber } from "./usePickNumber";
import { UiLocaleScope, uiLocaleOf, useLanguageSettled } from "./uiLocale";
import { pickLanguage } from "../setup/strings";
import { TRAY_WORDS } from "./trayWords";
import "./overlay.css";

/**
 * The whole in-game overlay: a transparent, click-through layer that sits on
 * the game window, reads the three cards while the game's pick button is up and
 * puts ARAMKit's tier for the champion above each, with its win rate at the
 * pick on screen. While everyone is at the shop (the first minute, and while
 * the player is dead) it shows the champion's build with the items held and
 * the next to buy (BuildCard). In champion select it also adds the champion's builds to the
 * game's shop (useItemSetImport). When the player shares games, it hands each
 * augment screen to the collector. Everything else (status, updates, exit) is
 * in the tray.
 */
export default function Overlay() {
  const { data, loaded, updateWaiting, error: dataError } = useOverlayData();
  const detection = useTauriEvent<GameDetection>(GAME_DETECTION_EVENT, "get_game_detection");
  // Windows and macOS push this from the window-following loop; elsewhere it stays null.
  const windowState = useTauriEvent<GameWindowState>(GAME_WINDOW_EVENT, "get_game_window_state");
  const showDiagnostics = useToggleOnEvent(TOGGLE_DIAGNOSTICS_EVENT);
  const viewport = useViewport();

  const polledForeground = usePolledCommand<boolean>(
    "is_league_foreground",
    1000,
    windowState === null,
  );
  const inFront = windowState ? windowState.found && windowState.foreground : polledForeground === true;
  const displayMode = usePolledCommand<DisplayMode>(
    "get_display_mode",
    15_000,
    detection?.client_found === true,
  );
  const ocrChecked = useCommandOnce<boolean>("check_ocr");
  // The player can change the client's language, or install a pack, any time.
  const cardReading = usePolledCommand<CardReading>("get_card_reading", 10_000);
  // Every word and number the overlay writes follows the client's language once it is known, else the
  // system's when it is one of the 13, else English (uiLocale.tsx, setup/strings pickLanguage).
  const uiLocale = uiLocaleOf(cardReading?.game_language, navigator.language);
  const uiLanguage = pickLanguage(cardReading?.game_language ?? null, navigator.language);
  // Item set titles stay in the client, so they wait for its language (or 15 s without an answer).
  const languageSettled = useLanguageSettled(cardReading !== null);
  useEffect(() => {
    invoke("set_tray_labels", { labels: TRAY_WORDS[uiLanguage].menu }).catch(() => {});
  }, [uiLanguage]);
  const platform = useMemo(() => platformOf(navigator.userAgent), []);
  // macOS only: Screen Recording, without which no card can be read.
  const captureAllowed = usePolledCommand<boolean>("get_capture_access", 5000, platform === "macos");

  const [itemSetsEnabled, setItemSetsEnabled] = useState(true);
  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;
    let heard = false;
    invoke<{ import_item_sets?: unknown }>("get_settings")
      .then((settings) => {
        if (!disposed && !heard && typeof settings.import_item_sets === "boolean") {
          setItemSetsEnabled(settings.import_item_sets);
        }
      })
      .catch(() => {});
    void listen<boolean>(ITEM_SETS_ENABLED_EVENT, (event) => {
      heard = true;
      if (typeof event.payload === "boolean") setItemSetsEnabled(event.payload);
    })
      .then((stop) => {
        if (disposed) stop();
        else unlisten = stop;
      })
      .catch(() => {});
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  const mayhemLive = isMayhemInProgress(detection);
  const live = usePolledCommand<LivePlayerData>("get_live_player_data", 2000, mayhemLive);

  const resolveChampion = useMemo(() => (data ? makeChampionResolver(data) : null), [data]);
  // In champion select the game is not running yet, so the champion comes from
  // the client. Remembering it across GameStart keeps last-second swaps importing
  // during loading and gives live game fallback if Live Client names don't resolve.
  const inChampSelect = detection?.is_mayhem === true && detection.phase === "champSelect";
  const inGameStart = detection?.is_mayhem === true && detection.phase === "gameStart";
  const inActiveMatch = inChampSelect || inGameStart || mayhemLive;
  const pickedChampionId = usePolledCommand<number>("get_champ_select_champion", 2000, inChampSelect);
  const resolveChampionId = useMemo(() => (data ? makeChampionIdResolver(data) : null), [data]);
  const pickedSlug =
    pickedChampionId !== null && resolveChampionId ? resolveChampionId(pickedChampionId) : null;
  const [lastPicked, setLastPicked] = useState<{ id: number; slug: string | null } | null>(null);
  if (inChampSelect && pickedChampionId !== null) {
    if (!lastPicked || lastPicked.id !== pickedChampionId || lastPicked.slug !== pickedSlug) {
      setLastPicked({ id: pickedChampionId, slug: pickedSlug });
    }
  } else if (!inActiveMatch && lastPicked !== null) {
    setLastPicked(null);
  }
  const targetPicked = inChampSelect
    ? { id: pickedChampionId, slug: pickedSlug }
    : (lastPicked ?? { id: null, slug: null });

  // In game the champion is what the game's live data names; when none of the
  // names it gives is a champion we know, the one the client had the player
  // lock in is the same player's champion, so the badges still come.
  const liveSlug = resolveChampion ? resolveLiveChampion(live, resolveChampion) : null;
  const championSlug = championInGame(liveSlug, lastPicked?.slug ?? pickedSlug, mayhemLive && live !== null);
  const engine = useChampionEngine(data, championSlug);

  const panel = usePolledCommand<PanelState>("get_champ_select_panel_state", 2000, inChampSelect);
  const ratesState = useChampionRates(championSlug ?? pickedSlug ?? lastPicked?.slug ?? null);
  // What wasfun.lol sent for this champion: rates, tiers and the live augment
  // names, which also cover augments newer than this build, plus the augments
  // ARAMKit grades that the catalog wrongly lists as removed.
  const fetched = useMemo(() => {
    if (ratesState.status !== "ready") return null;
    const rates = data ? withGradedAugments(ratesState.rates, data.augments) : ratesState.rates;
    return withheldRates(rates, data?.withheld?.augmentStats === true);
  }, [ratesState, data]);
  // An augment's name in the player's language, for the title of its set.
  const augmentSetName = useMemo(() => {
    const locale = badgeLocale(uiLocale);
    const rows = new Map((data?.augments ?? []).map((augment) => [augment.slug, augment]));
    return (slug: string) => {
      const row = rows.get(slug);
      const name = row ? displayName(row, locale) : (fetched?.live.find((a) => a.slug === slug)?.names[0] ?? "");
      return { slug, name, tags: row?.kit_tags };
    };
  }, [fetched, data, uiLocale]);
  // The champion's key augments with a build of their own (including play-route
  // assignments when routes are active) go into the shop too.
  const augmentSets = useMemo(() => {
    const builds = fetched?.builds ?? null;
    if (!builds) return [];
    const liveAugs = new Set(fetched!.live.map((augment) => augment.slug));
    const candidates = [
      ...keyAugments(fetched!.augments, builds, liveAugs).map((augment) => augment.slug),
      ...(builds.routes ? Object.keys(builds.routes.augments).filter((slug) => liveAugs.size === 0 || liveAugs.has(slug)) : []),
    ];
    return [...new Set(candidates)]
      .filter((slug) => hasAugmentSet(builds, slug))
      .map(augmentSetName);
  }, [fetched, augmentSetName]);
  const idOfSlug = useMemo(() => (data ? makeChampionSlugResolver(data) : null), [data]);
  const activeGameSlug = championSlug ?? lastPicked?.slug ?? null;
  const shopTarget = itemSetTarget(
    inChampSelect,
    targetPicked,
    mayhemLive && (live !== null || activeGameSlug !== null),
    activeGameSlug,
    idOfSlug,
    inGameStart,
  );
  const nameLookup = useMemo(() => {
    if (!engine) return null;
    return fetched ? withLiveAugments(engine.nameLookup, fetched.live) : engine.nameLookup;
  }, [engine, fetched]);
  const gameLanguage = cardReading?.game_language ?? null;
  const knownNames = useMemo(() => {
    if (!data) return [];
    // The site's names this build lacks (new augments, renames, languages the
    // build was made without); the ones it has are already in the list.
    const bundled = new Set(data.augments.flatMap(allNames));
    const liveNames = (fetched?.live ?? [])
      .flatMap((augment) => augment.names)
      .filter((name) => !bundled.has(name));
    return [...new Set([...knownAugmentNames(data, gameLanguage), ...liveNames])];
  }, [data, fetched, gameLanguage]);

  const scanning =
    ocrChecked !== false && captureAllowed !== false && mayhemLive && inFront && engine !== null;
  const scan = useAugmentScan({
    enabled: scanning,
    nameLookup,
    knownNames,
    captureFrames: showDiagnostics,
  });
  const paintMs = usePaintTime(scan.latency?.decidedAt ?? 0);
  const swaps = useCardSwaps(scan.cards, scan.cardsAt);
  // A reroll is news for a few seconds; the clock only runs while one is on screen.
  const swapped = [...swaps.values()].some((badge) => badge.from !== null);
  const now = useClock(swapped);
  const pick = usePickNumber(
    mayhemLive ? championSlug : null,
    scan.pickOpen,
    scan.cards.length > 0,
    live,
  );
  // In game: the augments the player took (the card under the pointer when a
  // screen closed), and the shop's sets rewritten with the latest one's build
  // first (owner, 2026-11-14: build the switch now, change it if the shop
  // does not show it).
  const takenSlugs = useTakenAugments(mayhemLive ? championSlug : null, scan.pickOpen, scan.cards, scan.cardCount);
  const taken = useMemo(() => takenSlugs.map(augmentSetName), [takenSlugs, augmentSetName]);
  const hasTakenShopUpdate = useMemo(() => {
    const builds = fetched?.builds ?? null;
    if (!builds || taken.length === 0) return false;
    return taken.some((augment) => hasAugmentSet(builds, augment.slug)) || hasAugmentSynergy(builds, taken);
  }, [fetched, taken]);
  const itemSets = useItemSetImport(
    shopTarget.active,
    shopTarget.championId,
    languageSettled ? (fetched?.builds ?? null) : null,
    augmentSets,
    uiLocale,
    itemSetsEnabled,
    mayhemLive && hasTakenShopUpdate,
  );
  // The champion whose whole build the shop has (its item sets went in). In
  // game the shop's item set is then the build, and the overlay draws no card
  // over the game for that champion (owner decision 2026-11-07).
  const [shopSlug, setShopSlug] = useState<string | null>(null);
  const nextShopSlug =
    inActiveMatch && itemSetsEnabled
      ? shopChampionAfter(itemSets, shopTarget.slug, shopSlug)
      : null;
  if (nextShopSlug !== shopSlug) setShopSlug(nextShopSlug);
  const buildInShop = shopSlug !== null && shopSlug === championSlug;
  const championIdInGame = useMemo(() => {
    const id = activeGameSlug ? data?.champions.find((champion) => champion.slug === activeGameSlug)?.id : undefined;
    return id ? Number(id) : (lastPicked?.id ?? null);
  }, [data, activeGameSlug, lastPicked]);
  const itemSetSwitch = useItemSetSwitch(
    mayhemLive && (buildInShop || championIdInGame !== null),
    championIdInGame,
    languageSettled ? (fetched?.builds ?? null) : null,
    augmentSets,
    taken,
    uiLocale,
    itemSetsEnabled,
  );
  const ocrReady = ocrChecked === null ? null : ocrChecked && !scan.ocrBlocked;
  // Owner test (settings.rs owner_preview): every card read this game, for
  // the offer odds. Recorded for everyone (it is only memory), shown to the owner alone.
  const ownerPreview = useOwnerPreview();
  const cardRarityLookup = useMemo(() => {
    const map = new Map<string, "silver" | "gold" | "prismatic">();
    for (const aug of data?.augments ?? []) map.set(aug.slug, aug.rarity);
    for (const aug of fetched?.live ?? []) map.set(aug.slug, aug.rarity);
    for (const [slug, card] of Object.entries(fetched?.offer?.cards ?? {})) map.set(slug, card.rarity);
    return (slug: string) => map.get(slug) ?? null;
  }, [data, fetched]);
  const alignedOfferSlots = scan.pickOpen && pick ? collectorOffer(scan.cards, scan.unknownRegion) : null;
  const offerMemory = useOfferMemory({
    game: mayhemLive ? championSlug : null,
    gameTime: live?.game_time ?? null,
    screen: scan.pickOpen ? (pick?.screen ?? null) : null,
    round: pick?.stats ?? null,
    slugs: scan.pickOpen ? scan.cards.map((card) => card.augment.slug) : [],
    slots: alignedOfferSlots ?? undefined,
    rarityOf: cardRarityLookup,
  });
  // The cards of this game's earlier augment screens: what a card can pair with.
  const earlier = useEarlierCards(
    mayhemLive ? championSlug : null,
    pick?.screen ?? null,
    scan.pickOpen,
    scan.cards,
  );

  // Game sharing (collector.rs): the lists that turn the client's numbers into
  // slugs; the augment screens are sent further down, with their grades.
  useEffect(() => {
    if (data) invoke("set_collector_catalog", { ...collectorCatalog(data) }).catch(() => {});
  }, [data]);

  const updateProgress = useSelfUpdate(isPlaying(detection) || windowState?.found === true, uiLanguage);
  const update: UpdateState =
    updateProgress.step === "downloading" || updateProgress.step === "installing" ? "installing" : "idle";

  const status = {
    platform,
    captureAllowed,
    detection,
    windowState,
    inFront,
    displayMode,
    ocrReady,
    cardReading,
    dataError,
    updateWaiting,
    dataVersion: loaded ? { version: loaded.version, source: loaded.source } : null,
    update,
    itemSets,
    panel: inChampSelect ? panel : null,
  };
  // Open the setup guide once per set of problems, never during a game.
  const problems = problemKey(
    problemsOf(setupChecks({ platform, displayMode, cardReading, captureAllowed })),
  );
  const guided = useRef(new Set<string>());
  const inGame = windowState?.found === true || isPlaying(detection);
  useEffect(() => {
    if (!problems || inGame || guided.current.has(problems)) return;
    guided.current.add(problems);
    invoke("open_setup_guide").catch(() => {});
  }, [problems, inGame]);
  const trayText = statusLine(status, uiLanguage);
  useEffect(() => {
    invoke("set_tray_status", { text: trayText }).catch(() => {});
  }, [trayText]);

  // The build card: the champion's build (pivoted to taken augments and with
  // Augment synergy when relevant) with inventory and gold laid over it.
  const card = useMemo(
    () => buildCard(fetched?.builds ?? null, uiLocale, live?.items ?? null, live?.gold ?? null, { taken }),
    [fetched, live, uiLocale, taken],
  );
  const cardVisible = useBuildCardVisible(mayhemLive ? live : null);
  // The player's tray choice: at the shop (default), kept on screen, or hidden.
  const cardMode = useBuildCardMode();
  const cardShown = buildCardShown(cardMode, cardVisible, buildInShop);
  // The play direction each offered card leads to (the build its games made,
  // the one the shop switches to once it is taken), against the taken
  // augments', with its core and the live augments leading the same way.
  const held = useMemo(() => heldDirection(fetched?.builds ?? null, takenSlugs), [fetched, takenSlugs]);
  const directions = useMemo(() => {
    const out = new Map<string, CardDirection>();
    const builds = fetched?.builds ?? null;
    if (!builds) return out;
    const pickRates = Object.fromEntries(Object.entries(fetched?.augments ?? {}).map(([slug, rate]) => [slug, rate.pr]));
    const live = new Set((fetched?.live ?? []).map((augment) => augment.slug));
    const exclude = new Set([
      ...takenSlugs,
      ...scan.cards.map((offered) => offered.augment.slug),
      ...(live.size ? Object.keys(builds.routes?.augments ?? builds.augments).filter((slug) => !live.has(slug)) : []),
    ]);
    for (const offered of scan.cards) {
      const found = cardDirection(builds, offered.augment.slug, held, uiLocale, pickRates, exclude);
      if (found) out.set(offered.augment.slug, found);
    }
    return out;
  }, [fetched, takenSlugs, scan.cards, held, uiLocale]);
  const directionItemIds = useMemo(() => [...directions.values()].flatMap((found) => found.core), [directions]);
  const itemIcons = useItemIcons(card ? [...cardItemIds(card), ...directionItemIds] : directionItemIds);

  const row = useMemo(() => badgeRow(viewport, scan.cardCount), [viewport, scan.cardCount]);
  const rates = fetched?.augments ?? null;
  // Grades exist for this champion at all (not off, not loading), so a card
  // without one is a card without data yet, and says so.
  const graded = Boolean(
    fetched?.tiers ?? (championSlug && data?.tiers?.champions[championSlug]),
  );
  // Cards the site's catalog dates to this patch (they have no games yet).
  const freshSlugs = useMemo(
    () => new Set((fetched?.live ?? []).filter((augment) => augment.newThisPatch).map((augment) => augment.slug)),
    [fetched],
  );
  const unknownColumn =
    scan.unknownRegion === null || scan.unknownRegion >= row.columns ? null : scan.unknownRegion + 1;
  // One reroll number per screen, on the best card, and only while ARAMKit's
  // data is for the patch being played.
  const rarityOf = useMemo(
    () => new Map((fetched?.live ?? []).map((augment) => [augment.slug, augment.rarity])),
    [fetched],
  );
  // The owner's test swaps in the fitted weights and this game's dead cards
  // (model/offerOdds.ts) on regular screens, when the model is this patch's.
  const ownerOffer =
    ownerPreview && fetched?.offer && fetched.gamePatch === fetched.offer.patch ? fetched.offer : null;
  const weighted =
    ownerOffer && poolIsCurrent(fetched) && pick?.stats
      ? weightedReroll(
          ownerOffer,
          pick.stats,
          scan.cards.map((card) => card.augment.slug),
          scan.cards.map((card) => fetched.tiers?.[card.augment.slug] ?? null),
          fetched.pool,
          offerMemory.dead,
          offerMemory.seenByTier,
        )
      : null;
  const reroll =
    weighted ??
    (poolIsCurrent(fetched)
      ? rerollBeatsBest(
          scan.cards.map((card) => card.augment.slug),
          scan.cards.map((card) => fetched.tiers?.[card.augment.slug] ?? null),
          fetched.pool,
          rarityOf,
        )
      : null);
  const currentGameOffer = useMemo(
    () => (ownerOffer ? gameOffer(ownerOffer, offerMemory) : null),
    [ownerOffer, offerMemory],
  );
  // The owner's combo outs for the rounds to come (model/comboOdds.ts), worked
  // out once per game state between screens.
  const combos = useMemo(
    () =>
      ownerOffer && currentGameOffer && !scan.pickOpen
        ? comboOdds({
            offer: ownerOffer,
            game: currentGameOffer,
            dead: offerMemory.dead,
            seenByTier: offerMemory.seenByTier,
            taken: takenSlugs,
            pairs: fetched?.pairs ?? [],
          })
        : null,
    [ownerOffer, currentGameOffer, scan.pickOpen, offerMemory, takenSlugs, fetched],
  );

  // The open screen card by card for the owner (model/comboOdds.ts): which
  // card starts or completes a pair, and what one reroll can bring.
  const pickShown = scan.pickOpen ? scan.cards.map((card) => card.augment.slug).join(",") : "";
  const priorHistoryForPick = useMemo(() => {
    const r = pick?.stats ?? null;
    if (!currentGameOffer || r === null || r <= 1) return r === 1 ? [] : null;
    const prefix: ("silver" | "gold" | "prismatic")[] = [];
    for (let i = 1; i < r; i++) {
      const tier = currentGameOffer.regular.find((entry) => entry.round === i)?.rarity ?? null;
      if (!tier) return null;
      prefix.push(tier);
    }
    return prefix;
  }, [currentGameOffer, pick?.stats]);
  const pickCombo = useMemo(
    () =>
      ownerOffer && pickShown
        ? pickCombos({
            offer: ownerOffer,
            round: pick?.stats ?? null,
            priorHistory: priorHistoryForPick,
            shown: pickShown.split(","),
            dead: offerMemory.dead,
            seenByTier: offerMemory.seenByTier,
            taken: takenSlugs,
            pairs: fetched?.pairs ?? [],
          })
        : null,
    [ownerOffer, pickShown, pick?.stats, priorHistoryForPick, offerMemory.dead, offerMemory.seenByTier, takenSlugs, fetched],
  );

  // The owner's keep-or-reroll verdict in expected win rate (model/rerollEv.ts), once per screen state.
  const rerolledKey = scan.pickOpen
    ? scan.cards.map((card) => (swaps.get(card.regionIndex)?.from ? "1" : "0")).join("")
    : "";
  const verdict = useMemo(() => {
    if (!ownerOffer || !pickShown) return null;
    const shownList = pickShown.split(",");
    const currentRound = pick?.stats ?? null;
    const screenScreenIdx = pick?.screen ?? null;
    const initialCards =
      (screenScreenIdx !== null ? offerMemory.initialScreens[screenScreenIdx] : undefined) ?? shownList;
    const currentStageTier = screenRarity(ownerOffer, initialCards);
    const fullHistory =
      currentRound !== null && currentStageTier && priorHistoryForPick && priorHistoryForPick.length === currentRound - 1
        ? [...priorHistoryForPick, currentStageTier]
        : null;
    return rerollVerdict({
      offer: ownerOffer,
      round: currentRound,
      shown: shownList,
      rerolled: rerolledKey.split("").map((flag) => flag === "1"),
      dead: offerMemory.dead,
      seenByTier: offerMemory.seenByTier,
      history: fullHistory,
      taken: takenSlugs,
      champId: championSlug,
      builds: fetched?.builds ?? null,
    });
  }, [
    ownerOffer,
    pickShown,
    rerolledKey,
    pick?.stats,
    pick?.screen,
    priorHistoryForPick,
    offerMemory.dead,
    offerMemory.seenByTier,
    offerMemory.initialScreens,
    takenSlugs,
    championSlug,
    fetched?.builds,
  ]);

  // An augment's name as the game shows it, for the partner a badge names.
  const augmentName = useMemo(() => {
    const language = gameLanguage ?? badgeLocale(navigator.language);
    const bundled = new Map((data?.augments ?? []).map((augment) => [augment.slug, augment]));
    const fromSite = new Map((fetched?.live ?? []).map((augment) => [augment.slug, augment.names[0]]));
    return (slug: string) => {
      const row = bundled.get(slug);
      return row ? displayName(row, language) : (fromSite.get(slug) ?? slug);
    };
  }, [data, fetched, gameLanguage]);
  // The open screen's combo odds on each card's badge (owner preview, offerPanel.ts pickBadgeOdds).
  const badgeOdds = useMemo(
    () => (pickCombo ? pickBadgeOdds(pickCombo, augmentName, takenSlugs.length > 0) : null),
    [pickCombo, augmentName, takenSlugs],
  );
  const mechanicFor = (slug: string) => {
    if (!ownerPreview || !mayhemLive) return null;
    const found = mechanicCombo(slug, takenSlugs);
    return found ? mechanicBadge(found, augmentName) : null;
  };
  const comboOf = (slug: string): BadgeCombo | null => {
    const found = comboFor(slug, earlier, fetched?.pairs ?? []);
    return found ? { partner: augmentName(found.partner), vs: found.pair.vs } : null;
  };

  // The champion's items an offered augment pays off, by what it scales with
  // (its kit tags), among the items this champion's players build.
  const itemsFor = (slug: string): string[] => {
    const tags = data?.augments.find((augment) => augment.slug === slug)?.kit_tags ?? [];
    return augmentItemNames(fetched?.builds ?? null, tags, uiLocale);
  };

  // A card's direction as its badge draws it: items and partners named in the player's language.
  const directionFor = (slug: string): BadgeDirection | null => {
    const found = directions.get(slug);
    const builds = fetched?.builds;
    if (!found || !builds) return null;
    const code = nameLocale(uiLocale);
    const core = found.core.flatMap((id) => {
      const name = builds.items[id]?.names[code] ?? builds.items[id]?.names.en;
      return name ? [{ id, name, icon: itemIcons.get(id) ?? null }] : [];
    });
    return { ...found, core, partners: found.partners.map(augmentName) };
  };

  // The site's current tiers once fetched; the ones bundled at build time until then.
  const tierOf = (slug: string) =>
    fetched?.tiers
      ? tierLetter(fetched.tiers[slug])
      : cardTier(data?.tiers ?? null, championSlug, slug);

  // Every augment screen read, rerolls included, with the grade each badge
  // showed, for game sharing (collector.rs drops them unless the player
  // shares games). The grades let the site check them against results.
  const offer = pick ? collectorOffer(scan.cards, scan.unknownRegion) : null;
  const offerScreen =
    offer && pick
      ? JSON.stringify({
          screen: pick.screen,
          augmentSlugs: offer,
          ocrConfidence: offerConfidence(offer),
          // The level at first sight; collector.rs keeps the first one per screen.
          champLevel: live?.level ?? null,
          ...collectorGrades(offer, tierOf, tierTableName(fetched, loaded?.version)),
        })
      : null;
  useEffect(() => {
    if (offerScreen) invoke("record_offer_screen", JSON.parse(offerScreen)).catch(() => {});
  }, [offerScreen]);

  const badges = scan.cards.map((card, index) => {
    const tier = tierOf(card.augment.slug);
    if (card.regionIndex >= row.columns || (!tier && !graded)) return null;
    const rate = rates?.[card.augment.slug] ?? null;
    // A card a reroll just brought: how it compares with the one it replaced.
    const rerolled = freshSwap(swaps.get(card.regionIndex), now);
    const swap: BadgeSwap | null =
      rerolled && tier
        ? {
            fromTier: tierOf(rerolled.from),
            change: compareSwap({
              before: rates?.[rerolled.from] ?? null,
              after: rate,
              pick: pick?.stats ?? null,
              beforeTier: tierOf(rerolled.from),
              afterTier: tier,
            }),
          }
        : null;
    return {
      slug: card.augment.slug,
      props: {
        tier,
        rate,
        // The owner's verdict carries its own reroll odds on the best card, worked in win rate: the grade-only
        // reroll line would be a second, different figure.
        reroll: reroll?.best === index && !verdict?.ok ? reroll : null,
        pick: pick?.stats ?? null,
        swap,
        combo: comboOf(card.augment.slug),
        odds: badgeOdds?.get(card.augment.slug) ?? null,
        // The owner's mechanic combo (owner decision 2026-12-15): the card's text works with an augment taken.
        mechanic: mechanicFor(card.augment.slug),
        verdict: verdict ? badgeVerdict(verdict, index, Boolean(swaps.get(card.regionIndex)?.from), augmentName) : null,
        items: itemsFor(card.augment.slug),
        direction: directionFor(card.augment.slug),
        fresh: freshSlugs.has(card.augment.slug),
        column: card.regionIndex + 1,
      },
    };
  });
  // The owner's offer-odds note over the badges on the open screen (offerPanel.ts): the model, the cards seen and
  // the gaps; between screens the same lines (with the next round's odds) stay in the corner panel.
  const oddsNote =
    mayhemLive && ownerPreview && fetched?.offer && scan.pickOpen && scan.cards.length > 0
      ? offerPanelLines({
          offer: fetched.offer,
          gamePatch: fetched.gamePatch,
          memory: offerMemory,
          pickOpen: true,
          name: augmentName,
          pickCombos: pickCombo,
          verdict,
        })
      : null;
  const ratesDown = ratesState.status === "failed" && scan.cards.length > 0;
  // What decides each badge's height: a change starts fitting the row over (BadgeRow.tsx).
  const fitKey = JSON.stringify([
    uiLocale,
    badges.map(
      (badge) =>
        badge && [
          badge.slug,
          badge.props.column,
          Boolean(badge.props.rate),
          Boolean(badge.props.reroll),
          badge.props.combo?.partner ?? null,
          badge.props.odds ?? null,
          badge.props.verdict ?? null,
          badge.props.mechanic ?? null,
          badge.props.items?.join() ?? null,
          badge.props.direction
            ? [badge.props.direction.name, badge.props.direction.partners.length, badge.props.direction.core.length]
            : null,
        ],
    ),
    graded && unknownColumn,
    ratesState.status === "failed",
    oddsNote,
  ]);

  return (
    <UiLocaleScope gameLanguage={cardReading?.game_language ?? null}>
      <div className="overlay-root">
        <LockOnFrame state={windowState} />

        {inFront && (
          <BadgeRow row={row} fitKey={fitKey}>
            {(ratesDown || oddsNote) && (
              <div className="row-notes">
                {ratesState.status === "failed" && ratesDown && <RatesNote error={ratesState.error} />}
                {oddsNote && (
                  <div className="odds-note">
                    {oddsNote.map((line) => (
                      <div key={line}>{line}</div>
                    ))}
                  </div>
                )}
              </div>
            )}
            {badges.map((badge) => badge && <Badge key={badge.slug} {...badge.props} />)}
            {graded && unknownColumn !== null && (
              // A card whose name matched no augment: new since the last data refresh.
              <Badge key="unknown" tier={null} rate={null} reroll={null} pick={null} column={unknownColumn} />
            )}
          </BadgeRow>
        )}

        {inFront && mayhemLive && cardShown && !scan.pickOpen && card && (
          <BuildCardView card={card} icons={itemIcons} locale={uiLocale} className="build-card-ingame" />
        )}

        {inFront && mayhemLive && ownerPreview && fetched?.offer && !scan.pickOpen && (
          // Between screens only: on the open screen it all stands on the badges and the note over them.
          <pre className={showDiagnostics ? "offer-odds offer-odds-low" : "offer-odds"}>
            {offerPanelLines({
              offer: fetched.offer,
              gamePatch: fetched.gamePatch,
              memory: offerMemory,
              pickOpen: false,
              name: augmentName,
              combos,
            }).join("\n")}
          </pre>
        )}

        {showDiagnostics && (
          <pre className="diagnostics">
            {diagnosticLines({
              ...status,
              viewport,
              live,
              championSlug,
              pickOpen: scan.pickOpen,
              pick,
              grades: data?.tiers ?? null,
              latency: scan.latency,
              paintMs,
              rates: ratesState,
              itemSets,
              itemSetSwitch,
              takenAugments: takenSlugs,
              cardCount: scan.cardCount,
              championFromPick: liveSlug === null && championSlug !== null,
              itemIcons: card ? iconStatus(itemIconCache, cardItemIds(card)) : null,
              lastFrame: scan.lastFrame,
              scanning,
            }).join("\n")}
          </pre>
        )}
      </div>
    </UiLocaleScope>
  );
}
