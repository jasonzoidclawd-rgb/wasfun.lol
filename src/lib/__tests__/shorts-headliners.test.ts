import { describe, expect, it } from "vitest";
import {
  assessHeadliners,
  BAND_COLORS,
  buildHeadlinersStoryboard,
  MIN_BANDS,
  type HeadlinersFileLike,
} from "../../../scripts/shorts/headliners";
import { hasUnresolvedTokens } from "../../../scripts/shorts/facts";
import { checkShape, lintCopy, verifyFacts } from "../../../scripts/shorts/qa";
import { listCandidates, planCandidate, type DataContext } from "../../../scripts/shorts/formats";
import { LOCALES, type Locale } from "../../../scripts/shorts/storyboards";
import { buildPackage } from "../../../scripts/shorts/package";

const all = (en: string, zh = `${en} (zh)`) => ({ en, "zh-TW": zh, "zh-CN": zh, ja: zh, ko: zh });

const band = (id: string, title: string, rule: string, extra: object = {}) => ({
  id,
  title: all(title),
  rule: all(rule),
  details: all(`${rule} More.`),
  trackRewards: [],
  ...extra,
});

const file = (over: Partial<HeadlinersFileLike> = {}): HeadlinersFileLike => ({
  channel: "latest",
  fetchedAt: "2026-10-21T12:00:00Z",
  intro: all("Sing alongside a unique Headliner every match."),
  bands: [
    band("kda", "K/DA", "Collect all 4 Cards to gain an Augment!"),
    band("pentakill", "Pentakill", "Empower your Abilities!"),
    band("heartsteel", "HEARTSTEEL", "Some Augments are enhanced by the Band!"),
    band("true-damage", "True Damage", "Hype the crowd to be showered with Anvils!"),
    band("command-line", "Command Line", "Hacked Rerolls improve your Augments!"),
    band("cafe-cuties", "Cafe Cuties", "Healing Relics are empowered!"),
    band("space-groove", "Space Groove", "Boogie down on the Dance Floor!"),
    band("bee-band", "The Bee Band", "Grab the Honey, avoid the Bees!"),
  ],
  ...over,
});

const ctx = (headliners: HeadlinersFileLike | null): DataContext => ({
  augments: [],
  pbeEvents: [],
  patches: [],
  catalogs: { champions: [], augments: [], items: [] },
  headliners,
  messages: () => ({
    explainer: { rarity: {}, kitTag: {}, types: {}, cooldown: "Cooldown" },
    reword: { rarity: {}, augment: "Augment", item: "Item" },
    patch: { fields: {}, sections: {}, kinds: {} },
  }),
});

const plan = (f: HeadlinersFileLike, locale: Locale = "en") => {
  const assessed = assessHeadliners(f, locale);
  if (!assessed.ok) throw new Error(assessed.reasons.join());
  return buildHeadlinersStoryboard(assessed.facts, locale);
};

describe("assessHeadliners", () => {
  it("is ready with every band that has a name and a rule", () => {
    const result = assessHeadliners(file(), "en");
    if (!result.ok) throw new Error(result.reasons.join());
    expect(result.facts.bands).toHaveLength(8);
    expect(result.score).toBeGreaterThan(0);
  });

  it("is blocked without a file or with too few usable bands", () => {
    expect(assessHeadliners(null, "en")).toMatchObject({ ok: false });
    const few = file({ bands: file().bands.slice(0, MIN_BANDS - 1) });
    expect(assessHeadliners(few, "en")).toMatchObject({ ok: false });
  });

  it("skips a band without a rule and keeps the order of the client's own list", () => {
    const f = file();
    f.bands[1] = { ...f.bands[1], rule: {} };
    const result = assessHeadliners(f, "en");
    if (!result.ok) throw new Error(result.reasons.join());
    expect(result.facts.bands.map((b) => b.id)).not.toContain("pentakill");
    expect(result.facts.bands.map((b) => b.id)[0]).toBe("kda");
  });

  it("falls back to English text for a locale the file lacks, and says so", () => {
    const f = file();
    f.bands = f.bands.map((b) => ({ ...b, title: { en: String(b.title.en) }, rule: { en: String(b.rule.en) } }));
    const result = assessHeadliners(f, "ja");
    if (!result.ok) throw new Error(result.reasons.join());
    expect(result.facts.fallbackText).toBe(true);
    expect(result.facts.bands[0].title).toEqual({ text: "K/DA", field: "title.en" });
  });

  it("blocks text that still holds template debris", () => {
    const f = file();
    f.bands[0] = { ...f.bands[0], rule: all("Gain @Amount@ cards") };
    const result = assessHeadliners(f, "en");
    if (!result.ok) throw new Error(result.reasons.join());
    expect(result.facts.bands.map((b) => b.id)).not.toContain("kda");
    expect(hasUnresolvedTokens("Gain @Amount@ cards")).toBe(true);
  });
});

describe("buildHeadlinersStoryboard", () => {
  it("opens on a word-by-word hook, shows one card per band, a recap, then the closing card", () => {
    const sb = plan(file());
    const types = sb.scenes.map((s) => s.type);
    expect(types[0]).toBe("hook");
    expect(types.filter((t) => t === "band")).toHaveLength(8);
    expect(types[types.length - 2]).toBe("bands");
    expect(types[types.length - 1]).toBe("end");
  });

  it("keeps every cut on the half-second beat so a sound added in the app sits on the cuts", () => {
    for (const locale of LOCALES) {
      for (const scene of plan(file(), locale).scenes) expect((scene.dur * 2) % 1, `${locale} ${scene.type}`).toBe(0);
    }
  });

  it("passes the clip's own shape and copy rules in every language", () => {
    for (const locale of LOCALES) {
      const sb = plan(file(), locale);
      expect(checkShape(sb), locale).toEqual([]);
      expect(lintCopy(sb), locale).toEqual([]);
    }
  });

  it("counts the cards from the data and numbers them", () => {
    const sb = plan(file());
    const bands = sb.scenes.filter((s) => s.type === "band");
    expect(bands.map((s) => (s.type === "band" ? `${s.index}/${s.total}` : ""))).toEqual(["1/8", "2/8", "3/8", "4/8", "5/8", "6/8", "7/8", "8/8"]);
    const hook = sb.scenes[0];
    expect(hook.type === "hook" && hook.sub).toContain("8");
  });

  it("gives each known band its colour and every unknown band a stable one", () => {
    const sb = plan(file());
    const kda = sb.scenes.find((s) => s.type === "band");
    expect(kda?.type === "band" && kda.color).toBe(BAND_COLORS.kda);
    const f = file();
    f.bands = [...f.bands.slice(0, 7), band("brand-new", "Brand New", "A rule.")];
    const colour = (s: ReturnType<typeof plan>) => s.scenes.filter((x) => x.type === "band").map((x) => (x.type === "band" ? x.color : ""));
    expect(colour(plan(f))[7]).toMatch(/^#[0-9a-f]{6}$/i);
    expect(colour(plan(f))).toEqual(colour(plan(f)));
  });

  it("quotes every band's name and rule from the data file and the QA gate can re-check them", () => {
    const f = file();
    const sb = plan(f);
    expect(sb.facts?.length).toBe(16);
    expect(sb.facts?.[0]).toMatchObject({ source: { file: "public/data/headliners.json", key: "kda", field: "title.en" }, value: "K/DA" });
    expect(verifyFacts(sb, () => f)).toEqual([]);
    const changed = file();
    changed.bands[0] = { ...changed.bands[0], rule: all("A different rule") };
    expect(verifyFacts(sb, () => changed).some((x) => x.check === "facts")).toBe(true);
  });

  it("refuses a clip whose cards quote text with no facts attached", () => {
    const sb = plan(file());
    expect(verifyFacts({ ...sb, facts: [] }, () => file()).some((x) => x.severity === "error")).toBe(true);
  });

  it("never calls a preview live: a PBE file says PBE and not final, a live file does not", () => {
    const hookKicker = (s: ReturnType<typeof plan>) => (s.scenes[0].type === "hook" ? s.scenes[0].kicker : "");
    expect(hookKicker(plan(file({ channel: "pbe" })))).toMatch(/PBE/);
    expect(hookKicker(plan(file({ channel: "latest" })))).not.toMatch(/PBE/);
  });

  it("closes with the link, a comment question and the Riot disclaimer, and fades out to loop", () => {
    const end = plan(file()).scenes.at(-1);
    if (end?.type !== "end") throw new Error("no end card");
    expect(end.cta).toBe("wasfun.lol/headliners");
    expect(end.prompt).toBeTruthy();
    expect(end.loop).toBe(true);
    expect(end.disclaimer).toMatch(/Riot Games/);
  });

  it("never writes statistics, tiers or advice", () => {
    for (const locale of LOCALES) expect(lintCopy(plan(file(), locale))).toEqual([]);
  });
});

describe("headliner:all candidate", () => {
  it("plans through the shared interface with a posting package", () => {
    const result = planCandidate("headliner:all", "en", ctx(file()));
    if (!result.ok) throw new Error(result.reasons.join());
    expect(result.clip.storyboard.id).toBe("headliner:all");
    expect(result.clip.package).toMatchObject({ kind: "headliners", pagePath: "/headliners" });
    const pkg = buildPackage(result.clip.package, { baseUrl: "https://wasfun.lol" });
    expect(pkg.link).toBe("https://wasfun.lol/headliners");
    expect(pkg.platforms.youtube.title).toMatch(/Headliner/);
    expect(pkg.platforms.youtube.description).toContain("utm_campaign=headliners");
  });

  it("is listed as ready, or blocked with the reason when the file is missing", () => {
    const ready = listCandidates("en", ctx(file())).find((c) => c.id === "headliner:all");
    expect(ready).toMatchObject({ format: "headliners", ready: true });
    const blocked = listCandidates("en", ctx(null)).find((c) => c.id === "headliner:all");
    expect(blocked).toMatchObject({ ready: false });
    expect(blocked?.reasons.join()).toMatch(/headliners/i);
  });

  it("carries a package in every locale without banned words", () => {
    for (const locale of LOCALES) {
      const result = planCandidate("headliner:all", locale, ctx(file()));
      if (!result.ok) throw new Error(result.reasons.join());
      const pkg = buildPackage(result.clip.package, { baseUrl: "https://wasfun.lol" });
      expect(pkg.platforms.youtube.title.length, locale).toBeGreaterThan(5);
      expect(pkg.platforms.tiktok.caption, locale).not.toMatch(/win\s?rate|tier/i);
    }
  });
});
