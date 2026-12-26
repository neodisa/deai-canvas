/**
 * Правка власних завдань агента в панелі «Агент» (✎, подвійний клік на тексті, F2): пін агента і проста нотатка флоу.
 * Справжній сервер, Chromium (`_flow-fixture.mjs`). Мапа «перевірка → запобіжник»:
 *   1 ✎ на піні → поле → ⌘/Ctrl+Enter: текст піна змінився в шарі коментарів — `cmtHandlers.edit` (`pinEdit`), `fe-text` у `routePanelEvent`.
 *   2 ✎ на нотатці флоу → ⌘/Ctrl+Enter: текст у журналі на сервері — `ctl.setText`, дозвіл `text` у `validate_owner_write`.
 *   3 Esc скасовує: тексту не змінено, панель лишається відкритою — `bindAgentPanel` (клавіші поля).
 *   4 подвійний клік по тексту відкриває поле (рідний `dblclick` не потрібен).
 *   5 F2 на картці відкриває поле й не доходить до оболонки («перейменувати задачу»).
 *   6 агент узяв нотатку до «Зберегти» → тост `agErrTaken`, поле й чернетка лишаються, журнал не змінено — `reopenEdit`, `setTextOp`.
 *   7 літери-гарячі клавіші (`c`, `g`) у полі друкуються й нічого не перемикають.
 *   8 ✎ нема на взятій нотатці, на закритому піні й на службових нотатках.
 */
import assert from "node:assert/strict";
import test from "node:test";

import { openFlow, post, put, readJson, readLocalComments, resetComments, setupFlowFixture, settleFlow, teardownFlowFixture } from "./_flow-fixture.mjs";

const FLOW = { version: 3, flows: [{ id: "f", title: "Новини", nodes: [
  { id: "s", kind: "start", pos: { col: 0, row: 0 } }, { id: "a", page: "holovna", pos: { col: 1, row: 0 } },
  { id: "b", page: "poshuk", pos: { col: 2, row: 0 } }, { id: "e", kind: "end", pos: { col: 3, row: 0 } }],
  edges: [{ from: "s", to: "a" }, { from: "a", to: "b", label: "Пошук" }, { from: "b", to: "e" }], path: ["s", "a", "b", "e"] }] };
const PILL = '#hud [data-act="agent"]';
const SEED = (text = "Підписка") => ({ page: "holovna", target: "[data-testid=subscribe]", text });
const NOTE = (id, n, patch = {}) => ({ id, n, kind: "note", flow: "f", target: { flow: "f" }, text: "Перевірити заголовок", why: "", status: "new", replies: [], by: "owner", at: "2026-11-28T10:00:00Z", prev: null, ...patch });
const putEdits = (edits) => put("it1", "flow-edits.json", { version: 1, edits });
const until = async (fn, ms = 8000) => {
  const t0 = Date.now();
  for (;;) {
    let v; try { v = fn(); } catch { v = null; }
    if (v) return v;
    if (Date.now() - t0 > ms) throw new Error("не дочекались умови");
    await new Promise((r) => setTimeout(r, 100));
  }
};
const lastToast = (page) => page.evaluate(() => window.__dcLastToast());
const key = (k) => `#agent-panel .ag-it[data-key="${k}"]`;
const pen = (k) => `${key(k)} [data-edit]`;
const field = (k) => `${key(k)} .ag-edit`;
/* Крок 6: пілюля у «Флоу» відкриває агента там, де його лишили (як у «Макеті»); тут потрібна панель. */
const openPanel = async (page) => { await page.evaluate(() => localStorage.setItem("dc-agent-place", "panel")); await page.click(PILL); await page.waitForSelector("#agent-panel:not([hidden])"); };
/** Дії картки видно лише при наведенні (`.ag-act{display:none}`): наводимо й тиснемо справжнім кліком. */
const clickPen = async (page, k) => { await page.hover(key(k)); await page.click(pen(k)); await page.waitForSelector(field(k)); };
async function open({ note = true, seed = true } = {}) {
  resetComments();
  putEdits(note ? [NOTE("fe_note01", 1)] : []);
  const page = await openFlow(FLOW, { seed: seed ? [SEED()] : null });
  await settleFlow(page);
  await openPanel(page);
  const pinId = seed ? readLocalComments(page)[0].id : null;
  if (note) await page.waitForSelector(key("flow:fe_note01"));
  return { page, pinId };
}

test.before(async () => { await setupFlowFixture({ portBase: 57700 }); });
test.after(async () => { await teardownFlowFixture(); });

test("1: ✎ на піні → поле з поточним текстом → Ctrl+Enter: текст піна змінився; поле закрите, фокус на картці", async () => {
  const { page, pinId } = await open({ note: false });
  try {
    const k = `pin:${pinId}`;
    await clickPen(page, k);
    assert.equal(await page.locator(field(k)).inputValue(), "Підписка");
    assert.equal(await page.evaluate(() => document.activeElement.matches(".ag-edit")), true, "фокус у полі");
    await page.fill(field(k), "Підписка — кнопка завелика");
    await page.keyboard.press("Control+Enter");
    await until(() => readLocalComments(page).find((c) => c.id === pinId)?.text === "Підписка — кнопка завелика");
    await page.waitForSelector(field(k), { state: "detached" });
    assert.match(await page.locator(key(k)).innerText(), /кнопка завелика/);
    assert.equal(await page.evaluate(() => document.activeElement?.closest(".ag-it")?.dataset.key), k, "фокус повернувся на картку");   // крок 6: у «Флоу» перелік карток, фокус — на заголовку
    assert.deepEqual(page.__errors, []);
  } finally { await page.close(); }
});

test("2: ✎ на нотатці флоу → Ctrl+Enter: текст у журналі на сервері, обрізаний; кнопка «Зберегти» теж пише", async () => {
  const { page } = await open({ seed: false });
  try {
    const k = "flow:fe_note01";
    await clickPen(page, k);
    assert.equal(await page.locator(field(k)).inputValue(), "Перевірити заголовок");
    await page.fill(field(k), "  Перевірити заголовок і підзаголовок  ");
    await page.keyboard.press("Control+Enter");
    await until(() => readJson("it1", "flow-edits.json").edits[0].text === "Перевірити заголовок і підзаголовок");
    await page.waitForSelector(field(k), { state: "detached" });
    await clickPen(page, k);
    await page.fill(field(k), "Ще раз");
    await page.click(`${key(k)} [data-edit-save]`);
    await until(() => readJson("it1", "flow-edits.json").edits[0].text === "Ще раз");
    assert.deepEqual(page.__errors, []);
  } finally { await page.close(); }
});

test("3: Esc скасовує — текст не змінено, панель «Агент» лишається; порожній текст не зберігається; без змін — просто закриває", async () => {
  const { page, pinId } = await open();
  try {
    const k = "flow:fe_note01";
    await clickPen(page, k);
    await page.fill(field(k), "Не зберігати");
    await page.keyboard.press("Escape");
    await page.waitForSelector(field(k), { state: "detached" });
    assert.equal(readJson("it1", "flow-edits.json").edits[0].text, "Перевірити заголовок");
    assert.equal(await page.evaluate(() => !document.getElementById("agent-panel").hidden), true, "Esc у полі не закриває панель");
    assert.match(await page.locator(key(k)).innerText(), /Перевірити заголовок/);
    await clickPen(page, k);
    await page.fill(field(k), "   ");
    await page.keyboard.press("Control+Enter");
    assert.equal(await page.locator(field(k)).count(), 1, "порожнє — поле лишається");
    await page.fill(field(k), "Перевірити заголовок");
    await page.keyboard.press("Control+Enter");
    await page.waitForSelector(field(k), { state: "detached" });
    assert.equal(readJson("it1", "flow-edits.json").edits[0].text, "Перевірити заголовок");
    const pk = `pin:${pinId}`;
    await clickPen(page, pk);
    await page.fill(field(pk), "Інше");
    await page.keyboard.press("Escape");
    await page.waitForSelector(field(pk), { state: "detached" });
    assert.equal(readLocalComments(page).find((c) => c.id === pinId).text, "Підписка");
    assert.deepEqual(page.__errors, []);
  } finally { await page.close(); }
});

test("4: подвійний клік по тексту картки відкриває поле — і на піні, і на нотатці; одинарний клік лише розгортає", async () => {
  const { page, pinId } = await open();
  try {
    for (const k of [`pin:${pinId}`, "flow:fe_note01"]) {
      await page.click(`${key(k)} .ag-t`);
      await page.waitForSelector(`${key(k)}.on`);
      assert.equal(await page.locator(field(k)).count(), 0, "один клік поле не відкриває");
      await page.locator(`${key(k)} .ag-t`).dblclick();
      await page.waitForSelector(field(k));
      assert.equal(await page.evaluate(() => document.activeElement.matches(".ag-edit")), true);
      await page.keyboard.press("Escape");
      await page.waitForSelector(field(k), { state: "detached" });
    }
    assert.deepEqual(page.__errors, []);
  } finally { await page.close(); }
});

test("5: F2 на сфокусованій картці відкриває поле й не запускає «перейменувати задачу»", async () => {
  const { page } = await open({ seed: false });
  try {
    const k = "flow:fe_note01";
    await page.locator(`${key(k)} .ag-t`).focus();   // крок 6: картка переліку фокусується заголовком
    await page.keyboard.press("F2");
    await page.waitForSelector(field(k));
    assert.equal(await page.locator(".cv-ask").count(), 0, "оболонка F2 не бачила: вікно перейменування задачі не відкрилось");
    assert.equal(await page.evaluate(() => document.activeElement.matches(".ag-edit")), true);
    assert.deepEqual(page.__errors, []);
  } finally { await page.close(); }
});

test("6: агент узяв нотатку до «Зберегти» → тост agErrTaken, поле й чернетка лишаються, журнал не змінено", async () => {
  const { page } = await open({ seed: false });
  try {
    const k = "flow:fe_note01";
    await clickPen(page, k);
    await page.fill(field(k), "Моя нова версія");
    assert.equal((await post("/api/flow-edit-reply", { it: "it1", id: "fe_note01", status: "working", text: "Беру" })).ok, true);
    await page.keyboard.press("Control+Enter");
    await page.waitForFunction(() => window.__dcLastToast() === "agErrTaken");
    await page.waitForSelector(field(k));
    assert.equal(await page.locator(field(k)).inputValue(), "Моя нова версія", "чернетка не втрачена");
    assert.equal(readJson("it1", "flow-edits.json").edits[0].text, "Перевірити заголовок");
    assert.equal(await page.evaluate(() => document.activeElement.matches(".ag-edit")), true, "фокус повернувся в поле");
    await page.keyboard.press("Escape");
    await page.waitForSelector(field(k), { state: "detached" });
    assert.equal(await page.locator(pen(k)).count(), 0, "після скасування ✎ на взятій нотатці нема");
    assert.deepEqual(page.__errors, []);
  } finally { await page.close(); }
});

test("7: літери-гарячі клавіші (c, g) у полі друкуються й нічого не перемикають", async () => {
  const { page } = await open({ seed: false });
  try {
    const k = "flow:fe_note01";
    await clickPen(page, k);
    await page.fill(field(k), "");
    await page.keyboard.type("cg ch");
    assert.equal(await page.locator(field(k)).inputValue(), "cg ch");
    assert.equal(await page.evaluate(() => document.activeElement.matches(".ag-edit")), true, "фокус не пішов");
    assert.equal(await page.evaluate(() => !document.getElementById("agent-panel").hidden), true);
    await page.keyboard.press("Escape");
    assert.deepEqual(page.__errors, []);
  } finally { await page.close(); }
});

test("8: ✎ нема на взятій нотатці, закритому піні й службовій нотатці; є на власній простій", async () => {
  resetComments();
  putEdits([NOTE("fe_note01", 1), NOTE("fe_note02", 2, { status: "working" }), NOTE("fe_note03", 3, { replies: [{ id: "fr_ag0001", author: "AI", text: "?", ts: "t", agent: true }] }),
    NOTE("fe_note04", 4, { target: { flow: "f", check: { code: "dead-end", ref: "a" } } })]);
  const page = await openFlow(FLOW, { seed: [SEED("Закритий")] });
  try {
    await settleFlow(page);
    const pinId = readLocalComments(page)[0].id;
    await openPanel(page);
    await page.waitForSelector(key("flow:fe_note01"));
    const has = (k) => page.locator(pen(k)).count();
    assert.equal(await has("flow:fe_note01"), 1);
    for (const k of ["flow:fe_note02", "flow:fe_note03", "flow:fe_note04"]) { assert.equal(await page.locator(key(k)).count(), 1, k); assert.equal(await has(k), 0, k); }
    assert.equal(await has(`pin:${pinId}`), 1, "відкритий пін");
    await page.hover(key(`pin:${pinId}`));
    await page.click(`${key(`pin:${pinId}`)} [data-close]`);
    await page.click('#agent-panel [data-ag="fold-done"]');
    await page.waitForSelector(`${key(`pin:${pinId}`)}`);
    assert.equal(await has(`pin:${pinId}`), 0, "закритий пін");
    assert.deepEqual(page.__errors, []);
  } finally { await page.close(); }
});
