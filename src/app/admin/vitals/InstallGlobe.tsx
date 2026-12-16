"use client";

import { useEffect, useRef, useState } from "react";
import type { GlobeData } from "@/lib/vitals/install-globe";
import "./globe/carbon-earth.css";
import styles from "./vitals.module.css";

/**
 * The installs globe (globe/carbon-earth.js) fed by /api/admin/vitals/globe once a minute. The refresh
 * rules are the artifact's: same places = numbers change in place; a new place = a second globe is
 * built hidden and swapped in when the viewer is not dragging, keeping camera and selection; numbers
 * older than 4 minutes keep the map but hide the online layer (shown as "連線中斷").
 */

type Status = { mode: "live" | "stale" };
type EarthRow = GlobeData["c"][number];
type EarthSite = NonNullable<GlobeData["site"]> & { now: number };
type Earth = { asof: string; at: number; total: number; unk: GlobeData["unk"]; c: EarthRow[]; site: EarthSite | null };
type EarthState = Record<string, unknown>;
type EarthApi = {
  update(data: Earth, status: Status): void; getState(): EarthState; adopt(state: EarthState): void;
  show(): void; isBusy(): boolean; dispose(): void;
};
type Mount = (container: HTMLElement, data: Earth, opts: Record<string, unknown>) => EarthApi;

const POLL_MS = 60_000;
const STALE_MS = 240_000;
const p2 = (n: number) => String(n).padStart(2, "0");
/** "12/08 19:42:05" in Taipei time, as the artifact writes it. */
const taipei = (ms: number) => {
  const t = new Date(ms + 8 * 3600_000);
  return `${p2(t.getUTCMonth() + 1)}/${p2(t.getUTCDate())} ${p2(t.getUTCHours())}:${p2(t.getUTCMinutes())}:${p2(t.getUTCSeconds())}`;
};
const toEarth = (d: GlobeData): Earth => ({
  asof: taipei(d.now), at: d.now, total: d.total, unk: d.unk, c: d.c, site: d.site ? { ...d.site, now: d.now } : null,
});
/** What forces a rebuild: the set of places and their install counts, not who is online. */
const signature = (d: Earth) => JSON.stringify([d.total, [d.unk.n, d.unk.never, d.unk.d1, d.unk.wk], d.c.map((r) => r.slice(0, 8))]);
const withoutOnline = (d: Earth): Earth => ({
  ...d, site: null, unk: { ...d.unk, on: 0, on5: 0 }, c: d.c.map((r) => [...r.slice(0, 8), 0, 0] as EarthRow),
});

const FAILURE: Record<string, string> = {
  http_401: "登入過期了，重新整理頁面再登入一次。",
  http_403: "這個帳號不是擁有者帳號。",
  http_503: "伺服器讀不到資料庫（Supabase 沒有設定或沒有回應），一分鐘後再試。",
  network: "連不到 wasfun.lol，一分鐘後再試。",
  bad_data: "伺服器回來的內容讀不懂。",
  webgl: "這個瀏覽器開不了 3D（WebGL2）。請確認硬體加速已開啟。",
};

function isGlobeData(value: unknown): value is GlobeData {
  const v = value as GlobeData;
  return Boolean(v && typeof v.now === "number" && typeof v.total === "number" && v.unk && Array.isArray(v.c));
}

export function InstallGlobe() {
  const frame = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const retry = useRef<() => void>(() => {});
  const [failure, setFailure] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);
  const [full, setFull] = useState(false);

  useEffect(() => {
    let stopped = false;
    let mount: Mount | null = null;
    let earth: EarthApi | null = null;
    let earthSig = "", lastPush = "";
    let pending: { sig: string; ready: boolean; api: EarthApi | null } | null = null;
    let swapTimer: ReturnType<typeof setTimeout> | undefined;
    let pollTimer: ReturnType<typeof setTimeout> | undefined;
    let data: Earth | null = null, got = 0, lastPoll = 0, polling = false;

    const view = (): { data: Earth; status: Status } | null => {
      if (!data) return null;
      const fresh = performance.now() - got < STALE_MS;
      return { data: fresh ? data : withoutOnline(data), status: { mode: fresh ? "live" : "stale" } };
    };
    const dropPending = () => { clearTimeout(swapTimer); pending?.api?.dispose(); pending = null; };
    const trySwap = () => {
      clearTimeout(swapTimer);
      if (!pending?.ready || !pending.api || !earth) return;
      if (earth.isBusy()) { swapTimer = setTimeout(trySwap, 300); return; }
      const old = earth;
      pending.api.adopt(old.getState());
      pending.api.show();
      earth = pending.api; earthSig = pending.sig; pending = null;
      old.dispose();
    };
    const push = () => {
      const now = view();
      if (stopped || !now || !mount || !stage.current) return;
      const sig = signature(now.data), key = JSON.stringify([now.data.c, now.data.unk, now.data.asof, now.status, now.data.site]);
      if (!earth) {
        try {
          earth = mount(stage.current, now.data, { status: now.status, onConnect: () => retry.current() });
        } catch {
          setFailure("webgl");
          return;
        }
        earthSig = sig; lastPush = key; setMounted(true);
        return;
      }
      if (sig === earthSig) { dropPending(); if (key !== lastPush) { lastPush = key; earth.update(now.data, now.status); } return; }
      lastPush = key;
      if (pending?.sig === sig) { pending.api?.update(now.data, now.status); return; }
      dropPending();
      const next: { sig: string; ready: boolean; api: EarthApi | null } = { sig, ready: false, api: null };
      pending = next;
      next.api = mount(stage.current, now.data, {
        ...earth.getState(), status: now.status, skipIntro: true, hidden: true, onConnect: () => retry.current(),
        onReady() { next.ready = true; if (pending === next) trySwap(); },
      });
    };
    const schedule = () => {
      clearTimeout(pollTimer);
      if (!stopped) pollTimer = setTimeout(() => { if (!document.hidden) poll(); }, POLL_MS);
    };
    const poll = async () => {
      if (polling || stopped) return;
      polling = true; lastPoll = performance.now();
      try {
        const response = await fetch("/api/admin/vitals/globe", { cache: "no-store", credentials: "same-origin" });
        if (!response.ok) throw new Error(`http_${response.status}`);
        const body: unknown = await response.json();
        if (!isGlobeData(body)) throw new Error("bad_data");
        data = toEarth(body); got = performance.now();
        if (!stopped) setFailure((f) => (f === "webgl" ? f : null));
      } catch (error) {
        const code = error instanceof Error && /^(http_\d+|bad_data)$/.test(error.message) ? error.message : "network";
        // Numbers already on screen stay until they are 4 minutes old; only a globe with nothing to show says why.
        if (!data && !stopped) setFailure(code);
      }
      polling = false;
      push();
      schedule();
    };
    retry.current = () => { if (!polling) poll(); };
    const onVisible = () => {
      if (document.hidden || polling) return;
      if (performance.now() - lastPoll >= POLL_MS) poll(); else schedule();
    };
    const tick = setInterval(push, 20_000);
    document.addEventListener("visibilitychange", onVisible);
    import("./globe/carbon-earth.js").then((module) => { mount = module.carbonEarth as Mount; push(); }, () => setFailure("network"));
    poll();
    const onFullscreen = () => setFull(document.fullscreenElement === frame.current);
    document.addEventListener("fullscreenchange", onFullscreen);
    return () => {
      stopped = true;
      clearInterval(tick); clearTimeout(pollTimer); dropPending();
      document.removeEventListener("visibilitychange", onVisible);
      document.removeEventListener("fullscreenchange", onFullscreen);
      earth?.dispose(); earth = null;
    };
  }, []);

  const toggleFull = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void frame.current?.requestFullscreen?.();
  };

  return <>
    <div className={styles.globeFrame} ref={frame} lang="zh-Hant">
      <div className={styles.globeStage} ref={stage} />
      {!mounted && <div className={styles.globeMessage} role="status">
        <p>{failure ? FAILURE[failure] ?? FAILURE.network : "正在讀取安裝和線上人數…"}</p>
        {failure && failure !== "webgl" && failure !== "http_403" ?
          <button type="button" onClick={() => retry.current()}>再試一次</button> : null}
      </div>}
    </div>
    <div className={styles.globeCaption} lang="zh-Hant">
      <p>
        一根光柱 = 一個城市，高度 = 安裝數（devices 一列 = 一個安裝）。線上 = 近 30 分鐘有上傳，是估計：overlay 沒有心跳，
        只在英雄聯盟主程式開著、不在對戰中時大約每分鐘上傳一次。網站 = GA4 即時近 30 分鐘的人，只列在左邊「網站」卡片（依國家），不畫在地球上：地球上的數字都是 overlay 安裝。地點來自 Cloudflare，約 10 公里內。每分鐘更新。
      </p>
      <button type="button" onClick={toggleFull} aria-pressed={full} disabled={!mounted}>{full ? "離開全螢幕" : "全螢幕"}</button>
    </div>
  </>;
}
