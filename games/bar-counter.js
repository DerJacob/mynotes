// =====================================================================
// Kicker & Co. – großer Spielstand für zwei Seiten: Hälfte antippen = Punkt, „−“ = zurück.
// Kicker (bis 10, zwei Gewinnsätze), Tischtennis (bis 11 mit 2 Vorsprung, drei Gewinnsätze, Aufschlag), frei
// oder mit eigenen Regeln (bis X Punkte, mit oder ohne 2 Punkte Vorsprung, 1–5 Gewinnsätze – z. B. Badminton, Beachvolleyball).
// Bausteine: bar-ui.js · Stile: games.css (bar-)
//
// Spielstand (über ctx.save):
//   { v: 1, mode, custom: { to, by, sets } (eigene Regeln), names: [A, B], pts: ["a" | "b", …] (alle Punkte des laufenden Spiels), swapped, serve: "a" | "b",
//     played, history: [{ t, mode, names, sets: [[a, b] …], winner: 0 | 1 | null }] (neueste zuerst, höchstens 12) }
// Der Stand (Sätze, Sieger, Aufschlag) wird jedes Mal aus der Punkte-Liste nachgerechnet.
// =====================================================================
import * as U from "./bar-ui.js?v=1";
import { pushHistory } from "./stats.js?v=1";

export const RULES = {
  kicker: { label: "Kicker", to: 10, by: 1, sets: 2, rule: "Bis 10 · zwei Gewinnsätze" },
  tt: { label: "Tischtennis", to: 11, by: 2, sets: 3, rule: "Bis 11, 2 Punkte Vorsprung · drei Gewinnsätze" },
  frei: { label: "Frei", to: 0, by: 0, sets: 0, rule: "Einfach zählen – ohne Ziel" }
};
const DEFAULT_NAMES = ["Team Gelb", "Team Blau"];
const SETS_WORD = { 1: "ein Gewinnsatz", 2: "zwei Gewinnsätze", 3: "drei Gewinnsätze", 4: "vier Gewinnsätze", 5: "fünf Gewinnsätze" };
const clampInt = (v, lo, hi, d) => { const n = Math.round(+v); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; };
/** Eigene Regeln: bis to Punkte, by = 1 oder 2 Punkte Vorsprung, sets Gewinnsätze */
export function customRule(c) {
  c = c && typeof c === "object" ? c : {};
  const to = clampInt(c.to, 1, 99, 21), by = c.by === 2 ? 2 : 1, sets = clampInt(c.sets, 1, 5, 1);
  return { label: "Eigene", to, by, sets, rule: "Bis " + to + (by === 2 ? ", 2 Punkte Vorsprung" : "") + " · " + SETS_WORD[sets] };
}
export const rulesFor = (mode, custom) => mode === "eigen" ? customRule(custom) : RULES[mode] || RULES.kicker;
const MAX_HISTORY = 12;

/** Stand aus allen Punkten: { done: [[a, b] …], cur: [a, b], won: [x, y], winner: 0 | 1 | null, server: 0 | 1 | null, setPoint } */
export function score(mode, pts, serve = "a", custom = null) {
  const R = rulesFor(mode, custom);
  const done = [], won = [0, 0];
  let cur = [0, 0], winner = null, lastSet = null;
  for (const p of pts || []) {
    if (winner != null) break;
    const i = p === "b" ? 1 : 0;
    cur[i]++;
    if (R.to && Math.max(cur[0], cur[1]) >= R.to && Math.abs(cur[0] - cur[1]) >= R.by) {
      const w = cur[0] > cur[1] ? 0 : 1;
      won[w]++;
      done.push(cur);
      lastSet = { winner: w, score: cur };
      cur = [0, 0];
      if (won[w] >= R.sets) winner = w;
    } else lastSet = null;
  }
  // Aufschlag (nur Tischtennis): je Satz wechselt, wer anfängt; alle 2 Punkte Wechsel, ab 10:10 nach jedem Punkt
  let server = null;
  if (mode === "tt" && winner == null) {
    const first = ((serve === "b" ? 1 : 0) + done.length) % 2;
    const p = cur[0] + cur[1];
    const step = cur[0] >= 10 && cur[1] >= 10 ? p % 2 : Math.floor(p / 2) % 2;
    server = (first + step) % 2;
  }
  return { rules: R, done, cur, won, winner, server, lastSet };
}

/**
 * „−“ für eine Seite: nimmt deren letzten Punkt im laufenden Satz zurück. Ist der Satz noch leer und hat
 * diese Seite den letzten Satz gerade gewonnen, wird der Satzball zurückgenommen. Gibt die neue Liste oder null.
 */
export function minus(mode, pts, side, custom = null) {
  const s = score(mode, pts, "a", custom);
  const list = (pts || []).slice();
  if (s.winner == null && s.cur[0] + s.cur[1] === 0) {
    if (list.length && list[list.length - 1] === side) { list.pop(); return list; }
    return null;
  }
  if (s.winner != null) {
    if (list[list.length - 1] === side) { list.pop(); return list; }
    return null;
  }
  const setStart = list.length - (s.cur[0] + s.cur[1]);
  for (let i = list.length - 1; i >= setStart; i--) {
    if (list[i] === side) { list.splice(i, 1); return list; }
  }
  return null;
}

function normRecord(r) {
  r = r && typeof r === "object" ? r : {};
  const names = Array.isArray(r.names) && r.names.length === 2 ? U.cleanNames(r.names, "Team") : DEFAULT_NAMES.slice();
  return {
    v: 1,
    mode: RULES[r.mode] || r.mode === "eigen" ? r.mode : "kicker",
    custom: (({ to, by, sets }) => ({ to, by, sets }))(customRule(r.custom)),
    customSet: !!r.customSet,
    names,
    pts: Array.isArray(r.pts) ? r.pts.filter(p => p === "a" || p === "b").slice(0, 5000) : [],
    swapped: !!r.swapped,
    serve: r.serve === "b" ? "b" : "a",
    played: +r.played || 0,
    history: Array.isArray(r.history) ? r.history.filter(e => e && e.t).slice(0, MAX_HISTORY) : []
  };
}

export function mount(root, ctx) {
  const { h } = ctx;
  const rec = normRecord(ctx.record);
  const wake = U.wakeLock();
  const view = h("div", { class: "bar-view" });
  const wrap = h("div", { class: "bar bar-counter is-play" }, view);
  const layer = h("div", { class: "bar-layer" });
  root.append(wrap, layer);
  const flash = U.flasher(wrap);
  const fit = U.fitHeight(wrap, { min: 280 });
  let winDlg = null;
  const save = () => ctx.save(rec);
  const st = () => score(rec.mode, rec.pts, rec.serve, rec.custom);
  const sideIdx = s => s === "b" ? 1 : 0;

  function draw() {
    const s = st(), R = s.rules;
    const order = rec.swapped ? ["b", "a"] : ["a", "b"];
    const modes = h("div", { class: "bar-cmodes", role: "radiogroup", "aria-label": "Art" },
      [...Object.entries(RULES), ["eigen", { label: "Eigene" }]].map(([id, r]) => h("button", {
        type: "button", role: "radio", "aria-checked": String(rec.mode === id), class: "bar-cmode" + (rec.mode === id ? " on" : ""),
        onclick: () => setMode(id)
      }, r.label)));
    let line = R.rule;
    if (R.to && s.done.length) line = "Satz " + (s.done.length + (s.winner == null ? 1 : 0)) + " · " + s.done.map(d => d[0] + ":" + d[1]).join(" · ");
    if (rec.mode === "eigen") line = [line, h("button", { type: "button", class: "bar-link bar-cedit", onclick: editCustom }, "ändern")];
    const halves = h("div", { class: "bar-halves" }, order.map(side => half(side, s)));
    const foot = h("div", { class: "bar-cfoot" },
      h("button", { type: "button", class: "bar-cbtn", onclick: swap }, U.icon("swap"), "Seiten tauschen"),
      h("button", { type: "button", class: "bar-cbtn", onclick: newGame }, "Neues Spiel"),
      U.iconBtn(h, "stats", "Letzte Spiele", showHistory, "bar-cstat"));
    view.replaceChildren(h("div", { class: "bar-play bar-cplay" }, modes, h("div", { class: "bar-crule" }, ...[].concat(line)), halves, foot));
    syncWin(s);
    fit.update();
  }

  function half(side, s) {
    const i = sideIdx(side), R = s.rules;
    const name = rec.names[i];
    const pts = s.winner != null && s.done.length ? s.done[s.done.length - 1][i] : s.cur[i];
    const dots = R.sets ? "●".repeat(s.won[i]) + "○".repeat(Math.max(0, R.sets - s.won[i])) : "";
    const serving = s.server === i;
    const el = h("div", {
      class: "bar-half t" + i + (s.winner === i ? " win" : ""), role: "button", tabindex: "0",
      "aria-label": name + ": " + pts + " Punkte. Antippen für einen Punkt.",
      onclick: () => point(side),
      onkeydown: e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); point(side); } }
    },
      h("button", { type: "button", class: "bar-hname", title: "Namen ändern", onclick: e => { e.stopPropagation(); rename(i); } }, name, U.icon("edit", "sm")),
      h("div", { class: "bar-hscore" }, String(pts)),
      dots ? h("div", { class: "bar-hsets", "aria-label": s.won[i] + " Sätze" }, dots) : null,
      serving ? h("button", { type: "button", class: "bar-serve", title: "Aufschlag – antippen zum Wechseln", onclick: e => { e.stopPropagation(); flipServe(); } }, "🏓 Aufschlag") : null,
      h("button", { type: "button", class: "bar-hminus", "aria-label": name + ": einen Punkt zurück", onclick: e => { e.stopPropagation(); takeBack(side); } }, "−"));
    return el;
  }

  // ------------------------------------------------------------------
  function point(side) {
    const before = st();
    if (before.winner != null) return;
    rec.pts.push(side);
    U.buzz(10);
    save();
    const s = st();
    if (s.lastSet && s.winner == null) flash(rec.names[s.lastSet.winner] + " holt den Satz " + s.lastSet.score[s.lastSet.winner] + ":" + s.lastSet.score[1 - s.lastSet.winner]);
    draw();
  }

  function takeBack(side) {
    const list = minus(rec.mode, rec.pts, side, rec.custom);
    if (!list) { flash(rec.names[sideIdx(side)] + " hat in diesem Satz noch keinen Punkt"); return; }
    rec.pts = list;
    save();
    draw();
  }

  function undoLast() {
    if (!rec.pts.length) return;
    rec.pts.pop();
    save();
    draw();
  }

  function swap() { rec.swapped = !rec.swapped; save(); draw(); }
  function flipServe() {
    // Wer im ersten Satz aufschlägt – so umgestellt, dass jetzt die andere Seite dran ist
    rec.serve = rec.serve === "a" ? "b" : "a";
    save(); draw();
  }

  function rename(i) {
    U.ask(h, layer, { title: "Name für " + (i === 0 ? "Gelb" : "Blau"), value: rec.names[i], placeholder: DEFAULT_NAMES[i], run: v => {
      const other = rec.names[1 - i];
      rec.names[i] = v.toLowerCase() === other.toLowerCase() ? v + " 2" : v;
      save(); draw();
    } });
  }

  function setMode(id) {
    if (id === rec.mode) { if (id === "eigen") editCustom(); return; }
    const go = () => { if (st().winner != null) record(); rec.mode = id; rec.pts = []; save(); draw(); if (id === "eigen" && !rec.customSet) editCustom(); };
    if (rec.pts.length && st().winner == null) {
      U.confirm(h, layer, { title: "Neues Spiel als " + rulesFor(id, rec.custom).label + "?", text: "Der laufende Spielstand " + st().cur.join(":") + " wird verworfen.", yes: "Neues Spiel", run: go });
    } else go();
  }

  /** Eigene Regeln einstellen: bis wie viele Punkte, Vorsprung, Gewinnsätze */
  function editCustom() {
    const c = { ...rec.custom };
    const body = h("div", { class: "bar-cform" });
    const stepRow = (label, key, lo, hi, quick) => {
      const val = h("b", { class: "bar-cval" }, String(c[key]));
      const set = v => { c[key] = Math.max(lo, Math.min(hi, v)); val.textContent = String(c[key]); };
      return h("div", { class: "bar-crow" }, h("span", { class: "bar-clabel" }, label),
        h("div", { class: "bar-cstep" },
          h("button", { type: "button", class: "bar-sbtn", "aria-label": label + " weniger", onclick: () => set(c[key] - 1) }, "−"), val,
          h("button", { type: "button", class: "bar-sbtn", "aria-label": label + " mehr", onclick: () => set(c[key] + 1) }, "+")),
        quick ? h("div", { class: "bar-chips" }, quick.map(q => h("button", { type: "button", class: "bar-chip", onclick: () => set(q) }, String(q)))) : null);
    };
    const bySeg = () => U.segmented(h, [{ id: 1, label: "Egal" }, { id: 2, label: "2 Punkte Vorsprung" }], c.by, v => { c.by = v; body.replaceChildren(...rows()); }, { label: "Vorsprung", small: true });
    const rows = () => [stepRow("Bis Punkte", "to", 1, 99, [5, 7, 10, 11, 15, 21, 25]), h("div", { class: "bar-crow" }, h("span", { class: "bar-clabel" }, "Vorsprung"), bySeg()), stepRow("Gewinnsätze", "sets", 1, 5)];
    body.replaceChildren(...rows());
    U.dialog(h, layer, { title: "Eigene Regeln", text: "Zum Beispiel Badminton: bis 21, 2 Punkte Vorsprung, zwei Gewinnsätze.", body, buttons: [
      { label: "Abbrechen", kind: "ghost" },
      { label: "Übernehmen", run: () => {
        const go = () => { rec.custom = (({ to, by, sets }) => ({ to, by, sets }))(customRule(c)); rec.customSet = true; save(); draw(); };
        if (rec.pts.length && rec.mode === "eigen" && st().winner == null) {
          U.confirm(h, layer, { title: "Regeln jetzt ändern?", text: "Das laufende Spiel wird mit den neuen Regeln weitergezählt.", yes: "Ändern", run: go });
        } else go();
      } }
    ] });
  }

  function newGame() {
    const s = st();
    if (!rec.pts.length) { flash("Es steht noch 0:0"); return; }
    if (s.winner != null || rec.mode === "frei") {
      record();
      rec.pts = [];
      save(); draw();
      return;
    }
    U.confirm(h, layer, { title: "Neues Spiel?", text: "Das laufende Spiel (" + s.cur.join(":") + (s.done.length ? ", Sätze " + s.won.join(":") : "") + ") wird nicht gezählt.", yes: "Neues Spiel", run: () => { rec.pts = []; save(); draw(); } });
  }

  /** Spiel in die Liste der letzten Spiele übernehmen */
  function record() {
    const s = st();
    if (!rec.pts.length) return;
    const sets = rec.mode === "frei" ? [s.cur] : s.done.concat(s.cur[0] + s.cur[1] ? [s.cur] : []);
    let winner = s.winner;
    if (rec.mode === "frei") winner = s.cur[0] === s.cur[1] ? null : s.cur[0] > s.cur[1] ? 0 : 1;
    rec.played++;
    rec.history = pushHistory(rec.history, { t: Date.now(), mode: rec.mode, rule: rec.mode === "eigen" ? s.rules.rule : undefined, names: rec.names.slice(), sets, winner }, MAX_HISTORY);
  }

  function showHistory() {
    const body = rec.history.length
      ? h("div", { class: "bar-hist left" }, rec.history.map(e => {
        const names = Array.isArray(e.names) ? e.names : DEFAULT_NAMES;
        const sets = Array.isArray(e.sets) ? e.sets : [];
        const won = [0, 0];
        for (const x of sets) if (x[0] !== x[1]) won[x[0] > x[1] ? 0 : 1]++;
        const res = e.mode === "frei" && sets[0] ? sets[0][0] + ":" + sets[0][1] : won[0] + ":" + won[1];
        return h("div", { class: "bar-hrow" },
          h("div", { class: "bar-hrow-t" }, U.when(e.t) + " · " + (e.mode === "eigen" ? "Eigene" + (e.rule ? " (" + e.rule + ")" : "") : (RULES[e.mode] || RULES.kicker).label)),
          h("div", { class: "bar-hrow-r" }, h("b", null, names[0] + " " + res + " " + names[1]),
            e.mode !== "frei" && sets.length ? h("span", null, " · " + sets.map(x => x[0] + ":" + x[1]).join(" · ")) : null));
      }))
      : h("p", { class: "bar-dlg-text" }, "Noch kein Spiel beendet. Ein Spiel zählt, sobald es entschieden ist (bei „Frei“ mit „Neues Spiel“).");
    U.dialog(h, layer, { title: "Letzte Spiele", body, wide: true, buttons: [{ label: "Schließen" }] });
  }

  function closeWin() { if (winDlg) { const d = winDlg; winDlg = null; d.close(); } }
  function syncWin(s) {
    if (s.winner == null) { closeWin(); return; }
    if (winDlg) return;
    const w = s.winner;
    const d = U.dialog(h, layer, {
      emoji: rec.mode === "tt" ? "🏓" : rec.mode === "eigen" ? "🏆" : "⚽", title: rec.names[w] + " gewinnt " + s.won[w] + ":" + s.won[1 - w],
      text: "Sätze " + s.done.map(x => x[0] + ":" + x[1]).join(" · ") + " – " + rec.names[0] + " gegen " + rec.names[1],
      dismiss: false,
      buttons: [
        { label: "↶ Letzter Punkt", kind: "link", run: () => { winDlg = null; undoLast(); } },
        { label: "Neues Spiel", run: () => { winDlg = null; record(); rec.pts = []; save(); draw(); } }
      ]
    });
    winDlg = { close: d.close };
  }

  const offKeys = U.keys(wrap, ctx, e => {
    const order = rec.swapped ? ["b", "a"] : ["a", "b"];
    const k = e.key;
    if (k === "ArrowUp" || k === "ArrowLeft" || k === "1") { point(order[0]); return true; }
    if (k === "ArrowDown" || k === "ArrowRight" || k === "2") { point(order[1]); return true; }
    if (k === "Backspace" || ((e.ctrlKey) && (k === "z" || k === "Z"))) { undoLast(); return true; }
    return false;
  });

  wake.on();
  draw();
  return {
    destroy() {
      offKeys();
      closeWin();
      layer.remove();
      fit.destroy();
      wake.destroy();
    }
  };
}
