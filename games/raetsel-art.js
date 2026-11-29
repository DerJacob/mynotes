// =====================================================================
// Denkspiele – Zeichnungen: Fluss-Landschaft, Schlucht bei Nacht, Boot, Floß,
// Brücke, Lampe, Figuren und Krüge. Alles eigene, einfache Formen.
// Figuren: Füße bei (x, y), Höhe etwa s Pixel.
// =====================================================================

export const TINTS = ["#d9534f", "#3f7fd6", "#3fa45b", "#8a5cc2", "#e08a2c"];
const SKIN = "#f2c9a0", SKIN_D = "#d9a77c";

function rr(g, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
const hash = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

// =====================================================================
// Landschaft am Fluss (Tag)
// =====================================================================
/** Geometrie der Fluss-Szene */
export function riverGeo(W, H) {
  const narrow = W / H < 1.25;
  const bank = narrow ? 0.35 : 0.315;
  return { W, H, horizon: H * (narrow ? 0.2 : 0.27), riverL: W * bank, riverR: W * (1 - bank), water: H * (narrow ? 0.6 : 0.64) };
}
export function drawRiver(g, geo, t) {
  const { W, H, horizon, riverL, riverR } = geo;
  // Himmel
  let gr = g.createLinearGradient(0, 0, 0, horizon);
  gr.addColorStop(0, "#7fc1ef"); gr.addColorStop(1, "#d6eefb");
  g.fillStyle = gr; g.fillRect(0, 0, W, horizon + 2);
  // Sonne
  const sx = W * 0.82, sy = horizon * 0.42, sr = Math.max(14, horizon * 0.2);
  gr = g.createRadialGradient(sx, sy, sr * 0.3, sx, sy, sr * 2.6);
  gr.addColorStop(0, "rgba(255,244,190,.9)"); gr.addColorStop(1, "rgba(255,244,190,0)");
  g.fillStyle = gr; g.fillRect(sx - sr * 3, sy - sr * 3, sr * 6, sr * 6);
  g.fillStyle = "#ffe27a"; g.beginPath(); g.arc(sx, sy, sr, 0, Math.PI * 2); g.fill();
  // Wolken
  for (let k = 0; k < 3; k++) {
    const cx = ((hash(k) * W + t * 0.006 * (1 + k * 0.4)) % (W + 200)) - 100, cy = horizon * (0.25 + hash(k + 7) * 0.35), cs = horizon * (0.13 + hash(k + 3) * 0.06);
    g.fillStyle = "rgba(255,255,255,.88)";
    g.beginPath();
    g.arc(cx, cy, cs, 0, Math.PI * 2); g.arc(cx + cs * 1.1, cy - cs * 0.3, cs * 1.2, 0, Math.PI * 2); g.arc(cx + cs * 2.3, cy, cs * 0.95, 0, Math.PI * 2);
    g.rect(cx, cy, cs * 2.3, cs * 0.9);
    g.fill();
  }
  // Hügel am Horizont
  const hill = (col, base, amp, seed) => {
    g.fillStyle = col; g.beginPath(); g.moveTo(0, H);
    for (let x = 0; x <= W; x += 8) g.lineTo(x, base - amp * (0.55 + 0.45 * Math.sin(x / W * 5.2 + seed) * Math.cos(x / W * 2.3 + seed * 2)));
    g.lineTo(W, H); g.closePath(); g.fill();
  };
  hill("#a9d39a", horizon + 2, horizon * 0.35, 1.3);
  hill("#8cc47c", horizon + horizon * 0.12, horizon * 0.2, 4.1);
  // Wiese
  gr = g.createLinearGradient(0, horizon, 0, H);
  gr.addColorStop(0, "#86c46d"); gr.addColorStop(1, "#5f9f4c");
  g.fillStyle = gr; g.fillRect(0, horizon + horizon * 0.1, W, H);
  // Bäume hinten
  for (let k = 0; k < 9; k++) {
    const x = hash(k + 20) * W, y = horizon + horizon * (0.08 + hash(k + 40) * 0.12), s = horizon * (0.16 + hash(k + 60) * 0.1);
    if (x > riverL - 10 && x < riverR + 10) continue;
    g.fillStyle = "#6b4a2f"; g.fillRect(x - s * 0.08, y - s * 0.6, s * 0.16, s * 0.6);
    g.fillStyle = k % 2 ? "#4f9a4a" : "#5aa957";
    g.beginPath(); g.arc(x, y - s * 0.85, s * 0.45, 0, Math.PI * 2); g.arc(x - s * 0.25, y - s * 0.65, s * 0.32, 0, Math.PI * 2); g.arc(x + s * 0.27, y - s * 0.62, s * 0.3, 0, Math.PI * 2); g.fill();
  }
  // Fluss (von hinten schmal nach vorne breit)
  const top = horizon + horizon * 0.1;
  const edge = (side, y) => {
    const f = (y - top) / (H - top), wob = Math.sin(y * 0.035 + side * 2) * 4;
    return side < 0 ? riverL + (1 - f) * (W * 0.08) + wob : riverR - (1 - f) * (W * 0.08) + wob;
  };
  g.beginPath();
  for (let y = top; y <= H; y += 6) g.lineTo(edge(-1, y), y);
  for (let y = H; y >= top; y -= 6) g.lineTo(edge(1, y), y);
  g.closePath();
  gr = g.createLinearGradient(0, top, 0, H);
  gr.addColorStop(0, "#7ab8de"); gr.addColorStop(0.5, "#3f8cc4"); gr.addColorStop(1, "#2a6fa6");
  g.fillStyle = gr; g.fill();
  // Ufersaum (Sand)
  g.lineWidth = Math.max(3, W * 0.006); g.strokeStyle = "#d9c38e";
  for (const side of [-1, 1]) { g.beginPath(); for (let y = top; y <= H; y += 6) g.lineTo(edge(side, y) + side * -1, y); g.stroke(); }
  // Wellen
  g.save(); g.clip();
  g.strokeStyle = "rgba(255,255,255,.45)"; g.lineWidth = 1.6; g.lineCap = "round";
  for (let k = 0; k < 22; k++) {
    const y = top + (H - top) * hash(k + 90), x0 = riverL + (riverR - riverL) * hash(k + 120), len = 10 + 18 * hash(k + 150);
    const dx = ((t * 0.02 * (0.5 + hash(k))) % (riverR - riverL + 60)) - 30;
    const x = riverL + ((x0 - riverL + dx) % (riverR - riverL + 40)) - 20;
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + len / 2, y - 3, x + len, y); g.stroke();
  }
  g.restore();
  // Schilf und Steine am Ufer
  for (let k = 0; k < 10; k++) {
    const side = k % 2 ? 1 : -1, y = top + (H - top) * (0.1 + hash(k + 200) * 0.85), x = edge(side, y) - side * (6 + hash(k + 230) * 10);
    if (hash(k + 260) < 0.5) {
      g.strokeStyle = "#4e7f3a"; g.lineWidth = 2;
      for (let j = -2; j <= 2; j++) { g.beginPath(); g.moveTo(x + j * 2.5, y); g.quadraticCurveTo(x + j * 4, y - 12, x + j * 5 + side * 2, y - 20 - hash(k + j) * 8); g.stroke(); }
      g.fillStyle = "#7a4e2a"; g.fillRect(x - 1.5, y - 26, 3, 8);
    } else {
      g.fillStyle = "#9aa1a6"; g.beginPath(); g.ellipse(x, y, 7, 4.5, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = "#b8bfc4"; g.beginPath(); g.ellipse(x - 1.5, y - 1.5, 4, 2.2, 0, 0, Math.PI * 2); g.fill();
    }
  }
  // Grasbüschel auf den Wiesen
  g.strokeStyle = "rgba(60,110,45,.55)"; g.lineWidth = 1.4;
  for (let k = 0; k < 40; k++) {
    const x = hash(k + 300) * W, y = top + (H - top) * hash(k + 330);
    if (x > edge(-1, y) - 4 && x < edge(1, y) + 4) continue;
    g.beginPath(); g.moveTo(x - 3, y); g.lineTo(x - 4, y - 6); g.moveTo(x, y); g.lineTo(x, y - 8); g.moveTo(x + 3, y); g.lineTo(x + 4, y - 6); g.stroke();
  }
  return { edge };
}
/** Steg am Ufer */
export function dock(g, x, y, w, side) {
  g.fillStyle = "#7d5634";
  for (let k = 0; k < 2; k++) g.fillRect(x + (side < 0 ? w * 0.15 : w * 0.75) + k * 6 - 3, y - 2, 4, 18);
  g.fillStyle = "#a8774a"; rr(g, x, y - 6, w, 7, 2); g.fill();
  g.strokeStyle = "rgba(0,0,0,.25)"; g.lineWidth = 1;
  for (let k = 1; k < 6; k++) { g.beginPath(); g.moveTo(x + w * k / 6, y - 6); g.lineTo(x + w * k / 6, y + 1); g.stroke(); }
}

// =====================================================================
// Schlucht bei Nacht
// =====================================================================
export function bridgeGeo(W, H) {
  const narrow = W / H < 1.25;
  const gapL = W * (narrow ? 0.35 : 0.33), gapR = W * (narrow ? 0.65 : 0.67);
  const top = H * (narrow ? 0.4 : 0.43);
  return { W, H, gapL, gapR, top, sag: H * 0.07, riverL: gapL, riverR: gapR };
}
export function bridgeY(geo, x) {
  const { gapL, gapR, top, sag } = geo;
  if (x <= gapL || x >= gapR) return top;
  const f = (x - gapL) / (gapR - gapL);
  return top + sag * 4 * f * (1 - f);
}
export function drawGorge(g, geo, t) {
  const { W, H, gapL, gapR, top } = geo;
  let gr = g.createLinearGradient(0, 0, 0, H);
  gr.addColorStop(0, "#0b1430"); gr.addColorStop(0.6, "#1b2a55"); gr.addColorStop(1, "#253663");
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  // Sterne
  for (let k = 0; k < 70; k++) {
    const x = hash(k + 1) * W, y = hash(k + 50) * top * 0.95, tw = 0.5 + 0.5 * Math.sin(t * 0.002 + k);
    g.fillStyle = "rgba(255,255,240," + (0.35 + 0.55 * tw * hash(k + 9)) + ")";
    g.fillRect(x, y, 1.6, 1.6);
  }
  // Mond
  const mx = W * 0.16, my = top * 0.3, mr = Math.max(12, top * 0.12);
  gr = g.createRadialGradient(mx, my, mr * 0.5, mx, my, mr * 3);
  gr.addColorStop(0, "rgba(220,230,255,.35)"); gr.addColorStop(1, "rgba(220,230,255,0)");
  g.fillStyle = gr; g.fillRect(mx - mr * 3, my - mr * 3, mr * 6, mr * 6);
  g.fillStyle = "#eef0ff"; g.beginPath(); g.arc(mx, my, mr, 0, Math.PI * 2); g.fill();
  g.fillStyle = "#0b1430"; g.beginPath(); g.arc(mx + mr * 0.45, my - mr * 0.15, mr * 0.9, 0, Math.PI * 2); g.fill();
  // Berge hinten
  g.fillStyle = "#16224a"; g.beginPath(); g.moveTo(0, top);
  for (let x = 0; x <= W; x += 10) g.lineTo(x, top - top * (0.25 + 0.2 * Math.sin(x / W * 7 + 1) * Math.cos(x / W * 3)));
  g.lineTo(W, top); g.closePath(); g.fill();
  // Schlucht: Tiefe
  gr = g.createLinearGradient(0, top, 0, H);
  gr.addColorStop(0, "#0e1733"); gr.addColorStop(1, "#04070f");
  g.fillStyle = gr; g.fillRect(gapL - 20, top, gapR - gapL + 40, H - top);
  // Felsen links und rechts
  const cliff = (x0, x1, side) => {
    g.fillStyle = "#3d4a5e";
    g.beginPath(); g.moveTo(x0, top); g.lineTo(x1, top);
    const edgeX = side < 0 ? x1 : x0;
    for (let y = top; y <= H; y += 14) g.lineTo(edgeX - side * (8 * Math.sin(y * 0.09) + (y - top) * 0.06), y);
    g.lineTo(side < 0 ? x0 : x1, H); g.closePath(); g.fill();
    // Plateau-Oberfläche
    gr = g.createLinearGradient(0, top, 0, H);
    gr.addColorStop(0, "#4b5d43"); gr.addColorStop(0.12, "#3e4f39"); gr.addColorStop(1, "#2b3829");
    g.fillStyle = gr; g.fillRect(side < 0 ? x0 : x0 + 14, top, x1 - x0 - 14, H - top);
    g.fillStyle = "#5a7050"; g.fillRect(side < 0 ? x0 : x0 + 10, top - 3, x1 - x0 - 10, 6);
    // Felsstreifen an der Kante
    g.strokeStyle = "rgba(0,0,0,.25)"; g.lineWidth = 1.5;
    for (let k = 0; k < 6; k++) { const y = top + 20 + k * (H - top) / 6; g.beginPath(); g.moveTo(edgeX - side * 4, y); g.lineTo(edgeX - side * 22, y + 8); g.stroke(); }
  };
  cliff(0, gapL, -1); cliff(gapR, W, 1);
  // Bäume (Silhouetten)
  g.fillStyle = "#18241a";
  for (let k = 0; k < 6; k++) {
    const side = k % 2 ? 1 : -1, x = side < 0 ? gapL * (0.1 + hash(k + 70) * 0.6) : gapR + (W - gapR) * (0.3 + hash(k + 70) * 0.6), s = top * (0.22 + hash(k + 80) * 0.12);
    g.beginPath(); g.moveTo(x, top - s); g.lineTo(x - s * 0.3, top); g.lineTo(x + s * 0.3, top); g.closePath(); g.fill();
  }
}
/** Hängebrücke über die Schlucht */
export function drawBridge(g, geo, t, sway = 0) {
  const { gapL, gapR, top, sag, H } = geo;
  const s = Math.max(1, H / 420);
  const post = (x) => { g.fillStyle = "#5b3b22"; g.fillRect(x - 4 * s, top - 34 * s, 8 * s, 36 * s); g.fillStyle = "#7a5131"; g.fillRect(x - 5 * s, top - 37 * s, 10 * s, 5 * s); };
  post(gapL - 6 * s); post(gapR + 6 * s);
  // Bretter
  const n = 22;
  for (let k = 0; k < n; k++) {
    const x = gapL + (gapR - gapL) * (k + 0.5) / n, y = bridgeY(geo, x) + Math.sin(t * 0.004 + k * 0.5) * sway;
    g.fillStyle = k % 3 ? "#8d6239" : "#7a5230";
    g.fillRect(x - (gapR - gapL) / n * 0.44, y - 3 * s, (gapR - gapL) / n * 0.88, 6 * s);
  }
  // Seile
  g.strokeStyle = "#c9a874"; g.lineWidth = 2 * s;
  for (const off of [0, -26 * s]) {
    g.beginPath();
    for (let x = gapL - 6 * s; x <= gapR + 6 * s; x += 6) g.lineTo(x, bridgeY(geo, x) + off * (1 - 0.35 * Math.sin(Math.PI * Math.min(1, Math.max(0, (x - gapL) / (gapR - gapL))))));
    g.stroke();
  }
  g.lineWidth = 1 * s;
  for (let k = 1; k < 12; k++) {
    const x = gapL + (gapR - gapL) * k / 12, y = bridgeY(geo, x);
    g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - 26 * s * (1 - 0.35 * Math.sin(Math.PI * k / 12))); g.stroke();
  }
}
/** Dunkelheit mit Lichtkreis um die Lampe */
let darkCv = null;
export function darkness(g, W, H, lx, ly, radius, amount) {
  if (!darkCv) darkCv = document.createElement("canvas");
  if (darkCv.width !== Math.round(W) || darkCv.height !== Math.round(H)) { darkCv.width = Math.round(W); darkCv.height = Math.round(H); }
  const d = darkCv.getContext("2d");
  d.setTransform(1, 0, 0, 1, 0, 0);
  d.globalCompositeOperation = "source-over";
  d.clearRect(0, 0, W, H);
  d.fillStyle = "rgba(3,6,18," + amount + ")"; d.fillRect(0, 0, W, H);
  if (radius > 0) {
    d.globalCompositeOperation = "destination-out";
    const gr = d.createRadialGradient(lx, ly, radius * 0.15, lx, ly, radius);
    gr.addColorStop(0, "rgba(0,0,0,1)"); gr.addColorStop(0.55, "rgba(0,0,0,.75)"); gr.addColorStop(1, "rgba(0,0,0,0)");
    d.fillStyle = gr; d.beginPath(); d.arc(lx, ly, radius, 0, Math.PI * 2); d.fill();
  }
  g.drawImage(darkCv, 0, 0, W, H);
  if (radius > 0) {
    const gr = g.createRadialGradient(lx, ly, 0, lx, ly, radius * 0.7);
    gr.addColorStop(0, "rgba(255,200,90,.22)"); gr.addColorStop(1, "rgba(255,200,90,0)");
    g.fillStyle = gr; g.fillRect(lx - radius, ly - radius, radius * 2, radius * 2);
  }
}
/** Laterne (Griff oben bei x, y) */
export function lantern(g, x, y, s, on, flick = 0) {
  g.save(); g.translate(x, y);
  g.strokeStyle = "#2a2a2a"; g.lineWidth = s * 0.06;
  g.beginPath(); g.arc(0, s * 0.12, s * 0.14, Math.PI, 0); g.stroke();
  g.fillStyle = "#3a3a3a"; rr(g, -s * 0.2, s * 0.12, s * 0.4, s * 0.09, s * 0.03); g.fill();
  g.fillStyle = on ? "rgba(255,214,110," + (0.9 - flick * 0.4) + ")" : "#4a4a52";
  rr(g, -s * 0.16, s * 0.2, s * 0.32, s * 0.36, s * 0.05); g.fill();
  if (on) { g.fillStyle = "rgba(255,250,220,.9)"; g.beginPath(); g.ellipse(0, s * 0.4, s * 0.05, s * 0.09, 0, 0, Math.PI * 2); g.fill(); }
  g.strokeStyle = "#2a2a2a"; g.lineWidth = s * 0.03;
  g.beginPath(); g.moveTo(0, s * 0.2); g.lineTo(0, s * 0.56); g.stroke();
  g.fillStyle = "#3a3a3a"; rr(g, -s * 0.2, s * 0.55, s * 0.4, s * 0.08, s * 0.03); g.fill();
  g.restore();
}

// =====================================================================
// Boot und Floß (Mitte bei x, Wasserlinie bei y, Länge len)
// =====================================================================
export function boat(g, x, y, len, opt = {}) {
  const { raft = false, oar = 0, dir = 1, rock = 0 } = opt;
  g.save(); g.translate(x, y); g.rotate(rock);
  const h = len * 0.2;
  if (raft) {
    const n = 6, lw = len / n;
    for (let k = 0; k < n; k++) {
      const lx = -len / 2 + k * lw;
      g.fillStyle = k % 2 ? "#9b6b3f" : "#8a5e36"; rr(g, lx + 1, -h * 0.5, lw - 2, h * 0.95, lw * 0.4); g.fill();
      g.fillStyle = "#b8875a"; g.beginPath(); g.ellipse(lx + lw / 2, -h * 0.5 + 2, lw * 0.38, 2.2, 0, 0, Math.PI * 2); g.fill();
    }
    g.fillStyle = "#d6c08b"; g.fillRect(-len / 2, -h * 0.15, len, h * 0.12); g.fillRect(-len / 2, h * 0.2, len, h * 0.1);
    g.strokeStyle = "#6b4626"; g.lineWidth = Math.max(2, len * 0.02); g.lineCap = "round";
    g.beginPath(); g.moveTo(dir * len * 0.36, -h * 2.6 - oar * 6); g.lineTo(dir * len * 0.5 + oar * 10, h * 1.4); g.stroke();
  } else {
    // Ruder (hinter dem Boot)
    g.strokeStyle = "#6b4626"; g.lineWidth = Math.max(2, len * 0.025); g.lineCap = "round";
    for (const s of [-1, 1]) {
      const sw = oar * 0.35;
      g.beginPath(); g.moveTo(s * len * 0.18, -h * 1.05); g.lineTo(s * len * (0.48 + sw * s * 0.1), h * 0.9 + Math.abs(sw) * 6); g.stroke();
      g.fillStyle = "#6b4626"; g.beginPath(); g.ellipse(s * len * (0.48 + sw * s * 0.1), h * 0.9 + Math.abs(sw) * 6, len * 0.05, len * 0.018, s * 0.5, 0, Math.PI * 2); g.fill();
    }
    // Innenseite (hintere Bordwand)
    g.fillStyle = "#5e381f"; rr(g, -len / 2 + len * 0.03, -h * 1.28, len * 0.94, h * 0.5, h * 0.2); g.fill();
    g.fillStyle = "#b07a4a"; rr(g, -len / 2 + len * 0.03, -h * 1.32, len * 0.94, 4, 2); g.fill();
  }
  g.restore();
}
/** Vordere Bordwand – nach den Passagieren zeichnen, damit sie „im“ Boot sitzen */
export function boatFront(g, x, y, len, opt = {}) {
  const { raft = false, rock = 0 } = opt;
  if (!raft) {
    g.save(); g.translate(x, y); g.rotate(rock);
    const h = len * 0.2;
    g.fillStyle = "#7a4a2a";
    g.beginPath(); g.moveTo(-len / 2, -h); g.lineTo(len / 2, -h);
    g.quadraticCurveTo(len / 2 - len * 0.04, h * 0.6, len / 2 - len * 0.2, h * 0.75);
    g.lineTo(-len / 2 + len * 0.2, h * 0.75);
    g.quadraticCurveTo(-len / 2 + len * 0.04, h * 0.6, -len / 2, -h); g.closePath(); g.fill();
    g.fillStyle = "#94603a"; g.beginPath(); g.moveTo(-len / 2 + 3, -h + 4); g.lineTo(len / 2 - 3, -h + 4); g.lineTo(len / 2 - len * 0.05, -h * 0.35); g.lineTo(-len / 2 + len * 0.05, -h * 0.35); g.closePath(); g.fill();
    g.fillStyle = "#c48a55"; rr(g, -len / 2 - 2, -h - 3, len + 4, 6, 3); g.fill();
    g.strokeStyle = "rgba(0,0,0,.25)"; g.lineWidth = 1; g.beginPath(); g.moveTo(-len * 0.42, h * 0.15); g.lineTo(len * 0.42, h * 0.15); g.stroke();
    g.restore();
  }
  // Wasser vor dem Boot
  g.fillStyle = "rgba(255,255,255,.35)";
  g.beginPath(); g.ellipse(x, y + len * 0.16, len * 0.55, len * 0.045, 0, 0, Math.PI * 2); g.fill();
}

// =====================================================================
// Figuren
// =====================================================================
/** Figur zeichnen. it: Eintrag aus raetsel-data (art, tint, old …); o: { flip, mood, sit, walk, alpha } */
export function figure(g, it, x, y, s, o = {}) {
  g.save();
  g.translate(x, y);
  if (o.flip) g.scale(-1, 1);
  if (o.alpha != null) g.globalAlpha = o.alpha;
  // Schatten
  if (!o.sit) { g.fillStyle = "rgba(0,0,0,.18)"; g.beginPath(); g.ellipse(0, 0, s * 0.22, s * 0.05, 0, 0, Math.PI * 2); g.fill(); }
  const art = ART[it.art] || ART.man;
  art(g, s, it, o);
  g.restore();
}
/** Gesicht: Augen und Mund je nach Stimmung */
function face(g, cx, cy, r, mood, opt = {}) {
  g.fillStyle = "#2a1f18";
  const ey = cy - r * 0.08, ex = r * 0.36;
  if (mood === "happy") {
    g.strokeStyle = "#2a1f18"; g.lineWidth = Math.max(1, r * 0.13);
    for (const s of [-1, 1]) { g.beginPath(); g.arc(cx + s * ex, ey + r * 0.05, r * 0.15, Math.PI * 1.1, Math.PI * 1.9); g.stroke(); }
  } else {
    const er = r * (mood === "scared" ? 0.15 : 0.11);
    for (const s of [-1, 1]) { g.beginPath(); g.arc(cx + s * ex, ey, er, 0, Math.PI * 2); g.fill(); }
    if (mood === "angry") {
      g.strokeStyle = "#2a1f18"; g.lineWidth = Math.max(1, r * 0.12);
      for (const s of [-1, 1]) { g.beginPath(); g.moveTo(cx + s * ex * 1.6, ey - r * 0.34); g.lineTo(cx + s * ex * 0.4, ey - r * 0.18); g.stroke(); }
    }
  }
  if (opt.noMouth) return;
  g.strokeStyle = "#7a3a2a"; g.lineWidth = Math.max(1, r * 0.11);
  g.beginPath();
  if (mood === "scared") { g.fillStyle = "#5a2a1f"; g.ellipse(cx, cy + r * 0.42, r * 0.14, r * 0.18, 0, 0, Math.PI * 2); g.fill(); }
  else if (mood === "angry") { g.moveTo(cx - r * 0.25, cy + r * 0.48); g.lineTo(cx + r * 0.25, cy + r * 0.42); g.stroke(); }
  else { g.arc(cx, cy + r * 0.2, r * (mood === "happy" ? 0.36 : 0.26), Math.PI * 0.2, Math.PI * 0.8); g.stroke(); }
}
/**
 * Mensch. p: { shirt, pants, dress, hair, hairStyle, hat, beard, mask, stripes, kid, old, armor, shield, plume, cane }
 */
function person(g, s, p, o) {
  const u = s / 100;
  const step = o.walk ? Math.sin(o.walk) : 0;
  const bob = o.jump ? -Math.abs(Math.sin(o.jump)) * 14 * u : 0;
  g.translate(0, bob);
  const lean = p.old ? 0.08 : 0;
  g.rotate(lean);
  const skin = p.skin || SKIN;
  // Beine
  if (!o.sit) {
    g.fillStyle = p.pants || "#3b3f4a";
    const lg = (dx, a) => { g.save(); g.translate(dx, -38 * u); g.rotate(a); g.fillRect(-4.5 * u, 0, 9 * u, 37 * u); g.fillStyle = "#2a2522"; g.beginPath(); g.ellipse(2 * u, 37 * u, 7 * u, 3.5 * u, 0, 0, Math.PI * 2); g.fill(); g.restore(); g.fillStyle = p.pants || "#3b3f4a"; };
    lg(-6 * u, step * 0.35); lg(6 * u, -step * 0.35);
    if (p.shorts) { g.fillStyle = skin; g.fillRect(-10 * u, -16 * u, 7 * u, 10 * u); g.fillRect(3 * u, -16 * u, 7 * u, 10 * u); }
  } else {
    // sitzend: Oberschenkel nach vorn, Körper tiefer (Hüfte beim Ankerpunkt)
    g.fillStyle = p.pants || "#3b3f4a"; rr(g, -8 * u, -10 * u, 26 * u, 10 * u, 4 * u); g.fill();
    g.translate(0, 34 * u);
  }
  // Körper
  if (p.dress) {
    g.fillStyle = p.dress;
    g.beginPath(); g.moveTo(-14 * u, -70 * u); g.lineTo(14 * u, -70 * u); g.lineTo(22 * u, (o.sit ? -34 : -22) * u); g.lineTo(-22 * u, (o.sit ? -34 : -22) * u); g.closePath(); g.fill();
    g.fillStyle = "rgba(255,255,255,.25)"; g.fillRect(-20 * u, (o.sit ? -38 : -27) * u, 40 * u, 3 * u);
  } else {
    g.fillStyle = p.armor ? "#b9c2cc" : p.shirt || "#5a8fd0";
    rr(g, -16 * u, -70 * u, 32 * u, 34 * u, 8 * u); g.fill();
    if (p.stripes) { g.fillStyle = "#f4f4f4"; for (let k = 0; k < 4; k++) g.fillRect(-16 * u, (-66 + k * 8) * u, 32 * u, 3.5 * u); }
    if (p.armor) { g.strokeStyle = "#7d8792"; g.lineWidth = 1.5 * u; g.beginPath(); g.moveTo(0, -68 * u); g.lineTo(0, -38 * u); g.moveTo(-15 * u, -50 * u); g.lineTo(15 * u, -50 * u); g.stroke(); }
    if (p.bib) { g.fillStyle = p.bib; rr(g, -11 * u, -60 * u, 22 * u, 24 * u, 3 * u); g.fill(); g.fillRect(-16 * u, -40 * u, 32 * u, 5 * u); g.strokeStyle = p.bib; g.lineWidth = 3 * u; g.beginPath(); g.moveTo(-9 * u, -60 * u); g.lineTo(-12 * u, -70 * u); g.moveTo(9 * u, -60 * u); g.lineTo(12 * u, -70 * u); g.stroke(); }
    if (p.belt) { g.fillStyle = p.belt; g.fillRect(-16 * u, -42 * u, 32 * u, 4 * u); g.fillStyle = "#d8b24a"; g.fillRect(-3 * u, -42.5 * u, 6 * u, 5 * u); }
    if (p.badge) { g.fillStyle = "#f2c94c"; g.beginPath(); g.arc(-7 * u, -60 * u, 3 * u, 0, Math.PI * 2); g.fill(); }
  }
  // Arme
  const arm = (sx, a) => {
    g.save(); g.translate(sx * 15 * u, -66 * u); g.rotate(a);
    g.strokeStyle = p.armor ? "#a3adb8" : p.dress || p.shirt || "#5a8fd0"; g.lineWidth = 7 * u; g.lineCap = "round";
    g.beginPath(); g.moveTo(0, 0); g.lineTo(0, 24 * u); g.stroke();
    g.fillStyle = skin; g.beginPath(); g.arc(0, 27 * u, 4 * u, 0, Math.PI * 2); g.fill();
    g.restore();
  };
  const up = o.jump ? 2.6 : 0, angry = o.mood === "angry" ? 0.9 : 0, scared = o.mood === "scared" ? 2.4 : 0;
  arm(-1, 0.22 + step * 0.3 + up + scared);
  arm(1, -0.22 - step * 0.3 - up - angry - scared);
  // Schild / Stock / Sack
  if (p.shield) {
    g.fillStyle = p.shield; g.strokeStyle = "#5a5f66"; g.lineWidth = 2 * u;
    g.beginPath(); g.moveTo(-26 * u, -62 * u); g.lineTo(-8 * u, -62 * u); g.lineTo(-8 * u, -46 * u); g.quadraticCurveTo(-12 * u, -36 * u, -17 * u, -33 * u); g.quadraticCurveTo(-22 * u, -36 * u, -26 * u, -46 * u); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = "#fff"; g.fillRect(-18.5 * u, -59 * u, 3 * u, 20 * u); g.fillRect(-23 * u, -52 * u, 12 * u, 3 * u);
  }
  if (p.cane && !o.sit) { g.strokeStyle = "#6b4626"; g.lineWidth = 3 * u; g.beginPath(); g.moveTo(19 * u, -42 * u); g.lineTo(23 * u, 0); g.stroke(); }
  if (p.sack) { g.fillStyle = "#b89b6a"; g.beginPath(); g.ellipse(20 * u, -64 * u, 10 * u, 12 * u, 0.4, 0, Math.PI * 2); g.fill(); g.fillStyle = "#8a7046"; g.fillRect(15 * u, -77 * u, 6 * u, 4 * u); }
  // Kopf
  const hy = -84 * u, hr = 13 * u;
  g.fillStyle = skin; g.fillRect(-4 * u, -73 * u, 8 * u, 5 * u);
  if (p.helmet) {
    g.fillStyle = "#c3ccd6"; g.beginPath(); g.arc(0, hy, hr * 1.08, Math.PI, 0); g.lineTo(hr * 1.08, hy + hr * 0.9); g.lineTo(-hr * 1.08, hy + hr * 0.9); g.closePath(); g.fill();
    g.strokeStyle = "#7d8792"; g.lineWidth = 1.5 * u; g.stroke();
    g.fillStyle = "#2b2f36"; g.fillRect(-hr * 0.75, hy - hr * 0.1, hr * 1.5, hr * 0.22);
    g.fillStyle = p.plume; g.beginPath(); g.moveTo(0, hy - hr); g.quadraticCurveTo(-hr * 1.6, hy - hr * 2.2, -hr * 1.4, hy - hr * 0.6); g.quadraticCurveTo(-hr * 0.8, hy - hr * 1.4, 0, hy - hr); g.fill();
    if (o.mood === "scared") { g.fillStyle = "#fff"; g.fillRect(-hr * 0.5, hy - hr * 0.06, hr * 0.25, hr * 0.14); g.fillRect(hr * 0.25, hy - hr * 0.06, hr * 0.25, hr * 0.14); }
  } else {
    g.fillStyle = skin; g.beginPath(); g.arc(0, hy, hr, 0, Math.PI * 2); g.fill();
    g.fillStyle = SKIN_D; g.beginPath(); g.arc(-hr * 0.95, hy + hr * 0.05, hr * 0.22, 0, Math.PI * 2); g.arc(hr * 0.95, hy + hr * 0.05, hr * 0.22, 0, Math.PI * 2); g.fill();
    // Haare
    if (p.hair) {
      g.fillStyle = p.hair;
      g.beginPath(); g.arc(0, hy - hr * 0.1, hr * 1.04, Math.PI * 1.05, Math.PI * 1.95); g.closePath(); g.fill();
      if (p.hairStyle === "long") { rr(g, -hr * 1.1, hy - hr * 0.4, hr * 0.5, hr * 1.7, hr * 0.25); g.fill(); rr(g, hr * 0.6, hy - hr * 0.4, hr * 0.5, hr * 1.7, hr * 0.25); g.fill(); }
      if (p.hairStyle === "bun") { g.beginPath(); g.arc(0, hy - hr * 1.15, hr * 0.42, 0, Math.PI * 2); g.fill(); }
      if (p.hairStyle === "tails") { for (const s2 of [-1, 1]) { g.beginPath(); g.ellipse(s2 * hr * 1.15, hy + hr * 0.2, hr * 0.3, hr * 0.55, s2 * 0.4, 0, Math.PI * 2); g.fill(); } g.fillStyle = p.bow || "#e64980"; for (const s2 of [-1, 1]) { g.beginPath(); g.arc(s2 * hr * 1.0, hy - hr * 0.35, hr * 0.18, 0, Math.PI * 2); g.fill(); } }
    }
    face(g, 0, hy, hr, o.mood);
    if (p.beard) { g.fillStyle = p.beard; g.beginPath(); g.ellipse(0, hy + hr * 0.32, hr * 0.42, hr * 0.13, 0, 0, Math.PI * 2); g.fill(); }
    if (p.mask) {
      g.fillStyle = "#1d1d22"; rr(g, -hr * 1.02, hy - hr * 0.3, hr * 2.04, hr * 0.42, hr * 0.15); g.fill();
      g.fillStyle = "#fff"; for (const s2 of [-1, 1]) { g.beginPath(); g.arc(s2 * hr * 0.36, hy - hr * 0.08, hr * 0.12, 0, Math.PI * 2); g.fill(); }
      g.fillStyle = "#1d1d22"; for (const s2 of [-1, 1]) { g.beginPath(); g.arc(s2 * hr * 0.36, hy - hr * 0.08, hr * 0.06, 0, Math.PI * 2); g.fill(); }
    }
    // Hüte
    if (p.hat === "straw") {
      g.fillStyle = "#e3bd57"; g.beginPath(); g.ellipse(0, hy - hr * 0.55, hr * 1.65, hr * 0.32, 0, 0, Math.PI * 2); g.fill();
      rr(g, -hr * 0.8, hy - hr * 1.35, hr * 1.6, hr * 0.85, hr * 0.3); g.fill();
      g.fillStyle = "#b5432f"; g.fillRect(-hr * 0.8, hy - hr * 0.78, hr * 1.6, hr * 0.2);
    } else if (p.hat === "police") {
      g.fillStyle = "#1f3866"; rr(g, -hr * 1.0, hy - hr * 1.35, hr * 2.0, hr * 0.75, hr * 0.2); g.fill();
      g.fillStyle = "#14264a"; g.beginPath(); g.ellipse(hr * 0.35, hy - hr * 0.6, hr * 0.95, hr * 0.2, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = "#f2c94c"; g.beginPath(); g.arc(0, hy - hr * 1.0, hr * 0.2, 0, Math.PI * 2); g.fill();
    } else if (p.hat === "cap") {
      g.fillStyle = p.capColor || "#d9534f"; g.beginPath(); g.arc(0, hy - hr * 0.3, hr * 1.02, Math.PI, 0); g.fill();
      g.beginPath(); g.ellipse(hr * 0.9, hy - hr * 0.32, hr * 0.7, hr * 0.16, 0, 0, Math.PI * 2); g.fill();
    } else if (p.hat === "beanie") {
      g.fillStyle = "#2b2b30"; g.beginPath(); g.arc(0, hy - hr * 0.3, hr * 1.04, Math.PI, 0); g.fill(); g.fillRect(-hr * 1.04, hy - hr * 0.45, hr * 2.08, hr * 0.3);
    } else if (p.hat === "bandana") {
      g.fillStyle = p.bandana; g.beginPath(); g.arc(0, hy - hr * 0.25, hr * 1.05, Math.PI, 0); g.fill();
      g.beginPath(); g.moveTo(-hr * 1.0, hy - hr * 0.3); g.lineTo(-hr * 1.7, hy - hr * 0.05); g.lineTo(-hr * 1.45, hy + hr * 0.25); g.closePath(); g.fill();
    }
  }
}
const ART = {
  farmer: (g, s, it, o) => person(g, s, { shirt: "#c8493b", bib: "#3b6db3", pants: "#3b6db3", hair: "#7a4a2a", hat: "straw", beard: "#7a4a2a" }, o),
  knight: (g, s, it, o) => person(g, s, { armor: true, pants: "#7d8792", helmet: true, plume: TINTS[it.tint || 0], shield: TINTS[it.tint || 0] }, o),
  robber: (g, s, it, o) => person(g, s, { shirt: "#4a3b33", pants: "#2f2a26", hair: "#2a1f18", mask: true, hat: "bandana", bandana: ["#9c3d2f", "#5d7a3a", "#6a4c8a"][it.tint || 0], sack: true, belt: "#1f1a17" }, o),
  man: (g, s, it, o) => person(g, s, { shirt: TINTS[it.tint || 0], pants: "#33363f", hair: ["#3a2a1f", "#c99a4e", "#1f1a17"][it.tint || 0] }, o),
  woman: (g, s, it, o) => person(g, s, { dress: TINTS[it.tint || 0], pants: "#d9a77c", hair: ["#7a3f22", "#e0b15a", "#2a1f18"][it.tint || 0], hairStyle: it.tint === 1 ? "bun" : "long" }, o),
  father: (g, s, it, o) => person(g, s * 1.06, { shirt: "#4c8b5a", pants: "#3b3b46", hair: "#5a3a22", beard: "#5a3a22" }, o),
  mother: (g, s, it, o) => person(g, s, { dress: "#b9568e", pants: SKIN_D, hair: "#5a3a22", hairStyle: "bun" }, o),
  son: (g, s, it, o) => person(g, s * 0.74, { shirt: ["#e8a33a", "#4aa3d8"][it.tint || 0], pants: "#3b5f8a", shorts: true, hair: "#5a3a22", hat: "cap", capColor: ["#d9534f", "#3fa45b"][it.tint || 0] }, o),
  daughter: (g, s, it, o) => person(g, s * 0.74, { dress: ["#e07aa8", "#9b6fd6"][it.tint || 0], pants: SKIN_D, hair: "#5a3a22", hairStyle: "tails", bow: ["#f2c94c", "#4aa3d8"][it.tint || 0] }, o),
  police: (g, s, it, o) => person(g, s * 1.03, { shirt: "#2c4f8f", pants: "#1f3866", hat: "police", badge: true, belt: "#1a1a1a", hair: "#2a1f18" }, o),
  thief: (g, s, it, o) => person(g, s * 0.96, { shirt: "#2b2b30", stripes: true, pants: "#2b2b30", hat: "beanie", mask: true, sack: true }, o),
  walker: (g, s, it, o) => person(g, s * (it.old ? 0.95 : it.time <= 1 ? 0.8 : 1), it.old
    ? { shirt: TINTS[it.tint || 0], pants: "#4a4a55", hair: "#d8d8d8", hairStyle: it.name === "Oma" ? "bun" : null, dress: it.name === "Oma" ? TINTS[it.tint || 0] : null, cane: true, old: true, beard: it.name === "Opa" ? "#d8d8d8" : null }
    : { shirt: TINTS[it.tint || 0], dress: it.name === "Lena" || it.name === "Mama" ? TINTS[it.tint || 0] : null, pants: it.name === "Lena" || it.name === "Mama" ? SKIN_D : "#33363f", hair: ["#c99a4e", "#3a2a1f", "#7a3f22", "#2a1f18", "#5a3a22"][it.tint || 0], hairStyle: it.name === "Lena" ? "tails" : it.name === "Mama" ? "long" : null }, o),
  wolf: (g, s, it, o) => {
    const u = s / 100, j = o.jump ? -Math.abs(Math.sin(o.jump)) * 12 * u : 0, step = o.walk ? Math.sin(o.walk) * 0.3 : 0;
    g.translate(0, j);
    // Schwanz
    g.fillStyle = "#6c7380"; g.beginPath(); g.moveTo(-26 * u, -36 * u); g.quadraticCurveTo(-48 * u, -40 * u, -50 * u, -22 * u); g.quadraticCurveTo(-40 * u, -30 * u, -26 * u, -28 * u); g.fill();
    // Beine
    g.fillStyle = "#5c626d";
    for (const [lx, a] of [[-20, step], [-12, -step], [12, step], [20, -step]]) { g.save(); g.translate(lx * u, -26 * u); g.rotate(a); g.fillRect(-3 * u, 0, 6 * u, 26 * u); g.restore(); }
    // Körper
    g.fillStyle = "#7d838c"; g.beginPath(); g.ellipse(0, -36 * u, 30 * u, 14 * u, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#a7adb5"; g.beginPath(); g.ellipse(4 * u, -29 * u, 20 * u, 6 * u, 0, 0, Math.PI * 2); g.fill();
    // Kopf
    g.fillStyle = "#7d838c"; g.beginPath(); g.ellipse(30 * u, -50 * u, 13 * u, 11 * u, 0, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.moveTo(24 * u, -58 * u); g.lineTo(26 * u, -72 * u); g.lineTo(32 * u, -60 * u); g.fill();
    g.beginPath(); g.moveTo(32 * u, -59 * u); g.lineTo(37 * u, -71 * u); g.lineTo(39 * u, -57 * u); g.fill();
    g.fillStyle = "#a7adb5"; g.beginPath(); g.moveTo(36 * u, -52 * u); g.lineTo(54 * u, -46 * u); g.lineTo(36 * u, -40 * u); g.closePath(); g.fill();
    g.fillStyle = "#1d1d22"; g.beginPath(); g.arc(53 * u, -46 * u, 2.6 * u, 0, Math.PI * 2); g.fill();
    g.fillStyle = o.mood === "angry" ? "#d9302c" : "#f2c94c"; g.beginPath(); g.arc(33 * u, -53 * u, 2.4 * u, 0, Math.PI * 2); g.fill();
    if (o.mood === "angry") { g.fillStyle = "#fff"; for (let k = 0; k < 3; k++) { g.beginPath(); g.moveTo((40 + k * 4) * u, -42 * u); g.lineTo((42 + k * 4) * u, -37 * u); g.lineTo((44 + k * 4) * u, -42 * u); g.fill(); } }
  },
  sheep: (g, s, it, o) => {
    const u = s / 100, j = o.jump ? -Math.abs(Math.sin(o.jump)) * 12 * u : 0, step = o.walk ? Math.sin(o.walk) * 0.3 : 0;
    g.translate(0, j);
    g.fillStyle = "#3d3a3a";
    for (const [lx, a] of [[-14, step], [-6, -step], [8, step], [16, -step]]) { g.save(); g.translate(lx * u, -22 * u); g.rotate(a); g.fillRect(-2.5 * u, 0, 5 * u, 22 * u); g.restore(); }
    g.fillStyle = "#f6f3ec";
    for (const [cx, cy, r] of [[-16, -36, 11], [-4, -42, 13], [10, -40, 12], [18, -32, 10], [0, -30, 13], [-14, -28, 10]]) { g.beginPath(); g.arc(cx * u, cy * u, r * u, 0, Math.PI * 2); g.fill(); }
    g.strokeStyle = "rgba(0,0,0,.08)"; g.lineWidth = 1;
    for (const [cx, cy, r] of [[-4, -42, 13], [10, -40, 12]]) { g.beginPath(); g.arc(cx * u, cy * u, r * u, Math.PI, Math.PI * 1.6); g.stroke(); }
    // Kopf
    g.fillStyle = "#3d3a3a"; g.beginPath(); g.ellipse(27 * u, -40 * u, 8 * u, 10 * u, -0.3, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.ellipse(20 * u, -46 * u, 6 * u, 2.6 * u, 0.5, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#f6f3ec"; g.beginPath(); g.arc(23 * u, -48 * u, 5 * u, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#fff"; g.beginPath(); g.arc(29 * u, -43 * u, (o.mood === "scared" ? 3.2 : 2.4) * u, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#111"; g.beginPath(); g.arc(29.6 * u, -43 * u, 1.3 * u, 0, Math.PI * 2); g.fill();
    if (o.mood === "angry") { g.strokeStyle = "#111"; g.lineWidth = 1.4 * u; g.beginPath(); g.moveTo(26 * u, -48 * u); g.lineTo(31 * u, -46 * u); g.stroke(); }
  },
  cabbage: (g, s, it, o) => {
    const u = s / 100, j = o.jump ? -Math.abs(Math.sin(o.jump)) * 10 * u : 0, shake = o.mood === "scared" ? Math.sin(performance.now() * 0.05) * 2 * u : 0;
    g.translate(shake, j);
    g.fillStyle = "#4f9a3c"; g.beginPath(); g.arc(0, -20 * u, 21 * u, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#6fbf4f";
    for (const [cx, cy, r, a] of [[-11, -24, 13, -0.6], [11, -24, 13, 0.6], [0, -30, 14, 0]]) { g.beginPath(); g.ellipse(cx * u, cy * u, r * u, r * 0.8 * u, a, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = "#9ad977"; g.beginPath(); g.arc(0, -26 * u, 8 * u, 0, Math.PI * 2); g.fill();
    g.strokeStyle = "#3e7f2e"; g.lineWidth = 1.2 * u;
    for (const a of [-0.9, -0.3, 0.3, 0.9]) { g.beginPath(); g.moveTo(0, -12 * u); g.quadraticCurveTo(Math.sin(a) * 10 * u, -22 * u, Math.sin(a) * 18 * u, -30 * u); g.stroke(); }
    if (o.mood === "happy") face(g, 0, -20 * u, 9 * u, "happy");
  }
};
/** Größe der Figur relativ zur Menschenhöhe */
export function artScale(it) {
  return it.art === "wolf" ? 0.74 : it.art === "sheep" ? 0.68 : it.art === "cabbage" ? 0.56 : (it.art === "son" || it.art === "daughter") ? 0.74 : 1;
}

/** Sprechblase mit Symbol */
export function bubble(g, x, y, s, text) {
  g.save();
  g.font = Math.round(s * 0.6) + "px system-ui, 'Segoe UI Emoji', 'Apple Color Emoji', sans-serif";
  const w = Math.max(s, g.measureText(text).width + s * 0.5);
  g.fillStyle = "rgba(255,255,255,.95)"; g.strokeStyle = "rgba(0,0,0,.25)"; g.lineWidth = 1.5;
  rr(g, x - w / 2, y - s, w, s * 0.95, s * 0.35); g.fill(); g.stroke();
  g.beginPath(); g.moveTo(x - s * 0.12, y - s * 0.07); g.lineTo(x, y + s * 0.2); g.lineTo(x + s * 0.14, y - s * 0.07); g.fill();
  g.fillStyle = "#222"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(text, x, y - s * 0.52);
  g.restore();
}
/** Namensschild unter einer Figur */
export function label(g, x, y, text, sub, dark, size) {
  g.save();
  const fs = Math.max(9, Math.min(11.5, size || 11.5));
  g.font = "600 " + fs + "px system-ui, sans-serif";
  const t = sub ? text + " · " + sub : text;
  const w = g.measureText(t).width + 10;
  g.fillStyle = dark ? "rgba(10,16,34,.75)" : "rgba(255,255,255,.82)";
  rr(g, x - w / 2, y + 3, w, fs + 6, 6); g.fill();
  g.fillStyle = dark ? "#f3e9c8" : "#2a2f2a"; g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText(t, x, y + 3 + (fs + 6) / 2 + 0.5);
  g.restore();
}
/** Auswahlring */
export function ring(g, x, y, s, color, t) {
  g.save();
  g.strokeStyle = color; g.lineWidth = 3; g.globalAlpha = 0.55 + 0.35 * Math.sin(t * 0.008);
  g.beginPath(); g.ellipse(x, y, s * 0.34, s * 0.09, 0, 0, Math.PI * 2); g.stroke();
  g.restore();
}
/** Konfetti */
export function confetti(g, W, H, t0, t) {
  const dt = (t - t0) / 1000;
  if (dt > 4) return;
  g.save();
  for (let k = 0; k < 90; k++) {
    const x = hash(k) * W + Math.sin(dt * 2 + k) * 20, y = -20 + (dt * (120 + hash(k + 5) * 160)) + hash(k + 9) * -H * 0.5;
    if (y < -10 || y > H) continue;
    g.fillStyle = TINTS[k % TINTS.length]; g.globalAlpha = Math.max(0, 1 - dt / 4);
    g.save(); g.translate(x, y); g.rotate(dt * 4 + k); g.fillRect(-4, -2, 8, 4); g.restore();
  }
  g.restore();
}

// =====================================================================
// Krüge
// =====================================================================
/** Krug: Boden bei (x, y), Breite w, Höhe h, Füllung 0..1 */
export function jug(g, x, y, w, h, fill, opt = {}) {
  const { cap, amount, sel, tilt = 0, hint } = opt;
  g.save(); g.translate(x, y);
  // um die Mitte kippen
  g.translate(0, -h * 0.5); g.rotate(tilt); g.translate(0, h * 0.5);
  const neck = w * 0.42, body = (k) => {
    g.beginPath();
    g.moveTo(-w / 2 + w * 0.06, 0);
    g.quadraticCurveTo(-w / 2 - w * 0.02, -h * 0.5, -w / 2 + w * 0.06, -h * 0.82);
    g.quadraticCurveTo(-neck / 2, -h * 0.88, -neck / 2, -h);
    g.lineTo(neck / 2, -h);
    g.quadraticCurveTo(neck / 2, -h * 0.88, w / 2 - w * 0.06, -h * 0.82);
    g.quadraticCurveTo(w / 2 + w * 0.02, -h * 0.5, w / 2 - w * 0.06, 0);
    g.closePath();
  };
  if (sel || hint) { g.save(); g.shadowColor = sel ? "#f4b400" : "#5fd0ff"; g.shadowBlur = 18; body(); g.strokeStyle = sel ? "#f4b400" : "#5fd0ff"; g.lineWidth = 4; g.stroke(); g.restore(); }
  // Glas
  body(); g.fillStyle = "rgba(220,238,250,.28)"; g.fill();
  // Wasser
  if (fill > 0.001) {
    // Wasser bleibt waagerecht, auch wenn der Krug kippt
    g.save(); body(); g.clip();
    g.translate(0, -h * 0.5); g.rotate(-tilt); g.translate(0, h * 0.5);
    const wy = -h * 0.95 * fill + Math.abs(Math.sin(tilt)) * w * 0.25;
    const gr = g.createLinearGradient(0, wy, 0, h * 0.3);
    gr.addColorStop(0, "#5cb8f0"); gr.addColorStop(1, "#2a7fc0");
    g.fillStyle = gr; g.fillRect(-w * 2, wy, w * 4, h * 2);
    g.fillStyle = "rgba(255,255,255,.45)"; g.fillRect(-w * 2, wy - 1, w * 4, 3);
    g.restore();
  }
  // Rand und Glanz
  body(); g.strokeStyle = "rgba(255,255,255,.85)"; g.lineWidth = 2.5; g.stroke();
  g.strokeStyle = "rgba(255,255,255,.35)"; g.lineWidth = 3;
  g.beginPath(); g.moveTo(-w * 0.32, -h * 0.15); g.quadraticCurveTo(-w * 0.4, -h * 0.45, -w * 0.3, -h * 0.72); g.stroke();
  // Henkel
  g.strokeStyle = "rgba(255,255,255,.75)"; g.lineWidth = 4;
  g.beginPath(); g.moveTo(w / 2 - w * 0.04, -h * 0.75); g.quadraticCurveTo(w / 2 + w * 0.28, -h * 0.65, w / 2 - w * 0.02, -h * 0.35); g.stroke();
  g.restore();
  // Beschriftung (nicht mitgedreht)
  if (cap != null) {
    g.save();
    g.font = "700 " + Math.round(Math.min(18, w * 0.2)) + "px system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillStyle = "rgba(255,255,255,.95)"; g.fillText(cap + " L", x, y - h * 0.45);
    g.font = "600 " + Math.round(Math.min(16, w * 0.17)) + "px system-ui, sans-serif";
    g.fillStyle = "#fff"; g.fillText(amount + " von " + cap, x, y + 18);
    g.restore();
  }
}
/** Ausguss eines gekippten Kruges (Weltkoordinaten); dir = Seite, zu der gekippt wird */
export function jugMouth(x, y, w, h, tilt, dir) {
  const px = dir * w * 0.21, py = -h * 0.5;   // Punkt relativ zur Kippmitte
  const c = Math.cos(tilt), s = Math.sin(tilt);
  return [x + px * c - py * s, y - h * 0.5 + px * s + py * c];
}
/** Brunnen (Mitte unten bei x, y) */
export function well(g, x, y, s, active) {
  g.save(); g.translate(x, y);
  g.fillStyle = "#8a8f96"; rr(g, -s * 0.5, -s * 0.45, s, s * 0.45, s * 0.06); g.fill();
  g.strokeStyle = "rgba(0,0,0,.25)"; g.lineWidth = 1;
  for (let r = 0; r < 3; r++) for (let k = 0; k < 4; k++) { g.strokeRect(-s * 0.5 + k * s * 0.25 + (r % 2) * s * 0.12, -s * 0.45 + r * s * 0.15, s * 0.25, s * 0.15); }
  g.fillStyle = "#2a5f8a"; g.beginPath(); g.ellipse(0, -s * 0.45, s * 0.46, s * 0.08, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = "#6b4626"; g.fillRect(-s * 0.46, -s * 1.1, s * 0.06, s * 0.66); g.fillRect(s * 0.4, -s * 1.1, s * 0.06, s * 0.66);
  g.fillStyle = "#9b3d2f"; g.beginPath(); g.moveTo(-s * 0.62, -s * 1.05); g.lineTo(0, -s * 1.38); g.lineTo(s * 0.62, -s * 1.05); g.closePath(); g.fill();
  g.strokeStyle = "#c9a874"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(0, -s * 1.05); g.lineTo(0, -s * 0.7); g.stroke();
  g.fillStyle = "#7d5634"; rr(g, -s * 0.09, -s * 0.72, s * 0.18, s * 0.16, 2); g.fill();
  if (active) { g.strokeStyle = "#5fd0ff"; g.lineWidth = 3; g.shadowColor = "#5fd0ff"; g.shadowBlur = 14; rr(g, -s * 0.56, -s * 1.42, s * 1.12, s * 1.45, 10); g.stroke(); }
  g.restore();
}
/** Abfluss im Gras zum Ausgießen */
export function drain(g, x, y, s, active) {
  g.save(); g.translate(x, y);
  g.fillStyle = "#4b6f3b"; g.beginPath(); g.ellipse(0, -s * 0.08, s * 0.55, s * 0.16, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = "#3a5530"; g.beginPath(); g.ellipse(0, -s * 0.1, s * 0.3, s * 0.08, 0, 0, Math.PI * 2); g.fill();
  g.strokeStyle = "#6c9c55"; g.lineWidth = 2;
  for (let k = -3; k <= 3; k++) { g.beginPath(); g.moveTo(k * s * 0.14, -s * 0.1); g.lineTo(k * s * 0.16 + 2, -s * 0.32 - Math.abs(k) * 2); g.stroke(); }
  if (active) { g.strokeStyle = "#5fd0ff"; g.lineWidth = 3; g.shadowColor = "#5fd0ff"; g.shadowBlur = 14; rr(g, -s * 0.62, -s * 0.5, s * 1.24, s * 0.56, 10); g.stroke(); }
  g.restore();
}
/** Wasserstrahl */
export function stream(g, x0, y0, x1, y1, w, t) {
  g.save();
  g.strokeStyle = "rgba(92,184,240,.85)"; g.lineWidth = w; g.lineCap = "round";
  g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(x0 + (x1 - x0) * 0.6, y0 - 10, x1, y1); g.stroke();
  g.strokeStyle = "rgba(255,255,255,.5)"; g.lineWidth = Math.max(1, w * 0.3); g.setLineDash([4, 7]); g.lineDashOffset = -t * 0.08;
  g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(x0 + (x1 - x0) * 0.6, y0 - 10, x1, y1); g.stroke();
  g.restore();
}
