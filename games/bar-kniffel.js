// =====================================================================
// Würfelblock (Kniffel) – der bekannte Block: oberer Teil mit Bonus ab 63, unterer Teil,
// Summen automatisch, Eintragen per Antippen mit passenden Vorschlägen. Für 1–8 Spieler.
// Mit echten Würfeln oder mit Würfeln in der App (5 Würfel, 3 Würfe, Würfel halten; ein Tipp trägt die Punkte ein).
// Bausteine: bar-ui.js · Stile: games.css (bar-)
//
// Spielstand (über ctx.save):
//   { v: 1, game: { players, sheet: [{ [Feld]: Punkte } je Spieler], t0, roll } | null,
//     roll: Würfel in der App { p: Spieler, d: [5 × 0–6], hold: [5 × bool], left: 0–3 } (nur mit dice),
//     last: { players } (Vorschlag fürs nächste Mal), dice: true = in der App würfeln, played,
//     stats: { [name klein]: { name, games, wins, best, total, kniffel, bonus, t } },
//     history: [{ t, names, totals, winner }] (neueste zuerst, höchstens 12) }
// =====================================================================
import * as U from "./bar-ui.js?v=1";
import { pushHistory } from "./stats.js?v=1";

const MAX_PLAYERS = 8, MAX_HISTORY = 12;
export const BONUS_AT = 63, BONUS = 35;

/** Felder in der Reihenfolge des Blocks. kind: up = Augenzahl × Anzahl, sum = Summe aller Augen, fix = fester Wert */
export const CATS = [
  { id: "ones", label: "Einser", short: "1er", kind: "up", face: 1 },
  { id: "twos", label: "Zweier", short: "2er", kind: "up", face: 2 },
  { id: "threes", label: "Dreier", short: "3er", kind: "up", face: 3 },
  { id: "fours", label: "Vierer", short: "4er", kind: "up", face: 4 },
  { id: "fives", label: "Fünfer", short: "5er", kind: "up", face: 5 },
  { id: "sixes", label: "Sechser", short: "6er", kind: "up", face: 6 },
  { id: "three", label: "Dreierpasch", short: "3er-P.", kind: "sum", hint: "alle Augen zählen" },
  { id: "four", label: "Viererpasch", short: "4er-P.", kind: "sum", hint: "alle Augen zählen" },
  { id: "full", label: "Full House", short: "Full H.", kind: "fix", value: 25 },
  { id: "small", label: "Kleine Straße", short: "Kl. Str.", kind: "fix", value: 30 },
  { id: "large", label: "Große Straße", short: "Gr. Str.", kind: "fix", value: 40 },
  { id: "kniffel", label: "Kniffel", short: "Kniffel", kind: "fix", value: 50 },
  { id: "chance", label: "Chance", short: "Chance", kind: "sum", hint: "alle Augen zählen" }
];
const UPPER = CATS.filter(c => c.kind === "up");
const LOWER = CATS.filter(c => c.kind !== "up");
export const FIELDS = CATS.length;

/** Erlaubte Werte eines Feldes (0 = gestrichen) */
export function options(cat) {
  if (cat.kind === "up") return [1, 2, 3, 4, 5].map(k => k * cat.face);
  if (cat.kind === "sum") return Array.from({ length: 26 }, (_, i) => i + 5);
  return [cat.value];
}
export const allowed = (cat, v) => v === 0 || options(cat).includes(v);

/** Punkte, die fünf Würfel in einem Feld bringen (0 = passt nicht, also streichen) */
export function scoreOf(cat, dice) {
  const d = (dice || []).filter(x => x >= 1 && x <= 6);
  if (d.length !== 5) return 0;
  const cnt = [0, 0, 0, 0, 0, 0, 0];
  for (const x of d) cnt[x]++;
  const sum = d.reduce((a, b) => a + b, 0), most = Math.max(...cnt);
  const run = need => { for (let a = 1; a + need - 1 <= 6; a++) { let ok = true; for (let k = 0; k < need; k++) if (!cnt[a + k]) ok = false; if (ok) return true; } return false; };
  switch (cat.id) {
    case "three": return most >= 3 ? sum : 0;
    case "four": return most >= 4 ? sum : 0;
    case "full": return cnt.includes(3) && cnt.includes(2) ? cat.value : 0;
    case "small": return run(4) ? cat.value : 0;
    case "large": return run(5) ? cat.value : 0;
    case "kniffel": return most === 5 ? cat.value : 0;
    case "chance": return sum;
    default: return cat.kind === "up" ? cnt[cat.face] * cat.face : 0;
  }
}
const freshRoll = p => ({ p, d: [0, 0, 0, 0, 0], hold: [false, false, false, false, false], left: 3 });
function normRoll(r) {
  if (!r || typeof r !== "object" || !Array.isArray(r.d) || r.d.length !== 5) return null;
  const d = r.d.map(x => Number.isInteger(x) && x >= 1 && x <= 6 ? x : 0);
  const left = d.some(x => !x) ? 3 : Math.max(0, Math.min(3, Math.round(+r.left || 0)));
  return { p: Math.max(0, Math.round(+r.p || 0)), d, hold: d.map((x, i) => !!x && !!(r.hold && r.hold[i])), left };
}

/** Summen eines Zettels */
export function totals(sheet) {
  sheet = sheet || {};
  const val = c => Number.isFinite(sheet[c.id]) ? sheet[c.id] : 0;
  const upper = UPPER.reduce((s, c) => s + val(c), 0);
  const upperDone = UPPER.every(c => Number.isFinite(sheet[c.id]));
  const bonus = upper >= BONUS_AT ? BONUS : 0;
  const lower = LOWER.reduce((s, c) => s + val(c), 0);
  const filled = CATS.filter(c => Number.isFinite(sheet[c.id])).length;
  return { upper, bonus, upperTotal: upper + bonus, lower, total: upper + bonus + lower, filled, upperDone, missing: Math.max(0, BONUS_AT - upper) };
}

/** Wer ist dran: der erste Spieler mit den wenigsten Einträgen (null, wenn alle fertig sind) */
export function current(game) {
  const f = game.sheet.map(s => totals(s).filled);
  const min = Math.min(...f);
  if (min >= FIELDS) return null;
  return f.indexOf(min);
}

function normGame(g) {
  if (!g || typeof g !== "object" || !Array.isArray(g.players) || !g.players.length) return null;
  const players = U.cleanNames(g.players).slice(0, MAX_PLAYERS);
  const sheet = players.map((_, i) => {
    const src = Array.isArray(g.sheet) && g.sheet[i] && typeof g.sheet[i] === "object" ? g.sheet[i] : {};
    const out = {};
    for (const c of CATS) if (Number.isFinite(src[c.id]) && allowed(c, src[c.id])) out[c.id] = src[c.id];
    return out;
  });
  return { players, sheet, t0: +g.t0 || Date.now(), roll: normRoll(g.roll) };
}

function normRecord(r) {
  r = r && typeof r === "object" ? r : {};
  const last = r.last && Array.isArray(r.last.players) && r.last.players.length ? r.last.players.slice(0, MAX_PLAYERS) : ["Spieler 1", "Spieler 2"];
  return {
    v: 1,
    game: normGame(r.game),
    last: { players: last },
    dice: !!r.dice,
    played: +r.played || 0,
    stats: r.stats && typeof r.stats === "object" ? r.stats : {},
    history: Array.isArray(r.history) ? r.history.filter(e => e && e.t).slice(0, MAX_HISTORY) : []
  };
}

export function mount(root, ctx) {
  const { h } = ctx;
  const rec = normRecord(ctx.record);
  const wake = U.wakeLock();
  const view = h("div", { class: "bar-view" });
  const wrap = h("div", { class: "bar bar-kniffel" }, view);
  const layer = h("div", { class: "bar-layer" });
  root.append(wrap, layer);
  const flash = U.flasher(wrap);
  let screen = rec.game ? "play" : "lobby";
  let setup = { players: rec.last.players.slice() };
  let endDlg = null;
  const save = () => ctx.save(rec);

  function draw() {
    if (screen === "play" && !rec.game) screen = "lobby";
    if (screen === "play") { wake.on(); view.replaceChildren(playView()); syncEnd(); }
    else { wake.off(); closeEnd(); view.replaceChildren(lobbyView()); }
  }

  // ------------------------------------------------------------------
  // Übersicht
  // ------------------------------------------------------------------
  function lobbyView() {
    const box = h("div", { class: "bar-lobby" });
    if (rec.game) {
      const g = rec.game, cur = current(g);
      const tot = g.sheet.map(s => totals(s).total);
      box.appendChild(h("div", { class: "bar-run" },
        h("div", { class: "bar-run-t" }, "🎲 Laufendes Spiel"),
        h("div", { class: "bar-run-s" }, g.players.map((p, i) => p + " " + tot[i]).join(" · ")),
        h("div", { class: "bar-run-s muted" }, cur == null ? "Alle Felder sind voll" : "Runde " + (totals(g.sheet[cur]).filled + 1) + " von " + FIELDS + " · " + g.players[cur] + " ist dran"),
        h("div", { class: "bar-run-b" },
          h("button", { type: "button", class: "btn", onclick: () => { screen = "play"; draw(); } }, "Weiterspielen"),
          h("button", { type: "button", class: "btn ghost", onclick: () => U.confirm(h, layer, {
            title: "Spiel verwerfen?", text: "Der Block wird gelöscht und nicht gezählt.", yes: "Verwerfen", danger: true,
            run: () => { rec.game = null; save(); draw(); }
          }) }, "Verwerfen"))));
    }
    box.appendChild(h("h2", { class: "bar-h2" }, rec.game ? "Neues Spiel" : "Würfelblock"));
    box.appendChild(h("p", { class: "bar-hint-s" }, rec.dice
      ? "Die App würfelt: Würfel antippen = halten, bis zu drei Würfe. Dann ein Feld antippen – die Punkte stehen schon da. Summen und Bonus (ab " + BONUS_AT + " oben: +" + BONUS + ") kommen von allein."
      : "Für echte Würfel: Ihr würfelt, die App rechnet. Feld antippen, Punkte auswählen – Summen und Bonus (ab " + BONUS_AT + " oben: +" + BONUS + ") kommen von allein."));
    box.appendChild(U.label(h, "Würfel"));
    box.appendChild(U.segmented(h, [{ id: "real", label: "Echte Würfel" }, { id: "app", label: "In der App würfeln" }], rec.dice ? "app" : "real",
      v => { rec.dice = v === "app"; save(); draw(); }, { label: "Würfel" }));
    box.appendChild(U.label(h, "Spieler · " + setup.players.length));
    box.appendChild(playerList());
    box.appendChild(h("button", { type: "button", class: "btn bar-go", onclick: start }, rec.game ? "Neues Spiel starten" : "Los geht's"));
    box.append(...U.awakeNote(h).filter(Boolean));
    const st = statsBlock();
    if (st) box.appendChild(st);
    if (rec.history.length) box.appendChild(historyBlock());
    return box;
  }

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
        i > 0 ? U.iconBtn(h, "up", "Nach oben (würfelt früher)", () => { const p = setup.players; [p[i - 1], p[i]] = [p[i], p[i - 1]]; draw(); }) : null,
        setup.players.length > 1 ? U.iconBtn(h, "close", "Spieler " + (i + 1) + " entfernen", () => { setup.players.splice(i, 1); draw(); }) : null));
    });
    if (setup.players.length < MAX_PLAYERS) {
      list.appendChild(h("button", { type: "button", class: "bar-padd", onclick: () => {
        setup.players.push("");
        draw();
        const all = wrap.querySelectorAll(".bar-pname");
        if (all.length) all[all.length - 1].focus();
      } }, "+ Spieler"));
      const inList = new Set(setup.players.map(U.key));
      const known = Object.values(rec.stats).filter(s => s && s.name && !inList.has(U.key(s.name)))
        .sort((a, b) => (b.t || 0) - (a.t || 0)).slice(0, 8);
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
      .sort((a, b) => (b.best || 0) - (a.best || 0) || String(a.name).localeCompare(String(b.name), "de"));
    if (!rows.length) return null;
    return h("div", { class: "bar-sec" },
      h("h2", { class: "bar-h2" }, "Statistik"),
      h("div", { class: "bar-stats" }, rows.map(s => h("div", { class: "bar-stat" },
        h("div", { class: "bar-stat-n" }, h("b", null, s.name), h("span", null, U.plural(s.games, "Spiel", "Spiele") + " · " + U.plural(s.wins || 0, "Sieg", "Siege"))),
        h("div", { class: "bar-stat-d" }, ["Bestes " + (s.best || 0), "Ø " + U.fmt1((s.total || 0) / s.games), s.kniffel ? s.kniffel + "× Kniffel" : "", s.bonus ? s.bonus + "× Bonus" : ""].filter(Boolean).join(" · "))))),
      h("button", { type: "button", class: "bar-link", onclick: () => U.confirm(h, layer, {
        title: "Statistik löschen?", text: "Alle Zahlen und die letzten Spiele werden gelöscht. Ein laufendes Spiel bleibt.", yes: "Löschen", danger: true,
        run: () => { rec.stats = {}; rec.history = []; rec.played = 0; save(); draw(); }
      }) }, "Statistik löschen"));
  }

  function historyBlock() {
    return h("div", { class: "bar-sec" },
      h("h2", { class: "bar-h2" }, "Letzte Spiele"),
      h("div", { class: "bar-hist" }, rec.history.map(e => {
        const names = Array.isArray(e.names) ? e.names : [], tot = Array.isArray(e.totals) ? e.totals : [];
        return h("div", { class: "bar-hrow" },
          h("div", { class: "bar-hrow-t" }, U.when(e.t)),
          h("div", { class: "bar-hrow-r" }, e.winner && names.length > 1 ? h("b", null, "🏆 " + e.winner + " ") : null,
            h("span", null, names.map((n, i) => n + " " + (tot[i] || 0)).join(" · "))));
      })));
  }

  function start() {
    const named = setup.players.filter(p => String(p).trim());
    const players = U.cleanNames(named.length ? named : ["Spieler 1"]);
    const go = () => {
      rec.last = { players: players.slice() };
      setup.players = players.slice();
      rec.game = { players, sheet: players.map(() => ({})), t0: Date.now(), roll: null };
      save();
      screen = "play";
      draw();
      window.scrollTo(0, 0);
      const sc = wrap.closest(".main-scroll");
      if (sc) sc.scrollTop = 0;
    };
    const g = rec.game;
    if (g && current(g) == null) { record(); go(); }
    else if (g && g.sheet.some(s => totals(s).filled)) {
      U.confirm(h, layer, { title: "Neues Spiel starten?", text: "Das laufende Spiel wird verworfen.", yes: "Neues Spiel", run: go });
    } else go();
  }

  // ------------------------------------------------------------------
  // Block
  // ------------------------------------------------------------------
  /** Würfel in der App: Stand für den Spieler, der dran ist (neuer Spieler = neue Würfel) */
  function roll() {
    const g = rec.game, cur = current(g);
    if (!rec.dice || cur == null) return null;
    if (!g.roll || g.roll.p !== cur) g.roll = freshRoll(cur);
    return g.roll;
  }
  const rolled = R => !!R && R.left < 3;
  function throwDice() {
    const R = roll();
    if (!R || !R.left) return;
    R.d = R.d.map((x, i) => R.hold[i] && x ? x : 1 + Math.floor(Math.random() * 6));
    R.left--;
    save();
    U.buzz(14);
    draw();
    const tray = wrap.querySelector(".bar-dice");
    if (tray) tray.querySelectorAll(".bar-die:not(.held)").forEach((el, k) => { el.style.animationDelay = (k * 0.04) + "s"; el.classList.add("rolling"); });
    if (R.d.every(x => x === R.d[0])) flash("🎲 Kniffel – fünf " + R.d[0] + "er!");
  }
  function diceTray(cur) {
    const R = roll();
    if (!R) return null;
    const PIP = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
    const die = (x, i) => h("button", {
      type: "button", class: "bar-die" + (R.hold[i] ? " held" : "") + (x ? "" : " blank"), disabled: !x || !R.left,
      "aria-pressed": String(!!R.hold[i]), "aria-label": x ? "Würfel " + (i + 1) + ": " + x + (R.hold[i] ? ", gehalten" : "") : "Würfel " + (i + 1),
      onclick: () => { R.hold[i] = !R.hold[i]; save(); U.buzz(6); draw(); }
    }, Array.from({ length: 9 }, (_, k) => h("i", { class: x && PIP[x].includes(k) ? "on" : "" })));
    const hint = !rolled(R) ? "Erst würfeln, dann eintragen."
      : R.left ? "Würfel antippen = halten. Oder gleich ein Feld wählen."
      : "Kein Wurf mehr – wähle ein Feld.";
    return h("div", { class: "bar-dicebox" },
      h("div", { class: "bar-dice" }, R.d.map(die)),
      h("div", { class: "bar-dicebar" },
        h("button", { type: "button", class: "btn bar-roll", disabled: !R.left, onclick: throwDice }, "🎲 Würfeln", h("small", null, R.left ? " · noch " + R.left : " · fertig")),
        h("span", { class: "bar-dicehint" }, hint)));
  }

  function playView() {
    const g = rec.game, n = g.players.length;
    const many = n >= 5;
    const cur = current(g);
    const R = roll(), live = rolled(R);
    const T = g.sheet.map(totals);
    const best = Math.max(...T.map(t => t.total));
    const cols = { gridTemplateColumns: "var(--kn-lc) repeat(" + n + ", minmax(0, 1fr))" };
    const head = h("div", { class: "bar-head" },
      h("button", { type: "button", class: "bar-back", onclick: () => { screen = "lobby"; draw(); }, title: "Zur Übersicht – das Spiel bleibt gemerkt" }, U.icon("back"), "Übersicht"),
      h("div", { class: "bar-head-t" }, "Würfelblock"),
      h("button", { type: "button", class: "bar-hbtn", onclick: endAsk }, "Beenden"));
    const status = h("div", { class: "bar-crule" + (cur == null ? "" : " turn") },
      cur == null ? "Alle Felder sind voll" : g.players.length > 1 ? g.players[cur] + " ist dran · Runde " + (T[cur].filled + 1) + " von " + FIELDS : "Runde " + (T[cur].filled + 1) + " von " + FIELDS);
    const nameRow = h("div", { class: "bar-kn-row head", style: cols },
      h("span", { class: "bar-kn-l" }),
      g.players.map((p, i) => h("button", { type: "button", class: "bar-kn-name" + (i === cur ? " on" : ""), title: p + " – Namen ändern", onclick: () => rename(i) },
        many ? null : h("i", { style: { background: U.COLORS[i % U.COLORS.length] } }), p)));
    const cell = (c, i) => {
      const v = g.sheet[i][c.id];
      const has = Number.isFinite(v);
      const pv = live && i === cur && !has ? scoreOf(c, R.d) : null;   // Vorschau aus den Würfeln
      return h("button", {
        type: "button", class: "bar-kn-cell" + (has ? (v === 0 ? " struck" : " set") : "") + (i === cur && !has ? " turn" : "") + (pv != null ? " pv" + (pv ? "" : " zero") : ""),
        "aria-label": c.label + ", " + g.players[i] + ": " + (has ? (v === 0 ? "gestrichen" : v) : pv != null ? "frei, würde " + pv + " bringen" : "frei"),
        onclick: () => pv != null ? take(c, i, pv) : pick(c, i)
      }, has ? (v === 0 ? "–" : String(v)) : pv ? String(pv) : "");
    };
    const row = (label, cells, cls = "") => h("div", { class: "bar-kn-row " + cls, style: cols }, h("span", { class: "bar-kn-l" }, label), cells);
    const rows = [];
    for (const c of UPPER) rows.push(row(many ? c.short : c.label, g.players.map((_, i) => cell(c, i))));
    rows.push(row(many ? "Σ oben" : "Summe oben", T.map(t => h("span", { class: "bar-kn-sum" }, String(t.upper))), "sumrow"));
    rows.push(row(many ? "Bonus" : "Bonus (ab " + BONUS_AT + ")", T.map(t => h("span", { class: "bar-kn-sum bonus" + (t.bonus ? " got" : "") },
      t.bonus ? "+" + BONUS : t.upperDone ? "0" : h("small", null, (many ? "−" : "noch ") + t.missing))), "sumrow"));
    rows.push(row(many ? "Oben" : "Gesamt oben", T.map(t => h("span", { class: "bar-kn-sum" }, String(t.upperTotal))), "sumrow strong"));
    for (const c of LOWER) rows.push(row(many ? c.short : c.label, g.players.map((_, i) => cell(c, i))));
    rows.push(row(many ? "Unten" : "Gesamt unten", T.map(t => h("span", { class: "bar-kn-sum" }, String(t.lower))), "sumrow"));
    rows.push(row(many ? "Gesamt" : "Endsumme", T.map(t => h("span", { class: "bar-kn-total" + (t.total === best && t.total > 0 ? " lead" : "") }, String(t.total))), "sumrow total"));
    return h("div", { class: "bar-kplay" + (many ? " many" : ""), vars: { "--kn-lc": many ? "64px" : n >= 4 ? "92px" : "112px" } },
      head, status, cur != null ? diceTray(cur) : null, h("div", { class: "bar-kn" }, nameRow, rows));
  }

  /** Mit den Würfeln der App eintragen: ein Tipp genügt, Streichen (0) wird nachgefragt */
  function take(c, i, v) {
    const go = () => { enter(c, i, v); rec.game.roll = null; save(); draw(); };
    if (v) go();
    else U.confirm(h, layer, { title: c.label + " streichen?", text: "Mit diesen Würfeln gibt es hier 0 Punkte.", yes: "Streichen", run: go });
  }
  /** Wert eintragen, Bonus und Kniffel feiern */
  function enter(c, i, x) {
    const g = rec.game;
    const before = totals(g.sheet[i]);
    g.sheet[i][c.id] = x;
    save();
    U.buzz(8);
    const t = totals(g.sheet[i]);
    if (t.bonus && !before.bonus) flash("🎉 " + g.players[i] + " hat den Bonus: +" + BONUS);
    else if (c.id === "kniffel" && x) flash("🎲 Kniffel für " + g.players[i] + "!");
  }

  /** Feld antippen: Auswahl passend zum Feld */
  function pick(c, i) {
    const g = rec.game;
    const v = g.sheet[i][c.id];
    const has = Number.isFinite(v);
    const choose = x => { enter(c, i, x); draw(); };
    const opts = options(c);
    let grid;
    if (c.kind === "up") {
      grid = h("div", { class: "bar-kn-opts up" }, opts.map((x, k) => h("button", { type: "button", class: "bar-kn-opt" + (x === v ? " on" : ""), onclick: () => { choose(x); d.close(); } },
        h("b", null, String(x)), h("small", null, (k + 1) + "× " + c.face))));
    } else if (c.kind === "sum") {
      grid = h("div", { class: "bar-kn-opts sum" }, opts.map(x => h("button", { type: "button", class: "bar-kn-opt" + (x === v ? " on" : ""), onclick: () => { choose(x); d.close(); } }, h("b", null, String(x)))));
    } else {
      grid = h("div", { class: "bar-kn-opts fix" }, h("button", { type: "button", class: "bar-kn-opt big" + (v === c.value ? " on" : ""), onclick: () => { choose(c.value); d.close(); } },
        h("b", null, String(c.value)), h("small", null, "Punkte")));
    }
    const body = h("div", null, grid);
    const buttons = [{ label: "Streichen (0)", kind: v === 0 ? "subtle" : "ghost", run: () => choose(0) }];
    if (has) buttons.push({ label: "Leeren", kind: "danger", run: () => { delete g.sheet[i][c.id]; save(); draw(); } });
    const d = U.dialog(h, layer, {
      title: c.label + " · " + g.players[i],
      text: c.kind === "up" ? "Wie viele " + c.label + "? Gezählt werden nur die " + c.label + "." : c.kind === "sum" ? "Summe aller fünf Würfel." : "Geschafft? Dann gibt es " + c.value + " Punkte.",
      body, buttons, wide: c.kind === "sum"
    });
  }

  function rename(i) {
    U.ask(h, layer, { title: "Name ändern", value: rec.game.players[i], run: v => {
      const others = rec.game.players.filter((_, k) => k !== i).map(U.key);
      rec.game.players[i] = others.includes(U.key(v)) ? v + " 2" : v;
      save(); draw();
    } });
  }

  // ------------------------------------------------------------------
  // Spielende
  // ------------------------------------------------------------------
  function closeEnd() { if (endDlg) { const d = endDlg; endDlg = null; d.close(); } }
  function syncEnd() {
    const g = rec.game;
    if (current(g) != null) { closeEnd(); return; }
    if (endDlg) return;
    const T = g.sheet.map(totals);
    const order = g.players.map((p, i) => ({ p, i, t: T[i].total })).sort((a, b) => b.t - a.t);
    const top = order[0].t;
    const winners = order.filter(o => o.t === top);
    const solo = g.players.length === 1;
    const title = solo ? top + " Punkte!" : winners.length === 1 ? winners[0].p + " gewinnt!" : winners.map(w => w.p).join(" und ") + " gleichauf!";
    const text = solo ? "Alle " + FIELDS + " Felder sind voll." : "Mit " + top + " Punkten. Alle Felder sind voll.";
    const body = solo ? null : h("div", { class: "bar-msum" }, order.map(o => h("div", { class: "bar-msum-r" + (o.t === top ? " win" : "") },
      h("span", { class: "bar-msum-n" }, o.p), h("span", null, T[o.i].bonus ? "mit Bonus" : ""), h("b", null, String(o.t)))));
    const d = U.dialog(h, layer, { emoji: "🎲", title, text, body, dismiss: false, buttons: [
      { label: "Zurück zum Block", kind: "link", run: () => { endDlg = null; screen = "play"; } },
      { label: "Fertig", kind: "ghost", run: () => { endDlg = null; finish(false); } },
      { label: "Revanche", run: () => { endDlg = null; finish(true); } }
    ] });
    endDlg = { close: d.close };
  }

  function endAsk() {
    const g = rec.game;
    if (current(g) == null) { syncEnd(); return; }
    U.confirm(h, layer, { title: "Spiel abbrechen?", text: "Noch sind nicht alle Felder voll. Das Spiel wird verworfen und nicht gezählt.", yes: "Abbrechen", danger: true,
      run: () => { rec.game = null; save(); screen = "lobby"; draw(); } });
  }

  function record() {
    const g = rec.game;
    const T = g.sheet.map(totals);
    const top = Math.max(...T.map(t => t.total));
    const winners = T.map((t, i) => t.total === top ? i : -1).filter(i => i >= 0);
    const now = Date.now();
    g.players.forEach((p, i) => {
      const k = U.key(p);
      const o = rec.stats[k] || (rec.stats[k] = { name: p, games: 0, wins: 0, best: 0, total: 0, kniffel: 0, bonus: 0 });
      o.name = p; o.t = now;
      o.games = (o.games || 0) + 1;
      if (g.players.length > 1 && winners.length === 1 && winners[0] === i) o.wins = (o.wins || 0) + 1;
      o.best = Math.max(o.best || 0, T[i].total);
      o.total = (o.total || 0) + T[i].total;
      if (g.sheet[i].kniffel) o.kniffel = (o.kniffel || 0) + 1;
      if (T[i].bonus) o.bonus = (o.bonus || 0) + 1;
    });
    rec.played++;
    rec.history = pushHistory(rec.history, { t: now, names: g.players.slice(), totals: T.map(t => t.total), winner: winners.length === 1 ? g.players[winners[0]] : null }, MAX_HISTORY);
  }

  function finish(again) {
    const g = rec.game;
    record();
    rec.game = again ? { players: g.players.slice(), sheet: g.players.map(() => ({})), t0: Date.now(), roll: null } : null;
    screen = again ? "play" : "lobby";
    save();
    draw();
    if (!again) ctx.toast("Ergebnis in der Statistik gespeichert");
  }

  draw();
  return {
    destroy() {
      closeEnd();
      layer.remove();
      wake.destroy();
    }
  };
}
