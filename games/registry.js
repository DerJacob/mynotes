// =====================================================================
// Spiele-Katalog. Neues Spiel = ein Eintrag hier + eine Datei mit  export function mount(root, ctx) { … return { destroy() } }
//   id       kurz, nur a-z 0-9 und „-“ (steht in der Adresse: #/games/tetris)
//   load     lädt das Spiel erst beim Öffnen
//   summary  Zeile auf der Karte aus dem gespeicherten Stand (oder leer)
//   merge    optional: zwei Stände zusammenführen (z. B. von zwei PCs) – ohne merge gewinnt der neuere
//   soon     true = steht schon im Katalog, ist aber noch nicht spielbar
//   cat      Kategorie (siehe CATEGORIES) – bestimmt den Abschnitt auf der Spieleseite
// =====================================================================
import { mergeHistory } from "./stats.js?v=1";
import { summary as worldsSummary, mergeRecords } from "./sandbox-worlds.js?v=10";
import { PUZZLES, PUZZLE_ORDER } from "./raetsel-data.js?v=1";

/** Abschnitte der Spieleseite (in dieser Reihenfolge) */
export const CATEGORIES = [
  { id: "bar", title: "Bar & Spieleabend", emoji: "🍻", desc: "Punkte zählen am Tisch: Dart, Kicker, Karten und Würfel – ohne Zettel." },
  { id: "brett", title: "Brettspiele", emoji: "🎲", desc: "Klassiker vom Spieltisch – gegen Bots oder zu mehreren an einem Gerät." },
  { id: "pc", title: "PC-Spiele", emoji: "🎮", desc: "Action, Bauen und Strategie – mit Tastatur, Maus oder Touch." },
  { id: "denk", title: "Denkspiele", emoji: "🧩", desc: "Knobeleien und Logikrätsel. Mit Tipp und Lösung, wenn es hakt." }
];

const fmt = n => new Intl.NumberFormat("de-DE").format(n);

export const GAMES = [
  {
    id: "tetris",
    cat: "pc",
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
    cat: "pc",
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
    cat: "brett",
    title: "Inselsiedler",
    emoji: "🏝️",
    desc: "Siedeln, handeln, bauen nach den Regeln des Brettspiel-Klassikers – gegen Bots, mit eigenen Regeln und Insel-Editor.",
    load: () => import("./insel.js?v=8"),
    summary: r => {
      if (!r) return "Noch nicht gespielt";
      const s = r.saved ? "Spiel läuft · " : "";
      return s + (r.played ? fmt(r.wins || 0) + (r.wins === 1 ? " Sieg" : " Siege") + " · " + fmt(r.played) + (r.played === 1 ? " Spiel" : " Spiele") : "Noch kein Spiel beendet");
    },
    merge: (a, b) => {
      // Zähler: das Maximum. Laufendes Spiel, eigene Inseln und Regelwerke: vom neueren Stand (sonst kämen gelöschte zurück).
      const n = (b.t || 0) >= (a.t || 0) ? b : a;
      return { played: Math.max(a.played || 0, b.played || 0), wins: Math.max(a.wins || 0, b.wins || 0),
        saved: n.saved || null, last: n.last, maps: n.maps || [], rulesets: n.rulesets || [], history: mergeHistory(a.history, b.history) };
    }
  },
  {
    id: "burg",
    cat: "brett",
    title: "Burgen & Wege",
    emoji: "🏰",
    desc: "Plättchen legen, Städte, Straßen und Klöster bauen – nach den Regeln des Lege-Klassikers, mit allen Big-Box-Erweiterungen.",
    more: "Grundspiel plus Fluss, Abt, Wirtshäuser & Kathedralen, Händler & Baumeister, Fluggeräte, Depeschen, Fähren, Goldminen, Magier & Hexe, Räuber und Kornkreise – alles einzeln schaltbar, mit eigenen Regeln und eigenem Stapel.",
    load: () => import("./burg.js?v=7"),
    summary: r => {
      if (!r) return "Noch nicht gespielt";
      const s = r.saved ? "Spiel läuft · " : "";
      return s + (r.played ? fmt(r.wins || 0) + (r.wins === 1 ? " Sieg" : " Siege") + " · " + fmt(r.played) + (r.played === 1 ? " Spiel" : " Spiele") : "Noch kein Spiel beendet");
    },
    merge: (a, b) => {
      const n = (b.t || 0) >= (a.t || 0) ? b : a;
      return { played: Math.max(a.played || 0, b.played || 0), wins: Math.max(a.wins || 0, b.wins || 0), saved: n.saved || null, last: n.last, rulesets: n.rulesets || [], history: mergeHistory(a.history, b.history) };
    }
  },
  {
    id: "zug",
    cat: "brett",
    title: "Zug um Zug",
    emoji: "🚂",
    desc: "Wagenkarten sammeln, Strecken bauen und geheime Ziele verbinden – auf den Karten Europa, USA, Schweiz, Indien, Deutschland und NRW.",
    more: "Sechs Spielpläne: Europa (Tunnel, Fähren, Bahnhöfe), USA (das Original), Schweiz (Loks nur für Tunnel, Länder-Ziele), Indien (Fähren, Große Rundreise) sowie zwei eigene Pläne: Deutschland (Fahrgäste, kurze und lange Ziele) und NRW (Tunnel im Sauerland, Regionen-Ziele). Bots in zwei Stärken, mehrere Menschen an einem Gerät (mit verdeckten Karten) und ein Regel-Editor mit Vorlagen.",
    load: () => import("./zug.js?v=7"),
    summary: r => {
      if (!r) return "Noch nicht gespielt";
      const s = r.saved ? "Spiel läuft · " : "";
      return s + (r.played ? fmt(r.wins || 0) + (r.wins === 1 ? " Sieg" : " Siege") + " · " + fmt(r.played) + (r.played === 1 ? " Spiel" : " Spiele") : "Noch kein Spiel beendet");
    },
    merge: (a, b) => {
      const n = (b.t || 0) >= (a.t || 0) ? b : a;
      return { played: Math.max(a.played || 0, b.played || 0), wins: Math.max(a.wins || 0, b.wins || 0), saved: n.saved || null, last: n.last, rulesets: n.rulesets || [], history: mergeHistory(a.history, b.history) };
    }
  },
  {
    id: "mono",
    cat: "brett",
    title: "Monopoly",
    emoji: "🎩",
    desc: "Straßen kaufen, Häuser und Hotels bauen, Miete kassieren – von der Badstraße bis zur Schlossallee.",
    more: "Das klassische deutsche Brett mit den offiziellen Regeln: Versteigerungen, Handel, Hypotheken, gleichmäßiges Bauen mit begrenzten Häusern, Gefängnis und Bankrott. Ereignis- und Gemeinschaftskarten mit eigenen Texten. Bots, die bieten und handeln, mehrere Menschen an einem Gerät und ein Regel-Editor mit Hausregel-Vorlagen (Frei-Parken-Topf, Kurzspiel, Zeitlimit).",
    load: () => import("./mono.js?v=7"),
    summary: r => {
      if (!r) return "Noch nicht gespielt";
      const s = r.saved ? "Spiel läuft · " : "";
      return s + (r.played ? fmt(r.wins || 0) + (r.wins === 1 ? " Sieg" : " Siege") + " · " + fmt(r.played) + (r.played === 1 ? " Spiel" : " Spiele") : "Noch kein Spiel beendet");
    },
    merge: (a, b) => {
      const n = (b.t || 0) >= (a.t || 0) ? b : a;
      return { played: Math.max(a.played || 0, b.played || 0), wins: Math.max(a.wins || 0, b.wins || 0), saved: n.saved || null, last: n.last, rulesets: n.rulesets || [], history: mergeHistory(a.history, b.history) };
    }
  },
  {
    id: "wirt",
    cat: "brett",
    title: "Monopoly Wirtschaft",
    emoji: "📈",
    desc: "Monopoly mit echter Wirtschaft: Aktienkurse, Konjunktur, Energie und Heizkosten, Kredite – und Steuern, bei denen man tricksen kann.",
    more: "Eigenes Brett mit acht Branchen von Handwerk bis Tech, deren Kurse die Mieten bestimmen. Konjunktur und Leitzins schwanken, Jahreszeiten treiben die Heizkosten, Kohle-, Gas-, Solar- und Windkraftwerke liefern Strom. Aktien mit Dividende, Bankkredite, Umsatz als passives Einkommen und eine Quartalsabrechnung über dem Start. Bei der Steuer: ehrlich, Steuerberater oder Tricksen mit Prüfungsrisiko. Bots, die handeln und spekulieren, Regel-Editor mit Vorlagen.",
    load: () => import("./wirt.js?v=5"),
    summary: r => {
      if (!r) return "Noch nicht gespielt";
      const s = r.saved ? "Spiel läuft · " : "";
      return s + (r.played ? fmt(r.wins || 0) + (r.wins === 1 ? " Sieg" : " Siege") + " · " + fmt(r.played) + (r.played === 1 ? " Spiel" : " Spiele") : "Noch kein Spiel beendet");
    },
    merge: (a, b) => {
      const n = (b.t || 0) >= (a.t || 0) ? b : a;
      return { played: Math.max(a.played || 0, b.played || 0), wins: Math.max(a.wins || 0, b.wins || 0), saved: n.saved || null, last: n.last, rulesets: n.rulesets || [], history: mergeHistory(a.history, b.history) };
    }
  },
  {
    id: "zivilisation",
    cat: "pc",
    title: "Zivilisation",
    emoji: "🏛️",
    desc: "Ein Rundenstrategiespiel: Städte gründen, Forschung, Handel und Reiche – das bauen wir als Nächstes.",
    soon: true
  },
  ...PUZZLE_ORDER.map(puzzleEntry),
  {
    id: "dart",
    cat: "bar",
    title: "Dart",
    emoji: "🎯",
    desc: "301, 501 und 701 mit Double-Out und Checkout-Hilfe, dazu Cricket. 1–8 Spieler, Legs, Ø und Statistik.",
    more: "Eingabe pro Dart (Single, Double, Triple) oder als ganze Aufnahme (z. B. 60), Überwerfen wird erkannt, Double-In und Master-Out sind wählbar. Die Checkout-Hilfe zeigt die gängigen Profi-Wege ab 170 und passt sich den übrigen Darts an. Rückgängig geht auch über Spielerwechsel hinweg.",
    load: () => import("./bar-dart.js?v=2"),
    summary: r => {
      if (!r) return "Noch nicht gespielt";
      const run = r.game ? "Spiel läuft · " : "";
      const co = Math.max(0, ...Object.values(r.stats || {}).map(s => (s && s.bestCheckout) || 0));
      return run + (r.played ? fmt(r.played) + (r.played === 1 ? " Spiel" : " Spiele") + (co ? " · bester Checkout " + co : "") : "Noch kein Spiel beendet");
    },
    merge: (a, b) => {
      const n = (b.t || 0) >= (a.t || 0) ? b : a;
      return { v: 1, cfg: n.cfg, game: n.game || null, stats: mergePlayers(a.stats, b.stats), played: Math.max(a.played || 0, b.played || 0), history: mergeHistory(a.history, b.history, 12) };
    }
  },
  {
    id: "kicker",
    cat: "bar",
    title: "Kicker & Co.",
    emoji: "⚽",
    desc: "Großer Spielstand für Kicker, Tischtennis, frei oder mit eigenen Regeln: Hälfte antippen = Punkt, mit Sätzen und Aufschlag.",
    load: () => import("./bar-counter.js?v=2"),
    summary: r => {
      if (!r) return "Noch nicht gespielt";
      const run = Array.isArray(r.pts) && r.pts.length ? "Spiel läuft · " : "";
      return run + (r.played ? fmt(r.played) + (r.played === 1 ? " Spiel" : " Spiele") : "Noch kein Spiel beendet");
    },
    merge: (a, b) => {
      const n = (b.t || 0) >= (a.t || 0) ? b : a;
      return { ...n, played: Math.max(a.played || 0, b.played || 0), history: mergeHistory(a.history, b.history, 12) };
    }
  },
  {
    id: "block",
    cat: "bar",
    title: "Punkteblock",
    emoji: "📋",
    desc: "Für jedes Karten- und Würfelspiel: Spieler, Runden, Summe und wer vorn liegt – mit Ziel, z. B. 500.",
    more: "Uno, Skat, Wizard, Rommé, Phase 10 … – ein Tipp auf das Spiel stellt die passende Wertung ein. Runde eintragen und mit ✓ bestätigen, Einträge antippen und ändern, Minuspunkte über ±. Ziel wahlweise „wer zuerst 500 hat, gewinnt“ oder „… verliert“.",
    load: () => import("./bar-block.js?v=2"),
    summary: r => {
      if (!r) return "Noch nicht gespielt";
      const g = r.game;
      const run = g ? "Block läuft" + (Array.isArray(g.rounds) && g.rounds.length ? " · Runde " + (g.rounds.length + 1) : "") + " · " : "";
      return run + (r.played ? fmt(r.played) + (r.played === 1 ? " Block" : " Blöcke") + " beendet" : "Noch kein Block beendet");
    },
    merge: (a, b) => {
      const n = (b.t || 0) >= (a.t || 0) ? b : a;
      return { ...n, played: Math.max(a.played || 0, b.played || 0), history: mergeHistory(a.history, b.history, 12) };
    }
  },
  {
    id: "kniffel",
    cat: "bar",
    title: "Würfelblock (Kniffel)",
    emoji: "🎲",
    desc: "Der Würfelblock – mit echten Würfeln oder in der App gewürfelt: Summen und Bonus rechnet er selbst, Eintragen per Antippen. Für 1–8 Spieler.",
    load: () => import("./bar-kniffel.js?v=2"),
    summary: r => {
      if (!r) return "Noch nicht gespielt";
      const run = r.game ? "Spiel läuft · " : "";
      const best = Math.max(0, ...Object.values(r.stats || {}).map(s => (s && s.best) || 0));
      return run + (r.played ? fmt(r.played) + (r.played === 1 ? " Spiel" : " Spiele") + (best ? " · Rekord " + best : "") : "Noch kein Spiel beendet");
    },
    merge: (a, b) => {
      const n = (b.t || 0) >= (a.t || 0) ? b : a;
      return { ...n, stats: mergePlayers(a.stats, b.stats), played: Math.max(a.played || 0, b.played || 0), history: mergeHistory(a.history, b.history, 12) };
    }
  }
];

/** Statistik je Spieler aus zwei Ständen: je Zahl das Maximum, der Name vom neueren */
function mergePlayers(a, b) {
  const out = { ...(a || {}) };
  for (const [k, v] of Object.entries(b || {})) {
    const o = out[k];
    if (!o || typeof o !== "object") { out[k] = v; continue; }
    const m = { ...o, ...v };
    for (const f of new Set([...Object.keys(o), ...Object.keys(v)])) {
      if (typeof o[f] === "number" || typeof v[f] === "number") m[f] = Math.max(+o[f] || 0, +v[f] || 0);
    }
    m.name = (v.t || 0) >= (o.t || 0) ? v.name : o.name;
    out[k] = m;
  }
  return out;
}

/** Katalog-Eintrag für ein Rätsel aus raetsel-data.js (alle teilen sich raetsel.js) */
function puzzleEntry(id) {
  const P = PUZZLES[id], n = P.levels.length;
  const stars = k => "★".repeat(k) + "☆".repeat(3 - k);
  return {
    id, cat: "denk", title: P.title, emoji: P.emoji, desc: P.desc,
    more: n > 1 ? n + " Stufen: " + P.levels.map(l => l.name).join(", ") : undefined,
    load: () => import("./raetsel.js?v=1").then(m => ({ mount: (root, ctx) => m.mount(root, ctx, id) })),
    summary: r => {
      const lv = (r && r.levels) || {}, done = P.levels.filter(l => lv[l.id]);
      if (!done.length) return r && r.tries ? "Noch nicht gelöst · " + fmt(r.tries) + (r.tries === 1 ? " Versuch" : " Versuche") : "Noch nicht gelöst";
      if (n === 1) { const L = lv[P.levels[0].id]; return "Gelöst " + stars(L.stars || 1) + " · beste Lösung " + fmt(L.best) + " " + (P.levels[0].limit ? "Min." : P.levels[0].kind === "jugs" ? "Züge" : "Fahrten"); }
      const st = done.reduce((a, l) => a + (lv[l.id].stars || 1), 0);
      return done.length + " von " + n + " Stufen gelöst · " + st + " von " + 3 * n + " ★";
    },
    merge: (a, b) => {
      const levels = { ...(a.levels || {}) };
      for (const [k, v] of Object.entries(b.levels || {})) {
        const o = levels[k];
        levels[k] = o ? { best: Math.min(o.best, v.best), stars: Math.max(o.stars || 1, v.stars || 1) } : v;
      }
      const n2 = (b.t || 0) >= (a.t || 0) ? b : a;
      return { levels, tries: Math.max(a.tries || 0, b.tries || 0), last: n2.last };
    }
  };
}
