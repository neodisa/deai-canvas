/* Правила `app/ds.css` (спека компонентів, 2.4–2.5) як чиста функція — щоб кожне правило мало свій зразок у тесті.
   Повертає перелік порушень рядками «правило: селектор { властивість }». */

export const ALLOWED_LITERALS = Object.freeze(["0", "1", "1px", "2px", "-1px", "50%", "100%"]);

const EASE_WORD = /(?<![\w-])(?:ease|ease-in|ease-out|ease-in-out|linear|step-start|step-end)(?![\w-])/;
const COLOR = /#[0-9a-fA-F]{3,8}(?![\w-])|(?<![\w-])(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb|color)\(/;
const TIME = /(?<![\w.-])(?:\d+\.?\d*|\.\d+)m?s(?![\w-])/;
const FORCE = { hover: "hover", "focus-visible": "focus", "focus-within": "focus", active: "active" };

/** Що можна переводити (спека компонентів, 5.1 М1, М2, М5): рух — `transform`, згасання — `opacity`, поява верхнього шару —
    `display` і `overlay`. Колір, тло, кільце й розміри змінюються миттєво. */
export const TRANSITION_PROPS = Object.freeze(["transform", "opacity", "display", "overlay"]);

/** Винятки М5 — селектор правила → властивості; причину кожного називає картка `MOTION` у вітрині. */
export const TRANSITION_EXCEPTIONS = Object.freeze({
  /* бігунок сегмента: абсолютний і заокруглений (масштаб спотворив би радіус і тінь), сусідів не штовхає */
  ".ds-seg__thumb": Object.freeze(["width"]),
  /* поле відповіді: одне поле відкривається до трьох рядків і розгортає рядок кнопок — висота штовхає лише вміст картки
     (спека пінів 3.3) */
  ".ds-reply__ta": Object.freeze(["min-height"]),
  ".ds-reply__foot": Object.freeze(["grid-template-rows"]),
});

/** Прибирає `var(...)` з урахуванням вкладених дужок. */
export function dropVars(value) {
  let out = "", i = 0;
  while (i < value.length) {
    if (value.startsWith("var(", i)) {
      let depth = 0, j = i;
      for (; j < value.length; j++) {
        if (value[j] === "(") depth++;
        else if (value[j] === ")") { depth--; if (depth === 0) break; }
      }
      i = j + 1;
      out += " ";
    } else out += value[i++];
  }
  return out;
}

/** Розбити список селекторів за комами верхнього рівня (кома всередині `:is(...)` — не роздільник). */
export function splitSelectors(selector) {
  const out = [];
  let depth = 0, cur = "";
  for (const ch of selector) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) { out.push(cur.trim()); cur = ""; } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

/** Числові літерали значення поза `var()` (без чисел у назвах на кшталт `translateY`). */
export function literals(value) {
  return [...dropVars(value).matchAll(/(?<![\w#-])-?(?:\d+\.?\d*|\.\d+)(?:[a-z%]+)?/gi)].map((m) => m[0]);
}

/** Властивості, які переводить оголошення: перше слово кожного пункту `transition`, або список `transition-property`. */
export function transitionProps(prop, value) {
  if (prop === "transition-property") return value.split(",").map((s) => s.trim());
  if (prop !== "transition") return [];
  return splitSelectors(value).map((s) => s.trim().split(/\s+/)[0]);
}

/** Крок `@keyframes`: `from`, `to`, `40%` або їх перелік через кому. */
const KEYFRAME_STEP = /^(?:from|to|\d+(?:\.\d+)?%)(?:\s*,\s*(?:from|to|\d+(?:\.\d+)?%))*$/;

/** Баланс фігурних дужок: коментарі й рядки не рахуються. `null`, коли все гаразд; інакше `stray } at line N` (глибина нижче нуля), `unterminated comment at line N` (коментар без кінця) або `N unclosed {`. */
export function braceViolation(css) {
  let depth = 0;
  let line = 1;
  for (let i = 0; i < css.length; i++) {
    const c = css[i];
    if (c === "\n") line++;
    else if (c === "/" && css[i + 1] === "*") {
      const end = css.indexOf("*/", i + 2);
      if (end < 0) return `unterminated comment at line ${line}`;
      const stop = end + 2;
      line += css.slice(i, stop).split("\n").length - 1;
      i = stop - 1;
    } else if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < css.length && css[j] !== c) j += css[j] === "\\" ? 2 : 1;
      i = j;
    } else if (c === "{") depth++;
    else if (c === "}" && --depth < 0) return `stray } at line ${line}`;
  }
  return depth ? `${depth} unclosed {` : null;
}

export function cssViolations(css) {
  const out = [];
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, "");
  for (const k of clean.matchAll(/@keyframes\s+([\w-]+)/g)) if (!k[1].startsWith("ds-")) out.push(`keyframes: ${k[1]}`);
  for (const m of clean.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selector = m[1].trim().replace(/\s+/g, " ");
    if (selector.startsWith("@")) continue;
    /* Крок `@keyframes` — не селектор: простір і примус до нього не стосуються, значення перевіряються так само. */
    for (const part of KEYFRAME_STEP.test(selector) ? [] : splitSelectors(selector)) {
      if (!/\.ds-[a-z]/.test(part)) out.push(`scope: ${part}`);
      for (const [pseudo, force] of Object.entries(FORCE)) {
        const re = new RegExp(`:${pseudo}(?![\\w-])`);
        if (re.test(part) && !new RegExp(`:is\\(:${pseudo},\\s*\\[data-ds-force~="${force}"\\]\\)`).test(part)) {
          out.push(`force: ${part} (:${pseudo} без [data-ds-force~="${force}"])`);
        }
      }
    }
    for (const d of m[2].split(";").map((s) => s.trim()).filter(Boolean)) {
      const k = d.indexOf(":");
      const prop = d.slice(0, k).trim();
      const value = d.slice(k + 1).trim();
      const at = `${selector} { ${prop} }`;
      if (prop.startsWith("--ds-")) { out.push(`token-def: ${at}`); continue; }
      if (prop.startsWith("--_")) {
        if (COLOR.test(value) || TIME.test(value) || EASE_WORD.test(value) || value.includes("cubic-bezier(")) out.push(`private-type: ${at}`);
        continue;
      }
      if (COLOR.test(dropVars(value))) out.push(`color: ${at}`);
      if (EASE_WORD.test(dropVars(value)) || dropVars(value).includes("cubic-bezier(")) out.push(`easing: ${at}`);
      for (const lit of literals(value)) if (!ALLOWED_LITERALS.includes(lit)) out.push(`literal ${lit}: ${at}`);
      if (/\b(?:translate[XYZ3d]*|scale[XYZ3d]*)\(/.test(value) && !value.includes("var(--ds-move)")) out.push(`move: ${at}`);
      for (const name of transitionProps(prop, value)) {
        if (name === "none" || TRANSITION_PROPS.includes(name)) continue;
        if (splitSelectors(selector).every((sel) => (TRANSITION_EXCEPTIONS[sel] ?? []).includes(name))) continue;
        out.push(`transition ${name}: ${at}`);
      }
    }
  }
  return out;
}
