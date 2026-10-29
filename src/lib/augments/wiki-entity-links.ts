import { readAugmentsFile, readChampionsFile, readItemsFile } from "@/lib/data/read-public-file";
import { localizedName, type LocalizedNameRecord } from "@/lib/i18n/localized-name";
import { itemIdentifier, mayhemCatalog, type ItemsFile } from "@/lib/items/catalog";
import type { EntityLink } from "@/lib/augments/wiki-entities";

type Named = LocalizedNameRecord & { slug?: string | null; icon?: string | null };

// one array per locale for the life of the process, so wikiMatcher's cache holds
const byLocale = new Map<string, Promise<EntityLink[]>>();

// a one- or two-letter Latin name ("Vi") is too easy to hit inside ordinary text
const tooShort = (name: string) => name.length < (/^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(name) ? 2 : 3);

/** Champions, Mayhem items and augments by their display name in `locale`, for wiki-style links. */
export function entityLinks(locale: string): Promise<EntityLink[]> {
  let pending = byLocale.get(locale);
  if (!pending) {
    pending = (async () => {
      const [{ champions }, items, { augments }] = await Promise.all([
        readChampionsFile<{ champions: Named[] }>(),
        readItemsFile<ItemsFile>(),
        readAugmentsFile<{ augments: Named[] }>(),
      ]);
      const out: EntityLink[] = [];
      const add = (kind: EntityLink["kind"], row: Named, href: string | null) => {
        const name = localizedName(row, locale);
        if (href && name && !tooShort(name)) out.push({ kind, name, href, icon: row.icon ?? null });
      };
      for (const c of champions) add("champion", c, c.slug ? `/champions/${c.slug}` : null);
      const { exclusive, items: shop } = mayhemCatalog(items);
      for (const i of [...exclusive, ...shop]) {
        const ident = itemIdentifier(i);
        add("item", i as Named, ident ? `/items/${ident}` : null);
      }
      for (const a of augments) add("augment", a, a.slug ? `/augments/${a.slug}` : null);
      return out;
    })();
    byLocale.set(locale, pending);
  }
  return pending;
}
