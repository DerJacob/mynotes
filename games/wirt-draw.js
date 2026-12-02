// =====================================================================
// Monopoly Wirtschaft – Spielbrett zeichnen (Canvas).
// Geometrie, Figuren, Würfel und Kamera kommen aus mono-draw.js (gleiches Raster).
// Neu: Felder mit Branchen und Kraftwerken, in der Mitte ein Markt-Bildschirm
// (Konjunktur, Jahreszeit, Leitzins, Energie, CO₂, Kurse der acht Branchen).
// =====================================================================
import { C, B, cellRect, barRect, fieldAt, tokenSpot, tokenArt, shade, fitCam, clampCam, toScreen, toWorld, dieArt } from "./mono-draw.js?v=1";
import { FIELDS, SECTORS, SECTOR_ORDER, CYCLE, SEASONS, PLANTS, CARD_BY_ID } from "./wirt-data.js?v=1";
export { C, B, cellRect, barRect, fieldAt, tokenSpot, tokenArt, shade, fitCam, clampCam, toScreen, toWorld, dieArt };

const TAU = Math.PI * 2;
const INK = "34,40,52";
const BAR = 0.34;
const SERIF = "Georgia, serif", SANS = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";

function bodyRect(i) {
  const r = cellRect(i);
  if (FIELDS[i].t !== "company") return r;
  switch (r.side) {
    case "b": return { x: r.x, y: r.y + BAR, w: r.w, h: r.h - BAR };
    case "t": return { x: r.x, y: r.y, w: r.w, h: r.h - BAR };
    case "l": return { x: r.x, y: r.y, w: r.w - BAR, h: r.h };
    case "r": return { x: r.x + BAR, y: r.y, w: r.w - BAR, h: r.h };
  }
  return r;
}
function wrapText(g, text, maxW) {
  const words = text.split(" "), lines = [];
  let line = "";
  for (const w of words) {
    const t = line ? line + " " + w : w;
    if (g.measureText(t).width <= maxW || !line) line = t; else { lines.push(line); line = w; }
  }
  if (line) lines.push(line);
  return lines.flatMap(l => {
    if (g.measureText(l).width <= maxW || l.length < 8) return [l];
    const cut = l.search(/(kraftwerk|werk|steuer|haus|markt|park|fabrik|konzern|dienst|hafen|labor|kette|hotel|fonds|wärme|werke|shop|beginn|fahndung|parkett|tech)$/i);
    return cut > 2 ? [l.slice(0, cut) + "-", l.slice(cut)] : [l];
  });
}
function fitFont(g, text, maxW, size, weight = "700", fam = SERIF) {
  g.font = weight + " " + size + "px " + fam;
  const w = g.measureText(text).width;
  if (w > maxW) { size *= maxW / w; g.font = weight + " " + size + "px " + fam; }
  return size;
}
function emoji(g, ch, x, y, s) {
  g.save(); g.font = s.toFixed(3) + "px 'Apple Color Emoji','Segoe UI Emoji','Noto Color Emoji',sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText(ch, x, y + s * 0.06); g.restore();
}

// ---------------------------------------------------------------------
// Symbole
// ---------------------------------------------------------------------
const ink = (a = 1) => "rgba(" + INK + "," + a + ")";
function question(g, x, y, s, col) {
  g.save(); g.font = "italic 700 " + (s * 1.5).toFixed(3) + "px " + SERIF; g.textAlign = "center"; g.textBaseline = "middle";
  g.lineWidth = s * 0.1; g.strokeStyle = ink(); g.strokeText("?", x, y); g.fillStyle = col; g.fillText("?", x, y);
  g.restore();
}
function newspaper(g, x, y, s) {
  g.save(); g.translate(x, y); g.rotate(-0.08); g.strokeStyle = ink(); g.lineWidth = s * 0.05;
  g.fillStyle = "#f7f5ee"; g.beginPath(); g.roundRect(-s * 0.55, -s * 0.42, s * 1.1, s * 0.84, s * 0.04); g.fill(); g.stroke();
  g.fillStyle = ink(0.9); g.fillRect(-s * 0.45, -s * 0.33, s * 0.9, s * 0.14);
  g.fillStyle = "#c9d6e6"; g.fillRect(-s * 0.45, -s * 0.1, s * 0.38, s * 0.3);
  g.fillStyle = ink(0.55);
  for (let k = 0; k < 4; k++) g.fillRect(-s * 0.02, -s * 0.1 + k * s * 0.09, s * 0.47, s * 0.035);
  for (let k = 0; k < 2; k++) g.fillRect(-s * 0.45, s * 0.25 + k * s * 0.08, s * 0.9, s * 0.035);
  g.restore();
}
function bolt(g, x, y, s) {
  g.save(); g.translate(x, y); g.fillStyle = "#f6c52f"; g.strokeStyle = ink(); g.lineWidth = s * 0.06; g.lineJoin = "round";
  g.beginPath(); g.moveTo(s * 0.12, -s * 0.55); g.lineTo(-s * 0.32, s * 0.06); g.lineTo(-s * 0.02, s * 0.06); g.lineTo(-s * 0.14, s * 0.55); g.lineTo(s * 0.34, -s * 0.1); g.lineTo(s * 0.04, -s * 0.1); g.closePath(); g.fill(); g.stroke();
  g.restore();
}
function radiator(g, x, y, s) {
  g.save(); g.translate(x, y); g.strokeStyle = ink(); g.lineWidth = s * 0.05;
  g.fillStyle = "#e9ecef";
  for (let k = 0; k < 5; k++) { g.beginPath(); g.roundRect(-s * 0.5 + k * s * 0.21, -s * 0.15, s * 0.17, s * 0.6, s * 0.06); g.fill(); g.stroke(); }
  g.fillStyle = "#9aa3ab"; g.fillRect(-s * 0.55, s * 0.32, s * 1.1, s * 0.06);
  g.strokeStyle = "rgba(220,70,40,.85)"; g.lineWidth = s * 0.06; g.lineCap = "round";
  for (const dx of [-0.25, 0, 0.25]) { g.beginPath(); g.moveTo(dx * s, -s * 0.25); g.bezierCurveTo((dx - 0.08) * s, -s * 0.35, (dx + 0.08) * s, -s * 0.45, dx * s, -s * 0.58); g.stroke(); }
  g.restore();
}
function factory(g, x, y, s, smoke = "rgba(80,80,80,.55)") {
  g.save(); g.translate(x, y); g.strokeStyle = ink(); g.lineWidth = s * 0.05;
  g.fillStyle = "#8b6f5a"; g.fillRect(s * 0.15, -s * 0.5, s * 0.18, s * 0.75); g.strokeRect(s * 0.15, -s * 0.5, s * 0.18, s * 0.75);
  g.fillStyle = "#a9917b"; g.beginPath(); g.moveTo(-s * 0.55, s * 0.4); g.lineTo(-s * 0.55, -s * 0.05); g.lineTo(-s * 0.3, s * 0.1); g.lineTo(-s * 0.3, -s * 0.05); g.lineTo(-s * 0.05, s * 0.1); g.lineTo(-s * 0.05, -s * 0.05); g.lineTo(s * 0.55, -s * 0.05); g.lineTo(s * 0.55, s * 0.4); g.closePath(); g.fill(); g.stroke();
  g.fillStyle = "#f2d27a"; for (const dx of [-0.42, -0.17, 0.08, 0.33]) g.fillRect(dx * s, s * 0.12, s * 0.12, s * 0.12);
  g.fillStyle = smoke; for (const [dx, dy, r] of [[0.28, -0.62, 0.11], [0.4, -0.76, 0.14], [0.58, -0.86, 0.17]]) { g.beginPath(); g.arc(dx * s, dy * s, r * s, 0, TAU); g.fill(); }
  g.restore();
}
function flame(g, x, y, s) {
  g.save(); g.translate(x, y); g.strokeStyle = ink(); g.lineWidth = s * 0.05;
  g.fillStyle = "#3d7fd6"; g.beginPath(); g.moveTo(0, -s * 0.55); g.bezierCurveTo(s * 0.45, -s * 0.15, s * 0.42, s * 0.4, 0, s * 0.45); g.bezierCurveTo(-s * 0.42, s * 0.4, -s * 0.45, -s * 0.05, -s * 0.08, -s * 0.2); g.bezierCurveTo(-s * 0.05, -s * 0.32, 0, -s * 0.42, 0, -s * 0.55); g.fill(); g.stroke();
  g.fillStyle = "#a8d4ff"; g.beginPath(); g.moveTo(0, -s * 0.05); g.bezierCurveTo(s * 0.2, s * 0.12, s * 0.2, s * 0.38, 0, s * 0.38); g.bezierCurveTo(-s * 0.2, s * 0.38, -s * 0.2, s * 0.15, 0, -s * 0.05); g.fill();
  g.restore();
}
function solar(g, x, y, s) {
  g.save(); g.translate(x, y); g.strokeStyle = ink(); g.lineWidth = s * 0.04;
  g.fillStyle = "#f4b62e"; g.beginPath(); g.arc(s * 0.38, -s * 0.38, s * 0.16, 0, TAU); g.fill();
  g.strokeStyle = "rgba(244,182,46,.9)"; g.lineWidth = s * 0.05; for (let k = 0; k < 8; k++) { const a = k * TAU / 8; g.beginPath(); g.moveTo(s * 0.38 + Math.cos(a) * s * 0.22, -s * 0.38 + Math.sin(a) * s * 0.22); g.lineTo(s * 0.38 + Math.cos(a) * s * 0.3, -s * 0.38 + Math.sin(a) * s * 0.3); g.stroke(); }
  g.strokeStyle = ink(); g.lineWidth = s * 0.04;
  g.fillStyle = "#2c4f8c"; g.beginPath(); g.moveTo(-s * 0.55, s * 0.25); g.lineTo(-s * 0.3, -s * 0.15); g.lineTo(s * 0.35, -s * 0.15); g.lineTo(s * 0.15, s * 0.25); g.closePath(); g.fill(); g.stroke();
  g.strokeStyle = "rgba(200,220,255,.7)"; g.lineWidth = s * 0.025; g.beginPath();
  for (let k = 1; k < 4; k++) { const t = k / 4; g.moveTo(-s * 0.55 + t * s * 0.7, s * 0.25); g.lineTo(-s * 0.3 + t * s * 0.65, -s * 0.15); }
  g.moveTo(-s * 0.43, s * 0.05); g.lineTo(s * 0.25, s * 0.05); g.stroke();
  g.strokeStyle = ink(); g.lineWidth = s * 0.05; g.beginPath(); g.moveTo(-s * 0.1, s * 0.25); g.lineTo(-s * 0.1, s * 0.45); g.stroke();
  g.restore();
}
function wind(g, x, y, s, spin = 0) {
  g.save(); g.translate(x, y); g.strokeStyle = ink(); g.lineWidth = s * 0.05;
  g.fillStyle = "#eef2f5"; g.beginPath(); g.moveTo(-s * 0.05, s * 0.55); g.lineTo(-s * 0.025, -s * 0.2); g.lineTo(s * 0.025, -s * 0.2); g.lineTo(s * 0.05, s * 0.55); g.closePath(); g.fill(); g.stroke();
  g.translate(0, -s * 0.22);
  for (let k = 0; k < 3; k++) {
    g.save(); g.rotate(spin + k * TAU / 3);
    g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(s * 0.1, -s * 0.2, 0, -s * 0.5); g.quadraticCurveTo(-s * 0.05, -s * 0.2, 0, 0); g.fill(); g.stroke();
    g.restore();
  }
  g.fillStyle = ink(); g.beginPath(); g.arc(0, 0, s * 0.05, 0, TAU); g.fill();
  g.restore();
}
function coins(g, x, y, s) {
  g.save(); g.translate(x, y); g.strokeStyle = ink(); g.lineWidth = s * 0.05;
  for (let k = 0; k < 4; k++) { g.fillStyle = k % 2 ? "#e0b640" : "#f0c95a"; g.beginPath(); g.ellipse(-s * 0.15, s * 0.3 - k * s * 0.14, s * 0.32, s * 0.11, 0, 0, TAU); g.fill(); g.stroke(); }
  for (let k = 0; k < 2; k++) { g.fillStyle = "#f0c95a"; g.beginPath(); g.ellipse(s * 0.3, s * 0.3 - k * s * 0.14, s * 0.28, s * 0.1, 0, 0, TAU); g.fill(); g.stroke(); }
  g.restore();
}
function vault(g, x, y, s) {
  g.save(); g.translate(x, y); g.strokeStyle = ink(); g.lineWidth = s * 0.05;
  g.fillStyle = "#8d99a6"; g.beginPath(); g.roundRect(-s * 0.48, -s * 0.42, s * 0.96, s * 0.8, s * 0.08); g.fill(); g.stroke();
  g.fillStyle = "#b8c2cc"; g.beginPath(); g.arc(0, -s * 0.02, s * 0.26, 0, TAU); g.fill(); g.stroke();
  g.lineWidth = s * 0.04; for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + 0.4; g.beginPath(); g.moveTo(0, -s * 0.02); g.lineTo(Math.cos(a) * s * 0.2, -s * 0.02 + Math.sin(a) * s * 0.2); g.stroke(); }
  g.fillStyle = ink(); g.fillRect(-s * 0.4, s * 0.38, s * 0.14, s * 0.08); g.fillRect(s * 0.26, s * 0.38, s * 0.14, s * 0.08);
  g.restore();
}
function magnifier(g, x, y, s) {
  g.save(); g.translate(x, y); g.strokeStyle = ink(); g.lineCap = "round";
  g.lineWidth = s * 0.14; g.beginPath(); g.moveTo(s * 0.18, s * 0.18); g.lineTo(s * 0.48, s * 0.48); g.stroke();
  g.fillStyle = "rgba(190,225,245,.85)"; g.lineWidth = s * 0.08; g.beginPath(); g.arc(-s * 0.08, -s * 0.08, s * 0.34, 0, TAU); g.fill(); g.stroke();
  g.fillStyle = "#c62f25"; g.font = "700 " + (s * 0.42).toFixed(3) + "px " + SERIF; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("€", -s * 0.08, -s * 0.06);
  g.restore();
}
function chartUp(g, x, y, s) {
  g.save(); g.translate(x, y); g.strokeStyle = ink(0.8); g.lineWidth = s * 0.04;
  g.beginPath(); g.moveTo(-s * 0.55, -s * 0.5); g.lineTo(-s * 0.55, s * 0.45); g.lineTo(s * 0.55, s * 0.45); g.stroke();
  g.fillStyle = "rgba(47,154,72,.25)"; g.beginPath(); g.moveTo(-s * 0.5, s * 0.45); g.lineTo(-s * 0.5, s * 0.2); g.lineTo(-s * 0.2, s * 0.05); g.lineTo(0, s * 0.2); g.lineTo(s * 0.45, -s * 0.35); g.lineTo(s * 0.45, s * 0.45); g.closePath(); g.fill();
  g.strokeStyle = "#2f9a48"; g.lineWidth = s * 0.08; g.lineJoin = "round"; g.beginPath(); g.moveTo(-s * 0.5, s * 0.2); g.lineTo(-s * 0.2, s * 0.05); g.lineTo(0, s * 0.2); g.lineTo(s * 0.45, -s * 0.35); g.stroke();
  g.fillStyle = "#2f9a48"; g.beginPath(); g.moveTo(s * 0.55, -s * 0.47); g.lineTo(s * 0.28, -s * 0.4); g.lineTo(s * 0.5, -s * 0.2); g.closePath(); g.fill();
  g.restore();
}
function cell(g, x, y, s) {
  g.save(); g.translate(x, y); g.strokeStyle = ink(); g.lineWidth = s * 0.05;
  g.fillStyle = "#5d6b7a"; g.beginPath(); g.roundRect(-s * 0.5, -s * 0.5, s, s, s * 0.06); g.fill(); g.stroke();
  g.fillStyle = "#f4f1e7"; g.fillRect(-s * 0.38, -s * 0.38, s * 0.76, s * 0.76);
  g.lineWidth = s * 0.07; for (let k = 1; k < 5; k++) { const xx = -s * 0.38 + s * 0.76 * k / 5; g.beginPath(); g.moveTo(xx, -s * 0.38); g.lineTo(xx, s * 0.38); g.stroke(); }
  g.restore();
}
export function plantIcon(g, kind, x, y, s, spin = 0) {
  if (kind === "kohle") factory(g, x, y, s);
  else if (kind === "gas") flame(g, x, y, s);
  else if (kind === "solar") solar(g, x, y, s);
  else wind(g, x, y, s, spin);
}

// ---------------------------------------------------------------------
// Statisches Brett
// ---------------------------------------------------------------------
const cache = new Map();
function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function boardStatic(u, opts) {
  const key = u + ":" + opts.salary + ":" + opts.income + ":" + opts.wealthTax;
  if (cache.has(key)) return cache.get(key);
  const S = Math.round(B * u), cv = document.createElement("canvas"); cv.width = S; cv.height = S;
  const g = cv.getContext("2d"), R = rng(11);
  g.scale(u, u);
  const bg = g.createLinearGradient(0, 0, B, B); bg.addColorStop(0, "#dfe6ee"); bg.addColorStop(1, "#cfd8e3");
  g.fillStyle = bg; g.fillRect(0, 0, B, B);
  g.fillStyle = "rgba(60,80,110,.05)"; for (let k = 0; k < 900; k++) { const x = R() * B, y = R() * B; g.fillRect(x, y, 0.03 + R() * 0.05, 0.03 + R() * 0.05); }
  for (let i = 0; i < 40; i++) {
    const r = cellRect(i), f = FIELDS[i];
    const cg = g.createLinearGradient(r.x, r.y, r.x + r.w, r.y + r.h); cg.addColorStop(0, "#fbfaf5"); cg.addColorStop(1, "#eeece4");
    g.fillStyle = cg; g.fillRect(r.x, r.y, r.w, r.h);
    if (f.t === "company") {
      const b = barRect(i), col = SECTORS[f.group].color;
      const bgd = g.createLinearGradient(b.x, b.y, b.x + b.w, b.y + b.h); bgd.addColorStop(0, shade(col, 1.12)); bgd.addColorStop(1, shade(col, 0.88));
      g.fillStyle = bgd; g.fillRect(b.x, b.y, b.w, b.h);
      g.strokeStyle = ink(0.8); g.lineWidth = 0.02; g.strokeRect(b.x, b.y, b.w, b.h);
    }
    fieldContent(g, i, opts);
    g.strokeStyle = ink(0.85); g.lineWidth = 0.025; g.strokeRect(r.x, r.y, r.w, r.h);
  }
  g.strokeStyle = ink(); g.lineWidth = 0.05; g.strokeRect(0.025, 0.025, B - 0.05, B - 0.05); g.strokeRect(C, C, B - 2 * C, B - 2 * C);
  centerStatic(g);
  const out = { cv, u };
  cache.set(key, out);
  return out;
}
function fieldContent(g, i, opts) {
  const f = FIELDS[i], b = bodyRect(i), cx = b.x + b.w / 2, cy = b.y + b.h / 2, horiz = b.w > b.h;
  g.save(); g.fillStyle = ink(); g.textAlign = "center"; g.textBaseline = "middle";
  const name = (text, y, maxW, size = 0.15) => {
    g.font = "700 " + size + "px " + SERIF;
    const lines = wrapText(g, text.toUpperCase(), maxW);
    lines.forEach((l, k) => { fitFont(g, l, maxW, size); g.fillText(l, cx, y + k * size * 1.12); });
    return lines.length;
  };
  const small = (t, y, size = 0.12) => { g.font = "600 " + size + "px " + SERIF; g.fillStyle = ink(0.9); fitFont(g, t, b.w - 0.1, size, "600"); g.fillText(t, cx, y); g.fillStyle = ink(); };
  const price = (p, y) => small(p + " €", y, 0.14);
  switch (f.t) {
    case "company": {
      const X = SECTORS[f.group];
      if (horiz) { name(f.name, b.y + 0.22, b.w - 0.5, 0.14); emoji(g, X.icon, b.x + 0.26, cy + 0.12, 0.24); price(f.price, b.y + b.h - 0.2); }
      else { const n = name(f.name, b.y + 0.2, b.w - 0.1, 0.14); emoji(g, X.icon, cx, n > 1 ? cy + 0.18 : cy + 0.06, 0.26); price(f.price, b.y + b.h - 0.16); }
      break;
    }
    case "plant":
      name(f.name, b.y + 0.2, b.w - 0.1, 0.12);
      if (f.plant !== "wind") plantIcon(g, f.plant, cx, cy + 0.12, horiz ? 0.3 : 0.36);   // Windräder drehen sich (dynamisch)
      price(f.price, b.y + b.h - 0.15);
      break;
    case "util":
      name(f.name, b.y + 0.2, b.w - 0.1, 0.12);
      (f.icon === "power" ? bolt : radiator)(g, cx, cy + 0.08, horiz ? 0.3 : 0.36);
      price(f.price, b.y + b.h - 0.15);
      break;
    case "news":
      name("Schlagzeile", b.y + 0.2, b.w - 0.08, 0.12);
      newspaper(g, cx, cy + 0.1, horiz ? 0.34 : 0.42);
      break;
    case "chance":
      name("Zufall", b.y + 0.2, b.w - 0.1, 0.13);
      question(g, cx, cy + (horiz ? 0.14 : 0.1), horiz ? 0.4 : 0.6, "#ef8a1f");
      break;
    case "tax":
      name(f.name, b.y + 0.2, b.w - 0.08, 0.12);
      (f.key === "income" ? coins : vault)(g, cx, cy + 0.08, horiz ? 0.32 : 0.36);
      small(f.key === "income" ? opts.income + " % von Geld+Aktien" : opts.wealthTax + " % vom Vermögen", b.y + b.h - 0.16, 0.1);
      break;
    case "go": {
      g.save(); g.translate(cx, cy); g.rotate(-Math.PI / 4);
      g.font = "700 0.25px " + SERIF; g.fillStyle = "#1f6b8c"; g.fillText("QUARTALS-", 0, -0.32); g.fillText("BEGINN", 0, -0.06);
      g.font = "600 0.11px " + SERIF; g.fillStyle = ink(); g.fillText("Abrechnung & " + opts.salary + " € Gehalt", 0, 0.2); g.fillText("beim Vorbeikommen", 0, 0.34);
      g.restore();
      g.fillStyle = "#1f6b8c"; g.beginPath(); const ay = b.y + b.h - 0.24; g.moveTo(b.x + 0.18, ay); g.lineTo(b.x + 0.48, ay - 0.16); g.lineTo(b.x + 0.48, ay - 0.06); g.lineTo(b.x + 1.35, ay - 0.06); g.lineTo(b.x + 1.35, ay + 0.06); g.lineTo(b.x + 0.48, ay + 0.06); g.lineTo(b.x + 0.48, ay + 0.16); g.closePath(); g.fill();
      break;
    }
    case "jail": {
      const jx = b.x + C * 0.38, jy = b.y, js = C * 0.62;
      g.fillStyle = "#6c7a89"; g.fillRect(jx, jy, js, js);
      g.fillStyle = "#f4f1e7"; g.fillRect(jx + 0.12, jy + 0.12, js - 0.24, js - 0.24);
      g.strokeStyle = ink(); g.lineWidth = 0.03; g.strokeRect(jx, jy, js, js);
      g.lineWidth = 0.035; for (let k = 1; k < 5; k++) { const x = jx + 0.12 + (js - 0.24) * k / 5; g.beginPath(); g.moveTo(x, jy + 0.12); g.lineTo(x, jy + js - 0.12); g.stroke(); }
      g.save(); g.translate(jx + js / 2, jy + js + 0.12); g.font = "700 0.13px " + SERIF; g.fillStyle = ink(); g.fillText("U-HAFT", 0, 0); g.restore();
      g.fillStyle = ink();
      g.save(); g.translate(b.x + 0.16, b.y + C * 0.55); g.rotate(-Math.PI / 2); g.font = "700 0.12px " + SERIF; g.fillText("NUR ZU", 0, 0); g.restore();
      g.font = "700 0.12px " + SERIF; g.fillText("BESUCH", b.x + C * 0.62, b.y + C - 0.13);
      break;
    }
    case "park":
      g.save(); g.translate(cx, cy); g.rotate(-Math.PI / 4);
      g.font = "700 0.19px " + SERIF; g.fillText("BÖRSEN-", 0, -0.5); g.fillText("PARKETT", 0, -0.29);
      chartUp(g, 0, 0.08, 0.42);
      g.font = "600 0.1px " + SERIF; g.fillText("Sonderdividende", 0, 0.48);
      g.restore();
      break;
    case "gotojail":
      g.save(); g.translate(cx, cy); g.rotate(Math.PI / 4);
      g.font = "700 0.17px " + SERIF; g.fillText("STEUER-", 0, -0.5); g.fillText("FAHNDUNG", 0, -0.3);
      magnifier(g, 0, 0.08, 0.42);
      g.font = "600 0.1px " + SERIF; g.fillText("Gehe in U-Haft", 0, 0.5);
      g.restore();
      break;
  }
  g.restore();
}
/** Mitte: Titel-Schild und die Rahmen des Markt-Bildschirms */
function centerStatic(g) {
  const x0 = C, y0 = C, w = B - 2 * C, cx = B / 2;
  const gr = g.createRadialGradient(cx, B / 2, 0.5, cx, B / 2, w * 0.75); gr.addColorStop(0, "#e8edf3"); gr.addColorStop(1, "#ccd5e0");
  g.fillStyle = gr; g.fillRect(x0, y0, w, w);
  g.save(); g.beginPath(); g.rect(x0, y0, w, w); g.clip();
  g.strokeStyle = "rgba(50,70,100,.06)"; g.lineWidth = 0.02; g.beginPath();
  for (let d = 0; d < w; d += 0.3) { g.moveTo(x0 + d, y0); g.lineTo(x0 + d, y0 + w); g.moveTo(x0, y0 + d); g.lineTo(x0 + w, y0 + d); }
  g.stroke(); g.restore();
  // Titel (darüber liegt die Anzeige, wer am Zug ist)
  const tw = 5.4, th = 0.62, ty = 2.76;
  g.save();
  g.fillStyle = "rgba(0,0,0,.25)"; g.beginPath(); g.roundRect(cx - tw / 2 + 0.05, ty - th / 2 + 0.08, tw, th, 0.12); g.fill();
  const pg = g.createLinearGradient(0, ty - th / 2, 0, ty + th / 2); pg.addColorStop(0, "#24426b"); pg.addColorStop(1, "#162b48");
  g.fillStyle = pg; g.beginPath(); g.roundRect(cx - tw / 2, ty - th / 2, tw, th, 0.12); g.fill();
  g.strokeStyle = "#d9b75c"; g.lineWidth = 0.04; g.beginPath(); g.roundRect(cx - tw / 2 + 0.08, ty - th / 2 + 0.08, tw - 0.16, th - 0.16, 0.08); g.stroke();
  g.fillStyle = "#f3e3b0"; g.textAlign = "center"; g.textBaseline = "middle";
  g.font = "700 0.34px " + SERIF; const w1 = g.measureText("MONOPOLY").width + 0.04 * 7;
  g.font = "700 0.2px " + SERIF; const w2 = g.measureText("WIRTSCHAFT").width + 0.06 * 9, gap = 0.22, x1 = cx - (w1 + gap + w2) / 2;
  const left = (word, size, x, y, sp) => { g.font = "700 " + size + "px " + SERIF; g.textAlign = "left"; for (const c of word) { g.fillText(c, x, y); x += g.measureText(c).width + sp; } };
  left("MONOPOLY", 0.34, x1, ty + 0.02, 0.04);
  g.fillStyle = "#d9b75c"; left("WIRTSCHAFT", 0.2, x1 + w1 + gap, ty + 0.03, 0.06);
  g.restore();
  // Rahmen für Kacheln, Kurstafel und Ticker
  const panel = (x, y, w2, h2, r = 0.12) => {
    g.fillStyle = "rgba(0,0,0,.18)"; g.beginPath(); g.roundRect(x + 0.04, y + 0.06, w2, h2, r); g.fill();
    g.fillStyle = "#18222f"; g.beginPath(); g.roundRect(x, y, w2, h2, r); g.fill();
    g.strokeStyle = "rgba(255,255,255,.12)"; g.lineWidth = 0.025; g.stroke();
  };
  for (const t of TILES) panel(t.x, T_Y, t.w, T_H, 0.1);
  panel(P_X, P_Y, P_W, P_H, 0.14);
  panel(P_X, K_Y, P_W, K_H, 0.1);
}
// Maße des Markt-Bildschirms
const P_X = C + 0.42, P_W = B - 2 * C - 0.84;
const T_Y = 3.2, T_H = 1.2, T_GAP = 0.12;
const TILES = Array.from({ length: 6 }, (_, k) => { const w = (P_W - 5 * T_GAP) / 6; return { x: P_X + k * (w + T_GAP), w }; });
const P_Y = 4.52, ROW = 0.43, P_H = 0.16 + 8 * ROW;
const K_Y = P_Y + P_H + 0.14, K_H = 0.42;

// ---------------------------------------------------------------------
// Ausbaustufen und Konzernzentrale
// ---------------------------------------------------------------------
function office(g, x, y, s) {
  g.fillStyle = "#4f6f93"; g.strokeStyle = "#1b2a3c"; g.lineWidth = s * 0.08;
  g.beginPath(); g.rect(x - s * 0.32, y - s * 0.42, s * 0.64, s * 0.84); g.fill(); g.stroke();
  g.fillStyle = "#cfe3f7"; for (const dy of [-0.26, -0.02, 0.22]) for (const dx of [-0.16, 0.08]) g.fillRect(x + dx * s - s * 0.04, y + dy * s - s * 0.06, s * 0.14, s * 0.1);
}
function tower(g, x, y, s) {
  g.fillStyle = "#c9972d"; g.strokeStyle = "#4a3410"; g.lineWidth = s * 0.07;
  g.beginPath(); g.moveTo(x - s * 0.8, y + s * 0.42); g.lineTo(x - s * 0.8, y - s * 0.05); g.lineTo(x - s * 0.3, y - s * 0.05); g.lineTo(x - s * 0.3, y - s * 0.42); g.lineTo(x + s * 0.3, y - s * 0.42); g.lineTo(x + s * 0.3, y - s * 0.05); g.lineTo(x + s * 0.8, y - s * 0.05); g.lineTo(x + s * 0.8, y + s * 0.42); g.closePath(); g.fill(); g.stroke();
  g.fillStyle = "#fff1c4"; for (const dx of [-0.6, -0.15, 0.1, 0.55]) g.fillRect(x + dx * s - s * 0.06, y + s * 0.08, s * 0.12, s * 0.12);
  g.fillRect(x - s * 0.06, y - s * 0.3, s * 0.12, s * 0.12);
}

// ---------------------------------------------------------------------
// Kamera-Hilfen und Kartenstapel
// ---------------------------------------------------------------------
function deckArt(g, x, y, w, h, a, kind, n) {
  g.save(); g.translate(x, y); g.rotate(a);
  const col = kind === "chance" ? "#ef8a1f" : "#2b6fb5";
  for (let k = Math.min(4, Math.ceil(n / 4)); k >= 1; k--) { g.fillStyle = "rgba(0,0,0,.18)"; g.beginPath(); g.roundRect(-w / 2 + k * 0.035, -h / 2 + k * 0.035, w, h, 0.08); g.fill(); }
  g.fillStyle = shade(col, 1.05); g.beginPath(); g.roundRect(-w / 2, -h / 2, w, h, 0.08); g.fill();
  g.strokeStyle = "rgba(255,255,255,.8)"; g.lineWidth = 0.04; g.beginPath(); g.roundRect(-w / 2 + 0.08, -h / 2 + 0.08, w - 0.16, h - 0.16, 0.05); g.stroke();
  g.strokeStyle = "rgba(0,0,0,.4)"; g.lineWidth = 0.02; g.beginPath(); g.roundRect(-w / 2, -h / 2, w, h, 0.08); g.stroke();
  if (kind === "chance") question(g, 0, -0.07, 0.5, "#fff4dc"); else newspaper(g, 0, -0.08, 0.5);
  g.fillStyle = "#fff"; g.textAlign = "center"; g.textBaseline = "middle"; g.font = "700 0.15px " + SERIF;
  g.fillText(kind === "chance" ? "ZUFALL" : "SCHLAGZEILE", 0, h / 2 - 0.18);
  g.restore();
}
const nf = new Intl.NumberFormat("de-DE");
const pctS = v => (v > 0 ? "+" : v < 0 ? "−" : "±") + Math.abs(Math.round(v * 10) / 10).toLocaleString("de-DE") + " %";
function spark(g, x, y, w, h, arr, col, fill) {
  if (!arr || arr.length < 2) return;
  const lo = Math.min(...arr), hi = Math.max(...arr), span = Math.max(1e-6, hi - lo);
  const X = k => x + w * k / (arr.length - 1), Y = v => y + h - (v - lo) / span * h;
  if (fill) { g.fillStyle = fill; g.beginPath(); g.moveTo(X(0), y + h); arr.forEach((v, k) => g.lineTo(X(k), Y(v))); g.lineTo(X(arr.length - 1), y + h); g.closePath(); g.fill(); }
  g.strokeStyle = col; g.lineWidth = 0.035; g.lineJoin = "round"; g.beginPath(); arr.forEach((v, k) => k ? g.lineTo(X(k), Y(v)) : g.moveTo(X(k), Y(v))); g.stroke();
}
/** Markt-Bildschirm in der Mitte (dynamisch) */
function marketScreen(g, G, opts) {
  const M = G.market, R = G.rules, t = opts.t || 0;
  g.save(); g.textBaseline = "middle";
  // Kacheln
  const tile = (k, label, value, sub, col) => {
    const T = TILES[k], x = T.x + T.w / 2;
    g.textAlign = "center"; g.fillStyle = "rgba(200,214,230,.75)"; fitFont(g, label.toUpperCase(), T.w - 0.14, 0.13, "700", SANS); g.fillText(label.toUpperCase(), x, T_Y + 0.2);
    g.fillStyle = col || "#fff"; fitFont(g, value, T.w - 0.16, 0.34, "800", SANS); g.fillText(value, x, T_Y + 0.6);
    if (sub) { g.fillStyle = "rgba(200,214,230,.8)"; fitFont(g, sub, T.w - 0.14, 0.13, "600", SANS); g.fillText(sub, x, T_Y + 0.98); }
  };
  const cy = CYCLE[M.cycle];
  // Konjunktur als Tacho
  {
    const T = TILES[1], x = T.x + T.w / 2, y = T_Y + 0.78, r = 0.4;
    g.textAlign = "center"; g.fillStyle = "rgba(200,214,230,.75)"; fitFont(g, "KONJUNKTUR", T.w - 0.14, 0.13, "700", SANS); g.fillText("KONJUNKTUR", x, T_Y + 0.2);
    for (let k = 0; k < 4; k++) {
      g.strokeStyle = CYCLE[k].color; g.globalAlpha = k === M.cycle ? 1 : 0.4; g.lineWidth = 0.12;
      g.beginPath(); g.arc(x, y, r, Math.PI + k * Math.PI / 4 + 0.03, Math.PI + (k + 1) * Math.PI / 4 - 0.03); g.stroke();
    }
    g.globalAlpha = 1;
    const target = Math.PI + (M.cycle + 0.5) * Math.PI / 4, a = target + Math.sin(t / 400) * 0.03;
    g.strokeStyle = "#fff"; g.lineWidth = 0.05; g.lineCap = "round"; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * r * 0.85, y + Math.sin(a) * r * 0.85); g.stroke();
    g.fillStyle = "#fff"; g.beginPath(); g.arc(x, y, 0.06, 0, TAU); g.fill();
    g.fillStyle = cy.color; fitFont(g, cy.name, T.w - 0.16, 0.17, "800", SANS); g.fillText(cy.name, x, T_Y + 1.03);
  }
  const S = SEASONS[M.season];
  const rounds = R.endMode === "rounds";
  tile(0, "Runde", String(Math.min(G.round, rounds ? R.endRounds : G.round)), rounds ? "von " + R.endRounds : "bis zur Pleite");
  tile(2, "Jahreszeit", S.name, "Heizen ×" + String(S.heat).replace(".", ","));
  tile(3, "Leitzins", String(M.rate).replace(".", ",") + " %", "Kredit " + String(M.rate + R.loanSpread).replace(".", ",") + " %");
  {
    const T = TILES[4], e = Math.round(M.energy), prev = M.ehist.length > 1 ? M.ehist[M.ehist.length - 2] : e;
    tile(4, "Energie", nf.format(e), null, e > 140 ? "#ff8a7a" : e < 85 ? "#8fe39a" : "#fff");
    spark(g, T.x + 0.14, T_Y + 0.86, T.w - 0.28, 0.22, M.ehist, e >= prev ? "#ffb36b" : "#8fe39a");
  }
  tile(5, "CO₂-Preis", nf.format(M.co2) + " €", "je Einheit");
  // Kurstafel
  SECTOR_ORDER.forEach((s, k) => {
    const X = SECTORS[s], y = P_Y + 0.08 + k * ROW, my = y + ROW / 2, h = M.hist[s], ch = h.length > 1 ? (h[h.length - 1] / h[h.length - 2] - 1) * 100 : 0;
    if (k % 2) { g.fillStyle = "rgba(255,255,255,.04)"; g.fillRect(P_X + 0.06, y, P_W - 0.12, ROW); }
    g.fillStyle = X.color; g.beginPath(); g.roundRect(P_X + 0.14, y + 0.07, 0.1, ROW - 0.14, 0.03); g.fill();
    emoji(g, X.icon, P_X + 0.48, my, 0.24);
    g.textAlign = "left"; g.fillStyle = "#eef3f8"; fitFont(g, X.name, 1.45, 0.21, "700", SANS); g.fillText(X.name, P_X + 0.8, my);
    const up = ch >= 0, col = up ? "#58d27a" : "#ff6f61";
    spark(g, P_X + 2.45, y + 0.08, 2.85, ROW - 0.16, h, col, up ? "rgba(88,210,122,.12)" : "rgba(255,111,97,.12)");
    g.textAlign = "right"; g.fillStyle = "#fff"; g.font = "800 0.22px " + SANS; g.fillText(nf.format(sharePrice(G, s)) + " €", P_X + 6.55, my);
    g.fillStyle = col; g.font = "700 0.19px " + SANS; g.fillText(pctS(ch), P_X + P_W - 0.18, my);
    if (opts.flash && opts.flash[s]) {
      const a = opts.flash[s]; g.fillStyle = (opts.flash[s + ":up"] ? "rgba(88,210,122," : "rgba(255,111,97,") + (0.22 * a) + ")"; g.fillRect(P_X + 0.06, y, P_W - 0.12, ROW);
    }
  });
  // Ticker mit der letzten Schlagzeile
  const last = M.news[0] && CARD_BY_ID[M.news[0]];
  g.save(); g.beginPath(); g.roundRect(P_X, K_Y, P_W, K_H, 0.1); g.clip();
  g.textAlign = "left"; g.fillStyle = "#ffd36b"; g.font = "800 0.17px " + SANS; g.fillText("NEWS", P_X + 0.16, K_Y + K_H / 2);
  g.fillStyle = "#e6edf5"; const txt = last ? last.text : "Ruhiger Handelstag – noch keine Schlagzeilen.";
  fitFont(g, txt, P_W - 1.0, 0.17, "600", SANS); g.fillText(txt, P_X + 0.82, K_Y + K_H / 2);
  g.restore();
  g.restore();
}

/** Aktienkurs wie in der Engine: Marktstimmung × Substanz (Ausbau, ganze Branche in einer Hand) */
function sharePrice(G, s) {
  const ids = FIELDS.map((f, i) => f.group === s ? i : -1).filter(i => i >= 0), HA = G.rules.hotelAfter;
  const lv = ids.reduce((n, i) => { const k = G.houses[i] || 0; return n + (k > HA ? HA + 1 : k); }, 0), o = G.owner[ids[0]];
  return Math.max(1, Math.round(G.market.idx[s] * (1 + 0.04 * lv + (o != null && ids.every(i => G.owner[i] === o) ? 0.1 : 0))));
}
/**
 * Brett zeichnen. opts: { G, cam, t, hover, sel, hl, tokens: {p: {x,y,lift}}, dice: {d:[a,b], roll:0..1}, active, flash, dpr }
 */
export function drawBoard(g, w, h, opts) {
  const { G, cam } = opts, z = cam.z, R = G.rules;
  g.clearRect(0, 0, w, h);
  g.fillStyle = "#1c2633"; g.fillRect(0, 0, w, h);
  const want = z * (opts.dpr || 1), u = want <= 40 ? 40 : want <= 70 ? 70 : want <= 110 ? 110 : 160;
  const bg = boardStatic(u, { salary: R.salary, income: R.incomeTax, wealthTax: R.wealthTax });
  const [sx, sy] = toScreen(cam, w, h, 0, 0);
  g.save(); g.shadowColor = "rgba(0,0,0,.5)"; g.shadowBlur = 18; g.fillStyle = "#000"; g.fillRect(sx, sy, B * z, B * z); g.restore();
  g.drawImage(bg.cv, sx, sy, B * z, B * z);
  g.save(); g.translate(sx, sy); g.scale(z, z);
  marketScreen(g, G, opts);
  // Kartenstapel und Würfel unten in der Mitte
  const by = K_Y + K_H + 0.88;
  deckArt(g, C + 1.15, by, 1.45, 0.95, -0.12, "news", G.decks.news.length);
  deckArt(g, C + 2.85, by, 1.45, 0.95, 0.1, "chance", G.decks.chance.length);
  if (opts.dice && opts.dice.d) {
    // Würfel über den Zoom-Knöpfen (unten rechts) halten
    const d = opts.dice.d, k = opts.dice.roll || 0, cx = B / 2 + 0.05, dy = K_Y + K_H + 0.55, s = 0.64;
    const wob = k > 0 ? Math.sin(k * 20) * (1 - k) : 0;
    if (d.length === 1) dieArt(g, cx, dy + wob * 0.2, s, k > 0 && k < 0.85 ? 1 + Math.floor((k * 37) % 6) : d[0], wob * 0.8);
    else {
      dieArt(g, cx - 0.44, dy - 0.03 + wob * 0.2, s, k > 0 && k < 0.85 ? 1 + Math.floor((k * 37) % 6) : d[0], wob * 0.8 - 0.1);
      dieArt(g, cx + 0.44, dy + 0.03 - wob * 0.2, s, k > 0 && k < 0.85 ? 1 + Math.floor((k * 53) % 6) : d[1], -wob * 0.8 + 0.12);
    }
  }
  // Windräder drehen sich
  const t = opts.t || 0;
  for (let i = 0; i < 40; i++) if (FIELDS[i].plant === "wind") {
    const b = bodyRect(i), cx = b.x + b.w / 2, cy = b.y + b.h / 2, horiz = b.w > b.h, s = horiz ? 0.3 : 0.36;
    wind(g, cx, cy + 0.12, s, t / 900);
  }
  // Besitz, Hypotheken, Ausbau
  for (let i = 0; i < 40; i++) {
    const f = FIELDS[i]; if (!f.price) continue;
    const r = cellRect(i), o = G.owner[i];
    if (o != null) {
      const col = G.players[o].color, th = 0.12;
      g.fillStyle = col;
      switch (r.side) {
        case "b": g.fillRect(r.x + 0.05, r.y + r.h - th, r.w - 0.1, th); break;
        case "t": g.fillRect(r.x + 0.05, r.y, r.w - 0.1, th); break;
        case "l": g.fillRect(r.x, r.y + 0.05, th, r.h - 0.1); break;
        case "r": g.fillRect(r.x + r.w - th, r.y + 0.05, th, r.h - 0.1); break;
      }
      if (G.mortgaged[i]) {
        g.save(); g.beginPath(); g.rect(r.x, r.y, r.w, r.h); g.clip();
        g.fillStyle = "rgba(40,50,60,.28)"; g.fillRect(r.x, r.y, r.w, r.h);
        g.strokeStyle = "rgba(160,30,20,.55)"; g.lineWidth = 0.05;
        g.beginPath(); for (let d = -2; d < 3; d += 0.32) { g.moveTo(r.x + d, r.y); g.lineTo(r.x + d + r.h, r.y + r.h); } g.stroke();
        g.restore();
      }
    }
    const n = G.houses[i] || 0;
    if (n) {
      const b = barRect(i), horiz = b.w > b.h;
      if (n > R.hotelAfter) tower(g, b.x + b.w / 2, b.y + b.h / 2, horiz ? 0.3 : 0.26);
      else for (let k = 0; k < n; k++) {
        const tt = (k + 0.5) / 4;
        horiz ? office(g, b.x + 0.12 + tt * (b.w - 0.24), b.y + b.h / 2, 0.26) : office(g, b.x + b.w / 2, b.y + 0.12 + tt * (b.h - 0.24), 0.26);
      }
    }
  }
  const outline = (i, col, lw) => { const r = cellRect(i); g.strokeStyle = col; g.lineWidth = lw; g.strokeRect(r.x + lw / 2, r.y + lw / 2, r.w - lw, r.h - lw); };
  if (opts.hl) for (const i of opts.hl) outline(i, "rgba(255,200,40,.95)", 0.07);
  if (opts.hover != null) outline(opts.hover, "rgba(40,120,220,.85)", 0.05);
  if (opts.sel != null) { const pulse = 0.5 + 0.5 * Math.sin(t / 180); outline(opts.sel, "rgba(255,170,20," + (0.6 + pulse * 0.4) + ")", 0.08); }
  // Spielfiguren
  const byCell = {};
  G.players.forEach((P, p) => { if (P.bankrupt) return; const key = P.pos + (P.jail ? "j" : ""); (byCell[key] = byCell[key] || []).push(p); });
  const list = [];
  for (const ps of Object.values(byCell)) ps.forEach((p, k) => {
    const P = G.players[p], ov = opts.tokens && opts.tokens[p];
    const [x, y] = ov ? [ov.x, ov.y] : tokenSpot(P.pos, k, ps.length, P.jail);
    list.push({ p, x, y, lift: ov ? ov.lift || 0 : 0 });
  });
  list.sort((a, b) => a.y - b.y);
  for (const tk of list) { const P = G.players[tk.p]; tokenArt(g, tk.x, tk.y, 0.23, P.color, P.token, tk.lift, opts.active === tk.p); }
  g.restore();
}
/** Markt-Bereich der Mitte (Brett-Einheiten) – zum Antippen */
export const MARKET_RECT = { x: P_X, y: T_Y, w: P_W, h: K_Y + K_H - T_Y };
export { PLANTS };
