// =====================================================================
// Burgen & Wege – Zeichnen: Figuren und das Brett mit Kamera (die Plättchen selbst: burg-art.js).
// =====================================================================
import { TILES, rot, featPos, DX8, DY8 } from "./burg-engine.js?v=2";
import { tileImage, drawTileArt, pumpTiles, shade, disc, star, flier, LAKE_R, rng } from "./burg-art.js?v=1";
export { tileImage, drawTileArt, pumpTiles };
const hubOf = T => T.hub || T.monPos || [0, 0];

// ---------------------------------------------------------------------
// Figuren
// ---------------------------------------------------------------------
function meeplePath(g, s) {
  g.beginPath();
  g.moveTo(-s * 0.2, -s * 0.28);
  g.arc(0, -s * 0.42, s * 0.2, Math.PI * 0.75, Math.PI * 0.25, false);
  g.lineTo(s * 0.48, -s * 0.12); g.quadraticCurveTo(s * 0.58, s * 0.02, s * 0.42, s * 0.06); g.lineTo(s * 0.22, s * 0.04);
  g.lineTo(s * 0.42, s * 0.5); g.lineTo(s * 0.1, s * 0.5); g.lineTo(0, s * 0.26); g.lineTo(-s * 0.1, s * 0.5); g.lineTo(-s * 0.42, s * 0.5);
  g.lineTo(-s * 0.22, s * 0.04); g.lineTo(-s * 0.42, s * 0.06); g.quadraticCurveTo(-s * 0.58, s * 0.02, -s * 0.48, -s * 0.12); g.closePath();
}
/** Figur zeichnen. opts: { lying, alpha, type: n|big|abbot|builder|pig } */
export function meeple(g, x, y, k, color, opts = {}) {
  const type = opts.type || "n";
  g.save();
  g.translate(x, y);
  if (opts.alpha != null) g.globalAlpha = opts.alpha;
  let s = type === "big" ? k * 1.35 : k;
  if (type === "pig") {
    s = k * 0.9;
    g.fillStyle = "rgba(0,0,0,.3)"; g.beginPath(); g.ellipse(s * 0.06, s * 0.42, s * 0.6, s * 0.13, 0, 0, Math.PI * 2); g.fill();
    const pg = g.createLinearGradient(-s * 0.5, -s * 0.4, s * 0.5, s * 0.4); pg.addColorStop(0, shade(color, 1.3)); pg.addColorStop(1, shade(color, 0.75));
    g.fillStyle = pg; g.strokeStyle = shade(color, 0.45); g.lineWidth = Math.max(1, s * 0.07);
    g.beginPath(); g.ellipse(0, 0, s * 0.55, s * 0.36, 0, 0, Math.PI * 2); g.fill(); g.stroke();
    g.beginPath(); g.ellipse(s * 0.5, -s * 0.05, s * 0.18, s * 0.16, 0, 0, Math.PI * 2); g.fill(); g.stroke();
    g.fillRect(-s * 0.35, s * 0.25, s * 0.14, s * 0.18); g.fillRect(s * 0.2, s * 0.25, s * 0.14, s * 0.18);
    g.beginPath(); g.moveTo(s * 0.22, -s * 0.3); g.lineTo(s * 0.34, -s * 0.52); g.lineTo(s * 0.42, -s * 0.28); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = "#ffc3cf"; g.beginPath(); g.ellipse(s * 0.66, -s * 0.05, s * 0.06, s * 0.09, 0, 0, Math.PI * 2); g.fill();
    disc(g, s * 0.42, -s * 0.14, s * 0.04, "#111");
    g.strokeStyle = shade(color, 0.45); g.beginPath(); g.moveTo(-s * 0.55, -s * 0.05); g.quadraticCurveTo(-s * 0.72, -s * 0.22, -s * 0.62, -s * 0.3); g.stroke();
    g.restore(); return;
  }
  if (opts.lying) g.rotate(-Math.PI / 2);
  g.fillStyle = "rgba(0,0,0,.32)"; g.beginPath(); g.ellipse(s * 0.14, s * 0.56, s * 0.58, s * 0.15, 0, 0, Math.PI * 2); g.fill();
  const path = type === "abbot" ? () => {
    g.beginPath();
    g.moveTo(-s * 0.42, s * 0.5); g.quadraticCurveTo(-s * 0.36, -s * 0.05, -s * 0.2, -s * 0.2);
    g.arc(0, -s * 0.38, s * 0.24, Math.PI * 0.8, Math.PI * 0.2, false);
    g.quadraticCurveTo(s * 0.36, -s * 0.05, s * 0.42, s * 0.5); g.closePath();
  } : type === "builder" ? () => {
    g.beginPath();
    g.moveTo(-s * 0.32, s * 0.5); g.lineTo(-s * 0.22, -s * 0.12); g.lineTo(-s * 0.14, -s * 0.26);
    g.arc(0, -s * 0.42, s * 0.19, Math.PI * 0.8, Math.PI * 0.2, false);
    g.lineTo(s * 0.22, -s * 0.12); g.lineTo(s * 0.32, s * 0.5); g.closePath();
  } : () => meeplePath(g, s);
  // Holzfigur: erst die Dicke (dunkler, versetzt), dann die Vorderseite mit Licht von links oben
  g.save(); g.translate(s * 0.07, s * 0.09); path(); g.fillStyle = shade(color, 0.5); g.fill(); g.restore();
  path();
  const gr = g.createLinearGradient(-s * 0.5, -s * 0.6, s * 0.5, s * 0.5);
  gr.addColorStop(0, shade(color, 1.35)); gr.addColorStop(0.45, color); gr.addColorStop(1, shade(color, 0.72));
  g.fillStyle = gr; g.fill();
  g.lineWidth = Math.max(1, s * 0.06); g.strokeStyle = shade(color, 0.42); g.stroke();
  if (type === "abbot") {
    g.strokeStyle = "rgba(255,255,255,.85)"; g.lineWidth = Math.max(1, s * 0.08);
    g.beginPath(); g.moveTo(0, -s * 0.05); g.lineTo(0, s * 0.3); g.moveTo(-s * 0.12, s * 0.06); g.lineTo(s * 0.12, s * 0.06); g.stroke();
  } else if (type === "builder") {
    g.fillStyle = shade(color, 0.6); g.fillRect(-s * 0.28, -s * 0.62, s * 0.56, s * 0.08); g.fillRect(-s * 0.16, -s * 0.78, s * 0.32, s * 0.18);
    g.fillStyle = "rgba(255,255,255,.7)"; g.fillRect(-s * 0.22, s * 0.08, s * 0.44, s * 0.06);
  } else if (type === "big") { g.strokeStyle = "rgba(255,255,255,.55)"; g.lineWidth = Math.max(1, s * 0.05); g.beginPath(); g.moveTo(-s * 0.2, -s * 0.02); g.lineTo(s * 0.2, -s * 0.02); g.stroke(); }
  g.fillStyle = "rgba(255,255,255,.25)"; g.beginPath(); g.arc(-s * 0.06, -s * 0.48, s * 0.07, 0, Math.PI * 2); g.fill();
  g.restore();
}
/** Magier oder Hexe */
export function magicFigure(g, x, y, k, fig, alpha = 1) {
  g.save(); g.translate(x, y); g.globalAlpha = alpha;
  const robe = fig === "mage" ? "#5b3bb5" : "#2b2b2f", hat = fig === "mage" ? "#3d2687" : "#111";
  g.fillStyle = "rgba(0,0,0,.35)"; g.beginPath(); g.ellipse(k * 0.08, k * 0.55, k * 0.5, k * 0.13, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = robe; g.strokeStyle = fig === "mage" ? "#d9ccff" : "#9bdc6a"; g.lineWidth = Math.max(1, k * 0.06);
  g.beginPath(); g.moveTo(-k * 0.4, k * 0.52); g.quadraticCurveTo(-k * 0.25, -k * 0.1, 0, -k * 0.15); g.quadraticCurveTo(k * 0.25, -k * 0.1, k * 0.4, k * 0.52); g.closePath(); g.fill(); g.stroke();
  disc(g, 0, -k * 0.27, k * 0.17, fig === "mage" ? "#f1d9b5" : "#b9d98f");
  g.fillStyle = hat; g.beginPath(); g.moveTo(-k * 0.32, -k * 0.34); g.lineTo(k * 0.05, -k * 0.95); g.lineTo(k * 0.3, -k * 0.34); g.closePath(); g.fill(); g.stroke();
  if (fig === "mage") { star(g, 0, -k * 0.55, k * 0.11, k * 0.05, "#ffe27a"); star(g, -k * 0.1, k * 0.2, k * 0.09, k * 0.04, "#ffe27a"); }
  else { g.strokeStyle = "#8a5a2a"; g.lineWidth = k * 0.08; g.beginPath(); g.moveTo(k * 0.5, -k * 0.2); g.lineTo(k * 0.25, k * 0.6); g.stroke(); g.fillStyle = "#c9a14a"; g.beginPath(); g.moveTo(k * 0.25, k * 0.45); g.lineTo(k * 0.12, k * 0.7); g.lineTo(k * 0.38, k * 0.72); g.closePath(); g.fill(); }
  g.restore();
}
export function goldBars(g, x, y, k, n) {
  g.save();
  const show = Math.min(n, 4);
  for (let i = 0; i < show; i++) {
    const ox = (i % 2) * k * 0.5 - k * 0.25, oy = -Math.floor(i / 2) * k * 0.28;
    g.fillStyle = "rgba(0,0,0,.3)"; g.fillRect(x + ox - k * 0.26 + 1.5, y + oy - k * 0.1 + 1.5, k * 0.52, k * 0.24);
    g.fillStyle = "#c8961c"; g.beginPath(); g.moveTo(x + ox - k * 0.26, y + oy + k * 0.13); g.lineTo(x + ox - k * 0.18, y + oy - k * 0.11); g.lineTo(x + ox + k * 0.18, y + oy - k * 0.11); g.lineTo(x + ox + k * 0.26, y + oy + k * 0.13); g.closePath(); g.fill();
    g.fillStyle = "#f5cd4a"; g.fillRect(x + ox - k * 0.16, y + oy - k * 0.09, k * 0.32, k * 0.07);
  }
  if (n > 1) {
    g.font = "800 " + Math.round(k * 0.42) + "px system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
    g.lineWidth = 3; g.strokeStyle = "rgba(0,0,0,.7)"; g.strokeText("×" + n, x + k * 0.55, y + k * 0.2); g.fillStyle = "#ffe27a"; g.fillText("×" + n, x + k * 0.55, y + k * 0.2);
  }
  g.restore();
}
/** Fähre zwischen zwei Stegen */
function ferryArt(g, ax, ay, bx, by, cx, cy, k, alpha = 1) {
  g.save(); g.globalAlpha = alpha;
  g.strokeStyle = "rgba(255,255,255,.7)"; g.lineWidth = Math.max(1, k * 0.05); g.setLineDash([k * 0.12, k * 0.1]);
  g.beginPath(); g.moveTo(ax, ay); g.quadraticCurveTo(cx, cy, bx, by); g.stroke(); g.setLineDash([]);
  const mx = 0.25 * ax + 0.5 * cx + 0.25 * bx, my = 0.25 * ay + 0.5 * cy + 0.25 * by, ang = Math.atan2(by - ay, bx - ax);
  g.translate(mx, my); g.rotate(ang);
  g.fillStyle = "rgba(0,0,0,.25)"; g.beginPath(); g.ellipse(k * 0.05, k * 0.1, k * 0.55, k * 0.2, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = "#8a5a2a"; g.strokeStyle = "#4a2f15"; g.lineWidth = Math.max(1, k * 0.05);
  g.beginPath(); g.moveTo(-k * 0.55, -k * 0.16); g.lineTo(k * 0.55, -k * 0.16); g.lineTo(k * 0.42, k * 0.18); g.lineTo(-k * 0.42, k * 0.18); g.closePath(); g.fill(); g.stroke();
  g.fillStyle = "#c49a62"; g.fillRect(-k * 0.4, -k * 0.1, k * 0.8, k * 0.12);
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
  const z = Math.max(22, Math.min(140, Math.min(w / (x1 - x0 + 1), h / (y1 - y0 + 1))));
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z };
}

let _wood = null;
/** Holzplanken (1024 px = 512 CSS-Pixel), nahtlos */
function woodTexture() {
  if (_wood) return _wood;
  const N = 1024, cv = document.createElement("canvas"); cv.width = cv.height = N;
  const g = cv.getContext("2d"), R = rng(4242);
  const planks = 4, pw = N / planks, cols = ["#6e4a2c", "#77502f", "#664427", "#724d2e"];
  for (let i = 0; i < planks; i++) {
    const x0 = i * pw;
    const gr = g.createLinearGradient(x0, 0, x0 + pw, 0); gr.addColorStop(0, shade(cols[i], 0.92)); gr.addColorStop(0.5, cols[i]); gr.addColorStop(1, shade(cols[i], 0.86));
    g.fillStyle = gr; g.fillRect(x0, 0, pw, N);
    for (let j = 0; j < 46; j++) {
      const bx = x0 + R() * pw, amp = 3 + R() * 9, f = (1 + Math.floor(R() * 3)) * Math.PI * 2 / N, ph = R() * 6.3;
      g.strokeStyle = R() < 0.6 ? "rgba(40,22,8," + (0.1 + R() * 0.16) + ")" : "rgba(255,220,170," + (0.04 + R() * 0.06) + ")";
      g.lineWidth = 0.8 + R() * 2.2;
      g.beginPath();
      for (let y = 0; y <= N; y += 8) { const x = bx + Math.sin(y * f + ph) * amp; y ? g.lineTo(x, y) : g.moveTo(x, y); }
      g.stroke();
    }
    for (let k = 0; k < 2; k++) {
      const kx = x0 + pw * (0.25 + R() * 0.5), ky = R() * N;
      for (let r = 14; r > 2; r -= 3) { g.strokeStyle = "rgba(45,25,8," + (0.25 - r * 0.01) + ")"; g.lineWidth = 1.5; g.beginPath(); g.ellipse(kx, ky, r * 0.7, r * 1.6, 0, 0, Math.PI * 2); g.stroke(); }
      g.fillStyle = "rgba(40,20,5,.45)"; g.beginPath(); g.ellipse(kx, ky, 3, 6, 0, 0, Math.PI * 2); g.fill();
    }
    g.fillStyle = "rgba(25,12,3,.65)"; g.fillRect(x0, 0, 3, N);
    g.fillStyle = "rgba(255,220,170,.08)"; g.fillRect(x0 + 3, 0, 2, N);
  }
  _wood = cv;
  return cv;
}
function drawTile(g, id, r, cx, cy, z, alpha = 1, scale = 1) {
  const img = tileImage(id, z * scale * (window.devicePixelRatio || 1));
  g.save(); g.globalAlpha = alpha; g.translate(cx, cy); g.rotate(r * Math.PI / 2);
  g.drawImage(img, -z * scale / 2, -z * scale / 2, z * scale, z * scale);
  g.restore();
}
function rrect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
/** Endpunkt eines Stegs (Weltkoordinaten) */
export function pierEnd(T, x, y, fi) {
  const f = rot(T.t, T.r).feats[fi], [hx, hy] = hubOf(TILES[T.t]);
  let [cx, cy] = [hx, hy]; for (let i = 0; i < T.r; i++) [cx, cy] = [-cy, cx];
  const s = f.sides[0], sx = [0, 0.5, 0, -0.5][s], sy = [-0.5, 0, 0.5, 0][s];
  const d = Math.hypot(sx - cx, sy - cy);
  const lr = TILES[T.t].hubR || LAKE_R;
  return [x + cx + (sx - cx) / d * lr * 0.6, y + cy + (sy - cy) / d * lr * 0.6, x + cx, y + cy];
}

/**
 * Brett zeichnen.
 * opts: { G, cam, t, cells, ghost {t,x,y,r,ok,tent}, spots [{x,y,kind,t,on,id,dot}], hoverSpot, meepleColor,
 *         hiTiles [[x,y]], ferryPrev {x,y,a,b}, anim, lastColor }
 */
export function drawBoard(g, w, h, opts) {
  const { G, cam } = opts, z = cam.z, t = opts.t || 0, A = opts.anim;
  // Tisch aus Holz (wandert mit der Kamera)
  const [ox, oy] = toScreen(cam, w, h, -0.5, -0.5);
  const wp = g.createPattern(woodTexture(), "repeat");
  wp.setTransform(new DOMMatrix().translate(ox % 512, oy % 512).scale(0.5));
  g.fillStyle = wp; g.fillRect(0, 0, w, h);
  const pulse = 0.5 + 0.5 * Math.sin(t / 230);
  const vis = (sx, sy) => !(sx < -z || sy < -z || sx > w + z || sy > h + z);
  // mögliche Felder
  if (opts.cells) for (const [x, y] of opts.cells) {
    const [sx, sy] = toScreen(cam, w, h, x, y);
    if (!vis(sx, sy)) continue;
    g.save(); g.fillStyle = "rgba(255,255,255," + (0.05 + 0.05 * pulse) + ")"; g.strokeStyle = "rgba(255,255,255," + (0.35 + 0.3 * pulse) + ")";
    g.lineWidth = 2; g.setLineDash([z * 0.1, z * 0.08]); rrect(g, sx - z / 2 + 3, sy - z / 2 + 3, z - 6, z - 6, z * 0.08); g.fill(); g.stroke(); g.restore();
  }
  // Plättchen: erst Schatten, dann Bilder, dann Kanten
  const list = [];
  for (const [k, T] of Object.entries(G.board)) {
    const [x, y] = k.split(",").map(Number);
    const [sx, sy] = toScreen(cam, w, h, x, y);
    if (!vis(sx, sy)) continue;
    let alpha = 1, sc = 1;
    if (A && A.tiles[k] != null) { const p = Math.min(1, Math.max(0, (A.now - A.tiles[k]) / 320)); alpha = p; sc = 1.25 - 0.25 * (1 - Math.pow(1 - p, 3)); if (p <= 0) continue; }
    list.push({ T, sx, sy, alpha, sc });
  }
  g.save();
  g.fillStyle = "rgba(20,10,0,.22)"; g.beginPath();
  for (const L of list) if (L.sc === 1) g.rect(L.sx - z / 2 + z * 0.05, L.sy - z / 2 + z * 0.08, z, z);
  g.fill();
  g.fillStyle = "rgba(20,10,0,.35)"; g.beginPath();
  for (const L of list) if (L.sc === 1) g.rect(L.sx - z / 2 + z * 0.015, L.sy - z / 2 + z * 0.025, z, z);
  g.fill();
  g.restore();
  for (const L of list) {
    const { T, sx, sy, alpha, sc } = L;
    if (sc !== 1) { g.save(); g.fillStyle = "rgba(0,0,0," + 0.35 * (sc - 1) * 4 + ")"; g.fillRect(sx - z / 2 + z * 0.12, sy - z / 2 + z * 0.16, z, z); g.restore(); }
    drawTile(g, T.t, T.r, sx, sy, z, alpha, sc);
  }
  if (z > 24) {
    g.save(); g.lineWidth = Math.max(1, z * 0.008);
    g.strokeStyle = "rgba(255,250,230,.22)"; g.beginPath();
    for (const L of list) if (L.sc === 1) { const x0 = L.sx - z / 2 + 0.5, y0 = L.sy - z / 2 + 0.5; g.moveTo(x0, y0 + z - 1); g.lineTo(x0, y0); g.lineTo(x0 + z - 1, y0); }
    g.stroke();
    g.strokeStyle = "rgba(30,20,5,.35)"; g.beginPath();
    for (const L of list) if (L.sc === 1) { const x0 = L.sx - z / 2 + 0.5, y0 = L.sy - z / 2 + 0.5; g.moveTo(x0 + z - 1, y0); g.lineTo(x0 + z - 1, y0 + z - 1); g.lineTo(x0, y0 + z - 1); }
    g.stroke(); g.restore();
  }
  // Fähren
  for (const fe of G.ferries || []) {
    const T = G.board[fe.x + "," + fe.y];
    if (!T) continue;
    const [ax, ay, cx, cy] = pierEnd(T, fe.x, fe.y, fe.a), [bx, by] = pierEnd(T, fe.x, fe.y, fe.b);
    const P = (X, Y) => toScreen(cam, w, h, X, Y);
    const [a1, a2] = P(ax, ay), [b1, b2] = P(bx, by), [c1, c2] = P(cx, cy);
    ferryArt(g, a1, a2, b1, b2, c1, c2, z * 0.2);
  }
  if (opts.ferryPrev) {
    const fe = opts.ferryPrev, T = G.board[fe.x + "," + fe.y];
    if (T && fe.a != null && fe.b != null) {
      const [ax, ay, cx, cy] = pierEnd(T, fe.x, fe.y, fe.a), [bx, by] = pierEnd(T, fe.x, fe.y, fe.b);
      const P = (X, Y) => toScreen(cam, w, h, X, Y);
      const [a1, a2] = P(ax, ay), [b1, b2] = P(bx, by), [c1, c2] = P(cx, cy);
      ferryArt(g, a1, a2, b1, b2, c1, c2, z * 0.2, 0.55 + 0.35 * pulse);
    }
  }
  // Goldbarren
  for (const [k, n] of Object.entries(G.gold || {})) {
    if (!n) continue;
    const [x, y] = k.split(",").map(Number), [sx, sy] = toScreen(cam, w, h, x, y);
    if (vis(sx, sy)) goldBars(g, sx - z * 0.3, sy - z * 0.33, z * 0.26, n);
  }
  // zuletzt gelegtes Plättchen
  const lastPl = G.prevPlace;
  if (lastPl && opts.lastColor) {
    const [sx, sy] = toScreen(cam, w, h, lastPl.x, lastPl.y);
    g.save(); g.strokeStyle = opts.lastColor; g.lineWidth = Math.max(2, z * 0.04); rrect(g, sx - z / 2 + 1, sy - z / 2 + 1, z - 2, z - 2, z * 0.04); g.stroke(); g.restore();
  }
  // hervorgehobene Plättchen (z. B. Goldbarren, Fluglandeplatz)
  if (opts.hiTiles) for (const [x, y, col] of opts.hiTiles) {
    const [sx, sy] = toScreen(cam, w, h, x, y);
    g.save(); g.fillStyle = col ? col.replace("1)", (0.15 + 0.15 * pulse) + ")") : "rgba(255,215,64," + (0.18 + 0.18 * pulse) + ")"; g.fillRect(sx - z / 2, sy - z / 2, z, z);
    g.strokeStyle = col || "#ffd740"; g.lineWidth = Math.max(2, z * 0.035); rrect(g, sx - z / 2 + 2, sy - z / 2 + 2, z - 4, z - 4, z * 0.05); g.stroke(); g.restore();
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
  // Figuren (mehrere am selben Ort leicht versetzt)
  const stack = {};
  for (const m of G.meeples) {
    const T = G.board[m.x + "," + m.y];
    const [fx, fy] = featPos(T.t, T.r, m.fi);
    const sk = m.x + "," + m.y + "," + m.fi;
    const n = stack[sk] = (stack[sk] || 0) + 1;
    const off = (m.t === "builder" || m.t === "pig") ? [0.13, 0.09] : n > 1 ? [(n - 1) * 0.09, -(n - 1) * 0.03] : [0, 0];
    const [sx, sy] = toScreen(cam, w, h, m.x + fx + off[0], m.y + fy + off[1]);
    if (!vis(sx, sy)) continue;
    const kind = rot(T.t, T.r).feats[m.fi].k;
    let k = z * 0.24, alpha = 1;
    if (m.t === "builder" || m.t === "pig") k *= 0.82;
    if (A && A.meeples[sk] != null && n === stack[sk]) { const p = Math.min(1, Math.max(0, (A.now - A.meeples[sk]) / 300)); if (p <= 0) continue; k *= 1 + 0.6 * (1 - p); alpha = p; }
    meeple(g, sx, sy - (kind === "field" ? 0 : k * 0.1), k, G.players[m.p].color, { lying: kind === "field" && m.t !== "pig", alpha, type: m.t });
  }
  // Magier und Hexe
  for (const fig of ["mage", "witch"]) {
    const M = G[fig];
    if (!M) continue;
    const T = G.board[M.x + "," + M.y];
    if (!T) continue;
    const [fx, fy] = featPos(T.t, T.r, M.fi);
    const [sx, sy] = toScreen(cam, w, h, M.x + fx - 0.14, M.y + fy - 0.06);
    if (vis(sx, sy)) magicFigure(g, sx, sy, z * 0.25, fig);
  }
  // zurückkehrende Figuren (hochfliegen und verblassen)
  if (A && A.leaving) for (const L of A.leaving) {
    const p = (A.now - L.t0) / 700;
    if (p < 0 || p > 1) continue;
    const [sx, sy] = toScreen(cam, w, h, L.x, L.y);
    meeple(g, sx, sy - p * z * 0.6, z * 0.24, L.color, { alpha: 1 - p, type: L.type });
  }
  // Flug
  if (A && A.flights) for (const F of A.flights) {
    const p = (A.now - F.t0) / 900;
    if (p < 0 || p > 1.3) continue;
    const q = Math.min(1, p), e = q < 0.5 ? 2 * q * q : 1 - Math.pow(-2 * q + 2, 2) / 2;
    const x = F.from[0] + (F.to[0] - F.from[0]) * e, y = F.from[1] + (F.to[1] - F.from[1]) * e - Math.sin(q * Math.PI) * 0.8;
    const [sx, sy] = toScreen(cam, w, h, x, y);
    flier(g, sx, sy, z * 0.12, F.dir);
    meeple(g, sx, sy - z * 0.12, z * 0.2, F.color, { alpha: F.ok || p < 1 ? 1 : Math.max(0, 1.3 - p) * 3 });
  }
  // Vignette
  const vg = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.hypot(w, h) * 0.62);
  vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(1, "rgba(15,8,0,.42)");
  g.fillStyle = vg; g.fillRect(0, 0, w, h);
  // Vorschau-Plättchen
  if (opts.ghost) {
    const gh = opts.ghost, [sx, sy] = toScreen(cam, w, h, gh.x, gh.y);
    drawTile(g, gh.t, gh.r, sx, sy, z, gh.tent ? 0.95 : 0.7);
    g.save(); g.strokeStyle = gh.ok ? (gh.tent ? "rgba(255,255,255," + (0.6 + 0.4 * pulse) + ")" : "#9be37a") : "#ff6b6b";
    g.lineWidth = Math.max(2, z * 0.045); rrect(g, sx - z / 2 + 1, sy - z / 2 + 1, z - 2, z - 2, z * 0.05); g.stroke(); g.restore();
    if (!gh.ok) { g.save(); g.fillStyle = "rgba(220,40,40,.28)"; g.fillRect(sx - z / 2, sy - z / 2, z, z); g.restore(); }
    if (gh.tent && z > 40) {
      g.save(); g.translate(sx + z * 0.38, sy - z * 0.38);
      g.fillStyle = "rgba(20,25,20,.8)"; g.beginPath(); g.arc(0, 0, z * 0.11, 0, Math.PI * 2); g.fill();
      g.strokeStyle = "#fff"; g.lineWidth = Math.max(1.5, z * 0.018); g.beginPath(); g.arc(0, 0, z * 0.055, -Math.PI * 0.2, Math.PI * 1.3); g.stroke();
      g.beginPath(); g.moveTo(z * 0.055 * Math.cos(-0.63) + z * 0.025, z * 0.055 * Math.sin(-0.63)); g.lineTo(z * 0.055 * Math.cos(-0.63), z * 0.055 * Math.sin(-0.63)); g.lineTo(z * 0.055 * Math.cos(-0.63), z * 0.055 * Math.sin(-0.63) + z * 0.03); g.stroke();
      g.restore();
    }
  }
  // Plätze (Figuren, Steg, Auswahl)
  if (opts.spots) for (const sp of opts.spots) {
    const [sx, sy] = toScreen(cam, w, h, sp.x, sp.y);
    if (!vis(sx, sy)) continue;
    const hov = opts.hoverSpot === sp.id, on = sp.on;
    if ((on || hov) && sp.t && sp.t !== "dot") {
      if (sp.t === "mage" || sp.t === "witch") magicFigure(g, sx, sy, z * 0.25, sp.t, on ? 1 : 0.75);
      else if (sp.t === "fly") { flier(g, sx, sy, z * 0.12, sp.dir || 0); meeple(g, sx, sy - z * 0.1, z * 0.2, opts.meepleColor, { alpha: on ? 1 : 0.7 }); }
      else meeple(g, sx, sy, z * 0.24, sp.color || opts.meepleColor, { lying: sp.kind === "field" && sp.t !== "pig", alpha: on ? 1 : 0.7, type: sp.t });
    } else {
      const r = Math.max(7, z * (sp.small ? 0.06 : 0.085));
      g.save(); g.fillStyle = sp.fill || ("rgba(255,255,255," + (0.35 + 0.3 * pulse) + ")"); g.strokeStyle = hov ? "#fff" : "rgba(0,0,0,.5)"; g.lineWidth = hov ? 2.5 : 1.5;
      g.beginPath(); g.arc(sx, sy, hov ? r * 1.25 : r, 0, Math.PI * 2); g.fill(); g.stroke();
      if (sp.label) { g.font = "800 " + Math.round(r * 1.1) + "px system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = "#1b1b1b"; g.fillText(sp.label, sx, sy + 0.5); }
      g.restore();
    }
  }
  // Würfel des Fluggeräts
  if (A && A.die && A.now - A.die.t0 < 2200) {
    const p = (A.now - A.die.t0) / 2200, [sx, sy] = toScreen(cam, w, h, A.die.x, A.die.y), s = Math.max(28, z * 0.38);
    const v = A.now - A.die.t0 < 500 ? 1 + Math.floor((A.now / 70) % 3) : A.die.v;
    g.save(); g.globalAlpha = p > 0.85 ? (1 - p) / 0.15 : 1; g.translate(sx, sy - z * 0.55); g.rotate(A.now - A.die.t0 < 500 ? (A.now / 60) % 6 : 0);
    g.fillStyle = "#fffdf6"; g.strokeStyle = "#333"; g.lineWidth = 2; rrect(g, -s / 2, -s / 2, s, s, s * 0.18); g.fill(); g.stroke();
    g.fillStyle = "#222"; g.font = "800 " + Math.round(s * 0.62) + "px system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(String(v), 0, 1);
    g.restore();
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
export { DX8, DY8 };
