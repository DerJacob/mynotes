// =====================================================================
// Inselsiedler – Regeln, Spielbrett und Bots (ohne Oberfläche).
// Angelehnt an das Basisspiel „Die Siedler von Catan“ (Klaus Teuber) und die Seefahrer – alle Regeln lassen sich anpassen.
//
// Spielbrett: spitze Sechsecke in axialen Koordinaten (q, r). Ecken und Kanten werden aus den Feldern berechnet –
// darum funktioniert jede Kartenform aus dem Editor. Landfelder stehen in map.tiles; Meer ist ein Ring um das Land
// plus Felder mit t = "sea" (offenes Meer für Schiffe).
// Der Spielstand `G` ist reines JSON (wird verschlüsselt im Drive gespeichert); das abgeleitete Brett hängt
// nicht-aufzählbar an G._b und wird bei Bedarf neu gebaut.
// =====================================================================

import { rulesFor, setBotRules, reviveBot, changeRules as changeRulesBase } from "./rules-split.js?v=1";
import { duText } from "./du-text.js?v=1";
export { duText };
import * as ST from "./insel-stats.js?v=1";

export const RES = ["wood", "brick", "sheep", "wheat", "ore"];
export const RES_NAME = { wood: "Holz", brick: "Lehm", sheep: "Wolle", wheat: "Getreide", ore: "Erz" };
export const RES_ICON = { wood: "🪵", brick: "🧱", sheep: "🐑", wheat: "🌾", ore: "🪨" };
export const TERRAIN = {
  forest:    { res: "wood",  name: "Wald" },
  hills:     { res: "brick", name: "Hügelland" },
  pasture:   { res: "sheep", name: "Weideland" },
  fields:    { res: "wheat", name: "Ackerland" },
  mountains: { res: "ore",   name: "Gebirge" },
  desert:    { res: null,    name: "Wüste" },
  gold:      { res: "any",   name: "Goldfluss" },
  random:    { res: null,    name: "Zufall" },      // nur im Editor – wird beim Spielstart ausgelost
  sea:       { res: null,    name: "Offenes Meer" } // nur im Editor/Karte – kein Landfeld
};
export const RES_TERRAIN = { wood: "forest", brick: "hills", sheep: "pasture", wheat: "fields", ore: "mountains" };
export const DEV = ["knight", "road", "plenty", "monopoly", "vp"];
export const DEV_NAME = { knight: "Ritter", road: "Straßenbau", plenty: "Erfindung", monopoly: "Monopol", vp: "Siegpunkt" };
export const DEV_TEXT = {
  knight: "Versetze den Räuber (oder Piraten) und ziehe eine Karte. Zählt für die Größte Rittermacht.",
  road: "Baue 2 Straßen oder Schiffe kostenlos.",
  plenty: "Nimm 2 beliebige Rohstoffe aus der Bank.",
  monopoly: "Nenne einen Rohstoff – alle Mitspieler geben dir ihre Karten davon.",
  vp: "1 Siegpunkt. Bleibt verdeckt, bis du gewinnst."
};
export const COLORS = [
  { name: "Rot", c: "#e53935" }, { name: "Blau", c: "#1e88e5" }, { name: "Orange", c: "#fb8c00" },
  { name: "Weiß", c: "#f2f2f2" }, { name: "Grün", c: "#43a047" }, { name: "Lila", c: "#8e24aa" }
];
export const BUILD_NAME = { road: "Straße", ship: "Schiff", settlement: "Siedlung", city: "Stadt", dev: "Entwicklungskarte" };

// ---------------------------------------------------------------------
// Regeln
// ---------------------------------------------------------------------
export const DEFAULT_RULES = {
  vpToWin: 10,
  bonusVP: 2,                 // Längste Handelsstraße / Größte Rittermacht
  longestRoadMin: 5,
  largestArmyMin: 3,
  dice: "random",             // random | deck (36 Kombinationen, fairer)
  noSevenRounds: 0,           // in den ersten N Runden wird eine 7 neu gewürfelt
  robber: true,
  discardLimit: 7,            // wer bei einer 7 MEHR Karten hat, gibt die Hälfte ab
  friendlyRobber: false,      // Spieler mit höchstens 2 sichtbaren Punkten sind geschützt
  bankRate: 4, portGeneric: 3, portSpecial: 2,
  playerTrade: true,
  botOffers: true,            // Bots bieten selbst Tauschgeschäfte an
  bankSize: 19,               // 0 = unbegrenzt
  setupResources: "second",   // second | both | none
  startBonus: 0,              // zusätzlich je Rohstoff zum Start
  devCards: true,
  deck: { knight: 14, road: 2, plenty: 2, monopoly: 2, vp: 5 },
  devSameTurn: false,         // gekaufte Karten sofort spielbar
  devPerTurn: 1,
  specialBuild: "auto",       // Sonder-Bauphase: auto (ab 5 Spielern) | on | off
  ships: false,               // Seefahrer: Schiffe
  shipMove: true,             // ein offenes Schiff pro Zug versetzen
  pirate: false,              // Pirat auf dem Meer
  islandBonus: 0,             // Siegpunkte für die erste Siedlung auf einer fremden Insel
  distanceRule: "normal",     // normal = keine Siedlung direkt neben einer anderen | off = nur die Ecke muss frei sein
  roadCapture: 0,             // so viele Ritterkarten auf einmal ausspielen, um eine fremde Straße zu kapern (0 = aus)
  costs: {
    road:       { wood: 1, brick: 1 },
    ship:       { wood: 1, sheep: 1 },
    settlement: { wood: 1, brick: 1, sheep: 1, wheat: 1 },
    city:       { wheat: 2, ore: 3 },
    dev:        { sheep: 1, wheat: 1, ore: 1 }
  },
  pieces: { road: 15, ship: 15, settlement: 5, city: 4 },
  cityYield: 2
};

export const RULE_PRESETS = [
  { id: "original", name: "Original", desc: "Die Regeln des Basisspiels.", rules: {} },
  { id: "schnell", name: "Schnell", desc: "8 Punkte zum Sieg, 1 Extra-Rohstoff je Sorte, beide Startsiedlungen bringen Ertrag.",
    rules: { vpToWin: 8, startBonus: 1, setupResources: "both" } },
  { id: "gemuetlich", name: "Gemütlich", desc: "Keine 7 in den ersten 2 Runden, freundlicher Räuber, fairer Würfelstapel.",
    rules: { noSevenRounds: 2, friendlyRobber: true, dice: "deck" } },
  { id: "handel", name: "Handelsinsel", desc: "Bank 3:1, Häfen 2:1 bzw. 1:1 – viel Tauschen, 12 Punkte zum Sieg.",
    rules: { bankRate: 3, portGeneric: 2, portSpecial: 1, vpToWin: 12, pieces: { road: 20, settlement: 6, city: 5 } } },
  { id: "seefahrer", name: "Seefahrer", desc: "Schiffe, Pirat und 2 Bonuspunkte für jede neue Insel – 12 Punkte zum Sieg. Passt zur „Inselwelt“.",
    rules: { ships: true, pirate: true, islandBonus: 2, vpToWin: 12 } }
];

const clampInt = (v, lo, hi, d) => { v = Math.round(Number(v)); return Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d; };
/** Regeln mit Standardwerten auffüllen und Grenzen prüfen */
/** Regeln, die für Menschen und Bots getrennt eingestellt werden können */
export const SPLIT_RULES = ["vpToWin", "bonusVP", "discardLimit", "friendlyRobber", "bankRate", "portGeneric", "portSpecial", "setupResources", "startBonus", "devSameTurn", "devPerTurn", "shipMove", "islandBonus", "roadCapture", "costs", "pieces", "cityYield"];
/** Regeln, die nur beim Spielstart wirken */
export const SETUP_RULES = ["setupResources", "startBonus", "bankSize", "deck", "robber", "pirate"];
export const rulesOf = (G, p) => rulesFor(G, p);
/** Regeln im laufenden Spiel ändern */
export function changeRules(G, rules, bot, note) {
  G.fx = [];
  const ch = changeRulesBase(G, rules, bot, { split: SPLIT_RULES, locked: SETUP_RULES, normalize: normalizeRules });
  if (ch.length) { log(G, null, "Die Regeln wurden geändert" + (note ? ": " + note : "") + "."); fx(G, { k: "rules" }); checkWin(G); }
  return ch;
}
export function normalizeRules(r) {
  r = r || {};
  const d = DEFAULT_RULES;
  const out = { ...d, ...r };
  out.vpToWin = clampInt(out.vpToWin, 3, 30, d.vpToWin);
  out.bonusVP = clampInt(out.bonusVP, 0, 5, d.bonusVP);
  out.longestRoadMin = clampInt(out.longestRoadMin, 2, 15, d.longestRoadMin);
  out.largestArmyMin = clampInt(out.largestArmyMin, 1, 15, d.largestArmyMin);
  out.dice = out.dice === "deck" ? "deck" : "random";
  out.noSevenRounds = clampInt(out.noSevenRounds, 0, 10, 0);
  out.robber = out.robber !== false;
  out.discardLimit = clampInt(out.discardLimit, 3, 99, d.discardLimit);
  out.friendlyRobber = !!out.friendlyRobber;
  out.bankRate = clampInt(out.bankRate, 1, 8, d.bankRate);
  out.portGeneric = clampInt(out.portGeneric, 1, 8, d.portGeneric);
  out.portSpecial = clampInt(out.portSpecial, 1, 8, d.portSpecial);
  out.playerTrade = out.playerTrade !== false;
  out.botOffers = out.botOffers !== false;
  out.bankSize = clampInt(out.bankSize, 0, 99, d.bankSize);
  out.setupResources = ["second", "both", "none"].includes(out.setupResources) ? out.setupResources : "second";
  out.startBonus = clampInt(out.startBonus, 0, 5, 0);
  out.devCards = out.devCards !== false;
  out.deck = { ...d.deck, ...(r.deck || {}) };
  for (const k of DEV) out.deck[k] = clampInt(out.deck[k], 0, 40, d.deck[k]);
  out.devSameTurn = !!out.devSameTurn;
  out.devPerTurn = clampInt(out.devPerTurn, 1, 5, 1);
  out.specialBuild = ["auto", "on", "off"].includes(out.specialBuild) ? out.specialBuild : "auto";
  out.ships = !!out.ships;
  out.shipMove = out.shipMove !== false;
  out.pirate = !!out.pirate && out.ships;
  out.islandBonus = clampInt(out.islandBonus, 0, 5, 0);
  out.distanceRule = out.distanceRule === "off" ? "off" : "normal";
  out.roadCapture = clampInt(out.roadCapture, 0, 10, 0);
  out.costs = {};
  for (const k of Object.keys(d.costs)) {
    const src = (r.costs && r.costs[k]) || d.costs[k];
    out.costs[k] = {};
    for (const x of RES) { const n = clampInt(src[x] || 0, 0, 9, 0); if (n) out.costs[k][x] = n; }
    if (!Object.keys(out.costs[k]).length) out.costs[k] = { ...d.costs[k] };   // nichts kostenlos
  }
  out.pieces = { ...d.pieces, ...(r.pieces || {}) };
  out.pieces.road = clampInt(out.pieces.road, 2, 60, 15);
  out.pieces.ship = clampInt(out.pieces.ship, 0, 60, 15);
  out.pieces.settlement = clampInt(out.pieces.settlement, 2, 20, 5);
  out.pieces.city = clampInt(out.pieces.city, 0, 20, 4);
  out.cityYield = clampInt(out.cityYield, 1, 4, 2);
  return out;
}

// ---------------------------------------------------------------------
// Zufall
// ---------------------------------------------------------------------
export function rng(seed) {   // mulberry32
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const rnd = Math.random;
function shuffle(a, r = rnd) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
export const pips = n => (n && n !== 7) ? 6 - Math.abs(7 - n) : 0;
const zero = () => ({ wood: 0, brick: 0, sheep: 0, wheat: 0, ore: 0 });
const total = o => RES.reduce((s, r) => s + (o[r] || 0), 0);

// ---------------------------------------------------------------------
// Geometrie
// ---------------------------------------------------------------------
// Ecken eines spitzen Sechsecks in ganzzahligen Einheiten: x in √3/2, y in 1/2 (Feldgröße 1)
const CORNER = [[1, -1], [1, 1], [0, 2], [-1, 1], [-1, -1], [0, -2]];
export const NB = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];
export const SQ3 = Math.sqrt(3);
export const hexXY = (q, r) => [(2 * q + r) * SQ3 / 2, 1.5 * r];
export const vertXY = v => [v.X * SQ3 / 2, v.Y / 2];
const key = (q, r) => q + "," + r;
export const hexDist = (a, b) => (Math.abs(a.q - b.q) + Math.abs(a.r - b.r) + Math.abs(a.q + a.r - b.q - b.r)) / 2;
export const isLand = t => t.t !== "sea";

/**
 * Abgeleitetes Brett aus einer Karte { tiles:[{q,r,t,n}], ports:[{a:"X,Y", b:"X,Y", type}] }
 *   hexes     Landfelder (Index = Räuber-Position)
 *   sea       Meerfelder: Ring um das Land + offenes Meer aus der Karte (Index = Piraten-Position)
 *   verts     Ecken: hexes (Land), seas (Meer), edges, adj, port
 *   edges     Kanten: hexes (Land), seas (Meer) – Straße braucht Land, Schiff braucht Meer
 *   islands   Anzahl Inseln; hex.island / vert.island
 */
export function buildBoard(map) {
  const landTiles = map.tiles.filter(isLand);
  const hexes = landTiles.map((t, i) => ({ i, q: t.q, r: t.r, t: t.t, n: t.n == null ? null : t.n, verts: [], island: -1 }));
  const hexAt = new Map(hexes.map(h => [key(h.q, h.r), h]));
  const seaPos = new Map();
  for (const t of map.tiles) if (!isLand(t) && !hexAt.has(key(t.q, t.r))) seaPos.set(key(t.q, t.r), { q: t.q, r: t.r, explicit: true });
  for (const h of hexes) for (const [dq, dr] of NB) {
    const k = key(h.q + dq, h.r + dr);
    if (!hexAt.has(k) && !seaPos.has(k)) seaPos.set(k, { q: h.q + dq, r: h.r + dr, explicit: false });
  }
  const sea = [...seaPos.values()].map((s, i) => ({ i, ...s, verts: [], edges: [] }));
  const seaAt = new Map(sea.map(s => [key(s.q, s.r), s]));
  const verts = [], vAt = new Map(), edges = [], eAt = new Map();
  const vid = (X, Y) => {
    const k = X + "," + Y;
    if (!vAt.has(k)) { vAt.set(k, verts.length); verts.push({ i: verts.length, X, Y, k, hexes: [], seas: [], edges: [], adj: [], port: null, island: -1 }); }
    return vAt.get(k);
  };
  const corners = (h, list) => {
    const X0 = 2 * h.q + h.r, Y0 = 3 * h.r;
    for (const c of CORNER) { const v = vid(X0 + c[0], Y0 + c[1]); h.verts.push(v); verts[v][list].push(h.i); }
  };
  for (const h of hexes) corners(h, "hexes");
  for (const s of sea) corners(s, "seas");
  const addEdges = (h, list) => {
    for (let k = 0; k < 6; k++) {
      const a = h.verts[k], b = h.verts[(k + 1) % 6];
      const ek = Math.min(a, b) + "-" + Math.max(a, b);
      let e = eAt.get(ek);
      if (e == null) {
        e = edges.length; eAt.set(ek, e);
        edges.push({ i: e, a, b, hexes: [], seas: [] });
        verts[a].edges.push(e); verts[b].edges.push(e); verts[a].adj.push(b); verts[b].adj.push(a);
      }
      edges[e][list].push(h.i);
      if (list === "seas") h.edges.push(e);
    }
  };
  for (const h of hexes) addEdges(h, "hexes");
  for (const s of sea) addEdges(s, "seas");
  // Inseln = zusammenhängende Landfelder
  let islands = 0;
  for (const h of hexes) {
    if (h.island >= 0) continue;
    const stack = [h]; h.island = islands;
    while (stack.length) {
      const c = stack.pop();
      for (const [dq, dr] of NB) { const o = hexAt.get(key(c.q + dq, c.r + dr)); if (o && o.island < 0) { o.island = islands; stack.push(o); } }
    }
    islands++;
  }
  for (const v of verts) if (v.hexes.length) v.island = hexes[v.hexes[0]].island;
  const ports = [];
  for (const p of map.ports || []) {
    const a = vAt.get(p.a), b = vAt.get(p.b);
    if (a == null || b == null) continue;
    const e = eAt.get(Math.min(a, b) + "-" + Math.max(a, b));
    if (e == null || edges[e].hexes.length !== 1) continue;
    ports.push({ e, type: p.type });
    for (const v of [a, b]) {
      const cur = verts[v].port;
      if (!cur || (cur === "any" && p.type !== "any")) verts[v].port = p.type;
    }
  }
  return { hexes, hexAt, sea, seaAt, verts, vAt, edges, eAt, ports, islands };
}
export const coastalEdges = b => b.edges.filter(e => e.hexes.length === 1);
function board(G) {
  if (!G._b) Object.defineProperty(G, "_b", { value: buildBoard(G.map), enumerable: false, writable: true, configurable: true });
  return G._b;
}
export { board as getBoard };

// ---------------------------------------------------------------------
// Karten erzeugen
// ---------------------------------------------------------------------
export const SHAPES = {
  classic: { name: "Klassisch", rows: [3, 4, 5, 4, 3] },
  small:   { name: "Klein", rows: [2, 3, 4, 3, 2] },
  large:   { name: "Groß (5–6 Spieler)", rows: [3, 4, 5, 6, 5, 4, 3] },
  long:    { name: "Langgezogen", rows: [4, 5, 6, 7, 6, 5, 4] },
  wide:    { name: "Breit", rows: [5, 6, 7, 6, 5] },
  islands: { name: "Inselwelt (Seefahrer)" },
  random:  { name: "Zufällige Insel" }
};

export function shapeFromRows(rows) {
  const out = [], k = Math.floor(rows.length / 2);
  rows.forEach((count, i) => {
    const r = i - k;
    const off = (((count - 1 - r) % 2) + 2) % 2;
    for (let j = 0; j < count; j++) { const X = -(count - 1) + 2 * j + off; out.push({ q: (X - r) / 2, r }); }
  });
  return out;
}
/** Zufällige, zusammenhängende Insel aus n Feldern */
export function randomShape(n, r = rnd) {
  const set = new Map([["0,0", { q: 0, r: 0 }]]);
  while (set.size < n) {
    const cand = new Map();
    for (const h of set.values()) for (const [dq, dr] of NB) {
      const k = key(h.q + dq, h.r + dr);
      if (set.has(k)) continue;
      let nb = 0; for (const [a, b] of NB) if (set.has(key(h.q + dq + a, h.r + dr + b))) nb++;
      const d = Math.max(Math.abs(h.q + dq), Math.abs(h.r + dr), Math.abs(h.q + dq + h.r + dr));
      cand.set(k, { q: h.q + dq, r: h.r + dr, w: nb * nb + 0.5 / (1 + d * 0.3) });
    }
    const list = [...cand.values()];
    let sum = list.reduce((s, c) => s + c.w, 0), x = r() * sum;
    for (const c of list) { x -= c.w; if (x <= 0) { set.set(key(c.q, c.r), { q: c.q, r: c.r }); break; } }
  }
  return [...set.values()];
}
/** Inselwelt: eine Hauptinsel und 3 kleine Inseln, getrennt durch 1–2 Reihen Meer */
export function islandsShape(r = rnd) {
  const minD = (A, B) => { let m = Infinity; for (const a of A) for (const b of B) m = Math.min(m, hexDist(a, b)); return m; };
  const main = randomShape(14 + Math.floor(r() * 4), r);
  const all = main.slice();
  const dirs = shuffle([0, 1, 2, 3, 4, 5], r);
  let placed = 0;
  for (const d of dirs) {
    if (placed >= 3) break;
    const isl = randomShape(3 + Math.floor(r() * 3), r);
    let pick = null;
    for (let dist = 2; dist <= 12; dist++) {
      const off = [NB[d][0] * dist + NB[(d + 1) % 6][0] * Math.floor(r() * 2), NB[d][1] * dist + NB[(d + 1) % 6][1] * Math.floor(r() * 2)];
      const cand = isl.map(p => ({ q: p.q + off[0], r: p.r + off[1] }));
      const m = minD(cand, all);
      if (m >= 3) { pick = cand; break; }   // zwei Reihen Meer dazwischen – Schiffe kommen hinüber
    }
    if (pick) { all.push(...pick); placed++; }
  }
  return all;
}

/** Standard-Verteilung der Landschaften für n Felder (wie 4:3:4:4:3 mit 1 Wüste je 19 Felder) */
export function defaultTerrain(n, deserts, gold = 0) {
  if (deserts == null) deserts = n >= 10 ? Math.max(1, Math.round(n / 19)) : 0;
  deserts = Math.min(deserts, n);
  gold = Math.min(gold, n - deserts);
  const rest = n - deserts - gold, w = { forest: 4, pasture: 4, fields: 4, hills: 3, mountains: 3 };
  const out = { forest: 0, hills: 0, pasture: 0, fields: 0, mountains: 0, desert: deserts, gold };
  const fr = [];
  for (const [t, x] of Object.entries(w)) { const v = rest * x / 18; out[t] = Math.floor(v); fr.push([v - out[t], t]); }
  let left = rest - Object.keys(w).reduce((s, t) => s + out[t], 0);
  fr.sort((a, b) => b[0] - a[0]);
  for (let i = 0; left > 0; i++, left--) out[fr[i % fr.length][1]]++;
  return out;
}
const NUM_BASE = [2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12];
const NUM_EXTRA = [6, 8, 5, 9, 4, 10, 3, 11, 2, 12];
/** n Zahlenchips (18 = Basisspiel, 28 = 5–6 Spieler) */
export function numbersFor(n) {
  const out = [];
  while (out.length + 18 <= n) out.push(...NUM_BASE);
  for (let i = 0; out.length < n; i++) out.push(NUM_EXTRA[i % NUM_EXTRA.length]);
  return out;
}
const isRed = n => n === 6 || n === 8;

/** Zahlen verteilen, so dass 6/8 nicht nebeneinander liegen (und optional keine gleichen Zahlen) */
export function assignNumbers(tiles, opts = {}, r = rnd) {
  const land = tiles.filter(isLand);
  const at = new Map(land.map(t => [key(t.q, t.r), t]));
  const nbrs = t => NB.map(([a, b]) => at.get(key(t.q + a, t.r + b))).filter(Boolean);
  const open = land.filter(t => t.n == null && t.t !== "desert");
  const nums = opts.numbers || numbersFor(open.length);
  const bad = () => {
    let v = 0;
    for (const t of land) if (t.n) for (const o of nbrs(t)) if (o.n) {
      if (opts.noRedNeighbors !== false && isRed(t.n) && isRed(o.n)) v += 10;
      if (opts.noSameNeighbors !== false && t.n === o.n) v += 3;
      if (opts.noRareNeighbors && (t.n === 2 || t.n === 12) && (o.n === 2 || o.n === 12)) v += 1;
    }
    return v;
  };
  let best = null, bestV = Infinity;
  for (let tries = 0; tries < 2500 && bestV > 0; tries++) {
    const s = shuffle(nums.slice(), r);
    open.forEach((t, i) => { t.n = s[i % s.length]; });
    const v = bad();
    if (v < bestV) { bestV = v; best = open.map(t => t.n); }
  }
  open.forEach((t, i) => { t.n = best ? best[i] : null; });
  return tiles;
}

/** Landschaften verteilen – möglichst wenige gleiche Nachbarn */
export function assignTerrain(tiles, counts, r = rnd) {
  tiles = tiles.filter(isLand);
  const list = [];
  for (const [t, c] of Object.entries(counts)) for (let i = 0; i < c; i++) list.push(t);
  while (list.length < tiles.length) list.push("desert");
  const at = new Map(tiles.map(t => [key(t.q, t.r), t]));
  let best = null, bestV = Infinity;
  for (let tries = 0; tries < 300; tries++) {
    const s = shuffle(list.slice(), r);
    tiles.forEach((t, i) => { t.t = s[i]; });
    let v = 0;
    for (const t of tiles) for (const [a, b] of NB) { const o = at.get(key(t.q + a, t.r + b)); if (o && o.t === t.t) v++; }
    if (v < bestV) { bestV = v; best = s; }
    if (v === 0) break;
  }
  tiles.forEach((t, i) => { t.t = best[i]; });
  return tiles;
}

/** Häfen gleichmäßig an der Küste verteilen (9 Häfen bei 30 Küstenkanten) */
export function autoPorts(tiles, r = rnd, count) {
  const b = buildBoard({ tiles, ports: [] });
  const coast = coastalEdges(b);
  if (!coast.length) return [];
  let cx = 0, cy = 0;
  for (const h of b.hexes) { const [x, y] = hexXY(h.q, h.r); cx += x; cy += y; }
  cx /= b.hexes.length; cy /= b.hexes.length;
  const ang = e => { const [x1, y1] = vertXY(b.verts[e.a]), [x2, y2] = vertXY(b.verts[e.b]); return Math.atan2((y1 + y2) / 2 - cy, (x1 + x2) / 2 - cx); };
  coast.sort((a, c) => ang(a) - ang(c));
  const P = count != null ? count : Math.max(0, Math.round(coast.length * 0.3));
  const chosen = [], used = new Set();
  const step = coast.length / Math.max(1, P), start = Math.floor(r() * coast.length);
  for (let i = 0; i < P; i++) {
    for (let k = 0; k < coast.length; k++) {
      const e = coast[(Math.floor(start + i * step) + k) % coast.length];
      if (used.has(e.a) || used.has(e.b)) continue;
      chosen.push(e);
      for (const v of [e.a, e.b]) { used.add(v); for (const w of b.verts[v].adj) used.add(w); }
      break;
    }
  }
  const special = Math.round(chosen.length * 5 / 9);
  const types = [];
  const resOrder = shuffle(RES.slice(), r);
  for (let i = 0; i < chosen.length; i++) types.push(i < special ? resOrder[i % 5] : "any");
  shuffle(types, r);
  return chosen.map((e, i) => ({ a: b.verts[e.a].k, b: b.verts[e.b].k, type: types[i] }));
}

/** Fertige Zufallskarte. opts: { shape, positions, counts, size, numbers… } */
export function generateMap(opts = {}) {
  const r = opts.seed != null ? rng(opts.seed) : rnd;
  const shape = opts.shape || "classic";
  let pos = opts.positions;
  if (!pos) pos = shape === "random" ? randomShape(opts.size || 19, r) : shape === "islands" ? islandsShape(r) : shapeFromRows((SHAPES[shape] || SHAPES.classic).rows);
  const tiles = pos.map(p => ({ q: p.q, r: p.r, t: null, n: null }));
  assignTerrain(tiles, opts.counts || defaultTerrain(tiles.length, null, shape === "islands" ? 2 : 0), r);
  assignNumbers(tiles, opts, r);
  const ports = opts.ports === false ? [] : autoPorts(tiles, r);
  return { name: opts.name || (SHAPES[shape] || SHAPES.classic).name, tiles, ports };
}

/** Karte für den Spielstart fertig machen: Zufallsfelder auslosen, fehlende Zahlen verteilen */
export function resolveMap(map, opts = {}) {
  const tiles = map.tiles.map(t => ({ q: t.q, r: t.r, t: t.t, n: (t.t === "desert" || t.t === "sea") ? null : (t.n || null) }));
  const rand = tiles.filter(t => t.t === "random");
  if (rand.length) assignTerrain(rand, defaultTerrain(rand.length, Math.round(rand.length / 19)));
  for (const t of tiles) if (t.t === "desert") t.n = null;
  assignNumbers(tiles, opts);
  return { name: map.name, tiles, ports: (map.ports || []).map(p => ({ ...p })) };
}

// ---------------------------------------------------------------------
// Neues Spiel
// ---------------------------------------------------------------------
function freshState(G) {
  const defaults = {
    ships: {}, pirate: -1, shipMoved: false, shipsNew: [], home: {}, islandVP: {}, islandsDone: {},
    offer: null, offersMade: 0, offerKeys: [], sb: null, sbQueue: [], thief: "robber"
  };
  for (const [k, v] of Object.entries(defaults)) if (G[k] === undefined) G[k] = v;
}
export function newGame({ map, rules, bot = null, players, start: startAt }) {
  rules = normalizeRules(rules);
  const n = players.length;
  const G = {
    v: 2, rules, map,
    players: players.map((p, i) => ({
      name: p.name || "Spieler " + (i + 1), color: p.color || COLORS[i % COLORS.length].c,
      bot: !!p.bot, level: p.level || "normal",
      res: zero(), dev: [], knights: 0, devBought: 0
    })),
    buildings: {}, roads: {},
    robber: -1, bank: null, deck: [],
    turn: 0, round: 0, cur: 0, phase: "setup",
    setup: null, dice: null, dicePile: [], devPlayed: 0, resume: null, freeRoads: 0,
    pending: {}, longest: null, army: null, log: [], winner: null, stats: { rolls: Array(13).fill(0) },
    started: Date.now()
  };
  freshState(G);
  const b = board(G);
  const desert = b.hexes.find(h => h.t === "desert");
  setBotRules(G, bot, SPLIT_RULES, normalizeRules);
  G.robber = rules.robber && desert ? desert.i : -1;
  if (rules.pirate && b.sea.length) {
    // Pirat startet auf einem Meerfeld möglichst weit weg vom Land-Mittelpunkt
    let best = 0, bd = -1;
    for (const s of b.sea) { const d = Math.abs(s.q) + Math.abs(s.r) + Math.abs(s.q + s.r); if (d > bd) { bd = d; best = s.i; } }
    G.pirate = best;
  }
  if (rules.bankSize) { G.bank = {}; for (const r of RES) G.bank[r] = rules.bankSize; }
  if (rules.devCards) {
    for (const k of DEV) for (let i = 0; i < rules.deck[k]; i++) G.deck.push(k);
    shuffle(G.deck);
  }
  const start = Number.isInteger(startAt) && startAt >= 0 && startAt < n ? startAt : Math.floor(rnd() * n);
  const order = [];
  for (let i = 0; i < n; i++) order.push((start + i) % n);
  for (let i = n - 1; i >= 0; i--) order.push((start + i) % n);
  G.setup = { order, step: 0, need: "settlement", last: null, start };
  G.cur = order[0];
  G.players.forEach((p, i) => { const sb = rulesFor(G, i).startBonus; if (sb) for (const r of RES) give(G, p, r, sb); });
  log(G, null, "Neues Spiel auf „" + (map.name || "Insel") + "“. " + G.players[G.cur].name + " beginnt.");
  return G;
}
/** Gespeicherten Stand wieder benutzbar machen (auch ältere Stände) */
export function revive(G) {
  G.rules = normalizeRules(G.rules);
  reviveBot(G, SPLIT_RULES, normalizeRules);
  freshState(G);
  board(G);
  return G;
}

// ---------------------------------------------------------------------
// Hilfen
// ---------------------------------------------------------------------
function log(G, p, text) { text = duText(text); G.log.push({ p, text, t: G.turn }); if (G.log.length > 250) G.log.splice(0, G.log.length - 250); }
/** Ereignis für Animationen und Töne (wird bei jeder Aktion neu gefüllt) */
function fx(G, e) { (G.fx || (G.fx = [])).push(e); }
function give(G, p, r, n) {
  if (G.bank) n = Math.min(n, G.bank[r]);
  if (n <= 0) return 0;
  if (G.bank) G.bank[r] -= n;
  p.res[r] += n;
  return n;
}
function payBank(G, p, cost) { for (const r of RES) { const c = cost[r] || 0; p.res[r] -= c; if (G.bank) G.bank[r] += c; } }
export const canAfford = (p, cost) => RES.every(r => (p.res[r] || 0) >= (cost[r] || 0));
export const handSize = p => total(p.res);
export const bankHas = (G, r, n = 1) => !G.bank || G.bank[r] >= n;
export const costText = cost => RES.filter(r => cost[r]).map(r => cost[r] + "× " + RES_NAME[r]).join(", ");
const fmtRes = o => RES.filter(r => o[r]).map(r => o[r] + " " + RES_NAME[r]).join(", ") || "nichts";
export { fmtRes };

/** Wer baut gerade? (in der Sonder-Bauphase nicht der Spieler am Zug) */
export const activePlayer = G => G.phase === "special" ? G.sb : G.cur;
export function specialActive(G) {
  const s = G.rules.specialBuild;
  return s === "on" || (s === "auto" && G.players.length >= 5);
}

export function counts(G, pi) {
  let s = 0, c = 0, r = 0, sh = 0;
  for (const b of Object.values(G.buildings)) if (b.p === pi) b.city ? c++ : s++;
  for (const o of Object.values(G.roads)) if (o === pi) r++;
  for (const o of Object.values(G.ships || {})) if (o === pi) sh++;
  return { settlements: s, cities: c, roads: r, ships: sh };
}
export function piecesLeft(G, pi) {
  const c = counts(G, pi), P = rulesFor(G, pi).pieces;
  return { road: P.road - c.roads, ship: G.rules.ships ? P.ship - c.ships : 0, settlement: P.settlement - c.settlements, city: P.city - c.cities };
}
export function vp(G, pi, hidden = true) {
  const c = counts(G, pi), p = G.players[pi], R = rulesFor(G, pi);
  let v = c.settlements + 2 * c.cities + ((G.islandVP && G.islandVP[pi]) || 0);
  if (G.longest && G.longest.p === pi) v += R.bonusVP;
  if (G.army && G.army.p === pi) v += R.bonusVP;
  if (hidden) v += p.dev.filter(d => d.t === "vp").length;
  return v;
}
export function rate(G, pi, r) {
  const b = board(G), R = rulesFor(G, pi);
  let best = R.bankRate;
  for (const [v, bd] of Object.entries(G.buildings)) {
    if (bd.p !== pi) continue;
    const port = b.verts[v].port;
    if (port === "any") best = Math.min(best, R.portGeneric);
    else if (port === r) best = Math.min(best, R.portSpecial);
  }
  return best;
}
export function production(G, pi) {
  const b = board(G), out = { ...zero(), any: 0 };
  for (const [v, bd] of Object.entries(G.buildings)) {
    if (bd.p !== pi) continue;
    for (const h of b.verts[v].hexes) {
      const hex = b.hexes[h], res = TERRAIN[hex.t] && TERRAIN[hex.t].res;
      if (!res || h === G.robber) continue;
      out[res] += pips(hex.n) * (bd.city ? rulesFor(G, pi).cityYield : 1);
    }
  }
  return out;
}

// ---------------------------------------------------------------------
// Erlaubte Orte
// ---------------------------------------------------------------------
function spacingOk(G, b, v) {
  if (!b.verts[v].hexes.length || G.buildings[v]) return false;
  if (G.rules.distanceRule === "off") return true;
  for (const w of b.verts[v].adj) if (G.buildings[w]) return false;
  return true;
}
function touchesNetwork(G, b, pi, v) {
  for (const e of b.verts[v].edges) if (G.roads[e] === pi || G.ships[e] === pi) return true;
  return false;
}
export function settlementSpots(G, pi, setup = G.phase === "setup") {
  const b = board(G);
  if (piecesLeft(G, pi).settlement <= 0) return [];
  const out = [];
  for (const v of b.verts) if (spacingOk(G, b, v.i) && (setup || touchesNetwork(G, b, pi, v.i))) out.push(v.i);
  return out;
}
const occupied = (G, e) => G.roads[e] != null || G.ships[e] != null;
function roadOk(G, b, pi, e) {
  const E = b.edges[e];
  if (!E.hexes.length || occupied(G, e)) return false;
  for (const v of [E.a, E.b]) {
    const bd = G.buildings[v];
    if (bd && bd.p === pi) return true;
    if (bd && bd.p !== pi) continue;
    for (const e2 of b.verts[v].edges) if (G.roads[e2] === pi) return true;   // Straßen hängen nur an Straßen (oder Gebäuden)
  }
  return false;
}
export function roadSpots(G, pi) {
  const b = board(G);
  if (piecesLeft(G, pi).road <= 0) return [];
  if (G.phase === "setup") {
    const v = G.setup.last;
    return v == null ? [] : b.verts[v].edges.filter(e => b.edges[e].hexes.length && !occupied(G, e));
  }
  return b.edges.filter(e => roadOk(G, b, pi, e.i)).map(e => e.i);
}
export const pirateEdges = G => (G.pirate >= 0 && board(G).sea[G.pirate]) ? board(G).sea[G.pirate].edges : [];
function shipOk(G, b, pi, e, ignore) {
  const E = b.edges[e];
  if (!E.seas.length || occupied(G, e) || e === ignore) return false;
  if (pirateEdges(G).includes(e)) return false;
  for (const v of [E.a, E.b]) {
    const bd = G.buildings[v];
    if (bd && bd.p === pi) return true;
    if (bd && bd.p !== pi) continue;
    for (const e2 of b.verts[v].edges) if (e2 !== ignore && G.ships[e2] === pi) return true;   // Schiffe hängen nur an Schiffen (oder Gebäuden)
  }
  return false;
}
export function shipSpots(G, pi, ignore = -1) {
  if (!G.rules.ships || piecesLeft(G, pi).ship <= 0 && ignore < 0) return [];
  const b = board(G);
  return b.edges.filter(e => shipOk(G, b, pi, e.i, ignore)).map(e => e.i);
}
/** Schiffe, die gerade versetzt werden dürfen (offenes Ende, nicht in diesem Zug gebaut, nicht am Piraten) */
export function movableShips(G, pi) {
  const R = rulesFor(G, pi);
  if (!R.ships || !R.shipMove || G.shipMoved || G.phase !== "main" || pi !== G.cur) return [];
  const b = board(G), pe = pirateEdges(G), out = [];
  for (const [e, o] of Object.entries(G.ships)) {
    if (o !== pi || G.shipsNew.includes(+e) || pe.includes(+e)) continue;
    const E = b.edges[e];
    const open = [E.a, E.b].some(v => {
      const bd = G.buildings[v];
      if (bd && bd.p === pi) return false;
      return !b.verts[v].edges.some(e2 => e2 !== +e && G.ships[e2] === pi);
    });
    if (open && shipSpots(G, pi, +e).length) out.push(+e);
  }
  return out;
}
export function citySpots(G, pi) {
  if (piecesLeft(G, pi).city <= 0) return [];
  return Object.entries(G.buildings).filter(([, bd]) => bd.p === pi && !bd.city).map(([v]) => +v);
}
const protectedP = (G, p) => rulesFor(G, p).friendlyRobber && vp(G, p, false) <= 2;
export function robberSpots(G) {
  const b = board(G), cur = G.cur;
  let list = b.hexes.filter(h => h.i !== G.robber).map(h => h.i);
  if (G.rules.friendlyRobber || (G.botRules && G.botRules.friendlyRobber)) {
    const safe = list.filter(h => b.hexes[h].verts.every(v => { const bd = G.buildings[v]; return !bd || bd.p === cur || !protectedP(G, bd.p); }));
    if (safe.length) list = safe;
  }
  return list;
}
export function pirateSpots(G) {
  if (!G.rules.pirate) return [];
  return board(G).sea.filter(s => s.i !== G.pirate).map(s => s.i);
}
export function stealTargets(G, hex) {
  const b = board(G), out = new Set();
  for (const v of b.hexes[hex].verts) {
    const bd = G.buildings[v];
    if (bd && bd.p !== G.cur && handSize(G.players[bd.p]) > 0 && !protectedP(G, bd.p)) out.add(bd.p);
  }
  return [...out];
}
export function pirateTargets(G, sea) {
  const b = board(G), out = new Set();
  for (const e of b.sea[sea].edges) {
    const o = G.ships[e];
    if (o != null && o !== G.cur && handSize(G.players[o]) > 0 && !protectedP(G, o)) out.add(o);
  }
  return [...out];
}
export const currentStealTargets = G => G.thief === "pirate" ? pirateTargets(G, G.pirate) : (G.robber >= 0 ? stealTargets(G, G.robber) : []);
export function playableDev(G, pi) {
  const p = G.players[pi], R = rulesFor(G, pi);
  if (pi !== G.cur || !["roll", "main"].includes(G.phase) || G.devPlayed >= R.devPerTurn) return [];
  const out = new Set();
  for (const d of p.dev) if (d.t !== "vp" && (R.devSameTurn || d.turn < G.turn)) out.add(d.t);
  if (out.has("road") && !roadSpots(G, pi).length && !shipSpots(G, pi).length) out.delete("road");
  return [...out];
}

/** Ritterkarten, die jetzt ausgespielt werden dürften */
export function playableKnights(G, pi) {
  const R = rulesFor(G, pi);
  return G.players[pi].dev.filter(d => d.t === "knight" && (R.devSameTurn || d.turn < G.turn)).length;
}
/** Fremde Straßen, die mit Rittern gekapert werden können (Hausregel) */
export function captureSpots(G, pi) {
  const R = rulesFor(G, pi), N = R.roadCapture;
  if (!N || pi !== G.cur || G.phase !== "main" || G.devPlayed >= R.devPerTurn) return [];
  if (playableKnights(G, pi) < N || piecesLeft(G, pi).road <= 0) return [];
  const b = board(G), out = [];
  for (const [e, o] of Object.entries(G.roads)) {
    if (o === pi) continue;
    const E = b.edges[e];
    // Straßen direkt an Siedlungen/Städten ihres Besitzers sind geschützt
    if ([E.a, E.b].some(v => G.buildings[v] && G.buildings[v].p === o)) continue;
    const linked = [E.a, E.b].some(v => {
      const bd = G.buildings[v];
      if (bd && bd.p === pi) return true;
      if (bd) return false;
      return b.verts[v].edges.some(e2 => e2 !== +e && G.roads[e2] === pi);
    });
    if (linked) out.push(+e);
  }
  return out;
}

// ---------------------------------------------------------------------
// Längste Handelsstraße (Straßen + Schiffe) & Größte Rittermacht
// ---------------------------------------------------------------------
export function roadLength(G, pi) {
  const b = board(G);
  const mine = [];
  for (const [e, o] of Object.entries(G.roads)) if (o === pi) mine.push(+e);
  for (const [e, o] of Object.entries(G.ships)) if (o === pi) mine.push(+e);
  if (!mine.length) return 0;
  let best = 0;
  const used = new Set();
  const own = v => { const bd = G.buildings[v]; return bd && bd.p === pi; };
  const blocked = v => { const bd = G.buildings[v]; return bd && bd.p !== pi; };
  const kind = e => G.roads[e] === pi ? "road" : G.ships[e] === pi ? "ship" : null;
  const dfs = (v, len, last) => {
    if (len > best) best = len;
    if (len > 0 && blocked(v)) return;
    for (const e of b.verts[v].edges) {
      const k = kind(e);
      if (!k || used.has(e)) continue;
      if (last && k !== last && !own(v)) continue;   // Wechsel Straße ↔ Schiff nur an eigener Siedlung
      used.add(e);
      const E = b.edges[e];
      dfs(E.a === v ? E.b : E.a, len + 1, k);
      used.delete(e);
    }
  };
  const starts = new Set();
  for (const e of mine) { starts.add(b.edges[e].a); starts.add(b.edges[e].b); }
  for (const v of starts) dfs(v, 0, null);
  return best;
}
function updateLongest(G) {
  const n = G.players.length, min = G.rules.longestRoadMin;
  const lens = []; for (let i = 0; i < n; i++) lens.push(roadLength(G, i));
  const max = Math.max(...lens);
  const old = G.longest ? G.longest.p : null;
  let holder = null;
  if (max >= min) {
    if (old != null && lens[old] === max) holder = old;
    else { const c = lens.map((l, i) => l === max ? i : -1).filter(i => i >= 0); if (c.length === 1) holder = c[0]; }
  }
  G.longest = holder == null ? null : { p: holder, len: lens[holder] };
  if (holder !== old) {
    if (holder != null) fx(G, { k: "longest", p: holder });
    if (holder != null) log(G, holder, G.players[holder].name + " hat jetzt die Längste Handelsstraße (" + lens[holder] + ").");
    else if (old != null) log(G, old, "Die Längste Handelsstraße ist frei.");
  }
  G.roadLens = lens;
}
function updateArmy(G, pi) {
  const k = G.players[pi].knights;
  if (k < G.rules.largestArmyMin) return;
  if (!G.army || (G.army.p !== pi && k > G.army.size)) {
    G.army = { p: pi, size: k };
    fx(G, { k: "army", p: pi });
    log(G, pi, G.players[pi].name + " hat jetzt die Größte Rittermacht (" + k + ").");
  } else if (G.army.p === pi) G.army.size = k;
}
function islandCheck(G, pi, v) {
  const R = rulesFor(G, pi), b = board(G), isl = b.verts[v].island;
  if (!R.islandBonus || isl < 0) return;
  const home = G.home[pi] || [], done = G.islandsDone[pi] || (G.islandsDone[pi] = []);
  if (home.includes(isl) || done.includes(isl)) return;
  done.push(isl);
  G.islandVP[pi] = (G.islandVP[pi] || 0) + R.islandBonus;
  fx(G, { k: "island", p: pi });
  log(G, pi, G.players[pi].name + " besiedelt eine neue Insel: +" + R.islandBonus + " Siegpunkte!");
}

// ---------------------------------------------------------------------
// Aktionen: act(G, a) → null oder Fehlertext
// ---------------------------------------------------------------------
export function act(G, a) {
  if (G.phase === "over" && a.type !== "continue") return "Das Spiel ist vorbei.";
  G.fx = [];
  const fn = ACTIONS[a.type];
  if (!fn) return "Unbekannte Aktion";
  const before = ST.pre(G);
  const err = fn(G, a);
  if (!err) checkWin(G);
  if (!err) try { ST.tally(G, a, before, STATS_H); } catch (e) { console.warn("Statistik", e); }
  return err || null;
}
/** Helfer für die Statistik */
const hexOf = (G, i) => board(G).hexes.find(x => x.i === i);
const STATS_H = {
  vp: (G, p) => vp(G, p, G.phase === "over"),
  hexOwners: (G, i) => { const hx = hexOf(G, i); return hx ? [...new Set(hx.verts.map(v => G.buildings[v] && G.buildings[v].p).filter(p => p != null))] : []; },
  hexLabel: (G, i) => { const hx = hexOf(G, i); return hx ? (TERRAIN[hx.t] ? TERRAIN[hx.t].name : "Feld") + (hx.n ? " " + hx.n : "") : "Feld"; }
};
export const statsRender = ST.render;

function checkWin(G) {
  if (G.phase === "setup" || G.phase === "over" || G.phase === "special" || G.endless) return;   // gewonnen wird nur im eigenen Zug
  if (vp(G, G.cur) >= rulesFor(G, G.cur).vpToWin) {
    G.overFrom = G.phase;
    G.phase = "over"; G.winner = G.cur; G.ended = Date.now();
    fx(G, { k: "win", p: G.cur });
    log(G, G.cur, G.players[G.cur].name + " gewinnt mit " + vp(G, G.cur) + " Siegpunkten!");
  }
}

function rollDice(G) {
  if (G.rules.dice === "deck") {
    if (G.dicePile.length < 5) {
      G.dicePile = [];
      for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) G.dicePile.push([a, b]);
      shuffle(G.dicePile);
    }
    return G.dicePile.pop();
  }
  return [1 + Math.floor(rnd() * 6), 1 + Math.floor(rnd() * 6)];
}

function produce(G, sum) {
  const b = board(G);
  const demand = {}; for (const r of RES) demand[r] = new Map();
  const gold = {}, flows = [];
  for (const hex of b.hexes) {
    if (hex.n === sum && hex.i === G.robber) {   // für die Statistik: was der Räuber verhindert
      const r0 = TERRAIN[hex.t] && TERRAIN[hex.t].res;
      if (r0) for (const v of hex.verts) { const bd = G.buildings[v]; if (bd) fx(G, { k: "blocked", p: bd.p, r: r0, n: bd.city ? rulesFor(G, bd.p).cityYield : 1 }); }
    }
    if (hex.n !== sum || hex.i === G.robber) continue;
    const res = TERRAIN[hex.t] && TERRAIN[hex.t].res;
    if (!res) continue;
    for (const v of hex.verts) {
      const bd = G.buildings[v];
      if (!bd) continue;
      const amt = bd.city ? rulesFor(G, bd.p).cityYield : 1;
      if (res === "any") gold[bd.p] = (gold[bd.p] || 0) + amt;
      else { demand[res].set(bd.p, (demand[res].get(bd.p) || 0) + amt); flows.push({ p: bd.p, r: res, n: amt, hex: hex.i, v }); }
    }
  }
  const got = G.players.map(() => zero());
  for (const r of RES) {
    const m = demand[r];
    if (!m.size) continue;
    const need = [...m.values()].reduce((s, x) => s + x, 0);
    if (!G.bank || G.bank[r] >= need) for (const [p, n] of m) got[p][r] += give(G, G.players[p], r, n);
    else if (m.size === 1) for (const [p, n] of m) got[p][r] += give(G, G.players[p], r, n);
    else log(G, null, "Die Bank hat nicht genug " + RES_NAME[r] + " – niemand bekommt davon etwas.");
  }
  got.forEach((g, i) => { if (total(g)) log(G, i, G.players[i].name + " erhält " + fmtRes(g) + "."); });
  const left = got.map(g => ({ ...g }));
  for (const f of flows) { const n = Math.min(f.n, left[f.p][f.r]); if (n > 0) { left[f.p][f.r] -= n; fx(G, { k: "gain", p: f.p, r: f.r, n, hex: f.hex }); } }
  const pend = {};
  for (const [p, n] of Object.entries(gold)) pend[p] = n;
  return pend;
}

function startRobber(G, resume) {
  if (!G.rules.robber && !G.rules.pirate) { G.phase = resume; return; }
  G.resume = resume;
  G.phase = "robber";
}

function nextTurn(G) {
  G.turn++; G.devPlayed = 0; G.dice = null;
  G.cur = (G.cur + 1) % G.players.length;
  if (G.cur === G.setup.start) G.round++;
  G.phase = "roll";
  G.shipMoved = false; G.shipsNew = []; G.offersMade = 0; G.offerKeys = []; G.offer = null;
  G.sb = null; G.sbQueue = [];
  fx(G, { k: "turn", p: G.cur });
}

function endSetup(G) {
  G.phase = "roll"; G.cur = G.setup.start; G.turn = 1; G.round = 0;
  updateLongest(G);
  log(G, null, "Die Gründungsphase ist vorbei. " + G.players[G.cur].name + " würfelt als Erste/r.");
}

/** Baut der richtige Spieler in der richtigen Phase? → Spielerindex oder Fehlertext */
function builder(G) {
  if (G.phase === "main") return G.cur;
  if (G.phase === "special") return G.sb;
  return "Jetzt kannst du nicht bauen.";
}

const ACTIONS = {
  setupSettlement(G, { v }) {
    if (G.phase !== "setup" || G.setup.need !== "settlement") return "Gerade keine Siedlung dran.";
    if (!settlementSpots(G, G.cur, true).includes(v)) return "Hier darf keine Siedlung stehen.";
    const b = board(G), p = G.players[G.cur];
    G.buildings[v] = { p: G.cur, city: false };
    const home = G.home[G.cur] || (G.home[G.cur] = []);
    if (b.verts[v].island >= 0 && !home.includes(b.verts[v].island)) home.push(b.verts[v].island);
    G.setup.last = v; G.setup.need = "road";
    const second = G.setup.step >= G.players.length;
    const R = rulesFor(G, G.cur).setupResources;
    if (R === "both" || (R === "second" && second)) {
      const got = zero();
      for (const h of b.verts[v].hexes) {
        const res = TERRAIN[b.hexes[h].t].res;
        if (res === "any") { const r = RES[Math.floor(rnd() * 5)]; if (give(G, p, r, 1)) { got[r]++; fx(G, { k: "gain", p: G.cur, r, n: 1, hex: h }); } }
        else if (res && give(G, p, res, 1)) { got[res]++; fx(G, { k: "gain", p: G.cur, r: res, n: 1, hex: h }); }
      }
      if (total(got)) log(G, G.cur, p.name + " erhält " + fmtRes(got) + ".");
    }
    fx(G, { k: "build", what: "settlement", i: v, p: G.cur });
    log(G, G.cur, p.name + " gründet eine Siedlung.");
  },
  setupRoad(G, { e }) {
    if (G.phase !== "setup" || G.setup.need !== "road") return "Gerade keine Straße dran.";
    if (!roadSpots(G, G.cur).includes(e)) return "Die Straße muss an deiner neuen Siedlung liegen.";
    G.roads[e] = G.cur;
    fx(G, { k: "build", what: "road", i: e, p: G.cur });
    G.setup.step++; G.setup.need = "settlement"; G.setup.last = null;
    if (G.setup.step >= G.setup.order.length) endSetup(G);
    else { G.cur = G.setup.order[G.setup.step]; skipStuckSetup(G); }
  },
  roll(G) {
    if (G.phase !== "roll") return "Jetzt wird nicht gewürfelt.";
    let d = rollDice(G);
    while (d[0] + d[1] === 7 && G.round < G.rules.noSevenRounds) d = rollDice(G);
    G.dice = d;
    const sum = d[0] + d[1];
    G.stats.rolls[sum]++;
    fx(G, { k: "roll", d, sum });
    log(G, G.cur, G.players[G.cur].name + " würfelt " + sum + ".");
    if (sum === 7) {
      G.pending = {};
      if (G.rules.robber || G.rules.pirate)
        G.players.forEach((p, i) => { const n = handSize(p); if (n > rulesFor(G, i).discardLimit) G.pending[i] = Math.floor(n / 2); });
      if (Object.keys(G.pending).length) { G.phase = "discard"; G.resume = "main"; }
      else startRobber(G, "main");
      return;
    }
    G.pending = produce(G, sum);
    G.phase = Object.keys(G.pending).length ? "gold" : "main";
  },
  discard(G, { p, res }) {
    if (G.phase !== "discard" || !G.pending[p]) return "Du musst nichts abgeben.";
    const pl = G.players[p];
    if (total(res) !== G.pending[p]) return "Du musst genau " + G.pending[p] + " Karten abgeben.";
    for (const r of RES) if ((res[r] || 0) > pl.res[r] || (res[r] || 0) < 0) return "So viele Karten hast du nicht.";
    payBank(G, pl, res);
    fx(G, { k: "discard", p, res: { ...res } });
    log(G, p, pl.name + " gibt " + G.pending[p] + " Karten ab.");
    delete G.pending[p];
    if (!Object.keys(G.pending).length) startRobber(G, "main");
  },
  gold(G, { p, res }) {
    if (G.phase !== "gold" || !G.pending[p]) return "Keine Goldfluss-Wahl offen.";
    if (total(res) !== G.pending[p]) return "Wähle genau " + G.pending[p] + " Rohstoffe.";
    for (const r of RES) if ((res[r] || 0) < 0 || !bankHas(G, r, res[r] || 0)) return "Die Bank hat nicht genug " + RES_NAME[r] + ".";
    for (const r of RES) if (res[r]) { give(G, G.players[p], r, res[r]); fx(G, { k: "gain", p, r, n: res[r], bank: true }); }
    log(G, p, G.players[p].name + " nimmt aus dem Goldfluss " + fmtRes(res) + ".");
    delete G.pending[p];
    if (!Object.keys(G.pending).length) G.phase = "main";
  },
  robber(G, { hex, pirate }) {
    if (G.phase !== "robber") return "Der Räuber wird gerade nicht versetzt.";
    let t;
    if (pirate != null) {
      if (!pirateSpots(G).includes(pirate)) return "Dorthin darf der Pirat nicht.";
      fx(G, { k: "pirate", from: G.pirate, to: pirate });
      G.pirate = pirate; G.thief = "pirate";
      t = pirateTargets(G, pirate);
      log(G, G.cur, G.players[G.cur].name + " versetzt den Piraten.");
    } else {
      if (!G.rules.robber) return "Ohne Räuber – versetze den Piraten.";
      if (!robberSpots(G).includes(hex)) return "Dorthin darf der Räuber nicht.";
      fx(G, { k: "robber", from: G.robber, to: hex });
      G.robber = hex; G.thief = "robber";
      t = stealTargets(G, hex);
      log(G, G.cur, G.players[G.cur].name + " versetzt den Räuber.");
    }
    if (t.length === 1) return ACTIONS.steal(G, { target: t[0], auto: true });
    if (t.length > 1) { G.phase = "steal"; return; }
    G.phase = G.resume || "main"; G.resume = null;
  },
  steal(G, { target, auto }) {
    if (G.phase !== "steal" && !auto) return "Gerade wird nicht geraubt.";
    const victim = G.players[target];
    if (!victim || !currentStealTargets(G).includes(target)) return "Bei diesem Spieler kannst du nicht rauben.";
    const pool = [];
    for (const r of RES) for (let i = 0; i < victim.res[r]; i++) pool.push(r);
    const r = pool[Math.floor(rnd() * pool.length)];
    victim.res[r]--; G.players[G.cur].res[r]++;
    G.lastSteal = { from: target, to: G.cur, r, n: G.log.length };
    fx(G, { k: "steal", from: target, to: G.cur, r });
    log(G, G.cur, G.players[G.cur].name + (G.thief === "pirate" ? " kapert bei " : " raubt ") + victim.name + " eine Karte.");
    G.phase = G.resume || "main"; G.resume = null;
  },
  road(G, { e }) {
    const free = G.phase === "roadBuilding";
    const who = free ? G.cur : builder(G);
    if (typeof who === "string") return who;
    const p = G.players[who], cost = rulesFor(G, who).costs.road;
    if (!free && !canAfford(p, cost)) return "Dir fehlen Rohstoffe für eine Straße.";
    if (!roadSpots(G, who).includes(e)) return "Hier kannst du keine Straße bauen.";
    if (!free) { payBank(G, p, cost); fx(G, { k: "pay", p: who, cost, at: { edge: e } }); }
    G.roads[e] = who;
    fx(G, { k: "build", what: "road", i: e, p: who });
    log(G, who, p.name + " baut eine Straße.");
    updateLongest(G);
    if (free) freeBuilt(G);
  },
  ship(G, { e }) {
    if (!G.rules.ships) return "Schiffe sind ausgeschaltet.";
    const free = G.phase === "roadBuilding";
    const who = free ? G.cur : builder(G);
    if (typeof who === "string") return who;
    const p = G.players[who], cost = rulesFor(G, who).costs.ship;
    if (!free && !canAfford(p, cost)) return "Dir fehlen Rohstoffe für ein Schiff.";
    if (!shipSpots(G, who).includes(e)) return "Hier kannst du kein Schiff bauen.";
    if (!free) { payBank(G, p, cost); fx(G, { k: "pay", p: who, cost, at: { edge: e } }); }
    G.ships[e] = who;
    fx(G, { k: "build", what: "ship", i: e, p: who });
    G.shipsNew.push(e);
    log(G, who, p.name + " baut ein Schiff.");
    updateLongest(G);
    if (free) freeBuilt(G);
  },
  moveShip(G, { from, to }) {
    if (!movableShips(G, G.cur).includes(from)) return "Dieses Schiff kann nicht versetzt werden.";
    if (!shipSpots(G, G.cur, from).includes(to)) return "Dorthin kann das Schiff nicht fahren.";
    delete G.ships[from];
    G.ships[to] = G.cur;
    G.shipMoved = true;
    fx(G, { k: "move", from, to, p: G.cur });
    G.shipsNew.push(to);
    log(G, G.cur, G.players[G.cur].name + " versetzt ein Schiff.");
    updateLongest(G);
  },
  endRoads(G) {
    if (G.phase !== "roadBuilding") return "Kein Straßenbau aktiv.";
    G.phase = G.resume || "main"; G.resume = null; G.freeRoads = 0;
  },
  settlement(G, { v }) {
    const who = builder(G);
    if (typeof who === "string") return who;
    const p = G.players[who], cost = rulesFor(G, who).costs.settlement;
    if (!canAfford(p, cost)) return "Dir fehlen Rohstoffe für eine Siedlung.";
    if (!settlementSpots(G, who, false).includes(v)) return "Hier darf keine Siedlung stehen.";
    payBank(G, p, cost);
    fx(G, { k: "pay", p: who, cost, at: { vert: v } });
    G.buildings[v] = { p: who, city: false };
    fx(G, { k: "build", what: "settlement", i: v, p: who });
    log(G, who, p.name + " baut eine Siedlung.");
    islandCheck(G, who, v);
    updateLongest(G);   // kann fremde Straßen unterbrechen
  },
  city(G, { v }) {
    const who = builder(G);
    if (typeof who === "string") return who;
    const p = G.players[who], cost = rulesFor(G, who).costs.city;
    if (!canAfford(p, cost)) return "Dir fehlen Rohstoffe für eine Stadt.";
    if (!citySpots(G, who).includes(v)) return "Hier kannst du keine Stadt bauen.";
    payBank(G, p, cost);
    fx(G, { k: "pay", p: who, cost, at: { vert: v } });
    G.buildings[v].city = true;
    fx(G, { k: "build", what: "city", i: v, p: who });
    log(G, who, p.name + " baut eine Stadt.");
  },
  buyDev(G) {
    const who = builder(G);
    if (typeof who === "string") return who;
    if (!G.rules.devCards) return "Entwicklungskarten sind ausgeschaltet.";
    if (!G.deck.length) return "Es gibt keine Entwicklungskarten mehr.";
    const p = G.players[who], cost = rulesFor(G, who).costs.dev;
    if (!canAfford(p, cost)) return "Dir fehlen Rohstoffe für eine Entwicklungskarte.";
    payBank(G, p, cost);
    fx(G, { k: "pay", p: who, cost, at: { bank: true } });
    fx(G, { k: "dev", p: who });
    const t = G.deck.pop();
    // In der Sonder-Bauphase gekaufte Karten zählen als „vor dem eigenen nächsten Zug gekauft“
    p.dev.push({ t, turn: G.phase === "special" ? G.turn : G.turn });
    p.devBought++;
    G.lastDev = { p: who, t };
    log(G, who, p.name + " kauft eine Entwicklungskarte.");
  },
  playDev(G, { card, res }) {
    const p = G.players[G.cur];
    if (!playableDev(G, G.cur).includes(card)) return "Diese Karte kannst du gerade nicht ausspielen.";
    const idx = p.dev.findIndex(d => d.t === card && (rulesFor(G, G.cur).devSameTurn || d.turn < G.turn));
    if (card === "plenty") {
      if (!Array.isArray(res) || res.length !== 2 || !res.every(r => RES.includes(r))) return "Wähle zwei Rohstoffe.";
      const need = {}; for (const r of res) need[r] = (need[r] || 0) + 1;
      for (const r of Object.keys(need)) if (!bankHas(G, r, need[r])) return "Die Bank hat nicht genug " + RES_NAME[r] + ".";
    }
    if (card === "monopoly" && !RES.includes(res)) return "Wähle einen Rohstoff.";
    p.dev.splice(idx, 1);
    G.devPlayed++;
    fx(G, { k: "play", p: G.cur, card });
    log(G, G.cur, p.name + " spielt „" + DEV_NAME[card] + "“.");
    if (card === "knight") {
      p.knights++;
      updateArmy(G, G.cur);
      startRobber(G, G.phase);
    } else if (card === "road") {
      const left = piecesLeft(G, G.cur);
      G.freeRoads = Math.min(2, left.road + left.ship);
      G.resume = G.phase; G.phase = "roadBuilding";
    } else if (card === "plenty") {
      for (const r of res) if (give(G, p, r, 1)) fx(G, { k: "gain", p: G.cur, r, n: 1, bank: true });
      log(G, G.cur, p.name + " nimmt " + res.map(r => RES_NAME[r]).join(" und ") + ".");
    } else if (card === "monopoly") {
      let n = 0;
      G.players.forEach((o, i) => { if (i !== G.cur) { if (o.res[res]) fx(G, { k: "take", from: i, to: G.cur, r: res, n: o.res[res] }); n += o.res[res]; p.res[res] += o.res[res]; o.res[res] = 0; } });
      log(G, G.cur, p.name + " bekommt " + n + "× " + RES_NAME[res] + ".");
    }
  },
  bank(G, { give: g, get }) {
    if (G.phase !== "main") return "Handeln geht nach dem Würfeln.";
    if (!RES.includes(g) || !RES.includes(get) || g === get) return "Ungültiger Tausch.";
    const p = G.players[G.cur], k = rate(G, G.cur, g);
    if (p.res[g] < k) return "Du brauchst " + k + "× " + RES_NAME[g] + ".";
    if (!bankHas(G, get)) return "Die Bank hat kein " + RES_NAME[get] + " mehr.";
    p.res[g] -= k; if (G.bank) G.bank[g] += k;
    give(G, p, get, 1);
    fx(G, { k: "bank", p: G.cur, give: g, n: k, get });
    log(G, G.cur, p.name + " tauscht " + k + " " + RES_NAME[g] + " gegen 1 " + RES_NAME[get] + ".");
  },
  trade(G, { with: o, give: g, get }) {
    if (G.phase !== "main") return "Handeln geht nach dem Würfeln.";
    return doTrade(G, o, g, get);
  },
  /** Der Spieler am Zug schlägt einem Mitspieler einen Tausch vor (Antwort mit respond) */
  propose(G, { to, give: g, get }) {
    if (G.phase !== "main") return "Handeln geht nach dem Würfeln.";
    if (!G.rules.playerTrade) return "Handel mit Mitspielern ist ausgeschaltet.";
    if (to === G.cur || !G.players[to]) return "Ungültiger Partner.";
    if (!total(g) || !total(get)) return "Beide Seiten müssen etwas geben.";
    for (const r of RES) if ((g[r] || 0) > G.players[G.cur].res[r]) return "Nicht genug Karten für dieses Angebot.";
    G.offer = { from: G.cur, to, give: { ...zero(), ...g }, get: { ...zero(), ...get } };
    G.offersMade++;
    G.offerKeys.push(offerKey(G.offer));
    G.phase = "offer";
    fx(G, { k: "offer", from: G.cur, to });
  },
  respond(G, { accept }) {
    if (G.phase !== "offer" || !G.offer) return "Es liegt kein Angebot vor.";
    const o = G.offer;
    G.offer = null; G.phase = "main";
    if (!accept) {
      // Absagen unter Bots nicht protokollieren – das wären sonst sehr viele Zeilen
      if (!G.players[o.to].bot || !G.players[o.from].bot) log(G, o.to, G.players[o.to].name + (o.counter ? " lehnt den Gegenvorschlag von " : " lehnt das Angebot von ") + G.players[o.from].name + " ab.");
      return;
    }
    // Gegenvorschlag: der Spieler am Zug (o.to) gibt, was der andere möchte
    const err = o.counter ? doTrade(G, o.from, o.get, o.give) : doTrade(G, o.to, o.give, o.get);
    if (err) log(G, o.to, "Tausch nicht möglich: " + err);
  },
  /** Gegenvorschlag des Gefragten (einmal je Angebot): der Spieler am Zug entscheidet dann neu */
  counter(G, { give: g, get }) {
    if (G.phase !== "offer" || !G.offer) return "Es liegt kein Angebot vor.";
    const o = G.offer;
    if (o.counter) return "Auf einen Gegenvorschlag gibt es keinen weiteren.";
    if (!total(g) || !total(get)) return "Beide Seiten müssen etwas geben.";
    for (const r of RES) if ((g[r] || 0) > G.players[o.to].res[r]) return "Dafür fehlen dir Karten.";
    G.offer = { from: o.to, to: o.from, give: { ...zero(), ...g }, get: { ...zero(), ...get }, counter: true };
    log(G, o.to, G.players[o.to].name + " macht " + G.players[o.from].name + " einen Gegenvorschlag.");
    fx(G, { k: "offer", from: o.to, to: o.from, counter: true });
  },
  end(G) {
    if (G.phase !== "main") return "Du kannst deinen Zug jetzt nicht beenden.";
    if (specialActive(G) && G.players.length > 1) {
      G.sbQueue = [];
      for (let k = 2; k < G.players.length; k++) G.sbQueue.push((G.cur + k) % G.players.length);
      G.sb = (G.cur + 1) % G.players.length;
      G.phase = "special";
      fx(G, { k: "turn", p: G.sb, special: true });
      return;
    }
    nextTurn(G);
  },
  sbDone(G) {
    if (G.phase !== "special") return "Keine Sonder-Bauphase.";
    if (G.sbQueue.length) { G.sb = G.sbQueue.shift(); fx(G, { k: "turn", p: G.sb, special: true }); }
    else nextTurn(G);
  },
  capture(G, { e }) {
    const N = rulesFor(G, G.cur).roadCapture;
    if (!captureSpots(G, G.cur).includes(e)) return "Diese Straße kannst du nicht kapern.";
    const p = G.players[G.cur], from = G.roads[e];
    for (let k = 0; k < N; k++) p.dev.splice(p.dev.findIndex(d => d.t === "knight" && (rulesFor(G, G.cur).devSameTurn || d.turn < G.turn)), 1);
    p.knights += N;
    G.devPlayed++;
    G.roads[e] = G.cur;
    fx(G, { k: "capture", p: G.cur, from, e });
    log(G, G.cur, p.name + " kapert mit " + N + " Rittern eine Straße von " + G.players[from].name + "!");
    updateArmy(G, G.cur);
    updateLongest(G);
  },
  /** Nach dem Sieg einfach weiterspielen (ohne neuen Sieger) */
  continue(G) {
    if (G.phase !== "over") return "Das Spiel läuft noch.";
    G.endless = true;
    G.phase = G.overFrom || "main";
    log(G, null, "Es wird weitergespielt.");
  }
};
const offerKey = o => [o.to, RES.map(r => o.give[r] || 0).join(""), RES.map(r => o.get[r] || 0).join("")].join(":");

function doTrade(G, o, g, get) {
  if (!G.rules.playerTrade) return "Handel mit Mitspielern ist ausgeschaltet.";
  if (o === G.cur || !G.players[o]) return "Ungültiger Partner.";
  if (!total(g) || !total(get)) return "Beide Seiten müssen etwas geben.";
  const p = G.players[G.cur], q = G.players[o];
  for (const r of RES) if ((g[r] || 0) > p.res[r] || (get[r] || 0) > q.res[r]) return "Nicht genug Karten für diesen Tausch.";
  for (const r of RES) { p.res[r] += (get[r] || 0) - (g[r] || 0); q.res[r] += (g[r] || 0) - (get[r] || 0); }
  fx(G, { k: "trade", a: G.cur, b: o, give: { ...g }, get: { ...get } });
  log(G, G.cur, p.name + " tauscht mit " + q.name + ": " + fmtRes(g) + " gegen " + fmtRes(get) + ".");
  G.lastTrade = { from: G.cur, to: o, n: G.log.length };
  return null;
}

function freeBuilt(G) {
  G.freeRoads--;
  if (G.freeRoads <= 0 || (!roadSpots(G, G.cur).length && !shipSpots(G, G.cur).length)) { G.phase = G.resume || "main"; G.resume = null; G.freeRoads = 0; }
}

/** Kein Platz mehr für eine Startsiedlung (sehr kleine Insel)? Dann wird diese Gründung übersprungen. */
function skipStuckSetup(G) {
  while (G.phase === "setup" && !settlementSpots(G, G.cur, true).length) {
    log(G, G.cur, G.players[G.cur].name + " findet keinen Platz mehr für eine Startsiedlung.");
    G.setup.step++;
    if (G.setup.step >= G.setup.order.length) { endSetup(G); return; }
    G.cur = G.setup.order[G.setup.step];
  }
}

/** Wer muss gerade handeln? (Liste von Spielern – bei Abgeben/Goldfluss evtl. mehrere) */
export function actors(G) {
  if (G.phase === "over") return [];
  if (G.phase === "discard" || G.phase === "gold") return Object.keys(G.pending).map(Number);
  if (G.phase === "offer") return G.offer ? [G.offer.to] : [];
  if (G.phase === "special") return [G.sb];
  return [G.cur];
}

// =====================================================================
// Bots
// =====================================================================
const BASE_W = { wood: 1.1, brick: 1.1, sheep: 0.9, wheat: 1.05, ore: 0.95 };

function noise(p) { return p.level === "easy" ? 0.55 + Math.random() * 0.9 : 1; }

function vertexScore(G, pi, v) {
  const b = board(G), p = G.players[pi], prod = production(G, pi);
  let s = 0; const kinds = new Set();
  for (const h of b.verts[v].hexes) {
    const hex = b.hexes[h], res = TERRAIN[hex.t].res;
    if (!res) continue;
    let pp = pips(hex.n);
    if (h === G.robber) pp *= 0.4;
    if (res === "any") { s += pp * 1.25; continue; }
    const lack = prod[res] === 0 ? 0.45 : prod[res] < 4 ? 0.15 : 0;
    s += pp * (BASE_W[res] + lack);
    if (!prod[res]) kinds.add(res);
  }
  s += kinds.size * 0.8;
  const port = b.verts[v].port;
  if (port === "any") s += 1.2;
  else if (port && prod[port] >= 4) s += 2.2;
  else if (port) s += 0.4;
  const ib = rulesFor(G, pi).islandBonus;
  if (ib && b.verts[v].island >= 0 && G.phase !== "setup") {
    const isl = b.verts[v].island;
    if (!(G.home[pi] || []).includes(isl) && !(G.islandsDone[pi] || []).includes(isl)) s += 3 * ib;
  }
  return s * noise(p);
}

function goalOrder(G, pi) {
  const R = G.rules, p = G.players[pi], out = [];
  const cs = citySpots(G, pi), ss = settlementSpots(G, pi, false);
  if (cs.length) out.push("city");
  if (ss.length) out.push("settlement");
  if (!ss.length && piecesLeft(G, pi).settlement > 0) { const t = routeTarget(G, pi); if (t) out.push(t.kind); }
  if (R.devCards && G.deck.length) out.push("dev");
  // Mit Städten zuerst, wenn Getreide/Erz-lastig
  const prod = production(G, pi);
  if (out[0] === "city" && out.includes("settlement") && prod.wood + prod.brick > prod.ore + prod.wheat + 2) {
    out.splice(out.indexOf("settlement"), 1); out.unshift("settlement");
  }
  if (p.level === "easy" && out.length > 1 && Math.random() < 0.3) out.push(out.shift());
  return out;
}

/**
 * Zielecke für neue Straßen oder Schiffe: beste noch freie Ecke in ≤ 3 Schritten vom eigenen Netz.
 * Straßen- und Schiffswege werden getrennt verfolgt (Wechsel nur an eigenen Gebäuden).
 * → { v, e (erste Kante), kind: "road" | "ship", d } oder null
 */
function routeTarget(G, pi, only) {
  const b = board(G), R = G.rules, left = piecesLeft(G, pi);
  const canRoad = left.road > 0 && only !== "ship", canShip = R.ships && left.ship > 0 && only !== "road";
  if (!canRoad && !canShip) return null;
  const pe = pirateEdges(G);
  const seen = new Map(), q = [];
  const push = (v, m, d, first) => { const k = v + "|" + m; if (seen.has(k)) return; seen.set(k, { v, m, d, first }); q.push(k); };
  const ownB = v => { const bd = G.buildings[v]; return bd && bd.p === pi; };
  const blocked = v => { const bd = G.buildings[v]; return bd && bd.p !== pi; };
  for (const [v, bd] of Object.entries(G.buildings)) if (bd.p === pi) { if (canRoad) push(+v, "road", 0, null); if (canShip) push(+v, "ship", 0, null); }
  for (const [e, o] of Object.entries(G.roads)) if (o === pi && canRoad) for (const v of [b.edges[e].a, b.edges[e].b]) if (!blocked(v)) push(v, "road", 0, null);
  for (const [e, o] of Object.entries(G.ships)) if (o === pi && canShip) for (const v of [b.edges[e].a, b.edges[e].b]) if (!blocked(v)) push(v, "ship", 0, null);
  while (q.length) {
    const st = seen.get(q.shift());
    if (st.d >= (st.m === "ship" ? 6 : 3)) continue;
    if (st.d > 0 && blocked(st.v)) continue;
    for (const e of b.verts[st.v].edges) {
      if (occupied(G, e)) continue;
      const E = b.edges[e];
      if (st.m === "road" && !E.hexes.length) continue;
      if (st.m === "ship" && (!E.seas.length || pe.includes(e))) continue;
      const w = E.a === st.v ? E.b : E.a;
      push(w, st.m, st.d + 1, st.first || { e, kind: st.m });
    }
  }
  let best = null, bs = 0;
  for (const st of seen.values()) {
    if (st.d === 0 || !st.first || !spacingOk(G, b, st.v) || ownB(st.v)) continue;
    const s = vertexScore(G, pi, st.v) / (1 + (st.m === "ship" ? 0.35 : 0.6) * (st.d - 1));
    if (s > bs) { bs = s; best = { v: st.v, e: st.first.e, kind: st.first.kind, d: st.d }; }
  }
  return best;
}

function needFor(G, pi, goal) {
  const p = G.players[pi], cost = rulesFor(G, pi).costs[goal], miss = {};
  for (const r of RES) { const m = (cost[r] || 0) - p.res[r]; if (m > 0) miss[r] = m; }
  return miss;
}

/** Bank-Tausch, der das Ziel komplett möglich macht (oder null) */
function tradePlan(G, pi, goal) {
  const p = G.players[pi], cost = rulesFor(G, pi).costs[goal];
  const miss = needFor(G, pi, goal);
  if (!total(miss)) return null;
  const have = { ...p.res };
  const trades = [];
  for (const r of RES) {
    for (let k = 0; k < (miss[r] || 0); k++) {
      let src = null, bestSpare = -1;
      for (const g of RES) {
        if (g === r) continue;
        const k2 = rate(G, pi, g), spare = have[g] - (cost[g] || 0);
        if (spare >= k2 && spare > bestSpare) { src = g; bestSpare = spare; }
      }
      if (!src || !bankHas(G, r)) return null;
      have[src] -= rate(G, pi, src); have[r]++;
      trades.push({ give: src, get: r });
    }
  }
  return trades;
}

function valueWeights(G, pi) {
  const goals = goalOrder(G, pi), w = {};
  for (const r of RES) w[r] = 1;
  const main = goals[0];
  if (main) {
    const miss = needFor(G, pi, main), cost = rulesFor(G, pi).costs[main];
    for (const r of RES) { if (miss[r]) w[r] = 2.2; else if ((G.players[pi].res[r] || 0) > (cost[r] || 0) + 1) w[r] = 0.55; }
  }
  return w;
}

/** Bot bewertet ein Handelsangebot des Spielers am Zug. true = nimmt an. */
export function botAccepts(G, bi, offer) {
  // offer: { give (vom Anbieter an den Bot), get (vom Bot an den Anbieter) }
  const bot = G.players[bi];
  for (const r of RES) if ((offer.get[r] || 0) > bot.res[r]) return false;
  const partner = offer.from != null ? offer.from : G.cur;   // nicht mit jemandem handeln, der kurz vor dem Sieg steht
  if (vp(G, partner, false) >= rulesFor(G, partner).vpToWin - 2 && bot.level !== "easy") return false;
  const w = valueWeights(G, bi);
  let gain = 0, loss = 0;
  for (const r of RES) { gain += (offer.give[r] || 0) * w[r]; loss += (offer.get[r] || 0) * w[r]; }
  const margin = bot.level === "easy" ? -0.2 : 0.15;
  return gain > loss + margin;
}

/** Tauschangebot eines Bots an einen Mitspieler (oder null) */
function makeOffer(G, pi) {
  const R = rulesFor(G, pi), p = G.players[pi];
  if (!R.playerTrade || G.offersMade >= 3) return null;
  const goals = goalOrder(G, pi);
  for (const g of goals.slice(0, 2)) {
    const miss = needFor(G, pi, g), cost = R.costs[g];
    const nMiss = total(miss);
    if (!nMiss || nMiss > 2) continue;
    const want = RES.find(r => miss[r]);
    // Überschuss, den der Bot für dieses Ziel nicht braucht
    const spare = RES.filter(r => r !== want && !miss[r] && p.res[r] - (cost[r] || 0) >= 1)
      .sort((a, c) => (p.res[c] - (cost[c] || 0)) - (p.res[a] - (cost[a] || 0)));
    if (!spare.length) continue;
    const partners = G.players.map((o, i) => i).filter(i => i !== pi && G.players[i].res[want] > 0
      && (R.botOffers || G.players[i].bot) && vp(G, i, false) < rulesFor(G, i).vpToWin - 2);
    shuffle(partners);
    for (const to of partners) {
      if (G.offerKeys.some(k => k.split(":")[0] === String(to))) continue;   // jeden Mitspieler höchstens einmal pro Zug fragen
      const s = spare[0], amt = p.res[s] - (cost[s] || 0) >= 3 ? 2 : 1;
      const give = zero(), get = zero();
      give[s] = amt; get[want] = 1;
      return { type: "propose", to, give, get };
    }
  }
  return null;
}

function chooseDiscard(G, pi, n) {
  const p = G.players[pi], have = { ...p.res }, out = zero();
  const goals = goalOrder(G, pi), keep = {};
  for (const g of goals.slice(0, 2)) { const c = rulesFor(G, pi).costs[g]; for (const r of RES) keep[r] = Math.max(keep[r] || 0, c[r] || 0); }
  for (let i = 0; i < n; i++) {
    let best = null, bv = -Infinity;
    for (const r of RES) if (have[r] > 0) { const v = have[r] - (keep[r] || 0) + Math.random() * 0.1; if (v > bv) { bv = v; best = r; } }
    have[best]--; out[best]++;
  }
  return out;
}

function chooseRobber(G, pi) {
  const b = board(G), leaderVp = Math.max(...G.players.map((_, i) => i === pi ? 0 : vp(G, i, false)));
  const weight = o => 1 + vp(G, o, false) / rulesFor(G, o).vpToWin + (vp(G, o, false) === leaderVp ? 0.5 : 0);
  let best = null, bv = -Infinity;
  if (G.rules.robber) for (const h of robberSpots(G)) {
    const hex = b.hexes[h];
    let v = 0;
    for (const vi of hex.verts) {
      const bd = G.buildings[vi];
      if (!bd) continue;
      if (bd.p === pi) { v -= 50; continue; }
      v += pips(hex.n) * (bd.city ? 2 : 1) * weight(bd.p);
      if (handSize(G.players[bd.p]) > 0) v += 0.8;
    }
    v *= noise(G.players[pi]);
    if (v > bv) { bv = v; best = { type: "robber", hex: h }; }
  }
  for (const s of pirateSpots(G)) {
    let v = 0;
    for (const e of b.sea[s].edges) { const o = G.ships[e]; if (o == null) continue; v += o === pi ? -6 : 1.5 * weight(o); }
    if (pirateTargets(G, s).length) v += 1;
    if (v > bv) { bv = v; best = { type: "robber", pirate: s }; }
  }
  return best;
}

function bestRoadFrom(G, pi, v) {
  const b = board(G);
  let best = null, bv = -Infinity;
  for (const e of roadSpots(G, pi)) {
    const E = b.edges[e], o = E.a === v ? E.b : E.a;
    let s = 0;
    for (const w of b.verts[o].adj) if (w !== v && spacingOk(G, b, w)) s = Math.max(s, vertexScore(G, pi, w));
    s += Math.random() * 0.2;
    if (s > bv) { bv = s; best = e; }
  }
  return best;
}

/** Nächste Aktion eines Bots (oder null). `pi` = welcher Bot (bei Abgeben/Goldfluss/Angebot/Sonder-Bauphase nicht unbedingt G.cur). */
export function botAction(G, pi) {
  const p = G.players[pi], b = board(G);
  switch (G.phase) {
    case "setup": {
      if (G.setup.need === "settlement") {
        let best = null, bv = -Infinity;
        for (const v of settlementSpots(G, pi, true)) { const s = vertexScore(G, pi, v); if (s > bv) { bv = s; best = v; } }
        return { type: "setupSettlement", v: best };
      }
      return { type: "setupRoad", e: bestRoadFrom(G, pi, G.setup.last) ?? roadSpots(G, pi)[0] };
    }
    case "discard": return { type: "discard", p: pi, res: chooseDiscard(G, pi, G.pending[pi]) };
    case "gold": {
      const res = zero(), goals = goalOrder(G, pi);
      for (let i = 0; i < G.pending[pi]; i++) {
        const miss = goals.length ? needFor(G, pi, goals[0]) : {};
        let r = RES.find(x => (miss[x] || 0) > res[x] && bankHas(G, x, res[x] + 1));
        if (!r) r = RES.filter(x => bankHas(G, x, res[x] + 1)).sort((a, c) => (p.res[a] + res[a]) - (p.res[c] + res[c]))[0];
        if (!r) break;
        res[r]++;
      }
      return { type: "gold", p: pi, res };
    }
    case "offer": return { type: "respond", accept: botAccepts(G, pi, { give: G.offer.give, get: G.offer.get, from: G.offer.from }) };
    case "robber": return chooseRobber(G, pi);
    case "steal": {
      const t = currentStealTargets(G).sort((a, c) => vp(G, c, false) - vp(G, a, false) || handSize(G.players[c]) - handSize(G.players[a]));
      return { type: "steal", target: t[0] };
    }
    case "roadBuilding": {
      const t = routeTarget(G, pi);
      if (t) return { type: t.kind, e: t.e };
      const any = roadSpots(G, pi);
      if (any.length && p.level !== "easy") {
        // Für die Längste Straße: Straße, die am meisten Länge bringt
        let best = null, bl = -1;
        for (const e of any.slice(0, 40)) { G.roads[e] = pi; const l = roadLength(G, pi); delete G.roads[e]; if (l > bl) { bl = l; best = e; } }
        return { type: "road", e: best };
      }
      return { type: "endRoads" };
    }
    case "roll": {
      const dev = playableDev(G, pi);
      if (dev.includes("knight")) {
        const hurt = G.robber >= 0 && b.hexes[G.robber].verts.some(v => G.buildings[v] && G.buildings[v].p === pi);
        const armyClose = (!G.army || G.army.p !== pi) && p.knights + 1 >= G.rules.largestArmyMin && (!G.army || p.knights + 1 > G.army.size);
        if (hurt || armyClose) return { type: "playDev", card: "knight" };
      }
      return { type: "roll" };
    }
    case "special": return botSpecial(G, pi);
    case "main": return botMain(G, pi);
  }
  return null;
}

/** Sonder-Bauphase: nur bauen oder Karten kaufen, kein Handel */
function botSpecial(G, pi) {
  const p = G.players[pi], R = rulesFor(G, pi);
  for (const g of goalOrder(G, pi)) {
    if (!canAfford(p, R.costs[g])) continue;
    if (g === "city") return { type: "city", v: citySpots(G, pi).map(v => [v, vertexScore(G, pi, v)]).sort((a, c) => c[1] - a[1])[0][0] };
    if (g === "settlement") return { type: "settlement", v: settlementSpots(G, pi, false).map(v => [v, vertexScore(G, pi, v)]).sort((a, c) => c[1] - a[1])[0][0] };
    if (g === "road" || g === "ship") { const t = routeTarget(G, pi, g); if (t) return { type: g, e: t.e }; }
    if (g === "dev" && handSize(p) > R.discardLimit) return { type: "buyDev" };
  }
  return { type: "sbDone" };
}

function botMain(G, pi) {
  const p = G.players[pi], R = rulesFor(G, pi);
  const dev = playableDev(G, pi);
  // Entwicklungskarten
  if (dev.includes("monopoly")) {
    let best = null, bn = 0;
    const w = valueWeights(G, pi);
    for (const r of RES) { const n = G.players.reduce((s, o, i) => s + (i === pi ? 0 : o.res[r]), 0); if (n * w[r] > bn) { bn = n * w[r]; best = r; } }
    if (bn >= 3.5) return { type: "playDev", card: "monopoly", res: best };
  }
  if (dev.includes("knight")) {
    const b = board(G);
    const hurt = G.robber >= 0 && b.hexes[G.robber].verts.some(v => G.buildings[v] && G.buildings[v].p === pi);
    const armyGain = (!G.army || G.army.p !== pi) && p.knights + 1 >= R.largestArmyMin && (!G.army || p.knights + 1 > G.army.size);
    if (hurt || armyGain) return { type: "playDev", card: "knight" };
  }
  const cap = captureSpots(G, pi);
  if (cap.length && p.level !== "easy") {
    // Kapern, wenn es die Längste Handelsstraße bringt
    for (const e of cap) {
      const o = G.roads[e];
      G.roads[e] = pi;
      const mine = roadLength(G, pi), theirs = Math.max(...G.players.map((_, i) => i === pi ? 0 : roadLength(G, i)));
      G.roads[e] = o;
      if (mine >= R.longestRoadMin && mine > theirs && (!G.longest || G.longest.p !== pi)) return { type: "capture", e };
    }
  }
  const goals = goalOrder(G, pi);
  if (dev.includes("road") && routeTarget(G, pi) && !settlementSpots(G, pi, false).length) return { type: "playDev", card: "road" };
  if (dev.includes("plenty")) {
    for (const g of goals) {
      const miss = needFor(G, pi, g);
      if (total(miss) > 0 && total(miss) <= 2) {
        const res = [];
        for (const r of RES) for (let i = 0; i < (miss[r] || 0); i++) res.push(r);
        while (res.length < 2) res.push(RES.slice().sort((a, c) => p.res[a] - p.res[c])[0]);
        const need = {}; for (const r of res) need[r] = (need[r] || 0) + 1;
        if (Object.keys(need).every(r => bankHas(G, r, need[r]))) return { type: "playDev", card: "plenty", res };
      }
    }
  }
  // Bauen
  for (const g of goals) {
    if (canAfford(p, R.costs[g])) {
      if (g === "city") {
        const best = citySpots(G, pi).map(v => [v, vertexScore(G, pi, v)]).sort((a, c) => c[1] - a[1])[0];
        return { type: "city", v: best[0] };
      }
      if (g === "settlement") {
        const best = settlementSpots(G, pi, false).map(v => [v, vertexScore(G, pi, v)]).sort((a, c) => c[1] - a[1])[0];
        return { type: "settlement", v: best[0] };
      }
      if (g === "road" || g === "ship") { const t = routeTarget(G, pi, g); if (t) return { type: g, e: t.e }; }
      if (g === "dev") return { type: "buyDev" };
    }
  }
  // Tauschangebot an Mitspieler (besser als die Bank)
  const offer = makeOffer(G, pi);
  if (offer) return offer;
  // Bank-Tausch, wenn ein Ziel damit komplett wird (nur die ersten zwei Ziele)
  for (const g of goals.slice(0, 2)) {
    const plan = tradePlan(G, pi, g);
    if (plan && plan.length && plan.length <= 2) return { type: "bank", give: plan[0].give, get: plan[0].get };
  }
  // Zu viele Karten? Abbauen, bevor die 7 kommt
  if (handSize(p) > R.discardLimit) {
    const t = routeTarget(G, pi);
    if (t && canAfford(p, R.costs[t.kind])) return { type: t.kind, e: t.e };
    if (R.devCards && G.deck.length && canAfford(p, R.costs.dev)) return { type: "buyDev" };
    for (const g of goals) { const plan = tradePlan(G, pi, g); if (plan && plan.length) return { type: "bank", give: plan[0].give, get: plan[0].get }; }
  }
  return { type: "end" };
}
