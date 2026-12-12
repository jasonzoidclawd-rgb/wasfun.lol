import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

/**
 * The language the overlay writes its own words and numbers in: the League
 * client's when it is known, else the system's. A Korean client on a Mac set
 * to English reads Korean augment names, so its labels follow the client too
 * (visitor report 2026-12-12-2470a180). `gameLanguage` is the site locale code
 * get_card_reading answers (CardReading.game_language).
 */
export function uiLocaleOf(gameLanguage: string | null | undefined, systemTag: string): string {
  return gameLanguage || systemTag;
}

const GameLanguage = createContext<string | null>(null);

/** Hands the client's language, as get_card_reading reads it, to every label below. */
export function UiLocaleScope({ gameLanguage, children }: { gameLanguage: string | null; children: ReactNode }) {
  return <GameLanguage.Provider value={gameLanguage}>{children}</GameLanguage.Provider>;
}

/** The locale for the overlay's labels and numbers (uiLocaleOf); the system's outside a UiLocaleScope. */
export function useUiLocale(): string {
  return uiLocaleOf(useContext(GameLanguage), navigator.language);
}

/**
 * Whether the client's language is settled enough to write words the client
 * keeps (item set titles): once get_card_reading has answered, or after
 * `waitMs` without an answer (then the system's language is used). Writing
 * before that would rewrite the client's item set list a second time when the
 * answer comes.
 */
export function useLanguageSettled(answered: boolean, waitMs = 15_000): boolean {
  const [timedOut, setTimedOut] = useState(false);
  useEffect(() => {
    if (answered) return;
    const timer = setTimeout(() => setTimedOut(true), waitMs);
    return () => clearTimeout(timer);
  }, [answered, waitMs]);
  return answered || timedOut;
}
