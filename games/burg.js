// =====================================================================
// Burgen & Wege – Oberfläche: Übersicht, Spiel (mit Zoom/Verschieben), Regel- und Stapel-Editor.
// Regeln und Bots: burg-engine.js · Zeichnen: burg-draw.js · Töne: insel-audio.js
//
// Spielstand (verschlüsselt im Drive über ctx.save):
//   { played, wins, saved (laufendes Spiel), rulesets (eigene Regelwerke inkl. Stapel), last (Einstellungen) }
// =====================================================================
import * as E from "./burg-engine.js?v=1";
import { drawBoard, drawTileArt, tileImage, toScreen, toWorld, fitCam, meeple as drawMeeple } from "./burg-draw.js?v=1";
import { createAudio } from "./insel-audio.js?v=2";

const BOT_NAMES = ["Anna", "Bruno", "Clara", "Doris", "Emil", "Frieda", "Gustav"];
const SPEED = { fast: 220, normal: 650, slow: 1200 };
const SPEED_NAME = { fast: "Schnell", normal: "Normal", slow: "Gemütlich" };
const clone = o => JSON.parse(JSON.stringify(o));
const uid = () => Math.random().toString(36).slice(2, 10);
const KIND_ICON = { city: "🏰", road: "🛤️", mon: "⛪", field: "🌾" };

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
    played: r.played || 0, wins: r.wins || 0, saved: r.saved || null,
    rulesets: Array.isArray(r.rulesets) ? r.rulesets : [],
    last: r.last && Array.isArray(r.last.seats) && r.last.seats.length >= 2 ? r.last : defaultCfg()
  };
  if (!SPEED[out.last.speed]) out.last.speed = "normal";
  return out;
}

export function mount(root, ctx) {
  const { h } = ctx;
  const rec = normRec(ctx.record);
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  let destroyed = false, cleanups = [], G = null;
  const audio = createAudio();
  const cfgSound = () => { const c = rec.last; audio.set({ on: c.sound !== false, vol: c.vol == null ? 0.6 : c.vol }); };
  cfgSound();
  const wrap = h("div", { class: "is bw" });
  root.appendChild(wrap);

  const persist = () => ctx.save({ played: rec.played, wins: rec.wins, saved: rec.saved, rulesets: rec.rulesets, last: rec.last });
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
  function rulesSummary(R) {
    const D = E.normalizeRules({}), out = [];
    out.push(E.deckSize(R) + 1 + " Plättchen");
    out.push(R.meeples + " Gefolgsleute");
    out.push(R.farmers ? "mit Bauern" : "ohne Bauern");
    if (R.handSize > 1) out.push(R.handSize + " Plättchen auf der Hand");
    if (R.endScore) out.push("Ende bei " + R.endScore + " Punkten");
    if (R.smallCity) out.push("Zweier-Städte zählen halb");
    if (R.cityTile !== D.cityTile || R.cityPennant !== D.cityPennant) out.push("Stadt " + R.cityTile + "/Plättchen, Wappen " + R.cityPennant);
    if (R.roadTile !== D.roadTile) out.push("Straße " + R.roadTile + "/Plättchen");
    if (R.monastery !== D.monastery) out.push("Kloster " + R.monastery);
    if (R.farmers && R.farmerCity !== D.farmerCity) out.push("Bauern " + R.farmerCity + " je Stadt");
    if (R.unplaceable === "back") out.push("unpassende Plättchen zurück in den Stapel");
    if (R.startTile !== E.START_TILE) out.push("Start: " + E.TILES[R.startTile].name);
    return out;
  }

  // ===================================================================
  // Übersicht
  // ===================================================================
  function lobby() {
    const c = rec.last;
    const el = h("div", { class: "is-lobby" });
    el.appendChild(h("div", { class: "is-hero" },
      h("div", { class: "is-title" }, "🏰 Burgen & Wege"),
      h("p", { class: "is-lead" }, "Plättchen legen, Städte, Straßen und Klöster bauen, Gefolgsleute einsetzen – nach den Regeln des Lege-Klassikers. Gegen Bots oder zu mehreren an einem Gerät, mit eigenen Regeln und eigenem Plättchen-Stapel."),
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
    const drawRulesInfo = () => {
      rulesInfo.textContent = "";
      const p = E.RULE_PRESETS.find(x => x.id === c.rulesId);
      if (p) rulesInfo.appendChild(h("div", { class: "is-muted" }, p.desc));
      rulesInfo.appendChild(h("div", { class: "is-tags" }, rulesSummary(currentRules()).map(t => h("span", { class: "is-tag" }, t))));
    };
    const rulesSel = h("select", { class: "is-input", onchange: e => { c.rulesId = e.target.value; persist(); drawRulesInfo(); } },
      h("optgroup", { label: "Vorlagen" }, E.RULE_PRESETS.map(p => h("option", { value: p.id, selected: c.rulesId === p.id }, p.name))),
      rec.rulesets.length ? h("optgroup", { label: "Eigene Regelwerke" }, rec.rulesets.map(s => h("option", { value: "saved:" + s.id, selected: c.rulesId === "saved:" + s.id }, s.name))) : null,
      c.rulesId === "custom" ? h("option", { value: "custom", selected: true }, "Angepasst (nicht gespeichert)") : null);
    drawRulesInfo();
    const speedSel = h("select", { class: "is-input", onchange: e => { c.speed = e.target.value; persist(); } },
      Object.entries(SPEED_NAME).map(([k, n]) => h("option", { value: k, selected: c.speed === k }, n)));
    // Vorschau der Plättchen
    const R = currentRules();
    const strip = h("div", { class: "bw-strip" }, E.TILE_IDS.filter(id => R.deck[id] > 0).slice(0, 24).map(id => h("div", { class: "bw-stripitem", title: E.TILES[id].name }, tileCanvas(id, 46), h("small", null, "×" + R.deck[id]))));
    el.appendChild(h("div", { class: "is-cols" },
      card("Mitspieler", seatsEl,
        h("h3", { class: "is-card-h" }, "Regeln & Stapel"),
        h("div", { class: "is-row" }, rulesSel, btn("Anpassen …", () => show(rulesEditor))),
        rulesInfo,
        h("div", { class: "is-row" }, h("label", { class: "is-inline" }, "Bot-Tempo ", speedSel)),
        btn("Spiel starten", () => startGame(), "btn is-start")),
      card("Plättchen im Stapel", strip, h("div", { class: "is-muted is-small" }, "Startplättchen: " + E.TILES[R.startTile].name + ". Stapel und Punkte stellst du unter „Anpassen“ ein."))));
    el.appendChild(howTo());
    wrap.appendChild(el);
  }

  function howTo() {
    const li = (...t) => h("li", null, ...t);
    return h("details", { class: "is-card is-howto" },
      h("summary", null, "So wird gespielt (Kurzregeln)"),
      h("ul", null,
        li(h("b", null, "Zug: "), "Plättchen legen – es muss an mindestens ein Plättchen grenzen, und alle Kanten müssen passen (Stadt an Stadt, Straße an Straße, Wiese an Wiese)."),
        li(h("b", null, "Gefolgsmann: "), "Danach darfst du einen Gefolgsmann auf das gerade gelegte Plättchen setzen – als Ritter (Stadt), Wegelagerer (Straße), Mönch (Kloster) oder Bauer (Wiese). Aber nur, wenn dort im ganzen Gebiet noch niemand steht."),
        li(h("b", null, "Wertung: "), "Fertige Straße: 1 Punkt je Plättchen. Fertige Stadt: 2 je Plättchen + 2 je Wappen. Kloster mit allen 8 Nachbarn: 9 Punkte. Danach kommen die Gefolgsleute zurück."),
        li(h("b", null, "Mehrheit: "), "Stehen mehrere Gefolgsleute in einem Gebiet, punktet nur, wer die meisten hat – bei Gleichstand alle."),
        li(h("b", null, "Spielende: "), "Wenn alle Plättchen liegen. Unfertige Städte, Straßen und Klöster bringen 1 Punkt je Plättchen (Wappen 1). Bauern bekommen 3 Punkte für jede fertige Stadt an ihrer Wiese."),
        li(h("b", null, "Bedienung: "), "Mausrad = zoomen, ziehen = verschieben, Rechtsklick oder R = drehen, Enter = bestätigen. Auf dem Handy mit zwei Fingern zoomen.")),
      h("div", { class: "is-muted is-small" }, "Fan-Nachbau für den privaten Gebrauch, angelehnt an „Carcassonne“ von Klaus-Jürgen Wrede."));
  }

  function startGame() {
    const c = rec.last;
    if (rec.saved && rec.saved.phase !== "over" && !confirm("Dein gespeichertes Spiel wird dabei ersetzt. Trotzdem ein neues Spiel starten?")) return;
    const R = currentRules();
    if (E.deckSize(R) < c.seats.length) { ctx.toast("Der Stapel ist zu klein."); return; }
    const players = c.seats.map((s, i) => ({ name: (s.name || "").trim() || (s.type === "bot" ? BOT_NAMES[i] : "Spieler " + (i + 1)), color: E.COLORS[s.color].c, bot: s.type === "bot", level: s.level }));
    G = E.newGame({ rules: R, players, start: c.startMode === "first" ? 0 : null });
    rec.saved = G; persist();
    show(gameScreen);
  }

  // ===================================================================
  // Regel- und Stapel-Editor
  // ===================================================================
  function rulesEditor() {
    const c = rec.last;
    const draft = clone(currentRules());
    const editing = c.rulesId.startsWith("saved:") ? rec.rulesets.find(x => "saved:" + x.id === c.rulesId) : null;
    let name = editing ? editing.name : "Meine Regeln";
    const num = (label, get, set, min, max, hint) => h("label", { class: "is-field" },
      h("span", null, label, hint ? h("small", null, hint) : null),
      h("input", { class: "is-input is-num", type: "number", min: String(min), max: String(max), value: String(get()), onchange: e => { const v = Math.max(min, Math.min(max, Math.round(+e.target.value || 0))); set(v); e.target.value = v; drawTotal(); } }));
    const chk = (label, get, set, hint) => h("label", { class: "is-field is-check" },
      h("input", { type: "checkbox", checked: !!get(), onchange: e => set(e.target.checked) }), h("span", null, label, hint ? h("small", null, hint) : null));
    const sel = (label, get, set, opts, hint) => h("label", { class: "is-field" }, h("span", null, label, hint ? h("small", null, hint) : null),
      h("select", { class: "is-input", onchange: e => set(e.target.value) }, opts.map(([v, t]) => h("option", { value: v, selected: get() === v }, t))));
    const sec = (title, ...kids) => h("section", { class: "is-card is-rsec" }, h("h3", { class: "is-card-h" }, title), h("div", { class: "is-fields" }, ...kids));
    // Stapel
    const total = h("b");
    const drawTotal = () => { total.textContent = String(E.TILE_IDS.reduce((s, id) => s + (draft.deck[id] || 0), 0) + 1); };
    const deckGrid = h("div", { class: "bw-deckgrid" });
    const drawDeck = () => {
      deckGrid.textContent = "";
      for (const id of E.TILE_IDS) {
        const n = h("b", null, String(draft.deck[id]));
        const set = v => { draft.deck[id] = Math.max(0, Math.min(40, v)); n.textContent = String(draft.deck[id]); drawTotal(); };
        deckGrid.appendChild(h("div", { class: "bw-deckitem" + (draft.startTile === id ? " start" : ""), title: E.TILES[id].name },
          tileCanvas(id, 64),
          h("div", { class: "bw-deckname" }, E.TILES[id].name),
          h("div", { class: "is-step" },
            h("button", { type: "button", class: "is-sb", onclick: () => set(draft.deck[id] - 1) }, "−"), n,
            h("button", { type: "button", class: "is-sb", onclick: () => set(draft.deck[id] + 1) }, "+")),
          h("button", { type: "button", class: "bw-startbtn", title: "Als Startplättchen", onclick: () => { draft.startTile = id; drawDeck(); } }, draft.startTile === id ? "★ Start" : "☆ Start")));
      }
      drawTotal();
    };
    drawDeck();
    const deckBtns = h("div", { class: "is-row is-wrap" },
      btn("Original", () => { draft.deck = clone(E.DEFAULT_RULES.deck); draft.startTile = E.START_TILE; drawDeck(); }, "btn subtle sm"),
      btn("Halb", () => { for (const id of E.TILE_IDS) draft.deck[id] = Math.round(draft.deck[id] / 2); drawDeck(); }, "btn subtle sm"),
      btn("Doppelt", () => { for (const id of E.TILE_IDS) draft.deck[id] = Math.min(40, draft.deck[id] * 2); drawDeck(); }, "btn subtle sm"),
      btn("Viele Städte", () => { for (const id of E.TILE_IDS) { const T = E.TILES[id]; draft.deck[id] = T.city ? T.n * 2 : Math.ceil(T.n / 2); } drawDeck(); }, "btn subtle sm"),
      btn("Viele Klöster", () => { draft.deck.A = 6; draft.deck.B = 10; drawDeck(); }, "btn subtle sm"),
      btn("Alles auf 0", () => { for (const id of E.TILE_IDS) draft.deck[id] = 0; drawDeck(); }, "btn subtle sm"));

    const el = h("div", { class: "is-redit" },
      h("div", { class: "is-head" }, btn("← Zurück", () => show(lobby)), h("div", { class: "is-title sm" }, "Regeln & Stapel anpassen")),
      h("div", { class: "is-rgrid" },
        sec("Ablauf",
          num("Gefolgsleute je Spieler", () => draft.meeples, v => draft.meeples = v, 1, 20),
          num("Plättchen auf der Hand", () => draft.handSize, v => draft.handSize = v, 1, 5, "1 = Original; mehr = du wählst aus"),
          num("Spielende bei Punkten", () => draft.endScore, v => draft.endScore = v, 0, 999, "0 = wenn alle Plättchen liegen"),
          sel("Plättchen passt nirgends", () => draft.unplaceable, v => draft.unplaceable = v, [["discard", "aus dem Spiel nehmen"], ["back", "zurück in den Stapel"]])),
        sec("Städte",
          num("Punkte je Plättchen", () => draft.cityTile, v => draft.cityTile = v, 0, 10, "fertige Stadt"),
          num("Punkte je Wappen", () => draft.cityPennant, v => draft.cityPennant = v, 0, 10, "fertige Stadt"),
          num("Unfertig: je Plättchen", () => draft.cityIncTile, v => draft.cityIncTile = v, 0, 10, "Schlusswertung"),
          num("Unfertig: je Wappen", () => draft.cityIncPennant, v => draft.cityIncPennant = v, 0, 10, "Schlusswertung"),
          chk("Zweier-Städte zählen halb", () => draft.smallCity, v => draft.smallCity = v, "alte Regel: Stadt aus 2 Plättchen bringt 2 statt 4")),
        sec("Straßen & Klöster",
          num("Straße: je Plättchen", () => draft.roadTile, v => draft.roadTile = v, 0, 10, "fertige Straße"),
          num("Straße unfertig: je Plättchen", () => draft.roadIncTile, v => draft.roadIncTile = v, 0, 10),
          num("Kloster fertig", () => draft.monastery, v => draft.monastery = v, 0, 30, "Punkte"),
          chk("Unfertige Klöster zählen", () => draft.monasteryInc, v => draft.monasteryInc = v, "1 + je Nachbar")),
        sec("Bauern",
          chk("Bauern auf Wiesen", () => draft.farmers, v => draft.farmers = v),
          num("Punkte je fertiger Stadt", () => draft.farmerCity, v => draft.farmerCity = v, 0, 10)),
        h("section", { class: "is-card is-rsec wide" },
          h("div", { class: "is-row is-between is-wrap" }, h("h3", { class: "is-card-h" }, "Plättchen-Stapel"), h("span", { class: "is-muted" }, "zusammen ", total, " Plättchen (mit Startplättchen)")),
          deckBtns, deckGrid)),
      h("div", { class: "is-card is-rfoot" },
        h("label", { class: "is-inline" }, "Name ", h("input", { class: "is-input", value: name, maxlength: "30", oninput: e => { name = e.target.value; } })),
        h("div", { class: "is-row is-wrap" },
          editing ? btn("Löschen", () => { if (!confirm("Regelwerk „" + editing.name + "“ löschen?")) return; rec.rulesets = rec.rulesets.filter(x => x !== editing); c.rulesId = "original"; persist(); show(lobby); }) : null,
          btn("Nur für dieses Mal", () => { c.rulesId = "custom"; c.rules = E.normalizeRules(draft); persist(); show(lobby); }),
          editing ? btn("Änderungen speichern", () => { editing.name = name.trim() || editing.name; editing.rules = E.normalizeRules(draft); editing.t = Date.now(); persist(); show(lobby); }, "btn") : null,
          btn(editing ? "Als neues speichern" : "Speichern", () => {
            const id = uid();
            rec.rulesets.push({ id, name: name.trim() || "Meine Regeln", rules: E.normalizeRules(draft), t: Date.now() });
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
    let sel = 0, rotSel = 0, tent = null, hoverCell = null, meepleSel = undefined, hoverSpot = null;
    let modalKey = null, userModal = null, undo = [], countedOver = G.phase === "over";
    let seenLog = G.log.length;
    const anim = { now: 0, tiles: {}, meeples: {}, leaving: [], floats: [], glow: [], until: 0 };
    const animOn = () => cfg.anim !== false;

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
      h("div", { class: "is-row is-wrap" }, soundBtn, btn("⚙︎", () => openUser("settings"), "btn ghost sm", { title: "Ton, Animationen, Bot-Tempo" }), fullBtn, btn("Regeln", () => openUser("rules"), "btn ghost sm")));
    const flyEl = h("div", { class: "is-fly" });
    const gameEl = h("div", { class: "is-game" }, top, h("div", { class: "is-gmain" }, boardEl, side), flyEl);
    wrap.appendChild(gameEl);
    gameEl.addEventListener("pointerdown", () => audio.unlock(), { once: true });

    const cur = () => G.players[G.cur];
    const humanTurn = () => G.phase !== "over" && !cur().bot;
    const handTile = () => cur().hand[Math.min(sel, cur().hand.length - 1)];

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
      cam.z = Math.max(22, Math.min(260, cam.z * f));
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
      // Felder → erlaubte Drehungen für das gewählte Plättchen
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
    function spots() {
      if (G.phase !== "meeple" || !humanTurn() || !G.last) return [];
      const T = E.tileAt(G, G.last.x, G.last.y), rt = E.rot(T.t, T.r);
      return E.meepleSpots(G).map(fi => { const [fx, fy] = E.featPos(T.t, T.r, fi); return { fi, x: G.last.x + fx, y: G.last.y + fy, kind: rt.feats[fi].k, on: meepleSel === fi }; });
    }
    function spotAt(p) {
      const w = boardEl.clientWidth, hh = boardEl.clientHeight;
      let best = null, bd = Math.max(16, cam.z * 0.16);
      for (const s of spots()) { const [sx, sy] = toScreen(cam, w, hh, s.x, s.y); const d = Math.hypot(sx - p[0], sy - p[1]); if (d < bd) { bd = d; best = s.fi; } }
      return best;
    }
    function hoverAt(p) {
      if (!humanTurn()) return;
      if (G.phase === "place") {
        const c = cellAt(p), k = c.join(",");
        const nk = legal().has(k) || !E.tileAt(G, c[0], c[1]) ? k : null;
        if ((hoverCell && hoverCell.join(",")) !== nk) { hoverCell = nk ? c : null; dirty = true; }
        canvas.style.cursor = legal().has(k) ? "pointer" : "";
      } else if (G.phase === "meeple") {
        const s = spotAt(p);
        if (s !== hoverSpot) { hoverSpot = s; dirty = true; }
        canvas.style.cursor = s != null ? "pointer" : "";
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
      } else if (G.phase === "meeple") {
        const s = spotAt(p);
        if (s == null) return;
        meepleSel = meepleSel === s ? undefined : s;
        audio.play("meeple"); render();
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
    function confirmPlace() {
      if (!tent) return;
      const snap = JSON.stringify(G);
      const err = E.act(G, { type: "place", t: handTile(), x: tent.x, y: tent.y, r: tent.r });
      if (err) { toast(err); audio.play("error"); return; }
      undo = G.phase === "meeple" ? [snap] : [];
      tent = null; meepleSel = undefined; hoverSpot = null;
      after();
    }
    function confirmMeeple(fi) {
      const err = E.act(G, { type: "meeple", fi: fi === undefined ? null : fi });
      if (err) { toast(err); audio.play("error"); return; }
      undo = []; meepleSel = undefined; hoverSpot = null;
      after();
    }
    function doUndo() {
      if (!undo.length) return;
      G = E.revive(JSON.parse(undo.pop()));
      G.fx = []; tent = null; meepleSel = undefined; hoverSpot = null; cellKey = "";
      rec.saved = G; persist(); audio.play("click"); render();
    }

    // ---------- nach jeder Aktion ----------
    function after() {
      cellKey = "";
      if (G.phase === "over" && !countedOver) {
        countedOver = true; rec.played++;
        if (G.winners.some(i => !G.players[i].bot)) rec.wins++;
        rec.saved = null;
      } else if (G.phase !== "over") rec.saved = G;
      persist();
      if (sel >= cur().hand.length) sel = 0;
      render();
      processFx((G.fx || []).slice());
      if (G.prevPlace) ensureVisible(G.prevPlace.x, G.prevPlace.y);
      scheduleBots();
    }

    // ---------- Bots ----------
    function scheduleBots() {
      if (botTimer || destroyed || G.phase === "over" || !cur().bot) return;
      const delay = G.phase === "meeple" ? Math.round((SPEED[cfg.speed] || 600) * 0.6) : (SPEED[cfg.speed] || 600);
      botTimer = setTimeout(() => {
        botTimer = null;
        if (destroyed || !canvas.isConnected) return;
        if (ctx.blocked()) { botTimer = setTimeout(() => { botTimer = null; scheduleBots(); }, 400); return; }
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
    function flyText(from, p, text, delay) {
      if (!animOn()) { setTimeout(() => bump(p), delay); return; }
      const el = playersEl.querySelector('[data-p="' + p + '"]'), to = el ? center(el) : from;
      const chip = h("div", { class: "is-flychip bw-pts", style: { left: from[0] + "px", top: from[1] + "px", background: G.players[p].color } }, text);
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
    function processFx(list) {
      const now = performance.now();
      let d = 0;
      for (const e of list) {
        switch (e.k) {
          case "place": anim.tiles[e.x + "," + e.y] = now; audio.play("tile"); break;
          case "meeple": anim.meeples[e.x + "," + e.y + "," + e.fi] = now + 120; setTimeout(() => audio.play("meeple"), 120); break;
          case "complete": anim.glow.push({ tiles: e.tiles || [], t0: now + 200 }); break;
          case "score": {
            const t0 = now + 250 + d;
            if (e.tiles && e.tiles.length) anim.glow.push({ tiles: e.tiles, t0 });
            for (const p of e.win) {
              anim.floats.push({ x: e.x, y: e.y - 0.1, text: "+" + e.pts, color: G.players[p].color, t0 });
              flyText(worldClient(e.x, e.y), p, "+" + e.pts, 250 + d + 500);
            }
            setTimeout(() => audio.play(e.kind === "city" ? "island" : e.kind === "road" ? "coins" : e.kind === "mon" ? "bell" : "horn"), 250 + d);
            d += e.final ? 450 : 250;
            break;
          }
          case "return": for (const m of e.list) { const T = G.board[m.x + "," + m.y]; const [fx, fy] = E.featPos(T.t, T.r, m.fi); anim.leaving.push({ x: m.x + fx, y: m.y + fy, color: G.players[m.p].color, t0: now + 600 }); } break;
          case "draw": if (!G.players[e.p].bot) audio.play("draw"); break;
          case "discard": toast("„" + E.TILES[e.t].name + "“ passt nirgends – aus dem Spiel."); break;
          case "turn": if (!G.players[e.p].bot && G.players.some(x => x.bot)) setTimeout(() => audio.play("turn"), 200); break;
          case "win": setTimeout(() => audio.play("win"), 600 + d); break;
        }
      }
      anim.until = Math.max(anim.until, now + d + 2200);
      dirty = true;
    }

    // ---------- Hinweise ----------
    function toast(text) {
      if (!text) return;
      toastEl.textContent = text; toastEl.hidden = false;
      clearTimeout(toastTimer); toastTimer = setTimeout(() => { toastEl.hidden = true; }, 2400);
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
      const interactive = humanTurn() && (G.phase === "place" || G.phase === "meeple");
      const animating = animOn() && t < anim.until;
      if (!dirty && !interactive && !animating) return;
      dirty = false;
      anim.now = t;
      const g = canvas.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0);
      let cells = null, ghost = null;
      if (humanTurn() && G.phase === "place" && cur().hand.length) {
        const L = legal();
        cells = [...L.keys()].map(k => k.split(",").map(Number));
        if (tent) ghost = { t: handTile(), x: tent.x, y: tent.y, r: tent.r, ok: true, tent: true };
        else if (hoverCell) {
          const rs = L.get(hoverCell.join(","));
          ghost = { t: handTile(), x: hoverCell[0], y: hoverCell[1], r: rs ? (rs.includes(rotSel) ? rotSel : rs[0]) : rotSel, ok: !!rs };
        }
      }
      drawBoard(g, w, hh, {
        G, cam, t, cells, ghost, spots: spots(), hoverSpot, meepleColor: cur().color,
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
        else if (tent) { tent = null; render(); }
        else if (gameEl.classList.contains("pseudo-full")) toggleFull();
        return;
      }
      if ((e.key === "z" || e.key === "Z") && (e.ctrlKey || e.metaKey) && undo.length) { e.preventDefault(); doUndo(); return; }
      if (!humanTurn() || modalKey) return;
      if (e.key === "r" || e.key === "R") { e.preventDefault(); rotate(e.shiftKey ? -1 : 1); }
      else if (e.key === "q" || e.key === "Q") { e.preventDefault(); rotate(-1); }
      else if (e.key === "Enter") { e.preventDefault(); if (G.phase === "place") confirmPlace(); else if (G.phase === "meeple") confirmMeeple(meepleSel); }
      else if (e.key === "+" || e.key === "=") zoomBy(1.2);
      else if (e.key === "-") zoomBy(1 / 1.2);
    };
    window.addEventListener("keydown", onKey);
    cleanups.push(() => window.removeEventListener("keydown", onKey));

    // ---------- Seitenleiste ----------
    function render() {
      dirty = true;
      const R = G.rules, P = cur();
      banner.textContent = "";
      put(banner, h("span", { class: "is-dot", style: { background: P.color } }), h("b", null, P.name), h("span", null, "· noch " + G.deck.length + " Plättchen – " + phaseText()));
      // Spieler
      playersEl.textContent = "";
      let proj = null;
      try { proj = E.projected(G); } catch (_) {}
      G.players.forEach((p, i) => {
        const meeplesEl = h("span", { class: "bw-meeples", title: p.meeples + " Gefolgsleute frei" });
        for (let k = 0; k < R.meeples; k++) meeplesEl.appendChild(h("i", { class: k < p.meeples ? "on" : "", style: { color: p.color } }));
        playersEl.appendChild(h("div", { class: "is-pl" + (i === G.cur && G.phase !== "over" ? " cur" : ""), dataset: { p: String(i) } },
          h("span", { class: "is-dot big", style: { background: p.color } }),
          h("div", { class: "is-pl-main" },
            h("div", { class: "is-pl-name" }, p.name, p.bot ? h("small", null, p.level === "easy" ? " Bot leicht" : " Bot") : null),
            h("div", { class: "is-pl-stats" }, meeplesEl,
              proj && proj[i] !== p.score && G.phase !== "over" ? h("span", { title: "Punkte, wenn das Spiel jetzt enden würde (mit Schlusswertung)" }, "→ " + proj[i]) : null)),
          h("div", { class: "is-vp", title: "Punkte" }, String(p.score))));
      });
      // Plättchen
      tileEl.textContent = "";
      if (G.phase !== "over") {
        const id = handTile();
        if (!P.bot && G.phase === "meeple") {
          put(tileEl, h("div", { class: "is-hand-h" }, "Gefolgsmann setzen?", h("small", null, " · " + P.meeples + " frei")),
            h("div", { class: "is-muted is-small" }, E.meepleSpots(G).length ? "Klicke auf einen weißen Punkt auf dem gelegten Plättchen – Ritter (Stadt), Wegelagerer (Straße), Mönch (Kloster) oder Bauer (Wiese)." : "Hier ist kein Platz frei."));
        } else if (P.bot || !id) {
          put(tileEl, h("div", { class: "is-hand-h" }, P.bot ? P.name + " ist am Zug" : "Kein Plättchen"),
            id && R.handSize === 1 ? h("div", { class: "bw-curtile" }, tileCanvas(id, 96, 0)) : null);
        } else if (G.phase === "place") {
          const r = tent ? tent.r : rotSel;
          put(tileEl, h("div", { class: "is-hand-h" }, "Dein Plättchen", h("small", null, " · " + E.TILES[id].name)),
            h("div", { class: "bw-curtile" },
              btn("⟲", () => rotate(-1), "bw-rot", { title: "Links drehen (Q)" }),
              h("div", { class: "bw-curwrap" }, tileCanvas(id, 110, r)),
              btn("⟳", () => rotate(1), "bw-rot", { title: "Rechts drehen (R / Rechtsklick)" })),
            P.hand.length > 1 ? h("div", { class: "bw-hand" }, P.hand.map((t, i) => h("button", { class: "bw-handtile" + (i === sel ? " on" : ""), type: "button", title: E.TILES[t].name, onclick: () => { sel = i; tent = null; cellKey = ""; render(); } }, tileCanvas(t, 52, 0)))) : null,
            !legal().size ? h("div", { class: "is-warn" }, "Passt nirgends.") : null);
        } else {
          put(tileEl, h("div", { class: "is-hand-h" }, "Gefolgsmann setzen?", h("small", null, " · " + P.meeples + " frei")),
            h("div", { class: "is-muted is-small" }, E.meepleSpots(G).length ? "Klicke auf einen weißen Punkt auf dem Plättchen." : "Hier ist kein Platz frei."));
        }
      }
      renderActions();
      // Verlauf
      logEl.textContent = "";
      for (const l of G.log.slice(-60)) logEl.appendChild(h("div", { class: "is-li" }, l.p != null ? h("span", { class: "is-dot", style: { background: G.players[l.p].color } }) : h("span", { class: "is-dot none" }), l.text));
      logEl.scrollTop = logEl.scrollHeight;
      if (G.log.length !== seenLog) {
        const last = G.log[G.log.length - 1];
        if (last && cur().bot && /Wertung|Stadt|Straße|Kloster|setzt/.test(last.text)) toast(last.text);
        seenLog = G.log.length;
      }
      syncModal();
    }
    function phaseText() {
      const P = cur();
      if (G.phase === "over") return "Spielende";
      if (P.bot) return G.phase === "place" ? "legt ein Plättchen …" : "überlegt …";
      if (G.phase === "place") return tent ? "drehen (R) und mit Enter legen" : "wähle ein Feld für dein Plättchen";
      return "Gefolgsmann setzen oder ohne weiter (Enter)";
    }
    function renderActions() {
      actionsEl.textContent = "";
      if (G.phase === "over") { actionsEl.appendChild(btn("Ergebnis ansehen", () => { modalKey = null; syncModal(true); }, "btn")); return; }
      if (!humanTurn()) { actionsEl.appendChild(h("div", { class: "is-wait" }, h("span", { class: "spinner" }), " Warte auf " + cur().name + " …")); return; }
      if (G.phase === "place") {
        put(actionsEl, h("div", { class: "is-row is-wrap" },
          btn("✓ Hier legen", confirmPlace, "btn", { disabled: !tent }),
          tent ? btn("✕ Abbrechen", () => { tent = null; render(); }, "btn ghost") : null),
          h("div", { class: "is-muted is-small" }, "Tipp: nochmal auf das Plättchen klicken dreht es weiter."));
      } else {
        const any = E.meepleSpots(G).length > 0;
        put(actionsEl, h("div", { class: "is-row is-wrap" },
          any ? btn(meepleSel === undefined ? "Ohne Gefolgsmann weiter" : "✓ Gefolgsmann setzen", () => confirmMeeple(meepleSel), "btn") : btn("Weiter", () => confirmMeeple(undefined), "btn"),
          meepleSel !== undefined ? btn("✕ Doch nicht", () => { meepleSel = undefined; render(); }, "btn ghost") : null,
          undo.length ? btn("↶ Plättchen zurücknehmen", doUndo, "btn ghost", { title: "Strg+Z" }) : null));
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
      if (key) { const box = h("div", { class: "is-mbox" }); modalEl.appendChild(box); build(box); }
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
      mHead(box, "Regeln dieses Spiels");
      put(box, h("ul", { class: "is-rlist" }, rulesSummary(G.rules).map(t => h("li", null, t))), h("div", { class: "is-row is-end" }, closeBtn()));
    }
    function overModal(box) {
      const order = G.players.map((p, i) => ({ p, i })).sort((a, b) => b.p.score - a.p.score);
      const w = G.players[G.winners[0]];
      mHead(box, "🏆 " + G.winners.map(i => G.players[i].name).join(" & ") + (G.winners.length > 1 ? " gewinnen!" : " gewinnt!"), w.bot ? "Diesmal war ein Bot vorne." : "Glückwunsch – " + w.score + " Punkte!");
      put(box,
        h("table", { class: "is-result" },
          h("tr", null, h("th", null, ""), h("th", null, "Spieler"), h("th", null, "Punkte"), h("th", { title: "Städte" }, KIND_ICON.city), h("th", { title: "Straßen" }, KIND_ICON.road), h("th", { title: "Klöster" }, KIND_ICON.mon), h("th", { title: "Wiesen" }, KIND_ICON.field)),
          order.map((o, k) => h("tr", null, h("td", null, (k + 1) + "."), h("td", null, h("span", { class: "is-dot", style: { background: o.p.color } }), " " + o.p.name), h("td", null, h("b", null, String(o.p.score))),
            h("td", null, String(o.p.cat.city)), h("td", null, String(o.p.cat.road)), h("td", null, String(o.p.cat.mon)), h("td", null, String(o.p.cat.field))))),
        G.discarded ? h("div", { class: "is-muted is-small" }, G.discarded + " Plättchen passten nirgends und kamen aus dem Spiel.") : null,
        h("div", { class: "is-row is-end is-wrap" },
          btn("Brett ansehen", () => { modalKey = "closed-over"; modalEl.hidden = true; modalEl.textContent = ""; camTarget = fitCam(G, boardEl.clientWidth, boardEl.clientHeight); }),
          btn("Zur Übersicht", () => show(lobby)),
          btn("Revanche", () => startGame(), "btn")));
    }

    if (window.__isDebug) window.__bw = { get G() { return G; }, get cam() { return cam; }, E, board: boardEl };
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
