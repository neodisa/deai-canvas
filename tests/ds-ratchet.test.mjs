/* Храповик Visual v2 (спека, 6.1): скільки літералів кожного класу живе в `app/styles.css` — кеглі, радіуси, тіні,
   тривалості, криві, z-index, кольори, `uppercase`. Число не сміє зрости (нова частина бере `--ds-*`), а коли зона
   мігрувала й літералів поменшало — знімок опускають у тому самому PR (інакше храповик провисає і наступна правка
   тихо поверне літерал). Оновити знімок: `UPDATE_DS_RATCHET=1 node --test tests/ds-ratchet.test.mjs`. */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { CLASSES, countLiterals } from "./_ds-ratchet.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const STYLES = path.join(HERE, "..", "app", "styles.css");
const SNAP = path.join(HERE, "_ds-ratchet.json");
const UPDATE = process.env.UPDATE_DS_RATCHET === "1";

const actual = countLiterals(readFileSync(STYLES, "utf8"));
if (UPDATE) {
  const snap = { source: "app/styles.css", note: "tests/ds-ratchet.test.mjs; only ever lower these numbers", counts: actual };
  writeFileSync(SNAP, JSON.stringify(snap, null, 2) + "\n");
}
const base = JSON.parse(readFileSync(SNAP, "utf8")).counts;

test("лічильник не сліпий: на зразку рахує кожен клас, токени й визначення токенів — ні", () => {
  const sample = ".a{font-size:12px;border-radius:4px;box-shadow:0 1px 2px rgba(0,0,0,.3);transition:opacity .16s ease;"
    + "z-index:90;color:#fff;text-transform:uppercase}"
    + ".b{font-size:var(--ds-fs-2);border-radius:var(--ds-r-1);box-shadow:var(--ds-e-1);"
    + "transition:opacity var(--ds-d-1) var(--ds-ease-out);z-index:var(--ds-z-pop);color:var(--ds-fg-1);--x:#fff;border-radius:0}"
    + ".d{color:oklch(.5 .1 30);background:oklch(.5 calc(.1*var(--sp-k)) var(--sp-h));font:600 13px/1.4 system-ui}"
    + ".e{font:600 var(--ds-fs-3)/18px system-ui;background:color-mix(in oklch,var(--ds-fg-1) 6%,transparent)}"
    + "/* .c{font-size:99px} */";
  /* .d: oklch літералом — колір; oklch на токенах (`var(` в аргументах) — ні; кегль у шорткаті `font` — font-size.
     .e: px лише у висоті рядка після `/` — не кегль; color-mix на токенах — не колір. */
  assert.deepEqual(countLiterals(sample),
    { "font-size": 2, radius: 1, shadow: 1, duration: 1, easing: 1, "z-index": 1, color: 3, uppercase: 1 });
});

test("знімок покриває всі класи і styles.css справді має літерали (інакше храповик нічого не тримає)", () => {
  assert.deepEqual(Object.keys(base).sort(), [...CLASSES].sort());
  assert.ok(actual["font-size"] > 50, `font-size: ${actual["font-size"]} — лічильник не бачить styles.css`);
});

test("храповик: літералів не більше, ніж у знімку (нове — лише через `--ds-*`)", () => {
  const grew = CLASSES.filter((c) => actual[c] > base[c]).map((c) => `${c}: було ${base[c]}, стало ${actual[c]}`);
  assert.deepEqual(grew, [], "додано літерал — візьміть токен `--ds-*` з app/tokens.css");
});

test("храповик: знімок не відстає — літералів поменшало, тож опустіть знімок у цьому ж PR", () => {
  const fell = CLASSES.filter((c) => actual[c] < base[c]).map((c) => `${c}: у знімку ${base[c]}, насправді ${actual[c]}`);
  assert.deepEqual(fell, [], "UPDATE_DS_RATCHET=1 node --test tests/ds-ratchet.test.mjs і закомітьте tests/_ds-ratchet.json");
});
