// =====================================================================
// Zug um Zug Europa – Regeln, Wertung und Bots (ohne Oberfläche). Spielstand ist reines JSON.
// =====================================================================
import { CITIES, CITY_IDS, ROUTES, ROUTE_BY_ID, TICKETS, LONG_TICKETS, CARD_COLORS, COLOR_NAME } from "./zug-data.js?v=1";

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
  ticketSet: "all"            // all | short (ohne lange Ziele)
};
export const RULE_PRESETS = [
  { id: "original", name: "Original", desc: "Die Regeln von Zug um Zug Europa: Tunnel, Fähren, Bahnhöfe und der Europa-Express.", rules: {} },
  { id: "einsteiger", name: "Einsteiger", desc: "Ohne Tunnel-Risiko, ohne Fähren-Loks und ohne Bahnhöfe – wie das klassische Zug um Zug.", rules: { tunnels: false, ferries: false, stations: 0 } },
  { id: "kurz", name: "Kurz", desc: "Nur 30 Waggons je Spieler – schnelle Partie.", rules: { trains: 30 } },
  { id: "ziele", name: "Viele Ziele", desc: "Zum Start 2 lange und 4 normale Ziele, mindestens 3 behalten.", rules: { startLong: 2, startShort: 4, startKeep: 3 } },
  { id: "doppel", name: "Alle Doppelstrecken", desc: "Beide Gleise jeder Doppelstrecke sind immer nutzbar, auch zu zweit oder dritt.", rules: { doubleMin: 2 } }
];
const clampInt = (v, lo, hi, d) => { v = Math.round(Number(v)); return Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d; };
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
export const cityName = id => CITIES[id].name;
export const ticketById = id => [...TICKETS, ...LONG_TICKETS].find(t => t.id === id);
const pname = (G, p) => G.players[p].name;
const DU_VERB = { baut: "baust", "behält": "behältst", nimmt: "nimmst", hat: "hast", will: "willst", verzichtet: "verzichtest", kann: "kannst", zieht: "ziehst", beginnt: "beginnst", gewinnt: "gewinnst", ist: "bist" };
/** Wer im Spiel „Du“ heißt, wird auch so angesprochen */
export const duText = t => t.replace(/(^|[.!:] )Du ([A-Za-zäöüß]+)/g, (m, a, v) => a + "Du " + (DU_VERB[v] || v));
function log(G, p, text) { text = duText(text); G.log.push({ p, text, t: G.turn }); if (G.log.length > 250) G.log.splice(0, G.log.length - 250); }
function fx(G, e) { (G.fx || (G.fx = [])).push(e); }

// ---------------------------------------------------------------------
// Neues Spiel
// ---------------------------------------------------------------------
export function newGame({ rules, players, start }) {
  const R = normalizeRules(rules);
  const n = players.length;
  const deck = [];
  for (const c of CARD_COLORS) for (let i = 0; i < R.colorCards; i++) deck.push(c);
  for (let i = 0; i < R.locoCards; i++) deck.push("loco");
  const G = {
    v: 1, rules: R,
    players: players.map((p, i) => ({
      name: p.name || "Spieler " + (i + 1), color: p.color || PLAYER_COLORS[i % 5].c, bot: !!p.bot, level: p.level || "normal",
      trains: R.trains, stations: R.stations, hand: emptyHand(), tickets: [], score: 0, done: []
    })),
    deck: shuffle(deck), discard: [], face: [],
    tdeck: shuffle(TICKETS.map(t => t.id)), ldeck: R.ticketSet === "all" ? shuffle(LONG_TICKETS.map(t => t.id)) : [],
    owner: {}, stationAt: {}, offer: [], tunnel: null, lastRound: null,
    cur: Number.isInteger(start) && start >= 0 && start < n ? start : Math.floor(rnd() * n),
    phase: "setup", setupQ: [], who: null, drawn: 0,
    turn: 0, log: [], fx: [], started: Date.now()
  };
  refillFace(G);
  for (let k = 0; k < n; k++) {
    const p = G.players[(G.cur + k) % n];
    for (let i = 0; i < R.startCards; i++) { const c = drawCard(G); if (c) p.hand[c]++; }
  }
  for (let k = 0; k < n; k++) G.setupQ.push((G.cur + k) % n);
  log(G, null, "Neues Spiel. Jeder wählt zuerst seine Ziele.");
  nextSetup(G);
  return G;
}
function nextSetup(G) {
  const R = G.rules;
  if (!G.setupQ.length) {
    G.ldeck = [];   // übrige lange Ziele kommen zurück in die Schachtel
    G.phase = "turn"; G.who = G.cur; G.turn = 1; G.drawn = 0;
    log(G, G.cur, pname(G, G.cur) + " beginnt.");
    fx(G, { k: "turn", p: G.cur });
    return;
  }
  const p = G.setupQ[0];
  G.who = p;
  G.offer = [];
  for (let i = 0; i < R.startLong && G.ldeck.length; i++) G.offer.push(G.ldeck.pop());
  for (let i = 0; i < R.startShort && G.tdeck.length; i++) G.offer.push(G.tdeck.pop());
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
export const canDrawCard = G => G.deck.length + G.discard.length > 0 || G.face.length > 0;

// ---------------------------------------------------------------------
// Strecken
// ---------------------------------------------------------------------
/** Darf p diese Strecke bauen? Liefert Fehlermeldung oder null */
export function routeBlocked(G, p, r) {
  if (G.owner[r.id] != null) return "Diese Strecke ist schon belegt.";
  if (r.pair) {
    const sib = ROUTES.find(x => x.pair === r.pair && x.id !== r.id);
    const so = G.owner[sib.id];
    if (so === p) return "Beide Gleise einer Doppelstrecke darf nicht derselbe Spieler bauen.";
    if (so != null && G.players.length < G.rules.doubleMin) return "Bei " + G.players.length + " Spielern ist nur ein Gleis der Doppelstrecke nutzbar.";
  }
  if (G.players[p].trains < r.len) return "Du hast nicht mehr genug Waggons.";
  return null;
}
/** Mögliche Bezahlungen [{color, n, locos}] für eine Strecke */
export function payOptions(G, p, r) {
  const h = G.players[p].hand, R = G.rules, out = [];
  const minL = R.ferries ? r.ferry : 0;
  const colors = r.color === "gray" ? CARD_COLORS : [r.color];
  for (const c of colors) {
    for (let l = minL; l <= Math.min(h.loco, r.len); l++) {
      const n = r.len - l;
      if (n <= h[c]) out.push({ color: c, n, locos: l });
    }
  }
  if (h.loco >= r.len && r.len >= minL && !out.some(o => o.n === 0)) out.push({ color: r.color === "gray" ? "loco" : r.color, n: 0, locos: r.len });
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
export const routePoints = (G, r) => G.rules.routePts[r.len] ?? r.len;

// ---------------------------------------------------------------------
// Ziele, Netze, Wertung
// ---------------------------------------------------------------------
function uf() { const par = {}; const f = x => { while (par[x] && par[x] !== x) { par[x] = par[par[x]] || par[x]; x = par[x]; } return x; }; return { f, u: (a, b) => { a = f(a); b = f(b); if (a !== b) par[a] = b; } }; }
const ownRoutes = (G, p) => ROUTES.filter(r => G.owner[r.id] === p);
/** Welche Ziele sind erfüllt? Bahnhöfe dürfen je eine fremde Strecke an ihrer Stadt mitnutzen (beste Wahl). */
export function ticketStatus(G, p) {
  const own = ownRoutes(G, p);
  const tickets = G.players[p].tickets.map(ticketById);
  const st = Object.entries(G.stationAt).filter(([, o]) => o === p).map(([c]) => c);
  const choices = st.map(c => [null, ...ROUTES.filter(r => (r.a === c || r.b === c) && G.owner[r.id] != null && G.owner[r.id] !== p)]);
  let best = null, bestScore = -Infinity;
  const evalSet = borrowed => {
    const U = uf();
    for (const r of own) U.u(r.a, r.b);
    for (const r of borrowed) if (r) U.u(r.a, r.b);
    const done = tickets.map(t => U.f(t.a) === U.f(t.b));
    const sc = tickets.reduce((s, t, i) => s + (done[i] ? t.pts : -t.pts), 0);
    if (sc > bestScore) { bestScore = sc; best = { done, borrowed: borrowed.filter(Boolean).map(r => r.id) }; }
  };
  const rec = (i, acc) => { if (i === choices.length) return evalSet(acc); for (const c of choices[i]) rec(i + 1, [...acc, c]); };
  rec(0, []);
  return { tickets, done: best.done, borrowed: best.borrowed, points: bestScore };
}
/** Längste zusammenhängende Strecke (jede Strecke nur einmal) */
export function longestPath(G, p) {
  const own = ownRoutes(G, p);
  const adj = {};
  for (const r of own) { (adj[r.a] = adj[r.a] || []).push(r); (adj[r.b] = adj[r.b] || []).push(r); }
  let best = 0, bestPath = [];
  const used = new Set();
  const dfs = (c, len, path) => {
    if (len > best) { best = len; bestPath = path.slice(); }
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
function finalScoring(G) {
  const R = G.rules;
  G.phase = "over"; G.who = null;
  const res = G.players.map((P, p) => {
    const ts = ticketStatus(G, p);
    const plus = ts.tickets.reduce((s, t, i) => s + (ts.done[i] ? t.pts : 0), 0);
    const minus = ts.tickets.reduce((s, t, i) => s + (ts.done[i] ? 0 : t.pts), 0);
    const lp = longestPath(G, p);
    return { p, routes: P.score, plus, minus, longest: lp.len, path: lp.path, stations: P.stations * R.stationPts, borrowed: ts.borrowed, done: ts.done };
  });
  const maxL = Math.max(0, ...res.map(r => r.longest));
  for (const r of res) {
    r.express = maxL > 0 && r.longest === maxL ? R.longest : 0;
    const P = G.players[r.p];
    P.final = { routes: r.routes, plus: r.plus, minus: r.minus, express: r.express, stations: r.stations, longest: r.longest, path: r.path, borrowed: r.borrowed, done: r.done };
    P.score = r.routes + r.plus - r.minus + r.express + r.stations;
    fx(G, { k: "final", p: r.p, ...P.final });
  }
  const best = Math.max(...G.players.map(P => P.score));
  // Gleichstand: mehr erfüllte Ziele, dann Europa-Express
  let win = G.players.map((P, i) => i).filter(i => G.players[i].score === best);
  if (win.length > 1) { const dn = i => res[i].done.filter(Boolean).length; const m = Math.max(...win.map(dn)); win = win.filter(i => dn(i) === m); }
  if (win.length > 1) { const w2 = win.filter(i => res[i].express); if (w2.length) win = w2; }
  G.winners = win;
  G.ended = Date.now();
  log(G, win[0], "Spielende! " + win.map(i => pname(G, i)).join(" & ") + " gewinnt mit " + best + " Punkten.");
  fx(G, { k: "win", p: win[0] });
}
/** Zwischenstand, als würde jetzt gewertet (ohne Europa-Express) */
export function projected(G, p) {
  const P = G.players[p], ts = ticketStatus(G, p);
  return P.score + ts.points + P.stations * G.rules.stationPts;
}

// ---------------------------------------------------------------------
// Ablauf
// ---------------------------------------------------------------------
function endTurn(G) {
  const n = G.players.length, P = G.players[G.cur];
  G.drawn = 0; G.tunnel = null; G.offer = [];
  checkTickets(G, G.cur);
  if (G.lastRound) {
    G.lastRound.left--;
    if (G.lastRound.left <= 0) { finalScoring(G); return; }
  } else if (P.trains <= G.rules.endTrains) {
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
  const err = fn(G, a) || null;
  if (!err && a.type !== "pass") G.passes = 0;
  return err;
}
const ACTIONS = {
  keep(G, { ids }) {
    if (G.phase !== "setup" && G.phase !== "tickets") return "Jetzt werden keine Ziele gewählt.";
    const R = G.rules, min = G.phase === "setup" ? R.startKeep : R.keepTickets;
    ids = [...new Set(ids || [])].filter(id => G.offer.includes(id));
    if (ids.length < Math.min(min, G.offer.length)) return "Behalte mindestens " + min + (min === 1 ? " Ziel." : " Ziele.");
    const p = G.who, P = G.players[p];
    P.tickets.push(...ids);
    const back = G.offer.filter(id => !ids.includes(id));
    for (const id of back) if (!ticketById(id).long) G.tdeck.unshift(id);   // unter den Stapel; lange Ziele aus dem Spiel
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
    const R = G.rules, P = G.players[G.cur];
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
    const r = ROUTE_BY_ID[route], p = G.cur, P = G.players[p], R = G.rules;
    if (!r) return "Unbekannte Strecke.";
    const blk = routeBlocked(G, p, r);
    if (blk) return blk;
    locos = locos | 0;
    const n = r.len - locos;
    if (n < 0) return "Zu viele Loks.";
    if (n > 0 && r.color !== "gray" && color !== r.color) return "Diese Strecke braucht " + COLOR_NAME[r.color] + ".";
    if (n > 0 && !CARD_COLORS.includes(color)) return "Wähle eine Farbe.";
    if (R.ferries && locos < r.ferry) return "Für diese Fähre brauchst du mindestens " + r.ferry + (r.ferry === 1 ? " Lok." : " Loks.");
    if (P.hand.loco < locos || (n > 0 && P.hand[color] < n)) return "Dafür hast du nicht genug Karten.";
    const pay = { color: n > 0 ? color : (r.color === "gray" ? null : r.color), n, locos };
    if (R.tunnels && r.tunnel) {
      // Tunnel: Karten vom Stapel aufdecken
      const reveal = [];
      for (let i = 0; i < R.tunnelReveal; i++) { const c = drawCard(G); if (c) reveal.push(c); }
      G.discard.push(...reveal);
      const extra = reveal.filter(c => c === "loco" || (pay.color && c === pay.color && n > 0)).length;
      fx(G, { k: "tunnel", p, route, reveal, extra });
      if (extra > 0) { G.tunnel = { route, pay, reveal, extra }; G.phase = "tunnel"; log(G, p, pname(G, p) + " will einen Tunnel bauen – " + extra + (extra === 1 ? " Karte" : " Karten") + " mehr nötig."); return; }
    }
    return buildRoute(G, p, r, pay, 0);
  },
  tunnel(G, { pay, locos }) {
    if (G.phase !== "tunnel") return "Kein Tunnel offen.";
    const T = G.tunnel, r = ROUTE_BY_ID[T.route], p = G.cur, P = G.players[p];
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
    const p = G.cur, P = G.players[p], R = G.rules;
    if (P.stations <= 0) return "Du hast keine Bahnhöfe mehr.";
    if (!CITIES[city]) return "Unbekannte Stadt.";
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
    log(G, p, pname(G, p) + " baut einen Bahnhof in " + cityName(city) + ".");
    endTurn(G);
  },
  tickets(G) {
    if (G.phase !== "turn") return "Jetzt kannst du keine Ziele ziehen.";
    if (!G.tdeck.length) return "Es gibt keine Zielkarten mehr.";
    G.offer = [];
    for (let i = 0; i < G.rules.drawTickets && G.tdeck.length; i++) G.offer.push(G.tdeck.pop());
    G.phase = "tickets"; G.who = G.cur;
    fx(G, { k: "ticketdraw", p: G.cur, n: G.offer.length });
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
const canSecondDraw = G => G.deck.length + G.discard.length > 0 || G.face.some(c => c !== "loco" || !G.rules.locoFaceTwo);
function buildRoute(G, p, r, pay, extra) {
  const P = G.players[p];
  P.hand.loco -= pay.locos; if (pay.n > 0) P.hand[pay.color] -= pay.n;
  for (let i = 0; i < pay.locos; i++) G.discard.push("loco");
  for (let i = 0; i < pay.n; i++) G.discard.push(pay.color);
  G.owner[r.id] = p;
  P.trains -= r.len;
  const pts = routePoints(G, r);
  P.score += pts;
  fx(G, { k: "claim", p, route: r.id, pts, tunnel: r.tunnel && G.rules.tunnels, ferry: r.ferry && G.rules.ferries, extra });
  log(G, p, pname(G, p) + " baut " + cityName(r.a) + " – " + cityName(r.b) + " (+" + pts + ").");
  endTurn(G);
}
/** Gibt es überhaupt noch einen erlaubten Zug? */
function anyMove(G, p) {
  if (G.deck.length + G.discard.length + G.face.length > 0) return true;
  if (G.tdeck.length) return true;
  if (ROUTES.some(r => !routeBlocked(G, p, r) && payOptions(G, p, r).length)) return true;
  const P = G.players[p];
  if (P.stations > 0) { const cost = G.rules.stations - P.stations + 1; if (CARD_COLORS.some(c => P.hand[c] + P.hand.loco >= cost) || P.hand.loco >= cost) return true; }
  return false;
}
export const canPass = G => (G.phase === "draw" && !canSecondDraw(G)) || (G.phase === "turn" && !anyMove(G, G.cur));
export const stationCost = (G, p) => G.rules.stations - G.players[p].stations + 1;

/** Alte Stände aktualisieren */
export function revive(G) { G.rules = normalizeRules(G.rules); if (!G.fx) G.fx = []; for (const P of G.players) if (!P.done) P.done = []; return G; }

// =====================================================================
// Bots
// =====================================================================
/** Kürzeste Wege für p: eigene Strecken kosten 0, freie ihre Länge (+Aufschlag), fremde sind gesperrt */
function pathPlan(G, p, a, b, opts = {}) {
  const P = G.players[p], R = G.rules;
  const dist = {}, prev = {};
  for (const c of CITY_IDS) dist[c] = Infinity;
  dist[a] = 0;
  const q = new Set(CITY_IDS);
  const pairOwned = {};
  for (const r of ROUTES) if (r.pair && G.owner[r.id] != null) (pairOwned[r.pair] = pairOwned[r.pair] || []).push(G.owner[r.id]);
  const cost = r => {
    const o = G.owner[r.id];
    if (o === p) return 0;
    if (o != null) return opts.station ? 3.5 : Infinity;
    if (r.pair) { const po = pairOwned[r.pair] || []; if (po.includes(p)) return Infinity; if (po.length && G.players.length < R.doubleMin) return opts.station ? 3.5 : Infinity; }
    if (r.len > P.trains && !opts.ignoreTrains) return Infinity;
    return r.len + (R.tunnels && r.tunnel ? 0.6 : 0) + (R.ferries && r.ferry ? r.ferry * 0.5 : 0);
  };
  const adj = {};
  for (const r of ROUTES) { (adj[r.a] = adj[r.a] || []).push(r); (adj[r.b] = adj[r.b] || []).push(r); }
  while (q.size) {
    let u = null, du = Infinity;
    for (const c of q) if (dist[c] < du) { du = dist[c]; u = c; }
    if (u == null || u === b) break;
    q.delete(u);
    for (const r of adj[u] || []) {
      const v = r.a === u ? r.b : r.a, w = cost(r);
      if (!isFinite(w)) continue;
      if (du + w < dist[v]) { dist[v] = du + w; prev[v] = r; }
    }
  }
  if (!isFinite(dist[b])) return null;
  const routes = [];
  for (let c = b; c !== a; ) { const r = prev[c]; routes.push(r); c = r.a === c ? r.b : r.a; }
  return { cost: dist[b], routes };
}
/** Strecken, die der Bot für seine offenen Ziele braucht (Wert je Strecke) */
function wanted(G, p) {
  const P = G.players[p], ts = ticketStatus(G, p), want = new Map();
  let stationNeed = null, open = 0;
  ts.tickets.forEach((t, i) => {
    if (ts.done[i]) return;
    let pl = pathPlan(G, p, t.a, t.b);
    if (!pl) { pl = pathPlan(G, p, t.a, t.b, { station: true }); if (pl && P.stations > 0) for (const r of pl.routes) if (G.owner[r.id] != null && G.owner[r.id] !== p && !stationNeed) stationNeed = { route: r, t }; }
    if (!pl) return;
    const need = pl.routes.filter(r => G.owner[r.id] == null).reduce((x, r) => x + r.len, 0);
    if (need > P.trains) return;   // reicht nicht mehr – nicht weiter verfolgen
    open++;
    const free = pl.routes.filter(r => G.owner[r.id] == null);
    for (const r of free) want.set(r.id, (want.get(r.id) || 0) + t.pts / Math.max(1, pl.cost) * 3 + r.len * 0.6);
  });
  return { want, stationNeed, open };
}
function colorNeeds(G, p, want) {
  const need = Object.fromEntries(CARD_COLORS.map(c => [c, 0]));
  let gray = 0, ferry = 0;
  for (const id of want.keys()) { const r = ROUTE_BY_ID[id]; if (r.color === "gray") gray += r.len; else need[r.color] += r.len; if (r.ferry) ferry += r.ferry; }
  const h = G.players[p].hand;
  const def = Object.fromEntries(CARD_COLORS.map(c => [c, Math.max(0, need[c] - h[c])]));
  return { need, def, gray, ferry };
}
function evalTickets(G, p, ids, min) {
  // gierig: das beste Ziel zuerst, dann solche, die wenig zusätzlich kosten
  const scored = ids.map(id => { const t = ticketById(id), pl = pathPlan(G, p, t.a, t.b, { ignoreTrains: true }); return { id, t, cost: pl ? pl.cost : 99, routes: pl ? pl.routes.map(r => r.id) : [] }; });
  const P = G.players[p];
  const have = new Set();
  for (const tid of P.tickets) { const t = ticketById(tid), pl = pathPlan(G, p, t.a, t.b, { ignoreTrains: true }); if (pl) for (const r of pl.routes) have.add(r.id); }
  const budget = P.trains - [...have].reduce((s, id) => s + (G.owner[id] === p ? 0 : ROUTE_BY_ID[id].len), 0);
  const keep = [];
  let used = 0;
  const rest = scored.slice().sort((a, b) => b.t.pts / b.cost - a.t.pts / a.cost);
  for (const s of rest) {
    const extra = s.routes.filter(id => !have.has(id) && G.owner[id] !== p).reduce((x, id) => x + ROUTE_BY_ID[id].len, 0);
    const ok = s.cost < 90 && used + extra <= budget * (P.level === "easy" ? 1 : 0.85) && (extra <= s.t.pts * 1.3 || extra <= 3);
    if (ok || keep.length < min) { keep.push(s.id); used += extra; for (const id of s.routes) have.add(id); }
  }
  return keep;
}
/** Nächste Bot-Aktion für G.who */
export function botAction(G) {
  const p = G.who, P = G.players[p], R = G.rules;
  const easy = P.level === "easy";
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
    const cands = [...want.entries()].map(([id, v]) => ({ r: ROUTE_BY_ID[id], v })).filter(c => !routeBlocked(G, p, c.r));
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
      const city = [r.a, r.b].find(c => G.stationAt[c] == null);
      if (city) {
        const col = CARD_COLORS.slice().sort((a, b) => P.hand[b] - P.hand[a])[0];
        const useC = Math.min(P.hand[col], cost), locos = cost - useC;
        if (P.hand.loco >= locos && (cost <= 2 || ts.points < 0)) return { type: "station", city, color: col, locos };
      }
    }
    // 3. Alle Ziele erfüllt: neue Ziele oder Punkte sammeln
    if (!open && !endgame && G.tdeck.length && P.trains >= 14 && (!easy || rnd() < 0.5)) return { type: "tickets" };
    if (!open || endgame || hoard) {
      const all = ROUTES.filter(r => !routeBlocked(G, p, r)).map(r => ({ r, pay: bestPay(G, p, r) })).filter(x => x.pay);
      all.sort((a, b) => routePoints(G, b.r) - routePoints(G, a.r) || a.pay.locos - b.pay.locos);
      const good = all.find(x => x.r.len >= (endgame ? 1 : 3));
      if (good && (endgame || hoard || rnd() < 0.7)) return { type: "claim", route: good.r.id, color: good.pay.color === "loco" ? CARD_COLORS[0] : good.pay.color, locos: good.pay.locos };
    }
  }
  // 4. Karten ziehen
  if (!canDrawCard(G)) return { type: "pass" };
  const { def, gray, ferry } = colorNeeds(G, p, want);
  const second = G.phase === "draw";
  let bestI = -1, bv = 0.6;
  G.face.forEach((c, i) => {
    let v;
    if (c === "loco") { if (second && R.locoFaceTwo) return; v = (ferry > P.hand.loco ? 2.6 : 1.2) - (R.locoFaceTwo ? 0.9 : 0); }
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
