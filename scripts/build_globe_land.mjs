// usage: node scripts/build_globe_land.mjs <a deg> <hex|grid> <out.json> [threshold] [res 10m|50m]
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";

// Rebuilds src/app/admin/vitals/globe/land.json. Needs world-atlas@2.0.2 and topojson-client@3.1.0 in NM (not app deps):
//   npm i --prefix /tmp/landgen world-atlas@2.0.2 topojson-client@3.1.0
//   node scripts/build_globe_land.mjs 0.6 grid src/app/admin/vitals/globe/land.json 0.12 10m
const NM = process.env.LAND_NM || "/tmp/landgen/node_modules/";
const require = createRequire(import.meta.url);
const tc = require(NM + "topojson-client");
const a = +process.argv[2], kind = process.argv[3], out = process.argv[4];
const thr = +(process.argv[5] || 0.4), res = process.argv[6] || "10m";
const topo = require(NM + `world-atlas/land-${res}.json`);
const land = tc.feature(topo, topo.objects.land);
const hex = kind === "hex";
const dy = hex ? a * Math.sqrt(3) / 2 : a;
const s = 5; // samples per cell side
const lat0 = -84, latMax = 83.8;
const R = Math.floor((latMax - lat0) / dy) + 1;
const subN = R * s, subStep = dy / s, subBase = lat0 - dy / 2; // sub-row j centre: subBase + (j+0.5)*subStep
const cross = Array.from({ length: subN }, () => []);
let edges = 0;
for (const f of land.features) {
  const g = f.geometry, polys = g.type === "Polygon" ? [g.coordinates] : g.coordinates;
  for (const p of polys) for (const ring of p) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [x1, y1] = ring[j], [x2, y2] = ring[i];
    if (y1 === y2) continue; edges++;
    const lo = Math.min(y1, y2), hi = Math.max(y1, y2);
    let j0 = Math.ceil((lo - subBase) / subStep - 0.5), j1 = Math.floor((hi - subBase) / subStep - 0.5);
    for (let k = Math.max(0, j0); k <= Math.min(subN - 1, j1); k++) {
      const y = subBase + (k + 0.5) * subStep;
      if (y < lo || y >= hi) continue;
      cross[k].push(x1 + (y - y1) * (x2 - x1) / (y2 - y1));
    }
  }
}
for (const c of cross) c.sort((p, q) => p - q);
const inside = (k, x) => { // even-odd: count crossings left of x
  const c = cross[k]; let lo = 0, hi = c.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (c[m] < x) lo = m + 1; else hi = m; }
  return (lo & 1) === 1;
};
const rows = []; let total = 0; let q = "";
for (let r = 0; r < R; r++) {
  const lat = lat0 + r * dy;
  const n = Math.max(1, Math.round(360 * Math.cos(lat * Math.PI / 180) / a));
  const w = 360 / n, off = hex && r % 2 ? 0.5 : 0;
  const runs = []; let st = -1;
  for (let i = 0; i < n; i++) {
    let hits = 0;
    for (let ky = 0; ky < s; ky++) {
      const k = r * s + ky;
      for (let kx = 0; kx < s; kx++) {
        let x = -180 + (i + off) * w - w / 2 + (kx + 0.5) * w / s;
        if (x > 180) x -= 360; if (x < -180) x += 360;
        if (inside(k, x)) hits++;
      }
    }
    const cov = hits / (s * s), on = cov >= thr;
    if (on) { if (st < 0) st = i; total++; q += Math.round(cov * 9); } else if (st >= 0) { runs.push(st, i - st); st = -1; }
  }
  if (st >= 0) runs.push(st, n - st);
  rows.push(runs);
}
const json = JSON.stringify({ a, dy: +dy.toFixed(6), lat0, off: hex, src: `Natural Earth ${res} land (world-atlas 2.0.2), ${s}x${s} samples per tile, kept at >= ${thr} land`, rows, q });
writeFileSync(out, json);
console.log(JSON.stringify({ kind, a, res, thr, edges, tiles: total, rows: R, bytes: json.length }));
