// =====================================================================
// Monopoly Wirtschaft – Regeln, Markt, Spielablauf und Bots (ohne Oberfläche).
// Grundlage ist der Monopoly-Ablauf (würfeln, kaufen, ausbauen, Miete, Handel, Pleite).
// Dazu kommt eine kleine Volkswirtschaft:
//   · Konjunktur (Krise … Boom), Leitzins, Jahreszeiten, Energie- und CO₂-Preis
//   · acht Branchen mit Aktienkurs – der Kurs bestimmt die Mieten der Firmen
//   · Aktien (Dividende), Kredite (Zinsen), Guthabenzinsen, Umsatz der Firmen
//   · Energie: Firmen verbrauchen Strom und Wärme (im Winter mehr), Kraftwerke erzeugen
//   · Steuern mit Wahl: ehrlich, Steuerberater oder tricksen – mit Prüfungsrisiko
//   · Aktien sind Beteiligungen: begrenzte Stückzahl je Branche, Gewinnbeteiligung an den Mieten,
//     feindliche Übernahme mit Aktienmehrheit
//   · Gewinnsteuer in jeder Quartalsabrechnung, Kreditzins nach Bonität, Kreditklemme
//   · Insolvenzverfahren: Gläubiger bekommen Geld (Quote), Firmen werden versteigert
// Quartalsabrechnung: jedes Mal beim Überqueren des Quartalsbeginns (Start).
// Markt: nach jeder vollen Runde. Jahreszeit: alle zwei Runden.
// Phasen: roll · buy · auction · tax · debt · post · offer · over
// =====================================================================
import { rulesFor, setBotRules, reviveBot, changeRules as changeRulesBase } from "./rules-split.js?v=1";
import * as ST from "./mono-stats.js?v=2";
import { FIELDS, SECTORS, SECTOR_ORDER, SECTOR_FIELDS, CYCLE, SEASONS, PLANTS, PLANT_FIELDS, UTILS, PLANT_RENT, NEWS, CHANCE, CARD_BY_ID, JAIL, GO, BUYABLE, PLAYER_COLORS, TOKENS } from "./wirt-data.js?v=1";
export { FIELDS, SECTORS, SECTOR_ORDER, SECTOR_FIELDS, CYCLE, SEASONS, PLANTS, PLANT_FIELDS, PLANT_RENT, UTILS, NEWS, CHANCE, CARD_BY_ID, JAIL, BUYABLE, PLAYER_COLORS, TOKENS };
export { TOKEN_NAME } from "./wirt-data.js?v=1";
import { duText } from "./du-text.js?v=1";
export { duText };

// ---------------------------------------------------------------------
// Regeln
// ---------------------------------------------------------------------
export const DEFAULT_RULES = {
  startMoney: 1500, salary: 200, goDouble: false,
  auction: true, jailFine: 50, jailTries: 3, rentInJail: true,
  evenBuild: true, limitHouses: false, houses: 32, hotels: 12, hotelAfter: 4,
  doubleRent: true, interest: 10, tripleJail: true, startDeeds: 0,
  endMode: "rounds", endBankrupt: 1, endRounds: 24,
  // Wirtschaft
  market: true,          // Konjunktur und Kurse bewegen sich
  volatility: 100,       // Schwankung der Kurse in Prozent
  startRate: 3,          // Leitzins zu Beginn
  stockFee: 2,           // Gebühr beim Aktienhandel (Prozent)
  divRate: 4,            // Dividende je Quartal (Prozent des Kurswerts)
  savings: true,         // Zinsen auf Guthaben
  loans: true, loanSpread: 4, loanLimit: 50,   // Kredit: Zinsaufschlag, Rahmen in Prozent der Werte
  energy: true, energyCost: 100,               // Energiekosten (Prozent)
  umsatz: 10,            // Umsatz der Firmen je Quartal (Prozent der aktuellen Miete)
  incomeTax: 10, wealthTax: 2,                 // Prozent
  evasion: true, auditBase: 20, penalty: 200,  // Tricksen erlaubt, Prüfungschance, Strafe in Prozent
  advisor: true,         // Steuerberater
  profitTax: 50,         // Gewinnsteuer je Quartal: Spitzensatz (halber Satz für die ersten 800 € über dem Freibetrag)
  rentLink: 30,          // wie stark die Miete der Marktstimmung einer Branche folgt (Prozent)
  shareCap: 20,          // Aktien je Branche
  profitShare: 3,        // Gewinnbeteiligung je Aktie: Prozent jeder Miete der Branche
  seedMoney: 1000,       // Startdepot: Geld nur für Aktien (ohne Gebühr)
  takeover: true, takeoverQuota: 75, takeoverPremium: 150,   // feindliche Übernahme: nötiger Aktienanteil, Preis in Prozent des Kaufpreises
  bankSale: 6,           // ab dieser Runde versteigert die Bank nach jeder Runde eine freie Firma (0 = nie)
  rating: true,          // Kreditzins nach Bonität, Kreditklemme in der Krise
  estate: true           // Insolvenzverfahren statt „alles an den Gläubiger“
};
export const RULE_PRESETS = [
  { id: "standard", name: "Wirtschaft", desc: "Konjunktur, Börse mit Startdepot und Übernahmen, Energie, Gewinnsteuer mit Prüfungsrisiko. Nach 24 Runden gewinnt das größte Vermögen.", rules: {} },
  { id: "ruhig", name: "Ruhige Märkte", desc: "Halbe Kursschwankung, keine Steuertricks, keine Übernahmen – gut zum Kennenlernen.", rules: { volatility: 50, evasion: false, takeover: false } },
  { id: "wild", name: "Börsenkrieg", desc: "Doppelte Kursschwankung, höhere Dividenden, billiger Aktienhandel und Übernahme schon mit einfacher Mehrheit.", rules: { volatility: 200, divRate: 6, stockFee: 1, takeoverQuota: 51, seedMoney: 1500 } },
  { id: "klassisch", name: "Bis zur Pleite", desc: "Wie das klassische Spiel: Es gewinnt, wer als Letzter übrig ist. Wer pleitegeht, verliert alles an den Gläubiger.", rules: { endMode: "last", estate: false } },
  { id: "gruen", name: "Energiewende", desc: "Teure Energie: Energiekosten ×1,5 – Kraftwerke und Wärmedämmung lohnen sich doppelt.", rules: { energyCost: 150 } }
];
const clampInt = (v, lo, hi, d) => { v = Math.round(+v); return Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d; };
export function normalizeRules(r) {
  const o = { ...DEFAULT_RULES, ...(r || {}) }, D = DEFAULT_RULES;
  for (const [k, lo, hi] of [["startMoney", 0, 20000], ["salary", 0, 2000], ["jailFine", 0, 500], ["jailTries", 1, 5], ["houses", 4, 99], ["hotels", 1, 40], ["hotelAfter", 1, 4],
    ["interest", 0, 50], ["startDeeds", 0, 5], ["endBankrupt", 1, 5], ["endRounds", 4, 200], ["volatility", 0, 300], ["startRate", 0, 10], ["stockFee", 0, 20], ["divRate", 0, 20],
    ["loanSpread", 0, 20], ["loanLimit", 0, 100], ["energyCost", 0, 300], ["umsatz", 0, 50], ["incomeTax", 0, 50], ["wealthTax", 0, 20], ["auditBase", 0, 100], ["penalty", 100, 500],
    ["profitTax", 0, 60], ["rentLink", 0, 100], ["shareCap", 8, 40], ["profitShare", 0, 5], ["takeoverPremium", 100, 300], ["takeoverQuota", 51, 100], ["seedMoney", 0, 5000], ["bankSale", 0, 50]])
    o[k] = clampInt(o[k], lo, hi, D[k]);
  if (!["last", "bankrupt", "rounds"].includes(o.endMode)) o.endMode = "rounds";
  for (const k of ["goDouble", "auction", "rentInJail", "evenBuild", "limitHouses", "doubleRent", "tripleJail", "market", "savings", "loans", "energy", "evasion", "advisor", "takeover", "rating", "estate"]) o[k] = !!o[k];
  return o;
}
export const SPLIT_RULES = ["startMoney", "salary", "goDouble", "auction", "jailFine", "jailTries", "rentInJail", "evenBuild", "doubleRent", "interest", "tripleJail", "startDeeds",
  "stockFee", "divRate", "savings", "loans", "loanSpread", "loanLimit", "energyCost", "umsatz", "incomeTax", "wealthTax", "evasion", "auditBase", "penalty", "advisor", "profitTax", "seedMoney"];
export const SETUP_RULES = ["startMoney", "startDeeds", "hotelAfter", "startRate", "seedMoney"];
export const rulesOf = (G, p) => rulesFor(G, p);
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
const gauss = () => { let s = 0; for (let k = 0; k < 6; k++) s += rnd(); return (s - 3) / Math.sqrt(0.5); };
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const r10 = x => Math.round(x / 10) * 10;
export const fmt = n => new Intl.NumberFormat("de-DE").format(Math.round(n)) + " €";
export const pct = n => (n > 0 ? "+" : "") + (Math.round(n * 10) / 10).toLocaleString("de-DE") + " %";
const pname = (G, p) => G.players[p].name;
function log(G, p, text) { text = duText(text); G.log.push({ p, text, t: G.turn }); if (G.log.length > 300) G.log.splice(0, G.log.length - 300); }
const fx = (G, e) => { G.fx.push(e); };
export const fieldName = i => FIELDS[i].name;
export const active = G => G.players.map((P, i) => i).filter(i => !G.players[i].bankrupt);
export const owns = (G, p) => BUYABLE.filter(i => G.owner[i] === p);
export const hasMonopoly = (G, p, g) => SECTOR_FIELDS[g].every(i => G.owner[i] === p);
export const groupHasBuildings = (G, g) => SECTOR_FIELDS[g].some(i => (G.houses[i] || 0) > 0);
export const mortgageValue = i => Math.floor(FIELDS[i].price / 2);
export const unmortgageCost = (G, i, p = G.owner[i]) => Math.ceil(mortgageValue(i) * (1 + rulesFor(G, p).interest / 100));
export const interestOf = (G, i, p = G.owner[i]) => Math.ceil(mortgageValue(i) * rulesFor(G, p).interest / 100);
export const housePrice = i => SECTORS[FIELDS[i].group].house;
export const isHotel = (G, i) => (G.houses[i] || 0) > G.rules.hotelAfter;
export function buildings(G, p) {
  let houses = 0, hotels = 0;
  for (const i of owns(G, p)) { const n = G.houses[i] || 0; if (n > G.rules.hotelAfter) hotels++; else houses += n; }
  return { houses, hotels };
}
export function bankStock(G) {
  if (!G.rules.limitHouses) return { houses: Infinity, hotels: Infinity };
  let h = 0, H = 0;
  for (const i of BUYABLE) { const n = G.houses[i] || 0; if (n > G.rules.hotelAfter) H++; else h += n; }
  return { houses: G.rules.houses - h, hotels: G.rules.hotels - H };
}
const levels = (G, i) => { const n = G.houses[i] || 0; return n > G.rules.hotelAfter ? G.rules.hotelAfter + 1 : n; };

// ---------------------------------------------------------------------
// Markt
// ---------------------------------------------------------------------
export const cycleOf = G => CYCLE[G.market.cycle];
export const seasonOf = G => SEASONS[G.market.season];
/** Ausbaustufen einer Branche (Konzernzentrale = 5) */
export const sectorLevels = (G, s) => SECTOR_FIELDS[s].reduce((n, i) => n + levels(G, i), 0);
/** Substanz einer Branche: Ausbau und eine vollständige Branche in einer Hand machen die Aktie wertvoller */
export function fundOf(G, s) {
  const gf = SECTOR_FIELDS[s], o = G.owner[gf[0]];
  return 1 + 0.04 * sectorLevels(G, s) + (o != null && gf.every(i => G.owner[i] === o) ? 0.1 : 0);
}
/** Aktienkurs = Marktstimmung (Index) × Substanz */
export const price = (G, s) => Math.max(1, Math.round(G.market.idx[s] * fundOf(G, s)));
export const shareValue = (G, p) => SECTOR_ORDER.reduce((v, s) => v + (G.players[p].shares[s] || 0) * price(G, s), 0);
/** Aktien im Umlauf und bei der Bank */
export const sharesOut = (G, s) => G.players.reduce((n, P) => n + (P.bankrupt ? 0 : P.shares[s] || 0), 0);
export const sharesFree = (G, s) => Math.max(0, G.rules.shareCap - sharesOut(G, s));
/** Für eine Übernahme nötige Aktien (Standard: Dreiviertelmehrheit) */
export const majority = G => Math.max(Math.floor(G.rules.shareCap / 2) + 1, Math.ceil(G.rules.shareCap * G.rules.takeoverQuota / 100));
/** Gewinnbeteiligung je Aktie (Anteil der Miete), höchstens 60 % für alle Aktien zusammen */
export const cutRate = G => Math.min(G.rules.profitShare, 60 / G.rules.shareCap) / 100;
/** Mietfaktor einer Branche: Konjunktur × gedämpfte Marktstimmung */
export function rentK(G, s) {
  const M = G.market, link = G.rules.rentLink / 100;
  return Math.max(0.6, Math.min(1.35, 1 + (M.idx[s] / 100 - 1) * link)) * CYCLE[M.cycle].rent;
}
/** Kursänderung seit der letzten Runde in Prozent */
export function change(G, s) { const h = G.market.hist[s]; return h.length > 1 ? (h[h.length - 1] / h[h.length - 2] - 1) * 100 : 0; }
function newMarket(R) {
  const idx = {}, hist = {};
  for (const s of SECTOR_ORDER) { idx[s] = 100; hist[s] = [100]; }
  return { cycle: 2, rate: R.startRate, energy: 100, co2: 1, season: 0, idx, hist, ehist: [100], chist: [2], news: [] };
}
/** Nach jeder vollen Runde: Konjunktur, Leitzins, Energie, Kurse */
function marketTick(G) {
  const M = G.market, R = G.rules;
  M.season = Math.floor((G.round - 1) / 2) % 4;
  if (!R.market) { fx(G, { k: "market" }); return; }
  const vf = R.volatility / 100;
  // Konjunktur (Markov-Kette mit Hang zur Mitte)
  const up = [0.38, 0.22, 0.17, 0][M.cycle], down = [0, 0.12, 0.17, 0.33][M.cycle], r = rnd(), old = M.cycle;
  if (r < up) M.cycle++; else if (r < up + down) M.cycle--;
  if (M.cycle !== old) log(G, null, "Die Konjunktur dreht: " + CYCLE[M.cycle].name + ".");
  // Leitzins: in der Krise senken, im Boom erhöhen
  const cy = CYCLE[M.cycle].id;
  if (cy === "boom" && rnd() < 0.35) M.rate = Math.min(10, M.rate + 1);
  else if (cy === "krise" && rnd() < 0.45) M.rate = Math.max(0, M.rate - 1);
  else if (cy === "abschwung" && rnd() < 0.2) M.rate = Math.max(0, M.rate - 1);
  else if (cy === "normal" && rnd() < 0.15) M.rate += M.rate < 3 ? 1 : M.rate > 3 ? -1 : 0;
  // Energiepreis: Jahreszeit, Zufall, Rückkehr zur Mitte
  const S = SEASONS[M.season];
  M.energy = Math.max(40, Math.min(300, M.energy * (1 + S.energy + 0.06 * vf * gauss() + (100 - M.energy) / 100 * 0.12)));
  // Kurse
  const drift = CYCLE[M.cycle].drift;
  for (const s of SECTOR_ORDER) {
    const X = SECTORS[s];
    const v = X.vol * vf;
    const g = 1 + X.beta * drift + v * gauss() + v * v / 2 + (100 - M.idx[s]) / 100 * 0.05;
    M.idx[s] = Math.max(25, Math.min(300, M.idx[s] * g));
    M.hist[s].push(price(G, s)); if (M.hist[s].length > 24) M.hist[s].shift();
  }
  M.ehist.push(Math.round(M.energy)); if (M.ehist.length > 24) M.ehist.shift();
  M.chist.push(M.cycle); if (M.chist.length > 24) M.chist.shift();
  fx(G, { k: "market" });
}
/** Schlagzeile anwenden */
function applyNews(G, c) {
  const M = G.market;
  if (c.market) {
    const list = c.market === "all:1.08" ? Object.fromEntries(SECTOR_ORDER.map(s => [s, 1.08])) : c.market === "all:0.85" ? Object.fromEntries(SECTOR_ORDER.map(s => [s, 0.85])) : c.market;
    for (const [s, f] of Object.entries(list)) { M.idx[s] = Math.max(25, Math.min(300, M.idx[s] * f)); const h = M.hist[s]; h[h.length - 1] = price(G, s); }
  }
  if (c.energy) M.energy = Math.max(40, Math.min(300, M.energy * c.energy));
  if (c.rate) M.rate = Math.max(0, Math.min(10, M.rate + c.rate));
  if (c.cycle) M.cycle = Math.max(0, Math.min(3, M.cycle + c.cycle));
  if (c.co2) M.co2 = Math.min(8, M.co2 + c.co2);
  if (c.raid) for (const q of active(G)) if (G.players[q].evaded > 0 && rnd() < c.raid) caught(G, q, "bei der Razzia");
  M.news.unshift(c.id); if (M.news.length > 6) M.news.pop();
  fx(G, { k: "market" });
}

// ---------------------------------------------------------------------
// Miete, Energie, Quartalsabrechnung
// ---------------------------------------------------------------------
const round5 = x => x < 100 ? Math.max(1, Math.round(x)) : Math.round(x / 5) * 5;
/** Miete für Feld i (dice = Augensumme) */
export function rentOf(G, i, dice = 7, opt = {}) {
  const f = FIELDS[i], o = G.owner[i];
  if (o == null || G.mortgaged[i]) return 0;
  const M = G.market;
  if (f.t === "company") {
    const n = G.houses[i] || 0, k = rentK(G, f.group);
    if (n) return round5(f.rent[Math.min(5, n > G.rules.hotelAfter ? 5 : n)] * k);
    return round5(f.rent[0] * k * (rulesFor(G, o).doubleRent && hasMonopoly(G, o, f.group) ? 2 : 1));
  }
  if (f.t === "plant") { const n = PLANT_FIELDS.filter(r => G.owner[r] === o).length; return round5(PLANT_RENT[n] * M.energy / 100 * (opt.double ? 2 : 1)); }
  if (f.t === "util") { const n = UTILS.filter(r => G.owner[r] === o).length; return round5(dice * (opt.ten ? 10 : n >= 2 ? 10 : 4) * M.energy / 100); }
  return 0;
}
/** Miete aufteilen: Aktionäre der Branche bekommen ihre Gewinnbeteiligung, der Zahler behält seinen eigenen Anteil */
export function rentSplit(G, i, rent, payer) {
  const f = FIELDS[i], o = G.owner[i], cuts = [];
  let kept = 0, owner = rent;
  if (f.t === "company" && G.rules.profitShare) {
    const r = cutRate(G);
    G.players.forEach((Q, q) => {
      const n = Q.bankrupt || q === o ? 0 : Q.shares[f.group] || 0;
      if (!n) return;
      const v = Math.round(rent * r * n);
      if (!v) return;
      owner -= v;
      if (q === payer) kept += v; else cuts.push({ q, v });
    });
  }
  return { owner, cuts, kept };
}
/** aktuelle Mieten einer Firma: [ohne Ausbau, 1–4 Stufen, Konzernzentrale] und mit ganzer Branche */
export function rentTable(G, i) {
  const f = FIELDS[i], k = rentK(G, f.group);
  return { rows: f.rent.map(v => round5(v * k)), full: round5(f.rent[0] * k * 2), k };
}
/** Miete eines Kraftwerks bei n eigenen Kraftwerken */
export const plantRent = (G, n) => round5(PLANT_RENT[n] * G.market.energy / 100);
/** Energiebilanz eines Spielers: Verbrauch, Erzeugung, Kosten */
export function energyOf(G, p) {
  const M = G.market, S = SEASONS[M.season], P = G.players[p], R = rulesFor(G, p);
  let use = 0;
  for (const i of owns(G, p)) if (FIELDS[i].t === "company" && !G.mortgaged[i]) use += 1 + levels(G, i);
  use = use * S.heat * (P.insulated ? 0.75 : 1);
  let made = 0, co2 = 0;
  for (const i of PLANT_FIELDS) if (G.owner[i] === p && !G.mortgaged[i]) { const X = PLANTS[FIELDS[i].plant]; made += X.out[M.season]; co2 += X.out[M.season] * X.co2; }
  const unit = M.energy / 14 * R.energyCost / 100;   // € je Einheit
  const net = made - use;
  // Fernwärme senkt die Heizkosten im Winter
  const heatBonus = G.owner[28] === p && !G.mortgaged[28] ? 0.8 : 1;
  const cost = net < 0 ? Math.round(-net * unit * (S.heat > 1.5 ? heatBonus : 1)) : -Math.round(net * unit * 0.8);
  return { use: Math.round(use * 10) / 10, made, unit, cost, co2: Math.round(co2 * M.co2) };
}
/** Quartalsabrechnung (ohne Buchung) – Posten mit Vorzeichen */
export function settlement(G, p) {
  const P = G.players[p], R = rulesFor(G, p), M = G.market, C = CYCLE[M.cycle], items = [];
  items.push({ k: "salary", label: "Gehalt (" + C.name + ")", v: Math.round(R.salary * C.salary) });
  const sv = shareValue(G, p);
  if (sv && R.divRate) items.push({ k: "div", label: "Dividenden", v: Math.round(sv * R.divRate / 100 * C.div) });
  if (R.savings && P.money > 0) { const v = Math.floor(Math.min(P.money, 5000) * savingsRate(G) / 100); if (v) items.push({ k: "save", label: "Guthabenzinsen (" + pctTxt(savingsRate(G)) + ")", v }); }
  if (R.umsatz) { let u = 0; for (const i of owns(G, p)) if (FIELDS[i].t === "company") u += rentOf(G, i, 7) * R.umsatz / 100; if (u) items.push({ k: "umsatz", label: "Umsatz deiner Firmen", v: Math.round(u) }); }
  if (R.energy) {
    const e = energyOf(G, p);
    if (e.cost) items.push({ k: "energy", label: e.cost > 0 ? "Energie & Heizung (" + SEASONS[M.season].name + ")" : "Stromverkauf", v: -e.cost });
    if (e.co2) items.push({ k: "co2", label: "CO₂-Abgabe", v: -e.co2 });
  }
  if (P.loan) items.push({ k: "loan", label: "Kreditzinsen (" + pctTxt(loanRate(G, p)) + " auf " + fmt(P.loan) + ")", v: -Math.ceil(P.loan * loanRate(G, p) / 100) });
  const call = loanCall(G, p);
  if (call) items.push({ k: "loanpay", label: "Kreditkündigung: Rahmen überschritten", v: -call });
  return items;
}
/** Kreditklemme: Liegt der Kredit über dem Rahmen, fordert die Bank die Hälfte der Überziehung zurück */
export function loanCall(G, p) {
  const P = G.players[p], R = rulesFor(G, p);
  if (!G.rules.rating || !P.loan) return 0;
  const over = P.loan - loanLimit(G, p);
  return over > 100 ? Math.min(P.loan, Math.ceil(over / 2 / 100) * 100) : 0;
}
export const TAX_FREE = 200, TAX_STEP = 800;
/** Gewinn eines Quartals: Mieten und Beteiligungen seit der letzten Abrechnung plus das Ergebnis der Abrechnung (ohne Tilgung) */
export function profitOf(G, p, items) {
  return Math.round((G.players[p].earn || 0) + items.filter(x => x.k !== "loanpay").reduce((s, x) => s + x.v, 0));
}
/** Gewinnsteuer: Freibetrag, dann halber Satz, ab 800 € darüber der volle Satz */
export function profitTaxOf(G, p, profit) {
  const rate = rulesFor(G, p).profitTax / 100, x = Math.max(0, profit - TAX_FREE);
  return r10(Math.min(x, TAX_STEP) * rate / 2 + Math.max(0, x - TAX_STEP) * rate);
}
function settle(G, p, exact) {
  const P = G.players[p], R = rulesFor(G, p);
  const items = settlement(G, p);
  if (exact && R.goDouble) items[0].v *= 2;
  const net = items.reduce((s, x) => s + x.v, 0);
  const profit = profitOf(G, p, items), due = R.profitTax ? profitTaxOf(G, p, profit) : 0;
  P.earn = 0;
  const call = items.find(x => x.k === "loanpay");
  if (call) { P.loan -= -call.v; log(G, p, "Die Bank kündigt " + pname(G, p) + " " + fmt(-call.v) + " Kredit – der Rahmen ist überschritten."); fx(G, { k: "loancall", p, amount: -call.v }); }
  P.report = { round: G.round, items, net, profit, tax: due };
  P.suspicion = Math.max(0, (P.suspicion || 0) - 5);
  if (P.evaded > 0 && ++P.evadedAge >= 2) { log(G, p, "Die Steuertricks von " + pname(G, p) + " sind verjährt – " + fmt(P.evaded) + " gespart."); fx(G, { k: "expired", p, amount: P.evaded }); P.evaded = 0; P.evadedAge = 0; }
  // Fernwärme und Stadtwerke verdienen an den Energiekosten der anderen mit
  const en = items.find(x => x.k === "energy" && x.v < 0);
  if (en) for (const u of UTILS) { const o = G.owner[u]; if (o != null && o !== p && !G.mortgaged[u] && !G.players[o].bankrupt) { const cut = Math.round(-en.v * 0.1); if (cut) { G.players[o].money += cut; fx(G, { k: "get", p: o, amount: cut, why: "util", quiet: true }); } } }
  log(G, p, pname(G, p) + ": Quartalsabrechnung " + (net >= 0 ? "+" : "−") + fmt(Math.abs(net)) + ".");
  fx(G, { k: "report", p, net, items });
  if (net >= 0) { P.money += net; fx(G, { k: "get", p, amount: net, why: "go" }); }
  else pay(G, p, null, -net, "report");
  if (due > 0) queueTax(G, { p, kind: "profit", due, profit });
}
/** Steuer zur Entscheidung vormerken – mit gespeicherter Strategie gleich erledigen */
function queueTax(G, T) {
  const P = G.players[T.p];
  if (taxOptions(G, T.p, T.due).length === 1) { payTax(G, T, "honest"); return; }
  if (P.taxAuto && !P.bot) { payTax(G, T, P.taxAuto); return; }
  if (G.tax) (G.taxQ = G.taxQ || []).push(T); else G.tax = T;
}

// ---------------------------------------------------------------------
// Vermögen
// ---------------------------------------------------------------------
export function wealth(G, p) {
  const P = G.players[p];
  if (P.bankrupt) return 0;
  let w = P.money + shareValue(G, p) + (P.seed || 0) - (P.loan || 0);
  for (const i of owns(G, p)) {
    w += G.mortgaged[i] ? FIELDS[i].price - mortgageValue(i) : FIELDS[i].price;
    if (FIELDS[i].t === "company") w += housePrice(i) * levels(G, i);
  }
  return w;
}
/** Zinssätze je Quartalsabrechnung (Prozent) */
export const savingsRate = G => G.market.rate / 2;
export const loanRate = (G, p) => G.market.rate + rulesFor(G, p).loanSpread + (G.rules.rating ? ratingOf(G, p).add : 0);
/** Bonität: Verschuldungsgrad = Kredit / (Reinvermögen + Kredit) */
export const RATINGS = [
  { id: "AA", max: 0.15, add: 0, name: "sehr gut" }, { id: "A", max: 0.3, add: 1, name: "gut" },
  { id: "B", max: 0.45, add: 3, name: "mäßig" }, { id: "C", max: 1, add: 6, name: "riskant" }
];
export function ratingOf(G, p, extra = 0) {
  const P = G.players[p], loan = (P.loan || 0) + extra, gross = Math.max(1, wealth(G, p) + loan);
  const lev = loan <= 0 ? 0 : Math.min(1, loan / gross);
  return { ...RATINGS.find(r => lev <= r.max), lev };
}
/** In der Krise leihen Banken weniger */
export const CREDIT_CYCLE = [0.6, 0.8, 1, 1.1];
const pctTxt = n => (Math.round(n * 10) / 10).toLocaleString("de-DE") + " %";
/** Kreditrahmen: ein Anteil des Reinvermögens (abzüglich offener Schulden) – minus dem laufenden Kredit */
export function loanLimit(G, p) {
  const R = rulesFor(G, p);
  if (!R.loans) return 0;
  const owed = G.debts.filter(d => d.p === p).reduce((s, d) => s + d.amount, 0);
  const k = G.rules.rating ? CREDIT_CYCLE[G.market.cycle] : 1;
  return Math.max(0, Math.floor(Math.max(0, wealth(G, p) - owed) * R.loanLimit / 100 * k / 100) * 100);
}
/** größter Kredit, den p noch aufnehmen kann */
export function loanRoom(G, p) {
  return Math.max(0, loanLimit(G, p) - Math.ceil((G.players[p].loan || 0) / 100) * 100);
}
/** Geld, das p sofort beschaffen kann */
export function liquidity(G, p) {
  const R = rulesFor(G, p);
  let v = G.players[p].money + Math.floor((shareValue(G, p) + (G.players[p].seed || 0)) * (1 - R.stockFee / 100)) + loanRoom(G, p);
  for (const i of owns(G, p)) {
    const n = levels(G, i);
    if (n) v += Math.floor(housePrice(i) / 2) * n;
    if (!G.mortgaged[i]) v += mortgageValue(i);
  }
  return v;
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
      bot: !!p.bot, level: p.level || "normal", risk: p.bot ? Math.round((0.15 + rnd() * 0.7) * 100) / 100 : 0,
      money: 0, pos: GO, jail: false, jailTries: 0, cards: [], bankrupt: false, out: 0,
      shares: {}, loan: 0, evaded: 0, evadedAge: 0, suspicion: 0, insulated: false, report: null, earn: 0, taxAuto: null,
      seed: 0, seedMode: null, seedSectors: []
    })),
    owner: {}, houses: {}, mortgaged: {},
    decks: { news: shuffle(NEWS.map(c => c.id)), chance: shuffle(CHANCE.map(c => c.id)) },
    market: newMarket(R),
    cur: 0, who: 0, phase: "roll", dice: null, doubles: 0, again: false, rolled: false,
    debts: [], auction: null, auctionQueue: [], buy: null, tax: null, taxQ: [], estates: [], offer: null, card: null,
    lastTrade: {}, bankrupts: 0, winners: null, log: [], fx: []
  };
  setBotRules(G, bot, SPLIT_RULES, normalizeRules);
  G.players.forEach((P, p) => {
    P.money = rulesFor(G, p).startMoney; P.seed = rulesFor(G, p).seedMoney;
    if (P.bot && P.seed) P.seedMode = rnd() < 0.35 ? "split" : "first";
  });
  G.cur = G.who = start != null ? start : Math.floor(rnd() * n);
  G.first = G.cur;
  const deeds = G.players.map((P, p) => rulesFor(G, p).startDeeds);
  if (Math.max(...deeds)) {
    const pool = shuffle(BUYABLE.filter(i => FIELDS[i].t === "company"));
    for (let k = 0; k < Math.max(...deeds); k++) for (let p = 0; p < n; p++) {
      if (k >= deeds[p]) continue;
      const i = pool.pop(); if (i == null) break;
      G.owner[i] = p; G.players[p].money -= FIELDS[i].price;
    }
  }
  log(G, null, "Neues Spiel. " + pname(G, G.cur) + " beginnt. Konjunktur: " + CYCLE[G.market.cycle].name + ", Leitzins " + G.market.rate + " %.");
  return G;
}
export function revive(G) {
  G.rules = normalizeRules(G.rules); reviveBot(G, SPLIT_RULES, normalizeRules);
  if (!G.fx) G.fx = []; if (!G.lastTrade) G.lastTrade = {};
  for (const P of G.players) { P.shares = P.shares || {}; P.loan = P.loan || 0; P.evaded = P.evaded || 0; P.evadedAge = P.evadedAge || 0; P.suspicion = P.suspicion || 0; P.earn = P.earn || 0; if (P.taxAuto === undefined) P.taxAuto = null; P.seed = P.seed || 0; P.seedSectors = P.seedSectors || []; if (P.seedMode === undefined) P.seedMode = null; }
  if (!G.taxQ) G.taxQ = []; if (!G.estates) G.estates = [];
  if (G.tax && !G.tax.kind) G.tax.kind = "field";
  return G;
}

// ---------------------------------------------------------------------
// Geld und Ablauf
// ---------------------------------------------------------------------
/** Einnahmen, die als Gewinn versteuert werden */
const EARN = { rent: 1, profit: 1, quote: 1 };
function credit(G, to, amount, why) {
  const Q = G.players[to];
  Q.money += amount;
  if (EARN[why]) Q.earn = (Q.earn || 0) + amount;
}
function pay(G, from, to, amount, why, extra) {
  if (amount <= 0) return;
  const P = G.players[from];
  if (P.money >= amount) {
    P.money -= amount;
    if (to != null) credit(G, to, amount, why);
    fx(G, { k: "pay", from, to, amount, why, ...(extra || {}) });
  } else G.debts.push({ p: from, to, amount, why, ...(extra ? { extra } : {}) });
}
function receive(G, p, amount, why) { if (amount <= 0) return; credit(G, p, amount, why); fx(G, { k: "get", p, amount, why }); }

/** Weiter nach einer Unterbrechung: Schulden → Versteigerung → Steuer → Kauf → Wurf oder Zugende */
function resume(G) {
  G.debts = G.debts.filter(d => !G.players[d.p].bankrupt);
  if (checkOver(G)) return;
  if (G.debts.length) {
    const d = G.debts[0];
    if (G.players[d.p].money < d.amount && G.players[d.p].seed) seedCash(G, d.p);
    if (G.players[d.p].money >= d.amount) { settleDebt(G); return resume(G); }
    G.phase = "debt"; G.who = d.p; return;
  }
  if (G.auctionQueue.length && !G.auction) { startAuction(G, G.auctionQueue.shift(), null); return; }
  while (G.tax && G.players[G.tax.p].bankrupt) G.tax = (G.taxQ || []).shift() || null;
  if (G.tax) { G.phase = "tax"; G.who = G.tax.p; return; }
  if (G.players[G.cur].bankrupt) G.buy = null;
  if (G.buy != null) { G.phase = "buy"; G.who = G.cur; return; }
  const P = G.players[G.cur];
  if (P.bankrupt) { nextTurn(G); return; }
  G.who = G.cur;
  G.phase = !G.rolled || (G.again && !P.jail) ? "roll" : "post";
}
function settleDebt(G) {
  const d = G.debts.shift(), P = G.players[d.p];
  P.money -= d.amount;
  if (d.to != null) credit(G, d.to, d.amount, d.why);
  fx(G, { k: "pay", from: d.p, to: d.to, amount: d.amount, why: d.why, ...(d.extra || {}) });
  log(G, d.p, pname(G, d.p) + " begleicht " + fmt(d.amount) + (d.to != null ? " an " + pname(G, d.to) : "") + ".");
}
function nextTurn(G) {
  if (checkOver(G)) return;
  const n = G.players.length;
  let p = G.cur;
  for (let k = 0; k < n; k++) {
    p = (p + 1) % n;
    if (p === G.first) { G.round++; marketTick(G); }
    if (!G.players[p].bankrupt) break;
  }
  if (G.rules.endMode === "rounds" && G.round > G.rules.endRounds) { finish(G, "rounds"); return; }
  const newRound = G.round !== G.saleRound && p === firstActive(G);
  G.cur = G.who = p; G.phase = "roll"; G.dice = null; G.doubles = 0; G.again = false; G.rolled = false; G.buy = null; G.turn++;
  fx(G, { k: "turn", p });
  if (newRound) { G.saleRound = G.round; bankSale(G, p); }
}
const firstActive = G => { const n = G.players.length; for (let k = 0; k < n; k++) { const q = (G.first + k) % n; if (!G.players[q].bankrupt) return q; } return G.first; };
/** Ab einer bestimmten Runde bringt die Bank nach jeder Runde eine freie Firma unter den Hammer */
function bankSale(G, p) {
  const R = G.rules;
  if (!R.bankSale || G.round < R.bankSale || !R.auction || G.auction) return;
  const free = BUYABLE.filter(i => G.owner[i] == null && FIELDS[i].t === "company");
  if (!free.length) return;
  const i = free[Math.floor(rnd() * free.length)];
  log(G, null, "Die Bank bringt eine freie Firma unter den Hammer: " + FIELDS[i].name + ".");
  fx(G, { k: "bankSale", field: i });
  startAuction(G, i, p);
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
  G.final = G.players.map((P, i) => ({ wealth: wealth(G, i), money: P.money, shares: shareValue(G, i) + (P.seed || 0), loan: P.loan || 0, out: P.out }));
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
  if (steps > 0 && from + steps >= 40) settle(G, p, to === GO);
  return to;
}
function moveTo(G, p, to, viaGo = true) {
  const P = G.players[p], from = P.pos, steps = (to - from + 40) % 40;
  P.pos = to;
  fx(G, { k: "move", p, from, to, steps });
  if (viaGo && steps > 0 && from + steps >= 40) settle(G, p, to === GO);
}
function toJail(G, p, why) {
  const P = G.players[p];
  P.pos = JAIL; P.jail = true; P.jailTries = 0;
  if (p === G.cur) { G.again = false; G.doubles = 0; }
  fx(G, { k: "jail", p });
  log(G, p, pname(G, p) + " muss in U-Haft" + (why ? " (" + why + ")" : "") + ".");
}
/** Steuerhinterziehung fliegt auf */
function caught(G, p, how) {
  const P = G.players[p], R = rulesFor(G, p);
  if (!P.evaded) return false;
  const fine = r10(P.evaded * R.penalty / 100);
  log(G, p, "Aufgeflogen " + how + "! " + pname(G, p) + " muss " + fmt(P.evaded) + " Steuern samt Strafe nachzahlen: " + fmt(fine) + ".");
  fx(G, { k: "caught", p, amount: fine });
  const big = P.evaded >= 300;
  P.evaded = 0; P.suspicion = 30;
  pay(G, p, null, fine, "fine");
  if (big && !P.jail) toJail(G, p, "Steuerhinterziehung");
  return true;
}
/** Steuer, die p auf Feld i zahlen müsste */
export function taxDue(G, p, i) {
  const R = rulesFor(G, p), P = G.players[p], f = FIELDS[i];
  if (f.key === "income") return Math.max(50, r10((Math.max(0, P.money) + shareValue(G, p)) * R.incomeTax / 100));
  return Math.max(75, r10(wealth(G, p) * R.wealthTax / 100));
}
/** Möglichkeiten beim Steuerfeld */
export function taxOptions(G, p, due) {
  const R = rulesFor(G, p), P = G.players[p], out = [{ mode: "honest", pay: due, label: "Ehrlich zahlen" }];
  if (R.advisor && due >= 100) out.push({ mode: "advisor", pay: r10(due * 0.7) + 30, label: "Steuerberater" });
  if (R.evasion) out.push({ mode: "evade", pay: r10(due * 0.3), label: "Tricksen", risk: auditChance(G, p, true) });
  return out;
}
export const taxName = T => T.kind === "profit" ? "die Gewinnsteuer" : FIELDS[T.field].name;
/** Steuer bezahlen – ehrlich, mit Berater oder getrickst */
function payTax(G, T, mode) {
  const p = T.p, P = G.players[p], opts = taxOptions(G, p, T.due), opt = opts.find(o => o.mode === mode) || opts[0];
  const name = taxName(T);
  if (opt.mode === "honest") log(G, p, pname(G, p) + " zahlt " + name + " ehrlich: " + fmt(opt.pay) + ".");
  else if (opt.mode === "advisor") log(G, p, pname(G, p) + " lässt den Steuerberater rechnen und zahlt für " + name + " " + fmt(opt.pay) + " statt " + fmt(T.due) + ".");
  fx(G, { k: "taxPaid", p, mode: opt.mode, kind: T.kind || "field", due: T.due, pay: opt.pay });
  pay(G, p, null, opt.pay, "tax");
  if (opt.mode === "evade") {
    const chance = auditChance(G, p, true);
    P.evaded += T.due - opt.pay; P.evadedAge = 0; P.suspicion = (P.suspicion || 0) + 15;
    log(G, p, pname(G, p) + " trickst bei " + name + " und zahlt nur " + fmt(opt.pay) + ".");
    fx(G, { k: "evade", p, chance });
    if (rnd() * 100 < chance) caught(G, p, "bei der Steuererklärung");
    else fx(G, { k: "escaped", p });
  }
}
/** Chance, beim Tricksen erwischt zu werden (Prozent) */
export function auditChance(G, p, afterThis) {
  const R = rulesFor(G, p), P = G.players[p];
  return Math.min(90, Math.round(R.auditBase + ((P.suspicion || 0) + (afterThis ? 15 : 0)) * 0.6));
}
/** Feld auswerten, auf dem p gelandet ist */
function land(G, p, opt = {}) {
  const P = G.players[p], i = P.pos, f = FIELDS[i];
  if (f.price) {
    const o = G.owner[i];
    if (o == null) { G.buy = i; return; }
    if (o === p) return;
    if (G.mortgaged[i]) { log(G, p, f.name + " ist mit einer Hypothek belastet – keine Miete."); return; }
    if (G.players[o].jail && !rulesFor(G, o).rentInJail) { log(G, p, pname(G, o) + " sitzt in U-Haft – keine Miete."); return; }
    let dice = G.dice ? G.dice[0] + G.dice[1] : 7;
    const rent = rentOf(G, i, dice, opt), sp = rentSplit(G, i, rent, p);
    log(G, p, pname(G, p) + " zahlt " + fmt(rent - sp.kept) + " für " + f.name + ": " + fmt(sp.owner) + " an " + pname(G, o) +
      (sp.cuts.length ? ", " + sp.cuts.map(c => fmt(c.v) + " an " + pname(G, c.q)).join(", ") + " (Gewinnbeteiligung)" : "") +
      (sp.kept ? " – " + fmt(sp.kept) + " bleiben dank eigener Aktien" : "") + ".");
    pay(G, p, o, sp.owner, "rent", { field: i, full: rent });
    for (const c of sp.cuts) pay(G, p, c.q, c.v, "profit", { field: i });
    return;
  }
  switch (f.t) {
    case "tax": {
      queueTax(G, { p, field: i, kind: "field", due: taxDue(G, p, i) });
      break;
    }
    case "news": drawCard(G, p, "news"); break;
    case "chance": drawCard(G, p, "chance"); break;
    case "gotojail":
      if (P.evaded > 0) caught(G, p, "bei der Steuerfahndung");
      if (!P.jail) toJail(G, p, "Steuerfahndung");
      break;
    case "park": {
      const sv = shareValue(G, p), R = rulesFor(G, p);
      const bonus = Math.round(sv * R.divRate / 100 * CYCLE[G.market.cycle].div);
      if (bonus > 0) { receive(G, p, bonus, "div"); log(G, p, pname(G, p) + " bekommt auf dem Börsenparkett eine Sonderdividende: +" + fmt(bonus) + "."); }
      else log(G, p, pname(G, p) + " schaut auf dem Börsenparkett vorbei.");
      break;
    }
  }
}
function drawCard(G, p, deck) {
  const D = G.decks[deck];
  if (!D.length) { log(G, p, "Der Stapel ist leer."); return; }
  const id = D.shift(), c = CARD_BY_ID[id], P = G.players[p];
  G.card = { id, deck, p };
  fx(G, { k: "card", p, id, deck });
  log(G, p, (deck === "news" ? "Schlagzeile" : pname(G, p) + " zieht Zufall") + ": „" + c.text + "“");
  if (c.k !== "free") D.push(id);
  if (deck === "news") { applyNews(G, c); return; }
  switch (c.k) {
    case "move": moveTo(G, p, c.to); land(G, p); break;
    case "plant": { let to = PLANT_FIELDS.find(r => r > P.pos); if (to == null) to = PLANT_FIELDS[0]; moveTo(G, p, to); land(G, p); break; }
    case "back": moveBy(G, p, -c.n); land(G, p); break;
    case "jail": toJail(G, p); break;
    case "free": P.cards.push(id); break;
    case "money": if (c.amount > 0) receive(G, p, c.amount, "card"); else pay(G, p, null, -c.amount, "card"); break;
    case "repairs": {
      const b = buildings(G, p), amt = b.houses * c.house + b.hotels * c.hotel;
      if (amt) { log(G, p, pname(G, p) + " zahlt " + fmt(amt) + "."); pay(G, p, null, amt, "card"); }
      break;
    }
    case "each": for (const q of active(G)) if (q !== p) pay(G, q, p, c.amount, "card"); break;
    case "audit":
      if (P.evaded > 0 && rnd() < c.chance) caught(G, p, "bei der Betriebsprüfung");
      else log(G, p, P.evaded > 0 ? "Glück gehabt – die Prüfer finden nichts." : "Alles sauber – die Prüfer ziehen wieder ab.");
      break;
    case "share":
      if (sharesFree(G, c.sector) >= c.n) { P.shares[c.sector] = (P.shares[c.sector] || 0) + c.n; fx(G, { k: "shares", p }); }
      else { log(G, p, "Keine Aktie mehr frei – " + pname(G, p) + " bekommt stattdessen " + fmt(price(G, c.sector)) + "."); receive(G, p, price(G, c.sector), "card"); }
      break;
    case "insulate":
      if (P.insulated) log(G, p, pname(G, p) + " hat schon gedämmt – nichts zu tun.");
      else { P.insulated = true; pay(G, p, null, c.cost, "card"); }
      break;
    case "crypto": {
      const d = 1 + Math.floor(rnd() * 6);
      fx(G, { k: "dice", d: [d], extra: true });
      log(G, p, "Der Würfel zeigt " + d + ".");
      if (d <= 3) pay(G, p, null, 150, "card"); else receive(G, p, 200, "card");
      break;
    }
    case "subsidy": { const n = PLANT_FIELDS.filter(i => G.owner[i] === p).length; receive(G, p, Math.max(c.per, n * c.per), "card"); break; }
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
  for (let k = 0; k < A.active.length + 1; k++) {
    A.turn = (A.turn + 1) % A.active.length;
    if (A.active[A.turn] !== A.bidder) break;
  }
  G.who = A.active[A.turn];
}
function endAuction(G) {
  const A = G.auction; G.auction = null;
  const est = (G.estates || []).find(e => e.fields.includes(A.field));
  if (est) est.fields = est.fields.filter(i => i !== A.field);
  if (A.bidder != null) {
    G.players[A.bidder].money -= A.high;
    G.owner[A.field] = A.bidder;
    fx(G, { k: "buy", p: A.bidder, field: A.field, amount: A.high, auction: true });
    log(G, A.bidder, pname(G, A.bidder) + " ersteigert " + FIELDS[A.field].name + " für " + fmt(A.high) + ".");
    seedOnBuy(G, A.bidder, A.field);
    let left = A.high;
    if (est) for (const c of est.claims) {
      if (left <= 0) break;
      if (c.left <= 0 || G.players[c.to].bankrupt) continue;
      const v = Math.min(c.left, left);
      c.left -= v; left -= v;
      receive(G, c.to, v, "quote");
      log(G, c.to, pname(G, c.to) + " bekommt " + fmt(v) + " aus der Insolvenzmasse.");
    }
  } else log(G, null, "Niemand bietet – " + FIELDS[A.field].name + " bleibt bei der Bank.");
  if (G.estates) G.estates = G.estates.filter(e => e.fields.length && e.claims.some(c => c.left > 0));
  resume(G);
}

// ---------------------------------------------------------------------
// Ausbauen und Hypotheken
// ---------------------------------------------------------------------
export function canBuild(G, p, i) {
  const f = FIELDS[i], R = G.rules, even = rulesFor(G, p).evenBuild;
  if (f.t !== "company") return "Nur Firmen kann man ausbauen.";
  if (G.owner[i] !== p) return "Die Firma gehört dir nicht.";
  if (!hasMonopoly(G, p, f.group)) return "Du brauchst erst alle Firmen der Branche " + SECTORS[f.group].name + ".";
  const gf = SECTOR_FIELDS[f.group];
  if (gf.some(j => G.mortgaged[j])) return "Auf einer Firma dieser Branche liegt eine Hypothek.";
  const n = G.houses[i] || 0;
  if (n > R.hotelAfter) return "Hier steht schon eine Konzernzentrale.";
  if (even && gf.some(j => (G.houses[j] || 0) < n)) return "Gleichmäßig ausbauen: erst die anderen Firmen der Branche.";
  const st = bankStock(G);
  if (n === R.hotelAfter) { if (st.hotels <= 0) return "Es gibt keine Konzernzentralen mehr."; }
  else if (st.houses <= 0) return "Es gibt keine Ausbaustufen mehr.";
  if (G.players[p].money < housePrice(i)) return "Dafür fehlt dir das Geld (" + fmt(housePrice(i)) + ").";
  return null;
}
export function canSell(G, p, i) {
  const f = FIELDS[i], R = rulesFor(G, p);
  if (G.owner[i] !== p) return "Die Firma gehört dir nicht.";
  const n = G.houses[i] || 0;
  if (!n) return "Hier ist nichts ausgebaut.";
  if (R.evenBuild && SECTOR_FIELDS[f.group].some(j => (G.houses[j] || 0) > n)) return "Gleichmäßig zurückbauen: erst die anderen Firmen der Branche.";
  return null;
}
export function canMortgage(G, p, i) {
  if (G.owner[i] !== p) return "Das gehört dir nicht.";
  if (G.mortgaged[i]) return "Darauf liegt schon eine Hypothek.";
  const f = FIELDS[i];
  if (f.group && groupHasBuildings(G, f.group)) return "Baue erst die Ausbaustufen dieser Branche zurück.";
  return null;
}
export function canUnmortgage(G, p, i) {
  if (G.owner[i] !== p) return "Das gehört dir nicht.";
  if (!G.mortgaged[i]) return "Darauf liegt keine Hypothek.";
  if (G.players[p].money < unmortgageCost(G, i)) return "Dafür fehlt dir das Geld (" + fmt(unmortgageCost(G, i)) + ").";
  return null;
}
const manager = G => G.phase === "debt" ? G.who : ["roll", "post", "buy"].includes(G.phase) ? G.cur : null;
export const managerOf = manager;

// ---------------------------------------------------------------------
// Börse und Kredite
// ---------------------------------------------------------------------
/** Preis eines Aktiengeschäfts: n > 0 kaufen, n < 0 verkaufen → { value, fee, total } */
export function stockQuote(G, p, s, n) {
  const value = Math.abs(n) * price(G, s), fee = Math.ceil(value * rulesFor(G, p).stockFee / 100);
  return { value, fee, total: n > 0 ? value + fee : value - fee };
}
export function stockError(G, p, s, n) {
  if (!SECTORS[s]) return "Unbekannte Branche.";
  n = Math.round(n);
  if (!n) return "Wie viele Aktien?";
  const P = G.players[p];
  if (n > 0 && G.phase === "debt") return "In Geldnot kannst du keine Aktien kaufen.";
  if (n < 0 && (P.shares[s] || 0) < -n) return "So viele Aktien hast du nicht.";
  if (n > 0 && sharesFree(G, s) < n) return sharesFree(G, s) ? "Die Bank hat nur noch " + sharesFree(G, s) + " " + SECTORS[s].name + "-Aktie" + (sharesFree(G, s) === 1 ? "" : "n") + "." : "Alle " + SECTORS[s].name + "-Aktien sind vergeben – kaufen kannst du nur noch von Mitspielern.";
  if (n > 0 && P.money < stockQuote(G, p, s, n).total) return "Dafür fehlt dir das Geld.";
  return null;
}

// ---------------------------------------------------------------------
// Startdepot: Geld nur für Aktien, ohne Gebühr
// ---------------------------------------------------------------------
/** Aus dem Startdepot in eine Branche investieren (so viele Aktien wie Geld und freie Stücke reichen) */
function seedBuy(G, p, s, amount) {
  const P = G.players[p], pr = price(G, s);
  const n = Math.min(sharesFree(G, s), Math.floor(Math.min(amount, P.seed) / pr));
  if (n < 1) return 0;
  P.seed -= n * pr; P.shares[s] = (P.shares[s] || 0) + n;
  if (P.seed < 1) P.seed = 0;
  fx(G, { k: "seed", p, sector: s, n, value: n * pr });
  log(G, p, pname(G, p) + " investiert das Startdepot: " + n + " " + SECTORS[s].name + "-Aktie" + (n === 1 ? "" : "n") + " für " + fmt(n * pr) + (P.seed ? " (Rest im Depot: " + fmt(P.seed) + ")" : "") + ".");
  return n;
}
/** Nach dem Kauf einer Firma: Startdepot automatisch anlegen */
function seedOnBuy(G, p, i) {
  const P = G.players[p], f = FIELDS[i];
  if (!P.seed || f.t !== "company" || P.seedMode === "manual") return;
  const s = f.group, done = P.seedSectors || (P.seedSectors = []);
  if (done.includes(s)) { if (P.seedMode !== "split") seedBuy(G, p, s, P.seed); return; }
  const total = rulesFor(G, p).seedMoney;
  const amount = P.seedMode === "split" && !done.length ? Math.min(P.seed, Math.round(total / 2)) : P.seed;
  done.push(s);
  seedBuy(G, p, s, amount);
}
/** In Geldnot wird das Startdepot ausgezahlt (abzüglich Börsengebühr) */
function seedCash(G, p) {
  const P = G.players[p];
  if (!P.seed) return;
  const v = Math.floor(P.seed * (1 - rulesFor(G, p).stockFee / 100));
  P.seed = 0;
  if (v > 0) { P.money += v; fx(G, { k: "get", p, amount: v, why: "seed" }); }
  log(G, p, pname(G, p) + " löst in der Geldnot das Startdepot auf: +" + fmt(v) + ".");
}

/** Preis einer feindlichen Übernahme */
export const takeoverPrice = (G, i) => r10(FIELDS[i].price * G.rules.takeoverPremium / 100);
/** Feindliche Übernahme: Wer die Aktienmehrheit einer Branche hält, kann eine Firma dieser Branche übernehmen */
export function takeoverError(G, p, i, money = true) {
  const f = FIELDS[i], P = G.players[p];
  if (!G.rules.takeover) return "Übernahmen sind ausgeschaltet.";
  if (!f || f.t !== "company") return "Übernehmen kann man nur Firmen.";
  const o = G.owner[i];
  if (o == null) return "Die Firma gehört noch niemandem.";
  if (o === p) return "Die Firma gehört dir schon.";
  if ((P.shares[f.group] || 0) < majority(G)) return "Dafür brauchst du " + majority(G) + " von " + G.rules.shareCap + " " + SECTORS[f.group].name + "-Aktien (du hast " + (P.shares[f.group] || 0) + ").";
  if (hasMonopoly(G, o, f.group)) return pname(G, o) + " besitzt die ganze Branche – die ist geschützt.";
  if (G.mortgaged[i]) return "Auf der Firma liegt eine Hypothek – so ist sie geschützt.";
  if (P.takeTurn === G.turn) return "Höchstens eine Übernahme pro Zug.";
  if (money && P.money < takeoverPrice(G, i)) return "Dafür fehlt dir das Geld (" + fmt(takeoverPrice(G, i)) + ").";
  return null;
}
/** Firmen, die p gerade übernehmen könnte (ohne Geldprüfung) */
export const takeoverTargets = (G, p) => BUYABLE.filter(i => !takeoverError(G, p, i, false));

// ---------------------------------------------------------------------
// Handel
// ---------------------------------------------------------------------
export function tradeError(G, o) {
  const A = G.players[o.from], B = G.players[o.to];
  if (o.from === o.to || !B || B.bankrupt) return "Mit wem willst du handeln?";
  const g = o.give, w = o.get;
  const empty = s => !s.fields.length && !s.money && !s.cards.length && !Object.values(s.shares || {}).some(Boolean);
  if (empty(g) && empty(w) && !w.debt) return "Das Angebot ist leer.";
  if (w.debt) {
    const d = debtBetween(G, o.from, o.to);
    if (!d) return "Schulden erlassen kann nur, wem du gerade Geld schuldest.";
    if (w.debt > d.amount) return "Mehr als " + fmt(d.amount) + " Schulden gibt es nicht.";
  }
  if (g.money < 0 || w.money < 0) return "Ungültiger Betrag.";
  for (const [side, pl, idx] of [[g, A, o.from], [w, B, o.to]]) {
    for (const i of side.fields) {
      if (G.owner[i] !== idx) return FIELDS[i].name + " gehört nicht " + pl.name + ".";
      if (FIELDS[i].group && groupHasBuildings(G, FIELDS[i].group)) return "In der Branche von " + FIELDS[i].name + " ist ausgebaut – erst zurückbauen.";
    }
    for (const c of side.cards) if (!pl.cards.includes(c)) return pl.name + " hat diese Karte nicht.";
    for (const [s, n] of Object.entries(side.shares || {})) if (n && (pl.shares[s] || 0) < n) return pl.name + " hat nicht so viele " + SECTORS[s].name + "-Aktien.";
  }
  const intA = w.fields.filter(i => G.mortgaged[i]).reduce((s, i) => s + interestOf(G, i, o.from), 0);
  const intB = g.fields.filter(i => G.mortgaged[i]).reduce((s, i) => s + interestOf(G, i, o.to), 0);
  if (A.money - g.money + w.money < intA) return A.name + " hat nicht genug Geld (inklusive Hypothekenzinsen).";
  if (B.money - w.money + g.money < intB) return B.name + " hat nicht genug Geld (inklusive Hypothekenzinsen).";
  if (g.money > A.money) return A.name + " hat nicht so viel Geld.";
  if (w.money > B.money) return B.name + " hat nicht so viel Geld.";
  return null;
}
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
  for (const [s, n] of Object.entries(o.give.shares || {})) if (n) { A.shares[s] -= n; B.shares[s] = (B.shares[s] || 0) + n; }
  for (const [s, n] of Object.entries(o.get.shares || {})) if (n) { B.shares[s] -= n; A.shares[s] = (A.shares[s] || 0) + n; }
  fx(G, { k: "trade", from: o.from, to: o.to, money: o.give.money - o.get.money, gave: o.give.fields.length, got: o.get.fields.length });
  log(G, o.from, pname(G, o.from) + " und " + pname(G, o.to) + " handeln: " + tradeText(G, o) + ".");
}
export function tradeText(G, o) {
  const side = s => [...s.fields.map(fieldName), s.money ? fmt(s.money) : null, ...s.cards.map(() => "Anwalt-Karte"),
    ...Object.entries(s.shares || {}).filter(([, n]) => n).map(([k, n]) => n + " " + SECTORS[k].name + "-Aktie" + (n === 1 ? "" : "n"))].filter(Boolean).join(", ");
  const part = (n, s) => { const t = side(s); return t && s.debt ? n + " gibt " + t + " und erlässt " + fmt(s.debt) + " Schulden" : s.debt ? n + " erlässt " + fmt(s.debt) + " Schulden" : n + " gibt " + (t || "nichts"); };
  return part(pname(G, o.from), o.give) + ", " + part(pname(G, o.to), o.get);
}

// ---------------------------------------------------------------------
// Pleite
// ---------------------------------------------------------------------
/**
 * Insolvenzverfahren: Aktien und Ausbau werden verkauft. Das Geld bekommen zuerst die Mitspieler,
 * denen Geld geschuldet wird (Quote), dann die Bank. Die Firmen werden versteigert – der Erlös
 * deckt die restlichen Forderungen der Mitspieler.
 */
function goEstate(G, p) {
  const P = G.players[p], mine = G.debts.filter(d => d.p === p);
  const claims = [];
  for (const d of mine) if (d.to != null && !G.players[d.to].bankrupt) {
    const c = claims.find(x => x.to === d.to);
    if (c) c.left += d.amount; else claims.push({ to: d.to, left: d.amount, why: d.why });
  }
  let liq = shareValue(G, p) + (P.seed || 0);
  P.seed = 0;
  for (const s of SECTOR_ORDER) delete P.shares[s];
  for (const i of owns(G, p)) { const n = levels(G, i); if (n) { liq += Math.floor(housePrice(i) / 2) * n; delete G.houses[i]; } }
  if (liq > 0) { P.money += liq; fx(G, { k: "get", p, amount: liq, why: "liquidation" }); }
  const got = [];
  for (const c of claims) {
    const v = Math.min(c.left, P.money);
    if (v > 0) { P.money -= v; c.left -= v; credit(G, c.to, v, "quote"); fx(G, { k: "pay", from: p, to: c.to, amount: v, why: "quote" }); got.push(pname(G, c.to) + " " + fmt(v)); }
  }
  if (P.money > 0) { const v = P.money; P.money = 0; fx(G, { k: "pay", from: p, to: null, amount: v, why: P.loan ? "loanpay" : "bankrupt" }); }
  const props = owns(G, p);
  for (const i of props) { delete G.owner[i]; delete G.mortgaged[i]; }
  for (const c of P.cards) G.decks.chance.push(c);
  const open = claims.filter(c => c.left > 0);
  if (G.rules.auction && props.length) {
    G.auctionQueue.push(...props);
    if (open.length) (G.estates = G.estates || []).push({ p, claims: open, fields: props.slice() });
  }
  log(G, p, pname(G, p) + " ist pleite. Insolvenzverfahren: " + (got.length ? "Quote für " + got.join(", ") + ". " : "Für die Gläubiger bleibt kein Bargeld. ") +
    (props.length ? (G.rules.auction ? "Die Firmen werden versteigert" + (open.length ? ", der Erlös geht an die Gläubiger." : ".") : "Die Firmen gehen an die Bank.") : ""));
  return claims.length ? claims[0].to : null;
}
function goBankrupt(G, p) {
  const P = G.players[p];
  if (G.rules.estate) {
    const to = goEstate(G, p);
    P.money = 0; P.cards = []; P.shares = {}; P.loan = 0; P.evaded = 0; P.bankrupt = true; P.jail = false; P.out = ++G.bankrupts;
    G.debts = G.debts.filter(x => x.p !== p);
    if (G.tax && G.tax.p === p) G.tax = null;
    if (G.taxQ) G.taxQ = G.taxQ.filter(T => T.p !== p);
    if (G.auction) { G.auction.active = G.auction.active.filter(q => q !== p); }
    fx(G, { k: "bankrupt", p, to });
    return;
  }
  const d = G.debts[0], to = d && d.p === p ? d.to : null;
  let cash = P.money + shareValue(G, p) + (P.seed || 0);
  P.seed = 0;
  for (const i of owns(G, p)) { const n = levels(G, i); if (n) { cash += Math.floor(housePrice(i) / 2) * n; delete G.houses[i]; } }
  const props = owns(G, p);
  if (to != null) {
    const C = G.players[to];
    C.money += Math.max(0, cash - (P.loan || 0));
    for (const i of props) { G.owner[i] = to; if (G.mortgaged[i]) C.money -= Math.min(C.money, interestOf(G, i, to)); }
    C.cards.push(...P.cards);
    log(G, p, pname(G, p) + " ist pleite – alles geht an " + pname(G, to) + ".");
  } else {
    for (const i of props) { delete G.owner[i]; delete G.mortgaged[i]; }
    for (const c of P.cards) G.decks.chance.push(c);
    log(G, p, pname(G, p) + " ist pleite – der Besitz geht an die Bank" + (G.rules.auction && props.length ? " und wird versteigert." : "."));
    if (G.rules.auction) G.auctionQueue.push(...props);
  }
  P.money = 0; P.cards = []; P.shares = {}; P.loan = 0; P.evaded = 0; P.bankrupt = true; P.jail = false; P.out = ++G.bankrupts;
  G.debts = G.debts.filter(x => x.p !== p);
  if (G.tax && G.tax.p === p) G.tax = null;
  if (G.taxQ) G.taxQ = G.taxQ.filter(T => T.p !== p);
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
      if (dbl) { P.jail = false; P.jailTries = 0; log(G, p, pname(G, p) + " würfelt einen Pasch (" + d.join("+") + ") und kommt frei."); }
      else {
        P.jailTries++;
        if (P.jailTries < R.jailTries) { log(G, p, pname(G, p) + " würfelt " + d.join("+") + " – kein Pasch, bleibt in U-Haft."); G.phase = "post"; return; }
        log(G, p, pname(G, p) + " würfelt " + d.join("+") + " – nach dem " + R.jailTries + ". Versuch zahlt " + pname(G, p) + " " + fmt(R.jailFine) + " Kaution.");
        P.jail = false; P.jailTries = 0;
        pay(G, p, null, R.jailFine, "jail");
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
    if (G.phase !== "roll" || !P.jail) return "Du bist nicht in U-Haft.";
    const fine = rulesFor(G, p).jailFine;
    if (P.money < fine) return "Dafür fehlt dir das Geld.";
    P.money -= fine; P.jail = false; P.jailTries = 0;
    fx(G, { k: "pay", from: p, to: null, amount: fine, why: "jail" }); fx(G, { k: "free", p });
    log(G, p, pname(G, p) + " zahlt " + fmt(fine) + " Kaution und ist frei.");
  },
  jailCard(G) {
    const p = G.cur, P = G.players[p];
    if (G.phase !== "roll" || !P.jail) return "Du bist nicht in U-Haft.";
    if (!P.cards.length) return "Du hast keine Anwalt-Karte.";
    G.decks.chance.push(P.cards.pop());
    P.jail = false; P.jailTries = 0;
    fx(G, { k: "free", p });
    log(G, p, pname(G, p) + " schickt den Anwalt vor und ist frei.");
  },
  buy(G) {
    if (G.phase !== "buy" || G.buy == null) return "Hier gibt es nichts zu kaufen.";
    const i = G.buy, p = G.cur, P = G.players[p], cost = FIELDS[i].price;
    if (P.money < cost) return "Dafür fehlt dir das Geld (" + fmt(cost) + ").";
    P.money -= cost; G.owner[i] = p; G.buy = null;
    fx(G, { k: "buy", p, field: i, amount: cost });
    log(G, p, pname(G, p) + " kauft " + FIELDS[i].name + " für " + fmt(cost) + ".");
    seedOnBuy(G, p, i);
    resume(G);
  },
  decline(G) {
    if (G.phase !== "buy" || G.buy == null) return "Hier gibt es nichts zu kaufen.";
    const i = G.buy; G.buy = null;
    log(G, G.cur, pname(G, G.cur) + " kauft " + FIELDS[i].name + " nicht.");
    if (rulesFor(G, G.cur).auction) startAuction(G, i, G.cur); else resume(G);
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
    A.turn--;
    fx(G, { k: "passbid", p });
    log(G, p, pname(G, p) + " steigt aus.");
    if (!A.active.length || A.active.every(q => q === A.bidder)) { endAuction(G); return; }
    auctionNext(G);
  },
  tax(G, { mode, auto }) {
    if (G.phase !== "tax" || !G.tax) return "Gerade ist keine Steuer fällig.";
    const T = G.tax, p = T.p;
    if (!taxOptions(G, p, T.due).find(o => o.mode === mode)) return "Diese Möglichkeit gibt es nicht.";
    G.tax = (G.taxQ || []).shift() || null;
    if (auto) { G.players[p].taxAuto = mode; fx(G, { k: "taxAuto", p, mode }); }
    payTax(G, T, mode);
    resume(G);
  },
  taxPlan(G, { mode }) {
    const p = manager(G);
    if (p == null) return "Jetzt geht das nicht.";
    if (mode && !["honest", "advisor", "evade"].includes(mode)) return "Unbekannte Strategie.";
    G.players[p].taxAuto = mode || null;
    fx(G, { k: "taxAuto", p, mode: mode || null });
  },
  stock(G, { sector, n }) {
    const p = manager(G);
    if (p == null) return "Jetzt kannst du nicht an der Börse handeln.";
    n = Math.round(+n);
    const err = stockError(G, p, sector, n);
    if (err) return err;
    const P = G.players[p], q = stockQuote(G, p, sector, n);
    if (n > 0) { P.money -= q.total; P.shares[sector] = (P.shares[sector] || 0) + n; }
    else { P.money += q.total; P.shares[sector] += n; if (!P.shares[sector]) delete P.shares[sector]; }
    fx(G, { k: "stock", p, sector, n, total: q.total });
    log(G, p, pname(G, p) + (n > 0 ? " kauft " : " verkauft ") + Math.abs(n) + " " + SECTORS[sector].name + "-Aktie" + (Math.abs(n) === 1 ? "" : "n") + " zu je " + fmt(price(G, sector)) + ".");
    afterManage(G);
  },
  loan(G, { amount }) {
    const p = manager(G);
    if (p == null) return "Jetzt geht das nicht.";
    amount = Math.round(+amount / 100) * 100;
    const P = G.players[p];
    if (!amount) return "Wie viel?";
    if (amount > 0) {
      if (!rulesFor(G, p).loans) return "Kredite sind ausgeschaltet.";
      if (amount > loanRoom(G, p)) return "So viel leiht dir die Bank nicht (höchstens " + fmt(loanRoom(G, p)) + ").";
      P.loan += amount; P.money += amount;
      log(G, p, pname(G, p) + " nimmt einen Kredit über " + fmt(amount) + " auf.");
    } else {
      const back = Math.min(-amount, P.loan);
      if (G.phase === "debt") return "Erst die Schulden bezahlen.";
      if (P.money < back) return "Dafür fehlt dir das Geld.";
      P.loan -= back; P.money -= back;
      log(G, p, pname(G, p) + " zahlt " + fmt(back) + " Kredit zurück.");
    }
    fx(G, { k: "loan", p, amount });
    afterManage(G);
  },
  build(G, { field }) {
    const p = manager(G);
    if (p == null) return "Jetzt kannst du nicht ausbauen.";
    const err = canBuild(G, p, field);
    if (err) return err;
    G.players[p].money -= housePrice(field);
    G.houses[field] = (G.houses[field] || 0) + 1;
    const hotel = G.houses[field] > G.rules.hotelAfter;
    fx(G, { k: "build", p, field, hotel });
    log(G, p, pname(G, p) + (hotel ? " baut die Konzernzentrale " : " baut aus: ") + FIELDS[field].name + ".");
    afterManage(G);
  },
  sell(G, { field }) {
    const p = manager(G);
    if (p == null) return "Jetzt kannst du nicht zurückbauen.";
    const err = canSell(G, p, field);
    if (err) return err;
    const n = G.houses[field], hotel = n > G.rules.hotelAfter;
    if (hotel && G.rules.limitHouses) {
      const st = bankStock(G), back = Math.min(G.rules.hotelAfter, st.houses);
      G.houses[field] = back; G.players[p].money += Math.floor(housePrice(field) / 2) * (n - back);
    } else { G.houses[field] = n - 1; G.players[p].money += Math.floor(housePrice(field) / 2); }
    if (!G.houses[field]) delete G.houses[field];
    fx(G, { k: "sell", p, field });
    log(G, p, pname(G, p) + " baut " + (hotel ? "die Konzernzentrale" : "eine Stufe") + " von " + FIELDS[field].name + " zurück.");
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
    if (p == null || G.phase === "debt") return "Jetzt kannst du keine Hypothek ablösen.";
    const err = canUnmortgage(G, p, field);
    if (err) return err;
    G.players[p].money -= unmortgageCost(G, field); delete G.mortgaged[field];
    fx(G, { k: "unmortgage", p, field });
    log(G, p, pname(G, p) + " löst die Hypothek auf " + FIELDS[field].name + " ab.");
  },
  seedMode(G, { mode }) {
    const p = manager(G), P = p != null ? G.players[p] : null;
    if (!P || !P.seed) return "Du hast kein Startdepot.";
    if (!["first", "split", "manual"].includes(mode)) return "Unbekannte Wahl.";
    P.seedMode = mode;
    fx(G, { k: "seedMode", p, mode });
    log(G, p, pname(G, p) + (mode === "manual" ? " legt das Startdepot selbst an." : mode === "split" ? " teilt das Startdepot auf die ersten zwei Firmen auf." : " legt das Startdepot in der Branche der ersten Firma an."));
    // bereits gekaufte Firmen zählen sofort
    if (mode !== "manual") for (const i of owns(G, p).filter(i => FIELDS[i].t === "company")) { if (!P.seed) break; seedOnBuy(G, p, i); }
  },
  seedInvest(G, { sector, n }) {
    const p = manager(G), P = p != null ? G.players[p] : null;
    if (!P || !P.seed) return "Dein Startdepot ist leer.";
    if (!SECTORS[sector]) return "Unbekannte Branche.";
    n = Math.round(+n) || 0;
    const pr = price(G, sector);
    if (n < 1) n = Math.floor(P.seed / pr);
    if (n < 1) return "Für eine " + SECTORS[sector].name + "-Aktie reicht das Depot nicht (" + fmt(pr) + ").";
    if (sharesFree(G, sector) < 1) return "Alle " + SECTORS[sector].name + "-Aktien sind vergeben.";
    if (n * pr > P.seed) return "So viel ist nicht im Depot.";
    if (!P.seedMode) P.seedMode = "manual";
    if (!seedBuy(G, p, sector, n * pr)) return "Das hat nicht geklappt.";
  },
  takeover(G, { field }) {
    const p = manager(G);
    if (p == null || G.phase === "debt" || G.phase === "buy") return "Jetzt kannst du keine Firma übernehmen.";
    const err = takeoverError(G, p, field);
    if (err) return err;
    const o = G.owner[field], cost = takeoverPrice(G, field), P = G.players[p];
    P.takeTurn = G.turn;
    P.money -= cost; credit(G, o, cost, "takeover");
    G.owner[field] = p;
    fx(G, { k: "pay", from: p, to: o, amount: cost, why: "takeover" });
    fx(G, { k: "takeover", p, from: o, field, amount: cost });
    log(G, p, pname(G, p) + " übernimmt mit der Aktienmehrheit " + FIELDS[field].name + " von " + pname(G, o) + " für " + fmt(cost) + ".");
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
const normShares = s => Object.fromEntries(Object.entries(s || {}).filter(([k, n]) => SECTORS[k] && Math.round(+n) > 0).map(([k, n]) => [k, Math.round(+n)]));
const normSide = s => ({ fields: [...new Set((s && s.fields) || [])].map(Number), money: Math.max(0, Math.round(+(s && s.money) || 0)), cards: ((s && s.cards) || []).slice(), shares: normShares(s && s.shares), debt: Math.max(0, Math.round(+(s && s.debt) || 0)) });
function afterManage(G) {
  if (G.phase !== "debt") return;
  const d = G.debts[0];
  if (d && G.players[d.p].money >= d.amount) { settleDebt(G); resume(G); }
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

// ---------------------------------------------------------------------
// Bots
// ---------------------------------------------------------------------
const SECTOR_W = { handwerk: 0.7, gastro: 1.0, handel: 1.15, logistik: 1.45, industrie: 1.35, pharma: 1.2, tech: 1.1, finanzen: 1.15 };
const weightOf = (G, s) => SECTOR_W[s] * (0.6 + 0.4 * G.market.idx[s] / 100);
function portfolio(G, p, own) {
  let v = 0;
  for (const i of BUYABLE) if (own[i] === p) v += FIELDS[i].price * (G.mortgaged[i] ? 0.6 : 1);
  for (const g of SECTOR_ORDER) {
    const gf = SECTOR_FIELDS[g], mine = gf.filter(i => own[i] === p).length;
    const sum = gf.reduce((s, i) => s + FIELDS[i].price, 0);
    if (mine === gf.length) v += sum * 2.2 * weightOf(G, g);
    else if (mine === gf.length - 1) v += sum * 0.3 * weightOf(G, g);
    else if (mine && gf.some(i => own[i] != null && own[i] !== p)) v += 20 * mine;
  }
  const plants = PLANT_FIELDS.filter(i => own[i] === p).length; v += [0, 0, 60, 160, 300][plants] * (0.7 + 0.3 * G.market.energy / 100);
  const utils = UTILS.filter(i => own[i] === p).length; if (utils === 2) v += 60;
  return v;
}
function threat(G, p, own) {
  let t = 0;
  for (const g of SECTOR_ORDER) {
    const gf = SECTOR_FIELDS[g], o = own[gf[0]];
    if (o != null && o !== p && !G.players[o].bankrupt && gf.every(i => own[i] === o)) t += gf.reduce((s, i) => s + FIELDS[i].price, 0) * 1.6 * weightOf(G, g);
  }
  return t;
}
export function tradeScore(G, p, o) {
  const own = { ...G.owner };
  for (const i of o.give.fields) own[i] = o.to;
  for (const i of o.get.fields) own[i] = o.from;
  const before = portfolio(G, p, G.owner) - threat(G, p, G.owner);
  const after = portfolio(G, p, own) - threat(G, p, own);
  const sign = p === o.from ? 1 : -1;
  let money = sign * (o.get.money - o.give.money);
  const sv = s => Object.entries(s.shares || {}).reduce((v, [k, n]) => v + n * price(G, k), 0);
  money += sign * (sv(o.get) - sv(o.give)) * 0.95;
  if (o.get.debt) {
    const d = debtBetween(G, o.from, o.to);
    const collectible = d ? Math.min(o.get.debt, Math.max(0, liquidity(G, o.from))) : o.get.debt;
    money += sign > 0 ? o.get.debt : -collectible;
  }
  const cards = sign * (o.get.cards.length - o.give.cards.length) * 30;
  const takes = p === o.from ? o.get.fields : o.give.fields;
  money -= takes.filter(i => G.mortgaged[i]).reduce((s, i) => s + interestOf(G, i, p), 0);
  const cash = G.players[p].money;
  money *= cash < 300 ? 1.4 : cash < 800 ? 1.1 : cash < 1500 ? 0.9 : cash < 3000 ? 0.7 : 0.55;
  if (money < 0 && cash + money < 150) money *= 1.6;
  return after - before + money + cards;
}
export function botAccepts(G, p, o) {
  const need = G.players[p].level === "easy" ? -25 : 12;
  return tradeScore(G, p, o) >= need;
}
function reserve(G, p) {
  const others = active(G).filter(q => q !== p);
  let maxRent = 0;
  for (const i of BUYABLE) { const o = G.owner[i]; if (o != null && o !== p && others.includes(o)) maxRent = Math.max(maxRent, rentOf(G, i, 8)); }
  const unowned = BUYABLE.filter(i => G.owner[i] == null).length;
  const winter = G.market.season === 3 ? energyOf(G, p).cost : 0;
  return Math.min(600, Math.max(unowned > 14 ? 60 : 120, Math.round(maxRent * 0.45) + Math.max(0, winter)));
}
function fieldValue(G, p, i) {
  const own = { ...G.owner };
  const base = portfolio(G, p, own) - threat(G, p, own);
  own[i] = p;
  const mine = portfolio(G, p, own) - threat(G, p, own);
  let block = 0;
  for (const q of active(G)) { if (q === p) continue; const o2 = { ...G.owner, [i]: q }; block = Math.max(block, threat(G, p, o2) - threat(G, p, G.owner)); }
  return Math.max(FIELDS[i].price * 0.8, mine - base) + block * 0.5;
}
/** Geld beschaffen: Aktien → Kredit → lose Hypotheken → Ausbau → Hypotheken auf vollen Branchen */
function raiseStep(G, p) {
  const P = G.players[p];
  const held = SECTOR_ORDER.filter(s => (P.shares[s] || 0) > 0).sort((a, b) => change(G, a) - change(G, b));
  if (held.length) {
    const need = G.debts[0] ? G.debts[0].amount - P.money : 100;
    const n = Math.min(P.shares[held[0]], Math.max(1, Math.ceil(need / price(G, held[0]))));
    return { type: "stock", sector: held[0], n: -n };
  }
  const room = loanRoom(G, p), need = G.debts[0] ? G.debts[0].amount - P.money : 0;
  if (room >= 100 && need > 0) return { type: "loan", amount: Math.min(room, Math.ceil(need / 100) * 100) };
  const mine = owns(G, p);
  const loose = mine.filter(i => !G.mortgaged[i] && !canMortgage(G, p, i) && !(FIELDS[i].group && hasMonopoly(G, p, FIELDS[i].group))).sort((a, b) => FIELDS[a].price - FIELDS[b].price);
  if (loose.length) return { type: "mortgage", field: loose[0] };
  const withH = mine.filter(i => (G.houses[i] || 0) > 0 && !canSell(G, p, i)).sort((a, b) => (G.houses[b] - G.houses[a]) || (housePrice(a) - housePrice(b)));
  if (withH.length) return { type: "sell", field: withH[0] };
  const rest = mine.filter(i => !G.mortgaged[i] && !canMortgage(G, p, i)).sort((a, b) => FIELDS[a].price - FIELDS[b].price);
  if (rest.length) return { type: "mortgage", field: rest[0] };
  return null;
}
/** verbleibende Runden (geschätzt) */
const roundsLeft = G => G.rules.endMode === "rounds" ? Math.max(1, G.rules.endRounds - G.round + 1) : 14;
const LAND = 0.028;   // Chance je Zug, auf einem bestimmten Feld zu landen (grob)
/** Mieteinnahmen einer Branche je Runde, getrennt nach Vermieter */
function sectorFlow(G, s) {
  const act = active(G), by = {};
  for (const i of SECTOR_FIELDS[s]) {
    const o = G.owner[i];
    if (o == null || G.mortgaged[i] || G.players[o].bankrupt) continue;
    by[o] = (by[o] || 0) + rentOf(G, i, 7) * LAND;
  }
  return { by, n: act.length };
}
/** Wert einer Aktie für p bis zum Spielende: Gewinnbeteiligung, eigene Ersparnis, Dividende, Kurs */
function shareWorth(G, p, s) {
  const L = roundsLeft(G), r = cutRate(G), F = sectorFlow(G, s), R = rulesFor(G, p);
  let v = 0;
  for (const [o, f] of Object.entries(F.by)) {
    if (+o === p) continue;
    v += f * (F.n - 2) * r * L * 0.8;   // andere zahlen an o – ich kassiere mit
    v += f * r * L * 0.8;               // ich zahle weniger, wenn ich selbst lande
  }
  if (F.by[p]) v += F.by[p] * (F.n - 1) * r * L * 0.35;   // eigene Branche: Abfluss an fremde Aktionäre verhindern
  v += price(G, s) * R.divRate / 100 * CYCLE[G.market.cycle].div * L / 6;
  return v + price(G, s) * 0.97;
}
/** Lohnt sich eine Übernahme? Gewinn = Mehrwert der Firma minus Preis */
function takeGain(G, p, i) { return fieldValue(G, p, i) - takeoverPrice(G, i); }
/** Bedrohung: Einem Gegner fehlt genau meine Firma zur ganzen Branche und er könnte die Mehrheit bekommen.
 *  Liefert die Zahl der Aktien, mit denen p die Übernahme sicher blockiert (0 = keine Gefahr). */
function blockTarget(G, p, s) {
  const gf = SECTOR_FIELDS[s];
  if (!G.rules.takeover || !gf.some(i => G.owner[i] === p)) return 0;
  const qs = [...new Set(gf.filter(i => G.owner[i] !== p).map(i => G.owner[i]))];
  if (qs.length !== 1 || qs[0] == null || G.players[qs[0]].bankrupt) return 0;
  const Q = G.players[qs[0]], P = G.players[p];
  if ((Q.shares[s] || 0) + sharesFree(G, s) + (P.shares[s] || 0) < majority(G)) return 0;
  return G.rules.shareCap - majority(G) + 1;
}
const blockNeed = (G, p, s) => Math.max(0, blockTarget(G, p, s) - (G.players[p].shares[s] || 0));
/** Börse: Aktien nach ihrem Wert kaufen, Mehrheiten anstreben oder blockieren, verkaufen in der Krise */
function stockStep(G, p) {
  const P = G.players[p], R = rulesFor(G, p), M = G.market, res = reserve(G, p), easy = P.level === "easy";
  if (P.stockTurn === G.turn && P.stockOps >= 3) return null;
  const mark = () => { if (P.stockTurn !== G.turn) { P.stockTurn = G.turn; P.stockOps = 0; } P.stockOps++; };
  const cy = CYCLE[M.cycle].id, L = roundsLeft(G), fee = R.stockFee / 100;
  const keep = s => blockTarget(G, p, s) > 0;
  // Verkaufen: Aktie ist deutlich weniger wert als ihr Kurs (Krise, fallende Kurse)
  for (const s of SECTOR_ORDER) {
    const n = P.shares[s] || 0;
    if (!n) continue;
    const w = shareWorth(G, p, s), pr = price(G, s);
    const fear = (cy === "krise" && SECTORS[s].beta > 0.8) || (change(G, s) < -8 && !easy);
    if ((fear && w < pr * 1.05 || w < pr * 0.88) && !keep(s) && !(P.shares[s] >= majority(G) && takeoverTargets(G, p).some(i => FIELDS[i].group === s))) {
      mark(); return { type: "stock", sector: s, n: -n };
    }
  }
  const unowned = BUYABLE.filter(i => G.owner[i] == null).length;
  const spare = P.money - res - Math.min(700, unowned * 25) - 150;
  if (spare < 80) return null;
  let best = null;
  for (const s of SECTOR_ORDER) {
    const free = sharesFree(G, s), have = P.shares[s] || 0;
    if (!free) continue;
    const pr = price(G, s), cost = pr * (1 + fee);
    let worth = shareWorth(G, p, s) * (easy ? 0.8 + rnd() * 0.4 : 0.95 + rnd() * 0.1);
    let want = 0, extra = 0;
    // Mehrheit für eine Übernahme
    if (R.takeover !== false && G.rules.takeover) {
      const gf = SECTOR_FIELDS[s], need = majority(G) - have;
      if (need > 0 && need <= free) {
        const gain = Math.max(0, ...gf.filter(i => G.owner[i] != null && G.owner[i] !== p && !G.mortgaged[i] && !hasMonopoly(G, G.owner[i], s)).map(i => takeGain(G, p, i)));
        if (gain > 60 && gf.some(i => G.owner[i] === p)) { extra = gain / need; want = need; }
      }
      const b = blockNeed(G, p, s);
      if (b > 0 && b <= free) {
        const rival = G.owner[gf.find(i => G.owner[i] !== p)];
        const loss = threat(G, p, { ...G.owner, ...Object.fromEntries(gf.map(i => [i, rival])) }) - threat(G, p, G.owner);
        if (loss * 0.7 / b > extra) { extra = loss * 0.7 / b; want = b; }
      }
    }
    const score = (worth + extra) / cost;
    if (score < 1.08) continue;
    if (!best || score > best.score) best = { s, score, cost, want, extra };
  }
  if (!best) return null;
  const budget = best.want ? Math.min(spare + (best.extra > 100 ? 200 : 0), best.want * best.cost) : Math.min(spare, 150 + rnd() * 350);
  const n = Math.min(sharesFree(G, best.s), best.want || 4, Math.floor(budget / best.cost));
  if (n < 1) return null;
  mark();
  return { type: "stock", sector: best.s, n };
}
/** Übernahme oder Abwehr */
function takeoverStep(G, p) {
  const P = G.players[p], res = reserve(G, p);
  if (!G.rules.takeover) return null;
  let best = null;
  for (const i of takeoverTargets(G, p)) {
    const cost = takeoverPrice(G, i), gain = takeGain(G, p, i);
    if (P.money - cost < res * 0.7 || gain < 40) continue;
    if (!best || gain > best.gain) best = { i, gain };
  }
  if (best) return { type: "takeover", field: best.i };
  // Abwehr: Hat ein Gegner die Mehrheit und fehlt ihm genau meine Firma, belaste ich sie mit einer Hypothek
  if (P.level === "easy") return null;
  for (const s of SECTOR_ORDER) {
    const gf = SECTOR_FIELDS[s], mine = gf.filter(i => G.owner[i] === p && !G.mortgaged[i]);
    if (mine.length !== 1) continue;
    const others = gf.filter(i => G.owner[i] !== p), qs = [...new Set(others.map(i => G.owner[i]))];
    if (qs.length !== 1 || qs[0] == null || G.players[qs[0]].bankrupt) continue;
    if ((G.players[qs[0]].shares[s] || 0) >= majority(G) && !canMortgage(G, p, mine[0])) return { type: "mortgage", field: mine[0] };
  }
  return null;
}
/** Hypothek nicht ablösen, solange ein Gegner mit Aktienmehrheit die Firma sonst übernehmen könnte */
function underThreat(G, p, i) {
  const f = FIELDS[i];
  if (!f.group || !G.rules.takeover) return false;
  return G.players.some((Q, q) => q !== p && !Q.bankrupt && (Q.shares[f.group] || 0) >= majority(G));
}
function manageStep(G, p) {
  const P = G.players[p], res = reserve(G, p), R = rulesFor(G, p);
  // Kredit zurückzahlen, wenn viel Geld da ist
  if (P.loan && P.money - res > 900) return { type: "loan", amount: -Math.min(P.loan, Math.floor((P.money - res - 600) / 100) * 100) };
  const mort = owns(G, p).filter(i => G.mortgaged[i]).sort((a, b) => {
    const ga = FIELDS[a].group && hasMonopoly(G, p, FIELDS[a].group) ? 0 : 1, gb = FIELDS[b].group && hasMonopoly(G, p, FIELDS[b].group) ? 0 : 1;
    return ga - gb || FIELDS[a].price - FIELDS[b].price;
  });
  const tk = takeoverStep(G, p); if (tk) return tk;
  for (const i of mort) if (P.money - unmortgageCost(G, i) >= res + 100 && (FIELDS[i].group && hasMonopoly(G, p, FIELDS[i].group) || P.money > 900) && !underThreat(G, p, i)) return { type: "unmortgage", field: i };
  const groups = SECTOR_ORDER.filter(g => hasMonopoly(G, p, g) && !SECTOR_FIELDS[g].some(i => G.mortgaged[i]));
  groups.sort((a, b) => weightOf(G, b) - weightOf(G, a));
  for (const g of groups) {
    const gf = SECTOR_FIELDS[g].slice().sort((a, b) => (G.houses[a] || 0) - (G.houses[b] || 0) || FIELDS[b].price - FIELDS[a].price);
    for (const i of gf) {
      if (canBuild(G, p, i)) continue;
      if (P.money - housePrice(i) >= res) return { type: "build", field: i };
    }
    // Kredit für den Ausbau, wenn die Zinsen günstig sind
    const i = gf.find(j => !canBuild(G, p, j) || G.players[p].money < housePrice(j));
    if (i != null && R.loans && loanRate(G, p) <= 8 && (G.houses[i] || 0) < 3 && P.loan < 1500) {
      const room = loanRoom(G, p), amt = Math.min(room, Math.ceil((housePrice(i) * 2 + res - P.money) / 100) * 100);
      if (room >= 200 && P.money < housePrice(i) + res && (!G.rules.rating || ratingOf(G, p, amt).add <= 1)) return { type: "loan", amount: amt };
    }
  }
  if (R.market) { const st = stockStep(G, p); if (st) return st; }
  return null;
}
function debtDeal(G, p, d) {
  if (d.to == null || G.players[d.to].bankrupt) return null;
  const key = G.turn + ":" + d.to + ":" + d.why;
  if (G.debtTried === key) return null;
  const P = G.players[p];
  const loose = owns(G, p).filter(i => !G.mortgaged[i] && !(FIELDS[i].group && hasMonopoly(G, p, FIELDS[i].group))).reduce((s, i) => s + mortgageValue(i), 0);
  if (P.money + loose + shareValue(G, p) + loanRoom(G, p) >= d.amount) return null;
  G.debtTried = key;
  const q = d.to, mine = owns(G, p).filter(i => !(FIELDS[i].group && groupHasBuildings(G, FIELDS[i].group)));
  let best = null;
  for (const i of mine) {
    for (const f of [1, 0.8, 0.6, 0.4]) {
      const amt = Math.min(d.amount, r10(FIELDS[i].price * f * (G.mortgaged[i] ? 0.55 : 1.15)));
      if (amt <= 0) continue;
      const o = { from: p, to: q, give: { fields: [i], money: 0, cards: [], shares: {} }, get: { fields: [], money: 0, cards: [], shares: {}, debt: amt } };
      if (tradeError(G, o)) continue;
      const mineS = tradeScore(G, p, o), theirs = tradeScore(G, q, o);
      if (mineS < -40 || theirs < (G.players[q].bot ? 12 : 25)) continue;
      if (!best || mineS > best.s) best = { o, s: mineS };
      break;
    }
  }
  return best ? { type: "propose", to: q, give: best.o.give, get: best.o.get } : null;
}
function tradeIdea(G, p) {
  const P = G.players[p];
  if (P.level === "easy" && rnd() < 0.6) return null;
  const mineAll = owns(G, p);
  const okFor = (q, theirs) => theirs >= (G.players[q].bot ? 12 : 30);
  function search(q, want, need) {
    const gives = mineAll.filter(j => !want.includes(j) && !(FIELDS[j].group && groupHasBuildings(G, FIELDS[j].group)) && !(FIELDS[j].group && want.some(w => FIELDS[w].group === FIELDS[j].group))).map(j => [j]);
    for (const g2 of SECTOR_ORDER) {
      const gf2 = SECTOR_FIELDS[g2];
      if (!gf2.some(i => G.owner[i] === q) || groupHasBuildings(G, g2) || want.some(w => FIELDS[w].group === g2)) continue;
      const lack = gf2.filter(i => G.owner[i] !== q);
      if (lack.length > 1 && lack.every(i => G.owner[i] === p)) gives.push(lack);
    }
    let best = null;
    for (const give of [[], ...gives]) {
      for (const m of [0, 50, 100, 150, 200, 300, 400, 600, 800, 1000, 1300]) {
        for (const dir of give.length ? [1, -1] : [1]) {
          if (!give.length && m === 0) continue;
          const o = { from: p, to: q, give: { fields: give, money: dir > 0 ? m : 0, cards: [], shares: {} }, get: { fields: want, money: dir < 0 ? m : 0, cards: [], shares: {} } };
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
  for (const g of SECTOR_ORDER) {
    const gf = SECTOR_FIELDS[g], mine = gf.filter(i => G.owner[i] === p);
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
  if (G.round < 6) return null;
  for (const g of SECTOR_ORDER) {
    const gf = SECTOR_FIELDS[g], mine = gf.filter(i => G.owner[i] === p);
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
/** Steuerwahl eines Bots */
function botTax(G, p) {
  const T = G.tax, P = G.players[p], opts = taxOptions(G, p, T.due);
  const ev = opts.find(o => o.mode === "evade"), adv = opts.find(o => o.mode === "advisor");
  if (ev && T.due >= 80 && (P.suspicion || 0) < 30 && P.risk > 0.5 && ev.risk < 45 && rnd() < P.risk) return { type: "tax", mode: "evade" };
  if (adv && adv.pay < T.due - 20) return { type: "tax", mode: "advisor" };
  return { type: "tax", mode: "honest" };
}
export function botAction(G) {
  const p = G.who, P = G.players[p], R = rulesFor(G, p), easy = P.level === "easy";
  switch (G.phase) {
    case "offer": return { type: "respond", accept: botAccepts(G, p, G.offer) };
    case "tax": return botTax(G, p);
    case "auction": {
      const A = G.auction, v = fieldValue(G, p, A.field) * (easy ? 0.85 : 1) * (0.92 + rnd() * 0.16);
      const cap = Math.min(v, P.money - Math.min(reserve(G, p), P.money * 0.3));
      const step = A.high < 100 ? 10 : A.high < 400 ? 20 : 50;
      const next = Math.max(A.high + step, A.high ? 0 : r10(FIELDS[A.field].price * 0.4));
      return next <= cap ? { type: "bid", amount: next } : { type: "pass" };
    }
    case "debt": {
      const d = G.debts[0];
      const deal = debtDeal(G, p, d);
      if (deal) return deal;
      if (liquidity(G, p) < d.amount) return { type: "bankrupt" };
      return raiseStep(G, p) || { type: "bankrupt" };
    }
    case "buy": {
      const i = G.buy, cost = FIELDS[i].price, val = fieldValue(G, p, i), res = reserve(G, p);
      if (P.money >= cost && (P.money - cost >= res || val > cost * 1.6)) return { type: "buy" };
      if (P.money < cost && val > cost * 1.6 && liquidity(G, p) - cost > res) {
        const s = raiseStep(G, p); if (s && (s.type === "mortgage" || s.type === "stock" || s.type === "loan")) return s.type === "loan" ? { type: "loan", amount: Math.ceil((cost - P.money) / 100) * 100 } : s;
      }
      return { type: "decline" };
    }
    case "roll": {
      if (G.offerTried !== G.turn + ":" + p) { G.offerTried = G.turn + ":" + p; const t = tradeIdea(G, p); if (t) return t; }
      const m = manageStep(G, p); if (m) return m;
      if (P.jail) {
        const early = BUYABLE.filter(i => G.owner[i] == null).length > 8;
        if (P.cards.length && early) return { type: "jailCard" };
        if (early && P.money >= R.jailFine + reserve(G, p)) return { type: "jailPay" };
      }
      return { type: "roll" };
    }
    case "post": { const m = manageStep(G, p); if (m) return m; return { type: "end" }; }
  }
  return null;
}
