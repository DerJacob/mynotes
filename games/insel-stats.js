// =====================================================================
// Statistik für Inselsiedler: Rohstoffe, Handel, Räuber, Würfel, Punkteverlauf.
// =====================================================================
import { ensure, add, flow, hist, best, point, sumRes } from "./stats.js?v=1";

const RES = ["wood", "brick", "sheep", "wheat", "ore"];
export function pre(G) { return { round: G.round, cur: G.cur }; }
/** H = { vp(G,p), hexOwners(G,hex) → [p], hexLabel(G,hex) } */
export function tally(G, a, before, H) {
  const S = ensure(G), X = S.x;
  for (const e of G.fx || []) {
    switch (e.k) {
      case "roll": hist(S, "dice", e.sum); add(S, G.cur, "rolls"); if (e.sum === 7) add(S, G.cur, "sevens"); break;
      case "gain":
        add(S, e.p, "gained", e.n); add(S, e.p, "r:" + e.r, e.n);
        if (e.hex != null) {
          add(S, e.p, "prod", e.n); add(S, e.p, "prod:" + e.r, e.n);
          hist(S, "hex", e.hex, e.n);
          if (!X.hexName) X.hexName = {};
          if (!X.hexName[e.hex]) X.hexName[e.hex] = H.hexLabel(G, e.hex);
        }
        break;
      case "blocked":
        add(S, e.p, "blocked", e.n);
        if (X.robberBy != null) flow(S, "block", X.robberBy, e.p, e.n);
        break;
      case "steal":
        flow(S, "steal", e.from, e.to, 1); flow(S, "res", e.from, e.to, 1);
        add(S, e.to, "stole"); add(S, e.from, "robbed"); hist(S, "stolen", e.r);
        break;
      case "take":
        flow(S, "mono", e.from, e.to, e.n); flow(S, "res", e.from, e.to, e.n);
        add(S, e.to, "monoGot", e.n); add(S, e.from, "monoLost", e.n);
        break;
      case "discard": add(S, e.p, "discarded", sumRes(e.res)); add(S, e.p, "discards"); break;
      case "pay": {
        const n = sumRes(e.cost); add(S, e.p, "spent", n);
        for (const r of RES) if (e.cost[r]) add(S, e.p, "spent:" + r, e.cost[r]);
        break;
      }
      case "build": add(S, e.p, "b:" + e.what); break;
      case "dev": add(S, e.p, "devBought"); break;
      case "play": add(S, e.p, "devPlayed"); add(S, e.p, "dev:" + e.card); break;
      case "robber":
        add(S, G.cur, "robberMoves"); X.robberBy = G.cur;
        for (const q of H.hexOwners(G, e.to)) flow(S, "target", G.cur, q, 1);
        break;
      case "pirate": add(S, G.cur, "pirateMoves"); break;
      case "bank": add(S, e.p, "bankTrades"); add(S, e.p, "bankGave", e.n); add(S, e.p, "gained", 1); add(S, e.p, "r:" + e.get, 1); break;
      case "trade": {
        const g = sumRes(e.give), t = sumRes(e.get);
        flow(S, "trade", e.a, e.b, g); flow(S, "trade", e.b, e.a, t);
        flow(S, "res", e.a, e.b, g); flow(S, "res", e.b, e.a, t);
        add(S, e.a, "trades"); add(S, e.b, "trades");
        break;
      }
      case "offer": add(S, e.from, "offers"); break;
      case "longest": if (e.p != null) add(S, e.p, "longestGot"); break;
      case "army": add(S, e.p, "armyGot"); break;
      case "island": add(S, e.p, "islands"); break;
      case "capture": add(S, e.p, "captures"); break;
    }
  }
  if (!S.tl.x.length && G.round >= 1) point(S, 0, G.players.map((_, p) => H.vp(G, p)));
  if ((G.round !== before.round && G.round >= 1) || G.phase === "over") point(S, G.phase === "over" ? Math.max(1, G.round) : G.round, G.players.map((_, p) => H.vp(G, p)));
  const most = Math.max(0, ...G.players.map((_, p) => S.c[p].prod || 0));
  if (most) best(S, "prod", most, { p: G.players.findIndex((_, p) => (S.c[p].prod || 0) === most) });
}

// ---------------------------------------------------------------------
// Anzeige. D = { RES_NAME, RES_ICON, RES_COLOR, DEV_NAME }
// view = { players, stats, winners, vp[] }
// ---------------------------------------------------------------------
export function render(h, U, view, D, start) {
  const P = view.players, S = view.stats, C = S.c;
  const cv = k => C.map(c => c[k] || 0);
  const resCats = RES.map(r => ({ k: r, name: D.RES_NAME[r], color: D.RES_COLOR[r] }));
  const colSum = (M) => M ? P.map((_, j) => M.reduce((s, r) => s + r[j], 0)) : P.map(() => 0);
  const rowSum = (M) => M ? M.map(r => r.reduce((s, v) => s + v, 0)) : P.map(() => 0);
  const lead = k => U.leader(S, k);
  const pech = U.leader(S, null, c => (c.robbed || 0) + (c.blocked || 0) + (c.monoLost || 0));
  const diceH = S.h.dice || {};
  const lucky = Object.entries(diceH).filter(([s]) => s !== "7").map(([s, v]) => ({ s, d: v - Object.values(diceH).reduce((a, b) => a + b, 0) * (6 - Math.abs(7 - s)) / 36 })).sort((a, b) => b.d - a.d)[0];
  const hexTop = Object.entries(S.h.hex || {}).sort((a, b) => b[1] - a[1])[0];
  const recs = [
    lead("prod") ? { icon: "🌾", title: "Größte Ernte", value: lead("prod").v + " Karten", p: lead("prod").p, sub: "durch Würfeln" } : null,
    lead("stole") ? { icon: "🦹", title: "Räuberkönig", value: lead("stole").v + "× geraubt", p: lead("stole").p } : null,
    pech ? { icon: "😿", title: "Pechvogel", value: pech.v + " Karten verloren", p: pech.p, sub: "geraubt, blockiert, Monopol" } : null,
    lead("trades") ? { icon: "🤝", title: "Handelsprofi", value: lead("trades").v + " Tauschgeschäfte", p: lead("trades").p } : null,
    lead("discarded") ? { icon: "🗑️", title: "Musste am meisten abwerfen", value: lead("discarded").v + " Karten", p: lead("discarded").p } : null,
    lead("dev:knight") ? { icon: "⚔️", title: "Meiste Ritter", value: String(lead("dev:knight").v), p: lead("dev:knight").p } : null,
    hexTop ? { icon: "⭐", title: "Ertragreichstes Feld", value: hexTop[1] + " Karten", sub: (S.x.hexName && S.x.hexName[hexTop[0]]) || "Feld" } : null,
    lucky && lucky.d > 0.5 ? { icon: "🍀", title: "Glückszahl dieser Partie", value: String(lucky.s), sub: "fiel " + Math.round(lucky.d) + "-mal öfter, als im Schnitt zu erwarten war" } : null
  ];
  const resIn = rowSum(S.m.res), resGot = colSum(S.m.res);
  const overview = () => h("div", null, U.records(h, P, recs),
    U.sec(h, "Kennzahlen", U.table(h, P, [
      view.vp ? { label: "Siegpunkte", vals: view.vp, hi: "max" } : null,
      { label: "Rohstoffe durch Würfeln", vals: cv("prod"), hi: "max" },
      { label: "Rohstoffe insgesamt erhalten", vals: cv("gained"), hint: "auch Bank, Gold, Erfindung" },
      { label: "Von Mitspielern bekommen", vals: resGot, hi: "max", hint: "Handel, Räuber, Monopol" },
      { label: "An Mitspieler abgegeben", vals: resIn },
      { label: "Geraubt (Karten)", vals: cv("stole"), hi: "max" },
      { label: "Beraubt worden", vals: cv("robbed"), hi: "max" },
      { label: "Durch den Räuber entgangen", vals: cv("blocked") },
      { label: "Abgeworfen bei 7", vals: cv("discarded") },
      { label: "Fürs Bauen ausgegeben", vals: cv("spent"), hi: "max" },
      { label: "Bank- und Hafentausch", vals: cv("bankTrades") },
      { label: "Straßen", vals: cv("b:road") }, { label: "Schiffe", vals: cv("b:ship") },
      { label: "Siedlungen", vals: cv("b:settlement") }, { label: "Städte", vals: cv("b:city") },
      { label: "Entwicklungskarten gekauft", vals: cv("devBought") },
      { label: "Ritter ausgespielt", vals: cv("dev:knight") },
      { label: "7 gewürfelt", vals: cv("sevens") }
    ])));
  const resTab = () => {
    const prod = C.map(c => Object.fromEntries(RES.map(r => [r, c["prod:" + r] || 0])));
    const got = C.map(c => Object.fromEntries(RES.map(r => [r, c["r:" + r] || 0])));
    const spent = C.map(c => Object.fromEntries(RES.map(r => [r, c["spent:" + r] || 0])));
    const hexes = Object.entries(S.h.hex || {}).map(([i, v]) => ({ label: (S.x.hexName && S.x.hexName[i]) || "Feld " + i, value: v })).sort((a, b) => b.value - a.value).slice(0, 8);
    return h("div", null,
      U.sec(h, "Durch Würfeln erhalten", U.stack(h, P, resCats, prod)),
      U.sec(h, "Insgesamt erhalten (auch Bank, Gold, Karten)", U.stack(h, P, resCats, got)),
      U.sec(h, "Fürs Bauen ausgegeben", U.stack(h, P, resCats, spent)),
      hexes.length ? U.sec(h, "Die ertragreichsten Landfelder", U.bars(h, hexes, v => v + " Karten")) : null);
  };
  const whoTab = () => h("div", null,
    U.sec(h, "Wer gibt wem Rohstoffe? (Handel, Räuber, Monopol)", U.matrix(h, P, S.m.res, { fmt: v => v + "", empty: "Zwischen den Spielern sind noch keine Rohstoffe gewandert." }),
      U.perPlayerFlows(h, P, S.m.res, v => v + " Karten", ["gab am meisten an", "bekam am meisten von"])),
    S.m.trade ? U.sec(h, "Nur Tauschhandel", U.matrix(h, P, S.m.trade, { color: "#2f9a48" })) : null,
    S.m.mono ? U.sec(h, "Monopol-Karten", U.matrix(h, P, S.m.mono, { color: "#8a5fd0", corner: "musste geben ↓  an →" })) : null);
  const robTab = () => h("div", null,
    U.sec(h, "Räuber und Pirat", U.table(h, P, [
      { label: "Räuber versetzt", vals: cv("robberMoves"), hi: "max" },
      { label: "Pirat versetzt", vals: cv("pirateMoves") },
      { label: "Karten geraubt", vals: cv("stole"), hi: "max" },
      { label: "Beraubt worden", vals: cv("robbed"), hi: "max" },
      { label: "Durch Räuber entgangen", vals: cv("blocked"), hint: "Rohstoffe, die wegen des Räubers ausfielen" },
      { label: "Durch Monopol verloren", vals: cv("monoLost") }
    ])),
    U.sec(h, "Wer raubt wen? (Karten)", U.matrix(h, P, S.m.steal, { color: "#d05050", corner: "Opfer ↓  Räuber →", fmt: v => v + "×", giveLabel: "beraubt", getLabel: "geraubt", empty: "Noch niemand wurde beraubt." })),
    S.m.block ? U.sec(h, "Wessen Räuber kostete wen Rohstoffe?", U.matrix(h, P, S.m.block, { color: "#a06030", corner: "Räuber von ↓  traf →", giveLabel: "verursacht", getLabel: "entgangen" })) : null,
    S.m.target ? U.sec(h, "Wer stellt den Räuber zu wem?", U.matrix(h, P, S.m.target, { color: "#7a5a9a", fmt: v => v + "×", corner: "stellt ↓  zu →", giveLabel: "gesamt", getLabel: "getroffen" })) : null);
  return U.tabs(h, [
    { id: "over", name: "Übersicht", build: overview },
    { id: "res", name: "Rohstoffe", build: resTab },
    { id: "who", name: "Wer gibt wem", build: whoTab },
    { id: "rob", name: "Räuber", build: robTab },
    { id: "dice", name: "Würfel", build: () => U.sec(h, "Würfelverteilung", U.dice(h, S.h.dice)) },
    { id: "line", name: "Verlauf", build: () => U.sec(h, "Siegpunkte im Verlauf", U.line(h, P, S.tl, { xname: "Runde", winners: view.winners })) }
  ], start);
}
