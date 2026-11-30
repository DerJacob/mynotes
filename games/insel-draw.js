// =====================================================================
// Inselsiedler – Zeichnen des Spielbretts (Canvas). Alles selbst gezeichnet, keine Bilder.
// Wird vom Spiel, der Vorschau und dem Karteneditor benutzt.
// =====================================================================
import { TERRAIN, RES, RES_NAME, hexXY, vertXY, SQ3, pips, rng } from "./insel-engine.js?v=6";

export const TERRAIN_COLOR = {
  forest: ["#3f8f3a", "#24622a"], hills: ["#d07a45", "#a4512a"], pasture: ["#9ccc58", "#6fa23a"],
  fields: ["#f3cd52", "#d6a427"], mountains: ["#9aa3b0", "#66707e"], desert: ["#ecd8a4", "#cfb67c"],
  gold: ["#f7dc72", "#caa22c"], random: ["#6a7088", "#4b5066"]
};
export const RES_COLOR = { wood: "#2f7d32", brick: "#c9622f", sheep: "#86c043", wheat: "#e6b52b", ore: "#8b95a3" };

// ---------------------------------------------------------------------
// Ansicht
// ---------------------------------------------------------------------
export function boundsOf(positions) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of positions) {
    const [x, y] = hexXY(p.q, p.r);
    x0 = Math.min(x0, x - SQ3 / 2); x1 = Math.max(x1, x + SQ3 / 2);
    y0 = Math.min(y0, y - 1); y1 = Math.max(y1, y + 1);
  }
  if (!isFinite(x0)) return { x0: -3, y0: -3, x1: 3, y1: 3 };
  return { x0, y0, x1, y1 };
}
export function fitView(bd, w, h, margin = 8) {
  const bw = bd.x1 - bd.x0, bh = bd.y1 - bd.y0;
  const s = Math.max(4, Math.min((w - 2 * margin) / bw, (h - 2 * margin) / bh));
  return { s, ox: (w - bw * s) / 2 - bd.x0 * s, oy: (h - bh * s) / 2 - bd.y0 * s };
}
export const toScreen = (vw, x, y) => [x * vw.s + vw.ox, y * vw.s + vw.oy];
export const toWorld = (vw, px, py) => [(px - vw.ox) / vw.s, (py - vw.oy) / vw.s];

/** Bildschirmpunkt → axiale Feldkoordinate */
export function hexAtPoint(vw, px, py) {
  const [x, y] = toWorld(vw, px, py);
  const qf = (SQ3 / 3 * x - y / 3), rf = (2 / 3) * y;
  let q = Math.round(qf), r = Math.round(rf), s = Math.round(-qf - rf);
  const dq = Math.abs(q - qf), dr = Math.abs(r - rf), ds = Math.abs(s - (-qf - rf));
  if (dq > dr && dq > ds) q = -r - s; else if (dr > ds) r = -q - s;
  return { q, r };
}
export function nearestVert(b, vw, px, py, list, max = 0.42) {
  let best = null, bd = Math.max(max * vw.s, 16);
  for (const i of list) { const [x, y] = toScreen(vw, ...vertXY(b.verts[i])); const d = Math.hypot(x - px, y - py); if (d < bd) { bd = d; best = i; } }
  return best;
}
export function nearestEdge(b, vw, px, py, list, max = 0.4) {
  let best = null, bd = Math.max(max * vw.s, 16);
  for (const i of list) {
    const E = b.edges[i];
    const [x1, y1] = toScreen(vw, ...vertXY(b.verts[E.a])), [x2, y2] = toScreen(vw, ...vertXY(b.verts[E.b]));
    const d = Math.hypot((x1 + x2) / 2 - px, (y1 + y2) / 2 - py);
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}

// ---------------------------------------------------------------------
// Bausteine
// ---------------------------------------------------------------------
function hexPath(g, cx, cy, s) {
  g.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = Math.PI / 180 * (60 * i - 30);
    const x = cx + s * Math.cos(a), y = cy + s * Math.sin(a);
    i ? g.lineTo(x, y) : g.moveTo(x, y);
  }
  g.closePath();
}

function decorate(g, t, cx, cy, s, seed) {
  const R = rng(seed);
  const spots = [];
  const n = t === "forest" ? 7 : t === "mountains" ? 3 : t === "fields" ? 0 : t === "pasture" ? 6 : t === "hills" ? 4 : 3;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + R() * 0.7, d = 0.5 + R() * 0.22;
    spots.push([cx + Math.cos(a) * d * s, cy + Math.sin(a) * d * s * 0.92]);
  }
  spots.sort((a, b) => a[1] - b[1]);
  g.save();
  hexPath(g, cx, cy, s * 0.94); g.clip();
  if (t === "forest") {
    for (const [x, y] of spots) {
      const k = s * (0.13 + R() * 0.05);
      g.fillStyle = "#5a3b1e"; g.fillRect(x - k * 0.12, y + k * 0.6, k * 0.24, k * 0.45);
      g.fillStyle = R() < 0.5 ? "#1e5a24" : "#27712b";
      g.beginPath(); g.moveTo(x, y - k * 1.1); g.lineTo(x + k * 0.7, y + k * 0.7); g.lineTo(x - k * 0.7, y + k * 0.7); g.closePath(); g.fill();
      g.fillStyle = "rgba(255,255,255,.12)";
      g.beginPath(); g.moveTo(x, y - k * 1.1); g.lineTo(x + k * 0.1, y + k * 0.6); g.lineTo(x - k * 0.7, y + k * 0.7); g.closePath(); g.fill();
    }
  } else if (t === "hills") {
    for (const [x, y] of spots) {
      const w = s * 0.2, hh = s * 0.11;
      g.fillStyle = "#a2482a"; g.beginPath(); g.ellipse(x, y + hh * 0.4, w, hh, 0, Math.PI, 0); g.fill();
      g.fillStyle = "#e08b55";
      for (let i = 0; i < 3; i++) g.fillRect(x - w * 0.6 + i * w * 0.42, y - hh * 0.2 + (i % 2) * 2, w * 0.36, hh * 0.45);
    }
  } else if (t === "pasture") {
    for (let i = 0; i < spots.length; i++) {
      const [x, y] = spots[i];
      if (i % 3 === 0) {
        const k = s * 0.085;
        g.fillStyle = "#fbfbf7"; g.beginPath(); g.ellipse(x, y, k * 1.3, k, 0, 0, Math.PI * 2); g.fill();
        g.fillStyle = "#3b3b3b"; g.beginPath(); g.ellipse(x + k * 1.25, y - k * 0.2, k * 0.45, k * 0.38, 0, 0, Math.PI * 2); g.fill();
      } else {
        g.strokeStyle = "#5f9230"; g.lineWidth = Math.max(1, s * 0.02);
        g.beginPath(); for (let j = -1; j <= 1; j++) { g.moveTo(x + j * s * 0.03, y + s * 0.04); g.lineTo(x + j * s * 0.05, y - s * 0.05); } g.stroke();
      }
    }
  } else if (t === "fields") {
    g.strokeStyle = "rgba(160,110,10,.55)"; g.lineWidth = Math.max(1, s * 0.035);
    for (let i = -5; i <= 5; i++) {
      g.beginPath(); g.moveTo(cx - s, cy + i * s * 0.2 - s * 0.4); g.lineTo(cx + s, cy + i * s * 0.2 + s * 0.4); g.stroke();
    }
    g.fillStyle = "rgba(255,240,170,.35)";
    for (let i = 0; i < 14; i++) { const x = cx + (R() - 0.5) * s * 1.5, y = cy + (R() - 0.5) * s * 1.5; g.fillRect(x, y, s * 0.03, s * 0.09); }
  } else if (t === "mountains") {
    for (const [x, y] of spots) {
      const k = s * (0.24 + R() * 0.08);
      g.fillStyle = "#5c6674"; g.beginPath(); g.moveTo(x, y - k); g.lineTo(x + k * 0.9, y + k * 0.5); g.lineTo(x - k * 0.9, y + k * 0.5); g.closePath(); g.fill();
      g.fillStyle = "#7d8796"; g.beginPath(); g.moveTo(x, y - k); g.lineTo(x + k * 0.9, y + k * 0.5); g.lineTo(x + k * 0.1, y + k * 0.5); g.closePath(); g.fill();
      g.fillStyle = "#f4f6f8"; g.beginPath(); g.moveTo(x, y - k); g.lineTo(x + k * 0.3, y - k * 0.5); g.lineTo(x, y - k * 0.6); g.lineTo(x - k * 0.3, y - k * 0.5); g.closePath(); g.fill();
    }
  } else if (t === "desert") {
    g.strokeStyle = "rgba(170,130,60,.5)"; g.lineWidth = Math.max(1, s * 0.03);
    for (const [x, y] of spots) { g.beginPath(); g.arc(x, y + s * 0.12, s * 0.18, Math.PI * 1.15, Math.PI * 1.85); g.stroke(); }
    const [x, y] = spots[0] || [cx, cy];
    g.fillStyle = "#4f8a3a"; g.fillRect(x - s * 0.025, y - s * 0.14, s * 0.05, s * 0.2);
    g.fillRect(x - s * 0.08, y - s * 0.08, s * 0.05, s * 0.025); g.fillRect(x - s * 0.08, y - s * 0.12, s * 0.025, s * 0.05);
  } else if (t === "gold") {
    g.strokeStyle = "#3d8fd1"; g.lineWidth = s * 0.12; g.lineCap = "round";
    g.beginPath(); g.moveTo(cx - s, cy - s * 0.3);
    g.bezierCurveTo(cx - s * 0.3, cy - s * 0.7, cx + s * 0.2, cy + s * 0.6, cx + s, cy + s * 0.2); g.stroke();
    g.fillStyle = "#fff2a8";
    for (const [x, y] of spots) { g.beginPath(); g.arc(x, y, s * 0.05, 0, Math.PI * 2); g.fill(); }
  } else if (t === "random") {
    g.fillStyle = "rgba(255,255,255,.45)"; g.font = "700 " + Math.round(s * 0.7) + "px system-ui, sans-serif";
    g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("?", cx, cy - s * 0.05);
  }
  g.restore();
}

function chip(g, cx, cy, s, n, dim) {
  const r = s * 0.3;
  g.save();
  if (dim) g.globalAlpha = 0.45;
  g.fillStyle = "rgba(0,0,0,.25)"; g.beginPath(); g.arc(cx + 1, cy + 2, r, 0, Math.PI * 2); g.fill();
  g.fillStyle = "#f7eed6"; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
  g.strokeStyle = "#b9a47a"; g.lineWidth = Math.max(1, s * 0.025); g.stroke();
  const red = n === 6 || n === 8;
  g.fillStyle = red ? "#c62828" : "#2b2b2b";
  g.font = "800 " + Math.round(s * (red ? 0.3 : 0.27)) + "px system-ui, sans-serif";
  g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText(String(n), cx, cy - s * 0.035);
  const p = pips(n), dr = Math.max(1, s * 0.022);
  for (let i = 0; i < p; i++) { g.beginPath(); g.arc(cx + (i - (p - 1) / 2) * dr * 2.6, cy + s * 0.16, dr, 0, Math.PI * 2); g.fill(); }
  g.restore();
}

function robberFig(g, cx, cy, s) {
  const k = s * 0.2;
  g.save();
  g.fillStyle = "rgba(0,0,0,.3)"; g.beginPath(); g.ellipse(cx, cy + k * 1.25, k * 0.9, k * 0.3, 0, 0, Math.PI * 2); g.fill();
  const gr = g.createLinearGradient(cx - k, 0, cx + k, 0); gr.addColorStop(0, "#4a4a52"); gr.addColorStop(1, "#1f1f24");
  g.fillStyle = gr;
  g.beginPath(); g.moveTo(cx - k * 0.75, cy + k * 1.2); g.quadraticCurveTo(cx - k * 0.6, cy - k * 0.2, cx, cy - k * 0.35); g.quadraticCurveTo(cx + k * 0.6, cy - k * 0.2, cx + k * 0.75, cy + k * 1.2); g.closePath(); g.fill();
  g.beginPath(); g.arc(cx, cy - k * 0.7, k * 0.45, 0, Math.PI * 2); g.fill();
  g.strokeStyle = "rgba(255,255,255,.35)"; g.lineWidth = 1; g.stroke();
  g.restore();
}

function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const c = [n >> 16, (n >> 8) & 255, n & 255].map(v => Math.max(0, Math.min(255, Math.round(v * f))));
  return "rgb(" + c.join(",") + ")";
}

function house(g, x, y, s, color, city) {
  const k = s * 0.15;
  g.save();
  g.lineJoin = "round";
  g.fillStyle = "rgba(0,0,0,.35)";
  g.beginPath(); g.ellipse(x + 1, y + k * 0.95, (city ? 1.5 : 1) * k, k * 0.35, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = color; g.strokeStyle = shade(color, 0.45); g.lineWidth = Math.max(1.2, s * 0.03);
  g.beginPath();
  if (!city) {
    g.moveTo(x - k, y + k); g.lineTo(x - k, y - k * 0.2); g.lineTo(x, y - k * 1.15); g.lineTo(x + k, y - k * 0.2); g.lineTo(x + k, y + k); g.closePath();
  } else {
    g.moveTo(x - k * 1.6, y + k); g.lineTo(x - k * 1.6, y - k * 0.1); g.lineTo(x - k * 0.8, y - k * 0.9); g.lineTo(x, y - k * 0.1);
    g.lineTo(x, y - k * 0.6); g.lineTo(x + k * 0.5, y - k * 1.3); g.lineTo(x + k * 1.2, y - k * 0.6); g.lineTo(x + k * 1.2, y + k); g.closePath();
  }
  g.fill(); g.stroke();
  g.fillStyle = "rgba(255,255,255,.25)";
  if (!city) g.fillRect(x - k * 0.25, y + k * 0.25, k * 0.5, k * 0.75);
  else { g.fillRect(x - k * 1.1, y + k * 0.25, k * 0.5, k * 0.45); g.fillRect(x + k * 0.35, y - k * 0.2, k * 0.4, k * 0.4); }
  g.restore();
}

function roadLine(g, x1, y1, x2, y2, s, color, ghost) {
  const sx = x1 + (x2 - x1) * 0.17, sy = y1 + (y2 - y1) * 0.17, ex = x2 - (x2 - x1) * 0.17, ey = y2 - (y2 - y1) * 0.17;
  g.save(); g.lineCap = "round";
  if (ghost) g.globalAlpha = 0.55;
  g.strokeStyle = shade(color, 0.4); g.lineWidth = s * 0.15;
  g.beginPath(); g.moveTo(sx, sy); g.lineTo(ex, ey); g.stroke();
  g.strokeStyle = color; g.lineWidth = s * 0.1;
  g.beginPath(); g.moveTo(sx, sy); g.lineTo(ex, ey); g.stroke();
  g.restore();
}

function boat(g, x, y, s, color, opts = {}) {
  const k = s * (opts.big ? 0.22 : 0.17);
  g.save();
  if (opts.ghost) g.globalAlpha = 0.6;
  g.lineJoin = "round";
  g.fillStyle = "rgba(0,0,0,.3)"; g.beginPath(); g.ellipse(x + 1, y + k * 0.85, k * 1.3, k * 0.3, 0, 0, Math.PI * 2); g.fill();
  // Rumpf
  g.fillStyle = color; g.strokeStyle = shade(color === "#111" ? "#666666" : color, 0.4); g.lineWidth = Math.max(1.2, s * 0.025);
  g.beginPath(); g.moveTo(x - k * 1.4, y); g.lineTo(x + k * 1.4, y); g.lineTo(x + k * 0.9, y + k * 0.75); g.lineTo(x - k * 0.9, y + k * 0.75); g.closePath(); g.fill(); g.stroke();
  // Mast und Segel
  g.strokeStyle = "#5a3b1e"; g.lineWidth = Math.max(1, s * 0.02);
  g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - k * 1.9); g.stroke();
  g.fillStyle = opts.sail || "#f6f1e4"; g.strokeStyle = "rgba(0,0,0,.35)"; g.lineWidth = 1;
  g.beginPath(); g.moveTo(x + k * 0.1, y - k * 1.8); g.lineTo(x + k * 1.05, y - k * 0.2); g.lineTo(x + k * 0.1, y - k * 0.2); g.closePath(); g.fill(); g.stroke();
  if (opts.flag) { g.fillStyle = opts.flag; g.fillRect(x - k * 0.6, y - k * 1.9, k * 0.6, k * 0.35); }
  if (opts.skull) { g.fillStyle = "#fff"; g.beginPath(); g.arc(x + k * 0.45, y - k * 0.75, k * 0.18, 0, Math.PI * 2); g.fill(); }
  g.restore();
}

// Aufpoppen neuer Figuren (leicht überschwingend)
function pop(anim, t0) {
  if (!anim || t0 == null) return 1;
  const p = (anim.now - t0) / 380;
  if (p >= 1) return 1;
  if (p <= 0) return 0.01;
  const c1 = 1.70158, c3 = c1 + 1;
  return Math.max(0.01, 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2));
}
const ease = p => p < 0 ? 0 : p > 1 ? 1 : 1 - Math.pow(1 - p, 3);

export function portLabel(type, R) {
  if (type === "any") return (R ? R.portGeneric : 3) + ":1";
  return (R ? R.portSpecial : 2) + ":1";
}

// ---------------------------------------------------------------------
// Ganzes Brett
// ---------------------------------------------------------------------
/**
 * opts: { G (Spielstand), rules, hl: { verts, edges, hexes }, hover: { kind, i }, t (ms für Pulsieren),
 *         grid: [{q,r}] (Editor: leere Felder), hoverHex: {q,r}, ghostColor }
 */
/** Unveränderlicher Teil (Meer, Felder, Häfen, Zahlen) – im Spiel zwischengespeichert, damit nicht jedes Bild alles neu zeichnet */
function drawStatic(g, b, vw, w, h, opts) {
  const G = opts.G, s = vw.s, t = opts.t || 0;
  // Meer
  const sea = g.createLinearGradient(0, 0, 0, h);
  sea.addColorStop(0, "#2a6f9e"); sea.addColorStop(1, "#1b4f78");
  g.fillStyle = sea; g.fillRect(0, 0, w, h);
  g.strokeStyle = "rgba(255,255,255,.06)"; g.lineWidth = 1;
  for (let y = (t / 120) % 22; y < h; y += 22) { g.beginPath(); for (let x = 0; x <= w; x += 16) g.lineTo(x, y + Math.sin((x + y) / 30) * 3); g.stroke(); }

  if (opts.grid) {
    g.strokeStyle = "rgba(255,255,255,.14)"; g.lineWidth = 1;
    for (const p of opts.grid) { const [x, y] = toScreen(vw, ...hexXY(p.q, p.r)); hexPath(g, x, y, s * 0.97); g.stroke(); }
  }
  // Offenes Meer (aus der Karte) etwas heller
  for (const sx of b.sea) {
    if (!sx.explicit) continue;
    const [x, y] = toScreen(vw, ...hexXY(sx.q, sx.r));
    g.fillStyle = "rgba(255,255,255,.07)"; hexPath(g, x, y, s * 0.97); g.fill();
    g.strokeStyle = "rgba(255,255,255,.16)"; g.lineWidth = 1; g.stroke();
  }
  // Küstensaum
  for (const hx of b.hexes) {
    const [x, y] = toScreen(vw, ...hexXY(hx.q, hx.r));
    g.fillStyle = "rgba(236,214,160,.9)"; hexPath(g, x, y, s * 1.06); g.fill();
  }
  // Landfelder
  for (const hx of b.hexes) {
    const [x, y] = toScreen(vw, ...hexXY(hx.q, hx.r));
    const col = TERRAIN_COLOR[hx.t] || TERRAIN_COLOR.random;
    const gr = g.createRadialGradient(x - s * 0.3, y - s * 0.4, s * 0.1, x, y, s * 1.1);
    gr.addColorStop(0, col[0]); gr.addColorStop(1, col[1]);
    g.fillStyle = gr; hexPath(g, x, y, s * 0.98); g.fill();
    g.strokeStyle = "rgba(0,0,0,.25)"; g.lineWidth = Math.max(1, s * 0.03); g.stroke();
    if (s > 14) decorate(g, hx.t, x, y, s, (hx.q * 73856093) ^ (hx.r * 19349663) ^ (hx.t || "").length * 83492791);
  }
  // Häfen
  for (const pt of b.ports) {
    const E = b.edges[pt.e], land = b.hexes[E.hexes[0]];
    const [ax, ay] = toScreen(vw, ...vertXY(b.verts[E.a])), [bx, by] = toScreen(vw, ...vertXY(b.verts[E.b]));
    const [cx, cy] = toScreen(vw, ...hexXY(land.q, land.r));
    const mx = (ax + bx) / 2, my = (ay + by) / 2;
    const px = mx + (mx - cx) * 0.62, py = my + (my - cy) * 0.62;
    g.save(); g.strokeStyle = "#8a6239"; g.lineWidth = Math.max(2, s * 0.06); g.lineCap = "round";
    g.beginPath(); g.moveTo(ax, ay); g.lineTo(px + (ax - px) * 0.2, py + (ay - py) * 0.2); g.moveTo(bx, by); g.lineTo(px + (bx - px) * 0.2, py + (by - py) * 0.2); g.stroke();
    const r = s * 0.27;
    g.fillStyle = pt.type === "any" ? "#f3ead4" : RES_COLOR[pt.type];
    g.beginPath(); g.arc(px, py, r, 0, Math.PI * 2); g.fill();
    g.strokeStyle = "#5b4128"; g.lineWidth = Math.max(1, s * 0.03); g.stroke();
    g.fillStyle = pt.type === "any" ? "#3a2d1c" : "#fff";
    g.textAlign = "center"; g.textBaseline = "middle";
    g.font = "700 " + Math.round(s * 0.17) + "px system-ui, sans-serif";
    g.fillText(portLabel(pt.type, opts.rules), px, py - (pt.type === "any" ? 0 : s * 0.06));
    if (pt.type !== "any") { g.font = "600 " + Math.round(s * 0.11) + "px system-ui, sans-serif"; g.fillText(RES_NAME[pt.type], px, py + s * 0.1); }
    g.restore();
  }
  // Zahlen
  for (const hx of b.hexes) {
    const [x, y] = toScreen(vw, ...hexXY(hx.q, hx.r));
    if (hx.n) chip(g, x, y, s, hx.n, G && G.robber === hx.i);
    else if (opts.showAuto && hx.t !== "desert" && hx.t !== "random") {
      g.fillStyle = "rgba(255,255,255,.75)"; g.beginPath(); g.arc(x, y, s * 0.2, 0, Math.PI * 2); g.fill();
      g.fillStyle = "#555"; g.font = "700 " + Math.round(s * 0.18) + "px system-ui"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("?", x, y);
    }
  }
}

export function drawBoard(g, b, vw, w, h, opts = {}) {
  const G = opts.G, s = vw.s, t = opts.t || 0;
  const C = opts.cache;
  if (C) {
    const dpr = opts.dpr || 1;
    const key = [w, h, dpr, vw.s, vw.ox, vw.oy, G ? G.robber : -1, opts.rules ? opts.rules.portGeneric + "/" + opts.rules.portSpecial : ""].join("|");
    if (C.key !== key || C.b !== b) {
      const cv = C.canvas || (C.canvas = document.createElement("canvas"));
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
      const cg = cv.getContext("2d"); cg.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawStatic(cg, b, vw, w, h, { ...opts, t: 0 });
      C.key = key; C.b = b;
    }
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(C.canvas, 0, 0); g.restore();
  } else drawStatic(g, b, vw, w, h, opts);
  const pulse = 0.5 + 0.5 * Math.sin(t / 220);
  const A = opts.anim;
  // Felder, die gerade Ertrag bringen, leuchten kurz auf
  if (A && A.flash) {
    const p = (A.now - A.flash.t0) / 1100;
    if (p >= 0 && p < 1) for (const hx of b.hexes) {
      if (hx.n !== A.flash.sum || (G && G.robber === hx.i)) continue;
      const [x, y] = toScreen(vw, ...hexXY(hx.q, hx.r));
      g.save(); g.strokeStyle = "rgba(255,236,150," + (1 - p) + ")"; g.lineWidth = 3 + 6 * (1 - p);
      hexPath(g, x, y, s * (0.9 + 0.08 * p)); g.stroke(); g.restore();
    }
  }
  // Markierte Felder (Räuber)
  if (opts.hl && opts.hl.hexes) for (const i of opts.hl.hexes) {
    const hx = b.hexes[i], [x, y] = toScreen(vw, ...hexXY(hx.q, hx.r));
    const hov = opts.hover && opts.hover.kind === "hex" && opts.hover.i === i;
    g.strokeStyle = hov ? "#fff" : "rgba(255,255,255," + (0.35 + 0.4 * pulse) + ")"; g.lineWidth = hov ? 4 : 2.5;
    hexPath(g, x, y, s * 0.86); g.stroke();
  }
  if (opts.hl && opts.hl.seas) for (const i of opts.hl.seas) {
    const sx = b.sea[i], [x, y] = toScreen(vw, ...hexXY(sx.q, sx.r));
    const hov = opts.hover && opts.hover.kind === "sea" && opts.hover.i === i;
    g.strokeStyle = hov ? "#fff" : "rgba(180,220,255," + (0.18 + 0.25 * pulse) + ")"; g.lineWidth = hov ? 3.5 : 1.5;
    hexPath(g, x, y, s * 0.86); g.stroke();
  }
  if (opts.hoverHex) {
    const [x, y] = toScreen(vw, ...hexXY(opts.hoverHex.q, opts.hoverHex.r));
    g.strokeStyle = "#fff"; g.lineWidth = 2.5; hexPath(g, x, y, s * 0.95); g.stroke();
  }
  if (G) {
    const P = G.players;
    // Straßen
    for (const [e, p] of Object.entries(G.roads)) {
      const E = b.edges[e];
      const [x1, y1] = toScreen(vw, ...vertXY(b.verts[E.a])), [x2, y2] = toScreen(vw, ...vertXY(b.verts[E.b]));
      const t0 = A && A.edges[e];
      const k = t0 != null ? ease((A.now - t0) / 350) : 1;
      if (k <= 0) continue;
      roadLine(g, x1, y1, x1 + (x2 - x1) * k, y1 + (y2 - y1) * k, s, P[p].color);
    }
    // Schiffe
    for (const [e, p] of Object.entries(G.ships || {})) {
      if (opts.hl && opts.hl.from === +e) continue;
      const E = b.edges[e];
      const [x1, y1] = toScreen(vw, ...vertXY(b.verts[E.a])), [x2, y2] = toScreen(vw, ...vertXY(b.verts[E.b]));
      boat(g, (x1 + x2) / 2, (y1 + y2) / 2, s * pop(A, A && A.edges[e]), P[p].color);
    }
    if (opts.hl && opts.hl.from != null) {
      const E = b.edges[opts.hl.from];
      const [x1, y1] = toScreen(vw, ...vertXY(b.verts[E.a])), [x2, y2] = toScreen(vw, ...vertXY(b.verts[E.b]));
      boat(g, (x1 + x2) / 2, (y1 + y2) / 2, s, P[G.cur].color, { ghost: true });
    }
    // Mögliche Straßen / Schiffe
    if (opts.hl && opts.hl.edges) for (const e of opts.hl.edges) {
      const E = b.edges[e];
      const [x1, y1] = toScreen(vw, ...vertXY(b.verts[E.a])), [x2, y2] = toScreen(vw, ...vertXY(b.verts[E.b]));
      const hov = opts.hover && opts.hover.kind === "edge" && opts.hover.i === e;
      if (opts.hl.capture) {
        g.save(); g.strokeStyle = hov ? "#fff" : "rgba(255,80,80," + (0.55 + 0.45 * pulse) + ")"; g.lineWidth = Math.max(3, s * (hov ? 0.16 : 0.12)); g.lineCap = "round"; g.setLineDash([s * 0.07, s * 0.07]);
        g.beginPath(); g.moveTo(x1 + (x2 - x1) * 0.15, y1 + (y2 - y1) * 0.15); g.lineTo(x2 - (x2 - x1) * 0.15, y2 - (y2 - y1) * 0.15); g.stroke(); g.restore();
      } else if (opts.hl.pick) {
        g.save(); g.strokeStyle = hov ? "#fff" : "rgba(255,255,255," + (0.4 + 0.5 * pulse) + ")"; g.lineWidth = hov ? 3.5 : 2;
        g.beginPath(); g.arc((x1 + x2) / 2, (y1 + y2) / 2 - s * 0.05, s * 0.3, 0, Math.PI * 2); g.stroke(); g.restore();
      } else if (hov && opts.hl.ship) boat(g, (x1 + x2) / 2, (y1 + y2) / 2, s, opts.ghostColor || "#fff", { ghost: true });
      else if (hov) roadLine(g, x1, y1, x2, y2, s, opts.ghostColor || "#fff", true);
      else {
        g.save(); g.strokeStyle = (opts.hl.ship ? "rgba(170,225,255," : "rgba(255,255,255,") + (0.45 + 0.45 * pulse) + ")"; g.lineWidth = Math.max(3, s * 0.09); g.lineCap = "round"; g.setLineDash([s * 0.08, s * 0.08]);
        g.beginPath(); g.moveTo(x1 + (x2 - x1) * 0.2, y1 + (y2 - y1) * 0.2); g.lineTo(x2 - (x2 - x1) * 0.2, y2 - (y2 - y1) * 0.2); g.stroke(); g.restore();
      }
    }
    // Gebäude
    for (const [v, bd] of Object.entries(G.buildings)) {
      const [x, y] = toScreen(vw, ...vertXY(b.verts[v]));
      house(g, x, y, s * pop(A, A && A.verts[v]), P[bd.p].color, bd.city);
    }
    // Mögliche Ecken
    if (opts.hl && opts.hl.verts) for (const v of opts.hl.verts) {
      const [x, y] = toScreen(vw, ...vertXY(b.verts[v]));
      const hov = opts.hover && opts.hover.kind === "vert" && opts.hover.i === v;
      if (hov) { house(g, x, y, s, opts.ghostColor || "#fff", opts.hl.city); continue; }
      g.fillStyle = "rgba(255,255,255," + (0.25 + 0.35 * pulse) + ")";
      g.beginPath(); g.arc(x, y, s * (0.1 + 0.03 * pulse), 0, Math.PI * 2); g.fill();
      g.strokeStyle = "#fff"; g.lineWidth = 1.5; g.stroke();
    }
    // Räuber
    const robPos = i => { const hx = b.hexes[i], [x, y] = toScreen(vw, ...hexXY(hx.q, hx.r)); return [x - (hx.n ? s * 0.42 : 0), y - (hx.n ? s * 0.05 : 0)]; };
    const pirPos = i => { const sx = b.sea[i], [x, y] = toScreen(vw, ...hexXY(sx.q, sx.r)); return [x, y + s * 0.1]; };
    const glide = (cur, from, t0, posFn) => {
      const [x, y] = posFn(cur);
      if (!A || t0 == null || from == null || from < 0) return [x, y];
      const p = ease((A.now - t0) / 550);
      if (p >= 1) return [x, y];
      const [fx, fy] = posFn(from);
      return [fx + (x - fx) * p, fy + (y - fy) * p - Math.sin(p * Math.PI) * s * 0.6];
    };
    if (G.robber >= 0 && b.hexes[G.robber]) {
      const [x, y] = glide(G.robber, A && A.robber && A.robber.from, A && A.robber && A.robber.t0, robPos);
      robberFig(g, x, y, s);
    }
    if (G.pirate >= 0 && b.sea[G.pirate]) {
      const [x, y] = glide(G.pirate, A && A.pirate && A.pirate.from, A && A.pirate && A.pirate.t0, pirPos);
      boat(g, x, y, s, "#1d1d22", { big: true, sail: "#2b2b30", skull: true });
    }
    // Vorschau: hierhin soll der Räuber/Pirat
    const gh = opts.hl && opts.hl.ghost;
    if (gh) {
      g.save(); g.globalAlpha = 0.55 + 0.25 * pulse;
      if (gh.hex != null) { const [x, y] = robPos(gh.hex); robberFig(g, x, y, s); }
      if (gh.pirate != null) { const [x, y] = pirPos(gh.pirate); boat(g, x, y, s, "#1d1d22", { big: true, sail: "#2b2b30", skull: true }); }
      g.restore();
    }
  }
}
