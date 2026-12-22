// =====================================================================
// Monopoly Wirtschaft – Oberfläche: Übersicht, Regel-Editor und Spiel.
// Regeln, Markt und Bots: wirt-engine.js · Brett: wirt-draw.js · Töne: insel-audio.js
//
// Spielstand (über ctx.save):
//   { played, wins, saved (laufendes Spiel), rulesets (eigene Regelwerke), last (Einstellungen) }
// =====================================================================
import * as E from "./wirt-engine.js?v=5";
import * as U from "./stats-ui.js?v=1";
import { snapshot, pushHistory } from "./stats.js?v=1";
import * as D from "./wirt-draw.js?v=2";
import { createAudio } from "./insel-audio.js?v=6";
import { ruleKit, splitNote, botTag, tidyBot } from "./rules-edit.js?v=1";

const BOT_NAMES = ["Anna", "Bruno", "Clara", "Doris", "Emil", "Frieda"];
const SPEED = { fast: 380, normal: 850, slow: 1500 };
const SPEED_NAME = { fast: "Schnell", normal: "Normal", slow: "Gemütlich" };
const clone = o => JSON.parse(JSON.stringify(o));
const uid = () => Math.random().toString(36).slice(2, 10);
const fmt = E.fmt;
const F = E.FIELDS;
const plural = (n, one, many) => n + " " + (n === 1 ? one : many);
const num = v => (Math.round(v * 10) / 10).toLocaleString("de-DE");
const signed = v => (v >= 0 ? "+" : "−") + fmt(Math.abs(v));
const pctS = v => (v > 0 ? "+" : v < 0 ? "−" : "±") + num(Math.abs(v)) + " %";
const PLANT_EMOJI = { kohle: "🏭", gas: "🔥", solar: "☀️", wind: "🌬️" };
const fieldColor = i => F[i].group ? E.SECTORS[F[i].group].color : F[i].t === "plant" ? "#3d4b5c" : "#8f9aa3";
const fieldIcon = i => F[i].group ? E.SECTORS[F[i].group].icon : F[i].t === "plant" ? PLANT_EMOJI[F[i].plant] : F[i].icon === "power" ? "⚡" : "♨️";
const SVGNS = "http://www.w3.org/2000/svg";

function defaultCfg() {
  return {
    seats: [
      { name: "Du", type: "human", level: "normal", color: 1, token: "auto" },
      { name: "Anna", type: "bot", level: "normal", color: 0, token: "hut" },
      { name: "Bruno", type: "bot", level: "normal", color: 2, token: "hund" },
      { name: "Clara", type: "bot", level: "normal", color: 3, token: "schiff" }
    ],
    rulesId: "standard", rules: null, speed: "normal", startMode: "random", sound: true, vol: 0.6, anim: true
  };
}
function normRec(r) {
  r = r || {};
  const out = {
    played: r.played || 0, wins: r.wins || 0, saved: r.saved || null, history: Array.isArray(r.history) ? r.history : [],
    rulesets: Array.isArray(r.rulesets) ? r.rulesets : [],
    last: r.last && Array.isArray(r.last.seats) && r.last.seats.length >= 2 ? r.last : defaultCfg()
  };
  if (!SPEED[out.last.speed]) out.last.speed = "normal";
  for (const s of out.last.seats) {
    if (!(s.color >= 0 && s.color < E.PLAYER_COLORS.length)) s.color = 0;
    if (!E.TOKENS.includes(s.token)) s.token = E.TOKENS[0];
  }
  return out;
}
/** kleine Kurve als SVG */
function sparkSvg(arr, w, hh, col) {
  const svg = document.createElementNS(SVGNS, "svg");
  svg.setAttribute("viewBox", "0 0 " + w + " " + hh); svg.setAttribute("width", String(w)); svg.setAttribute("height", String(hh)); svg.setAttribute("class", "wi-spark");
  if (arr && arr.length > 1) {
    const lo = Math.min(...arr), hi = Math.max(...arr), span = Math.max(1e-6, hi - lo);
    const pts = arr.map((v, k) => (w * k / (arr.length - 1)).toFixed(1) + "," + (hh - 2 - (v - lo) / span * (hh - 4)).toFixed(1));
    const area = document.createElementNS(SVGNS, "polygon");
    area.setAttribute("points", "0," + hh + " " + pts.join(" ") + " " + w + "," + hh); area.setAttribute("fill", col); area.setAttribute("opacity", ".15");
    const line = document.createElementNS(SVGNS, "polyline");
    line.setAttribute("points", pts.join(" ")); line.setAttribute("fill", "none"); line.setAttribute("stroke", col); line.setAttribute("stroke-width", "1.6"); line.setAttribute("stroke-linejoin", "round");
    svg.append(area, line);
  }
  return svg;
}

export function mount(root, ctx) {
  const { h } = ctx;
  const rec = normRec(ctx.record);
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  let destroyed = false, cleanups = [], G = null;
  const audio = createAudio();
  const cfgSound = () => { const c = rec.last; audio.set({ on: c.sound !== false, vol: c.vol == null ? 0.6 : c.vol }); };
  cfgSound();
  const wrap = h("div", { class: "is mo wi" });
  root.appendChild(wrap);

  const persist = () => ctx.save({ played: rec.played, wins: rec.wins, saved: rec.saved, rulesets: rec.rulesets, last: rec.last, history: rec.history });
  // ---------- Statistik ----------
  const STATS_D = { fieldName: i => E.FIELDS[i].name, fieldColor: i => fieldColor(i), cardText: id => { const c = E.CARD_BY_ID[id]; return c ? (c.text.length > 70 ? c.text.slice(0, 68) + "…" : c.text) : id; }, sectorName: s => E.SECTORS[s] ? E.SECTORS[s].icon + " " + E.SECTORS[s].name : s, sectorColor: s => E.SECTORS[s] ? E.SECTORS[s].color : "#888" };
  const statsView = G0 => snapshot(G0, { kind: "wirt", winners: G0.phase === "over" ? G0.winners || [] : [], wealth: G0.players.map((_, p) => E.wealth(G0, p)), money: G0.players.map(P => P.bankrupt ? 0 : P.money) });
  const statsTitle = v => "📊 Statistik" + (v.winners && v.winners.length ? " – " + v.winners.map(i => v.players[i].name).join(" & ") + (v.winners.length > 1 ? " gewinnen" : " gewinnt") : " – laufendes Spiel");
  const showStats = (v, host, onClose) => U.openOverlay(h, host, statsTitle(v), body => body.appendChild(E.statsRender(h, U, v, STATS_D)), onClose);
  function show(fn) {
    for (const c of cleanups.splice(0)) { try { c(); } catch (_) {} }
    wrap.textContent = "";
    fn();
    const sc = root.closest(".main-scroll"); if (sc) sc.scrollTop = 0;
  }
  const put = (el, ...kids) => { for (const k of kids.flat(Infinity)) if (k != null && k !== false) el.append(k); };
  const btn = (label, onclick, cls = "btn ghost", extra = {}) => h("button", { class: cls, type: "button", onclick, ...extra }, label);
  const card = (title, ...kids) => h("section", { class: "is-card" }, title ? h("h3", { class: "is-card-h" }, title) : null, ...kids);
  function tokenCv(color, type, sz = 22) {
    const cv = h("canvas", { class: "mo-tok", width: String(Math.round(sz * dpr)), height: String(Math.round(sz * dpr)) });
    cv.style.width = sz + "px"; cv.style.height = sz + "px";
    const g = cv.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    D.tokenArt(g, sz / 2, sz * 0.46, sz * 0.4, color, type, 0, false);
    return cv;
  }
  const dr = (label, v, on, cls = "") => h("div", { class: "mo-dr" + (on ? " on" : "") + (cls ? " " + cls : "") }, h("span", null, label), h("b", null, typeof v === "number" ? fmt(v) : v));
  /** Besitzkarte (Firma, Kraftwerk, Werk) */
  function deedCard(i, G0, opt = {}) {
    const o = G0 ? G0.owner[i] : null, f = F[i], R = G0 ? (o != null ? E.rulesOf(G0, o) : G0.rules) : E.DEFAULT_RULES;
    let head, body;
    if (f.t === "company") {
      const X = E.SECTORS[f.group], light = ["pharma", "gastro"].includes(f.group);
      head = h("div", { class: "mo-deed-h", style: { background: X.color, color: light ? "#1d2430" : "#fff" } }, h("small", null, X.icon + " " + X.long), h("b", null, f.name));
      const T = G0 ? E.rentTable(G0, i) : { rows: f.rent, full: f.rent[0] * 2, k: 1 };
      const n = G0 ? (G0.houses[i] || 0) : -1, mono = G0 && o != null && E.hasMonopoly(G0, o, f.group), HA = (G0 || { rules: R }).rules.hotelAfter;
      body = h("div", { class: "mo-deed-b" },
        G0 ? h("div", { class: "mo-dr small" }, h("span", null, "Stimmung " + Math.round(G0.market.idx[f.group]) + " · " + E.CYCLE[G0.market.cycle].name), h("b", null, "×" + num(Math.round(T.k * 100) / 100))) : null,
        dr("Miete", T.rows[0], n === 0 && !mono), R.doubleRent ? dr("… mit der ganzen Branche", T.full, n === 0 && mono) : null,
        [1, 2, 3, 4].filter(k => k <= HA).map(k => dr("mit " + k + " Ausbaustufe" + (k > 1 ? "n" : ""), T.rows[k], n === k)),
        dr("mit Konzernzentrale", T.rows[5], n > HA),
        h("div", { class: "mo-dsep" }),
        dr("Ausbau kostet", X.house, false, "small"),
        R.umsatz ? dr("Umsatz je Quartal", R.umsatz + " % der Miete", false, "small") : null,
        dr("Hypothek", E.mortgageValue(i), false, "small"),
        G0 ? shareholders(G0, f.group, o) : null,
        G0 && G0.rules.takeover && o != null ? dr("Übernahme (ab " + E.majority(G0) + " Aktien)", E.takeoverPrice(G0, i), false, "small") : null);
    } else if (f.t === "plant") {
      const X = E.PLANTS[f.plant];
      head = h("div", { class: "mo-deed-h plain" }, h("span", { class: "mo-deed-ic" }, PLANT_EMOJI[f.plant]), h("b", null, f.name));
      const cnt = G0 && o != null ? E.PLANT_FIELDS.filter(r => G0.owner[r] === o).length : 0;
      body = h("div", { class: "mo-deed-b" },
        [1, 2, 3, 4].map(k => dr(k === 1 ? "Miete" : "mit " + k + " Kraftwerken", G0 ? E.plantRent(G0, k) : E.PLANT_RENT[k], cnt === k)),
        G0 ? h("div", { class: "mo-dr small" }, h("span", null, "abhängig vom Energiepreis"), h("b", null, num(G0.market.energy))) : null,
        h("div", { class: "mo-dsep" }),
        h("div", { class: "mo-dr small" }, h("span", null, "Strom je Quartal"), h("b", null, E.SEASONS.map((S, k) => S.icon + X.out[k]).join(" "))),
        h("div", { class: "mo-dr small" }, h("span", null, "CO₂"), h("b", null, X.co2 ? (X.co2 === 1 ? "hoch" : "mittel") : "frei")),
        dr("Hypothek", E.mortgageValue(i), false, "small"));
    } else {
      head = h("div", { class: "mo-deed-h plain" }, h("span", { class: "mo-deed-ic" }, f.icon === "power" ? "⚡" : "♨️"), h("b", null, f.name));
      body = h("div", { class: "mo-deed-b" },
        h("p", { class: "mo-dtxt" }, "Miete: 4× die Augen, mit beiden Werken 10× – mal Energiepreis."),
        h("p", { class: "mo-dtxt" }, "Verdient an den Energiekosten der anderen mit (10 %)."),
        f.icon === "heat" ? h("p", { class: "mo-dtxt" }, "Im Winter sinken deine eigenen Heizkosten um 20 %.") : null,
        h("div", { class: "mo-dsep" }), dr("Hypothek", E.mortgageValue(i), false, "small"));
    }
    const foot = h("div", { class: "mo-deed-f" },
      h("span", null, "Preis " + fmt(f.price)),
      G0 && o != null ? h("span", { class: "mo-deed-o" }, h("i", { class: "is-dot", style: { background: G0.players[o].color } }), G0.players[o].name + (G0.mortgaged[i] ? " · Hypothek" : "")) : G0 ? h("span", { class: "is-muted" }, "Bank") : null);
    return h("div", { class: "mo-deed wi-deed" + (opt.small ? " small" : "") + (G0 && G0.mortgaged[i] ? " mort" : "") }, head, body, foot);
  }
  /** Aktionäre einer Branche als kleine Zeile */
  function shareholders(G0, sec, owner) {
    const list = G0.players.map((Q, q) => ({ Q, q, n: Q.bankrupt ? 0 : Q.shares[sec] || 0 })).filter(x => x.n);
    if (!list.length || !G0.rules.profitShare) return null;
    const r = E.cutRate(G0) * 100;
    return h("div", { class: "mo-dr small wi-holders" }, h("span", null, "Aktionäre (je " + num(r) + " % der Miete)"),
      h("b", null, list.map(x => h("span", { class: "wi-holder", title: x.Q.name + ": " + x.n + " Aktien" + (x.q === owner ? " (Eigentümer – behält seinen Anteil)" : " – bekommt " + num(r * x.n) + " % jeder Miete") }, h("i", { class: "is-dot", style: { background: x.Q.color } }), String(x.n)))));
  }
  function eventCard(id) {
    const c = E.CARD_BY_ID[id], chance = id[0] === "c";
    return h("div", { class: "mo-ecard " + (chance ? "chance" : "chest wi-news") },
      h("div", { class: "mo-ecard-h" }, chance ? "Zufall" : "Schlagzeile"),
      h("div", { class: "mo-ecard-i" }, chance ? "?" : "📰"),
      h("div", { class: "mo-ecard-t" }, c.text));
  }
  function reportCard(G0, p) {
    const P = G0.players[p], r = P.report;
    if (!r) return h("div", { class: "wi-rcard" }, h("div", { class: "wi-rcard-h" }, "Quartalsabrechnung"), h("div", { class: "is-muted" }, "Noch keine Abrechnung."));
    return h("div", { class: "wi-rcard" },
      h("div", { class: "wi-rcard-h" }, "📊 Quartalsabrechnung"),
      h("div", { class: "wi-rcard-n" }, tokenCv(P.color, P.token, 22), h("b", null, P.name), h("small", null, "Runde " + r.round)),
      h("div", { class: "wi-rlist" }, r.items.filter(it => it.v).map(it => h("div", { class: "wi-rline" }, h("span", null, it.label), h("b", { class: it.v < 0 ? "neg" : "pos" }, signed(it.v))))),
      h("div", { class: "wi-rsum" }, h("span", null, "Ergebnis"), h("b", { class: r.net < 0 ? "neg" : "pos" }, signed(r.net))),
      r.profit != null ? h("div", { class: "wi-rtax" }, h("span", null, "Gewinn im Quartal " + signed(r.profit).replace("+", "")), h("b", null, r.tax ? "Gewinnsteuer " + fmt(r.tax) : "steuerfrei")) : null);
  }
  const chip = (i, G0) => h("span", { class: "mo-chip" + (G0 && G0.mortgaged[i] ? " mort" : ""), title: F[i].name + (G0 && G0.mortgaged[i] ? " (Hypothek)" : ""), style: { background: fieldColor(i) } },
    G0 && G0.houses[i] ? (G0.houses[i] > G0.rules.hotelAfter ? "K" : String(G0.houses[i])) : "");

  // -------------------------------------------------------------------
  // Regeln
  // -------------------------------------------------------------------
  function currentRules() {
    const c = rec.last;
    if (c.rulesId === "custom" && c.rules) return E.normalizeRules(c.rules);
    if (c.rulesId && c.rulesId.startsWith("saved:")) {
      const s = rec.rulesets.find(x => "saved:" + x.id === c.rulesId);
      if (s) return E.normalizeRules(s.rules);
    }
    return E.presetRules(c.rulesId);
  }
  function currentBot() {
    const c = rec.last;
    if (c.rulesId === "custom") return clone(c.bot || {});
    if (c.rulesId && c.rulesId.startsWith("saved:")) { const s = rec.rulesets.find(x => "saved:" + x.id === c.rulesId); if (s) return clone(s.bot || {}); }
    return {};
  }
  function rulesSummary(R, bot) {
    const D0 = E.DEFAULT_RULES, out = [];
    out.push("Startgeld " + fmt(R.startMoney));
    out.push("Gehalt " + fmt(R.salary));
    out.push(R.market ? "Kurse ±" + R.volatility + " %" : "feste Kurse");
    if (R.divRate !== D0.divRate) out.push("Dividende " + R.divRate + " %");
    if (R.stockFee !== D0.stockFee) out.push("Börsengebühr " + R.stockFee + " %");
    if (R.seedMoney) out.push("Startdepot " + fmt(R.seedMoney));
    out.push(R.shareCap + " Aktien je Branche");
    if (R.profitShare) out.push("Gewinnbeteiligung " + num(Math.min(R.profitShare, 60 / R.shareCap)) + " % je Aktie");
    out.push(R.takeover ? "Übernahme ab " + Math.max(Math.floor(R.shareCap / 2) + 1, Math.ceil(R.shareCap * R.takeoverQuota / 100)) + " Aktien" : "keine Übernahmen");
    if (R.bankSale && R.auction) out.push("Bank versteigert ab Runde " + R.bankSale);
    out.push(R.loans ? "Kredite bis " + R.loanLimit + " %" + (R.rating ? " nach Bonität" : "") : "ohne Kredite");
    out.push(R.energy ? (R.energyCost === 100 ? "Energiekosten" : "Energie ×" + num(R.energyCost / 100)) : "ohne Energiekosten");
    out.push(R.profitTax ? "Gewinnsteuer bis " + R.profitTax + " %" : "keine Gewinnsteuer");
    out.push("Steuerfelder " + R.incomeTax + " % / " + R.wealthTax + " %");
    if (R.rentLink !== 30) out.push("Miete folgt Stimmung " + R.rentLink + " %");
    if (!R.estate) out.push("Pleite: alles an den Gläubiger");
    out.push(R.evasion ? "Tricksen (Prüfung " + R.auditBase + " %, Strafe ×" + num(R.penalty / 100) + ")" : "kein Tricksen");
    if (!R.advisor) out.push("ohne Steuerberater");
    if (!R.savings) out.push("keine Guthabenzinsen");
    if (R.umsatz !== D0.umsatz) out.push("Umsatz " + R.umsatz + " %");
    if (!R.auction) out.push("ohne Versteigerung");
    if (R.startDeeds) out.push(R.startDeeds + " Firmen zu Beginn");
    if (R.hotelAfter !== 4) out.push("Zentrale nach " + R.hotelAfter + " Stufen");
    if (R.limitHouses) out.push(R.houses + " Stufen, " + R.hotels + " Zentralen");
    if (!R.doubleRent) out.push("keine doppelte Miete");
    if (!R.rentInJail) out.push("in U-Haft keine Miete");
    out.push(R.endMode === "last" ? "bis einer übrig ist" : R.endMode === "bankrupt" ? "Ende nach " + plural(R.endBankrupt, "Pleite", "Pleiten") : "Ende nach " + R.endRounds + " Runden");
    const bt = botTag(bot); if (bt) out.push(bt);
    return out;
  }
  function ruleSections(K) {
    const { num: n, chk, sel, sec } = K;
    return [
      sec("Geld & Einkommen",
        n("Startgeld", "startMoney", 0, 20000, "je Spieler"),
        n("Gehalt je Quartal", "salary", 0, 2000, "beim Überqueren des Quartalsbeginns, schwankt mit der Konjunktur"),
        chk("Genau auf dem Quartalsbeginn: doppeltes Gehalt", "goDouble"),
        n("Umsatz der Firmen", "umsatz", 0, 50, "Prozent der aktuellen Miete je Quartal (passives Einkommen)"),
        chk("Zinsen auf Guthaben", "savings", "halber Leitzins je Quartal")),
      sec("Markt & Börse",
        chk("Konjunktur und Kurse bewegen sich", "market", "aus: alle Kurse bleiben bei 100"),
        n("Kursschwankung", "volatility", 0, 300, "Prozent – 100 ist normal"),
        n("Miete folgt der Marktstimmung", "rentLink", 0, 100, "Prozent – 0: feste Mieten, 100: voll (höchstens ×1,35)"),
        n("Leitzins zu Beginn", "startRate", 0, 10, "Prozent"),
        n("Dividende", "divRate", 0, 20, "Prozent des Aktienwerts je Quartal"),
        n("Börsengebühr", "stockFee", 0, 20, "Prozent je Kauf oder Verkauf")),
      sec("Aktien & Übernahmen",
        n("Startdepot", "seedMoney", 0, 5000, "Euro nur für Aktien, ohne Gebühr – 0 = aus"),
        n("Aktien je Branche", "shareCap", 8, 40, "mehr gibt es nicht"),
        n("Gewinnbeteiligung je Aktie", "profitShare", 0, 5, "Prozent jeder Miete der Branche (alle Aktien zusammen höchstens 60 %)"),
        chk("Feindliche Übernahme", "takeover", "mit genug Aktien eine Firma der Branche übernehmen"),
        n("Nötiger Aktienanteil", "takeoverQuota", 51, 100, "Prozent – 75 = Dreiviertelmehrheit"),
        n("Übernahmepreis", "takeoverPremium", 100, 300, "Prozent des Kaufpreises, geht an den Eigentümer")),
      sec("Bank",
        chk("Kredite", "loans", "Geld leihen, Zinsen zahlt man je Quartal"),
        n("Kreditrahmen", "loanLimit", 0, 100, "Prozent des Reinvermögens"),
        n("Zinsaufschlag", "loanSpread", 0, 20, "Prozentpunkte auf den Leitzins"),
        chk("Bonität und Kreditklemme", "rating", "Zins steigt mit der Verschuldung, in der Krise kürzt die Bank den Rahmen"),
        n("Hypothekenzinsen", "interest", 0, 50, "Prozent beim Ablösen")),
      sec("Energie",
        chk("Energie- und Heizkosten", "energy", "Firmen verbrauchen Strom und Wärme, Kraftwerke erzeugen ihn"),
        n("Energiekosten", "energyCost", 0, 300, "Prozent – 100 ist normal")),
      sec("Steuern",
        n("Gewinnsteuer (Spitzensatz)", "profitTax", 0, 60, "je Quartal: 200 € frei, dann der halbe Satz, ab 800 € mehr der volle Satz"),
        n("Einkommensteuer (Feld)", "incomeTax", 0, 50, "Prozent von Bargeld und Aktien"),
        n("Vermögensteuer (Feld)", "wealthTax", 0, 20, "Prozent vom Vermögen"),
        chk("Steuerberater", "advisor", "zahlt 70 % der Steuer plus 30 € Honorar"),
        chk("Tricksen erlaubt", "evasion", "weniger zahlen – mit Prüfungsrisiko"),
        n("Prüfungsrisiko", "auditBase", 0, 100, "Grundchance in Prozent, steigt mit dem Verdacht"),
        n("Strafe beim Auffliegen", "penalty", 100, 500, "Prozent der hinterzogenen Steuer")),
      sec("Kaufen, Ausbau & Miete",
        chk("Versteigerung", "auction", "wer nicht kauft, löst eine Versteigerung aus"),
        n("Bank versteigert freie Firmen ab Runde", "bankSale", 0, 50, "nach jeder Runde eine – 0 = nie"),
        n("Firmen zu Beginn", "startDeeds", 0, 5, "zufällig, werden bezahlt (Kurzspiel)"),
        chk("Doppelte Miete mit der ganzen Branche", "doubleRent", "solange nicht ausgebaut ist"),
        chk("In U-Haft Miete kassieren", "rentInJail"),
        chk("Gleichmäßig ausbauen", "evenBuild", "erst überall eine Stufe mehr"),
        n("Ausbaustufen bis zur Konzernzentrale", "hotelAfter", 1, 4),
        chk("Ausbau begrenzt", "limitHouses"),
        n("Ausbaustufen in der Bank", "houses", 4, 99),
        n("Konzernzentralen in der Bank", "hotels", 1, 40)),
      sec("U-Haft",
        n("Kaution", "jailFine", 0, 500),
        n("Versuche für einen Pasch", "jailTries", 1, 5),
        chk("Drei Pasche in Folge: U-Haft", "tripleJail")),
      sec("Pleite & Spielende",
        chk("Insolvenzverfahren", "estate", "Gläubiger bekommen Geld (Quote), die Firmen werden versteigert – aus: alles geht an den Gläubiger"),
        sel("Das Spiel endet", "endMode", [["rounds", "nach einer Anzahl Runden"], ["bankrupt", "nach einer Anzahl Pleiten"], ["last", "wenn nur noch einer übrig ist"]]),
        n("Runden bis zum Ende", "endRounds", 4, 200, "dann gewinnt das größte Vermögen"),
        n("Pleiten bis zum Ende", "endBankrupt", 1, 5, "dann gewinnt das größte Vermögen"))
    ];
  }

  // ===================================================================
  // Übersicht
  // ===================================================================
  function lobby() {
    const c = rec.last;
    const el = h("div", { class: "is-lobby" });
    el.appendChild(h("div", { class: "bw-herobox mo-herobox wi-herobox" }, heroBanner(), h("div", { class: "bw-herotitle" }, "Monopoly Wirtschaft")));
    el.appendChild(h("div", { class: "is-hero" },
      h("p", { class: "is-lead" }, "Monopoly mit echter Wirtschaft: Firmen in acht Branchen, deren Aktienkurse die Mieten bestimmen. Konjunktur und Leitzins schwanken, im Winter wird Heizen teuer, Kraftwerke liefern Strom. Kaufe Aktien, nimm Kredite auf, kassiere Dividenden und Umsatz – und entscheide bei der Steuer, ob du ehrlich bleibst."),
      h("div", { class: "is-stat" }, rec.played ? rec.wins + (rec.wins === 1 ? " Sieg" : " Siege") + " aus " + rec.played + (rec.played === 1 ? " Spiel" : " Spielen") : "Noch kein Spiel gespielt")));
    if (rec.saved) {
      const S = rec.saved;
      el.appendChild(h("section", { class: "is-card is-resume" },
        h("div", null, h("b", null, "Gespeichertes Spiel"), h("div", { class: "is-muted" },
          "Runde " + S.round + " · " + S.players.map(p => p.name + (p.bankrupt ? " (pleite)" : " " + fmt(p.money))).join(", "))),
        h("div", { class: "is-row" },
          btn("Verwerfen", () => { if (confirm("Gespeichertes Spiel wirklich verwerfen?")) { rec.saved = null; persist(); show(lobby); } }),
          btn("Weiterspielen", () => { G = E.revive(rec.saved); show(gameScreen); }, "btn"))));
    }
    const seatsEl = h("div", { class: "is-seats" });
    const drawSeats = () => {
      seatsEl.textContent = "";
      c.seats.forEach((s, i) => {
        const usedC = new Set(c.seats.map(x => x.color));
        const sw = h("button", { class: "is-swatch", type: "button", title: "Farbe wechseln (" + E.PLAYER_COLORS[s.color].name + ")", style: { background: E.PLAYER_COLORS[s.color].c }, onclick: () => {
          for (let k = 1; k <= E.PLAYER_COLORS.length; k++) { const n = (s.color + k) % E.PLAYER_COLORS.length; if (!usedC.has(n)) { s.color = n; break; } }
          persist(); drawSeats();
        } });
        const tok = h("button", { class: "mo-tokbtn", type: "button", title: "Spielfigur: " + E.TOKEN_NAME[s.token] + " (wechseln)", onclick: () => {
          const used = new Set(c.seats.map(x => x.token));
          for (let k = 1; k <= E.TOKENS.length; k++) { const t = E.TOKENS[(E.TOKENS.indexOf(s.token) + k) % E.TOKENS.length]; if (!used.has(t)) { s.token = t; break; } }
          persist(); drawSeats();
        } }, tokenCv(E.PLAYER_COLORS[s.color].c, s.token, 26));
        const name = h("input", { class: "is-input", value: s.name, maxlength: "16", "aria-label": "Name", oninput: e => { s.name = e.target.value; persist(); } });
        const type = h("select", { class: "is-input", "aria-label": "Art", onchange: e => { const v = e.target.value; s.type = v === "human" ? "human" : "bot"; s.level = v === "easy" ? "easy" : "normal"; persist(); } },
          h("option", { value: "human", selected: s.type === "human" }, "Mensch"),
          h("option", { value: "normal", selected: s.type === "bot" && s.level !== "easy" }, "Bot"),
          h("option", { value: "easy", selected: s.type === "bot" && s.level === "easy" }, "Bot (leicht)"));
        const rm = h("button", { class: "is-x", type: "button", title: "Entfernen", disabled: c.seats.length <= 2, onclick: () => { c.seats.splice(i, 1); persist(); drawSeats(); } }, "✕");
        const moveSeat = d => { const j = i + d; if (j < 0 || j >= c.seats.length) return; [c.seats[i], c.seats[j]] = [c.seats[j], c.seats[i]]; persist(); drawSeats(); };
        const order = h("div", { class: "is-order" },
          h("button", { class: "is-x sm", type: "button", title: "Nach vorne", disabled: i === 0, onclick: () => moveSeat(-1) }, "▲"),
          h("button", { class: "is-x sm", type: "button", title: "Nach hinten", disabled: i === c.seats.length - 1, onclick: () => moveSeat(1) }, "▼"));
        seatsEl.appendChild(h("div", { class: "is-seat mo-seat" }, h("span", { class: "is-seatno" }, String(i + 1)), sw, tok, name, type, order, rm));
      });
      seatsEl.appendChild(h("label", { class: "is-inline is-startsel" }, "Wer beginnt? ",
        h("select", { class: "is-input", onchange: e => { c.startMode = e.target.value; persist(); } },
          h("option", { value: "random", selected: c.startMode !== "first" }, "Zufall"),
          h("option", { value: "first", selected: c.startMode === "first" }, (c.seats[0].name || "Spieler 1") + " (Platz 1), dann der Reihe nach"))));
      if (c.seats.length < 6) seatsEl.appendChild(btn("＋ Mitspieler", () => {
        const usedC = new Set(c.seats.map(x => x.color)), usedT = new Set(c.seats.map(x => x.token)), names = new Set(c.seats.map(x => x.name));
        c.seats.push({ name: BOT_NAMES.find(n => !names.has(n)) || "Bot", type: "bot", level: "normal", color: E.PLAYER_COLORS.findIndex((_, k) => !usedC.has(k)), token: E.TOKENS.find(t => !usedT.has(t)) });
        persist(); drawSeats();
      }, "btn subtle is-add"));
    };
    drawSeats();
    const rulesInfo = h("div", { class: "is-rules-info" }), howBox = h("div");
    const drawRulesInfo = () => {
      rulesInfo.textContent = "";
      const p = E.RULE_PRESETS.find(x => x.id === c.rulesId);
      if (p) rulesInfo.appendChild(h("div", { class: "is-muted" }, p.desc));
      rulesInfo.appendChild(h("div", { class: "is-tags" }, rulesSummary(currentRules(), currentBot()).map(t => h("span", { class: "is-tag" }, t))));
      howBox.textContent = ""; howBox.appendChild(howTo(currentRules()));
    };
    if (c.rulesId.startsWith("saved:") && !rec.rulesets.some(x => "saved:" + x.id === c.rulesId)) c.rulesId = "standard";
    if (!c.rulesId.startsWith("saved:") && c.rulesId !== "custom" && !E.RULE_PRESETS.some(p => p.id === c.rulesId)) c.rulesId = "standard";
    const rulesSel = h("select", { class: "is-input", onchange: e => { c.rulesId = e.target.value; persist(); drawRulesInfo(); } },
      h("optgroup", { label: "Vorlagen" }, E.RULE_PRESETS.map(p => h("option", { value: p.id, selected: c.rulesId === p.id }, p.name))),
      rec.rulesets.length ? h("optgroup", { label: "Eigene Regelwerke" }, rec.rulesets.map(s => h("option", { value: "saved:" + s.id, selected: c.rulesId === "saved:" + s.id }, s.name))) : null,
      c.rulesId === "custom" ? h("option", { value: "custom", selected: true }, "Angepasst (nicht gespeichert)") : null);
    drawRulesInfo();
    const speedSel = h("select", { class: "is-input", onchange: e => { c.speed = e.target.value; persist(); } },
      Object.entries(SPEED_NAME).map(([k, n]) => h("option", { value: k, selected: c.speed === k }, n)));
    el.appendChild(h("div", { class: "is-cols" },
      card("Mitspieler", seatsEl,
        h("h3", { class: "is-card-h" }, "Regeln"),
        h("div", { class: "is-row" }, rulesSel, btn("Anpassen …", () => show(rulesEditor))),
        rulesInfo,
        h("div", { class: "is-row" }, h("label", { class: "is-inline" }, "Bot-Tempo ", speedSel)),
        btn("Spiel starten", () => startGame(), "btn is-start")),
      card("Das Brett", material())));
    el.appendChild(howBox);
    { const hc = U.historyCard(h, rec.history, e => showStats(e, wrap)); if (hc) el.appendChild(hc); }
    wrap.appendChild(el);
  }
  function heroBanner() {
    const cv = h("canvas", { class: "bw-banner mo-banner wi-banner", "aria-hidden": "true" });
    requestAnimationFrame(() => {
      if (!cv.isConnected) return;
      try {
        const B = E.newGame({ rules: E.presetRules("standard"), players: [0, 1, 2, 3].map(i => ({ bot: true, name: "B" + i, color: E.PLAYER_COLORS[i].c, token: E.TOKENS[i] })), start: 0 });
        let k = 0; while (B.turn < 60 && B.phase !== "over" && k++ < 6000) { const a = E.botAction(B); if (!a || E.act(B, a)) break; }
        const w = cv.clientWidth || 600, hh = cv.clientHeight || 170;
        cv.width = Math.round(w * dpr); cv.height = Math.round(hh * dpr);
        const g = cv.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0);
        const z = w / D.B, cam = { x: D.B / 2, y: Math.min(D.B - hh / 2 / z, 4.42 + hh / 2 / z), z };
        D.drawBoard(g, w, hh, { G: B, cam, t: 0, dpr });
      } catch (e) { console.warn(e); }
    });
    return cv;
  }
  function material() {
    return h("div", { class: "mo-mat" },
      h("div", { class: "mo-groups" }, E.SECTOR_ORDER.map(s => h("div", { class: "mo-grp" },
        h("span", { class: "mo-grpc", style: { background: E.SECTORS[s].color } }),
        h("span", null, E.SECTORS[s].icon + " " + E.SECTORS[s].long + ": " + E.SECTOR_FIELDS[s].map(i => F[i].name).join(", ")),
        h("small", null, E.SECTOR_FIELDS[s].map(i => F[i].price).join(" / ") + " € · Ausbau " + E.SECTORS[s].house + " € · " + (E.SECTORS[s].beta >= 1.2 ? "schwankt stark mit der Konjunktur" : E.SECTORS[s].beta <= 0.4 ? "krisenfest" : "folgt der Konjunktur"))))),
      h("div", { class: "mo-grp" }, h("span", { class: "mo-grpc", style: { background: "#3d4b5c" } }), h("span", null, "🏭 🔥 ☀️ 🌬️ Vier Kraftwerke"), h("small", null, "je 200 € · Miete 25–200 € mal Energiepreis · liefern Strom für deine Firmen")),
      h("div", { class: "mo-grp" }, h("span", { class: "mo-grpc", style: { background: "#8f9aa3" } }), h("span", null, "⚡ Stadtwerke und ♨️ Fernwärme"), h("small", null, "je 150 € · 4× bzw. 10× Würfel · verdienen an den Energiekosten mit")),
      h("div", { class: "mo-grp" }, h("span", { class: "mo-grpc", style: { background: "#5b7fb5" } }), h("span", null, "💼 Aktien als Beteiligung"), h("small", null, "Startdepot für jeden · begrenzte Aktien je Branche · Gewinnbeteiligung an jeder Miete · feindliche Übernahme mit genug Aktien")),
      h("div", { class: "mo-matcards" }, eventCard("n2"), eventCard("c3"), deedCard(34, null, { small: true })));
  }
  function howTo(R) {
    const li = (...t) => h("li", null, ...t);
    const maj = Math.max(Math.floor(R.shareCap / 2) + 1, Math.ceil(R.shareCap * R.takeoverQuota / 100)), cut = Math.min(R.profitShare, 60 / R.shareCap);
    return h("details", { class: "is-card is-howto" },
      h("summary", null, "So wird gespielt (Kurzregeln)"),
      h("ul", null,
        li(h("b", null, "Ziel: "), R.endMode === "last" ? "Als Letzter übrig bleiben – alle anderen sind pleite." : "Am Ende das größte Vermögen haben: Geld, Aktien, Startdepot, Firmen und Ausbau zum Kaufpreis, minus Kredit. " + (R.endMode === "rounds" ? "Das Spiel dauert " + R.endRounds + " Runden." : "")),
        li(h("b", null, "Dein Zug: "), "Würfeln, vorrücken, kaufen – wie bei Monopoly. Bei einem Pasch noch einmal" + (R.tripleJail ? ", beim dritten Pasch in Folge geht es in U-Haft." : ".") + (R.bankSale && R.auction ? " Ab Runde " + R.bankSale + " versteigert die Bank nach jeder Runde eine freie Firma – alle dürfen mitbieten." : "")),
        li(h("b", null, "Branchen, Stimmung, Kurse: "), "Jede Firma gehört zu einer von acht Branchen. Nach jeder Runde bewegt sich die Marktstimmung jeder Branche – je nach Konjunktur, Zufall und Schlagzeilen. Die Miete folgt der Stimmung gedämpft (" + R.rentLink + " %, höchstens ×1,35) und der Konjunktur. Der Aktienkurs ist Stimmung mal Substanz: Jede Ausbaustufe der Branche bringt +4 %, eine Branche in einer Hand +10 %."),
        li(h("b", null, "Konjunktur und Leitzins: "), "Krise, Abschwung, Normal oder Boom verändern Mieten, Gehalt und Dividenden. Die Zentralbank senkt in der Krise den Leitzins und erhöht ihn im Boom."),
        li(h("b", null, "Quartalsabrechnung: "), "Jedes Mal, wenn du über den Quartalsbeginn ziehst: Gehalt (" + fmt(R.salary) + " mal Konjunktur), Dividenden, " + (R.savings ? "Guthabenzinsen, " : "") + (R.umsatz ? "Umsatz deiner Firmen (" + R.umsatz + " % der Miete), " : "") + (R.energy ? "minus Energie- und Heizkosten, CO₂-Abgabe " : "") + (R.loans ? "und Kreditzinsen." : ".")),
        R.profitTax ? li(h("b", null, "Gewinnsteuer: "), "Danach kommt die Steuererklärung für das Quartal. Gewinn = Mieten und Gewinnbeteiligungen seit der letzten Abrechnung plus das Abrechnungsergebnis. 200 € sind frei, die nächsten 800 € kosten " + num(R.profitTax / 2) + " %, alles darüber " + R.profitTax + " %. Wer viel kassiert, zahlt also deutlich mehr.") : null,
        R.energy ? li(h("b", null, "Energie: "), "Jede Firma braucht Strom und Wärme – eine Einheit plus eine je Ausbaustufe. Im Winter wird fast doppelt so viel geheizt. Eigene Kraftwerke liefern Strom: Kohle und Gas immer gleich (mit CO₂-Abgabe), Solar vor allem im Sommer, Wind im Herbst und Winter. Überschuss wird verkauft.") : null,
        li(h("b", null, "Aktien: "), "Je Branche gibt es nur " + R.shareCap + " Aktien. " + (cut ? "Jede bringt dir " + num(cut) + " % jeder Miete, die in der Branche gezahlt wird (Gewinnbeteiligung) – landest du selbst dort, zahlst du deinen Anteil einfach nicht. " : "") + "Dazu Dividende je Quartal, auf dem Börsenparkett eine Sonderdividende. Handeln kostet " + R.stockFee + " % Gebühr."),
        R.seedMoney ? li(h("b", null, "Startdepot: "), "Jeder bekommt " + fmt(R.seedMoney) + " nur für Aktien (ohne Gebühr). Vor dem ersten Wurf wählst du: selbst anlegen, alles in die Branche deiner ersten Firma oder halb und halb auf die ersten zwei Branchen. Kaufst du z. B. zuerst die Bäckerei, wird das Depot zu Handwerk-Aktien.") : null,
        R.takeover ? li(h("b", null, "Feindliche Übernahme: "), "Mit " + maj + " von " + R.shareCap + " Aktien einer Branche kannst du eine Firma dieser Branche übernehmen – einmal pro Zug, für " + R.takeoverPremium + " % ihres Preises, das Geld bekommt der Eigentümer. Geschützt sind ganze Branchen und Firmen mit Hypothek. Schutz: selbst genug Aktien halten (" + (R.shareCap - maj + 1) + " reichen zum Blockieren).") : null,
        R.loans ? li(h("b", null, "Bank: "), "Leihe dir bis zu " + R.loanLimit + " % deines Reinvermögens. Zinsen: Leitzins + " + R.loanSpread + " Punkte je Quartal" + (R.rating ? ", dazu ein Aufschlag nach Bonität (AA +0, A +1, B +3, C +6 – je höher der Kreditanteil, desto teurer). In der Krise leiht die Bank nur 60 %, im Abschwung 80 % – liegt dein Kredit dann über dem Rahmen, kündigt sie bei der Abrechnung die Hälfte der Überziehung." : ".") + " Hypotheken: halber Preis, " + R.interest + " % Zinsen beim Ablösen.") : null,
        li(h("b", null, "Steuerfelder: "), "Einkommensteuer: " + R.incomeTax + " % von Bargeld und Aktien. Vermögensteuer: " + R.wealthTax + " % des Vermögens." + (R.advisor ? " Ein Steuerberater senkt jede Steuer legal auf 70 % (plus 30 € Honorar)." : "") + (R.evasion ? " Wer trickst, zahlt nur 30 % – fliegt es auf, muss das Hinterzogene mit Strafe (×" + num(R.penalty / 100) + ") nachgezahlt werden, ab 300 € geht es in U-Haft. Gefahr droht sofort (" + R.auditBase + " % plus Verdacht), bei Betriebsprüfungen, Razzien und auf dem Feld Steuerfahndung. Nach zwei Quartalen ist es verjährt." : "")),
        li(h("b", null, "Ausbauen: "), "Mit allen Firmen einer Branche (ohne Hypothek) baust du Ausbaustufen" + (R.evenBuild ? " – gleichmäßig" : "") + ", nach " + R.hotelAfter + " Stufen die Konzernzentrale. Ausbau steigert Mieten, Umsatz, den Aktienkurs – und den Energiebedarf."),
        li(h("b", null, "U-Haft: "), "Zahle " + fmt(R.jailFine) + " Kaution, nutze eine Anwalt-Karte oder versuche einen Pasch."),
        li(h("b", null, "Pleite: "), "Reicht das Geld nicht: Aktien verkaufen, Kredit aufnehmen, Ausbau zurückbauen, Hypotheken – oder mit dem Gläubiger über die Schulden verhandeln. " + (R.estate ? "Sonst kommt das Insolvenzverfahren: Aktien, Depot und Ausbau werden verkauft, das Geld geht an die Gläubiger (Quote), die Firmen werden versteigert – auch der Erlös geht an die Gläubiger." : "Sonst bist du pleite und alles geht an den Gläubiger.")),
        li(h("b", null, "Bedienung: "), "Feld antippen = Besitzkarte. Markt in der Mitte antippen = Börse. Leertaste oder R = würfeln, Enter = Zug beenden. Mausrad oder zwei Finger = zoomen.")),
      h("div", { class: "is-muted is-small" }, "Eigene Variante für den privaten Gebrauch, angelehnt an das Brettspiel „Monopoly“ (Hasbro). Brett, Karten und Wirtschaftsregeln sind selbst ausgedacht."));
  }
  function startGame() {
    const c = rec.last;
    if (rec.saved && rec.saved.phase !== "over" && !confirm("Dein gespeichertes Spiel wird dabei ersetzt. Trotzdem ein neues Spiel starten?")) return;
    const players = c.seats.map((s, i) => ({ name: (s.name || "").trim() || (s.type === "bot" ? BOT_NAMES[i] : "Spieler " + (i + 1)), color: E.PLAYER_COLORS[s.color].c, token: s.token, bot: s.type === "bot", level: s.level }));
    G = E.newGame({ rules: currentRules(), bot: currentBot(), players, start: c.startMode === "first" ? 0 : null });
    rec.saved = G; persist();
    show(gameScreen);
  }

  // ===================================================================
  // Regel-Editor
  // ===================================================================
  function rulesEditor() {
    const c = rec.last;
    const draft = clone(currentRules()), bot = currentBot();
    const editing = c.rulesId.startsWith("saved:") ? rec.rulesets.find(x => "saved:" + x.id === c.rulesId) : null;
    let name = editing ? editing.name : "Meine Wirtschaft";
    const K = ruleKit(h, { draft, bot, split: E.SPLIT_RULES });
    const out = () => ({ rules: E.normalizeRules(draft), bot: tidyBot(E.normalizeRules(draft), bot) });
    wrap.appendChild(h("div", { class: "is-redit" },
      h("div", { class: "is-head" }, btn("← Zurück", () => show(lobby)), h("div", { class: "is-title sm" }, "Regeln anpassen")),
      splitNote(h),
      h("div", { class: "is-rgrid" }, ruleSections(K)),
      h("div", { class: "is-card is-rfoot" },
        h("label", { class: "is-inline" }, "Name ", h("input", { class: "is-input", value: name, maxlength: "30", oninput: e => { name = e.target.value; } })),
        h("div", { class: "is-row is-wrap" },
          editing ? btn("Löschen", () => { if (!confirm("Regelwerk „" + editing.name + "“ löschen?")) return; rec.rulesets = rec.rulesets.filter(x => x !== editing); c.rulesId = "standard"; persist(); show(lobby); }) : null,
          btn("Nur für dieses Mal", () => { const o = out(); c.rulesId = "custom"; c.rules = o.rules; c.bot = o.bot; persist(); show(lobby); }),
          editing ? btn("Änderungen speichern", () => { const o = out(); editing.name = name.trim() || editing.name; editing.rules = o.rules; editing.bot = o.bot; editing.t = Date.now(); persist(); show(lobby); }, "btn") : null,
          btn(editing ? "Als neues speichern" : "Speichern", () => {
            const id = uid(), o = out();
            rec.rulesets.push({ id, name: name.trim() || "Meine Wirtschaft", rules: o.rules, bot: o.bot, t: Date.now() });
            c.rulesId = "saved:" + id; persist(); show(lobby);
          }, editing ? "btn ghost" : "btn")))));
  }

  // ===================================================================
  // Spiel
  // ===================================================================
  function gameScreen() {
    const cfg = rec.last;
    let cam = null, fitZ = 0, raf = 0, dirty = true, botTimer = null, toastTimer = null;
    let selField = null, hoverField = null, userModal = null, sheetP = null, modalKey = null, countedOver = G.phase === "over", overAt = 0, overDismissed = false;
    let animUntil = 0, cardTimer = null, lastCycle = G.market.cycle, lastWind = -1;
    const anim = { dice: null, tokens: {}, moves: [], hl: new Map(), flash: {} };
    const animOn = () => cfg.anim !== false;

    const canvas = h("canvas", { class: "bw-canvas" });
    const banner = h("div", { class: "is-banner" });
    const toastEl = h("div", { class: "is-toast", hidden: true });
    const tipEl = h("div", { class: "zg-tip", hidden: true });
    const cardEl = h("div", { class: "mo-cardpop", hidden: true });
    const sheetEl = h("div", { class: "mo-sheet", hidden: true });
    const modalEl = h("div", { class: "is-modal", hidden: true });
    const zoomEl = h("div", { class: "bw-zoom" },
      btn("＋", () => zoomBy(1.3), "bw-zb", { title: "Hineinzoomen" }),
      btn("－", () => zoomBy(1 / 1.3), "bw-zb", { title: "Herauszoomen" }),
      btn("⌖", () => { cam = D.fitCam(bw(), bh()); fitZ = cam.z; dirty = true; }, "bw-zb", { title: "Ganzes Brett" }));
    const boardEl = h("div", { class: "is-board bw-board mo-board wi-board" }, canvas, banner, zoomEl, tipEl, cardEl, sheetEl, toastEl, modalEl);
    const playersEl = h("div", { class: "is-players" });
    const actionsEl = h("div", { class: "is-hand mo-actions" });
    const infoEl = h("div", { class: "is-hand mo-info" });
    const logEl = h("div", { class: "is-log" });
    const side = h("div", { class: "is-side mo-side" }, playersEl, actionsEl, infoEl, h("details", { class: "is-logwrap", open: true }, h("summary", null, "Verlauf"), logEl));
    const soundBtn = btn("", () => { cfg.sound = cfg.sound === false; cfgSound(); syncSoundBtn(); persist(); audio.unlock(); audio.play("click"); }, "btn ghost sm", { title: "Ton an/aus" });
    const syncSoundBtn = () => { soundBtn.textContent = cfg.sound === false ? "🔇" : "🔊"; };
    syncSoundBtn();
    const fullBtn = btn("⛶ Vollbild", () => toggleFull(), "btn ghost sm");
    const top = h("div", { class: "is-gtop" },
      btn("← Übersicht", () => show(lobby), "btn ghost sm"),
      h("div", { class: "is-gname" }, "Monopoly Wirtschaft"),
      h("div", { class: "is-row is-wrap" }, btn("📈 Markt", () => openUser("market"), "btn ghost sm", { title: "Börse, Konjunktur, Energie" }), btn(["📊", h("span", { class: "st-lbl" }, " Statistik")], () => openStats(), "btn ghost sm", { title: "Statistik" }), soundBtn, btn("⚙︎", () => openUser("settings"), "btn ghost sm", { title: "Ton, Animationen, Bot-Tempo" }), fullBtn, btn("Regeln", () => openUser("rules"), "btn ghost sm")));
    const flyEl = h("div", { class: "is-fly" });
    const gameEl = h("div", { class: "is-game" }, top, h("div", { class: "is-gmain" }, boardEl, side), flyEl);
    wrap.appendChild(gameEl);
    let statsOpen = false;
    function openStats() {
      if (statsOpen) return;
      statsOpen = true;
      showStats(statsView(G), gameEl, () => { statsOpen = false; scheduleBots(); });
    }
    gameEl.addEventListener("pointerdown", () => audio.unlock(), { once: true });

    const who = () => (G.who != null ? G.who : G.cur);
    const humanNow = () => G.phase !== "over" && !G.players[who()].bot;
    const busy = () => performance.now() < animUntil;
    const humanReady = () => humanNow() && !busy();
    const mgr = () => { const m = E.managerOf(G); return m != null && !G.players[m].bot ? m : null; };

    // ---------- Vollbild ----------
    const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement;
    const isFull = () => fsEl() === gameEl || gameEl.classList.contains("pseudo-full");
    function syncFull() { fullBtn.textContent = isFull() ? "⤡ Vollbild aus" : "⛶ Vollbild"; dirty = true; }
    function toggleFull() {
      if (fsEl()) { (document.exitFullscreen || document.webkitExitFullscreen).call(document); return; }
      if (gameEl.classList.contains("pseudo-full")) { gameEl.classList.remove("pseudo-full"); syncFull(); return; }
      const req = gameEl.requestFullscreen || gameEl.webkitRequestFullscreen;
      const fallback = () => { gameEl.classList.add("pseudo-full"); syncFull(); };
      if (!req) { fallback(); return; }
      try { const r = req.call(gameEl); if (r && r.catch) r.catch(fallback); } catch (_) { fallback(); }
    }
    document.addEventListener("fullscreenchange", syncFull);
    document.addEventListener("webkitfullscreenchange", syncFull);
    cleanups.push(() => {
      document.removeEventListener("fullscreenchange", syncFull);
      document.removeEventListener("webkitfullscreenchange", syncFull);
      if (fsEl() === gameEl) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    });

    // ---------- Kamera ----------
    const bw = () => boardEl.clientWidth, bh = () => boardEl.clientHeight;
    function zoomBy(f, px, py) {
      const w = bw(), hh = bh();
      if (px == null) { px = w / 2; py = hh / 2; }
      const [wx, wy] = D.toWorld(cam, w, hh, px, py);
      cam.z *= f; D.clampCam(cam, w, hh);
      const [nx, ny] = D.toWorld(cam, w, hh, px, py);
      cam.x += wx - nx; cam.y += wy - ny; D.clampCam(cam, w, hh);
      dirty = true;
    }
    canvas.addEventListener("wheel", e => { e.preventDefault(); const r = canvas.getBoundingClientRect(); zoomBy(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
    const ptrs = new Map();
    let drag = null, pinch = null;
    const pos = e => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    canvas.addEventListener("contextmenu", e => e.preventDefault());
    canvas.addEventListener("pointerdown", e => {
      if (e.button === 2) return;
      try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
      ptrs.set(e.pointerId, pos(e));
      if (ptrs.size === 1) drag = { start: pos(e), last: pos(e), moved: false };
      if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]) }; drag = null; }
    });
    canvas.addEventListener("pointermove", e => {
      const p = pos(e);
      if (ptrs.has(e.pointerId)) ptrs.set(e.pointerId, p);
      if (pinch && ptrs.size === 2) {
        const [a, b] = [...ptrs.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (pinch.d > 0) zoomBy(d / pinch.d, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
        pinch.d = d; return;
      }
      if (drag) {
        if (!drag.moved && Math.hypot(p[0] - drag.start[0], p[1] - drag.start[1]) > 7) drag.moved = true;
        if (drag.moved && cam.z > fitZ * 1.02) { cam.x -= (p[0] - drag.last[0]) / cam.z; cam.y -= (p[1] - drag.last[1]) / cam.z; D.clampCam(cam, bw(), bh()); dirty = true; tipEl.hidden = true; }
        drag.last = p;
        if (drag.moved) return;
      }
      if ((e.pointerType || "mouse") === "mouse") hoverAt(p);
    });
    const end = e => {
      const wasDrag = drag && drag.moved, p = pos(e);
      ptrs.delete(e.pointerId);
      if (ptrs.size < 2) pinch = null;
      if (drag && !wasDrag && ptrs.size === 0) clickAt(p);
      if (ptrs.size === 0) drag = null;
    };
    canvas.addEventListener("pointerup", end);
    canvas.addEventListener("pointercancel", e => { ptrs.delete(e.pointerId); drag = null; pinch = null; });
    canvas.addEventListener("pointerleave", () => { if (!drag) { hoverField = null; tipEl.hidden = true; dirty = true; } });
    const fieldUnder = p => { const [x, y] = D.toWorld(cam, bw(), bh(), p[0], p[1]); return D.fieldAt(x, y); };
    const inMarket = p => { const [x, y] = D.toWorld(cam, bw(), bh(), p[0], p[1]), M = D.MARKET_RECT; return x >= M.x && x <= M.x + M.w && y >= M.y && y <= M.y + M.h; };
    function fieldTip(i) {
      const f = F[i], o = G.owner[i];
      let t = f.name;
      if (f.price) t += " · " + fmt(f.price) + (o != null ? " · " + G.players[o].name + (G.mortgaged[i] ? " (Hypothek)" : " · Miete " + fmt(E.rentOf(G, i, 7)) + (f.t === "util" ? " (bei 7)" : "")) : " · frei");
      const here = G.players.filter(P => !P.bankrupt && P.pos === i).map(P => P.name);
      if (here.length) t += " · " + here.join(", ");
      return t;
    }
    function hoverAt(p) {
      const i = fieldUnder(p);
      if (i !== hoverField) { hoverField = i; dirty = true; }
      if (i == null) { tipEl.hidden = true; canvas.style.cursor = inMarket(p) ? "pointer" : ""; return; }
      tipEl.textContent = fieldTip(i); tipEl.hidden = false;
      tipEl.style.left = Math.min(bw() - tipEl.offsetWidth - 8, p[0] + 14) + "px";
      tipEl.style.top = Math.max(6, p[1] - 34) + "px";
      canvas.style.cursor = F[i].price ? "pointer" : "";
    }
    function clickAt(p) {
      audio.unlock();
      const i = fieldUnder(p);
      if (!cardEl.hidden) { hideCard(); }
      if (i == null) {
        if (inMarket(p)) { audio.play("click"); openUser("market"); return; }
        if (selField != null) { selField = null; renderInfo(); dirty = true; }
        return;
      }
      selField = selField === i ? null : i;
      audio.play("click");
      renderInfo(); dirty = true;
    }

    // ---------- Aktionen ----------
    function humanAct(a) {
      const pre = G.players.map(P => P.pos);
      const err = E.act(G, a);
      if (err) { toast(err); audio.play("error"); return false; }
      after(pre);
      return true;
    }
    function after(pre) {
      if (G.phase === "over" && !countedOver) {
        countedOver = true; rec.played++;
        if (G.winners.some(i => !G.players[i].bot)) rec.wins++;
        rec.saved = null; rec.history = pushHistory(rec.history, statsView(G)); overAt = performance.now() + 2200;
        setTimeout(() => { if (!destroyed) syncModal(); }, 2300);
      } else if (G.phase !== "over") rec.saved = G;
      persist();
      processFx((G.fx || []).slice(), pre);
      render();
      scheduleBots();
    }

    // ---------- Bots ----------
    function scheduleBots() {
      if (botTimer || destroyed || G.phase === "over" || !G.players[who()].bot) return;
      const base = SPEED[cfg.speed] || 850;
      const wait = Math.max(0, animUntil - performance.now());
      const delay = wait + (G.phase === "auction" ? Math.round(base * 0.55) : G.phase === "offer" ? base + 300 : base);
      botTimer = setTimeout(() => {
        botTimer = null;
        if (destroyed || !canvas.isConnected || G.phase === "over" || !G.players[who()].bot) return;
        if (ctx.blocked() || userModal || statsOpen) { botTimer = setTimeout(() => { botTimer = null; scheduleBots(); }, 400); return; }
        if (busy()) { scheduleBots(); return; }
        const a = E.botAction(G), pre = G.players.map(P => P.pos);
        let err = a ? E.act(G, a) : "keine Aktion";
        if (err) {
          console.warn("Bot-Fehler", a, err);
          const fb = { roll: { type: "roll" }, post: { type: "end" }, buy: { type: "decline" }, auction: { type: "pass" }, debt: { type: "bankrupt" }, offer: { type: "respond", accept: false }, tax: { type: "tax", mode: "honest" } }[G.phase];
          err = fb ? E.act(G, fb) : err;
        }
        if (err) { toast("Bot hängt: " + err); return; }
        after(pre);
      }, delay);
    }
    cleanups.push(() => { clearTimeout(botTimer); botTimer = null; clearTimeout(cardTimer); });

    // ---------- Animationen & Töne ----------
    const center = el => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
    function worldClient(x, y) { const r = canvas.getBoundingClientRect(); const [sx, sy] = D.toScreen(cam, bw(), bh(), x, y); return [r.left + sx, r.top + sy]; }
    const plEl = p => playersEl.querySelector('[data-p="' + p + '"]');
    function bump(el) { if (!el) return; el.classList.remove("is-bump"); void el.offsetWidth; el.classList.add("is-bump"); }
    function cellMid(i) { const r = D.cellRect(i); return [r.x + r.w / 2, r.y + r.h / 2]; }
    function flyMoney(from, to, text, color, delay, onEnd) {
      if (!animOn()) { setTimeout(() => onEnd && onEnd(), delay); return; }
      const chipEl = h("div", { class: "is-flychip mo-flym", style: { left: from[0] + "px", top: from[1] + "px", background: color } }, text);
      flyEl.appendChild(chipEl);
      const dx = to[0] - from[0], dy = to[1] - from[1];
      const a = chipEl.animate([
        { transform: "translate(-50%,-50%) scale(.5)", opacity: 0 },
        { transform: "translate(-50%,-50%) scale(1.1)", opacity: 1, offset: 0.2 },
        { transform: "translate(calc(-50% + " + dx + "px), calc(-50% + " + dy + "px)) scale(.85)", opacity: 0.95 }
      ], { duration: 1000, delay, easing: "ease-in-out", fill: "both" });
      a.onfinish = () => { chipEl.remove(); onEnd && onEnd(); };
    }
    const bankPt = () => worldClient(D.B / 2, D.B / 2);
    const plPt = p => { const el = plEl(p); return el ? center(el) : bankPt(); };
    function popCard(el, ms) {
      cardEl.textContent = "";
      cardEl.appendChild(el);
      cardEl.hidden = false;
      cardEl.classList.remove("in"); void cardEl.offsetWidth; cardEl.classList.add("in");
      clearTimeout(cardTimer);
      cardTimer = setTimeout(hideCard, ms || Math.max(3200, (SPEED[cfg.speed] || 850) * 3.5));
    }
    function hideCard() { clearTimeout(cardTimer); cardEl.hidden = true; }
    cardEl.addEventListener("click", hideCard);
    const stepMs = () => cfg.speed === "fast" ? 90 : cfg.speed === "slow" ? 180 : 130;
    function moveAnim(p, from, to, steps, delay, jump) {
      const n = jump ? 1 : Math.abs(steps), per = jump ? 520 : stepMs();
      anim.moves.push({ p, from, to, n, dir: Math.sign(steps) || 1, start: performance.now() + delay, per, jump });
      if (!jump) for (let k = 0; k < n; k++) setTimeout(() => audio.play("hop"), delay + (k + 0.8) * per);
      else setTimeout(() => audio.play("whoosh"), delay);
      return n * per;
    }
    function processFx(list, pre) {
      let d = 0;
      const now = performance.now(), at = (pre || G.players.map(P => P.pos)).slice(), on = animOn();
      for (const e of list) {
        switch (e.k) {
          case "dice":
            if (on) anim.dice = { d: e.d, start: now + d };
            setTimeout(() => audio.play("roll"), d);
            if (on) d += 700;
            break;
          case "move":
            if (on && e.steps) d += moveAnim(e.p, e.from, e.to, e.steps, d, Math.abs(e.steps) > 12) + 100;
            at[e.p] = e.to;
            break;
          case "jail":
            if (on && at[e.p] !== E.JAIL) d += moveAnim(e.p, at[e.p], E.JAIL, 1, d + 150, true) + 150;
            at[e.p] = E.JAIL;
            setTimeout(() => audio.play("jail"), d);
            d += on ? 300 : 0;
            break;
          case "card":
            setTimeout(() => { popCard(eventCard(e.id)); audio.play("draw"); }, d);
            d += on ? 1400 : 0;
            break;
          case "report": {
            const P = G.players[e.p];
            if (!P.bot) { setTimeout(() => { popCard(reportCard(G, e.p), 5200); audio.play("bell"); }, d); d += on ? 1500 : 0; }
            break;
          }
          case "market": {
            const M = G.market;
            for (const s of E.SECTOR_ORDER) { const c = E.change(G, s); if (Math.abs(c) >= 0.5) anim.flash[s] = { until: performance.now() + d + 1600, up: c > 0, from: performance.now() + d }; }
            if (M.cycle !== lastCycle) {
              const C = E.CYCLE[M.cycle], up = M.cycle > lastCycle;
              setTimeout(() => { toast(C.icon + " Konjunktur: " + C.name, true); audio.play(up ? "bell" : "soft"); }, d);
              lastCycle = M.cycle;
            }
            break;
          }
          case "free": setTimeout(() => audio.play("bell"), d); break;
          case "get":
            if (e.quiet) { setTimeout(() => bump(plEl(e.p)), d); break; }
            flyMoney(bankPt(), plPt(e.p), "+" + fmt(e.amount), "#2f8a45", d, () => { bump(plEl(e.p)); audio.play("coins"); });
            if (on) d += 150;
            break;
          case "pay": {
            const to = e.to != null ? plPt(e.to) : bankPt();
            flyMoney(plPt(e.from), to, "−" + fmt(e.amount), e.to != null ? G.players[e.to].color : "#9a3a2a", d, () => { bump(plEl(e.from)); if (e.to != null) bump(plEl(e.to)); audio.play(e.why === "rent" ? "cash" : "coins"); });
            if (on) d += 200;
            break;
          }
          case "buy":
            setTimeout(() => { audio.play(e.auction ? "gavel" : "cash"); anim.hl.set(e.field, performance.now() + 1400); dirty = true; }, d);
            flyMoney(plPt(e.p), worldClient(...cellMid(e.field)), "−" + fmt(e.amount), "#9a3a2a", d, () => bump(plEl(e.p)));
            if (on) d += 250;
            break;
          case "stock":
            if (e.n > 0) flyMoney(plPt(e.p), bankPt(), "−" + fmt(e.total), "#2b4fa8", d, () => { bump(plEl(e.p)); audio.play("coins"); });
            else flyMoney(bankPt(), plPt(e.p), "+" + fmt(e.total), "#2b4fa8", d, () => { bump(plEl(e.p)); audio.play("cash"); });
            break;
          case "loan":
            if (e.amount > 0) flyMoney(bankPt(), plPt(e.p), "+" + fmt(e.amount), "#6a4fa8", d, () => { bump(plEl(e.p)); audio.play("cash"); });
            else flyMoney(plPt(e.p), bankPt(), "−" + fmt(-e.amount), "#6a4fa8", d, () => { bump(plEl(e.p)); audio.play("coins"); });
            break;
          case "shares": setTimeout(() => { audio.play("coins"); bump(plEl(e.p)); }, d); break;
          case "seed": setTimeout(() => { audio.play("coins"); bump(plEl(e.p)); toast("💼 " + G.players[e.p].name + ": Startdepot → " + e.n + " " + E.SECTORS[e.sector].name + "-Aktie" + (e.n === 1 ? "" : "n")); }, d); if (on) d += 300; break;
          case "takeover": setTimeout(() => { audio.play("gavel"); anim.hl.set(e.field, performance.now() + 1800); dirty = true; bump(plEl(e.p)); bump(plEl(e.from)); toast("🦈 " + G.players[e.p].name + " übernimmt " + F[e.field].name + " von " + G.players[e.from].name + "!", true); }, d); d += on ? 700 : 0; break;
          case "loancall": setTimeout(() => { toast("🏦 Kreditkündigung: " + G.players[e.p].name + " muss " + fmt(e.amount) + " zurückzahlen.", true); audio.play("error"); }, d); break;
          case "bankSale": setTimeout(() => { audio.play("horn"); anim.hl.set(e.field, performance.now() + 1600); dirty = true; toast("🔨 Die Bank versteigert " + F[e.field].name + "."); }, d); d += on ? 400 : 0; break;
          case "taxAuto": if (!G.players[e.p].bot) toast(e.mode ? "Steuerstrategie gespeichert: " + { honest: "immer ehrlich", advisor: "immer mit Steuerberater", evade: "immer tricksen" }[e.mode] + "." : "Steuerstrategie: Es wird wieder jedes Mal gefragt."); break;
          case "evade": setTimeout(() => audio.play("soft"), d); d += on ? 500 : 0; break;
          case "escaped": setTimeout(() => toast("😅 " + G.players[e.p].name + ": Nicht aufgeflogen – vorerst."), d); break;
          case "caught": setTimeout(() => { toast("🚨 " + G.players[e.p].name + " fliegt auf! Nachzahlung " + fmt(e.amount), true); audio.play("error"); bump(plEl(e.p)); }, d); d += on ? 900 : 0; break;
          case "expired": setTimeout(() => toast("🗓️ " + G.players[e.p].name + ": Steuertricks verjährt (" + fmt(e.amount) + ")."), d); break;
          case "build": setTimeout(() => { audio.play(e.hotel ? "hotel" : "build"); anim.hl.set(e.field, performance.now() + 900); dirty = true; }, d); break;
          case "sell": case "mortgage": setTimeout(() => audio.play("discard"), d); break;
          case "unmortgage": setTimeout(() => audio.play("coins"), d); break;
          case "auction": setTimeout(() => audio.play("horn"), d); break;
          case "bid": audio.play("offer"); break;
          case "passbid": audio.play("soft"); break;
          case "offer": audio.play("offer"); break;
          case "trade": setTimeout(() => { audio.play("island"); bump(plEl(e.from)); bump(plEl(e.to)); }, d); toast(G.players[e.from].name + " und " + G.players[e.to].name + " handeln."); break;
          case "decline": toast(G.players[e.to].name + " lehnt das Angebot ab."); audio.play("error"); break;
          case "forgive": setTimeout(() => { toast(G.players[e.from].name + " erlässt " + G.players[e.to].name + " " + fmt(e.amount) + " Schulden."); audio.play("cash"); bump(plEl(e.to)); }, d); break;
          case "tradeFail": toast("Der Handel klappt nicht mehr: " + e.err); break;
          case "bankrupt": setTimeout(() => { audio.play("broke"); bump(plEl(e.p)); toast(G.players[e.p].name + " ist pleite!", true); }, d); d += on ? 500 : 0; break;
          case "turn": setTimeout(() => { if (!G.players[e.p].bot) audio.play("turn"); }, d); break;
          case "over": setTimeout(() => audio.play("win"), d + 600); break;
        }
      }
      if (d) { animUntil = Math.max(animUntil, now + d); setTimeout(() => { if (!destroyed) render(); }, d + 40); }
      dirty = true;
    }
    function tokenOverrides(t) {
      const out = {};
      anim.moves = anim.moves.filter(m => t < m.start + m.n * m.per + 80);
      for (const m of anim.moves) {
        if (out[m.p]) continue;
        if (t < m.start) { const [x, y] = D.tokenSpot(m.from, 0, 1); out[m.p] = { x, y, lift: 0 }; continue; }
        const k = (t - m.start) / m.per;
        if (k >= m.n) continue;
        if (m.jump) {
          const a = D.tokenSpot(m.from, 0, 1), b = D.tokenSpot(m.to, 0, 1, m.to === E.JAIL && G.players[m.p].jail), e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
          out[m.p] = { x: a[0] + (b[0] - a[0]) * e, y: a[1] + (b[1] - a[1]) * e, lift: Math.sin(k * Math.PI) * 1.6 };
          continue;
        }
        const step = Math.floor(k), f = k - step;
        const c0 = ((m.from + step * m.dir) % 40 + 40) % 40, c1 = ((c0 + m.dir) % 40 + 40) % 40;
        const a = D.tokenSpot(c0, 0, 1), b = D.tokenSpot(c1, 0, 1);
        out[m.p] = { x: a[0] + (b[0] - a[0]) * f, y: a[1] + (b[1] - a[1]) * f, lift: Math.sin(f * Math.PI) * 0.6 };
      }
      return out;
    }

    // ---------- Zeichnen ----------
    let lastPlace = "";
    function placeOverlays(w, hh) {
      const zoomed = cam.z > fitZ * 1.02;
      const [x0, y0] = D.toScreen(cam, w, hh, 0, 0), s = D.B * cam.z;
      const key = zoomed ? "z" : Math.round(x0) + "," + Math.round(y0) + "," + Math.round(s);
      if (key === lastPlace) return;
      lastPlace = key;
      boardEl.classList.toggle("mo-zoomed", zoomed);
      if (!zoomed) {
        const st = boardEl.style;
        st.setProperty("--bx", x0 + "px"); st.setProperty("--by", y0 + "px"); st.setProperty("--bs", s + "px");
        st.setProperty("--bi", (s * D.C / D.B) + "px");
      }
    }
    function frame() {
      raf = requestAnimationFrame(frame);
      const w = bw(), hh = bh();
      if (!w || !hh) return;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(hh * dpr)) {
        canvas.width = Math.round(w * dpr); canvas.height = Math.round(hh * dpr);
        const wasFit = !cam || Math.abs(cam.z - fitZ) < 0.01;
        fitZ = D.fitCam(w, hh).z;
        if (wasFit) cam = D.fitCam(w, hh); else D.clampCam(cam, w, hh);
        dirty = true;
      }
      const t = performance.now();
      const flashing = Object.values(anim.flash).some(f => t < f.until);
      const wind = animOn() ? Math.floor(t / 90) : 0;
      const moving = anim.moves.length > 0, rolling = anim.dice && t - anim.dice.start < 700, pulse = selField != null || anim.hl.size;
      if (!dirty && !moving && !rolling && !pulse && !flashing && wind === lastWind) return;
      dirty = false; lastWind = wind;
      for (const [i, until] of anim.hl) if (t > until) anim.hl.delete(i);
      placeOverlays(w, hh);
      const g = canvas.getContext("2d");
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const diceShow = anim.dice ? { d: anim.dice.d, roll: t < anim.dice.start ? 0.01 : Math.min(1, (t - anim.dice.start) / 650) } : G.dice ? { d: G.dice } : null;
      if (diceShow && diceShow.roll >= 1) diceShow.roll = 0;
      const hl = [...anim.hl.keys()];
      if (G.phase === "buy" && G.buy != null) hl.push(G.buy);
      if (G.phase === "auction" && G.auction) hl.push(G.auction.field);
      const flash = {};
      for (const [s, f] of Object.entries(anim.flash)) {
        if (t >= f.until) { delete anim.flash[s]; continue; }
        if (t < f.from) continue;
        flash[s] = Math.min(1, (f.until - t) / 900); flash[s + ":up"] = f.up;
      }
      D.drawBoard(g, w, hh, { G, cam, t: animOn() ? t : 0, hover: hoverField, sel: selField, tokens: tokenOverrides(t), dice: diceShow, active: G.phase !== "over" ? G.cur : null, hl, flash, dpr });
    }
    raf = requestAnimationFrame(frame);
    cleanups.push(() => cancelAnimationFrame(raf));

    // ---------- Anzeigen ----------
    function toast(text, strong = false) {
      if (!text) return;
      text = E.duText(text);   // wer „Du“ heißt, wird auch so angesprochen
      toastEl.textContent = text; toastEl.hidden = false; toastEl.classList.toggle("strong", strong);
      clearTimeout(toastTimer); toastTimer = setTimeout(() => { toastEl.hidden = true; }, 2600);
    }
    function render() {
      if (destroyed) return;
      renderBanner(); if (!busy() || !playersEl.firstChild) renderPlayers(); renderActions(); renderSheet(); renderInfo(); renderLog(); syncModal();
      dirty = true;
    }
    function phaseText() {
      const p = who(), P = G.players[p];
      if (G.phase === "over") return "Spielende";
      if (busy() && !P.bot) return "…";
      const bot = P.bot;
      switch (G.phase) {
        case "roll": return P.jail ? (bot ? "sitzt in U-Haft …" : "in U-Haft – Kaution, Anwalt oder Pasch") : bot ? "würfelt …" : (G.rolled ? "Pasch! Noch einmal würfeln" : "würfeln");
        case "buy": return bot ? "überlegt, ob gekauft wird …" : F[G.buy].name + " kaufen?";
        case "auction": return bot ? "bietet …" : "Versteigerung – bieten oder aussteigen";
        case "tax": return bot ? "macht die Steuer …" : "Steuererklärung";
        case "debt": return bot ? "beschafft Geld …" : "Geld beschaffen: " + fmt(G.debts[0].amount) + " fällig";
        case "post": return bot ? "ist am Zug …" : "verwalten, handeln oder Zug beenden";
        case "offer": return bot ? "prüft ein Angebot …" : "Angebot von " + G.players[G.offer.from].name;
      }
      return "";
    }
    function renderBanner() {
      banner.textContent = "";
      if (G.phase === "over") { put(banner, h("b", null, "🏆 " + G.winners.map(i => G.players[i].name).join(" & ") + (G.winners.length > 1 ? " gewinnen" : " gewinnt"))); return; }
      const P = G.players[who()];
      put(banner, h("span", { class: "is-dot", style: { background: P.color } }), h("b", null, P.name), h("span", null, " · " + phaseText()));
    }
    function renderPlayers() {
      playersEl.textContent = "";
      G.players.forEach((P, p) => {
        const props = E.owns(G, p);
        const groups = [...E.SECTOR_ORDER.map(g => E.SECTOR_FIELDS[g]), E.PLANT_FIELDS, E.UTILS].map(list => list.filter(i => props.includes(i))).filter(l => l.length);
        const b = E.buildings(G, p), sv = E.shareValue(G, p);
        const el = h("div", { class: "is-pl mo-pl wi-pl" + (p === G.cur && G.phase !== "over" ? " cur" : "") + (p === who() && p !== G.cur ? " act" : "") + (P.bankrupt ? " out" : ""), "data-p": String(p), title: "Bilanz anzeigen" },
          tokenCv(P.color, P.token, 30),
          h("div", { class: "is-pl-main" },
            h("div", { class: "is-pl-name" }, P.name, P.bot ? h("small", null, P.level === "easy" ? "Bot (leicht)" : "Bot") : null,
              P.jail ? h("span", { class: "mo-badge", title: "in U-Haft" }, "🔒") : null, P.cards.length ? h("span", { class: "mo-badge", title: "Anwalt-Karte" }, "⚖️" + (P.cards.length > 1 ? "×" + P.cards.length : "")) : null,
              P.evaded > 0 ? h("span", { class: "mo-badge", title: "hat Steuern hinterzogen: " + fmt(P.evaded) }, "🕵️") : null,
              P.insulated ? h("span", { class: "mo-badge", title: "Wärmedämmung: −25 % Energie" }, "🧱") : null,
              P.bankrupt ? h("span", { class: "mo-badge out" }, "pleite") : null),
            P.bankrupt ? null : h("div", { class: "mo-props" }, groups.map(l => h("span", { class: "mo-pgrp" }, l.map(i => chip(i, G))))),
            P.bankrupt ? null : h("div", { class: "is-pl-stats wi-stats" },
              sv ? h("span", { title: "Aktien" }, "📈 " + fmt(sv)) : null,
              P.seed ? h("span", { title: "Startdepot – nur für Aktien" + (P.seedMode === "split" ? " (halb und halb auf die ersten zwei Branchen)" : P.seedMode === "manual" ? " (selbst anlegen)" : " (geht in die Branche der ersten Firma)") }, "💼 " + fmt(P.seed)) : null,
              P.loan ? h("span", { title: "Kredit" }, "🏦 −" + fmt(P.loan)) : null,
              b.houses ? h("span", { title: "Ausbaustufen" }, "🏢 " + b.houses) : null,
              b.hotels ? h("span", { title: "Konzernzentralen" }, "🏙️ " + b.hotels) : null,
              h("span", { class: "wi-wealth", title: "Vermögen" }, "Σ " + fmt(E.wealth(G, p))))),
          h("div", { class: "is-vp mo-money" + (P.money < 100 && !P.bankrupt ? " low" : "") }, P.bankrupt ? "—" : fmt(P.money)));
        el.addEventListener("click", () => { if (P.bankrupt) return; sheetP = p; openUser("bank"); });
        playersEl.appendChild(el);
      });
    }
    const manageBtns = (p, phase) => h("div", { class: "is-row is-wrap wi-mbtns" },
      btn("🏢 Verwalten", () => openUser("manage"), "btn ghost sm", { disabled: !E.owns(G, p).length }),
      btn("📈 Börse", () => openUser("market"), "btn ghost sm"),
      btn("🏦 Bank", () => { sheetP = null; openUser("bank"); }, "btn ghost sm"),
      btn("🤝 Handeln", () => openUser("trade"), "btn ghost sm", { disabled: !["roll", "post", "buy", "debt"].includes(phase) }));
    function renderActions() {
      const box = actionsEl; box.textContent = "";
      if (G.phase === "over") {
        put(box, h("div", { class: "is-hand-h" }, "Spielende"), btn("Ergebnis zeigen", () => { modalKey = null; syncModal(true); }, "btn"));
        return;
      }
      const p = who(), P = G.players[p];
      if (P.bot) { put(box, h("div", { class: "is-wait" }, h("span", { class: "is-dot", style: { background: P.color } }), P.name + " " + phaseText())); return; }
      if (busy()) { put(box, h("div", { class: "is-wait" }, "…")); return; }
      const R = E.rulesOf(G, p);
      switch (G.phase) {
        case "roll":
          put(box, h("div", { class: "is-hand-h" }, P.name + (P.jail ? " – in U-Haft" : G.rolled ? " – Pasch!" : " ist am Zug")));
          if (P.jail) put(box, h("div", { class: "is-muted is-small" }, "Versuch " + (P.jailTries + 1) + " von " + R.jailTries + ". Würfelst du einen Pasch, kommst du frei."),
            h("div", { class: "is-row is-wrap" },
              btn("Kaution (" + fmt(R.jailFine) + ")", () => humanAct({ type: "jailPay" }), "btn ghost", { disabled: P.money < R.jailFine }),
              P.cards.length ? btn("⚖️ Anwalt einschalten", () => humanAct({ type: "jailCard" }), "btn ghost") : null));
          if (P.seed && !P.seedMode) put(box, seedBox(p));
          put(box, btn(P.jail ? "🎲 Pasch versuchen" : "🎲 Würfeln", () => humanAct({ type: "roll" }), "btn is-big"), manageBtns(p, G.phase));
          break;
        case "buy": {
          const i = G.buy, f = F[i], can = P.money >= f.price;
          // Knöpfe zuerst – am Handy ohne Scrollen erreichbar, die Karte darunter
          put(box, h("div", { class: "is-hand-h" }, f.name + " ist frei"),
            h("div", { class: "is-row is-wrap" },
              btn("Kaufen für " + fmt(f.price), () => humanAct({ type: "buy" }), "btn", { disabled: !can }),
              btn(R.auction ? "Versteigern" : "Nicht kaufen", () => humanAct({ type: "decline" }), "btn ghost")),
            !can ? h("div", { class: "is-warn" }, "Dir fehlen " + fmt(f.price - P.money) + ". Verkaufe Aktien, nimm einen Kredit oder eine Hypothek auf oder handle mit anderen – danach kannst du kaufen.") : null,
            buyHint(i, p),
            deedCard(i, G, { small: true }),
            manageBtns(p, G.phase));
          break;
        }
        case "auction":
          put(box, h("div", { class: "is-hand-h" }, "Versteigerung"), h("div", { class: "is-muted is-small" }, "Bieten und Aussteigen geht unten auf dem Brett."));
          break;
        case "tax": put(box, taxBox(p)); break;
        case "debt": {
          const d = G.debts[0], liq = E.liquidity(G, p);
          put(box, h("div", { class: "is-hand-h" }, "💸 Du schuldest " + fmt(d.amount) + (d.to != null ? " an " + G.players[d.to].name : " der Bank")),
            h("div", { class: "is-muted is-small" }, "Bargeld " + fmt(P.money) + ". Verkaufe Aktien, nimm einen Kredit auf, baue zurück oder belaste Firmen mit Hypotheken – sobald genug da ist, wird automatisch bezahlt. Höchstens beschaffbar: etwa " + fmt(liq) + "."),
            liq < d.amount ? h("div", { class: "is-warn" }, "Selbst mit allem reicht es nicht. Vielleicht hilft noch ein Handel – sonst bleibt nur der Bankrott.") : null,
            d.to != null ? btn("🤝 Mit " + G.players[d.to].name + " über die Schulden verhandeln", () => openUser("trade"), "btn") : null,
            manageBtns(p, G.phase),
            btn("Bankrott erklären", () => { if (confirm(G.rules.estate ? "Wirklich Insolvenz anmelden? Aktien und Ausbau werden verkauft, das Geld bekommen die Gläubiger, deine Firmen werden versteigert." : "Wirklich aufgeben? Dein Besitz geht an " + (d.to != null ? G.players[d.to].name : "die Bank") + ".")) humanAct({ type: "bankrupt" }); }, "btn ghost mo-danger"));
          break;
        }
        case "post":
          put(box, h("div", { class: "is-hand-h" }, P.name + " – Zug fertig?"), btn("Zug beenden ⏎", () => humanAct({ type: "end" }), "btn is-big"), manageBtns(p, G.phase));
          break;
        case "offer": put(box, h("div", { class: "is-hand-h" }, "Handelsangebot"), h("div", { class: "is-muted is-small" }, "Siehe Fenster.")); break;
      }
    }
    /** Startdepot: Wohin sollen die Aktien gehen? */
    function seedBox(p) {
      const P = G.players[p];
      const opt = (icon, label, sub, mode, then) => h("button", { class: "wi-taxbtn seed", type: "button", onclick: () => { if (humanAct({ type: "seedMode", mode }) && then) then(); } },
        h("span", { class: "wi-taxl" }, icon + " " + label), h("small", null, sub));
      return h("div", { class: "wi-tax wi-seed" },
        h("div", { class: "is-hand-h" }, "💼 Dein Startdepot: " + fmt(P.seed)),
        h("div", { class: "is-muted is-small" }, "Geld nur für Aktien, ohne Gebühr. Wie willst du es anlegen? Wählst du nichts, geht es in die Branche deiner ersten Firma."),
        opt("🏭", "In meine erste Firma", "Kaufst du z. B. zuerst die Bäckerei, wird alles zu Handwerk-Aktien.", "first"),
        opt("✂️", "Halb und halb", "Je die Hälfte in die Branchen deiner ersten zwei Firmen.", "split"),
        opt("📈", "Selbst anlegen", "Öffnet die Börse – verteile das Depot, wie du willst.", "manual", () => openUser("market")));
    }
    /** Steuer-Entscheidung */
    function taxBox(p) {
      const T = G.tax, P = G.players[p], R = E.rulesOf(G, p), opts = E.taxOptions(G, p, T.due), profit = T.kind === "profit";
      const box = h("div", { class: "wi-tax" });
      const autoChk = h("input", { type: "checkbox" });
      put(box, h("div", { class: "is-hand-h" }, "🧾 " + (profit ? "Gewinnsteuer" : F[T.field].name) + ": " + fmt(T.due)),
        h("div", { class: "is-muted is-small" }, profit ? "Gewinn im letzten Quartal: " + fmt(T.profit) + ". 200 € sind frei, die nächsten 800 € kosten " + num(R.profitTax / 2) + " %, alles darüber " + R.profitTax + " %."
          : F[T.field].key === "income" ? R.incomeTax + " % von Bargeld und Aktien (mindestens 50 €)." : R.wealthTax + " % deines Vermögens (mindestens 75 €)."));
      for (const o of opts) {
        const desc = o.mode === "honest" ? "Kein Risiko." : o.mode === "advisor" ? "Legal gespart: " + fmt(T.due - o.pay) + "." :
          "Spart " + fmt(T.due - o.pay) + ". Risiko, sofort erwischt zu werden: " + o.risk + " %. Fliegt es auf, zahlst du das Hinterzogene ×" + num(R.penalty / 100) + " nach" + (P.evaded + T.due - o.pay >= 300 ? " und musst in U-Haft" : "") + ".";
        box.appendChild(h("button", { class: "wi-taxbtn " + o.mode, type: "button", onclick: () => humanAct({ type: "tax", mode: o.mode, auto: autoChk.checked }) },
          h("span", { class: "wi-taxl" }, { honest: "😇 ", advisor: "🧮 ", evade: "🕵️ " }[o.mode] + o.label),
          h("b", null, fmt(o.pay)),
          h("small", null, desc)));
      }
      if (P.evaded > 0 || P.suspicion > 0) box.appendChild(h("div", { class: "is-muted is-small" }, (P.evaded > 0 ? "Bisher hinterzogen: " + fmt(P.evaded) + ". " : "") + "Verdacht beim Finanzamt: " + Math.round(P.suspicion) + "."));
      if (P.money < T.due) box.appendChild(h("div", { class: "is-warn" }, "Du hast nur " + fmt(P.money) + " – den Rest musst du danach beschaffen."));
      box.appendChild(h("label", { class: "is-check wi-auto" }, autoChk, h("span", null, "Künftig immer so entscheiden", h("small", null, " (ändern unter 🏦 Bank)"))));
      return box;
    }
    function renderSheet() {
      sheetEl.textContent = "";
      if (G.phase !== "auction" || !G.auction) { sheetEl.hidden = true; return; }
      const A = G.auction, f = F[A.field], p = who(), P = G.players[p];
      const lead = A.bidder != null ? G.players[A.bidder] : null;
      put(sheetEl,
        h("div", { class: "mo-auc-h" }, h("span", { class: "mo-chip big", style: { background: fieldColor(A.field) } }), h("b", null, "Versteigerung: " + f.name), h("span", { class: "is-muted" }, " (Preis " + fmt(f.price) + ")")),
        h("div", { class: "mo-auc-st" }, lead ? ["Höchstgebot ", h("b", null, fmt(A.high)), " von ", h("span", { class: "is-dot", style: { background: lead.color } }), " " + lead.name] : "Noch kein Gebot",
          h("span", { class: "mo-auc-who" }, " · dabei: " + A.active.map(q => G.players[q].name).join(", "))));
      if (!P.bot && !busy()) {
        const amount = A.high + (A.high < 100 ? 10 : 20);
        const inp = h("input", { class: "is-input is-num mo-bidin", type: "number", min: String(A.high + 1), max: String(P.money), value: String(Math.min(P.money, amount)) });
        const bid = v => humanAct({ type: "bid", amount: v });
        put(sheetEl, h("div", { class: "mo-auc-row" },
          h("span", null, h("span", { class: "is-dot", style: { background: P.color } }), " " + P.name + " (" + fmt(P.money) + "):"),
          [1, 10, 50, 100].map(k => btn("+" + k, () => bid(A.high + k), "btn ghost sm", { disabled: A.high + k > P.money })),
          inp, btn("Bieten", () => bid(+inp.value), "btn sm"),
          btn("Aussteigen", () => humanAct({ type: "pass" }), "btn ghost sm")));
      } else put(sheetEl, h("div", { class: "is-wait" }, P.name + " überlegt …"));
      sheetEl.hidden = false;
    }
    function renderInfo() {
      infoEl.textContent = "";
      if (selField == null) { infoEl.hidden = true; return; }
      infoEl.hidden = false;
      const i = selField, f = F[i], R = G.rules, M = G.market;
      put(infoEl, h("div", { class: "mo-info-h" }, h("b", null, f.name), btn("✕", () => { selField = null; renderInfo(); dirty = true; }, "is-x sm")));
      if (f.price) {
        put(infoEl, deedCard(i, G));
        const m = mgr();
        if (m != null && G.owner[i] === m) put(infoEl, manageRow(i, m));
        else if (m != null && f.t === "company" && G.owner[i] != null && G.rules.takeover && !G.players[m].bot && (G.players[m].shares[f.group] || 0) > 0) {
          const err = E.takeoverError(G, m, i);
          put(infoEl, h("div", { class: "mo-mrow" }, btn("🦈 Übernehmen (" + fmt(E.takeoverPrice(G, i)) + ")", () => { if (humanAct({ type: "takeover", field: i })) renderInfo(); }, "btn sm", { disabled: !!err, title: err || "" }),
            err ? h("small", { class: "is-muted" }, err) : null));
        }
      } else {
        const C = E.CYCLE[M.cycle];
        const txt = {
          go: "Quartalsbeginn: Wer hier vorbeizieht, bekommt die Quartalsabrechnung – Gehalt (" + fmt(R.salary) + " × " + num(C.salary) + " im " + C.name + "), Dividenden, Zinsen, Umsatz, minus Energie, CO₂ und Kreditzinsen." + (R.profitTax ? " Danach kommt die Steuererklärung (Gewinnsteuer bis " + R.profitTax + " %)." : ""),
          jail: "U-Haft: Hier sitzt, wer erwischt wurde. Alle anderen sind nur zu Besuch.",
          park: "Börsenparkett: Wer hier landet, bekommt eine Sonderdividende auf seine Aktien (" + R.divRate + " % × " + num(C.div) + ").",
          gotojail: "Steuerfahndung: Direkt in U-Haft. Wer Steuern hinterzogen hat, fliegt hier sicher auf.",
          news: "Schlagzeile: Bewegt den Markt – Kurse, Energiepreis, Leitzins oder Konjunktur (" + G.decks.news.length + " im Stapel).",
          chance: "Zufall: Ziehe eine Karte (" + G.decks.chance.length + " im Stapel).",
          tax: f.key === "income" ? "Einkommensteuer: " + R.incomeTax + " % von Bargeld und Aktien. Du kannst ehrlich zahlen, einen Steuerberater nehmen oder tricksen." : "Vermögensteuer: " + R.wealthTax + " % des Vermögens. Du kannst ehrlich zahlen, einen Steuerberater nehmen oder tricksen."
        }[f.t];
        put(infoEl, h("p", { class: "is-muted" }, txt));
        if (f.t === "news" && M.news.length) put(infoEl, h("div", { class: "is-sub" }, "Letzte Schlagzeilen"), h("ul", { class: "wi-news" }, M.news.slice(0, 4).map(id => h("li", null, E.CARD_BY_ID[id].text))));
      }
    }
    function manageRow(i, p) {
      const f = F[i], row = h("div", { class: "mo-mrow" });
      let why = null;   // Grund für den ersten gesperrten Knopf – am Handy gibt es keinen Tooltip
      const b = (label, a, err, cls = "btn ghost sm") => { if (err && !why) why = err; return btn(label, () => { if (humanAct({ type: a, field: i })) renderInfo(); }, cls, { disabled: !!err, title: err || "" }); };
      if (f.t === "company") {
        const n = G.houses[i] || 0, half = fmt(Math.floor(E.housePrice(i) / 2));
        if (E.hasMonopoly(G, p, f.group) && n <= G.rules.hotelAfter) put(row, b(n === G.rules.hotelAfter ? "🏙️ Konzernzentrale (" + fmt(E.housePrice(i)) + ")" : "🏢 Ausbauen (" + fmt(E.housePrice(i)) + ")", "build", E.canBuild(G, p, i)));
        if (n) put(row, b(n > G.rules.hotelAfter ? "Zentrale zurückbauen (+" + half + ")" : "Stufe zurückbauen (+" + half + ")", "sell", E.canSell(G, p, i)));
      }
      if (G.mortgaged[i]) put(row, b("Hypothek ablösen (" + fmt(E.unmortgageCost(G, i)) + ")", "unmortgage", G.phase === "debt" ? "Erst die Schulden bezahlen." : E.canUnmortgage(G, p, i)));
      else put(row, b("Hypothek aufnehmen (+" + fmt(E.mortgageValue(i)) + ")", "mortgage", E.canMortgage(G, p, i)));
      if (why) put(row, h("div", { class: "mo-why" }, "ⓘ " + why));
      return row;
    }
    function renderLog() {
      logEl.textContent = "";
      for (const L of G.log.slice(-60).reverse()) {
        const P = L.p != null ? G.players[L.p] : null;
        logEl.appendChild(h("div", { class: "is-li" }, h("span", { class: "is-dot", style: { background: P ? P.color : "#999" } }), h("span", null, L.text)));
      }
    }

    // ---------- Fenster ----------
    function openUser(k) { userModal = k; modalKey = null; syncModal(); }
    function closeUser() { userModal = null; sheetP = null; modalKey = null; modalEl.hidden = true; modalEl.textContent = ""; render(); scheduleBots(); }
    const LIVE = /^(manage|market|bank)/;
    function syncModal(forceOver) {
      let key = null, build = null;
      const overReady = G.phase === "over" && performance.now() >= overAt;
      if (forceOver) overDismissed = false;
      if (overReady && !overDismissed && !userModal) { key = "over"; build = overModal; }
      else if (userModal === "settings") { key = "settings"; build = settingsModal; }
      else if (userModal === "rules") { key = "rules"; build = rulesModal; }
      else if (userModal === "market") { key = "market"; build = marketModal; }
      else if (userModal === "bank" && (sheetP != null || mgr() != null)) { key = "bank:" + (sheetP != null ? sheetP : "m"); build = bankModal; }
      else if (userModal === "manage" && mgr() != null) { key = "manage"; build = manageModal; }
      else if (userModal === "trade" && mgr() != null && ["roll", "post", "buy", "debt"].includes(G.phase)) { key = "trade"; build = tradeModal; }
      else if (userModal === "counter" && G.phase === "offer" && G.offer && !G.offer.counter && !G.players[G.who].bot) { key = "counter"; build = b => tradeModal(b, true); }
      else if (G.phase === "offer" && !G.players[G.who].bot && !busy()) { key = "offer"; build = offerModal; }
      else if (userModal) { userModal = null; sheetP = null; }
      if (key && key === modalKey && LIVE.test(key)) {
        const box = modalEl.querySelector(".is-mbox");
        if (box) { const sc = [...box.querySelectorAll(".wi-scroll, .mo-mlist")].map(x => x.scrollTop); box.textContent = ""; build(box); [...box.querySelectorAll(".wi-scroll, .mo-mlist")].forEach((x, k) => { x.scrollTop = sc[k] || 0; }); return; }
      }
      if (key === modalKey) { if (!key && !modalEl.hidden) { modalEl.hidden = true; modalEl.textContent = ""; } return; }
      modalKey = key;
      modalEl.textContent = ""; modalEl.hidden = !key;
      if (key) { const box = h("div", { class: "is-mbox" + (key === "trade" || key === "counter" || key === "market" ? " mo-wide" : key === "rules" ? " rk-wide" : "") }); modalEl.appendChild(box); build(box); }
    }
    const mHead = (box, title, sub) => put(box, h("h3", { class: "is-mh" }, title), sub ? h("div", { class: "is-muted" }, sub) : null);
    const closeBtn = () => btn("Schließen", closeUser);
    /** Börse und Wirtschaftslage */
    function marketModal(box) {
      const p = mgr(), M = G.market, R = G.rules, C = E.CYCLE[M.cycle], S = E.SEASONS[M.season], P = p != null ? G.players[p] : null;
      const Rp = p != null ? E.rulesOf(G, p) : R, sellOnly = G.phase === "debt";
      mHead(box, "📈 Börse & Markt", P ? P.name + " · Bargeld " + fmt(P.money) + " · Aktien " + fmt(E.shareValue(G, p)) + (P.seed ? " · 💼 Depot " + fmt(P.seed) : "") + " · Gebühr " + Rp.stockFee + " %" + (sellOnly ? " · in Geldnot nur Verkauf" : "") : "Handeln kannst du in deinem eigenen Zug.");
      const tile = (icon, label, value, sub, col) => h("div", { class: "wi-mtile" }, h("small", null, label), h("b", { style: col ? { color: col } : null }, icon + " " + value), sub ? h("span", null, sub) : null);
      const unit = M.energy / 14 * Rp.energyCost / 100;
      const tiles = h("div", { class: "wi-mtiles" },
        tile(C.icon, "Konjunktur", C.name, "Mieten ×" + num(C.rent) + " · Gehalt ×" + num(C.salary) + " · Dividende ×" + num(C.div), C.color),
        tile(S.icon, "Jahreszeit", S.name, "Heizbedarf ×" + num(S.heat)),
        tile("🏦", "Leitzins", num(M.rate) + " %", "Guthaben " + num(E.savingsRate(G)) + " % · Kredit ab " + num(M.rate + Rp.loanSpread) + " % je Quartal"),
        tile("⚡", "Energiepreis", num(Math.round(M.energy)), "≈ " + num(Math.round(unit * 10) / 10) + " € je Einheit"),
        tile("🏭", "CO₂-Preis", fmt(M.co2), "je Einheit Kohlestrom"));
      const rows = h("div", { class: "wi-stocks" }), maj = E.majority(G), cut = E.cutRate(G) * 100;
      for (const s of E.SECTOR_ORDER) {
        const X = E.SECTORS[s], pr = E.price(G, s), ch = E.change(G, s), own = P ? (P.shares[s] || 0) : 0, free = E.sharesFree(G, s);
        const deal = n => { if (humanAct({ type: "stock", sector: s, n })) audio.play("click"); };
        const seedIn = n => { if (humanAct({ type: "seedInvest", sector: s, n })) audio.play("coins"); };
        const seedOk = P && P.seed >= pr && free > 0;
        const tradeEl = P ? h("div", { class: "wi-sbtns" },
          btn("−10", () => deal(-Math.min(10, own)), "btn ghost sm", { disabled: own < 1, title: "bis zu 10 verkaufen" }),
          btn("−1", () => deal(-1), "btn ghost sm", { disabled: own < 1 }),
          h("span", { class: "wi-own", title: "deine Aktien" }, String(own)),
          btn("+1", () => deal(1), "btn ghost sm", { disabled: sellOnly || !!E.stockError(G, p, s, 1), title: E.stockError(G, p, s, 1) || "eine Aktie kaufen" }),
          btn("+5", () => deal(Math.min(5, free)), "btn ghost sm", { disabled: sellOnly || free < 1 || !!E.stockError(G, p, s, Math.min(5, free)), title: "bis zu 5 kaufen" }),
          P.seed ? btn("💼+1", () => seedIn(1), "btn sm wi-seedbtn", { disabled: !seedOk, title: "eine Aktie aus dem Startdepot (ohne Gebühr)" }) : null,
          P.seed ? btn("💼 Rest", () => seedIn(0), "btn sm wi-seedbtn", { disabled: !seedOk, title: "so viel wie möglich aus dem Startdepot" }) : null) : null;
        const holders = G.players.map((Q, q) => Q.shares[s] && !Q.bankrupt ? h("span", { class: "wi-holder" + (Q.shares[s] >= maj ? " maj" : ""), title: Q.name + ": " + Q.shares[s] + " Aktien" + (Q.shares[s] >= maj ? " – kann übernehmen" : "") }, h("i", { class: "is-dot", style: { background: Q.color } }), String(Q.shares[s])) : null);
        rows.appendChild(h("div", { class: "wi-srow" },
          h("span", { class: "wi-sname" }, h("span", { class: "mo-chip", style: { background: X.color } }), " " + X.icon + " " + X.name, h("small", null, (X.beta >= 1.2 ? "schwankt stark" : X.beta <= 0.4 ? "krisenfest" : "konjunkturabhängig") + " · Stimmung\u00a0" + Math.round(M.idx[s]))),
          sparkSvg(M.hist[s], 96, 26, ch >= 0 ? "#2f9a48" : "#d9534f"),
          h("span", { class: "wi-sprice" }, h("b", null, fmt(pr)), h("small", { class: ch >= 0 ? "pos" : "neg" }, pctS(ch))),
          h("span", { class: "wi-sholders" }, holders, h("span", { class: "wi-free", title: "noch bei der Bank" }, "🏦 " + free + "/" + G.rules.shareCap)),
          tradeEl));
        // Übernahme möglich?
        if (P && G.rules.takeover && own >= maj && !sellOnly) {
          const targets = E.SECTOR_FIELDS[s].filter(i => G.owner[i] != null && G.owner[i] !== p);
          if (targets.length) rows.appendChild(h("div", { class: "wi-tkrow" }, h("span", null, "🦈 Übernehmen:"),
            targets.map(i => { const err = E.takeoverError(G, p, i); return btn(F[i].name + " (" + fmt(E.takeoverPrice(G, i)) + ")", () => { if (humanAct({ type: "takeover", field: i })) audio.play("click"); }, "btn sm", { disabled: !!err, title: err || "von " + G.players[G.owner[i]].name + " übernehmen" }); })));
        }
      }
      put(box, h("div", { class: "wi-scroll" }, tiles,
        P && P.seed ? h("div", { class: "wi-seedbar" }, "💼 Startdepot: ", h("b", null, fmt(P.seed)), " – mit „💼“ ohne Gebühr in Aktien anlegen." + (P.seedMode === "first" || !P.seedMode ? " Sonst geht es in die Branche deiner ersten Firma." : P.seedMode === "split" ? " Sonst halb und halb in die Branchen deiner ersten zwei Firmen." : "")) : null,
        rows,
        h("div", { class: "is-muted is-small wi-mnote" }, "Je Branche gibt es " + G.rules.shareCap + " Aktien. " + (cut ? "Jede bringt " + num(cut) + " % jeder Miete in der Branche (Gewinnbeteiligung) – landest du selbst dort, zahlst du deinen Anteil nicht. " : "") + (G.rules.takeover ? "Mit " + maj + " Aktien kannst du eine Firma der Branche übernehmen (" + G.rules.takeoverPremium + " % des Preises, geschützt: ganze Branchen und Hypotheken). " : "") + "Kurs = Marktstimmung × Substanz (+4 % je Ausbaustufe, +10 % für eine Branche in einer Hand). Die Miete folgt der Stimmung gedämpft. Dividende: " + Rp.divRate + " % des Aktienwerts je Quartal × Konjunktur."),
        M.news.length ? h("div", null, h("div", { class: "is-sub" }, "📰 Letzte Schlagzeilen"), h("ul", { class: "wi-news" }, M.news.slice(0, 4).map(id => h("li", null, E.CARD_BY_ID[id].text)))) : null),
        h("div", { class: "is-row is-end" }, closeBtn()));
    }
    /** Bank, Bilanz und Energie eines Spielers */
    function bankModal(box) {
      const p = sheetP != null ? sheetP : mgr(), P = G.players[p], R = E.rulesOf(G, p), M = G.market;
      const can = p === mgr() && p != null;
      mHead(box, "🏦 Bank & Bilanz – " + P.name, can ? null : P.bot ? "Nur zum Ansehen." : "Nur zum Ansehen – Kredite und Aktien gibt es im eigenen Zug.");
      const sv = E.shareValue(G, p);
      let props = 0, build = 0;
      for (const i of E.owns(G, p)) { const n = G.houses[i] || 0; props += G.mortgaged[i] ? F[i].price - E.mortgageValue(i) : F[i].price; if (F[i].t === "company") build += E.housePrice(i) * Math.min(n, G.rules.hotelAfter + 1); }
      const bal = h("div", { class: "wi-bal" },
        h("div", { class: "wi-bline" }, h("span", null, "💶 Bargeld"), h("b", null, fmt(P.money))),
        h("div", { class: "wi-bline" }, h("span", null, "📈 Aktien"), h("b", null, fmt(sv))),
        P.seed ? h("div", { class: "wi-bline" }, h("span", null, "💼 Startdepot"), h("b", null, fmt(P.seed))) : null,
        h("div", { class: "wi-bline" }, h("span", null, "🏢 Firmen & Kraftwerke"), h("b", null, fmt(props))),
        build ? h("div", { class: "wi-bline" }, h("span", null, "🏗️ Ausbau"), h("b", null, fmt(build))) : null,
        P.loan ? h("div", { class: "wi-bline neg" }, h("span", null, "🏦 Kredit"), h("b", null, "−" + fmt(P.loan))) : null,
        h("div", { class: "wi-bline sum" }, h("span", null, "Vermögen"), h("b", null, fmt(E.wealth(G, p)))));
      // Kredit
      const loanEl = h("div", { class: "wi-loan" });
      if (R.loans) {
        const room = E.loanRoom(G, p), rate = E.loanRate(G, p), debt = G.phase === "debt";
        const rt = E.ratingOf(G, p), cyc = E.CREDIT_CYCLE[M.cycle];
        put(loanEl, h("div", { class: "is-sub" }, "Kredit"),
          G.rules.rating ? h("div", { class: "wi-rating r" + rt.id }, h("b", null, rt.id), h("span", null, "Bonität " + rt.name + " · Kreditanteil " + Math.round(rt.lev * 100) + " %" + (rt.add ? " · Aufschlag +" + rt.add + " Punkte" : ""))) : null,
          h("div", { class: "is-small" }, "Laufend: ", h("b", null, fmt(P.loan)), " · Zinsen " + num(rate) + " % je Quartal (Leitzins " + num(M.rate) + " + " + R.loanSpread + (G.rules.rating ? " + " + rt.add : "") + ", ≈ " + fmt(Math.ceil(P.loan * rate / 100)) + ") · Rahmen " + fmt(E.loanLimit(G, p)) + " (" + R.loanLimit + " % des Reinvermögens" + (G.rules.rating && cyc !== 1 ? " × " + num(cyc) + " im " + E.CYCLE[M.cycle].name : "") + ") · frei " + fmt(room)),
          E.loanCall(G, p) ? h("div", { class: "is-warn" }, "Dein Kredit liegt über dem Rahmen – bei der nächsten Abrechnung kündigt die Bank " + fmt(E.loanCall(G, p)) + ".") : null);
        if (can) put(loanEl, h("div", { class: "is-row is-wrap" },
          [100, 500].map(v => btn("+" + fmt(v), () => humanAct({ type: "loan", amount: v }), "btn ghost sm", { disabled: room < v })),
          btn("Rahmen ausschöpfen", () => humanAct({ type: "loan", amount: room }), "btn ghost sm", { disabled: room < 100 }),
          [100, 500].map(v => btn("−" + fmt(v), () => humanAct({ type: "loan", amount: -v }), "btn ghost sm", { disabled: debt || !P.loan || P.money < Math.min(v, P.loan) })),
          btn("Alles tilgen", () => humanAct({ type: "loan", amount: -P.loan }), "btn ghost sm", { disabled: debt || !P.loan || P.money < P.loan })));
      } else put(loanEl, h("div", { class: "is-muted is-small" }, "Kredite sind in diesem Spiel ausgeschaltet."));
      // Energie
      const en = E.energyOf(G, p), S = E.SEASONS[M.season];
      const enEl = R.energy ? h("div", { class: "wi-energy" }, h("div", { class: "is-sub" }, "Energie jetzt (" + S.icon + " " + S.name + ")"),
        h("div", { class: "is-small" }, "Verbrauch " + num(en.use) + " · Erzeugung " + en.made + " Einheiten · " + (en.cost > 0 ? "Kosten ≈ " + fmt(en.cost) : en.cost < 0 ? "Stromverkauf ≈ " + fmt(-en.cost) : "ausgeglichen") + (en.co2 ? " · CO₂ " + fmt(en.co2) : "") + (P.insulated ? " · 🧱 gedämmt (−25 %)" : ""))) : null;
      // Steuern
      const taxEl = h("div", { class: "wi-taxplan" },
        h("div", { class: "is-sub" }, "Steuern"),
        R.profitTax ? h("div", { class: "is-small" }, "Gewinn seit der letzten Abrechnung: ", h("b", null, fmt(P.earn || 0) + " aus Mieten und Beteiligungen"), ". Gewinnsteuer: 200 € frei, dann " + num(R.profitTax / 2) + " %, über 1.000 € " + R.profitTax + " %.") : null,
        can ? h("label", { class: "is-field" }, h("span", null, "Steuerstrategie"), h("select", { class: "is-input", onchange: e => humanAct({ type: "taxPlan", mode: e.target.value || null }) },
          [["", "Jedes Mal fragen"], ["honest", "Immer ehrlich"], R.advisor ? ["advisor", "Immer mit Steuerberater"] : null, R.evasion ? ["evade", "Immer tricksen"] : null].filter(Boolean).map(([v, t]) => h("option", { value: v, selected: (P.taxAuto || "") === v }, t))))
          : P.taxAuto ? h("div", { class: "is-small is-muted" }, "Steuerstrategie: " + { honest: "immer ehrlich", advisor: "immer mit Steuerberater", evade: "immer tricksen" }[P.taxAuto]) : null,
        P.evaded > 0 || P.suspicion > 0 ? h("div", { class: "wi-taxinfo is-small" }, "🕵️ " + (P.evaded > 0 ? "Hinterzogen: " + fmt(P.evaded) + " (verjährt nach " + plural(Math.max(1, 2 - (P.evadedAge || 0)), "weiteren Quartal", "weiteren Quartalen") + "). " : "") + "Verdacht beim Finanzamt: " + Math.round(P.suspicion) + ".") : null);
      // Vorschau der nächsten Abrechnung
      const prev = E.settlement(G, p), net = prev.reduce((s, x) => s + x.v, 0), pf = E.profitOf(G, p, prev), ptax = R.profitTax ? E.profitTaxOf(G, p, pf) : 0;
      const prevEl = h("div", { class: "wi-prev" }, h("div", { class: "is-sub" }, "Nächste Quartalsabrechnung (Stand jetzt)"),
        h("div", { class: "wi-rlist" }, prev.filter(x => x.v).map(it => h("div", { class: "wi-rline" }, h("span", null, it.label), h("b", { class: it.v < 0 ? "neg" : "pos" }, signed(it.v))))),
        h("div", { class: "wi-rsum" }, h("span", null, "Ergebnis"), h("b", { class: net < 0 ? "neg" : "pos" }, signed(net))),
        R.profitTax ? h("div", { class: "wi-rline" }, h("span", null, "danach Gewinnsteuer (Gewinn " + fmt(pf) + ")"), h("b", { class: ptax ? "neg" : "" }, ptax ? "−" + fmt(ptax) : "0 €")) : null);
      put(box, h("div", { class: "wi-scroll wi-bankgrid" }, h("div", null, bal, loanEl, enEl, taxEl), h("div", null, prevEl, P.report ? h("div", { class: "is-muted is-small" }, "Letzte Abrechnung (Runde " + P.report.round + "): " + signed(P.report.net)) : null)),
        h("div", { class: "is-row is-end" }, closeBtn()));
    }
    function manageModal(box) {
      const p = mgr(), P = G.players[p];
      mHead(box, "🏢 Besitz verwalten – " + P.name, "Bargeld " + fmt(P.money) + (G.phase === "debt" ? " · fällig: " + fmt(G.debts[0].amount) : "") + (G.phase === "buy" && G.buy != null ? (P.money >= F[G.buy].price ? " · genug für " + F[G.buy].name + " ✓" : " · für " + F[G.buy].name + " fehlen noch " + fmt(F[G.buy].price - P.money)) : "") + (G.rules.limitHouses ? " · Bank: " + E.bankStock(G).houses + " Stufen, " + E.bankStock(G).hotels + " Zentralen" : ""));
      const mine = E.owns(G, p);
      const lists = [...E.SECTOR_ORDER.map(g => ({ name: E.SECTORS[g].icon + " " + E.SECTORS[g].name, color: E.SECTORS[g].color, ids: E.SECTOR_FIELDS[g], g })), { name: "Kraftwerke", color: "#3d4b5c", ids: E.PLANT_FIELDS }, { name: "Werke", color: "#8f9aa3", ids: E.UTILS }];
      const body = h("div", { class: "mo-mlist" });
      for (const L of lists) {
        const ids = L.ids.filter(i => mine.includes(i));
        if (!ids.length) continue;
        const full = L.g && E.hasMonopoly(G, p, L.g);
        const canAll = full && L.ids.some(i => !E.canBuild(G, p, i));
        body.appendChild(h("div", { class: "mo-mgrp" }, h("div", { class: "mo-mgrp-h" }, h("span", { class: "mo-chip", style: { background: L.color } }), h("b", null, L.name), full ? h("small", null, " · ganze Branche – Ausbau möglich") : L.g ? h("small", null, " · " + ids.length + " von " + L.ids.length) : null,
            canAll ? btn("🏢 +1 überall", () => buildRound(p, L.ids), "btn sm mo-mall", { title: "Jede Firma der Branche eine Stufe ausbauen (je " + fmt(E.housePrice(L.ids[0])) + "), soweit Geld und Stufen reichen" }) : null),
          ids.map(i => h("div", { class: "mo-mline" + (G.mortgaged[i] ? " mort" : "") },
            h("span", { class: "mo-mname" }, F[i].name, h("small", null, G.mortgaged[i] ? " · Hypothek" : " · Miete " + fmt(E.rentOf(G, i, 7)) + (F[i].t === "util" ? " (bei 7)" : ""))),
            F[i].t === "company" && G.houses[i] ? h("span", { class: "mo-hs" }, G.houses[i] > G.rules.hotelAfter ? "🏙️" : "🏢".repeat(G.houses[i])) : null,
            manageRow(i, p)))));
      }
      put(box, body, h("div", { class: "is-row is-end" }, closeBtn()));
    }
    /** Felder derselben Gruppe (Branche, Kraftwerke, Werke) */
    const groupList = i => F[i].group ? E.SECTOR_FIELDS[F[i].group] : F[i].t === "util" ? E.UTILS : E.PLANT_FIELDS;
    const isDu = q => /^du$/i.test(G.players[q].name.trim());
    /** Kurzer Hinweis beim Kauf: vervollständigt er eine Branche, blockiert er jemanden? */
    function buyHint(i, p) {
      const f = F[i], list = groupList(i);
      const mine = list.filter(j => G.owner[j] === p).length;
      const others = [...new Set(list.filter(j => j !== i && G.owner[j] != null && G.owner[j] !== p).map(j => G.owner[j]))];
      let t = null;
      if (f.group && mine === list.length - 1) t = "✨ Damit gehört dir die ganze Branche " + E.SECTORS[f.group].name + " – dann kannst du ausbauen.";
      else if (f.group && others.length === 1 && list.filter(j => G.owner[j] === others[0]).length === list.length - 1) t = "🛑 " + G.players[others[0]].name + " fehlt nur noch diese Firma zur ganzen Branche.";
      else if (f.t !== "company" && mine) t = (f.t === "util" ? "💡 Dein " + (mine + 1) + ". Werk." : "⚡ Dein " + (mine + 1) + ". Kraftwerk – die Miete steigt mit jedem weiteren.");
      else if (f.group && mine) t = "Dir gehören schon " + mine + " von " + list.length + " Firmen dieser Branche.";
      return t ? h("div", { class: "mo-buyhint" }, t) : null;
    }
    /** Wie steht ein Feld innerhalb seiner Gruppe? (für das Handelsfenster) */
    function groupNote(i, p, q) {
      const list = groupList(i), own = list.filter(j => G.owner[j] === p).length;
      if (list.length > 1 && list.every(j => j === i || G.owner[j] === q)) return { t: (F[i].group ? "macht die Branche für " : "macht alle " + (F[i].t === "util" ? "Werke" : "Kraftwerke") + " für ") + (isDu(q) ? "dich" : G.players[q].name) + " komplett", key: true };
      if (F[i].group) return { t: own === list.length ? "ganze Branche" : own + " von " + list.length };
      return { t: own + " von " + list.length + (F[i].t === "util" ? " Werken" : " Kraftwerken") };
    }
    /** In der ganzen Branche eine Stufe mehr (gleichmäßig, soweit Geld und Stufen reichen) */
    function buildRound(p, ids) {
      const order = ids.slice().sort((a, b) => (G.houses[a] || 0) - (G.houses[b] || 0));
      const level = G.houses[order[0]] || 0;
      let n = 0;
      for (const i of order) {
        if ((G.houses[i] || 0) !== level || E.canBuild(G, p, i)) continue;
        if (humanAct({ type: "build", field: i })) n++;
      }
      if (!n) audio.play("error");
    }
    /** Handeln – oder (counter) ein Gegenvorschlag auf ein Angebot, das gerade vorliegt */
    function tradeModal(box, counter = false) {
      const me = counter ? G.offer.to : mgr(), others = counter ? [G.offer.from] : E.active(G).filter(q => q !== me);
      const debt = !counter && G.phase === "debt" && G.debts[0] && G.debts[0].p === me && G.debts[0].to != null ? G.debts[0] : null;
      let to = counter ? G.offer.from : debt ? debt.to : others.includes(tradeModal.last) ? tradeModal.last : others[0];
      const fresh = () => ({ fields: new Set(), money: 0, cards: 0, shares: {}, debt: 0 });
      const moneyIn = {};
      const fitBtn = btn("💡 Passend machen", () => fit(), "btn ghost sm", { title: "Geld so einstellen, dass der Bot gerade noch zustimmt" });
      let give = fresh(), get = fresh();
      const verdict = h("div", { class: "mo-verdict" });
      const body = h("div");
      const offer = () => ({ from: me, to, give: { fields: [...give.fields], money: give.money, cards: G.players[me].cards.slice(0, give.cards), shares: { ...give.shares } },
        get: { fields: [...get.fields], money: get.money, cards: G.players[to].cards.slice(0, get.cards), shares: { ...get.shares }, debt: debt && to === debt.to ? get.debt : 0 } });
      const updVerdict = () => {
        const o = offer(), err = E.tradeError(G, o);
        verdict.textContent = "";
        fitBtn.hidden = !G.players[to].bot;
        if (err) { verdict.append(h("span", { class: "is-muted" }, err)); okBtn.disabled = true; return; }
        okBtn.disabled = false;
        if (G.players[to].bot) { const yes = E.botAccepts(G, to, o); verdict.append(h("span", { class: yes ? "mo-yes" : "mo-no" }, yes ? "😊 " + G.players[to].name + " wäre einverstanden." : "🤔 " + G.players[to].name + " würde wohl ablehnen.")); }
        else verdict.append(h("span", { class: "is-muted" }, G.players[to].name + " entscheidet selbst."));
      };
      /** Bot: kleinster Aufpreis, mit dem er zustimmt – oder, wenn er schon zustimmt, das Meiste für dich */
      function fit() {
        const A = G.players[me].money, Bm = G.players[to].money;
        const ok = (gm, wm) => { const o = offer(); o.give.money = gm; o.get.money = wm; return !E.tradeError(G, o) && E.botAccepts(G, to, o); };
        let gm = give.money, wm = get.money;
        if (!ok(gm, wm)) {
          while (wm > 0 && !ok(gm, wm)) wm = Math.max(0, wm - 10);
          while (!ok(gm, wm) && gm < A) gm = Math.min(A, gm + 10);
          if (!ok(gm, wm)) {   // Hinweis direkt im Fenster (ein Hinweis auf dem Brett läge am Handy darunter)
            verdict.textContent = "";
            verdict.append(h("span", { class: "mo-no" }, "🤔 " + G.players[to].name + " stimmt so nicht zu – auch nicht mit deinem ganzen Geld. Biete etwas anderes an."));
            audio.play("error");
            return;
          }
        } else {
          while (gm > 0 && ok(Math.max(0, gm - 10), wm)) gm = Math.max(0, gm - 10);
          if (!gm) while (wm < Bm && ok(0, Math.min(Bm, wm + 10))) wm = Math.min(Bm, wm + 10);
        }
        give.money = gm; get.money = wm;
        if (moneyIn.give) moneyIn.give.value = String(gm);
        if (moneyIn.get) moneyIn.get.value = String(wm);
        updVerdict();
        audio.play("click");
      }
      const side = (p, st, title, which) => {
        const P = G.players[p], props = E.owns(G, p), held = E.SECTOR_ORDER.filter(s => P.shares[s] > 0), q = p === me ? to : me;
        const money = h("input", { class: "is-input is-num", type: "number", inputmode: "numeric", min: "0", max: String(P.money), step: "10", value: String(st.money || 0), oninput: e => { st.money = Math.max(0, Math.min(P.money, Math.round(+e.target.value || 0))); updVerdict(); } });
        moneyIn[which] = money;
        return h("div", { class: "mo-tside" }, h("div", { class: "is-sub" }, title),
          props.length ? h("div", { class: "mo-tprops" }, props.map(i => {
            const blocked = F[i].group && E.groupHasBuildings(G, F[i].group);
            const note = groupNote(i, p, q);
            return h("label", { class: "mo-tprop" + (blocked ? " dis" : ""), title: blocked ? "In dieser Branche ist ausgebaut" : F[i].name },
              h("input", { type: "checkbox", disabled: blocked, checked: st.fields.has(i), onchange: e => { e.target.checked ? st.fields.add(i) : st.fields.delete(i); updVerdict(); } }),
              h("span", { class: "mo-chip", style: { background: fieldColor(i) } }),
              h("span", { class: "mo-tname" }, F[i].name + (G.mortgaged[i] ? " (Hypothek)" : ""),
                h("small", { class: note.key ? "mo-tkey" : "" }, blocked ? " · erst Ausbau verkaufen" : " · " + note.t)));
          })) : h("div", { class: "is-muted is-small" }, "kein Besitz"),
          h("label", { class: "is-inline mo-tmoney" }, "Geld ", money, h("small", null, " von " + fmt(P.money))),
          held.length ? h("div", { class: "wi-tshares" }, held.map(s => h("label", { class: "is-inline mo-tmoney", title: E.SECTORS[s].name + " zu " + fmt(E.price(G, s)) },
            E.SECTORS[s].icon + " ", h("input", { class: "is-input is-num", type: "number", inputmode: "numeric", min: "0", max: String(P.shares[s]), step: "1", value: String(st.shares[s] || 0), oninput: e => { st.shares[s] = Math.max(0, Math.min(P.shares[s], Math.round(+e.target.value || 0))); updVerdict(); } }),
            h("small", null, " von " + P.shares[s] + " " + E.SECTORS[s].name)))) : null,
          P.cards.length ? h("label", { class: "is-inline" }, h("input", { type: "checkbox", checked: st.cards > 0, onchange: e => { st.cards = e.target.checked ? 1 : 0; updVerdict(); } }), " ⚖️ Anwalt-Karte") : null,
          debt && p === debt.to ? h("label", { class: "is-inline mo-tmoney mo-tdebt" }, "💸 Schulden erlassen ",
            h("input", { class: "is-input is-num", type: "number", min: "0", max: String(debt.amount), step: "10", value: String(st.debt || 0), oninput: e => { st.debt = Math.max(0, Math.min(debt.amount, Math.round(+e.target.value || 0))); updVerdict(); } }),
            h("small", null, " von " + fmt(debt.amount))) : null);
      };
      const okBtn = btn(counter ? "Gegenvorschlag senden" : "Anbieten", () => {
        const o = offer();
        tradeModal.last = to;
        userModal = null; modalKey = null; modalEl.hidden = true; modalEl.textContent = "";
        if (counter) { if (humanAct({ type: "counter", give: o.give, get: o.get })) toast("Gegenvorschlag an " + G.players[to].name + " geschickt …"); }
        else if (humanAct({ type: "propose", to, give: o.give, get: o.get })) toast("Angebot an " + G.players[to].name + " geschickt …");
      }, "btn");
      const draw = (preset) => {
        body.textContent = "";
        give = fresh(); get = fresh();
        if (preset) {   // Gegenvorschlag: mit dem Angebot beginnen (andersherum gesehen)
          for (const i of preset.get.fields) give.fields.add(i);
          for (const i of preset.give.fields) get.fields.add(i);
          give.money = preset.get.money; get.money = preset.give.money;
          give.cards = preset.get.cards.length; get.cards = preset.give.cards.length;
          give.shares = { ...(preset.get.shares || {}) }; get.shares = { ...(preset.give.shares || {}) };
        }
        put(body, counter ? null : h("div", { class: "is-row is-wrap mo-tto" }, h("span", { class: "is-muted" }, "Mit: "), others.map(q => h("button", { class: "is-tbtn" + (q === to ? " on" : ""), type: "button", onclick: () => { to = q; draw(); } },
          h("span", { class: "is-dot", style: { background: G.players[q].color } }), " " + G.players[q].name))),
          h("div", { class: "is-tcols" }, side(me, give, counter || isDu(me) ? "Du gibst" : G.players[me].name + " gibt", "give"), side(to, get, G.players[to].name + " gibt", "get")));
        updVerdict();
      };
      mHead(box, counter ? "🤝 Gegenvorschlag an " + G.players[to].name : "🤝 Handeln", counter
        ? "Ändere das Angebot so, wie es dir passt. " + G.players[to].name + " antwortet einmal darauf."
        : debt
        ? "Du schuldest " + G.players[debt.to].name + " " + fmt(debt.amount) + ". Biete Firmen, Aktien, Karten oder Geld an – dafür kann " + G.players[debt.to].name + " dir Schulden erlassen."
        : "Firmen, Kraftwerke, Aktien, Geld und Anwalt-Karten tauschen. Übernommene Hypotheken kosten sofort " + E.rulesOf(G, me).interest + " % Zinsen.");
      put(box, body, h("div", { class: "is-row is-wrap mo-tverd" }, verdict, fitBtn), h("div", { class: "is-row is-end" }, counter ? btn("Zurück", closeUser) : closeBtn(), okBtn));
      draw(counter ? G.offer : null);
    }
    function offerModal(box) {
      const o = G.offer, A = G.players[o.from], Bp = G.players[o.to];
      const list = s => {
        const sh = Object.entries(s.shares || {}).filter(([, n]) => n);
        return h("div", { class: "mo-olist" }, s.fields.map(i => h("div", { class: "mo-oline" }, h("span", { class: "mo-chip", style: { background: fieldColor(i) } }), F[i].name + (G.mortgaged[i] ? " (Hypothek)" : ""))),
          s.money ? h("div", { class: "mo-oline" }, "💶 " + fmt(s.money)) : null,
          sh.map(([k, n]) => h("div", { class: "mo-oline" }, E.SECTORS[k].icon + " " + n + " " + E.SECTORS[k].name + "-Aktie" + (n === 1 ? "" : "n") + " (" + fmt(n * E.price(G, k)) + ")")),
          s.cards.length ? h("div", { class: "mo-oline" }, "⚖️ Anwalt-Karte") : null,
          s.debt ? h("div", { class: "mo-oline mo-odebt" }, "💸 " + fmt(s.debt) + " Schulden erlassen") : null,
          !s.fields.length && !s.money && !s.cards.length && !s.debt && !sh.length ? h("div", { class: "is-muted" }, "nichts") : null);
      };
      const du = /^du$/i.test(Bp.name.trim());
      mHead(box, "🤝 " + A.name + " schlägt " + (du ? "dir" : Bp.name) + " einen Handel vor");
      put(box, h("div", { class: "is-offerbox" },
          h("div", null, h("div", { class: "is-sub" }, du ? "Du bekommst" : Bp.name + " bekommt"), list(o.give)),
          h("div", { class: "is-arrow" }, "⇄"),
          h("div", null, h("div", { class: "is-sub" }, du ? "Du gibst" : Bp.name + " gibt"), list(o.get))),
        G.players[o.from].bot ? null : h("div", { class: "is-muted is-small" }, "Alles ist offen sichtbar – " + Bp.name + " entscheidet am selben Gerät."),
        h("div", { class: "is-row is-end is-wrap" },
          btn("Ablehnen", () => { modalKey = null; humanAct({ type: "respond", accept: false }); }),
          o.counter || o.get.debt ? null : btn("Gegenvorschlag …", () => openUser("counter"), "btn ghost"),
          btn("Annehmen", () => { modalKey = null; humanAct({ type: "respond", accept: true }); }, "btn")));
    }
    function settingsModal(box) {
      mHead(box, "Einstellungen");
      put(box,
        h("label", { class: "is-field is-check" }, h("input", { type: "checkbox", checked: cfg.sound !== false, onchange: e => { cfg.sound = e.target.checked; cfgSound(); syncSoundBtn(); persist(); audio.play("click"); } }), h("span", null, "Töne")),
        h("label", { class: "is-field" }, h("span", null, "Lautstärke"), h("input", { type: "range", min: "0", max: "100", value: String(Math.round((cfg.vol == null ? 0.6 : cfg.vol) * 100)), class: "is-range",
          oninput: e => { cfg.vol = +e.target.value / 100; cfgSound(); }, onchange: () => { persist(); audio.play("coins"); } })),
        h("label", { class: "is-field is-check" }, h("input", { type: "checkbox", checked: cfg.anim !== false, onchange: e => { cfg.anim = e.target.checked; persist(); } }), h("span", null, "Animationen", h("small", null, "Würfel, ziehende Figuren, fliegendes Geld, Windräder"))),
        h("label", { class: "is-field" }, h("span", null, "Bot-Tempo"), h("select", { class: "is-input", onchange: e => { cfg.speed = e.target.value; persist(); } }, Object.entries(SPEED_NAME).map(([k, n]) => h("option", { value: k, selected: cfg.speed === k }, n)))),
        h("div", { class: "is-row is-end" }, closeBtn()));
    }
    function rulesModal(box) {
      const draft = clone(G.rules), bot = clone(G.botOver || {});
      const K = ruleKit(h, { draft, bot, split: E.SPLIT_RULES, locked: E.SETUP_RULES });
      mHead(box, "⚙︎ Regeln ändern", "Änderungen gelten sofort, nur für dieses Spiel.");
      put(box, h("div", { class: "rk-modal-body" },
          h("div", { class: "is-tags" }, rulesSummary(G.rules, G.botOver).map(t => h("span", { class: "is-tag" }, t))),
          splitNote(h, true),
          h("div", { class: "is-rgrid" }, ruleSections(K)),
          howTo(G.rules)),
        h("div", { class: "is-row is-end is-wrap" }, closeBtn(),
          btn("Übernehmen", () => {
            const ch = E.changeRules(G, draft, tidyBot(draft, bot));
            closeUser();
            if (ch.length) { toast("Regeln geändert – gilt ab sofort."); audio.play("bell"); after(); }
          }, "btn")));
    }
    function overModal(box) {
      const R = G.rules, fin = G.final || G.players.map((P, i) => ({ wealth: E.wealth(G, i), money: P.money, shares: E.shareValue(G, i), loan: P.loan }));
      const order = G.players.map((P, i) => ({ P, i, w: fin[i].wealth })).sort((a, b) => (G.winners.includes(b.i) - G.winners.includes(a.i)) || (b.P.bankrupt ? 0 : 1) - (a.P.bankrupt ? 0 : 1) || b.w - a.w || b.P.out - a.P.out);
      const win = G.players[G.winners[0]];
      mHead(box, "🏆 " + G.winners.map(i => G.players[i].name).join(" & ") + (G.winners.length > 1 ? " gewinnen!" : " gewinnt!"),
        G.endWhy === "last" ? (win.bot ? "Alle anderen sind pleite – diesmal war ein Bot vorne." : "Alle anderen sind pleite – Glückwunsch!") : "Es gewinnt das größte Vermögen: " + fmt(fin[G.winners[0]].wealth) + ".");
      put(box,
        h("div", { class: "bw-reswrap" }, h("table", { class: "is-result" },
          h("tr", null, h("th", null, ""), h("th", null, "Spieler"), h("th", null, "Geld"), h("th", null, "Aktien"), h("th", null, "Kredit"), h("th", null, "Besitz"), h("th", null, "Vermögen")),
          order.map((o, k) => {
            const b = E.buildings(G, o.i), F0 = fin[o.i];
            return h("tr", null, h("td", null, (k + 1) + "."), h("td", null, h("span", { class: "is-dot", style: { background: o.P.color } }), " " + o.P.name + (o.P.bankrupt ? " (pleite)" : "")),
              h("td", null, o.P.bankrupt ? "—" : fmt(F0.money)), h("td", null, o.P.bankrupt ? "—" : fmt(F0.shares)), h("td", null, o.P.bankrupt || !F0.loan ? "—" : "−" + fmt(F0.loan)),
              h("td", null, String(E.owns(G, o.i).length) + (b.houses || b.hotels ? " · 🏢" + b.houses + (b.hotels ? " 🏙️" + b.hotels : "") : "")), h("td", null, h("b", null, o.P.bankrupt ? "—" : fmt(o.w))));
          }))),
        h("div", { class: "is-muted is-small" }, "Runde " + Math.min(G.round, R.endMode === "rounds" ? R.endRounds : G.round) + " · " + plural(G.turn, "Zug", "Züge") + " · Konjunktur zuletzt: " + E.CYCLE[G.market.cycle].name),
        h("div", { class: "is-row is-end is-wrap" },
          btn("Brett ansehen", () => { overDismissed = true; modalKey = null; modalEl.hidden = true; modalEl.textContent = ""; render(); }),
          btn("📊 Statistik", () => openStats()),
          btn("Zur Übersicht", () => show(lobby)),
          btn("Revanche", () => startGame(), "btn")));
    }

    // ---------- Tastatur ----------
    const onKey = e => {
      if (destroyed || ctx.blocked() || /INPUT|SELECT|TEXTAREA/.test((e.target && e.target.tagName) || "")) return;
      if (e.key === "Escape") { if (userModal) closeUser(); else if (selField != null) { selField = null; renderInfo(); dirty = true; } return; }
      if (userModal || !humanReady()) return;
      if ((e.key === " " || e.key === "r" || e.key === "R") && G.phase === "roll") { e.preventDefault(); humanAct({ type: "roll" }); }
      else if (e.key === "Enter" && G.phase === "post") { e.preventDefault(); humanAct({ type: "end" }); }
      else if (e.key === "Enter" && G.phase === "buy" && G.players[G.cur].money >= F[G.buy].price) { e.preventDefault(); humanAct({ type: "buy" }); }
    };
    document.addEventListener("keydown", onKey);
    cleanups.push(() => document.removeEventListener("keydown", onKey));
    const ro = new ResizeObserver(() => { dirty = true; });
    ro.observe(boardEl);
    cleanups.push(() => ro.disconnect());

    if (window.__isDebug) window.__wi = {
      get G() { return G; }, E, D, board: boardEl, act: humanAct, busy,
      fieldXY: i => { const [x, y] = cellMid(i); return worldClient(x, y); },
      marketXY: () => worldClient(D.MARKET_RECT.x + D.MARKET_RECT.w / 2, D.MARKET_RECT.y + D.MARKET_RECT.h / 2),
      open: k => openUser(k),
      rerender: () => render()
    };
    render();
    scheduleBots();
  }

  // ---------------------------------------------------------------------
  if (rec.saved) { try { E.revive(rec.saved); } catch (_) { rec.saved = null; } }
  show(lobby);
  return {
    destroy() {
      destroyed = true;
      for (const c of cleanups.splice(0)) { try { c(); } catch (_) {} }
      audio.close();
      persist();
    }
  };
}
