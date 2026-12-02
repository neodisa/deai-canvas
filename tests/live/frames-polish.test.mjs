/**
 * Полірування меню «Шаблони» і кадру (frame templates, T14): виконувані критерії замість «виглядає криво».
 *   P1 сітка `.dd` (колонка іконок і тексту) · P2 поля редактора = `.it-ren-in` · P3 «Скинути», ✎, ✕ тихі й на одній лінії
 *   P4 підпис кадру не обрізається й не вилазить · P5 підпис не лежить над відкритим меню · P6 порядок фокусу й Esc/Enter
 *   P7 меню не виходить за вікно · P8 фокус поля біля правого краю масштабованого кадру не зсуває сцену
 * Знімки для власника — лише якщо задано `FRAMES_SHOTS=<тека>`; у репозиторій не потрапляють.
 *
 * Мапа «перевірка → запобіжник» (мутація — зламай рядок, побач червоне):
 *   P1 — `.tpl-ed{column-gap}` 9→12 або `.tpl-ed>.ico{margin-top}` · P3 — `.tpl-acts .it-more{position:static}`
 *   P5 — `pointer-events:none` у `.cv-flabel` · P8 — `overflow-x:hidden` у gated `.cv-stage`
 */
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import path from "node:path";
import test from "node:test";

import { chromium } from "playwright";

import { startServer, taskFixture } from "./fixture.mjs";
import { activeTpl, createTemplate, openVpMenu, pickTemplate, vpBtn } from "./_vp.mjs";

const PORT_BASE = 64700;
const VIEWS = [{ width: 1440, height: 900 }, { width: 1100, height: 800 }];
const LONG = "ДвадцятьЧотириСимволиЮа";
const SHOTS = process.env.FRAMES_SHOTS || "";

const PAGE = (title) => `<!DOCTYPE html><html><head><meta charset="utf-8"></head>`
  + `<body style="margin:0;height:1600px;background:repeating-linear-gradient(37deg,#e11 0 10px,#18a 10px 20px)">`
  + `<h1 style="margin:0;font:700 40px system-ui">${title}</h1>`
  + `<input id="edge" style="position:absolute;right:8px;top:200px;width:120px;height:32px"></body></html>`;

async function open(browser, url, view) {
  const page = await browser.newPage({ viewport: view });
  page.setDefaultTimeout(6000);
  await page.goto(`${url}/app/`);
  await vpBtn(page).waitFor();
  await page.waitForFunction(() => document.getElementById("frame")?.contentDocument?.body);
  return page;
}
const shot = async (page, n, view) => {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS, `${n}-${view.width}x${view.height}.png`) });
};
const rect = (page, sel) => page.evaluate((s) => {
  const e = document.querySelector(s);
  if (!e) return null;
  const r = e.getBoundingClientRect();
  return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height, cy: r.top + r.height / 2 };
}, sel);
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} проти ${b} (±${tol})`);
const focusKey = (page) => page.evaluate(() => {
  const a = document.activeElement;
  return a ? `${a.dataset?.act || a.dataset?.dd || a.tagName}${a.dataset?.val ? ":" + a.dataset.val : ""}${a.dataset?.f ? "#" + a.dataset.f : ""}` : "";
});
const closeMenu = async (page) => {
  if (await page.locator("#bar .dd--tpl").count()) { await page.keyboard.press("Escape"); await page.keyboard.press("Escape"); }
  await page.evaluate(() => document.activeElement?.blur?.());
};

test("шаблони кадру: полірування", async (t) => {
  const { dir } = taskFixture({ html: PAGE });
  const { child, url } = await startServer(dir, { portBase: PORT_BASE });
  t.after(() => child.kill());
  const browser = await chromium.launch();
  t.after(() => browser.close());

  for (const view of VIEWS) {
    const tag = `${view.width}×${view.height}`;
    const page = await open(browser, url, view);
    t.after(() => page.close());
    await createTemplate(page, { name: LONG, w: 2000, h: 900 });   // t1: довге імʼя, широкий кадр → масштаб < 1
    await pickTemplate(page, "mobile");
    await page.keyboard.press("Escape");

    await t.test(`${tag} P1. рядки й редактор на сітці .dd`, async () => {
      await closeMenu(page);
      await openVpMenu(page);
      const m = await page.evaluate(() => {
        const rows = [...document.querySelectorAll("#bar .tpl-row .dd-item")];
        return {
          ico: rows.map((r) => r.querySelector(".ico").getBoundingClientRect().left),
          txt: rows.map((r) => r.querySelector(".dd-t").getBoundingClientRect().left),
          pad: rows.map((r) => parseFloat(getComputedStyle(r).paddingLeft)),
          head: parseFloat(getComputedStyle(document.querySelector("#bar .dd--tpl .dd-head")).paddingLeft),
        };
      });
      assert.ok(m.ico.length >= 4);
      m.ico.forEach((x) => near(x, m.ico[0], 0.5, "іконка рядка"));
      m.txt.forEach((x) => near(x, m.txt[0], 0.5, "текст рядка"));
      assert.equal(m.head, m.pad[0], "відступ шапки меню = відступ рядка");
      await shot(page, "2", view);
      await page.locator('#bar .tpl-row[data-tpl="tablet"] [data-act="tpledit"]').click();
      await page.locator("#bar .tpl-ed").waitFor();
      const e = await page.evaluate(() => {
        const ed = document.querySelector("#bar .tpl-ed");
        const row = document.querySelector("#bar .tpl-row .dd-item");
        return {
          eIco: ed.querySelector(".ico").getBoundingClientRect().left,
          eName: ed.querySelector('[data-f="name"]').getBoundingClientRect().left,
          rIco: row.querySelector(".ico").getBoundingClientRect().left,
          rTxt: row.querySelector(".dd-t").getBoundingClientRect().left,
          icoCy: ed.querySelector(".ico").getBoundingClientRect().top + 8,
          nameCy: (() => { const r = ed.querySelector('[data-f="name"]').getBoundingClientRect(); return r.top + r.height / 2; })(),
        };
      });
      near(e.eIco, e.rIco, 0.5, "іконка редактора");
      near(e.eName, e.rTxt, 1, "поле назви проти тексту рядка");
      near(e.icoCy, e.nameCy, 1, "іконка редактора по центру поля назви");
      await closeMenu(page);
    });

    await t.test(`${tag} P2. поля редактора мають вигляд .it-ren-in`, async () => {
      await closeMenu(page);
      await openVpMenu(page);
      await page.locator('#bar .tpl-row[data-tpl="tablet"] [data-act="tpledit"]').click();
      await page.locator("#bar .tpl-ed").waitFor();
      await page.evaluate(() => document.activeElement?.blur?.());   // у фокусі межа інша (.it-ren-in:focus)
      const r = await page.evaluate(() => {
        const probe = document.createElement("input");
        probe.className = "it-ren-in";
        document.getElementById("bar").appendChild(probe);
        const cs = (e) => getComputedStyle(e);
        const pick = (e) => ({ br: cs(e).borderRadius, bc: cs(e).borderTopColor, bg: cs(e).backgroundColor, fs: cs(e).fontSize, h: cs(e).height });
        const out = {
          token: getComputedStyle(document.documentElement).getPropertyValue("--h-sm").trim(),
          probe: pick(probe),
          name: pick(document.querySelector('#bar .tpl-ed [data-f="name"]')),
          w: pick(document.querySelector('#bar .tpl-ed [data-f="w"]')),
          h: pick(document.querySelector('#bar .tpl-ed [data-f="h"]')),
          ww: document.querySelector('#bar .tpl-ed [data-f="w"]').getBoundingClientRect().width,
          hw: document.querySelector('#bar .tpl-ed [data-f="h"]').getBoundingClientRect().width,
        };
        probe.remove();
        return out;
      });
      for (const k of ["name", "w", "h"]) {
        assert.equal(r[k].h, r.token, `висота ${k} = --h-sm`);
        for (const p of ["br", "bc", "bg", "fs"]) assert.equal(r[k][p], r.probe[p], `${k}.${p} як у .it-ren-in`);
      }
      assert.equal(r.ww, 64);
      assert.equal(r.hw, 64);
      await closeMenu(page);
    });

    await t.test(`${tag} P3. «Скинути» й ✎/✕ тихі, на одній лінії`, async () => {
      await closeMenu(page);
      await openVpMenu(page);
      await page.locator('#bar .tpl-row[data-tpl="tablet"] [data-act="tpledit"]').click();
      await page.locator("#bar .tpl-ed").waitFor();
      const w = await rect(page, '#bar .tpl-ed [data-f="w"]');
      const rs = await rect(page, '#bar .tpl-ed [data-act="tplreset"]');
      near(rs.cy, w.cy, 1, "«Скинути» проти поля W");
      const q = await page.evaluate(() => {
        const cs = getComputedStyle(document.querySelector('#bar .tpl-ed [data-act="tplreset"]'));
        return { bw: cs.borderTopWidth, bg: cs.backgroundColor };
      });
      assert.equal(q.bw, "0px");
      assert.equal(q.bg, "rgba(0, 0, 0, 0)");
      await page.keyboard.press("Escape");
      await page.locator("#bar .tpl-ed").waitFor({ state: "detached" });
      const main = await rect(page, '#bar .tpl-row[data-tpl="t1"] [data-act="tpl"]');
      const ed = await rect(page, '#bar .tpl-row[data-tpl="t1"] [data-act="tpledit"]');
      const del = await rect(page, '#bar .tpl-row[data-tpl="t1"] [data-act="tpldel"]');
      near(ed.cy, main.cy, 1, "✎ проти основної кнопки");
      near(del.cy, main.cy, 1, "✕ проти основної кнопки");
      await page.locator("#bar .dd--tpl .dd-head").hover();
      await page.evaluate(() => document.activeElement?.blur?.());
      const op = () => page.evaluate(() => ["tpledit", "tpldel"].map((a) => getComputedStyle(document.querySelector(`#bar .tpl-row[data-tpl="t1"] [data-act="${a}"]`)).opacity));
      assert.deepEqual(await op(), ["0", "0"], "у спокої приховані");
      await page.locator('#bar .tpl-row[data-tpl="t1"]').hover();
      assert.deepEqual(await op(), ["1", "1"], "на наведенні видимі");
      await page.locator("#bar .dd--tpl .dd-head").hover();
      await page.locator('#bar .tpl-row[data-tpl="t1"] [data-act="tpledit"]').focus();
      assert.deepEqual(await op(), ["1", "1"], "у фокусі видимі");
      await closeMenu(page);
    });

    await t.test(`${tag} P4. підпис кадру не обрізається й не вилазить`, async () => {
      await closeMenu(page);
      await pickTemplate(page, "t1");
      await page.waitForFunction(() => document.body.classList.contains("vp-fixed"));
      await page.keyboard.press("Escape");
      const m = await page.evaluate(() => {
        const l = document.querySelector(".cv-flabel");
        const s = document.getElementById("stage").getBoundingClientRect();
        const lr = l.getBoundingClientRect();
        const fr = document.getElementById("frame").getBoundingClientRect();
        const cs = getComputedStyle(l);
        return { fits: l.scrollWidth <= l.clientWidth, ell: cs.textOverflow, inside: lr.left >= s.left - 0.5 && lr.right <= s.right + 0.5 && lr.top >= s.top - 0.5,
          gap: fr.top - lr.bottom, h: lr.height, text: l.textContent, scale: getComputedStyle(document.body).getPropertyValue("--cv-vps") };
      });
      assert.ok(Number(m.scale) < 1, `кадр масштабовано (${m.scale})`);
      assert.ok(m.fits || m.ell === "ellipsis", "підпис умістився або має еліпсис");
      assert.ok(m.inside, "підпис у межах сцени");
      near(m.gap, 0, 0.5, "кадр одразу під підписом");
      assert.equal(m.h, 24);
      await shot(page, "4", view);
    });

    await t.test(`${tag} P5. підпис не лежить над відкритим меню`, async () => {
      await closeMenu(page);
      await openVpMenu(page);
      const m = await page.evaluate(() => {
        const l = document.querySelector(".cv-flabel").getBoundingClientRect();
        const d = document.querySelector("#bar .dd--tpl").getBoundingClientRect();
        const x0 = Math.max(l.left, d.left), x1 = Math.min(l.right, d.right), y0 = Math.max(l.top, d.top), y1 = Math.min(l.bottom, d.bottom);
        const hit = x1 > x0 && y1 > y0;
        const top = hit ? document.elementFromPoint((x0 + x1) / 2, (y0 + y1) / 2) : null;
        return { hit, inMenu: top ? !!top.closest(".dd--tpl") : null, pe: getComputedStyle(document.querySelector(".cv-flabel")).pointerEvents };
      });
      assert.equal(m.pe, "none");
      if (m.hit) assert.equal(m.inMenu, true, "у перетині зверху меню");
      await closeMenu(page);
    });

    await t.test(`${tag} P6. порядок фокусу, Esc, Enter`, async () => {
      await closeMenu(page);
      await pickTemplate(page, "mobile");
      await openVpMenu(page);
      await vpBtn(page).focus();
      const seq = [];
      for (let i = 0; i < 10; i++) {
        await page.keyboard.press("Tab");
        seq.push(await focusKey(page));
        const a = await page.evaluate(() => document.activeElement.classList.contains("it-more") ? getComputedStyle(document.activeElement).opacity : "1");
        assert.equal(a, "1", `${seq.at(-1)} видимий у фокусі`);
      }
      assert.deepEqual(seq, ["tpl:desktop", "tpledit:desktop", "tpl:tablet", "tpledit:tablet", "tpl:mobile", "tpledit:mobile", "tpl:t1", "tpledit:t1", "tpldel:t1", "tplnew"]);
      // редактор вбудованого: name → w → h → reset
      await page.locator('#bar .tpl-row[data-tpl="mobile"] [data-act="tpledit"]').click();
      await page.locator("#bar .tpl-ed").waitFor();
      await page.locator('#bar .tpl-ed [data-f="name"]').focus();
      const ed = [await focusKey(page)];
      for (let i = 0; i < 3; i++) { await page.keyboard.press("Tab"); ed.push(await focusKey(page)); }
      assert.deepEqual(ed, ["INPUT#name", "INPUT#w", "INPUT#h", "tplreset:mobile"]);
      // Esc: до ✎ того ж рядка; другий Esc: закрити меню, фокус на кнопці
      await page.keyboard.press("Escape");
      await page.locator("#bar .tpl-ed").waitFor({ state: "detached" });
      assert.equal(await focusKey(page), "tpledit:mobile");
      await page.keyboard.press("Escape");
      await page.locator("#bar .dd--tpl").waitFor({ state: "detached" });
      assert.equal(await focusKey(page), "vp");
      // вибір шаблону з клавіатури (Enter, потім Пробіл): рядок зникає разом із меню — фокус вертається на кнопку
      for (const [key, id] of [["Enter", "tablet"], ["Space", "mobile"]]) {
        await vpBtn(page).focus();
        await page.keyboard.press("Enter");
        await page.locator("#bar .dd--tpl").waitFor();
        for (let i = 0; i < 12 && (await focusKey(page)) !== `tpl:${id}`; i++) await page.keyboard.press("Tab");
        assert.equal(await focusKey(page), `tpl:${id}`, "Tab дійшов до рядка шаблону");
        await page.keyboard.press(key);
        await page.locator("#bar .dd--tpl").waitFor({ state: "detached" });
        assert.equal(await activeTpl(page), id, `${key}: шаблон застосовано`);
        assert.equal(await focusKey(page), "vp", `${key}: фокус на кнопці шаблонів, а не на body`);
      }
      // Esc у редакторі НОВОГО шаблону: рядка «new» нема — фокус на пункті «＋»
      await openVpMenu(page);
      await page.locator('#bar .dd--tpl [data-act="tplnew"]').click();
      await page.locator("#bar .tpl-ed").waitFor();
      await page.keyboard.press("Escape");
      await page.locator("#bar .tpl-ed").waitFor({ state: "detached" });
      assert.equal(await focusKey(page), "tplnew", "Esc у новому шаблоні веде на «＋»");
      await page.keyboard.press("Escape");
      await page.locator("#bar .dd--tpl").waitFor({ state: "detached" });
      // редактор власного: name → w → h
      await openVpMenu(page);
      await page.locator('#bar .tpl-row[data-tpl="t1"] [data-act="tpledit"]').click();
      await page.locator("#bar .tpl-ed").waitFor();
      await page.locator('#bar .tpl-ed [data-f="name"]').focus();
      const own = [await focusKey(page)];
      for (let i = 0; i < 2; i++) { await page.keyboard.press("Tab"); own.push(await focusKey(page)); }
      assert.deepEqual(own, ["INPUT#name", "INPUT#w", "INPUT#h"]);
      // Enter у назві зберігає
      await page.locator('#bar .tpl-ed [data-f="name"]').fill("Новий напис");
      await page.locator('#bar .tpl-ed [data-f="name"]').press("Enter");
      await page.locator("#bar .tpl-ed").waitFor({ state: "detached" });
      assert.match(await page.locator('#bar .tpl-row[data-tpl="t1"] .dd-t').innerText(), /Новий напис/);
      await page.locator('#bar .tpl-row[data-tpl="t1"] [data-act="tpledit"]').click();
      await page.locator('#bar .tpl-ed [data-f="name"]').fill(LONG);
      await page.locator('#bar .tpl-ed [data-f="name"]').press("Enter");
      await page.locator("#bar .tpl-ed").waitFor({ state: "detached" });
      await closeMenu(page);
    });

    await t.test(`${tag} P7. меню в межах вікна з відкритим редактором`, async () => {
      await closeMenu(page);
      await openVpMenu(page);
      await page.locator("#bar .dd--tpl [data-act=\"tplnew\"]").click();
      await page.locator("#bar .tpl-ed").waitFor();
      const r = await page.evaluate(() => {
        const e = document.querySelector("#bar .dd--tpl");
        const b = e.getBoundingClientRect();
        return { l: b.left, r: b.right, b: b.bottom, iw: innerWidth, ih: innerHeight, scroll: e.scrollHeight > e.clientHeight, ov: getComputedStyle(e).overflowY };
      });
      assert.ok(r.l >= 0 && r.r <= r.iw, `горизонталь: ${r.l}–${r.r} із ${r.iw}`);
      assert.ok(r.b <= r.ih || (r.scroll && r.ov !== "visible"), `низ меню ${r.b} із ${r.ih}`);
      await closeMenu(page);
    });

    await t.test(`${tag} P8. фокус поля біля правого краю не зсуває сцену`, async () => {
      await closeMenu(page);
      await pickTemplate(page, "t1");
      await page.keyboard.press("Escape");
      await page.waitForFunction(() => Number(getComputedStyle(document.body).getPropertyValue("--cv-vps")) < 1);
      const read = () => page.evaluate(() => ({ sl: document.getElementById("stage").scrollLeft, fl: document.getElementById("frame").getBoundingClientRect().left }));
      const base = await read();
      assert.equal(base.sl, 0);
      await page.evaluate(() => document.getElementById("frame").contentDocument.getElementById("edge").focus());
      let a = await read();
      assert.equal(a.sl, 0, "scrollLeft після focus()");
      near(a.fl, base.fl, 0.5, "ліва межа кадру після focus()");
      await page.evaluate(() => document.getElementById("frame").contentDocument.getElementById("edge").blur());
      const c = await page.evaluate(() => {
        const f = document.getElementById("frame"), fr = f.getBoundingClientRect(), k = fr.width / f.offsetWidth;
        const r = f.contentDocument.getElementById("edge").getBoundingClientRect();
        return { x: fr.left + (r.left + r.width / 2) * k, y: fr.top + (r.top + r.height / 2) * k };
      });
      await page.mouse.click(c.x, c.y);
      assert.equal(await page.evaluate(() => document.getElementById("frame").contentDocument.activeElement.id), "edge", "клік влучив у поле");
      a = await read();
      assert.equal(a.sl, 0, "scrollLeft після кліку");
      near(a.fl, base.fl, 0.5, "ліва межа кадру після кліку");
      // фокус сам не зсуває (поле видиме на екрані); зсув дає горизонтальне колесо: розкладка кадру лишається W px, діапазон прокрутки є
      await page.mouse.move(base.fl + 200, 300);
      await page.mouse.wheel(300, 0);
      await page.waitForTimeout(150);
      a = await read();
      assert.equal(a.sl, 0, "scrollLeft після горизонтального колеса");
      near(a.fl, base.fl, 0.5, "ліва межа кадру після колеса");
    });

    await t.test(`${tag} знімки`, async () => {
      await pickTemplate(page, "mobile");
      await page.keyboard.press("Escape");
      await shot(page, "1", view);
      // (3) редактор вбудованого з помилкою
      await openVpMenu(page);
      await page.locator('#bar .tpl-row[data-tpl="tablet"] [data-act="tpledit"]').click();
      await page.locator('#bar .tpl-ed [data-f="w"]').fill("abc");
      await page.locator('#bar .tpl-ed [data-f="w"]').press("Enter");
      await page.locator("#bar .tpl-err").waitFor();
      const er = await page.evaluate(() => { const e = document.querySelector("#bar .tpl-err"); return { e: e.getBoundingClientRect().right, m: document.querySelector("#bar .dd--tpl").getBoundingClientRect().right, sw: e.scrollWidth, cw: e.clientWidth }; });
      assert.ok(er.e <= er.m && er.sw <= er.cw, `помилка вилазить за меню: ${er.e} проти ${er.m}, текст ${er.sw} проти ${er.cw}`);
      await shot(page, "3", view);
      await closeMenu(page);
      // (5) режим заповнення (висота авто), прокрутка до низу — смуга над острівцем
      await createTemplate(page, { name: "Заповнення", w: 640, h: "" });
      await page.waitForFunction(() => document.body.classList.contains("vp-fixed"));
      await page.evaluate(() => { const s = document.getElementById("stage"); s.scrollTop = s.scrollHeight; });
      await shot(page, "5", view);
      // (6) «Огляд» з відкритим меню шаблонів
      await page.locator('[data-act="mode"][data-val="overview"]').click();
      await page.waitForTimeout(600);
      await openVpMenu(page);
      await shot(page, "6", view);
    });
  }
});
