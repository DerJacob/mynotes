// =====================================================================
// Burgen & Wege – Plättchen-Kunst: alles prozedural gezeichnet (keine Bilddateien).
// Wiesen mit Textur, Bäumen und Feldern · Städte mit Häusern, Mauern, Türmen und Toren ·
// Straßen mit Spurrillen · Flüsse und Seen mit Ufern · Klöster, Gärten, Wirtshäuser und die Symbole der Erweiterungen.
// Gezeichnet wird ungedreht; das Brett dreht das fertige Bild.
// =====================================================================
import { TILES, rot, featPos } from "./burg-engine.js?v=4";

// ---------------------------------------------------------------------
// Hilfen
// ---------------------------------------------------------------------
export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export const hash = s => { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
export function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const c = [n >> 16, (n >> 8) & 255, n & 255].map(v => Math.max(0, Math.min(255, Math.round(f > 1 ? v + (255 - v) * (f - 1) : v * f))));
  return "rgb(" + c.join(",") + ")";
}
const TAU = Math.PI * 2;
const SIDE_MID = S => [[S / 2, 0], [S, S / 2], [S / 2, S], [0, S / 2]];
let _hit = null;
const hitCtx = () => { if (!_hit) _hit = document.createElement("canvas").getContext("2d"); _hit.setTransform(1, 0, 0, 1, 0, 0); return _hit; };
const hubOf = T => T.hub || T.monPos || [0, 0];
export const LAKE_R = 0.19, CROP_R = 0.2;
const ROAD_W = 0.115, RIVER_W = 0.15;
export function disc(g, x, y, r, fill, stroke, lw) { g.beginPath(); g.arc(x, y, r, 0, TAU); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.lineWidth = lw || 1; g.strokeStyle = stroke; g.stroke(); } }
function ell(g, x, y, rx, ry, fill, rotA = 0) { g.beginPath(); g.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), rotA, 0, TAU); g.fillStyle = fill; g.fill(); }
export function star(g, x, y, ro, ri, color, n = 5) {
  g.fillStyle = color; g.beginPath();
  for (let i = 0; i < n * 2; i++) { const a = -Math.PI / 2 + i * Math.PI / n, rr = i % 2 ? ri : ro; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  g.closePath(); g.fill();
}
/** Punkt um die Plättchenmitte drehen (k × 90° im Uhrzeigersinn) */
const rpt = (x, y, k, S) => { for (let i = 0; i < k; i++) [x, y] = [S - y, x]; return [x, y]; };

// ---------------------------------------------------------------------
// Geometrie
// ---------------------------------------------------------------------
function cityShape(sides) {
  const set = new Set(sides), n = sides.length;
  if (n === 4) return { kind: "full", k: 0 };
  if (n === 1) return { kind: "cap", k: sides[0] };
  if (n === 3) { const m = [0, 1, 2, 3].find(s => !set.has(s)); return { kind: "three", k: (m - 2 + 4) % 4 }; }
  if ((sides[0] + 2) % 4 === sides[1] || (sides[1] + 2) % 4 === sides[0]) return { kind: "band", k: set.has(1) ? 0 : 1 };
  for (let k = 0; k < 4; k++) if (set.has(k % 4) && set.has((k + 3) % 4)) return { kind: "corner", k };
  return { kind: "cap", k: sides[0] };
}
/**
 * Stadtfläche und Mauern – fertig gedreht.
 * Jede Mauer trifft senkrecht auf die Plättchenkante, immer an derselben Stelle (knapp neben der Ecke),
 * damit sie beim Nachbarplättchen nahtlos weiterläuft. Dazwischen schwingt sie leicht (fester Zufall je Plättchen).
 * Teilen sich zwei getrennte Städte eine Ecke, laufen ihre Mauern spitz in diese Ecke.
 */
const WALL_IN = 0.026;
function hermite(P0, T0, P1, T1, n) {
  const d = Math.hypot(P1[0] - P0[0], P1[1] - P0[1]) * 0.42;
  const C1 = [P0[0] + T0[0] * d, P0[1] + T0[1] * d], C2 = [P1[0] - T1[0] * d, P1[1] - T1[1] * d], out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, e = t * t * t;
    out.push([a * P0[0] + b * C1[0] + c * C2[0] + e * P1[0], a * P0[1] + b * C1[1] + c * C2[1] + e * P1[1]]);
  }
  return out;
}
function wallLine(keys, R, amp) {
  const pts = [];
  for (let i = 0; i < keys.length - 1; i++) { const seg = hermite(keys[i].p, keys[i].t, keys[i + 1].p, keys[i + 1].t, 26); if (i) seg.shift(); pts.push(...seg); }
  const ph = [R() * TAU, R() * TAU, R() * TAU], fr = [1.5 + R() * 1.2, 3 + R() * 1.5, 5.5 + R() * 2.5], am = [1, 0.45, 0.22];
  const n = pts.length - 1;
  return pts.map((p, i) => {
    if (i === 0 || i === n) return p;
    const t = i / n, env = Math.pow(Math.sin(Math.PI * t), 2);
    const A = pts[i - 1], B = pts[i + 1], [tx, ty] = norm(B[0] - A[0], B[1] - A[1]);
    let w = 0; for (let j = 0; j < 3; j++) w += Math.sin(TAU * fr[j] * t + ph[j]) * am[j];
    const o = w / 1.67 * amp * env;
    return [p[0] - ty * o, p[1] + tx * o];
  });
}
const CORNER_OF = { "0,1": [1, 0], "1,2": [1, 1], "2,3": [0, 1], "0,3": [0, 0] };
function cityGeom(f, S, others, R, calm) {
  const { kind, k } = cityShape(f.sides);
  const e = WALL_IN, j = () => (R() - 0.5) * 0.06;
  let walls = [], corners = [];
  if (kind === "cap") walls = [[{ p: [1 - e, 0], t: [0, 1], a: 0, b: 1 }, { p: [0.5 + j(), 0.29 + j() * 0.6], t: [-1, (R() - 0.5) * 0.25] }, { p: [e, 0], t: [0, -1], a: 0, b: 3 }]];
  else if (kind === "corner") { const m = 0.53 + j() * 0.4; walls = [[{ p: [1 - e, 0], t: [0, 1], a: 0, b: 1 }, { p: [m, m], t: [-Math.SQRT1_2, Math.SQRT1_2] }, { p: [0, 1 - e], t: [-1, 0], a: 3, b: 2 }]]; corners = [[0, 0]]; }
  else if (kind === "band") walls = [
    [{ p: [0, e], t: [1, 0], a: 3, b: 0 }, { p: [0.5 + j(), 0.22 + j() * 0.5], t: [1, 0] }, { p: [1, e], t: [1, 0], a: 1, b: 0 }],
    [{ p: [1, 1 - e], t: [-1, 0], a: 1, b: 2 }, { p: [0.5 + j(), 0.78 + j() * 0.5], t: [-1, 0] }, { p: [0, 1 - e], t: [-1, 0], a: 3, b: 2 }]];
  else if (kind === "three") { walls = [[{ p: [1, 1 - e], t: [-1, 0], a: 1, b: 2 }, { p: [0.5 + j(), 0.71 + j() * 0.5], t: [-1, (R() - 0.5) * 0.2] }, { p: [0, 1 - e], t: [-1, 0], a: 3, b: 2 }]]; corners = [[0, 0], [1, 0]]; }
  const RP = ([x, y]) => rpt(x * S, y * S, k, S);
  const RV = ([dx, dy]) => { for (let i = 0; i < k; i++) [dx, dy] = [-dy, dx]; return norm(dx, dy); };
  const amp = S * (calm ? 0.01 : 0.02);
  const lines = walls.map(ws => wallLine(ws.map((q, qi) => {
    const key = { p: RP(q.p), t: RV(q.t) };
    if (q.a != null) {
      const a = (q.a + k) % 4, b = (q.b + k) % 4;
      if (others.includes(b)) {   // Ecke mit einer anderen Stadt: spitz in die Ecke
        const K = CORNER_OF[Math.min(a, b) + "," + Math.max(a, b)], KP = [K[0] * S, K[1] * S], c = norm(S / 2 - KP[0], S / 2 - KP[1]);
        key.p = KP; key.t = qi === 0 ? c : [-c[0], -c[1]];
      }
    }
    return key;
  }), R, amp));
  const fill = new Path2D(), wall = new Path2D();
  if (kind === "full") fill.rect(0, 0, S, S);
  else {
    lines.flat().forEach((p, i) => i ? fill.lineTo(p[0], p[1]) : fill.moveTo(p[0], p[1]));
    for (const c of corners) fill.lineTo(...RP(c));
    fill.closePath();
  }
  for (const L of lines) L.forEach((p, i) => i ? wall.lineTo(p[0], p[1]) : wall.moveTo(p[0], p[1]));
  return { kind, fill, wall, lines };
}
const qpt = ([p0, c, p1], t) => [(1 - t) * (1 - t) * p0[0] + 2 * (1 - t) * t * c[0] + t * t * p1[0], (1 - t) * (1 - t) * p0[1] + 2 * (1 - t) * t * c[1] + t * t * p1[1]];
const norm = (x, y) => { const d = Math.hypot(x, y) || 1; return [x / d, y / d]; };
/** Straße oder Fluss als Linie mit Punkt- und Richtungsfunktion */
function lineGeom(f, S, hub, endR) {
  const mid = SIDE_MID(S);
  const linear = (a, b) => { const p = new Path2D(); p.moveTo(...a); p.lineTo(...b); const d = norm(b[0] - a[0], b[1] - a[1]); return { path: p, a, b, pt: t => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], tan: () => d, len: Math.hypot(b[0] - a[0], b[1] - a[1]) }; };
  if (f.sides.length === 1) {
    const a = mid[f.sides[0]];
    let b = hub;
    if (endR) { const d = Math.hypot(a[0] - hub[0], a[1] - hub[1]); b = [hub[0] + (a[0] - hub[0]) / d * endR, hub[1] + (a[1] - hub[1]) / d * endR]; }
    return linear(a, b);
  }
  const [s0, s1] = f.sides, a = mid[s0], b = mid[s1];
  if ((s0 + 2) % 4 === s1) return linear(a, b);
  const c = [S / 2, S / 2], p = new Path2D(); p.moveTo(...a); p.quadraticCurveTo(...c, ...b);
  return { path: p, a, b, pt: t => qpt([a, c, b], t), tan: t => norm(2 * (1 - t) * (c[0] - a[0]) + 2 * t * (b[0] - c[0]), 2 * (1 - t) * (c[1] - a[1]) + 2 * t * (b[1] - c[1])), len: S * 0.8 };
}

// ---------------------------------------------------------------------
// Belegung (wo ist noch Platz für Bäume & Co.?) – als kleines Raster
// ---------------------------------------------------------------------
let _mask = null;
function makeMask(S, draw) {
  const M = 64;
  if (!_mask) { const cv = document.createElement("canvas"); cv.width = cv.height = M; _mask = cv.getContext("2d", { willReadFrequently: true }); }
  const g = _mask;
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, M, M);
  g.setTransform(M / S, 0, 0, M / S, 0, 0);
  g.fillStyle = g.strokeStyle = "#000"; g.lineCap = "round"; g.lineJoin = "round";
  draw(g);
  const d = g.getImageData(0, 0, M, M).data, grid = new Uint8Array(M * M);
  for (let i = 0; i < M * M; i++) grid[i] = d[i * 4 + 3] > 30 ? 1 : 0;
  const at = (x, y) => { const gx = Math.floor(x * M / S), gy = Math.floor(y * M / S); return gx < 0 || gy < 0 || gx >= M || gy >= M ? 1 : grid[gy * M + gx]; };
  return {
    free(x, y, r, edge = 1) {
      if (x < r * edge || y < r * edge || x > S - r * edge || y > S - r * edge) return false;
      if (at(x, y)) return false;
      for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; if (at(x + Math.cos(a) * r, y + Math.sin(a) * r)) return false; }
      return true;
    },
    mark(fn) { g.setTransform(M / S, 0, 0, M / S, 0, 0); fn(g); const dd = g.getImageData(0, 0, M, M).data; for (let i = 0; i < M * M; i++) if (dd[i * 4 + 3] > 30) grid[i] = 1; }
  };
}

// ---------------------------------------------------------------------
// Wiese: nahtlose Grastextur je Auflösung
// ---------------------------------------------------------------------
const grassCache = new Map();
function grassTexture(S) {
  if (grassCache.has(S)) return grassCache.get(S);
  const cv = document.createElement("canvas"); cv.width = cv.height = S;
  const g = cv.getContext("2d"), R = rng(9137 + S);
  const bg = g.createLinearGradient(0, 0, S, S); bg.addColorStop(0, "#80b04a"); bg.addColorStop(1, "#73a540");
  g.fillStyle = bg; g.fillRect(0, 0, S, S);
  const wrap = (x, y, r, fn) => { for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) { if (x + ox + r < 0 || x + ox - r > S || y + oy + r < 0 || y + oy - r > S) continue; fn(x + ox, y + oy); } };
  // große Farbwolken
  for (let i = 0; i < 18; i++) {
    const x = R() * S, y = R() * S, r = S * (0.12 + R() * 0.25), light = R() < 0.5, a = 0.12 + R() * 0.14;
    const col = light ? [168, 205, 96] : [70, 118, 40];
    wrap(x, y, r, (X, Y) => { const gr = g.createRadialGradient(X, Y, 0, X, Y, r); gr.addColorStop(0, "rgba(" + col + "," + a + ")"); gr.addColorStop(1, "rgba(" + col + ",0)"); g.fillStyle = gr; g.fillRect(X - r, Y - r, 2 * r, 2 * r); });
  }
  // Grashalme
  const n = Math.round(S * S / 70);
  g.lineCap = "round";
  for (let i = 0; i < n; i++) {
    const x = R() * S, y = R() * S, l = S * (0.012 + R() * 0.02), a = -Math.PI / 2 + (R() - 0.5) * 0.9, c = R();
    g.strokeStyle = c < 0.45 ? "rgba(48,92,26,.28)" : c < 0.85 ? "rgba(200,235,140,.22)" : "rgba(120,160,60,.3)";
    g.lineWidth = Math.max(0.6, S * 0.0035);
    wrap(x, y, l, (X, Y) => { g.beginPath(); g.moveTo(X, Y); g.lineTo(X + Math.cos(a) * l, Y + Math.sin(a) * l); g.stroke(); });
  }
  // Blümchen
  for (let i = 0; i < S / 12; i++) {
    const x = R() * S, y = R() * S, c = ["#f6f2d6", "#f3c84a", "#e98fa8", "#c9a6f0", "#ffffff"][Math.floor(R() * 5)], r = Math.max(0.7, S * 0.004);
    wrap(x, y, r, (X, Y) => disc(g, X, Y, r, c));
  }
  grassCache.set(S, cv);
  return cv;
}

// ---------------------------------------------------------------------
// Landschaft
// ---------------------------------------------------------------------
function tree(g, x, y, r, R) {
  ell(g, x + r * 0.5, y + r * 0.55, r * 1.05, r * 0.55, "rgba(20,40,10,.3)", 0.35);
  g.fillStyle = "#5b3b1c"; g.fillRect(x - r * 0.1, y, r * 0.2, r * 0.55);
  const base = ["#3a7a2b", "#447f2c", "#2f6b26", "#4f8b33"][Math.floor(R() * 4)];
  const blobs = [[0, -0.15, 0.62], [-0.42, 0.05, 0.48], [0.42, 0.05, 0.48], [-0.2, -0.5, 0.45], [0.25, -0.45, 0.45]];
  for (const [dx, dy, rr] of blobs) disc(g, x + dx * r, y + dy * r, rr * r, shade(base, 0.8));
  for (const [dx, dy, rr] of blobs) disc(g, x + dx * r - r * 0.06, y + dy * r - r * 0.08, rr * r * 0.86, base);
  for (const [dx, dy, rr] of blobs.slice(0, 4)) disc(g, x + dx * r - r * 0.16, y + dy * r - r * 0.2, rr * r * 0.42, "rgba(190,230,120,.35)");
}
function conifer(g, x, y, r) {
  ell(g, x + r * 0.45, y + r * 0.5, r * 0.8, r * 0.4, "rgba(20,40,10,.3)", 0.35);
  g.fillStyle = "#5b3b1c"; g.fillRect(x - r * 0.08, y + r * 0.1, r * 0.16, r * 0.4);
  for (let i = 0; i < 3; i++) {
    const yy = y - i * r * 0.42, w = r * (0.75 - i * 0.18);
    g.fillStyle = i % 2 ? "#2b5e2a" : "#2f6830";
    g.beginPath(); g.moveTo(x - w, yy + r * 0.2); g.lineTo(x, yy - r * 0.55); g.lineTo(x + w, yy + r * 0.2); g.closePath(); g.fill();
    g.fillStyle = "rgba(170,220,120,.22)"; g.beginPath(); g.moveTo(x - w * 0.9, yy + r * 0.18); g.lineTo(x, yy - r * 0.5); g.lineTo(x - w * 0.1, yy + r * 0.18); g.closePath(); g.fill();
  }
}
function bush(g, x, y, r, R) {
  ell(g, x + r * 0.35, y + r * 0.35, r * 1.1, r * 0.6, "rgba(20,40,10,.25)");
  const c = R() < 0.5 ? "#4a8a34" : "#3d7d2e";
  disc(g, x - r * 0.45, y, r * 0.6, c); disc(g, x + r * 0.4, y + r * 0.05, r * 0.6, c); disc(g, x, y - r * 0.3, r * 0.7, c);
  disc(g, x - r * 0.15, y - r * 0.45, r * 0.3, "rgba(190,230,120,.35)");
  if (R() < 0.35) for (let i = 0; i < 3; i++) disc(g, x + (R() - 0.5) * r, y - R() * r * 0.5, r * 0.1, R() < 0.5 ? "#e0475a" : "#f3e7a0");
}
function rock(g, x, y, r) {
  ell(g, x + r * 0.3, y + r * 0.3, r * 1.1, r * 0.7, "rgba(0,0,0,.25)");
  ell(g, x, y, r, r * 0.75, "#8f8b80");
  ell(g, x - r * 0.25, y - r * 0.25, r * 0.55, r * 0.35, "#b5b0a2");
}
function farmland(g, x, y, w, h, ang, R) {
  const kinds = [["#d8c169", "#c3a94e"], ["#9bbd57", "#83a744"], ["#b39062", "#9a7a4f"], ["#c9b85e", "#b49f45"]];
  const [c1, c2] = kinds[Math.floor(R() * kinds.length)];
  g.save(); g.translate(x, y); g.rotate(ang);
  g.fillStyle = "rgba(40,60,20,.25)"; g.beginPath(); g.roundRect(-w / 2 + 2, -h / 2 + 2, w, h, w * 0.08); g.fill();
  g.fillStyle = c1; g.beginPath(); g.roundRect(-w / 2, -h / 2, w, h, w * 0.08); g.fill();
  g.save(); g.clip();
  g.strokeStyle = c2; g.lineWidth = Math.max(1, h * 0.06);
  for (let yy = -h / 2 + h * 0.08; yy < h / 2; yy += h * 0.14) { g.beginPath(); g.moveTo(-w / 2, yy); g.lineTo(w / 2, yy); g.stroke(); }
  g.restore();
  g.strokeStyle = "#4b7a2e"; g.lineWidth = Math.max(1.2, h * 0.07); g.beginPath(); g.roundRect(-w / 2, -h / 2, w, h, w * 0.08); g.stroke();
  g.restore();
}

// ---------------------------------------------------------------------
// Gebäude (leichte Schrägansicht: Dach oben, Fassade nach Süden)
// ---------------------------------------------------------------------
const ROOFS = ["#b4472c", "#c2563a", "#a53f29", "#c8683a", "#9b3a26", "#b65a34", "#cf7a45", "#8f3424", "#bb4d3a"];
function house(g, x, y, w, d, h, roof, ridgeV, R) {
  const x0 = x - w / 2, y0 = y - d / 2;
  g.fillStyle = "rgba(45,30,10,.3)"; g.fillRect(x0 + h * 0.55, y0 - h * 0.2, w, d + h * 0.55);
  // Fassade
  g.fillStyle = "#ecdfc0"; g.fillRect(x0, y0 + d - h, w, h);
  g.fillStyle = "rgba(120,90,50,.25)"; g.fillRect(x0 + w * 0.62, y0 + d - h, w * 0.38, h);
  g.fillStyle = "rgba(60,40,20,.55)";
  if (w > h * 1.6) { const n = Math.max(1, Math.floor(w / (h * 0.9))); for (let i = 0; i < n; i++) g.fillRect(x0 + (i + 0.35) * w / n, y0 + d - h * 0.72, w / n * 0.3, h * 0.32); }
  g.fillStyle = "rgba(90,55,25,.75)"; g.fillRect(x0 + w * 0.08, y0 + d - h * 0.55, Math.max(1, w * 0.12), h * 0.55);
  // Dach
  const ry = y0 - h;
  g.fillStyle = shade(roof, 1.12);
  if (ridgeV) { g.fillRect(x0, ry, w / 2, d); g.fillStyle = shade(roof, 0.78); g.fillRect(x0 + w / 2, ry, w / 2, d); }
  else { g.fillRect(x0, ry, w, d / 2); g.fillStyle = shade(roof, 0.82); g.fillRect(x0, ry + d / 2, w, d / 2); }
  g.strokeStyle = "rgba(255,255,255,.12)"; g.lineWidth = Math.max(0.5, d * 0.06);
  g.beginPath();
  if (ridgeV) for (let i = 1; i < 4; i++) { const yy = ry + i * d / 4; g.moveTo(x0, yy); g.lineTo(x0 + w, yy); }
  else for (let i = 1; i < 5; i++) { const xx = x0 + i * w / 5; g.moveTo(xx, ry); g.lineTo(xx, ry + d); }
  g.stroke();
  g.strokeStyle = shade(roof, 0.55); g.lineWidth = Math.max(0.6, d * 0.07); g.strokeRect(x0, ry, w, d);
  g.beginPath(); if (ridgeV) { g.moveTo(x0 + w / 2, ry); g.lineTo(x0 + w / 2, ry + d); } else { g.moveTo(x0, ry + d / 2); g.lineTo(x0 + w, ry + d / 2); } g.stroke();
  if (R && R() < 0.3) { g.fillStyle = "#8a7a66"; g.fillRect(x0 + w * 0.7, ry - d * 0.12, w * 0.12, d * 0.3); }
}
function roundTower(g, x, y, r, roof) {
  const h = r * 1.4;
  ell(g, x + r * 0.7, y + r * 0.2, r * 1.2, r * 0.5, "rgba(30,20,5,.32)");
  const gr = g.createLinearGradient(x - r, 0, x + r, 0); gr.addColorStop(0, "#e6d9b9"); gr.addColorStop(0.6, "#c9b892"); gr.addColorStop(1, "#9c8b68");
  g.fillStyle = gr; g.beginPath(); g.moveTo(x - r, y - h); g.lineTo(x - r, y); g.ellipse(x, y, r, r * 0.42, 0, Math.PI, 0, true); g.lineTo(x + r, y - h); g.closePath(); g.fill();
  g.strokeStyle = "rgba(70,55,30,.6)"; g.lineWidth = Math.max(0.6, r * 0.08); g.stroke();
  g.fillStyle = "rgba(50,35,20,.7)"; g.fillRect(x - r * 0.12, y - h * 0.6, r * 0.24, r * 0.4);
  // Kegeldach
  const rg = g.createLinearGradient(x - r, 0, x + r, 0); rg.addColorStop(0, shade(roof, 1.2)); rg.addColorStop(1, shade(roof, 0.7));
  g.fillStyle = rg; g.beginPath(); g.moveTo(x - r * 1.15, y - h); g.lineTo(x, y - h - r * 1.9); g.lineTo(x + r * 1.15, y - h); g.ellipse(x, y - h, r * 1.15, r * 0.4, 0, 0, Math.PI, false); g.closePath(); g.fill();
  g.strokeStyle = shade(roof, 0.5); g.stroke();
  g.strokeStyle = "#6b4a2a"; g.lineWidth = Math.max(0.6, r * 0.08); g.beginPath(); g.moveTo(x, y - h - r * 1.9); g.lineTo(x, y - h - r * 2.3); g.stroke();
  g.fillStyle = "#d33a2c"; g.beginPath(); g.moveTo(x, y - h - r * 2.3); g.lineTo(x + r * 0.5, y - h - r * 2.15); g.lineTo(x, y - h - r * 2.0); g.closePath(); g.fill();
}
function keep(g, x, y, s, R) {
  // großer viereckiger Bergfried mit Zinnen
  const w = s, d = s * 0.8, h = s * 0.9, x0 = x - w / 2, y0 = y - d / 2;
  g.fillStyle = "rgba(40,25,5,.32)"; g.fillRect(x0 + h * 0.45, y0 - h * 0.3, w, d + h * 0.5);
  g.fillStyle = "#cdbd98"; g.fillRect(x0, y0 + d - h, w, h);
  g.fillStyle = "rgba(90,70,40,.3)"; g.fillRect(x0 + w * 0.6, y0 + d - h, w * 0.4, h);
  g.fillStyle = "rgba(40,30,20,.7)"; g.fillRect(x0 + w * 0.42, y0 + d - h * 0.45, w * 0.16, h * 0.45);
  g.fillRect(x0 + w * 0.2, y0 + d - h * 0.85, w * 0.1, h * 0.18); g.fillRect(x0 + w * 0.7, y0 + d - h * 0.85, w * 0.1, h * 0.18);
  g.fillStyle = "#e2d5b4"; g.fillRect(x0, y0 - h, w, d);
  g.fillStyle = "#b9a881"; g.fillRect(x0 + w * 0.15, y0 - h + d * 0.15, w * 0.7, d * 0.7);
  g.fillStyle = "#e2d5b4";
  const m = 5; for (let i = 0; i < m; i++) { g.fillRect(x0 + i * w / m, y0 - h - d * 0.12, w / m * 0.55, d * 0.12); }
  g.strokeStyle = "rgba(70,55,30,.6)"; g.lineWidth = Math.max(0.6, s * 0.03); g.strokeRect(x0, y0 - h, w, d); g.strokeRect(x0, y0 + d - h, w, h);
  roundTower(g, x0 + w, y0 + d * 0.2, s * 0.16, ROOFS[Math.floor(R() * ROOFS.length)]);
}
function gatehouse(g, x, y, dir, S) {
  // dir = Richtung der Straße (Einheitsvektor) – Tor quer dazu
  const s = S * 0.05;
  const px = -dir[1], py = dir[0];
  for (const o of [-1, 1]) roundTower(g, x + px * s * 1.4 * o, y + py * s * 1.4 * o, s * 0.62, "#8f3a26");
  g.fillStyle = "rgba(35,25,15,.8)"; g.beginPath(); g.arc(x, y + s * 0.1, s * 0.45, Math.PI, 0); g.lineTo(x + s * 0.45, y + s * 0.5); g.lineTo(x - s * 0.45, y + s * 0.5); g.closePath(); g.fill();
}
function cityWall(g, wall, S) {
  const w = S * 0.052;
  g.save(); g.lineCap = "butt"; g.lineJoin = "round";
  g.strokeStyle = "rgba(30,25,10,.18)"; g.lineWidth = w * 2.1; g.stroke(wall);
  g.strokeStyle = "rgba(30,25,10,.25)"; g.lineWidth = w * 1.55; g.stroke(wall);
  g.strokeStyle = "#5e503a"; g.lineWidth = w * 1.2; g.stroke(wall);
  g.strokeStyle = "#a8966f"; g.lineWidth = w * 1.02; g.stroke(wall);
  g.strokeStyle = "#cfc09c"; g.lineWidth = w * 0.78; g.stroke(wall);
  g.setLineDash([w * 0.5, w * 0.42]); g.strokeStyle = "#ece0c0"; g.lineWidth = w * 0.7; g.stroke(wall);
  g.setLineDash([]); g.strokeStyle = "#a8956d"; g.lineWidth = w * 0.18; g.stroke(wall);
  g.restore();
}
function shieldArt(g, x, y, k) {
  g.save();
  ell(g, x + k * 0.15, y + k * 1.05, k * 0.8, k * 0.22, "rgba(0,0,0,.3)");
  const p = new Path2D(); p.moveTo(x - k * 0.72, y - k * 0.78); p.lineTo(x + k * 0.72, y - k * 0.78); p.lineTo(x + k * 0.72, y); p.quadraticCurveTo(x + k * 0.62, y + k * 0.72, x, y + k); p.quadraticCurveTo(x - k * 0.62, y + k * 0.72, x - k * 0.72, y); p.closePath();
  const gr = g.createLinearGradient(x - k, y - k, x + k, y + k); gr.addColorStop(0, "#4b7fd0"); gr.addColorStop(1, "#1d3f86");
  g.fillStyle = gr; g.fill(p);
  g.lineWidth = k * 0.17; g.strokeStyle = "#f4ead0"; g.stroke(p);
  g.lineWidth = k * 0.05; g.strokeStyle = "#7a6a40"; g.stroke(p);
  star(g, x, y - k * 0.05, k * 0.42, k * 0.18, "#f6d34a");
  g.restore();
}

// ---------- Städte ----------
function drawCity(g, C, S, R, avoid, special) {
  const H = hitCtx();
  // Boden
  g.save(); g.clip(C.fill);
  g.fillStyle = "#d3bd91"; g.fillRect(0, 0, S, S);
  for (let i = 0; i < S * 1.2; i++) { g.fillStyle = R() < 0.5 ? "rgba(120,95,60,.18)" : "rgba(255,245,220,.22)"; const s = S * (0.006 + R() * 0.008); g.fillRect(R() * S, R() * S, s, s * 0.7); }
  // Plätze und Gassen
  const wallW = S * 0.052;
  const inside = (x, y, m) => {
    if (!H.isPointInPath(C.fill, x, y)) return false;
    if (C.kind === "full") return x > m && y > m && x < S - m && y < S - m;
    H.lineWidth = wallW * 2 + m * 2; return !H.isPointInStroke(C.wall, x, y);
  };
  const streets = new Path2D();
  let plaza = null;
  if (C.kind !== "cap") {
    for (let i = 0; i < 25 && !plaza; i++) { const x = S * (0.15 + R() * 0.7), y = S * (0.15 + R() * 0.7); if (inside(x, y, S * 0.1) && !avoid.some(([ax, ay, ar]) => Math.hypot(x - ax, y - ay) < ar + S * 0.08)) plaza = [x, y, S * (0.055 + R() * 0.025)]; }
  }
  const from = plaza || (() => { for (let i = 0; i < 25; i++) { const x = S * R(), y = S * R(); if (inside(x, y, S * 0.03)) return [x, y]; } return null; })();
  if (from) {
    const n = C.kind === "cap" ? 1 : 2 + Math.floor(R() * 2);
    for (let i = 0; i < n; i++) {
      const a = R() * TAU, l = S * (0.2 + R() * 0.2);
      const ex = from[0] + Math.cos(a) * l, ey = from[1] + Math.sin(a) * l, cx = (from[0] + ex) / 2 + (R() - 0.5) * S * 0.12, cy = (from[1] + ey) / 2 + (R() - 0.5) * S * 0.12;
      streets.moveTo(from[0], from[1]); streets.quadraticCurveTo(cx, cy, ex, ey);
    }
  }
  const streetW = S * 0.03;
  g.save(); g.lineCap = "round"; g.strokeStyle = "#e3d2ad"; g.lineWidth = streetW; g.stroke(streets); g.restore();
  if (plaza) {
    disc(g, plaza[0], plaza[1], plaza[2], "#e5d5b2");
    for (let i = 0; i < 18; i++) disc(g, plaza[0] + (R() - 0.5) * plaza[2] * 1.5, plaza[1] + (R() - 0.5) * plaza[2] * 1.5, Math.max(0.6, S * 0.004), "rgba(140,115,80,.35)");
    if (R() < 0.5) { disc(g, plaza[0], plaza[1], plaza[2] * 0.32, "#9a9284"); disc(g, plaza[0], plaza[1], plaza[2] * 0.22, "#5aa7d6"); }
    else tree(g, plaza[0], plaza[1], plaza[2] * 0.45, R);
    avoid.push(plaza);
  }
  // Häuser
  const step = S * 0.085, houses = [];
  for (let gy = -step / 2; gy < S + step; gy += step * 0.82) for (let gx = -step / 2; gx < S + step; gx += step) {
    const x = gx + (R() - 0.5) * step * 0.5 + (Math.round(gy / step) % 2 ? step * 0.45 : 0), y = gy + (R() - 0.5) * step * 0.35;
    const w = S * (0.06 + R() * 0.05), d = S * (0.048 + R() * 0.032);
    if (!H.isPointInPath(C.fill, x, y)) continue;
    if (C.kind !== "full") { H.lineWidth = wallW * 2.2 + Math.max(w, d); if (H.isPointInStroke(C.wall, x, y)) continue; }
    H.lineWidth = streetW + Math.max(w, d) * 0.9; if (H.isPointInStroke(streets, x, y)) continue;
    if (avoid.some(([ax, ay, ar]) => Math.hypot(x - ax, y - ay) < ar + w * 0.5)) continue;
    if (R() < 0.1) continue;
    const hh = S * (0.026 + R() * 0.016);
    houses.push({ x, y, w, d, h: hh, roof: ROOFS[Math.floor(R() * ROOFS.length)], v: R() < 0.5 });
  }
  houses.sort((a, b) => a.y - b.y);
  for (const hs of houses) {
    if (special && Math.hypot(hs.x - special[0], hs.y - special[1]) < special[2]) continue;
    house(g, hs.x, hs.y, hs.w, hs.d, hs.h, hs.roof, hs.v, R);
  }
  g.restore();
  // Mauer, Türme
  if (C.kind !== "full") {
    cityWall(g, C.wall, S);
    for (const L of C.lines) {
      const ts = C.kind === "cap" ? [0.3, 0.7] : C.kind === "band" ? [0.5] : [0.27, 0.73];
      for (const t of ts) { const [x, y] = L[Math.round(t * (L.length - 1))]; if (avoid.some(([ax, ay, ar]) => Math.hypot(x - ax, y - ay) < ar)) continue; roundTower(g, x, y + S * 0.012, S * 0.034, R() < 0.25 ? "#5d6575" : "#8f3a26"); }
    }
  }
}

// ---------- Wasser ----------
function pond(g, x, y, r, R, reeds = true) {
  ell(g, x + r * 0.04, y + r * 0.06, r * 1.16, r * 1.1, "rgba(40,60,20,.3)");
  ell(g, x, y, r * 1.13, r * 1.08, "#d8cc94");
  ell(g, x, y, r * 1.02, r * 0.98, "#3f86b5");
  const gr = g.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.1, x, y, r);
  gr.addColorStop(0, "#a7dcf5"); gr.addColorStop(0.55, "#64b0dd"); gr.addColorStop(1, "#4a96c8");
  ell(g, x, y, r * 0.95, r * 0.91, gr);
  g.strokeStyle = "rgba(255,255,255,.55)"; g.lineWidth = Math.max(0.8, r * 0.04); g.lineCap = "round";
  for (let i = 0; i < 4; i++) { const a = R() * TAU, d = r * (0.15 + R() * 0.45), rr = r * (0.12 + R() * 0.15); g.beginPath(); g.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, rr, Math.PI * 1.15, Math.PI * 1.75); g.stroke(); }
  if (reeds) for (let i = 0; i < 9; i++) {
    const a = R() * TAU, rx = x + Math.cos(a) * r * 1.02, ry = y + Math.sin(a) * r * 0.98;
    g.strokeStyle = "#4d7a2a"; g.lineWidth = Math.max(0.7, r * 0.035);
    for (let j = 0; j < 3; j++) { g.beginPath(); g.moveTo(rx + j * r * 0.04, ry); g.lineTo(rx + j * r * 0.04 + (R() - 0.5) * r * 0.08, ry - r * (0.12 + R() * 0.1)); g.stroke(); }
    disc(g, rx + r * 0.04, ry - r * 0.2, r * 0.025, "#6b4a2a");
  }
}

// ---------- Kloster, Garten, Wirtshaus, Kathedrale ----------
function abbey(g, x, y, S, R) {
  const k = S / 300;
  // Lichtung
  const cl = g.createRadialGradient(x, y + 8 * k, 4 * k, x, y + 8 * k, 80 * k); cl.addColorStop(0, "rgba(214,197,150,.95)"); cl.addColorStop(0.75, "rgba(205,188,140,.8)"); cl.addColorStop(1, "rgba(205,188,140,0)");
  ell(g, x, y + 8 * k, 80 * k, 62 * k, cl);
  // Klostergarten hinten links
  g.fillStyle = "#4f8a33"; g.fillRect(x - 62 * k, y - 40 * k, 38 * k, 30 * k);
  g.strokeStyle = "#cbbd98"; g.lineWidth = 3 * k; g.strokeRect(x - 62 * k, y - 40 * k, 38 * k, 30 * k);
  for (let i = 0; i < 4; i++) disc(g, x - 55 * k + (i % 2) * 22 * k, y - 32 * k + Math.floor(i / 2) * 14 * k, 4 * k, ["#e98fa8", "#f3c84a", "#f6f2d6", "#c9a6f0"][i]);
  // Kirchenschiff
  house(g, x - 6 * k, y + 10 * k, 78 * k, 34 * k, 26 * k, "#a8432c", false, null);
  // Rundbogenfenster
  g.fillStyle = "rgba(50,70,110,.8)";
  for (let i = 0; i < 4; i++) { const wx = x - 38 * k + i * 15 * k, wy = y + 10 * k; g.beginPath(); g.arc(wx, wy, 3.2 * k, Math.PI, 0); g.lineTo(wx + 3.2 * k, wy + 8 * k); g.lineTo(wx - 3.2 * k, wy + 8 * k); g.closePath(); g.fill(); }
  // Glockenturm
  const tx = x + 40 * k, ty = y + 14 * k, tw = 24 * k, th = 64 * k;
  g.fillStyle = "rgba(40,25,5,.3)"; g.fillRect(tx - tw / 2 + 14 * k, ty - 14 * k, tw, 28 * k);
  g.fillStyle = "#e9ddbc"; g.fillRect(tx - tw / 2, ty - th, tw, th);
  g.fillStyle = "rgba(120,95,55,.3)"; g.fillRect(tx + tw * 0.1, ty - th, tw * 0.4, th);
  g.fillStyle = "rgba(50,40,30,.8)"; g.beginPath(); g.arc(tx, ty - th + 16 * k, 4.5 * k, Math.PI, 0); g.lineTo(tx + 4.5 * k, ty - th + 24 * k); g.lineTo(tx - 4.5 * k, ty - th + 24 * k); g.closePath(); g.fill();
  g.fillStyle = "#6b4a2a"; g.fillRect(tx - 5 * k, ty - 14 * k, 10 * k, 14 * k);
  const rg = g.createLinearGradient(tx - tw / 2, 0, tx + tw / 2, 0); rg.addColorStop(0, "#c2563a"); rg.addColorStop(1, "#7f2f1f");
  g.fillStyle = rg; g.beginPath(); g.moveTo(tx - tw * 0.62, ty - th); g.lineTo(tx, ty - th - 32 * k); g.lineTo(tx + tw * 0.62, ty - th); g.closePath(); g.fill();
  g.strokeStyle = "#5a3b1e"; g.lineWidth = 2.2 * k; g.beginPath(); g.moveTo(tx, ty - th - 32 * k); g.lineTo(tx, ty - th - 46 * k); g.moveTo(tx - 5 * k, ty - th - 40 * k); g.lineTo(tx + 5 * k, ty - th - 40 * k); g.stroke();
  // Büsche
  bush(g, x - 52 * k, y + 30 * k, 9 * k, R); bush(g, x + 62 * k, y + 32 * k, 8 * k, R);
}
function gardenArt(g, x, y, k, R) {
  g.save();
  g.fillStyle = "rgba(30,45,15,.3)"; g.fillRect(x - k + k * 0.15, y - k * 0.8 + k * 0.2, k * 2, k * 1.6);
  g.fillStyle = "#2f6b2a"; g.beginPath(); g.roundRect(x - k, y - k * 0.8, k * 2, k * 1.6, k * 0.2); g.fill();
  g.fillStyle = "#d9c99a"; g.fillRect(x - k * 0.84, y - k * 0.64, k * 1.68, k * 1.28);
  const beds = [[-0.45, -0.3], [0.45, -0.3], [-0.45, 0.3], [0.45, 0.3]];
  beds.forEach(([dx, dy], i) => {
    g.fillStyle = "#5e9a3a"; g.beginPath(); g.roundRect(x + dx * k - k * 0.3, y + dy * k - k * 0.21, k * 0.6, k * 0.42, k * 0.06); g.fill();
    for (let j = 0; j < 4; j++) disc(g, x + dx * k + (R() - 0.5) * k * 0.42, y + dy * k + (R() - 0.5) * k * 0.28, k * 0.07, ["#f4f1d0", "#e98fa8", "#f3c24a", "#b780e0"][(i + j) % 4]);
  });
  disc(g, x, y, k * 0.2, "#e8dcc0"); disc(g, x, y, k * 0.15, "#7fb2d8"); disc(g, x - k * 0.04, y - k * 0.04, k * 0.05, "rgba(255,255,255,.7)");
  g.restore();
}
function innArt(g, x, y, k, R) {
  pond(g, x - k * 0.95, y + k * 0.5, k * 0.48, R, false);
  house(g, x + k * 0.2, y + k * 0.1, k * 1.45, k * 0.95, k * 0.62, "#7a3b1f", false, null);
  // Fachwerk
  g.strokeStyle = "rgba(90,55,25,.7)"; g.lineWidth = Math.max(0.6, k * 0.04);
  const fx = x + k * 0.2 - k * 0.725, fy = y + k * 0.1 + k * 0.475 - k * 0.62;
  g.beginPath(); for (let i = 1; i < 4; i++) { g.moveTo(fx + i * k * 0.36, fy); g.lineTo(fx + i * k * 0.36, fy + k * 0.62); } g.moveTo(fx, fy + k * 0.3); g.lineTo(fx + k * 1.45, fy + k * 0.3); g.stroke();
  // Wirtshausschild mit Krug
  const sx = x + k * 1.05, sy = y - k * 0.05;
  g.strokeStyle = "#4a2f15"; g.lineWidth = Math.max(1, k * 0.07); g.beginPath(); g.moveTo(sx - k * 0.12, sy - k * 0.2); g.lineTo(sx + k * 0.35, sy - k * 0.2); g.stroke();
  g.fillStyle = "#e9c45a"; g.beginPath(); g.roundRect(sx, sy - k * 0.16, k * 0.34, k * 0.3, k * 0.04); g.fill();
  g.strokeStyle = "#6b4a2a"; g.lineWidth = Math.max(0.6, k * 0.035); g.stroke();
  g.fillStyle = "#8a5a2a"; g.fillRect(sx + k * 0.1, sy - k * 0.1, k * 0.12, k * 0.17); g.fillStyle = "#fff6d8"; g.fillRect(sx + k * 0.1, sy - k * 0.12, k * 0.12, k * 0.04);
  // Fass und Bank
  ell(g, x - k * 0.35, y + k * 0.62, k * 0.15, k * 0.19, "#8a5a2a"); g.fillStyle = "#5a3b1e"; g.fillRect(x - k * 0.48, y + k * 0.58, k * 0.27, k * 0.03);
  g.fillStyle = "#7a5530"; g.fillRect(x + k * 0.1, y + k * 0.72, k * 0.5, k * 0.07);
}
function cathedralArt(g, x, y, k) {
  g.save();
  ell(g, x + k * 0.3, y + k * 0.8, k * 1.5, k * 0.35, "rgba(0,0,0,.28)");
  house(g, x - k * 0.15, y + k * 0.15, k * 2.0, k * 0.85, k * 0.9, "#6e6f7a", false, null);
  // Querhaus
  house(g, x - k * 0.2, y + k * 0.05, k * 0.7, k * 1.4, k * 0.95, "#5f606b", true, null);
  // Rosette
  disc(g, x - k * 0.2, y + k * 0.25, k * 0.17, "#d9a640", "#7a6a40", k * 0.04);
  // Doppeltürme vorne
  for (const dx of [0.75, 1.15]) {
    const tx = x + dx * k, ty = y + k * 0.62;
    g.fillStyle = "#e6dcc2"; g.fillRect(tx - k * 0.18, ty - k * 1.8, k * 0.36, k * 1.8);
    g.fillStyle = "rgba(110,90,60,.3)"; g.fillRect(tx + k * 0.02, ty - k * 1.8, k * 0.16, k * 1.8);
    g.fillStyle = "rgba(40,40,60,.75)"; g.fillRect(tx - k * 0.06, ty - k * 1.45, k * 0.12, k * 0.3);
    g.fillStyle = "#4e4f5a"; g.beginPath(); g.moveTo(tx - k * 0.24, ty - k * 1.8); g.lineTo(tx, ty - k * 2.55); g.lineTo(tx + k * 0.24, ty - k * 1.8); g.closePath(); g.fill();
    g.strokeStyle = "#f6d34a"; g.lineWidth = k * 0.06; g.beginPath(); g.moveTo(tx, ty - k * 2.55); g.lineTo(tx, ty - k * 2.8); g.moveTo(tx - k * 0.09, ty - k * 2.7); g.lineTo(tx + k * 0.09, ty - k * 2.7); g.stroke();
  }
  g.restore();
}
function village(g, x, y, S, R, corners) {
  const k = S / 300;
  disc(g, x, y, 26 * k, "#8b7650"); disc(g, x, y, 23 * k, "#d8c49b");
  for (let i = 0; i < 12; i++) disc(g, x + (R() - 0.5) * 32 * k, y + (R() - 0.5) * 32 * k, 1.3 * k, "rgba(120,95,60,.4)");
  // Häuser in den Ecken zwischen den Wegen
  for (const [dx, dy] of corners) house(g, x + dx * 40 * k, y + dy * 38 * k, (20 + R() * 8) * k, 15 * k, 10 * k, ROOFS[Math.floor(R() * ROOFS.length)], R() < 0.5, R);
  // Brunnen
  disc(g, x + 2 * k, y + 3 * k, 8 * k, "rgba(0,0,0,.25)");
  disc(g, x, y, 8 * k, "#a39b8c"); disc(g, x, y, 5.5 * k, "#4f9fd0"); disc(g, x - 1.5 * k, y - 1.5 * k, 1.8 * k, "rgba(255,255,255,.7)");
  g.strokeStyle = "#5a3b1e"; g.lineWidth = 1.6 * k; g.beginPath(); g.moveTo(x - 9 * k, y - 2 * k); g.lineTo(x - 9 * k, y - 14 * k); g.lineTo(x + 9 * k, y - 14 * k); g.lineTo(x + 9 * k, y - 2 * k); g.stroke();
  g.fillStyle = "#9b3a26"; g.beginPath(); g.moveTo(x - 12 * k, y - 13 * k); g.lineTo(x, y - 21 * k); g.lineTo(x + 12 * k, y - 13 * k); g.closePath(); g.fill();
}

// ---------- Symbole der Erweiterungen ----------
export function goodsIcon(g, x, y, k, w) {
  g.save();
  ell(g, x + k * 0.12, y + k * 0.15, k, k, "rgba(0,0,0,.25)");
  disc(g, x, y, k, "rgba(255,248,230,.95)", "rgba(80,50,20,.6)", k * 0.12);
  if (w === "wine") {
    for (const [dx, dy] of [[-0.3, -0.25], [0.3, -0.25], [0, -0.25], [-0.15, 0.05], [0.15, 0.05], [0, 0.35]]) { disc(g, x + dx * k, y + dy * k, k * 0.22, "#6d2380"); disc(g, x + dx * k - k * 0.06, y + dy * k - k * 0.06, k * 0.07, "rgba(255,255,255,.35)"); }
    g.strokeStyle = "#3f7a2a"; g.lineWidth = k * 0.12; g.beginPath(); g.moveTo(x, y - k * 0.5); g.lineTo(x + k * 0.15, y - k * 0.75); g.stroke();
  } else if (w === "grain") {
    g.strokeStyle = "#b88a1e"; g.lineWidth = k * 0.1;
    for (const a of [-0.35, 0, 0.35]) { g.beginPath(); g.moveTo(x, y + k * 0.7); g.lineTo(x + Math.sin(a) * k * 0.8, y - k * 0.5); g.stroke(); }
    for (const a of [-0.35, 0, 0.35]) { g.beginPath(); g.ellipse(x + Math.sin(a) * k * 0.7, y - k * 0.42, k * 0.16, k * 0.32, a, 0, TAU); g.fillStyle = "#e2b43c"; g.fill(); }
    g.fillStyle = "#8a5a12"; g.fillRect(x - k * 0.3, y + k * 0.12, k * 0.6, k * 0.12);
  } else {
    g.fillStyle = "#3b6fb8"; g.fillRect(x - k * 0.55, y - k * 0.35, k * 1.1, k * 0.7);
    g.fillStyle = "#6a98d8"; g.fillRect(x - k * 0.55, y - k * 0.35, k * 1.1, k * 0.2);
    disc(g, x - k * 0.55, y, k * 0.36, "#2e5a99");
  }
  g.restore();
}
export function flier(g, x, y, k, dir) {
  g.save(); g.translate(x, y); g.rotate(dir * Math.PI / 4);
  ell(g, k * 0.25, k * 0.35, k * 1.1, k * 0.28, "rgba(0,0,0,.22)");
  g.fillStyle = "#efe5cc"; g.strokeStyle = "#6b4a2a"; g.lineWidth = k * 0.09;
  g.beginPath(); g.moveTo(-k * 1.1, k * 0.05); g.quadraticCurveTo(0, -k * 0.55, k * 1.1, k * 0.05); g.lineTo(k * 1.0, k * 0.22); g.quadraticCurveTo(0, -k * 0.25, -k * 1.0, k * 0.22); g.closePath(); g.fill(); g.stroke();
  g.strokeStyle = "rgba(107,74,42,.5)"; g.lineWidth = k * 0.04; for (const s of [-0.6, -0.3, 0.3, 0.6]) { g.beginPath(); g.moveTo(s * k, -k * 0.2); g.lineTo(s * k * 1.05, k * 0.12); g.stroke(); }
  g.fillStyle = "#9a6a3a"; g.strokeStyle = "#6b4a2a"; g.lineWidth = k * 0.09; g.beginPath(); g.ellipse(0, k * 0.2, k * 0.16, k * 0.7, 0, 0, TAU); g.fill(); g.stroke();
  g.fillStyle = "#d33a2c"; g.beginPath(); g.moveTo(0, -k * 1.15); g.lineTo(k * 0.32, -k * 0.7); g.lineTo(-k * 0.32, -k * 0.7); g.closePath(); g.fill();
  g.restore();
}
function goldMine(g, x, y, k) {
  g.save();
  ell(g, x + k * 0.2, y + k * 0.55, k * 1.15, k * 0.3, "rgba(0,0,0,.25)");
  const gr = g.createLinearGradient(x - k, y - k, x + k, y + k); gr.addColorStop(0, "#a3835a"); gr.addColorStop(1, "#6f5536");
  g.fillStyle = gr; g.beginPath(); g.moveTo(x - k * 1.05, y + k * 0.5); g.quadraticCurveTo(x - k * 0.6, y - k * 0.85, x, y - k * 0.8); g.quadraticCurveTo(x + k * 0.6, y - k * 0.85, x + k * 1.05, y + k * 0.5); g.closePath(); g.fill();
  for (let i = 0; i < 5; i++) ell(g, x + (i - 2) * k * 0.35, y - k * 0.3 + Math.abs(i - 2) * k * 0.18, k * 0.16, k * 0.1, "rgba(60,45,30,.35)");
  g.fillStyle = "#1e1710"; g.beginPath(); g.moveTo(x - k * 0.42, y + k * 0.5); g.lineTo(x - k * 0.42, y - k * 0.05); g.quadraticCurveTo(x, y - k * 0.45, x + k * 0.42, y - k * 0.05); g.lineTo(x + k * 0.42, y + k * 0.5); g.closePath(); g.fill();
  g.strokeStyle = "#5a3b1e"; g.lineWidth = k * 0.13; g.beginPath(); g.moveTo(x - k * 0.45, y + k * 0.5); g.lineTo(x - k * 0.45, y - k * 0.08); g.quadraticCurveTo(x, y - k * 0.5, x + k * 0.45, y - k * 0.08); g.lineTo(x + k * 0.45, y + k * 0.5); g.stroke();
  // Lore mit Gold
  g.fillStyle = "#5a5f66"; g.fillRect(x + k * 0.5, y + k * 0.28, k * 0.5, k * 0.28);
  disc(g, x + k * 0.6, y + k * 0.6, k * 0.07, "#222"); disc(g, x + k * 0.9, y + k * 0.6, k * 0.07, "#222");
  for (const [dx, dy] of [[0.6, 0.24], [0.75, 0.2], [0.9, 0.24]]) disc(g, x + dx * k, y + dy * k, k * 0.09, "#f2c230");
  g.restore();
}
function magicSym(g, x, y, k) {
  g.save();
  const gr = g.createRadialGradient(x - k * 0.3, y - k * 0.3, k * 0.1, x, y, k); gr.addColorStop(0, "#7a4fc0"); gr.addColorStop(1, "#33195e");
  disc(g, x, y, k * 1.05, "rgba(0,0,0,.25)");
  disc(g, x, y, k, gr, "#e6d6ff", k * 0.12);
  star(g, x, y, k * 0.62, k * 0.26, "#ffe27a", 5);
  for (const [dx, dy] of [[0.55, -0.55], [-0.6, 0.45], [0.55, 0.5]]) disc(g, x + dx * k * 0.95, y + dy * k * 0.95, k * 0.08, "#fff");
  g.restore();
}
function robberSym(g, x, y, k) {
  g.save();
  ell(g, x + k * 0.15, y + k * 0.85, k * 0.75, k * 0.22, "rgba(0,0,0,.28)");
  g.fillStyle = "#3a3330"; g.beginPath(); g.moveTo(x - k * 0.6, y + k * 0.8); g.quadraticCurveTo(x - k * 0.5, y - k * 0.1, x, y - k * 0.2); g.quadraticCurveTo(x + k * 0.5, y - k * 0.1, x + k * 0.6, y + k * 0.8); g.closePath(); g.fill();
  disc(g, x, y - k * 0.42, k * 0.36, "#3a3330");
  g.fillStyle = "#c9302c"; g.fillRect(x - k * 0.36, y - k * 0.5, k * 0.72, k * 0.16);
  disc(g, x - k * 0.14, y - k * 0.42, k * 0.05, "#fff"); disc(g, x + k * 0.14, y - k * 0.42, k * 0.05, "#fff");
  ell(g, x + k * 0.55, y + k * 0.45, k * 0.25, k * 0.3, "#c79a2c");
  g.restore();
}
function cropCircle(g, x, y, r, kind) {
  g.save();
  disc(g, x, y, r, "#e6d283");
  g.strokeStyle = "#c2a84e"; g.lineWidth = r * 0.07;
  for (const f of [0.82, 0.55]) { g.beginPath(); g.arc(x, y, r * f, 0, TAU); g.stroke(); }
  for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; disc(g, x + Math.cos(a) * r * 0.68, y + Math.sin(a) * r * 0.68, r * 0.08, "#f4e7ad"); }
  disc(g, x, y, r * 0.42, "#f6eab8", "#a88d3a", r * 0.05);
  const k = r * 0.3;
  g.strokeStyle = "#5a3b1e"; g.fillStyle = "#5a3b1e"; g.lineWidth = k * 0.25; g.lineCap = "round";
  if (kind === "field") {
    g.beginPath(); g.moveTo(x, y + k); g.lineTo(x, y - k * 0.2); g.moveTo(x - k * 0.5, y - k * 0.2); g.lineTo(x + k * 0.5, y - k * 0.2);
    for (const dx of [-0.5, 0, 0.5]) { g.moveTo(x + dx * k, y - k * 0.2); g.lineTo(x + dx * k, y - k); }
    g.stroke();
  } else if (kind === "road") {
    g.beginPath(); g.moveTo(x - k * 0.6, y + k * 0.8); g.lineTo(x + k * 0.2, y - k * 0.2); g.stroke();
    g.beginPath(); g.ellipse(x + k * 0.35, y - k * 0.4, k * 0.32, k * 0.5, Math.PI / 4, 0, TAU); g.fill();
  } else {
    g.beginPath(); g.moveTo(x - k * 0.65, y - k * 0.75); g.lineTo(x + k * 0.65, y - k * 0.75); g.lineTo(x + k * 0.65, y); g.quadraticCurveTo(x + k * 0.55, y + k * 0.7, x, y + k * 0.95); g.quadraticCurveTo(x - k * 0.55, y + k * 0.7, x - k * 0.65, y); g.closePath(); g.fill();
  }
  g.restore();
}
function wheatField(g, x, y, r, R) {
  g.save();
  g.fillStyle = "rgba(60,70,20,.25)"; g.beginPath(); g.roundRect(x - r + 3, y - r + 3, 2 * r, 2 * r, r * 0.25); g.fill();
  g.fillStyle = "#d9c26a"; g.beginPath(); g.roundRect(x - r, y - r, 2 * r, 2 * r, r * 0.25); g.fill();
  g.save(); g.clip();
  g.strokeStyle = "#c4aa4d"; g.lineWidth = Math.max(1, r * 0.05);
  for (let yy = y - r; yy < y + r; yy += r * 0.14) { g.beginPath(); g.moveTo(x - r, yy); g.lineTo(x + r, yy + r * 0.04); g.stroke(); }
  for (let i = 0; i < r * 0.8; i++) disc(g, x + (R() - 0.5) * 2 * r, y + (R() - 0.5) * 2 * r, Math.max(0.6, r * 0.015), "rgba(255,240,180,.5)");
  g.restore(); g.restore();
}

// ---------------------------------------------------------------------
// Ein Plättchen (ungedreht) zeichnen
// ---------------------------------------------------------------------
export function drawTileArt(g, id, S) {
  const T = TILES[id], rt = rot(id, 0), R = rng(hash(id) * 7 + 13);
  const [hx0, hy0] = hubOf(T), HX = S / 2 + hx0 * S, HY = S / 2 + hy0 * S, hub = [HX, HY];
  // ---------- Wiese ----------
  const tex = grassTexture(S), pat = g.createPattern(tex, "repeat");
  pat.setTransform(new DOMMatrix().translate(((hash(id) % 997) / 997) * S, ((hash(id + "y") % 991) / 991) * S));
  g.fillStyle = pat; g.fillRect(0, 0, S, S);
  // ---------- Geometrie ----------
  const lakeR = (T.hubR || LAKE_R) * S, cropR = (T.hubR || CROP_R) * S;
  const endR = T.lake ? lakeR * 0.92 : T.crop ? cropR * 0.95 : 0;
  const cities = [], roads = [], rivers = [];
  rt.feats.forEach((f, i) => {
    if (f.k === "city") {
      const others = rt.feats.filter(o => o.k === "city" && o !== f).flatMap(o => o.sides);
      cities.push({ f, i, ...cityGeom(f, S, others, rng(hash(id + ":" + i) + 77), !!(T.road && T.road.length)) });
    }
    else if (f.k === "road") roads.push({ f, i, ...lineGeom(f, S, hub, endR) });
    else if (f.k === "river") rivers.push({ f, i, ...lineGeom(f, S, hub, 0) });
  });
  const monXY = T.mon ? [S / 2 + (T.monPos ? T.monPos[0] : 0) * S, S / 2 + (T.monPos ? T.monPos[1] : 0) * S] : null;
  const gardenXY = T.garden ? [S / 2 + (T.gardenPos || [0.25, 0.25])[0] * S, S / 2 + (T.gardenPos || [0.25, 0.25])[1] * S] : null;
  const symXY = T.sym ? [S / 2 + T.sym[0] * S, S / 2 + T.sym[1] * S] : null;
  const innXY = T.innPos ? [S / 2 + T.innPos[0] * S, S / 2 + T.innPos[1] * S] : null;
  const singles = roads.filter(r => r.f.sides.length === 1).length;
  const hasVillage = !T.mon && !T.lake && !T.crop && !rivers.length && (singles >= 3 || (singles === 2 && T.hub));
  const Hc = hitCtx();
  const vCorners = hasVillage ? [[-1, -1], [1, -1], [-1, 1], [1, 1]].filter(([dx, dy]) => {
    const x = HX + dx * S * 0.133, y = HY + dy * S * 0.127;
    if ([innXY, gardenXY, symXY].some(p => p && Math.hypot(p[0] - x, p[1] - y) < S * 0.2)) return false;
    return !cities.some(c => { if (Hc.isPointInPath(c.fill, x, y)) return true; Hc.lineWidth = S * 0.16; return Hc.isPointInStroke(c.wall, x, y); });
  }).sort(() => R() - 0.5).slice(0, 3).sort((a, b) => a[1] - b[1]) : [];
  // Belegung für die Landschaft
  const mask = makeMask(S, m => {
    for (const c of cities) { m.fill(c.fill); m.lineWidth = S * 0.09; m.stroke(c.wall); }
    for (const r of roads) { m.lineWidth = S * ROAD_W * 1.6; m.stroke(r.path); }
    for (const r of rivers) { m.lineWidth = S * 0.26; m.stroke(r.path); }
    const circ = (x, y, r) => { m.beginPath(); m.arc(x, y, r, 0, TAU); m.fill(); };
    if (T.lake) circ(HX, HY, lakeR * 1.25);
    if (T.crop) m.fillRect(HX - cropR * 1.45, HY - cropR * 1.45, cropR * 2.9, cropR * 2.9);
    if (T.src) circ(HX, HY, S * 0.15);
    if (T.rend) circ(HX, HY, S * 0.33);
    if (hasVillage) { circ(HX, HY, S * 0.11); for (const [dx, dy] of vCorners) circ(HX + dx * S * 0.13, HY + dy * S * 0.13, S * 0.07); }
    if (monXY) { m.beginPath(); m.ellipse(monXY[0], monXY[1] + S * 0.02, S * 0.26, S * 0.22, 0, 0, TAU); m.fill(); }
    if (gardenXY) circ(gardenXY[0], gardenXY[1], S * 0.16);
    if (symXY) circ(symXY[0], symXY[1], S * 0.15);
    if (innXY) { circ(innXY[0], innXY[1], S * 0.15); circ(innXY[0] - S * 0.12, innXY[1] + S * 0.06, S * 0.08); }
  });
  // ---------- Felder und Weizen ----------
  if (T.crop) wheatField(g, HX, HY, cropR * 1.4, R);
  const big = !cities.length && !T.crop && !T.lake;
  if (R() < (big ? 0.55 : 0.3)) {
    for (let tries = 0; tries < 14; tries++) {
      const w = S * (0.2 + R() * 0.12), h = S * (0.12 + R() * 0.06), x = S * (0.18 + R() * 0.64), y = S * (0.18 + R() * 0.64), a = (R() - 0.5) * 0.8;
      let ok = true;
      for (let i = -1; i <= 1 && ok; i++) for (let j = -1; j <= 1 && ok; j++) {
        const px = x + Math.cos(a) * i * w / 2 - Math.sin(a) * j * h / 2, py = y + Math.sin(a) * i * w / 2 + Math.cos(a) * j * h / 2;
        if (!mask.free(px, py, S * 0.035, 0.4)) ok = false;
      }
      if (!ok) continue;
      farmland(g, x, y, w, h, a, R);
      mask.mark(m => { m.save(); m.translate(x, y); m.rotate(a); m.fillRect(-w / 2 - S * 0.02, -h / 2 - S * 0.02, w + S * 0.04, h + S * 0.04); m.restore(); });
      break;
    }
  }
  if (T.crop) cropCircle(g, HX, HY, cropR, T.crop);
  // ---------- Fluss ----------
  g.lineCap = "round"; g.lineJoin = "round";
  if (rivers.length) {
    for (const r of rivers) { g.strokeStyle = "rgba(40,60,20,.3)"; g.lineWidth = S * 0.235; g.stroke(r.path); }
    for (const r of rivers) { g.strokeStyle = "#d6cb93"; g.lineWidth = S * 0.21; g.stroke(r.path); }
    for (const r of rivers) { g.strokeStyle = "#3a7fae"; g.lineWidth = S * RIVER_W; g.stroke(r.path); }
    for (const r of rivers) { g.strokeStyle = "#57a3d4"; g.lineWidth = S * RIVER_W * 0.72; g.stroke(r.path); }
    for (const r of rivers) { g.strokeStyle = "rgba(150,210,240,.55)"; g.lineWidth = S * RIVER_W * 0.3; g.stroke(r.path); }
    for (const r of rivers) {
      g.save(); g.strokeStyle = "rgba(255,255,255,.55)"; g.lineWidth = Math.max(0.8, S * 0.007); g.setLineDash([S * 0.035, S * 0.07]); g.lineDashOffset = R() * S * 0.1;
      for (const o of [-0.2, 0.25]) { g.save(); const [tx, ty] = r.tan(0.5); g.translate(-ty * o * S * RIVER_W, tx * o * S * RIVER_W); g.stroke(r.path); g.restore(); }
      g.restore();
      // Schilf am Ufer
      for (let i = 0; i < 10; i++) {
        const t = 0.08 + R() * 0.84, [px, py] = r.pt(t), [tx, ty] = r.tan(t), side = R() < 0.5 ? -1 : 1, off = S * 0.105 * side;
        const x = px - ty * off, y = py + tx * off;
        g.strokeStyle = "#4d7a2a"; g.lineWidth = Math.max(0.7, S * 0.004);
        for (let j = 0; j < 3; j++) { g.beginPath(); g.moveTo(x + j * S * 0.006, y); g.lineTo(x + j * S * 0.006 + (R() - 0.5) * S * 0.01, y - S * (0.02 + R() * 0.015)); g.stroke(); }
      }
    }
    if (T.src) { pond(g, HX, HY, S * 0.085, R, false); for (let i = 0; i < 9; i++) { const a = i / 9 * TAU + 0.3; rock(g, HX + Math.cos(a) * S * 0.11, HY + Math.sin(a) * S * 0.1, S * 0.022); } }
    if (T.rend) pond(g, HX, HY, S * 0.25, R);
  }
  // ---------- Straßen ----------
  const strokeAll = (list, col, w) => { g.strokeStyle = col; g.lineWidth = w; for (const r of list) g.stroke(r.path); };
  const paintRoads = list => {
    strokeAll(list, "rgba(50,40,15,.22)", S * ROAD_W * 1.5);
    strokeAll(list, "#8a7550", S * ROAD_W * 1.2);
    strokeAll(list, "#d6c196", S * ROAD_W);
    strokeAll(list, "rgba(150,122,80,.5)", S * ROAD_W * 0.62);
    strokeAll(list, "#dac7a0", S * ROAD_W * 0.42);
    for (const r of list) {
      for (let i = 0; i < 10; i++) { const t = R(), [px, py] = r.pt(t), [tx, ty] = r.tan(t), o = (R() - 0.5) * S * ROAD_W * 0.8; disc(g, px - ty * o, py + tx * o, Math.max(0.6, S * 0.004), R() < 0.5 ? "rgba(120,100,70,.6)" : "rgba(245,235,210,.8)"); }
      g.strokeStyle = "#5d8e35"; g.lineWidth = Math.max(0.7, S * 0.004);
      for (let i = 0; i < 14; i++) {
        const t = 0.05 + R() * 0.9, [px, py] = r.pt(t), [tx, ty] = r.tan(t), o = S * ROAD_W * (0.6 + R() * 0.08) * (R() < 0.5 ? -1 : 1);
        const x = px - ty * o, y = py + tx * o;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + (R() - 0.5) * S * 0.01, y - S * 0.016); g.stroke();
      }
    }
  };
  if (T.bridge) { paintRoads([roads[0]]); paintRoads([roads[1]]); }
  else if (roads.length) paintRoads(roads);
  // Brücke über die Kreuzung (Straße über Straße oder über den Fluss)
  const bridgeRoad = T.bridge ? roads[1] : rivers.length ? roads.find(r => r.f.sides.length === 2 && rivers.some(v => v.f.sides.length === 2 && !v.f.sides.some(s => r.f.sides.includes(s)))) : null;
  if (bridgeRoad) {
    const horiz = bridgeRoad.f.sides.includes(1), w = S * ROAD_W * 0.62, a = S * 0.32, b = S * 0.68;
    g.save(); g.fillStyle = "rgba(0,0,0,.25)";
    if (horiz) g.fillRect(a, S / 2 + w + 1, b - a, S * 0.02); else g.fillRect(S / 2 + w + 1, a, S * 0.02, b - a);
    g.strokeStyle = "#7a5530"; g.lineWidth = S * 0.018; g.lineCap = "round";
    for (const o of [-1, 1]) { g.beginPath(); if (horiz) { g.moveTo(a, S / 2 + o * w); g.lineTo(b, S / 2 + o * w); } else { g.moveTo(S / 2 + o * w, a); g.lineTo(S / 2 + o * w, b); } g.stroke(); }
    g.fillStyle = "#5a3b1e"; for (const o of [-1, 1]) for (const p of [a, (a + b) / 2, b]) { if (horiz) disc(g, p, S / 2 + o * w, S * 0.012, "#5a3b1e"); else disc(g, S / 2 + o * w, p, S * 0.012, "#5a3b1e"); }
    g.restore();
  }
  // ---------- See mit Stegen ----------
  if (T.lake) {
    pond(g, HX, HY, lakeR, R);
    for (const r of roads) {
      const [sx, sy] = r.a, d = Math.hypot(sx - HX, sy - HY), ux = (sx - HX) / d, uy = (sy - HY) / d;
      g.save(); g.strokeStyle = "#6b4a28"; g.lineWidth = S * 0.06; g.lineCap = "butt";
      g.beginPath(); g.moveTo(HX + ux * lakeR * 1.1, HY + uy * lakeR * 1.1); g.lineTo(HX + ux * lakeR * 0.55, HY + uy * lakeR * 0.55); g.stroke();
      g.strokeStyle = "#a57a4a"; g.lineWidth = S * 0.045; g.stroke();
      g.strokeStyle = "rgba(60,40,20,.6)"; g.lineWidth = Math.max(0.6, S * 0.004);
      for (let i = 0; i < 5; i++) { const t = 0.58 + i * 0.11, px = HX + ux * lakeR * t, py = HY + uy * lakeR * t; g.beginPath(); g.moveTo(px - uy * S * 0.022, py + ux * S * 0.022); g.lineTo(px + uy * S * 0.022, py - ux * S * 0.022); g.stroke(); }
      for (const o of [-1, 1]) disc(g, HX + ux * lakeR * 0.57 - uy * S * 0.024 * o, HY + uy * lakeR * 0.57 + ux * S * 0.024 * o, S * 0.008, "#4a2f15");
      g.restore();
    }
  }
  if (hasVillage) village(g, HX, HY, S, R, vCorners);
  if (rivers.length && singles === 1 && T.hub && !T.mon) { const r0 = roads[0]; const [tx, ty] = r0.tan(1); house(g, HX - tx * S * 0.02 + S * 0.075, HY - ty * S * 0.02, S * 0.08, S * 0.055, S * 0.035, "#8a4a2a", false, null); }
  // ---------- Kloster (Lichtung unter den Städten) ----------
  // ---------- Städte ----------
  const H = hitCtx();
  for (const c of cities) {
    const avoid = [];
    // Tore: Straßen, die in der Stadt enden
    const gates = [];
    for (const r of roads) {
      if (r.f.sides.length !== 1 || !H.isPointInPath(c.fill, r.b[0], r.b[1])) continue;
      let t0 = 0;
      for (let t = 0; t <= 1; t += 0.02) { const [x, y] = r.pt(t); if (H.isPointInPath(c.fill, x, y)) { t0 = t; break; } }
      const [gx, gy] = r.pt(t0), [tx, ty] = r.tan(t0);
      gates.push([gx, gy, [tx, ty]]); avoid.push([gx, gy, S * 0.1]);
    }
    let special = null;
    if (c.f.cath) { avoid.push([S / 2 - S * 0.05, S / 2, S * 0.3]); special = [S / 2 - S * 0.05, S / 2, S * 0.3]; }
    else if (c.kind === "full") avoid.push([S * 0.42, S * 0.46, S * 0.14]);
    drawCity(g, c, S, R, avoid, special);
    for (const [gx, gy, dir] of gates) gatehouse(g, gx, gy, dir, S);
    if (c.f.cath) cathedralArt(g, S / 2 - S * 0.12, S / 2 + S * 0.02, S * 0.12);
    else if (c.kind === "full") keep(g, S * 0.42, S * 0.48, S * 0.17, R);
  }
  // Wappen und Waren
  rt.feats.forEach((f, i) => {
    if (f.k !== "city") return;
    const [x, y] = featPos(id, 0, i);
    if (f.p) shieldArt(g, S / 2 + x * S + S * 0.16, S / 2 + y * S - S * 0.06, S * 0.075);
    if (f.goods) {
      let gx = x, gy = y;
      if (f.sides.length === 4) { gx = -0.2; gy = -0.18; }
      else if (Math.abs(x) >= Math.abs(y)) gy += f.p ? -0.17 : 0.16; else gx += f.p ? -0.17 : 0.16;
      goodsIcon(g, S / 2 + gx * S, S / 2 + gy * S, S * 0.075, f.goods);
    }
  });
  // ---------- Kloster, Garten, Wirtshaus ----------
  if (monXY) abbey(g, monXY[0], monXY[1], T.monPos || T.road ? S * 0.85 : S, R);
  if (gardenXY) gardenArt(g, gardenXY[0], gardenXY[1], S * 0.12, R);
  if (innXY) innArt(g, innXY[0], innXY[1], S * 0.115, R);
  // ---------- Bäume, Büsche, Steine ----------
  const nTrees = cities.length ? 3 : 6;
  let placed = 0;
  for (let tries = 0; tries < 70 && placed < nTrees; tries++) {
    const r = S * (0.038 + R() * 0.03), x = R() * S, y = R() * S;
    if (!mask.free(x, y + r * 0.3, r * 1.15)) continue;
    // Wäldchen: gelegentlich zwei, drei Bäume nah beieinander
    (R() < 0.25 ? conifer : tree)(g, x, y, r, R);
    mask.mark(m => { m.beginPath(); m.arc(x, y, r * 1.1, 0, TAU); m.fill(); });
    placed++;
  }
  for (let i = 0, n = 0; i < 50 && n < 6; i++) { const r = S * (0.018 + R() * 0.014), x = R() * S, y = R() * S; if (!mask.free(x, y, r * 1.3)) continue; bush(g, x, y, r, R); mask.mark(m => { m.beginPath(); m.arc(x, y, r, 0, TAU); m.fill(); }); n++; }
  for (let i = 0, n = 0; i < 20 && n < 2; i++) { const r = S * (0.009 + R() * 0.008), x = R() * S, y = R() * S; if (!mask.free(x, y, r * 1.5)) continue; rock(g, x, y, r); n++; }
  // ---------- Symbole ----------
  if (symXY) {
    const [X, Y] = symXY;
    if (T.fly != null) flier(g, X, Y, S * 0.13, T.fly);
    else if (T.gold) goldMine(g, X, Y, S * 0.11);
    else if (T.magic) magicSym(g, X, Y, S * 0.085);
    else if (T.robber) robberSym(g, X, Y, S * 0.115);
  }
}

// ---------------------------------------------------------------------
// Zwischenspeicher mit Stufen; hohe Auflösungen werden nach und nach im Hintergrund gezeichnet
// ---------------------------------------------------------------------
const LEVELS = [64, 128, 256, 512];
const cache = new Map();        // "id:res" → canvas
const queue = [];               // ["id", res]
const queued = new Set();
let big = 0;
function render(id, res) {
  const cv = document.createElement("canvas");
  cv.width = cv.height = res;
  drawTileArt(cv.getContext("2d"), id, res);
  cache.set(id + ":" + res, cv);
  if (res === 512 && ++big > 90) {   // große Bilder begrenzen
    for (const k of cache.keys()) if (k.endsWith(":512")) { cache.delete(k); big--; if (big <= 70) break; }
  }
  return cv;
}
/** Bild eines Plättchens; sofort verfügbar (ggf. gröber), höhere Auflösung kommt nach */
export function tileImage(id, px, sync = false) {
  const res = LEVELS.find(l => l >= px) || 512;
  const hit = cache.get(id + ":" + res);
  if (hit) return hit;
  if (sync || res <= 128) return render(id, res);
  const qk = id + ":" + res;
  if (!queued.has(qk)) { queued.add(qk); queue.push([id, res]); }
  for (let i = LEVELS.indexOf(res) - 1; i >= 0; i--) { const c = cache.get(id + ":" + LEVELS[i]); if (c) return c; }
  return render(id, 128);
}
/** Warteschlange abarbeiten (höchstens `ms` Millisekunden); true = es kam etwas Neues */
export function pumpTiles(ms = 8) {
  if (!queue.length) return false;
  const t0 = performance.now();
  let n = 0;
  while (queue.length && (n === 0 || performance.now() - t0 < ms)) {
    const [id, res] = queue.shift();
    queued.delete(id + ":" + res);
    if (!cache.has(id + ":" + res)) render(id, res);
    n++;
  }
  return true;
}
