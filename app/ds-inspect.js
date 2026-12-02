/**
 * Поля інспектора дизайн-системи Visual v2 (спека компонентів, 3.2; рух — 5.4): числове поле 32 з літерою осі, яка тягне
 * значення («скраб»), і поле токена — зразок, імʼя, бейдж (не токен, перевизначено). «Змінено» — тло й мітка з
 * підписом (М11): нічого не анімується.
 *
 * Скраб (`attachScrub`) — делегація на контейнері: натиск на літеру осі й рух понад 4 px (М9) ведуть значення за
 * вказівником 1:1 — 3 px на крок, Shift × 10 (як `app.js` сьогодні). Відпускання пише значення один раз; Esc,
 * `pointercancel`, втрата захоплення й `blur` вікна повертають початкове й нічого не пишуть (сьогодні `pointercancel`
 * зберігає — свідома зміна, М9). Натиск без руху — фокус у поле. ↑ ↓ у полі — ± крок (Shift × 10), стрибком.
 * Під час жесту поле не перемальовувати: захоплення живе на літері осі.
 */
import { esc } from "./esc.js";
import { badgeHTML } from "./ds-tag.js";

/** Скільки пікселів руху — один крок; поріг жесту в пікселях (М9). */
export const SCRUB_PX = 3;
export const SCRUB_THRESHOLD = 4;

const extra = (attrs) => (attrs ? ` ${attrs}` : "");
const SWATCH = [/^#[0-9a-f]{3,8}$/i, /^(?:oklch|rgb|rgba|hsl|hsla)\([0-9.,%\s/]+\)$/i, /^var\(--[a-z0-9-]+\)$/i];

/**
 * Числове поле. `axis` — літера осі (W, H, X, Y…); `label` — підпис для читача екрана; `changed` разом із `changedLabel`
 * — значення змінено тут, а не в коді. `step` і `min` читає скраб. `attrs` — на `<input>`.
 */
export function numFieldHTML({ axis = "", value = "", unit = "", label = "", changed = false, changedLabel = "", step = 1, min = null, attrs = "" } = {}) {
  if (!axis) throw new Error("number field needs an axis letter");
  if (!label) throw new Error("number field needs a label (aria-label)");
  if (changed && !changedLabel) throw new Error("changed number field needs a changedLabel");
  if (!(Number(step) > 0)) throw new RangeError(`number field step: ${step}`);
  if (min != null && !Number.isFinite(Number(min))) throw new RangeError(`number field min: ${min}`);
  return `<label class="ds-num${changed ? " ds-num--changed" : ""}">`
    + `<span class="ds-num__axis" aria-hidden="true">${esc(axis)}</span>`
    + `<input class="ds-num__input" type="text" inputmode="decimal" value="${esc(value)}" aria-label="${esc(label)}"`
    + ` data-step="${Number(step)}"${min != null ? ` data-min="${Number(min)}"` : ""} autocomplete="off" spellcheck="false"${extra(attrs)}>`
    + (unit ? `<span class="ds-num__unit" aria-hidden="true">${esc(unit)}</span>` : "")
    + (changed ? `<span class="ds-num__mark" role="img" aria-label="${esc(changedLabel)}"></span>` : "")
    + "</label>";
}

/**
 * Поле токена: `swatch` — колір зразка (hex, `oklch()` / `rgb()` / `hsl()` або `var(--…)`; без нього — без зразка),
 * `name` — токен або сире значення, `badge` — `{ text, tone }` для «не токен» чи «перевизначено» (без нього — токен).
 */
export function tokenFieldHTML({ swatch = null, name = "", badge = null, attrs = "" } = {}) {
  if (!name) throw new Error("token field needs a name");
  if (swatch != null && !SWATCH.some((re) => re.test(swatch))) throw new RangeError(`token field swatch: ${swatch}`);
  return `<div class="ds-tokf"${extra(attrs)}>`
    + (swatch != null ? `<span class="ds-tokf__sw" style="background:${swatch}" aria-hidden="true"></span>` : "")
    + `<span class="ds-tokf__name" data-tip-overflow>${esc(name)}</span>`
    + (badge ? badgeHTML({ text: badge.text, tone: badge.tone ?? "warn", size: "sm" }) : "")
    + "</div>";
}

/**
 * Значення скрабу (чиста функція): початкове `v0`, зсув `dx` у пікселях, крок, нижня межа, Shift. До порогу — `v0`;
 * далі — `v0` плюс крок на кожні `SCRUB_PX` пікселів (Shift × 10), не нижче `min`, з точністю до сотих.
 */
export function scrubValue({ v0, dx, step = 1, min = null, shift = false }) {
  if (Math.abs(dx) <= SCRUB_THRESHOLD) return v0;
  const v = Math.round((v0 + Math.round(dx / SCRUB_PX) * step * (shift ? 10 : 1)) * 100) / 100;
  return min == null ? v : Math.max(min, v);
}

const num = (inp) => { const v = parseFloat(String(inp.value).replace(",", ".")); return Number.isFinite(v) ? v : 0; };
const meta = (inp) => ({ step: Number(inp.dataset.step) || 1, min: inp.dataset.min === undefined ? null : Number(inp.dataset.min) });

/**
 * Оживити поля в `root`: `onInput(input, value)` — кожна нова величина під час скрабу (превʼю), `onCommit(input, value)`
 * — запис (відпускання після руху, ↑ ↓), `onCancel(input, value)` — скасовано, поле вже повернуто до `value`.
 * Повертає `{ destroy() }`.
 */
export function attachScrub(root, { onInput = () => {}, onCommit = () => {}, onCancel = () => {} } = {}) {
  const doc = root.ownerDocument, win = doc.defaultView;
  let s = null;
  const end = (commit) => {
    if (!s) return;
    const t = s;
    s = null;
    t.axis.removeEventListener("lostpointercapture", lost);
    if (t.axis.hasPointerCapture?.(t.id)) t.axis.releasePointerCapture(t.id);
    if (!t.moved) { if (commit) t.inp.focus(); return; }
    if (commit) { onCommit(t.inp, num(t.inp)); return; }
    t.inp.value = t.text;
    onCancel(t.inp, t.v0);
  };
  const lost = () => end(false);
  const down = (e) => {
    const axis = e.target.closest?.(".ds-num__axis");
    const inp = axis?.parentElement.querySelector(".ds-num__input");
    if (!inp || inp.disabled || e.button !== 0 || s) return;
    e.preventDefault();
    try { axis.setPointerCapture(e.pointerId); axis.addEventListener("lostpointercapture", lost); } catch { /* вказівник уже не активний (подія зі сценарію) — жест іде й без захоплення */ }
    s = { axis, inp, id: e.pointerId, x0: e.clientX, v0: num(inp), text: inp.value, moved: false, ...meta(inp) };
  };
  const move = (e) => {
    if (!s || e.pointerId !== s.id) return;
    const dx = e.clientX - s.x0;
    if (!s.moved && Math.abs(dx) <= SCRUB_THRESHOLD) return;
    s.moved = true;
    const v = scrubValue({ v0: s.v0, dx, step: s.step, min: s.min, shift: e.shiftKey });
    if (String(v) === s.inp.value) return;
    s.inp.value = String(v);
    onInput(s.inp, v);
  };
  const up = (e) => { if (s && e.pointerId === s.id) end(true); };
  const cancel = (e) => { if (s && e.pointerId === s.id) end(false); };
  const onEsc = (e) => { if (s && e.key === "Escape") { e.preventDefault(); e.stopPropagation(); end(false); } };
  const step = (e) => {
    const inp = e.target.closest?.(".ds-num__input");
    const dir = e.key === "ArrowUp" ? 1 : e.key === "ArrowDown" ? -1 : 0;
    if (!inp || !dir || s) return;
    e.preventDefault();
    const { step: k, min } = meta(inp);
    const raw = Math.round((num(inp) + dir * k * (e.shiftKey ? 10 : 1)) * 100) / 100;
    const v = min == null ? raw : Math.max(min, raw);
    inp.value = String(v);
    onCommit(inp, v);
  };
  const blur = () => end(false);
  root.addEventListener("pointerdown", down);
  root.addEventListener("pointermove", move);
  root.addEventListener("pointerup", up);
  root.addEventListener("pointercancel", cancel);
  root.addEventListener("keydown", step);
  doc.addEventListener("keydown", onEsc, true);
  win.addEventListener("blur", blur);
  return {
    destroy() {
      end(false);
      root.removeEventListener("pointerdown", down);
      root.removeEventListener("pointermove", move);
      root.removeEventListener("pointerup", up);
      root.removeEventListener("pointercancel", cancel);
      root.removeEventListener("keydown", step);
      doc.removeEventListener("keydown", onEsc, true);
      win.removeEventListener("blur", blur);
    },
  };
}
