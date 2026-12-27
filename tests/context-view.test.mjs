import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";

import { DICT, setLang } from "../app/i18n.js";
import { PARTS, contextBodyHTML, ctxBroken, errorText, headHTML, listHTML, ownText, pickRows } from "../app/context-view.js";
import { connPageHTML } from "../app/connections-view.js";
import { navItems } from "../app/settings-model.js";

test.beforeEach(() => setLang("uk"));

const F = { path: "/u/Work/united web", name: "united web", short: "~/Work/united web", state: "ok", claudeMd: true, skills: 4, tokens: 3100 };
const DATA = {
  ok: true, rev: 3, tokens: 7800, settings: "ok", cut: { folders: 0, skills: 0 },
  limits: { folders: 10, skills: 20 },
  folders: [F, { path: "/u/Work/old", name: "old", short: "~/Work/old", state: "missing", claudeMd: false, skills: 0, tokens: 0 }],
  skills: [{ name: "dev-pipeline", from: "user", found: true }, { name: "widget", from: F.path, found: true }, { name: "lost", from: "/u/Work/old", found: false }],
  pipeline: { name: "dev-pipeline", from: "user" },
};
const view = (o = {}) => ({ data: DATA, ins: { readonly: null, path: "/p/AGENTS.md" }, draft: "Тексти — українською.", notesState: "", saveErr: null, adding: { open: false }, picker: { open: false, q: "" }, err: null, ...o });
const text = (h) => h.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");
const buttons = (h) => [...h.matchAll(/data-th="ctx" data-v="([\w-]+)"(?: data-id="([^"]*)")?/g)].map((m) => (m[2] === undefined ? m[1] : `${m[1]}:${m[2]}`));

test("заповнений розділ: інструкції зверху, теки з оцінкою, скіли з позначкою пайплайна", () => {
  const h = contextBodyHTML(view());
  assert.ok(h.indexOf('id="ctx-notes"') < h.indexOf("Теки</h2>") && h.indexOf("Теки</h2>") < h.indexOf("Скіли</h2>"));
  assert.match(text(h), /~\/Work\/united web · CLAUDE\.md · 4 скіли/);
  assert.match(text(h), /≈ 3,1 тис\./);
  assert.match(text(h), /~\/Work\/old · теки нема/);
  assert.match(text(h), /dev-pipeline пайплайн/);
  assert.match(text(h), /lost .*old · не знайдено/);
  assert.match(text(h), /widget united web/);
  assert.deepEqual(buttons(h), ["open-agents", "folder-remove:0", "folder-move:1", "folder-remove:1", "folder-open", "pipe:0", "skill-remove:0",
    "pipe:1", "skill-remove:1", "skill-remove:2", "pick-open"], "у скіла, якого нема, нема «Зробити пайплайном»");
  assert.match(h, /aria-pressed="true" data-th="ctx" data-v="pipe" data-id="0" aria-label="[^"]*"><span class="ds-btn__label">Не пайплайн/);
  assert.match(h, /aria-pressed="false" data-th="ctx" data-v="pipe" data-id="1" aria-label="[^"]*"><span class="ds-btn__label">Зробити пайплайном/);
  assert.equal((h.match(/class="set-row-a ctx-mk"/g) || []).length, 2, "кнопка пайплайна — в обгортці, що зʼявляється на наведенні й фокусі");
  assert.match(h, /ds-badge ds-badge--accent ds-badge--sm">пайплайн/);
  assert.match(h, /aria-label="Прибрати united web"/);
  assert.doesNotMatch(h, /role="alert"/);
  assert.doesNotMatch(h, /\d+ \/ 10/, "лічильник тек зʼявляється лише біля межі");
  assert.match(h, /<div data-ctx="menu"><\/div>$/, "закрите меню — порожня ніша");
});

test("порожній розділ: один рядок із двома дорогами; оцінка в голові", () => {
  const empty = { ...DATA, folders: [], skills: [], pipeline: null, tokens: 0, settings: "none" };
  const h = contextBodyHTML(view({ data: empty, draft: "" }));
  assert.deepEqual(buttons(h), ["open-agents", "find", "folder-open"]);
  assert.match(text(h), /Теки й скіли .*Знайти автоматично/);
  assert.doesNotMatch(h, /Теки<\/h2>|Скіли<\/h2>/);
  assert.match(contextBodyHTML(view({ data: empty, adding: { open: true, path: "" } })), /Теки<\/h2>/, "поле шляху — вже в переліку");
  assert.match(headHTML(view({ data: empty })), / hidden><\/span>/);
  assert.match(headHTML(view()), /class="ctx-tok" data-ctx="head">≈ 7,8 тис\. токенів</);
  assert.match(headHTML(view({ data: { ...DATA, tokens: 20000 } })), /ctx-tok--warn/);
  assert.doesNotMatch(headHTML(view({ data: { ...DATA, tokens: 19999 } })), /--warn/);
});

test("великий контекст: жовта лише важка тека", () => {
  const big = { ...DATA, tokens: 28700, folders: [{ ...F, tokens: 24000 }, { ...F, name: "tokens", tokens: 800 }] };
  const h = contextBodyHTML(view({ data: big }));
  assert.equal((h.match(/ctx-tk ctx-tk--warn/g) || []).length, 1);
  assert.match(h, /ctx-tk--warn">≈ 24,0 тис\./);
  assert.doesNotMatch(contextBodyHTML(view({ data: { ...big, tokens: 19999 } })), /ctx-tk--warn/);
});

test("усе з диска й від людини екранується", () => {
  const evil = '"><img src=x onerror=1>';
  const h = contextBodyHTML(view({
    data: { ...DATA, folders: [{ ...F, name: evil, short: evil, path: evil }], skills: [{ name: evil, from: "plugin:" + evil, found: true }] },
    draft: "</textarea><script>", adding: { open: true, path: evil },
    picker: { open: true, q: evil, groups: [{ id: evil, title: evil, skills: [{ name: evil, from: evil, desc: evil }] }] },
    ins: { readonly: "newer", path: evil },
  }));
  assert.ok(!h.includes("<img") && !h.includes("<script>"), h);
  assert.equal(h.match(/<\/textarea>/g).length, 1);
});

test("додати теку: поле з помилкою під ним; «Змінити шлях» — поле на місці рядка", () => {
  const h = contextBodyHTML(view({ adding: { open: true, path: "~/x", err: "path-in-space" } }));
  assert.match(h, /id="ctx-path"[^>]*value="~\/x"[^>]*aria-invalid="true" aria-describedby="ctx-path-err"/);
  assert.match(h, /<span class="ctx-err" id="ctx-path-err" role="alert">Ця тека — частина простору<\/span>/);
  assert.match(h, /i-folderplus/);
  assert.match(h, /ds-btn--primary[^>]*disabled data-th="ctx" data-v="folder-save"/, "з помилкою «Додати» вимкнено, доки шлях не змінено");
  assert.doesNotMatch(contextBodyHTML(view({ adding: { open: true, path: "~/x" } })), /disabled data-th="ctx" data-v="folder-save"/);
  assert.deepEqual(buttons(h).filter((b) => b.startsWith("folder-")), ["folder-remove:0", "folder-move:1", "folder-remove:1", "folder-save", "folder-cancel"]);
  const m = contextBodyHTML(view({ adding: { open: true, move: "/u/Work/old", path: "/u/Work/old" } }));
  assert.ok(!buttons(m).includes("folder-remove:1") && m.includes('id="ctx-path"'), "рядок замінено полем");
});

test("біля межі видно лічильник, на межі «Додати» вимкнено", () => {
  const eight = contextBodyHTML(view({ data: { ...DATA, folders: Array(8).fill(F) } }));
  assert.match(eight, /8 \/ 10/);
  const full = contextBodyHTML(view({ data: { ...DATA, folders: Array(10).fill(F), skills: Array(20).fill(DATA.skills[0]) } }));
  assert.match(full, /data-v="folder-open" disabled/);
  assert.match(full, /data-v="pick-open" aria-haspopup="dialog" disabled|data-v="pick-open" disabled aria-haspopup="dialog"/);
});

test("поле «Інструкції»: слово, дії й дорога до AGENTS.md", () => {
  const st = (o) => PARTS.status(view(o));
  assert.deepEqual(buttons(st()), ["open-agents"]);
  assert.match(text(st({ notesState: "saved" })), /Збережено AGENTS\.md/);
  assert.match(st({ notesState: "saving" }), /ctx-spin/);
  assert.match(text(st({ notesState: "saving" })), /Зберігаю…/);
  assert.deepEqual(buttons(st({ notesState: "failed" })), ["notes-retry", "open-agents"]);
  assert.match(text(st({ notesState: "failed" })), /Не збереглося/);
  assert.match(text(st({ notesState: "failed", saveErr: "marker" })), /маркери Deai/);
  assert.deepEqual(buttons(st({ notesState: "conflict" })), ["notes-take", "notes-keep"], "у конфлікті — лише вибір");
  assert.match(text(st({ notesState: "conflict" })), /AGENTS\.md змінено поза Deai Взяти з файла Залишити моє/);
  for (const code of ["too-big", "newer", "unreadable", "unwritable", "not-utf8"]) {
    const v = view({ ins: { readonly: code, path: "/p/AGENTS.md" } });
    assert.match(text(PARTS.status(v)), new RegExp(ownText(code)), code);
    assert.notEqual(ownText(code), "Не збереглося", code);
    const body = contextBodyHTML(v);
    assert.match(body, /<textarea[^>]* readonly>/, code);
    assert.match(body, /class="ctx-file">\/p\/AGENTS\.md</, "дорога до файла");
  }
  assert.doesNotMatch(contextBodyHTML(view()), /readonly|class="ctx-file"/);
});

test("нічого не мовчить: файл налаштувань, скорочення блоку, відмова дії", () => {
  for (const [settings, re] of [["shared", /спільний через git/], ["unreadable", /не читається/], ["elsewhere", /іншому git/], ["changed", /змінили/], ["unwritten", /не оновлено/], ["left", /лишаються у файлі/]]) {
    assert.match(PARTS.alerts(view({ data: { ...DATA, settings } })), re, settings);
  }
  for (const settings of ["ok", "none"]) assert.doesNotMatch(PARTS.alerts(view({ data: { ...DATA, settings } })), /role="alert"/, settings);
  assert.match(text(PARTS.alerts(view({ data: { ...DATA, cut: { folders: 1, skills: 2 } } }))), /Не вмістилось: 1 тека, 2 скіли/);
  assert.match(PARTS.alerts(view({ err: { code: "too-many", max: 20 } })), /Не більше 20/);
  assert.equal(errorText("щось"), "Не вдалося зберегти");
});

test("інші відмови збереження «Повторити» лишають", () => {
  for (const code of ["unwritable", "boom", null]) assert.match(PARTS.acts(view({ notesState: "failed", saveErr: code })), /data-v="notes-retry"/, String(code));
});

test("усі коди сервера мають слова: великий набраний текст, зниклий пайплайн, невідомий стан файла", () => {
  for (const code of ["too-big", "body-too-large"]) {
    const h = PARTS.status(view({ notesState: "failed", saveErr: code }));
    assert.match(text(h), /Понад 64 КБ: не збережено/, code);
    assert.doesNotMatch(text(h), /лише читання/, "поле лишається редагованим");
    assert.doesNotMatch(PARTS.acts(view({ notesState: "failed", saveErr: code })), /notes-retry/, "повтор того самого тексту знову не вдасться");
  }
  assert.match(text(PARTS.status(view({ ins: { readonly: "too-big", path: "/p" } }))), /лише читання/);
  assert.equal(errorText("bad-pipeline"), "Скіл не знайдено");
  assert.match(PARTS.alerts(view({ data: { ...DATA, settings: "щось-нове" } })), /role="alert"[^]*settings\.local\.json не записано/);
});

test("Claude Code не підключено, скіл пайплайна зник, скілів у теці більше, ніж прочитано — усе сказано", () => {
  const d = { ...DATA, settings: "not-connected", folders: [{ ...F, skills: 200, skillsCut: true }],
    skills: [{ name: "gone", from: "user", found: false }], pipeline: { name: "gone", from: "user" } };
  const h = contextBodyHTML(view({ data: d }));
  assert.match(text(h), /Claude Code тут не підключено: доступ до тек не записано/);
  assert.match(text(h), /gone .*пайплайн .*не знайдено/);
  assert.match(h, /set-row-s">Мої · не знайдено<\/span>/, "лише джерело й стан, без пояснень");
  assert.match(text(h), /перші 200 скілів/);
  const groups = [{ id: "user", title: "", cut: true, skills: [{ name: "a", from: "user", desc: "" }] }];
  assert.match(text(listHTML(view({ picker: { open: true, q: "", groups, slow: 0 } }))), /· 1\+/);
  assert.match(h, /<textarea id="ctx-notes" class="ctx-ta" data-space=""/);
});

test("файл, не схований від git, і текст, що не прочитався б назад, названі", () => {
  assert.match(text(PARTS.alerts(view({ data: { ...DATA, settings: "exposed" } }))), /не сховано від git/);
  assert.match(ownText("not-kept"), /не прочитався б назад/);
});

test("меню скілів: групи, пошук, позначені, стани читання", () => {
  const picker = { open: true, q: "", active: 1, groups: [{ id: "user", title: "", skills: [{ name: "dev-pipeline", from: "user", desc: "Pipeline" }, { name: "draw", from: "user", desc: "Icons" }] },
    { id: F.path, title: "united web", skills: [{ name: "widget", from: F.path, desc: "Checks" }] }] };
  const h = listHTML(view({ picker }));
  assert.match(text(h), /Мої · 2 .* united web · 1/);
  assert.deepEqual(buttons(h), ["pick:0:0", "pick:0:1", "pick:1:0"]);
  assert.match(h, /aria-selected="true" data-th="ctx" data-v="pick" data-id="0:0"/);
  assert.match(h, /aria-selected="false" data-active data-th="ctx" data-v="pick" data-id="0:1"/);
  assert.deepEqual(pickRows({ ...picker, q: "ICON" }).map((r) => r.s.name), ["draw"]);
  assert.match(listHTML(view({ picker: { ...picker, q: "zzz" } })), /Скілів не знайдено/);
  assert.match(listHTML(view({ picker: { open: true, q: "" } })), /role="status">Шукаю/);
  assert.match(listHTML(view({ picker: { open: true, q: "", failed: true } })), /data-v="pick-open"/);
  assert.match(listHTML(view({ picker: { ...picker, slow: 2 } })), /Не всі теки відповіли: 2/);
  const open = contextBodyHTML(view({ picker }));
  assert.match(open, /<div data-ctx="menu"><div class="ds-menu ds-menu--search" id="ctx-menu" popover="auto"/);
  assert.match(open, /id="ctx-q" type="search"/);
  assert.ok(open.indexOf('data-ctx="menu"') > open.indexOf('data-ctx="main"'), "поповер — поза тим, що перемальовується при виборі");
});

test("читання, збій, простір без теки", () => {
  assert.match(contextBodyHTML({}), /role="status"/);
  assert.match(contextBodyHTML({ failed: { code: "x" } }), /data-v="reload"/);
  assert.doesNotMatch(contextBodyHTML({ failed: { code: "no-folder" } }), /<button/);
});

test("навігація: крапка лише коли є проблема, з назвою для зчитувача", () => {
  assert.equal(ctxBroken(DATA), true);
  assert.equal(ctxBroken({ ...DATA, folders: [F], skills: [DATA.skills[0]] }), false);
  assert.equal(ctxBroken(null), false);
  assert.deepEqual(navItems({ contextBroken: true }).find((x) => x.id === "ctx").badge, { kind: "dot" });
  const sp = { id: "p", name: "P", color: "space-1", path: "/p" };
  const h = connPageHTML({ space: sp, sec: "ctx", context: view() });
  assert.match(h, /data-v="ctx" aria-current="page" aria-label="Контекст, є те, чого не знайдено"/);
  assert.match(h, /set-dotb" title="Є те, чого не знайдено"/);
  assert.match(h, /id="cn-title">Контекст<\/h1><span class="ctx-tok"/);
  assert.match(connPageHTML({ space: sp, sec: "ctx" }), /class="cn-loading"/);
});

test("усі рядки розділу є в обох мовах", () => {
  const keys = Object.keys(DICT.uk).filter((k) => /^(ctx[A-Z]|setSecCtx|setNavBroken|setCtxBroken)/.test(k));
  assert.ok(keys.length > 60);
  for (const k of keys) assert.equal(typeof DICT.en[k], typeof DICT.uk[k], k);
  assert.ok(keys.length > 60, keys.length);
  setLang("en");
  assert.match(text(contextBodyHTML(view())), /folder is gone/);
  assert.match(headHTML(view()), /≈ 7\.8k tokens/);
});

test("невідома причина «лише читання» не каже «не збереглося»: нічого не зберігали", () => {
  const h = PARTS.status(view({ ins: { readonly: "щось-нове", path: "/p" } }));
  assert.match(text(h), /Лише читання/);
  assert.doesNotMatch(text(h), /Не збереглося/);
});

test("кнопка пайплайна називає свій скіл", () => {
  const h = contextBodyHTML(view());
  assert.match(h, /data-v="pipe" data-id="0" aria-label="Не пайплайн: dev-pipeline"/);
  assert.match(h, /data-v="pipe" data-id="1" aria-label="Зробити пайплайном: widget"/);
});

test("меню: теки, що не відповіли, і групи скілів — різними словами; на межі — сказано в меню й більше не додати", () => {
  const groups = [{ id: "user", title: "", skills: [{ name: "a", from: "user", desc: "" }, { name: "b", from: "user", desc: "" }] }];
  const picker = { open: true, q: "", groups, slow: 2, slowSkills: ["user", "plugins"] };
  const h = text(listHTML(view({ picker })));
  assert.match(h, /Не всі теки відповіли: 2/);
  assert.match(h, /Не відповіли скіли: Мої, Плагіни/);
  assert.doesNotMatch(text(listHTML(view({ picker: { ...picker, slow: 0 } }))), /теки/);
  assert.doesNotMatch(text(listHTML(view({ picker: { ...picker, slowSkills: [] } }))), /Не відповіли скіли/);

  const full = { ...DATA, skills: [{ name: "a", from: "user", found: true }, ...Array(19).fill(DATA.skills[1])] };
  const m = listHTML(view({ data: full, picker: { ...picker, slow: 0, slowSkills: [] } }));
  assert.ok(m.indexOf("Не більше 20") > -1 && m.indexOf("Не більше 20") < m.indexOf('role="option"'), "над списком, а не під ним");
  assert.match(m, /aria-selected="false"[^>]* aria-disabled="true"[^>]*data-id="0:1"/);
  assert.doesNotMatch(/<button[^>]*data-id="0:0"/.exec(m)[0], /aria-disabled/, "вибране можна зняти");
  assert.doesNotMatch(listHTML(view({ picker })), /aria-disabled|Не більше/);
});

test("жодних підписів, яких не просили; «попередній доступ» — там, де запис не відбувся, тож раніший лишається чинним", () => {
  for (const lang of ["uk", "en"]) {
    setLang(lang);
    assert.equal(DICT[lang].ctxPipeOff, undefined);
    assert.equal(DICT[lang].ctxEmptySub, undefined);
    for (const settings of ["shared", "unreadable", "elsewhere", "changed", "unwritten", "not-connected", "left", "exposed"]) {
      const h = text(PARTS.alerts(view({ data: { ...DATA, settings } })));
      assert.equal(/діє попередній|the earlier one stays/.test(h), ["shared", "unreadable", "elsewhere", "changed", "unwritten"].includes(settings), `${lang} ${settings}`);
    }
  }
  setLang("uk");
  assert.match(PARTS.alerts(view({ data: { ...DATA, settings: "not-connected" } })), /<p>Claude Code тут не підключено: доступ до тек не записано<\/p>/);
  const empty = contextBodyHTML(view({ data: { ...DATA, folders: [], skills: [], pipeline: null } }));
  /* Один рядок пояснення є: де канвас шукатиме (D3). Більше нічого на екрані цього не каже. */
  assert.deepEqual([...empty.matchAll(/set-row-s">([^<]*)</g)].map((m) => m[1]), [DICT.uk.ctxFindSub]);
});

test("скіл, чия тека не відповіла: «не відповідає», крапка в навігації; простір поля екранований", () => {
  const data = { ...DATA, folders: [F], skills: [{ name: "slow", from: "user", found: null }], pipeline: null };
  assert.match(contextBodyHTML(view({ data })), /set-row-s">Мої · не відповідає<\/span>/);
  assert.equal(ctxBroken(data), true);
  assert.match(contextBodyHTML(view({ space: '"><x' })), /data-space="&quot;&gt;&lt;x"/);
});

const CSS = readFileSync(new URL("../app/styles.css", import.meta.url), "utf8");

test("одна колонка: голова з оцінкою, рядки тривоги, картки й шлях файла — не ширші за 760", () => {
  assert.match(CSS, /\.th-head:has\(>\[data-ctx="head"\]\),\[data-ctx="alerts"\]>\.note\{max-width:760px\}/);
  assert.match(CSS, /\.ctx-file\{max-width:760px;/);
});

test("рядок теки: шлях — один рядок із трикрапкою й повний у підказці, решта не зрізається", () => {
  const h = PARTS.main(view());
  assert.match(h, /<span class="set-row-s ctx-sub"><span class="ctx-short" title="\/u\/Work\/united web">~\/Work\/united web<\/span><span class="ctx-rest"> · CLAUDE\.md · 4 скіли<\/span><\/span>/);
  assert.match(h, /title="\/u\/Work\/old">~\/Work\/old<\/span><span class="ctx-rest"> · теки нема<\/span>/);
  assert.match(CSS, /\.ctx-sub\{display:flex;min-width:0\}/);
  assert.match(CSS, /\.ctx-short\{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap\}/);
  assert.match(CSS, /\.ctx-rest\{flex:none;white-space:pre\}/);
});

test("скорочення блоку названо числом і словом у потрібній формі", () => {
  const cut = (folders, skills) => text(PARTS.alerts(view({ data: { ...DATA, cut: { folders, skills } } })));
  for (const [f, s, uk, en] of [[3, 0, "3 теки", "3 folders"], [1, 1, "1 тека, 1 скіл", "1 folder, 1 skill"], [5, 2, "5 тек, 2 скіли", "5 folders, 2 skills"], [21, 11, "21 тека, 11 скілів", "21 folders, 11 skills"]]) {
    setLang("uk");
    assert.ok(cut(f, s).includes(`Не вмістилось: ${uk}`), cut(f, s));
    setLang("en");
    assert.ok(cut(f, s).includes(`Did not fit: ${en}`), cut(f, s));
  }
  setLang("uk");
});

test("Claude Code не підключено: сказано людськими словами й є дорога підключити; інші стани файла — спершу суть", () => {
  const alerts = (settings) => PARTS.alerts(view({ data: { ...DATA, settings } }));
  const way = /<button[^>]*data-th="ctx" data-v="connect"[^>]*>[^]*Підключити/;
  assert.match(text(alerts("not-connected")), /Claude Code тут не підключено: доступ до тек не записано/);
  for (const settings of ["not-connected", "left"]) assert.match(alerts(settings), way, settings);
  for (const settings of ["shared", "unreadable", "elsewhere", "changed", "unwritten"]) {
    assert.match(text(alerts(settings)), /^ ?Доступ до тек не оновлено, діє попередній: файл \.claude\/settings\.local\.json /, settings);
    assert.doesNotMatch(alerts(settings), /<button/, settings);
    setLang("en");
    assert.match(text(alerts(settings)), /^ ?Folder access was not updated, the earlier one stays: the file \.claude\/settings\.local\.json /, settings);
    setLang("uk");
  }
});
