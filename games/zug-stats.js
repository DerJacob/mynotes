// =====================================================================
// Statistik für Zug um Zug: Strecken, Karten, Aufträge, Tunnel, Bahnhöfe,
// Punkte nach Art und Punkteverlauf.
// =====================================================================
import { ensure, add, flow, hist, best, point } from "./stats.js?v=1";

export function pre(G) { return { turn: G.turn, score: G.players.map(P => P.score) }; }
/** H = { route(G, id) → { len, color, label } } */
export function tally(G, a, before, H) {
  const S = ensure(G);
  if (!S.tl.x.length) point(S, 0, before.score);
  for (const e of G.fx || []) {
    switch (e.k) {
      case "claim": {
        const r = H.route(G, e.route);
        add(S, e.p, "routes"); add(S, e.p, "routePts", e.pts); add(S, e.p, "cars", r.len);
        add(S, e.p, "len:" + r.len); hist(S, "len", r.len); hist(S, "rcolor", r.color);
        if (e.tunnel) add(S, e.p, "tunnelRoutes");
        if (e.ferry) add(S, e.p, "ferryRoutes");
        best(S, "route", r.len * 100 + e.pts, { p: e.p, len: r.len, pts: e.pts, label: r.label });
        break;
      }
      case "draw":
        add(S, e.p, "cards"); add(S, e.p, e.from === "face" ? "face" : "blind");
        if (e.c === "loco") add(S, e.p, e.from === "face" ? "locoFace" : "locoBlind");
        hist(S, "drawn", e.c);
        break;
      case "ticketdraw": add(S, e.p, "ticketDraws"); break;
      case "keep": add(S, e.p, "kept", e.n); add(S, e.p, "returned", e.back || 0); break;
      case "ticketdone": add(S, e.p, "doneLive"); break;
      case "tunnel": add(S, e.p, "tunnelTries"); add(S, e.p, "tunnelExtra", e.extra || 0); break;
      case "tunnelno": add(S, e.p, "tunnelFail"); break;
      case "station": add(S, e.p, "stationsBuilt"); break;
      case "pax": add(S, e.p, "pax"); break;
      case "final": {
        const X = S.x.final || (S.x.final = {});
        X[e.p] = { routes: e.routes, plus: e.plus, minus: e.minus, express: e.express, stations: e.stations, globe: e.globe, tour: e.tour, pax: e.pax, longest: e.longest,
          done: (e.done || []).filter(Boolean).length, fail: (e.done || []).filter(d => !d).length };
        for (const id of e.borrowed || []) { const o = G.owner[id]; if (o != null) flow(S, "borrow", o, e.p, 1); }
        best(S, "longest", e.longest || 0, { p: e.p });
        break;
      }
    }
  }
  if (G.turn !== before.turn || G.phase === "over") point(S, G.phase === "over" ? G.turn : before.turn, G.players.map(P => P.score));
}

// ---------------------------------------------------------------------
// Anzeige. D = { COLOR_NAME, CARD_HEX } · view = { players, stats, winners, score[] }
// ---------------------------------------------------------------------
export function render(h, U, view, D, start) {
  const P = view.players, S = view.stats, C = S.c, FX = S.x.final || {};
  const cv = k => C.map(c => c[k] || 0);
  const fin = k => P.map((_, p) => (FX[p] && FX[p][k]) || 0);
  const lead = k => U.leader(S, k);
  const r = S.top.route, lg = S.top.longest;
  const locos = U.leader(S, null, c => (c.locoFace || 0) + (c.locoBlind || 0));
  const tickets = Object.keys(FX).length ? (() => { let b = null; P.forEach((_, p) => { const d = FX[p] ? FX[p].done : 0; if (d && (!b || d > b.v)) b = { p, v: d }; }); return b; })() : lead("doneLive");
  const recs = [
    r ? { icon: "🚂", title: "Längste gebaute Strecke", value: r.len + " Waggons (+" + r.pts + ")", p: r.p, sub: r.label } : null,
    lg && lg.v ? { icon: "🛤️", title: "Längster Zug", value: lg.v + " Waggons am Stück", p: lg.p } : null,
    lead("routes") ? { icon: "🏗️", title: "Meiste Strecken", value: String(lead("routes").v), p: lead("routes").p } : null,
    tickets ? { icon: "🎫", title: "Meiste erfüllte Aufträge", value: String(tickets.v), p: tickets.p } : null,
    locos ? { icon: "🌈", title: "Lok-Glück", value: locos.v + " Lokomotiven gezogen", p: locos.p } : null,
    lead("tunnelExtra") ? { icon: "⛰️", title: "Tunnel-Pech", value: lead("tunnelExtra").v + " Zusatzkarten", p: lead("tunnelExtra").p } : null
  ];
  const hasFinal = Object.keys(FX).length > 0;
  const overview = () => h("div", null, U.records(h, P, recs),
    U.sec(h, "Kennzahlen", U.table(h, P, [
      view.score ? { label: hasFinal ? "Punkte" : "Punkte (Strecken)", vals: view.score, hi: "max" } : null,
      { label: "Strecken gebaut", vals: cv("routes"), hi: "max" },
      { label: "Waggons verbaut", vals: cv("cars"), hi: "max" },
      hasFinal ? { label: "Aufträge erfüllt", vals: fin("done"), hi: "max" } : { label: "Aufträge erfüllt (bisher)", vals: cv("doneLive"), hi: "max" },
      hasFinal ? { label: "Aufträge verfehlt", vals: fin("fail"), hi: "min" } : null,
      { label: "Aufträge genommen", vals: cv("kept") },
      { label: "Karten gezogen", vals: cv("cards") },
      { label: "davon offen", vals: cv("face") }, { label: "davon verdeckt", vals: cv("blind") },
      { label: "Lokomotiven offen", vals: cv("locoFace") }, { label: "Lokomotiven verdeckt", vals: cv("locoBlind") },
      { label: "Tunnel versucht", vals: cv("tunnelTries") }, { label: "Tunnel abgebrochen", vals: cv("tunnelFail") },
      { label: "Bahnhöfe", vals: cv("stationsBuilt") }, { label: "Fahrgäste", vals: cv("pax") },
      hasFinal ? { label: "Längster Zug (Waggons)", vals: fin("longest"), hi: "max" } : null
    ])));
  const ptsTab = () => {
    if (!hasFinal) return h("div", null, U.note(h, "Die Aufschlüsselung mit Aufträgen und Boni gibt es nach der Schlusswertung. Bisher zählen nur die Strecken."),
      U.sec(h, "Streckenpunkte", U.bars(h, P.map((Q, p) => ({ label: Q.name, value: C[p].routePts || 0, color: Q.color })), v => v + " P.")));
    const cats = [["routes", "Strecken", "#c0504d"], ["plus", "Erfüllte Aufträge", "#2f9a48"], ["express", "Längster Zug", "#e0a030"], ["globe", "Globetrotter", "#5b7fbf"], ["tour", "Grand Tour", "#8a5fd0"], ["stations", "Bahnhöfe", "#7a7a7a"], ["pax", "Fahrgäste", "#d48ad0"]];
    const data = P.map((_, p) => Object.fromEntries(cats.map(([k]) => [k, (FX[p] && FX[p][k]) || 0])));
    return h("div", null,
      U.sec(h, "Punkte nach Art", U.stack(h, P, cats.map(([k, name, color]) => ({ k, name, color })), data, v => v + " P.")),
      U.sec(h, "Abzüge", U.table(h, P, [{ label: "Verfehlte Aufträge", vals: fin("minus").map(v => -v), fmt: v => v ? "−" + Math.abs(v) : "0" }])));
  };
  const routeTab = () => {
    const lens = Object.entries(S.h.len || {}).map(([l, v]) => ({ label: l + (l === "1" ? " Waggon" : " Waggons"), value: v })).sort((a, b) => +a.label.split(" ")[0] - +b.label.split(" ")[0]);
    const drawn = Object.entries(S.h.drawn || {}).map(([c, v]) => ({ label: D.COLOR_NAME[c] || c, value: v, color: D.CARD_HEX[c] || "#888" })).sort((a, b) => b.value - a.value);
    const maxLen = Math.max(0, ...Object.keys(S.h.len || {}).map(Number));
    return h("div", null,
      U.sec(h, "Gebaute Strecken nach Länge (alle)", lens.length ? U.bars(h, lens, v => v + "×") : U.note(h, "Noch keine Strecke gebaut.")),
      maxLen ? U.sec(h, "Strecken je Spieler nach Länge", U.table(h, P, Array.from({ length: maxLen }, (_, k) => ({ label: (k + 1) + "er", vals: cv("len:" + (k + 1)) })))) : null,
      drawn.length ? U.sec(h, "Gezogene Karten nach Farbe", U.bars(h, drawn, v => v + "×")) : null);
  };
  const list = [
    { id: "over", name: "Übersicht", build: overview },
    { id: "pts", name: "Punkte", build: ptsTab },
    { id: "routes", name: "Strecken & Karten", build: routeTab }
  ];
  if (S.m.borrow) list.push({ id: "who", name: "Bahnhöfe", build: () => U.sec(h, "Wer fuhr über wessen Strecken? (Bahnhöfe)", U.matrix(h, P, S.m.borrow, { fmt: v => v + "×", corner: "Besitzer ↓  genutzt von →", giveLabel: "verliehen", getLabel: "geliehen" }), U.perPlayerFlows(h, P, S.m.borrow, v => v + " Strecken", ["lieh am meisten an", "nutzte am meisten von"])) });
  list.push({ id: "line", name: "Verlauf", build: () => U.sec(h, "Punkte im Verlauf", U.line(h, P, S.tl, { xname: "Zug", winners: view.winners })) });
  return U.tabs(h, list, start);
}
