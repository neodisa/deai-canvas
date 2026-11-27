/**
 * Проводка `runShoot` → `captureGeo` (флоу 2, етап А): справжня зйомка по справжньому серверу інструмента пише `*.geo.json`
 * версії 3, а посилання між сторінками ітерації несуть id сторінки-цілі. Ловить: `runShoot` не передав розпізнавач
 * посилань, або передав порожнє дерево — тоді `links` порожні, хоч сторінки лінкуються.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

import { chromium } from "playwright";

import { runShoot } from "../../bin/shoot.mjs";
import { startServer, taskFixture } from "./fixture.mjs";

const PORT_BASE = 56100;

const PAGE = (id) => `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body style="margin:20px;height:1200px">
<div style="height:180px;background:repeating-linear-gradient(37deg,#e11 0 10px,#18a 10px 20px,#2c3 20px 30px,#fd0 30px 40px)"></div>
<h1>${id}</h1>
${id === "holovna" ? `<a href="../poshuk/index.html">До пошуку</a>
<a href="https://example.com/">Зовні</a>
<button data-flow-el="go" data-flow-role="go" style="width:100px;height:30px">Go</button>` : `<a href="../holovna/">Назад</a>`}
</body></html>`;

test("runShoot пише geo.json v3 з посиланнями між сторінками й розміченими елементами", async (t) => {
  const { dir, it1 } = taskFixture({ html: PAGE });
  const { child, url } = await startServer(dir, { portBase: PORT_BASE });
  t.after(() => child.kill());
  const report = await runShoot({ dir: it1, it: "it1", url, all: true, now: "26.11.2026 12:00",
    launch: () => chromium.launch(), onProgress: () => {} });
  assert.deepEqual(report.failed, [], JSON.stringify(report.failed));
  const read = (id) => JSON.parse(readFileSync(path.join(it1, "shots", `${id}.geo.json`), "utf8"));
  const a = read("holovna"), b = read("poshuk");
  assert.equal(a.v, 3);
  assert.deepEqual(a.links.map((l) => [l.to, l.text]), [["poshuk", "До пошуку"]]);
  assert.deepEqual(b.links.map((l) => [l.to, l.text]), [["holovna", "Назад"]]);
  assert.equal(a.flow.go.role, "go");
  assert.equal(a.flow.go.r.length, 4);
});
