import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { describeCatalogSource, describeStatsProvider, getStatsProvider, providerMessageKey } from "@/lib/data/stats-provider";
import { getCatalogStatsProvider } from "@/lib/data/catalog-provider";
import { routing } from "@/i18n/routing";

const ROOT = process.cwd();
const LOCALES = routing.locales;
const messages = (l: string) => JSON.parse(readFileSync(path.join(ROOT, "messages", `${l}.json`), "utf-8"));
const feed = (provider: string | undefined) => ({ provenance: provider === undefined ? {} : { provider } });
const build = (status: string | undefined) => ({ semantics: status ? { "augments[].winRate": { status } } : {} });

describe("describeStatsProvider", () => {
  it("maps ARAMGG with champion-specific per-champion augment WR", () => {
    expect(describeStatsProvider(feed("aramgg"), build("champion-specific"))).toEqual({
      id: "aramgg",
      name: "ARAMGG",
      url: "https://aramgg.com",
      perChampionAugmentWr: "champion-specific",
    });
  });

  it("maps ARAMKit with champion-specific per-champion augment WR", () => {
    expect(describeStatsProvider(feed("aramkit"), build("champion-specific"))).toEqual({
      id: "aramkit",
      name: "ARAMKit",
      url: "https://aramkit.com",
      perChampionAugmentWr: "champion-specific",
    });
    expect(describeCatalogSource("https://aramkit.com").id).toBe("aramkit");
  });

  it("maps the legacy scrape with global-copy semantics", () => {
    expect(describeStatsProvider(feed("arammayhem.com"), build("global-copy"))).toEqual({
      id: "arammayhem",
      name: "arammayhem.com",
      url: "https://arammayhem.com",
      perChampionAugmentWr: "global-copy",
    });
  });

  it("never invents a provider: missing, unrecognised or malformed feeds are unknown", () => {
    for (const f of [null, undefined, {}, feed(undefined), feed("somewhere-else"), feed("")]) {
      expect(describeStatsProvider(f, build("champion-specific")).id).toBe("unknown");
    }
  });

  it("treats mixed / unrecognised / missing semantics as unknown", () => {
    for (const s of ["mixed", "unknown", "weird", undefined]) {
      expect(describeStatsProvider(feed("aramgg"), build(s)).perChampionAugmentWr).toBe("unknown");
    }
    expect(describeStatsProvider(feed("aramgg"), null).perChampionAugmentWr).toBe("unknown");
  });

  it("maps our own game counts (the own-data gap lane) with champion-specific per-champion augment WR", () => {
    expect(describeStatsProvider(feed("wasfun"), build("champion-specific"))).toEqual({
      id: "wasfun",
      name: "wasfun.lol",
      url: "https://wasfun.lol",
      perChampionAugmentWr: "champion-specific",
    });
    expect(providerMessageKey("lead", describeStatsProvider(feed("wasfun"), null))).toBe("lead_wasfun");
    expect(describeCatalogSource("https://wasfun.lol").id).toBe("wasfun");
  });

  it("selects a provider-specific message key; unknown falls back to the legacy variant", () => {
    expect(providerMessageKey("sources_p", describeStatsProvider(feed("aramgg"), null))).toBe("sources_p_aramgg");
    expect(providerMessageKey("sources_p", describeStatsProvider(feed("aramkit"), null))).toBe("sources_p_aramkit");
    expect(providerMessageKey("sources_p", describeStatsProvider(feed("arammayhem.com"), null))).toBe("sources_p_arammayhem");
    expect(providerMessageKey("sources_p", describeStatsProvider(null, null))).toBe("sources_p_arammayhem");
  });
});

/** namespace.key families whose wording depends on the promoted statistics provider */
export const PROVIDER_KEYS: Array<[string, string]> = [
  ["common", "dataSource"],
  ["contact", "dataBody"],
  ["about", "dataBody"],
  ["method", "sources_p"],
  ["method", "provenance"],
  ["augList", "lead"],
  ["planMeter", "footnote"],
  ["memberPage", "faqDataA"],
  ["home", "lead"],
  ["tierList", "lead"],
];

describe("statistics copy follows the promoted provider", () => {
  for (const locale of LOCALES) {
    const m = messages(locale);

    it(`${locale}: provider-dependent keys exist only as _aramkit, _aramhex, _wasfun, _aramgg and _arammayhem variants`, () => {
      for (const [ns, key] of PROVIDER_KEYS) {
        expect(m[ns][key], `${locale} ${ns}.${key} must not exist un-variant`).toBeUndefined();
        expect(typeof m[ns][`${key}_aramkit`], `${locale} ${ns}.${key}_aramkit`).toBe("string");
        expect(typeof m[ns][`${key}_aramhex`], `${locale} ${ns}.${key}_aramhex`).toBe("string");
        expect(typeof m[ns][`${key}_wasfun`], `${locale} ${ns}.${key}_wasfun`).toBe("string");
        expect(typeof m[ns][`${key}_aramgg`], `${locale} ${ns}.${key}_aramgg`).toBe("string");
        expect(typeof m[ns][`${key}_arammayhem`], `${locale} ${ns}.${key}_arammayhem`).toBe("string");
      }
    });

    it(`${locale}: each variant names its own provider and never the other`, () => {
      for (const [ns, key] of PROVIDER_KEYS) {
        const legacy = m[ns][`${key}_arammayhem`];
        const gg = m[ns][`${key}_aramgg`];
        expect(legacy, `${ns}.${key}_arammayhem`).toMatch(/arammayhem/i);
        expect(legacy, `${ns}.${key}_arammayhem`).not.toMatch(/aramgg|tencent|騰訊|腾讯|テンセント|텐센트/i);
        expect(gg, `${ns}.${key}_aramgg`).toMatch(/ARAMGG/);
        expect(gg, `${ns}.${key}_aramgg`).not.toMatch(/arammayhem|aramkit|aramhex|wasfun/i);
        const hex = m[ns][`${key}_aramhex`];
        expect(hex, `${ns}.${key}_aramhex`).toMatch(/AramHex/);
        expect(hex, `${ns}.${key}_aramhex`).not.toMatch(/arammayhem|aramgg|aramkit|wasfun|tencent|騰訊|腾讯|テンセント|텐센트/i);
        const kit = m[ns][`${key}_aramkit`];
        expect(kit, `${ns}.${key}_aramkit`).toMatch(/ARAMKit/);
        expect(kit, `${ns}.${key}_aramkit`).not.toMatch(/arammayhem|aramgg|aramhex|wasfun|tencent|騰訊|腾讯|テンセント|텐센트/i);
        // our own games come from many servers: the copy names wasfun.lol and never another provider or a China-only sample
        const own = m[ns][`${key}_wasfun`];
        expect(own, `${ns}.${key}_wasfun`).toMatch(/wasfun\.lol/);
        expect(own, `${ns}.${key}_wasfun`).not.toMatch(/arammayhem|aramgg|aramkit|aramhex|tencent|騰訊|腾讯|テンセント|텐센트|國服|国服/i);
      }
    });

    it(`${locale}: arammayhem appears nowhere outside the legacy variants`, () => {
      const allowed = new Set(PROVIDER_KEYS.map(([ns, key]) => `${ns}.${key}_arammayhem`));
      const offenders: string[] = [];
      const walk = (prefix: string, v: unknown) => {
        if (typeof v === "string") {
          if (/arammayhem/i.test(v) && !allowed.has(prefix)) offenders.push(prefix);
        } else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(`${prefix}.${k}`, x);
      };
      for (const [ns, body] of Object.entries(m)) walk(ns, body);
      expect(offenders).toEqual([]);
    });

    it(`${locale}: the per-champion augment WR claim is injected by semantics`, () => {
      expect(m.planMeter.footnote_aramgg).toContain("{wrNote}");
      expect(m.planMeter.footnote_aramkit).toContain("{wrNote}");
      expect(m.planMeter.footnote_aramhex).toContain("{wrNote}");
      expect(m.planMeter.footnote_wasfun).toContain("{wrNote}");
      expect(m.planMeter.footnote_arammayhem).toContain("{wrNote}");
      expect(typeof m.planMeter.wrNote_globalCopy).toBe("string");
      expect(m.planMeter.wrNote_championSpecific).toContain("{source}");
      for (const k of ["footnote_aramkit", "footnote_aramhex", "footnote_wasfun", "footnote_aramgg", "footnote_arammayhem", "wrNote_championSpecific"]) {
        expect(m.planMeter[k], k).not.toMatch(/(copy of the global|複製|复制|複製|복사)/i);
      }
    });
  }
});

describe("shared chrome names the provider from the public catalog", () => {
  it("the Footer never reads the internal feeds (they would trace into every route)", () => {
    const footer = readFileSync(path.join(process.cwd(), "src/components/ui/Footer.tsx"), "utf-8");
    expect(footer).not.toMatch(/stats-provider"/);
    expect(footer).toMatch(/getCatalogStatsProvider/);
  });

  it("the public catalog's provider is the feeds' provider", () => {
    expect(getCatalogStatsProvider().id).toBe(getStatsProvider().id);
    expect(describeCatalogSource("https://aramgg.com").id).toBe("aramgg");
    expect(describeCatalogSource("https://github.com/czgreat/aramhex-data").id).toBe("aramhex");
    // only that repository: another GitHub URL names no provider
    expect(describeCatalogSource("https://github.com/someone/else").id).toBe("unknown");
    expect(describeCatalogSource("https://arammayhem.com").id).toBe("arammayhem");
    expect(describeCatalogSource(undefined).id).toBe("unknown");
  });
});
