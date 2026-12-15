// Автомат запису «Хуків» і «Скілів» у `app.js` (A5, спека A3a): справжній код з `app.js` (блок від `const agb = …` і від `agbOf` до кінця `agbAction`) вирізається за маркерами
// й виконується на заглушках (клієнт, тост, DOM), як `comment-pins-wiring.test.mjs`. Маркери не знайдено — тест ПАДАЄ. Тут — послідовності подій; вигляд наживо стереже
// `tests/live/agent-behaviour.test.mjs`.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { DICT, setLang, t } from "../app/i18n.js";
import { hooksPartHTML, skillsPartHTML, skillListHTML, behaviourSig, toggleSkill } from "../app/agent-behaviour-view.js";
import { errorText } from "../app/agent-views.js";

const SRC = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");

function cut(from, to) {
  const i = SRC.indexOf(from);
  assert.ok(i >= 0, `у app.js нема маркера «${from}»`);
  const j = SRC.indexOf(to, i + from.length);
  assert.ok(j > i, `у app.js нема кінця «${to.trim()}» після «${from}»`);
  return SRC.slice(i, j);
}
const DECL = cut("const agb = {", "\n");
const BODY = cut("const agbOf = ", "function agbAction") + cut("function agbAction", "\n}\n") + "\n}\n";
const make = new Function("deps", `const { hooksPartHTML, skillsPartHTML, skillListHTML, behaviourSig, toggleSkill, errorText, connOpen, connState, connSpace, homeNode, agmClient, agmUiDead, toast, attachSegment, document, CSS, t } = deps;
let connSec = 'agent';
${DECL}
${BODY}
return { setSec: (v) => { connSec = v; }, agb, agbView, agbLoad, agbChange, agbFlush, agbSetHooks, agbAction, agbSearch };`);

const tick = () => new Promise((r) => setTimeout(r, 5));
const SKILLS = [{ name: "a", source: "user", desc: "" }, { name: "b", source: "user", desc: "" }];
const D = (hooks, skills) => ({ hooks, skills, found: { hooks: [], plugins: [], skills: SKILLS } });

/** Глухий стенд: запити клієнта чекають на `res`/`rej`, відповіді віддає тест; усе, що торкається DOM, лічиться. */
function setup() {
  setLang("uk");
  const st = { posts: [], gets: [], toasts: [], paints: 0, space: null };         // `st.space`: простір сторінки, коли він розходиться з `connState.spaceId` (`connSpace`)
  const gate = { get: [], post: [] };
  const wait = (list) => new Promise((res, rej) => list.push({ res, rej }));
  const part = () => ({ replaceWith() { st.paints += 1; }, querySelector: () => null });
  const parts = { hooks: part(), skills: part() };
  const box = { innerHTML: "", querySelector: (q) => (q === "[data-agb-skill]" && /data-agb-skill=/.test(box.innerHTML) ? {} : null) };
  const live = { textContent: "" };
  const deps = {
    hooksPartHTML, skillsPartHTML, skillListHTML, behaviourSig, toggleSkill, errorText, t,
    connOpen: () => true, connState: { spaceId: "A" }, connSpace: () => ({ id: st.space ?? deps.connState.spaceId }),
    homeNode: () => ({ querySelector: (q) => (q.startsWith("[data-agb=") ? parts[/"(\w+)"/.exec(q)[1]] : q === "#agb-skills" ? box : q === "#agb-live" ? live : null) }),
    agmClient: { machineGet: (p) => { st.gets.push(p); return wait(gate.get); }, machinePost: (p, b) => { st.posts.push(b); return wait(gate.post); } },
    agmUiDead: (e) => e?.code === "ui-token", toast: (m) => st.toasts.push(m), attachSegment: () => ({ destroy() {} }),
    document: { activeElement: null, createElement: () => ({ set innerHTML(v) {}, firstElementChild: {} }), getElementById: () => null }, CSS: { escape: (x) => x },
  };
  return { g: make(deps), st, gate, deps, box, live };
}
async function boot(hooks = "off", skills = []) {
  const e = setup();
  e.g.agbLoad();
  await tick();
  e.gate.get.shift().res(D(hooks, skills));
  await tick();
  return e;
}
const skillClick = (e, name) => e.g.agbAction("skill", { dataset: { agbSkill: name } });

test("маркери знайдено: блок із app.js справді виконується", () => {
  assert.ok(DECL.startsWith("const agb = {") && BODY.includes("async function agbFlush") && BODY.trimEnd().endsWith("}"));
});

test("клік по скілу не несе «хуки», клік по сегменту не несе «скіли»: застаріла вкладка не вмикає хуки знову (T9-1)", async () => {
  const e = await boot("all", []);                                    // ця вкладка показує «Усі», а на сервері вже «Вимкнені» (інша вкладка)
  skillClick(e, "a");
  await tick();
  assert.deepEqual(e.st.posts, [{ space: "A", skills: ["a"] }]);
  e.gate.post.shift().res({ hooks: "off", skills: ["a"] });
  await tick();
  assert.equal(e.g.agb.data.hooks, "off", "екран береться з відповіді сервера, не зі старого читання");
  e.g.agbSetHooks("all");
  await tick();
  assert.deepEqual(e.st.posts[1], { space: "A", hooks: "all" });
});

test("дві швидкі зміни: перша йде, друга чекає в `want` і йде, щойно прийде відповідь; останній виграє", async () => {
  const e = await boot("off", []);
  skillClick(e, "a");
  await tick();
  skillClick(e, "b");
  await tick();
  assert.equal(e.st.posts.length, 1, "другий запис не стартує, поки перший летить");
  e.gate.post.shift().res({ hooks: "off", skills: ["a"] });
  await tick();
  assert.deepEqual(e.st.posts[1], { space: "A", skills: ["a", "b"] });
  e.gate.post.shift().res({ hooks: "off", skills: ["a", "b"] });
  await tick();
  assert.deepEqual(e.g.agb.data.skills, ["a", "b"]);
  assert.equal(e.g.agb.busy, false);
});

test("«Усі» → «Вимкнені»: другий запис відмовлено й перечитування теж не вдалось — екран лишається на тому, що сервер підтвердив востаннє (T9-2)", async () => {
  const e = await boot("off", []);
  e.g.agbSetHooks("all");
  await tick();
  e.g.agbSetHooks("off");
  await tick();
  e.gate.post.shift().res({ hooks: "all", skills: [] });             // сервер тепер тримає «Усі»
  await tick();
  assert.equal(e.g.agb.data.hooks, "all", "підтверджену відповідь прийнято одразу, ще до відправки наступного запису");
  e.gate.post.shift().rej({ code: "bad-hooks" });                     // другий запис відмовлено
  await tick();
  e.gate.get.shift().rej(new Error("net"));                          // примусове читання теж не вдалось
  await tick();
  assert.equal(e.g.agb.data.hooks, "all", "екран = те, що знає сервер");
  assert.deepEqual([e.st.toasts.length, e.g.agb.busy, e.g.agb.want], [1, false, null]);
});

test("мертвий токен на записі: клік не лишається в `want`, `busy` знято, сегмент вертається; жодного іншого повідомлення (T9-3)", async () => {
  const e = await boot("off", []);
  e.g.agbSetHooks("all");
  await tick();
  const before = e.st.paints;
  e.gate.post.shift().rej({ code: "ui-token" });
  await tick();
  assert.deepEqual([e.g.agb.busy, e.g.agb.want, e.st.toasts.length], [false, null, 0]);
  assert.ok(e.st.paints > before, "частини перемальовано з того, що знає сервер");
  assert.equal(e.g.agb.data.hooks, "off");
});

test("відповідь запису приходить, коли простір уже змінено: нічого не чіпає нового простору й не шле другого запису", async () => {
  const e = await boot("off", []);
  e.g.agbSetHooks("all");
  await tick();
  e.deps.connState.spaceId = "B";
  e.g.agbLoad();
  await tick();
  e.gate.post.shift().res({ hooks: "all", skills: [] });
  await tick();
  assert.deepEqual([e.g.agb.space, e.g.agb.data, e.g.agb.busy, e.g.agb.want, e.st.posts.length], ["B", null, false, null, 1]);
});

test("читання летить, а запис відповідає: застаріла відповідь читання не скасовує запису; після запису є нове читання", async () => {
  const e = await boot("off", []);
  e.g.agbLoad();
  await tick();                                                      // друге читання в польоті
  e.g.agbSetHooks("all");
  await tick();
  e.gate.post.shift().res({ hooks: "all", skills: [] });
  await tick();
  e.gate.get.shift().res(D("off", []));                              // старе читання відповідає пізно зі старим значенням
  await tick();
  assert.equal(e.g.agb.data.hooks, "all");
  e.gate.get.shift()?.res(D("all", []));
  await tick();
  assert.equal(e.g.agb.data.hooks, "all");
});

test("клік до першої відповіді нічого не робить", async () => {
  const e = setup();
  e.g.agbLoad();
  await tick();
  e.g.agbSetHooks("all");
  skillClick(e, "a");
  assert.equal(e.st.posts.length, 0);
});

test("пошук без збігу озвучується в сталій області, збіг її чистить", async () => {
  const e = await boot("off", []);
  e.g.agbSearch("zzz", false);
  assert.equal(e.live.textContent, DICT.uk.filterNone);
  e.g.agbSearch("a", false);
  assert.equal(e.live.textContent, "");
  e.g.agbSearch("", false);
  assert.equal(e.live.textContent, "");
});

test("розділ ніколи не показує й не змінює вибір іншого простору: сторінка вже в B, а `agb` ще з A (F-1)", async () => {
  const e = await boot("all", ["a"]);
  assert.equal(e.g.agbView().data.hooks, "all", "той самий простір при повторному вході: дані одразу, без блимання");
  e.st.space = "B";                                                  // перший малюнок нового входу: сторінка вже знає B, а читання B ще не було
  assert.deepEqual(e.g.agbView(), { data: null, failed: false, q: "" }, "чужого вибору під іменем B нема: рядок «Читаю…»");
  e.g.agbSetHooks("off");
  skillClick(e, "b");
  e.g.agbSearch("zzz", false);
  assert.deepEqual([e.st.posts.length, e.g.agb.want, e.g.agb.q, e.live.textContent], [0, null, "", ""], "клік і пошук у цьому вікні нічого не пишуть");
  e.deps.connState.spaceId = "B";
  e.g.agbLoad();
  await tick();
  e.gate.get.shift().res(D("off", ["b"]));
  await tick();
  assert.deepEqual([e.g.agbView().data.hooks, e.g.agbView().data.skills], ["off", ["b"]], "після читання B — вибір B");
  e.g.agbSetHooks("all");
  await tick();
  assert.deepEqual(e.st.posts, [{ space: "B", hooks: "all" }]);
});
