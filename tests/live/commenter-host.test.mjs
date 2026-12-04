/**
 * Режим хоста коментатора (Deai 0.26.0): з `init({host})` ручка й панель коментатора сховані, C/P/H він не слухає,
 * про все повідомляє колбеками, а хост керує ним методами. Без `host` — як до 0.26.0. Сервер не потрібен: голий бандл
 * `app/vendor/comment-layer.min.js` на сторінці з `setContent`.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { chromium } from "playwright";

import { LOGO_TIP_X } from "../../app/logo.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const BUNDLE = readFileSync(path.join(ROOT, "app", "vendor", "comment-layer.min.js"), "utf8");
const PAGE = '<!doctype html><html><body style="margin:40px"><main><h1 id="t">Заголовок</h1>'
  + '<p id="p">Абзац для коментаря</p></main></body></html>';

let browser;
test.before(async () => { browser = await chromium.launch(); });
test.after(async () => { await browser?.close(); });

/** `seed` — коментарі, що вже лежать у сховищі; `withHost` — чи передати `host`. */
async function boot({ withHost, seed = [], version = "2", throwOnChange = false, spy = false, rightInset }) {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  await page.setContent(PAGE);
  await page.addScriptTag({ content: BUNDLE });
  await page.evaluate(({ withHost, seed, version, throwOnChange, spy, rightInset }) => {
    window.__ev = [];
    const mem = seed.slice();
    const store = { load: () => mem.slice(), save: (l) => { mem.length = 0; mem.push(...l); } };
    window.__mem = mem;
    const host = withHost ? {
      ...(rightInset === undefined ? {} : { rightInset: () => rightInset }),
      onReady: () => window.__ev.push(["ready"]),
      onChange: (s) => { if (throwOnChange) throw new Error("хост зламався"); window.__ev.push(["change", s]); },
      onSelect: (id) => window.__ev.push(["select", id]),
      onMode: (on) => window.__ev.push(["mode", on]),
    } : undefined;
    window.__snapCalls = 0;
    if (spy) { const orig = window.CommentLayer.snapshot; window.CommentLayer.snapshot = function (...a) { window.__snapCalls++; return orig.apply(this, a); }; }
    window.CommentLayer.init({ projectId: "t", storage: store, version, user: { name: "Тест" }, host });
  }, { withHost, seed, version, throwOnChange, spy, rightInset });
  return page;
}
const root = (page, sel) => page.evaluate((s) => {
  const el = document.querySelector("[data-comment-layer]").shadowRoot.querySelector(s);
  return el ? getComputedStyle(el).display : null;
}, sel);
const lastSnap = (page) => page.evaluate(() => [...window.__ev].reverse().find((e) => e[0] === "change")?.[1]);
async function addComment(page, text) {
  await page.click("#p");
  await page.waitForFunction(() => document.querySelector("[data-comment-layer]").shadowRoot.querySelector(".compose textarea"));
  await page.evaluate((t) => {
    const ta = document.querySelector("[data-comment-layer]").shadowRoot.querySelector(".compose textarea");
    ta.value = t; ta.dispatchEvent(new Event("input", { bubbles: true }));
  }, text);
  await page.evaluate(() => document.querySelector("[data-comment-layer]").shadowRoot.querySelector(".compose .save").click());
  await page.waitForFunction((t) => window.__mem.some((c) => c.text === t), text);
}

test("без host: ручку видно, клавіша C вмикає режим (поведінка до 0.26.0)", async () => {
  const page = await boot({ withHost: false });
  assert.notEqual(await root(page, ".handle"), "none");
  await page.keyboard.press("c");
  assert.equal(await page.evaluate(() => !!document.querySelector("[data-comment-layer]").shadowRoot.querySelector(".modes.show")), true);
  await page.close();
});

test("з host: ручка й панель сховані, C не діє, ready і change приходять", async () => {
  const page = await boot({ withHost: true });
  assert.equal(await root(page, ".handle"), "none");
  assert.equal(await root(page, ".panel"), "none");
  const kinds = await page.evaluate(() => window.__ev.map((e) => e[0]));
  assert.deepEqual(kinds.slice(0, 2), ["ready", "change"]);
  const s = await lastSnap(page);
  assert.equal(s.version, "2");
  assert.equal(s.iteration, "2");
  assert.deepEqual(s.comments, []);
  await page.keyboard.press("c");
  assert.equal(await page.evaluate(() => !!document.querySelector("[data-comment-layer]").shadowRoot.querySelector(".modes.show")), false);
  assert.equal(await page.evaluate(() => document.body.classList.contains("cl-shift")), false);
  await page.close();
});

test("з host: режим через API, пін через форму, знімок без fp/htmlSnapshot, select і Escape", async () => {
  const page = await boot({ withHost: true });
  await page.evaluate(() => window.CommentLayer.setCommentMode(true));
  assert.deepEqual(await page.evaluate(() => window.__ev.filter((e) => e[0] === "mode").map((e) => e[1])), [true]);
  assert.equal(await root(page, ".modes.show"), null, "з host смужка режимів у коментатора не показується — режими в острівці");
  await addComment(page, "Зробити ширшим");
  const s = await lastSnap(page);
  assert.equal(s.comments.length, 1);
  const c = s.comments[0];
  assert.equal(c.n, 1);
  assert.equal(c.scope, "current");
  assert.equal(c.where, "here");
  assert.equal(c.text, "Зробити ширшим");
  assert.equal("fp" in c, false);
  assert.equal("htmlSnapshot" in c, false);
  assert.equal("_el" in c, false);
  await page.evaluate(() => document.querySelector("[data-comment-layer]").shadowRoot.querySelector(".pin").click());
  assert.deepEqual(await page.evaluate(() => window.__ev.filter((e) => e[0] === "select").map((e) => e[1])), [c.id]);
  assert.equal(await root(page, ".panel"), "none");
  await page.keyboard.press("Escape");
  assert.equal(await page.evaluate(() => window.__ev.filter((e) => e[0] === "mode").at(-1)[1]), false);
  await page.close();
});

test("з host: editComment, resolve/reopen, togglePins, openShot", async () => {
  const shot = "data:image/png;base64,iVBORw0KGgo=";
  const page = await boot({ withHost: true, seed: [
    { id: "a1", author: "Тест", text: "старий", status: "open", meta: { seq: 1, iteration: "2", version: "2", shot }, ts: "13.11.2026 10:00" },
  ] });
  assert.equal(await page.evaluate(() => window.CommentLayer.editComment("a1", "  новий  ")), true);
  assert.equal((await lastSnap(page)).comments[0].text, "новий");
  assert.equal(await page.evaluate(() => window.CommentLayer.editComment("a1", "   ")), false);
  await page.evaluate(() => window.CommentLayer.resolveComment("a1"));
  assert.equal((await lastSnap(page)).comments[0].status, "resolved");
  await page.evaluate(() => window.CommentLayer.reopenComment("a1"));
  assert.equal((await lastSnap(page)).comments[0].status, "open");
  assert.equal(await page.evaluate(() => window.CommentLayer.togglePins()), true);
  assert.equal((await lastSnap(page)).pinsHidden, true);
  await page.evaluate(() => window.CommentLayer.openShot("a1"));
  assert.equal(await page.evaluate(() => !!document.querySelector("[data-comment-layer]").shadowRoot.querySelector(".cllb img")), true);
  await page.close();
});

test("з host: пін попередньої ітерації — scope earlier, carry переносить копією в поточну", async () => {
  const page = await boot({ withHost: true, version: "3", seed: [
    { id: "o1", author: "Тест", text: "з другої", status: "open", meta: { seq: 4, iteration: "2", version: "2", shot: "data:image/png;base64,iVBORw0KGgo=" }, ts: "12.11.2026 09:00" },
  ] });
  const before = (await lastSnap(page)).comments;
  assert.deepEqual(before.map((c) => [c.id, c.scope, c.iter]), [["o1", "earlier", "2"]]);
  const nEv = await page.evaluate(() => window.__ev.length);
  await page.evaluate(() => window.CommentLayer.focus("o1"));
  assert.equal(await page.evaluate((n) => window.__ev.slice(n).filter((e) => e[0] === "select").length, nEv), 0);
  // Без захисту нечіткий збіг не знайшов би елемента й відкрив би лайтбокс зі знімком чужого піна.
  assert.equal(await page.evaluate(() => !!document.querySelector("[data-comment-layer]").shadowRoot.querySelector(".cllb")), false);
  await page.evaluate(() => window.CommentLayer.carry("o1"));
  const after = (await lastSnap(page)).comments;
  assert.equal(after.length, 2);
  assert.equal(after.find((c) => c.id !== "o1").scope, "current");
  assert.equal(after.find((c) => c.id === "o1").scope, "earlier");
  assert.equal(after.find((c) => c.id === "o1").where, "here");
  assert.equal(before[0].where, "here");
  await page.close();
});

test("без host: snapshot не викликається ні на init, ні на рендерах", async () => {
  const page = await boot({ withHost: false, spy: true, seed: [
    { id: "a1", author: "Тест", text: "один", status: "open", meta: { seq: 1, iteration: "2", version: "2" }, ts: "13.11.2026 10:00" },
  ] });
  await page.evaluate(() => window.CommentLayer.resolveComment("a1"));
  await page.evaluate(() => window.CommentLayer.reopenComment("a1"));
  assert.equal(await page.evaluate(() => window.__snapCalls), 0);
  await page.close();
});

test("з host: onChange, що кидає виняток, не ламає ні init, ні збереження піна", async () => {
  const page = await boot({ withHost: true, throwOnChange: true });
  assert.deepEqual(await page.evaluate(() => window.__ev.map((e) => e[0])), ["ready"]);
  await page.evaluate(() => window.CommentLayer.setCommentMode(true));
  await addComment(page, "Пін попри збій хоста");
  assert.equal(await page.evaluate(() => window.__mem.length), 1);
  assert.equal(await page.evaluate(() => !!document.querySelector("[data-comment-layer]").shadowRoot.querySelector(".pin")), true);
  await page.close();
});

test("з host.rightInset: композер біля правого краю не заходить під панель хоста (правий край ≤ innerWidth − 400)", async () => {
  const page = await boot({ withHost: true, rightInset: 400 });
  await page.evaluate(() => {
    const p = document.createElement("p");
    p.id = "r"; p.textContent = "Біля краю";
    p.style.cssText = "position:absolute;right:10px;top:200px;width:160px;margin:0";
    document.body.appendChild(p);
    window.CommentLayer.setCommentMode(true);
  });
  await page.click("#r");
  await page.waitForFunction(() => document.querySelector("[data-comment-layer]").shadowRoot.querySelector(".compose"));
  const edge = await page.evaluate(() => ({
    right: document.querySelector("[data-comment-layer]").shadowRoot.querySelector(".compose").getBoundingClientRect().right,
    w: window.innerWidth }));
  assert.ok(edge.right <= edge.w - 400 + 0.5, `композер заходить під панель хоста: right=${edge.right}, innerWidth=${edge.w}`);
  await page.close();
});

test("з host: клавіші з поля ХОСТА (textarea поза шаром) не належать коментатору — Esc лишає режим; зі своєї форми — шарований Esc", async () => {
  const page = await boot({ withHost: true });
  await page.evaluate(() => {
    const t = document.createElement("textarea"); t.id = "hostfield"; document.body.appendChild(t);
    window.CommentLayer.setCommentMode(true);
  });
  const modes = () => page.evaluate(() => window.__ev.filter((e) => e[0] === "mode").map((e) => e[1]));
  assert.deepEqual(await modes(), [true]);
  await page.focus("#hostfield");
  await page.keyboard.press("Escape");
  assert.deepEqual(await modes(), [true], "Esc із поля хоста вийшов із режиму коментування");
  // Власна форма коментатора: Esc закриває лише її, режим лишається; наступний Esc (фокус на сторінці) — виходить.
  await page.click("#p");
  await page.waitForFunction(() => document.querySelector("[data-comment-layer]").shadowRoot.querySelector(".compose textarea"));
  await page.keyboard.press("Escape");
  assert.equal(await page.evaluate(() => !!document.querySelector("[data-comment-layer]").shadowRoot.querySelector(".compose")), false);
  assert.deepEqual(await modes(), [true]);
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  await page.keyboard.press("Escape");
  assert.deepEqual(await modes(), [true, false]);
  await page.close();
});

test("з host: destroy() не кличе колбеків (хост сам почав знищення) — onMode(false) не летить", async () => {
  const page = await boot({ withHost: true });
  await page.evaluate(() => window.CommentLayer.setCommentMode(true));
  const n = await page.evaluate(() => window.__ev.length);
  await page.evaluate(() => window.CommentLayer.destroy());
  assert.deepEqual(await page.evaluate((k) => window.__ev.slice(k), n), [], "destroy() у режимі хоста кликав колбеки");
  await page.close();
});

test("з host.rightInset: композер ТЕКСТОВОГО режиму (виділення біля правого краю) теж не заходить під панель хоста", async () => {
  const page = await boot({ withHost: true, rightInset: 400 });
  await page.evaluate(() => {
    const p = document.createElement("p");
    p.id = "r"; p.textContent = "Біля краю";
    p.style.cssText = "position:absolute;right:10px;top:200px;width:160px;margin:0";
    document.body.appendChild(p);
    window.CommentLayer.setCommentMode(true);
    document.querySelector("[data-comment-layer]").shadowRoot.querySelector('.mode[data-mode="text"]').click();
    const range = document.createRange(); range.selectNodeContents(p);
    const sel = getSelection(); sel.removeAllRanges(); sel.addRange(range);
  });
  await page.dispatchEvent("#r", "mouseup");
  await page.waitForFunction(() => document.querySelector("[data-comment-layer]").shadowRoot.querySelector(".compose"));
  const edge = await page.evaluate(() => ({
    right: document.querySelector("[data-comment-layer]").shadowRoot.querySelector(".compose").getBoundingClientRect().right,
    w: window.innerWidth }));
  assert.ok(edge.right <= edge.w - 400 + 0.5, `композер текстового режиму заходить під панель хоста: right=${edge.right}, innerWidth=${edge.w}`);
  await page.close();
});

test("з host + anchors (полотно): destroy() гасить armed(false) у постачальника, але onMode(false) хосту не летить", async () => {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  await page.setContent(PAGE);
  await page.addScriptTag({ content: BUNDLE });
  await page.evaluate(() => {
    window.__ev = []; window.__armed = [];
    const mem = [];
    const anchors = { place: () => [], subscribe: () => {}, active: () => true, armed: (on) => window.__armed.push(on) };
    window.CommentLayer.init({ projectId: "t", storage: { load: () => mem.slice(), save: () => {} }, version: "2",
      user: { name: "Тест" }, anchors,
      host: { onReady: () => window.__ev.push(["ready"]), onChange: () => {}, onSelect: () => {}, onMode: (on) => window.__ev.push(["mode", on]) } });
    window.CommentLayer.setCommentMode(true);
  });
  assert.deepEqual(await page.evaluate(() => window.__armed), [true]);
  const n = await page.evaluate(() => window.__ev.length);
  await page.evaluate(() => window.CommentLayer.destroy());
  assert.deepEqual(await page.evaluate(() => window.__armed), [true, false], "постачальник не дізнався, що режим вимкнено");
  assert.deepEqual(await page.evaluate((k) => window.__ev.slice(k), n), [], "destroy() кликав колбеки хоста");
  await page.close();
});

/* ---- Deai 0.27.0: чипи адресата, колір піна за `_aud`, setMeta, uploadShot з піном ---- */
const AUDS = [{ id: "local", label: "L", color: "#7C6CF0" }, { id: "project", label: "P", note: "бачать колеги" }];

/** `store` пам'ятає і виклики `uploadShot` (третій аргумент теж); `__picked` — що почув `onAudiencePick`. */
async function bootAud({ withHost = true, audiences = AUDS, seed = [], defaultAudience = () => "project" } = {}) {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  await page.setContent(PAGE);
  await page.addScriptTag({ content: BUNDLE });
  await page.evaluate(({ withHost, audiences, seed, hasDefault }) => {
    const mem = seed.slice();
    window.__mem = mem; window.__picked = []; window.__shots = [];
    const store = {
      load: () => mem.slice(),
      save: (l) => { mem.length = 0; mem.push(...l); },
      uploadShot: async (id, shot, c) => { window.__shots.push({ id, aud: c && c._aud, hasC: c !== undefined }); return null; },
    };
    const host = withHost ? {
      ...(hasDefault ? { defaultAudience: () => "project" } : {}),
      onAudiencePick: (id) => window.__picked.push(id),
    } : undefined;
    window.CommentLayer.init({ projectId: "t", storage: store, version: "2", user: { name: "Тест" }, audiences, host });
  }, { withHost, audiences, seed, hasDefault: !!defaultAudience });
  return page;
}
const SH = "document.querySelector('[data-comment-layer]').shadowRoot";
async function openForm(page) {
  await page.evaluate(() => window.CommentLayer.setCommentMode(true));
  await page.click("#p");
  await page.waitForFunction(`!!${SH}.querySelector('.compose textarea')`);
}
const chipsOf = (page) => page.evaluate(`[...${SH}.querySelectorAll('.compose .caud-b')].map((b) => [b.textContent, b.getAttribute('aria-pressed')])`);

test("A: host + 2 аудиторії — чипи, натиснутий за defaultAudience, note, вибір іде в пін і в onAudiencePick", async () => {
  const page = await bootAud();
  await openForm(page);
  assert.deepEqual(await chipsOf(page), [["L", "false"], ["P", "true"]]);
  assert.equal(await page.evaluate(`${SH}.querySelector('.compose .caud-note').textContent`), "бачать колеги");
  await page.evaluate(`${SH}.querySelector('.compose .caud-b[data-pick="local"]').click()`);
  assert.deepEqual(await chipsOf(page), [["L", "true"], ["P", "false"]]);
  assert.equal(await page.evaluate(`${SH}.querySelector('.compose .caud-note').textContent`), "");
  await page.evaluate(`(() => { const ta = ${SH}.querySelector('.compose textarea'); ta.value = 'x'; ${SH}.querySelector('.compose .save').click(); })()`);
  await page.waitForFunction(() => window.__mem.some((c) => c.text === "x"));
  assert.equal(await page.evaluate(() => window.__mem.find((c) => c.text === "x")._aud), "local");
  assert.deepEqual(await page.evaluate(() => window.__picked), ["local"]);
  await page.close();
});

test("B (піни v2): колір піна — власна палітра, не audiences[i].color; адресат з mark — чорнило й марка, без mark — папір; data-aud", async () => {
  // Піни створюємо справжньою формою: DOM-пін без fp у сіді не має якоря й не малюється.
  const make = async (page, target, aud, text) => {
    await page.click(target);
    await page.waitForFunction(`!!${SH}.querySelector('.compose textarea')`);
    await page.evaluate(`(() => { ${SH}.querySelector('.compose .caud-b[data-pick="${aud}"]').click();
      ${SH}.querySelector('.compose textarea').value = '${text}'; ${SH}.querySelector('.compose .save').click(); })()`);
    await page.waitForFunction((t) => window.__mem.some((c) => c.text === t), text);
  };
  const pins = (page) => page.evaluate(`[...${SH}.querySelectorAll('.pin')].map((p) => [p.dataset.aud, p.style.background, p.classList.contains('agent'), p.classList.contains('lg'), !!p.querySelector('svg.ic')])`);
  const run = async (audiences) => {
    const page = await bootAud({ audiences });
    await page.evaluate(() => window.CommentLayer.setCommentMode(true));
    await make(page, "#t", "local", "l");
    await make(page, "#p", "project", "p");
    await page.waitForFunction(`${SH}.querySelectorAll('.pin').length === 2`);
    const got = await pins(page);
    await page.close();
    return got;
  };
  assert.deepEqual(await run(AUDS), [["local", "", false, false, false], ["project", "", false, false, false]], "color адресата пін більше не фарбує");
  assert.deepEqual(await run([{ ...AUDS[0], mark: "agent" }, AUDS[1]]), [["local", "", true, true, false], ["project", "", false, false, false]],
    "адресат з mark agent — клас agent (чорнило) і силует логотипа замість марки (спека пінів 2.1)");
  assert.deepEqual(await run([{ ...AUDS[0], mark: "bot" }, AUDS[1]]), [["local", "", true, false, true], ["project", "", false, false, false]],
    "інша марка з набору — значок у круглій бульбашці, як було");
  assert.deepEqual(await run([{ ...AUDS[0], mark: "nope" }, AUDS[1]]), [["local", "", false, false, false], ["project", "", false, false, false]], "невідома марка — ігнор");
  const page = await bootAud();
  assert.equal(await page.evaluate(() => typeof window.CommentLayer._audColor), "undefined", "фарбування за адресатом прибрано");
  await page.close();
});

test("C: без host чипів нема навіть при двох аудиторіях (форма як була)", async () => {
  const page = await bootAud({ withHost: false });
  await page.keyboard.press("c");
  await page.click("#p");
  await page.waitForFunction(`!!${SH}.querySelector('.compose textarea')`);
  assert.equal((await chipsOf(page)).length, 0);
  await page.close();
});

test("D: host + одна аудиторія — чипів нема", async () => {
  const page = await bootAud({ audiences: [AUDS[0]] });
  await openForm(page);
  assert.equal((await chipsOf(page)).length, 0);
  await page.close();
});

test("E: setMeta додає/знімає ключ meta і повертає false на невідомий id", async () => {
  const seed = [{ id: "a1", author: "Т", text: "l", status: "open", meta: { seq: 1, iteration: "2", version: "2" }, ts: "13.11.2026 10:00" }];
  const page = await bootAud({ seed });
  assert.equal(await page.evaluate(() => window.CommentLayer.setMeta("a1", { assignee: "claude" })), true);
  assert.equal(await page.evaluate(() => window.__mem[0].meta.assignee), "claude");
  assert.equal(await page.evaluate(() => window.CommentLayer.setMeta("a1", { assignee: null })), true);
  assert.equal(await page.evaluate(() => "assignee" in window.__mem[0].meta), false);
  assert.equal(await page.evaluate(() => window.CommentLayer.setMeta("nope", { assignee: "x" })), false);
  await page.close();
});

test("F: uploadShot отримує пін третім аргументом (_aud доходить до сховища)", async () => {
  const page = await bootAud();
  // Захоплення скріншота в голій сторінці недоступне — підміняємо _captureShot (контракт 0.35: `{ shot }`), решта шляху (форма → _finishComment) справжня.
  await page.evaluate(() => { window.CommentLayer._captureShot = async () => ({ shot: "data:image/png;base64,iVBORw0KGgo=" }); });
  await openForm(page);
  await page.evaluate(`(() => { const ta = ${SH}.querySelector('.compose textarea'); ta.value = 'y'; ${SH}.querySelector('.compose .save').click(); })()`);
  await page.waitForFunction(() => window.__shots.length > 0);
  assert.deepEqual(await page.evaluate(() => window.__shots[0].aud), "project");
  assert.equal(await page.evaluate(() => window.__shots[0].hasC), true);
  await page.close();
});

test("G: carry переносить _aud у копію", async () => {
  const page = await bootAud({ seed: [{ id: "a1", author: "Т", text: "p", status: "open", _aud: "project", meta: { seq: 1, iteration: "1", version: "1" }, ts: "13.11.2026 10:00" }] });
  await page.evaluate(() => window.CommentLayer.carry("a1"));
  assert.deepEqual(await page.evaluate(() => window.__mem.map((c) => c._aud)), ["project", "project"]);
  await page.close();
});

test("TD-36: заголовок розділу в meta.ctx — лише для аудиторії з private === true (строго)", async () => {
  const headingFor = async (audiences, aud) => {
    const page = await bootAud({ audiences });
    await page.evaluate(() => window.CommentLayer.setCommentMode(true));
    await page.click("#p");
    await page.waitForFunction(`!!${SH}.querySelector('.compose textarea')`);
    await page.evaluate(`(() => { ${aud ? `${SH}.querySelector('.compose .caud-b[data-pick="${aud}"]').click();` : ""}
      ${SH}.querySelector('.compose textarea').value = 'h'; ${SH}.querySelector('.compose .save').click(); })()`);
    await page.waitForFunction(() => window.__mem.some((c) => c.text === "h"));
    const h = await page.evaluate(() => window.__mem.find((c) => c.text === "h").meta.ctx?.heading || "");
    await page.close();
    return h;
  };
  const priv = [{ id: "local", label: "L", private: true }, { id: "project", label: "P" }];
  assert.equal(await headingFor(priv, "local"), "Заголовок");
  assert.equal(await headingFor(priv, "project"), "");
  assert.equal(await headingFor([{ id: "local", label: "L", private: "yes" }, { id: "project", label: "P" }], "local"), "");
  /* Командний канал впав: хост віддає ОДНУ приватну аудиторію, чипів нема (aud = null) — заголовок є. Одна НЕ приватна — ні. */
  assert.equal(await headingFor([{ id: "local", label: "L", private: true }], null), "Заголовок");
  assert.equal(await headingFor([{ id: "project", label: "P" }], null), "");
  assert.equal(await headingFor([{ id: "local", label: "L", private: "yes" }], null), "");
});

/* ---- Deai 0.27.0, T11 / Step 0: дрібні борги коментатора ---- */
const SHOT = "document.querySelector('[data-comment-layer]').shadowRoot";

test("S0-1: DOM-пін без _aud — без інлайн-фону й data-aud", async () => {
  const page = await bootAud({ withHost: false, audiences: [{ id: "local", label: "L" }, { id: "project", label: "P" }] });
  await page.evaluate(() => window.CommentLayer.setCommentMode(true));
  await page.click("#p");
  await page.waitForFunction(`!!${SHOT}.querySelector('.compose textarea')`);
  await page.evaluate(`(() => { ${SHOT}.querySelector('.compose textarea').value = 'z'; ${SHOT}.querySelector('.compose .save').click(); })()`);
  await page.waitForFunction(() => window.__mem.some((c) => c.text === "z"));
  await page.waitForFunction(`${SHOT}.querySelectorAll('.pin').length === 1`);
  const [bg, hasAud] = await page.evaluate(`(() => { const p = ${SHOT}.querySelector('.pin'); return [p.style.background, p.hasAttribute('data-aud')]; })()`);
  assert.equal(bg, ""); assert.equal(hasAud, false);
  await page.close();
});

test("S0-2: полотно — пін без кольору й _aud не отримує жодної зміни атрибутів style/data-aud від _placeCanvasPins", async () => {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  await page.setContent(PAGE);
  await page.addScriptTag({ content: BUNDLE });
  await page.evaluate(() => {
    const mem = [{ id: "a1", author: "Т", text: "c", status: "open", fp: { tag: "p" }, meta: { seq: 1, iteration: "2", version: "2" }, ts: "13.11.2026 10:00" }];
    window.__muts = [];
    const anchors = { place: (pins) => pins.map((c) => ({ key: c.id, ids: [c.id], x: 100, y: 100 })),
      subscribe: () => {}, active: () => true, armed: () => {} };
    window.CommentLayer.init({ projectId: "t", storage: { load: () => mem.slice(), save: () => {} }, version: "2",
      user: { name: "Тест" }, anchors, host: {} });
  });
  await page.waitForFunction(`!!${SHOT}.querySelector('.cp .pin')`);
  await page.evaluate(`(() => { const p = ${SHOT}.querySelector('.cp .pin');
    new MutationObserver((l) => l.forEach((m) => window.__muts.push(m.attributeName))).observe(p, { attributes: true });
    window.CommentLayer._placeCanvasPins(); window.CommentLayer._placeCanvasPins(); })()`);
  await page.waitForTimeout(50);
  assert.deepEqual(await page.evaluate(() => window.__muts), [], "перемальовка піна без кольору чіпала атрибути");
  assert.equal(await page.evaluate(`${SHOT}.querySelector('.cp .pin').hasAttribute('style')`), false);
  await page.close();
});

test("S0-3: setMeta не пише __proto__ (і constructor/prototype) у meta", async () => {
  const seed = [{ id: "a1", author: "Т", text: "l", status: "open", meta: { seq: 1, iteration: "2", version: "2" }, ts: "13.11.2026 10:00" }];
  const page = await bootAud({ seed });
  const r = await page.evaluate(() => {
    const L = window.CommentLayer;
    L.setMeta("a1", JSON.parse('{"__proto__":{"polluted":1},"constructor":"x","prototype":"y","ok":"1"}'));
    const m = L.comments.find((c) => c.id === "a1").meta;
    return { proto: Object.getPrototypeOf(m) === Object.prototype, polluted: m.polluted, ok: m.ok,
      own: Object.keys(m).filter((k) => ["constructor", "prototype"].includes(k)), global: ({}).polluted };
  });
  assert.deepEqual(r, { proto: true, polluted: undefined, ok: "1", own: [], global: undefined });
  await page.close();
});

test("S0-4: форма «Кілька» має чипи адресата; вибір іде в _aud піна (і в onAudiencePick)", async () => {
  const page = await bootAud();
  await page.evaluate(() => window.CommentLayer.setCommentMode(true));
  const multi = async (text, pick) => {
    await page.evaluate(`${SHOT}.querySelector('.mode[data-mode="multi"]').click()`);
    await page.click("#t"); await page.click("#p");
    await page.waitForFunction(`${SHOT}.querySelector('.mccount').textContent === '2'`);
    assert.equal(await page.evaluate(`!!${SHOT}.querySelector('.mcompose .caud-b')`), true, "у формі «Кілька» нема чипів");
    if (pick) await page.evaluate(`${SHOT}.querySelector('.mcompose .caud-b[data-pick="${pick}"]').click()`);
    await page.evaluate(`(() => { ${SHOT}.querySelector('.mcta').value = '${text}'; ${SHOT}.querySelector('.mcsave').click(); })()`);
    await page.waitForFunction((t) => window.__mem.some((c) => c.text === t), text);
  };
  await multi("m1", null);                    // типово — команда (defaultAudience = project)
  assert.equal(await page.evaluate(() => window.__mem.find((c) => c.text === "m1")._aud), "project");
  await multi("m2", "local");
  assert.equal(await page.evaluate(() => window.__mem.find((c) => c.text === "m2")._aud), "local");
  await multi("m3", "project");
  assert.equal(await page.evaluate(() => window.__mem.find((c) => c.text === "m3")._aud), "project");
  assert.deepEqual(await page.evaluate(() => window.__picked), ["project", "local", "project"]);
  await page.close();
});

/* ---- Deai 0.27.0, T11: режими коментування — в острівці хоста (одна панель), `tool()` / `setMode` / `setFreeze` ---- */
async function bootTool({ withHost = true, anchors = false, bottomInset } = {}) {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  await page.setContent(PAGE.replace("</main>", '<div id="low" style="position:absolute;top:740px;left:60px;height:30px;width:200px">Низ</div></main>'));
  await page.addScriptTag({ content: BUNDLE });
  await page.evaluate(({ withHost, anchors, bottomInset }) => {
    const mem = [];
    window.__mem = mem;
    const host = withHost ? { ...(bottomInset === undefined ? {} : { bottomInset: () => bottomInset }) } : undefined;
    const a = anchors ? { place: () => [], subscribe: () => {}, active: () => true, armed: () => {},
      hit: () => null } : undefined;
    window.CommentLayer.init({ projectId: "t", storage: { load: () => mem.slice(), save: (l) => { mem.length = 0; mem.push(...l); } },
      version: "2", user: { name: "Тест" }, host, anchors: a });
  }, { withHost, anchors, bottomInset });
  return page;
}

test("T11-1: з host смужка .modes прихована (display:none, без класу show); без host — видима, як було", async () => {
  const hosted = await bootTool();
  await hosted.evaluate(() => window.CommentLayer.setCommentMode(true));
  assert.equal(await root(hosted, ".modes"), "none");
  assert.equal(await hosted.evaluate(`${SHOT}.querySelector('.modes').classList.contains('show')`), false);
  await hosted.close();
  const plain = await bootTool({ withHost: false });
  await plain.keyboard.press("c");
  assert.notEqual(await root(plain, ".modes"), "none");
  assert.equal(await plain.evaluate(`${SHOT}.querySelector('.modes').classList.contains('show')`), true);
  await plain.close();
});

test("T11-2: tool(), setMode, setFreeze — форма, неправильний режим, форма «Кілька», клас cl-freeze", async () => {
  const page = await bootTool();
  assert.deepEqual(await page.evaluate(() => window.CommentLayer.tool()),
    { mode: "element", freeze: true, armed: false, modes: ["element", "text", "multi", "area"], canFreeze: true });
  assert.equal(await page.evaluate(() => window.CommentLayer.setMode("text")), true);
  const t = await page.evaluate(() => window.CommentLayer.tool());
  assert.equal(t.mode, "text"); assert.equal(t.armed, true);
  assert.equal(await page.evaluate(() => window.CommentLayer.setMode("bogus")), false);
  assert.equal((await page.evaluate(() => window.CommentLayer.tool())).mode, "text", "невідомий режим змінив режим");
  assert.equal(await page.evaluate(() => window.CommentLayer.setMode("multi")), true);
  assert.equal(await page.evaluate(`${SHOT}.querySelector('.mcompose').classList.contains('show')`), true);
  assert.equal(await page.evaluate(() => window.CommentLayer.setMode("element")), true);
  assert.equal(await page.evaluate(`${SHOT}.querySelector('.mcompose').classList.contains('show')`), false);
  assert.equal(await page.evaluate(() => document.documentElement.classList.contains("cl-freeze")), true);
  assert.equal(await page.evaluate(() => window.CommentLayer.setFreeze(false)), true);
  assert.equal(await page.evaluate(() => document.documentElement.classList.contains("cl-freeze")), false);
  assert.equal((await page.evaluate(() => window.CommentLayer.tool())).freeze, false);
  assert.equal(await page.evaluate(() => window.CommentLayer.setFreeze(true)), true);
  assert.equal(await page.evaluate(() => document.documentElement.classList.contains("cl-freeze")), true);
  await page.close();
});

test("T11-2б: повторне ввімкнення в режимі «Кілька» повертає форму (.mcompose.show)", async () => {
  const page = await bootTool();
  assert.equal(await page.evaluate(() => window.CommentLayer.setMode("multi")), true);
  const shown = () => page.evaluate(`${SHOT}.querySelector('.mcompose').classList.contains('show')`);
  assert.equal(await shown(), true);
  await page.evaluate(() => window.CommentLayer.setCommentMode(false));
  assert.equal(await shown(), false, "вимкнення мусить ховати форму");
  assert.equal((await page.evaluate(() => window.CommentLayer.tool())).mode, "multi");
  await page.evaluate(() => window.CommentLayer.setCommentMode(true));
  assert.equal(await shown(), true, "після повторного ввімкнення форма «Кілька» не повернулась");
  await page.close();
});

test("T11-3: коментатор полотна (anchors) — єдиний режим element, заморозки нема, setMode('text') → false", async () => {
  const page = await bootTool({ anchors: true });
  assert.deepEqual(await page.evaluate(() => window.CommentLayer.tool()),
    { mode: "element", freeze: false, armed: false, modes: ["element"], canFreeze: false });
  assert.equal(await page.evaluate(() => window.CommentLayer.setMode("text")), false);
  assert.equal(await page.evaluate(() => window.CommentLayer.setFreeze(false)), false);
  assert.equal((await page.evaluate(() => window.CommentLayer.tool())).mode, "element");
  await page.close();
});

test("T11-4: host.bottomInset — форма піна і форма «Кілька» не опускаються нижче острівця", async () => {
  const page = await bootTool({ bottomInset: 200 });
  await page.evaluate(() => window.CommentLayer.setCommentMode(true));
  await page.click("#low");
  await page.waitForFunction(`!!${SHOT}.querySelector('.compose textarea')`);
  const b = await page.evaluate(`${SHOT}.querySelector('.compose').getBoundingClientRect().bottom`);
  assert.ok(b <= 800 - 200, `форма піна заходить під острівець: bottom=${b}`);
  await page.evaluate(`${SHOT}.querySelector('.compose .cancel').click()`);
  await page.evaluate(() => window.CommentLayer.setMode("multi"));
  const mb = await page.evaluate(`${SHOT}.querySelector('.mcompose').getBoundingClientRect().bottom`);
  assert.ok(mb <= 800 - 200, `форма «Кілька» заходить під острівець: bottom=${mb}`);
  await page.close();
  // Без bottomInset форма піна біля низу лягає нижче (контроль, що тест щось міряє).
  const free = await bootTool({ bottomInset: 0 });
  await free.evaluate(() => window.CommentLayer.setCommentMode(true));
  await free.click("#low");
  await free.waitForFunction(`!!${SHOT}.querySelector('.compose textarea')`);
  const fb = await free.evaluate(`${SHOT}.querySelector('.compose').getBoundingClientRect().bottom`);
  assert.ok(fb > 800 - 200, `контроль: без inset форма мала б бути нижче 600, bottom=${fb}`);
  await free.close();
});

/* ⌘Enter надсилає композер «Макета»; звичайний Enter — новий рядок, нічого не збережено (`isCmdEnter` у `_openCompose`). */
test("«Макет»: ⌘Enter надсилає коментар і закриває форму; Enter — новий рядок без збереження", async () => {
  const page = await boot({ withHost: true });
  await page.evaluate(() => window.CommentLayer.setCommentMode(true));
  await page.click("#p");
  const ta = page.locator("[data-comment-layer] .compose textarea");
  await ta.waitFor();
  await ta.fill("Рядок 1");
  await ta.press("Enter");
  assert.equal(await ta.inputValue(), "Рядок 1\n", "Enter — новий рядок");
  assert.equal(await page.evaluate(() => window.__mem.length), 0, "Enter нічого не зберіг");
  await ta.press("Meta+Enter");
  await page.waitForFunction(() => window.__mem.length === 1);
  assert.equal(await page.evaluate(() => window.__mem[0].text), "Рядок 1", "текст обрізано по краях");
  assert.equal(await page.locator("[data-comment-layer] .compose").count(), 0, "форма закрилась");
  await page.close();
});

/* ---- Піни, план B: setPinState / _tonePin на справжньому шарі ---- */
test("setPinState: fresh/ask/sel на потрібних пінах; ask бʼє fresh; кластер з ask — ask; «поза кадром» — папір; невідомі id й сміття — без винятку; {} — чисто", async () => {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  await page.setContent(PAGE);
  await page.addScriptTag({ content: BUNDLE });
  await page.evaluate(() => {
    const mk = (id, n) => ({ id, author: "Т", text: id, status: "open", fp: { tag: "p" }, meta: { seq: n, iteration: "2", version: "2" }, ts: "13.11.2026 10:00" });
    const mem = ["a", "b", "c", "d", "e", "f"].map((id, i) => mk(id, i + 1));
    const anchors = { place: () => [
      { key: "a", ids: ["a"], x: 100, y: 100, vis: true }, { key: "b", ids: ["b"], x: 160, y: 100, vis: true },
      { key: "c", ids: ["c"], x: 220, y: 100, vis: true },
      { key: "k", ids: ["d", "e"], cluster: true, x: 280, y: 100, vis: true },
      { key: "o", ids: ["f"], off: true, label: "1", x: 340, y: 100, vis: true },
    ], subscribe: () => {}, active: () => true, armed: () => {} };
    window.CommentLayer.init({ projectId: "t", storage: { load: () => mem.slice(), save: () => {} }, version: "2", user: { name: "Тест" }, anchors, host: {} });
  });
  await page.waitForFunction(`${SHOT}.querySelectorAll('.cp .pin').length === 5`);
  const tones = () => page.evaluate(`[...${SHOT}.querySelectorAll('.cp .pin')].map((p) => ['fresh', 'ask', 'sel'].filter((k) => p.classList.contains(k)).join('+'))`);
  assert.deepEqual(await tones(), ["", "", "", "", ""], "без стану від хоста — усе прочитане");
  const set = (s) => page.evaluate((x) => window.CommentLayer.setPinState(x), s);
  assert.equal(await set({ fresh: ["a", "b"], ask: ["b"], selected: "c" }), true);
  assert.deepEqual(await tones(), ["fresh", "ask", "sel", "", ""], "ask + fresh на одному піні — лише ask");
  await set({ ask: ["e"], fresh: ["f"], selected: "f" });
  assert.deepEqual(await tones(), ["", "", "", "ask", ""], "кластер з ask-учасником — ask; «поза кадром» лишається папером навіть із fresh і sel");
  await set({ fresh: ["d"], selected: "d" });
  assert.deepEqual(await tones(), ["", "", "", "fresh+sel", ""], "учасник кластера світить увесь кластер");
  await set({ fresh: ["nope"], ask: ["ghost"], selected: "zzz" });
  assert.deepEqual(await tones(), ["", "", "", "", ""], "невідомі id ігноруються");
  await set({ fresh: ["a"], ask: ["b"], selected: "c" });
  await set({});
  assert.deepEqual(await tones(), ["", "", "", "", ""], "{} знімає все");
  await page.close();
});

test("пін агента — силует логотипа (спека пінів 2.1): кінчик хвоста в точці коментаря — у спокої, під курсором, вибраний; командний — кутом, як був; DOM-режим на телефоні — так само", async () => {
  const MARKED = [{ id: "local", label: "L", mark: "agent" }, { id: "project", label: "P" }];
  const geo = (page, sel) => page.evaluate(`[...${SH}.querySelectorAll('${sel}')].map((p) => { const b = p.getBoundingClientRect();
    return { lg: p.classList.contains('lg'), x: b.x, y: b.y, w: b.width, h: b.height, text: p.textContent }; })`);
  const tip = (b) => ({ x: Math.round((b.x + (b.lg ? b.h * LOGO_TIP_X / 283 : 0)) * 10) / 10, y: Math.round((b.y + b.h) * 10) / 10 });
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  await page.setContent(PAGE);
  await page.addScriptTag({ content: BUNDLE });
  await page.evaluate((audiences) => {
    const mk = (id, n, aud) => ({ id, author: "Т", text: id, status: "open", fp: { tag: "p" }, meta: { seq: n, iteration: "2", version: "2" }, ts: "03.12.2026 10:00", _aud: aud });
    const mem = [mk("a", 1, "local"), mk("b", 12, "local"), mk("c", 3, "project")];
    const anchors = { place: () => [{ key: "a", ids: ["a"], x: 100, y: 100, vis: true }, { key: "b", ids: ["b"], x: 200, y: 100, vis: true },
      { key: "c", ids: ["c"], x: 300, y: 100, vis: true }], subscribe: (fn) => { window.__replace = fn; }, active: () => true, armed: () => {} };
    window.CommentLayer.init({ projectId: "t", storage: { load: () => mem.slice(), save: () => {} }, version: "2", user: { name: "Т" }, anchors, host: {}, audiences });
  }, MARKED);
  await page.waitForFunction(`${SH}.querySelectorAll('.cp .pin').length === 3`);
  const rest = await geo(page, ".cp .pin");
  assert.deepEqual(rest.map((b) => [b.lg, b.w, b.h, b.text]), [[true, 24, 24, "1"], [true, 30, 24, "12"], [false, 24, 24, "3"]], "агента — силует 24 і 30 (дві цифри), командний — кругла бульбашка");
  assert.deepEqual(rest.map(tip), [{ x: 100, y: 100 }, { x: 200, y: 100 }, { x: 300, y: 100 }], "у спокої точка — кінчик хвоста (агент) і гострий кут (команда)");
  const first = rest[0];
  await page.mouse.move(first.x + first.w / 2, first.y + first.h / 2);
  await page.waitForTimeout(300);   // ховер — transform .16s
  const hov = (await geo(page, ".cp .pin"))[0];
  assert.ok(hov.h > 25.5, `ховер збільшує пін: ${JSON.stringify(hov)}`);
  assert.deepEqual(tip(hov), { x: 100, y: 100 }, "під курсором пін росте довкола кінчика");
  await page.mouse.move(5, 790);
  await page.evaluate(() => window.CommentLayer.setPinState({ selected: "b", ask: ["b"] }));
  await page.waitForFunction(`${SH}.querySelectorAll('.cp .pin')[1].getAnimations({ subtree: true }).length === 0`);   // transform .16s, fill .32s
  const sel = (await geo(page, ".cp .pin"))[1];
  assert.ok(sel.h > 27.5, `вибраний пін більший: ${JSON.stringify(sel)}`);
  assert.deepEqual(tip(sel), { x: 200, y: 100 }, "вибраний — теж довкола кінчика");
  assert.equal(await page.evaluate(`getComputedStyle(${SH}.querySelectorAll('.cp .pin')[1].querySelector('.lgf')).fill`), "rgb(239, 186, 100)", "агент чекає — бурштин");
  /* Пін, що вже стоїть, міняє форму (адресат прийшов пізніше — так буває з новим піном): точка прив'язки інша, і пін стає на
     кінчик одразу, без ковзання transform (інакше .16s їхав би вбік на --tip). Читаємо в тому самому кадрі, що й перемальовка. */
  const flip = await page.evaluate(`(() => { window.CommentLayer.comments.find((c) => c.id === "c")._aud = "local"; window.__replace();
    const p = ${SH}.querySelectorAll('.cp .pin')[2], b = p.getBoundingClientRect();
    return { lg: p.classList.contains('lg'), x: b.x, y: b.y, w: b.width, h: b.height, text: p.textContent,
      moving: p.getAnimations().some((a) => a.transitionProperty === 'transform') }; })()`);
  assert.deepEqual([flip.lg, flip.text, flip.moving], [true, "3", false], `пін змінив форму без руху transform: ${JSON.stringify(flip)}`);
  assert.deepEqual(tip(flip), { x: 300, y: 100 }, "кінчик — у точці одразу після зміни форми");
  await page.close();

  /* Дві цифри на телефоні: вирішений коментар №11 без піна — новий пін отримує 12 (`_nextSeq`), силует 30 × 37.5, кінчик 8.16. */
  const phone = await bootAud({ audiences: MARKED, seed: [{ id: "old", author: "Т", text: "x", status: "resolved", meta: { seq: 11, iteration: "2", version: "2" }, ts: "03.12.2026 10:00" }] });
  await phone.setViewportSize({ width: 600, height: 800 });   // ≤ 640 — пін 30 px
  await phone.evaluate(() => window.CommentLayer.setCommentMode(true));
  await phone.click("#t");
  await phone.waitForFunction(`!!${SH}.querySelector('.compose textarea')`);
  await phone.evaluate(`(() => { ${SH}.querySelector('.compose .caud-b[data-pick="local"]').click();
    ${SH}.querySelector('.compose textarea').value = 'l'; ${SH}.querySelector('.compose .save').click(); })()`);
  await phone.waitForFunction(`${SH}.querySelectorAll('.pin').length === 1`);
  await phone.evaluate(() => window.CommentLayer.setCommentMode(false));
  const [dom] = await geo(phone, ".pin");
  const el = await phone.evaluate(() => { const r = document.getElementById("t").getBoundingClientRect(); return { x: r.left + 10, y: r.top + 10 }; });
  assert.deepEqual([dom.lg, Math.round(dom.w * 10) / 10, dom.h, dom.text], [true, 37.5, 30, "12"], `DOM-пін агента на телефоні, дві цифри: ${JSON.stringify(dom)}`);
  assert.deepEqual(tip(dom), { x: Math.round(el.x * 10) / 10, y: Math.round(el.y * 10) / 10 }, "DOM-режим: кінчик — у куті елемента + 10");
  await phone.close();
});

test("підказка піна (спека пінів 2.7): картка ДС — номер бульбашкою в тоні й формі піна (агент 190 — силует 30), автор, текст; бейджа стану нема", async () => {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  await page.setContent(PAGE);
  await page.addScriptTag({ content: BUNDLE });
  await page.evaluate(() => {
    const mk = (id, n, aud) => ({ id, author: "Автор " + id, text: "Текст " + id, status: "open", fp: { tag: "p" }, meta: { seq: n, iteration: "2", version: "2" }, ts: "04.12.2026 10:00", _aud: aud });
    const mem = [mk("a", 190, "local"), mk("b", 7, "project"), mk("c", 14, "project")];
    const anchors = { place: () => [{ key: "a", ids: ["a"], x: 100, y: 100, vis: true }, { key: "b", ids: ["b"], x: 200, y: 100, vis: true },
      { key: "c", ids: ["c"], x: 300, y: 100, vis: true }], subscribe: () => {}, active: () => true, armed: () => {} };
    window.CommentLayer.init({ projectId: "t", storage: { load: () => mem.slice(), save: () => {} }, version: "2", user: { name: "Т" }, anchors, host: {},
      audiences: [{ id: "local", label: "L", mark: "agent" }, { id: "project", label: "P" }] });
    window.CommentLayer.setPinState({ ask: ["a"], fresh: ["c"] });
  });
  await page.waitForFunction(`${SH}.querySelectorAll('.cp .pin').length === 3`);
  const hover = async (k) => {
    const b = await page.evaluate(`(() => { const r = ${SH}.querySelectorAll('.cp .pin')[${k}].getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
    await page.mouse.move(b.x, b.y);
    await page.waitForFunction(`${SH}.querySelector('.pinpop').classList.contains('show')`);
    const got = await page.evaluate(`(() => { const p = ${SH}.querySelector('.pinpop'), u = p.querySelector('.bub'), s = u && u.querySelector('svg');
      return { bub: u && u.className, n: u && u.textContent, w: u && Math.round(u.getBoundingClientRect().width), svg: s ? s.getAttribute('width') : null,
        who: p.querySelector('.who').textContent, text: p.querySelector('.ppbody').textContent, old: !!p.querySelector('.badge, .seq'),
        bg: getComputedStyle(p).backgroundColor }; })()`);
    await page.mouse.move(5, 790);
    return got;
  };
  const BG = "rgb(34, 34, 34)";
  assert.deepEqual(await hover(0), { bub: "bub lg ask", n: "190", w: 30, svg: "30", who: "Автор a", text: "Текст a", old: false, bg: BG }, "агент чекає: силует 30 під три цифри, бурштин");
  assert.deepEqual(await hover(1), { bub: "bub", n: "7", w: 20, svg: null, who: "Автор b", text: "Текст b", old: false, bg: BG }, "команда, прочитано: кругла, папір");
  const fresh = await hover(2);
  assert.deepEqual([fresh.bub, fresh.n, fresh.svg, fresh.old], ["bub ink", "14", null, false], "команда, нове: кругла, чорнило");
  await page.close();
});

test("setPinState: не-списки у fresh/ask не кидають із публічного API; стан порожній", async () => {
  const page = await bootAud({ withHost: true, seed: [{ id: "a1", author: "Т", text: "x", status: "open", meta: { seq: 1, iteration: "2", version: "2" }, ts: "13.11.2026 10:00" }] });
  const r = await page.evaluate(() => {
    const L = window.CommentLayer;
    try { return [L.setPinState({ fresh: 5, ask: { a1: 1 }, selected: null }), L.setPinState({ fresh: "a1", ask: null })]; } catch (e) { return ["throws", String(e)]; }
  });
  assert.deepEqual(r, [true, true]);
  assert.deepEqual(await page.evaluate(() => [[...window.CommentLayer._pinState.fresh], [...window.CommentLayer._pinState.ask]]), [[], []]);
  await page.close();
});

test("destroy скидає стан пінів: після нього _pinState = null", async () => {
  const page = await bootAud({ withHost: true });
  await page.evaluate(() => window.CommentLayer.setPinState({ fresh: ["a"] }));
  assert.equal(await page.evaluate(() => window.CommentLayer._pinState !== null), true);
  await page.evaluate(() => window.CommentLayer.destroy());
  assert.equal(await page.evaluate(() => window.CommentLayer._pinState), null);
  await page.close();
});
