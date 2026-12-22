// =====================================================================
// Bar & Spieleabend – gemeinsame Bausteine für Dart, Kicker & Co., Punkteblock und Würfelblock.
// Nur Oberfläche, keine Spielregeln. Stile: games.css (Abschnitt „Bar & Spieleabend“, Präfix bar-).
// =====================================================================

const NF = new Intl.NumberFormat("de-DE");
const NF1 = new Intl.NumberFormat("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const NF2 = new Intl.NumberFormat("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const fmt = n => NF.format(n);
export const fmt1 = n => NF1.format(n);
export const fmt2 = n => NF2.format(n);
export const plural = (n, one, many) => fmt(n) + " " + (n === 1 ? one : many);

/** Farben der Spieler (wie im Entwurf), gut lesbar auf hell und dunkel */
export const COLORS = ["#f4b400", "#8ab4f8", "#81c995", "#f28b82", "#c58af9", "#fcad70", "#78d9ec", "#ff8bcb"];

/** Datum kurz: „22.12. 21:14“, im Vorjahr mit Jahr */
export function when(t) {
  if (!t) return "";
  const d = new Date(t), now = new Date();
  const two = n => String(n).padStart(2, "0");
  const day = two(d.getDate()) + "." + two(d.getMonth() + 1) + "." + (d.getFullYear() !== now.getFullYear() ? d.getFullYear() : "");
  return day + " " + two(d.getHours()) + ":" + two(d.getMinutes());
}

/** Namen säubern: getrimmt, höchstens 24 Zeichen, ohne doppelte (dann „Mia 2“) */
export function cleanNames(list, fallback = "Spieler") {
  const out = [], seen = new Set();
  (list || []).forEach((raw, i) => {
    let n = String(raw == null ? "" : raw).replace(/\s+/g, " ").trim().slice(0, 24) || fallback + " " + (i + 1);
    let base = n, k = 2;
    while (seen.has(n.toLowerCase())) n = base.slice(0, 21) + " " + k++;
    seen.add(n.toLowerCase());
    out.push(n);
  });
  return out;
}
export const key = name => String(name || "").trim().toLowerCase();

// ---------------------------------------------------------------------
// Höhe: Spielansichten füllen den Platz bis unten, ohne dass die Seite scrollt
// ---------------------------------------------------------------------
export function fitHeight(el, { min = 420, max = 1000, gap = 12 } = {}) {
  let raf = 0;
  const update = () => {
    raf = 0;
    if (!el.isConnected) return;
    const sc = el.closest(".main-scroll");
    const wrap = el.closest(".game-wrap");
    // Das Polster unter der Spielseite ist fürs Lesen gedacht – beim Zählen bleiben unten nur [gap] Pixel frei
    const padB = wrap ? parseFloat(getComputedStyle(wrap).paddingBottom) || 0 : 0;
    const pull = Math.max(0, padB - gap);
    let avail;
    if (sc) {
      const top = el.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop;
      avail = sc.clientHeight - top - padB + pull;
    } else {
      avail = window.innerHeight - (el.getBoundingClientRect().top + window.scrollY) - gap;
    }
    el.style.setProperty("--bar-h", Math.round(Math.max(min, Math.min(max, avail))) + "px");
    el.style.setProperty("--bar-pull", -pull + "px");
  };
  const later = () => { if (!raf) raf = requestAnimationFrame(update); };
  window.addEventListener("resize", later);
  if (window.visualViewport) window.visualViewport.addEventListener("resize", later);
  let ro = null;
  if (typeof ResizeObserver === "function") {
    ro = new ResizeObserver(later);
    const sc = el.closest(".main-scroll");
    if (sc) ro.observe(sc);
  }
  update();
  later();
  return {
    update: later,
    destroy() {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", later);
      if (window.visualViewport) window.visualViewport.removeEventListener("resize", later);
      if (ro) ro.disconnect();
    }
  };
}

// ---------------------------------------------------------------------
// Bildschirm anlassen, solange gezählt wird (in der Handy-App übernimmt das die App)
// ---------------------------------------------------------------------
export function wakeLock() {
  let want = false, lock = null, asking = false;
  const ask = async () => {
    if (!want || lock || asking || document.hidden || !navigator.wakeLock) return;
    asking = true;
    try {
      const l = await navigator.wakeLock.request("screen");
      if (!want) { l.release().catch(() => {}); return; }
      lock = l;
      l.addEventListener("release", () => { if (lock === l) lock = null; });
    } catch (_) { /* nicht erlaubt (z. B. Energiesparen) – dann eben nicht */ }
    finally { asking = false; }
  };
  const vis = () => { if (!document.hidden) ask(); };
  document.addEventListener("visibilitychange", vis);
  return {
    get supported() { return !!navigator.wakeLock; },
    on() { want = true; ask(); },
    off() { want = false; if (lock) { const l = lock; lock = null; l.release().catch(() => {}); } },
    destroy() { this.off(); document.removeEventListener("visibilitychange", vis); }
  };
}

// ---------------------------------------------------------------------
// Fenster (eigene, damit die App sie nicht für ihre hält)
// ---------------------------------------------------------------------
/**
 * dialog(h, host, { emoji, title, text, body, buttons: [{ label, kind: "primary"|"ghost"|"danger"|"link", run }], dismiss })
 * run() darf false zurückgeben, dann bleibt das Fenster offen. dismiss = Tippen daneben / Esc schließt (Standard: ja).
 */
export function dialog(h, host, o) {
  const close = () => {
    document.removeEventListener("keydown", onKey, true);
    back.remove();
    if (o.onClose) o.onClose();
  };
  const btns = (o.buttons || []).map(b => h("button", {
    type: "button",
    class: b.kind === "link" ? "bar-dlg-link" : "btn" + (b.kind === "ghost" ? " ghost" : b.kind === "danger" ? " danger" : b.kind === "subtle" ? " subtle" : ""),
    onclick: () => { if (b.run && b.run() === false) return; close(); }
  }, b.label));
  const box = h("div", { class: "bar-dlg" + (o.wide ? " wide" : ""), role: "dialog", "aria-modal": "true", "aria-label": o.title || "" },
    o.emoji ? h("div", { class: "bar-dlg-emoji", "aria-hidden": "true" }, o.emoji) : null,
    o.title ? h("h3", { class: "bar-dlg-title" }, o.title) : null,
    o.text ? h("p", { class: "bar-dlg-text" }, o.text) : null,
    o.body || null,
    btns.length ? h("div", { class: "bar-dlg-btns" + (btns.length > 2 ? " many" : "") }, btns) : null);
  const back = h("div", { class: "bar-dlg-back", onclick: e => { if (e.target === back && o.dismiss !== false) close(); } }, box);
  const onKey = e => {
    if (e.key === "Escape" && o.dismiss !== false) { e.preventDefault(); e.stopPropagation(); close(); }
  };
  document.addEventListener("keydown", onKey, true);
  host.appendChild(back);
  const first = box.querySelector("input, textarea") || btns.find(b => b.classList.contains("btn") && !b.classList.contains("ghost")) || btns[0];
  if (first) setTimeout(() => { try { first.focus({ preventScroll: true }); if (first.select) first.select(); } catch (_) {} }, 30);
  return { close, el: back };
}

/** Rückfrage mit Ja/Nein */
export function confirm(h, host, { title, text, yes = "OK", no = "Abbrechen", danger = false, run }) {
  return dialog(h, host, { title, text, buttons: [{ label: no, kind: "ghost" }, { label: yes, kind: danger ? "danger" : "primary", run }] });
}

/** Text eingeben (z. B. Namen ändern) */
export function ask(h, host, { title, value = "", placeholder = "", max = 24, ok = "Übernehmen", run }) {
  const input = h("input", { class: "bar-input", type: "text", value, placeholder, maxlength: String(max), autocomplete: "off", enterkeyhint: "done" });
  const take = () => { const v = input.value.replace(/\s+/g, " ").trim(); if (!v) { input.focus(); return false; } run(v); return true; };
  const d = dialog(h, host, { title, body: input, buttons: [{ label: "Abbrechen", kind: "ghost" }, { label: ok, run: take }] });
  input.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); if (take() !== false) d.close(); } });
  return d;
}

// ---------------------------------------------------------------------
// Kleine Bausteine
// ---------------------------------------------------------------------
/** Umschalter wie im Entwurf: [301][501][701][Cricket] */
export function segmented(h, options, value, onPick, { label, small = false } = {}) {
  return h("div", { class: "bar-seg" + (small ? " small" : ""), role: "radiogroup", "aria-label": label || "" },
    options.map(o => h("button", {
      type: "button", role: "radio", "aria-checked": String(o.id === value), class: o.id === value ? "on" : "",
      onclick: () => { if (o.id !== value) onPick(o.id); }
    }, o.label)));
}

/** Abschnitts-Überschrift (gelb, klein, in Großbuchstaben wie im Entwurf) */
export const label = (h, text, extra) => h("div", { class: "bar-label" }, text, extra || null);

/** Icons (Material Icons, Apache 2.0) – nur die wenigen, die die Bar-Spiele brauchen */
const ICON_PATHS = {
  undo: "M12.5 8c-2.65 0-5.05.99-6.9 2.6L2 7v9h9l-3.62-3.62c1.39-1.16 3.16-1.88 5.12-1.88 3.54 0 6.55 2.31 7.6 5.5l2.37-.78C21.08 11.03 17.15 8 12.5 8z",
  back: "M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z",
  swap: "M16 17.01V10h-2v7.01h-3L15 21l4-3.99h-3zM9 3L5 6.99h3V14h2V6.99h3L9 3z",
  edit: "M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04c.39-.39.39-1.02 0-1.41l-2.34-2.34c-.39-.39-1.02-.39-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z",
  close: "M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z",
  up: "M4 12l1.41 1.41L11 7.83V20h2V7.83l5.58 5.59L20 12l-8-8-8 8z",
  check: "M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z",
  backspace: "M22 3H7c-.69 0-1.23.35-1.59.88L0 12l5.41 8.11c.36.53.9.89 1.59.89h15c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-3 12.59L17.59 17 14 13.41 10.41 17 9 15.59 12.59 12 9 8.41 10.41 7 14 10.59 17.59 7 19 8.41 15.41 12 19 15.59z",
  trash: "M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z",
  stats: "M5 9.2h3V19H5zM10.6 5h2.8v14h-2.8zm5.6 8H19v6h-2.8z",
  more: "M12 8c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm0 2c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm0 6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z"
};
const NS = "http://www.w3.org/2000/svg";
export function icon(name, cls = "") {
  const s = document.createElementNS(NS, "svg");
  s.setAttribute("viewBox", "0 0 24 24");
  s.setAttribute("aria-hidden", "true");
  s.setAttribute("class", "bar-ic" + (cls ? " " + cls : ""));
  const p = document.createElementNS(NS, "path");
  p.setAttribute("d", ICON_PATHS[name] || "");
  p.setAttribute("fill", "currentColor");
  s.appendChild(p);
  return s;
}
export function iconBtn(h, name, title, onclick, cls = "") {
  return h("button", { type: "button", class: "bar-ibtn" + (cls ? " " + cls : ""), title, "aria-label": title, onclick }, icon(name));
}

/** Tastatur am PC: Taste → Funktion. Nicht, solange in einem Feld getippt wird oder ein Fenster offen ist. */
export function keys(host, ctx, handler) {
  const fn = e => {
    if (!host.isConnected) return;
    if (e.defaultPrevented || e.altKey || e.metaKey) return;
    const t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    if (document.querySelector(".bar-dlg-back")) return;
    if (ctx.blocked && ctx.blocked()) return;
    if (handler(e) === true) e.preventDefault();
  };
  document.addEventListener("keydown", fn);
  return () => document.removeEventListener("keydown", fn);
}

/**
 * Kurzer Hinweis oben im Spiel („Überworfen“, „Satz gewonnen“) – statt der App-Hinweise unten,
 * die beim schnellen Tippen Tasten verdecken würden. Lässt Tipper durch.
 */
export function flasher(host) {
  const el = document.createElement("div");
  el.className = "bar-flash";
  el.setAttribute("role", "status");
  el.setAttribute("aria-live", "polite");
  host.appendChild(el);
  let t = 0;
  return (text, tone = "") => {
    el.textContent = text;
    el.className = "bar-flash show" + (tone ? " " + tone : "");
    clearTimeout(t);
    t = setTimeout(() => el.classList.remove("show"), 2600);
  };
}

/** Kurze Rückmeldung beim Tippen (nur, wo das Gerät es kann) */
export function buzz(ms = 8) {
  try { if (navigator.vibrate) navigator.vibrate(ms); } catch (_) { /* nichts */ }
}

/** Kleines Schild „Bildschirm bleibt an“ für die Übersicht (am PC mit Tastatur-Hinweis) */
export const awakeNote = (h, pcKeys) => [
  h("p", { class: "bar-note" }, "☀️ Der Bildschirm bleibt an, solange ein Spiel offen ist."),
  pcKeys ? h("p", { class: "bar-note bar-pc" }, "⌨️ " + pcKeys) : null
];
