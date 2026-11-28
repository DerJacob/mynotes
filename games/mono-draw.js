// =====================================================================
// Monopoly – Spielbrett zeichnen (Canvas). Einheiten: ein Feld ist 1 breit, Ecken sind C×C, das Brett B×B.
// Statische Teile (Felder, Namen, Symbole, Mitte) werden je Auflösung zwischengespeichert;
// Besitz, Häuser, Figuren und Würfel kommen bei jedem Bild darüber.
// =====================================================================
import { FIELDS, GROUPS, JAIL } from "./mono-data.js?v=1";

export const C = 1.6, B = 9 + 2 * C;
const TAU = Math.PI * 2;
const INK = "48,36,22";
const BAR = 0.34;

/** Rechteck eines Feldes: {x, y, w, h, side} – side: b (unten), l, t, r oder c (Ecke) */
export function cellRect(i) {
  if (i === 0) return { x: B - C, y: B - C, w: C, h: C, side: "c" };
  if (i < 10) return { x: B - C - i, y: B - C, w: 1, h: C, side: "b" };
  if (i === 10) return { x: 0, y: B - C, w: C, h: C, side: "c" };
  if (i < 20) return { x: 0, y: B - C - (i - 10), w: C, h: 1, side: "l" };
  if (i === 20) return { x: 0, y: 0, w: C, h: C, side: "c" };
  if (i < 30) return { x: C + (i - 21), y: 0, w: 1, h: C, side: "t" };
  if (i === 30) return { x: B - C, y: 0, w: C, h: C, side: "c" };
  return { x: B - C, y: C + (i - 31), w: C, h: 1, side: "r" };
}
/** Farbbalken (innen) eines Straßenfeldes */
export function barRect(i) {
  const r = cellRect(i);
  switch (r.side) {
    case "b": return { x: r.x, y: r.y, w: r.w, h: BAR };
    case "t": return { x: r.x, y: r.y + r.h - BAR, w: r.w, h: BAR };
    case "l": return { x: r.x + r.w - BAR, y: r.y, w: BAR, h: r.h };
    case "r": return { x: r.x, y: r.y, w: BAR, h: r.h };
  }
  return null;
}
/** Inhaltsbereich ohne Farbbalken */
function bodyRect(i) {
  const r = cellRect(i);
  if (FIELDS[i].t !== "street") return r;
  switch (r.side) {
    case "b": return { x: r.x, y: r.y + BAR, w: r.w, h: r.h - BAR };
    case "t": return { x: r.x, y: r.y, w: r.w, h: r.h - BAR };
    case "l": return { x: r.x, y: r.y, w: r.w - BAR, h: r.h };
    case "r": return { x: r.x + BAR, y: r.y, w: r.w - BAR, h: r.h };
  }
  return r;
}
/** Feld unter einem Punkt (Brett-Einheiten) */
export function fieldAt(x, y) {
  for (let i = 0; i < 40; i++) { const r = cellRect(i); if (x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h) return i; }
  return null;
}
/** Platz k von n für Spielfiguren in Feld i (jailed = im Gefängnis) */
export function tokenSpot(i, k, n, jailed = false) {
  const r = cellRect(i);
  if (i === JAIL) {
    if (jailed) { const cx = r.x + C * 0.62, cy = r.y + C * 0.38, cols = Math.min(3, n); return [cx + ((k % cols) - (cols - 1) / 2) * 0.36, cy + (Math.floor(k / cols) - (Math.ceil(n / cols) - 1) / 2) * 0.36]; }
    // Besuch: am äußeren Rand (links und unten)
    const pts = [[r.x + 0.2, r.y + 0.35], [r.x + 0.2, r.y + 0.8], [r.x + 0.55, r.y + C - 0.2], [r.x + 1.0, r.y + C - 0.2], [r.x + 0.2, r.y + 1.2], [r.x + 1.4, r.y + C - 0.2]];
    return pts[k % 6];
  }
  const b = bodyRect(i), cx = b.x + b.w / 2, cy = b.y + b.h / 2;
  if (n === 1) return [cx, cy];
  const horiz = b.w > b.h, cols = horiz ? Math.min(3, n) : Math.min(2, n), rows = Math.ceil(n / cols);
  const sx = Math.min(0.36, (b.w - 0.3) / Math.max(1, cols - 1) || 0.36), sy = Math.min(0.36, (b.h - 0.3) / Math.max(1, rows - 1) || 0.36);
  return [cx + ((k % cols) - (cols - 1) / 2) * sx, cy + (Math.floor(k / cols) - (rows - 1) / 2) * sy];
}

// ---------------------------------------------------------------------
// Kleine Zeichen
// ---------------------------------------------------------------------
function wrapText(g, text, maxW) {
  const words = text.split(" "), lines = [];
  let line = "";
  for (const w of words) {
    const t = line ? line + " " + w : w;
    if (g.measureText(t).width <= maxW || !line) line = t; else { lines.push(line); line = w; }
  }
  if (line) lines.push(line);
  // zu lange Einzelwörter mit Bindestrich trennen
  return lines.flatMap(l => {
    if (g.measureText(l).width <= maxW || l.length < 9) return [l];
    const cut = l.search(/(straße|strasse|platz|allee|bahnhof|werk|steuer)$/i);
    return cut > 2 ? [l.slice(0, cut) + "-", l.slice(cut)] : [l];
  });
}
function fitFont(g, text, maxW, size, weight = "700") {
  g.font = weight + " " + size + "px Georgia, serif";
  const w = g.measureText(text).width;
  if (w > maxW) { size *= maxW / w; g.font = weight + " " + size + "px Georgia, serif"; }
  return size;
}
/** Lok (Bahnhöfe) */
function loco(g, x, y, s, col) {
  g.save(); g.translate(x, y); g.fillStyle = col;
  g.fillRect(-s * 0.9, -s * 0.1, s * 1.35, s * 0.42); g.fillRect(-s * 0.9, -s * 0.55, s * 0.5, s * 0.5);
  g.fillRect(-s * 0.98, -s * 0.62, s * 0.66, s * 0.1); g.fillRect(s * 0.12, -s * 0.42, s * 0.18, s * 0.34); g.fillRect(s * 0.06, -s * 0.48, s * 0.3, s * 0.08);
  g.beginPath(); g.moveTo(s * 0.45, s * 0.32); g.lineTo(s * 0.72, s * 0.32); g.lineTo(s * 0.45, -s * 0.02); g.closePath(); g.fill();
  for (const dx of [-0.65, -0.2, 0.22]) { g.beginPath(); g.arc(dx * s, s * 0.4, s * 0.15, 0, TAU); g.fill(); }
  g.globalAlpha = 0.45; for (const [dx, dy, r] of [[0.25, -0.62, 0.1], [0.42, -0.78, 0.13], [0.65, -0.88, 0.16]]) { g.beginPath(); g.arc(dx * s, dy * s, r * s, 0, TAU); g.fill(); }
  g.restore();
}
function bulb(g, x, y, s) {
  g.save(); g.translate(x, y);
  g.fillStyle = "#f6d35a"; g.strokeStyle = "rgb(" + INK + ")"; g.lineWidth = s * 0.07;
  g.beginPath(); g.arc(0, -s * 0.15, s * 0.42, Math.PI * 0.78, Math.PI * 2.22); g.lineTo(s * 0.18, s * 0.35); g.lineTo(-s * 0.18, s * 0.35); g.closePath(); g.fill(); g.stroke();
  g.fillStyle = "#8a8a8a"; g.fillRect(-s * 0.2, s * 0.36, s * 0.4, s * 0.22); g.strokeRect(-s * 0.2, s * 0.36, s * 0.4, s * 0.22);
  g.beginPath(); g.moveTo(-s * 0.12, -s * 0.1); g.lineTo(-s * 0.04, -s * 0.25); g.lineTo(s * 0.04, -s * 0.1); g.lineTo(s * 0.12, -s * 0.25); g.stroke();
  g.strokeStyle = "rgba(240,190,40,.7)"; for (let k = 0; k < 5; k++) { const a = -Math.PI * 0.9 + k * Math.PI * 0.2; g.beginPath(); g.moveTo(Math.cos(a) * s * 0.55, -s * 0.15 + Math.sin(a) * s * 0.55); g.lineTo(Math.cos(a) * s * 0.75, -s * 0.15 + Math.sin(a) * s * 0.75); g.stroke(); }
  g.restore();
}
function tap(g, x, y, s) {
  g.save(); g.translate(x, y);
  g.strokeStyle = "rgb(" + INK + ")"; g.lineWidth = s * 0.07; g.fillStyle = "#9aa6ad";
  g.beginPath(); g.roundRect(-s * 0.55, -s * 0.38, s * 0.85, s * 0.22, s * 0.05); g.fill(); g.stroke();
  g.beginPath(); g.roundRect(s * 0.12, -s * 0.38, s * 0.22, s * 0.48, s * 0.05); g.fill(); g.stroke();
  g.fillRect(-s * 0.3, -s * 0.58, s * 0.1, s * 0.22); g.beginPath(); g.ellipse(-s * 0.25, -s * 0.6, s * 0.22, s * 0.06, 0, 0, TAU); g.fill(); g.stroke();
  g.fillStyle = "#3d8fd6"; g.beginPath(); g.moveTo(s * 0.23, s * 0.18); g.quadraticCurveTo(s * 0.42, s * 0.45, s * 0.23, s * 0.58); g.quadraticCurveTo(s * 0.04, s * 0.45, s * 0.23, s * 0.18); g.fill();
  g.restore();
}
function chest(g, x, y, s) {
  g.save(); g.translate(x, y); g.strokeStyle = "rgb(" + INK + ")"; g.lineWidth = s * 0.06;
  g.fillStyle = "#9a6232"; g.beginPath(); g.roundRect(-s * 0.55, -s * 0.05, s * 1.1, s * 0.5, s * 0.05); g.fill(); g.stroke();
  g.fillStyle = "#b5773e"; g.beginPath(); g.moveTo(-s * 0.55, -s * 0.05); g.quadraticCurveTo(0, -s * 0.55, s * 0.55, -s * 0.05); g.closePath(); g.fill(); g.stroke();
  g.fillStyle = "#e2b33c"; for (const dx of [-0.38, 0.32]) g.fillRect(dx * s, -s * 0.3, s * 0.08, s * 0.75);
  g.beginPath(); g.roundRect(-s * 0.1, -s * 0.08, s * 0.2, s * 0.2, s * 0.03); g.fill(); g.stroke();
  g.fillStyle = "#f3d36a"; for (const [dx, dy] of [[-0.2, -0.28], [0.05, -0.33], [0.24, -0.25]]) { g.beginPath(); g.arc(dx * s, dy * s, s * 0.08, 0, TAU); g.fill(); }
  g.restore();
}
function question(g, x, y, s, col) {
  g.save(); g.font = "italic 700 " + (s * 1.5).toFixed(3) + "px Georgia, serif"; g.textAlign = "center"; g.textBaseline = "middle";
  g.lineWidth = s * 0.1; g.strokeStyle = "rgb(" + INK + ")"; g.strokeText("?", x, y); g.fillStyle = col; g.fillText("?", x, y);
  g.restore();
}
function coins(g, x, y, s) {
  g.save(); g.translate(x, y); g.strokeStyle = "rgb(" + INK + ")"; g.lineWidth = s * 0.05;
  for (let k = 0; k < 4; k++) { g.fillStyle = k % 2 ? "#e0b640" : "#f0c95a"; g.beginPath(); g.ellipse(-s * 0.15, s * 0.3 - k * s * 0.14, s * 0.32, s * 0.11, 0, 0, TAU); g.fill(); g.stroke(); }
  for (let k = 0; k < 2; k++) { g.fillStyle = "#f0c95a"; g.beginPath(); g.ellipse(s * 0.3, s * 0.3 - k * s * 0.14, s * 0.28, s * 0.1, 0, 0, TAU); g.fill(); g.stroke(); }
  g.restore();
}
function diamond(g, x, y, s) {
  g.save(); g.translate(x, y); g.strokeStyle = "rgb(" + INK + ")"; g.lineWidth = s * 0.05;
  g.fillStyle = "#cfe9f3"; g.beginPath(); g.moveTo(-s * 0.45, -s * 0.15); g.lineTo(-s * 0.25, -s * 0.4); g.lineTo(s * 0.25, -s * 0.4); g.lineTo(s * 0.45, -s * 0.15); g.lineTo(0, s * 0.45); g.closePath(); g.fill(); g.stroke();
  g.beginPath(); g.moveTo(-s * 0.45, -s * 0.15); g.lineTo(s * 0.45, -s * 0.15); g.moveTo(-s * 0.12, -s * 0.4); g.lineTo(-s * 0.18, -s * 0.15); g.lineTo(0, s * 0.45); g.lineTo(s * 0.18, -s * 0.15); g.lineTo(s * 0.12, -s * 0.4); g.stroke();
  g.restore();
}
function car(g, x, y, s, col) {
  g.save(); g.translate(x, y); g.fillStyle = col; g.strokeStyle = "rgb(" + INK + ")"; g.lineWidth = s * 0.06;
  g.beginPath(); g.moveTo(-s * 0.8, s * 0.15); g.lineTo(-s * 0.75, -s * 0.12); g.lineTo(-s * 0.35, -s * 0.18); g.lineTo(-s * 0.15, -s * 0.45); g.lineTo(s * 0.35, -s * 0.45); g.lineTo(s * 0.55, -s * 0.15); g.lineTo(s * 0.8, -s * 0.1); g.lineTo(s * 0.82, s * 0.15); g.closePath(); g.fill(); g.stroke();
  g.fillStyle = "#dfeef3"; g.beginPath(); g.moveTo(-s * 0.08, -s * 0.38); g.lineTo(s * 0.3, -s * 0.38); g.lineTo(s * 0.43, -s * 0.16); g.lineTo(-s * 0.25, -s * 0.16); g.closePath(); g.fill();
  g.fillStyle = "rgb(" + INK + ")"; for (const dx of [-0.45, 0.48]) { g.beginPath(); g.arc(dx * s, s * 0.17, s * 0.17, 0, TAU); g.fill(); }
  g.restore();
}

// ---------------------------------------------------------------------
// Spielfiguren
// ---------------------------------------------------------------------
/** Zeichen auf der Spielfigur (weiß) */
function emblem(g, type, s) {
  g.fillStyle = "#fff"; g.strokeStyle = "#fff"; g.lineWidth = s * 0.08; g.lineCap = "round"; g.lineJoin = "round";
  switch (type) {
    case "auto":
      g.beginPath(); g.moveTo(-s * 0.55, s * 0.12); g.lineTo(-s * 0.5, -s * 0.05); g.lineTo(-s * 0.22, -s * 0.1); g.lineTo(-s * 0.08, -s * 0.3); g.lineTo(s * 0.25, -s * 0.3); g.lineTo(s * 0.38, -s * 0.08); g.lineTo(s * 0.55, -s * 0.05); g.lineTo(s * 0.56, s * 0.12); g.closePath(); g.fill();
      for (const dx of [-0.3, 0.33]) { g.beginPath(); g.arc(dx * s, s * 0.15, s * 0.12, 0, TAU); g.fill(); }
      break;
    case "hut":
      g.fillRect(-s * 0.26, -s * 0.42, s * 0.52, s * 0.5);
      g.beginPath(); g.ellipse(0, s * 0.1, s * 0.5, s * 0.1, 0, 0, TAU); g.fill();
      break;
    case "hund":
      g.beginPath(); g.ellipse(-s * 0.05, s * 0.05, s * 0.32, s * 0.18, 0, 0, TAU); g.fill();
      g.beginPath(); g.arc(s * 0.3, -s * 0.15, s * 0.16, 0, TAU); g.fill();
      g.beginPath(); g.moveTo(s * 0.4, -s * 0.2); g.lineTo(s * 0.58, -s * 0.12); g.lineTo(s * 0.42, -s * 0.05); g.fill();
      g.beginPath(); g.moveTo(s * 0.22, -s * 0.26); g.lineTo(s * 0.2, -s * 0.44); g.lineTo(s * 0.32, -s * 0.28); g.fill();
      g.fillRect(-s * 0.3, s * 0.1, s * 0.08, s * 0.25); g.fillRect(s * 0.12, s * 0.1, s * 0.08, s * 0.25);
      g.beginPath(); g.moveTo(-s * 0.35, -s * 0.02); g.lineTo(-s * 0.52, -s * 0.22); g.stroke();
      break;
    case "schiff":
      g.beginPath(); g.moveTo(-s * 0.55, s * 0.05); g.lineTo(s * 0.55, s * 0.05); g.lineTo(s * 0.38, s * 0.28); g.lineTo(-s * 0.4, s * 0.28); g.closePath(); g.fill();
      g.fillRect(-s * 0.25, -s * 0.15, s * 0.45, s * 0.2); g.fillRect(-s * 0.05, -s * 0.42, s * 0.12, s * 0.3);
      break;
    case "schuh":
      g.beginPath(); g.moveTo(-s * 0.3, -s * 0.42); g.lineTo(s * 0.02, -s * 0.42); g.lineTo(s * 0.05, -s * 0.02); g.quadraticCurveTo(s * 0.52, s * 0.02, s * 0.55, s * 0.2); g.lineTo(s * 0.55, s * 0.3); g.lineTo(-s * 0.32, s * 0.3); g.closePath(); g.fill();
      break;
    default: loco(g, 0, 0, s * 0.55, "#fff");
  }
}
/** Spielfigur: farbige Scheibe mit Zeichen; lift hebt sie beim Hüpfen an */
export function tokenArt(g, x, y, r, color, type, lift = 0, active = false) {
  g.save();
  g.fillStyle = "rgba(0,0,0," + (0.35 - lift * 0.15) + ")"; g.beginPath(); g.ellipse(x + r * 0.15, y + r * 0.35, r * (1 - lift * 0.2), r * 0.45 * (1 - lift * 0.2), 0, 0, TAU); g.fill();
  y -= lift * r * 1.6;
  if (active) { g.strokeStyle = "rgba(255,230,120,.95)"; g.lineWidth = r * 0.28; g.beginPath(); g.arc(x, y, r * 1.18, 0, TAU); g.stroke(); }
  const gr = g.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
  gr.addColorStop(0, shade(color, 1.35)); gr.addColorStop(1, shade(color, 0.8));
  g.fillStyle = shade(color, 0.55); g.beginPath(); g.arc(x, y + r * 0.12, r, 0, TAU); g.fill();
  g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
  g.strokeStyle = "rgba(255,255,255,.75)"; g.lineWidth = r * 0.1; g.beginPath(); g.arc(x, y, r * 0.82, 0, TAU); g.stroke();
  g.strokeStyle = "rgba(0,0,0,.55)"; g.lineWidth = r * 0.08; g.beginPath(); g.arc(x, y, r, 0, TAU); g.stroke();
  g.translate(x, y); emblem(g, type, r * 1.15);
  g.restore();
}
export function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16), r = n >> 16 & 255, gg = n >> 8 & 255, b = n & 255;
  const m = v => Math.max(0, Math.min(255, Math.round(f >= 1 ? v + (255 - v) * (f - 1) : v * f)));
  return "rgb(" + m(r) + "," + m(gg) + "," + m(b) + ")";
}

// ---------------------------------------------------------------------
// Statisches Brett
// ---------------------------------------------------------------------
const cache = new Map();
function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function boardStatic(u, opts) {
  const key = u + ":" + (opts.salary || 200) + ":" + (opts.tax || "");
  if (cache.has(key)) return cache.get(key);
  const S = Math.round(B * u), cv = document.createElement("canvas"); cv.width = S; cv.height = S;
  const g = cv.getContext("2d"), R = rng(7);
  g.scale(u, u);
  // Grund: Papier mit leichtem Grün
  const bg = g.createLinearGradient(0, 0, B, B); bg.addColorStop(0, "#dbe9d3"); bg.addColorStop(1, "#cfe0c6");
  g.fillStyle = bg; g.fillRect(0, 0, B, B);
  g.fillStyle = "rgba(90,110,70,.05)"; for (let k = 0; k < 900; k++) { const x = R() * B, y = R() * B; g.fillRect(x, y, 0.03 + R() * 0.05, 0.03 + R() * 0.05); }
  // Felder
  for (let i = 0; i < 40; i++) {
    const r = cellRect(i), f = FIELDS[i];
    const cg = g.createLinearGradient(r.x, r.y, r.x + r.w, r.y + r.h); cg.addColorStop(0, "#f8f3e3"); cg.addColorStop(1, "#efe7d0");
    g.fillStyle = cg; g.fillRect(r.x, r.y, r.w, r.h);
    if (f.t === "street") {
      const b = barRect(i), col = GROUPS[f.group].color;
      const bgd = g.createLinearGradient(b.x, b.y, b.x + b.w, b.y + b.h); bgd.addColorStop(0, shade(col, 1.12)); bgd.addColorStop(1, shade(col, 0.9));
      g.fillStyle = bgd; g.fillRect(b.x, b.y, b.w, b.h);
      g.strokeStyle = "rgba(" + INK + ",.8)"; g.lineWidth = 0.02; g.strokeRect(b.x, b.y, b.w, b.h);
    }
    fieldContent(g, i, opts);
    g.strokeStyle = "rgba(" + INK + ",.85)"; g.lineWidth = 0.025; g.strokeRect(r.x, r.y, r.w, r.h);
  }
  // Rahmen
  g.strokeStyle = "rgb(" + INK + ")"; g.lineWidth = 0.05; g.strokeRect(0.025, 0.025, B - 0.05, B - 0.05); g.strokeRect(C, C, B - 2 * C, B - 2 * C);
  centerArt(g, opts);
  const out = { cv, u };
  cache.set(key, out);
  return out;
}
function fieldContent(g, i, opts) {
  const f = FIELDS[i], b = bodyRect(i), cx = b.x + b.w / 2, cy = b.y + b.h / 2, horiz = b.w > b.h;
  g.save(); g.fillStyle = "rgb(" + INK + ")"; g.textAlign = "center"; g.textBaseline = "middle";
  const name = (text, y, maxW, size = 0.15) => {
    g.font = "700 " + size + "px Georgia, serif";
    const lines = wrapText(g, text.toUpperCase(), maxW);
    lines.forEach((l, k) => { fitFont(g, l, maxW, size); g.fillText(l, cx, y + k * size * 1.12); });
    return lines.length;
  };
  const price = (p, y) => { g.font = "600 0.14px Georgia, serif"; g.fillStyle = "rgba(" + INK + ",.9)"; g.fillText(p + " €", cx, y); };
  if (f.t === "street") {
    if (horiz) { const n = name(f.name, b.y + 0.24, b.w - 0.14, 0.14); price(f.price, b.y + b.h - 0.2); void n; }
    else { name(f.name, b.y + 0.2, b.w - 0.1, 0.14); price(f.price, b.y + b.h - 0.17); }
  } else if (f.t === "rail") {
    name(f.name, b.y + (horiz ? 0.2 : 0.22), b.w - 0.1, 0.13);
    loco(g, cx, cy + (horiz ? 0.06 : 0.08), horiz ? 0.24 : 0.28, "rgb(" + INK + ")");
    price(f.price, b.y + b.h - 0.16);
  } else if (f.t === "util") {
    name(f.name, b.y + 0.2, b.w - 0.1, 0.12);
    (f.icon === "power" ? bulb : tap)(g, cx, cy + 0.08, horiz ? 0.32 : 0.38);
    price(f.price, b.y + b.h - 0.16);
  } else if (f.t === "chance") {
    name("Ereignis", b.y + 0.2, b.w - 0.1, 0.13);
    question(g, cx, cy + (horiz ? 0.14 : 0.1), horiz ? 0.4 : 0.6, "#ef8a1f");
  } else if (f.t === "chest") {
    name("Gemeinschaft", b.y + 0.2, b.w - 0.08, 0.12);
    chest(g, cx, cy + 0.12, horiz ? 0.34 : 0.4);
  } else if (f.t === "tax") {
    name(f.name, b.y + 0.2, b.w - 0.1, 0.12);
    (f.key === "incomeTax" ? coins : diamond)(g, cx, cy + 0.06, horiz ? 0.34 : 0.38);
    g.font = "600 0.13px Georgia, serif"; g.fillText("Zahle " + (opts.tax ? opts.tax[f.key] : f.amount) + " €", cx, b.y + b.h - 0.17);
  } else if (f.t === "go") {
    g.save(); g.translate(cx, cy); g.rotate(-Math.PI / 4);
    g.font = "700 0.46px Georgia, serif"; g.fillStyle = "#c62f25"; g.fillText("LOS", 0, -0.12);
    g.font = "600 0.12px Georgia, serif"; g.fillStyle = "rgb(" + INK + ")"; g.fillText("Ziehe " + (opts.salary || 200) + " € ein,", 0, 0.24); g.fillText("wenn du vorbeikommst", 0, 0.38);
    g.restore();
    g.fillStyle = "#c62f25"; g.beginPath(); const ay = b.y + b.h - 0.24; g.moveTo(b.x + 0.18, ay); g.lineTo(b.x + 0.48, ay - 0.16); g.lineTo(b.x + 0.48, ay - 0.06); g.lineTo(b.x + 1.35, ay - 0.06); g.lineTo(b.x + 1.35, ay + 0.06); g.lineTo(b.x + 0.48, ay + 0.06); g.lineTo(b.x + 0.48, ay + 0.16); g.closePath(); g.fill();
  } else if (f.t === "jail") {
    // Zelle oben rechts, außen „Nur zu Besuch“
    const jx = b.x + C * 0.38, jy = b.y, js = C * 0.62;
    g.fillStyle = "#f2a33a"; g.fillRect(jx, jy, js, js);
    g.fillStyle = "#fbf3df"; g.fillRect(jx + 0.12, jy + 0.12, js - 0.24, js - 0.24);
    g.strokeStyle = "rgb(" + INK + ")"; g.lineWidth = 0.03; g.strokeRect(jx, jy, js, js);
    g.lineWidth = 0.035; for (let k = 1; k < 5; k++) { const x = jx + 0.12 + (js - 0.24) * k / 5; g.beginPath(); g.moveTo(x, jy + 0.12); g.lineTo(x, jy + js - 0.12); g.stroke(); }
    g.save(); g.translate(jx + js / 2, jy + js + 0.12); g.font = "700 0.12px Georgia, serif"; g.fillStyle = "rgb(" + INK + ")"; g.fillText("GEFÄNGNIS", 0, 0); g.restore();
    g.fillStyle = "rgb(" + INK + ")";
    g.save(); g.translate(b.x + 0.16, b.y + C * 0.55); g.rotate(-Math.PI / 2); g.font = "700 0.12px Georgia, serif"; g.fillText("NUR ZU", 0, 0); g.restore();
    g.font = "700 0.12px Georgia, serif"; g.fillText("BESUCH", b.x + C * 0.62, b.y + C - 0.13);
  } else if (f.t === "park") {
    g.save(); g.translate(cx, cy); g.rotate(-Math.PI / 4);
    g.font = "700 0.2px Georgia, serif"; g.fillText("FREI", 0, -0.48); g.fillText("PARKEN", 0, 0.5);
    car(g, 0, 0.02, 0.38, "#d8302c");
    g.restore();
  } else if (f.t === "gotojail") {
    g.save(); g.translate(cx, cy); g.rotate(Math.PI / 4);
    g.font = "700 0.15px Georgia, serif"; g.fillText("GEHE IN DAS", 0, -0.5); g.fillText("GEFÄNGNIS", 0, 0.52);
    // Polizeimütze
    g.fillStyle = "#2b4fa8"; g.beginPath(); g.moveTo(-0.38, 0.05); g.quadraticCurveTo(-0.42, -0.32, 0, -0.32); g.quadraticCurveTo(0.42, -0.32, 0.38, 0.05); g.closePath(); g.fill();
    g.fillStyle = "#1a2c5a"; g.fillRect(-0.36, 0.02, 0.72, 0.12); g.beginPath(); g.ellipse(0, 0.2, 0.34, 0.08, 0, 0, TAU); g.fill();
    g.fillStyle = "#f2c23a"; g.beginPath(); g.arc(0, -0.12, 0.08, 0, TAU); g.fill();
    g.restore();
  }
  g.restore();
}
function centerArt(g, opts) {
  const x0 = C, y0 = C, w = B - 2 * C, cx = B / 2, cy = B / 2;
  const gr = g.createRadialGradient(cx, cy, 0.5, cx, cy, w * 0.75); gr.addColorStop(0, "#e6f0dd"); gr.addColorStop(1, "#cbdcc1");
  g.fillStyle = gr; g.fillRect(x0, y0, w, w);
  // feines Rautenmuster
  g.save(); g.beginPath(); g.rect(x0, y0, w, w); g.clip();
  g.strokeStyle = "rgba(60,90,50,.07)"; g.lineWidth = 0.02; g.beginPath();
  for (let d = -w; d < w * 2; d += 0.35) { g.moveTo(x0 + d, y0); g.lineTo(x0 + d + w, y0 + w); g.moveTo(x0 + d + w, y0); g.lineTo(x0 + d, y0 + w); }
  g.stroke(); g.restore();
  // Titel-Schild
  const tw = 5.6, th = 1.3, ty = cy - 0.35;
  g.save();
  g.fillStyle = "rgba(0,0,0,.25)"; g.beginPath(); g.roundRect(cx - tw / 2 + 0.06, ty - th / 2 + 0.1, tw, th, 0.12); g.fill();
  const pg = g.createLinearGradient(0, ty - th / 2, 0, ty + th / 2); pg.addColorStop(0, "#2f5a3a"); pg.addColorStop(1, "#1f3f28");
  g.fillStyle = pg; g.beginPath(); g.roundRect(cx - tw / 2, ty - th / 2, tw, th, 0.12); g.fill();
  g.strokeStyle = "#d9b75c"; g.lineWidth = 0.05; g.beginPath(); g.roundRect(cx - tw / 2 + 0.1, ty - th / 2 + 0.1, tw - 0.2, th - 0.2, 0.08); g.stroke();
  g.lineWidth = 0.02; g.beginPath(); g.roundRect(cx - tw / 2 + 0.18, ty - th / 2 + 0.18, tw - 0.36, th - 0.36, 0.05); g.stroke();
  g.fillStyle = "#f3e3b0"; g.textAlign = "center"; g.textBaseline = "middle";
  g.font = "700 0.66px Georgia, serif";
  const word = "MONOPOLY", sp = 0.09;
  const ws = [...word].map(c => g.measureText(c).width), tot = ws.reduce((a, b) => a + b, 0) + sp * (word.length - 1);
  let x = cx - tot / 2; g.textAlign = "left";
  [...word].forEach((c, k) => { g.fillText(c, x, ty + 0.03); x += ws[k] + sp; });
  g.restore();
  g.save(); g.textAlign = "center"; g.fillStyle = "rgba(40,60,35,.65)"; g.font = "italic 0.22px Georgia, serif"; g.fillText("Kaufen · Bauen · Handeln", cx, ty + th / 2 + 0.32); g.restore();
}

// ---------------------------------------------------------------------
// Häuser und Hotels
// ---------------------------------------------------------------------
function house(g, x, y, s) {
  g.fillStyle = "#2f9a48"; g.strokeStyle = "#173d1f"; g.lineWidth = s * 0.08;
  g.beginPath(); g.moveTo(x - s * 0.42, y + s * 0.4); g.lineTo(x - s * 0.42, y - s * 0.05); g.lineTo(x, y - s * 0.45); g.lineTo(x + s * 0.42, y - s * 0.05); g.lineTo(x + s * 0.42, y + s * 0.4); g.closePath(); g.fill(); g.stroke();
  g.fillStyle = "rgba(255,255,255,.35)"; g.beginPath(); g.moveTo(x - s * 0.42, y - s * 0.05); g.lineTo(x, y - s * 0.45); g.lineTo(x, y - s * 0.3); g.lineTo(x - s * 0.3, y); g.closePath(); g.fill();
}
function hotel(g, x, y, s) {
  g.fillStyle = "#c62f25"; g.strokeStyle = "#5a1410"; g.lineWidth = s * 0.07;
  g.beginPath(); g.moveTo(x - s * 0.8, y + s * 0.4); g.lineTo(x - s * 0.8, y - s * 0.1); g.lineTo(x - s * 0.5, y - s * 0.42); g.lineTo(x + s * 0.5, y - s * 0.42); g.lineTo(x + s * 0.8, y - s * 0.1); g.lineTo(x + s * 0.8, y + s * 0.4); g.closePath(); g.fill(); g.stroke();
  g.fillStyle = "#ffe9a8"; for (const dx of [-0.45, -0.15, 0.15, 0.45]) g.fillRect(x + dx * s - s * 0.07, y - s * 0.05, s * 0.14, s * 0.14);
}

// ---------------------------------------------------------------------
// Kamera und Zeichnen
// ---------------------------------------------------------------------
export function fitCam(w, h, pad = 6) { const z = Math.min((w - pad * 2) / B, (h - pad * 2) / B); return { x: B / 2, y: B / 2, z }; }
export function clampCam(cam, w, h) {
  const fz = Math.min(w / B, h / B);
  cam.z = Math.max(fz * 0.95, Math.min(fz * 4, cam.z));
  const hw = w / 2 / cam.z, hh = h / 2 / cam.z;
  cam.x = hw * 2 >= B ? B / 2 : Math.max(hw, Math.min(B - hw, cam.x));
  cam.y = hh * 2 >= B ? B / 2 : Math.max(hh, Math.min(B - hh, cam.y));
}
export const toScreen = (cam, w, h, x, y) => [(x - cam.x) * cam.z + w / 2, (y - cam.y) * cam.z + h / 2];
export const toWorld = (cam, w, h, sx, sy) => [(sx - w / 2) / cam.z + cam.x, (sy - h / 2) / cam.z + cam.y];

/** Würfel (Pips), Mitte x/y, Größe s, Drehung a */
export function dieArt(g, x, y, s, n, a = 0) {
  g.save(); g.translate(x, y); g.rotate(a);
  g.fillStyle = "rgba(0,0,0,.3)"; g.beginPath(); g.roundRect(-s / 2 + s * 0.06, -s / 2 + s * 0.1, s, s, s * 0.18); g.fill();
  const gr = g.createLinearGradient(-s / 2, -s / 2, s / 2, s / 2); gr.addColorStop(0, "#ffffff"); gr.addColorStop(1, "#e6e0d2");
  g.fillStyle = gr; g.beginPath(); g.roundRect(-s / 2, -s / 2, s, s, s * 0.18); g.fill();
  g.strokeStyle = "rgba(0,0,0,.35)"; g.lineWidth = s * 0.03; g.stroke();
  const P = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]], 5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]] }[n] || [];
  g.fillStyle = n === 1 ? "#c62f25" : "#222";
  for (const [dx, dy] of P) { g.beginPath(); g.arc(dx * s * 0.26, dy * s * 0.26, s * 0.085, 0, TAU); g.fill(); }
  g.restore();
}
/** Kartenstapel in der Mitte */
function deckArt(g, x, y, w, h, a, kind, n) {
  g.save(); g.translate(x, y); g.rotate(a);
  const col = kind === "chance" ? "#ef8a1f" : "#4b8fd6";
  for (let k = Math.min(4, Math.ceil(n / 4)); k >= 0; k--) {
    g.fillStyle = k ? "rgba(0,0,0,.18)" : "#000";
    if (k) { g.beginPath(); g.roundRect(-w / 2 + k * 0.035, -h / 2 + k * 0.035, w, h, 0.08); g.fill(); }
  }
  g.fillStyle = shade(col, 1.05); g.beginPath(); g.roundRect(-w / 2, -h / 2, w, h, 0.08); g.fill();
  g.strokeStyle = "rgba(255,255,255,.8)"; g.lineWidth = 0.04; g.beginPath(); g.roundRect(-w / 2 + 0.08, -h / 2 + 0.08, w - 0.16, h - 0.16, 0.05); g.stroke();
  g.strokeStyle = "rgba(0,0,0,.4)"; g.lineWidth = 0.02; g.beginPath(); g.roundRect(-w / 2, -h / 2, w, h, 0.08); g.stroke();
  if (kind === "chance") question(g, 0, -0.05, 0.62, "#fff4dc"); else chest(g, 0, 0.0, 0.4);
  g.fillStyle = "#fff"; g.textAlign = "center"; g.textBaseline = "middle"; g.font = "700 0.16px Georgia, serif";
  g.fillText(kind === "chance" ? "EREIGNIS" : "GEMEINSCHAFT", 0, h / 2 - 0.2);
  g.restore();
}

/**
 * Brett zeichnen. opts: { G, cam, t, hover, sel, tokens: {p: {x,y,lift}}, dice: {d:[a,b], roll:0..1}, salary, tax }
 */
export function drawBoard(g, w, h, opts) {
  const { G, cam } = opts, z = cam.z, R = G.rules;
  g.clearRect(0, 0, w, h);
  g.fillStyle = "#23301f"; g.fillRect(0, 0, w, h);
  const want = z * (opts.dpr || 1), u = want <= 40 ? 40 : want <= 70 ? 70 : want <= 110 ? 110 : 160;
  const bg = boardStatic(u, { salary: R.salary, tax: { incomeTax: R.incomeTax, luxuryTax: R.luxuryTax } });
  const [sx, sy] = toScreen(cam, w, h, 0, 0);
  g.save(); g.shadowColor = "rgba(0,0,0,.5)"; g.shadowBlur = 18; g.fillStyle = "#000"; g.fillRect(sx, sy, B * z, B * z); g.restore();
  g.drawImage(bg.cv, sx, sy, B * z, B * z);
  g.save(); g.translate(sx, sy); g.scale(z, z);
  // Kartenstapel und Würfel in der Mitte
  const cx = B / 2, cy = B / 2;
  deckArt(g, cx - 2.35, cy + 1.75, 1.6, 1.05, -0.18, "chest", G.decks.chest.length);
  deckArt(g, cx + 2.35, cy - 2.35, 1.6, 1.05, 0.18, "chance", G.decks.chance.length);
  if (R.freeParking !== "none") {
    g.save(); g.textAlign = "center"; g.textBaseline = "middle";
    g.fillStyle = "rgba(255,250,230,.85)"; g.beginPath(); g.roundRect(cx - 2.95, cy - 2.75, 1.9, 0.62, 0.1); g.fill();
    g.strokeStyle = "rgba(" + INK + ",.5)"; g.lineWidth = 0.02; g.stroke();
    g.fillStyle = "rgb(" + INK + ")"; g.font = "600 0.15px Georgia, serif"; g.fillText("In der Mitte", cx - 2.0, cy - 2.6);
    g.font = "700 0.24px Georgia, serif"; g.fillStyle = "#1f6b34"; g.fillText(new Intl.NumberFormat("de-DE").format(G.pot) + " €", cx - 2.0, cy - 2.33);
    g.restore();
  }
  if (opts.dice && opts.dice.d) {
    const [a, b] = opts.dice.d, k = opts.dice.roll || 0;
    const wob = k > 0 ? Math.sin(k * 20) * (1 - k) : 0;
    dieArt(g, cx + 1.25 - 0.5, cy + 1.55 + wob * 0.2, 0.75, k > 0 && k < 0.85 ? 1 + Math.floor((k * 37) % 6) : a, wob * 0.8 - 0.1);
    dieArt(g, cx + 1.25 + 0.45, cy + 1.6 - wob * 0.2, 0.75, k > 0 && k < 0.85 ? 1 + Math.floor((k * 53) % 6) : b, -wob * 0.8 + 0.12);
  }
  // Besitz, Hypotheken, Häuser
  for (let i = 0; i < 40; i++) {
    const f = FIELDS[i]; if (!f.price) continue;
    const r = cellRect(i), o = G.owner[i];
    if (o != null) {
      const col = G.players[o].color, t = 0.12;
      g.fillStyle = col;
      switch (r.side) {   // Besitzstreifen am äußeren Rand
        case "b": g.fillRect(r.x + 0.05, r.y + r.h - t, r.w - 0.1, t); break;
        case "t": g.fillRect(r.x + 0.05, r.y, r.w - 0.1, t); break;
        case "l": g.fillRect(r.x, r.y + 0.05, t, r.h - 0.1); break;
        case "r": g.fillRect(r.x + r.w - t, r.y + 0.05, t, r.h - 0.1); break;
      }
      if (G.mortgaged[i]) {
        g.save(); g.beginPath(); g.rect(r.x, r.y, r.w, r.h); g.clip();
        g.fillStyle = "rgba(60,50,40,.28)"; g.fillRect(r.x, r.y, r.w, r.h);
        g.strokeStyle = "rgba(160,30,20,.55)"; g.lineWidth = 0.05;
        g.beginPath(); for (let d = -2; d < 3; d += 0.32) { g.moveTo(r.x + d, r.y); g.lineTo(r.x + d + r.h, r.y + r.h); } g.stroke();
        g.restore();
      }
    }
    const n = G.houses[i] || 0;
    if (n) {
      const b = barRect(i), horiz = b.w > b.h;
      if (n > R.hotelAfter) hotel(g, b.x + b.w / 2, b.y + b.h / 2, horiz ? 0.32 : 0.28);
      else for (let k = 0; k < n; k++) {
        const t = (k + 0.5) / 4;
        horiz ? house(g, b.x + 0.12 + t * (b.w - 0.24), b.y + b.h / 2, 0.24) : house(g, b.x + b.w / 2, b.y + 0.12 + t * (b.h - 0.24), 0.24);
      }
    }
  }
  // Hervorhebungen
  const outline = (i, col, lw) => { const r = cellRect(i); g.strokeStyle = col; g.lineWidth = lw; g.strokeRect(r.x + lw / 2, r.y + lw / 2, r.w - lw, r.h - lw); };
  if (opts.hl) for (const i of opts.hl) outline(i, "rgba(255,200,40,.95)", 0.07);
  if (opts.hover != null) outline(opts.hover, "rgba(40,120,220,.85)", 0.05);
  if (opts.sel != null) { const pulse = 0.5 + 0.5 * Math.sin((opts.t || 0) / 180); outline(opts.sel, "rgba(255,170,20," + (0.6 + pulse * 0.4) + ")", 0.08); }
  // Spielfiguren
  const byCell = {};
  G.players.forEach((P, p) => { if (P.bankrupt) return; const key = P.pos + (P.jail ? "j" : ""); (byCell[key] = byCell[key] || []).push(p); });
  const list = [];
  for (const [key, ps] of Object.entries(byCell)) ps.forEach((p, k) => {
    const P = G.players[p], ov = opts.tokens && opts.tokens[p];
    const [x, y] = ov ? [ov.x, ov.y] : tokenSpot(P.pos, k, ps.length, P.jail);
    list.push({ p, x, y, lift: ov ? ov.lift || 0 : 0 });
  });
  list.sort((a, b) => a.y - b.y);
  for (const tk of list) { const P = G.players[tk.p]; tokenArt(g, tk.x, tk.y, 0.23, P.color, P.token, tk.lift, opts.active === tk.p); }
  g.restore();
}
