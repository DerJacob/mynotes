// =====================================================================
// Burgen & Wege – Zeichnen: Plättchen (alles selbst gezeichnet), Figuren und das Brett mit Kamera.
// =====================================================================
import { TILES, rot, featPos, DX8, DY8 } from "./burg-engine.js?v=2";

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
const hubOf = T => T.hub || T.monPos || [0, 0];
const LAKE_R = 0.19, CROP_R = 0.2;

// ---------------------------------------------------------------------
// Stadtformen (Grundform, dann gedreht)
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
  g.fillStyle = "rgba(0,0,0,.2)"; g.fillRect(x - w / 2 + w * 0.08, y - w * 0.1, w, w * 0.6);
  g.fillStyle = "#efe2c4"; g.fillRect(x - w / 2, y - w * 0.15, w, w * 0.6);
  g.fillStyle = roof; g.beginPath(); g.moveTo(x - w * 0.62, y - w * 0.12); g.lineTo(x, y - w * 0.62); g.lineTo(x + w * 0.62, y - w * 0.12); g.closePath(); g.fill();
  g.fillStyle = "rgba(0,0,0,.25)"; g.fillRect(x - w * 0.1, y + w * 0.12, w * 0.2, w * 0.33);
}
function shield(g, x, y, k) {
  g.save();
  g.fillStyle = "rgba(0,0,0,.3)"; g.beginPath(); g.ellipse(x + k * 0.1, y + k * 1.05, k * 0.8, k * 0.22, 0, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.moveTo(x - k * 0.7, y - k * 0.75); g.lineTo(x + k * 0.7, y - k * 0.75); g.lineTo(x + k * 0.7, y); g.quadraticCurveTo(x + k * 0.6, y + k * 0.7, x, y + k); g.quadraticCurveTo(x - k * 0.6, y + k * 0.7, x - k * 0.7, y); g.closePath();
  g.fillStyle = "#2f5fb3"; g.fill(); g.lineWidth = k * 0.16; g.strokeStyle = "#f3e7c3"; g.stroke();
  star(g, x, y - k * 0.05, k * 0.42, k * 0.18, "#f6d34a");
  g.restore();
}
function star(g, x, y, ro, ri, color, n = 5) {
  g.fillStyle = color; g.beginPath();
  for (let i = 0; i < n * 2; i++) { const a = -Math.PI / 2 + i * Math.PI / n, rr = i % 2 ? ri : ro; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  g.closePath(); g.fill();
}
function disc(g, x, y, r, fill, stroke, lw) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.lineWidth = lw || 1; g.strokeStyle = stroke; g.stroke(); } }

// ---------- Symbole der Erweiterungen ----------
function goodsIcon(g, x, y, k, w) {
  g.save();
  disc(g, x, y, k, "rgba(255,248,230,.92)", "rgba(80,50,20,.55)", k * 0.12);
  if (w === "wine") {
    for (const [dx, dy] of [[-0.3, -0.25], [0.3, -0.25], [0, -0.25], [-0.15, 0.05], [0.15, 0.05], [0, 0.35]]) disc(g, x + dx * k, y + dy * k, k * 0.22, "#7b2d8e");
    g.strokeStyle = "#3f7a2a"; g.lineWidth = k * 0.12; g.beginPath(); g.moveTo(x, y - k * 0.5); g.lineTo(x + k * 0.15, y - k * 0.75); g.stroke();
  } else if (w === "grain") {
    g.strokeStyle = "#b88a1e"; g.lineWidth = k * 0.1;
    for (const a of [-0.35, 0, 0.35]) { g.beginPath(); g.moveTo(x, y + k * 0.7); g.lineTo(x + Math.sin(a) * k * 0.8, y - k * 0.5); g.stroke(); }
    g.fillStyle = "#e2b43c";
    for (const a of [-0.35, 0, 0.35]) { g.beginPath(); g.ellipse(x + Math.sin(a) * k * 0.7, y - k * 0.42, k * 0.16, k * 0.32, a, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = "#8a5a12"; g.fillRect(x - k * 0.3, y + k * 0.12, k * 0.6, k * 0.12);
  } else {
    g.fillStyle = "#3b6fb8"; g.fillRect(x - k * 0.55, y - k * 0.35, k * 1.1, k * 0.7);
    g.fillStyle = "#6a98d8"; g.fillRect(x - k * 0.55, y - k * 0.35, k * 1.1, k * 0.2);
    g.fillStyle = "#e8d9b0"; disc(g, x - k * 0.55, y, k * 0.36, "#2e5a99");
  }
  g.restore();
}
function cathedral(g, x, y, k) {
  g.save();
  g.fillStyle = "rgba(0,0,0,.25)"; g.beginPath(); g.ellipse(x + k * 0.1, y + k * 0.75, k * 1.2, k * 0.25, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = "#efe6cf"; g.fillRect(x - k * 0.9, y - k * 0.2, k * 1.4, k * 0.9);
  g.fillStyle = "#6e6f7a"; g.beginPath(); g.moveTo(x - k, y - k * 0.15); g.lineTo(x - k * 0.2, y - k * 0.75); g.lineTo(x + k * 0.6, y - k * 0.15); g.closePath(); g.fill();
  g.fillStyle = "#e6dcc2"; g.fillRect(x + k * 0.45, y - k * 0.9, k * 0.5, k * 1.6);
  g.fillStyle = "#5d5e69"; g.beginPath(); g.moveTo(x + k * 0.38, y - k * 0.88); g.lineTo(x + k * 0.7, y - k * 1.55); g.lineTo(x + k * 1.02, y - k * 0.88); g.closePath(); g.fill();
  g.strokeStyle = "#f6d34a"; g.lineWidth = k * 0.08; g.beginPath(); g.moveTo(x + k * 0.7, y - k * 1.75); g.lineTo(x + k * 0.7, y - k * 1.5); g.moveTo(x + k * 0.6, y - k * 1.65); g.lineTo(x + k * 0.8, y - k * 1.65); g.stroke();
  disc(g, x - k * 0.2, y + k * 0.1, k * 0.2, "#d9a640");
  g.fillStyle = "#3a5f8f"; for (const dx of [-0.65, 0.2]) g.fillRect(x + dx * k, y + k * 0.05, k * 0.16, k * 0.3);
  g.fillStyle = "#6b4a2a"; g.fillRect(x + k * 0.58, y + k * 0.3, k * 0.22, k * 0.4);
  g.restore();
}
function innArt(g, x, y, k) {
  g.save();
  g.fillStyle = "#6fb6e0"; g.beginPath(); g.ellipse(x - k * 0.75, y + k * 0.35, k * 0.55, k * 0.35, 0, 0, Math.PI * 2); g.fill();
  g.strokeStyle = "rgba(255,255,255,.6)"; g.lineWidth = k * 0.07; g.beginPath(); g.ellipse(x - k * 0.75, y + k * 0.35, k * 0.32, k * 0.15, 0, Math.PI * 1.1, Math.PI * 1.8); g.stroke();
  house(g, x + k * 0.15, y, k * 1.0, "#7a3b1f");
  g.fillStyle = "#c79a2c"; g.fillRect(x + k * 0.62, y - k * 0.1, k * 0.32, k * 0.22);
  g.strokeStyle = "#5a3b1e"; g.lineWidth = k * 0.06; g.beginPath(); g.moveTo(x + k * 0.6, y - k * 0.15); g.lineTo(x + k * 0.98, y - k * 0.15); g.stroke();
  g.restore();
}
function monastery(g, x, y, S) {
  g.fillStyle = "rgba(0,0,0,.2)"; g.beginPath(); g.ellipse(x + S * 0.03, y + S * 0.17, S * 0.24, S * 0.06, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = "#efe4c8"; g.fillRect(x - S * 0.18, y - S * 0.05, S * 0.3, S * 0.2);
  g.fillStyle = "#b5452f"; g.beginPath(); g.moveTo(x - S * 0.21, y - S * 0.04); g.lineTo(x - S * 0.03, y - S * 0.17); g.lineTo(x + S * 0.15, y - S * 0.04); g.closePath(); g.fill();
  g.fillStyle = "#e7dbbd"; g.fillRect(x + S * 0.1, y - S * 0.2, S * 0.1, S * 0.35);
  g.fillStyle = "#9b3b28"; g.beginPath(); g.moveTo(x + S * 0.08, y - S * 0.19); g.lineTo(x + S * 0.15, y - S * 0.29); g.lineTo(x + S * 0.22, y - S * 0.19); g.closePath(); g.fill();
  g.strokeStyle = "#5a3b1e"; g.lineWidth = S * 0.012; g.beginPath(); g.moveTo(x + S * 0.15, y - S * 0.36); g.lineTo(x + S * 0.15, y - S * 0.29); g.moveTo(x + S * 0.125, y - S * 0.335); g.lineTo(x + S * 0.175, y - S * 0.335); g.stroke();
  g.fillStyle = "#6b4a2a"; g.fillRect(x - S * 0.06, y + S * 0.06, S * 0.05, S * 0.09);
  for (const wx of [-0.13, 0.03]) { g.fillStyle = "#3a5f8f"; g.fillRect(x + S * wx, y + S * 0.01, S * 0.035, S * 0.04); }
}
function garden(g, x, y, k, R) {
  g.save();
  g.fillStyle = "rgba(0,0,0,.18)"; g.fillRect(x - k + k * 0.12, y - k * 0.8 + k * 0.15, k * 2, k * 1.6);
  g.fillStyle = "#2f6b2a"; g.fillRect(x - k, y - k * 0.8, k * 2, k * 1.6);
  g.fillStyle = "#cdbb8a"; g.fillRect(x - k * 0.82, y - k * 0.62, k * 1.64, k * 1.24);
  const beds = [[-0.45, -0.3], [0.45, -0.3], [-0.45, 0.3], [0.45, 0.3]];
  beds.forEach(([dx, dy], i) => {
    g.fillStyle = "#5e9a3a"; g.fillRect(x + dx * k - k * 0.28, y + dy * k - k * 0.2, k * 0.56, k * 0.4);
    for (let j = 0; j < 3; j++) disc(g, x + dx * k + (R() - 0.5) * k * 0.4, y + dy * k + (R() - 0.5) * k * 0.25, k * 0.07, ["#f4f1d0", "#e98fa8", "#f3c24a", "#b780e0"][(i + j) % 4]);
  });
  disc(g, x, y, k * 0.16, "#7fb2d8", "#5d4a2a", k * 0.05);
  g.restore();
}
function flier(g, x, y, k, dir) {
  g.save(); g.translate(x, y); g.rotate(dir * Math.PI / 4);
  g.fillStyle = "rgba(0,0,0,.22)"; g.beginPath(); g.ellipse(k * 0.15, k * 0.3, k * 1.05, k * 0.25, 0, 0, Math.PI * 2); g.fill();
  // Flügel
  g.fillStyle = "#e9dfc6"; g.strokeStyle = "#6b4a2a"; g.lineWidth = k * 0.09;
  g.beginPath(); g.moveTo(-k * 1.1, k * 0.05); g.quadraticCurveTo(0, -k * 0.55, k * 1.1, k * 0.05); g.lineTo(k * 1.0, k * 0.22); g.quadraticCurveTo(0, -k * 0.25, -k * 1.0, k * 0.22); g.closePath(); g.fill(); g.stroke();
  // Rumpf
  g.fillStyle = "#9a6a3a"; g.beginPath(); g.ellipse(0, k * 0.2, k * 0.16, k * 0.7, 0, 0, Math.PI * 2); g.fill(); g.stroke();
  // Pfeil (Flugrichtung = nach oben)
  g.fillStyle = "#d33a2c"; g.beginPath(); g.moveTo(0, -k * 1.15); g.lineTo(k * 0.32, -k * 0.7); g.lineTo(-k * 0.32, -k * 0.7); g.closePath(); g.fill();
  g.restore();
}
function goldMine(g, x, y, k) {
  g.save();
  g.fillStyle = "rgba(0,0,0,.2)"; g.beginPath(); g.ellipse(x + k * 0.1, y + k * 0.55, k * 1.05, k * 0.25, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = "#8a6a45"; g.beginPath(); g.moveTo(x - k, y + k * 0.5); g.quadraticCurveTo(x - k * 0.6, y - k * 0.8, x, y - k * 0.75); g.quadraticCurveTo(x + k * 0.6, y - k * 0.8, x + k, y + k * 0.5); g.closePath(); g.fill();
  g.fillStyle = "#2a2018"; g.beginPath(); g.moveTo(x - k * 0.42, y + k * 0.5); g.lineTo(x - k * 0.42, y - k * 0.05); g.quadraticCurveTo(x, y - k * 0.45, x + k * 0.42, y - k * 0.05); g.lineTo(x + k * 0.42, y + k * 0.5); g.closePath(); g.fill();
  g.strokeStyle = "#5a3b1e"; g.lineWidth = k * 0.12; g.beginPath(); g.moveTo(x - k * 0.45, y + k * 0.5); g.lineTo(x - k * 0.45, y - k * 0.08); g.quadraticCurveTo(x, y - k * 0.5, x + k * 0.45, y - k * 0.08); g.lineTo(x + k * 0.45, y + k * 0.5); g.stroke();
  for (const [dx, dy] of [[-0.75, 0.35], [0.7, 0.3], [0.1, 0.38]]) { g.fillStyle = "#f2c230"; g.beginPath(); g.moveTo(x + dx * k - k * 0.16, y + dy * k + k * 0.1); g.lineTo(x + dx * k - k * 0.1, y + dy * k - k * 0.06); g.lineTo(x + dx * k + k * 0.12, y + dy * k - k * 0.06); g.lineTo(x + dx * k + k * 0.18, y + dy * k + k * 0.1); g.closePath(); g.fill(); }
  g.restore();
}
function magicSym(g, x, y, k) {
  g.save();
  disc(g, x, y, k, "#4a2a7a", "#e6d6ff", k * 0.12);
  star(g, x, y, k * 0.62, k * 0.26, "#ffe27a", 5);
  for (const [dx, dy] of [[0.55, -0.55], [-0.6, 0.45], [0.55, 0.5]]) disc(g, x + dx * k * 0.95, y + dy * k * 0.95, k * 0.08, "#fff");
  g.restore();
}
function robberSym(g, x, y, k) {
  g.save();
  g.fillStyle = "rgba(0,0,0,.25)"; g.beginPath(); g.ellipse(x + k * 0.1, y + k * 0.85, k * 0.7, k * 0.2, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = "#3a3330"; g.beginPath(); g.moveTo(x - k * 0.6, y + k * 0.8); g.quadraticCurveTo(x - k * 0.5, y - k * 0.1, x, y - k * 0.2); g.quadraticCurveTo(x + k * 0.5, y - k * 0.1, x + k * 0.6, y + k * 0.8); g.closePath(); g.fill();
  disc(g, x, y - k * 0.42, k * 0.36, "#3a3330");
  g.fillStyle = "#c9302c"; g.fillRect(x - k * 0.36, y - k * 0.5, k * 0.72, k * 0.16);
  disc(g, x - k * 0.14, y - k * 0.42, k * 0.05, "#fff"); disc(g, x + k * 0.14, y - k * 0.42, k * 0.05, "#fff");
  g.fillStyle = "#c79a2c"; g.beginPath(); g.ellipse(x + k * 0.55, y + k * 0.45, k * 0.25, k * 0.3, 0, 0, Math.PI * 2); g.fill();
  g.restore();
}
function cropCircle(g, x, y, r, kind) {
  g.save();
  disc(g, x, y, r, "#d8c26a");
  g.strokeStyle = "#b9a04a"; g.lineWidth = r * 0.07;
  for (const f of [0.82, 0.55]) { g.beginPath(); g.arc(x, y, r * f, 0, Math.PI * 2); g.stroke(); }
  for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; disc(g, x + Math.cos(a) * r * 0.68, y + Math.sin(a) * r * 0.68, r * 0.08, "#efe0a0"); }
  disc(g, x, y, r * 0.42, "#f1e3a5", "#a88d3a", r * 0.05);
  const k = r * 0.3;
  g.strokeStyle = "#5a3b1e"; g.fillStyle = "#5a3b1e"; g.lineWidth = k * 0.25; g.lineCap = "round";
  if (kind === "field") {   // Mistgabel
    g.beginPath(); g.moveTo(x, y + k); g.lineTo(x, y - k * 0.2); g.moveTo(x - k * 0.5, y - k * 0.2); g.lineTo(x + k * 0.5, y - k * 0.2);
    for (const dx of [-0.5, 0, 0.5]) { g.moveTo(x + dx * k, y - k * 0.2); g.lineTo(x + dx * k, y - k); }
    g.stroke();
  } else if (kind === "road") {   // Keule
    g.beginPath(); g.moveTo(x - k * 0.6, y + k * 0.8); g.lineTo(x + k * 0.2, y - k * 0.2); g.stroke();
    g.beginPath(); g.ellipse(x + k * 0.35, y - k * 0.4, k * 0.32, k * 0.5, Math.PI / 4, 0, Math.PI * 2); g.fill();
  } else {   // Schild
    g.beginPath(); g.moveTo(x - k * 0.65, y - k * 0.75); g.lineTo(x + k * 0.65, y - k * 0.75); g.lineTo(x + k * 0.65, y); g.quadraticCurveTo(x + k * 0.55, y + k * 0.7, x, y + k * 0.95); g.quadraticCurveTo(x - k * 0.55, y + k * 0.7, x - k * 0.65, y); g.closePath(); g.fill();
  }
  g.restore();
}
function waterPond(g, x, y, r, R) {
  g.save();
  g.fillStyle = "#4c8fb8"; g.beginPath(); g.arc(x, y, r * 1.08, 0, Math.PI * 2); g.fill();
  const gr = g.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r);
  gr.addColorStop(0, "#9fd4f2"); gr.addColorStop(1, "#5aa6d6");
  g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  g.strokeStyle = "rgba(255,255,255,.55)"; g.lineWidth = r * 0.06;
  for (let i = 0; i < 3; i++) { const a = R() * Math.PI * 2, rr = r * (0.3 + R() * 0.4); g.beginPath(); g.arc(x + Math.cos(a) * r * 0.25, y + Math.sin(a) * r * 0.25, rr * 0.4, Math.PI * 1.1, Math.PI * 1.7); g.stroke(); }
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
  const [hx, hy] = hubOf(T), HX = S / 2 + hx * S, HY = S / 2 + hy * S;
  // Wiese
  const gr = g.createLinearGradient(0, 0, S, S);
  gr.addColorStop(0, "#8fc25a"); gr.addColorStop(1, "#6ea543");
  g.fillStyle = gr; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 60; i++) { g.fillStyle = R() < 0.5 ? "rgba(40,90,20,.18)" : "rgba(220,255,160,.16)"; g.fillRect(R() * S, R() * S, S * 0.012, S * 0.035); }
  for (let i = 0; i < 6; i++) { g.fillStyle = ["#f4f1d0", "#f3c24a", "#e98fa8"][i % 3]; g.beginPath(); g.arc(R() * S, R() * S, S * 0.008, 0, Math.PI * 2); g.fill(); }
  const busy = T.mon || T.garden || T.sym || T.lake || T.crop || T.innPos;
  const trees = busy ? 1 : 3;
  for (let i = 0; i < trees; i++) {
    const corner = Math.floor(R() * 4), cx = corner % 2 ? S * (0.82 - R() * 0.06) : S * (0.18 + R() * 0.06), cy = corner < 2 ? S * (0.18 + R() * 0.06) : S * (0.82 - R() * 0.06);
    tree(g, cx, cy, S * 0.06, R);
  }
  const lakeR = T.hubR || LAKE_R, cropR = T.hubR || CROP_R;
  if (T.crop) cropCircle(g, HX, HY, S * cropR, T.crop);
  const mid = SIDE_MID(S), C = [S / 2, S / 2];
  const endR = T.lake ? S * lakeR * 0.92 : T.crop ? S * cropR * 0.95 : 0;
  const linePath = f => {
    const p = new Path2D();
    if (f.sides.length === 1) {
      const [sx, sy] = mid[f.sides[0]];
      let ex = HX, ey = HY;
      if (endR) { const d = Math.hypot(sx - HX, sy - HY); ex = HX + (sx - HX) / d * endR; ey = HY + (sy - HY) / d * endR; }
      p.moveTo(sx, sy); p.lineTo(ex, ey);
    } else {
      const [a, b] = f.sides;
      p.moveTo(...mid[a]);
      if ((a + 2) % 4 === b) p.lineTo(...mid[b]);
      else p.quadraticCurveTo(...C, ...mid[b]);
    }
    return p;
  };
  g.lineCap = "round"; g.lineJoin = "round";
  // Fluss
  const rivers = rt.feats.filter(f => f.k === "river");
  for (const f of rivers) { g.strokeStyle = "#4a7f98"; g.lineWidth = S * 0.2; g.stroke(linePath(f)); }
  for (const f of rivers) { g.strokeStyle = "#5fb0e0"; g.lineWidth = S * 0.15; g.stroke(linePath(f)); }
  for (const f of rivers) { g.save(); g.strokeStyle = "rgba(255,255,255,.45)"; g.lineWidth = S * 0.014; g.setLineDash([S * 0.05, S * 0.08]); g.stroke(linePath(f)); g.restore(); }
  if (T.src) {   // Quelle
    waterPond(g, HX, HY, S * 0.1, R);
    for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2 + 0.4; disc(g, HX + Math.cos(a) * S * 0.12, HY + Math.sin(a) * S * 0.12, S * 0.025, i % 2 ? "#8d8a82" : "#a9a59b"); }
  }
  if (T.rend) waterPond(g, HX, HY, S * 0.27, R);
  // Straßen
  const roads = rt.feats.filter(f => f.k === "road");
  const drawRoad = list => {
    for (const f of list) { g.strokeStyle = "#8f7d5b"; g.lineWidth = S * 0.15; g.stroke(linePath(f)); }
    for (const f of list) { g.strokeStyle = "#e9dcb9"; g.lineWidth = S * 0.105; g.stroke(linePath(f)); }
    for (const f of list) { g.save(); g.strokeStyle = "rgba(140,120,80,.35)"; g.lineWidth = S * 0.012; g.setLineDash([S * 0.03, S * 0.05]); g.stroke(linePath(f)); g.restore(); }
  };
  if (T.bridge) { drawRoad([roads[0]]); drawRoad([roads[1]]); }
  else drawRoad(roads);
  if (T.bridge || (rivers.length && roads.some(f => f.sides.length === 2 && rivers.some(rv => rv.sides.length === 2 && f.sides.every(s => !rv.sides.includes(s)) && (f.sides[0] + 2) % 4 === f.sides[1])))) {
    // Brückengeländer quer über die Kreuzung
    const f = T.bridge ? roads[1] : roads.find(f => f.sides.length === 2);
    const horiz = f.sides.includes(1);
    g.save(); g.strokeStyle = "#6b4a2a"; g.lineWidth = S * 0.02;
    for (const o of [-1, 1]) { g.beginPath(); if (horiz) { g.moveTo(S * 0.33, S / 2 + o * S * 0.065); g.lineTo(S * 0.67, S / 2 + o * S * 0.065); } else { g.moveTo(S / 2 + o * S * 0.065, S * 0.33); g.lineTo(S / 2 + o * S * 0.065, S * 0.67); } g.stroke(); }
    g.restore();
  }
  // See mit Stegen (Fähren)
  if (T.lake) {
    waterPond(g, HX, HY, S * lakeR, R);
    for (const f of roads) {
      const [sx, sy] = mid[f.sides[0]], d = Math.hypot(sx - HX, sy - HY), ux = (sx - HX) / d, uy = (sy - HY) / d;
      g.save(); g.strokeStyle = "#7a5530"; g.lineWidth = S * 0.06; g.lineCap = "butt";
      g.beginPath(); g.moveTo(HX + ux * S * lakeR * 1.05, HY + uy * S * lakeR * 1.05); g.lineTo(HX + ux * S * lakeR * 0.55, HY + uy * S * lakeR * 0.55); g.stroke();
      g.strokeStyle = "rgba(255,230,180,.6)"; g.lineWidth = S * 0.008;
      for (let i = 0; i < 4; i++) { const t = 0.58 + i * 0.13, px = HX + ux * S * lakeR * t, py = HY + uy * S * lakeR * t; g.beginPath(); g.moveTo(px - uy * S * 0.03, py + ux * S * 0.03); g.lineTo(px + uy * S * 0.03, py - ux * S * 0.03); g.stroke(); }
      g.restore();
    }
  }
  // Kreuzung / Dorfplatz
  const singles = roads.filter(f => f.sides.length === 1).length;
  if (!T.mon && !T.lake && !T.crop && !rivers.length && (singles >= 3 || (singles === 2 && T.hub))) {
    g.fillStyle = "#8f7d5b"; g.beginPath(); g.arc(HX, HY, S * 0.11, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#e9dcb9"; g.beginPath(); g.arc(HX, HY, S * 0.085, 0, Math.PI * 2); g.fill();
    house(g, HX, HY + S * 0.02, S * 0.1, "#b5452f");
  }
  if (rivers.length && singles === 1 && T.hub && !T.mon) house(g, HX + S * 0.09, HY + S * 0.02, S * 0.08, "#8a4a2a");
  // Städte
  rt.feats.forEach((f, ci) => {
    if (f.k !== "city") return;
    const shp = cityShape(f.sides), { fill, wall } = cityPaths(shp.kind, S);
    g.save();
    g.translate(S / 2, S / 2); g.rotate(shp.k * Math.PI / 2); g.translate(-S / 2, -S / 2);
    const cg = g.createRadialGradient(S / 2, S * 0.1, S * 0.05, S / 2, S * 0.3, S * 0.9);
    cg.addColorStop(0, f.cath ? "#dcc9a0" : "#d9bd86"); cg.addColorStop(1, f.cath ? "#b8a47a" : "#b9955a");
    g.fillStyle = cg; g.fill(fill);
    g.save(); g.clip(fill);
    const RR = rng(hash(id + f.sides.join("") + ci) + 5);
    for (let i = 0; i < 26; i++) {
      const x = RR() * S, y = RR() * S;
      if (!hitCtx().isPointInPath(fill, x, y)) continue;
      const w = S * (0.07 + RR() * 0.04);
      g.fillStyle = "rgba(0,0,0,.16)"; g.fillRect(x - w / 2 + 2, y - w / 4 + 2, w, w * 0.55);
      g.fillStyle = ["#a9462f", "#bd5a35", "#94422d", "#c46b3d"][i % 4]; g.fillRect(x - w / 2, y - w / 4, w, w * 0.55);
      g.fillStyle = "rgba(255,255,255,.18)"; g.fillRect(x - w / 2, y - w / 4, w, w * 0.12);
    }
    g.restore();
    g.lineCap = "round";
    g.strokeStyle = "#6e532d"; g.lineWidth = S * 0.06; g.stroke(wall);
    g.strokeStyle = "#cfb07a"; g.lineWidth = S * 0.032; g.setLineDash([S * 0.028, S * 0.022]); g.stroke(wall); g.setLineDash([]);
    g.restore();
  });
  // Kathedrale, Wappen, Waren
  rt.feats.forEach((f, i) => {
    if (f.k !== "city") return;
    const [x, y] = featPos(id, 0, i);
    if (f.cath) cathedral(g, S / 2 - S * 0.06, S / 2 + S * 0.02, S * 0.17);
    if (f.p) shield(g, S / 2 + x * S + S * 0.16, S / 2 + y * S - S * 0.06, S * 0.08);
    if (f.goods) {
      let gx = x, gy = y;
      if (f.sides.length === 4) { gx = -0.2; gy = -0.18; }
      else if (Math.abs(x) >= Math.abs(y)) gy += f.p ? -0.17 : 0.16; else gx += f.p ? -0.17 : 0.16;
      goodsIcon(g, S / 2 + gx * S, S / 2 + gy * S, S * 0.08, f.goods);
    }
  });
  // Wirtshaus
  if (T.innPos) innArt(g, S / 2 + T.innPos[0] * S, S / 2 + T.innPos[1] * S, S * 0.13);
  // Kloster und Garten
  if (T.mon) { const [mx, my] = T.monPos || [0, 0]; monastery(g, S / 2 + mx * S, S / 2 + my * S, T.monPos || T.road ? S * 0.85 : S); }
  if (T.garden) { const [gx, gy] = T.gardenPos || [0.25, 0.25]; garden(g, S / 2 + gx * S, S / 2 + gy * S, S * 0.12, R); }
  // Symbole
  if (T.sym) {
    const [sx, sy] = T.sym, X = S / 2 + sx * S, Y = S / 2 + sy * S;
    if (T.fly != null) flier(g, X, Y, S * 0.13, T.fly);
    else if (T.gold) goldMine(g, X, Y, S * 0.11);
    else if (T.magic) magicSym(g, X, Y, S * 0.085);
    else if (T.robber) robberSym(g, X, Y, S * 0.115);
  }
  // Rand
  g.strokeStyle = "rgba(0,0,0,.18)"; g.lineWidth = Math.max(1, S * 0.008); g.strokeRect(0.5, 0.5, S - 1, S - 1);
}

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
    g.fillStyle = color; g.strokeStyle = shade(color, 0.45); g.lineWidth = Math.max(1, s * 0.07);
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
  g.fillStyle = "rgba(0,0,0,.35)"; g.beginPath(); g.ellipse(s * 0.08, s * 0.55, s * 0.55, s * 0.14, 0, 0, Math.PI * 2); g.fill();
  if (type === "abbot") {
    g.beginPath();
    g.moveTo(-s * 0.42, s * 0.5); g.quadraticCurveTo(-s * 0.36, -s * 0.05, -s * 0.2, -s * 0.2);
    g.arc(0, -s * 0.38, s * 0.24, Math.PI * 0.8, Math.PI * 0.2, false);
    g.quadraticCurveTo(s * 0.36, -s * 0.05, s * 0.42, s * 0.5); g.closePath();
    g.fillStyle = color; g.fill(); g.lineWidth = Math.max(1, s * 0.07); g.strokeStyle = shade(color, 0.45); g.stroke();
    g.strokeStyle = "rgba(255,255,255,.85)"; g.lineWidth = Math.max(1, s * 0.08);
    g.beginPath(); g.moveTo(0, -s * 0.05); g.lineTo(0, s * 0.3); g.moveTo(-s * 0.12, s * 0.06); g.lineTo(s * 0.12, s * 0.06); g.stroke();
  } else if (type === "builder") {
    g.beginPath();
    g.moveTo(-s * 0.32, s * 0.5); g.lineTo(-s * 0.22, -s * 0.12); g.lineTo(-s * 0.14, -s * 0.26);
    g.arc(0, -s * 0.42, s * 0.19, Math.PI * 0.8, Math.PI * 0.2, false);
    g.lineTo(s * 0.22, -s * 0.12); g.lineTo(s * 0.32, s * 0.5); g.closePath();
    g.fillStyle = color; g.fill(); g.lineWidth = Math.max(1, s * 0.07); g.strokeStyle = shade(color, 0.45); g.stroke();
    // Hut
    g.fillStyle = shade(color, 0.6); g.fillRect(-s * 0.28, -s * 0.62, s * 0.56, s * 0.08); g.fillRect(-s * 0.16, -s * 0.78, s * 0.32, s * 0.18);
    g.fillStyle = "rgba(255,255,255,.7)"; g.fillRect(-s * 0.22, s * 0.08, s * 0.44, s * 0.06);
  } else {
    meeplePath(g, s);
    g.fillStyle = color; g.fill();
    g.lineWidth = Math.max(1, s * 0.07); g.strokeStyle = shade(color, 0.45); g.stroke();
    if (type === "big") { g.strokeStyle = "rgba(255,255,255,.55)"; g.lineWidth = Math.max(1, s * 0.05); g.beginPath(); g.moveTo(-s * 0.2, -s * 0.02); g.lineTo(s * 0.2, -s * 0.02); g.stroke(); }
  }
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
  const vis = (sx, sy) => !(sx < -z || sy < -z || sx > w + z || sy > h + z);
  // mögliche Felder
  if (opts.cells) for (const [x, y] of opts.cells) {
    const [sx, sy] = toScreen(cam, w, h, x, y);
    if (!vis(sx, sy)) continue;
    g.save(); g.fillStyle = "rgba(255,255,255," + (0.05 + 0.05 * pulse) + ")"; g.strokeStyle = "rgba(255,255,255," + (0.35 + 0.3 * pulse) + ")";
    g.lineWidth = 2; g.setLineDash([z * 0.1, z * 0.08]); rrect(g, sx - z / 2 + 3, sy - z / 2 + 3, z - 6, z - 6, z * 0.08); g.fill(); g.stroke(); g.restore();
  }
  // Plättchen
  for (const [k, T] of Object.entries(G.board)) {
    const [x, y] = k.split(",").map(Number);
    const [sx, sy] = toScreen(cam, w, h, x, y);
    if (!vis(sx, sy)) continue;
    let alpha = 1, sc = 1;
    if (A && A.tiles[k] != null) { const p = Math.min(1, Math.max(0, (A.now - A.tiles[k]) / 320)); alpha = p; sc = 1.25 - 0.25 * (1 - Math.pow(1 - p, 3)); if (p <= 0) continue; }
    if (sc !== 1) { g.save(); g.fillStyle = "rgba(0,0,0," + 0.35 * (sc - 1) * 4 + ")"; g.fillRect(sx - z / 2 + 6, sy - z / 2 + 8, z, z); g.restore(); }
    drawTile(g, T.t, T.r, sx, sy, z, alpha, sc);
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
