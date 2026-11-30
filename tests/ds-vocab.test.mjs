/* Словник компонентів: кожен клас `ds-*` у `app/ds.css` малює хоч один будівник (за випадками вітрини), кожен клас,
   який малюють будівники, має правило; примус станів `data-ds-force` живе лише у вітрині. */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync, readdirSync } from "node:fs";
import { CASES } from "../app/ds-gallery.js";

const APP = new URL("../app/", import.meta.url);
const CSS = readFileSync(new URL("ds.css", APP), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

const cssClasses = new Set([...CSS.matchAll(/\.(ds-[a-z0-9_-]+)/g)].map((m) => m[1]));
const htmlClasses = new Set(CASES.flatMap((c) => [...c.html.matchAll(/class="([^"]*)"/g)]
  .flatMap((m) => m[1].split(/\s+/)).filter((x) => x.startsWith("ds-"))));

test("словник не порожній (інакше рівність нижче нічого не каже)", () => {
  assert.ok(cssClasses.size > 20, `у ds.css лише ${cssClasses.size} класів`);
  assert.ok(htmlClasses.size > 20, `будівники малюють лише ${htmlClasses.size} класів`);
});

test("кожен клас ds.css хтось малює", () => {
  assert.deepEqual([...cssClasses].filter((c) => !htmlClasses.has(c)).sort(), []);
});

test("кожен клас, який малюють будівники, має правило в ds.css", () => {
  assert.deepEqual([...htmlClasses].filter((c) => !cssClasses.has(c)).sort(), []);
});

test("`data-ds-force` — лише у вітрині, не в будівниках і не в застосунку", () => {
  const files = readdirSync(APP).filter((f) => f.endsWith(".js") && f !== "ds-gallery.js");
  const bad = files.filter((f) => readFileSync(new URL(f, APP), "utf8").includes("data-ds-force"));
  assert.deepEqual(bad, []);
});
