/**
 * Острівець у тісному вікні (B2b, Task 5): чисті `island-fit.js` і стежник `watchIsland` (`island-host.js`) на підробках середовища; стилі — перевірка тексту.
 * Вигляд на 420, 760, 1280, поруч з відкритою панеллю й у короткому вікні — `tests/live/island-narrow.test.mjs`.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { BASE_LIFT, NARROW_OFF, NARROW_ON, liftOf, narrowOf } from "../app/island-fit.js";
import { islandAgentModel } from "../app/island-agent.js";
import { setLang, t } from "../app/i18n.js";
import { mountIsland, remountIfLangChanged, watchIsland } from "../app/island-host.js";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "");
const rulesOf = (f) => [...strip(read(f)).matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim(), body: m[2] }));

test("вузький: менше NARROW_ON; з гістерезисом — вузький лишається вузьким до NARROW_OFF (на межі не миготить)", () => {
  assert.ok(NARROW_ON < NARROW_OFF);
  for (const w of [320, 420, 639]) assert.equal(narrowOf(w, false), true, String(w));
  for (const w of [640, 760, 1280]) assert.equal(narrowOf(w, false), false, String(w));
  assert.equal(narrowOf(660, true), true, "уже вузький: 660 ще вузький");
  assert.equal(narrowOf(NARROW_OFF, true), false);
  assert.equal(narrowOf(660, false), false, "ще не вузький: 660 не вузький");
  for (const bad of [0, -5, NaN, undefined, null, "x"]) assert.equal(narrowOf(bad, true), false, String(bad));
});

test("підйом тостів: острівець у базовому стані — 0; композер угору — на скільки він вищий; картки вище композера — до їхнього верху; ніколи не мінус", () => {
  const vh = 900;
  assert.equal(liftOf({ vh, islandTop: vh - BASE_LIFT }), 0, "базовий стан");
  assert.equal(liftOf({ vh, islandTop: vh - BASE_LIFT - 120 }), 120, "композер угору");
  assert.equal(liftOf({ vh, islandTop: vh - BASE_LIFT - 120, cardsTop: vh - BASE_LIFT - 300 }), 300, "картки вище композера");
  assert.equal(liftOf({ vh, islandTop: vh - BASE_LIFT - 120, cardsTop: vh - BASE_LIFT - 10 }), 120, "картки нижче верху композера не рахуються");
  assert.equal(liftOf({ vh, islandTop: vh + 100 }), 0, "острівець нижче базового — не мінус");
  assert.equal(liftOf({ vh, islandTop: 0, islandHeight: 0 }), 0, "острівця не видно (display:none) — підйому нема");
  for (const bad of [{}, { vh: NaN, islandTop: 1 }, { vh: 900, islandTop: "x" }, undefined]) assert.equal(liftOf(bad), 0);
  assert.equal(liftOf({ vh, islandTop: vh - BASE_LIFT - 50, cardsTop: NaN }), 50, "сміття замість верху карток ігнорується");
  /* tidy: рахуються лише справжні скінченні ЧИСЛА (`Number("")` = 0, `Number(true)` = 1, `Number(null)` = 0 дали б вигаданий підйом) */
  const near = vh - BASE_LIFT - 50;
  for (const junk of ["", "100", true, false, [], {}, Infinity, -Infinity, undefined]) assert.equal(liftOf({ vh, islandTop: near, cardsTop: junk }), 50, `верх карток ${JSON.stringify(junk)} ігнорується`);
  for (const junk of ["900", "", null, true, [], Infinity, undefined]) assert.equal(liftOf({ vh: junk, islandTop: near }), 0, `висота вікна ${JSON.stringify(junk)}`);
  for (const junk of ["850", "", null, true, [], Infinity]) assert.equal(liftOf({ vh, islandTop: junk }), 0, `верх острівця ${JSON.stringify(junk)}`);
  for (const junk of ["44", "", null, true, Infinity, 0, -1]) assert.equal(liftOf({ vh, islandTop: near, islandHeight: junk }), 0, `висота острівця ${JSON.stringify(junk)}`);
  assert.equal(liftOf({ vh, islandTop: near, cardsTop: 0 }), vh - BASE_LIFT, "нуль — справжнє число: картки при самому верху вікна");
});

/** Підробне середовище: хост з вікном, документ зі стилем `<html>`, спостерігач, що викликається вручну. */
function env({ w = 1280, h = 900, islandTop = 850, islandH = 44, cards = 0, cardsTop = 600, topH = 0, chipsH = 0 } = {}) {
  const attrs = new Set(), vars = {}, listeners = [], observed = [];
  const top = topH ? { getBoundingClientRect: () => ({ height: topH }) } : null;
  const sizes = { sw: 300, cw: 300 };   // `scrollWidth` / `clientWidth` острівця; переповнення дає лише показане слово (атрибут знято)
  const isl = { hasAttribute: (n) => attrs.has(n), setAttribute: (n) => attrs.add(n), removeAttribute: (n) => attrs.delete(n), querySelector: (s) => (s === ":scope > .ds-island__top" ? top : s === ":scope > .ds-island__chips" && chipsH ? { getBoundingClientRect: () => ({ height: chipsH }) } : null),
    get scrollWidth() { return attrs.has("data-narrow") ? Math.min(sizes.sw, sizes.cw) : sizes.sw; }, get clientWidth() { return sizes.cw; } };
  const host = { __fit: null, parentElement: { clientWidth: w }, querySelector: (s) => (s === ".ds-island" ? isl : null), getBoundingClientRect: () => ({ top: islandTop, height: islandH }) };
  const cardsEl = { childElementCount: cards, getBoundingClientRect: () => ({ top: cardsTop, height: 200 }) };   // вузол без карток теж має висоту: рахувати його чи ні вирішує лише число дітей
  const win = { innerWidth: w, innerHeight: h, addEventListener: (n, f) => listeners.push([n, f]), removeEventListener: (n, f) => { const i = listeners.findIndex((x) => x[0] === n && x[1] === f); if (i >= 0) listeners.splice(i, 1); } };
  const doc = { documentElement: { style: { setProperty: (k, v) => { vars[k] = v; }, removeProperty: (k) => { delete vars[k]; } } } };
  let cb = null;
  const observe = class { constructor(f) { cb = f; } observe(el) { observed.push(el); } disconnect() { observed.length = 0; } };
  return { host, cardsEl, win, doc, observe, attrs, vars, sizes, listeners, observed, fire: () => cb(), set: (o) => { Object.assign(host.parentElement, o.w ? { clientWidth: o.w } : {}); if (o.islandTop !== undefined) host.getBoundingClientRect = () => ({ top: o.islandTop, height: islandH }); if (o.cardsTop !== undefined) cardsEl.getBoundingClientRect = () => ({ top: o.cardsTop, height: 200 }); if (o.cards !== undefined) cardsEl.childElementCount = o.cards; } };
}

test("watchIsland: ставить data-narrow на `.ds-island` за шириною хоста, знімає, коли вікно розширилось; --island-lift і --island-top-h — на <html>", () => {
  const e = env({ w: 420 });
  const fit = watchIsland(e.host, { cards: e.cardsEl, win: e.win, doc: e.doc, observe: e.observe });
  assert.equal(e.attrs.has("data-narrow"), true);
  assert.equal(e.vars["--island-lift"], "0px");
  assert.equal(e.vars["--island-top-h"], "0px");
  e.set({ w: 760 }); fit.measure();
  assert.equal(e.attrs.has("data-narrow"), false);
  e.set({ w: 662 }); fit.measure();
  assert.equal(e.attrs.has("data-narrow"), false, "662 після широкого — ще не вузький");
  e.set({ w: 420 }); fit.measure();
  e.set({ w: 662 }); fit.measure();
  assert.equal(e.attrs.has("data-narrow"), true, "662 після вузького — ще вузький (гістерезис)");
});

test("watchIsland: рядок чипів (done) не дає підйому: тост над ними піднімає CSS, `--island-lift` рахує лише композер і картки", () => {
  const e = env({ islandTop: 850 - 40, islandH: 84, chipsH: 40 });
  watchIsland(e.host, { cards: e.cardsEl, win: e.win, doc: e.doc, observe: e.observe });
  assert.equal(e.vars["--island-lift"], "0px", "острівець виріс на рядок чипів — підйом лишається 0, інакше тост піднято двічі");
  const c = env({ islandTop: 850 - 40 - 120, islandH: 204, chipsH: 40 });
  watchIsland(c.host, { cards: c.cardsEl, win: c.win, doc: c.doc, observe: c.observe });
  assert.equal(c.vars["--island-lift"], "120px", "композер над чипами: рахується лише він");
  const n = env({ islandTop: 850 - 40, islandH: 84 });
  watchIsland(n.host, { cards: n.cardsEl, win: n.win, doc: n.doc, observe: n.observe });
  assert.equal(n.vars["--island-lift"], "40px", "те саме зміщення без рядка чипів — це підйом");
});

test("watchIsland: слово спокою згортається й тоді, коли вміст острівця не вміщається (широке вікно), і розгортається, коли місце зʼявилось; стану за переповненням не тримається", () => {
  const e = env({ w: 1280 });
  const fit = watchIsland(e.host, { cards: e.cardsEl, win: e.win, doc: e.doc, observe: e.observe });
  assert.equal(e.attrs.has("data-narrow"), false, "вміщається — слово лишається");
  e.sizes.sw = 340; fit.measure();
  assert.equal(e.attrs.has("data-narrow"), true, "700 px з інструментом модуля: вміст ширший за острівець — слово згорнулось");
  assert.equal(e.attrs.has("data-narrow"), true, "лишається згорнутим на наступному вимірі: міряємо з показаним словом, не з уже згорнутим");
  fit.measure();
  assert.equal(e.attrs.has("data-narrow"), true);
  e.sizes.sw = 280; fit.measure();
  assert.equal(e.attrs.has("data-narrow"), false, "місце зʼявилось — слово повернулось");
  e.sizes.sw = 300; fit.measure();
  assert.equal(e.attrs.has("data-narrow"), false, "рівно вміщається — не переповнення");
  const n = env({ w: 420 });
  const f2 = watchIsland(n.host, { cards: n.cardsEl, win: n.win, doc: n.doc, observe: n.observe });
  assert.equal(n.attrs.has("data-narrow"), true, "вузьке вікно: як і раніше за шириною");
  n.sizes.sw = 100; f2.measure();
  assert.equal(n.attrs.has("data-narrow"), true, "вузьке вікно лишається вузьким і без переповнення");
});

test("watchIsland: зсув карток БЕЗ зміни набору (Esc закрив композер, зміна вікна, згортання слова) кличе `onShift`; перший вимір, поява, зникнення й той самий верх — ні", () => {
  const e = env({ cards: 1, cardsTop: 600 });
  let n = 0;
  const fit = watchIsland(e.host, { cards: e.cardsEl, onShift: () => { n += 1; }, win: e.win, doc: e.doc, observe: e.observe });
  assert.equal(n, 0, "перший вимір — не зсув");
  fit.measure();
  assert.equal(n, 0, "той самий верх — не зсув");
  e.set({ cardsTop: 640 }); fit.measure();
  assert.equal(n, 1, "верх карток змінився, набір той самий — утримання");
  e.set({ cardsTop: 640.4 }); fit.measure();
  assert.equal(n, 1, "піксельний шум (округлення) — не зсув");
  e.set({ cards: 0 }); fit.measure();
  assert.equal(n, 1, "картки зникли — це зміна набору, її тримає інший шлях");
  e.set({ cards: 1, cardsTop: 500 }); fit.measure();
  assert.equal(n, 1, "картки зʼявились — вимір із чистого аркуша");
  e.set({ cardsTop: 520 }); fit.measure();
  assert.equal(n, 2);
  const q = env({ cards: 1, cardsTop: 600 });
  const f2 = watchIsland(q.host, { cards: q.cardsEl, onShift: "не функція", win: q.win, doc: q.doc, observe: q.observe });
  q.set({ cardsTop: 700 });
  assert.doesNotThrow(() => f2.measure(), "непридатний `onShift` ігнорується");
});

test("watchIsland: `rebase` перебирає базу зсуву без `onShift`: зміна висоти картки (рядок «Дайте відповідь…») не є зсувом; наступний справжній зсув ловиться", () => {
  const e = env({ cards: 1, cardsTop: 600 });
  let n = 0;
  const fit = watchIsland(e.host, { cards: e.cardsEl, onShift: () => { n += 1; }, win: e.win, doc: e.doc, observe: e.observe });
  assert.equal(typeof fit.rebase, "function");
  assert.equal(e.host.__fit.rebase, fit.rebase, "`rebase` — на `host.__fit`, звідки його кличе оболонка");
  e.set({ cardsTop: 580 }); fit.rebase(); fit.measure();
  assert.equal(n, 0, "після `rebase` той самий верх — не зсув");
  e.set({ cardsTop: 540 }); fit.measure();
  assert.equal(n, 1, "справжній зсув після `rebase` ловиться");
  e.set({ cards: 0 }); fit.rebase(); e.set({ cards: 1, cardsTop: 500 }); fit.measure();
  assert.equal(n, 1, "без карток база порожня: поява не зсув");
});

test("watchIsland: картки вище острівця піднімають тости; без карток — лише висота композера; висоту верхньої секції видно у змінній", () => {
  const e = env({ cards: 1, cardsTop: 500, islandTop: 700, topH: 160 });
  watchIsland(e.host, { cards: e.cardsEl, win: e.win, doc: e.doc, observe: e.observe });
  assert.equal(e.vars["--island-lift"], `${900 - 500 - BASE_LIFT}px`);
  assert.equal(e.vars["--island-top-h"], "160px");
  const f = env({ cards: 0, cardsTop: 1, islandTop: 700 });
  watchIsland(f.host, { cards: f.cardsEl, win: f.win, doc: f.doc, observe: f.observe });
  assert.equal(f.vars["--island-lift"], `${900 - 700 - BASE_LIFT}px`, "порожній вузол карток не рахується");
});

test("watchIsland: змінна пишеться лише при зміні; спостерігач стежить за хостом, його батьком і картками; resize теж міряє; stop знімає все", () => {
  const e = env();
  let writes = 0;
  const base = e.doc.documentElement.style.setProperty;
  e.doc.documentElement.style.setProperty = (k, v) => { writes++; base(k, v); };
  const fit = watchIsland(e.host, { cards: e.cardsEl, win: e.win, doc: e.doc, observe: e.observe });
  const first = writes;
  fit.measure(); fit.measure(); e.fire();
  assert.equal(writes, first, "розміри ті самі — нічого не пишемо");
  assert.deepEqual(e.observed.length, 3);
  assert.deepEqual(e.listeners.map((x) => x[0]), ["resize"]);
  e.host.__fit.stop();
  assert.deepEqual([e.observed.length, e.listeners.length, e.host.__fit], [0, 0, undefined]);
});

test("watchIsland: без ResizeObserver і без `.ds-island` не падає", () => {
  const e = env();
  e.host.querySelector = () => null;
  assert.doesNotThrow(() => watchIsland(e.host, { cards: null, win: e.win, doc: e.doc, observe: undefined }));
});

test("стилі: слово спокою згортається першим — лише в стані `idle`; «працює», «чекає» й торець відправки під `data-narrow` не чіпаються", () => {
  const ds = rulesOf("app/ds.css");
  const hit = ds.filter((r) => /\[data-narrow\]/.test(r.sel));
  assert.deepEqual(hit.map((r) => r.sel), ['.ds-island[data-narrow][data-state="idle"] .ds-island__word', '.ds-island[data-narrow][data-state="idle"] .ds-island__pill:not(:has(>.ds-island__count>.ds-island__tally))']);
  assert.match(hit[0].body, /display:none/);
  assert.match(hit[1].body, /padding:0 var\(--ds-g-3\)/, "F-13: без торця; з торцем (tally) правило `padding-right:0` капсули не перебивається — живий рядок island-narrow 8");
  assert.equal(strip(read("app/ds.css")).includes("[data-narrow] .ds-island__send"), false, "торець не згортається");
  assert.equal(hit.some((r) => /working|waiting|data-cap/.test(r.sel)), false);
});

test("тости й плашки: нові правила з `--island-lift` ПІСЛЯ старих (старі й їхні охоронці не чіпані); чипи додаються до підйому", () => {
  const css = rulesOf("app/styles.css");
  for (const [sel, base, withChips] of [[".cv-toast", "64px", "64px"], [".cv-notice", "106px", "106px"], [".ds-toasts", "64px", "64px"]]) {
    const own = css.filter((r) => r.sel === `html:not(.cv-clean) ${sel}`);
    assert.equal(own.length, 2, sel);
    assert.match(own[0].body, new RegExp(`^bottom:${base}$`), `${sel}: перше правило — старе, 64/106px`);
    assert.match(own[1].body, new RegExp(`^bottom:min\\(calc\\(${base} \\+ var\\(--island-lift,0px\\)\\), calc\\(100vh - var\\(--isl-toast-top\\)${sel === ".cv-notice" ? " - var\\(--isl-notice-off\\)" : ""}\\)\\)$`), `${sel}: F-17/F-19 — підйом затиснуто: тост не виходить за верх вікна, плашка має ВЛАСНУ межу (нижче на свою висоту), тож не лягає на тост`);
    const chips = css.filter((r) => r.sel === `html:not(.cv-clean):has(body:not(.home-open) .ds-island__chips) ${sel}`);
    assert.equal(chips.length, 2, `${sel} з чипами`);
    assert.match(chips[0].body, new RegExp(`^bottom:calc\\(${withChips} \\+ var\\(--ds-h-island-chips\\)\\)$`));
    assert.match(chips[1].body, new RegExp(`^bottom:min\\(calc\\(${withChips} \\+ var\\(--ds-h-island-chips\\) \\+ var\\(--island-lift,0px\\)\\), calc\\(100vh - var\\(--isl-toast-top\\)${sel === ".cv-notice" ? " - var\\(--isl-notice-off\\)" : ""}\\)\\)$`), `${sel} з чипами: затиснуто`);
    assert.ok(css.indexOf(own[1]) > css.indexOf(own[0]) && css.indexOf(chips[1]) > css.indexOf(chips[0]));
  }
});

test("картки в короткому вікні: висота обмежена вікном і верхньою секцією, гортаються", () => {
  const r = rulesOf("app/agent-mode.css").find((x) => x.sel === ".island>.isl-cards" && /max-height/.test(x.body));
  assert.ok(r);
  assert.match(r.body, /max-height:max\(8rem, calc\(100vh - var\(--ds-g-8\) \* 4 - var\(--island-top-h,0px\) - var\(--ds-h-head\)\)\)/, "F-11: у висоті карток лишається місце для одного тосту над ними (висота тосту 40 px + проміжок = `--ds-h-head`)");
  assert.match(r.body, /overflow:auto/);
  const c = rulesOf("app/agent-mode.css").find((x) => /:has\(body:not\(\.home-open\) \.ds-island__chips\) \.island>\.isl-cards$/.test(x.sel) && /max-height/.test(x.body));
  assert.ok(c, "F-11: з рядком чипів місце для тосту ще й над ним (тост стоїть вище на висоту чипів)");
  assert.match(c.body, /max-height:max\(8rem, calc\(100vh - var\(--ds-g-8\) \* 4 - var\(--island-top-h,0px\) - var\(--ds-h-head\) - var\(--ds-h-island-chips\)\)\)/, "F-17: і з чипами картки не нижчі за підлогу 8rem (запит агента завжди можна відхилити/дозволити)");
  const css = strip(read("app/agent-mode.css"));
  assert.ok(css.indexOf(c.sel) > css.indexOf(".island>.isl-cards{max-height"), "правило з чипами — пізніше за основне (перемагає за порядком)");
});

test("проводка: острівець стежить за собою й картками; `islandInsetOver` враховує верх карток; mount/update просять нове вимірювання", () => {
  const app = read("app/app.js"), host = read("app/island-host.js");
  assert.match(app, /watchIsland\(islandEl, \{ cards: islCards, onShift: \(\) => \{ islCardsGuardUntil = Math\.max\(islCardsGuardUntil, Date\.now\(\) \+ GUARD_MS\); \} \}\);/);
  assert.match(app, /const top = cards && cards\.height > 0 \? Math\.min\(isl\.top, cards\.top\) : isl\.top;/);
  assert.match(app, /Math\.max\(0, Math\.round\(r\.bottom - top \+ 8\)\)/);
  assert.equal((host.match(/host\.__fit\?\.measure\(\);/g) ?? []).length, 3, "після mountIsland, після updateIsland і наприкінці перебудови за мовою (F-10)");
});

test("BASE_LIFT збігається з CSS: низ `.island` (14 px) + висота рядка `--ds-h-island` (36 px) — і тости стоять на 14 px над цим верхом (64 px)", () => {
  const css = strip(read("app/styles.css")), tok = read("app/tokens.css");
  const bottom = Number(/\.island\{[^}]*bottom:(\d+)px/.exec(css)?.[1]);
  const h = Number(/--ds-h-4:(\d+)px/.exec(tok)?.[1]);
  assert.match(tok, /--ds-h-island:var\(--ds-h-4\)/);
  assert.equal(BASE_LIFT, bottom + h);
  assert.match(css, /html:not\(\.cv-clean\) \.cv-toast\{bottom:64px\}/);
  assert.equal(64 - BASE_LIFT, 14);
});

/* F-10: зміна мови перебудовує острівець; вимірювати (`--island-lift`, `--island-top-h`, `data-narrow`) треба КОЛИ секція, картки, жива область, меню й інструменти вже на місці. */
function langHost() {
  const log = [];
  const node = (name) => ({ name, attrs: {}, getAttribute(k) { return this.attrs[k] ?? null; }, setAttribute(k, v) { this.attrs[k] = v; log.push(`${name}.${k}`); },
    prepend(x) { log.push(`${name}.prepend(${x?.name})`); }, replaceWith(x) { log.push(`${name}.replaceWith(${x?.name})`); }, after(x) { log.push(`${name}.after(${x?.name})`); }, querySelector() { return null; } });
  const top = node("top"), tools = node("tools"), cards = node("cards"), live = node("live"), menu = node("menu");
  const isl = node("isl");
  isl.querySelector = (sel) => (sel === ":scope > .ds-island__top" ? top : null);
  isl.attrs["data-top"] = "open";
  let fresh = false;
  const nodes = { ".ds-island": isl, "#isl-tools": tools, "#isl-cards": cards, "#isl-cards-live": live, "#isl-cmt-menu": menu };
  const host = { __fit: { measure() { log.push("measure"); } }, set innerHTML(v) { fresh = true; log.push("html"); }, append(x) { log.push(`host.append(${x.name})`); },
    querySelector: (sel) => (fresh || sel === ".ds-island" || sel.startsWith("#isl-") ? nodes[sel] ?? null : nodes[sel] ?? null) };
  return { host, log };
}
const model = (lang) => { setLang(lang); return islandAgentModel({ state: "idle", t, intro: false, open: false, place: "inside", send: null, count: 0, alert: false, wait: false, chips: [] }); };

test("F-10: перебудова за мовою вимірює ОДИН раз і ЛИШЕ коли секція над острівцем, інструменти, меню, жива область і картки вже на місці (інакше підйом і висота лишились би нулями)", () => {
  const { host, log } = langHost();
  mountIsland(host, model("uk"));
  assert.deepEqual(log, ["html", "measure"], "перше будування вимірює одразу");
  log.length = 0;
  assert.equal(remountIfLangChanged(host, model("en")), true);
  assert.equal(log.filter((x) => x === "measure").length, 1, "рівно одне вимірювання");
  assert.equal(log.at(-1), "measure", "і воно останнє");
  for (const step of ["host.append(live)", "host.append(cards)", "isl.prepend(top)", "isl.data-top", "tools.after(menu)"]) assert.ok(log.indexOf(step) !== -1 && log.indexOf(step) < log.indexOf("measure"), `${step} — до вимірювання`);
  setLang("uk");
  const same = langHost();
  mountIsland(same.host, model("uk"));
  same.log.length = 0;
  assert.equal(remountIfLangChanged(same.host, model("uk")), false);
  assert.deepEqual(same.log, [], "та сама мова — нічого й не міряємо");
});

test("F-12: картки Й чипи разом — рядок чипів не рахується двічі: картки стоять над ВСІМ хостом (чипи в ньому), а CSS тостів додає чипи сам; верх карток береться на висоту чипів нижче", () => {
  const e = env({ h: 900, islandTop: 850 - 40, islandH: 84, chipsH: 40, cards: 1, cardsTop: 500 });
  watchIsland(e.host, { cards: e.cardsEl, win: e.win, doc: e.doc, observe: e.observe });
  assert.equal(e.vars["--island-lift"], `${900 - BASE_LIFT - (500 + 40)}px`, "верх карток + чипи, як і верх острівця + чипи");
  const same = env({ h: 900, islandTop: 850 - 40, islandH: 84, chipsH: 0, cards: 1, cardsTop: 500 });
  watchIsland(same.host, { cards: same.cardsEl, win: same.win, doc: same.doc, observe: same.observe });
  assert.equal(same.vars["--island-lift"], `${900 - BASE_LIFT - 500}px`, "без чипів — як було");
  const noCards = env({ h: 900, islandTop: 850 - 40 - 120, islandH: 204, chipsH: 40, cards: 0, cardsTop: 100 });
  watchIsland(noCards.host, { cards: noCards.cardsEl, win: noCards.win, doc: noCards.doc, observe: noCards.observe });
  assert.equal(noCards.vars["--island-lift"], `${900 - BASE_LIFT - (850 - 40 - 120 + 40)}px`, "без карток — верх острівця (чипи окремо), без змін");
});

test("tidy: другий `watchIsland` на тому ж хості зупиняє перший (не лишає двох спостерігачів і двох слухачів)", () => {
  const e = env();
  const first = watchIsland(e.host, { cards: e.cardsEl, win: e.win, doc: e.doc, observe: e.observe });
  const second = watchIsland(e.host, { cards: e.cardsEl, win: e.win, doc: e.doc, observe: e.observe });
  assert.notEqual(first, second);
  assert.equal(e.host.__fit, second);
  assert.deepEqual([e.observed.length, e.listeners.length], [3, 1], "лише один набір спостерігачів і один слухач resize");
});

test("tidy: `stop()` прибирає `--island-lift` і `--island-top-h` з <html> (острівця нема — підйому нема)", () => {
  const e = env({ islandTop: 700, cards: 1, cardsTop: 300, topH: 80 });
  watchIsland(e.host, { cards: e.cardsEl, win: e.win, doc: e.doc, observe: e.observe });
  assert.ok("--island-lift" in e.vars && "--island-top-h" in e.vars, "поки стежить — змінні є");
  e.host.__fit.stop();
  assert.deepEqual(Object.keys(e.vars), [], "після stop змінних нема");
});

test("tidy: `data-narrow` пишеться лише коли змінюється (вузьке вікно й вільне вікно на повторних вимірах — жодного запису в атрибут)", () => {
  for (const [w, narrow] of [[420, true], [1280, false]]) {
    const e = env({ w });
    let writes = 0;
    const isl = e.host.querySelector(".ds-island");
    const sa = isl.setAttribute, ra = isl.removeAttribute;
    isl.setAttribute = (...a) => { writes++; sa(...a); };
    isl.removeAttribute = (...a) => { writes++; ra(...a); };
    const fit = watchIsland(e.host, { cards: e.cardsEl, win: e.win, doc: e.doc, observe: e.observe });
    const first = writes;
    assert.equal(e.attrs.has("data-narrow"), narrow);
    fit.measure(); fit.measure(); e.fire();
    assert.equal(writes, first, `${w}: розміри ті самі — атрибут не чіпаємо (було ${first} записів на старті)`);
  }
});

test("F-19: межа затискання визначена ОДИН раз (`--isl-toast-top`); у короткому вікні з картками тости й плашка лежать ПІД шаром HUD (картка завжди вище — кнопка відповіді не накрита), але вище за панелі", () => {
  const css = rulesOf("app/styles.css");
  const defs = css.filter((r) => /--isl-toast-top:/.test(r.body));
  assert.equal(defs.length, 1, "одне визначення");
  assert.match(defs[0].body, /--isl-toast-top:calc\(var\(--h-top\) \+ 48px\)/, "F-20: межа відлічується від верхніх смуг (`--h-top`), тост не лягає під них");
  assert.equal(defs[0].sel, "body", "на `body`: там `--h-top` може бути перевизначений (без вкладок)");
  const offs = css.filter((r) => /--isl-notice-off:/.test(r.body));
  assert.equal(offs.length, 1, "зсув плашки — одне визначення");
  assert.match(offs[0].body, /--isl-notice-off:50px/);
  assert.equal(strip(read("app/styles.css")).split("\n").filter((l) => /isl-toast-top/.test(l) && /42px/.test(l)).length, 0, "жорсткого 42px у затисканнях нема");
  const raw = strip(read("app/styles.css"));
  const dd = css.find((r) => /overscroll-behavior:contain/.test(r.body) && /max-height:calc\(100vh - /.test(r.body) && /animation:dd/.test(r.body));
  assert.ok(dd, "випадний список");
  assert.match(dd.body, /max-height:calc\(100vh - 72px\)/, "F-20: випадний список має СВОЄ значення, не змінну тостів");
  assert.doesNotMatch(dd.body, /isl-toast-top/);
  assert.equal((raw.match(/100vh - 72px/g) ?? []).length, 1, "72px лишився лише в списку");
  const m = /@media \(max-height:\s*480px\)\s*\{([^@]*?)\}\s*\}/.exec(raw);
  assert.ok(m, "правило лише для коротких вікон");
  assert.match(m[1], /html:has\(\.island>\.isl-cards:not\(:empty\)\)[^{]*\.cv-toast[^{]*\.cv-notice[^{]*\.ds-toasts[^{]*\{z-index:var\(--z-widget\)/, "лише коли картки є");
  const sels = m[1].slice(0, m[1].indexOf("{")).split(",").map((x) => x.trim());
  assert.deepEqual(sels, [".cv-toast", ".cv-notice", ".ds-toasts"].map((x) => `html:has(.island>.isl-cards:not(:empty)) ${x}`), "кожен з трьох — лише з картками");
  const hud = /\.cv-hud\{[^}]*z-index:calc\(var\(--z-widget\) \+ 1\)/.test(raw);
  assert.ok(hud, "HUD вище за `--z-widget`: значить тости з `var(--z-widget)` під ним");
});
