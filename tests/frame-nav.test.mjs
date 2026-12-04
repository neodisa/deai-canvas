import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { assetsPageOf, isCommentedBase } from "../app/frame-nav.js";

const PAGES = [
  { id: "main", name: "Головна" },
  { id: "holovna", name: "Головна", children: [{ id: "st", name: "Стан", kind: "state" }] },
  { id: "grp", name: "Тека", kind: "folder", children: [{ id: "inner", name: "Вкладена" }] },
  { id: "my page", name: "Пробіл" },
];

test("збіг: <id>/index.html і <id>/", () => {
  assert.equal(assetsPageOf("/it-assets/it1/holovna/index.html", "it1", PAGES), "holovna");
  assert.equal(assetsPageOf("/it-assets/it1/holovna/", "it1", PAGES), "holovna");
  assert.equal(assetsPageOf("/it-assets/it1/inner/index.html", "it1", PAGES), "inner");
});

test("неявна main: корінь ітерації", () => {
  assert.equal(assetsPageOf("/it-assets/it1/index.html", "it1", PAGES), "main");
  assert.equal(assetsPageOf("/it-assets/it1/", "it1", PAGES), "main");
});

test("стан відкривається, як і сторінка: клік по ньому в дереві теж відкриває його кадр", () => {
  assert.equal(assetsPageOf("/it-assets/it1/st/index.html", "it1", PAGES), "st");
  assert.equal(assetsPageOf("/it-assets/it1/st/", "it1", PAGES), "st");
  // легасі-стан без `kind` (дитина сторінки) — теж стан
  const legacy = [{ id: "p", name: "P", children: [{ id: "empty", name: "Порожньо" }] }];
  assert.equal(assetsPageOf("/it-assets/it1/empty/index.html", "it1", legacy), "empty");
});

test("інша ітерація, невідомий id і тека — null", () => {
  assert.equal(assetsPageOf("/it-assets/it2/holovna/index.html", "it1", PAGES), null);
  assert.equal(assetsPageOf("/it-assets/it2/st/index.html", "it1", PAGES), null);
  assert.equal(assetsPageOf("/it-assets/it1/nope/index.html", "it1", PAGES), null);
  assert.equal(assetsPageOf("/it-assets/it1/grp/index.html", "it1", PAGES), null);
});

test("закодований сегмент декодується", () => {
  assert.equal(assetsPageOf("/it-assets/it1/my%20page/index.html", "it1", PAGES), "my page");
});

test("зламане кодування й зайва глибина — null", () => {
  assert.equal(assetsPageOf("/it-assets/it1/holovna%E0%A4%A/index.html", "it1", PAGES), null);
  assert.equal(assetsPageOf("/it-assets/it1/holovna/x/index.html", "it1", PAGES), null);
  assert.equal(assetsPageOf("/it-assets/it1/holovna/style.css", "it1", PAGES), null);
  assert.equal(assetsPageOf("/commented", "it1", PAGES), null);
  assert.equal(assetsPageOf("/it-assets/it1/holovna/index.html", "it1", null), null);
});

import { followDecision, hashFor } from "../app/frame-nav.js";

test("followDecision: до 3 переходів за 3 с дозволено, четвертий — ні, вікно зсувається", () => {
  let st = [];
  for (const now of [0, 100, 200]) {
    const d = followDecision(st, now);
    assert.equal(d.follow, true);
    st = d.stamps;
  }
  const d4 = followDecision(st, 300);
  assert.equal(d4.follow, false);
  assert.equal(followDecision(d4.stamps, 3500).follow, true, "після вікна знову можна");
  assert.deepEqual(followDecision([], 5).stamps, [5]);
});

test("hashFor: хвіст лише для тієї самої ітерації й сторінки", () => {
  const p = { it: "it1", page: "poshuk", hash: "#sec" };
  assert.equal(hashFor(p, "it1", "poshuk"), "#sec");
  assert.equal(hashFor(p, "it1", "holovna"), "");
  assert.equal(hashFor(p, "it2", "poshuk"), "");
  assert.equal(hashFor(null, "it1", "poshuk"), "");
});

/* Слід замка (T2): один запис у кільці помилок рівно на межі «замок вимкнено → ввімкнено». `fd` рахується лише коли замок для цього
   ключа ще НЕ ввімкнений, тож гілка `!fd.follow` — і є ця межа; нове місце виклику (поза нею) множило б записи на кожному завантаженні. */
test("слід замка: pushErrRing викликається один раз і лише в гілці `!fd.follow`", () => {
  const src = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");
  const SHAPE = "pushErrRing({ message: 'frame-nav: redirect-loop guard on' })";   // простий літерал: без конкатенації з id
  assert.equal(src.split(SHAPE).length - 1, 1, "рівно один виклик точної форми " + SHAPE);
  assert.equal(src.split("redirect-loop guard on").length - 1, 1, "текст сліду зустрічається один раз");
  const edge = src.match(/if \(fd\) \{[^\n]*\}[^\n]*\n/);
  assert.ok(edge, "рядок із `if (fd) {…}` не знайдено: його переформатували — онови цей охоронець (навмисна сигналізація)");
  assert.match(edge[0], /if \(!fd\.follow\) \{[^}]*followLatchKey = latchKey;[^}]*pushErrRing\(/, "слід мусить бути в гілці `!fd.follow` поряд із `followLatchKey = latchKey`; якщо рядок замка переформатовано — онови охоронець");
  assert.doesNotMatch(edge[0], /(id|task|picked|iteration|latchKey)[^;]*redirect-loop/i, "у повідомленні нема ідентифікаторів");
});

/* «В Figma» на сирій сторінці (рішення власника 04.12): стан `frameRaw` — «у рамці зараз не живий макет Deai». Ставить його обробник
   `load` (чужий документ — так; інакше `!commented`, але ПІСЛЯ гілки повернення на `/commented`, щоб сирий файл сторінки дерева не
   блимав вимкненою кнопкою); `applyMode` скидає його з перемальовкою, коли веде рамку на `/commented` (`render` малює смугу ДО
   `applyMode`, тож тихе скидання лишило б кнопку вимкненою). Смуга й ⌘K беруть його з `barState`. */
test("frameRaw: обробник load ставить, applyMode скидає з перемальовкою, barState і paletteState несуть", () => {
  const src = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");
  assert.match(src, /function setFrameRaw\(v\) \{ if \(frameRaw === v\) return; frameRaw = v; paintBar\(\); \}/);
  const load = src.slice(src.indexOf("let followStamps = [];"), src.indexOf("/** Увімкнути/вимкнути чистий перегляд"));
  assert.match(load, /catch \(e\) \{\s*setFrameRaw\(true\);[^\n]*\n\s*dropFrameCmt\(\);/, "чужий документ — сира рамка");
  const follow = load.indexOf("navigating(() => render());");
  const mark = load.indexOf("setFrameRaw(!commented);");
  assert.ok(follow > 0 && mark > follow, "setFrameRaw(!commented) — після гілки повернення на /commented");
  const a0 = src.indexOf("function applyMode(");
  const apply = src.slice(a0, src.indexOf("\nfunction ", a0 + 1));   // тіло до наступної функції верхнього рівня, без межі в знаках
  assert.match(apply, /frame\.src = \(picked && pickedPage\)[\s\S]*?setFrameRaw\(false\);/, "applyMode скидає frameRaw із перемальовкою");
  assert.doesNotMatch(apply, /frameRaw = false/, "тихе скидання лишило б кнопку вимкненою");
  const bar = src.slice(src.indexOf("function barState()"), src.indexOf("function paletteState()"));
  assert.match(bar, /\n    frameRaw,\n/);
  const pal = src.slice(src.indexOf("function paletteState()"), src.indexOf("function paletteState()") + 1500);
  assert.match(pal, /frameRaw: st\.frameRaw,/);
});

test("isCommentedBase: база макета цієї ітерації, у т.ч. вкладена сторінка", () => {
  assert.equal(isCommentedBase("http://127.0.0.1:1/it-assets/it1/alpha/", "it1"), true);
  assert.equal(isCommentedBase("http://127.0.0.1:1/it-assets/it1/alpha/sub/", "it1"), true);
});

test("isCommentedBase: чужа ітерація, префікс-збіг, не it-assets, порожнє й сміття — false", () => {
  assert.equal(isCommentedBase("http://127.0.0.1:1/it-assets/it2/alpha/", "it1"), false);
  assert.equal(isCommentedBase("http://127.0.0.1:1/it-assets/it10/alpha/", "it1"), false, "it1 не збігається з it10");
  assert.equal(isCommentedBase("http://127.0.0.1:1/commented", "it1"), false);
  assert.equal(isCommentedBase("http://127.0.0.1:1/other/it-assets/it1/", "it1"), false);
  assert.equal(isCommentedBase(undefined, "it1"), false);
  assert.equal(isCommentedBase("", "it1"), false);
  assert.equal(isCommentedBase("не url", "it1"), false);
  assert.equal(isCommentedBase("http://127.0.0.1:1/it-assets/it1/alpha/", ""), false);
});

test("isCommentedBase: юнікодний id ітерації у %-кодованій базі; без завершального слеша — false", () => {
  assert.equal(isCommentedBase("http://127.0.0.1:1/it-assets/%D1%96%D1%82%D0%B5%D1%801/alpha/", "ітер1"), true);
  assert.equal(isCommentedBase("http://127.0.0.1:1/it-assets/%D1%96%D1%82%D0%B5%D1%801/alpha/", "it1"), false);
  assert.equal(isCommentedBase("http://127.0.0.1:1/it-assets/it10/alpha/", "it1"), false);
  assert.equal(isCommentedBase("http://127.0.0.1:1/it-assets/it1", "it1"), false);
  assert.equal(isCommentedBase("http://127.0.0.1:1/it-assets/%E0%A4%A/", "it1"), false, "зламане %-кодування");
});
