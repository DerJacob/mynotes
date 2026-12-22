// =====================================================================
// Punkteblock – für jedes Karten- und Würfelspiel (Uno, Skat, Wizard, Rommé …):
// Spieler als Spalten, Runden als Zeilen, Summe und Führender, optional ein Ziel („wer zuerst 500 hat …“).
// Eingabe über einen eigenen Ziffernblock (mit ±), damit die Tastatur des Handys nichts verdeckt.
// Bausteine: bar-ui.js · Stile: games.css (bar-)
//
// Spielstand (über ctx.save):
//   { v: 1, game: { title, players, rounds: [[Zahl je Spieler] …], low, target, ack (1 = „Ziel erreicht“ schon gemeldet), t0 } | null,
//     last: { title, players, low, target } (Vorschlag fürs nächste Mal),
//     played, history: [{ t, title, names, sums, winner, rounds, low, target }] (neueste zuerst, höchstens 12) }
//   low = true: wenigste Punkte gewinnen (dann heißt das Ziel „wer zuerst X hat, verliert“)
// =====================================================================
import * as U from "./bar-ui.js?v=1";
import { pushHistory } from "./stats.js?v=1";

const MAX_PLAYERS = 8, MAX_HISTORY = 12, MAX_DIGITS = 6;
/** Spiele zum Antippen – mit passender Wertung (wer gewinnt, Ziel), die man danach noch ändern kann */
const PRESETS = [
  { title: "Uno", low: false, target: 500 },
  { title: "Skat", low: false, target: 0 },
  { title: "Wizard", low: false, target: 0 },
  { title: "Rommé", low: true, target: 0 },
  { title: "Phase 10", low: true, target: 0 },
  { title: "Doppelkopf", low: false, target: 0 },
  { title: "Canasta", low: false, target: 5000 }
];

/** Summen je Spieler */
export const sums = (game) => game.players.map((_, i) => game.rounds.reduce((s, r) => s + (+r[i] || 0), 0));

/** Führende(r): Indizes mit der besten Summe (meiste oder wenigste Punkte) */
export function leaders(game) {
  const s = sums(game);
  if (!game.rounds.length) return [];
  const best = game.low ? Math.min(...s) : Math.max(...s);
  return s.map((v, i) => v === best ? i : -1).filter(i => i >= 0);
}

/** Ziel erreicht? → { reached: [Indizes], winners: [Indizes] } oder null */
export function targetState(game) {
  if (!(game.target > 0) || !game.rounds.length) return null;
  const s = sums(game);
  const reached = s.map((v, i) => v >= game.target ? i : -1).filter(i => i >= 0);
  if (!reached.length) return null;
  return { reached, winners: leaders(game) };
}

function normGame(g) {
  if (!g || typeof g !== "object" || !Array.isArray(g.players) || !g.players.length) return null;
  const players = U.cleanNames(g.players).slice(0, MAX_PLAYERS);
  const rounds = (Array.isArray(g.rounds) ? g.rounds : []).filter(Array.isArray)
    .map(r => players.map((_, i) => Number.isFinite(+r[i]) ? Math.trunc(+r[i]) : 0)).slice(0, 500);
  return { title: String(g.title || "").slice(0, 40), players, rounds, low: !!g.low, target: Math.max(0, Math.trunc(+g.target || 0)), ack: +g.ack || 0, t0: +g.t0 || Date.now() };
}

function normRecord(r) {
  r = r && typeof r === "object" ? r : {};
  const last = r.last && typeof r.last === "object" ? r.last : {};
  return {
    v: 1,
    game: normGame(r.game),
    last: {
      title: String(last.title || ""),
      players: Array.isArray(last.players) && last.players.length ? last.players.slice(0, MAX_PLAYERS) : ["Spieler 1", "Spieler 2", "Spieler 3"],
      low: !!last.low,
      target: Math.max(0, Math.trunc(+last.target || 0))
    },
    played: +r.played || 0,
    history: Array.isArray(r.history) ? r.history.filter(e => e && e.t).slice(0, MAX_HISTORY) : []
  };
}

export function mount(root, ctx) {
  const { h } = ctx;
  const rec = normRecord(ctx.record);
  const wake = U.wakeLock();
  const view = h("div", { class: "bar-view" });
  const wrap = h("div", { class: "bar bar-block" }, view);
  const layer = h("div", { class: "bar-layer" });
  root.append(wrap, layer);
  const flash = U.flasher(wrap);
  const fit = U.fitHeight(wrap, { min: 440 });
  let screen = rec.game ? "play" : "lobby";
  let setup = { ...rec.last, players: rec.last.players.slice(), hasTarget: rec.last.target > 0, target: rec.last.target || 500 };
  // Eingabe: welche Zeile (-1 = neue Runde), welche Spalte, und die getippten Werte als Text
  let edit = { row: -1, col: 0, buf: [], fresh: false };
  let goalDlg = null;
  const save = () => ctx.save(rec);
  const resetEdit = () => { edit = { row: -1, col: 0, buf: rec.game ? rec.game.players.map(() => "") : [], fresh: false }; };
  resetEdit();

  function draw() {
    if (screen === "play" && !rec.game) screen = "lobby";
    wrap.classList.toggle("is-play", screen === "play");
    if (screen === "play") { wake.on(); view.replaceChildren(playView()); syncGoal(); scrollRows(); }
    else { wake.off(); closeGoal(); view.replaceChildren(lobbyView()); }
    fit.update();
  }

  // ------------------------------------------------------------------
  // Übersicht
  // ------------------------------------------------------------------
  function lobbyView() {
    const box = h("div", { class: "bar-lobby" });
    if (rec.game) {
      const g = rec.game, s = sums(g), lead = leaders(g);
      box.appendChild(h("div", { class: "bar-run" },
        h("div", { class: "bar-run-t" }, "📋 Laufender Block" + (g.title ? " · " + g.title : "")),
        h("div", { class: "bar-run-s" }, g.players.map((p, i) => p + " " + U.fmt(s[i])).join(" · ")),
        h("div", { class: "bar-run-s muted" }, g.rounds.length ? U.plural(g.rounds.length, "Runde", "Runden") + (lead.length === 1 ? " · vorn: " + g.players[lead[0]] : "") : "Noch keine Runde"),
        h("div", { class: "bar-run-b" },
          h("button", { type: "button", class: "btn", onclick: () => { screen = "play"; draw(); } }, "Weiterspielen"),
          h("button", { type: "button", class: "btn ghost", onclick: () => U.confirm(h, layer, {
            title: "Block verwerfen?", text: "Alle Runden dieses Blocks werden gelöscht.", yes: "Verwerfen", danger: true,
            run: () => { rec.game = null; save(); draw(); }
          }) }, "Verwerfen"))));
    }
    box.appendChild(h("h2", { class: "bar-h2" }, rec.game ? "Neuer Block" : "Block anlegen"));
    box.appendChild(U.label(h, "Spiel (optional)"));
    const title = h("input", { class: "bar-input bar-title", type: "text", value: setup.title, maxlength: "40", placeholder: "z. B. Uno, Skat, Wizard", autocomplete: "off", oninput: e => { setup.title = e.target.value; } });
    box.appendChild(title);
    box.appendChild(h("div", { class: "bar-chips" }, PRESETS.map(P => h("button", { type: "button", class: "bar-chip" + (setup.title === P.title ? " on" : ""), onclick: () => {
      setup.title = P.title; setup.low = P.low; setup.hasTarget = P.target > 0;
      if (P.target) setup.target = P.target;
      draw();
    } }, P.title))));
    const pre = PRESETS.find(P => P.title === setup.title);
    if (pre) box.appendChild(h("p", { class: "bar-hint-s" }, pre.title + ": " + (pre.low ? "Wenigste Punkte gewinnen" : "Meiste Punkte gewinnen") + (pre.target ? ", wer zuerst " + U.fmt(pre.target) + " hat, " + (pre.low ? "verliert" : "gewinnt") : "") + " – unten änderbar."));
    box.appendChild(U.label(h, "Gewinnt, wer …"));
    box.appendChild(U.segmented(h, [{ id: false, label: "die meisten Punkte hat" }, { id: true, label: "die wenigsten hat" }], setup.low, v => { setup.low = v; draw(); }, { label: "Gewinnt, wer" }));
    box.appendChild(U.label(h, "Ziel"));
    box.appendChild(U.segmented(h, [{ id: false, label: "Ohne Ziel" }, { id: true, label: "Mit Ziel" }], setup.hasTarget, v => { setup.hasTarget = v; draw(); }, { label: "Ziel" }));
    if (setup.hasTarget) {
      const num = h("input", { class: "bar-input bar-target", type: "number", inputmode: "numeric", min: "1", max: "100000", value: String(setup.target), "aria-label": "Zielpunkte",
        oninput: e => { setup.target = Math.max(0, Math.trunc(+e.target.value || 0)); hint.textContent = targetText(); } });
      const hint = h("span", { class: "bar-target-t" }, targetText());
      box.appendChild(h("div", { class: "bar-target-row" }, num, hint));
    }
    box.appendChild(U.label(h, "Spieler · " + setup.players.length));
    box.appendChild(playerList());
    box.appendChild(h("button", { type: "button", class: "btn bar-go", onclick: start }, rec.game ? "Neuen Block starten" : "Los geht's"));
    box.append(...U.awakeNote(h, "Am PC: Ziffern tippen, „-“ = Minus, Tab = nächster Spieler, Enter = Runde eintragen.").filter(Boolean));
    if (rec.history.length) box.appendChild(historyBlock());
    return box;
  }
  const targetText = () => "Wer zuerst " + U.fmt(setup.target || 0) + " Punkte hat, " + (setup.low ? "verliert." : "gewinnt.");

  function playerList() {
    const list = h("div", { class: "bar-plist" });
    setup.players.forEach((name, i) => {
      list.appendChild(h("div", { class: "bar-prow" },
        h("span", { class: "bar-pnum", style: { background: U.COLORS[i % U.COLORS.length] } }, String(i + 1)),
        h("input", {
          class: "bar-pname", type: "text", value: name, maxlength: "24", autocomplete: "off", enterkeyhint: "next",
          "aria-label": "Name Spieler " + (i + 1), placeholder: "Spieler " + (i + 1),
          oninput: e => { setup.players[i] = e.target.value; },
          onfocus: e => { if (/^Spieler \d+$/.test(e.target.value)) e.target.select(); },
          onkeydown: e => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            const next = list.querySelectorAll(".bar-pname")[i + 1];
            if (next) next.focus(); else e.target.blur();
          }
        }),
        i > 0 ? U.iconBtn(h, "up", "Nach oben", () => { const p = setup.players; [p[i - 1], p[i]] = [p[i], p[i - 1]]; draw(); }) : null,
        setup.players.length > 1 ? U.iconBtn(h, "close", "Spieler " + (i + 1) + " entfernen", () => { setup.players.splice(i, 1); draw(); }) : null));
    });
    if (setup.players.length < MAX_PLAYERS) {
      list.appendChild(h("button", { type: "button", class: "bar-padd", onclick: () => {
        setup.players.push("");
        draw();
        const all = wrap.querySelectorAll(".bar-pname");
        if (all.length) all[all.length - 1].focus();
      } }, "+ Spieler"));
    }
    return list;
  }

  function historyBlock() {
    return h("div", { class: "bar-sec" },
      h("h2", { class: "bar-h2" }, "Letzte Blöcke"),
      h("div", { class: "bar-hist" }, rec.history.map(e => {
        const names = Array.isArray(e.names) ? e.names : [];
        const s = Array.isArray(e.sums) ? e.sums : [];
        return h("div", { class: "bar-hrow" },
          h("div", { class: "bar-hrow-t" }, U.when(e.t) + (e.title ? " · " + e.title : "") + " · " + U.plural(e.rounds || 0, "Runde", "Runden")),
          h("div", { class: "bar-hrow-r" }, e.winner ? h("b", null, "🏆 " + e.winner + " ") : null,
            h("span", null, names.map((n, i) => n + " " + U.fmt(s[i] || 0)).join(" · "))));
      })),
      h("button", { type: "button", class: "bar-link", onclick: () => U.confirm(h, layer, {
        title: "Liste löschen?", text: "Die Liste der letzten Blöcke wird gelöscht.", yes: "Löschen", danger: true,
        run: () => { rec.history = []; save(); draw(); }
      }) }, "Liste löschen"));
  }

  function start() {
    const named = setup.players.filter(p => String(p).trim());
    const players = U.cleanNames(named.length ? named : ["Spieler 1"]);
    const go = () => {
      const target = setup.hasTarget ? Math.max(1, setup.target || 0) : 0;
      rec.last = { title: setup.title.trim(), players: players.slice(), low: !!setup.low, target };
      rec.game = { title: setup.title.trim().slice(0, 40), players, rounds: [], low: !!setup.low, target, ack: 0, t0: Date.now() };
      setup.players = players.slice();
      save();
      resetEdit();
      screen = "play";
      draw();
    };
    if (rec.game && rec.game.rounds.length) {
      U.confirm(h, layer, { title: "Neuen Block starten?", text: "Der laufende Block wird vorher beendet und in die Liste übernommen.", yes: "Neuer Block", run: () => { record(); go(); } });
    } else go();
  }

  // ------------------------------------------------------------------
  // Block
  // ------------------------------------------------------------------
  function playView() {
    const g = rec.game, n = g.players.length;
    const s = sums(g), lead = leaders(g);
    const many = n >= 6;
    const num = v => many ? String(v) : U.fmt(v);     // in schmalen Spalten ohne Tausenderpunkt
    const cols = { gridTemplateColumns: "var(--bk-rc) repeat(" + n + ", minmax(0, 1fr))" };
    const headT = (g.title || "Punkteblock") + (g.target ? " · Ziel " + U.fmt(g.target) : "");
    const head = h("div", { class: "bar-head" },
      h("button", { type: "button", class: "bar-back", onclick: () => { screen = "lobby"; draw(); }, title: "Zur Übersicht – der Block bleibt gemerkt" }, U.icon("back"), "Übersicht"),
      h("div", { class: "bar-head-t" }, headT),
      h("button", { type: "button", class: "bar-hbtn", onclick: finishAsk }, "Beenden"));
    const rule = g.target
      ? "Wer zuerst " + U.fmt(g.target) + " Punkte hat, " + (g.low ? "verliert" : "gewinnt")
      : (g.low ? "Wenigste Punkte gewinnen" : "Meiste Punkte gewinnen");
    const nameRow = h("div", { class: "bar-bk-row head", style: cols },
      h("span", { class: "bar-bk-rn" }, "#"),
      g.players.map((p, i) => h("button", { type: "button", class: "bar-bk-name", title: p + " – Namen ändern", onclick: () => rename(i) },
        many ? null : h("i", { style: { background: U.COLORS[i % U.COLORS.length] } }), p)));
    const rows = h("div", { class: "bar-bk-rows" }, g.rounds.length ? g.rounds.map((r, ri) => h("div", { class: "bar-bk-row" + (edit.row === ri ? " editing" : ""), style: cols },
      h("span", { class: "bar-bk-rn" }, String(ri + 1)),
      r.map((v, ci) => h("button", {
        type: "button", class: "bar-bk-cell" + (v < 0 ? " neg" : v === 0 ? " zero" : ""), "aria-label": "Runde " + (ri + 1) + ", " + g.players[ci] + ": " + v + " – ändern",
        onclick: () => startEdit(ri, ci)
      }, num(v))))) : h("p", { class: "bar-bk-empty" }, "Unten die Punkte der ersten Runde eintragen und mit ✓ bestätigen."));
    const sumRow = h("div", { class: "bar-bk-row sum", style: cols },
      h("span", { class: "bar-bk-rn" }, "Σ"),
      s.map((v, i) => h("span", { class: "bar-bk-sum" + (lead.includes(i) ? " lead" : ""), title: g.players[i] + ": " + U.fmt(v) }, num(v))));
    // Eingabe
    const editing = edit.row >= 0;
    const entryCells = g.players.map((p, i) => h("button", {
      type: "button", class: "bar-bk-in" + (edit.col === i ? " sel" : "") + (edit.buf[i] && edit.buf[i].startsWith("-") ? " neg" : ""),
      "aria-label": p + ": " + (edit.buf[i] || "leer"), onclick: () => { edit.col = i; edit.fresh = editing; draw(); }
    }, edit.buf[i] !== "" && edit.buf[i] != null ? edit.buf[i] : h("span", { class: "ph" }, many ? p.slice(0, 2) : p)));
    const entry = h("div", { class: "bar-bk-entry" },
      h("div", { class: "bar-bk-entry-t" },
        h("span", null, editing ? "Runde " + (edit.row + 1) + " ändern" : "Runde " + (g.rounds.length + 1) + " eintragen"),
        editing ? h("span", { class: "bar-bk-entry-a" },
          h("button", { type: "button", class: "bar-mini danger", onclick: deleteRow }, U.icon("trash"), "Löschen"),
          h("button", { type: "button", class: "bar-mini", onclick: () => { resetEdit(); draw(); } }, U.icon("close"), "Abbrechen")) : null),
      h("div", { class: "bar-bk-row", style: cols }, h("span", { class: "bar-bk-rn" }, editing ? String(edit.row + 1) : "+"), entryCells));
    const pad = h("div", { class: "bar-pad" },
      ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"].map(d => h("button", { type: "button", class: "bar-key", onclick: () => typeDigit(d) }, d)),
      h("button", { type: "button", class: "bar-key", "aria-label": "Plus/Minus", onclick: toggleSign }, "±"),
      h("button", { type: "button", class: "bar-key", "aria-label": "Löschen", onclick: backspace }, U.icon("backspace")),
      h("button", { type: "button", class: "bar-key next", onclick: nextCell }, "Weiter →"),
      h("button", { type: "button", class: "bar-key ok", "aria-label": editing ? "Änderung speichern" : "Runde eintragen", onclick: commit }, U.icon("check")));
    return h("div", { class: "bar-play bar-bplay" + (many ? " many" : ""), vars: { "--bk-rc": many ? "22px" : "34px" } },
      head, h("div", { class: "bar-crule" }, rule),
      h("div", { class: "bar-bk-table" }, nameRow, rows, sumRow), entry, pad);
  }

  function scrollRows() {
    const r = view.querySelector(".bar-bk-rows");
    if (!r) return;
    const ed = r.querySelector(".editing");
    if (ed) ed.scrollIntoView({ block: "nearest" });
    else r.scrollTop = r.scrollHeight;
  }

  // ------------------------------------------------------------------
  // Eingabe
  // ------------------------------------------------------------------
  function typeDigit(d) {
    let v = edit.fresh ? "" : edit.buf[edit.col] || "";
    edit.fresh = false;
    const neg = v.startsWith("-");
    let digits = neg ? v.slice(1) : v;
    if (digits === "0") digits = "";
    if (digits.length >= MAX_DIGITS) return;
    digits += d;
    edit.buf[edit.col] = (neg ? "-" : "") + digits;
    U.buzz(6);
    draw();
  }
  function toggleSign() {
    const v = edit.fresh ? "" : edit.buf[edit.col] || "";
    edit.fresh = false;
    edit.buf[edit.col] = v.startsWith("-") ? v.slice(1) : "-" + v;
    draw();
  }
  function backspace() {
    const v = edit.buf[edit.col] || "";
    edit.fresh = false;
    edit.buf[edit.col] = v.slice(0, -1);
    draw();
  }
  function nextCell() {
    edit.col = (edit.col + 1) % rec.game.players.length;
    edit.fresh = edit.row >= 0;
    draw();
  }
  function prevCell() {
    const n = rec.game.players.length;
    edit.col = (edit.col + n - 1) % n;
    edit.fresh = edit.row >= 0;
    draw();
  }
  function startEdit(row, col) {
    const r = rec.game.rounds[row];
    edit = { row, col, buf: r.map(v => String(v)), fresh: true };
    draw();
  }
  function deleteRow() {
    const row = edit.row;
    if (row < 0) return;
    U.confirm(h, layer, { title: "Runde " + (row + 1) + " löschen?", text: "Die Punkte dieser Runde werden entfernt.", yes: "Löschen", danger: true, run: () => {
      rec.game.rounds.splice(row, 1);
      resetEdit(); save(); draw();
    } });
  }
  const parse = v => { const n = parseInt(v, 10); return Number.isFinite(n) ? n : 0; };
  function commit() {
    const g = rec.game;
    if (edit.row < 0 && edit.buf.every(v => v === "" || v === "-")) { flash("Erst Punkte eintragen"); return; }
    const values = edit.buf.map(parse);
    if (edit.row >= 0) {
      g.rounds[edit.row] = values;
      flash("Runde " + (edit.row + 1) + " geändert");
    } else g.rounds.push(values);
    resetEdit();
    save();
    draw();
  }

  function rename(i) {
    U.ask(h, layer, { title: "Name ändern", value: rec.game.players[i], run: v => {
      const others = rec.game.players.filter((_, k) => k !== i).map(U.key);
      rec.game.players[i] = others.includes(U.key(v)) ? v + " 2" : v;
      save(); draw();
    } });
  }

  // ------------------------------------------------------------------
  // Ziel erreicht / Beenden
  // ------------------------------------------------------------------
  function closeGoal() { if (goalDlg) { const d = goalDlg; goalDlg = null; d.close(); } }
  function syncGoal() {
    const g = rec.game;
    const ts = targetState(g);
    if (!ts && g.ack) { g.ack = 0; save(); }           // Ziel nicht mehr erreicht (Runde geändert) → beim nächsten Mal wieder melden
    if (!ts || g.ack || edit.row >= 0) { closeGoal(); return; }
    if (goalDlg) return;
    const s = sums(g);
    const names = idx => idx.map(i => g.players[i]).join(" und ");
    const title = ts.winners.length === 1 ? g.players[ts.winners[0]] + " gewinnt!" : names(ts.winners) + " liegen gleichauf";
    const text = g.low
      ? names(ts.reached) + (ts.reached.length === 1 ? " hat " : " haben ") + U.fmt(g.target) + " Punkte erreicht und " + (ts.reached.length === 1 ? "verliert" : "verlieren") + "."
      : names(ts.reached) + (ts.reached.length === 1 ? " hat " : " haben ") + "das Ziel von " + U.fmt(g.target) + " Punkten erreicht.";
    const body = h("div", { class: "bar-msum" }, g.players.map((p, i) => ({ p, v: s[i], i }))
      .sort((a, b) => g.low ? a.v - b.v : b.v - a.v)
      .map(x => h("div", { class: "bar-msum-r" + (ts.winners.includes(x.i) ? " win" : "") }, h("span", { class: "bar-msum-n" }, x.p), h("b", null, U.fmt(x.v)))));
    const d = U.dialog(h, layer, { emoji: "🏆", title, text, body, dismiss: false, buttons: [
      { label: "Weiter zählen", kind: "ghost", run: () => { goalDlg = null; g.ack = 1; save(); draw(); } },
      { label: "Block beenden", run: () => { goalDlg = null; finish(); } }
    ] });
    goalDlg = { close: d.close };
  }

  function finishAsk() {
    const g = rec.game;
    if (!g.rounds.length) {
      U.confirm(h, layer, { title: "Block beenden?", text: "Es ist noch keine Runde eingetragen – der Block wird einfach verworfen.", yes: "Beenden", run: () => { rec.game = null; save(); screen = "lobby"; draw(); } });
      return;
    }
    const lead = leaders(g);
    U.confirm(h, layer, {
      title: "Block beenden?",
      text: (lead.length === 1 ? g.players[lead[0]] + " liegt vorn" : "Gleichstand vorn") + " nach " + U.plural(g.rounds.length, "Runde", "Runden") + ". Der Block kommt in die Liste der letzten Blöcke.",
      yes: "Beenden", run: finish
    });
  }

  function record() {
    const g = rec.game;
    if (!g || !g.rounds.length) return;
    const lead = leaders(g);
    rec.played++;
    rec.history = pushHistory(rec.history, {
      t: Date.now(), title: g.title, names: g.players.slice(), sums: sums(g), rounds: g.rounds.length,
      winner: lead.length === 1 ? g.players[lead[0]] : null, low: g.low, target: g.target
    }, MAX_HISTORY);
  }

  function finish() {
    record();
    rec.game = null;
    resetEdit();
    save();
    screen = "lobby";
    draw();
    ctx.toast("Block beendet und in der Liste gespeichert");
  }

  // ------------------------------------------------------------------
  // Tastatur am PC: Ziffern, „-“ = ±, ⌫, Tab/→ = nächster Spieler, ← = vorheriger, Enter = eintragen, Esc = abbrechen
  // ------------------------------------------------------------------
  const offKeys = U.keys(wrap, ctx, e => {
    if (screen !== "play" || !rec.game || e.ctrlKey) return false;
    const k = e.key;
    if (/^[0-9]$/.test(k)) { typeDigit(k); return true; }
    if (k === "-" || k === "+") { toggleSign(); return true; }
    if (k === "Backspace") { backspace(); return true; }
    if (k === "Enter") { commit(); return true; }
    if (k === "Tab" && !e.shiftKey) { nextCell(); return true; }
    if (k === "Tab" && e.shiftKey) { prevCell(); return true; }
    if (k === "ArrowRight") { nextCell(); return true; }
    if (k === "ArrowLeft") { prevCell(); return true; }
    if (k === "Escape" && edit.row >= 0) { resetEdit(); draw(); return true; }
    return false;
  });

  draw();
  return {
    destroy() {
      offKeys();
      closeGoal();
      layer.remove();
      fit.destroy();
      wake.destroy();
    }
  };
}
