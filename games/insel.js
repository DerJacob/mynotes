// =====================================================================
// Inselsiedler – Oberfläche: Übersicht (Lobby), Spiel, Regel-Editor und Karten-Editor.
// Regeln und Bots: insel-engine.js · Zeichnen: insel-draw.js
//
// Spielstand (verschlüsselt im Drive über ctx.save):
//   { played, wins, saved (laufendes Spiel), maps (eigene Karten), rulesets (eigene Regelwerke), last (letzte Einstellungen) }
// =====================================================================
import * as E from "./insel-engine.js?v=7";
import * as U from "./stats-ui.js?v=1";
import { snapshot, pushHistory } from "./stats.js?v=1";
import { drawBoard, boundsOf, fitView, hexAtPoint, nearestVert, nearestEdge, TERRAIN_COLOR, RES_COLOR } from "./insel-draw.js?v=7";
import { createAudio } from "./insel-audio.js?v=2";
import { ruleKit, splitNote, botTag, tidyBot } from "./rules-edit.js?v=1";

const BOT_NAMES = ["Anna", "Bruno", "Clara", "Doris", "Emil", "Frieda", "Gustav", "Hanna"];
const SPEED = { fast: 150, normal: 520, slow: 1000 };
const SPEED_NAME = { fast: "Schnell", normal: "Normal", slow: "Gemütlich" };
const PIP = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
const uid = () => Math.random().toString(36).slice(2, 10);
const clone = o => JSON.parse(JSON.stringify(o));
const PLACE_T = ["forest", "hills", "pasture", "fields", "mountains", "desert", "gold", "random"];
const landOf = map => map.tiles.filter(E.isLand);
const DARK_TEXT = ["fields", "desert", "gold", "pasture"];

function defaultCfg() {
  return {
    seats: [
      { name: "Du", type: "human", level: "normal", color: 0 },
      { name: "Anna", type: "bot", level: "normal", color: 1 },
      { name: "Bruno", type: "bot", level: "normal", color: 2 },
      { name: "Clara", type: "bot", level: "normal", color: 3 }
    ],
    map: "shape:classic", size: 22, rulesId: "original", rules: null, speed: "normal"
  };
}
function normRec(r) {
  r = r || {};
  const out = {
    played: r.played || 0, wins: r.wins || 0, saved: r.saved || null, history: Array.isArray(r.history) ? r.history : [],
    maps: Array.isArray(r.maps) ? r.maps : [], rulesets: Array.isArray(r.rulesets) ? r.rulesets : [],
    last: r.last && Array.isArray(r.last.seats) && r.last.seats.length >= 2 ? r.last : defaultCfg()
  };
  if (!SPEED[out.last.speed]) out.last.speed = "normal";
  return out;
}

/** Spiel in `root` aufbauen. Liefert { destroy }. */
export function mount(root, ctx) {
  const { h } = ctx;
  // Am Handy: keine Tasten-Hinweise, „tippen“ statt „klicken“
  const TOUCH = !!(window.matchMedia && matchMedia("(pointer: coarse)").matches);
  const kb = s => TOUCH ? "" : " (" + s + ")";
  const rec = normRec(ctx.record);
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  let destroyed = false, cleanups = [], G = null, previewMap = null;
  const audio = createAudio();
  const cfgSound = () => { const c = rec.last; audio.set({ on: c.sound !== false, vol: c.vol == null ? 0.6 : c.vol }); };
  cfgSound();
  const wrap = h("div", { class: "is" });
  root.appendChild(wrap);

  const persist = () => {
    ctx.save({ played: rec.played, wins: rec.wins, saved: rec.saved, maps: rec.maps, rulesets: rec.rulesets, last: rec.last, history: rec.history });
  };
  // ---------- Statistik ----------
  const STATS_D = { RES_NAME: E.RES_NAME, RES_ICON: E.RES_ICON, RES_COLOR, DEV_NAME: E.DEV_NAME };
  const statsView = G0 => snapshot(G0, { winners: G0.phase === "over" && G0.winner != null ? [G0.winner] : [], vp: G0.players.map((_, p) => E.vp(G0, p, G0.phase === "over")) });
  const statsTitle = v => "📊 Statistik" + (v.winners && v.winners.length ? " – " + v.winners.map(i => v.players[i].name).join(" & ") + (v.winners.length > 1 ? " gewinnen" : " gewinnt") : " – laufendes Spiel");
  const showStats = (v, host, onClose) => U.openOverlay(h, host, statsTitle(v), body => body.appendChild(E.statsRender(h, U, v, STATS_D)), onClose);
  function show(fn) {
    for (const c of cleanups.splice(0)) { try { c(); } catch (_) {} }
    wrap.textContent = "";
    fn();
    wrap.scrollIntoView && root.closest(".main-scroll") && (root.closest(".main-scroll").scrollTop = 0);
  }
  const put = (el, ...kids) => { for (const k of kids.flat(Infinity)) if (k != null && k !== false) el.append(k); };
  const btn = (label, onclick, cls = "btn ghost", extra = {}) => h("button", { class: cls, type: "button", onclick, ...extra }, label);
  const card = (title, ...kids) => h("section", { class: "is-card" }, title ? h("h3", { class: "is-card-h" }, title) : null, ...kids);
  const resChip = (r, n) => h("span", { class: "is-rchip", style: { background: RES_COLOR[r] } }, E.RES_ICON[r] + (n != null ? " " + n : ""));
  const costRow = cost => h("span", { class: "is-cost" }, E.RES.filter(r => cost[r]).map(r => resChip(r, cost[r])));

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
  function rulesSummary(R, bot) {
    const D = E.DEFAULT_RULES, out = [];
    out.push(R.vpToWin + " Siegpunkte zum Sieg");
    out.push("Bank " + R.bankRate + ":1, Häfen " + R.portGeneric + ":1 / " + R.portSpecial + ":1");
    out.push(R.robber ? "Räuber an (abgeben ab " + (R.discardLimit + 1) + " Karten)" : "ohne Räuber");
    if (R.friendlyRobber) out.push("freundlicher Räuber");
    if (R.noSevenRounds) out.push("keine 7 in den ersten " + R.noSevenRounds + " Runden");
    if (R.dice === "deck") out.push("Würfelstapel");
    out.push(R.devCards ? "Entwicklungskarten (" + E.DEV.reduce((s, k) => s + R.deck[k], 0) + ")" : "ohne Entwicklungskarten");
    if (!R.playerTrade) out.push("kein Handel unter Spielern");
    else if (!R.botOffers) out.push("Bots machen keine Angebote");
    if (R.ships) out.push("Schiffe" + (R.shipMove ? " (versetzbar)" : ""));
    if (R.pirate) out.push("Pirat");
    if (R.islandBonus) out.push("+" + R.islandBonus + " je neuer Insel");
    if (R.specialBuild !== "auto") out.push(R.specialBuild === "on" ? "Sonder-Bauphase immer" : "ohne Sonder-Bauphase");
    if (R.distanceRule === "off") out.push("ohne Abstandsregel");
    if (R.roadCapture) out.push("Straße kapern mit " + R.roadCapture + " Rittern");
    if (R.startBonus) out.push("+" + R.startBonus + " Startrohstoff je Sorte");
    if (R.setupResources !== "second") out.push(R.setupResources === "both" ? "beide Startsiedlungen bringen Ertrag" : "kein Startertrag");
    if (R.bonusVP !== D.bonusVP) out.push("Bonus " + R.bonusVP + " Punkte");
    if (R.longestRoadMin !== D.longestRoadMin) out.push("Straße ab " + R.longestRoadMin);
    if (R.largestArmyMin !== D.largestArmyMin) out.push("Rittermacht ab " + R.largestArmyMin);
    if (JSON.stringify(R.costs) !== JSON.stringify(D.costs)) out.push("eigene Baukosten");
    if (JSON.stringify(R.pieces) !== JSON.stringify(D.pieces)) out.push(R.pieces.road + " Straßen, " + R.pieces.settlement + " Siedlungen, " + R.pieces.city + " Städte");
    if (!R.bankSize) out.push("Bank unbegrenzt");
    if (R.cityYield !== 2) out.push("Städte bringen " + R.cityYield);
    const bt = botTag(bot); if (bt) out.push(bt);
    return out;
  }

  // -------------------------------------------------------------------
  // Karten
  // -------------------------------------------------------------------
  function newPreview() {
    const c = rec.last;
    if (c.map.startsWith("custom:")) {
      const m = rec.maps.find(x => "custom:" + x.id === c.map);
      if (m) { previewMap = clone(m); return; }
      c.map = "shape:classic";
    }
    const shape = c.map.slice(6);
    previewMap = E.generateMap({ shape: E.SHAPES[shape] ? shape : "classic", size: c.size || 22 });
  }
  function shuffleCustom() {
    const tiles = previewMap.tiles.map(t => ({ q: t.q, r: t.r, t: E.isLand(t) ? null : "sea", n: null }));
    E.assignTerrain(tiles, E.defaultTerrain(tiles.filter(E.isLand).length));
    E.assignNumbers(tiles);
    previewMap = { ...previewMap, tiles };
  }
  function previewCanvas(map, height) {
    const cv = h("canvas", { class: "is-preview" });
    const draw = () => {
      if (!cv.isConnected) return;
      const w = cv.clientWidth || 300, hh = height;
      cv.width = Math.round(w * dpr); cv.height = Math.round(hh * dpr);
      const g = cv.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const b = E.buildBoard(map);
      const vw = fitView(boundsOf([...b.hexes, ...b.sea]), w, hh, 4);
      drawBoard(g, b, vw, w, hh, { rules: currentRules(), showAuto: true });
    };
    cv.style.height = height + "px";
    const ro = new ResizeObserver(draw); ro.observe(cv);
    cleanups.push(() => ro.disconnect());
    requestAnimationFrame(draw);
    return cv;
  }

  // ===================================================================
  // Übersicht
  // ===================================================================
  function lobby() {
    const c = rec.last;
    if (!previewMap) newPreview();
    const el = h("div", { class: "is-lobby" });
    el.appendChild(h("div", { class: "is-hero" },
      h("div", { class: "is-title" }, "🏝️ Inselsiedler"),
      h("p", { class: "is-lead" }, "Siedeln, handeln und bauen nach den Regeln des Brettspiel-Klassikers – gegen Bots oder zu mehreren an einem Gerät. Regeln und Inseln kannst du frei gestalten."),
      h("div", { class: "is-stat" }, rec.played ? rec.wins + (rec.wins === 1 ? " Sieg" : " Siege") + " aus " + rec.played + (rec.played === 1 ? " Spiel" : " Spielen") : "Noch kein Spiel gespielt")));

    if (rec.saved) {
      const S = rec.saved;
      const names = S.players.map(p => p.name).join(", ");
      el.appendChild(h("section", { class: "is-card is-resume" },
        h("div", null, h("b", null, "Gespeichertes Spiel"), h("div", { class: "is-muted" },
          (S.map && S.map.name ? "„" + S.map.name + "“ · " : "") + (S.phase === "setup" ? "Gründungsphase" : "Runde " + ((S.round || 0) + 1)) + " · " + names)),
        h("div", { class: "is-row" },
          btn("Verwerfen", () => { if (confirm("Gespeichertes Spiel wirklich verwerfen?")) { rec.saved = null; persist(); show(lobby); } }),
          btn("Weiterspielen", () => { G = E.revive(rec.saved); show(gameScreen); }, "btn"))));
    }

    // --- Mitspieler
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
        const type = h("select", { class: "is-input", "aria-label": "Art", onchange: e => {
          const v = e.target.value;
          s.type = v === "human" ? "human" : "bot"; s.level = v === "easy" ? "easy" : "normal";
          persist();
        } },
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
        const color = E.COLORS.findIndex((_, k) => !used.has(k));
        c.seats.push({ name: BOT_NAMES.find(n => !names.has(n)) || "Bot", type: "bot", level: "normal", color });
        persist(); drawSeats();
      }, "btn subtle is-add"));
    };
    drawSeats();

    // --- Regeln
    const rulesSel = h("select", { class: "is-input", onchange: e => { c.rulesId = e.target.value; persist(); drawRulesInfo(); } },
      h("optgroup", { label: "Vorlagen" }, E.RULE_PRESETS.map(p => h("option", { value: p.id, selected: c.rulesId === p.id }, p.name))),
      rec.rulesets.length ? h("optgroup", { label: "Eigene Regelwerke" }, rec.rulesets.map(s => h("option", { value: "saved:" + s.id, selected: c.rulesId === "saved:" + s.id }, s.name))) : null,
      c.rulesId === "custom" ? h("option", { value: "custom", selected: true }, "Angepasst (nicht gespeichert)") : null);
    const rulesInfo = h("div", { class: "is-rules-info" });
    const drawRulesInfo = () => {
      rulesInfo.textContent = "";
      const p = E.RULE_PRESETS.find(x => x.id === c.rulesId);
      if (p) rulesInfo.appendChild(h("div", { class: "is-muted" }, p.desc));
      rulesInfo.appendChild(h("div", { class: "is-tags" }, rulesSummary(currentRules(), currentBot()).map(t => h("span", { class: "is-tag" }, t))));
    };
    drawRulesInfo();

    // --- Karte
    const mapSel = h("select", { class: "is-input", onchange: e => { c.map = e.target.value; persist(); newPreview(); show(lobby); } },
      h("optgroup", { label: "Zufallsinseln" }, Object.entries(E.SHAPES).map(([k, s]) => h("option", { value: "shape:" + k, selected: c.map === "shape:" + k }, s.name))),
      rec.maps.length ? h("optgroup", { label: "Eigene Inseln" }, rec.maps.map(m => h("option", { value: "custom:" + m.id, selected: c.map === "custom:" + m.id }, m.name))) : null);
    const isCustom = c.map.startsWith("custom:");
    const land = landOf(previewMap).length, ports = (previewMap.ports || []).length;
    const islandCount = E.buildBoard(previewMap).islands;
    const sizeInput = c.map === "shape:random" ? h("label", { class: "is-inline" }, "Felder ",
      h("input", { class: "is-input is-num", type: "number", min: "8", max: "45", value: String(c.size || 22), onchange: e => { c.size = Math.max(8, Math.min(45, +e.target.value || 22)); persist(); newPreview(); show(lobby); } })) : null;
    const mapCard = card("Insel",
      h("div", { class: "is-row" }, mapSel, sizeInput),
      previewCanvas(previewMap, 280),
      h("div", { class: "is-muted is-small" }, land + " Landfelder · " + ports + " Häfen" + (islandCount > 1 ? " · " + islandCount + " Inseln" : "") + (isCustom ? " · Felder mit „?“ werden beim Start ausgelost" : "")),
      islandCount > 1 && !currentRules().ships ? h("div", { class: "is-warn" }, "Mehrere Inseln: Mit den Regeln „Seefahrer“ (oder Schiffen in eigenen Regeln) kommst du hinüber.") : null,
      h("div", { class: "is-row is-wrap" },
        btn("🎲 Neu würfeln", () => { isCustom ? shuffleCustom() : newPreview(); show(lobby); }),
        btn("✏️ Bearbeiten", () => show(() => mapEditor(previewMap, isCustom ? c.map.slice(7) : null))),
        btn("＋ Neue Insel", () => show(() => mapEditor(null, null)))));

    const speedSel = h("select", { class: "is-input", onchange: e => { c.speed = e.target.value; persist(); } },
      Object.entries(SPEED_NAME).map(([k, n]) => h("option", { value: k, selected: c.speed === k }, n)));

    const warn = h("div", { class: "is-warn" });
    if (c.seats.length > 4 && land < 25) warn.textContent = "Für 5–6 Spieler ist eine größere Insel besser (z. B. „Groß“).";
    const leftCard = card("Mitspieler", seatsEl,
      h("h3", { class: "is-card-h" }, "Regeln"),
      h("div", { class: "is-row" }, rulesSel, btn("Anpassen …", () => show(rulesEditor))),
      rulesInfo,
      h("div", { class: "is-row is-between" }, h("label", { class: "is-inline" }, "Bot-Tempo ", speedSel)),
      warn,
      btn("Spiel starten", () => startGame(), "btn is-start"));

    el.appendChild(h("div", { class: "is-cols" }, leftCard, mapCard));
    el.appendChild(howTo());
    { const hc = U.historyCard(h, rec.history, e => showStats(e, wrap)); if (hc) el.appendChild(hc); }
    wrap.appendChild(el);
  }

  function howTo() {
    const li = (...t) => h("li", null, ...t);
    return h("details", { class: "is-card is-howto" },
      h("summary", null, "So wird gespielt (Kurzregeln)"),
      h("ul", null,
        li(h("b", null, "Ziel: "), "Als Erste/r die nötigen Siegpunkte erreichen (Standard 10) – und zwar im eigenen Zug."),
        li(h("b", null, "Gründung: "), "Jede/r setzt reihum eine Siedlung mit Straße, danach in umgekehrter Reihenfolge eine zweite. Die zweite Siedlung bringt die ersten Rohstoffe."),
        li(h("b", null, "Zug: "), "Würfeln – alle Felder mit der Augenzahl liefern Rohstoffe an angrenzende Siedlungen (1) und Städte (2). Danach handeln und bauen, dann Zug beenden."),
        li(h("b", null, "Bauen: "), "Straße (Holz, Lehm) · Siedlung (Holz, Lehm, Wolle, Getreide) · Stadt (2 Getreide, 3 Erz) · Entwicklungskarte (Wolle, Getreide, Erz)."),
        li(h("b", null, "Abstandsregel: "), "Zwischen zwei Siedlungen müssen mindestens zwei Kanten liegen. Neue Siedlungen brauchen eine eigene Straße."),
        li(h("b", null, "Die 7: "), "Wer mehr als 7 Karten hat, gibt die Hälfte ab. Dann wird der Räuber versetzt – sein Feld liefert nichts, und man zieht eine Karte bei einem Nachbarn."),
        li(h("b", null, "Handel: "), "Mit der Bank 4:1, an einem 3:1-Hafen 3:1, an einem Spezialhafen 2:1 – oder frei mit den Mitspielern."),
        li(h("b", null, "Entwicklungskarten: "), "Ritter, Straßenbau, Erfindung, Monopol und Siegpunkte. Eine pro Zug, nicht im Kaufzug."),
        li(h("b", null, "Bonus: "), "Längste Handelsstraße (ab 5 Straßen) und Größte Rittermacht (ab 3 Rittern) bringen je 2 Punkte."),
        li(h("b", null, "Seefahrer: "), "Mit den Regeln „Seefahrer“ baust du Schiffe (Holz, Wolle) übers Meer zu anderen Inseln. Straßen und Schiffe verbinden sich nur über eigene Siedlungen. Ein offenes Schiff darf pro Zug einmal weiterfahren. Der Pirat sperrt ein Meerfeld und kapert Karten. Jede neue Insel bringt Bonuspunkte."),
        li(h("b", null, "Ab 5 Spielern: "), "Nach jedem Zug folgt die Sonder-Bauphase – alle anderen dürfen reihum bauen, aber nicht handeln."),
        li(h("b", null, "Eigene Regeln: "), "Unter „Regeln → Anpassen“ lässt sich fast alles ändern – Punkte, Kosten, Kurse, Würfel, Räuber, Kartenstapel. Eigene Inseln baust du im Editor.")),
      h("div", { class: "is-muted is-small" }, "Fan-Nachbau für den privaten Gebrauch, angelehnt an „Die Siedler von Catan“ von Klaus Teuber."));
  }

  function startGame() {
    const c = rec.last;
    if (landOf(previewMap).length < 7) { ctx.toast("Die Insel braucht mindestens 7 Landfelder."); return; }
    if (landOf(previewMap).length < c.seats.length * 3) { ctx.toast("Die Insel ist für " + c.seats.length + " Spieler zu klein (mindestens " + c.seats.length * 3 + " Landfelder)."); return; }
    if (rec.saved && rec.saved.phase !== "over" && !confirm("Dein gespeichertes Spiel wird dabei ersetzt. Trotzdem ein neues Spiel starten?")) return;
    const map = E.resolveMap(previewMap);
    const players = c.seats.map((s, i) => ({ name: (s.name || "").trim() || (s.type === "bot" ? BOT_NAMES[i] : "Spieler " + (i + 1)), color: E.COLORS[s.color].c, bot: s.type === "bot", level: s.level }));
    G = E.newGame({ map, rules: currentRules(), bot: currentBot(), players, start: c.startMode === "first" ? 0 : null });
    rec.saved = G; persist();
    show(gameScreen);
  }

  // ===================================================================
  // Regel-Editor
  // ===================================================================
  /** Abschnitte des Regel-Editors (Lobby und im Spiel) */
  function ruleSections(K) {
    const { num, chk, sel, sec, custom } = K;
    const costRowInput = k => (get, set, dis) => h("div", { class: "is-costrow" }, E.RES.map(r => h("label", { class: "is-costcell", title: E.RES_NAME[r] },
      h("span", null, E.RES_ICON[r]),
      h("input", { class: "is-input is-num sm", type: "number", min: "0", max: "9", value: String((get() || {})[r] || 0), disabled: dis,
        onchange: e => { const v = Math.max(0, Math.min(9, Math.round(+e.target.value || 0))); e.target.value = v; const c = { ...(get() || {}) }; if (v) c[r] = v; else delete c[r]; set(c); } }))));
    return [
      sec("Sieg",
        num("Siegpunkte zum Gewinnen", "vpToWin", 3, 30),
        num("Bonus für Längste Straße / Rittermacht", "bonusVP", 0, 5, "Punkte je Karte"),
        num("Längste Straße ab", "longestRoadMin", 2, 15, "zusammenhängende Straßen"),
        num("Größte Rittermacht ab", "largestArmyMin", 1, 15, "ausgespielte Ritter")),
      sec("Würfel & Räuber",
        sel("Würfel", "dice", [["random", "Echte Würfel (Zufall)"], ["deck", "Würfelstapel (36 Karten, fairer)"]]),
        num("Keine 7 in den ersten Runden", "noSevenRounds", 0, 10, "eine 7 wird dann neu gewürfelt"),
        chk("Räuber spielt mit", "robber", "bei 7 und Rittern"),
        num("Abgeben bei mehr als … Karten", "discardLimit", 3, 99, "die Hälfte wird abgegeben"),
        chk("Freundlicher Räuber", "friendlyRobber", "wer höchstens 2 Punkte hat, ist geschützt")),
      sec("Handel",
        num("Bank-Kurs", "bankRate", 1, 8, "x : 1"),
        num("3:1-Hafen", "portGeneric", 1, 8, "x : 1"),
        num("Spezialhafen", "portSpecial", 1, 8, "x : 1"),
        chk("Handel mit Mitspielern", "playerTrade"),
        chk("Bots machen Tauschangebote", "botOffers", "Bots fragen dich in ihrem Zug nach Rohstoffen"),
        num("Bankvorrat je Rohstoff", "bankSize", 0, 99, "0 = unbegrenzt")),
      sec("Start",
        sel("Startrohstoffe", "setupResources", [["second", "von der zweiten Siedlung (Original)"], ["both", "von beiden Siedlungen"], ["none", "keine"]]),
        num("Extra-Rohstoffe je Sorte", "startBonus", 0, 5),
        num("Ertrag einer Stadt", "cityYield", 1, 4, "Rohstoffe pro Wurf")),
      sec("Entwicklungskarten",
        chk("Entwicklungskarten im Spiel", "devCards"),
        ...E.DEV.map(k => num(E.DEV_NAME[k], "deck." + k, 0, 40, "Anzahl im Stapel")),
        chk("Im Kaufzug spielbar", "devSameTurn"),
        num("Karten pro Zug", "devPerTurn", 1, 5)),
      sec("Seefahrer",
        chk("Schiffe", "ships", "über das Meer zu anderen Inseln"),
        chk("Schiffe versetzen", "shipMove", "ein offenes Schiff pro Zug"),
        chk("Pirat", "pirate", "nur mit Schiffen – sperrt Meerfelder und kapert Karten"),
        num("Bonus für neue Inseln", "islandBonus", 0, 5, "Siegpunkte für die erste Siedlung auf jeder fremden Insel"),
        num("Schiffe je Spieler", "pieces.ship", 0, 60)),
      sec("Ablauf & Hausregeln",
        sel("Sonder-Bauphase", "specialBuild", [["auto", "ab 5 Spielern (Original)"], ["on", "immer"], ["off", "nie"]], "nach jedem Zug dürfen alle anderen bauen"),
        sel("Abstandsregel", "distanceRule", [["normal", "an (Original)"], ["off", "aus – Siedlungen dürfen nebeneinander"]], "zwischen zwei Siedlungen müssen 2 Kanten liegen"),
        num("Straße kapern mit … Rittern", "roadCapture", 0, 10, "0 = aus · Ritterkarten ausspielen, fremde Straße an deinem Netz übernehmen")),
      sec("Figuren je Spieler",
        num("Straßen", "pieces.road", 2, 60),
        num("Siedlungen", "pieces.settlement", 2, 20),
        num("Städte", "pieces.city", 0, 20)),
      h("section", { class: "is-card is-rsec wide" }, h("h3", { class: "is-card-h" }, "Baukosten"),
        h("div", { class: "is-fields is-costfields" }, ["road", "ship", "settlement", "city", "dev"].map(k => custom(E.BUILD_NAME[k], "costs." + k, costRowInput(k)))))
    ];
  }
  function rulesEditor() {
    const c = rec.last;
    const draft = clone(currentRules()), bot = currentBot();
    const editing = c.rulesId.startsWith("saved:") ? rec.rulesets.find(x => "saved:" + x.id === c.rulesId) : null;
    let name = editing ? editing.name : "Meine Regeln";
    const K = ruleKit(h, { draft, bot, split: E.SPLIT_RULES });
    const out = () => { const r = E.normalizeRules(draft); return { rules: r, bot: tidyBot(r, bot) }; };
    const el = h("div", { class: "is-redit" },
      h("div", { class: "is-head" },
        btn("← Zurück", () => show(lobby)),
        h("div", { class: "is-title sm" }, "Regeln anpassen"),
        h("div", { class: "is-row" }, btn("Original-Werte", () => { rec.last.rulesId = "custom"; rec.last.rules = E.normalizeRules({}); rec.last.bot = {}; show(rulesEditor); }))),
      splitNote(h),
      h("div", { class: "is-rgrid" }, ruleSections(K)),
      h("div", { class: "is-card is-rfoot" },
        h("label", { class: "is-inline" }, "Name ", h("input", { class: "is-input", value: name, maxlength: "30", oninput: e => { name = e.target.value; } })),
        h("div", { class: "is-row is-wrap" },
          editing ? btn("Löschen", () => {
            if (!confirm("Regelwerk „" + editing.name + "“ löschen?")) return;
            rec.rulesets = rec.rulesets.filter(x => x !== editing); c.rulesId = "original"; persist(); show(lobby);
          }) : null,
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
  // Karten-Editor
  // ===================================================================
  function mapEditor(src, id) {
    const c = rec.last;
    const existing = id ? rec.maps.find(m => m.id === id) : null;
    const draft = src ? clone({ name: src.name || "Meine Insel", tiles: src.tiles, ports: src.ports || [] })
      : { name: "Meine Insel", tiles: E.shapeFromRows([3, 4, 5, 4, 3]).map(p => ({ q: p.q, r: p.r, t: "random", n: null })), ports: [] };
    if (!src) draft.ports = E.autoPorts(draft.tiles);
    if (existing) draft.name = existing.name;
    else if (src && !id) draft.name = "Meine Insel";
    let tool = { kind: "terrain", t: "forest" }, hoverHex = null, painting = false, dirty = true, raf = 0;
    const R = 7, grid = [];
    for (let q = -R; q <= R; q++) for (let r = -R; r <= R; r++) if (Math.abs(q + r) <= R) grid.push({ q, r });
    const keyOf = (q, r) => q + "," + r;

    const cv = h("canvas", { class: "is-ed-canvas" });
    const info = h("div", { class: "is-ed-info" });
    const toolBtns = [];
    const tbtn = (label, t, style, title) => {
      const b = h("button", { class: "is-tool", type: "button", style, title: title || label, onclick: () => { tool = t; syncTools(); } }, label);
      b._t = t; toolBtns.push(b); return b;
    };
    const syncTools = () => { for (const b of toolBtns) b.classList.toggle("on", JSON.stringify(b._t) === JSON.stringify(tool)); };
    const pal = h("div", { class: "is-ed-side" },
      h("div", { class: "is-ed-h" }, "Landschaft"),
      h("div", { class: "is-tools" },
        PLACE_T.map(t => tbtn(E.TERRAIN[t].name, { kind: "terrain", t }, { background: TERRAIN_COLOR[t][0], color: DARK_TEXT.includes(t) ? "#222" : "#fff" },
          t === "random" ? "Zufall – wird beim Spielstart ausgelost" : t === "gold" ? "Goldfluss – liefert einen Rohstoff nach Wahl" : null)),
        tbtn("Offenes Meer", { kind: "terrain", t: "sea" }, { background: "#3b86ba", color: "#fff" }, "Befahrbares Meer für Schiffe (zwischen weit entfernten Inseln)"),
        tbtn("Löschen", { kind: "sea" }, { background: "#1b4f78", color: "#fff" }, "Feld entfernen")),
      h("div", { class: "is-ed-h" }, "Zahl"),
      h("div", { class: "is-tools nums" },
        [2, 3, 4, 5, 6, 8, 9, 10, 11, 12].map(n => tbtn(String(n), { kind: "num", n }, n === 6 || n === 8 ? { color: "#c62828", fontWeight: 800 } : null)),
        tbtn("?", { kind: "num", n: null }, null, "Zahl beim Spielstart auslosen")),
      h("div", { class: "is-ed-h" }, "Hafen", h("small", null, " – auf eine Küstenkante " + (TOUCH ? "tippen" : "klicken"))),
      h("div", { class: "is-tools" },
        tbtn("3:1", { kind: "port", type: "any" }, { background: "#f3ead4", color: "#3a2d1c" }),
        E.RES.map(r => tbtn(E.RES_ICON[r] + " 2:1", { kind: "port", type: r }, { background: RES_COLOR[r], color: "#fff" }, E.RES_NAME[r] + "-Hafen")),
        tbtn("kein", { kind: "port", type: null }, null, "Hafen entfernen")),
      h("div", { class: "is-ed-h" }, "Form"),
      h("div", { class: "is-row is-wrap" },
        ...["classic", "small", "large", "long", "wide"].map(k => btn(E.SHAPES[k].name.replace(" (5–6 Spieler)", ""), () => setShape(E.shapeFromRows(E.SHAPES[k].rows)), "btn subtle sm")),
        btn("Zufällig", () => setShape(E.randomShape(18 + Math.floor(Math.random() * 12))), "btn subtle sm"),
        btn("Inselwelt", () => setShape(E.islandsShape()), "btn subtle sm"),
        btn("Leeren", () => { draft.tiles = []; draft.ports = []; changed(); }, "btn subtle sm")),
      h("div", { class: "is-ed-h" }, "Verteilen"),
      h("div", { class: "is-row is-wrap" },
        btn("Landschaften", () => { E.assignTerrain(draft.tiles, E.defaultTerrain(landOf(draft).length)); fixDesertNums(); changed(); }, "btn subtle sm"),
        btn("Zahlen", () => { draft.tiles.forEach(t => t.n = null); fixDesertNums(); E.assignNumbers(draft.tiles); changed(); }, "btn subtle sm"),
        btn("Zahlen auf „?“", () => { draft.tiles.forEach(t => t.n = null); changed(); }, "btn subtle sm"),
        btn("Häfen", () => { draft.ports = E.autoPorts(draft.tiles); changed(); }, "btn subtle sm"),
        btn("Alles", () => { E.assignTerrain(draft.tiles, E.defaultTerrain(landOf(draft).length)); draft.tiles.forEach(t => t.n = null); fixDesertNums(); E.assignNumbers(draft.tiles); draft.ports = E.autoPorts(draft.tiles); changed(); }, "btn subtle sm")),
      info);

    function fixDesertNums() { for (const t of draft.tiles) if (t.t === "desert") t.n = null; }
    function setShape(pos) { draft.tiles = pos.map(p => ({ q: p.q, r: p.r, t: "random", n: null })); draft.ports = E.autoPorts(draft.tiles); changed(); }
    function prunePorts() {
      const b = E.buildBoard({ tiles: draft.tiles, ports: [] });
      draft.ports = draft.ports.filter(p => {
        const a = b.vAt.get(p.a), c2 = b.vAt.get(p.b);
        if (a == null || c2 == null) return false;
        const e = b.eAt.get(Math.min(a, c2) + "-" + Math.max(a, c2));
        return e != null && b.edges[e].hexes.length === 1;
      });
    }
    function changed() { prunePorts(); dirty = true; drawInfo(); }
    function drawInfo() {
      const n = landOf(draft).length, cnt = {};
      for (const t of draft.tiles) cnt[t.t] = (cnt[t.t] || 0) + 1;
      const b = E.buildBoard(draft);
      let red = 0;
      for (const hx of b.hexes) if (hx.n === 6 || hx.n === 8) for (const [a, c2] of E.NB) { const o = b.hexAt.get((hx.q + a) + "," + (hx.r + c2)); if (o && (o.n === 6 || o.n === 8)) red++; }
      const missing = draft.tiles.filter(t => E.isLand(t) && t.t !== "desert" && !t.n).length;
      info.textContent = "";
      put(info, 
        h("div", null, h("b", null, n), " Landfelder · ", h("b", null, draft.ports.length), " Häfen"),
        h("div", { class: "is-tags" }, [...PLACE_T, "sea"].filter(t => cnt[t]).map(t => h("span", { class: "is-tag", style: { background: t === "sea" ? "#3b86ba" : TERRAIN_COLOR[t][0], color: DARK_TEXT.includes(t) ? "#222" : "#fff" } }, E.TERRAIN[t].name + " " + cnt[t]))),
        b.islands > 1 ? h("div", { class: "is-muted is-small" }, b.islands + " Inseln – zum Hinüberfahren braucht es Schiffe (Regeln „Seefahrer“).") : null,
        missing ? h("div", { class: "is-muted is-small" }, missing + " Zahlen werden beim Start ausgelost.") : null,
        red ? h("div", { class: "is-warn" }, "Rote Zahlen (6/8) liegen nebeneinander.") : null,
        n < 7 ? h("div", { class: "is-warn" }, "Mindestens 7 Landfelder nötig.") : null,
        h("div", { class: "is-muted is-small" }, TOUCH ? "Malen: tippen oder ziehen. „Löschen“ entfernt Felder." : "Malen: klicken oder ziehen. Rechtsklick = Feld entfernen."));
    }

    let viewCache = null;
    function view() {
      if (painting && viewCache) return viewCache;
      const w = cv.clientWidth, hh = cv.clientHeight;
      // Ausschnitt: Insel plus zwei Ringe Meer, mindestens so groß wie die klassische Insel
      const area = new Map();
      for (const t of [...draft.tiles, ...E.shapeFromRows([3, 4, 5, 4, 3])]) for (let dq = -2; dq <= 2; dq++) for (let dr = -2; dr <= 2; dr++) {
        if (Math.abs(dq + dr) > 2) continue;
        const q = t.q + dq, r = t.r + dr;
        if (Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r)) <= R) area.set(q + "," + r, { q, r });
      }
      return (viewCache = fitView(boundsOf([...area.values()]), w, hh, 6));
    }
    function paintAt(px, py, erase) {
      const vw = view(), p = hexAtPoint(vw, px, py);
      if (!grid.some(g => g.q === p.q && g.r === p.r)) return;
      const k = keyOf(p.q, p.r), idx = draft.tiles.findIndex(t => keyOf(t.q, t.r) === k);
      if (erase || tool.kind === "sea") { if (idx >= 0) { draft.tiles.splice(idx, 1); changed(); } return; }
      if (tool.kind === "terrain") {
        if (idx >= 0) { if (draft.tiles[idx].t === tool.t) return; draft.tiles[idx].t = tool.t; if (tool.t === "desert" || tool.t === "sea") draft.tiles[idx].n = null; }
        else draft.tiles.push({ q: p.q, r: p.r, t: tool.t, n: null });
        changed();
      } else if (tool.kind === "num" && idx >= 0) {
        const t = draft.tiles[idx];
        if (t.t === "desert" || t.t === "sea") { ctx.toast(t.t === "sea" ? "Meer bekommt keine Zahl." : "Die Wüste bekommt keine Zahl."); return; }
        t.n = t.n === tool.n ? null : tool.n; changed();
      }
    }
    function portAt(px, py) {
      const b = E.buildBoard({ tiles: draft.tiles, ports: [] });
      const coast = E.coastalEdges(b).map(e => e.i);
      const e = nearestEdge(b, view(), px, py, coast, 0.55);
      if (e == null) return;
      const E2 = b.edges[e], ka = b.verts[E2.a].k, kb = b.verts[E2.b].k;
      const idx = draft.ports.findIndex(p => (p.a === ka && p.b === kb) || (p.a === kb && p.b === ka));
      if (idx >= 0) { if (tool.type == null || draft.ports[idx].type === tool.type) draft.ports.splice(idx, 1); else draft.ports[idx].type = tool.type; }
      else if (tool.type != null) {
        // Nachbarhäfen an derselben Ecke entfernen
        draft.ports = draft.ports.filter(p => ![p.a, p.b].some(k => k === ka || k === kb));
        draft.ports.push({ a: ka, b: kb, type: tool.type });
      }
      changed();
    }
    const pos = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    cv.addEventListener("contextmenu", e => e.preventDefault());
    cv.addEventListener("pointerdown", e => {
      const [x, y] = pos(e);
      if (tool.kind === "port" && e.button !== 2) { portAt(x, y); return; }
      painting = true; try { cv.setPointerCapture(e.pointerId); } catch (_) {}
      cv._erase = e.button === 2;
      paintAt(x, y, cv._erase);
    });
    cv.addEventListener("pointermove", e => {
      const [x, y] = pos(e);
      const p = hexAtPoint(view(), x, y);
      if (!hoverHex || hoverHex.q !== p.q || hoverHex.r !== p.r) { hoverHex = grid.some(g => g.q === p.q && g.r === p.r) ? p : null; dirty = true; }
      if (painting && (tool.kind === "terrain" || tool.kind === "sea" || cv._erase)) paintAt(x, y, cv._erase);
    });
    const stop = () => { if (painting) { painting = false; dirty = true; } };
    cv.addEventListener("pointerup", stop); cv.addEventListener("pointercancel", stop);
    cv.addEventListener("pointerleave", () => { hoverHex = null; dirty = true; });

    const loop = () => {
      if (destroyed || !cv.isConnected) return;
      raf = requestAnimationFrame(loop);
      const w = cv.clientWidth, hh = cv.clientHeight;
      if (!w || !hh) return;
      if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(hh * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(hh * dpr); dirty = true; }
      if (!dirty) return;
      dirty = false;
      const g = cv.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawBoard(g, E.buildBoard(draft), view(), w, hh, { grid, hoverHex, showAuto: true, rules: currentRules() });
    };
    cleanups.push(() => cancelAnimationFrame(raf));

    const nameIn = h("input", { class: "is-input", value: draft.name, maxlength: "30", "aria-label": "Name der Insel", oninput: e => { draft.name = e.target.value; } });
    const save = asNew => {
      if (landOf(draft).length < 7) { ctx.toast("Die Insel braucht mindestens 7 Landfelder."); return; }
      prunePorts();
      const data = { name: draft.name.trim() || "Meine Insel", tiles: draft.tiles.map(t => ({ q: t.q, r: t.r, t: t.t, n: t.n || null })), ports: draft.ports, t: Date.now() };
      let mid = existing && !asNew ? existing.id : uid();
      if (existing && !asNew) Object.assign(existing, data);
      else { if (rec.maps.length >= 30) { ctx.toast("Höchstens 30 eigene Inseln – lösche erst eine."); return; } rec.maps.push({ id: mid, ...data }); }
      c.map = "custom:" + mid; previewMap = clone(data); persist();
      ctx.toast("Insel „" + data.name + "“ gespeichert");
      show(lobby);
    };
    const el = h("div", { class: "is-editor" },
      h("div", { class: "is-head" },
        btn("← Zurück", () => show(lobby)),
        h("div", { class: "is-title sm" }, "Insel-Editor"),
        h("div", { class: "is-row is-wrap" }, nameIn,
          existing ? btn("Löschen", () => {
            if (!confirm("Insel „" + existing.name + "“ löschen?")) return;
            rec.maps = rec.maps.filter(m => m !== existing); c.map = "shape:classic"; previewMap = null; persist(); show(lobby);
          }) : null,
          existing ? btn("Als neue speichern", () => save(true)) : null,
          btn("Speichern", () => save(false), "btn"),
          btn("Testen", () => { previewMap = clone({ name: draft.name, tiles: draft.tiles, ports: draft.ports }); startGame(); }))),
      h("div", { class: "is-ed-main" }, h("div", { class: "is-ed-board" }, cv), pal));
    wrap.appendChild(el);
    syncTools(); drawInfo();
    raf = requestAnimationFrame(loop);
  }

  // ===================================================================
  // Spiel
  // ===================================================================
  function gameScreen() {
    const b = E.getBoard(G);
    let mode = null, moveFrom = null, freeMode = "road", robberPick = null, hover = null, botTimer = null, raf = 0, dirty = true, vw = null;
    let lastHuman = G.players.findIndex(p => !p.bot);
    let seenLog = G.log.length, seenSteal = G.lastSteal, toastTimer = null, modalKey = null, userModal = null, undo = [];
    let countedOver = G.phase === "over";
    const cfg = rec.last;
    const anim = { now: 0, verts: {}, edges: {}, robber: null, pirate: null, flash: null, until: 0 };
    const boardCache = {};
    let revealed = -1;   // Mehrere Menschen an einem Gerät: wessen Karten gerade aufgedeckt sind
    const animOn = () => cfg.anim !== false;

    const canvas = h("canvas", { class: "is-canvas" });
    const banner = h("div", { class: "is-banner" });
    const diceEl = h("div", { class: "is-dice" });
    const toastEl = h("div", { class: "is-toast", hidden: true });
    const modalEl = h("div", { class: "is-modal", hidden: true });
    const boardEl = h("div", { class: "is-board" }, canvas, banner, diceEl, toastEl, modalEl);
    const playersEl = h("div", { class: "is-players" });
    const handEl = h("div", { class: "is-hand" });
    const actionsEl = h("div", { class: "is-actions" });
    const logEl = h("div", { class: "is-log" });
    const side = h("div", { class: "is-side" }, playersEl, handEl, actionsEl,
      h("details", { class: "is-logwrap", open: true }, h("summary", null, "Verlauf"), logEl));
    const flyEl = h("div", { class: "is-fly" });
    const soundBtn = btn("", () => { cfg.sound = cfg.sound === false; cfgSound(); syncSoundBtn(); persist(); audio.unlock(); audio.play("click"); }, "btn ghost sm", { title: "Ton an/aus" });
    const syncSoundBtn = () => { soundBtn.textContent = cfg.sound === false ? "🔇" : "🔊"; };
    syncSoundBtn();
    const fullBtn = btn("⛶ Vollbild", () => toggleFull(), "btn ghost sm");
    const top = h("div", { class: "is-gtop" },
      btn("← Übersicht", () => show(lobby), "btn ghost sm"),
      h("div", { class: "is-gname" }, G.map.name || "Insel"),
      h("div", { class: "is-row is-wrap" },
        btn(["📊", h("span", { class: "st-lbl" }, " Statistik")], () => openStats(), "btn ghost sm", { title: "Statistik" }),
        soundBtn,
        btn("⚙︎", () => openUser("settings"), "btn ghost sm", { title: "Ton, Animationen, Bot-Tempo" }),
        fullBtn,
        btn("Baukosten", () => openUser("costs"), "btn ghost sm"),
        btn("Regeln", () => openUser("rules"), "btn ghost sm")));
    const gameEl = h("div", { class: "is-game" }, top, h("div", { class: "is-gmain" }, boardEl, side), flyEl);
    wrap.appendChild(gameEl);
    let statsOpen = false;
    function openStats() {
      if (statsOpen) return;
      statsOpen = true;
      showStats(statsView(G), gameEl, () => { statsOpen = false; scheduleBots(); });
    }
    gameEl.addEventListener("pointerdown", () => audio.unlock(), { once: true });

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

    const me = () => E.activePlayer(G);
    const isHumanTurn = () => !G.players[me()].bot && !["discard", "gold", "over", "offer"].includes(G.phase);
    const freeKind = () => {
      if (freeMode === "ship" && E.shipSpots(G, me()).length) return "ship";
      return E.roadSpots(G, me()).length ? "road" : "ship";
    };
    function viewer() {
      const hum = E.actors(G).filter(i => !G.players[i].bot && !(G.phase === "special" && !canBuildSpecial(i)));
      if (hum.length) lastHuman = hum.includes(G.cur) ? G.cur : hum[0];
      return lastHuman >= 0 ? lastHuman : null;
    }

    // ---------- Ziele für Klicks ----------
    function targets() {
      if (!isHumanTurn()) return null;
      const p = G.players[me()], R = E.rulesOf(G, me());
      switch (G.phase) {
        case "setup": return G.setup.need === "settlement" ? { verts: E.settlementSpots(G, me(), true) } : { edges: E.roadSpots(G, me()) };
        case "robber": return { hexes: R.robber ? E.robberSpots(G) : [], seas: E.pirateSpots(G), ghost: robberPick ? (robberPick.kind === "sea" ? { pirate: robberPick.i } : { hex: robberPick.i }) : null };
        case "roadBuilding": return freeKind() === "ship" ? { edges: E.shipSpots(G, me()), ship: true } : { edges: E.roadSpots(G, me()) };
        case "main": case "special":
          if (mode === "road" && E.canAfford(p, R.costs.road)) return { edges: E.roadSpots(G, me()) };
          if (mode === "ship" && E.canAfford(p, R.costs.ship)) return { edges: E.shipSpots(G, me()), ship: true };
          if (mode === "settlement" && E.canAfford(p, R.costs.settlement)) return { verts: E.settlementSpots(G, me(), false) };
          if (mode === "city" && E.canAfford(p, R.costs.city)) return { verts: E.citySpots(G, me()), city: true };
          if (mode === "move" && G.phase === "main") return { edges: E.movableShips(G, me()), pick: true };
          if (mode === "capture" && G.phase === "main") return { edges: E.captureSpots(G, me()), capture: true };
          if (mode === "move2" && G.phase === "main" && moveFrom != null) return { edges: E.shipSpots(G, me(), moveFrom), ship: true, from: moveFrom };
      }
      return null;
    }
    function pick(t, x, y) {
      if (!vw) return null;
      if (t.verts) { const v = nearestVert(b, vw, x, y, t.verts); return v == null ? null : { kind: "vert", i: v }; }
      if (t.edges) { const e = nearestEdge(b, vw, x, y, t.edges); return e == null ? null : { kind: "edge", i: e }; }
      if (t.hexes || t.seas) {
        const p = hexAtPoint(vw, x, y), k = p.q + "," + p.r, hx = b.hexAt.get(k), sx = b.seaAt.get(k);
        if (hx && t.hexes && t.hexes.includes(hx.i)) return { kind: "hex", i: hx.i };
        if (sx && t.seas && t.seas.includes(sx.i)) return { kind: "sea", i: sx.i };
      }
      return null;
    }
    const pos = e => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    canvas.addEventListener("pointermove", e => {
      const t = targets(), [x, y] = pos(e);
      const hv = t ? pick(t, x, y) : null;
      if (JSON.stringify(hv) !== JSON.stringify(hover)) { hover = hv; dirty = true; canvas.style.cursor = hv ? "pointer" : "default"; }
    });
    canvas.addEventListener("pointerleave", () => { hover = null; dirty = true; });
    canvas.addEventListener("click", e => {
      const t = targets(); if (!t) return;
      const [x, y] = pos(e), hit = pick(t, x, y);
      if (!hit) return;
      let a = null;
      if (G.phase === "setup") a = hit.kind === "vert" ? { type: "setupSettlement", v: hit.i } : { type: "setupRoad", e: hit.i };
      else if (G.phase === "robber") {
        // Erst auswählen, dann bestätigen (nochmal klicken oder Knopf) – so kann man es sich anders überlegen
        if (robberPick && robberPick.kind === hit.kind && robberPick.i === hit.i) a = robberAction();
        else { robberPick = hit; audio.play("click"); render(); return; }
      }
      else if (G.phase === "roadBuilding") a = { type: freeKind(), e: hit.i };
      else if (mode === "road") a = { type: "road", e: hit.i };
      else if (mode === "ship") a = { type: "ship", e: hit.i };
      else if (mode === "move") { moveFrom = hit.i; mode = "move2"; hover = null; render(); return; }
      else if (mode === "move2") a = { type: "moveShip", from: moveFrom, to: hit.i };
      else if (mode === "settlement") a = { type: "settlement", v: hit.i };
      else if (mode === "city") a = { type: "city", v: hit.i };
      else if (mode === "capture") a = { type: "capture", e: hit.i };
      if (a) doAct(a);
    });

    const robberAction = () => robberPick ? (robberPick.kind === "sea" ? { type: "robber", pirate: robberPick.i } : { type: "robber", hex: robberPick.i }) : null;
    // Rückgängig: nur für Schritte ohne Zufall und ohne neue Infos (Würfeln, Karte ziehen, Rauben, Monopol, Handel mit anderen …)
    const UNDO = new Set(["setupSettlement", "road", "ship", "settlement", "city", "bank", "moveShip", "capture", "endRoads"]);
    function doAct(a) {
      const snap = JSON.stringify(G);
      const err = E.act(G, a);
      if (err) { toast(err); audio.play("error"); return false; }
      const ok = UNDO.has(a.type) || (a.type === "playDev" && a.card !== "monopoly") || (a.type === "robber" && G.phase === "steal");
      if (ok && G.phase !== "over") { undo.push(snap); if (undo.length > 40) undo.shift(); } else undo = [];
      robberPick = null;
      after();
      return true;
    }
    function doUndo() {
      if (!undo.length) return;
      G = E.revive(JSON.parse(undo.pop()));
      G.fx = [];
      mode = null; moveFrom = null; robberPick = null; hover = null; userModal = null; modalKey = null;
      modalEl.hidden = true; modalEl.textContent = "";
      seenLog = G.log.length; seenSteal = G.lastSteal;
      rec.saved = G; persist();
      audio.play("click");
      render();
    }
    function after() {
      if (mode && (G.phase === "main" || G.phase === "special") && isHumanTurn()) {
        const t = targets();
        if (!t || !(t.verts || t.edges || []).length) mode = null;
      } else mode = null;
      if (mode !== "move2") moveFrom = null;
      hover = null;
      // Neue Ereignisse als Hinweis
      const v = viewer();
      if (G.lastSteal && G.lastSteal !== seenSteal) {
        seenSteal = G.lastSteal;
        const s = G.lastSteal;
        if (s.from === v) toast(G.players[s.to].name + " raubt dir 1 " + E.RES_NAME[s.r] + ".", true);
        else if (s.to === v) toast("Du raubst " + G.players[s.from].name + " 1 " + E.RES_NAME[s.r] + ".", true);
      } else if (G.log.length !== seenLog) {
        const last = G.log[G.log.length - 1];
        if (last && (G.players[me()].bot || G.players[G.cur].bot || /Längste|Rittermacht|gewinnt|Bank hat|neue Insel/.test(last.text))) toast(last.text);
      }
      seenLog = G.log.length;
      if (G.phase === "over" && !countedOver) {
        countedOver = true;
        rec.played++;
        if (!G.players[G.winner].bot) rec.wins++;
        rec.saved = null; rec.history = pushHistory(rec.history, statsView(G));
      } else if (G.phase !== "over") rec.saved = G;
      if (G.phase !== "robber") robberPick = null;
      persist();
      render();
      processFx((G.fx || []).slice());
      scheduleBots();
      autoSkip();
    }
    // Sonder-Bauphase überspringen, wenn du dir gar nichts leisten kannst
    function canBuildSpecial(pi) {
      const p = G.players[pi], R = E.rulesOf(G, pi), left = E.piecesLeft(G, pi);
      return !!((E.canAfford(p, R.costs.road) && left.road > 0 && E.roadSpots(G, pi).length)
        || (R.ships && E.canAfford(p, R.costs.ship) && E.shipSpots(G, pi).length)
        || (E.canAfford(p, R.costs.settlement) && E.settlementSpots(G, pi, false).length)
        || (E.canAfford(p, R.costs.city) && E.citySpots(G, pi).length)
        || (R.devCards && G.deck.length && E.canAfford(p, R.costs.dev)));
    }
    function autoSkip() {
      if (G.phase !== "special" || G.players[G.sb].bot || canBuildSpecial(G.sb)) return;
      const turn = G.turn, sb = G.sb;
      setTimeout(() => { if (!destroyed && G.phase === "special" && G.sb === sb && G.turn === turn) doAct({ type: "sbDone" }); }, 350);
    }

    // ---------- Animationen & Töne ----------
    const center = el => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
    function worldClient(x, y) {
      const r = canvas.getBoundingClientRect();
      if (!vw) return [r.left + r.width / 2, r.top + r.height / 2];
      return [r.left + x * vw.s + vw.ox, r.top + y * vw.s + vw.oy];
    }
    const hexClient = i => { const hx = b.hexes[i]; return worldClient(...E.hexXY(hx.q, hx.r)); };
    const vertClient = v => worldClient(...E.vertXY(b.verts[v]));
    const edgeClient = e => { const E2 = b.edges[e], [x1, y1] = E.vertXY(b.verts[E2.a]), [x2, y2] = E.vertXY(b.verts[E2.b]); return worldClient((x1 + x2) / 2, (y1 + y2) / 2); };
    const bankClient = () => { const r = boardEl.getBoundingClientRect(); return [r.right - 70, r.top + 34]; };
    function targetEl(p, r) {
      if (r && p === viewer()) { const el = handEl.querySelector('[data-r="' + r + '"]'); if (el) return el; }
      return playersEl.querySelector('[data-p="' + p + '"]');
    }
    const playerClient = (p, r) => { const el = targetEl(p, r); return el ? center(el) : bankClient(); };
    function bump(p, r) {
      const el = targetEl(p, r);
      if (!el) return;
      el.classList.remove("is-bump"); void el.offsetWidth; el.classList.add("is-bump");
    }
    function fly(from, to, r, delay, done) {
      if (!animOn()) { if (done) setTimeout(done, Math.min(delay, 300)); return; }
      const label = r === "dev" ? "📜" : r && E.RES_ICON[r] ? E.RES_ICON[r] : "?";
      const el = h("div", { class: "is-flychip", style: { left: from[0] + "px", top: from[1] + "px", background: r && RES_COLOR[r] ? RES_COLOR[r] : r === "dev" ? "#7a5c3a" : "#555" } }, label);
      flyEl.appendChild(el);
      const dx = to[0] - from[0], dy = to[1] - from[1], lift = -Math.min(110, 30 + Math.hypot(dx, dy) * 0.22);
      const a = el.animate([
        { transform: "translate(-50%,-50%) scale(.3)", opacity: 0 },
        { transform: "translate(-50%,-50%) scale(1.15)", opacity: 1, offset: 0.14 },
        { transform: "translate(calc(-50% + " + dx / 2 + "px), calc(-50% + " + (dy / 2 + lift) + "px)) scale(1)", opacity: 1, offset: 0.55 },
        { transform: "translate(calc(-50% + " + dx + "px), calc(-50% + " + dy + "px)) scale(.65)", opacity: 0.85 }
      ], { duration: 760, delay, easing: "ease-in-out", fill: "both" });
      a.onfinish = () => { el.remove(); if (done) done(); };
    }
    function diceAnim() {
      if (!animOn()) return;
      diceEl.classList.remove("rolling"); void diceEl.offsetWidth; diceEl.classList.add("rolling");
    }
    function processFx(list) {
      const v = viewer(), now = performance.now();
      let gd = list.some(e => e.k === "roll") ? 460 : 0;
      const many = (p, r, n, from, to, sound, base = 0) => { for (let k = 0; k < n; k++) fly(from, to, r, base + k * 80, k === n - 1 ? sound : null); };
      for (const e of list) {
        switch (e.k) {
          case "roll":
            audio.play("roll"); diceAnim();
            anim.flash = { sum: e.sum, t0: now + 380 };
            if (e.sum === 7) setTimeout(() => audio.play("seven"), 420);
            break;
          case "gain": {
            const from = e.hex != null ? hexClient(e.hex) : bankClient();
            for (let k = 0; k < e.n; k++) {
              const d = gd; gd += 90;
              fly(from, playerClient(e.p, e.r), e.r, d, () => { bump(e.p, e.r); audio.play(e.p === v ? "gain" : "soft", e.r); });
            }
            break;
          }
          case "pay": {
            const to = e.at.vert != null ? vertClient(e.at.vert) : e.at.edge != null ? edgeClient(e.at.edge) : bankClient();
            let k = 0;
            for (const r of E.RES) for (let i = 0; i < (e.cost[r] || 0); i++) fly(playerClient(e.p, r), to, r, k++ * 70);
            break;
          }
          case "build":
            (e.what === "road" || e.what === "ship" ? anim.edges : anim.verts)[e.i] = now + (animOn() ? 380 : 0);
            setTimeout(() => audio.play(e.what), animOn() ? 380 : 0);
            break;
          case "move": anim.edges[e.to] = now; audio.play("ship"); break;
          case "capture": anim.edges[e.e] = now; audio.play("capture"); break;
          case "robber": anim.robber = { from: e.from, t0: now }; audio.play("robber"); break;
          case "pirate": anim.pirate = { from: e.from, t0: now }; audio.play("pirate"); break;
          case "steal": {
            const show = e.from === v || e.to === v;
            fly(playerClient(e.from, show ? e.r : null), playerClient(e.to, show ? e.r : null), show ? e.r : null, 300, () => bump(e.to, show ? e.r : null));
            setTimeout(() => audio.play("steal"), 250);
            break;
          }
          case "take": many(e.from, e.r, Math.min(e.n, 6), playerClient(e.from, e.r), playerClient(e.to, e.r), () => audio.play("coins")); break;
          case "bank":
            many(e.p, e.give, e.n, playerClient(e.p, e.give), bankClient(), null);
            fly(bankClient(), playerClient(e.p, e.get), e.get, 350, () => { bump(e.p, e.get); audio.play("coins"); });
            break;
          case "trade":
            for (const r of E.RES) {
              if (e.give[r]) many(e.a, r, e.give[r], playerClient(e.a, r), playerClient(e.b, r), null);
              if (e.get[r]) many(e.b, r, e.get[r], playerClient(e.b, r), playerClient(e.a, r), null, 150);
            }
            audio.play("coins");
            break;
          case "discard": {
            let k = 0;
            for (const r of E.RES) for (let i = 0; i < (e.res[r] || 0); i++) fly(playerClient(e.p, r), bankClient(), r, k++ * 60);
            audio.play("discard");
            break;
          }
          case "dev": fly(bankClient(), playerClient(e.p, null), "dev", 150, () => bump(e.p, null)); audio.play("dev"); break;
          case "play": audio.play(e.card === "knight" ? "knight" : "dev"); break;
          case "longest": case "army": setTimeout(() => audio.play("horn"), 300); break;
          case "island": setTimeout(() => audio.play("island"), 400); break;
          case "win": setTimeout(() => audio.play("win"), 450); break;
          case "turn": if (!e.special && !G.players[e.p].bot && G.players.some(x => x.bot)) setTimeout(() => audio.play("turn"), 150); break;
          case "offer": if (!G.players[e.to].bot) audio.play("offer"); break;
        }
      }
      anim.until = Math.max(anim.until, now + gd + 1400);
      dirty = true;
    }

    // ---------- Bots ----------
    function scheduleBots() {
      if (botTimer || destroyed || G.phase === "over") return;
      const bots = E.actors(G).filter(i => G.players[i].bot);
      if (!bots.length) return;
      const quick = G.phase === "discard" || G.phase === "gold" || G.phase === "offer";
      botTimer = setTimeout(() => {
        botTimer = null;
        if (destroyed || !canvas.isConnected) return;
        if (ctx.blocked() || statsOpen) { botTimer = setTimeout(() => { botTimer = null; scheduleBots(); }, 400); return; }
        const pi = E.actors(G).find(i => G.players[i].bot);
        if (pi == null) return;
        const a = E.botAction(G, pi);
        let err = a ? E.act(G, a) : "keine Aktion";
        if (err && G.phase === "main") err = E.act(G, { type: "end" });
        if (err) { console.warn("Bot-Fehler", a, err); toast("Bot " + G.players[pi].name + " hängt: " + err); return; }
        undo = [];
        after();
      }, quick ? 60 : SPEED[rec.last.speed] || 500);
    }
    cleanups.push(() => { clearTimeout(botTimer); botTimer = null; });

    // ---------- Hinweise ----------
    function toast(text, strong) {
      text = E.duText(text);   // wer „Du“ heißt, wird auch so angesprochen
      toastEl.textContent = text; toastEl.hidden = false;
      toastEl.classList.toggle("strong", !!strong);
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => { toastEl.hidden = true; }, strong ? 3200 : 2200);
    }
    cleanups.push(() => clearTimeout(toastTimer));

    // ---------- Zeichnen ----------
    const loop = t => {
      if (destroyed || !canvas.isConnected) return;
      raf = requestAnimationFrame(loop);
      const w = boardEl.clientWidth, hh = boardEl.clientHeight;
      if (!w || !hh) return;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(hh * dpr)) {
        canvas.width = Math.round(w * dpr); canvas.height = Math.round(hh * dpr); dirty = true;
      }
      const tg = targets();
      const animating = animOn() && t < anim.until;
      if (!dirty && !tg && !animating) return;
      dirty = false;
      anim.now = t;
      vw = viewFor(w, hh);
      const g = canvas.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawBoard(g, b, vw, w, hh, { G, rules: G.rules, hl: tg, hover, t, ghostColor: G.players[me()].color, anim: animOn() ? anim : null, cache: boardCache, dpr });
    };
    raf = requestAnimationFrame(loop);
    cleanups.push(() => cancelAnimationFrame(raf));
    /** Ausschnitt: ohne Seefahrt nur die Insel samt Häfen (größer am Handy), sonst mit dem Meer.
     *  Ist oben Platz frei, rückt die Insel unter die Zeile mit Würfeln und Hinweis. */
    function viewFor(w, hh) {
      const R = G.rules, sea = R.ships || R.pirate || b.islands > 1;
      let bd = boundsOf(sea ? [...b.hexes, ...b.sea] : b.hexes);
      if (!sea) { const m = 0.9; bd = { x0: bd.x0 - m, y0: bd.y0 - m, x1: bd.x1 + m, y1: bd.y1 + m }; }
      const v = fitView(bd, w, hh, 6);
      // feste Höhe statt der gemessenen: sonst springt die Insel, wenn der Hinweis die Länge ändert
      const small = window.innerWidth <= 560;
      const top = Math.min(hh * 0.3, small ? 52 + 34 : 10 + 50);
      const v2 = fitView(bd, w, hh - top, 6);
      if (small || v2.s >= v.s * 0.9) { v2.oy += top; return v2; }
      return v;
    }

    // ---------- Tastatur ----------
    const onKey = e => {
      if (destroyed || ctx.blocked() || /INPUT|SELECT|TEXTAREA/.test((e.target && e.target.tagName) || "")) return;
      if (e.key === "Escape") {
        if (userModal) { closeUser(); e.preventDefault(); }
        else if (mode || robberPick) { mode = null; moveFrom = null; robberPick = null; dirty = true; render(); }
        else if (gameEl.classList.contains("pseudo-full")) toggleFull();
        return;
      }
      if ((e.key === "z" || e.key === "Z") && (e.ctrlKey || e.metaKey) && undo.length && !modalKey) { e.preventDefault(); doUndo(); return; }
      if (!isHumanTurn() || modalKey) return;
      if (e.key === "Enter" && G.phase === "robber" && robberPick) { e.preventDefault(); doAct(robberAction()); return; }
      if ((e.key === "r" || e.key === "R" || e.key === " ") && G.phase === "roll") { e.preventDefault(); doAct({ type: "roll" }); }
      else if ((e.key === "e" || e.key === "E") && G.phase === "main") { e.preventDefault(); doAct({ type: "end" }); }
      else if ((e.key === "e" || e.key === "E") && G.phase === "special") { e.preventDefault(); doAct({ type: "sbDone" }); }
    };
    window.addEventListener("keydown", onKey);
    cleanups.push(() => window.removeEventListener("keydown", onKey));

    // ---------- Seitenleiste ----------
    function render() {
      dirty = true;
      const v = viewer(), R = G.rules, cur = G.players[me()];
      // Banner
      const round = (G.phase === "setup" ? "Gründung" : "Runde " + (G.round + 1)) + (G.endless ? " (freies Spiel)" : "");
      banner.textContent = "";
      // am Handy einzeilig und ohne Runde: die Zeile soll die Insel nicht verdecken (die Runde steht im Verlauf und in der Statistik)
      if (window.innerWidth <= 560) put(banner, h("span", { class: "is-dot", style: { background: cur.color } }), h("b", null, cur.name), h("span", null, "· " + phaseText()));
      else put(banner, h("span", { class: "is-dot", style: { background: cur.color } }), h("b", null, cur.name), h("span", null, "· " + round + " – " + phaseText()));
      // Würfel
      diceEl.textContent = "";
      if (G.dice) put(diceEl, die(G.dice[0]), die(G.dice[1]), h("span", { class: "is-dsum" + (G.dice[0] + G.dice[1] === 7 ? " seven" : "") }, String(G.dice[0] + G.dice[1])));
      // Spieler
      playersEl.textContent = "";
      G.players.forEach((p, i) => {
        const c2 = E.counts(G, i), vis = E.vp(G, i, false), hid = E.vp(G, i, true) - vis;
        playersEl.appendChild(h("div", { class: "is-pl" + (i === me() ? " cur" : ""), dataset: { p: String(i) } },
          h("span", { class: "is-dot big", style: { background: p.color } }),
          h("div", { class: "is-pl-main" },
            h("div", { class: "is-pl-name" }, p.name, p.bot ? h("small", null, p.level === "easy" ? " Bot leicht" : " Bot") : null,
              G.longest && G.longest.p === i ? h("span", { class: "is-badge", title: "Längste Handelsstraße" }, "🛣️") : null,
              G.army && G.army.p === i ? h("span", { class: "is-badge", title: "Größte Rittermacht" }, "🛡️") : null,
              G.islandVP && G.islandVP[i] ? h("span", { class: "is-badge", title: "Bonus für neue Inseln" }, "🏝️+" + G.islandVP[i]) : null),
            h("div", { class: "is-pl-stats" },
              h("span", { title: "Rohstoffkarten" }, "🂠 " + E.handSize(p)),
              h("span", { title: "Entwicklungskarten" }, "📜 " + p.dev.length),
              h("span", { title: "Ausgespielte Ritter" }, "⚔️ " + p.knights),
              h("span", { title: "Längste eigene Handelsstraße" }, "🛣 " + ((G.roadLens && G.roadLens[i]) || 0)),
              R.ships ? h("span", { title: "Schiffe" }, "⛵ " + c2.ships) : null,
              h("span", { title: "Siedlungen / Städte" }, "🏠 " + c2.settlements + "/" + c2.cities))),
          h("div", { class: "is-vp", title: "Siegpunkte (von " + E.rulesOf(G, i).vpToWin + ")" }, String(vis), i === v && hid ? h("small", null, "+" + hid) : null)));
      });
      // Hand
      handEl.textContent = "";
      const humans = G.players.filter(x => !x.bot).length;
      if (v != null && humans > 1 && revealed !== v && G.phase !== "over") {
        put(handEl, h("div", { class: "is-hand-h" }, "Karten von " + G.players[v].name + " sind verdeckt"),
          btn("Ich bin " + G.players[v].name + " – Karten zeigen", () => { revealed = v; render(); }, "btn"));
      } else if (v != null) {
        const p = G.players[v];
        put(handEl, h("div", { class: "is-hand-h" }, G.players.filter(x => !x.bot).length > 1 ? "Karten von " + p.name : "Deine Karten",
          h("small", null, " · " + E.handSize(p) + " Rohstoffe")),
          h("div", { class: "is-rcards" }, E.RES.map(r => h("div", { class: "is-rc" + (p.res[r] ? "" : " empty"), dataset: { r }, vars: { "--rc": RES_COLOR[r] }, title: E.RES_NAME[r] + (E.rate(G, v, r) < R.bankRate ? " – Hafen " + E.rate(G, v, r) + ":1" : "") },
            h("div", { class: "is-rc-i" }, E.RES_ICON[r]), h("div", { class: "is-rc-n" }, String(p.res[r])), h("div", { class: "is-rc-t" }, E.RES_NAME[r]),
            E.rate(G, v, r) < R.bankRate ? h("div", { class: "is-rc-port" }, E.rate(G, v, r) + ":1") : null))));
        if (p.dev.length) {
          const play = v === G.cur ? E.playableDev(G, v) : [];
          const groups = {};
          for (const d of p.dev) { groups[d.t] = groups[d.t] || { n: 0, fresh: 0 }; groups[d.t].n++; if (!R.devSameTurn && d.turn >= G.turn) groups[d.t].fresh++; }
          handEl.appendChild(h("div", { class: "is-devs" }, Object.entries(groups).map(([t, g]) =>
            h("button", { class: "is-dev" + (play.includes(t) ? " can" : ""), type: "button", disabled: !play.includes(t), title: E.DEV_TEXT[t] + (g.fresh ? " (neu gekauft – erst im nächsten Zug)" : ""), onclick: () => playDev(t) },
              h("b", null, E.DEV_NAME[t]), g.n > 1 ? " ×" + g.n : "", g.fresh ? h("small", null, " neu") : null))));
        }
        const extra = [];
        if (G.bank) extra.push("Bank: " + E.RES.map(r => E.RES_ICON[r] + G.bank[r]).join(" "));
        if (R.devCards) extra.push("Stapel: " + G.deck.length);
        if (extra.length) handEl.appendChild(h("div", { class: "is-muted is-small" }, extra.join(" · ")));
      }
      // Aktionen
      renderActions();
      // Verlauf
      logEl.textContent = "";
      for (const l of G.log.slice(-60)) logEl.appendChild(h("div", { class: "is-li" }, l.p != null ? h("span", { class: "is-dot", style: { background: G.players[l.p].color } }) : h("span", { class: "is-dot none" }), l.text));
      logEl.scrollTop = logEl.scrollHeight;
      syncModal();
    }
    function die(n) { return h("span", { class: "is-die" }, Array.from({ length: 9 }, (_, i) => h("i", { class: PIP[n].includes(i) ? "on" : "" }))); }
    function phaseText() {
      const cur = G.players[me()], hum = !cur.bot, R = E.rulesOf(G, me());
      switch (G.phase) {
        case "setup": {
          const second = G.setup.step >= G.players.length;
          return G.setup.need === "settlement" ? (hum ? "setze deine " + (second ? "zweite" : "erste") + " Siedlung" : "setzt eine Siedlung") : (hum ? "und eine Straße direkt daran" : "baut eine Straße");
        }
        case "roll": return hum ? "würfeln" + kb("Taste R") : "würfelt …";
        case "discard": return "7! Wer mehr als " + R.discardLimit + " Karten hat, gibt die Hälfte ab";
        case "gold": return "Goldfluss: Rohstoffe wählen";
        case "robber":
          if (!hum) return "versetzt " + (R.pirate ? "Räuber oder Pirat" : "den Räuber");
          return R.pirate ? (R.robber ? "versetze den Räuber (Landfeld) oder den Piraten (Meerfeld)" : "versetze den Piraten – " + (TOUCH ? "tippe" : "klicke") + " auf ein Meerfeld") : "versetze den Räuber – " + (TOUCH ? "tippe" : "klicke") + " auf ein Feld";
        case "steal": return hum ? "wähle, wen du beraubst" : "raubt …";
        case "roadBuilding": return hum ? "Straßenbau: noch " + G.freeRoads + " kostenlos" + (R.ships ? " – Straße oder Schiff" : "") : "baut Straßen";
        case "offer": return !G.offer ? "" : G.offer.counter ? "prüft den Gegenvorschlag …" : "bietet " + (!G.players[G.offer.to].bot && G.players.filter(x => !x.bot).length === 1 ? "dir" : G.players[G.offer.to].name) + " einen Tausch an";
        case "special":
          if (!hum) return "Sonder-Bauphase: baut …";
          if (mode) return "Sonder-Bauphase – Platz wählen" + kb("Esc = abbrechen");
          return "Sonder-Bauphase: du darfst bauen, aber nicht handeln" + kb("Taste E = fertig");
        case "main":
          if (!hum) return "ist am Zug …";
          if (mode === "move") return "welches Schiff soll fahren?" + kb("Esc = abbrechen");
          if (mode === "move2") return "wohin soll das Schiff fahren?" + kb("Esc = abbrechen");
          if (mode === "capture") return "welche Straße willst du kapern?" + kb("Esc = abbrechen");
          if (mode) return "Platz für " + ({ road: "die Straße", ship: "das Schiff", settlement: "die Siedlung", city: "die Stadt" }[mode]) + " wählen" + kb("Esc = abbrechen");
          return "bauen, handeln oder Zug beenden" + kb("Taste E");
        case "over": return G.players[G.winner].name + " hat gewonnen!";
      }
      return "";
    }
    function renderActions() {
      actionsEl.textContent = "";
      const R = G.rules;
      if (G.phase === "over") { actionsEl.appendChild(btn("Ergebnis ansehen", () => { modalKey = null; syncModal(true); }, "btn")); return; }
      const endBtn = G.endless ? btn("Spiel beenden", () => {
        if (!confirm("Freies Spiel beenden? Der Sieg ist schon gezählt, der Spielstand wird verworfen.")) return;
        rec.saved = null; persist(); show(lobby);
      }, "btn ghost sm") : null;
      if (endBtn) actionsEl.appendChild(h("div", { class: "is-row is-end" }, endBtn));
      if (!isHumanTurn()) {
        const acts = E.actors(G), hum = acts.filter(i => !G.players[i].bot);
        if (hum.length) actionsEl.appendChild(h("div", { class: "is-wait" }, "👉 " + E.duText(hum.map(i => G.players[i].name).join(", ") + (hum.length > 1 ? " sind" : " ist") + " gefragt – siehe Fenster.")));
        else actionsEl.appendChild(h("div", { class: "is-wait" }, h("span", { class: "spinner" }), " Warte auf " + acts.map(i => G.players[i].name).join(", ") + " …"));
        return;
      }
      const p = G.players[me()];
      const undoBtn = () => undo.length ? btn("↶ Rückgängig", doUndo, "btn ghost", { title: "Letzten Schritt zurücknehmen (Strg+Z)" }) : null;
      if (G.phase === "setup") { put(actionsEl, h("div", { class: "is-wait" }, phaseText()), h("div", { class: "is-row" }, undoBtn())); return; }
      if (G.phase === "robber") {
        const what = robberPick && robberPick.kind === "sea" ? "Pirat" : "Räuber";
        put(actionsEl,
          h("div", { class: "is-muted is-small" }, robberPick ? "Gut so? Bestätigen oder ein anderes Feld " + (TOUCH ? "antippen." : "anklicken.") : (TOUCH ? "Tippe" : "Klicke") + " auf ein Feld" + (R.pirate ? " (Land = Räuber, Meer = Pirat)." : ".")),
          h("div", { class: "is-row is-wrap" },
            btn("✓ " + what + " hierhin", () => { const a = robberAction(); if (a) doAct(a); }, "btn", { disabled: !robberPick }),
            undo.length ? btn("Abbrechen", doUndo, "btn ghost", { title: "Ritter zurück auf die Hand" }) : null));
        return;
      }
      if (G.phase === "roll") {
        actionsEl.appendChild(btn("🎲 Würfeln", () => doAct({ type: "roll" }), "btn is-big"));
        if (E.playableDev(G, me()).length) actionsEl.appendChild(h("div", { class: "is-muted is-small" }, "Du kannst vor dem Würfeln eine Entwicklungskarte ausspielen."));
        return;
      }
      if (G.phase === "roadBuilding") {
        if (R.ships) {
          const k = freeKind();
          put(actionsEl, h("div", { class: "is-row" },
            btn("Straße", () => { freeMode = "road"; render(); }, k === "road" ? "btn" : "btn ghost", { disabled: !E.roadSpots(G, me()).length }),
            btn("⛵ Schiff", () => { freeMode = "ship"; render(); }, k === "ship" ? "btn" : "btn ghost", { disabled: !E.shipSpots(G, me()).length })));
        }
        put(actionsEl, h("div", { class: "is-row is-wrap" }, btn("Straßenbau beenden", () => doAct({ type: "endRoads" })), undoBtn()));
        return;
      }
      if (G.phase !== "main" && G.phase !== "special") { actionsEl.appendChild(h("div", { class: "is-wait" }, phaseText())); return; }
      const left = E.piecesLeft(G, me());
      const bb = (key, label, spots, leftN) => {
        const can = E.canAfford(p, R.costs[key]) && spots > 0 && leftN > 0;
        return h("button", { class: "is-build" + (mode === key ? " on" : ""), type: "button", disabled: !can,
          title: !E.canAfford(p, R.costs[key]) ? "Dir fehlen Rohstoffe" : leftN <= 0 ? "Keine Figuren mehr übrig" : spots <= 0 ? "Gerade kein freier Platz" : "",
          onclick: () => { mode = mode === key ? null : key; render(); } },
          h("span", { class: "is-build-n" }, label, h("small", null, " (" + leftN + ")")), costRow(R.costs[key]));
      };
      const special = G.phase === "special";
      if (special) actionsEl.appendChild(h("div", { class: "is-muted is-small" }, "Sonder-Bauphase: Bauen und Karten kaufen ist erlaubt – Handeln und Ausspielen nicht."));
      const movable = !special && R.ships ? E.movableShips(G, me()) : [];
      const capture = !special && R.roadCapture ? E.captureSpots(G, me()) : [];
      if (mode) put(actionsEl, h("div", { class: "is-row is-wrap" },
        h("span", { class: "is-muted is-small" }, "Platz auf dem Brett " + (TOUCH ? "antippen" : "anklicken") + " …"),
        btn("✕ Abbrechen", () => { mode = null; moveFrom = null; render(); }, "btn ghost sm")));
      put(actionsEl, h("div", { class: "is-builds" },
        bb("road", "Straße", E.roadSpots(G, me()).length, left.road),
        R.ships ? bb("ship", "Schiff", E.shipSpots(G, me()).length, left.ship) : null,
        bb("settlement", "Siedlung", E.settlementSpots(G, me(), false).length, left.settlement),
        bb("city", "Stadt", E.citySpots(G, me()).length, left.city),
        R.devCards ? h("button", { class: "is-build", type: "button", disabled: !E.canAfford(p, R.costs.dev) || !G.deck.length, onclick: () => {
          if (doAct({ type: "buyDev" })) { const d = G.lastDev; if (d && d.p === me()) toast("Gekauft: " + E.DEV_NAME[d.t] + (d.t === "vp" ? " (+1 Punkt, verdeckt)" : ""), true); }
        } }, h("span", { class: "is-build-n" }, "Entwicklung", h("small", null, " (" + G.deck.length + ")")), costRow(R.costs.dev)) : null),
        special ? h("div", { class: "is-row is-wrap" }, btn("Fertig", () => doAct({ type: "sbDone" }), "btn")) :
        h("div", { class: "is-row is-wrap" },
          btn("⇄ Handeln", () => openUser("trade"), "btn ghost"),
          movable.length ? btn("⛵ Schiff versetzen", () => { mode = mode === "move" || mode === "move2" ? null : "move"; moveFrom = null; render(); }, mode === "move" || mode === "move2" ? "btn" : "btn ghost") : null,
          capture.length ? btn("⚔️ Straße kapern (" + R.roadCapture + " Ritter)", () => { mode = mode === "capture" ? null : "capture"; render(); }, mode === "capture" ? "btn" : "btn ghost", { title: "Spielt " + R.roadCapture + " Ritterkarten aus und übernimmt eine fremde Straße an deinem Netz" }) : null,
          undoBtn(),
          btn("Zug beenden", () => doAct({ type: "end" }), "btn")),
        special && undo.length ? h("div", { class: "is-row" }, undoBtn()) : null);
    }
    function playDev(t) {
      if (t === "knight" || t === "road") { doAct({ type: "playDev", card: t }); return; }
      openUser(t);
    }

    // ---------- Fenster ----------
    function openUser(k) { userModal = k; modalKey = null; syncModal(); }
    function closeUser() { userModal = null; modalKey = null; modalEl.hidden = true; modalEl.textContent = ""; render(); }
    function syncModal(forceOver) {
      let key = null, build = null;
      const humPend = Object.keys(G.pending || {}).map(Number).filter(i => !G.players[i].bot);
      if (humPend.includes(viewer())) humPend.unshift(viewer());
      if (G.phase === "over" && (forceOver || modalKey !== "closed-over")) { key = "over"; build = overModal; }
      else if (G.players.filter(x => !x.bot).length > 1 && viewer() != null && revealed !== viewer() && G.phase !== "over") { key = "handover:" + viewer(); build = handoverModal; }
      else if (G.phase === "discard" && humPend.length) { key = "discard:" + humPend[0]; build = box => pickModal(box, humPend[0], "discard"); }
      else if (G.phase === "gold" && humPend.length) { key = "gold:" + humPend[0]; build = box => pickModal(box, humPend[0], "gold"); }
      else if (G.phase === "steal" && !G.players[G.cur].bot) { key = "steal"; build = stealModal; }
      else if (G.phase === "offer" && G.offer && !G.players[G.offer.to].bot) { key = "offer:" + G.turn + ":" + G.offersMade; build = offerModal; }
      else if (userModal) {
        const okMain = G.phase === "main" && isHumanTurn();
        if (userModal === "costs" || userModal === "rules") { key = userModal; build = userModal === "costs" ? costsModal : rulesModal; }
        else if (userModal === "settings") { key = "settings"; build = settingsModal; }
        else if (userModal === "trade" && okMain) { key = "trade"; build = tradeModal; }
        else if ((userModal === "plenty" || userModal === "monopoly") && isHumanTurn() && ["roll", "main"].includes(G.phase)) { key = userModal; build = box => devModal(box, userModal); }
        else userModal = null;
      }
      if (modalKey === "closed-over" && G.phase === "over" && !forceOver) return;
      if (key === modalKey) { if (!key && !modalEl.hidden) { modalEl.hidden = true; modalEl.textContent = ""; } return; }
      modalKey = key;
      modalEl.textContent = "";
      modalEl.hidden = !key;
      if (key) { const box = h("div", { class: "is-mbox" + (key === "rules" ? " rk-wide" : "") }); modalEl.appendChild(box); build(box); }
    }
    const mHead = (box, title, sub) => put(box, h("h3", { class: "is-mh" }, title), sub ? h("div", { class: "is-muted" }, sub) : null);
    const closeBtn = () => btn("Schließen", closeUser);

    function stepper(get, set, max, label) {
      const n = h("b", null, String(get()));
      const upd = () => { n.textContent = String(get()); };
      return { el: h("div", { class: "is-step" },
        h("button", { type: "button", class: "is-sb", onclick: () => { if (get() > 0) { set(get() - 1); upd(); } } }, "−"), n,
        h("button", { type: "button", class: "is-sb", onclick: () => { if (get() < max()) { set(get() + 1); upd(); } } }, "+"),
        label ? h("small", null, label) : null), upd };
    }
    function resPicker(val, maxFn, onChange, note) {
      return h("div", { class: "is-picker" }, E.RES.map(r => {
        const st = stepper(() => val[r], v => { val[r] = v; onChange && onChange(); }, () => maxFn(r), note ? note(r) : null);
        return h("div", { class: "is-prow" }, h("span", { class: "is-rchip", style: { background: RES_COLOR[r] } }, E.RES_ICON[r]), h("span", { class: "is-pname" }, E.RES_NAME[r]), st.el);
      }));
    }

    function pickModal(box, pi, kind) {
      const p = G.players[pi], need = G.pending[pi];
      const val = { wood: 0, brick: 0, sheep: 0, wheat: 0, ore: 0 };
      const status = h("div", { class: "is-muted" });
      const ok = btn(kind === "discard" ? "Abgeben" : "Nehmen", () => {
        if (doAct({ type: kind, p: pi, res: { ...val } })) { modalKey = null; syncModal(); }
      }, "btn");
      const upd = () => { const n = E.RES.reduce((s, r) => s + val[r], 0); status.textContent = n + " / " + need + " gewählt"; ok.disabled = n !== need; };
      mHead(box, kind === "discard" ? p.name + ": " + need + " Karten abgeben" : p.name + ": " + need + "× Goldfluss",
        kind === "discard" ? "Eine 7! Du hast " + E.handSize(p) + " Karten und musst die Hälfte abgeben." : "Wähle beliebige Rohstoffe aus der Bank.");
      put(box, resPicker(val, r => kind === "discard" ? p.res[r] : (G.bank ? G.bank[r] : 99), upd, r => kind === "discard" ? "von " + p.res[r] : null), status, h("div", { class: "is-row is-end" }, ok));
      upd();
    }
    function offerModal(box) {
      const o = G.offer, from = G.players[o.from], to = G.players[o.to];
      const can = E.RES.every(r => (o.get[r] || 0) <= to.res[r]);
      box.textContent = "";
      mHead(box, from.name + (o.counter ? " antwortet mit einem Gegenvorschlag" : " bietet " + (G.players.filter(x => !x.bot).length > 1 ? to.name : "dir") + " einen Tausch an"));
      put(box,
        h("div", { class: "is-offerbox" },
          h("div", null, h("div", { class: "is-sub" }, "Du bekommst"), h("div", { class: "is-cost big" }, E.RES.filter(r => o.give[r]).map(r => resChip(r, o.give[r])))),
          h("div", { class: "is-arrow" }, "⇄"),
          h("div", null, h("div", { class: "is-sub" }, "Du gibst"), h("div", { class: "is-cost big" }, E.RES.filter(r => o.get[r]).map(r => resChip(r, o.get[r]))))),
        !can ? h("div", { class: "is-warn" }, "Dafür fehlen dir Karten.") : null,
        h("div", { class: "is-row is-end is-wrap" },
          btn("Ablehnen", () => { if (doAct({ type: "respond", accept: false })) { modalKey = null; syncModal(); } }),
          // Gegenvorschlag: nur auf ein Angebot eines Bots (Menschen am selben Gerät können direkt verhandeln)
          !o.counter && from.bot ? btn("Gegenvorschlag …", () => counterBox(box), "btn ghost") : null,
          btn("Annehmen", () => { if (doAct({ type: "respond", accept: true })) { modalKey = null; syncModal(); } }, "btn", { disabled: !can })));
    }
    /** Gegenvorschlag bearbeiten: mit dem Angebot beginnen (andersherum gesehen) */
    function counterBox(box) {
      const o = G.offer, bi = o.from, B = G.players[bi], P = G.players[o.to];
      const give = { ...E.RES.reduce((a, r) => (a[r] = o.get[r] || 0, a), {}) }, want = { ...E.RES.reduce((a, r) => (a[r] = o.give[r] || 0, a), {}) };
      const verdict = h("div", { class: "is-small" });
      const send = btn("Gegenvorschlag senden", () => {
        if (doAct({ type: "counter", give: { ...give }, get: { ...want } })) { modalKey = null; syncModal(); }
      }, "btn");
      const upd = () => {
        const g = E.RES.some(r => give[r]), w = E.RES.some(r => want[r]);
        const has = E.RES.every(r => want[r] <= B.res[r]);
        send.disabled = !g || !w;
        verdict.textContent = !g || !w ? "Wähle auf beiden Seiten etwas aus." : !has ? B.name + " hat das nicht." : E.botAccepts(G, bi, { give, get: want, from: o.to }) ? "😊 " + B.name + " wäre einverstanden." : "🤔 " + B.name + " würde wohl ablehnen.";
        verdict.className = "is-small " + (!g || !w ? "is-muted" : has && E.botAccepts(G, bi, { give, get: want, from: o.to }) ? "mo-yes" : "mo-no");
      };
      box.textContent = "";
      mHead(box, "Gegenvorschlag an " + B.name, B.name + " antwortet einmal darauf.");
      put(box,
        h("div", { class: "is-tcols is-tcols-res" },
          h("div", null, h("div", { class: "is-sub" }, "Du gibst"), resPicker(give, r => P.res[r], upd)),
          h("div", null, h("div", { class: "is-sub" }, "Du möchtest"), resPicker(want, () => 9, upd))),
        verdict,
        h("div", { class: "is-row is-end is-wrap" }, btn("Zurück", () => offerModal(box)), send));
      upd();
    }
    function handoverModal(box) {
      const v = viewer(), p = G.players[v];
      mHead(box, "Gerät an " + p.name + " weitergeben", "Die anderen bitte kurz wegschauen – gleich werden die Karten von " + p.name + " aufgedeckt.");
      put(box, h("div", { class: "is-row is-end" }, btn("Ich bin " + p.name + " – los geht's", () => { revealed = v; modalKey = null; render(); }, "btn")));
    }
    function settingsModal(box) {
      mHead(box, "Einstellungen");
      const volIn = h("input", { type: "range", min: "0", max: "100", value: String(Math.round((cfg.vol == null ? 0.6 : cfg.vol) * 100)), class: "is-range",
        oninput: e => { cfg.vol = +e.target.value / 100; cfgSound(); }, onchange: () => { persist(); audio.play("gain", "wheat"); } });
      put(box,
        h("label", { class: "is-field is-check" }, h("input", { type: "checkbox", checked: cfg.sound !== false, onchange: e => { cfg.sound = e.target.checked; cfgSound(); syncSoundBtn(); persist(); audio.play("click"); } }), h("span", null, "Töne")),
        h("label", { class: "is-field" }, h("span", null, "Lautstärke"), volIn),
        h("label", { class: "is-field is-check" }, h("input", { type: "checkbox", checked: cfg.anim !== false, onchange: e => { cfg.anim = e.target.checked; persist(); } }), h("span", null, "Animationen", h("small", null, "fliegende Rohstoffe, Würfel, Aufbauen"))),
        h("label", { class: "is-field" }, h("span", null, "Bot-Tempo"),
          h("select", { class: "is-input", onchange: e => { cfg.speed = e.target.value; persist(); } }, Object.entries(SPEED_NAME).map(([k, n]) => h("option", { value: k, selected: cfg.speed === k }, n)))),
        h("div", { class: "is-row is-end" }, closeBtn()));
    }
    function stealModal(box) {
      mHead(box, "Wen beraubst du?", "Du ziehst eine zufällige Rohstoffkarte.");
      if (undo.length) put(box, h("div", { class: "is-row is-end" }, btn("↶ Zurück – anderes Feld wählen", () => doUndo(), "btn ghost sm")));
      box.appendChild(h("div", { class: "is-col" }, E.currentStealTargets(G).map(i => h("button", { class: "btn ghost is-wide", type: "button", onclick: () => { if (doAct({ type: "steal", target: i })) { modalKey = null; syncModal(); } } },
        h("span", { class: "is-dot", style: { background: G.players[i].color } }), " " + G.players[i].name + " – " + E.handSize(G.players[i]) + " Karten"))));
    }
    function devModal(box, t) {
      if (t === "monopoly") {
        mHead(box, "Monopol", "Welchen Rohstoff sollen dir alle geben?");
        put(box, h("div", { class: "is-row is-wrap" }, E.RES.map(r => h("button", { class: "btn ghost", type: "button", onclick: () => { userModal = null; if (doAct({ type: "playDev", card: "monopoly", res: r })) { modalKey = null; syncModal(); } } }, E.RES_ICON[r] + " " + E.RES_NAME[r]))),
          h("div", { class: "is-row is-end" }, closeBtn()));
      } else {
        const val = { wood: 0, brick: 0, sheep: 0, wheat: 0, ore: 0 };
        const ok = btn("Nehmen", () => {
          const res = []; for (const r of E.RES) for (let i = 0; i < val[r]; i++) res.push(r);
          userModal = null;
          if (doAct({ type: "playDev", card: "plenty", res })) { modalKey = null; syncModal(); } else userModal = "plenty";
        }, "btn");
        const upd = () => { ok.disabled = E.RES.reduce((s, r) => s + val[r], 0) !== 2; };
        mHead(box, "Erfindung", "Nimm dir 2 beliebige Rohstoffe aus der Bank.");
        put(box, resPicker(val, r => Math.min(2, G.bank ? G.bank[r] : 2), upd), h("div", { class: "is-row is-end" }, closeBtn(), ok));
        upd();
      }
    }
    function tradeModal(box) {
      const pi = me(), p = G.players[pi], R = G.rules;
      let give = null, get = null;
      const offerGive = { wood: 0, brick: 0, sheep: 0, wheat: 0, ore: 0 }, offerGet = { wood: 0, brick: 0, sheep: 0, wheat: 0, ore: 0 };
      const bankEl = h("div"), resultEl = h("div", { class: "is-col" });
      const drawBank = () => {
        bankEl.textContent = "";
        put(bankEl, 
          h("div", { class: "is-sub" }, "Abgeben"),
          h("div", { class: "is-row is-wrap" }, E.RES.map(r => {
            const k = E.rate(G, pi, r);
            return h("button", { class: "is-tbtn" + (give === r ? " on" : ""), type: "button", disabled: p.res[r] < k, onclick: () => { give = r; if (get === r) get = null; drawBank(); } },
              E.RES_ICON[r] + " " + k + ":1", h("small", null, " (" + p.res[r] + ")"));
          })),
          h("div", { class: "is-sub" }, "Bekommen"),
          h("div", { class: "is-row is-wrap" }, E.RES.map(r => h("button", { class: "is-tbtn" + (get === r ? " on" : ""), type: "button", disabled: r === give || !E.bankHas(G, r), onclick: () => { get = r; drawBank(); } }, E.RES_ICON[r] + " " + E.RES_NAME[r]))),
          h("div", { class: "is-row is-end" }, btn("Tauschen", () => {
            if (doAct({ type: "bank", give, get })) { if (p.res[give] < E.rate(G, pi, give)) give = null; drawBank(); }
          }, "btn", { disabled: !give || !get })));
      };
      drawBank();
      mHead(box, "Handeln");
      put(box, h("div", { class: "is-tsec" }, h("h4", null, "Mit der Bank / am Hafen"), bankEl));
      if (R.playerTrade && G.players.length > 1) {
        const offer = () => {
          resultEl.textContent = "";
          const g = { ...offerGive }, w = { ...offerGet };
          if (!E.RES.some(r => g[r]) || !E.RES.some(r => w[r])) { resultEl.appendChild(h("div", { class: "is-warn" }, "Wähle auf beiden Seiten etwas aus.")); return; }
          G.players.forEach((o, i) => {
            if (i === pi) return;
            const has = E.RES.every(r => (w[r] || 0) <= o.res[r]);
            let st, can = false;
            if (o.bot) { can = has && E.botAccepts(G, i, { give: g, get: w }); st = !has ? "hat das nicht" : can ? "nimmt an" : "lehnt ab"; }
            else { can = has; st = has ? "Mensch – selbst entscheiden lassen" : "hat das nicht"; }
            resultEl.appendChild(h("div", { class: "is-offer" },
              h("span", { class: "is-dot", style: { background: o.color } }), h("b", null, o.name), h("span", { class: "is-muted" }, " " + st),
              can ? btn(o.bot ? "Tauschen" : "Annehmen (" + o.name + ")", () => {
                if (doAct({ type: "trade", with: i, give: g, get: w })) { for (const r of E.RES) { offerGive[r] = 0; offerGet[r] = 0; } modalKey = null; syncModal(); }
              }, "btn sm") : null));
          });
        };
        put(box, h("div", { class: "is-tsec" }, h("h4", null, "Mit Mitspielern"),
          h("div", { class: "is-tcols is-tcols-res" },
            h("div", null, h("div", { class: "is-sub" }, "Du gibst"), resPicker(offerGive, r => p.res[r])),
            h("div", null, h("div", { class: "is-sub" }, "Du möchtest"), resPicker(offerGet, () => 9))),
          h("div", { class: "is-row is-end" }, btn("Anbieten", offer, "btn")), resultEl));
      }
      put(box, h("div", { class: "is-row is-end" }, closeBtn()));
    }
    function costsModal(box) {
      const R = E.rulesOf(G, me());
      mHead(box, "Baukosten");
      put(box, h("div", { class: "is-col" }, Object.keys(R.costs).filter(k => (k !== "dev" || R.devCards) && (k !== "ship" || R.ships)).map(k => h("div", { class: "is-costline" }, h("b", null, E.BUILD_NAME[k]), costRow(R.costs[k]),
        h("span", { class: "is-muted is-small" }, k === "settlement" ? "1 Punkt" : k === "city" ? "2 Punkte" : k === "dev" ? "zufällige Karte" : k === "ship" ? "fährt übers Meer" : "")))),
        h("div", { class: "is-muted is-small" }, "Entwicklungskarten: " + E.DEV.filter(k => R.deck[k]).map(k => E.DEV_NAME[k] + " (" + R.deck[k] + ")").join(", ")),
        h("div", { class: "is-row is-end" }, closeBtn()));
    }
    function rulesModal(box) {
      const draft = clone(G.rules), bot = clone(G.botOver || {});
      const K = ruleKit(h, { draft, bot, split: E.SPLIT_RULES, locked: E.SETUP_RULES });
      mHead(box, "⚙︎ Regeln ändern", "Änderungen gelten sofort, nur für dieses Spiel.");
      put(box, h("div", { class: "rk-modal-body" },
          h("div", { class: "is-tags" }, rulesSummary(G.rules, G.botOver).map(t => h("span", { class: "is-tag" }, t))),
          splitNote(h, true),
          h("div", { class: "is-rgrid" }, ruleSections(K))),
        h("div", { class: "is-row is-end is-wrap" }, closeBtn(),
          btn("Übernehmen", () => {
            const ch = E.changeRules(G, draft, tidyBot(draft, bot));
            closeUser();
            if (ch.length) { toast("Regeln geändert – gilt ab sofort."); audio.play("bell"); after(); }
          }, "btn")));
    }
    function overModal(box) {
      const w = G.players[G.winner];
      const order = G.players.map((p, i) => ({ p, i, v: E.vp(G, i, true) })).sort((a, c) => c.v - a.v);
      const maxR = Math.max(1, ...G.stats.rolls);
      mHead(box, "🏆 " + w.name + " gewinnt!", (w.bot ? "Diesmal hat der Bot die Nase vorn." : "Glückwunsch – " + E.vp(G, G.winner) + " Siegpunkte!") + " Möchtest du weiterspielen?");
      put(box, 
        h("table", { class: "is-result" },
          h("tr", null, h("th", null, ""), h("th", null, "Spieler"), h("th", null, "Punkte"), h("th", null, "🏠/🏙"), h("th", null, "🛣"), h("th", null, "⚔️"), h("th", null, "Siegpunktkarten")),
          order.map((o, k) => { const c2 = E.counts(G, o.i); return h("tr", null, h("td", null, String(k + 1) + "."), h("td", null, h("span", { class: "is-dot", style: { background: o.p.color } }), " " + o.p.name), h("td", null, h("b", null, String(o.v))),
            h("td", null, c2.settlements + "/" + c2.cities), h("td", null, String((G.roadLens && G.roadLens[o.i]) || 0)), h("td", null, String(o.p.knights)), h("td", null, String(o.p.dev.filter(d => d.t === "vp").length))); })),
        h("div", { class: "is-sub" }, "Würfelstatistik"),
        h("div", { class: "is-bars" }, [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(n => h("div", { class: "is-bar" }, h("i", { style: { height: Math.round(60 * G.stats.rolls[n] / maxR) + "px" } }), h("small", null, String(n)), h("span", null, String(G.stats.rolls[n]))))),
        h("div", { class: "is-row is-end is-wrap" },
          btn("Brett ansehen", () => { modalKey = "closed-over"; modalEl.hidden = true; modalEl.textContent = ""; }),
          btn("📊 Statistik", () => openStats()),
          btn("Zur Übersicht", () => show(lobby)),
          btn("Revanche", () => { if (!rec.last.map.startsWith("custom:")) newPreview(); startGame(); }),
          btn("Weiterspielen", () => { doAct({ type: "continue" }); }, "btn")));
    }

    if (window.__isDebug) window.__is = { get G() { return G; }, get vw() { return vw; }, b, E, act: a => doAct(a), rerender: () => render() };   // nur für Tests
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
