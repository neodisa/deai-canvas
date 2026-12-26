/* «Знайти контекст»: розмітка порожнього стану, пошуку, знайденого й «нічого» (D3 T4). */
import assert from "node:assert/strict";
import test from "node:test";

import { setLang } from "../app/i18n.js";
import { PARTS, contextBodyHTML, errorText, findButtonHTML, sumText } from "../app/context-view.js";

test.beforeEach(() => setLang("uk"));

const EMPTY = { ok: true, rev: 0, tokens: 0, settings: "none", cut: { folders: 0, skills: 0 }, limits: { folders: 10, skills: 20 }, folders: [], skills: [], pipeline: null };
const HELD = { ...EMPTY, folders: [{ path: "/w/held", name: "held", short: "~/held", state: "ok", claudeMd: true, skills: 0, tokens: 10 }] };
const R = {
  ok: true, seen: 14, slow: 0,
  folders: [
    { path: "/w/web", name: "web", short: "~/Work/web", claudeMd: true, skills: 4, days: 1, why: "", tick: true, tokens: 3100 },
    { path: "/w/tok", name: "tok", short: "~/Work/tok", claudeMd: true, skills: 0, days: 90, why: "agents", tick: true, tokens: 900 },
    { path: "/w/<b>", name: "<b>", short: "~/Work/<b>", claudeMd: false, skills: 1, days: 21, why: "", tick: false, tokens: 2400 },
  ],
  skills: [
    { name: "dev-pipeline", from: "user", why: { kind: "claude", folder: "web" }, tick: true },
    { name: "api", from: "/w/web", why: { kind: "folder", folder: "web" }, tick: false },
    { name: "pack:design", from: "plugin:pack", why: { kind: "agents", folder: "" }, tick: false },
  ],
  pipeline: { name: "dev-pipeline", from: "user" },
};
const done = (o = {}) => ({ state: "done", r: R, sel: new Set(["f:0", "f:1", "s:0"]), busy: false, refused: {}, ...o });
const view = (o = {}) => ({ data: EMPTY, ins: { readonly: null, path: "/p/AGENTS.md" }, draft: "", notesState: "", saveErr: null, adding: { open: false }, picker: { open: false, q: "" }, err: null, find: null, ...o });
const text = (h) => h.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");
const main = (find, data = EMPTY) => PARTS.main(view({ data, find }));
const buttons = (h) => [...h.matchAll(/<button[^>]*data-th="ctx" data-v="([\w-]+)"/g)].map((m) => m[1]);

test("порожній розділ: «Знайти контекст» головна, поруч «Додати теку»", () => {
  const h = main(null);
  assert.deepEqual(buttons(h), ["find", "folder-open"]);
  assert.match(h, /ctl ctl--pri" data-th="ctx" data-v="find"/);
  assert.match(text(h), /Теки й скіли .*Знайти автоматично Теки, з якими ви працювали в Claude Code, їхні CLAUDE\.md і скіли/);
});

test("у голові «Знайти контекст» є лише в непорожнього контексту й не під час пошуку", () => {
  assert.match(findButtonHTML(view({ data: HELD })), /data-v="find"/);
  assert.doesNotMatch(findButtonHTML(view()), /data-v="find"/);
  assert.doesNotMatch(findButtonHTML(view({ data: HELD, find: { state: "searching" } })), /data-v="find"/);
  assert.doesNotMatch(findButtonHTML(view({ data: null })), /data-v="find"/);
});

test("пошук: стан сказано, «Скасувати», рядки-заглушки сховані від зчитувача, лічильника нема", () => {
  const h = main({ state: "searching" });
  assert.deepEqual(buttons(h), ["find-cancel"]);
  assert.match(h, /Шукаю контекст/);
  assert.match(contextBodyHTML(view({ find: { state: "searching" } })), /<span class="ctx-live" role="status" data-ctx="said">Шукаю контекст<\/span><div data-ctx="main">/);
  assert.equal((h.match(/ctx-skel" aria-hidden="true"/g) || []).length, 3);
  assert.match(h, /aria-busy="true"/);
  assert.doesNotMatch(text(h), /переглянуто/);
});

test("знайдено: група з назвою, позначки, причини, вага, кнопка з числом", () => {
  const h = main(done());
  assert.match(h, /role="group" aria-labelledby="ctx-found-h"/);
  assert.match(text(h), /Знайдено 3 теки · 3 скіли/);
  assert.match(text(h), /web ~\/Work\/web · CLAUDE\.md · 4 скіли вчора в Claude Code ≈ 3,1 тис\./);
  assert.match(text(h), /tok ~\/Work\/tok · CLAUDE\.md згадано в AGENTS\.md ≈ 0,9 тис\./);
  assert.match(text(h), /3 тижні тому/);
  assert.match(text(h), /dev-pipeline пайплайн Мої згадано в web\/CLAUDE\.md/);
  assert.match(text(h), /api web з теки web/);
  assert.match(text(h), /pack:design Плагін згадано в AGENTS\.md/);
  assert.match(text(h), /Додати вибране · 3/);
  assert.equal((h.match(/type="checkbox"[^>]* checked/g) || []).length, 3);
  assert.equal((h.match(/type="checkbox"/g) || []).length, 6);
  assert.match(h, /aria-describedby="ctx-f0-why ctx-f0-w"/);
  assert.doesNotMatch(h, /<b>/, "назви з диска екрануються");
  assert.match(h, /role="status" data-ctx="sum"/);
  assert.equal(sumText(view({ find: done() })), "+ ≈ 4,0 тис. токенів");
  assert.equal(sumText(view({ find: done({ sel: new Set() }) })), "");
});

test("сьогодні, вчора, тижні, місяці; без дати — без напису; англійською теж", () => {
  const row = (days) => text(main(done({ r: { ...R, folders: [{ ...R.folders[0], days }], skills: [] } })));
  assert.match(row(0), /сьогодні в Claude Code/);
  assert.match(row(3), /3 дні тому/);
  assert.match(row(65), /2 місяці тому/);
  assert.doesNotMatch(row(null), /тому|Claude Code ≈/);
  setLang("en");
  assert.match(row(1), /yesterday in Claude Code/);
  assert.match(row(21), /3 weeks ago/);
});

test("місць нема — невідмічене вимкнене, і скільки з десяти зайнято видно до натискання", () => {
  const nine = { ...EMPTY, folders: Array.from({ length: 9 }, (_, i) => ({ ...HELD.folders[0], path: `/w/h${i}` })) };
  const h = main(done({ sel: new Set(["f:0"]) }), nine);
  assert.match(h, /id="ctx-f1"[^>]* disabled/);
  assert.doesNotMatch(h, /id="ctx-f0"[^>]* disabled/);
  assert.doesNotMatch(h, /id="ctx-s1"[^>]* disabled/, "його тека вже відмічена");
  assert.match(text(h), /10 \/ 10/);
  const ten = { ...nine, folders: [...nine.folders, HELD.folders[0]] };
  const full = main(done({ sel: new Set() }), ten);
  assert.match(full, /id="ctx-s1"[^>]* disabled/, "скіл теки, для якої нема місця");
  assert.doesNotMatch(full, /id="ctx-s0"[^>]* disabled/);
});

test("відмовлений рядок названий причиною; «нічого не додано» сказано", () => {
  const h = main(done({ refused: { "f:0": "path-missing" }, sel: new Set(["f:1"]) }));
  assert.match(text(h), /· 4 скіли Теки нема/);
  assert.match(h, /role="alert"[^]*Нічого не додано: перевірте позначені рядки/);
});

test("нічого не знайдено: порожній контекст і непорожній кажуть різне; кнопки", () => {
  const none = { ...R, folders: [], skills: [] };
  const empty = main(done({ r: none, sel: new Set() }));
  assert.match(text(empty), /Тек із CLAUDE\.md чи скілами не знайдено переглянуто 14 тек/);
  assert.deepEqual(buttons(empty), ["folder-open", "pick-open", "find"]);
  const held = main(done({ r: { ...none, seen: 1, slow: 2 }, sel: new Set() }), HELD);
  assert.match(text(held), /Нових тек із CLAUDE\.md чи скілами не знайдено переглянуто 1 теку · Не всі теки відповіли: 2/);
  assert.deepEqual(buttons(held), ["find-cancel", "find"]);
});

test("пошук не вдався: причина, «Повторити», «Скасувати»", () => {
  const h = main({ state: "failed" });
  assert.match(text(h), /Не вдалося прочитати/);
  assert.deepEqual(buttons(h), ["find", "find-cancel"]);
});

test("кнопка «Додати вибране» вимкнена без позначок; поки додаємо — лише `aria-disabled`, фокус вона тримає", () => {
  assert.match(PARTS.addbtn(view({ find: done({ sel: new Set() }) })), / disabled/);
  assert.match(PARTS.addbtn(view({ find: done({ busy: true }) })), / aria-disabled="true"/);
  assert.doesNotMatch(PARTS.addbtn(view({ find: done({ busy: true }) })), / disabled/);
  assert.doesNotMatch(PARTS.addbtn(view({ find: done() })), /disabled/);
  assert.match(contextBodyHTML(view({ find: done() })), /data-ctx="rows"/);
});

const CODES = ["path-missing", "path-not-absolute", "path-not-dir", "path-unreadable", "path-timeout", "path-bad-chars", "path-too-broad",
  "path-system", "path-in-space", "space-in-path", "bad-skill"];

test("кожна відмова рядка має свої слова обома мовами; відмовлений рядок не зникає з переліку", () => {
  for (const lang of ["uk", "en"]) {
    setLang(lang);
    const unknown = errorText("?");
    const words = CODES.map((code) => errorText(code, 10));
    assert.ok(words.every((w) => w && w !== unknown && !w.includes("path-")), lang);
    for (const code of CODES) {
      const h = main(done({ refused: { "f:0": code }, sel: new Set(["f:1"]) }));
      assert.equal((h.match(/type="checkbox"/g) || []).length, 6, code);
      assert.ok(text(h).includes(errorText(code, 10)), code);
    }
  }
});

test("поки додаємо: кнопка це каже, «Скасувати» й позначки вимкнені", () => {
  const h = main(done({ busy: true }));
  assert.match(text(h), /Додаю…/);
  assert.doesNotMatch(text(h), /Додати вибране/);
  assert.match(h, /data-v="find-cancel" disabled/);
  assert.equal((h.match(/type="checkbox"[^>]* disabled/g) || []).length, 6);
  setLang("en");
  assert.match(text(main(done({ busy: true }))), /Adding…/);
});

test("довгий шлях обрізається сам, а «CLAUDE.md» і число скілів — ніколи", () => {
  const h = main(done());
  assert.match(h, /<span class="ctx-short" title="\/w\/web">~\/Work\/web<\/span><span class="ctx-rest"> · CLAUDE\.md · 4 скіли<\/span>/);
});

test("мовчазні теки — один тихий рядок без жовтого", () => {
  const h = main(done({ r: { ...R, slow: 3 } }));
  assert.equal((text(h).match(/Не всі теки відповіли: 3/g) || []).length, 1);
  assert.match(h, /<span class="set-row-s">Не всі теки відповіли: 3<\/span>/);
  assert.doesNotMatch(h, /warn|class="note"/);
});

test("рядок цілком — ціль для миші; назва позначки — імʼя й шлях, причина й вага — опис", () => {
  const h = main(done());
  assert.equal((h.match(/class="set-row ctx-found" data-th="ctx" data-v="row" data-id="[fs]:\d"/g) || []).length, 6);
  assert.match(h, /id="ctx-f0"[^>]* aria-labelledby="ctx-f0-n ctx-f0-s" aria-describedby="ctx-f0-why ctx-f0-w"/);
  assert.match(h, /<span class="set-row-t" id="ctx-f0-n">web<\/span><span class="set-row-s ctx-sub" id="ctx-f0-s">/);
  assert.match(h, /id="ctx-f0-why">вчора в Claude Code<\/span><span class="ctx-tk" id="ctx-f0-w">≈ 3,1 тис\./);
  assert.doesNotMatch(h, /<label class="set-row-l"/);
  const bad = main(done({ refused: { "f:0": "path-missing" }, sel: new Set() }));
  assert.match(bad, /id="ctx-f0"[^>]* aria-describedby="ctx-f0-e ctx-f0-why ctx-f0-w"/);
  assert.match(bad, /<span class="ctx-err" id="ctx-f0-e">Теки нема/);
});

test("рядок без вільного місця не кличе натиснути: вимкнена позначка й тихий курсор", () => {
  const ten = { ...EMPTY, folders: Array.from({ length: 10 }, (_, i) => ({ ...HELD.folders[0], path: `/w/h${i}` })) };
  const h = main(done({ sel: new Set() }), ten);
  assert.match(h, /class="set-row ctx-found ctx-found--off" data-th="ctx" data-v="row" data-id="f:0"/);
  assert.match(h, /class="set-row ctx-found" data-th="ctx" data-v="row" data-id="s:0"/);
});

test("число на межі стоїть у назві групи, і рядки без місця описані ним", () => {
  const ten = { ...EMPTY, folders: Array.from({ length: 10 }, (_, i) => ({ ...HELD.folders[0], path: `/w/h${i}` })) };
  const h = main(done({ sel: new Set() }), ten);
  assert.match(h, /<h3 class="ctx-grp"><span>Теки<\/span><span class="ctx-tk" id="ctx-max-f">10 \/ 10<\/span><\/h3>/);
  assert.match(h, /<h3 class="ctx-grp"><span>Скіли<\/span><\/h3>/);
  assert.match(h, /id="ctx-f0"[^>]* aria-describedby="ctx-f0-why ctx-f0-w ctx-max-f"/);
  assert.match(h, /id="ctx-s1"[^>]* aria-describedby="[^"]* ctx-max-f"/, "скіл теки, для якої нема місця, — про теки");
  assert.doesNotMatch(h, /id="ctx-s0"[^>]* aria-describedby="[^"]*ctx-max/, "рядок, який можна відмітити, нічого не пояснює");
  assert.equal(h.split("10 / 10").length, 2, "окремого рядка під переліком нема");
  const many = { ...EMPTY, skills: Array.from({ length: 20 }, (_, i) => ({ name: `k${i}`, from: "user", found: true })) };
  assert.match(main(done({ sel: new Set() }), many), /id="ctx-s0"[^>]* aria-describedby="ctx-s0-why ctx-max-s"/);
});
