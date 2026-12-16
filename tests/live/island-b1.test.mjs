/**
 * Острівець, етап B1, у справжньому браузері: підказки ДС над острівцем (з клавішею, довга назва, вузьке вікно, у оболонці — одна), оновлення НА МІСЦІ
 * (торець, число, перелив, верхня секція: той самий вузол острівця, та сама марка, той самий живий регіон, фокус не губиться), слова не рухають пігулку (М7),
 * рух верхньої секції: звичайний, «менше руху», перервані відкрити→закрити→відкрити, сховану вкладку, вузол, якого вже нема.
 * Сторінка — вітрина `ds.html` зі статичного сервера (`_ds-static.mjs`); острівець будуємо модулями ДС просто на ній. Оболонка — `startServer` з `fixture.mjs`.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";
import { freePort } from "./_port.mjs";
import { serveApp } from "./_ds-static.mjs";
import { startServer, taskFixture } from "./fixture.mjs";

const ISLAND_B1_PORT_BASE = 46100;

let server, browser, base;
test.before(async () => {
  server = await serveApp(await freePort(ISLAND_B1_PORT_BASE));
  base = server.base;
  browser = await chromium.launch();
});
test.after(async () => { await browser?.close(); await server?.close(); });

const WORDS = { idle: "Agent", reading: "Reading", thinking: "Thinking", working: "Working", checking: "Checking", finishing: "Finishing", editing: "Editing",
  waiting: "Waiting", done: "Done", stopped: "Stopped", off: "Off" };

/** Чиста сторінка з токенами й стилями ДС, без вітрини: вітрина вже ставить на документ власну підказку, і друга побігла б з нашою (дві підказки разом). */
const BLANK = '<!doctype html><html lang="en"><head><meta charset="utf-8"><link rel="stylesheet" href="tokens.css"><link rel="stylesheet" href="ds.css">'
  + '<style>body{margin:0;background:var(--ds-bg-base);color:var(--ds-fg-1);font-family:var(--ds-font);font-size:var(--ds-fs-3)}</style></head><body></body></html>';

/** Порожня сторінка вітрини + острівець, змонтований у `#host` унизу вікна. Повертає сторінку з `window.__b1` (модулі й острівець). */
async function open(opts = {}) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, ...opts });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await page.route(`${base}/b1-blank.html`, (route) => route.fulfill({ contentType: "text/html", body: BLANK }));
  await page.goto(`${base}/b1-blank.html`);
  await page.evaluate(async (words) => {
    const isl = await import("/ds-island.js"), tip = await import("/ds-tooltip.js"), btn = await import("/ds-button.js"), fld = await import("/ds-field.js"), mo = await import("/motion.js");
    document.body.insertAdjacentHTML("beforeend", '<div id="host" style="position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:5"></div>');
    const host = document.getElementById("host");
    const agent = (state, more = {}) => ({ state, words, name: "Agent", live: `Agent: ${state}`, key: "b1", shimmer: true, ...(more.send ? {} : { add: { label: "Ask the agent", kbd: "G" } }), ...more });
    const tools = btn.buttonHTML({ label: "Comments", icon: "comment", iconOnly: true, kind: "ghost", size: "sm", attrs: 'data-tip="Comments" data-tip-kbd="C"' })
      + btn.buttonHTML({ label: "Inspector", icon: "inspect", iconOnly: true, kind: "ghost", size: "sm", attrs: 'data-tip="Inspector" data-tip-kbd="I"' });
    host.innerHTML = isl.islandHTML({ agent: agent("idle"), toolsHTML: tools });
    const island = host.querySelector(".ds-island");
    isl.attachIsland(island);
    tip.mountTooltips(host);
    window.__b1 = { isl, tip, btn, fld, host, island, agent, tools, env: mo.browserEnv(window) };
  }, WORDS);
  return { page, errors };
}

const px = (n) => Math.round(n * 100) / 100;

test("підказка кнопки острівця: ДС, НАД острівцем, по центру кнопки, із назвою й клавішею; нижній край — вище за верх острівця", async () => {
  const { page, errors } = await open();
  await page.evaluate(() => { const h = document.getElementById("host"); h.style.bottom = "auto"; h.style.top = "300px"; });   // посередині вікна: внизу місця вдосталь, тож «над» — не випадковість
  const b = page.locator('#host [data-tip="Comments"]');
  await b.hover();
  await page.waitForSelector(".ds-tip:popover-open");
  const r = await page.evaluate(() => {
    const t = document.querySelector(".ds-tip"), el = document.querySelector('#host [data-tip="Comments"]'), isl = document.querySelector("#host .ds-island");
    const tb = t.getBoundingClientRect(), bb = el.getBoundingClientRect(), ib = isl.getBoundingClientRect();
    return { text: t.querySelector(".ds-tip__text").textContent, kbd: t.querySelector(".ds-kbd")?.textContent, above: tb.bottom <= ib.top, dx: Math.abs((tb.left + tb.width / 2) - (bb.left + bb.width / 2)) };
  });
  assert.deepEqual([r.text, r.kbd, r.above], ["Comments", "C", true]);
  assert.ok(r.dx <= 2, `по центру кнопки: ${r.dx}`);
  assert.deepEqual(errors, []);
  await page.close();
});

test("підказка з клавіатури: фокус на кнопці острівця показує ту саму підказку; Esc її ховає", async () => {
  const { page } = await open();
  await page.keyboard.press("Tab");   // остання взаємодія — клавіатура: :focus-visible
  await page.evaluate(() => document.querySelector('#host [data-tip="Inspector"]').focus());
  await page.waitForSelector(".ds-tip:popover-open");
  assert.equal(await page.locator(".ds-tip .ds-tip__text").textContent(), "Inspector");
  await page.keyboard.press("Escape");
  assert.equal(await page.locator(".ds-tip:popover-open").count(), 0);
  await page.close();
});

test("підказка іде за елементом: змінили data-tip і data-tip-kbd — текст переписано, плашка не блимнула; елемент прибрали — підказка зникла", async () => {
  const { page, errors } = await open();
  await page.locator('#host [data-tip="Comments"]').hover();
  await page.waitForSelector(".ds-tip:popover-open");
  const r = await page.evaluate(async () => {
    const el = document.querySelector('#host [data-tip="Comments"]'), tip = document.querySelector(".ds-tip");
    let closed = 0; tip.addEventListener("toggle", (e) => { if (e.newState === "closed") closed += 1; });
    el.setAttribute("data-tip", "Notes"); el.setAttribute("data-tip-kbd", "N");
    await new Promise((x) => setTimeout(x, 50));
    const mid = { text: tip.querySelector(".ds-tip__text").textContent, kbd: tip.querySelector(".ds-kbd")?.textContent, open: tip.matches(":popover-open"), closed };
    el.remove();
    await new Promise((x) => setTimeout(x, 50));
    return { mid, open: tip.matches(":popover-open") };
  });
  assert.deepEqual(r.mid, { text: "Notes", kbd: "N", open: true, closed: 0 });
  assert.equal(r.open, false);
  assert.deepEqual(errors, []);
  await page.close();
});

test("перемальовка ряду інструментів під відкритою підказкою: ті самі кнопки під вказівником (тричі) — підказка лишається над новою; перемальовано сусіда — лишається; елемента нема — ховається одразу й не висить над зниклим", async () => {
  const { page, errors } = await open();
  await page.locator('#host [data-tip="Comments"]').hover();
  await page.waitForSelector(".ds-tip:popover-open");
  for (let n = 1; n <= 3; n++) {
    const r = await page.evaluate(async () => {
      const tools = document.querySelector("#host .ds-island__tools");
      tools.innerHTML = window.__b1.tools;                              // застосунок перемальовує ряд на кожну зміну стану: нові кнопки, ті самі, під нерухомим вказівником
      const seen = [];
      for (let k = 0; k < 5; k++) { await new Promise((x) => setTimeout(x, 60)); seen.push(document.querySelector(".ds-tip").matches(":popover-open")); }
      const b = document.querySelector('#host [data-tip="Comments"]').getBoundingClientRect(), t = document.querySelector(".ds-tip").getBoundingClientRect();
      return { seen, dx: Math.abs(t.left + t.width / 2 - (b.left + b.width / 2)) };
    });
    assert.deepEqual(r.seen, [true, true, true, true, true], `перемальовка ${n}: підказка мусить лишатись відкритою`);
    assert.ok(r.dx <= 2, `перемальовка ${n}: підказка стоїть над новою кнопкою (зсув ${r.dx} px)`);
  }
  const sibling = await page.evaluate(async () => {
    const other = document.querySelector('#host [data-tip="Inspector"]');
    other.replaceWith(other.cloneNode(true));                          // змінився сусід, а елемент підказки на місці: спостерігач не мусить ховати нічого
    await Promise.resolve();
    return document.querySelector(".ds-tip").matches(":popover-open");
  });
  assert.equal(sibling, true, "перемальовка сусіда не ховає підказку");
  const r = await page.evaluate(async () => {
    const tools = document.querySelector("#host .ds-island__tools");
    tools.innerHTML = "<span>—</span>";                               // нової кнопки під вказівником нема, тож підказці не за чим іти
    await Promise.resolve();                                           // спостерігач працює в мікрозадачі: раніше за будь-яку подію вказівника
    return document.querySelector(".ds-tip").matches(":popover-open");
  });
  assert.equal(r, false, "підказка не висить над зниклим елементом");
  assert.deepEqual(errors, []);
  await page.close();
});

test("заблокований інструмент «Флоу» (aria-disabled): наведення доходить і підказка ДС видно над острівцем", async () => {
  const { page, errors } = await open();
  await page.evaluate(async () => {
    const m = await import("/island.js");
    document.querySelector("#host .ds-island__tools").innerHTML = m.islandToolsHTML({ screen: "task", mode: "overview", flow: true, flowEdit: { tool: "select", locked: true } });
  });
  const b = page.locator('#host [data-act="fxtool"][data-val="decision"]');
  assert.equal(await b.getAttribute("aria-disabled"), "true");
  assert.equal(await b.getAttribute("disabled"), null);
  await b.hover();
  await page.waitForSelector(".ds-tip:popover-open");
  const r = await page.evaluate(() => { const t = document.querySelector(".ds-tip").getBoundingClientRect(), i = document.querySelector("#host .ds-island").getBoundingClientRect(); return { text: document.querySelector(".ds-tip__text").textContent, above: t.bottom <= i.top }; });
  assert.equal(r.above, true);
  assert.ok(r.text.length > 0);
  assert.deepEqual(errors, []);
  await page.close();
});

test("довга назва й вузьке вікно (420 px): підказка не виходить за вікно ні зліва, ні справа, ні вгору", async () => {
  const { page } = await open();
  await page.setViewportSize({ width: 420, height: 800 });
  await page.evaluate(() => {
    const el = document.querySelector('#host [data-tip="Comments"]');
    el.setAttribute("data-tip", "A very long tool name that wants more room than a narrow window of four hundred and twenty pixels can give it");
    el.removeAttribute("data-tip-kbd");
  });
  await page.locator("#host [data-tip^='A very long']").hover();
  await page.waitForSelector(".ds-tip:popover-open");
  const r = await page.evaluate(() => { const b = document.querySelector(".ds-tip").getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, w: innerWidth }; });
  assert.ok(r.l >= 0 && r.r <= r.w && r.t >= 0, JSON.stringify(r));
  await page.close();
});

test("оновлення на місці: торець зʼявляється, міняє число й зникає — острівець, пігулка, марка й живий регіон ті самі; фокус на пігулці не губиться", async () => {
  const { page, errors } = await open();
  const r = await page.evaluate(async () => {
    const { isl, island, agent, env } = window.__b1;
    const pick = () => ({ island: document.querySelector("#host .ds-island"), pill: island.querySelector(".ds-island__pill"), mark: island.querySelector(".ds-island__mark"),
      live: island.querySelector(".ds-island__live"), count: document.querySelectorAll("#host .ds-island").length, live_n: island.querySelectorAll(".ds-island__live").length });
    const a = pick(), seen = [];
    a.pill.focus();
    const same = (b) => b.island === a.island && b.pill === a.pill && b.mark === a.mark && b.live === a.live && b.count === 1 && b.live_n === a.live_n;
    isl.setIslandAgent(island, agent("working", { send: { text: "3", label: "Send the batch: 3 edits", tip: "Send · 3" } }), env);
    const send = island.querySelector('[data-island="send"]');
    seen.push(["зʼявився", !!send, same(pick()), document.activeElement === a.pill]);
    isl.setIslandAgent(island, agent("working", { send: { text: "4", label: "Send the batch: 4 edits", tip: "Send · 4" } }), env);
    seen.push(["те саме число", island.querySelector('[data-island="send"]') === send, send.textContent.trim() === "4", same(pick())]);
    send.focus();
    isl.setIslandAgent(island, agent("done"), env);
    seen.push(["зник", island.querySelector('[data-island="send"]') === null, same(pick()), document.activeElement === a.pill, !island.querySelector(".ds-island__agent").hasAttribute("data-cap")]);
    return seen;
  });
  for (const [name, ...checks] of r) assert.ok(checks.every(Boolean), `${name}: ${JSON.stringify(checks)}`);
  assert.deepEqual(errors, []);
  await page.close();
});

test("торець на місці: вид, чергу, назву, підказку, клавішу, число й іконку міняє той самий вузол — без перестворення й без втрати фокуса", async () => {
  const { page, errors } = await open();
  const r = await page.evaluate(async () => {
    const { isl, island, agent, env } = window.__b1;
    isl.setIslandAgent(island, agent("working", { send: { text: "3", label: "Send 3", tip: "Send · 3", kbd: "K" } }), env);
    const send = island.querySelector('[data-island="send"]');
    send.focus();
    const snap = () => ({ same: island.querySelector('[data-island="send"]') === send, focus: document.activeElement === send, primary: send.classList.contains("ds-btn--primary"),
      pressed: send.getAttribute("aria-pressed"), label: send.getAttribute("aria-label"), tip: send.getAttribute("data-tip"), kbd: send.getAttribute("data-tip-kbd"),
      n: send.querySelector(".ds-island__send-n")?.textContent ?? null, icon: send.querySelector("svg use")?.getAttribute("href") });
    const out = [snap()];
    isl.setIslandAgent(island, agent("working", { send: { kind: "default", text: "2", label: "Queued 2", tip: "Queued · 2", pressed: true, icon: "clock" } }), env);
    out.push(snap());
    isl.setIslandAgent(island, agent("working", { send: { text: "", label: "Send", icon: "up" } }), env);
    out.push(snap());
    return out;
  });
  assert.deepEqual(r[0], { same: true, focus: true, primary: true, pressed: null, label: "Send 3", tip: "Send · 3", kbd: "K", n: "3", icon: "#i-up" });
  assert.deepEqual(r[1], { same: true, focus: true, primary: false, pressed: "true", label: "Queued 2", tip: "Queued · 2", kbd: null, n: "2", icon: "#i-clock" });
  assert.deepEqual(r[2], { same: true, focus: true, primary: true, pressed: null, label: "Send", tip: "Send", kbd: null, n: null, icon: "#i-up" });
  assert.deepEqual(errors, []);
  await page.close();
});

test("меню radio: відкривається над кнопкою (side), стрілки ходять по пунктах, Enter вибирає один і знімає позначку з решти групи (чужі пункти не чіпає), Esc повертає фокус на кнопку", async () => {
  const { page, errors } = await open();
  await page.evaluate(async () => {
    const m = await import("/ds-menu.js");
    document.body.insertAdjacentHTML("beforeend", '<button id="mt" style="position:fixed;left:40%;top:300px">Mode</button>' + m.menuHTML({ id: "mm", label: "Mode", side: "above", items: [
      { type: "radio", label: "Element", checked: true, group: "m", attrs: 'data-value="element"' },
      { type: "radio", label: "Text", group: "m", attrs: 'data-value="text"' },
      { type: "sep" },
      { type: "check", label: "Freeze", attrs: 'data-value="freeze"' }] }));
    window.__picked = [];
    m.attachMenu(document.getElementById("mt"), document.getElementById("mm"), { onSelect: (e) => window.__picked.push([e.value, e.checked]) });
  });
  const state = () => page.evaluate(() => ({ checks: [...document.querySelectorAll("#mm [role^=menuitem]")].map((b) => b.getAttribute("aria-checked")),
    roles: [...document.querySelectorAll("#mm [role^=menuitem]")].map((b) => b.getAttribute("role")), focus: document.activeElement?.id || document.activeElement?.dataset?.value || null, picked: window.__picked }));
  await page.click("#mt");
  await page.waitForSelector("#mm:popover-open");
  await page.waitForFunction(() => document.activeElement?.dataset?.value === "element");
  const geo = await page.evaluate(() => { const m = document.getElementById("mm").getBoundingClientRect(), t = document.getElementById("mt").getBoundingClientRect(); return m.bottom <= t.top + 1; });
  assert.equal(geo, true, "меню над кнопкою");
  assert.deepEqual((await state()).roles, ["menuitemradio", "menuitemradio", "menuitemcheckbox"]);
  await page.keyboard.press("ArrowDown");
  assert.equal((await state()).focus, "text", "стрілка вниз — наступний пункт");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => !document.getElementById("mm").matches(":popover-open"));
  const after = await state();
  assert.deepEqual(after.checks, ["false", "true", "false"], "вибрано Text, Element знято, Freeze не чіпано");
  assert.deepEqual(after.picked, [["text", true]]);
  assert.equal(after.focus, "mt", "фокус повернувся на кнопку");
  await page.click("#mt");
  await page.waitForSelector("#mm:popover-open");
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.getElementById("mm").matches(":popover-open"));
  assert.equal((await state()).focus, "mt");
  assert.deepEqual(errors, []);
  await page.close();
});

test("жива область мовчить, поки торець зʼявляється, стає порожнім і йде: текст стану той самий — жодної зміни вузла області", async () => {
  const { page } = await open();
  const n = await page.evaluate(async () => {
    const { isl, island, agent, env } = window.__b1;
    const live = island.querySelector(".ds-island__live");
    const same = (more) => agent("working", more);
    isl.setIslandAgent(island, same({}), env);                        // смена стану «Agent» → «Agent: working» — справжня зміна, її область озвучує; міряємо після неї
    let changes = 0;
    const mo = new MutationObserver((r) => { changes += r.length; });
    mo.observe(live, { childList: true, characterData: true, subtree: true, attributes: true });
    isl.setIslandAgent(island, same({ send: { text: "2", label: "Send 2", tip: "Send · 2" } }), env);
    isl.setIslandAgent(island, same({ send: { text: "2", label: "Queued 2", tip: "Queued", pressed: true, icon: "clock" } }), env);
    isl.setIslandAgent(island, same({}), env);
    await new Promise((x) => setTimeout(x, 50));
    mo.disconnect();
    return changes;
  });
  assert.equal(n, 0);
  await page.close();
});

test("оновлення на місці: число «Зовні» (cap) і перелив — той самий вузол числа, ті самі вузли слова; перелив лише на слові «у роботі», і в усіх станах є «…» у резерві", async () => {
  const { page } = await open();
  const r = await page.evaluate(async () => {
    const { isl, island, agent, env } = window.__b1;
    const tally = () => island.querySelector(".ds-island__tally");
    isl.setIslandAgent(island, agent("idle", { count: { text: 1, cap: true, label: "1 comment waiting" } }), env);
    const t0 = tally();
    isl.setIslandAgent(island, agent("idle", { count: { text: 2, cap: true, label: "2 comments waiting" } }), env);
    const out = { tally: tally() === t0 && t0.textContent === "2", busy: {} };
    for (const s of ["reading", "working", "done"]) {
      isl.setIslandAgent(island, agent(s, { shimmer: true }), env);
      await new Promise((r) => setTimeout(r, 450));
      out.busy[s] = island.querySelectorAll(".ds-island__w--busy:not([data-reserve])").length;
    }
    out.reserve = [...island.querySelectorAll("[data-reserve]")].map((e) => e.textContent).filter((t) => t.endsWith("…")).length;
    return out;
  });
  assert.equal(r.tally, true);
  assert.deepEqual(r.busy, { reading: 1, working: 1, done: 0 });
  assert.ok(r.reserve >= 6, `у резерві слова з «…»: ${r.reserve}`);
  await page.close();
});

test("М7: ширина пігулки й острівця однакова в усіх станах із переливом і з торцем — слова не рухають її", async () => {
  const { page } = await open();
  const widths = await page.evaluate(async (words) => {
    const { isl, island, agent, env } = window.__b1;
    const out = [];
    for (const s of Object.keys(words)) {
      isl.setIslandAgent(island, agent(s, { shimmer: true, send: { text: "3", label: "Send the batch: 3 edits", tip: "Send · 3" } }), env);
      await new Promise((r) => setTimeout(r, 450));
      out.push([s, island.querySelector(".ds-island__pill").getBoundingClientRect().width, island.getBoundingClientRect().width]);
    }
    return out;
  }, WORDS);
  const pill = new Set(widths.map(([, w]) => px(w))), whole = new Set(widths.map(([, , w]) => px(w)));
  assert.equal(pill.size, 1, JSON.stringify(widths));
  assert.equal(whole.size, 1, JSON.stringify(widths));
  await page.close();
});

test("«менше руху»: перелив не анімується (рівний колір), а верхня секція відкривається лише згасанням — без clip-path і без зсуву дітей", async () => {
  const { page } = await open({ reducedMotion: "reduce" });
  const r = await page.evaluate(async () => {
    const { isl, island, agent, env } = window.__b1;
    isl.setIslandAgent(island, agent("working", { shimmer: true }), env);
    await new Promise((x) => setTimeout(x, 450));
    const w = island.querySelector(".ds-island__w--busy:not([data-reserve])");
    const shimmer = getComputedStyle(w).animationName;
    const { animations, done } = isl.setIslandTop(island, "<p>Top</p>", env);
    const kinds = animations.map((a) => (a.effect.getKeyframes()[0].clipPath !== undefined ? "clip" : a.effect.getKeyframes()[0].transform !== undefined ? "move" : "fade"));
    await done;
    return { shimmer, kinds, clip: getComputedStyle(island).clipPath, top: !!island.querySelector(".ds-island__top") };
  });
  assert.equal(r.shimmer, "none");
  assert.deepEqual(r.kinds, ["fade"]);
  assert.deepEqual([r.clip, r.top], ["none", true]);
  await page.close();
});

test("верхня секція, звичайний рух: відкриття — маска й ковзання дітей, у кінці нічого не лишається (clip-path none, без transform); закриття прибирає секцію й data-top", async () => {
  const { page, errors } = await open();
  const r = await page.evaluate(async () => {
    const { isl, island, env } = window.__b1;
    const kids = [...island.querySelector(":scope > .ds-island__row").children];
    const open = isl.setIslandTop(island, "<p>Top</p>", env);
    const kinds = open.animations.length;
    await open.done;
    const a = { kinds, clip: getComputedStyle(island).clipPath, transforms: kids.map((k) => getComputedStyle(k).transform), top: island.getAttribute("data-top"), anims: island.getAnimations({ subtree: true }).length };
    const close = isl.setIslandTop(island, null, env);
    await close.done;
    const b = { clip: getComputedStyle(island).clipPath, top: island.getAttribute("data-top"), node: !!island.querySelector(".ds-island__top"), anims: island.getAnimations({ subtree: true }).length };
    return { a, b };
  });
  assert.ok(r.a.kinds >= 2, `маска й згасання: ${r.a.kinds}`);
  assert.deepEqual([r.a.clip, r.a.top, r.a.anims], ["none", "open", 0]);
  assert.ok(r.a.transforms.every((t) => t === "none"), r.a.transforms.join());
  assert.deepEqual(r.b, { clip: "none", top: null, node: false, anims: 0 });
  assert.deepEqual(errors, []);
  await page.close();
});

test("перервано: відкрити → закрити → відкрити без пауз — кінець ВІДКРИТО (clip-path none, data-top=open, одна секція); тоді закрити → відкрити → закрити — кінець ЗАКРИТО (секції нема)", async () => {
  const { page, errors } = await open();
  const r = await page.evaluate(async () => {
    const { isl, island, env } = window.__b1;
    const a = isl.setIslandTop(island, "<p>1</p>", env); isl.setIslandTop(island, null, env); const c = isl.setIslandTop(island, "<p>3</p>", env);
    await c.done; await a.done;
    const open = { clip: getComputedStyle(island).clipPath, top: island.getAttribute("data-top"), tops: island.querySelectorAll(".ds-island__top").length, text: island.querySelector(".ds-island__top").textContent, anims: island.getAnimations({ subtree: true }).length };
    isl.setIslandTop(island, null, env); isl.setIslandTop(island, "<p>x</p>", env); const e = isl.setIslandTop(island, null, env);
    await e.done;
    const closed = { clip: getComputedStyle(island).clipPath, top: island.getAttribute("data-top"), tops: island.querySelectorAll(".ds-island__top").length, anims: island.getAnimations({ subtree: true }).length };
    return { open, closed };
  });
  assert.deepEqual(r.open, { clip: "none", top: "open", tops: 1, text: "3", anims: 0 });
  assert.deepEqual(r.closed, { clip: "none", top: null, tops: 0, anims: 0 });
  assert.deepEqual(errors, []);
  await page.close();
});

test("перервано посеред руху: другий виклик веде з видимої маски (не з нуля) — перший кадр нового відкриття = поточний clip-path, а не повний острівець", async () => {
  const { page } = await open();
  const r = await page.evaluate(async () => {
    const { isl, island, env } = window.__b1;
    isl.setIslandTop(island, "<p>1</p>", env);
    await new Promise((x) => requestAnimationFrame(() => requestAnimationFrame(x)));
    const mid = getComputedStyle(island).clipPath;
    const close = isl.setIslandTop(island, null, env);
    const first = close.animations.find((a) => a.effect.getKeyframes()[0].clipPath !== undefined).effect.getKeyframes()[0].clipPath;
    await close.done;
    return { mid, first, full: mid === "none" };
  });
  assert.equal(r.full, false, "посеред руху маска ще є");
  assert.equal(r.first, r.mid, "закриття стартує з видимої маски");
  await page.close();
});

test("вкладка схована: відкриття й закриття ставлять кінцевий вигляд одразу, без анімацій і без завислих масок", async () => {
  const { page } = await open();
  const r = await page.evaluate(async () => {
    const { isl, island, env } = window.__b1;
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    const o = isl.setIslandTop(island, "<p>h</p>", env);
    const opened = { anims: o.animations.length, top: island.getAttribute("data-top") };
    await o.done;
    const c = isl.setIslandTop(island, null, env);
    await c.done;
    delete document.hidden;
    return { opened, closed: { anims: c.animations.length, top: island.getAttribute("data-top"), node: !!island.querySelector(".ds-island__top"), clip: getComputedStyle(island).clipPath } };
  });
  assert.deepEqual(r.opened, { anims: 0, top: "open" });
  assert.deepEqual(r.closed, { anims: 0, top: null, node: false, clip: "none" });
  await page.close();
});

test("вузол прибрано посеред руху: нічого не кидає, «готово» таки приходить, запасний таймер не лишає висіти", async () => {
  const { page, errors } = await open();
  const r = await page.evaluate(async () => {
    const { isl, island, env } = window.__b1;
    const o = isl.setIslandTop(island, "<p>gone</p>", env);
    island.remove();
    const res = await Promise.race([o.done.then(() => "done"), new Promise((x) => setTimeout(() => x("hang"), 1500))]);
    return res;
  });
  assert.equal(r, "done");
  assert.deepEqual(errors, []);
  await page.close();
});

test("той самий вміст секції не вставляється вдруге: поле в фокусі й введений текст переживають повторний виклик із тим самим рядком", async () => {
  const { page } = await open();
  const r = await page.evaluate(async () => {
    const { isl, island, fld, env } = window.__b1;
    const html = fld.fieldHTML({ label: "Message", placeholder: "Ask" });
    await isl.setIslandTop(island, html, env).done;
    const input = island.querySelector(".ds-island__top input, .ds-island__top textarea");
    input.focus(); input.value = "draft";
    await isl.setIslandTop(island, html, env).done;
    const now = island.querySelector(".ds-island__top input, .ds-island__top textarea");
    return { same: now === input, focused: document.activeElement === input, value: now.value };
  });
  assert.deepEqual(r, { same: true, focused: true, value: "draft" });
  await page.close();
});

test("закриття секції з фокусом усередині: під час закриття фокус не губиться, а після нього лишається на body — повернення в кнопку-відкривач робить B2 («What B2 must do» у плані)", async () => {
  const { page } = await open();
  const r = await page.evaluate(async () => {
    const { isl, island, fld, env } = window.__b1;
    const o = isl.setIslandTop(island, fld.fieldHTML({ label: "Message", placeholder: "Ask" }), env);
    await o.done;
    island.querySelector(".ds-island__top input, .ds-island__top textarea").focus();
    const inTop = island.querySelector(".ds-island__top").contains(document.activeElement);
    const c = isl.setIslandTop(island, null, env);
    const during = document.activeElement !== document.body;
    await c.done;
    return { inTop, during, after: document.activeElement === document.body || document.activeElement === null };
  });
  assert.equal(r.inTop, true);
  assert.equal(r.during, true, "під час закриття фокус не губиться");
  assert.equal(r.after, true, "секції нема: фокус законно повертається на body — рішення викликача (B2) віддати його кнопці-відкривачу");
  await page.close();
});

test("оболонка: кнопка інструмента в острівці — підказка ДС над ним, загальної підказки нема, native title нема; довгу підказку з клавішею видно повністю", async (t) => {
  const { dir } = taskFixture({ html: () => '<!doctype html><meta charset="utf-8"><body>b1</body>' });
  const { child, url } = await startServer(dir, { portBase: ISLAND_B1_PORT_BASE + 50 });
  t.after(() => child.kill());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  t.after(() => page.close());
  await page.goto(`${url}/app/`);
  await page.waitForSelector("#isl-tools button[data-tip]");
  const btn = page.locator("#isl-tools button[data-tip]").first();
  const want = await btn.getAttribute("data-tip");
  assert.equal(await btn.getAttribute("title"), null);
  await btn.hover();
  await page.waitForSelector(".ds-tip:popover-open");
  await page.waitForTimeout(700);   // довше за затримку загальної підказки (~500 мс): вона так і не зʼявилась
  const r = await page.evaluate(() => {
    const t = document.querySelector(".ds-tip").getBoundingClientRect(), i = document.querySelector("#hud .ds-island").getBoundingClientRect();
    return { text: document.querySelector(".ds-tip__text").textContent, above: t.bottom <= i.top, legacy: document.getElementById("dc-tip")?.classList.contains("on") ?? false, inView: t.left >= 0 && t.right <= innerWidth };
  });
  assert.equal(r.text, want);
  assert.deepEqual([r.above, r.legacy, r.inView], [true, false, true]);
});
