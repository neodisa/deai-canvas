/**
 * Живі тести вибору розміру кадру (дропдаун «Шаблони»): справжній Chromium по справжньому
 * серверу інструмента. Юніти на `app/viewport.js` перевіряють арифметику; тут —
 * рівно те, чого чистий модуль не бачить: чи ПОБАЧИВ макет усередині iframe нову
 * ширину, чи не перезавантажився він і чи не поламала сцена сусідні режими.
 *
 * Мапа «перевірка → запобіжник», знята мутаційно (прибери охорону — подивись, чи
 * червоніє). Без неї «зелено» не означає нічого:
 *
 *   A (шаблон доїжджає до       — ширина лягає на рамку, а не на щось поруч. Мутація
 *      медіа-запиту, висота)      «прибрати з `setViewport` запис ширини в `--cv-vpw`» →
 *                                `innerWidth` не міняється, червоно. Макет мусить
 *                                перекластись, а не просто візуально стиснутись.
 *   B (перемикання НЕ           — відсутність `render()` у `setViewport`. `applyMode`
 *      перезавантажує макет)      на кожному рендері присвоює `frame.src`, а присвоєння
 *                                iframe навіть того самого рядка перезавантажує
 *                                документ. Мутація «дописати `render()` у
 *                                `setViewport`» → маркер у `contentWindow` зникає,
 *                                червоно. Ціна регресії висока й невидима: прокрутка,
 *                                відкриті меню й набраний текст гинуть.
 *   C (сцена не накриває        — `stage.hidden = true` в `applyMode`. Мутація «вернути
 *      «Огляд»)                   `frame.hidden`, як було до сцени» → сцена лишається
 *                                `display:block` і накриває полотно: у центрі
 *                                `elementFromPoint` дає сцену, а не кадр. Червоно.
 *                                Урок: охоронець, який не може впасти, виглядає точно
 *                                як робочий — кожну перевірку доводимо мутацією.
 *   D (широка рамка             — `transform:scale(...)` у gated-правилі `.cv-frame`.
 *      масштабується, а не         Мутація «прибрати `transform`» → рамка ширша за сцену,
 *      прокручується)             з'являється горизонтальна прокрутка, червоно.
 *   E (вибір переживає          — `applyViewport()` до першого `render()`, персист у
 *      перезавантаження;          localStorage і міграція старого `dc-viewport`.
 *      міграція)                  Мутація «прибрати гілку міграції в `readActiveSize`» →
 *                                768 без `dc-viewport-h` лишається без висоти, червоно.
 *   F (злітна смуга)            — `padding-bottom` у gated-правилі `.cv-stage`. Мутація
 *                                «прибрати його» → діапазон прокрутки 0, червоно.
 *                                Смуга статична: поява чипів острівця її не міняє.
 */
import assert from "node:assert/strict";
import test from "node:test";

import { chromium } from "playwright";

import { startServer, taskFixture } from "./fixture.mjs";

const PORT_BASE = 9090;
const VIEW = { width: 1400, height: 900 };

/* Сторінка з ОДНИМ медіа-запитом і видимим наслідком. Порог 500 узятий так, щоб
   лежати між пресетами: планшет (768) його не вмикає, мобайл (375) вмикає —
   тобто перевірка бачить різницю пресетів, а не лише «ширина змінилась». */
const PAGE = (id) => `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
  body{margin:0;font:16px system-ui}
  #box{height:200px;background:#0a0}
  @media (max-width:500px){ #box{background:#a00} }
</style></head><body><h1>${id}</h1><div id="box"></div>
<div style="height:1200px"></div></body></html>`;

import { activeTpl, createTemplate, openVpMenu, pickTemplate, vpBtn } from "./_vp.mjs";

/* Що «каже» сервер острівцю: стан сесії й змінені сторінки (як у island-wave4). Дефолт — тиша. */
const ctl = { view: null, recent: [] };
const PAGES = ["welcome", "home", "signup"];

/* Ініціалізація сховища — лише у верхньому вікні: addInitScript виконується й у iframe макета
   (той самий origin), і `localStorage.clear()` там стирав би щойно записану міграцію. */
/** Робочий вид ітерації з відкритою сторінкою і завантаженим макетом. */
async function iteration(browser, url, { init } = {}) {
  const page = await browser.newPage({ viewport: VIEW });
  page.__errors = [];
  page.on("pageerror", (e) => page.__errors.push(String(e)));
  if (init) await page.addInitScript(init);
  const json = (route, body) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  await page.route("**/api/claude-status", (route) => json(route, ctl.view ?? { state: null }));
  await page.route("**/api/agents-md*", (route) => json(route, { ok: true, claude: { state: "ok" }, hook: { state: "ok" } }));
  await page.route("**/api/it-stamp*", async (route) => {
    const r = await route.fetch(); const j = await r.json();
    await route.fulfill({ response: r, json: { ...j, recent: ctl.recent } });
  });
  await page.goto(`${url}/app/`);
  await vpBtn(page).waitFor();
  // чекаємо саме макет усередині: `#frame` існує від першого рендера, а нам
  // потрібен його документ, інакше `contentWindow.innerWidth` міряє about:blank
  await page.waitForFunction(() => {
    const f = document.getElementById("frame");
    return f && f.contentDocument && f.contentDocument.getElementById("box");
  });
  return page;
}

/** Ширина, яку бачить САМ макет, і колір, який з неї вийшов. */
const inner = (page) => page.evaluate(() => {
  const cw = document.getElementById("frame").contentWindow;
  return {
    width: cw.innerWidth,
    boxColor: cw.getComputedStyle(cw.document.getElementById("box")).backgroundColor,
  };
});

test("вибір розміру кадру", async (t) => {
  const { dir } = taskFixture({ html: PAGE, pages: PAGES });
  const { child, url } = await startServer(dir, { portBase: PORT_BASE });
  t.after(() => child.kill());

  const browser = await chromium.launch();
  t.after(() => browser.close());

  await t.test("A. шаблон доїжджає до медіа-запиту всередині макета", async () => {
    const page = await iteration(browser, url);

    const desktop = await inner(page);
    /* 246, не 220: панель шарів стала ширшою (`--panel-w` у app/styles.css) — той самий
       токен зсуває сцену. */
    assert.equal(desktop.width, 1154, "десктоп — вільна ширина сцени (1400 − панель 246)");
    assert.equal(desktop.boxColor, "rgb(0, 170, 0)", "на десктопі медіа-запит не діє");

    await pickTemplate(page, "tablet");
    const tablet = await inner(page);
    assert.equal(tablet.width, 768, "планшет — рівно 768 у самому макеті");
    assert.equal(tablet.boxColor, "rgb(0, 170, 0)",
      "768 НЕ вмикає max-width:500px — шаблон реального пристрою, а не брейкпоінта");

    await pickTemplate(page, "mobile");
    const mobile = await inner(page);
    assert.equal(mobile.width, 375, "мобайл — рівно 375");
    assert.equal(mobile.boxColor, "rgb(170, 0, 0)", "375 вмикає медіа-запит: макет перекладено");
    assert.equal(await activeTpl(page), "mobile");
    assert.equal(await page.evaluate(() => document.getElementById("frame").offsetHeight), 812,
      "мобайл — висота 812");

    await createTemplate(page, { name: "Вузький", w: 640 });
    assert.equal((await inner(page)).width, 640, "свій шаблон застосовується");
    await openVpMenu(page);
    assert.equal(await page.locator('#bar .dd--tpl [aria-current="true"]').count(), 1,
      "активним мусить бути РІВНО один рядок");
    await page.close();
  });

  await t.test("B. перемикання розміру НЕ перезавантажує макет", async () => {
    const page = await iteration(browser, url);
    // маркер живе в документі макета: він гине рівно тоді, коли документ новий
    await page.evaluate(() => {
      document.getElementById("frame").contentWindow.__alive = "той самий документ";
    });

    await pickTemplate(page, "mobile");
    await pickTemplate(page, "tablet");
    const id = await createTemplate(page, { name: "Середній", w: 500 });
    await openVpMenu(page);
    await page.locator(`#bar .tpl-row[data-tpl="${id}"] [data-act="tpledit"]`).click();
    await page.locator('#bar .tpl-ed [data-f="w"]').fill("520");
    await page.locator('#bar .tpl-ed [data-f="w"]').press("Enter");
    await page.waitForFunction(() => document.getElementById("frame").contentWindow.innerWidth === 520);
    // видалення власного шаблона: розмір лишається, макет той самий
    await page.locator(`#bar .tpl-row[data-tpl="${id}"] [data-act="tpldel"]`).click();
    await page.locator(`#bar .tpl-row[data-tpl="${id}"]`).waitFor({ state: "detached" });

    const alive = await page.evaluate(() =>
      document.getElementById("frame").contentWindow.__alive || null);
    assert.equal(alive, "той самий документ",
      "зміни розміру не сміють перезавантажити макет — інакше гинуть прокрутка й стан");
    assert.equal((await inner(page)).width, 520, "і розмір при цьому таки застосований");
    await page.close();
  });

  await t.test("C. сцена не накриває «Огляд»", async () => {
    const page = await iteration(browser, url);
    await pickTemplate(page, "mobile");      // виходимо саме з вузької рамки
    await page.getByRole("button", { name: /Огляд/ }).click();
    await page.locator("#canvas:not([hidden])").waitFor();

    const seen = await page.evaluate(() => {
      const stage = document.getElementById("stage");
      const el = document.elementFromPoint(Math.round(innerWidth / 2), Math.round(innerHeight / 2));
      return { stageDisplay: getComputedStyle(stage).display, centerInStage: stage.contains(el) };
    });
    assert.equal(seen.stageDisplay, "none", "у «Огляді» ховається САМА сцена, не лише рамка");
    assert.equal(seen.centerInStage, false, "у центрі полотна — кадр, а не сцена");
    /* Контракт T-35: у «Огляді» дропдаун є, але міняє не розмір рамки, а ширину, якою знімаються
       кадри. Редагування там немає (кожна ширина — окремий набір знімків на диску), лише вибір. */
    assert.ok(await vpBtn(page).count() > 0, "контрол шаблонів у «Огляді» є");
    await openVpMenu(page);
    assert.equal(await page.locator('#bar .dd--tpl [data-act="tpl"]').count(), 3, "три ширини кадрів");
    assert.equal(await page.locator('#bar [data-act="tpledit"]').count(), 0, "редагування шаблонів там немає");
    await page.close();
  });

  await t.test("D. рамка ширша за сцену масштабується, а не прокручується", async () => {
    const page = await iteration(browser, url, {
      init: () => { localStorage.setItem("dc-viewport", "2000"); localStorage.setItem("dc-viewport-h", ""); },
    });
    const g = await page.evaluate(() => {
      const stage = document.getElementById("stage");
      const sr = stage.getBoundingClientRect();
      const fr = document.getElementById("frame").getBoundingClientRect();
      const lab = document.querySelector(".cv-flabel");
      return {
        left: fr.left - sr.left, right: sr.right - fr.right,
        innerW: document.getElementById("frame").contentWindow.innerWidth,
        label: lab.textContent.trim(), labelH: Math.round(parseFloat(getComputedStyle(lab).height)),
        labelOverflow: lab.scrollWidth > lab.clientWidth,
      };
    });
    /* Chromium лишає в `scrollWidth` НЕмасштабовану ширину (W + поле), тож міряти треба поведінку: горизонтальне
       колесо/трекпад не зсуває сцену, а отже кадр не «тікає» з-під масштабу. */
    const box = await page.locator("#stage").boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(400, 0);
    await page.waitForTimeout(150);
    assert.equal(await page.evaluate(() => document.getElementById("stage").scrollLeft), 0,
      "масштабований кадр не дає горизонтальної прокрутки");
    assert.ok(g.left >= 11 && g.right >= 11, `поля 12 px з обох боків (${g.left}, ${g.right})`);
    assert.equal(g.innerW, 2000, "документ у кадрі лишається у 2000 CSS px");
    assert.match(g.label, /^2000 × авто · \d+%$/);
    assert.equal(g.labelH, 24, "підпис — 24 px");
    assert.equal(g.labelOverflow, false, "підпис не обрізається");
    await page.close();
  });

  await t.test("E. вибір переживає перезавантаження, старе значення мігрує", async () => {
    let page = await iteration(browser, url);
    await pickTemplate(page, "mobile");
    await page.reload();
    await page.waitForFunction(() => {
      const f = document.getElementById("frame");
      return f && f.contentDocument && f.contentDocument.getElementById("box");
    });
    assert.equal((await inner(page)).width, 375, "після reload мобайл мусить бути вже застосований");
    assert.equal(await activeTpl(page), "mobile");
    assert.equal(await page.evaluate(() => localStorage.getItem("dc-viewport-h")), "812");
    await page.close();

    // стара ширина збігається зі вбудованим: бере його висоту і пишеться назад
    page = await iteration(browser, url, { init: () => { if (top !== window) return; localStorage.clear(); localStorage.setItem("dc-viewport", "768"); } });
    assert.equal((await inner(page)).width, 768);
    assert.equal(await activeTpl(page), "tablet");
    assert.equal(await page.evaluate(() => localStorage.getItem("dc-viewport-h")), "1024");
    await page.close();

    // власна ширина: висота авто, жоден рядок не позначено, «Новий» заповнений поточним
    page = await iteration(browser, url, { init: () => { if (top !== window) return; localStorage.clear(); localStorage.setItem("dc-viewport", "640"); } });
    assert.equal((await inner(page)).width, 640);
    assert.equal(await activeTpl(page), "");
    assert.equal(await page.evaluate(() => localStorage.getItem("dc-viewport-h")), "");
    await openVpMenu(page);
    await page.locator('#bar .dd--tpl [data-act="tplnew"]').click();
    assert.equal(await page.locator('#bar .tpl-ed [data-f="w"]').inputValue(), "640");
    assert.equal(await page.locator('#bar .tpl-ed [data-f="h"]').inputValue(), "");
    await page.close();

    // зіпсований `dc-frames`: застосунок стартує з трьома вбудованими, без винятку
    page = await iteration(browser, url, {
      init: () => { if (top !== window) return; localStorage.clear(); localStorage.setItem("dc-frames", "{"); localStorage.setItem("dc-viewport", "375"); },
    });
    assert.equal((await inner(page)).width, 375);
    await openVpMenu(page);
    assert.equal(await page.locator('#bar .dd--tpl [data-act="tpl"]').count(), 3);
    assert.deepEqual(page.__errors, []);
    await page.close();
  });

  await t.test("F. злітна смуга під кадром: статична, острівець її не накриває", async () => {
    const page = await iteration(browser, url);
    await page.waitForSelector("#hud .ds-island__pill");
    const geom = () => page.evaluate(() => {
      const stage = document.getElementById("stage");
      stage.scrollTop = stage.scrollHeight;
      const isl = document.querySelector("#hud .island").getBoundingClientRect();
      return {
        range: stage.scrollHeight - stage.clientHeight, pad: getComputedStyle(stage).paddingBottom,
        frameBottom: document.getElementById("frame").getBoundingClientRect().bottom, islandTop: isl.top,
      };
    });
    const g0 = await geom();
    assert.equal(g0.range, 100, "діапазон прокрутки = злітна смуга");
    assert.equal(g0.pad, "100px");
    assert.ok(g0.frameBottom <= g0.islandTop - 40, `низ кадру над острівцем: ${g0.frameBottom} vs ${g0.islandTop}`);

    // острівець показує рядок чипів: смуга не стрибає
    Object.assign(ctl, { view: { state: "done", phase: null, note: "", age_s: 4 }, recent: PAGES });
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await page.waitForSelector("#hud .ds-island__chips .ds-chip");
    const g1 = await geom();
    Object.assign(ctl, { view: null, recent: [] });
    assert.equal(g1.pad, "100px", "поява чипів не міняє смугу");
    assert.equal(g1.range, 100);

    // токени острівця підхоплюються
    await page.evaluate(() => {
      document.documentElement.style.setProperty("--ds-h-island", "40px");
      document.documentElement.style.setProperty("--ds-h-island-chips", "44px");
    });
    assert.equal(await page.evaluate(() => getComputedStyle(document.getElementById("stage")).paddingBottom), "108px");
    await page.close();

    // фіксований 375 × 812: низ кадру теж над острівцем
    const p2 = await iteration(browser, url, {
      init: () => { localStorage.setItem("dc-viewport", "375"); localStorage.setItem("dc-viewport-h", "812"); },
    });
    await p2.waitForSelector("#hud .ds-island__pill");
    const g2 = await p2.evaluate(() => {
      const stage = document.getElementById("stage");
      stage.scrollTop = stage.scrollHeight;
      return { frameBottom: document.getElementById("frame").getBoundingClientRect().bottom,
               islandTop: document.querySelector("#hud .island").getBoundingClientRect().top };
    });
    assert.ok(g2.frameBottom <= g2.islandTop - 40, `375 × 812: ${g2.frameBottom} vs ${g2.islandTop}`);
    await p2.close();
  });
});
