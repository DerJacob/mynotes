// =====================================================================
// Zug um Zug – alle Spielpläne. Jede Karte bringt Städte, Strecken, Zielkarten, Landkarte und ihre
// Original-Regeln mit. Europa: zug-data.js · USA, Schweiz, Indien: zug-map-*.js (erzeugt aus den
// Spielplan-Daten von martian-a/greenwood) · Deutschland, NRW: eigene Entwürfe (tools/zug-designmaps.py).
// =====================================================================
import * as EU from "./zug-data.js?v=2";
import USA from "./zug-map-usa.js?v=1";
import CH from "./zug-map-schweiz.js?v=1";
import IN from "./zug-map-indien.js?v=1";
import DE from "./zug-map-deutschland.js?v=1";
import NRW from "./zug-map-nrw.js?v=1";
export { CARD_COLORS, COLOR_NAME, COLOR_HEX } from "./zug-data.js?v=2";

const COUNTRIES = {
  FRA: { name: "Frankreich", short: "F", color: "#2f5fa8" },
  GER: { name: "Deutschland", short: "D", color: "#3b3b3b" },
  ITA: { name: "Italien", short: "I", color: "#2e8b4a" },
  AUS: { name: "Österreich", short: "A", color: "#c0392b" }
};

/** Strecken aufbereiten: Doppelstrecken als zwei Einträge mit gemeinsamem `pair` */
function expandRoutes(raw, proj = p => p) {
  const out = [];
  for (const [a, b, len, cols, kind = "", via] of raw) {
    const list = cols.split("|");
    const pairId = a + "-" + b;
    list.forEach((color, k) => out.push({
      id: pairId + (list.length > 1 ? "-" + (k + 1) : ""), a, b, len, color,
      tunnel: kind === "t", ferry: kind[0] === "f" ? +kind.slice(1) : 0,
      pair: list.length > 1 ? pairId : null, lane: list.length === 3 ? (k - 1) * 2 : list.length > 1 ? (k === 0 ? -1 : 1) : 0,
      via: via ? proj(via) : null
    }));
  }
  return out;
}
function finish(M) {
  M.cityIds = Object.keys(M.cities);
  M.routeById = Object.fromEntries(M.routes.map(r => [r.id, r]));
  M.ticketById = Object.fromEntries([...M.tickets, ...M.longTickets].map(t => [t.id, t]));
  M.maxLen = Math.max(...M.routes.map(r => r.len));
  M.pairs = {};   // Doppel- und Dreifachstrecken: pair → [Strecken-IDs]
  for (const r of M.routes) if (r.pair) (M.pairs[r.pair] = M.pairs[r.pair] || []).push(r.id);
  return M;
}

// ---------------------------------------------------------------------
// Europa
// ---------------------------------------------------------------------
const EUROPA = finish({
  id: "europa", name: "Europa", title: "Europa", sub: "Eisenbahnkarte · Anno 1901", emoji: "🇪🇺",
  desc: "Das Europa von 1901: Tunnel, Fähren, Bahnhöfe und lange Ziele.",
  players: [2, 5], W: EU.MAP_W, H: EU.MAP_H,
  cities: EU.CITIES, routes: EU.ROUTES, tickets: EU.TICKETS, longTickets: EU.LONG_TICKETS, countries: {},
  geo: { land: EU.LAND, water: EU.WATER, rivers: EU.RIVER_LINES, mountains: EU.MOUNTAIN_LINES, hills: [], borders: [], deserts: [],
    forests: [[33, 4, 4], [27, 6, 3], [23, 8, 3], [16, 4, 2.5], [12.5, 10, 2], [17, 11, 2.2], [30, 11, 3], [9, 14, 1.6], [4, 13, 1.4], [28, 17, 1.6]],
    labels: [], seas: [], allLand: false },
  labelPos: { lon: [0, 1], edi: [0, 1], ams: [0, -1], bru: [-1, 0.6], die: [-1, 0], bre: [0, 1], par: [-1.1, 0.4], ess: [1, -0.6], fra: [1, 0], zur: [-1, 0.5], mun: [1, 0.6],
    ven: [0, -1], rom: [-1, 0], mar: [0, 1], bar: [1, 0.5], pam: [0, -1], mad: [0, 1], lis: [0, 1], cad: [0, 1], pal: [0, 1], bri: [0, 1], ath: [0, 1], smy: [0, 1],
    con: [0, 1], ang: [0, 1], erz: [0, 1], soc: [0, 1], sev: [-1, 0.4], ros: [0, -1], kha: [0, 1], kyi: [-1, 0.6], smo: [0, -1], mos: [0, -1], pet: [0, -1], rig: [0, -1],
    wil: [1, 0], war: [0, 1], dan: [0, -1], ber: [0, -1], kob: [0, 1], sto: [0, -1], wie: [0, -1], bud: [1, -0.5], zag: [-1, 0.5], sar: [-1, 0.5], sof: [0, -1], buc: [1, -0.4] },
  compass: [2.3, 17.1, 1.2], cartouche: [31.2, 24.6],
  rules: {},
  notes: ["Tunnel, Fähren und Bahnhöfe", "1 langes + 3 normale Ziele zum Start", "Europa-Express für die längste Strecke"]
});

// ---------------------------------------------------------------------
// Karten aus den erzeugten Daten
// ---------------------------------------------------------------------
function fromData(D, meta) {
  const cities = {}, countries = {};
  const known = { ...COUNTRIES, ...(D.countries || {}) };
  for (const [id, name, x, y, exit] of D.cities) {
    cities[id] = { id, name, x, y, exit: exit || null };
    if (exit) { (countries[exit] = countries[exit] || { ...known[exit], id: exit, exits: [] }).exits.push(id); }
  }
  const tickets = D.tickets.map((t, i) => {
    const id = meta.prefix + i, long = !!t.long;
    if (!t.alts) return { id, a: t.a, b: t.b, pts: t.pts, long };
    const alts = t.alts.map(([c, pts]) => ({ c, pts }));
    return { id, a: t.a, alts, pts: Math.max(...alts.map(x => x.pts)), min: Math.min(...alts.map(x => x.pts)), long, country: true };
  });
  return finish({
    ...meta, W: D.W, H: D.H, players: D.players, pax: D.pax || null,
    cities, countries, routes: expandRoutes(D.routes), tickets: tickets.filter(t => !t.long), longTickets: tickets.filter(t => t.long),
    geo: D.geo, labelPos: D.labelPos, compass: D.compass, cartouche: D.cartouche,
    rules: { doubleMin: D.doubleMin, ...meta.rules }
  });
}
const USA_MAP = fromData(USA, {
  id: "usa", name: "USA", title: "Nordamerika", sub: "Eisenbahnkarte · Anno 1900", emoji: "🇺🇸", prefix: "u",
  desc: "Das Original: quer durch Nordamerika von Vancouver bis Miami – ohne Tunnel und Fähren, mit vielen langen Strecken.",
  rules: { trains: 45, stations: 0, tunnels: false, ferries: false, startLong: 0, startShort: 3, startKeep: 2, drawTickets: 3, keepTickets: 1, longest: 10 },
  notes: ["Grundspiel „Zug um Zug“", "3 Ziele zum Start, mindestens 2 behalten", "Bonus für die längste Strecke"]
});
const SCHWEIZ_MAP = fromData(CH, {
  id: "schweiz", name: "Schweiz", title: "Schweiz", sub: "Eisenbahnkarte · Anno 1910", emoji: "🇨🇭", prefix: "s",
  desc: "Enge Alpentäler für 2–3 Spieler: fast jede zweite Strecke ist ein Tunnel, Loks gelten nur dort. Ziele führen auch ins Ausland.",
  rules: { trains: 40, stations: 0, tunnels: true, ferries: false, locoUse: "tunnels", locoFaceTwo: false, startLong: 0, startShort: 5, startKeep: 2, startReturn: "box", drawTickets: 3, keepTickets: 1, longest: 10 },
  notes: ["Loks nur für Tunnel", "offene Lok zählt wie eine Karte", "Länder-Ziele: der beste erreichte Wert zählt, sonst minus der kleinste"]
});
const INDIEN_MAP = fromData(IN, {
  id: "indien", name: "Indien", title: "Indien", sub: "Eisenbahnkarte · Anno 1911", emoji: "🇮🇳", prefix: "i",
  desc: "Das dicht vernetzte Indien von 1911 mit Fähren an den Küsten und dem Bonus „Große Rundreise“ (Mandala).",
  rules: { trains: 45, stations: 0, tunnels: false, ferries: true, startLong: 0, startShort: 4, startKeep: 2, drawTickets: 3, keepTickets: 1, longest: 10, grandTour: true },
  notes: ["Fähren an der Küste", "4 Ziele zum Start, mindestens 2 behalten", "Große Rundreise: zwei getrennte Wege zwischen den Zielstädten"]
});

const DEUTSCHLAND_MAP = fromData(DE, {
  id: "deutschland", name: "Deutschland", title: "Deutschland", sub: "Eisenbahnkarte · Anno 1902", emoji: "🇩🇪", prefix: "d", own: true,
  desc: "Eigener Plan: 60 Städte von Flensburg bis Garmisch, neun Nachbarländer. Mit Fahrgästen, kurzen und langen Zielen und dem Globetrotter-Bonus.",
  rules: { trains: 45, stations: 0, tunnels: false, ferries: false, startLong: 0, startShort: 4, startKeep: 2, drawTickets: 4, keepTickets: 1, ticketMix: true,
    longest: 0, globetrotter: 15, passengers: true },
  notes: ["Fahrgäste: je Strecke einen aus beiden Städten", "4 Ziele zum Start – Mischung aus kurz und lang frei wählbar", "Globetrotter: 15 Punkte für die meisten erfüllten Ziele"]
});
const NRW_MAP = fromData(NRW, {
  id: "nrw", name: "NRW", title: "Nordrhein-Westfalen", sub: "Eisenbahnkarte · Anno 1910", emoji: "🏭", prefix: "n", own: true,
  desc: "Eigener Plan: 44 Städte, dichtes Ruhrgebiet, Tunnel durch Sauerland, Eifel und Teutoburger Wald, Ziele bis in die Nachbarländer.",
  rules: { trains: 40, stations: 0, tunnels: true, ferries: false, startLong: 0, startShort: 4, startKeep: 2, drawTickets: 3, keepTickets: 1, longest: 10, globetrotter: 10 },
  notes: ["Tunnel im Bergland", "Regionen-Ziele: der beste erreichte Wert zählt", "Bonus für längste Strecke und meiste Ziele"]
});

/** Fahrgäste (Deutschland): 6 Farben zu je 10 */
export const PAX_COLORS = ["red", "black", "green", "yellow", "blue", "white"];
export const PAX_NAME = { red: "Rot", black: "Schwarz", green: "Grün", yellow: "Gelb", blue: "Blau", white: "Weiß" };
export const PAX_HEX = { red: "#d23b2f", black: "#2c2c32", green: "#2f9a48", yellow: "#f2c230", blue: "#2f6fd0", white: "#f4f1e8" };

export const MAPS = { europa: EUROPA, usa: USA_MAP, schweiz: SCHWEIZ_MAP, indien: INDIEN_MAP, deutschland: DEUTSCHLAND_MAP, nrw: NRW_MAP };
export const MAP_LIST = [EUROPA, USA_MAP, SCHWEIZ_MAP, INDIEN_MAP, DEUTSCHLAND_MAP, NRW_MAP];
export const getMap = id => MAPS[id] || EUROPA;

/** Knoten eines Zielpunkts: Stadt oder alle Grenzpunkte eines Landes ("@FRA") */
export const nodesOf = (M, x) => x[0] === "@" ? ((M.countries[x.slice(1)] || {}).exits || []) : [x];
export const placeName = (M, x) => x[0] === "@" ? (M.countries[x.slice(1)] || {}).name || x : (M.cities[x] || {}).name || x;
/** Name einer Zielkarte */
export function ticketName(M, t) {
  if (!t.country) return placeName(M, t.a) + " – " + placeName(M, t.b);
  return placeName(M, t.a) + " – " + t.alts.map(x => placeName(M, x.c)).join(" / ");
}
