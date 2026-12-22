// =====================================================================
// Burgen & Wege – Oberfläche: Übersicht, Spiel (mit Zoom/Verschieben), Regel-, Erweiterungs- und Stapel-Editor.
// Regeln und Bots: burg-engine.js · Zeichnen: burg-draw.js · Töne: insel-audio.js
//
// Spielstand (verschlüsselt im Drive über ctx.save):
//   { played, wins, saved (laufendes Spiel), rulesets (eigene Regelwerke inkl. Stapel), last (Einstellungen) }
// =====================================================================
import * as E from "./burg-engine.js?v=5";
import * as U from "./stats-ui.js?v=1";
import { snapshot, pushHistory } from "./stats.js?v=1";
import { drawBoard, tileImage, pumpTiles, toScreen, toWorld, fitCam, meeple as drawMeeple, magicFigure } from "./burg-draw.js?v=7";
import { createAudio } from "./insel-audio.js?v=3";
import { ruleKit, splitNote, botTag, tidyBot } from "./rules-edit.js?v=1";

const BOT_NAMES = ["Anna", "Bruno", "Clara", "Doris", "Emil", "Frieda", "Gustav"];
const SPEED = { fast: 220, normal: 650, slow: 1200 };
const SPEED_NAME = { fast: "Schnell", normal: "Normal", slow: "Gemütlich" };
const clone = o => JSON.parse(JSON.stringify(o));
const uid = () => Math.random().toString(36).slice(2, 10);
const KIND_ICON = { city: "🏰", road: "🛤️", mon: "⛪", field: "🌾" };
const SIDE_LETTER = ["N", "O", "S", "W"];
const SET_NAME = { base: "Grundspiel", ...Object.fromEntries(E.EXPANSIONS.map(x => [x.id, x.name])) };

function defaultCfg() {
  return {
    seats: [
      { name: "Du", type: "human", level: "normal", color: 0 },
      { name: "Anna", type: "bot", level: "normal", color: 1 },
      { name: "Bruno", type: "bot", level: "normal", color: 2 }
    ],
    rulesId: "original", rules: null, speed: "normal", startMode: "random", sound: true, vol: 0.6, anim: true
  };
}
function normRec(r) {
  r = r || {};
  const out = {
    played: r.played || 0, wins: r.wins || 0, saved: r.saved || null, history: Array.isArray(r.history) ? r.history : [],
    rulesets: Array.isArray(r.rulesets) ? r.rulesets : [],
    last: r.last && Array.isArray(r.last.seats) && r.last.seats.length >= 2 ? r.last : defaultCfg()
  };
  if (!SPEED[out.last.speed]) out.last.speed = "normal";
  return out;
}

export function mount(root, ctx) {
  // Am Handy „tippen“ statt „klicken“
  const TOUCH = !!(window.matchMedia && matchMedia("(pointer: coarse)").matches);
  const klick = (t, k) => TOUCH ? t : k;
  const { h } = ctx;
  const rec = normRec(ctx.record);
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  let destroyed = false, cleanups = [], G = null;
  const audio = createAudio();
  const cfgSound = () => { const c = rec.last; audio.set({ on: c.sound !== false, vol: c.vol == null ? 0.6 : c.vol }); };
  cfgSound();
  const wrap = h("div", { class: "is bw" });
  root.appendChild(wrap);

  const persist = () => ctx.save({ played: rec.played, wins: rec.wins, saved: rec.saved, rulesets: rec.rulesets, last: rec.last, history: rec.history });
  // ---------- Statistik ----------
  const STATS_D = { KIND_ICON, FIG_NAME: E.FIG_NAME };
  const statsView = G0 => snapshot(G0, { winners: G0.phase === "over" ? G0.winners || [] : [], score: G0.players.map(P => P.score) });
  const statsTitle = v => "📊 Statistik" + (v.winners && v.winners.length ? " – " + v.winners.map(i => v.players[i].name).join(" & ") + (v.winners.length > 1 ? " gewinnen" : " gewinnt") : " – laufendes Spiel");
  const showStats = (v, host, onClose) => U.openOverlay(h, host, statsTitle(v), body => body.appendChild(E.statsRender(h, U, v, STATS_D)), onClose);
  function show(fn) {
    for (const c of cleanups.splice(0)) { try { c(); } catch (_) {} }
    wrap.textContent = "";
    fn();
    const sc = root.closest(".main-scroll"); if (sc) sc.scrollTop = 0;
  }
  const put = (el, ...kids) => { for (const k of kids.flat(Infinity)) if (k != null && k !== false) el.append(k); };
  const btn = (label, onclick, cls = "btn ghost", extra = {}) => h("button", { class: cls, type: "button", onclick, ...extra }, label);
  const card = (title, ...kids) => h("section", { class: "is-card" }, title ? h("h3", { class: "is-card-h" }, title) : null, ...kids);
  function tileCanvas(id, px, r = 0) {
    const cv = h("canvas", { class: "bw-tilecv", width: String(Math.round(px * dpr)), height: String(Math.round(px * dpr)) });
    cv.style.width = cv.style.height = px + "px";
    const g = cv.getContext("2d");
    g.translate(px * dpr / 2, px * dpr / 2); g.rotate(r * Math.PI / 2); g.translate(-px * dpr / 2, -px * dpr / 2);
    g.drawImage(tileImage(id, px * dpr), 0, 0, px * dpr, px * dpr);
    return cv;
  }
  /** kleine Figur als Bild (für Knöpfe und die Spielerliste) */
  function figIcon(type, color, px = 22) {
    const cv = h("canvas", { class: "bw-figcv", width: String(Math.round(px * dpr)), height: String(Math.round(px * dpr)) });
    cv.style.width = cv.style.height = px + "px";
    const g = cv.getContext("2d"); g.scale(dpr, dpr);
    if (type === "mage" || type === "witch") magicFigure(g, px / 2, px * 0.58, px * 0.62, type);
    else drawMeeple(g, px / 2, px * 0.48, px * (type === "big" ? 0.5 : 0.62), color, { type });
    return cv;
  }

  // -------------------------------------------------------------------
  // Regeln
  // -------------------------------------------------------------------
  function currentRules() {
    const c = rec.last;
    if (c.rulesId === "custom" && c.rules) return E.normalizeRules(c.rules);
    if (c.rulesId && c.rulesId.startsWith("saved:")) {
      const s = rec.rulesets.find(x => "saved:" + x.id === c.rulesId);
      if (s) return E.normalizeRules(s.rules);
    }
    const p = E.RULE_PRESETS.find(x => x.id === c.rulesId) || E.RULE_PRESETS[0];
    return E.normalizeRules(p.rules);
  }
  /** Abweichungen für Bots im gewählten Regelwerk */
  function currentBot() {
    const c = rec.last;
    if (c.rulesId === "custom") return clone(c.bot || {});
    if (c.rulesId && c.rulesId.startsWith("saved:")) { const s = rec.rulesets.find(x => "saved:" + x.id === c.rulesId); if (s) return clone(s.bot || {}); }
    return {};
  }
  const activeExt = R => E.EXPANSIONS.filter(x => R.ext[x.id]);
  function rulesSummary(R, bot) {
    const D = E.normalizeRules({}), out = [];
    out.push(E.deckSize(R) + 1 + " Plättchen");
    out.push(R.meeples + " Gefolgsleute");
    out.push(R.farmers ? "mit Bauern" : "ohne Bauern");
    for (const x of activeExt(R)) out.push(x.icon + " " + x.name);
    if (R.handSize > 1) out.push(R.handSize + " Plättchen auf der Hand");
    if (R.endScore) out.push("Ende bei " + R.endScore + " Punkten");
    if (R.smallCity) out.push("Zweier-Städte zählen halb");
    if (R.cityTile !== D.cityTile || R.cityPennant !== D.cityPennant) out.push("Stadt " + R.cityTile + "/Plättchen, Wappen " + R.cityPennant);
    if (R.roadTile !== D.roadTile) out.push("Straße " + R.roadTile + "/Plättchen");
    if (R.monastery !== D.monastery) out.push("Kloster " + R.monastery);
    if (R.farmers && R.farmerCity !== D.farmerCity) out.push("Bauern " + R.farmerCity + " je Stadt");
    if (R.unplaceable === "back") out.push("unpassende Plättchen zurück in den Stapel");
    if (!R.ext.river && R.startTile !== E.START_TILE) out.push("Start: " + E.TILES[R.startTile].name);
    if (R.ext.inns && (R.innTile !== D.innTile || R.cathTile !== D.cathTile || R.bigWeight !== D.bigWeight)) out.push("Wirtshaus " + R.innTile + ", Kathedrale " + R.cathTile + ", Großer zählt " + R.bigWeight);
    if (R.ext.traders && (!R.builder || !R.pigs)) out.push((R.builder ? "" : "ohne Baumeister ") + (R.pigs ? "" : "ohne Schweine"));
    const bt = botTag(bot); if (bt) out.push(bt);
    return out;
  }

  // ===================================================================
  // Übersicht
  // ===================================================================
  function lobby() {
    const c = rec.last;
    const el = h("div", { class: "is-lobby" });
    el.appendChild(h("div", { class: "bw-herobox" }, heroBanner(), h("div", { class: "bw-herotitle" }, "Burgen & Wege")));
    el.appendChild(h("div", { class: "is-hero" },
      h("p", { class: "is-lead" }, "Plättchen legen, Städte, Straßen und Klöster bauen, Gefolgsleute einsetzen – nach den Regeln des Lege-Klassikers, auf Wunsch mit allen Erweiterungen der Big Box. Gegen Bots oder zu mehreren an einem Gerät, mit eigenen Regeln und eigenem Plättchen-Stapel."),
      h("div", { class: "is-stat" }, rec.played ? rec.wins + (rec.wins === 1 ? " Sieg" : " Siege") + " aus " + rec.played + (rec.played === 1 ? " Spiel" : " Spielen") : "Noch kein Spiel gespielt")));
    if (rec.saved) {
      const S = rec.saved;
      el.appendChild(h("section", { class: "is-card is-resume" },
        h("div", null, h("b", null, "Gespeichertes Spiel"), h("div", { class: "is-muted" },
          "Zug " + S.turn + " · noch " + S.deck.length + " Plättchen · " + S.players.map(p => p.name + " " + p.score).join(", "))),
        h("div", { class: "is-row" },
          btn("Verwerfen", () => { if (confirm("Gespeichertes Spiel wirklich verwerfen?")) { rec.saved = null; persist(); show(lobby); } }),
          btn("Weiterspielen", () => { G = E.revive(rec.saved); show(gameScreen); }, "btn"))));
    }
    // Mitspieler
    const seatsEl = h("div", { class: "is-seats" });
    const drawSeats = () => {
      seatsEl.textContent = "";
      c.seats.forEach((s, i) => {
        const used = new Set(c.seats.map(x => x.color));
        const sw = h("button", { class: "is-swatch", type: "button", title: "Farbe wechseln", style: { background: E.COLORS[s.color].c }, onclick: () => {
          for (let k = 1; k <= E.COLORS.length; k++) { const n = (s.color + k) % E.COLORS.length; if (!used.has(n)) { s.color = n; break; } }
          persist(); drawSeats();
        } });
        const name = h("input", { class: "is-input", value: s.name, maxlength: "16", "aria-label": "Name", oninput: e => { s.name = e.target.value; persist(); } });
        const type = h("select", { class: "is-input", "aria-label": "Art", onchange: e => { const v = e.target.value; s.type = v === "human" ? "human" : "bot"; s.level = v === "easy" ? "easy" : "normal"; persist(); } },
          h("option", { value: "human", selected: s.type === "human" }, "Mensch"),
          h("option", { value: "normal", selected: s.type === "bot" && s.level !== "easy" }, "Bot"),
          h("option", { value: "easy", selected: s.type === "bot" && s.level === "easy" }, "Bot (leicht)"));
        const rm = h("button", { class: "is-x", type: "button", title: "Entfernen", disabled: c.seats.length <= 2, onclick: () => { c.seats.splice(i, 1); persist(); drawSeats(); } }, "✕");
        const moveSeat = d => { const j = i + d; if (j < 0 || j >= c.seats.length) return; [c.seats[i], c.seats[j]] = [c.seats[j], c.seats[i]]; persist(); drawSeats(); };
        const order = h("div", { class: "is-order" },
          h("button", { class: "is-x sm", type: "button", title: "Nach vorne", disabled: i === 0, onclick: () => moveSeat(-1) }, "▲"),
          h("button", { class: "is-x sm", type: "button", title: "Nach hinten", disabled: i === c.seats.length - 1, onclick: () => moveSeat(1) }, "▼"));
        seatsEl.appendChild(h("div", { class: "is-seat" }, h("span", { class: "is-seatno" }, String(i + 1)), sw, name, type, order, rm));
      });
      seatsEl.appendChild(h("label", { class: "is-inline is-startsel" }, "Wer beginnt? ",
        h("select", { class: "is-input", onchange: e => { c.startMode = e.target.value; persist(); } },
          h("option", { value: "random", selected: c.startMode !== "first" }, "Zufall"),
          h("option", { value: "first", selected: c.startMode === "first" }, (c.seats[0].name || "Spieler 1") + " (Platz 1), dann der Reihe nach"))));
      if (c.seats.length < 6) seatsEl.appendChild(btn("＋ Mitspieler", () => {
        const used = new Set(c.seats.map(x => x.color)), names = new Set(c.seats.map(x => x.name));
        c.seats.push({ name: BOT_NAMES.find(n => !names.has(n)) || "Bot", type: "bot", level: "normal", color: E.COLORS.findIndex((_, k) => !used.has(k)) });
        persist(); drawSeats();
      }, "btn subtle is-add"));
    };
    drawSeats();
    // Regeln
    const rulesInfo = h("div", { class: "is-rules-info" });
    const stripBox = h("div"), howBox = h("div");
    const drawRulesInfo = () => {
      rulesInfo.textContent = "";
      const p = E.RULE_PRESETS.find(x => x.id === c.rulesId);
      if (p) rulesInfo.appendChild(h("div", { class: "is-muted" }, p.desc));
      rulesInfo.appendChild(h("div", { class: "is-tags" }, rulesSummary(currentRules(), currentBot()).map(t => h("span", { class: "is-tag" }, t))));
      drawStrip();
      howBox.textContent = ""; howBox.appendChild(howTo(currentRules()));
    };
    const drawStrip = () => {
      stripBox.textContent = "";
      const R = currentRules(), eff = E.effectiveDeck(R);
      const ids = Object.keys(eff).filter(id => eff[id] > 0);
      let shown = ids;
      if (ids.length > 40) {
        const sets = [...new Set(ids.map(id => E.TILES[id].set))], per = Math.max(2, Math.floor(40 / sets.length));
        shown = sets.flatMap(st => ids.filter(id => E.TILES[id].set === st).slice(0, st === "base" ? per + 4 : per));
      }
      put(stripBox, h("div", { class: "bw-strip" }, shown.map(id => h("div", { class: "bw-stripitem", title: E.TILES[id].name }, tileCanvas(id, 46), h("small", null, "×" + eff[id])))),
        h("div", { class: "is-muted is-small" }, (shown.length < ids.length ? "Auszug: " + shown.length + " von " + ids.length + " Plättchenarten. " : "") +
          "Startplättchen: " + E.TILES[E.startTileOf(R)].name + ". Stapel, Punkte und Erweiterungen stellst du unter „Anpassen“ ein."));
    };
    const rulesSel = h("select", { class: "is-input", onchange: e => { c.rulesId = e.target.value; persist(); drawRulesInfo(); } },
      h("optgroup", { label: "Vorlagen" }, E.RULE_PRESETS.map(p => h("option", { value: p.id, selected: c.rulesId === p.id }, p.name))),
      rec.rulesets.length ? h("optgroup", { label: "Eigene Regelwerke" }, rec.rulesets.map(s => h("option", { value: "saved:" + s.id, selected: c.rulesId === "saved:" + s.id }, s.name))) : null,
      c.rulesId === "custom" ? h("option", { value: "custom", selected: true }, "Angepasst (nicht gespeichert)") : null);
    drawRulesInfo();
    const speedSel = h("select", { class: "is-input", onchange: e => { c.speed = e.target.value; persist(); } },
      Object.entries(SPEED_NAME).map(([k, n]) => h("option", { value: k, selected: c.speed === k }, n)));
    el.appendChild(h("div", { class: "is-cols" },
      card("Mitspieler", seatsEl,
        h("h3", { class: "is-card-h" }, "Regeln & Stapel"),
        h("div", { class: "is-row" }, rulesSel, btn("Anpassen …", () => show(rulesEditor))),
        rulesInfo,
        h("div", { class: "is-row" }, h("label", { class: "is-inline" }, "Bot-Tempo ", speedSel)),
        btn("Spiel starten", () => startGame(), "btn is-start")),
      card("Plättchen im Stapel", stripBox)));
    el.appendChild(howBox);
    { const hc = U.historyCard(h, rec.history, e => showStats(e, wrap)); if (hc) el.appendChild(hc); }
    wrap.appendChild(el);
  }

  /** Kleine Landschaft als Titelbild: Bots legen ein paar Plättchen, dann wird das Brett gezeichnet */
  function heroBanner() {
    const cv = h("canvas", { class: "bw-banner", "aria-hidden": "true" });
    requestAnimationFrame(() => {
      if (!cv.isConnected) return;
      try {
        const R = E.normalizeRules({ ext: { abbot: true, inns: true, traders: true } });
        const B = E.newGame({ rules: R, players: [{ bot: true, color: E.COLORS[0].c }, { bot: true, color: E.COLORS[1].c }, { bot: true, color: E.COLORS[2].c }] });
        const w = cv.clientWidth || 600, hh = cv.clientHeight || 150, rows = 2;
        const z = hh / (rows + 0.25), want = Math.ceil(w / z) + 1;
        // Bots legen einen breiten Streifen (zwei Reihen), damit das Bild die ganze Breite füllt
        for (let i = 0; i < 600 && B.phase !== "over"; i++) {
          const xs = Object.keys(B.board).map(k => +k.split(",")[0]);
          if (Math.max(...xs) - Math.min(...xs) + 1 >= want && Object.keys(B.board).length >= want * 1.6) break;
          let a;
          if (B.phase === "place") {
            const id = B.players[B.cur].hand[0];
            const pl = E.placements(B, id).filter(p => p.y >= 0 && p.y < rows);
            if (!pl.length) { a = E.botAction(B); }
            else { pl.sort((p, q) => Math.abs(q.x) - Math.abs(p.x)); const p = Math.random() < 0.65 ? pl[0] : pl[Math.floor(Math.random() * pl.length)]; a = { type: "place", t: id, ...p }; }
          } else if (B.phase === "meeple") {
            const sp = E.figureSpots(B).filter(x => x.t === "n");
            a = sp.length && Math.random() < 0.3 ? { type: "meeple", t: "n", fi: sp[Math.floor(Math.random() * sp.length)].fi } : { type: "meeple", fi: null };
          } else a = E.botAction(B);
          if (!a || E.act(B, a)) break;
        }
        cv.width = Math.round(w * dpr); cv.height = Math.round(hh * dpr);
        const g = cv.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0);
        const xs = Object.keys(B.board).map(k => +k.split(",")[0]);
        const cam = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (rows - 1) / 2, z };
        B.prevPlace = null;
        drawBoard(g, w, hh, { G: B, cam, t: 0, anim: null });
      } catch (e) { console.warn(e); }
    });
    return cv;
  }

  function howTo(R) {
    const li = (...t) => h("li", null, ...t);
    const X = R ? R.ext : {};
    const ext = [
      X.river && li(h("b", null, "🌊 Fluss: "), "Zuerst werden alle Flussplättchen gelegt – immer an das offene Flussende, nie zwei Kurven in dieselbe Richtung. Auf den Fluss selbst darf niemand."),
      X.abbot && li(h("b", null, "🧑‍🌾 Abt: "), "Dein Abt darf auf ein Kloster oder einen Garten. Gärten werten wie Klöster. Setzt du keinen Gefolgsmann ein, kannst du den Abt zurückholen und bekommst sofort seine Punkte."),
      X.inns && li(h("b", null, "🍺 Wirtshäuser & Kathedralen: "), "Straße mit Wirtshaus: fertig 2 je Plättchen, unfertig 0. Stadt mit Kathedrale: fertig 3 je Plättchen und Wappen, unfertig 0. Der große Gefolgsmann zählt doppelt."),
      X.traders && li(h("b", null, "🍷 Händler & Baumeister: "), "Wer eine Stadt mit Waren fertig baut, bekommt die Waren – je Sorte bringt die Mehrheit am Ende 10 Punkte. Baumeister (zu eigenem Gefolgsmann): verlängerst du später sein Gebiet, machst du einen Doppelzug. Schwein (zu eigenem Bauern): 4 statt 3 je Stadt."),
      X.flier && li(h("b", null, "🪂 Fluggeräte: "), "Setze einen Gefolgsmann ins Fluggerät: Würfel 1–3 entscheidet, wie weit er in Pfeilrichtung fliegt. Landen darf er in unfertigen Straßen, Städten und Klöstern – auch zu anderen dazu."),
      X.messages && li(h("b", null, "📜 Depeschen: "), "Jeder hat zwei Wertungsfiguren. Landet eine im eigenen Zug auf 5, 10, 15 …, gibt es eine Depesche: ausführen oder 2 Punkte nehmen."),
      X.ferries && li(h("b", null, "⛴️ Fähren: "), "Wer einen See legt, setzt eine Fähre zwischen zwei Stege. Wer eine Straße zu einer Fähre verlängert, darf diese versetzen."),
      X.gold && li(h("b", null, "🪙 Goldminen: "), "Ein Barren auf das Goldplättchen, einer daneben. Wird ein Gebiet fertig, nimmt die Mehrheit alle Barren seiner Plättchen. Am Ende: 1–3 Barren je 1, 4–6 je 2, 7–9 je 3, ab 10 je 4 Punkte."),
      X.mage && li(h("b", null, "🧙 Magier & Hexe: "), "Mit einem Zauberplättchen versetzt du Magier oder Hexe auf eine unfertige Straße oder Stadt. Magier: +1 je Plättchen, Hexe: Wertung halbiert."),
      X.robbers && li(h("b", null, "🥷 Räuber: "), "Mit einem Räuberplättchen setzt du deinen Räuber zu einem Mitspieler – bei dessen nächster Wertung bekommst du die Hälfte (aufgerundet). Steht er am Ende noch, gibt es " + R.robberEnd + " Punkte."),
      X.crop && li(h("b", null, "🌀 Kornkreise: "), "Wer ihn legt, entscheidet: alle setzen einen passenden Gefolgsmann dazu – oder alle müssen einen zurücknehmen.")
    ].filter(Boolean);
    return h("details", { class: "is-card is-howto" },
      h("summary", null, "So wird gespielt (Kurzregeln)"),
      h("ul", null,
        li(h("b", null, "Zug: "), "Plättchen legen – es muss an mindestens ein Plättchen grenzen, und alle Kanten müssen passen (Stadt an Stadt, Straße an Straße, Wiese an Wiese)."),
        li(h("b", null, "Gefolgsmann: "), "Danach darfst du einen Gefolgsmann auf das gerade gelegte Plättchen setzen – als Ritter (Stadt), Wegelagerer (Straße), Mönch (Kloster) oder Bauer (Wiese). Aber nur, wenn dort im ganzen Gebiet noch niemand steht."),
        li(h("b", null, "Wertung: "), "Fertige Straße: 1 Punkt je Plättchen. Fertige Stadt: 2 je Plättchen + 2 je Wappen. Kloster mit allen 8 Nachbarn: 9 Punkte. Danach kommen die Gefolgsleute zurück."),
        li(h("b", null, "Mehrheit: "), "Stehen mehrere Gefolgsleute in einem Gebiet, punktet nur, wer die meisten hat – bei Gleichstand alle."),
        li(h("b", null, "Spielende: "), "Wenn alle Plättchen liegen. Unfertige Städte, Straßen und Klöster bringen 1 Punkt je Plättchen (Wappen 1). Bauern bekommen 3 Punkte für jede fertige Stadt an ihrer Wiese."),
        ext,
        li(h("b", null, "Bedienung: "), "Mausrad = zoomen, ziehen = verschieben, Rechtsklick oder R = drehen, Enter = bestätigen, Strg+Z = zurücknehmen. Auf dem Handy mit zwei Fingern zoomen.")),
      h("div", { class: "is-muted is-small" }, "Fan-Nachbau für den privaten Gebrauch, angelehnt an „Carcassonne“ von Klaus-Jürgen Wrede und die Erweiterungen der Big Box."));
  }

  function startGame() {
    const c = rec.last;
    if (rec.saved && rec.saved.phase !== "over" && !confirm("Dein gespeichertes Spiel wird dabei ersetzt. Trotzdem ein neues Spiel starten?")) return;
    const R = currentRules();
    if (E.deckSize(R) < c.seats.length) { ctx.toast("Der Stapel ist zu klein."); return; }
    const players = c.seats.map((s, i) => ({ name: (s.name || "").trim() || (s.type === "bot" ? BOT_NAMES[i] : "Spieler " + (i + 1)), color: E.COLORS[s.color].c, bot: s.type === "bot", level: s.level }));
    G = E.newGame({ rules: R, bot: currentBot(), players, start: c.startMode === "first" ? 0 : null });
    rec.saved = G; persist();
    show(gameScreen);
  }

  // ===================================================================
  // Regel-, Erweiterungs- und Stapel-Editor
  // ===================================================================
  /** Einstellungen der Erweiterungen (nur aktive) */
  function extParamFields(K) {
    const { num, chk } = K;
    return {
      abbot: () => [num("Fertiger Garten", "garden", 0, 30, "Punkte")],
      inns: () => [num("Wirtshaus: je Plättchen", "innTile", 0, 10, "fertige Straße"),
        num("Kathedrale: je Plättchen", "cathTile", 0, 10, "fertige Stadt"),
        num("Kathedrale: je Wappen", "cathPennant", 0, 10),
        num("Großer Gefolgsmann zählt", "bigWeight", 1, 5, "für die Mehrheit"),
        num("Große Gefolgsleute je Spieler", "bigCount", 0, 5)],
      traders: () => [num("Mehrheit je Ware", "goodsPts", 0, 30, "Punkte am Ende"),
        chk("Baumeister", "builder", "Doppelzug"), chk("Schweine", "pigs"),
        num("Schwein: Bonus je Stadt", "pigBonus", 0, 10)],
      flier: () => [num("Würfel bis", "flyMax", 1, 6, "Flugweite 1 …")],
      messages: () => [num("Statt Depesche", "msgPts", 0, 10, "Punkte")],
      gold: () => [num("Barren je Stufe", "goldStep", 1, 10, "alle so viele Barren +1 Punkt je Barren")],
      mage: () => [num("Magier: + je Plättchen", "mageBonus", 0, 10)],
      robbers: () => [num("Räuber am Ende", "robberEnd", 0, 10, "Punkte")]
    };
  }
  /** Grundregeln (Lobby und im Spiel) */
  function baseSections(K) {
    const { num, chk, sel, sec } = K;
    return [
      sec("Ablauf",
        num("Gefolgsleute je Spieler", "meeples", 1, 20),
        num("Plättchen auf der Hand", "handSize", 1, 5, "1 = Original; mehr = du wählst aus"),
        num("Spielende bei Punkten", "endScore", 0, 999, "0 = wenn alle Plättchen liegen"),
        sel("Plättchen passt nirgends", "unplaceable", [["discard", "aus dem Spiel nehmen"], ["back", "zurück in den Stapel"]])),
      sec("Städte",
        num("Punkte je Plättchen", "cityTile", 0, 10, "fertige Stadt"),
        num("Punkte je Wappen", "cityPennant", 0, 10, "fertige Stadt"),
        num("Unfertig: je Plättchen", "cityIncTile", 0, 10, "Schlusswertung"),
        num("Unfertig: je Wappen", "cityIncPennant", 0, 10, "Schlusswertung"),
        chk("Zweier-Städte zählen halb", "smallCity", "alte Regel: Stadt aus 2 Plättchen bringt 2 statt 4")),
      sec("Straßen & Klöster",
        num("Straße: je Plättchen", "roadTile", 0, 10, "fertige Straße"),
        num("Straße unfertig: je Plättchen", "roadIncTile", 0, 10),
        num("Kloster fertig", "monastery", 0, 30, "Punkte"),
        chk("Unfertige Klöster zählen", "monasteryInc", "1 + je Nachbar")),
      sec("Bauern",
        chk("Bauern auf Wiesen", "farmers"),
        num("Punkte je fertiger Stadt", "farmerCity", 0, 10))
    ];
  }
  function rulesEditor() {
    const c = rec.last;
    const draft = clone(currentRules()), bot = currentBot();
    const editing = c.rulesId.startsWith("saved:") ? rec.rulesets.find(x => "saved:" + x.id === c.rulesId) : null;
    let name = editing ? editing.name : "Meine Regeln";
    const K = ruleKit(h, { draft, bot, split: E.SPLIT_RULES, onChange: () => drawTotal() });
    const extParams = extParamFields(K);
    const out = () => { const r = E.normalizeRules(draft); return { rules: r, bot: tidyBot(r, bot) }; };
    // Erweiterungen
    const extEl = h("div", { class: "bw-exts" });
    const drawExt = () => {
      extEl.textContent = "";
      for (const x of E.EXPANSIONS) {
        const on = draft.ext[x.id], n = E.SET_TILES[x.id].reduce((s, id) => s + (draft.deck[id] || 0), 0);
        const params = on && extParams[x.id] ? h("div", { class: "is-fields bw-extparams" }, extParams[x.id]()) : null;
        extEl.appendChild(h("div", { class: "bw-ext" + (on ? " on" : "") },
          h("label", { class: "bw-exthead" },
            h("input", { type: "checkbox", checked: on, onchange: e => { draft.ext[x.id] = e.target.checked; drawExt(); drawDeck(); } }),
            h("span", { class: "bw-exticon" }, x.icon),
            h("span", { class: "bw-extname" }, h("b", null, x.name), h("small", null, x.desc + (E.SET_TILES[x.id].length ? " · " + n + " Plättchen" : "")))),
          params));
      }
    };
    // Stapel
    const total = h("b");
    const drawTotal = () => { total.textContent = String(E.deckSize(E.normalizeRules(draft)) + 1); };
    const deckGrid = h("div", { class: "bw-deckwrap" });
    const drawDeck = () => {
      deckGrid.textContent = "";
      for (const set of ["base", ...E.EXP_IDS]) {
        const ids = E.SET_TILES[set].filter(id => id !== E.RIVER_START);
        if (!ids.length || (set !== "base" && !draft.ext[set])) continue;
        const grid = h("div", { class: "bw-deckgrid" });
        for (const id of ids) {
          const T = E.TILES[id];
          const n = h("b", null, String(draft.deck[id]));
          const set1 = v => { draft.deck[id] = Math.max(0, Math.min(40, v)); n.textContent = String(draft.deck[id]); drawTotal(); };
          const isStart = !draft.ext.river && draft.startTile === id;
          grid.appendChild(h("div", { class: "bw-deckitem" + (isStart ? " start" : ""), title: T.name },
            tileCanvas(id, 64),
            h("div", { class: "bw-deckname" }, T.name, T.rep ? h("small", null, " · ersetzt „" + E.TILES[T.rep].name + "“") : null),
            h("div", { class: "is-step" },
              h("button", { type: "button", class: "is-sb", onclick: () => set1(draft.deck[id] - 1) }, "−"), n,
              h("button", { type: "button", class: "is-sb", onclick: () => set1(draft.deck[id] + 1) }, "+")),
            set === "base" && !draft.ext.river ? h("button", { type: "button", class: "bw-startbtn", title: "Als Startplättchen", onclick: () => { draft.startTile = id; drawDeck(); } }, isStart ? "★ Start" : "☆ Start") : null));
        }
        deckGrid.appendChild(h("div", { class: "bw-dgroup" },
          h("div", { class: "bw-dgh" }, set === "base" ? "Grundspiel" : (E.EXPANSIONS.find(x => x.id === set).icon + " " + SET_NAME[set]),
            set === "river" ? h("small", null, " · Die Quelle ist das Startplättchen, der See kommt zuletzt.") : set === "abbot" ? h("small", null, " · Gartenplättchen ersetzen Plättchen des Grundspiels.") : null),
          grid));
      }
      drawTotal();
    };
    drawExt(); drawDeck();
    const forDeck = fn => { for (const id of E.TILE_IDS) if (id !== E.RIVER_START && (E.TILES[id].set === "base" || draft.ext[E.TILES[id].set])) fn(id); drawDeck(); };
    const deckBtns = h("div", { class: "is-row is-wrap" },
      btn("Original", () => { forDeck(id => { draft.deck[id] = E.DEFAULT_RULES.deck[id]; }); draft.startTile = E.START_TILE; drawDeck(); }, "btn subtle sm"),
      btn("Halb", () => forDeck(id => { draft.deck[id] = Math.round(draft.deck[id] / 2); }), "btn subtle sm"),
      btn("Doppelt", () => forDeck(id => { draft.deck[id] = Math.min(40, draft.deck[id] * 2); }), "btn subtle sm"),
      btn("Viele Städte", () => forDeck(id => { const T = E.TILES[id]; draft.deck[id] = T.city ? T.n * 2 : Math.ceil(T.n / 2); }), "btn subtle sm"),
      btn("Viele Klöster", () => { draft.deck.A = 6; draft.deck.B = 10; drawDeck(); }, "btn subtle sm"),
      btn("Alles auf 0", () => forDeck(id => { draft.deck[id] = 0; }), "btn subtle sm"));
    const extBtns = h("div", { class: "is-row is-wrap" },
      btn("Alle an (Big Box)", () => { for (const id of E.EXP_IDS) draft.ext[id] = true; drawExt(); drawDeck(); }, "btn subtle sm"),
      btn("Alle aus", () => { for (const id of E.EXP_IDS) draft.ext[id] = false; drawExt(); drawDeck(); }, "btn subtle sm"));

    const el = h("div", { class: "is-redit" },
      h("div", { class: "is-head" }, btn("← Zurück", () => show(lobby)), h("div", { class: "is-title sm" }, "Regeln, Erweiterungen & Stapel")),
      splitNote(h),
      h("div", { class: "is-rgrid" },
        h("section", { class: "is-card is-rsec wide" },
          h("div", { class: "is-row is-between is-wrap" }, h("h3", { class: "is-card-h" }, "Erweiterungen der Big Box"), extBtns),
          extEl),
        ...baseSections(K),
                h("section", { class: "is-card is-rsec wide" },
          h("div", { class: "is-row is-between is-wrap" }, h("h3", { class: "is-card-h" }, "Plättchen-Stapel"), h("span", { class: "is-muted" }, "zusammen ", total, " Plättchen (mit Startplättchen)")),
          deckBtns, deckGrid)),
      h("div", { class: "is-card is-rfoot" },
        h("label", { class: "is-inline" }, "Name ", h("input", { class: "is-input", value: name, maxlength: "30", oninput: e => { name = e.target.value; } })),
        h("div", { class: "is-row is-wrap" },
          editing ? btn("Löschen", () => { if (!confirm("Regelwerk „" + editing.name + "“ löschen?")) return; rec.rulesets = rec.rulesets.filter(x => x !== editing); c.rulesId = "original"; persist(); show(lobby); }) : null,
          btn("Nur für dieses Mal", () => { const o = out(); c.rulesId = "custom"; c.rules = o.rules; c.bot = o.bot; persist(); show(lobby); }),
          editing ? btn("Änderungen speichern", () => { const o = out(); editing.name = name.trim() || editing.name; editing.rules = o.rules; editing.bot = o.bot; editing.t = Date.now(); persist(); show(lobby); }, "btn") : null,
          btn(editing ? "Als neues speichern" : "Speichern", () => {
            const id = uid(), o = out();
            rec.rulesets.push({ id, name: name.trim() || "Meine Regeln", rules: o.rules, bot: o.bot, t: Date.now() });
            c.rulesId = "saved:" + id; persist(); show(lobby);
          }, editing ? "btn ghost" : "btn"))));
    wrap.appendChild(el);
  }

  // ===================================================================
  // Spiel
  // ===================================================================
  function gameScreen() {
    const cfg = rec.last;
    let cam = null, camTarget = null, raf = 0, dirty = true, botTimer = null, toastTimer = null;
    let sel = 0, rotSel = 0, tent = null, hoverCell = null, hoverSpot = null;
    let figType = null, pick = null, magicFig = "mage", ferrySel = null;   // Auswahl in den Zwischenschritten
    let modalKey = null, userModal = null, undo = [], undoKey = "", countedOver = G.phase === "over";
    let seenLog = G.log.length, lastActor = null;
    const anim = { now: 0, tiles: {}, meeples: {}, leaving: [], floats: [], glow: [], flights: [], die: null, until: 0 };
    const animOn = () => cfg.anim !== false;
    const X = () => G.rules.ext;

    const canvas = h("canvas", { class: "bw-canvas" });
    const banner = h("div", { class: "is-banner" });
    const toastEl = h("div", { class: "is-toast", hidden: true });
    const modalEl = h("div", { class: "is-modal", hidden: true });
    const zoomEl = h("div", { class: "bw-zoom" },
      btn("＋", () => zoomBy(1.25), "bw-zb", { title: "Hineinzoomen" }),
      btn("－", () => zoomBy(0.8), "bw-zb", { title: "Herauszoomen" }),
      btn("⌖", () => { camTarget = fitCam(G, boardEl.clientWidth, boardEl.clientHeight); }, "bw-zb", { title: "Alles zeigen" }));
    const boardEl = h("div", { class: "is-board bw-board" }, canvas, banner, zoomEl, toastEl, modalEl);
    const playersEl = h("div", { class: "is-players" });
    const tileEl = h("div", { class: "is-hand bw-tilebox" });
    const actionsEl = h("div", { class: "is-actions" });
    const logEl = h("div", { class: "is-log" });
    const side = h("div", { class: "is-side" }, playersEl, tileEl, actionsEl, h("details", { class: "is-logwrap", open: true }, h("summary", null, "Verlauf"), logEl));
    const soundBtn = btn("", () => { cfg.sound = cfg.sound === false; cfgSound(); syncSoundBtn(); persist(); audio.unlock(); audio.play("click"); }, "btn ghost sm", { title: "Ton an/aus" });
    const syncSoundBtn = () => { soundBtn.textContent = cfg.sound === false ? "🔇" : "🔊"; };
    syncSoundBtn();
    const fullBtn = btn("⛶ Vollbild", () => toggleFull(), "btn ghost sm");
    const top = h("div", { class: "is-gtop" },
      btn("← Übersicht", () => show(lobby), "btn ghost sm"),
      h("div", { class: "is-gname" }, "Burgen & Wege"),
      h("div", { class: "is-row is-wrap" }, btn(["📊", h("span", { class: "st-lbl" }, " Statistik")], () => openStats(), "btn ghost sm", { title: "Statistik" }), soundBtn, btn("⚙︎", () => openUser("settings"), "btn ghost sm", { title: "Ton, Animationen, Bot-Tempo" }), fullBtn, btn("Regeln", () => openUser("rules"), "btn ghost sm")));
    const flyEl = h("div", { class: "is-fly" });
    const gameEl = h("div", { class: "is-game" }, top, h("div", { class: "is-gmain" }, boardEl, side), flyEl);
    wrap.appendChild(gameEl);
    let statsOpen = false;
    function openStats() {
      if (statsOpen) return;
      statsOpen = true;
      showStats(statsView(G), gameEl, () => { statsOpen = false; scheduleBots(); });
    }
    gameEl.addEventListener("pointerdown", () => audio.unlock(), { once: true });

    const cur = () => G.players[G.cur];
    const who = () => { const a = E.actor(G); return a == null ? G.cur : a; };
    const actorP = () => G.players[who()];
    const humanTurn = () => G.phase !== "over" && !actorP().bot;
    const handTile = () => cur().hand[Math.min(sel, cur().hand.length - 1)];
    const tp = () => G.tp;

    // ---------- Vollbild ----------
    const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement;
    const isFull = () => fsEl() === gameEl || gameEl.classList.contains("pseudo-full");
    function syncFull() { fullBtn.textContent = isFull() ? "⤡ Vollbild aus" : "⛶ Vollbild"; dirty = true; }
    function toggleFull() {
      if (fsEl()) { (document.exitFullscreen || document.webkitExitFullscreen).call(document); return; }
      if (gameEl.classList.contains("pseudo-full")) { gameEl.classList.remove("pseudo-full"); syncFull(); return; }
      const req = gameEl.requestFullscreen || gameEl.webkitRequestFullscreen;
      const fallback = () => { gameEl.classList.add("pseudo-full"); syncFull(); };
      if (!req) { fallback(); return; }
      try { const r = req.call(gameEl); if (r && r.catch) r.catch(fallback); } catch (_) { fallback(); }
    }
    document.addEventListener("fullscreenchange", syncFull);
    document.addEventListener("webkitfullscreenchange", syncFull);
    cleanups.push(() => {
      document.removeEventListener("fullscreenchange", syncFull);
      document.removeEventListener("webkitfullscreenchange", syncFull);
      if (fsEl() === gameEl) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    });

    // ---------- Kamera ----------
    function zoomBy(f, px, py) {
      const w = boardEl.clientWidth, hh = boardEl.clientHeight;
      if (px == null) { px = w / 2; py = hh / 2; }
      const [wx, wy] = toWorld(cam, w, hh, px, py);
      cam.z = Math.max(18, Math.min(260, cam.z * f));
      const [nx, ny] = toWorld(cam, w, hh, px, py);
      cam.x += wx - nx; cam.y += wy - ny;
      camTarget = null; dirty = true;
    }
    function ensureVisible(x, y) {
      const w = boardEl.clientWidth, hh = boardEl.clientHeight;
      const [sx, sy] = toScreen(cam, w, hh, x, y);
      const m = cam.z * 0.8;
      if (sx < m || sy < m || sx > w - m || sy > hh - m) camTarget = { x, y, z: cam.z };
    }
    canvas.addEventListener("wheel", e => { e.preventDefault(); const r = canvas.getBoundingClientRect(); zoomBy(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
    const ptrs = new Map();
    let drag = null, pinch = null;
    const pos = e => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    canvas.addEventListener("contextmenu", e => { e.preventDefault(); if (humanTurn() && G.phase === "place") rotate(1); });
    canvas.addEventListener("pointerdown", e => {
      if (e.button === 2) return;
      try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
      ptrs.set(e.pointerId, pos(e));
      if (ptrs.size === 1) drag = { start: pos(e), last: pos(e), moved: false };
      if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]) }; drag = null; }
    });
    canvas.addEventListener("pointermove", e => {
      const p = pos(e);
      if (ptrs.has(e.pointerId)) ptrs.set(e.pointerId, p);
      if (pinch && ptrs.size === 2) {
        const [a, b] = [...ptrs.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (pinch.d > 0) zoomBy(d / pinch.d, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
        pinch.d = d; return;
      }
      if (drag) {
        if (!drag.moved && Math.hypot(p[0] - drag.start[0], p[1] - drag.start[1]) > 7) drag.moved = true;
        if (drag.moved) { cam.x -= (p[0] - drag.last[0]) / cam.z; cam.y -= (p[1] - drag.last[1]) / cam.z; camTarget = null; dirty = true; canvas.style.cursor = "grabbing"; }
        drag.last = p;
        if (drag.moved) return;
      }
      hoverAt(p);
    });
    const end = e => {
      const wasDrag = drag && drag.moved;
      const p = pos(e);
      ptrs.delete(e.pointerId);
      if (ptrs.size < 2) pinch = null;
      if (drag && !wasDrag && ptrs.size === 0) clickAt(p);
      if (ptrs.size === 0) drag = null;
      canvas.style.cursor = "";
    };
    canvas.addEventListener("pointerup", end);
    canvas.addEventListener("pointercancel", e => { ptrs.delete(e.pointerId); drag = null; pinch = null; });
    canvas.addEventListener("pointerleave", () => { if (!drag) { hoverCell = null; hoverSpot = null; dirty = true; } });

    // ---------- Legen ----------
    let cellCache = null, cellKey = "";
    function legal() {
      const id = handTile(), k = G.turn + ":" + id + ":" + Object.keys(G.board).length;
      if (cellKey === k) return cellCache;
      const m = new Map();
      for (const [x, y] of E.frontier(G)) {
        const rs = [0, 1, 2, 3].filter(r => E.fits(G, id, x, y, r));
        if (rs.length) m.set(x + "," + y, rs);
      }
      cellKey = k; cellCache = m;
      return m;
    }
    function cellAt(p) {
      const [wx, wy] = toWorld(cam, boardEl.clientWidth, boardEl.clientHeight, p[0], p[1]);
      return [Math.round(wx), Math.round(wy)];
    }

    // ---------- Plätze der Zwischenschritte ----------
    const featXY = (x, y, fi) => { const T = E.tileAt(G, x, y); const [fx, fy] = E.featPos(T.t, T.r, fi); return [x + fx, y + fy]; };
    const featKind = (x, y, fi) => { const T = E.tileAt(G, x, y); return fi < 0 ? "fly" : E.rot(T.t, T.r).feats[fi].k; };
    function figTypes() {
      const s = E.figureSpots(G), out = [];
      for (const t of ["n", "big", "abbot", "builder", "pig", "fly"]) if (s.some(x => x.t === t)) out.push(t);
      return out;
    }
    /** Alle anklickbaren Plätze der aktuellen Phase: [{id, x, y, kind, t, on, label, fill, small, color, dir, act}] */
    function spotsNow() {
      if (!humanTurn()) return [];
      const T = tp(), out = [];
      switch (G.phase) {
        case "meeple": {
          const types = figTypes();
          if (!types.includes(figType)) figType = types[0] || null;
          const rt = E.rot(E.tileAt(G, T.x, T.y).t, E.tileAt(G, T.x, T.y).r);
          for (const s of E.figureSpots(G)) {
            if (s.t !== figType) continue;
            const [x, y] = featXY(T.x, T.y, s.fi);
            out.push({ id: "f:" + s.t + ":" + s.fi, x, y, kind: s.fi < 0 ? "fly" : rt.feats[s.fi].k, t: s.t, dir: rt.fly != null ? rt.fly : 0, on: pick && pick.t === s.t && pick.fi === s.fi, act: () => { pick = pick && pick.t === s.t && pick.fi === s.fi ? null : { t: s.t, fi: s.fi }; audio.play("meeple"); } });
          }
          break;
        }
        case "fly":
          for (const fi of E.flyOptions(G)) { const [x, y] = featXY(T.fly.x, T.fly.y, fi); out.push({ id: "y:" + fi, x, y, kind: featKind(T.fly.x, T.fly.y, fi), t: "n", on: pick === fi, act: () => { if (pick === fi) humanAct({ type: "fly", fi }); else { pick = fi; audio.play("meeple"); } } }); }
          break;
        case "gold":
          for (const [x, y] of E.goldOptions(G)) out.push({ id: "g:" + x + "," + y, x, y, label: "+", fill: "#ffd740", act: () => humanAct({ type: "gold", x, y }) });
          break;
        case "magic":
          for (const s of E.magicSpots(G, magicFig)) { const [x, y] = featXY(s.x, s.y, s.fi); const id = "m:" + s.x + "," + s.y + "," + s.fi; out.push({ id, x, y, t: magicFig, small: true, fill: magicFig === "mage" ? "rgba(180,150,255,.85)" : "rgba(150,220,110,.85)", on: pick === id, act: () => { if (pick === id) confirmStep(); else { pick = id; audio.play("click"); } } }); }
          break;
        case "ferry": case "fmove": {
          const lake = G.phase === "ferry" ? { x: T.x, y: T.y } : ferrySel && ferrySel.i != null ? G.ferries[ferrySel.i] : null;
          if (G.phase === "fmove" && !lake) {
            for (const i of T.fc) { const fe = G.ferries[i]; out.push({ id: "c:" + i, x: fe.x, y: fe.y, label: "⛴", fill: "#9fd4f2", act: () => { ferrySel = { i, a: null, b: null }; audio.play("click"); } }); }
            break;
          }
          const L = E.tileAt(G, lake.x, lake.y), rt = E.rot(L.t, L.r);
          for (const fi of E.piers(G, lake.x, lake.y)) {
            const [x, y] = featXY(lake.x, lake.y, fi);
            const chosen = ferrySel && (ferrySel.a === fi || ferrySel.b === fi);
            out.push({ id: "p:" + fi, x, y, label: SIDE_LETTER[rt.feats[fi].sides[0]], fill: chosen ? "#ffd740" : "rgba(255,255,255,.9)", act: () => pierClick(fi) });
          }
          break;
        }
        case "msgpick": case "croppick": {
          const opts = G.phase === "msgpick" ? E.msgPickOptions(G) : E.cropOptions(G, who());
          for (const i of opts) {
            const m = G.meeples[i], [x, y] = featXY(m.x, m.y, m.fi);
            out.push({ id: "k:" + i, x: x + 0.08, y: y - 0.12, label: G.phase === "croppick" && tp().cropMode === "A" ? "+" : "−", fill: pick === i ? "#ffd740" : "rgba(255,255,255,.9)", act: () => { if (pick === i) confirmStep(); else { pick = i; audio.play("click"); } } });
          }
          break;
        }
      }
      return out;
    }
    function pierClick(fi) {
      if (!ferrySel) ferrySel = { i: G.phase === "fmove" ? null : -1, a: null, b: null };
      if (ferrySel.a === fi) ferrySel.a = ferrySel.b, ferrySel.b = null;
      else if (ferrySel.b === fi) ferrySel.b = null;
      else if (ferrySel.a == null) ferrySel.a = fi;
      else ferrySel.b = fi;
      audio.play("click"); render();
    }
    function spotAt(p) {
      const w = boardEl.clientWidth, hh = boardEl.clientHeight;
      let best = null, bd = Math.max(16, cam.z * 0.16);
      for (const s of spotsNow()) { const [sx, sy] = toScreen(cam, w, hh, s.x, s.y); const d = Math.hypot(sx - p[0], sy - p[1]); if (d < bd) { bd = d; best = s; } }
      return best;
    }
    function hoverAt(p) {
      if (!humanTurn()) return;
      if (G.phase === "place") {
        const c = cellAt(p), k = c.join(",");
        const nk = legal().has(k) || !E.tileAt(G, c[0], c[1]) ? k : null;
        if ((hoverCell && hoverCell.join(",")) !== nk) { hoverCell = nk ? c : null; dirty = true; }
        canvas.style.cursor = legal().has(k) ? "pointer" : "";
      } else {
        const s = spotAt(p), id = s ? s.id : null;
        if (id !== hoverSpot) { hoverSpot = id; dirty = true; }
        canvas.style.cursor = s ? "pointer" : "";
      }
    }
    function clickAt(p) {
      audio.unlock();
      if (!humanTurn()) return;
      if (G.phase === "place") {
        const c = cellAt(p), k = c.join(","), rs = legal().get(k);
        if (!rs) { if (tent) { tent = null; render(); } return; }
        if (tent && tent.x === c[0] && tent.y === c[1]) { rotate(1); return; }
        const r = rs.includes(rotSel) ? rotSel : rs[0];
        tent = { x: c[0], y: c[1], r }; rotSel = r;
        audio.play("rotate"); render();
        return;
      }
      const s = spotAt(p);
      if (s) { s.act(); render(); return; }
      if (G.phase === "gold") {   // Klick irgendwo auf ein erlaubtes Plättchen
        const c = cellAt(p);
        if (E.goldOptions(G).some(([x, y]) => x === c[0] && y === c[1])) humanAct({ type: "gold", x: c[0], y: c[1] });
      }
    }
    function rotate(d) {
      if (!humanTurn() || G.phase !== "place") return;
      if (tent) {
        const rs = legal().get(tent.x + "," + tent.y) || [];
        if (rs.length <= 1) { toast(rs.length ? "Hier passt nur diese Drehung." : ""); return; }
        let i = rs.indexOf(tent.r);
        i = (i + (d > 0 ? 1 : rs.length - 1)) % rs.length;
        tent.r = rs[i]; rotSel = tent.r;
      } else rotSel = (rotSel + (d > 0 ? 1 : 3)) % 4;
      audio.play("rotate"); render();
    }

    // ---------- Aktionen eines Menschen ----------
    function humanAct(a) {
      const snap = JSON.stringify(G), before = G.turn, beforeWho = who();
      const err = E.act(G, a);
      if (err) { toast(err); audio.play("error"); return false; }
      const random = (a.type === "meeple" && a.t === "fly") || (G.fx || []).some(e => e.k === "msg");
      if (random || G.turn !== before || G.phase === "over" || who() !== beforeWho) undo = [];
      else undo.push(snap);
      undoKey = G.turn + ":" + who();
      tent = null; pick = null; hoverSpot = null; ferrySel = null;
      after();
      return true;
    }
    function confirmPlace() { if (tent) humanAct({ type: "place", t: handTile(), x: tent.x, y: tent.y, r: tent.r }); }
    /** Bestätigen (Enter / Knopf) in den Zwischenschritten */
    function confirmStep() {
      switch (G.phase) {
        case "place": return confirmPlace();
        case "meeple": return humanAct(pick ? { type: "meeple", t: pick.t, fi: pick.fi } : { type: "meeple", fi: null });
        case "fly": if (pick != null) humanAct({ type: "fly", fi: pick }); return;
        case "magic": if (pick) { const [x, y, fi] = pick.slice(2).split(",").map(Number); humanAct({ type: "magic", fig: magicFig, x, y, fi }); } return;
        case "ferry": if (ferrySel && ferrySel.a != null && ferrySel.b != null) humanAct({ type: "ferry", a: ferrySel.a, b: ferrySel.b }); return;
        case "fmove": if (ferrySel && ferrySel.i != null && ferrySel.a != null && ferrySel.b != null) humanAct({ type: "fmove", i: ferrySel.i, a: ferrySel.a, b: ferrySel.b }); return;
        case "msgpick": if (pick != null) humanAct({ type: "msgpick", m: pick }); return;
        case "croppick": if (pick != null) humanAct({ type: "croppick", m: pick }); return;
      }
    }
    function doUndo() {
      if (!undo.length) return;
      G = E.revive(JSON.parse(undo.pop()));
      G.fx = []; tent = null; pick = null; hoverSpot = null; ferrySel = null; cellKey = "";
      rec.saved = G; persist(); audio.play("click"); render();
    }

    // ---------- nach jeder Aktion ----------
    function after() {
      cellKey = "";
      if (G.phase === "over" && !countedOver) {
        countedOver = true; rec.played++;
        if (G.winners.some(i => !G.players[i].bot)) rec.wins++;
        rec.saved = null; rec.history = pushHistory(rec.history, statsView(G));
      } else if (G.phase !== "over") rec.saved = G;
      persist();
      if (sel >= cur().hand.length) sel = 0;
      if (undoKey !== G.turn + ":" + who()) undo = [];
      const w = who();
      if (G.phase !== "over" && w !== lastActor && !G.players[w].bot && G.players.filter(p => !p.bot).length > 1) toast(G.players[w].name + " ist dran.");
      lastActor = w;
      render();
      processFx((G.fx || []).slice());
      if (G.prevPlace) ensureVisible(G.prevPlace.x, G.prevPlace.y);
      if (G.phase === "fly" && tp() && tp().fly) ensureVisible(tp().fly.x, tp().fly.y);
      scheduleBots();
    }

    // ---------- Bots ----------
    function scheduleBots() {
      if (botTimer || destroyed || G.phase === "over" || !actorP().bot) return;
      const base = SPEED[cfg.speed] || 600;
      const delay = G.phase === "place" ? base : G.phase === "meeple" ? Math.round(base * 0.6) : Math.round(base * 0.8);
      botTimer = setTimeout(() => {
        botTimer = null;
        if (destroyed || !canvas.isConnected) return;
        if (ctx.blocked() || statsOpen) { botTimer = setTimeout(() => { botTimer = null; scheduleBots(); }, 400); return; }
        const a = E.botAction(G);
        const err = a ? E.act(G, a) : "keine Aktion";
        if (err) { console.warn("Bot-Fehler", a, err); toast("Bot hängt: " + err); return; }
        undo = [];
        after();
      }, delay);
    }
    cleanups.push(() => { clearTimeout(botTimer); botTimer = null; });

    // ---------- Animationen & Töne ----------
    const center = el => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
    function worldClient(x, y) { const r = canvas.getBoundingClientRect(); const [sx, sy] = toScreen(cam, boardEl.clientWidth, boardEl.clientHeight, x, y); return [r.left + sx, r.top + sy]; }
    function bump(p) { const el = playersEl.querySelector('[data-p="' + p + '"]'); if (!el) return; el.classList.remove("is-bump"); void el.offsetWidth; el.classList.add("is-bump"); }
    function flyText(from, p, text, delay, bg) {
      if (!animOn()) { setTimeout(() => bump(p), delay); return; }
      const el = playersEl.querySelector('[data-p="' + p + '"]'), to = el ? center(el) : from;
      const chip = h("div", { class: "is-flychip bw-pts", style: { left: from[0] + "px", top: from[1] + "px", background: bg || G.players[p].color } }, text);
      flyEl.appendChild(chip);
      const dx = to[0] - from[0], dy = to[1] - from[1];
      const a = chip.animate([
        { transform: "translate(-50%,-50%) scale(.4)", opacity: 0 },
        { transform: "translate(-50%,-50%) scale(1.2)", opacity: 1, offset: 0.18 },
        { transform: "translate(-50%,-50%) scale(1)", opacity: 1, offset: 0.45 },
        { transform: "translate(calc(-50% + " + dx + "px), calc(-50% + " + dy + "px)) scale(.7)", opacity: 0.9 }
      ], { duration: 1300, delay, easing: "ease-in-out", fill: "both" });
      a.onfinish = () => { chip.remove(); bump(p); audio.play("soft"); };
    }
    const playerClient = p => { const el = playersEl.querySelector('[data-p="' + p + '"]'); return el ? center(el) : [0, 0]; };
    function processFx(list) {
      const now = performance.now();
      let d = 0;
      for (const e of list) {
        switch (e.k) {
          case "place": anim.tiles[e.x + "," + e.y] = now; audio.play("tile"); break;
          case "meeple": anim.meeples[e.x + "," + e.y + "," + e.fi] = now + (e.flown ? 50 : 120); setTimeout(() => audio.play(e.t === "pig" ? "oink" : e.t === "builder" ? "settlement" : "meeple"), 120); break;
          case "complete": anim.glow.push({ tiles: e.tiles || [], t0: now + 200 }); break;
          case "score": {
            const t0 = now + 250 + d;
            if (e.tiles && e.tiles.length) anim.glow.push({ tiles: e.tiles, t0 });
            const each = e.each || e.win.map(p => [p, e.pts]);
            each.forEach(([p, pts], j) => {
              anim.floats.push({ x: e.x + (j - (each.length - 1) / 2) * 0.3, y: e.y - 0.1, text: "+" + pts, color: G.players[p].color, t0 });
              flyText(worldClient(e.x, e.y), p, "+" + pts, 250 + d + 500);
            });
            setTimeout(() => audio.play(e.kind === "city" ? "island" : e.kind === "road" ? "coins" : e.kind === "mon" || e.kind === "garden" ? "bell" : "horn"), 250 + d);
            d += e.final ? 450 : 250;
            break;
          }
          case "return": for (const m of e.list) { const T = G.board[m.x + "," + m.y]; if (!T) continue; const [fx, fy] = E.featPos(T.t, T.r, m.fi); anim.leaving.push({ x: m.x + fx, y: m.y + fy, color: G.players[m.p].color, type: m.t, t0: now + 600 }); } break;
          case "draw": if (!G.players[e.p].bot) audio.play("draw"); break;
          case "discard": toast("„" + E.TILES[e.t].name + "“ passt nirgends – aus dem Spiel."); break;
          case "turn": if (!G.players[e.p].bot && G.players.some(x => x.bot)) setTimeout(() => audio.play("turn"), 200); break;
          case "win": setTimeout(() => audio.play("win"), 600 + d); break;
          case "gold": anim.floats.push({ x: e.x, y: e.y - 0.2, text: "+🪙", color: "#ffd740", t0: now }); audio.play("coins"); break;
          case "goldtake": flyText(worldClient(e.x, e.y), e.p, "🪙", 300 + d, "#c8961c"); setTimeout(() => audio.play("coins"), 300 + d); d += 120; break;
          case "goods": { const t = Object.entries(e.goods).map(([w, n]) => (n > 1 ? n + "×" : "") + E.GOODS_ICON[w]).join(" "); flyText(worldClient(e.x, e.y), e.p, t, 500 + d, "#6b4a2a"); setTimeout(() => audio.play("gain", "wool"), 500 + d); break; }
          case "magic": audio.play("magic"); break;
          case "magicoff": setTimeout(() => audio.play("soft"), 200 + d); break;
          case "robber": audio.play("robber"); break;
          case "rob": flyText(playerClient(e.from), e.p, "+" + e.pts + " 🥷", 600 + d); setTimeout(() => audio.play("steal"), 500 + d); toast(E.duText(G.players[e.p].name + "s Räuber schnappt " + e.pts + " Punkte!")); break;
          case "fly": {
            const T = E.tileAt(G, e.from[0], e.from[1]), dir = T ? E.rot(T.t, T.r).fly : 0;
            anim.die = { x: e.from[0], y: e.from[1], v: e.d, t0: now };
            anim.flights.push({ from: [e.from[0], e.from[1]], to: e.to, dir, color: G.players[e.p].color, ok: e.ok, t0: now + 900 });
            audio.play("roll"); setTimeout(() => audio.play("whoosh"), 900);
            if (!e.ok) setTimeout(() => toast("Gewürfelt: " + e.d + " – kein Landeplatz, der Gefolgsmann kommt zurück."), 1500);
            d += 1500;
            break;
          }
          case "ferry": audio.play("ship"); break;
          case "msg": setTimeout(() => audio.play("scroll"), 300 + d); break;
          case "dark": setTimeout(() => audio.play("bell"), 200 + d); break;
          case "msgpts": flyText(playerClient(e.p), e.p, "+" + e.pts + " 📜", 200 + d); break;
          case "crop": audio.play("horn"); break;
          case "builder": toast("Baumeister! Nach diesem Zug folgt ein Doppelzug."); setTimeout(() => audio.play("offer"), 300); break;
          case "bonus": if (!G.players[e.p].bot) toast(e.why === "builder" ? "Doppelzug dank Baumeister!" : "Weiterer Zug dank Depesche!"); audio.play("offer"); break;
        }
      }
      anim.until = Math.max(anim.until, now + d + 2400);
      dirty = true;
    }

    // ---------- Hinweise ----------
    function toast(text) {
      if (!text) return;
      text = E.duText(text);   // wer „Du“ heißt, wird auch so angesprochen
      toastEl.textContent = text; toastEl.hidden = false;
      clearTimeout(toastTimer); toastTimer = setTimeout(() => { toastEl.hidden = true; }, 2600);
    }
    cleanups.push(() => clearTimeout(toastTimer));

    // ---------- Zeichnen ----------
    const loop = t => {
      if (destroyed || !canvas.isConnected) return;
      raf = requestAnimationFrame(loop);
      const w = boardEl.clientWidth, hh = boardEl.clientHeight;
      if (!w || !hh) return;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(hh * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(hh * dpr); dirty = true; }
      if (!cam) { cam = fitCam(G, w, hh); cam.z = Math.min(cam.z, 110); }
      if (camTarget) {
        const k = 0.16;
        cam.x += (camTarget.x - cam.x) * k; cam.y += (camTarget.y - cam.y) * k; cam.z += (camTarget.z - cam.z) * k;
        if (Math.abs(camTarget.x - cam.x) < 0.01 && Math.abs(camTarget.y - cam.y) < 0.01 && Math.abs(camTarget.z - cam.z) < 0.5) camTarget = null;
        dirty = true;
      }
      if (pumpTiles(dirty ? 4 : 10)) dirty = true;   // schärfere Plättchen nach und nach
      const interactive = humanTurn();
      const animating = animOn() && t < anim.until;
      if (!dirty && !interactive && !animating) return;
      dirty = false;
      anim.now = t;
      const g = canvas.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0);
      let cells = null, ghost = null, hiTiles = null, ferryPrev = null;
      if (humanTurn() && G.phase === "place" && cur().hand.length) {
        const L = legal();
        cells = [...L.keys()].map(k => k.split(",").map(Number));
        if (tent) ghost = { t: handTile(), x: tent.x, y: tent.y, r: tent.r, ok: true, tent: true };
        else if (hoverCell) {
          const rs = L.get(hoverCell.join(","));
          ghost = { t: handTile(), x: hoverCell[0], y: hoverCell[1], r: rs ? (rs.includes(rotSel) ? rotSel : rs[0]) : rotSel, ok: !!rs };
        }
      }
      if (humanTurn() && G.phase === "gold") hiTiles = E.goldOptions(G);
      if (humanTurn() && G.phase === "fly" && tp().fly) hiTiles = [[tp().fly.x, tp().fly.y, "rgba(120,200,255,1)"]];
      if (humanTurn() && (G.phase === "ferry" || G.phase === "fmove") && ferrySel && ferrySel.a != null && ferrySel.b != null) {
        const lake = G.phase === "ferry" ? tp() : G.ferries[ferrySel.i];
        ferryPrev = { x: lake.x, y: lake.y, a: ferrySel.a, b: ferrySel.b };
      }
      drawBoard(g, w, hh, {
        G, cam, t, cells, ghost, spots: spotsNow(), hoverSpot, meepleColor: actorP().color, hiTiles, ferryPrev,
        anim: animOn() ? anim : null, lastColor: G.prevPlace ? G.players[G.prevPlace.p].color : null
      });
    };
    raf = requestAnimationFrame(loop);
    cleanups.push(() => cancelAnimationFrame(raf));

    // ---------- Tastatur ----------
    const onKey = e => {
      if (destroyed || ctx.blocked() || /INPUT|SELECT|TEXTAREA/.test((e.target && e.target.tagName) || "")) return;
      if (e.key === "Escape") {
        if (userModal) { closeUser(); e.preventDefault(); }
        else if (tent || pick != null || ferrySel) { tent = null; pick = null; ferrySel = null; render(); }
        else if (gameEl.classList.contains("pseudo-full")) toggleFull();
        return;
      }
      if ((e.key === "z" || e.key === "Z") && (e.ctrlKey || e.metaKey) && undo.length) { e.preventDefault(); doUndo(); return; }
      if (!humanTurn() || modalKey) return;
      if (e.key === "r" || e.key === "R") { e.preventDefault(); rotate(e.shiftKey ? -1 : 1); }
      else if (e.key === "q" || e.key === "Q") { e.preventDefault(); rotate(-1); }
      else if (e.key === "Enter") { e.preventDefault(); confirmStep(); }
      else if (e.key === "+" || e.key === "=") zoomBy(1.2);
      else if (e.key === "-") zoomBy(1 / 1.2);
    };
    window.addEventListener("keydown", onKey);
    cleanups.push(() => window.removeEventListener("keydown", onKey));

    // ---------- Seitenleiste ----------
    function playerExtras(p, i) {
      const R = G.rules, x = R.ext, out = [];
      const fig = (t, n, title) => h("span", { class: "bw-fx" + (n ? "" : " off"), title }, figIcon(t, p.color, 16), n > 1 ? h("small", null, "×" + n) : null);
      if (x.inns && R.bigCount) out.push(fig("big", p.big, "Großer Gefolgsmann" + (p.big ? " im Vorrat" : " auf dem Brett")));
      if (x.abbot) out.push(fig("abbot", p.abbot, "Abt" + (p.abbot ? " im Vorrat" : " auf dem Brett")));
      if (x.traders && R.builder) out.push(fig("builder", p.builder, "Baumeister" + (p.builder ? " im Vorrat" : " auf dem Brett")));
      if (x.traders && R.pigs) out.push(fig("pig", p.pig, "Schwein" + (p.pig ? " im Vorrat" : " auf dem Brett")));
      if (x.traders) for (const w of Object.keys(E.GOODS)) if (p.goods[w]) out.push(h("span", { class: "bw-fx", title: E.GOODS[w] }, E.GOODS_ICON[w], h("small", null, String(p.goods[w]))));
      if (x.gold && p.gold) out.push(h("span", { class: "bw-fx", title: p.gold + " Goldbarren = " + E.goldValue(p.gold, R.goldStep) + " Punkte am Ende" }, "🪙", h("small", null, String(p.gold))));
      if (x.messages) out.push(h("span", { class: "bw-fx", title: "Wertungsfiguren (Depeschen auf 5, 10, 15 …)" }, "📜", h("small", null, p.mk[0] + "·" + p.mk[1])));
      if (x.robbers && p.rob != null && p.rob >= 0) out.push(h("span", { class: "bw-fx", title: "Räuber bei " + G.players[p.rob].name }, "🥷→", h("span", { class: "is-dot", style: { background: G.players[p.rob].color } })));
      void i;
      return out.length ? h("div", { class: "bw-extras" }, out) : null;
    }
    function render() {
      dirty = true;
      const R = G.rules, A = actorP();
      banner.textContent = "";
      // am Handy kürzer, damit die Zeile nicht drei Reihen hoch wird und das Brett verdeckt
      const small = window.innerWidth <= 560;
      put(banner, h("span", { class: "is-dot", style: { background: A.color } }), h("b", null, A.name), h("span", null, "· " + (small ? phaseText() + " · " + G.deck.length + " übrig" : "noch " + G.deck.length + " Plättchen – " + phaseText())));
      // Spieler
      playersEl.textContent = "";
      let proj = null;
      try { proj = E.projected(G); } catch (_) {}
      G.players.forEach((p, i) => {
        const meeplesEl = h("span", { class: "bw-meeples", title: p.meeples + " Gefolgsleute frei" });
        for (let k = 0; k < R.meeples; k++) meeplesEl.appendChild(h("i", { class: k < p.meeples ? "on" : "", style: { color: p.color } }));
        playersEl.appendChild(h("div", { class: "is-pl" + (i === G.cur && G.phase !== "over" ? " cur" : "") + (i === who() && i !== G.cur ? " act" : ""), dataset: { p: String(i) } },
          h("span", { class: "is-dot big", style: { background: p.color } }),
          h("div", { class: "is-pl-main" },
            h("div", { class: "is-pl-name" }, p.name, p.bot ? h("small", null, p.level === "easy" ? " Bot leicht" : " Bot") : null),
            h("div", { class: "is-pl-stats" }, meeplesEl,
              proj && proj[i] !== p.score && G.phase !== "over" ? h("span", { title: "Punkte, wenn das Spiel jetzt enden würde (mit Schlusswertung)" }, "→ " + proj[i]) : null),
            playerExtras(p, i)),
          h("div", { class: "is-vp", title: "Punkte" }, String(p.score))));
      });
      renderTileBox();
      renderActions();
      // Verlauf
      logEl.textContent = "";
      for (const l of G.log.slice(-60)) logEl.appendChild(h("div", { class: "is-li" }, l.p != null ? h("span", { class: "is-dot", style: { background: G.players[l.p].color } }) : h("span", { class: "is-dot none" }), l.text));
      logEl.scrollTop = logEl.scrollHeight;
      if (G.log.length !== seenLog) {
        const last = G.log[G.log.length - 1];
        if (last && actorP().bot && /Wertung|Stadt|Straße|Kloster|setzt|Depesche|Räuber|Kornkreis|Fähre|Gold/.test(last.text)) toast(last.text);
        seenLog = G.log.length;
      }
      syncModal();
    }
    const hHead = (t, sub) => h("div", { class: "is-hand-h" }, t, sub ? h("small", null, " · " + sub) : null);
    const hint = t => h("div", { class: "is-muted is-small" }, t);
    function renderTileBox() {
      tileEl.textContent = "";
      if (G.phase === "over") return;
      const A = actorP(), T = tp();
      if (A.bot) {
        const id = handTile();
        put(tileEl, hHead(A.name + " ist am Zug", phaseShort()), G.phase === "place" && id && E.rulesOf(G, G.cur).handSize === 1 ? h("div", { class: "bw-curtile" }, tileCanvas(id, 96, 0)) : null);
        return;
      }
      switch (G.phase) {
        case "place": {
          const id = handTile();
          if (!id) { put(tileEl, hHead("Kein Plättchen")); return; }
          const r = tent ? tent.r : rotSel;
          put(tileEl, hHead("Dein Plättchen", E.TILES[id].name + (G.bonusTurn ? (G.bonusTurn === "builder" ? " · Doppelzug" : " · Extrazug") : "")),
            h("div", { class: "bw-curtile" },
              btn("⟲", () => rotate(-1), "bw-rot", { title: "Links drehen (Q)" }),
              h("div", { class: "bw-curwrap" }, tileCanvas(id, 110, r)),
              btn("⟳", () => rotate(1), "bw-rot", { title: "Rechts drehen (R / Rechtsklick)" })),
            cur().hand.length > 1 ? h("div", { class: "bw-hand" }, cur().hand.map((t, i) => h("button", { class: "bw-handtile" + (i === sel ? " on" : ""), type: "button", title: E.TILES[t].name, onclick: () => { sel = i; tent = null; cellKey = ""; render(); } }, tileCanvas(t, 52, 0)))) : null,
            E.TILES[id].river ? hint("Flussplättchen: nur an das offene Flussende.") : null,
            !legal().size ? h("div", { class: "is-warn" }, "Passt nirgends.") : null);
          return;
        }
        case "meeple": {
          const types = figTypes();
          if (!types.includes(figType)) figType = types[0] || null;
          const names = { n: "Gefolgsmann", big: "Großer (×" + G.rules.bigWeight + ")", abbot: "Abt", builder: "Baumeister", pig: "Schwein", fly: "Fluggerät" };
          put(tileEl, hHead("Figur einsetzen?", A.meeples + " frei"),
            types.length > 1 ? h("div", { class: "bw-figs" }, types.map(t => h("button", { type: "button", class: "bw-fig" + (t === figType ? " on" : ""), onclick: () => { figType = t; pick = null; render(); } }, figIcon(t === "fly" ? "n" : t, A.color, 20), h("span", null, names[t])))) : null,
            hint(!types.length ? "Hier ist kein Platz frei." :
              figType === "fly" ? klick("Tippe", "Klicke") + " auf das Fluggerät: Der Gefolgsmann fliegt 1–" + E.rulesOf(G, G.cur).flyMax + " Plättchen weit in Pfeilrichtung." :
              figType === "builder" ? "Baumeister zu deinem Gefolgsmann: Verlängerst du später dieses Gebiet, machst du einen Doppelzug." :
              figType === "pig" ? "Schwein zu deinem Bauern: 4 statt 3 Punkte je fertiger Stadt." :
              figType === "abbot" ? "Der Abt darf auf Kloster oder Garten." :
              figType === "big" ? "Der große Gefolgsmann zählt für die Mehrheit doppelt." :
              klick("Tippe", "Klicke") + " auf einen weißen Punkt – Ritter (Stadt), Wegelagerer (Straße), Mönch (Kloster) oder Bauer (Wiese)."),
            E.canRecall(G) ? hint("Oder: Abt zurückholen und sofort werten.") : null);
          return;
        }
        case "gold": put(tileEl, hHead("🪙 Goldbarren"), hint("Ein Barren liegt schon auf dem neuen Plättchen. Lege den zweiten auf ein angrenzendes Plättchen (auch schräg).")); return;
        case "magic": {
          const forced = T.step === "magic2";
          put(tileEl, hHead(forced ? "Magier und Hexe im selben Gebiet!" : "🧙 Zauber", forced ? "eine Figur muss weg" : null),
            h("div", { class: "bw-figs" }, ["mage", "witch"].map(f => h("button", { type: "button", class: "bw-fig" + (f === magicFig ? " on" : ""), onclick: () => { magicFig = f; pick = null; render(); } }, figIcon(f, null, 22), h("span", null, f === "mage" ? "Magier" : "Hexe")))),
            hint((magicFig === "mage" ? "Magier: +" + E.rulesOf(G, G.cur).mageBonus + " Punkt je Plättchen bei der Wertung." : "Hexe: halbiert die Wertung.") + " Wähle eine unfertige Straße oder Stadt (Punkte auf dem Brett)."));
          return;
        }
        case "robber": {
          const p = who();
          put(tileEl, hHead("🥷 Räuber", A.name), hint("Setze deinen Räuber zu einem Mitspieler: Bei dessen nächster Wertung bekommst du die Hälfte."),
            h("div", { class: "bw-figs" }, G.players.map((q, i) => i === p ? null : btn(h("span", null, h("span", { class: "is-dot", style: { background: q.color } }), " " + q.name + " (" + q.score + ")"), () => humanAct({ type: "robber", target: i }), "btn ghost sm" + (A.rob === i ? " on" : "")))));
          return;
        }
        case "fly": put(tileEl, hHead("🪂 Landung", "Würfel: " + T.fly.d), hint("Wähle, wo dein Gefolgsmann landet (auch zu anderen dazu).")); return;
        case "ferry": put(tileEl, hHead("⛴️ Fähre einsetzen"), hint(klick("Tippe", "Klicke") + " zwei Stege des Sees an – die Fähre verbindet sie zu einer Straße.")); return;
        case "fmove": put(tileEl, hHead("⛴️ Fähre versetzen?"), hint(ferrySel && ferrySel.i != null ? "Wähle zwei Stege für die neue Lage." : "Deine Straße führt zu einer Fähre. " + klick("Tippe", "Klicke") + " auf ⛴, um sie zu versetzen – oder lass sie liegen.")); return;
        case "message": {
          const c = T.card, M = E.MESSAGES[c];
          put(tileEl, hHead("📜 Depesche"), h("div", { class: "bw-msg" }, h("b", null, c + ". " + M.name), h("div", null, M.text), h("small", null, "Wert jetzt: " + (c === 4 ? "ein weiterer Zug" : E.messageValue(G, c) + (c === 8 ? " (mit Gefolgsmann zurück)" : " Punkte")))));
          return;
        }
        case "msgpick": put(tileEl, hHead("📜 Gefolgsmann wählen"), hint(klick("Tippe", "Klicke") + " auf einen deiner Gefolgsleute: Mit Mehrheit wird das Gebiet gewertet, danach kommt er zurück.")); return;
        case "crop": {
          const k = E.TILES[T.t].crop;
          put(tileEl, hHead("🌀 Kornkreis", E.CROP_NAME[k]), hint("Du entscheidest für alle: A = jeder darf einen " + E.ROLE_NAME[k] + " zu einem eigenen dazusetzen. B = jeder muss einen " + E.ROLE_NAME[k] + " zurücknehmen."));
          return;
        }
        case "croppick": {
          const k = E.TILES[T.t].crop;
          put(tileEl, hHead("🌀 Kornkreis", A.name), hint(T.cropMode === "A" ? "Du darfst einen " + E.ROLE_NAME[k] + " zu einem deiner " + E.ROLE_NAME[k] + " dazusetzen (+)." : "Du musst einen deiner " + E.ROLE_NAME[k] + " zurücknehmen (−)."));
          return;
        }
      }
    }
    function phaseShort() {
      switch (G.phase) {
        case "place": return "legt ein Plättchen"; case "meeple": return "setzt eine Figur"; case "gold": return "Goldbarren";
        case "magic": return "Magier oder Hexe"; case "robber": return "Räuber"; case "fly": return "Landung";
        case "ferry": case "fmove": return "Fähre"; case "message": case "msgpick": return "Depesche"; case "crop": case "croppick": return "Kornkreis";
      }
      return "";
    }
    function phaseText() {
      const A = actorP();
      if (G.phase === "over") return "Spielende";
      if (A.bot) return phaseShort() + " …";
      switch (G.phase) {
        case "place": return tent ? (TOUCH ? "drehen und „Hier legen“ tippen" : "drehen (R) und mit Enter legen") : window.innerWidth <= 560 ? "Feld wählen" : "wähle ein Feld für dein Plättchen";
        case "meeple": return "Figur setzen oder ohne weiter" + (TOUCH ? "" : " (Enter)");
        case "gold": return "Goldbarren auf ein Nachbarplättchen";
        case "magic": return "Magier oder Hexe versetzen";
        case "robber": return "Räuber setzen?";
        case "fly": return "Landeplatz wählen";
        case "ferry": return "Fähre zwischen zwei Stege";
        case "fmove": return "Fähre versetzen oder weiter";
        case "message": return "Depesche ausführen oder Punkte";
        case "msgpick": return "Gefolgsmann wählen";
        case "crop": return "A oder B für alle";
        case "croppick": return tp().cropMode === "A" ? "Gefolgsmann dazusetzen?" : "Gefolgsmann zurücknehmen";
      }
      return "";
    }
    function renderActions() {
      actionsEl.textContent = "";
      if (G.phase === "over") { actionsEl.appendChild(btn("Ergebnis ansehen", () => { modalKey = null; syncModal(true); }, "btn")); return; }
      if (!humanTurn()) { actionsEl.appendChild(h("div", { class: "is-wait" }, h("span", { class: "spinner" }), E.duText(" Warte auf " + actorP().name + " …"))); return; }
      const undoBtn = undo.length ? btn("↶ Zurück", doUndo, "btn ghost", { title: "Letzten Schritt zurücknehmen (Strg+Z)" }) : null;
      const row = (...b) => h("div", { class: "is-row is-wrap" }, ...b, undoBtn);
      const T = tp();
      switch (G.phase) {
        case "place":
          put(actionsEl, h("div", { class: "is-row is-wrap" }, btn("✓ Hier legen", confirmPlace, "btn", { disabled: !tent }), tent ? btn("✕ Abbrechen", () => { tent = null; render(); }, "btn ghost") : null),
            hint("Tipp: nochmal auf das Plättchen " + klick("tippen", "klicken") + " dreht es weiter."));
          break;
        case "meeple": {
          const any = E.figureSpots(G).length > 0;
          put(actionsEl, row(
            any ? btn(pick ? "✓ Setzen" : "Ohne Figur weiter", () => confirmStep(), "btn") : btn("Weiter", () => confirmStep(), "btn"),
            pick ? btn("✕ Doch nicht", () => { pick = null; render(); }, "btn ghost") : null,
            E.canRecall(G) && !pick ? btn("Abt zurückholen", () => humanAct({ type: "meeple", recall: true }), "btn ghost") : null));
          break;
        }
        case "gold": put(actionsEl, row()); break;
        case "magic": put(actionsEl, row(btn("✓ Setzen", confirmStep, "btn", { disabled: !pick }))); break;
        case "robber": put(actionsEl, row(btn(actorP().rob != null && actorP().rob >= 0 ? "Räuber stehen lassen" : "Nicht setzen", () => humanAct({ type: "robber", target: null }), "btn ghost"))); break;
        case "fly": put(actionsEl, row(btn("✓ Landen", confirmStep, "btn", { disabled: pick == null }))); break;
        case "ferry": put(actionsEl, row(btn("✓ Fähre einsetzen", confirmStep, "btn", { disabled: !(ferrySel && ferrySel.a != null && ferrySel.b != null) }), ferrySel ? btn("✕", () => { ferrySel = null; render(); }, "btn ghost") : null)); break;
        case "fmove": put(actionsEl, row(
          ferrySel && ferrySel.i != null ? btn("✓ Versetzen", confirmStep, "btn", { disabled: !(ferrySel.a != null && ferrySel.b != null) }) : null,
          ferrySel ? btn("✕", () => { ferrySel = null; render(); }, "btn ghost") : null,
          btn("Liegen lassen", () => humanAct({ type: "fmove", skip: true }), ferrySel ? "btn ghost" : "btn"))); break;
        case "message": put(actionsEl, row(btn("Ausführen", () => humanAct({ type: "message", take: "do" }), "btn"), btn(E.rulesOf(G, G.cur).msgPts + " Punkte nehmen", () => humanAct({ type: "message", take: "pts" }), "btn ghost"))); break;
        case "msgpick": put(actionsEl, row(btn("✓ Werten", confirmStep, "btn", { disabled: pick == null }))); break;
        case "crop": put(actionsEl, row(btn("A: alle setzen dazu", () => humanAct({ type: "crop", mode: "A" }), "btn"), btn("B: alle nehmen zurück", () => humanAct({ type: "crop", mode: "B" }), "btn ghost"))); break;
        case "croppick": put(actionsEl, row(
          btn(T.cropMode === "A" ? "✓ Dazusetzen" : "✓ Zurücknehmen", confirmStep, "btn", { disabled: pick == null }),
          T.cropMode === "A" ? btn("Keinen dazu", () => humanAct({ type: "croppick", m: null }), "btn ghost") : null)); break;
      }
    }

    // ---------- Fenster ----------
    function openUser(k) { userModal = k; modalKey = null; syncModal(); }
    function closeUser() { userModal = null; modalKey = null; modalEl.hidden = true; modalEl.textContent = ""; render(); }
    function syncModal(forceOver) {
      let key = null, build = null;
      if (G.phase === "over" && (forceOver || modalKey !== "closed-over")) { key = "over"; build = overModal; }
      else if (userModal === "settings") { key = "settings"; build = settingsModal; }
      else if (userModal === "rules") { key = "rules"; build = rulesModal; }
      if (modalKey === "closed-over" && G.phase === "over" && !forceOver) return;
      if (key === modalKey) { if (!key && !modalEl.hidden) { modalEl.hidden = true; modalEl.textContent = ""; } return; }
      modalKey = key;
      modalEl.textContent = ""; modalEl.hidden = !key;
      if (key) { const box = h("div", { class: "is-mbox" + (key === "rules" ? " rk-wide" : "") }); modalEl.appendChild(box); build(box); }
    }
    const mHead = (box, title, sub) => put(box, h("h3", { class: "is-mh" }, title), sub ? h("div", { class: "is-muted" }, sub) : null);
    const closeBtn = () => btn("Schließen", closeUser);
    function settingsModal(box) {
      mHead(box, "Einstellungen");
      put(box,
        h("label", { class: "is-field is-check" }, h("input", { type: "checkbox", checked: cfg.sound !== false, onchange: e => { cfg.sound = e.target.checked; cfgSound(); syncSoundBtn(); persist(); audio.play("click"); } }), h("span", null, "Töne")),
        h("label", { class: "is-field" }, h("span", null, "Lautstärke"), h("input", { type: "range", min: "0", max: "100", value: String(Math.round((cfg.vol == null ? 0.6 : cfg.vol) * 100)), class: "is-range",
          oninput: e => { cfg.vol = +e.target.value / 100; cfgSound(); }, onchange: () => { persist(); audio.play("tile"); } })),
        h("label", { class: "is-field is-check" }, h("input", { type: "checkbox", checked: cfg.anim !== false, onchange: e => { cfg.anim = e.target.checked; persist(); } }), h("span", null, "Animationen")),
        h("label", { class: "is-field" }, h("span", null, "Bot-Tempo"), h("select", { class: "is-input", onchange: e => { cfg.speed = e.target.value; persist(); } }, Object.entries(SPEED_NAME).map(([k, n]) => h("option", { value: k, selected: cfg.speed === k }, n)))),
        h("div", { class: "is-row is-end" }, closeBtn()));
    }
    function rulesModal(box) {
      const draft = clone(G.rules), bot = clone(G.botOver || {});
      const K = ruleKit(h, { draft, bot, split: E.SPLIT_RULES, locked: E.SETUP_RULES });
      const extP = extParamFields(K);
      const extSecs = E.EXPANSIONS.filter(x => G.rules.ext[x.id] && extP[x.id]).map(x => K.sec(x.icon + " " + x.name, ...extP[x.id]()));
      mHead(box, "⚙︎ Regeln ändern", "Änderungen gelten sofort, nur für dieses Spiel. Erweiterungen und Stapel stehen fest.");
      put(box, h("div", { class: "rk-modal-body" },
          h("div", { class: "is-tags" }, rulesSummary(G.rules, G.botOver).map(t => h("span", { class: "is-tag" }, t))),
          splitNote(h, true),
          h("div", { class: "is-rgrid" }, baseSections(K), extSecs),
          howTo(G.rules)),
        h("div", { class: "is-row is-end is-wrap" }, closeBtn(),
          btn("Übernehmen", () => {
            const ch = E.changeRules(G, draft, tidyBot(draft, bot));
            closeUser();
            if (ch.length) { toast("Regeln geändert – gilt ab sofort."); audio.play("bell"); after(); }
          }, "btn")));
    }
    function overModal(box) {
      const order = G.players.map((p, i) => ({ p, i })).sort((a, b) => b.p.score - a.p.score);
      const w = G.players[G.winners[0]];
      const cols = [["city", KIND_ICON.city, "Städte"], ["road", KIND_ICON.road, "Straßen"], ["mon", KIND_ICON.mon, "Klöster & Gärten"], ["field", KIND_ICON.field, "Wiesen"]];
      if (G.rules.ext.traders) cols.push(["goods", "🍷", "Waren"]);
      if (G.rules.ext.gold) cols.push(["gold", "🪙", "Gold"]);
      if (G.players.some(p => p.cat.extra)) cols.push(["extra", "✨", "Depeschen, Räuber & Co."]);
      mHead(box, "🏆 " + G.winners.map(i => G.players[i].name).join(" & ") + (G.winners.length > 1 ? " gewinnen!" : " gewinnt!"), w.bot ? "Diesmal war ein Bot vorne." : "Glückwunsch – " + w.score + " Punkte!");
      put(box,
        h("div", { class: "bw-reswrap" }, h("table", { class: "is-result" },
          h("tr", null, h("th", null, ""), h("th", null, "Spieler"), h("th", null, "Punkte"), cols.map(([, ic, t]) => h("th", { title: t }, ic))),
          order.map((o, k) => h("tr", null, h("td", null, (k + 1) + "."), h("td", null, h("span", { class: "is-dot", style: { background: o.p.color } }), " " + o.p.name), h("td", null, h("b", null, String(o.p.score))),
            cols.map(([c]) => h("td", null, String(o.p.cat[c] || 0))))))),
        G.discarded ? h("div", { class: "is-muted is-small" }, G.discarded + " Plättchen passten nirgends und kamen aus dem Spiel.") : null,
        h("div", { class: "is-row is-end is-wrap" },
          btn("Brett ansehen", () => { modalKey = "closed-over"; modalEl.hidden = true; modalEl.textContent = ""; camTarget = fitCam(G, boardEl.clientWidth, boardEl.clientHeight); }),
          btn("📊 Statistik", () => openStats()),
          btn("Zur Übersicht", () => show(lobby)),
          btn("Revanche", () => startGame(), "btn")));
    }

    if (window.__isDebug) window.__bw = { get G() { return G; }, get cam() { return cam; }, E, board: boardEl, act: humanAct, spots: () => spotsNow().map(s => ({ id: s.id, xy: worldClient(s.x, s.y) })) };
    render();
    scheduleBots();
  }

  // ---------------------------------------------------------------------
  if (rec.saved) { try { E.revive(rec.saved); } catch (_) { rec.saved = null; } }
  show(lobby);
  return {
    destroy() {
      destroyed = true;
      for (const c of cleanups.splice(0)) { try { c(); } catch (_) {} }
      audio.close();
      persist();
    }
  };
}
