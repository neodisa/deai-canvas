/* Обчислювач генератора `app/tokens.css` для охоронців: збирає оголошення `:root`, накладає правила атрибутів
   (простір, сцена), підставляє `var()`, рахує `calc()` (лише числа: + − × ÷ і дужки) і переводить `oklch(L C H)` у sRGB.
   Без `eval` і без залежностей. Специфічність не моделюється повністю: спершу всі `:root`, потім правила атрибутів —
   так само, як у браузері, бо `:root[атрибут]` специфічніший за `:root`.
   `color-mix()` і кольори з альфою не рахує (повертає null): вони для меж і станів, а не для тексту. */
import { oklchToRgb, oklchToRgbRaw } from "./_oklch.mjs";

export const stripComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, "");
/** Прибирає блоки `@media … { … { … } }` (один рівень вкладення — інших у tokens.css немає). */
export const stripMedia = (css) => css.replace(/@media[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, "");

/** Власні властивості з усіх блоків, у чиєму списку селекторів є хоч один із `selectors` (точний збіг). */
export function declarations(css, selectors) {
  const out = new Map();
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const sels = m[1].split(",").map((s) => s.trim().replace(/\s+/g, " "));
    if (!sels.some((s) => selectors.includes(s))) continue;
    for (const d of m[2].matchAll(/(--[\w-]+)\s*:\s*([^;]+)/g)) out.set(d[1], d[2].trim());
  }
  return out;
}

function resolve(vars, value, depth = 0) {
  if (depth > 12) throw new Error(`цикл var(): ${value}`);
  return value.replace(/var\((--[\w-]+)\)/g, (_, name) => {
    const v = vars.get(name);
    if (v == null) throw new Error(`немає токена ${name}`);
    return resolve(vars, v, depth + 1);
  });
}

/** `calc(...)` з числами → число. expr = term (± term)*; term = factor (×÷ factor)*; factor = число | (expr) | −factor. */
export function calcNumber(src) {
  const s = src.replace(/calc\(/g, "(").replace(/\s+/g, "");
  let i = 0;
  function factor() {
    if (s[i] === "-") { i++; return -factor(); }
    if (s[i] === "(") {
      i++;
      const v = expr();
      if (s[i++] !== ")") throw new Error(`немає ")" у ${src}`);
      return v;
    }
    const m = /^(\d+\.?\d*|\.\d+)/.exec(s.slice(i));
    if (!m) throw new Error(`не число в позиції ${i}: ${src}`);
    i += m[0].length;
    return Number(m[0]);
  }
  function term() {
    let v = factor();
    while (s[i] === "*" || s[i] === "/") { const op = s[i++]; const r = factor(); v = op === "*" ? v * r : v / r; }
    return v;
  }
  function expr() {
    let v = term();
    while (s[i] === "+" || s[i] === "-") { const op = s[i++]; const r = term(); v = op === "+" ? v + r : v - r; }
    return v;
  }
  const v = expr();
  if (i !== s.length) throw new Error(`зайве після позиції ${i}: ${src}`);
  return v;
}

function splitTop(s) {
  const out = [];
  let depth = 0, cur = "";
  for (const ch of s.trim()) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (/\s/.test(ch) && depth === 0) { if (cur) { out.push(cur); cur = ""; } } else cur += ch;
  }
  if (cur) out.push(cur);
  return out;
}

/** `oklch(L C H)` (уже без var) → [L, C, H] або null (не oklch, альфа, color-mix). */
export function oklchArgs(value) {
  const m = /^oklch\((.*)\)$/.exec(value.trim());
  if (!m || m[1].includes("/")) return null;
  const args = splitTop(m[1]);
  return args.length === 3 ? args.map(calcNumber) : null;
}

/** Тема генератора для простору 1…6, контрасту 0…1 і сцени "light" (типово) або "dark". */
export function dsTheme(css, { space = 1, contrast = 0.5, scene = "light" } = {}) {
  const clean = stripMedia(stripComments(css));
  const vars = declarations(clean, [":root"]);
  const attrs = [`:root[data-space-color="space-${space}"]`];
  if (scene === "dark") attrs.push(`:root[data-scene="dark"]`);
  for (const [k, v] of declarations(clean, attrs)) vars.set(k, v);
  vars.set("--ds-contrast", String(contrast));
  const value = (name) => {
    const v = vars.get(name);
    if (v == null) throw new Error(`немає токена ${name}`);
    return resolve(vars, v);
  };
  const lch = (name) => oklchArgs(value(name));
  return {
    value,
    lch,
    rgb: (name) => { const a = lch(name); return a && oklchToRgb(...a); },
    rgbRaw: (name) => { const a = lch(name); return a && oklchToRgbRaw(...a); },
  };
}

const lum = ([r, g, b]) => {
  const f = (c) => { const s = c / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
/** WCAG-контраст двох [r,g,b]. */
export function contrast(a, b) {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
