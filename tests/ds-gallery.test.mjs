/* Повнота вітрини: кожен будівник `*HTML` з `app/ds-*.js` і кожен варіант зі спеки (3.1) є серед `CASES`. Новий будівник
   без випадку у вітрині — червоний тест: компонент, якого не видно, ніхто не перевірить очима. */
import assert from "node:assert/strict";
import test from "node:test";
import { readdirSync } from "node:fs";
import { CASES } from "../app/ds-gallery.js";
import { BUTTON_KINDS } from "../app/ds-button.js";
import { TONES } from "../app/ds-tag.js";

const APP = new URL("../app/", import.meta.url);
/** Будівник → компонент у `CASES`. Новий будівник додається сюди разом зі своїми випадками. */
const BUILDER_OF = {
  buttonHTML: "button", splitButtonHTML: "split", badgeHTML: "badge", kbdHTML: "kbd", chipHTML: "chip",
  fieldHTML: "field", segmentHTML: "segment",
  menuHTML: "menu", tipHTML: "tooltip", toastHTML: "toast", toastHostHTML: "toast", dialogHTML: "dialog",
  paletteHTML: "palette", paletteListHTML: "palette",
};
const has = (component, variant, state) => CASES.some((c) => c.component === component
  && (variant == null || c.variant === variant) && (state == null || c.state === state));

test("кожен будівник з app/ds-*.js має компонент у вітрині", async () => {
  const files = readdirSync(APP).filter((f) => /^ds-.+\.js$/.test(f) && f !== "ds-gallery.js");
  const builders = [];
  for (const f of files) builders.push(...Object.keys(await import(new URL(f, APP))).filter((k) => k.endsWith("HTML")));
  assert.deepEqual(builders.filter((b) => !BUILDER_OF[b]).sort(), [], "будівник без запису в BUILDER_OF");
  assert.deepEqual(builders.filter((b) => !has(BUILDER_OF[b])).sort(), [], "будівник без випадку у вітрині");
});

test("кнопка: кожен вид у кожному стані, розміри, лише іконка, клавіша, pressed, expanded", () => {
  for (const kind of BUTTON_KINDS) for (const state of ["rest", "hover", "active", "focus", "disabled"]) {
    assert.ok(has("button", kind, state), `button ${kind} ${state}`);
  }
  for (const v of ["sm", "xs", "icon", "kbd", "pressed", "expanded"]) assert.ok(has("button", v), `button ${v}`);
  assert.ok(has("split", "primary"));
});

test("бейдж — кожен тон у двох розмірах; клавіша; чип у станах", () => {
  for (const tone of TONES) { assert.ok(has("badge", tone, "rest")); assert.ok(has("badge", tone, "sm")); }
  assert.ok(has("kbd"));
  for (const s of ["rest", "hover", "focus"]) assert.ok(has("chip", null, s), `chip ${s}`);
});

test("поле і сегмент — усі стани зі спеки", () => {
  for (const [v, s] of [["empty", "rest"], ["empty", "hover"], ["empty", "focus"], ["filled", "rest"], ["kbd", "rest"], ["invalid", "rest"], ["disabled", "rest"]]) {
    assert.ok(has("field", v, s), `field ${v} ${s}`);
  }
  for (const v of ["text", "why", "icons", "sm"]) assert.ok(has("segment", v), `segment ${v}`);
  assert.ok(has("segment", "text", "focus"));
});

test("оверлеї: меню в станах, тултіп, тост (з дією, у ведучому), діалог (звичайний, небезпечний, широкий), палітра", () => {
  for (const s of ["rest", "hover", "focus"]) assert.ok(has("menu", "items", s), `menu ${s}`);
  for (const v of ["plain", "kbd"]) assert.ok(has("tooltip", v), `tooltip ${v}`);
  for (const v of ["plain", "action", "in host"]) assert.ok(has("toast", v), `toast ${v}`);
  for (const v of ["default", "danger", "wide"]) assert.ok(has("dialog", v), `dialog ${v}`);
  for (const v of ["results", "query", "empty"]) assert.ok(has("palette", v), `palette ${v}`);
});

test("жоден випадок не має `title` — тултіп і `title` разом дали б дві підказки", () => {
  assert.deepEqual(CASES.filter((c) => /\stitle="/.test(c.html)).map((c) => `${c.component}/${c.variant}`), []);
});

test("id у вітрині унікальні — поповери, діалоги й палітри шукаються за id", () => {
  const ids = CASES.flatMap((c) => [...c.html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
  assert.deepEqual(ids.filter((id, i) => ids.indexOf(id) !== i), []);
});
