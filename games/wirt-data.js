// =====================================================================
// Monopoly Wirtschaft – Brett, Branchen, Kraftwerke und Karten.
// Eigenes Brett: Firmen statt Straßen, acht Branchen mit Aktienkurs, Kraftwerke statt Bahnhöfe.
// =====================================================================
export { PLAYER_COLORS, TOKENS, TOKEN_NAME } from "./mono-data.js?v=1";

/** Branchen: Name, Farbe, Ausbaukosten, Symbol, Konjunktur-Empfindlichkeit (beta), Schwankung (vol) */
export const SECTORS = {
  handwerk: { name: "Handwerk", long: "Handwerk & Nahversorgung", color: "#9a6a42", house: 50, icon: "🥖", beta: 0.35, vol: 0.035 },
  gastro: { name: "Gastronomie", long: "Gastronomie & Tourismus", color: "#36a9c4", house: 50, icon: "☕", beta: 1.1, vol: 0.06 },
  handel: { name: "Handel", long: "Handel & Konsum", color: "#d23d8a", house: 100, icon: "🛍️", beta: 1.0, vol: 0.05 },
  logistik: { name: "Logistik", long: "Logistik & Transport", color: "#ef8a1f", house: 100, icon: "🚚", beta: 0.9, vol: 0.05 },
  industrie: { name: "Industrie", long: "Industrie & Chemie", color: "#c8372d", house: 150, icon: "🏭", beta: 1.25, vol: 0.06 },
  pharma: { name: "Pharma", long: "Pharma & Gesundheit", color: "#e2b51f", house: 150, icon: "💊", beta: 0.3, vol: 0.045 },
  tech: { name: "Tech", long: "Technologie", color: "#1f9a6c", house: 200, icon: "💻", beta: 1.6, vol: 0.1 },
  finanzen: { name: "Finanzen", long: "Finanzen & Immobilien", color: "#2b4fa8", house: 200, icon: "🏦", beta: 1.35, vol: 0.07 }
};
export const SECTOR_ORDER = ["handwerk", "gastro", "handel", "logistik", "industrie", "pharma", "tech", "finanzen"];

/** Konjunktur: Mietfaktor, Kurs-Trend je Runde, Gehaltsfaktor, Dividendenfaktor */
export const CYCLE = [
  { id: "krise", name: "Krise", icon: "📉", rent: 0.7, drift: -0.06, salary: 0.75, div: 0.4, color: "#d9534f" },
  { id: "abschwung", name: "Abschwung", icon: "↘", rent: 0.85, drift: -0.025, salary: 0.9, div: 0.75, color: "#e89a3c" },
  { id: "normal", name: "Normal", icon: "➡", rent: 1, drift: 0.015, salary: 1, div: 1, color: "#8fa2b3" },
  { id: "boom", name: "Boom", icon: "📈", rent: 1.2, drift: 0.05, salary: 1.15, div: 1.3, color: "#2f9a48" }
];
export const SEASONS = [
  { name: "Frühling", icon: "🌱", heat: 1.2, energy: 0 },
  { name: "Sommer", icon: "☀️", heat: 1.0, energy: -0.06 },
  { name: "Herbst", icon: "🍂", heat: 1.3, energy: 0.03 },
  { name: "Winter", icon: "❄️", heat: 1.8, energy: 0.1 }
];

/** Kraftwerke: Erzeugung je Jahreszeit (Frühling, Sommer, Herbst, Winter), CO₂-Anteil */
export const PLANTS = {
  kohle: { name: "Kohlekraftwerk", icon: "coal", out: [12, 12, 12, 12], co2: 1 },
  gas: { name: "Gaskraftwerk", icon: "gas", out: [10, 10, 10, 10], co2: 0.5 },
  solar: { name: "Solarpark", icon: "solar", out: [9, 14, 6, 2], co2: 0 },
  wind: { name: "Windpark", icon: "wind", out: [9, 5, 11, 12], co2: 0 }
};

// Felder: t = go, company, news, chance, tax, plant, jail, util, park, gotojail
// Firmen: rent = [ohne Ausbau, 1, 2, 3, 4 Ausbaustufen, Konzernzentrale]
const F = (name, sector, price, rent) => ({ t: "company", name, group: sector, price, rent });
export const FIELDS = [
  { t: "go", name: "Quartalsbeginn" },
  F("Kiosk", "handwerk", 60, [2, 10, 30, 90, 160, 250]),
  { t: "news", name: "Schlagzeile" },
  F("Bäckerei", "handwerk", 60, [4, 20, 60, 180, 320, 450]),
  { t: "tax", name: "Einkommensteuer", key: "income" },
  { t: "plant", name: "Kohlekraftwerk", price: 200, plant: "kohle" },
  F("Café", "gastro", 100, [6, 30, 90, 270, 400, 550]),
  { t: "chance", name: "Zufall" },
  F("Imbisskette", "gastro", 100, [6, 30, 90, 270, 400, 550]),
  F("Ferienhotel", "gastro", 120, [8, 40, 100, 300, 450, 600]),
  { t: "jail", name: "U-Haft" },
  F("Modehaus", "handel", 140, [10, 50, 150, 450, 625, 750]),
  { t: "util", name: "Stadtwerke", price: 150, icon: "power" },
  F("Elektronikmarkt", "handel", 140, [10, 50, 150, 450, 625, 750]),
  F("Onlineshop", "handel", 160, [12, 60, 180, 500, 700, 900]),
  { t: "plant", name: "Gaskraftwerk", price: 200, plant: "gas" },
  F("Spedition", "logistik", 180, [14, 70, 200, 550, 750, 950]),
  { t: "news", name: "Schlagzeile" },
  F("Paketdienst", "logistik", 180, [14, 70, 200, 550, 750, 950]),
  F("Containerhafen", "logistik", 200, [16, 80, 220, 600, 800, 1000]),
  { t: "park", name: "Börsenparkett" },
  F("Stahlwerk", "industrie", 220, [18, 90, 250, 700, 875, 1050]),
  { t: "chance", name: "Zufall" },
  F("Autowerk", "industrie", 220, [18, 90, 250, 700, 875, 1050]),
  F("Chemiepark", "industrie", 240, [20, 100, 300, 750, 925, 1100]),
  { t: "plant", name: "Solarpark", price: 200, plant: "solar" },
  F("Labor", "pharma", 260, [22, 110, 330, 800, 975, 1150]),
  F("Biotech", "pharma", 260, [22, 110, 330, 800, 975, 1150]),
  { t: "util", name: "Fernwärme", price: 150, icon: "heat" },
  F("Pharmakonzern", "pharma", 280, [24, 120, 360, 850, 1025, 1200]),
  { t: "gotojail", name: "Steuerfahndung" },
  F("Softwarehaus", "tech", 300, [26, 130, 390, 900, 1100, 1275]),
  F("Chipfabrik", "tech", 300, [26, 130, 390, 900, 1100, 1275]),
  { t: "news", name: "Schlagzeile" },
  F("KI-Labor", "tech", 320, [28, 150, 450, 1000, 1200, 1400]),
  { t: "plant", name: "Windpark", price: 200, plant: "wind" },
  { t: "chance", name: "Zufall" },
  F("Bank", "finanzen", 350, [35, 175, 500, 1100, 1300, 1500]),
  { t: "tax", name: "Vermögensteuer", key: "wealth" },
  F("Immobilienfonds", "finanzen", 400, [50, 200, 600, 1400, 1700, 2000])
];
export const GO = 0, JAIL = 10, PARK = 20, GOTOJAIL = 30;
export const PLANT_FIELDS = [5, 15, 25, 35], UTILS = [12, 28];
export const PLANT_RENT = [0, 25, 50, 100, 200];
export const BUYABLE = FIELDS.map((f, i) => f.price ? i : -1).filter(i => i >= 0);
export const SECTOR_FIELDS = Object.fromEntries(SECTOR_ORDER.map(s => [s, FIELDS.map((f, i) => f.group === s ? i : -1).filter(i => i >= 0)]));

// ---------------------------------------------------------------------
// Karten. Schlagzeilen wirken auf den Markt, Zufallskarten auf dich.
//   market: { sector: Faktor, … } · energy / rate / cycle / co2: Änderungen
// ---------------------------------------------------------------------
export const NEWS = [
  { id: "n1", text: "Chipkrise: Lieferketten stocken. Tech −15 %, Industrie −8 %.", market: { tech: 0.85, industrie: 0.92 } },
  { id: "n2", text: "KI-Fieber an der Börse! Tech +20 %.", market: { tech: 1.2 } },
  { id: "n3", text: "Hitzewelle: Klimaanlagen laufen auf Hochtouren. Energiepreis +25 %.", energy: 1.25 },
  { id: "n4", text: "Milder Winter erwartet: Energiepreis −20 %.", energy: 0.8 },
  { id: "n5", text: "Die Zentralbank erhöht den Leitzins um 1 Punkt.", rate: 1, market: { finanzen: 1.05, tech: 0.95 } },
  { id: "n6", text: "Die Zentralbank senkt den Leitzins um 1 Punkt.", rate: -1, market: { tech: 1.05, handel: 1.03 } },
  { id: "n7", text: "Grippewelle: Gastronomie −20 %, Pharma +20 %.", market: { gastro: 0.8, pharma: 1.2 } },
  { id: "n8", text: "Konsumflaute in der Innenstadt: Handel −15 %.", market: { handel: 0.85 } },
  { id: "n9", text: "Rekord beim Onlinehandel: Handel +10 %, Logistik +15 %.", market: { handel: 1.1, logistik: 1.15 } },
  { id: "n10", text: "Streik in den Häfen: Logistik −18 %.", market: { logistik: 0.82 } },
  { id: "n11", text: "Neues Medikament zugelassen: Pharma +15 %.", market: { pharma: 1.15 } },
  { id: "n12", text: "Bankenkrise! Finanzen −25 %, die Konjunktur kühlt ab.", market: { finanzen: 0.75 }, cycle: -1 },
  { id: "n13", text: "Konjunkturpaket der Regierung: Die Wirtschaft zieht an.", cycle: 1, market: { industrie: 1.05, handwerk: 1.05 } },
  { id: "n14", text: "CO₂-Preis steigt: Kohle und Gas werden teurer.", co2: 1 },
  { id: "n15", text: "Börsenrally: alle Aktien +8 %.", market: "all:1.08" },
  { id: "n16", text: "Börsencrash! Alle Aktien −15 %.", market: "all:0.85", cycle: -1 },
  { id: "n17", text: "Reisesommer: Gastronomie +20 %.", market: { gastro: 1.2 } },
  { id: "n18", text: "Rohstoffe werden knapp: Industrie −10 %, Energiepreis +12 %.", market: { industrie: 0.9 }, energy: 1.12 },
  { id: "n19", text: "Steuerfahndung startet eine Großrazzia: Wer Steuern hinterzogen hat, fliegt zu 50 % auf.", raid: 0.5 },
  { id: "n20", text: "Handwerk hat goldenen Boden: Handwerk +12 %.", market: { handwerk: 1.12 } }
];
export const CHANCE = [
  { id: "c1", text: "Eine Beteiligung zahlt aus: +100 €.", k: "money", amount: 100 },
  { id: "c2", text: "Erbschaft von Tante Erna: +200 €.", k: "money", amount: 200 },
  { id: "c3", text: "Betriebsprüfung! Hast du Steuern hinterzogen, fliegt es zu 60 % auf.", k: "audit", chance: 0.6 },
  { id: "c4", text: "Die Heizungen in deinen Firmen müssen gewartet werden: 25 € je Ausbaustufe, 100 € je Konzernzentrale.", k: "repairs", house: 25, hotel: 100 },
  { id: "c5", text: "Gratisaktie zum Firmenjubiläum: Du bekommst 1 Tech-Aktie.", k: "share", sector: "tech", n: 1 },
  { id: "c6", text: "Neues Quartal – rücke vor bis zum Quartalsbeginn.", k: "move", to: 0 },
  { id: "c7", text: "Ärger mit der Justiz: Gehe in U-Haft.", k: "jail" },
  { id: "c8", text: "Guter Anwalt: Diese Karte holt dich aus der U-Haft.", k: "free" },
  { id: "c9", text: "Beratungshonorar für einen Vortrag: +150 €.", k: "money", amount: 150 },
  { id: "c10", text: "Bußgeld wegen Falschparkens: −30 €.", k: "money", amount: -30 },
  { id: "c11", text: "Wärmedämmung: Du zahlst 120 €, dafür sinken deine Energiekosten dauerhaft um 25 %.", k: "insulate", cost: 120 },
  { id: "c12", text: "Firmenfeier: Jeder Mitspieler zahlt dir 25 €.", k: "each", amount: 25 },
  { id: "c13", text: "Besichtigungstour: Rücke vor zum nächsten Kraftwerk.", k: "plant" },
  { id: "c14", text: "Stau auf der Autobahn: Gehe 3 Felder zurück.", k: "back", n: 3 },
  { id: "c15", text: "Krypto-Abenteuer: Würfle! Bei 1–3 verlierst du 150 €, bei 4–6 gewinnst du 200 €.", k: "crypto" },
  { id: "c16", text: "Förderprogramm für Effizienz: Die Bank zahlt dir 50 € je Kraftwerk, das du besitzt (mindestens 50 €).", k: "subsidy", per: 50 }
];
export const CARD_BY_ID = Object.fromEntries([...NEWS, ...CHANCE].map(c => [c.id, c]));
