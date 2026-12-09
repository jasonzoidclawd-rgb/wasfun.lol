const TAG_RE = /<[^>]+>/g;
// @Value@ placeholders and %i:icon% glyphs. A bare "%" after a placeholder
// ("@Crit*100@% damage") is a unit, not the start of an icon token.
const TOKEN_RE = /@[^@]+@%?|%i:[^%\s]+%/g;
// {{SpellName}} is filled in game with the chosen ability's name; a change
// line has no champion, so it names the slot. Any other {{Token}} is dropped.
const SPELL_NAME_RE = /\{\{\s*SpellName\s*\}\}/g;
const BRACE_TOKEN_RE = /\{\{\s*[A-Za-z0-9_]+\s*\}\}/g;

/** Turn CDragon markup/template strings into readable public change text. */
export function formatPbeValue(value: unknown): string {
  if (typeof value !== "string") return JSON.stringify(value) ?? "";
  return value
    .replace(/<br\s*\/?\s*>/gi, " ")
    .replace(TAG_RE, " ")
    .replace(TOKEN_RE, " ")
    .replace(SPELL_NAME_RE, "[ability]")
    .replace(BRACE_TOKEN_RE, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * The patch a PBE cycle is building. CDragon labels PBE by client version
 * ("pbe-cycle-16.21.8268295+…"); since 2025 the client major is the season
 * minus ten (client 15.x = patch 25.x, 16.x = 26.x), so 16.21 is patch 26.21.
 */
export function pbePatchVersion(label: string | null | undefined): string | null {
  const match = label?.match(/(?:^|[^\d.])(\d{2})\.(\d{1,2})\.\d+/);
  if (!match) return null;
  const major = Number(match[1]);
  if (major < 15) return null;
  return `${major + 10}.${Number(match[2])}`;
}
