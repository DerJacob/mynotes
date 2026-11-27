// =====================================================================
// Burgen & Wege – Regeln, Plättchen, Wertung und Bots (ohne Oberfläche).
// Angelehnt an das Legespiel „Carcassonne“ (Klaus-Jürgen Wrede) – alle Regeln und der Stapel lassen sich anpassen.
//
// Plättchen: Seiten 0..3 = N, O, S, W. Wiesen hängen an 8 Halbkanten (im Uhrzeigersinn ab N-links):
//   0 Nw · 1 No · 2 On · 3 Os · 4 So · 5 Sw · 6 Ws · 7 Wn      (Drehung um 90° rechts: Seite+1, Halbkante+2)
// Zusammenhängende Städte/Straßen/Wiesen werden mit Union-Find verwaltet (G.groups). Der Spielstand ist reines JSON.
// =====================================================================

const ALL8 = [0, 1, 2, 3, 4, 5, 6, 7];
/**
 * Die 24 Plättchenarten des Grundspiels (72 Plättchen, D ist die Startkarte).
 *   city:  [{ s: Seiten, p: Wappen }]    road: [[Seiten]] (1 Seite = Weg endet in der Mitte)
 *   field: [{ f: Halbkanten, c: angrenzende Städte (Index in city) }]    mon: Kloster
 */
export const TILES = {
  A: { n: 2, name: "Kloster mit Weg", mon: true, road: [[2]], field: [{ f: ALL8 }] },
  B: { n: 4, name: "Kloster", mon: true, field: [{ f: ALL8 }] },
  C: { n: 1, name: "Ganze Stadt mit Wappen", city: [{ s: [0, 1, 2, 3], p: 1 }] },
  D: { n: 4, name: "Stadtrand mit gerader Straße", city: [{ s: [0] }], road: [[1, 3]], field: [{ f: [2, 7], c: [0] }, { f: [3, 4, 5, 6] }] },
  E: { n: 5, name: "Stadtrand", city: [{ s: [0] }], field: [{ f: [2, 3, 4, 5, 6, 7], c: [0] }] },
  F: { n: 2, name: "Stadt quer mit Wappen", city: [{ s: [1, 3], p: 1 }], field: [{ f: [0, 1], c: [0] }, { f: [4, 5], c: [0] }] },
  G: { n: 1, name: "Stadt quer", city: [{ s: [1, 3] }], field: [{ f: [0, 1], c: [0] }, { f: [4, 5], c: [0] }] },
  H: { n: 3, name: "Zwei Stadtränder gegenüber", city: [{ s: [1] }, { s: [3] }], field: [{ f: [0, 1, 4, 5], c: [0, 1] }] },
  I: { n: 2, name: "Zwei Stadtränder über Eck", city: [{ s: [0] }, { s: [3] }], field: [{ f: [2, 3, 4, 5], c: [0, 1] }] },
  J: { n: 3, name: "Stadtrand mit Kurve rechts", city: [{ s: [0] }], road: [[1, 2]], field: [{ f: [3, 4] }, { f: [2, 5, 6, 7], c: [0] }] },
  K: { n: 3, name: "Stadtrand mit Kurve links", city: [{ s: [0] }], road: [[2, 3]], field: [{ f: [5, 6] }, { f: [2, 3, 4, 7], c: [0] }] },
  L: { n: 3, name: "Stadtrand mit Kreuzung", city: [{ s: [0] }], road: [[1], [2], [3]], field: [{ f: [2, 7], c: [0] }, { f: [3, 4] }, { f: [5, 6] }] },
  M: { n: 2, name: "Stadtecke mit Wappen", city: [{ s: [0, 3], p: 1 }], field: [{ f: [2, 3, 4, 5], c: [0] }] },
  N: { n: 3, name: "Stadtecke", city: [{ s: [0, 3] }], field: [{ f: [2, 3, 4, 5], c: [0] }] },
  O: { n: 2, name: "Stadtecke mit Wappen und Kurve", city: [{ s: [0, 3], p: 1 }], road: [[1, 2]], field: [{ f: [3, 4] }, { f: [2, 5], c: [0] }] },
  P: { n: 3, name: "Stadtecke mit Kurve", city: [{ s: [0, 3] }], road: [[1, 2]], field: [{ f: [3, 4] }, { f: [2, 5], c: [0] }] },
  Q: { n: 1, name: "Große Stadt mit Wappen", city: [{ s: [0, 1, 3], p: 1 }], field: [{ f: [4, 5], c: [0] }] },
  R: { n: 3, name: "Große Stadt", city: [{ s: [0, 1, 3] }], field: [{ f: [4, 5], c: [0] }] },
  S: { n: 2, name: "Große Stadt mit Wappen und Tor", city: [{ s: [0, 1, 3], p: 1 }], road: [[2]], field: [{ f: [4], c: [0] }, { f: [5], c: [0] }] },
  T: { n: 1, name: "Große Stadt mit Tor", city: [{ s: [0, 1, 3] }], road: [[2]], field: [{ f: [4], c: [0] }, { f: [5], c: [0] }] },
  U: { n: 8, name: "Gerade Straße", road: [[0, 2]], field: [{ f: [1, 2, 3, 4] }, { f: [5, 6, 7, 0] }] },
  V: { n: 9, name: "Kurve", road: [[2, 3]], field: [{ f: [5, 6] }, { f: [7, 0, 1, 2, 3, 4] }] },
  W: { n: 4, name: "Dreierkreuzung", road: [[1], [2], [3]], field: [{ f: [7, 0, 1, 2] }, { f: [3, 4] }, { f: [5, 6] }] },
  X: { n: 1, name: "Viererkreuzung", road: [[0], [1], [2], [3]], field: [{ f: [1, 2] }, { f: [3, 4] }, { f: [5, 6] }, { f: [7, 0] }] }
};
export const TILE_IDS = Object.keys(TILES);
export const START_TILE = "D";
export const KIND_NAME = { city: "Stadt", road: "Straße", field: "Wiese", mon: "Kloster" };
export const ROLE_NAME = { city: "Ritter", road: "Wegelagerer", field: "Bauer", mon: "Mönch" };
export const COLORS = [
  { name: "Rot", c: "#e53935" }, { name: "Blau", c: "#1e88e5" }, { name: "Gelb", c: "#fdd835" },
  { name: "Grün", c: "#43a047" }, { name: "Schwarz", c: "#424242" }, { name: "Lila", c: "#8e24aa" }
];
const DX = [0, 1, 0, -1], DY = [-1, 0, 1, 0];
const key = (x, y) => x + "," + y;

// ---------------------------------------------------------------------
// Plättchen drehen (mit Zwischenspeicher)
// ---------------------------------------------------------------------
const rotCache = new Map();
/** Gedrehte Merkmale: feats[{k, sides, slots, p, cities}], edge[4] ('C'|'R'|'F'), sideFeat[4], slotFeat[8], mon */
export function rot(id, r) {
  const ck = id + r;
  if (rotCache.has(ck)) return rotCache.get(ck);
  const T = TILES[id];
  const feats = [];
  const cityIdx = [];
  for (const c of T.city || []) { cityIdx.push(feats.length); feats.push({ k: "city", sides: c.s.map(s => (s + r) % 4), p: c.p || 0 }); }
  for (const rd of T.road || []) feats.push({ k: "road", sides: rd.map(s => (s + r) % 4) });
  for (const f of T.field || []) feats.push({ k: "field", slots: f.f.map(x => (x + 2 * r) % 8), cities: (f.c || []).map(i => cityIdx[i]) });
  if (T.mon) feats.push({ k: "mon" });
  const edge = ["F", "F", "F", "F"], sideFeat = [-1, -1, -1, -1], slotFeat = Array(8).fill(-1);
  feats.forEach((f, i) => {
    if (f.sides) for (const s of f.sides) { edge[s] = f.k === "city" ? "C" : "R"; sideFeat[s] = i; }
    if (f.slots) for (const x of f.slots) slotFeat[x] = i;
  });
  const out = { id, r, feats, edge, sideFeat, slotFeat, mon: !!T.mon };
  rotCache.set(ck, out);
  return out;
}

/** Position eines Gefolgsmanns auf dem Merkmal (Einheitsquadrat −0.5…0.5, gedreht) */
const SLOT_XY = [[-0.22, -0.4], [0.22, -0.4], [0.4, -0.22], [0.4, 0.22], [0.22, 0.4], [-0.22, 0.4], [-0.4, 0.22], [-0.4, -0.22]];
const SIDE_XY = [[0, -0.5], [0.5, 0], [0, 0.5], [-0.5, 0]];
export function featPos(id, r, fi) {
  const T = TILES[id], f = rot(id, 0).feats[fi];
  const ov = T.pos && T.pos[fi];
  let x = 0, y = 0;
  if (ov) [x, y] = ov;
  else if (f.k === "mon") { x = 0; y = 0.05; }
  else if (f.k === "city") {
    if (f.sides.length === 4) { x = 0.12; y = 0.1; }
    else { for (const s of f.sides) { x += SIDE_XY[s][0]; y += SIDE_XY[s][1]; } x /= f.sides.length; y /= f.sides.length; const k = f.sides.length === 1 ? 0.62 : f.sides.length === 3 ? -0.5 : 0.7; x *= k; y *= k; if (f.sides.length === 2 && f.sides[0] % 2 === f.sides[1] % 2) { x = 0; y = -0.02; } }
  } else if (f.k === "road") {
    if (f.sides.length === 1) { const [sx, sy] = SIDE_XY[f.sides[0]]; x = sx * 0.55; y = sy * 0.55; }
    else { const [ax, ay] = SIDE_XY[f.sides[0]], [bx, by] = SIDE_XY[f.sides[1]]; x = (ax + bx) * 0.36; y = (ay + by) * 0.36; }
  } else if (f.k === "field") {
    for (const s of f.slots) { x += SLOT_XY[s][0]; y += SLOT_XY[s][1]; }
    x /= f.slots.length; y /= f.slots.length;
    const len = Math.hypot(x, y);
    if (len < 0.15) { // Wiese rundherum: in eine freie Ecke
      const s = f.slots[Math.floor(f.slots.length / 2)];
      x = SLOT_XY[s][0] * 0.75; y = SLOT_XY[s][1] * 0.75;
    } else { const k = Math.min(1.05, 0.36 / len); x *= k * 1.1; y *= k * 1.1; }
  }
  // drehen
  for (let i = 0; i < r; i++) [x, y] = [-y, x];
  return [x, y];
}
// Ein paar Positionen von Hand, wo die Rechnung unschön liegt
TILES.D.pos = { 0: [0, -0.33], 1: [0.28, 0], 2: [-0.2, -0.16], 3: [0, 0.3] };
TILES.J.pos = { 2: [0.37, 0.37], 3: [-0.2, 0.05] };
TILES.K.pos = { 2: [-0.37, 0.37], 3: [0.2, 0.05] };
TILES.L.pos = { 0: [0, -0.37], 1: [0.3, 0], 2: [0, 0.3], 3: [-0.3, 0], 4: [0.27, -0.15], 5: [0.3, 0.3], 6: [-0.3, 0.3] };
TILES.O.pos = { 0: [-0.26, -0.26], 1: [0.32, 0.03], 2: [0.37, 0.37], 3: [0.14, 0.14] };
TILES.P.pos = TILES.O.pos;
TILES.S.pos = { 0: [0, -0.15], 1: [0, 0.36], 2: [0.28, 0.38], 3: [-0.28, 0.38] };
TILES.T.pos = TILES.S.pos;
TILES.U.pos = { 0: [0, 0.12], 1: [0.3, 0], 2: [-0.3, 0] };
TILES.V.pos = { 0: [-0.18, 0.18], 1: [-0.34, 0.34], 2: [0.15, -0.15] };
TILES.W.pos = { 0: [0.3, 0], 1: [0, 0.3], 2: [-0.3, 0], 3: [0, -0.25], 4: [0.3, 0.3], 5: [-0.3, 0.3] };
TILES.X.pos = { 0: [0, -0.3], 1: [0.3, 0], 2: [0, 0.3], 3: [-0.3, 0], 4: [0.3, -0.3], 5: [0.3, 0.3], 6: [-0.3, 0.3], 7: [-0.3, -0.3] };
TILES.A.pos = { 0: [0, 0.34], 1: [0.32, -0.32] };
TILES.B.pos = { 0: [0.32, -0.32] };
TILES.F.pos = { 0: [0, 0], 1: [0, -0.4], 2: [0, 0.4] };
TILES.G.pos = TILES.F.pos;
TILES.H.pos = { 0: [0.36, 0], 1: [-0.36, 0], 2: [0, 0] };
TILES.I.pos = { 0: [0, -0.36], 1: [-0.36, 0], 2: [0.2, 0.2] };

// ---------------------------------------------------------------------
// Regeln
// ---------------------------------------------------------------------
export const DEFAULT_RULES = {
  meeples: 7,
  farmers: true,
  cityTile: 2, cityPennant: 2, cityIncTile: 1, cityIncPennant: 1,
  smallCity: false,          // Stadt aus 2 Plättchen bringt nur 1 Punkt je Plättchen (alte Regel)
  roadTile: 1, roadIncTile: 1,
  monastery: 9, monasteryInc: true,
  farmerCity: 3,
  handSize: 1,               // so viele Plättchen auf der Hand (1 = Original)
  unplaceable: "discard",    // discard = aus dem Spiel | back = zurück in den Stapel
  endScore: 0,               // 0 = bis alle Plättchen liegen; sonst Spielende bei so vielen Punkten
  deck: Object.fromEntries(TILE_IDS.map(id => [id, TILES[id].n - (id === START_TILE ? 1 : 0)])),
  startTile: START_TILE
};
export const RULE_PRESETS = [
  { id: "original", name: "Original", desc: "Die Regeln des Grundspiels mit Bauern.", rules: {} },
  { id: "einsteiger", name: "Einsteiger", desc: "Ohne Bauern – nur Städte, Straßen und Klöster.", rules: { farmers: false } },
  { id: "taktik", name: "Taktik", desc: "3 Plättchen auf der Hand – du wählst, welches du legst.", rules: { handSize: 3 } },
  { id: "kurz", name: "Kurz", desc: "Halber Stapel (36 Plättchen) – schnelle Runde.", rules: { deck: halfDeck() } },
  { id: "punkte", name: "Wettlauf", desc: "Wer zuerst 60 Punkte hat, löst das Spielende aus.", rules: { endScore: 60 } }
];
function halfDeck() { const d = {}; for (const id of TILE_IDS) d[id] = Math.max(id === START_TILE ? 0 : 1, Math.round(TILES[id].n / 2) - (id === START_TILE ? 1 : 0)); return d; }

const clampInt = (v, lo, hi, d) => { v = Math.round(Number(v)); return Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d; };
export function normalizeRules(r) {
  r = r || {};
  const d = DEFAULT_RULES, out = { ...d, ...r };
  out.meeples = clampInt(out.meeples, 1, 20, 7);
  out.farmers = out.farmers !== false;
  for (const k of ["cityTile", "cityPennant", "cityIncTile", "cityIncPennant", "roadTile", "roadIncTile", "farmerCity"]) out[k] = clampInt(out[k], 0, 10, d[k]);
  out.monastery = clampInt(out.monastery, 0, 30, 9);
  out.monasteryInc = out.monasteryInc !== false;
  out.smallCity = !!out.smallCity;
  out.handSize = clampInt(out.handSize, 1, 5, 1);
  out.unplaceable = out.unplaceable === "back" ? "back" : "discard";
  out.endScore = clampInt(out.endScore, 0, 999, 0);
  out.deck = {};
  for (const id of TILE_IDS) out.deck[id] = clampInt((r.deck || d.deck)[id] ?? d.deck[id], 0, 40, d.deck[id]);
  out.startTile = TILES[out.startTile] ? out.startTile : START_TILE;
  return out;
}
export const deckSize = R => TILE_IDS.reduce((s, id) => s + (R.deck[id] || 0), 0);

// ---------------------------------------------------------------------
// Zufall
// ---------------------------------------------------------------------
const rnd = Math.random;
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

// ---------------------------------------------------------------------
// Neues Spiel
// ---------------------------------------------------------------------
export function newGame({ rules, players, start }) {
  rules = normalizeRules(rules);
  const n = players.length;
  const G = {
    v: 1, rules,
    players: players.map((p, i) => ({ name: p.name || "Spieler " + (i + 1), color: p.color || COLORS[i % COLORS.length].c, bot: !!p.bot, level: p.level || "normal", score: 0, meeples: rules.meeples, hand: [], cat: { city: 0, road: 0, mon: 0, field: 0 } })),
    board: {}, groups: {}, nextG: 1, meeples: [],
    deck: [], cur: 0, phase: "place", last: null, turn: 1, log: [], fx: [], discarded: 0, started: Date.now(),
    start: Number.isInteger(start) && start >= 0 && start < n ? start : Math.floor(rnd() * n)
  };
  for (const id of TILE_IDS) for (let i = 0; i < rules.deck[id]; i++) G.deck.push(id);
  shuffle(G.deck);
  // Startkarte
  placeTile(G, rules.startTile, 0, 0, 0);
  G.last = null; G.prevPlace = null;
  G.cur = G.start;
  for (let i = 0; i < n; i++) refill(G, (G.start + i) % n);
  log(G, null, "Neues Spiel. " + G.players[G.cur].name + " beginnt.");
  fx(G, { k: "turn", p: G.cur });
  if (!G.players[G.cur].hand.length) nextTurn(G);
  return G;
}
export function revive(G) { G.rules = normalizeRules(G.rules); if (!G.fx) G.fx = []; return G; }

function log(G, p, text) { G.log.push({ p, text, t: G.turn }); if (G.log.length > 250) G.log.splice(0, G.log.length - 250); }
function fx(G, e) { (G.fx || (G.fx = [])).push(e); }

// ---------------------------------------------------------------------
// Union-Find
// ---------------------------------------------------------------------
export function find(G, id) {
  let g = G.groups[id];
  let root = id;
  while (g.par) { root = g.par; g = G.groups[root]; }
  // Pfad verkürzen
  let cur = id;
  while (G.groups[cur].par && G.groups[cur].par !== root) { const nx = G.groups[cur].par; G.groups[cur].par = root; cur = nx; }
  return root;
}
function union(G, a, b) {
  a = find(G, a); b = find(G, b);
  const A = G.groups[a];
  if (a === b) { if (A.open != null) A.open -= 2; return a; }
  const B = G.groups[b];
  const set = new Set(A.tiles); for (const t of B.tiles) set.add(t);
  A.tiles = [...set];
  if (A.open != null) A.open = A.open + B.open - 2;
  if (A.pen != null) A.pen += B.pen;
  for (const [p, n] of Object.entries(B.m)) A.m[p] = (A.m[p] || 0) + n;
  if (A.cities) { const cs = new Set([...A.cities, ...B.cities]); A.cities = [...cs]; }
  A.done = A.done || B.done;
  B.par = a;
  // Platz sparen: Kinder brauchen keine Listen mehr
  delete B.tiles; delete B.m; delete B.cities;
  return a;
}
function unionField(G, a, b) {
  a = find(G, a); b = find(G, b);
  if (a === b) return a;
  const A = G.groups[a], B = G.groups[b];
  const set = new Set(A.tiles); for (const t of B.tiles) set.add(t);
  A.tiles = [...set];
  for (const [p, n] of Object.entries(B.m)) A.m[p] = (A.m[p] || 0) + n;
  A.cities = [...new Set([...A.cities, ...B.cities])];
  B.par = a; delete B.tiles; delete B.m; delete B.cities;
  return a;
}

// ---------------------------------------------------------------------
// Legen
// ---------------------------------------------------------------------
export const tileAt = (G, x, y) => G.board[key(x, y)];
export function fits(G, id, x, y, r) {
  if (tileAt(G, x, y)) return false;
  const rt = rot(id, r);
  let nb = 0;
  for (let s = 0; s < 4; s++) {
    const t = tileAt(G, x + DX[s], y + DY[s]);
    if (!t) continue;
    nb++;
    if (rot(t.t, t.r).edge[(s + 2) % 4] !== rt.edge[s]) return false;
  }
  return nb > 0;
}
/** Freie Felder neben gelegten Plättchen */
export function frontier(G) {
  const out = new Map();
  for (const k of Object.keys(G.board)) {
    const [x, y] = k.split(",").map(Number);
    for (let s = 0; s < 4; s++) { const nx = x + DX[s], ny = y + DY[s], nk = key(nx, ny); if (!G.board[nk]) out.set(nk, [nx, ny]); }
  }
  return [...out.values()];
}
/** Alle erlaubten Lagen eines Plättchens [{x,y,r}] */
export function placements(G, id) {
  const out = [];
  const sym = symmetric(id);
  for (const [x, y] of frontier(G)) for (let r = 0; r < 4; r++) {
    if (sym.has(r)) continue;
    if (fits(G, id, x, y, r)) out.push({ x, y, r });
  }
  return out;
}
// Drehungen, die genauso aussehen wie eine kleinere (spart Rechenzeit, z. B. Kloster 4×, Kreuzung 4×)
const symCache = new Map();
function symmetric(id) {
  if (symCache.has(id)) return symCache.get(id);
  const seen = new Map(), skip = new Set();
  for (let r = 0; r < 4; r++) {
    const rt = rot(id, r);
    const sig = rt.edge.join("") + "|" + rt.feats.map(f => f.k + (f.sides ? f.sides.slice().sort().join("") : "") + (f.slots ? f.slots.slice().sort((a, b) => a - b).join(".") : "") + (f.p || "")).sort().join(";");
    if (seen.has(sig)) skip.add(r); else seen.set(sig, r);
  }
  symCache.set(id, skip);
  return skip;
}
export const canPlaceAnywhere = (G, id) => placements(G, id).length > 0;

function newGroup(G, data) { const id = "g" + G.nextG++; G.groups[id] = { par: null, m: {}, ...data }; return id; }

function placeTile(G, id, x, y, r) {
  const k = key(x, y), rt = rot(id, r);
  const g = rt.feats.map(f => {
    if (f.k === "city") return newGroup(G, { k: "city", tiles: [k], open: f.sides.length, pen: f.p || 0 });
    if (f.k === "road") return newGroup(G, { k: "road", tiles: [k], open: f.sides.length });
    if (f.k === "mon") return newGroup(G, { k: "mon", tiles: [k], x, y });
    return newGroup(G, { k: "field", tiles: [k], cities: [] });
  });
  rt.feats.forEach((f, i) => { if (f.k === "field") G.groups[g[i]].cities = f.cities.map(ci => g[ci]); });
  G.board[k] = { t: id, r, g };
  G.prevPlace = { x, y, p: G.cur };
  for (let s = 0; s < 4; s++) {
    const nt = tileAt(G, x + DX[s], y + DY[s]);
    if (!nt) continue;
    const o = (s + 2) % 4, nr = rot(nt.t, nt.r);
    if (rt.sideFeat[s] >= 0) union(G, g[rt.sideFeat[s]], nt.g[nr.sideFeat[o]]);
    if (rt.edge[s] !== "C") {
      unionField(G, g[rt.slotFeat[2 * s]], nt.g[nr.slotFeat[2 * o + 1]]);
      unionField(G, g[rt.slotFeat[2 * s + 1]], nt.g[nr.slotFeat[2 * o]]);
    }
  }
  G.last = { x, y };
}

/** Merkmale des gerade gelegten Plättchens, auf die ein Gefolgsmann darf */
export function meepleSpots(G, pi = G.cur) {
  if (G.phase !== "meeple" || !G.last) return [];
  if (G.players[pi].meeples <= 0) return [];
  const t = tileAt(G, G.last.x, G.last.y), rt = rot(t.t, t.r), out = [];
  rt.feats.forEach((f, i) => {
    if (f.k === "field" && !G.rules.farmers) return;
    const root = G.groups[find(G, t.g[i])];
    if (root.done) return;
    if (Object.values(root.m).some(n => n > 0)) return;
    out.push(i);
  });
  return out;
}

// ---------------------------------------------------------------------
// Wertung
// ---------------------------------------------------------------------
const monNeighbors = (G, x, y) => { let n = 0; for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) if ((dx || dy) && tileAt(G, x + dx, y + dy)) n++; return n; };
export function groupPoints(G, rootId, final) {
  const g = G.groups[rootId], R = G.rules;
  if (g.k === "city") {
    const n = g.tiles.length;
    if (!final) return R.smallCity && n <= 2 ? n + g.pen * R.cityPennant : n * R.cityTile + g.pen * R.cityPennant;
    return n * R.cityIncTile + g.pen * R.cityIncPennant;
  }
  if (g.k === "road") return g.tiles.length * (final ? R.roadIncTile : R.roadTile);
  if (g.k === "mon") return final ? (R.monasteryInc ? 1 + monNeighbors(G, g.x, g.y) : 0) : R.monastery;
  if (g.k === "field") {
    const cities = new Set();
    for (const c of g.cities) { const cr = find(G, c); if (G.groups[cr].done) cities.add(cr); }
    return cities.size * R.farmerCity;
  }
  return 0;
}
export function owners(g) {
  const max = Math.max(0, ...Object.values(g.m || {}));
  if (!max) return [];
  return Object.entries(g.m).filter(([, n]) => n === max).map(([p]) => +p);
}
function score(G, rootId, final) {
  const g = G.groups[rootId];
  const pts = groupPoints(G, rootId, final);
  const win = owners(g);
  for (const p of win) { G.players[p].score += pts; G.players[p].cat[g.k] += pts; }
  // Ort für die Anzeige
  const [x, y] = (g.k === "mon" ? [g.x, g.y] : (G.last && g.tiles.includes(key(G.last.x, G.last.y)) ? [G.last.x, G.last.y] : g.tiles[0].split(",").map(Number)));
  if (win.length && pts) {
    fx(G, { k: "score", kind: g.k, pts, win, x, y, final: !!final, tiles: g.k === "field" ? [] : g.tiles.slice(0, 80) });
    log(G, win[0], (final ? "Schlusswertung " : "") + KIND_NAME[g.k] + ": " + win.map(p => G.players[p].name).join(" & ") + " +" + pts + ".");
  } else if (!final && (g.k === "city" || g.k === "road" || g.k === "mon")) fx(G, { k: "complete", kind: g.k, x, y, tiles: g.tiles.slice(0, 80) });
  // Gefolgsleute zurück (Bauern bleiben bis zum Schluss)
  if (!final) {
    const back = [];
    G.meeples = G.meeples.filter(m => {
      const t = tileAt(G, m.x, m.y);
      if (find(G, t.g[m.fi]) !== rootId) return true;
      G.players[m.p].meeples++; back.push(m); return false;
    });
    if (back.length) fx(G, { k: "return", list: back });
  }
}
function scoreCompleted(G) {
  const { x, y } = G.last, t = tileAt(G, x, y), rt = rot(t.t, t.r);
  const roots = new Set();
  rt.feats.forEach((f, i) => { if (f.k === "city" || f.k === "road") roots.add(find(G, t.g[i])); });
  for (const r of roots) { const g = G.groups[r]; if (!g.done && g.open === 0) { g.done = true; score(G, r, false); } }
  // Klöster ringsum (auch das eigene)
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
    const nt = tileAt(G, x + dx, y + dy);
    if (!nt || !TILES[nt.t].mon) continue;
    const fi = rot(nt.t, nt.r).feats.findIndex(f => f.k === "mon");
    const r = find(G, nt.g[fi]), g = G.groups[r];
    if (!g.done && monNeighbors(G, x + dx, y + dy) === 8) { g.done = true; score(G, r, false); }
  }
}
function finalScoring(G) {
  const done = new Set();
  for (const m of G.meeples) {
    const t = tileAt(G, m.x, m.y), r = find(G, t.g[m.fi]);
    if (done.has(r)) continue;
    done.add(r);
    const g = G.groups[r];
    if (g.k === "field") continue;
    if (!g.done) score(G, r, true);
  }
  if (G.rules.farmers) for (const r of done) if (G.groups[r].k === "field") score(G, r, true);
  G.phase = "over";
  const best = Math.max(...G.players.map(p => p.score));
  G.winners = G.players.map((p, i) => p.score === best ? i : -1).filter(i => i >= 0);
  G.ended = Date.now();
  log(G, G.winners[0], "Spielende! " + G.winners.map(i => G.players[i].name).join(" & ") + " gewinnt mit " + best + " Punkten.");
  fx(G, { k: "win", p: G.winners[0] });
}

// ---------------------------------------------------------------------
// Ablauf
// ---------------------------------------------------------------------
/** Hand auffüllen; Plättchen, die nirgends passen, fliegen raus (oder zurück in den Stapel) */
function refill(G, pi) {
  const p = G.players[pi], R = G.rules;
  let guard = 0;
  // unpassende Plättchen auf der Hand loswerden
  p.hand = p.hand.filter(id => { if (canPlaceAnywhere(G, id)) return true; discard(G, id); return false; });
  while (p.hand.length < R.handSize && G.deck.length && guard++ < 500) {
    const id = G.deck.pop();
    if (canPlaceAnywhere(G, id)) { p.hand.push(id); fx(G, { k: "draw", p: pi }); continue; }
    if (R.unplaceable === "back" && G.deck.some(t => canPlaceAnywhere(G, t))) { G.deck.splice(Math.floor(rnd() * G.deck.length), 0, id); continue; }
    discard(G, id);
  }
}
function discard(G, id) { G.discarded++; log(G, null, "„" + TILES[id].name + "“ passt nirgends und kommt aus dem Spiel."); fx(G, { k: "discard", t: id }); }

function nextTurn(G) {
  const n = G.players.length;
  if (G.rules.endScore && G.players.some(p => p.score >= G.rules.endScore)) { finalScoring(G); return; }
  for (let k = 1; k <= n; k++) {
    const pi = (G.cur + k) % n;
    refill(G, pi);
    if (G.players[pi].hand.length) {
      G.cur = pi; G.phase = "place"; G.last = null; G.turn++;
      fx(G, { k: "turn", p: pi });
      return;
    }
  }
  finalScoring(G);
}

export function act(G, a) {
  if (G.phase === "over") return "Das Spiel ist vorbei.";
  G.fx = [];
  const fn = ACTIONS[a.type];
  if (!fn) return "Unbekannte Aktion";
  return fn(G, a) || null;
}
const ACTIONS = {
  place(G, { t, x, y, r }) {
    if (G.phase !== "place") return "Jetzt wird kein Plättchen gelegt.";
    const p = G.players[G.cur];
    const hi = t == null ? 0 : p.hand.indexOf(t);
    if (hi < 0) return "Dieses Plättchen hast du nicht.";
    const id = p.hand[hi];
    if (!fits(G, id, x, y, r)) return "Das Plättchen passt hier nicht.";
    p.hand.splice(hi, 1);
    placeTile(G, id, x, y, r);
    G.phase = "meeple";
    fx(G, { k: "place", x, y, p: G.cur });
    if (!meepleSpots(G).length) return ACTIONS.meeple(G, { fi: null, auto: true });
  },
  meeple(G, { fi, auto }) {
    if (G.phase !== "meeple") return "Jetzt wird kein Gefolgsmann gesetzt.";
    const p = G.players[G.cur];
    if (fi != null) {
      if (!meepleSpots(G).includes(fi)) return "Dort darf kein Gefolgsmann hin.";
      const t = tileAt(G, G.last.x, G.last.y), root = G.groups[find(G, t.g[fi])];
      root.m[G.cur] = (root.m[G.cur] || 0) + 1;
      p.meeples--;
      G.meeples.push({ p: G.cur, x: G.last.x, y: G.last.y, fi });
      const kind = rot(t.t, t.r).feats[fi].k;
      fx(G, { k: "meeple", p: G.cur, x: G.last.x, y: G.last.y, fi });
      log(G, G.cur, p.name + " setzt einen " + ROLE_NAME[kind] + ".");
    } else if (!auto) log(G, G.cur, p.name + " legt ein Plättchen.");
    scoreCompleted(G);
    nextTurn(G);
  }
};

/** Für die Anzeige: Zwischenstand inkl. Schlusswertung, wenn das Spiel jetzt enden würde */
export function projected(G) {
  const C = JSON.parse(JSON.stringify(G));
  C.fx = []; C.log = [];
  finalScoring(C);
  return C.players.map(p => p.score);
}

// =====================================================================
// Bots
// =====================================================================
/** Vorschau: wie sähen die Gebiete aus, wenn `id` bei (x,y,r) läge? (ohne den Spielstand zu ändern) */
function preview(G, id, x, y, r) {
  const rt = rot(id, r), k = key(x, y);
  const info = rt.feats.map(f => ({ k: f.k, roots: new Set(), conns: 0, f }));
  for (let s = 0; s < 4; s++) {
    const nt = tileAt(G, x + DX[s], y + DY[s]);
    if (!nt) continue;
    const o = (s + 2) % 4, nr = rot(nt.t, nt.r);
    if (rt.sideFeat[s] >= 0) { const I = info[rt.sideFeat[s]]; I.roots.add(find(G, nt.g[nr.sideFeat[o]])); I.conns++; }
    if (rt.edge[s] !== "C") {
      info[rt.slotFeat[2 * s]].roots.add(find(G, nt.g[nr.slotFeat[2 * o + 1]]));
      info[rt.slotFeat[2 * s + 1]].roots.add(find(G, nt.g[nr.slotFeat[2 * o]]));
    }
  }
  for (const I of info) {
    const roots = [...I.roots].map(rid => G.groups[rid]);
    const tiles = new Set([k]);
    I.m = {};
    for (const g of roots) { for (const t of g.tiles) tiles.add(t); for (const [p, n] of Object.entries(g.m)) I.m[p] = (I.m[p] || 0) + n; }
    I.tiles = tiles.size;
    if (I.k === "city" || I.k === "road") {
      I.open = roots.reduce((s, g) => s + g.open, 0) + I.f.sides.length - 2 * I.conns;
      I.pen = roots.reduce((s, g) => s + (g.pen || 0), 0) + (I.f.p || 0);
    }
    if (I.k === "field") {
      const cs = new Set();
      for (const g of roots) for (const c of g.cities) cs.add(find(G, c));
      I.cityRoots = cs; I.ownCities = I.f.cities.length;
    }
  }
  return info;
}
function pointsOf(G, I, complete) {
  const R = G.rules;
  if (I.k === "city") return complete ? (R.smallCity && I.tiles <= 2 ? I.tiles : I.tiles * R.cityTile) + I.pen * R.cityPennant : I.tiles * R.cityIncTile + I.pen * R.cityIncPennant;
  if (I.k === "road") return I.tiles * (complete ? R.roadTile : R.roadIncTile);
  return 0;
}
/** Wert eines Gebiets (Stadt/Straße) für pi: eigener Anteil minus Anteil der Gegner */
function areaValue(G, pi, A, progress) {
  const max = Math.max(0, ...Object.values(A.m));
  if (!max) return 0;
  const mineN = A.m[pi] || 0, mine = mineN === max;
  const opp = Object.entries(A.m).filter(([p, n]) => +p !== pi && n === max).length;
  let val;
  if (A.open === 0) val = pointsOf(G, A, true);
  else {
    const chance = 1 / (1 + 0.45 * A.open) * (1 - progress * 0.6);
    val = pointsOf(G, A, false) + (pointsOf(G, A, true) - pointsOf(G, A, false)) * chance;
  }
  return (mine ? val : 0) - (opp ? val * 0.75 * opp : 0);
}
/** Bewertung eines Zugs aus Sicht von pi (Zuwachs gegenüber vorher) */
function evalMove(G, pi, info, id, x, y, r, fi, progress) {
  const R = G.rules, me = G.players[pi];
  let v = 0;
  const meepleLeft = me.meeples - (fi != null ? 1 : 0);
  info.forEach((I, i) => {
    if (I.k !== "city" && I.k !== "road") return;
    const after = { k: I.k, tiles: I.tiles, open: I.open, pen: I.pen, m: { ...I.m } };
    if (fi === i) after.m[pi] = (after.m[pi] || 0) + 1;
    let before = 0;
    for (const rid of I.roots) { const g = G.groups[rid]; before += areaValue(G, pi, { k: g.k, tiles: g.tiles.length, open: g.open, pen: g.pen || 0, m: g.m }, progress); }
    v += areaValue(G, pi, after, progress) - before;
    if (after.open === 0 && (after.m[pi] || 0) > 0) v += 0.8 * (after.m[pi] || 0);   // Gefolgsleute kommen zurück
  });
  // Klöster ringsum
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
    if (!dx && !dy) continue;
    const nt = tileAt(G, x + dx, y + dy);
    if (!nt || !TILES[nt.t].mon) continue;
    const fiM = rot(nt.t, nt.r).feats.findIndex(f => f.k === "mon");
    const g = G.groups[find(G, nt.g[fiM])];
    if (g.done) continue;
    const own = owners(g);
    const n = monNeighbors(G, x + dx, y + dy) + 1;
    const gain = n === 8 ? 3 : 1;
    if (own.includes(pi)) v += gain; else if (own.length) v -= gain * 0.7;
  }
  if (fi != null) {
    const I = info[fi];
    if (I.k === "mon") { const n = monNeighbors(G, x, y); v += 1 + n + (R.monastery - 1 - n) * (0.8 - progress * 0.5); }
    if (I.k === "field") {
      let done = 0, open = 0;
      for (const c of I.cityRoots) G.groups[c].done ? done++ : open++;
      open += I.ownCities;
      v += (done + open * 0.55) * R.farmerCity * (0.3 + progress * 0.9) - 3 * (1 - progress);
    }
    const complete = I.open === 0 && (I.k === "city" || I.k === "road");
    if (!complete) v -= 1.2 + Math.max(0, 3 - meepleLeft) * 1.4 + (progress > 0.85 ? 0 : 0.6);
  }
  return v;
}
/** Bester Zug eines Bots: { place: {t,x,y,r}, fi } */
export function botMove(G, pi = G.cur) {
  const p = G.players[pi];
  const total = deckSize(G.rules) || 1;
  const progress = Math.min(1, 1 - G.deck.length / total);
  let best = null, bv = -Infinity;
  for (const id of new Set(p.hand)) {
    for (const pl of placements(G, id)) {
      const rt = rot(id, pl.r);
      const info = preview(G, id, pl.x, pl.y, pl.r);
      const opts = [null];
      if (p.meeples > 0) rt.feats.forEach((f, i) => { if ((f.k !== "field" || G.rules.farmers) && !Object.values(info[i].m).some(n => n > 0)) opts.push(i); });
      for (const fi of opts) {
        let v = evalMove(G, pi, info, id, pl.x, pl.y, pl.r, fi, progress);
        if (p.level === "easy") v = v * (0.4 + Math.random()) + Math.random() * 4;
        else v += Math.random() * 0.05;
        if (v > bv) { bv = v; best = { place: { t: id, x: pl.x, y: pl.y, r: pl.r }, fi }; }
      }
    }
  }
  return best;
}
/** Nächste Bot-Aktion */
export function botAction(G, pi = G.cur) {
  if (G.phase === "place") {
    const m = botMove(G, pi);
    if (!m) return null;
    Object.defineProperty(G, "_botPlan", { value: m, enumerable: false, configurable: true, writable: true });   // nicht im JSON
    return { type: "place", ...m.place };
  }
  if (G.phase === "meeple") {
    const plan = G._botPlan; delete G._botPlan;
    let fi = plan && plan.fi;
    if (fi != null && !meepleSpots(G, pi).includes(fi)) fi = null;
    return { type: "meeple", fi };
  }
  return null;
}
