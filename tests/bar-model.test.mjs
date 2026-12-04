import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

import { DICT } from "../app/i18n.js";
import {
  TIERS, barModel, figmaWhyKey, labelVisibleAt, linkWhyKey, overflowAt, visibleAt,
} from "../app/bar-model.js";

const base = {
  mode: "layout", vp: "desktop", vpw: "",
  taskId: "LIGA-7003", iterLabel: "Іт.3", iterNote: "Правки",
  hasIteration: true, flowRaw: true, pagesError: "", flowError: "",
  gl: "sync", published: true, pubStale: false, iterPub: true, pagePub: true,
  iterOnGl: true, tasksErr: "", right: null,
};

/* Три зони — це не оформлення, а відповідь на три різні питання: де я / як
   дивлюсь / куди віддаю. Контрол, який не належить жодній, — привід
   переглянути контрол, а не додати четверту зону.

   Раніше тест звіряв `Object.keys(m)` рівно з `["zone1","zone2","zone3"]` —
   тобто стеріг ЧИСЛО ключів, а не задум. Коли модель отримала четверте поле
   `error` (стан «tasks.json не читається», Task 8 review, п.6), той тест впав
   би на речі, яка не має стосунку до зон: `error` — не зона, у ній немає
   контролів, і в перевірку унікальності id вона не входить. */
test("модель віддає три зони, і кожен контрол лежить рівно в одній", () => {
  const m = barModel(base);
  assert.ok(m.zone1 && m.zone2 && m.zone3, "усі три зони присутні");
  const ids = [...m.zone1, ...m.zone2, ...m.zone3].map((x) => x.id);
  assert.equal(new Set(ids).size, ids.length, "контрол трапляється двічі");
});

/* Інспектор переїхав в острівець (`island.js`, 0.25.0): його видимість за режимом тепер стереже `tests/island.test.mjs`. */
test("смуга не несе інспектора в жодному режимі (він в острівці)", () => {
  for (const mode of ["flow", "layout", "overview"]) {
    assert.ok(!barModel({ ...base, mode }).zone2.some((x) => x.id === "inspector"));
  }
});

test("сегмент mode — три пункти flow, layout, overview у цьому порядку в усіх режимах; сегмента view немає", () => {
  for (const mode of ["flow", "layout", "overview"]) {
    const m = barModel({ ...base, mode });
    const seg = m.zone2.find((x) => x.id === "mode");
    assert.deepEqual(seg.items.map((i) => i.id), ["flow", "layout", "overview"], mode);
    assert.deepEqual(seg.items.map((i) => i.labelKey), ["viewFlow", "modeLayout", "modeOverview"], mode);
    assert.equal(seg.labelTier, TIERS.mode, mode);
    assert.equal(seg.value, mode);
    assert.equal(m.zone2.some((x) => x.id === "view"), false, `${mode}: перемикача виду бути не мало`);
    assert.ok(m.zone2.some((x) => x.id === "vp"), `${mode}: контрол шаблонів є в усіх трьох режимах`);
  }
  const vpOf = (mode) => barModel({ ...base, mode }).zone2.find((x) => x.id === "vp");
  assert.equal(vpOf("layout").editable, true, "шаблони редагуються лише в «Макеті»");
  assert.equal(vpOf("flow").editable, false);
  assert.equal(vpOf("overview").editable, false);
});

test("figmaWhyKey: «Флоу» й «Огляд» — whyFigmaOverview, «Макет» — порожньо", () => {
  assert.equal(figmaWhyKey({ ...base, mode: "flow" }), "whyFigmaOverview");
  assert.equal(figmaWhyKey({ ...base, mode: "overview" }), "whyFigmaOverview");
  assert.equal(figmaWhyKey({ ...base, mode: "layout" }), "");
});

test("flowWhyKey більше не експортується (його споживачів прибрано)", async () => {
  const m = await import("../app/bar-model.js");
  assert.equal("flowWhyKey" in m, false);
});

test("посилання: три різні причини недоступності", () => {
  const link = (s) => barModel(s).zone3.find((x) => x.id === "publish")
    .items.find((x) => x.id === "copylink");
  assert.equal(link({ ...base, published: false }).whyKey, "whyNoPublish");
  assert.equal(link({ ...base, iterPub: false }).whyKey, "whyItOff");
  assert.equal(link({ ...base, pagePub: false }).whyKey, "whyPageOff");
  assert.equal(link(base).whyKey, "");
});

/* ЦЕ той самий баг, з якого почалась уся робота: на 1024 підписи ховались, а
   заміни не зʼявлялось — керування виглядом ставало недосяжним. Знайшли його
   ВИМІРОМ у браузері, бо модель жила в шаблонах. Тепер це юніт: або контрол
   видимий у смузі, або він у «⋯». Ніколи ні там ні там, і ніколи в обох. */
test("на кожному ярусі кожен контрол зони 2 або в смузі, або в «⋯»", () => {
  for (const mode of ["flow", "layout", "overview"]) {
    for (const w of [1024, 1120, 1280, 1440]) {
      const m = barModel({ ...base, mode });
      const vis = new Set(visibleAt(m.zone2, w).map((x) => x.id));
      const more = new Set(overflowAt(m.zone2, w).map((x) => x.id));
      for (const item of m.zone2) {
        const inBar = vis.has(item.id), inMore = more.has(item.id);
        assert.ok(inBar || inMore, `${w}/${mode}: «${item.id}» зник зовсім`);
        assert.ok(!(inBar && inMore), `${w}/${mode}: «${item.id}» продубльований`);
      }
    }
  }
});

/* Головна дія і перемикач режиму не їдуть у «⋯» на жодному ярусі: це і є
   обіцянка «головне не зникає», яку смуга 1462px не тримала. */
test("режим і публікація ніколи не в «⋯»", () => {
  for (const w of [1024, 1120, 1280, 1440]) {
    const m = barModel(base);
    assert.ok(visibleAt(m.zone2, w).some((x) => x.id === "mode"), `${w}: режим`);
    assert.ok(visibleAt(m.zone3, w).some((x) => x.id === "publish"), `${w}: публікація`);
    assert.equal(overflowAt(m.zone3, w).length, 0, `${w}: зона 3 нічого не ховає`);
  }
});

/* Обрубок: на 1024 підпис публікації ховався, а іконки в опублікованому стані
   не було — кнопка лишалась 20-піксельним нічим. Тому іконка є ЗАВЖДИ, у
   будь-якому стані. */
test("у публікації завжди є іконка, у кожному стані", () => {
  for (const s of [base, { ...base, published: false }, { ...base, pubStale: true }]) {
    const pub = barModel(s).zone3.find((x) => x.id === "publish");
    assert.ok(pub.icon, "публікація без іконки — це той самий обрубок");
  }
});

test("яруси — три, і саме ті, що в спеці", () => {
  assert.deepEqual(TIERS, { gl: 1300, mode: 1180, view: 1060 });
});

/* Чисті функції причин перевіряємо і напряму: DOM-шар кличе саме їх, і
   порядок пріоритету тут несучий — «немає публікації» важливіше за «ітерація
   не в превью», бо перше робить друге неважливим. */
test("порядок пріоритету причин посилання", () => {
  assert.equal(linkWhyKey({ published: false, iterPub: false, pagePub: false }), "whyNoPublish");
  assert.equal(linkWhyKey({ published: true, iterPub: false, pagePub: false }), "whyItOff");
  assert.equal(linkWhyKey({ published: true, iterPub: true, pagePub: false }), "whyPageOff");
  assert.equal(linkWhyKey({ published: true, iterPub: true, pagePub: true }), "");
});

/* Контрол шаблонів — першокласний: без ярусу (`tier: 0`), на жодній ширині не ховається й не переїжджає в «⋯». */
test("контрол шаблонів не має ярусу: на жодній ширині не переїжджає в «⋯»", () => {
  for (const mode of ["flow", "layout", "overview"]) {
    const m = barModel({ ...base, mode });
    for (const w of [0, 640, 1060, 1061, 1180, 1300, 2400]) {
      assert.ok(visibleAt(m.zone2, w).map((x) => x.id).includes("vp"), `${mode}@${w}: контрол шаблонів зник зі смуги`);
      assert.ok(!overflowAt(m.zone2, w).map((x) => x.id).includes("vp"), `${mode}@${w}: контрол шаблонів у «⋯»`);
    }
  }
});

/* Те саме для підписів: `labelTier` живе за тим самим правилом, і зсув на
   піксель тут дав би смугу, де підпис зник, а місце під нього лишилось.

   Після 13b сегмент «Сітка/Флоу» зник — підписи має лише сегмент режиму (`.lbl-mode`, @container 1180). */
test("рівно на порозі labelTier підпис уже схований — у сегменті режиму", () => {
  const m = barModel({ ...base, mode: "overview" });
  const mode = m.zone2.find((x) => x.id === "mode");
  assert.equal(mode.labelTier, TIERS.mode, "mode: labelTier не той ярус");
  const edge = mode.labelTier;
  assert.equal(labelVisibleAt(mode, edge), false, `mode: на ширині рівно ${edge} підпис мусить бути схований`);
  assert.equal(labelVisibleAt(mode, edge + 1), true, `mode: на ${edge + 1} підпис мусить вернутись`);
});

/* Ревʼю Task 8 (п.4): `gl`, на відміну від `publish`, ніс лише `status` —
   DOM-шар мусив би сам додумувати, які пункти дропдауна показувати. Прототип
   (`ddGitlab`, `docs/proto/shell.html`) розгалужує це не навпіл, а на ЧОТИРИ
   випадки: «off» — нема з чим працювати, крім «Налаштувати» (ні «Надіслати»,
   ні історії — репозиторій не підключений); «behind» — додається
   «Підтягнути»; «ahead»/«sync» — лишається «Надіслати» (вимкнене й з
   причиною лише при «sync») та історія. */
test("меню GitLab: набір пунктів залежить від стану синхронізації", () => {
  const items = (gl) => barModel({ ...base, gl }).zone3.find((x) => x.id === "gl")
    .items.map((x) => x.id);
  assert.deepEqual(items("off"), ["glsetup"], "off: тільки «Налаштувати»");
  assert.deepEqual(items("behind"), ["glpull", "glpush", "glhistory"]);
  assert.deepEqual(items("ahead"), ["glpush", "glhistory"]);
  assert.deepEqual(items("sync"), ["glpush", "glhistory"]);
});

test("«Надіслати» вимкнений лише коли вже збігається, і несе причину", () => {
  const push = (gl) => barModel({ ...base, gl }).zone3.find((x) => x.id === "gl")
    .items.find((x) => x.id === "glpush");
  assert.equal(push("sync").disabled, true);
  assert.equal(push("sync").whyKey, "glSync");
  assert.equal(push("behind").disabled, false);
  assert.equal(push("ahead").disabled, false);
});

/* Ревʼю Task 8 (п.5): у прототипі поруч із підписом ітерації стоять дві мітки
   — зелена крапка («в превью», уже наш `iterPub`) і хмара («ця ітерація
   збігається з GitLab» — нове поле `iterOnGl`). Модель губила обидві. */
test("крошка ітерації несе мітки «в превью» і «збігається з GitLab»", () => {
  const iter = (s) => barModel(s).zone1.find((x) => x.id === "iter");
  assert.equal(iter(base).pub, true);
  assert.equal(iter(base).onGl, true);
  assert.equal(iter({ ...base, iterPub: false }).pub, false);
  assert.equal(iter({ ...base, iterOnGl: false }).onGl, false);
});

/* Ревʼю Task 8 (п.7): «задача без ітерацій» — реальний старт кожної нової
   задачі, і фікстура носила `hasIteration` без жодного assert. Крошки
   ітерації тоді немає ЗОВСІМ (не «є, але вимкнена») — так само, як
   інспектор чи «Флоу» зникають, а не показуються бляклими. */
test("задача без ітерацій: крошки ітерації нема, назва задачі є", () => {
  const m = barModel({ ...base, hasIteration: false, taskTitle: "Картка" });
  assert.ok(m.zone1.some((x) => x.id === "title"), "назва задачі мусить лишитись");
  assert.ok(!m.zone1.some((x) => x.id === "iter"), "крошки ітерації без ітерації бути не може");
});

test("модель віддає шаблони, активний, редактор, іконку й підказку як є", () => {
  const tpls = [{ id: "mobile", name: "Мобайл", w: 375, h: 812, builtin: true }];
  const c = barModel({ ...base, tpls, tplOn: "mobile", tplEdit: { id: "mobile" }, tplIcon: "mobile", tplTip: "Мобайл · 375 × 812" }).zone2.find((x) => x.id === "vp");
  assert.deepEqual([c.tpls, c.tplOn, c.tplEdit, c.tplIcon, c.tplTip], [tpls, "mobile", { id: "mobile" }, "mobile", "Мобайл · 375 × 812"]);
  const bare = barModel(base).zone2.find((x) => x.id === "vp");
  assert.deepEqual([bare.tpls, bare.tplOn, bare.tplEdit, bare.tplIcon, bare.tplTip], [[], "", null, "desktop", ""]);
});

/* Ревʼю Task 8 (п.6): стан «tasks.json не читається» був не описаний узагалі
   — у прототипі під трьома зонами зʼявляється смуга помилки з причиною й
   кнопкою «Спробувати ще» (`renderBar`, `c.tasksErr`). Модель віддає це
   четвертим полем, не змішуючи з зонами: помилка — не контрол смуги. */
test("«tasks.json не читається» — модель віддає error з причиною й кнопкою «ще раз»", () => {
  assert.equal(barModel(base).error, null, "у базовому стані помилки нема");
  assert.deepEqual(barModel({ ...base, tasksErr: "unexpected token" }).error,
    { whyKey: "tasksErr", retry: true });
});

/* Причина буває НЕ в наших файлах: коли на порту канваса відповідає сторонній
   процес, той самий збій розбору означає «це не наш сервер», а не «побився
   tasks.json». Ключ приходить окремим полем, а не замість `tasksErr`: сам
   прапорець «помилка є» і ПРИЧИНА — різні величини, і склеїти їх означало б
   зробити з тексту причини перемикач стану. */
test("причину смуги помилки можна назвати точніше за типову", () => {
  assert.deepEqual(
    barModel({ ...base, tasksErr: "unexpected token", tasksErrKey: "tasksErrPort" }).error,
    { whyKey: "tasksErrPort", retry: true });
  // Без ключа — типова причина, як і було.
  assert.equal(barModel({ ...base, tasksErr: "x" }).error.whyKey, "tasksErr");
  // Ключ без помилки смуги не малює: помилки ж немає.
  assert.equal(barModel({ ...base, tasksErrKey: "tasksErrPort" }).error, null);
});

/* РЕГРЕС, який уже стався: коли панельний `<select>` прибрали, разом із ним
   зник ЄДИНИЙ спосіб обрати не-останню ітерацію — у `app.js` `picked` інакше
   встановлюється лише на останню, на щойно створену, або скидається. Для
   менеджера ітерацій це втрата основної функції, і жоден тест її не тримав.
   Тепер тримає: крошка ітерації несе перелік, а не саму лише поточну. */
test("крошка ітерації несе перелік, а не лише поточну", () => {
  const st = {
    ...base,
    iterId: "it2",
    iterList: [
      { id: "it1", label: "Іт.1", note: "перша", pub: true, onGl: true },
      { id: "it2", label: "Іт.2", note: "друга", pub: false, onGl: false },
      { id: "it3", label: "Іт.3", note: "", pub: true, onGl: false },
    ],
  };
  const it = barModel(st).zone1.find((x) => x.id === "iter");
  assert.equal(it.items.length, 3, "переліку ітерацій немає — перемкнути нічим");
  assert.deepEqual(it.items.map((x) => x.id), ["it3", "it2", "it1"], "найновіша зверху");
  const cur = it.items.filter((x) => x.on);
  assert.deepEqual(cur.map((x) => x.id), ["it2"], "поточна позначена не одна");
  /* Позначки їдуть у перелік: інакше довелось би відкривати кожну ітерацію,
     щоб дізнатись, яка в превью і яку бачить колега на GitLab. */
  const first = it.items.find((x) => x.id === "it1");
  assert.equal(first.pub, true);
  assert.equal(first.onGl, true);
});

/* Підпис автора й ознака чужої ітерації — те, заради чого вся задача про
   передачу задачі між дизайнерами. Модель мусить нести їх ДАНИМИ: складати
   підпис («Іт.6 · Ольга») тут означало б робити це мовою збірки, а мову
   вибирає глядач — той самий розділ, що вже двічі лікували 02.09.2026. */
test("крошка ітерації несе автора, ознаку «своя/чужа» і походження", () => {
  const st = {
    ...base,
    iterId: "it6", iterAuthor: "Lead", iterMine: true,
    iterList: [
      { id: "it5", label: "Іт.5", note: "", author: "Ольга Сидорук",
        mine: false, origin: { it: "it3" } },
      { id: "it6", label: "Іт.6", note: "правки", author: "Lead", mine: true },
    ],
  };
  const it = barModel(st).zone1.find((x) => x.id === "iter");
  assert.equal(it.author, "Lead");
  assert.equal(it.mine, true);
  assert.deepEqual(it.items.map((x) => [x.author, x.mine]),
    [["Lead", true], ["Ольга Сидорук", false]]);
  assert.equal(it.items[1].origin.it, "it3", "номер ітерації в автора загубився");
});

/* Стара задача без підписів: «своя» за замовчуванням. Інакше вся наявна
   історія раптом стала б чужою — тобто непушабельною. */
test("ітерація без автора вважається своєю", () => {
  const it = barModel({
    ...base, iterList: [{ id: "it1", label: "Іт.1", note: "" }],
  }).zone1.find((x) => x.id === "iter");
  assert.equal(it.items[0].mine, true);
  assert.equal(it.items[0].author, "");
});

test("порожній перелік не ламає крошку", () => {
  const it = barModel({ ...base, iterList: [] }).zone1.find((x) => x.id === "iter");
  assert.deepEqual(it.items, []);
});

/* Рядок вкладок (0.25.0) забрав логотип, палітру, перемикач задач, пігулку оновлення й «Відгук»; острівець — інспектор. */
test("смуга задачі: зона 1 — назва й ітерація; нічого з рядка вкладок чи острівця", () => {
  const m = barModel({ ...base, hasIteration: true, iterLabel: "Іт.3", taskTitle: "Картка" });
  assert.deepEqual(m.zone1.map((x) => x.id), ["title", "iter"]);
  assert.equal(m.zone1[0].label, "Картка");
  assert.equal(m.zone1[0].tier, 0, "назву ховати нікуди");
  const ids = [...m.zone1, ...m.zone2, ...m.zone3].map((x) => x.id);
  for (const gone of ["home", "palette", "space", "task", "update", "feedback", "inspector", "back"]) {
    assert.ok(!ids.includes(gone), `«${gone}» переїхав зі смуги`);
  }
});

test("смуга задачі без ітерації — лише назва", () => {
  assert.deepEqual(barModel({ ...base, hasIteration: false, taskTitle: "Картка" }).zone1.map((x) => x.id), ["title"]);
});

test("назва задачі: без `taskTitle` — ідентифікатор задачі", () => {
  assert.equal(barModel({ ...base, hasIteration: false }).zone1[0].label, base.taskId);
});

/* Екран «Задачі»: склад смуги описує МОДЕЛЬ (принцип 5 PRODUCT.md — контрол, безглуздий у цьому режимі, прихований),
   розмітка лише малює. Вихід до задач — логотип у рядку вкладок, тож «Назад» і логотипа тут нема. */
test("екран «Задачі»: крошка «Задачі» і нічого з макета", () => {
  const m = barModel({ ...base, homeOpen: true });
  assert.deepEqual(m.zone1.map((x) => x.id), ["crumb-tasks"]);
  assert.equal(m.zone1[0].labelKey, "tasks");
  assert.deepEqual(m.zone2, [], "перемикач «Макет/Огляд» без задачі безглуздий");
  assert.deepEqual(m.zone3, [], "публікація/GitLab/Figma без вигляду задачі безглузді");
});

test("«Задачі»/«Налаштування»: фішка простору й заголовок; майстер — лише заголовок", () => {
  const sp = { id: "s", name: "S", color: "space-1" };
  assert.deepEqual(barModel({ ...base, homeOpen: true, homePage: "tasks", space: sp, taskId: "A" }).zone1.map((x) => x.id), ["space", "crumb-tasks"]);
  assert.deepEqual(barModel({ ...base, homeOpen: true, homePage: "conn", space: sp }).zone1.map((x) => x.id), ["space", "crumb-conn"]);
  assert.deepEqual(barModel({ ...base, homeOpen: true, homePage: "wiz", space: sp }).zone1.map((x) => x.id), ["crumb-wiz"]);
});

/* Екран «Підключення» (етап 3a) — та сама сторінка-оверлей, що «Задачі», тому склад смуги той самий. Міняється
   ЛИШЕ плоска крошка «де я»: `crumb-conn` замість `crumb-tasks`. Порівнюємо зі складом «Задач» з підміною одного id,
   а не з жорстким списком: так тест падає на будь-якій іншій розбіжності складу, а не лише на крошці. */
test("екран «Підключення»: крошка `crumb-conn` замість `crumb-tasks`, решта складу та сама", () => {
  const conn = barModel({ ...base, homeOpen: true, homePage: "conn", taskId: "t1" });
  const tasks = barModel({ ...base, homeOpen: true, taskId: "t1" });
  assert.deepEqual(conn.zone1.map((x) => x.id), tasks.zone1.map((x) => (x.id === "crumb-tasks" ? "crumb-conn" : x.id)));
  assert.equal(conn.zone1.find((x) => x.id === "crumb-conn").labelKey, "cnTitle");
  assert.ok(!conn.zone1.some((x) => x.id === "crumb-tasks"), "дві плоскі крошки одразу");
  assert.deepEqual([conn.zone2, conn.zone3], [[], []]);
  /* Інша сторінка оверлею (чи її відсутність) крошки «Підключення» не дає: лише рівно `conn`. */
  for (const homePage of [undefined, null, "tasks", "", "CONN"]) {
    assert.deepEqual(barModel({ ...base, homeOpen: true, homePage }).zone1.map((x) => x.id),
      tasks.zone1.map((x) => x.id), String(homePage));
  }
  /* `homePage` без `homeOpen` — не на оверлеї, смуга задачі як була. */
  assert.deepEqual(barModel({ ...base, homePage: "conn" }).zone1.map((x) => x.id),
    barModel(base).zone1.map((x) => x.id));
});

/* Майстер нового простору (етап 3b) — третя сторінка того самого оверлею (`homePage === "wiz"`). Склад смуги ІНШИЙ, ніж на
   «Задачах» і «Налаштуваннях»: нема фішки простору (майстер привʼязаний до СВОГО простору — перемикач посеред кроків лише
   плутав би), лише крошка «де я». Лише рівно `"wiz"`. */
test("майстер: лише крошка `crumb-wiz` — без фішки простору", () => {
  const m = barModel({ ...base, homeOpen: true, homePage: "wiz", space: { name: "Studio", color: "space-2" }, taskId: "t1" });
  assert.deepEqual(m.zone1.map((x) => x.id), ["crumb-wiz"]);
  assert.equal(m.zone1[0].labelKey, "wzCrumb");
  assert.equal(m.zone1[0].tier, 0, "крошку «де я» ховати нікуди");
  assert.deepEqual([m.zone2, m.zone3], [[], []]);
  /* Свідок: на «Задачах» з тим самим станом фішка є — тож її відсутність вище не випадковість стану. */
  const tasks = barModel({ ...base, homeOpen: true, space: { name: "Studio", color: "space-2" }, taskId: "t1" });
  assert.ok(tasks.zone1.some((x) => x.id === "space"));
  /* Без задачі й без простору склад той самий — майстер від них не залежить. */
  assert.deepEqual(barModel({ ...base, homeOpen: true, homePage: "wiz", taskId: "" }).zone1.map((x) => x.id), ["crumb-wiz"]);
});

test("майстер: лише рівно `wiz` і лише на оверлеї; смуга помилки читання задач лишається", () => {
  const tasks = barModel({ ...base, homeOpen: true, taskId: "t1" }).zone1.map((x) => x.id);
  for (const homePage of ["WIZ", "wiz ", "wizard", "", null, undefined]) {
    assert.deepEqual(barModel({ ...base, homeOpen: true, homePage, taskId: "t1" }).zone1.map((x) => x.id), tasks, String(homePage));
  }
  /* `homePage: "wiz"` без `homeOpen` — не на оверлеї, смуга задачі як була, і логотип не світиться з чужої причини. */
  assert.deepEqual(barModel({ ...base, homePage: "wiz" }).zone1.map((x) => x.id), barModel(base).zone1.map((x) => x.id));
  /* Помилка `tasks.json` спільна для всього оверлею: на майстрі її не ховаємо. */
  assert.deepEqual(barModel({ ...base, homeOpen: true, homePage: "wiz", tasksErr: "x" }).error, { whyKey: "tasksErr", retry: true });
  assert.equal(barModel({ ...base, homeOpen: true, homePage: "wiz" }).error, null);
});

/* «В Figma» (T-41) — зона 3 «куди віддаю», ПЕРЕД GitLab: головна кнопка
   публікації лишається крайньою справа. Рішення власника 28.09.2026. */
test("«В Figma» — перший контрол зони 3, підпис ховається разом із GitLab", () => {
  const m = barModel(base);
  assert.deepEqual(m.zone3.map((x) => x.id), ["figma", "gl", "publish"]);
  const f = m.zone3[0];
  assert.equal(f.tier, 0, "саму кнопку ховати нікуди: у зоні 3 немає «⋯»");
  assert.equal(f.labelTier, TIERS.gl);
  assert.equal(f.disabled, false);
});

/* Контрол не бреше про режим: в «Огляді» кадри — знімки, живого DOM немає, і
   захоплювати нічого. На відміну від інспектора кнопка НЕ зникає, а стоїть
   вимкненою з причиною: вона в зоні «куди віддаю», і її зникнення зсувало б
   GitLab і публікацію при кожному перемиканні режиму. */
test("«В Figma» вимкнена з причиною там, де макета немає", () => {
  const f = (o) => barModel({ ...base, ...o }).zone3.find((x) => x.id === "figma");
  assert.deepEqual([f({ mode: "overview" }).disabled, f({ mode: "overview" }).whyKey],
    [true, "whyFigmaOverview"]);
  assert.deepEqual([f({ hasIteration: false }).disabled, f({ hasIteration: false }).whyKey],
    [true, "whyFigmaNoMockup"]);
  assert.deepEqual([f({ figmaBusy: true }).disabled, f({ figmaBusy: true }).whyKey],
    [true, "whyFigmaBusy"]);
  assert.equal(f({ figmaBusy: true }).busy, true);
  assert.deepEqual([f({ frameRaw: true }).disabled, f({ frameRaw: true }).whyKey],
    [true, "whyFigmaRaw"], "сира сторінка поза деревом — живого макета нема");
  assert.deepEqual([f({ frameRaw: false }).disabled, f({ frameRaw: false }).whyKey], [false, ""]);
});

test("figmaWhyKey: «Огляд» важливіший за решту причин", () => {
  assert.equal(figmaWhyKey({ ...base, mode: "overview", hasIteration: false, figmaBusy: true }),
    "whyFigmaOverview");
  assert.equal(figmaWhyKey({ ...base, hasIteration: false, figmaBusy: true }), "whyFigmaNoMockup");
  assert.equal(figmaWhyKey(base), "");
});

test("figmaWhyKey: сира сторінка — після «Огляду» й «немає ітерації», перед «уже копіюю»", () => {
  assert.equal(figmaWhyKey({ ...base, frameRaw: true }), "whyFigmaRaw");
  assert.equal(figmaWhyKey({ ...base, mode: "overview", frameRaw: true }), "whyFigmaOverview");
  assert.equal(figmaWhyKey({ ...base, hasIteration: false, frameRaw: true }), "whyFigmaNoMockup");
  assert.equal(figmaWhyKey({ ...base, frameRaw: true, figmaBusy: true }), "whyFigmaRaw");
  assert.equal(figmaWhyKey({ ...base, frameRaw: false }), "");
});

/* Живий тест `shell.test.mjs` зловив: на 1360 в «Огляді» зона 3 не влазила на
   10px (зона 2 там ширша на «Сітка/Флоу»). Рішення власника 28.09.2026: у
   «Огляді», де кнопка однаково вимкнена, — лише іконка. */
test("«В Figma» в «Огляді» — лише іконка, у «Макеті» — з підписом", () => {
  const f = (o) => barModel({ ...base, ...o }).zone3.find((x) => x.id === "figma");
  assert.equal(f({ mode: "overview" }).iconOnly, true);
  assert.equal(f({}).iconOnly, false);
});

/* У «Флоу» кнопки «В Figma» нема взагалі (там вона лише висіла б вимкненою): без неї зона 3 лишається як є, GitLab і публікація
   притиснуті вправо; «Огляд» і «Макет» не змінились. */
test("«Флоу»: у зоні 3 нема «В Figma»; «Огляд» (вимкнена, іконка) і «Макет» — як були", () => {
  const ids = (o) => barModel({ ...base, ...o }).zone3.map((x) => x.id);
  assert.deepEqual(ids({ mode: "flow" }), ["gl", "publish"]);
  assert.deepEqual(ids({ mode: "overview" }), ["figma", "gl", "publish"]);
  assert.deepEqual(ids({ mode: "layout" }), ["figma", "gl", "publish"]);
});

/* ── простори (Deai 1.0, етап 1) ──────────────────────────────────────────────
   Фішка простору — у зоні 1 («де я»), ПЕРЕД крошкою задачі: задача живе в
   просторі, тож шлях читається зліва направо. Без `space` (шар просторів
   вимкнено чи просторів ще нема) смуга така, як була, — жодного порожнього
   місця під фішку. Простір без жодної ролі (`capabilities` з порожніми ролями, 4d-4c;
   було `integrations === false`) не має в зоні 3 того, що ходить назовні (GitLab і публікацію);
   «В Figma» лишається — вона працює по живому макету, а не по зовнішній службі. */
const NO_ROLES = { publish: null, tokens: null, comments: null, vcs: null, notify: null, dashboard: null, tracker: null };
const SP = (o = {}) => ({ id: "p", name: "P", color: "space-2", capabilities: NO_ROLES, ...o });

test("простір: смуга задачі фішки не має (простір каже вкладка), зона 1 — назва й ітерація", () => {
  const m = barModel({ ...base, space: SP() });
  assert.deepEqual(m.zone1.map((x) => x.id), ["title", "iter"]);
});

test("простір: без `space` — смуга та сама, зона 3 повна", () => {
  for (const space of [undefined, null]) {
    const m = barModel({ ...base, space });
    assert.deepEqual(m.zone1.map((x) => x.id), ["title", "iter"]);
    assert.deepEqual(m.zone3.map((x) => x.id), ["figma", "gl", "publish"]);
  }
});

test("простір на екрані «Задачі»: фішка є, перед крошкою «Задачі»", () => {
  const m = barModel({ ...base, space: SP(), homeOpen: true });
  assert.deepEqual(m.zone1.map((x) => x.id), ["space", "crumb-tasks"]);
  assert.equal(m.zone1[0].label, "P");
  assert.equal(m.zone1[0].tier, 0, "фішку ховати нікуди: у зоні 1 немає «⋯»");
  assert.equal(m.zone1[0].color, "space-2");
});

test("простір без ролей: у зоні 3 нема GitLab і публікації, «В Figma» лишається", () => {
  const m = barModel({ ...base, space: SP() });
  assert.deepEqual(m.zone3.map((x) => x.id), ["figma"]);
});

test("простір зі схемою ЛІГИ (compat): зона 3 — як була", () => {
  const m = barModel({ ...base, space: SP({ capabilities: { publish: "vercel-publish", tokens: null }, compat: { publish: "design-canvas" } }) });
  assert.deepEqual(m.zone3.map((x) => x.id), ["figma", "gl", "publish"]);
});

test("вимикач ролей — лише за відомим `capabilities`, а не «нема значення»", () => {
  // `space` без `capabilities` (відповідь старої форми) не має красти GitLab у людини.
  const m = barModel({ ...base, space: { id: "p", name: "P", color: "space-1" } });
  assert.deepEqual(m.zone3.map((x) => x.id), ["figma", "gl", "publish"]);
});

test("простір: id у всій смузі лишаються унікальними", () => {
  const m = barModel({ ...base, space: SP() });
  const ids = [...m.zone1, ...m.zone2, ...m.zone3].map((x) => x.id);
  assert.equal(new Set(ids).size, ids.length);
});

/* ── публікація за `capabilities.publish` (модулі 2а, Task 8) ─────────────────
   Зона 3 питає ролі поштучно: публікація — `hasPublish`, GitLab — `hasVcs`, Teams — `hasNotify`
   (`spaces-model.js`). Пункти дропдауна фільтруються поштучно: пароль ЛІГА (`pubpw`) — лише
   коли публікує саме ЛІГА (`compat`), Teams — лише з роллю `notify`.
   `CAPS` — простір без зовнішніх ролей; `OUT` — з ролями vcs/notify (модуль + синк + Teams);
   `LIGAISH` — ЛІГА: схема в `compat`, ключів `vcs`/`notify` у відповіді нема (не знаємо → не крадемо). */
const CAPS = (publish, o = {}) => ({
  id: "p", name: "P", color: "space-2", capabilities: { ...NO_ROLES, publish, tokens: null }, ...o,
});
const OUT = (publish, o = {}) => ({
  id: "p", name: "P", color: "space-2", capabilities: { ...NO_ROLES, publish, tokens: null, vcs: "git-sync", notify: "supabase-teams" }, ...o,
});
const LIGAISH = (publish = "vercel-publish", o = {}) => ({
  id: "p", name: "P", color: "space-2", capabilities: { publish, tokens: null }, compat: { publish: "design-canvas" }, ...o,
});
const pubItems = (s) => barModel({ ...base, ...s }).zone3.find((x) => x.id === "publish")?.items.map((x) => x.id);

test("простір без зовнішніх ролей з модулем публікації: публікація є, GitLab нема", () => {
  const m = barModel({ ...base, space: CAPS("static-publish") });
  assert.deepEqual(m.zone3.map((x) => x.id), ["figma", "publish"]);
});

test("публікація модулем: у дропдауні лише показ, відкриття й посилання — без пароля ЛІГА і без Teams", () => {
  assert.deepEqual(pubItems({ space: CAPS("static-publish"), teams: null }), ["togglepub", "openpreview", "copylink"]);
  assert.deepEqual(pubItems({ space: CAPS("static-publish"), teams: { channel: "dc/x", muted: false } }),
    ["togglepub", "openpreview", "copylink"], "ролі notify нема — Teams нема, хоч би дані й були");
});

test("пароль превʼю модуля (0.33.0): пункт є, коли простір несе publish_password; ЛІГА — свій pubpw", () => {
  assert.deepEqual(pubItems({ space: CAPS("static-publish", { publish_password: false }) }), ["togglepub", "openpreview", "copylink", "modpw"]);
  const item = barModel({ ...base, space: CAPS("static-publish", { publish_password: true }) })
    .zone3.find((x) => x.id === "publish").items.find((x) => x.id === "modpw");
  assert.deepEqual(item, { id: "modpw", labelKey: "frPwLine", stateKey: "frPwSet" });
  assert.equal(barModel({ ...base, space: CAPS("static-publish", { publish_password: null }) })
    .zone3.find((x) => x.id === "publish").items.find((x) => x.id === "modpw").stateKey, "frPwUnknown");
  assert.ok(!pubItems({ space: LIGAISH("vercel-publish", { publish_password: true }), teams: null }).includes("modpw"));
});

test("простір без постачальника публікації (`publish: null`): ні публікації, ні GitLab — лишається «В Figma»", () => {
  assert.deepEqual(barModel({ ...base, space: CAPS(null) }).zone3.map((x) => x.id), ["figma"]);
  assert.deepEqual(barModel({ ...base, space: OUT(null) }).zone3.map((x) => x.id),
    ["figma", "gl"], "публікації нема (її вимкнено), GitLab лишився на ролі vcs");
});

test("простір ЛІГА (compat.publish): усе як було, пароль превʼю й Teams — на місці", () => {
  const sp = LIGAISH();
  assert.deepEqual(barModel({ ...base, space: sp }).zone3.map((x) => x.id), ["figma", "gl", "publish"]);
  assert.deepEqual(pubItems({ space: sp, teams: { channel: "dc/x", muted: false } }),
    ["togglepub", "openpreview", "copylink", "teamsnotify", "pubpw"]);
});

test("`pubpw`: нечитабельні секрети (`pwError`) — попередження замість пароля, вище за stale/ungated", () => {
  const sp = LIGAISH();
  const warn = (s) => barModel({ ...base, space: sp, ...s }).zone3.find((x) => x.id === "publish").items.find((x) => x.id === "pubpw").warnKey;
  assert.equal(warn({ pwError: true, pwStale: true }), "pwUnreadable");
  assert.equal(warn({ pwError: false, pwStale: true }), "pubPwStale");
  assert.equal(warn({}), "");
});

test("`pubpw` — лише коли публікує ЛІГА: ні для модуля, ні там, де модуль підмінив ЛІГА при ролях vcs/notify", () => {
  assert.ok(!pubItems({ space: CAPS("static-publish") }).includes("pubpw"));
  assert.ok(!pubItems({ space: OUT("static-publish") }).includes("pubpw"));
  assert.ok(pubItems({ space: LIGAISH() }).includes("pubpw"));
  assert.ok(pubItems({ space: { id: "x" } }).includes("pubpw"), "стара форма без capabilities");
  assert.ok(pubItems({}).includes("pubpw"), "без `space` — як було");
});

test("Teams у дропдауні — лише з роллю notify; без неї пункт не висить вічним «перевіряю…»", () => {
  // Без ролі `app.js` тримає `teams: null` ВІЧНО (стану тиші там нема, `/api/teams-mute` → 409).
  assert.ok(!pubItems({ space: CAPS("static-publish"), teams: null }).includes("teamsnotify"));
  // З роллю `null` — це коротка мить завантаження: пункт стоїть вимкненим з причиною.
  const it = barModel({ ...base, space: LIGAISH(), teams: null }).zone3
    .find((x) => x.id === "publish").items.find((x) => x.id === "teamsnotify");
  assert.equal(it.disabled, true);
  assert.equal(it.whyKey, "whyTeamsLoading");
  // модуль із роллю notify: Teams живий, пароля ЛІГА нема
  assert.ok(pubItems({ space: OUT("static-publish"), teams: { channel: "c", muted: false } })
    .includes("teamsnotify"));
});

test("стара форма відповіді (без `capabilities`) — не знаємо → не крадемо, як і було", () => {
  assert.deepEqual(barModel({ ...base, space: { id: "p" } }).zone3.map((x) => x.id), ["figma", "gl", "publish"]);
});

test("публікація: `legacy` на контролі каже, чий це постачальник (розмітка ховає застереження про ЛІГА-гейт)", () => {
  const ctl = (space) => barModel({ ...base, space }).zone3.find((x) => x.id === "publish");
  assert.equal(ctl(LIGAISH()).legacy, true);
  assert.equal(ctl(CAPS("static-publish")).legacy, false);
  assert.equal(ctl(undefined).legacy, true);
});

test("локальна публікація: «Відкрити» і «Скопіювати» несуть підпис «локально» (з часом, коли він відомий)", () => {
  const items = (o) => Object.fromEntries(barModel({ ...base, space: CAPS("static-publish"), ...o }).zone3
    .find((x) => x.id === "publish").items.map((x) => [x.id, x]));
  const local = items({ pubLocal: true, pubWhen: "5 хв тому" });
  assert.equal(local.openpreview.subKey, "publishLocalSub");
  assert.deepEqual(local.openpreview.subArgs, ["5 хв тому"]);
  assert.equal(local.copylink.subKey, "publishLocalLinkSub");
  const noWhen = items({ pubLocal: true });
  assert.deepEqual(noWhen.openpreview.subArgs, [""]);
  const ext = items({});
  assert.equal(ext.openpreview.subKey, undefined, "не локальна — без підпису");
  assert.equal(ext.copylink.subKey, undefined);
});

test("публікація для `published`: непублікована — «Опублікувати» й вимкнені відкриття/посилання з причиною", () => {
  const m = barModel({ ...base, published: false, space: CAPS("static-publish") });
  const pub = m.zone3.find((x) => x.id === "publish");
  assert.equal(pub.labelKey, "publish");
  assert.equal(pub.items.find((x) => x.id === "openpreview").whyKey, "whyNoPublish");
  assert.equal(pub.items.find((x) => x.id === "copylink").whyKey, "whyNoPublish");
});

/* ── публікація на свій Vercel (2b-1, Task 3): застереження в дропдауні ───────────────────────
   Сервер віддає для простору з модулем «за адресою» `publish_gate` (`false` — превʼю публічне) і, коли пароль
   змінено після публікації, `publish_gate_stale: true`. Смуга (`barState`) переказує їх як `pubGate` і
   `pubGateStale`; модель каже, які ЗАСТЕРЕЖЕННЯ малювати (`notes` на контролі публікації) — даними (ключ словника),
   а не готовим текстом. Лише для МОДУЛЬНОГО постачальника: ЛІГА має своє (`pubGateTruth`), а поле відсутнє — мовчання. */
const VERCEL = CAPS("vercel-publish");
const notesOf = (o) => barModel({ ...base, ...o }).zone3.find((x) => x.id === "publish")?.notes;

test("Vercel без пароля (`pubGate: false`): застереження «превʼю публічне»", () => {
  assert.deepEqual(notesOf({ space: VERCEL, pubGate: false }), [{ id: "public", key: "publishPublicWarn" }]);
});

test("Vercel із паролем (`pubGate: true`) — застережень нема", () => {
  assert.deepEqual(notesOf({ space: VERCEL, pubGate: true }), []);
});

test("Vercel: пароль змінено після публікації (`pubGateStale`) — «перепублікуйте»; разом із публічним — обидва, публічне першим", () => {
  assert.deepEqual(notesOf({ space: VERCEL, pubGate: true, pubGateStale: true }), [{ id: "stale", key: "publishGateStale" }]);
  assert.deepEqual(notesOf({ space: VERCEL, pubGate: false, pubGateStale: true }),
    [{ id: "public", key: "publishPublicWarn" }, { id: "stale", key: "publishGateStale" }]);
});

test("поля від сервера НЕМАЄ (undefined/null/не булеве) — нічого не малюємо: мовчання краще за вигадану тривогу", () => {
  for (const pubGate of [undefined, null, 0, "", "false", []]) {
    assert.deepEqual(notesOf({ space: VERCEL, pubGate }), [], `pubGate=${JSON.stringify(pubGate)}`);
  }
  for (const pubGateStale of [undefined, null, false, 1, "true"]) {
    assert.deepEqual(notesOf({ space: VERCEL, pubGate: true, pubGateStale }), [], `pubGateStale=${JSON.stringify(pubGateStale)}`);
  }
  assert.deepEqual(notesOf({ space: VERCEL }), []);
});

test("ЛІГА: навіть із `pubGate: false`/`pubGateStale: true` у стані — жодних модульних застережень (в неї своє, `pubGateTruth`)", () => {
  for (const space of [LIGAISH(), undefined, { id: "x" }]) {
    assert.deepEqual(notesOf({ space, pubGate: false, pubGateStale: true }), [], JSON.stringify(space));
  }
});

test("static-publish (модуль «у теку»): сервер полів не дає — застережень нема", () => {
  assert.deepEqual(notesOf({ space: CAPS("static-publish") }), []);
});

test("застереження Vercel не додають пунктів у дропдаун і не чіпають `legacy`", () => {
  assert.deepEqual(pubItems({ space: VERCEL, pubGate: false, pubGateStale: true, teams: null }), ["togglepub", "openpreview", "copylink"]);
  const ctl = barModel({ ...base, space: VERCEL, pubGate: false }).zone3.find((x) => x.id === "publish");
  assert.equal(ctl.legacy, false);
});

test("ключі застережень Vercel є у словнику обох мов", () => {
  for (const n of notesOf({ space: VERCEL, pubGate: false, pubGateStale: true })) {
    assert.equal(typeof DICT.uk[n.key], "string", n.key);
    assert.equal(typeof DICT.en[n.key], "string", n.key);
  }
});

/* ── роль notify (4c-3): пункт «Сповіщати Teams» — за capabilities.notify ─────────────────── */

test("дропдаун публікації 0.13.0 → тепер: той самий для всіх станів знімка (before-4c3.json, ключ `menu`)", () => {
  /* Знімок знято на 0.13.0 (пункт за прапорцем простору). Простори знімка не несуть `capabilities.notify` — а без ключа
     «не знаємо → не крадемо», тож відповідь мусить збігтися ПОБАЙТНО, включно з вимкненими пунктами й причинами. */
  const snap = JSON.parse(readFileSync(new URL("./fixtures/notify/before-4c3.json", import.meta.url), "utf8")).menu;
  /* 4d-4c: прапорця `integrations` сервер не шле, тож заморожений вхід знімка переводимо у форму, яку шле сервер тепер:
     `integrations: true` із `publish: "legacy"` → ЛІГА (compat, ключів vcs/notify нема); модуль із інтеграціями → ролі vcs/notify
     є; `integrations: false` → ролей нема. Стара форма без `capabilities` й `integrations: false` більше не виражається. */
  const adapt = (input) => {
    const sp = input.space;
    if (!sp || typeof sp !== "object" || !("integrations" in sp)) return input;
    const { integrations, ...rest } = sp;
    if (!rest.capabilities) return integrations === false ? null : { ...input, space: rest };
    const caps = { ...rest.capabilities };
    if (caps.publish === "legacy") return { ...input, space: { ...rest, capabilities: { ...caps, publish: "vercel-publish" }, compat: { publish: "design-canvas" } } };
    const roles = integrations ? { vcs: "git-sync", notify: "supabase-teams" } : NO_ROLES;
    return { ...input, space: { ...rest, capabilities: { ...roles, ...caps } } };
  };
  const keys = Object.keys(snap.input).filter((k) => adapt(snap.input[k]) !== null);
  assert.ok(keys.length >= 10, "знімок не порожній");
  assert.deepEqual(Object.keys(snap.input).filter((k) => !keys.includes(k)), ["old_shape_false"]);
  for (const key of keys) {
    const pub = barModel({ ...base, ...adapt(snap.input[key]) }).zone3.find((x) => x.id === "publish");
    const got = pub ? { items: pub.items.map((x) => x.id), teamsnotify: pub.items.find((x) => x.id === "teamsnotify") || null }
      : { items: null, teamsnotify: null };
    assert.deepEqual(got, snap.result[key], `стан «${key}» розійшовся зі знімком 0.13.0`);
  }
});

test("Teams у дропдауні — за роллю notify: модуль його має, notify: null (роль вимкнено) — ні", () => {
  const sp = (notify, o = {}) => ({ id: "p", name: "P", color: "space-2",
    capabilities: { publish: "static-publish", tokens: null, notify }, ...o });
  const teams = { channel: "dc/t1", muted: false };
  assert.ok(pubItems({ space: sp("fake-notify"), teams }).includes("teamsnotify"), "модуль ролі notify");
  assert.ok(pubItems({ space: sp("supabase-teams"), teams }).includes("teamsnotify"));
  assert.ok(!pubItems({ space: sp(null), teams }).includes("teamsnotify"),
    "роль вимкнено — пункту нема (інакше вічне «перевіряю стан у базі…»)");
  assert.ok(!pubItems({ space: sp(null), teams }).includes("teamsnotify"));
  const it = barModel({ ...base, space: sp("fake-notify"), teams: null }).zone3.find((x) => x.id === "publish").items
    .find((x) => x.id === "teamsnotify");
  assert.equal(it.whyKey, "whyTeamsLoading", "роль є, стан ще вантажиться — причина, а не зникнення");
});

test("`pubpw` є для мігрованого запису ЛІГА (compat.publish), хоч capabilities.publish — id модуля (4d-3c)", () => {
  const mig = LIGAISH("vercel-publish");
  assert.ok(pubItems({ space: mig }).includes("pubpw"));
  assert.ok(!pubItems({ space: OUT("vercel-publish") }).includes("pubpw"), "без compat — модуль, пароля ЛІГА нема");
});

/* ── Пігулка оновлення й «Відгук» переїхали зі смуги (0.25.0) ─────────────────────────────────────────────────────────
   Пігулку веде рядок вкладок (`tabs-model.js`/`tabs-view.js`, `pillModel` — `update-model.test.mjs`), «Відгук» — острівець (`island.js`).
   Присутність `update` у стані смузі нічого не додає ні на одному екрані. */
const UPD = { current: "0.1.0", latest: "0.2.0", available: true, state: "ok", checked_at: 1, boot: "a", restart_failed: false };

test("оновлення в стані не додає контролів у смугу (пігулка й «Відгук» — не тут)", () => {
  for (const o of [{}, { homeOpen: true }, { homeOpen: true, homePage: "conn" }, { homeOpen: true, homePage: "wiz" }, { hasIteration: false }]) {
    const a = barModel({ ...base, ...o });
    for (const upd of [UPD, null, { ...UPD, available: false, restart_failed: true }]) {
      assert.deepEqual(barModel({ ...base, ...o, update: upd }), a, `${JSON.stringify(o)} / ${JSON.stringify(upd)}`);
    }
  }
});

/* «В Figma» вимкнено в просторі (`tools.figma === false`, етап Е) — кнопки в смузі нема; решта зони 3 на місці. */
test("«В Figma» вимкнено в просторі — кнопки нема; увімкнено/без ключа — є", () => {
  const ids = (space) => barModel({ ...base, space }).zone3.map((x) => x.id);
  const sp = { id: "p", name: "P", color: "space-1" };
  assert.ok(!ids({ ...sp, tools: { figma: false } }).includes("figma"));
  assert.ok(ids({ ...sp, tools: { figma: true } }).includes("figma"));
  assert.ok(ids(sp).includes("figma"), "відповідь без `tools` — увімкнено");
  assert.ok(ids({ ...sp, tools: { figma: false } }).includes("publish"), "решта зони 3 лишається");
});

/* flow-2c: П Т-В12 — іконка експорту в зоні 2: лише «Флоу» з побудованим полотном (`flowExport`), ярус `TIERS.view` (на вузькому вікні — в «⋯»). */
test("flow-2c Т-В12: контрол `export` є лише при mode flow і flowExport; ярус TIERS.view", () => {
  const ex = (s) => barModel(s).zone2.find((x) => x.id === "export");
  const c = ex({ ...base, mode: "flow", flowExport: true });
  assert.ok(c, "у «Флоу» з полотном іконка є");
  assert.equal(c.tier, TIERS.view);
  assert.equal(ex({ ...base, mode: "flow" }), undefined, "без flowExport (проблеми, порожнє полотно) — нема");
  assert.equal(ex({ ...base, mode: "flow", flowExport: false }), undefined);
  for (const mode of ["layout", "overview"]) assert.equal(ex({ ...base, mode, flowExport: true }), undefined, `${mode}: у «Макеті» й «Огляді» нема`);
  assert.equal(ex({ ...base, mode: "flow", flowExport: true, homeOpen: true }), undefined, "екран «Задачі» — склад порожній");
});

test("flow-2c Т-В12: на ярусі нижче TIERS.view експорт — у «⋯», вище — у смузі; решту контролів не зсунуто", () => {
  const s = { ...base, mode: "flow", flowExport: true };
  const z = barModel(s).zone2;
  assert.ok(overflowAt(z, TIERS.view).map((x) => x.id).includes("export"), "рівно на порозі — вже в «⋯»");
  assert.ok(visibleAt(z, TIERS.view + 1).map((x) => x.id).includes("export"), "на порозі+1 — у смузі");
  assert.deepEqual(z.filter((x) => x.id !== "export").map((x) => x.id), barModel({ ...base, mode: "flow" }).zone2.map((x) => x.id), "решта зони 2 — та сама, в тому самому порядку");
  const ids = [...barModel(s).zone1, ...z, ...barModel(s).zone3].map((x) => x.id);
  assert.equal(new Set(ids).size, ids.length, "id унікальні");
});

/* Крапка «у превʼю» у рядку переліку ітерацій: прапор `rowPub` на зоні `iter` — рівно тоді, коли «Опублікувати ▾» пропонує
   `togglepub` (одна умова, без копії логіки). */
test("зона iter: rowPub збігається з наявністю togglepub у дропдауні публікації", () => {
  const spaces = [
    ["без простору (стара форма)", undefined],
    ["простір з модулем публікації", CAPS("static-publish")],
    ["простір ЛІГА (compat)", LIGAISH()],
    ["простір без публікації", CAPS(null)],
  ];
  for (const [name, space] of spaces) {
    const m = barModel({ ...base, space, iterList: [{ id: "it1", label: "Іт.1", note: "" }] });
    const pub = m.zone3.find((x) => x.id === "publish");
    const hasToggle = !!pub && pub.items.some((i) => i.id === "togglepub");
    assert.equal(m.zone1.find((x) => x.id === "iter").rowPub, hasToggle, name);
  }
  assert.equal(barModel({ ...base, space: CAPS(null) }).zone1.find((x) => x.id === "iter").rowPub, false);
  assert.equal(barModel({ ...base, space: CAPS("static-publish") }).zone1.find((x) => x.id === "iter").rowPub, true);
});
