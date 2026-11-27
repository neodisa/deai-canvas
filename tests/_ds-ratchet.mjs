/* Лічильник літералів для храповика Visual v2 (`tests/ds-ratchet.test.mjs`). Рахує ОГОЛОШЕННЯ (не значення): одне
   `transition:opacity .16s ease,transform .16s ease` — це один літерал тривалості й один літерал кривої. Власні
   властивості (`--x:…`) не рахуються: це визначення токенів, а не їх обхід. Коментарі вирізаються першими.
   Колір літералом — hex або кольорова функція (rgb/hsl/hwb/lab/lch/oklab/oklch/color) без `var(` в аргументах:
   `oklch(.5 calc(.1*var(--sp-k)) var(--sp-h))` веде токен простору, тож не літерал. Кегль рахується і в шорткаті `font`. */

export const CLASSES = ["font-size", "radius", "shadow", "duration", "easing", "z-index", "color", "uppercase"];

const TIME = /(?<![\w.-])(?:\d+\.?\d*|\.\d+)m?s(?![\w-])/;
const EASE_WORD = /(?<![\w-])(?:ease|ease-in|ease-out|ease-in-out|linear)(?![\w-])/;
const HEX = /#[0-9a-fA-F]{3,8}(?![\w-])/;
/* `color(` не ловить `color-mix(` (після `color` там `-`); лукбіхайнд не дає знайти `lab(` усередині `oklab(` */
const COLOR_FN = /(?<![\w-])(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/g;
/* кегль у шорткаті `font` — px-довжина на початку або після пробілу; висота рядка після `/` — не кегль */
const FONT_SIZE_PX = /(?:^|\s)(?:\d+\.?\d*|\.\d+)px(?=\/|\s|$)/;

/** Аргументи функції: від `from` (одразу після «(») до парної «)». */
function fnArgs(value, from) {
  let depth = 1, i = from;
  for (; i < value.length && depth > 0; i++) {
    if (value[i] === "(") depth++;
    else if (value[i] === ")") depth--;
  }
  return value.slice(from, i - 1);
}

const colorLiteral = (value) => HEX.test(value)
  || [...value.matchAll(COLOR_FN)].some((m) => !fnArgs(value, m.index + m[0].length).includes("var("));

/** Скільки оголошень кожного класу пише значення літералом, а не `var(--…)`. */
export function countLiterals(css) {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const counts = Object.fromEntries(CLASSES.map((c) => [c, 0]));
  for (const m of clean.matchAll(/(?<=[{;])\s*([a-z-]+)\s*:\s*([^;{}]+)/g)) {
    const prop = m[1];
    if (prop.startsWith("--")) continue;
    const value = m[2].trim();
    if (prop === "font-size" && /\d+(\.\d+)?px/.test(value)) counts["font-size"]++;
    if (prop === "font" && FONT_SIZE_PX.test(value)) counts["font-size"]++;
    if (/^border(-[a-z]+)*-radius$/.test(prop) && /(?<![\w-])(\.\d+|[1-9]\d*\.?\d*)(px|em|%)/.test(value)) counts.radius++;
    if (prop === "box-shadow" && value !== "none" && /\d/.test(value.replace(/var\([^)]*\)/g, ""))) counts.shadow++;
    if (/^(transition|animation)(-duration|-delay)?$/.test(prop) && TIME.test(value)) counts.duration++;
    if (/^(transition|animation)(-timing-function)?$/.test(prop) && (EASE_WORD.test(value) || value.includes("cubic-bezier("))) counts.easing++;
    if (prop === "z-index" && /^-?\d+$/.test(value)) counts["z-index"]++;
    if (colorLiteral(value)) counts.color++;
    if (prop === "text-transform" && value === "uppercase") counts.uppercase++;
  }
  return counts;
}
