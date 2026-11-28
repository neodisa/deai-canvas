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
