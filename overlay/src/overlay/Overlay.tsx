import { useCallback, useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { DecisionResult } from "../contracts/decision";
import { DEFAULT_MODEL_CONFIG } from "../decision/model-config";
import { GRADE_TOKENS, runLocalInference } from "../model/inference";
import { localizedGrade, localizedNoData } from "../model/presentation";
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
 * the game window, reads the three augment cards when a pick is due and puts a
 * grade under each. Everything else (status, updates, exit) is in the tray.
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

  // The highest augment level whose offer is done, for the game it was done in.
  const gameId = detection?.game_id ?? null;
  const [done, setDone] = useState<{ gameId: string | null; level: number }>({
    gameId: null,
    level: 0,
  });
  const handled = done.gameId === gameId ? done.level : 0;

  const pending = live ? pendingThreshold(live.level, handled) : null;
  const pendingRef = useLatest(pending);
  const gameIdRef = useLatest(gameId);
  const markOfferDone = useCallback(
    () =>
      setDone((current) => {
        const game = gameIdRef.current;
        const before = current.gameId === game ? current.level : 0;
        return { gameId: game, level: Math.max(before, pendingRef.current ?? 0) };
      }),
    [gameIdRef, pendingRef],
  );

  const scanning =
    ocrChecked !== false &&
    captureAllowed !== false &&
    mayhemLive &&
    inFront &&
    pending !== null &&
    engine !== null;
  const scan = useAugmentScan({
    enabled: scanning,
    nameLookup: engine?.nameLookup ?? null,
    knownNames,
    captureFrames: showDiagnostics,
    onOfferDone: markOfferDone,
  });
  const ocrReady = ocrChecked === null ? null : ocrChecked && !scan.ocrBlocked;

  const decision = useMemo((): DecisionResult | null => {
    const complete =
      scan.cards.length === 3 || (scan.cards.length === 2 && scan.unknownRegion !== null);
    if (!engine || !complete || pending === null) return null;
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
  }, [engine, scan.cards, scan.unknownRegion, pending]);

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
              {candidate.warnings.includes("hard-incompatible") && (
                <strong className="badge-warning">Hard warning</strong>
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
            pendingLevel: pending,
            lastFrame: scan.lastFrame,
            scanning,
          }).join("\n")}
        </pre>
      )}
    </div>
  );
}
