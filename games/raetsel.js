// =====================================================================
// Denkspiele – Oberfläche für alle Rätsel (Flussrätsel, Brücke bei Nacht, Wasserkrüge).
// Logik und Löser: raetsel-data.js · Zeichnungen: raetsel-art.js · Töne: insel-audio.js
//
// Spielstand (über ctx.save):
//   { levels: { [Stufe]: { best, stars } }, tries, last (zuletzt gespielte Stufe), sound }
// =====================================================================
import * as R from "./raetsel-data.js?v=1";
import * as A from "./raetsel-art.js?v=1";
import { createAudio } from "./insel-audio.js?v=6";

const clone = o => JSON.parse(JSON.stringify(o));
const ease = f => f < 0.5 ? 2 * f * f : 1 - Math.pow(-2 * f + 2, 2) / 2;
const lerp = (a, b, f) => a + (b - a) * f;
const plural = (n, one, many) => n + " " + (n === 1 ? one : many);

function normRec(r) {
  r = r || {};
  return { levels: r.levels && typeof r.levels === "object" ? r.levels : {}, tries: r.tries || 0, last: r.last || null, sound: r.sound !== false };
}

export function mount(root, ctx, pid) {
  const { h } = ctx;
  const P = R.PUZZLES[pid];
  const rec = normRec(ctx.record);
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const audio = createAudio();
  audio.set({ on: rec.sound, vol: 0.6 });
  let destroyed = false, raf = 0;
  const timers = new Set();
  const later = (fn, ms) => { const id = setTimeout(() => { timers.delete(id); if (!destroyed) fn(); }, ms); timers.add(id); return id; };
  const persist = () => ctx.save({ levels: rec.levels, tries: rec.tries, last: rec.last, sound: rec.sound });
  const btn = (label, onclick, cls = "btn ghost", extra = {}) => h("button", { class: cls, type: "button", onclick, ...extra }, label);

  // ---------- Stufe ----------
  const firstOpen = () => (P.levels.find(l => !rec.levels[l.id]) || P.levels[0]).id;
  let lid = rec.last && P.levels.some(l => l.id === rec.last) ? rec.last : firstOpen();
  let L = R.levelOf(pid, lid);
  const isJugs = () => L.kind === "jugs";
  const isBridge = () => L.theme === "bridge";
  const unitWord = n => isJugs() ? plural(n, "Zug", "Züge") : isBridge() ? n + " Minuten" : plural(n, "Fahrt", "Fahrten");

  // ---------- Spielzustand ----------
  let st, hist, aboard, phase, bad, badAt, wonAt, helped, startedTry, hintSet, hintUntil, demo, sel;
  const disp = {};          // Anzeige je Figur: { hop: { x, y, t0, dur } }
  let boatAnim = null;      // { from, to, t0, dur }
  let jugAnim = null;       // { i, j, kind, from, to, t0, dur }
  function reset() {
    st = isJugs() ? R.jugStart(L) : R.crossStart(L);
    hist = []; aboard = []; phase = "play"; bad = null; wonAt = 0; helped = false; startedTry = false;
    hintSet = new Set(); hintUntil = 0; sel = null; boatAnim = null; jugAnim = null;
    if (demo) { demo = null; }
    for (const k of Object.keys(disp)) delete disp[k];
  }

  // ---------- DOM ----------
  const wrap = h("div", { class: "rz" });
  root.appendChild(wrap);
  const levelsEl = h("div", { class: "rz-levels" });
  const storyEl = h("p", { class: "rz-story" });
  const rulesEl = h("ul", { class: "rz-rules" });
  const rulesBox = h("details", { class: "rz-rbox", open: !(window.innerWidth < 620 && rec.tries > 0) }, h("summary", null, "Regeln"), rulesEl);
  const goalEl = h("div", { class: "rz-goal" });
  const canvas = h("canvas", { class: "rz-canvas" });
  const overEl = h("div", { class: "rz-over", hidden: true });
  const toastEl = h("div", { class: "rz-toast", hidden: true });
  const stage = h("div", { class: "rz-stage" }, canvas, overEl, toastEl);
  const countEl = h("div", { class: "rz-count" });
  const goBtn = btn("", () => go(), "btn rz-go");
  const undoBtn = btn("↶ Zurück", () => undo(), "btn ghost", { title: "Letzten Zug zurücknehmen (Z)" });
  const resetBtn = btn("⟲ Neu", () => { if (demo) stopDemo(); reset(); render(); audio.play("click"); }, "btn ghost", { title: "Von vorn beginnen" });
  const hintBtn = btn("💡 Tipp", () => hint(), "btn ghost", { title: "Nächsten Schritt zeigen (H)" });
  const solveBtn = btn("Lösung zeigen", () => demo ? stopDemo() : startDemo(), "btn ghost");
  const soundBtn = btn("", () => { rec.sound = !rec.sound; audio.set({ on: rec.sound, vol: 0.6 }); syncSound(); persist(); audio.unlock(); audio.play("click"); }, "btn ghost rz-snd", { title: "Ton an/aus" });
  const syncSound = () => { soundBtn.textContent = rec.sound ? "🔊" : "🔇"; };
  syncSound();
  const actsEl = h("div", { class: "rz-acts" });
  const bar = h("div", { class: "rz-bar" }, countEl, h("div", { class: "rz-btns" }, goBtn, undoBtn, resetBtn, hintBtn, solveBtn, soundBtn));
  const nextIdx = R.PUZZLE_ORDER.indexOf(pid);
  const nextPid = R.PUZZLE_ORDER[(nextIdx + 1) % R.PUZZLE_ORDER.length];
  const foot = h("div", { class: "rz-foot" },
    btn("← Alle Spiele", () => ctx.exit && ctx.exit(), "btn subtle"),
    ctx.open ? btn("Nächstes Rätsel: " + R.PUZZLES[nextPid].emoji + " " + R.PUZZLES[nextPid].title + " →", () => ctx.open(nextPid), "btn subtle") : null);
  wrap.append(
    h("div", { class: "rz-head" }, h("h2", { class: "rz-title" }, h("span", { "aria-hidden": "true" }, P.emoji), " ", P.title), levelsEl),
    h("div", { class: "rz-intro" }, storyEl, rulesBox, goalEl),
    stage, bar, actsEl, foot);
  stage.addEventListener("pointerdown", () => audio.unlock(), { once: true });

  function drawLevels() {
    levelsEl.textContent = "";
    if (P.levels.length < 2) return;
    P.levels.forEach((l, k) => {
      const r = rec.levels[l.id];
      levelsEl.appendChild(h("button", { class: "rz-lv" + (l.id === lid ? " on" : "") + (r ? " done" : ""), type: "button", title: l.name, onclick: () => setLevel(l.id) },
        h("b", null, "Stufe " + (k + 1)), h("span", null, l.name), h("small", null, r ? "★".repeat(r.stars) + "☆".repeat(3 - r.stars) : "–")));
    });
  }
  function drawIntro() {
    storyEl.textContent = L.story;
    rulesEl.textContent = "";
    for (const r of L.rules) rulesEl.appendChild(h("li", null, r));
    const best = R.optimum(pid, lid), mine = rec.levels[lid];
    goalEl.textContent = "";
    goalEl.append(h("b", null, isJugs() ? L.target : isBridge() ? "Bring alle mit Licht ans andere Ende der Brücke." : "Bring alle heil ans andere Ufer."),
      " " + (isBridge() ? "Es geht in " + best + " Minuten." : "Die beste Lösung braucht " + unitWord(best) + "."),
      mine ? h("span", { class: "rz-mine" }, " Dein Bestwert: " + unitWord(mine.best) + " " + "★".repeat(mine.stars) + "☆".repeat(3 - mine.stars)) : "");
  }
  function setLevel(id) {
    if (demo) stopDemo();
    lid = id; L = R.levelOf(pid, lid); rec.last = lid; persist();
    reset(); layoutDirty = true; drawLevels(); drawIntro(); render();
  }

  // ---------- Toast / Overlay ----------
  let toastTimer = 0;
  function toast(text, ms = 2600) {
    toastEl.textContent = text; toastEl.hidden = false;
    clearTimeout(toastTimer); toastTimer = later(() => { toastEl.hidden = true; }, ms);
  }
  function showOver(kind) {
    overEl.textContent = ""; overEl.className = "rz-over " + kind; overEl.hidden = false;
    if (kind === "bad") {
      overEl.append(h("div", { class: "rz-obox" },
        h("div", { class: "rz-oh" }, bad.where === "time" ? "💡 Licht aus!" : "Oh nein!"),
        h("p", null, bad.text),
        h("div", { class: "rz-orow" }, btn("↶ Zug zurücknehmen", () => undo(), "btn"), btn("⟲ Neu starten", () => { reset(); render(); }, "btn ghost"))));
    } else if (kind === "won") {
      const score = isJugs() ? hist.length : isBridge() ? st.spent : hist.length;
      const best = R.optimum(pid, lid);
      const stars = demo ? 0 : R.starsFor(pid, lid, score, helped);
      const nextLv = P.levels[P.levels.findIndex(l => l.id === lid) + 1];
      overEl.append(h("div", { class: "rz-obox" },
        h("div", { class: "rz-oh" }, demo ? "So geht's!" : "Geschafft! 🎉"),
        demo ? null : h("div", { class: "rz-stars" }, [1, 2, 3].map(k => h("span", { class: k <= stars ? "on" : "" }, "★"))),
        h("p", null, demo ? "Die Lösung mit " + unitWord(best) + ". Jetzt du!"
          : score <= best ? unitWord(score) + " – das ist die beste Lösung!" + (helped ? " (mit Tipp)" : "")
          : unitWord(score) + ". Die beste Lösung schafft es in " + unitWord(best) + "."),
        h("div", { class: "rz-orow" },
          btn(demo ? "Selbst versuchen" : "Nochmal", () => { demo = null; reset(); render(); }, nextLv || demo ? "btn ghost" : "btn"),
          nextLv && !demo ? btn("Stufe " + (P.levels.indexOf(nextLv) + 1) + ": " + nextLv.name + " →", () => setLevel(nextLv.id), "btn") : null,
          !nextLv && !demo && ctx.open ? btn("Nächstes Rätsel →", () => ctx.open(nextPid), "btn") : null)));
    }
  }
  const hideOver = () => { overEl.hidden = true; overEl.textContent = ""; };

  // ---------- Züge ----------
  function beginTry() { if (!startedTry && !demo) { startedTry = true; rec.tries++; persist(); } }
  function finishWin() {
    phase = "won"; wonAt = performance.now();
    audio.play("win");
    if (!demo) {
      const score = isBridge() ? st.spent : hist.length;
      const stars = R.starsFor(pid, lid, score, helped);
      const o = rec.levels[lid];
      rec.levels[lid] = o ? { best: Math.min(o.best, score), stars: Math.max(o.stars, stars) } : { best: score, stars };
      rec.last = lid; persist(); drawLevels(); drawIntro();
    }
    later(() => showOver("won"), 900);
  }
  function undo() {
    if (demo || !hist.length || phase === "anim") return;
    const prev = hist.pop();
    hideOver();
    if (isJugs()) { st = prev.st; sel = null; jugAnim = null; }
    else {
      const fromSide = st.side;
      st = prev.st; aboard = prev.aboard.slice();
      if (fromSide !== st.side) boatAnim = { from: fromSide, to: st.side, t0: performance.now(), dur: 450 };
    }
    phase = "play"; bad = null;
    audio.play("pop");
    render();
  }
  // --- Übersetzen ---
  function toggle(i) {
    if (phase !== "play" || demo) return;
    if (aboard.includes(i)) { aboard = aboard.filter(k => k !== i); hopStart(i); audio.play("hop"); render(); return; }
    if (st.pos[i] !== st.side) { toast(isBridge() ? "Die Lampe ist auf der anderen Seite." : (L.raft ? "Das Floß" : "Das Boot") + " ist auf der anderen Seite."); audio.play("error"); return; }
    if (aboard.length >= L.cap) { toast("Es passen nur " + L.cap + " " + (isBridge() ? "auf die Brücke" : L.raft ? "aufs Floß" : "ins Boot") + ". Tippe jemanden an, um ihn wieder aussteigen zu lassen."); audio.play("error"); return; }
    aboard = [...aboard, i]; hopStart(i); audio.play("hop");
    if (hintSet.has(i)) hintSet.delete(i);
    render();
  }
  function go() {
    if (isJugs()) return;
    if (phase !== "play") return;
    const err = R.crossCanGo(L, st, aboard);
    if (err) { toast(err); audio.play("error"); return; }
    beginTry();
    const res = R.crossApply(L, st, aboard);
    hist.push({ st: clone(st), aboard: aboard.slice() });
    const cost = R.crossCost(L, aboard);
    const dur = isBridge() ? Math.min(3400, 500 + cost * 260) : 1500;
    phase = "anim";
    boatAnim = { from: st.side, to: 1 - st.side, t0: performance.now(), dur, walk: isBridge() };
    hintSet.clear();
    if (isBridge()) for (let k = 0; k < dur; k += 300) later(() => audio.play("step"), k);
    else { audio.play("splash"); for (let k = 150; k < dur - 200; k += 480) later(() => audio.play("row"), k); }
    render();
    later(() => {
      st = res.st; boatAnim = null;
      if (res.bad) {
        phase = "bad"; bad = res.bad; badAt = performance.now();
        audio.play(bad.where === "time" ? "lampOut" : "chomp");
        later(() => { if (phase === "bad") showOver("bad"); }, 1300);
      } else if (R.crossDone(L, st)) {
        aboard = [];
        for (const i of L.items.keys()) hopStart(i);
        finishWin();
      } else phase = "play";
      render();
      if (demo) later(demoStep, 700);
    }, dur);
  }
  // --- Krüge ---
  function jugTap(i) {
    if (phase !== "play" || demo) return;
    if (sel == null) { sel = i; audio.play("click"); render(); return; }
    if (sel === i) { sel = null; audio.play("click"); render(); return; }
    jugMove({ t: "pour", i: sel, j: i });
  }
  function jugMove(m) {
    if (phase !== "play") return false;
    const n = R.jugApply(L, st, m);
    if (typeof n === "string") { toast(n); audio.play("error"); return false; }
    beginTry();
    hist.push({ st: clone(st) });
    const dur = 850;
    jugAnim = { m, from: st.w.slice(), to: n.w.slice(), t0: performance.now(), dur };
    st = n; sel = null; phase = "anim"; hintSet.clear();
    audio.play(m.t === "empty" ? "splash" : "pour");
    render();
    later(() => {
      jugAnim = null;
      if (R.jugDone(L, st)) finishWin(); else phase = "play";
      render();
      if (demo) later(demoStep, 500);
    }, dur);
    return true;
  }
  const jugName = i => L.caps[i] + "-Liter-Krug";
  function jugMoveText(m) {
    if (m.t === "fill") return "Fülle den " + jugName(m.i) + " am Brunnen.";
    if (m.t === "empty") return "Gieße den " + jugName(m.i) + " aus.";
    return "Fülle vom " + jugName(m.i) + " in den " + jugName(m.j) + " um.";
  }

  // ---------- Tipp und Lösung ----------
  function hint() {
    if (demo) return;
    if (phase === "bad") { toast("Nimm zuerst den letzten Zug zurück."); return; }
    if (phase !== "play") return;
    helped = true;
    if (isJugs()) {
      const sol = R.jugSolve(L, st);
      if (!sol) { toast("Von hier geht es nicht weiter – fang neu an."); return; }
      const m = sol.moves[0];
      hintSet = new Set([m.i, m.j].filter(x => x != null)); hintUntil = performance.now() + 4500;
      if (m.t === "fill") hintSet.add("well"); if (m.t === "empty") hintSet.add("drain");
      toast("💡 " + jugMoveText(m) + " Noch " + plural(sol.cost, "Zug", "Züge") + ".", 4500);
    } else {
      const sol = R.crossSolve(L, st);
      if (!sol) { toast("Von hier aus geht es nicht mehr – nimm Züge zurück."); return; }
      if (L.limit && st.spent + sol.cost > L.limit) { toast("💡 So reicht die Zeit nicht mehr: Selbst im besten Fall bräuchtest du noch " + sol.cost + " Minuten. Nimm Züge zurück.", 5000); return; }
      const g = sol.moves[0];
      hintSet = new Set(g); hintUntil = performance.now() + 5000;
      const names = g.map(i => L.items[i].name).join(" und ");
      toast("💡 Als Nächstes " + (g.length > 1 ? (isBridge() ? "gehen " : "fahren ") : (isBridge() ? "geht " : "fährt ")) + names + (isBridge() ? " mit der Lampe." : ".") + " Noch " + unitWord(sol.cost) + " bis zum Ziel.", 5000);
    }
    audio.play("magic");
    render();
  }
  function startDemo() {
    reset();
    const sol = isJugs() ? R.jugSolve(L, st) : R.crossSolve(L, st);
    if (!sol) return;
    demo = { moves: sol.moves.slice() };
    hideOver(); render();
    later(demoStep, 500);
  }
  function stopDemo() { demo = null; reset(); hideOver(); render(); }
  function demoStep() {
    if (!demo || phase !== "play") return;
    const m = demo.moves.shift();
    if (!m) return;
    if (isJugs()) { jugMove(m); return; }
    // Erst aussteigen, wer nicht mitfährt, dann einsteigen, dann los
    const out = aboard.filter(i => !m.includes(i)), inn = m.filter(i => !aboard.includes(i));
    let d = 0;
    for (const i of out) { later(() => { aboard = aboard.filter(k => k !== i); hopStart(i); audio.play("hop"); render(); }, d); d += 280; }
    for (const i of inn) { later(() => { aboard = [...aboard, i]; hopStart(i); audio.play("hop"); render(); }, d); d += 280; }
    later(() => { if (demo) go(); }, d + 350);
  }

  // ---------- Szene: Geometrie ----------
  let W = 0, H = 0, layoutDirty = true, geo = null, lay = null;
  function layout() {
    const w = stage.clientWidth || 600;
    W = w;
    const narrow = w < 620;
    H = isJugs() ? Math.round(narrow ? w * 0.9 : Math.min(520, w * 0.5)) : Math.round(narrow ? Math.min(w * (L.items.length > 6 ? 1.12 : 1.0), 560) : Math.min(560, w * 0.54));
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    canvas.style.height = H + "px";
    layoutDirty = false;
    if (isJugs()) { lay = jugLayout(); return; }
    geo = isBridge() ? A.bridgeGeo(W, H) : A.riverGeo(W, H);
    const n = L.items.length;
    const x0 = 8, x1 = geo.riverL - (isBridge() ? 14 : 22);
    const y0 = isBridge() ? geo.top + 0.1 * (H - geo.top) : geo.horizon + 0.16 * (H - geo.horizon), y1 = H - 26;
    const bw = x1 - x0, bh = y1 - y0;
    let best = null;
    for (let cols = 1; cols <= n; cols++) {
      const rows = Math.ceil(n / cols), cw = bw / cols, ch = bh / rows;
      const s = Math.min(cw / 0.62, ch / 1.12, H * 0.3);
      if (!best || s > best.s) best = { cols, rows, cw, ch, s };
    }
    const s = best.s;
    const slots = L.items.map((it, k) => {
      const col = k % best.cols, row = Math.floor(k / best.cols);
      const off = (row % 2) * best.cw * 0.18;
      return { x: x0 + (col + 0.5) * best.cw + off - best.cw * 0.09, y: y0 + (row + 1) * best.ch - 4 };
    });
    // Boot
    const seatGap = isBridge() ? s * 0.42 : s * 0.5, len = Math.max(s * 1.15, L.cap * seatGap + s * 0.35);
    const wy = isBridge() ? geo.top : geo.water;
    const head = s * 0.25 + (L.cap - 1) * seatGap / 2 + 8;
    const dockX = side => isBridge() ? (side === 0 ? geo.riverL - head : geo.riverR + head) : side === 0 ? geo.riverL + len / 2 + 4 : geo.riverR - len / 2 - 4;
    lay = { s, slots, len, seatGap, wy, dockX };
  }
  function jugLayout() {
    const n = L.caps.length, maxCap = Math.max(...L.caps);
    const side = L.tap ? Math.min(W * 0.16, 120) : 0;
    const area = W - side * 2 - 20;
    const baseH = H * 0.62, by = H * 0.78;
    const jugs = L.caps.map((c, i) => {
      const jh = baseH * (0.42 + 0.58 * c / maxCap), jw = Math.min(area / n * 0.62, jh * 0.62);
      return { x: side + 10 + area * (i + 0.5) / n, y: by, w: jw, h: jh };
    });
    return { jugs, well: L.tap ? { x: side * 0.55, y: by, s: Math.min(side * 0.8, H * 0.25) } : null, drain: L.tap ? { x: W - side * 0.55, y: by, s: Math.min(side * 0.8, H * 0.25) } : null };
  }
  /** Position des Bootes (0 = links … 1 = rechts) zur Zeit t */
  function boatSide(t) {
    if (!boatAnim) return st.side;
    const f = Math.min(1, (t - boatAnim.t0) / boatAnim.dur);
    return lerp(boatAnim.from, boatAnim.to, ease(f));
  }
  function boatX(t) { const f = boatSide(t); return lerp(lay.dockX(0), lay.dockX(1), f); }
  /** Zielposition einer Figur (ohne Sprung) */
  function target(i, t) {
    const s = lay.s * A.artScale(L.items[i]);
    if (aboard.includes(i)) {
      const k = aboard.indexOf(i), x = boatX(t) + (k - (L.cap - 1) / 2) * lay.seatGap;
      if (isBridge()) return { x, y: A.bridgeY(geo, x) + 2, s, sit: false, walk: !!boatAnim };
      const animal = ["wolf", "sheep", "cabbage"].includes(L.items[i].art);
      return { x, y: lay.wy - lay.len * (L.raft ? 0.1 : L.items[i].art === "cabbage" ? 0.21 : animal ? 0.11 : 0.1), s, sit: !animal && !L.raft, inBoat: !L.raft };
    }
    const sl = lay.slots[i], side = st.pos[i];
    return { x: side === 0 ? sl.x : W - sl.x, y: sl.y, s, sit: false };
  }
  function hopStart(i) {
    const t = performance.now(), cur = posOf(i, t);
    disp[i] = { hop: { x: cur.x, y: cur.y, t0: t, dur: 380 } };
  }
  function posOf(i, t) {
    const tg = target(i, t), d = disp[i];
    if (d && d.hop && t < d.hop.t0 + d.hop.dur) {
      const f = ease((t - d.hop.t0) / d.hop.dur);
      return { ...tg, x: lerp(d.hop.x, tg.x, f), y: lerp(d.hop.y, tg.y, f) - Math.sin(f * Math.PI) * lay.s * 0.35, sit: f > 0.7 ? tg.sit : false, hopping: true };
    }
    return tg;
  }

  // ---------- Zeichnen ----------
  let lastDraw = 0, hits = [];
  function frame() {
    raf = requestAnimationFrame(frame);
    if (layoutDirty || stage.clientWidth !== W) layout();
    const t = performance.now();
    if (t - lastDraw < 14) return;
    lastDraw = t;
    const g = canvas.getContext("2d");
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (isJugs()) drawJugs(g, t); else drawCross(g, t);
  }
  function drawCross(g, t) {
    hits = [];
    const bridge = isBridge();
    if (bridge) A.drawGorge(g, geo, t); else A.drawRiver(g, geo, t);
    if (!bridge) { A.dock(g, geo.riverL - 30, geo.water - 4, 40, -1); A.dock(g, geo.riverR - 10, geo.water - 4, 40, 1); }
    if (bridge) A.drawBridge(g, geo, t, boatAnim ? 1.5 : 0.4);
    // Boot / Floß
    const bx = boatX(t);
    const moving = !!boatAnim, rock = Math.sin(t * 0.003) * 0.02 + (moving ? Math.sin(t * 0.012) * 0.02 : 0), bwy = lay.wy + Math.sin(t * 0.0025) * 1.5;
    if (!bridge) {
      A.boat(g, bx, bwy, lay.len, { raft: L.raft, oar: moving ? Math.sin(t * 0.012) : 0, dir: boatAnim && boatAnim.to === 0 ? -1 : 1, rock });
      hits.push({ kind: "boat", x: bx - lay.len / 2, y: lay.wy - lay.len * 0.3, w: lay.len, h: lay.len * 0.45 });
    } else {
      hits.push({ kind: "boat", x: geo.gapL, y: geo.top - lay.s * 0.6, w: geo.gapR - geo.gapL, h: lay.s * 0.9 });
    }
    // Figuren (hinten zuerst)
    const order = L.items.map((it, i) => ({ i, p: posOf(i, t) })).sort((a, b) => (a.p.inBoat && !a.p.hopping ? 1 : 0) - (b.p.inBoat && !b.p.hopping ? 1 : 0) || a.p.y - b.p.y);
    const labels = [];
    let frontDone = bridge || L.raft;
    const front = () => { if (!frontDone) { frontDone = true; A.boatFront(g, bx, bwy, lay.len, { rock }); } };
    const badT = phase === "bad" ? t - badAt : 0;
    let lamp = null;
    for (const { i, p } of order) {
      const it = L.items[i];
      let x = p.x, y = p.y, mood = null, jump = 0;
      if (phase === "bad" && bad && bad.by != null) {
        const byI = L.items.findIndex(q => q.id === bad.by), vI = L.items.findIndex(q => q.id === bad.victim);
        if (i === byI && vI >= 0) { const v = posOf(vI, t); const f = Math.min(1, badT / 500); x = lerp(p.x, lerp(p.x, v.x, 0.45), f) + Math.sin(t * 0.03) * 2 * f; mood = "angry"; }
        if (i === vI) { x += Math.sin(t * 0.06) * 3; mood = "scared"; }
      }
      if (phase === "won" && t - wonAt > 300) { mood = "happy"; jump = (t - wonAt) * 0.012 + i; }
      const flip = it.art === "wolf" || it.art === "sheep" ? (aboard.includes(i) ? (boatAnim ? boatAnim.to === 0 : st.side === 1) : st.pos[i] === 1) : false;
      const pulse = hintSet.size && t < hintUntil && hintSet.has(i);
      if (pulse) A.ring(g, x, y, p.s * 1.4, "#5fd0ff", t);
      if (aboard.includes(i) && phase === "play" && !p.hopping) A.ring(g, x, y + (p.sit ? 2 : 0), p.s * 1.2, "#f4b400", t);
      A.figure(g, it, x, y, p.s, { flip, mood, sit: p.sit, walk: p.walk ? t * 0.018 + i : 0, jump });
      const ab = aboard.indexOf(i);
      labels.push(p.inBoat && !p.hopping ? [x, lay.wy + lay.len * 0.12 + (ab % 2) * 14, it.name, null] : [x, y + (bridge && ab >= 0 ? (ab % 2) * 14 : 0), it.name, it.time ? (W < 520 ? it.time + "′" : it.time + " Min") : null]);
      hits.push(p.inBoat && !p.hopping ? { kind: "item", i, x: x - p.s * 0.28, y: y - p.s * 0.75, w: p.s * 0.56, h: p.s * 0.8, z: y + 1000 } : { kind: "item", i, x: x - p.s * 0.3, y: y - p.s * 1.02, w: p.s * 0.6, h: p.s * 1.08, z: y });
      if (bridge && aboard.length && aboard[0] === i) lamp = { x: x + p.s * 0.2, y: y - p.s * 0.58 };
    }
    front();
    const drawLabels = () => { for (const [x, y, n, sub] of labels) A.label(g, x, y, n, sub, bridge, lay.s * 0.11); };
    if (!bridge) drawLabels();
    // Sprechblasen beim Regelverstoß
    if (phase === "bad" && bad && bad.by != null && badT > 300) {
      const byI = L.items.findIndex(q => q.id === bad.by), vI = L.items.findIndex(q => q.id === bad.victim);
      const pb = posOf(byI, t), pv = posOf(vI, t), sz = Math.max(26, lay.s * 0.36);
      A.bubble(g, lerp(pb.x, pv.x, 0.45), pb.y - pb.s * 1.05, sz, pid === "wolf" ? "😋" : "😠");
      A.bubble(g, pv.x + 4, pv.y - pv.s * 1.05 - (Math.abs(pv.x - pb.x) < sz ? sz : 0), sz, "😱");
    }
    // Brücke: Lampe und Dunkelheit
    if (bridge) {
      if (!lamp) {
        const side = boatAnim ? (boatSide(t) < 0.5 ? 0 : 1) : st.side;
        lamp = { x: side === 0 ? geo.gapL - lay.s * 0.25 : geo.gapR + lay.s * 0.25, y: geo.top - lay.s * 0.25 };
      }
      const out = phase === "bad" && bad && bad.where === "time";
      const fl = out ? Math.min(1, (t - badAt) / 600) : 0;
      const left = L.limit - st.spent, low = !out && left <= 3;
      const flick = low ? (Math.sin(t * 0.03) > 0.6 ? 0.5 : 0) : 0;
      A.darkness(g, W, H, lamp.x, lamp.y, out ? 0 : Math.max(W, H) * (0.42 - flick * 0.1), out ? 0.35 * fl + 0.55 : 0.55);
      A.lantern(g, lamp.x, lamp.y - lay.s * 0.08, lay.s * 0.42, !out, flick);
      if (!out) drawLabels();
      // Lampen-Anzeige
      const remain = Math.max(0, L.limit - (boatAnim ? lerp(st.spent, st.spent + R.crossCost(L, aboard), Math.min(1, (t - boatAnim.t0) / boatAnim.dur)) : st.spent));
      g.save();
      const bwid = Math.min(220, W * 0.4), bxx = W / 2 - bwid / 2, byy = 12;
      g.fillStyle = "rgba(0,0,0,.5)"; g.fillRect(bxx - 4, byy - 4, bwid + 8, 26);
      g.fillStyle = remain / L.limit > 0.3 ? "#f4c24a" : "#e0663a"; g.fillRect(bxx, byy, bwid * remain / L.limit, 18);
      g.font = "600 12px system-ui, sans-serif"; g.fillStyle = "#fff"; g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText("🔦 noch " + Math.ceil(remain) + " von " + L.limit + " Minuten Licht", W / 2, byy + 9);
      g.restore();
    }
    if (phase === "won") A.confetti(g, W, H, wonAt, t);
  }
  /** Neigung eines Kruges während des Umfüllens */
  function jugTilt(i, t) {
    if (!jugAnim || jugAnim.m.i !== i || jugAnim.m.t === "fill") return 0;
    const m = jugAnim.m, J = lay.jugs[i];
    const dir = m.t === "empty" ? Math.sign(lay.drain.x - J.x) || 1 : Math.sign(lay.jugs[m.j].x - J.x);
    const k = Math.min(1, (t - jugAnim.t0) / jugAnim.dur);
    return dir * 0.95 * Math.min(1, Math.sin(k * Math.PI) * 1.6);
  }
  function drawJugs(g, t) {
    hits = [];
    // Hintergrund: Hof mit Mauer
    let gr = g.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, "#9fd0ee"); gr.addColorStop(0.55, "#d9eef8"); gr.addColorStop(0.56, "#c7b48f"); gr.addColorStop(1, "#a8946c");
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    g.fillStyle = "#b9a37b"; g.fillRect(0, H * 0.5, W, H * 0.07);
    g.strokeStyle = "rgba(0,0,0,.12)"; g.lineWidth = 1;
    for (let k = 0; k < W; k += 34) for (let r = 0; r < 2; r++) g.strokeRect(k + r * 17, H * 0.5 + r * H * 0.035, 34, H * 0.035);
    g.fillStyle = "#8f7b57"; g.fillRect(0, lay.jugs[0].y + 2, W, H - lay.jugs[0].y);
    g.fillStyle = "rgba(255,255,255,.08)"; g.fillRect(0, lay.jugs[0].y + 2, W, 4);
    const hintOn = hintSet.size && t < hintUntil;
    if (lay.well) { A.well(g, lay.well.x, lay.well.y, lay.well.s, (sel != null && phase === "play") || (hintOn && hintSet.has("well"))); hits.push({ kind: "well", x: lay.well.x - lay.well.s * 0.6, y: lay.well.y - lay.well.s * 1.4, w: lay.well.s * 1.2, h: lay.well.s * 1.45 }); }
    if (lay.drain) { A.drain(g, lay.drain.x, lay.drain.y, lay.drain.s, (sel != null && phase === "play") || (hintOn && hintSet.has("drain"))); hits.push({ kind: "drain", x: lay.drain.x - lay.drain.s * 0.65, y: lay.drain.y - lay.drain.s * 0.6, w: lay.drain.s * 1.3, h: lay.drain.s * 0.7 }); }
    // Füllstände (während der Animation weich)
    let amounts = st.w.slice(), f = 1;
    if (jugAnim) { f = ease(Math.min(1, (t - jugAnim.t0) / jugAnim.dur)); amounts = jugAnim.from.map((a, k) => lerp(a, jugAnim.to[k], Math.min(1, f * 1.15))); }
    lay.jugs.forEach((J, i) => {
      let tilt = 0;
      const tl = jugTilt(i, t);
      tilt = tl;
      const lift = sel === i ? -10 : tl ? -Math.abs(tl) * 30 : 0;
      A.jug(g, J.x, J.y + lift, J.w, J.h, amounts[i] / L.caps[i], { cap: L.caps[i], amount: Math.round(amounts[i]), sel: sel === i, tilt, hint: hintOn && hintSet.has(i) });
      hits.push({ kind: "jug", i, x: J.x - J.w * 0.65, y: J.y - J.h - 14, w: J.w * 1.3, h: J.h + 40 });
    });
    // Strahl
    if (jugAnim) {
      const m = jugAnim.m, k = Math.min(1, (t - jugAnim.t0) / jugAnim.dur);
      if (k > 0.15 && k < 0.85) {
        if (m.t === "fill") { const J = lay.jugs[m.i]; A.stream(g, lay.well.x, lay.well.y - lay.well.s * 0.72, J.x, J.y - J.h, 6, t); }
        else {
          const a = lay.jugs[m.i], tl = jugTilt(m.i, t), dir = Math.sign(tl) || 1, lift = -Math.abs(tl) * 30;
          const [mx, my] = A.jugMouth(a.x, a.y + lift, a.w, a.h, tl, dir);
          if (m.t === "empty") A.stream(g, mx, my, lay.drain.x, lay.drain.y - lay.drain.s * 0.1, 6, t);
          else { const b = lay.jugs[m.j]; A.stream(g, mx, my, b.x, b.y - b.h * 0.9, 6, t); }
        }
      }
    }
    // Zielanzeige
    g.save();
    let fs = W < 500 ? 13 : 15;
    const txt = "🎯 " + L.target;
    g.font = "700 " + fs + "px system-ui, sans-serif";
    while (fs > 10 && g.measureText(txt).width > W - 36) { fs--; g.font = "700 " + fs + "px system-ui, sans-serif"; }
    g.textAlign = "center"; g.textBaseline = "middle";
    const lines = g.measureText(txt).width > W - 36 ? splitHalf(txt) : [txt];
    const tw = Math.max(...lines.map(l => g.measureText(l).width)) + 20, th = lines.length * (fs + 6) + 8;
    g.fillStyle = "rgba(20,40,60,.75)"; g.fillRect(W / 2 - tw / 2, 10, tw, th);
    g.fillStyle = "#fff"; lines.forEach((l, k) => g.fillText(l, W / 2, 14 + (fs + 6) * (k + 0.5)));
    g.restore();
    if (phase === "won") A.confetti(g, W, H, wonAt, t);
  }

  function splitHalf(t) {
    const words = t.split(" "), half = t.length / 2;
    let n = 0, k = 0;
    while (k < words.length && n + words[k].length < half) { n += words[k].length + 1; k++; }
    return [words.slice(0, k).join(" "), words.slice(k).join(" ")];
  }
  // ---------- Eingabe ----------
  canvas.addEventListener("pointerdown", e => {
    audio.unlock();
    const r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    const inside = hh => x >= hh.x && x <= hh.x + hh.w && y >= hh.y && y <= hh.y + hh.h;
    if (isJugs()) {
      const hh = hits.find(inside);
      if (!hh) { if (sel != null) { sel = null; render(); } return; }
      if (hh.kind === "jug") jugTap(hh.i);
      else if (sel == null) toast("Tippe zuerst einen Krug an.");
      else jugMove({ t: hh.kind === "well" ? "fill" : "empty", i: sel });
      return;
    }
    const items = hits.filter(hh => hh.kind === "item" && inside(hh)).sort((a, b) => b.z - a.z);
    if (items.length) { toggle(items[0].i); return; }
    if (hits.some(hh => hh.kind === "boat" && inside(hh))) go();
  });
  canvas.addEventListener("pointermove", e => {
    const r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    const on = hits.some(hh => x >= hh.x && x <= hh.x + hh.w && y >= hh.y && y <= hh.y + hh.h);
    canvas.style.cursor = on && phase === "play" && !demo ? "pointer" : "";
  });
  const onKey = e => {
    if (destroyed || (ctx.blocked && ctx.blocked()) || /INPUT|SELECT|TEXTAREA/.test((e.target && e.target.tagName) || "")) return;
    if (e.key === "z" || e.key === "Z" || e.key === "Backspace") { e.preventDefault(); undo(); }
    else if (e.key === "h" || e.key === "H") hint();
    else if ((e.key === " " || e.key === "Enter") && !isJugs()) { e.preventDefault(); go(); }
    else if (/^[1-9]$/.test(e.key)) {
      const k = +e.key - 1;
      if (isJugs()) { if (k < L.caps.length) jugTap(k); }
      else if (k < L.items.length) toggle(k);
    } else if (e.key === "Escape" && sel != null) { sel = null; render(); }
  };
  document.addEventListener("keydown", onKey);
  const ro = new ResizeObserver(() => { layoutDirty = true; });
  ro.observe(stage);

  // ---------- Leiste ----------
  function render() {
    if (destroyed) return;
    if (phase !== "bad" && phase !== "won") hideOver();
    const n = hist.length;
    countEl.textContent = "";
    if (demo) countEl.append(h("b", { class: "rz-demo" }, "▶ Lösung wird gezeigt … "));
    if (isJugs()) countEl.append(h("b", null, plural(n, "Zug", "Züge")));
    else if (isBridge()) countEl.append(h("b", null, st.spent + " von " + L.limit + " Min."), h("span", null, " · " + plural(n, "Gang", "Gänge")));
    else countEl.append(h("b", null, plural(n, "Fahrt", "Fahrten")), h("span", null, " · Bestlösung " + R.optimum(pid, lid)));
    goBtn.hidden = isJugs();
    goBtn.textContent = isBridge() ? "🔦 Losgehen" : L.raft ? "🛶 Übersetzen" : "⛵ Übersetzen";
    goBtn.disabled = phase !== "play" || !!demo || !aboard.length;
    undoBtn.disabled = !hist.length || phase === "anim" || !!demo;
    hintBtn.disabled = phase === "anim" || phase === "won" || !!demo;
    solveBtn.textContent = demo ? "■ Stopp" : "Lösung zeigen";
    resetBtn.disabled = false;
    // Krüge: Aktionen für den gewählten Krug
    actsEl.textContent = "";
    if (isJugs()) {
      if (sel == null) actsEl.append(h("span", { class: "rz-acthint" }, "Tippe einen Krug an – dann den Krug, in den du umfüllen willst" + (L.tap ? ", den Brunnen zum Füllen oder das Gras zum Ausgießen." : ".")));
      else {
        actsEl.append(h("span", { class: "rz-actsel" }, jugName(sel) + ":"));
        if (L.tap) actsEl.append(btn("Füllen", () => jugMove({ t: "fill", i: sel }), "btn ghost sm"), btn("Ausgießen", () => jugMove({ t: "empty", i: sel }), "btn ghost sm"));
        L.caps.forEach((c, j) => { if (j !== sel) actsEl.append(btn("→ in " + c + " L umfüllen", () => jugMove({ t: "pour", i: sel, j }), "btn ghost sm")); });
      }
    } else if (phase === "play" && !demo) {
      const side = isBridge() ? "an der Lampe" : st.side === 0 ? "links" : "rechts";
      actsEl.append(h("span", { class: "rz-acthint" }, aboard.length
        ? (isBridge() ? "Auf der Brücke: " : L.raft ? "Auf dem Floß: " : "Im Boot: ") + aboard.map(i => L.items[i].name).join(", ") + " – " + (isBridge() ? "„Losgehen“ oder die Brücke antippen." : "„Übersetzen“ oder das Boot antippen.")
        : "Tippe Figuren " + side + " an, um sie " + (isBridge() ? "auf die Brücke zu schicken." : L.raft ? "aufs Floß zu setzen." : "ins Boot zu setzen.")));
    }
  }

  // ---------- Start ----------
  reset();
  drawLevels(); drawIntro(); render();
  raf = requestAnimationFrame(frame);
  if (window.__isDebug) window.__rz = {
    get st() { return st; }, get phase() { return phase; }, get aboard() { return aboard; }, get L() { return L; }, get hits() { return hits; },
    toggle, go, undo, hint, jugMove, jugTap, setLevel, R, rec
  };
  return {
    destroy() {
      destroyed = true;
      cancelAnimationFrame(raf);
      for (const id of timers) clearTimeout(id);
      document.removeEventListener("keydown", onKey);
      ro.disconnect();
      audio.close();
    }
  };
}
