import assert from "node:assert/strict";
import test from "node:test";
import { CELL_MAX, INLINE_MAX, MORE_ROUTE, actionsFor, moreActs, moreItems, canRemove, canRename, clampCell, dblAction, TOOLS, exitSideToward, toolClick, toolDrag, toolKey, edgeRef, keyAction, connectIntent, dropCellPlan, inZone, placePanel, pickerIntent, pickerItems, portPoints, portsOwner, redirectIntent, sidePoint, snapSide, targetOk, tmpPath } from "../app/flow-edit-geom.js";

test("inZone: 44 px навколо — всередині, 45 — ні; кут рахується по обох осях", () => {
  const r = { x: 100, y: 100, w: 200, h: 100 };
  assert.equal(inZone(r, { x: 56, y: 150 }), true);
  assert.equal(inZone(r, { x: 55, y: 150 }), false);
  assert.equal(inZone(r, { x: 56, y: 56 }), true);
  assert.equal(inZone(r, { x: 55, y: 55 }), false);
  assert.equal(inZone(r, { x: 344, y: 244 }), true, "протилежний кут — теж 44");
  assert.equal(inZone(r, { x: 345, y: 244 }), false);
  assert.equal(inZone(r, { x: 344, y: 245 }), false);
});
test("portPoints: 22 px зовні; Фініш без портів; Старт лише R і B; нижній — під анатомією; рішення має чотири; надмалий вузол — без портів", () => {
  const r = { x: 0, y: 0, w: 100, h: 100 };
  assert.deepEqual(portPoints(r, "end", 100), []);
  assert.deepEqual(portPoints(r, "start", 100).map((p) => p.side).sort(), ["B", "R"]);
  const sc = Object.fromEntries(portPoints(r, "screen", 100).map((p) => [p.side, [p.x, p.y]]));
  assert.deepEqual(sc, { R: [122, 50], L: [-22, 50], B: [50, 122], T: [50, -22] }, "22 px ЗОВНІ від кожної сторони");
  assert.equal(portPoints(r, "screen", 180).find((p) => p.side === "B").y, 202, "нижній — 22 px під анатомією (180 + 22)");
  assert.equal(portPoints(r, "screen", 50).find((p) => p.side === "B").y, 122, "анатомія вища за кадр не буває нижчою — лишаємось під кадром");
  assert.equal(portPoints(r, "decision", 100).length, 4);
  assert.deepEqual(portPoints({ x: 0, y: 0, w: 100, h: 17 }, "screen", 17), [], "min(w, h) < 18 — порти не малюємо");
  assert.deepEqual(portPoints({ x: 0, y: 0, w: 17, h: 100 }, "screen", 100), [], "вузький так само");
  assert.equal(portPoints({ x: 0, y: 0, w: 100, h: 18 }, "screen", 18).length, 4, "рівно 18 — малюємо");
});
test("portsOwner: вибраний вузол має пріоритет над наведеним; під час протягування — нікого", () => {
  assert.equal(portsOwner({ selected: "a", hovered: "b", dragging: false }), "a");
  assert.equal(portsOwner({ selected: null, hovered: "b", dragging: false }), "b");
  assert.equal(portsOwner({ selected: "a", hovered: "b", dragging: true }), null);
  assert.equal(portsOwner({ selected: null, hovered: null, dragging: false }), null);
});
test("snapSide (дослівно за прототипом): ≤10 px до середини — вона (включно); зовнішня половина — домінантна вісь; ядро — сторона до джерела", () => {
  const r = { x: 0, y: 0, w: 200, h: 100 };                                     // центр (100, 50)
  assert.equal(snapSide(r, { x: 105, y: 0 }, { x: -50, y: -50 }), "T");        // 5 px від середини верхньої
  assert.equal(snapSide(r, { x: -30, y: 20 }, { x: -50, y: -50 }), "L", "назовні ліворуч: |ox|=1.3 ≥ |oy|=0.6");
  assert.equal(snapSide(r, { x: 190, y: 50 }, { x: -50, y: -50 }), "R", "рівно 10 px від середини правої — ВКЛЮЧНО");
  assert.equal(snapSide(r, { x: 189, y: 50 }, { x: -50, y: -50 }), "R", "11 px — вже не «середина», але зовнішня половина (ox=0.89) дає ту саму R");
  assert.equal(snapSide(r, { x: 100, y: 98 }, { x: -50, y: -50 }), "B");
  assert.equal(snapSide(r, { x: 30, y: 5 }, { x: -50, y: 40 }), "T", "зовнішня половина: |oy|=0.9 > |ox|=0.7 — T, хоч джерело ліворуч (внутрішнє правило тут не діє)");
  assert.equal(snapSide(r, { x: 150, y: 50 }, { x: 150, y: -50 }), "R", "ox рівно 0.5 — вже зовнішня половина");
  assert.equal(snapSide(r, { x: 149, y: 50 }, { x: 150, y: -50 }), "T", "ox 0.49 — ядро: сторона до джерела (джерело зверху)");
  assert.equal(snapSide(r, { x: 60, y: 40 }, { x: -50, y: 40 }), "L", "ядро, джерело зліва");
  assert.equal(snapSide(r, { x: 60, y: 40 }, { x: 60, y: -50 }), "T", "ядро, джерело зверху (|dx|·h=4000 < |dy|·w=20000)");
  assert.equal(snapSide(r, { x: 60, y: 60 }, { x: 60, y: 200 }), "B", "ядро, джерело знизу");
  assert.equal(snapSide(r, { x: 60, y: 60 }, { x: 400, y: 60 }), "R", "ядро, джерело справа");
});
test("snapSide: рівність відстаней до двох середин — виграє пізніша в порядку R, L, B, T (тут B пізніша за R)", () => {
  /* Квадрат 20×20: середини R=(20,10), B=(10,20). Точка (15,15) — рівновіддалена (hypot(5,5)) від обох і від L/T теж 10+: ≤ mid. */
  const r = { x: 0, y: 0, w: 20, h: 20 };
  assert.equal(snapSide(r, { x: 15, y: 15 }, { x: 15, y: -100 }), "B");
});
test("snapSide: рівно 10 px до середини — «середина» (≤, включно), навіть коли точка в ядрі; 11 px — вже ядро й сторона до джерела", () => {
  /* Квадрат 20×20: центр (10, 10) рівновіддалений (10) від усіх чотирьох середин — «≤ 10» віддає останню в порядку (T),
     а при «< 10» центр став би ядром і дав би сторону до джерела (R). */
  const r = { x: 0, y: 0, w: 20, h: 20 };
  assert.equal(snapSide(r, { x: 10, y: 10 }, { x: 100, y: 10 }), "T");
  assert.equal(snapSide(r, { x: 10, y: 10 }, { x: 100, y: 10 }, 9), "R", "mid = 9 → центр уже не «середина»: ядро, джерело справа");
});
test("pickerItems: порожній запит — сторінки й стани та «Нове рішення» останнім; «emp» збігається лише зі станом; без збігу — лише новий екран і рішення", () => {
  const pages = [{ id: "home", name: "Home", kind: "page" }, { id: "home-empty", name: "Home empty", kind: "state" }];
  assert.deepEqual(pickerItems(pages, ""), [{ kind: "page", id: "home", name: "Home" }, { kind: "state", id: "home-empty", name: "Home empty" }, { kind: "decision", name: "" }]);
  assert.deepEqual(pickerItems(pages, "emp"), [{ kind: "state", id: "home-empty", name: "Home empty" }, { kind: "new", name: "emp" }, { kind: "decision", name: "" }]);
  assert.deepEqual(pickerItems(pages, "zzz").map((i) => i.kind), ["new", "decision"]);
  assert.deepEqual(pickerItems(pages, "HOME").map((i) => i.id), ["home", "home-empty", undefined, undefined], "регістр не важить");
  assert.equal(pickerItems(pages, "  ").length, 3, "пробіли — порожній запит");
});

/* ── Т-Б11: протягування стрілок ── */
const R = { x: 100, y: 100, w: 200, h: 100 };
const CP = (o) => connectIntent({ flow: "f", from: { node: "a", state: null }, p: { x: 40, y: 140 }, fromSide: "R", srcPoint: { x: 0, y: 0 }, ...o });
test("connectIntent: null, коли ціль порожня, це той самий вузол (і той самий стан) або Старт; інакше add-edge із toSide за snapSide", () => {
  const from = { node: "a", state: null };
  assert.equal(CP({ over: null }), null);
  assert.equal(CP({ over: { ref: "a", rect: R } }), null, "ребро в себе");
  assert.equal(CP({ over: { ref: "s", kind: "start", rect: R } }), null, "у Старт стрілок не буває");
  assert.deepEqual(CP({ over: { ref: "b", rect: R } }), { op: "add-edge", flow: "f", from, to: { node: "b", state: null }, fromSide: "R", toSide: "L" });
  assert.deepEqual(CP({ over: { ref: "b#s1", rect: R } }).to, { node: "b", state: "s1" });
  assert.notEqual(CP({ over: { ref: "a#s1", rect: R } }), null, "інший стан того самого вузла — не той самий кінець");
  assert.equal(CP({ from: { node: "b", state: "s1" }, over: { ref: "b#s1", rect: R } }), null, "той самий стан — в себе");
  assert.notEqual(CP({ from: { node: "b", state: "s1" }, over: { ref: "b", rect: R } }), null, "зі стану на свій екран — законне «назад»");
});
test("connectIntent: toSide береться за snapSide від точки відпускання, а не від сторони порта", () => {
  assert.equal(CP({ over: { ref: "b", rect: R }, p: { x: 200, y: 99 } }).toSide, "T");
  assert.equal(CP({ over: { ref: "b", rect: R }, p: { x: 200, y: 201 } }).toSide, "B");
  assert.equal(CP({ over: { ref: "b", rect: R }, p: { x: 299, y: 150 } }).toSide, "R");
});
test("targetOk: порожньо, Старт і заборонені кінці — ні; Фініш і решта — так", () => {
  assert.equal(targetOk(null, []), false);
  assert.equal(targetOk({ ref: "s", kind: "start" }, []), false);
  assert.equal(targetOk({ ref: "a" }, ["a"]), false);
  assert.equal(targetOk({ ref: "e", kind: "end" }, ["a"]), true);
  assert.equal(targetOk({ ref: "b#s1" }, ["b"]), true, "стан — не той самий кінець, що екран");
});
test("redirectIntent: один redirect із сирими from/to ребра; null на Старт, на той самий кінець, на протилежний і на порожнечу", () => {
  const E = { rawEdge: 2, rawFrom: "a", rawTo: "b#s1", from: "a", fromState: null, to: "b", toState: "s1", el: null };
  const RI = (o) => redirectIntent({ flow: "f", edge: E, end: "to", over: { ref: "c", rect: R }, ...o });
  assert.deepEqual(RI({}), { op: "redirect", flow: "f", edge: { from: "a", to: "b#s1" }, end: "to", to: { node: "c", state: null } });
  assert.deepEqual(RI({ end: "from" }).end, "from");
  assert.equal(RI({ over: null }), null);
  assert.equal(RI({ over: { ref: "s", kind: "start", rect: R } }), null, "у Старт — ні");
  assert.equal(RI({ over: { ref: "b#s1", rect: R } }), null, "той самий кінець");
  assert.equal(RI({ over: { ref: "a", rect: R } }), null, "протилежний кінець — петля");
  assert.equal(RI({ end: "from", over: { ref: "a", rect: R } }), null, "той самий кінець from");
  assert.equal(RI({ end: "from", over: { ref: "b#s1", rect: R } }), null, "протилежний для from — це to");
  assert.notEqual(RI({ over: { ref: "b", rect: R } }), null, "той самий вузол, інший стан — не петля");
  assert.deepEqual(RI({ edge: { ...E, el: "go" } }).edge, { from: "a", to: "b#s1", el: "go" }, "el, якщо є, іде в посилання на ребро");
  assert.equal(RI({ edge: { ...E, rawFrom: null, rawTo: null, rawEdge: null } }), null, "ребро без сирого запису перепідключити не можна");
});
test("відпускання в порожнечі: dropCellPlan і pickerIntent дають ОДИН намір із cell; вибір «Нове рішення» — add-decision з cell", () => {
  const from = { node: "a", state: null }, plan = dropCellPlan({ flow: "f", from, fromSide: "R", cell: { col: 3, row: 2 } });
  assert.deepEqual(plan, { flow: "f", from, side: "R", cell: { col: 3, row: 2 } });
  assert.deepEqual(pickerIntent({ kind: "page", id: "home", name: "Home" }, plan), { op: "add-screen", flow: "f", from, side: "R", pageId: "home", name: null, cell: { col: 3, row: 2 } });
  assert.deepEqual(pickerIntent({ kind: "new", name: "Нова тема" }, plan), { op: "add-screen", flow: "f", from, side: "R", pageId: null, name: "Нова тема", cell: { col: 3, row: 2 } });
  assert.deepEqual(pickerIntent({ kind: "decision", name: "" }, plan), { op: "add-decision", flow: "f", from, side: "R", cell: { col: 3, row: 2 } });
  assert.equal(dropCellPlan({ flow: "f", from, fromSide: "R", cell: null }), null, "поза полотном (cellAt → null) — нічого");
  const noCell = { flow: "f", from, side: "L" };
  assert.deepEqual(pickerIntent({ kind: "decision", name: "" }, noCell), { op: "add-decision", flow: "f", from, side: "L" }, "порт без cell — намір без cell (Т-Б10)");
  assert.equal("cell" in pickerIntent({ kind: "page", id: "p", name: "P" }, noCell), false);
});
test("clampCell: цілі в 0..10000; NaN, Infinity і не-числа — null; дробові округлюються вниз", () => {
  assert.deepEqual(clampCell({ col: 3, row: 2 }), { col: 3, row: 2 });
  assert.deepEqual(clampCell({ col: -5, row: 1e9 }), { col: 0, row: CELL_MAX });
  assert.deepEqual(clampCell({ col: 2.9, row: 0.2 }), { col: 2, row: 0 });
  for (const bad of [null, undefined, {}, { col: NaN, row: 1 }, { col: 1, row: Infinity }, { col: "1", row: 1 }, { col: 1 }]) assert.equal(clampCell(bad), null, JSON.stringify(bad));
  assert.equal(CELL_MAX, 10000);
  const from = { node: "a", state: null };
  assert.deepEqual(dropCellPlan({ flow: "f", from, fromSide: "R", cell: { col: -3, row: 99999 } }).cell, { col: 0, row: 10000 }, "далеко за межами вмісту");
  assert.equal(dropCellPlan({ flow: "f", from, fromSide: "R", cell: { col: NaN, row: 1 } }), null);
});
test("sidePoint: середина сторони прямокутника", () => {
  assert.deepEqual([sidePoint(R, "R"), sidePoint(R, "L"), sidePoint(R, "T"), sidePoint(R, "B")], [{ x: 300, y: 150 }, { x: 100, y: 150 }, { x: 200, y: 100 }, { x: 200, y: 200 }]);
});
test("tmpPath: крива від a до b; головка — трикутник на кінці, що дивиться вздовж дотичної до b", () => {
  const r = tmpPath({ x: 0, y: 0 }, [1, 0], { x: 100, y: 0 }, [-1, 0]);
  assert.match(r.d, /^M0,0C[-\d.,]+ [-\d.,]+ 100,0$/);
  assert.match(r.head, /^M100,0L[-\d.]+,[-\d.]+L[-\d.]+,[-\d.]+Z$/);
  const nums = r.head.match(/-?\d+(\.\d+)?/g).map(Number);
  assert.ok(nums[2] < 100 && nums[4] < 100, "головка за стрілкою (вістря справа, основа лівіше)");
  const free = tmpPath({ x: 0, y: 0 }, [1, 0], { x: 50, y: 50 }, null);
  assert.match(free.d, /^M0,0C/, "без нормалі цілі — крива до курсора без падіння");
  assert.ok(!/NaN/.test(tmpPath({ x: 5, y: 5 }, [1, 0], { x: 5, y: 5 }, [-1, 0]).d + tmpPath({ x: 5, y: 5 }, [1, 0], { x: 5, y: 5 }, [-1, 0]).head), "нульова довжина — без NaN");
});

/* ── Т-Б12a ── */
const far = { t: 1, nodeW: 100, stageW: 1000 }, near = { t: 1, nodeW: 700, stageW: 1000 }, moving = { t: 0.5, nodeW: 700, stageW: 1000 };
test("dblAction: Старт/Фініш (`term`) — поле `label` вузла (Т-Б21b)", () => {
  assert.deepEqual(dblAction({ type: "term", id: "s" }, { t: 0, nodeW: 10, stageW: 1000 }), { do: "inline", field: "label", target: { node: "s" } });
  assert.deepEqual(dblAction({ type: "term", id: "s" }, { t: 1, nodeW: 900, stageW: 1000 }), { do: "inline", field: "label", target: { node: "s" } }, "і зблизька");
});
test("dblAction: по рядку таблиці спеки §7", () => {
  assert.deepEqual(dblAction({ type: "edge-label", id: 2, edgeKind: "go" }, far), { do: "inline", field: "label", target: { edge: 2 } });
  assert.deepEqual(dblAction({ type: "edge-label", id: 2, edgeKind: "branch" }, far), { do: "inline", field: "label", target: { edge: 2 } }, "гілка — підпис");
  assert.deepEqual(dblAction({ type: "edge-label", id: 2, edgeKind: "when" }, far), { do: "inline", field: "when", target: { edge: 2 } });
  assert.deepEqual(dblAction({ type: "decision", id: "d" }, far), { do: "inline", field: "label", target: { node: "d" } }, "рішення: поля question нема — текст це label");
  assert.deepEqual(dblAction({ type: "node-label", id: "a" }, far), { do: "inline", field: "label", target: { node: "a" } });
  assert.deepEqual(dblAction({ type: "sub", id: "x" }, far), { do: "open-flow", id: "x" });
  assert.deepEqual(dblAction({ type: "screen", id: "a" }, far), { do: "focus", id: "a" }, "далеко — наблизити");
  assert.deepEqual(dblAction({ type: "screen", id: "a" }, near), { do: "open-page", id: "a" }, "уже зблизька — «Макет»");
  assert.deepEqual(dblAction({ type: "screen", id: "a" }, moving), { do: "focus", id: "a" }, "камера ще в русі (t < 1) — не відкриваємо");
  assert.deepEqual(dblAction({ type: "state", id: "b#s1" }, near), { do: "open-state", id: "b#s1" });
  assert.deepEqual(dblAction({ type: "state", id: "b#s1" }, { t: 0.2, nodeW: 10, stageW: 1000 }), { do: "none" }, "кадрів станів на схемі нема");
  assert.deepEqual(dblAction({ type: "nonsense" }, near), { do: "none" });
  assert.deepEqual(dblAction(null, near), { do: "none" });
});
test("dblAction: «зблизька» і за масштабом фокуса — камера не менша за ту, куди веде focus (стеля 0.55 не дає 60 % ширини), але лише на кадрах", () => {
  const f = (o) => dblAction({ type: "screen", id: "a" }, { t: 1, nodeW: 490, stageW: 1000, s: 0.55, focusS: 0.55, ...o }).do;
  assert.equal(f({}), "open-page", "камера вже на масштабі фокуса");
  assert.equal(f({ s: 0.54 }), "open-page", "в межах 2 %");
  assert.equal(f({ s: 0.5 }), "focus", "ще є куди наближати");
  assert.equal(f({ focusS: null }), "focus", "фокусу нема — лишається ширина (490 < 60 %)");
  assert.equal(f({ t: 0.99 }), "focus", "кадри ще не проявлені");
  assert.equal(f({ t: 0 }), "focus", "схема");
});
test("dblAction: поріг «зблизька» — рівно 60 % сцени включно", () => {
  assert.equal(dblAction({ type: "screen", id: "a" }, { t: 1, nodeW: 600, stageW: 1000 }).do, "open-page");
  assert.equal(dblAction({ type: "screen", id: "a" }, { t: 1, nodeW: 599, stageW: 1000 }).do, "focus");
  assert.equal(dblAction({ type: "screen", id: "a" }, { t: 0.99, nodeW: 900, stageW: 1000 }).do, "focus");
});
test("edgeRef: {from, to} на сирі рядки; `el` лише непорожній; похідне ребро — null", () => {
  assert.deepEqual(edgeRef({ rawFrom: "b#s1", rawTo: "b", from: "b", to: "b", el: null }), { from: "b#s1", to: "b" }, "сирі рядки, а не розібрані");
  assert.deepEqual(edgeRef({ rawFrom: "a", rawTo: "d", el: "go" }), { from: "a", to: "d", el: "go" });
  assert.deepEqual(edgeRef({ rawFrom: "a", rawTo: "d", el: "" }), { from: "a", to: "d" }, "порожній el не несемо");
  assert.deepEqual(edgeRef({ rawFrom: "a", rawTo: "d", el: 5 }), { from: "a", to: "d" });
  assert.equal(edgeRef({ rawFrom: null, rawTo: null, from: "a", to: "b" }), null);
  assert.equal(edgeRef({ rawFrom: "a" }), null);
  assert.equal(edgeRef(null), null);
});
test("redirectIntent несе el через edgeRef (і не несе, коли його нема)", () => {
  const over = { ref: "x", kind: "screen" };
  assert.deepEqual(redirectIntent({ flow: "f", edge: { rawFrom: "a", rawTo: "b", from: "a", to: "b", el: "go" }, end: "to", over }).edge, { from: "a", to: "b", el: "go" });
  assert.deepEqual(redirectIntent({ flow: "f", edge: { rawFrom: "a", rawTo: "b", from: "a", to: "b", el: null }, end: "to", over }).edge, { from: "a", to: "b" });
});
test("canRename / canRemove: лише там, де є кнопка панелі дій (Р12)", () => {
  const n = (kind, extra = {}) => ({ type: "node", kind, removing: false, raw: true, ...extra });
  for (const k of ["screen", "decision", "sub", "start", "end"]) assert.equal(canRename(n(k)), true, `${k}: Назва`);
  for (const k of ["start", "end"]) assert.equal(canRename(n(k, { raw: false })), false, `${k}: без сирого запису — ні`);
  for (const k of ["start", "end"]) assert.equal(canRename(n(k, { removing: true })), false, `${k}: прибраний — ні`);
  assert.equal(canRename({ type: "state", removing: false, raw: true }), false, "стан іменується сторінкою");
  assert.equal(canRename({ type: "edge", removing: false, raw: true }), true);
  for (const k of ["screen", "decision", "sub"]) assert.equal(canRemove(n(k)), true, `${k}: Прибрати`);
  for (const k of ["start", "end"]) assert.equal(canRemove(n(k)), false, `${k}: не прибирається`);
  assert.equal(canRemove(n("end", { page: "home" })), false, "Фініш зі сторінкою теж");
  assert.equal(canRemove({ type: "state", removing: false, raw: true }), true);
  assert.equal(canRemove({ type: "edge", removing: false, raw: true }), true);
  for (const d of [n("screen", { removing: true }), { type: "edge", removing: true, raw: true }, { type: "state", removing: true, raw: true }]) {
    assert.equal(canRename(d), false, "removing: Назва — нічого");
    assert.equal(canRemove(d), false, "removing: Прибрати — нічого (повертає «Не прибирати»)");
  }
  assert.equal(canRename(n("screen", { raw: false })), false, "без сирого запису наміру не склеїти");
  assert.equal(canRemove({ type: "edge", removing: false, raw: false }), false);
  assert.equal(canRename(null), false); assert.equal(canRemove(undefined), false);
});
test("keyAction: F2 — rename, Delete/Backspace — remove; модифікатори, повтор, IME — нічого", () => {
  assert.equal(keyAction({ key: "F2" }), "rename");
  assert.equal(keyAction({ key: "Delete" }), "remove");
  assert.equal(keyAction({ key: "Backspace" }), "remove");
  assert.equal(keyAction({ key: "Delete", repeat: true }), null, "затиснута клавіша не прибирає двічі");
  assert.equal(keyAction({ key: "Backspace", metaKey: true }), null);
  assert.equal(keyAction({ key: "Delete", ctrlKey: true }), null);
  assert.equal(keyAction({ key: "F2", altKey: true }), null);
  assert.equal(keyAction({ key: "Delete", shiftKey: true }), null);
  assert.equal(keyAction({ key: "Delete", isComposing: true }), null);
  assert.equal(keyAction({ key: "Delete", keyCode: 229 }), null);
  assert.equal(keyAction({ key: "z", metaKey: true }), null, "Cmd+Z — оболонка");
  assert.equal(keyAction({ key: "a" }), null);
  assert.equal(INLINE_MAX, 200);
});

/* ── Т-Б12b: набір кнопок панелі дій — єдине джерело для клавіш і кнопок ── */
const nd = (kind, extra = {}) => ({ type: "node", kind, removing: false, raw: true, openable: false, ...extra });
const ed = (extra = {}) => ({ type: "edge", edgeKind: "go", removing: false, raw: true, ...extra });
test("actionsFor: набір кнопок за видом вузла", () => {
  assert.deepEqual(actionsFor(nd("screen", { openable: true, anat: true })), ["layout", "state", "anatomy", "name", "more", "remove"]);
  assert.deepEqual(actionsFor(nd("decision")), ["name", "remove"], "рішення: Назва (= label) і Прибрати");
  assert.deepEqual(actionsFor(nd("sub")), ["open", "name", "remove"]);
  assert.deepEqual(actionsFor(nd("start")), ["name"], "Старт: лише «Назва»");
  assert.deepEqual(actionsFor(nd("end")), ["name"], "Фініш: лише «Назва»");
  assert.deepEqual(actionsFor(nd("end", { openable: true })), ["name"], "Фініш зі сторінкою: теж лише «Назва» (без Макета, без Прибрати)");
  assert.deepEqual(actionsFor({ type: "state", removing: false, raw: true, openable: true }), ["layout", "remove"], "стан: без «Назва»");
  assert.deepEqual(actionsFor({ type: "state", removing: false, raw: true, openable: false }), ["remove"], "стан-чернетка без сторінки");
});
test("actionsFor: чернетка екрана без сторінки не має Макета й Анатомії; без сирого запису — жодної змістової кнопки", () => {
  assert.deepEqual(actionsFor(nd("screen", { openable: false, anat: false })), ["state", "name", "more", "remove"]);
  assert.deepEqual(actionsFor(nd("screen", { openable: true, anat: true, raw: false })), ["layout"], "лише навігація: Макет не пише");
  assert.deepEqual(actionsFor(nd("sub", { raw: false })), ["open"]);
  assert.deepEqual(actionsFor(null), []);
  assert.deepEqual(actionsFor(undefined), []);
});
test("actionsFor: набір кнопок ребра; у branch нема виду Клік/Умова/Назад", () => {
  assert.deepEqual(actionsFor(ed()), ["label", "go", "when", "back", "more", "remove"]);
  assert.deepEqual(actionsFor(ed({ edgeKind: "when" })), ["label", "go", "when", "back", "more", "remove"]);
  assert.deepEqual(actionsFor(ed({ edgeKind: "branch" })), ["label", "more", "remove"]);
  assert.deepEqual(actionsFor(ed({ raw: false })), [], "ребро без сирого запису: ні розкладки, ні правки");
});
test("actionsFor: removing — лише навігація і «Не прибирати» (коли запис є); без запису й видимого — нічого", () => {
  assert.deepEqual(actionsFor(nd("screen", { removing: true, openable: true, anat: true })), ["layout"]);
  assert.deepEqual(actionsFor(nd("screen", { removing: true, openable: true, anat: true }), { unremove: true }), ["layout", "unremove"]);
  assert.deepEqual(actionsFor(nd("sub", { removing: true }), { unremove: true }), ["open", "unremove"]);
  assert.deepEqual(actionsFor(nd("decision", { removing: true })), []);
  assert.deepEqual(actionsFor(ed({ removing: true })), []);
  assert.deepEqual(actionsFor(ed({ removing: true }), { unremove: true }), ["unremove"]);
  assert.deepEqual(actionsFor({ type: "state", removing: true, raw: true, openable: true }, { unremove: true }), ["layout", "unremove"]);
  assert.deepEqual(actionsFor(nd("screen", { openable: true, anat: true }), { unremove: true }).includes("unremove"), false, "не removing — «Не прибирати» нема, хоч би що сказала оболонка");
  for (const d of [nd("start"), nd("end"), nd("screen", { raw: false }), ed({ raw: false }), { type: "state", removing: false, raw: false, openable: true }]) {
    assert.equal(actionsFor(d, { unremove: true }).includes("unremove"), false, `${JSON.stringify(d)}: не removing — «Не прибирати» нема, навіть коли «Прибрати» теж нема`);
  }
});
test("actionsFor ↔ canRename/canRemove: «name»/«label»/«remove» є рівно тоді, коли дозволяють клавіші (F2/Delete)", () => {
  const kinds = ["screen", "decision", "sub", "start", "end"];
  const ds = [];
  for (const removing of [false, true]) for (const raw of [false, true]) {
    for (const k of kinds) ds.push(nd(k, { removing, raw, openable: true, anat: true }));
    ds.push({ type: "state", removing, raw, openable: true }, ed({ removing, raw }), ed({ removing, raw, edgeKind: "branch" }));
  }
  for (const d of ds) {
    const a = actionsFor(d, { unremove: true });
    const nameBtn = d.type === "edge" ? "label" : "name";
    assert.equal(a.includes(nameBtn), canRename(d), `${JSON.stringify(d)}: ${nameBtn} ↔ canRename`);
    assert.equal(a.includes("remove"), canRemove(d), `${JSON.stringify(d)}: remove ↔ canRemove`);
  }
});

test("placePanel: над вибраним по центру; не вміщується згори — під; затиснута в межі полотна", () => {
  const base = { size: { w: 200, h: 36 }, bounds: { w: 1000, h: 600 } };
  assert.deepEqual(placePanel({ ...base, anchor: { x: 500, top: 300, bottom: 400 } }), { left: 400, top: 254 }, "центр, на gap над верхом");
  const low = placePanel({ ...base, anchor: { x: 500, top: 20, bottom: 120 }, own: { x: 400, y: 20, w: 200, h: 100 } });
  assert.ok(low.top >= 120, `над не вміщується — під (top=${low.top})`);
  assert.equal(placePanel({ ...base, anchor: { x: 20, top: 300, bottom: 400 } }).left, 8, "затиснута зліва");
  assert.equal(placePanel({ ...base, anchor: { x: 990, top: 300, bottom: 400 } }).left, 1000 - 200 - 8, "затиснута справа");
});
test("placePanel: не лягає на точки, яких слід уникати (ручки ребра, порти), і на сам вибраний вузол", () => {
  const base = { size: { w: 200, h: 36 }, bounds: { w: 1000, h: 600 }, anchor: { x: 500, top: 300, bottom: 300 }, gap: 16 };
  const free = placePanel(base);
  assert.deepEqual(free, { left: 400, top: 248 });
  const hit = placePanel({ ...base, avoid: [{ x: 500, y: 270 }] });          // ручка прямо під центром панелі
  assert.notDeepEqual(hit, free, "зсунулась");
  const clear = (c, p) => !(p.x >= c.left - 14 && p.x <= c.left + 200 + 14 && p.y >= c.top - 14 && p.y <= c.top + 36 + 14);
  assert.equal(clear(hit, { x: 500, y: 270 }), true, "ручка поза панеллю");
  const own = { x: 400, y: 10, w: 200, h: 100 };
  const t = placePanel({ ...base, anchor: { x: 500, top: 10, bottom: 110 }, own, gap: 10 });
  assert.equal(t.top >= 110, true, "згори місця нема — не на самому вузлі, а під ним");
  const all = placePanel({ ...base, avoid: [{ x: 500, y: 270 }, { x: 500, y: 330 }, { x: 300, y: 270 }, { x: 700, y: 270 }, { x: 300, y: 330 }, { x: 700, y: 330 }] });
  assert.ok(Number.isFinite(all.left) && Number.isFinite(all.top), "усе зайняте — усе одно якесь місце");
});
test("placePanel: широка панель біля вертикального ребра — обидві ручки на одній вертикалі — зсувається вбік, а не лягає на ручку", () => {
  const size = { w: 490, h: 36 }, a = { x: 260, y: 455 }, z = { x: 260, y: 548 };
  const c = placePanel({ size, bounds: { w: 1440, h: 900 }, anchor: { x: 260, top: 501, bottom: 501 }, avoid: [a, z], gap: 16 });
  for (const p of [a, z]) assert.equal(p.x >= c.left - 14 && p.x <= c.left + 490 + 14 && p.y >= c.top - 14 && p.y <= c.top + 36 + 14, false, `ручка ${p.y} поза панеллю`);
});

/* ── Т-Б21e: інструменти V / S / D / A ── */
test("TOOLS: select, hand, screen, decision, transition (порядок острівця, Г3)", () => {
  assert.deepEqual(TOOLS, ["select", "hand", "screen", "decision", "transition"]);
});
test("toolKey: V/S/D/A (будь-який регістр) → інструмент; решта літер і Esc — null", () => {
  assert.equal(toolKey({ key: "v" }), "select");
  assert.equal(toolKey({ key: "s" }), "screen");
  assert.equal(toolKey({ key: "d" }), "decision");
  assert.equal(toolKey({ key: "a" }), "transition");
  assert.equal(toolKey({ key: "S" }), "screen", "Caps Lock");
  for (const key of ["x", "f", "Escape", "F2", "Delete", "1", " "]) assert.equal(toolKey({ key }), null, key);
  assert.equal(toolKey(null), null);
  assert.equal(toolKey({}), null);
});
test("toolKey: модифікатори, автоповтор, IME — нічого", () => {
  for (const m of ["metaKey", "ctrlKey", "altKey", "shiftKey", "isComposing"]) assert.equal(toolKey({ key: "s", [m]: true }), null, m);
  assert.equal(toolKey({ key: "s", repeat: true }), null);
  assert.equal(toolKey({ key: "s", keyCode: 229 }), null);
});
test("toolKey: інша розкладка — за фізичною клавішею; латинська літера в іншій позиції (Dvorak) — за літерою", () => {
  assert.equal(toolKey({ key: "і", code: "KeyS" }), "screen");
  assert.equal(toolKey({ key: "в", code: "KeyD" }), "decision");
  assert.equal(toolKey({ key: "ф", code: "KeyA" }), "transition");
  assert.equal(toolKey({ key: "м", code: "KeyV" }), "select");
  assert.equal(toolKey({ key: "s", code: "KeyO" }), "screen", "літера важить більше за code");
  assert.equal(toolKey({ key: "o", code: "KeyS" }), null, "латинська `o` не стає S через code");
  assert.equal(toolKey({ key: "ч", code: "KeyX" }), null);
});
test("Г3: toolKey — H (будь-який регістр і за фізичною клавішею) → «Рука»; з модифікаторами й автоповтором — нічого", () => {
  assert.equal(toolKey({ key: "h" }), "hand");
  assert.equal(toolKey({ key: "H" }), "hand");
  assert.equal(toolKey({ key: "р", code: "KeyH" }), "hand", "українська розкладка");
  for (const m of ["metaKey", "ctrlKey", "altKey", "shiftKey"]) assert.equal(toolKey({ key: "h", [m]: true }), null, m);
  assert.equal(toolKey({ key: "h", repeat: true }), null);
});
test("toolClick: «Екран» на порожній клітинці → вибір екрана з flow і cell", () => {
  assert.deepEqual(toolClick("screen", { empty: true }, { col: 3, row: 2 }, "f"), { pick: { flow: "f", cell: { col: 3, row: 2 } } });
});
test("toolClick: «Рішення» на порожній клітинці → add-decision з cell", () => {
  assert.deepEqual(toolClick("decision", { empty: true }, { col: 1, row: 0 }, "f"), { op: "add-decision", flow: "f", cell: { col: 1, row: 0 } });
});
test("toolClick: cell обрізається до 0..CELL_MAX (clampCell); NaN, нема клітинки, нема флоу — null", () => {
  assert.deepEqual(toolClick("decision", { empty: true }, { col: 99999, row: -4 }, "f").cell, { col: CELL_MAX, row: 0 });
  assert.deepEqual(toolClick("screen", { empty: true }, { col: 2.9, row: 1.2 }, "f").pick.cell, { col: 2, row: 1 });
  assert.equal(toolClick("screen", { empty: true }, { col: NaN, row: 1 }, "f"), null);
  assert.equal(toolClick("screen", { empty: true }, null, "f"), null);
  assert.equal(toolClick("decision", { empty: true }, { col: 1, row: 1 }, null), null);
});
test("toolClick: клік по вузлу чи стану, поза полотном — нічого (S і D)", () => {
  const node = { ref: "a", kind: "screen", rect: { x: 0, y: 0, w: 10, h: 10 } };
  for (const tool of ["screen", "decision"]) {
    assert.equal(toolClick(tool, node, { col: 0, row: 0 }, "f"), null, `${tool}: вузол`);
    assert.equal(toolClick(tool, { ...node, ref: "b#s1" }, { col: 0, row: 0 }, "f"), null, `${tool}: стан`);
    assert.equal(toolClick(tool, null, { col: 0, row: 0 }, "f"), null, `${tool}: поза полотном`);
  }
});
test("toolClick: «Вибір» і «Перехід» кліком нічого не створюють; невідомий інструмент — null", () => {
  assert.equal(toolClick("select", { empty: true }, { col: 1, row: 1 }, "f"), null);
  assert.equal(toolClick("transition", { empty: true }, { col: 1, row: 1 }, "f"), null);
  assert.equal(toolClick("zzz", { empty: true }, { col: 1, row: 1 }, "f"), null);
});
test("toolDrag: «Перехід» на вузлі чи стані → початок жесту; на Фініші, порожнечі, іншим інструментом — нічого; Старт дозволено", () => {
  assert.deepEqual(toolDrag("transition", { ref: "a", kind: "screen" }), { owner: "a" });
  assert.deepEqual(toolDrag("transition", { ref: "b#s1", kind: "screen" }), { owner: "b#s1" });
  assert.deepEqual(toolDrag("transition", { ref: "d", kind: "decision" }), { owner: "d" });
  assert.deepEqual(toolDrag("transition", { ref: "s", kind: "start" }), { owner: "s" });
  assert.equal(toolDrag("transition", { ref: "e", kind: "end" }), null, "з Фінішу виходу нема");
  assert.equal(toolDrag("transition", { empty: true }), null);
  assert.equal(toolDrag("transition", null), null);
  for (const tool of ["select", "screen", "decision"]) assert.equal(toolDrag(tool, { ref: "a", kind: "screen" }), null, tool);
});
test("exitSideToward: домінантна вісь від центра; Старт лише R чи B", () => {
  const r = { x: 0, y: 0, w: 100, h: 100 };
  assert.equal(exitSideToward(r, { x: 300, y: 60 }, "screen"), "R");
  assert.equal(exitSideToward(r, { x: -200, y: 60 }, "screen"), "L");
  assert.equal(exitSideToward(r, { x: 60, y: 400 }, "screen"), "B");
  assert.equal(exitSideToward(r, { x: 60, y: -300 }, "decision"), "T");
  assert.equal(exitSideToward(r, { x: -200, y: 50 }, "start"), "R", "Старт: L недоступна");
  assert.equal(exitSideToward(r, { x: 50, y: -300 }, "start"), "B", "Старт: T недоступна");
  assert.equal(exitSideToward(r, { x: 50, y: 400 }, "start"), "B");
});
test("pickerIntent: план без from/side (інструмент «Екран») → add-screen / add-decision без from і side, з cell", () => {
  const plan = { flow: "f", cell: { col: 2, row: 1 } };
  assert.deepEqual(pickerIntent({ kind: "page", id: "home", name: "Home" }, plan), { op: "add-screen", flow: "f", pageId: "home", name: null, cell: { col: 2, row: 1 } });
  assert.deepEqual(pickerIntent({ kind: "new", name: "Нова" }, plan), { op: "add-screen", flow: "f", pageId: null, name: "Нова", cell: { col: 2, row: 1 } });
  assert.deepEqual(pickerIntent({ kind: "decision", name: "" }, plan), { op: "add-decision", flow: "f", cell: { col: 2, row: 1 } });
  for (const it of [pickerIntent({ kind: "new", name: "x" }, plan), pickerIntent({ kind: "decision" }, plan)]) assert.equal("from" in it || "side" in it, false);
});

test("«Ще» ребра: форма лінії + нотатка агенту; гілка — теж; ребро без сирого запису — порожньо", () => {
  const g = moreItems(ed());
  assert.deepEqual(g.map((x) => x.group), ["route", "agent"]);
  assert.deepEqual(g[0].acts, MORE_ROUTE);
  assert.deepEqual(g[1].acts, ["note"]);
  assert.deepEqual(moreActs(ed()), ["elbow", "curve", "straight", "note"]);
  assert.deepEqual(moreActs(ed({ edgeKind: "branch" })), ["elbow", "curve", "straight", "note"]);
  assert.deepEqual(moreActs(ed({ raw: false })), []);
});
test("«Ще» вузла-екрана: лише «У підфлоу» (extract); решта видів, прибране й без запису — порожньо", () => {
  assert.deepEqual(moreActs(nd("screen")), ["extract"]);
  for (const d of [nd("decision"), nd("sub"), nd("start"), nd("end"), nd("screen", { removing: true }), nd("screen", { raw: false }), { type: "state", removing: false, raw: true }, null, undefined]) {
    assert.deepEqual(moreActs(d), [], JSON.stringify(d));
  }
});
test("«Ще» стоїть перед «Прибрати» і лише коли в ньому є що показати", () => {
  assert.equal(actionsFor(nd("decision")).includes("more"), false);
  const a = actionsFor(nd("screen"));
  assert.equal(a.indexOf("more") + 1, a.indexOf("remove"));
});
