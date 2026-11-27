import assert from "node:assert/strict";
import test from "node:test";
import { execFileSync } from "node:child_process";

import { RESERVED_Q, LOOSE_ID, DRAFT_ID, draftFlow, looseFlow, flowStateOf, shotKey, stateQuery, checkState, rankNodes, readFlow, readFlows, framesOf, mainPath } from "../app/flow-model.js";
import { t } from "../app/i18n.js";

test("сторінка без стану ключується сама собою — кадри етапу 1 лишаються чинними", () => {
  assert.equal(shotKey("poshuk", null), "poshuk");
  assert.equal(shotKey("poshuk", {}), "poshuk");
});

test("стан дає окремий ключ, стабільний і безпечний для імені файла", () => {
  const k = shotKey("poshuk", { state: "empty" });
  assert.match(k, /^poshuk~[0-9a-f]{8}$/);
  assert.equal(k, shotKey("poshuk", { state: "empty" }), "ключ мусить бути стабільним");
});

test("порядок ключів у стані не міняє кадру: це той самий екран", () => {
  assert.equal(shotKey("p", { a: "1", b: "2" }), shotKey("p", { b: "2", a: "1" }));
});

test("різні стани — різні кадри", () => {
  assert.notEqual(shotKey("p", { state: "empty" }), shotKey("p", { state: "error" }));
});

test("стан не сміє захопити наші власні параметри", () => {
  for (const bad of ["it", "page", "bare", "ch", "v", "host"]) {
    assert.throws(() => checkState({ [bad]: "x" }), { message: t("flowStateReserved", bad) },
      `${bad} мусить бути відхилений`);
  }
  assert.ok(RESERVED_Q.has("page"));
  assert.ok(RESERVED_Q.has("host"), "host=1 — службовий параметр режиму хоста коментатора, не стан сторінки");
});

test("stateQuery дає кусок URL у стабільному порядку", () => {
  assert.equal(stateQuery({ b: "2", a: "1" }), "&a=1&b=2");
  assert.equal(stateQuery(null), "");
});

test("null і порожнє в стані — це ВІДСУТНІСТЬ стану, а не значення в URL", () => {
  // JSON цілком може принести `"state": null`. Без фільтра воно поїхало б у URL
  // рядком `&state=null` — макет отримав би стан, якого ніхто не оголошував.
  assert.equal(shotKey("p", { state: null }), "p");
  assert.equal(stateQuery({ state: null, other: undefined, blank: "" }), "");
});

test("ранг — найдовший шлях від входу, а не перший знайдений", () => {
  // a→b→c і a→c: c мусить стати в колонку 2, інакше стрілка a→c піде назад
  const ranks = rankNodes(
    [{ id: "a" }, { id: "b" }, { id: "c" }],
    [{ from: "a", to: "b" }, { from: "b", to: "c" }, { from: "a", to: "c" }],
  );
  assert.deepEqual([...ranks], [["a", 0], ["b", 1], ["c", 2]]);
});

test("ланцюг, описаний З КІНЦЯ, теж розкладається правильно", () => {
  // На цьому випадку падав перший варіант алгоритму: давав d=2 замість 3.
  const ranks = rankNodes(
    [{ id: "d" }, { id: "c" }, { id: "b" }, { id: "a" }],
    [{ from: "a", to: "b" }, { from: "b", to: "c" }, { from: "c", to: "d" }],
  );
  assert.equal(ranks.get("d"), 3);
});

test("коло з хвостом називає саме коло, а не хвіст", () => {
  assert.throws(
    () => rankNodes([{ id: "a" }, { id: "b" }, { id: "x" }],
                    [{ from: "a", to: "b" }, { from: "b", to: "a" }, { from: "b", to: "x" }]),
    { message: t("flowLoop", "a → b → a") },
  );
});

test("кілька входів — кожен у нульовій колонці", () => {
  const ranks = rankNodes([{ id: "a" }, { id: "b" }, { id: "c" }],
                          [{ from: "a", to: "c" }, { from: "b", to: "c" }]);
  assert.equal(ranks.get("a"), 0);
  assert.equal(ranks.get("b"), 0);
  assert.equal(ranks.get("c"), 1);
});

test("замкнене коло — помилка декларації, а не привід малювати як вийде", () => {
  assert.throws(
    () => rankNodes([{ id: "a" }, { id: "b" }],
                    [{ from: "a", to: "b" }, { from: "b", to: "a" }]),
    { message: t("flowLoop", "a → b → a") },
  );
});

test("вузол сам на себе — теж коло", () => {
  assert.throws(() => rankNodes([{ id: "a" }], [{ from: "a", to: "a" }]),
                { message: t("flowLoop", "a → a") });
});

const PAGES = ["holovna", "poshuk", "stattia"];

test("справний флоу читається, підпис береться з pages.json, коли свого немає", () => {
  const r = readFlow({ flows: [{ id: "f", title: "Пошук", nodes: [
    { id: "n1", page: "holovna" },
    { id: "n2", page: "poshuk", label: "Свій підпис" },
  ], edges: [{ from: "n1", to: "n2", label: "Вводить запит" }] }] },
    PAGES.map((id) => ({ id, name: id.toUpperCase() })));
  assert.deepEqual(r.problems, []);
  assert.equal(r.flows[0].nodes[0].label, "HOLOVNA");
  assert.equal(r.flows[0].nodes[1].label, "Свій підпис");
});

test("вузол на зниклу сторінку не малюється — і це ПОМІТНО, а не тихо", () => {
  const r = readFlow({ flows: [{ id: "f", nodes: [
    { id: "n1", page: "holovna" }, { id: "zomb", page: "znykla" },
  ], edges: [{ from: "n1", to: "zomb" }] }] }, PAGES.map((id) => ({ id, name: id })));
  assert.equal(r.flows[0].nodes.length, 1);
  assert.equal(r.flows[0].edges.length, 0, "ребро у викинутий вузол теж іде");
  assert.deepEqual(r.problems, [
    t("flowNoPage", t("flowNode", "zomb"), "znykla"),
    t("flowEdgeNoNode", "n1", "zomb"),
  ]);
});

test("два вузли на той самий екран — помилка: читач шукатиме різницю й не знайде", () => {
  const r = readFlow({ flows: [{ id: "f", nodes: [
    { id: "a", page: "poshuk" }, { id: "b", page: "poshuk" },
  ], edges: [] }] }, PAGES.map((id) => ({ id, name: id })));
  assert.deepEqual(r.problems, [t("flowDupScreen", "a", "b", "poshuk")]);
});

test("той самий page з РІЗНИМ станом — два законні вузли", () => {
  const r = readFlow({ flows: [{ id: "f", nodes: [
    { id: "a", page: "poshuk" },
    { id: "b", page: "poshuk", state: { state: "empty" } },
  ], edges: [] }] }, PAGES.map((id) => ({ id, name: id })));
  assert.deepEqual(r.problems, []);
});

test("замкнене коло не валить увесь файл — падає лише своя смуга", () => {
  const r = readFlow({ flows: [
    { id: "bad", nodes: [{ id: "a", page: "holovna" }, { id: "b", page: "poshuk" }],
      edges: [{ from: "a", to: "b" }, { from: "b", to: "a" }] },
    { id: "good", nodes: [{ id: "c", page: "stattia" }], edges: [] },
  ] }, PAGES.map((id) => ({ id, name: id })));
  assert.equal(r.flows.length, 1, "справна смуга мусить лишитись");
  assert.equal(r.flows[0].id, "good");
  assert.equal(r.problems[0], `${t("flowAt", "bad")}: ${t("flowLoop", "a → b → a")}`);
});

test("сторінки поза графом віддаються окремо — це група «не у флоу»", () => {
  const r = readFlow({ flows: [{ id: "f", nodes: [{ id: "a", page: "holovna" }], edges: [] }] },
                     PAGES.map((id) => ({ id, name: id })));
  assert.deepEqual(r.orphans.map((p) => p.id), ["poshuk", "stattia"]);
});

test("немає файла зовсім — не помилка: флоу ще не описували", () => {
  const r = readFlow(null, PAGES.map((id) => ({ id, name: id })));
  assert.deepEqual(r.flows, []);
  assert.deepEqual(r.problems, []);
  assert.equal(r.orphans.length, 3);
});

test("жодна сторінка не зникає: вона або у графі, або в «не у флоу»", () => {
  const pages = ["holovna", "poshuk", "stattia"].map((id) => ({ id, name: id }));
  const r = readFlow({ flows: [
    { id: "bad", nodes: [{ id: "a", page: "holovna" }, { id: "b", page: "poshuk" }],
      edges: [{ from: "a", to: "b" }, { from: "b", to: "a" }] },
  ] }, pages);
  const shown = new Set([...r.flows.flatMap((f) => f.nodes.map((n) => n.page)),
                         ...r.orphans.map((p) => p.id)]);
  assert.deepEqual([...shown].sort(), ["holovna", "poshuk", "stattia"]);
});

test("побитий формат — це problems, а не падіння всього читання", () => {
  const pages = ["holovna", "poshuk"].map((id) => ({ id, name: id }));

  const noFlows = readFlow({ flows: { id: "f" } }, pages);
  assert.notEqual(noFlows.problems.length, 0, "«flows» не список");
  assert.deepEqual(noFlows.flows, []);
  assert.deepEqual(noFlows.orphans.map((p) => p.id), ["holovna", "poshuk"]);

  const noNodes = readFlow({ flows: [{ id: "f", nodes: { id: "a" }, edges: [] }] }, pages);
  assert.notEqual(noNodes.problems.length, 0, "«nodes» не список");
  assert.deepEqual(noNodes.flows, []);

  const noEdges = readFlow(
    { flows: [{ id: "f", nodes: [{ id: "a", page: "holovna" }], edges: "нема" }] }, pages);
  assert.notEqual(noEdges.problems.length, 0, "«edges» не список");
  assert.deepEqual(noEdges.flows, []);
  assert.deepEqual(noEdges.orphans.map((p) => p.id), ["holovna", "poshuk"],
    "сторінки пропущеної смуги мусять знайтись у «не у флоу»");
});

test("другий вузол із тим самим id — викинуто: інакше ребра мовчки неоднозначні", () => {
  const pages = ["holovna", "poshuk"].map((id) => ({ id, name: id }));
  const r = readFlow({ flows: [{ id: "f", nodes: [
    { id: "a", page: "holovna" }, { id: "a", page: "poshuk" },
  ], edges: [] }] }, pages);
  assert.equal(r.flows[0].nodes.length, 1);
  assert.equal(r.flows[0].nodes[0].page, "holovna", "лишається перший");
  assert.deepEqual(r.problems, [t("flowDupId", t("flowNode", "a"))]);
  assert.deepEqual(r.orphans.map((p) => p.id), ["poshuk"]);
});

test("стрілка сама в себе — викидаємо стрілку, а не всю смугу", () => {
  const pages = ["holovna", "poshuk"].map((id) => ({ id, name: id }));
  const r = readFlow({ flows: [{ id: "f", nodes: [
    { id: "a", page: "holovna" }, { id: "b", page: "poshuk" },
  ], edges: [{ from: "a", to: "a" }, { from: "a", to: "b" }] }] }, pages);
  assert.equal(r.flows.length, 1, "смуга мусить лишитись");
  assert.equal(r.flows[0].edges.length, 1);
  assert.deepEqual(r.problems, [t("flowEdgeSelf", "a", "a")]);
  assert.equal(r.flows[0].ranks.get("b"), 1);
});

test("«&» чи «=» у значенні стану не схлопує два різні екрани", () => {
  // Було: shotKey хешував сирий `k=v`, а stateQuery для URL екранував — дві
  // функції одного файла розходились у тому, що вважають однаковим станом.
  // {a:1, b:2} і {a:"1&b=2"} давали ОДИН ключ, і readFlow звинувачував автора
  // в дублі, якого той не робив.
  assert.notEqual(shotKey("p", { a: "1", b: "2" }), shotKey("p", { a: "1&b=2" }));
  const pages = [{ id: "poshuk", name: "Пошук" }];
  const r = readFlow({ flows: [{ id: "f", nodes: [
    { id: "a", page: "poshuk", state: { q: "закон", tab: "усі" } },
    { id: "b", page: "poshuk", state: { q: "закон&tab=усі" } },
  ], edges: [] }] }, pages);
  assert.deepEqual(r.problems, [], "це два різні екрани, автор нічого не дублював");
  assert.equal(r.flows[0].nodes.length, 2);
});

test("«state»: «empty» замість {state: «empty»} — описка, а не другий екран", () => {
  assert.throws(() => checkState("empty"), { message: t("flowStateNotObject", "string") });
  assert.throws(() => checkState(42), { message: t("flowStateNotObject", "number") });
  assert.throws(() => checkState(true), { message: t("flowStateNotObject", "boolean") });
  assert.throws(() => checkState(["empty"]), { message: t("flowStateNotObject", t("flowArray")) },
    "масив — теж не стан, і саме масивом (не «object») мусить бути названий");
  checkState(null);            // відсутність стану — це не описка
  checkState(undefined);
  const pages = [{ id: "poshuk", name: "Пошук" }];
  const r = readFlow({ flows: [{ id: "f", nodes: [
    { id: "a", page: "poshuk" }, { id: "b", page: "poshuk", state: "empty" },
  ], edges: [] }] }, pages);
  assert.equal(r.flows[0].nodes.length, 1, "описка не сміє стати законним екраном");
  assert.equal(r.problems[0], `${t("flowNode", "b")}: ${t("flowStateNotObject", "string")}`);
});

test("null серед смуг, вузлів і ребер — це problems, а не TypeError", () => {
  const pages = ["holovna", "poshuk"].map((id) => ({ id, name: id }));
  const r = readFlow({ flows: [
    null,
    { id: "f", nodes: [{ id: "a", page: "holovna" }, null, "вузол"], edges: [null] },
  ] }, pages);
  assert.equal(r.flows.length, 1);
  assert.equal(r.flows[0].nodes.length, 1);
  assert.equal(r.problems.length, 4, r.problems.join(" | "));
  assert.equal(r.problems[0], t("flowNotObject", t("flowAtIndex", 1)));
});

test("описка в назві кореневого ключа не мовчить, як «файла немає»", () => {
  const pages = [{ id: "holovna", name: "Головна" }];
  assert.deepEqual(readFlow(null, pages).problems, [], "немає файла — не помилка");
  assert.deepEqual(readFlow(undefined, pages).problems, []);
  for (const bad of [{ flowz: [] }, "рядок", [{ id: "f" }], 42]) {
    const r = readFlow(bad, pages);
    assert.notEqual(r.problems.length, 0, `${JSON.stringify(bad)}: мусить сказати, що не так`);
    assert.deepEqual(r.flows, []);
    assert.deepEqual(r.orphans.map((p) => p.id), ["holovna"]);
  }
});

test("зарезервований ключ у стані вузла стає problems, а не тихо їде в URL", () => {
  const pages = [{ id: "poshuk", name: "Пошук" }];
  const r = readFlow({ flows: [{ id: "f", nodes: [
    { id: "a", page: "poshuk", state: { page: "інша" } },
  ], edges: [] }] }, pages);
  assert.deepEqual(r.flows[0].nodes, []);
  assert.deepEqual(r.problems, [`${t("flowNode", "a")}: ${t("flowStateReserved", "page")}`]);
});

test("stateQuery екранує ключ і значення — інакше стан ламає власний URL", () => {
  assert.equal(stateQuery({ q: "a&b=c" }), "&q=a%26b%3Dc");
  assert.equal(stateQuery({ "a b": "1" }), "&a%20b=1");
});

test("orphans — завжди новий масив, а не той, що дав викликач", () => {
  const pages = [{ id: "holovna", name: "Головна" }];
  for (const raw of [null, { flowz: [] }, { flows: "не список" }, { flows: [] }]) {
    const r = readFlow(raw, pages);
    assert.notStrictEqual(r.orphans, pages, `${JSON.stringify(raw)}: віддано масив викликача`);
  }
  readFlow(null, pages).orphans.push({ id: "чуже" });
  assert.equal(pages.length, 1, "масив викликача мусить лишитись цілим");
});

test("вузол на теку (isGroup) — помилка: тека не відкривається як екран", () => {
  const pages = [{ id: "grupa", name: "Список", isGroup: true },
                 { id: "holovna", name: "Головна" }];
  const r = readFlow({ flows: [{ id: "f", nodes: [
    { id: "a", page: "grupa" }, { id: "b", page: "holovna" },
  ], edges: [] }] }, pages);
  assert.equal(r.flows[0].nodes.length, 1);
  assert.equal(r.problems[0], t("flowIsGroup", t("flowNode", "a"), "grupa"));
});

test("вузол на теку за kind (без isGroup) — теж помилка", () => {
  const pages = [{ id: "grupa", name: "Список", kind: "folder" },
                 { id: "holovna", name: "Головна" }];
  const r = readFlow({ flows: [{ id: "f", nodes: [
    { id: "a", page: "grupa" }, { id: "b", page: "holovna" },
  ], edges: [] }] }, pages);
  assert.equal(r.flows[0].nodes.length, 1);
  assert.equal(r.problems[0], t("flowIsGroup", t("flowNode", "a"), "grupa"));
});

test("явний kind:page перемагає зайвий isGroup — це сторінка, як у pm.kind_of", () => {
  const pages = [{ id: "dvoyaka", name: "Двоїста", kind: "page", isGroup: true }];
  const r = readFlow({ flows: [{ id: "f", nodes: [{ id: "a", page: "dvoyaka" }], edges: [] }] }, pages);
  assert.deepEqual(r.problems, []);
  assert.equal(r.flows[0].nodes.length, 1);
});

test("вузол без id — скарга про ВІДСУТНІЙ id, а не про зайнятий", () => {
  /* Перша перевірка вузла була про дублі (`ids.has(node.id)`), а не про те, чи id
     взагалі є. Наслідок був подвійний, і обидві половини тихі:
       — ОДИН вузол без id проходив як законний екран з `id: undefined` і БЕЗ
         жодної скарги (перевірено: `problems` порожній);
       — ДРУГИЙ такий діставав «id вже зайнятий у цій смузі», тобто скаргу на
         поле, якого автор ніколи не писав.
     Найімовірніша описка автора тут — просто забути рядок `"id": …`, і саме її
     повідомлення мусить назвати. */
  const pages = [{ id: "holovna", name: "Головна" }, { id: "poshuk", name: "Пошук" }];
  const AT = t("flowAt", "f");    // усі смуги нижче — флоу з id "f"
  const one = readFlow({ flows: [{ id: "f", nodes: [
    { page: "holovna" }, { id: "b", page: "poshuk" },
  ], edges: [] }] }, pages);
  assert.equal(one.flows[0].nodes.length, 1, "вузол без id не сміє стати законним екраном");
  assert.equal(one.flows[0].nodes[0].id, "b");
  assert.equal(one.problems[0], t("flowNoId", t("flowNodeIndex", 1, AT)));
  assert.notEqual(one.problems[0], t("flowDupId", t("flowNodeIndex", 1, AT)),
    "скарга вказувала б у поле, якого автор ніколи не писав");
  assert.deepEqual(one.orphans.map((p) => p.id), ["holovna"],
    "сторінка викинутого вузла мусить знайтись у «не у флоу»");

  // Порожній рядок — те саме: id, за яким не можна ні знайти вузол, ні описати ребро.
  const blank = readFlow({ flows: [{ id: "f", nodes: [{ id: "", page: "holovna" }],
                                     edges: [] }] }, pages);
  assert.equal(blank.problems[0], t("flowNoId", t("flowNodeIndex", 1, AT)));
  assert.deepEqual(blank.flows[0].nodes, []);

  /* Не рядок — теж «немає id»: id їде в імена й ключі (у `app/app.js` він стає
     `\`${i}\\u0000${id}\``), а числовий чи логічний id зробив би вузол
     невимовним у ребрах і в скаргах — `«0»` там взагалі falsy. */
  const num = readFlow({ flows: [{ id: "f", nodes: [{ id: 3, page: "holovna" }],
                                   edges: [] }] }, pages);
  assert.equal(num.problems[0], t("flowNoId", t("flowNode", 3)));
  assert.deepEqual(num.flows[0].nodes, []);

  // І двоє без id дають ДВІ однакові скарги про відсутній id, а не одну про дубль.
  const two = readFlow({ flows: [{ id: "f", nodes: [
    { page: "holovna" }, { page: "poshuk" },
  ], edges: [] }] }, pages);
  assert.equal(two.problems.length, 2, two.problems.join(" | "));
  assert.deepEqual(two.problems, [
    t("flowNoId", t("flowNodeIndex", 1, AT)),
    t("flowNoId", t("flowNodeIndex", 2, AT)),
  ]);
});

// ═══ Флоу 2, етап А: readFlows (формат v3 і v1) ═══


const FPAGES = [
  { id: "welcome", name: "Welcome" }, { id: "signup", name: "Create account" },
  { id: "signup-taken", name: "Email taken" }, { id: "home", name: "Home" },
];
const v3 = (flows, extra = {}) => ({ version: 3, flows, ...extra });

test("v3: файл без version читається як v1 — кожна смуга стає флоу верхнього рівня", () => {
  const r = readFlows({ flows: [{ id: "a", nodes: [{ id: "n1", page: "home" }], edges: [] }] }, FPAGES);
  assert.equal(r.version, 1);
  assert.deepEqual(r.problems, []);
  assert.equal(r.flows[0].parent, null);
  assert.equal(r.flows[0].nodes[0].kind, "screen");
  assert.equal(r.flows[0].nodes[0].label, "Home");
});

test("v3: невідома версія — проблема, флоу не читаються", () => {
  const r = readFlows({ version: 4, flows: [] }, FPAGES);
  assert.equal(r.flows.length, 0);
  assert.deepEqual(r.problems, [t("flowBadVersion", 4)]);
  assert.equal(r.version, null, "версію не вгадуємо");
});

test("v3: петля не валить флоу — ребра назад законні", () => {
  const r = readFlows(v3([{ id: "f", nodes: [{ id: "a", page: "welcome" }, { id: "b", page: "home" }],
    edges: [{ from: "a", to: "b" }, { from: "b", to: "a", kind: "back" }] }]), FPAGES);
  assert.deepEqual(r.problems, []);
  assert.equal(r.flows[0].edges.length, 2);
});

test("v3: вузли за kind — start/end/decision/sub, підписи за замовчуванням", () => {
  const r = readFlows(v3([{ id: "f", nodes: [
    { id: "s", kind: "start" }, { id: "d", kind: "decision", label: "Так?" },
    { id: "x", kind: "sub", flow: "g" }, { id: "e", kind: "end" }], edges: [] },
    { id: "g", title: "Вкладений", parent: "f", nodes: [], edges: [] }]), FPAGES);
  assert.deepEqual(r.problems, []);
  const k = Object.fromEntries(r.flows[0].nodes.map((n) => [n.id, n]));
  assert.equal(k.s.label, t("flowStart"));
  assert.equal(k.e.label, t("flowEnd"));
  assert.equal(k.d.label, "Так?");
  assert.equal(k.x.flow, "g");
  assert.equal(r.flows[1].parent, "f");
});

test("v3: стани під екраном — page або state, рівно одне; ключ кадру свій", () => {
  const r = readFlows(v3([{ id: "f", nodes: [{ id: "n", page: "signup", states: [
    { id: "taken", page: "signup-taken" }, { id: "err", state: { error: "1" }, label: "Помилка" },
    { id: "both", page: "signup-taken", state: { a: "1" } }, { id: "none" }] }], edges: [] }]), FPAGES);
  const st = r.flows[0].nodes[0].states;
  assert.deepEqual(st.map((s) => s.id), ["taken", "err"]);
  assert.equal(st[0].key, "signup-taken");
  assert.equal(st[0].label, "Email taken");
  assert.match(st[1].key, /^signup~[0-9a-f]{8}$/);
  assert.deepEqual(r.problems, [t("flowStateOneOf", "both", "n"), t("flowStateOneOf", "none", "n")]);
});

test("v3: посилання на стан `вузол#стан` у ребрі; невідомий стан — ребро викинуто", () => {
  const r = readFlows(v3([{ id: "f", nodes: [
    { id: "d", kind: "decision", label: "?" },
    { id: "n", page: "signup", states: [{ id: "taken", page: "signup-taken" }] }],
    edges: [{ from: "d", to: "n#taken", kind: "branch", label: "Так" },
            { from: "d", to: "n#nope", kind: "branch", label: "Ні" }] }]), FPAGES);
  assert.equal(r.flows[0].edges.length, 1);
  assert.equal(r.flows[0].edges[0].to, "n");
  assert.equal(r.flows[0].edges[0].toState, "taken");
  assert.deepEqual(r.problems, [t("flowEdgeNoNode", "d", "n#nope")]);
});

test("v3: branch лише з рішення, невідомий kind — ребро викинуто з причиною", () => {
  const r = readFlows(v3([{ id: "f", nodes: [{ id: "a", page: "welcome" }, { id: "b", page: "home" }],
    edges: [{ from: "a", to: "b", kind: "branch" }, { from: "a", to: "b", kind: "jump" }] }]), FPAGES);
  assert.equal(r.flows[0].edges.length, 0);
  assert.deepEqual(r.problems, [t("flowBranchNotDecision", "a", "b"), t("flowEdgeKind", "a", "b", "jump")]);
});

test("v3: невідомий батько і коло батьків — флоу на верхньому рівні з проблемою", () => {
  const r = readFlows(v3([
    { id: "a", parent: "zzz", nodes: [], edges: [] },
    { id: "b", parent: "c", nodes: [], edges: [] }, { id: "c", parent: "b", nodes: [], edges: [] }]), FPAGES);
  assert.equal(r.flows.find((f) => f.id === "a").parent, null);
  assert.ok(r.flows.filter((f) => f.parent === null).length >= 2, "коло розірвано");
  assert.ok(r.problems.includes(t("flowParentUnknown", "a", "zzz")));
  assert.ok(r.problems.some((p) => p === t("flowParentLoop", "b") || p === t("flowParentLoop", "c")));
});

test("v3: дубль id флоу — другий викинуто", () => {
  const r = readFlows(v3([{ id: "a", nodes: [], edges: [] }, { id: "a", nodes: [], edges: [] }]), FPAGES);
  assert.equal(r.flows.length, 1);
  assert.deepEqual(r.problems, [t("flowDupFlowId", "a")]);
});

test("v3: pages.data — лише для відомих сторінок і лише список рядків", () => {
  const r = readFlows(v3([], { pages: { home: { data: ["balance", 5] }, ghost: { data: ["x"] } } }), FPAGES);
  assert.deepEqual(r.pages, { home: { data: ["balance"] } });
  assert.deepEqual(r.problems, [t("flowPagesDataItem", "home"), t("flowPagesUnknown", "ghost")]);
});

test("v3: pos — лише цілі ≥ 0; кривий pos знято, вузол лишився", () => {
  const r = readFlows(v3([{ id: "f", nodes: [{ id: "a", page: "home", pos: { col: 1.5, row: 0 } }], edges: [] }]), FPAGES);
  assert.equal(r.flows[0].nodes.length, 1);
  assert.equal(r.flows[0].nodes[0].pos, null);
  assert.deepEqual(r.problems, [t("flowPosBad", "a")]);
});

test("v3: path — лише відомі вузли", () => {
  const r = readFlows(v3([{ id: "f", nodes: [{ id: "a", page: "home" }], edges: [], path: ["a", "ghost"] }]), FPAGES);
  assert.deepEqual(r.flows[0].path, ["a"]);
  assert.deepEqual(r.problems, [t("flowPathUnknown", "f", "ghost")]);
});

test("v1: смуга без id або з повторним id не губиться — id вигадується (`lane-N`), проблема лишається", () => {
  const raw = { flows: [{ nodes: [{ id: "a", page: "home", pos: { col: 2, row: 1 } }], edges: [] },
                        { id: "x", nodes: [], edges: [] }, { id: "x", nodes: [{ id: "b", page: "welcome" }], edges: [] }] };
  const r = readFlows(raw, FPAGES);
  assert.equal(r.version, 1);
  assert.equal(r.flows.length, 3, "жодна смуга v1 не викидається");
  assert.deepEqual(r.flows.map((f) => f.rawFlow), [0, 1, 2]);
  assert.equal(new Set(r.flows.map((f) => f.id)).size, 3);
  assert.deepEqual(r.flows.map((f) => f.synth), [true, false, true], "synth — лише там, де id вигадано (без id, повторний)");
  assert.deepEqual(r.flows[0].nodes[0].pos, { col: 2, row: 1 });
  assert.equal(r.flows[0].nodes[0].rawNode, 0);
  assert.deepEqual(r.problems, [t("flowLaneNoId", 1), t("flowLaneDupId", "x")]);
});

test("v3: флоу без id і дубль id — викинуто (у v3 id обовʼязковий)", () => {
  const r = readFlows(v3([{ nodes: [], edges: [] }, { id: "a", nodes: [], edges: [] }, { id: "a", nodes: [], edges: [] }]), FPAGES);
  assert.deepEqual(r.flows.map((f) => f.id), ["a"]);
  assert.deepEqual(r.problems, [t("flowNoId", t("flowAtIndex", 1)), t("flowDupFlowId", "a")]);
});

test("id флоу з префіксом `__` зарезервовано: у v3 — викинуто, у v1 — вигадується новий", () => {
  assert.deepEqual(readFlows(v3([{ id: "__draft", nodes: [], edges: [] }]), FPAGES).problems, [t("flowIdReserved", "__draft")]);
  const r = readFlows({ flows: [{ id: "__loose", nodes: [], edges: [] }] }, FPAGES);
  assert.equal(r.flows.length, 1);
  assert.ok(!r.flows[0].id.startsWith("__"));
  assert.deepEqual(r.problems, [t("flowIdReserved", "__loose")]);
});

test("version: 1 явно — читається як v1; 2 і рядок «3» — проблема", () => {
  assert.equal(readFlows({ version: 1, flows: [] }, FPAGES).version, 1);
  assert.deepEqual(readFlows({ version: 2, flows: [] }, FPAGES).problems, [t("flowBadVersion", 2)]);
  assert.deepEqual(readFlows({ version: "3", flows: [] }, FPAGES).problems, [t("flowBadVersion", "3")]);
});

test("v3: нові проблеми — вид вузла, sub без flow, sub на невідомий флоу, route/side, states не список, path не список", () => {
  const r = readFlows(v3([{ id: "f", path: "nope", nodes: [
    { id: "q", kind: "weird" }, { id: "s1", kind: "sub" }, { id: "s2", kind: "sub", flow: "ghost" },
    { id: "a", page: "home", states: "x" }, { id: "b", page: "welcome" }],
    edges: [{ from: "a", to: "b", route: "zigzag", fromSide: "Q" }] }]), FPAGES);
  assert.deepEqual(r.problems, [t("flowNodeKind", "q", "weird"), t("flowSubNoFlow", "s1"), t("flowStatesNotList", "a"),
    t("flowRouteBad", "a", "b"), t("flowSideBad", "a", "b"), t("flowSubUnknown", "s2", "ghost")]);
  assert.equal(r.flows[0].edges[0].route, null);
  assert.equal(r.flows[0].edges[0].fromSide, null);
  assert.deepEqual(r.flows[0].path, []);
});

test("framesOf: усі кадри всіх флоу без повторів, разом зі станами", () => {
  const r = readFlows(v3([
    { id: "f", nodes: [{ id: "n", page: "signup", states: [{ id: "taken", page: "signup-taken" }] }], edges: [] },
    { id: "g", nodes: [{ id: "m", page: "signup" }, { id: "h", page: "home", state: { s: "empty" } }], edges: [] }]), FPAGES);
  const keys = framesOf(r).map((x) => x.key);
  assert.equal(keys.length, 3);
  assert.ok(keys.includes("signup") && keys.includes("signup-taken"));
  assert.deepEqual(r.orphans.map((p) => p.id), ["welcome"]);
});

test("v3: gesture — context і невідоме значення лишаються рядком (круговий запис); без нього — null; у v1 поля немає", () => {
  const r = readFlows(v3([{ id: "f", nodes: [{ id: "a", page: "welcome" }, { id: "b", page: "home" }],
    edges: [{ from: "a", to: "b", el: "x", gesture: "context" }, { from: "a", to: "b", gesture: "longpress" },
            { from: "a", to: "b", gesture: 5 }, { from: "a", to: "b" }] }]), FPAGES);
  assert.deepEqual(r.problems, []);
  assert.deepEqual(r.flows[0].edges.map((e) => e.gesture), ["context", "longpress", null, null]);
  const v1 = readFlows({ flows: [{ id: "a", nodes: [{ id: "n1", page: "home" }, { id: "n2", page: "welcome" }],
    edges: [{ from: "n1", to: "n2", gesture: "context" }] }] }, FPAGES);
  assert.equal(v1.flows[0].edges[0].gesture, null, "v1 жесту не має");
});

test("v3: два Старт читаються обидва — про це скаже перевірка (many-start), не читання", () => {
  const r = readFlows(v3([{ id: "f", nodes: [{ id: "s1", kind: "start" }, { id: "s2", kind: "start" }], edges: [] }]), FPAGES);
  assert.deepEqual(r.problems, []);
  assert.equal(r.flows[0].nodes.length, 2);
});

test("mainPath: path з файла; без нього — найкоротший Старт → найближчий Фініш лише по go і branch", () => {
  const nodes = [{ id: "s", kind: "start" }, { id: "a", page: "welcome" }, { id: "b", page: "home" }, { id: "e", kind: "end" }];
  const edges = [{ from: "s", to: "a" }, { from: "a", to: "e", kind: "when", when: "x" },
                 { from: "a", to: "b" }, { from: "b", to: "e" }];
  assert.deepEqual(mainPath(readFlows(v3([{ id: "f", nodes, edges }]), FPAGES).flows[0]), ["s", "a", "b", "e"]);
  assert.deepEqual(mainPath(readFlows(v3([{ id: "f", nodes, edges, path: ["s", "e"] }]), FPAGES).flows[0]), ["s", "e"]);
  assert.deepEqual(mainPath(readFlows(v3([{ id: "f", nodes: nodes.slice(1), edges: edges.slice(1) }]), FPAGES).flows[0]), []);
});

test("v3: ребро з стану в сам екран (`n#стан` → `n`) не самопосилання", () => {
  const r = readFlows(v3([{ id: "f", nodes: [{ id: "n", page: "signup", states: [{ id: "taken", page: "signup-taken" }] }],
    edges: [{ from: "n#taken", to: "n", kind: "back" }, { from: "n", to: "n" }, { from: "n#taken", to: "n#taken" }] }]), FPAGES);
  assert.equal(r.flows[0].edges.length, 1);
  assert.equal(r.flows[0].edges[0].fromState, "taken");
  assert.equal(r.flows[0].edges[0].toState, null);
  assert.deepEqual(r.problems, [t("flowEdgeSelf", "n", "n"), t("flowEdgeSelf", "n#taken", "n#taken")]);
});

test("v3: стан — дубль id, без id, не обʼєкт, невідома сторінка, тека, зарезервований параметр; ключ стану-сторінки без параметрів", () => {
  const pages = [...FPAGES, { id: "grp", name: "Group", kind: "folder" }];
  const r = readFlows(v3([{ id: "f", nodes: [{ id: "n", page: "signup", states: [
    { id: "a", page: "signup-taken" }, { id: "a", page: "home" }, { page: "home" }, 5,
    { id: "b", page: "nope" }, { id: "c", page: "grp" }, { id: "d", state: { it: "x" } }] }], edges: [] }]), pages);
  assert.deepEqual(r.flows[0].nodes[0].states.map((s) => s.id), ["a"]);
  assert.deepEqual(r.problems, [
    t("flowStateDupId", t("flowStateWho", "a", "n")), t("flowNoId", t("flowStateWhoIndex", 3, "n")),
    t("flowNodeNotObject", t("flowStateWhoIndex", 4, "n")), t("flowNoPage", t("flowStateWho", "b", "n"), "nope"),
    t("flowIsGroup", t("flowStateWho", "c", "n"), "grp"),
    `${t("flowStateWho", "d", "n")}: ${t("flowStateReserved", "it")}`]);
});

test("v3: вузол — немає id/дубль/не обʼєкт/немає сторінки/тека/кривий стан/дубль екрана; ребро не обʼєкт; смуга зі списками не списками", () => {
  const pages = [...FPAGES, { id: "grp", name: "Group", kind: "folder" }];
  const r = readFlows(v3([{ id: "f", nodes: [{ page: "home" }, { id: "a", page: "home" }, { id: "a", page: "welcome" }, 7,
    { id: "b", page: "ghost" }, { id: "c", page: "grp" }, { id: "d", page: "signup", state: "empty" },
    { id: "e", page: "home" }], edges: [1, { from: "a", to: "a" }] },
    { id: "g", nodes: "x", edges: [] }, { id: "h", nodes: [], edges: "y" }, "z"]), pages);
  assert.deepEqual(r.flows.map((f) => f.id), ["f"]);
  assert.deepEqual(r.flows[0].nodes.map((n) => n.id), ["a"]);
  assert.deepEqual(r.problems, [
    t("flowNoId", t("flowNodeIndex", 1, t("flowAt", "f"))), t("flowDupId", t("flowNode", "a")),
    t("flowNodeNotObject", t("flowNodeIndex", 4, t("flowAt", "f"))), t("flowNoPage", t("flowNode", "b"), "ghost"),
    t("flowIsGroup", t("flowNode", "c"), "grp"), `${t("flowNode", "d")}: ${t("flowStateNotObject", "string")}`,
    t("flowDupScreen", "a", "e", "home"), t("flowEdgeNotObject", 1, t("flowAt", "f")), t("flowEdgeSelf", "a", "a"),
    t("flowNodesNotList", t("flowAt", "g")), t("flowEdgesNotList", t("flowAt", "h")), t("flowNotObject", t("flowAtIndex", 4))]);
});

test("корінь: не обʼєкт / без flows / flows не список / немає файла", () => {
  assert.deepEqual(readFlows([], FPAGES).problems, [t("flowRootNotObject")]);
  assert.deepEqual(readFlows({}, FPAGES).problems, [t("flowRootNoFlows")]);
  assert.deepEqual(readFlows({ flows: {} }, FPAGES).problems, [t("flowFlowsNotList")]);
  const none = readFlows(null, FPAGES);
  assert.deepEqual(none.problems, []);
  assert.equal(none.orphans.length, FPAGES.length, "без файла всі сторінки — поза флоу");
});

test("v3: рангів і кола немає — читання не падає на колі (ребро туди-назад)", () => {
  const r = readFlows(v3([{ id: "f", nodes: [{ id: "a", page: "welcome" }, { id: "b", page: "home" }, { id: "c", page: "signup" }],
    edges: [{ from: "a", to: "b" }, { from: "b", to: "c" }, { from: "c", to: "a" }] }]), FPAGES);
  assert.deepEqual(r.problems, []);
  assert.equal(r.flows[0].edges.length, 3);
});

test("v3: батько не в колі, але над колом — не чіпаємо; коло розривається в одному місці", () => {
  const r = readFlows(v3([{ id: "d", parent: "b", nodes: [], edges: [] }, { id: "b", parent: "c", nodes: [], edges: [] },
    { id: "c", parent: "b", nodes: [], edges: [] }, { id: "s", parent: "s", nodes: [], edges: [] }]), FPAGES);
  const p = Object.fromEntries(r.flows.map((f) => [f.id, f.parent]));
  assert.equal(p.d, "b", "d лише висить під колом");
  assert.equal(p.s, null);
  assert.equal([p.b, p.c].filter((x) => x === null).length, 1);
  assert.equal(r.problems.filter((x) => x.includes(t("flowParentLoop", "d"))).length, 0);
});

test("v3: усі поля ребра й вузла в результаті; draft/removing — лише `true`", () => {
  const r = readFlows(v3([{ id: "f", draft: true, nodes: [{ id: "a", page: "welcome", draft: true }, { id: "b", page: "home", removing: "yes" }],
    edges: [{ from: "a", to: "b", el: "go", label: "L", route: "curve", fromSide: "R", toSide: "L", removing: true }] }]), FPAGES);
  assert.deepEqual(r.problems, []);
  assert.equal(r.flows[0].draft, true);
  assert.equal(r.flows[0].nodes[0].draft, true);
  assert.equal(r.flows[0].nodes[1].removing, false);
  assert.deepEqual(r.flows[0].edges[0], { from: "a", fromState: null, to: "b", toState: null, kind: "go", el: "go", gesture: null,
    label: "L", when: null, route: "curve", fromSide: "R", toSide: "L", draft: false, removing: true });
});

test("framesOf: стан за параметрами — той самий ключ, що в shotKey; стан-сторінка — без параметрів", () => {
  const r = readFlows(v3([{ id: "f", nodes: [{ id: "n", page: "signup", states: [
    { id: "p", page: "signup-taken" }, { id: "q", state: { error: "1" }, label: "Err" }] }], edges: [] }]), FPAGES);
  const fr = framesOf(r);
  assert.deepEqual(fr.find((x) => x.key === "signup-taken"), { key: "signup-taken", page: "signup-taken", state: null, label: "Email taken" });
  assert.deepEqual(fr.find((x) => x.key === shotKey("signup", { error: "1" })),
    { key: shotKey("signup", { error: "1" }), page: "signup", state: { error: "1" }, label: "Err" });
});

test("v3: не-екранні вузли не дають кадрів; sub на наявний флоу — без проблем", () => {
  const r = readFlows(v3([{ id: "f", nodes: [{ id: "s", kind: "start" }, { id: "x", kind: "sub", flow: "g" }], edges: [] },
    { id: "g", nodes: [], edges: [] }]), FPAGES);
  assert.deepEqual(r.problems, []);
  assert.equal(framesOf(r).length, 0);
  assert.equal(r.flows[0].nodes[0].key, null);
  assert.deepEqual(r.flows[0].nodes[0].states, []);
});

test("framesOf: той самий кадр у двох флоу — перший підпис виграє (стабільна назва)", () => {
  const r = readFlows(v3([{ id: "f", nodes: [{ id: "a", page: "home", label: "Перший" }], edges: [] },
    { id: "g", nodes: [{ id: "b", page: "home", label: "Другий" }], edges: [] }]), FPAGES);
  assert.deepEqual(framesOf(r).map((x) => x.label), ["Перший"]);
});

// ═══ Ревʼю 0949da6 ═══

test("pos неповний — законний у v1 і v3 (авторозкладка добере решту); порожній, дрібний, мінусовий — ні", () => {
  const mk = (pos) => readFlows(v3([{ id: "f", nodes: [{ id: "a", page: "home", pos }], edges: [] }]), FPAGES);
  assert.deepEqual(mk({ col: 2 }).flows[0].nodes[0].pos, { col: 2 });
  assert.deepEqual(mk({ row: 1 }).flows[0].nodes[0].pos, { row: 1 });
  assert.deepEqual(mk({ col: 0, row: 3, extra: 9 }).flows[0].nodes[0].pos, { col: 0, row: 3 });
  for (const bad of [{}, { col: -1 }, { col: 1, row: 0.5 }, { col: "1" }, "x", []]) {
    const r = mk(bad);
    assert.equal(r.flows[0].nodes[0].pos, null, JSON.stringify(bad));
    assert.deepEqual(r.problems, [t("flowPosBad", "a")], JSON.stringify(bad));
  }
  const v1 = readFlows({ flows: [{ id: "x", nodes: [{ id: "a", page: "home", pos: { col: 2 } }], edges: [] }] }, FPAGES);
  assert.deepEqual(v1.flows[0].nodes[0].pos, { col: 2 });
  assert.deepEqual(v1.problems, []);
});

test("id вузла з `#` (v1) лишається кінцем ребра; `вузол#стан` працює далі", () => {
  const r = readFlows({ flows: [{ id: "f", nodes: [{ id: "a#b", page: "home" }, { id: "c", page: "welcome" }],
    edges: [{ from: "a#b", to: "c" }] }] }, FPAGES);
  assert.deepEqual(r.problems, []);
  assert.equal(r.flows[0].edges.length, 1);
  assert.deepEqual([r.flows[0].edges[0].from, r.flows[0].edges[0].fromState, r.flows[0].edges[0].to], ["a#b", null, "c"]);
});

test("rawNode/rawFlow — індекси СИРОГО файла, також коли сусіди викинуті", () => {
  const r = readFlows(v3([{ nodes: [], edges: [] },
    { id: "f", nodes: [{ id: "bad", page: "ghost" }, { id: "ok", page: "home" }, { id: "bad2" }, { id: "ok2", page: "welcome" }], edges: [] }]), FPAGES);
  assert.equal(r.flows.length, 1);
  assert.equal(r.flows[0].rawFlow, 1);
  assert.deepEqual(r.flows[0].nodes.map((n) => [n.id, n.rawNode]), [["ok", 1], ["ok2", 3]]);
});

test("v1: вигадані id смуг точні й не віднімають id, які автор написав сам далі", () => {
  const raw = { flows: [{ nodes: [], edges: [] }, { id: "x", nodes: [], edges: [] }, { id: "x", nodes: [], edges: [] },
    { id: "lane-3", nodes: [], edges: [] }, { nodes: [], edges: [] }] };
  const r = readFlows(raw, FPAGES);
  assert.deepEqual(r.flows.map((f) => f.id), ["lane-1", "x", "lane-3_", "lane-3", "lane-5"]);
  assert.deepEqual(r.flows.map((f) => f.synth), [true, false, true, false, true]);
  assert.deepEqual(r.problems, [t("flowLaneNoId", 1), t("flowLaneDupId", "x"), t("flowLaneNoId", 5)]);
});

test("v1: сторонній `kind` вузла й ребра ігнорується, як у старому читачі", () => {
  const r = readFlows({ flows: [{ id: "f", nodes: [{ id: "a", page: "home", kind: "weird" }, { id: "b", page: "welcome", kind: "start" }],
    edges: [{ from: "a", to: "b", kind: "jump" }, { from: "b", to: "a", kind: "branch" }] }] }, FPAGES);
  assert.deepEqual(r.problems, []);
  assert.deepEqual(r.flows[0].nodes.map((n) => n.kind), ["screen", "screen"]);
  assert.deepEqual(r.flows[0].edges.map((e) => e.kind), ["go", "go"]);
});

test("pages.<id> не обʼєкт — проблема, а не мовчання", () => {
  const r = readFlows(v3([], { pages: { home: "x" } }), FPAGES);
  assert.deepEqual(r.pages, { home: { data: [] } });
  assert.deepEqual(r.problems, [t("flowPagesDataItem", "home")]);
});

test("точні записи framesOf: екран, стан-сторінка (state null, своя page), стан за параметрами; підписи-запасні", () => {
  const r = readFlows(v3([{ id: "fl", nodes: [{ id: "n", page: "signup", states: [
    { id: "pg", page: "signup-taken" }, { id: "pr", state: { e: "1" } }] }, { id: "m", page: "home", state: { s: "x" } }], edges: [] }]), FPAGES);
  assert.deepEqual(framesOf(r), [
    { key: "signup", page: "signup", state: null, label: "Create account" },
    { key: "signup-taken", page: "signup-taken", state: null, label: "Email taken" },
    { key: shotKey("signup", { e: "1" }), page: "signup", state: { e: "1" }, label: "pr" },
    { key: shotKey("home", { s: "x" }), page: "home", state: { s: "x" }, label: "Home" },
  ]);
  assert.deepEqual(r.flows[0].nodes[0].states.map((x) => [x.page, x.state]), [["signup-taken", null], [null, { e: "1" }]]);
  assert.equal(r.flows[0].title, "fl");
  assert.equal(readFlows(v3([{ id: "q", title: "Заголовок", nodes: [], edges: [] }]), FPAGES).flows[0].title, "Заголовок");
});

/* ---- T13a: чернетка з посилань, «Поза флоу», стан «що показувати» ---- */
const fmt = (e) => `${e.from}${e.fromState ? "#" + e.fromState : ""}>${e.to}${e.toState ? "#" + e.toState : ""}`;
const PG = [{ id: "a", name: "A" }, { id: "b", name: "B" }, { id: "c", name: "C" }];

test("draftFlow: перша сторінка — після Старт, посилання — стрілки; без повторів, петель у себе й чужих сторінок", () => {
  const links = { a: [{ to: "b" }, { to: "b" }, { to: "a" }], b: [{ to: "a" }, { to: "ghost" }], c: [] };
  const f = draftFlow(PG, (id) => links[id] ?? null);
  assert.equal(f.id, "__draft");
  assert.equal(f.id, DRAFT_ID);
  assert.equal(f.auto, "links");
  assert.deepEqual(f.nodes.map((n) => `${n.kind}:${n.id}`), ["start:__start", "screen:a", "screen:b", "screen:c"]);
  assert.deepEqual(f.edges.map(fmt), ["__start>a", "a>b", "b>a"]);
  assert.ok(f.nodes.every((n) => n.pos === null), "з посиланнями — авторозкладка");
});

test("draftFlow: стан, чий батько-екран є в чернетці, лягає в його states; посилання до/від стану — ребра на `екран#стан`", () => {
  const pages = [{ id: "a", name: "A" }, { id: "a-menu", name: "A menu" }, { id: "b", name: "B" }];
  const links = { a: [{ to: "a-menu" }, { to: "b" }], "a-menu": [{ to: "a" }, { to: "b" }, { to: "a-menu" }], b: [] };
  const f = draftFlow(pages, (id) => links[id] ?? null, (id) => (id === "a-menu" ? "a" : null));
  assert.deepEqual(f.nodes.map((n) => `${n.kind}:${n.id}`), ["start:__start", "screen:a", "screen:b"], "стан — не окремий екран");
  assert.deepEqual(f.nodes[1].states.map((s) => [s.id, s.page, s.key, s.label]), [["a-menu", "a-menu", "a-menu", "A menu"]]);
  assert.deepEqual(f.edges.map(fmt), ["__start>a", "a>a#a-menu", "a>b", "a#a-menu>a", "a#a-menu>b"], "посилання стану на себе відкинуто");
});

test("draftFlow: стан, чий батько не в чернетці (чи тека), лишається окремим екраном", () => {
  const pages = [{ id: "a", name: "A" }, { id: "ctx", name: "Ctx" }];
  const f = draftFlow(pages, (id) => (id === "a" ? [{ to: "ctx" }] : []), (id) => (id === "ctx" ? "grp" : null));
  assert.deepEqual(f.nodes.map((n) => `${n.kind}:${n.id}`), ["start:__start", "screen:a", "screen:ctx"]);
  assert.deepEqual(f.edges.map(fmt), ["__start>a", "a>ctx"]);
});

test("draftFlow: господар — НАЙВИЩИЙ предок у чернетці, не найближчий", () => {
  const pages = [{ id: "a", name: "A" }, { id: "m", name: "M" }, { id: "s", name: "S" }];
  const par = { m: "a", s: "m" };
  const f = draftFlow(pages, () => [], (id) => par[id] ?? null);
  assert.deepEqual(f.nodes.map((n) => n.id), ["__start", "a"]);
  assert.deepEqual(f.nodes[1].states.map((s) => s.id), ["m", "s"]);
});

test("draftFlow: цикл у parentOf і батько-сам-собі не вішають — сторінки лишаються екранами", () => {
  /* синхронне зависання не перервати зсередини — тому окремий процес із тайм-аутом */
  const url = new URL("../app/flow-model.js", import.meta.url).href;
  const code = `import { draftFlow } from ${JSON.stringify(url)};
    const pages = [{ id: "a", name: "A" }, { id: "b", name: "B" }];
    const cyc = { a: "b", b: "a" };
    const f = draftFlow(pages, () => [], (id) => cyc[id] ?? null);
    const g = draftFlow(pages, () => [], (id) => id);
    console.log(JSON.stringify([f.nodes.map((n) => n.id), g.nodes.map((n) => n.id)]));`;
  const out = execFileSync(process.execPath, ["--input-type=module", "-e", code], { timeout: 5000, encoding: "utf8" });
  assert.deepEqual(JSON.parse(out), [["__start", "a", "b"], ["__start", "a", "b"]]);
});

test("draftFlow без жодної геометрії — сторінки сіткою по чотири, лише Старт → перша", () => {
  const pages = ["a", "b", "c", "d", "e"].map((id) => ({ id, name: id }));
  const f = draftFlow(pages, () => null);
  assert.equal(f.auto, "grid");
  assert.deepEqual(f.edges.map((e) => `${e.from}>${e.to}`), ["__start>a"]);
  assert.deepEqual(f.nodes.map((n) => n.pos), [{ col: 0, row: 0 }, { col: 1, row: 0 }, { col: 2, row: 0 },
    { col: 3, row: 0 }, { col: 4, row: 0 }, { col: 1, row: 1 }]);
});

test("draftFlow: геометрія є хоч в однієї — це не сітка; null і [] розрізняються", () => {
  const f = draftFlow(PG, (id) => (id === "b" ? [] : null));
  assert.equal(f.auto, "links");
});

test("draftFlow([]) — лише Старт, без ребер; looseFlow([]) — без вузлів", () => {
  const f = draftFlow([], () => null);
  assert.deepEqual(f.nodes.map((n) => n.id), ["__start"]);
  assert.deepEqual(f.edges, []);
  const l = looseFlow([]);
  assert.deepEqual(l.nodes, []);
  assert.deepEqual(l.edges, []);
});

test("looseFlow: сторінки поза флоу сіткою, без Старт і стрілок", () => {
  const f = looseFlow(PG);
  assert.equal(f.id, "__loose");
  assert.equal(f.id, LOOSE_ID);
  assert.equal(f.auto, "loose");
  assert.deepEqual(f.edges, []);
  assert.deepEqual(f.nodes.map((n) => `${n.id}@${n.pos.col},${n.pos.row}`), ["a@0,0", "b@1,0", "c@2,0"]);
});

test("вузли, ребра й стани чернетки мають ТІ САМІ ключі, що розібрані з файла", () => {
  const parsed = readFlows({ version: 3, flows: [{ id: "f", nodes: [{ id: "n", kind: "screen", page: "a",
    states: [{ id: "s", page: "b" }] }, { id: "st", kind: "start" }], edges: [{ from: "st", to: "n" }] }] }, PG).flows[0];
  const pn = parsed.nodes.find((n) => n.id === "n");
  const pe = parsed.edges[0];
  const links = { a: [{ to: "b" }], b: [] };
  const d = draftFlow(PG.slice(0, 2), (id) => links[id], (id) => (id === "b" ? "a" : null));
  const ks = (o) => Object.keys(o).sort();
  const dn = d.nodes.find((n) => n.id === "a");
  assert.deepEqual(ks(dn), ks(pn));
  assert.deepEqual(ks(d.nodes.find((n) => n.id === "__start")), ks(parsed.nodes.find((n) => n.id === "st")));
  assert.deepEqual(ks(d.edges[0]), ks(pe));
  assert.deepEqual(ks(dn.states[0]), ks(pn.states[0]));
  const own = (f) => ks(f).filter((k) => k !== "readonly" && k !== "auto");
  assert.deepEqual(own(d), ks(parsed));
  assert.deepEqual(own(looseFlow(PG)), ks(parsed));
});

test("flowStateOf: є флоу — flows; файла нема чи flows порожній — draft; побитий файл чи всі флоу викинуто — broken", () => {
  const ok = readFlows({ version: 3, flows: [{ id: "f", nodes: [], edges: [] }] }, PG);
  assert.equal(flowStateOf({ version: 3, flows: [{ id: "f" }] }, null, ok), "flows");
  const none = readFlows(null, PG);
  assert.equal(flowStateOf(null, null, none), "draft");
  assert.equal(flowStateOf({ version: 3, flows: [] }, null, readFlows({ version: 3, flows: [] }, PG)), "draft");
  assert.equal(flowStateOf(null, "flow.json не читається: …", none), "broken");
  const allBad = readFlows({ version: 3, flows: [{ nodes: [] }] }, PG);
  assert.equal(allBad.flows.length, 0);
  assert.equal(flowStateOf({ version: 3, flows: [{ nodes: [] }] }, null, allBad), "broken");
  assert.equal(flowStateOf({ flowz: [] }, null, readFlows({ flowz: [] }, PG)), "broken");
  assert.equal(flowStateOf({ version: 9, flows: [] }, null, readFlows({ version: 9, flows: [] }, PG)), "broken", "порожній flows, але версія чужа");
});
