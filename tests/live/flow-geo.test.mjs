import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";

import { chromium } from "playwright";

import { captureGeo, GEO_VERSION, itAssetsPath } from "../../bin/shots-geo.mjs";

const SIGNUP = "/it-assets/it3/signup/index.html";
const linkTo = (p) => (itAssetsPath(p) === SIGNUP ? "signup" : null);

/* Сторінки віддаються ЗІ СПРАВЖНЬОГО http-сервера (як у runShoot): `page.setContent` дає `location.origin === "null"`, і
   перевірка «те саме походження» на ньому нічого б не доводила. Тіло — те, що поклали в `current`. */
let browser, server, ORIGIN, current = "";
test.before(async () => {
  browser = await chromium.launch();
  server = createServer((req, res) => { res.writeHead(200, { "content-type": "text/html; charset=utf-8" }); res.end(current); });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  ORIGIN = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => { await browser?.close(); await new Promise((ok) => server?.close(ok)); });

async function open(body, { style = "margin:20px" } = {}) {
  current = `<!DOCTYPE html><html><head><meta charset="utf-8"><base href="/t/x/it-assets/it3/home/"></head>
<body style="${style}">${body}</body></html>`;
  const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
  await page.goto(`${ORIGIN}/t/x/it-assets/it3/home/`, { waitUntil: "load" });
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

test("чужі посилання не беруться: інше походження, protocol-relative, javascript:/tel:; свої (відносне й абсолютне) — беруться", async () => {
  const page = await open(`
<a href="https://evil.example/it-assets/it3/signup/index.html">ext</a>
<a href="//evil.example/it-assets/it3/signup/index.html">proto-rel</a>
<a href="javascript:/it-assets/it3/signup/index.html">js</a>
<a href="tel:/it-assets/it3/signup/index.html">tel</a>
<a href="${ORIGIN}${SIGNUP}">abs-same</a>
<a href="${SIGNUP}#x">path-abs</a>
<a href="../signup/index.html">rel</a>`);
  try {
    const geo = await captureGeo(page, { linkTo });
    assert.deepEqual(geo.links.map((l) => l.text).sort(), ["abs-same", "path-abs", "rel"]);
    assert.ok(geo.links.every((l) => l.to === "signup"));
  } finally { await page.close(); }
});

test("прихований елемент лишає запис без прямокутника: display:none і нульова ширина → r:null", async () => {
  const page = await open(`
<button data-flow-el="gone" data-flow-role="go" style="display:none">x</button>
<button data-flow-el="thin" data-flow-role="go" style="width:0;height:30px;padding:0;border:0">y</button>
<button data-flow-el="ok" data-flow-role="go" style="width:50px;height:20px">z</button>`);
  try {
    const { flow } = await captureGeo(page);
    assert.equal(flow.gone.r, null); assert.equal(flow.gone.role, "go");
    assert.equal(flow.thin.r, null);
    assert.equal(flow.ok.r.length, 4);
  } finally { await page.close(); }
});

test("дубль імені: перший ВИДИМИЙ виграє; якщо видимого нема — перший, з r:null", async () => {
  const page = await open(`
<div data-flow-el="m" data-flow-role="exit" style="display:none">mobile</div>
<div data-flow-el="m" data-flow-role="go" style="width:90px;height:30px">desktop</div>
<div data-flow-el="n" data-flow-role="input" style="display:none">a</div>
<div data-flow-el="n" data-flow-role="go" style="display:none">b</div>`);
  try {
    const { flow } = await captureGeo(page);
    assert.equal(flow.m.role, "go"); assert.equal(flow.m.r[2], 90);
    assert.equal(flow.n.role, "input"); assert.equal(flow.n.r, null);
  } finally { await page.close(); }
});

test("імена з Object.prototype (constructor, __proto__, toString) виживають і в JSON", async () => {
  const page = await open(["constructor", "__proto__", "toString"].map((n) =>
    `<i data-flow-el="${n}" data-flow-role="go" style="display:block;width:10px;height:10px"></i>`).join(""));
  try {
    const geo = await captureGeo(page);
    for (const n of ["constructor", "__proto__", "toString"]) assert.equal(geo.flow[n].role, "go", n);
    const back = JSON.parse(JSON.stringify(geo));
    assert.deepEqual(Object.keys(back.flow).sort(), ["__proto__", "constructor", "toString"]);
  } finally { await page.close(); }
});

test("стелі flow: 600 імен → 500; імʼя довше за 128 пропущено (не обрізано); роль ≤ 32", async () => {
  const long = "n".repeat(129);
  const items = Array.from({ length: 600 }, (_, i) => `<i data-flow-el="e${i}" style="display:block;width:5px;height:5px"></i>`).join("");
  const page = await open(`<i data-flow-el="${long}" style="display:block;width:5px;height:5px"></i>
<i data-flow-el="r" data-flow-role="${"x".repeat(50)}" style="display:block;width:5px;height:5px"></i>${items}`);
  try {
    const { flow } = await captureGeo(page);
    assert.equal(Object.keys(flow).length, 500);
    assert.ok(!(long in flow) && !(long.slice(0, 128) in flow));
    assert.equal(flow.r.role.length, 32);
    assert.ok("e0" in flow && !("e599" in flow), "перші виграють");
  } finally { await page.close(); }
});

test("координати документні: після scrollTo(0,200) і всередині вкладеної прокрутки", async () => {
  const page = await open(`<div style="height:1000px"></div>
<button data-flow-el="low" style="display:block;width:50px;height:20px">q</button>
<div id="sc" style="height:100px;overflow:auto;width:200px"><div style="height:300px"></div>
<button data-flow-el="inner" style="display:block;width:30px;height:10px">w</button><div style="height:300px"></div></div>`);
  try {
    const before = (await captureGeo(page)).flow;
    await page.evaluate(() => window.scrollTo(0, 200));
    const after = (await captureGeo(page)).flow;
    assert.deepEqual(after.low.r, before.low.r, "прокрутка вікна не зсуває документні координати");
    assert.equal(after.low.r[1], 1020);
    await page.evaluate(() => { document.getElementById("sc").scrollTop = 250; });
    const nested = (await captureGeo(page)).flow;
    assert.equal(nested.inner.r[1], before.inner.r[1] - 250, "у вкладеній прокрутці — від документа, з урахуванням її зсуву");
  } finally { await page.close(); }
});
