// =====================================================================
// Burgen & Wege – Zeichnen: Plättchen (alles selbst gezeichnet), Gefolgsleute und das Brett mit Kamera.
// =====================================================================
import { TILES, rot, featPos } from "./burg-engine.js?v=1";

// ---------------------------------------------------------------------
// Hilfen
// ---------------------------------------------------------------------
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const hash = s => { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const c = [n >> 16, (n >> 8) & 255, n & 255].map(v => Math.max(0, Math.min(255, Math.round(v * f))));
  return "rgb(" + c.join(",") + ")";
}
const SIDE_MID = S => [[S / 2, 0], [S, S / 2], [S / 2, S], [0, S / 2]];
let _hit = null;
const hitCtx = () => _hit || (_hit = document.createElement("canvas").getContext("2d"));

// ---------------------------------------------------------------------
// Stadtformen (Grundform, dann gedreht)
// ---------------------------------------------------------------------
function cityShape(sides) {
  const set = new Set(sides), n = sides.length;
  if (n === 4) return { kind: "full", k: 0 };
  if (n === 1) return { kind: "cap", k: sides[0] };
  if (n === 3) { const m = [0, 1, 2, 3].find(s => !set.has(s)); return { kind: "three", k: (m - 2 + 4) % 4 }; }
  // zwei Seiten
  if ((sides[0] + 2) % 4 === sides[1] || (sides[1] + 2) % 4 === sides[0]) return { kind: "band", k: set.has(1) ? 0 : 1 };
  for (let k = 0; k < 4; k++) if (set.has(k % 4) && set.has((k + 3) % 4)) return { kind: "corner", k };
  return { kind: "cap", k: sides[0] };
}
/** Füllpfad und Mauerpfad einer Stadt (Grundform ungedreht) */
function cityPaths(kind, S) {
  const fill = new Path2D(), wall = new Path2D();
  if (kind === "full") { fill.rect(0, 0, S, S); return { fill, wall }; }
  if (kind === "cap") {
    fill.moveTo(0, 0); fill.lineTo(S, 0); fill.quadraticCurveTo(S / 2, S * 0.56, 0, 0); fill.closePath();
    wall.moveTo(S, 0); wall.quadraticCurveTo(S / 2, S * 0.56, 0, 0);
  } else if (kind === "corner") {
    fill.moveTo(0, 0); fill.lineTo(S, 0); fill.quadraticCurveTo(S * 0.56, S * 0.56, 0, S); fill.closePath();
    wall.moveTo(S, 0); wall.quadraticCurveTo(S * 0.56, S * 0.56, 0, S);
  } else if (kind === "band") {
    fill.moveTo(0, 0); fill.quadraticCurveTo(S / 2, S * 0.44, S, 0); fill.lineTo(S, S); fill.quadraticCurveTo(S / 2, S * 0.56, 0, S); fill.closePath();
    wall.moveTo(0, 0); wall.quadraticCurveTo(S / 2, S * 0.44, S, 0); wall.moveTo(S, S); wall.quadraticCurveTo(S / 2, S * 0.56, 0, S);
  } else if (kind === "three") {
    fill.moveTo(0, 0); fill.lineTo(S, 0); fill.lineTo(S, S); fill.quadraticCurveTo(S / 2, S * 0.42, 0, S); fill.closePath();
    wall.moveTo(S, S); wall.quadraticCurveTo(S / 2, S * 0.42, 0, S);
  }
  return { fill, wall };
}

function tree(g, x, y, k, R) {
  g.fillStyle = "rgba(0,0,0,.18)"; g.beginPath(); g.ellipse(x + k * 0.2, y + k * 0.9, k * 0.7, k * 0.25, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = "#5b3b1c"; g.fillRect(x - k * 0.12, y + k * 0.2, k * 0.24, k * 0.6);
  g.fillStyle = R() < 0.5 ? "#2f6b2a" : "#3c7f2f";
  g.beginPath(); g.arc(x, y, k * 0.62, 0, Math.PI * 2); g.fill();
  g.fillStyle = "rgba(255,255,255,.14)"; g.beginPath(); g.arc(x - k * 0.2, y - k * 0.2, k * 0.28, 0, Math.PI * 2); g.fill();
}
function house(g, x, y, w, roof) {
  g.fillStyle = "#efe2c4"; g.fillRect(x - w / 2, y - w * 0.15, w, w * 0.6);
  g.fillStyle = roof; g.beginPath(); g.moveTo(x - w * 0.62, y - w * 0.12); g.lineTo(x, y - w * 0.62); g.lineTo(x + w * 0.62, y - w * 0.12); g.closePath(); g.fill();
  g.fillStyle = "rgba(0,0,0,.25)"; g.fillRect(x - w * 0.1, y + w * 0.12, w * 0.2, w * 0.33);
}
function shield(g, x, y, k) {
  g.save();
  g.fillStyle = "rgba(0,0,0,.3)"; g.beginPath(); g.ellipse(x + k * 0.1, y + k * 1.05, k * 0.8, k * 0.22, 0, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.moveTo(x - k * 0.7, y - k * 0.75); g.lineTo(x + k * 0.7, y - k * 0.75); g.lineTo(x + k * 0.7, y); g.quadraticCurveTo(x + k * 0.6, y + k * 0.7, x, y + k); g.quadraticCurveTo(x - k * 0.6, y + k * 0.7, x - k * 0.7, y); g.closePath();
  g.fillStyle = "#2f5fb3"; g.fill(); g.lineWidth = k * 0.16; g.strokeStyle = "#f3e7c3"; g.stroke();
  // Stern
  g.fillStyle = "#f6d34a"; g.beginPath();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? k * 0.18 : k * 0.42; g.lineTo(x + Math.cos(a) * rr, y - k * 0.05 + Math.sin(a) * rr); }
  g.closePath(); g.fill();
  g.restore();
}

// ---------------------------------------------------------------------
// Ein Plättchen (ungedreht) als Bild
// ---------------------------------------------------------------------
const imgCache = new Map();
export function tileImage(id, px) {
  const res = px <= 72 ? 72 : px <= 150 ? 150 : 300;
  const ck = id + ":" + res;
  if (imgCache.has(ck)) return imgCache.get(ck);
  const cv = document.createElement("canvas");
  cv.width = cv.height = res;
  drawTileArt(cv.getContext("2d"), id, res);
  imgCache.set(ck, cv);
  return cv;
}

export function drawTileArt(g, id, S) {
  const T = TILES[id], rt = rot(id, 0), R = rng(hash(id) * 7 + 13);
  // Wiese
  const gr = g.createLinearGradient(0, 0, S, S);
  gr.addColorStop(0, "#8fc25a"); gr.addColorStop(1, "#6ea543");
  g.fillStyle = gr; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 60; i++) { g.fillStyle = R() < 0.5 ? "rgba(40,90,20,.18)" : "rgba(220,255,160,.16)"; g.fillRect(R() * S, R() * S, S * 0.012, S * 0.035); }
  for (let i = 0; i < 6; i++) { g.fillStyle = ["#f4f1d0", "#f3c24a", "#e98fa8"][i % 3]; g.beginPath(); g.arc(R() * S, R() * S, S * 0.008, 0, Math.PI * 2); g.fill(); }
  // ein paar Bäume am Rand der Wiesen
  const trees = T.mon ? 1 : 3;
  for (let i = 0; i < trees; i++) {
    const corner = Math.floor(R() * 4), cx = corner % 2 ? S * (0.82 - R() * 0.06) : S * (0.18 + R() * 0.06), cy = corner < 2 ? S * (0.18 + R() * 0.06) : S * (0.82 - R() * 0.06);
    tree(g, cx, cy, S * 0.06, R);
  }
  // Straßen
  const mid = SIDE_MID(S), C = [S / 2, S / 2];
  const roads = rt.feats.filter(f => f.k === "road");
  const roadPath = f => {
    const p = new Path2D();
    if (f.sides.length === 1) { p.moveTo(...mid[f.sides[0]]); p.lineTo(...C); }
    else {
      const [a, b] = f.sides;
      p.moveTo(...mid[a]);
      if ((a + 2) % 4 === b) p.lineTo(...mid[b]);
      else p.quadraticCurveTo(...C, ...mid[b]);
    }
    return p;
  };
  g.lineCap = "round"; g.lineJoin = "round";
  for (const f of roads) { g.strokeStyle = "#8f7d5b"; g.lineWidth = S * 0.15; g.stroke(roadPath(f)); }
  for (const f of roads) { g.strokeStyle = "#e9dcb9"; g.lineWidth = S * 0.105; g.stroke(roadPath(f)); }
  for (const f of roads) { g.save(); g.strokeStyle = "rgba(140,120,80,.35)"; g.lineWidth = S * 0.012; g.setLineDash([S * 0.03, S * 0.05]); g.stroke(roadPath(f)); g.restore(); }
  // Kreuzung / Dorfplatz
  const singles = roads.filter(f => f.sides.length === 1).length;
  if (singles >= 3) {
    g.fillStyle = "#8f7d5b"; g.beginPath(); g.arc(S / 2, S / 2, S * 0.11, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#e9dcb9"; g.beginPath(); g.arc(S / 2, S / 2, S * 0.085, 0, Math.PI * 2); g.fill();
    house(g, S / 2, S / 2 + S * 0.02, S * 0.1, "#b5452f");
  }
  // Städte
  for (const f of rt.feats.filter(f => f.k === "city")) {
    const shp = cityShape(f.sides), { fill, wall } = cityPaths(shp.kind, S);
    g.save();
    g.translate(S / 2, S / 2); g.rotate(shp.k * Math.PI / 2); g.translate(-S / 2, -S / 2);
    const cg = g.createRadialGradient(S / 2, S * 0.1, S * 0.05, S / 2, S * 0.3, S * 0.9);
    cg.addColorStop(0, "#d9bd86"); cg.addColorStop(1, "#b9955a");
    g.fillStyle = cg; g.fill(fill);
    g.save(); g.clip(fill);
    // Dächer
    const RR = rng(hash(id + f.sides.join("")) + 5);
    for (let i = 0; i < 26; i++) {
      const x = RR() * S, y = RR() * S;
      if (!hitCtx().isPointInPath(fill, x, y)) continue;
      const w = S * (0.07 + RR() * 0.04);
      g.fillStyle = "rgba(0,0,0,.16)"; g.fillRect(x - w / 2 + 2, y - w / 4 + 2, w, w * 0.55);
      g.fillStyle = ["#a9462f", "#bd5a35", "#94422d", "#c46b3d"][i % 4]; g.fillRect(x - w / 2, y - w / 4, w, w * 0.55);
      g.fillStyle = "rgba(255,255,255,.18)"; g.fillRect(x - w / 2, y - w / 4, w, w * 0.12);
    }
    g.restore();
    // Mauer
    g.lineCap = "round";
    g.strokeStyle = "#6e532d"; g.lineWidth = S * 0.06; g.stroke(wall);
    g.strokeStyle = "#cfb07a"; g.lineWidth = S * 0.032; g.setLineDash([S * 0.028, S * 0.022]); g.stroke(wall); g.setLineDash([]);
    g.restore();
  }
  // Wappen
  rt.feats.forEach((f, i) => {
    if (f.k !== "city" || !f.p) return;
    const [x, y] = featPos(id, 0, i);
    shield(g, S / 2 + x * S + S * 0.16, S / 2 + y * S - S * 0.06, S * 0.08);
  });
  // Kloster
  if (T.mon) {
    const x = S / 2, y = S / 2;
    g.fillStyle = "rgba(0,0,0,.2)"; g.beginPath(); g.ellipse(x + S * 0.03, y + S * 0.17, S * 0.24, S * 0.06, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#efe4c8"; g.fillRect(x - S * 0.18, y - S * 0.05, S * 0.3, S * 0.2);
    g.fillStyle = "#b5452f"; g.beginPath(); g.moveTo(x - S * 0.21, y - S * 0.04); g.lineTo(x - S * 0.03, y - S * 0.17); g.lineTo(x + S * 0.15, y - S * 0.04); g.closePath(); g.fill();
    g.fillStyle = "#e7dbbd"; g.fillRect(x + S * 0.1, y - S * 0.2, S * 0.1, S * 0.35);
    g.fillStyle = "#9b3b28"; g.beginPath(); g.moveTo(x + S * 0.08, y - S * 0.19); g.lineTo(x + S * 0.15, y - S * 0.29); g.lineTo(x + S * 0.22, y - S * 0.19); g.closePath(); g.fill();
    g.strokeStyle = "#5a3b1e"; g.lineWidth = S * 0.012; g.beginPath(); g.moveTo(x + S * 0.15, y - S * 0.36); g.lineTo(x + S * 0.15, y - S * 0.29); g.moveTo(x + S * 0.125, y - S * 0.335); g.lineTo(x + S * 0.175, y - S * 0.335); g.stroke();
    g.fillStyle = "#6b4a2a"; g.fillRect(x - S * 0.06, y + S * 0.06, S * 0.05, S * 0.09);
    for (const wx of [-0.13, 0.03]) { g.fillStyle = "#3a5f8f"; g.fillRect(x + S * wx, y + S * 0.01, S * 0.035, S * 0.04); }
  }
  // Rand
  g.strokeStyle = "rgba(0,0,0,.18)"; g.lineWidth = Math.max(1, S * 0.008); g.strokeRect(0.5, 0.5, S - 1, S - 1);
}

// ---------------------------------------------------------------------
// Gefolgsmann
// ---------------------------------------------------------------------
export function meeple(g, x, y, k, color, opts = {}) {
  g.save();
  g.translate(x, y);
  if (opts.lying) g.rotate(-Math.PI / 2);
  if (opts.alpha != null) g.globalAlpha = opts.alpha;
  const s = k;
  g.fillStyle = "rgba(0,0,0,.35)"; g.beginPath(); g.ellipse(s * 0.08, s * 0.55, s * 0.55, s * 0.14, 0, 0, Math.PI * 2); g.fill();
  g.beginPath();
  g.moveTo(-s * 0.2, -s * 0.28);
  g.arc(0, -s * 0.42, s * 0.2, Math.PI * 0.75, Math.PI * 0.25, false);
  g.lineTo(s * 0.48, -s * 0.12); g.quadraticCurveTo(s * 0.58, s * 0.02, s * 0.42, s * 0.06); g.lineTo(s * 0.22, s * 0.04);
  g.lineTo(s * 0.42, s * 0.5); g.lineTo(s * 0.1, s * 0.5); g.lineTo(0, s * 0.26); g.lineTo(-s * 0.1, s * 0.5); g.lineTo(-s * 0.42, s * 0.5);
  g.lineTo(-s * 0.22, s * 0.04); g.lineTo(-s * 0.42, s * 0.06); g.quadraticCurveTo(-s * 0.58, s * 0.02, -s * 0.48, -s * 0.12); g.closePath();
  g.fillStyle = color; g.fill();
  g.lineWidth = Math.max(1, s * 0.07); g.strokeStyle = shade(color, 0.45); g.stroke();
  g.fillStyle = "rgba(255,255,255,.25)"; g.beginPath(); g.arc(-s * 0.06, -s * 0.48, s * 0.07, 0, Math.PI * 2); g.fill();
  g.restore();
}

// ---------------------------------------------------------------------
// Kamera
// ---------------------------------------------------------------------
export const toScreen = (cam, w, h, x, y) => [(x - cam.x) * cam.z + w / 2, (y - cam.y) * cam.z + h / 2];
export const toWorld = (cam, w, h, px, py) => [(px - w / 2) / cam.z + cam.x, (py - h / 2) / cam.z + cam.y];
export function fitCam(G, w, h, extra = 1) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const k of Object.keys(G.board)) { const [x, y] = k.split(",").map(Number); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  x0 -= extra; y0 -= extra; x1 += extra; y1 += extra;
  const z = Math.max(26, Math.min(140, Math.min(w / (x1 - x0 + 1), h / (y1 - y0 + 1))));
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z };
}

function drawTile(g, id, r, cx, cy, z, alpha = 1, scale = 1) {
  const img = tileImage(id, z * scale * (window.devicePixelRatio || 1));
  g.save(); g.globalAlpha = alpha; g.translate(cx, cy); g.rotate(r * Math.PI / 2);
  g.drawImage(img, -z * scale / 2, -z * scale / 2, z * scale, z * scale);
  g.restore();
}
function rrect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }

/**
 * Brett zeichnen.
 * opts: { G, cam, t, cells (mögliche Felder), ghost {t,x,y,r,ok}, spots [{fi,x,y,on}], hoverSpot, anim, lastColor }
 */
export function drawBoard(g, w, h, opts) {
  const { G, cam } = opts, z = cam.z, t = opts.t || 0, A = opts.anim;
  // Tisch
  const bg = g.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, Math.max(w, h) * 0.75);
  bg.addColorStop(0, "#3c4a3a"); bg.addColorStop(1, "#232b23");
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  g.strokeStyle = "rgba(255,255,255,.035)"; g.lineWidth = 1;
  const [ox, oy] = toScreen(cam, w, h, -0.5, -0.5);
  if (z > 20) {
    for (let x = ((ox % z) + z) % z; x < w; x += z) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
    for (let y = ((oy % z) + z) % z; y < h; y += z) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
  }
  const pulse = 0.5 + 0.5 * Math.sin(t / 230);
  // mögliche Felder
  if (opts.cells) for (const [x, y] of opts.cells) {
    const [sx, sy] = toScreen(cam, w, h, x, y);
    if (sx < -z || sy < -z || sx > w + z || sy > h + z) continue;
    g.save(); g.fillStyle = "rgba(255,255,255," + (0.05 + 0.05 * pulse) + ")"; g.strokeStyle = "rgba(255,255,255," + (0.35 + 0.3 * pulse) + ")";
    g.lineWidth = 2; g.setLineDash([z * 0.1, z * 0.08]); rrect(g, sx - z / 2 + 3, sy - z / 2 + 3, z - 6, z - 6, z * 0.08); g.fill(); g.stroke(); g.restore();
  }
  // Plättchen
  for (const [k, T] of Object.entries(G.board)) {
    const [x, y] = k.split(",").map(Number);
    const [sx, sy] = toScreen(cam, w, h, x, y);
    if (sx < -z || sy < -z || sx > w + z || sy > h + z) continue;
    let alpha = 1, sc = 1;
    if (A && A.tiles[k] != null) { const p = Math.min(1, Math.max(0, (A.now - A.tiles[k]) / 320)); alpha = p; sc = 1.25 - 0.25 * (1 - Math.pow(1 - p, 3)); if (p <= 0) continue; }
    if (sc !== 1) { g.save(); g.fillStyle = "rgba(0,0,0," + 0.35 * (sc - 1) * 4 + ")"; g.fillRect(sx - z / 2 + 6, sy - z / 2 + 8, z, z); g.restore(); }
    drawTile(g, T.t, T.r, sx, sy, z, alpha, sc);
  }
  // zuletzt gelegtes Plättchen
  const lastPl = G.prevPlace;
  if (lastPl && opts.lastColor) {
    const [sx, sy] = toScreen(cam, w, h, lastPl.x, lastPl.y);
    g.save(); g.strokeStyle = opts.lastColor; g.lineWidth = Math.max(2, z * 0.04); rrect(g, sx - z / 2 + 1, sy - z / 2 + 1, z - 2, z - 2, z * 0.04); g.stroke(); g.restore();
  }
  // Abschluss-Leuchten
  if (A && A.glow) for (const e of A.glow) {
    const p = (A.now - e.t0) / 1200;
    if (p < 0 || p > 1) continue;
    for (const k of e.tiles) {
      const [x, y] = k.split(",").map(Number), [sx, sy] = toScreen(cam, w, h, x, y);
      g.save(); g.fillStyle = "rgba(255,230,120," + 0.35 * (1 - p) + ")"; g.fillRect(sx - z / 2, sy - z / 2, z, z); g.restore();
    }
  }
  // Gefolgsleute
  for (const m of G.meeples) {
    const T = G.board[m.x + "," + m.y];
    const [fx, fy] = featPos(T.t, T.r, m.fi);
    const [sx, sy] = toScreen(cam, w, h, m.x + fx, m.y + fy);
    const kind = rot(T.t, T.r).feats[m.fi].k;
    let k = z * 0.24, alpha = 1;
    const mk = m.x + "," + m.y + "," + m.fi;
    if (A && A.meeples[mk] != null) { const p = Math.min(1, Math.max(0, (A.now - A.meeples[mk]) / 300)); if (p <= 0) continue; k *= 1 + 0.6 * (1 - p); alpha = p; }
    meeple(g, sx, sy - (kind === "field" ? 0 : k * 0.1), k, G.players[m.p].color, { lying: kind === "field", alpha });
  }
  // zurückkehrende Gefolgsleute (hochfliegen und verblassen)
  if (A && A.leaving) for (const L of A.leaving) {
    const p = (A.now - L.t0) / 700;
    if (p < 0 || p > 1) continue;
    const [sx, sy] = toScreen(cam, w, h, L.x, L.y);
    meeple(g, sx, sy - p * z * 0.6, z * 0.24, L.color, { alpha: 1 - p });
  }
  // Vorschau-Plättchen
  if (opts.ghost) {
    const gh = opts.ghost, [sx, sy] = toScreen(cam, w, h, gh.x, gh.y);
    drawTile(g, gh.t, gh.r, sx, sy, z, gh.tent ? 0.95 : 0.7);
    g.save(); g.strokeStyle = gh.ok ? (gh.tent ? "rgba(255,255,255," + (0.6 + 0.4 * pulse) + ")" : "#9be37a") : "#ff6b6b";
    g.lineWidth = Math.max(2, z * 0.045); rrect(g, sx - z / 2 + 1, sy - z / 2 + 1, z - 2, z - 2, z * 0.05); g.stroke(); g.restore();
    if (!gh.ok) { g.save(); g.fillStyle = "rgba(220,40,40,.28)"; g.fillRect(sx - z / 2, sy - z / 2, z, z); g.restore(); }
    if (gh.tent && z > 40) {
      // Drehen-Hinweis
      g.save(); g.translate(sx + z * 0.38, sy - z * 0.38);
      g.fillStyle = "rgba(20,25,20,.8)"; g.beginPath(); g.arc(0, 0, z * 0.11, 0, Math.PI * 2); g.fill();
      g.strokeStyle = "#fff"; g.lineWidth = Math.max(1.5, z * 0.018); g.beginPath(); g.arc(0, 0, z * 0.055, -Math.PI * 0.2, Math.PI * 1.3); g.stroke();
      g.beginPath(); g.moveTo(z * 0.055 * Math.cos(-0.63) + z * 0.025, z * 0.055 * Math.sin(-0.63) - z * 0.0); g.lineTo(z * 0.055 * Math.cos(-0.63), z * 0.055 * Math.sin(-0.63)); g.lineTo(z * 0.055 * Math.cos(-0.63), z * 0.055 * Math.sin(-0.63) + z * 0.03); g.stroke();
      g.restore();
    }
  }
  // Plätze für Gefolgsleute
  if (opts.spots) for (const sp of opts.spots) {
    const [sx, sy] = toScreen(cam, w, h, sp.x, sp.y);
    const hov = opts.hoverSpot === sp.fi, on = sp.on;
    if (on || hov) meeple(g, sx, sy, z * 0.24, opts.meepleColor, { lying: sp.kind === "field", alpha: on ? 1 : 0.7 });
    else {
      g.save(); g.fillStyle = "rgba(255,255,255," + (0.35 + 0.3 * pulse) + ")"; g.strokeStyle = "rgba(0,0,0,.5)"; g.lineWidth = 1.5;
      g.beginPath(); g.arc(sx, sy, Math.max(7, z * 0.085), 0, Math.PI * 2); g.fill(); g.stroke(); g.restore();
    }
  }
  // Punkte, die aufsteigen
  if (A && A.floats) for (const f of A.floats) {
    const p = (A.now - f.t0) / 1500;
    if (p < 0 || p > 1) continue;
    const [sx, sy] = toScreen(cam, w, h, f.x, f.y);
    g.save(); g.globalAlpha = p < 0.8 ? 1 : (1 - p) * 5;
    g.font = "800 " + Math.round(Math.max(16, z * 0.32)) + "px system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
    g.lineWidth = 4; g.strokeStyle = "rgba(0,0,0,.6)"; g.strokeText(f.text, sx, sy - p * z * 0.8);
    g.fillStyle = f.color; g.fillText(f.text, sx, sy - p * z * 0.8);
    g.restore();
  }
}
