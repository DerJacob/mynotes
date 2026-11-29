// =====================================================================
// Denkspiele – Rätsel-Definitionen und Löser (ohne Oberfläche, auch in Node testbar)
//
//   kind "cross": Übersetz-Rätsel (Boot über den Fluss oder Brücke mit Lampe).
//     Zustand { pos: [0|1 je Figur], side: 0|1 (Boot bzw. Lampe), spent (Minuten) }
//   kind "jugs":  Umfüll-Rätsel mit Krügen. Zustand { w: [Liter je Krug] }
// =====================================================================

/** Reihenfolge im Katalog und für „Nächstes Rätsel“ */
export const PUZZLE_ORDER = ["wolf", "ritter", "paare", "familie", "bruecke", "kruege"];

const has = (set, ...ids) => ids.every(i => set.has(i));
const any = (set, ids) => ids.find(i => set.has(i));

export const PUZZLES = {
  // -------------------------------------------------------------------
  wolf: {
    title: "Wolf, Schaf & Kohl", emoji: "🐺",
    desc: "Der Klassiker: Ein Bauer muss Wolf, Schaf und Kohlkopf über den Fluss bringen – ohne dass jemand gefressen wird.",
    levels: [{
      id: "main", kind: "cross", theme: "river", cap: 2,
      story: "Ein Bauer kommt mit einem Wolf, einem Schaf und einem Kohlkopf an einen Fluss. Sein Ruderboot ist klein: Außer ihm passt nur eine Sache hinein.",
      rules: [
        "Nur der Bauer kann rudern.",
        "Im Boot ist Platz für den Bauern und eine weitere Sache.",
        "Wolf und Schaf ohne den Bauern: Der Wolf frisst das Schaf.",
        "Schaf und Kohl ohne den Bauern: Das Schaf frisst den Kohl."
      ],
      noRower: "Nur der Bauer kann rudern – er muss mit ins Boot.",
      items: [
        { id: "bauer", name: "Bauer", art: "farmer", row: true },
        { id: "wolf", name: "Wolf", art: "wolf" },
        { id: "schaf", name: "Schaf", art: "sheep" },
        { id: "kohl", name: "Kohl", art: "cabbage" }
      ],
      check(s) {
        if (s.has("bauer")) return null;
        if (has(s, "wolf", "schaf")) return { by: "wolf", victim: "schaf", text: "Der Wolf hat das Schaf gefressen!" };
        if (has(s, "schaf", "kohl")) return { by: "schaf", victim: "kohl", text: "Das Schaf hat den Kohl gefressen!" };
        return null;
      }
    }]
  },
  // -------------------------------------------------------------------
  ritter: {
    title: "Ritter & Räuber", emoji: "⚔️",
    desc: "Drei Ritter und drei Räuber wollen über den Fluss. Sind die Räuber irgendwo in der Überzahl, wird es gefährlich.",
    levels: [{
      id: "main", kind: "cross", theme: "river", cap: 2,
      story: "Drei Ritter und drei Räuber stehen am Ufer. Es gibt nur ein Boot, in das zwei Leute passen – rudern können alle.",
      rules: [
        "Ins Boot passen höchstens zwei, mindestens einer muss rudern.",
        "Sind an einem Ufer mehr Räuber als Ritter, überfallen sie die Ritter.",
        "Ein Ufer ganz ohne Ritter ist sicher – dann gibt es niemanden zu überfallen."
      ],
      items: [
        { id: "k1", name: "Ritter", art: "knight", row: true, tint: 0 },
        { id: "k2", name: "Ritter", art: "knight", row: true, tint: 1 },
        { id: "k3", name: "Ritter", art: "knight", row: true, tint: 2 },
        { id: "r1", name: "Räuber", art: "robber", row: true, tint: 0 },
        { id: "r2", name: "Räuber", art: "robber", row: true, tint: 1 },
        { id: "r3", name: "Räuber", art: "robber", row: true, tint: 2 }
      ],
      check(s) {
        const k = ["k1", "k2", "k3"].filter(i => s.has(i)), r = ["r1", "r2", "r3"].filter(i => s.has(i));
        if (k.length && r.length > k.length) return { by: r[0], victim: k[0], text: "Die Räuber sind in der Überzahl und überfallen die Ritter!" };
        return null;
      }
    }]
  },
  // -------------------------------------------------------------------
  paare: {
    title: "Drei Paare", emoji: "💑",
    desc: "Drei eifersüchtige Paare und ein kleines Boot: Niemand darf ohne den eigenen Partner bei einem fremden Mann sein.",
    levels: [{
      id: "main", kind: "cross", theme: "river", cap: 2,
      story: "Drei Paare machen einen Ausflug und müssen über einen Fluss. Das Boot trägt höchstens zwei Personen. Die Männer sind sehr eifersüchtig …",
      rules: [
        "Ins Boot passen höchstens zwei, rudern können alle.",
        "Keine Frau darf bei einem fremden Mann sein, wenn ihr eigener Mann nicht dabei ist – nicht am Ufer und nicht im Boot.",
        "Die Paare erkennst du an der Farbe."
      ],
      items: [
        { id: "m1", name: "Anton", art: "man", row: true, tint: 0 },
        { id: "f1", name: "Anna", art: "woman", row: true, tint: 0 },
        { id: "m2", name: "Bernd", art: "man", row: true, tint: 1 },
        { id: "f2", name: "Berta", art: "woman", row: true, tint: 1 },
        { id: "m3", name: "Carl", art: "man", row: true, tint: 2 },
        { id: "f3", name: "Clara", art: "woman", row: true, tint: 2 }
      ],
      check(s) {
        const names = { m1: "Anton", m2: "Bernd", m3: "Carl", f1: "Anna", f2: "Berta", f3: "Clara" };
        for (const n of [1, 2, 3]) {
          if (!s.has("f" + n) || s.has("m" + n)) continue;
          const other = [1, 2, 3].find(k => k !== n && s.has("m" + k));
          if (other) return { by: "m" + other, victim: "f" + n, text: names["f" + n] + " ist ohne " + names["m" + n] + " bei " + names["m" + other] + " – " + names["m" + n] + " wird eifersüchtig!" };
        }
        return null;
      },
      boatCheck: true
    }]
  },
  // -------------------------------------------------------------------
  familie: {
    title: "Familie am Fluss", emoji: "🛶",
    desc: "Vater, Mutter, zwei Söhne, zwei Töchter, ein Polizist und ein Dieb – und ein Floß. Das schwerste der Flussrätsel.",
    levels: [{
      id: "main", kind: "cross", theme: "river", cap: 2, raft: true,
      story: "Eine Familie, ein Polizist und ein Dieb müssen mit einem Floß über den Fluss. Das Floß trägt zwei Personen, und nicht jeder kann es steuern.",
      rules: [
        "Aufs Floß passen zwei. Steuern können nur Vater, Mutter und Polizist.",
        "Der Vater schimpft mit den Töchtern, wenn die Mutter nicht dabei ist.",
        "Die Mutter schimpft mit den Söhnen, wenn der Vater nicht dabei ist.",
        "Der Dieb bestiehlt jedes Familienmitglied, wenn der Polizist nicht dabei ist.",
        "Das gilt an beiden Ufern und auf dem Floß."
      ],
      noRower: "Steuern können nur Vater, Mutter und der Polizist.",
      items: [
        { id: "vater", name: "Vater", art: "father", row: true },
        { id: "mutter", name: "Mutter", art: "mother", row: true },
        { id: "s1", name: "Sohn", art: "son", tint: 0 },
        { id: "s2", name: "Sohn", art: "son", tint: 1 },
        { id: "t1", name: "Tochter", art: "daughter", tint: 0 },
        { id: "t2", name: "Tochter", art: "daughter", tint: 1 },
        { id: "polizist", name: "Polizist", art: "police", row: true },
        { id: "dieb", name: "Dieb", art: "thief" }
      ],
      check(s) {
        const fam = ["vater", "mutter", "s1", "s2", "t1", "t2"];
        if (s.has("dieb") && !s.has("polizist")) { const v = any(s, fam); if (v) return { by: "dieb", victim: v, text: "Ohne den Polizisten bestiehlt der Dieb die Familie!" }; }
        if (s.has("vater") && !s.has("mutter")) { const v = any(s, ["t1", "t2"]); if (v) return { by: "vater", victim: v, text: "Ohne die Mutter schimpft der Vater mit den Töchtern!" }; }
        if (s.has("mutter") && !s.has("vater")) { const v = any(s, ["s1", "s2"]); if (v) return { by: "mutter", victim: v, text: "Ohne den Vater schimpft die Mutter mit den Söhnen!" }; }
        return null;
      },
      boatCheck: true
    }]
  },
  // -------------------------------------------------------------------
  bruecke: {
    title: "Die Brücke bei Nacht", emoji: "🔦",
    desc: "Eine wacklige Hängebrücke, eine Lampe mit wenig Licht und Leute, die verschieden schnell gehen. Reicht die Zeit?",
    levels: [
      {
        id: "1", name: "17 Minuten", kind: "cross", theme: "bridge", cap: 2, limit: 17, unit: "min",
        story: "Vier Freunde müssen nachts über eine Hängebrücke. Sie haben eine Lampe, deren Batterie noch genau 17 Minuten hält.",
        rules: [
          "Die Brücke trägt höchstens zwei Leute gleichzeitig.",
          "Ohne Lampe geht niemand – sie muss jedes Mal mit über die Brücke.",
          "Zu zweit gehen beide im Tempo des Langsameren.",
          "Nach 17 Minuten geht die Lampe aus."
        ],
        items: [
          { id: "a", name: "Lena", art: "walker", time: 1, row: true, tint: 0 },
          { id: "b", name: "Tom", art: "walker", time: 2, row: true, tint: 1 },
          { id: "c", name: "Mama", art: "walker", time: 5, row: true, tint: 2 },
          { id: "d", name: "Opa", art: "walker", time: 10, row: true, tint: 3, old: true }
        ]
      },
      {
        id: "2", name: "30 Minuten, fünf Leute", kind: "cross", theme: "bridge", cap: 2, limit: 30, unit: "min",
        story: "Jetzt sind es fünf: Die Lampe hält noch 30 Minuten – und Oma ist auch dabei.",
        rules: [
          "Die Brücke trägt höchstens zwei Leute gleichzeitig.",
          "Ohne Lampe geht niemand – sie muss jedes Mal mit über die Brücke.",
          "Zu zweit gehen beide im Tempo des Langsameren.",
          "Nach 30 Minuten geht die Lampe aus."
        ],
        items: [
          { id: "a", name: "Lena", art: "walker", time: 1, row: true, tint: 0 },
          { id: "b", name: "Tom", art: "walker", time: 3, row: true, tint: 1 },
          { id: "c", name: "Mama", art: "walker", time: 6, row: true, tint: 2 },
          { id: "d", name: "Papa", art: "walker", time: 8, row: true, tint: 4 },
          { id: "e", name: "Oma", art: "walker", time: 12, row: true, tint: 3, old: true }
        ]
      }
    ]
  },
  // -------------------------------------------------------------------
  kruege: {
    title: "Wasserkrüge", emoji: "🏺",
    desc: "Krüge ohne Skala, aber eine genaue Menge Wasser abmessen: Füllen, ausgießen und umfüllen, bis es passt.",
    levels: [
      {
        id: "1", name: "4 Liter", kind: "jugs", caps: [3, 5], start: [0, 0], tap: true, goal: { any: 4 },
        story: "Du hast einen 3-Liter-Krug und einen 5-Liter-Krug – beide ohne Markierungen. Am Brunnen gibt es so viel Wasser, wie du willst.",
        rules: ["Füllen: einen Krug am Brunnen randvoll machen.", "Ausgießen: einen Krug ganz leeren.", "Umfüllen: von einem Krug in den anderen, bis der eine leer oder der andere voll ist."],
        target: "Miss genau 4 Liter ab."
      },
      {
        id: "2", name: "Gerecht teilen", kind: "jugs", caps: [8, 5, 3], start: [8, 0, 0], tap: false, goal: { exact: [4, 4, 0] },
        story: "Ein 8-Liter-Krug ist voll mit Saft. Zwei Freunde wollen ihn gerecht teilen – aber es gibt nur noch einen leeren 5-Liter- und einen leeren 3-Liter-Krug.",
        rules: ["Kein Brunnen, nichts wird weggeschüttet: Du kannst nur umfüllen.", "Umfüllen: von einem Krug in den anderen, bis der eine leer oder der andere voll ist."],
        target: "Teile so, dass im 8- und im 5-Liter-Krug je 4 Liter sind."
      },
      {
        id: "3", name: "6 Liter", kind: "jugs", caps: [4, 9], start: [0, 0], tap: true, goal: { any: 6 },
        story: "Diesmal hast du einen 4-Liter-Krug und einen 9-Liter-Krug.",
        rules: ["Füllen: einen Krug am Brunnen randvoll machen.", "Ausgießen: einen Krug ganz leeren.", "Umfüllen: von einem Krug in den anderen, bis der eine leer oder der andere voll ist."],
        target: "Miss genau 6 Liter ab."
      },
      {
        id: "4", name: "Drei Krüge", kind: "jugs", caps: [10, 7, 3], start: [10, 0, 0], tap: false, goal: { exact: [5, 5, 0] },
        story: "10 Liter Wasser im großen Krug, dazu ein leerer 7-Liter- und ein leerer 3-Liter-Krug.",
        rules: ["Nur umfüllen – kein Brunnen, nichts wird weggeschüttet.", "Umfüllen: von einem Krug in den anderen, bis der eine leer oder der andere voll ist."],
        target: "Teile so, dass im 10- und im 7-Liter-Krug je 5 Liter sind."
      }
    ]
  }
};

export function levelOf(pid, lid) {
  const P = PUZZLES[pid];
  return P.levels.find(l => l.id === lid) || P.levels[0];
}

// =====================================================================
// Übersetz-Rätsel
// =====================================================================
export const crossStart = L => ({ pos: L.items.map(() => 0), side: 0, spent: 0 });
export const crossDone = (L, st) => st.pos.every(p => p === 1);
const crossKey = st => st.side + ":" + st.pos.join("");
const setOf = (L, idx) => new Set(idx.map(i => L.items[i].id));
/** Figuren an einem Ufer */
export const bankIdx = (L, st, side) => L.items.map((_, i) => i).filter(i => st.pos[i] === side);
/** Kosten einer Fahrt: 1 je Fahrt, auf der Brücke das Tempo des Langsamsten */
export const crossCost = (L, group) => L.theme === "bridge" ? Math.max(...group.map(i => L.items[i].time)) : 1;

/** Fehler vor der Abfahrt (Text) oder null */
export function crossCanGo(L, st, group) {
  if (!group.length) return L.theme === "bridge" ? "Wähle aus, wer mit der Lampe über die Brücke geht." : "Das Boot fährt nicht von allein – jemand muss mit hinein.";
  if (group.length > L.cap) return "Es passen nur " + L.cap + " hinein.";
  if (group.some(i => st.pos[i] !== st.side)) return "Es können nur die mit, die beim " + (L.theme === "bridge" ? "Licht" : "Boot") + " stehen.";
  if (!group.some(i => L.items[i].row)) return L.noRower || "Jemand muss rudern.";
  return null;
}
/** Fahrt ausführen: neuer Zustand und ggf. Regelverstoß { where: "boat"|0|1, by, victim, text } */
export function crossApply(L, st, group) {
  const n = { pos: st.pos.slice(), side: 1 - st.side, spent: st.spent + crossCost(L, group) };
  for (const i of group) n.pos[i] = n.side;
  let bad = null;
  if (L.check) {
    if (L.boatCheck) { const v = L.check(setOf(L, group)); if (v) bad = { ...v, where: "boat" }; }
    if (!bad) for (const side of [st.side, n.side]) { const v = L.check(setOf(L, bankIdx(L, n, side))); if (v) { bad = { ...v, where: side }; break; } }
  }
  if (!bad && L.limit && n.spent > L.limit) bad = { where: "time", text: "Die Lampe ist ausgegangen – " + n.spent + " Minuten sind zu viel!" };
  return { st: n, bad };
}
/** alle erlaubten Gruppen ab einem Zustand */
function crossGroups(L, st) {
  const here = bankIdx(L, st, st.side), out = [];
  const rec = (start, cur) => {
    if (cur.length) out.push(cur.slice());
    if (cur.length === L.cap) return;
    for (let k = start; k < here.length; k++) { cur.push(here[k]); rec(k + 1, cur); cur.pop(); }
  };
  rec(0, []);
  return out.filter(g => !crossCanGo(L, st, g));
}
/** Beste Lösung ab Zustand st: { moves: [Gruppen], cost } oder null. Brücke: nach Zeit, sonst nach Fahrten. */
export function crossSolve(L, st0) {
  const start = { pos: st0.pos.slice(), side: st0.side, spent: 0 };
  const dist = new Map([[crossKey(start), 0]]), prev = new Map();
  const open = [{ st: start, d: 0 }];
  while (open.length) {
    let bi = 0;
    for (let k = 1; k < open.length; k++) if (open[k].d < open[bi].d) bi = k;
    const { st, d } = open.splice(bi, 1)[0];
    const key = crossKey(st);
    if (d > dist.get(key)) continue;
    if (crossDone(L, st)) {
      const moves = [];
      let k = key;
      while (prev.has(k)) { const p = prev.get(k); moves.unshift(p.g); k = p.from; }
      return { moves, cost: d };
    }
    for (const g of crossGroups(L, st)) {
      const { st: n, bad } = crossApply(L, st, g);
      if (bad && bad.where !== "time") continue;
      const nd = d + crossCost(L, g), nk = crossKey(n);
      if (!dist.has(nk) || nd < dist.get(nk)) { dist.set(nk, nd); prev.set(nk, { from: key, g }); open.push({ st: n, d: nd }); }
    }
  }
  return null;
}

// =====================================================================
// Krüge
// =====================================================================
export const jugStart = L => ({ w: L.start.slice() });
export function jugDone(L, st) {
  if (L.goal.any != null) return st.w.includes(L.goal.any);
  return L.goal.exact.every((v, i) => st.w[i] === v);
}
/** Zug { t: "fill"|"empty"|"pour", i, j } – liefert neuen Zustand oder Fehlertext */
export function jugApply(L, st, m) {
  const w = st.w.slice();
  if (m.t === "fill") { if (!L.tap) return "Hier gibt es keinen Brunnen."; if (w[m.i] === L.caps[m.i]) return "Der Krug ist schon voll."; w[m.i] = L.caps[m.i]; }
  else if (m.t === "empty") { if (!L.tap) return "Hier wird nichts weggeschüttet."; if (!w[m.i]) return "Der Krug ist schon leer."; w[m.i] = 0; }
  else if (m.t === "pour") {
    if (m.i === m.j) return "Wähle einen anderen Krug.";
    if (!w[m.i]) return "Der Krug ist leer.";
    if (w[m.j] === L.caps[m.j]) return "Der andere Krug ist schon voll.";
    const a = Math.min(w[m.i], L.caps[m.j] - w[m.j]);
    w[m.i] -= a; w[m.j] += a;
  } else return "Unbekannter Zug";
  return { w };
}
export function jugSolve(L, st0) {
  const key = st => st.w.join(",");
  const seen = new Map([[key(st0), null]]);
  const q = [st0];
  const moves = [];
  for (let i = 0; i < L.caps.length; i++) {
    if (L.tap) { moves.push({ t: "fill", i }); moves.push({ t: "empty", i }); }
    for (let j = 0; j < L.caps.length; j++) if (i !== j) moves.push({ t: "pour", i, j });
  }
  while (q.length) {
    const st = q.shift();
    if (jugDone(L, st)) {
      const out = [];
      let k = key(st);
      while (seen.get(k)) { const p = seen.get(k); out.unshift(p.m); k = p.from; }
      return { moves: out, cost: out.length };
    }
    for (const m of moves) {
      const n = jugApply(L, st, m);
      if (typeof n === "string") continue;
      const k = key(n);
      if (!seen.has(k)) { seen.set(k, { from: key(st), m }); q.push(n); }
    }
  }
  return null;
}

/** Bestwert eines Levels (Fahrten, Minuten oder Züge) */
const bestCache = new Map();
export function optimum(pid, lid) {
  const k = pid + "/" + lid;
  if (!bestCache.has(k)) {
    const L = levelOf(pid, lid);
    const s = L.kind === "jugs" ? jugSolve(L, jugStart(L)) : crossSolve(L, crossStart(L));
    bestCache.set(k, s ? s.cost : null);
  }
  return bestCache.get(k);
}
/** Sterne: 3 = Bestlösung ohne Hilfe, 2 = Bestlösung mit Tipp oder knapp daneben, 1 = gelöst */
export function starsFor(pid, lid, score, helped) {
  const best = optimum(pid, lid);
  if (score <= best && !helped) return 3;
  if (score <= best || score <= best + (levelOf(pid, lid).limit ? 0 : 2)) return 2;
  return 1;
}
