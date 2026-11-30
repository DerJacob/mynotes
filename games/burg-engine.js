// =====================================================================
// Burgen & Wege – Regeln, Plättchen, Wertung und Bots (ohne Oberfläche).
// Angelehnt an das Legespiel „Carcassonne“ (Klaus-Jürgen Wrede) samt den Erweiterungen der Big Box –
// alle Regeln, Erweiterungen und der Stapel lassen sich anpassen.
//
// Plättchen: Seiten 0..3 = N, O, S, W. Wiesen hängen an 8 Halbkanten (im Uhrzeigersinn ab N-links):
//   0 Nw · 1 No · 2 On · 3 Os · 4 So · 5 Sw · 6 Ws · 7 Wn      (Drehung um 90° rechts: Seite+1, Halbkante+2)
// Zusammenhängende Städte/Straßen/Wiesen werden mit Union-Find verwaltet (G.groups). Der Spielstand ist reines JSON.
//
// Ein Zug läuft in Schritten (G.tp.done), jeder Schritt kann auf eine Entscheidung warten (G.phase):
//   place → gold → magic → magic2 → robber → fig (meeple) → fly → ferry → fmove → score → msg → crop → croppick
// =====================================================================
import { rulesFor, setBotRules, reviveBot, changeRules as changeRulesBase } from "./rules-split.js?v=1";
import * as ST from "./burg-stats.js?v=1";

const ALL8 = [0, 1, 2, 3, 4, 5, 6, 7];
// Wiesen-Vorlagen (Halbkanten) der häufigsten Formen
const F_U = [{ f: [1, 2, 3, 4] }, { f: [5, 6, 7, 0] }];                                   // gerade N-S
const F_V = [{ f: [5, 6] }, { f: [7, 0, 1, 2, 3, 4] }];                                    // Kurve S-W
const F_W = [{ f: [7, 0, 1, 2] }, { f: [3, 4] }, { f: [5, 6] }];                           // Dreierkreuzung O,S,W
const F_X = [{ f: [1, 2] }, { f: [3, 4] }, { f: [5, 6] }, { f: [7, 0] }];                 // vier Viertel
const F_E = [{ f: [2, 3, 4, 5, 6, 7], c: [0] }];                                          // Stadtrand N
const F_D = [{ f: [2, 7], c: [0] }, { f: [3, 4, 5, 6] }];                                  // Stadtrand N, Straße O-W
const F_J = [{ f: [3, 4] }, { f: [2, 5, 6, 7], c: [0] }];                                  // Stadtrand N, Kurve O-S
const F_K = [{ f: [5, 6] }, { f: [2, 3, 4, 7], c: [0] }];                                  // Stadtrand N, Kurve S-W
const F_L = [{ f: [2, 7], c: [0] }, { f: [3, 4] }, { f: [5, 6] }];                        // Stadtrand N, Kreuzung
const F_N = [{ f: [2, 3, 4, 5], c: [0] }];                                                // Stadtecke N-W
const F_P = [{ f: [3, 4] }, { f: [2, 5], c: [0] }];                                       // Stadtecke N-W, Kurve O-S
const F_H = [{ f: [0, 1, 4, 5], c: [0, 1] }];                                             // Stadtränder O und W
const F_I = [{ f: [2, 3, 4, 5], c: [0, 1] }];                                             // Stadtränder N und W
const F_G = [{ f: [0, 1], c: [0] }, { f: [4, 5], c: [0] }];                               // Stadt quer O-W
const F_R = [{ f: [4, 5], c: [0] }];                                                      // Stadt N, O, W
const F_T = [{ f: [4], c: [0] }, { f: [5], c: [0] }];                                     // Stadt N, O, W mit Tor S

/**
 * Plättchenarten. set = Grundspiel oder Erweiterung.
 *   city:  [{ s: Seiten, p: Wappen, cath: Kathedrale, g: Ware (wine|grain|cloth) }]
 *   road:  [[Seiten]] oder [{ s, inn }]   (1 Seite = Weg endet in der Mitte)
 *   river: [[Seiten]]                     field: [{ f: Halbkanten, c: angrenzende Städte (Index in city) }]
 *   mon: Kloster · garden: Garten · fly: Richtung des Fluggeräts (0 = N, 1 = NO … 7 = NW) · gold · magic · robber
 *   crop: Kornkreis (field|road|city) · lake: See mit Stegen (Fähren) · rep: ersetzt beim Abt ein Plättchen des Grundspiels
 *   sym: Lage des Symbols [x, y] · monPos / gardenPos: Lage von Kloster/Garten
 */
export const TILES = {
  // ---------------- Grundspiel ----------------
  A: { n: 2, name: "Kloster mit Weg", mon: true, road: [[2]], field: [{ f: ALL8 }] },
  B: { n: 4, name: "Kloster", mon: true, field: [{ f: ALL8 }] },
  C: { n: 1, name: "Ganze Stadt mit Wappen", city: [{ s: [0, 1, 2, 3], p: 1 }] },
  D: { n: 4, name: "Stadtrand mit gerader Straße", city: [{ s: [0] }], road: [[1, 3]], field: F_D },
  E: { n: 5, name: "Stadtrand", city: [{ s: [0] }], field: F_E },
  F: { n: 2, name: "Stadt quer mit Wappen", city: [{ s: [1, 3], p: 1 }], field: F_G },
  G: { n: 1, name: "Stadt quer", city: [{ s: [1, 3] }], field: F_G },
  H: { n: 3, name: "Zwei Stadtränder gegenüber", city: [{ s: [1] }, { s: [3] }], field: F_H },
  I: { n: 2, name: "Zwei Stadtränder über Eck", city: [{ s: [0] }, { s: [3] }], field: F_I },
  J: { n: 3, name: "Stadtrand mit Kurve rechts", city: [{ s: [0] }], road: [[1, 2]], field: F_J },
  K: { n: 3, name: "Stadtrand mit Kurve links", city: [{ s: [0] }], road: [[2, 3]], field: F_K },
  L: { n: 3, name: "Stadtrand mit Kreuzung", city: [{ s: [0] }], road: [[1], [2], [3]], field: F_L },
  M: { n: 2, name: "Stadtecke mit Wappen", city: [{ s: [0, 3], p: 1 }], field: F_N },
  N: { n: 3, name: "Stadtecke", city: [{ s: [0, 3] }], field: F_N },
  O: { n: 2, name: "Stadtecke mit Wappen und Kurve", city: [{ s: [0, 3], p: 1 }], road: [[1, 2]], field: F_P },
  P: { n: 3, name: "Stadtecke mit Kurve", city: [{ s: [0, 3] }], road: [[1, 2]], field: F_P },
  Q: { n: 1, name: "Große Stadt mit Wappen", city: [{ s: [0, 1, 3], p: 1 }], field: F_R },
  R: { n: 3, name: "Große Stadt", city: [{ s: [0, 1, 3] }], field: F_R },
  S: { n: 2, name: "Große Stadt mit Wappen und Tor", city: [{ s: [0, 1, 3], p: 1 }], road: [[2]], field: F_T },
  T: { n: 1, name: "Große Stadt mit Tor", city: [{ s: [0, 1, 3] }], road: [[2]], field: F_T },
  U: { n: 8, name: "Gerade Straße", road: [[0, 2]], field: F_U },
  V: { n: 9, name: "Kurve", road: [[2, 3]], field: F_V },
  W: { n: 4, name: "Dreierkreuzung", road: [[1], [2], [3]], field: F_W },
  X: { n: 1, name: "Viererkreuzung", road: [[0], [1], [2], [3]], field: F_X },

  // ---------------- Der Fluss (12) ----------------
  "fl-q": { set: "river", n: 1, name: "Quelle", src: true, river: [[2]], field: [{ f: ALL8 }] },
  "fl-s": { set: "river", n: 1, name: "See (Flussende)", rend: true, river: [[0]], field: [{ f: ALL8 }] },
  "fl-1": { set: "river", n: 2, name: "Fluss gerade", river: [[0, 2]], field: F_U },
  "fl-2": { set: "river", n: 1, name: "Flusskurve", river: [[2, 3]], field: F_V },
  "fl-3": { set: "river", n: 1, name: "Fluss mit Brücke", river: [[0, 2]], road: [[1, 3]], field: F_X },
  "fl-4": { set: "river", n: 1, name: "Flusskurve mit Straße", river: [[2, 3]], road: [[0, 1]], field: [{ f: [1, 2] }, { f: [5, 6] }, { f: [3, 4, 7, 0] }] },
  "fl-5": { set: "river", n: 1, name: "Fluss zwischen zwei Städten", river: [[0, 2]], city: [{ s: [1] }, { s: [3] }], field: [{ f: [1, 4], c: [0] }, { f: [5, 0], c: [1] }] },
  "fl-6": { set: "river", n: 1, name: "Fluss mit Stadt und Weg", river: [[1, 3]], city: [{ s: [0] }], road: [[2]], field: [{ f: [2, 7], c: [0] }, { f: [3, 4] }, { f: [5, 6] }] },
  "fl-7": { set: "river", n: 1, name: "Kloster am Fluss", river: [[2, 3]], mon: true, road: [[0]], field: [{ f: [5, 6] }, { f: [7, 0, 1, 2, 3, 4] }], monPos: [0.12, -0.06] },
  "fl-8": { set: "river", n: 1, name: "Flusskurve an der Stadt", river: [[2, 3]], city: [{ s: [0, 1] }], field: [{ f: [5, 6] }, { f: [4, 7], c: [0] }] },
  "fl-9": { set: "river", n: 1, name: "Fluss am Stadtrand", river: [[0, 2]], city: [{ s: [1] }], field: [{ f: [1, 4], c: [0] }, { f: [5, 6, 7, 0] }] },

  // ---------------- Der Abt: Gärten (ersetzen Plättchen des Grundspiels) ----------------
  "ab-1": { set: "abbot", n: 2, rep: "V", name: "Kurve mit Garten", road: [[2, 3]], field: F_V, garden: true, gardenPos: [0.2, -0.2] },
  "ab-2": { set: "abbot", n: 1, rep: "U", name: "Gerade Straße mit Garten", road: [[0, 2]], field: F_U, garden: true, gardenPos: [0.27, 0.05] },
  "ab-3": { set: "abbot", n: 1, rep: "E", name: "Stadtrand mit Garten", city: [{ s: [0] }], field: F_E, garden: true, gardenPos: [0, 0.2] },
  "ab-4": { set: "abbot", n: 1, rep: "N", name: "Stadtecke mit Garten", city: [{ s: [0, 3] }], field: F_N, garden: true, gardenPos: [0.22, 0.22] },
  "ab-5": { set: "abbot", n: 1, rep: "H", name: "Zwei Stadtränder mit Garten", city: [{ s: [1] }, { s: [3] }], field: F_H, garden: true, gardenPos: [0, 0.27] },
  "ab-6": { set: "abbot", n: 1, rep: "W", name: "Dreierkreuzung mit Garten", road: [[1], [2], [3]], field: F_W, garden: true, gardenPos: [0, -0.27] },

  // ---------------- Wirtshäuser und Kathedralen (18) ----------------
  "wk-1": { set: "inns", n: 2, name: "Kathedrale", city: [{ s: [0, 1, 2, 3], cath: 1 }] },
  "wk-2": { set: "inns", n: 1, name: "Gerade Straße mit Wirtshaus", road: [{ s: [0, 2], inn: 1 }], field: F_U },
  "wk-3": { set: "inns", n: 2, name: "Kurve mit Wirtshaus", road: [{ s: [2, 3], inn: 1 }], field: F_V },
  "wk-4": { set: "inns", n: 1, name: "Stadtrand, Straße mit Wirtshaus", city: [{ s: [0] }], road: [{ s: [1, 3], inn: 1 }], field: F_D },
  "wk-5": { set: "inns", n: 1, name: "Stadtecke, Kurve mit Wirtshaus", city: [{ s: [0, 3] }], road: [{ s: [1, 2], inn: 1 }], field: F_P },
  "wk-6": { set: "inns", n: 1, name: "Dreierkreuzung mit Wirtshaus", road: [[1], { s: [2], inn: 1 }, [3]], field: F_W },
  "wk-7": { set: "inns", n: 1, name: "Straße zwischen zwei Stadträndern", city: [{ s: [0] }, { s: [2] }], road: [[1, 3]], field: [{ f: [2, 7], c: [0] }, { f: [3, 6], c: [1] }] },
  "wk-8": { set: "inns", n: 1, name: "Große Stadt mit Tor und Wirtshaus", city: [{ s: [0, 1, 3] }], road: [{ s: [2], inn: 1 }], field: F_T },
  "wk-9": { set: "inns", n: 1, name: "Kloster unter dem Stadtrand", city: [{ s: [0] }], mon: true, road: [[2]], field: F_E, monPos: [0, 0.1] },
  "wk-10": { set: "inns", n: 1, name: "Stadtecke mit zwei Wegen", city: [{ s: [0, 3] }], road: [[1], [2]], field: F_P },
  "wk-11": { set: "inns", n: 1, name: "Stadtrand mit Wappen und Kreuzung", city: [{ s: [0], p: 1 }], road: [[1], [2], [3]], field: F_L },
  "wk-12": { set: "inns", n: 1, name: "Stadtrand, Kurve mit Wirtshaus", city: [{ s: [0] }], road: [{ s: [2, 3], inn: 1 }], field: F_K },
  "wk-13": { set: "inns", n: 1, name: "Kloster an der Kreuzung", mon: true, road: [[0], [1], [2], [3]], field: F_X },
  "wk-14": { set: "inns", n: 1, name: "Zwei Stadtränder mit Kurve", city: [{ s: [0] }, { s: [3] }], road: [[1, 2]], field: [{ f: [3, 4] }, { f: [2, 5], c: [0, 1] }] },
  "wk-15": { set: "inns", n: 1, name: "Stadtrand mit Wappen und Straße", city: [{ s: [0], p: 1 }], road: [[1, 3]], field: F_D },
  "wk-16": { set: "inns", n: 1, name: "Viererkreuzung mit Wirtshaus", road: [{ s: [0], inn: 1 }, [1], [2], [3]], field: F_X },

  // ---------------- Händler und Baumeister (24) ----------------
  "hb-1": { set: "traders", n: 2, name: "Stadtrand mit Wein", city: [{ s: [0], g: "wine" }], field: F_E },
  "hb-2": { set: "traders", n: 2, name: "Stadtecke mit Getreide", city: [{ s: [0, 3], g: "grain" }], field: F_N },
  "hb-3": { set: "traders", n: 1, name: "Stadt quer mit Tuch", city: [{ s: [1, 3], g: "cloth" }], field: F_G },
  "hb-4": { set: "traders", n: 2, name: "Große Stadt mit Wein", city: [{ s: [0, 1, 3], g: "wine" }], field: F_R },
  "hb-5": { set: "traders", n: 1, name: "Stadtecke, Kurve, Wein", city: [{ s: [0, 3], g: "wine" }], road: [[1, 2]], field: F_P },
  "hb-6": { set: "traders", n: 1, name: "Stadtrand, Kreuzung, Getreide", city: [{ s: [0], g: "grain" }], road: [[1], [2], [3]], field: F_L },
  "hb-7": { set: "traders", n: 1, name: "Große Stadt mit Tor und Tuch", city: [{ s: [0, 1, 3], g: "cloth" }], road: [[2]], field: F_T },
  "hb-8": { set: "traders", n: 1, name: "Stadtrand, Straße, Wein", city: [{ s: [0], g: "wine" }], road: [[1, 3]], field: F_D },
  "hb-9": { set: "traders", n: 1, name: "Zwei Stadtränder: Getreide und Wein", city: [{ s: [1], g: "grain" }, { s: [3], g: "wine" }], field: F_H },
  "hb-10": { set: "traders", n: 1, name: "Stadtecke mit Wappen und Tuch", city: [{ s: [0, 3], p: 1, g: "cloth" }], field: F_N },
  "hb-11": { set: "traders", n: 1, name: "Ganze Stadt mit Wein", city: [{ s: [0, 1, 2, 3], g: "wine" }] },
  "hb-12": { set: "traders", n: 1, name: "Stadt quer mit Wappen und Getreide", city: [{ s: [1, 3], p: 1, g: "grain" }], field: F_G },
  "hb-13": { set: "traders", n: 1, name: "Stadtrand, Kurve, Tuch", city: [{ s: [0], g: "cloth" }], road: [[1, 2]], field: F_J },
  "hb-14": { set: "traders", n: 1, name: "Große Stadt mit Wappen und Wein", city: [{ s: [0, 1, 3], p: 1, g: "wine" }], field: F_R },
  "hb-15": { set: "traders", n: 1, name: "Zwei Stadtränder: Getreide und Tuch", city: [{ s: [0], g: "grain" }, { s: [3], g: "cloth" }], field: F_I },
  "hb-16": { set: "traders", n: 1, name: "Brücke", road: [[0, 2], [1, 3]], field: F_X, bridge: true },
  "hb-17": { set: "traders", n: 1, name: "Kloster am Stadtrand", city: [{ s: [0] }], mon: true, field: F_E, monPos: [0, 0.1] },
  "hb-18": { set: "traders", n: 1, name: "Straße zwischen Stadträndern", city: [{ s: [1] }, { s: [3] }], road: [[0, 2]], field: [{ f: [1, 4], c: [0] }, { f: [5, 0], c: [1] }] },
  "hb-19": { set: "traders", n: 1, name: "Stadtecke mit Sackgasse", city: [{ s: [0, 1] }], road: [[2]], field: [{ f: [4, 5, 6, 7], c: [0] }] },
  "hb-20": { set: "traders", n: 1, name: "Doppelkurve", road: [[0, 1], [2, 3]], field: [{ f: [1, 2] }, { f: [5, 6] }, { f: [3, 4, 7, 0] }] },
  "hb-21": { set: "traders", n: 1, name: "Kloster an der Dreierkreuzung", mon: true, road: [[1], [2], [3]], field: F_W },

  // ---------------- Die Fluggeräte (8) ----------------
  "fg-1": { set: "flier", n: 1, name: "Gerade Straße mit Fluggerät", road: [[0, 2]], field: F_U, fly: 1, sym: [0.27, 0.12] },
  "fg-2": { set: "flier", n: 1, name: "Kurve mit Fluggerät", road: [[2, 3]], field: F_V, fly: 0, sym: [0.18, -0.18] },
  "fg-3": { set: "flier", n: 1, name: "Stadtrand mit Fluggerät", city: [{ s: [0] }], field: F_E, fly: 4, sym: [0.05, 0.2] },
  "fg-4": { set: "flier", n: 1, name: "Stadtecke mit Fluggerät", city: [{ s: [0, 3] }], field: F_N, fly: 3, sym: [0.2, 0.2] },
  "fg-5": { set: "flier", n: 1, name: "Dreierkreuzung mit Fluggerät", road: [[1], [2], [3]], field: F_W, fly: 0, sym: [0.05, -0.26] },
  "fg-6": { set: "flier", n: 1, name: "Stadtrand, Straße, Fluggerät", city: [{ s: [0] }], road: [[1, 3]], field: F_D, fly: 4, sym: [-0.2, 0.3] },
  "fg-7": { set: "flier", n: 1, name: "Stadtrand, Kurve, Fluggerät", city: [{ s: [0] }], road: [[1, 2]], field: F_J, fly: 5, sym: [-0.2, 0.12] },
  "fg-8": { set: "flier", n: 1, name: "Zwei Stadtränder mit Fluggerät", city: [{ s: [1] }, { s: [3] }], field: F_H, fly: 2, sym: [0, 0.27] },

  // ---------------- Die Fähren (8) ----------------
  "fa-1": { set: "ferries", n: 2, name: "See mit drei Stegen", lake: true, road: [[1], [2], [3]], field: F_W },
  "fa-2": { set: "ferries", n: 1, name: "See mit vier Stegen", lake: true, road: [[0], [1], [2], [3]], field: F_X },
  "fa-3": { set: "ferries", n: 1, name: "See mit zwei Stegen", lake: true, road: [[0], [2]], field: F_U },
  "fa-4": { set: "ferries", n: 1, name: "See mit Stegen über Eck", lake: true, road: [[2], [3]], field: F_V },
  "fa-5": { set: "ferries", n: 1, name: "See am Stadtrand", lake: true, city: [{ s: [0] }], road: [[1], [3]], field: F_D },
  "fa-6": { set: "ferries", n: 1, name: "See am Stadtrand mit drei Stegen", lake: true, city: [{ s: [0] }], road: [[1], [2], [3]], field: F_L },
  "fa-7": { set: "ferries", n: 1, name: "See an der Stadtecke", lake: true, city: [{ s: [0, 3] }], road: [[1], [2]], field: F_P },

  // ---------------- Die Goldminen (8) ----------------
  "go-1": { set: "gold", n: 1, name: "Gerade Straße mit Goldmine", road: [[0, 2]], field: F_U, gold: true, sym: [0.27, 0.15] },
  "go-2": { set: "gold", n: 1, name: "Kurve mit Goldmine", road: [[2, 3]], field: F_V, gold: true, sym: [0.2, -0.2] },
  "go-3": { set: "gold", n: 1, name: "Stadtrand mit Goldmine", city: [{ s: [0] }], field: F_E, gold: true, sym: [0.05, 0.22] },
  "go-4": { set: "gold", n: 1, name: "Stadtecke, Kurve, Goldmine", city: [{ s: [0, 3] }], road: [[1, 2]], field: F_P, gold: true, sym: [0.3, 0.3] },
  "go-5": { set: "gold", n: 1, name: "Kloster mit Goldmine", mon: true, field: [{ f: ALL8 }], gold: true, sym: [-0.27, 0.27] },
  "go-6": { set: "gold", n: 1, name: "Dreierkreuzung mit Goldmine", road: [[1], [2], [3]], field: F_W, gold: true, sym: [0.02, -0.26] },
  "go-7": { set: "gold", n: 1, name: "Stadtrand, Straße, Goldmine", city: [{ s: [0] }], road: [[1, 3]], field: F_D, gold: true, sym: [-0.18, 0.3] },
  "go-8": { set: "gold", n: 1, name: "Große Stadt mit Goldmine", city: [{ s: [0, 1, 3] }], field: F_R, gold: true, sym: [0.24, 0.4] },

  // ---------------- Magier & Hexe (8) ----------------
  "mh-1": { set: "mage", n: 1, name: "Stadtrand mit Zauber", city: [{ s: [0] }], field: F_E, magic: true, sym: [0.05, 0.22] },
  "mh-2": { set: "mage", n: 1, name: "Kurve mit Zauber", road: [[2, 3]], field: F_V, magic: true, sym: [0.2, -0.2] },
  "mh-3": { set: "mage", n: 1, name: "Gerade Straße mit Zauber", road: [[0, 2]], field: F_U, magic: true, sym: [-0.27, 0.12] },
  "mh-4": { set: "mage", n: 1, name: "Stadtecke mit Zauber", city: [{ s: [0, 3] }], field: F_N, magic: true, sym: [0.22, 0.22] },
  "mh-5": { set: "mage", n: 1, name: "Stadtrand, Kreuzung, Zauber", city: [{ s: [0] }], road: [[1], [2], [3]], field: F_L, magic: true, sym: [-0.3, 0.3] },
  "mh-6": { set: "mage", n: 1, name: "Stadt quer mit Zauber", city: [{ s: [1, 3] }], field: F_G, magic: true, sym: [-0.12, 0.08] },
  "mh-7": { set: "mage", n: 1, name: "Kloster mit Weg und Zauber", mon: true, road: [[2]], field: [{ f: ALL8 }], magic: true, sym: [-0.28, -0.28] },
  "mh-8": { set: "mage", n: 1, name: "Große Stadt, Tor, Zauber", city: [{ s: [0, 1, 3] }], road: [[2]], field: F_T, magic: true, sym: [-0.15, -0.1] },

  // ---------------- Die Räuber (8) ----------------
  "rb-1": { set: "robbers", n: 1, name: "Gerade Straße mit Räuber", road: [[0, 2]], field: F_U, robber: true, sym: [0.27, -0.15] },
  "rb-2": { set: "robbers", n: 1, name: "Kurve mit Räuber", road: [[2, 3]], field: F_V, robber: true, sym: [0.2, -0.2] },
  "rb-3": { set: "robbers", n: 1, name: "Dreierkreuzung mit Räuber", road: [[1], [2], [3]], field: F_W, robber: true, sym: [0.05, -0.27] },
  "rb-4": { set: "robbers", n: 1, name: "Viererkreuzung mit Räuber", road: [[0], [1], [2], [3]], field: F_X, robber: true, sym: [0.28, -0.28] },
  "rb-5": { set: "robbers", n: 1, name: "Stadtrand, Straße, Räuber", city: [{ s: [0] }], road: [[1, 3]], field: F_D, robber: true, sym: [0.18, 0.3] },
  "rb-6": { set: "robbers", n: 1, name: "Stadtrand, Kurve, Räuber", city: [{ s: [0] }], road: [[1, 2]], field: F_J, robber: true, sym: [-0.2, 0.15] },
  "rb-7": { set: "robbers", n: 1, name: "Stadtecke, Kurve, Räuber", city: [{ s: [0, 3] }], road: [[1, 2]], field: F_P, robber: true, sym: [0.3, 0.3] },
  "rb-8": { set: "robbers", n: 1, name: "Stadtrand mit Räuber", city: [{ s: [0] }], field: F_E, robber: true, sym: [0.05, 0.22] },

  // ---------------- Die Kornkreise (6) ----------------
  "kk-1": { set: "crop", n: 1, name: "Kornkreis Mistgabel", crop: "field", road: [[0], [2]], field: F_U },
  "kk-2": { set: "crop", n: 1, name: "Kornkreis Mistgabel am Stadtrand", crop: "field", city: [{ s: [0] }], field: F_E },
  "kk-3": { set: "crop", n: 1, name: "Kornkreis Keule", crop: "road", road: [[1], [2], [3]], field: F_W },
  "kk-4": { set: "crop", n: 1, name: "Kornkreis Keule, vier Wege", crop: "road", road: [[0], [1], [2], [3]], field: F_X },
  "kk-5": { set: "crop", n: 1, name: "Kornkreis Schild am Stadtrand", crop: "city", city: [{ s: [0] }], road: [[1], [3]], field: F_D },
  "kk-6": { set: "crop", n: 1, name: "Kornkreis Schild an der Stadtecke", crop: "city", city: [{ s: [0, 3] }], road: [[1], [2]], field: F_P }
};
for (const T of Object.values(TILES)) if (!T.set) T.set = "base";
export const TILE_IDS = Object.keys(TILES);
export const START_TILE = "D";
export const RIVER_START = "fl-q";

/** Erweiterungen der Big Box */
export const EXPANSIONS = [
  { id: "river", name: "Der Fluss", icon: "🌊", desc: "12 Flussplättchen werden zuerst gelegt – von der Quelle bis zum See." },
  { id: "abbot", name: "Der Abt", icon: "🧑‍🌾", desc: "Ein Abt je Spieler für Klöster und Gärten; vorzeitig zurückholen und werten." },
  { id: "inns", name: "Wirtshäuser & Kathedralen", icon: "🍺", desc: "Wirtshäuser verdoppeln Straßen, Kathedralen werten Städte höher – unfertig bringen sie nichts. Dazu ein großer Gefolgsmann." },
  { id: "traders", name: "Händler & Baumeister", icon: "🍷", desc: "Waren für fertige Städte, Baumeister für Doppelzüge, Schweine für fette Wiesen." },
  { id: "flier", name: "Die Fluggeräte", icon: "🪂", desc: "Gefolgsmann ins Fluggerät setzen, würfeln (1–3) und anderswo landen." },
  { id: "messages", name: "Die Depeschen", icon: "📜", desc: "Zwei Wertungsfiguren; wer auf ein dunkles Feld (5, 10, 15 …) kommt, erhält eine Depesche." },
  { id: "ferries", name: "Die Fähren", icon: "⛴️", desc: "Seen mit Stegen – Fähren verbinden Straßen und lassen sich versetzen." },
  { id: "gold", name: "Die Goldminen", icon: "🪙", desc: "Goldbarren auf den Plättchen gehen an die Mehrheit fertiger Gebiete." },
  { id: "mage", name: "Magier & Hexe", icon: "🧙", desc: "Der Magier bringt +1 je Plättchen, die Hexe halbiert die Wertung." },
  { id: "robbers", name: "Die Räuber", icon: "🥷", desc: "Räuber schnappen sich die Hälfte der nächsten Punkte eines Mitspielers." },
  { id: "crop", name: "Die Kornkreise", icon: "🌀", desc: "Alle setzen einen Gefolgsmann dazu – oder müssen einen zurücknehmen." }
];
export const EXP_IDS = EXPANSIONS.map(x => x.id);
export const SET_TILES = Object.fromEntries(["base", ...EXP_IDS].map(s => [s, TILE_IDS.filter(id => TILES[id].set === s)]));

export const KIND_NAME = { city: "Stadt", road: "Straße", field: "Wiese", mon: "Kloster", garden: "Garten" };
export const ROLE_NAME = { city: "Ritter", road: "Wegelagerer", field: "Bauer", mon: "Mönch", garden: "Abt" };
export const FIG_NAME = { n: "Gefolgsmann", big: "Großer Gefolgsmann", abbot: "Abt", builder: "Baumeister", pig: "Schwein", fly: "Fluggerät" };
const FIG_ACC = { abbot: "den Abt", builder: "den Baumeister", pig: "das Schwein" };
export const GOODS = { wine: "Wein", grain: "Getreide", cloth: "Tuch" };
export const GOODS_ICON = { wine: "🍷", grain: "🌾", cloth: "🧵" };
export const CROP_NAME = { field: "Mistgabel (Bauern)", road: "Keule (Wegelagerer)", city: "Schild (Ritter)" };
export const DIR8 = ["Norden", "Nordosten", "Osten", "Südosten", "Süden", "Südwesten", "Westen", "Nordwesten"];
export const MESSAGES = {
  1: { name: "Kleinste Stadt", text: "Werte deine kleinste Stadt (wie bei Spielende, ohne Mehrheit). Der Ritter bleibt." },
  2: { name: "Kleinste Straße", text: "Werte deine kleinste Straße (wie bei Spielende, ohne Mehrheit)." },
  3: { name: "Kleinstes Kloster", text: "Werte dein kleinstes Kloster bzw. deinen kleinsten Garten (wie bei Spielende)." },
  4: { name: "Weiterer Zug", text: "Spiele sofort einen weiteren ganzen Zug." },
  5: { name: "Wappen", text: "2 Punkte je Wappen in jeder Stadt, in der du einen Ritter hast." },
  6: { name: "Ritter", text: "2 Punkte je eigenem Ritter." },
  7: { name: "Bauern", text: "2 Punkte je eigenem Bauern." },
  8: { name: "Gefolgsmann zurück", text: "Werte ein Gebiet mit einem deiner Gefolgsleute (wie bei Spielende, nur mit Mehrheit) und nimm ihn zurück." }
};
export const COLORS = [
  { name: "Rot", c: "#e53935" }, { name: "Blau", c: "#1e88e5" }, { name: "Gelb", c: "#fdd835" },
  { name: "Grün", c: "#43a047" }, { name: "Schwarz", c: "#424242" }, { name: "Lila", c: "#8e24aa" }
];
const DX = [0, 1, 0, -1], DY = [-1, 0, 1, 0];
export const DX8 = [0, 1, 1, 1, 0, -1, -1, -1], DY8 = [-1, -1, 0, 1, 1, 1, 0, -1];
const key = (x, y) => x + "," + y;
const isRiver = id => !!TILES[id].river;

// ---------------------------------------------------------------------
// Plättchen drehen (mit Zwischenspeicher)
// ---------------------------------------------------------------------
const rotCache = new Map();
/** Gedrehte Merkmale: feats[{k, sides, slots, p, cities, cath, goods, inn}], edge[4] ('C'|'R'|'W'|'F'), sideFeat[4], slotFeat[8], mon */
export function rot(id, r) {
  const ck = id + ":" + r;
  if (rotCache.has(ck)) return rotCache.get(ck);
  const T = TILES[id];
  const feats = [];
  const cityIdx = [];
  for (const c of T.city || []) { cityIdx.push(feats.length); feats.push({ k: "city", sides: c.s.map(s => (s + r) % 4), p: c.p || 0, cath: !!c.cath, goods: c.g || null }); }
  for (const rd of T.road || []) { const o = Array.isArray(rd) ? { s: rd } : rd; feats.push({ k: "road", sides: o.s.map(s => (s + r) % 4), inn: !!o.inn }); }
  for (const rv of T.river || []) feats.push({ k: "river", sides: rv.map(s => (s + r) % 4) });
  for (const f of T.field || []) feats.push({ k: "field", slots: f.f.map(x => (x + 2 * r) % 8), cities: (f.c || []).map(i => cityIdx[i]) });
  if (T.mon) feats.push({ k: "mon" });
  if (T.garden) feats.push({ k: "garden" });
  const edge = ["F", "F", "F", "F"], sideFeat = [-1, -1, -1, -1], slotFeat = Array(8).fill(-1);
  feats.forEach((f, i) => {
    if (f.sides) for (const s of f.sides) { edge[s] = f.k === "city" ? "C" : f.k === "river" ? "W" : "R"; sideFeat[s] = i; }
    if (f.slots) for (const x of f.slots) slotFeat[x] = i;
  });
  const out = { id, r, feats, edge, sideFeat, slotFeat, mon: !!T.mon, fly: T.fly != null ? (T.fly + 2 * r) % 8 : null };
  rotCache.set(ck, out);
  return out;
}

/** Position eines Gefolgsmanns auf dem Merkmal (Einheitsquadrat −0.5…0.5, gedreht) */
const SLOT_XY = [[-0.22, -0.4], [0.22, -0.4], [0.4, -0.22], [0.4, 0.22], [0.22, 0.4], [-0.22, 0.4], [-0.4, 0.22], [-0.4, -0.22]];
const SIDE_XY = [[0, -0.5], [0.5, 0], [0, 0.5], [-0.5, 0]];
const rotXY = (x, y, r) => { for (let i = 0; i < r; i++) [x, y] = [-y, x]; return [x, y]; };
export function featPos(id, r, fi) {
  const T = TILES[id];
  if (fi === -1) { const [x, y] = T.sym || [0.25, 0.25]; return rotXY(x, y, r); }   // Fluggerät
  const f = rot(id, 0).feats[fi];
  const ov = T.pos && T.pos[fi];
  let x = 0, y = 0;
  if (ov) [x, y] = ov;
  else if (f.k === "mon") [x, y] = T.monPos ? [T.monPos[0], T.monPos[1] + 0.05] : [0, 0.05];
  else if (f.k === "garden") [x, y] = T.gardenPos || [0.25, 0.25];
  else if (f.k === "city") {
    if (f.sides.length === 4) { x = 0.12; y = 0.1; }
    else { for (const s of f.sides) { x += SIDE_XY[s][0]; y += SIDE_XY[s][1]; } x /= f.sides.length; y /= f.sides.length; const k = f.sides.length === 1 ? 0.62 : f.sides.length === 3 ? -0.5 : 0.7; x *= k; y *= k; if (f.sides.length === 2 && f.sides[0] % 2 === f.sides[1] % 2) { x = 0; y = -0.02; } }
  } else if (f.k === "road" || f.k === "river") {
    if (f.sides.length === 1) { const [sx, sy] = SIDE_XY[f.sides[0]]; x = sx * (T.lake ? 0.72 : 0.55); y = sy * (T.lake ? 0.72 : 0.55); }
    else { const [ax, ay] = SIDE_XY[f.sides[0]], [bx, by] = SIDE_XY[f.sides[1]]; x = (ax + bx) * 0.36; y = (ay + by) * 0.36; }
  } else if (f.k === "field") {
    for (const s of f.slots) { x += SLOT_XY[s][0]; y += SLOT_XY[s][1]; }
    x /= f.slots.length; y /= f.slots.length;
    const len = Math.hypot(x, y);
    if (len < 0.15) { // Wiese rundherum: in eine freie Ecke
      const s = f.slots[Math.floor(f.slots.length / 2)];
      x = SLOT_XY[s][0] * 0.75; y = SLOT_XY[s][1] * 0.75;
    } else { const k = Math.min(1.05, 0.36 / len); x *= k * 1.1; y *= k * 1.1; }
  }
  return rotXY(x, y, r);
}
// Ein paar Positionen von Hand, wo die Rechnung unschön liegt
TILES.D.pos = { 0: [0, -0.33], 1: [0.28, 0], 2: [-0.2, -0.16], 3: [0, 0.3] };
TILES.J.pos = { 2: [0.37, 0.37], 3: [-0.2, 0.05] };
TILES.K.pos = { 2: [-0.37, 0.37], 3: [0.2, 0.05] };
TILES.L.pos = { 0: [0, -0.37], 1: [0.3, 0], 2: [0, 0.3], 3: [-0.3, 0], 4: [0.27, -0.15], 5: [0.3, 0.3], 6: [-0.3, 0.3] };
TILES.O.pos = { 0: [-0.26, -0.26], 1: [0.32, 0.03], 2: [0.37, 0.37], 3: [0.14, 0.14] };
TILES.P.pos = TILES.O.pos;
TILES.S.pos = { 0: [0, -0.15], 1: [0, 0.36], 2: [0.28, 0.38], 3: [-0.28, 0.38] };
TILES.T.pos = TILES.S.pos;
TILES.U.pos = { 0: [0, 0.12], 1: [0.3, 0], 2: [-0.3, 0] };
TILES.V.pos = { 0: [-0.18, 0.18], 1: [-0.34, 0.34], 2: [0.15, -0.15] };
TILES.W.pos = { 0: [0.3, 0], 1: [0, 0.3], 2: [-0.3, 0], 3: [0, -0.25], 4: [0.3, 0.3], 5: [-0.3, 0.3] };
TILES.X.pos = { 0: [0, -0.3], 1: [0.3, 0], 2: [0, 0.3], 3: [-0.3, 0], 4: [0.3, -0.3], 5: [0.3, 0.3], 6: [-0.3, 0.3], 7: [-0.3, -0.3] };
TILES.A.pos = { 0: [0, 0.34], 1: [0.32, -0.32] };
TILES.B.pos = { 0: [0.32, -0.32] };
TILES.F.pos = { 0: [0, 0], 1: [0, -0.4], 2: [0, 0.4] };
TILES.G.pos = TILES.F.pos;
TILES.H.pos = { 0: [0.36, 0], 1: [-0.36, 0], 2: [0, 0] };
TILES.I.pos = { 0: [0, -0.36], 1: [-0.36, 0], 2: [0.2, 0.2] };
// Erweiterungen: gleiche Formen wie im Grundspiel bekommen dieselben Positionen
const SAME_POS = { U: ["ab-2", "wk-2", "fg-1", "go-1", "mh-3", "rb-1"], V: ["ab-1", "wk-3", "fg-2", "go-2", "mh-2", "rb-2"], W: ["ab-6", "wk-6", "fg-5", "go-6", "rb-3", "hb-21"], X: ["wk-16", "rb-4", "wk-13"],
  D: ["wk-4", "wk-15", "hb-8", "fg-6", "go-7", "rb-5"], J: ["hb-13", "fg-7", "rb-6"], K: ["wk-12"], L: ["wk-11", "hb-6", "mh-5", "fa-6"], O: ["wk-5", "hb-5", "go-4", "rb-7"],
  S: ["wk-8", "hb-7", "mh-8"], F: ["hb-3", "hb-12", "mh-6"], H: ["ab-5", "hb-9", "fg-8"], I: ["hb-15"], A: ["mh-7"], B: ["go-5"] };
for (const [src, list] of Object.entries(SAME_POS)) for (const id of list) TILES[id].pos = { ...TILES[src].pos, ...(TILES[id].pos || {}) };
Object.assign(TILES["wk-14"], { pos: { 0: [0, -0.36], 1: [-0.36, 0], 2: [0.32, 0.03], 3: [0.37, 0.37], 4: [0.05, 0.05] } });
Object.assign(TILES["wk-7"], { pos: { 0: [0, -0.37], 1: [0, 0.37], 2: [0.2, 0], 3: [-0.25, -0.17], 4: [0.25, 0.17] } });
Object.assign(TILES["hb-18"], { pos: { 0: [0.37, 0], 1: [-0.37, 0], 2: [0, 0.2], 3: [0.17, -0.25], 4: [-0.17, 0.25] } });
Object.assign(TILES["hb-16"], { pos: { 0: [0, -0.3], 1: [0.3, 0], 2: [0.3, -0.3], 3: [0.3, 0.3], 4: [-0.3, 0.3], 5: [-0.3, -0.3] } });
Object.assign(TILES["hb-19"], { pos: { 0: [0.2, -0.2], 1: [0, 0.35], 2: [-0.3, 0.15] } });
Object.assign(TILES["hb-20"], { pos: { 0: [0.12, -0.12], 1: [-0.12, 0.12], 2: [0.35, -0.35], 3: [-0.35, 0.35], 4: [0.25, 0.25] } });
Object.assign(TILES["wk-9"], { pos: { 0: [0, -0.37], 1: [0, 0.4], 2: [-0.32, 0.25] } });
Object.assign(TILES["hb-17"], { pos: { 0: [0, -0.37], 1: [-0.32, 0.28] } });
Object.assign(TILES["fl-3"], { pos: { 0: [0.3, 0.03] } });
Object.assign(TILES["fl-4"], { pos: { 0: [0.15, -0.15], 2: [0.35, -0.35], 3: [-0.35, 0.35], 4: [0.25, 0.25] } });
Object.assign(TILES["fl-5"], { pos: { 0: [0.37, 0], 1: [-0.37, 0], 3: [0.18, 0.3], 4: [-0.18, -0.3] } });
Object.assign(TILES["fl-6"], { pos: { 0: [0, -0.37], 1: [0.07, 0.33], 3: [0.3, -0.12], 4: [0.3, 0.32], 5: [-0.3, 0.32] } });
Object.assign(TILES["fl-7"], { pos: { 0: [0.04, -0.36], 2: [-0.35, 0.35], 3: [0.33, 0.3] } });
Object.assign(TILES["fl-8"], { pos: { 0: [0.2, -0.2], 2: [-0.35, 0.35], 3: [0.2, 0.36] } });
Object.assign(TILES["fl-9"], { pos: { 0: [0.37, 0], 2: [0.2, 0.3], 3: [-0.3, -0.1] } });
const CORNER2 = { pos: { 0: [-0.26, -0.26], 1: [0.33, 0.08], 2: [0.08, 0.33], 3: [0.36, 0.36], 4: [0.3, -0.1] }, hub: [0.16, 0.16] };
TILES["wk-10"].pos = CORNER2.pos; TILES["wk-10"].hub = CORNER2.hub;
for (const id of ["fa-7", "kk-6"]) Object.assign(TILES[id], { pos: { 0: [-0.26, -0.26], 1: [0.42, 0.05], 2: [0.05, 0.42], 3: [0.4, 0.4], 4: [0.3, -0.12] }, hub: [0.21, 0.21], hubR: 0.15 });
for (const id of ["fa-5", "kk-5"]) TILES[id].pos = { 3: [0.28, -0.2], 4: [0, 0.33] };
TILES["fl-7"].hub = TILES["fl-7"].monPos;
TILES["fl-6"].hub = [0, 0.13];
// Lage der Wirtshäuser (Zeichnung)
const INN = { "wk-2": [0.24, -0.2], "wk-3": [-0.3, 0.3], "wk-4": [0.24, 0.2], "wk-5": [0.33, 0.33], "wk-6": [0.2, 0.3], "wk-8": [0.25, 0.37], "wk-12": [-0.3, 0.3], "wk-16": [0.2, -0.3] };
for (const [id, p] of Object.entries(INN)) TILES[id].innPos = p;
Object.assign(TILES["fl-q"], { pos: { 1: [0.28, -0.25] } });
Object.assign(TILES["fl-s"], { pos: { 1: [0.32, -0.32] } });
Object.assign(TILES["fl-1"], { pos: { 1: [0.3, 0], 2: [-0.3, 0] } });
Object.assign(TILES["fl-2"], { pos: { 1: [-0.34, 0.34], 2: [0.15, -0.15] } });

// ---------------------------------------------------------------------
// Regeln
// ---------------------------------------------------------------------
const extOff = () => Object.fromEntries(EXP_IDS.map(id => [id, false]));
export const DEFAULT_RULES = {
  meeples: 7,
  farmers: true,
  cityTile: 2, cityPennant: 2, cityIncTile: 1, cityIncPennant: 1,
  smallCity: false,          // Stadt aus 2 Plättchen bringt nur 1 Punkt je Plättchen (alte Regel)
  roadTile: 1, roadIncTile: 1,
  monastery: 9, monasteryInc: true,
  farmerCity: 3,
  handSize: 1,               // so viele Plättchen auf der Hand (1 = Original)
  unplaceable: "discard",    // discard = aus dem Spiel | back = zurück in den Stapel
  endScore: 0,               // 0 = bis alle Plättchen liegen; sonst Spielende bei so vielen Punkten
  ext: extOff(),
  // Erweiterungen
  garden: 9,                                   // Der Abt: fertiger Garten
  innTile: 2, cathTile: 3, cathPennant: 3,     // Wirtshäuser & Kathedralen
  bigWeight: 2, bigCount: 1,
  goodsPts: 10, pigBonus: 1, builder: true, pigs: true,   // Händler & Baumeister
  flyMax: 3,                                   // Fluggeräte: Würfel 1 … flyMax
  msgPts: 2,                                   // Depeschen: statt Aktion so viele Punkte
  robberEnd: 3,                                // Räuber, der am Ende noch steht
  mageBonus: 1,                                // Magier: + je Plättchen
  goldStep: 3,                                 // Goldminen: alle 3 Barren steigt der Wert je Barren um 1
  deck: Object.fromEntries(TILE_IDS.map(id => [id, id === RIVER_START ? 0 : TILES[id].n - (id === START_TILE ? 1 : 0)])),
  startTile: START_TILE
};
const allExt = () => Object.fromEntries(EXP_IDS.map(id => [id, true]));
export const RULE_PRESETS = [
  { id: "original", name: "Original", desc: "Die Regeln des Grundspiels mit Bauern.", rules: {} },
  { id: "einsteiger", name: "Einsteiger", desc: "Ohne Bauern – nur Städte, Straßen und Klöster.", rules: { farmers: false } },
  { id: "taktik", name: "Taktik", desc: "3 Plättchen auf der Hand – du wählst, welches du legst.", rules: { handSize: 3 } },
  { id: "kurz", name: "Kurz", desc: "Halber Stapel (36 Plättchen) – schnelle Runde.", rules: { deck: halfDeck() } },
  { id: "punkte", name: "Wettlauf", desc: "Wer zuerst 60 Punkte hat, löst das Spielende aus.", rules: { endScore: 60 } },
  { id: "bigbox", name: "Big Box (alles)", desc: "Grundspiel mit allen 11 Erweiterungen der Big Box – rund 170 Plättchen.", rules: { ext: allExt() } },
  { id: "gross", name: "Die großen Zwei", desc: "Fluss, Abt, Wirtshäuser & Kathedralen sowie Händler & Baumeister.", rules: { ext: { river: true, abbot: true, inns: true, traders: true } } },
  { id: "minis", name: "Mini-Erweiterungen", desc: "Fluggeräte, Depeschen, Fähren, Goldminen, Magier & Hexe, Räuber und Kornkreise.", rules: { ext: { flier: true, messages: true, ferries: true, gold: true, mage: true, robbers: true, crop: true } } },
  { id: "fluss", name: "Mit Fluss", desc: "Grundspiel, das mit dem Fluss beginnt.", rules: { ext: { river: true } } }
];
function halfDeck() { const d = {}; for (const id of TILE_IDS) { if (TILES[id].set !== "base") continue; d[id] = Math.max(id === START_TILE ? 0 : 1, Math.round(TILES[id].n / 2) - (id === START_TILE ? 1 : 0)); } return d; }

const clampInt = (v, lo, hi, d) => { v = Math.round(Number(v)); return Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d; };
/** Regeln, die für Menschen und Bots getrennt eingestellt werden können */
export const SPLIT_RULES = ["meeples", "cityTile", "cityPennant", "cityIncTile", "cityIncPennant", "smallCity", "roadTile", "roadIncTile", "monastery", "monasteryInc", "farmerCity", "handSize", "endScore",
  "garden", "innTile", "cathTile", "cathPennant", "bigCount", "goodsPts", "pigBonus", "builder", "pigs", "flyMax", "msgPts", "robberEnd", "mageBonus", "goldStep"];
/** Regeln, die nur beim Spielstart wirken */
export const SETUP_RULES = ["meeples", "bigCount", "builder", "pigs", "ext", "deck", "startTile"];
export const rulesOf = (G, p) => rulesFor(G, p);
/** Regeln im laufenden Spiel ändern */
export function changeRules(G, rules, bot, note) {
  G.fx = [];
  const ch = changeRulesBase(G, rules, bot, { split: SPLIT_RULES, locked: SETUP_RULES, normalize: normalizeRules });
  if (ch.length) { log(G, null, "Die Regeln wurden geändert" + (note ? ": " + note : "") + "."); fx(G, { k: "rules" }); }
  return ch;
}
export function normalizeRules(r) {
  r = r || {};
  const d = DEFAULT_RULES, out = { ...d, ...r };
  out.meeples = clampInt(out.meeples, 1, 20, 7);
  out.farmers = out.farmers !== false;
  for (const k of ["cityTile", "cityPennant", "cityIncTile", "cityIncPennant", "roadTile", "roadIncTile", "farmerCity", "innTile", "cathTile", "cathPennant", "pigBonus", "mageBonus", "msgPts", "robberEnd"]) out[k] = clampInt(out[k], 0, 10, d[k]);
  out.monastery = clampInt(out.monastery, 0, 30, 9);
  out.garden = clampInt(out.garden, 0, 30, 9);
  out.monasteryInc = out.monasteryInc !== false;
  out.smallCity = !!out.smallCity;
  out.handSize = clampInt(out.handSize, 1, 5, 1);
  out.unplaceable = out.unplaceable === "back" ? "back" : "discard";
  out.endScore = clampInt(out.endScore, 0, 999, 0);
  out.bigWeight = clampInt(out.bigWeight, 1, 5, 2);
  out.bigCount = clampInt(out.bigCount, 0, 5, 1);
  out.goodsPts = clampInt(out.goodsPts, 0, 30, 10);
  out.flyMax = clampInt(out.flyMax, 1, 6, 3);
  out.goldStep = clampInt(out.goldStep, 1, 10, 3);
  out.builder = out.builder !== false;
  out.pigs = out.pigs !== false;
  const ext = r.ext || {};
  out.ext = Object.fromEntries(EXP_IDS.map(id => [id, !!ext[id]]));
  out.deck = {};
  for (const id of TILE_IDS) out.deck[id] = id === RIVER_START ? 0 : clampInt((r.deck || d.deck)[id] ?? d.deck[id], 0, 40, d.deck[id]);
  out.startTile = TILES[out.startTile] && TILES[out.startTile].set === "base" ? out.startTile : START_TILE;
  return out;
}
/** Plättchen, die wirklich in den Stapel kommen (nur aktive Erweiterungen; Gärten ersetzen Grundspiel-Plättchen) */
export function effectiveDeck(R) {
  const d = {};
  for (const id of TILE_IDS) {
    const T = TILES[id];
    if (id === RIVER_START || (T.set !== "base" && !R.ext[T.set])) continue;
    d[id] = R.deck[id] || 0;
  }
  if (R.ext.abbot) for (const id of SET_TILES.abbot) { const rep = TILES[id].rep; if (rep && d[rep] != null) d[rep] = Math.max(0, d[rep] - (d[id] || 0)); }
  return d;
}
export const deckSize = R => Object.values(effectiveDeck(R)).reduce((s, n) => s + n, 0);
export const startTileOf = R => R.ext.river ? RIVER_START : R.startTile;

// ---------------------------------------------------------------------
// Zufall
// ---------------------------------------------------------------------
const rnd = Math.random;
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

// ---------------------------------------------------------------------
// Neues Spiel
// ---------------------------------------------------------------------
function newPlayer(p, i, R) {
  const X = R.ext;
  return {
    name: p.name || "Spieler " + (i + 1), color: p.color || COLORS[i % COLORS.length].c, bot: !!p.bot, level: p.level || "normal",
    score: 0, meeples: R.meeples, hand: [],
    big: X.inns ? R.bigCount : 0, abbot: X.abbot ? 1 : 0, builder: X.traders && R.builder ? 1 : 0, pig: X.traders && R.pigs ? 1 : 0,
    goods: { wine: 0, grain: 0, cloth: 0 }, gold: 0, mk: [0, 0], rob: X.robbers ? -1 : null,
    cat: { city: 0, road: 0, mon: 0, field: 0, goods: 0, gold: 0, extra: 0 }
  };
}
export function newGame({ rules, bot = null, players, start }) {
  rules = normalizeRules(rules);
  const n = players.length, X = rules.ext;
  const G = {
    v: 2, rules,
    players: players.map((p, i) => newPlayer(p, i, rules)),
    board: {}, groups: {}, nextG: 1, meeples: [],
    deck: [], cur: 0, phase: "place", last: null, turn: 1, log: [], fx: [], discarded: 0, started: Date.now(),
    gold: {}, ferries: [], mage: null, witch: null, msgDeck: X.messages ? shuffle([1, 2, 3, 4, 5, 6, 7, 8]) : [],
    riverEnd: null, riverTurn: 0, riverLoose: false, tp: null, bonusQ: [], bonusTurn: null,
    start: Number.isInteger(start) && start >= 0 && start < n ? start : Math.floor(rnd() * n)
  };
  setBotRules(G, bot, SPLIT_RULES, normalizeRules);
  if (G.botRules) G.players = players.map((p, i) => newPlayer(p, i, rulesFor(G, i)));
  const eff = effectiveDeck(rules);
  const normal = [], river = [];
  let lake = 0;
  for (const [id, c] of Object.entries(eff)) for (let i = 0; i < c; i++) {
    if (TILES[id].rend) lake++;
    else (isRiver(id) ? river : normal).push(id);
  }
  G.deck = shuffle(normal);
  for (let i = 0; i < lake; i++) G.deck.push("fl-s");
  G.deck.push(...shuffle(river));
  // Startkarte
  placeTile(G, startTileOf(rules), 0, 0, 0);
  if (X.river) G.riverEnd = { x: 0, y: 0, s: rot(RIVER_START, 0).feats.find(f => f.k === "river").sides[0] };
  G.last = null; G.prevPlace = null;
  G.cur = G.start;
  for (let i = 0; i < n; i++) refill(G, (G.start + i) % n);
  log(G, null, "Neues Spiel. " + G.players[G.cur].name + " beginnt.");
  fx(G, { k: "turn", p: G.cur });
  if (!G.players[G.cur].hand.length) nextTurn(G);
  return G;
}
/** Alte Spielstände auf den aktuellen Stand bringen */
export function revive(G) {
  G.rules = normalizeRules(G.rules);
  reviveBot(G, SPLIT_RULES, normalizeRules);
  const R = G.rules;
  if (!G.fx) G.fx = [];
  G.players.forEach((p, i) => {
    const d = newPlayer(p, i, R);
    for (const k of ["big", "abbot", "builder", "pig", "goods", "gold", "mk", "rob"]) if (p[k] === undefined) p[k] = d[k];
    p.cat = { ...d.cat, ...(p.cat || {}) };
  });
  for (const m of G.meeples) if (!m.t) m.t = "n";
  for (const k of ["gold"]) if (!G[k]) G[k] = {};
  if (!G.ferries) G.ferries = [];
  if (!G.msgDeck) G.msgDeck = [];
  if (!G.bonusQ) G.bonusQ = [];
  if (G.mage === undefined) G.mage = null;
  if (G.witch === undefined) G.witch = null;
  if (G.phase === "meeple" && !G.tp && G.last) {
    const T = tileAt(G, G.last.x, G.last.y);
    G.tp = { t: T.t, x: G.last.x, y: G.last.y, done: { gold: 1, magic: 1, magic2: 1, robber: 1 }, step: "fig", msgs: 0, extra: 0, who: G.cur };
  }
  G.v = 2;
  return G;
}

const DU_VERB = { legt: "legst", nimmt: "nimmst", "erhält": "erhältst", "würfelt": "würfelst", wertet: "wertest", "wählt": "wählst", fliegt: "fliegst", holt: "holst", bekommt: "bekommst", darf: "darfst", macht: "machst", gewinnt: "gewinnst", beginnt: "beginnst", gewinnen: "gewinnen" };
/** Wer im Spiel „Du“ heißt, wird auch so angesprochen */
export const duText = t => t.replace(/(^|[.!:] )Du ([A-Za-zäöüß]+)/g, (m, a, v) => a + "Du " + (DU_VERB[v] || v)).replace(/\bDus /g, "Dein ").replace(/ (von|zu) Du\b/g, " $1 dir");
function log(G, p, text) { text = duText(text); G.log.push({ p, text, t: G.turn }); if (G.log.length > 250) G.log.splice(0, G.log.length - 250); }
function fx(G, e) { (G.fx || (G.fx = [])).push(e); }
const pname = (G, p) => G.players[p].name;

// ---------------------------------------------------------------------
// Union-Find
// ---------------------------------------------------------------------
export function find(G, id) {
  let g = G.groups[id];
  let root = id;
  while (g.par) { root = g.par; g = G.groups[root]; }
  let cur = id;
  while (G.groups[cur].par && G.groups[cur].par !== root) { const nx = G.groups[cur].par; G.groups[cur].par = root; cur = nx; }
  return root;
}
/** Zwei Gebiete vereinen; edge = über eine gemeinsame Kante (zieht 2 offene Enden ab), sonst z. B. über eine Fähre */
function union(G, a, b, edge = true) {
  a = find(G, a); b = find(G, b);
  const A = G.groups[a];
  if (a === b) { if (edge && A.open != null) A.open -= 2; return a; }
  const B = G.groups[b];
  const set = new Set(A.tiles); for (const t of B.tiles) set.add(t);
  A.tiles = [...set];
  if (A.open != null) A.open = A.open + B.open - (edge ? 2 : 0);
  if (A.pen != null) A.pen += B.pen || 0;
  if (B.cath) A.cath = true;
  if (B.inn) A.inn = true;
  if (A.goods && B.goods) for (const w in B.goods) A.goods[w] = (A.goods[w] || 0) + B.goods[w];
  for (const [p, n] of Object.entries(B.m)) A.m[p] = (A.m[p] || 0) + n;
  if (A.cities) A.cities = [...new Set([...A.cities, ...B.cities])];
  A.done = !!(A.done && B.done);
  B.par = a;
  delete B.tiles; delete B.m; delete B.cities; delete B.goods;
  return a;
}
const unionField = (G, a, b) => union(G, a, b, false);

// ---------------------------------------------------------------------
// Legen
// ---------------------------------------------------------------------
export const tileAt = (G, x, y) => G.board[key(x, y)];
/** Der Fluss: muss an das offene Flussende, keine zwei Kurven in dieselbe Richtung, keine Kurve auf bestehende Flussplättchen zu */
function riverCheck(G, id, x, y, r) {
  const rv = rot(id, r).feats.find(f => f.k === "river");
  if (!rv) return { ok: true };
  const E = G.riverEnd;
  if (!E || E.x + DX[E.s] !== x || E.y + DY[E.s] !== y) return { ok: false };
  const inS = (E.s + 2) % 4;
  if (!rv.sides.includes(inS)) return { ok: false };
  if (rv.sides.length === 1) return { ok: true, out: null, turn: 0 };
  const out = rv.sides[0] === inS ? rv.sides[1] : rv.sides[0];
  const turn = (out - E.s + 4) % 4;
  if (G.riverLoose) return { ok: true, out, turn };
  if (turn && turn === G.riverTurn) return { ok: false };
  const nx = x + DX[out], ny = y + DY[out];
  if (tileAt(G, nx, ny)) return { ok: false };
  if (turn) for (let s = 0; s < 4; s++) {
    const ax = nx + DX[s], ay = ny + DY[s];
    if (ax === x && ay === y) continue;
    const t = tileAt(G, ax, ay);
    if (t && TILES[t.t].river) return { ok: false };
  }
  return { ok: true, out, turn };
}
export function fits(G, id, x, y, r) {
  if (tileAt(G, x, y)) return false;
  const rt = rot(id, r);
  let nb = 0;
  for (let s = 0; s < 4; s++) {
    const t = tileAt(G, x + DX[s], y + DY[s]);
    if (!t) continue;
    nb++;
    if (rot(t.t, t.r).edge[(s + 2) % 4] !== rt.edge[s]) return false;
  }
  if (!nb) return false;
  if (TILES[id].river) return riverCheck(G, id, x, y, r).ok;
  return true;
}
/** Freie Felder neben gelegten Plättchen */
export function frontier(G) {
  const out = new Map();
  for (const k of Object.keys(G.board)) {
    const [x, y] = k.split(",").map(Number);
    for (let s = 0; s < 4; s++) { const nx = x + DX[s], ny = y + DY[s], nk = key(nx, ny); if (!G.board[nk]) out.set(nk, [nx, ny]); }
  }
  return [...out.values()];
}
/** Alle erlaubten Lagen eines Plättchens [{x,y,r}] */
export function placements(G, id) {
  const out = [];
  const sym = symmetric(id);
  const cells = isRiver(id) && G.riverEnd ? [[G.riverEnd.x + DX[G.riverEnd.s], G.riverEnd.y + DY[G.riverEnd.s]]] : frontier(G);
  for (const [x, y] of cells) for (let r = 0; r < 4; r++) {
    if (sym.has(r)) continue;
    if (fits(G, id, x, y, r)) out.push({ x, y, r });
  }
  return out;
}
// Drehungen, die genauso aussehen wie eine kleinere (spart Rechenzeit, z. B. Kloster 4×, Kreuzung 4×)
const symCache = new Map();
function symmetric(id) {
  if (symCache.has(id)) return symCache.get(id);
  const seen = new Map(), skip = new Set();
  for (let r = 0; r < 4; r++) {
    const rt = rot(id, r);
    const sig = rt.edge.join("") + "|" + rt.fly + "|" + rt.feats.map(f => f.k + (f.sides ? f.sides.slice().sort().join("") : "") + (f.slots ? f.slots.slice().sort((a, b) => a - b).join(".") : "") + (f.p || "") + (f.inn ? "i" : "") + (f.cath ? "c" : "") + (f.goods || "")).sort().join(";");
    if (seen.has(sig)) skip.add(r); else seen.set(sig, r);
  }
  symCache.set(id, skip);
  return skip;
}
export const canPlaceAnywhere = (G, id) => isRiver(id) ? placements(G, id).length > 0 : frontier(G).some(([x, y]) => [0, 1, 2, 3].some(r => fits(G, id, x, y, r)));

function newGroup(G, data) { const id = "g" + G.nextG++; G.groups[id] = { par: null, m: {}, ...data }; return id; }
function featGroup(G, f, k, x, y) {
  if (f.k === "city") return newGroup(G, { k: "city", tiles: [k], open: f.sides.length, pen: f.p || 0, cath: f.cath, goods: f.goods ? { [f.goods]: 1 } : {} });
  if (f.k === "road") return newGroup(G, { k: "road", tiles: [k], open: f.sides.length, inn: f.inn });
  if (f.k === "river") return newGroup(G, { k: "river", tiles: [k], open: f.sides.length });
  if (f.k === "mon" || f.k === "garden") return newGroup(G, { k: f.k, tiles: [k], x, y });
  return newGroup(G, { k: "field", tiles: [k], cities: [] });
}
function placeTile(G, id, x, y, r) {
  const k = key(x, y), rt = rot(id, r);
  const g = rt.feats.map(f => featGroup(G, f, k, x, y));
  rt.feats.forEach((f, i) => { if (f.k === "field") G.groups[g[i]].cities = f.cities.map(ci => g[ci]); });
  G.board[k] = { t: id, r, g };
  G.prevPlace = { x, y, p: G.cur };
  for (let s = 0; s < 4; s++) {
    const nt = tileAt(G, x + DX[s], y + DY[s]);
    if (!nt) continue;
    const o = (s + 2) % 4, nr = rot(nt.t, nt.r);
    if (rt.sideFeat[s] >= 0) union(G, g[rt.sideFeat[s]], nt.g[nr.sideFeat[o]]);
    if (rt.edge[s] !== "C") {
      unionField(G, g[rt.slotFeat[2 * s]], nt.g[nr.slotFeat[2 * o + 1]]);
      unionField(G, g[rt.slotFeat[2 * s + 1]], nt.g[nr.slotFeat[2 * o]]);
    }
  }
  G.last = { x, y };
}
/** Straßen komplett neu verbinden (nötig, wenn eine Fähre versetzt wird) */
function rebuildRoads(G) {
  const doneNode = new Set(), nodes = [];
  for (const [k, T] of Object.entries(G.board)) rot(T.t, T.r).feats.forEach((f, i) => {
    if (f.k !== "road") return;
    if (G.groups[find(G, T.g[i])].done) doneNode.add(k + "#" + i);
    nodes.push([k, T, i, f]);
  });
  for (const id of Object.keys(G.groups)) if (G.groups[id].k === "road") delete G.groups[id];
  for (const [k, T, i, f] of nodes) T.g[i] = featGroup(G, f, k);
  for (const [k, T] of Object.entries(G.board)) {
    const [x, y] = k.split(",").map(Number), rt = rot(T.t, T.r);
    for (const s of [1, 2]) {
      const nt = tileAt(G, x + DX[s], y + DY[s]);
      if (!nt || rt.edge[s] !== "R") continue;
      const nr = rot(nt.t, nt.r);
      union(G, T.g[rt.sideFeat[s]], nt.g[nr.sideFeat[(s + 2) % 4]]);
    }
  }
  for (const f of G.ferries) { const T = tileAt(G, f.x, f.y); union(G, T.g[f.a], T.g[f.b], false); }
  for (const m of G.meeples) {
    const T = tileAt(G, m.x, m.y);
    if (m.fi < 0 || rot(T.t, T.r).feats[m.fi].k !== "road") continue;
    const g = G.groups[find(G, T.g[m.fi])];
    g.m[m.p] = (g.m[m.p] || 0) + weight(G, m.t);
  }
  const all = {};
  for (const [k, T, i] of nodes) { const r = find(G, T.g[i]); all[r] = (all[r] ?? true) && doneNode.has(k + "#" + i); }
  for (const [r, d] of Object.entries(all)) G.groups[r].done = d && G.groups[r].open === 0;
}

// ---------------------------------------------------------------------
// Figuren
// ---------------------------------------------------------------------
export const weight = (G, t) => t === "big" ? G.rules.bigWeight : (t === "builder" || t === "pig") ? 0 : 1;
const featOf = (G, m) => { const T = tileAt(G, m.x, m.y); return rot(T.t, T.r).feats[m.fi]; };
const rootOf = (G, m) => find(G, tileAt(G, m.x, m.y).g[m.fi]);
function addFigure(G, p, x, y, fi, t) {
  const T = tileAt(G, x, y), g = G.groups[find(G, T.g[fi])], w = weight(G, t);
  if (w) g.m[p] = (g.m[p] || 0) + w;
  G.meeples.push({ p, x, y, fi, t });
}
function supplyKey(t) { return t === "n" ? "meeples" : t; }
/** Figur vom Brett zurück in den Vorrat */
function removeFigure(G, idx) {
  const m = G.meeples[idx];
  const g = G.groups[rootOf(G, m)], w = weight(G, m.t);
  if (w && g.m[m.p] != null) { g.m[m.p] -= w; if (g.m[m.p] <= 0) delete g.m[m.p]; }
  G.players[m.p][supplyKey(m.t)]++;
  G.meeples.splice(idx, 1);
  return m;
}
/** Baumeister und Schweine gehen zurück, wenn kein eigener Gefolgsmann mehr im Gebiet steht */
function cleanupSpecials(G) {
  for (let i = G.meeples.length - 1; i >= 0; i--) {
    const m = G.meeples[i];
    if (m.t !== "builder" && m.t !== "pig") continue;
    const g = G.groups[rootOf(G, m)];
    if (!((g.m[m.p] || 0) > 0) || g.done) { removeFigure(G, i); fx(G, { k: "return", list: [m] }); }
  }
}

/** Mögliche Figuren für das gerade gelegte Plättchen: [{t, fi}] (fi = -1: Fluggerät) */
export function figureSpots(G) {
  const tp = G.tp;
  if (G.phase !== "meeple" || !tp) return [];
  const pi = G.cur, p = G.players[pi], R = G.rules, X = R.ext;
  const T = tileAt(G, tp.x, tp.y), rt = rot(T.t, T.r), TT = TILES[T.t];
  const out = [];
  if (X.crop && TT.crop) return out;   // auf dem Kornkreis-Plättchen darf niemand stehen
  rt.feats.forEach((f, i) => {
    if (f.k === "river") return;
    const g = G.groups[find(G, T.g[i])];
    if (g.done) return;
    if (f.k === "garden" && !X.abbot) return;
    const occ = Object.values(g.m).some(n => n > 0), mine = (g.m[pi] || 0) > 0;
    const normal = !occ && f.k !== "garden" && (f.k !== "field" || R.farmers);
    if (normal && p.meeples > 0) out.push({ t: "n", fi: i });
    if (normal && X.inns && p.big > 0) out.push({ t: "big", fi: i });
    if (X.abbot && p.abbot > 0 && !occ && (f.k === "mon" || f.k === "garden")) out.push({ t: "abbot", fi: i });
    if (X.traders && p.builder > 0 && mine && (f.k === "city" || f.k === "road")) out.push({ t: "builder", fi: i });
    if (X.traders && p.pig > 0 && mine && f.k === "field" && R.farmers) out.push({ t: "pig", fi: i });
  });
  if (X.flier && TT.fly != null && p.meeples > 0) out.push({ t: "fly", fi: -1 });
  return out;
}
/** Nur normale Gefolgsleute (für ältere Aufrufe) */
export function meepleSpots(G) { return figureSpots(G).filter(s => s.t === "n").map(s => s.fi); }
export const abbotOnBoard = (G, p = G.cur) => G.meeples.findIndex(m => m.p === p && m.t === "abbot");
export const canRecall = G => G.rules.ext.abbot && G.phase === "meeple" && abbotOnBoard(G) >= 0;

// ---------------------------------------------------------------------
// Wertung
// ---------------------------------------------------------------------
export const monNeighbors = (G, x, y) => { let n = 0; for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) if ((dx || dy) && tileAt(G, x + dx, y + dy)) n++; return n; };
const doneCities = (G, g) => { const s = new Set(); for (const c of g.cities) { const cr = find(G, c); if (G.groups[cr].done) s.add(cr); } return s.size; };
/** Punkte eines Gebiets (ohne Magier/Hexe/Schwein) */
export function groupPoints(G, rootId, final, p) {
  const g = G.groups[rootId], R = rulesFor(G, p);
  if (g.k === "city") {
    const n = g.tiles.length;
    if (g.cath && R.ext.inns) return final ? 0 : n * R.cathTile + g.pen * R.cathPennant;
    if (!final) return R.smallCity && n <= 2 ? n + g.pen * R.cityPennant : n * R.cityTile + g.pen * R.cityPennant;
    return n * R.cityIncTile + g.pen * R.cityIncPennant;
  }
  if (g.k === "road") {
    if (g.inn && R.ext.inns) return final ? 0 : g.tiles.length * R.innTile;
    return g.tiles.length * (final ? R.roadIncTile : R.roadTile);
  }
  if (g.k === "mon" || g.k === "garden") return final ? (R.monasteryInc ? 1 + monNeighbors(G, g.x, g.y) : 0) : (g.k === "garden" ? R.garden : R.monastery);
  if (g.k === "field") return doneCities(G, g) * R.farmerCity;
  return 0;
}
const atPos = (G, f, root) => f && G.groups[root] && rootIs(G, f, root);
function rootIs(G, pos, root) { const T = tileAt(G, pos.x, pos.y); return T && find(G, T.g[pos.fi]) === root; }
/** Punkte, die Spieler p für dieses Gebiet bekäme (Schwein, Magier, Hexe eingerechnet) */
export function pointsFor(G, rootId, p, final) {
  const g = G.groups[rootId], R = rulesFor(G, p);
  let pts = groupPoints(G, rootId, final, p);
  if (g.k === "field" && R.ext.traders && G.meeples.some(m => m.t === "pig" && m.p === p && rootOf(G, m) === rootId)) pts += doneCities(G, g) * R.pigBonus;
  if ((g.k === "city" || g.k === "road") && R.ext.mage) {
    if (atPos(G, G.mage, rootId)) pts += g.tiles.length * R.mageBonus;
    if (atPos(G, G.witch, rootId)) pts = Math.ceil(pts / 2);
  }
  return pts;
}
export function owners(g) {
  const max = Math.max(0, ...Object.values(g.m || {}));
  if (!max) return [];
  return Object.entries(g.m).filter(([, n]) => n === max).map(([p]) => +p);
}
/** Punkte gutschreiben (mit Depeschen-Boten und Räubern) */
function award(G, p, pts, cat, src) {
  if (!pts) return;
  const P = G.players[p], X = G.rules.ext;
  P.score += pts; P.cat[cat] = (P.cat[cat] || 0) + pts;
  if (X.messages && P.mk) {
    // Boten automatisch so ziehen, dass möglichst eine Figur auf einem dunklen Feld (5, 10, 15 …) landet
    const live = src !== "final" && G.phase !== "over" && G.tp && p === G.cur;
    let i = 0;
    if (live) i = (P.mk[0] + pts) % 5 === 0 ? 0 : (P.mk[1] + pts) % 5 === 0 ? 1 : 0;
    P.mk[i] += pts;
    if (live && P.mk[i] % 5 === 0 && G.msgDeck.length && G.tp.msgs < 8) { G.tp.msgs++; fx(G, { k: "dark", p }); }
  }
  if (X.robbers && src !== "rob" && src !== "final") {
    G.players.forEach((o, oi) => {
      if (o.rob !== p) return;
      o.rob = -1;
      const steal = Math.ceil(pts / 2);
      log(G, oi, o.name + "s Räuber schnappt sich " + steal + " Punkte von " + P.name + ".");
      fx(G, { k: "rob", p: oi, from: p, pts: steal });
      award(G, oi, steal, "extra", "rob");
    });
  }
}
/** Ort eines Gebiets für die Anzeige */
function groupXY(G, g) {
  if (g.k === "mon" || g.k === "garden") return [g.x, g.y];
  if (G.last && g.tiles.includes(key(G.last.x, G.last.y))) return [G.last.x, G.last.y];
  return g.tiles[0].split(",").map(Number);
}
function score(G, rootId, final) {
  const g = G.groups[rootId];
  const win = owners(g);
  const [x, y] = groupXY(G, g);
  const res = [];
  for (const p of win) {
    const pts = pointsFor(G, rootId, p, final);
    res.push([p, pts]);
    if (pts) award(G, p, pts, g.k === "garden" ? "mon" : g.k, final ? "final" : "feature");
  }
  const total = res.filter(r => r[1] > 0);
  if (total.length) {
    fx(G, { k: "score", kind: g.k, pts: total[0][1], each: total, win: total.map(r => r[0]), x, y, final: !!final, tiles: g.k === "field" ? [] : g.tiles.slice(0, 80) });
    log(G, total[0][0], (final ? "Schlusswertung " : "") + KIND_NAME[g.k] + ": " + total.map(([p, n]) => pname(G, p) + " +" + n).join(", ") + ".");
  } else if (!final && g.k !== "field") fx(G, { k: "complete", kind: g.k, x, y, tiles: g.tiles.slice(0, 80) });
  // Magier/Hexe verlassen das gewertete Gebiet
  for (const fig of ["mage", "witch"]) if (atPos(G, G[fig], rootId)) { fx(G, { k: "magicoff", fig, ...G[fig] }); G[fig] = null; }
  // Gefolgsleute zurück (Bauern bleiben bis zum Schluss)
  if (!final) {
    const back = [];
    for (let i = G.meeples.length - 1; i >= 0; i--) if (rootOf(G, G.meeples[i]) === rootId) back.push(removeFigure(G, i));
    if (back.length) fx(G, { k: "return", list: back });
  }
  return win;
}
/** Alle gerade fertig gewordenen Gebiete werten (plus Waren und Gold) */
function scoreCompleted(G) {
  const X = G.rules.ext, roots = [];
  for (const [id, g] of Object.entries(G.groups)) {
    if (g.par || g.done) continue;
    if ((g.k === "city" || g.k === "road") && g.open === 0) roots.push(id);
    else if ((g.k === "mon" || (g.k === "garden" && X.abbot)) && monNeighbors(G, g.x, g.y) === 8) roots.push(id);
  }
  roots.sort((a, b) => +a.slice(1) - +b.slice(1));
  const goldClaims = [];
  for (const r of roots) {
    const g = G.groups[r];
    g.done = true;
    const tiles = g.k === "mon" || g.k === "garden" ? around(g.x, g.y) : g.tiles.slice();
    const win = score(G, r, false);
    if (X.gold && win.length) goldClaims.push({ win, tiles });
    if (X.traders && g.k === "city" && g.goods) {
      const got = Object.entries(g.goods).filter(([, n]) => n > 0);
      if (got.length) {
        const P = G.players[G.cur];
        for (const [w, n] of got) P.goods[w] = (P.goods[w] || 0) + n;
        fx(G, { k: "goods", p: G.cur, goods: Object.fromEntries(got), ...xy(groupXY(G, g)) });
        log(G, G.cur, P.name + " bekommt " + got.map(([w, n]) => n + "× " + GOODS[w]).join(", ") + ".");
      }
    }
  }
  if (goldClaims.length) distributeGold(G, goldClaims);
  cleanupSpecials(G);
}
const xy = ([x, y]) => ({ x, y });
function around(x, y) { const out = []; for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) out.push(key(x + dx, y + dy)); return out; }
/** Goldbarren der fertigen Gebiete verteilen – reihum ab dem aktiven Spieler, je Runde ein Barren */
function distributeGold(G, claims) {
  const ent = {};   // Plättchen → berechtigte Spieler
  for (const c of claims) for (const t of c.tiles) if (G.gold[t] > 0) { ent[t] = ent[t] || new Set(); for (const p of c.win) ent[t].add(p); }
  const n = G.players.length, got = {};
  let guard = 0;
  while (Object.keys(ent).some(t => G.gold[t] > 0) && guard++ < 200) {
    for (let k = 0; k < n; k++) {
      const p = (G.cur + k) % n;
      const t = Object.keys(ent).filter(t => G.gold[t] > 0 && ent[t].has(p)).sort((a, b) => G.gold[b] - G.gold[a])[0];
      if (!t) continue;
      G.gold[t]--; if (!G.gold[t]) delete G.gold[t];
      G.players[p].gold++; got[p] = (got[p] || 0) + 1;
      const [x, y] = t.split(",").map(Number);
      fx(G, { k: "goldtake", p, x, y });
    }
  }
  for (const [p, c] of Object.entries(got)) log(G, +p, pname(G, +p) + " nimmt " + c + " Goldbarren.");
}
export const goldValue = (n, step = 3) => n * Math.min(4, 1 + Math.floor(Math.max(0, n - 1) / step));
function finalScoring(G) {
  const R = G.rules, X = R.ext;
  G.phase = "over";
  if (X.robbers) G.players.forEach((p, i) => { const re = rulesFor(G, i).robberEnd; if (p.rob != null && p.rob >= 0) { p.rob = -1; award(G, i, re, "extra", "final"); if (re) log(G, i, p.name + "s Räuber bringt am Ende " + re + " Punkte."); } });
  const done = new Set();
  for (const m of G.meeples) {
    if (m.t === "builder" || m.t === "pig") continue;
    const r = rootOf(G, m);
    if (done.has(r)) continue;
    done.add(r);
    const g = G.groups[r];
    if (g.k === "field") continue;
    if (!g.done) score(G, r, true);
  }
  if (R.farmers) for (const r of done) if (G.groups[r].k === "field") score(G, r, true);
  if (X.traders) for (const w of Object.keys(GOODS)) {
    const max = Math.max(0, ...G.players.map(p => p.goods[w] || 0));
    if (!max) continue;
    G.players.forEach((p, i) => { const gp = rulesFor(G, i).goodsPts; if ((p.goods[w] || 0) === max) { award(G, i, gp, "goods", "final"); log(G, i, "Mehrheit " + GOODS[w] + ": " + p.name + " +" + gp + "."); fx(G, { k: "goodsend", p: i, w, pts: gp }); } });
  }
  if (X.gold) {
    G.gold = {};
    G.players.forEach((p, i) => { const v = goldValue(p.gold, rulesFor(G, i).goldStep); if (v) { award(G, i, v, "gold", "final"); log(G, i, p.name + ": " + p.gold + " Goldbarren = " + v + " Punkte."); } });
  }
  const best = Math.max(...G.players.map(p => p.score));
  G.winners = G.players.map((p, i) => p.score === best ? i : -1).filter(i => i >= 0);
  G.ended = Date.now();
  log(G, G.winners[0], "Spielende! " + G.winners.map(i => pname(G, i)).join(" & ") + " gewinnt mit " + best + " Punkten.");
  fx(G, { k: "win", p: G.winners[0] });
}

// ---------------------------------------------------------------------
// Ablauf
// ---------------------------------------------------------------------
function placeable(G, id) {
  if (canPlaceAnywhere(G, id)) return true;
  if (!isRiver(id) || G.riverLoose) return false;
  G.riverLoose = true;                     // Notfall: Flussregeln lockern, damit der Fluss weitergeht
  if (canPlaceAnywhere(G, id)) return true;
  G.riverLoose = false;
  return false;
}
/** Hand auffüllen; Plättchen, die nirgends passen, fliegen raus (oder zurück in den Stapel). Flussplättchen kommen einzeln. */
function refill(G, pi) {
  const p = G.players[pi], R = rulesFor(G, pi);
  p.hand = p.hand.filter(id => { if (placeable(G, id)) return true; discard(G, id); return false; });
  let guard = 0;
  while (G.deck.length && guard++ < 500) {
    const top = G.deck[G.deck.length - 1];
    const limit = isRiver(top) || p.hand.some(isRiver) ? 1 : R.handSize;
    if (p.hand.length >= limit) break;
    const id = G.deck.pop();
    if (placeable(G, id)) { p.hand.push(id); fx(G, { k: "draw", p: pi }); continue; }
    if (!isRiver(id) && R.unplaceable === "back" && G.deck.some(t => !isRiver(t) && canPlaceAnywhere(G, t))) { G.deck.splice(Math.floor(rnd() * G.deck.length), 0, id); continue; }
    discard(G, id);
  }
}
function discard(G, id) { G.discarded++; log(G, null, "„" + TILES[id].name + "“ passt nirgends und kommt aus dem Spiel."); fx(G, { k: "discard", t: id }); }

function nextTurn(G) {
  const n = G.players.length;
  G.bonusQ = []; G.bonusTurn = null; G.tp = null;
  if (G.players.some((p, i) => { const es = rulesFor(G, i).endScore; return es && p.score >= es; })) { finalScoring(G); return; }
  for (let k = 1; k <= n; k++) {
    const pi = (G.cur + k) % n;
    refill(G, pi);
    if (G.players[pi].hand.length) {
      G.cur = pi; G.phase = "place"; G.last = null; G.turn++;
      fx(G, { k: "turn", p: pi });
      return;
    }
  }
  finalScoring(G);
}
/** Zugende: Doppelzug (Baumeister) und weitere Züge (Depesche) */
function endTurn(G) {
  const tp = G.tp;
  cleanupSpecials(G);
  if (tp.builderTrig) G.bonusQ.push("builder");
  for (let i = 0; i < tp.extra; i++) G.bonusQ.push("msg");
  G.tp = null;
  if (G.players.some((p, i) => { const es = rulesFor(G, i).endScore; return es && p.score >= es; })) { finalScoring(G); return; }
  while (G.bonusQ.length) {
    const b = G.bonusQ.shift();
    refill(G, G.cur);
    if (G.players[G.cur].hand.length) {
      G.phase = "place"; G.last = null; G.turn++; G.bonusTurn = b;
      log(G, G.cur, pname(G, G.cur) + (b === "builder" ? " darf dank Baumeister noch einen Zug machen." : " macht einen weiteren Zug (Depesche)."));
      fx(G, { k: "bonus", p: G.cur, why: b });
      return;
    }
  }
  nextTurn(G);
}

// ---------- Schritte eines Zugs ----------
const STEPS = ["gold", "magic", "magic2", "robber", "fig", "fly", "ferry", "fmove", "score", "msg", "crop", "croppick"];
const tileOfTp = G => TILES[G.tp.t];
const STEP = {
  gold(G, tp) { if (!(G.rules.ext.gold && tileOfTp(G).gold)) return null; return goldOptions(G).length ? "gold" : null; },
  magic(G, tp) {
    if (!(G.rules.ext.mage && tileOfTp(G).magic)) return null;
    if (magicSpots(G, "mage").length || magicSpots(G, "witch").length) return "magic";
    const fig = G.witch ? "witch" : G.mage ? "mage" : null;     // kein Platz: eine Figur verlässt das Brett
    if (fig) { fx(G, { k: "magicoff", fig, ...G[fig] }); G[fig] = null; log(G, G.cur, (fig === "mage" ? "Der Magier" : "Die Hexe") + " verlässt das Brett – kein Platz frei."); }
    return null;
  },
  magic2(G, tp) {
    if (!G.rules.ext.mage || !G.mage || !G.witch) return null;
    if (find(G, tileAt(G, G.mage.x, G.mage.y).g[G.mage.fi]) !== find(G, tileAt(G, G.witch.x, G.witch.y).g[G.witch.fi])) return null;
    if (!magicSpots(G, "mage").length && !magicSpots(G, "witch").length) { G.witch = null; return null; }
    return "magic";
  },
  robber(G, tp) {
    if (!tp.robQ) {
      tp.robQ = [];
      if (G.rules.ext.robbers && tileOfTp(G).robber) {
        const n = G.players.length;
        tp.robQ.push(G.cur);
        for (let k = 1; k < n; k++) { const p = (G.cur + k) % n; if (G.players[p].rob === -1) tp.robQ.push(p); }
      }
    }
    if (tp.robQ.length) { tp.who = tp.robQ[0]; return "robber"; }
    tp.who = G.cur;
    return null;
  },
  fig(G, tp) { tp.who = G.cur; G.phase = "meeple"; return figureSpots(G).length || canRecall(G) ? "meeple" : null; },
  fly(G, tp) { return tp.fly ? "fly" : null; },
  ferry(G, tp) { return G.rules.ext.ferries && tileOfTp(G).lake && piers(G, tp.x, tp.y).length >= 2 ? "ferry" : null; },
  fmove(G, tp) { if (!G.rules.ext.ferries || !G.ferries.length) return null; if (!tp.fc) tp.fc = ferryCandidates(G); return tp.fc.length ? "fmove" : null; },
  score(G, tp) {
    if (tp.recall) {
      const i = abbotOnBoard(G);
      if (i >= 0) {
        const m = G.meeples[i], g = G.groups[rootOf(G, m)], pts = 1 + monNeighbors(G, g.x, g.y);
        removeFigure(G, i);
        fx(G, { k: "return", list: [m] });
        fx(G, { k: "score", kind: g.k, pts, each: [[m.p, pts]], win: [m.p], x: g.x, y: g.y, final: false, tiles: [] });
        log(G, m.p, pname(G, m.p) + " holt den Abt zurück: +" + pts + ".");
        award(G, m.p, pts, "mon", "abbot");
      }
    }
    scoreCompleted(G);
    return null;
  },
  msg(G, tp) {
    if (!(tp.msgs > 0) || !G.msgDeck.length) return null;
    if (tp.card == null) { tp.card = G.msgDeck.shift(); fx(G, { k: "msg", p: G.cur, card: tp.card }); log(G, G.cur, pname(G, G.cur) + " erhält die Depesche „" + MESSAGES[tp.card].name + "“."); }
    return "message";
  },
  crop(G, tp) { return G.rules.ext.crop && tileOfTp(G).crop ? "crop" : null; },
  croppick(G, tp) {
    while (tp.cropQ && tp.cropQ.length) {
      const p = tp.cropQ[0];
      if (cropOptions(G, p).length) { tp.who = p; return "croppick"; }
      tp.cropQ.shift();
    }
    tp.who = G.cur;
    return null;
  }
};
function advance(G) {
  const tp = G.tp;
  let guard = 0;
  while (G.phase !== "over" && guard++ < 60) {
    const s = STEPS.find(s => !tp.done[s]);
    if (!s) { endTurn(G); return; }
    const ph = STEP[s](G, tp);
    if (ph) { G.phase = ph; tp.step = s; return; }
    tp.done[s] = 1;
  }
}
const finish = (G, step) => { G.tp.done[step || G.tp.step] = 1; advance(G); };

// ---------- Hilfen für die Schritte ----------
export function goldOptions(G) {
  const tp = G.tp, out = [];
  if (!tp) return out;
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) if ((dx || dy) && tileAt(G, tp.x + dx, tp.y + dy)) out.push([tp.x + dx, tp.y + dy]);
  return out;
}
/** Plätze für Magier/Hexe: unfertige Straßen und Städte, nicht im Gebiet der anderen Figur – je Gebiet und Plättchen ein Platz */
export function magicSpots(G, fig) {
  const other = fig === "mage" ? G.witch : G.mage;
  const otherRoot = other ? find(G, tileAt(G, other.x, other.y).g[other.fi]) : null;
  const out = [];
  for (const [k, T] of Object.entries(G.board)) {
    const [x, y] = k.split(",").map(Number);
    rot(T.t, T.r).feats.forEach((f, fi) => {
      if (f.k !== "city" && f.k !== "road") return;
      const r = find(G, T.g[fi]), g = G.groups[r];
      if (g.done || r === otherRoot) return;
      out.push({ x, y, fi, root: r });
    });
  }
  return out;
}
export const piers = (G, x, y) => { const T = tileAt(G, x, y); return T ? rot(T.t, T.r).feats.map((f, i) => f.k === "road" ? i : -1).filter(i => i >= 0) : []; };
/** Fähren, die man nach dem Verlängern einer Straße versetzen darf (die erste in jeder Richtung) */
function ferryCandidates(G) {
  const tp = G.tp, out = new Set();
  const T0 = tileAt(G, tp.x, tp.y), rt0 = rot(T0.t, T0.r);
  rt0.feats.forEach(f => {
    if (f.k !== "road") return;
    for (const s0 of f.sides) {
      let x = tp.x, y = tp.y, s = s0, guard = 0;
      const seen = new Set();
      while (guard++ < 300) {
        x += DX[s]; y += DY[s];
        const T = tileAt(G, x, y);
        if (!T || (x === tp.x && y === tp.y)) break;
        const inS = (s + 2) % 4, rt = rot(T.t, T.r), fi = rt.sideFeat[inS];
        if (fi < 0 || rt.feats[fi].k !== "road" || seen.has(x + "," + y + "," + fi)) break;
        seen.add(x + "," + y + "," + fi);
        const rf = rt.feats[fi];
        if (rf.sides.length === 1) {
          if (TILES[T.t].lake) { const j = G.ferries.findIndex(fe => fe.x === x && fe.y === y && (fe.a === fi || fe.b === fi)); if (j >= 0) out.add(j); }
          break;
        }
        s = rf.sides[0] === inS ? rf.sides[1] : rf.sides[0];
      }
    }
  });
  return [...out];
}
/** Kornkreis: Möglichkeiten eines Spielers (Index in G.meeples) */
export function cropOptions(G, p) {
  const tp = G.tp;
  if (!tp || !tp.cropMode) return [];
  const kind = TILES[tp.t].crop, P = G.players[p];
  if (tp.cropMode === "A" && P.meeples <= 0) return [];
  const out = [];
  G.meeples.forEach((m, i) => { if (m.p === p && (m.t === "n" || m.t === "big") && featOf(G, m).k === kind) out.push(i); });
  if (tp.cropMode === "A") { const seen = new Set(); return out.filter(i => { const r = rootOf(G, G.meeples[i]); if (seen.has(r)) return false; seen.add(r); return true; }); }
  return out;
}
/** Depesche 8: Gefolgsleute, die man werten/zurücknehmen kann */
export const msgPickOptions = (G, p = G.cur) => G.meeples.map((m, i) => (m.p === p && (m.t === "n" || m.t === "big" || m.t === "abbot")) ? i : -1).filter(i => i >= 0);
/** Depesche: Wert der Aktion (Punkte), ohne etwas zu ändern */
export function messageValue(G, card, p = G.cur) {
  const mine = t => G.meeples.filter(m => m.p === p && (m.t === "n" || m.t === "big" || m.t === "abbot") && featOf(G, m).k === t);
  const smallest = kinds => {
    let best = null;
    for (const m of G.meeples) {
      if (m.p !== p || !kinds.includes(featOf(G, m).k)) continue;
      const r = rootOf(G, m);
      if (G.groups[r].done) continue;
      const v = pointsFor(G, r, p, true);
      if (best == null || v < best) best = v;
    }
    return best || 0;
  };
  if (card === 1) return smallest(["city"]);
  if (card === 2) return smallest(["road"]);
  if (card === 3) return smallest(["mon", "garden"]);
  if (card === 4) return 4;
  if (card === 5) { const seen = new Set(); let n = 0; for (const m of mine("city")) { const r = rootOf(G, m); if (!seen.has(r)) { seen.add(r); n += G.groups[r].pen || 0; } } return 2 * n; }
  if (card === 6) return 2 * mine("city").length;
  if (card === 7) return 2 * mine("field").length;
  if (card === 8) { let best = 0; for (const i of msgPickOptions(G, p)) { const r = rootOf(G, G.meeples[i]); if (owners(G.groups[r]).includes(p)) best = Math.max(best, pointsFor(G, r, p, true)); } return best + 1; }
  return 0;
}
function doMessage(G, card) {
  const p = G.cur, P = G.players[p];
  const say = t => log(G, p, P.name + ": " + t);
  if (card >= 1 && card <= 3) {
    const pts = messageValue(G, card, p);
    say(MESSAGES[card].name + " +" + pts + ".");
    if (pts) fx(G, { k: "msgpts", p, pts });
    award(G, p, pts, "extra", "msg");
  } else if (card === 4) { G.tp.extra++; say("darf noch einen Zug machen."); }
  else if (card >= 5 && card <= 7) { const pts = messageValue(G, card, p); say(MESSAGES[card].name + " +" + pts + "."); if (pts) fx(G, { k: "msgpts", p, pts }); award(G, p, pts, "extra", "msg"); }
}
function closeMessage(G) { const tp = G.tp; G.msgDeck.push(tp.card); tp.card = null; tp.msgs--; G.phase = "step"; advance(G); }

export function act(G, a) {
  if (G.phase === "over") return "Das Spiel ist vorbei.";
  G.fx = [];
  const fn = ACTIONS[a.type];
  if (!fn) return "Unbekannte Aktion";
  const before = ST.pre(G);
  const err = fn(G, a) || null;
  if (!err) try { ST.tally(G, a, before); } catch (e) { console.warn("Statistik", e); }
  return err;
}
export const statsRender = ST.render;
const need = (G, ph) => G.phase !== ph ? "Das geht gerade nicht." : null;
const ACTIONS = {
  place(G, { t, x, y, r }) {
    if (G.phase !== "place") return "Jetzt wird kein Plättchen gelegt.";
    const p = G.players[G.cur], X = G.rules.ext;
    const hi = t == null ? 0 : p.hand.indexOf(t);
    if (hi < 0) return "Dieses Plättchen hast du nicht.";
    const id = p.hand[hi];
    if (!fits(G, id, x, y, r)) return "Das Plättchen passt hier nicht.";
    const rv = TILES[id].river ? riverCheck(G, id, x, y, r) : null;
    p.hand.splice(hi, 1);
    placeTile(G, id, x, y, r);
    if (rv) { G.riverEnd = rv.out == null ? null : { x, y, s: rv.out }; if (rv.turn) G.riverTurn = rv.turn; G.riverLoose = false; }
    G.tp = { t: id, x, y, done: {}, msgs: 0, extra: 0, who: G.cur, bonus: G.bonusTurn || null };
    G.bonusTurn = null;
    fx(G, { k: "place", x, y, p: G.cur });
    // Baumeister: Plättchen verlängert das Gebiet mit dem eigenen Baumeister → Doppelzug (keine Kettenreaktion)
    if (X.traders && G.tp.bonus !== "builder") {
      const T = tileAt(G, x, y), rt = rot(T.t, T.r);
      const roots = new Set(rt.feats.map((f, i) => (f.k === "city" || f.k === "road") ? find(G, T.g[i]) : null).filter(Boolean));
      if (G.meeples.some(m => m.t === "builder" && m.p === G.cur && roots.has(rootOf(G, m)))) { G.tp.builderTrig = true; fx(G, { k: "builder", p: G.cur, x, y }); }
    }
    if (X.gold && TILES[id].gold) { G.gold[key(x, y)] = (G.gold[key(x, y)] || 0) + 1; fx(G, { k: "gold", x, y }); }
    G.phase = "step";
    advance(G);
  },
  gold(G, { x, y }) {
    if (need(G, "gold")) return need(G, "gold");
    if (!goldOptions(G).some(([a, b]) => a === x && b === y)) return "Dort geht kein Goldbarren hin.";
    G.gold[key(x, y)] = (G.gold[key(x, y)] || 0) + 1;
    fx(G, { k: "gold", x, y });
    finish(G);
  },
  magic(G, { fig, x, y, fi }) {
    if (need(G, "magic")) return need(G, "magic");
    if (fig !== "mage" && fig !== "witch") return "Magier oder Hexe?";
    if (!magicSpots(G, fig).some(s => s.x === x && s.y === y && s.fi === fi)) return "Dort darf die Figur nicht hin.";
    G[fig] = { x, y, fi };
    fx(G, { k: "magic", fig, x, y, fi });
    log(G, G.cur, pname(G, G.cur) + " setzt " + (fig === "mage" ? "den Magier" : "die Hexe") + ".");
    finish(G);
  },
  robber(G, { target }) {
    if (need(G, "robber")) return need(G, "robber");
    const tp = G.tp, p = tp.robQ[0];
    if (target != null) {
      if (target === p || !G.players[target]) return "Dein eigener Wertungsstein kann nicht beraubt werden.";
      G.players[p].rob = target;
      fx(G, { k: "robber", p, target });
      log(G, p, pname(G, p) + " setzt den Räuber zu " + pname(G, target) + ".");
    }
    tp.robQ.shift();
    G.phase = "step"; advance(G);
  },
  meeple(G, { t, fi, recall }) {
    if (need(G, "meeple")) return need(G, "meeple");
    const tp = G.tp, p = G.players[G.cur];
    if (recall) {
      if (!canRecall(G)) return "Kein Abt auf dem Brett.";
      tp.recall = true;
      return finish(G, "fig");
    }
    if (fi == null) { tp.done.fly = 1; return finish(G, "fig"); }
    t = t || "n";
    if (!figureSpots(G).some(s => s.t === t && s.fi === fi)) return "Dort darf die Figur nicht hin.";
    if (t === "fly") {
      const rt = rot(tileAt(G, tp.x, tp.y).t, tileAt(G, tp.x, tp.y).r);
      const d = 1 + Math.floor(rnd() * rulesFor(G, G.cur).flyMax), dir = rt.fly;
      const tx = tp.x + DX8[dir] * d, ty = tp.y + DY8[dir] * d;
      tp.fly = { x: tx, y: ty, d };
      const opts = flyOptions(G);
      fx(G, { k: "fly", p: G.cur, from: [tp.x, tp.y], to: [tx, ty], d, ok: opts.length > 0 });
      if (!opts.length) { tp.fly = null; tp.done.fly = 1; log(G, G.cur, p.name + " würfelt " + d + " – kein Landeplatz, der Gefolgsmann kommt zurück."); }
      else log(G, G.cur, p.name + " fliegt " + d + " nach " + DIR8[dir] + ".");
      return finish(G, "fig");
    }
    p[supplyKey(t)]--;
    addFigure(G, G.cur, tp.x, tp.y, fi, t);
    const kind = rot(tileAt(G, tp.x, tp.y).t, tileAt(G, tp.x, tp.y).r).feats[fi].k;
    fx(G, { k: "meeple", p: G.cur, x: tp.x, y: tp.y, fi, t });
    log(G, G.cur, p.name + " setzt " + (t === "n" ? "einen " + ROLE_NAME[kind] : t === "big" ? "einen großen " + ROLE_NAME[kind] : FIG_ACC[t]) + ".");
    tp.done.fly = 1;
    finish(G, "fig");
  },
  fly(G, { fi }) {
    if (need(G, "fly")) return need(G, "fly");
    const tp = G.tp;
    if (!flyOptions(G).includes(fi)) return "Dort kann der Gefolgsmann nicht landen.";
    G.players[G.cur].meeples--;
    addFigure(G, G.cur, tp.fly.x, tp.fly.y, fi, "n");
    fx(G, { k: "meeple", p: G.cur, x: tp.fly.x, y: tp.fly.y, fi, t: "n", flown: true });
    tp.fly = null;
    finish(G);
  },
  ferry(G, { a, b }) {
    if (need(G, "ferry")) return need(G, "ferry");
    const tp = G.tp, ps = piers(G, tp.x, tp.y);
    if (a === b || !ps.includes(a) || !ps.includes(b)) return "Die Fähre muss zwei Stege verbinden.";
    G.ferries.push({ x: tp.x, y: tp.y, a, b });
    const T = tileAt(G, tp.x, tp.y);
    union(G, T.g[a], T.g[b], false);
    fx(G, { k: "ferry", x: tp.x, y: tp.y, a, b });
    log(G, G.cur, pname(G, G.cur) + " setzt eine Fähre ein.");
    finish(G);
  },
  fmove(G, { i, a, b, skip }) {
    if (need(G, "fmove")) return need(G, "fmove");
    const tp = G.tp;
    if (skip) return finish(G);
    if (!tp.fc.includes(i)) return "Diese Fähre darfst du nicht versetzen.";
    const fe = G.ferries[i], ps = piers(G, fe.x, fe.y);
    if (a === b || !ps.includes(a) || !ps.includes(b)) return "Die Fähre muss zwei Stege verbinden.";
    if ((fe.a === a && fe.b === b) || (fe.a === b && fe.b === a)) return "Die Fähre liegt schon so.";
    fe.a = a; fe.b = b;
    rebuildRoads(G);
    tp.fc = tp.fc.filter(j => j !== i);
    fx(G, { k: "ferry", x: fe.x, y: fe.y, a, b, moved: true });
    log(G, G.cur, pname(G, G.cur) + " versetzt eine Fähre.");
    G.phase = "step"; advance(G);
  },
  message(G, { take }) {
    if (need(G, "message")) return need(G, "message");
    const tp = G.tp, card = tp.card;
    if (take === "pts" || card == null) {
      const mp = rulesFor(G, G.cur).msgPts;
      log(G, G.cur, pname(G, G.cur) + " nimmt statt der Depesche " + mp + " Punkte.");
      if (mp) fx(G, { k: "msgpts", p: G.cur, pts: mp });
      const c = tp.card; tp.card = null; G.msgDeck.push(c); tp.msgs--;
      award(G, G.cur, mp, "extra", "msg");
      G.phase = "step"; advance(G); return;
    }
    if (card === 8) {
      if (!msgPickOptions(G).length) { log(G, G.cur, "Kein Gefolgsmann auf dem Brett – die Depesche verfällt."); return closeMessage(G); }
      G.phase = "msgpick"; return;
    }
    const c = tp.card; tp.card = null; G.msgDeck.push(c); tp.msgs--;
    doMessage(G, c);
    G.phase = "step"; advance(G);
  },
  msgpick(G, { m }) {
    if (need(G, "msgpick")) return need(G, "msgpick");
    if (!msgPickOptions(G).includes(m)) return "Wähle einen deiner Gefolgsleute.";
    const fig = G.meeples[m], r = rootOf(G, fig), g = G.groups[r], p = G.cur;
    const pts = owners(g).includes(p) ? pointsFor(G, r, p, true) : 0;
    removeFigure(G, m);
    fx(G, { k: "return", list: [fig] });
    log(G, p, pname(G, p) + " wertet " + KIND_NAME[g.k] + " (+" + pts + ") und nimmt den Gefolgsmann zurück.");
    if (pts) fx(G, { k: "msgpts", p, pts });
    const c = G.tp.card; G.tp.card = null; G.msgDeck.push(c); G.tp.msgs--;
    award(G, p, pts, "extra", "msg");
    cleanupSpecials(G);
    G.phase = "step"; advance(G);
  },
  crop(G, { mode }) {
    if (need(G, "crop")) return need(G, "crop");
    if (mode !== "A" && mode !== "B") return "A oder B?";
    const tp = G.tp, n = G.players.length;
    tp.cropMode = mode;
    tp.cropQ = [];
    for (let k = 1; k <= n; k++) tp.cropQ.push((G.cur + k) % n);
    fx(G, { k: "crop", p: G.cur, mode, kind: TILES[tp.t].crop });
    log(G, G.cur, pname(G, G.cur) + " wählt beim Kornkreis: " + (mode === "A" ? "alle setzen einen " : "alle nehmen einen ") + ROLE_NAME[TILES[tp.t].crop] + (mode === "A" ? " dazu." : " zurück."));
    finish(G);
  },
  croppick(G, { m }) {
    if (need(G, "croppick")) return need(G, "croppick");
    const tp = G.tp, p = tp.cropQ[0], opts = cropOptions(G, p);
    if (m == null) { if (tp.cropMode === "B") return "Du musst einen Gefolgsmann zurücknehmen."; }
    else {
      if (!opts.includes(m)) return "Wähle einen deiner passenden Gefolgsleute.";
      const fig = G.meeples[m];
      if (tp.cropMode === "A") {
        G.players[p].meeples--;
        addFigure(G, p, fig.x, fig.y, fig.fi, "n");
        fx(G, { k: "meeple", p, x: fig.x, y: fig.y, fi: fig.fi, t: "n" });
        log(G, p, pname(G, p) + " setzt einen " + ROLE_NAME[featOf(G, fig).k] + " dazu.");
      } else {
        removeFigure(G, m);
        fx(G, { k: "return", list: [fig] });
        log(G, p, pname(G, p) + " nimmt einen " + ROLE_NAME[featOf(G, fig).k] + " zurück.");
        cleanupSpecials(G);
      }
    }
    tp.cropQ.shift();
    G.phase = "step"; advance(G);
  }
};
/** Wer muss gerade entscheiden? */
export const actor = G => G.phase === "over" ? null : (G.tp && G.tp.who != null && (G.phase === "robber" || G.phase === "croppick")) ? G.tp.who : G.cur;
/** Landeplätze des Fluggeräts (Merkmal-Indizes auf dem Zielplättchen) */
export function flyOptions(G) {
  const tp = G.tp;
  if (!tp || !tp.fly) return [];
  const T = tileAt(G, tp.fly.x, tp.fly.y);
  if (!T || (G.rules.ext.crop && TILES[T.t].crop)) return [];
  const out = [];
  rot(T.t, T.r).feats.forEach((f, i) => {
    if (f.k !== "city" && f.k !== "road" && f.k !== "mon") return;
    if (!G.groups[find(G, T.g[i])].done) out.push(i);
  });
  return out;
}

/** Für die Anzeige: Zwischenstand inkl. Schlusswertung, wenn das Spiel jetzt enden würde */
export function projected(G) {
  const C = JSON.parse(JSON.stringify(G));
  C.fx = []; C.log = []; C.tp = null;
  finalScoring(C);
  return C.players.map(p => p.score);
}

// =====================================================================
// Bots
// =====================================================================
const magicRoot = (G, fig) => G[fig] ? find(G, tileAt(G, G[fig].x, G[fig].y).g[G[fig].fi]) : null;
/** Vorschau: wie sähen die Gebiete aus, wenn `id` bei (x,y,r) läge? (ohne den Spielstand zu ändern) */
function preview(G, id, x, y, r) {
  const rt = rot(id, r), k = key(x, y);
  const mr = magicRoot(G, "mage"), wr = magicRoot(G, "witch");
  const info = rt.feats.map(f => ({ k: f.k, roots: new Set(), conns: 0, f }));
  for (let s = 0; s < 4; s++) {
    const nt = tileAt(G, x + DX[s], y + DY[s]);
    if (!nt) continue;
    const o = (s + 2) % 4, nr = rot(nt.t, nt.r);
    if (rt.sideFeat[s] >= 0) { const I = info[rt.sideFeat[s]]; I.roots.add(find(G, nt.g[nr.sideFeat[o]])); I.conns++; }
    if (rt.edge[s] !== "C") {
      info[rt.slotFeat[2 * s]].roots.add(find(G, nt.g[nr.slotFeat[2 * o + 1]]));
      info[rt.slotFeat[2 * s + 1]].roots.add(find(G, nt.g[nr.slotFeat[2 * o]]));
    }
  }
  for (const I of info) {
    const roots = [...I.roots].map(rid => G.groups[rid]);
    const tiles = new Set([k]);
    I.m = {};
    for (const g of roots) { for (const t of g.tiles) tiles.add(t); for (const [p, n] of Object.entries(g.m)) I.m[p] = (I.m[p] || 0) + n; }
    I.tiles = tiles.size;
    I.mage = mr != null && I.roots.has(mr); I.witch = wr != null && I.roots.has(wr);
    if (I.k === "city" || I.k === "road" || I.k === "river") {
      I.open = roots.reduce((s, g) => s + g.open, 0) + I.f.sides.length - 2 * I.conns;
      I.pen = roots.reduce((s, g) => s + (g.pen || 0), 0) + (I.f.p || 0);
      I.cath = I.f.cath || roots.some(g => g.cath); I.inn = I.f.inn || roots.some(g => g.inn);
      I.goods = (I.f.goods ? 1 : 0) + roots.reduce((s, g) => s + Object.values(g.goods || {}).reduce((a, b) => a + b, 0), 0);
    }
    if (I.k === "field") {
      const cs = new Set();
      for (const g of roots) for (const c of g.cities) cs.add(find(G, c));
      I.cityRoots = cs; I.ownCities = I.f.cities.length;
    }
  }
  return info;
}
function pointsOf(G, I, complete, p) {
  const R = rulesFor(G, p), ext = R.ext.inns;
  let v = 0;
  if (I.k === "city") {
    if (I.cath && ext) v = complete ? I.tiles * R.cathTile + I.pen * R.cathPennant : 0;
    else v = complete ? (R.smallCity && I.tiles <= 2 ? I.tiles : I.tiles * R.cityTile) + I.pen * R.cityPennant : I.tiles * R.cityIncTile + I.pen * R.cityIncPennant;
  } else if (I.k === "road") {
    if (I.inn && ext) v = complete ? I.tiles * R.innTile : 0;
    else v = I.tiles * (complete ? R.roadTile : R.roadIncTile);
  }
  if (R.ext.mage) { if (I.mage) v += I.tiles * R.mageBonus; if (I.witch) v = Math.ceil(v / 2); }
  return v;
}
/** Wert eines Gebiets (Stadt/Straße) für pi: eigener Anteil minus Anteil der Gegner */
function areaValue(G, pi, A, progress) {
  const max = Math.max(0, ...Object.values(A.m));
  if (!max) return 0;
  const mineN = A.m[pi] || 0, mine = mineN === max;
  const opp = Object.entries(A.m).filter(([p, n]) => +p !== pi && n === max).length;
  let val;
  if (A.open === 0) val = pointsOf(G, A, true, pi);
  else {
    const chance = 1 / (1 + 0.45 * A.open) * (1 - progress * 0.6);
    val = pointsOf(G, A, false, pi) + (pointsOf(G, A, true, pi) - pointsOf(G, A, false, pi)) * chance;
  }
  return (mine ? val : 0) - (opp ? val * 0.75 * opp : 0);
}
const groupInfo = (G, g, root) => ({ k: g.k, tiles: g.tiles.length, open: g.open, pen: g.pen || 0, m: g.m, cath: g.cath, inn: g.inn, mage: magicRoot(G, "mage") === root, witch: magicRoot(G, "witch") === root });
/** Bewertung eines Zugs aus Sicht von pi (Zuwachs gegenüber vorher). opt = {t, fi} oder null */
function evalMove(G, pi, info, id, x, y, r, opt, progress) {
  const R = rulesFor(G, pi), X = R.ext, me = G.players[pi], TT = TILES[id];
  let v = 0;
  const t = opt && opt.t, fi = opt ? opt.fi : null, w = opt ? weight(G, t) : 0;
  const meepleLeft = me.meeples - (t === "n" || t === "fly" ? 1 : 0);
  info.forEach((I, i) => {
    if (I.k !== "city" && I.k !== "road") return;
    const after = { k: I.k, tiles: I.tiles, open: I.open, pen: I.pen, m: { ...I.m }, cath: I.cath, inn: I.inn, mage: I.mage, witch: I.witch };
    if (fi === i && w) after.m[pi] = (after.m[pi] || 0) + w;
    let before = 0;
    for (const rid of I.roots) before += areaValue(G, pi, groupInfo(G, G.groups[rid], rid), progress);
    v += areaValue(G, pi, after, progress) - before;
    if (after.open === 0 && (after.m[pi] || 0) > 0) v += 0.8;                     // Gefolgsleute kommen zurück
    if (after.open === 0 && I.k === "city" && X.traders && I.goods) v += I.goods * 1.6;   // Waren für den, der fertig baut
    if (X.traders && G.tp == null && G.bonusTurn !== "builder" && me.builder === 0 && G.meeples.some(m => m.t === "builder" && m.p === pi && I.roots.has(rootOf(G, m)))) v += after.open ? 3 : 1.5;
  });
  // Klöster und Gärten ringsum
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
    if (!dx && !dy) continue;
    const nt = tileAt(G, x + dx, y + dy);
    if (!nt) continue;
    rot(nt.t, nt.r).feats.forEach((f, j) => {
      if (f.k !== "mon" && !(f.k === "garden" && X.abbot)) return;
      const g = G.groups[find(G, nt.g[j])];
      if (g.done) return;
      const own = owners(g);
      const n = monNeighbors(G, x + dx, y + dy) + 1;
      const gain = n === 8 ? 3 : 1;
      if (own.includes(pi)) v += gain; else if (own.length) v -= gain * 0.7;
    });
  }
  if (X.gold && TT.gold) v += 0.6;
  if (opt) {
    if (t === "fly") return v + flyGuess(G, pi, x, y, r, progress) - 1.2;
    const I = info[fi];
    if (t === "builder") return v + (I.open > 0 ? 2.6 * (1 - progress) + 0.4 : -1);
    if (t === "pig") {
      let done = 0, open = 0;
      for (const c of I.cityRoots) G.groups[c].done ? done++ : open++;
      const lead = Math.max(0, ...Object.values(I.m)) === (I.m[pi] || 0);
      return v + (lead ? (done + (open + I.ownCities) * 0.5) * R.pigBonus : 0) - 0.3;
    }
    if (I.k === "mon" || I.k === "garden") { const n = monNeighbors(G, x, y); v += 1 + n + ((I.k === "garden" ? R.garden : R.monastery) - 1 - n) * (0.8 - progress * 0.5); }
    if (I.k === "field") {
      let done = 0, open = 0;
      for (const c of I.cityRoots) G.groups[c].done ? done++ : open++;
      open += I.ownCities;
      v += (done + open * 0.55) * R.farmerCity * (0.3 + progress * 0.9) * (t === "big" ? 1.1 : 1) - 3 * (1 - progress);
    }
    const complete = I.open === 0 && (I.k === "city" || I.k === "road");
    if (t === "abbot") v -= complete ? 0 : 0.4;
    else if (!complete) v -= (t === "big" ? 2.2 : 1.2) + Math.max(0, 3 - meepleLeft) * 1.4 + (progress > 0.85 ? 0 : 0.6);
  }
  return v;
}
/** grobe Schätzung, was ein Flug bringt */
function flyGuess(G, pi, x, y, r, progress) {
  const d0 = G._flyDir;
  let sum = 0;
  const flyMax = rulesFor(G, pi).flyMax;
  for (let d = 1; d <= flyMax; d++) {
    const T = tileAt(G, x + DX8[d0] * d, y + DY8[d0] * d);
    if (!T) continue;
    let best = 0;
    rot(T.t, T.r).feats.forEach((f, i) => {
      if (f.k !== "city" && f.k !== "road" && f.k !== "mon") return;
      const rid = find(G, T.g[i]), g = G.groups[rid];
      if (g.done) return;
      if (f.k === "mon") { best = Math.max(best, owners(g).length ? 0.5 : 2 + monNeighbors(G, g.x, g.y) * 0.5); return; }
      const A = groupInfo(G, g, rid), B = { ...A, m: { ...A.m, [pi]: (A.m[pi] || 0) + 1 } };
      best = Math.max(best, areaValue(G, pi, B, progress) - areaValue(G, pi, A, progress));
    });
    sum += best;
  }
  return sum / flyMax;
}
/** Bester Zug eines Bots: { place: {t,x,y,r}, opt } */
export function botMove(G, pi = G.cur) {
  const p = G.players[pi], X = G.rules.ext, R = rulesFor(G, pi);
  const total = deckSize(R) || 1;
  const progress = Math.min(1, 1 - G.deck.length / total);
  let best = null, bv = -Infinity;
  for (const id of new Set(p.hand)) {
    const TT = TILES[id];
    for (const pl of placements(G, id)) {
      const rt = rot(id, pl.r);
      const info = preview(G, id, pl.x, pl.y, pl.r);
      const opts = [null];
      if (!(X.crop && TT.crop)) rt.feats.forEach((f, i) => {
        if (f.k === "river") return;
        const occ = Object.values(info[i].m).some(n => n > 0), mine = (info[i].m[pi] || 0) > 0;
        if (info[i].open === 0 && (f.k === "city" || f.k === "road") && occ) return;
        const normal = !occ && f.k !== "garden" && (f.k !== "field" || R.farmers);
        if (normal && p.meeples > 0) opts.push({ t: "n", fi: i });
        if (normal && X.inns && p.big > 0 && f.k !== "mon") opts.push({ t: "big", fi: i });
        if (X.abbot && p.abbot > 0 && !occ && (f.k === "mon" || f.k === "garden")) opts.push({ t: "abbot", fi: i });
        if (X.traders && p.builder > 0 && mine && (f.k === "city" || f.k === "road")) opts.push({ t: "builder", fi: i });
        if (X.traders && p.pig > 0 && mine && f.k === "field" && R.farmers) opts.push({ t: "pig", fi: i });
      });
      if (X.flier && TT.fly != null && p.meeples > 0) opts.push({ t: "fly", fi: -1 });
      G._flyDir = rt.fly;
      for (const opt of opts) {
        let v = evalMove(G, pi, info, id, pl.x, pl.y, pl.r, opt, progress);
        if (p.level === "easy") v = v * (0.4 + Math.random()) + Math.random() * 4;
        else v += Math.random() * 0.05;
        if (v > bv) { bv = v; best = { place: { t: id, x: pl.x, y: pl.y, r: pl.r }, opt }; }
      }
    }
  }
  delete G._flyDir;
  return best;
}
const pick = a => a[Math.floor(Math.random() * a.length)];
/** Nächste Bot-Aktion */
export function botAction(G, pi = actor(G)) {
  const R = rulesFor(G, pi), tp = G.tp, me = G.players[pi];
  const total = deckSize(R) || 1, progress = Math.min(1, 1 - G.deck.length / total);
  switch (G.phase) {
    case "place": {
      const m = botMove(G, pi);
      if (!m) return null;
      Object.defineProperty(G, "_botPlan", { value: m, enumerable: false, configurable: true, writable: true });   // nicht im JSON
      return { type: "place", ...m.place };
    }
    case "meeple": {
      const plan = G._botPlan; delete G._botPlan;
      let opt = plan && plan.opt;
      const spots = figureSpots(G);
      if (opt && !spots.some(s => s.t === opt.t && s.fi === opt.fi)) opt = null;
      if (!opt && canRecall(G)) {
        const m = G.meeples[abbotOnBoard(G)], g = G.groups[rootOf(G, m)];
        if (1 + monNeighbors(G, g.x, g.y) >= (progress > 0.75 ? 4 : 7)) return { type: "meeple", recall: true };
      }
      return opt ? { type: "meeple", t: opt.t, fi: opt.fi } : { type: "meeple", fi: null };
    }
    case "gold": {
      const opts = goldOptions(G);
      let best = null, bv = -Infinity;
      for (const [x, y] of opts) {
        const T = tileAt(G, x, y);
        let v = Math.random() * 0.1;
        rot(T.t, T.r).feats.forEach((f, i) => { if (f.k === "field" || f.k === "river") return; const g = G.groups[find(G, T.g[i])]; if (g.done) return; const o = owners(g); if (o.includes(pi)) v += 1; else if (o.length) v -= 0.6; });
        if (v > bv) { bv = v; best = [x, y]; }
      }
      return { type: "gold", x: best[0], y: best[1] };
    }
    case "magic": {
      let best = null, bv = -Infinity;
      for (const fig of ["mage", "witch"]) for (const s of magicSpots(G, fig)) {
        const g = G.groups[s.root], o = owners(g);
        const base = groupPoints(G, s.root, false, pi);
        let v = Math.random() * 0.2;
        if (fig === "mage") v += o.includes(pi) ? g.tiles.length * R.mageBonus * (o.length === 1 ? 1 : 0.5) : o.length ? -g.tiles.length * 0.6 : 0.1;
        else v += o.length && !o.includes(pi) ? base / 2 : o.includes(pi) ? -base / 2 : 0.05;
        if (v > bv) { bv = v; best = { type: "magic", fig, x: s.x, y: s.y, fi: s.fi }; }
      }
      return best;
    }
    case "robber": {
      const others = G.players.map((p, i) => i).filter(i => i !== pi);
      const tgt = others.sort((a, b) => G.players[b].score - G.players[a].score)[0];
      if (me.rob === tgt) return { type: "robber", target: null };
      return { type: "robber", target: tgt };
    }
    case "fly": {
      const T = tileAt(G, tp.fly.x, tp.fly.y);
      let best = null, bv = -Infinity;
      for (const fi of flyOptions(G)) {
        const rid = find(G, T.g[fi]), g = G.groups[rid];
        let v;
        if (g.k === "mon") v = owners(g).length ? 0 : 2 + monNeighbors(G, g.x, g.y);
        else { const A = groupInfo(G, g, rid), B = { ...A, m: { ...A.m, [pi]: (A.m[pi] || 0) + 1 } }; v = areaValue(G, pi, B, progress) - areaValue(G, pi, A, progress); }
        if (v > bv) { bv = v; best = fi; }
      }
      return { type: "fly", fi: best };
    }
    case "ferry": {
      const ps = piers(G, tp.x, tp.y), T = tileAt(G, tp.x, tp.y);
      let best = null, bv = -Infinity;
      for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) {
        const A = G.groups[find(G, T.g[ps[i]])], B = G.groups[find(G, T.g[ps[j]])];
        let v = Math.random() * 0.3;
        const oa = owners(A), ob = owners(B);
        if (oa.includes(pi) && !ob.length) v += B.tiles.length; if (ob.includes(pi) && !oa.length) v += A.tiles.length;
        if (oa.length && !oa.includes(pi) && !ob.length) v -= B.tiles.length * 0.5; if (ob.length && !ob.includes(pi) && !oa.length) v -= A.tiles.length * 0.5;
        if (v > bv) { bv = v; best = { type: "ferry", a: ps[i], b: ps[j] }; }
      }
      return best;
    }
    case "fmove": return { type: "fmove", skip: true };
    case "message": {
      const v = messageValue(G, tp.card, pi);
      if (tp.card === 8) return v - 1 > R.msgPts || (v >= R.msgPts && progress > 0.6) ? { type: "message", take: "do" } : { type: "message", take: "pts" };
      return v > R.msgPts ? { type: "message", take: "do" } : { type: "message", take: "pts" };
    }
    case "msgpick": {
      let best = null, bv = -Infinity;
      for (const i of msgPickOptions(G, pi)) {
        const r = rootOf(G, G.meeples[i]), g = G.groups[r];
        const v = (owners(g).includes(pi) ? pointsFor(G, r, pi, true) : 0) - (g.k === "field" ? 1 : 0) + Math.random() * 0.1;
        if (v > bv) { bv = v; best = i; }
      }
      return { type: "msgpick", m: best };
    }
    case "crop": {
      const kind = TILES[tp.t].crop;
      const cnt = G.players.map((p, i) => G.meeples.filter(m => m.p === i && (m.t === "n" || m.t === "big") && featOf(G, m).k === kind).length);
      const canAdd = G.players.map((p, i) => cnt[i] > 0 && p.meeples > 0 ? 1 : 0);
      const oth = (arr) => Math.max(0, ...arr.filter((_, i) => i !== pi));
      const aVal = canAdd[pi] - oth(canAdd), bVal = -(cnt[pi] > 0 ? 1 : 0) + oth(cnt.map(c => c > 0 ? 1 : 0));
      return { type: "crop", mode: aVal >= bVal ? "A" : "B" };
    }
    case "croppick": {
      const opts = cropOptions(G, pi);
      if (!opts.length) return { type: "croppick", m: null };
      const val = i => { const r = rootOf(G, G.meeples[i]), g = G.groups[r]; return g.k === "field" ? groupPoints(G, r, true, pi) : groupPoints(G, r, false, pi); };
      if (tp.cropMode === "A") { if (me.meeples <= 1 && progress < 0.8) return { type: "croppick", m: null }; return { type: "croppick", m: opts.sort((a, b) => val(b) - val(a))[0] }; }
      return { type: "croppick", m: opts.sort((a, b) => val(a) - val(b))[0] };
    }
  }
  return null;
}
/** nur für Tests */
export const __test = { rebuildRoads, award, finalScoring };
