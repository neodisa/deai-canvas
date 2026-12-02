import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

/* Публічне превʼю (`ext-shell.js`) вантажить той самий styles.css, але шаблонів кадру не знає: кожне нове правило сцени/кадру
   мусить жити під `body.dc-tpl` (клас ставить лише app.js), інакше превʼю тихо зміниться (D-11). */
const css = readFileSync(new URL("../app/styles.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim(), body: m[2] }));
const norm = (s) => s.replace(/\s+/g, " ").trim();

test("правила з --cv-vph/--cv-vps/--cv-vpl/--cv-vpmb і --island-runway — лише під body.dc-tpl (крім :root)", () => {
  const bad = rules.filter((r) => /--cv-vp(h|s|l|mb)|--island-runway/.test(r.body) && r.sel !== ":root" && !r.sel.startsWith("body.dc-tpl"));
  assert.deepEqual(bad.map((r) => r.sel), []);
});

test("базове .cv-stage без злітної смуги: превʼю лишилось як було", () => {
  const stage = rules.find((r) => r.sel === ".cv-stage");
  assert.ok(stage, ".cv-stage не знайдено");
  assert.doesNotMatch(stage.body, /padding-bottom|overflow-y:\s*auto/);
});

test("злітна смуга — рівно формула власника: острівець + чипи + 2 проміжки, із запасними значеннями токенів", () => {
  const root = rules.find((r) => r.sel === ":root" && r.body.includes("--island-runway"));
  assert.ok(root, "--island-runway не оголошено на :root");
  assert.equal(norm(root.body), "--island-runway:calc(var(--ds-h-island,36px) + var(--ds-h-island-chips,40px) + 2*var(--ds-g-5,12px))");
  assert.equal(css.match(/--island-runway\s*:/g).length, 1, "смуга статична: одне оголошення, жодних станових перевизначень");
});

test("сцена під body.dc-tpl: статична смуга, прокрутка по вертикалі, стабільний жолоб", () => {
  const st = rules.find((r) => r.sel === "body.dc-tpl .cv-stage");
  assert.ok(st);
  assert.match(st.body, /padding-bottom:\s*var\(--island-runway\)/);
  assert.match(st.body, /overflow-y:\s*auto/);
  assert.match(st.body, /scrollbar-gutter:\s*stable/);
  assert.ok(rules.some((r) => r.sel === "body.dc-tpl .cv-frame" && /height:\s*calc\(100% \+ var\(--island-runway\)\)/.test(r.body)), "заповнення теж має смугу");
});

test("кадр під масштабом: transform scale з початком у лівому верхньому куті", () => {
  const fr = rules.find((r) => r.sel === "body.dc-tpl.vp-fixed .cv-frame");
  assert.ok(fr);
  assert.match(fr.body, /transform:\s*scale\(var\(--cv-vps,1\)\)/);
  assert.match(fr.body, /transform-origin:\s*0 0/);
  assert.match(fr.body, /margin-bottom:\s*var\(--cv-vpmb/);
});

test("дропдаун шаблонів ніколи не ховається контейнерним запитом", () => {
  assert.deepEqual(rules.filter((r) => /\.vp-dd/.test(r.sel) && /display:\s*none/.test(r.body)).map((r) => r.sel), []);
});
