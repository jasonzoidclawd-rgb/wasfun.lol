/**
 * Riot's localized augment text comes from the client stringtable as a
 * template, and CDragon does not resolve it for any language but English:
 *  - `@Haste@`, `@DamageAmp*100@`   value slots (numbers; Arena data values do
 *    not describe Mayhem, so they are never filled from our side);
 *  - `{{ Item_Keyword_OnHit }}`     keyword slots the client replaces with a
 *    localized game term; `{{SpellName}}` is filled per champion in-game;
 *  - `%i:scaleCooldown%`            inline icons with no text meaning.
 * English never shows these because public English text comes from the wiki.
 * Everything that renders a localized description goes through here so a
 * visitor sees a game term, a muted "?" or nothing, never the raw marker.
 */

export const VALUE_SLOT = /@[^@\s]+@/;
export const KEYWORD_SLOT = /\{\{\s*([A-Za-z0-9_]+)\s*\}\}/;
const ICON_SLOT = /%i:[^%\s]+%/g;
const ANY_SLOT = /(@[^@\s]+@|\{\{\s*[A-Za-z0-9_]+\s*\}\})/;
// a dropped icon can leave a space before punctuation or a double space behind
const SPACE_BEFORE_PUNCT = /\s+([.,;:!?。，、；：！？])/g;
const DOUBLE_SPACE = / {2,}/g;

/** stringtable keyword (lower-case) → message key under the `gameText` namespace */
export const KEYWORD_MESSAGE_KEYS: Readonly<Record<string, string>> = {
  item_keyword_onhit: "keywordOnHit",
};

/** stringtable keyword (lower-case) → localized label */
export type GameTextKeywords = Readonly<Record<string, string>>;

/** Build the keyword labels from a `gameText` translator. */
export function keywordLabels(t: (key: string) => string): GameTextKeywords {
  const labels: Record<string, string> = {};
  for (const [keyword, messageKey] of Object.entries(KEYWORD_MESSAGE_KEYS)) labels[keyword] = t(messageKey);
  return labels;
}

export function stripIconSlots(text: string): string {
  return text.replace(ICON_SLOT, "").replace(SPACE_BEFORE_PUNCT, "$1").replace(DOUBLE_SPACE, " ").trim();
}

/** Replace the keyword slots we have a label for; unknown ones stay for the slot renderer. */
export function resolveKeywordSlots(text: string, keywords: GameTextKeywords = {}): string {
  return text.replace(new RegExp(KEYWORD_SLOT.source, "g"), (match, name: string) => keywords[name.toLowerCase()] ?? match);
}

export type GameTextPart = { kind: "text"; value: string } | { kind: "slot"; value: string };

/** Icons dropped, known keywords resolved, every remaining slot isolated for the renderer. */
export function splitGameText(text: string, keywords: GameTextKeywords = {}): GameTextPart[] {
  const prepared = resolveKeywordSlots(stripIconSlots(text), keywords);
  return prepared
    .split(ANY_SLOT)
    .map((value, i): GameTextPart => (i % 2 === 1 ? { kind: "slot", value } : { kind: "text", value }))
    .filter((part) => part.value !== "");
}

/**
 * The value a description slot (`@Calc_Damage@`) was cross-checked to, from
 * the augment's `description_values` (scripts/export_public_catalog.py
 * publishes one only while two independent implementations agree on it).
 */
export function slotValue<V>(slot: string, values: Readonly<Record<string, V>> | null | undefined): V | null {
  if (!values || !slot.startsWith("@") || !slot.endsWith("@")) return null;
  const key = slot.slice(1, -1);
  return Object.prototype.hasOwnProperty.call(values, key) ? values[key] : null;
}

/** Plain-string form for places that cannot render markup (tooltips, meta, clips). */
export function plainGameText(text: string, keywords: GameTextKeywords = {}, placeholder = "?"): string {
  return splitGameText(text, keywords)
    .map((part) => (part.kind === "slot" ? placeholder : part.value))
    .join("");
}

/** Does the text still carry a slot the client would have filled with a number or a name? */
export function hasUnfilledValues(text: string, keywords: GameTextKeywords = {}): boolean {
  return VALUE_SLOT.test(text) || KEYWORD_SLOT.test(resolveKeywordSlots(text, keywords));
}
