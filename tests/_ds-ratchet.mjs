/* Лічильник літералів для храповика Visual v2 (`tests/ds-ratchet.test.mjs`). Рахує ОГОЛОШЕННЯ (не значення): одне
   `transition:opacity .16s ease,transform .16s ease` — це один літерал тривалості й один літерал кривої. Власні
   властивості (`--x:…`) не рахуються: це визначення токенів, а не їх обхід. Коментарі вирізаються першими. */

export const CLASSES = ["font-size", "radius", "shadow", "duration", "easing", "z-index", "color", "uppercase"];

const TIME = /(?<![\w.-])(?:\d+\.?\d*|\.\d+)m?s(?![\w-])/;
const EASE_WORD = /(?<![\w-])(?:ease|ease-in|ease-out|ease-in-out|linear)(?![\w-])/;
const COLOR = /#[0-9a-fA-F]{3,8}(?![\w-])|(?<![\w-])(?:rgba?|hsla?)\(/;

/** Скільки оголошень кожного класу пише значення літералом, а не `var(--…)`. */
export function countLiterals(css) {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const counts = Object.fromEntries(CLASSES.map((c) => [c, 0]));
  for (const m of clean.matchAll(/(?<=[{;])\s*([a-z-]+)\s*:\s*([^;{}]+)/g)) {
    const prop = m[1];
    if (prop.startsWith("--")) continue;
    const value = m[2].trim();
    if (prop === "font-size" && /\d+(\.\d+)?px/.test(value)) counts["font-size"]++;
    if (/^border(-[a-z]+)*-radius$/.test(prop) && /(?<![\w-])(\.\d+|[1-9]\d*\.?\d*)(px|em|%)/.test(value)) counts.radius++;
    if (prop === "box-shadow" && value !== "none" && /\d/.test(value.replace(/var\([^)]*\)/g, ""))) counts.shadow++;
    if (/^(transition|animation)(-duration|-delay)?$/.test(prop) && TIME.test(value)) counts.duration++;
    if (/^(transition|animation)(-timing-function)?$/.test(prop) && (EASE_WORD.test(value) || value.includes("cubic-bezier("))) counts.easing++;
    if (prop === "z-index" && /^-?\d+$/.test(value)) counts["z-index"]++;
    if (COLOR.test(value)) counts.color++;
    if (prop === "text-transform" && value === "uppercase") counts.uppercase++;
  }
  return counts;
}
