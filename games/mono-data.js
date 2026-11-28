// =====================================================================
// Monopoly – Spielbrett (klassische deutsche Straßennamen) und Karten.
// Die Karten haben eigene Texte mit den bekannten Wirkungen.
// =====================================================================

/** Farbgruppen: Name, Farbe, Hauspreis */
export const GROUPS = {
  lila: { name: "Lila", color: "#7a4a9c", house: 50 },
  hellblau: { name: "Hellblau", color: "#8fc8ea", house: 50 },
  pink: { name: "Pink", color: "#d23d8a", house: 100 },
  orange: { name: "Orange", color: "#ef8a1f", house: 100 },
  rot: { name: "Rot", color: "#d8302c", house: 150 },
  gelb: { name: "Gelb", color: "#f2d02a", house: 150 },
  gruen: { name: "Grün", color: "#1f9a4c", house: 200 },
  blau: { name: "Dunkelblau", color: "#2b4fa8", house: 200 }
};
export const GROUP_ORDER = ["lila", "hellblau", "pink", "orange", "rot", "gelb", "gruen", "blau"];

// Felder: t = Art (go, street, chest, tax, rail, chance, jail, util, park, gotojail)
// Straßen: rent = [ohne Haus, 1, 2, 3, 4 Häuser, Hotel]
const S = (name, group, price, rent) => ({ t: "street", name, group, price, rent });
export const FIELDS = [
  { t: "go", name: "Los" },
  S("Badstraße", "lila", 60, [2, 10, 30, 90, 160, 250]),
  { t: "chest", name: "Gemeinschaftsfeld" },
  S("Turmstraße", "lila", 60, [4, 20, 60, 180, 320, 450]),
  { t: "tax", name: "Einkommensteuer", amount: 200, key: "incomeTax" },
  { t: "rail", name: "Südbahnhof", price: 200 },
  S("Chausseestraße", "hellblau", 100, [6, 30, 90, 270, 400, 550]),
  { t: "chance", name: "Ereignisfeld" },
  S("Elisenstraße", "hellblau", 100, [6, 30, 90, 270, 400, 550]),
  S("Poststraße", "hellblau", 120, [8, 40, 100, 300, 450, 600]),
  { t: "jail", name: "Gefängnis" },
  S("Seestraße", "pink", 140, [10, 50, 150, 450, 625, 750]),
  { t: "util", name: "Elektrizitätswerk", price: 150, icon: "power" },
  S("Hafenstraße", "pink", 140, [10, 50, 150, 450, 625, 750]),
  S("Neue Straße", "pink", 160, [12, 60, 180, 500, 700, 900]),
  { t: "rail", name: "Westbahnhof", price: 200 },
  S("Münchner Straße", "orange", 180, [14, 70, 200, 550, 750, 950]),
  { t: "chest", name: "Gemeinschaftsfeld" },
  S("Wiener Straße", "orange", 180, [14, 70, 200, 550, 750, 950]),
  S("Berliner Straße", "orange", 200, [16, 80, 220, 600, 800, 1000]),
  { t: "park", name: "Frei Parken" },
  S("Theaterstraße", "rot", 220, [18, 90, 250, 700, 875, 1050]),
  { t: "chance", name: "Ereignisfeld" },
  S("Museumstraße", "rot", 220, [18, 90, 250, 700, 875, 1050]),
  S("Opernplatz", "rot", 240, [20, 100, 300, 750, 925, 1100]),
  { t: "rail", name: "Nordbahnhof", price: 200 },
  S("Lessingstraße", "gelb", 260, [22, 110, 330, 800, 975, 1150]),
  S("Schillerstraße", "gelb", 260, [22, 110, 330, 800, 975, 1150]),
  { t: "util", name: "Wasserwerk", price: 150, icon: "water" },
  S("Goethestraße", "gelb", 280, [24, 120, 360, 850, 1025, 1200]),
  { t: "gotojail", name: "Gehe in das Gefängnis" },
  S("Rathausplatz", "gruen", 300, [26, 130, 390, 900, 1100, 1275]),
  S("Hauptstraße", "gruen", 300, [26, 130, 390, 900, 1100, 1275]),
  { t: "chest", name: "Gemeinschaftsfeld" },
  S("Bahnhofstraße", "gruen", 320, [28, 150, 450, 1000, 1200, 1400]),
  { t: "rail", name: "Hauptbahnhof", price: 200 },
  { t: "chance", name: "Ereignisfeld" },
  S("Parkstraße", "blau", 350, [35, 175, 500, 1100, 1300, 1500]),
  { t: "tax", name: "Zusatzsteuer", amount: 100, key: "luxuryTax" },
  S("Schlossallee", "blau", 400, [50, 200, 600, 1400, 1700, 2000])
];
FIELDS.forEach((f, i) => { f.i = i; });
export const JAIL = 10, GO = 0, GOTOJAIL = 30, PARK = 20;
export const RAILS = [5, 15, 25, 35], UTILS = [12, 28];
export const BUYABLE = FIELDS.filter(f => f.price).map(f => f.i);
export const GROUP_FIELDS = Object.fromEntries(GROUP_ORDER.map(g => [g, FIELDS.filter(f => f.group === g).map(f => f.i)]));
export const RAIL_RENT = [0, 25, 50, 100, 200];

// Karten: k = Wirkung. Texte eigen formuliert.
export const CHANCE = [
  { id: "c1", k: "move", to: 0, text: "Rücke vor bis auf Los." },
  { id: "c2", k: "move", to: 39, text: "Ein Spaziergang in die Schlossallee – rücke vor bis dorthin." },
  { id: "c3", k: "move", to: 24, text: "Rücke vor bis zum Opernplatz. Kommst du über Los, ziehe dein Gehalt ein." },
  { id: "c4", k: "move", to: 11, text: "Rücke vor bis zur Seestraße. Kommst du über Los, ziehe dein Gehalt ein." },
  { id: "c5", k: "rail", text: "Rücke vor bis zum nächsten Bahnhof. Gehört er jemandem, zahlst du die doppelte Miete; sonst darfst du ihn kaufen." },
  { id: "c6", k: "rail", text: "Rücke vor bis zum nächsten Bahnhof. Gehört er jemandem, zahlst du die doppelte Miete; sonst darfst du ihn kaufen." },
  { id: "c7", k: "util", text: "Rücke vor bis zum nächsten Werk. Gehört es jemandem, würfle und zahle das Zehnfache der Augen; sonst darfst du es kaufen." },
  { id: "c8", k: "money", amount: 50, text: "Die Bank schüttet dir eine Dividende von 50 aus." },
  { id: "c9", k: "free", text: "Du kommst aus dem Gefängnis frei. Behalte diese Karte, bis du sie brauchst oder verkaufst." },
  { id: "c10", k: "back", n: 3, text: "Gehe drei Felder zurück." },
  { id: "c11", k: "jail", text: "Gehe direkt in das Gefängnis. Gehe nicht über Los und ziehe kein Gehalt ein." },
  { id: "c12", k: "repairs", house: 25, hotel: 100, text: "Deine Häuser brauchen einen neuen Anstrich: zahle 25 je Haus und 100 je Hotel." },
  { id: "c13", k: "money", amount: -15, text: "Geblitzt! Zahle 15 Bußgeld." },
  { id: "c14", k: "move", to: 5, text: "Mach einen Ausflug zum Südbahnhof. Kommst du über Los, ziehe dein Gehalt ein." },
  { id: "c15", k: "each", amount: -50, text: "Du wurdest zum Vorsitzenden des Vereins gewählt – zahle jedem Mitspieler 50." },
  { id: "c16", k: "money", amount: 150, text: "Dein Bausparvertrag ist fällig: ziehe 150 ein." }
];
export const CHEST = [
  { id: "g1", k: "move", to: 0, text: "Rücke vor bis auf Los." },
  { id: "g2", k: "money", amount: 200, text: "Die Bank hat sich verrechnet – zu deinen Gunsten. Ziehe 200 ein." },
  { id: "g3", k: "money", amount: -50, text: "Rechnung vom Zahnarzt: zahle 50." },
  { id: "g4", k: "money", amount: 50, text: "Du verkaufst Aktien und erhältst 50." },
  { id: "g5", k: "free", text: "Du kommst aus dem Gefängnis frei. Behalte diese Karte, bis du sie brauchst oder verkaufst." },
  { id: "g6", k: "jail", text: "Gehe direkt in das Gefängnis. Gehe nicht über Los und ziehe kein Gehalt ein." },
  { id: "g7", k: "money", amount: 100, text: "Dein Urlaubsgeld wird ausgezahlt: 100." },
  { id: "g8", k: "money", amount: 20, text: "Das Finanzamt erstattet dir 20." },
  { id: "g9", k: "each", amount: 10, text: "Du hast Geburtstag! Jeder Mitspieler schenkt dir 10." },
  { id: "g10", k: "money", amount: 100, text: "Deine Lebensversicherung wird ausgezahlt: 100." },
  { id: "g11", k: "money", amount: -100, text: "Rechnung vom Krankenhaus: zahle 100." },
  { id: "g12", k: "money", amount: -50, text: "Das Schulgeld ist fällig: zahle 50." },
  { id: "g13", k: "money", amount: 25, text: "Du erhältst 25 Beraterhonorar." },
  { id: "g14", k: "repairs", house: 40, hotel: 115, text: "Die Straßen vor deinen Häusern werden ausgebessert: zahle 40 je Haus und 115 je Hotel." },
  { id: "g15", k: "money", amount: 10, text: "Zweiter Platz beim Schönheitswettbewerb: ziehe 10 ein." },
  { id: "g16", k: "money", amount: 100, text: "Du erbst 100." }
];
export const CARD_BY_ID = Object.fromEntries([...CHANCE, ...CHEST].map(c => [c.id, c]));

export const PLAYER_COLORS = [
  { c: "#d8302c", name: "Rot" }, { c: "#2b6fd0", name: "Blau" }, { c: "#2f9a48", name: "Grün" },
  { c: "#f0b81c", name: "Gelb" }, { c: "#8a4fc0", name: "Lila" }, { c: "#f07c22", name: "Orange" }
];
/** Spielfiguren (eigene, einfache Formen) */
export const TOKENS = ["auto", "hut", "hund", "schiff", "schuh", "lok"];
export const TOKEN_NAME = { auto: "Auto", hut: "Zylinder", hund: "Hund", schiff: "Schiff", schuh: "Schuh", lok: "Lok" };
