import { describe, expect, it } from "vitest";
import { linkedHrefs, markWikiEntities, wikiMatcher, type EntityLink, type WikiPart } from "@/lib/augments/wiki-entities";
import { entityLinks } from "@/lib/augments/wiki-entity-links";

const stats = (parts: WikiPart[]) => parts.flatMap((p) => (p.kind === "stat" ? [`${p.stat}:${p.value}`] : []));
const links = (parts: WikiPart[]) => parts.flatMap((p) => (p.kind === "link" ? [p.link.href] : []));
const joined = (parts: WikiPart[]) => parts.map((p) => p.value).join("");

describe("wiki-style entities in augment effect text", () => {
  it("marks the stats of Draw Your Sword in English and keeps the text intact", () => {
    const text = "Become melee, modifying your attack range to 200. Additionally, gain 24% bonus attack damage, 20% bonus attack speed, 24% bonus health, 20% bonus movement speed, and 20% life steal.";
    const parts = markWikiEntities(text, wikiMatcher("en", []));
    expect(stats(parts)).toEqual(["range:attack range", "ad:attack damage", "as:attack speed", "health:health", "ms:movement speed", "lifesteal:life steal"]);
    expect(joined(parts)).toBe(text);
  });

  it("marks the same stats in the zh-TW wiki translation", () => {
    const text = "此外，獲得24%額外物攻、20%額外攻速、24%額外生命、20%額外跑速及20%普攻吸血。";
    expect(stats(markWikiEntities(text, wikiMatcher("zh-TW", [])))).toEqual(["ad:物攻", "as:攻速", "health:生命", "ms:跑速", "lifesteal:普攻吸血"]);
  });

  it("prefers the longer term: Turkish can çalma is life steal, not health", () => {
    expect(stats(markWikiEntities("%20 can çalma ve %24 ilave can kazanırsın.", wikiMatcher("tr", [])))).toEqual(["lifesteal:can çalma", "health:can"]);
  });

  it("matches names case-sensitively and only inside word boundaries", () => {
    const champs: EntityLink[] = [{ kind: "champion", name: "Vi", href: "/champions/vi", icon: null }];
    const m = wikiMatcher("vi", champs);
    expect(links(markWikiEntities("trong phạm vi 600 đơn vị", m))).toEqual([]);
    expect(links(markWikiEntities("Vi lao tới", m))).toEqual(["/champions/vi"]);
  });

  it("links in a translation only what the English text links", async () => {
    const en = wikiMatcher("en", await entityLinks("en"));
    const enParts = markWikiEntities("Gain Heartsteel's passive. Also gain 10% omnivamp.", en);
    expect(links(enParts).some((href) => href.startsWith("/items/"))).toBe(true);
    const allowed = linkedHrefs(markWikiEntities("Gain 10% omnivamp.", en));
    const vi = markWikiEntities("Nhận 10% Hút Máu Toàn Phần.", wikiMatcher("vi", await entityLinks("vi")), allowed);
    expect(links(vi)).toEqual([]);
    expect(stats(vi)).toEqual(["omnivamp:Hút Máu Toàn Phần"]);
  });
});
