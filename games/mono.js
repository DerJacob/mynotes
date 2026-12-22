// =====================================================================
// Monopoly – Oberfläche: Übersicht, Regel-Editor und Spiel (Brett mit Zoom).
// Regeln und Bots: mono-engine.js · Brett: mono-draw.js · Töne: insel-audio.js
//
// Spielstand (über ctx.save):
//   { played, wins, saved (laufendes Spiel), rulesets (eigene Regelwerke), last (Einstellungen) }
// =====================================================================
import * as E from "./mono-engine.js?v=7";
import * as U from "./stats-ui.js?v=1";
import { snapshot, pushHistory } from "./stats.js?v=1";
import * as D from "./mono-draw.js?v=1";
import { createAudio } from "./insel-audio.js?v=5";
import { ruleKit, splitNote, botTag, tidyBot } from "./rules-edit.js?v=1";

const BOT_NAMES = ["Anna", "Bruno", "Clara", "Doris", "Emil", "Frieda"];
const SPEED = { fast: 380, normal: 850, slow: 1500 };
const SPEED_NAME = { fast: "Schnell", normal: "Normal", slow: "Gemütlich" };
const clone = o => JSON.parse(JSON.stringify(o));
const uid = () => Math.random().toString(36).slice(2, 10);
const fmt = E.fmt;
const F = E.FIELDS;
const plural = (n, one, many) => n + " " + (n === 1 ? one : many);
const fieldColor = i => F[i].group ? E.GROUPS[F[i].group].color : F[i].t === "rail" ? "#2d2a26" : "#8f9aa3";

function defaultCfg() {
  return {
    seats: [
      { name: "Du", type: "human", level: "normal", color: 1, token: "auto" },
      { name: "Anna", type: "bot", level: "normal", color: 0, token: "hut" },
      { name: "Bruno", type: "bot", level: "normal", color: 2, token: "hund" },
      { name: "Clara", type: "bot", level: "normal", color: 3, token: "schiff" }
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
  for (const s of out.last.seats) {
    if (!(s.color >= 0 && s.color < E.PLAYER_COLORS.length)) s.color = 0;
    if (!E.TOKENS.includes(s.token)) s.token = E.TOKENS[0];
  }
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
  const wrap = h("div", { class: "is mo" });
  root.appendChild(wrap);

  const persist = () => ctx.save({ played: rec.played, wins: rec.wins, saved: rec.saved, rulesets: rec.rulesets, last: rec.last, history: rec.history });
  // ---------- Statistik ----------
  const STATS_D = { fieldName: i => E.FIELDS[i].name, fieldColor: i => E.FIELDS[i].group ? E.GROUPS[E.FIELDS[i].group].color : E.FIELDS[i].t === "rail" ? "#2d2a26" : "#8f9aa3", cardText: id => { const c = E.CARD_BY_ID[id]; return c ? (c.text.length > 70 ? c.text.slice(0, 68) + "…" : c.text) : id; } };
  const statsView = G0 => snapshot(G0, { kind: "mono", winners: G0.phase === "over" ? G0.winners || [] : [], wealth: G0.players.map((_, p) => E.wealth(G0, p)), money: G0.players.map(P => P.bankrupt ? 0 : P.money) });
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
  /** Spielfigur als kleines Bild */
  function tokenCv(color, type, sz = 22) {
    const cv = h("canvas", { class: "mo-tok", width: String(Math.round(sz * dpr)), height: String(Math.round(sz * dpr)) });
    cv.style.width = sz + "px"; cv.style.height = sz + "px";
    const g = cv.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    D.tokenArt(g, sz / 2, sz * 0.46, sz * 0.4, color, type, 0, false);
    return cv;
  }
  /** Besitzrechtkarte als HTML */
  function deedCard(i, G0, opt = {}) {
    const o = G0 ? G0.owner[i] : null, f = F[i], R = G0 ? (o != null ? E.rulesOf(G0, o) : G0.rules) : E.DEFAULT_RULES;
    const head = f.t === "street" ? h("div", { class: "mo-deed-h", style: { background: E.GROUPS[f.group].color, color: ["gelb", "hellblau"].includes(f.group) ? "#2a2116" : "#fff" } }, h("small", null, "Besitzrechtkarte"), h("b", null, f.name))
      : h("div", { class: "mo-deed-h plain" }, h("span", { class: "mo-deed-ic" }, f.t === "rail" ? "🚂" : f.icon === "power" ? "💡" : "🚰"), h("b", null, f.name));
    let body;
    if (f.t === "street") {
      const hp = E.GROUPS[f.group].house, n = G0 ? (G0.houses[i] || 0) : -1, mono = G0 && o != null && E.hasMonopoly(G0, o, f.group);
      const row = (label, v, on) => h("div", { class: "mo-dr" + (on ? " on" : "") }, h("span", null, label), h("b", null, fmt(v)));
      const hotelN = R.hotelAfter + 1;
      body = h("div", { class: "mo-deed-b" },
        row("Miete", f.rent[0], n === 0 && !mono), row(R.doubleRent ? "… mit allen Straßen der Farbe" : "… mit allen Straßen (keine Verdopplung)", f.rent[0] * (R.doubleRent ? 2 : 1), n === 0 && mono),
        [1, 2, 3, 4].filter(k => k <= R.hotelAfter).map(k => row("mit " + plural(k, "Haus", "Häusern"), f.rent[k], n === k)),
        row("mit Hotel", f.rent[5], n >= hotelN),
        h("div", { class: "mo-dsep" }),
        h("div", { class: "mo-dr small" }, h("span", null, "Haus kostet"), h("b", null, fmt(hp))),
        h("div", { class: "mo-dr small" }, h("span", null, "Hotel kostet"), h("b", null, fmt(hp) + " + " + R.hotelAfter + " Häuser")),
        h("div", { class: "mo-dr small" }, h("span", null, "Hypothek"), h("b", null, fmt(E.mortgageValue(i)))));
    } else if (f.t === "rail") {
      body = h("div", { class: "mo-deed-b" }, [1, 2, 3, 4].map(k => h("div", { class: "mo-dr" }, h("span", null, k === 1 ? "Miete" : "mit " + k + " Bahnhöfen"), h("b", null, fmt([25, 50, 100, 200][k - 1])))),
        h("div", { class: "mo-dsep" }), h("div", { class: "mo-dr small" }, h("span", null, "Hypothek"), h("b", null, fmt(100))));
    } else {
      body = h("div", { class: "mo-deed-b" }, h("p", { class: "mo-dtxt" }, "Besitzt du ein Werk, ist die Miete das Vierfache der gewürfelten Augen."), h("p", { class: "mo-dtxt" }, "Besitzt du beide Werke, ist sie das Zehnfache."),
        h("div", { class: "mo-dsep" }), h("div", { class: "mo-dr small" }, h("span", null, "Hypothek"), h("b", null, fmt(75))));
    }
    const foot = h("div", { class: "mo-deed-f" },
      h("span", null, "Preis " + fmt(f.price)),
      G0 && o != null ? h("span", { class: "mo-deed-o" }, h("i", { class: "is-dot", style: { background: G0.players[o].color } }), G0.players[o].name + (G0.mortgaged[i] ? " · Hypothek" : "")) : G0 ? h("span", { class: "is-muted" }, "Bank") : null);
    return h("div", { class: "mo-deed" + (opt.small ? " small" : "") + (G0 && G0.mortgaged[i] ? " mort" : "") }, head, body, foot);
  }
  /** Ereignis-/Gemeinschaftskarte */
  function eventCard(id) {
    const c = E.CARD_BY_ID[id], chance = id[0] === "c";
    return h("div", { class: "mo-ecard " + (chance ? "chance" : "chest") },
      h("div", { class: "mo-ecard-h" }, chance ? "Ereignis" : "Gemeinschaft"),
      h("div", { class: "mo-ecard-i" }, chance ? "?" : "💰"),
      h("div", { class: "mo-ecard-t" }, c.text));
  }
  /** kleine Farbmarke für eine Straße */
  const chip = (i, G0) => h("span", { class: "mo-chip" + (G0 && G0.mortgaged[i] ? " mort" : ""), title: F[i].name + (G0 && G0.mortgaged[i] ? " (Hypothek)" : ""), style: { background: fieldColor(i) } },
    G0 && G0.houses[i] ? (G0.houses[i] > G0.rules.hotelAfter ? "H" : String(G0.houses[i])) : "");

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
    return E.presetRules(c.rulesId);
  }
  /** Abweichungen für Bots im gewählten Regelwerk */
  function currentBot() {
    const c = rec.last;
    if (c.rulesId === "custom") return clone(c.bot || {});
    if (c.rulesId && c.rulesId.startsWith("saved:")) { const s = rec.rulesets.find(x => "saved:" + x.id === c.rulesId); if (s) return clone(s.bot || {}); }
    return {};
  }
  function rulesSummary(R, bot) {
    const D0 = E.DEFAULT_RULES, out = [];
    out.push("Startgeld " + fmt(R.startMoney));
    out.push("Los: " + fmt(R.salary) + (R.goDouble ? " (genau drauf: doppelt)" : ""));
    out.push(R.auction ? "Versteigerung" : "ohne Versteigerung");
    if (R.freeParking !== "none") out.push(R.freeParking === "pot500" ? "Frei Parken: Mitte + 500" : "Frei Parken: Steuern und Strafen");
    if (R.startDeeds) out.push(R.startDeeds + " Straßen zu Beginn");
    if (R.hotelAfter !== 4) out.push("Hotel nach " + R.hotelAfter + " Häusern");
    if (!R.evenBuild) out.push("bauen ohne Reihenfolge");
    out.push(R.limitHouses ? R.houses + " Häuser, " + R.hotels + " Hotels" : "Häuser unbegrenzt");
    if (!R.doubleRent) out.push("keine doppelte Miete");
    if (!R.rentInJail) out.push("im Gefängnis keine Miete");
    if (R.jailFine !== D0.jailFine) out.push("Gefängnis: " + fmt(R.jailFine));
    if (R.incomeTax !== D0.incomeTax || R.luxuryTax !== D0.luxuryTax) out.push("Steuern " + fmt(R.incomeTax) + " / " + fmt(R.luxuryTax));
    if (R.interest !== D0.interest) out.push("Zinsen " + R.interest + " %");
    if (!R.tripleJail) out.push("drei Pasche erlaubt");
    out.push(R.endMode === "last" ? "bis einer übrig ist" : R.endMode === "bankrupt" ? "Ende nach " + plural(R.endBankrupt, "Pleite", "Pleiten") : "Ende nach " + R.endRounds + " Runden");
    const bt = botTag(bot); if (bt) out.push(bt);
    return out;
  }

  // ===================================================================
  // Übersicht
  // ===================================================================
  function lobby() {
    const c = rec.last;
    const el = h("div", { class: "is-lobby" });
    el.appendChild(h("div", { class: "bw-herobox mo-herobox" }, heroBanner(), h("div", { class: "bw-herotitle" }, "Monopoly")));
    el.appendChild(h("div", { class: "is-hero" },
      h("p", { class: "is-lead" }, "Straßen kaufen, Häuser und Hotels bauen, Miete kassieren – und die anderen in die Pleite treiben. Das klassische Brett von der Badstraße bis zur Schlossallee, mit Versteigerungen, Handel und Hypotheken. Gegen Bots oder zu mehreren an einem Gerät, mit Hausregeln nach Wahl."),
      h("div", { class: "is-stat" }, rec.played ? rec.wins + (rec.wins === 1 ? " Sieg" : " Siege") + " aus " + rec.played + (rec.played === 1 ? " Spiel" : " Spielen") : "Noch kein Spiel gespielt")));
    if (rec.saved) {
      const S = rec.saved;
      el.appendChild(h("section", { class: "is-card is-resume" },
        h("div", null, h("b", null, "Gespeichertes Spiel"), h("div", { class: "is-muted" },
          "Runde " + S.round + " · " + S.players.map(p => p.name + (p.bankrupt ? " (pleite)" : " " + fmt(p.money))).join(", "))),
        h("div", { class: "is-row" },
          btn("Verwerfen", () => { if (confirm("Gespeichertes Spiel wirklich verwerfen?")) { rec.saved = null; persist(); show(lobby); } }),
          btn("Weiterspielen", () => { G = E.revive(rec.saved); show(gameScreen); }, "btn"))));
    }
    const seatsEl = h("div", { class: "is-seats" });
    const drawSeats = () => {
      seatsEl.textContent = "";
      c.seats.forEach((s, i) => {
        const usedC = new Set(c.seats.map(x => x.color));
        const sw = h("button", { class: "is-swatch", type: "button", title: "Farbe wechseln (" + E.PLAYER_COLORS[s.color].name + ")", style: { background: E.PLAYER_COLORS[s.color].c }, onclick: () => {
          for (let k = 1; k <= E.PLAYER_COLORS.length; k++) { const n = (s.color + k) % E.PLAYER_COLORS.length; if (!usedC.has(n)) { s.color = n; break; } }
          persist(); drawSeats();
        } });
        const tok = h("button", { class: "mo-tokbtn", type: "button", title: "Spielfigur: " + E.TOKEN_NAME[s.token] + " (wechseln)", onclick: () => {
          const used = new Set(c.seats.map(x => x.token));
          for (let k = 1; k <= E.TOKENS.length; k++) { const t = E.TOKENS[(E.TOKENS.indexOf(s.token) + k) % E.TOKENS.length]; if (!used.has(t)) { s.token = t; break; } }
          persist(); drawSeats();
        } }, tokenCv(E.PLAYER_COLORS[s.color].c, s.token, 26));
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
        seatsEl.appendChild(h("div", { class: "is-seat mo-seat" }, h("span", { class: "is-seatno" }, String(i + 1)), sw, tok, name, type, order, rm));
      });
      seatsEl.appendChild(h("label", { class: "is-inline is-startsel" }, "Wer beginnt? ",
        h("select", { class: "is-input", onchange: e => { c.startMode = e.target.value; persist(); } },
          h("option", { value: "random", selected: c.startMode !== "first" }, "Zufall"),
          h("option", { value: "first", selected: c.startMode === "first" }, (c.seats[0].name || "Spieler 1") + " (Platz 1), dann der Reihe nach"))));
      if (c.seats.length < 6) seatsEl.appendChild(btn("＋ Mitspieler", () => {
        const usedC = new Set(c.seats.map(x => x.color)), usedT = new Set(c.seats.map(x => x.token)), names = new Set(c.seats.map(x => x.name));
        c.seats.push({ name: BOT_NAMES.find(n => !names.has(n)) || "Bot", type: "bot", level: "normal", color: E.PLAYER_COLORS.findIndex((_, k) => !usedC.has(k)), token: E.TOKENS.find(t => !usedT.has(t)) });
        persist(); drawSeats();
      }, "btn subtle is-add"));
    };
    drawSeats();
    const rulesInfo = h("div", { class: "is-rules-info" }), howBox = h("div");
    const drawRulesInfo = () => {
      rulesInfo.textContent = "";
      const p = E.RULE_PRESETS.find(x => x.id === c.rulesId);
      if (p) rulesInfo.appendChild(h("div", { class: "is-muted" }, p.desc));
      rulesInfo.appendChild(h("div", { class: "is-tags" }, rulesSummary(currentRules(), currentBot()).map(t => h("span", { class: "is-tag" }, t))));
      howBox.textContent = ""; howBox.appendChild(howTo(currentRules()));
    };
    if (c.rulesId.startsWith("saved:") && !rec.rulesets.some(x => "saved:" + x.id === c.rulesId)) c.rulesId = "original";
    const rulesSel = h("select", { class: "is-input", onchange: e => { c.rulesId = e.target.value; persist(); drawRulesInfo(); } },
      h("optgroup", { label: "Vorlagen" }, E.RULE_PRESETS.map(p => h("option", { value: p.id, selected: c.rulesId === p.id }, p.name))),
      rec.rulesets.length ? h("optgroup", { label: "Eigene Regelwerke" }, rec.rulesets.map(s => h("option", { value: "saved:" + s.id, selected: c.rulesId === "saved:" + s.id }, s.name))) : null,
      c.rulesId === "custom" ? h("option", { value: "custom", selected: true }, "Angepasst (nicht gespeichert)") : null);
    drawRulesInfo();
    const speedSel = h("select", { class: "is-input", onchange: e => { c.speed = e.target.value; persist(); } },
      Object.entries(SPEED_NAME).map(([k, n]) => h("option", { value: k, selected: c.speed === k }, n)));
    el.appendChild(h("div", { class: "is-cols" },
      card("Mitspieler", seatsEl,
        h("h3", { class: "is-card-h" }, "Regeln"),
        h("div", { class: "is-row" }, rulesSel, btn("Anpassen …", () => show(rulesEditor))),
        rulesInfo,
        h("div", { class: "is-row" }, h("label", { class: "is-inline" }, "Bot-Tempo ", speedSel)),
        btn("Spiel starten", () => startGame(), "btn is-start")),
      card("Das Brett", material())));
    el.appendChild(howBox);
    { const hc = U.historyCard(h, rec.history, e => showStats(e, wrap)); if (hc) el.appendChild(hc); }
    wrap.appendChild(el);
  }
  function heroBanner() {
    const cv = h("canvas", { class: "bw-banner mo-banner", "aria-hidden": "true" });
    requestAnimationFrame(() => {
      if (!cv.isConnected) return;
      try {
        const B = E.newGame({ rules: E.presetRules("original"), players: [0, 1, 2, 3].map(i => ({ bot: true, name: "B" + i, color: E.PLAYER_COLORS[i].c, token: E.TOKENS[i] })), start: 0 });
        let k = 0; while (B.turn < 70 && B.phase !== "over" && k++ < 6000) { const a = E.botAction(B); if (!a || E.act(B, a)) break; }
        const w = cv.clientWidth || 600, hh = cv.clientHeight || 170;
        cv.width = Math.round(w * dpr); cv.height = Math.round(hh * dpr);
        const g = cv.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0);
        const z = Math.max(w / D.B, hh / 2.5), cam = { x: Math.max(D.B / 2, D.B - w / 2 / z), y: D.B - hh / 2 / z + 0.04, z };
        D.drawBoard(g, w, hh, { G: B, cam, t: 0, dpr });
      } catch (e) { console.warn(e); }
    });
    return cv;
  }
  function material() {
    return h("div", { class: "mo-mat" },
      h("div", { class: "mo-groups" }, E.GROUP_ORDER.map(g => h("div", { class: "mo-grp" },
        h("span", { class: "mo-grpc", style: { background: E.GROUPS[g].color } }),
        h("span", null, E.GROUP_FIELDS[g].map(i => F[i].name).join(", ")),
        h("small", null, E.GROUP_FIELDS[g].map(i => F[i].price).join(" / ") + " € · Haus " + E.GROUPS[g].house + " €")))),
      h("div", { class: "mo-grp" }, h("span", { class: "mo-grpc", style: { background: "#2d2a26" } }), h("span", null, "4 Bahnhöfe"), h("small", null, "je 200 € · Miete 25–200 €")),
      h("div", { class: "mo-grp" }, h("span", { class: "mo-grpc", style: { background: "#8f9aa3" } }), h("span", null, "Elektrizitäts- und Wasserwerk"), h("small", null, "je 150 € · 4× bzw. 10× Würfel")),
      h("div", { class: "mo-matcards" }, eventCard("c3"), eventCard("g9"), deedCard(39, null, { small: true })));
  }
  function howTo(R) {
    const li = (...t) => h("li", null, ...t);
    return h("details", { class: "is-card is-howto" },
      h("summary", null, "So wird gespielt (Kurzregeln)"),
      h("ul", null,
        li(h("b", null, "Ziel: "), R.endMode === "last" ? "Als Letzter übrig bleiben – alle anderen sind pleite." : "Am Ende am meisten besitzen: Geld, Straßen (mit Hypothek zur Hälfte) und Häuser zum Kaufpreis."),
        li(h("b", null, "Dein Zug: "), "Würfeln und vorrücken. Bei einem Pasch darfst du noch einmal würfeln" + (R.tripleJail ? " – beim dritten Pasch in Folge geht es ins Gefängnis." : ".") + " Über Los gibt es " + fmt(R.salary) + (R.goDouble ? ", genau auf Los das Doppelte." : ".")),
        li(h("b", null, "Kaufen: "), "Landest du auf einer freien Straße, einem Bahnhof oder Werk, darfst du sie zum Preis kaufen." + (R.auction ? " Willst du nicht, wird sie versteigert – alle dürfen mitbieten, auch du." : "")),
        li(h("b", null, "Miete: "), "Auf fremdem Besitz zahlst du Miete." + (R.doubleRent ? " Hat der Besitzer alle Straßen einer Farbe, verdoppelt sich die Miete auf unbebauten Straßen." : "") + " Bahnhöfe: 25 / 50 / 100 / 200 je nach Anzahl. Werke: 4× oder 10× die Augen." + (R.rentInJail ? "" : " Wer im Gefängnis sitzt, bekommt keine Miete.")),
        li(h("b", null, "Bauen: "), "Mit allen Straßen einer Farbe (ohne Hypothek) kannst du Häuser bauen" + (R.evenBuild ? " – gleichmäßig, auf jeder Straße der Farbe erst eins mehr als auf den anderen" : "") + ". Nach " + R.hotelAfter + " Häusern kommt ein Hotel." + (R.limitHouses ? " Die Bank hat nur " + R.houses + " Häuser und " + R.hotels + " Hotels." : "")),
        li(h("b", null, "Hypotheken: "), "Für Geld kannst du Besitz mit einer Hypothek belasten (halber Preis). Darauf gibt es keine Miete. Ablösen kostet " + R.interest + " % Zinsen extra."),
        li(h("b", null, "Gefängnis: "), "Zahle " + fmt(R.jailFine) + ", nutze eine Freikarte oder versuche einen Pasch. Nach dem " + R.jailTries + ". Fehlversuch zahlst du und ziehst."),
        li(h("b", null, "Handeln: "), "Straßen, Geld und Freikarten lassen sich jederzeit in deinem Zug tauschen. Auf einer Farbe mit Häusern geht das erst, wenn sie verkauft sind."),
        R.freeParking !== "none" ? li(h("b", null, "Frei Parken: "), "Steuern, Strafen und Gefängnisgeld kommen in die Mitte – wer auf Frei Parken landet, bekommt alles." + (R.freeParking === "pot500" ? " Danach legt die Bank 500 nach." : "")) : null,
        li(h("b", null, "Pleite: "), "Reicht dein Geld nicht, verkaufe Häuser (halber Preis) oder nimm Hypotheken auf. Geht das nicht, bist du pleite – dein Besitz geht an den, dem du Geld schuldest" + (R.auction ? " (bei der Bank: wird versteigert)." : ".")),
        R.startDeeds ? li(h("b", null, "Kurzspiel: "), "Zu Beginn kauft jeder " + R.startDeeds + " zufällige Straßen.") : null,
        li(h("b", null, "Bedienung: "), "Feld antippen = Besitzrechtkarte und Bauen. Leertaste oder R = würfeln, Enter = Zug beenden. Mausrad oder zwei Finger = zoomen.")),
      h("div", { class: "is-muted is-small" }, "Fan-Nachbau für den privaten Gebrauch, angelehnt an das Brettspiel „Monopoly“ (Hasbro). Ereignis- und Gemeinschaftskarten mit eigenen Texten."));
  }
  function startGame() {
    const c = rec.last;
    if (rec.saved && rec.saved.phase !== "over" && !confirm("Dein gespeichertes Spiel wird dabei ersetzt. Trotzdem ein neues Spiel starten?")) return;
    const players = c.seats.map((s, i) => ({ name: (s.name || "").trim() || (s.type === "bot" ? BOT_NAMES[i] : "Spieler " + (i + 1)), color: E.PLAYER_COLORS[s.color].c, token: s.token, bot: s.type === "bot", level: s.level }));
    G = E.newGame({ rules: currentRules(), bot: currentBot(), players, start: c.startMode === "first" ? 0 : null });
    rec.saved = G; persist();
    show(gameScreen);
  }

  // ===================================================================
  // Regel-Editor
  // ===================================================================
  /** Abschnitte des Regel-Editors (Lobby und im Spiel) */
  function ruleSections(K) {
    const { num, chk, sel, sec } = K;
    return [
      sec("Geld",
        num("Startgeld", "startMoney", 0, 20000, "je Spieler"),
        num("Gehalt über Los", "salary", 0, 2000),
        chk("Genau auf Los: doppeltes Gehalt", "goDouble", "beliebte Hausregel"),
        num("Einkommensteuer", "incomeTax", 0, 2000),
        num("Zusatzsteuer", "luxuryTax", 0, 2000),
        sel("Frei Parken", "freeParking", [["none", "nur ein Ruhefeld (Original)"], ["pot", "Steuern und Strafen in die Mitte"], ["pot500", "Mitte, danach 500 von der Bank"]])),
      sec("Kaufen & Miete",
        chk("Versteigerung", "auction", "wer nicht kauft, löst eine Versteigerung aus"),
        num("Straßen zu Beginn", "startDeeds", 0, 5, "zufällig, werden bezahlt (Kurzspiel)"),
        chk("Doppelte Miete mit allen Straßen einer Farbe", "doubleRent", "auf unbebauten Straßen"),
        chk("Im Gefängnis Miete kassieren", "rentInJail", "wer sitzt, bekommt trotzdem Miete"),
        num("Hypothekenzinsen", "interest", 0, 50, "Prozent beim Ablösen")),
      sec("Bauen",
        chk("Gleichmäßig bauen", "evenBuild", "erst überall ein Haus mehr"),
        num("Häuser bis zum Hotel", "hotelAfter", 1, 4),
        chk("Häuser und Hotels begrenzt", "limitHouses"),
        num("Häuser in der Bank", "houses", 4, 99),
        num("Hotels in der Bank", "hotels", 1, 40)),
      sec("Gefängnis",
        num("Freikaufen kostet", "jailFine", 0, 500),
        num("Versuche für einen Pasch", "jailTries", 1, 5),
        chk("Drei Pasche in Folge: Gefängnis", "tripleJail")),
      sec("Spielende",
        sel("Das Spiel endet", "endMode", [["last", "wenn nur noch einer übrig ist"], ["bankrupt", "nach einer Anzahl Pleiten"], ["rounds", "nach einer Anzahl Runden"]]),
        num("Pleiten bis zum Ende", "endBankrupt", 1, 5, "dann gewinnt der Reichste"),
        num("Runden bis zum Ende", "endRounds", 3, 200, "dann gewinnt der Reichste"))
    ];
  }
  function rulesEditor() {
    const c = rec.last;
    const draft = clone(currentRules()), bot = currentBot();
    const editing = c.rulesId.startsWith("saved:") ? rec.rulesets.find(x => "saved:" + x.id === c.rulesId) : null;
    let name = editing ? editing.name : "Meine Regeln";
    const K = ruleKit(h, { draft, bot, split: E.SPLIT_RULES });
    const out = () => ({ rules: E.normalizeRules(draft), bot: tidyBot(E.normalizeRules(draft), bot) });
    wrap.appendChild(h("div", { class: "is-redit" },
      h("div", { class: "is-head" }, btn("← Zurück", () => show(lobby)), h("div", { class: "is-title sm" }, "Regeln anpassen")),
      splitNote(h),
      h("div", { class: "is-rgrid" }, ruleSections(K)),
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
          }, editing ? "btn ghost" : "btn")))));
  }

  // ===================================================================
  // Spiel
  // ===================================================================
  function gameScreen() {
    const cfg = rec.last;
    let cam = null, fitZ = 0, raf = 0, dirty = true, botTimer = null, toastTimer = null;
    let selField = null, hoverField = null, userModal = null, modalKey = null, countedOver = G.phase === "over", overAt = 0, overDismissed = false;
    let animUntil = 0, cardTimer = null, seenLog = G.log.length;
    const anim = { dice: null, tokens: {}, moves: [], hl: new Map() };
    const animOn = () => cfg.anim !== false;

    const canvas = h("canvas", { class: "bw-canvas" });
    const banner = h("div", { class: "is-banner" });
    const toastEl = h("div", { class: "is-toast", hidden: true });
    const tipEl = h("div", { class: "zg-tip", hidden: true });
    const cardEl = h("div", { class: "mo-cardpop", hidden: true });
    const sheetEl = h("div", { class: "mo-sheet", hidden: true });
    const modalEl = h("div", { class: "is-modal", hidden: true });
    const zoomEl = h("div", { class: "bw-zoom" },
      btn("＋", () => zoomBy(1.3), "bw-zb", { title: "Hineinzoomen" }),
      btn("－", () => zoomBy(1 / 1.3), "bw-zb", { title: "Herauszoomen" }),
      btn("⌖", () => { cam = D.fitCam(bw(), bh()); fitZ = cam.z; dirty = true; }, "bw-zb", { title: "Ganzes Brett" }));
    const boardEl = h("div", { class: "is-board bw-board mo-board" }, canvas, banner, zoomEl, tipEl, cardEl, sheetEl, toastEl, modalEl);
    const playersEl = h("div", { class: "is-players" });
    const actionsEl = h("div", { class: "is-hand mo-actions" });
    const infoEl = h("div", { class: "is-hand mo-info" });
    const logEl = h("div", { class: "is-log" });
    const side = h("div", { class: "is-side mo-side" }, playersEl, actionsEl, infoEl, h("details", { class: "is-logwrap", open: true }, h("summary", null, "Verlauf"), logEl));
    const soundBtn = btn("", () => { cfg.sound = cfg.sound === false; cfgSound(); syncSoundBtn(); persist(); audio.unlock(); audio.play("click"); }, "btn ghost sm", { title: "Ton an/aus" });
    const syncSoundBtn = () => { soundBtn.textContent = cfg.sound === false ? "🔇" : "🔊"; };
    syncSoundBtn();
    const fullBtn = btn("⛶ Vollbild", () => toggleFull(), "btn ghost sm");
    const top = h("div", { class: "is-gtop" },
      btn("← Übersicht", () => show(lobby), "btn ghost sm"),
      h("div", { class: "is-gname" }, "Monopoly"),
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

    const who = () => (G.who != null ? G.who : G.cur);
    const humanNow = () => G.phase !== "over" && !G.players[who()].bot;
    const busy = () => performance.now() < animUntil;
    const humanReady = () => humanNow() && !busy();
    /** Wer verwaltet gerade (Bauen, Hypotheken)? Nur Menschen */
    const mgr = () => { const m = E.managerOf(G); return m != null && !G.players[m].bot ? m : null; };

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
      cam.z *= f; D.clampCam(cam, w, hh);
      const [nx, ny] = D.toWorld(cam, w, hh, px, py);
      cam.x += wx - nx; cam.y += wy - ny; D.clampCam(cam, w, hh);
      dirty = true;
    }
    canvas.addEventListener("wheel", e => { e.preventDefault(); const r = canvas.getBoundingClientRect(); zoomBy(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
    const ptrs = new Map();
    let drag = null, pinch = null;
    const pos = e => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    canvas.addEventListener("contextmenu", e => e.preventDefault());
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
        if (drag.moved && cam.z > fitZ * 1.02) { cam.x -= (p[0] - drag.last[0]) / cam.z; cam.y -= (p[1] - drag.last[1]) / cam.z; D.clampCam(cam, bw(), bh()); dirty = true; tipEl.hidden = true; }
        drag.last = p;
        if (drag.moved) return;
      }
      if ((e.pointerType || "mouse") === "mouse") hoverAt(p);
    });
    const end = e => {
      const wasDrag = drag && drag.moved, p = pos(e);
      ptrs.delete(e.pointerId);
      if (ptrs.size < 2) pinch = null;
      if (drag && !wasDrag && ptrs.size === 0) clickAt(p);
      if (ptrs.size === 0) drag = null;
    };
    canvas.addEventListener("pointerup", end);
    canvas.addEventListener("pointercancel", e => { ptrs.delete(e.pointerId); drag = null; pinch = null; });
    canvas.addEventListener("pointerleave", () => { if (!drag) { hoverField = null; tipEl.hidden = true; dirty = true; } });
    const fieldUnder = p => { const [x, y] = D.toWorld(cam, bw(), bh(), p[0], p[1]); return D.fieldAt(x, y); };
    function fieldTip(i) {
      const f = F[i], o = G.owner[i];
      let t = f.name;
      if (f.price) t += " · " + fmt(f.price) + (o != null ? " · " + G.players[o].name + (G.mortgaged[i] ? " (Hypothek)" : " · Miete " + fmt(E.rentOf(G, i, 7))) : " · frei");
      const here = G.players.filter(P => !P.bankrupt && P.pos === i).map(P => P.name);
      if (here.length) t += " · " + here.join(", ");
      return t;
    }
    function hoverAt(p) {
      const i = fieldUnder(p);
      if (i !== hoverField) { hoverField = i; dirty = true; }
      if (i == null) { tipEl.hidden = true; canvas.style.cursor = ""; return; }
      tipEl.textContent = fieldTip(i); tipEl.hidden = false;
      tipEl.style.left = Math.min(bw() - tipEl.offsetWidth - 8, p[0] + 14) + "px";
      tipEl.style.top = Math.max(6, p[1] - 34) + "px";
      canvas.style.cursor = F[i].price ? "pointer" : "";
    }
    function clickAt(p) {
      audio.unlock();
      const i = fieldUnder(p);
      if (!cardEl.hidden) { hideCard(); }
      if (i == null) { if (selField != null) { selField = null; renderInfo(); dirty = true; } return; }
      selField = selField === i ? null : i;
      audio.play("click");
      renderInfo(); dirty = true;
    }

    // ---------- Aktionen ----------
    function humanAct(a) {
      const pre = G.players.map(P => P.pos);
      const err = E.act(G, a);
      if (err) { toast(err); audio.play("error"); return false; }
      after(pre);
      return true;
    }
    function after(pre) {
      if (G.phase === "over" && !countedOver) {
        countedOver = true; rec.played++;
        if (G.winners.some(i => !G.players[i].bot)) rec.wins++;
        rec.saved = null; rec.history = pushHistory(rec.history, statsView(G)); overAt = performance.now() + 2200;
        setTimeout(() => { if (!destroyed) syncModal(); }, 2300);
      } else if (G.phase !== "over") rec.saved = G;
      persist();
      processFx((G.fx || []).slice(), pre);
      render();
      scheduleBots();
    }

    // ---------- Bots ----------
    function scheduleBots() {
      if (botTimer || destroyed || G.phase === "over" || !G.players[who()].bot) return;
      const base = SPEED[cfg.speed] || 850;
      const wait = Math.max(0, animUntil - performance.now());
      const delay = wait + (G.phase === "auction" ? Math.round(base * 0.55) : G.phase === "offer" ? base + 300 : base);
      botTimer = setTimeout(() => {
        botTimer = null;
        if (destroyed || !canvas.isConnected || G.phase === "over" || !G.players[who()].bot) return;
        if (ctx.blocked() || userModal || statsOpen) { botTimer = setTimeout(() => { botTimer = null; scheduleBots(); }, 400); return; }
        if (busy()) { scheduleBots(); return; }
        const a = E.botAction(G), pre = G.players.map(P => P.pos);
        let err = a ? E.act(G, a) : "keine Aktion";
        if (err) {
          console.warn("Bot-Fehler", a, err);
          const fb = { roll: "roll", post: "end", buy: "decline", auction: "pass", debt: "bankrupt", offer: "respond" }[G.phase];
          err = fb ? E.act(G, { type: fb, accept: false }) : err;
        }
        if (err) { toast("Bot hängt: " + err); return; }
        after(pre);
      }, delay);
    }
    cleanups.push(() => { clearTimeout(botTimer); botTimer = null; clearTimeout(cardTimer); });

    // ---------- Animationen & Töne ----------
    const center = el => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
    function worldClient(x, y) { const r = canvas.getBoundingClientRect(); const [sx, sy] = D.toScreen(cam, bw(), bh(), x, y); return [r.left + sx, r.top + sy]; }
    const plEl = p => playersEl.querySelector('[data-p="' + p + '"]');
    function bump(el) { if (!el) return; el.classList.remove("is-bump"); void el.offsetWidth; el.classList.add("is-bump"); }
    function cellMid(i) { const r = D.cellRect(i); return [r.x + r.w / 2, r.y + r.h / 2]; }
    /** Geldbetrag fliegt von a nach b (Bildschirmpunkte) */
    function flyMoney(from, to, text, color, delay, onEnd) {
      if (!animOn()) { setTimeout(() => onEnd && onEnd(), delay); return; }
      const chipEl = h("div", { class: "is-flychip mo-flym", style: { left: from[0] + "px", top: from[1] + "px", background: color } }, text);
      flyEl.appendChild(chipEl);
      const dx = to[0] - from[0], dy = to[1] - from[1];
      const a = chipEl.animate([
        { transform: "translate(-50%,-50%) scale(.5)", opacity: 0 },
        { transform: "translate(-50%,-50%) scale(1.1)", opacity: 1, offset: 0.2 },
        { transform: "translate(calc(-50% + " + dx + "px), calc(-50% + " + dy + "px)) scale(.85)", opacity: 0.95 }
      ], { duration: 1000, delay, easing: "ease-in-out", fill: "both" });
      a.onfinish = () => { chipEl.remove(); onEnd && onEnd(); };
    }
    const bankPt = () => worldClient(D.B / 2, D.B / 2);
    const plPt = p => { const el = plEl(p); return el ? center(el) : bankPt(); };
    function showCard(id) {
      cardEl.textContent = "";
      cardEl.appendChild(eventCard(id));
      cardEl.hidden = false;
      cardEl.classList.remove("in"); void cardEl.offsetWidth; cardEl.classList.add("in");
      clearTimeout(cardTimer);
      cardTimer = setTimeout(hideCard, Math.max(3200, (SPEED[cfg.speed] || 850) * 3.5));
    }
    function hideCard() { clearTimeout(cardTimer); cardEl.hidden = true; }
    cardEl.addEventListener("click", hideCard);
    /** Weg einer Figur: Feld für Feld (steps) oder im Bogen (jump) */
    const stepMs = () => cfg.speed === "fast" ? 90 : cfg.speed === "slow" ? 180 : 130;
    function moveAnim(p, from, to, steps, delay, jump) {
      const n = jump ? 1 : Math.abs(steps), per = jump ? 520 : stepMs();
      anim.moves.push({ p, from, to, n, dir: Math.sign(steps) || 1, start: performance.now() + delay, per, jump });
      if (!jump) for (let k = 0; k < n; k++) setTimeout(() => audio.play("hop"), delay + (k + 0.8) * per);
      else setTimeout(() => audio.play("whoosh"), delay);
      return n * per;
    }
    function processFx(list, pre) {
      let d = 0;
      const now = performance.now(), at = (pre || G.players.map(P => P.pos)).slice(), on = animOn();
      for (const e of list) {
        switch (e.k) {
          case "dice":
            if (on) anim.dice = { d: e.d, start: now + d };
            setTimeout(() => audio.play("roll"), d);
            if (on) d += 700;
            break;
          case "move":
            if (on && e.steps) d += moveAnim(e.p, e.from, e.to, e.steps, d, Math.abs(e.steps) > 12) + 100;
            at[e.p] = e.to;
            break;
          case "jail":
            if (on && at[e.p] !== E.JAIL) d += moveAnim(e.p, at[e.p], E.JAIL, 1, d + 150, true) + 150;
            at[e.p] = E.JAIL;
            setTimeout(() => audio.play("jail"), d);
            d += on ? 300 : 0;
            break;
          case "card":
            setTimeout(() => { showCard(e.id); audio.play("draw"); }, d);
            d += on ? 1400 : 0;
            break;
          case "free": setTimeout(() => audio.play("bell"), d); break;
          case "get":
            flyMoney(bankPt(), plPt(e.p), "+" + fmt(e.amount), "#2f8a45", d, () => { bump(plEl(e.p)); audio.play(e.why === "pot" ? "cash" : "coins"); });
            if (on) d += 150;
            break;
          case "pay": {
            const to = e.to != null ? plPt(e.to) : e.why === "tax" || e.why === "jail" || e.why === "card" ? (G.rules.freeParking !== "none" ? worldClient(D.B / 2 - 2.0, D.B / 2 - 2.45) : bankPt()) : bankPt();
            flyMoney(plPt(e.from), to, "−" + fmt(e.amount), e.to != null ? G.players[e.to].color : "#9a3a2a", d, () => { bump(plEl(e.from)); if (e.to != null) bump(plEl(e.to)); audio.play(e.why === "rent" ? "cash" : "coins"); });
            if (on) d += 200;
            break;
          }
          case "buy":
            setTimeout(() => { audio.play(e.auction ? "gavel" : "cash"); anim.hl.set(e.field, performance.now() + 1400); dirty = true; }, d);
            flyMoney(plPt(e.p), worldClient(...cellMid(e.field)), "−" + fmt(e.amount), "#9a3a2a", d, () => bump(plEl(e.p)));
            if (on) d += 250;
            break;
          case "build": setTimeout(() => { audio.play(e.hotel ? "hotel" : "build"); anim.hl.set(e.field, performance.now() + 900); dirty = true; }, d); break;
          case "sell": case "mortgage": setTimeout(() => audio.play("discard"), d); break;
          case "unmortgage": setTimeout(() => audio.play("coins"), d); break;
          case "auction": setTimeout(() => audio.play("horn"), d); break;
          case "bid": audio.play("offer"); break;
          case "passbid": audio.play("soft"); break;
          case "offer": audio.play("offer"); break;
          case "trade": setTimeout(() => { audio.play("island"); bump(plEl(e.from)); bump(plEl(e.to)); }, d); toast(G.players[e.from].name + " und " + G.players[e.to].name + " handeln."); break;
          case "decline": toast(G.players[e.to].name + " lehnt das Angebot ab."); audio.play("error"); break;
          case "forgive": setTimeout(() => { toast(G.players[e.from].name + " erlässt " + G.players[e.to].name + " " + fmt(e.amount) + " Schulden."); audio.play("cash"); bump(plEl(e.to)); }, d); break;
          case "tradeFail": toast("Der Handel klappt nicht mehr: " + e.err); break;
          case "bankrupt": setTimeout(() => { audio.play("broke"); bump(plEl(e.p)); toast(G.players[e.p].name + " ist pleite!", true); }, d); d += on ? 500 : 0; break;
          case "turn": setTimeout(() => { if (!G.players[e.p].bot) audio.play("turn"); }, d); break;
          case "over": setTimeout(() => audio.play("win"), d + 600); break;
        }
      }
      if (d) { animUntil = Math.max(animUntil, now + d); setTimeout(() => { if (!destroyed) render(); }, d + 40); }
      dirty = true;
    }
    /** Figuren-Positionen während der Bewegung */
    function tokenOverrides(t) {
      const out = {};
      anim.moves = anim.moves.filter(m => t < m.start + m.n * m.per + 80);
      for (const m of anim.moves) {
        if (out[m.p]) continue;
        if (t < m.start) { const [x, y] = D.tokenSpot(m.from, 0, 1); out[m.p] = { x, y, lift: 0 }; continue; }
        const k = (t - m.start) / m.per;
        if (k >= m.n) continue;
        if (m.jump) {
          const a = D.tokenSpot(m.from, 0, 1), b = D.tokenSpot(m.to, 0, 1, m.to === E.JAIL && G.players[m.p].jail), e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
          out[m.p] = { x: a[0] + (b[0] - a[0]) * e, y: a[1] + (b[1] - a[1]) * e, lift: Math.sin(k * Math.PI) * 1.6 };
          continue;
        }
        const step = Math.floor(k), f = k - step;
        const c0 = ((m.from + step * m.dir) % 40 + 40) % 40, c1 = ((c0 + m.dir) % 40 + 40) % 40;
        const a = D.tokenSpot(c0, 0, 1), b = D.tokenSpot(c1, 0, 1);
        out[m.p] = { x: a[0] + (b[0] - a[0]) * f, y: a[1] + (b[1] - a[1]) * f, lift: Math.sin(f * Math.PI) * 0.6 };
      }
      return out;
    }

    // ---------- Zeichnen ----------
    /** Anzeigen (Banner, Zoom, Versteigerung) in die Brettmitte legen, solange nicht gezoomt ist */
    let lastPlace = "";
    function placeOverlays(w, hh) {
      const zoomed = cam.z > fitZ * 1.02;
      const [x0, y0] = D.toScreen(cam, w, hh, 0, 0), s = D.B * cam.z;
      const key = zoomed ? "z" : Math.round(x0) + "," + Math.round(y0) + "," + Math.round(s);
      if (key === lastPlace) return;
      lastPlace = key;
      boardEl.classList.toggle("mo-zoomed", zoomed);
      if (!zoomed) {
        const st = boardEl.style;
        st.setProperty("--bx", x0 + "px"); st.setProperty("--by", y0 + "px"); st.setProperty("--bs", s + "px");
        st.setProperty("--bi", (s * D.C / D.B) + "px");
      }
    }
    function frame() {
      raf = requestAnimationFrame(frame);
      const w = bw(), hh = bh();
      if (!w || !hh) return;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(hh * dpr)) {
        canvas.width = Math.round(w * dpr); canvas.height = Math.round(hh * dpr);
        const wasFit = !cam || Math.abs(cam.z - fitZ) < 0.01;
        fitZ = D.fitCam(w, hh).z;
        if (wasFit) cam = D.fitCam(w, hh); else D.clampCam(cam, w, hh);
        dirty = true;
      }
      const t = performance.now();
      const moving = anim.moves.length > 0, rolling = anim.dice && t - anim.dice.start < 700, pulse = selField != null || anim.hl.size;
      if (!dirty && !moving && !rolling && !pulse) return;
      dirty = false;
      for (const [i, until] of anim.hl) if (t > until) anim.hl.delete(i);
      placeOverlays(w, hh);
      const g = canvas.getContext("2d");
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const diceShow = anim.dice ? { d: anim.dice.d, roll: t < anim.dice.start ? 0.01 : Math.min(1, (t - anim.dice.start) / 650) } : G.dice ? { d: G.dice } : null;
      if (diceShow && diceShow.roll >= 1) diceShow.roll = 0;
      const hl = [...anim.hl.keys()];
      if (G.phase === "buy" && G.buy != null) hl.push(G.buy);
      if (G.phase === "auction" && G.auction) hl.push(G.auction.field);
      D.drawBoard(g, w, hh, { G, cam, t, hover: hoverField, sel: selField, tokens: tokenOverrides(t), dice: diceShow, active: G.phase !== "over" ? G.cur : null, hl, dpr });
    }
    raf = requestAnimationFrame(frame);
    cleanups.push(() => cancelAnimationFrame(raf));

    // ---------- Anzeigen ----------
    function toast(text, strong = false) {
      if (!text) return;
      text = E.duText(text);   // wer „Du“ heißt, wird auch so angesprochen
      toastEl.textContent = text; toastEl.hidden = false; toastEl.classList.toggle("strong", strong);
      clearTimeout(toastTimer); toastTimer = setTimeout(() => { toastEl.hidden = true; }, 2600);
    }
    function render() {
      if (destroyed) return;
      renderBanner(); if (!busy() || !playersEl.firstChild) renderPlayers(); renderActions(); renderSheet(); renderInfo(); renderLog(); syncModal();
      dirty = true;
    }
    function phaseText() {
      const p = who(), P = G.players[p];
      if (G.phase === "over") return "Spielende";
      if (busy() && !P.bot) return "…";
      const bot = P.bot;
      switch (G.phase) {
        case "roll": return P.jail ? (bot ? "sitzt im Gefängnis …" : "im Gefängnis – zahlen, Freikarte oder Pasch würfeln") : bot ? "würfelt …" : (G.rolled ? "Pasch! Noch einmal würfeln" : "würfeln");
        case "buy": return bot ? "überlegt, ob gekauft wird …" : F[G.buy].name + " kaufen?";
        case "auction": return bot ? "bietet …" : "Versteigerung – bieten oder aussteigen";
        case "debt": return bot ? "beschafft Geld …" : "Geld beschaffen: " + fmt(G.debts[0].amount) + " fällig";
        case "post": return bot ? "ist am Zug …" : "verwalten, handeln oder Zug beenden";
        case "offer": return bot ? "prüft ein Angebot …" : "Angebot von " + G.players[G.offer.from].name;
      }
      return "";
    }
    function renderBanner() {
      banner.textContent = "";
      if (G.phase === "over") { put(banner, h("b", null, "🏆 " + G.winners.map(i => G.players[i].name).join(" & ") + (G.winners.length > 1 ? " gewinnen" : " gewinnt"))); return; }
      const P = G.players[who()];
      put(banner, h("span", { class: "is-dot", style: { background: P.color } }), h("b", null, P.name), h("span", null, " · " + phaseText()), h("span", { class: "mo-round" }, "Runde " + G.round));
    }
    function renderPlayers() {
      playersEl.textContent = "";
      G.players.forEach((P, p) => {
        const props = E.owns(G, p);
        const groups = [...E.GROUP_ORDER.map(g => E.GROUP_FIELDS[g]), E.RAILS, E.UTILS].map(list => list.filter(i => props.includes(i))).filter(l => l.length);
        const b = E.buildings(G, p);
        const el = h("div", { class: "is-pl mo-pl" + (p === G.cur && G.phase !== "over" ? " cur" : "") + (p === who() && p !== G.cur ? " act" : "") + (P.bankrupt ? " out" : ""), "data-p": String(p) },
          tokenCv(P.color, P.token, 30),
          h("div", { class: "is-pl-main" },
            h("div", { class: "is-pl-name" }, P.name, P.bot ? h("small", null, P.level === "easy" ? "Bot (leicht)" : "Bot") : null,
              P.jail ? h("span", { class: "mo-badge", title: "im Gefängnis" }, "🔒") : null, P.cards.length ? h("span", { class: "mo-badge", title: "Gefängnis-Freikarte" }, "🎟️" + (P.cards.length > 1 ? "×" + P.cards.length : "")) : null,
              P.bankrupt ? h("span", { class: "mo-badge out" }, "pleite") : null),
            P.bankrupt ? null : h("div", { class: "mo-props" }, groups.map(l => h("span", { class: "mo-pgrp" }, l.map(i => chip(i, G))))),
            P.bankrupt || (!b.houses && !b.hotels) ? null : h("div", { class: "is-pl-stats" }, b.houses ? "🏠 " + b.houses : null, b.hotels ? " 🏨 " + b.hotels : null)),
          h("div", { class: "is-vp mo-money" + (P.money < 100 && !P.bankrupt ? " low" : "") }, P.bankrupt ? "—" : fmt(P.money)));
        el.addEventListener("click", () => { if (P.bankrupt) return; toast(P.name + ": " + fmt(P.money) + " · Vermögen " + fmt(E.wealth(G, p)) + " · " + plural(props.length, "Besitz", "Besitztümer")); });
        playersEl.appendChild(el);
      });
    }
    function renderActions() {
      const box = actionsEl; box.textContent = "";
      if (G.phase === "over") {
        put(box, h("div", { class: "is-hand-h" }, "Spielende"), btn("Ergebnis zeigen", () => { modalKey = null; syncModal(true); }, "btn"));
        return;
      }
      const p = who(), P = G.players[p];
      if (P.bot) { put(box, h("div", { class: "is-wait" }, h("span", { class: "is-dot", style: { background: P.color } }), P.name + " " + phaseText())); return; }
      if (busy()) { put(box, h("div", { class: "is-wait" }, "…")); return; }
      const R = E.rulesOf(G, p), manageBtns = () => h("div", { class: "is-row is-wrap" },
        btn("🏠 Verwalten", () => openUser("manage"), "btn ghost", { disabled: !E.owns(G, p).length }),
        btn("🤝 Handeln", () => openUser("trade"), "btn ghost", { disabled: !["roll", "post", "buy", "debt"].includes(G.phase) }));
      switch (G.phase) {
        case "roll":
          put(box, h("div", { class: "is-hand-h" }, P.name + (P.jail ? " – im Gefängnis" : G.rolled ? " – Pasch!" : " ist am Zug")));
          if (P.jail) put(box, h("div", { class: "is-muted is-small" }, "Versuch " + (P.jailTries + 1) + " von " + R.jailTries + ". Würfelst du einen Pasch, kommst du frei."),
            h("div", { class: "is-row is-wrap" },
              btn("Freikaufen (" + fmt(R.jailFine) + ")", () => humanAct({ type: "jailPay" }), "btn ghost", { disabled: P.money < R.jailFine }),
              P.cards.length ? btn("🎟️ Freikarte nutzen", () => humanAct({ type: "jailCard" }), "btn ghost") : null));
          put(box, btn(P.jail ? "🎲 Pasch versuchen" : "🎲 Würfeln", () => humanAct({ type: "roll" }), "btn is-big"), manageBtns());
          break;
        case "buy": {
          const i = G.buy, f = F[i], can = P.money >= f.price;
          // GEÄNDERT: Knöpfe zuerst – am Handy ohne Scrollen erreichbar, die Karte darunter
          put(box, h("div", { class: "is-hand-h" }, f.name + " ist frei"),
            h("div", { class: "is-row is-wrap" },
              btn("Kaufen für " + fmt(f.price), () => humanAct({ type: "buy" }), "btn", { disabled: !can }),
              btn(R.auction ? "Versteigern" : "Nicht kaufen", () => humanAct({ type: "decline" }), "btn ghost")),
            !can ? h("div", { class: "is-warn" }, "Dir fehlen " + fmt(f.price - P.money) + ". Mit Hypotheken, Hausverkäufen oder einem Handel kannst du Geld beschaffen – danach kannst du kaufen.") : null,
            buyHint(i, p),
            deedCard(i, G, { small: true }),
            manageBtns());
          break;
        }
        case "auction":
          put(box, h("div", { class: "is-hand-h" }, "Versteigerung"), h("div", { class: "is-muted is-small" }, "Bieten und Aussteigen geht unten auf dem Brett."));
          break;
        case "debt": {
          const d = G.debts[0], liq = E.liquidity(G, p);
          put(box, h("div", { class: "is-hand-h" }, "💸 Du schuldest " + fmt(d.amount) + (d.to != null ? " an " + G.players[d.to].name : " der Bank")),
            h("div", { class: "is-muted is-small" }, "Bargeld " + fmt(P.money) + ". Verkaufe Häuser oder nimm Hypotheken auf – sobald genug da ist, wird automatisch bezahlt. Höchstens beschaffbar: " + fmt(liq) + "."),
            liq < d.amount ? h("div", { class: "is-warn" }, "Selbst mit allem reicht es nicht. Vielleicht hilft noch ein Handel – sonst bleibt nur der Bankrott.") : null,
            d.to != null ? btn("🤝 Mit " + G.players[d.to].name + " über die Schulden verhandeln", () => openUser("trade"), "btn") : null,
            manageBtns(),
            btn("Bankrott erklären", () => { if (confirm("Wirklich aufgeben? Dein Besitz geht an " + (d.to != null ? G.players[d.to].name : "die Bank") + ".")) humanAct({ type: "bankrupt" }); }, "btn ghost mo-danger"));
          break;
        }
        case "post":
          put(box, h("div", { class: "is-hand-h" }, P.name + " – Zug fertig?"), btn("Zug beenden ⏎", () => humanAct({ type: "end" }), "btn is-big"), manageBtns());
          break;
        case "offer": put(box, h("div", { class: "is-hand-h" }, "Handelsangebot"), h("div", { class: "is-muted is-small" }, "Siehe Fenster.")); break;
      }
    }
    /** Kurzer Hinweis beim Kauf: vervollständigt er eine Farbe, blockiert er jemanden? */
    function buyHint(i, p) {
      const f = F[i];
      const list = f.group ? E.GROUP_FIELDS[f.group] : f.t === "rail" ? E.RAILS : E.UTILS;
      const mine = list.filter(j => G.owner[j] === p).length;
      const others = [...new Set(list.filter(j => j !== i && G.owner[j] != null && G.owner[j] !== p).map(j => G.owner[j]))];
      let t = null;
      if (f.group && mine === list.length - 1) t = "✨ Damit hast du alle Straßen der Farbe " + E.GROUPS[f.group].name + " – dann kannst du bauen.";
      else if (f.group && others.length === 1 && list.filter(j => G.owner[j] === others[0]).length === list.length - 1) t = "🛑 " + G.players[others[0]].name + " fehlt nur noch diese Straße zur ganzen Farbe.";
      else if (f.t === "rail" && mine) t = "🚂 Dein " + (mine + 1) + ". Bahnhof – Miete dann " + fmt([25, 50, 100, 200][mine]) + ".";
      else if (f.t === "util" && mine) t = "💡 Dein zweites Werk – Miete dann das Zehnfache der Augen.";
      else if (f.group && mine) t = "Du hast schon " + mine + " von " + list.length + " Straßen dieser Farbe.";
      return t ? h("div", { class: "mo-buyhint" }, t) : null;
    }
    /** Versteigerung unten auf dem Brett */
    function renderSheet() {
      sheetEl.textContent = "";
      if (G.phase !== "auction" || !G.auction) { sheetEl.hidden = true; return; }
      const A = G.auction, f = F[A.field], p = who(), P = G.players[p];
      const lead = A.bidder != null ? G.players[A.bidder] : null;
      put(sheetEl,
        h("div", { class: "mo-auc-h" }, h("span", { class: "mo-chip big", style: { background: fieldColor(A.field) } }), h("b", null, "Versteigerung: " + f.name), h("span", { class: "is-muted" }, " (Preis " + fmt(f.price) + ")")),
        h("div", { class: "mo-auc-st" }, lead ? ["Höchstgebot ", h("b", null, fmt(A.high)), " von ", h("span", { class: "is-dot", style: { background: lead.color } }), " " + lead.name] : "Noch kein Gebot",
          h("span", { class: "mo-auc-who" }, " · dabei: " + A.active.map(q => G.players[q].name).join(", "))));
      if (!P.bot && !busy()) {
        let amount = A.high + (A.high < 100 ? 10 : 20);
        const inp = h("input", { class: "is-input is-num mo-bidin", type: "number", min: String(A.high + 1), max: String(P.money), value: String(Math.min(P.money, amount)) });
        const bid = v => humanAct({ type: "bid", amount: v });
        put(sheetEl, h("div", { class: "mo-auc-row" },
          h("span", null, h("span", { class: "is-dot", style: { background: P.color } }), " " + P.name + " (" + fmt(P.money) + "):"),
          [1, 10, 50, 100].map(k => btn("+" + k, () => bid(A.high + k), "btn ghost sm", { disabled: A.high + k > P.money })),
          inp, btn("Bieten", () => bid(+inp.value), "btn sm"),
          btn("Aussteigen", () => humanAct({ type: "pass" }), "btn ghost sm")));
      } else put(sheetEl, h("div", { class: "is-wait" }, P.name + " überlegt …"));
      sheetEl.hidden = false;
    }
    /** Ausgewähltes Feld: Besitzrechtkarte und Verwalten */
    function renderInfo() {
      infoEl.textContent = "";
      if (selField == null) { infoEl.hidden = true; return; }
      infoEl.hidden = false;
      const i = selField, f = F[i];
      put(infoEl, h("div", { class: "mo-info-h" }, h("b", null, f.name), btn("✕", () => { selField = null; renderInfo(); dirty = true; }, "is-x sm")));
      if (f.price) {
        put(infoEl, deedCard(i, G));
        const m = mgr();
        if (m != null && G.owner[i] === m) put(infoEl, manageRow(i, m));
      } else {
        const bv = (k, f2 = x => x) => G.botRules && G.botRules[k] !== G.rules[k] ? " (Bots: " + f2(G.botRules[k]) + ")" : "";
        const txt = { go: "Wer über Los zieht, bekommt " + fmt(G.rules.salary) + bv("salary", fmt) + (G.rules.goDouble ? " – genau darauf das Doppelte." : "."), jail: "Hier sitzt, wer ins Gefängnis muss. Alle anderen sind nur zu Besuch.", park: G.rules.freeParking !== "none" ? "Wer hier landet, bekommt das Geld aus der Mitte (" + fmt(G.pot) + ")." : "Ein Ruhefeld – hier passiert nichts.", gotojail: "Direkt ins Gefängnis, ohne über Los zu gehen.",
          chance: "Ziehe eine Ereigniskarte (" + G.decks.chance.length + " im Stapel).", chest: "Ziehe eine Gemeinschaftskarte (" + G.decks.chest.length + " im Stapel).", tax: "Zahle " + fmt(G.rules[f.key]) + bv(f.key, fmt) + (G.rules.freeParking !== "none" ? " – das Geld kommt in die Mitte." : " an die Bank.") }[f.t];
        put(infoEl, h("p", { class: "is-muted" }, txt));
      }
    }
    /** Knöpfe zum Bauen/Verkaufen/Hypothek für Feld i */
    function manageRow(i, p) {
      const f = F[i], row = h("div", { class: "mo-mrow" });
      let why = null;   // Grund für den ersten gesperrten Knopf – am Handy gibt es keinen Tooltip
      const b = (label, a, err, cls = "btn ghost sm") => { if (err && !why) why = err; return btn(label, () => { if (humanAct({ type: a, field: i })) renderInfo(); }, cls, { disabled: !!err, title: err || "" }); };
      if (f.t === "street") {
        const n = G.houses[i] || 0, half = fmt(Math.floor(E.housePrice(i) / 2));
        if (E.hasMonopoly(G, p, f.group) && n <= G.rules.hotelAfter) put(row, b(n === G.rules.hotelAfter ? "🏨 Hotel bauen (" + fmt(E.housePrice(i)) + ")" : "🏠 Haus bauen (" + fmt(E.housePrice(i)) + ")", "build", E.canBuild(G, p, i)));
        if (n) put(row, b(n > G.rules.hotelAfter ? "Hotel verkaufen (+" + half + ")" : "Haus verkaufen (+" + half + ")", "sell", E.canSell(G, p, i)));
      }
      if (G.mortgaged[i]) put(row, b("Hypothek ablösen (" + fmt(E.unmortgageCost(G, i)) + ")", "unmortgage", G.phase === "debt" ? "Erst die Schulden bezahlen." : E.canUnmortgage(G, p, i)));
      else put(row, b("Hypothek aufnehmen (+" + fmt(E.mortgageValue(i)) + ")", "mortgage", E.canMortgage(G, p, i)));
      if (why) put(row, h("div", { class: "mo-why" }, "ⓘ " + why));
      return row;
    }
    function renderLog() {
      const n = G.log.length;
      logEl.textContent = "";
      for (const L of G.log.slice(-60).reverse()) {
        const P = L.p != null ? G.players[L.p] : null;
        logEl.appendChild(h("div", { class: "is-li" }, h("span", { class: "is-dot", style: { background: P ? P.color : "#999" } }), h("span", null, L.text)));
      }
      seenLog = n;
    }

    // ---------- Fenster ----------
    function openUser(k) { userModal = k; modalKey = null; syncModal(); }
    function closeUser() { userModal = null; modalKey = null; modalEl.hidden = true; modalEl.textContent = ""; render(); scheduleBots(); }
    function syncModal(forceOver) {
      let key = null, build = null;
      const overReady = G.phase === "over" && performance.now() >= overAt;
      if (forceOver) overDismissed = false;
      if (overReady && !overDismissed && !userModal) { key = "over"; build = overModal; }
      else if (userModal === "settings") { key = "settings"; build = settingsModal; }
      else if (userModal === "rules") { key = "rules"; build = rulesModal; }
      else if (userModal === "manage" && mgr() != null) { key = "manage:" + G.phase; build = manageModal; }
      else if (userModal === "trade" && mgr() != null && ["roll", "post", "buy", "debt"].includes(G.phase)) { key = "trade"; build = tradeModal; }
      else if (userModal === "counter" && G.phase === "offer" && G.offer && !G.offer.counter && !G.players[G.who].bot) { key = "counter"; build = b => tradeModal(b, true); }
      else if (G.phase === "offer" && !G.players[G.who].bot && !busy()) { key = "offer"; build = offerModal; }
      else if (userModal) { userModal = null; }
      if (key === modalKey && key !== "manage:" + G.phase) { if (!key && !modalEl.hidden) { modalEl.hidden = true; modalEl.textContent = ""; } return; }
      if (key && key.startsWith("manage") && modalKey === key) {
        const box = modalEl.querySelector(".is-mbox");
        if (box) { const l = box.querySelector(".mo-mlist"), sc = l ? l.scrollTop : 0; box.textContent = ""; build(box); const l2 = box.querySelector(".mo-mlist"); if (l2) l2.scrollTop = sc; return; }
      }
      modalKey = key;
      modalEl.textContent = ""; modalEl.hidden = !key;
      if (key) { const box = h("div", { class: "is-mbox" + (key === "trade" || key === "counter" ? " mo-wide" : key === "rules" ? " rk-wide" : "") }); modalEl.appendChild(box); build(box); }
    }
    const mHead = (box, title, sub) => put(box, h("h3", { class: "is-mh" }, title), sub ? h("div", { class: "is-muted" }, sub) : null);
    const closeBtn = () => btn("Schließen", closeUser);
    function manageModal(box) {
      const p = mgr(), P = G.players[p];
      mHead(box, "🏠 Besitz verwalten – " + P.name, "Bargeld " + fmt(P.money) + (G.phase === "debt" ? " · fällig: " + fmt(G.debts[0].amount) : "") + (G.phase === "buy" && G.buy != null ? (P.money >= F[G.buy].price ? " · genug für " + F[G.buy].name + " ✓" : " · für " + F[G.buy].name + " fehlen noch " + fmt(F[G.buy].price - P.money)) : "") + " · Bank: " + (G.rules.limitHouses ? E.bankStock(G).houses + " Häuser, " + E.bankStock(G).hotels + " Hotels" : "Häuser unbegrenzt"));
      const mine = E.owns(G, p);
      const lists = [...E.GROUP_ORDER.map(g => ({ name: E.GROUPS[g].name, color: E.GROUPS[g].color, ids: E.GROUP_FIELDS[g], g })), { name: "Bahnhöfe", color: "#2d2a26", ids: E.RAILS }, { name: "Werke", color: "#8f9aa3", ids: E.UTILS }];
      const body = h("div", { class: "mo-mlist" });
      for (const L of lists) {
        const ids = L.ids.filter(i => mine.includes(i));
        if (!ids.length) continue;
        const full = L.g && E.hasMonopoly(G, p, L.g);
        const canAll = full && L.ids.some(i => !E.canBuild(G, p, i));
        const allCost = full ? E.housePrice(L.ids[0]) : 0;
        body.appendChild(h("div", { class: "mo-mgrp" }, h("div", { class: "mo-mgrp-h" }, h("span", { class: "mo-chip", style: { background: L.color } }), h("b", null, L.name), full ? h("small", null, " · alle Straßen – Bauen möglich") : L.g ? h("small", null, " · " + ids.length + " von " + L.ids.length) : null,
            canAll ? btn("🏠 +1 überall", () => buildRound(p, L.ids), "btn sm mo-mall", { title: "Auf jeder Straße der Farbe ein Haus mehr (je " + fmt(allCost) + "), soweit Geld und Häuser reichen" }) : null),
          ids.map(i => h("div", { class: "mo-mline" + (G.mortgaged[i] ? " mort" : "") },
            h("span", { class: "mo-mname" }, F[i].name, h("small", null, G.mortgaged[i] ? " · Hypothek" : " · Miete " + fmt(E.rentOf(G, i, 7)) + (F[i].t === "util" ? " (bei 7)" : ""))),
            F[i].t === "street" && G.houses[i] ? h("span", { class: "mo-hs" }, G.houses[i] > G.rules.hotelAfter ? "🏨" : "🏠".repeat(G.houses[i])) : null,
            manageRow(i, p)))));
      }
      put(box, body, h("div", { class: "is-row is-end" }, closeBtn()));
    }
    /** Wie steht eine Straße/ein Bahnhof innerhalb der Farbe? (für das Handelsfenster) */
    function groupNote(i, p, q) {
      const f = F[i];
      const list = f.group ? E.GROUP_FIELDS[f.group] : f.t === "rail" ? E.RAILS : E.UTILS;
      const own = list.filter(j => G.owner[j] === p).length;
      const otherHasRest = list.every(j => j === i || G.owner[j] === q);
      if (otherHasRest && list.length > 1) return { t: "macht die Farbe für " + (/^du$/i.test(G.players[q].name.trim()) ? "dich" : G.players[q].name) + " komplett", key: true };
      if (f.group) return { t: own === list.length ? "ganze Farbe" : own + " von " + list.length };
      return { t: own + " von " + list.length + (f.t === "rail" ? " Bahnhöfen" : " Werken") };
    }
    /** Handeln – oder (counter) ein Gegenvorschlag auf ein Angebot, das gerade vorliegt */
    /** Auf jeder Straße einer Farbe ein Haus mehr (gleichmäßig, soweit Geld und Bank reichen) */
    function buildRound(p, ids) {
      const order = ids.slice().sort((a, b) => (G.houses[a] || 0) - (G.houses[b] || 0));
      const level = G.houses[order[0]] || 0;
      let n = 0;
      for (const i of order) {
        if ((G.houses[i] || 0) !== level || E.canBuild(G, p, i)) continue;
        if (humanAct({ type: "build", field: i })) n++;
      }
      if (!n) audio.play("error");
    }
    function tradeModal(box, counter = false) {
      const me = counter ? G.offer.to : mgr(), others = counter ? [G.offer.from] : E.active(G).filter(q => q !== me);
      const debt = !counter && G.phase === "debt" && G.debts[0] && G.debts[0].p === me && G.debts[0].to != null ? G.debts[0] : null;
      let to = counter ? G.offer.from : debt ? debt.to : others.includes(tradeModal.last) ? tradeModal.last : others[0];
      const give = { fields: new Set(), money: 0, cards: 0 }, get = { fields: new Set(), money: 0, cards: 0, debt: 0 };
      const verdict = h("div", { class: "mo-verdict" });
      const body = h("div");
      const offer = () => ({ from: me, to, give: { fields: [...give.fields], money: give.money, cards: G.players[me].cards.slice(0, give.cards) }, get: { fields: [...get.fields], money: get.money, cards: G.players[to].cards.slice(0, get.cards), debt: debt && to === debt.to ? get.debt : 0 } });
      const moneyIn = {};
      const fitBtn = btn("💡 Passend machen", () => fit(), "btn ghost sm", { title: "Geld so einstellen, dass der Bot gerade noch zustimmt" });
      const updVerdict = () => {
        const o = offer(), err = E.tradeError(G, o);
        verdict.textContent = "";
        fitBtn.hidden = !G.players[to].bot;
        if (err) { verdict.append(h("span", { class: "is-muted" }, err)); okBtn.disabled = true; return; }
        okBtn.disabled = false;
        if (G.players[to].bot) { const yes = E.botAccepts(G, to, o); verdict.append(h("span", { class: yes ? "mo-yes" : "mo-no" }, yes ? "😊 " + G.players[to].name + " wäre einverstanden." : "🤔 " + G.players[to].name + " würde wohl ablehnen.")); }
        else verdict.append(h("span", { class: "is-muted" }, G.players[to].name + " entscheidet selbst."));
      };
      /** Bot: kleinster Aufpreis, mit dem er zustimmt – oder, wenn er schon zustimmt, das Meiste für dich */
      function fit() {
        const A = G.players[me].money, Bm = G.players[to].money;
        const ok = (gm, wm) => { const o = offer(); o.give.money = gm; o.get.money = wm; return !E.tradeError(G, o) && E.botAccepts(G, to, o); };
        let gm = give.money, wm = get.money;
        if (!ok(gm, wm)) {
          // erst weniger Geld verlangen, dann mehr dazugeben
          while (wm > 0 && !ok(gm, wm)) wm = Math.max(0, wm - 10);
          while (!ok(gm, wm) && gm < A) gm = Math.min(A, gm + 10);
          if (!ok(gm, wm)) {   // Hinweis direkt im Fenster (ein Hinweis auf dem Brett läge am Handy darunter)
            verdict.textContent = "";
            verdict.append(h("span", { class: "mo-no" }, "🤔 " + G.players[to].name + " stimmt so nicht zu – auch nicht mit deinem ganzen Geld. Biete etwas anderes an."));
            audio.play("error");
            return;
          }
        } else {
          // stimmt schon zu: so wenig wie möglich geben, dann so viel wie möglich bekommen
          while (gm > 0 && ok(Math.max(0, gm - 10), wm)) gm = Math.max(0, gm - 10);
          if (!gm) while (wm < Bm && ok(0, Math.min(Bm, wm + 10))) wm = Math.min(Bm, wm + 10);
        }
        give.money = gm; get.money = wm;
        if (moneyIn.give) moneyIn.give.value = String(gm);
        if (moneyIn.get) moneyIn.get.value = String(wm);
        updVerdict();
        audio.play("click");
      }
      const side = (p, st, title, which) => {
        const P = G.players[p], props = E.owns(G, p), q = p === me ? to : me;
        const money = h("input", { class: "is-input is-num", type: "number", inputmode: "numeric", min: "0", max: String(P.money), step: "10", value: String(st.money || 0), oninput: e => { st.money = Math.max(0, Math.min(P.money, Math.round(+e.target.value || 0))); updVerdict(); } });
        moneyIn[which] = money;
        return h("div", { class: "mo-tside" }, h("div", { class: "is-sub" }, title),
          props.length ? h("div", { class: "mo-tprops" }, props.map(i => {
            const blocked = F[i].group && E.groupHasBuildings(G, F[i].group);
            const note = groupNote(i, p, q);
            return h("label", { class: "mo-tprop" + (blocked ? " dis" : ""), title: blocked ? "Auf dieser Farbe stehen Häuser" : F[i].name },
              h("input", { type: "checkbox", disabled: blocked, checked: st.fields.has(i), onchange: e => { e.target.checked ? st.fields.add(i) : st.fields.delete(i); updVerdict(); } }),
              h("span", { class: "mo-chip", style: { background: fieldColor(i) } }),
              h("span", { class: "mo-tname" }, F[i].name + (G.mortgaged[i] ? " (Hypothek)" : ""),
                h("small", { class: note.key ? "mo-tkey" : "" }, blocked ? " · erst Häuser verkaufen" : " · " + note.t)));
          })) : h("div", { class: "is-muted is-small" }, "kein Besitz"),
          h("label", { class: "is-inline mo-tmoney" }, "Geld ", money, h("small", null, " von " + fmt(P.money))),
          P.cards.length ? h("label", { class: "is-inline" }, h("input", { type: "checkbox", checked: st.cards > 0, onchange: e => { st.cards = e.target.checked ? 1 : 0; updVerdict(); } }), " 🎟️ Freikarte") : null,
          debt && p === debt.to ? h("label", { class: "is-inline mo-tmoney mo-tdebt" }, "💸 Schulden erlassen ",
            h("input", { class: "is-input is-num", type: "number", inputmode: "numeric", min: "0", max: String(debt.amount), step: "10", value: String(st.debt || 0), oninput: e => { st.debt = Math.max(0, Math.min(debt.amount, Math.round(+e.target.value || 0))); updVerdict(); } }),
            h("small", null, " von " + fmt(debt.amount))) : null);
      };
      const okBtn = btn(counter ? "Gegenvorschlag senden" : "Anbieten", () => {
        const o = offer();
        tradeModal.last = to;
        userModal = null; modalKey = null; modalEl.hidden = true; modalEl.textContent = "";
        if (counter) { if (humanAct({ type: "counter", give: o.give, get: o.get })) toast("Gegenvorschlag an " + G.players[to].name + " geschickt …"); }
        else if (humanAct({ type: "propose", to, give: o.give, get: o.get })) toast("Angebot an " + G.players[to].name + " geschickt …");
      }, "btn");
      const draw = (preset) => {
        body.textContent = "";
        give.fields.clear(); get.fields.clear(); give.money = get.money = 0; give.cards = get.cards = 0; get.debt = 0;
        if (preset) {   // Gegenvorschlag: mit dem Angebot des Bots beginnen (andersherum gesehen)
          for (const i of preset.get.fields) give.fields.add(i);
          for (const i of preset.give.fields) get.fields.add(i);
          give.money = preset.get.money; get.money = preset.give.money;
          give.cards = preset.get.cards.length; get.cards = preset.give.cards.length;
        }
        put(body, counter ? null : h("div", { class: "is-row is-wrap mo-tto" }, h("span", { class: "is-muted" }, "Mit: "), others.map(q => h("button", { class: "is-tbtn" + (q === to ? " on" : ""), type: "button", onclick: () => { to = q; draw(); } },
          h("span", { class: "is-dot", style: { background: G.players[q].color } }), " " + G.players[q].name))),
          h("div", { class: "is-tcols" }, side(me, give, counter || /^du$/i.test(G.players[me].name.trim()) ? "Du gibst" : G.players[me].name + " gibt", "give"), side(to, get, G.players[to].name + " gibt", "get")));
        updVerdict();
      };
      mHead(box, counter ? "🤝 Gegenvorschlag an " + G.players[to].name : "🤝 Handeln", counter
        ? "Ändere das Angebot so, wie es dir passt. " + G.players[to].name + " antwortet einmal darauf."
        : debt
        ? "Du schuldest " + G.players[debt.to].name + " " + fmt(debt.amount) + ". Biete Straßen, Freikarten oder Geld an – dafür kann " + G.players[debt.to].name + " dir Schulden erlassen."
        : "Straßen, Geld und Freikarten tauschen. Übernommene Hypotheken kosten sofort " + E.rulesOf(G, me).interest + " % Zinsen.");
      put(box, body, h("div", { class: "is-row is-wrap mo-tverd" }, verdict, fitBtn), h("div", { class: "is-row is-end" }, btn(counter ? "Zurück" : "Schließen", closeUser), okBtn));
      draw(counter ? G.offer : null);
    }
    function offerModal(box) {
      const o = G.offer, A = G.players[o.from], Bp = G.players[o.to];
      const list = s => h("div", { class: "mo-olist" }, s.fields.map(i => h("div", { class: "mo-oline" }, h("span", { class: "mo-chip", style: { background: fieldColor(i) } }), F[i].name + (G.mortgaged[i] ? " (Hypothek)" : ""))),
        s.money ? h("div", { class: "mo-oline" }, "💶 " + fmt(s.money)) : null, s.cards.length ? h("div", { class: "mo-oline" }, "🎟️ Freikarte") : null,
        s.debt ? h("div", { class: "mo-oline mo-odebt" }, "💸 " + fmt(s.debt) + " Schulden erlassen") : null,
        !s.fields.length && !s.money && !s.cards.length && !s.debt ? h("div", { class: "is-muted" }, "nichts") : null);
      const du = /^du$/i.test(Bp.name.trim());
      mHead(box, "🤝 " + A.name + " schlägt " + (du ? "dir" : Bp.name) + " einen Handel vor");
      put(box, h("div", { class: "is-offerbox" },
          h("div", null, h("div", { class: "is-sub" }, du ? "Du bekommst" : Bp.name + " bekommt"), list(o.give)),
          h("div", { class: "is-arrow" }, "⇄"),
          h("div", null, h("div", { class: "is-sub" }, du ? "Du gibst" : Bp.name + " gibt"), list(o.get))),
        G.players[o.from].bot ? null : h("div", { class: "is-muted is-small" }, "Alles ist offen sichtbar – " + Bp.name + " entscheidet am selben Gerät."),
        h("div", { class: "is-row is-end is-wrap" },
          btn("Ablehnen", () => { modalKey = null; humanAct({ type: "respond", accept: false }); }),
          o.counter || o.get.debt ? null : btn("Gegenvorschlag …", () => openUser("counter"), "btn ghost"),
          btn("Annehmen", () => { modalKey = null; humanAct({ type: "respond", accept: true }); }, "btn")));
    }
    function settingsModal(box) {
      mHead(box, "Einstellungen");
      put(box,
        h("label", { class: "is-field is-check" }, h("input", { type: "checkbox", checked: cfg.sound !== false, onchange: e => { cfg.sound = e.target.checked; cfgSound(); syncSoundBtn(); persist(); audio.play("click"); } }), h("span", null, "Töne")),
        h("label", { class: "is-field" }, h("span", null, "Lautstärke"), h("input", { type: "range", min: "0", max: "100", value: String(Math.round((cfg.vol == null ? 0.6 : cfg.vol) * 100)), class: "is-range",
          oninput: e => { cfg.vol = +e.target.value / 100; cfgSound(); }, onchange: () => { persist(); audio.play("coins"); } })),
        h("label", { class: "is-field is-check" }, h("input", { type: "checkbox", checked: cfg.anim !== false, onchange: e => { cfg.anim = e.target.checked; persist(); } }), h("span", null, "Animationen", h("small", null, "Würfel, ziehende Figuren, fliegendes Geld"))),
        h("label", { class: "is-field" }, h("span", null, "Bot-Tempo"), h("select", { class: "is-input", onchange: e => { cfg.speed = e.target.value; persist(); } }, Object.entries(SPEED_NAME).map(([k, n]) => h("option", { value: k, selected: cfg.speed === k }, n)))),
        h("div", { class: "is-row is-end" }, closeBtn()));
    }
    function rulesModal(box) {
      const draft = clone(G.rules), bot = clone(G.botOver || {});
      const K = ruleKit(h, { draft, bot, split: E.SPLIT_RULES, locked: E.SETUP_RULES });
      mHead(box, "⚙︎ Regeln ändern", "Änderungen gelten sofort, nur für dieses Spiel.");
      put(box, h("div", { class: "rk-modal-body" },
          h("div", { class: "is-tags" }, rulesSummary(G.rules, G.botOver).map(t => h("span", { class: "is-tag" }, t))),
          splitNote(h, true),
          h("div", { class: "is-rgrid" }, ruleSections(K)),
          howTo(G.rules)),
        h("div", { class: "is-row is-end is-wrap" }, closeBtn(),
          btn("Übernehmen", () => {
            const ch = E.changeRules(G, draft, tidyBot(draft, bot));
            closeUser();
            if (ch.length) { toast("Regeln geändert – gilt ab sofort."); audio.play("bell"); after(); }
          }, "btn")));
    }
    function overModal(box) {
      const R = G.rules;
      const order = G.players.map((P, i) => ({ P, i, w: E.wealth(G, i) })).sort((a, b) => (G.winners.includes(b.i) - G.winners.includes(a.i)) || (b.P.bankrupt ? 0 : 1) - (a.P.bankrupt ? 0 : 1) || b.w - a.w || b.P.out - a.P.out);
      const win = G.players[G.winners[0]];
      mHead(box, "🏆 " + G.winners.map(i => G.players[i].name).join(" & ") + (G.winners.length > 1 ? " gewinnen!" : " gewinnt!"),
        G.endWhy === "last" ? (win.bot ? "Alle anderen sind pleite – diesmal war ein Bot vorne." : "Alle anderen sind pleite – Glückwunsch!") : "Es gewinnt das größte Vermögen: " + fmt(E.wealth(G, G.winners[0])) + ".");
      put(box,
        h("div", { class: "bw-reswrap" }, h("table", { class: "is-result" },
          h("tr", null, h("th", null, ""), h("th", null, "Spieler"), h("th", null, "Geld"), h("th", null, "Besitz"), h("th", null, "Häuser"), h("th", null, "Vermögen")),
          order.map((o, k) => {
            const b = E.buildings(G, o.i);
            return h("tr", null, h("td", null, (k + 1) + "."), h("td", null, h("span", { class: "is-dot", style: { background: o.P.color } }), " " + o.P.name + (o.P.bankrupt ? " (pleite)" : "")),
              h("td", null, o.P.bankrupt ? "—" : fmt(o.P.money)), h("td", null, String(E.owns(G, o.i).length)), h("td", null, b.houses + (b.hotels ? " + " + b.hotels + " Hotels" : "")), h("td", null, h("b", null, o.P.bankrupt ? "—" : fmt(o.w))));
          }))),
        h("div", { class: "is-muted is-small" }, "Runde " + G.round + " · " + plural(G.turn, "Zug", "Züge") + " · " + rulesSummary(R).slice(-1)[0]),
        h("div", { class: "is-row is-end is-wrap" },
          btn("Brett ansehen", () => { overDismissed = true; modalKey = null; modalEl.hidden = true; modalEl.textContent = ""; render(); }),
          btn("📊 Statistik", () => openStats()),
          btn("Zur Übersicht", () => show(lobby)),
          btn("Revanche", () => startGame(), "btn")));
    }

    // ---------- Tastatur ----------
    const onKey = e => {
      if (destroyed || ctx.blocked() || /INPUT|SELECT|TEXTAREA/.test((e.target && e.target.tagName) || "")) return;
      if (e.key === "Escape") { if (userModal) closeUser(); else if (selField != null) { selField = null; renderInfo(); dirty = true; } return; }
      if (userModal || !humanReady()) return;
      if ((e.key === " " || e.key === "r" || e.key === "R") && G.phase === "roll") { e.preventDefault(); humanAct({ type: "roll" }); }
      else if (e.key === "Enter" && G.phase === "post") { e.preventDefault(); humanAct({ type: "end" }); }
      else if (e.key === "Enter" && G.phase === "buy" && G.players[G.cur].money >= F[G.buy].price) { e.preventDefault(); humanAct({ type: "buy" }); }
    };
    document.addEventListener("keydown", onKey);
    cleanups.push(() => document.removeEventListener("keydown", onKey));
    const ro = new ResizeObserver(() => { dirty = true; });
    ro.observe(boardEl);
    cleanups.push(() => ro.disconnect());

    if (window.__isDebug) window.__mo = {
      get G() { return G; }, E, D, board: boardEl, act: humanAct, busy,
      fieldXY: i => { const [x, y] = cellMid(i); return worldClient(x, y); },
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
