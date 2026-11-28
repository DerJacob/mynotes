// =====================================================================
// Spiele-Katalog. Neues Spiel = ein Eintrag hier + eine Datei mit  export function mount(root, ctx) { … return { destroy() } }
//   id       kurz, nur a-z 0-9 und „-“ (steht in der Adresse: #/games/tetris)
//   load     lädt das Spiel erst beim Öffnen
//   summary  Zeile auf der Karte aus dem gespeicherten Stand (oder leer)
//   merge    optional: zwei Stände zusammenführen (z. B. von zwei PCs) – ohne merge gewinnt der neuere
//   soon     true = steht schon im Katalog, ist aber noch nicht spielbar
// =====================================================================
import { summary as worldsSummary, mergeRecords } from "./sandbox-worlds.js?v=10";

const fmt = n => new Intl.NumberFormat("de-DE").format(n);

export const GAMES = [
  {
    id: "tetris",
    title: "Tetris",
    emoji: "🧱",
    desc: "Steine drehen, Reihen füllen. Mit Halten, Schatten-Stein und Steuerung per Tastatur oder Touch.",
    load: () => import("./tetris.js?v=1"),
    summary: r => r && r.best ? "Rekord " + fmt(r.best) + " · " + fmt(r.played || 0) + (r.played === 1 ? " Spiel" : " Spiele") : "Noch kein Rekord",
    merge: (a, b) => ({
      best: Math.max(a.best || 0, b.best || 0),
      bestLines: Math.max(a.bestLines || 0, b.bestLines || 0),
      played: Math.max(a.played || 0, b.played || 0)
    })
  },
  {
    id: "sandbox",
    title: "Blockdorf",
    emoji: "⛏️",
    desc: "Abbauen, handwerken, bauen und kämpfen in einer hohen Pixelwelt – mit Höhlen, Ozean, Dörfern, Redstone, Tränken, Nether und Ende.",
    more: "Abbauen, handwerken, bauen, kämpfen, Felder bestellen, Redstone-Schaltungen und Tränke brauen – eine hohe Pixelwelt mit Schneebergen, tiefen Höhlen (Tropfstein, Geoden, Moos und Glühbeeren), Kirschhain, Mangroven und Bambuswald, Tieren, Monstern, Tag und Nacht. Durch Portale geht es in den Nether und ins Ende zu Enderdrache und Wither. Dein Dorf wartet schon auf dich – mit Dorfbewohnern zum Handeln, Überfällen, Karten zu Waldvilla und Ozeanmonument, dem Gesprenkelten Wald, verlassenen Lagern und Wolle, Beton und Kissen in 16 Farben. Neu: Granit, Diorit und Andesit, Terrakotta und Banner mit Webstuhl-Mustern, Holzsätze aller Baumarten, Steinsäge, Schleifstein, Schmiedetisch mit Rüstungsverzierungen, Räucher- und Schmelzofen, Kupfer (das altert und sich wachsen lässt), Kerzen, Schilder, Rüstungsständer, Schleim- und Honigblöcke. Kampf 2.0: Abklingzeit, Schwungangriff und kritische Treffer, Schilde (und Äxte, die sie entwaffnen), eine zweite Hand für Schild und Fackel, Zeit- und Spektralpfeile, verweilende Tränke, Armbrust mit Mehrfachschuss, Durchschlag und Schnellladen – auch mit Feuerwerk. Ozean: Unterwasserleben mit Tang, Seegras, Seegurken und Korallenriffen in warmen Meeren, Schiffswracks, vergrabene Schätze (mit Schatzkarte), Ozeanmonumente mit Wächtern, Ältestem Wächter und Schwämmen, Delfine, Schildkröten (Eier, Panzer), Kugelfische, Tintenfische, Axolotl und Ertrunkene, Blasensäulen, der Dreizack (werfen, Treue, Sog, Blitz) und der Leitstrom. Tiere 2.0: Reiten und Sattel, Vertrauen und Flug-KI – Eisbär, Eiswanderer und Wüstenzombie, Lama mit Karawane und Spucke, Panda, Fuchs, Biene mit Bienenstock, Honigwabe und Honigflasche, Ziege mit Rammen und Ziegenhorn, Frosch mit Froschlicht, Allay, Kamel, Schnüffler mit Ei und Samensuche sowie der Phantom bei Schlafmangel. Dörfer 2.0: eine viel größere Welt mit Platz für jedes Biom, Dörfer in Wüste, Savanne, Taiga und Schnee mit Glocke, Eisengolem und Katzen, vierzehn Berufe mit Arbeitsblöcken (Fletcher, Kessel …) und Stufen mit mehr Angeboten, Zombie-Dörfler heilen (Goldener Apfel), Belagerungen bei Nacht, der Fahrende Händler mit Lamas sowie Illager mit Magier (Fangzähne, Plagegeister), Zerstörer, Plünderern und Totem der Unsterblichkeit – Überfälle mit Omen-Stufen I–V, wachsenden Wellen und Banner. Mit Regen, Schnee und Gewitter, Mondphasen, Ton und Musik, Kreativmodus, Befehlen, mehreren Welten und Gamepad.",
    load: () => import("./sandbox.js?v=14"),
    summary: worldsSummary,
    merge: mergeRecords
  },
  {
    id: "insel",
    title: "Inselsiedler",
    emoji: "🏝️",
    desc: "Siedeln, handeln, bauen nach den Regeln des Brettspiel-Klassikers – gegen Bots, mit eigenen Regeln und Insel-Editor.",
    load: () => import("./insel.js?v=5"),
    summary: r => {
      if (!r) return "Noch nicht gespielt";
      const s = r.saved ? "Spiel läuft · " : "";
      return s + (r.played ? fmt(r.wins || 0) + (r.wins === 1 ? " Sieg" : " Siege") + " · " + fmt(r.played) + (r.played === 1 ? " Spiel" : " Spiele") : "Noch kein Spiel beendet");
    },
    merge: (a, b) => {
      // Zähler: das Maximum. Laufendes Spiel, eigene Inseln und Regelwerke: vom neueren Stand (sonst kämen gelöschte zurück).
      const n = (b.t || 0) >= (a.t || 0) ? b : a;
      return { played: Math.max(a.played || 0, b.played || 0), wins: Math.max(a.wins || 0, b.wins || 0),
        saved: n.saved || null, last: n.last, maps: n.maps || [], rulesets: n.rulesets || [] };
    }
  },
  {
    id: "burg",
    title: "Burgen & Wege",
    emoji: "🏰",
    desc: "Plättchen legen, Städte, Straßen und Klöster bauen – nach den Regeln des Lege-Klassikers, mit allen Big-Box-Erweiterungen.",
    more: "Grundspiel plus Fluss, Abt, Wirtshäuser & Kathedralen, Händler & Baumeister, Fluggeräte, Depeschen, Fähren, Goldminen, Magier & Hexe, Räuber und Kornkreise – alles einzeln schaltbar, mit eigenen Regeln und eigenem Stapel.",
    load: () => import("./burg.js?v=4"),
    summary: r => {
      if (!r) return "Noch nicht gespielt";
      const s = r.saved ? "Spiel läuft · " : "";
      return s + (r.played ? fmt(r.wins || 0) + (r.wins === 1 ? " Sieg" : " Siege") + " · " + fmt(r.played) + (r.played === 1 ? " Spiel" : " Spiele") : "Noch kein Spiel beendet");
    },
    merge: (a, b) => {
      const n = (b.t || 0) >= (a.t || 0) ? b : a;
      return { played: Math.max(a.played || 0, b.played || 0), wins: Math.max(a.wins || 0, b.wins || 0), saved: n.saved || null, last: n.last, rulesets: n.rulesets || [] };
    }
  },
  {
    id: "zug",
    title: "Zug um Zug",
    emoji: "🚂",
    desc: "Wagenkarten sammeln, Strecken bauen und geheime Ziele verbinden – auf den Karten Europa, USA, Schweiz, Indien, Deutschland und NRW.",
    more: "Sechs Spielpläne: Europa (Tunnel, Fähren, Bahnhöfe), USA (das Original), Schweiz (Loks nur für Tunnel, Länder-Ziele), Indien (Fähren, Große Rundreise) sowie zwei eigene Pläne: Deutschland (Fahrgäste, kurze und lange Ziele) und NRW (Tunnel im Sauerland, Regionen-Ziele). Bots in zwei Stärken, mehrere Menschen an einem Gerät (mit verdeckten Karten) und ein Regel-Editor mit Vorlagen.",
    load: () => import("./zug.js?v=4"),
    summary: r => {
      if (!r) return "Noch nicht gespielt";
      const s = r.saved ? "Spiel läuft · " : "";
      return s + (r.played ? fmt(r.wins || 0) + (r.wins === 1 ? " Sieg" : " Siege") + " · " + fmt(r.played) + (r.played === 1 ? " Spiel" : " Spiele") : "Noch kein Spiel beendet");
    },
    merge: (a, b) => {
      const n = (b.t || 0) >= (a.t || 0) ? b : a;
      return { played: Math.max(a.played || 0, b.played || 0), wins: Math.max(a.wins || 0, b.wins || 0), saved: n.saved || null, last: n.last, rulesets: n.rulesets || [] };
    }
  },
  {
    id: "mono",
    title: "Monopoly",
    emoji: "🎩",
    desc: "Straßen kaufen, Häuser und Hotels bauen, Miete kassieren – von der Badstraße bis zur Schlossallee.",
    more: "Das klassische deutsche Brett mit den offiziellen Regeln: Versteigerungen, Handel, Hypotheken, gleichmäßiges Bauen mit begrenzten Häusern, Gefängnis und Bankrott. Ereignis- und Gemeinschaftskarten mit eigenen Texten. Bots, die bieten und handeln, mehrere Menschen an einem Gerät und ein Regel-Editor mit Hausregel-Vorlagen (Frei-Parken-Topf, Kurzspiel, Zeitlimit).",
    load: () => import("./mono.js?v=1"),
    summary: r => {
      if (!r) return "Noch nicht gespielt";
      const s = r.saved ? "Spiel läuft · " : "";
      return s + (r.played ? fmt(r.wins || 0) + (r.wins === 1 ? " Sieg" : " Siege") + " · " + fmt(r.played) + (r.played === 1 ? " Spiel" : " Spiele") : "Noch kein Spiel beendet");
    },
    merge: (a, b) => {
      const n = (b.t || 0) >= (a.t || 0) ? b : a;
      return { played: Math.max(a.played || 0, b.played || 0), wins: Math.max(a.wins || 0, b.wins || 0), saved: n.saved || null, last: n.last, rulesets: n.rulesets || [] };
    }
  },
  {
    id: "zivilisation",
    title: "Zivilisation",
    emoji: "🏛️",
    desc: "Ein Rundenstrategiespiel: Städte gründen, Forschung, Handel und Reiche – das bauen wir als Nächstes.",
    soon: true
  }
];
