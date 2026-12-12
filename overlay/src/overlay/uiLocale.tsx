import { createContext, useContext, type ReactNode } from "react";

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
