// =====================================================================
// Statistik für Monopoly und Monopoly Wirtschaft.
// tally(): nach jeder Aktion aus den Ereignissen zählen (ohne Oberfläche).
// render(): Auswertung mit den Bausteinen aus stats-ui.js.
// =====================================================================
import { ensure, add, flow, hist, best, point } from "./stats.js?v=1";

/** Stand vor einer Aktion (für Geldbewegungen ohne eigenes Ereignis) */
export function pre(G, H) {
  return { money: G.players.map(P => P.money), round: G.round, wealth: G.players.map((_, p) => H.wealth(G, p)), evaded: G.players.map(P => P.evaded || 0), who: G.who != null ? G.who : G.cur };
}
const IN = "in:", OUT = "out:";
/**
 * Nach einer Aktion zählen. H = { wealth(G,p), housePrice(i), mortgageValue(i), unmortgageCost(G,i,p), FIELDS }
 */
export function tally(G, a, before, H) {
  const S = ensure(G), n = G.players.length, cat = Array.from({ length: n }, () => 0);
  if (!S.tl.x.length) point(S, 0, before.wealth);
  const money = (p, k, v) => { if (p == null || !v) return; add(S, p, (v > 0 ? IN : OUT) + k, Math.abs(v)); cat[p] += v; };
  const reported = new Set(), heir = {};
  for (const e of G.fx || []) if (e.k === "report") reported.add(e.p);
  for (const e of G.fx || []) {
    switch (e.k) {
      case "dice":
        if (e.extra) break;
        hist(S, "dice", e.d[0] + e.d[1]); add(S, e.p, "rolls");
        if (e.d[0] === e.d[1]) add(S, e.p, "doubles");
        break;
      case "move": {
        hist(S, "land", e.to);
        if (e.steps > 0 && e.from + e.steps >= 40) add(S, e.p, "laps");
        break;
      }
      case "jail": add(S, e.p, "jail"); break;
      case "pay": {
        if (e.why === "report" && reported.has(e.from)) break;
        // eine früher abgerechnete, aber erst jetzt bezahlte Quartalsabrechnung: Posten sind schon gezählt
        if (e.why === "report") { cat[e.from] -= e.amount; break; }
        money(e.from, e.why, -e.amount);
        if (e.to != null) {
          money(e.to, e.why, e.amount);
          flow(S, "money", e.from, e.to, e.amount);
        }
        if (e.why === "rent" && e.to != null) {
          const f = e.field != null ? e.field : G.players[e.from].pos;
          flow(S, "rent", e.from, e.to, e.amount);
          hist(S, "rentf", f + ":" + e.to, e.amount);
          add(S, e.to, "rentHits"); add(S, e.from, "rentPaidN");
          best(S, "rent", e.full || e.amount, { p: e.to, from: e.from, field: f });
        }
        if (e.why === "profit" && e.to != null) { flow(S, "profit", e.from, e.to, e.amount); if (e.field != null) hist(S, "rentf", e.field + ":" + e.to, e.amount); }
        if (e.why === "quote" && e.to != null) flow(S, "quote", e.from, e.to, e.amount);
        if (e.why === "tax") add(S, e.from, "taxN");
        break;
      }
      case "get":
        if (e.why === "go" && reported.has(e.p)) break;
        money(e.p, e.why, e.amount);
        break;
      case "report":
        for (const it of e.items) money(e.p, it.k, it.v);
        // negatives Ergebnis, das erst später bezahlt wird: Geld ist noch nicht geflossen
        if (e.net < 0 && !(G.fx || []).some(x => x.k === "pay" && x.why === "report" && x.from === e.p)) cat[e.p] -= e.net;
        add(S, e.p, "reports"); best(S, "report", e.net, { p: e.p });
        break;
      case "buy":
        money(e.p, "buy", -e.amount); add(S, e.p, "bought");
        if (e.auction) { add(S, e.p, "auctionWins"); add(S, e.p, "auctionSum", e.amount); }
        break;
      case "build": money(e.p, "build", -H.housePrice(e.field)); add(S, e.p, "builds"); if (e.hotel) add(S, e.p, "hotels"); break;
      case "mortgage": money(e.p, "mortgage", H.mortgageValue(e.field)); add(S, e.p, "mortgages"); break;
      case "unmortgage": {
        const mv = H.mortgageValue(e.field), cost = H.unmortgageCost(G, e.field, e.p);
        money(e.p, "unmortgage", -mv); money(e.p, "interest", -(cost - mv));
        break;
      }
      case "trade":
        add(S, e.from, "trades"); add(S, e.to, "trades");
        if (e.money) { const [x, y, v] = e.money > 0 ? [e.from, e.to, e.money] : [e.to, e.from, -e.money]; money(x, "trade", -v); money(y, "trade", v); flow(S, "money", x, y, v); }
        if (e.gave) flow(S, "deeds", e.from, e.to, e.gave);
        if (e.got) flow(S, "deeds", e.to, e.from, e.got);
        break;
      case "decline": add(S, e.to, "declined"); add(S, e.from, "rejected"); break;
      case "forgive": flow(S, "forgive", e.from, e.to, e.amount); add(S, e.from, "forgave", e.amount); break;
      case "card": hist(S, "card", e.id); break;
      case "auction": add(S, G.cur, "auctionsStarted"); break;
      case "bankrupt": add(S, e.p, "bankrupt"); if (e.to != null) { flow(S, "ruin", e.to, e.p, 1); heir[e.to] = e.p; } break;
      // Wirtschaft
      case "stock":
        money(e.p, "stock", e.n > 0 ? -e.total : e.total); add(S, e.p, "stockTrades"); add(S, e.p, "stockVol", Math.abs(e.total));
        hist(S, "sector", e.sector, Math.abs(e.n));
        break;
      case "loan":
        money(e.p, e.amount > 0 ? "loan" : "loanpay", e.amount);
        if (e.amount > 0) add(S, e.p, "loans");
        best(S, "loan", G.players[e.p].loan || 0, { p: e.p });
        break;
      case "evade": add(S, e.p, "evadeN"); break;
      case "caught": add(S, e.p, "caught"); add(S, e.p, "fines", e.amount); break;
      case "escaped": add(S, e.p, "escaped"); break;
      case "expired": add(S, e.p, "expired", e.amount); break;
      case "shares": add(S, e.p, "giftShares"); break;
      case "seed": add(S, e.p, "seedShares", e.n); add(S, e.p, "seedValue", e.value); hist(S, "seedSector", e.sector, e.value); break;
      case "takeover": add(S, e.p, "takeovers"); add(S, e.from, "takenOver"); flow(S, "deeds", e.from, e.p, 1); flow(S, "takeover", e.p, e.from, 1); best(S, "takeover", e.amount, { p: e.p, from: e.from, field: e.field }); break;
      case "loancall": add(S, e.p, "loanCalls"); add(S, e.p, "loanCallSum", e.amount); break;
      case "taxPaid": add(S, e.p, e.kind === "profit" ? "ptaxN" : "ftaxN"); if (e.kind === "profit") add(S, e.p, "ptax", e.pay); break;
      case "bankSale": add(S, G.cur, "bankSales"); break;
    }
  }
  if (a && a.type === "tax" && a.mode) add(S, before.who, "tax:" + a.mode);
  G.players.forEach((P, p) => { const d = (P.evaded || 0) - before.evaded[p]; if (d > 0) add(S, p, "evadedSum", d); });
  // Rest: Geldbewegungen ohne eigenes Ereignis (Rückbau, Zinsen beim Handel, Pleite-Übernahme …)
  G.players.forEach((P, p) => {
    const rest = Math.round(P.money - before.money[p] - cat[p]);
    if (!rest) return;
    const k = a && a.type === "sell" ? "sell" : a && a.type === "respond" ? "interest" : a && a.type === "bankrupt" ? "bankrupt" : "other";
    add(S, p, (rest > 0 ? IN : OUT) + k, Math.abs(rest));
    if (k === "bankrupt" && rest > 0 && heir[p] != null) flow(S, "money", heir[p], p, rest);
  });
  if (G.round !== before.round || G.phase === "over") point(S, G.phase === "over" ? G.round : before.round, G.players.map((_, p) => H.wealth(G, p)));
}

// ---------------------------------------------------------------------
// Anzeige
// ---------------------------------------------------------------------
const CATS_IN = [
  ["go", "Gehalt über Los", "#2f9a48"], ["salary", "Gehalt", "#2f9a48"], ["rent", "Miete", "#e0a030"], ["umsatz", "Umsatz der Firmen", "#d9822b"],
  ["div", "Dividenden", "#2b6fb5"], ["save", "Guthabenzinsen", "#5aa0d6"], ["energy", "Stromverkauf", "#f4c542"], ["util", "Anteil Energiekosten", "#c7b24a"],
  ["card", "Karten", "#ef8a1f"], ["pot", "Frei Parken", "#7fbf5f"], ["stock", "Aktienverkäufe", "#4f6fd0"], ["loan", "Kredite", "#8a6fd0"],
  ["mortgage", "Hypotheken", "#8f9aa3"], ["sell", "Rückbau", "#a0846a"], ["trade", "Handel", "#c060a0"], ["profit", "Gewinnbeteiligung", "#3fa7a0"],
  ["takeover", "Übernahme-Erlös", "#9b59b6"], ["quote", "Insolvenzquote", "#b05a3a"], ["seed", "Startdepot ausgezahlt", "#5b7fb5"], ["liquidation", "Notverkauf (Pleite)", "#a05050"],
  ["bankrupt", "Pleite-Erbe", "#d05050"], ["other", "Sonstiges", "#777"]
];
const CATS_OUT = [
  ["rent", "Miete", "#e0a030"], ["tax", "Steuern", "#d9534f"], ["fine", "Steuerstrafen", "#a02828"], ["buy", "Käufe", "#2f9a48"], ["build", "Bauen", "#1f7a50"],
  ["energy", "Energie & Heizung", "#f4c542"], ["co2", "CO₂-Abgabe", "#7a7a7a"], ["loan", "Kreditzinsen", "#8a6fd0"], ["loanpay", "Tilgung", "#6a50b0"],
  ["stock", "Aktienkäufe", "#4f6fd0"], ["jail", "Gefängnis / Kaution", "#555f6b"], ["card", "Karten", "#ef8a1f"], ["unmortgage", "Hypotheken ablösen", "#8f9aa3"],
  ["interest", "Zinsen", "#b08060"], ["trade", "Handel", "#c060a0"], ["profit", "Gewinnbeteiligung", "#3fa7a0"], ["takeover", "Übernahmen", "#9b59b6"],
  ["quote", "Insolvenzquote", "#b05a3a"], ["bankrupt", "Pleite", "#d05050"], ["other", "Sonstiges", "#777"]
];
/**
 * Auswertung. view = { players, stats, winners, wealth[], money[], kind: "mono"|"wirt" }
 * D = { fieldName(i), fieldColor(i), cardText(id), sectorName(s), sectorColor(s), jailWord }
 */
export function render(h, U, view, D, start) {
  const P = view.players, S = view.stats, C = S.c, wirt = view.kind === "wirt";
  const tot = (p, pre) => Object.entries(C[p]).filter(([k]) => k.startsWith(pre)).reduce((s, [, v]) => s + v, 0);
  const cv = (k) => C.map(c => c[k] || 0);
  const inData = C.map(c => Object.fromEntries(CATS_IN.map(([k]) => [k, c[IN + k] || 0])));
  const outData = C.map(c => Object.fromEntries(CATS_OUT.map(([k]) => [k, c[OUT + k] || 0])));
  const catsIn = CATS_IN.map(([k, name, color]) => ({ k, name: wirt && k === "go" ? "Gehalt" : name, color }));
  const catsOut = CATS_OUT.map(([k, name, color]) => ({ k, name: !wirt && k === "jail" ? "Gefängnis" : k === "jail" ? "Kaution" : name, color }));
  const lead = (k, fn) => U.leader(S, k, fn);
  const rentTop = lead(IN + "rent"), payTop = lead(OUT + "rent"), dbl = lead("doubles"), jail = lead("jail"), auc = lead("auctionWins"), trd = lead("trades");
  const rentRec = S.top.rent;
  const recs = [
    rentRec ? { icon: "💥", title: "Höchste Miete", value: U.eur(rentRec.v), p: rentRec.p, sub: "von " + P[rentRec.from].name + " auf " + D.fieldName(rentRec.field) } : null,
    rentTop ? { icon: "🏠", title: "Miet-König", value: U.eur(rentTop.v), p: rentTop.p, sub: "Miete kassiert" } : null,
    payTop ? { icon: "💸", title: "Zahlte am meisten Miete", value: U.eur(payTop.v), p: payTop.p } : null,
    dbl ? { icon: "🎲", title: "Meiste Pasche", value: String(dbl.v), p: dbl.p } : null,
    jail ? { icon: "🔒", title: wirt ? "Am öftesten in U-Haft" : "Am öftesten im Gefängnis", value: dbl ? jail.v + "×" : jail.v + "×", p: jail.p } : null,
    auc ? { icon: "🔨", title: "Versteigerungen gewonnen", value: String(auc.v), p: auc.p } : null,
    trd ? { icon: "🤝", title: "Handelte am meisten", value: trd.v + "×", p: trd.p } : null,
    wirt && lead("evadedSum") ? { icon: "🕵️", title: "Hinterzog am meisten", value: U.eur(lead("evadedSum").v), p: lead("evadedSum").p } : null,
    wirt && lead("stockVol") ? { icon: "📈", title: "Börsenhai (Umsatz)", value: U.eur(lead("stockVol").v), p: lead("stockVol").p } : null,
    wirt && S.top.report ? { icon: "📊", title: "Beste Quartalsabrechnung", value: U.eur(S.top.report.v), p: S.top.report.p } : null,
    wirt && lead(IN + "profit") ? { icon: "🪙", title: "Aktionärs-König", value: U.eur(lead(IN + "profit").v), p: lead(IN + "profit").p, sub: "Gewinnbeteiligung kassiert" } : null,
    wirt && S.top.takeover ? { icon: "🦈", title: "Größte Übernahme", value: U.eur(S.top.takeover.v), p: S.top.takeover.p, sub: D.fieldName(S.top.takeover.field) + " von " + P[S.top.takeover.from].name } : null,
    wirt && lead("ptax") ? { icon: "🏛️", title: "Größter Steuerzahler", value: U.eur(lead("ptax").v), p: lead("ptax").p, sub: "Gewinnsteuer" } : null
  ];
  const overview = () => h("div", null,
    U.records(h, P, recs),
    U.sec(h, "Kennzahlen", U.table(h, P, [
      view.wealth ? { label: "Vermögen", vals: view.wealth, fmt: U.eur, hi: "max" } : null,
      view.money ? { label: "Bargeld", vals: view.money, fmt: U.eur, hi: "max" } : null,
      { label: "Einnahmen", vals: P.map((_, p) => tot(p, IN)), fmt: U.eur, hi: "max", hint: "alles, was hereinkam" },
      { label: "Ausgaben", vals: P.map((_, p) => tot(p, OUT)), fmt: U.eur, hi: "max" },
      { label: "Miete kassiert", vals: cv(IN + "rent"), fmt: U.eur, hi: "max" },
      { label: "Miete gezahlt", vals: cv(OUT + "rent"), fmt: U.eur, hi: "min" },
      { label: "Steuern gezahlt", vals: cv(OUT + "tax"), fmt: U.eur },
      { label: "Gekauft (Felder)", vals: cv("bought"), hi: "max" },
      { label: wirt ? "Ausbaustufen gebaut" : "Häuser gebaut", vals: cv("builds"), hi: "max" },
      { label: "Runden ums Brett", vals: cv("laps") },
      { label: "Pasche", vals: cv("doubles"), hi: "max" },
      { label: wirt ? "In U-Haft" : "Im Gefängnis", vals: cv("jail") },
      { label: "Handel abgeschlossen", vals: cv("trades") },
      { label: "Versteigerungen gewonnen", vals: cv("auctionWins") },
      wirt ? { label: "Aktiengeschäfte", vals: cv("stockTrades") } : null,
      wirt ? { label: "Gewinnbeteiligung erhalten", vals: cv(IN + "profit"), fmt: U.eur, hi: "max" } : null,
      wirt ? { label: "Übernahmen", vals: cv("takeovers"), hi: "max" } : null,
      wirt ? { label: "Kredite aufgenommen", vals: cv(IN + "loan"), fmt: U.eur } : null
    ])));
  const moneyTab = () => h("div", null,
    U.sec(h, "Einnahmen nach Art", U.stack(h, P, catsIn, inData, U.eur)),
    U.sec(h, "Ausgaben nach Art", U.stack(h, P, catsOut, outData, U.eur)),
    U.sec(h, "Vermögen im Verlauf", U.line(h, P, S.tl, { fmt: U.eur, xname: "Runde", winners: view.winners })));
  const whoTab = () => h("div", null,
    U.sec(h, "Wer zahlt wem? (Miete, Karten, Handel)", U.matrix(h, P, S.m.money, { fmt: U.eur, empty: "Zwischen den Spielern ist noch kein Geld geflossen." }),
      U.perPlayerFlows(h, P, S.m.money, U.eur, ["zahlte am meisten an", "bekam am meisten von"])),
    S.m.rent ? U.sec(h, "Nur Miete", U.matrix(h, P, S.m.rent, { fmt: U.eur, color: "#e0a030" })) : null,
    S.m.deeds ? U.sec(h, "Abgegebene Felder beim Handel", U.matrix(h, P, S.m.deeds, { fmt: v => String(v), color: "#c060a0" })) : null,
    S.m.profit ? U.sec(h, "Gewinnbeteiligung: Wer zahlt welchen Aktionären?", U.matrix(h, P, S.m.profit, { fmt: U.eur, color: "#3fa7a0", corner: "Mieter ↓  Aktionär →" })) : null,
    S.m.takeover ? U.sec(h, "Feindliche Übernahmen", U.matrix(h, P, S.m.takeover, { fmt: v => v + "×", color: "#9b59b6", corner: "Käufer ↓  übernommen von →", giveLabel: "übernommen", getLabel: "verloren" })) : null,
    S.m.quote ? U.sec(h, "Insolvenzquote: Wer bekam was aus der Pleite?", U.matrix(h, P, S.m.quote, { fmt: U.eur, color: "#b05a3a", corner: "pleite ↓  Gläubiger →" })) : null,
    S.m.forgive ? U.sec(h, "Erlassene Schulden", U.matrix(h, P, S.m.forgive, { fmt: U.eur, color: "#2f9a48", corner: "erlässt ↓  wem →", giveLabel: "erlassen", getLabel: "geschenkt" })) : null,
    S.m.ruin ? U.sec(h, "Wer hat wen in die Pleite getrieben?", U.matrix(h, P, S.m.ruin, { fmt: v => v + "×", color: "#d05050", corner: "Gläubiger ↓  pleite →", giveLabel: "Pleiten", getLabel: "pleite" })) : null);
  const fieldsTab = () => {
    const rent = Object.entries(S.h.rentf || {}).map(([k, v]) => { const [i, o] = k.split(":").map(Number); return { label: D.fieldName(i), sub: " · " + P[o].name, value: v, color: D.fieldColor(i) }; }).sort((a, b) => b.value - a.value).slice(0, 10);
    const land = Object.entries(S.h.land || {}).map(([i, v]) => ({ label: D.fieldName(+i), value: v, color: D.fieldColor(+i) })).sort((a, b) => b.value - a.value).slice(0, 10);
    const cards = Object.entries(S.h.card || {}).map(([id, v]) => ({ label: D.cardText(id), value: v, color: id[0] === "c" ? "#ef8a1f" : "#4b8fd6" })).sort((a, b) => b.value - a.value).slice(0, 6);
    return h("div", null,
      U.sec(h, "Die ertragreichsten Felder (kassierte Miete)", rent.length ? U.bars(h, rent, U.eur) : U.note(h, "Noch keine Miete gezahlt.")),
      U.sec(h, "Am häufigsten betretene Felder", land.length ? U.bars(h, land, v => v + "×") : U.note(h, "Noch niemand gezogen.")),
      cards.length ? U.sec(h, "Am häufigsten gezogene Karten", U.bars(h, cards, v => v + "×")) : null);
  };
  const diceTab = () => h("div", null, U.sec(h, "Würfelverteilung", U.dice(h, S.h.dice)),
    U.sec(h, "Würfeln je Spieler", U.table(h, P, [{ label: "Würfe", vals: cv("rolls") }, { label: "Pasche", vals: cv("doubles"), hi: "max" }, { label: wirt ? "In U-Haft" : "Im Gefängnis", vals: cv("jail") }])));
  const list = [
    { id: "over", name: "Übersicht", build: overview },
    { id: "money", name: "Geld", build: moneyTab },
    { id: "who", name: "Wer zahlt wem", build: whoTab },
    { id: "fields", name: "Felder", build: fieldsTab },
    { id: "dice", name: "Würfel", build: diceTab }
  ];
  if (wirt) list.splice(3, 0, { id: "eco", name: "Steuern & Börse", build: () => {
    const sec = Object.entries(S.h.sector || {}).map(([s, v]) => ({ label: D.sectorName(s), value: v, color: D.sectorColor(s) })).sort((a, b) => b.value - a.value);
    return h("div", null,
      U.sec(h, "Steuern", U.table(h, P, [
        { label: "Steuern gezahlt", vals: cv(OUT + "tax"), fmt: U.eur },
        { label: "davon Gewinnsteuer", vals: cv("ptax"), fmt: U.eur, hi: "max" },
        { label: "Steuererklärungen (Quartal)", vals: cv("ptaxN") },
        { label: "Ehrlich gezahlt", vals: cv("tax:honest") },
        { label: "Mit Steuerberater", vals: cv("tax:advisor") },
        { label: "Getrickst", vals: cv("tax:evade"), hi: "max" },
        { label: "Hinterzogen (Summe)", vals: cv("evadedSum"), fmt: U.eur, hi: "max" },
        { label: "Erwischt", vals: cv("caught"), hi: "max" },
        { label: "Strafen gezahlt", vals: cv(OUT + "fine"), fmt: U.eur },
        { label: "Verjährt (gespart)", vals: cv("expired"), fmt: U.eur, hi: "max" }
      ])),
      U.sec(h, "Börse und Bank", U.table(h, P, [
        { label: "Startdepot angelegt", vals: cv("seedValue"), fmt: U.eur },
        { label: "Aktien gekauft", vals: cv(OUT + "stock"), fmt: U.eur },
        { label: "Aktien verkauft", vals: cv(IN + "stock"), fmt: U.eur },
        { label: "Dividenden", vals: cv(IN + "div"), fmt: U.eur, hi: "max" },
        { label: "Gewinnbeteiligung erhalten", vals: cv(IN + "profit"), fmt: U.eur, hi: "max" },
        { label: "Gewinnbeteiligung gezahlt", vals: cv(OUT + "profit"), fmt: U.eur, hi: "min" },
        { label: "Übernahmen (bezahlt)", vals: cv(OUT + "takeover"), fmt: U.eur },
        { label: "Übernommen (Erlös)", vals: cv(IN + "takeover"), fmt: U.eur },
        { label: "Kredite aufgenommen", vals: cv(IN + "loan"), fmt: U.eur },
        { label: "Kreditzinsen", vals: cv(OUT + "loan"), fmt: U.eur },
        { label: "Kreditkündigungen", vals: cv("loanCallSum"), fmt: U.eur },
        { label: "Guthabenzinsen", vals: cv(IN + "save"), fmt: U.eur },
        { label: "Umsatz der Firmen", vals: cv(IN + "umsatz"), fmt: U.eur, hi: "max" },
        { label: "Energie & Heizung", vals: cv(OUT + "energy"), fmt: U.eur, hi: "min" },
        { label: "Stromverkauf", vals: cv(IN + "energy"), fmt: U.eur },
        { label: "CO₂-Abgabe", vals: cv(OUT + "co2"), fmt: U.eur }
      ])),
      sec.length ? U.sec(h, "Gehandelte Aktien nach Branche (Stück)", U.bars(h, sec)) : null,
      S.h.seedSector ? U.sec(h, "Startdepots nach Branche", U.bars(h, Object.entries(S.h.seedSector).map(([s, v]) => ({ label: D.sectorName(s), value: v, color: D.sectorColor(s) })).sort((a, b) => b.value - a.value), U.eur)) : null);
  } });
  return U.tabs(h, list, start);
}
