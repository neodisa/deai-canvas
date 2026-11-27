/**
 * Геометрія кадру v3 (флоу 2, етап А): розмічені елементи (`data-flow-el`/`data-flow-role`) і посилання на сторінки
 * ітерації. Без сервера канваса — Chromium і `page.setContent`, як `commenter-shot-real.test.mjs`; скрипт якоря
 * `captureGeo` читає з диска.
 */
import assert from "node:assert/strict";
import test from "node:test";

import { chromium } from "playwright";

import { captureGeo, GEO_VERSION, itAssetsPath } from "../../bin/shots-geo.mjs";

const BASE = "http://127.0.0.1:9/t/x/it-assets/it3/home/";
const SIGNUP = "/it-assets/it3/signup/index.html";
const linkTo = (p) => (itAssetsPath(p) === SIGNUP ? "signup" : null);

let browser;
test.before(async () => { browser = await chromium.launch(); });
test.after(async () => { await browser?.close(); });

async function open(body) {
  const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
  await page.setContent(`<!DOCTYPE html><html><head><meta charset="utf-8"><base href="${BASE}"></head>
<body style="margin:20px">${body}</body></html>`, { waitUntil: "load" });
  return page;
}

const FIXTURE = `
<button data-flow-el="save" data-flow-role="go" style="width:120px;height:40px">Save</button>
<input data-flow-el="amount" data-flow-role="input" style="width:100px;height:30px">
<span data-flow-el="save" data-flow-role="exit">дубль</span>
<a href="../signup/index.html">Sign up</a>
<a href="../signup/index.html">Sign up</a>
<a href="../ghost/">Ghost</a>
<a href="https://example.com/">Ext</a>`;

test("v3: розмічені елементи й посилання на сторінки; дубль імені — перший виграє; дубль посилання — один запис", async () => {
  const page = await open(FIXTURE);
  try {
    const geo = await captureGeo(page, { linkTo });
    assert.equal(geo.v, GEO_VERSION);
    assert.equal(geo.v, 3);
    assert.equal(geo.flow.save.role, "go", "перший елемент із ім'ям виграє");
    assert.equal(geo.flow.amount.role, "input");
    for (const n of ["save", "amount"]) {
      const r = geo.flow[n].r;
      assert.equal(r.length, 4);
      assert.ok(r.every(Number.isInteger), `${n}: цілі числа`);
      assert.ok(r[2] > 0 && r[3] > 0, `${n}: ненульовий розмір`);
    }
    assert.equal(geo.links.length, 1, "лише внутрішня сторінка, без дубля");
    assert.equal(geo.links[0].to, "signup");
    assert.equal(geo.links[0].text, "Sign up");
    assert.equal(geo.links[0].r.length, 4);
    assert.ok(geo.links[0].r[2] > 0);
  } finally { await page.close(); }
});

test("без linkTo посилань немає — краще порожньо, ніж шляхи, яких ніхто не прочитає", async () => {
  const page = await open(FIXTURE);
  try {
    const geo = await captureGeo(page);
    assert.deepEqual(geo.links, []);
    assert.equal(geo.flow.save.role, "go");
  } finally { await page.close(); }
});

test("стеля прийнятих: 400 посилань на одну сторінку з різним текстом → рівно 300", async () => {
  const many = Array.from({ length: 400 }, (_, i) => `<a href="../signup/index.html">L${i}</a>`).join("");
  const page = await open(many);
  try {
    const geo = await captureGeo(page, { linkTo });
    assert.equal(geo.links.length, 300);
  } finally { await page.close(); }
});

test("стеля рахує ПРИЙНЯТІ, а не сирі: 350 зовнішніх перед одним внутрішнім — внутрішнє лишається", async () => {
  const ext = Array.from({ length: 350 }, (_, i) => `<a href="https://example.com/n${i}">E${i}</a>`).join("");
  const page = await open(`${ext}<a href="../signup/index.html">Sign up</a>`);
  try {
    const geo = await captureGeo(page, { linkTo });
    assert.deepEqual(geo.links.map((l) => l.to), ["signup"]);
  } finally { await page.close(); }
});
