// =====================================================================
// Monopoly – Regeln, Spielablauf und Bots (ohne Oberfläche).
// Ein Spielstand G ist reines JSON (speicherbar). Aktionen: act(G, {type, …}) → Fehlertext oder null.
// Phasen: roll (würfeln, vorher verwalten/handeln) · buy (kaufen oder versteigern) · auction · debt (Geld beschaffen
// oder Bankrott) · post (nach dem Wurf: verwalten, Zug beenden) · offer (Handelsangebot beantworten) · over
// =====================================================================
import { rulesFor, setBotRules, reviveBot, changeRules as changeRulesBase } from "./rules-split.js?v=1";
import * as ST from "./mono-stats.js?v=2";
import { FIELDS, GROUPS, GROUP_ORDER, GROUP_FIELDS, RAILS, UTILS, RAIL_RENT, CHANCE, CHEST, CARD_BY_ID, JAIL, GO, BUYABLE, PLAYER_COLORS, TOKENS } from "./mono-data.js?v=1";
export { FIELDS, GROUPS, GROUP_ORDER, GROUP_FIELDS, RAILS, UTILS, CARD_BY_ID, JAIL, BUYABLE, PLAYER_COLORS, TOKENS };
export { TOKEN_NAME, CHANCE, CHEST } from "./mono-data.js?v=1";
import { duText } from "./du-text.js?v=1";
export { duText };

// ---------------------------------------------------------------------
// Regeln
// ---------------------------------------------------------------------
export const DEFAULT_RULES = {
  startMoney: 1500,
  salary: 200,          // Gehalt über Los
  goDouble: false,      // genau auf Los: doppeltes Gehalt
  incomeTax: 200, luxuryTax: 100,
  freeParking: "none",  // none | pot (Steuern und Strafen in die Mitte) | pot500 (dazu 500 beim Leeren)
  auction: true,        // nicht gekaufte Straßen werden versteigert
  jailFine: 50, jailTries: 3,
  rentInJail: true,     // im Gefängnis Miete kassieren
  evenBuild: true,      // gleichmäßig bauen
  limitHouses: true, houses: 32, hotels: 12,
  hotelAfter: 4,        // Häuser vor dem Hotel
  doubleRent: true,     // doppelte Miete auf unbebauten Straßen einer vollständigen Gruppe
  interest: 10,         // Hypothekenzinsen in Prozent
  tripleJail: true,     // drei Pasche in Folge: Gefängnis
  startDeeds: 0,        // Straßen, die jeder zu Beginn kauft (Kurzspiel)
  endMode: "last",      // last (bis einer übrig ist) | bankrupt (nach N Pleiten) | rounds (nach N Runden)
  endBankrupt: 1, endRounds: 25
};
export const RULE_PRESETS = [
  { id: "original", name: "Original", desc: "Die offiziellen Regeln: Versteigerung, gleichmäßiges Bauen, 32 Häuser und 12 Hotels, Frei Parken ist nur ein Ruhefeld.", rules: {} },
  { id: "haus", name: "Beliebte Hausregeln", desc: "Steuern und Strafen landen in der Mitte und gehören dem, der auf Frei Parken kommt. Genau auf Los gibt es doppeltes Gehalt, keine Versteigerung.", rules: { freeParking: "pot", goDouble: true, auction: false } },
  { id: "kurz", name: "Kurzspiel", desc: "Jeder kauft zu Beginn zwei zufällige Straßen, Hotels schon nach drei Häusern. Nach der zweiten Pleite gewinnt der Reichste.", rules: { startDeeds: 2, hotelAfter: 3, endMode: "bankrupt", endBankrupt: 2 } },
  { id: "zeit", name: "Feierabend-Runde", desc: "Nach 20 Runden ist Schluss – es gewinnt, wer am meisten besitzt (Geld, Straßen, Häuser).", rules: { endMode: "rounds", endRounds: 20 } },
  { id: "reich", name: "Großes Startgeld", desc: "Alle starten mit 2500 – mehr Käufe, schnellere Häuser.", rules: { startMoney: 2500 } }
];
const clampInt = (v, lo, hi, d) => { v = Math.round(+v); return Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d; };
export function normalizeRules(r) {
  const o = { ...DEFAULT_RULES, ...(r || {}) };
  o.startMoney = clampInt(o.startMoney, 0, 20000, 1500); o.salary = clampInt(o.salary, 0, 2000, 200);
  o.incomeTax = clampInt(o.incomeTax, 0, 2000, 200); o.luxuryTax = clampInt(o.luxuryTax, 0, 2000, 100);
  o.jailFine = clampInt(o.jailFine, 0, 500, 50); o.jailTries = clampInt(o.jailTries, 1, 5, 3);
  o.houses = clampInt(o.houses, 4, 99, 32); o.hotels = clampInt(o.hotels, 1, 40, 12); o.hotelAfter = clampInt(o.hotelAfter, 1, 4, 4);
  o.interest = clampInt(o.interest, 0, 50, 10); o.startDeeds = clampInt(o.startDeeds, 0, 5, 0);
  o.endBankrupt = clampInt(o.endBankrupt, 1, 5, 1); o.endRounds = clampInt(o.endRounds, 3, 200, 25);
  if (!["none", "pot", "pot500"].includes(o.freeParking)) o.freeParking = "none";
  if (!["last", "bankrupt", "rounds"].includes(o.endMode)) o.endMode = "last";
  for (const k of ["goDouble", "auction", "rentInJail", "evenBuild", "limitHouses", "doubleRent", "tripleJail"]) o[k] = !!o[k];
  return o;
}
/** Regeln, die für Menschen und Bots getrennt eingestellt werden können */
export const SPLIT_RULES = ["startMoney", "salary", "goDouble", "incomeTax", "luxuryTax", "auction", "jailFine", "jailTries", "rentInJail", "evenBuild", "doubleRent", "interest", "tripleJail", "startDeeds"];
/** Regeln, die nur beim Spielstart wirken (im laufenden Spiel gesperrt) */
export const SETUP_RULES = ["startMoney", "startDeeds", "hotelAfter"];
/** Regeln für Spieler p (Bots können eigene Werte haben) */
export const rulesOf = (G, p) => rulesFor(G, p);
/** Regeln im laufenden Spiel ändern */
export function changeRules(G, rules, bot, note) {
  G.fx = [];
  const ch = changeRulesBase(G, rules, bot, { split: SPLIT_RULES, locked: SETUP_RULES, normalize: normalizeRules });
  if (ch.length) { log(G, null, "Die Regeln wurden geändert" + (note ? ": " + note : "") + "."); fx(G, { k: "rules" }); }
  return ch;
}
export const presetRules = id => normalizeRules((RULE_PRESETS.find(p => p.id === id) || RULE_PRESETS[0]).rules);

// ---------------------------------------------------------------------
// Hilfen
// ---------------------------------------------------------------------
let RNG = Math.random;
export const setRandom = f => { RNG = f || Math.random; };
const rnd = () => RNG();
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
export const fmt = n => new Intl.NumberFormat("de-DE").format(n) + " €";
const pname = (G, p) => G.players[p].name;
function log(G, p, text) { text = duText(text); G.log.push({ p, text, t: G.turn }); if (G.log.length > 300) G.log.splice(0, G.log.length - 300); }
const fx = (G, e) => { G.fx.push(e); };
export const fieldName = i => FIELDS[i].name;
export const active = G => G.players.map((P, i) => i).filter(i => !G.players[i].bankrupt);
export const ownerOf = (G, i) => G.owner[i] == null ? null : G.owner[i];
export const housesOn = (G, i) => G.houses[i] || 0;
export const isHotel = (G, i) => (G.houses[i] || 0) > G.rules.hotelAfter;
export const owns = (G, p) => BUYABLE.filter(i => G.owner[i] === p);
export const hasMonopoly = (G, p, g) => GROUP_FIELDS[g].every(i => G.owner[i] === p);
export const groupHasBuildings = (G, g) => GROUP_FIELDS[g].some(i => (G.houses[i] || 0) > 0);
export const mortgageValue = i => Math.floor(FIELDS[i].price / 2);
export const unmortgageCost = (G, i, p = G.owner[i]) => Math.ceil(mortgageValue(i) * (1 + rulesFor(G, p).interest / 100));
export const interestOf = (G, i, p = G.owner[i]) => Math.ceil(mortgageValue(i) * rulesFor(G, p).interest / 100);
export const housePrice = i => GROUPS[FIELDS[i].group].house;
/** Häuser und Hotels eines Spielers */
export function buildings(G, p) {
  let houses = 0, hotels = 0;
  for (const i of owns(G, p)) { const n = G.houses[i] || 0; if (n > G.rules.hotelAfter) hotels++; else houses += n; }
  return { houses, hotels };
}
/** Häuser/Hotels in der Bank */
export function bankStock(G) {
  if (!G.rules.limitHouses) return { houses: Infinity, hotels: Infinity };
  let h = 0, H = 0;
  for (const i of BUYABLE) { const n = G.houses[i] || 0; if (n > G.rules.hotelAfter) H++; else h += n; }
  return { houses: G.rules.houses - h, hotels: G.rules.hotels - H };
}
/** Vermögen (für Spielende nach Zeit/Pleiten): Geld + Straßen (Hypothek halb) + Gebäude zum Kaufpreis */
export function wealth(G, p) {
  const P = G.players[p];
  if (P.bankrupt) return 0;
  let w = P.money;
  for (const i of owns(G, p)) {
    w += G.mortgaged[i] ? FIELDS[i].price - mortgageValue(i) : FIELDS[i].price;
    const n = G.houses[i] || 0;
    if (n) w += housePrice(i) * (n > G.rules.hotelAfter ? G.rules.hotelAfter + 1 : n);
  }
  return w;
}
/** Geld, das ein Spieler sofort beschaffen kann (Häuser zum halben Preis, Hypotheken) */
export function liquidity(G, p) {
  let v = G.players[p].money;
  for (const i of owns(G, p)) {
    const n = G.houses[i] || 0;
    if (n) v += Math.floor(housePrice(i) / 2) * (n > G.rules.hotelAfter ? G.rules.hotelAfter + 1 : n);
    if (!G.mortgaged[i]) v += mortgageValue(i);
  }
  return v;
}

// ---------------------------------------------------------------------
// Miete
// ---------------------------------------------------------------------
/** Miete für Feld i (dice = Augensumme, mult = Kartenaufschlag) */
export function rentOf(G, i, dice = 7, opt = {}) {
  const f = FIELDS[i], o = G.owner[i];
  if (o == null || G.mortgaged[i]) return 0;
  if (f.t === "street") {
    const n = G.houses[i] || 0;
    if (n) return f.rent[Math.min(5, n > G.rules.hotelAfter ? 5 : n)];
    return f.rent[0] * (rulesFor(G, o).doubleRent && hasMonopoly(G, o, f.group) ? 2 : 1);
  }
  if (f.t === "rail") { const n = RAILS.filter(r => G.owner[r] === o).length; return RAIL_RENT[n] * (opt.double ? 2 : 1); }
  if (f.t === "util") { const n = UTILS.filter(r => G.owner[r] === o).length; return dice * (opt.ten ? 10 : n >= 2 ? 10 : 4); }
  return 0;
}

// ---------------------------------------------------------------------
// Neues Spiel
// ---------------------------------------------------------------------
export function newGame({ rules, bot = null, players, start = null }) {
  const R = normalizeRules(rules), n = players.length;
  const G = {
    v: 1, rules: R, turn: 1, round: 1,
    players: players.map((p, i) => ({
      name: p.name || "Spieler " + (i + 1), color: p.color || PLAYER_COLORS[i % 6].c, token: p.token || TOKENS[i % TOKENS.length],
      bot: !!p.bot, level: p.level || "normal",
      money: R.startMoney, pos: GO, jail: false, jailTries: 0, cards: [], bankrupt: false, out: 0
    })),
    owner: {}, houses: {}, mortgaged: {},
    decks: { chance: shuffle(CHANCE.map(c => c.id)), chest: shuffle(CHEST.map(c => c.id)) },
    pot: 0, cur: 0, who: 0, phase: "roll", dice: null, doubles: 0, again: false, rolled: false,
    debts: [], auction: null, auctionQueue: [], buy: null, offer: null, card: null,
    lastTrade: {}, bankrupts: 0, winners: null, log: [], fx: []
  };
  setBotRules(G, bot, SPLIT_RULES, normalizeRules);
  G.players.forEach((P, p) => { P.money = rulesFor(G, p).startMoney; });
  G.cur = G.who = start != null ? start : Math.floor(rnd() * n);
  G.first = G.cur;
  const deeds = G.players.map((P, p) => rulesFor(G, p).startDeeds);
  if (Math.max(...deeds)) {   // Kurzspiel: jeder kauft zufällige Straßen
    const pool = shuffle(BUYABLE.slice());
    for (let k = 0; k < Math.max(...deeds); k++) for (let p = 0; p < n; p++) {
      if (k >= deeds[p]) continue;
      const i = pool.pop(); if (i == null) break;
      G.owner[i] = p; G.players[p].money -= FIELDS[i].price;
    }
  }
  log(G, null, "Neues Spiel. " + pname(G, G.cur) + " beginnt.");
  return G;
}
export function revive(G) { G.rules = normalizeRules(G.rules); reviveBot(G, SPLIT_RULES, normalizeRules); if (!G.fx) G.fx = []; if (!G.lastTrade) G.lastTrade = {}; return G; }

// ---------------------------------------------------------------------
// Geld und Ablauf
// ---------------------------------------------------------------------
/** Zahlung: reicht das Geld, sofort – sonst entsteht eine Schuld (to: Spieler oder null = Bank) */
function pay(G, from, to, amount, why, toPot = false) {
  if (amount <= 0) return;
  const P = G.players[from];
  if (P.money >= amount) {
    P.money -= amount;
    if (to != null) G.players[to].money += amount;
    else if (toPot && G.rules.freeParking !== "none") G.pot += amount;
    fx(G, { k: "pay", from, to, amount, why });
  } else G.debts.push({ p: from, to, amount, why, pot: toPot });
}
function receive(G, p, amount, why) { if (amount <= 0) return; G.players[p].money += amount; fx(G, { k: "get", p, amount, why }); }

/** Weiter nach einer Unterbrechung: Schulden → Versteigerungen → Kauf → nächster Wurf oder Zugende */
function resume(G) {
  G.debts = G.debts.filter(d => !G.players[d.p].bankrupt);
  if (checkOver(G)) return;
  if (G.debts.length) {
    const d = G.debts[0];
    if (G.players[d.p].money >= d.amount) { settle(G); return resume(G); }
    G.phase = "debt"; G.who = d.p; return;
  }
  if (G.auctionQueue.length && !G.auction) { startAuction(G, G.auctionQueue.shift(), null); return; }
  if (G.players[G.cur].bankrupt) G.buy = null;
  if (G.buy != null) { G.phase = "buy"; G.who = G.cur; return; }
  const P = G.players[G.cur];
  if (P.bankrupt) { nextTurn(G); return; }
  G.who = G.cur;
  G.phase = G.again && !P.jail ? "roll" : "post";
}
/** offene Schuld bezahlen */
function settle(G) {
  const d = G.debts.shift(), P = G.players[d.p];
  P.money -= d.amount;
  if (d.to != null) G.players[d.to].money += d.amount;
  else if (d.pot && G.rules.freeParking !== "none") G.pot += d.amount;
  fx(G, { k: "pay", from: d.p, to: d.to, amount: d.amount, why: d.why });
  log(G, d.p, pname(G, d.p) + " begleicht " + fmt(d.amount) + (d.to != null ? " an " + pname(G, d.to) : "") + ".");
}
function nextTurn(G) {
  if (checkOver(G)) return;
  const n = G.players.length;
  let p = G.cur;
  for (let k = 0; k < n; k++) {
    p = (p + 1) % n;
    if (p === G.first) G.round++;
    if (!G.players[p].bankrupt) break;
  }
  if (G.rules.endMode === "rounds" && G.round > G.rules.endRounds) { finish(G, "rounds"); return; }
  G.cur = G.who = p; G.phase = "roll"; G.dice = null; G.doubles = 0; G.again = false; G.rolled = false; G.buy = null; G.turn++;
  fx(G, { k: "turn", p });
}
function checkOver(G) {
  if (G.phase === "over") return true;
  const act = active(G);
  if (act.length <= 1) { finish(G, "last"); return true; }
  if (G.rules.endMode === "bankrupt" && G.bankrupts >= G.rules.endBankrupt) { finish(G, "bankrupt"); return true; }
  return false;
}
function finish(G, why) {
  G.phase = "over"; G.who = null; G.endWhy = why;
  const act = active(G);
  if (why === "last") G.winners = act.length ? [act[0]] : [];
  else { const best = Math.max(...act.map(p => wealth(G, p))); G.winners = act.filter(p => wealth(G, p) === best); }
  G.final = G.players.map((P, i) => ({ wealth: wealth(G, i), money: P.money, out: P.out }));
  log(G, null, "Spielende – " + G.winners.map(p => pname(G, p)).join(" und ") + (G.winners.length > 1 ? " gewinnen." : " gewinnt."));
  fx(G, { k: "over" });
}

// ---------------------------------------------------------------------
// Bewegung und Felder
// ---------------------------------------------------------------------
function moveBy(G, p, steps) {
  const P = G.players[p], from = P.pos;
  let to = (from + steps) % 40; if (to < 0) to += 40;
  P.pos = to;
  fx(G, { k: "move", p, from, to, steps });
  if (steps > 0 && from + steps >= 40) passGo(G, p, to === GO);
  return to;
}
function moveTo(G, p, to, viaGo = true) {
  const P = G.players[p], from = P.pos, steps = (to - from + 40) % 40;
  P.pos = to;
  fx(G, { k: "move", p, from, to, steps });
  if (viaGo && steps > 0 && from + steps >= 40) passGo(G, p, to === GO);
}
function passGo(G, p, exact) {
  const R = rulesFor(G, p), amt = R.salary * (exact && R.goDouble ? 2 : 1);
  receive(G, p, amt, "go");
  log(G, p, pname(G, p) + (exact ? " landet auf Los: " : " kommt über Los: ") + "+" + fmt(amt) + ".");
}
function toJail(G, p, why) {
  const P = G.players[p];
  P.pos = JAIL; P.jail = true; P.jailTries = 0;
  if (p === G.cur) { G.again = false; G.doubles = 0; }
  fx(G, { k: "jail", p });
  log(G, p, pname(G, p) + " muss ins Gefängnis" + (why ? " (" + why + ")" : "") + ".");
}
/** Feld auswerten, auf dem p gelandet ist */
function land(G, p, opt = {}) {
  const P = G.players[p], i = P.pos, f = FIELDS[i], R = G.rules;   // global: Frei Parken
  if (f.price) {
    const o = G.owner[i];
    if (o == null) { G.buy = i; return; }
    if (o === p) return;
    if (G.mortgaged[i]) { log(G, p, f.name + " ist mit einer Hypothek belastet – keine Miete."); return; }
    if (G.players[o].jail && !rulesFor(G, o).rentInJail) { log(G, p, pname(G, o) + " sitzt im Gefängnis – keine Miete."); return; }
    let dice = G.dice ? G.dice[0] + G.dice[1] : 7;
    if (opt.ten) { const d = [1 + Math.floor(rnd() * 6), 1 + Math.floor(rnd() * 6)]; dice = d[0] + d[1]; fx(G, { k: "dice", d, extra: true }); }
    const rent = rentOf(G, i, dice, opt);
    log(G, p, pname(G, p) + " zahlt " + fmt(rent) + " Miete für " + f.name + " an " + pname(G, o) + ".");
    pay(G, p, o, rent, "rent");
    return;
  }
  switch (f.t) {
    case "tax": {
      const amt = rulesFor(G, p)[f.key];
      log(G, p, pname(G, p) + " zahlt " + f.name + ": " + fmt(amt) + ".");
      pay(G, p, null, amt, "tax", true);
      break;
    }
    case "chance": case "chest": drawCard(G, p, f.t); break;
    case "gotojail": toJail(G, p); break;
    case "park":
      if (R.freeParking !== "none" && G.pot > 0) {
        const amt = G.pot; G.pot = 0;
        receive(G, p, amt, "pot");
        log(G, p, pname(G, p) + " räumt die Mitte ab: +" + fmt(amt) + ".");
        if (R.freeParking === "pot500") G.pot = 500;
      }
      break;
  }
}
function drawCard(G, p, deck) {
  const D = G.decks[deck];
  if (!D.length) { log(G, p, "Der Stapel ist leer."); return; }
  const id = D.shift(), c = CARD_BY_ID[id], P = G.players[p], R = G.rules;
  G.card = { id, deck, p };
  fx(G, { k: "card", p, id, deck });
  log(G, p, pname(G, p) + " zieht eine " + (deck === "chance" ? "Ereigniskarte" : "Gemeinschaftskarte") + ": „" + c.text + "“");
  if (c.k !== "free") D.push(id);   // unter den Stapel; Freikarten behält man
  switch (c.k) {
    case "move": moveTo(G, p, c.to); land(G, p); break;
    case "rail": { let to = RAILS.find(r => r > P.pos); if (to == null) to = RAILS[0]; moveTo(G, p, to); land(G, p, { double: true }); break; }
    case "util": { let to = UTILS.find(r => r > P.pos); if (to == null) to = UTILS[0]; moveTo(G, p, to); land(G, p, { ten: true }); break; }
    case "back": moveBy(G, p, -c.n); land(G, p); break;
    case "jail": toJail(G, p); break;
    case "free": P.cards.push(id); break;
    case "money":
      if (c.amount > 0) receive(G, p, c.amount, "card"); else pay(G, p, null, -c.amount, "card", true);
      break;
    case "repairs": {
      const b = buildings(G, p), amt = b.houses * c.house + b.hotels * c.hotel;
      if (amt) { log(G, p, pname(G, p) + " zahlt " + fmt(amt) + " für " + b.houses + " Häuser und " + b.hotels + " Hotels."); pay(G, p, null, amt, "card", true); }
      break;
    }
    case "each":
      for (const q of active(G)) {
        if (q === p) continue;
        if (c.amount < 0) pay(G, p, q, -c.amount, "card"); else pay(G, q, p, c.amount, "card");
      }
      break;
  }
}

// ---------------------------------------------------------------------
// Versteigerung
// ---------------------------------------------------------------------
function startAuction(G, i, starter) {
  const order = [], n = G.players.length, s = starter != null ? starter : G.cur;
  for (let k = 0; k < n; k++) { const q = (s + k) % n; if (!G.players[q].bankrupt) order.push(q); }
  G.auction = { field: i, high: 0, bidder: null, active: order, turn: 0 };
  G.phase = "auction"; G.who = order[0];
  fx(G, { k: "auction", field: i });
  log(G, null, FIELDS[i].name + " wird versteigert.");
}
function auctionNext(G) {
  const A = G.auction;
  const others = A.active.filter(q => q !== A.bidder);
  if (!others.length || !A.active.length) { endAuction(G); return; }
  // nächster Bieter: reihum, der Höchstbietende muss nicht bieten
  for (let k = 0; k < A.active.length + 1; k++) {
    A.turn = (A.turn + 1) % A.active.length;
    if (A.active[A.turn] !== A.bidder) break;
  }
  G.who = A.active[A.turn];
}
function endAuction(G) {
  const A = G.auction; G.auction = null;
  if (A.bidder != null) {
    G.players[A.bidder].money -= A.high;
    G.owner[A.field] = A.bidder;
    fx(G, { k: "buy", p: A.bidder, field: A.field, amount: A.high, auction: true });
    log(G, A.bidder, pname(G, A.bidder) + " ersteigert " + FIELDS[A.field].name + " für " + fmt(A.high) + ".");
  } else log(G, null, "Niemand bietet – " + FIELDS[A.field].name + " bleibt bei der Bank.");
  resume(G);
}

// ---------------------------------------------------------------------
// Bauen und Hypotheken
// ---------------------------------------------------------------------
export function canBuild(G, p, i) {
  const f = FIELDS[i], R = G.rules, even = rulesFor(G, p).evenBuild;
  if (f.t !== "street") return "Nur auf Straßen kann man bauen.";
  if (G.owner[i] !== p) return "Die Straße gehört dir nicht.";
  if (!hasMonopoly(G, p, f.group)) return "Du brauchst erst alle Straßen der Farbe " + GROUPS[f.group].name + ".";
  const gf = GROUP_FIELDS[f.group];
  if (gf.some(j => G.mortgaged[j])) return "Auf einer Straße dieser Farbe liegt eine Hypothek.";
  const n = G.houses[i] || 0;
  if (n > R.hotelAfter) return "Hier steht schon ein Hotel.";
  if (even && gf.some(j => (G.houses[j] || 0) < n)) return "Gleichmäßig bauen: erst die anderen Straßen der Farbe.";
  const st = bankStock(G);
  if (n === R.hotelAfter) { if (st.hotels <= 0) return "Die Bank hat keine Hotels mehr."; }
  else if (st.houses <= 0) return "Die Bank hat keine Häuser mehr.";
  if (G.players[p].money < housePrice(i)) return "Dafür fehlt dir das Geld (" + fmt(housePrice(i)) + ").";
  return null;
}
export function canSell(G, p, i) {
  const f = FIELDS[i], R = rulesFor(G, p);
  if (G.owner[i] !== p) return "Die Straße gehört dir nicht.";
  const n = G.houses[i] || 0;
  if (!n) return "Hier steht nichts.";
  if (R.evenBuild && GROUP_FIELDS[f.group].some(j => (G.houses[j] || 0) > n)) return "Gleichmäßig verkaufen: erst die anderen Straßen der Farbe.";
  return null;
}
export function canMortgage(G, p, i) {
  if (G.owner[i] !== p) return "Das gehört dir nicht.";
  if (G.mortgaged[i]) return "Darauf liegt schon eine Hypothek.";
  const f = FIELDS[i];
  if (f.group && groupHasBuildings(G, f.group)) return "Verkaufe erst die Häuser dieser Farbe.";
  return null;
}
export function canUnmortgage(G, p, i) {
  if (G.owner[i] !== p) return "Das gehört dir nicht.";
  if (!G.mortgaged[i]) return "Darauf liegt keine Hypothek.";
  if (G.players[p].money < unmortgageCost(G, i)) return "Dafür fehlt dir das Geld (" + fmt(unmortgageCost(G, i)) + ").";
  return null;
}
/** Wer darf gerade verwalten (bauen, Hypotheken)? */
const manager = G => G.phase === "debt" ? G.who : ["roll", "post", "buy"].includes(G.phase) ? G.cur : null;

// ---------------------------------------------------------------------
// Handel
// ---------------------------------------------------------------------
/** Angebot prüfen: { from, to, give: {fields, money, cards}, get: {...} } */
export function tradeError(G, o) {
  const A = G.players[o.from], B = G.players[o.to];
  if (o.from === o.to || !B || B.bankrupt) return "Mit wem willst du handeln?";
  const g = o.give, w = o.get;
  if (!g.fields.length && !w.fields.length && !g.money && !w.money && !g.cards.length && !w.cards.length && !w.debt) return "Das Angebot ist leer.";
  if (w.debt) {   // Schuldenerlass: nur der Gläubiger der offenen Schuld kann erlassen
    const d = debtBetween(G, o.from, o.to);
    if (!d) return "Schulden erlassen kann nur, wem du gerade Geld schuldest.";
    if (w.debt > d.amount) return "Mehr als " + fmt(d.amount) + " Schulden gibt es nicht.";
  }
  if (g.money < 0 || w.money < 0) return "Ungültiger Betrag.";
  for (const [side, pl, idx] of [[g, A, o.from], [w, B, o.to]]) {
    for (const i of side.fields) {
      if (G.owner[i] !== idx) return FIELDS[i].name + " gehört nicht " + pl.name + ".";
      if (FIELDS[i].group && groupHasBuildings(G, FIELDS[i].group)) return "Auf der Farbe von " + FIELDS[i].name + " stehen Häuser – erst verkaufen.";
    }
    for (const c of side.cards) if (!pl.cards.includes(c)) return pl.name + " hat diese Freikarte nicht.";
  }
  // Zinsen für übernommene Hypotheken
  const intA = w.fields.filter(i => G.mortgaged[i]).reduce((s, i) => s + interestOf(G, i, o.from), 0);
  const intB = g.fields.filter(i => G.mortgaged[i]).reduce((s, i) => s + interestOf(G, i, o.to), 0);
  if (A.money - g.money + w.money < intA) return A.name + " hat nicht genug Geld (inklusive Hypothekenzinsen).";
  if (B.money - w.money + g.money < intB) return B.name + " hat nicht genug Geld (inklusive Hypothekenzinsen).";
  if (g.money > A.money) return A.name + " hat nicht so viel Geld.";
  if (w.money > B.money) return B.name + " hat nicht so viel Geld.";
  return null;
}
/** Offene Schuld von p an q (nur die, die gerade fällig ist) */
export function debtBetween(G, p, q) {
  const d = G.debts[0];
  return d && d.p === p && d.to === q && d.to != null ? d : null;
}
function doTrade(G, o) {
  const A = G.players[o.from], B = G.players[o.to];
  if (o.get.debt) {
    const d = debtBetween(G, o.from, o.to);
    d.amount -= o.get.debt;
    fx(G, { k: "forgive", from: o.to, to: o.from, amount: o.get.debt });
    if (d.amount <= 0) G.debts.shift();
  }
  A.money += o.get.money - o.give.money; B.money += o.give.money - o.get.money;
  for (const i of o.give.fields) { if (G.mortgaged[i]) B.money -= interestOf(G, i, o.to); G.owner[i] = o.to; }
  for (const i of o.get.fields) { if (G.mortgaged[i]) A.money -= interestOf(G, i, o.from); G.owner[i] = o.from; }
  for (const c of o.give.cards) { A.cards.splice(A.cards.indexOf(c), 1); B.cards.push(c); }
  for (const c of o.get.cards) { B.cards.splice(B.cards.indexOf(c), 1); A.cards.push(c); }
  fx(G, { k: "trade", from: o.from, to: o.to, money: o.give.money - o.get.money, gave: o.give.fields.length, got: o.get.fields.length });
  log(G, o.from, pname(G, o.from) + " und " + pname(G, o.to) + " handeln: " + tradeText(G, o) + ".");
}
export function tradeText(G, o) {
  const side = s => [...s.fields.map(fieldName), s.money ? fmt(s.money) : null, ...s.cards.map(() => "Freikarte")].filter(Boolean).join(", ");
  const part = (n, s) => { const t = side(s); return t && s.debt ? n + " gibt " + t + " und erlässt " + fmt(s.debt) + " Schulden" : s.debt ? n + " erlässt " + fmt(s.debt) + " Schulden" : n + " gibt " + (t || "nichts"); };
  return part(pname(G, o.from), o.give) + ", " + part(pname(G, o.to), o.get);
}

// ---------------------------------------------------------------------
// Bankrott
// ---------------------------------------------------------------------
function goBankrupt(G, p) {
  const d = G.debts[0], P = G.players[p], to = d && d.p === p ? d.to : null;
  // Gebäude an die Bank (halber Preis)
  let cash = P.money;
  for (const i of owns(G, p)) { const n = G.houses[i] || 0; if (n) { cash += Math.floor(housePrice(i) / 2) * (n > G.rules.hotelAfter ? G.rules.hotelAfter + 1 : n); delete G.houses[i]; } }
  const props = owns(G, p);
  if (to != null) {
    const C = G.players[to];
    C.money += cash;
    for (const i of props) { G.owner[i] = to; if (G.mortgaged[i]) C.money -= Math.min(C.money, interestOf(G, i, to)); }
    C.cards.push(...P.cards);
    log(G, p, pname(G, p) + " ist pleite – alles geht an " + pname(G, to) + ".");
  } else {
    for (const i of props) { delete G.owner[i]; delete G.mortgaged[i]; }
    for (const c of P.cards) G.decks[CARD_BY_ID[c].id[0] === "c" ? "chance" : "chest"].push(c);
    log(G, p, pname(G, p) + " ist pleite – der Besitz geht an die Bank" + (G.rules.auction && props.length ? " und wird versteigert." : "."));
    if (G.rules.auction) G.auctionQueue.push(...props);
  }
  P.money = 0; P.cards = []; P.bankrupt = true; P.jail = false; P.out = ++G.bankrupts;
  G.debts = G.debts.filter(x => x.p !== p);
  if (G.auction) { G.auction.active = G.auction.active.filter(q => q !== p); }
  fx(G, { k: "bankrupt", p, to });
}

// ---------------------------------------------------------------------
// Aktionen
// ---------------------------------------------------------------------
const ACTIONS = {
  roll(G) {
    if (G.phase !== "roll") return "Jetzt kannst du nicht würfeln.";
    const p = G.cur, P = G.players[p], R = rulesFor(G, p);
    const d = [1 + Math.floor(rnd() * 6), 1 + Math.floor(rnd() * 6)], dbl = d[0] === d[1], sum = d[0] + d[1];
    G.dice = d; G.rolled = true; G.again = false;
    fx(G, { k: "dice", d, p });
    if (P.jail) {
      if (dbl) {
        P.jail = false; P.jailTries = 0;
        log(G, p, pname(G, p) + " würfelt einen Pasch (" + d.join("+") + ") und kommt frei.");
      } else {
        P.jailTries++;
        if (P.jailTries < R.jailTries) { log(G, p, pname(G, p) + " würfelt " + d.join("+") + " – kein Pasch, bleibt im Gefängnis."); G.phase = "post"; return; }
        log(G, p, pname(G, p) + " würfelt " + d.join("+") + " – nach dem " + R.jailTries + ". Versuch muss " + pname(G, p) + " " + fmt(R.jailFine) + " zahlen.");
        P.jail = false; P.jailTries = 0;
        pay(G, p, null, R.jailFine, "jail", true);
      }
      moveBy(G, p, sum); land(G, p); resume(G); return;
    }
    if (dbl) {
      G.doubles++;
      if (G.doubles >= 3 && R.tripleJail) { log(G, p, pname(G, p) + " würfelt den dritten Pasch in Folge!"); toJail(G, p, "drei Pasche"); resume(G); return; }
      G.again = true;
    }
    log(G, p, pname(G, p) + " würfelt " + d.join("+") + (dbl ? " (Pasch)" : "") + ".");
    moveBy(G, p, sum); land(G, p); resume(G);
  },
  jailPay(G) {
    const p = G.cur, P = G.players[p];
    if (G.phase !== "roll" || !P.jail) return "Du bist nicht im Gefängnis.";
    const fine = rulesFor(G, p).jailFine;
    if (P.money < fine) return "Dafür fehlt dir das Geld.";
    P.money -= fine; if (G.rules.freeParking !== "none") G.pot += fine;
    P.jail = false; P.jailTries = 0;
    fx(G, { k: "pay", from: p, to: null, amount: fine, why: "jail" }); fx(G, { k: "free", p });
    log(G, p, pname(G, p) + " zahlt " + fmt(fine) + " und ist frei.");
  },
  jailCard(G) {
    const p = G.cur, P = G.players[p];
    if (G.phase !== "roll" || !P.jail) return "Du bist nicht im Gefängnis.";
    if (!P.cards.length) return "Du hast keine Freikarte.";
    const c = P.cards.pop();
    G.decks[c[0] === "c" ? "chance" : "chest"].push(c);
    P.jail = false; P.jailTries = 0;
    fx(G, { k: "free", p });
    log(G, p, pname(G, p) + " nutzt die Freikarte und ist frei.");
  },
  buy(G) {
    if (G.phase !== "buy" || G.buy == null) return "Hier gibt es nichts zu kaufen.";
    const i = G.buy, p = G.cur, P = G.players[p], price = FIELDS[i].price;
    if (P.money < price) return "Dafür fehlt dir das Geld (" + fmt(price) + ").";
    P.money -= price; G.owner[i] = p; G.buy = null;
    fx(G, { k: "buy", p, field: i, amount: price });
    log(G, p, pname(G, p) + " kauft " + FIELDS[i].name + " für " + fmt(price) + ".");
    resume(G);
  },
  decline(G) {
    if (G.phase !== "buy" || G.buy == null) return "Hier gibt es nichts zu kaufen.";
    const i = G.buy; G.buy = null;
    if (rulesFor(G, G.cur).auction) { log(G, G.cur, pname(G, G.cur) + " kauft " + FIELDS[i].name + " nicht."); startAuction(G, i, G.cur); }
    else { log(G, G.cur, pname(G, G.cur) + " kauft " + FIELDS[i].name + " nicht."); resume(G); }
  },
  bid(G, { amount }) {
    const A = G.auction;
    if (G.phase !== "auction" || !A) return "Es läuft keine Versteigerung.";
    amount = Math.round(+amount);
    const p = G.who, P = G.players[p];
    if (!(amount > A.high)) return "Biete mehr als " + fmt(A.high) + ".";
    if (amount > P.money) return "So viel Geld hast du nicht.";
    A.high = amount; A.bidder = p;
    fx(G, { k: "bid", p, amount });
    log(G, p, pname(G, p) + " bietet " + fmt(amount) + ".");
    auctionNext(G);
  },
  pass(G) {
    const A = G.auction;
    if (G.phase !== "auction" || !A) return "Es läuft keine Versteigerung.";
    const p = G.who;
    A.active.splice(A.active.indexOf(p), 1);
    A.turn--;   // auctionNext rückt eins weiter
    fx(G, { k: "passbid", p });
    log(G, p, pname(G, p) + " steigt aus.");
    if (!A.active.length || (A.active.length === 1 && A.active[0] === A.bidder)) { endAuction(G); return; }
    if (A.active.every(q => q === A.bidder)) { endAuction(G); return; }
    auctionNext(G);
  },
  build(G, { field }) {
    const p = manager(G);
    if (p == null) return "Jetzt kannst du nicht bauen.";
    const err = canBuild(G, p, field);
    if (err) return err;
    G.players[p].money -= housePrice(field);
    G.houses[field] = (G.houses[field] || 0) + 1;
    const hotel = G.houses[field] > G.rules.hotelAfter;
    fx(G, { k: "build", p, field, hotel });
    log(G, p, pname(G, p) + " baut " + (hotel ? "ein Hotel" : "ein Haus") + " auf " + FIELDS[field].name + ".");
    afterManage(G);
  },
  sell(G, { field }) {
    const p = manager(G);
    if (p == null) return "Jetzt kannst du nicht verkaufen.";
    const err = canSell(G, p, field);
    if (err) return err;
    const n = G.houses[field], hotel = n > G.rules.hotelAfter;
    if (hotel && G.rules.limitHouses) {   // Hotel zurück: dafür Häuser aus der Bank, soweit vorhanden
      const st = bankStock(G), back = Math.min(G.rules.hotelAfter, st.houses + 0);
      const sold = n - back;
      G.houses[field] = back;
      G.players[p].money += Math.floor(housePrice(field) / 2) * sold;
    } else { G.houses[field] = n - 1; G.players[p].money += Math.floor(housePrice(field) / 2); }
    if (!G.houses[field]) delete G.houses[field];
    fx(G, { k: "sell", p, field });
    log(G, p, pname(G, p) + " verkauft " + (hotel ? "das Hotel" : "ein Haus") + " auf " + FIELDS[field].name + ".");
    afterManage(G);
  },
  mortgage(G, { field }) {
    const p = manager(G);
    if (p == null) return "Jetzt geht keine Hypothek.";
    const err = canMortgage(G, p, field);
    if (err) return err;
    G.mortgaged[field] = true; G.players[p].money += mortgageValue(field);
    fx(G, { k: "mortgage", p, field });
    log(G, p, pname(G, p) + " nimmt eine Hypothek auf " + FIELDS[field].name + " (+" + fmt(mortgageValue(field)) + ").");
    afterManage(G);
  },
  unmortgage(G, { field }) {
    const p = manager(G);
    if (p == null || G.phase === "debt") return "Jetzt kannst du keine Hypothek zurückzahlen.";
    const err = canUnmortgage(G, p, field);
    if (err) return err;
    G.players[p].money -= unmortgageCost(G, field); delete G.mortgaged[field];
    fx(G, { k: "unmortgage", p, field });
    log(G, p, pname(G, p) + " löst die Hypothek auf " + FIELDS[field].name + " ab.");
  },
  propose(G, { to, give, get }) {
    if (!["roll", "post", "buy", "debt"].includes(G.phase)) return "Jetzt kann nicht gehandelt werden.";
    const from = G.phase === "debt" ? G.who : G.cur;
    const o = { from, to, give: normSide(give), get: normSide(get) };
    const err = tradeError(G, o);
    if (err) return err;
    G.offer = { ...o, back: G.phase, backWho: G.who };
    G.phase = "offer"; G.who = to;
    fx(G, { k: "offer", from, to });
  },
  respond(G, { accept }) {
    if (G.phase !== "offer" || !G.offer) return "Es gibt kein Angebot.";
    const o = G.offer;
    G.offer = null; G.phase = o.back; G.who = o.backWho;
    G.lastTrade[o.from + ">" + o.to] = G.turn;
    if (accept) {
      const err = tradeError(G, o);
      if (err) { fx(G, { k: "tradeFail", from: o.from, to: o.to, err }); return null; }
      doTrade(G, o);
      if (G.phase === "debt") resume(G);
    } else {
      fx(G, { k: "decline", from: o.from, to: o.to });
      log(G, o.to, pname(G, o.to) + " lehnt das Angebot von " + pname(G, o.from) + " ab.");
    }
  },
  /** Gegenvorschlag auf ein Angebot: das alte gilt als abgelehnt, der Anbieter bekommt einmal den neuen Vorschlag */
  counter(G, { give, get }) {
    if (G.phase !== "offer" || !G.offer) return "Es gibt kein Angebot.";
    const old = G.offer;
    if (old.counter) return "Auf einen Gegenvorschlag gibt es keinen weiteren.";
    const o = { from: old.to, to: old.from, give: normSide(give), get: normSide({ ...get, debt: 0 }) };
    const err = tradeError(G, o);
    if (err) return err;
    G.lastTrade[old.from + ">" + old.to] = G.turn;
    log(G, old.to, pname(G, old.to) + " lehnt das Angebot von " + pname(G, old.from) + " ab und macht einen Gegenvorschlag.");
    G.offer = { ...o, back: old.back, backWho: old.backWho, counter: true };
    G.who = o.to;
    fx(G, { k: "offer", from: o.from, to: o.to, counter: true });
  },
  bankrupt(G) {
    if (G.phase !== "debt") return "Du hast keine Schulden.";
    goBankrupt(G, G.who);
    if (G.auction && !G.auction.active.length) endAuction(G);
    resume(G);
  },
  end(G) {
    if (G.phase !== "post") return G.phase === "roll" ? "Du musst erst würfeln." : "Jetzt kannst du den Zug nicht beenden.";
    G.buy = null;
    nextTurn(G);
  }
};
const normSide = s => ({ fields: [...new Set((s && s.fields) || [])].map(Number), money: Math.max(0, Math.round(+(s && s.money) || 0)), cards: ((s && s.cards) || []).slice(), debt: Math.max(0, Math.round(+(s && s.debt) || 0)) });
/** nach Verkaufen/Hypothek: reicht das Geld für die Schuld? */
function afterManage(G) {
  if (G.phase !== "debt") return;
  const d = G.debts[0];
  if (d && G.players[d.p].money >= d.amount) { settle(G); resume(G); }
}
export function act(G, a) {
  if (G.phase === "over") return "Das Spiel ist vorbei.";
  const f = ACTIONS[a && a.type];
  if (!f) return "Unbekannte Aktion.";
  G.fx = [];
  const before = ST.pre(G, STATS_H);
  const err = f(G, a);
  if (!err) try { ST.tally(G, a, before, STATS_H); } catch (e) { console.warn("Statistik", e); }
  return err || null;
}
/** Helfer für die Statistik */
const STATS_H = { wealth: (G, p) => wealth(G, p), housePrice: i => housePrice(i), mortgageValue: i => mortgageValue(i), unmortgageCost: (G, i, p) => unmortgageCost(G, i, p) };
export const statsRender = ST.render;
/** Kann der Spieler am Zug gerade verwalten (bauen, Hypotheken)? */
export const managerOf = manager;

// ---------------------------------------------------------------------
// Bots
// ---------------------------------------------------------------------
const GROUP_W = { lila: 0.7, hellblau: 1.0, pink: 1.15, orange: 1.45, rot: 1.35, gelb: 1.2, gruen: 1.1, blau: 1.15 };
/** Wert eines Besitzstands aus Sicht von p (own = Besitz-Zuordnung) */
function portfolio(G, p, own) {
  let v = 0;
  for (const i of BUYABLE) {
    if (own[i] !== p) continue;
    const f = FIELDS[i];
    v += f.price * (G.mortgaged[i] ? 0.6 : 1);
  }
  for (const g of GROUP_ORDER) {
    const gf = GROUP_FIELDS[g], mine = gf.filter(i => own[i] === p).length;
    const sum = gf.reduce((s, i) => s + FIELDS[i].price, 0);
    if (mine === gf.length) v += sum * 2.2 * GROUP_W[g];
    else if (mine === gf.length - 1) v += sum * 0.3 * GROUP_W[g];   // fast vollständig
    else if (mine && gf.some(i => own[i] != null && own[i] !== p)) v += 20 * mine;   // Sperrwert
  }
  const rails = RAILS.filter(i => own[i] === p).length; v += [0, 0, 60, 160, 300][rails];
  const utils = UTILS.filter(i => own[i] === p).length; if (utils === 2) v += 60;
  return v;
}
/** Bedrohung: vollständige Gruppen der Gegner */
function threat(G, p, own) {
  let t = 0;
  for (const g of GROUP_ORDER) {
    const gf = GROUP_FIELDS[g], o = own[gf[0]];
    if (o != null && o !== p && !G.players[o].bankrupt && gf.every(i => own[i] === o)) t += gf.reduce((s, i) => s + FIELDS[i].price, 0) * 1.6 * GROUP_W[g];
  }
  return t;
}
/** Wie gut ist ein Tausch für p? (positiv = gut) */
export function tradeScore(G, p, o) {
  const own = { ...G.owner };
  for (const i of o.give.fields) own[i] = o.to;
  for (const i of o.get.fields) own[i] = o.from;
  const before = portfolio(G, p, G.owner) - threat(G, p, G.owner);
  const after = portfolio(G, p, own) - threat(G, p, own);
  const sign = p === o.from ? 1 : -1;
  let money = sign * (o.get.money - o.give.money);
  if (o.get.debt) {
    const d = debtBetween(G, o.from, o.to);
    const collectible = d ? Math.min(o.get.debt, Math.max(0, liquidity(G, o.from))) : o.get.debt;
    money += sign > 0 ? o.get.debt : -collectible;
  }
  const cards = sign * (o.get.cards.length - o.give.cards.length) * 30;
  // Zinsen für Hypotheken, die p übernimmt
  const takes = p === o.from ? o.get.fields : o.give.fields;
  money -= takes.filter(i => G.mortgaged[i]).reduce((s, i) => s + interestOf(G, i, p), 0);
  // Geld ist weniger wert, wenn man viel davon hat – knappes Geld mehr
  const cash = G.players[p].money;
  money *= cash < 300 ? 1.4 : cash < 800 ? 1.1 : cash < 1500 ? 0.9 : cash < 3000 ? 0.7 : 0.55;
  if (money < 0 && cash + money < 150) money *= 1.6;
  return after - before + money + cards;
}
/** Bot in Schulden: Besitz gegen Schuldenerlass anbieten (einmal je Schuld) */
function debtDeal(G, p, d) {
  if (d.to == null || G.players[d.to].bankrupt) return null;
  const key = G.turn + ":" + d.to + ":" + d.why;
  if (G.debtTried === key) return null;
  const P = G.players[p];
  // nur, wenn sonst Häuser verkauft oder vollständige Farben belastet werden müssten
  const loose = owns(G, p).filter(i => !G.mortgaged[i] && !(FIELDS[i].group && hasMonopoly(G, p, FIELDS[i].group))).reduce((s, i) => s + mortgageValue(i), 0);
  if (P.money + loose >= d.amount) return null;
  G.debtTried = key;
  const q = d.to, mine = owns(G, p).filter(i => !(FIELDS[i].group && groupHasBuildings(G, FIELDS[i].group)));
  let best = null;
  for (const i of mine) {
    for (const f of [1, 0.8, 0.6, 0.4]) {
      const amt = Math.min(d.amount, Math.round(FIELDS[i].price * f * (G.mortgaged[i] ? 0.55 : 1.15) / 10) * 10);
      if (amt <= 0) continue;
      const o = { from: p, to: q, give: { fields: [i], money: 0, cards: [] }, get: { fields: [], money: 0, cards: [], debt: amt } };
      if (tradeError(G, o)) continue;
      const mineS = tradeScore(G, p, o), theirs = tradeScore(G, q, o);
      if (mineS < -40) continue;
      if (theirs < (G.players[q].bot ? 12 : 25)) continue;
      if (!best || mineS > best.s) best = { o, s: mineS };
      break;
    }
  }
  return best ? { type: "propose", to: q, give: best.o.give, get: best.o.get } : null;
}
export function botAccepts(G, p, o) {
  const P = G.players[p];
  const need = P.level === "easy" ? -25 : 12;
  return tradeScore(G, p, o) >= need;
}
/** Reserve, die ein Bot nicht unterschreiten will */
function reserve(G, p) {
  const others = active(G).filter(q => q !== p);
  let maxRent = 0;
  for (const i of BUYABLE) { const o = G.owner[i]; if (o != null && o !== p && others.includes(o)) maxRent = Math.max(maxRent, rentOf(G, i, 8)); }
  const unowned = BUYABLE.filter(i => G.owner[i] == null).length;
  return Math.min(500, Math.max(unowned > 14 ? 60 : 120, Math.round(maxRent * 0.45)));
}
/** Wert eines Feldes für p (Kauf/Versteigerung) */
function fieldValue(G, p, i) {
  const own = { ...G.owner };
  const base = portfolio(G, p, own) - threat(G, p, own);
  own[i] = p;
  const mine = portfolio(G, p, own) - threat(G, p, own);
  // Sperrwert: würde jemand anderes damit eine Gruppe vollenden?
  let block = 0;
  for (const q of active(G)) { if (q === p) continue; const o2 = { ...G.owner, [i]: q }; block = Math.max(block, threat(G, p, o2) - threat(G, p, G.owner)); }
  return Math.max(FIELDS[i].price * 0.8, mine - base) + block * 0.5;
}
/** Geld beschaffen: was zuerst verkaufen/belasten? */
function raiseStep(G, p) {
  // 1. Hypotheken auf Straßen ohne vollständige Gruppe, Werke, Bahnhöfe (billigste zuerst)
  const mine = owns(G, p);
  const loose = mine.filter(i => !G.mortgaged[i] && !canMortgage(G, p, i) && !(FIELDS[i].group && hasMonopoly(G, p, FIELDS[i].group)))
    .sort((a, b) => FIELDS[a].price - FIELDS[b].price);
  if (loose.length) return { type: "mortgage", field: loose[0] };
  // 2. Häuser verkaufen (das höchste Haus zuerst)
  const withH = mine.filter(i => (G.houses[i] || 0) > 0 && !canSell(G, p, i)).sort((a, b) => (G.houses[b] - G.houses[a]) || (housePrice(a) - housePrice(b)));
  if (withH.length) return { type: "sell", field: withH[0] };
  // 3. Hypotheken auf vollständigen Gruppen
  const rest = mine.filter(i => !G.mortgaged[i] && !canMortgage(G, p, i)).sort((a, b) => FIELDS[a].price - FIELDS[b].price);
  if (rest.length) return { type: "mortgage", field: rest[0] };
  return null;
}
/** Bauen/Hypotheken ablösen, wenn genug Geld da ist */
function manageStep(G, p) {
  const P = G.players[p], res = reserve(G, p);
  // Hypotheken auf vollständigen Gruppen zuerst ablösen
  const mort = owns(G, p).filter(i => G.mortgaged[i]).sort((a, b) => {
    const ga = FIELDS[a].group && hasMonopoly(G, p, FIELDS[a].group) ? 0 : 1, gb = FIELDS[b].group && hasMonopoly(G, p, FIELDS[b].group) ? 0 : 1;
    return ga - gb || FIELDS[a].price - FIELDS[b].price;
  });
  for (const i of mort) if (P.money - unmortgageCost(G, i) >= res + 100 && (FIELDS[i].group && hasMonopoly(G, p, FIELDS[i].group) || P.money > 900)) return { type: "unmortgage", field: i };
  // Bauen: auf der besten Gruppe die Straße mit den wenigsten Häusern
  const groups = GROUP_ORDER.filter(g => hasMonopoly(G, p, g) && !GROUP_FIELDS[g].some(i => G.mortgaged[i]));
  groups.sort((a, b) => GROUP_W[b] - GROUP_W[a]);
  for (const g of groups) {
    const gf = GROUP_FIELDS[g].slice().sort((a, b) => (G.houses[a] || 0) - (G.houses[b] || 0) || FIELDS[b].price - FIELDS[a].price);
    for (const i of gf) if (!canBuild(G, p, i) && P.money - housePrice(i) >= res) return { type: "build", field: i };
  }
  return null;
}
/** Tauschangebot eines Bots (oder null) */
function tradeIdea(G, p) {
  const P = G.players[p];
  if (P.level === "easy" && rnd() < 0.6) return null;
  const mineAll = owns(G, p);
  const okFor = (q, theirs) => theirs >= (G.players[q].bot ? 12 : 30);
  /** bestes Angebot: p bekommt want von q, gibt dafür Felder und/oder Geld */
  function search(q, want, need) {
    // Was könnte p hergeben? Einzelne Straßen und ganze Lücken, die q zu einer Gruppe fehlen
    const gives = mineAll.filter(j => !want.includes(j) && !(FIELDS[j].group && groupHasBuildings(G, FIELDS[j].group)) && !(FIELDS[j].group && want.some(w => FIELDS[w].group === FIELDS[j].group))).map(j => [j]);
    for (const g2 of GROUP_ORDER) {
      const gf2 = GROUP_FIELDS[g2];
      if (!gf2.some(i => G.owner[i] === q) || groupHasBuildings(G, g2) || want.some(w => FIELDS[w].group === g2)) continue;
      const lack = gf2.filter(i => G.owner[i] !== q);
      if (lack.length > 1 && lack.every(i => G.owner[i] === p)) gives.push(lack);
    }
    let best = null;
    for (const give of [[], ...gives]) {
      for (const m of [0, 50, 100, 150, 200, 300, 400, 600, 800, 1000, 1300]) {
        for (const dir of give.length ? [1, -1] : [1]) {
          if (!give.length && m === 0) continue;
          const o = { from: p, to: q, give: { fields: give, money: dir > 0 ? m : 0, cards: [] }, get: { fields: want, money: dir < 0 ? m : 0, cards: [] } };
          if (P.money - o.give.money < reserve(G, p) + 50 || tradeError(G, o)) continue;
          const mineS = tradeScore(G, p, o);
          if (mineS < need) continue;
          const theirs = tradeScore(G, q, o);
          if (okFor(q, theirs) && (!best || mineS > best.s)) best = { o, s: mineS };
          if (m === 0) break;
        }
      }
    }
    return best;
  }
  const recent = q => { const last = G.lastTrade[p + ">" + q]; return last != null && G.turn - last < 4 * G.players.length; };
  // 1. Gruppe vervollständigen, wenn alle fehlenden Straßen bei einem Mitspieler liegen
  for (const g of GROUP_ORDER) {
    const gf = GROUP_FIELDS[g];
    const mine = gf.filter(i => G.owner[i] === p);
    if (!mine.length || mine.length === gf.length) continue;
    const missing = gf.filter(i => G.owner[i] !== p);
    if (missing.some(i => G.owner[i] == null) || groupHasBuildings(G, g)) continue;
    const holders = [...new Set(missing.map(i => G.owner[i]))];
    if (holders.length !== 1) continue;
    const q = holders[0];
    if (G.players[q].bankrupt || recent(q)) continue;
    const best = search(q, missing, 40);
    if (best) return { type: "propose", to: q, give: best.o.give, get: best.o.get };
  }
  // 2. Ein Stück näher heran: bei zwei Besitzern das Teil eines Besitzers holen (ab Runde 6)
  if (G.round < 6) return null;
  for (const g of GROUP_ORDER) {
    const gf = GROUP_FIELDS[g];
    const mine = gf.filter(i => G.owner[i] === p);
    if (!mine.length || mine.length === gf.length) continue;
    const missing = gf.filter(i => G.owner[i] !== p);
    if (missing.some(i => G.owner[i] == null) || groupHasBuildings(G, g)) continue;
    const holders = [...new Set(missing.map(i => G.owner[i]))];
    if (holders.length < 2) continue;
    for (const q of holders) {
      if (G.players[q].bankrupt || recent(q)) continue;
      const best = search(q, missing.filter(i => G.owner[i] === q), 25);
      if (best) return { type: "propose", to: q, give: best.o.give, get: best.o.get };
    }
  }
  return null;
}
/** Nächste Aktion für den Bot G.who */
export function botAction(G) {
  const p = G.who, P = G.players[p], R = rulesFor(G, p), easy = P.level === "easy";
  switch (G.phase) {
    case "offer": return { type: "respond", accept: botAccepts(G, p, G.offer) };
    case "auction": {
      const A = G.auction, v = fieldValue(G, p, A.field) * (easy ? 0.85 : 1) * (0.92 + rnd() * 0.16);
      const cap = Math.min(v, P.money - Math.min(reserve(G, p), P.money * 0.3));
      const step = A.high < 100 ? 10 : A.high < 400 ? 20 : 50;
      const next = Math.max(A.high + step, A.high ? 0 : Math.round(FIELDS[A.field].price * 0.4 / 10) * 10);
      if (next <= cap) return { type: "bid", amount: next };
      return { type: "pass" };
    }
    case "debt": {
      const d = G.debts[0];
      const deal = debtDeal(G, p, d);
      if (deal) return deal;
      if (liquidity(G, p) < d.amount) return { type: "bankrupt" };
      return raiseStep(G, p) || { type: "bankrupt" };
    }
    case "buy": {
      const i = G.buy, price = FIELDS[i].price, val = fieldValue(G, p, i);
      const res = reserve(G, p);
      if (P.money >= price && (P.money - price >= res || val > price * 1.6 && P.money - price >= 0)) return { type: "buy" };
      if (P.money < price && val > price * 1.6 && liquidity(G, p) - price > res) { const s = raiseStep(G, p); if (s && s.type === "mortgage") return s; }
      return { type: "decline" };
    }
    case "roll": {
      if (G.offerTried !== G.turn + ":" + p) { G.offerTried = G.turn + ":" + p; const t = tradeIdea(G, p); if (t) return t; }
      const m = manageStep(G, p); if (m) return m;
      if (P.jail) {
        const unowned = BUYABLE.filter(i => G.owner[i] == null).length;
        const early = unowned > 8;
        if (P.cards.length && early) return { type: "jailCard" };
        if (early && P.money >= R.jailFine + reserve(G, p)) return { type: "jailPay" };
      }
      return { type: "roll" };
    }
    case "post": {
      const m = manageStep(G, p); if (m) return m;
      return { type: "end" };
    }
  }
  return null;
}
