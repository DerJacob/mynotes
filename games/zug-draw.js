// =====================================================================
// Zug um Zug – Zeichnen: Landkarten im Stil alter Reisekarten, Strecken, Züge, Städte, Grenzpunkte,
// Bahnhöfe, Wagenkarten und Zielkarten. Alles prozedural, keine Bilddateien. Jede Funktion bekommt die Karte M.
// =====================================================================
import { getMap, nodesOf, COLOR_HEX, PAX_HEX } from "./zug-maps.js?v=2";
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
  const gap = 0.07, cl = Math.min(1.3, (usable - gap * (r.len - 1)) / r.len);
  const total = cl * r.len + gap * (r.len - 1), start = s0 + (usable - total) / 2;
  const at = s => { let i = 1; while (i < acc.length - 1 && acc[i] < s) i++; const t = (s - acc[i - 1]) / ((acc[i] - acc[i - 1]) || 1); return [P[i - 1][0] + (P[i][0] - P[i - 1][0]) * t, P[i - 1][1] + (P[i][1] - P[i - 1][1]) * t]; };
  const slots = [];
  for (let k = 0; k < r.len; k++) {
    const sa = start + k * (cl + gap), sb = sa + cl, a = at(sa), b = at(sb);
    slots.push({ x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, a: Math.atan2(b[1] - a[1], b[0] - a[0]), l: cl });
  }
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
/** Gebirge: kleine schattierte Dreiecke entlang einer Linie */
function ridge(g, line, u, R, onLand, size = 1, gap = 0.42) {
  const acc = [0]; for (let i = 1; i < line.length; i++) acc.push(acc[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  const L = acc[acc.length - 1];
  for (let s = 0; s < L; s += gap * size) {
    let i = 1; while (i < acc.length - 1 && acc[i] < s) i++;
    const t = (s - acc[i - 1]) / ((acc[i] - acc[i - 1]) || 1);
    const x = (line[i - 1][0] + (line[i][0] - line[i - 1][0]) * t + (R() - 0.5) * 0.3 * size) * u, y = (line[i - 1][1] + (line[i][1] - line[i - 1][1]) * t + (R() - 0.5) * 0.3 * size) * u;
    if (!onLand(x, y)) continue;
    const h = u * (0.32 + R() * 0.22) * size, w = h * 0.9;
    g.fillStyle = "rgba(60,40,20,.18)"; g.beginPath(); g.moveTo(x - w * 0.5 + h * 0.15, y + h * 0.05); g.lineTo(x + h * 0.15, y - h + h * 0.1); g.lineTo(x + w * 0.5 + h * 0.2, y + h * 0.05); g.fill();
    g.fillStyle = "#b9a072"; g.beginPath(); g.moveTo(x - w * 0.5, y); g.lineTo(x, y - h); g.lineTo(x + w * 0.5, y); g.closePath(); g.fill();
    g.fillStyle = "#8f7650"; g.beginPath(); g.moveTo(x, y - h); g.lineTo(x + w * 0.5, y); g.lineTo(x + w * 0.08, y); g.closePath(); g.fill();
    if (size > 0.8) { g.fillStyle = "rgba(255,255,255,.75)"; g.beginPath(); g.moveTo(x, y - h); g.lineTo(x - w * 0.14, y - h * 0.72); g.lineTo(x + w * 0.02, y - h * 0.78); g.lineTo(x + w * 0.13, y - h * 0.7); g.closePath(); g.fill(); }
  }
}
function spacedText(g, text, x, y, size, color, spacing = 0.35) {
  g.save(); g.font = "700 " + Math.round(size) + "px Georgia, serif"; g.fillStyle = color; g.textAlign = "left"; g.textBaseline = "middle";
  const chars = [...text], widths = chars.map(c => g.measureText(c).width), total = widths.reduce((a, b) => a + b, 0) + spacing * size * (chars.length - 1);
  const W = g.canvas.width, m = size * 0.8;
  x = Math.max(total / 2 + m, Math.min(W - total / 2 - m, x));
  let cx = x - total / 2;
  chars.forEach((c, i) => { g.fillText(c, cx, y); cx += widths[i] + spacing * size; });
  g.restore();
}
export function mapBackground(M, u) {
  const key = M.id + ":" + u;
  if (bgCache.has(key)) return bgCache.get(key);
  const GEO = M.geo, W = Math.round(M.W * u), H = Math.round(M.H * u);
  const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
  const g = cv.getContext("2d"), R = rng(1901);
  const all = (list, close = true) => { const p = new Path2D(); for (const pts of list) p.addPath(smoothPath(pts, u, close)); return p; };
  const landAll = all(GEO.land || []), waterAll = all(GEO.water || []);
  const full = new Path2D(); full.rect(0, 0, W, H);
  const onLand = GEO.allLand ? (x, y) => !g.isPointInPath(waterAll, x, y) : (x, y) => g.isPointInPath(landAll, x, y) && !g.isPointInPath(waterAll, x, y);
  const sea = g.createLinearGradient(0, 0, W, H); sea.addColorStop(0, "#8dbdcc"); sea.addColorStop(1, "#6aa3b8");
  const lg = g.createLinearGradient(0, 0, W, H); lg.addColorStop(0, "#efe3bf"); lg.addColorStop(0.5, "#e7d8b0"); lg.addColorStop(1, "#dccb9c");
  const landArea = GEO.allLand ? full : landAll;
  if (!GEO.allLand) {
    // Meer mit Wellen und Küstenringen
    g.fillStyle = sea; g.fillRect(0, 0, W, H);
    g.strokeStyle = "rgba(255,255,255,.12)"; g.lineWidth = Math.max(1, u * 0.025); g.lineCap = "round";
    for (let i = 0; i < 520; i++) { const x = R() * W, y = R() * H, l = u * (0.25 + R() * 0.4); g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + l / 2, y - u * 0.08, x + l, y); g.stroke(); }
    g.save(); g.lineJoin = "round";
    for (const [w, a] of [[0.9, 0.08], [0.6, 0.1], [0.36, 0.14], [0.18, 0.2]]) { g.strokeStyle = "rgba(225,240,240," + a + ")"; g.lineWidth = u * w; g.stroke(landAll); }
    g.restore();
    g.fillStyle = lg; g.fill(landAll);
    if (GEO.home) {   // Heimatland hell, Nachbarländer gedeckter
      g.save(); g.clip(landAll);
      const ab = g.createLinearGradient(0, 0, W, H); ab.addColorStop(0, "#ddd4bb"); ab.addColorStop(1, "#cfc4a6");
      g.fillStyle = ab; g.fillRect(0, 0, W, H); g.fillStyle = lg; g.fill(smoothPath(GEO.home, u));
      g.restore();
    }
  } else {
    // nur Land: Ausland etwas gedeckter, das Heimatland (Schweiz) hell
    const ab = g.createLinearGradient(0, 0, W, H); ab.addColorStop(0, "#ddd4bb"); ab.addColorStop(1, "#cfc4a6");
    g.fillStyle = ab; g.fillRect(0, 0, W, H);
    if (GEO.home) { const home = smoothPath(GEO.home, u); g.fillStyle = lg; g.fill(home); }
  }
  // Papierstruktur und Landschaftsflecken
  g.save(); g.clip(landArea);
  for (let i = 0; i < 2600; i++) { g.fillStyle = R() < 0.5 ? "rgba(150,120,70,.06)" : "rgba(255,250,230,.1)"; const s = u * (0.04 + R() * 0.12); g.fillRect(R() * W, R() * H, s, s * 0.6); }
  for (let i = 0; i < 70; i++) { const x = R() * W, y = R() * H, r = u * (0.8 + R() * 2.4); const gr = g.createRadialGradient(x, y, 0, x, y, r); const c = R() < 0.6 ? "120,150,80" : "200,170,110"; gr.addColorStop(0, "rgba(" + c + ",.13)"); gr.addColorStop(1, "rgba(" + c + ",0)"); g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
  g.restore();
  // Wüsten und Steppen
  for (const d of GEO.deserts || []) {
    const p = smoothPath(d, u);
    g.save(); g.clip(p); g.clip(landArea);
    const gr = g.createLinearGradient(0, 0, W, H); gr.addColorStop(0, "rgba(226,190,120,.55)"); gr.addColorStop(1, "rgba(214,170,100,.55)");
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    g.fillStyle = "rgba(150,110,50,.28)";
    for (let i = 0; i < 900; i++) { const x = R() * W, y = R() * H; if (!g.isPointInPath(p, x, y)) continue; g.fillRect(x, y, Math.max(1, u * 0.04), Math.max(1, u * 0.04)); }
    g.restore();
  }
  // Seen und Binnenmeere (im Meeresstil, mit eigenen Küstenringen)
  g.save(); g.clip(waterAll); g.fillStyle = sea; g.fillRect(0, 0, W, H);
  for (const [w, a] of [[0.7, 0.1], [0.36, 0.15], [0.16, 0.22]]) { g.strokeStyle = "rgba(225,240,240," + a + ")"; g.lineWidth = u * w * (GEO.allLand ? 0.4 : 1); g.stroke(waterAll); }
  g.restore();
  // Küstenlinie
  g.save(); g.strokeStyle = "rgba(95,75,45,.55)"; g.lineWidth = Math.max(1, u * 0.035); if (!GEO.allLand) g.stroke(landAll); g.stroke(waterAll); g.restore();
  // Flüsse
  g.save(); g.lineCap = "round"; g.lineJoin = "round";
  for (const pts of GEO.rivers || []) { const p = smoothPath(pts, u, false); g.strokeStyle = "rgba(90,150,180,.7)"; g.lineWidth = Math.max(1, u * 0.055); g.stroke(p); }
  g.restore();
  // Landesgrenzen
  g.save(); g.lineCap = "round"; g.setLineDash([u * 0.22, u * 0.14]);
  for (const pts of GEO.borders || []) { const p = smoothPath(pts, u, false); g.strokeStyle = "rgba(120,70,60,.45)"; g.lineWidth = Math.max(1, u * 0.05); g.stroke(p); }
  g.restore();
  if (GEO.home) {
    const home = smoothPath(GEO.home, u);
    g.save(); g.lineJoin = "round";
    g.strokeStyle = "rgba(200,60,50,.18)"; g.lineWidth = u * 0.45; g.stroke(home);
    g.setLineDash([u * 0.3, u * 0.16]); g.strokeStyle = "rgba(170,40,35,.75)"; g.lineWidth = Math.max(1.5, u * 0.08); g.stroke(home);
    g.restore();
  }
  // Wälder (Punkte)
  for (const [fx, fy, fr] of GEO.forests || []) {
    const n = Math.round(Math.min(90, 20 + fr * fr * 4));
    for (let i = 0; i < n; i++) {
      const a = R() * TAU, d = Math.sqrt(R()) * fr, x = (fx + Math.cos(a) * d) * u, y = (fy + Math.sin(a) * d * 0.7) * u;
      if (!onLand(x, y)) continue;
      const s = u * (0.07 + R() * 0.05);
      g.fillStyle = "rgba(60,90,45,.35)"; g.beginPath(); g.arc(x + s * 0.3, y + s * 0.3, s, 0, TAU); g.fill();
      g.fillStyle = R() < 0.5 ? "rgba(95,125,65,.75)" : "rgba(110,140,75,.75)"; g.beginPath(); g.arc(x, y, s, 0, TAU); g.fill();
    }
  }
  // Gebirge und Hügel
  for (const line of GEO.mountains || []) ridge(g, line, u, R, onLand, 1);
  for (const line of GEO.hills || []) ridge(g, line, u, R, onLand, 0.65, 0.5);
  // Länder- und Meeresnamen
  for (const [name, x, y] of GEO.labels || []) spacedText(g, name, x * u, y * u, u * 0.55, "rgba(110,80,45,.28)", 0.45);
  for (const [name, x, y] of GEO.regions || []) { g.save(); g.font = "italic 700 " + Math.round(u * 0.46) + "px Georgia, serif"; g.fillStyle = "rgba(120,85,45,.42)"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(name, x * u, y * u); g.restore(); }
  for (const [name, x, y] of GEO.seas || []) { g.save(); g.font = "italic " + Math.round(u * 0.42) + "px Georgia, serif"; g.fillStyle = "rgba(40,80,110,.45)"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(name, x * u, y * u); g.restore(); }
  // Kompassrose und Kartusche
  compass(g, M.compass[0] * u, M.compass[1] * u, M.compass[2] * u);
  cartouche(g, M.cartouche[0] * u, M.cartouche[1] * u, u, M.title, M.sub);
  // Rahmen
  g.strokeStyle = "rgba(80,60,30,.6)"; g.lineWidth = u * 0.12; g.strokeRect(u * 0.12, u * 0.12, W - u * 0.24, H - u * 0.24);
  g.strokeStyle = "rgba(80,60,30,.35)"; g.lineWidth = u * 0.04; g.strokeRect(u * 0.32, u * 0.32, W - u * 0.64, H - u * 0.64);
  const out = { cv, u };
  bgCache.set(key, out);
  return out;
}
function compass(g, x, y, r) {
  g.save(); g.translate(x, y);
  g.strokeStyle = "rgba(70,55,35,.55)"; g.lineWidth = r * 0.03; g.beginPath(); g.arc(0, 0, r * 0.82, 0, TAU); g.stroke(); g.beginPath(); g.arc(0, 0, r * 0.72, 0, TAU); g.stroke();
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4 - Math.PI / 2, long = i % 2 === 0, l = long ? r : r * 0.55, w = r * (long ? 0.16 : 0.1);
    g.save(); g.rotate(a);
    g.fillStyle = long ? "#7a5b35" : "#a78a5c"; g.beginPath(); g.moveTo(0, 0); g.lineTo(l, 0); g.lineTo(0, w); g.closePath(); g.fill();
    g.fillStyle = long ? "#ead9b0" : "#d9c497"; g.beginPath(); g.moveTo(0, 0); g.lineTo(l, 0); g.lineTo(0, -w); g.closePath(); g.fill();
    g.restore();
  }
  g.fillStyle = "#5a4024"; g.font = "700 " + Math.round(r * 0.28) + "px Georgia, serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("N", 0, -r * 1.15);
  g.restore();
}
function cartouche(g, x, y, u, title, sub) {
  g.save(); g.translate(x, y);
  const w = u * 7.4, h = u * 2.2;
  g.fillStyle = "rgba(60,40,15,.25)"; g.fillRect(-w / 2 + u * 0.12, -h / 2 + u * 0.15, w, h);
  g.fillStyle = "#f1e5c4"; g.fillRect(-w / 2, -h / 2, w, h);
  g.strokeStyle = "#7a5b35"; g.lineWidth = u * 0.07; g.strokeRect(-w / 2 + u * 0.12, -h / 2 + u * 0.12, w - u * 0.24, h - u * 0.24);
  g.lineWidth = u * 0.025; g.strokeRect(-w / 2 + u * 0.24, -h / 2 + u * 0.24, w - u * 0.48, h - u * 0.48);
  g.fillStyle = "#5a3d1e"; g.textAlign = "center"; g.textBaseline = "middle";
  g.font = "italic 700 " + Math.round(u * 0.72) + "px Georgia, serif"; g.fillText(title, 0, -u * 0.25);
  g.font = Math.round(u * 0.34) + "px Georgia, serif"; g.fillText(sub, 0, u * 0.5);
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
export function cardImage(color, w, h, dpr = 1) {
  const key = color + ":" + w + "x" + h + ":" + dpr;
  if (cardCache.has(key)) return cardCache.get(key);
  const cv = document.createElement("canvas"); cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
  const g = cv.getContext("2d"); g.scale(dpr, dpr);
  const r = Math.min(w, h) * 0.12;
  g.fillStyle = "#f4ead2"; g.beginPath(); g.roundRect(0, 0, w, h, r); g.fill();
  const pad = Math.min(w, h) * 0.08;
  if (color === "loco") {
    const gr = g.createLinearGradient(pad, pad, w - pad, h - pad);
    ["#d63b2f", "#ef8a25", "#f3c92b", "#3fa047", "#2f7fd1", "#8e4bb5"].forEach((c, i, a) => gr.addColorStop(i / (a.length - 1), c));
    g.fillStyle = gr;
  } else {
    const c = COLOR_HEX[color], gr = g.createLinearGradient(0, pad, 0, h - pad); gr.addColorStop(0, shade(c, 1.15)); gr.addColorStop(1, shade(c, 0.8));
    g.fillStyle = gr;
  }
  g.beginPath(); g.roundRect(pad, pad, w - pad * 2, h - pad * 2, r * 0.7); g.fill();
  g.strokeStyle = "rgba(60,40,20,.5)"; g.lineWidth = 1; g.beginPath(); g.roundRect(0.5, 0.5, w - 1, h - 1, r); g.stroke();
  // Wagen oder Lok
  const cx = w / 2, cy = h / 2, k = Math.min(w, h) * 0.3, dark = color === "white" || color === "yellow" ? "rgba(40,30,20,.85)" : "rgba(255,255,255,.9)";
  g.fillStyle = dark;
  if (color === "loco") {
    g.fillStyle = "rgba(20,20,25,.85)";
    g.fillRect(cx - k * 0.9, cy - k * 0.15, k * 1.5, k * 0.6); g.fillRect(cx - k * 0.9, cy - k * 0.65, k * 0.55, k * 0.55);
    g.fillRect(cx + k * 0.25, cy - k * 0.55, k * 0.25, k * 0.42); g.beginPath(); g.moveTo(cx + k * 0.6, cy + k * 0.45); g.lineTo(cx + k * 0.95, cy + k * 0.45); g.lineTo(cx + k * 0.6, cy - k * 0.1); g.fill();
    g.fillStyle = "rgba(255,255,255,.85)"; for (const dx of [-0.6, -0.1, 0.35]) { g.beginPath(); g.arc(cx + dx * k, cy + k * 0.55, k * 0.16, 0, TAU); g.fill(); }
  } else {
    g.beginPath(); g.roundRect(cx - k, cy - k * 0.45, k * 2, k * 0.8, k * 0.12); g.fill();
    g.fillStyle = color === "white" || color === "yellow" ? "rgba(255,255,255,.5)" : "rgba(0,0,0,.25)";
    for (const dx of [-0.65, -0.1, 0.45]) g.fillRect(cx + dx * k, cy - k * 0.3, k * 0.4, k * 0.3);
    g.fillStyle = dark; for (const dx of [-0.6, 0.6]) { g.beginPath(); g.arc(cx + dx * k, cy + k * 0.5, k * 0.17, 0, TAU); g.fill(); }
  }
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
  const r = Math.min(w, h) * 0.08;
  g.fillStyle = tk.long ? "#e9d6a4" : tk.country ? "#e8e0cc" : "#f1e6c8"; g.beginPath(); g.roundRect(0, 0, w, h, r); g.fill();
  const pad = 4, mh = h - pad * 2, mw = w - pad * 2, s = Math.min(mw / M.W, mh / M.H);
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
  g.strokeStyle = tk.long ? "#9a6b1f" : "rgba(90,65,35,.6)"; g.lineWidth = tk.long ? 2 : 1; g.beginPath(); g.roundRect(0.5, 0.5, w - 1, h - 1, r); g.stroke();
  // Punkte
  const label = tk.country && tk.min !== tk.pts ? tk.min + "–" + tk.pts : String(tk.pts);
  g.font = "800 " + Math.round(Math.min(w, h) * 0.16 * 1.15) + "px system-ui, sans-serif";
  const pr = Math.min(w, h) * 0.16, bw = Math.max(pr * 2, g.measureText(label).width + pr * 0.8);
  g.fillStyle = tk.long ? "#9a6b1f" : tk.country ? "#6b4aa0" : "#3a5e8c"; g.beginPath(); g.roundRect(w - bw - 3, h - pr * 2 - 3, bw, pr * 2, pr); g.fill();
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
  const r = Math.min(w, h) * 0.12, pad = Math.min(w, h) * 0.08;
  g.fillStyle = "#f4ead2"; g.beginPath(); g.roundRect(0, 0, w, h, r); g.fill();
  const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, "#3d5a3a"); gr.addColorStop(1, "#22351f");
  g.fillStyle = gr; g.beginPath(); g.roundRect(pad, pad, w - pad * 2, h - pad * 2, r * 0.7); g.fill();
  g.strokeStyle = "rgba(230,200,120,.7)"; g.lineWidth = 1; g.beginPath(); g.roundRect(pad * 1.8, pad * 1.8, w - pad * 3.6, h - pad * 3.6, r * 0.5); g.stroke();
  // Emblem: Rad mit Schiene
  const cx = w / 2, cy = h / 2, k = Math.min(w, h) * 0.26;
  g.strokeStyle = "#e6c878"; g.lineWidth = Math.max(1, k * 0.12);
  g.beginPath(); g.arc(cx, cy, k, 0, TAU); g.stroke();
  for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * k, cy + Math.sin(a) * k); g.stroke(); }
  g.fillStyle = "#e6c878"; g.beginPath(); g.arc(cx, cy, k * 0.22, 0, TAU); g.fill();
  g.strokeStyle = "rgba(60,40,20,.5)"; g.beginPath(); g.roundRect(0.5, 0.5, w - 1, h - 1, r); g.stroke();
  cardCache.set(key, cv);
  return cv;
}
