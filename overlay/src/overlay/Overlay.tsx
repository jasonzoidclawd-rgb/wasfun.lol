import { useEffect, useMemo } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { DecisionResult } from "../contracts/decision";
import { DEFAULT_MODEL_CONFIG } from "../decision/model-config";
import { runLocalInference } from "../model/inference";
import { GRADE_TIERS, cardBadge, localizedHardWarning, localizedNoData } from "../model/presentation";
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
import { roundForLevel } from "./offer";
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
import "./overlay.css";

/**
 * The whole in-game overlay: a transparent, click-through layer that sits on
 * the game window, reads the three cards while the game's pick button is up and
 * puts a grade above each. Everything else (status, updates, exit) is in the tray.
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
  const knownNames = useMemo(() => (data ? knownAugmentNames(data) : []), [data]);

  const scanning =
    ocrChecked !== false && captureAllowed !== false && mayhemLive && inFront && engine !== null;
  const scan = useAugmentScan({
    enabled: scanning,
    nameLookup: engine?.nameLookup ?? null,
    knownNames,
    captureFrames: showDiagnostics,
  });
  const round = roundForLevel(live?.level ?? 0);
  const ocrReady = ocrChecked === null ? null : ocrChecked && !scan.ocrBlocked;

  const decision = useMemo((): DecisionResult | null => {
    const complete =
      scan.cards.length === 3 || (scan.cards.length === 2 && scan.unknownRegion !== null);
    if (!engine || !complete) return null;
    return runLocalInference(
      {
        championSlug: engine.decisionData.champion.slug,
        round,
        screenRarity: scan.cards[0].augment.rarity,
        mode: "competitive",
        ownedAugmentSlugs: [],
        currentItemIds: [],
        plannedItemIds: [],
        offeredAugmentSlugs: scan.cards.map((card) => card.augment.slug),
        rerollsRemaining: 1,
        goldenRerollAvailable: false,
      },
      engine.decisionData,
      DEFAULT_MODEL_CONFIG,
    );
  }, [engine, scan.cards, scan.unknownRegion, round]);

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

  return (
    <div className="overlay-root">
      <LockOnFrame state={windowState} />

      {inFront && decision &&
        scan.cards.map((card) => {
          const position = positions[card.regionIndex];
          const candidate = decision.candidates.find(
            (entry) => entry.augmentSlug === card.augment.slug,
          );
          if (!position || !candidate) return null;
          const badge = cardBadge(candidate.warnings);
          if (badge === "hidden") return null;
          const grade = GRADE_TIERS[candidate.grade];
          return (
            <div
              className="badge"
              key={card.augment.slug}
              style={{ left: position.left, top: position.top, borderColor: grade.color }}
            >
              {card.augment.lifecycle === "added" && <span className="badge-new">NEW</span>}
              <span className="badge-grade" style={{ color: grade.color }}>
                {grade.tier}
              </span>
              {badge === "kit-warning" && (
                <strong className="badge-warning">{localizedHardWarning(navigator.language)}</strong>
              )}
            </div>
          );
        })}

      {inFront && decision && scan.unknownRegion !== null && positions[scan.unknownRegion] && (
        <div
          className="badge badge-unknown"
          style={{
            left: positions[scan.unknownRegion].left,
            top: positions[scan.unknownRegion].top,
          }}
        >
          <span className="badge-grade">{localizedNoData(navigator.language)}</span>
        </div>
      )}

      {showDiagnostics && (
        <pre className="diagnostics">
          {diagnosticLines({
            ...status,
            viewport,
            live,
            championSlug,
            pickOpen: scan.pickOpen,
            lastFrame: scan.lastFrame,
            scanning,
          }).join("\n")}
        </pre>
      )}
    </div>
  );
}
