import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { matchAugmentFrame, type MatchedAugmentCard } from "../augmentSelection";
import { ocrAvailabilityFromError } from "../ocrAvailability";
import { matchAugmentName, normalizeAugmentNameForLookup } from "../scoring/offer-lookup";
import type { OverlayAugmentLookup } from "../scoring/offer-lookup";
import { useLatest } from "./hooks";
import { nextReadToLog, offerReadEntry } from "./readLog";
import {
  CLOSED_PICK,
  EMPTY_TRACKER,
  ERROR_INTERVAL_MS,
  OTHER_SCREEN_FRAMES,
  cleanRead,
  nameLengthsBySlug,
  nextShownSlots,
  offerConfirmed,
  offerKey,
  offerSlots,
  partialOfferSlots,
  scanDelay,
  trackOffer,
  trackOtherScreen,
  trackPickScreen,
  unmatchedRegions,
  type OfferTracker,
  type PickLatency,
  type PickScreen,
} from "./offer";
import type { DetectedAugment, PickScreenScan, ScanStages } from "./types";

export interface ScanFrame {
  read: DetectedAugment[];
  matched: string[];
  /** Where the time of that look went in the backend. */
  stages: ScanStages;
  /** That look from the page: sending the command to the cards matched. */
  lookMs: number;
}

/** Whether a read has a name in it, as opposed to nothing or a stray mark. */
const hasText = (read: DetectedAugment[]) =>
  read.some((entry) => entry.text.replace(/\s/g, "").length >= 2);

export interface AugmentScan {
  /**
   * The cards of the offer on screen, once it is confirmed; else empty. All of
   * them, or all but one when that card's name matched no augment.
   */
  cards: MatchedAugmentCard[];
  /** How many cards that offer has: 3, or 4 when the game offers four (the last offer's, until the next). */
  cardCount: number;
  /** When `cards` last changed, in ms since the epoch; 0 before any did. */
  cardsAt: number;
  /** The slot of that unmatched third card, or null. */
  unknownRegion: number | null;
  /** What the latest pass read and matched, kept only for the diagnostics panel. */
  lastFrame: ScanFrame | null;
  /** The system reported that text recognition cannot run on this PC. */
  ocrBlocked: boolean;
  /** A pick screen (augments, ability upgrades, stat anvil) is up. */
  pickOpen: boolean;
  /** How fast the badges followed the button on the last pick that showed them. */
  latency: PickLatency | null;
}

interface ScanOptions {
  /** Look at the screen at all: right game, League in front. */
  enabled: boolean;
  nameLookup: OverlayAugmentLookup | null;
  knownNames: string[];
  /** Keep `lastFrame` up to date. */
  captureFrames: boolean;
}

const sameOffer = (a: MatchedAugmentCard[], b: MatchedAugmentCard[]) =>
  a.length === b.length && a.every((card, i) => card.augment.slug === b[i].augment.slug);

/**
 * Watches for the blue button the game shows under the cards of every pick,
 * and reads the three card names while that pick is up. The backend checks the
 * button and, when asked, crops the card-name boxes and runs the system OCR;
 * this loop matches the text to augments and decides when an offer is really
 * there. When the pick is over it drops everything and waits for the next one.
 */
export function useAugmentScan(options: ScanOptions): AugmentScan {
  const { enabled, nameLookup, knownNames } = options;
  const [cards, setCards] = useState<MatchedAugmentCard[]>([]);
  // When `cards` last changed (ms); the clock is read where the frame arrives, not while drawing.
  const [cardsAt, setCardsAt] = useState(0);
  const [cardCount, setCardCount] = useState(3);
  const [unknownRegion, setUnknownRegion] = useState<number | null>(null);
  const [lastFrame, setLastFrame] = useState<ScanFrame | null>(null);
  const [ocrBlocked, setOcrBlocked] = useState(false);
  const [pickOpen, setPickOpen] = useState(false);
  const [latency, setLatency] = useState<PickLatency | null>(null);
  const captureFrames = useLatest(options.captureFrames);

  // The names the reader should expect go to the backend once, not with every look.
  useEffect(() => {
    invoke("set_ocr_words", { names: knownNames }).catch(() => {});
  }, [knownNames]);

  useEffect(() => {
    if (!enabled || !nameLookup) return;

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let tracker: OfferTracker = EMPTY_TRACKER;
    let pick: PickScreen = CLOSED_PICK;
    let shown: MatchedAugmentCard[] = [];
    // The augment badged in each card slot (null: none there), or null for no offer.
    let shownSlots: ReadonlyArray<string | null> | null = null;
    const nameLengths = nameLengthsBySlug(nameLookup);
    // Start of the latest look that found no pick; the button came up after it.
    let lastClosedLook: number | null = null;
    // While a pick waits for its badges: when the button can first have shown.
    let pickSince: number | null = null;
    // Of that pick: looks made so far, and when the first look that read any card text began.
    let looks = 0;
    let firstTextAt: number | null = null;
    let openedAt = 0;
    // Looks in a row at another screen (a stat anvil) while an offer is shown.
    let otherLooks = 0;
    // The last look written to the local read log (offer_reads.rs).
    let lastLoggedRead: string | null = null;
    const nextDelay = () => scanDelay(pick, shown.length > 0, performance.now() - openedAt);

    const pass = async () => {
      let delay = nextDelay();
      const started = performance.now();
      try {
        // While a pick is up the cards are read even when a tooltip covers the button.
        const scan = await invoke<PickScreenScan>("scan_pick_screen", { readCards: pick.open });
        if (cancelled) return;
        const received = performance.now();
        setOcrBlocked(false);

        const read = scan.cards;
        const onScreen = scan.card_count === 4 ? 4 : 3;
        const matched = matchAugmentFrame(read, nameLookup, matchAugmentName);
        const unmatched = unmatchedRegions(read, matched, onScreen);
        otherLooks = trackOtherScreen(otherLooks, shownSlots !== null, matched.length, unmatched.length, onScreen);
        if (otherLooks >= OTHER_SCREEN_FRAMES) {
          // The augment screen gave way to another (a stat anvil) under the
          // same button: end it, so its badges come down and it counts as
          // picked. The next look opens a pick for the screen now up.
          otherLooks = 0;
          pick = CLOSED_PICK;
          setPickOpen(false);
          lastClosedLook = started;
          pickSince = null;
          tracker = EMPTY_TRACKER;
          shownSlots = null;
          shown = [];
          setCards([]);
          setCardsAt(Date.now());
          setUnknownRegion(null);
          timer = setTimeout(pass, nextDelay());
          return;
        }
        const wasOpen = pick.open;
        pick = trackPickScreen(pick, scan.button, matched.length > 0);
        setPickOpen(pick.open);
        if (!pick.open) {
          lastClosedLook = started;
          pickSince = null;
        } else if (!wasOpen) {
          pickSince = lastClosedLook ?? started;
          openedAt = started;
          looks = 0;
          firstTextAt = null;
        }
        if (pick.open) {
          looks += 1;
          if (firstTextAt === null && hasText(read)) firstTextAt = started;
        }
        // The pick is over: forget its offer and wait for the next button.
        tracker = pick.open ? trackOffer(tracker, matched, unmatched, onScreen) : EMPTY_TRACKER;

        // The offer shown stays until the pick closes or a cleanly read reroll
        // replaces it; a tooltip over the cards changes nothing.
        const frameSlots = offerSlots(matched, onScreen) ?? partialOfferSlots(matched, unmatched, onScreen);
        const confirmed =
          frameSlots && offerKey(frameSlots) === tracker.key && offerConfirmed(tracker)
            ? frameSlots
            : null;
        const clean = matched
          .filter((card) =>
            cleanRead(normalizeAugmentNameForLookup(card.ocrText), card.augment.slug, nameLengths),
          )
          .map((card) => card.regionIndex);
        const slots = nextShownSlots(pick.open, shownSlots, confirmed, clean);
        let next = shown;
        if (!slots) next = [];
        else if (slots !== shownSlots) next = matched;
        shownSlots = slots;
        if (!sameOffer(next, shown)) {
          if (next.length && !shown.length && pickSince !== null) {
            const decidedAt = performance.now();
            setLatency({
              badgesMs: Math.round(decidedAt - pickSince),
              captureMs: scan.capture_ms,
              ocrMs: scan.ocr_ms,
              engineMs: scan.engine_ms,
              looks,
              firstTextMs: Math.round((firstTextAt ?? started) - pickSince),
              lookMs: Math.round(decidedAt - started),
              stages: scan.stages,
              ipcMs: Math.max(0, Math.round(received - started - scan.stages.total_ms)),
              matchMs: Math.round(decidedAt - received),
              decidedAt,
            });
            pickSince = null;
          }
          shown = next;
          if (next.length) setCardCount(onScreen);
          setCards(next);
          setCardsAt(Date.now());
          const unknown = slots ? slots.indexOf(null) : -1;
          setUnknownRegion(unknown < 0 ? null : unknown);
        }

        if (pick.open && hasText(read)) {
          const entry = offerReadEntry(read, matched, onScreen, tracker.key, shownSlots);
          const logged = nextReadToLog(entry, lastLoggedRead);
          if (logged) {
            lastLoggedRead = logged.key;
            invoke("log_offer_read", { entry }).catch(() => {});
          }
        }

        if (captureFrames.current) {
          setLastFrame({
            read,
            matched: matched.map((card) => card.augment.slug),
            stages: scan.stages,
            lookMs: Math.round(performance.now() - started),
          });
        }
        delay = nextDelay();
      } catch (error) {
        if (cancelled) return;
        if (ocrAvailabilityFromError(error)) setOcrBlocked(true);
        delay = ERROR_INTERVAL_MS;
      }
      if (!cancelled) timer = setTimeout(pass, delay);
    };
    timer = setTimeout(pass, 0);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      setCards((current) => (current.length ? [] : current));
      setUnknownRegion(null);
      setPickOpen(false);
    };
  }, [enabled, nameLookup, captureFrames]);

  return { cards, cardCount, cardsAt, unknownRegion, lastFrame, ocrBlocked, pickOpen, latency };
}
