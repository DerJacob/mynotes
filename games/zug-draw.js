// =====================================================================
// Zug um Zug – Zeichnen: Landkarten im Stil alter Reisekarten, Strecken, Züge, Städte, Grenzpunkte,
// Bahnhöfe, Wagenkarten und Zielkarten. Alles prozedural, keine Bilddateien. Jede Funktion bekommt die Karte M.
// =====================================================================
import { getMap, nodesOf, COLOR_HEX, PAX_HEX } from "./zug-maps.js?v=3";
export { getMap };

const TAU = Math.PI * 2;
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const c = [n >> 16, (n >> 8) & 255, n & 255].map(v => Math.max(0, Math.min(255, Math.round(f > 1 ? v + (255 - v) * (f - 1) : v * f))));
  return "rgb(" + c.join(",") + ")";
}
const polyPath = (pts, s = 1, close = true) => { const p = new Path2D(); pts.forEach(([x, y], i) => i ? p.lineTo(x * s, y * s) : p.moveTo(x * s, y * s)); if (close) p.closePath(); return p; };
const smoothPath = (pts, s = 1, close = true) => {
  const p = new Path2D(), n = pts.length;
  const P = i => pts[(i + n) % n];
  p.moveTo((P(0)[0] + P(1)[0]) / 2 * s, (P(0)[1] + P(1)[1]) / 2 * s);
  for (let i = 1; i <= (close ? n : n - 1); i++) { const a = P(i), b = P(i + 1); p.quadraticCurveTo(a[0] * s, a[1] * s, (a[0] + b[0]) / 2 * s, (a[1] + b[1]) / 2 * s); }
  if (close) p.closePath();
  return p;
};

// ---------------------------------------------------------------------
// Streckengeometrie (in Karteneinheiten)
// ---------------------------------------------------------------------
const CITY_R = 0.3, LANE = 0.2, CAR_W = 0.3;
/** Waggonplätze einer Strecke: [{x, y, a (Winkel), l (Länge)}] */
export function routeSlots(M, r) {
  if (r._slots) return r._slots;
  const A = M.cities[r.a], B = M.cities[r.b];
  const c = r.via || [(A.x + B.x) / 2, (A.y + B.y) / 2];
  // Kurve abtasten
  const pts = [];
  for (let i = 0; i <= 60; i++) { const t = i / 60, u = 1 - t; pts.push([u * u * A.x + 2 * u * t * c[0] + t * t * B.x, u * u * A.y + 2 * u * t * c[1] + t * t * B.y]); }
  // Spur versetzen (Doppelstrecken)
  const off = r.lane * LANE;
  const P = pts.map((p, i) => {
    const q = pts[Math.min(60, i + 1)], o = pts[Math.max(0, i - 1)], dx = q[0] - o[0], dy = q[1] - o[1], d = Math.hypot(dx, dy) || 1;
    return [p[0] - dy / d * off, p[1] + dx / d * off];
  });
  const acc = [0];
  for (let i = 1; i < P.length; i++) acc.push(acc[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  const L = acc[acc.length - 1], s0 = CITY_R + 0.05, s1 = L - CITY_R - 0.05, usable = s1 - s0;
  // Waggons höchstens 1,2 lang; ist die Strecke länger, verteilen sie sich gleichmäßig auf dem Gleis
  let gap = 0.07, cl = (usable - gap * (r.len - 1)) / r.len, start = s0;
  if (cl > 1.2) { cl = 1.2; gap = (usable - cl * r.len) / (r.len + 1); start = s0 + gap; }
  const at = s => { let i = 1; while (i < acc.length - 1 && acc[i] < s) i++; const t = (s - acc[i - 1]) / ((acc[i] - acc[i - 1]) || 1); return [P[i - 1][0] + (P[i][0] - P[i - 1][0]) * t, P[i - 1][1] + (P[i][1] - P[i - 1][1]) * t]; };
  const slots = [];
  for (let k = 0; k < r.len; k++) {
    const sa = start + k * (cl + gap), sb = sa + cl, a = at(sa), b = at(sb);
    slots.push({ x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, a: Math.atan2(b[1] - a[1], b[0] - a[0]), l: cl });
  }
  // Gleis von Stadt zu Stadt: Punkte mit Richtung, alle 0,16 Einheiten eine Schwelle
  const track = [];
  for (let s = CITY_R * 0.9; s <= L - CITY_R * 0.9; s += 0.16) { const a = at(s), b = at(s + 0.02); track.push([a[0], a[1], Math.atan2(b[1] - a[1], b[0] - a[0])]); }
  r._track = track;
  r._slots = slots;
  return slots;
}
/** Welche Strecke liegt unter dem Punkt (Karteneinheiten)? */
export function routeAt(M, x, y, pad = 0.08) {
  let best = null, bd = Infinity;
  for (const r of M.routes) for (const s of routeSlots(M, r)) {
    const dx = x - s.x, dy = y - s.y, ca = Math.cos(-s.a), sa = Math.sin(-s.a);
    const lx = dx * ca - dy * sa, ly = dx * sa + dy * ca;
    if (Math.abs(lx) <= s.l / 2 + pad && Math.abs(ly) <= CAR_W / 2 + pad) { const d = Math.abs(ly) + Math.abs(lx) * 0.1; if (d < bd) { bd = d; best = r; } }
  }
  if (!best) for (const r of M.routes) for (const [tx, ty] of r._track || []) {   // auch zwischen den Waggons auf dem Gleis
    const d = Math.hypot(tx - x, ty - y);
    if (d <= CAR_W / 2 + pad && d < bd + 0.5) { bd = d - 0.5; best = r; }
  }
  return best;
}
export function cityAt(M, x, y, r = 0.42) {
  let best = null, bd = r;
  for (const c of Object.values(M.cities)) { const d = Math.hypot(c.x - x, c.y - y); if (d < bd) { bd = d; best = c; } }
  return best;
}

// ---------------------------------------------------------------------
// Hintergrund: Meer, Land, Flüsse, Gebirge, Wälder, Kompass – einmal je Auflösung vorgezeichnet
// ---------------------------------------------------------------------
const bgCache = new Map();
const INK = "62,42,20";
/** Linie glätten (Chaikin), Endpunkte bleiben */
function chaikin(pts, it = 2, close = false) {
  let p = pts;
  for (let k = 0; k < it; k++) {
    const q = [], n = p.length;
    if (n < 3) return p;
    if (!close) q.push(p[0]);
    for (let i = 0; i < (close ? n : n - 1); i++) {
      const a = p[i], b = p[(i + 1) % n];
      q.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    if (!close) q.push(p[n - 1]);
    p = q;
  }
  return p;
}
/** Weicher Schatten einer Form (Trick: Form weit weg zeichnen, nur der Schatten landet im Bild) */
function softShadow(g, path, color, blur, rule) {
  const BIG = 1e5, f = g.getTransform().a;   // Schatten arbeiten in Bildpunkten, nicht in Karteneinheiten
  g.save(); g.translate(-BIG, 0);
  g.shadowColor = color; g.shadowBlur = blur * f; g.shadowOffsetX = BIG * f;
  g.fillStyle = "#000"; rule ? g.fill(path, rule) : g.fill(path);
  g.restore();
}
/** in kleiner Auflösung zeichnen (für weiche, großflächige Dinge) und hochskaliert zurückgeben */
function lowres(W, H, f, draw) {
  const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(W * f)); c.height = Math.max(1, Math.round(H * f));
  const cg = c.getContext("2d"); cg.scale(f, f); draw(cg);
  return c;
}
/** Küstenlinien im Kupferstich-Stil: dünne Linien in wachsendem Abstand zur Küste */
function waterLines(g, W, H, coast, clip, rings, color, lw, f = 1) {
  const t = document.createElement("canvas"); t.width = Math.round(W * f); t.height = Math.round(H * f);
  const tg = t.getContext("2d"); tg.lineJoin = "round"; tg.strokeStyle = color; tg.scale(f, f);
  for (let i = rings.length - 1; i >= 0; i--) {   // von außen nach innen, damit innere Ringe nicht gelöscht werden
    const [d, a] = rings[i];
    tg.globalCompositeOperation = "source-over"; tg.globalAlpha = a; tg.lineWidth = 2 * d + lw; tg.stroke(coast);
    tg.globalCompositeOperation = "destination-out"; tg.globalAlpha = 1; tg.lineWidth = Math.max(0.1, 2 * d - lw); tg.stroke(coast);
  }
  g.save(); g.clip(clip, "evenodd"); g.drawImage(t, 0, 0, W, H); g.restore();
}
/** Berg mit Licht von links oben, Schraffur und Schneekappe */
function peak(g, x, y, h, snow, R, u) {
  const w = h * (1.0 + R() * 0.35), lx = x - w / 2, rx = x + w / 2, tx = x + (R() - 0.5) * w * 0.16, ty = y - h, mx = tx + w * 0.05;
  const lw = Math.max(0.7, u * 0.022);
  g.fillStyle = "rgba(95,70,35,.16)"; g.beginPath(); g.ellipse(x + w * 0.15, y + h * 0.02, w * 0.62, h * 0.13, 0, 0, TAU); g.fill();
  g.fillStyle = "#e7d5a8"; g.beginPath(); g.moveTo(lx, y); g.quadraticCurveTo(lx + w * 0.3, y - h * 0.62, tx, ty); g.lineTo(mx, y); g.closePath(); g.fill();
  g.fillStyle = "#b39462"; g.beginPath(); g.moveTo(tx, ty); g.quadraticCurveTo(rx - w * 0.22, y - h * 0.5, rx, y); g.lineTo(mx, y); g.closePath(); g.fill();
  g.strokeStyle = "rgba(" + INK + ",.38)"; g.lineWidth = lw * 0.8; g.beginPath();
  for (let k = 1; k <= 4; k++) { const f = k / 5; g.moveTo(tx + (rx - tx) * f * 0.55 + w * 0.02, ty + h * f * 0.55); g.lineTo(tx + (rx - tx) * (0.25 + f * 0.7), y - h * 0.04); }
  g.stroke();
  if (snow) {
    g.fillStyle = "#fbf8ef"; g.beginPath(); g.moveTo(tx, ty);
    g.lineTo(tx - w * 0.13, ty + h * 0.27); g.lineTo(tx - w * 0.05, ty + h * 0.21); g.lineTo(tx + w * 0.01, ty + h * 0.31); g.lineTo(tx + w * 0.08, ty + h * 0.22); g.lineTo(tx + w * 0.15, ty + h * 0.27);
    g.closePath(); g.fill();
  }
  g.strokeStyle = "rgba(" + INK + ",.8)"; g.lineWidth = lw; g.lineJoin = "round";
  g.beginPath(); g.moveTo(lx, y); g.quadraticCurveTo(lx + w * 0.3, y - h * 0.62, tx, ty); g.quadraticCurveTo(rx - w * 0.22, y - h * 0.5, rx, y); g.stroke();
}
/** Hügel: flache Kuppe */
function mound(g, x, y, h, R, u) {
  const w = h * (2.0 + R() * 0.6), lw = Math.max(0.6, u * 0.018);
  g.fillStyle = "rgba(95,70,35,.12)"; g.beginPath(); g.ellipse(x + w * 0.1, y + h * 0.04, w * 0.55, h * 0.2, 0, 0, TAU); g.fill();
  const gr = g.createLinearGradient(x - w / 2, 0, x + w / 2, 0); gr.addColorStop(0, "#e3d2a3"); gr.addColorStop(0.45, "#d6c08c"); gr.addColorStop(1, "#b89c68");
  g.fillStyle = gr; g.beginPath(); g.moveTo(x - w / 2, y); g.bezierCurveTo(x - w * 0.3, y - h * 1.05, x + w * 0.25, y - h * 1.05, x + w / 2, y); g.closePath(); g.fill();
  g.strokeStyle = "rgba(" + INK + ",.3)"; g.lineWidth = lw * 0.8; g.beginPath();
  for (let k = 0; k < 3; k++) { const fx = x + w * (0.08 + k * 0.12); g.moveTo(fx, y - h * (0.62 - k * 0.16)); g.lineTo(fx + w * 0.06, y - h * 0.08); }
  g.stroke();
  g.strokeStyle = "rgba(" + INK + ",.62)"; g.lineWidth = lw; g.beginPath(); g.moveTo(x - w / 2, y); g.bezierCurveTo(x - w * 0.3, y - h * 1.05, x + w * 0.25, y - h * 1.05, x + w / 2, y); g.stroke();
}
/** Baum: Laub- oder Nadelbaum */
function tree(g, x, y, s, conifer, R) {
  g.fillStyle = "rgba(70,60,25,.2)"; g.beginPath(); g.ellipse(x + s * 0.3, y + s * 0.05, s * 0.62, s * 0.2, 0, 0, TAU); g.fill();
  g.lineWidth = Math.max(0.5, s * 0.08); g.strokeStyle = "rgba(" + INK + ",.55)";
  if (conifer) {
    const t = y - s * 1.45;
    g.fillStyle = "#7b955c"; g.beginPath(); g.moveTo(x, t); g.lineTo(x - s * 0.46, y - s * 0.12); g.lineTo(x, y - s * 0.12); g.closePath(); g.fill();
    g.fillStyle = "#5d7745"; g.beginPath(); g.moveTo(x, t); g.lineTo(x + s * 0.46, y - s * 0.12); g.lineTo(x, y - s * 0.12); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(x, t); g.lineTo(x - s * 0.46, y - s * 0.12); g.lineTo(x + s * 0.46, y - s * 0.12); g.closePath(); g.stroke();
  } else {
    g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - s * 0.45); g.stroke();
    const cy = y - s * 0.78, r = s * 0.48;
    g.fillStyle = R() < 0.5 ? "#7f9a58" : "#8aa463"; g.beginPath(); g.arc(x, cy, r, 0, TAU); g.fill(); g.stroke();
    g.fillStyle = "rgba(255,250,210,.28)"; g.beginPath(); g.arc(x - r * 0.3, cy - r * 0.3, r * 0.45, 0, TAU); g.fill();
    g.fillStyle = "rgba(40,55,20,.22)"; g.beginPath(); g.arc(x + r * 0.32, cy + r * 0.25, r * 0.5, 0, TAU); g.fill();
  }
}
/** Segelschiff */
function ship(g, x, y, s, dir) {
  g.save(); g.translate(x, y); g.scale(dir, 1);
  const lw = Math.max(0.7, s * 0.045);
  g.strokeStyle = "rgba(40,80,100,.45)"; g.lineWidth = lw; g.lineCap = "round";
  for (const k of [0, 1]) { g.beginPath(); g.moveTo(-s * (0.65 + k * 0.25), s * (0.12 + k * 0.1)); g.quadraticCurveTo(-s * (1.1 + k * 0.35), s * (0.18 + k * 0.12), -s * (1.6 + k * 0.4), s * (0.1 + k * 0.14)); g.stroke(); }
  g.fillStyle = "rgba(30,60,80,.22)"; g.beginPath(); g.ellipse(0, s * 0.16, s * 0.75, s * 0.1, 0, 0, TAU); g.fill();
  g.fillStyle = "#6e4b2a"; g.beginPath(); g.moveTo(-s * 0.62, -s * 0.05); g.lineTo(s * 0.72, -s * 0.05); g.quadraticCurveTo(s * 0.55, s * 0.2, s * 0.3, s * 0.22); g.lineTo(-s * 0.45, s * 0.22); g.quadraticCurveTo(-s * 0.6, s * 0.12, -s * 0.62, -s * 0.05); g.closePath(); g.fill();
  g.strokeStyle = "rgba(" + INK + ",.9)"; g.lineWidth = lw; g.stroke();
  g.strokeStyle = "rgba(240,220,170,.6)"; g.beginPath(); g.moveTo(-s * 0.55, s * 0.05); g.lineTo(s * 0.62, s * 0.05); g.stroke();
  g.strokeStyle = "rgba(" + INK + ",.9)";
  for (const [mx, mh] of [[-0.25, 1.05], [0.22, 1.25]]) { g.beginPath(); g.moveTo(s * mx, -s * 0.05); g.lineTo(s * mx, -s * mh); g.stroke(); }
  const sail = (mx, top, bot, wd) => {
    g.fillStyle = "#f7f0dd"; g.beginPath(); g.moveTo(s * (mx - wd), -s * top); g.quadraticCurveTo(s * (mx + 0.08), -s * (top + bot) / 2, s * (mx - wd), -s * bot);
    g.lineTo(s * (mx + wd), -s * bot); g.quadraticCurveTo(s * (mx + wd + 0.1), -s * (top + bot) / 2, s * (mx + wd), -s * top); g.closePath(); g.fill(); g.stroke();
  };
  sail(-0.25, 0.95, 0.2, 0.24); sail(0.22, 1.15, 0.62, 0.22); sail(0.22, 0.56, 0.16, 0.27);
  g.fillStyle = "#f7f0dd"; g.beginPath(); g.moveTo(s * 0.32, -s * 0.12); g.lineTo(s * 0.92, -s * 0.08); g.lineTo(s * 0.32, -s * 0.85); g.closePath(); g.fill(); g.stroke();
  g.fillStyle = "#b8321f"; g.beginPath(); g.moveTo(s * 0.22, -s * 1.25); g.lineTo(s * 0.5, -s * 1.19); g.lineTo(s * 0.22, -s * 1.12); g.closePath(); g.fill();
  g.restore();
}
/** Wellenzeichen */
function wave(g, x, y, s) { g.moveTo(x - s, y); g.quadraticCurveTo(x - s / 2, y - s * 0.45, x, y); g.quadraticCurveTo(x + s / 2, y - s * 0.45, x + s, y); }
function spacedText(g, text, x, y, size, color, spacing = 0.35, font = "700 ", halo = null) {
  g.save(); g.font = font + Math.round(size) + "px Georgia, serif"; g.fillStyle = color; g.textAlign = "left"; g.textBaseline = "middle";
  const chars = [...text], widths = chars.map(c => g.measureText(c).width), total = widths.reduce((a, b) => a + b, 0) + spacing * size * (chars.length - 1);
  const W = g.canvas.width, Hc = g.canvas.height, m = size * 1.7;
  x = Math.max(total / 2 + m, Math.min(W - total / 2 - m, x)); y = Math.max(m, Math.min(Hc - m, y));
  let cx = x - total / 2;
  chars.forEach((c, i) => {
    if (halo) { g.strokeStyle = halo; g.lineWidth = size * 0.18; g.lineJoin = "round"; g.strokeText(c, cx, y); }
    g.fillText(c, cx, y); cx += widths[i] + spacing * size;
  });
  g.restore();
}
/** weiche Flecken aus Zufallswerten (kleines Bild, groß gezogen) */
function noiseLayer(W, H, cell, R, lo, hi) {
  const nw = Math.max(2, Math.ceil(W / cell)), nh = Math.max(2, Math.ceil(H / cell));
  const n = document.createElement("canvas"); n.width = nw; n.height = nh;
  const ng = n.getContext("2d"), img = ng.createImageData(nw, nh);
  for (let i = 0; i < nw * nh; i++) { const v = Math.round(lo + (hi - lo) * R()); img.data[i * 4] = v; img.data[i * 4 + 1] = v; img.data[i * 4 + 2] = v; img.data[i * 4 + 3] = 255; }
  ng.putImageData(img, 0, 0);
  return n;
}
/** grobe Land/Wasser-Maske (8 Punkte je Einheit) für schnelle Abfragen */
const maskCache = new Map();
function landMask(M) {
  if (maskCache.has(M.id)) return maskCache.get(M.id);
  const GEO = M.geo, k = 8, w = Math.ceil(M.W * k), h = Math.ceil(M.H * k);
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const g = c.getContext("2d");
  g.fillStyle = "#000"; g.fillRect(0, 0, w, h);
  g.fillStyle = "#fff";
  if (GEO.allLand) g.fillRect(0, 0, w, h); else for (const pts of GEO.land || []) g.fill(smoothPath(pts, k));
  g.fillStyle = "#000"; for (const pts of GEO.water || []) g.fill(smoothPath(pts, k));
  const d = g.getImageData(0, 0, w, h).data;
  const at = (x, y) => { const i = Math.floor(x * k), j = Math.floor(y * k); return i >= 0 && j >= 0 && i < w && j < h && d[(j * w + i) * 4] > 127; };
  maskCache.set(M.id, at);
  return at;
}
export function mapBackground(M, u) {
  const key = M.id + ":" + u;
  if (bgCache.has(key)) return bgCache.get(key);
  const GEO = M.geo, W = Math.round(M.W * u), H = Math.round(M.H * u);
  const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
  const g = cv.getContext("2d"), R = rng(1901);
  g.imageSmoothingQuality = "high";
  const all = (list, close = true) => { const p = new Path2D(); for (const pts of list) p.addPath(smoothPath(pts, u, close)); return p; };
  const landAll = all(GEO.land || []), waterAll = all(GEO.water || []);
  const full = new Path2D(); full.rect(-u, -u, W + 2 * u, H + 2 * u);
  const seaPath = new Path2D(); seaPath.addPath(full); seaPath.addPath(landAll);   // mit "evenodd": alles außer Land
  const mask = landMask(M), onLand = (x, y) => mask(x / u, y / u), isLand = (x, y) => mask(x / u, y / u);
  const landArea = GEO.allLand ? full : landAll;
  const seaCol = g.createLinearGradient(0, 0, W * 0.3, H); seaCol.addColorStop(0, "#7fb0c0"); seaCol.addColorStop(1, "#5f95ab");
  const lg = g.createLinearGradient(0, 0, W, H); lg.addColorStop(0, "#f1e4c0"); lg.addColorStop(0.5, "#e9dab1"); lg.addColorStop(1, "#dfcd9f");
  const abroad = g.createLinearGradient(0, 0, W, H); abroad.addColorStop(0, "#dcd2b6"); abroad.addColorStop(1, "#cfc3a3");
  // Strecken und Städte (für freie Plätze: Schiffe)
  const busy = [];
  for (const r of M.routes) for (const s of routeSlots(M, r)) busy.push([s.x, s.y]);
  for (const c of Object.values(M.cities)) busy.push([c.x, c.y]);

  if (!GEO.allLand) {
    // ---------- Meer ----------
    g.drawImage(lowres(W, H, 0.2, tg => {   // Meer, an den Küsten heller (flaches Wasser)
      tg.fillStyle = seaCol; tg.fillRect(0, 0, W, H);
      softShadow(tg, landAll, "rgba(196,228,228,.95)", u * 1.6);
      softShadow(tg, landAll, "rgba(205,232,230,.9)", u * 0.45);
    }), 0, 0, W, H);
    g.save();   // ohne Clip: das Land wird danach darübergemalt
    // Stichlinien
    g.strokeStyle = "rgba(30,70,95,.075)"; g.lineWidth = Math.max(0.6, u * 0.012);
    g.beginPath();
    for (let y = u * 0.1; y < H; y += u * 0.15) for (let x = 0; x <= W + u; x += u * 0.5) { const yy = y + Math.sin(x / u * 1.3 + y / u * 0.7) * u * 0.02; x ? g.lineTo(x, yy) : g.moveTo(x, yy); }
    g.stroke();
    // Kompass-Linien (Portolan)
    if (M.compass) {
      const [cx, cy] = [M.compass[0] * u, M.compass[1] * u], L = Math.hypot(W, H);
      for (const [m, col, lw] of [[4, "rgba(40,70,90,.2)", 0.022], [2, "rgba(40,70,90,.13)", 0.014], [1, "rgba(40,70,90,.08)", 0.014]]) {
        g.strokeStyle = col; g.lineWidth = Math.max(0.6, u * lw); g.beginPath();
        for (let i = 0; i < 32; i++) { if (m === 4 ? i % 4 : m === 2 ? (i % 2 || !(i % 4)) : !(i % 2)) continue; const a = i * Math.PI / 16; g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * L, cy + Math.sin(a) * L); }
        g.stroke();
      }
    }
    // Wellenzeichen
    g.strokeStyle = "rgba(25,60,80,.22)"; g.lineWidth = Math.max(0.7, u * 0.022); g.lineCap = "round"; g.beginPath();
    for (let i = 0; i < M.W * M.H * 0.5; i++) {
      const x = R() * W, y = R() * H;
      if (isLand(x, y) || isLand(x, y + u * 0.45) || isLand(x + u * 0.4, y) || isLand(x - u * 0.4, y)) continue;
      wave(g, x, y, u * (0.12 + R() * 0.06));
    }
    g.stroke();
    g.restore();
    waterLines(g, W, H, landAll, seaPath, [[0.08, 0.65], [0.19, 0.5], [0.32, 0.38], [0.48, 0.27], [0.68, 0.17], [0.92, 0.1]].map(([d, a]) => [d * u, a]), "rgb(28,70,92)", Math.max(0.8, u * 0.018), u > 60 ? 0.6 : 1);
    // ---------- Land ----------
    g.fillStyle = lg; g.fill(landAll);
    if (GEO.home) {   // Heimatland hell, Nachbarländer gedeckter
      g.save(); g.clip(landAll);
      g.fillStyle = abroad; g.fillRect(0, 0, W, H); g.fillStyle = lg; g.fill(smoothPath(GEO.home, u));
      g.restore();
    }
  } else {
    g.fillStyle = abroad; g.fillRect(0, 0, W, H);
    if (GEO.home) { g.fillStyle = lg; g.fill(smoothPath(GEO.home, u)); }
  }
  // Papier: weiche Flecken, Landschaftsfarben und Gebirgsschatten – klein gezeichnet, einmal multipliziert
  const pk = 8 / u, paper = lowres(W, H, pk, pg => {
    pg.fillStyle = "#fff"; pg.fillRect(0, 0, W, H);
    pg.globalCompositeOperation = "multiply";
    pg.globalAlpha = 0.16; pg.drawImage(noiseLayer(W, H, u * 2.2, R, 170, 255), 0, 0, W, H);
    pg.globalAlpha = 0.1; pg.drawImage(noiseLayer(W, H, u * 0.55, R, 200, 255), 0, 0, W, H);
    pg.globalAlpha = 1; pg.globalCompositeOperation = "source-over";
    for (let i = 0; i < M.W * M.H * 0.09; i++) { const x = R() * W, y = R() * H, r = u * (0.9 + R() * 2.6); const gr = pg.createRadialGradient(x, y, 0, x, y, r); const c = R() < 0.62 ? "125,152,82" : "205,168,100"; gr.addColorStop(0, "rgba(" + c + ",.14)"); gr.addColorStop(1, "rgba(" + c + ",0)"); pg.fillStyle = gr; pg.fillRect(x - r, y - r, 2 * r, 2 * r); }
    pg.lineCap = "round"; pg.lineJoin = "round";
    for (const line of GEO.mountains || []) { const p = smoothPath(line, u, false); for (const [w, a] of [[1.3, 0.09], [0.8, 0.1], [0.45, 0.1]]) { pg.strokeStyle = "rgba(140,105,60," + a + ")"; pg.lineWidth = u * w; pg.stroke(p); } }
    for (const line of GEO.hills || []) { const p = smoothPath(line, u, false); for (const [w, a] of [[0.8, 0.06], [0.4, 0.07]]) { pg.strokeStyle = "rgba(140,105,60," + a + ")"; pg.lineWidth = u * w; pg.stroke(p); } }
    if (!GEO.allLand) softShadow(pg, seaPath, "rgba(120,88,40,.55)", u * 0.35, "evenodd");   // Küste innen leicht schattiert
    if (GEO.home) {   // Heimatland wirkt etwas erhaben
      const home = smoothPath(GEO.home, u), outside = new Path2D(); outside.addPath(full); outside.addPath(home);
      pg.save(); pg.clip(home); softShadow(pg, outside, "rgba(110,80,35,.5)", u * 0.45, "evenodd"); pg.restore();
    }
  });
  g.save(); g.clip(landArea);
  g.globalCompositeOperation = "multiply"; g.drawImage(paper, 0, 0, W, H); g.globalCompositeOperation = "source-over";
  g.strokeStyle = "rgba(120,95,55,.07)"; g.lineWidth = Math.max(0.5, u * 0.01); g.beginPath();
  for (let i = 0; i < M.W * M.H * 1.5; i++) { const x = R() * W, y = R() * H, a = R() * TAU, l = u * (0.08 + R() * 0.2); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); }
  g.stroke();
  g.restore();
  if (!GEO.allLand) {
    // Küste: innen leicht schattiert und farbig abgesetzt (handkoloriert)
    g.save(); g.clip(landAll);
    g.lineJoin = "round"; g.strokeStyle = "rgba(128,158,96,.22)"; g.lineWidth = u * 0.42; g.stroke(landAll);
    g.strokeStyle = "rgba(128,158,96,.18)"; g.lineWidth = u * 0.2; g.stroke(landAll);
    g.restore();
  }
  // Wüsten und Steppen
  for (const d of GEO.deserts || []) {
    const p = smoothPath(d, u);
    g.save(); g.clip(p); g.clip(landArea);
    const gr = g.createLinearGradient(0, 0, W, H); gr.addColorStop(0, "rgba(226,190,120,.5)"); gr.addColorStop(1, "rgba(214,170,100,.5)");
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    g.fillStyle = "rgba(150,110,50,.28)";
    for (let i = 0; i < 1400; i++) { const x = R() * W, y = R() * H; if (!g.isPointInPath(p, x, y)) continue; g.fillRect(x, y, Math.max(1, u * 0.035), Math.max(1, u * 0.035)); }
    g.strokeStyle = "rgba(150,110,50,.25)"; g.lineWidth = Math.max(0.6, u * 0.015);
    for (let i = 0; i < 220; i++) { const x = R() * W, y = R() * H; if (!g.isPointInPath(p, x, y)) continue; g.beginPath(); g.arc(x, y + u * 0.12, u * 0.14, Math.PI * 1.15, Math.PI * 1.85); g.stroke(); }
    g.restore();
  }
  // Seen und Binnenmeere
  if (GEO.water && GEO.water.length) {
    g.save(); g.clip(waterAll); g.fillStyle = seaCol; g.fillRect(0, 0, W, H); g.restore();
    const lake = new Path2D(); lake.addPath(waterAll);
    const inv = new Path2D(); inv.addPath(full); inv.addPath(waterAll);
    // Ringe im Wasser (Clip auf die Seen): Pfad = Seen, Ringe innen
    const t = document.createElement("canvas"); t.width = W; t.height = H;
    const tg = t.getContext("2d"); tg.lineJoin = "round"; tg.strokeStyle = "rgb(28,70,92)";
    const rings = [[0.06, 0.55], [0.15, 0.38], [0.27, 0.24], [0.42, 0.13]];
    for (let i = rings.length - 1; i >= 0; i--) {
      const d = rings[i][0] * u * (GEO.allLand ? 0.55 : 1), lw = Math.max(0.7, u * 0.016);
      tg.globalCompositeOperation = "source-over"; tg.globalAlpha = rings[i][1]; tg.lineWidth = 2 * d + lw; tg.stroke(lake);
      tg.globalCompositeOperation = "destination-out"; tg.globalAlpha = 1; tg.lineWidth = Math.max(0.1, 2 * d - lw); tg.stroke(lake);
    }
    g.save(); g.clip(waterAll); g.drawImage(t, 0, 0); g.restore();
  }
  // Küstenlinie (Tusche)
  g.save(); g.lineJoin = "round";
  g.strokeStyle = "rgba(" + INK + ",.78)"; g.lineWidth = Math.max(1, u * 0.032);
  if (!GEO.allLand) g.stroke(landAll); g.stroke(waterAll);
  g.restore();
  // Flüsse: zur Mündung hin breiter
  g.save(); g.lineCap = "round"; g.lineJoin = "round";
  for (const raw of GEO.rivers || []) {
    if (raw.length < 2) continue;
    let pts = chaikin(raw.map(([x, y]) => [x * u, y * u]), 2);
    const a = pts[0], b = pts[pts.length - 1];
    const nearSea = p => !onLand(p[0], p[1]) || !onLand(p[0] + u * 0.3, p[1]) || !onLand(p[0] - u * 0.3, p[1]) || !onLand(p[0], p[1] + u * 0.3) || !onLand(p[0], p[1] - u * 0.3);
    const edge = p => Math.min(p[0], p[1], W - p[0], H - p[1]);
    const mouthFirst = nearSea(a) && !nearSea(b) ? true : nearSea(b) && !nearSea(a) ? false : edge(a) < edge(b);
    if (mouthFirst) pts = pts.reverse();
    const n = pts.length, w0 = Math.max(0.6, u * 0.02), w1 = Math.max(1.2, u * 0.075);
    for (const [col, extra] of [["rgba(215,232,228,.75)", u * 0.05], ["rgba(70,128,155,.85)", 0]]) {
      g.strokeStyle = col;
      for (let i = 1; i < n; i++) { const t = Math.pow(i / (n - 1), 0.7); g.lineWidth = w0 + (w1 - w0) * t + extra; g.beginPath(); g.moveTo(pts[i - 1][0], pts[i - 1][1]); g.lineTo(pts[i][0], pts[i][1]); g.stroke(); }
    }
  }
  g.restore();
  // Landesgrenzen: Farbband und Strichpunktlinie
  g.save(); g.lineCap = "round"; g.lineJoin = "round";
  for (const pts of GEO.borders || []) {
    const p = smoothPath(pts, u, false);
    g.strokeStyle = "rgba(190,110,90,.14)"; g.lineWidth = u * 0.3; g.stroke(p);
    g.setLineDash([u * 0.22, u * 0.09, u * 0.04, u * 0.09]); g.strokeStyle = "rgba(110,60,45,.6)"; g.lineWidth = Math.max(1, u * 0.04); g.stroke(p); g.setLineDash([]);
  }
  g.restore();
  if (GEO.home) {
    const home = smoothPath(GEO.home, u);
    g.save(); g.lineJoin = "round";
    g.save(); g.clip(home); g.strokeStyle = "rgba(200,70,55,.2)"; g.lineWidth = u * 0.55; g.stroke(home); g.strokeStyle = "rgba(200,70,55,.16)"; g.lineWidth = u * 0.25; g.stroke(home); g.restore();
    g.setLineDash([u * 0.26, u * 0.1, u * 0.05, u * 0.1]); g.strokeStyle = "rgba(160,40,32,.8)"; g.lineWidth = Math.max(1.5, u * 0.065); g.stroke(home);
    g.restore();
  }
  // Gebirge, Hügel und Wälder – alle Zeichen nach unten sortiert, damit sie sich richtig überdecken
  const marks = [];
  const along = (line, gap, fn) => {
    const acc = [0]; for (let i = 1; i < line.length; i++) acc.push(acc[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
    const L = acc[acc.length - 1];
    for (let s = R() * gap * 0.5; s < L; s += gap * (0.8 + R() * 0.4)) {
      let i = 1; while (i < acc.length - 1 && acc[i] < s) i++;
      const t = (s - acc[i - 1]) / ((acc[i] - acc[i - 1]) || 1), p = line[i - 1], q = line[i];
      const dx = q[0] - p[0], dy = q[1] - p[1], d = Math.hypot(dx, dy) || 1;
      fn(p[0] + dx * t, p[1] + dy * t, -dy / d, dx / d);
    }
  };
  for (const line of GEO.mountains || []) along(line, 0.4, (x, y, nx, ny) => {
    for (const side of [-1, 1]) { if (R() < 0.5) continue; const o = side * (0.14 + R() * 0.18); marks.push({ k: "peak", x: (x + nx * o) * u, y: (y + ny * o) * u, h: u * (0.3 + R() * 0.18), snow: R() < 0.6 }); }
    marks.push({ k: "peak", x: (x + (R() - 0.5) * 0.12) * u, y: (y + (R() - 0.5) * 0.12) * u, h: u * (0.4 + R() * 0.2), snow: true });
  });
  for (const line of GEO.hills || []) along(line, 0.42, (x, y, nx, ny) => {
    const o = (R() - 0.5) * 0.4; marks.push({ k: "mound", x: (x + nx * o) * u, y: (y + ny * o) * u, h: u * (0.14 + R() * 0.08) });
    if (R() < 0.45) marks.push({ k: "peak", x: (x - nx * o) * u, y: (y - ny * o) * u, h: u * (0.26 + R() * 0.12), snow: false });
  });
  for (const [fx, fy, fr] of GEO.forests || []) {
    const n = Math.round(Math.min(140, 14 + fr * fr * 7)), pts = [];
    for (let i = 0; i < n * 3 && pts.length < n; i++) {
      const a = R() * TAU, d = Math.sqrt(R()) * fr, x = (fx + Math.cos(a) * d) * u, y = (fy + Math.sin(a) * d * 0.72) * u;
      if (!onLand(x, y) || pts.some(p => Math.hypot(p[0] - x, p[1] - y) < u * 0.16)) continue;
      pts.push([x, y]);
    }
    const north = fy / M.H;
    for (const [x, y] of pts) marks.push({ k: "tree", x, y, s: u * (0.13 + R() * 0.05), conifer: R() < 0.25 + (1 - north) * 0.5 });
  }
  marks.sort((a, b) => a.y - b.y);
  for (const m of marks) {
    if (!onLand(m.x, m.y)) continue;
    if (m.k === "peak") peak(g, m.x, m.y, m.h, m.snow, R, u);
    else if (m.k === "mound") mound(g, m.x, m.y, m.h, R, u);
    else tree(g, m.x, m.y, m.s, m.conifer, R);
  }
  // Länder-, Landschafts- und Meeresnamen
  for (const [name, x, y] of GEO.labels || []) spacedText(g, name, x * u, y * u, u * 0.52, "rgba(105,72,38,.4)", 0.5, "700 ", "rgba(245,236,210,.35)");
  for (const [name, x, y] of GEO.regions || []) spacedText(g, name, x * u, y * u, u * 0.42, "rgba(115,80,42,.55)", 0.08, "italic 700 ", "rgba(245,236,210,.5)");
  for (const [name, x, y] of GEO.seas || []) spacedText(g, name, x * u, y * u, u * 0.44, "rgba(28,64,88,.62)", 0.18, "italic 700 ", "rgba(190,220,225,.4)");
  // Segelschiffe an freien Stellen auf dem Meer
  if (!GEO.allLand) {
    const avoid = [];
    if (M.cartouche) avoid.push([M.cartouche[0], M.cartouche[1], 4.6]);
    if (M.compass) avoid.push([M.compass[0], M.compass[1], 2.6]);
    for (const [, x, y] of GEO.seas || []) avoid.push([x, y, 2.2]);
    const ships = [], Rs = rng(77);
    const clear = (x, y) => {
      if (x < 2 || y < 2 || x > M.W - 2 || y > M.H - 2) return false;
      for (let k = 0; k < 12; k++) { const a = k * TAU / 12; if (mask(x + Math.cos(a) * 1.4, y + Math.sin(a) * 1.1)) return false; }
      if (mask(x, y)) return false;
      if (busy.some(([bx, by]) => Math.hypot(bx - x, by - y) < 1.5)) return false;
      if (avoid.some(([ax, ay, ar]) => Math.hypot(ax - x, ay - y) < ar)) return false;
      return !ships.some(([sx, sy]) => Math.hypot(sx - x, sy - y) < 7);
    };
    for (let i = 0; i < 900 && ships.length < 3; i++) { const x = Rs() * M.W, y = Rs() * M.H; if (clear(x, y)) ships.push([x, y]); }
    for (const [x, y] of ships) ship(g, x * u, y * u, u * 0.55, Rs() < 0.5 ? -1 : 1);
  }
  // Alterung: Rand dunkler, Faltkanten, ein paar Flecken
  g.save();
  const vg = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.hypot(W, H) * 0.56);
  vg.addColorStop(0, "rgba(110,75,30,0)"); vg.addColorStop(1, "rgba(110,75,30,.32)");
  g.globalCompositeOperation = "multiply"; g.fillStyle = vg; g.fillRect(0, 0, W, H);
  g.globalCompositeOperation = "source-over";
  for (const [x0, y0, x1, y1] of [[W / 2, 0, W / 2, H], [0, H / 2, W, H / 2]]) {
    const vert = x0 === x1, gr = vert ? g.createLinearGradient(W / 2 - u * 0.5, 0, W / 2 + u * 0.5, 0) : g.createLinearGradient(0, H / 2 - u * 0.5, 0, H / 2 + u * 0.5);
    gr.addColorStop(0, "rgba(90,60,25,0)"); gr.addColorStop(0.45, "rgba(90,60,25,.06)"); gr.addColorStop(0.5, "rgba(255,250,235,.16)"); gr.addColorStop(0.55, "rgba(90,60,25,.05)"); gr.addColorStop(1, "rgba(90,60,25,0)");
    g.fillStyle = gr; vert ? g.fillRect(W / 2 - u * 0.5, 0, u, H) : g.fillRect(0, H / 2 - u * 0.5, W, u);
  }
  g.restore();
  // Kompassrose, Kartusche, Rahmen
  const inside = (v, half, max) => Math.max(half + 0.5, Math.min(max - half - 0.5, v));   // nicht in den Rahmen ragen
  if (M.compass) { const r = M.compass[2]; compass(g, inside(M.compass[0], r * 1.25, M.W) * u, inside(M.compass[1], r * 1.3, M.H) * u, r * u, u); }
  if (M.cartouche) cartouche(g, inside(M.cartouche[0], 3.85, M.W) * u, inside(M.cartouche[1], 1.25, M.H) * u, u, M.title, M.sub);
  neatline(g, W, H, u);
  const out = { cv, u };
  bgCache.set(key, out);
  return out;
}
/** Kartenrand mit Grad-Leiste (abwechselnd dunkle und helle Felder) */
function neatline(g, W, H, u) {
  const o = u * 0.12, b = u * 0.26, i0 = o + b;
  g.save();
  const band = new Path2D(); band.rect(o, o, W - 2 * o, H - 2 * o); band.rect(i0, i0, W - 2 * i0, H - 2 * i0);
  g.fillStyle = "#efe2bf"; g.fill(band, "evenodd");
  g.fillStyle = "rgba(" + INK + ",.82)";
  const step = u;
  for (let x = i0, k = 0; x < W - i0; x += step, k++) if (k % 2 === 0) { const w = Math.min(step, W - i0 - x); g.fillRect(x, o + b * 0.3, w, b * 0.4); g.fillRect(x, H - o - b * 0.7, w, b * 0.4); }
  for (let y = i0, k = 0; y < H - i0; y += step, k++) if (k % 2 === 0) { const hh = Math.min(step, H - i0 - y); g.fillRect(o + b * 0.3, y, b * 0.4, hh); g.fillRect(W - o - b * 0.7, y, b * 0.4, hh); }
  g.strokeStyle = "rgba(" + INK + ",.55)"; g.lineWidth = Math.max(0.6, u * 0.012);
  g.strokeRect(o + b * 0.3, o + b * 0.3, W - 2 * o - b * 0.6, H - 2 * o - b * 0.6); g.strokeRect(o + b * 0.7, o + b * 0.7, W - 2 * o - b * 1.4, H - 2 * o - b * 1.4);
  g.strokeStyle = "rgba(" + INK + ",.9)"; g.lineWidth = Math.max(1, u * 0.045); g.strokeRect(o, o, W - 2 * o, H - 2 * o);
  g.lineWidth = Math.max(0.8, u * 0.022); g.strokeRect(i0, i0, W - 2 * i0, H - 2 * i0);
  for (const [cx, cy] of [[o, o], [W - o - b, o], [o, H - o - b], [W - o - b, H - o - b]]) {
    g.fillStyle = "#efe2bf"; g.fillRect(cx, cy, b, b);
    g.fillStyle = "rgba(" + INK + ",.85)"; g.beginPath(); g.moveTo(cx + b / 2, cy + b * 0.12); g.lineTo(cx + b * 0.88, cy + b / 2); g.lineTo(cx + b / 2, cy + b * 0.88); g.lineTo(cx + b * 0.12, cy + b / 2); g.closePath(); g.fill();
    g.strokeStyle = "rgba(" + INK + ",.9)"; g.lineWidth = Math.max(0.8, u * 0.02); g.strokeRect(cx, cy, b, b);
  }
  g.restore();
}
function compass(g, x, y, r, u) {
  g.save(); g.translate(x, y);
  const ink = "rgba(" + INK + ",.85)", lw = Math.max(0.7, r * 0.018);
  // Ring mit Gradstrichen
  g.fillStyle = "rgba(245,236,210,.55)"; g.beginPath(); g.arc(0, 0, r * 0.96, 0, TAU); g.arc(0, 0, r * 0.8, 0, TAU, true); g.fill();
  g.strokeStyle = ink; g.lineWidth = lw * 1.4; g.beginPath(); g.arc(0, 0, r * 0.96, 0, TAU); g.stroke();
  g.lineWidth = lw; g.beginPath(); g.arc(0, 0, r * 0.8, 0, TAU); g.stroke(); g.beginPath(); g.arc(0, 0, r * 0.86, 0, TAU); g.stroke();
  for (let i = 0; i < 72; i++) { const a = i * TAU / 72, l = i % 9 === 0 ? 0.1 : i % 3 === 0 ? 0.06 : 0.035; g.beginPath(); g.moveTo(Math.cos(a) * r * 0.96, Math.sin(a) * r * 0.96); g.lineTo(Math.cos(a) * r * (0.96 - l), Math.sin(a) * r * (0.96 - l)); g.stroke(); }
  // Sternspitzen: 8 kleine, 4 mittlere, 4 große
  const point = (a, l, w, c1, c2) => {
    g.save(); g.rotate(a);
    g.fillStyle = c1; g.beginPath(); g.moveTo(0, 0); g.lineTo(l, 0); g.lineTo(l * 0.18, w); g.closePath(); g.fill();
    g.fillStyle = c2; g.beginPath(); g.moveTo(0, 0); g.lineTo(l, 0); g.lineTo(l * 0.18, -w); g.closePath(); g.fill();
    g.strokeStyle = ink; g.lineWidth = lw; g.beginPath(); g.moveTo(l * 0.18, w); g.lineTo(l, 0); g.lineTo(l * 0.18, -w); g.stroke();
    g.restore();
  };
  for (let i = 0; i < 8; i++) point(Math.PI / 8 + i * Math.PI / 4, r * 0.6, r * 0.06, "#c9ad78", "#efe1bb");
  for (let i = 0; i < 4; i++) point(Math.PI / 4 + i * Math.PI / 2, r * 0.74, r * 0.1, "#9c7a45", "#ead9ae");
  for (let i = 0; i < 4; i++) point(-Math.PI / 2 + i * Math.PI / 2, r * 0.95, r * 0.15, i === 0 ? "#8e2d20" : "#5d4423", i === 0 ? "#d9634c" : "#e8d5a6");
  g.fillStyle = "#efe2bf"; g.beginPath(); g.arc(0, 0, r * 0.09, 0, TAU); g.fill(); g.strokeStyle = ink; g.lineWidth = lw; g.stroke();
  g.fillStyle = "#8e2d20"; g.beginPath(); g.arc(0, 0, r * 0.035, 0, TAU); g.fill();
  // Himmelsrichtungen
  g.fillStyle = "#4a3016"; g.textAlign = "center"; g.textBaseline = "middle";
  g.font = "700 " + Math.round(r * 0.27) + "px Georgia, serif"; g.fillText("N", 0, -r * 1.14);
  g.font = "700 " + Math.round(r * 0.17) + "px Georgia, serif"; g.fillText("O", r * 1.1, 0); g.fillText("S", 0, r * 1.1); g.fillText("W", -r * 1.1, 0);
  g.restore();
}
/** kleine Dampflok als Zierde */
function locoGlyph(g, x, y, s, col) {
  g.save(); g.translate(x, y); g.fillStyle = col;
  g.fillRect(-s * 0.9, -s * 0.1, s * 1.35, s * 0.42);
  g.fillRect(-s * 0.9, -s * 0.55, s * 0.5, s * 0.5);
  g.fillRect(-s * 0.98, -s * 0.62, s * 0.66, s * 0.1);
  g.fillRect(s * 0.12, -s * 0.42, s * 0.18, s * 0.34);
  g.fillRect(s * 0.06, -s * 0.48, s * 0.3, s * 0.08);
  g.beginPath(); g.moveTo(s * 0.45, s * 0.32); g.lineTo(s * 0.72, s * 0.32); g.lineTo(s * 0.45, -s * 0.02); g.closePath(); g.fill();
  for (const dx of [-0.65, -0.2, 0.22]) { g.beginPath(); g.arc(dx * s, s * 0.4, s * 0.15, 0, TAU); g.fill(); }
  g.globalAlpha = 0.5; for (const [dx, dy, rr] of [[0.25, -0.62, 0.1], [0.42, -0.78, 0.13], [0.65, -0.88, 0.16]]) { g.beginPath(); g.arc(dx * s, dy * s, rr * s, 0, TAU); g.fill(); }
  g.restore();
}
function cartouche(g, x, y, u, title, sub) {
  g.save(); g.translate(x, y);
  const w = u * 7.4, h = u * 2.2, rw = u * 0.36, bx = w / 2 - rw * 0.55;
  // Schatten
  g.fillStyle = "rgba(50,30,10,.28)"; g.beginPath(); g.roundRect(-bx + u * 0.1, -h / 2 + u * 0.16, bx * 2, h, u * 0.05); g.fill();
  // Blatt
  const pg = g.createLinearGradient(0, -h / 2, 0, h / 2); pg.addColorStop(0, "#f6ecd0"); pg.addColorStop(1, "#ead9b0");
  g.fillStyle = pg; g.fillRect(-bx, -h / 2, bx * 2, h);
  // Rollen links und rechts
  for (const sx of [-1, 1]) {
    const cx = sx * bx, rg = g.createLinearGradient(cx - rw / 2, 0, cx + rw / 2, 0);
    rg.addColorStop(0, "#c6a970"); rg.addColorStop(0.45, "#f3e6c4"); rg.addColorStop(1, "#a88a55");
    g.fillStyle = rg; g.beginPath(); g.roundRect(cx - rw / 2, -h / 2 - u * 0.12, rw, h + u * 0.24, rw / 2); g.fill();
    g.strokeStyle = "rgba(" + INK + ",.8)"; g.lineWidth = Math.max(0.8, u * 0.025); g.stroke();
    g.beginPath(); g.ellipse(cx, -h / 2 - u * 0.02, rw * 0.36, rw * 0.2, 0, 0, TAU); g.ellipse(cx, h / 2 + u * 0.02, rw * 0.36, rw * 0.2, 0, 0, TAU); g.stroke();
  }
  // Rahmenlinien
  g.strokeStyle = "rgba(" + INK + ",.85)"; g.lineWidth = Math.max(1, u * 0.05); g.strokeRect(-bx + rw * 0.75, -h / 2 + u * 0.16, (bx - rw * 0.75) * 2, h - u * 0.32);
  g.lineWidth = Math.max(0.6, u * 0.018); g.strokeRect(-bx + rw * 0.75 + u * 0.1, -h / 2 + u * 0.26, (bx - rw * 0.75 - u * 0.1) * 2, h - u * 0.52);
  // Titel
  g.fillStyle = "#4a2d12"; g.textAlign = "center"; g.textBaseline = "middle";
  let fs = u * 0.74; g.font = "italic 700 " + Math.round(fs) + "px Georgia, serif";
  const maxW = (bx - rw) * 2 - u * 1.6;
  let tw = g.measureText(title).width; if (tw > maxW) { fs *= maxW / tw; g.font = "italic 700 " + Math.round(fs) + "px Georgia, serif"; tw = maxW; }
  g.fillText(title, u * 0.35, -u * 0.25);
  locoGlyph(g, u * 0.35 - tw / 2 - u * 0.62, -u * 0.25, u * 0.34, "#4a2d12");
  // Zierlinie mit Raute
  g.strokeStyle = "rgba(" + INK + ",.7)"; g.lineWidth = Math.max(0.6, u * 0.018);
  g.beginPath(); g.moveTo(-u * 1.7, u * 0.24); g.lineTo(-u * 0.14, u * 0.24); g.moveTo(u * 0.14, u * 0.24); g.lineTo(u * 1.7, u * 0.24); g.stroke();
  g.fillStyle = "#8e2d20"; g.beginPath(); g.moveTo(0, u * 0.14); g.lineTo(u * 0.1, u * 0.24); g.lineTo(0, u * 0.34); g.lineTo(-u * 0.1, u * 0.24); g.closePath(); g.fill();
  g.fillStyle = "#5a3d1e"; g.font = Math.round(u * 0.3) + "px Georgia, serif"; g.fillText(sub, 0, u * 0.6);
  g.restore();
}

// ---------------------------------------------------------------------
// Kamera
// ---------------------------------------------------------------------
export const toScreen = (cam, w, h, x, y) => [(x - cam.x) * cam.z + w / 2, (y - cam.y) * cam.z + h / 2];
export const toWorld = (cam, w, h, px, py) => [(px - w / 2) / cam.z + cam.x, (py - h / 2) / cam.z + cam.y];
export function fitCam(M, w, h, pad = 0.3) {
  const z = Math.min(w / (M.W - pad), h / (M.H - pad));
  return { x: M.W / 2, y: M.H / 2, z };
}
export function clampCam(M, cam, w, h) {
  const minZ = Math.min(w / M.W, h / M.H) * 0.9;
  cam.z = Math.max(minZ, Math.min(140, cam.z));
  const hw = w / 2 / cam.z, hh = h / 2 / cam.z;
  cam.x = M.W <= hw * 2 ? M.W / 2 : Math.max(hw, Math.min(M.W - hw, cam.x));
  cam.y = M.H <= hh * 2 ? M.H / 2 : Math.max(hh, Math.min(M.H - hh, cam.y));
}

// ---------------------------------------------------------------------
// Figuren auf der Karte
// ---------------------------------------------------------------------
function rrect(g, x, y, w, h, r) { g.beginPath(); g.roundRect(x, y, w, h, r); }
/** leerer Waggonplatz: flach aufgemalt, mit hellem Rand */
function slotArt(g, s, z, r, hover) {
  const l = s.l * z, w = CAR_W * z, col = COLOR_HEX[r.color], rad = w * 0.16;
  g.fillStyle = "rgba(60,45,25,.22)"; rrect(g, -l / 2 + z * 0.015, -w / 2 + z * 0.025, l, w, rad); g.fill();
  g.fillStyle = r.color === "white" ? "#f4f1e8" : shade(col, 1.06); rrect(g, -l / 2, -w / 2, l, w, rad); g.fill();
  g.lineWidth = Math.max(1, z * 0.026); g.strokeStyle = "rgba(255,250,235,.6)";
  rrect(g, -l / 2 + z * 0.035, -w / 2 + z * 0.035, l - z * 0.07, w - z * 0.07, rad * 0.6); g.stroke();
  rrect(g, -l / 2, -w / 2, l, w, rad);
  if (r.tunnel) { g.lineWidth = Math.max(1.4, z * 0.05); g.strokeStyle = "#1d1712"; g.setLineDash([z * 0.1, z * 0.065]); g.stroke(); g.setLineDash([]); }
  else { g.lineWidth = Math.max(0.8, z * 0.022); g.strokeStyle = "rgba(45,32,18,.7)"; g.stroke(); }
  if (hover) { g.strokeStyle = "rgba(255,255,255,.95)"; g.lineWidth = Math.max(2, z * 0.06); rrect(g, -l / 2 - z * 0.03, -w / 2 - z * 0.03, l + z * 0.06, w + z * 0.06, w * 0.25); g.stroke(); }
}
function locoIcon(g, z) {
  const k = CAR_W * z * 0.36;
  g.fillStyle = "rgba(255,255,255,.92)"; g.beginPath(); g.arc(0, 0, k, 0, TAU); g.fill();
  g.fillStyle = "#2b2b30";
  g.fillRect(-k * 0.6, -k * 0.15, k * 1.0, k * 0.5); g.fillRect(-k * 0.6, -k * 0.55, k * 0.35, k * 0.45); g.fillRect(k * 0.15, -k * 0.4, k * 0.2, k * 0.3);
  g.beginPath(); g.arc(-k * 0.35, k * 0.45, k * 0.15, 0, TAU); g.arc(k * 0.2, k * 0.45, k * 0.15, 0, TAU); g.fill();
}
/** Waggon eines Spielers (von oben: Dach mit Grat, kräftiger Rand, Schatten) */
function carArt(g, z, l, color, alpha = 1) {
  const L = l * z * 1.02, W = CAR_W * z * 1.14, rad = W * 0.28;
  g.save(); g.globalAlpha = alpha;
  g.fillStyle = "rgba(0,0,0,.42)"; rrect(g, -L / 2 + z * 0.04, -W / 2 + z * 0.07, L, W, rad); g.fill();
  g.fillStyle = shade(color, 0.45); rrect(g, -L / 2, -W / 2, L, W, rad); g.fill();
  const i = W * 0.13, gr = g.createLinearGradient(0, -W / 2, 0, W / 2);
  gr.addColorStop(0, shade(color, 1.45)); gr.addColorStop(0.42, shade(color, 1.08)); gr.addColorStop(0.58, color); gr.addColorStop(1, shade(color, 0.68));
  g.fillStyle = gr; rrect(g, -L / 2 + i, -W / 2 + i * 0.8, L - 2 * i, W - 1.8 * i, rad * 0.7); g.fill();
  if (z > 14) {
    g.strokeStyle = "rgba(255,255,255,.4)"; g.lineWidth = Math.max(1, W * 0.07);
    g.beginPath(); g.moveTo(-L / 2 + i * 2, -W * 0.06); g.lineTo(L / 2 - i * 2, -W * 0.06); g.stroke();
    g.fillStyle = "rgba(0,0,0,.28)";
    const n = Math.max(1, Math.round(L / (W * 1.3)));
    for (let k = 1; k < n; k++) { const x = -L / 2 + k * L / n; g.fillRect(x - W * 0.03, -W / 2 + i, W * 0.06, W - 2 * i); }
  }
  g.strokeStyle = "rgba(15,10,5,.85)"; g.lineWidth = Math.max(1, z * 0.024); rrect(g, -L / 2, -W / 2, L, W, rad); g.stroke();
  g.restore();
}
/** Bahnhof */
export function stationArt(g, x, y, k, color, alpha = 1) {
  g.save(); g.globalAlpha = alpha;
  g.fillStyle = "rgba(0,0,0,.35)"; g.beginPath(); g.ellipse(x + k * 0.15, y + k * 0.62, k * 0.75, k * 0.2, 0, 0, TAU); g.fill();
  const gr = g.createLinearGradient(x - k, y - k, x + k, y + k); gr.addColorStop(0, shade(color, 1.3)); gr.addColorStop(1, shade(color, 0.7));
  g.beginPath(); g.moveTo(x - k * 0.6, y + k * 0.55); g.lineTo(x - k * 0.6, y - k * 0.1); g.lineTo(x, y - k * 0.7); g.lineTo(x + k * 0.6, y - k * 0.1); g.lineTo(x + k * 0.6, y + k * 0.55); g.closePath();
  g.strokeStyle = "rgba(255,250,235,.95)"; g.lineWidth = Math.max(2, k * 0.28); g.lineJoin = "round"; g.stroke();
  g.fillStyle = gr; g.fill(); g.strokeStyle = shade(color, 0.35); g.lineWidth = Math.max(1, k * 0.1); g.stroke();
  g.fillStyle = "rgba(255,255,255,.45)"; g.fillRect(x - k * 0.18, y + k * 0.05, k * 0.36, k * 0.5);
  g.restore();
}
/** Fahrgast-Figur (Mittelpunkt x/y, Höhe ≈ 2k) */
export function meepleArt(g, x, y, k, color) {
  const dark = shade(color, color === "#f4f1e8" ? 0.45 : 0.4);
  g.save();
  g.fillStyle = "rgba(0,0,0,.3)"; g.beginPath(); g.ellipse(x + k * 0.12, y + k * 0.95, k * 0.7, k * 0.18, 0, 0, TAU); g.fill();
  const body = new Path2D();
  body.arc(x, y - k * 0.52, k * 0.36, 0, TAU);
  body.moveTo(x - k * 0.72, y + k * 0.9);
  body.quadraticCurveTo(x - k * 0.75, y - k * 0.05, x, y - k * 0.12);
  body.quadraticCurveTo(x + k * 0.75, y - k * 0.05, x + k * 0.72, y + k * 0.9);
  body.closePath();
  g.lineJoin = "round"; g.strokeStyle = "rgba(255,250,235,.9)"; g.lineWidth = Math.max(1.6, k * 0.32); g.stroke(body);
  const gr = g.createLinearGradient(x - k, y - k, x + k, y + k); gr.addColorStop(0, shade(color, 1.25)); gr.addColorStop(1, shade(color, 0.8));
  g.fillStyle = gr; g.fill(body); g.strokeStyle = dark; g.lineWidth = Math.max(0.8, k * 0.1); g.stroke(body);
  g.restore();
}
/** Fahrgäste neben einer Stadt (gegenüber dem Namen) */
function paxArt(g, M, cam, w, h, cid, list) {
  const c = M.cities[cid], z = cam.z, [dx, dy] = M.labelPos[cid] || [0, 1], n = list.length;
  const k = Math.max(4, z * 0.2), step = k * 1.5, span = (n - 1) * step;
  let [sx, sy] = toScreen(cam, w, h, c.x, c.y);
  const off = CITY_R * z + k * 1.3;
  if (dx > 0) sx -= off + span / 2; else if (dx < 0) sx += off + span / 2; else if (dy > 0) sy -= off + k * 0.2; else sy += off + k * 0.3;
  list.forEach((col, i) => meepleArt(g, sx - span / 2 + i * step, sy, k, PAX_HEX[col] || col));
}
function cityArt(g, sx, sy, z, c, hl, M) {
  const r = CITY_R * z;
  if (c.exit) {
    const C = M.countries[c.exit] || { color: "#666", short: "?" };
    g.fillStyle = "rgba(40,25,10,.35)"; g.beginPath(); g.roundRect(sx - r * 1.05 + r * 0.15, sy - r * 0.85 + r * 0.2, r * 2.1, r * 1.7, r * 0.35); g.fill();
    g.fillStyle = C.color; g.beginPath(); g.roundRect(sx - r * 1.05, sy - r * 0.85, r * 2.1, r * 1.7, r * 0.35); g.fill();
    g.strokeStyle = "#f6ecd2"; g.lineWidth = Math.max(1.2, r * 0.16); g.stroke();
    g.fillStyle = "#fff"; g.font = "800 " + Math.round(r * 1.15) + "px system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(C.short, sx, sy + r * 0.05);
    return;
  }
  g.fillStyle = "rgba(40,25,10,.35)"; g.beginPath(); g.arc(sx + r * 0.15, sy + r * 0.2, r * 1.05, 0, TAU); g.fill();
  g.fillStyle = hl ? "#fff3b0" : "#f6ecd2"; g.beginPath(); g.arc(sx, sy, r, 0, TAU); g.fill();
  g.strokeStyle = "#3a2a18"; g.lineWidth = Math.max(1.2, r * 0.18); g.stroke();
  const gr = g.createRadialGradient(sx - r * 0.2, sy - r * 0.2, r * 0.05, sx, sy, r * 0.55); gr.addColorStop(0, "#e85a48"); gr.addColorStop(1, "#a3251a");
  g.fillStyle = gr; g.beginPath(); g.arc(sx, sy, r * 0.52, 0, TAU); g.fill();
}
function cityLabel(g, sx, sy, z, c, M) {
  const fs = Math.max(9, Math.min(22, z * 0.34)) * (c.exit ? 0.85 : 1), [dx, dy] = M.labelPos[c.id] || [0, 1];
  g.font = "700 " + Math.round(fs) + "px Georgia, 'Times New Roman', serif";
  const tw = g.measureText(c.name).width;
  const x = sx + dx * (CITY_R * z + tw / 2 + fs * 0.2) * (dx ? 1 : 0), y = sy + dy * (CITY_R * z + fs * 0.75);
  g.fillStyle = "rgba(246,236,210,.86)"; g.beginPath(); g.roundRect(x - tw / 2 - fs * 0.3, y - fs * 0.62, tw + fs * 0.6, fs * 1.22, fs * 0.3); g.fill();
  g.strokeStyle = "rgba(90,65,35,.45)"; g.lineWidth = 1; g.stroke();
  g.fillStyle = "#3a2716"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(c.name, x, y + 0.5);
}

/**
 * Ganze Karte zeichnen.
 * opts: { G, cam, t, hoverRoute, hoverCity, hiRoutes:Set, hiCities:Set, hiTicket:{a,b}, preview:{route,color}, anim }
 */
let layer = null, layerKey = "";
const slotRect = (g, s, z, pad) => rrect(g, -s.l * z / 2 - pad, -CAR_W * z / 2 - pad, s.l * z + 2 * pad, CAR_W * z + 2 * pad, z * 0.08);
const stPos = (M, cam, w, h, cid) => { const c = M.cities[cid], [dx, dy] = M.labelPos[cid] || [0, 1]; return toScreen(cam, w, h, c.x + (dx ? -dx * 0.44 : 0.34), c.y + (dy > 0 ? -0.36 : dy < 0 ? 0.36 : -0.32)); };
function eachSlot(g, M, cam, w, h, r, fn) {
  const z = cam.z;
  routeSlots(M, r).forEach((s, k) => {
    const [sx, sy] = toScreen(cam, w, h, s.x, s.y);
    if (sx < -z * 2 || sy < -z * 2 || sx > w + z * 2 || sy > h + z * 2) return;
    g.save(); g.translate(sx, sy); g.rotate(s.a); fn(s, k); g.restore();
  });
}
/** Ruhende Teile der Karte (Hintergrund, Strecken, Züge, Städte, Namen, Bahnhöfe) */
function drawStatic(g, w, h, G, M, cam, dpr, skipR, skipS, thumb) {
  const z = cam.z;
  g.fillStyle = "#3b2b1d"; g.fillRect(0, 0, w, h);
  const need = z * dpr, want = need > 60 ? 96 : need > 30 ? 56 : 32;
  const bg = mapBackground(M, want);
  const [ox, oy] = toScreen(cam, w, h, 0, 0);
  g.save(); g.imageSmoothingQuality = "high";
  g.shadowColor = "rgba(0,0,0,.5)"; g.shadowBlur = 18;
  g.drawImage(bg.cv, ox, oy, M.W * z, M.H * z);
  g.restore();
  if (thumb) {   // Vorschaubild: Strecken als Linien, Städte als Punkte
    g.lineCap = "round";
    for (const r of M.routes) {
      const sl = routeSlots(M, r), a = toScreen(cam, w, h, sl[0].x, sl[0].y), b = toScreen(cam, w, h, sl[sl.length - 1].x, sl[sl.length - 1].y);
      g.strokeStyle = r.color === "white" ? "#f6f3ea" : COLOR_HEX[r.color]; g.lineWidth = Math.max(1.2, z * 0.22);
      g.beginPath(); g.moveTo(a[0], a[1]); for (const q of sl) { const [x, y] = toScreen(cam, w, h, q.x, q.y); g.lineTo(x, y); } g.lineTo(b[0], b[1]); g.stroke();
    }
    for (const c of Object.values(M.cities)) { const [x, y] = toScreen(cam, w, h, c.x, c.y); g.fillStyle = c.exit ? (M.countries[c.exit] || {}).color || "#555" : "#a3251a"; g.beginPath(); g.arc(x, y, Math.max(1.6, z * 0.22), 0, TAU); g.fill(); g.strokeStyle = "#f6ecd2"; g.lineWidth = 1; g.stroke(); }
    return;
  }
  // Gleisbett: Schwellen und Schienen
  g.save(); g.lineCap = "butt";
  const tie = CAR_W * 0.48 * z, rail = 0.075 * z;
  for (const r of M.routes) {
    const tr = (routeSlots(M, r), r._track);
    if (z < 16) {   // weit weg: nur eine feine Linie
      g.strokeStyle = "rgba(70,50,28,.5)"; g.lineWidth = 1; g.beginPath();
      tr.forEach(([x, y], i) => { const [sx, sy] = toScreen(cam, w, h, x, y); i ? g.lineTo(sx, sy) : g.moveTo(sx, sy); }); g.stroke();
      continue;
    }
    g.strokeStyle = "rgba(92,66,36,.55)"; g.lineWidth = Math.max(1, z * 0.045); g.beginPath();
    for (const [x, y, a] of tr) { const [sx, sy] = toScreen(cam, w, h, x, y), nx = -Math.sin(a) * tie, ny = Math.cos(a) * tie; g.moveTo(sx - nx, sy - ny); g.lineTo(sx + nx, sy + ny); }
    g.stroke();
    g.strokeStyle = "rgba(60,44,26,.75)"; g.lineWidth = Math.max(0.8, z * 0.018);
    for (const side of [-1, 1]) {
      g.beginPath();
      tr.forEach(([x, y, a], i) => { const [sx, sy] = toScreen(cam, w, h, x, y), ox = -Math.sin(a) * rail * side, oy = Math.cos(a) * rail * side; i ? g.lineTo(sx + ox, sy + oy) : g.moveTo(sx + ox, sy + oy); });
      g.stroke();
    }
  }
  g.restore();
  for (const r of M.routes) {
    const own = skipR.has(r.id) ? null : G.owner[r.id];
    eachSlot(g, M, cam, w, h, r, (s, k) => {
      if (own == null) { slotArt(g, s, z, r, false); if (r.ferry && k < r.ferry && G.rules.ferries) locoIcon(g, z); }
      else carArt(g, z, s.l, G.players[own].color, 1);
    });
  }
  for (const c of Object.values(M.cities)) {
    const [sx, sy] = toScreen(cam, w, h, c.x, c.y);
    if (sx < -60 || sy < -40 || sx > w + 60 || sy > h + 40) continue;
    cityArt(g, sx, sy, z, c, false, M);
  }
  for (const c of Object.values(M.cities)) {
    const [sx, sy] = toScreen(cam, w, h, c.x, c.y);
    if (sx < -100 || sy < -40 || sx > w + 100 || sy > h + 40) continue;
    cityLabel(g, sx, sy, z, c, M);
  }
  for (const [cid, list] of Object.entries(G.pax || {})) if (list.length) paxArt(g, M, cam, w, h, cid, list);
  for (const [cid, p] of Object.entries(G.stationAt || {})) {
    if (skipS.has(cid)) continue;
    const [sx, sy] = stPos(M, cam, w, h, cid);
    stationArt(g, sx, sy, Math.max(7, z * 0.36), G.players[p].color, 1);
  }
}

/**
 * Ganze Karte zeichnen. Ruhende Teile kommen aus einem Zwischenbild, darüber Hervorhebungen und Animationen.
 * opts: { G, cam, t, hoverRoute, hoverCity, hiRoutes:Set, hiCities:Set, hiTickets:[{a,b,alts?,color}], preview:{route,color}, previewStation:{city,color}, anim }
 */
export function drawMap(g, w, h, opts) {
  const { G, cam } = opts, M = getMap(G.map), z = cam.z, t = opts.t || 0, A = opts.anim;
  const dpr = (g.getTransform && g.getTransform().a) || 1;
  const pulse = 0.5 + 0.5 * Math.sin(t / 220);
  // gerade erscheinende Züge/Bahnhöfe nicht ins Zwischenbild
  const animR = new Set(), animS = new Set();
  if (A && A.routes) for (const id in A.routes) { const r = M.routeById[id]; if (r && G.owner[id] != null && A.now - A.routes[id] < r.len * 110 + 320) animR.add(id); }
  if (A && A.stations) for (const c in A.stations) if (G.stationAt[c] != null && A.now - A.stations[c] < 320) animS.add(c);
  const key = [M.id, !!opts.thumb, w, h, dpr, cam.x.toFixed(4), cam.y.toFixed(4), z.toFixed(4), G.rules.ferries, Object.entries(G.owner).join(), Object.entries(G.stationAt || {}).join(), Object.entries(G.pax || {}).map(([k, l]) => k + l.join("")).join(), [...animR].join(), [...animS].join()].join("|");
  if (!layer || layerKey !== key) {
    if (!layer) layer = document.createElement("canvas");
    const W = Math.round(w * dpr), H = Math.round(h * dpr);
    if (layer.width !== W || layer.height !== H) { layer.width = W; layer.height = H; }
    const lg = layer.getContext("2d"); lg.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawStatic(lg, w, h, G, M, cam, dpr, animR, animS, opts.thumb);
    layerKey = key;
  }
  g.drawImage(layer, 0, 0, w, h);
  // erscheinende Züge: Waggon für Waggon
  for (const id of animR) {
    const r = M.routeById[id], born = A.routes[id], color = G.players[G.owner[id]].color;
    eachSlot(g, M, cam, w, h, r, (s, k) => {
      const p = Math.min(1, Math.max(0, (A.now - born - k * 110) / 260));
      if (p <= 0) return;
      g.translate(0, -(1 - p) * z * 0.5);
      carArt(g, z, s.l, color, p);
    });
  }
  // Vorschau und Hervorhebungen
  if (opts.preview) { const r = M.routeById[opts.preview.route]; if (r && G.owner[r.id] == null) eachSlot(g, M, cam, w, h, r, s => carArt(g, z, s.l, opts.preview.color, 0.55 + 0.3 * pulse)); }
  if (opts.hoverRoute && !(opts.hiRoutes && opts.hiRoutes.has(opts.hoverRoute))) {
    const r = M.routeById[opts.hoverRoute];
    if (r) eachSlot(g, M, cam, w, h, r, s => { g.strokeStyle = "rgba(255,255,255,.95)"; g.lineWidth = Math.max(2, z * 0.06); slotRect(g, s, z, z * 0.04); g.stroke(); });
  }
  for (const id of opts.hiRoutes || []) {
    const r = M.routeById[id];
    if (r) eachSlot(g, M, cam, w, h, r, s => { g.strokeStyle = "rgba(255,240,120," + (0.55 + 0.4 * pulse) + ")"; g.lineWidth = Math.max(2, z * 0.07); slotRect(g, s, z, z * 0.05); g.stroke(); });
  }
  const hiC = new Set(opts.hiCities || []);
  if (opts.hoverCity) hiC.add(opts.hoverCity);
  for (const id of hiC) {
    const c = M.cities[id]; if (!c) continue;
    const [sx, sy] = toScreen(cam, w, h, c.x, c.y);
    g.strokeStyle = "rgba(255,230,90," + (0.6 + 0.35 * pulse) + ")"; g.lineWidth = Math.max(2.5, z * 0.08);
    g.beginPath(); g.arc(sx, sy, CITY_R * z * (1.35 + 0.15 * pulse), 0, TAU); g.stroke();
  }
  // Ziel-Linien (Vorschau von Zielkarten; Länder-Ziele zum nächsten Grenzpunkt jedes Landes)
  const line = (a, b, color) => {
    const [ax, ay] = toScreen(cam, w, h, a.x, a.y), [bx, by] = toScreen(cam, w, h, b.x, b.y);
    g.save(); g.lineCap = "round";
    g.strokeStyle = "rgba(30,20,10,.45)"; g.lineWidth = Math.max(4, z * 0.13); g.setLineDash([z * 0.28, z * 0.2]); g.lineDashOffset = -t / 30;
    g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke();
    g.strokeStyle = color; g.lineWidth = Math.max(2, z * 0.07); g.stroke();
    g.restore();
  };
  const ring = (c, color) => { const [x, y] = toScreen(cam, w, h, c.x, c.y); g.strokeStyle = color; g.lineWidth = Math.max(2, z * 0.07); g.beginPath(); g.arc(x, y, CITY_R * z * (1.5 + 0.25 * pulse), 0, TAU); g.stroke(); };
  for (const tk of opts.hiTickets || []) {
    const color = tk.color || "rgba(255,236,120,.95)";
    if (!tk.alts) { const a = M.cities[tk.a], b = M.cities[tk.b]; line(a, b, color); ring(a, color); ring(b, color); continue; }
    const from = nodesOf(M, tk.a).map(id => M.cities[id]);
    const fc = { x: from.reduce((s, c) => s + c.x, 0) / from.length, y: from.reduce((s, c) => s + c.y, 0) / from.length };
    for (const c of from) ring(c, color);
    for (const alt of tk.alts) {
      const ex = nodesOf(M, alt.c).map(id => M.cities[id]);
      const near = ex.slice().sort((p, q) => Math.hypot(p.x - fc.x, p.y - fc.y) - Math.hypot(q.x - fc.x, q.y - fc.y))[0];
      line(fc, near, color);
      for (const c of ex) ring(c, color);
    }
  }
  // Bahnhöfe, die gerade entstehen, und Vorschau
  for (const cid of animS) { const [sx, sy] = stPos(M, cam, w, h, cid); stationArt(g, sx, sy, Math.max(7, z * 0.36), G.players[G.stationAt[cid]].color, Math.min(1, Math.max(0, (A.now - A.stations[cid]) / 300))); }
  if (opts.previewStation) { const [sx, sy] = stPos(M, cam, w, h, opts.previewStation.city); stationArt(g, sx, sy, Math.max(7, z * 0.36), opts.previewStation.color, 0.55 + 0.35 * pulse); }
  // Punkte, die aufsteigen
  if (A && A.floats) for (const f of A.floats) {
    const p = (A.now - f.t0) / 1500;
    if (p < 0 || p > 1) continue;
    const [sx, sy] = toScreen(cam, w, h, f.x, f.y);
    g.save(); g.globalAlpha = p < 0.8 ? 1 : (1 - p) * 5;
    g.font = "800 " + Math.round(Math.max(16, z * 0.6)) + "px system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
    g.lineWidth = 4; g.strokeStyle = "rgba(0,0,0,.6)"; g.strokeText(f.text, sx, sy - p * z * 1.2);
    g.fillStyle = f.color; g.fillText(f.text, sx, sy - p * z * 1.2);
    g.restore();
  }
}

// ---------------------------------------------------------------------
// Wagenkarten und Zielkarten (als Bilder für die Oberfläche)
// ---------------------------------------------------------------------
const cardCache = new Map();
/** Waggontyp je Farbe – so unterscheiden sich die Karten nicht nur durch die Farbe */
export const WAGON_TYPE = { purple: "post", white: "reefer", blue: "coach", yellow: "box", orange: "stake", black: "coal", red: "caboose", green: "tank" };
export const WAGON_NAME = { post: "Postwagen", reefer: "Kühlwagen", coach: "Personenwagen", box: "Güterwagen", stake: "Holzwagen", coal: "Kohlewagen", caboose: "Packwagen", tank: "Kesselwagen", loco: "Lokomotive" };
/** Waggon in Seitenansicht; Mitte x/y, Breite ≈ 2,2k */
function wagonArt(g, type, x, y, k, fg, ink, hi) {
  g.save(); g.translate(x, y);
  const lw = Math.max(0.7, k * 0.07);
  g.lineWidth = lw; g.strokeStyle = ink; g.lineJoin = "round"; g.lineCap = "round";
  const body = (x0, y0, w, h, r = k * 0.06) => { g.fillStyle = fg; g.beginPath(); g.roundRect(x0, y0, w, h, r); g.fill(); g.stroke(); };
  const line = (...p) => { g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.stroke(); };
  const wheels = (xs, r = k * 0.15) => { for (const wx of xs) { g.fillStyle = ink; g.beginPath(); g.arc(wx * k, k * 0.42, r, 0, TAU); g.fill(); g.fillStyle = hi; g.beginPath(); g.arc(wx * k, k * 0.42, r * 0.35, 0, TAU); g.fill(); } };
  const frame = () => { g.fillStyle = ink; g.fillRect(-k * 1.05, k * 0.22, k * 2.1, k * 0.09); g.fillRect(-k * 1.15, k * 0.17, k * 0.1, k * 0.12); g.fillRect(k * 1.05, k * 0.17, k * 0.1, k * 0.12); };
  if (type === "loco") {
    // Dampflok: Kessel, Führerhaus, Schornstein, Dom, Schienenräumer
    g.fillStyle = fg; g.beginPath(); g.roundRect(-k * 0.55, -k * 0.32, k * 1.35, k * 0.5, k * 0.25); g.fill(); g.stroke();
    body(-k * 1.08, -k * 0.62, k * 0.6, k * 0.82, k * 0.05);
    g.fillStyle = hi; g.fillRect(-k * 0.98, -k * 0.5, k * 0.38, k * 0.26); g.strokeRect(-k * 0.98, -k * 0.5, k * 0.38, k * 0.26);
    g.fillStyle = ink; g.fillRect(-k * 1.16, -k * 0.7, k * 0.76, k * 0.1);
    body(k * 0.5, -k * 0.62, k * 0.16, k * 0.32, k * 0.02); g.fillStyle = ink; g.fillRect(k * 0.45, -k * 0.7, k * 0.26, k * 0.08);
    g.fillStyle = fg; g.beginPath(); g.arc(k * 0.08, -k * 0.32, k * 0.13, Math.PI, 0); g.fill(); g.stroke();
    g.fillStyle = ink; g.beginPath(); g.moveTo(k * 0.8, k * 0.18); g.lineTo(k * 1.12, k * 0.5); g.lineTo(k * 0.8, k * 0.5); g.closePath(); g.fill();
    g.fillRect(-k * 1.08, k * 0.18, k * 1.9, k * 0.08);
    for (const [wx, r] of [[-0.78, 0.2], [-0.25, 0.24], [0.28, 0.24]]) { g.fillStyle = ink; g.beginPath(); g.arc(wx * k, k * 0.38, r * k, 0, TAU); g.fill(); g.strokeStyle = hi; g.lineWidth = lw * 0.8; g.beginPath(); g.arc(wx * k, k * 0.38, r * k * 0.6, 0, TAU); g.stroke(); }
    g.strokeStyle = hi; g.lineWidth = lw * 1.2; line(-k * 0.25, k * 0.38, k * 0.28, k * 0.38);
    g.globalAlpha = 0.85; g.fillStyle = hi;
    for (const [dx, dy, r] of [[0.62, -0.92, 0.12], [0.82, -1.08, 0.16], [1.08, -1.18, 0.2]]) { g.beginPath(); g.arc(dx * k, dy * k, r * k, 0, TAU); g.fill(); }
    g.restore(); return;
  }
  frame();
  if (type === "coach") {   // Personenwagen mit Oberlicht-Dach und Fenstern
    body(-k, -k * 0.5, k * 2, k * 0.72, k * 0.08);
    g.fillStyle = fg; g.beginPath(); g.roundRect(-k * 0.7, -k * 0.66, k * 1.4, k * 0.18, k * 0.05); g.fill(); g.stroke();
    g.fillStyle = hi; for (let i = 0; i < 5; i++) { const wx = -k * 0.82 + i * k * 0.36; g.fillRect(wx, -k * 0.36, k * 0.24, k * 0.24); g.strokeRect(wx, -k * 0.36, k * 0.24, k * 0.24); }
    line(-k, -k * 0.02, k, -k * 0.02);
  } else if (type === "box") {   // gedeckter Güterwagen mit Schiebetür
    body(-k, -k * 0.62, k * 2, k * 0.84, k * 0.04);
    g.lineWidth = lw * 0.6; for (let i = 1; i < 8; i++) { const bx = -k + i * k * 0.25; if (Math.abs(bx) < k * 0.3) continue; line(bx, -k * 0.6, bx, k * 0.2); }
    g.lineWidth = lw; g.fillStyle = hi; g.fillRect(-k * 0.28, -k * 0.52, k * 0.56, k * 0.66); g.strokeRect(-k * 0.28, -k * 0.52, k * 0.56, k * 0.66);
    line(-k * 0.28, -k * 0.52, k * 0.28, k * 0.14); line(k * 0.28, -k * 0.52, -k * 0.28, k * 0.14);
    g.fillStyle = ink; g.fillRect(-k * 1.04, -k * 0.7, k * 2.08, k * 0.09);
  } else if (type === "tank") {   // Kesselwagen
    g.fillStyle = fg; g.beginPath(); g.roundRect(-k, -k * 0.5, k * 2, k * 0.66, k * 0.33); g.fill(); g.stroke();
    g.beginPath(); g.roundRect(-k * 0.16, -k * 0.7, k * 0.32, k * 0.22, k * 0.05); g.fill(); g.stroke();
    g.lineWidth = lw * 0.8; for (const bx of [-0.55, 0.55]) line(bx * k, -k * 0.48, bx * k, k * 0.14);
    g.strokeStyle = hi; g.lineWidth = lw * 1.4; line(-k * 0.72, -k * 0.34, k * 0.72, -k * 0.34);
  } else if (type === "coal") {   // offener Kohlewagen
    g.fillStyle = ink; for (const [cx, cy, r] of [[-0.6, -0.5, 0.2], [-0.25, -0.62, 0.24], [0.12, -0.58, 0.22], [0.48, -0.62, 0.24], [0.78, -0.48, 0.18], [-0.85, -0.42, 0.14]]) { g.beginPath(); g.arc(cx * k, cy * k, r * k, 0, TAU); g.fill(); }
    g.fillStyle = fg; g.beginPath(); g.moveTo(-k, -k * 0.48); g.lineTo(k, -k * 0.48); g.lineTo(k * 0.88, k * 0.2); g.lineTo(-k * 0.88, k * 0.2); g.closePath(); g.fill(); g.stroke();
    g.lineWidth = lw * 0.7; for (const bx of [-0.5, 0, 0.5]) line(bx * k, -k * 0.46, bx * k * 0.92, k * 0.18);
  } else if (type === "stake") {   // Rungenwagen mit Baumstämmen
    g.fillStyle = fg; g.fillRect(-k, k * 0.06, k * 2, k * 0.16); g.strokeRect(-k, k * 0.06, k * 2, k * 0.16);
    for (const [cx, cy] of [[-0.62, -0.08], [-0.18, -0.08], [0.26, -0.08], [0.7, -0.08], [-0.4, -0.4], [0.04, -0.4], [0.48, -0.4], [-0.18, -0.72], [0.26, -0.72]]) {
      g.fillStyle = fg; g.beginPath(); g.arc(cx * k, cy * k, k * 0.2, 0, TAU); g.fill(); g.stroke();
      g.lineWidth = lw * 0.5; g.beginPath(); g.arc(cx * k, cy * k, k * 0.09, 0, TAU); g.stroke(); g.lineWidth = lw;
    }
    for (const bx of [-0.95, 0.95]) line(bx * k, k * 0.06, bx * k, -k * 0.75);
  } else if (type === "reefer") {   // Kühlwagen mit Eisluken
    body(-k, -k * 0.6, k * 2, k * 0.82, k * 0.05);
    g.fillStyle = fg; for (const bx of [-0.8, 0.56]) { g.fillRect(bx * k, -k * 0.74, k * 0.24, k * 0.14); g.strokeRect(bx * k, -k * 0.74, k * 0.24, k * 0.14); }
    g.fillStyle = hi; g.fillRect(-k * 0.3, -k * 0.48, k * 0.6, k * 0.6); g.strokeRect(-k * 0.3, -k * 0.48, k * 0.6, k * 0.6);
    g.lineWidth = lw * 0.6; line(0, -k * 0.48, 0, k * 0.12); line(-k * 0.92, -k * 0.2, -k * 0.4, -k * 0.2); line(k * 0.4, -k * 0.2, k * 0.92, -k * 0.2);
    g.fillStyle = ink; g.beginPath(); g.moveTo(-k * 0.72, -k * 0.42); for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; g.moveTo(-k * 0.66, -k * 0.42); g.lineTo(-k * 0.66 + Math.cos(a) * k * 0.13, -k * 0.42 + Math.sin(a) * k * 0.13); } g.stroke();
  } else if (type === "caboose") {   // Packwagen mit Aufbau
    body(-k * 0.85, -k * 0.5, k * 1.7, k * 0.72, k * 0.05);
    body(-k * 0.32, -k * 0.82, k * 0.64, k * 0.34, k * 0.04);
    g.fillStyle = ink; g.fillRect(-k * 0.95, -k * 0.56, k * 1.9, k * 0.08); g.fillRect(-k * 0.4, -k * 0.88, k * 0.8, k * 0.07);
    g.fillStyle = hi; for (const bx of [-0.62, 0.36]) { g.fillRect(bx * k, -k * 0.36, k * 0.26, k * 0.22); g.strokeRect(bx * k, -k * 0.36, k * 0.26, k * 0.22); }
    g.fillRect(-k * 0.18, -k * 0.76, k * 0.36, k * 0.18); g.strokeRect(-k * 0.18, -k * 0.76, k * 0.36, k * 0.18);
    g.lineWidth = lw * 0.7; line(-k * 1.05, -k * 0.3, -k * 1.05, k * 0.18); line(k * 1.05, -k * 0.3, k * 1.05, k * 0.18); line(-k * 1.05, -k * 0.3, -k * 0.85, -k * 0.3); line(k * 0.85, -k * 0.3, k * 1.05, -k * 0.3);
  } else {   // Postwagen mit gewölbtem Dach und Posthorn
    body(-k, -k * 0.5, k * 2, k * 0.72, k * 0.06);
    g.fillStyle = fg; g.beginPath(); g.moveTo(-k, -k * 0.48); g.quadraticCurveTo(0, -k * 0.82, k, -k * 0.48); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = hi; for (const bx of [-0.86, 0.62]) { g.fillRect(bx * k, -k * 0.36, k * 0.24, k * 0.2); g.strokeRect(bx * k, -k * 0.36, k * 0.24, k * 0.2); }
    g.lineWidth = lw * 1.1; g.beginPath(); g.arc(0, -k * 0.16, k * 0.2, Math.PI * 0.15, Math.PI * 1.9); g.stroke();
    g.beginPath(); g.moveTo(k * 0.19, -k * 0.24); g.lineTo(k * 0.36, -k * 0.36); g.lineTo(k * 0.36, -k * 0.1); g.closePath(); g.fillStyle = ink; g.fill();
    g.lineWidth = lw; line(-k * 0.45, -k * 0.5, -k * 0.45, k * 0.2); line(k * 0.45, -k * 0.5, k * 0.45, k * 0.2);
  }
  wheels(type === "caboose" ? [-0.55, 0.55] : [-0.72, -0.42, 0.42, 0.72], k * 0.14);
  g.restore();
}
export function cardImage(color, w, h, dpr = 1) {
  const key = color + ":" + w + "x" + h + ":" + dpr;
  if (cardCache.has(key)) return cardCache.get(key);
  const cv = document.createElement("canvas"); cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
  const g = cv.getContext("2d"); g.scale(dpr, dpr);
  const m = Math.min(w, h), r = m * 0.12, pad = m * 0.07, small = w < 36;
  // Karte: cremefarbener Rand, farbiges Feld
  g.fillStyle = "#f6ecd3"; g.beginPath(); g.roundRect(0, 0, w, h, r); g.fill();
  const x0 = pad, y0 = pad, iw = w - pad * 2, ih = h - pad * 2;
  g.save(); g.beginPath(); g.roundRect(x0, y0, iw, ih, r * 0.7); g.clip();
  if (color === "loco") {
    const gr = g.createLinearGradient(x0, y0, x0 + iw, y0 + ih);
    ["#d63b2f", "#ef8a25", "#f3c92b", "#3fa047", "#2f7fd1", "#8e4bb5"].forEach((c, i, a) => gr.addColorStop(i / (a.length - 1), c));
    g.fillStyle = gr; g.fillRect(x0, y0, iw, ih);
  } else {
    const c = COLOR_HEX[color], gr = g.createRadialGradient(w / 2, h * 0.42, m * 0.1, w / 2, h / 2, Math.max(w, h) * 0.75);
    gr.addColorStop(0, shade(c, color === "white" ? 1.0 : 1.28)); gr.addColorStop(1, shade(c, color === "white" ? 0.86 : 0.78));
    g.fillStyle = gr; g.fillRect(x0, y0, iw, ih);
  }
  // feine Strahlen hinter dem Waggon
  if (!small) {
    g.globalAlpha = color === "white" || color === "yellow" ? 0.12 : 0.1; g.fillStyle = "#fff";
    for (let i = 0; i < 16; i += 2) { const a0 = i * Math.PI / 8, a1 = a0 + Math.PI / 8, R0 = Math.max(w, h); g.beginPath(); g.moveTo(w / 2, h * 0.45); g.lineTo(w / 2 + Math.cos(a0) * R0, h * 0.45 + Math.sin(a0) * R0); g.lineTo(w / 2 + Math.cos(a1) * R0, h * 0.45 + Math.sin(a1) * R0); g.closePath(); g.fill(); }
    g.globalAlpha = 1;
  }
  // Gleis
  const big = w >= 60, k = iw * 0.42, cy = h * (big ? 0.56 : 0.52), gy = cy + k * 0.58;
  const lightBg = color === "white" || color === "yellow";
  const ink = lightBg ? "#2d2118" : "#1e140b", fg = lightBg ? (color === "white" ? "#5b6069" : "#7a5a1e") : "#fbf3df", hi = lightBg ? "#fbf3df" : (color === "loco" ? "#f3c92b" : shade(COLOR_HEX[color], 1.35));
  g.strokeStyle = lightBg ? "rgba(40,30,20,.55)" : "rgba(255,250,235,.55)"; g.lineWidth = Math.max(0.8, k * 0.06);
  g.beginPath(); g.moveTo(x0, gy); g.lineTo(x0 + iw, gy); g.stroke();
  if (!small) { g.lineWidth = Math.max(0.6, k * 0.05); g.beginPath(); for (let tx = x0 + k * 0.1; tx < x0 + iw; tx += k * 0.28) { g.moveTo(tx, gy); g.lineTo(tx - k * 0.08, gy + k * 0.14); } g.stroke(); }
  const type = color === "loco" ? "loco" : WAGON_TYPE[color];
  wagonArt(g, type, w / 2, cy, k, color === "loco" ? "#2a2a30" : fg, ink, color === "loco" ? "#f6ecd3" : hi);
  if (big) {   // Name des Waggons auf großen Karten
    const fs = Math.max(8, w * 0.1);
    g.font = "italic 700 " + Math.round(fs) + "px Georgia, serif"; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillStyle = lightBg ? "rgba(40,30,20,.8)" : "rgba(255,250,235,.92)"; g.fillText(WAGON_NAME[type], w / 2, y0 + ih * 0.15);
  }
  g.restore();
  // Rahmen innen und außen
  g.strokeStyle = "rgba(255,250,235,.7)"; g.lineWidth = Math.max(0.8, m * 0.025); g.beginPath(); g.roundRect(x0 + m * 0.04, y0 + m * 0.04, iw - m * 0.08, ih - m * 0.08, r * 0.5); g.stroke();
  g.strokeStyle = "rgba(60,40,20,.55)"; g.lineWidth = 1; g.beginPath(); g.roundRect(0.5, 0.5, w - 1, h - 1, r); g.stroke();
  g.strokeStyle = "rgba(60,40,20,.35)"; g.beginPath(); g.roundRect(x0, y0, iw, ih, r * 0.7); g.stroke();
  cardCache.set(key, cv);
  return cv;
}
const ticketCache = new Map();
/** Zielkarte mit kleiner Landkarte */
export function ticketImage(M, tk, w, h, dpr = 1) {
  const key = M.id + ":" + tk.id + ":" + w + "x" + h + ":" + dpr;
  if (ticketCache.has(key)) return ticketCache.get(key);
  const cv = document.createElement("canvas"); cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
  const g = cv.getContext("2d"); g.scale(dpr, dpr);
  const r = Math.min(w, h) * 0.08, m = Math.min(w, h);
  const pgr = g.createLinearGradient(0, 0, w, h);
  if (tk.long) { pgr.addColorStop(0, "#f0dca8"); pgr.addColorStop(1, "#dcc185"); } else if (tk.country) { pgr.addColorStop(0, "#ece4d2"); pgr.addColorStop(1, "#d9cfba"); } else { pgr.addColorStop(0, "#f5ebcf"); pgr.addColorStop(1, "#e6d6ad"); }
  g.fillStyle = pgr; g.beginPath(); g.roundRect(0, 0, w, h, r); g.fill();
  // feine Wellenlinien wie auf Wertpapieren
  g.save(); g.beginPath(); g.roundRect(0, 0, w, h, r); g.clip();
  g.strokeStyle = tk.long ? "rgba(140,95,25,.16)" : "rgba(110,80,40,.12)"; g.lineWidth = 0.6; g.beginPath();
  for (let y = 2; y < h; y += 3.2) for (let x = 0; x <= w; x += 2) { const yy = y + Math.sin(x * 0.22 + y * 0.5) * 0.9; x ? g.lineTo(x, yy) : g.moveTo(x, yy); }
  g.stroke(); g.restore();
  const pad = Math.max(4, m * 0.07), mh = h - pad * 2, mw = w - pad * 2, s = Math.min(mw / M.W, mh / M.H);
  const ox = pad + (mw - M.W * s) / 2, oy = pad + (mh - M.H * s) / 2;
  g.save(); g.beginPath(); g.roundRect(ox, oy, M.W * s, M.H * s, 3); g.clip();
  const GEO = M.geo;
  g.fillStyle = GEO.allLand ? "#d9cfb4" : "#9cc4d1"; g.fillRect(ox, oy, M.W * s, M.H * s);
  g.translate(ox, oy);
  g.fillStyle = GEO.home ? "#ddd3b8" : "#efe2bf";
  if (!GEO.allLand) for (const pts of GEO.land) g.fill(polyPath(pts, s));
  if (GEO.home) { g.save(); if (!GEO.allLand) { const lp = new Path2D(); for (const pts of GEO.land) lp.addPath(polyPath(pts, s)); g.clip(lp); } g.fillStyle = "#f3e7c6"; g.fill(polyPath(GEO.home, s)); g.restore(); }
  g.fillStyle = "#9cc4d1"; for (const pts of GEO.water || []) g.fill(polyPath(pts, s));
  const dot = (C, col) => { g.fillStyle = col; g.beginPath(); g.arc(C.x * s, C.y * s, Math.max(2.5, s * 0.45), 0, TAU); g.fill(); g.strokeStyle = "#fff"; g.lineWidth = 1.2; g.stroke(); };
  const dash = (A, B) => { g.strokeStyle = "#b8321f"; g.lineWidth = Math.max(1.5, s * 0.18); g.setLineDash([s * 0.6, s * 0.35]); g.beginPath(); g.moveTo(A.x * s, A.y * s); g.lineTo(B.x * s, B.y * s); g.stroke(); g.setLineDash([]); };
  if (!tk.country) {
    const A = M.cities[tk.a], B = M.cities[tk.b];
    dash(A, B); dot(A, "#b8321f"); dot(B, "#b8321f");
  } else {
    const from = nodesOf(M, tk.a).map(id => M.cities[id]);
    const fc = { x: from.reduce((q, c) => q + c.x, 0) / from.length, y: from.reduce((q, c) => q + c.y, 0) / from.length };
    for (const alt of tk.alts) { const ex = nodesOf(M, alt.c).map(id => M.cities[id]); const near = ex.slice().sort((p, q) => Math.hypot(p.x - fc.x, p.y - fc.y) - Math.hypot(q.x - fc.x, q.y - fc.y))[0]; dash(fc, near); }
    for (const alt of tk.alts) for (const id of nodesOf(M, alt.c)) dot(M.cities[id], (M.countries[alt.c.slice(1)] || {}).color || "#555");
    for (const c of from) dot(c, from.length > 1 ? (M.countries[tk.a.slice(1)] || {}).color || "#b8321f" : "#b8321f");
  }
  g.restore();
  g.strokeStyle = "rgba(60,40,20,.55)"; g.lineWidth = 1; g.beginPath(); g.roundRect(ox, oy, M.W * s, M.H * s, 3); g.stroke();
  // Lochung der Fahrkarte
  g.fillStyle = "rgba(40,28,16,.75)"; g.beginPath(); g.arc(pad + m * 0.07, pad + m * 0.07, Math.max(1.6, m * 0.035), 0, TAU); g.fill();
  g.strokeStyle = tk.long ? "#9a6b1f" : "rgba(90,65,35,.6)"; g.lineWidth = tk.long ? 2 : 1; g.beginPath(); g.roundRect(0.5, 0.5, w - 1, h - 1, r); g.stroke();
  g.strokeStyle = tk.long ? "rgba(154,107,31,.5)" : "rgba(90,65,35,.3)"; g.lineWidth = 0.8; g.setLineDash([2, 2]); g.beginPath(); g.roundRect(2.5, 2.5, w - 5, h - 5, r * 0.6); g.stroke(); g.setLineDash([]);
  // Punkte
  const label = tk.country && tk.min !== tk.pts ? tk.min + "–" + tk.pts : String(tk.pts);
  g.font = "800 " + Math.round(Math.min(w, h) * 0.16 * 1.15) + "px system-ui, sans-serif";
  const pr = Math.min(w, h) * 0.16, bw = Math.max(pr * 2, g.measureText(label).width + pr * 0.8);
  const bc = tk.long ? "#9a6b1f" : tk.country ? "#6b4aa0" : "#3a5e8c";
  g.fillStyle = "rgba(0,0,0,.25)"; g.beginPath(); g.roundRect(w - bw - 3 + 1, h - pr * 2 - 3 + 1.5, bw, pr * 2, pr); g.fill();
  g.fillStyle = bc; g.beginPath(); g.roundRect(w - bw - 3, h - pr * 2 - 3, bw, pr * 2, pr); g.fill();
  g.strokeStyle = "rgba(255,250,235,.75)"; g.lineWidth = Math.max(0.8, pr * 0.1); g.beginPath(); g.roundRect(w - bw - 3 + pr * 0.18, h - pr * 2 - 3 + pr * 0.18, bw - pr * 0.36, pr * 2 - pr * 0.36, pr * 0.82); g.stroke();
  g.fillStyle = "#fff"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(label, w - bw / 2 - 3, h - pr - 2);
  ticketCache.set(key, cv);
  return cv;
}
/** Rückseite einer Wagenkarte */
export function cardBack(w, h, dpr = 1) {
  const key = "back:" + w + "x" + h + ":" + dpr;
  if (cardCache.has(key)) return cardCache.get(key);
  const cv = document.createElement("canvas"); cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
  const g = cv.getContext("2d"); g.scale(dpr, dpr);
  const m = Math.min(w, h), r = m * 0.12, pad = m * 0.07, gold = "#e2c478";
  g.fillStyle = "#f6ecd3"; g.beginPath(); g.roundRect(0, 0, w, h, r); g.fill();
  g.save(); g.beginPath(); g.roundRect(pad, pad, w - pad * 2, h - pad * 2, r * 0.7); g.clip();
  const gr = g.createRadialGradient(w / 2, h / 2, m * 0.1, w / 2, h / 2, Math.max(w, h) * 0.7); gr.addColorStop(0, "#3f6340"); gr.addColorStop(1, "#1d321d");
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  // Rautenmuster
  g.strokeStyle = "rgba(226,196,120,.16)"; g.lineWidth = Math.max(0.5, m * 0.012); g.beginPath();
  const st = m * 0.16; for (let d = -h; d < w + h; d += st) { g.moveTo(d, 0); g.lineTo(d + h, h); g.moveTo(d + h, 0); g.lineTo(d, h); } g.stroke();
  g.restore();
  g.strokeStyle = gold; g.lineWidth = Math.max(0.8, m * 0.025); g.beginPath(); g.roundRect(pad * 1.9, pad * 1.9, w - pad * 3.8, h - pad * 3.8, r * 0.45); g.stroke();
  // Medaillon mit Lok
  const cx = w / 2, cy = h / 2, k = m * 0.3;
  g.fillStyle = "#1d321d"; g.beginPath(); g.arc(cx, cy, k * 1.05, 0, TAU); g.fill();
  g.strokeStyle = gold; g.lineWidth = Math.max(0.8, k * 0.08); g.beginPath(); g.arc(cx, cy, k, 0, TAU); g.stroke();
  g.lineWidth = Math.max(0.5, k * 0.03); g.beginPath(); g.arc(cx, cy, k * 0.84, 0, TAU); g.stroke();
  for (let i = 0; i < 24; i++) { const a = i * TAU / 24; g.beginPath(); g.moveTo(cx + Math.cos(a) * k * 0.86, cy + Math.sin(a) * k * 0.86); g.lineTo(cx + Math.cos(a) * k * 0.97, cy + Math.sin(a) * k * 0.97); g.stroke(); }
  locoGlyph(g, cx - k * 0.06, cy + k * 0.08, k * 0.46, gold);
  g.strokeStyle = "rgba(60,40,20,.55)"; g.lineWidth = 1; g.beginPath(); g.roundRect(0.5, 0.5, w - 1, h - 1, r); g.stroke();
  cardCache.set(key, cv);
  return cv;
}
