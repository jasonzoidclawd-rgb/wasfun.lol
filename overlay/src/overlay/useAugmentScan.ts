import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { matchAugmentFrame, type MatchedAugmentCard } from "../augmentSelection";
import { ocrAvailabilityFromError } from "../ocrAvailability";
import { matchAugmentName } from "../scoring/offer-lookup";
import type { OverlayAugmentLookup } from "../scoring/offer-lookup";
import { useLatest } from "./hooks";
import {
  EMPTY_TRACKER,
  ERROR_INTERVAL_MS,
  offerConfirmed,
  offerKey,
  offerSlots,
  partialOfferSlots,
  scanDelay,
  trackOffer,
  unmatchedRegions,
  type OfferTracker,
} from "./offer";
import type { DetectedAugment } from "./types";

export interface ScanFrame {
  read: DetectedAugment[];
  matched: string[];
}

export interface AugmentScan {
  /**
   * The cards of the offer on screen, once it is confirmed; else empty. Three,
   * or two when the third card's name matched no augment.
   */
  cards: MatchedAugmentCard[];
  /** The slot of that unmatched third card, or null. */
  unknownRegion: number | null;
  /** What the latest pass read and matched, kept only for the diagnostics panel. */
  lastFrame: ScanFrame | null;
  /** The system reported that text recognition cannot run on this PC. */
  ocrBlocked: boolean;
}

interface ScanOptions {
  /** Look at the screen at all: right game, League in front, an augment due. */
  enabled: boolean;
  nameLookup: OverlayAugmentLookup | null;
  knownNames: string[];
  /** Keep `lastFrame` up to date. */
  captureFrames: boolean;
  /** A confirmed offer has gone from the screen: the pick was made. */
  onOfferDone: () => void;
}

const sameOffer = (a: MatchedAugmentCard[], b: MatchedAugmentCard[]) =>
  a.length === b.length && a.every((card, i) => card.augment.slug === b[i].augment.slug);

/**
 * Reads the three card names from the screen while an augment pick may be up.
 * The backend crops the game's card-name boxes and runs the system OCR; this
 * loop matches the text to augments and decides when an offer is really there.
 */
export function useAugmentScan(options: ScanOptions): AugmentScan {
  const { enabled, nameLookup, knownNames } = options;
  const [cards, setCards] = useState<MatchedAugmentCard[]>([]);
  const [unknownRegion, setUnknownRegion] = useState<number | null>(null);
  const [lastFrame, setLastFrame] = useState<ScanFrame | null>(null);
  const [ocrBlocked, setOcrBlocked] = useState(false);
  const captureFrames = useLatest(options.captureFrames);
  const onOfferDone = useLatest(options.onOfferDone);

  useEffect(() => {
    if (!enabled || !nameLookup) return;

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let tracker: OfferTracker = EMPTY_TRACKER;
    let shown: MatchedAugmentCard[] = [];

    const pass = async () => {
      let delay = scanDelay(tracker);
      try {
        const read = await invoke<DetectedAugment[]>("detect_augment_names", { knownNames });
        if (cancelled) return;
        setOcrBlocked(false);

        const matched = matchAugmentFrame(read, nameLookup, matchAugmentName);
        const unmatched = unmatchedRegions(read, matched);
        const wasConfirmed = offerConfirmed(tracker);
        tracker = trackOffer(tracker, matched, unmatched);

        // A confirmed offer stays up through a dropout frame or a partial read
        // it absorbed; anything else that is not confirmed shows nothing.
        let next = shown;
        const frameSlots = offerSlots(matched) ?? partialOfferSlots(matched, unmatched);
        if (frameSlots && offerKey(frameSlots) === tracker.key) {
          next = offerConfirmed(tracker) ? matched : [];
        } else if (!offerConfirmed(tracker)) {
          next = [];
        }
        if (!sameOffer(next, shown)) {
          shown = next;
          setCards(next);
          const unknown = next.length === 2 ? tracker.slots.indexOf(null) : -1;
          setUnknownRegion(unknown < 0 ? null : unknown);
        }

        if (captureFrames.current) {
          setLastFrame({ read, matched: matched.map((card) => card.augment.slug) });
        }
        if (wasConfirmed && tracker.key === null) onOfferDone.current();
        delay = scanDelay(tracker);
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
    };
  }, [enabled, nameLookup, knownNames, captureFrames, onOfferDone]);

  return { cards, unknownRegion, lastFrame, ocrBlocked };
}
