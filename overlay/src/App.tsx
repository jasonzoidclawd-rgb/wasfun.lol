import { useState, useEffect, useCallback, useMemo, useRef, type CSSProperties } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import {
  buildChampionPool,
} from "./scoring";
import { buildOverlayAugmentLookup, matchAugmentName } from "./scoring/offer-lookup";
import {
  advanceOcrSelection,
  isCompleteThreeCardOffer,
  matchAugmentFrame,
  shouldClearOcrStateForGameflow,
  shouldEndAugmentSelectionForLevel,
  shouldRunOcrForGameflow,
} from "./augmentSelection";
import {
  CollectorOverlayController,
  type CollectorSnapshot,
} from "./collector/CollectorStatus";
import { overlayShouldIgnoreMouseEvents } from "./collector/collectorWindows";
import { normalizeChampionName, resolveKnownChampionSlug } from "./championResolve";
import type {
  AbilityProfile,
  ChampionBaseStats,
  ChampionPoolBreakdown,
  ChampionTag,
  PoolAugment,
  PoolRules,
  ComboTier,
} from "./scoring";
import type {
  AugmentRound,
  DecisionMode,
  DecisionResult,
} from "./contracts/decision";
import type { DecisionEngineData } from "./decision/evaluate";
import {
  bootstrapMember,
  disabledMember,
  memberRecommendationsVisible,
  shouldVerifyGameStart,
  verifyMemberGameStart,
  type MemberSnapshot,
} from "./auth/member";
import { CoachPanel } from "./components/CoachPanel";
import { GRADE_TOKENS, runLocalInference } from "./model/inference";
import { confirmPickedAugment, localizedGrade } from "./model/presentation";
import { augmentRoundFor, EXTRA_AUGMENT_ROUND } from "./model/augmentRound";
import {
  canRunOcr,
  createOcrAvailability,
  ocrAvailabilityFromError,
  userFacingOcrStatus,
  type OcrAvailability,
} from "./ocrAvailability";
import {
  BADGE_ANCHORS,
  cssPointFromNormalizedAnchor,
  type OverlayCalibration,
} from "./calibration";
import {
  DEFAULT_SETTINGS,
  GAME_DETECTION_EVENT,
  DETECTED_MAYHEM_GAME_EVENT,
  SETTINGS_CHANGED_EVENT,
  type AppSettings,
  type GameDetection,
} from "./app/mainWindow";
import { openPopupWindow, shouldOpenPopup } from "./app/popup";
import { selectOverlayVisibility, statusDotTone } from "./app/overlayVisibility";
import "./App.css";

// ─── Types ───

interface LivePlayerData {
  champion: string;
  level: number;
  is_dead: boolean;
  game_time: number;
  game_mode: string;
}

interface LcuGameflowState {
  phase: string;
  liveCaptureAllowed: boolean;
}

interface DetectedAugment {
  text: string;
  region_index: number;
}

interface MatchedCard {
  augment: PoolAugment;
  regionIndex: number;
  ocrText: string;
}

interface OverlayAugment {
  slug: string;
  name: string;
  name_zh_CN?: string;
  name_zh_TW?: string;
  name_ja?: string;
  name_ko?: string;
  rarity: "silver" | "gold" | "prismatic";
  win_rate: number | null;
  icon: string;
  description?: string;
  wikiDescription?: string;
  notes?: string[];
  set?: string;
  wikiSet?: string;
  kit_tags?: ChampionTag[];
  flags?: {
    system_breaker?: boolean;
    lifecycle?: string;
  };
}

interface OverlayChampion {
  slug: string;
  name: string;
  name_zh_TW?: string;
  name_zh_CN?: string;
  name_ja?: string;
  name_ko?: string;
  win_rate: number | null;
  tags: string[];
  kit_tags?: ChampionTag[];
  baseStats?: ChampionBaseStats;
}

interface OverlayCombo {
  champion: string;
  augment: string;
  augmentSlug?: string;
  tier: string;
}

interface OverlayData {
  augments: OverlayAugment[];
  champions: OverlayChampion[];
  combos: OverlayCombo[];
  poolRules: PoolRules;
}

type Phase = "idle" | "client_found" | "in_game" | "augment_selection";

// ─── Constants ───

const AUGMENT_LEVELS = [3, 7, 11, 15];

async function loadJson<T>(path: string): Promise<T> {
  const response = await fetch(new URL(path, window.location.origin));
  if (!response.ok) {
    throw new Error(`Failed to load ${path}: ${response.status}`);
  }
  return response.json() as Promise<T>;
}

// ─── App ───

function App() {
  const [phase, setPhase] = useState<Phase>("idle");
  const [playerData, setPlayerData] = useState<LivePlayerData | null>(null);
  const [championSlug, setChampionSlug] = useState<string | null>(null);
  const [pickedAugments, setPickedAugments] = useState<string[]>([]);
  const [extraPickSlugs, setExtraPickSlugs] = useState<string[]>([]);
  const [matchedCards, setMatchedCards] = useState<MatchedCard[]>([]);
  const [, setOcrActive] = useState(false);
  const phaseRef = useRef<Phase>("idle");
  const lastAugmentLevelRef = useRef(0);
  const ocrTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ocrActiveRef = useRef(false);
  const ocrRunIdRef = useRef(0);
  const ocrHasSeenCardsRef = useRef(false);
  const ocrEmptyPassesRef = useRef(0);
  const ocrSelectionCompletedRef = useRef(false);
  const gameflowCaptureAllowedRef = useRef(false);
  const [detection, setDetection] = useState<GameDetection | null>(null);
  const [appSettings, setAppSettings] = useState<AppSettings | null>(null);
  const appSettingsRef = useRef<AppSettings | null>(null);
  const lastPopupGameIdRef = useRef<string | null>(null);
  const [leagueFocused, setLeagueFocused] = useState(false);
  const [overlayData, setOverlayData] = useState<OverlayData | null>(null);
  const [abilityProfiles, setAbilityProfiles] = useState<Record<string, AbilityProfile | null>>({});
  const [dataError, setDataError] = useState<string | null>(null);
  const [ocrAvailability, setOcrAvailability] = useState<OcrAvailability>(
    createOcrAvailability(true),
  );
  const [calibration, setCalibration] = useState<OverlayCalibration | null>(null);
  const [calibrationError, setCalibrationError] = useState<string | null>(null);
  const runOcrRef = useRef<(runId: number) => Promise<void>>(async () => {});
  const lastGameTimeRef = useRef<number | null>(null);
  const lastRecordedRoundRef = useRef("");
  const [collectorStatus, setCollectorStatus] = useState<CollectorSnapshot | null>(null);
  const [memberSnapshot, setMemberSnapshot] = useState<MemberSnapshot | null>(null);
  const [mode, setMode] = useState<DecisionMode>("competitive");
  const [coachOpen, setCoachOpen] = useState(false);
  const activeGameHashRef = useRef<string | null>(null);
  const memberBootstrapCompleteRef = useRef(false);
  const collectorEnabled = collectorStatus?.consent === "accepted";
  const collectorCaptureEnabled = collectorEnabled && !collectorStatus?.paused;
  const memberEnabled = memberRecommendationsVisible(
    collectorEnabled,
    memberSnapshot,
  );

  const updatePhase = useCallback((nextPhase: Phase) => {
    phaseRef.current = nextPhase;
    setPhase(nextPhase);
  }, []);

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      try {
        const [augmentsFile, championsFile, combosFile, poolRulesFile] =
          await Promise.all([
            loadJson<{ augments: OverlayAugment[] }>("/data/augments.json"),
            loadJson<{ champions: OverlayChampion[] }>("/data/champions.json"),
            loadJson<{ combos: OverlayCombo[] }>("/data/combos.json"),
            loadJson<PoolRules>("/data/pool-rules.json"),
          ]);

        if (cancelled) return;

        setOverlayData({
          augments: augmentsFile.augments,
          champions: championsFile.champions,
          combos: combosFile.combos,
          poolRules: poolRulesFile,
        });
      } catch (error) {
        if (!cancelled) {
          setDataError(error instanceof Error ? error.message : "Failed to load overlay data");
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    void bootstrapMember()
      .then((snapshot) => {
        memberBootstrapCompleteRef.current = true;
        if (!cancelled) setMemberSnapshot(snapshot);
      })
      .catch((error) => {
        memberBootstrapCompleteRef.current = true;
        if (!cancelled) {
          setMemberSnapshot(
            disabledMember(error instanceof Error ? error.message : "member-bootstrap-failed"),
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!championSlug || abilityProfiles[championSlug] !== undefined) return;

    let cancelled = false;

    void loadJson<AbilityProfile>(`/data/abilities/${championSlug}.json`)
      .then((profile) => {
        if (cancelled) return;
        setAbilityProfiles((prev) => ({ ...prev, [championSlug]: profile }));
      })
      .catch(() => {
        if (cancelled) return;
        // Degrade to kit-agnostic scoring instead of a hard error banner —
        // a missing per-champion profile must not break augment screens.
        setAbilityProfiles((prev) => ({ ...prev, [championSlug]: null }));
        console.warn(`ability profile unavailable for ${championSlug}; scoring without kit fit`);
      });

    return () => {
      cancelled = true;
    };
  }, [abilityProfiles, championSlug]);

  // On mount: check local OCR and capture prerequisites.
  useEffect(() => {
    let cancelled = false;
    invoke<boolean>("check_ocr").then((ok) => {
      if (!cancelled) setOcrAvailability(createOcrAvailability(ok));
    }).catch(() => {
      if (!cancelled) setOcrAvailability(createOcrAvailability(false));
    });
    invoke<boolean>("check_screen_capture_available").then((ok) => {
      if (!ok) invoke("open_screen_recording_settings");
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Game detection (Rust LCU watcher). Initialise from the command, then follow
  // the change event; the legacy Live Client poll remains the fallback.
  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | null = null;
    invoke<GameDetection>("get_game_detection")
      .then((next) => {
        if (!disposed) setDetection(next);
      })
      .catch(() => {});
    void listen<GameDetection>(GAME_DETECTION_EVENT, (event) => {
      setDetection(event.payload);
    }).then((fn) => {
      if (disposed) fn();
      else unlisten = fn;
    });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  // App settings (owned by the main window; it emits settings-changed on save).
  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | null = null;
    const apply = (next: AppSettings) => {
      appSettingsRef.current = next;
      setAppSettings(next);
    };
    invoke<AppSettings>("get_settings")
      .then((next) => {
        if (!disposed) apply(next);
      })
      .catch(() => {
        if (!disposed) apply(DEFAULT_SETTINGS);
      });
    void listen<AppSettings>(SETTINGS_CHANGED_EVENT, (event) => {
      apply(event.payload);
    }).then((fn) => {
      if (disposed) fn();
      else unlisten = fn;
    });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  // Detection popup: once per game id, only when the setting allows it.
  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | null = null;
    void listen<GameDetection>(DETECTED_MAYHEM_GAME_EVENT, (event) => {
      const payload = event.payload;
      setDetection(payload);
      if (
        shouldOpenPopup({
          settings: appSettingsRef.current ?? DEFAULT_SETTINGS,
          detection: payload,
          lastGameId: lastPopupGameIdRef.current,
        })
      ) {
        lastPopupGameIdRef.current = payload.game_id;
        void openPopupWindow();
      }
    }).then((fn) => {
      if (disposed) fn();
      else unlisten = fn;
    });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const refreshCalibration = async () => {
      try {
        const nextCalibration = await invoke<OverlayCalibration>("get_overlay_calibration");
        if (!cancelled) {
          setCalibration(nextCalibration);
          setCalibrationError(null);
        }
      } catch (error) {
        if (!cancelled) {
          setCalibrationError(
            error instanceof Error ? error.message : "overlay-calibration-unavailable",
          );
        }
      }
    };

    void refreshCalibration();
    const intervalId = setInterval(() => {
      void refreshCalibration();
    }, 5000);

    return () => {
      cancelled = true;
      clearInterval(intervalId);
    };
  }, []);

  useEffect(() => {
    if (!collectorStatus) return;
    invoke("set_dock_visible", { visible: collectorStatus.consent === "pending" });
  }, [collectorStatus]);

  // The full-screen visual overlay must not capture the desktop. Bounded
  // consent/collector windows own their own mouse interaction.
  useEffect(() => {
    invoke("set_click_through", {
      ignore: overlayShouldIgnoreMouseEvents({ coachOpen }),
    });
  }, [coachOpen]);

  const championSlugByName = useMemo(() => {
    const map = new Map<string, string>();
    const champs = overlayData?.champions ?? [];

    for (const champion of champs) {
      map.set(champion.name.toLowerCase(), champion.slug);
      map.set(normalizeChampionName(champion.name), champion.slug);
      if (champion.name_zh_TW) map.set(champion.name_zh_TW, champion.slug);
      if (champion.name_zh_CN) map.set(champion.name_zh_CN, champion.slug);
      if (champion.name_ja) map.set(champion.name_ja, champion.slug);
      if (champion.name_ko) map.set(champion.name_ko, champion.slug);
    }

    return map;
  }, [overlayData]);

  const knownChampionSlugs = useMemo(
    () => new Set((overlayData?.champions ?? []).map((champion) => champion.slug)),
    [overlayData],
  );

  const champNameToSlug = useCallback(
    (name: string): string | null =>
      resolveKnownChampionSlug(name, championSlugByName, knownChampionSlugs),
    [championSlugByName, knownChampionSlugs],
  );

  const comboBySlug = useMemo(() => {
    if (!championSlug || !overlayData) return new Map<string, ComboTier>();

    return new Map<string, ComboTier>(
      overlayData.combos
        .filter((combo) => combo.champion === championSlug)
        .map((combo) => [
          combo.augmentSlug ?? combo.augment.replace(/ /g, "-"),
          combo.tier as ComboTier,
        ]),
    );
  }, [championSlug, overlayData]);

  // Build champion pool
  const poolData = useMemo((): ChampionPoolBreakdown | null => {
    if (!championSlug || !overlayData) return null;

    const champ = overlayData.champions.find((c) => c.slug === championSlug);
    if (!champ) return null;

    const abilityProfileState = abilityProfiles[championSlug];
    if (abilityProfileState === undefined) return null;

    const abilityProfile = abilityProfileState ?? undefined;

    return buildChampionPool(
      championSlug,
      overlayData.augments,
      {
        win_rate: champ.win_rate,
        tags: champ.tags,
        kit_tags: champ.kit_tags,
        baseStats: champ.baseStats,
      },
      abilityProfile,
      comboBySlug,
      overlayData.poolRules,
    );
  }, [abilityProfiles, championSlug, comboBySlug, overlayData]);

  // Build all-name lookup for OCR matching. Champion-pool scores override fallback
  // scores, but real in-game offers outside the predicted pool still match.
  const nameLookup = useMemo(() => {
    if (!championSlug || !overlayData) return new Map<string, PoolAugment>();

    const champ = overlayData.champions.find((c) => c.slug === championSlug);
    if (!champ) return new Map<string, PoolAugment>();

    const abilityProfileState = abilityProfiles[championSlug];
    if (abilityProfileState === undefined) return new Map<string, PoolAugment>();

    return buildOverlayAugmentLookup({
      allAugments: overlayData.augments,
      championWinRate: champ.win_rate,
      comboTiers: comboBySlug,
      poolData,
      abilityProfile: abilityProfileState ?? undefined,
    });
  }, [abilityProfiles, championSlug, comboBySlug, overlayData, poolData]);

  const decisionData = useMemo((): DecisionEngineData | null => {
    if (!championSlug || !overlayData) return null;
    const champion = overlayData.champions.find((entry) => entry.slug === championSlug);
    const abilityProfileState = abilityProfiles[championSlug];
    if (!champion || abilityProfileState === undefined) return null;
    return {
      champion: {
        slug: champion.slug,
        winRate: champion.win_rate,
        kitTags: champion.kit_tags ?? [],
        abilityProfile: abilityProfileState ?? undefined,
        baseStats: champion.baseStats,
      },
      augments: overlayData.augments as DecisionEngineData["augments"],
      poolRules: overlayData.poolRules,
      comboTiers: Object.fromEntries(comboBySlug),
    };
  }, [abilityProfiles, championSlug, comboBySlug, overlayData]);

  const ocrKnownNames = useMemo(() => {
    if (!overlayData) return [];

    return overlayData.augments.flatMap((augment) =>
      [
        augment.name,
        augment.name_zh_TW,
        augment.name_zh_CN,
        augment.name_ja,
        augment.name_ko,
      ].filter((name): name is string => Boolean(name)),
    );
  }, [overlayData]);

  // Current round (5 and 6 = the 26.21 K/DA Headliner extra augments)
  const currentRound = playerData
    ? augmentRoundFor({
        level: playerData.level,
        levels: AUGMENT_LEVELS,
        pickedAugments,
        extraPickSlugs,
        offeredSlugs: matchedCards.map((card) => card.augment.slug),
      })
    : null;

  const decisionResult = useMemo((): DecisionResult | null => {
    if (
      !memberEnabled ||
      !memberSnapshot?.modelConfig ||
      !decisionData ||
      !currentRound ||
      !isCompleteThreeCardOffer(matchedCards)
    ) {
      return null;
    }
    const screenRarity = matchedCards[0].augment.rarity;
    return runLocalInference(
      {
        championSlug: decisionData.champion.slug,
        round: currentRound.round as AugmentRound,
        screenRarity,
        mode,
        ownedAugmentSlugs: pickedAugments,
        currentItemIds: [],
        plannedItemIds: [],
        offeredAugmentSlugs: matchedCards.map((card) => card.augment.slug),
        rerollsRemaining: 1,
        goldenRerollAvailable: false,
      },
      decisionData,
      memberSnapshot.modelConfig,
    );
  }, [
    currentRound,
    decisionData,
    matchedCards,
    memberEnabled,
    memberSnapshot,
    mode,
    pickedAugments,
  ]);

  const stopOcr = useCallback(() => {
    ocrActiveRef.current = false;
    ocrRunIdRef.current += 1;
    ocrHasSeenCardsRef.current = false;
    ocrEmptyPassesRef.current = 0;
    if (ocrTimeoutRef.current) {
      clearTimeout(ocrTimeoutRef.current);
      ocrTimeoutRef.current = null;
    }
    setOcrActive(false);
    setMatchedCards([]);
  }, []);

  const clearGameOnlyState = useCallback((nextPhase: Phase) => {
    ocrSelectionCompletedRef.current = true;
    setPlayerData(null);
    setChampionSlug(null);
    lastAugmentLevelRef.current = 0;
    setPickedAugments([]);
    setExtraPickSlugs([]);
    setMatchedCards([]);
    lastGameTimeRef.current = null;
    lastRecordedRoundRef.current = "";
    activeGameHashRef.current = null;
    setCoachOpen(false);
    stopOcr();
    updatePhase(nextPhase);
  }, [stopOcr, updatePhase]);

  // OCR detection
  const runOcr = useCallback(async (runId: number) => {
    if (
      !nameLookup.size ||
      !ocrActiveRef.current ||
      ocrRunIdRef.current !== runId
    ) return;

    try {
      const detected = await invoke<DetectedAugment[]>("detect_augment_names", {
        knownNames: ocrKnownNames,
      });

      if (!ocrActiveRef.current || ocrRunIdRef.current !== runId) return;

      const matched: MatchedCard[] = matchAugmentFrame(
        detected,
        nameLookup,
        matchAugmentName,
      );

      const nextSelection = advanceOcrSelection(
        {
          hasSeenCards: ocrHasSeenCardsRef.current,
          emptyPasses: ocrEmptyPassesRef.current,
        },
        detected.length,
      );
      ocrHasSeenCardsRef.current = nextSelection.hasSeenCards;
      ocrEmptyPassesRef.current = nextSelection.emptyPasses;
      setMatchedCards(matched);
      if (
        collectorCaptureEnabled &&
        isCompleteThreeCardOffer(matched) &&
        playerData
      ) {
        const round =
          augmentRoundFor({
            level: playerData.level,
            levels: AUGMENT_LEVELS,
            pickedAugments,
            extraPickSlugs,
            offeredSlugs: matched.map((card) => card.augment.slug),
          })?.round ?? 0;
        const offeredAugmentSlugs = matched
          .map((card) => card.augment.slug)
          .sort();
        const roundKey = `${round}:${offeredAugmentSlugs.join(",")}`;
        if (round > 0 && roundKey !== lastRecordedRoundRef.current) {
          lastRecordedRoundRef.current = roundKey;
          void invoke("record_contributor_round", {
            round,
            offeredAugmentSlugs,
            ocrConfidence: matched.length / 3,
          });
        }
      }

      if (nextSelection.shouldStop) {
        ocrSelectionCompletedRef.current = true;
        updatePhase("in_game");
        stopOcr();
      }
    } catch (error) {
      if (ocrActiveRef.current && ocrRunIdRef.current === runId) {
        const unavailable = ocrAvailabilityFromError(error);
        if (unavailable) setOcrAvailability(unavailable);
        setMatchedCards([]);
      }
    }
  }, [
    collectorCaptureEnabled,
    extraPickSlugs,
    nameLookup,
    ocrKnownNames,
    pickedAugments,
    playerData,
    stopOcr,
    updatePhase,
  ]);

  useEffect(() => {
    runOcrRef.current = runOcr;
  }, [runOcr]);

  const scheduleNextOcr = useCallback(function scheduleNextOcr(runId: number) {
    ocrTimeoutRef.current = setTimeout(async () => {
      await runOcrRef.current(runId);
      if (ocrActiveRef.current && ocrRunIdRef.current === runId) {
        scheduleNextOcr(runId);
      }
    }, 20);
  }, []);

  // Start/stop OCR polling
  const startOcr = useCallback(() => {
    if (!gameflowCaptureAllowedRef.current) return;
    if (!canRunOcr(ocrAvailability)) return;
    if (ocrActiveRef.current) return;
    ocrActiveRef.current = true;
    ocrHasSeenCardsRef.current = false;
    ocrEmptyPassesRef.current = 0;
    setOcrActive(true);
    scheduleNextOcr(++ocrRunIdRef.current);
  }, [ocrAvailability, scheduleNextOcr]);

  // Main polling loop
  const poll = useCallback(async () => {
    if (!collectorEnabled) {
      stopOcr();
      updatePhase("idle");
      return;
    }

    let leagueIsFocused = leagueFocused;
    try {
      leagueIsFocused = await invoke<boolean>("is_league_foreground");
      setLeagueFocused(leagueIsFocused);
      if (!leagueIsFocused) {
        setMatchedCards([]);
        stopOcr();
      }
    } catch {
      // macOS only — default to showing on other platforms
    }

    const gameflow = await invoke<LcuGameflowState | null>("get_lcu_gameflow_state")
      .catch(() => null);
    gameflowCaptureAllowedRef.current = shouldRunOcrForGameflow(gameflow);
    if (shouldClearOcrStateForGameflow(gameflow)) {
      const clientFound = await invoke<boolean>("detect_league_client").catch(() => false);
      clearGameOnlyState(clientFound ? "client_found" : "idle");
      return;
    }

    try {
      const data = await invoke<LivePlayerData | null>("get_live_player_data");
      if (data) {
        const gameHash = await invoke<string | null>("get_game_hash").catch(() => null);
        if (!gameHash) {
          setMemberSnapshot(disabledMember("game-hash-unavailable"));
        } else if (
          memberBootstrapCompleteRef.current &&
          shouldVerifyGameStart(activeGameHashRef.current, gameHash)
        ) {
          activeGameHashRef.current = gameHash;
          setMemberSnapshot(disabledMember("game-session-verification-pending"));
          const snapshot = await verifyMemberGameStart(gameHash).catch((error) =>
            disabledMember(
              error instanceof Error ? error.message : "game-session-verification-failed",
            ),
          );
          setMemberSnapshot(snapshot);
        }
        const lastGameTime = lastGameTimeRef.current;
        if (lastGameTime !== null && data.game_time + 5 < lastGameTime) {
          ocrSelectionCompletedRef.current = true;
          lastAugmentLevelRef.current = 0;
          setPickedAugments([]);
          setExtraPickSlugs([]);
          setMatchedCards([]);
          lastRecordedRoundRef.current = "";
          stopOcr();
        }
        lastGameTimeRef.current = data.game_time;
        setPlayerData(data);
        const slug = champNameToSlug(data.champion);
        if (slug !== championSlug) {
          ocrSelectionCompletedRef.current = true;
          setChampionSlug(slug);
          lastAugmentLevelRef.current = 0;
          setPickedAugments([]);
          setExtraPickSlugs([]);
          stopOcr();
        }

        const augmentLevel = [...AUGMENT_LEVELS]
          .reverse()
          .find((threshold) =>
            data.level >= threshold && threshold > lastAugmentLevelRef.current
          );

        const shouldShowSelection = augmentLevel !== undefined;

        if (shouldShowSelection) {
          ocrSelectionCompletedRef.current = false;
          lastAugmentLevelRef.current = augmentLevel;
          updatePhase("augment_selection");
          if (leagueIsFocused) startOcr();
        } else if (phaseRef.current === "augment_selection") {
          if (ocrSelectionCompletedRef.current) {
            updatePhase("in_game");
            stopOcr();
            return;
          }

          const doneSelecting = shouldEndAugmentSelectionForLevel({
            playerLevel: data.level,
            lastAugmentLevel: lastAugmentLevelRef.current,
          });
          if (doneSelecting) {
            ocrSelectionCompletedRef.current = true;
            updatePhase("in_game");
            stopOcr();
          } else if (leagueIsFocused) {
            startOcr();
          }
        } else {
          updatePhase("in_game");
        }
        return;
      }
    } catch {
      // Live Client API not available
    }

    try {
      const clientFound = await invoke<boolean>("detect_league_client");
      if (clientFound) {
        clearGameOnlyState("client_found");
      } else {
        clearGameOnlyState("idle");
      }
    } catch {
      clearGameOnlyState("idle");
    }
  }, [
    champNameToSlug,
    championSlug,
    clearGameOnlyState,
    collectorEnabled,
    leagueFocused,
    startOcr,
    stopOcr,
    updatePhase,
  ]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat) return;
      if (event.key.toLowerCase() === "c" && memberEnabled) {
        setCoachOpen((open) => !open);
        return;
      }
      if (event.key === "Escape") {
        setCoachOpen(false);
        return;
      }
      const regionIndex = Number(event.key) - 1;
      if (
        !memberEnabled ||
        phase !== "augment_selection" ||
        !isCompleteThreeCardOffer(matchedCards) ||
        !Number.isInteger(regionIndex) ||
        regionIndex < 0 ||
        regionIndex > 2
      ) {
        return;
      }
      const offered = [...matchedCards]
        .sort((left, right) => left.regionIndex - right.regionIndex)
        .map((card) => card.augment.slug);
      setPickedAugments((current) =>
        confirmPickedAugment(current, offered, regionIndex),
      );
      const selectedAugmentSlug = offered[regionIndex];
      if (selectedAugmentSlug && currentRound && currentRound.round >= EXTRA_AUGMENT_ROUND) {
        // the pick on extra screen N replaces any earlier pick logged for that screen
        const extraIndex = currentRound.round - EXTRA_AUGMENT_ROUND;
        setExtraPickSlugs((current) => [...current.slice(0, extraIndex), selectedAugmentSlug]);
      }
      if (selectedAugmentSlug && currentRound) {
        void invoke("confirm_contributor_round_selection", {
          round: currentRound.round,
          selectedAugmentSlug,
        });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [currentRound, matchedCards, memberEnabled, phase]);

  useEffect(() => {
    const intervalId = setInterval(() => {
      void poll();
    }, 1500);
    const initialPollId = setTimeout(() => {
      void poll();
    }, 0);
    return () => {
      clearInterval(intervalId);
      clearTimeout(initialPollId);
    };
  }, [poll]);

  // Cleanup OCR on unmount
  useEffect(() => {
    return () => {
      ocrActiveRef.current = false;
      ocrRunIdRef.current += 1;
      if (ocrTimeoutRef.current) clearTimeout(ocrTimeoutRef.current);
    };
  }, []);

  // ─── Render ───
  const ocrStatusMessage = userFacingOcrStatus(ocrAvailability);
  const visibility = selectOverlayVisibility({
    overlayEnabled: appSettings?.overlay_enabled ?? null,
    detection,
    localPhase: phase,
  });
  const badgePositions = useMemo(() => {
    if (!calibration) {
      return BADGE_ANCHORS.map((anchor) => ({
        left: `${anchor.x * 100}%`,
        top: `${anchor.y * 100}%`,
      }));
    }

    return BADGE_ANCHORS.map((anchor) =>
      cssPointFromNormalizedAnchor(
        anchor,
        calibration.viewport,
        calibration.monitor.scaleFactor,
      ),
    );
  }, [calibration]);

  return (
    <div className="overlay-root">
      {visibility.calibration && (calibration || calibrationError) && (
        <div className="calibration-panel">
          <div className="calibration-title">Calibration</div>
          {calibration ? (
            <>
              <div>Mode: {calibration.mode}</div>
              <div>
                Monitor: {calibration.monitor.x},{calibration.monitor.y}{" "}
                {calibration.monitor.width}x{calibration.monitor.height}
              </div>
              <div>
                League: {calibration.gameWindow
                  ? `${calibration.gameWindow.x},${calibration.gameWindow.y} ${calibration.gameWindow.width}x${calibration.gameWindow.height}`
                  : "not detected"}
              </div>
              <div>Scale: {calibration.monitor.scaleFactor.toFixed(2)}</div>
              <div>
                Viewport: {calibration.viewport.x},{calibration.viewport.y}{" "}
                {calibration.viewport.width}x{calibration.viewport.height}
              </div>
              {calibration.warnings.map((warning) => (
                <div className="calibration-warning" key={warning}>{warning}</div>
              ))}
            </>
          ) : (
            <div className="calibration-warning">{calibrationError}</div>
          )}
        </div>
      )}

      {/* Status dot — always rendered while the collector is enabled */}
      {collectorEnabled && visibility.statusDot && (
        <div className={`status-dot status-${statusDotTone(phase)}`} />
      )}

      {/* Badges overlaid on augment cards during selection */}
      {visibility.badges &&
        memberEnabled &&
        phase === "augment_selection" &&
        isCompleteThreeCardOffer(matchedCards) &&
        leagueFocused &&
        decisionResult && (
        <>
          {matchedCards.map((card) => {
            const pos = badgePositions[card.regionIndex];
            if (!pos) return null;
            const candidate = decisionResult.candidates.find(
              (entry) => entry.augmentSlug === card.augment.slug,
            );
            if (!candidate) return null;
            const grade = GRADE_TOKENS[candidate.grade];
            return (
              <div
                className={`badge badge-grade-${candidate.grade}`}
                key={card.augment.slug}
                style={{ left: pos.left, top: pos.top, "--g": grade.color } as CSSProperties}
              >
                {card.augment.lifecycle === "added" && (
                  <span className="badge-new">NEW</span>
                )}
                <span className="badge-label">{mode}</span>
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
        </>
      )}

      {/* Minimal HUD when in-game but not selecting */}
      {visibility.hud && memberEnabled && phase === "in_game" && championSlug && leagueFocused && (
        <div className="hud">
          <span className="champion-tag">
            {playerData?.champion ?? championSlug}
          </span>
          <span className="hud-level">
            Lv.{playerData?.level ?? "?"}
            {currentRound && ` · R${currentRound.round}`}
          </span>
        </div>
      )}

      {/* Diagnostics — outside a game only. Idle / client-found status now lives
          in the main window. */}
      {visibility.diagnostics && collectorEnabled && dataError && (
        <div className="idle-panel">Overlay data failed to load: {dataError}</div>
      )}
      {visibility.diagnostics && collectorEnabled && ocrStatusMessage && (
        <div className="idle-panel">{ocrStatusMessage}</div>
      )}
      {visibility.diagnostics && collectorEnabled && memberSnapshot?.error && (
        <div className="member-error">Member coach unavailable: {memberSnapshot.error}</div>
      )}

      <CoachPanel
        open={visibility.coach && memberEnabled && coachOpen}
        result={decisionResult}
        mode={mode}
        onModeChange={setMode}
      />
      <CollectorOverlayController onStatus={setCollectorStatus} />
    </div>
  );
}

export default App;
