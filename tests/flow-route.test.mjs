import assert from "node:assert/strict";
import test from "node:test";
import { along, bez, boxesNear, curveCtl, edgeMargin, elbow, exitSide, roundPath, routeKey, segHits, simplify } from "../app/flow-route.js";

const hitsAny = (P, boxes, skip = new Set()) =>
  P.slice(1).some((q, i) => boxes.some((b) => !skip.has(b.id) && segHits(P[i], q, b)));
const ortho = (P) => P.slice(1).every((q, i) => q[0] === P[i][0] || q[1] === P[i][1]);

test("пряма між сусідами в одному ряду — без кутів", () => {
  const P = elbow({ a: [100, 50], na: [1, 0], b: [300, 50], nb: [-1, 0], boxes: [], skip: new Set() });
  assert.deepEqual(P, [[100, 50], [300, 50]]);
});

test("обходить кадр між кінцями, лише прямі кути", () => {
  const mid = { id: "m", x0: 180, y0: 0, x1: 240, y1: 100 };
  const P = elbow({ a: [100, 50], na: [1, 0], b: [320, 50], nb: [-1, 0], boxes: [mid], skip: new Set() });
  assert.ok(ortho(P));
  assert.ok(!hitsAny(P, [mid]));
});

test("з кнопки всередині кадру — спершу за край свого кадру, далі кадр джерела теж перешкода", () => {
  const src = { id: "s", x0: 0, y0: 0, x1: 200, y1: 300 };
  const tgt = { id: "t", x0: 60, y0: -300, x1: 140, y1: -200 };
  const P = elbow({ a: [150, 120], na: [1, 0], b: [100, -200], nb: [0, 1], boxes: [src, tgt], skip: new Set(["t"]), src });
  assert.ok(P[1][0] > src.x1, "перший відрізок виходить праворуч за кадр");
  assert.equal(P[1][1], 120);
  assert.ok(!hitsAny(P.slice(1), [src]), "далі кадр джерела не перетинається");
});

test("розворот на 180° карається до спрощення — немає відрізка назад крізь кадр", () => {
  const block = { id: "x", x0: 140, y0: 20, x1: 260, y1: 200 };
  const P = elbow({ a: [100, 100], na: [1, 0], b: [300, 100], nb: [-1, 0], boxes: [block], skip: new Set() });
  for (let i = 2; i < P.length; i++) {
    const d1 = [Math.sign(P[i - 1][0] - P[i - 2][0]), Math.sign(P[i - 1][1] - P[i - 2][1])];
    const d2 = [Math.sign(P[i][0] - P[i - 1][0]), Math.sign(P[i][1] - P[i - 1][1])];
    assert.ok(!(d1[0] === -d2[0] && d1[1] === -d2[1] && (d1[0] || d1[1])), "немає розвороту");
  }
});

test("simplify зливає колінеарні точки й дублі", () => {
  assert.deepEqual(simplify([[0, 0], [0, 0], [5, 0], [10, 0], [10, 5]]), [[0, 0], [10, 0], [10, 5]]);
});

test("curveCtl: дві точки на одній горизонталі — контрольні точки на ній же; along(0.5) — середина довжини", () => {
  const [c1, c2] = curveCtl([0, 50], [1, 0], [300, 50], [-1, 0]);
  assert.equal(c1[1], 50);
  assert.equal(c2[1], 50);
  assert.deepEqual(along([[0, 0], [10, 0], [10, 10]], 0.5), [10, 0]);
});

test("toSide/fromSide: кінець, що входить зверху (nb = [0,-1]), лишається над ціллю — шлях не лізе крізь її кадр", () => {
  const tgt = { id: "t", x0: 200, y0: 100, x1: 300, y1: 200 };
  const P = elbow({ a: [100, 50], na: [1, 0], b: [250, 100], nb: [0, -1], boxes: [tgt], skip: new Set(["t"]) });
  assert.ok(P[P.length - 1][1] === 100 && P[P.length - 2][1] < 100, "остання ланка заходить зверху");
});

/* --- додаткові тести: точні межі, щоб мутації не виживали --- */

test("segHits: дотик краєм (в межах допуску 2px) не є перетином, глибше — є", () => {
  const b = { id: "b", x0: 100, y0: 100, x1: 200, y1: 200 };
  assert.equal(segHits([0, 150], [101, 150], b), false, "лише зачепив лівий край");
  assert.equal(segHits([0, 150], [103, 150], b), true, "зайшов глибше за допуск");
  assert.equal(segHits([150, 0], [150, 101], b), false);
  assert.equal(segHits([150, 0], [150, 103], b), true);
  assert.equal(segHits([199, 150], [300, 150], b), false);
  assert.equal(segHits([197, 150], [300, 150], b), true);
  assert.equal(segHits([150, 199], [150, 300], b), false);
  assert.equal(segHits([150, 197], [150, 300], b), true);
  assert.equal(segHits([150, 50], [150, 60], b), false, "відрізок поза кадром");
  assert.equal(segHits([210, 150], [300, 150], b), false);
  assert.equal(segHits([300, 150], [210, 150], b), false, "порядок кінців байдужий");
  assert.equal(segHits([300, 150], [0, 150], b), true);
});

test("simplify: відрізок, що повертає, зберігає кут; дубль у межах 0.5px зникає; вертикальна колінеарність зливається", () => {
  assert.deepEqual(simplify([[0, 0], [10, 0], [10, 10]]), [[0, 0], [10, 0], [10, 10]]);
  assert.deepEqual(simplify([[0, 0], [0.3, 0.3], [10, 0]]), [[0, 0], [10, 0]]);
  assert.deepEqual(simplify([[0, 0], [0, 5], [0, 10], [7, 10]]), [[0, 0], [0, 10], [7, 10]]);
  assert.deepEqual(simplify([[0, 0], [1, 0]]), [[0, 0], [1, 0]], "1px — це ще не дубль");
  assert.deepEqual(simplify([[5, 5]]), [[5, 5]]);
});

test("roundPath: M…L…Q…L…, радіус обмежений половиною коротшого відрізка", () => {
  assert.equal(roundPath([[0, 0], [100, 0], [100, 100]], 9), "M0.0,0.0L91.0,0.0Q100.0,0.0 100.0,9.0L100.0,100.0");
  assert.equal(roundPath([[0, 0], [10, 0], [10, 100]], 9), "M0.0,0.0L5.0,0.0Q10.0,0.0 10.0,5.0L10.0,100.0");
  assert.equal(roundPath([[0, 0], [50, 0]]), "M0.0,0.0L50.0,0.0");
  assert.equal(roundPath([[0, 0], [100, 0], [100, 100]]), roundPath([[0, 0], [100, 0], [100, 100]], 9), "типовий r = 9");
});

test("along: межі, довжина за всіма ланками, нульові ланки", () => {
  const P = [[0, 0], [10, 0], [10, 10]];
  assert.deepEqual(along(P, 0), [0, 0]);
  assert.deepEqual(along(P, 1), [10, 10]);
  assert.deepEqual(along(P, 0.25), [5, 0]);
  assert.deepEqual(along(P, 0.75), [10, 5]);
  assert.deepEqual(along([[0, 0], [0, 0], [10, 0]], 0.5), [5, 0], "нульова ланка не ламає");
  assert.deepEqual(along([[3, 4]], 0.5), [3, 4]);
});

test("curveCtl: відступ = 0.42 довжини в межах [26, 220]; напрям береться з n", () => {
  const [a1, a2] = curveCtl([0, 0], [1, 0], [100, 0], [-1, 0]);
  assert.deepEqual(a1, [42, 0]);
  assert.deepEqual(a2, [58, 0]);
  const [m1] = curveCtl([0, 0], [1, 0], [10, 0], [-1, 0]);
  assert.deepEqual(m1, [26, 0], "мінімум 26");
  const [M1, M2] = curveCtl([0, 0], [0, 1], [0, 2000], [0, -1]);
  assert.deepEqual(M1, [0, 220], "максимум 220");
  assert.deepEqual(M2, [0, 1780]);
});

test("bez: кінці й середина", () => {
  assert.deepEqual(bez([0, 0], [0, 10], [10, 10], [10, 0], 0), [0, 0]);
  assert.deepEqual(bez([0, 0], [0, 10], [10, 10], [10, 0], 1), [10, 0]);
  assert.deepEqual(bez([0, 0], [0, 10], [10, 10], [10, 0], 0.5), [5, 7.5]);
});

test("вертикальний вихід і вхід: пряма вниз без кутів; Z-подібна при зсуві по x", () => {
  assert.deepEqual(elbow({ a: [50, 0], na: [0, 1], b: [50, 200], nb: [0, -1], boxes: [] }), [[50, 0], [50, 200]]);
  const P = elbow({ a: [50, 0], na: [0, 1], b: [150, 200], nb: [0, -1], boxes: [] });
  assert.deepEqual(P, [[50, 0], [50, 100], [150, 100], [150, 200]]);
});

test("кут: вихід вправо, вхід зверху — один кут", () => {
  assert.deepEqual(elbow({ a: [0, 100], na: [1, 0], b: [200, 200], nb: [0, -1], boxes: [] }), [[0, 100], [200, 100], [200, 200]]);
  assert.deepEqual(elbow({ a: [0, 100], na: [0, 1], b: [200, 200], nb: [-1, 0], boxes: [] }), [[0, 100], [0, 200], [200, 200]]);
});

test("skip: кадр цілі не перешкода, чужий кадр на шляху — перешкода", () => {
  const t = { id: "t", x0: 180, y0: 0, x1: 300, y1: 100 };
  const P = elbow({ a: [100, 50], na: [1, 0], b: [180, 50], nb: [-1, 0], boxes: [t], skip: new Set(["t"]) });
  assert.deepEqual(P, [[100, 50], [180, 50]]);
  const P2 = elbow({ a: [100, 50], na: [1, 0], b: [180, 50], nb: [-1, 0], boxes: [t], skip: new Set() });
  assert.ok(P2.length >= 2);
});

test("lane зсуває обхід далі від кадру", () => {
  const mid = { id: "m", x0: 180, y0: 0, x1: 240, y1: 100 };
  const base = { a: [100, 50], na: [1, 0], b: [320, 50], nb: [-1, 0], boxes: [mid], skip: new Set() };
  const ys = (P) => Math.max(...P.map((p) => Math.abs(p[1] - 50)));
  assert.ok(ys(elbow({ ...base, lane: 3 })) > ys(elbow({ ...base, lane: 0 })));
});

test("кнопка всередині кадру, вихід ліворуч — за лівий край; lane зсуває вихід", () => {
  const src = { id: "s", x0: 0, y0: 0, x1: 200, y1: 300 };
  const tgt = { id: "t", x0: 260, y0: -150, x1: 340, y1: -100 };
  const P = elbow({ a: [50, 150], na: [-1, 0], b: [300, -100], nb: [0, 1], boxes: [src, tgt], skip: new Set(["t"]), src });
  assert.deepEqual(P[0], [50, 150]);
  assert.equal(P[1][0], -26, "за лівий край: 10px виходу + 16px відступу s");
  const P3 = elbow({ a: [150, 120], na: [1, 0], b: [100, -200], nb: [0, 1], boxes: [src], skip: new Set(), src, lane: 2 });
  assert.equal(P3[1][0], 244, "lane 2: x1 + (10 + 2*4) + (16 + 2*5)");
  const P0 = elbow({ a: [150, 120], na: [1, 0], b: [100, -200], nb: [0, 1], boxes: [src], skip: new Set(), src });
  assert.equal(P0[1][0], 226, "lane 0: x1 + 10 + 16");
});

test("src, але кнопка на краю або вертикальний вихід — гілка не вмикається", () => {
  const src = { id: "s", x0: 0, y0: 0, x1: 200, y1: 300 };
  const out = elbow({ a: [200, 120], na: [1, 0], b: [400, 120], nb: [-1, 0], boxes: [src], skip: new Set(), src });
  assert.deepEqual(out, [[200, 120], [400, 120]], "кнопка на правому краї — вже зовні");
  const down = elbow({ a: [100, 150], na: [0, 1], b: [100, 500], nb: [0, -1], boxes: [], skip: new Set(), src });
  assert.deepEqual(down, [[100, 150], [100, 500]], "вертикальний вихід іде звичайним шляхом");
  const left = elbow({ a: [0, 120], na: [-1, 0], b: [-200, 120], nb: [1, 0], boxes: [src], skip: new Set(), src });
  assert.deepEqual(left, [[0, 120], [-200, 120]], "кнопка на лівому краї");
  const above = elbow({ a: [100, 0], na: [1, 0], b: [400, 0], nb: [-1, 0], boxes: [], skip: new Set(), src });
  assert.deepEqual(above, [[100, 0], [400, 0]], "по y на межі кадру — не всередині");
  const below = elbow({ a: [100, 300], na: [1, 0], b: [400, 300], nb: [-1, 0], boxes: [], skip: new Set(), src });
  assert.deepEqual(below, [[100, 300], [400, 300]]);
});

test("результат ортогональний у складних випадках; ніколи не крізь чужі кадри за наявності обходу", () => {
  const boxes = [
    { id: "a", x0: 0, y0: 0, x1: 100, y1: 100 },
    { id: "b", x0: 200, y0: -50, x1: 300, y1: 150 },
    { id: "c", x0: 400, y0: 0, x1: 500, y1: 100 },
  ];
  const P = elbow({ a: [100, 50], na: [1, 0], b: [400, 50], nb: [-1, 0], boxes, skip: new Set(["a", "c"]) });
  assert.ok(ortho(P));
  assert.ok(!hitsAny(P, boxes, new Set(["a", "c"])));
});

test("вертикальні коридори: вхід знизу (nb = [0,1]) не підміняється входом зверху, якщо кадр заважає", () => {
  const box = { id: "b0", x0: 146, y0: 96, x1: 294, y1: 223 };
  const P = elbow({ a: [292, 77], na: [-1, 0], b: [68, 149], nb: [0, 1], boxes: [box], skip: new Set(), lane: 1 });
  assert.deepEqual(P, [[292, 77], [119, 77], [119, 170], [68, 170], [68, 149]]);
  assert.ok(P[P.length - 2][1] > 149, "остання ланка заходить знизу");
});

test("джерело в skip: після виходу за край кадру воно стає перешкодою, шлях обходить його по периметру", () => {
  const src = { id: "s", x0: 0, y0: 0, x1: 158, y1: 237 };
  const P = elbow({ a: [44, 192], na: [-1, 0], b: [79, 1], nb: [1, 0], boxes: [src], skip: new Set(["s"]), src });
  assert.deepEqual(P, [[44, 192], [-26, 192], [-26, -22], [95, -22], [95, 1], [79, 1]]);
  assert.ok(!hitsAny(P.slice(1), [src]), "після виходу кадр джерела не перетинається");
});

test("NaN/Infinity у кінцях: пряма з двох копій замість null чи винятку; з src і без", () => {
  const src = { id: "s", x0: 0, y0: 0, x1: 200, y1: 300 };
  const base = { na: [1, 0], nb: [-1, 0], boxes: [src], skip: new Set(["s"]) };
  for (const s of [null, src]) {
    const a = [NaN, 10], b = [50, 60];
    const P = elbow({ ...base, a, b, src: s });
    assert.deepEqual(P, [[NaN, 10], [50, 60]]);
    assert.notEqual(P[0], a, "копія, а не посилання");
    assert.notEqual(P[1], b);
    assert.deepEqual(elbow({ ...base, a: [50, 60], b: [Infinity, 0], src: s }), [[50, 60], [Infinity, 0]]);
    assert.deepEqual(elbow({ ...base, a: [50, NaN], b: [0, -Infinity], src: s }), [[50, NaN], [0, -Infinity]]);
  }
});

test("порожні входи simplify/roundPath не кидають", () => {
  assert.deepEqual(simplify([]), []);
  assert.equal(roundPath([]), "");
});

test("src: охоронці по x і по y — кнопка поза кадром маршрутизується як без src", () => {
  const src = { id: "s", x0: 0, y0: 0, x1: 200, y1: 300 };
  for (const [a, b, want] of [
    [[-6, 251], [600, -233], [[-6, 251], [297, 251], [297, -233], [600, -233]]],
    [[44, 313], [338, 89], [[44, 313], [191, 313], [191, 89], [338, 89]]],
  ]) {
    const base = { a, na: [1, 0], b, nb: [-1, 0], boxes: [src], skip: new Set(["s"]) };
    assert.deepEqual(elbow({ ...base, src }), want);
    assert.deepEqual(elbow(base), want);
  }
});

test("праві коридори враховують lane (B.x1 + 22 + lane*5)", () => {
  const boxes = [
    { id: "b0", x0: 85, y0: -10, x1: 147, y1: 104 },
    { id: "b1", x0: -27, y0: 260, x1: 46, y1: 336 },
    { id: "b2", x0: 178, y0: 38, x1: 280, y1: 110 },
  ];
  const P = elbow({ a: [214, 20], na: [-1, 0], b: [115, 262], nb: [-1, 0], boxes, skip: new Set(), lane: 2 });
  assert.deepEqual(P, [[214, 20], [179, 20], [179, 300], [89, 300], [89, 262], [115, 262]]);
});

test("обхід бере лише кадри в горизонтальній смузі між кінцями (B.x1 > xl && B.x0 < xr)", () => {
  // той самий сценарій: кадр b1 лежить лівіше за смугу, і його нижня межа не має відсувати нижню «дорогу»
  const boxes = [
    { id: "b0", x0: 85, y0: -10, x1: 147, y1: 104 },
    { id: "b1", x0: -27, y0: 260, x1: 46, y1: 336 },
    { id: "b2", x0: 178, y0: 38, x1: 280, y1: 110 },
  ];
  const P = elbow({ a: [214, 20], na: [-1, 0], b: [115, 262], nb: [-1, 0], boxes, skip: new Set(), lane: 2 });
  assert.ok(Math.max(...P.map((p) => p[1])) < 330, "нижня дорога не відсунута за кадр поза смугою");
});

test("напрям рахується з округленням: підпіксельний зсув не створює хибного розвороту", () => {
  const boxes = [{ id: "b0", x0: 247, y0: 165, x1: 295, y1: 222 }, { id: "b1", x0: 203, y0: 251, x1: 282, y1: 321 }];
  const P = elbow({ a: [219, 210], na: [0, 1], b: [218, 180], nb: [0, -1], boxes, skip: new Set(), lane: 2 });
  assert.deepEqual(P, [[219, 210], [219, 154], [218, 154], [218, 180]]);
});

test("ціна за точку: серед кандидатів однакової довжини бере ту, що з меншою кількістю кутів", () => {
  const boxes = [{ id: "b0", x0: 18, y0: 109, x1: 77, y1: 211 }, { id: "b1", x0: 165, y0: 214, x1: 189, y1: 258 }];
  const P = elbow({ a: [233, 207], na: [0, 1], b: [165, 182], nb: [-1, 0], boxes, skip: new Set(), lane: 3 });
  assert.deepEqual(P, [[233, 207], [233, 304], [134, 304], [134, 182], [165, 182]]);
});

test("сміттєвий lane (NaN, undefined, від'ємний, Infinity) дає той самий шлях, що lane 0, і лише скінченні точки", () => {
  const base = { a: [0, 0], na: [1, 0], b: [100, 50], nb: [1, 0], boxes: [{ id: "m", x0: 40, y0: -20, x1: 80, y1: 30 }], skip: new Set() };
  const want = elbow({ ...base, lane: 0 });
  for (const lane of [NaN, undefined, -3, Infinity]) {
    const P = elbow({ ...base, lane });
    assert.deepEqual(P, want);
    assert.ok(P.every((p) => p.every(Number.isFinite)));
  }
  const src = { id: "s", x0: 0, y0: 0, x1: 200, y1: 300 };
  const S = { a: [50, 100], na: [1, 0], b: [300, -50], nb: [0, 1], boxes: [src], skip: new Set(), src };
  assert.deepEqual(elbow({ ...S, lane: NaN }), elbow({ ...S, lane: 0 }));
  assert.ok(elbow({ ...S, lane: NaN }).every((p) => p.every(Number.isFinite)));
});

/* --- Т-Б21d: сторона виходу (I1), локальні перешкоди й ключ кешу (I4) --- */

const FRAME = { x: 0, y: 0, w: 1000, h: 800 };
const BTN = { x: 400, y: 100, w: 200, h: 50 };                       // cy = 125

test("exitSide: обидві сторони вільні — бажана; кадр-перешкода поза смугою стрілки не блокує", () => {
  const off = { x: 700, y: 300, w: 100, h: 40 };                      // нижче смуги y=125
  assert.equal(exitSide(BTN, FRAME, [off], "R"), "R");
  assert.equal(exitSide(BTN, FRAME, [off], "L"), "L");
  assert.equal(exitSide(BTN, FRAME, [], "R"), "R");
});

test("exitSide: сусід у смузі справа — виходимо ліворуч (і навпаки)", () => {
  const right = { x: 700, y: 110, w: 100, h: 40 }, left = { x: 100, y: 110, w: 100, h: 40 };
  assert.equal(exitSide(BTN, FRAME, [right], "R"), "L");
  assert.equal(exitSide(BTN, FRAME, [left], "L"), "R");
  assert.equal(exitSide(BTN, FRAME, [right], "L"), "L", "бажана вільна — лишається");
});

test("exitSide: обидві сторони заблоковані — null (вихід із середини краю кадру)", () => {
  const right = { x: 700, y: 110, w: 100, h: 40 }, left = { x: 100, y: 110, w: 100, h: 40 };
  assert.equal(exitSide(BTN, FRAME, [right, left], "R"), null);
  assert.equal(exitSide(BTN, FRAME, [left, right], "L"), null);
});

test("exitSide: контейнер самого R (охоплює його) ігнорується; елемент усередині R теж", () => {
  const wrap = { x: 300, y: 80, w: 400, h: 100 }, inner = { x: 450, y: 110, w: 20, h: 20 };
  assert.equal(exitSide(BTN, FRAME, [wrap], "R"), "R");
  assert.equal(exitSide(BTN, FRAME, [wrap, inner], "L"), "L");
});

test("exitSide: смуга — рівно лінія виходу; дотик по вертикалі не блокує; елемент за краєм кадру не блокує", () => {
  const above = { x: 700, y: 60, w: 100, h: 40 }, below = { x: 700, y: 150, w: 100, h: 40 };   // кінчаються на y=100 / починаються на y=150
  assert.equal(exitSide(BTN, FRAME, [above, below], "R"), "R");
  const outside = { x: 1100, y: 110, w: 100, h: 40 };
  assert.equal(exitSide(BTN, FRAME, [outside], "R"), "R", "за правим краєм кадру — стрілка туди вже не йде");
  const outL = { x: -300, y: 110, w: 100, h: 40 };
  assert.equal(exitSide(BTN, FRAME, [outL], "L"), "L");
});

test("exitSide: сусід, що частково накриває R і виходить за його край, блокує цей бік", () => {
  const over = { x: 550, y: 110, w: 150, h: 40 };                      // від середини R до x=700
  assert.equal(exitSide(BTN, FRAME, [over], "R"), "L");
});

test("boxesNear: коробка в bbox+pad лишається, за ним — відпадає; pad настроюється", () => {
  const a = [100, 100], b = [300, 200];
  const inB = { id: "in", x0: 150, y0: 120, x1: 200, y1: 150 };
  const nearB = { id: "near", x0: 590, y0: 100, x1: 640, y1: 150 };        // 290 за правим краєм bbox
  const far = { id: "far", x0: 700, y0: 100, x1: 760, y1: 150 };          // 400 за правим краєм
  assert.deepEqual(boxesNear([inB, nearB, far], a, b).map((x) => x.id), ["in", "near"]);
  assert.deepEqual(boxesNear([inB, nearB, far], a, b, 50).map((x) => x.id), ["in"]);
  assert.deepEqual(boxesNear([inB, nearB, far], a, b, 500).map((x) => x.id), ["in", "near", "far"]);
  const up = { id: "up", x0: 150, y0: -250, x1: 200, y1: -210 };           // 310 вище bbox
  assert.deepEqual(boxesNear([up], a, b), []);
  assert.deepEqual(boxesNear([{ id: "z", x0: 150, y0: -190, x1: 200, y1: -150 }], a, b).map((x) => x.id), ["z"]);
});

test("boxesNear: порядок вхідного масиву зберігається", () => {
  const list = [{ id: "a", x0: 0, y0: 0, x1: 10, y1: 10 }, { id: "b", x0: 20, y0: 0, x1: 30, y1: 10 }, { id: "c", x0: 40, y0: 0, x1: 50, y1: 10 }];
  assert.deepEqual(boxesNear(list, [0, 0], [50, 10]).map((x) => x.id), ["a", "b", "c"]);
});

test("routeKey: далека коробка ключа не міняє, близька (позиція чи id) — міняє; решта полів теж у ключі", () => {
  const base = { a: [100, 100], na: [1, 0], b: [300, 200], nb: [-1, 0], ln: 2, skip: new Set(["t", "f"]), src: null };
  const near = [{ id: "n", x0: 150, y0: 120, x1: 200, y1: 150 }];
  const k0 = routeKey({ ...base, near });
  assert.equal(routeKey({ ...base, near: [...near] }), k0, "стабільний");
  assert.notEqual(routeKey({ ...base, near: [{ ...near[0], x1: 201 }] }), k0, "коробка зсунулась");
  assert.notEqual(routeKey({ ...base, near: [{ ...near[0], id: "m" }] }), k0);
  assert.notEqual(routeKey({ ...base, near: [] }), k0);
  assert.notEqual(routeKey({ ...base, near, ln: 3 }), k0);
  assert.notEqual(routeKey({ ...base, near, a: [101, 100] }), k0);
  assert.notEqual(routeKey({ ...base, near, nb: [0, -1] }), k0);
  assert.notEqual(routeKey({ ...base, near, skip: new Set(["t"]) }), k0);
  assert.notEqual(routeKey({ ...base, near, src: { id: "s", x0: 0, y0: 0, x1: 5, y1: 5 } }), k0);
  assert.equal(routeKey({ ...base, near, skip: new Set(["f", "t"]) }), k0, "порядок skip байдужий");
});

test("локальна маршрутизація: далека коробка не міняє маршрут і не потрапляє в ключ", () => {
  const near = [{ id: "m", x0: 180, y0: 0, x1: 240, y1: 100 }];
  const far = { id: "far", x0: 5000, y0: 5000, x1: 5100, y1: 5100 };
  const args = { a: [100, 50], na: [1, 0], b: [320, 50], nb: [-1, 0], skip: new Set() };
  const all = [...near, far];
  const sel = boxesNear(all, args.a, args.b);
  assert.deepEqual(sel, near);
  assert.deepEqual(elbow({ ...args, boxes: sel }), elbow({ ...args, boxes: near }));
});

test("edgeMargin: далекий зум (< 0.12) — 150, інакше 600; межа 0.12 — 600", () => {
  assert.equal(edgeMargin(0.1), 150);
  assert.equal(edgeMargin(0.03), 150);
  assert.equal(edgeMargin(0.119), 150);
  assert.equal(edgeMargin(0.12), 600);
  assert.equal(edgeMargin(0.5), 600);
  assert.equal(edgeMargin(1.6), 600);
});
