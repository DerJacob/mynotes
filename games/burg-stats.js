// =====================================================================
// Statistik für Burgen & Wege: Punkte nach Art, Wertungen, Figuren,
// wer wem Punkte verschafft hat, Punkteverlauf.
// =====================================================================
import { ensure, add, flow, hist, best, point } from "./stats.js?v=1";

export function pre(G) { return { score: G.players.map(P => P.score), cat: G.players.map(P => ({ ...P.cat })), turn: G.turn, cur: G.cur }; }
export function tally(G, a, before) {
  const S = ensure(G);
  if (!S.tl.x.length) point(S, 0, before.score);
  G.players.forEach((P, p) => {
    for (const [k, v] of Object.entries(P.cat)) { const d = v - (before.cat[p][k] || 0); if (d) add(S, p, "pts:" + k, d); }
    const d = P.score - before.score[p];
    if (d > 0 && G.phase !== "over" && p === before.cur) best(S, "turnPts", d, { p });
  });
  for (const e of G.fx || []) {
    switch (e.k) {
      case "place": add(S, e.p, "tiles"); break;
      case "meeple": add(S, e.p, "meeples"); add(S, e.p, "m:" + e.t); break;
      case "score": {
        const each = e.each || [];
        for (const [p, pts] of each) {
          if (!pts) continue;
          add(S, p, (e.final ? "final:" : "done:") + e.kind); add(S, p, "scored");
          hist(S, "kind", e.kind, pts);
          best(S, "feature", pts, { p, kind: e.kind, final: !!e.final, tiles: (e.tiles || []).length });
          if (!e.final && before.cur !== p) flow(S, "helped", before.cur, p, pts);
        }
        if (each.filter(x => x[1]).length > 1) for (const [p] of each) for (const [q] of each) if (p !== q) flow(S, "shared", p, q, 1);
        if (e.kind === "city" && e.tiles) best(S, "bigCity", e.tiles.length, { p: e.win && e.win[0] });
        if (e.kind === "road" && e.tiles) best(S, "bigRoad", e.tiles.length, { p: e.win && e.win[0] });
        break;
      }
      case "rob": flow(S, "rob", e.from, e.p, e.pts); add(S, e.p, "robPts", e.pts); break;
      case "return": for (const m of e.list || []) if (m && m.p != null) add(S, m.p, "back"); break;
      case "goods": add(S, e.p, "goods", Object.values(e.goods || {}).reduce((s, v) => s + v, 0)); break;
      case "goldtake": add(S, e.p, "gold"); break;
      case "msg": add(S, e.p, "msgs"); break;
      case "bonus": add(S, e.p, "bonusTurns"); break;
      case "builder": add(S, e.p, "builderTrig"); break;
      case "discard": add(S, before.cur, "discardTiles"); break;
    }
  }
  if (G.turn !== before.turn || G.phase === "over") point(S, G.phase === "over" ? G.turn : before.turn, G.players.map(P => P.score));
}

// ---------------------------------------------------------------------
// Anzeige. D = { KIND_ICON, FIG_NAME }  · view = { players, stats, winners, score[] }
// ---------------------------------------------------------------------
const CATS = [["city", "Städte", "#c0504d"], ["road", "Straßen", "#b9a37a"], ["mon", "Klöster & Gärten", "#8a6d3b"], ["field", "Wiesen", "#6aa84f"], ["goods", "Waren", "#a64d79"], ["gold", "Gold", "#e0b030"], ["extra", "Depeschen, Räuber & Co.", "#5b7fbf"]];
const KIND = { city: "Stadt", road: "Straße", mon: "Kloster", garden: "Garten", field: "Wiese" };
export function render(h, U, view, D, start) {
  const P = view.players, S = view.stats, C = S.c;
  const cv = k => C.map(c => c[k] || 0);
  const sumPre = (p, pre) => Object.entries(C[p]).filter(([k]) => k.startsWith(pre)).reduce((s, [, v]) => s + v, 0);
  const lead = k => U.leader(S, k);
  const f = S.top.feature, tp = S.top.turnPts, bc = S.top.bigCity, br = S.top.bigRoad;
  const help = S.m.helped ? (() => { let b = null; S.m.helped.forEach((r, i) => r.forEach((v, j) => { if (v && (!b || v > b.v)) b = { i, j, v }; })); return b; })() : null;
  const recs = [
    f ? { icon: "🏆", title: "Größte Wertung", value: f.v + " Punkte", p: f.p, sub: (KIND[f.kind] || f.kind) + (f.final ? " (Schlusswertung)" : "") } : null,
    tp ? { icon: "⚡", title: "Bester Zug", value: "+" + tp.v + " Punkte", p: tp.p } : null,
    bc && bc.v > 2 ? { icon: "🏰", title: "Größte Stadt", value: bc.v + " Plättchen", p: bc.p } : null,
    br && br.v > 2 ? { icon: "🛤️", title: "Längste Straße", value: br.v + " Plättchen", p: br.p } : null,
    lead("meeples") ? { icon: "♟️", title: "Setzte die meisten Figuren", value: String(lead("meeples").v), p: lead("meeples").p } : null,
    help ? { icon: "🎁", title: "Größtes Geschenk", value: help.v + " Punkte", p: help.i, sub: "schloss Bauwerke von " + P[help.j].name + " ab" } : null
  ];
  const catData = C.map(c => Object.fromEntries(CATS.map(([k]) => [k, (c["pts:" + k] || 0) + (k === "mon" ? c["pts:garden"] || 0 : 0)])));
  const overview = () => h("div", null, U.records(h, P, recs),
    U.sec(h, "Kennzahlen", U.table(h, P, [
      view.score ? { label: "Punkte", vals: view.score, hi: "max" } : null,
      { label: "Plättchen gelegt", vals: cv("tiles") },
      { label: "Figuren eingesetzt", vals: cv("meeples"), hi: "max" },
      { label: "Gewertet (im Spiel)", vals: P.map((_, p) => sumPre(p, "done:")), hi: "max" },
      { label: "Städte abgeschlossen", vals: cv("done:city") }, { label: "Straßen abgeschlossen", vals: cv("done:road") },
      { label: "Klöster abgeschlossen", vals: cv("done:mon") },
      { label: "In der Schlusswertung", vals: P.map((_, p) => sumPre(p, "final:")) },
      { label: "Punkte für andere erspielt", vals: S.m.helped ? S.m.helped.map(r => r.reduce((s, v) => s + v, 0)) : P.map(() => 0), hint: "fremde Bauwerke abgeschlossen" },
      { label: "Gemeinsame Wertungen", vals: S.m.shared ? S.m.shared.map(r => r.reduce((s, v) => s + v, 0)) : P.map(() => 0) },
      { label: "Waren gesammelt", vals: cv("goods") }, { label: "Gold genommen", vals: cv("gold") },
      { label: "Depeschen", vals: cv("msgs") }, { label: "Extrazüge (Baumeister)", vals: cv("bonusTurns") }
    ])));
  const ptsTab = () => {
    const kinds = Object.entries(S.h.kind || {}).map(([k, v]) => ({ label: KIND[k] || k, value: v, icon: D.KIND_ICON[k] || "" })).sort((a, b) => b.value - a.value);
    return h("div", null,
      U.sec(h, "Punkte nach Art", U.stack(h, P, CATS.map(([k, name, color]) => ({ k, name, color })), catData)),
      kinds.length ? U.sec(h, "Welche Bauwerke brachten am meisten? (alle Spieler)", U.bars(h, kinds, v => v + " P.")) : null);
  };
  const whoTab = () => h("div", null,
    U.sec(h, "Wer schloss wessen Bauwerke ab? (Punkte, die andere bekamen)", U.matrix(h, P, S.m.helped, { fmt: v => v + " P.", corner: "legte ↓  Punkte für →", giveLabel: "verschenkt", getLabel: "bekommen", empty: "Bisher hat niemand fremde Bauwerke abgeschlossen." }),
      U.perPlayerFlows(h, P, S.m.helped, v => v + " P.", ["half am meisten", "profitierte am meisten von"])),
    S.m.shared ? U.sec(h, "Geteilte Wertungen (gleich viele Figuren)", U.matrix(h, P, S.m.shared, { fmt: v => v + "×", color: "#5b7fbf", corner: "mit ↓  und →", giveLabel: "gesamt", getLabel: "gesamt" })) : null,
    S.m.rob ? U.sec(h, "Räuber: wer bekam Punkte von wem?", U.matrix(h, P, S.m.rob, { fmt: v => v + " P.", color: "#d05050", corner: "wertete ↓  Räuber von →" })) : null);
  const figTab = () => {
    const figs = Object.keys(D.FIG_NAME).filter(t => C.some(c => c["m:" + t]));
    return h("div", null, U.sec(h, "Eingesetzte Figuren", U.table(h, P, [
      ...figs.map(t => ({ label: D.FIG_NAME[t], vals: cv("m:" + t) })),
      { label: "Zurückgekommen", vals: cv("back") }
    ])));
  };
  return U.tabs(h, [
    { id: "over", name: "Übersicht", build: overview },
    { id: "pts", name: "Punkte", build: ptsTab },
    { id: "who", name: "Wer hilft wem", build: whoTab },
    { id: "fig", name: "Figuren", build: figTab },
    { id: "line", name: "Verlauf", build: () => U.sec(h, "Punkte im Verlauf", U.line(h, P, S.tl, { xname: "Zug", winners: view.winners })) }
  ], start);
}
