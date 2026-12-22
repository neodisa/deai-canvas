/* Острівець, етап B1: верхня секція (`setIslandTop`) — розмітка, вирізка `clip-path`, хореографія відкриття й закриття на підробленому острівці
   (`_fake-island.mjs`): тривалості й криві з токенів, «менше руху» — окремий шлях, перервані анімації закінчуються правильним кінцевим станом
   (жодного залишеного `clip-path`, `data-top` чи секції), фокус, сховане вікно, запасний таймер. Справжні розміри й кадри — живий `island-b1`. */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { islandHTML, setIslandTop, topClip } from "../app/ds-island.js";
import { CURVES, DURATIONS } from "../app/motion.js";
import { CASES } from "../app/ds-gallery.js";
import { fakeIsland, SMALL, BIG } from "./_fake-island.mjs";

const CSS = readFileSync(new URL("../app/ds.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const curve = (n) => `cubic-bezier(${CURVES[n].join(",")})`;
const topOf = (f) => f.island.children.find((c) => c.className === "ds-island__top");
const CLIP_OPEN = "inset(100px 90px 0px 90px round 18px)";      // мала рамка (100…480 × 500…536) у великій (10…570 × 400…536)
const FULL = "inset(0px round 18px)";

test("topClip: відступи рамки від країв великої, px, не менше нуля, з радіусом", () => {
  assert.equal(topClip(SMALL.island, BIG.island, "18px"), CLIP_OPEN);
  assert.equal(topClip(BIG.island, BIG.island, "0px"), "inset(0px 0px 0px 0px round 0px)");
  assert.equal(topClip({ left: 5, top: 5, right: 95, bottom: 45 }, { left: 10, top: 10, right: 90, bottom: 40 }, "4px"), "inset(0px 0px 0px 0px round 4px)", "менше нуля — нуль");
  assert.equal(topClip({ left: 10.123, top: 0, right: 20, bottom: 10 }, { left: 0, top: 0, right: 20, bottom: 10 }, "1px"), "inset(0px 0px 0px 10.12px round 1px)");
});

test("islandHTML з `topHTML`: секція першою, `data-top=\"open\"` на корені; без неї — як було", () => {
  const html = islandHTML({ toolsHTML: "<b>T</b>", topHTML: "<i>C</i>" });
  assert.equal(html, '<div class="ds-island" data-tip-side="above" data-top="open"><div class="ds-island__top"><i>C</i></div><div class="ds-island__row"><div class="ds-island__tools"><b>T</b></div></div></div>');
  assert.doesNotMatch(islandHTML({ toolsHTML: "" }), /data-top|ds-island__top/);
});

test("відкриття: острівець одразу повний; маска від малої рамки до повної (крок 3, ease-out, радіус із `--_r`); діти доїжджають на поміряні −24 px; секція проявляється за той самий час", () => {
  const f = fakeIsland();
  const { animations, done } = setIslandTop(f.island, "<i>composer</i>", f.env);
  assert.equal(f.island.getAttribute("data-top"), "open");
  assert.equal(topOf(f).html, "<i>composer</i>");
  assert.equal(f.island.children[0], topOf(f), "секція першою в острівці");
  const [clip, a, t, fade] = animations;
  assert.deepEqual(clip.frames, [{ clipPath: CLIP_OPEN }, { clipPath: FULL }]);
  assert.deepEqual(clip.opts, { duration: DURATIONS[3], easing: curve("out") });
  assert.deepEqual(a.frames, [{ transform: "translateX(-24px)" }, { transform: "none" }]);
  assert.deepEqual(t.frames, [{ transform: "translateX(-24px)" }, { transform: "none" }]);
  assert.equal(a.el, f.agent); assert.equal(t.el, f.tools);
  assert.deepEqual(a.opts, { duration: DURATIONS[3], easing: curve("out") });
  assert.deepEqual(fade.frames, [{ opacity: 0 }, { opacity: 1 }]);
  assert.deepEqual(fade.opts, { duration: DURATIONS[3], easing: curve("out") });
  assert.equal(animations.length, 4);
  for (const x of animations) assert.equal(x.opts.fill, undefined, "відкриття не тримає кінцевий кадр: кінець — природний");
  animations.forEach((x) => x.finish());
  return done.then(() => {
    assert.ok(animations.every((x) => x.playState === "idle"), "після кінця анімації зняті: на острівці нічого не лишилось");
    assert.equal(f.island.getAttribute("data-top"), "open");
    assert.equal(topOf(f).style.display, "");
  });
});

test("закриття: мала рамка міряється без показу секції й секція повертається; маска від повної до малої (ease-in-out), секція гасне кроком 2 (ease-in); кінець — секції й `data-top` нема", async () => {
  const f = fakeIsland();
  await (() => { const r = setIslandTop(f.island, "<i>c</i>", f.env); r.animations.forEach((x) => x.finish()); return r.done; })();
  const { animations, done } = setIslandTop(f.island, null, f.env);
  assert.equal(f.island.getAttribute("data-top"), "closing", "секція ще на місці до кінця анімації");
  assert.equal(topOf(f).style.display, "", "тимчасове сховання знято");
  const [clip, a, t, fade] = animations;
  assert.deepEqual(clip.frames, [{ clipPath: FULL }, { clipPath: CLIP_OPEN }]);
  assert.deepEqual(clip.opts, { duration: DURATIONS[3], easing: curve("inOut"), fill: "forwards" });
  assert.deepEqual(a.frames, [{ transform: "none" }, { transform: "translateX(-24px)" }], "діти їдуть туди, де стануть без секції");
  assert.deepEqual(a.opts, { duration: DURATIONS[3], easing: curve("out"), fill: "forwards" });
  assert.deepEqual(fade.frames, [{ opacity: 1 }, { opacity: 0 }]);
  assert.deepEqual(fade.opts, { duration: DURATIONS[2], easing: curve("in"), fill: "forwards" });
  assert.ok(t.el === f.tools);
  animations.forEach((x) => x.finish());
  await done;
  assert.equal(topOf(f), undefined, "секцію знято");
  assert.equal(f.island.getAttribute("data-top"), null);
  assert.ok(animations.every((x) => x.playState === "idle"), "анімації зняті, `fill: forwards` нічого не тримає");
});

test("тривалості множаться на `--ds-motion` (вітрина ×4): ті самі кроки й криві", () => {
  const f = fakeIsland({ scale: 4 });
  const { animations } = setIslandTop(f.island, "x", f.env);
  assert.deepEqual(animations.map((x) => x.opts.duration), [960, 960, 960, 960]);
});

test("«менше руху»: лише згасання секції — без маски й без руху дітей; закриття теж; кінцевий стан той самий", async () => {
  const f = fakeIsland({ move: 0 });
  const open = setIslandTop(f.island, "x", f.env);
  assert.equal(open.animations.length, 1);
  assert.deepEqual(open.animations[0].frames, [{ opacity: 0 }, { opacity: 1 }]);
  assert.equal(open.animations[0].el, topOf(f));
  open.animations[0].finish(); await open.done;
  const close = setIslandTop(f.island, null, f.env);
  assert.equal(close.animations.length, 1);
  assert.deepEqual(close.animations[0].frames, [{ opacity: 1 }, { opacity: 0 }]);
  close.animations[0].finish(); await close.done;
  assert.equal(topOf(f), undefined);
  assert.equal(f.island.getAttribute("data-top"), null);
  assert.ok(f.anims().every((x) => x.playState === "idle"));
});

test("«менше руху» — системне: `matchMedia(reduce)` теж вимикає рух (через `canMove`)", () => {
  const f = fakeIsland();
  f.env.matchMedia = (q) => ({ matches: q.includes("reduce") });
  assert.equal(setIslandTop(f.island, "x", f.env).animations.length, 1);
});

test("сховане вікно: жодних анімацій — кінцевий вигляд одразу, і відкриття, і закриття; `done` виконано", async () => {
  const f = fakeIsland({ hidden: true });
  const open = setIslandTop(f.island, "x", f.env);
  assert.deepEqual(open.animations, []);
  await open.done;
  assert.equal(f.island.getAttribute("data-top"), "open");
  assert.equal(topOf(f).html, "x");
  const close = setIslandTop(f.island, null, f.env);
  assert.deepEqual(close.animations, []);
  await close.done;
  assert.equal(topOf(f), undefined);
  assert.equal(f.island.getAttribute("data-top"), null);
});

test("відкрив → закрив ще в русі: кінець — закрито; анімації відкриття зняті, їхнє `done` виконано; закриття веде з поточного місця маски", async () => {
  const f = fakeIsland();
  const open = setIslandTop(f.island, "x", f.env);
  f.island.computed.clipPath = "inset(50px 40px 0px 40px round 18px)";      // що видно зараз
  topOf(f).computed.opacity = "0.4";
  const close = setIslandTop(f.island, null, f.env);
  assert.ok(open.animations.every((x) => x.playState === "idle"), "анімації відкриття зняті");
  await open.done;
  assert.deepEqual(close.animations[0].frames[0], { clipPath: "inset(50px 40px 0px 40px round 18px)" }, "веде з видимого місця (М4)");
  assert.deepEqual(close.animations.at(-1).frames[0], { opacity: "0.4" });
  close.animations.forEach((x) => x.finish());
  await close.done;
  assert.equal(topOf(f), undefined);
  assert.equal(f.island.getAttribute("data-top"), null);
  assert.ok(f.anims().every((x) => x.playState === "idle"));
});

test("відкрив → закрив → відкрив швидко: кінець — відкрито, секція одна, з останнім вмістом; жодна анімація не лишилась", async () => {
  const f = fakeIsland();
  const a = setIslandTop(f.island, "one", f.env);
  const b = setIslandTop(f.island, null, f.env);
  const c = setIslandTop(f.island, "three", f.env);
  c.animations.forEach((x) => x.finish());
  await Promise.all([a.done, b.done, c.done]);
  assert.equal(f.island.getAttribute("data-top"), "open");
  assert.equal(f.island.children.filter((x) => x.className === "ds-island__top").length, 1);
  assert.equal(topOf(f).html, "three");
  assert.ok(f.anims().every((x) => x.playState === "idle"), "усе, що було запущено, знято");
  assert.equal(topOf(f).style.display, "");
});

test("закрив під час закриття й відкрив під час закриття: застарілий `settle` не прибирає секцію, яку вже відкрито знову", async () => {
  const f = fakeIsland();
  const o = setIslandTop(f.island, "x", f.env); o.animations.forEach((x) => x.finish()); await o.done;
  const close = setIslandTop(f.island, null, f.env);
  const reopen = setIslandTop(f.island, "again", f.env);
  close.animations.forEach((x) => x.finish());     // запізніле «finished» закриття (вже скасованого)
  await close.done;
  f.tick();                                        // і його запасний таймер
  assert.equal(f.island.getAttribute("data-top"), "open");
  assert.equal(topOf(f)?.html, "again");
  reopen.animations.forEach((x) => x.finish());
  await reopen.done;
  assert.equal(f.island.getAttribute("data-top"), "open");
  assert.equal(topOf(f).html, "again");
});

test("уже відкрито й спокійно: новий вміст замінює старий у тій самій секції, без руху", async () => {
  const f = fakeIsland();
  const o = setIslandTop(f.island, "a", f.env); o.animations.forEach((x) => x.finish()); await o.done;
  const t = topOf(f);
  const r = setIslandTop(f.island, "b", f.env);
  assert.deepEqual(r.animations, []);
  assert.equal(topOf(f), t, "той самий вузол секції");
  assert.equal(t.html, "b");
  await r.done;
});

test("вузол замість рядка: його перепідвішують (`replaceChildren`), а не перестворюють; закриття вузол не знищує", async () => {
  const f = fakeIsland();
  const node = { name: "composer" };
  const r = setIslandTop(f.island, node, f.env);
  assert.deepEqual(topOf(f).nodes, [node]);
  assert.equal(topOf(f).html, "");
  r.animations.forEach((x) => x.finish()); await r.done;
  const c = setIslandTop(f.island, null, f.env);
  c.animations.forEach((x) => x.finish()); await c.done;
  assert.deepEqual(node, { name: "composer" }, "вузол цілий: його можна повісити в панель");
});

test("зняту анімацію (`cancel` ззовні) переживаємо: кінцевий стан ставить `settle`, а не `finished`", async () => {
  const f = fakeIsland();
  const o = setIslandTop(f.island, "x", f.env); o.animations.forEach((x) => x.finish()); await o.done;
  const c = setIslandTop(f.island, null, f.env);
  c.animations.forEach((x) => x.cancel());         // вкладка скасувала анімації, як це роблять при `display: none` чи видаленні
  await c.done;
  assert.equal(topOf(f), undefined);
  assert.equal(f.island.getAttribute("data-top"), null);
});

test("запасний таймер: `finished` не прийшов (сховане вікно) — кінець настає за тривалість + запас; повторний `settle` нічого не псує", async () => {
  const f = fakeIsland();
  const o = setIslandTop(f.island, "x", f.env); o.animations.forEach((x) => x.finish()); await o.done;
  const c = setIslandTop(f.island, null, f.env);
  assert.equal(f.timers.at(-1).ms, DURATIONS[3] + 80);
  f.tick();
  await c.done;
  assert.equal(topOf(f), undefined);
  assert.equal(f.island.getAttribute("data-top"), null);
  f.tick();
  c.animations.forEach((x) => x.finish());
});

test("острівець без секції вже втратив її (зняли ззовні) до кінця закриття: кінець не кидає", async () => {
  const f = fakeIsland();
  const o = setIslandTop(f.island, "x", f.env); o.animations.forEach((x) => x.finish()); await o.done;
  const c = setIslandTop(f.island, null, f.env);
  topOf(f).remove();
  c.animations.forEach((x) => x.finish());
  await c.done;
  assert.equal(f.island.getAttribute("data-top"), null);
});

test("закрити те, чого нема: нічого не кличе й не лишає — порожній результат, `done` виконано", async () => {
  const f = fakeIsland();
  const r = setIslandTop(f.island, null, f.env);
  assert.deepEqual(r.animations, []);
  await r.done;
  assert.equal(f.island.getAttribute("data-top"), null);
  assert.deepEqual(f.anims(), []);
});

test("фокус у секції переживає вимірювання малої рамки: якщо його втрачено, повертається", async () => {
  const f = fakeIsland();
  const o = setIslandTop(f.island, "x", f.env); o.animations.forEach((x) => x.finish()); await o.done;
  const field = { focus() { f.doc.activeElement = field; } };
  topOf(f).nodes = [field];
  f.doc.activeElement = field;
  let first = true;
  const real = topOf(f).style;
  Object.defineProperty(topOf(f), "style", { get: () => real, set: () => {} });
  const origGet = f.island.getBoundingClientRect.bind(f.island);
  f.island.getBoundingClientRect = () => { if (first && real.display === "none") { first = false; f.doc.activeElement = null; } return origGet(); };
  const c = setIslandTop(f.island, null, f.env);
  assert.equal(f.doc.activeElement, field, "фокус повернуто");
  c.animations.forEach((x) => x.finish()); await c.done;
});

test("вихідний код: рух лише через `canMove`, `duration`, `cssCurve`; радіус — зі змінної острівця; кінець ставить `settle`, а не `fill`; нема голих таймерів", () => {
  const src = readFileSync(new URL("../app/ds-island.js", import.meta.url), "utf8");
  const f = src.slice(src.indexOf("export function setIslandTop("));
  assert.match(f, /const move = animated && canMove\(env\);/);
  assert.match(f, /duration\(3, scale\)/);
  assert.match(f, /duration\(2, scale\)/);
  for (const n of ["out", "inOut", "in"]) assert.match(f, new RegExp(`cssCurve\\("${n}"\\)`));
  assert.match(f, /getPropertyValue\("--_r"\)\.trim\(\) \|\| "0px"/);
  assert.doesNotMatch(f, /\b18px\b|\b24px\b|\b240\b|\b160\b|cubic-bezier|ease-/, "жодного літерала радіуса, відстані, часу чи кривої");
  assert.doesNotMatch(f, /(^|[^.\w])setTimeout\(|clearTimeout\(/, "таймери — лише з середовища");
  assert.match(f, /Promise\.allSettled\(anims\.map\(\(a\) => a\.finished\)\)\.then\(\(\) => settle\(\)\);/);
  assert.match(f, /if \(!superseded && run\.gen !== gen\) return;/);
  const opening = f.slice(f.indexOf("if (open) {\n      let top = top0;"), f.indexOf("} else {\n      const top = top0;"));
  assert.ok(opening.length > 200);
  assert.doesNotMatch(opening, /fill: "forwards"/, "відкриття нічого не тримає");
});

test("CSS секції: острівець у повному розмірі лише з `data-top`, ширина — токеном-змінною, ряд по центру, радіус верху — `--_r`", () => {
  assert.match(CSS, /\.ds-island\[data-top\]\{--_top-w:var\(--ds-w-top\);width:var\(--_top-w\)\}/);   // B3a: ширина — токен `--ds-w-top` (560 px), а не літерал у правилі
  assert.match(CSS, /\.ds-island\[data-top\]>\.ds-island__row\{justify-content:center\}/);
  assert.match(CSS, /\.ds-island__top\{[^}]*border-radius:var\(--_r\) var\(--_r\) 0 0/);
});

test("вітрина: острівець із верхньою секцією — `data-top=\"open\"`, секція першою", () => {
  const c = CASES.find((x) => x.component === "island" && x.variant === "top");
  assert.match(c.html, /^<div class="ds-island" data-tip-side="above" data-state="idle" data-top="open"><div class="ds-island__top">/);
});
