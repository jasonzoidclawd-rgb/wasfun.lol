import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { DecisionResult } from "../contracts/decision";
import { DEFAULT_MODEL_CONFIG } from "../decision/model-config";
import { GRADE_TOKENS, runLocalInference } from "../model/inference";
import { localizedGrade } from "../model/presentation";
import { knownAugmentNames, makeChampionResolver } from "./engine";
import {
  useCommandOnce,
  useLatest,
  useOverlayData,
  usePolledCommand,
  useTauriEvent,
  useToggleOnEvent,
  useViewport,
} from "./hooks";
import { LockOnFrame } from "./LockOnFrame";
import { pendingThreshold, roundForThreshold } from "./offer";
import { badgePositions } from "./placement";
import { useSelfUpdate } from "./selfUpdate";
import { diagnosticLines, statusLine } from "./status";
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
 * the game window, reads the three augment cards when a pick is due and puts a
 * grade under each. Everything else (status, updates, exit) is in the tray.
 */
export default function Overlay() {
  const { data, error: dataError } = useOverlayData();
  const detection = useTauriEvent<GameDetection>(GAME_DETECTION_EVENT, "get_game_detection");
  // Windows pushes this from the window-following loop; elsewhere it stays null.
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

  const mayhemLive = isMayhemInProgress(detection);
  const live = usePolledCommand<LivePlayerData>("get_live_player_data", 2000, mayhemLive);

  const resolveChampion = useMemo(() => (data ? makeChampionResolver(data) : null), [data]);
  const championSlug = live && resolveChampion ? resolveChampion(live.champion) : null;
  const engine = useChampionEngine(data, championSlug);
  const knownNames = useMemo(() => (data ? knownAugmentNames(data) : []), [data]);

  // The highest augment level whose offer is done; a new game starts over.
  const [handled, setHandled] = useState(0);
  const gameId = detection?.game_id ?? null;
  useEffect(() => setHandled(0), [gameId]);
  const gameTime = live?.game_time ?? null;
  const lastGameTime = useRef<number | null>(null);
  useEffect(() => {
    if (gameTime === null) return;
    if (lastGameTime.current !== null && gameTime + 5 < lastGameTime.current) setHandled(0);
    lastGameTime.current = gameTime;
  }, [gameTime]);

  const pending = live ? pendingThreshold(live.level, handled) : null;
  const pendingRef = useLatest(pending);
  const markOfferDone = useCallback(
    () => setHandled((current) => Math.max(current, pendingRef.current ?? current)),
    [pendingRef],
  );

  const scanning =
    ocrChecked !== false && mayhemLive && inFront && pending !== null && engine !== null;
  const scan = useAugmentScan({
    enabled: scanning,
    nameLookup: engine?.nameLookup ?? null,
    knownNames,
    captureFrames: showDiagnostics,
    onOfferDone: markOfferDone,
  });
  const ocrReady = ocrChecked === null ? null : ocrChecked && !scan.ocrBlocked;

  const decision = useMemo((): DecisionResult | null => {
    if (!engine || scan.cards.length !== 3 || pending === null) return null;
    return runLocalInference(
      {
        championSlug: engine.decisionData.champion.slug,
        round: roundForThreshold(pending),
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
  }, [engine, scan.cards, pending]);

  const update = useSelfUpdate(isPlaying(detection) || windowState?.found === true);

  const status = {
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
          const grade = GRADE_TOKENS[candidate.grade];
          return (
            <div
              className="badge"
              key={card.augment.slug}
              style={{ left: position.left, top: position.top, borderColor: grade.color }}
            >
              {card.augment.lifecycle === "added" && <span className="badge-new">NEW</span>}
              <span className="badge-grade" style={{ color: grade.color }}>
                {localizedGrade(candidate.grade, navigator.language)}
              </span>
              <span className="badge-prob">
                P:{Math.round(candidate.probability.withNormalRerolls * 100)}%
              </span>
              {candidate.warnings.includes("hard-incompatible") && (
                <strong className="badge-warning">Hard warning</strong>
              )}
            </div>
          );
        })}

      {showDiagnostics && (
        <pre className="diagnostics">
          {diagnosticLines({
            ...status,
            viewport,
            live,
            championSlug,
            pendingLevel: pending,
            lastFrame: scan.lastFrame,
            scanning,
          }).join("\n")}
        </pre>
      )}
    </div>
  );
}
