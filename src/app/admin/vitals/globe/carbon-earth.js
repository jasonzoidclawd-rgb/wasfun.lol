/* eslint-disable */
// The installs globe on /admin/vitals (owner request 2026-12-08: "get the recently built earth view into vitals").
//
// Ported from the owner's Claude artifact "Overlay 安裝分佈 3D" (2026-12-08 build): the renderer and HUD below are the
// Gemini 4 Carbon globe with the fixes made there (land from the precomputed tile grid in land.json, country centres
// with no 0,0 default, Apple Metal NaN guards before bloom, the live online and website layers). Kept as plain
// JavaScript and as close to that build as possible so the two can be compared line by line; only the imports, the
// data sources (land.json, centroids.json) and the wording about the connector changed. Data never comes from here:
// InstallGlobe.tsx passes in the aggregate that /api/admin/vitals/globe returns (owner only).
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import HEX from "./land.json";
import CENT from "./centroids.json";

// Land tiles: precomputed from Natural Earth land (land.json, run-length rows; LAND.src says which scale and sampling).
// Rows are LAND.dy apart in latitude and each row holds round(360 cos(lat) / a) tiles, so every tile covers about the
// same ground area (true to scale: Taiwan gets as many tiles as its area, not a minimum). LAND.q is each kept tile's
// land fraction, 0-9, in tile order. LAND_SHAPE picks the tile drawn: "hex", "dot", "square" or "halftone" (dots sized
// by land fraction).
const LAND = HEX;
let LAND_SHAPE = "halftone";
async function buildLandTiles() {
  const a = LAND.a, dy = LAND.dy || a * Math.sqrt(3) / 2, off = LAND.off !== false, q = LAND.q || "", tiles = [];
  LAND.rows.forEach((runs, r) => {
    const lat = LAND.lat0 + r * dy, n = Math.max(1, Math.round(360 * Math.cos(lat * Math.PI / 180) / a));
    for (let k = 0; k < runs.length; k += 2) for (let i = runs[k]; i < runs[k] + runs[k + 1]; i++) {
      let lon = -180 + (i + (off && r % 2 ? 0.5 : 0)) * 360 / n;
      if (lon > 180) lon -= 360;
      const cov = q ? Number(q[tiles.length]) / 9 : 1;
      tiles.push([lat, lon, cov]);
    }
  });
  return tiles;
}

/**
 * Self-contained interactive 3D globe component.
 * @param {HTMLElement} container
 * @param {object} earthData
 * @returns {{ dispose: () => void }}
 */
function carbonEarth(container, earthData, opts) {
  opts = opts || {};
  if (opts.landShape) LAND_SHAPE = opts.landShape;
  const skipIntro = !!opts.skipIntro;
  if (!container) {
    throw new Error("earth() requires a valid container element.");
  }

  const data = earthData || { asof: "--", total: 0, unk: { n: 0, never: 0, d1: 0, wk: 0 }, c: [] };
  const DEG2RAD = Math.PI / 180;

  const COLORS = {
    ink: 0x0b0a10,
    d1: "#ff4655",
    wk: "#4f8cff",
    old: "#8b6fc9",
    nev: "#636b7d",
    on: "#b6ff3c"
  };

  const CENTROIDS = CENT;
  const regionZh = (cc) => { try { return new Intl.DisplayNames(["zh-Hant"], { type: "region" }).of(cc) || cc; } catch (e) { return cc; } };

  const latLonToVec3 = (lat, lon, radius = 1) => {
    const phi = lat * DEG2RAD;
    const lam = lon * DEG2RAD;
    const cosPhi = Math.cos(phi);
    return new THREE.Vector3(
      radius * cosPhi * Math.sin(lam),
      radius * Math.sin(phi),
      radius * cosPhi * Math.cos(lam)
    );
  };

  const sphericalDistRad = (lat1, lon1, lat2, lon2) => {
    const p1 = lat1 * DEG2RAD;
    const p2 = lat2 * DEG2RAD;
    const dp = (lat2 - lat1) * DEG2RAD;
    const dl = (lon2 - lon1) * DEG2RAD;
    const a = Math.sin(dp * 0.5) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl * 0.5) ** 2;
    return 2 * Math.atan2(Math.sqrt(Math.min(1, a)), Math.sqrt(Math.max(0, 1 - a)));
  };

  const PILL_MAX_PUSH = 64; // px a city label may be pushed below its beam before it is left off
  const placeKey = (row) => [row[0], row[1], row[2], row[3], row[4]].join("|");
  let status = opts.status || { mode: "snapshot" };
  const siteMarks = new Map();
  let asofText = String(data.asof || "--");
  const isLive = () => status.mode === "live";
  // Parse & normalize located records directly from EARTH contract
  // A country-only row whose country has no centre in our table cannot be drawn: it is counted and reported, never placed at a default.
  const allRows = Array.isArray(data.c) ? data.c : [];
  const rawRows = allRows.filter((row) => (row[3] !== null && row[3] !== undefined) || CENTROIDS[String(row[0] || "").toUpperCase()]);
  const lostInstalls = allRows.filter((row) => !rawRows.includes(row)).reduce((acc, row) => acc + (Number(row[5]) || 0), 0);
  const coordCounts = new Map();
  const locations = rawRows.map((row, idx) => {
    const [ccRaw, regionCode, cityName, latRaw, lonRaw, installsRaw, d1Raw, wkRaw, onRaw, on5Raw] = row;
    const cc = String(ccRaw || "??").toUpperCase();
    const cen = CENTROIDS[cc];
    const countryInfo = { lat: cen ? cen[0] : null, lon: cen ? cen[1] : null, zh: regionZh(cc) };
    const isCountryOnly = cityName === null && latRaw === null && lonRaw === null;
    let lat = (latRaw === null || latRaw === undefined) ? countryInfo.lat : Number(latRaw);
    let lon = (lonRaw === null || lonRaw === undefined) ? countryInfo.lon : Number(lonRaw);

    const key = `${lat.toFixed(2)},${lon.toFixed(2)}`;
    const dupCount = coordCounts.get(key) || 0;
    coordCounts.set(key, dupCount + 1);
    if (dupCount > 0) {
      lon += dupCount * 0.25;
    }

    const installs = Math.max(0, Number(installsRaw) || 0);
    const d1 = Math.max(0, Number(d1Raw) || 0);
    const wk = Math.max(0, Number(wkRaw) || 0);
    const older = Math.max(0, installs - d1 - wk);
    const on = Math.min(installs, Math.max(0, Number(onRaw) || 0));
    const on5 = Math.min(on, Math.max(0, Number(on5Raw) || 0));

    const cityZh = isCountryOnly
      ? countryInfo.zh
      : String(cityName);

    const primaryColor = d1 > 0 ? COLORS.d1 : (wk > 0 ? COLORS.wk : COLORS.old);

    return {
      id: `loc-${idx}`,
      idx,
      cc,
      countryZh: countryInfo.zh,
      regionCode: regionCode || null,
      rawCity: cityName,
      cityZh,
      isCountryOnly,
      lat,
      lon,
      installs,
      d1,
      wk,
      older,
      on,
      on5,
      key: placeKey(row),
      primaryColor,
      normal: latLonToVec3(lat, lon, 1).normalize()
    };
  });

  const sortedLocations = [...locations].sort((a, b) => (
    b.installs - a.installs || b.d1 - a.d1 || b.wk - a.wk || a.idx - b.idx
  ));

  const locatedSum = locations.reduce((acc, item) => acc + item.installs, 0);
  const unk = data.unk || { n: 0, never: 0, d1: 0, wk: 0 };
  const unkN = Math.max(0, Number(unk.n) || 0);
  const unkD1 = Math.max(0, Number(unk.d1) || 0);
  const unkWk = Math.max(0, Number(unk.wk) || 0);
  const unkNever = Math.max(0, Number(unk.never) || 0);
  const unkOlder = Math.max(0, unkN - unkD1 - unkWk - unkNever);
  let unkOn = Math.min(unkN, Math.max(0, Number(unk.on) || 0));
  let unkOn5 = Math.min(unkOn, Math.max(0, Number(unk.on5) || 0));
  const totalInstalls = (typeof data.total === "number") ? data.total : (locatedSum + unkN);

  // Motion & viewport responsiveness state
  const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  let prefersReducedMotion = reducedMotionQuery.matches;
  let viewportW = container.clientWidth || window.innerWidth || 1200;
  let viewportH = container.clientHeight || window.innerHeight || 800;
  const isLightMode = () => prefersReducedMotion || viewportW < 600;

  // Build scoped DOM tree inside container
  const rootEl = document.createElement("div");
  rootEl.className = "earth-stage";

  const pct = (part, whole) => (whole > 0 ? ((part / whole) * 100).toFixed(2) : "0");

  rootEl.innerHTML = `
    <div class="earth-canvas-wrap"></div>
    <svg class="earth-leaders" aria-hidden="true"></svg>
    <div class="earth-labels" role="group" aria-label="地球定位標記"></div>

    <div class="earth-hud">
      <section class="hud-card hud-header" aria-label="全球安裝快照摘要">
        <div class="snapshot-bar">
          <span class="snapshot-badge live-badge"></span>
          <span class="live-time"></span>
        </div>

        <div class="live-strip is-idle">
          <div class="live-main"><span class="live-label">線上</span><span class="live-num">—</span></div>
          <div class="live-side"><span class="live-def">近 30 分鐘有上傳的安裝</span><span class="live-sub"></span></div>
          <button type="button" class="live-btn" hidden>連線即時資料</button>
        </div>

        <div class="site-strip is-idle">
          <div class="live-main"><span class="live-label">網站</span><span class="site-num">—</span></div>
          <div class="live-side"><span class="site-def">近 30 分鐘在網站上的人（GA4 即時）</span><span class="live-sub site-sub"></span></div>
        </div>

        <div class="kpi-grid">
          <div class="kpi-item">
            <span class="kpi-label">總安裝數</span>
            <span class="kpi-value">${totalInstalls}</span>
            <span class="kpi-subnote">登記過的安裝（devices 列數）</span>
          </div>
          <div class="kpi-item">
            <span class="kpi-label">已定位</span>
            <span class="kpi-value is-sub">${locatedSum}</span>
            <span class="kpi-subnote">${locations.length} 個地點${lostInstalls ? `；另有 ${lostInstalls} 個的國碼畫不出位置` : ""}</span>
          </div>
          <div class="kpi-item">
            <span class="kpi-label">未定位</span>
            <span class="kpi-value is-sub">${unkN}</span>
            <span class="kpi-subnote">還沒有地點，在外圈</span>
          </div>
        </div>

        <div class="unk-section">
          <div class="unk-title-row">
            <button type="button" class="unk-title-btn" data-unk-all="1" title="檢視未定位安裝群體說明">
              <span>未定位安裝群體（${unkN}）</span>
            </button>
            <span class="unk-ring-hint">地球外圍分層星環 · 點擊檢視</span>
          </div>

          <div class="unk-bar" role="img" aria-label="未定位安裝狀態比例：24小時內 ${unkD1}、7日內 ${unkWk}、超過7日 ${unkOlder}、從未上傳 ${unkNever}">
            <div class="unk-bar-seg" style="width:${pct(unkD1, unkN)}%; background:var(--c-d1)"></div>
            <div class="unk-bar-seg" style="width:${pct(unkWk, unkN)}%; background:var(--c-wk)"></div>
            <div class="unk-bar-seg" style="width:${pct(unkOlder, unkN)}%; background:var(--c-old)"></div>
            <div class="unk-bar-seg" style="width:${pct(unkNever, unkN)}%; background:var(--c-nev)"></div>
          </div>

          <div class="cohort-grid">
            <button type="button" class="cohort-btn" data-cohort="d1">
              <span class="cohort-left"><span class="state-swatch" style="background:var(--c-d1)"></span>24h 內有上傳</span>
              <span class="cohort-num">${unkD1}</span>
            </button>
            <button type="button" class="cohort-btn" data-cohort="wk">
              <span class="cohort-left"><span class="state-swatch" style="background:var(--c-wk)"></span>7 日內有上傳</span>
              <span class="cohort-num">${unkWk}</span>
            </button>
            <button type="button" class="cohort-btn" data-cohort="old">
              <span class="cohort-left"><span class="state-swatch" style="background:var(--c-old)"></span>超過 7 日</span>
              <span class="cohort-num">${unkOlder}</span>
            </button>
            <button type="button" class="cohort-btn" data-cohort="nev">
              <span class="cohort-left"><span class="state-swatch" style="background:var(--c-nev)"></span>從未上傳</span>
              <span class="cohort-num">${unkNever}</span>
            </button>
          </div>
        </div>
      </section>

      <div class="hud-bottom-row">
        <div class="zoom-controls" role="group" aria-label="視角縮放控制">
          <button type="button" class="ctrl-btn" data-action="zoom-in" aria-label="放大視角" title="放大視角">+</button>
          <button type="button" class="ctrl-btn" data-action="zoom-out" aria-label="縮小視角" title="縮小視角">−</button>
          <button type="button" class="ctrl-btn" data-action="reset" aria-label="重設全球視角" title="重設全球視角">⟲</button>
        </div>

        <aside class="hud-card detail-card" aria-live="polite"></aside>
      </div>

      <aside class="hud-card hud-dock" aria-label="已定位地點清單">
        <div class="dock-header">
          <h2 class="dock-title">已定位地點</h2>
          <span class="dock-meta">共 ${locatedSum} 個安裝</span>
        </div>
        <div class="city-list"></div>
      </aside>
    </div>

    <div class="status-toast">載入全球陸地六角網格中…</div>
  `;

  if (opts.hidden) rootEl.style.visibility = "hidden";
  container.appendChild(rootEl);

  const canvasWrap = rootEl.querySelector(".earth-canvas-wrap");
  const leadersSvg = rootEl.querySelector(".earth-leaders");
  const labelsWrap = rootEl.querySelector(".earth-labels");
  const cityListEl = rootEl.querySelector(".city-list");
  const detailCardEl = rootEl.querySelector(".detail-card");
  const statusToastEl = rootEl.querySelector(".status-toast");
  const cohortButtons = Array.from(rootEl.querySelectorAll(".cohort-btn"));
  const unkAllBtn = rootEl.querySelector("[data-unk-all]");

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  // One clock for every instance, so a replacement globe pulses in step with the one it replaces.
  let prevTime = performance.now();
  const createdAt = prevTime;
  const mountClock = (typeof opts.timeBase === "number") ? opts.timeBase : prevTime;
  let readyFrames = 0;
  let readyFired = false;

  // Track disposables cleanly
  let disposed = false;
  let rafId = 0;
  const geometries = [];
  const materials = [];
  const textures = [];
  const trackGeo = (g) => { geometries.push(g); return g; };
  const trackMat = (m) => { materials.push(m); return m; };

  // Initialize WebGL2 Renderer
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: "high-performance",
      stencil: false,
      depth: true
    });
  } catch (err) {
    statusToastEl.textContent = "無法啟動 WebGL2 繪圖環境，請確認瀏覽器硬體加速已開啟。";
    return {
      dispose() {
        if (rootEl.parentNode === container) container.removeChild(rootEl);
      }
    };
  }

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(dpr);
  renderer.setSize(viewportW, viewportH);
  renderer.setClearColor(COLORS.ink, 1);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  canvasWrap.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(36, viewportW / Math.max(1, viewportH), 0.1, 80);

  // Initial hero camera framing East Asia / Western Pacific cluster
  const HERO_LAT = 23.0;
  const HERO_LON = 123.0;
  const measureGap = () => {
    const sr = rootEl.getBoundingClientRect();
    const a = rootEl.querySelector(".hud-header"), b = rootEl.querySelector(".hud-dock");
    const ar = a ? a.getBoundingClientRect() : null, br = b ? b.getBoundingClientRect() : null;
    const side = rootEl.querySelector(".detail-card.is-side"), cr = side ? side.getBoundingClientRect() : null;
    const left = Math.max(ar && ar.width ? ar.right - sr.left : 0, cr && cr.width ? cr.right - sr.left : 0), right = br && br.width ? br.left - sr.left : viewportW;
    return right - left > 160 ? { left, right } : { left: 0, right: viewportW };
  };
  const getDefaultDistance = () => {
    if (viewportW >= 960) { const g = measureGap(); return Math.min(7.2, Math.max(3.55, viewportH / (0.325 * (g.right - g.left) * 1.1))); }
    return Math.min(7.2, Math.max(3.5, 1.1 / (0.325 * (viewportW / Math.max(1, viewportH)))));
  };
  camera.position.copy(latLonToVec3(HERO_LAT, HERO_LON, getDefaultDistance()));
  if (Array.isArray(opts.view)) camera.position.set(opts.view[0], opts.view[1], opts.view[2]);

  let viewShiftTarget = 0;
  let viewShift = null;
  const applyCameraFramingOffset = () => {
    camera.aspect = viewportW / Math.max(1, viewportH);
    if (viewportW >= 960) {
      const g = measureGap();
      viewShiftTarget = Math.round(viewportW / 2 - (g.left + g.right) / 2);
      if (viewShift === null || prefersReducedMotion) viewShift = viewShiftTarget;
      camera.setViewOffset(viewportW, viewportH, Math.round(viewShift), 0, viewportW, viewportH);
    } else if (viewportW >= 600) {
      camera.setViewOffset(viewportW, viewportH, 36, 0, viewportW, viewportH);
    } else {
      // Shift optical centre up into the open window between top summary & bottom dock
      camera.setViewOffset(viewportW, viewportH, 0, 26, viewportW, viewportH);
    }
    camera.updateProjectionMatrix();
  };
  applyCameraFramingOffset();

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enablePan = false;
  controls.enableDamping = true;
  controls.dampingFactor = 0.055;
  controls.rotateSpeed = 0.56;
  controls.zoomSpeed = 0.78;
  controls.minDistance = 1.56;
  controls.maxDistance = 7.6;
  controls.autoRotate = !isLightMode();
  controls.autoRotateSpeed = 0.32;

  // World-anchored Sun vector: places Europe in crisp sunlit relief, sweeps twilight terminator
  // across East Asia/Pacific, and sets night shadow across Tokyo/Sydney/Americas so HDR beacons glow.
  const sunDirection = latLonToVec3(-14.0, 52.0, 1).normalize();

  // Post-processing pipeline (Multisampled Half-Float HDR -> Selective Bloom -> OutputPass -> Optical Grain/Vignette)
  const gl = renderer.getContext();
  const supportsFloatRT = !!(gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float"));
  const rtSamples = (!isLightMode() && supportsFloatRT) ? 4 : 0;
  const composerTarget = new THREE.WebGLRenderTarget(
    Math.max(1, Math.floor(viewportW * dpr)),
    Math.max(1, Math.floor(viewportH * dpr)),
    {
      type: supportsFloatRT ? THREE.HalfFloatType : THREE.UnsignedByteType,
      samples: rtSamples
    }
  );

  const composer = new EffectComposer(renderer, composerTarget);
  composer.setPixelRatio(dpr);
  composer.setSize(viewportW, viewportH);

  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);
  // Safety net before bloom: any NaN or Inf pixel is zeroed so it cannot spread through the blur chain.
  const nanGuardPass = new ShaderPass({
    uniforms: { tDiffuse: { value: null } },
    vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: "uniform sampler2D tDiffuse; varying vec2 vUv; void main() { vec4 c = texture2D(tDiffuse, vUv); if (any(isnan(c)) || any(isinf(c))) c = vec4(0.0, 0.0, 0.0, 1.0); gl_FragColor = vec4(clamp(c.rgb, vec3(0.0), vec3(64.0)), c.a); }"
  });
  composer.addPass(nanGuardPass);

  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(viewportW, viewportH),
    isLightMode() ? 0.34 : 0.72,
    0.52,
    0.86
  );
  composer.addPass(bloomPass);

  const outputPass = new OutputPass();
  composer.addPass(outputPass);

  const opticalPass = new ShaderPass({
    uniforms: {
      tDiffuse: { value: null },
      uTime: { value: 0 },
      uChroma: { value: isLightMode() ? 0.0 : 0.00095 },
      uGrain: { value: isLightMode() ? 0.009 : 0.015 }
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D tDiffuse;
      uniform float uTime;
      uniform float uChroma;
      uniform float uGrain;
      varying vec2 vUv;

      float hash12(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }

      void main() {
        vec2 centered = vUv - 0.5;
        float r2 = dot(centered, centered);
        vec2 offset = centered * (r2 * uChroma * 2.4);

        float r = texture2D(tDiffuse, vUv + offset).r;
        float g = texture2D(tDiffuse, vUv).g;
        float b = texture2D(tDiffuse, vUv - offset).b;
        vec3 col = vec3(r, g, b);

        // Subtle vignette toward #0b0a10 ink
        float vig = smoothstep(0.88, 0.18, r2);
        vec3 inkSrgb = vec3(0.0431, 0.0392, 0.0627);
        col = mix(inkSrgb, col, mix(0.84, 1.0, vig));

        // Micro film grain eliminates 8-bit atmospheric twilight banding
        float n = hash12(gl_FragCoord.xy + fract(uTime * 0.37) * 97.0) - 0.5;
        col += n * uGrain;

        gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);
      }
    `
  });
  composer.addPass(opticalPass);

  // 1. Deep-Space Procedural Starfield (Parallax depth layer)
  const starUniforms = {
    uTime: { value: 0 },
    uPixelRatio: { value: dpr },
    uTwinkle: { value: isLightMode() ? 0.0 : 1.0 }
  };
  {
    const starCount = isLightMode() ? 420 : 900;
    const posArr = new Float32Array(starCount * 3);
    const seedArr = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const u = Math.random();
      const v = Math.random();
      const theta = 2 * Math.PI * u;
      const phi = Math.acos(2 * v - 1);
      const rad = 18 + Math.random() * 18;
      posArr[i * 3] = rad * Math.sin(phi) * Math.cos(theta);
      posArr[i * 3 + 1] = rad * Math.cos(phi);
      posArr[i * 3 + 2] = rad * Math.sin(phi) * Math.sin(theta);

      seedArr[i * 3] = 0.6 + Math.random() * 1.35; // size
      seedArr[i * 3 + 1] = Math.random() * 6.283;  // phase
      seedArr[i * 3 + 2] = Math.random();          // colour warmth
    }
    const starGeo = trackGeo(new THREE.BufferGeometry());
    starGeo.setAttribute("position", new THREE.BufferAttribute(posArr, 3));
    starGeo.setAttribute("aStar", new THREE.BufferAttribute(seedArr, 3));

    const starMat = trackMat(new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: starUniforms,
      vertexShader: `
        attribute vec3 aStar;
        uniform float uTime;
        uniform float uPixelRatio;
        uniform float uTwinkle;
        varying float vAlpha;
        varying float vTint;

        void main() {
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          float tw = 0.78 + 0.22 * sin(uTime * 0.9 + aStar.y) * uTwinkle;
          vAlpha = tw * (0.18 + 0.36 * fract(aStar.y));
          vTint = aStar.z;
          gl_PointSize = aStar.x * uPixelRatio * (26.0 / max(10.0, -mvPosition.z));
        }
      `,
      fragmentShader: `
        varying float vAlpha;
        varying float vTint;

        void main() {
          vec2 p = gl_PointCoord - 0.5;
          float d = length(p);
          float mask = smoothstep(0.5, 0.05, d);
          vec3 cool = vec3(0.32, 0.48, 0.76);
          vec3 warm = vec3(0.68, 0.62, 0.78);
          vec3 col = mix(cool, warm, vTint);
          gl_FragColor = vec4(col, mask * vAlpha);
        }
      `
    }));
    const stars = new THREE.Points(starGeo, starMat);
    scene.add(stars);
  }

  // Master Globe Group
  const globeGroup = new THREE.Group();
  scene.add(globeGroup);

  // 2. Ocean Sphere with Day/Night Terminator, Specular Sheen, Graticules & Fresnel Limb
  const oceanUniforms = {
    uSunDir: { value: sunDirection.clone() },
    uFocusDir: { value: new THREE.Vector3(0, 0, 1) },
    uHasFocus: { value: 0.0 }
  };
  {
    const oceanGeo = trackGeo(new THREE.SphereGeometry(0.9965, 84, 64));
    const oceanMat = trackMat(new THREE.ShaderMaterial({
      uniforms: oceanUniforms,
      vertexShader: `
        varying vec3 vWorldNormal;
        varying vec3 vWorldPos;
        varying vec3 vLocalPos;

        void main() {
          vLocalPos = normalize(position);
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uSunDir;
        uniform vec3 uFocusDir;
        uniform float uHasFocus;
        varying vec3 vWorldNormal;
        varying vec3 vWorldPos;
        varying vec3 vLocalPos;

        void main() {
          vec3 N = normalize(vWorldNormal);
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 L = normalize(uSunDir);

          float ndotl = dot(N, L);
          float dayFactor = smoothstep(-0.26, 0.38, ndotl);
          float twilight = exp(-(((ndotl + 0.04) * 4.2) * ((ndotl + 0.04) * 4.2)));

          // Abyssal night ocean -> deep sunlit slate-navy ocean (linear space)
          vec3 nightOcean = vec3(0.0038, 0.0056, 0.0135);
          vec3 dayOcean   = vec3(0.0095, 0.0255, 0.0480);
          vec3 col = mix(nightOcean, dayOcean, dayFactor);

          // Subtle twilight subsurface band
          col += vec3(0.006, 0.014, 0.032) * twilight;

          // Broad ocean solar specular sheen
          vec3 H = normalize(L + V + vec3(1e-5));
          float spec = pow(max(max(dot(N, H), 0.0), 0.0), 42.0) * smoothstep(-0.1, 0.35, ndotl);
          col += vec3(0.024, 0.068, 0.095) * spec;

          // Precision 15-degree cartographic graticules
          float lat = asin(clamp(vLocalPos.y, -1.0, 1.0));
          float lon = atan(vLocalPos.x, vLocalPos.z);
          float stepRad = 0.2617993878; // 15 degrees
          float gLat = abs( fract(lat / stepRad + 0.5) - 0.5 ) * stepRad;
          float gLon = abs( fract(lon / stepRad + 0.5) - 0.5 ) * stepRad * max(0.15, cos(lat));
          float gratLine = (1.0 - smoothstep(0.0012, 0.0042, min(gLat, gLon))) * smoothstep(1.42, 1.12, abs(lat));
          col += vec3(0.012, 0.032, 0.048) * gratLine * (0.45 + 0.55 * dayFactor);

          // Multi-band atmospheric Fresnel rim (teal horizon -> violet outer limb)
          float fresnel = pow(max(1.0 - max(dot(N, V), 0.0), 0.0), 3.2);
          vec3 rimDay   = vec3(0.038, 0.195, 0.265);
          vec3 rimNight = vec3(0.048, 0.028, 0.115);
          col += mix(rimNight, rimDay, smoothstep(-0.35, 0.45, ndotl)) * fresnel * 1.15;

          // Soft focus spotlight around selected coordinate
          if (uHasFocus > 0.01) {
            float fAng = acos(clamp(dot(vLocalPos, normalize(uFocusDir)), -1.0, 1.0));
            float spot = smoothstep(0.24, 0.0, fAng) * uHasFocus;
            col += vec3(0.014, 0.035, 0.062) * spot;
          }

          gl_FragColor = vec4(col, 1.0);
        }
      `
    }));
    const oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
    globeGroup.add(oceanMesh);
  }

  // 3. Outer Rayleigh Atmospheric Halo (Teal -> Violet depth glow)
  {
    const haloGeo = trackGeo(new THREE.SphereGeometry(1.135, 72, 54));
    const haloMat = trackMat(new THREE.ShaderMaterial({
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uSunDir: { value: sunDirection.clone() }
      },
      vertexShader: `
        varying vec3 vWorldNormal;
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uSunDir;
        varying vec3 vWorldNormal;
        varying vec3 vWorldPos;

        void main() {
          vec3 N = normalize(vWorldNormal);
          vec3 V = normalize(cameraPosition - vWorldPos);
          // BackSide: dot(-N, V) is 0 at outer edge and ~0.48 at inner limb
          float viewDot = clamp(dot(-N, V), 0.0, 1.0);
          float intensity = pow(max(viewDot, 0.0), 2.4) * smoothstep(0.0, 0.42, viewDot);

          float sunFacing = smoothstep(-0.45, 0.55, dot(N, normalize(uSunDir)));
          vec3 tealAtmo   = vec3(0.045, 0.245, 0.310);
          vec3 violetAtmo = vec3(0.072, 0.036, 0.165);
          vec3 col = mix(violetAtmo, tealAtmo, sunFacing);

          gl_FragColor = vec4(col * intensity * 0.72, intensity * 0.72);
        }
      `
    }));
    const haloMesh = new THREE.Mesh(haloGeo, haloMat);
    globeGroup.add(haloMesh);
  }

  // Helper: create extruded 3D pointy-top hexagonal prism geometry (no bottom cap needed)
  function createHexPrismGeometry(radius, includeSkirt, sides = 6, startDeg = 30) {
    const positions = [];
    const normals = [];
    const edgeFactors = []; // 0 at centre, 1 at the tile's perimeter rim

    const verts = [];
    for (let i = 0; i < sides; i++) {
      const ang = (startDeg + i * 360 / sides) * DEG2RAD;
      verts.push([radius * Math.cos(ang), radius * Math.sin(ang)]);
    }

    // Top cap (z = 1.0)
    for (let i = 0; i < sides; i++) {
      const v0 = verts[i];
      const v1 = verts[(i + 1) % sides];
      positions.push(0, 0, 1, v0[0], v0[1], 1, v1[0], v1[1], 1);
      normals.push(0, 0, 1, 0, 0, 1, 0, 0, 1);
      edgeFactors.push(0, 1, 1);
    }

    if (includeSkirt) {
      for (let i = 0; i < sides; i++) {
        const v0 = verts[i];
        const v1 = verts[(i + 1) % sides];
        const nx = (v0[1] - v1[1]);
        const ny = -(v0[0] - v1[0]);
        const nLen = Math.hypot(nx, ny) || 1;
        const snx = -(nx / nLen);
        const sny = -(ny / nLen);

        // Quad split into 2 CCW triangles (outward side normal)
        positions.push(
          v0[0], v0[1], 1,
          v0[0] * 1.03, v0[1] * 1.03, 0,
          v1[0] * 1.03, v1[1] * 1.03, 0,

          v0[0], v0[1], 1,
          v1[0] * 1.03, v1[1] * 1.03, 0,
          v1[0], v1[1], 1
        );
        for (let k = 0; k < 6; k++) {
          normals.push(snx, sny, 0.18);
          edgeFactors.push(1.0);
        }
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute("aEdge", new THREE.Float32BufferAttribute(edgeFactors, 1));
    return geo;
  }

  // 4. Land Hexagon Tiles InstancedMesh (populated when buildLandTiles resolves)
  const tileUniforms = {
    uTime: { value: 0 },
    uIntro: { value: isLightMode() ? 1.0 : 0.0 },
    uPulseAmp: { value: isLightMode() ? 0.0 : 1.0 },
    uSunDir: { value: sunDirection.clone() },
    uFocusDir: { value: new THREE.Vector3(0, 0, 1) },
    uHasFocus: { value: 0.0 }
  };

  let landMesh = null;
  let introStartClock = -1;

  function mountLandTiles(tileCoords) {
    if (disposed || !Array.isArray(tileCoords) || tileCoords.length === 0) return;

    const count = tileCoords.length;
    // Tile size follows the grid spacing (the 1.1-degree hex build used 0.00915 = 0.477 a in radians).
    const spacing = LAND.a * DEG2RAD;
    const shape = LAND_SHAPE;
    const halftone = shape === "halftone";
    const hexGeo = trackGeo(
      shape === "hex" ? createHexPrismGeometry(0.477 * spacing, !isLightMode(), 6, 30)
        : shape === "square" ? createHexPrismGeometry(0.6 * spacing, !isLightMode(), 4, 45)
          : createHexPrismGeometry(0.43 * spacing, !isLightMode(), 12, 0)
    );
    // Interior tiles have 6 neighbours on the hex grid and 8 (incl. diagonals) on the square grid.
    const fullNeighbours = LAND.off === false ? 8 : 6;

    // Fast spatial hash solely on [lat, lon] to detect coastal/island tiles (fewer neighbours than an interior tile)
    const cellDeg = 1.46 * LAND.a;
    const gridCols = Math.ceil(360 / cellDeg);
    const gridMap = new Map();
    for (let i = 0; i < count; i++) {
      const [lat, lon] = tileCoords[i];
      const gy = Math.floor((lat + 90) / cellDeg);
      const gx = ((Math.floor((lon + 180) / cellDeg) % gridCols) + gridCols) % gridCols;
      const key = gy * gridCols + gx;
      let bucket = gridMap.get(key);
      if (!bucket) {
        bucket = [];
        gridMap.set(key, bucket);
      }
      bucket.push(i);
    }

    // Precompute linear RGB bounce vectors for located records
    const locColorsLinear = locations.map((loc) => new THREE.Color(loc.primaryColor));
    const active24Locations = locations.filter((loc) => loc.d1 > 0);

    const meta1 = new Float32Array(count * 4); // coastal, relief, introDelay, nearestActiveDist
    const meta2 = new Float32Array(count * 4); // bounceR, bounceG, bounceB, cityProximity

    const dummyMat = new THREE.Matrix4();
    const upWorld = new THREE.Vector3(0, 1, 0);
    const fallbackAxis = new THREE.Vector3(1, 0, 0);
    const normal = new THREE.Vector3();
    const east = new THREE.Vector3();
    const north = new THREE.Vector3();

    const tileMat = trackMat(new THREE.ShaderMaterial({
      uniforms: tileUniforms,
      vertexShader: `
        attribute float aEdge;
        attribute vec4 aTileMeta1;
        attribute vec4 aTileMeta2;

        uniform float uTime;
        uniform float uIntro;
        uniform float uPulseAmp;

        varying vec3 vWorldNormal;
        varying vec3 vWorldPos;
        varying vec3 vTileNormal;
        varying float vEdge;
        varying float vCoastal;
        varying float vRelief;
        varying float vRipple;
        varying vec4 vCityLight;

        void main() {
          float coastal = aTileMeta1.x;
          float relief  = aTileMeta1.y;
          float delay   = aTileMeta1.z;
          float actDist = aTileMeta1.w;

          // Staggered spherical wavefront assembly
          float localIntro = clamp((uIntro - delay * 0.58) / 0.42, 0.0, 1.0);
          // Smooth cubic ease-out with slight spring settle
          float ease = 1.0 - pow(max(1.0 - localIntro, 0.0), 3.0);

          // Concentric standing ripple around cities active in the last 24h (actDist < 0.25 rad ~ 14.3 deg)
          float rippleEnv = smoothstep(0.05, 0.005, actDist) * uPulseAmp * ease;
          float wave = 0.5 + 0.5 * sin(actDist * 170.0 - uTime * 2.35);
          float ripple = pow(max(wave, 0.0), 3.0) * rippleEnv;

          // Sculpted prism height: coastal boost + organic interior relief + city pedestal + ripple lift
          float h = (0.0036 + coastal * 0.0024 + relief * 0.0046 + aTileMeta2.w * 0.0055 + ripple * 0.0032) * ease;

          vec3 localPos = vec3(position.xy * (0.25 + 0.75 * ease), position.z * h);
          // Slight sink below ocean surface before assembly arrives
          float sink = (1.0 - ease) * -0.022;

          vec4 instPos = instanceMatrix * vec4(localPos.x, localPos.y, localPos.z + sink, 1.0);
          vec4 wp = modelMatrix * instPos;

          vWorldPos = wp.xyz;
          vWorldNormal = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normalize(normal));
          vTileNormal = normalize(mat3(modelMatrix) * vec3(instanceMatrix[2].xyz));
          vEdge = aEdge;
          vCoastal = coastal;
          vRelief = relief;
          vRipple = ripple;
          vCityLight = aTileMeta2;

          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uPulseAmp;
        uniform vec3 uSunDir;
        uniform vec3 uFocusDir;
        uniform float uHasFocus;

        varying vec3 vWorldNormal;
        varying vec3 vWorldPos;
        varying vec3 vTileNormal;
        varying float vEdge;
        varying float vCoastal;
        varying float vRelief;
        varying float vRipple;
        varying vec4 vCityLight;

        void main() {
          vec3 N = normalize(vWorldNormal);
          vec3 SN = normalize(vTileNormal);
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 L = normalize(uSunDir);

          float sunDot = dot(SN, L);
          float day = smoothstep(-0.22, 0.42, sunDot);
          float night = 1.0 - smoothstep(-0.28, 0.18, sunDot);

          // Facet directional shading + camera rim fill so night side stays tactile
          float facetLit = max(dot(N, L), 0.0);
          float camRim = pow(max(1.0 - max(dot(SN, V), 0.0), 0.0), 2.4);

          // Rich sculpted teal palette (linear space)
          vec3 dayInterior  = vec3(0.015, 0.068, 0.092);
          vec3 dayCoast     = vec3(0.032, 0.135, 0.172);
          vec3 nightBase    = vec3(0.0055, 0.0155, 0.0250);
          vec3 nightCoast   = vec3(0.0120, 0.0340, 0.0520);

          vec3 dayCol   = mix(dayInterior, dayCoast, vCoastal * 0.72 + vRelief * 0.28);
          vec3 nightCol = mix(nightBase, nightCoast, vCoastal * 0.8);
          vec3 col = mix(nightCol, dayCol, day);

          // Crisp bevel edge catch & subtle ambient shimmer
          float rimEdge = smoothstep(0.55, 1.0, vEdge);
          float shimmer = 0.5 + 0.5 * sin(vRelief * 31.4 + uTime * 0.85 * uPulseAmp);
          col += vec3(0.016, 0.058, 0.078) * rimEdge * (0.32 + 0.68 * day) * (0.8 + 0.2 * shimmer);
          col += vec3(0.018, 0.062, 0.088) * facetLit * 0.55;
          col += vec3(0.010, 0.030, 0.048) * camRim * (0.45 + 0.55 * vCoastal);

          // Solar specular glint across sunlit tiles
          vec3 H = normalize(L + V + vec3(1e-5));
          float spec = pow(max(max(dot(N, H), 0.0), 0.0), 30.0) * day;
          col += vec3(0.045, 0.145, 0.185) * spec * (0.5 + 0.5 * rimEdge);

          // Honest data-driven ground-bounce light around actual located cities
          // (strongest on the night side where city radiance illuminates neighbouring hexes)
          float bounceBoost = mix(0.45, 1.55, night);
          col += vCityLight.rgb * bounceBoost * (0.55 + 0.45 * rimEdge);

          // 24h-active harmonic ripple across nearby land tiles (#ff4655 linear crimson)
          vec3 activeRed = vec3(1.0, 0.062, 0.092);
          col += activeRed * vRipple * (0.28 + 0.52 * rimEdge);

          // Selected location ground spotlight
          if (uHasFocus > 0.01) {
            float fDist = acos(clamp(dot(SN, normalize(uFocusDir)), -1.0, 1.0));
            float ring = smoothstep(0.14, 0.02, fDist) * uHasFocus;
            col += vec3(0.045, 0.115, 0.195) * ring * (0.4 + 0.6 * rimEdge);
          }

          gl_FragColor = vec4(col, 1.0);
        }
      `
    }));

    landMesh = new THREE.InstancedMesh(hexGeo, tileMat, count);
    landMesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);

    const degDistSqThresh = (1.53 * LAND.a) * (1.53 * LAND.a);

    for (let i = 0; i < count; i++) {
      const lat = tileCoords[i][0];
      const lon = tileCoords[i][1];
      const phi = lat * DEG2RAD;
      const lam = lon * DEG2RAD;
      const cosPhi = Math.cos(phi);

      normal.set(cosPhi * Math.sin(lam), Math.sin(phi), cosPhi * Math.cos(lam)).normalize();
      if (Math.abs(normal.y) > 0.999) {
        east.crossVectors(fallbackAxis, normal).normalize();
      } else {
        east.crossVectors(upWorld, normal).normalize();
      }
      north.crossVectors(normal, east).normalize();

      if (halftone) {
        // Halftone: the dot's area follows the tile's land fraction (coast and small islands get smaller dots).
        const sc = Math.max(0.3, Math.sqrt(tileCoords[i][2]));
        east.multiplyScalar(sc);
        north.multiplyScalar(sc);
      }
      dummyMat.makeBasis(east, north, normal);
      dummyMat.setPosition(normal.x * 0.9966, normal.y * 0.9966, normal.z * 0.9966);
      landMesh.setMatrixAt(i, dummyMat);

      // Count immediate neighbours to classify coastline/islands vs interior
      const gy = Math.floor((lat + 90) / cellDeg);
      const gx = ((Math.floor((lon + 180) / cellDeg) % gridCols) + gridCols) % gridCols;
      let neighbors = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = gy + dy;
        if (ny < 0) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const nx = ((gx + dx) % gridCols + gridCols) % gridCols;
          const bucket = gridMap.get(ny * gridCols + nx);
          if (!bucket) continue;
          for (let b = 0; b < bucket.length; b++) {
            const j = bucket[b];
            if (j === i) continue;
            const dLat = tileCoords[j][0] - lat;
            let dLon = tileCoords[j][1] - lon;
            if (dLon > 180) dLon -= 360;
            else if (dLon < -180) dLon += 360;
            const arcLon = dLon * cosPhi;
            if (dLat * dLat + arcLon * arcLon <= degDistSqThresh) {
              neighbors++;
            }
          }
        }
      }
      const coastal = Math.min(1, Math.max(0, (fullNeighbours - Math.min(fullNeighbours, neighbors)) / (fullNeighbours * 2 / 3)));

      // Smooth deterministic topographic value noise from spherical coordinates
      const relief = 0.5 + 0.28 * Math.sin(lat * 0.13 + lon * 0.09) + 0.22 * Math.cos(lat * 0.27 - lon * 0.19);

      // Spherical assembly wavefront delay radiating from hero view (23°N, 123°E)
      const heroDist = sphericalDistRad(lat, lon, HERO_LAT, HERO_LON) / Math.PI;
      const introDelay = Math.min(1, Math.max(0, heroDist * 0.88 + relief * 0.12));

      // Nearest 24h-active city distance (radians)
      let minActDist = 3.5;
      for (let a = 0; a < active24Locations.length; a++) {
        const loc = active24Locations[a];
        const d = sphericalDistRad(lat, lon, loc.lat, loc.lon);
        if (d < minActDist) minActDist = d;
      }

      // Accumulate honest city ground-bounce light from located installs
      let bR = 0;
      let bG = 0;
      let bB = 0;
      let maxProx = 0;
      for (let c = 0; c < locations.length; c++) {
        const loc = locations[c];
        const d = sphericalDistRad(lat, lon, loc.lat, loc.lon);
        if (d < 0.22) {
          const radiusScale = loc.isCountryOnly ? 0.03 : (0.009 + Math.min(loc.installs, 6) * 0.002);
          const falloff = Math.exp(-(d * d) / (2 * radiusScale * radiusScale));
          const weight = falloff * (0.24 + 0.14 * Math.min(loc.installs, 5));
          const lc = locColorsLinear[c];
          bR += lc.r * weight;
          bG += lc.g * weight;
          bB += lc.b * weight;
          if (falloff > maxProx) maxProx = falloff;
        }
      }

      const i4 = i * 4;
      meta1[i4] = coastal;
      meta1[i4 + 1] = Math.min(1, Math.max(0, relief));
      meta1[i4 + 2] = introDelay;
      meta1[i4 + 3] = minActDist;

      meta2[i4] = Math.min(0.85, bR);
      meta2[i4 + 1] = Math.min(0.85, bG);
      meta2[i4 + 2] = Math.min(0.85, bB);
      meta2[i4 + 3] = maxProx;
    }

    hexGeo.setAttribute("aTileMeta1", new THREE.InstancedBufferAttribute(meta1, 4));
    hexGeo.setAttribute("aTileMeta2", new THREE.InstancedBufferAttribute(meta2, 4));
    landMesh.instanceMatrix.needsUpdate = true;

    globeGroup.add(landMesh);
    introStartClock = performance.now();
    statusToastEl.classList.add("is-hidden");
  }

  // Trigger land generation asynchronously so scene & HUD paint immediately
  Promise.resolve()
    .then(() => buildLandTiles())
    .then((tiles) => {
      mountLandTiles(tiles);
    })
    .catch(() => {
      if (!disposed) {
        statusToastEl.textContent = "離線環境：未能載入遠端陸地多邊形，僅顯示定位標記與星環。";
        setTimeout(() => {
          if (!disposed) statusToastEl.classList.add("is-hidden");
        }, 4200);
      }
    });

  // 5. Volumetric Located Beacons (Dual-shell HDR beams + ground rings + landing touchdown)
  const beaconGroup = new THREE.Group();
  globeGroup.add(beaconGroup);

  const hitTargets = [];
  const beaconEntries = [];

  // Shared geometries for beacons
  const coreCylGeo = trackGeo(new THREE.CylinderGeometry(0.0011, 0.0026, 1.0, 10, 1, true));
  coreCylGeo.translate(0, 0.5, 0);
  const sheathCylGeo = trackGeo(new THREE.CylinderGeometry(0.0042, 0.0080, 1.0, 14, 1, true));
  sheathCylGeo.translate(0, 0.5, 0);
  const padPlaneGeo = trackGeo(new THREE.PlaneGeometry(1, 1));
  const hitCapGeo = trackGeo(new THREE.CylinderGeometry(0.02, 0.02, 1.0, 8));
  hitCapGeo.translate(0, 0.5, 0);
  const hitInvisibleMat = trackMat(new THREE.MeshBasicMaterial({ visible: false }));
  const diamondGeo = trackGeo(new THREE.OctahedronGeometry(0.007, 0));

  const colD1 = new THREE.Color(COLORS.d1);
  const colWk = new THREE.Color(COLORS.wk);
  const colOld = new THREE.Color(COLORS.old);
  const colOn = new THREE.Color(COLORS.on);

  for (let i = 0; i < locations.length; i++) {
    const loc = locations[i];
    const anchor = new THREE.Group();
    const surfacePos = loc.normal.clone().multiplyScalar(1.002);
    anchor.position.copy(surfacePos);
    anchor.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), loc.normal);
    beaconGroup.add(anchor);

    const beamHeight = 0.05 + 0.03 * loc.installs;
    const totalLoc = Math.max(1, loc.installs);
    const fracD1 = loc.d1 / totalLoc;
    const fracD1Wk = (loc.d1 + loc.wk) / totalLoc;
    const heroDelay = 0.35 + (sphericalDistRad(loc.lat, loc.lon, HERO_LAT, HERO_LON) / Math.PI) * 0.5;

    const sharedUniforms = {
      uTime: { value: 0 },
      uLanding: { value: isLightMode() ? 1.0 : 0.0 },
      uPulseAmp: { value: isLightMode() ? 0.0 : 1.0 },
      uSelected: { value: 0.0 },
      uFracD1: { value: fracD1 },
      uFracWk: { value: fracD1Wk },
      uHasD1: { value: loc.d1 > 0 ? 1.0 : 0.0 },
      uCountryOnly: { value: loc.isCountryOnly ? 1.0 : 0.0 },
      uColD1: { value: colD1 },
      uColWk: { value: colWk },
      uColOld: { value: colOld },
      uFracOn: { value: 0.0 },
      uColOn: { value: colOn },
      uPrimary: { value: new THREE.Color(loc.primaryColor) }
    };

    // Inner HDR filament core: proportionally stacked by (d1, wk, older) along height!
    const coreMat = trackMat(new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: sharedUniforms,
      vertexShader: `
        uniform float uLanding;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          float grow = smoothstep(0.05, 1.0, uLanding);
          vec3 p = vec3(position.x, position.y * max(0.001, grow), position.z);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uLanding;
        uniform float uSelected;
        uniform float uFracD1;
        uniform float uFracWk;
        uniform vec3 uColD1;
        uniform vec3 uColWk;
        uniform vec3 uColOld;
        uniform float uFracOn;
        uniform vec3 uColOn;
        varying vec2 vUv;

        void main() {
          float y = vUv.y;
          float w1 = 1.0 - smoothstep(uFracD1 - 0.04, uFracD1 + 0.04, y);
          float w2 = smoothstep(uFracD1 - 0.04, uFracD1 + 0.04, y) * (1.0 - smoothstep(uFracWk - 0.04, uFracWk + 0.04, y));
          float w3 = smoothstep(uFracWk - 0.04, uFracWk + 0.04, y);
          vec3 segCol = uColD1 * w1 + uColWk * w2 + uColOld * w3;
          segCol = mix(segCol, uColOn, (1.0 - smoothstep(uFracOn - 0.04, uFracOn + 0.04, y)) * step(0.001, uFracOn));

          float fadeTop = pow(max(1.0 - y, 0.0), 1.35);
          float hotBase = exp(-y * 4.5) * 0.9;
          // HDR luminance > 1.0 drives selective UnrealBloom
          float hdr = (1.85 + hotBase + uSelected * 0.75) * smoothstep(0.0, 0.35, uLanding);
          vec3 finalCol = segCol * hdr + vec3(0.45, 0.42, 0.48) * hotBase * 0.55;

          gl_FragColor = vec4(finalCol * fadeTop, fadeTop * 0.95);
        }
      `
    }));
    const coreMesh = new THREE.Mesh(coreCylGeo, coreMat);
    coreMesh.scale.set(1, beamHeight, 1);
    anchor.add(coreMesh);

    // Outer volumetric sheath (view-angle soft Fresnel volume)
    const sheathMat = trackMat(new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: sharedUniforms,
      vertexShader: `
        uniform float uLanding;
        varying vec2 vUv;
        varying vec3 vWorldNormal;
        varying vec3 vWorldPos;
        void main() {
          vUv = uv;
          float grow = smoothstep(0.05, 1.0, uLanding);
          vec3 p = vec3(position.x * (1.0 + (1.0 - grow) * 0.7), position.y * max(0.001, grow), position.z * (1.0 + (1.0 - grow) * 0.7));
          vec4 wp = modelMatrix * vec4(p, 1.0);
          vWorldPos = wp.xyz;
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uLanding;
        uniform float uSelected;
        uniform float uFracD1;
        uniform float uFracWk;
        uniform vec3 uColD1;
        uniform vec3 uColWk;
        uniform vec3 uColOld;
        uniform float uFracOn;
        uniform vec3 uColOn;
        varying vec2 vUv;
        varying vec3 vWorldNormal;
        varying vec3 vWorldPos;

        void main() {
          vec3 N = normalize(vWorldNormal);
          vec3 V = normalize(cameraPosition - vWorldPos);
          float edgeSoft = pow(max(abs(dot(N, V)), 0.0), 2.2);

          float y = vUv.y;
          float w1 = 1.0 - smoothstep(uFracD1 - 0.08, uFracD1 + 0.08, y);
          float w2 = smoothstep(uFracD1 - 0.08, uFracD1 + 0.08, y) * (1.0 - smoothstep(uFracWk - 0.08, uFracWk + 0.08, y));
          float w3 = smoothstep(uFracWk - 0.08, uFracWk + 0.08, y);
          vec3 segCol = uColD1 * w1 + uColWk * w2 + uColOld * w3;
          segCol = mix(segCol, uColOn, (1.0 - smoothstep(uFracOn - 0.04, uFracOn + 0.04, y)) * step(0.001, uFracOn));

          float vert = exp(-y * 2.6) * (1.0 - smoothstep(0.75, 1.0, y));
          float alpha = edgeSoft * vert * (0.48 + uSelected * 0.28) * smoothstep(0.0, 0.4, uLanding);
          gl_FragColor = vec4(segCol * (1.15 + uSelected * 0.4) * alpha, alpha);
        }
      `
    }));
    const sheathMesh = new THREE.Mesh(sheathCylGeo, sheathMat);
    sheathMesh.scale.set(1, beamHeight * 1.04, 1);
    anchor.add(sheathMesh);

    // Ground contact pad: solid corona + 24h pulse ring for cities, OR wide segmented locus ring for country-only!
    const padSize = loc.isCountryOnly ? 0.13 : 0.06;
    const padMat = trackMat(new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: sharedUniforms,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uLanding;
        uniform float uPulseAmp;
        uniform float uSelected;
        uniform float uHasD1;
        uniform float uCountryOnly;
        uniform vec3 uPrimary;
        varying vec2 vUv;

        void main() {
          vec2 p = (vUv - 0.5) * 2.0;
          float r = length(p);
          if (r > 1.0) discard;

          float ang = atan(p.y, p.x);
          float vis = smoothstep(0.0, 0.25, uLanding);
          float alpha = 0.0;

          if (uCountryOnly > 0.5) {
            // Country-level uncertainty locus: dashed outer boundary ring + hollow inner reticle
            float dash = step(0.0, sin(ang * 12.0));
            float outerRing = exp(-(((r - 0.72) * 24.0) * ((r - 0.72) * 24.0))) * dash * 0.85;
            float innerRing = exp(-(((r - 0.22) * 26.0) * ((r - 0.22) * 26.0))) * 0.95;
            alpha = outerRing + innerRing;
          } else {
            // Pinpoint city disc + soft ground glow
            float core = smoothstep(0.16, 0.04, r) * 1.35;
            float halo = exp(-r * 5.2) * 0.55;
            alpha = core + halo;
          }

          // One-time touchdown shockwave during initial snapshot landing (uLanding 0..1)
          if (uLanding > 0.01 && uLanding < 0.99) {
            float shockR = uLanding * 0.95;
            float shock = exp(-(((r - shockR) * 22.0) * ((r - shockR) * 22.0))) * (1.0 - uLanding) * 1.4;
            alpha += shock;
          }

          // Steady harmonic pulse ring ONLY for state "active in last 24 hours" (not incoming live pings)
          if (uHasD1 > 0.5 && uPulseAmp > 0.01 && uLanding >= 0.98) {
            float phase = fract(uTime * 0.34);
            float pr = 0.16 + phase * 0.76;
            float pulse = exp(-(((r - pr) * 24.0) * ((r - pr) * 24.0))) * sin(phase * 3.14159265) * 0.75 * uPulseAmp;
            alpha += pulse;
          }

          // Selection highlight reticle
          if (uSelected > 0.01) {
            float selRing = exp(-(((r - 0.86) * 26.0) * ((r - 0.86) * 26.0))) * uSelected * 1.1;
            alpha += selRing;
          }

          vec3 col = uPrimary * (1.35 + uSelected * 0.5) * alpha * vis;
          gl_FragColor = vec4(col, clamp(alpha * vis, 0.0, 1.0));
        }
      `
    }));
    const padMesh = new THREE.Mesh(padPlaneGeo, padMat);
    padMesh.rotation.x = -Math.PI / 2;
    padMesh.position.y = 0.0015;
    padMesh.scale.set(padSize, padSize, 1);
    anchor.add(padMesh);

    // Live "online" marker: lime ring and ripples at the foot of the beam. Hidden unless this place has an online install.
    const liveUniforms = {
      uTime: { value: 0 },
      uPulseAmp: { value: isLightMode() ? 0.0 : 1.0 },
      uOn5: { value: 0.0 },
      uArrive: { value: -100.0 },
      uColOn: { value: colOn }
    };
    const liveMat = trackMat(new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: liveUniforms,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uPulseAmp;
        uniform float uOn5;
        uniform float uArrive;
        uniform vec3 uColOn;
        varying vec2 vUv;

        float ringAt(float r, float c, float k) {
          float d = (r - c) * k;
          return exp(-d * d);
        }

        void main() {
          vec2 p = (vUv - 0.5) * 2.0;
          float r = length(p);
          if (r > 1.0) discard;

          // steady ring: this place is online
          float a = ringAt(r, 0.30, 30.0) * 0.95;

          // ripples: slow and single when the last upload is older than 5 minutes, fast and double when uploading now
          float speed = mix(0.20, 0.52, uOn5);
          float ph1 = fract(uTime * speed);
          a += ringAt(r, 0.30 + ph1 * 0.62, 24.0) * (1.0 - ph1) * mix(0.45, 1.0, uOn5) * uPulseAmp;
          float ph2 = fract(uTime * speed + 0.5);
          a += ringAt(r, 0.30 + ph2 * 0.62, 24.0) * (1.0 - ph2) * uOn5 * uPulseAmp;

          // one shockwave when this place comes online while the page is open
          float t = uTime - uArrive;
          if (t > 0.0 && t < 2.6) {
            float q = t / 2.6;
            a += ringAt(r, 0.08 + q * 0.86, 16.0) * (1.0 - q) * 2.2;
          }

          a *= 1.0 - smoothstep(0.9, 1.0, r);
          gl_FragColor = vec4(uColOn * 1.7 * a, clamp(a, 0.0, 1.0));
        }
      `
    }));
    const liveMesh = new THREE.Mesh(padPlaneGeo, liveMat);
    liveMesh.rotation.x = -Math.PI / 2;
    liveMesh.position.y = 0.0022;
    liveMesh.scale.set(0.1, 0.1, 1);
    liveMesh.visible = false;
    anchor.add(liveMesh);

    // Distinct hollow/faceted diamond marker on country-only locus
    if (loc.isCountryOnly) {
      const dMat = trackMat(new THREE.MeshBasicMaterial({
        color: new THREE.Color(loc.primaryColor).multiplyScalar(1.6),
        wireframe: true
      }));
      const dMesh = new THREE.Mesh(diamondGeo, dMat);
      dMesh.position.y = 0.01;
      anchor.add(dMesh);
    }

    // Generous raycast hit target
    const hitMesh = new THREE.Mesh(hitCapGeo, hitInvisibleMat);
    hitMesh.scale.set(1, Math.max(0.1, beamHeight + 0.03), 1);
    hitMesh.userData = { locationIndex: i };
    anchor.add(hitMesh);
    hitTargets.push(hitMesh);

    beaconEntries.push({
      loc,
      liveMesh,
      liveUniforms,
      anchor,
      beamHeight,
      heroDelay,
      uniforms: sharedUniforms,
      labelPosWorld: loc.normal.clone().multiplyScalar(1.002 + beamHeight + 0.018)
    });
  }

  // 6. Stratified Unlocated Population Celestial Ring (unk.n = 99 discrete prisms in 4 separated state arcs)
  const unkRingGroup = new THREE.Group();
  // Gentle astronomical framing tilt outside atmosphere so it frames the globe cleanly
  unkRingGroup.rotation.set(21 * DEG2RAD, -16 * DEG2RAD, -14 * DEG2RAD);
  scene.add(unkRingGroup);

  const unkRingUniforms = {
    uTime: { value: 0 },
    uPulseAmp: { value: isLightMode() ? 0.0 : 1.0 },
    uHighlightCohort: { value: -1.0 }, // -1 none, 0 all, 1 d1, 2 wk, 3 old, 4 nev
    uIntro: { value: isLightMode() ? 1.0 : 0.0 }
  };

  if (unkN > 0) {
    const RING_R = 1.335;
    const cohorts = [
      { id: 1, key: "d1", count: unkD1, color: new THREE.Color(COLORS.d1), hdr: 1.55 },
      { id: 2, key: "wk", count: unkWk, color: new THREE.Color(COLORS.wk), hdr: 1.25 },
      { id: 3, key: "old", count: unkOlder, color: new THREE.Color(COLORS.old), hdr: 0.95 },
      { id: 4, key: "nev", count: unkNever, color: new THREE.Color(COLORS.nev), hdr: 0.65 }
    ].filter((c) => c.count > 0);

    const gapRad = 0.13; // ~7.4° crisp visual separation between the 4 recency cohorts
    const usableRad = Math.PI * 2 - gapRad * cohorts.length;

    const nodeGeo = trackGeo(new THREE.OctahedronGeometry(0.0105, 0));
    nodeGeo.scale(0.82, 1.55, 0.82);

    const nodeColors = new Float32Array(unkN * 3);
    const nodeMeta = new Float32Array(unkN * 3); // cohortId, indexFrac, hdrGain

    const nodeMat = trackMat(new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      uniforms: unkRingUniforms,
      vertexShader: `
        attribute vec3 aNodeColor;
        attribute vec3 aNodeMeta;
        uniform float uTime;
        uniform float uPulseAmp;
        uniform float uHighlightCohort;
        uniform float uIntro;

        varying vec3 vColor;
        varying float vAlpha;

        void main() {
          float cohortId = aNodeMeta.x;
          float phase    = aNodeMeta.y;
          float baseGain = aNodeMeta.z;

          float appear = smoothstep(phase * 0.45, phase * 0.45 + 0.45, uIntro);

          bool anyHi = uHighlightCohort > -0.5;
          bool isTarget = (abs(uHighlightCohort) < 0.1) || (abs(uHighlightCohort - cohortId) < 0.1);
          float hiScale = anyHi ? (isTarget ? 1.48 : 0.68) : 1.0;
          float hiGain  = anyHi ? (isTarget ? 1.65 : 0.28) : 1.0;

          // Subtle harmonic breath ONLY on 24h-active unlocated installs (cohortId == 1)
          float breath = 1.0;
          if (abs(cohortId - 1.0) < 0.1) {
            breath += 0.24 * sin(uTime * 2.3 + phase * 18.0) * uPulseAmp;
          }

          vec4 wp = modelMatrix * instanceMatrix * vec4(position * appear * hiScale, 1.0);
          gl_Position = projectionMatrix * viewMatrix * wp;

          // Subtle atmospheric depth attenuation for back half of orbital archive
          float camDist = length(cameraPosition);
          float nodeDist = length(cameraPosition - wp.xyz);
          float depthDim = smoothstep(camDist + 0.9, camDist - 0.6, nodeDist);

          vColor = aNodeColor * baseGain * hiGain * breath * mix(0.45, 1.0, depthDim);
          vAlpha = appear * mix(0.42, 0.96, depthDim) * (anyHi && !isTarget ? 0.35 : 1.0);
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          gl_FragColor = vec4(vColor, vAlpha);
        }
      `
    }));

    const unkInstMesh = new THREE.InstancedMesh(nodeGeo, nodeMat, unkN);
    const m4 = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scale = new THREE.Vector3(1, 1, 1);
    const up = new THREE.Vector3(0, 1, 0);

    // Also build fine graduated arc guide rails for each of the 4 cohort segments
    let cursorAngle = -Math.PI * 0.65;
    let nodeIdx = 0;

    for (let c = 0; c < cohorts.length; c++) {
      const coh = cohorts[c];
      const span = usableRad * (coh.count / unkN);
      const startA = cursorAngle;
      const endA = cursorAngle + span;

      // Subtle arc rail behind this cohort's discrete nodes
      const arcPts = [];
      const arcSteps = Math.max(8, Math.ceil(span * 36));
      for (let s = 0; s <= arcSteps; s++) {
        const a = startA + (span * s) / arcSteps;
        arcPts.push(new THREE.Vector3(Math.cos(a) * RING_R, 0, Math.sin(a) * RING_R));
      }
      const arcGeo = trackGeo(new THREE.BufferGeometry().setFromPoints(arcPts));
      const arcMat = trackMat(new THREE.LineBasicMaterial({
        color: coh.color,
        transparent: true,
        opacity: 0.24
      }));
      unkRingGroup.add(new THREE.Line(arcGeo, arcMat));

      for (let k = 0; k < coh.count; k++) {
        const t = coh.count === 1 ? 0.5 : k / (coh.count - 1);
        // Inset slightly from segment ends when count > 1
        const pad = coh.count > 1 ? Math.min(0.015, span * 0.06) : 0;
        const ang = (startA + pad) + t * Math.max(0, span - pad * 2);

        pos.set(Math.cos(ang) * RING_R, 0, Math.sin(ang) * RING_R);
        quat.setFromAxisAngle(up, -ang);
        m4.compose(pos, quat, scale);
        unkInstMesh.setMatrixAt(nodeIdx, m4);

        nodeColors[nodeIdx * 3] = coh.color.r;
        nodeColors[nodeIdx * 3 + 1] = coh.color.g;
        nodeColors[nodeIdx * 3 + 2] = coh.color.b;

        nodeMeta[nodeIdx * 3] = coh.id;
        nodeMeta[nodeIdx * 3 + 1] = nodeIdx / Math.max(1, unkN);
        nodeMeta[nodeIdx * 3 + 2] = coh.hdr;
        nodeIdx++;
      }

      cursorAngle = endA + gapRad;
    }

    nodeGeo.setAttribute("aNodeColor", new THREE.InstancedBufferAttribute(nodeColors, 3));
    nodeGeo.setAttribute("aNodeMeta", new THREE.InstancedBufferAttribute(nodeMeta, 3));
    unkInstMesh.instanceMatrix.needsUpdate = true;
    unkRingGroup.add(unkInstMesh);
  }

  // 7. Build Projected Pill Labels & Accessible Side List Buttons
  const pillRecords = locations.map((loc, i) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "city-pill" + (loc.isCountryOnly ? " is-country-only" : "");
    btn.setAttribute(
      "aria-label",
      loc.isCountryOnly
        ? `${loc.cityZh}（城市未知），${loc.installs} 個安裝`
        : `${loc.cityZh}，${loc.installs} 個安裝`
    );

    const dotClass = loc.isCountryOnly ? "pill-dot is-hollow" : "pill-dot";
    const dotStyle = loc.isCountryOnly
      ? `color:${loc.primaryColor}`
      : `background:${loc.primaryColor}; box-shadow:0 0 8px ${loc.primaryColor}`;
    const unkTag = loc.isCountryOnly ? `<span class="pill-tag-unk">城市未知</span>` : "";

    btn.innerHTML = `
      <span class="city-pill-inner">
        <span class="${dotClass}" style="${dotStyle}"></span>
        <span class="pill-name">${escapeHtml(loc.cityZh)}</span>
        <span class="pill-live" hidden></span>
        ${unkTag}
        <span class="pill-count">${loc.installs}</span>
      </span>
    `;

    btn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      selectLocation(i, true);
    });

    labelsWrap.appendChild(btn);

    const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
    line.setAttribute("stroke", "rgba(185, 212, 248, 0.42)");
    line.setAttribute("stroke-width", "1");
    line.setAttribute("stroke-dasharray", loc.isCountryOnly ? "2 2" : "none");
    line.style.opacity = "0";
    leadersSvg.appendChild(line);

    return {
      loc,
      index: i,
      el: btn,
      lineEl: line,
      offsetY: 0,
      targetOffsetY: 0,
      width: 92,
      height: 30
    };
  });

  const rowButtonsByIdx = new Map();
  const rowSort = (a, b) => (
    b.on5 - a.on5 || b.on - a.on || b.installs - a.installs || b.d1 - a.d1 || b.wk - a.wk || a.idx - b.idx
  );
  function renderRow(loc) {
    const btn = rowButtonsByIdx.get(loc.idx);
    if (!btn) return;
    const totalLoc = Math.max(1, loc.installs);
    const on = isLive() ? loc.on : 0;
    const activeSubText = on > 0
      ? `線上 ${on}`
      : (loc.d1 > 0 ? `24h 有上傳 ${loc.d1}` : (loc.wk > 0 ? `7d 有上傳 ${loc.wk}` : `超過 7 日`));
    const dotColor = on > 0 ? COLORS.on : loc.primaryColor;
    const indicatorClass = loc.isCountryOnly ? "row-indicator is-country" : "row-indicator";
    const indicatorStyle = loc.isCountryOnly
      ? (on > 0 ? `border-color:${dotColor}` : "")
      : `background:${dotColor}; box-shadow:0 0 8px ${dotColor}`;
    const ccLabel = loc.regionCode || loc.cc;
    const unkBadge = loc.isCountryOnly ? `<span class="row-unk-badge">城市未知</span>` : "";
    btn.classList.toggle("is-live", on > 0);
    btn.innerHTML = `
      <span class="${indicatorClass}" style="${indicatorStyle}"></span>
      <span class="row-main">
        <span class="row-title-line">
          <span class="row-city">${escapeHtml(loc.cityZh)}</span>
          ${unkBadge}
          <span class="row-cc">${escapeHtml(ccLabel)}</span>
        </span>
        <span class="row-mini-stack" aria-hidden="true">
          <span style="width:${pct(on, totalLoc)}%; background:var(--c-on)"></span>
          <span style="width:${pct(Math.max(0, loc.d1 - on), totalLoc)}%; background:var(--c-d1)"></span>
          <span style="width:${pct(loc.wk, totalLoc)}%; background:var(--c-wk)"></span>
          <span style="width:${pct(loc.older, totalLoc)}%; background:var(--c-old)"></span>
        </span>
      </span>
      <span class="row-right">
        <span class="row-count">${loc.installs}</span>
        <span class="row-sub-active">${escapeHtml(activeSubText)}</span>
      </span>
    `;
  }
  for (const loc of locations) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "city-row-btn";
    btn.addEventListener("click", () => {
      selectLocation(loc.idx, true);
    });
    rowButtonsByIdx.set(loc.idx, btn);
  }
  function renderRows() {
    const keep = cityListEl.scrollTop;
    const order = [...locations].sort(isLive() ? rowSort : (a, b) => (b.installs - a.installs || b.d1 - a.d1 || b.wk - a.wk || a.idx - b.idx));
    for (const loc of order) renderRow(loc);
    const want = order.map((loc) => rowButtonsByIdx.get(loc.idx));
    const have = Array.from(cityListEl.children);
    if (have.length !== want.length || want.some((b, i) => b !== have[i])) {
      for (const b of want) cityListEl.appendChild(b);
      cityListEl.scrollTop = keep;
    }
  }

  // ---- live layer: what "online" looks like, applied in place whenever new numbers arrive ----
  function measurePills() {
    requestAnimationFrame(() => {
      if (disposed) return;
      for (const rec of pillRecords) {
        const inner = rec.el.querySelector(".city-pill-inner");
        if (!inner) continue;
        const rect = inner.getBoundingClientRect();
        if (rect.width > 10) { rec.width = rect.width + 6; rec.height = rect.height + 5; }
      }
    });
  }
  function applyLive(arrivals) {
    const elapsedNow = (performance.now() - mountClock) * 0.001;
    const live = isLive();
    for (let i = 0; i < beaconEntries.length; i++) {
      const entry = beaconEntries[i];
      const loc = entry.loc;
      const on = live ? loc.on : 0;
      entry.uniforms.uFracOn.value = on / Math.max(1, loc.installs);
      entry.uniforms.uPrimary.value.set(on > 0 ? COLORS.on : loc.primaryColor);
      entry.liveMesh.visible = on > 0;
      entry.liveUniforms.uOn5.value = (live && loc.on5 > 0) ? 1.0 : 0.0;
      if (on > 0 && arrivals && arrivals.indexOf(loc.idx) >= 0) entry.liveUniforms.uArrive.value = elapsedNow;

      const rec = pillRecords[i];
      const color = on > 0 ? COLORS.on : loc.primaryColor;
      rec.el.classList.toggle("is-live", on > 0);
      const dot = rec.el.querySelector(".pill-dot");
      if (dot) {
        if (loc.isCountryOnly) { dot.style.color = color; }
        else { dot.style.background = color; dot.style.boxShadow = `0 0 8px ${color}`; }
      }
      const tag = rec.el.querySelector(".pill-live");
      if (tag) { tag.hidden = !(on > 0); tag.textContent = on > 1 ? `線上 ${on}` : "線上"; }
      rec.el.setAttribute("aria-label", `${loc.cityZh}${loc.isCountryOnly ? "（城市未知）" : ""}，${loc.installs} 個安裝${on > 0 ? `，線上 ${on}` : ""}`);
    }
    renderRows();
    measurePills();
  }
  // When the summary card and the detail card do not both fit in the height, the detail card moves beside the summary instead of being cut off.
  // The globe is then centred in what is left of the gap, so the selected place is not under the card.
  function placeDetailCard() {
    detailCardEl.classList.remove("is-side");
    detailCardEl.style.left = "";
    if (detailCardEl.classList.contains("is-open") && viewportW >= 960) {
      const hdr = rootEl.querySelector(".hud-header").getBoundingClientRect();
      const box = rootEl.getBoundingClientRect();
      const card = detailCardEl.getBoundingClientRect();
      if (hdr.bottom + 12 + card.height > box.bottom - 12) {
        detailCardEl.classList.add("is-side");
        detailCardEl.style.left = Math.round(hdr.right - box.left + 12) + "px";
      }
    }
    applyCameraFramingOffset();
  }
  const onlineTotal = () => locations.reduce((acc, loc) => acc + loc.on, 0) + unkOn;
  const onlineNow = () => locations.reduce((acc, loc) => acc + loc.on5, 0) + unkOn5;
  const STATUS_TEXT = {
    http_401: "這個瀏覽器的登入過期了，重新整理頁面再登入一次。",
    http_403: "這個帳號不是擁有者帳號，看不到數字。",
    http_503: "伺服器沒有接上資料庫（Supabase 沒有設定）。",
    network: "連不到 wasfun.lol，會自動再試。",
    bad_data: "伺服器回來的內容讀不懂。"
  };
  function renderStatus() {
    const badge = rootEl.querySelector(".live-badge");
    const timeEl = rootEl.querySelector(".live-time");
    const strip = rootEl.querySelector(".live-strip");
    const numEl = rootEl.querySelector(".live-num");
    const subEl = rootEl.querySelector(".live-sub");
    const btn = rootEl.querySelector(".live-btn");
    const dockMeta = rootEl.querySelector(".dock-meta");
    const mode = status.mode;
    badge.classList.remove("is-live", "is-warn", "is-off");
    btn.hidden = true;
    let sub = "";
    if (mode === "live") {
      const n = onlineTotal(), n5 = onlineNow();
      badge.classList.add((status.manual || status.test) ? "is-warn" : "is-live");
      badge.textContent = status.test ? "測試畫面 · 假資料" : (status.manual ? "手動更新" : "即時 · 每分鐘更新");
      if (status.manual) { btn.hidden = false; btn.disabled = !!status.busy; btn.textContent = status.busy ? "更新中…" : "更新數字"; }
      timeEl.textContent = status.test ? "線上狀態是編的，只用來檢查畫面" : `更新於 ${asofText}（台北）`;
      numEl.textContent = String(n);
      sub = n > 0 ? `其中 ${n5} 個近 5 分鐘內有上傳` : "現在沒有";
      if (unkOn > 0) sub += `；${unkOn} 個沒有地點`;
    } else {
      numEl.textContent = "—";
      if (mode === "connecting") {
        badge.classList.add("is-off");
        badge.textContent = "連線中…";
        timeEl.textContent = `先顯示 ${asofText}（台北）的快照`;
        sub = status.slow ? "還在等伺服器回應。" : "正在向伺服器取最新數字。";
      } else if (mode === "stale") {
        badge.classList.add("is-warn");
        badge.textContent = "連線中斷";
        timeEl.textContent = `最後更新 ${asofText}（台北）`;
        sub = status.manual ? "每次查詢都要你允許，按一下更新。" : "超過 4 分鐘沒拿到新數字，線上數先不顯示，會自動再試。";
        if (status.manual) { btn.hidden = false; btn.disabled = !!status.busy; btn.textContent = status.busy ? "更新中…" : "更新數字"; }
      } else if (mode === "approval") {
        badge.classList.add("is-warn");
        badge.textContent = "等你允許";
        timeEl.textContent = `先顯示 ${asofText}（台北）的快照`;
        sub = "查詢資料庫需要你允許一次。";
        btn.hidden = false;
        btn.disabled = !!status.busy;
        btn.textContent = status.busy ? "連線中…" : "連線即時資料";
      } else if (mode === "denied" || mode === "error") {
        badge.classList.add("is-warn");
        badge.textContent = mode === "denied" ? "沒有連線" : "連線失敗";
        timeEl.textContent = `顯示 ${asofText}（台北）的快照`;
        sub = STATUS_TEXT[status.code] || (status.code ? `沒辦法取即時數字（${status.code}）。` : "沒辦法取即時數字。");
        if (mode === "error") { btn.hidden = false; btn.disabled = !!status.busy; btn.textContent = status.busy ? "連線中…" : "再試一次"; }
      } else {
        badge.classList.add("is-off");
        badge.textContent = "快照 · 非即時";
        timeEl.textContent = `資料時間 ${asofText}（台北）`;
        sub = status.message ? String(status.message) : "這個畫面沒有連到伺服器，只有快照。";
      }
    }
    strip.classList.toggle("is-idle", mode !== "live");
    subEl.textContent = sub;
    renderSite();
    placeDetailCard();
    if (dockMeta) {
      dockMeta.textContent = "";
      dockMeta.append(`共 ${locatedSum} 個安裝`);
      if (mode === "live") {
        const s = document.createElement("span");
        s.className = "dock-live";
        s.textContent = ` · 線上 ${onlineTotal() - unkOn}`;
        dockMeta.append(s);
      }
    }
  }
  const asofNote = () => (isLive()
    ? `這是 ${escapeHtml(asofText)}（台北）的數字。`
    : `${escapeHtml(asofText)}（台北）的快照，不是即時畫面。`);
  const liveRows = (on, on5) => (isLive() ? `
        <div class="detail-stat-row">
          <span class="detail-stat-left"><span class="state-swatch" style="background:var(--c-on)"></span>線上（近 30 分鐘有上傳）</span>
          <span class="detail-stat-val">${on}</span>
        </div>
        <div class="detail-stat-row">
          <span class="detail-stat-left"><span class="state-swatch" style="background:var(--c-on); opacity:0.55"></span>其中近 5 分鐘內有上傳</span>
          <span class="detail-stat-val">${on5}</span>
        </div>` : "");

  // 8. Selection, Detail Card & Cinematic Camera Flight State
  let selectedLocIdx = -1;
  let selectedCohortKey = null; // 'all' | 'd1' | 'wk' | 'old' | 'nev' | null
  let lastInteractionAt = 0;

  let flight = null; // { startDir, endDir, startDist, endDist, pullBack, startTime, duration }

  function startCameraFlight(targetDir, targetDist, durationMs = 1150) {
    const curPos = camera.position.clone();
    const startDist = curPos.length();
    const startDir = curPos.normalize();
    const endDir = targetDir.clone().normalize();

    if (prefersReducedMotion) {
      camera.position.copy(endDir.multiplyScalar(targetDist));
      controls.update();
      flight = null;
      return;
    }

    const angle = Math.acos(Math.min(1, Math.max(-1, startDir.dot(endDir))));
    const pullBack = Math.min(0.75, (angle / Math.PI) * 0.85);
    flight = {
      startQuat: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), startDir),
      endQuat: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), endDir),
      startDist,
      endDist: targetDist,
      pullBack,
      startTime: performance.now(),
      duration: Math.max(650, durationMs * (0.65 + 0.55 * (angle / Math.PI)))
    };
  }

  function syncSelectionUI() {
    for (let i = 0; i < beaconEntries.length; i++) {
      const active = i === selectedLocIdx ? 1.0 : 0.0;
      beaconEntries[i].uniforms.uSelected.value = active;
      pillRecords[i].el.classList.toggle("is-selected", i === selectedLocIdx);
      const rowBtn = rowButtonsByIdx.get(i);
      if (rowBtn) rowBtn.classList.toggle("is-selected", i === selectedLocIdx);
    }

    if (selectedLocIdx >= 0) {
      const loc = locations[selectedLocIdx];
      tileUniforms.uFocusDir.value.copy(loc.normal);
      tileUniforms.uHasFocus.value = 1.0;
      oceanUniforms.uFocusDir.value.copy(loc.normal);
      oceanUniforms.uHasFocus.value = 1.0;
    } else {
      tileUniforms.uHasFocus.value = 0.0;
      oceanUniforms.uHasFocus.value = 0.0;
    }

    const cohortMap = { all: 0, d1: 1, wk: 2, old: 3, nev: 4 };
    unkRingUniforms.uHighlightCohort.value = selectedCohortKey ? cohortMap[selectedCohortKey] : -1.0;
    for (const btn of cohortButtons) {
      const k = btn.getAttribute("data-cohort");
      btn.classList.toggle("is-active", selectedCohortKey === "all" || selectedCohortKey === k);
    }
  }

  function closeDetailCard() {
    selectedLocIdx = -1;
    selectedCohortKey = null;
    detailCardEl.classList.remove("is-open");
    detailCardEl.innerHTML = "";
    placeDetailCard();
    syncSelectionUI();
  }

  function selectLocation(idx, flyCamera = true, quiet = false) {
    if (idx < 0 || idx >= locations.length) return;
    if (!quiet) lastInteractionAt = performance.now();
    selectedLocIdx = idx;
    selectedCohortKey = null;
    syncSelectionUI();

    const loc = locations[idx];
    const rowBtn = rowButtonsByIdx.get(idx);
    if (rowBtn && !quiet) {
      rowBtn.scrollIntoView({ block: "nearest", behavior: prefersReducedMotion ? "auto" : "smooth" });
    }

    if (flyCamera) {
      const zoomDist = loc.isCountryOnly
        ? (viewportW < 600 ? 3.2 : 2.9)
        : (viewportW < 600 ? 3.0 : 2.6);
      startCameraFlight(loc.normal, zoomDist, 1100);
    }

    const coordText = loc.isCountryOnly
      ? `國家中心點 (${loc.lat.toFixed(1)}°, ${loc.lon.toFixed(1)}°)`
      : `${Math.abs(loc.lat).toFixed(1)}°${loc.lat >= 0 ? "N" : "S"} · ${Math.abs(loc.lon).toFixed(1)}°${loc.lon >= 0 ? "E" : "W"}`;

    const subOrigin = loc.isCountryOnly
      ? `${escapeHtml(loc.cc)} · <span class="pill-tag-unk">城市未知</span>`
      : `${escapeHtml(loc.countryZh)} (${escapeHtml(loc.regionCode || loc.cc)})${loc.rawCity && loc.rawCity !== loc.cityZh ? ` · ${escapeHtml(String(loc.rawCity))}` : ""}`;

    const footNote = loc.isCountryOnly
      ? "Cloudflare 只給了國家，沒有城市與經緯度，所以用虛線範圍畫在國家中心，不代表實際位置。"
      : `地點是 Cloudflare 依上傳連線判斷的，約 10 公里內，不一定是玩家實際所在。${asofNote()}`;

    detailCardEl.innerHTML = `
      <div class="detail-top">
        <div class="detail-heading">
          <div class="detail-eyebrow">${subOrigin} · ${escapeHtml(coordText)}</div>
          <h3 class="detail-title">${escapeHtml(loc.isCountryOnly ? `${loc.cityZh}（城市未知）` : loc.cityZh)}</h3>
        </div>
        <button type="button" class="detail-close" aria-label="關閉詳情卡片" title="關閉">✕</button>
      </div>
      <div class="detail-total-row">
        <span class="detail-total-label">該地點總安裝數</span>
        <span class="detail-total-num">${loc.installs}</span>
      </div>
      <div class="detail-breakdown">${liveRows(loc.on, loc.on5)}
        <div class="detail-stat-row">
          <span class="detail-stat-left"><span class="state-swatch" style="background:var(--c-d1)"></span>過去 24 小時內有上傳</span>
          <span class="detail-stat-val">${loc.d1}</span>
        </div>
        <div class="detail-stat-row">
          <span class="detail-stat-left"><span class="state-swatch" style="background:var(--c-wk)"></span>過去 7 日內有上傳（不含近 24h）</span>
          <span class="detail-stat-val">${loc.wk}</span>
        </div>
        <div class="detail-stat-row">
          <span class="detail-stat-left"><span class="state-swatch" style="background:var(--c-old)"></span>超過 7 日沒上傳</span>
          <span class="detail-stat-val">${loc.older}</span>
        </div>
      </div>
      <p class="detail-note">${footNote}</p>
    `;
    detailCardEl.classList.add("is-open");
    placeDetailCard();
    const closeBtn = detailCardEl.querySelector(".detail-close");
    if (closeBtn) closeBtn.addEventListener("click", closeDetailCard);
  }

  function selectUnlocatedCohort(cohortKey) {
    lastInteractionAt = performance.now();
    selectedLocIdx = -1;
    selectedCohortKey = (selectedCohortKey === cohortKey) ? null : cohortKey;
    syncSelectionUI();

    if (!selectedCohortKey) {
      detailCardEl.classList.remove("is-open");
      detailCardEl.innerHTML = "";
      return;
    }

    // Frame full celestial ring cleanly
    const curDir = camera.position.clone().normalize();
    const ringDist = viewportW < 600 ? 3.55 : 3.05;
    startCameraFlight(curDir, ringDist, 850);

    const labels = {
      all: "全部未定位安裝群體",
      d1: "未定位 · 過去 24 小時內有上傳",
      wk: "未定位 · 過去 7 日內有上傳",
      old: "未定位 · 超過 7 日（較早）",
      nev: "未定位 · 從未上傳"
    };
    const counts = {
      all: unkN,
      d1: unkD1,
      wk: unkWk,
      old: unkOlder,
      nev: unkNever
    };

    detailCardEl.innerHTML = `
      <div class="detail-top">
        <div class="detail-heading">
          <div class="detail-eyebrow">無地理座標群體 · 外圍四段分層星環</div>
          <h3 class="detail-title">${escapeHtml(labels[selectedCohortKey])}</h3>
        </div>
        <button type="button" class="detail-close" aria-label="關閉詳情卡片" title="關閉">✕</button>
      </div>
      <div class="detail-total-row">
        <span class="detail-total-label">${selectedCohortKey === "all" ? "未定位總安裝數" : "此狀態安裝數"}</span>
        <span class="detail-total-num">${counts[selectedCohortKey]}</span>
      </div>
      <div class="detail-breakdown">
        <div class="detail-stat-row">
          <span class="detail-stat-left"><span class="state-swatch" style="background:var(--c-d1)"></span>過去 24 小時內有上傳</span>
          <span class="detail-stat-val">${unkD1}</span>
        </div>
        <div class="detail-stat-row">
          <span class="detail-stat-left"><span class="state-swatch" style="background:var(--c-wk)"></span>過去 7 日內有上傳（不含近 24h）</span>
          <span class="detail-stat-val">${unkWk}</span>
        </div>
        <div class="detail-stat-row">
          <span class="detail-stat-left"><span class="state-swatch" style="background:var(--c-old)"></span>超過 7 日沒上傳</span>
          <span class="detail-stat-val">${unkOlder}</span>
        </div>
        <div class="detail-stat-row">
          <span class="detail-stat-left"><span class="state-swatch" style="background:var(--c-nev)"></span>從未上傳</span>
          <span class="detail-stat-val">${unkNever}</span>
        </div>
      </div>
      <p class="detail-note">這 ${unkN} 個安裝在開始記地點（12/07 傍晚）之後還沒上傳過，所以沒有地點，下次上傳就會落地。外圈一格代表一個安裝，依最後上傳時間分成四段。</p>
    `;
    detailCardEl.classList.add("is-open");
    placeDetailCard();
    const closeBtn = detailCardEl.querySelector(".detail-close");
    if (closeBtn) closeBtn.addEventListener("click", closeDetailCard);
  }

  // Wire HUD controls
  for (const btn of cohortButtons) {
    btn.addEventListener("click", () => {
      selectUnlocatedCohort(btn.getAttribute("data-cohort"));
    });
  }
  if (unkAllBtn) {
    unkAllBtn.addEventListener("click", () => selectUnlocatedCohort("all"));
  }

  const zoomInBtn = rootEl.querySelector('[data-action="zoom-in"]');
  const zoomOutBtn = rootEl.querySelector('[data-action="zoom-out"]');
  const resetBtn = rootEl.querySelector('[data-action="reset"]');

  const stepZoom = (factor) => {
    lastInteractionAt = performance.now();
    const curDist = camera.position.length();
    const targetDist = Math.min(controls.maxDistance, Math.max(controls.minDistance, curDist * factor));
    startCameraFlight(camera.position.clone().normalize(), targetDist, 420);
  };

  zoomInBtn.addEventListener("click", () => stepZoom(0.8));
  zoomOutBtn.addEventListener("click", () => stepZoom(1.25));
  resetBtn.addEventListener("click", () => {
    closeDetailCard();
    lastInteractionAt = 0;
    startCameraFlight(latLonToVec3(HERO_LAT, HERO_LON, 1), getDefaultDistance(), 1050);
  });

  // Pointer drag vs click raycasting on 3D markers
  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();
  let downX = 0;
  let downY = 0;
  let downTime = 0;
  let userDragging = false;

  const onControlStart = () => {
    flight = null; // Immediate manual override whenever user drags or wheels
    userDragging = true;
    lastInteractionAt = performance.now();
    canvasWrap.classList.add("is-dragging");
  };

  const onControlEnd = () => {
    userDragging = false;
    lastInteractionAt = performance.now();
    canvasWrap.classList.remove("is-dragging");
  };

  controls.addEventListener("start", onControlStart);
  controls.addEventListener("end", onControlEnd);

  const onPointerDown = (ev) => {
    downX = ev.clientX;
    downY = ev.clientY;
    downTime = performance.now();
  };

  const onPointerUp = (ev) => {
    const dist = Math.hypot(ev.clientX - downX, ev.clientY - downY);
    const dt = performance.now() - downTime;
    if (dist > 6 || dt > 450) return;

    const rect = renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    pointerNdc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;

    raycaster.setFromCamera(pointerNdc, camera);
    const hits = raycaster.intersectObjects(hitTargets, false);
    if (hits.length > 0) {
      const hitIdx = hits[0].object.userData.locationIndex;
      if (typeof hitIdx === "number") {
        selectLocation(hitIdx, true);
      }
    }
  };

  const onKeyDown = (ev) => {
    if (ev.key === "Escape" && (selectedLocIdx >= 0 || selectedCohortKey)) {
      closeDetailCard();
    }
  };

  renderer.domElement.addEventListener("pointerdown", onPointerDown);
  renderer.domElement.addEventListener("pointerup", onPointerUp);
  window.addEventListener("keydown", onKeyDown);

  // Resize & Reduced-Motion Adaptation
  const applyResponsiveMode = () => {
    const light = isLightMode();
    starUniforms.uTwinkle.value = light ? 0.0 : 1.0;
    tileUniforms.uPulseAmp.value = light ? 0.0 : 1.0;
    unkRingUniforms.uPulseAmp.value = light ? 0.0 : 1.0;
    for (const b of beaconEntries) {
      b.uniforms.uPulseAmp.value = light ? 0.0 : 1.0;
      b.liveUniforms.uPulseAmp.value = light ? 0.0 : 1.0;
    }
    bloomPass.strength = light ? 0.34 : 0.72;
    opticalPass.uniforms.uChroma.value = light ? 0.0 : 0.00095;
    opticalPass.uniforms.uGrain.value = light ? 0.009 : 0.015;
    if (light) {
      controls.autoRotate = false;
      tileUniforms.uIntro.value = 1.0;
      unkRingUniforms.uIntro.value = 1.0;
      for (const b of beaconEntries) b.uniforms.uLanding.value = 1.0;
    }
  };

  const handleResize = () => {
    if (disposed) return;
    const w = container.clientWidth || window.innerWidth || 1200;
    const h = container.clientHeight || window.innerHeight || 800;
    if (w <= 0 || h <= 0) return;
    viewportW = w;
    viewportH = h;

    const nextDpr = Math.min(window.devicePixelRatio || 1, 2);
    starUniforms.uPixelRatio.value = nextDpr;
    renderer.setPixelRatio(nextDpr);
    renderer.setSize(viewportW, viewportH);
    composer.setPixelRatio(nextDpr);
    composer.setSize(viewportW, viewportH);
    bloomPass.resolution.set(viewportW, viewportH);

    applyCameraFramingOffset();
    applyResponsiveMode();
    placeDetailCard();
  };

  const resizeObserver = new ResizeObserver(handleResize);
  resizeObserver.observe(container);

  const onMotionChange = (e) => {
    prefersReducedMotion = e.matches;
    applyResponsiveMode();
  };
  reducedMotionQuery.addEventListener("change", onMotionChange);

  // 9. Collision-Resolved 2D Pill Label Projection
  const tmpProj = new THREE.Vector3();
  const tmpToCam = new THREE.Vector3();
  const tmpSlerpQ = new THREE.Quaternion();
  const zAxis = new THREE.Vector3(0, 0, 1);

  function updateProjectedLabels(dt) {
    const visible = [];
    const camPos = camera.position;

    for (let i = 0; i < pillRecords.length; i++) {
      const rec = pillRecords[i];
      const bEntry = beaconEntries[i];
      const landingVal = bEntry.uniforms.uLanding.value;

      tmpToCam.copy(camPos).sub(rec.loc.normal).normalize();
      const horizonDot = rec.loc.normal.dot(tmpToCam);

      // Smooth fade across planetary horizon limb
      const limbAlpha = THREE.MathUtils.smoothstep(horizonDot, -0.02, 0.22) * THREE.MathUtils.smoothstep(landingVal, 0.35, 0.95);
      if (limbAlpha <= 0.015) {
        rec.el.style.opacity = "0";
        rec.el.style.pointerEvents = "none";
        rec.lineEl.style.opacity = "0";
        continue;
      }

      tmpProj.copy(bEntry.labelPosWorld).project(camera);
      if (tmpProj.z > 1.0) {
        rec.el.style.opacity = "0";
        rec.el.style.pointerEvents = "none";
        rec.lineEl.style.opacity = "0";
        continue;
      }

      const sx = (tmpProj.x * 0.5 + 0.5) * viewportW;
      const sy = (-tmpProj.y * 0.5 + 0.5) * viewportH;

      rec.sx = sx;
      rec.sy = sy;
      rec.alpha = (i === selectedLocIdx) ? 1.0 : limbAlpha;
      rec.targetOffsetY = 0;
      visible.push(rec);
    }

    // Busiest places claim their spot first (online, then installs); ties stack top to bottom.
    const pillRank = (r) => r.site ? 0 : (isLive() ? (r.loc.on5 || 0) * 1000 + (r.loc.on || 0) * 100 : 0) + (r.loc.installs || 0);
    visible.sort((a, b) => pillRank(b) - pillRank(a) || a.sy - b.sy || a.index - b.index);

    const placed = [];
    // Place selected pill first at zero offset so the inspected location stays locked
    for (let i = 0; i < visible.length; i++) {
      if (visible[i].index === selectedLocIdx) {
        visible[i].targetOffsetY = 0;
        placed.push(visible[i]);
      }
    }

    for (let i = 0; i < visible.length; i++) {
      const cur = visible[i];
      if (cur.index === selectedLocIdx) continue;

      let candY = cur.sy - 12; // default hover slightly above beacon tip
      // Push down below every placed pill it touches until clear. Only ever downward: the earlier up-or-down nudge
      // could bounce between two neighbours and leave three close cities stacked on top of each other.
      for (let pass = 0; pass <= placed.length; pass++) {
        let collided = false;
        for (let p = 0; p < placed.length; p++) {
          const other = placed[p];
          const otherY = other.sy + other.targetOffsetY;
          const minDx = (cur.width + other.width) * 0.5 + 4;
          const minDy = (cur.height + other.height) * 0.5 + 3;
          if (Math.abs(cur.sx - other.sx) < minDx && Math.abs(candY - otherY) < minDy) {
            candY = otherY + minDy;
            collided = true;
          }
        }
        if (!collided) break;
      }

      cur.targetOffsetY = candY - cur.sy;
      // A pill that would land far from its beam is left off at this zoom (the beam, the list and a click still show it):
      // in a crowded region a long cascade of labels is harder to read than fewer labels in the right places.
      if (candY - cur.sy > PILL_MAX_PUSH) { cur.crowded = true; continue; }
      cur.crowded = false;
      placed.push(cur);
    }

    placeSite(placed, visible, dt);

    const damp = prefersReducedMotion ? 1.0 : (1.0 - Math.exp(-18.0 * dt));

    for (let i = 0; i < visible.length; i++) {
      const rec = visible[i];
      rec.offsetY += (rec.targetOffsetY - rec.offsetY) * damp;
      const drawX = rec.sx;
      const drawY = rec.sy + rec.offsetY;

      if (rec.crowded) {
        rec.el.style.opacity = "0";
        rec.el.style.pointerEvents = "none";
        rec.lineEl.style.opacity = "0";
        continue;
      }
      rec.el.style.opacity = rec.alpha.toFixed(3);
      rec.el.style.pointerEvents = (rec.alpha > 0.28 && !rec.site) ? "auto" : "none";
      rec.el.style.transform = `translate3d(${drawX.toFixed(1)}px, ${drawY.toFixed(1)}px, 0) translate(-50%, -50%)`;
      rec.el.style.zIndex = rec.index === selectedLocIdx ? "12" : "3";

      const disp = Math.abs(rec.offsetY);
      if (disp > 15 && rec.alpha > 0.2) {
        rec.lineEl.setAttribute("x1", rec.sx.toFixed(1));
        rec.lineEl.setAttribute("y1", rec.sy.toFixed(1));
        rec.lineEl.setAttribute("x2", drawX.toFixed(1));
        rec.lineEl.setAttribute("y2", drawY.toFixed(1));
        rec.lineEl.style.opacity = (rec.alpha * 0.78).toFixed(3);
      } else {
        rec.lineEl.style.opacity = "0";
      }
    }
  }

  // 10. Main Render Loop

  function animate(now) {
    if (disposed) return;
    rafId = requestAnimationFrame(animate);

    const dt = Math.min(0.05, Math.max(0.001, (now - prevTime) * 0.001));
    prevTime = now;
    const elapsed = (now - mountClock) * 0.001;

    // Intro assembly & beacon landing timelines (one-time snapshot reveal)
    if (skipIntro) {
      tileUniforms.uIntro.value = 1.0;
      unkRingUniforms.uIntro.value = 1.0;
      for (let i = 0; i < beaconEntries.length; i++) {
        beaconEntries[i].uniforms.uLanding.value = 1.0;
        beaconEntries[i].uniforms.uTime.value = elapsed;
      }
    } else if (!isLightMode()) {
      if (introStartClock > 0) {
        const landAge = (now - introStartClock) * 0.001;
        tileUniforms.uIntro.value = Math.min(1.0, landAge / 1.85);
      }
      unkRingUniforms.uIntro.value = Math.min(1.0, elapsed / 1.6);

      const baseClock = introStartClock > 0 ? (now - introStartClock) * 0.001 : Math.max(0, elapsed - 0.25);
      for (let i = 0; i < beaconEntries.length; i++) {
        const b = beaconEntries[i];
        b.uniforms.uLanding.value = Math.min(1.0, Math.max(0.0, (baseClock - b.heroDelay) / 0.85));
        b.uniforms.uTime.value = elapsed;
      }
    } else {
      for (let i = 0; i < beaconEntries.length; i++) {
        beaconEntries[i].uniforms.uTime.value = elapsed;
      }
    }

    tileUniforms.uTime.value = elapsed;
    for (let i = 0; i < beaconEntries.length; i++) beaconEntries[i].liveUniforms.uTime.value = elapsed;
    unkRingUniforms.uTime.value = elapsed;
    starUniforms.uTime.value = elapsed;
    opticalPass.uniforms.uTime.value = elapsed;

    // Subtle outer archive ring slow precession (purely structural framing, disabled in light mode)
    if (!isLightMode()) {
      unkRingGroup.rotation.y = -16 * DEG2RAD + elapsed * 0.018;
    }

    // Cinematic spherical camera flight with parabolic pull-back arc
    if (flight) {
      const t = Math.min(1.0, (now - flight.startTime) / flight.duration);
      // Smooth quintic ease-in-out
      const ease = t < 0.5
        ? 16 * t * t * t * t * t
        : 1 - Math.pow(-2 * t + 2, 5) / 2;

      tmpSlerpQ.slerpQuaternions(flight.startQuat, flight.endQuat, ease);
      const dir = zAxis.clone().applyQuaternion(tmpSlerpQ).normalize();
      const dist = THREE.MathUtils.lerp(flight.startDist, flight.endDist, ease) + Math.sin(Math.PI * ease) * flight.pullBack;
      camera.position.copy(dir.multiplyScalar(dist));

      if (t >= 1.0) {
        flight = null;
      }
    }

    // Gentle planetary auto-rotation when idle (desktop + motion allowed + nothing actively inspected)
    const idleLongEnough = (now - lastInteractionAt) > 6500;
    controls.autoRotate = !isLightMode() && !userDragging && !flight && selectedLocIdx < 0 && !selectedCohortKey && idleLongEnough;
    controls.update();

    // Slide, not jump, when the free gap changes (a detail card opening or closing beside the summary).
    if (viewportW >= 960 && viewShift !== null && Math.abs(viewShiftTarget - viewShift) > 0.5) {
      viewShift += (viewShiftTarget - viewShift) * (1.0 - Math.exp(-7.0 * dt));
      camera.setViewOffset(viewportW, viewportH, Math.round(viewShift), 0, viewportW, viewportH);
      camera.updateProjectionMatrix();
    }

    tickSite();
    updateProjectedLabels(dt);
    composer.render();

    // Tell the page once this globe has drawn real frames (land mounted), or after 6 s without land.
    if (!readyFired && ((introStartClock > 0 && ++readyFrames >= 3) || now - createdAt > 6000)) {
      readyFired = true;
      if (typeof opts.onReady === "function") opts.onReady();
    }
  }

  rafId = requestAnimationFrame(animate);

  // Clean teardown method
  const prevSite = !!opts.siteSeen;
  const siteOnGlobe = !!opts.siteOnGlobe;
  // ---- website visitors online: Google Analytics realtime, copied into Supabase by the site server once a minute ----
  // Counts per country only. A country is drawn at its centre; one without a centre in our table is counted in the header, never placed.
  const SITE_STALE_MS = 5 * 60000;
  let site = (data.site && typeof data.site === "object") ? data.site : null;
  const siteState = () => (!isLive() ? "off" : !site ? "none" : site.bad ? "bad" : (site.now - site.at > SITE_STALE_MS ? "stale" : "ok"));
  const siteClock = (ms) => { const t = new Date(ms + 8 * 3600e3); return String(t.getUTCHours()).padStart(2, "0") + ":" + String(t.getUTCMinutes()).padStart(2, "0"); };
  const siteGroup = new THREE.Group();
  globeGroup.add(siteGroup);
  let siteSeq = 0;
  const colSite = new THREE.Color("#ff6fd8");
  function makeSiteMark(cc) {
    const cen = CENTROIDS[cc];
    const normal = latLonToVec3(cen[0], cen[1], 1).normalize();
    const anchor = new THREE.Group();
    anchor.position.copy(normal).multiplyScalar(1.004);
    anchor.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);
    const uniforms = { uTime: { value: 0 }, uPulseAmp: { value: isLightMode() ? 0.0 : 1.0 }, uArrive: { value: -100.0 }, uCol: { value: colSite } };
    const mat = trackMat(new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uPulseAmp;
        uniform float uArrive;
        uniform vec3 uCol;
        varying vec2 vUv;

        float ringAt(float r, float c, float k) {
          float d = (r - c) * k;
          return exp(-d * d);
        }

        void main() {
          vec2 p = (vUv - 0.5) * 2.0;
          float r = length(p);
          if (r > 1.0) discard;
          // the angle is undefined at the centre: use a fixed direction there
          vec2 q = r > 0.001 ? p : vec2(1.0, 0.0);
          float ang = atan(q.y, q.x);

          // centre dot
          float a = (1.0 - smoothstep(0.05, 0.09, r)) * 0.95;
          // dashed ring that turns slowly: visitors on the website, unlike the solid ring of an online install
          float dash = smoothstep(0.30, 0.46, abs(fract(ang * 1.9099 + uTime * 0.10) - 0.5) * 2.0);
          a += ringAt(r, 0.56, 34.0) * dash * 1.25;
          // one slow ripple
          float ph = fract(uTime * 0.30);
          a += ringAt(r, 0.10 + ph * 0.46, 26.0) * (1.0 - ph) * 0.45 * uPulseAmp;
          // one shockwave when a country appears while the page is open
          float t = uTime - uArrive;
          if (t > 0.0 && t < 2.6) {
            float w = t / 2.6;
            a += ringAt(r, 0.08 + w * 0.86, 16.0) * (1.0 - w) * 1.8;
          }

          a *= 1.0 - smoothstep(0.9, 1.0, r);
          gl_FragColor = vec4(uCol * 1.5 * a, clamp(a, 0.0, 1.0));
        }
      `
    }));
    const mesh = new THREE.Mesh(padPlaneGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    anchor.add(mesh);
    siteGroup.add(anchor);
    const el = document.createElement("div");
    el.className = "site-chip";
    el.innerHTML = `<i></i><span>${escapeHtml(regionZh(cc))}</span><b></b>`;
    labelsWrap.appendChild(el);
    const leader = document.createElementNS("http://www.w3.org/2000/svg", "line");
    leader.setAttribute("stroke", "rgba(255, 111, 216, 0.6)");
    leader.setAttribute("stroke-width", "1");
    leader.setAttribute("stroke-dasharray", "2 3");
    leader.style.opacity = "0";
    leadersSvg.appendChild(leader);
    // The chip joins the city pills' stacking (same record shape), so it is pushed clear of them instead of sitting underneath.
    return {
      cc, normal, anchor, mesh, mat, uniforms, el, world: normal.clone().multiplyScalar(1.004), n: 0,
      site: true, index: 100000 + siteSeq++, width: 64, height: 24, offsetY: 0, targetOffsetY: 0, sx: 0, sy: 0, alpha: 0,
      gx: 0, gy: 0, dx: 0, spot: -1, leader,
      lineEl: document.createElementNS("http://www.w3.org/2000/svg", "line")
    };
  }
  function dropSiteMark(mark) {
    siteGroup.remove(mark.anchor);
    mark.el.remove();
    mark.leader.remove();
    mark.mat.dispose();
    siteMarks.delete(mark.cc);
  }
  function applySite(quiet) {
    // Website visitors stay off the globe unless opts.siteOnGlobe (Jason, Dec 16): a pink "美國 1" beside eight US install cities
    // read as the US total, and "中國 1" sat alone in empty land. The 網站 card lists them by country instead.
    const ok = siteOnGlobe && siteState() === "ok" && Array.isArray(site.c);
    const want = new Map(ok ? site.c.filter((row) => row[1] > 0 && CENTROIDS[row[0]]) : []);
    for (const mark of Array.from(siteMarks.values())) if (!want.has(mark.cc)) dropSiteMark(mark);
    const elapsedNow = (performance.now() - mountClock) * 0.001;
    for (const [cc, n] of want) {
      let mark = siteMarks.get(cc);
      if (!mark) {
        mark = makeSiteMark(cc);
        siteMarks.set(cc, mark);
        if (!quiet) mark.uniforms.uArrive.value = elapsedNow;
      }
      mark.n = n;
      const size = 0.12 + 0.025 * Math.sqrt(Math.min(n, 64));
      mark.mesh.scale.set(size, size, 1);
      mark.el.querySelector("b").textContent = String(n);
      mark.el.setAttribute("aria-label", `${regionZh(cc)}：網站線上 ${n} 人`);
    }
    if (want.size) requestAnimationFrame(() => {
      if (disposed) return;
      for (const mark of siteMarks.values()) {
        const rect = mark.el.getBoundingClientRect();
        if (rect.width > 10) { mark.width = rect.width + 6; mark.height = rect.height + 5; }
      }
    });
  }
  function renderSite() {
    const strip = rootEl.querySelector(".site-strip");
    if (!strip) return;
    const state = siteState();
    let num = "—", sub = "";
    if (state === "ok") {
      num = String(site.a30);
      const parts = [];
      if (site.a5 !== null) parts.push(`近 5 分鐘 ${site.a5}`);
      if (Array.isArray(site.c)) {
        // Every country is listed here (most first, up to 8) because the globe no longer draws them.
        const rows = site.c.filter((row) => row[1] > 0).sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])));
        // GA4 counts distinct people per country, so the rows can add up to more than the 30-minute total
        // (Dec 16: total 9, countries + no-country 12). The total is the number GA4's own Realtime page shows.
        // Said before the list so a phone's four-line cut keeps it.
        const listed = rows.reduce((acc, row) => acc + row[1], 0) + (site.un || 0);
        if (listed > site.a30) parts.push(`國家加總 ${listed} > ${site.a30}（GA4 各國分開數人，以 ${site.a30} 為準）`);
        if (rows.length) parts.push("訪客來自 " + rows.slice(0, 8).map((row) => `${regionZh(row[0])} ${row[1]}`).join("、") + (rows.length > 8 ? ` 等 ${rows.length} 國` : ""));
        if (site.un > 0) parts.push(`${site.un} 人沒有國家位置`);
      } else if (site.a30 > 0) {
        parts.push("國家分布沒拿到");
      }
      parts.push(`${siteClock(site.at)} 更新`);
      sub = parts.join(" · ");
    } else if (state === "none") {
      sub = "網站端還沒開始回報。";
    } else if (state === "stale") {
      sub = `網站端停在 ${siteClock(site.at)}（台北），先不顯示。`;
    } else if (state === "bad") {
      sub = "網站數字讀不懂，先不顯示。";
    }
    strip.classList.toggle("is-idle", state !== "ok");
    strip.querySelector(".site-num").textContent = num;
    strip.querySelector(".site-sub").textContent = sub;
  }
  function tickSite() {
    if (!siteMarks.size) return;
    const elapsedNow = (performance.now() - mountClock) * 0.001;
    const light = isLightMode() ? 0.0 : 1.0;
    for (const mark of siteMarks.values()) {
      mark.uniforms.uTime.value = elapsedNow;
      mark.uniforms.uPulseAmp.value = light;
    }
  }
  // Called from the pills' label pass once every city pill has its place. Each visible website chip takes the first free spot
  // around its marker (below, beside, above) and keeps it while it stays free; a dashed line ties a moved chip to its marker.
  // Pills never move for a chip.
  const SITE_SPOTS = [[0, 22], [80, 4], [-80, 4], [0, -24], [94, 30], [-94, 30], [0, 46], [122, -16], [-122, -16], [0, 72],
    [150, 24], [-150, 24], [0, -50], [160, -44], [-160, -44], [0, 98], [190, 6], [-190, 6]];
  function placeSite(placed, visible, dt) {
    const mine = [];
    for (const mark of siteMarks.values()) {
      tmpToCam.copy(camera.position).sub(mark.normal).normalize();
      const alpha = THREE.MathUtils.smoothstep(mark.normal.dot(tmpToCam), -0.02, 0.22);
      tmpProj.copy(mark.world).project(camera);
      if (alpha <= 0.015 || tmpProj.z > 1.0) { mark.el.style.opacity = "0"; mark.leader.style.opacity = "0"; mark.spot = -1; continue; }
      mark.gx = (tmpProj.x * 0.5 + 0.5) * viewportW;
      mark.gy = (-tmpProj.y * 0.5 + 0.5) * viewportH;
      mark.alpha = alpha;
      mine.push(mark);
    }
    mine.sort((a, b) => b.n - a.n || a.index - b.index);
    const damp = prefersReducedMotion ? 1.0 : (1.0 - Math.exp(-18.0 * dt));
    for (const cur of mine) {
      const hits = (spot) => {
        const x = cur.gx + spot[0], y = cur.gy + spot[1];
        let count = 0;
        for (const o of placed) if (Math.abs(x - o.sx) < (cur.width + o.width) * 0.5 + 4 && Math.abs(y - (o.sy + o.targetOffsetY)) < (cur.height + o.height) * 0.5 + 3) count++;
        return count;
      };
      const fresh = cur.spot < 0;
      let spot = (!fresh && hits(SITE_SPOTS[cur.spot]) === 0) ? cur.spot : -1;
      if (spot < 0) {
        // first free spot; when none is free, the least crowded one
        let best = 0, bestHits = Infinity;
        for (let i = 0; i < SITE_SPOTS.length && bestHits > 0; i++) { const h = hits(SITE_SPOTS[i]); if (h < bestHits) { best = i; bestHits = h; } }
        spot = best;
      }
      cur.spot = spot;
      cur.dx = fresh ? SITE_SPOTS[spot][0] : cur.dx + (SITE_SPOTS[spot][0] - cur.dx) * damp;
      if (fresh) cur.offsetY = SITE_SPOTS[spot][1];
      cur.sx = cur.gx + cur.dx;
      cur.sy = cur.gy;
      cur.targetOffsetY = SITE_SPOTS[spot][1];
      const moved = Math.hypot(cur.dx, cur.offsetY) > 32;
      cur.leader.setAttribute("x1", cur.gx.toFixed(1));
      cur.leader.setAttribute("y1", cur.gy.toFixed(1));
      cur.leader.setAttribute("x2", cur.sx.toFixed(1));
      cur.leader.setAttribute("y2", (cur.gy + cur.offsetY).toFixed(1));
      cur.leader.style.opacity = moved ? (cur.alpha * 0.75).toFixed(3) : "0";
      placed.push(cur);
      visible.push(cur);
    }
  }
  applySite(!!opts.hidden || !prevSite);

  const liveBtnEl = rootEl.querySelector(".live-btn");
  const onLiveBtn = () => { if (typeof opts.onConnect === "function") opts.onConnect(); };
  liveBtnEl.addEventListener("click", onLiveBtn);
  const prevOn = Array.isArray(opts.prevOn) ? opts.prevOn : null;
  let pendingArrivals = prevOn ? locations.filter((loc) => loc.on > 0 && prevOn.indexOf(loc.key) < 0).map((loc) => loc.idx) : [];
  applyLive(opts.hidden ? null : pendingArrivals);
  renderStatus();
  const findByKey = (key) => locations.findIndex((loc) => loc.key === key);
  if (opts.selectKey) { const i0 = findByKey(opts.selectKey); if (i0 >= 0) selectLocation(i0, false, true); }
  else if (opts.cohort) { selectUnlocatedCohort(opts.cohort); }
  if (typeof opts.lastInteractionAt === "number") lastInteractionAt = opts.lastInteractionAt;
  if (typeof opts.listScroll === "number") cityListEl.scrollTop = opts.listScroll;
  if (opts.selectKey || opts.cohort) { placeDetailCard(); viewShift = viewShiftTarget; applyCameraFramingOffset(); }

  return {
    // New numbers for the same set of places: change the online layer in place, nothing is rebuilt.
    update(nextData, nextStatus) {
      if (disposed) return;
      if (nextStatus) status = nextStatus;
      asofText = String((nextData && nextData.asof) || asofText);
      const byKey = new Map();
      for (const r of (nextData && Array.isArray(nextData.c) ? nextData.c : [])) byKey.set(placeKey(r), r);
      const arrivals = [];
      for (const loc of locations) {
        const r = byKey.get(loc.key);
        const on = r ? Math.min(loc.installs, Math.max(0, Number(r[8]) || 0)) : 0;
        const on5 = r ? Math.min(on, Math.max(0, Number(r[9]) || 0)) : 0;
        if (on > 0 && loc.on === 0) arrivals.push(loc.idx);
        loc.on = on;
        loc.on5 = on5;
      }
      const u = (nextData && nextData.unk) || {};
      unkOn = Math.min(unkN, Math.max(0, Number(u.on) || 0));
      unkOn5 = Math.min(unkOn, Math.max(0, Number(u.on5) || 0));
      site = (nextData && nextData.site && typeof nextData.site === "object") ? nextData.site : null;
      applyLive(arrivals);
      applySite(false);
      renderStatus();
      if (selectedLocIdx >= 0) selectLocation(selectedLocIdx, false, true);
    },
    setStatus(nextStatus) {
      if (disposed || !nextStatus) return;
      const was = isLive();
      status = nextStatus;
      if (was !== isLive()) { applyLive(null); applySite(true); }
      renderStatus();
    },
    // What a replacement globe needs so the swap is not visible.
    getState() {
      return {
        view: [camera.position.x, camera.position.y, camera.position.z],
        timeBase: mountClock,
        lastInteractionAt,
        selectKey: selectedLocIdx >= 0 ? locations[selectedLocIdx].key : null,
        cohort: selectedCohortKey,
        listScroll: cityListEl.scrollTop,
        prevOn: locations.filter((loc) => isLive() && loc.on > 0).map((loc) => loc.key),
        siteSeen: true
      };
    },
    adopt(state) {
      if (disposed || !state) return;
      if (Array.isArray(state.view)) { camera.position.set(state.view[0], state.view[1], state.view[2]); controls.update(); }
      if (typeof state.lastInteractionAt === "number") lastInteractionAt = state.lastInteractionAt;
      const wantIdx = state.selectKey ? findByKey(state.selectKey) : -1;
      if (wantIdx >= 0) { if (wantIdx !== selectedLocIdx) selectLocation(wantIdx, false, true); }
      else if (state.cohort) { if (state.cohort !== selectedCohortKey) selectUnlocatedCohort(state.cohort); }
      else if (selectedLocIdx >= 0 || selectedCohortKey) closeDetailCard();
      if (typeof state.lastInteractionAt === "number") lastInteractionAt = state.lastInteractionAt;
      if (typeof state.listScroll === "number") cityListEl.scrollTop = state.listScroll;
      placeDetailCard();
      viewShift = viewShiftTarget;
      applyCameraFramingOffset();
    },
    show() {
      if (disposed) return;
      rootEl.style.visibility = "";
      if (pendingArrivals.length) {
        const t = (performance.now() - mountClock) * 0.001;
        for (const idx of pendingArrivals) if (beaconEntries[idx].liveMesh.visible) beaconEntries[idx].liveUniforms.uArrive.value = t;
        pendingArrivals = [];
      }
    },
    isBusy() { return userDragging || !!flight; },
    dispose() {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(rafId);

      resizeObserver.disconnect();
      reducedMotionQuery.removeEventListener("change", onMotionChange);
      controls.removeEventListener("start", onControlStart);
      controls.removeEventListener("end", onControlEnd);
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      renderer.domElement.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("keydown", onKeyDown);
      liveBtnEl.removeEventListener("click", onLiveBtn);
      for (const mark of Array.from(siteMarks.values())) dropSiteMark(mark);

      controls.dispose();
      nanGuardPass.dispose();
      bloomPass.dispose();
      outputPass.dispose();
      opticalPass.dispose();
      composer.renderTarget1.dispose();
      composer.renderTarget2.dispose();

      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      for (const tx of textures) tx.dispose();

      renderer.dispose();
      try { renderer.forceContextLoss(); } catch (e) {}
      if (rootEl.parentNode === container) {
        container.removeChild(rootEl);
      }
    }
  };
}

export { carbonEarth };
