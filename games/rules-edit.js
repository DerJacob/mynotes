// =====================================================================
// Bausteine für die Regel-Editoren aller Spiele.
// Jedes Feld zeigt rechts einen Schalter:
//   👥     = gilt für alle
//   👤 🤖  = Menschen und Bots bekommen getrennte Werte
// Im laufenden Spiel sind Startregeln gesperrt (🔒).
// =====================================================================
import { getPath, setPath, matches } from "./rules-split.js?v=1";

const clone = o => o == null ? o : JSON.parse(JSON.stringify(o));

/**
 * opts: { draft (Regeln, wird verändert), bot (Abweichungen für Bots { Pfad: Wert }, wird verändert),
 *         split: [Pfade, die getrennt werden dürfen], locked: [Pfade, die gesperrt sind], onChange }
 */
export function ruleKit(h, opts) {
  const { draft, bot, split = [], locked = [] } = opts;
  const canSplit = p => !!bot && matches(split, p);
  const isLocked = p => matches(locked, p);
  const changed = () => { if (opts.onChange) opts.onChange(); };
  /** input(get, set, disabled) → Element */
  function field(path, label, hint, input, check) {
    const box = h("div", { class: "rk-f" + (check ? " chk" : "") });
    const draw = () => {
      box.textContent = "";
      const sp = canSplit(path) && Object.prototype.hasOwnProperty.call(bot, path), lock = isLocked(path);
      box.classList.toggle("split", sp);
      const lab = h("span", { class: "rk-l" }, label,
        hint ? h("small", null, hint) : null,
        lock ? h("small", { class: "rk-lock" }, "🔒 nur beim Spielstart") : null);
      const tog = canSplit(path) && !lock ? h("button", {
        class: "rk-sp" + (sp ? " on" : ""), type: "button", "aria-pressed": String(sp),
        title: sp ? "Menschen und Bots getrennt – antippen: wieder für alle gleich" : "Gilt für alle – antippen, um Menschen und Bots getrennt einzustellen",
        onclick: () => { if (sp) delete bot[path]; else bot[path] = clone(getPath(draft, path)); draw(); changed(); }
      }, sp ? "👤 🤖" : "👥") : h("span", { class: "rk-sp none" });
      const getH = () => getPath(draft, path), setH = v => { setPath(draft, path, v); changed(); };
      if (!sp) {
        box.append(check ? h("label", { class: "rk-row" }, input(getH, setH, lock), lab) : h("label", { class: "rk-row" }, lab, input(getH, setH, lock)), tog);
      } else {
        box.append(h("div", { class: "rk-row" }, lab), tog,
          h("div", { class: "rk-two" },
            h("label", { class: "rk-side" }, h("span", null, "👤 Menschen"), input(getH, setH, lock)),
            h("label", { class: "rk-side bot" }, h("span", null, "🤖 Bots"), input(() => bot[path], v => { bot[path] = v; changed(); }, lock))));
      }
    };
    draw();
    box.redraw = draw;
    return box;
  }
  const numInput = (min, max) => (get, set, dis) => h("input", {
    class: "is-input is-num", type: "number", min: String(min), max: String(max), value: String(get()), disabled: dis,
    onchange: e => { const v = Math.max(min, Math.min(max, Math.round(+e.target.value || 0))); e.target.value = v; set(v); }
  });
  return {
    field,
    num: (label, path, min, max, hint) => field(path, label, hint, numInput(min, max)),
    chk: (label, path, hint) => field(path, label, hint, (get, set, dis) => h("input", { type: "checkbox", class: "rk-cb", checked: !!get(), disabled: dis, onchange: e => set(e.target.checked) }), true),
    sel: (label, path, options, hint) => field(path, label, hint, (get, set, dis) => h("select", { class: "is-input", disabled: dis, onchange: e => set(e.target.value) },
      options.map(([v, t]) => h("option", { value: v, selected: String(get()) === String(v) }, t)))),
    /** eigenes Eingabefeld: render(get, set, disabled) → Element */
    custom: (label, path, render, hint) => field(path, label, hint, render),
    sec: (title, ...kids) => h("section", { class: "is-card is-rsec" }, h("h3", { class: "is-card-h" }, title), h("div", { class: "is-fields" }, ...kids)),
    isLocked, canSplit
  };
}
/** kurze Erklärung oben im Editor */
export function splitNote(h, inGame) {
  return h("div", { class: "rk-note" },
    h("b", null, "👥 / 👤 🤖 "),
    "Tippe bei einer Regel auf 👥, um Menschen und Bots getrennt einzustellen – so gilt eine Hausregel nur für Bots oder nur für Menschen.",
    inGame ? " Mit 🔒 markierte Regeln wirken nur beim Spielstart." : "");
}
/** Schlagwort für die Übersicht */
export function botTag(bot) {
  const n = Object.keys(bot || {}).length;
  return n ? "🤖 " + n + (n === 1 ? " Regel für Bots anders" : " Regeln für Bots anders") : null;
}
/** gleiche Werte entfernen (nur echte Abweichungen speichern) */
export function tidyBot(draft, bot) {
  const out = {};
  for (const [p, v] of Object.entries(bot || {})) if (JSON.stringify(v) !== JSON.stringify(getPath(draft, p))) out[p] = clone(v);
  return out;
}
