// =====================================================================
// Regeln getrennt für Menschen und Bots – reine Hilfsfunktionen (ohne Oberfläche, auch in Node nutzbar)
//
//   G.rules    Regeln für alle (bzw. für Menschen, wenn es Bot-Abweichungen gibt)
//   G.botOver  Abweichungen für Bots: { Pfad: Wert }, z. B. { "salary": 100, "costs.city": { … } } – oder null
//   G.botRules G.rules mit den Abweichungen (fertig berechnet) – oder null
// =====================================================================
const clone = o => o == null ? o : JSON.parse(JSON.stringify(o));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export function getPath(o, path) {
  return path.split(".").reduce((a, k) => (a == null ? a : a[k]), o);
}
export function setPath(o, path, v) {
  const ks = path.split(".");
  let a = o;
  for (let i = 0; i < ks.length - 1; i++) {
    if (a[ks[i]] == null || typeof a[ks[i]] !== "object") a[ks[i]] = {};
    a = a[ks[i]];
  }
  a[ks[ks.length - 1]] = v;
}
/** passt ein Pfad zu einer Liste von Präfixen? ("costs" passt zu "costs.city") */
export const matches = (list, path) => list.some(l => path === l || path.startsWith(l + "."));

/** Bot-Regeln: Grundregeln mit den Abweichungen */
export function applyBot(rules, bot) {
  const r = clone(rules);
  for (const [p, v] of Object.entries(bot || {})) setPath(r, p, clone(v));
  return r;
}
/** Abweichungen aufräumen: nur erlaubte Pfade und nur echte Unterschiede (nach dem Normalisieren) */
export function cleanBot(rules, bot, split, normalize) {
  const out = {};
  if (!bot) return out;
  const nr = normalize(clone(rules)), nb = normalize(applyBot(rules, bot));
  for (const p of Object.keys(bot)) {
    if (!matches(split, p)) continue;
    const v = getPath(nb, p);
    if (v !== undefined && !same(v, getPath(nr, p))) out[p] = clone(v);
  }
  return out;
}
/** Bot-Regeln im Spielstand setzen */
export function setBotRules(G, bot, split, normalize) {
  const b = cleanBot(G.rules, bot, split, normalize);
  G.botOver = Object.keys(b).length ? b : null;
  G.botRules = G.botOver ? normalize(applyBot(G.rules, G.botOver)) : null;
}
/** Regeln, die für Spieler p gelten */
export function rulesFor(G, p) {
  return p != null && G.botRules && G.players[p] && G.players[p].bot ? G.botRules : G.rules;
}
/**
 * Regeln im laufenden Spiel ändern. Startregeln (locked) bleiben, wie sie waren.
 * Liefert die Liste der geänderten Pfade (für den Verlauf).
 */
export function changeRules(G, rules, bot, { split, locked, normalize }) {
  const before = { r: clone(G.rules), b: clone(G.botOver || {}) };
  const r = clone(rules);
  for (const p of locked) setPath(r, p, clone(getPath(G.rules, p)));
  const b = {};
  for (const [p, v] of Object.entries(bot || {})) if (!matches(locked, p)) b[p] = v;
  for (const [p, v] of Object.entries(G.botOver || {})) if (matches(locked, p)) b[p] = v;
  G.rules = normalize(r);
  setBotRules(G, b, split, normalize);
  // geänderte Pfade (oberste Ebene bzw. Bot-Pfade)
  const changed = new Set();
  for (const k of new Set([...Object.keys(before.r), ...Object.keys(G.rules)])) if (!same(before.r[k], G.rules[k])) changed.add(k);
  for (const k of new Set([...Object.keys(before.b), ...Object.keys(G.botOver || {})])) if (!same(before.b[k], (G.botOver || {})[k])) changed.add(k);
  return [...changed];
}
/** gespeicherte Bot-Abweichungen beim Laden prüfen */
export function reviveBot(G, split, normalize) {
  if (G.botOver) setBotRules(G, G.botOver, split, normalize);
  else { G.botOver = null; G.botRules = null; }
}
