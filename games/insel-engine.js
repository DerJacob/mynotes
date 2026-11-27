// =====================================================================
// Inselsiedler – Regeln, Spielbrett und Bots (ohne Oberfläche).
// Angelehnt an das Basisspiel „Die Siedler von Catan“ (Klaus Teuber) – alle Regeln lassen sich anpassen.
//
// Spielbrett: spitze Sechsecke in axialen Koordinaten (q, r). Ecken und Kanten werden aus den Landfeldern
// berechnet – darum funktioniert jede Kartenform aus dem Editor. Meer = alles, was kein Landfeld ist.
// Der Spielstand `G` ist reines JSON (wird verschlüsselt im Drive gespeichert); das abgeleitete Brett hängt
// nicht-aufzählbar an G._b und wird bei Bedarf neu gebaut.
// =====================================================================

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
  random:    { res: null,    name: "Zufall" }       // nur im Editor – wird beim Spielstart ausgelost
};
export const RES_TERRAIN = { wood: "forest", brick: "hills", sheep: "pasture", wheat: "fields", ore: "mountains" };
export const DEV = ["knight", "road", "plenty", "monopoly", "vp"];
export const DEV_NAME = { knight: "Ritter", road: "Straßenbau", plenty: "Erfindung", monopoly: "Monopol", vp: "Siegpunkt" };
export const DEV_TEXT = {
  knight: "Versetze den Räuber und ziehe eine Karte. Zählt für die Größte Rittermacht.",
  road: "Baue 2 Straßen kostenlos.",
  plenty: "Nimm 2 beliebige Rohstoffe aus der Bank.",
  monopoly: "Nenne einen Rohstoff – alle Mitspieler geben dir ihre Karten davon.",
  vp: "1 Siegpunkt. Bleibt verdeckt, bis du gewinnst."
};
export const COLORS = [
  { name: "Rot", c: "#e53935" }, { name: "Blau", c: "#1e88e5" }, { name: "Orange", c: "#fb8c00" },
  { name: "Weiß", c: "#f2f2f2" }, { name: "Grün", c: "#43a047" }, { name: "Lila", c: "#8e24aa" }
];
export const BUILD_NAME = { road: "Straße", settlement: "Siedlung", city: "Stadt", dev: "Entwicklungskarte" };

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
  bankSize: 19,               // 0 = unbegrenzt
  setupResources: "second",   // second | both | none
  startBonus: 0,              // zusätzlich je Rohstoff zum Start
  devCards: true,
  deck: { knight: 14, road: 2, plenty: 2, monopoly: 2, vp: 5 },
  devSameTurn: false,         // gekaufte Karten sofort spielbar
  devPerTurn: 1,
  costs: {
    road:       { wood: 1, brick: 1 },
    settlement: { wood: 1, brick: 1, sheep: 1, wheat: 1 },
    city:       { wheat: 2, ore: 3 },
    dev:        { sheep: 1, wheat: 1, ore: 1 }
  },
  pieces: { road: 15, settlement: 5, city: 4 },
  cityYield: 2
};

export const RULE_PRESETS = [
  { id: "original", name: "Original", desc: "Die Regeln des Basisspiels.", rules: {} },
  { id: "schnell", name: "Schnell", desc: "8 Punkte zum Sieg, 1 Extra-Rohstoff je Sorte, beide Startsiedlungen bringen Ertrag.",
    rules: { vpToWin: 8, startBonus: 1, setupResources: "both" } },
  { id: "gemuetlich", name: "Gemütlich", desc: "Keine 7 in den ersten 2 Runden, freundlicher Räuber, fairer Würfelstapel.",
    rules: { noSevenRounds: 2, friendlyRobber: true, dice: "deck" } },
  { id: "handel", name: "Handelsinsel", desc: "Bank 3:1, Häfen 2:1 bzw. 1:1 – viel Tauschen, 12 Punkte zum Sieg.",
    rules: { bankRate: 3, portGeneric: 2, portSpecial: 1, vpToWin: 12, pieces: { road: 20, settlement: 6, city: 5 } } }
];

const clampInt = (v, lo, hi, d) => { v = Math.round(Number(v)); return Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d; };
/** Regeln mit Standardwerten auffüllen und Grenzen prüfen */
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
  out.bankSize = clampInt(out.bankSize, 0, 99, d.bankSize);
  out.setupResources = ["second", "both", "none"].includes(out.setupResources) ? out.setupResources : "second";
  out.startBonus = clampInt(out.startBonus, 0, 5, 0);
  out.devCards = out.devCards !== false;
  out.deck = { ...d.deck, ...(r.deck || {}) };
  for (const k of DEV) out.deck[k] = clampInt(out.deck[k], 0, 40, d.deck[k]);
  out.devSameTurn = !!out.devSameTurn;
  out.devPerTurn = clampInt(out.devPerTurn, 1, 5, 1);
  out.costs = {};
  for (const k of Object.keys(d.costs)) {
    const src = (r.costs && r.costs[k]) || d.costs[k];
    out.costs[k] = {};
    for (const x of RES) { const n = clampInt(src[x] || 0, 0, 9, 0); if (n) out.costs[k][x] = n; }
    if (!Object.keys(out.costs[k]).length) out.costs[k] = { ...d.costs[k] };   // nichts kostenlos
  }
  out.pieces = { ...d.pieces, ...(r.pieces || {}) };
  out.pieces.road = clampInt(out.pieces.road, 2, 60, 15);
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

/** Abgeleitetes Brett aus einer Karte { tiles:[{q,r,t,n}], ports:[{a:"X,Y", b:"X,Y", type}] } */
export function buildBoard(map) {
  const hexes = map.tiles.map((t, i) => ({ i, q: t.q, r: t.r, t: t.t, n: t.n == null ? null : t.n, verts: [] }));
  const hexAt = new Map(hexes.map(h => [key(h.q, h.r), h]));
  const verts = [], vAt = new Map(), edges = [], eAt = new Map();
  const vid = (X, Y) => {
    const k = X + "," + Y;
    if (!vAt.has(k)) { vAt.set(k, verts.length); verts.push({ i: verts.length, X, Y, k, hexes: [], edges: [], adj: [], port: null }); }
    return vAt.get(k);
  };
  for (const h of hexes) {
    const X0 = 2 * h.q + h.r, Y0 = 3 * h.r;
    for (const c of CORNER) { const v = vid(X0 + c[0], Y0 + c[1]); h.verts.push(v); verts[v].hexes.push(h.i); }
  }
  for (const h of hexes) for (let k = 0; k < 6; k++) {
    const a = h.verts[k], b = h.verts[(k + 1) % 6];
    const ek = Math.min(a, b) + "-" + Math.max(a, b);
    let e = eAt.get(ek);
    if (e == null) {
      e = edges.length; eAt.set(ek, e);
      edges.push({ i: e, a, b, hexes: [] });
      verts[a].edges.push(e); verts[b].edges.push(e); verts[a].adj.push(b); verts[b].adj.push(a);
    }
    edges[e].hexes.push(h.i);
  }
  const sea = [], seen = new Set();
  for (const h of hexes) for (const [dq, dr] of NB) {
    const k = key(h.q + dq, h.r + dr);
    if (!hexAt.has(k) && !seen.has(k)) { seen.add(k); sea.push({ q: h.q + dq, r: h.r + dr }); }
  }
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
  return { hexes, hexAt, verts, vAt, edges, eAt, sea, ports };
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

/** Standard-Verteilung der Landschaften für n Felder (wie 4:3:4:4:3 mit 1 Wüste je 19 Felder) */
export function defaultTerrain(n, deserts) {
  if (deserts == null) deserts = n >= 10 ? Math.max(1, Math.round(n / 19)) : 0;
  deserts = Math.min(deserts, n);
  const rest = n - deserts, w = { forest: 4, pasture: 4, fields: 4, hills: 3, mountains: 3 };
  const out = { forest: 0, hills: 0, pasture: 0, fields: 0, mountains: 0, desert: deserts, gold: 0 };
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
  const at = new Map(tiles.map(t => [key(t.q, t.r), t]));
  const nbrs = t => NB.map(([a, b]) => at.get(key(t.q + a, t.r + b))).filter(Boolean);
  const open = tiles.filter(t => t.n == null && t.t !== "desert" && t.t !== "random_desert");
  const nums = opts.numbers || numbersFor(open.length);
  const bad = () => {
    let v = 0;
    for (const t of tiles) if (t.n) for (const o of nbrs(t)) if (o.n) {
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
      // nicht an einer Ecke, die nur zu einem Feld gehört und zwei Küstenkanten hat? passt trotzdem – nur Doppelbelegung vermeiden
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

/** Fertige Zufallskarte. opts: { shape, tiles (Positionen), counts, size, numbers… } */
export function generateMap(opts = {}) {
  const r = opts.seed != null ? rng(opts.seed) : rnd;
  const shape = opts.shape || "classic";
  let pos = opts.positions;
  if (!pos) pos = shape === "random" ? randomShape(opts.size || 19, r) : shapeFromRows((SHAPES[shape] || SHAPES.classic).rows);
  const tiles = pos.map(p => ({ q: p.q, r: p.r, t: null, n: null }));
  assignTerrain(tiles, opts.counts || defaultTerrain(tiles.length), r);
  assignNumbers(tiles, opts, r);
  const ports = opts.ports === false ? [] : autoPorts(tiles, r);
  return { name: opts.name || (SHAPES[shape] || SHAPES.classic).name, tiles, ports };
}

/** Karte für den Spielstart fertig machen: Zufallsfelder auslosen, fehlende Zahlen verteilen */
export function resolveMap(map, opts = {}) {
  const tiles = map.tiles.map(t => ({ q: t.q, r: t.r, t: t.t, n: t.t === "desert" ? null : (t.n || null) }));
  const rand = tiles.filter(t => t.t === "random");
  if (rand.length) {
    const c = defaultTerrain(rand.length, Math.round(rand.length / 19));
    assignTerrain(rand, c);
  }
  for (const t of tiles) if (t.t === "desert") t.n = null;
  assignNumbers(tiles, opts);
  return { name: map.name, tiles, ports: (map.ports || []).map(p => ({ ...p })) };
}

// ---------------------------------------------------------------------
// Neues Spiel
// ---------------------------------------------------------------------
export function newGame({ map, rules, players }) {
  rules = normalizeRules(rules);
  const n = players.length;
  const G = {
    v: 1, rules, map,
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
  const b = board(G);
  const desert = b.hexes.find(h => h.t === "desert");
  G.robber = rules.robber && desert ? desert.i : -1;
  if (rules.bankSize) { G.bank = {}; for (const r of RES) G.bank[r] = rules.bankSize; }
  if (rules.devCards) {
    for (const k of DEV) for (let i = 0; i < rules.deck[k]; i++) G.deck.push(k);
    shuffle(G.deck);
  }
  const start = Math.floor(rnd() * n);
  const order = [];
  for (let i = 0; i < n; i++) order.push((start + i) % n);
  for (let i = n - 1; i >= 0; i--) order.push((start + i) % n);
  G.setup = { order, step: 0, need: "settlement", last: null, start };
  G.cur = order[0];
  if (rules.startBonus) for (const p of G.players) for (const r of RES) give(G, p, r, rules.startBonus);
  log(G, null, "Neues Spiel auf „" + (map.name || "Insel") + "“. " + G.players[G.cur].name + " beginnt.");
  return G;
}
export function revive(G) { board(G); return G; }

// ---------------------------------------------------------------------
// Hilfen
// ---------------------------------------------------------------------
function log(G, p, text) { G.log.push({ p, text, t: G.turn }); if (G.log.length > 250) G.log.splice(0, G.log.length - 250); }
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

export function counts(G, pi) {
  let s = 0, c = 0, r = 0;
  for (const b of Object.values(G.buildings)) if (b.p === pi) b.city ? c++ : s++;
  for (const o of Object.values(G.roads)) if (o === pi) r++;
  return { settlements: s, cities: c, roads: r };
}
export function piecesLeft(G, pi) {
  const c = counts(G, pi), P = G.rules.pieces;
  return { road: P.road - c.roads, settlement: P.settlement - c.settlements, city: P.city - c.cities };
}
export function vp(G, pi, hidden = true) {
  const c = counts(G, pi), p = G.players[pi], R = G.rules;
  let v = c.settlements + 2 * c.cities;
  if (G.longest && G.longest.p === pi) v += R.bonusVP;
  if (G.army && G.army.p === pi) v += R.bonusVP;
  if (hidden) v += p.dev.filter(d => d.t === "vp").length;
  return v;
}
export function rate(G, pi, r) {
  const b = board(G), R = G.rules;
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
      out[res] += pips(hex.n) * (bd.city ? G.rules.cityYield : 1);
    }
  }
  return out;
}

// ---------------------------------------------------------------------
// Erlaubte Orte
// ---------------------------------------------------------------------
function spacingOk(G, b, v) {
  if (G.buildings[v]) return false;
  for (const w of b.verts[v].adj) if (G.buildings[w]) return false;
  return true;
}
function touchesNetwork(G, b, pi, v) {
  for (const e of b.verts[v].edges) if (G.roads[e] === pi) return true;
  return false;
}
export function settlementSpots(G, pi, setup = G.phase === "setup") {
  const b = board(G);
  if (piecesLeft(G, pi).settlement <= 0) return [];
  const out = [];
  for (const v of b.verts) if (spacingOk(G, b, v.i) && (setup || touchesNetwork(G, b, pi, v.i))) out.push(v.i);
  return out;
}
function roadOk(G, b, pi, e) {
  if (G.roads[e] != null) return false;
  const E = b.edges[e];
  for (const v of [E.a, E.b]) {
    const bd = G.buildings[v];
    if (bd && bd.p === pi) return true;
    if (bd && bd.p !== pi) continue;
    if (touchesNetwork(G, b, pi, v)) return true;
  }
  return false;
}
export function roadSpots(G, pi) {
  const b = board(G);
  if (piecesLeft(G, pi).road <= 0) return [];
  if (G.phase === "setup") {
    const v = G.setup.last;
    return v == null ? [] : b.verts[v].edges.filter(e => G.roads[e] == null);
  }
  return b.edges.filter(e => roadOk(G, b, pi, e.i)).map(e => e.i);
}
export function citySpots(G, pi) {
  if (piecesLeft(G, pi).city <= 0) return [];
  return Object.entries(G.buildings).filter(([, bd]) => bd.p === pi && !bd.city).map(([v]) => +v);
}
export function robberSpots(G) {
  const b = board(G), cur = G.cur;
  let list = b.hexes.filter(h => h.i !== G.robber).map(h => h.i);
  if (G.rules.friendlyRobber) {
    const safe = list.filter(h => b.hexes[h].verts.every(v => { const bd = G.buildings[v]; return !bd || bd.p === cur || vp(G, bd.p, false) > 2; }));
    if (safe.length) list = safe;
  }
  return list;
}
export function stealTargets(G, hex) {
  const b = board(G), out = new Set();
  for (const v of b.hexes[hex].verts) {
    const bd = G.buildings[v];
    if (bd && bd.p !== G.cur && handSize(G.players[bd.p]) > 0) {
      if (G.rules.friendlyRobber && vp(G, bd.p, false) <= 2) continue;
      out.add(bd.p);
    }
  }
  return [...out];
}
export function playableDev(G, pi) {
  const p = G.players[pi], R = G.rules;
  if (pi !== G.cur || !["roll", "main"].includes(G.phase) || G.devPlayed >= R.devPerTurn) return [];
  const out = new Set();
  for (const d of p.dev) if (d.t !== "vp" && (R.devSameTurn || d.turn < G.turn)) out.add(d.t);
  if (out.has("road") && (!roadSpots(G, pi).length)) out.delete("road");
  return [...out];
}

// ---------------------------------------------------------------------
// Längste Handelsstraße & Größte Rittermacht
// ---------------------------------------------------------------------
export function roadLength(G, pi) {
  const b = board(G);
  const mine = Object.entries(G.roads).filter(([, o]) => o === pi).map(([e]) => +e);
  if (!mine.length) return 0;
  let best = 0;
  const used = new Set();
  const blocked = v => { const bd = G.buildings[v]; return bd && bd.p !== pi; };
  const dfs = (v, len) => {
    if (len > best) best = len;
    if (len > 0 && blocked(v)) return;
    for (const e of b.verts[v].edges) {
      if (G.roads[e] !== pi || used.has(e)) continue;
      used.add(e);
      const E = b.edges[e];
      dfs(E.a === v ? E.b : E.a, len + 1);
      used.delete(e);
    }
  };
  const starts = new Set();
  for (const e of mine) { starts.add(b.edges[e].a); starts.add(b.edges[e].b); }
  for (const v of starts) dfs(v, 0);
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
    log(G, pi, G.players[pi].name + " hat jetzt die Größte Rittermacht (" + k + ").");
  } else if (G.army.p === pi) G.army.size = k;
}

// ---------------------------------------------------------------------
// Aktionen: act(G, a) → null oder Fehlertext
// ---------------------------------------------------------------------
export function act(G, a) {
  if (G.phase === "over") return "Das Spiel ist vorbei.";
  const fn = ACTIONS[a.type];
  if (!fn) return "Unbekannte Aktion";
  const err = fn(G, a);
  if (!err) checkWin(G);
  return err || null;
}

function checkWin(G) {
  if (G.phase === "setup" || G.phase === "over") return;
  if (vp(G, G.cur) >= G.rules.vpToWin) {
    G.phase = "over"; G.winner = G.cur; G.ended = Date.now();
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
  const gold = {};
  for (const hex of b.hexes) {
    if (hex.n !== sum || hex.i === G.robber) continue;
    const res = TERRAIN[hex.t] && TERRAIN[hex.t].res;
    if (!res) continue;
    for (const v of hex.verts) {
      const bd = G.buildings[v];
      if (!bd) continue;
      const amt = bd.city ? G.rules.cityYield : 1;
      if (res === "any") gold[bd.p] = (gold[bd.p] || 0) + amt;
      else demand[res].set(bd.p, (demand[res].get(bd.p) || 0) + amt);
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
  const pend = {};
  for (const [p, n] of Object.entries(gold)) pend[p] = n;
  return pend;
}

function afterRoll(G) {
  // Nach Ausschüttung: Goldfluss-Wahl, sonst weiter zum Bauen
  if (Object.keys(G.pending).length) { G.phase = "gold"; return; }
  G.phase = "main";
}

function startRobber(G, resume) {
  if (!G.rules.robber) { G.phase = resume; return; }
  G.resume = resume;
  G.phase = "robber";
}

const ACTIONS = {
  setupSettlement(G, { v }) {
    if (G.phase !== "setup" || G.setup.need !== "settlement") return "Gerade keine Siedlung dran.";
    if (!settlementSpots(G, G.cur, true).includes(v)) return "Hier darf keine Siedlung stehen.";
    const b = board(G), p = G.players[G.cur];
    G.buildings[v] = { p: G.cur, city: false };
    G.setup.last = v; G.setup.need = "road";
    const second = G.setup.step >= G.players.length;
    const R = G.rules.setupResources;
    if (R === "both" || (R === "second" && second)) {
      const got = zero();
      for (const h of b.verts[v].hexes) {
        const res = TERRAIN[b.hexes[h].t].res;
        if (res === "any") { const r = RES[Math.floor(rnd() * 5)]; got[r] += give(G, p, r, 1); }
        else if (res) got[res] += give(G, p, res, 1);
      }
      if (total(got)) log(G, G.cur, p.name + " erhält " + fmtRes(got) + ".");
    }
    log(G, G.cur, p.name + " gründet eine Siedlung.");
  },
  setupRoad(G, { e }) {
    if (G.phase !== "setup" || G.setup.need !== "road") return "Gerade keine Straße dran.";
    if (!roadSpots(G, G.cur).includes(e)) return "Die Straße muss an deiner neuen Siedlung liegen.";
    G.roads[e] = G.cur;
    G.setup.step++; G.setup.need = "settlement"; G.setup.last = null;
    if (G.setup.step >= G.setup.order.length) {
      G.phase = "roll"; G.cur = G.setup.start; G.turn = 1; G.round = 0;
      updateLongest(G);
      log(G, null, "Die Gründungsphase ist vorbei. " + G.players[G.cur].name + " würfelt als Erste/r.");
    } else {
      G.cur = G.setup.order[G.setup.step];
      skipStuckSetup(G);
    }
  },
  roll(G) {
    if (G.phase !== "roll") return "Jetzt wird nicht gewürfelt.";
    let d = rollDice(G);
    while (d[0] + d[1] === 7 && G.round < G.rules.noSevenRounds) d = rollDice(G);
    G.dice = d;
    const sum = d[0] + d[1];
    G.stats.rolls[sum]++;
    log(G, G.cur, G.players[G.cur].name + " würfelt " + sum + ".");
    if (sum === 7) {
      G.pending = {};
      G.players.forEach((p, i) => { const n = handSize(p); if (n > G.rules.discardLimit && G.rules.robber) G.pending[i] = Math.floor(n / 2); });
      if (Object.keys(G.pending).length) { G.phase = "discard"; G.resume = "main"; }
      else startRobber(G, "main");
      return;
    }
    G.pending = produce(G, sum);
    afterRoll(G);
  },
  discard(G, { p, res }) {
    if (G.phase !== "discard" || !G.pending[p]) return "Du musst nichts abgeben.";
    const pl = G.players[p];
    if (total(res) !== G.pending[p]) return "Du musst genau " + G.pending[p] + " Karten abgeben.";
    for (const r of RES) if ((res[r] || 0) > pl.res[r] || (res[r] || 0) < 0) return "So viele Karten hast du nicht.";
    payBank(G, pl, res);
    log(G, p, pl.name + " gibt " + G.pending[p] + " Karten ab.");
    delete G.pending[p];
    if (!Object.keys(G.pending).length) startRobber(G, "main");
  },
  gold(G, { p, res }) {
    if (G.phase !== "gold" || !G.pending[p]) return "Keine Goldfluss-Wahl offen.";
    if (total(res) !== G.pending[p]) return "Wähle genau " + G.pending[p] + " Rohstoffe.";
    for (const r of RES) if ((res[r] || 0) < 0 || !bankHas(G, r, res[r] || 0)) return "Die Bank hat nicht genug " + RES_NAME[r] + ".";
    for (const r of RES) if (res[r]) give(G, G.players[p], r, res[r]);
    log(G, p, G.players[p].name + " nimmt aus dem Goldfluss " + fmtRes(res) + ".");
    delete G.pending[p];
    if (!Object.keys(G.pending).length) G.phase = "main";
  },
  robber(G, { hex }) {
    if (G.phase !== "robber") return "Der Räuber wird gerade nicht versetzt.";
    if (!robberSpots(G).includes(hex)) return "Dorthin darf der Räuber nicht.";
    G.robber = hex;
    const t = stealTargets(G, hex);
    log(G, G.cur, G.players[G.cur].name + " versetzt den Räuber.");
    if (t.length === 1) return ACTIONS.steal(G, { target: t[0], auto: true });
    if (t.length > 1) { G.phase = "steal"; return; }
    G.phase = G.resume || "main"; G.resume = null;
  },
  steal(G, { target, auto }) {
    if (G.phase !== "steal" && !auto) return "Gerade wird nicht geraubt.";
    const victim = G.players[target];
    if (!victim || !stealTargets(G, G.robber).includes(target)) return "Bei diesem Spieler kannst du nicht rauben.";
    const pool = [];
    for (const r of RES) for (let i = 0; i < victim.res[r]; i++) pool.push(r);
    const r = pool[Math.floor(rnd() * pool.length)];
    victim.res[r]--; G.players[G.cur].res[r]++;
    G.lastSteal = { from: target, to: G.cur, r };
    log(G, G.cur, G.players[G.cur].name + " raubt " + victim.name + " eine Karte.");
    G.phase = G.resume || "main"; G.resume = null;
  },
  road(G, { e }) {
    const free = G.phase === "roadBuilding";
    if (G.phase !== "main" && !free) return "Jetzt kannst du nicht bauen.";
    const p = G.players[G.cur], cost = G.rules.costs.road;
    if (!free && !canAfford(p, cost)) return "Dir fehlen Rohstoffe für eine Straße.";
    if (!roadSpots(G, G.cur).includes(e)) return "Hier kannst du keine Straße bauen.";
    if (!free) payBank(G, p, cost);
    G.roads[e] = G.cur;
    log(G, G.cur, p.name + " baut eine Straße.");
    updateLongest(G);
    if (free) {
      G.freeRoads--;
      if (G.freeRoads <= 0 || !roadSpots(G, G.cur).length) { G.phase = G.resume || "main"; G.resume = null; G.freeRoads = 0; }
    }
  },
  endRoads(G) {
    if (G.phase !== "roadBuilding") return "Kein Straßenbau aktiv.";
    G.phase = G.resume || "main"; G.resume = null; G.freeRoads = 0;
  },
  settlement(G, { v }) {
    if (G.phase !== "main") return "Jetzt kannst du nicht bauen.";
    const p = G.players[G.cur], cost = G.rules.costs.settlement;
    if (!canAfford(p, cost)) return "Dir fehlen Rohstoffe für eine Siedlung.";
    if (!settlementSpots(G, G.cur, false).includes(v)) return "Hier darf keine Siedlung stehen.";
    payBank(G, p, cost);
    G.buildings[v] = { p: G.cur, city: false };
    log(G, G.cur, p.name + " baut eine Siedlung.");
    updateLongest(G);   // kann fremde Straßen unterbrechen
  },
  city(G, { v }) {
    if (G.phase !== "main") return "Jetzt kannst du nicht bauen.";
    const p = G.players[G.cur], cost = G.rules.costs.city;
    if (!canAfford(p, cost)) return "Dir fehlen Rohstoffe für eine Stadt.";
    if (!citySpots(G, G.cur).includes(v)) return "Hier kannst du keine Stadt bauen.";
    payBank(G, p, cost);
    G.buildings[v].city = true;
    log(G, G.cur, p.name + " baut eine Stadt.");
  },
  buyDev(G) {
    if (G.phase !== "main") return "Jetzt kannst du nichts kaufen.";
    if (!G.rules.devCards) return "Entwicklungskarten sind ausgeschaltet.";
    if (!G.deck.length) return "Es gibt keine Entwicklungskarten mehr.";
    const p = G.players[G.cur], cost = G.rules.costs.dev;
    if (!canAfford(p, cost)) return "Dir fehlen Rohstoffe für eine Entwicklungskarte.";
    payBank(G, p, cost);
    const t = G.deck.pop();
    p.dev.push({ t, turn: G.turn });
    p.devBought++;
    G.lastDev = { p: G.cur, t };
    log(G, G.cur, p.name + " kauft eine Entwicklungskarte.");
  },
  playDev(G, { card, res }) {
    const p = G.players[G.cur];
    if (!playableDev(G, G.cur).includes(card)) return "Diese Karte kannst du gerade nicht ausspielen.";
    const idx = p.dev.findIndex(d => d.t === card && (G.rules.devSameTurn || d.turn < G.turn));
    if (card === "plenty") {
      if (!Array.isArray(res) || res.length !== 2 || !res.every(r => RES.includes(r))) return "Wähle zwei Rohstoffe.";
      const need = {}; for (const r of res) need[r] = (need[r] || 0) + 1;
      for (const r of Object.keys(need)) if (!bankHas(G, r, need[r])) return "Die Bank hat nicht genug " + RES_NAME[r] + ".";
    }
    if (card === "monopoly" && !RES.includes(res)) return "Wähle einen Rohstoff.";
    p.dev.splice(idx, 1);
    G.devPlayed++;
    log(G, G.cur, p.name + " spielt „" + DEV_NAME[card] + "“.");
    if (card === "knight") {
      p.knights++;
      updateArmy(G, G.cur);
      startRobber(G, G.phase);
    } else if (card === "road") {
      G.freeRoads = Math.min(2, piecesLeft(G, G.cur).road);
      G.resume = G.phase; G.phase = "roadBuilding";
    } else if (card === "plenty") {
      for (const r of res) give(G, p, r, 1);
      log(G, G.cur, p.name + " nimmt " + res.map(r => RES_NAME[r]).join(" und ") + ".");
    } else if (card === "monopoly") {
      let n = 0;
      G.players.forEach((o, i) => { if (i !== G.cur) { n += o.res[res]; p.res[res] += o.res[res]; o.res[res] = 0; } });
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
    log(G, G.cur, p.name + " tauscht " + k + " " + RES_NAME[g] + " gegen 1 " + RES_NAME[get] + ".");
  },
  trade(G, { with: o, give: g, get }) {
    if (G.phase !== "main") return "Handeln geht nach dem Würfeln.";
    if (!G.rules.playerTrade) return "Handel mit Mitspielern ist ausgeschaltet.";
    if (o === G.cur || !G.players[o]) return "Ungültiger Partner.";
    if (!total(g) || !total(get)) return "Beide Seiten müssen etwas geben.";
    const p = G.players[G.cur], q = G.players[o];
    for (const r of RES) if ((g[r] || 0) > p.res[r] || (get[r] || 0) > q.res[r]) return "Nicht genug Karten für diesen Tausch.";
    for (const r of RES) { p.res[r] += (get[r] || 0) - (g[r] || 0); q.res[r] += (g[r] || 0) - (get[r] || 0); }
    log(G, G.cur, p.name + " tauscht mit " + q.name + ": " + fmtRes(g) + " gegen " + fmtRes(get) + ".");
  },
  end(G) {
    if (G.phase !== "main") return "Du kannst deinen Zug jetzt nicht beenden.";
    G.turn++; G.devPlayed = 0; G.dice = null;
    G.cur = (G.cur + 1) % G.players.length;
    if (G.cur === G.setup.start) G.round++;
    G.phase = "roll";
  }
};

/** Kein Platz mehr für eine Startsiedlung (sehr kleine Insel)? Dann wird diese Gründung übersprungen. */
function skipStuckSetup(G) {
  while (G.phase === "setup" && !settlementSpots(G, G.cur, true).length) {
    log(G, G.cur, G.players[G.cur].name + " findet keinen Platz mehr für eine Startsiedlung.");
    G.setup.step++;
    if (G.setup.step >= G.setup.order.length) {
      G.phase = "roll"; G.cur = G.setup.start; G.turn = 1; G.round = 0;
      updateLongest(G);
      return;
    }
    G.cur = G.setup.order[G.setup.step];
  }
}

/** Wer muss gerade handeln? (Liste von Spielern – bei Abgeben/Goldfluss evtl. mehrere) */
export function actors(G) {
  if (G.phase === "over") return [];
  if (G.phase === "discard" || G.phase === "gold") return Object.keys(G.pending).map(Number);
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
  return s * noise(p);
}

function goalOrder(G, pi) {
  const R = G.rules, p = G.players[pi], out = [];
  const cs = citySpots(G, pi), ss = settlementSpots(G, pi, false);
  if (cs.length) out.push("city");
  if (ss.length) out.push("settlement");
  if (!ss.length && piecesLeft(G, pi).settlement > 0 && roadTarget(G, pi)) out.push("road");
  if (R.devCards && G.deck.length) out.push("dev");
  // Mit Städten zuerst, wenn Getreide/Erz-lastig
  const prod = production(G, pi);
  if (out[0] === "city" && out.includes("settlement") && prod.wood + prod.brick > prod.ore + prod.wheat + 2) {
    out.splice(out.indexOf("settlement"), 1); out.unshift("settlement");
  }
  if (p.level === "easy" && out.length > 1 && Math.random() < 0.3) out.push(out.shift());
  return out;
}

/** Zielecke für neue Straßen: beste noch freie Ecke in ≤ 3 Schritten vom eigenen Netz */
function roadTarget(G, pi) {
  const b = board(G);
  if (piecesLeft(G, pi).road <= 0) return null;
  const start = new Set();
  for (const [e, o] of Object.entries(G.roads)) if (o === pi) { const E = b.edges[e]; for (const v of [E.a, E.b]) { const bd = G.buildings[v]; if (!bd || bd.p === pi) start.add(v); } }
  for (const [v, bd] of Object.entries(G.buildings)) if (bd.p === pi) start.add(+v);
  const dist = new Map(), first = new Map(), q = [];
  for (const v of start) { dist.set(v, 0); q.push(v); }
  while (q.length) {
    const v = q.shift(), d = dist.get(v);
    if (d >= 3) continue;
    const bd = G.buildings[v];
    if (bd && bd.p !== pi) continue;
    for (const e of b.verts[v].edges) {
      if (G.roads[e] != null) continue;
      const E = b.edges[e], w = E.a === v ? E.b : E.a;
      if (dist.has(w)) continue;
      dist.set(w, d + 1);
      first.set(w, d === 0 ? e : first.get(v));
      q.push(w);
    }
  }
  let best = null, bs = 0;
  for (const [v, d] of dist) {
    if (d === 0 || !spacingOk(G, b, v)) continue;
    const s = vertexScore(G, pi, v) / (1 + 0.6 * (d - 1));
    if (s > bs) { bs = s; best = { v, e: first.get(v), d }; }
  }
  return best;
}

function needFor(G, pi, goal) {
  const p = G.players[pi], cost = G.rules.costs[goal], miss = {};
  for (const r of RES) { const m = (cost[r] || 0) - p.res[r]; if (m > 0) miss[r] = m; }
  return miss;
}

/** Bank-Tausch, der das Ziel komplett möglich macht (oder null) */
function tradePlan(G, pi, goal) {
  const p = G.players[pi], cost = G.rules.costs[goal];
  const miss = needFor(G, pi, goal);
  if (!total(miss)) return null;
  const have = { ...p.res };
  const trades = [];
  for (const r of RES) {
    for (let k = 0; k < (miss[r] || 0); k++) {
      let src = null, bestSpare = 0;
      for (const g of RES) {
        if (g === r) continue;
        const k2 = rate(G, pi, g), spare = have[g] - (cost[g] || 0);
        if (spare >= k2 && spare - k2 >= bestSpare - 99 && (!src || spare > bestSpare)) { src = g; bestSpare = spare; }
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
    const miss = needFor(G, pi, main), cost = G.rules.costs[main];
    for (const r of RES) { if (miss[r]) w[r] = 2.2; else if ((G.players[pi].res[r] || 0) > (cost[r] || 0) + 1) w[r] = 0.55; }
  }
  return w;
}

/** Bot bewertet ein Handelsangebot des aktuellen Spielers. Gibt true zurück, wenn er annimmt. */
export function botAccepts(G, bi, offer) {
  // offer: { give (vom Anbieter an Bot), get (vom Bot an Anbieter) }
  const bot = G.players[bi];
  for (const r of RES) if ((offer.get[r] || 0) > bot.res[r]) return false;
  if (vp(G, G.cur, false) >= G.rules.vpToWin - 2 && bot.level !== "easy") return false;
  const w = valueWeights(G, bi);
  let gain = 0, loss = 0;
  for (const r of RES) { gain += (offer.give[r] || 0) * w[r]; loss += (offer.get[r] || 0) * w[r]; }
  const margin = bot.level === "easy" ? -0.2 : 0.15;
  return gain > loss + margin;
}

function chooseDiscard(G, pi, n) {
  const p = G.players[pi], have = { ...p.res }, out = zero();
  const goals = goalOrder(G, pi), keep = {};
  for (const g of goals.slice(0, 2)) { const c = G.rules.costs[g]; for (const r of RES) keep[r] = Math.max(keep[r] || 0, c[r] || 0); }
  for (let i = 0; i < n; i++) {
    let best = null, bv = -Infinity;
    for (const r of RES) if (have[r] > 0) { const v = have[r] - (keep[r] || 0) + Math.random() * 0.1; if (v > bv) { bv = v; best = r; } }
    have[best]--; out[best]++;
  }
  return out;
}

function chooseRobber(G, pi) {
  const b = board(G), leaderVp = Math.max(...G.players.map((_, i) => i === pi ? 0 : vp(G, i, false)));
  let best = null, bv = -Infinity;
  for (const h of robberSpots(G)) {
    const hex = b.hexes[h];
    let v = 0;
    for (const vi of hex.verts) {
      const bd = G.buildings[vi];
      if (!bd) continue;
      if (bd.p === pi) { v -= 50; continue; }
      const ov = vp(G, bd.p, false);
      v += pips(hex.n) * (bd.city ? 2 : 1) * (1 + ov / G.rules.vpToWin + (ov === leaderVp ? 0.5 : 0));
      if (handSize(G.players[bd.p]) > 0) v += 0.8;
    }
    v *= noise(G.players[pi]);
    if (v > bv) { bv = v; best = h; }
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

/** Nächste Aktion eines Bots (oder null). `pi` = welcher Bot (bei Abgeben/Goldfluss nicht unbedingt G.cur). */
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
    case "robber": return { type: "robber", hex: chooseRobber(G, pi) };
    case "steal": {
      const t = stealTargets(G, G.robber).sort((a, c) => vp(G, c, false) - vp(G, a, false) || handSize(G.players[c]) - handSize(G.players[a]));
      return { type: "steal", target: t[0] };
    }
    case "roadBuilding": {
      const t = roadTarget(G, pi);
      if (t && roadSpots(G, pi).includes(t.e)) return { type: "road", e: t.e };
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
    case "main": return botMain(G, pi);
  }
  return null;
}

function botMain(G, pi) {
  const p = G.players[pi], R = G.rules;
  const dev = playableDev(G, pi);
  // Entwicklungskarten
  if (dev.includes("monopoly")) {
    let best = null, bn = 0;
    for (const r of RES) { const n = G.players.reduce((s, o, i) => s + (i === pi ? 0 : o.res[r]), 0); const w = valueWeights(G, pi)[r]; if (n * w > bn) { bn = n * w; best = r; } }
    if (bn >= 3.5) return { type: "playDev", card: "monopoly", res: best };
  }
  if (dev.includes("knight")) {
    const b = board(G);
    const hurt = G.robber >= 0 && b.hexes[G.robber].verts.some(v => G.buildings[v] && G.buildings[v].p === pi);
    const armyGain = (!G.army || G.army.p !== pi) && p.knights + 1 >= R.largestArmyMin && (!G.army || p.knights + 1 > G.army.size);
    if (hurt || armyGain) return { type: "playDev", card: "knight" };
  }
  const goals = goalOrder(G, pi);
  if (dev.includes("road") && roadTarget(G, pi) && !settlementSpots(G, pi, false).length) return { type: "playDev", card: "road" };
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
      if (g === "road") { const t = roadTarget(G, pi); if (t) return { type: "road", e: t.e }; }
      if (g === "dev") return { type: "buyDev" };
    }
  }
  // Tauschen, wenn ein Ziel damit komplett wird (nur die ersten zwei Ziele)
  for (const g of goals.slice(0, 2)) {
    const plan = tradePlan(G, pi, g);
    if (plan && plan.length && plan.length <= 2) return { type: "bank", give: plan[0].give, get: plan[0].get };
  }
  // Zu viele Karten? Abbauen, bevor die 7 kommt
  if (handSize(p) > R.discardLimit) {
    const t = roadTarget(G, pi);
    if (t && canAfford(p, R.costs.road)) return { type: "road", e: t.e };
    if (R.devCards && G.deck.length && canAfford(p, R.costs.dev)) return { type: "buyDev" };
    for (const g of goals) { const plan = tradePlan(G, pi, g); if (plan && plan.length) return { type: "bank", give: plan[0].give, get: plan[0].get }; }
  }
  return { type: "end" };
}
