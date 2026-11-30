// =====================================================================
// Zug um Zug Europa – Regeln, Wertung und Bots (ohne Oberfläche). Spielstand ist reines JSON.
// =====================================================================
import { rulesFor, setBotRules, reviveBot, changeRules as changeRulesBase } from "./rules-split.js?v=1";
import * as ST from "./zug-stats.js?v=1";
import { getMap, nodesOf, placeName, CARD_COLORS, COLOR_NAME, PAX_COLORS, PAX_NAME } from "./zug-maps.js?v=3";
export { MAPS, MAP_LIST, getMap, ticketName, placeName, nodesOf, PAX_COLORS, PAX_NAME, PAX_HEX } from "./zug-maps.js?v=3";
const md = G => getMap(G.map);

export const PLAYER_COLORS = [
  { name: "Rot", c: "#d8352a" }, { name: "Blau", c: "#2367c9" }, { name: "Grün", c: "#2e9a44" },
  { name: "Gelb", c: "#f0c419" }, { name: "Schwarz", c: "#3a3a40" }
];
export const DEFAULT_RULES = {
  trains: 45, stations: 3, stationPts: 4, startCards: 4,
  colorCards: 12, locoCards: 14, faceUp: 5,
  startLong: 1, startShort: 3, startKeep: 2, drawTickets: 3, keepTickets: 1,
  longest: 10,
  routePts: { 1: 1, 2: 2, 3: 4, 4: 7, 5: 10, 6: 15, 7: 18, 8: 21 },
  tunnels: true, tunnelReveal: 3, ferries: true,
  doubleMin: 4,               // ab so vielen Spielern sind beide Gleise einer Doppelstrecke nutzbar
  locoFaceTwo: true,          // offene Lok zählt wie zwei Karten
  threeLocos: true,           // drei offene Loks → Auslage neu
  endTrains: 2,               // Schlussrunde, sobald jemand höchstens so viele Waggons hat
  ticketSet: "all",           // all | short (ohne lange Ziele)
  locoUse: "all",             // all | tunnels | tunnelsFerries – wo Loks als Joker gelten
  globetrotter: 0,            // Bonus für die meisten erfüllten Ziele (0 = aus)
  grandTour: false,           // Große Rundreise (Indien): zwei getrennte Wege je Ziel
  startReturn: "bottom",      // bottom | box – zurückgegebene Startziele
  ticketMix: false,           // Deutschland: kurze und lange Ziele frei mischen (Stapel bleiben im Spiel)
  passengers: false,          // Deutschland: Fahrgäste einsammeln, Mehrheiten werten
  paxFirst: 20, paxSecond: 10 // Punkte je Farbe für die meisten / zweitmeisten Fahrgäste
};

export const RULE_PRESETS = [
  { id: "original", name: "Original", desc: "Die Regeln von Zug um Zug Europa: Tunnel, Fähren, Bahnhöfe und der Europa-Express.", rules: {} },
  { id: "einsteiger", name: "Einsteiger", desc: "Ohne Tunnel-Risiko, ohne Fähren-Loks und ohne Bahnhöfe – wie das klassische Zug um Zug.", rules: { tunnels: false, ferries: false, stations: 0 } },
  { id: "kurz", name: "Kurz", desc: "Nur 30 Waggons je Spieler – schnelle Partie.", rules: { trains: 30 } },
  { id: "ziele", name: "Viele Ziele", desc: "Zum Start 2 lange und 4 normale Ziele, mindestens 3 behalten.", rules: { startLong: 2, startShort: 4, startKeep: 3 } },
  { id: "doppel", name: "Alle Doppelstrecken", desc: "Beide Gleise jeder Doppelstrecke sind immer nutzbar, auch zu zweit oder dritt.", rules: { doubleMin: 2 } }
];
const clampInt = (v, lo, hi, d) => { v = Math.round(Number(v)); return Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d; };
/** Regeln, die für Menschen und Bots getrennt eingestellt werden können */
export const SPLIT_RULES = ["trains", "stations", "stationPts", "startCards", "startLong", "startShort", "startKeep", "drawTickets", "keepTickets", "longest", "routePts", "tunnelReveal", "locoFaceTwo", "locoUse", "endTrains", "globetrotter", "paxFirst", "paxSecond"];
/** Regeln, die nur beim Spielstart wirken */
export const SETUP_RULES = ["trains", "stations", "startCards", "startLong", "startShort", "startKeep", "colorCards", "locoCards", "ticketSet", "startReturn", "ticketMix", "passengers"];
export const rulesOf = (G, p) => rulesFor(G, p);
/** Regeln im laufenden Spiel ändern */
export function changeRules(G, rules, bot, note) {
  G.fx = [];
  const ch = changeRulesBase(G, rules, bot, { split: SPLIT_RULES, locked: SETUP_RULES, normalize: normalizeRules });
  if (ch.length) { refillFace(G); log(G, null, "Die Regeln wurden geändert" + (note ? ": " + note : "") + "."); fx(G, { k: "rules" }); }
  return ch;
}
export function normalizeRules(r) {
  r = r || {};
  const d = DEFAULT_RULES, o = { ...d, ...r };
  o.trains = clampInt(o.trains, 10, 80, 45);
  o.stations = clampInt(o.stations, 0, 6, 3);
  o.stationPts = clampInt(o.stationPts, 0, 20, 4);
  o.startCards = clampInt(o.startCards, 0, 10, 4);
  o.colorCards = clampInt(o.colorCards, 4, 30, 12);
  o.locoCards = clampInt(o.locoCards, 0, 40, 14);
  o.faceUp = clampInt(o.faceUp, 3, 7, 5);
  o.startLong = clampInt(o.startLong, 0, 3, 1);
  o.startShort = clampInt(o.startShort, 0, 8, 3);
  o.startKeep = clampInt(o.startKeep, 0, o.startLong + o.startShort, Math.min(2, o.startLong + o.startShort));
  o.drawTickets = clampInt(o.drawTickets, 1, 6, 3);
  o.keepTickets = clampInt(o.keepTickets, 1, o.drawTickets, 1);
  o.longest = clampInt(o.longest, 0, 50, 10);
  o.routePts = Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8].map(n => [n, clampInt((r.routePts || {})[n] ?? d.routePts[n], 0, 60, d.routePts[n])]));
  o.tunnels = o.tunnels !== false; o.ferries = o.ferries !== false;
  o.tunnelReveal = clampInt(o.tunnelReveal, 1, 5, 3);
  o.doubleMin = clampInt(o.doubleMin, 2, 6, 4);
  o.locoFaceTwo = o.locoFaceTwo !== false; o.threeLocos = o.threeLocos !== false;
  o.endTrains = clampInt(o.endTrains, 0, 10, 2);
  o.ticketSet = o.ticketSet === "short" ? "short" : "all";
  o.locoUse = ["tunnels", "tunnelsFerries"].includes(o.locoUse) ? o.locoUse : "all";
  o.globetrotter = clampInt(o.globetrotter, 0, 50, 0);
  o.grandTour = !!o.grandTour;
  o.startReturn = o.startReturn === "box" ? "box" : "bottom";
  o.ticketMix = !!o.ticketMix; o.passengers = !!o.passengers;
  o.paxFirst = clampInt(o.paxFirst, 0, 60, 20); o.paxSecond = clampInt(o.paxSecond, 0, 60, 10);
  if (o.ticketSet === "short") o.startLong = 0;
  return o;
}

// ---------------------------------------------------------------------
// Hilfen
// ---------------------------------------------------------------------
const rnd = Math.random;
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const emptyHand = () => Object.fromEntries([...CARD_COLORS, "loco"].map(c => [c, 0]));
export const handCount = h => Object.values(h).reduce((s, n) => s + n, 0);
export const cityName = (G, id) => placeName(md(G), id);
export const ticketById = (G, id) => md(G).ticketById[id];
/** Regeln einer Karte: Grundregeln + Original-Regeln der Karte + Vorlage/eigene Änderungen */
export const mapRules = (mapId, extra) => normalizeRules({ ...getMap(mapId).rules, ...(extra || {}) });
const pname = (G, p) => G.players[p].name;
const DU_VERB = { baut: "baust", "behält": "behältst", nimmt: "nimmst", hat: "hast", will: "willst", verzichtet: "verzichtest", kann: "kannst", zieht: "ziehst", beginnt: "beginnst", gewinnt: "gewinnst", ist: "bist" };
/** Wer im Spiel „Du“ heißt, wird auch so angesprochen */
export const duText = t => t.replace(/(^|[.!:] )Du ([A-Za-zäöüß]+)/g, (m, a, v) => a + "Du " + (DU_VERB[v] || v));
function log(G, p, text) { text = duText(text); G.log.push({ p, text, t: G.turn }); if (G.log.length > 250) G.log.splice(0, G.log.length - 250); }
function fx(G, e) { (G.fx || (G.fx = [])).push(e); }

// ---------------------------------------------------------------------
// Neues Spiel
// ---------------------------------------------------------------------
export function newGame({ rules, bot = null, players, start, map }) {
  const R = normalizeRules(rules), M = getMap(map);
  const n = players.length;
  const deck = [];
  for (const c of CARD_COLORS) for (let i = 0; i < R.colorCards; i++) deck.push(c);
  for (let i = 0; i < R.locoCards; i++) deck.push("loco");
  const G = {
    v: 1, map: M.id, rules: R,
    players: players.map((p, i) => ({
      name: p.name || "Spieler " + (i + 1), color: p.color || PLAYER_COLORS[i % 5].c, bot: !!p.bot, level: p.level || "normal",
      trains: 0, stations: 0, hand: emptyHand(), tickets: [], score: 0, done: [],
      pax: Object.fromEntries(PAX_COLORS.map(c => [c, 0]))
    })),
    deck: shuffle(deck), discard: [], face: [],
    tdeck: shuffle(M.tickets.map(t => t.id)), ldeck: R.ticketSet === "all" ? shuffle(M.longTickets.map(t => t.id)) : [],
    owner: {}, stationAt: {}, offer: [], tunnel: null, lastRound: null,
    cur: Number.isInteger(start) && start >= 0 && start < n ? start : Math.floor(rnd() * n),
    phase: "setup", setupQ: [], who: null, drawn: 0,
    turn: 0, log: [], fx: [], started: Date.now()
  };
  setBotRules(G, bot, SPLIT_RULES, normalizeRules);
  G.players.forEach((P, p) => { const Rp = rulesFor(G, p); P.trains = Rp.trains; P.stations = Rp.stations; });
  refillFace(G);
  if (R.passengers && M.pax) {   // Fahrgäste aus dem Beutel auf die Städte verteilen
    const bag = shuffle(PAX_COLORS.flatMap(c => Array(10).fill(c)));
    G.pax = {};
    for (const [cid, k] of Object.entries(M.pax)) { const list = bag.splice(0, k); if (list.length) G.pax[cid] = list; }
    G.paxPick = [];
  }
  for (let k = 0; k < n; k++) {
    const p = G.players[(G.cur + k) % n], Rp = rulesFor(G, (G.cur + k) % n);
    for (let i = 0; i < Rp.startCards; i++) { const c = drawCard(G); if (c) p.hand[c]++; }
  }
  for (let k = 0; k < n; k++) G.setupQ.push((G.cur + k) % n);
  log(G, null, "Neues Spiel. Jeder wählt zuerst seine Ziele.");
  nextSetup(G);
  return G;
}
function nextSetup(G) {
  const R = G.rules;
  if (!G.setupQ.length) {
    if (R.ticketMix) { shuffle(G.tdeck); shuffle(G.ldeck); }   // beide Stapel neu mischen
    else G.ldeck = [];   // übrige lange Ziele kommen zurück in die Schachtel
    G.phase = "turn"; G.who = G.cur; G.turn = 1; G.drawn = 0;
    log(G, G.cur, pname(G, G.cur) + " beginnt.");
    fx(G, { k: "turn", p: G.cur });
    return;
  }
  const p = G.setupQ[0];
  G.who = p;
  G.offer = [];
  G.phase = "setup";
  if (R.ticketMix) { G.needMix = true; return; }   // erst ansagen, wie viele lange Ziele
  const Rp = rulesFor(G, p);
  for (let i = 0; i < Rp.startLong && G.ldeck.length; i++) G.offer.push(G.ldeck.pop());
  for (let i = 0; i < Rp.startShort && G.tdeck.length; i++) G.offer.push(G.tdeck.pop());
  G.phase = "setup";
}

// ---------------------------------------------------------------------
// Karten
// ---------------------------------------------------------------------
function drawCard(G) {
  if (!G.deck.length && G.discard.length) { G.deck = shuffle(G.discard); G.discard = []; fx(G, { k: "shuffle" }); }
  return G.deck.pop() || null;
}
function refillFace(G) {
  const R = G.rules;
  for (let guard = 0; guard < 8; guard++) {
    while (G.face.length < R.faceUp) { const c = drawCard(G); if (!c) break; G.face.push(c); }
    if (!R.threeLocos || G.face.filter(c => c === "loco").length < 3) return;
    // drei Loks offen: Auslage abwerfen und neu – aber nur, wenn genug andere Karten da sind
    const others = G.deck.filter(c => c !== "loco").length + G.discard.filter(c => c !== "loco").length;
    if (others < 3) return;
    G.discard.push(...G.face); G.face = [];
    fx(G, { k: "facereset" });
    log(G, null, "Drei Loks in der Auslage – sie wird neu gelegt.");
  }
}
/** Mögliche Anzahl langer Ziele beim Ziehen: { n, min, max } */
export function mixRange(G) {
  const R = rulesFor(G, G.who != null ? G.who : G.cur), want = G.phase === "setup" ? R.startLong + R.startShort : R.drawTickets;
  const n = Math.min(want, G.tdeck.length + G.ldeck.length);
  return { n, min: Math.max(0, n - G.tdeck.length), max: Math.min(n, G.ldeck.length) };
}
function drawMix(G, long) {
  const { n, min, max } = mixRange(G), k = Math.max(min, Math.min(max, long | 0));
  G.offer = [];
  for (let i = 0; i < k; i++) G.offer.push(G.ldeck.pop());
  for (let i = k; i < n; i++) G.offer.push(G.tdeck.pop());
  return k;
}
export const canDrawCard = G => G.deck.length + G.discard.length > 0 || G.face.length > 0;

// ---------------------------------------------------------------------
// Strecken
// ---------------------------------------------------------------------
/** Darf p diese Strecke bauen? Liefert Fehlermeldung oder null */
export function routeBlocked(G, p, r) {
  if (G.owner[r.id] != null) return "Diese Strecke ist schon belegt.";
  if (r.pair) {
    const ids = md(G).pairs[r.pair], sib = ids.filter(id => id !== r.id).map(id => G.owner[id]), word = ids.length > 2 ? "Dreifachstrecke" : "Doppelstrecke";
    if (sib.includes(p)) return "Von einer " + word + " darfst du nur ein Gleis bauen.";
    if (sib.some(o => o != null) && G.players.length < G.rules.doubleMin) return "Bei " + G.players.length + " Spielern ist nur ein Gleis der " + word + " nutzbar.";
  }
  if (G.players[p].trains < r.len) return "Du hast nicht mehr genug Waggons.";
  return null;
}
/** Mögliche Bezahlungen [{color, n, locos}] für eine Strecke */
/** Dürfen auf dieser Strecke Loks als Joker eingesetzt werden? */
export const locoOK = (G, r, p = G.cur) => { const u = rulesFor(G, p).locoUse; return u === "all" || r.tunnel || (u === "tunnelsFerries" && r.ferry > 0); };
export function payOptions(G, p, r) {
  const h = G.players[p].hand, R = G.rules, out = [];
  const minL = R.ferries ? r.ferry : 0;
  const maxL = locoOK(G, r, p) ? Math.min(h.loco, r.len) : Math.min(h.loco, minL);
  const colors = r.color === "gray" ? CARD_COLORS : [r.color];
  for (const c of colors) {
    for (let l = minL; l <= maxL; l++) {
      const n = r.len - l;
      if (n <= h[c]) out.push({ color: c, n, locos: l });
    }
  }
  if (maxL >= r.len && !out.some(o => o.n === 0)) out.push({ color: r.color === "gray" ? "loco" : r.color, n: 0, locos: r.len });
  return out;
}
/** Vorschlag: möglichst wenige Loks, sonst die Farbe, von der am meisten übrig bleibt */
export function bestPay(G, p, r, prefer) {
  const opts = payOptions(G, p, r);
  if (!opts.length) return null;
  const h = G.players[p].hand;
  opts.sort((a, b) => a.locos - b.locos || (prefer && prefer[a.color] || 0) - (prefer && prefer[b.color] || 0) || (h[b.color] - b.n) - (h[a.color] - a.n));
  return opts[0];
}
export const routePoints = (G, r, p = G.cur) => rulesFor(G, p).routePts[r.len] ?? r.len;

// ---------------------------------------------------------------------
// Ziele, Netze, Wertung
// ---------------------------------------------------------------------
function uf() { const par = {}; const f = x => { while (par[x] && par[x] !== x) { par[x] = par[par[x]] || par[x]; x = par[x]; } return x; }; return { f, u: (a, b) => { a = f(a); b = f(b); if (a !== b) par[a] = b; } }; }
const ownRoutes = (G, p) => md(G).routes.filter(r => G.owner[r.id] === p);
/** Netz aus Strecken: Grenzpunkte sind Sackgassen – Strecken in dasselbe Land verbinden nichts miteinander.
 *  Liefert { U, ends: { Land: [Stadt, …] } } */
function network(M, routes) {
  const U = uf(), ends = {};
  for (const r of routes) {
    const ea = M.cities[r.a].exit, eb = M.cities[r.b].exit;
    if (!ea && !eb) U.u(r.a, r.b);
    else if (ea && !eb) (ends[ea] = ends[ea] || []).push(r.b);
    else if (eb && !ea) (ends[eb] = ends[eb] || []).push(r.a);
  }
  return { U, ends };
}
/** Netzteile, die einen Zielpunkt erreichen (Stadt oder "@Land") */
const compsOf = (N, x) => x[0] === "@" ? (N.ends[x.slice(1)] || []).map(c => N.U.f(c)) : [N.U.f(x)];
/** Ergebnis einer Zielkarte im Netz N: { done, pts (mit Vorzeichen), via } */
function ticketResult(M, N, t) {
  if (!t.country) { const ok = N.U.f(t.a) === N.U.f(t.b); return { done: ok, pts: ok ? t.pts : -t.pts }; }
  const A = new Set(compsOf(N, t.a));
  let best = null;
  for (const alt of t.alts) if (compsOf(N, alt.c).some(c => A.has(c)) && (!best || alt.pts > best.pts)) best = alt;
  return best ? { done: true, pts: best.pts, via: best.c } : { done: false, pts: -t.min };
}
/** Welche Ziele sind erfüllt? Bahnhöfe dürfen je eine fremde Strecke an ihrer Stadt mitnutzen (beste Wahl). */
export function ticketStatus(G, p) {
  const M = md(G), own = ownRoutes(G, p);
  const tickets = G.players[p].tickets.map(id => M.ticketById[id]);
  const st = Object.entries(G.stationAt).filter(([, o]) => o === p).map(([c]) => c);
  const choices = st.map(c => [null, ...M.routes.filter(r => (r.a === c || r.b === c) && G.owner[r.id] != null && G.owner[r.id] !== p)]);
  let best = null, bestScore = -Infinity;
  const evalSet = borrowed => {
    const N = network(M, [...own, ...borrowed.filter(Boolean)]);
    const res = tickets.map(t => ticketResult(M, N, t));
    const sc = res.reduce((s, x) => s + x.pts, 0);
    if (sc > bestScore) { bestScore = sc; best = { done: res.map(x => x.done), val: res.map(x => x.pts), via: res.map(x => x.via || null), borrowed: borrowed.filter(Boolean).map(r => r.id) }; }
  };
  const rec = (i, acc) => { if (i === choices.length) return evalSet(acc); for (const c of choices[i]) rec(i + 1, [...acc, c]); };
  rec(0, []);
  return { tickets, done: best.done, val: best.val, via: best.via, borrowed: best.borrowed, points: bestScore };
}
/** Zwei Wege ohne gemeinsame Strecke zwischen a und b? (Große Rundreise) */
function twoPaths(routes, a, b) {
  if (a === b) return false;
  const adj = {};
  for (const r of routes) { (adj[r.a] = adj[r.a] || []).push(r); (adj[r.b] = adj[r.b] || []).push(r); }
  const flow = {};   // Fluss je Strecke in Richtung a→b der Strecke (−1 … 1)
  for (let k = 0; k < 2; k++) {
    const prev = { [a]: null }, q = [a];
    while (q.length && !(b in prev)) {
      const u = q.shift();
      for (const r of adj[u] || []) {
        const v = r.a === u ? r.b : r.a, dir = r.a === u ? 1 : -1;
        if (v in prev || 1 - dir * (flow[r.id] || 0) <= 0) continue;
        prev[v] = [u, r, dir]; q.push(v);
      }
    }
    if (!(b in prev)) return false;
    for (let v = b; prev[v]; v = prev[v][0]) { const [, r, dir] = prev[v]; flow[r.id] = (flow[r.id] || 0) + dir; }
  }
  return true;
}
export const GRAND_TOUR = [0, 5, 10, 20, 30, 40];
/** Längste zusammenhängende Strecke (jede Strecke nur einmal) */
export function longestPath(G, p) {
  const own = ownRoutes(G, p);
  const adj = {};
  for (const r of own) { (adj[r.a] = adj[r.a] || []).push(r); (adj[r.b] = adj[r.b] || []).push(r); }
  let best = 0, bestPath = [];
  const used = new Set();
  const M = md(G);
  const dfs = (c, len, path) => {
    if (len > best) { best = len; bestPath = path.slice(); }
    if (path.length && M.cities[c].exit) return;   // durch ein Nachbarland geht es nicht weiter
    for (const r of adj[c] || []) {
      if (used.has(r.id)) continue;
      used.add(r.id); path.push(r.id);
      dfs(r.a === c ? r.b : r.a, len + r.len, path);
      path.pop(); used.delete(r.id);
    }
  };
  for (const c of Object.keys(adj)) dfs(c, 0, []);
  return { len: best, path: bestPath };
}
/** Punkte eines Spielers in einer Farbe bei den Mengen counts (Mehrheiten) */
function paxRank(counts, i, first, second) {
  const max = Math.max(...counts);
  if (max <= 0 || counts[i] <= 0) return 0;
  if (counts[i] === max) return first;
  if (counts.filter(c => c === max).length > 1) return 0;   // geteilter erster Platz: kein zweiter
  const sec = Math.max(...counts.filter(c => c < max));
  return counts[i] === sec ? second : 0;
}
/** Fahrgast-Wertung jetzt: { pts: [je Spieler], detail: [{Farbe: Punkte}], n: [Anzahl] } */
export function paxScores(G) {
  const R = G.rules, n = G.players.length;
  const out = { pts: Array(n).fill(0), detail: G.players.map(() => ({})), n: G.players.map(P => PAX_COLORS.reduce((s, c) => s + ((P.pax || {})[c] || 0), 0)) };
  if (!R.passengers || !G.pax) return out;
  for (const c of PAX_COLORS) {
    const counts = G.players.map(P => (P.pax || {})[c] || 0);
    counts.forEach((_, i) => { const Ri = rulesFor(G, i), v = paxRank(counts, i, Ri.paxFirst, Ri.paxSecond); if (v) { out.pts[i] += v; out.detail[i][c] = v; } });
  }
  return out;
}
function finalScoring(G) {
  const R = G.rules;
  G.phase = "over"; G.who = null;
  const res = G.players.map((P, p) => {
    const ts = ticketStatus(G, p);
    const plus = ts.val.reduce((s, v) => s + (v > 0 ? v : 0), 0);
    const minus = ts.val.reduce((s, v) => s + (v < 0 ? -v : 0), 0);
    const lp = longestPath(G, p);
    let tourN = 0;
    if (R.grandTour) { const own = ownRoutes(G, p); ts.tickets.forEach((t, i) => { if (ts.done[i] && !t.country && twoPaths(own, t.a, t.b)) tourN++; }); }
    return { p, routes: P.score, plus, minus, longest: lp.len, path: lp.path, stations: P.stations * rulesFor(G, p).stationPts, borrowed: ts.borrowed, done: ts.done, val: ts.val, via: ts.via,
      nDone: ts.done.filter(Boolean).length, tourN, tour: GRAND_TOUR[Math.min(5, tourN)] };
  });
  const PX = paxScores(G);
  const maxL = Math.max(0, ...res.map(r => r.longest));
  const maxD = Math.max(0, ...res.map(r => r.nDone));
  for (const r of res) {
    const Rp = rulesFor(G, r.p);
    r.express = Rp.longest && maxL > 0 && r.longest === maxL ? Rp.longest : 0;
    r.globe = Rp.globetrotter && maxD > 0 && r.nDone === maxD ? Rp.globetrotter : 0;
    const P = G.players[r.p];
    r.pax = PX.pts[r.p]; r.paxN = PX.n[r.p];
    P.final = { routes: r.routes, plus: r.plus, minus: r.minus, express: r.express, stations: r.stations, globe: r.globe, tour: r.tour, tourN: r.tourN,
      pax: r.pax, paxDetail: PX.detail[r.p], longest: r.longest, path: r.path, borrowed: r.borrowed, done: r.done, val: r.val, via: r.via };
    P.score = r.routes + r.plus - r.minus + r.express + r.stations + r.globe + r.tour + r.pax;
    fx(G, { k: "final", p: r.p, ...P.final });
  }
  const best = Math.max(...G.players.map(P => P.score));
  // Gleichstand: mehr erfüllte Ziele, dann längste Strecke
  let win = G.players.map((P, i) => i).filter(i => G.players[i].score === best);
  if (win.length > 1) { const m = Math.max(...win.map(i => res[i].nDone)); win = win.filter(i => res[i].nDone === m); }
  if (win.length > 1 && R.passengers) { const m = Math.max(...win.map(i => res[i].paxN)); win = win.filter(i => res[i].paxN === m); }
  if (win.length > 1) { const m = Math.max(...win.map(i => res[i].longest)); win = win.filter(i => res[i].longest === m); }
  G.winners = win;
  G.ended = Date.now();
  log(G, win[0], "Spielende! " + win.map(i => pname(G, i)).join(" & ") + " gewinnt mit " + best + " Punkten.");
  fx(G, { k: "win", p: win[0] });
}
/** Zwischenstand, als würde jetzt gewertet (ohne Europa-Express) */
export function projected(G, p) {
  const P = G.players[p], ts = ticketStatus(G, p);
  return P.score + ts.points + P.stations * rulesFor(G, p).stationPts + paxScores(G).pts[p];
}

// ---------------------------------------------------------------------
// Ablauf
// ---------------------------------------------------------------------
function endTurn(G) {
  const n = G.players.length, P = G.players[G.cur];
  G.drawn = 0; G.tunnel = null; G.offer = []; G.paxPick = G.pax ? [] : undefined;
  checkTickets(G, G.cur);
  if (G.lastRound) {
    G.lastRound.left--;
    if (G.lastRound.left <= 0) { finalScoring(G); return; }
  } else if (P.trains <= rulesFor(G, G.cur).endTrains) {
    G.lastRound = { by: G.cur, left: n };
    log(G, G.cur, pname(G, G.cur) + " hat nur noch " + P.trains + (P.trains === 1 ? " Waggon" : " Waggons") + " – jeder hat noch einen Zug.");
    fx(G, { k: "lastround", p: G.cur });
  }
  G.cur = (G.cur + 1) % n; G.who = G.cur; G.phase = "turn"; G.turn++;
  fx(G, { k: "turn", p: G.cur });
}
/** Neu erfüllte Ziele melden */
function checkTickets(G, p) {
  const P = G.players[p], ts = ticketStatus(G, p);
  P.done = P.done || [];
  ts.tickets.forEach((t, i) => {
    if (ts.done[i] && !P.done.includes(t.id)) { P.done.push(t.id); fx(G, { k: "ticketdone", p, t: t.id }); }
    if (!ts.done[i] && P.done.includes(t.id)) P.done = P.done.filter(x => x !== t.id);
  });
}
export function act(G, a) {
  if (G.phase === "over") return "Das Spiel ist vorbei.";
  G.fx = [];
  const fn = ACTIONS[a.type];
  if (!fn) return "Unbekannte Aktion";
  const before = ST.pre(G);
  const err = fn(G, a) || null;
  if (!err) try { ST.tally(G, a, before, STATS_H); } catch (e) { console.warn("Statistik", e); }
  if (!err && a.type !== "pass") G.passes = 0;
  return err;
}
const ACTIONS = {
  keep(G, { ids }) {
    if (G.phase !== "setup" && G.phase !== "tickets") return "Jetzt werden keine Ziele gewählt.";
    if (G.needMix) return "Sag zuerst an, wie viele lange Ziele du ziehst.";
    const R = rulesFor(G, G.who), min = G.phase === "setup" ? R.startKeep : R.keepTickets;
    ids = [...new Set(ids || [])].filter(id => G.offer.includes(id));
    if (ids.length < Math.min(min, G.offer.length)) return "Behalte mindestens " + min + (min === 1 ? " Ziel." : " Ziele.");
    const p = G.who, P = G.players[p];
    P.tickets.push(...ids);
    const back = G.offer.filter(id => !ids.includes(id));
    const toBox = G.phase === "setup" && R.startReturn === "box";
    for (const id of back) {   // unter den Stapel; lange Ziele aus dem Spiel (außer bei freier Mischung)
      if (toBox) continue;
      if (!ticketById(G, id).long) G.tdeck.unshift(id);
      else if (R.ticketMix) G.ldeck.unshift(id);
    }
    G.offer = [];
    fx(G, { k: "keep", p, n: ids.length, back: back.length });
    log(G, p, pname(G, p) + " behält " + ids.length + (ids.length === 1 ? " Ziel." : " Ziele."));
    if (G.phase === "setup") { G.setupQ.shift(); nextSetup(G); return; }
    checkTickets(G, p);
    endTurn(G);
  },
  face(G, { i }) {
    if (G.phase !== "turn" && G.phase !== "draw") return "Jetzt kannst du keine Karte ziehen.";
    const c = G.face[i];
    if (!c) return "Diese Karte gibt es nicht.";
    const R = rulesFor(G, G.cur), P = G.players[G.cur];
    if (c === "loco" && R.locoFaceTwo && G.phase === "draw") return "Eine offene Lok darfst du nur als erste Karte nehmen.";
    G.face.splice(i, 1);
    P.hand[c]++;
    fx(G, { k: "draw", p: G.cur, c, from: "face", i });
    refillFace(G);
    if (c === "loco" && R.locoFaceTwo) { log(G, G.cur, pname(G, G.cur) + " nimmt eine offene Lok."); return endTurn(G); }
    return afterDraw(G, c);
  },
  deck(G) {
    if (G.phase !== "turn" && G.phase !== "draw") return "Jetzt kannst du keine Karte ziehen.";
    const c = drawCard(G);
    if (!c) return "Der Stapel ist leer.";
    G.players[G.cur].hand[c]++;
    fx(G, { k: "draw", p: G.cur, c, from: "deck" });
    return afterDraw(G, null);
  },
  claim(G, { route, color, locos }) {
    if (G.phase !== "turn") return "Jetzt kannst du keine Strecke bauen.";
    const r = md(G).routeById[route], p = G.cur, P = G.players[p], R = G.rules, Rp = rulesFor(G, p);
    if (!r) return "Unbekannte Strecke.";
    const blk = routeBlocked(G, p, r);
    if (blk) return blk;
    locos = locos | 0;
    const n = r.len - locos;
    if (n < 0) return "Zu viele Loks.";
    if (n > 0 && r.color !== "gray" && color !== r.color) return "Diese Strecke braucht " + COLOR_NAME[r.color] + ".";
    if (n > 0 && !CARD_COLORS.includes(color)) return "Wähle eine Farbe.";
    if (locos > (R.ferries ? r.ferry : 0) && !locoOK(G, r, p)) return Rp.locoUse === "tunnels" ? "Loks darfst du nur für Tunnel einsetzen." : "Loks darfst du nur für Tunnel und Fähren einsetzen.";
    if (R.ferries && locos < r.ferry) return "Für diese Fähre brauchst du mindestens " + r.ferry + (r.ferry === 1 ? " Lok." : " Loks.");
    if (P.hand.loco < locos || (n > 0 && P.hand[color] < n)) return "Dafür hast du nicht genug Karten.";
    const pay = { color: n > 0 ? color : (r.color === "gray" ? null : r.color), n, locos };
    if (R.tunnels && r.tunnel) {
      // Tunnel: Karten vom Stapel aufdecken
      const reveal = [];
      for (let i = 0; i < Rp.tunnelReveal; i++) { const c = drawCard(G); if (c) reveal.push(c); }
      G.discard.push(...reveal);
      const extra = reveal.filter(c => c === "loco" || (pay.color && c === pay.color && n > 0)).length;
      fx(G, { k: "tunnel", p, route, reveal, extra });
      if (extra > 0) { G.tunnel = { route, pay, reveal, extra }; G.phase = "tunnel"; log(G, p, pname(G, p) + " will einen Tunnel bauen – " + extra + (extra === 1 ? " Karte" : " Karten") + " mehr nötig."); return; }
    }
    return buildRoute(G, p, r, pay, 0);
  },
  tunnel(G, { pay, locos }) {
    if (G.phase !== "tunnel") return "Kein Tunnel offen.";
    const T = G.tunnel, r = md(G).routeById[T.route], p = G.cur, P = G.players[p];
    if (!pay) {
      log(G, p, pname(G, p) + " verzichtet auf den Tunnel.");
      fx(G, { k: "tunnelno", p, route: T.route });
      return endTurn(G);
    }
    locos = locos | 0;
    const onlyLoco = T.pay.n === 0;
    const n = T.extra - locos;
    if (n < 0 || (onlyLoco && n > 0)) return "So geht die Bezahlung nicht.";
    if (P.hand.loco < T.pay.locos + locos || (n > 0 && P.hand[T.pay.color] < T.pay.n + n)) return "Dafür hast du nicht genug Karten.";
    return buildRoute(G, p, r, { ...T.pay, n: T.pay.n + n, locos: T.pay.locos + locos }, T.extra);
  },
  station(G, { city, color, locos }) {
    if (G.phase !== "turn") return "Jetzt kannst du keinen Bahnhof bauen.";
    const p = G.cur, P = G.players[p], R = rulesFor(G, p);
    if (P.stations <= 0) return "Du hast keine Bahnhöfe mehr.";
    const C = md(G).cities[city];
    if (!C) return "Unbekannte Stadt.";
    if (C.exit) return "Hier kann kein Bahnhof stehen.";
    if (G.stationAt[city] != null) return "In dieser Stadt steht schon ein Bahnhof.";
    const cost = R.stations - P.stations + 1;
    locos = locos | 0;
    const n = cost - locos;
    if (n < 0) return "Zu viele Loks.";
    if (n > 0 && !CARD_COLORS.includes(color)) return "Wähle eine Farbe.";
    if (P.hand.loco < locos || (n > 0 && P.hand[color] < n)) return "Dafür hast du nicht genug Karten.";
    P.hand.loco -= locos; if (n > 0) P.hand[color] -= n;
    for (let i = 0; i < locos; i++) G.discard.push("loco");
    for (let i = 0; i < n; i++) G.discard.push(color);
    P.stations--; G.stationAt[city] = p;
    fx(G, { k: "station", p, city, cards: cost });
    log(G, p, pname(G, p) + " baut einen Bahnhof in " + cityName(G, city) + ".");
    endTurn(G);
  },
  tickets(G, { long } = {}) {
    if (G.phase !== "turn") return "Jetzt kannst du keine Ziele ziehen.";
    const mix = G.rules.ticketMix;
    if (!G.tdeck.length && !(mix && G.ldeck.length)) return "Es gibt keine Zielkarten mehr.";
    G.offer = [];
    let k = 0;
    if (mix) k = drawMix(G, long);
    else for (let i = 0; i < rulesFor(G, G.cur).drawTickets && G.tdeck.length; i++) G.offer.push(G.tdeck.pop());
    G.phase = "tickets"; G.who = G.cur;
    if (mix) log(G, G.cur, pname(G, G.cur) + " zieht " + (G.offer.length - k) + " kurze und " + k + (k === 1 ? " langes Ziel." : " lange Ziele."));
    fx(G, { k: "ticketdraw", p: G.cur, n: G.offer.length });
  },
  mix(G, { long }) {   // Startziele: Mischung ansagen
    if (G.phase !== "setup" || !G.needMix) return "Jetzt wird keine Mischung angesagt.";
    const k = drawMix(G, long);
    G.needMix = false;
    log(G, G.who, pname(G, G.who) + " zieht " + (G.offer.length - k) + " kurze und " + k + (k === 1 ? " langes Ziel." : " lange Ziele."));
    fx(G, { k: "ticketdraw", p: G.who, n: G.offer.length });
  },
  pax(G, { city, color }) {   // Fahrgast auswählen
    if (G.phase !== "pax") return "Jetzt gibt es keine Fahrgäste.";
    if (!(G.paxPick || []).includes(city)) return "Hier darfst du keinen Fahrgast nehmen.";
    const list = G.pax[city] || [], i = list.indexOf(color);
    if (i < 0) return "Diesen Fahrgast gibt es hier nicht.";
    takePax(G, G.cur, city, i);
    G.paxPick = G.paxPick.filter(c => c !== city);
    if (!G.paxPick.length) endTurn(G);
  },
  pass(G) {   // nur, wenn wirklich nichts mehr geht
    if (G.phase !== "draw" && G.phase !== "turn") return "Das geht gerade nicht.";
    if (G.phase === "draw" && canSecondDraw(G)) return "Du kannst noch eine Karte ziehen.";
    if (G.phase === "turn" && anyMove(G, G.cur)) return "Du kannst noch etwas tun.";
    log(G, G.cur, pname(G, G.cur) + " kann nichts mehr tun.");
    G.passes = (G.passes || 0) + 1;
    if (G.passes >= G.players.length) { log(G, null, "Niemand kann mehr etwas tun – das Spiel endet."); return finalScoring(G); }
    endTurn(G);
  }
};
function afterDraw(G, c) {
  if (G.phase === "draw" || !canSecondDraw(G)) {
    log(G, G.cur, pname(G, G.cur) + " zieht " + (G.phase === "draw" ? "zwei Karten." : "eine Karte."));
    return endTurn(G);
  }
  G.phase = "draw"; G.drawn = 1;
}
const canSecondDraw = G => G.deck.length + G.discard.length > 0 || G.face.some(c => c !== "loco" || !rulesFor(G, G.cur).locoFaceTwo);
function buildRoute(G, p, r, pay, extra) {
  const P = G.players[p];
  P.hand.loco -= pay.locos; if (pay.n > 0) P.hand[pay.color] -= pay.n;
  for (let i = 0; i < pay.locos; i++) G.discard.push("loco");
  for (let i = 0; i < pay.n; i++) G.discard.push(pay.color);
  G.owner[r.id] = p;
  P.trains -= r.len;
  const pts = routePoints(G, r, p);
  P.score += pts;
  fx(G, { k: "claim", p, route: r.id, pts, tunnel: r.tunnel && G.rules.tunnels, ferry: r.ferry && G.rules.ferries, extra });
  log(G, p, pname(G, p) + " baut " + cityName(G, r.a) + " – " + cityName(G, r.b) + " (+" + pts + ").");
  if (G.rules.passengers && G.pax) {
    // Fahrgäste: aus beiden Städten je einen – bei nur einer Farbe sofort, sonst wählen
    G.paxPick = [];
    for (const c of [r.a, r.b]) {
      const list = G.pax[c] || [];
      if (!list.length) continue;
      if (new Set(list).size === 1) takePax(G, p, c, 0);
      else G.paxPick.push(c);
    }
    if (G.paxPick.length) { G.phase = "pax"; G.who = p; return; }
  }
  endTurn(G);
}
function takePax(G, p, city, i) {
  const list = G.pax[city], color = list.splice(i, 1)[0], P = G.players[p];
  if (!list.length) delete G.pax[city];
  P.pax = P.pax || {};
  P.pax[color] = (P.pax[color] || 0) + 1;
  fx(G, { k: "pax", p, city, color });
  log(G, p, pname(G, p) + " nimmt in " + cityName(G, city) + " einen Fahrgast (" + PAX_NAME[color] + ").");
}
/** Gibt es überhaupt noch einen erlaubten Zug? */
function anyMove(G, p) {
  if (G.deck.length + G.discard.length + G.face.length > 0) return true;
  if (G.tdeck.length || (G.rules.ticketMix && G.ldeck.length)) return true;
  if (md(G).routes.some(r => !routeBlocked(G, p, r) && payOptions(G, p, r).length)) return true;
  const P = G.players[p];
  if (P.stations > 0) { const cost = rulesFor(G, p).stations - P.stations + 1; if (CARD_COLORS.some(c => P.hand[c] + P.hand.loco >= cost) || P.hand.loco >= cost) return true; }
  return false;
}
export const canPass = G => (G.phase === "draw" && !canSecondDraw(G)) || (G.phase === "turn" && !anyMove(G, G.cur));
export const stationCost = (G, p) => rulesFor(G, p).stations - G.players[p].stations + 1;

/** Alte Stände aktualisieren */
export function revive(G) {
  if (!G.map) G.map = "europa"; G.rules = normalizeRules(G.rules); reviveBot(G, SPLIT_RULES, normalizeRules); if (!G.fx) G.fx = [];
  for (const P of G.players) { if (!P.done) P.done = []; if (!P.pax) P.pax = Object.fromEntries(PAX_COLORS.map(c => [c, 0])); }
  return G;
}

// =====================================================================
// Bots
// =====================================================================
/** Kürzeste Wege für p (von einer der Startstädte zu einer der Zielstädte): eigene Strecken kosten 0,
 *  freie ihre Länge (+Aufschlag), fremde sind gesperrt */
function pathPlan(G, p, from, to, opts = {}) {
  const M = md(G), P = G.players[p], R = G.rules;
  const dist = {}, prev = {};
  for (const c of M.cityIds) dist[c] = Infinity;
  for (const a of from) dist[a] = 0;
  const target = new Set(to);
  const q = new Set(M.cityIds);
  const pairOwned = {};
  for (const r of M.routes) if (r.pair && G.owner[r.id] != null) (pairOwned[r.pair] = pairOwned[r.pair] || []).push(G.owner[r.id]);
  const cost = r => {
    const o = G.owner[r.id];
    if (o === p) return 0;
    if (o != null) return opts.station ? 3.5 : Infinity;
    if (r.pair) { const po = pairOwned[r.pair] || []; if (po.includes(p)) return Infinity; if (po.length && G.players.length < R.doubleMin) return opts.station ? 3.5 : Infinity; }
    if (r.len > P.trains && !opts.ignoreTrains) return Infinity;
    return r.len + (R.tunnels && r.tunnel ? 0.6 : 0) + (R.ferries && r.ferry ? r.ferry * 0.5 : 0);
  };
  const adj = M.adj || (M.adj = (() => { const o = {}; for (const r of M.routes) { (o[r.a] = o[r.a] || []).push(r); (o[r.b] = o[r.b] || []).push(r); } return o; })());
  let end = null;
  while (q.size) {
    let u = null, du = Infinity;
    for (const c of q) if (dist[c] < du) { du = dist[c]; u = c; }
    if (u == null) break;
    if (target.has(u)) { end = u; break; }
    q.delete(u);
    if (du > 0 && M.cities[u].exit) continue;   // Nachbarländer sind Sackgassen
    for (const r of adj[u] || []) {
      const v = r.a === u ? r.b : r.a, w = cost(r);
      if (!isFinite(w)) continue;
      if (du + w < dist[v]) { dist[v] = du + w; prev[v] = r; }
    }
  }
  if (end == null) return null;
  const routes = [];
  for (let c = end; prev[c] && dist[c] > 0; ) { const r = prev[c]; routes.push(r); c = r.a === c ? r.b : r.a; }
  return { cost: dist[end], routes };
}
/** Bester Plan für eine Zielkarte (bei Länder-Zielen das lohnendste erreichbare Land) */
function planTicket(G, p, t, opts) {
  const M = md(G);
  if (!t.country) { const pl = pathPlan(G, p, [t.a], [t.b], opts); return pl && { ...pl, pts: t.pts }; }
  let best = null;
  for (const alt of t.alts) {
    const pl = pathPlan(G, p, nodesOf(M, t.a), nodesOf(M, alt.c), opts);
    if (pl && (!best || alt.pts / (pl.cost + 2) > best.pts / (best.cost + 2))) best = { ...pl, pts: alt.pts };
  }
  return best;
}
/** Strecken, die der Bot für seine offenen Ziele braucht (Wert je Strecke) */
function wanted(G, p) {
  const P = G.players[p], ts = ticketStatus(G, p), want = new Map();
  let stationNeed = null, open = 0;
  ts.tickets.forEach((t, i) => {
    if (ts.done[i] && !(t.country && ts.val[i] < t.pts)) return;
    let pl = planTicket(G, p, t);
    if (!pl && !t.country) { pl = planTicket(G, p, t, { station: true }); if (pl && P.stations > 0) for (const r of pl.routes) if (G.owner[r.id] != null && G.owner[r.id] !== p && !stationNeed) stationNeed = { route: r, t }; }
    if (!pl) return;
    const need = pl.routes.filter(r => G.owner[r.id] == null).reduce((x, r) => x + r.len, 0);
    if (need > P.trains) return;   // reicht nicht mehr – nicht weiter verfolgen
    if (ts.done[i] && pl.pts - ts.val[i] < 4) return;   // Länder-Ziel schon erfüllt, Verbesserung lohnt kaum
    if (!ts.done[i]) open++;
    const free = pl.routes.filter(r => G.owner[r.id] == null);
    for (const r of free) want.set(r.id, (want.get(r.id) || 0) + pl.pts / Math.max(1, pl.cost) * 3 + r.len * 0.6);
  });
  return { want, stationNeed, open };
}
function colorNeeds(G, p, want) {
  const M = md(G), need = Object.fromEntries(CARD_COLORS.map(c => [c, 0]));
  let gray = 0, ferry = 0, tun = 0;
  for (const id of want.keys()) { const r = M.routeById[id]; if (r.color === "gray") gray += r.len; else need[r.color] += r.len; if (r.ferry) ferry += r.ferry; if (r.tunnel) tun += r.len; }
  const h = G.players[p].hand;
  const def = Object.fromEntries(CARD_COLORS.map(c => [c, Math.max(0, need[c] - h[c])]));
  return { need, def, gray, ferry, tun };
}
function evalTickets(G, p, ids, min) {
  const M = md(G);
  // gierig: das beste Ziel zuerst, dann solche, die wenig zusätzlich kosten
  const scored = ids.map(id => { const t = M.ticketById[id], pl = planTicket(G, p, t, { ignoreTrains: true }); return { id, t, pts: pl ? pl.pts : t.pts, cost: pl ? pl.cost : 99, routes: pl ? pl.routes.map(r => r.id) : [] }; });
  const P = G.players[p];
  const have = new Set();
  for (const tid of P.tickets) { const pl = planTicket(G, p, M.ticketById[tid], { ignoreTrains: true }); if (pl) for (const r of pl.routes) have.add(r.id); }
  const budget = P.trains - [...have].reduce((s, id) => s + (G.owner[id] === p ? 0 : M.routeById[id].len), 0);
  const keep = [];
  let used = 0;
  const rest = scored.slice().sort((a, b) => b.pts / b.cost - a.pts / a.cost);
  for (const s of rest) {
    const extra = s.routes.filter(id => !have.has(id) && G.owner[id] !== p).reduce((x, id) => x + M.routeById[id].len, 0);
    const ok = s.cost < 90 && used + extra <= budget * (P.level === "easy" ? 1 : 0.85) && (extra <= s.pts * 1.3 || extra <= 3);
    if (ok || keep.length < min) { keep.push(s.id); used += extra; for (const id of s.routes) have.add(id); }
  }
  return keep;
}
/** Wert eines Fahrgasts der Farbe c für p (Mehrheiten jetzt und umkämpft) */
function paxValue(G, p, c) {
  const R = rulesFor(G, p), counts = G.players.map(P => (P.pax || {})[c] || 0);
  const before = paxRank(counts, p, R.paxFirst, R.paxSecond);
  const margin = counts[p] - Math.max(...counts.filter((_, i) => i !== p));
  counts[p]++;
  const after = paxRank(counts, p, R.paxFirst, R.paxSecond);
  return after - before + (margin >= -1 && margin <= 1 ? 4 : margin < -3 ? -2 : 0);
}
/** Grober Wert der Fahrgäste an beiden Enden einer Strecke */
function paxBonus(G, p, r) {
  if (!G.rules.passengers || !G.pax) return 0;
  let v = 0;
  for (const c of [r.a, r.b]) { const list = G.pax[c]; if (list && list.length) v += Math.max(...[...new Set(list)].map(x => paxValue(G, p, x))); }
  return Math.max(0, v) / 4;
}
/** Nächste Bot-Aktion für G.who */
export function botAction(G) {
  const M = md(G), p = G.who, P = G.players[p], R = rulesFor(G, p);
  const easy = P.level === "easy";
  if (G.phase === "setup" && G.needMix) { const { min, max } = mixRange(G); return { type: "mix", long: Math.max(min, Math.min(max, easy ? Math.floor(rnd() * 2) : 1)) }; }
  if (G.phase === "pax") {
    const city = G.paxPick[0];
    const best = [...new Set(G.pax[city])].map(c => ({ c, v: paxValue(G, p, c) + rnd() * (easy ? 6 : 0.5) })).sort((a, b) => b.v - a.v)[0];
    return { type: "pax", city, color: best.c };
  }
  if (G.phase === "setup") return { type: "keep", ids: evalTickets(G, p, G.offer, R.startKeep) };
  if (G.phase === "tickets") return { type: "keep", ids: evalTickets(G, p, G.offer, R.keepTickets) };
  if (G.phase === "tunnel") {
    const T = G.tunnel, h = P.hand, onlyLoco = T.pay.n === 0;
    if (onlyLoco) return h.loco - T.pay.locos >= T.extra ? { type: "tunnel", pay: true, locos: T.extra } : { type: "tunnel", pay: false };
    const colorLeft = h[T.pay.color] - T.pay.n, locoLeft = h.loco - T.pay.locos;
    if (colorLeft + locoLeft < T.extra) return { type: "tunnel", pay: false };
    const useC = Math.min(colorLeft, T.extra);
    return { type: "tunnel", pay: true, locos: T.extra - useC };
  }
  const { want, stationNeed, open } = wanted(G, p);
  const endgame = !!G.lastRound || P.trains <= 8;
  const hoard = handCount(P.hand) >= 14;   // zu viele Karten: lieber Punkte bauen
  if (G.phase === "turn") {
    // 1. gewünschte Strecke bauen
    const cands = [...want.entries()].map(([id, v]) => ({ r: M.routeById[id], v: v + paxBonus(G, p, M.routeById[id]) })).filter(c => !routeBlocked(G, p, c.r));
    cands.sort((a, b) => b.v - a.v);
    const { def } = colorNeeds(G, p, want);
    for (const c of cands) {
      const pay = bestPay(G, p, c.r, def);
      if (pay && (!easy || rnd() < 0.8)) return { type: "claim", route: c.r.id, color: pay.color === "loco" ? CARD_COLORS[0] : pay.color, locos: pay.locos };
    }
    // 2. Bahnhof, wenn ein Ziel nur noch so erreichbar ist
    if (stationNeed && P.stations > 0) {
      const r = stationNeed.route, cost = stationCost(G, p);
      const ts = ticketStatus(G, p);
      const city = [r.a, r.b].find(c => G.stationAt[c] == null && !M.cities[c].exit);
      if (city) {
        const col = CARD_COLORS.slice().sort((a, b) => P.hand[b] - P.hand[a])[0];
        const useC = Math.min(P.hand[col], cost), locos = cost - useC;
        if (P.hand.loco >= locos && (cost <= 2 || ts.points < 0)) return { type: "station", city, color: col, locos };
      }
    }
    // 3. Alle Ziele erfüllt: neue Ziele oder Punkte sammeln
    if (!open && !endgame && (G.tdeck.length || (R.ticketMix && G.ldeck.length)) && P.trains >= 14 && (!easy || rnd() < 0.5)) return { type: "tickets", long: R.ticketMix && P.trains >= 28 && !easy ? 1 : 0 };
    if (!open || endgame || hoard) {
      const all = M.routes.filter(r => !routeBlocked(G, p, r)).map(r => ({ r, pay: bestPay(G, p, r), v: routePoints(G, r) + paxBonus(G, p, r) })).filter(x => x.pay);
      all.sort((a, b) => b.v - a.v || a.pay.locos - b.pay.locos);
      const good = all.find(x => x.r.len >= (endgame ? 1 : 3));
      if (good && (endgame || hoard || rnd() < 0.7)) return { type: "claim", route: good.r.id, color: good.pay.color === "loco" ? CARD_COLORS[0] : good.pay.color, locos: good.pay.locos };
    }
  }
  // 4. Karten ziehen
  if (!canDrawCard(G)) return { type: "pass" };
  const { def, gray, ferry, tun } = colorNeeds(G, p, want);
  const second = G.phase === "draw";
  let bestI = -1, bv = 0.6;
  G.face.forEach((c, i) => {
    let v;
    if (c === "loco") {
      if (second && R.locoFaceTwo) return;
      if (R.locoUse === "all") v = (ferry > P.hand.loco ? 2.6 : 1.2) - (R.locoFaceTwo ? 0.9 : 0);
      else v = (ferry > P.hand.loco && R.locoUse === "tunnelsFerries" ? 2.4 : 0) + (tun > P.hand.loco * 2 ? 1.0 : 0.3);
    }
    else v = def[c] * 0.9 + (gray ? 0.4 * Math.min(1, gray / 4) * (P.hand[c] > 1 ? 1 : 0.3) : 0);
    if (easy) v = rnd() * 2;
    if (v > bv) { bv = v; bestI = i; }
  });
  if (bestI >= 0) return { type: "face", i: bestI };
  if (G.deck.length + G.discard.length > 0) return { type: "deck" };
  const any = G.face.findIndex(c => c !== "loco" || !second || !R.locoFaceTwo);
  if (any >= 0) return { type: "face", i: any };
  return { type: "pass" };
}
export const __twoPaths = twoPaths;
/** Helfer für die Statistik */
const STATS_H = { route: (G, id) => { const r = md(G).routeById[id]; return { len: r.len, color: r.color, label: cityName(G, r.a) + " – " + cityName(G, r.b) }; } };
export const statsRender = ST.render;
