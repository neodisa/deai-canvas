/**
 * Клавіші під платформу — листовий модуль без залежностей. Його везе й превʼю (`SHELL_MODULES`): острівець (`island.js`) підписує ↶/↷
 * через `keyHint`, а тягнути за ним `nav.js` (з `location-model.js`) у публікацію не треба. `nav.js` реекспортує обидві функції для оболонки.
 */

/**
 * Mac-подібна платформа (чисто): `userAgentData.platform` → `platform` → `userAgent`. `navigator.platform` буває порожнім (застарілий,
 * у частині збірок його вже не віддають), і тоді Mac мовчки впав би в гілку Ctrl: ⌘[ перестав би працювати. Перший непорожній
 * відповідач вирішує; нічого не відповіло (або `navigator` кидає) — не Mac.
 */
export function isMacPlatform(nav) {
  try {
    const n = nav === undefined ? navigator : nav;
    for (const v of [n?.userAgentData?.platform, n?.platform, n?.userAgent]) {
      if (typeof v === "string" && v.trim()) return /Mac|iPhone|iPad|iPod/i.test(v);
    }
  } catch (e) { /* без navigator — не Mac */ }
  return false;
}

/**
 * Підказка з клавішею під платформу (чисто): тексти словника пишуть ⌘; на не-Mac показуємо Ctrl (⇧⌘Z → Ctrl+Shift+Z, ⌘Z → Ctrl+Z).
 * `mac` не задано — визначаємо за `isMacPlatform()`. Інші символи рядка не чіпає.
 */
export function keyHint(text, mac) {
  const m = mac === undefined ? isMacPlatform() : mac === true;
  return m || typeof text !== "string" ? text : text.replaceAll("⇧⌘", "Ctrl+Shift+").replaceAll("⌘", "Ctrl+");
}

const ARIA_MODS = { "⌃": "Control", "⌥": "Alt", "⇧": "Shift" };
const ARIA_NAMED = { Esc: "Escape", "↵": "Enter", "⎋": "Escape", "⌫": "Backspace", "⇥": "Tab", "␣": "Space" };
/**
 * Значення `aria-keyshortcuts` для клавіші з підказки (`data-tip-kbd`, чисто): одна латинська літера чи цифра — як є («C»), символи модифікаторів і
 * стрілка Enter — іменами («⌘↵» → «Meta+Enter»; ⌘ — `Meta` на Apple, `Control` деінде, тим самим розпізнаванням, що й `keyHint`; `mac` — для тесту). Те, що в синтаксисі ARIA не записати (кирилиця, «⇧⌘\\»), дає порожній рядок: атрибут тоді не ставимо,
 * а читач екрана не оголошує двійника клавіші іншою розкладкою.
 */
export function ariaKeys(kbd, mac) {
  const cmd = (mac === undefined ? isMacPlatform() : mac === true) ? "Meta" : "Control";
  let rest = String(kbd ?? "").trim();
  const parts = [];
  while (rest && (rest[0] === "⌘" || ARIA_MODS[rest[0]])) { parts.push(rest[0] === "⌘" ? cmd : ARIA_MODS[rest[0]]); rest = rest.slice(1); }
  const key = ARIA_NAMED[rest] ?? rest;
  return /^(?:[A-Za-z0-9]|Enter|Escape|Backspace|Tab|Space)$/.test(key) ? [...parts, key].join("+") : "";
}
