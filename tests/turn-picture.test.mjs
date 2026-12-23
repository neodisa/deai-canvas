import assert from "node:assert/strict";
import test from "node:test";

import { LEVELS, MARGIN, MARK_MS, marksOf, anchorIn, clipped, flaky, seen, blockers, chainOf, differs, findAgain, markOf, planAfter, planBefore, regionOf, selectorOf, settled, tagPath, textAnchor, themeOf } from "../app/turn-picture.js";
import { maskIcon as capture } from "../commenter/src/shot-page.js";
import { maskIcon } from "../app/turn-picture.js";
import { el, fingerprint, page } from "./turn-picture-dom.mjs";

const fp = fingerprint(tagPath);
const card = (title, ...more) => el("div", {}, el("h3", {}, title), el("button", {}, "Choose"), ...more);
const mark = (body, node) => markOf(node, body, fp);

test("той самий елемент: за стабільним id, навіть коли текст переписано", () => {
  const a = el("body", {}, el("button", { "data-testid": "buy" }, "Buy"));
  const b = el("body", {}, el("p", {}, "x"), el("button", { "data-testid": "buy" }, "Order now"));
  assert.equal(findAgain(mark(a, a.children[0]), b), b.children[1]);
});

test("два елементи з тим самим id — відповіді нема", () => {
  const a = el("body", {}, el("button", { "data-testid": "buy" }, "Buy"));
  const b = el("body", {}, el("button", { "data-testid": "buy" }, "Buy"), el("button", { "data-testid": "buy" }, "Buy"));
  assert.equal(findAgain(mark(a, a.children[0]), b), null);
});

test("без тексту й без id — нема, хай би що стояло на тому ж місці", () => {
  const two = () => el("body", {}, el("div", {}), el("div", {}));
  const a = two();
  assert.equal(findAgain(mark(a, a.children[0]), two()), null);
});

test("однаковий напис у різних картках: розрізняє те, що навколо", () => {
  const a = el("body", {}, card("Free"), card("Team"));
  const moved = el("body", {}, card("Team"), card("Free"));
  assert.equal(findAgain(mark(a, a.children[1].children[1]), moved), moved.children[0].children[1]);
});

test("справжні близнюки (все однакове) — за місцем", () => {
  const a = el("body", {}, el("ul", {}, el("li", {}, "Item"), el("li", {}, "Item")));
  const b = el("body", {}, el("ul", {}, el("li", {}, "Item"), el("li", {}, "Item")));
  assert.equal(findAgain(mark(a, a.children[0].children[1]), b), b.children[0].children[1]);
});

test("один із близнюків зник — не вгадуємо, котрий лишився", () => {
  const a = el("body", {}, el("ul", {}, el("li", {}, "Item"), el("li", {}, "Item")));
  const b = el("body", {}, el("ul", {}, el("li", {}, "Item")));
  assert.equal(findAgain(mark(a, a.children[0].children[1]), b), null);
});

test("єдиний із таким текстом знаходиться й у новому оточенні", () => {
  const a = el("body", {}, el("div", {}, el("a", {}, "Docs"), el("span", {}, "old")));
  const b = el("body", {}, el("nav", {}, el("a", {}, "Docs")));
  assert.equal(findAgain(mark(a, a.children[0].children[0]), b), b.children[0].children[0]);
});

test("на тому ж місці з тим самим оточенням інший напис: правило приймає (переписаний і замінений не відрізнити)", () => {
  const a = el("body", {}, el("div", {}, el("button", {}, "Buy"), el("span", {}, "Price")));
  const b = el("body", {}, el("div", {}, el("button", {}, "Order"), el("span", {}, "Price")));
  assert.equal(findAgain(mark(a, a.children[0].children[0]), b), b.children[0].children[0]);
});

test("на тому ж місці, але й навколо інше — нема", () => {
  const help = () => el("div", {}, el("button", {}, "Help"));             // ні кнопка, ні блок не єдині на сторінці
  const a = el("body", {}, el("div", {}, el("button", {}, "Buy"), el("span", {}, "Price")), help());
  const b = el("body", {}, el("div", {}, el("button", {}, "Contact sales"), el("span", {}, "Terms")), help());
  assert.equal(findAgain(mark(a, a.children[0].children[0]), b), null);
});

const view = { view: { x: 0, y: 500, w: 1000, h: 700 }, page: { w: 1000, h: 3000 } };

test("близнюків стало більше — не вгадуємо", () => {
  const cards = (n) => el("body", {}, ...Array.from({ length: n }, () => card("Free")));      // однаковий напис і однакове довкола
  const a = cards(2);
  assert.equal(findAgain(mark(a, a.children[1].children[1]), cards(3)), null);
});

test("два з тим самим id, і один із тим самим написом — однаково нема", () => {
  const a = el("body", {}, el("button", { "data-testid": "buy" }, "Buy"));
  const b = el("body", {}, el("button", { "data-testid": "buy" }, "Buy"), el("button", { "data-testid": "buy" }, "Later"));
  assert.equal(findAgain(mark(a, a.children[0]), b), null);
});

test("той самий напис є деінде кілька разів, а на старому місці інший — переїхав чи переписаний, не вгадуємо", () => {
  const a = el("body", {}, el("div", {}, el("button", {}, "Buy"), el("span", {}, "Price")));
  const b = el("body", {}, el("div", {}, el("button", {}, "Order"), el("span", {}, "Price")),
    el("div", {}, el("button", {}, "Buy"), el("span", {}, "one")), el("div", {}, el("button", {}, "Buy"), el("span", {}, "two")));
  assert.equal(findAgain(mark(a, a.children[0].children[0]), b), null);
});

test("без пінів ділянка — те, що було на екрані", () => {
  assert.deepEqual(regionOf([], view), { x: 0, y: 500, w: 1000, h: 700 });
});

test("навколо пінів: обʼєднання з полем", () => {
  const r = regionOf([{ x: 100, y: 800, w: 400, h: 100 }, { x: 300, y: 1000, w: 300, h: 100 }], view);
  assert.deepEqual(r, { x: 100 - MARGIN, y: 800 - MARGIN, w: 500 + 2 * MARGIN, h: 300 + 2 * MARGIN });
});

test("маленький елемент: не менше за мінімум, з ним посередині, у межах сторінки", () => {
  assert.deepEqual(regionOf([{ x: 500, y: 800, w: 40, h: 20 }], view), { x: 360, y: 720, w: 320, h: 180 });
  assert.deepEqual(regionOf([{ x: 990, y: 2, w: 10, h: 10 }], view), { x: 680, y: 0, w: 320, h: 180 });
});

test("не вище за екран — від найвищого піна", () => {
  const r = regionOf([{ x: 0, y: 1000, w: 100, h: 40 }, { x: 0, y: 2500, w: 100, h: 40 }], view);
  assert.deepEqual([r.y, r.h], [1000 - MARGIN, 700]);
});

const box = { x: 0, y: 0, w: 500, h: 500 };
const at = [10, 10, 100, 50];
const why = async (node, opts) => (await blockers(page(el("body", {}, node), opts), box)).why;

test("чого знімок не малює", async () => {
  assert.equal(await why(el("video", { rect: at })), "frame-or-video");
  assert.equal(await why(el("iframe", { rect: at })), "frame-or-video");
  assert.equal(await why(el("canvas", { rect: at, context: "webgl" })), "webgl");
  assert.equal(await why(el("div", { rect: at, style: { filter: "blur(2px)" } })), "filter");
  assert.equal(await why(el("div", { rect: at, style: { backdropFilter: "blur(2px)" } })), "filter");
  assert.equal(await why(el("h1", { rect: at, style: { webkitBackgroundClip: "text" } })), "gradient-text");
});

test("звичайне (разом із 2d-полотном) і те, що поза ділянкою, не заважає", async () => {
  assert.equal(await why(el("canvas", { rect: at, context: "2d" })), "");
  assert.equal(await why(el("canvas", { rect: at })), "", "полотно без контексту — порожнє");
  assert.equal(await why(el("video", { rect: [10, 900, 100, 50] })), "");
  assert.equal(await why(el("div", { "data-comment-layer": "", rect: at }, el("iframe", { rect: at }))), "");
});

test("картинки з інших сайтів віддаються на перевірку, свої — ні", async () => {
  const win = page(el("body", {}, el("img", { rect: at, src: "https://cdn.example/a.png" }), el("img", { rect: at, src: "/own.png" })));
  assert.deepEqual(await blockers(win, box), { why: "", images: ["https://cdn.example/a.png"] });
});

test("надто великий документ — не знімаємо; довгий обхід віддає кадр", async () => {
  const many = (n) => el("body", {}, ...Array.from({ length: n }, () => el("i", {})));
  assert.equal((await blockers(page(many(4001)), box)).why, "too-big");
  let paused = 0;
  await blockers(page(many(450)), box, async () => { paused += 1; });
  assert.equal(paused, 2);
});

const image = (bytes) => ({ width: bytes.length / 4, height: 1, data: Uint8Array.from(bytes) });
const flat = (n, v = 100) => Array.from({ length: n * 4 }, () => v);

test("однакові картинки: інший розмір чи помітна різниця — різні, шум — ні", () => {
  assert.equal(differs(image(flat(50)), image(flat(50))), false);
  assert.equal(differs(image(flat(50)), image(flat(51))), true);
  assert.equal(differs(image(flat(50)), image(flat(50, 106))), false);
  assert.equal(differs(image(flat(50, 255)), image(flat(50, 244))), true, "білий проти #f4f4f5 — зміна");
  const changed = (n) => { const d = flat(50); for (let i = 0; i < n; i++) d[i * 4 + 2] = 200; return image(d); };
  assert.equal(differs(image(flat(50)), changed(8)), false);
  assert.equal(differs(image(flat(50)), changed(9)), true);
});

test("тема — атрибут і схема системи", () => {
  assert.equal(themeOf(page(el("body"), { theme: "night", dark: true })), "night|dark");
  assert.equal(themeOf(page(el("body"))), "|light");
});

test("сторінка стала: завантажена, тиха, без скінченних анімацій і недовантажених картинок", () => {
  const still = (body, opts, changedAt = 0) => settled(page(body, opts), 10_000, changedAt);
  const anim = (iterations) => ({ playState: "running", effect: { getComputedTiming: () => ({ iterations }) } });
  assert.equal(still(el("body"), {}), true);
  assert.equal(still(el("body"), { ready: "interactive" }), false);
  assert.equal(still(el("body"), {}, 9_600), false);
  assert.equal(still(el("body"), {}, 9_500), true);
  assert.equal(still(el("body"), { animations: [anim(1)] }), false);
  assert.equal(still(el("body"), { animations: [anim(Infinity)] }), true);
  assert.equal(still(el("body", {}, el("img", { complete: false })), {}), false);
  assert.equal(still(el("body", {}, el("img", { complete: false, loading: "lazy" })), {}), true);
});

test("CSS-шлях знайденого елемента", () => {
  const body = el("body", {}, el("div", {}), el("div", {}, el("p", {}), el("p", {})));
  assert.equal(selectorOf(body.children[1].children[1]), "body > div:nth-of-type(2) > p:nth-of-type(2)");
  assert.equal(selectorOf(body), "");
});

/* Сторінка з карткою, що стоїть на `y`: пін — кнопка в ній. */
function shop(y, { button = "Buy", gone = false, extra = [], style = {} } = {}) {
  const b = el("button", { rect: [100, y + 40, 120, 40], style }, button);
  const title = el("h3", { rect: [100, y, 400, 30] }, "Plan");
  const card = el("section", { "data-testid": "plan", rect: [80, y - 20, 440, 140] }, title, ...(gone ? [] : [b]));
  const win = page(el("body", {}, ...extra, card));
  return { win, b, card, title };
}
const spec = (win, b) => ({ chains: [chainOf(b, win, fp)], text: [] });

test("ланцюжок: елемент і предки нижче body, не довше за межу", () => {
  const { win, b } = shop(300);
  assert.deepEqual(chainOf(b, win, fp).map((c) => c.mark.tag), ["button", "section"]);
  let deep = el("i", { rect: [0, 0, 1, 1] }, "x");
  const leaf = deep;
  for (let i = 0; i < 9; i++) deep = el("div", {}, deep);
  assert.equal(chainOf(leaf, page(el("body", {}, deep)), fp).length, LEVELS);
});

test("«було»: якір прокручується в середину, ділянка й зсув від кожного рівня", () => {
  const sent = shop(300);
  const fresh = shop(300);
  const plan = planBefore(spec(sent.win, sent.b), fresh.win);
  assert.deepEqual(fresh.b.scrolls, [{ block: "center", inline: "nearest", behavior: "instant" }]);
  const got = plan.aim();
  assert.deepEqual(got.box, { x: 0, y: 270, w: 320, h: 180 });
  assert.deepEqual(got.rel, [{ level: 0, dx: -100, dy: -70 }, { level: 1, dx: -80, dy: -10 }]);
  assert.equal(got.inside, 1);
});

test("«стало»: блок, вставлений вище, не зсуває ділянку відносно якоря", () => {
  const sent = shop(300);
  const before = planBefore(spec(sent.win, sent.b), shop(300).win).aim();
  const after = shop(500, { extra: [el("div", { rect: [0, 0, 500, 200] }, "News")] });
  const got = planAfter(before, after.win).aim();
  assert.deepEqual(got.box, { x: 0, y: 470, w: 320, h: 180 });
  assert.equal(after.b.scrolls.length, 1);
});

test("елемент піна зник — якорем стає найближчий знайдений предок, ділянка на тому ж місці в ньому", () => {
  const sent = shop(300);
  const before = planBefore(spec(sent.win, sent.b), shop(300).win).aim();
  const after = shop(360, { gone: true });
  const got = planAfter(before, after.win).aim();
  assert.deepEqual([got.box, got.selector], [{ x: 0, y: 330, w: 320, h: 180 }, "body > section:nth-of-type(1)"]);
});

test("знайдений, але без розміру (закрита вкладка): якоря нема, до предка не підіймаємось; жодного якоря — нема й плану", () => {
  const sent = shop(300);
  const s = spec(sent.win, sent.b);
  const hidden = shop(300);
  hidden.b.rect = [0, 0, 0, 0];
  assert.equal(anchorIn(s.chains[0], hidden.win), null);
  assert.equal(planBefore(s, hidden.win), null);
  assert.equal(planBefore(s, page(el("body", {}, el("p", {}, "other")))), null);
});

test("підйом — лише коли елемента нема, і не до предка, вищого за екран", () => {
  const sent = shop(300);
  const s = spec(sent.win, sent.b);
  assert.equal(anchorIn(s.chains[0], shop(300, { gone: true }).win).level, 1);
  const tall = shop(300, { gone: true });
  tall.card.rect = [80, 280, 440, 900];
  assert.equal(anchorIn(s.chains[0], tall.win), null);
});

test("прозорий, схований чи за краєм сторінки — не видно: після прокрутки плану ділянки нема", () => {
  for (const style of [{ opacity: "0" }, { visibility: "hidden" }]) {
    const sent = shop(300);
    const plan = planBefore(spec(sent.win, sent.b), shop(300, { style }).win);
    assert.equal(plan.aim(), null);
  }
  const off = shop(300);
  off.b.rect = [2000, 340, 120, 40];
  assert.equal(seen(off.b, off.win), false);
  assert.equal(seen(shop(300).b, shop(300).win), true);
  const faded = shop(300);
  faded.card.style.opacity = "0";
  assert.equal(seen(faded.b, faded.win), false);
});

test("обрізаний предком із overflow — картки нема", () => {
  const sent = shop(300);
  const cut = shop(300);
  cut.card.style.overflow = "hidden";
  cut.card.rect = [80, 280, 440, 70];
  assert.equal(clipped(cut.b, cut.win), true);
  assert.equal(planBefore(spec(sent.win, sent.b), cut.win).aim(), null);
  cut.card.rect = [80, 280, 440, 140];
  assert.equal(clipped(cut.b, cut.win), false);
});

test("пін, піднятий до предка чи схований, у назві не рахується", () => {
  const sent = shop(300);
  const gone = shop(300, { gone: true });
  assert.equal(planBefore(spec(sent.win, sent.b), gone.win).aim().inside, 0);
});

test("без пінів: якір — перший блок із власним текстом на екрані, ділянка — екран", () => {
  const above = el("p", { rect: [0, -100, 100, 20] }, "scrolled away"), p = el("p", { rect: [0, 50, 300, 20] }, "Hello");
  const body = el("body", {}, above, el("div", { rect: [0, 40, 500, 500] }, p));
  for (const n of [above, p]) n.childNodes = [{ nodeType: 3, textContent: n.text }];
  const win = page(body, { scrollY: 0 });
  assert.equal(textAnchor(win), p);
  const got = planBefore({ chains: [], text: chainOf(p, win, fp) }, win).aim();
  assert.deepEqual(got.box, { x: 0, y: 0, w: 1000, h: 700 });
});

test("без пінів: прилипле й закріплене з усім усередині якорем не буває", () => {
  for (const position of ["fixed", "sticky"]) {
    const nav = el("span", { rect: [0, 0, 100, 20] }, "menu"), p = el("p", { rect: [0, 50, 300, 20] }, "Hello");
    for (const n of [nav, p]) n.childNodes = [{ nodeType: 3, textContent: n.text }];
    const win = page(el("body", {}, el("header", { style: { position }, rect: [0, 0, 1000, 60] }, nav), p));
    assert.equal(textAnchor(win), p, position);
  }
});

test("без пінів: застосунок у закріпленій обгортці на весь екран — якір є", () => {
  const p = el("p", { rect: [0, 50, 300, 20] }, "Hello");
  p.childNodes = [{ nodeType: 3, textContent: "Hello" }];
  assert.equal(textAnchor(page(el("body", {}, el("div", { style: { position: "fixed" }, rect: [0, 0, 1000, 700] }, p)))), p);
});

test("та сама адреса впала лише в одному завантаженні — нерівні; інша адреса чи однаковий провал — ні", () => {
  assert.equal(flaky({ a: true, b: false }, { a: true, b: true }), true);
  assert.equal(flaky({ a: false }, { a: false }), false);
  assert.equal(flaky({ a: false }, { b: true }), true, "впала в єдиному завантаженні, де була");
  assert.equal(flaky({ b: true }, { a: false }), true);
  assert.equal(flaky({ a: true }, { b: true }), false);
  assert.equal(flaky(undefined, { a: true }), false);
});

test("якір поїхав убік — ділянка їде за ним", () => {
  const sent = shop(300);
  const before = planBefore(spec(sent.win, sent.b), shop(300).win).aim();
  const after = shop(300);
  after.b.rect = [300, 340, 120, 40];
  assert.equal(planAfter(before, after.win).aim().box.x, before.box.x + 200);
});

test("пін, що не вліз у ділянку висотою в екран, у назві не рахується", () => {
  const make = () => {
    const top = el("button", { rect: [100, 100, 120, 40] }, "Top"), far = el("button", { rect: [100, 2000, 120, 40] }, "Far");
    return { win: page(el("body", {}, top, far)), top, far };
  };
  const sent = make();
  const got = planBefore({ chains: [chainOf(sent.top, sent.win, fp), chainOf(sent.far, sent.win, fp)], text: [] }, make().win).aim();
  assert.deepEqual([got.box.h, got.inside], [700, 1]);
});

/* Ознака називає елемент лише тоді, коли була тільки в нього. Поле без тексту, над ним додали друге: бібліотека роздала номери заново. */
const field = (id) => el("input", { id });

test("номер — не імʼя: id з лічильника, що дістався сусідові, не веде до нього", () => {
  for (const [mine, next] of [[":r2:", ":r3:"], ["«r2»", "«r3»"], ["_r_a_", "_r_b_"], ["radix-:r2:", "radix-:r3:"], ["radix-_r_a_", "radix-_r_b_"],
    ["headlessui-menu-button-2", "headlessui-menu-button-3"], ["field«a»", "field«b»"], ["menu:open", "menu:shut"]]) {
    const a = el("body", {}, el("form", {}, field(mine)));
    const b = el("body", {}, el("form", {}, field(mine), field(next)));
    assert.equal(findAgain(mark(a, a.children[0].children[0]), b), null, mine);
  }
});

test("номер — не імʼя й для testid та підпису; data-comment-id пишуть навмисно — він лишається", () => {
  for (const name of ["data-testid", "aria-label"]) {
    const two = () => el("body", {}, el("button", { [name]: "row 2" }), el("button", {}));
    const a = two();
    assert.equal(findAgain(mark(a, a.children[0]), two()), null, name);
  }
  const a = el("body", {}, el("button", { "data-comment-id": "c-12" }, "Buy"), el("button", {}, "Help"));
  const b = el("body", {}, el("p", {}, "x"), el("button", { "data-comment-id": "c-12" }, "Order now"), el("button", {}, "Help"));
  assert.equal(findAgain(mark(a, a.children[0]), b), b.children[1]);
});

test("написаний руками id і власний підпис кнопки-значка знаходять свій елемент", () => {
  const a = el("body", {}, el("div", {}, el("button", { id: "save" }, "Save"), el("button", { "aria-label": "Close" })));
  const b = el("body", {}, el("p", {}, "new"), el("footer", {}, el("button", { id: "save" }, "Зберегти зміни"), el("button", { "aria-label": "Close" })));
  assert.equal(findAgain(mark(a, a.children[0].children[0]), b), b.children[1].children[0]);
  assert.equal(findAgain(mark(a, a.children[0].children[1]), b), b.children[1].children[1]);
});

const panel = (title) => el("section", {}, el("h3", {}, title), el("button", { "aria-label": "Close" }, "×"));

test("два «Close», пін на одному, його прибрали: другий не видається за нього", () => {
  for (const titles of [["Cart", "Help"], ["Cart", "Cart"]]) {
    const a = el("body", {}, ...titles.map(panel));
    const b = el("body", {}, panel(titles[1]));
    assert.equal(findAgain(mark(a, a.children[0].children[1]), b), null, titles.join("+"));
    assert.equal(findAgain(mark(a, a.children[1].children[1]), b), titles[0] === titles[1] ? null : b.children[0].children[1], titles.join("+"));
  }
});

test("підпис, спільний на відправці, не рахується, хоч тепер він лише один", () => {
  const a = el("body", {}, el("button", { "data-testid": "row" }, "Ann"), el("button", { "data-testid": "row" }, "Bob"));
  const b = el("body", {}, el("button", { "data-testid": "row" }, "Bob"));
  assert.equal(findAgain(mark(a, a.children[0]), b), null);
  assert.equal(findAgain(mark(a, a.children[1]), b), b.children[0]);
});

test("спільний на відправці підпис, якого тепер кілька, не заважає знайти за текстом", () => {
  const rows = () => el("body", {}, el("button", { "data-testid": "row" }, "Ann"), el("button", { "data-testid": "row" }, "Bob"));
  const a = rows(), b = rows();
  for (const n of [0, 1]) assert.equal(findAgain(mark(a, a.children[n]), b), b.children[n]);
});

test("дві однакові картки, хід переписав одну: ні її кнопка, ні сусідова не вгадуються", () => {
  for (const [first, second] of [[card("Pro"), card("Free")], [card("Free"), card("Pro")]]) {
    const a = el("body", {}, card("Free"), card("Free"));
    const b = el("body", {}, first, second);
    for (const n of [0, 1]) assert.equal(findAgain(mark(a, a.children[n].children[1]), b), null, `картка ${n}`);
  }
});

const after = (change, y = 300) => {
  const sent = shop(300);
  const before = planBefore(spec(sent.win, sent.b), shop(300).win).aim();
  const next = shop(y);
  change(next);
  return { before, got: planAfter(before, next.win).aim() };
};

test("«стало»: якір сховано чи обрізано — картки нема", () => {
  assert.equal(after((s) => { s.b.style.visibility = "hidden"; }).got, null);
  assert.equal(after((s) => { s.card.style.overflow = "hidden"; s.card.rect = [80, 280, 440, 70]; }).got, null);
});

test("«стало»: ділянка не виходить за жоден край сторінки", () => {
  const moved = (x, y) => after((s) => { s.b.rect = [x, y, 120, 40]; }).got.box;
  assert.equal(moved(10, 340).x, 0);
  assert.equal(moved(870, 340).x, 1000 - 320);
  assert.equal(moved(100, 20).y, 0);
  assert.equal(moved(100, 2950).y, 3000 - 180);
});

test("«стало»: дріб позиції зберігається — елемент лягає на ту саму частку пікселя, що й у «було»", () => {
  const sent = shop(300);
  const first = shop(300);
  first.b.rect = [100.25, 340.5, 120.5, 40];
  const before = planBefore(spec(sent.win, sent.b), first.win).aim();
  const next = shop(300);
  next.b.rect = [100.75, 540.25, 120.5, 40];
  const got = planAfter(before, next.win).aim();
  assert.equal(next.b.rect[0] - got.box.x, first.b.rect[0] - before.box.x);
  assert.equal(next.b.rect[1] - got.box.y, first.b.rect[1] - before.box.y);
  assert.deepEqual([got.box.w, got.box.h], [before.box.w, before.box.h]);
});

test("кілька пінів: якір — найвищий, у якому порядку їх не дано", () => {
  const make = () => {
    const low = el("button", { rect: [100, 600, 120, 40] }, "Low"), high = el("button", { rect: [100, 100, 120, 40] }, "High");
    return { win: page(el("body", {}, low, high)), low, high };
  };
  const sent = make(), fresh = make();
  planBefore({ chains: [chainOf(sent.low, sent.win, fp), chainOf(sent.high, sent.win, fp)], text: [] }, fresh.win);
  assert.deepEqual([fresh.high.scrolls.length, fresh.low.scrolls.length], [1, 0]);
});

test("OBJECT у ділянці — не знімаємо; шрифти ще вантажаться — сторінка не стала", async () => {
  assert.equal(await why(el("object", { rect: at })), "frame-or-video");
  const win = page(el("body"));
  win.document.fonts.status = "loading";
  assert.equal(settled(win, 10_000, 0), false);
});

/* Чого знімок не покаже й після ремонту клона — картки нема. */
const styled = (style, attrs = {}, ...kids) => el("div", { rect: at, style, ...attrs }, ...kids);
const MOVED = "matrix3d(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 10, 20, 30, 1)";           // translate3d: у площині
const TURNED = "matrix3d(0.64, 0, -0.77, 0, 0, 1, 0, 0, 0.77, 0, 0.64, 0, 0, 0, 0, 1)";   // rotateY(50deg)
const ICON = { maskImage: 'url("/i.svg")', maskRepeat: "no-repeat", maskSize: "contain", backgroundColor: "red" };

test("clip-path, накладання, 3D і непоправна маска — кожне зі своїм кодом; плоске 3D і значок-маска не заважають", async () => {
  assert.equal(await why(styled({ clipPath: "circle(50%)" })), "clip-path");
  assert.equal(await why(styled({ mixBlendMode: "multiply" })), "blend");
  assert.equal(await why(styled({ transform: TURNED })), "transform-3d");
  assert.equal(await why(styled({ transform: "matrix3d(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, -0.002, 0, 0, 0, 1)" })), "transform-3d");
  assert.equal(await why(styled({ perspective: "400px" })), "transform-3d");
  assert.equal(await why(styled({ maskImage: "linear-gradient(black, transparent)" })), "mask");
  assert.equal(await why(styled({ webkitMaskImage: "linear-gradient(black, transparent)" })), "mask");
  assert.equal(await why(styled(ICON, {}, "text")), "mask");
  for (const style of [{ clipPath: "none", mixBlendMode: "normal", perspective: "none", maskImage: "none", transform: "none" }, { transform: MOVED },
    { transform: "matrix(0, 1, -1, 0, 0, 0)" }, ICON]) assert.equal(await why(styled(style)), "", JSON.stringify(style));
  assert.equal(await why(el("div", { rect: [10, 10, 1, 1], style: { clipPath: "inset(50%)" } })), "", "схований лише для читача");
});

test("псевдоелемент із тим самим — теж; без вмісту його нема", async () => {
  assert.equal(await why(styled({}, { "::before": { content: '""', mixBlendMode: "overlay" } })), "blend");
  assert.equal(await why(styled({}, { "::after": { content: '""', ...ICON } })), "");
  assert.equal(await why(styled({}, { "::after": { content: "none", mixBlendMode: "overlay" } })), "");
});

test("предок, чий бокс ділянки не торкає, а ефект накриває, — теж перешкода: і body, і html, і господар тіньового дерева", async () => {
  const far = [0, 2000, 100, 100];
  for (const style of [{ filter: "invert(1)" }, { mixBlendMode: "difference" }, { clipPath: "inset(10px)" }, { transform: TURNED }]) {
    const inside = el("div", { rect: at });
    assert.notEqual(await why(el("section", { rect: far, style }, el("div", { rect: [0, 0, 0, 0] }, inside))), "", JSON.stringify(style));
  }
  const win = page(el("body", {}, el("div", { rect: at })));
  win.document.documentElement.style.filter = "invert(1)";
  assert.equal((await blockers(win, box)).why, "filter");
  const inner = el("canvas", { rect: at, context: "webgl" }), host = el("x-card", { rect: at });
  host.shadowRoot = el("root", {}, inner);
  inner.parentElement = null;
  inner.root = { nodeType: 11, host };
  assert.equal(await why(host), "webgl", "усередині тіньового дерева");
  const plain = el("div", { rect: at });
  host.shadowRoot = el("root", {}, plain);
  plain.parentElement = null;
  plain.root = { nodeType: 11, host };
  host.style.filter = "blur(1px)";
  assert.equal(await why(host), "filter");
});

test("охоронця в кадрі нема — про полотно не знаємо нічого: картки нема; віддане воркеру — як WebGL", async () => {
  const win = page(el("body", {}, el("canvas", { rect: at })));
  delete win.__dcCanvas;
  assert.equal((await blockers(win, box)).why, "webgl");
  assert.equal(await why(el("canvas", { rect: at, context: "offscreen" })), "webgl");
});

test("яку маску знімок полагодить — те саме правило, що в самому ремонті: одна таблиця крізь обидві копії", () => {
  const H = "http://canvas.test", BASE = `${H}/p/`;
  const ok = (cs, want = `${H}/i.svg`) => [{ ...ICON, ...cs }, want];
  const no = (cs) => [{ ...ICON, ...cs }, null];
  const web = { maskImage: undefined, maskRepeat: undefined, maskSize: undefined, webkitMaskImage: ICON.maskImage, webkitMaskRepeat: "no-repeat", webkitMaskSize: "contain" };
  const table = [
    ok({}), ok(web), ok({ maskImage: 'url("i.svg")' }, `${BASE}i.svg`), ok({ maskImage: 'url("data:image/png;base64,AA")' }, "data:image/png;base64,AA"),
    ok({ maskImage: String.raw`url("data:image/svg+xml,<svg a=\"1\"/>")` }, new URL('data:image/svg+xml,<svg a="1"/>').href),
    ok({ maskImage: String.raw`url("data:text/plain,a\\b\26 c")` }, new URL(String.raw`data:text/plain,a\b&c`).href),
    ok({ maskRepeat: "repeat", maskSize: "100% 100%" }), ok({ maskOrigin: "content-box" }), ok({ paddingLeft: "4px" }),
    ok({ maskClip: "border-box", maskOrigin: "border-box", backgroundImage: "none", boxShadow: "none", maskMode: "match-source", borderTopWidth: "0px" }),
    ok({ maskRepeat: undefined, webkitMaskRepeat: "no-repeat" }), ok({ maskRepeat: undefined, webkitMaskRepeat: "repeat", maskSize: undefined, webkitMaskSize: "100% 100%" }),
    no({ maskImage: "none" }), no({ maskImage: "linear-gradient(black, transparent)" }), no({ maskImage: 'url("/a.svg"), url("/b.svg")' }),
    no({ maskImage: 'url("https://cdn.example/i.svg")' }), no({ maskImage: 'url("#m")' }), no({ maskImage: 'url("http://[")' }), no({ maskRepeat: "repeat" }),
    no({ maskMode: "luminance" }), no({ maskClip: "text" }), no({ backgroundImage: 'url("/b.png")' }), no({ boxShadow: "red 0px 0px 2px" }),
    ...["Top", "Right", "Bottom", "Left"].map((side) => no({ [`border${side}Width`]: "1px" })),
    ...["Top", "Right", "Bottom", "Left"].map((side) => no({ maskOrigin: "content-box", [`padding${side}`]: "2px" })),
  ];
  for (const [cs, want] of table) {
    assert.equal(capture(el("span"), cs, BASE, H), want, `ремонт: ${JSON.stringify(cs)}`);
    assert.equal(maskIcon(el("span"), cs, BASE, H), want, `картка: ${JSON.stringify(cs)}`);
  }
  const nodes = [...["img", "input", "textarea", "select", "canvas", "video", "iframe", "svg"].map((tag) => el(tag)), el("span", {}, "x"), el("span", {}, el("i"))];
  for (const node of nodes) {
    assert.equal(capture(node, ICON, BASE, H), null, `ремонт: ${node.tagName}`);
    assert.equal(maskIcon(node, ICON, BASE, H), null, `картка: ${node.tagName}`);
  }
  for (const both of [capture, maskIcon]) assert.equal(both(el("span", {}, "   "), ICON, BASE, H), `${H}/i.svg`, "самі пробіли — не вміст");
});

/* «Сам один»: плутати не було з чим — тоді й тепер. Хід часто міняє два місця сторінки, і за текстом чи оточенням елемент уже не впізнати. */
const site = ({ label = "Buy", para = "Old words", foot = "2026", title = "Plan", attrs = {} } = {}) => el("body", {},
  el("section", {}, el("h2", {}, title), el("p", {}, para), el("button", attrs, label)), el("footer", {}, el("p", {}, foot)));
const pinned = (body) => body.children[0].children[2];
const found = (a, b, node = pinned) => findAgain(mark(a, node(a)), b);

test("єдиний свого тега на сторінці знаходиться, хай би скільки місць змінив хід", () => {
  for (const [was, now] of [[{}, { label: "Order", para: "New words" }], [{}, { label: "Order", foot: "2027" }], [{}, { label: "Order", title: "Pricing", para: "x", foot: "y" }],
    [{ attrs: { id: "cta-2" } }, { attrs: { id: "cta-2" }, label: "Order", para: "New words" }]]) {
    const a = site(was), b = site(now);
    assert.equal(found(a, b), pinned(b), JSON.stringify(now));
  }
});

const section = (title, ...more) => el("section", {}, el("h2", {}, title), el("p", {}, `about ${title}`), ...more);
const iconButton = () => el("button", {}, el("svg", {}));

test("значок без підпису в секції із заголовком: секцію видно за заголовком, а в ній він один — і тоді, коли вище додано секцію", () => {
  const a = el("body", {}, section("Cart", iconButton()), section("Help", iconButton()));
  const b = el("body", {}, section("News"), section("Cart", iconButton()), section("Help", iconButton()));
  assert.equal(found(a, b, (x) => x.children[0].children[2]), b.children[1].children[2]);
  assert.equal(found(a, b, (x) => x.children[1].children[2]), b.children[2].children[2]);
});

test("відомий предок: власна ознака чи єдиний свого тега, найближчий — першим", () => {
  const a = el("body", {}, el("div", { id: "cart" }, iconButton()), el("div", {}, iconButton()));
  const b = el("body", {}, el("div", {}, iconButton()), el("div", {}, el("div", { id: "cart" }, iconButton())));
  assert.equal(found(a, b, (x) => x.children[0].children[0]), b.children[1].children[0].children[0]);
  const c = el("body", {}, el("nav", {}, iconButton()), el("div", {}, iconButton()));
  const d = el("body", {}, el("div", {}, iconButton()), el("div", {}, el("nav", {}, iconButton())));
  assert.equal(found(c, d, (x) => x.children[0].children[0]), d.children[1].children[0].children[0]);
});

const like = () => el("button", {}, "Like");

test("«сам один» не вгадує: секція з такою самою кнопкою вище й нові заголовки; дві кнопки в секції; заголовок двічі", () => {
  const a = el("body", {}, section("Reviews", like()));
  assert.equal(found(a, el("body", {}, section("Fresh", like()), section("Opinions", like())), (x) => x.children[0].children[2]), null);
  const c = el("body", {}, section("Cart", like()), section("Help", like()));
  assert.equal(found(c, el("body", {}, section("Cart", like(), like()), section("Help", like())), (x) => x.children[0].children[2]), null, "дві в секції тепер");
  const two = el("body", {}, section("Cart", iconButton(), iconButton()), section("Help", iconButton()));
  assert.equal(found(two, el("body", {}, section("Cart", iconButton()), section("Help", iconButton())), (x) => x.children[0].children[2]), null, "дві в секції тоді");
  const e = el("body", {}, section("Cart", iconButton()), section("Cart", iconButton()));
  assert.equal(found(e, el("body", {}, section("Cart", iconButton()), section("Cart", iconButton())), (x) => x.children[0].children[2]), null, "заголовок двічі тоді");
  const g = el("body", {}, section("Cart", iconButton()), section("Help", iconButton()));
  assert.equal(found(g, el("body", {}, section("Cart", iconButton()), section("Cart", iconButton())), (x) => x.children[0].children[2]), null, "заголовок двічі тепер");
});

test("заголовок вкладеної секції не називає зовнішню, а прибраний елемент не підмінюється з дальшого предка", () => {
  const outer = (title, mine, ...rest) => el("section", {}, el("section", {}, el("h2", {}, title), ...rest), ...(mine ? [iconButton()] : []));
  const a = el("body", {}, outer("Inner", true), section("Other", iconButton()));
  const b = el("body", {}, section("Other", iconButton()), el("section", {}, el("h2", {}, "Inner"), iconButton()));
  assert.equal(found(a, b, (x) => x.children[0].children[1]), null);
  const wrap = (...kids) => el("body", {}, el("main", {}, section("Cart", ...kids)), section("Help", iconButton()));
  const c = wrap(iconButton());
  const d = el("body", {}, el("main", {}, section("Cart"), iconButton()), section("Help", iconButton()));
  assert.equal(found(c, d, (x) => x.children[0].children[0].children[2]), null, "секція є, а кнопки в ній нема");
});

test("рядки, однакові у всьому, крім значення, пересортовані: місце серед сусідів нічого не каже", () => {
  const rows = (...values) => el("body", {}, el("ul", {}, ...values.map((v) => el("li", {}, el("span", {}, "Price"), el("b", {}, v)))));
  const a = rows("10", "20"), b = rows("25", "15");
  for (const n of [0, 1]) assert.equal(found(a, b, (x) => x.children[0].children[n].children[1]), null, `рядок ${n}`);
});

/* Що навколо — лише те, що на сторінці: не вище за body, без скриптів, стилів і наших панелей. */
const whole = (css, ...body) => { const b = el("body", {}, ...body); el("html", {}, el("head", {}, el("title", {}, `макет ${css}`), el("style", {}, css)), b); return b; };      // назва сторінки — теж вище за body
const noise = () => [el("div", { "data-comment-layer": "" }, "Коментарі 3"), el("div", { "data-canvas-inspector": "" }, "12px"), el("script", {}, "v=2"), el("noscript", {}, "no js"),
  el("template", {}, "row"), el("div", { "data-deai-marks": "" }, "1")];

test("єдиний заголовок сторінки: оточення порожнє — хоч би що мінялось у head, у наших панелях чи скриптах", () => {
  const a = whole("h1{color:red}", el("h1", {}, "Welcome"));
  const b = whole("h1{color:blue}", el("h1", {}, "Hello there"), ...noise());
  assert.equal(mark(a, a.children[0]).ctx, "");
  assert.equal(mark(b, b.children[0]).ctx, "");
  assert.equal(findAgain(mark(a, a.children[0]), b), b.children[0]);
});

test("скрипт і стиль поруч чи всередині не міняють ані оточення, ані власного тексту", () => {
  const card = (name, v) => el("div", {}, el("span", {}, name), el("button", {}, "Buy"), el("script", {}, `v=${v}`), el("style", {}, `.v${v}{}`));
  const a = el("body", {}, card("Free", 1), card("Team", 1)), b = el("body", {}, card("Free", 2), card("Team", 2), ...noise());
  assert.equal(findAgain(mark(a, a.children[1].children[1]), b), b.children[1].children[1]);
  const m = mark(a, a.children[0]);
  assert.deepEqual([m.text, m.ctx.includes("v=")], ["freebuy", false]);
  assert.equal(findAgain(m, b), b.children[0], "секція зі стилем усередині");
});

test("два заголовки на такій сторінці, один переписано: за місцем — лише коли таке оточення мав один", () => {
  const two = (first, ...rest) => whole("", el("h2", {}, first), el("h2", {}, "Team"), ...rest);
  const a = two("Free"), b = two("Starter", ...noise());
  assert.equal(findAgain(mark(a, a.children[0]), b), b.children[0]);
  const rows = (x, y) => whole("", el("div", {}, el("i", {}, "Price"), el("h2", {}, x)), el("div", {}, el("i", {}, "Price"), el("h2", {}, y)));
  const c = rows("10", "20");
  assert.equal(findAgain(mark(c, c.children[0].children[1]), rows("25", "15")), null);
});

test("єдиний свого тега прямо в body, без жодного предка, переписаний разом із рештою", () => {
  const a = el("body", {}, el("p", {}, "Old"), el("button", {}, "Buy"));
  const b = el("body", {}, el("nav", {}, "Menu"), el("p", {}, "New"), el("button", {}, "Order"));
  assert.equal(findAgain(mark(a, a.children[1]), b), b.children[2]);
});

test("ефект господаря тіньового дерева накриває, навіть коли його власний бокс ділянки не торкає", async () => {
  const inner = el("div", { rect: at }), host = el("x-card", { rect: [0, 2000, 100, 100], style: { filter: "blur(1px)" } });
  host.shadowRoot = el("root", {}, inner);
  inner.parentElement = null;
  inner.root = { nodeType: 11, host };
  assert.equal(await why(host), "filter");
});

/* «Сам один» відповідає, лише коли знайдений ще й виглядає так само, а сторінка тримає стільки ж таких елементів. */
const drawn = (d, attrs = {}) => el("button", attrs, el("svg", {}, el("path", { d })));
const block = (title, ...kids) => el("section", {}, el("h2", {}, title), ...kids);
const pin = (body) => body.children[0].children[1];

test("чотири випадки ревʼю: заголовки поміняли місцями, обгорнутий заголовок, прибрана кнопка й додана інша — нема; єдиний h1 іншого вигляду — можна", () => {
  const a = el("body", {}, block("Plans", drawn("M1")), block("Help", drawn("M2")));
  assert.equal(findAgain(mark(a, pin(a)), el("body", {}, block("Help", drawn("M1")), block("Plans", drawn("M2")))), null);
  const div = (...k) => el("div", {}, ...k), btn = (t) => el("button", {}, t);
  const c = el("body", {}, div(div(el("h2", {}, "Team"), el("p", {}, "text"), div(btn("Invite")))), div(btn("Other"), btn("More")));
  const d = el("body", {}, div(div(div(el("h2", {}, "Team"), btn("Export")), el("p", {}, "new"), div(btn("Invite people")))), div(btn("Other"), btn("More")));
  assert.equal(findAgain(mark(c, c.children[0].children[0].children[2].children[0]), d), null);
  const e = el("body", {}, div(el("p", {}, "Danger"), btn("Delete")), div(el("p", {}, "List")));
  const f = el("body", {}, div(el("p", {}, "Danger zone moved")), div(el("p", {}, "List"), btn("Export CSV")));
  assert.equal(findAgain(mark(e, e.children[0].children[1]), f), null);
  const g = el("body", {}, el("h1", {}, "Dashboard"), el("p", {}, "x")), h = el("body", {}, el("div", {}, el("h1", {}, "Settings")));
  assert.equal(findAgain(mark(g, g.children[0]), h), h.children[0].children[0]);
});

test("власні ознаки елемента мають збігтися: кожна окремо", () => {
  const page1 = (attrs, ...kids) => el("body", {}, el("button", attrs, ...(kids.length ? kids : ["Old"])));
  const moved = (attrs, ...kids) => el("body", {}, el("button", attrs, ...(kids.length ? kids : ["New"])), el("p", {}, "x"));
  const same = { class: "b primary", title: "t", name: "n", type: "submit", href: "/a", role: "tab" };
  const a = page1(same);
  const b = moved({ ...same, class: "primary  b cl-hl cl-msel" });
  assert.equal(findAgain(mark(a, a.children[0]), b), b.children[0], "перейменування, інший порядок класів і наведення коментатора");
  for (const k of Object.keys(same)) assert.equal(findAgain(mark(a, a.children[0]), moved({ ...same, [k]: "other" })), null, k);
  const l = page1({ "aria-label": "row 1" });
  assert.equal(findAgain(mark(l, l.children[0]), moved({ "aria-label": "row 2" })), null, "aria-label із номером імʼям не є, але ознакою вигляду є");
  const i = page1({}, el("i", {}), "Old"), j = moved({}, el("b", {}), "New");
  assert.equal(findAgain(mark(i, i.children[0]), j), null, "інші дочірні теги");
  const k = el("body", {}, drawn("M1")), m = el("body", {}, drawn("M2"));
  assert.equal(findAgain(mark(k, k.children[0]), m), null, "інша іконка");
});

test("на сторінці має бути стільки ж таких елементів, і старий текст не сидить на іншому", () => {
  const a = el("body", {}, block("Cart", el("button", {}, "Buy")), block("Help", el("button", {}, "Ask")));
  const more = el("body", {}, block("Cart", el("button", {}, "Order"), el("p", {}, "new")), block("Help", el("button", {}, "Ask")), block("New", el("button", {}, "Go")));
  assert.equal(findAgain(mark(a, pin(a)), more), null, "одним більше");
  assert.equal(findAgain(mark(a, pin(a)), el("body", {}, block("Cart", el("button", {}, "Order"), el("p", {}, "new")))), null, "одним менше");
  const twins = el("body", {}, block("Cart", el("button", {}, "Buy")), block("Help", el("button", {}, "Buy")));
  const moved = el("body", {}, block("Cart", el("button", {}, "Order")), block("Help", el("button", {}, "Buy")));
  assert.equal(findAgain(mark(twins, pin(twins)), moved), null, "старий напис і далі на іншій кнопці: можливо, переїхала та сама");
});

test("єдиний на сторінці: те саме місце — чи тег, якого на сторінці буває один", () => {
  const wrapped = (tag, ...first) => el("body", {}, ...first, el("div", {}, el(tag, {}, "New words")));
  for (const tag of ["h1", "main", "nav", "header", "footer", "form", "aside"]) {
    const a = el("body", {}, el(tag, {}, "Old words"), el("p", {}, "x")), b = wrapped(tag);
    assert.equal(findAgain(mark(a, a.children[0]), b), b.children[0].children[0], tag);
  }
  const a = el("body", {}, el("button", {}, "Old words"), el("p", {}, "x"));
  assert.equal(findAgain(mark(a, a.children[0]), wrapped("button")), null, "кнопка переїхала — невідомо, чи та");
});

test("заголовки читаються й домів не більше трьох, найближчих", () => {
  let node = el("button", {}, "Buy");
  for (let n = 0; n < 6; n++) node = el(`x-${n}`, {}, el("h2", {}, `Title ${n}`), node);
  const a = el("body", {}, node);
  let leaf = a;
  while (leaf.tagName !== "BUTTON") leaf = leaf.children[leaf.children.length - 1];
  const homes = mark(a, leaf).homes;
  assert.deepEqual([homes.length, homes[0].tag], [3, "x-0"]);
});

const sheet = (n) => el("body", {}, ...Array.from({ length: n }, (_, i) => el("p", { rect: [0, 0, 10, 10] }, `row ${i}`)));
const asWin = (body) => page(body);

test("мітки однієї відправки: ланцюжки пінів, між пінами — хід сторінки", async () => {
  const body = sheet(3);
  let turns = 0;
  const got = await marksOf([body.children[0], body.children[2]], asWin(body), fp, { turn: async () => { turns += 1; } });
  assert.deepEqual([got.why, got.chains.length, turns], ["", 2, 2]);
  assert.deepEqual(got.chains[1], chainOf(body.children[2], asWin(body), fp));
});

test("мітки не вкладаються в бюджет чи сторінка завелика — `too-big`; час ходу сторінки в бюджет не йде", async () => {
  const body = sheet(50);
  let clock = 0;
  const now = () => clock;
  const ticking = () => (clock += 1);
  assert.equal(MARK_MS, 150);
  assert.deepEqual(await marksOf([body.children[0]], asWin(body), fp, { now: ticking, budget: 20 }), { why: "too-big" }, "питаємо між елементами");
  assert.ok(clock < 30, `спинились одразу: ${clock}`);
  clock = 0;
  const slow = await marksOf([body.children[0], body.children[1]], asWin(body), fp, { now, budget: 20, turn: async () => { clock += 1000; } });
  assert.equal(slow.why, "");
  clock = 0;
  const over = await marksOf([body.children[0], body.children[1]], asWin(body), (n, r) => { clock += 15; return fp(n, r); }, { now, budget: 20, turn: async () => {} });
  assert.deepEqual(over, { why: "too-big" }, "бюджет один на всю відправку");
  assert.deepEqual(await marksOf([], asWin(sheet(4001)), fp), { why: "too-big" });
});

test("дім: єдиний у ньому тоді й тепер, і сам дім — один", () => {
  const two = el("body", {}, el("section", {}, el("h2", {}, "Cart"), el("button", {}, "Buy"), el("button", {}, "More")), el("div", {}));
  const one = el("body", {}, el("section", {}, el("h2", {}, "Cart"), el("button", {}, "Order")), el("div", {}, el("button", {}, "Else")));
  assert.equal(findAgain(mark(two, pin(two)), one), null, "тоді в домі їх було два");
  const a = el("body", {}, block("Cart", el("button", {}, "Buy")), block("Help", el("button", {}, "Ask")));
  const crowded = el("body", {}, el("section", {}, el("h2", {}, "Cart"), el("button", {}, "Order"), el("button", {}, "Other")), block("Help"));
  assert.equal(findAgain(mark(a, pin(a)), crowded), null, "тепер у домі їх два");
  const card = (note, say) => el("article", {}, el("p", {}, note), el("button", {}, say));
  const c = el("body", {}, card("Old note", "Buy"), el("div", {}, el("button", {}, "Ask")));
  const d = el("body", {}, card("New note", "Order"), el("article", {}), el("div", {}, el("button", {}, "Ask")));
  assert.equal(findAgain(mark(c, pin(c)), d), null, "домів стало два");
});

test("бюджет питають між елементами: близнюки й предки; після останнього кроку — теж; чужа помилка не `too-big`", async () => {
  const asked = async (body, target) => {
    let n = 0;
    await marksOf([target], asWin(body), fp, { now: () => { n += 1; return 0; } });
    return n;
  };
  const flat = sheet(60);
  assert.ok(await asked(flat, flat.children[0]) >= 60, "по разу на близнюка");
  let deep = el("button", {}, "Buy");
  const leaf = deep;
  for (let n = 0; n < 40; n++) deep = el(`x-${n}`, {}, deep);
  const spare = Array.from({ length: 40 }, (_, n) => el(`x-${n}`, {}));
  assert.ok(await asked(el("body", {}, deep, ...spare), leaf) >= 40, "по разу на предка");
  let clock = 0;
  const slowLast = el("body", {}, el("p", {}, "a"));
  const get = slowLast.children[0].getAttribute.bind(slowLast.children[0]);
  slowLast.children[0].getAttribute = (name) => { if (name === "role") clock += 100; return get(name); };
  assert.deepEqual(await marksOf([slowLast.children[0]], asWin(slowLast), fp, { now: () => clock, budget: 20 }), { why: "too-big" });
  await assert.rejects(marksOf([flat.children[0]], asWin(flat), () => { throw new Error("boom"); }), /boom/);
});

test("між пінами за замовчуванням — нова задача", async () => {
  const Real = globalThis.MessageChannel;
  let tasks = 0;
  globalThis.MessageChannel = class extends Real { constructor() { super(); tasks += 1; } };
  const body = sheet(3);
  try { await marksOf([body.children[0], body.children[1], body.children[2]], asWin(body), fp); } finally { globalThis.MessageChannel = Real; }
  assert.equal(tasks, 3);
});

/* Малий елемент (кнопка, посилання, чип) хешується з усіма нащадками: іконки бувають не лише `path`. */
const ICONS = {
  "спрайт `<use href>`": (i) => el("svg", {}, el("use", { href: `#${i}` })),
  "спрайт `<use xlink:href>`": (i) => el("svg", {}, el("use", { "xlink:href": `#${i}` })),
  "іконковий шрифт": (i) => el("i", { class: `icon-${i}` }),
  "`<img src>`": (i) => el("img", { src: `${i}.svg` }),
  "`d` контуру": (i) => el("svg", {}, el("path", { d: i })),
};
const withIcon = (make, i, ...label) => el("button", {}, make(i), ...label);

test("будь-яка іконка: заголовки поміняли місцями — нема; лише перейменували — є; іконку на місці замінили — нема", () => {
  for (const [kind, make] of Object.entries(ICONS)) {
    const a = el("body", {}, block("Plans", withIcon(make, "trash")), block("Help", withIcon(make, "edit")));
    const swapped = el("body", {}, block("Help", withIcon(make, "trash")), block("Plans", withIcon(make, "edit")));
    assert.equal(findAgain(mark(a, pin(a)), swapped), null, `${kind}: поміняли місцями`);
    const cart = (note, icon, ...label) => el("body", {}, block("Cart", withIcon(make, icon, ...label), el("p", {}, note)), block("Help", withIcon(make, "edit", "Ask")));
    const one = cart("old", "trash", "Delete"), renamed = cart("new", "trash", "Remove");       // інше оточення: місце не вирішує, лише вигляд
    assert.equal(findAgain(mark(one, pin(one)), renamed), pin(renamed), `${kind}: лише напис`);
    assert.equal(findAgain(mark(one, pin(one)), cart("new", "edit", "Edit")), null, `${kind}: інша іконка`);
    const bare = cart("old", "trash");
    assert.equal(findAgain(mark(bare, pin(bare)), cart("old", "edit")), null, `${kind}: інша іконка на тому самому місці, без напису`);
  }
});

test("позначки коментатора на нащадках і на самій картинці-піні: перші не рахуються, чужий `src` — інший елемент", () => {
  const page1 = (cls, label) => el("body", {}, el("button", {}, el("i", { class: cls }), label), el("p", {}, "x"));
  const a = page1("icon-a b", "Old");
  const b = page1("b cl-hl icon-a cl-msel", "New");
  assert.equal(findAgain(mark(a, a.children[0]), b), b.children[0]);
  const img = (src) => el("body", {}, el("img", { src }), el("p", {}, "x"));
  const c = img("a.png");
  assert.equal(findAgain(mark(c, c.children[0]), img("b.png")), null);
});

test("дюжина нащадків — ще малий; секцію, в якій хід змінив і тексти, й іконки, знаходимо за місцем", () => {
  const bars = (n, i) => Array.from({ length: n - 2 }, () => el("b", {})).concat(el("svg", {}, el("use", { href: `#${i}` })));
  const page1 = (n, i) => el("body", {}, el("div", {}, ...bars(n, i)), el("p", {}, "x"));
  const a = page1(12, "trash");
  assert.equal(findAgain(mark(a, a.children[0]), page1(12, "edit")), null, "12 нащадків");
  const c = page1(13, "trash"), d = page1(13, "edit");
  assert.equal(findAgain(mark(c, c.children[0]), d), d.children[0], "13 нащадків");
  const section = (title, say, icon) => el("section", {}, el("h2", {}, title), el("ul", {}, ...Array.from({ length: 6 }, (_, n) =>
    el("li", {}, el("svg", {}, el("path", { d: `${icon}${n}` })), `${say} ${n}`))));
  const e = el("body", {}, section("Plans", "Old", "M"), el("footer", {}, "f"));
  const f = el("body", {}, section("Tariffs", "New", "Z"), el("footer", {}, "f"));
  assert.equal(findAgain(mark(e, e.children[0]), f), f.children[0]);
});

test("великий елемент: власні класи, `href` і прямі дочірні теги — теж його вигляд", () => {
  const big = (attrs, last = "b") => el("body", {}, el("a", attrs, ...Array.from({ length: 12 }, () => el("b", {})), el(last, {})), el("p", {}, "x"));
  const a = big({ class: "card", href: "/a" });
  const found = (now) => findAgain(mark(a, a.children[0]), now);
  const same = big({ class: "card", href: "/a" });
  assert.equal(found(same), same.children[0]);
  assert.equal(found(big({ class: "tile", href: "/a" })), null, "клас");
  assert.equal(found(big({ class: "card", href: "/b" })), null, "href");
  assert.equal(found(big({ class: "card", href: "/a" }, "i")), null, "дочірні теги");
});

test("мітки починаються з ходу сторінки: у самому виклику не читається нічого", async () => {
  const body = el("body", {}, el("button", {}, "Buy"));
  let read = 0;
  const fp = fingerprint(tagPath);
  const pending = marksOf([body.children[0]], page(body), (n, r) => { read += 1; return fp(n, r); });
  assert.equal(read, 0);
  assert.equal((await pending).chains.length, 1);
});
