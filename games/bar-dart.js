// =====================================================================
// Dart – Oberfläche: Übersicht (Einstellen, Weiterspielen, Statistik) und Spiel (Eingabe pro Dart).
// Regeln: bar-dart-math.js · Bausteine: bar-ui.js · Stile: games.css (bar-)
//
// Spielstand (über ctx.save):
//   { v: 1,
//     cfg:     letzte Einstellungen (werden beim nächsten Mal vorgeschlagen),
//     game:    laufendes Spiel { cfg, throws: [Kurzform je Dart oder ganze Aufnahme, s. bar-dart-math.js], t0, ack } oder null,
//     input:   "dart" (jeden Dart eintippen) oder "visit" (bei X01 die Summe der Aufnahme),
//     stats:   { [name klein]: { name, games, wins, legs, darts, points, bestAvg, bestCheckout, n180, high, cGames, bestMpr, t } },
//     played:  beendete Spiele,
//     history: [{ t, mode, out, in, bestOf, names, winner, legs, avg }] (neueste zuerst, höchstens 12) }
// =====================================================================
import * as M from "./bar-dart-math.js?v=2";
import * as U from "./bar-ui.js?v=1";
import { pushHistory } from "./stats.js?v=1";

const MODE_OPTS = [{ id: "301", label: "301" }, { id: "501", label: "501" }, { id: "701", label: "701" }, { id: "cricket", label: "Cricket" }];
const OUT_OPTS = [{ id: "single", label: "Single" }, { id: "double", label: "Double" }, { id: "master", label: "Master" }];
const IN_OPTS = [{ id: "straight", label: "Sofort" }, { id: "double", label: "Double-In" }];
const LEG_OPTS = [{ id: 1, label: "Best of 1" }, { id: 3, label: "Best of 3" }, { id: 5, label: "Best of 5" }];
const OUT_HINT = {
  single: "Jeder Dart darf das Leg beenden.",
  double: "Der letzte Dart muss ein Double oder Bull sein (Standard).",
  master: "Der letzte Dart muss ein Double, Triple oder Bull sein."
};
const IN_HINT = { straight: "Jeder Treffer zählt sofort.", double: "Erst ab dem ersten Double (oder Bull) zählen die Treffer." };
const OUT_NAME = { single: "Single-Out", double: "Double-Out", master: "Master-Out" };
const MOD_NAME = { 1: "Single", 2: "Double", 3: "Triple" };
const MAX_HISTORY = 12;

function normRecord(r) {
  r = r && typeof r === "object" ? r : {};
  let game = null;
  if (r.game && typeof r.game === "object" && Array.isArray(r.game.throws)) {
    game = {
      cfg: M.config(r.game.cfg),
      throws: r.game.throws.filter(x => M.validEntry(x)).slice(0, 5000),
      t0: +r.game.t0 || Date.now(),
      ack: +r.game.ack || 0
    };
  }
  return {
    v: 1,
    cfg: M.config(r.cfg || { players: ["Spieler 1", "Spieler 2"] }),
    game,
    input: r.input === "visit" ? "visit" : "dart",
    stats: r.stats && typeof r.stats === "object" ? r.stats : {},
    played: +r.played || 0,
    history: Array.isArray(r.history) ? r.history.filter(e => e && e.t).slice(0, MAX_HISTORY) : []
  };
}

const modeLine = cfg => cfg.mode === "cricket"
  ? "Cricket" + (cfg.bestOf > 1 ? " · Best of " + cfg.bestOf : "")
  : cfg.mode + " · " + OUT_NAME[cfg.out] + (cfg.in === "double" ? " · Double-In" : "") + (cfg.bestOf > 1 ? " · Best of " + cfg.bestOf : "");

export function mount(root, ctx) {
  const { h } = ctx;
  const rec = normRecord(ctx.record);
  const wake = U.wakeLock();
  const view = h("div", { class: "bar-view" });       // wird bei jedem Zeichnen neu gefüllt
  const wrap = h("div", { class: "bar bar-dart" }, view);
  const layer = h("div", { class: "bar-layer" });      // Fenster liegen hier, damit Neuzeichnen sie nicht entfernt
  root.append(wrap, layer);
  const flash = U.flasher(wrap);
  const fit = U.fitHeight(wrap);
  let screen = rec.game ? "play" : "lobby";
  let mod = 1;               // Single / Double / Triple für den nächsten Dart
  let setup = { ...rec.cfg, players: rec.cfg.players.slice() };
  let winDlg = null;         // offenes Leg-/Sieg-Fenster
  let typed = "", typedTimer = 0;   // Tastatur am PC: Ziffern sammeln („2“ „0“ → 20)
  let vtyped = "";                  // Aufnahme-Eingabe: getippte Summe

  const save = () => ctx.save(rec);
  const state = () => M.play(rec.game.cfg, rec.game.throws);

  // ------------------------------------------------------------------
  // Zeichnen
  // ------------------------------------------------------------------
  function draw() {
    if (screen === "play" && !rec.game) screen = "lobby";
    wrap.classList.toggle("is-play", screen === "play");
    if (screen === "play") { wake.on(); view.replaceChildren(playView()); syncWinDialog(); }
    else { wake.off(); closeWin(); view.replaceChildren(lobbyView()); }
    fit.update();
  }

  // ------------------------------------------------------------------
  // Übersicht
  // ------------------------------------------------------------------
  function lobbyView() {
    const x01 = setup.mode !== "cricket";
    const box = h("div", { class: "bar-lobby" });
    if (rec.game) box.appendChild(runningCard());
    box.appendChild(h("h2", { class: "bar-h2" }, rec.game ? "Neues Spiel" : "Spiel einstellen"));
    box.appendChild(U.label(h, "Spiel"));
    box.appendChild(U.segmented(h, MODE_OPTS, setup.mode, v => { setup.mode = v; draw(); }, { label: "Spiel" }));
    if (x01) {
      box.appendChild(U.label(h, "Beenden mit"));
      box.appendChild(U.segmented(h, OUT_OPTS, setup.out, v => { setup.out = v; draw(); }, { label: "Beenden mit" }));
      box.appendChild(h("p", { class: "bar-hint-s" }, OUT_HINT[setup.out]));
      box.appendChild(U.label(h, "Beginnen mit"));
      box.appendChild(U.segmented(h, IN_OPTS, setup.in, v => { setup.in = v; draw(); }, { label: "Beginnen mit" }));
      box.appendChild(h("p", { class: "bar-hint-s" }, IN_HINT[setup.in]));
    } else {
      box.appendChild(h("p", { class: "bar-hint-s" }, "Felder 15 bis 20 und Bull je dreimal treffen. Wer ein Feld zu hat, punktet dort, bis alle anderen es auch zu haben. Gewonnen hat, wer alles zu hat und vorn liegt."));
    }
    box.appendChild(U.label(h, "Legs"));
    box.appendChild(U.segmented(h, LEG_OPTS, setup.bestOf, v => { setup.bestOf = v; draw(); }, { label: "Legs" }));
    box.appendChild(U.label(h, "Spieler · " + setup.players.length));
    box.appendChild(playerList());
    box.appendChild(h("button", { type: "button", class: "btn bar-go", onclick: start }, rec.game ? "Neues Spiel starten" : "Los geht's"));
    box.append(...U.awakeNote(h, "Am PC geht auch die Tastatur: Zahl tippen (2 0 = 20), D/T = Double/Triple, B = Bull, X = daneben, ⌫ = zurück.").filter(Boolean));
    const st = statsBlock();
    if (st) box.appendChild(st);
    const hi = historyBlock();
    if (hi) box.appendChild(hi);
    return box;
  }

  function runningCard() {
    const st = state();
    const g = rec.game;
    const who = st.players.map(p => st.kind === "cricket" ? p.name + " " + p.score : p.name + " " + p.rest).join(" · ");
    const line = st.winner != null ? st.players[st.winner].name + " hat gewonnen – noch nicht abgeschlossen"
      : (g.cfg.bestOf > 1 ? "Leg " + (st.leg + 1) + " · " : "") + st.players[st.cur].name + " ist dran";
    return h("div", { class: "bar-run" },
      h("div", { class: "bar-run-t" }, "🎯 Laufendes Spiel"),
      h("div", { class: "bar-run-l" }, modeLine(g.cfg)),
      h("div", { class: "bar-run-s" }, who),
      h("div", { class: "bar-run-s muted" }, line),
      h("div", { class: "bar-run-b" },
        h("button", { type: "button", class: "btn", onclick: () => { screen = "play"; draw(); } }, "Weiterspielen"),
        h("button", { type: "button", class: "btn ghost", onclick: () => U.confirm(h, layer, {
          title: "Spiel beenden?", text: "Das laufende Spiel wird verworfen und nicht in der Statistik gezählt.",
          yes: "Verwerfen", danger: true, run: () => { rec.game = null; save(); draw(); }
        }) }, "Verwerfen")));
  }

  function playerList() {
    const list = h("div", { class: "bar-plist" });
    setup.players.forEach((name, i) => {
      const input = h("input", {
        class: "bar-pname", type: "text", value: name, maxlength: "24", autocomplete: "off", enterkeyhint: "next",
        "aria-label": "Name Spieler " + (i + 1), placeholder: "Spieler " + (i + 1),
        oninput: e => { setup.players[i] = e.target.value; },
        onfocus: e => { if (/^Spieler \d+$/.test(e.target.value)) e.target.select(); },   // Vorgabe gleich überschreiben
        onkeydown: e => {
          if (e.key !== "Enter") return;
          e.preventDefault();
          const next = list.querySelectorAll(".bar-pname")[i + 1];
          if (next) next.focus(); else e.target.blur();
        }
      });
      list.appendChild(h("div", { class: "bar-prow" },
        h("span", { class: "bar-pnum", style: { background: U.COLORS[i % U.COLORS.length] } }, String(i + 1)),
        input,
        i > 0 ? U.iconBtn(h, "up", "Nach oben (wirft früher)", () => { const p = setup.players; [p[i - 1], p[i]] = [p[i], p[i - 1]]; draw(); }) : null,
        setup.players.length > 1 ? U.iconBtn(h, "close", "Spieler " + (i + 1) + " entfernen", () => { setup.players.splice(i, 1); draw(); }) : null));
    });
    if (setup.players.length < M.MAX_PLAYERS) {
      list.appendChild(h("button", { type: "button", class: "bar-padd", onclick: () => {
        setup.players.push("");
        draw();
        const all = wrap.querySelectorAll(".bar-pname");
        if (all.length) all[all.length - 1].focus();
      } }, "+ Spieler"));
      // Bekannte Namen zum schnellen Hinzufügen
      const inList = new Set(setup.players.map(U.key));
      const known = Object.values(rec.stats).filter(s => s && s.name && !inList.has(U.key(s.name)))
        .sort((a, b) => (b.t || 0) - (a.t || 0) || (b.games || 0) - (a.games || 0)).slice(0, 8);
      if (known.length) {
        list.appendChild(h("div", { class: "bar-chips" }, h("span", { class: "bar-chips-l" }, "Zuletzt:"),
          known.map(s => h("button", { type: "button", class: "bar-chip", onclick: () => {
            const empty = setup.players.findIndex(p => !String(p).trim());
            if (empty >= 0) setup.players[empty] = s.name; else setup.players.push(s.name);
            draw();
          } }, "+ " + s.name))));
      }
    }
    return list;
  }

  function statsBlock() {
    const rows = Object.values(rec.stats).filter(s => s && s.games > 0)
      .sort((a, b) => b.games - a.games || String(a.name).localeCompare(String(b.name), "de"));
    if (!rows.length) return null;
    return h("div", { class: "bar-sec" },
      h("h2", { class: "bar-h2" }, "Statistik"),
      h("div", { class: "bar-stats" }, rows.map(s => {
        const parts = [];
        if (s.darts > 0) {
          parts.push("Ø " + U.fmt1(M.average(s.points, s.darts)));
          if (s.bestAvg) parts.push("bester Ø " + U.fmt1(s.bestAvg));
          if (s.bestCheckout) parts.push("Checkout " + s.bestCheckout);
          if (s.n180) parts.push(s.n180 + "× 180");
        }
        if (s.cGames) parts.push("Cricket-MPR " + U.fmt2(s.bestMpr || 0));
        return h("div", { class: "bar-stat" },
          h("div", { class: "bar-stat-n" }, h("b", null, s.name), h("span", null, U.plural(s.games, "Spiel", "Spiele") + " · " + U.plural(s.wins || 0, "Sieg", "Siege"))),
          parts.length ? h("div", { class: "bar-stat-d" }, parts.join(" · ")) : null);
      })),
      h("button", { type: "button", class: "bar-link", onclick: () => U.confirm(h, layer, {
        title: "Statistik löschen?", text: "Alle Zahlen und die letzten Spiele werden gelöscht. Ein laufendes Spiel bleibt.",
        yes: "Löschen", danger: true, run: () => { rec.stats = {}; rec.history = []; rec.played = 0; save(); draw(); }
      }) }, "Statistik löschen"));
  }

  function historyBlock() {
    if (!rec.history.length) return null;
    return h("div", { class: "bar-sec" },
      h("h2", { class: "bar-h2" }, "Letzte Spiele"),
      h("div", { class: "bar-hist" }, rec.history.map(e => {
        const names = Array.isArray(e.names) ? e.names : [];
        const cr = e.mode === "cricket";
        const num = a => cr ? U.fmt2(a || 0) : U.fmt1(a || 0);
        const tag = cr ? "MPR " : "Ø ";
        let res;
        if (names.length === 1) res = names[0] + (e.avg && e.avg[0] ? " · " + tag + num(e.avg[0]) : "");
        else if (names.length === 2 && Array.isArray(e.legs)) res = names[0] + " " + e.legs[0] + ":" + e.legs[1] + " " + names[1];
        else res = (e.winner || "?") + " gewinnt · " + names.length + " Spieler";
        const avg = names.length > 1 && Array.isArray(e.avg) && e.avg.some(Boolean) ? tag + e.avg.map(num).join(" / ") : "";
        return h("div", { class: "bar-hrow" },
          h("div", { class: "bar-hrow-t" }, U.when(e.t) + " · " + modeLine({ mode: e.mode, out: e.out || "double", in: e.in, bestOf: e.bestOf || 1 })),
          h("div", { class: "bar-hrow-r" }, h("b", null, res), avg ? h("span", null, " · " + avg) : null));
      })));
  }

  function start() {
    const players = U.cleanNames(setup.players.filter(p => String(p).trim()).length ? setup.players.filter(p => String(p).trim()) : ["Spieler 1"]);
    const cfg = M.config({ ...setup, players, first: 0 });
    const go = () => {
      rec.cfg = { ...cfg, first: 0 };
      setup = { ...rec.cfg, players: cfg.players.slice() };
      rec.game = { cfg, throws: [], t0: Date.now(), ack: 0 };
      mod = 1;
      save();
      screen = "play";
      draw();
    };
    if (rec.game && state().winner != null) { recordGame(state()); go(); }   // gewonnenes Spiel erst noch zählen
    else if (rec.game && rec.game.throws.length) {
      U.confirm(h, layer, { title: "Neues Spiel starten?", text: "Das laufende Spiel wird verworfen.", yes: "Neues Spiel", run: go });
    } else go();
  }

  // ------------------------------------------------------------------
  // Spiel
  // ------------------------------------------------------------------
  function playView() {
    const st = state();
    const g = rec.game, cfg = st.cfg, x01 = st.kind === "x01";
    const headT = (x01 ? cfg.mode + " · " + OUT_NAME[cfg.out] : "Cricket") + (cfg.bestOf > 1 ? " · Leg " + (st.leg + 1) : "");
    const head = h("div", { class: "bar-head" },
      h("button", { type: "button", class: "bar-back", onclick: () => { screen = "lobby"; draw(); }, title: "Zur Übersicht – das Spiel bleibt gemerkt" }, U.icon("back"), "Übersicht"),
      h("div", { class: "bar-head-t" }, headT),
      U.iconBtn(h, "undo", "Letzten Dart zurücknehmen", undo, g.throws.length ? "" : "off"));
    const top = x01 ? x01Players(st) : cricketBoard(st);
    const visit = x01 && rec.input === "visit";
    const inMode = x01 && st.winner == null ? h("div", { class: "bar-inmode" + (st.turn.length ? " off" : "") },
      U.segmented(h, [{ id: "dart", label: "Je Dart" }, { id: "visit", label: "Ganze Aufnahme" }], rec.input, setInput, { label: "Eingabe", small: true })) : null;
    return h("div", { class: "bar-play" + (x01 ? "" : " is-cricket") }, head, top, turnBox(st), inMode, visit ? visitKeys(st) : keypad(x01));
  }

  /** Eingabe umstellen: jeder Dart einzeln oder die Summe der Aufnahme (nur zwischen zwei Aufnahmen) */
  function setInput(v) {
    if (state().turn.length) { flash("Erst diese Aufnahme fertig eintragen"); return; }
    rec.input = v === "visit" ? "visit" : "dart";
    vtyped = ""; mod = 1;
    save(); draw();
  }

  /** Ziffernblock für die Summe einer Aufnahme (X01) – mit häufigen Summen und Checkout zum Antippen */
  function visitKeys(st) {
    const cur = st.players[st.cur], out = st.cfg.out;
    const co = cur.inn && cur.rest <= 180 && [1, 2, 3].some(k => M.checkout(cur.rest, k, out)) ? cur.rest : null;
    const quick = [26, 45, 60, 100, 140, 180].filter(v => v !== co).slice(co ? -5 : 0);
    const key = (label, run, cls = "", aria) => h("button", { type: "button", class: "bar-key " + cls, "aria-label": aria || String(label), onclick: run }, label);
    return h("div", { class: "bar-keys visit" },
      h("div", { class: "bar-vquick" },
        co ? key("✓ " + co, () => { vtyped = String(co); commitVisit(); }, "co", "Checkout " + co) : null,
        quick.map(v => key(String(v), () => { vtyped = String(v); commitVisit(); }, "q"))),
      h("div", { class: "bar-vnums" },
        [1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => key(String(n), () => typeVisit(String(n)))),
        key(U.icon("back"), () => { if (vtyped) { vtyped = vtyped.slice(0, -1); draw(); } else undo(); }, "del", vtyped ? "Ziffer löschen" : "Letzte Eingabe zurücknehmen"),
        key("0", () => typeVisit("0")),
        key("OK", commitVisit, "ok", "Eintragen")));
  }
  function typeVisit(d) {
    const next = (vtyped === "0" ? "" : vtyped) + d;
    if (+next > 180) { flash("Mehr als 180 geht nicht", "bad"); return; }
    vtyped = next;
    U.buzz(5);
    draw();
  }
  function commitVisit() {
    if (!rec.game || screen !== "play") return;
    const st = state();
    if (st.winner != null) return;
    if (!vtyped) { flash("Erst die Punkte eintippen – 0 für keinen Treffer"); return; }
    const t = +vtyped, cur = st.players[st.cur], out = st.cfg.out;
    if (!M.visitOk(t)) { flash(t + " geht mit drei Darts nicht", "bad"); vtyped = ""; draw(); return; }
    const push = k => {
      rec.game.throws.push(M.packVisit(t, k));
      vtyped = "";
      U.buzz();
      save();
      const s2 = state();
      if (s2.last && s2.last.type === "bust" && s2.last.at === rec.game.throws.length) flash("Überworfen – " + cur.name + " bleibt bei " + s2.last.rest, "bad");
      draw();
    };
    if (cur.inn && t === cur.rest) {
      // Checkout: mit wie vielen Darts? (zählt für den Schnitt)
      const ks = [1, 2, 3].filter(k => M.checkout(t, k, out));
      if (!ks.length) { flash(t + " kann man " + (out === "double" ? "mit Double-Out " : out === "master" ? "mit Master-Out " : "") + "nicht auschecken", "bad"); vtyped = ""; draw(); return; }
      if (ks[0] === 3) { push(3); return; }
      U.dialog(h, layer, { emoji: "🎯", title: "Ausgemacht mit " + t + "!", text: "Mit dem wievielten Dart?", buttons: ks.map(k => ({ label: k + ". Dart", kind: k === 3 ? undefined : "ghost", run: () => push(k) })) });
      return;
    }
    push(3);
  }

  function x01Players(st) {
    const n = st.players.length;
    const size = n <= 2 ? "big" : n <= 4 ? "mid" : "small";
    const legs = p => st.cfg.bestOf > 1 ? "●".repeat(p.legs) + "○".repeat(Math.max(0, st.need - p.legs)) : "";
    return h("div", { class: "bar-dps " + size + (n === 1 ? " solo" : "") }, st.players.map((p, i) => {
      const on = i === st.cur && st.winner == null;
      return h("div", { class: "bar-dp" + (on ? " on" : "") + (!p.inn ? " out" : ""), vars: { "--pc": U.COLORS[i % U.COLORS.length] } },
        h("div", { class: "bar-dp-top" },
          h("span", { class: "bar-dp-name" }, p.name),
          legs(p) ? h("span", { class: "bar-dp-legs", "aria-label": p.legs + " Legs" }, legs(p)) : null),
        h("div", { class: "bar-dp-rest" }, String(p.rest)),
        size !== "small" ? h("div", { class: "bar-dp-stat" }, "Ø " + U.fmt1(M.average(p.points, p.darts)) + " · " + U.plural(p.legDarts, "Dart", "Darts")) : null);
    }));
  }

  function markSvg(k) {
    const NS = "http://www.w3.org/2000/svg";
    const s = document.createElementNS(NS, "svg");
    s.setAttribute("viewBox", "0 0 24 24");
    s.setAttribute("class", "bar-mk k" + k);
    s.setAttribute("aria-hidden", "true");
    const line = (x1, y1, x2, y2) => {
      const l = document.createElementNS(NS, "line");
      for (const [a, v] of Object.entries({ x1, y1, x2, y2 })) l.setAttribute(a, v);
      s.appendChild(l);
    };
    if (k >= 1) line(6.5, 17.5, 17.5, 6.5);
    if (k >= 2) line(6.5, 6.5, 17.5, 17.5);
    if (k >= 3) {
      const c = document.createElementNS(NS, "circle");
      c.setAttribute("cx", "12"); c.setAttribute("cy", "12"); c.setAttribute("r", "10");
      s.appendChild(c);
    }
    return s;
  }

  function cricketBoard(st) {
    const n = st.players.length, two = n === 2;
    const fieldName = f => f === 25 ? "Bull" : String(f);
    const legs = p => st.cfg.bestOf > 1 ? "●".repeat(p.legs) + "○".repeat(Math.max(0, st.need - p.legs)) : "";
    const headCell = (p, i) => h("div", { class: "bar-ck-p" + (i === st.cur && st.winner == null ? " on" : "") },
      h("span", { class: "bar-ck-name" }, p.name),
      h("b", { class: "bar-ck-score" }, String(p.score)),
      legs(p) ? h("span", { class: "bar-dp-legs" }, legs(p)) : null);
    const markCell = (p, f) => h("div", { class: "bar-ck-m" + (p.marks[f] >= 3 ? " closed" : ""), "aria-label": p.name + ": " + p.marks[f] + " von 3" }, p.marks[f] ? markSvg(p.marks[f]) : null);
    const cells = [];
    if (two) {
      cells.push(headCell(st.players[0], 0), h("div", { class: "bar-ck-f head" }), headCell(st.players[1], 1));
      for (const f of M.CRICKET) {
        const dead = M.deadField(st, f) ? " dead" : "";
        cells.push(markCell(st.players[0], f), h("div", { class: "bar-ck-f" + dead }, fieldName(f)), markCell(st.players[1], f));
      }
    } else {
      cells.push(h("div", { class: "bar-ck-f head" }), ...st.players.map(headCell));
      for (const f of M.CRICKET) {
        const dead = M.deadField(st, f) ? " dead" : "";
        cells.push(h("div", { class: "bar-ck-f" + dead }, fieldName(f)), ...st.players.map(p => markCell(p, f)));
      }
    }
    return h("div", {
      class: "bar-ck" + (two ? " two" : ""),
      style: { gridTemplateColumns: two ? "1fr 64px 1fr" : "48px repeat(" + n + ", minmax(0, 1fr))" }
    }, cells);
  }

  function turnBox(st) {
    const x01 = st.kind === "x01";
    const cur = st.players[st.cur];
    const left = 3 - st.turn.length;
    const slots = [0, 1, 2].map(i => {
      const t = st.turn[i];
      return h("span", { class: "bar-slot" + (t ? "" : " empty") + (t && !t.d.m ? " miss" : "") }, t ? M.label(t.d) : "");
    });
    let sum = "";
    if (st.turn.length) {
      const v = st.turn.reduce((s, t) => s + t.v, 0);
      sum = x01 ? String(v) : v ? "+" + v : "";
    }
    let hint = "", tone = "muted";
    const lastTxt = () => {
      const L = st.last;
      if (!L || st.turn.length || (L.type !== "turn" && L.type !== "bust")) return "";
      const who = st.players[L.player].name;
      if (L.visit) return who + ": " + L.total + (L.type === "bust" ? " – überworfen" : "");
      if (L.type === "bust") return who + ": " + L.darts.map(M.label).join(" · ") + " – überworfen";
      if (x01) return who + ": " + L.darts.map(M.label).join(" · ") + " = " + L.total;
      return who + ": " + L.darts.map(M.label).join(" · ") + (L.marks ? " · " + U.plural(L.marks, "Treffer", "Treffer") : "");
    };
    if (st.winner != null) { hint = st.players[st.winner].name + " hat gewonnen"; tone = "ok"; }
    else if (x01) {
      const route = cur.inn ? M.checkoutText(cur.rest, left, st.cfg.out) : null;
      if (!cur.inn) { hint = cur.name + " braucht zuerst ein Double"; tone = "warn"; }
      else if (route) { hint = "Checkout: " + route; tone = "ok"; }
      else if (cur.rest <= M.maxCheckout(st.cfg.out) && !(cur.rest === 1 && st.cfg.out !== "single")) {
        hint = "Kein Checkout mit " + U.plural(left, "Dart", "Darts") + " – vorbereiten";
      } else hint = lastTxt() || cur.name + " ist dran";
    } else {
      const open = M.CRICKET.filter(f => cur.marks[f] < 3).map(f => f === 25 ? "Bull" : f);
      hint = lastTxt() || (open.length ? cur.name + " · offen: " + open.join(" · ") : cur.name + " hat alles zu – jetzt punkten");
    }
    const visit = x01 && rec.input === "visit" && st.winner == null;
    return h("div", { class: "bar-turn" },
      visit ? h("div", { class: "bar-slots" }, h("span", { class: "bar-vin" + (vtyped ? "" : " empty") }, vtyped || "Punkte dieser Aufnahme"))
        : h("div", { class: "bar-slots" }, slots, h("span", { class: "bar-sum" }, sum)),
      h("div", { class: "bar-hint " + tone, "aria-live": "polite" }, hint));
  }

  function keypad(x01) {
    const pre = mod === 3 ? "T" : mod === 2 ? "D" : "";
    const nums = x01 ? Array.from({ length: 20 }, (_, i) => i + 1) : [20, 19, 18, 17, 16, 15];
    return h("div", { class: "bar-keys" + (x01 ? "" : " few") + (mod > 1 ? " m" + mod : "") },
      h("div", { class: "bar-mods" }, [1, 2, 3].map(m => h("button", {
        type: "button", class: "bar-mod m" + m + (mod === m ? " on" : ""), "aria-pressed": String(mod === m),
        onclick: () => { mod = mod === m && m !== 1 ? 1 : m; draw(); }
      }, MOD_NAME[m]))),
      h("div", { class: "bar-nums" }, nums.map(n => h("button", {
        type: "button", class: "bar-key", "aria-label": MOD_NAME[mod] + " " + n, onclick: () => hit(mod, n)
      }, pre + n))),
      h("div", { class: "bar-extra" },
        h("button", { type: "button", class: "bar-key", "aria-label": "25", onclick: () => hit(1, 25) }, "25"),
        h("button", { type: "button", class: "bar-key bull", "aria-label": "Bull, 50", onclick: () => hit(2, 25) }, "Bull"),
        h("button", { type: "button", class: "bar-key miss", "aria-label": "Daneben, 0", onclick: () => hit(0, 0) }, "Daneben")));
  }

  // ------------------------------------------------------------------
  // Eingabe
  // ------------------------------------------------------------------
  function hit(m, n) {
    if (!rec.game || screen !== "play") return;
    if (state().winner != null) return;
    if (n === 25 && m === 3) m = 1;
    if (m === 0) n = 0;
    rec.game.throws.push(M.pack({ m, n }));
    mod = 1;
    U.buzz();
    save();
    const st = state();
    if (st.last && st.last.at === rec.game.throws.length && st.last.type === "bust") {
      flash("Überworfen – " + st.players[st.last.player].name + " bleibt bei " + st.last.rest, "bad");
    }
    draw();
  }

  function undo() {
    if (vtyped) { vtyped = ""; draw(); return; }
    if (!rec.game || !rec.game.throws.length) return;
    rec.game.throws.pop();
    if (rec.game.ack > rec.game.throws.length) rec.game.ack = 0;
    mod = 1;
    save();
    draw();
  }

  // ------------------------------------------------------------------
  // Leg gewonnen / Spiel gewonnen
  // ------------------------------------------------------------------
  function closeWin() { if (winDlg) { const d = winDlg; winDlg = null; d.close(); } }

  function syncWinDialog() {
    const g = rec.game, st = state();
    const L = st.last;
    const show = L && (L.type === "leg" || L.type === "match") && L.at === g.throws.length && g.ack !== g.throws.length;
    if (!show) { closeWin(); return; }
    if (winDlg && winDlg.at === g.throws.length) return;
    closeWin();
    const p = st.players[L.player];
    const solo = st.players.length === 1;
    const x01 = st.kind === "x01";
    const legsLine = st.cfg.bestOf > 1 ? " · Legs " + st.players.map(q => q.legs).join(":") : "";
    const detail = x01
      ? (L.dart ? "Ausgemacht mit " + M.label(L.dart) + " nach " : "Checkout " + L.checkout + " nach ") + U.plural(L.darts, "Dart", "Darts") + " · Ø " + U.fmt1(L.avg) + legsLine
      : "Alles zu nach " + U.plural(L.darts, "Dart", "Darts") + " · " + L.score + " Punkte · MPR " + U.fmt2(L.mpr) + legsLine;
    const match = L.type === "match";
    const title = match ? (solo ? "Geschafft!" : p.name + " gewinnt!") : p.name + " holt das Leg";
    const body = match && !solo ? matchSummary(st) : null;
    const buttons = match ? [
      { label: L.dart ? "↶ Letzter Dart" : "↶ Zurück", kind: "link", run: () => { winDlg = null; undo(); } },
      { label: "Fertig", kind: "ghost", run: () => { winDlg = null; finish(false); } },
      { label: "Revanche", run: () => { winDlg = null; finish(true); } }
    ] : [
      { label: L.dart ? "↶ Letzter Dart" : "↶ Zurück", kind: "link", run: () => { winDlg = null; undo(); } },
      { label: "Nächstes Leg", run: () => { winDlg = null; g.ack = g.throws.length; save(); draw(); } }
    ];
    const d = U.dialog(h, layer, { emoji: match ? "🏆" : "🎯", title, text: detail, body, buttons, dismiss: false });
    winDlg = { at: g.throws.length, close: d.close };
  }

  function matchSummary(st) {
    const x01 = st.kind === "x01";
    return h("div", { class: "bar-msum" }, st.players.map((p, i) => h("div", { class: "bar-msum-r" + (i === st.winner ? " win" : "") },
      h("span", { class: "bar-msum-n" }, p.name),
      h("span", null, x01
        ? "Ø " + U.fmt1(M.average(p.points, p.darts)) + (p.bestCheckout ? " · CO " + p.bestCheckout : "") + (p.n180 ? " · " + p.n180 + "×180" : "")
        : "MPR " + U.fmt2(M.mpr(p.hits, p.darts))),
      st.cfg.bestOf > 1 ? h("b", null, String(p.legs)) : null)));
  }

  /** Gewonnenes Spiel in die Statistik übernehmen; Revanche = gleiche Einstellungen, der Nächste fängt an */
  function finish(again) {
    const st = state();
    const t = recordGame(st);
    const cfg = st.cfg;
    if (again) {
      rec.game = { cfg: { ...cfg, first: (cfg.first + 1) % cfg.players.length }, throws: [], t0: t, ack: 0 };
      screen = "play";
    } else {
      rec.game = null;
      screen = "lobby";
    }
    mod = 1;
    save();
    draw();
    if (!again) ctx.toast("Ergebnis in der Statistik gespeichert");
  }

  function recordGame(st) {
    const res = M.results(st);
    const t = Date.now();
    const solo = res.length === 1;
    for (const r of res) {
      const k = U.key(r.name);
      const o = rec.stats[k] || (rec.stats[k] = { name: r.name, games: 0, wins: 0, legs: 0, darts: 0, points: 0, bestAvg: 0, bestCheckout: 0, n180: 0, high: 0, cGames: 0, bestMpr: 0 });
      o.name = r.name; o.t = t;
      o.games = (o.games || 0) + 1;
      if (r.won && !solo) o.wins = (o.wins || 0) + 1;
      o.legs = (o.legs || 0) + r.legs;
      if (st.kind === "x01") {
        o.darts = (o.darts || 0) + r.darts;
        o.points = (o.points || 0) + r.points;
        o.bestAvg = Math.max(o.bestAvg || 0, r.avg);
        o.bestCheckout = Math.max(o.bestCheckout || 0, r.bestCheckout);
        o.n180 = (o.n180 || 0) + r.n180;
        o.high = Math.max(o.high || 0, r.high);
      } else {
        o.cGames = (o.cGames || 0) + 1;
        o.bestMpr = Math.max(o.bestMpr || 0, r.mpr);
      }
    }
    const cfg = st.cfg;
    rec.played++;
    rec.history = pushHistory(rec.history, {
      t, mode: cfg.mode, out: cfg.out, in: cfg.in, bestOf: cfg.bestOf, names: res.map(r => r.name),
      winner: st.winner != null ? res[st.winner].name : null, legs: res.map(r => r.legs),
      avg: res.map(r => st.kind === "x01" ? r.avg : r.mpr)
    }, MAX_HISTORY);
    return t;
  }

  // ------------------------------------------------------------------
  // Tastatur am PC: Ziffern (2 0 → 20, 2 5 → 25), d/t = Double/Triple, b = Bull, x/0 = daneben, ⌫ = zurück
  // ------------------------------------------------------------------
  const commitTyped = () => {
    clearTimeout(typedTimer); typedTimer = 0;
    if (!typed) return;
    const n = +typed; typed = "";
    if (n === 25) hit(1, 25);
    else if (n >= 1 && n <= 20) hit(mod, n);
  };
  const offKeys = U.keys(wrap, ctx, e => {
    if (screen !== "play" || !rec.game) return false;
    const k = e.key;
    if (rec.input === "visit" && state().kind === "x01" && !e.ctrlKey) {
      if (/^[0-9]$/.test(k)) { typeVisit(k); return true; }
      if (k === "Enter") { commitVisit(); return true; }
      if (k === "Backspace") { if (vtyped) { vtyped = vtyped.slice(0, -1); draw(); } else undo(); return true; }
    }
    if ((e.ctrlKey && (k === "z" || k === "Z")) || (k === "Backspace" && !typed)) { undo(); return true; }
    if (e.ctrlKey) return false;
    if (k === "Backspace") { typed = ""; clearTimeout(typedTimer); return true; }
    if (k === "d" || k === "D") { mod = mod === 2 ? 1 : 2; draw(); return true; }
    if (k === "t" || k === "T") { mod = mod === 3 ? 1 : 3; draw(); return true; }
    if (k === "s" || k === "S") { mod = 1; draw(); return true; }
    if (k === "b" || k === "B") { hit(2, 25); return true; }
    if (k === "x" || k === "X" || k === "-") { hit(0, 0); return true; }
    if (k === "Enter") { commitTyped(); return true; }
    if (/^[0-9]$/.test(k)) {
      if (!typed && k === "0") { hit(0, 0); return true; }
      typed += k;
      const n = +typed;
      // „1“ und „2“ können noch weitergehen (10–19, 20, 25) – kurz warten
      if (typed.length === 1 && (n === 1 || n === 2)) { clearTimeout(typedTimer); typedTimer = setTimeout(commitTyped, 650); }
      else if (n === 25 || (n >= 1 && n <= 20)) commitTyped();
      else { typed = ""; clearTimeout(typedTimer); }
      return true;
    }
    return false;
  });

  draw();
  return {
    destroy() {
      clearTimeout(typedTimer);
      offKeys();
      closeWin();
      layer.remove();
      fit.destroy();
      wake.destroy();
    }
  };
}
