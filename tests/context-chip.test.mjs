import test from "node:test";
import assert from "node:assert/strict";
import { chipHTML, chipPopHTML, chipRows, chipWarns, createContextChip, CHIP_MIN_MS } from "../app/context-chip.js";
import { setLang } from "../app/i18n.js";

const DATA = {
  ok: true, has: true, way: "inside", pending: false, instructions: true, tokens: 7800, cut: { folders: 0, skills: 0 }, sent: null,
  folders: [{ name: "united-web", state: "ok", claudeMd: true, skills: 4 }],
  skills: [{ name: "go", found: true }], pipeline: { name: "go", found: true },
};
const data = (over) => ({ ...DATA, ...over });
const names = (d) => chipRows(d).map((r) => [r.state, r.name, r.note]);

test("без контексту — ні чипа, ні поповера", () => {
  for (const d of [null, { ok: true, has: false }]) assert.equal(chipHTML(d, "p") + chipPopHTML(d), "");
});

test("усе на місці: чип ДС з назвою й зеленою крапкою, рядки називають, що є", () => {
  setLang("uk");
  assert.equal(chipWarns(DATA), false);
  const chip = chipHTML(DATA, "p");
  assert.match(chip, /^<button class="ds-chip ag-ctx" type="button" data-agm-act="context" popovertarget="p" aria-haspopup="dialog" aria-label="Контекст простору">/);
  assert.match(chip, /<span class="ds-chip__label">Контекст<\/span><span class="ag-ctx__dot" data-tone="ok" aria-hidden="true"><\/span><\/button>$/);
  assert.deepEqual(names(DATA), [["ok", "Інструкції", "AGENTS.md"], ["ok", "united-web", "CLAUDE.md · 4 скіли"], ["ok", "Пайплайн", "go"], ["ok", "Скіли", "1 з 1"]]);
  const pop = chipPopHTML(DATA);
  assert.match(pop, /≈ 7,8 тис\. токенів/);
  assert.match(pop, /<button type="button" class="ds-btn[^"]*"[^>]*data-ctx-set/);
  assert.doesNotMatch(pop, /ag-ctxpop__l--top/, "стану передачі нема — верхньої групи нема");
});

test("кожна причина жовтіти: тека, скіл, пайплайн, інструкції, обріз, ще не почуте", () => {
  setLang("uk");
  for (const [over, name, note] of [
    [{ folders: [{ name: "old", state: "missing", claudeMd: false, skills: 0 }] }, "old", "теки нема"],
    [{ folders: [{ name: "slow", state: "timeout", claudeMd: true, skills: 1 }] }, "slow", "не відповідає"],
    [{ folders: [{ name: "lnk", state: "moved", claudeMd: false, skills: 0 }] }, "lnk", "веде в інше місце"],
    [{ folders: [{ name: "sys", state: "path-system", claudeMd: false, skills: 0 }] }, "sys", "не передається"],
    [{ skills: [{ name: "a", found: true }, { name: "b", found: false }] }, "Скіли", "1 з 2"],
    [{ pipeline: { name: "go", found: false } }, "Пайплайн", "не знайдено"],
    [{ cut: { folders: 2, skills: 1 } }, "Не вмістилось", "2 теки, 1 скіл"],
    [{ pending: true }, "Зміниться з наступного ходу", ""],
  ]) {
    const d = data(over);
    assert.equal(chipWarns(d), true, name);
    assert.deepEqual(chipRows(d).filter((r) => r.state === "warn").map((r) => [r.name, r.note]), [[name, note]]);
    assert.match(chipHTML(d, "p"), /data-tone="warn"/);
    assert.match(chipHTML(d, "p"), /aria-label="Контекст простору: потрібна увага"/);
    assert.match(chipPopHTML(d), /class="ag-ctxrow" data-state="warn"/);
  }
});

test("«невідомо зараз» — не «нема»: ні жовтого, ні числа знайдених", () => {
  setLang("uk");
  const d = data({ skills: [{ name: "a", found: true }, { name: "b", found: null }], pipeline: { name: "go", found: null } });
  assert.equal(chipWarns(d), false);
  assert.deepEqual(names(d).slice(2), [["unknown", "Пайплайн", "go · не перевірено"], ["unknown", "Скіли", "не перевірено"]]);
  assert.deepEqual(names(data({ instructions: "unknown" }))[0], ["unknown", "Інструкції", "не перевірено"]);
  assert.equal(chipWarns(data({ instructions: "unknown" })), false, "дизайнерові нема чого лагодити");
  const mixed = data({ skills: [{ name: "a", found: true }, { name: "b", found: null }, { name: "c", found: false }] });
  assert.deepEqual(names(mixed).at(-1), ["warn", "Скіли", "1 з 3"], "відсутній є — рядок жовтий, лічаться лише знайдені");
});

test("інструкцій нема — рядка нема; тека без CLAUDE.md і скілів — без нотатки; однакові назви тек — два рядки", () => {
  setLang("uk");
  const bare = { name: "web", state: "ok", claudeMd: false, skills: 0 };
  const d = data({ instructions: false, folders: [bare, bare], skills: [], pipeline: null });
  assert.deepEqual(names(d), [["ok", "web", ""], ["ok", "web", ""]]);
});

test("«не прочитався» — окремо від «нема»: чип жовтий, рядок один, токенів нема, вихід є", () => {
  setLang("uk");
  const d = { ok: true, has: true, unread: true, way: "outside", pending: false };
  assert.deepEqual(names(d), [["warn", "Контекст не прочитався", ""]]);
  assert.match(chipHTML(d, "p"), /data-tone="warn"/);
  assert.doesNotMatch(chipPopHTML(d), /токен/);
  assert.match(chipPopHTML(d), /data-ctx-set/);
});

const AT = new Date(2026, 11, 22, 14, 2).getTime() / 1000;

test("«Зовні»: передано, не передано, змінено після старту — окремою групою зверху; жовте лише те, де дизайнерові є що робити", () => {
  setLang("uk");
  const own = (sent) => data({ way: "outside", sent });
  assert.deepEqual(names(own(null))[0], ["idle", "Не передано", ""]);
  assert.equal(chipWarns(own(null)), false, "сесії від зміни контексту просто не було");
  assert.deepEqual(names(own({ at: 5, changed: true }))[0], ["warn", "Змінено після старту", ""]);
  assert.deepEqual(chipRows(own({ at: AT, changed: false }), { now: AT * 1000 + 3600000 })[0], { state: "ok", name: "Передано", note: "сесії о 14:02", top: true });
  assert.equal(chipRows(own({ at: AT, changed: false }), { now: new Date(2026, 11, 23, 9).getTime() })[0].note, "сесії 22.12", "не сьогодні — дата замість часу");
  assert.equal(chipRows(own({ at: AT, changed: false }), { now: new Date(2027, 11, 22, 14, 3).getTime() })[0].note, "сесії 22.12", "той самий день іншого року — не сьогодні");
  setLang("en");
  assert.equal(chipRows(own({ at: AT, changed: false }), { now: AT * 1000 })[0].note, "to the session at 14:02");
  assert.equal(chipRows(own({ at: AT, changed: false }), { now: AT * 1000 + 90000000 })[0].note, "to the session on 22/12");
  setLang("uk");
  assert.match(chipPopHTML(own(null)), /<ul class="ag-ctxpop__l ag-ctxpop__l--top"><li[^]*?Не передано[^]*?<\/ul><ul class="ag-ctxpop__l">/);
  assert.match(chipPopHTML(own(null)), /data-state="idle"><svg/);
  assert.equal(names(own(null)).at(-1)[2], "1 з 1");
});

test("чужі назви лишаються текстом і мають повний вигляд у підказці; обидві мови мають усі слова", () => {
  const evil = data({ folders: [{ name: '<img src=x>"', state: "ok", claudeMd: false, skills: 0 }], pipeline: { name: "<i>", found: true } });
  for (const lang of ["uk", "en"]) {
    setLang(lang);
    const html = chipPopHTML(evil) + chipHTML(evil, '"><x');
    assert.doesNotMatch(html, /<img|<i>|"><x/);
    assert.match(html, /title="&lt;img src=x&gt;&quot;"/);
    const every = data({ way: "outside", sent: { at: 1, changed: false }, instructions: "unknown", cut: { folders: 1, skills: 1 }, pipeline: { name: "go", found: null } });
    const words = chipPopHTML(every) + chipPopHTML(data({ pending: true })) + chipPopHTML(data({ way: "outside" }))
      + chipPopHTML(data({ way: "outside", sent: { at: 1, changed: true } })) + chipPopHTML({ has: true, unread: true }) + chipHTML(every, "p");
    assert.doesNotMatch(words, />(chip|ctx)[A-Z]\w*</);
  }
  setLang("uk");
});

const later = () => new Promise((r) => setImmediate(r));

test("дані читаються на зміну розмови, способу й ходу, інакше не частіше за раз на кілька секунд", async () => {
  let clock = 0, painted = 0;
  const asked = [];
  let answer = DATA;
  const chip = createContextChip({ read: async (task, chat) => { asked.push([task, chat]); return answer; }, onChange: () => painted++, now: () => clock });
  const scope = { key: "p|t", task: "t", chat: "c1", way: "inside", turn: "idle" };
  await chip.sync(scope);
  await chip.sync(scope);
  assert.deepEqual([asked.length, painted, chip.data.tokens, chip.key], [1, 1, 7800, "p|t"]);
  clock += CHIP_MIN_MS;
  await chip.sync(scope);
  assert.deepEqual([asked.length, painted], [2, 1], "та сама відповідь не перемальовує");
  answer = data({ pending: true });
  await chip.sync({ ...scope, turn: "running" });
  assert.deepEqual([asked.length, painted, chip.data.pending], [3, 2, true]);
  await chip.sync({ ...scope, chat: "c2", turn: "running" });
  assert.deepEqual(asked.at(-1), ["t", "c2"]);
  await chip.sync(null);
  assert.equal(asked.length, 4);
  chip.stale();
  await chip.sync({ ...scope, chat: "c2", turn: "running" });
  assert.equal(asked.length, 5, "відкритий поповер читає заново");
  answer = { ok: true, has: false };
  chip.stale();
  await chip.sync({ ...scope, chat: "c2", turn: "running" });
  assert.equal(chip.data, null, "контекст прибрали — чипа нема");
});

test("інша задача гасить показане одразу, а спізніла й невдала відповіді нічого не міняють", async () => {
  const waits = [];
  let painted = 0;
  const chip = createContextChip({ read: () => new Promise((ok, no) => waits.push({ ok, no })), onChange: () => painted++ });
  const a = { key: "p|a", task: "a", chat: "", way: "inside", turn: "" };
  chip.sync(a);
  waits[0].ok(DATA);
  await later();
  assert.equal(painted, 1);
  chip.sync({ ...a, key: "p|b", task: "b" });
  assert.deepEqual([chip.data, painted], [null, 2]);
  chip.sync({ ...a, key: "p|c", task: "c" });
  waits[1].ok(DATA);
  await later();
  assert.equal(chip.data, null, "відповідь задачі b прийшла, коли на екрані вже c");
  waits[2].ok(DATA);
  await later();
  chip.sync({ ...a, key: "p|c", task: "c", turn: "running" });
  waits[3].no(new Error("x"));
  await later();
  assert.equal(chip.data.tokens, 7800);
});
