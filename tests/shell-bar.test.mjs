import assert from "node:assert/strict";
import test from "node:test";

import { barModel } from "../app/bar-model.js";
import { barHTML, barFocusSelector, initials, trashLeft } from "../app/shell-bar.js";
import { DICT, setLang, t } from "../app/i18n.js";

const S = (o = {}) => ({
  mode: "layout",
  taskId: "LIGA-7003", iterLabel: "Іт.3", iterNote: "Правки",
  hasIteration: true, iterPub: true, iterOnGl: false,
  pagesError: "",
  gl: "sync", published: true, pubStale: false, pagePub: true,
  right: null, tasksErr: false, ...o,
});

const html = (o) => barHTML(barModel(S(o)), S(o));

/* Три зони мусять бути трьома вузлами: на них тримається грид
   `minmax(0,1fr) auto minmax(0,1fr)`, і четверта зона зламала б центрування. */
test("розмітка дає рівно три зони", () => {
  assert.equal((html().match(/class="zone /g) || []).length, 3);
});

/* 0.25.0: логотип, двері в палітру, пігулка оновлення, «Відгук», перемикач задач і «Назад» зі смуги ПЕРЕЇХАЛИ (рядок вкладок —
   `tabs-view.js`, острівець — `island.js`; палітра лишилась лише на ⌘K, її акорд оголошує логотип). Смуга їх не малює ні на
   одному екрані — інакше вони стояли б у двох місцях. */
test("смуга не малює ні логотипа, ні палітри, ні пігулки, ні «Відгуку», ні інспектора, ні перемикача задач", () => {
  const taskList = [{ id: "a", jira: "", title: "Перша" }];
  for (const o of [{}, { hasIteration: false }, { homeOpen: true }, { homeOpen: true, homePage: "conn", taskId: "t1" },
    { homeOpen: true, homePage: "wiz" }, { mode: "overview" }, { mode: "flow" }, { update: { current: "0.1.0", latest: "0.2.0", available: true, state: "ok" } },
    { openDd: "task", taskList }, { space: { id: "a", name: "A", color: "space-1" } }]) {
    const h = html(o);
    /* Фаза И: `data-dd="task"` — тепер крошка задачі (дропдаун її дій), а не перемикач задач; перемикача (`dd--tasks`, `task-q`) як не було. */
    assert.doesNotMatch(h, /data-act="(palette|home|update|feedback|inspector|back|task)"/, JSON.stringify(o));
    assert.doesNotMatch(h, /logo-btn|pal-open|upd-pill|fb-btn|task-q|dd--tasks/, JSON.stringify(o));
  }
});

/* Фаза И (Р2): «задача / ітерація» — задача першою, кнопкою з дропдауном дій; роздільник лише коли є ітерація. */
test("фаза И (Р2): спершу задача, потім «/», потім ітерація; задача — кнопка з дропдауном", () => {
  setLang("uk");
  const h = html({ taskTitle: 'Картка "клієнта"' });
  const iTask = h.indexOf('data-dd="task"'), iSep = h.indexOf('class="crumb-sep"'), iIter = h.indexOf('data-dd="iter"');
  assert.ok(iTask > 0 && iTask < iSep && iSep < iIter, "задача / ітерація");
  assert.match(h, /<button class="ctl crumb crumb--title" data-dd="task" aria-haspopup="true" aria-expanded="false" title="Картка &quot;клієнта&quot;">/);
  assert.ok(h.indexOf("crumb--title") < h.indexOf('class="zone zone-2"'), "задача лишається в зоні 1");
});

test("фаза И (Р2): дропдаун задачі — Перейменувати, Мітки, превʼю, дії модулів; без «Видалити»", () => {
  setLang("uk");
  const st = { ...S({ taskTitle: "Лендінг" }), openDd: "task", taskPreview: "https://example.com/p",
    taskActs: [{ key: "notes/ping", label: "Пінг" }] };
  const h = barHTML(barModel(st), st);
  for (const a of ['data-act="tren"', 'data-act="ttags"', 'data-act="tprev"', 'data-act="tmodact" data-val="notes/ping"']) assert.match(h, new RegExp(a));
  assert.doesNotMatch(h, /data-act="tdel"|data-act="delitask"[^>]*>[\s\S]*?dd--task|Видалити задачу/);
  const dd = /<div class="dd dd--task">[\s\S]*?<\/div>\s*<\/div>/.exec(h)[0];
  assert.doesNotMatch(dd, /danger|delete|Видалити/);
});

test("фаза И (Р2): превʼю не http(s) (локальний шлях) і порожні дії модулів — пунктів нема", () => {
  const st = { ...S({}), openDd: "task", taskPreview: "/published/p/t/", taskActs: [] };
  const h = barHTML(barModel(st), st);
  assert.doesNotMatch(h, /data-act="tprev"|data-act="tmodact"/);
  assert.match(h, /data-act="tren"/);
});

test("фаза И (Р2): без ітерації — лише задача, без роздільника", () => {
  const h = html({ hasIteration: false, taskTitle: "Т" });
  assert.match(h, /data-dd="task"/);
  assert.doesNotMatch(h, /crumb-sep/);
});

test("назва задачі екранується", () => {
  const h = html({ taskTitle: '<img src=x onerror="alert(1)">' });
  assert.ok(!h.includes("<img src=x"));
});

/* Екран «Задачі»: три зони лишаються в DOM (грид на них тримається), але склад інший — лише «де я». */
test("екран «Задачі»: крошка «Задачі», без «Назад», логотипа, макета й публікації", () => {
  const h = html({ homeOpen: true });
  assert.equal((h.match(/class="zone /g) || []).length, 3, "зон мусить лишитись три");
  assert.match(h, /crumb--flat[^>]*>[\s\S]*?Задачі/, "немає плоскої крошки «Задачі»");
  assert.ok(!/data-dd="iter"/.test(h), "крошка ітерації на екрані «Задачі» зайва");
  assert.ok(!/crumb--title/.test(h), "назва задачі на екрані «Задачі» зайва");
  assert.ok(!/data-act="publish"/.test(h), "публікація без вигляду задачі безглузда");
  assert.ok(!/data-act="mode"/.test(h), "сегмент «Макет/Огляд» без задачі безглуздий");
});

/* Кожен контрол моделі мусить доїхати до розмітки з тим самим ідентифікатором:
   інакше делегація в app.js (Task 3) його не знайде, і кнопка нічого не
   робитиме — а жоден юніт цього не побачить. */
test("кожен контрол моделі має data-act або data-dd у розмітці", () => {
  const m = barModel(S());
  const h = barHTML(m, S());
  for (const item of [...m.zone2, ...m.zone3]) {
    assert.ok(h.includes(`data-act="${item.id}"`) || h.includes(`data-dd="${item.id}"`),
      `контрол «${item.id}» не доїхав до розмітки`);
  }
});

/* Причина відключення мусить бути ВИДИМИМ текстом, а не лише в title: саме це
   «причина видима» зі спеки. Клас `.dd-why` — той, що малює її рядком. */
test("вимкнений пункт несе причину класом dd-why, не лише title", () => {
  /* «Флоу» як носій причини зник: вимкнений пункт відкритого дропдауна публікації (`whyNoPublish`). */
  assert.match(html({ openDd: "pub", published: false }), /<span class="dd-why">задача ще не опублікована<\/span>/);
});

test("сегмент режиму — три кнопки data-act=mode flow|layout|overview; жодної [data-seg=view]; aria-pressed — за режимом", () => {
  setLang("uk");
  for (const mode of ["flow", "layout", "overview"]) {
    const h = html({ mode });
    const seg = h.match(/<div class="seg"[^>]*data-seg="mode">[\s\S]*?<\/div>/)[0];
    const btns = [...seg.matchAll(/<button data-act="mode" data-val="(\w+)"\s+aria-pressed="(\w+)"/g)].map((m) => [m[1], m[2]]);
    assert.deepEqual(btns.map((b) => b[0]), ["flow", "layout", "overview"], mode);
    assert.deepEqual(btns.filter((b) => b[1] === "true").map((b) => b[0]), [mode], mode);
    assert.doesNotMatch(h, /data-seg="view"/, `${mode}: сегмент view лишився`);
    assert.doesNotMatch(h, /data-act="view"/, `${mode}: кнопка view лишилась`);
    assert.match(seg, /<span class="lbl-mode">Флоу<\/span>/);
    assert.ok(h.includes('data-seg="vp"'), `${mode}: вьюпорт`);
    assert.doesNotMatch(h, /lbl-view/, `${mode}: lbl-view`);
  }
});

const TPLS = [
  { id: "desktop", name: "Десктоп", w: null, h: null, builtin: true },
  { id: "tablet", name: "Планшет", w: 768, h: 1024, builtin: true },
  { id: "mobile", name: "Мобайл", w: 375, h: 812, builtin: true },
  { id: "t1", name: "Мій <b>", w: 640, h: null, builtin: false },
];
const tplState = (o = {}) => ({ tpls: TPLS, tplOn: "mobile", tplIcon: "mobile", tplTip: "Мобайл · 375 × 812", ...o });

test("шаблони: один контрол — іконка пристрою й шеврон; підказка data-tip; без поля ширини, без view-extra, без «⋯»", () => {
  setLang("uk");
  for (const mode of ["flow", "layout", "overview"]) {
    const h = html({ mode, ...tplState() });
    assert.match(h, /<div class="ddhost vp-dd" data-seg="vp" data-on="mobile">/, mode);
    assert.match(h, /<button class="ctl" data-dd="vp" aria-haspopup="true" aria-expanded="false" data-tip="Мобайл · 375 × 812" aria-label="Мобайл · 375 × 812">/, mode);
    assert.doesNotMatch(h, /class="vpw"|data-act="vpw"|view-extra|view-more|data-act="vp"/, mode);
    assert.doesNotMatch(h, /title="Мобайл/, "підказка лише data-tip");
    assert.doesNotMatch(h, /W × H|class="dd dd--tpl"/, "закритий");
  }
});

test("меню «Шаблони» (Макет): вбудовані, роздільник, власні з ✎ і ✕, активний відмічено, ＋ останнім", () => {
  setLang("uk");
  const h = html({ mode: "layout", openDd: "vp", ...tplState() });
  assert.match(h, /<div class="dd-head">Шаблони<\/div>/);
  const ids = [...h.matchAll(/class="it-row tpl-row" data-tpl="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(ids, ["desktop", "tablet", "mobile", "t1"]);
  assert.match(h, /data-act="tpl" data-val="mobile" aria-current="true"/);
  assert.equal((h.match(/aria-current="true"/g) || []).length, 1);
  assert.match(h, /<span class="dd-sub">авто × авто<\/span>/);
  assert.match(h, /<span class="dd-sub">768 × 1024<\/span>/);
  assert.match(h, /<span class="dd-sub">640 × авто<\/span>/);
  assert.equal((h.match(/data-act="tpledit"/g) || []).length, 4, "✎ у кожного рядка");
  assert.deepEqual([...h.matchAll(/data-act="tpldel" data-val="([^"]+)"/g)].map((m) => m[1]), ["t1"], "✕ лише у власного");
  assert.ok(h.indexOf('class="dd-sep"') < h.indexOf('data-tpl="t1"'), "роздільник перед власними");
  assert.ok(h.lastIndexOf('data-act="tplnew"') > h.indexOf('data-tpl="t1"'), "«＋ Новий шаблон» останнім");
  assert.match(h, /Мій &lt;b&gt;/, "назва — дані користувача, екранується");
});

test("меню: рядок — контейнер із сусідніми кнопками, вкладених кнопок нема", () => {
  setLang("uk");
  const h = html({ mode: "layout", openDd: "vp", ...tplState({ tplEdit: { id: "tablet", name: "Планшет", w: "768", h: "1024", err: {} } }) });
  const doc = h.replace(/<button[^>]*>[\s\S]*?<\/button>/g, "<b/>");
  assert.doesNotMatch(doc, /<button/, "кнопка всередині кнопки");
  for (const m of h.matchAll(/<button[^>]*>([\s\S]*?)<\/button>/g)) assert.doesNotMatch(m[1], /<button/);
});

test("редактор у рядку: назва, W, H на сітці .dd, «Скинути» лише у вбудованого, помилка видима; підказка — лише aria-description", () => {
  setLang("uk");
  const e = { id: "tablet", name: "Планшет", w: "768", h: "1024", err: {} };
  const h = html({ mode: "layout", openDd: "vp", ...tplState({ tplEdit: e }) });
  assert.match(h, /<div class="tpl-ed" data-id="tablet" role="group" aria-description="Enter — зберегти · Esc — скасувати">/);
  assert.match(h, /class="it-ren-in tpl-in tpl-n" data-f="name"[^>]*maxlength="24"[^>]*value="Планшет"/);
  assert.match(h, /data-f="w"[^>]*value="768"/);
  assert.match(h, /data-f="h"[^>]*value="1024"/);
  assert.match(h, /data-act="tplreset" data-val="tablet">Скинути</);
  assert.doesNotMatch(h, /data-tpl="tablet"/, "рядок замінено редактором");
  /* Правило власника: підказка не показується текстом і не йде в title (двоє підказок одразу) — лише aria-description. */
  assert.doesNotMatch(h, />[^<]*Enter — зберегти[^<]*</, "підказка не видима");
  assert.doesNotMatch(h, /title="Enter|tpl-hint/, "підказки нема ні в title, ні окремим рядком");
  const own = html({ mode: "layout", openDd: "vp", ...tplState({ tplEdit: { id: "t1", name: "Мій", w: "640", h: "", err: { w: "nan" } } }) });
  assert.doesNotMatch(own, /data-act="tplreset"/);
  assert.match(own, /data-f="w"[^>]*aria-invalid="true"/);
  assert.match(own, /<div class="tpl-err" role="alert">Розмір — це число пікселів/);
  const fresh = html({ mode: "layout", openDd: "vp", ...tplState({ tplEdit: { id: "new", name: "", w: "375", h: "812", err: {} } }) });
  assert.match(fresh, /<div class="tpl-ed" data-id="new"/);
  assert.doesNotMatch(fresh, /data-act="tplnew"/, "поки набирають, пункт «＋» замінений редактором");
});

test("полотно (Огляд, Флоу): лише ширини, без ✎ ✕ ＋, без редактора й без жодної примітки (правило власника)", () => {
  setLang("uk");
  const tpls = [{ id: "desktop", name: "Десктоп", w: 1280, h: null, builtin: true }, { id: "mobile", name: "Мобайл", w: 375, h: null, builtin: true }];
  for (const mode of ["overview", "flow"]) {
    const h = html({ mode, openDd: "vp", ...tplState({ tpls, tplOn: "desktop", tplIcon: "desktop", tplEdit: { id: "mobile" } }) });
    assert.match(h, /<span class="dd-sub">1280<\/span>/);
    assert.match(h, /<span class="dd-sub">375<\/span>/);
    assert.doesNotMatch(h, /data-act="tpledit"|data-act="tpldel"|data-act="tplnew"|tpl-ed/, mode);
    assert.doesNotMatch(h, /dd-note|окремий набір знімків/, `${mode}: приміток у меню полотна нема`);
  }
  assert.ok(!("vpCanvasNote" in DICT.uk) && !("vpCanvasNote" in DICT.en), "ключа vpCanvasNote нема");
});

test("«⋯» є лише коли є що в нього класти (експорт Флоу); у «Макеті» порожнього меню нема", () => {
  assert.doesNotMatch(html({ mode: "layout", ...tplState() }), /view-more/);
  assert.match(html({ mode: "flow", flowExport: true, ...tplState() }), /view-more/);
  assert.match(html({ mode: "flow", flowExport: true, ...tplState() }), /exp-extra/);
  assert.doesNotMatch(html({ mode: "flow", ...tplState() }), /view-more/, "у Флоу без експорту — нічого класти");
});

test("яруси зашиваються класами lbl-mode / lbl-gl / exp-extra / view-more (view-extra більше не існує)", () => {
  const h = html({ mode: "flow", flowExport: true, ...tplState() });
  for (const cls of ["lbl-mode", "lbl-gl", "exp-extra", "view-more"]) assert.match(h, new RegExp(cls), `немає класу ${cls}`);
  assert.doesNotMatch(h, /view-extra/);
});

/* На 1024 підпис публікації ховався, а іконки в опублікованому стані не було —
   кнопка лишалась 20-піксельним нічим. Іконка є ЗАВЖДИ. */
test("split-кнопка публікації має іконку в кожному стані", () => {
  /* Дивимось у ВМІСТ саме цієї кнопки, а не в вікно з N символів після її
     класу. Перша версія тесту брала `[\s\S]{0,200}?<svg` і проходила навіть
     без іконки — бо в те вікно потрапляв <svg> сусідньої `split-more`
     (шеврона). Охоронець, що проходить із чужої причини, гірший за
     відсутній: він каже «перевірено» там, де не перевірено нічого. */
  for (const o of [{}, { published: false }, { pubStale: true }]) {
    const m = /<button class="split-main"[^>]*>([\s\S]*?)<\/button>/.exec(html(o));
    assert.ok(m, `не знайдено кнопку split-main при ${JSON.stringify(o)}`);
    assert.match(m[1], /<svg/,
      `публікація без власної іконки при ${JSON.stringify(o)}`);
  }
});

/* Смуга помилки — частина того ж рендера, а не окремий вузол: інакше вона
   зʼявилась би поза гридом і накрила б зони. */
test("tasksErr дає смугу помилки під зонами", () => {
  assert.match(html({ tasksErr: true }), /class="errbar"/);
  assert.doesNotMatch(html(), /class="errbar"/);
});

/* Крошка ітерації усікається СТРУКТУРНО: `Іт.3` — ідентичність, не усікається
   ніколи; примітка — комфорт. Один спан замість двох дав би на 1440 наїзд
   зони крошок на перемикач режиму (виміряно: переповнення 51px). */
test("крошка ітерації — два спани: номер незмінний, примітка усікається", () => {
  const h = html();
  assert.match(h, /txt--fix/);
  assert.match(h, /txt--soft/);
});

/* Назви задач і приміток ідуть із tasks.json — файла, який правлять руками.
   `<img src=x onerror=…>` у назві не сміє стати розміткою. */
test("текст із моделі екранується", () => {
  const h = html({ taskId: '<img src=x onerror="alert(1)">' });
  assert.ok(!h.includes("<img src=x"), "розмітка з даних доїхала неекранованою");
  assert.match(h, /&lt;img/);
});

/* Без ітерацій крошки ітерації немає взагалі — так само, як зникає «Флоу» поза «Оглядом».
   «Є, але вимкнена» читалось би як «щось поламалось». Назва задачі лишається. */
test("без ітерацій крошки ітерації немає, назва задачі лишається", () => {
  const h = html({ hasIteration: false });
  assert.match(h, /crumb--title/);
  assert.doesNotMatch(h, /data-dd="iter"/);
});

/* Дропдаун малюється лише коли відкритий: тримати в DOM усі закриті меню
   означає платити за них на кожному рендері й ловити їхні `id` пошуком. */
test("дропдаун малюється лише для відкритого меню", () => {
  assert.doesNotMatch(html(), /class="dd"/);
  assert.match(barHTML(barModel(S()), S({ openDd: "iter" })), /class="dd dd--iters"/);
});

/* Принцип 6 PRODUCT.md: контролів коментатора у смузі оболонки немає.
   Перемикач аудиторії стояв у дропдауні крошки ітерації ТИМЧАСОВО, і причина
   зволікання записана в CHANGELOG: він жене `&ch=` в URL рамки, тож прибрати
   його без нового дому означало б функціональний регрес. Дім тепер є —
   вкладки в панелі САМОГО коментатора (`audiences` в `init`, `app/serve.py`),
   а в ⌘K лишився аварійний вихід на випадок, коли коментатор не піднявся.

   ⛔ Перевіряємо КОЖЕН дропдаун смуги, а не лише ітераційний. «Прибрали з
   одного, поклали в сусідній» — рівно та половинчаста правка, яку принцип 6
   забороняє, і саме так цей контрол уже їздив: спершу «⋯ Вигляд» (де CSS
   ховав його на будь-якій ширині понад 1060px — недосяжний ЗОВСІМ, знайдено
   живим тестом), далі крошка ітерації. Перевірка одного дропдауна
   зеленіла б на третьому переїзді.

   ⛔ Друга половина не знає ІМЕНІ дії: `data-val="local"|"project"` — це
   значення самого каналу, і жоден інший контрол смуги таких значень не має
   (ітерації — `it1`, режим — `layout`/`overview`, вигляд — `grid`/`flow`,
   ширина — `desktop`/`tablet`/`mobile`, зона 3 — імена своїх дій). Тобто
   перейменований `cmode` не пролізе мимо перевірки, яка пам’ятає лише старе
   ім’я, — а перейменування тут імовірне, бо дія в ⌘K уже зветься `aud`. */
test("у смузі немає перемикача аудиторії — ні в жодному дропдауні", () => {
  const iterList = [{ id: "it1", label: "Іт.1", note: "перша", pub: true, onGl: false }];
  const taskList = [{ id: "LIGA-7003", jira: "LIGA-7003", title: "Задача" }];
  for (const dd of [null, "iter", "more", "gl", "pub"]) {
    const st = S({ openDd: dd, iterList, taskList, gl: "behind" });
    const h = barHTML(barModel(st), st);
    assert.doesNotMatch(h, /data-act="cmode"/, `«cmode» лишився в дропдауні ${dd}`);
    assert.doesNotMatch(h, /data-val="(local|project)"/,
      `у дропдауні ${dd} є контрол зі значенням каналу — перейменований cmode?`);
  }
});

/* Другий бік того самого регресу: модель може нести перелік, а розмітка його
   не малювати — і перемкнути знову буде нічим. */
test("дропдаун ітерації малює перелік із data-act=iter", () => {
  const st = S({
    openDd: "iter", iterId: "it2",
    iterList: [
      { id: "it1", label: "Іт.1", note: "перша", pub: true, onGl: false },
      { id: "it2", label: "Іт.2", note: "друга", pub: false, onGl: false },
    ],
  });
  const h = barHTML(barModel(st), st);
  assert.match(h, /data-act="iter" data-val="it1"/, "перелік ітерацій не намальований");
  assert.match(h, /data-act="iter" data-val="it2"/);
  const at = h.indexOf('data-val="it2"');
  assert.match(h.slice(at - 60, at + 10), /dd-item--on/, "поточна ітерація не позначена");
});

/* Чужа ітерація мусить бути ВИДНО чужою, а не лише в title: дизайнер
   дізнається про межу до того, як почав у ній працювати, а не після.

   ⛔ Асерти РОЗРІЗАНІ на крошку й дропдаун, і це не педантизм. Перша редакція
   цього тесту шукала імʼя, мітку й походження по ВСЬОМУ HTML — а кожен із цих
   рядків малюється ДВІЧІ (у крошці й у пункті переліку). Ревʼю довело
   мутаціями, що мітку чужої в дропдауні й підпис автора в ньому можна було
   видалити ПОВНІСТЮ, і тест лишався зеленим. Охоронець, який не може впасти,
   гірший за відсутній. */
const iterParts = (h) => {
  const at = h.indexOf('<div class="dd dd--iters">');
  assert.ok(at > 0, "дропдауна ітерацій немає — різати нічого");
  return { crumb: h.slice(0, at), dd: h.slice(at) };
};

const FOREIGN = {
  openDd: "iter", iterId: "it5", iterLabel: "Іт.5", iterNote: "",
  iterAuthor: "Ольга Сидорук", iterMine: false, iterOrigin: { it: "it3" },
  iterList: [{ id: "it5", label: "Іт.5", note: "", author: "Ольга Сидорук",
               mine: false, origin: { it: "it3" } }],
};

test("КРОШКА чужої ітерації підписана автором і помічена", () => {
  const st = S(FOREIGN);
  const { crumb } = iterParts(barHTML(barModel(st), st));
  /* Імені автора ВИДИМИМ текстом у крошці нема (лише в title-підказці): власник просив — «ітерація та її назва». */
  const visible = crumb.replace(/ title="[^"]*"/g, "").replace(/<[^>]*>/g, " ");
  assert.doesNotMatch(visible, /Ольга Сидорук/, "імʼя автора видно в крошці");
  assert.match(crumb, /title="[^"]*Ольга Сидорук/, "title-підказка мусить лишити автора");
  assert.match(crumb, /crumb--foreign/, "крошка не помічена як чужа");
  /* Пунктирна рамка без пояснення — загадка, а не сигнал. */
  assert.match(crumb, /працювати у своїй/,
    "підказки «що це значить» у крошці немає");
  assert.match(crumb, /в автора це Іт\.3/, "походження в підказці не назване");
});

test("ПУНКТ ПЕРЕЛІКУ чужої ітерації теж підписаний і помічений", () => {
  const st = S(FOREIGN);
  const { dd } = iterParts(barHTML(barModel(st), st));
  assert.match(dd, /class="it-who" title="Ольга Сидорук/, "у переліку автора (кружок з підказкою) не видно");
  assert.doesNotMatch(dd, /dd-sub">·/, "підпису автора під рядком бути не мусить");
  assert.match(dd, /dd-item--foreign/, "пункт переліку не помічений як чужий");
  assert.match(dd, /Іт\.3/, "походження («в автора це Іт.3») у переліку немає");
});

test("своя ітерація мітки чужої не має ніде", () => {
  const st = S({
    openDd: "iter", iterId: "it6", iterAuthor: "Lead", iterMine: true,
    iterList: [{ id: "it6", label: "Іт.6", note: "", author: "Lead", mine: true }],
  });
  const h = barHTML(barModel(st), st);
  const { crumb, dd } = iterParts(h);
  assert.ok(!/crumb--foreign/.test(crumb), "своя крошка помічена як чужа");
  assert.ok(!/dd-item--foreign/.test(dd), "свій пункт переліку помічений як чужий");
  assert.ok(!/Lead/.test(crumb), "автор у крошці");
  assert.doesNotMatch(dd, /Lead|it-who/, "свій рядок кружка автора не має");
});

/* Гейт превʼю — НЕ захист, і смуга мусить це казати саме там, де людина
   копіює посилання.

   Перевірено по коду 14.09.2026: `gate_html(tid, pw)` вшиває пароль
   JS-літералом і порівнює `value===P`, ключ sessionStorage — `<tid>_auth`
   (тобто id задачі теж лежить у джерелі сторінки), а `publish/manifest.json`
   і сторінки макета віддаються статикою без жодної перевірки. Прямий GET на
   маніфест повертає назву задачі, тікет і нотатки ітерацій.

   Ризик не в тому, що глядач побачить слово «захищено», а в тому, що ДИЗАЙНЕР
   у це повірить і відправить посилання туди, куди не можна. Тому правда
   стоїть у дропдауні публікації — поруч із «Скопіювати посилання». */
test("дропдаун публікації не обіцяє захисту, а каже, чим гейт є насправді", () => {
  const st = S({ openDd: "pub" });
  const h = barHTML(barModel(st), st);
  assert.match(h, /class="dd-note"/, "у дропдауні публікації немає застереження про гейт");
  assert.match(h, /публічне/, "застереження не каже головного — посилання публічне");
});

/* «В Figma» (T-41): кнопка з іконкою й підписом ярусу GitLab; вимкнена — несе
   причину в title (кнопка не дропдаун, рядка dd-why тут немає) і атрибут
   disabled, бо делегація в app.js пропускає лише `el.disabled`. */
test("«В Figma»: кнопка data-act=figma, вимкнена — з disabled і причиною", () => {
  const on = html();
  assert.match(on, /<button[^>]*data-act="figma"[^>]*>/);
  assert.match(on, /#i-figma/);
  assert.doesNotMatch(on.match(/<button[^>]*data-act="figma"[^>]*>/)[0], /disabled/);
  const off = html({ mode: "overview" }).match(/<button[^>]*data-act="figma"[^>]*>/)[0];
  assert.match(off, / disabled/);
  assert.match(off, /title="[^"]*Огляд/);
  assert.doesNotMatch(html({ mode: "flow" }), /data-act="figma"/, "у «Флоу» кнопки «В Figma» нема");
  const busy = html({ figmaBusy: true }).match(/<button[^>]*data-act="figma"[^>]*>/)[0];
  assert.match(busy, /aria-busy="true"/);
  const raw = html({ frameRaw: true }).match(/<button[^>]*data-act="figma"[^>]*>/)[0];
  assert.match(raw, / disabled/);
  assert.match(raw, /title="немає живого макета: цієї сторінки немає в «Сторінках»"/);
});

test("«В Figma» в «Огляді» без підпису, але з aria-label", () => {
  const btn = (o) => html(o).match(/<button[^>]*data-act="figma"[\s\S]*?<\/button>/)[0];
  assert.match(btn({}), /<span class="lbl-gl">В Figma<\/span>/);
  const ov = btn({ mode: "overview" });
  assert.doesNotMatch(ov, /<span/);
  assert.match(ov, /aria-label="В Figma"/);
});

/* Статус Клода з 12.10.2026 живе в острівці внизу робочої області (`island-agent.js`,
   капсула «Агент» острівця `#hud`), а не в смузі: на вузькому вікні фішка з'їдала крихти задачі й
   ітерації. Смуга не має знати про статус узагалі — навіть живий не малює фішки. */
test("у смузі статусу Клода немає ніколи — він в острівці", () => {
  const live = { state: "working", age_s: 20, note: "Іт.2", phase: "design" };
  assert.equal(barModel(S({ claude: live })).zone1.some((x) => x.id === "claude"), false);
  for (const o of [{ claude: live }, { claude: { state: "waiting", age_s: 400 } }, { homeOpen: true, claude: live }]) {
    const h = html(o);
    assert.ok(!/claude-chip|claude-island|AI працює|AI чекає/.test(h), JSON.stringify(o));
  }
});

/* Пароль превʼю в дропдауні публікації (ідея 02.09.2026). Пункт ЖИВИЙ завжди —
   задати пароль до першої публікації нормально; «новий пароль ще не в превʼю» —
   попередження, а не вимкнення. І посилання з `#k=<новий>` при старому превʼю
   вимикається: менеджер отримав би ключ, що не відкриває превʼю. */
test("пароль превʼю: свій/типовий, попередження про старий, посилання вимкнене", () => {
  const pw = (o) => {
    const st = S({ openDd: "pub", pw: "7788", ...o });
    return barHTML(barModel(st), st);
  };
  const item = (h) => h.match(/<button[^>]*data-act="pubpw"[^]*?<\/button>/)[0];
  const link = (h) => h.match(/<button[^>]*data-act="copylink"[^>]*>/)[0];
  const def = pw({ pwCustom: false });
  assert.match(item(def), /Пароль превью: 7788/);
  assert.match(item(def), /спільний типовий/);
  assert.match(item(def), /#i-lock/);
  assert.doesNotMatch(item(def), /disabled/);
  assert.match(item(pw({ pwCustom: true })), /лише на цій машині/);
  const stale = pw({ pwCustom: true, pwStale: true });
  assert.match(item(stale), /dd-item--warn/);
  assert.match(item(stale), /ще не в превью/);
  assert.doesNotMatch(item(stale), /disabled/, "пункт пароля не вимикається ніколи");
  assert.match(link(stale), / disabled/);
  assert.match(stale, /пароль змінено, а превʼю|пароль змінено, а превью/);
  assert.doesNotMatch(link(def), / disabled/);
  // Неопубліковане: причина «не опубліковано» важливіша за пароль.
  const m = barModel(S({ published: false, pwStale: true }));
  assert.equal(m.zone3.find((x) => x.id === "publish").items
    .find((x) => x.id === "copylink").whyKey, "whyNoPublish");
});

/* Тиша Teams (батч 1.52): «не знаю» не сміє виглядати як «увімкнено». */
test("Teams: вантажиться/недосяжно — вимкнений пункт із причиною; стан — чекбокс і хто", () => {
  const row = (teams) => {
    const st = S({ openDd: "pub", teams });
    return barHTML(barModel(st), st).match(/<button[^>]*data-act="teamsnotify"[^]*?<\/button>/)[0];
  };
  assert.match(row(null), / disabled/);
  assert.match(row(null), /перевіряю/);
  assert.doesNotMatch(row(null), /chk--on/);
  assert.match(row({ error: "x" }), /стан невідомий/);
  assert.doesNotMatch(row({ error: "x" }), /chk--on/);
  const on = row({ channel: "dc/blog", muted: false });
  assert.match(on, /chk--on/);
  assert.match(on, /dc\/blog/);
  assert.doesNotMatch(on, / disabled/);
  const off = row({ channel: "dc/blog", muted: true, muted_by: "k:0123456789ab", mine: false });
  assert.doesNotMatch(off, /chk--on/);
  assert.match(off, /колегою/);
  assert.doesNotMatch(off, /k:0123/, "хеш — не для людей");
  assert.match(row({ channel: "dc/blog", muted: true, muted_by: "k:x", mine: true }), /тобою/);
});

/* Сторінки без гейта (TD-37) — не «пароль змінено»: інший підпис, посилання живе. */
test("пароль превʼю: сторінки без гейта — свій підпис, посилання не вимикається", () => {
  const st = S({ openDd: "pub", pw: "1100", pwUngated: 3 });
  const h = barHTML(barModel(st), st);
  const item = h.match(/<button[^>]*data-act="pubpw"[^]*?<\/button>/)[0];
  assert.match(item, /3 стор\. превью зовсім без пароля/);
  assert.doesNotMatch(item, /ще не в превью/);
  assert.doesNotMatch(h.match(/<button[^>]*data-act="copylink"[^>]*>/)[0], / disabled/);
});

/* Помилка читання списку задач на екрані «Задачі» не ховається: саме тут
   список є змістом екрана, і мовчання було б найгіршим місцем. */
test("екран «Задачі»: помилка tasks.json лишається видимою", () => {
  const o = { homeOpen: true, tasksErr: true };
  assert.ok(barModel(S(o)).error, "модель втратила помилку в стані «Задачі»");
  assert.match(html(o), /class="errbar"/, "смуги помилки немає в розмітці");
  assert.ok(!/class="errbar"/.test(html({ homeOpen: true })), "смуга помилки без помилки");
});

/* ── простори (Deai 1.0, етап 1) ──────────────────────────────────────────────
   Фішка простору — `data-dd="space"` (делегація смуги відкриває дропдауни за
   `data-dd`), а не `data-act`: клік має відкрити перелік, не виконати дію. Без
   `space` у моделі фішки нема ВЗАГАЛІ. Окремо — пастка, яку знайшов огляд
   плану: `zoneGl`/`zonePublish` читали `c.labelTier`/`c.published` з `undefined`
   і кидали, коли модель (простір без інтеграцій) цих контролів не віддає. */
const SPACES = [
  { id: "liga", name: "ЛІГА", color: "space-1", path: "/w/liga", tasks: 12, available: true },
  { id: "p", name: "P", color: "space-2", path: "/w/p", tasks: 1, available: true },
  { id: "gone", name: "G", color: "space-3", path: "/w/gone", tasks: 0, available: false },
];
const NO_ROLES = { publish: null, tokens: null, comments: null, vcs: null, notify: null, dashboard: null, tracker: null };
const SP = (o = {}) => ({ id: "p", name: "P", color: "space-2", capabilities: NO_ROLES, ...o });
const chip = (h) => /<button[^>]*data-dd="space"[\s\S]*?<\/button>/.exec(h)?.[0];

test("простір без ролей: розмітка не кидає, без GitLab і публікації, Figma лишається", () => {
  let h;
  assert.doesNotThrow(() => { h = html({ space: { capabilities: NO_ROLES } }); });
  assert.doesNotMatch(h, /data-dd="gl"/);
  assert.doesNotMatch(h, /data-act="publish"/);
  assert.doesNotMatch(h, /data-dd="pub"/);
  assert.match(h, /data-act="figma"/, "«В Figma» не залежить від зовнішніх служб");
  assert.equal((h.match(/class="zone /g) || []).length, 3, "три зони лишились");
});

test("простір без інтеграцій: відкриті дропдауни GitLab/публікації не кидають (стан від колишнього екрана)", () => {
  for (const openDd of ["gl", "pub"]) {
    const st = S({ space: SP(), openDd });
    assert.doesNotThrow(() => barHTML(barModel(st), st), openDd);
  }
});

test("фішка простору: data-dd=space, кольорова крапка зі змінної, назва, шеврон", () => {
  const h = html({ homeOpen: true, space: SP() });
  const c = chip(h);
  assert.ok(c, "фішки data-dd=space немає");
  assert.match(c, /class="space-dot"[^>]*style="background:var\(--space-2\)"/);
  assert.match(c, />P</, "назви простору немає у фішці");
  assert.match(c, /<svg/, "шеврона/стрілки дропдауна немає");
  assert.match(c, /aria-haspopup="true"/);
  assert.match(c, /aria-expanded="false"/);
  assert.ok(!/data-act=/.test(c), "фішка відкриває дропдаун, а не виконує дію");
});

test("фішка простору: повна назва — у `title` (довга обрізається трикрапкою), екранована", () => {
  const long = "Дуже довга назва простору клієнта «Альфа» & Co";
  const c = chip(html({ homeOpen: true, space: SP({ name: long }) }));
  assert.match(c, /data-dd="space" title="Дуже довга назва простору клієнта «Альфа» &amp; Co"/);
  const evil = chip(html({ homeOpen: true, space: SP({ name: '"><img src=x onerror=alert(1)>' }) }));
  assert.doesNotMatch(evil, /<img/, "назва з даних не стала тегом");
  assert.match(evil, /title="&quot;&gt;&lt;img/);
});

test("фішка на екрані «Задачі» стоїть ПЕРЕД крошкою сторінки", () => {
  const h = html({ homeOpen: true, space: SP() });
  const sp = h.indexOf('data-dd="space"');
  const crumbs = h.indexOf('class="crumbs"');
  assert.ok(sp !== -1 && crumbs !== -1);
  assert.ok(sp < crumbs, "порядок: простір → крошка");
});

test("без `space` фішки нема ніде; а в смузі задачі її нема й з `space` (простір каже вкладка)", () => {
  assert.doesNotMatch(html({ space: SP() }), /data-dd="space"|space-dot/);
  assert.doesNotMatch(html(), /data-dd="space"/);
  assert.doesNotMatch(html({ homeOpen: true }), /data-dd="space"/);
  assert.doesNotMatch(html({ homeOpen: true, space: null }), /space-dot/);
});

test("на екрані «Задачі» фішка є — це той самий перемикач, а не крошка", () => {
  const h = html({ space: SP(), homeOpen: true });
  assert.ok(chip(h), "на екрані «Задачі» фішки нема");
  assert.ok(h.indexOf('data-dd="space"') < h.indexOf("crumb--flat"), "фішка перед крошкою «Задачі»");
});

test("назва простору екранується: <b> не стає тегом, лапка не виходить з атрибута", () => {
  const evil = '<b>x</b>" onclick="alert(1)';
  const h = html({ homeOpen: true, space: SP({ name: evil }) });
  assert.doesNotMatch(h, /<b>x<\/b>/, "назва стала розміткою");
  assert.match(chip(h), /&lt;b&gt;x&lt;\/b&gt;/);
  assert.doesNotMatch(h, /onclick="alert/, "лапка вийшла з атрибута");
});

test("колір: лише space-1…6; усе інше — space-1, а не довільний CSS у style", () => {
  const dot = (color) => /class="space-dot"[^>]*style="([^"]*)"/.exec(chip(html({ homeOpen: true, space: SP({ color }) })))[1];
  assert.equal(dot("space-4"), "background:var(--space-4)");
  for (const bad of ["red", "space-2);position:fixed;(", "space-9", undefined]) {
    assert.equal(dot(bad), "background:var(--space-1)", String(bad));
  }
});

test("дропдаун просторів: закритий — нема; відкритий — перелік із ✓, підписом і діями", () => {
  assert.doesNotMatch(html({ homeOpen: true, space: SP(), spaces: SPACES }), /Простори/);
  const h = html({ homeOpen: true, space: SP(), spaces: SPACES, openDd: "space" });
  assert.match(chip(h), /aria-expanded="true"/);
  assert.match(h, /class="dd-head">Простори</);
  const rows = [...h.matchAll(/<button[^>]*data-act="space"[^>]*>[\s\S]*?<\/button>/g)].map((m) => m[0]);
  assert.equal(rows.length, 3, "рядок на кожен простір");
  assert.match(rows[0], /data-val="liga"/);
  assert.match(rows[0], /12 задач · \/w\/liga/);
  assert.match(rows[0], /style="background:var\(--space-1\)"/);
  assert.doesNotMatch(rows[0], /dd-item--on/, "✓ не на поточному");
  assert.doesNotMatch(rows[0], /dd-marks/, "галочка не на поточному");
  assert.match(rows[1], /data-val="p"/);
  assert.match(rows[1], /dd-item--on/, "поточний простір без позначки");
  assert.match(rows[1], /1 задача · \/w\/p/);
  assert.match(rows[1], /dd-marks">\s*<svg/, "галочки у поточного нема");
  assert.match(h, /data-act="spacenew"[\s\S]*?Новий простір…/);
  assert.match(h, /data-act="spaceedit"[\s\S]*?Назва й колір…/);
});

/* Вхід на екран «Підключення» (етап 3a): пункт у футері дропдауна, ПІСЛЯ «Назва й колір…». Той самий `ddItem`, що
   решта футера, — тому roving focus по `.dd--spaces .dd-item` бере його сам. Пункт лише в ВІДКРИТОМУ дропдауні:
   закрита смуга (а з нею й ЛІГА-golden) лишається побайтно та сама. */
test("дропдаун просторів: «Налаштування…» після «Назва й колір…»", () => {
  const h = html({ homeOpen: true, space: SP(), spaces: SPACES, openDd: "space" });
  assert.match(h, /data-act="spaceedit"[\s\S]*?<\/button>\s*<button[^>]*data-act="conn"[\s\S]*?Налаштування…/);
  const conn = /<button[^>]*data-act="conn"[\s\S]*?<\/button>/.exec(h)?.[0];
  assert.match(conn, /<svg/, "пункт без іконки");
  assert.equal((h.match(/data-act="conn"/g) || []).length, 1, "пункт один");
  assert.doesNotMatch(html({ homeOpen: true, space: SP(), spaces: SPACES }), /data-act="conn"/, "закритий дропдаун пункту не несе");
  assert.match(html({ homeOpen: true, space: SP(), openDd: "space" }), /data-act="conn"/, "без переліку просторів пункт теж є");
});

/* Клавіатурний roving по дропдауну просторів іде за `.dd--spaces .dd-item` (`app.js`, `rovingIndex`): пункт без цього
   класу випав би зі стрілок. Тож «Підключення…» мусить бути саме `ddItem`, а не окремою кнопкою. */
test("дропдаун просторів: «Налаштування…» — `dd-item` у `.dd--spaces`, тож клавіатурний roving його бере", () => {
  const h = html({ homeOpen: true, space: SP(), spaces: SPACES, openDd: "space" });
  const conn = /<button[^>]*data-act="conn"[^>]*>/.exec(h)?.[0];
  assert.ok(conn, "пункту нема");
  assert.match(conn, /class="[^"]*\bdd-item\b[^"]*"/, "пункт без `dd-item` випадає з клавіатурного roving");
  const dd = /<div class="dd dd--spaces">[\s\S]*$/.exec(h)?.[0];
  assert.ok(dd && dd.includes('data-act="conn"'), "пункт не всередині `.dd--spaces`");
  /* Той самий рід, що решта футера: «Новий простір…» й «Назва й колір…» теж `dd-item`, і roving (`.dd--spaces .dd-item`)
     бачить усі три рядки футера підряд. */
  const rows = [...dd.matchAll(/<button[^>]*class="([^"]*)"[^>]*data-act="(spacenew|spaceedit|conn)"/g)];
  assert.deepEqual(rows.map((m) => m[2]), ["spacenew", "spaceedit", "conn"], "порядок футера");
  for (const m of rows) assert.match(m[1], /\bdd-item\b/, m[2]);
});

/* На самій сторінці «Підключення» пункт нічого б не робив — той самий принцип, що в ⌘K (`space-conn` там теж
   прихований). На «Задачах» і на смузі задачі він є: ведуть ВІД них. Лише рівно `homePage === "conn"`. */
test("дропдаун просторів: «Налаштування…» нема на самій сторінці «Налаштування», є скрізь, де ведуть на неї", () => {
  const on = (o) => /data-act="conn"/.test(html({ homeOpen: true, space: SP(), spaces: SPACES, openDd: "space", ...o }));
  assert.equal(on({ homeOpen: true, homePage: "conn" }), false, "на сторінці — пункт, що нічого не робить");
  assert.equal(on({ homeOpen: true, homePage: "tasks" }), true, "на «Задачах» пункт є");
  assert.equal(on({ homeOpen: true }), true, "оверлей без homePage — як «Задачі»");
  assert.equal(on({}), true, "на смузі задачі пункт є");
  assert.equal(on({ homePage: null }), true, "поза оверлеєм (`barState` дає null) пункт є");
  /* Решта футера на сторінці лишається: ховається лише те, що тут безглузде. */
  const h = html({ space: SP(), spaces: SPACES, openDd: "space", homeOpen: true, homePage: "conn" });
  assert.match(h, /data-act="spacenew"/);
  assert.match(h, /data-act="spaceedit"/);
  assert.match(h, /data-act="space"/);
});

test("дропдаун просторів: «Settings…» англійською", () => {
  setLang("en");
  try {
    assert.match(html({ homeOpen: true, space: SP(), spaces: SPACES, openDd: "space" }), /data-act="conn"[\s\S]*?Settings…/);
  } finally { setLang("uk"); }
});

/* Смуга на сторінці «Налаштування»: склад як на «Задачах», крошка інша. Плоска крошка — не кнопка; «Назад» і логотипа
   тут нема (вихід — логотип у рядку вкладок). */
test("смуга на сторінці «Налаштування»: фішка простору й плоска крошка", () => {
  const h = html({ space: SP(), homeOpen: true, homePage: "conn", taskId: "t1" });
  assert.match(h, /crumb crumb--flat[\s\S]*?Налаштування</);
  assert.doesNotMatch(h, /<span class="txt">Задачі</);
  assert.doesNotMatch(h, /data-act="back"|data-act="home"/);
  /* Екран, а не смуга задачі: зони 2 і 3 порожні, як на «Задачах». */
  assert.equal((h.match(/class="zone /g) || []).length, 3);
  assert.doesNotMatch(h, /data-act="figma"|data-act="publish"|data-dd="iter"/);
  assert.ok(h.indexOf('data-dd="space"') < h.indexOf("crumb--flat"), "фішка перед крошкою");
  /* Іконка крошки — `sliders` (та сама, що в дропдауні й палітрі), а не `grid` «Задач». */
  const flat = (x) => /<span class="crumb crumb--flat crumb--page">[\s\S]*?<\/span><\/span>/.exec(x)[0];
  const tasks = flat(html({ space: SP(), homeOpen: true, taskId: "t1" }));
  assert.match(flat(h), /#i-sliders/);
  assert.doesNotMatch(flat(h), /#i-grid/);
  assert.match(tasks, /#i-grid[\s\S]*Задачі</, "крошка «Задач» змінилась");
});

/* Смуга на сторінці майстра (етап 3b): плоска крошка «Новий простір» з іконкою `plus`; жодної фішки простору й кнопки
   «назад до задачі» (модель їх не дає — розмітка не малює). Дві перевірки: на готовій моделі (контракт `crumb-wiz`) і наскрізно
   через `barModel` (склад, який справді збирає застосунок). */
test("крошка майстра: іконка plus і «Новий простір», жодної фішки простору й кнопки «назад»", () => {
  const model = { zone1: [{ id: "crumb-wiz", tier: 0, labelKey: "wzCrumb" }], zone2: [], zone3: [] };
  const h = barHTML(model, {});
  assert.match(h, /<span class="crumb crumb--flat crumb--page">[\s\S]*?#i-plus[\s\S]*?<span class="txt">Новий простір<\/span>/);
  assert.doesNotMatch(h, /data-act="back"/);
  assert.doesNotMatch(h, /space-chip/);
  /* Це «головний» склад оверлею: зони 2 і 3 порожні, жодного контрола задачі. */
  assert.equal((h.match(/class="zone /g) || []).length, 3);
  assert.doesNotMatch(h, /data-act="figma"|data-act="publish"|data-dd="iter"|data-dd="task"/);
});

test("смуга на сторінці майстра: з простором і задачею в стані — без фішки й «назад», лише крошка «Новий простір»", () => {
  const h = html({ space: SP(), spaces: SPACES, homeOpen: true, homePage: "wiz", taskId: "t1" });
  assert.match(h, /<span class="crumb crumb--flat crumb--page">[\s\S]*?#i-plus[\s\S]*?<span class="txt">Новий простір<\/span>/);
  assert.doesNotMatch(h, /data-dd="space"/, "фішка простору на майстрі");
  assert.doesNotMatch(h, /data-act="back"|data-act="home"|data-act="palette"/, "контролів рядка вкладок у смузі нема");
  assert.doesNotMatch(h, /<span class="txt">Задачі<\/span>|<span class="txt">Підключення<\/span>/, "чужа крошка");
  /* Англійською крошка — своє слово. */
  setLang("en");
  try {
    assert.match(html({ space: SP(), homeOpen: true, homePage: "wiz" }), /<span class="txt">New space<\/span>/);
  } finally { setLang("uk"); }
  /* Свідок: на «Задачах» із тим самим станом фішка є. */
  assert.match(html({ space: SP(), spaces: SPACES, homeOpen: true, taskId: "t1" }), /data-dd="space"/);
});

/* Крошка сторінки оверлею («Задачі», «Підключення», «Новий простір») має модифікатор `crumb--page`: за ним CSS знімає ліміт
   110px, що перебивав `.crumb{max-width:260px}` і стискав іконку до 0px. Модифікатор — ЛИШЕ на цих крошках: смуга задачі
   (канвас) й зовнішня оболонка превʼю (`ext-bar.js`) лишаються з розміткою, яка була. */
test("крошка сторінки оверлею має `crumb--page` — на «Задачах», «Підключенні» й майстрі; смуга задачі його не має", () => {
  for (const homePage of [undefined, "tasks", "conn", "wiz"]) {
    const h = html({ space: SP(), homeOpen: true, homePage, taskId: "t1" });
    assert.equal((h.match(/class="crumb crumb--flat crumb--page"/g) ?? []).length, 1, `homePage=${String(homePage)}`);
  }
  const task = html({ space: SP(), taskId: "t1" });
  assert.doesNotMatch(task, /crumb--page/, "смуга задачі не повинна мати модифікатор сторінки");
  assert.doesNotMatch(html({ taskId: "t1" }), /crumb--page/);
});

test("дропдаун просторів: недоступний простір приглушений, не вимкнений, і каже чому", () => {
  const h = html({ homeOpen: true, space: SP(), spaces: SPACES, openDd: "space" });
  const gone = /<button[^>]*data-val="gone"[\s\S]*?<\/button>/.exec(h)[0];
  assert.match(gone, /dd-item--muted/);
  assert.doesNotMatch(gone, / disabled/, "вимкнений пункт не клікнути — а перейти й побачити причину треба");
  assert.match(gone, /файл задач недоступний/);
  assert.doesNotMatch(gone, /0 задач/, "«0 задач» про недоступний простір — брехня");
});

test("дропдаун просторів: назви й шляхи з реєстру екрануються", () => {
  const spaces = [{ id: "e", name: "<img src=x onerror=1>", color: "space-1", path: '"><script>', tasks: 1 }];
  const h = html({ homeOpen: true, space: SP({ id: "e" }), spaces, openDd: "space" });
  assert.doesNotMatch(h, /<img src=x/);
  assert.doesNotMatch(h, /<script>/);
});

test("дропдаун просторів без переліку не падає: лише дії «Новий…» і «Назва й колір…»", () => {
  const h = html({ homeOpen: true, space: SP(), openDd: "space" });
  assert.match(h, /data-act="spacenew"/);
  assert.match(h, /data-act="spaceedit"/);
  assert.doesNotMatch(h, /data-act="space"/);
});

test("дропдаун просторів у англійському інтерфейсі — англійською", () => {
  setLang("en");
  try {
    const h = html({ homeOpen: true, space: SP(), spaces: SPACES, openDd: "space" });
    assert.match(h, /class="dd-head">Spaces</);
    assert.match(h, /12 tasks · \/w\/liga/);
    assert.match(h, /1 task · \/w\/p/);
    assert.match(h, /New space…/);
  } finally { setLang("uk"); }
});

/* Друга точка, де реєстр просторів стає `style=`: колір РЯДКА дропдауна (перша —
   крапка фішки). Реєстр правлять руками, `esc` лишає цілими лапки, але не `;` —
   тож без токена в рядок літав би довільний CSS. `data-val` — id простору, теж
   із реєстру: його екранування не повинно залежати від того, що в `title`. */
test("дропдаун просторів: колір рядка йде крізь токен, id в data-val екранований", () => {
  const evil = [{
    id: '"><script>', name: "<b>x</b>", color: "space-2);position:fixed;(", path: "/p", tasks: 1,
  }];
  const h = html({ homeOpen: true, space: SP({ id: "p" }), spaces: evil, openDd: "space" });
  const row = /<button[^>]*data-act="space"[^>]*>[\s\S]*?<\/button>/.exec(h)?.[0];
  assert.ok(row, "рядок простору не знайдено");
  assert.deepEqual([...row.matchAll(/style="([^"]*)"/g)].map((m) => m[1]), ["background:var(--space-1)"],
    "колір рядка — рівно токен space-1, ніякого стороннього CSS");
  assert.doesNotMatch(h, /position:fixed/);
  assert.match(row, /data-val="&quot;&gt;&lt;script&gt;"/);
  assert.doesNotMatch(h, /<script>|<b>x<\/b>/);
});

/* `aria-current` на поточному рядку: клас `dd-item--on` оком видно, читач його не
   чує. Рішення ревʼю Task 6 (план, Додаток Б): рядки лишаються `ddItem`, а Task 7
   дає roving focus по `.dd--spaces .dd-item`. */
test("дропдаун просторів: aria-current лише на поточному рядку; решта дропдаунів без нього", () => {
  const h = html({ homeOpen: true, space: SP(), spaces: SPACES, openDd: "space" });
  const rows = [...h.matchAll(/<button[^>]*data-act="space"[^>]*>/g)].map((m) => m[0]);
  assert.equal(rows.length, 3);
  assert.doesNotMatch(rows[0], /aria-current/);
  assert.match(rows[1], /data-val="p"[^>]*aria-current="true"/);
  assert.doesNotMatch(rows[2], /aria-current/);
  assert.equal((h.match(/aria-current/g) || []).length, 1, "поточний — один на весь дропдаун");
  // `current` — необовʼязковий параметр `ddItem`: решта дропдаунів його не знає
  const iterList = [{ id: "it1", label: "Іт.1", note: "перша", pub: true, onGl: false }];
  for (const openDd of ["iter", "gl", "pub", "more"]) {
    assert.doesNotMatch(html({ homeOpen: true, openDd, iterList, gl: "behind" }), /aria-current/, openDd);
  }
});

test("дропдаун просторів: роздільник перед «Новий простір…» є з переліком і нема без нього", () => {
  const withList = html({ homeOpen: true, space: SP(), spaces: SPACES, openDd: "space" });
  assert.match(withList,
    /data-val="gone"[\s\S]*?<\/button>\s*<div class="dd-sep"><\/div>\s*<button[^>]*data-act="spacenew"/);
  assert.doesNotMatch(html({ homeOpen: true, space: SP(), openDd: "space" }), /dd-sep/, "порожній перелік — роздільника нема");
});

/* Снапшот-страж: простір З інтеграціями змінює смугу рівно на фішку — ні байтом
   більше. Це те, що береже ЛІГА (legacy-простір) від випадкових змін розмітки. */
test("розмітка зі space = розмітка без space мінус блок фішки — побайтно (екрани оверлею); смуга задачі від space не залежить", () => {
  const stripChip = (h) => h.replace(/<div class="ddhost space-h">[\s\S]*?<\/div>/, "");
  const iterList = [{ id: "it1", label: "Іт.1", note: "перша", pub: true, onGl: false }];
  const sp = { id: "p", name: "P", color: "space-2" };
  for (const o of [{ homeOpen: true }, { homeOpen: true, homePage: "conn" }, { homeOpen: true, tasksErr: true }]) {
    const withSpace = html({ ...o, space: sp });
    assert.ok(chip(withSpace), `фішки нема: ${JSON.stringify(o)}`);
    assert.equal(stripChip(withSpace), html(o), `розмітка розійшлась: ${JSON.stringify(o)}`);
  }
  for (const o of [{}, { openDd: "pub" }, { openDd: "gl", gl: "behind" },
    { openDd: "iter", iterList }, { openDd: "more" }, { hasIteration: false }, { tasksErr: true }]) {
    assert.equal(html({ ...o, space: sp }), html(o), `смуга задачі змінилась від space: ${JSON.stringify(o)}`);
  }
});

/* Розмітка фішки й дропдауна збалансована: рядок із шаблону легко лишає
   незакриту `<button>`, а тести, що шукають `<button…</button>` регекспом, цього
   не помічають — вони «дочитують» до чужого закривального тега. */
test("розмітка зі space збалансована: кожен <button> і <div> закрито", () => {
  const iterList = [{ id: "it1", label: "Іт.1", note: "перша", pub: true, onGl: false }];
  for (const o of [{}, { openDd: "space" }, { openDd: "space", spaces: SPACES }, { homeOpen: true },
    { homeOpen: true, openDd: "space", spaces: SPACES }, { openDd: "iter", iterList }]) {
    const h = html({ space: SP(), ...o });
    for (const tag of ["button", "div"]) {
      assert.equal((h.match(new RegExp(`<${tag}[\\s>]`, "g")) || []).length,
        (h.match(new RegExp(`</${tag}>`, "g")) || []).length, `<${tag}> не збалансовано: ${JSON.stringify(o)}`);
    }
  }
});

/* ── публікація за `capabilities.publish` (модулі 2а, Task 8) ─────────────────
   Розмітка читає те, що віддала модель: простір без інтеграцій з модулем публікації
   має кнопку «Опублікувати» і дропдаун — без GitLab, пароля ЛІГА, Teams і
   застереження про «публічність» ЛІГА-посилання (воно про зовнішній URL). Підпис
   «локально» — на «Відкрити» й «Скопіювати». */
const CAPS_SP = (publish, o = {}) => ({
  id: "p", name: "P", color: "space-2", capabilities: { ...NO_ROLES, publish, tokens: null }, ...o,
});
const LIGA_SP = (o = {}) => ({ id: "p", name: "P", color: "space-2", capabilities: { publish: "vercel-publish", tokens: null },
  compat: { publish: "design-canvas" }, ...o });
const btn = (h, act) => (h.match(new RegExp(`<button[^>]*data-act="${act}"[^]*?</button>`)) || [null])[0];

test("модуль публікації без ролей vcs/notify: кнопка й дропдаун публікації є, GitLab нема", () => {
  const h = html({ space: CAPS_SP("static-publish"), openDd: "pub", teams: null });
  assert.ok(btn(h, "publish"), "кнопки «Опублікувати» нема");
  assert.match(h, /data-dd="pub"/);
  assert.doesNotMatch(h, /data-dd="gl"/);
  for (const act of ["togglepub", "openpreview", "copylink"]) assert.ok(btn(h, act), `${act} не намальовано`);
  for (const act of ["teamsnotify", "pubpw"]) assert.equal(btn(h, act), null, `${act} не мусить бути без ЛІГА`);
  assert.doesNotMatch(h, /class="dd-note"/, "застереження про публічне ЛІГА-посилання тут не про те");
  assert.doesNotMatch(h, /перевіряю/, "вічного «перевіряю стан» нема");
});

test("ЛІГА-простір: застереження про публічність і пароль — на місці", () => {
  const h = html({ space: LIGA_SP(), openDd: "pub", pw: "1100", teams: { channel: "c", muted: false } });
  assert.match(h, /class="dd-note"/);
  assert.ok(btn(h, "pubpw"));
  assert.ok(btn(h, "teamsnotify"));
  assert.match(h, /data-dd="gl"/);
});

test("простір без постачальника публікації: ні кнопки, ні дропдауна публікації (і розмітка не кидає)", () => {
  let h;
  assert.doesNotThrow(() => { h = html({ space: CAPS_SP(null), openDd: "pub" }); });
  assert.equal(btn(h, "publish"), null);
  assert.doesNotMatch(h, /data-dd="pub"/);
  assert.ok(btn(h, "figma"), "«В Figma» лишається");
});

test("локальна публікація: підпис «локально» (з часом) на «Відкрити», адреса канваса на «Скопіювати»", () => {
  const h = html({ space: CAPS_SP("static-publish"), openDd: "pub", pubLocal: true, pubWhen: "5 хв тому" });
  assert.match(btn(h, "openpreview"), /локально · 5 хв тому/);
  assert.match(btn(h, "copylink"), /локально/);
  assert.doesNotMatch(btn(h, "openpreview"), /disabled/);
  const plain = html({ space: CAPS_SP("static-publish"), openDd: "pub" });
  assert.doesNotMatch(btn(plain, "openpreview"), /локально/);
});

test("локальна публікація англійською: «local» без сирого ISO", () => {
  setLang("en");
  try {
    const h = html({ space: CAPS_SP("static-publish"), openDd: "pub", pubLocal: true, pubWhen: "5 min ago" });
    assert.match(btn(h, "openpreview"), /local · 5 min ago/);
    assert.doesNotMatch(h, /\d{4}-\d\d-\d\dT/);
  } finally { setLang("uk"); }
});

test("розмітка публікації модулем збалансована: кожен <button> і <div> закрито", () => {
  const h = html({ space: CAPS_SP("static-publish"), openDd: "pub", pubLocal: true, pubWhen: "щойно" });
  for (const tag of ["button", "div"]) {
    assert.equal((h.match(new RegExp(`<${tag}[\\s>]`, "g")) || []).length,
      (h.match(new RegExp(`</${tag}>`, "g")) || []).length, `<${tag}> не збалансовано`);
  }
});

/* ── публікація на свій Vercel (2b-1, Task 3): застереження в дропдауні ───────────────────────
   Модель дає `notes` (`bar-model.js`), розмітка малює кожне як `.dd-note` — того самого стилю, що застереження ЛІГА,
   але з власним модифікатором, щоб тести ЛІГА-застереження (`class="dd-note"` дослівно) лишились про нього. */
const NOTE_RE = (id) => new RegExp(`<div class="dd-note dd-note--${id}">([^<]*)</div>`);

test("Vercel без пароля: дропдаун публікації має застереження «превʼю публічне» (текст зі словника)", () => {
  setLang("uk");
  const h = html({ space: CAPS_SP("vercel-publish"), openDd: "pub", pubGate: false });
  const m = NOTE_RE("public").exec(h);
  assert.ok(m, "застереження немає в розмітці");
  assert.equal(m[1], t("publishPublicWarn"));
  assert.doesNotMatch(h, /dd-note--stale/);
  assert.doesNotMatch(h, /class="dd-note"/, "застереження ЛІГА тут нема");
});

test("Vercel: пароль змінено — «перепублікуйте» окремим застереженням", () => {
  setLang("uk");
  const h = html({ space: CAPS_SP("vercel-publish"), openDd: "pub", pubGate: true, pubGateStale: true });
  assert.equal(NOTE_RE("stale").exec(h)?.[1], t("publishGateStale"));
  assert.doesNotMatch(h, /dd-note--public/);
});

test("Vercel: без `publish_gate` у відповіді (чи з паролем) — жодного застереження", () => {
  for (const o of [{}, { pubGate: true }, { pubGate: undefined, pubGateStale: undefined }]) {
    const h = html({ space: CAPS_SP("vercel-publish"), openDd: "pub", ...o });
    assert.doesNotMatch(h, /dd-note/, JSON.stringify(o));
  }
});

test("застереження Vercel — англійською, коли мова en", () => {
  setLang("en");
  try {
    const h = html({ space: CAPS_SP("vercel-publish"), openDd: "pub", pubGate: false, pubGateStale: true });
    assert.equal(NOTE_RE("public").exec(h)?.[1], t("publishPublicWarn"));
    assert.match(NOTE_RE("public").exec(h)[1], /public/);
    assert.match(NOTE_RE("stale").exec(h)[1], /republish/);
  } finally { setLang("uk"); }
});

test("ЛІГА: `pubGate: false` у стані не дає модульних застережень — лишається одне `dd-note` про публічність ЛІГА", () => {
  setLang("uk");
  const h = html({ space: LIGA_SP(), openDd: "pub", pubGate: false, pubGateStale: true });
  assert.equal((h.match(/class="dd-note"/g) || []).length, 1);
  assert.doesNotMatch(h, /dd-note--/);
});

test("static-publish: сервер полів не дає — у дропдауні жодного `dd-note` (розмітка як у 0.2.0)", () => {
  setLang("uk");
  const h = html({ space: CAPS_SP("static-publish"), openDd: "pub" });
  assert.doesNotMatch(h, /dd-note/);
});

test("застереження малюються лише у відкритому дропдауні й не ламають баланс тегів", () => {
  setLang("uk");
  const closed = html({ space: CAPS_SP("vercel-publish"), pubGate: false });
  assert.doesNotMatch(closed, /dd-note/);
  const h = html({ space: CAPS_SP("vercel-publish"), openDd: "pub", pubGate: false, pubGateStale: true });
  for (const tag of ["div", "button", "span"]) {
    assert.equal((h.match(new RegExp(`<${tag}[\\s>]`, "g")) || []).length, (h.match(new RegExp(`</${tag}>`, "g")) || []).length, tag);
  }
});

/* ── Пігулка оновлення й «Відгук» (0.25.0) ────────────────────────────────
   Обидва переїхали зі смуги: пігулка — в рядок вкладок (`tabs-view.js`, її розмітка — `update-view.js`), «Відгук» — в острівець
   (`island.js`). Присутність `update` у стані смугу не міняє. */
const UPD = { current: "0.1.0", latest: "0.2.0", available: true, state: "ok", checked_at: 1, boot: "a", restart_failed: false };

test("оновлення в стані не міняє розмітку смуги (пігулка й «Відгук» — не тут)", () => {
  for (const o of [{}, { homeOpen: true }, { homeOpen: true, homePage: "conn", taskId: "t1" }, { hasIteration: false }]) {
    assert.equal(html({ update: UPD, ...o }), html(o), JSON.stringify(o));
    assert.doesNotMatch(html({ update: UPD, ...o }), /data-act="update"|upd-pill|data-act="feedback"/, JSON.stringify(o));
  }
});

test("розмітка смуги збалансована за тегами", () => {
  for (const o of [{}, { homeOpen: true }]) {
    const h = html(o);
    for (const tag of ["div", "button", "span"]) {
      assert.equal((h.match(new RegExp(`<${tag}[\\s>]`, "g")) || []).length, (h.match(new RegExp(`</${tag}>`, "g")) || []).length, tag);
    }
  }
});

/* Фаза И (Р3–Р6): перелік ітерацій — рядки з «⋯», меню рядка праворуч, поле й питання на місці рядка. */
const IT = (o = {}) => S({ iterList: [
  { id: "it1", label: "Іт.1", note: "Чернетка", pub: false, onGl: false, author: "Олена Д.", mine: true },
  { id: "it2", label: "Іт.2", note: "Фільтри", pub: true, onGl: true, author: "Марта К.", mine: false, origin: { it: "it2" } },
  { id: "it3", label: "Іт.3", note: "Правки", pub: false, onGl: false, author: "Олена Д.", mine: true },
], iterId: "it3", openDd: "iter", ...o });
const itHtml = (o) => { const s = IT(o); return barHTML(barModel(s), s); };

test("фаза И (Р3): рядок — «Іт.N · назва», без підпису автора; чужа — кружок ініціалів з підказкою", () => {
  setLang("uk");
  const h = itHtml();
  assert.match(h, /<span class="dd-t">Іт\.3 · Правки<\/span>/);
  assert.doesNotMatch(h, /dd-sub">· Олена/);
  assert.match(h, /<span class="it-who" title="Марта К\. · в автора це Іт\.2 — ітерація колеги[^"]*">МК<\/span>/);
  assert.equal((h.match(/class="it-more"/g) || []).length, 3);
});

test("фаза И (Р3): під переліком лише «Нова ітерація»", () => {
  const h = itHtml();
  assert.match(h, /data-act="newit"/);
  for (const a of ["renit", "dupit", "delitask", "modact"]) assert.doesNotMatch(h, new RegExp(`data-act="${a}"`));
});

test("фаза И (Р4): меню рядка — праворуч, пункти й дії модулів над ЦІЄЮ ітерацією; єдина — «Видалити» вимкнене", () => {
  setLang("uk");
  const h = itHtml({ iterUi: { menu: "it2", ren: null, del: null }, modActs: [{ key: "notes/ping", label: "Пінг" }] });
  assert.match(h, /<div class="dd dd--itmenu" role="menu" data-for="it2">/);
  for (const a of ['data-act="itren" data-val="it2"', 'data-act="itdup" data-val="it2"', 'data-act="ithist" data-val="it2"',
    'data-act="itmodact" data-val="it2::notes\\/ping"', 'data-act="itdel" data-val="it2"']) assert.match(h, new RegExp(a));
  const one = barHTML(barModel(S({ iterList: [{ id: "it1", label: "Іт.1", note: "", mine: true }], iterId: "it1", openDd: "iter",
    iterUi: { menu: "it1", ren: null, del: null } })), S({ openDd: "iter", iterUi: { menu: "it1", ren: null, del: null } }));
  assert.match(one, /data-act="itdel" data-val="it1"[^>]*disabled/);
});

test("фаза И (Р5, Р6): поле перейменування й питання видалення стоять на місці рядка", () => {
  setLang("uk");
  const r = itHtml({ iterUi: { menu: null, ren: "it3", del: null } });
  assert.match(r, /<input id="it-ren-in" class="it-ren-in" type="text" maxlength="40" value="Правки" data-val="it3"/);
  const d = itHtml({ iterUi: { menu: null, ren: null, del: "it1" } });
  assert.match(d, /Видалити Іт\.1 · Чернетка\?/);
  assert.match(d, /data-act="itdelyes" data-val="it1"/);
  assert.match(d, /data-act="itdelno"/);
});

test("фаза И (Р4): меню не відкрите — його розмітки нема; закритий дропдаун не малює ні меню, ні поля, ні питання", () => {
  const h = itHtml({ openDd: null, iterUi: { menu: "it1", ren: "it2", del: "it3" } });
  assert.doesNotMatch(h, /dd--itmenu|it-ren-in|itdelyes|class="it-more"/);
});

test("фаза И (Р4): без дій модулів у меню рядка роздільник перед «Видалити» один, а `itmodact` немає", () => {
  const h = itHtml({ iterUi: { menu: "it1", ren: null, del: null } });
  const menu = h.slice(h.indexOf("dd--itmenu"));
  assert.doesNotMatch(menu, /itmodact/);
  assert.equal((menu.match(/dd-sep/g) || []).length, 1);
});

test("фаза И (Р3): підпис автора в назві й підказці екранується (ПІБ — дані, не розмітка)", () => {
  const h = itHtml({ iterList: [{ id: "it1", label: "Іт.1", note: 'A"<b>', author: '<i>Zed</i> Q', mine: false }], iterId: "it1" });
  assert.doesNotMatch(h, /<b>|<i>Zed/);
  assert.match(h, /A&quot;&lt;b&gt;/);
});

test("initials: перші літери двох перших слів; порожнє — «?»", () => {
  assert.equal(initials("Марта Коваль"), "МК");
  assert.equal(initials("lead"), "L");
  assert.equal(initials("  ана  бе  ве "), "АБ");
  assert.equal(initials(""), "?");
  assert.equal(initials(undefined), "?");
});

test("фаза И: меню рядка в «Огляді» не має «Історії змін» (панель живе лише в «Макеті»); у «Макеті» є", () => {
  const menu = { openDd: "iter", iterUi: { menu: "it2", ren: null, del: null } };
  assert.match(itHtml({ ...menu, mode: "layout" }), /data-act="ithist" data-val="it2"/);
  for (const mode of ["overview", "flow"]) {
    const h = itHtml({ ...menu, mode });
    assert.doesNotMatch(h, /data-act="ithist"/, mode);
    assert.match(h, /data-act="itren" data-val="it2"/, mode);
  }
});

test("Р10: «Видалити» єдиної ітерації вимкнене з причиною в title, без видимого підпису; «Нова ітерація» без підпису", () => {
  setLang("uk");
  const st = { openDd: "iter", iterUi: { menu: "it1", ren: null, del: null } };
  const one = barHTML(barModel(S({ iterList: [{ id: "it1", label: "Іт.1", note: "", mine: true }], iterId: "it1", ...st })), S(st));
  assert.match(one, /data-act="itdel" data-val="it1"[^>]*disabled title="єдина ітерація"/);
  assert.doesNotMatch(one, /dd-why/);
  assert.doesNotMatch(one, /копія обраної/);
  assert.doesNotMatch(itHtml({ openDd: "iter" }), /dd-sub/);
});

/* «Видалені» (патч після 0.36.0): розділ кошика внизу переліку ітерацій. */
const TR = [
  { trash: "it5--20261123-124000", label: "Іт.5", note: "Темна тема", deletedAt: "2026-11-23T12:40:00Z", expiresAt: "2026-11-30T12:40:00Z" },
  { trash: "it3--20261116-150000", label: "Іт.3", note: "", deletedAt: "2026-11-16T15:00:00Z", expiresAt: "2026-11-23T15:00:00Z" },
];
const NOW = Date.parse("2026-11-23T12:40:00Z");

test("«Видалені»: порожній кошик — розділу нема зовсім (ні роздільника, ні підпису)", () => {
  const a = itHtml({});
  const b = itHtml({ iterTrash: [] });
  assert.equal(a, b);
  assert.doesNotMatch(b, /it-gone|itgone/);
});

test("«Видалені»: заголовок під «Новою ітерацією», з числом; згорнутий — без рядків", () => {
  setLang("uk");
  const h = itHtml({ iterTrash: TR, now: NOW });
  assert.match(h, /<button class="dd-item it-gone-h" data-act="itgone" aria-expanded="false">/);
  assert.match(h, /<span class="dd-t">Видалені<\/span>/);
  assert.match(h, /<span class="dd-marks">2<svg/);
  assert.ok(h.indexOf('data-act="newit"') < h.indexOf('data-act="itgone"'), "розділ не під «Новою ітерацією»");
  assert.doesNotMatch(h, /class="it-gone"|data-act="itback"/);
});

test("«Видалені»: розгорнутий — рядки найсвіжіше першим, скільки лишилось, «Повернути» на слот", () => {
  setLang("uk");
  const h = itHtml({ iterTrash: TR, iterGone: true, now: NOW });
  assert.match(h, /aria-expanded="true"/);
  const backs = [...h.matchAll(/data-act="itback" data-val="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(backs, ["it5--20261123-124000", "it3--20261116-150000"]);
  assert.match(h, /<span class="it-gone-t">Іт\.5 · Темна тема<\/span>/);
  assert.match(h, /<span class="it-gone-t">Іт\.3<\/span>/);
  assert.match(h, /<span class="it-gone-s">ще 7 дн\.<\/span>/);
  assert.match(h, /<span class="it-gone-s it-gone-s--soon">ще 2 год\.<\/span>/);
  assert.match(h, /title="Іт\.5 · Темна тема — видалено \d\d\.\d\d\.2026 о \d\d:\d\d"/);
  assert.match(h, /aria-label="Повернути Іт\.5 · Темна тема">Повернути<\/button>/);
});

test("«Видалені»: закритий дропдаун розділу не малює; назва екранується", () => {
  assert.doesNotMatch(itHtml({ iterTrash: TR, iterGone: true, openDd: null }), /it-gone/);
  const h = itHtml({ iterTrash: [{ ...TR[0], note: 'A"<b>' }], iterGone: true, now: NOW });
  assert.doesNotMatch(h, /<b>/);
  assert.match(h, /A&quot;&lt;b&gt;/);
});

test("trashLeft: дні округлено, години вниз, менше години / минуле / зіпсоване — попередження", () => {
  setLang("uk");
  const at = "2026-11-30T12:00:00Z";
  const H = 3600e3;
  const end = Date.parse(at);
  assert.deepEqual(trashLeft(at, end - 7 * 24 * H), { text: "ще 7 дн.", soon: false });
  assert.deepEqual(trashLeft(at, end - 36.5 * H), { text: "ще 2 дн.", soon: false });
  assert.deepEqual(trashLeft(at, end - 24 * H), { text: "ще 1 дн.", soon: false });
  assert.deepEqual(trashLeft(at, end - 23.9 * H), { text: "ще 23 год.", soon: true });
  assert.deepEqual(trashLeft(at, end - H), { text: "ще 1 год.", soon: true });
  assert.deepEqual(trashLeft(at, end - 59 * 60e3), { text: "менше години", soon: true });
  assert.deepEqual(trashLeft(at, end + H), { text: "менше години", soon: true });
  assert.deepEqual(trashLeft("зіпсовано", end), { text: "менше години", soon: true });
  setLang("en");
  assert.deepEqual(trashLeft(at, end - 24 * H), { text: "1 day left", soon: false });
  assert.deepEqual(trashLeft(at, end - 3 * 24 * H), { text: "3 days left", soon: false });
  setLang("uk");
});

/* flow-2c: П Т-В12 — експорт: іконка в `.zone-2x` (клас `exp-extra` ховає її на ≤ TIERS.view, як `view-extra`), меню з чотирьох пунктів, дубль у «⋯». */
test("flow-2c Т-В12: кнопка експорту — data-act/aria-haspopup/aria-expanded/підказка; лише коли модель її віддала", () => {
  setLang("uk");
  const h = html({ mode: "flow", flowExport: true });
  const m = /<button[^>]*data-act="export"[^>]*>/.exec(h);
  assert.ok(m, "кнопка data-act=export");
  assert.match(m[0], /aria-haspopup="menu"/);
  assert.match(m[0], /aria-expanded="false"/);
  assert.match(m[0], /title="Експорт · ⇧⌘E"/);
  assert.match(m[0], /data-dd="export"/, "кнопка відкриває меню, а не запускає експорт");
  assert.match(h, /class="ddhost exp-extra"/, "клас ярусу, яким ховає її контейнерний запит");
  const zx = h.indexOf('class="zone-2x"'), mo = h.indexOf('class="ddhost view-more"'), ex = h.indexOf('data-act="export"');
  assert.ok(zx >= 0 && mo > zx && ex > mo, "P6: експорт — після «⋯», тобто поза зоною 2x, у правій частині смуги");
  assert.ok(h.indexOf('class="zone zone-3"') < ex, "експорт лежить усередині зони 3");
  assert.ok(!h.includes('data-act="figma"'), "у «Флоу» «В Figma» нема");
  for (const o of [{ mode: "flow" }, { mode: "layout", flowExport: true }, { mode: "overview", flowExport: true }]) {
    assert.doesNotMatch(html(o), /data-act="export"|exp-extra/, JSON.stringify(o));
  }
});

test("flow-2c Т-В12: відкрите меню — чотири пункти з data-act=export і data-val=pdf1/pdfall/png/md, aria-expanded=true", () => {
  setLang("uk");
  const h = html({ mode: "flow", flowExport: true, openDd: "export" });
  assert.match(/<button[^>]*data-dd="export"[^>]*>/.exec(h)[0], /aria-expanded="true"/);
  const vals = [...h.matchAll(/data-act="export" data-val="(\w+)"/g)].map((x) => x[1]);
  assert.deepEqual(vals, ["pdf1", "pdfall", "png", "md"]);
  const dd = /<div class="dd dd--right dd--export"[^>]*>[\s\S]*?<\/div>\s*<\/div>/.exec(h)[0];
  for (const s of ["PDF · цей флоу", "PDF · усі флоу", "PNG · видима частина", "Текст · Markdown"]) assert.ok(dd.includes(s), s);
  assert.match(dd, /role="menu"/);
  assert.doesNotMatch(html({ mode: "flow", flowExport: true }), /dd--export/, "закрите — меню нема");
});

test("flow-2c Т-В12: у «⋯» — пункт «Експорт…» (лише з експортом); `exportx` малює ті самі чотири пункти в «⋯»", () => {
  setLang("uk");
  const more = html({ mode: "flow", flowExport: true, openDd: "more" });
  assert.match(more, /data-act="exportmore"/);
  assert.ok(more.includes("Експорт…"));
  assert.doesNotMatch(html({ mode: "flow", openDd: "more" }), /exportmore/, "без експорту пункта нема");
  assert.doesNotMatch(html({ mode: "layout", flowExport: true, openDd: "more" }), /exportmore/);
  const x = html({ mode: "flow", flowExport: true, openDd: "exportx" });
  assert.deepEqual([...x.matchAll(/data-act="export" data-val="(\w+)"/g)].map((m) => m[1]), ["pdf1", "pdfall", "png", "md"]);
  assert.match(/<button[^>]*data-dd="more"[^>]*>/.exec(x)[0], /aria-expanded="true"/);
  assert.ok(x.indexOf("view-more") < x.indexOf('data-val="pdf1"'), "меню висить на «⋯»");
  assert.equal([...html({ mode: "flow", flowExport: true, openDd: "export" }).matchAll(/data-val="pdf1"/g)].length, 1, "відкрите на кнопці — одне меню, не два");
});

test("flow-2c Т-В12: EN — підпис і підказка англійською", () => {
  setLang("en");
  try {
    const h = html({ mode: "flow", flowExport: true, openDd: "export" });
    assert.match(h, /title="Export · ⇧⌘E"/);
    assert.ok(h.includes("PDF · this flow"));
  } finally { setLang("uk"); }
});

test("шаблони: назва, що ламає атрибут, не стає розміткою ні в рядку, ні в підказці, ні в полі редактора", () => {
  setLang("uk");
  const evil = '"><img src=x onerror=alert(1)>';
  const esc = "&quot;&gt;&lt;img src=x onerror=alert(1)&gt;";
  const tpls = [...TPLS, { id: "t2", name: evil, w: 500, h: null, builtin: false }];
  const h = html({ mode: "layout", openDd: "vp", ...tplState({ tpls, tplTip: `${evil} · 500 × авто`, tplEdit: { id: "t2", name: evil, w: "500", h: "", err: {} } }) });
  assert.doesNotMatch(h, /<img/, "назва з даних не стала тегом");
  assert.ok(h.includes(`data-tip="${esc} · 500 × авто"`), "data-tip екрановано");
  assert.match(h, new RegExp(`aria-label="[^"]*${esc.replace(/[()]/g, "\\$&")}`), "aria-label екрановано");
  assert.ok(h.includes(`value="${esc}"`), "значення поля назви екрановано");
});

/* Крапка «у превʼю» у рядку переліку ітерацій (варіант A): окрема кнопка-сестра перед «⋯», стан — `aria-pressed`. */
const rowOf = (h, id) => h.match(new RegExp(`<div class="it-row[^"]*" data-it="${id}">[\\s\\S]*?</div>`))[0];

test("крапка в рядку: опублікована — .it-pub.on з aria-pressed=true, без .dot--ok у .dd-marks; хмара й ініціали лишаються", () => {
  setLang("uk");
  const h = itHtml();
  const r2 = rowOf(h, "it2");
  assert.match(r2, /<button type="button" class="it-pub on" data-act="itpub" data-val="it2" aria-pressed="true"[^>]*><span class="it-pub-dot"><\/span><\/button>/);
  assert.doesNotMatch(r2, /dot--ok/, "стан показує кнопка, а не позначка в .dd-marks");
  assert.match(r2, /class="it-row it-row--pub"/);
  assert.match(r2, /<span class="dd-marks"><svg/, "хмара лишилась, першою в .dd-marks");
  assert.match(r2, /class="it-who"/, "ініціали лишились");
  assert.ok(r2.indexOf('class="it-pub on"') < r2.indexOf('class="it-more"'), "крапка — перед «⋯»");
  assert.ok(r2.indexOf('class="it-pub on"') > r2.indexOf("</button>"), "крапка — сестра вибору, не вкладена в нього");
});

test("крапка в рядку: неопублікована — .it-pub без on, aria-pressed=false; підпис — із власною назвою рядка", () => {
  setLang("uk");
  const r1 = rowOf(itHtml(), "it1");
  assert.match(r1, /class="it-pub" data-act="itpub" data-val="it1" aria-pressed="false"/);
  assert.ok(r1.includes(`aria-label="${t("showInPreview")}: Іт.1"`), r1);
  assert.ok(r1.includes(`data-tip="${t("showInPreview")}"`));
  assert.doesNotMatch(r1, /<button[^>]*it-pub[^>]*title=/, "data-tip і title разом не ставимо");
});

test("крапка в рядку: без публікації в просторі — рядок такий, як був (.dot--ok у .dd-marks, без .it-pub)", () => {
  const nopub = { id: "p", name: "P", color: "space-2", capabilities: { publish: null, tokens: null } };
  const h = itHtml({ space: nopub });
  assert.doesNotMatch(h, /it-pub|it-row--pub|itpub/);
  assert.match(rowOf(h, "it2"), /<span class="dot dot--ok" title="[^"]*"><\/span>/);
  assert.match(h, /class="it-row" data-it="it1"/);
});

test("крапка в рядку: рядок із полем назви й питання про видалення — без .it-pub", () => {
  for (const iterUi of [{ menu: null, ren: "it1", del: null }, { menu: null, ren: null, del: "it1" }]) {
    const h = itHtml({ iterUi });
    assert.doesNotMatch(h, /data-act="itpub" data-val="it1"/, "у рядку правки крапки нема");
    assert.equal((h.match(/class="it-pub[ "]/g) || []).length, 2, "решта двох рядків — з крапкою");
  }
});

test("ключ фокуса смуги: тег і data-* ідентичність; лапка екранується; без data-* або без елемента — null", () => {
  const el = (tag, attrs) => ({ localName: tag, getAttribute: (a) => (Object.hasOwn(attrs, a) ? attrs[a] : null) });
  assert.equal(barFocusSelector(el("button", { "data-act": "itpub", "data-val": "it1", class: "x" })), 'button[data-act="itpub"][data-val="it1"]');
  assert.equal(barFocusSelector(el("button", { "data-dd": "iter" })), 'button[data-dd="iter"]');
  assert.equal(barFocusSelector(el("input", { "data-val": 'a"b\\c' })), 'input[data-val="a\\"b\\\\c"]');
  assert.equal(barFocusSelector(el("div", {})), null);
  assert.equal(barFocusSelector(null), null);
});
