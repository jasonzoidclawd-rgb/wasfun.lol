import { useEffect, useMemo } from "react";
import { invoke } from "@tauri-apps/api/core";
import { cardTier } from "../model/presentation";
import { rerollOdds } from "../model/reroll";
import { Badge } from "./Badge";
import { knownAugmentNames, makeChampionResolver } from "./engine";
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
import "./overlay.css";

/**
 * The whole in-game overlay: a transparent, click-through layer that sits on
 * the game window, reads the three cards while the game's pick button is up and
 * puts ARAMKit's tier for the champion above each. Everything else (status, updates, exit) is in the tray.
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
  const knownNames = useMemo(() => (data ? knownAugmentNames(data) : []), [data]);

  const scanning =
    ocrChecked !== false && captureAllowed !== false && mayhemLive && inFront && engine !== null;
  const scan = useAugmentScan({
    enabled: scanning,
    nameLookup: engine?.nameLookup ?? null,
    knownNames,
    captureFrames: showDiagnostics,
  });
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
  const rates = ratesState.status === "ready" ? ratesState.rates.augments : null;
  const visibleSlugs = scan.cards.map((card) => card.augment.slug);

  return (
    <div className="overlay-root">
      <LockOnFrame state={windowState} />

      {inFront &&
        scan.cards.map((card) => {
          const position = positions[card.regionIndex];
          const tier = cardTier(data?.tiers ?? null, championSlug, card.augment.slug);
          if (!position || !tier) return null;
          const rate = rates?.[card.augment.slug] ?? null;
          const reroll = rates ? rerollOdds(card.augment.slug, visibleSlugs, rates) : null;
          return (
            <Badge
              key={card.augment.slug}
              tier={tier}
              rate={rate}
              reroll={reroll}
              position={position}
            />
          );
        })}

      {showDiagnostics && (
        <pre className="diagnostics">
          {diagnosticLines({
            ...status,
            viewport,
            live,
            championSlug,
            pickOpen: scan.pickOpen,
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
