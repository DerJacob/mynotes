// =====================================================================
// Statistik für die Brettspiele – Anzeige (Fenster, Tabellen, Balken, Kurven).
// Alle Bausteine bekommen h (DOM-Helfer der App) und die Spielerliste
// players = [{ name, color, bot }].
// =====================================================================
const SVGNS = "http://www.w3.org/2000/svg";
const nf = new Intl.NumberFormat("de-DE");
export const num = v => nf.format(Math.round(v || 0));
export const eur = v => nf.format(Math.round(v || 0)) + " €";
const sv = (tag, attrs, ...kids) => {
  const el = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs || {})) if (v != null) el.setAttribute(k, String(v));
  for (const k of kids) if (k != null) el.append(k);
  return el;
};
const dot = (h, P) => h("i", { class: "st-dot", style: { background: P.color } });
const who = (h, P) => h("span", { class: "st-who" }, dot(h, P), P.name);

/** Fenster über dem ganzen Spiel. build(body) füllt den Inhalt. Liefert close(). */
export function openOverlay(h, host, title, build, onClose) {
  const body = h("div", { class: "st-body" });
  let closed = false;
  const close = () => {
    if (closed) return; closed = true;
    document.removeEventListener("keydown", onKey, true);
    ov.remove(); onClose && onClose();
  };
  const onKey = e => { if (e.key === "Escape") { e.stopPropagation(); e.preventDefault(); close(); } };
  const ov = h("div", { class: "st-ov", onclick: e => { if (e.target === ov) close(); } },
    h("div", { class: "st-box", role: "dialog", "aria-label": title },
      h("div", { class: "st-head" }, h("h3", null, title), h("button", { class: "is-x", type: "button", title: "Schließen", onclick: close }, "✕")),
      body));
  host.appendChild(ov);
  document.addEventListener("keydown", onKey, true);
  build(body);
  return close;
}
/** Reiter: list = [{ id, name, build: () => Element }] */
export function tabs(h, list, start) {
  const bar = h("div", { class: "st-tabs" }), area = h("div", { class: "st-tabarea" });
  let cur = list.some(t => t.id === start) ? start : list[0].id;
  const draw = () => {
    bar.textContent = "";
    for (const t of list) bar.appendChild(h("button", { class: "st-tab" + (t.id === cur ? " on" : ""), type: "button", onclick: () => { cur = t.id; tabs.last = cur; draw(); } }, t.name));
    area.textContent = "";
    try { area.appendChild(list.find(t => t.id === cur).build()); }
    catch (e) { console.warn(e); area.appendChild(h("p", { class: "is-muted" }, "Diese Auswertung ist gerade nicht verfügbar.")); }
  };
  draw();
  return h("div", { class: "st-tabwrap" }, bar, area);
}
export const sec = (h, title, ...kids) => h("section", { class: "st-sec" }, title ? h("h4", null, title) : null, ...kids);
export const note = (h, text) => h("p", { class: "st-note" }, text);

/** Kennzahlen-Tabelle: rows = [{ label, vals: [je Spieler], fmt, hi: "max"|"min", hint }] */
export function table(h, players, rows) {
  const head = h("tr", null, h("th", null, ""), players.map(P => h("th", null, who(h, P))));
  const body = rows.filter(r => r && r.vals.some(v => v)).map(r => {
    const f = r.fmt || num, vals = r.vals.map(v => v || 0);
    const target = r.hi === "min" ? Math.min(...vals) : Math.max(...vals);
    const lead = r.hi && vals.filter(v => v === target).length < vals.length && target !== 0;
    return h("tr", null, h("td", { title: r.hint || "" }, r.label, r.hint ? h("small", null, r.hint) : null),
      vals.map(v => h("td", { class: lead && v === target ? "st-lead" : "" }, f(v))));
  });
  if (!body.length) return note(h, "Noch keine Daten – die Statistik füllt sich im Laufe des Spiels.");
  return h("div", { class: "st-tablewrap" }, h("table", { class: "st-table" }, h("thead", null, head), h("tbody", null, body)));
}
/** Gestapelte Balken je Spieler. cats = [{ k, name, color }], data[p][k] = Wert */
export function stack(h, players, cats, data, fmt = num) {
  const totals = players.map((_, p) => cats.reduce((s, c) => s + Math.max(0, data[p][c.k] || 0), 0));
  const max = Math.max(1, ...totals);
  const used = cats.filter(c => players.some((_, p) => (data[p][c.k] || 0) > 0));
  return h("div", { class: "st-stack" },
    players.map((P, p) => h("div", { class: "st-srow" },
      who(h, P),
      h("div", { class: "st-sbar" }, h("div", { class: "st-sfill", style: { width: (totals[p] / max * 100).toFixed(2) + "%" } },
        used.map(c => { const v = Math.max(0, data[p][c.k] || 0); return v ? h("span", { style: { flexGrow: String(v), background: c.color }, title: c.name + ": " + fmt(v) }) : null; }))),
      h("b", null, fmt(totals[p])))),
    h("div", { class: "st-legend" }, used.map(c => h("span", null, h("i", { style: { background: c.color } }), c.name))));
}
/** Rangliste mit Balken: items = [{ label, value, color, sub }] */
export function bars(h, items, fmt = num) {
  const max = Math.max(1, ...items.map(i => i.value));
  return h("div", { class: "st-bars" }, items.map(i => h("div", { class: "st-brow" },
    h("span", { class: "st-blabel" }, i.icon ? i.icon + " " : "", i.label, i.sub ? h("small", null, i.sub) : null),
    h("div", { class: "st-bbar" }, h("span", { style: { width: (i.value / max * 100).toFixed(2) + "%", background: i.color || "var(--accent)" } })),
    h("b", null, fmt(i.value)))));
}
/** Wer an wen: M[von][an]. Liefert Tabelle und die größten Ströme in Worten */
export function matrix(h, players, M, opt = {}) {
  const fmt = opt.fmt || num, n = players.length;
  if (!M || !M.some(r => r.some(v => v))) return note(h, opt.empty || "Noch nichts geflossen.");
  let max = 0; for (const r of M) for (const v of r) max = Math.max(max, v);
  const rowSum = M.map(r => r.reduce((s, v) => s + v, 0)), colSum = players.map((_, j) => M.reduce((s, r) => s + r[j], 0));
  const head = h("tr", null, h("th", { class: "st-corner" }, opt.corner || "von ↓  an →"), players.map(P => h("th", null, who(h, P))), h("th", null, opt.giveLabel || "gegeben"));
  const rows = M.map((r, i) => h("tr", null, h("th", null, who(h, players[i])),
    r.map((v, j) => i === j ? h("td", { class: "st-diag" }, "–") : h("td", { style: v ? { background: "color-mix(in srgb, " + (opt.color || "#e0a030") + " " + Math.round(12 + v / max * 58) + "%, transparent)" } : null }, v ? fmt(v) : "·")),
    h("td", { class: "st-sum" }, fmt(rowSum[i]))));
  const foot = h("tr", null, h("th", null, opt.getLabel || "erhalten"), colSum.map(v => h("td", { class: "st-sum" }, fmt(v))), h("td", null, ""));
  const flows = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (i !== j && M[i][j]) flows.push({ i, j, v: M[i][j] });
  flows.sort((a, b) => b.v - a.v);
  const top = flows.slice(0, 3).map(f => h("li", null, who(h, players[f.i]), " → ", who(h, players[f.j]), ": ", h("b", null, fmt(f.v)),
    M[f.j][f.i] ? h("small", null, " (zurück: " + fmt(M[f.j][f.i]) + ")") : null));
  return h("div", { class: "st-matrix" },
    h("div", { class: "st-tablewrap" }, h("table", { class: "st-table st-mt" }, h("thead", null, head), h("tbody", null, rows, foot))),
    top.length ? h("ul", { class: "st-flows" }, top) : null);
}
/** „Wem hast du am meisten gegeben, wer dir?“ aus Sicht jedes Spielers */
export function perPlayerFlows(h, players, M, fmt = num, words = ["gab am meisten an", "bekam am meisten von"]) {
  if (!M) return null;
  return h("div", { class: "st-pflows" }, players.map((P, i) => {
    let gi = -1, gv = 0, ri = -1, rv = 0;
    players.forEach((_, j) => { if (j === i) return; if (M[i][j] > gv) { gv = M[i][j]; gi = j; } if (M[j][i] > rv) { rv = M[j][i]; ri = j; } });
    if (gi < 0 && ri < 0) return null;
    return h("div", { class: "st-pf" }, who(h, P),
      gi >= 0 ? h("span", null, words[0] + " ", who(h, players[gi]), " (" + fmt(gv) + ")") : null,
      ri >= 0 ? h("span", null, words[1] + " ", who(h, players[ri]), " (" + fmt(rv) + ")") : null);
  }));
}
/** Würfelverteilung 2–12 mit erwarteter Häufigkeit */
export function dice(h, H) {
  const sums = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], cnt = sums.map(s => (H && H[s]) || 0), total = cnt.reduce((a, b) => a + b, 0);
  if (!total) return note(h, "Noch nicht gewürfelt.");
  const exp = sums.map(s => total * (6 - Math.abs(7 - s)) / 36), max = Math.max(...cnt, ...exp);
  const hot = sums[cnt.indexOf(Math.max(...cnt))];
  const dev = sums.map((s, k) => ({ s, d: cnt[k] - exp[k] })).sort((a, b) => b.d - a.d);
  return h("div", null,
    h("div", { class: "st-dice" }, sums.map((s, k) => h("div", { class: "st-dcol", title: s + ": " + cnt[k] + "× (erwartet " + exp[k].toFixed(1).replace(".", ",") + ")" },
      h("div", { class: "st-dtrack" },
        h("span", { class: "st-dbar" + (s === 7 ? " seven" : ""), style: { height: (cnt[k] / max * 100).toFixed(1) + "%" } }),
        h("i", { class: "st-dexp", style: { bottom: (exp[k] / max * 100).toFixed(1) + "%" } })),
      h("b", null, String(cnt[k])), h("small", null, String(s))))),
    note(h, total + " Würfe · am häufigsten: " + hot + " · im Vergleich zum Schnitt am öftesten: " + dev[0].s + " (" + Math.round(dev[0].d) + "-mal mehr) · am seltensten: " + dev[dev.length - 1].s + " (" + Math.round(-dev[dev.length - 1].d) + "-mal weniger). Der gestrichelte Strich zeigt, wie oft eine Zahl im Schnitt fällt."));
}
/** Verlaufskurve: tl = { x: [...], y: [[je Spieler] …] } */
export function line(h, players, tl, opt = {}) {
  if (!tl || !tl.x || tl.x.length < 2) return note(h, "Der Verlauf erscheint nach den ersten Runden.");
  const W = 640, H = 230, L = 52, R = 12, T = 12, B = 28;
  const ys = tl.y.flat(), lo = Math.min(0, ...ys), hi = Math.max(1, ...ys);
  const x0 = tl.x[0], x1 = tl.x[tl.x.length - 1], spanX = Math.max(1, x1 - x0);
  const X = x => L + (x - x0) / spanX * (W - L - R), Y = v => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const fmt = opt.fmt || num;
  const g = sv("svg", { viewBox: "0 0 " + W + " " + H, class: "st-line", role: "img", "aria-label": opt.label || "Verlauf" });
  for (const v of [lo, (lo + hi) / 2, hi]) {
    g.append(sv("line", { x1: L, x2: W - R, y1: Y(v), y2: Y(v), class: "st-grid" }));
    const t = sv("text", { x: L - 6, y: Y(v) + 4, "text-anchor": "end", class: "st-axis" }); t.textContent = fmt(v); g.append(t);
  }
  if (lo < 0) g.append(sv("line", { x1: L, x2: W - R, y1: Y(0), y2: Y(0), class: "st-zero" }));
  for (const [x, a] of [[x0, "start"], [x1, "end"]]) { const t = sv("text", { x: X(x), y: H - 8, "text-anchor": a, class: "st-axis" }); t.textContent = (opt.xname || "Runde") + " " + x; g.append(t); }
  players.forEach((P, p) => {
    const pts = tl.x.map((x, k) => X(x).toFixed(1) + "," + Y(tl.y[k][p] || 0).toFixed(1)).join(" ");
    g.append(sv("polyline", { points: pts, fill: "none", stroke: P.color, "stroke-width": opt.winners && opt.winners.includes(p) ? 3.2 : 2, "stroke-linejoin": "round", "stroke-linecap": "round", opacity: 0.95 }));
    const lx = X(x1), ly = Y(tl.y[tl.y.length - 1][p] || 0);
    g.append(sv("circle", { cx: lx, cy: ly, r: 3.5, fill: P.color }));
  });
  return h("div", { class: "st-linewrap" }, g, h("div", { class: "st-legend" }, players.map((P, p) => h("span", null, h("i", { style: { background: P.color } }), P.name + " " + fmt(tl.y[tl.y.length - 1][p] || 0)))));
}
/** Rekorde als Karten: list = [{ icon, title, value, p (Spielerindex), sub }] */
export function records(h, players, list) {
  const items = list.filter(Boolean);
  if (!items.length) return null;
  return h("div", { class: "st-recs" }, items.map(r => h("div", { class: "st-rec" },
    h("span", { class: "st-ricon" }, r.icon),
    h("div", null, h("small", null, r.title), h("b", null, r.value), r.p != null && players[r.p] ? h("div", null, who(h, players[r.p]), r.sub ? h("span", { class: "st-rsub" }, " · " + r.sub) : null) : r.sub ? h("div", { class: "st-rsub" }, r.sub) : null))));
}
/** Spieler mit dem größten Wert eines Zählers: { p, v } oder null */
export function leader(S, key, fn) {
  let p = null, v = 0;
  S.c.forEach((c, i) => { const x = fn ? fn(c, i) : c[key] || 0; if (x > v) { v = x; p = i; } });
  return p == null ? null : { p, v };
}
/** Knopf und Liste für die letzten Partien in der Übersicht */
export function historyCard(h, list, open) {
  if (!list || !list.length) return null;
  const date = t => new Date(t).toLocaleDateString("de-DE", { day: "numeric", month: "short" }) + ", " + new Date(t).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  return h("section", { class: "is-card st-hist" },
    h("h3", { class: "is-card-h" }, "📊 Statistik der letzten Partien"),
    h("div", { class: "st-hlist" }, list.map(e => h("button", { class: "st-hitem", type: "button", onclick: () => open(e) },
      h("span", null, date(e.t)),
      h("span", { class: "st-hpl" }, e.players.map((P, i) => h("span", { class: (e.winners || []).includes(i) ? "win" : "" }, h("i", { class: "st-dot", style: { background: P.color } }), P.name))),
      h("span", { class: "st-hgo" }, "ansehen ›")))));
}
