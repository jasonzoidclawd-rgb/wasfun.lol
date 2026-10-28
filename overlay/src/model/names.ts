// The names the data carries for one champion or augment, one field per
// language the site covers. `name` is English. Pure.

/** The data's suffix for each language, in the order the fields are read. */
export const NAME_LANGUAGES = [
  "zh_TW",
  "zh_CN",
  "ja",
  "ko",
  "es",
  "pt_BR",
  "de",
  "fr",
  "ru",
  "vi",
  "tr",
  "pl",
] as const;

export type NameLanguage = (typeof NAME_LANGUAGES)[number];
export type NameField = "name" | `name_${NameLanguage}`;

/** The optional per-language fields of a row, such as `name_de`. */
export type LocalizedNames = Partial<Record<Exclude<NameField, "name">, string>>;

export const NAME_FIELDS: readonly NameField[] = [
  "name",
  ...NAME_LANGUAGES.map((language) => `name_${language}` as const),
];

/** A site locale code (`pt-BR`) as the data's field suffix (`pt_BR`). */
export const nameLanguageOf = (code: string): NameLanguage | null => {
  const suffix = code.replace("-", "_");
  return (NAME_LANGUAGES as readonly string[]).includes(suffix) ? (suffix as NameLanguage) : null;
};

/** The row's name in the language of site locale `code`, English when the data has none for it. */
export function displayName(row: { name: string } & LocalizedNames, code: string): string {
  const language = nameLanguageOf(code);
  return (language && row[`name_${language}`]) || row.name;
}

/** Every name a row has, in every language, without repeats. */
export function allNames(row: { name: string } & LocalizedNames): string[] {
  return [...new Set(NAME_FIELDS.map((field) => row[field]).filter((name): name is string => Boolean(name)))];
}

/** The languages written in their own script, whose names the recognizer's script filter tells apart. */
const OWN_SCRIPT: readonly NameLanguage[] = ["zh_TW", "zh_CN", "ja", "ko"];

/**
 * The names to expect on cards in the client's language: English and that
 * language's own for the ones written in Latin or Cyrillic letters, where the
 * recognizer's script filter cannot tell one language from another. Every name
 * for the others (it narrows them by script) and when the language is not known.
 */
export function namesFor(row: { name: string } & LocalizedNames, code: string | null): string[] {
  if (code === "en") return [row.name];
  const language = code === null ? null : nameLanguageOf(code);
  if (language === null || OWN_SCRIPT.includes(language)) return allNames(row);
  return [...new Set([row.name, row[`name_${language}`]].filter((name): name is string => Boolean(name)))];
}
