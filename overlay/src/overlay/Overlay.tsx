import { useEffect, useMemo } from "react";
import { invoke } from "@tauri-apps/api/core";
import { cardTier, tierLetter } from "../model/presentation";
import { cardLift, screenTie } from "../model/lift";
import { poolIsCurrent, rerollBeatsBest } from "../model/reroll";
import { Badge } from "./Badge";
import { BuildStrip } from "./BuildStrip";
import { knownAugmentNames, makeChampionResolver, withLiveAugments } from "./engine";
import {
  useCommandOnce,
  useOverlayData,
  usePolledCommand,
  useTauriEvent,
  useToggleOnEvent,
  useViewport,
} from "./hooks";
import { LockOnFrame } from "./LockOnFrame";
import { badgePositions } from "./placement";
import { ScreenNote } from "./ScreenNote";
import { useSelfUpdate } from "./selfUpdate";
import { diagnosticLines, platformOf, statusLine } from "./status";
import {
  GAME_DETECTION_EVENT,
  GAME_WINDOW_EVENT,
  TOGGLE_DIAGNOSTICS_EVENT,
  isMayhemInProgress,
  isPlaying,
  type DisplayMode,
  type GameDetection,
  type GameWindowState,
  type LivePlayerData,
} from "./types";
import { useAugmentScan } from "./useAugmentScan";
import { useChampionEngine } from "./useChampionEngine";
import { useChampionRates } from "./useChampionRates";
import { usePickNumber } from "./usePickNumber";
import "./overlay.css";

/**
 * The whole in-game overlay: a transparent, click-through layer that sits on
 * the game window, reads the three cards while the game's pick button is up and
 * puts ARAMKit's tier for the champion above each, with how the card does
 * against the champion's own average; while the shop is open it shows the
 * champion's item build. Everything else (status, updates, exit) is in the tray.
 */
export default function Overlay() {
  const { data, error: dataError } = useOverlayData();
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
  const platform = useMemo(() => platformOf(navigator.userAgent), []);
  // macOS only: Screen Recording, without which no card can be read.
  const captureAllowed = usePolledCommand<boolean>("get_capture_access", 5000, platform === "macos");

  const mayhemLive = isMayhemInProgress(detection);
  const live = usePolledCommand<LivePlayerData>("get_live_player_data", 2000, mayhemLive);

  const resolveChampion = useMemo(() => (data ? makeChampionResolver(data) : null), [data]);
  const championSlug = live && resolveChampion ? resolveChampion(live.champion) : null;
  const engine = useChampionEngine(data, championSlug);
  const ratesState = useChampionRates(championSlug);
  // What wasfun.lol sent for this champion: rates, tiers and the live augment
  // names, which also cover augments newer than this build.
  const fetched = ratesState.status === "ready" ? ratesState.rates : null;
  const nameLookup = useMemo(() => {
    if (!engine) return null;
    return fetched ? withLiveAugments(engine.nameLookup, fetched.live) : engine.nameLookup;
  }, [engine, fetched]);
  const knownNames = useMemo(() => {
    if (!data) return [];
    const liveNames = (fetched?.live ?? []).flatMap((augment) => augment.names);
    return [...new Set([...knownAugmentNames(data), ...liveNames])];
  }, [data, fetched]);

  const scanning =
    ocrChecked !== false && captureAllowed !== false && mayhemLive && inFront && engine !== null;
  const scan = useAugmentScan({
    enabled: scanning,
    nameLookup,
    knownNames,
    captureFrames: showDiagnostics,
  });
  const pick = usePickNumber(
    mayhemLive ? championSlug : null,
    scan.pickOpen,
    scan.cards.length > 0,
    live,
  );
  const ocrReady = ocrChecked === null ? null : ocrChecked && !scan.ocrBlocked;

  const update = useSelfUpdate(isPlaying(detection) || windowState?.found === true);

  const status = {
    platform,
    captureAllowed,
    detection,
    windowState,
    inFront,
    displayMode,
    ocrReady,
    dataError,
    update,
  };
  const trayText = statusLine(status);
  useEffect(() => {
    invoke("set_tray_status", { text: trayText }).catch(() => {});
  }, [trayText]);

  const positions = useMemo(() => badgePositions(viewport), [viewport]);
  const rates = fetched?.augments ?? null;
  // Grades exist for this champion at all (not off, not loading), so a card
  // without one is a card without data yet, and says so.
  const graded = Boolean(
    fetched?.tiers ?? (championSlug && data?.tiers?.champions[championSlug]),
  );
  const unknownPosition = scan.unknownRegion === null ? null : positions[scan.unknownRegion];
  // One reroll number per screen, on the best card, and only while ARAMKit's
  // data is for the patch being played.
  const rarityOf = useMemo(
    () => new Map((fetched?.live ?? []).map((augment) => [augment.slug, augment.rarity])),
    [fetched],
  );
  const newThisPatch = useMemo(
    () => new Set((fetched?.live ?? []).filter((augment) => augment.newThisPatch).map((augment) => augment.slug)),
    [fetched],
  );
  // Each card against the champion's own average at the pick on screen.
  const lifts = scan.cards.map((card) => {
    const rate = rates?.[card.augment.slug];
    return rate && fetched ? cardLift(rate, pick?.stats ?? null, fetched.baselines, fetched.championWr) : null;
  });
  const tie = screenTie(lifts);
  // ARAMKit's patch while it is not the one being played.
  const stalePatch =
    fetched?.patch && fetched.gamePatch && fetched.patch !== fetched.gamePatch ? fetched.patch : null;
  const notePosition = positions[1] ?? positions[0];
  const reroll = poolIsCurrent(fetched)
    ? rerollBeatsBest(
        scan.cards.map((card) => card.augment.slug),
        scan.cards.map((card) => fetched.tiers?.[card.augment.slug] ?? null),
        fetched.pool,
        rarityOf,
      )
    : null;

  return (
    <div className="overlay-root">
      <LockOnFrame state={windowState} />

      {inFront &&
        scan.cards.map((card, index) => {
          const position = positions[card.regionIndex];
          // The site's current tiers once fetched; the ones bundled at build time until then.
          const tier = fetched?.tiers
            ? tierLetter(fetched.tiers[card.augment.slug])
            : cardTier(data?.tiers ?? null, championSlug, card.augment.slug);
          if (!position || (!tier && !graded)) return null;
          const rate = rates?.[card.augment.slug] ?? null;
          return (
            <Badge
              key={card.augment.slug}
              tier={tier}
              rate={rate}
              lift={lifts[index]}
              reroll={reroll?.best === index ? reroll : null}
              pick={pick?.stats ?? null}
              newThisPatch={newThisPatch.has(card.augment.slug)}
              position={position}
            />
          );
        })}

      {inFront && scan.cards.length > 0 && notePosition && (
        <ScreenNote dataPatch={stalePatch} tie={tie} position={notePosition} />
      )}

      {inFront && mayhemLive && fetched?.builds && (
        <BuildStrip builds={fetched.builds} live={live} dataPatch={fetched.patch} />
      )}

      {inFront && graded && unknownPosition && (
        // A card whose name matched no augment: new since the last data refresh.
        <Badge
          key="unknown"
          tier={null}
          rate={null}
          lift={null}
          reroll={null}
          pick={null}
          position={unknownPosition}
        />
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
            rates: ratesState,
            lastFrame: scan.lastFrame,
            scanning,
          }).join("\n")}
        </pre>
      )}
    </div>
  );
}
