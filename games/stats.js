// =====================================================================
// Statistik für die Brettspiele – Erfassung (ohne Oberfläche).
// Jedes Spiel legt in G.st einen Speicher an und füllt ihn nach jeder Aktion
// aus den Ereignissen (G.fx). Der Speicher ist reines JSON und wird mit dem
// Spielstand gesichert.
//   c  – Zähler je Spieler:          c[p][schlüssel] = Zahl
//   m  – Wer-an-wen-Tabellen:        m[name][von][an] = Zahl
//   h  – Häufigkeiten:               h[name][schlüssel] = Zahl
//   tl – Verlauf:                    { x: [Runde/Zug …], y: [[Wert je Spieler] …] }
//   top – Rekorde:                   top[name] = { v, … }
//   x  – Sonstiges je Spiel
// =====================================================================
export const STATS_V = 1;
const MAX_POINTS = 240;

export function blank(n) {
  return { v: STATS_V, c: Array.from({ length: n }, () => ({})), m: {}, h: {}, tl: { x: [], y: [] }, top: {}, x: {} };
}
/** Speicher anlegen bzw. prüfen (alte Spielstände ohne Statistik bekommen einen leeren) */
export function ensure(G) {
  const n = G.players.length;
  if (!G.st || G.st.v !== STATS_V || !Array.isArray(G.st.c) || G.st.c.length !== n) G.st = blank(n);
  return G.st;
}
export function add(S, p, k, n = 1) {
  if (p == null || !S.c[p] || !n || !Number.isFinite(n)) return;
  S.c[p][k] = Math.round(((S.c[p][k] || 0) + n) * 100) / 100;
}
export function flow(S, k, from, to, n = 1) {
  if (from == null || to == null || from === to || !n || !S.c[from] || !S.c[to]) return;
  const M = S.m[k] || (S.m[k] = S.c.map(() => S.c.map(() => 0)));
  M[from][to] += n;
}
export function hist(S, k, key, n = 1) {
  if (!n) return;
  const H = S.h[k] || (S.h[k] = {});
  H[key] = (H[key] || 0) + n;
}
/** Rekord merken, wenn größer als der bisherige */
export function best(S, k, v, info) {
  const b = S.top[k];
  if (!b || v > b.v) S.top[k] = { v, ...info };
}
/** Punkt im Verlauf (x = Runde oder Zug, vals = Wert je Spieler); bei vielen Punkten wird ausgedünnt */
export function point(S, x, vals) {
  const T = S.tl;
  if (T.x.length && T.x[T.x.length - 1] === x) { T.y[T.y.length - 1] = vals.map(v => Math.round(v)); return; }
  T.x.push(x); T.y.push(vals.map(v => Math.round(v)));
  if (T.x.length > MAX_POINTS) {
    const keep = (_, i) => i % 2 === 0 || i === T.x.length - 1;
    T.x = T.x.filter(keep); T.y = T.y.filter(keep);
  }
}
export const sumRes = o => Object.values(o || {}).reduce((s, v) => s + (+v || 0), 0);

/** Für die Anzeige: Spielerliste und Statistik eines Spiels (laufend oder beendet) */
export function snapshot(G, extra = {}) {
  return {
    t: Date.now(),
    players: G.players.map(P => ({ name: P.name, color: P.color, bot: !!P.bot })),
    stats: JSON.parse(JSON.stringify(G.st || blank(G.players.length))),
    ...extra
  };
}
/** Liste der letzten Partien pflegen (höchstens n, neueste zuerst) */
export function pushHistory(list, entry, n = 5) {
  const out = [entry, ...(Array.isArray(list) ? list : []).filter(e => e && e.t !== entry.t)];
  return out.slice(0, n);
}
/** Zwei Listen beim Abgleich zusammenführen */
export function mergeHistory(a, b, n = 5) {
  const seen = new Set(), out = [];
  for (const e of [...(a || []), ...(b || [])].sort((x, y) => (y.t || 0) - (x.t || 0))) if (e && !seen.has(e.t)) { seen.add(e.t); out.push(e); }
  return out.slice(0, n);
}
