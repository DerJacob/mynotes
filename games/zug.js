// =====================================================================
// Zug um Zug Europa – Oberfläche: Übersicht, Regel-Editor und Spiel (Karte mit Zoom/Verschieben).
// Regeln und Bots: zug-engine.js · Daten: zug-data.js · Zeichnen: zug-draw.js · Töne: insel-audio.js
//
// Spielstand (verschlüsselt im Drive über ctx.save):
//   { played, wins, saved (laufendes Spiel), rulesets (eigene Regelwerke), last (Einstellungen) }
// =====================================================================
import * as E from "./zug-engine.js?v=7";
import * as U from "./stats-ui.js?v=1";
import { snapshot, pushHistory } from "./stats.js?v=1";
import * as D from "./zug-draw.js?v=4";
import { CARD_COLORS, COLOR_NAME, COLOR_HEX } from "./zug-maps.js?v=3";
import { createAudio } from "./insel-audio.js?v=4";
import { ruleKit, splitNote, botTag, tidyBot } from "./rules-edit.js?v=1";

const BOT_NAMES = ["Anna", "Bruno", "Clara", "Doris", "Emil", "Frieda"];
const SPEED = { fast: 320, normal: 850, slow: 1500 };
const SPEED_NAME = { fast: "Schnell", normal: "Normal", slow: "Gemütlich" };
const ALL_CARDS = [...CARD_COLORS, "loco"];
const clone = o => JSON.parse(JSON.stringify(o));
const uid = () => Math.random().toString(36).slice(2, 10);
let MAPC = E.getMap("europa");   // aktuelle Karte (Übersicht bzw. laufendes Spiel)
const cityN = id => E.placeName(MAPC, id);
const routeName = r => cityN(r.a) + " – " + cityN(r.b);
const tkName = t => E.ticketName(MAPC, t);
const tkLine = (t, color) => ({ a: t.a, b: t.b, alts: t.alts, color });
const M_short = c => E.placeName(MAPC, c);
const plural = (n, one, many) => n + " " + (n === 1 ? one : many);

function defaultCfg() {
  return {
    seats: [
      { name: "Du", type: "human", level: "normal", color: 1 },
      { name: "Anna", type: "bot", level: "normal", color: 0 },
      { name: "Bruno", type: "bot", level: "normal", color: 2 }
    ],
    map: "europa", rulesId: "original", rules: null, rulesMap: null, speed: "normal", startMode: "random", sound: true, vol: 0.6, anim: true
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
  if (!E.MAPS[out.last.map]) out.last.map = "europa";
  for (const s of out.last.seats) if (!(s.color >= 0 && s.color < E.PLAYER_COLORS.length)) s.color = 0;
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
  const wrap = h("div", { class: "is zg" });
  root.appendChild(wrap);

  const persist = () => ctx.save({ played: rec.played, wins: rec.wins, saved: rec.saved, rulesets: rec.rulesets, last: rec.last, history: rec.history });
  // ---------- Statistik ----------
  const STATS_D = { COLOR_NAME, CARD_HEX: COLOR_HEX };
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
  /** Wagenkarte als kleines Bild */
  function cardCv(c, w, hh, cls = "zg-cv") {
    const src = c ? D.cardImage(c, w, hh, dpr) : D.cardBack(w, hh, dpr);
    const cv = h("canvas", { class: cls, width: String(src.width), height: String(src.height) });
    cv.style.width = w + "px"; cv.style.height = hh + "px";
    cv.getContext("2d").drawImage(src, 0, 0);
    return cv;
  }
  /** Fahrgast-Figur als kleines Bild */
  function meepleCv(col, sz = 16) {
    const w = Math.round(sz * 0.8), hh = Math.round(sz * 1.05);
    const cv = h("canvas", { class: "zg-mpc", width: String(Math.round(w * dpr)), height: String(Math.round(hh * dpr)) });
    cv.style.width = w + "px"; cv.style.height = hh + "px";
    const g = cv.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    D.meepleArt(g, w / 2, sz * 0.52, sz * 0.42, E.PAX_HEX[col]);
    return cv;
  }
  function ticketCv(t, w, hh) {
    const src = D.ticketImage(MAPC, t, w, hh, dpr);
    const cv = h("canvas", { class: "zg-cv", width: String(src.width), height: String(src.height) });
    cv.style.width = w + "px"; cv.style.height = hh + "px";
    cv.getContext("2d").drawImage(src, 0, 0);
    return cv;
  }

  // -------------------------------------------------------------------
  // Regeln
  // -------------------------------------------------------------------
  const mapSets = () => rec.rulesets.filter(x => (x.map || "europa") === rec.last.map);
  function currentRules() {
    const c = rec.last;
    if (c.rulesId === "custom" && c.rules && (c.rulesMap || "europa") === c.map) return E.normalizeRules(c.rules);
    if (c.rulesId && c.rulesId.startsWith("saved:")) {
      const s = mapSets().find(x => "saved:" + x.id === c.rulesId);
      if (s) return E.normalizeRules(s.rules);
    }
    const p = E.RULE_PRESETS.find(x => x.id === c.rulesId) || E.RULE_PRESETS[0];
    return E.mapRules(c.map, p.rules);
  }
  /** Abweichungen für Bots im gewählten Regelwerk */
  function currentBot() {
    const c = rec.last;
    if (c.rulesId === "custom" && (c.rulesMap || "europa") === c.map) return clone(c.bot || {});
    if (c.rulesId && c.rulesId.startsWith("saved:")) { const s = mapSets().find(x => "saved:" + x.id === c.rulesId); if (s) return clone(s.bot || {}); }
    return {};
  }
  const has = (M, f) => M.routes.some(f);
  function rulesSummary(R, M = MAPC, bot) {
    const D0 = E.mapRules(M.id), out = [];
    out.push(R.trains + " Waggons");
    if (R.stations || D0.stations) out.push(R.stations ? plural(R.stations, "Bahnhof", "Bahnhöfe") + " (übrig je " + R.stationPts + " P.)" : "ohne Bahnhöfe");
    if (has(M, r => r.tunnel)) out.push(R.tunnels ? "Tunnel: " + R.tunnelReveal + " Karten aufdecken" : "Tunnel ohne Risiko");
    if (has(M, r => r.ferry)) out.push(R.ferries ? "Fähren brauchen Loks" : "Fähren ohne Loks");
    if (R.locoUse !== "all") out.push(R.locoUse === "tunnels" ? "Loks nur für Tunnel" : "Loks nur für Tunnel & Fähren");
    if (R.ticketMix && M.longTickets.length && R.ticketSet === "all") out.push("Start: " + (R.startLong + R.startShort) + " Ziele, kurz/lang frei gemischt, behalte ≥ " + R.startKeep);
    else out.push("Start: " + (R.startLong && M.longTickets.length ? R.startLong + " lange + " : "") + R.startShort + " Ziele, behalte ≥ " + R.startKeep);
    if (R.passengers && M.pax) out.push("Fahrgäste: Mehrheit " + R.paxFirst + " / zweiter Platz " + R.paxSecond);
    out.push(R.longest ? (M.id === "europa" ? "Europa-Express +" : "Längste Strecke +") + R.longest : "ohne Bonus für die längste Strecke");
    if (R.globetrotter) out.push("Globetrotter +" + R.globetrotter);
    if (R.grandTour) out.push("Große Rundreise (5–40)");
    if (R.doubleMin !== D0.doubleMin) out.push(R.doubleMin <= 2 ? "Mehrfachstrecken immer alle nutzbar" : "Mehrfachstrecken ab " + R.doubleMin + " Spielern");
    if (R.startCards !== D0.startCards) out.push(R.startCards + " Startkarten");
    if (R.colorCards !== D0.colorCards || R.locoCards !== D0.locoCards) out.push(R.colorCards + " Karten je Farbe, " + R.locoCards + " Loks");
    if (R.faceUp !== D0.faceUp) out.push(R.faceUp + " offene Karten");
    if (!R.locoFaceTwo) out.push("offene Lok zählt wie eine Karte");
    if (!R.threeLocos) out.push("drei offene Loks bleiben liegen");
    if (R.endTrains !== D0.endTrains) out.push("Schlussrunde ab ≤ " + R.endTrains + " Waggons");
    if (R.drawTickets !== D0.drawTickets || R.keepTickets !== D0.keepTickets) out.push("Ziele ziehen: " + R.drawTickets + ", behalte ≥ " + R.keepTickets);
    if (M.countries && Object.keys(M.countries).length) out.push("Länder-Ziele");
    if ([1, 2, 3, 4, 5, 6, 7, 8].some(n => R.routePts[n] !== D0.routePts[n])) out.push("eigene Streckenpunkte");
    const bt = botTag(bot); if (bt) out.push(bt);
    return out;
  }

  // ===================================================================
  // Übersicht
  // ===================================================================
  function lobby() {
    const c = rec.last;
    MAPC = E.getMap(c.map);
    const el = h("div", { class: "is-lobby" });
    el.appendChild(h("div", { class: "bw-herobox zg-herobox" }, heroBanner(), h("div", { class: "bw-herotitle" }, "Zug um Zug " + MAPC.name)));
    el.appendChild(h("div", { class: "is-hero" },
      h("p", { class: "is-lead" }, "Wagenkarten sammeln, Strecken bauen und geheime Ziele verbinden – auf vier Original-Karten (Europa, USA, Schweiz, Indien) und zwei eigenen Plänen für Deutschland und NRW, jeweils mit ihren eigenen Regeln. Gegen Bots oder zu mehreren an einem Gerät, mit eigenen Regeln."),
      h("div", { class: "is-stat" }, rec.played ? rec.wins + (rec.wins === 1 ? " Sieg" : " Siege") + " aus " + rec.played + (rec.played === 1 ? " Spiel" : " Spielen") : "Noch kein Spiel gespielt")));
    if (rec.saved) {
      const S = rec.saved;
      el.appendChild(h("section", { class: "is-card is-resume" },
        h("div", null, h("b", null, "Gespeichertes Spiel"), h("div", { class: "is-muted" },
          E.getMap(S.map).name + " · " + (S.phase === "setup" ? "Zielwahl" : "Zug " + S.turn) + " · " + S.players.map(p => p.name + " " + p.score).join(", "))),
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
        const sw = h("button", { class: "is-swatch", type: "button", title: "Farbe wechseln (" + E.PLAYER_COLORS[s.color].name + ")", style: { background: E.PLAYER_COLORS[s.color].c }, onclick: () => {
          for (let k = 1; k <= E.PLAYER_COLORS.length; k++) { const n = (s.color + k) % E.PLAYER_COLORS.length; if (!used.has(n)) { s.color = n; break; } }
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
      const [pmin, pmax] = MAPC.players;
      if (c.seats.length > pmax || c.seats.length < pmin) seatsEl.appendChild(h("div", { class: "is-warn" }, "Die Karte " + MAPC.name + " ist für " + pmin + "–" + pmax + " Spieler gedacht – mit " + c.seats.length + " wird es " + (c.seats.length > pmax ? "sehr eng." : "sehr weit.")));
      if (c.seats.length < 5) seatsEl.appendChild(btn("＋ Mitspieler", () => {
        const used = new Set(c.seats.map(x => x.color)), names = new Set(c.seats.map(x => x.name));
        c.seats.push({ name: BOT_NAMES.find(n => !names.has(n)) || "Bot", type: "bot", level: "normal", color: E.PLAYER_COLORS.findIndex((_, k) => !used.has(k)) });
        persist(); drawSeats(); drawRulesInfo();
      }, "btn subtle is-add"));
    };
    // Regeln
    const rulesInfo = h("div", { class: "is-rules-info" });
    const matBox = h("div"), howBox = h("div");
    const drawRulesInfo = () => {
      rulesInfo.textContent = "";
      const p = E.RULE_PRESETS.find(x => x.id === c.rulesId);
      if (p) rulesInfo.appendChild(h("div", { class: "is-muted" }, p.id === "original" ? "Die Original-Regeln der Karte " + MAPC.name + "." : p.desc));
      rulesInfo.appendChild(h("div", { class: "is-tags" }, rulesSummary(currentRules(), MAPC, currentBot()).map(t => h("span", { class: "is-tag" }, t))));
      matBox.textContent = ""; matBox.appendChild(material(currentRules()));
      howBox.textContent = ""; howBox.appendChild(howTo(currentRules()));
    };
    drawSeats();
    if (c.rulesId === "custom" && (c.rulesMap || "europa") !== c.map) c.rulesId = "original";
    if (c.rulesId.startsWith("saved:") && !mapSets().some(x => "saved:" + x.id === c.rulesId)) c.rulesId = "original";
    const rulesSel = h("select", { class: "is-input", onchange: e => { c.rulesId = e.target.value; persist(); drawRulesInfo(); } },
      h("optgroup", { label: "Vorlagen" }, E.RULE_PRESETS.map(p => h("option", { value: p.id, selected: c.rulesId === p.id }, p.id === "original" ? "Original (" + MAPC.name + ")" : p.name))),
      mapSets().length ? h("optgroup", { label: "Eigene Regelwerke" }, mapSets().map(s => h("option", { value: "saved:" + s.id, selected: c.rulesId === "saved:" + s.id }, s.name))) : null,
      c.rulesId === "custom" ? h("option", { value: "custom", selected: true }, "Angepasst (nicht gespeichert)") : null);
    // Kartenwahl
    const mapsEl = h("div", { class: "zg-maps" }, E.MAP_LIST.map(M => h("button", { type: "button", class: "zg-mapcard" + (M.id === c.map ? " on" : ""), onclick: () => {
      if (M.id === c.map) return;
      c.map = M.id; if (!c.rulesId.startsWith("saved:") && c.rulesId !== "custom") { /* Vorlage bleibt */ } else c.rulesId = "original";
      persist(); audio.unlock(); audio.play("whistle"); show(lobby);
    } }, mapThumb(M), h("span", { class: "zg-mapname" }, M.emoji + " " + M.name), h("small", null, M.players[0] + "–" + M.players[1] + " Spieler · " + M.cityIds.filter(id => !M.cities[id].exit).length + " Städte"))));
    drawRulesInfo();
    const speedSel = h("select", { class: "is-input", onchange: e => { c.speed = e.target.value; persist(); } },
      Object.entries(SPEED_NAME).map(([k, n]) => h("option", { value: k, selected: c.speed === k }, n)));
    el.appendChild(card("Spielplan", mapsEl, h("div", { class: "zg-mapdesc" }, h("b", null, MAPC.name + ": "), MAPC.desc, h("div", { class: "is-tags" }, MAPC.notes.map(t => h("span", { class: "is-tag" }, t))))));
    el.appendChild(h("div", { class: "is-cols" },
      card("Mitspieler", seatsEl,
        h("h3", { class: "is-card-h" }, "Regeln"),
        h("div", { class: "is-row" }, rulesSel, btn("Anpassen …", () => show(rulesEditor))),
        rulesInfo,
        h("div", { class: "is-row" }, h("label", { class: "is-inline" }, "Bot-Tempo ", speedSel)),
        btn("Spiel starten", () => startGame(), "btn is-start")),
      card("Spielmaterial", matBox)));
    el.appendChild(howBox);
    { const hc = U.historyCard(h, rec.history, e => showStats(e, wrap)); if (hc) el.appendChild(hc); }
    wrap.appendChild(el);
  }

  /** Titelbild: Bots spielen ein paar Runden, dann wird Mitteleuropa gezeichnet */
  function heroBanner() {
    const cv = h("canvas", { class: "bw-banner zg-banner", "aria-hidden": "true" });
    requestAnimationFrame(() => {
      if (!cv.isConnected) return;
      try {
        const M = MAPC, np = Math.min(4, M.players[1]);
        const B = E.newGame({ rules: E.mapRules(M.id), map: M.id, players: [0, 1, 2, 3].slice(0, np).map(i => ({ bot: true, name: "B" + i, color: E.PLAYER_COLORS[i].c })) });
        for (let i = 0; i < 400 && B.phase !== "over" && Object.keys(B.owner).length < M.routes.length / 3; i++) { const a = E.botAction(B); if (!a || E.act(B, a)) break; }
        B.fx = [];
        const w = cv.clientWidth || 600, hh = cv.clientHeight || 170;
        cv.width = Math.round(w * dpr); cv.height = Math.round(hh * dpr);
        const g = cv.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0);
        const z = Math.max(w / Math.min(26, M.W * 0.92), hh / 9);
        const focus = { europa: [15.5, 12.2], usa: [M.W * 0.55, M.H * 0.5], schweiz: [M.W * 0.5, M.H * 0.42], indien: [M.W * 0.5, M.H * 0.32], deutschland: [M.W * 0.42, M.H * 0.5], nrw: [M.W * 0.38, M.H * 0.52] }[M.id] || [M.W / 2, M.H / 2];
        D.drawMap(g, w, hh, { G: B, cam: { x: focus[0], y: focus[1], z }, t: 0 });
      } catch (e) { console.warn(e); }
    });
    return cv;
  }

  /** kleines Vorschaubild einer Karte (Landkarte und Strecken) */
  function mapThumb(M) {
    const w = 132, hh = 92;
    const cv = h("canvas", { class: "zg-thumb", width: String(Math.round(w * dpr)), height: String(Math.round(hh * dpr)) });
    cv.style.width = w + "px"; cv.style.height = hh + "px";
    const go = () => {
      if (!cv.isConnected) return;
      const g = cv.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const B = { map: M.id, owner: {}, stationAt: {}, players: [], rules: E.mapRules(M.id) };
      const cam = D.fitCam(M, w, hh, -0.4);
      D.drawMap(g, w, hh, { G: B, cam, t: 0, thumb: true });
    };
    setTimeout(() => requestAnimationFrame(go), 30 + E.MAP_LIST.indexOf(M) * 60);
    return cv;
  }
  function material(R) {
    const M = MAPC, ROUTES = M.routes, CITIES = M.cities;
    const tunnels = ROUTES.filter(r => r.tunnel).length, ferries = ROUTES.filter(r => r.ferry).length;
    const nCities = Object.values(CITIES).filter(c => !c.exit).length, nExits = Object.values(CITIES).filter(c => c.exit).length;
    const sample = [M.tickets[5], M.longTickets[0] || M.tickets.find(t => t.country) || M.tickets[M.tickets.length - 3]];
    return h("div", { class: "zg-mat" },
      h("div", { class: "zg-matcards" }, ALL_CARDS.map(c => h("div", { class: "zg-matc", title: COLOR_NAME[c] + " – " + D.WAGON_NAME[c === "loco" ? "loco" : D.WAGON_TYPE[c]] }, cardCv(c, 30, 45), h("small", null, "×" + (c === "loco" ? R.locoCards : R.colorCards))))),
      h("ul", { class: "zg-matlist" },
        h("li", null, h("b", null, String(R.trains)), " Waggons", R.stations ? [" und ", h("b", null, String(R.stations)), R.stations === 1 ? " Bahnhof" : " Bahnhöfe"] : null, " je Spieler"),
        h("li", null, h("b", null, String(ROUTES.length)), " Strecken zwischen ", h("b", null, String(nCities)), " Städten" + (nExits ? " und " + nExits + " Grenzpunkten" : "") + (tunnels || ferries ? " – davon " + [tunnels ? tunnels + " Tunnel" : "", ferries ? ferries + " Fähren" : ""].filter(Boolean).join(" und ") : "")),
        h("li", null, h("b", null, String(M.tickets.length)), R.ticketMix && M.longTickets.length ? " kurze Ziele" : " Zielkarten", M.longTickets.length && R.ticketSet === "all" ? [" und ", h("b", null, String(M.longTickets.length)), R.ticketMix ? " lange Ziele (frei mischbar)" : " lange Ziele (nur beim Start)"] : null,
          M.tickets.some(t => t.country) || M.longTickets.some(t => t.country) ? " – " + [...M.tickets, ...M.longTickets].filter(t => t.country).length + " davon ins Ausland" : null),
        R.passengers && M.pax ? h("li", null, h("b", null, "60"), " Fahrgäste in 6 Farben, verteilt auf ", h("b", null, String(Object.keys(M.pax).length)), " Städte") : null,
        h("li", null, "Punkte je Streckenlänge: ", [1, 2, 3, 4, 5, 6, 8].filter(n => n <= M.maxLen).map(n => n + "→" + R.routePts[n]).join(" · "))),
      h("div", { class: "zg-matt" }, sample.map(t => h("div", { class: "zg-mattk" }, ticketCv(t, 120, 84), h("small", null, tkName(t) + " · " + (t.country && t.min !== t.pts ? t.min + "–" + t.pts : t.pts))))));
  }

  function howTo(R) {
    const li = (...t) => h("li", null, ...t);
    return h("details", { class: "is-card is-howto" },
      h("summary", null, "So wird gespielt (Kurzregeln)"),
      h("ul", null,
        li(h("b", null, "Ziel: "), "Verbinde die Städte deiner geheimen Zielkarten mit eigenen Strecken. Erfüllte Ziele bringen ihre Punkte, unerfüllte kosten sie am Ende."),
        li(h("b", null, "Dein Zug – eine von vier Möglichkeiten: "), "zwei Wagenkarten ziehen, eine Strecke bauen, " + (R.stations ? "einen Bahnhof bauen " : "") + "oder neue Ziele ziehen."),
        li(h("b", null, "Karten ziehen: "), "zwei Karten offen oder verdeckt. " + (R.locoFaceTwo ? "Eine offene Lok zählt wie zwei Karten – und darf nicht die zweite Karte sein. " : "Offene Loks zählen wie jede andere Karte. ") +
          (R.locoUse === "all" ? "Loks sind Joker für jede Farbe." : R.locoUse === "tunnels" ? "Loks sind Joker – aber nur für Tunnel." : "Loks sind Joker – aber nur für Tunnel und Fähren.")),
        li(h("b", null, "Strecke bauen: "), "so viele Karten der Streckenfarbe abgeben, wie die Strecke lang ist (graue Strecken: eine beliebige Farbe). Punkte sofort: 1→" + R.routePts[1] + ", 2→" + R.routePts[2] + ", 3→" + R.routePts[3] + ", 4→" + R.routePts[4] + ", 6→" + R.routePts[6] + ", 8→" + R.routePts[8] + "."),
        MAPC.tickets.some(t => t.country) ? li(h("b", null, "Länder-Ziele: "), "Manche Ziele führen von einer Stadt (oder einem Land) in eines von mehreren Nachbarländern – zu einem beliebigen Grenzpunkt. Es zählt der höchste erreichte Wert; ist kein Land verbunden, kostet die Karte ihren kleinsten Wert.") : null,
        R.grandTour ? li(h("b", null, "Große Rundreise: "), "Sind die beiden Städte eines erfüllten Ziels durch zwei getrennte Wege deiner Züge verbunden (sie dürfen sich kreuzen, aber keine Strecke teilen), zählt es als Rundreise: 1 → 5, 2 → 10, 3 → 20, 4 → 30, ab 5 → 40 Punkte.") : null,
        R.globetrotter ? li(h("b", null, "Globetrotter: "), "Wer die meisten Ziele erfüllt, bekommt " + R.globetrotter + " Punkte (bei Gleichstand alle).") : null,
        R.tunnels && MAPC.routes.some(r => r.tunnel) ? li(h("b", null, "Tunnel (gestrichelt): "), "Nach dem Ansagen werden " + R.tunnelReveal + " Karten aufgedeckt. Jede, die deiner Farbe entspricht oder eine Lok ist, musst du zusätzlich zahlen – oder du verzichtest und behältst deine Karten.") : null,
        R.ferries && MAPC.routes.some(r => r.ferry) ? li(h("b", null, "Fähren (Lok-Symbol): "), "Für jedes Lok-Symbol musst du eine Lok einsetzen.") : null,
        R.stations ? li(h("b", null, "Bahnhöfe: "), "Ein Bahnhof in einer Stadt erlaubt dir am Ende, eine fremde Strecke dorthin für deine Ziele mitzunutzen. Der erste kostet 1 Karte, der zweite 2, der dritte 3. Jeder nicht gebaute Bahnhof bringt " + R.stationPts + " Punkte.") : null,
        R.ticketMix && MAPC.longTickets.length && R.ticketSet === "all" ? li(h("b", null, "Kurze und lange Ziele: "), "Es gibt zwei Stapel – kurze (4–11 Punkte) und lange (ab 12). Wer Ziele zieht, sagt vorher an, wie viele von welchem Stapel er nimmt: zum Start " + (R.startLong + R.startShort) + " (behalte ≥ " + R.startKeep + "), später " + R.drawTickets + " (behalte ≥ " + R.keepTickets + "). Abgeworfene kommen unter ihren Stapel.") : null,
        R.passengers && MAPC.pax ? li(h("b", null, "Fahrgäste: "), "Zu Beginn stehen 60 Fahrgäste in 6 Farben in den Städten. Wer eine Strecke baut, nimmt aus beiden Städten je einen (sofern noch welche da sind) und sucht die Farbe aus. Am Ende bekommt in jeder Farbe, wer die meisten hat, " + R.paxFirst + " Punkte, der Zweite " + R.paxSecond + ". Bei Gleichstand um Platz 1 bekommen alle Gleichen " + R.paxFirst + " und es gibt keinen zweiten Platz.") : null,
        li(h("b", null, MAPC.routes.some(r => r.lane === 2) ? "Doppel- und Dreifachstrecken: " : "Doppelstrecken: "), "Mit weniger als " + R.doubleMin + " Spielern ist nur ein Gleis nutzbar. Mehrere Gleise derselben Verbindung darf nie derselbe Spieler bauen."),
        li(h("b", null, "Spielende: "), "Hat jemand höchstens " + R.endTrains + " Waggons übrig, hat jeder (auch er) noch einen letzten Zug." + (R.longest ? " Die längste durchgehende Strecke bringt " + (MAPC.id === "europa" ? "den Europa-Express" : "einen Bonus") + " (+" + R.longest + ")." : "")),
        li(h("b", null, "Bedienung: "), "Strecke antippen → Bezahlung wählen → bestätigen. Stadt antippen → Bahnhof. Mausrad oder zwei Finger = zoomen, ziehen = verschieben, Enter = bestätigen, Esc = abbrechen.")),
      h("div", { class: "is-muted is-small" }, "Fan-Nachbau für den privaten Gebrauch, angelehnt an „Zug um Zug“ von Alan R. Moon (Days of Wonder). " +
        (MAPC.id === "europa" ? "Streckenfarben nach bestem Wissen nachgebaut." : MAPC.own ? "Eigener Spielplan: Städte an ihren echten Orten, Strecken und Ziele selbst entworfen" + (MAPC.id === "deutschland" ? "; Regeln (Fahrgäste, kurze und lange Ziele, Globetrotter) wie bei „Zug um Zug Deutschland“." : ".") : "Städte, Strecken und Ziele nach den Spielplan-Daten des Projekts martian-a/greenwood; Landkarte vereinfacht.")));
  }

  function startGame() {
    const c = rec.last;
    if (rec.saved && rec.saved.phase !== "over" && !confirm("Dein gespeichertes Spiel wird dabei ersetzt. Trotzdem ein neues Spiel starten?")) return;
    const R = currentRules();
    const players = c.seats.map((s, i) => ({ name: (s.name || "").trim() || (s.type === "bot" ? BOT_NAMES[i] : "Spieler " + (i + 1)), color: E.PLAYER_COLORS[s.color].c, bot: s.type === "bot", level: s.level }));
    G = E.newGame({ rules: R, bot: currentBot(), players, map: c.map, start: c.startMode === "first" ? 0 : null });
    rec.saved = G; persist();
    show(gameScreen);
  }

  // ===================================================================
  // Regel-Editor
  // ===================================================================
  /** Abschnitte des Regel-Editors (Lobby und im Spiel); M = Karte */
  function ruleSections(K, draft, M) {
    const { num, chk, sel, sec, custom } = K;
    const ptsGrid = (get, set, dis) => h("div", { class: "zg-ptsgrid" }, [1, 2, 3, 4, 5, 6, 7, 8].map(n => h("label", { class: "zg-ptsf" },
      h("span", null, n + (n === 1 ? " Waggon" : " Waggons")),
      h("input", { class: "is-input is-num", type: "number", min: "0", max: "60", value: String(get()[n]), disabled: dis, onchange: e => { const v = Math.max(0, Math.min(60, Math.round(+e.target.value || 0))); e.target.value = v; set({ ...get(), [n]: v }); } }))));
    const ptsField = custom("Punkte je Streckenlänge", "routePts", ptsGrid);
    const setPts = f => { draft.routePts = Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8].map(n => [n, f(n)])); ptsField.redraw(); };
    return [
      sec("Waggons & Bahnhöfe",
        num("Waggons je Spieler", "trains", 10, 80),
        num("Bahnhöfe je Spieler", "stations", 0, 6, "0 = ohne Bahnhöfe"),
        num("Punkte je übrigem Bahnhof", "stationPts", 0, 20),
        num("Schlussrunde ab", "endTrains", 0, 10, "höchstens so viele Waggons übrig")),
      sec("Wagenkarten",
        num("Startkarten", "startCards", 0, 10),
        num("Karten je Farbe", "colorCards", 4, 30),
        num("Loks im Stapel", "locoCards", 0, 40),
        num("Offene Karten", "faceUp", 3, 7),
        chk("Offene Lok zählt wie zwei Karten", "locoFaceTwo"),
        chk("Drei offene Loks: Auslage neu", "threeLocos")),
      sec("Ziele",
        num("Lange Ziele beim Start", "startLong", 0, 3),
        num("Normale Ziele beim Start", "startShort", 0, 8),
        num("Beim Start mindestens behalten", "startKeep", 0, 11),
        num("Neue Ziele ziehen", "drawTickets", 1, 6, "Karten je Zug"),
        num("Davon mindestens behalten", "keepTickets", 1, 6),
        sel("Lange Ziele", "ticketSet", [["all", "mit langen Zielen"], ["short", "ohne lange Ziele"]]),
        chk("Kurz und lang frei mischen", "ticketMix", "Mischung beim Ziehen ansagen, beide Stapel bleiben im Spiel"),
        num(M.id === "europa" ? "Europa-Express" : "Längste Strecke", "longest", 0, 50, "Punkte für die längste Strecke")),
      sec("Strecken",
        chk("Tunnel mit Risiko", "tunnels", "Karten aufdecken, evtl. nachzahlen"),
        num("Aufgedeckte Karten am Tunnel", "tunnelReveal", 1, 5),
        chk("Fähren brauchen Loks", "ferries"),
        sel("Loks als Joker", "locoUse", [["all", "überall"], ["tunnels", "nur für Tunnel"], ["tunnelsFerries", "nur für Tunnel und Fähren"]]),
        num("Alle Gleise einer Mehrfachstrecke ab", "doubleMin", 2, 6, "Spielern")),
      sec("Boni",
        num("Globetrotter", "globetrotter", 0, 50, "Punkte für die meisten erfüllten Ziele (0 = aus)"),
        chk("Große Rundreise", "grandTour", "zwei getrennte Wege je Ziel: 5–40 Punkte"),
        sel("Zurückgegebene Startziele", "startReturn", [["bottom", "unter den Stapel"], ["box", "aus dem Spiel"]]),
        M.pax ? chk("Fahrgäste", "passengers", "aus beiden Städten je einen nehmen, Mehrheiten werten") : null,
        M.pax ? num("Fahrgäste: meiste", "paxFirst", 0, 60, "Punkte je Farbe") : null,
        M.pax ? num("Fahrgäste: zweitmeiste", "paxSecond", 0, 60, "Punkte je Farbe") : null),
      h("section", { class: "is-card is-rsec wide" }, h("h3", { class: "is-card-h" }, "Punkte je Streckenlänge"), ptsField,
        K.isLocked("routePts") ? null : h("div", { class: "is-row is-wrap" },
          btn("Original", () => setPts(n => E.mapRules(M.id).routePts[n]), "btn subtle sm"),
          btn("Linear (1 je Waggon)", () => setPts(n => n), "btn subtle sm"),
          btn("Lange Strecken stärker", () => setPts(n => Math.round(n * n / 2 + 0.5)), "btn subtle sm")))
    ];
  }
  function rulesEditor() {
    const c = rec.last;
    const draft = clone(currentRules()), bot = currentBot();
    const editing = c.rulesId.startsWith("saved:") ? mapSets().find(x => "saved:" + x.id === c.rulesId) : null;
    let name = editing ? editing.name : "Meine Regeln";
    const K = ruleKit(h, { draft, bot, split: E.SPLIT_RULES });
    const out = () => { const r = E.normalizeRules(draft); return { rules: r, bot: tidyBot(r, bot) }; };
    const el = h("div", { class: "is-redit" },
      h("div", { class: "is-head" }, btn("← Zurück", () => show(lobby)), h("div", { class: "is-title sm" }, "Regeln anpassen · " + MAPC.name)),
      splitNote(h),
      h("div", { class: "is-rgrid" }, ruleSections(K, draft, MAPC)),
      h("div", { class: "is-card is-rfoot" },
        h("label", { class: "is-inline" }, "Name ", h("input", { class: "is-input", value: name, maxlength: "30", oninput: e => { name = e.target.value; } })),
        h("div", { class: "is-row is-wrap" },
          editing ? btn("Löschen", () => { if (!confirm("Regelwerk „" + editing.name + "“ löschen?")) return; rec.rulesets = rec.rulesets.filter(x => x !== editing); c.rulesId = "original"; persist(); show(lobby); }) : null,
          btn("Nur für dieses Mal", () => { const o = out(); c.rulesId = "custom"; c.rules = o.rules; c.bot = o.bot; c.rulesMap = c.map; persist(); show(lobby); }),
          editing ? btn("Änderungen speichern", () => { const o = out(); editing.name = name.trim() || editing.name; editing.rules = o.rules; editing.bot = o.bot; editing.t = Date.now(); persist(); show(lobby); }, "btn") : null,
          btn(editing ? "Als neues speichern" : "Speichern", () => {
            const id = uid(), o = out();
            rec.rulesets.push({ id, name: name.trim() || "Meine Regeln", map: c.map, rules: o.rules, bot: o.bot, t: Date.now() });
            c.rulesId = "saved:" + id; persist(); show(lobby);
          }, editing ? "btn ghost" : "btn"))));
    wrap.appendChild(el);
  }

  // ===================================================================
  // Spiel
  // ===================================================================
  function gameScreen() {
    const cfg = rec.last;
    MAPC = E.getMap(G.map);
    let cam = null, camTarget = null, fitZ = 0, raf = 0, dirty = true, botTimer = null, toastTimer = null, revealTimer = null;
    let sel = null, tunLocos = null, askTickets = false, mixLong = 0, pick = new Set(), hoverRoute = null, hoverCity = null, hoverTk = null, showTk = false;
    let modalKey = null, userModal = null, countedOver = G.phase === "over", overAt = 0, overView = null;
    let revealed = -1, seenLog = G.log.length, faceFresh = new Set();
    const anim = { now: 0, routes: {}, stations: {}, floats: [], until: 0 };
    const animOn = () => cfg.anim !== false;

    const canvas = h("canvas", { class: "bw-canvas" });
    const banner = h("div", { class: "is-banner" });
    const toastEl = h("div", { class: "is-toast", hidden: true });
    const tipEl = h("div", { class: "zg-tip", hidden: true });
    const revealEl = h("div", { class: "zg-reveal", hidden: true });
    const sheetEl = h("div", { class: "zg-sheet", hidden: true });
    const modalEl = h("div", { class: "is-modal", hidden: true });
    const zoomEl = h("div", { class: "bw-zoom" },
      btn("＋", () => zoomBy(1.3), "bw-zb", { title: "Hineinzoomen" }),
      btn("－", () => zoomBy(1 / 1.3), "bw-zb", { title: "Herauszoomen" }),
      btn("⌖", () => { camTarget = D.fitCam(MAPC, boardEl.clientWidth, boardEl.clientHeight); fitZ = camTarget.z; }, "bw-zb", { title: "Ganze Karte" }));
    const boardEl = h("div", { class: "is-board bw-board zg-board", vars: { "--zg-ar": MAPC.W + " / " + MAPC.H } }, canvas, banner, zoomEl, tipEl, revealEl, sheetEl, toastEl, modalEl);
    const playersEl = h("div", { class: "is-players" });
    const marketEl = h("div", { class: "is-hand zg-market" });
    const actionsEl = h("div", { class: "is-actions" });
    const handEl = h("div", { class: "is-hand zg-handbox" });
    const logEl = h("div", { class: "is-log" });
    const side = h("div", { class: "is-side zg-side" }, playersEl, actionsEl, marketEl, handEl, h("details", { class: "is-logwrap zg-logwrap", open: true }, h("summary", null, "Verlauf"), logEl));
    // Am Handy steht die Leiste (Ziele, Tunnel, Fahrgäste) unter dem Brett statt darauf – sonst verdeckt sie die Karte und muss gescrollt werden
    const narrowMQ = window.matchMedia ? matchMedia("(max-width: 560px)") : null;
    const narrow = () => !!(narrowMQ && narrowMQ.matches);
    function placeSheet() {
      const out = narrow();
      sheetEl.classList.toggle("out", out);
      if (out && sheetEl.parentNode !== side) side.insertBefore(sheetEl, side.firstChild);
      else if (!out && sheetEl.parentNode !== boardEl) boardEl.insertBefore(sheetEl, toastEl);
    }
    placeSheet();
    if (narrowMQ && narrowMQ.addEventListener) {
      const onNarrow = () => { placeSheet(); if (G) render(); };
      narrowMQ.addEventListener("change", onNarrow);
      cleanups.push(() => narrowMQ.removeEventListener("change", onNarrow));
    }
    let tunnelShown = null;   // welcher Tunnel in der Leiste schon aufgedeckt wurde (Animation nur einmal)
    const soundBtn = btn("", () => { cfg.sound = cfg.sound === false; cfgSound(); syncSoundBtn(); persist(); audio.unlock(); audio.play("click"); }, "btn ghost sm", { title: "Ton an/aus" });
    const syncSoundBtn = () => { soundBtn.textContent = cfg.sound === false ? "🔇" : "🔊"; };
    syncSoundBtn();
    const fullBtn = btn("⛶ Vollbild", () => toggleFull(), "btn ghost sm");
    const top = h("div", { class: "is-gtop" },
      btn("← Übersicht", () => show(lobby), "btn ghost sm"),
      h("div", { class: "is-gname" }, "Zug um Zug " + MAPC.name),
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

    // ---------- wer ist dran, wer darf was sehen ----------
    const who = () => (G.who != null ? G.who : G.cur);
    const humans = () => G.players.filter(p => !p.bot).length;
    function viewer() {
      if (G.phase === "over") return null;
      if (humans() <= 1) { const i = G.players.findIndex(p => !p.bot); return i < 0 ? null : i; }
      return G.players[who()].bot ? null : who();
    }
    const shown = () => { const v = viewer(); return v != null && (humans() <= 1 || revealed === v) ? v : null; };
    const needHandover = () => G.phase !== "over" && humans() > 1 && viewer() != null && revealed !== viewer();
    const humanTurn = () => G.phase !== "over" && !G.players[who()].bot && shown() === who();
    const canDraw = () => humanTurn() && (G.phase === "turn" || G.phase === "draw");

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
    const bw = () => boardEl.clientWidth, bh = () => boardEl.clientHeight;
    function zoomBy(f, px, py) {
      const w = bw(), hh = bh();
      if (px == null) { px = w / 2; py = hh / 2; }
      const [wx, wy] = D.toWorld(cam, w, hh, px, py);
      cam.z *= f; D.clampCam(MAPC, cam, w, hh);
      const [nx, ny] = D.toWorld(cam, w, hh, px, py);
      cam.x += wx - nx; cam.y += wy - ny; D.clampCam(MAPC, cam, w, hh);
      camTarget = null; dirty = true;
    }
    canvas.addEventListener("wheel", e => { e.preventDefault(); const r = canvas.getBoundingClientRect(); zoomBy(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
    const ptrs = new Map();
    let drag = null, pinch = null, lastPtrType = "mouse";
    const pos = e => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    canvas.addEventListener("contextmenu", e => e.preventDefault());
    canvas.addEventListener("pointerdown", e => {
      if (e.button === 2) return;
      lastPtrType = e.pointerType || "mouse";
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
        if (drag.moved) { cam.x -= (p[0] - drag.last[0]) / cam.z; cam.y -= (p[1] - drag.last[1]) / cam.z; D.clampCam(MAPC, cam, bw(), bh()); camTarget = null; dirty = true; canvas.style.cursor = "grabbing"; tipEl.hidden = true; }
        drag.last = p;
        if (drag.moved) return;
      }
      if ((e.pointerType || "mouse") === "mouse") hoverAt(p);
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
    canvas.addEventListener("pointerleave", () => { if (!drag) { hoverRoute = null; hoverCity = null; tipEl.hidden = true; dirty = true; } });

    /** Was liegt unter dem Zeiger? Städte nur im Kern, sonst Strecken (Toleranz in Bildpunkten) */
    function hitAt(p) {
      const [wx, wy] = D.toWorld(cam, bw(), bh(), p[0], p[1]);
      const touch = lastPtrType !== "mouse";
      const core = D.cityAt(MAPC, wx, wy, 0.34);
      if (core) return { city: core.id };
      const r = D.routeAt(MAPC, wx, wy, Math.max(0.06, (touch ? 9 : 4) / cam.z));
      if (r) return { route: r.id };
      const near = D.cityAt(MAPC, wx, wy, Math.max(0.45, (touch ? 16 : 9) / cam.z));
      return near ? { city: near.id } : null;
    }
    function routeInfo(r) {
      const o = G.owner[r.id];
      return routeName(r) + " · " + plural(r.len, "Waggon", "Waggons") + " · " + COLOR_NAME[r.color] + " · +" + E.routePoints(G, r) +
        (r.tunnel && G.rules.tunnels ? " · Tunnel" : "") + (r.ferry && G.rules.ferries ? " · Fähre (" + plural(r.ferry, "Lok", "Loks") + ")" : "") +
        (o != null ? " · gehört " + G.players[o].name : "");
    }
    function cityInfo(id) {
      if (MAPC.cities[id].exit) return cityN(id) + " · Grenzpunkt für Länder-Ziele";
      const s = G.stationAt[id];
      return cityN(id) + (s != null ? " · Bahnhof von " + G.players[s].name : "");
    }
    function hoverAt(p) {
      const hit = hitAt(p);
      const nr = hit && hit.route || null, nc = hit && hit.city || null;
      if (nr !== hoverRoute || nc !== hoverCity) { hoverRoute = nr; hoverCity = nc; dirty = true; }
      if (!hit) { tipEl.hidden = true; canvas.style.cursor = ""; return; }
      tipEl.textContent = hit.route ? routeInfo(MAPC.routeById[hit.route]) : cityInfo(hit.city);
      tipEl.hidden = false;
      const w = bw();
      tipEl.style.left = Math.min(w - tipEl.offsetWidth - 8, p[0] + 14) + "px";
      tipEl.style.top = Math.max(6, p[1] - 34) + "px";
      canvas.style.cursor = humanTurn() && G.phase === "turn" ? "pointer" : "";
    }
    function clickAt(p) {
      audio.unlock();
      const hit = hitAt(p);
      if (!hit) { if (sel) { sel = null; render(); } return; }
      if (!humanTurn() || G.phase !== "turn") {
        toast(hit.route ? routeInfo(MAPC.routeById[hit.route]) : cityInfo(hit.city));
        return;
      }
      if (hit.route) selectRoute(hit.route); else selectCity(hit.city);
    }

    // ---------- Auswahl & Bezahlung ----------
    function routeChoices(r) {
      const opts = E.payOptions(G, G.cur, r), m = new Map();
      let loco = false;
      for (const o of opts) { if (o.n === 0) { loco = true; continue; } if (!m.has(o.color)) m.set(o.color, []); m.get(o.color).push(o.locos); }
      return { list: [...m.entries()].map(([c, ls]) => ({ c, min: Math.min(...ls), max: Math.max(...ls) })), loco, total: r.len };
    }
    function stationChoices() {
      const P = G.players[G.cur], cost = E.stationCost(G, G.cur), hd = P.hand, list = [];
      for (const c of CARD_COLORS) { if (!hd[c]) continue; const min = Math.max(0, cost - hd[c]), max = Math.min(hd.loco, cost - 1); if (min <= max) list.push({ c, min, max }); }
      return { list, loco: hd.loco >= cost, total: cost };
    }
    const choices = () => !sel ? null : sel.kind === "route" ? routeChoices(MAPC.routeById[sel.id]) : stationChoices();
    function defaultPick(ch, best) {
      if (best) return best.n === 0 ? { color: "loco", locos: ch.total } : { color: best.color, locos: best.locos };
      const hd = G.players[G.cur].hand;
      const l = ch.list.slice().sort((a, b) => a.min - b.min || hd[b.c] - hd[a.c])[0];
      if (l) return { color: l.c, locos: l.min };
      if (ch.loco) return { color: "loco", locos: ch.total };
      return { color: null, locos: 0 };
    }
    /** aktuelle Bezahlung {color, n, locos} oder null */
    function payNow() {
      if (!sel) return null;
      const ch = choices();
      if (sel.color === "loco") return ch.loco ? { color: null, n: 0, locos: ch.total } : null;
      const o = ch.list.find(x => x.c === sel.color);
      if (!o || sel.locos < o.min || sel.locos > o.max) return null;
      return { color: sel.color, n: ch.total - sel.locos, locos: sel.locos };
    }
    function selectRoute(id) {
      const r = MAPC.routeById[id];
      if (sel && sel.kind === "route" && sel.id === id) { if (payNow()) confirmSel(); return; }
      if (G.owner[id] != null) { toast(routeName(r) + " gehört schon " + G.players[G.owner[id]].name + "."); return; }
      const blk = E.routeBlocked(G, G.cur, r);
      if (blk) { toast(blk); audio.play("error"); return; }
      askTickets = false;
      sel = { kind: "route", id, color: null, locos: 0 };
      Object.assign(sel, defaultPick(routeChoices(r), E.bestPay(G, G.cur, r)));
      audio.play("click"); render();
    }
    function selectCity(id) {
      const P = G.players[G.cur];
      if (sel && sel.kind === "station" && sel.city === id) { if (payNow()) confirmSel(); return; }
      if (!E.rulesOf(G, who()).stations || MAPC.cities[id].exit) { toast(cityInfo(id)); return; }
      if (G.stationAt[id] != null) { toast("In " + cityN(id) + " steht schon ein Bahnhof (" + G.players[G.stationAt[id]].name + ")."); return; }
      if (P.stations <= 0) { toast("Du hast keine Bahnhöfe mehr."); return; }
      askTickets = false;
      sel = { kind: "station", city: id, color: null, locos: 0 };
      Object.assign(sel, defaultPick(stationChoices(), null));
      audio.play("click"); render();
    }
    function confirmSel() {
      const pay = payNow();
      if (!sel || !pay) return;
      const color = pay.color || CARD_COLORS[0];
      if (sel.kind === "route") humanAct({ type: "claim", route: sel.id, color, locos: pay.locos });
      else humanAct({ type: "station", city: sel.city, color, locos: pay.locos });
    }
    function cancelSel() { sel = null; askTickets = false; render(); }

    // ---------- Aktionen ----------
    function humanAct(a) {
      const err = E.act(G, a);
      if (err) { toast(err); audio.play("error"); return false; }
      after();
      return true;
    }
    function after() {
      if (G.phase === "over" && !countedOver) {
        countedOver = true; rec.played++;
        if (G.winners.some(i => !G.players[i].bot)) rec.wins++;
        rec.saved = null; rec.history = pushHistory(rec.history, statsView(G)); overAt = performance.now() + 1700;
        setTimeout(() => { if (!destroyed) syncModal(); }, 1750);
      } else if (G.phase !== "over") rec.saved = G;
      persist();
      sel = null; tunLocos = null; askTickets = false; pick = new Set(); hoverTk = null;
      const list = (G.fx || []).slice();
      faceFresh = new Set();
      if (list.some(e => e.k === "facereset")) G.face.forEach((_, i) => faceFresh.add(i));
      else { const n = list.filter(e => e.k === "draw" && e.from === "face").length; for (let i = 0; i < n; i++) faceFresh.add(G.face.length - 1 - i); }
      render();
      processFx(list);
      scheduleBots();
    }

    // ---------- Bots ----------
    function scheduleBots() {
      if (botTimer || destroyed || G.phase === "over" || !G.players[who()].bot) return;
      const base = SPEED[cfg.speed] || 850;
      const delay = G.phase === "draw" || G.phase === "pax" ? Math.round(base * 0.6) : G.phase === "tunnel" ? base + 1400 : G.phase === "setup" || G.phase === "tickets" ? Math.round(base * 0.9) : base;
      botTimer = setTimeout(() => {
        botTimer = null;
        if (destroyed || !canvas.isConnected || G.phase === "over" || !G.players[who()].bot) return;
        if (ctx.blocked() || statsOpen) { botTimer = setTimeout(() => { botTimer = null; scheduleBots(); }, 400); return; }
        const a = E.botAction(G);
        let err = a ? E.act(G, a) : "keine Aktion";
        if (err && G.phase !== "over") { console.warn("Bot-Fehler", a, err); err = E.act(G, { type: G.phase === "tunnel" ? "tunnel" : "pass" }); }
        if (err) { toast("Bot hängt: " + err); return; }
        after();
      }, delay);
    }
    cleanups.push(() => { clearTimeout(botTimer); botTimer = null; });

    // ---------- Animationen & Töne ----------
    const center = el => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
    function worldClient(x, y) { const r = canvas.getBoundingClientRect(); const [sx, sy] = D.toScreen(cam, bw(), bh(), x, y); return [r.left + sx, r.top + sy]; }
    const plEl = p => playersEl.querySelector('[data-p="' + p + '"]');
    function bump(el) { if (!el) return; el.classList.remove("is-bump"); void el.offsetWidth; el.classList.add("is-bump"); }
    function routeMid(r) { const s = D.routeSlots(MAPC, r), m = s[Math.floor(s.length / 2)]; return [m.x, m.y]; }
    function flyText(from, p, text, delay) {
      if (!animOn()) { setTimeout(() => bump(plEl(p)), delay); return; }
      const el = plEl(p), to = el ? center(el) : from;
      const chip = h("div", { class: "is-flychip bw-pts zg-ptschip", style: { left: from[0] + "px", top: from[1] + "px", background: G.players[p].color } }, text);
      flyEl.appendChild(chip);
      const dx = to[0] - from[0], dy = to[1] - from[1];
      const a = chip.animate([
        { transform: "translate(-50%,-50%) scale(.4)", opacity: 0 },
        { transform: "translate(-50%,-50%) scale(1.2)", opacity: 1, offset: 0.18 },
        { transform: "translate(-50%,-50%) scale(1)", opacity: 1, offset: 0.45 },
        { transform: "translate(calc(-50% + " + dx + "px), calc(-50% + " + dy + "px)) scale(.7)", opacity: 0.9 }
      ], { duration: 1300, delay, easing: "ease-in-out", fill: "both" });
      a.onfinish = () => { chip.remove(); bump(plEl(p)); audio.play("soft"); };
    }
    /** Wagenkarte fliegt von der Auslage/dem Stapel auf die Hand oder zum Spieler */
    function flyCard(fromEl, toEl, color, delay) {
      if (!animOn() || !fromEl || !toEl) { bump(toEl); return; }
      const [fx, fy] = center(fromEl), [tx, ty] = center(toEl);
      const el = h("div", { class: "zg-flycard", style: { left: fx + "px", top: fy + "px" } }, cardCv(color, 48, 72));
      flyEl.appendChild(el);
      const a = el.animate([
        { transform: "translate(-50%,-50%) scale(1) rotate(0deg)", opacity: 1 },
        { transform: "translate(calc(-50% + " + (tx - fx) * 0.5 + "px), calc(-50% + " + ((ty - fy) * 0.5 - 30) + "px)) scale(1.1) rotate(-8deg)", opacity: 1, offset: 0.45 },
        { transform: "translate(calc(-50% + " + (tx - fx) + "px), calc(-50% + " + (ty - fy) + "px)) scale(.5) rotate(0deg)", opacity: 0.4 }
      ], { duration: 650, delay, easing: "ease-in-out", fill: "both" });
      a.onfinish = () => { el.remove(); bump(toEl); };
    }
    function showReveal(e) {
      const r = MAPC.routeById[e.route], T = G.tunnel;
      if (G.phase === "tunnel" && T && T.route === e.route && !G.players[G.cur].bot) return;   // die Leiste zeigt die Karten
      const hitC = T && T.route === e.route ? T.pay.color : null, payN = T && T.route === e.route ? T.pay.n : 0;
      revealEl.textContent = "";
      put(revealEl,
        h("div", { class: "zg-rh" }, "⛰️ Tunnel " + routeName(r)),
        h("div", { class: "zg-rcards" }, e.reveal.map((c, k) => {
          const hit = c === "loco" || (hitC && c === hitC && payN > 0);
          const el = h("div", { class: "zg-rc" + (hit && e.extra ? " hit" : "") }, cardCv(c, 44, 66));
          el.style.animationDelay = (k * 0.28) + "s";
          return el;
        })),
        h("div", { class: "zg-rt" }, e.extra ? "+" + plural(e.extra, "Karte", "Karten") + " nötig" : "Kein Aufschlag – der Tunnel wird gebaut!"));
      revealEl.hidden = false;
      revealEl.classList.remove("in"); void revealEl.offsetWidth; revealEl.classList.add("in");
      clearTimeout(revealTimer);
      revealTimer = setTimeout(() => { revealEl.hidden = true; }, e.extra ? 2600 : 2400);
    }
    cleanups.push(() => clearTimeout(revealTimer));
    function processFx(list) {
      const now = performance.now();
      let d = 0;
      const v = shown();
      for (const e of list) {
        switch (e.k) {
          case "turn":
            if (!G.players[e.p].bot && G.players.some(x => x.bot)) setTimeout(() => audio.play("turn"), 250);
            if (!G.players[e.p].bot && humans() > 1) toast(G.players[e.p].name + " ist dran.");
            break;
          case "draw": {
            audio.play("draw");
            const src = e.from === "face" ? marketEl.querySelector('[data-i="' + e.i + '"]') : marketEl.querySelector(".zg-deck");
            const dst = e.p === v ? handEl.querySelector('[data-c="' + e.c + '"]') : plEl(e.p);
            flyCard(src, dst, e.from === "face" || e.p === v ? e.c : null, 0);
            break;
          }
          case "shuffle": toast("Der Ablagestapel wird neu gemischt."); audio.play("shuffle"); break;
          case "facereset": toast("Drei Loks offen – die Auslage wird neu gelegt."); setTimeout(() => audio.play("shuffle"), 200); break;
          case "claim": {
            const r = MAPC.routeById[e.route];
            const t0 = now + d;
            anim.routes[e.route] = t0;
            if (animOn()) for (let k = 0; k < r.len; k++) setTimeout(() => audio.play("chug"), d + k * 110 + 60);
            else audio.play("chug");
            const [mx, my] = routeMid(r);
            anim.floats.push({ x: mx, y: my - 0.3, text: "+" + e.pts, color: G.players[e.p].color, t0: t0 + r.len * 110 });
            flyText(worldClient(mx, my), e.p, "+" + e.pts, d + r.len * 110 + 400);
            if (r.len >= 6) setTimeout(() => audio.play("whistle"), d + r.len * 110);
            d += r.len * 110;
            break;
          }
          case "tunnel": showReveal(e); audio.play("rumble"); if (e.extra) setTimeout(() => audio.play("error"), 900); d += 900; break;
          case "tunnelno": toast(G.players[e.p].name + " verzichtet auf den Tunnel " + routeName(MAPC.routeById[e.route]) + "."); audio.play("discard"); break;
          case "station": {
            anim.stations[e.city] = now;
            audio.play("settlement");
            const c = MAPC.cities[e.city];
            flyText(worldClient(c.x, c.y), e.p, "🏠", 300);
            break;
          }
          case "pax": {
            const c = MAPC.cities[e.city];
            setTimeout(() => audio.play("click"), d + 150);
            flyText(worldClient(c.x, c.y), e.p, "🧍", d + 150);
            break;
          }
          case "ticketdraw": audio.play("ticket"); if (G.players[e.p].bot) toast(G.players[e.p].name + " zieht neue Ziele."); break;
          case "keep": audio.play("ticket"); break;
          case "ticketdone":
            if (e.p === v) {
              const t = E.ticketById(G, e.t), c = MAPC.cities[t.b] || MAPC.cities[E.nodesOf(MAPC, t.a)[0]];
              const ts = E.ticketStatus(G, e.p), val = ts.val[ts.tickets.indexOf(t)];
              toast("✓ Ziel erfüllt: " + tkName(t) + " (+" + val + ")", true);
              anim.floats.push({ x: c.x, y: c.y - 0.5, text: "✓ " + val, color: "#7ee07e", t0: now + d + 300 });
              setTimeout(() => audio.play("island"), d + 300);
            }
            break;
          case "lastround": toast("Letzte Runde! " + G.players[e.p].name + " hat nur noch " + plural(G.players[e.p].trains, "Waggon", "Waggons") + ".", true); setTimeout(() => audio.play("whistle"), d + 200); break;
          case "win": setTimeout(() => audio.play("win"), 1200 + d); break;
        }
      }
      anim.until = Math.max(anim.until, now + d + 2400);
      dirty = true;
    }

    // ---------- Hinweise ----------
    function toast(text, strong) {
      if (!text) return;
      text = E.duText(text);   // wer „Du“ heißt, wird auch so angesprochen
      toastEl.textContent = text; toastEl.hidden = false; toastEl.classList.toggle("strong", !!strong);
      clearTimeout(toastTimer); toastTimer = setTimeout(() => { toastEl.hidden = true; }, strong ? 3400 : 2600);
    }
    cleanups.push(() => clearTimeout(toastTimer));

    // ---------- Zeichnen ----------
    function mapOpts(t) {
      const o = { G, cam, t, hoverRoute, hoverCity, hiRoutes: new Set(), hiCities: new Set(), hiTickets: [], anim: animOn() ? anim : null };
      const v = shown();
      if (sel && sel.kind === "route") { o.hiRoutes.add(sel.id); if (payNow()) o.preview = { route: sel.id, color: G.players[G.cur].color }; }
      if (sel && sel.kind === "station") { o.hiCities.add(sel.city); if (payNow()) o.previewStation = { city: sel.city, color: G.players[G.cur].color }; }
      if (humanTurn() && G.phase === "tunnel" && G.tunnel) o.hiRoutes.add(G.tunnel.route);
      if (humanTurn() && G.phase === "pax") for (const c of G.paxPick || []) o.hiCities.add(c);
      if (humanTurn() && (G.phase === "setup" || G.phase === "tickets")) {
        for (const id of G.offer) { const t = E.ticketById(G, id); o.hiTickets.push({ ...tkLine(t), color: pick.has(id) ? "rgba(255,226,90,.98)" : hoverTk === id ? "rgba(255,255,255,.95)" : "rgba(255,255,255,.5)" }); }
      }
      if (v != null && G.phase !== "setup") {
        const P = G.players[v];
        for (const id of P.tickets) {
          if (hoverTk === id) { const t = E.ticketById(G, id); o.hiTickets.push(tkLine(t)); }
          else if (showTk && !P.done.includes(id)) { const t = E.ticketById(G, id); o.hiTickets.push(tkLine(t, "rgba(255,255,255,.75)")); }
        }
      }
      if (G.phase === "over" && overView != null) {
        const P = G.players[overView], fin = P.final;
        if (fin) for (const id of fin.path) o.hiRoutes.add(id);
        P.tickets.forEach((id, i) => { const t = E.ticketById(G, id); o.hiTickets.push(tkLine(t, fin && fin.done[i] ? "rgba(120,230,120,.95)" : "rgba(255,110,90,.95)")); });
      }
      return o;
    }
    const loop = t => {
      if (destroyed || !canvas.isConnected) return;
      raf = requestAnimationFrame(loop);
      const w = bw(), hh = bh();
      if (!w || !hh) return;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(hh * dpr)) {
        canvas.width = Math.round(w * dpr); canvas.height = Math.round(hh * dpr); dirty = true;
        // war die ganze Karte zu sehen, bleibt das nach dem Größenwechsel (z. B. Vollbild) so
        if (cam && fitZ && Math.abs(cam.z - fitZ) < fitZ * 0.02 && !camTarget) cam = null;
        if (cam) D.clampCam(MAPC, cam, w, hh);
      }
      if (!cam) { cam = D.fitCam(MAPC, w, hh); fitZ = cam.z; }
      if (camTarget) {
        const k = 0.18;
        cam.x += (camTarget.x - cam.x) * k; cam.y += (camTarget.y - cam.y) * k; cam.z += (camTarget.z - cam.z) * k;
        if (Math.abs(camTarget.x - cam.x) < 0.01 && Math.abs(camTarget.y - cam.y) < 0.01 && Math.abs(camTarget.z - cam.z) < 0.3) { cam = { ...camTarget }; camTarget = null; }
        D.clampCam(MAPC, cam, w, hh);
        dirty = true;
      }
      const pulsing = !!(sel || hoverTk || (humanTurn() && ["setup", "tickets", "tunnel", "pax"].includes(G.phase)) || (G.phase === "over" && overView != null) || showTk);
      const animating = animOn() && t < anim.until;
      if (!dirty && !pulsing && !animating) return;
      dirty = false;
      anim.now = t;
      if (anim.floats.length > 20) anim.floats = anim.floats.filter(f => t - f.t0 < 1600);
      const g = canvas.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0);
      D.drawMap(g, w, hh, mapOpts(t));
    };
    raf = requestAnimationFrame(loop);
    cleanups.push(() => cancelAnimationFrame(raf));

    // ---------- Tastatur ----------
    const onKey = e => {
      if (destroyed || ctx.blocked() || /INPUT|SELECT|TEXTAREA/.test((e.target && e.target.tagName) || "")) return;
      if (e.key === "Escape") {
        if (userModal) { closeUser(); e.preventDefault(); }
        else if (sel || askTickets) cancelSel();
        else if (gameEl.classList.contains("pseudo-full")) toggleFull();
        return;
      }
      if (e.key === "+" || e.key === "=") { zoomBy(1.2); return; }
      if (e.key === "-") { zoomBy(1 / 1.2); return; }
      if (!humanTurn() || modalKey) return;
      if (e.key === "Enter") {
        e.preventDefault();
        if (sel) confirmSel();
        else if (askTickets) humanAct({ type: "tickets", long: mixLong });
        else if (G.phase === "setup" || G.phase === "tickets") keepTickets();
      } else if (/^[1-7]$/.test(e.key) && canDraw()) {
        const i = +e.key - 1; if (G.face[i]) humanAct({ type: "face", i });
      } else if ((e.key === "d" || e.key === "D") && canDraw()) humanAct({ type: "deck" });
    };
    window.addEventListener("keydown", onKey);
    cleanups.push(() => window.removeEventListener("keydown", onKey));

    // ---------- Seitenleiste ----------
    function render() {
      dirty = true;
      const A = G.players[who()];
      banner.textContent = "";
      if (G.phase === "over") put(banner, h("b", null, "Spielende"), h("span", null, "· " + G.winners.map(i => G.players[i].name).join(" & ") + " gewinnt"));
      else put(banner, h("span", { class: "is-dot", style: { background: A.color } }), h("b", null, A.name), h("span", null, "· " + phaseText()),
        G.lastRound ? h("span", { class: "zg-lr" }, "Letzte Runde") : null);
      renderPlayers();
      renderSheet();   // vor den Aktionen: die schauen, ob die Leiste offen ist
      renderActions();
      renderMarket();
      renderHand();
      // Verlauf
      logEl.textContent = "";
      for (const l of G.log.slice(-60)) logEl.appendChild(h("div", { class: "is-li" }, l.p != null ? h("span", { class: "is-dot", style: { background: G.players[l.p].color } }) : h("span", { class: "is-dot none" }), l.text));
      logEl.scrollTop = logEl.scrollHeight;
      if (G.log.length !== seenLog) {
        const last = G.log[G.log.length - 1];
        if (last && last.p != null && G.players[last.p].bot && /baut|Bahnhof|Lok/.test(last.text) && toastEl.hidden) toast(last.text);
        seenLog = G.log.length;
      }
      syncModal();
    }
    function phaseText() {
      const A = G.players[who()], R = E.rulesOf(G, who());
      if (A.bot) return { setup: "wählt Ziele …", turn: "ist am Zug …", draw: "zieht Karten …", tickets: "wählt Ziele …", tunnel: "überlegt am Tunnel …", pax: "wählt Fahrgäste …" }[G.phase] || "";
      switch (G.phase) {
        case "setup": return G.needMix ? "sag an, wie viele lange Ziele du ziehst" : "wähle deine Ziele (mindestens " + Math.min(R.startKeep, G.offer.length) + ")";
        case "pax": return (G.paxPick || []).length > 1 ? "wähle deine Fahrgäste" : "wähle einen Fahrgast";
        // am Handy kurz – die Erklärung steht direkt unter der Karte, und die Zeile soll die Karte nicht verdecken
        case "turn": return sel ? (sel.kind === "route" ? "Bezahlung wählen und bauen" : "Bahnhof bezahlen") : narrow() ? "du bist dran" : "Karten ziehen, Strecke bauen" + (R.stations ? ", Bahnhof" : "") + " oder Ziele ziehen";
        case "draw": return "zweite Karte ziehen";
        case "tickets": return "neue Ziele – behalte mindestens " + Math.min(R.keepTickets, G.offer.length);
        case "tunnel": return "Tunnel: nachzahlen oder verzichten";
      }
      return "";
    }
    function renderPlayers() {
      playersEl.textContent = "";
      const v = shown();
      G.players.forEach((p, i) => {
        const R = E.rulesOf(G, i);
        const proj = i === v && G.phase !== "setup" ? E.projected(G, i) : null;
        const stats = h("div", { class: "is-pl-stats zg-stats" },
          h("span", { title: "Waggons übrig" }, "🚃 " + p.trains),
          R.stations ? h("span", { title: "Bahnhöfe übrig" }, "🏠 " + p.stations) : null,
          h("span", { title: "Wagenkarten auf der Hand" }, "🃏 " + E.handCount(p.hand)),
          h("span", { title: "Zielkarten" }, "🎫 " + p.tickets.length),
          proj != null && proj !== p.score ? h("span", { class: "zg-proj", title: "So viele Punkte hättest du jetzt mit deinen Zielen" + (R.stations ? " und Bahnhöfen" : "") + (R.passengers ? " und den Fahrgast-Mehrheiten" : "") + " (ohne Boni)" }, "→ " + proj) : null);
        const paxRow = R.passengers && G.pax !== undefined ? h("div", { class: "zg-paxrow", title: "Fahrgäste" }, E.PAX_COLORS.map(c => {
          const n = (p.pax || {})[c] || 0, best = Math.max(...G.players.map(q => (q.pax || {})[c] || 0));
          return h("span", { class: "zg-paxc" + (n ? "" : " zero") + (n && n === best ? " lead" : ""), title: E.PAX_NAME[c] + ": " + n + (n && n === best ? " (vorne)" : "") }, meepleCv(c, 13), String(n));
        })) : null;
        const row = h("div", { class: "is-pl" + (i === who() && G.phase !== "over" ? " cur" : "") + (G.phase === "over" && overView === i ? " cur" : ""), dataset: { p: String(i) },
          onclick: G.phase === "over" ? () => { overView = overView === i ? null : i; render(); } : null },
          h("span", { class: "is-dot big", style: { background: p.color } }),
          h("div", { class: "is-pl-main" },
            h("div", { class: "is-pl-name" }, p.name, p.bot ? h("small", null, p.level === "easy" ? " Bot leicht" : " Bot") : null,
              G.lastRound && G.lastRound.by === i ? h("small", { class: "zg-lrby", title: "Hat die letzte Runde ausgelöst" }, " 🏁") : null),
            stats, paxRow),
          h("div", { class: "is-vp", title: G.phase === "over" ? "Endstand" : "Streckenpunkte" }, String(p.score)));
        if (G.phase === "over") row.classList.add("zg-click");
        playersEl.appendChild(row);
      });
    }
    function renderMarket() {
      marketEl.textContent = "";
      if (G.phase === "over") return;
      const can = canDraw(), R = E.rulesOf(G, G.cur);
      const row = h("div", { class: "zg-face" });
      G.face.forEach((c, i) => {
        const blocked = c === "loco" && R.locoFaceTwo && G.phase === "draw";
        const b = h("button", { class: "zg-card" + (can && !blocked ? " can" : "") + (blocked ? " off" : "") + (faceFresh.has(i) && animOn() ? " zg-new" : ""), type: "button", disabled: !can || blocked, dataset: { i: String(i) },
          title: COLOR_NAME[c] + (c === "loco" ? (R.locoFaceTwo ? " – zählt wie zwei Karten" : " – Joker") : " – " + D.WAGON_NAME[D.WAGON_TYPE[c]]) + " (Taste " + (i + 1) + ")",
          onclick: () => humanAct({ type: "face", i }) }, cardCv(c, 46, 69));
        row.appendChild(b);
      });
      const deckN = G.deck.length + G.discard.length;
      row.appendChild(h("button", { class: "zg-card zg-deck" + (can && deckN ? " can" : ""), type: "button", disabled: !can || !deckN, title: "Verdeckt ziehen (Taste D)", onclick: () => humanAct({ type: "deck" }) },
        cardCv(null, 46, 69), h("small", null, String(G.deck.length))));
      faceFresh = new Set();
      const mix = G.rules.ticketMix, tkCan = humanTurn() && G.phase === "turn" && (G.tdeck.length > 0 || (mix && G.ldeck.length > 0));
      put(marketEl,
        h("div", { class: "is-hand-h zg-mh" }, "Wagenkarten", h("small", null, G.phase === "draw" && humanTurn() ? " · zweite Karte" : " · " + G.discard.length + " abgelegt")),
        row,
        h("div", { class: "zg-tkrow" },
          h("button", { class: "btn ghost sm zg-tkbtn", type: "button", disabled: !tkCan, onclick: () => { askTickets = true; sel = null; if (mix) { const r = E.mixRange(G); mixLong = Math.max(r.min, Math.min(r.max, 0)); } audio.play("click"); render(); } },
            "🎫 Neue Ziele ziehen", h("small", null, " · " + (mix ? G.tdeck.length + " kurz / " + G.ldeck.length + " lang" : G.tdeck.length + " im Stapel")))));
    }
    function payPicker(ch) {
      if (!ch.list.length && !ch.loco) return h("div", { class: "is-warn" }, "Dafür fehlen dir passende Karten.");
      const hd = G.players[G.cur].hand;
      const chip = c => h("button", { type: "button", class: "zg-pc" + (sel.color === c ? " on" : ""), onclick: () => {
        sel.color = c;
        if (c === "loco") sel.locos = ch.total;
        else { const o = ch.list.find(x => x.c === c); sel.locos = o.min; }
        audio.play("click"); render();
      } }, cardCv(c, 20, 30), h("span", null, COLOR_NAME[c], h("small", null, " " + hd[c])));
      const chips = h("div", { class: "zg-pay" }, ch.list.map(o => chip(o.c)), ch.loco ? chip("loco") : null);
      const o = ch.list.find(x => x.c === sel.color);
      const stepper = o && o.max > o.min ? h("div", { class: "is-step zg-step" }, h("span", null, "Loks dazu"),
        h("button", { type: "button", class: "is-sb", disabled: sel.locos <= o.min, onclick: () => { sel.locos--; render(); } }, "−"), h("b", null, String(sel.locos)),
        h("button", { type: "button", class: "is-sb", disabled: sel.locos >= o.max, onclick: () => { sel.locos++; render(); } }, "+")) : null;
      const pay = payNow();
      const sum = pay ? h("div", { class: "zg-sum" }, "Du zahlst: ",
        pay.n ? [h("b", null, pay.n + "× " + COLOR_NAME[pay.color])] : null, pay.n && pay.locos ? " + " : null, pay.locos ? h("b", null, pay.locos + "× Lok") : null) : null;
      return h("div", { class: "zg-paybox" }, chips, stepper, sum);
    }
    function renderActions() {
      actionsEl.textContent = "";
      const hint = t => h("div", { class: "is-muted is-small" }, t);
      if (G.phase === "over") {
        put(actionsEl, h("div", { class: "is-row is-wrap" }, btn("Ergebnis ansehen", () => { modalKey = null; userModal = null; syncModal(true); }, "btn"), btn("Revanche", () => startGame(), "btn ghost")),
          hint("Tippe einen Spieler an, um sein Netz und seine Ziele auf der Karte zu sehen."));
        return;
      }
      if (needHandover()) { put(actionsEl, h("div", { class: "is-wait" }, "Gerät an " + G.players[viewer()].name + " weitergeben …")); return; }
      if (!humanTurn()) { actionsEl.appendChild(h("div", { class: "is-wait" }, h("span", { class: "spinner" }), E.duText(" Warte auf " + G.players[who()].name + " …"))); return; }
      const R = E.rulesOf(G, G.cur), P = G.players[G.cur];
      // Am Handy steht die Leiste (Ziele, Tunnel, Fahrgäste) direkt darüber – dann braucht es keinen zweiten Hinweis
      if (narrow() && ["setup", "tickets", "pax", "tunnel"].includes(G.phase) && !sheetEl.hidden) return;
      const box = h("div", { class: "is-hand zg-act" });
      if (G.phase === "turn" && sel && sel.kind === "route") {
        const r = MAPC.routeById[sel.id];
        put(box, h("div", { class: "is-hand-h" }, "🛤️ " + routeName(r), h("small", null, " · +" + E.routePoints(G, r) + " Punkte")),
          h("div", { class: "zg-rinfo" }, h("span", { class: "zg-sw", style: { background: COLOR_HEX[r.color] } }),
            plural(r.len, "Waggon", "Waggons") + " · " + (r.color === "gray" ? "beliebige Farbe" : COLOR_NAME[r.color]) +
            (r.tunnel && R.tunnels ? " · Tunnel" : "") + (r.ferry && R.ferries ? " · Fähre: mind. " + plural(r.ferry, "Lok", "Loks") : "")),
          payPicker(routeChoices(r)),
          !E.locoOK(G, r) && R.locoUse !== "all" ? hint(R.locoUse === "tunnels" ? "Loks gelten auf dieser Karte nur in Tunneln." : "Loks gelten auf dieser Karte nur in Tunneln und auf Fähren.") : null,
          r.tunnel && R.tunnels ? hint("Tunnel: Danach werden " + R.tunnelReveal + " Karten aufgedeckt. Jede Lok und jede Karte deiner Farbe musst du zusätzlich zahlen – oder du verzichtest.") : null,
          h("div", { class: "is-row is-wrap" }, btn("✓ Bauen", confirmSel, "btn", { disabled: !payNow() }), btn("✕ Abbrechen", cancelSel, "btn ghost")));
      } else if (G.phase === "turn" && sel && sel.kind === "station") {
        const cost = E.stationCost(G, G.cur);
        put(box, h("div", { class: "is-hand-h" }, "🏠 Bahnhof in " + cityN(sel.city), h("small", null, " · kostet " + plural(cost, "Karte", "Karten") + " einer Farbe")),
          payPicker(stationChoices()),
          hint("Mit dem Bahnhof darfst du am Ende eine fremde Strecke nach " + cityN(sel.city) + " für deine Ziele mitnutzen. Jeder nicht gebaute Bahnhof bringt " + R.stationPts + " Punkte."),
          h("div", { class: "is-row is-wrap" }, btn("✓ Bahnhof bauen", confirmSel, "btn", { disabled: !payNow() }), btn("✕ Abbrechen", cancelSel, "btn ghost")));
      } else if (G.phase === "turn" && askTickets && R.ticketMix) {
        const mr = E.mixRange(G);
        mixLong = Math.max(mr.min, Math.min(mr.max, mixLong));
        put(box, h("div", { class: "is-hand-h" }, "🎫 Neue Ziele ziehen?"),
          hint("Sag an, wie viele lange Ziele (ab 12 Punkte) du von den " + mr.n + " Karten nimmst. Behalte danach mindestens " + Math.min(R.keepTickets, mr.n) + ". Damit endet dein Zug."),
          h("div", { class: "zg-mix" }, Array.from({ length: mr.max - mr.min + 1 }, (_, i) => mr.min + i).map(k =>
            btn(h("span", null, h("b", null, String(mr.n - k)), " kurz · ", h("b", null, String(k)), " lang"), () => { mixLong = k; audio.play("click"); render(); }, "zg-mixb" + (k === mixLong ? " on" : "")))),
          h("div", { class: "is-row is-wrap" }, btn("✓ Ziele ziehen", () => humanAct({ type: "tickets", long: mixLong }), "btn"), btn("✕ Abbrechen", cancelSel, "btn ghost")));
      } else if (G.phase === "turn" && askTickets) {
        put(box, h("div", { class: "is-hand-h" }, "🎫 Neue Ziele ziehen?"),
          hint("Du bekommst " + Math.min(R.drawTickets, G.tdeck.length) + " Zielkarten und musst mindestens " + Math.min(R.keepTickets, G.tdeck.length) + " behalten. Damit endet dein Zug."),
          h("div", { class: "is-row is-wrap" }, btn("✓ Ziele ziehen", () => humanAct({ type: "tickets" }), "btn"), btn("✕ Abbrechen", cancelSel, "btn ghost")));
      } else if (G.phase === "turn") {
        put(box, h("div", { class: "is-hand-h" }, "Du bist dran", h("small", null, " · " + plural(P.trains, "Waggon", "Waggons") + " übrig")),
          hint("Zieh zwei Wagenkarten (unten), tippe auf der Karte eine Strecke zum Bauen" + (R.stations && P.stations ? " oder eine Stadt für einen Bahnhof" : "") + " – oder zieh neue Ziele."),
          E.canPass(G) ? btn("Passen – nichts mehr möglich", () => humanAct({ type: "pass" }), "btn ghost") : null);
      } else if (G.phase === "draw") {
        put(box, h("div", { class: "is-hand-h" }, "Zweite Karte"), hint("Nimm noch eine Karte – offen (keine Lok) oder verdeckt."),
          E.canPass(G) ? btn("Keine Karte mehr – Zug beenden", () => humanAct({ type: "pass" }), "btn ghost") : null);
      } else if (G.phase === "setup" || G.phase === "tickets") {
        put(box, h("div", { class: "is-hand-h" }, G.phase === "setup" ? "🎫 Deine Startziele" : "🎫 Neue Ziele"), hint(G.needMix ? "Sag " + (narrow() ? "oben" : "unten") + " an, wie viele lange Ziele du ziehst." : "Wähle " + (narrow() ? "oben" : "unten auf der Karte") + ", welche Ziele du behältst."));
      } else if (G.phase === "pax") {
        put(box, h("div", { class: "is-hand-h" }, "🧍 Fahrgäste"), hint("Wähle " + (narrow() ? "oben" : "unten auf der Karte") + ", welchen Fahrgast du mitnimmst."));
      } else if (G.phase === "tunnel") {
        put(box, h("div", { class: "is-hand-h" }, "⛰️ Tunnel"), hint("Entscheide " + (narrow() ? "oben" : "unten auf der Karte") + ": nachzahlen oder verzichten."));
      }
      actionsEl.appendChild(box);
    }
    function renderHand() {
      handEl.textContent = "";
      if (G.phase === "over") return;
      const v = shown();
      if (v == null) {
        if (humans() > 1) put(handEl, h("div", { class: "is-hand-h" }, "Karten & Ziele"), h("div", { class: "is-muted is-small" }, "Verdeckt – jeder sieht seine Karten nur in seinem eigenen Zug."));
        return;
      }
      const P = G.players[v], pay = humanTurn() && v === G.cur ? payNow() : null;
      const cards = h("div", { class: "zg-hand" }, ALL_CARDS.map(c => {
        const use = pay ? (c === "loco" ? pay.locos : c === pay.color ? pay.n : 0) : 0;
        return h("div", { class: "zg-hc" + (P.hand[c] ? "" : " zero") + (use ? " use" : ""), dataset: { c }, title: COLOR_NAME[c] + ": " + P.hand[c] },
          cardCv(c, 30, 45), h("b", null, String(P.hand[c])), use ? h("i", null, "−" + use) : null);
      }));
      const ts = G.phase === "setup" ? null : E.ticketStatus(G, v);
      const tks = h("div", { class: "zg-tks" });
      if (ts) ts.tickets.forEach((t, i) => {
        const done = ts.done[i];
        tks.appendChild(h("div", { class: "zg-tk" + (done ? " done" : "") + (t.long ? " long" : ""), dataset: { t: t.id },
          onmouseenter: () => { hoverTk = t.id; dirty = true; }, onmouseleave: () => { if (hoverTk === t.id) { hoverTk = null; dirty = true; } },
          onclick: () => { hoverTk = hoverTk === t.id ? null : t.id; dirty = true; render(); } },
          h("span", { class: "zg-tkst" }, done ? "✓" : "○"), h("span", { class: "zg-tkn" }, tkName(t)),
          h("b", { class: "zg-tkp", title: t.country ? t.alts.map(x => E.placeName(MAPC, x.c) + " " + x.pts).join(", ") : null }, t.country ? (done ? "+" + ts.val[i] + " / " + t.pts : t.min === t.pts ? String(t.pts) : t.min + "–" + t.pts) : String(t.pts))));
      });
      const plus = ts ? ts.val.reduce((s, x) => s + Math.max(0, x), 0) : 0, minus = ts ? ts.val.reduce((s, x) => s + Math.max(0, -x), 0) : 0;
      put(handEl,
        h("div", { class: "is-hand-h" }, humans() > 1 ? "Karten von " + P.name : "Deine Karten", h("small", null, " · " + E.handCount(P.hand))),
        cards,
        h("div", { class: "is-hand-h zg-tkh" }, humans() > 1 ? "Ziele von " + P.name : "Deine Ziele",
          ts ? h("small", null, " · " + ts.done.filter(Boolean).length + "/" + ts.tickets.length + " erfüllt (+" + plus + " / −" + minus + ")") : null),
        ts && ts.tickets.length ? tks : h("div", { class: "is-muted is-small" }, G.phase === "setup" ? "Erst Ziele wählen." : "Keine Ziele."),
        ts && ts.borrowed.length ? h("div", { class: "is-muted is-small" }, "Mit Bahnhof mitgenutzt: " + ts.borrowed.map(id => routeName(MAPC.routeById[id])).join(", ")) : null,
        ts && ts.tickets.length ? h("label", { class: "is-field is-check zg-showtk" }, h("input", { type: "checkbox", checked: showTk, onchange: e => { showTk = e.target.checked; dirty = true; } }), h("span", null, "Offene Ziele auf der Karte zeigen")) : null);
    }
    // Ziele wählen / Tunnel – als Leiste unten auf der Karte, damit die Karte sichtbar bleibt
    function keepTickets() {
      const R = E.rulesOf(G, who()), min = Math.min(G.phase === "setup" ? R.startKeep : R.keepTickets, G.offer.length);
      if (pick.size < min) { toast("Behalte mindestens " + plural(min, "Ziel", "Ziele") + "."); audio.play("error"); return; }
      humanAct({ type: "keep", ids: [...pick] });
    }
    function renderSheet() {
      sheetEl.textContent = "";
      sheetEl.hidden = true;
      if (!humanTurn() || modalKey) return;
      const R = G.rules;
      if (G.phase === "setup" && G.needMix) {
        const mr = E.mixRange(G);
        put(sheetEl,
          h("div", { class: "zg-sh" }, h("b", null, "Deine Startziele"), h("span", null, " – du ziehst " + mr.n + " Karten und behältst mindestens " + Math.min(R.startKeep, mr.n) + ". Wie viele davon sollen lange Ziele (ab 12 Punkte) sein?")),
          h("div", { class: "zg-mix" }, Array.from({ length: mr.max - mr.min + 1 }, (_, i) => mr.min + i).map(k =>
            btn(h("span", null, h("b", null, String(mr.n - k)), " kurz · ", h("b", null, String(k)), " lang"), () => humanAct({ type: "mix", long: k }), "zg-mixb" + (k === Math.min(mr.max, Math.max(mr.min, 1)) ? " on" : "")))));
        sheetEl.hidden = false;
      } else if (G.phase === "pax") {
        const v = G.cur;
        put(sheetEl,
          h("div", { class: "zg-sh" }, h("b", null, "🧍 Fahrgäste"), h("span", null, " – nimm " + ((G.paxPick || []).length > 1 ? "aus jeder Stadt einen Fahrgast mit." : "einen Fahrgast mit.") + " Am Ende zählen die Mehrheiten je Farbe.")),
          (G.paxPick || []).map(cid => h("div", { class: "zg-paxpick" }, h("b", { class: "zg-paxcity" }, cityN(cid)),
            h("div", { class: "zg-paxbtns" }, [...new Set(G.pax[cid] || [])].map(col => {
              const here = G.pax[cid].filter(x => x === col).length, mine = (G.players[v].pax || {})[col] || 0;
              const best = Math.max(0, ...G.players.map((q, i) => i === v ? 0 : (q.pax || {})[col] || 0));
              return btn([meepleCv(col, 24), h("span", { class: "zg-paxt" }, h("b", null, E.PAX_NAME[col] + (here > 1 ? " ×" + here : "")), h("small", null, "du " + mine + " · Gegner bis " + best))],
                () => humanAct({ type: "pax", city: cid, color: col }), "zg-paxb");
            })))));
        sheetEl.hidden = false;
      } else if (G.phase === "setup" || G.phase === "tickets") {
        const min = Math.min(G.phase === "setup" ? R.startKeep : R.keepTickets, G.offer.length);
        const row = h("div", { class: "zg-offer" }, G.offer.map(id => {
          const t = E.ticketById(G, id), on = pick.has(id);
          return h("button", { type: "button", class: "zg-tcard" + (on ? " on" : "") + (t.long ? " long" : ""), dataset: { t: id },
            onmouseenter: () => { hoverTk = id; dirty = true; }, onmouseleave: () => { if (hoverTk === id) { hoverTk = null; dirty = true; } },
            onclick: () => { if (on) pick.delete(id); else pick.add(id); audio.play("click"); renderSheet(); dirty = true; } },
            ticketCv(t, 104, 72), h("span", { class: "zg-tcn" }, tkName(t)), h("span", { class: "zg-tcp" }, (t.long ? "langes Ziel · " : "") + (t.country ? t.alts.map(x => (M_short(x.c)) + " " + x.pts).join(" · ") : t.pts + " Punkte")), h("span", { class: "zg-tcchk" }, on ? "✓ behalten" : "abwerfen"));
        }));
        put(sheetEl,
          h("div", { class: "zg-sh" }, h("b", null, G.phase === "setup" ? "Deine Startziele" : "Neue Ziele"), h("span", null, " – behalte mindestens " + min + ". Abgeworfene kommen unter " + (R.ticketMix ? "ihren Stapel." : "den Stapel" + (G.offer.some(id => E.ticketById(G, id).long) ? ", lange Ziele aus dem Spiel." : ".")))),
          row,
          h("div", { class: "is-row is-wrap zg-shbtns" },
            btn("✓ " + (pick.size ? plural(pick.size, "Ziel", "Ziele") + " behalten" : "Ziele behalten"), keepTickets, "btn", { disabled: pick.size < min }),
            pick.size < G.offer.length ? btn("Alle wählen", () => { G.offer.forEach(id => pick.add(id)); renderSheet(); dirty = true; }, "btn ghost sm") : null));
        sheetEl.hidden = false;
      } else if (G.phase === "tunnel" && G.tunnel) {
        revealEl.hidden = true;
        const T = G.tunnel, r = MAPC.routeById[T.route], P = G.players[G.cur], hd = P.hand, onlyLoco = T.pay.n === 0;
        const tkey = G.turn + ":" + T.route + ":" + T.reveal.join(","), fresh = tunnelShown !== tkey;
        tunnelShown = tkey;
        const colorLeft = onlyLoco ? 0 : hd[T.pay.color] - T.pay.n, locoLeft = hd.loco - T.pay.locos;
        const minL = onlyLoco ? T.extra : Math.max(0, T.extra - colorLeft), maxL = Math.min(T.extra, locoLeft);
        const ok = minL <= maxL;
        if (tunLocos == null) tunLocos = minL;
        tunLocos = Math.max(minL, Math.min(maxL, tunLocos));
        const n = T.extra - tunLocos;
        put(sheetEl,
          h("div", { class: "zg-sh" }, h("b", null, "⛰️ Tunnel " + routeName(r)), h("span", null, " – aufgedeckt:")),
          h("div", { class: "zg-rcards" }, T.reveal.map((c, k) => {
            const el = h("div", { class: "zg-rc" + (c === "loco" || (!onlyLoco && c === T.pay.color) ? " hit" : "") + (fresh ? " flip" : "") }, cardCv(c, 40, 60));
            if (fresh) el.style.animationDelay = (k * 0.28) + "s";
            return el;
          })),
          h("div", null, "Du musst " + plural(T.extra, "weitere Karte", "weitere Karten") + " zahlen" + (onlyLoco ? " – nur Loks, weil du mit Loks bezahlst." : " (" + COLOR_NAME[T.pay.color] + " oder Lok).") +
            " Bisher: " + (T.pay.n ? T.pay.n + "× " + COLOR_NAME[T.pay.color] : "") + (T.pay.n && T.pay.locos ? " + " : "") + (T.pay.locos ? T.pay.locos + "× Lok" : "") + "."),
          ok && !onlyLoco && maxL > minL ? h("div", { class: "is-step zg-step" }, h("span", null, "Davon Loks"),
            h("button", { type: "button", class: "is-sb", disabled: tunLocos <= minL, onclick: () => { tunLocos--; renderSheet(); } }, "−"), h("b", null, String(tunLocos)),
            h("button", { type: "button", class: "is-sb", disabled: tunLocos >= maxL, onclick: () => { tunLocos++; renderSheet(); } }, "+")) : null,
          ok ? h("div", { class: "zg-sum" }, "Nachzahlen: ", n ? h("b", null, n + "× " + COLOR_NAME[T.pay.color]) : null, n && tunLocos ? " + " : null, tunLocos ? h("b", null, tunLocos + "× Lok") : null)
            : h("div", { class: "is-warn" }, "Dafür reichen deine Karten nicht – du musst verzichten."),
          h("div", { class: "is-row is-wrap zg-shbtns" },
            btn("✓ Nachzahlen und bauen", () => humanAct({ type: "tunnel", pay: true, locos: tunLocos }), "btn", { disabled: !ok }),
            btn("Verzichten (Karten behalten)", () => humanAct({ type: "tunnel", pay: false }), "btn ghost")));
        sheetEl.hidden = false;
      }
    }

    // ---------- Fenster ----------
    function openUser(k) { userModal = k; modalKey = null; syncModal(); }
    function closeUser() { userModal = null; modalKey = null; modalEl.hidden = true; modalEl.textContent = ""; render(); }
    function syncModal(forceOver) {
      let key = null, build = null;
      const overReady = G.phase === "over" && performance.now() >= overAt;
      if (overReady && (forceOver || modalKey !== "closed-over")) { key = "over"; build = overModal; }
      else if (userModal === "settings") { key = "settings"; build = settingsModal; }
      else if (userModal === "rules") { key = "rules"; build = rulesModal; }
      else if (needHandover()) { key = "handover:" + viewer(); build = handoverModal; }
      if (modalKey === "closed-over" && G.phase === "over" && !forceOver && !userModal) return;
      if (key === modalKey) { if (!key && !modalEl.hidden) { modalEl.hidden = true; modalEl.textContent = ""; } return; }
      modalKey = key;
      modalEl.textContent = ""; modalEl.hidden = !key;
      if (key) { const box = h("div", { class: "is-mbox" + (key === "rules" ? " rk-wide" : "") }); modalEl.appendChild(box); build(box); }
      renderSheet();
    }
    const mHead = (box, title, sub) => put(box, h("h3", { class: "is-mh" }, title), sub ? h("div", { class: "is-muted" }, sub) : null);
    const closeBtn = () => btn("Schließen", closeUser);
    function handoverModal(box) {
      const v = viewer(), p = G.players[v];
      mHead(box, "Gerät an " + p.name + " weitergeben", "Die anderen bitte kurz wegschauen – gleich werden die Karten und Ziele von " + p.name + " aufgedeckt.");
      put(box, h("div", { class: "is-row is-end" }, btn("Ich bin " + p.name + " – Karten zeigen", () => { revealed = v; modalKey = null; modalEl.hidden = true; modalEl.textContent = ""; render(); }, "btn")));
    }
    function settingsModal(box) {
      mHead(box, "Einstellungen");
      put(box,
        h("label", { class: "is-field is-check" }, h("input", { type: "checkbox", checked: cfg.sound !== false, onchange: e => { cfg.sound = e.target.checked; cfgSound(); syncSoundBtn(); persist(); audio.play("click"); } }), h("span", null, "Töne")),
        h("label", { class: "is-field" }, h("span", null, "Lautstärke"), h("input", { type: "range", min: "0", max: "100", value: String(Math.round((cfg.vol == null ? 0.6 : cfg.vol) * 100)), class: "is-range",
          oninput: e => { cfg.vol = +e.target.value / 100; cfgSound(); }, onchange: () => { persist(); audio.play("chug"); } })),
        h("label", { class: "is-field is-check" }, h("input", { type: "checkbox", checked: cfg.anim !== false, onchange: e => { cfg.anim = e.target.checked; persist(); } }), h("span", null, "Animationen", h("small", null, "fliegende Karten, Züge, Tunnel"))),
        h("label", { class: "is-field" }, h("span", null, "Bot-Tempo"), h("select", { class: "is-input", onchange: e => { cfg.speed = e.target.value; persist(); } }, Object.entries(SPEED_NAME).map(([k, n]) => h("option", { value: k, selected: cfg.speed === k }, n)))),
        h("div", { class: "is-row is-end" }, closeBtn()));
    }
    function rulesModal(box) {
      const draft = clone(G.rules), bot = clone(G.botOver || {});
      const K = ruleKit(h, { draft, bot, split: E.SPLIT_RULES, locked: E.SETUP_RULES });
      mHead(box, "⚙︎ Regeln ändern", "Änderungen gelten sofort, nur für dieses Spiel.");
      put(box, h("div", { class: "rk-modal-body" },
          h("div", { class: "is-tags" }, rulesSummary(G.rules, MAPC, G.botOver).map(t => h("span", { class: "is-tag" }, t))),
          splitNote(h, true),
          h("div", { class: "is-rgrid" }, ruleSections(K, draft, MAPC)),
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
      const w = G.players[G.winners[0]], RB = G.botRules || G.rules, R = { ...G.rules, stations: G.rules.stations || RB.stations, longest: G.rules.longest || RB.longest, globetrotter: G.rules.globetrotter || RB.globetrotter };
      mHead(box, "🏆 " + G.winners.map(i => G.players[i].name).join(" & ") + (G.winners.length > 1 ? " gewinnen!" : " gewinnt!"), w.bot ? "Diesmal war ein Bot vorne." : "Glückwunsch – " + w.score + " Punkte!");
      const f = p => p.final || { routes: p.score, plus: 0, minus: 0, express: 0, stations: 0, globe: 0, tour: 0, longest: 0, done: [], val: [] };
      put(box,
        h("div", { class: "bw-reswrap" }, h("table", { class: "is-result zg-result" },
          h("tr", null, h("th", null, ""), h("th", null, "Spieler"), h("th", { title: "Streckenpunkte" }, "🛤️"), h("th", { title: "Erfüllte Ziele" }, "🎫+"), h("th", { title: "Unerfüllte Ziele" }, "🎫−"),
            R.stations ? h("th", { title: "Übrige Bahnhöfe" }, "🏠") : null, R.longest ? h("th", { title: (MAPC.id === "europa" ? "Europa-Express" : "Bonus") + " (längste Strecke)" }, "🚄") : null,
            R.globetrotter ? h("th", { title: "Globetrotter (meiste erfüllte Ziele)" }, "🌍") : null, R.grandTour ? h("th", { title: "Große Rundreise" }, "🔁") : null,
            R.passengers && G.pax ? h("th", { title: "Fahrgast-Mehrheiten" }, "🧍") : null, h("th", null, "Summe")),
          order.map((o, k) => { const F = f(o.p); return h("tr", null, h("td", null, (k + 1) + "."), h("td", null, h("span", { class: "is-dot", style: { background: o.p.color } }), " " + o.p.name),
            h("td", null, String(F.routes)), h("td", { class: "zg-plus" }, "+" + F.plus), h("td", { class: "zg-minus" }, F.minus ? "−" + F.minus : "0"),
            R.stations ? h("td", null, "+" + F.stations) : null, R.longest ? h("td", { title: "Längste Strecke: " + F.longest }, F.express ? "+" + F.express + " (" + F.longest + ")" : "(" + F.longest + ")") : null,
            R.globetrotter ? h("td", null, F.globe ? "+" + F.globe : "0") : null, R.grandTour ? h("td", { title: (F.tourN || 0) + " Rundreisen" }, F.tour ? "+" + F.tour + " (" + F.tourN + ")" : "0") : null,
            R.passengers && G.pax ? h("td", null, F.pax ? "+" + F.pax : "0") : null,
            h("td", null, h("b", null, String(o.p.score)))); }))),
        h("div", { class: "zg-finals" }, order.map(o => {
          const F = f(o.p);
          return h("details", { class: "zg-final" }, h("summary", null, h("span", { class: "is-dot", style: { background: o.p.color } }), " " + o.p.name + " – " + o.p.tickets.length + " Ziele, " + (F.done || []).filter(Boolean).length + " erfüllt"),
            h("div", { class: "zg-tks" }, o.p.tickets.map((id, i) => { const t = E.ticketById(G, id), d = F.done && F.done[i], v = F.val && F.val[i] != null ? F.val[i] : (d ? t.pts : -t.pts); return h("div", { class: "zg-tk" + (d ? " done" : " fail") }, h("span", { class: "zg-tkst" }, d ? "✓" : "✗"), h("span", { class: "zg-tkn" }, tkName(t) + (t.country && F.via && F.via[i] ? " (" + E.placeName(MAPC, F.via[i]) + ")" : "")), h("b", { class: "zg-tkp" }, (v >= 0 ? "+" : "−") + Math.abs(v))); })),
            R.passengers && G.pax ? h("div", { class: "zg-paxrow zg-paxfin" }, E.PAX_COLORS.map(c => h("span", { class: "zg-paxc" + ((o.p.pax || {})[c] ? "" : " zero") + (F.paxDetail && F.paxDetail[c] ? " lead" : ""), title: E.PAX_NAME[c] }, meepleCv(c, 14), String((o.p.pax || {})[c] || 0), F.paxDetail && F.paxDetail[c] ? h("small", null, " +" + F.paxDetail[c]) : null))) : null,
            F.borrowed && F.borrowed.length ? h("div", { class: "is-muted is-small" }, "Bahnhof nutzt: " + F.borrowed.map(id => routeName(MAPC.routeById[id])).join(", ")) : null);
        })),
        h("div", { class: "is-row is-end is-wrap" },
          btn("Karte ansehen", () => { modalKey = "closed-over"; modalEl.hidden = true; modalEl.textContent = ""; overView = G.winners[0]; camTarget = D.fitCam(MAPC, bw(), bh()); fitZ = camTarget.z; render(); }),
          btn("📊 Statistik", () => openStats()),
          btn("Zur Übersicht", () => show(lobby)),
          btn("Revanche", () => startGame(), "btn")));
    }

    if (window.__isDebug) window.__zg = {
      get G() { return G; }, get cam() { return cam; }, E, D, board: boardEl, act: humanAct,
      routeXY: id => { const [x, y] = routeMid(MAPC.routeById[id]); return worldClient(x, y); },
      cityXY: id => worldClient(MAPC.cities[id].x, MAPC.cities[id].y),
      setCam: c => { cam = { ...c }; dirty = true; },
      rerender: () => render()
    };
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
