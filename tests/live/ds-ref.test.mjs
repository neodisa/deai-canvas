/**
 * Еталон вітрини дизайн-системи (спека компонентів, 7): обчислені стилі ключових властивостей кожного випадку `CASES`
 * (JSON) і знімки кожного розділу компонента — у просторі 1 і просторі 4 (найтепліший відтінок). Будь-яка зміна
 * вигляду компонентів падає тут і показує, що саме змінилось. Свідома зміна — оновити еталон і закомітити його разом
 * із правкою:
 *   UPDATE_DS_REF=1 (разом зі звичайною командою живого тесту під замком)
 * Знімки порівнюються в самому браузері попіксельно з допуском (згладжування шрифту на межах), стилі — точно.
 * Це зародок тест-еталона всієї оболонки (базова спека, 6.2).
 */
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { chromium } from "playwright";
import { freePort } from "./_port.mjs";
import { serveApp } from "./_ds-static.mjs";
import { CASES } from "../../app/ds-gallery.js";

const PORT_BASE = 55200;
const UPDATE = process.env.UPDATE_DS_REF === "1";
const REF = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "_ds-ref");
const SPACES = ["space-1", "space-4"];
const PROPS = ["height", "padding", "border-radius", "background-color", "background-image", "color", "box-shadow",
  "outline", "font-family", "font-size", "font-weight", "line-height"];
/** Частка пікселів, що можуть відрізнятися (сума різниць каналів > 48) — лише згладжування, не зміна вигляду. */
const PIXEL_SLACK = 0.002;

const keyOf = (c) => `${c.component}/${c.variant}/${c.state}`;
let server, browser;
test.before(async () => {
  server = await serveApp(await freePort(PORT_BASE));
  browser = await chromium.launch();
});
test.after(async () => { await browser?.close(); await server?.close(); });

/** Вітрина в просторі `space`, усе домальовано: шрифт, поява оверлеїв, бігунки й підсвітки. */
async function gallery(space) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 });
  await page.goto(`${server.base}/ds.html`);
  await page.waitForFunction((n) => document.querySelectorAll("[data-case]").length === n, CASES.length);
  await page.evaluate(async (s) => {
    document.documentElement.dataset.spaceColor = s;
    document.querySelector(".g-bar").style.position = "static";   // липка панель не накриває знімок розділу
    await document.fonts.ready;
    /* Марки агента (agent-mark.js: свій годинник, rAF) — у статичні пози, як під «менше руху»: знімок не залежить від кадру.
       Аніматор перечитує режим на кожному кадрі (без руху — раз на 250–400 мс), тож чекаємо з запасом. */
    document.documentElement.setAttribute("data-am-still", "");
    await new Promise((r) => setTimeout(r, 900));
    /* Нескінченні WAAPI й CSS-анімації не скінчаться ніколи: стоп на першому кадрі — і знімок той самий щоразу. */
    for (const a of document.getAnimations()) if (a.effect.getComputedTiming().iterations === Infinity) { a.pause(); a.currentTime = 0; }
    await Promise.all(document.getAnimations().filter((a) => a.playState !== "paused").map((a) => a.finished.catch(() => {})));
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  }, space);
  return page;
}

/** Ключові обчислені стилі кореня кожного випадку. */
function styles(page) {
  return page.evaluate(({ props, keys }) => Object.fromEntries([...document.querySelectorAll("[data-case]")].map((cell) => {
    const cs = getComputedStyle(cell.firstElementChild);
    return [keys[Number(cell.dataset.case)], Object.fromEntries(props.map((p) => [p, cs.getPropertyValue(p)]))];
  })), { props: PROPS, keys: CASES.map(keyOf) });
}

/** Частка пікселів, що відрізняються між двома PNG (рахує сам браузер через canvas); різний розмір — 1. */
function pixelDiff(page, a, b) {
  return page.evaluate(async ([x, y]) => {
    const load = (b64) => new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = no; im.src = `data:image/png;base64,${b64}`; });
    const [p, q] = await Promise.all([load(x), load(y)]);
    if (p.width !== q.width || p.height !== q.height) return 1;
    const px = (im) => {
      const c = document.createElement("canvas");
      c.width = im.width; c.height = im.height;
      const g = c.getContext("2d", { willReadFrequently: true });
      g.drawImage(im, 0, 0);
      return g.getImageData(0, 0, im.width, im.height).data;
    };
    const [d1, d2] = [px(p), px(q)];
    let bad = 0;
    for (let i = 0; i < d1.length; i += 4) {
      if (Math.abs(d1[i] - d2[i]) + Math.abs(d1[i + 1] - d2[i + 1]) + Math.abs(d1[i + 2] - d2[i + 2]) > 48) bad += 1;
    }
    return bad / (d1.length / 4);
  }, [a.toString("base64"), b.toString("base64")]);
}

test("ключі випадків унікальні (інакше еталон стилів переплутає випадки)", () => {
  const keys = CASES.map(keyOf);
  assert.deepEqual(keys.filter((k, i) => keys.indexOf(k) !== i), []);
});

for (const space of SPACES) {
  test(`еталон ${space}: обчислені стилі кожного випадку і знімок кожного розділу`, async () => {
    const page = await gallery(space);
    /* Вітрина не ширша за вікно: один задовгий ряд випадків розтягує всі розділи, і «змінюється» кожен знімок. */
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.equal(wide, 0, `вітрина ширша за вікно на ${wide} px — розбийте задовгий ряд випадків`);
    const actual = await styles(page);
    const file = path.join(REF, `${space}.json`);
    const groups = [...new Set(CASES.map((c) => c.component))];
    if (UPDATE) {
      await mkdir(path.join(REF, space), { recursive: true });
      await writeFile(file, `${JSON.stringify(actual, null, 1)}\n`);
      for (const g of groups) await page.locator(`#c-${g}`).screenshot({ path: path.join(REF, space, `${g}.png`) });
      await page.close();
      return;
    }
    const ref = JSON.parse(await readFile(file, "utf8"));
    const changed = Object.keys({ ...ref, ...actual }).filter((k) => JSON.stringify(ref[k]) !== JSON.stringify(actual[k]))
      .map((k) => `${k}: ${PROPS.filter((p) => ref[k]?.[p] !== actual[k]?.[p]).join(", ") || "немає в еталоні"}`);
    assert.deepEqual(changed, [], "стилі розійшлися з еталоном — свідома зміна? UPDATE_DS_REF=1");
    const off = [];
    for (const g of groups) {
      const shot = await page.locator(`#c-${g}`).screenshot();
      const diff = await pixelDiff(page, shot, await readFile(path.join(REF, space, `${g}.png`)));
      if (diff > PIXEL_SLACK) off.push(`${g}: ${(diff * 100).toFixed(2)}%`);
    }
    assert.deepEqual(off, [], "знімки розійшлися з еталоном — свідома зміна? UPDATE_DS_REF=1");
    await page.close();
  });
}

test("еталони просторів відрізняються акцентом — інакше перемикання простору нічого не перевіряє", async () => {
  const [a, b] = await Promise.all(SPACES.map(async (s) => JSON.parse(await readFile(path.join(REF, `${s}.json`), "utf8"))));
  const key = "button/primary/rest";
  assert.ok(a[key] && b[key], `у еталоні немає ${key}`);
  assert.notEqual(a[key]["background-color"], b[key]["background-color"]);
});
