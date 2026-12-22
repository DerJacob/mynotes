// =====================================================================
// „Du“ im Spiel: Wer „Du“ heißt, wird im Verlauf und in Hinweisen auch so angesprochen.
//   „Du würfelt 6+3.“  → „Du würfelst 6+3.“     „Du landet auf …“ → „Du landest auf …“
//   „… von Du ab.“     → „… von dir ab.“         „Angebot an Du“   → „Angebot an dich“
//   „Anna zahlt Du 24 €“ → „Anna zahlt dir 24 €“ „Dus Räuber“      → „Dein Räuber“
// Reine Textregeln ohne Oberfläche – von allen Brettspielen genutzt (Monopoly, Wirtschaft,
// Inselsiedler, Burgen & Wege, Zug um Zug).
// =====================================================================

const IRREGULAR = { ist: "bist", hat: "hast", kann: "kannst", muss: "musst", darf: "darfst", will: "willst", soll: "sollst", mag: "magst", "weiß": "weißt", wird: "wirst" };
const L = "[A-Za-zÄÖÜäöüß]";          // Buchstabe (auch Umlaute – \b kennt die nicht)
const NOT_L = "(?<!" + L + ")";

/** Verb aus der 3. in die 2. Person: würfelt → würfelst, landet → landest, setzt/löst bleiben */
export function duVerb(v) {
  if (IRREGULAR[v]) return IRREGULAR[v];
  if (/(ält|ät|ilt|itt)$/.test(v)) return v + "st";   // hält → hältst, rät → rätst, gilt → giltst
  if (/[sßzx]t$/.test(v)) return v;
  if (/t$/.test(v)) return v.slice(0, -1) + "st";
  return v;
}

const RE_SUBJECT = new RegExp("(^|[.!?:;] |\\n|„)Du ([a-zäöüß]+)", "g");
const RE_GENITIVE = new RegExp(NOT_L + "Dus (?=[A-ZÄÖÜ])", "g");
const RE_DATIVE = new RegExp(NOT_L + "(von|mit|zu|bei|aus|nach|seit) Du(?!" + L + ")", "g");
const RE_ACCUSATIVE = new RegExp(NOT_L + "(an|auf|für|gegen|um|durch|ohne) Du(?!" + L + ")", "g");
const RE_OBJECT = new RegExp(NOT_L + "(zahlt|gibt|schuldet|bietet|schenkt|überlässt|überweist|schickt|leiht|erlässt|verkauft) Du(?!" + L + ")", "g");

export function duText(t) {
  if (typeof t !== "string" || t.indexOf("Du") < 0) return t;
  return t
    .replace(RE_SUBJECT, (m, a, v) => a + "Du " + duVerb(v))
    .replace(RE_GENITIVE, "Dein ")
    .replace(RE_DATIVE, "$1 dir")
    .replace(RE_ACCUSATIVE, "$1 dich")
    .replace(RE_OBJECT, "$1 dir");
}
