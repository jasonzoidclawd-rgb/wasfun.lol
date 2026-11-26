import { describe, expect, it } from "vitest";
import {
  CHANNELS,
  arrivalsByPlatform,
  clicksByTarget,
  discordOf,
  discordSince,
  leadMonth,
  leadOf,
  linkTarget,
  readChannelsFile,
  referrerOf,
  youtubeOf,
  type LeadRun,
} from "./channels";

const row = (dims: string[], ...metrics: number[]) => ({
  dimensionValues: dims.map((value) => ({ value })),
  metricValues: metrics.map((value) => ({ value: String(value) })),
});

describe("site → channel clicks", () => {
  it("sends each channel's own links to that channel, the longer YouTube handle first", () => {
    expect(linkTarget("https://discord.gg/aW7hDuS264")).toBe("discord");
    expect(linkTarget("https://www.youtube.com/@wasfunlol_en")).toBe("youtube-en");
    expect(linkTarget("https://www.youtube.com/@wasfunlol")).toBe("youtube-zh");
    expect(linkTarget("https://www.youtube.com/@wasfunlol/shorts")).toBe("youtube-zh");
    expect(linkTarget("https://www.instagram.com/wasfun.lol/")).toBe("instagram");
    expect(linkTarget("https://x.com/wasfun_lol")).toBe("x");
    expect(linkTarget("https://ko-fi.com/wasfun")).toBe("donate");
  });

  it("ignores every other outbound link, including other Discord servers and YouTube channels", () => {
    expect(linkTarget("https://discord.gg/someoneelse")).toBeNull();
    expect(linkTarget("https://www.youtube.com/@aramcore")).toBeNull();
    expect(linkTarget("https://ko-fi.com.evil.example/x")).toBeNull();
    expect(linkTarget("https://x.com/wasfunlol")).toBeNull();
    expect(linkTarget("(not set)")).toBeNull();
  });

  it("sums GA4 linkUrl rows per channel", () => {
    expect(clicksByTarget([
      row(["https://discord.gg/aW7hDuS264"], 3),
      row(["https://discord.com/invite/aW7hDuS264"], 1),
      row(["https://ko-fi.com/wasfun"], 2),
      row(["https://riot.com/"], 9),
    ])).toEqual({ discord: 4, donate: 2 });
  });
});

describe("visits from each platform", () => {
  it("classifies GA4 session sources and keeps the sources it counted", () => {
    expect(referrerOf("m.youtube.com")).toBe("youtube");
    expect(referrerOf("www.instagram.com")).toBe("instagram");
    expect(referrerOf("t.co")).toBe("x");
    expect(referrerOf("google")).toBeNull();
    expect(arrivalsByPlatform([
      row(["youtube.com", "(referral)"], 4, 2), row(["m.youtube.com", "(referral)"], 1, 1),
      row(["youtube", "wasfun-shorts"], 3, 1), row(["discord.com", "(referral)"], 2, 0), row(["google", "(organic)"], 50, 30),
    ])).toEqual({
      youtube: { sessions: 8, engaged: 4, ours: 3, sources: ["youtube.com", "m.youtube.com", "youtube"] },
      discord: { sessions: 2, engaged: 0, ours: 0, sources: ["discord.com"] },
    });
  });
});

describe("the collector's file", () => {
  const file = readChannelsFile({
    generated_at: "2026-11-26T04:07:00Z",
    sources: {
      discord: { at: "2026-11-26T04:07:00Z", guild: "WASFUN.LOL", members: 3, online: 1 },
      "youtube-zh": { at: "2026-11-26T04:07:00Z", handle: "wasfunlol", channel_id: "UC1", videos: 1,
        entries: [{ id: "a", title: "t", published: "2026-11-26T01:12:30+00:00", views: 196, likes: 2 }] },
      "youtube-en": { at: "2026-11-26T04:07:00Z", handle: "wasfunlol_en" },
      lead: { at: "2026-11-26T04:07:00Z", issue: 471, runs: [] },
    },
    errors: { android: { at: "2026-11-26T04:07:00Z", error: "CalledProcessError" } },
    history: [{ day: "2026-11-19", discord_members: 1 }, { day: "2026-11-20" }, "junk"],
  });

  it("reads each source only when it has its shape", () => {
    expect(discordOf(file)?.members).toBe(3);
    expect(youtubeOf(file, "youtube-zh")?.entries[0].views).toBe(196);
    expect(youtubeOf(file, "youtube-en")).toBeNull();
    expect(leadOf(file)?.issue).toBe(471);
    expect(file?.errors.android.error).toBe("CalledProcessError");
    expect(file?.history).toHaveLength(2);
    expect(readChannelsFile({ sources: {} })).toBeNull();
    expect(readChannelsFile(null)).toBeNull();
  });

  it("finds the first Discord count on or after a day", () => {
    expect(discordSince(file!.history, "2026-11-19")?.discord_members).toBe(1);
    expect(discordSince(file!.history, "2026-11-20")).toBeNull();
  });
});

describe("project lead month", () => {
  const run = (id: string, cost: number | null, exit = 0, billed = true): LeadRun => ({
    run: id, at: null, url: null, cost_usd: cost, billed, auth: billed ? "api" : "subscription",
    exit, turns: null, minutes: null, reported: true,
  });

  it("sums only billed runs of that UTC month and flags a missing cost", () => {
    const month = leadMonth([
      run("20261125T2310", 0, 1), run("20261125T2320", 1.52), run("20261126T0100", null),
      run("20261126T0200", 9, 0, false), run("20261201T0000", 3),
    ], "2026-11");
    expect(month).toEqual({ runs: 4, failed: 1, usd: 1.52, missingCost: 1 });
  });
});

describe("channel list", () => {
  it("has one row per channel id and a URL for every live channel", () => {
    expect(new Set(CHANNELS.map(({ id }) => id)).size).toBe(CHANNELS.length);
    for (const channel of CHANNELS) expect(Boolean(channel.url)).toBe(channel.status === "live");
  });
});
