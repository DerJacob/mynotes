// =====================================================================
// Dart – Regeln ohne Oberfläche (getrennt prüfbar). Oberfläche: bar-dart.js
//
// Ein Spiel ist  Einstellungen + Liste aller Darts.  Der Stand wird jedes Mal aus allen Darts
// nachgerechnet (x01() bzw. cricket()) – „Rückgängig“ nimmt einfach den letzten Dart weg,
// auch über Spielerwechsel, Überwerfen und Leg-Ende hinweg.
//
// Dart: { m, n }  m = 0 daneben · 1 Single · 2 Double · 3 Triple   n = 1–20 oder 25 (Bull: m 1 = 25, m 2 = 50)
// Gespeichert wird ein Dart kurz als Zahl: m * 100 + n (z. B. 320 = T20, 225 = Bull, 0 = daneben).
// =====================================================================

export const MODES = ["301", "501", "701", "cricket"];
export const OUTS = ["single", "double", "master"];
export const INS = ["straight", "double"];
export const BEST_OF = [1, 3, 5];
export const MAX_PLAYERS = 8;
/** Cricket-Felder in der Reihenfolge der Tafel */
export const CRICKET = [20, 19, 18, 17, 16, 15, 25];

export const MISS = Object.freeze({ m: 0, n: 0 });

export const value = d => !d || !d.m ? 0 : d.n === 25 ? (d.m >= 2 ? 50 : 25) : d.n * d.m;
export const isDouble = d => !!d && d.m === 2;          // Bull (50) zählt als Doppel
export const isTriple = d => !!d && d.m === 3;

/** „T20“, „D16“, „19“, „25“, „Bull“, „–“ */
export function label(d) {
  if (!d || !d.m) return "–";
  if (d.n === 25) return d.m >= 2 ? "Bull" : "25";
  return (d.m === 3 ? "T" : d.m === 2 ? "D" : "") + d.n;
}

export function valid(d) {
  if (!d || typeof d !== "object") return false;
  if (d.m === 0) return d.n === 0;
  if (d.n === 25) return d.m === 1 || d.m === 2;
  return Number.isInteger(d.n) && d.n >= 1 && d.n <= 20 && (d.m === 1 || d.m === 2 || d.m === 3);
}

/**
 * Ganze Aufnahme statt einzelner Darts (nur X01): 10000 + Summe × 10 + Zahl der Darts (1–3).
 * Die Darts zählen nur beim Checkout weniger als drei. Mit 3 Darts unmögliche Summen sind ungültig.
 */
export const VISIT = 10000;
const IMPOSSIBLE = new Set([163, 166, 169, 172, 173, 175, 176, 178, 179]);
export const visitOk = total => Number.isInteger(total) && total >= 0 && total <= 180 && !IMPOSSIBLE.has(total);
export const packVisit = (total, darts = 3) => VISIT + total * 10 + Math.max(1, Math.min(3, darts | 0));
export const isVisit = x => Number.isInteger(x) && x >= VISIT;
export const unpackVisit = x => ({ total: Math.floor((x - VISIT) / 10), darts: (x - VISIT) % 10 || 3 });
/** Gültiger Eintrag der Wurfliste: ein Dart oder eine ganze Aufnahme */
export function validEntry(x) {
  if (!Number.isInteger(x)) return false;
  if (isVisit(x)) { const v = unpackVisit(x); return visitOk(v.total) && v.darts >= 1 && v.darts <= 3; }
  return valid(unpack(x));
}

/** Kurzform zum Speichern: 320 = T20, 225 = Bull, 125 = 25, 0 = daneben */
export const pack = d => d && d.m ? d.m * 100 + d.n : 0;
export const unpack = x => {
  x = Math.trunc(+x || 0);
  return x > 0 ? { m: Math.floor(x / 100), n: x % 100 } : { m: 0, n: 0 };
};

/** Einstellungen prüfen und vervollständigen */
export function config(c) {
  c = c || {};
  const players = (Array.isArray(c.players) ? c.players : []).map(p => String(p == null ? "" : p).trim().slice(0, 24)).filter(Boolean).slice(0, MAX_PLAYERS);
  if (!players.length) players.push("Spieler 1");
  return {
    mode: MODES.includes(c.mode) ? c.mode : "501",
    out: OUTS.includes(c.out) ? c.out : "double",
    in: INS.includes(c.in) ? c.in : "straight",
    bestOf: BEST_OF.includes(c.bestOf) ? c.bestOf : 1,
    players,
    first: Number.isInteger(c.first) && c.first >= 0 ? c.first % players.length : 0
  };
}

export const legsToWin = cfg => Math.ceil(cfg.bestOf / 2);

/** 3-Dart-Schnitt, auf zwei Stellen gerundet */
export const average = (points, darts) => darts ? Math.round(points / darts * 300) / 100 : 0;

// ---------------------------------------------------------------------
// X01 (301 / 501 / 701)
// ---------------------------------------------------------------------

/**
 * Stand aus allen Darts. Ergebnis:
 *   players[i] = { name, rest, inn, legs, darts, points, legDarts, legPoints, n180, high, bestCheckout, visits }
 *   cur (wer dran ist), turn (Darts der laufenden Aufnahme: [{ d, v }]), leg, starter, winner (Index oder null),
 *   legLog [{ winner, darts, checkout, dart, avg }], used (gezählte Darts),
 *   last = letztes Ereignis { type: turn | bust | leg | match, player, at (Nummer des Darts, der es ausgelöst hat), … }
 */
export function x01(cfgIn, throws) {
  const cfg = config(cfgIn);
  const start = +cfg.mode || 501;
  const n = cfg.players.length;
  const need = legsToWin(cfg);
  const P = cfg.players.map(name => ({
    name, rest: start, inn: cfg.in !== "double", legs: 0, darts: 0, points: 0,
    legDarts: 0, legPoints: 0, n180: 0, high: 0, bestCheckout: 0, visits: 0
  }));
  let starter = cfg.first % n, cur = starter, leg = 0, winner = null, last = null, used = 0;
  let turn = [], turnStart = null;
  const legLog = [];
  for (const raw of throws || []) {
    if (winner != null) break;
    if (isVisit(raw)) {
      // Ganze Aufnahme (nur am Anfang einer Aufnahme): Summe zählt, Checkout und Double-In nach Ansage
      const { total, darts: k } = unpackVisit(raw);
      if (turn.length || !visitOk(total)) break;
      used++;
      const p = P[cur];
      const before = { rest: p.rest, inn: p.inn };
      if (!p.inn && total > 0) p.inn = true;   // Double-In: wer etwas eintragen kann, hat das Double getroffen
      const after = p.rest - total;
      p.darts += after === 0 ? k : 3; p.legDarts += after === 0 ? k : 3;
      p.visits++;
      if (after < 0 || (after === 1 && cfg.out !== "single")) {
        p.inn = before.inn;
        last = { type: "bust", player: cur, at: used, rest: p.rest, darts: [], total, visit: true };
        cur = (cur + 1) % n;
        continue;
      }
      p.rest = after; p.points += total; p.legPoints += total;
      p.high = Math.max(p.high, total);
      if (after === 0) {
        p.bestCheckout = Math.max(p.bestCheckout, before.rest);
        p.legs++;
        const avg = average(p.legPoints, p.legDarts);
        legLog.push({ winner: cur, darts: p.legDarts, checkout: before.rest, dart: null, avg });
        const done = p.legs >= need;
        last = { type: done ? "match" : "leg", player: cur, at: used, checkout: before.rest, dart: null, darts: p.legDarts, avg, visit: [] };
        if (done) { winner = cur; break; }
        leg++; starter = (starter + 1) % n; cur = starter;
        for (const q of P) { q.rest = start; q.inn = cfg.in !== "double"; q.legDarts = 0; q.legPoints = 0; }
        continue;
      }
      if (total === 180) p.n180++;
      last = { type: "turn", player: cur, at: used, total, darts: [], visit: true };
      cur = (cur + 1) % n;
      continue;
    }
    const d = typeof raw === "number" ? unpack(raw) : raw;
    if (!valid(d)) break;
    used++;
    const p = P[cur];
    if (!turn.length) turnStart = { rest: p.rest, inn: p.inn, points: p.points, legPoints: p.legPoints };
    let v = value(d);
    if (!p.inn) {
      if (isDouble(d)) p.inn = true;
      else v = 0;                       // vor dem ersten Double zählt nichts
    }
    const after = p.rest - v;
    p.darts++; p.legDarts++;
    turn.push({ d, v });
    const finishOk = cfg.out === "single" || (cfg.out === "double" ? isDouble(d) : isDouble(d) || isTriple(d));
    const bust = after < 0 || (after === 1 && cfg.out !== "single") || (after === 0 && !finishOk);
    if (bust) {
      // Überworfen: die ganze Aufnahme zählt nicht, der Nächste ist dran
      p.rest = turnStart.rest; p.inn = turnStart.inn; p.points = turnStart.points; p.legPoints = turnStart.legPoints;
      p.visits++;
      last = { type: "bust", player: cur, at: used, rest: p.rest, darts: turn.map(t => t.d) };
      turn = []; cur = (cur + 1) % n;
      continue;
    }
    p.rest = after; p.points += v; p.legPoints += v;
    if (after === 0) {
      const checkout = turnStart.rest;
      const total = turn.reduce((s, t) => s + t.v, 0);
      p.high = Math.max(p.high, total);
      p.bestCheckout = Math.max(p.bestCheckout, checkout);
      p.legs++; p.visits++;
      const avg = average(p.legPoints, p.legDarts);
      legLog.push({ winner: cur, darts: p.legDarts, checkout, dart: d, avg });
      const done = p.legs >= need;
      last = { type: done ? "match" : "leg", player: cur, at: used, checkout, dart: d, darts: p.legDarts, avg, visit: turn.map(t => t.d) };
      turn = [];
      if (done) { winner = cur; break; }
      // Nächstes Leg: alle wieder auf Anfang, der Anwurf wechselt
      leg++; starter = (starter + 1) % n; cur = starter;
      for (const q of P) { q.rest = start; q.inn = cfg.in !== "double"; q.legDarts = 0; q.legPoints = 0; }
      continue;
    }
    if (turn.length === 3) {
      const total = turn.reduce((s, t) => s + t.v, 0);
      if (total === 180) p.n180++;
      p.high = Math.max(p.high, total);
      p.visits++;
      last = { type: "turn", player: cur, at: used, total, darts: turn.map(t => t.d) };
      turn = []; cur = (cur + 1) % n;
    }
  }
  return { kind: "x01", cfg, start, players: P, cur, turn, leg, starter, winner, legLog, last, used, need };
}

// ---------------------------------------------------------------------
// Checkout-Hilfe
// ---------------------------------------------------------------------

/**
 * Double-Out: feste Profi-Wege für jeden Rest von 2 bis 170 (immer mit so wenigen Darts wie möglich).
 * Es fehlen nur die Zahlen ohne Checkout: 159, 162, 163, 165, 166, 168, 169.
 */
const DOUBLE_OUT = {
  170: "T20 T20 Bull", 167: "T20 T19 Bull", 164: "T20 T18 Bull", 161: "T20 T17 Bull",
  160: "T20 T20 D20", 158: "T20 T20 D19", 157: "T20 T19 D20", 156: "T20 T20 D18", 155: "T20 T19 D19",
  154: "T20 T18 D20", 153: "T20 T19 D18", 152: "T20 T20 D16", 151: "T20 T17 D20", 150: "T20 T18 D18",
  149: "T20 T19 D16", 148: "T20 T16 D20", 147: "T20 T17 D18", 146: "T20 T18 D16", 145: "T20 T15 D20",
  144: "T20 T20 D12", 143: "T20 T17 D16", 142: "T20 T14 D20", 141: "T20 T19 D12", 140: "T20 T20 D10",
  139: "T20 T13 D20", 138: "T20 T18 D12", 137: "T20 T19 D10", 136: "T20 T20 D8", 135: "T20 T17 D12",
  134: "T20 T14 D16", 133: "T20 T19 D8", 132: "T20 T16 D12", 131: "T20 T13 D16", 130: "T20 T18 D8",
  129: "T19 T16 D12", 128: "T18 T14 D16", 127: "T20 T17 D8", 126: "T19 T19 D6", 125: "25 T20 D20",
  124: "T20 T16 D8", 123: "T19 T16 D9", 122: "T18 T18 D7", 121: "T20 T11 D14", 120: "T20 20 D20",
  119: "T19 T12 D13", 118: "T20 18 D20", 117: "T20 17 D20", 116: "T20 16 D20", 115: "T20 15 D20",
  114: "T20 14 D20", 113: "T20 13 D20", 112: "T20 12 D20", 111: "T20 19 D16", 110: "T20 Bull",
  109: "T20 9 D20", 108: "T20 16 D16", 107: "T19 Bull", 106: "T20 10 D18", 105: "T20 13 D16",
  104: "T18 Bull", 103: "T19 10 D18", 102: "T20 10 D16", 101: "T17 Bull", 100: "T20 D20",
  99: "T19 10 D16", 98: "T20 D19", 97: "T19 D20", 96: "T20 D18", 95: "T19 D19", 94: "T18 D20",
  93: "T19 D18", 92: "T20 D16", 91: "T17 D20", 90: "T18 D18", 89: "T19 D16", 88: "T16 D20",
  87: "T17 D18", 86: "T18 D16", 85: "T15 D20", 84: "T20 D12", 83: "T17 D16", 82: "Bull D16",
  81: "T19 D12", 80: "T20 D10", 79: "T19 D11", 78: "T18 D12", 77: "T19 D10", 76: "T20 D8",
  75: "T17 D12", 74: "T14 D16", 73: "T19 D8", 72: "T16 D12", 71: "T13 D16", 70: "T18 D8",
  69: "T19 D6", 68: "T20 D4", 67: "T17 D8", 66: "T10 D18", 65: "25 D20", 64: "T16 D8",
  63: "T13 D12", 62: "T10 D16", 61: "T15 D8", 60: "20 D20", 59: "19 D20", 58: "18 D20",
  57: "17 D20", 56: "16 D20", 55: "15 D20", 54: "14 D20", 53: "13 D20", 52: "12 D20",
  51: "11 D20", 50: "Bull", 49: "9 D20", 48: "16 D16", 47: "15 D16", 46: "6 D20", 45: "13 D16",
  44: "12 D16", 43: "3 D20", 42: "10 D16", 41: "9 D16", 40: "D20", 39: "7 D16", 38: "D19",
  37: "5 D16", 36: "D18", 35: "3 D16", 34: "D17", 33: "1 D16", 32: "D16", 31: "15 D8", 30: "D15",
  29: "13 D8", 28: "D14", 27: "11 D8", 26: "D13", 25: "9 D8", 24: "D12", 23: "7 D8", 22: "D11",
  21: "5 D8", 20: "D10", 19: "3 D8", 18: "D9", 17: "1 D8", 16: "D8", 15: "7 D4", 14: "D7",
  13: "5 D4", 12: "D6", 11: "3 D4", 10: "D5", 9: "1 D4", 8: "D4", 7: "3 D2", 6: "D3", 5: "1 D2",
  4: "D2", 3: "1 D1", 2: "D1"
};
export const DOUBLE_OUT_TABLE = DOUBLE_OUT;   // für die Prüfung

export function parseRoute(s) {
  return s.split(" ").map(t => {
    if (t === "Bull") return { m: 2, n: 25 };
    if (t === "25") return { m: 1, n: 25 };
    const m = t[0] === "T" ? 3 : t[0] === "D" ? 2 : 1;
    return { m, n: +(m === 1 ? t : t.slice(1)) };
  });
}

/** Alle Felder einer Scheibe */
const ALL = (() => {
  const a = [];
  for (let n = 20; n >= 1; n--) a.push({ m: 3, n }, { m: 1, n }, { m: 2, n });
  a.push({ m: 1, n: 25 }, { m: 2, n: 25 });
  return a;
})();
const DOUBLE_PREF = [20, 16, 8, 18, 12, 10, 4, 14, 6, 2, 19, 17, 15, 13, 11, 9, 7, 5, 3, 1];
/** Schwierigkeit eines Darts, der nur vorbereitet (Single ist am leichtesten) */
function setupCost(d) {
  if (d.n === 25) return d.m === 2 ? 3.6 : 2.6;
  if (d.m === 1) return 1 + (20 - d.n) * 0.01;
  if (d.m === 3) return (d.n === 20 ? 2 : d.n === 19 ? 2.1 : d.n === 18 ? 2.2 : 2.4) + (20 - d.n) * 0.01;
  return 3.4 + DOUBLE_PREF.indexOf(d.n) * 0.01;
}
/** Schwierigkeit des letzten Darts */
function finishCost(d) {
  if (d.n === 25) return d.m === 2 ? 3 : 2.6;
  if (d.m === 2) return 2 + DOUBLE_PREF.indexOf(d.n) * 0.02;
  if (d.m === 3) return 2.2 + (20 - d.n) * 0.01;
  return 1 + (20 - d.n) * 0.01;
}
const canFinish = (d, out) => out === "single" ? true : out === "master" ? d.m === 2 || d.m === 3 : d.m === 2;
const memo = new Map();

/** Suche für Single- und Master-Out: erst wenige Darts, dann die leichtesten Felder */
function search(rest, dartsLeft, out) {
  const fin = new Map();                // Wert → leichtester letzter Dart
  for (const f of ALL) {
    if (!canFinish(f, out)) continue;
    const v = value(f), o = fin.get(v);
    if (!o || finishCost(f) < finishCost(o)) fin.set(v, f);
  }
  if (fin.has(rest)) return [fin.get(rest)];
  let best = null, bestCost = Infinity;
  const consider = (setup, f) => {
    const c = setup.reduce((s, d) => s + setupCost(d), 0) + finishCost(f);
    if (c < bestCost) { bestCost = c; best = [...setup.sort((x, y) => value(y) - value(x)), f]; }
  };
  if (dartsLeft >= 2) for (const a of ALL) { const f = fin.get(rest - value(a)); if (f) consider([a], f); }
  if (best || dartsLeft < 3) return best;
  for (let i = 0; i < ALL.length; i++) for (let j = i; j < ALL.length; j++) {
    const f = fin.get(rest - value(ALL[i]) - value(ALL[j]));
    if (f) consider([ALL[i], ALL[j]], f);
  }
  return best;
}

/**
 * Weg zum Ausmachen mit höchstens [dartsLeft] Darts – Liste von Darts – oder null, wenn es keinen gibt.
 * Double-Out nimmt die feste Profi-Tabelle, Single- und Master-Out suchen den leichtesten Weg.
 */
export function checkout(rest, dartsLeft = 3, out = "double") {
  if (!Number.isInteger(rest) || rest <= 0 || !(dartsLeft >= 1)) return null;
  dartsLeft = Math.min(3, Math.floor(dartsLeft));
  if (out === "double") {
    const s = DOUBLE_OUT[rest];
    if (!s) return null;
    const r = parseRoute(s);
    return r.length <= dartsLeft ? r : null;
  }
  if (out !== "single" && out !== "master") return null;
  if (rest > 180) return null;
  const key = rest + "|" + dartsLeft + "|" + out;
  if (!memo.has(key)) memo.set(key, search(rest, dartsLeft, out));
  const r = memo.get(key);
  return r ? r.map(d => ({ ...d })) : null;
}

/** Größter Rest, der mit 3 Darts noch ausgemacht werden kann */
export const maxCheckout = out => out === "double" ? 170 : 180;

/** Text für die Anzeige: „T20 · T19 · D12“ oder null */
export function checkoutText(rest, dartsLeft = 3, out = "double") {
  const r = checkout(rest, dartsLeft, out);
  return r ? r.map(label).join(" · ") : null;
}

// ---------------------------------------------------------------------
// Cricket (15–20 und Bull)
// ---------------------------------------------------------------------

/**
 * Wer ein Feld zu hat (3 Treffer), punktet dort mit jedem weiteren Treffer – solange nicht alle anderen es zu haben.
 * Gewonnen hat, wer alle Felder zu hat und mindestens so viele Punkte wie jeder andere.
 */
export function cricket(cfgIn, throws) {
  const cfg = config({ ...cfgIn, mode: "cricket" });
  const n = cfg.players.length;
  const need = legsToWin(cfg);
  const blankMarks = () => Object.fromEntries(CRICKET.map(f => [f, 0]));
  const P = cfg.players.map(name => ({ name, marks: blankMarks(), score: 0, legs: 0, darts: 0, hits: 0, legDarts: 0, legHits: 0 }));
  let starter = cfg.first % n, cur = starter, leg = 0, winner = null, last = null, used = 0;
  let turn = [];
  const legLog = [];
  for (const raw of throws || []) {
    const d = typeof raw === "number" ? unpack(raw) : raw;
    if (winner != null || !valid(d)) break;
    used++;
    const p = P[cur];
    p.darts++; p.legDarts++;
    const t = { d, v: 0, marks: 0 };
    turn.push(t);
    if (d.m && CRICKET.includes(d.n)) {
      const hits = d.n === 25 ? Math.min(2, d.m) : d.m;
      const before = p.marks[d.n];
      const closing = Math.min(hits, 3 - before);
      p.marks[d.n] = Math.min(3, before + hits);
      const extra = hits - closing;
      const open = P.some((q, i) => i !== cur && q.marks[d.n] < 3);
      const pts = extra > 0 && open ? extra * (d.n === 25 ? 25 : d.n) : 0;
      p.score += pts;
      const counted = closing + (pts ? extra : 0);
      p.hits += counted; p.legHits += counted;
      t.v = pts; t.marks = counted;
    }
    const allClosed = CRICKET.every(f => p.marks[f] >= 3);
    if (allClosed && P.every((q, i) => i === cur || p.score >= q.score)) {
      p.legs++;
      legLog.push({ winner: cur, darts: p.legDarts, score: p.score, mpr: mpr(p.legHits, p.legDarts) });
      const done = p.legs >= need;
      last = { type: done ? "match" : "leg", player: cur, at: used, darts: p.legDarts, score: p.score, mpr: mpr(p.legHits, p.legDarts) };
      turn = [];
      if (done) { winner = cur; break; }
      leg++; starter = (starter + 1) % n; cur = starter;
      for (const q of P) { q.marks = blankMarks(); q.score = 0; q.legDarts = 0; q.legHits = 0; }
      continue;
    }
    if (turn.length === 3) {
      last = { type: "turn", player: cur, at: used, darts: turn.map(x => x.d), marks: turn.reduce((s, x) => s + x.marks, 0) };
      turn = []; cur = (cur + 1) % n;
    }
  }
  return { kind: "cricket", cfg, players: P, cur, turn, leg, starter, winner, legLog, last, used, need };
}

/** Feld für alle zu (zählt nicht mehr)? */
export const deadField = (state, f) => state.players.every(p => p.marks[f] >= 3);

/** Stand für ein Spiel – je nach Modus */
export const play = (cfg, throws) => (config(cfg).mode === "cricket" ? cricket : x01)(cfg, throws);

/** Treffer-Zeichen auf der Cricket-Tafel */
export const markText = k => ["", "/", "✕", "ⓧ"][Math.max(0, Math.min(3, k))];

/** Marks per Round (Cricket-Schnitt, Treffer je 3 Darts) */
export function mpr(hits, darts) { return darts ? Math.round(hits / darts * 300) / 100 : 0; }

// ---------------------------------------------------------------------
// Ergebnis eines beendeten Spiels (für die Statistik je Spieler)
// ---------------------------------------------------------------------
export function results(state) {
  return state.players.map((p, i) => state.kind === "cricket"
    ? { name: p.name, won: state.winner === i, legs: p.legs, darts: p.darts, hits: p.hits, mpr: mpr(p.hits, p.darts) }
    : { name: p.name, won: state.winner === i, legs: p.legs, darts: p.darts, points: p.points, avg: average(p.points, p.darts),
        bestCheckout: p.bestCheckout, n180: p.n180, high: p.high });
}
