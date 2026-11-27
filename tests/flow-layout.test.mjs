import assert from "node:assert/strict";
import test from "node:test";

import { flowLayout, LANE_H } from "../app/flow-layout.js";

const OPTS = { cardW: 100, gap: 20, head: 10, laneH: LANE_H };
const H = { a: 50, b: 80, c: 50, d: 50 };

const band = (nodes, edges, ranks, heightOf = (id) => H[id] ?? 50) => flowLayout(
  [{ id: "f", nodes, edges, ranks: new Map(Object.entries(ranks)) }],
  heightOf, OPTS);

test("колонка — це ранг, і кадр займає рівно її", () => {
  const { bands } = band([{ id: "a" }, { id: "b" }], [{ from: "a", to: "b" }],
                         { a: 0, b: 1 });
  const [A, B] = bands[0].placed;
  assert.equal(A.x, 0);
  assert.equal(B.x, 120);            // cardW 100 + gap 20
  assert.equal(A.w, 100);
});

test("два вузли в одній колонці стають один під одним, а не накладаються", () => {
  const { bands } = band([{ id: "a" }, { id: "b" }], [], { a: 0, b: 0 });
  const [A, B] = bands[0].placed;
  assert.equal(A.x, B.x, "та сама колонка");
  assert.equal(A.y, 0);
  assert.equal(B.y, 50 + 10 + 20, "висота кадру + голова + зазор");
});

test("ребро між сусідніми колонками йде прямо через зазор", () => {
  const { bands } = band([{ id: "a" }, { id: "b" }], [{ from: "a", to: "b" }],
                         { a: 0, b: 1 });
  const [e] = bands[0].edges;
  assert.equal(e.points.length, 2, "пряме ребро — дві точки");
  assert.deepEqual(e.points[0], [100, 30], "правий край A, середина голови+тіла");
  // 45, а не 30: тіло B — 80, тобто кадр 90 заввишки. Той самий ряд НЕ означає
  // ту саму висоту, тож середина B і середина A не збігаються навіть тут.
  assert.deepEqual(e.points[1], [120, 45], "лівий край B, середина B");
});

test("пряме ребро приходить у середину ЦІЛЬОВОГО кадру, а не джерела", () => {
  // c займає ряд 0 колонки 1, тому b їде в ряд 1 — саме той випадок, який
  // старий код промахував: обидві точки брали висоту джерела.
  const { bands } = band([{ id: "a" }, { id: "c" }, { id: "b" }],
                         [{ from: "a", to: "b" }], { a: 0, c: 1, b: 1 });
  const [e] = bands[0].edges;
  assert.deepEqual(e.points[0], [100, 30], "правий край A, середина A");
  assert.deepEqual(e.points[1], [120, 125], "лівий край B, середина B — не A");
});

test("ребро через дві колонки йде лейном ПІД смугою — ШІСТЬМА точками", () => {
  /* Шість, а не чотири: край → зазор → лейн → зазор → край. Спуск із-під ЦЕНТРУ
     джерела (чотири точки, як стояло тут раніше) креслив навиліт кожного, хто
     стоїть у тій самій колонці нижче джерела, — за це тримає окремий тест
     «стояк лейна не заходить у кадр, що стоїть НИЖЧЕ в тій самій колонці». */
  const { bands } = band(
    [{ id: "a" }, { id: "b" }, { id: "c" }],
    [{ from: "a", to: "b" }, { from: "b", to: "c" }, { from: "a", to: "c" }],
    { a: 0, b: 1, c: 2 });
  const long = bands[0].edges.find((e) => e.from === "a" && e.to === "c");
  assert.equal(long.points.length, 6);
  const [p1, p2, p3, p4, p5, p6] = long.points;
  const [A, C] = ["a", "c"].map((id) => bands[0].placed.find((p) => p.id === id));
  assert.deepEqual(p1, [A.x + A.w, A.y + A.h / 2], "виходить БОКОМ A, не з-під центру");
  assert.equal(p2[1], p1[1], "у зазор — горизонтально");
  assert.ok(p2[0] > A.x + A.w && p2[0] < A.x + A.w + OPTS.gap,
            `стояк спуску не в зазорі: ${p2[0]}`);
  assert.equal(p3[0], p2[0], "стояк спуску вертикальний");
  assert.equal(p3[1], p4[1], "лейн горизонтальний");
  assert.ok(p3[1] > bands[0].contentH, "лейн нижче за кадри");
  assert.ok(p4[0] > C.x - OPTS.gap && p4[0] < C.x, `стояк підйому не в зазорі: ${p4[0]}`);
  assert.equal(p5[0], p4[0], "стояк підйому вертикальний");
  assert.equal(p5[1], p6[1], "у бік цілі — горизонтально");
  assert.deepEqual(p6, [C.x, C.y + C.h / 2], "входить у БІК C, на висоті її середини");
});

test("кожному довгому ребру — свій лейн, вони не злипаються", () => {
  const { bands } = band(
    [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }],
    [{ from: "a", to: "c" }, { from: "a", to: "d" }],
    { a: 0, b: 1, c: 2, d: 3 });
  // Лейн — це СЕРЕДНІЙ відрізок шести-точкового шляху, тобто `points[2]`–`[3]`.
  // `points[1]` тут не годиться: у двох ребер з одного джерела в нього однакове
  // `y` (середина джерела), і перевірка лишалась би зеленою на спільному лейні.
  const ys = bands[0].edges.map((e) => e.points[2][1]);
  assert.equal(new Set(ys).size, 2, `лейни мусять бути різні: ${ys}`);
  assert.deepEqual(crossings(bands[0]), []);
});

test("відстань між смугами задається окремо від зазору кадрів", () => {
  /* Смуга на канвасі має ПОЛЯ навколо кадрів (`BAND_PAD_*` у `canvas-geom.js`), і
     підкладка через них виступає за габарит, який рахує ця розкладка. Поки
     відстань між смугами була жорстко `gap * 2`, поля двох сусідніх смуг
     перекривались: на демо-графі блогу друга смуга починалась на 12048, а перша
     підкладка кінчалась на 12088 — накладка 40px, і дві смуги злипались у пляму.

     Розкладка про поля не знає й знати не мусить — це рівно те, що виносило б DOM
     у чистий модуль. Тому відстань стала ПАРАМЕТРОМ: викликач, який малює поля, і
     називає, скільки місця під них треба. Замовчування лишається тим самим
     `gap * 2` — інакше правка тихо переставила б смуги в усіх інших викликачах. */
  const two = [
    { id: "f1", nodes: [{ id: "a" }], edges: [], ranks: new Map([["a", 0]]) },
    { id: "f2", nodes: [{ id: "b" }], edges: [], ranks: new Map([["b", 0]]) },
  ];
  const wide = flowLayout(two, () => 50, { ...OPTS, bandGap: 500 });
  assert.equal(wide.bands[1].y, wide.bands[0].h + 500,
    "відстань між смугами не та, яку попросив викликач");
  const plain = flowLayout(two, () => 50, OPTS);
  assert.equal(plain.bands[1].y, plain.bands[0].h + OPTS.gap * 2,
    "без параметра відстань мусить лишитись подвійним зазором");
  assert.equal(wide.box.h, wide.bands[1].y + wide.bands[1].h,
    "габарит світу мусить рахуватись від нової відстані");
});

test("смуги стають стопкою і не налазять одна на одну", () => {
  const { bands, box } = flowLayout([
    { id: "f1", nodes: [{ id: "a" }], edges: [], ranks: new Map([["a", 0]]) },
    { id: "f2", nodes: [{ id: "b" }], edges: [], ranks: new Map([["b", 0]]) },
  ], () => 50, OPTS);
  assert.equal(bands[0].y, 0);
  assert.ok(bands[1].y >= bands[0].y + bands[0].h, "друга смуга нижче першої");
  assert.equal(box.h, bands[1].y + bands[1].h);
  assert.equal(box.w, 100, "найширша смуга — одна колонка");
});

test("порожній перелік не падає і дає порожній світ", () => {
  const { bands, box } = flowLayout([], () => 50, OPTS);
  assert.deepEqual(bands, []);
  assert.deepEqual(box, { w: 0, h: 0 });
});

test("непридатна висота падає з назвою вузла, а не кладе на канвас кривий кадр", () => {
  assert.throws(() => band([{ id: "a" }], [], { a: 0 }, () => NaN),
                /вузол a: висота NaN непридатна/);
  assert.throws(() => band([{ id: "a" }], [], { a: 0 }, () => -5),
                /вузол a: висота -5 непридатна/);
});

test("непридатний ранг падає — кадру на пів-колонки нема до чого чіплятись", () => {
  // Відʼємний ранг виносив кадр за лівий край світу (x -360 при box.w 100), і
  // вміст тихо їхав за канвас; дробовий ставив кадр на пів-колонки.
  assert.throws(() => band([{ id: "a" }], [], { a: -3 }),
                /вузол a: ранг -3 непридатний/);
  assert.throws(() => band([{ id: "a" }], [], { a: 1.5 }),
                /вузол a: ранг 1.5 непридатний/);
});

/* --- `pos`: руки дизайнера перебивають порахований ранг (Task 10) --- */

test("pos перебиває ранг, а не доповнює його", () => {
  const { bands } = flowLayout([{ id: "f",
    nodes: [{ id: "a" }, { id: "b", pos: { col: 3, row: 0 } }],
    edges: [{ from: "a", to: "b" }],
    ranks: new Map([["a", 0], ["b", 1]]) }], () => 50, OPTS);
  const B = bands[0].placed.find((p) => p.id === "b");
  assert.equal(B.col, 3);
  assert.equal(B.x, 3 * 120);
});

test("вузол із pos сідає у СВІЙ ряд, а решта колонки обходить його", () => {
  /* `b` описаний ОСТАННІМ, а ряд у нього перший після `a` — інакше перевірка
     нічого не важить. У плані порядок опису збігався з порядком рядів, і тест
     лишався зеленим на розкладці, яка про `pos` не знає взагалі (перевірено:
     до реалізації цей варіант проходив, бо кадри й так лягали 0-80-160). */
  const { bands } = flowLayout([{ id: "f",
    nodes: [{ id: "a" }, { id: "c" }, { id: "b", pos: { col: 0, row: 1 } }],
    edges: [], ranks: new Map([["a", 0], ["b", 0], ["c", 0]]) }], () => 50, OPTS);
  const [A, B, C] = ["a", "b", "c"].map((id) => bands[0].placed.find((p) => p.id === id));
  assert.equal(A.y, 0);
  assert.equal(B.y, 80, "row 1 = свій ряд, хоч описаний вузол третім");
  assert.equal(C.y, 160, "автовузол обходить руками поставлений, а не лізе під нього");
});

test("pos row 0 не сідає ПОВЕРХ автовузла тієї ж колонки", () => {
  /* Найзвичайніший жест руками: потягнути вузол на самий верх його колонки.
     `rowAt` дає для нього row 0 — а нульовий ряд уже займає автовузол, який
     стоїть у тій колонці за рангом. Розкладка, що просто рахує «зверху нічого
     немає → y = 0» (як стояло в плані), кладе два кадри в одну точку: обидва
     виходять з y = 0, і один навсправжки ХОВАЄТЬСЯ під другим. */
  const { bands } = flowLayout([{ id: "f",
    nodes: [{ id: "a" }, { id: "b", pos: { col: 0, row: 0 } }],
    edges: [], ranks: new Map([["a", 0], ["b", 0]]) }], () => 50, OPTS);
  const [A, B] = ["a", "b"].map((id) => bands[0].placed.find((p) => p.id === id));
  assert.equal(B.y, 0, "руками поставлений вузол забирає нульовий ряд");
  assert.equal(A.y, 80, "автовузол зсувається під нього, а не лишається під ним");
  assert.notEqual(A.y, B.y);
});

test("завеликий row кладе вузол у хвіст колонки, а не роздуває її", () => {
  /* `flow.json` пишуть руками, тож `row: 9999` цілком реальний. Ряд — це
     ПОЗИЦІЯ в колонці: за хвостом позиції немає, отже вузол стає останнім.
     Реалізація, що добивала колонку порожніми рядами до `row` (як у плані),
     на такому числі роздувала масив на мільйони записів і вішала вкладку. */
  const { bands } = flowLayout([{ id: "f",
    nodes: [{ id: "a" }, { id: "b", pos: { col: 0, row: 1e9 } }, { id: "c" }],
    edges: [], ranks: new Map([["a", 0], ["b", 0], ["c", 0]]) }], () => 50, OPTS);
  const [A, B, C] = ["a", "b", "c"].map((id) => bands[0].placed.find((p) => p.id === id));
  assert.equal(A.y, 0);
  assert.equal(C.y, 80, "автовузол не чекає на порожні ряди перед собою");
  assert.equal(B.y, 160, "хвіст колонки, а не мільярд порожніх рядів");
  assert.equal(bands[0].contentH, 220, "смуга не виросла на порожнє місце");
});

test("непридатний pos падає з назвою вузла — як і непридатний ранг", () => {
  // Той самий рядок думки, що вище на рангу й висоті: кривий кадр на канвасі
  // гірший за помилку, яка називає вузол. Джерело числа в тексті РІЗНЕ, бо
  // виправляти доводиться різні місця: ранг рахує граф, `pos` пишуть руками.
  const posBand = (pos) => flowLayout([{ id: "f", nodes: [{ id: "a", pos }],
    edges: [], ranks: new Map([["a", 0]]) }], () => 50, OPTS);
  assert.throws(() => posBand({ col: 1.5, row: 0 }), /вузол a: pos.col 1.5 непридатний/);
  assert.throws(() => posBand({ col: -2, row: 0 }), /вузол a: pos.col -2 непридатний/);
  assert.throws(() => posBand({ col: 0, row: -1 }), /вузол a: pos.row -1 непридатний/);
  assert.throws(() => posBand({ col: 0, row: 1.5 }), /вузол a: pos.row 1.5 непридатний/);
});

/* --- жодне ребро не проходить через ЧУЖИЙ кадр (перевірка зі спеки) --- */

/**
 * Семпл точок по шляху кожного ребра проти прямокутників УСІХ кадрів смуги.
 * Повертає перелік влучань «ребро → кадр» із першою точкою всередині — перелік, а
 * не «є перетин»: інакше з падіння не видно, яка саме лінія і в який кадр зайшла.
 *
 * Межа кадру — НЕ «крізь»: пряме ребро законно ПОЧИНАЄТЬСЯ на правому краї
 * джерела й КІНЧАЄТЬСЯ на лівому краї цілі, а стояк лейна виходить із нижнього
 * краю. Тому всередині рахуємо СТРОГО (`>`/`<`), інакше кожне справне ребро
 * читалось би як перетин.
 *
 * Крок 1px: стояк, що зачепив кадр на два пікселі, читається так само криво, як
 * той, що прокреслив його навиліт, і побачити треба обидва.
 */
function crossings(band, step = 1) {
  const hits = new Map();            // «ребро|кадр» → перше влучання
  for (const e of band.edges) {
    for (let i = 1; i < e.points.length; i += 1) {
      const [x1, y1] = e.points[i - 1];
      const [x2, y2] = e.points[i];
      const n = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / step));
      for (let k = 0; k <= n; k += 1) {
        const x = x1 + ((x2 - x1) * k) / n;
        const y = y1 + ((y2 - y1) * k) / n;
        for (const p of band.placed) {
          if (x > p.x && x < p.x + p.w && y > p.y && y < p.y + p.h) {
            const at = `${e.from} → ${e.to}|${p.id}`;
            if (!hits.has(at)) {
              hits.set(at, `ребро ${e.from} → ${e.to}: точка (${Math.round(x)}, ${Math.round(y)})`
                + ` всередині кадру ${p.id} [${p.x}..${p.x + p.w}]×[${p.y}..${p.y + p.h}]`);
            }
          }
        }
      }
    }
  }
  return [...hits.values()];
}

test("сама перевірка перетинів вміє ловити — і не бачить перетину там, де межа", () => {
  /* Найгірший можливий результат тут — семпл, який не знаходить нічого й
     назавжди лишається зеленим. Тому спершу підсунутий наскрізний шлях. */
  const frame = { id: "a", x: 0, y: 0, w: 100, h: 60 };
  assert.equal(crossings({ placed: [frame],
    edges: [{ from: "x", to: "y", points: [[50, -20], [50, 100]] }] }).length, 1);
  // А шлях по самій межі — не «крізь»: справне ребро законно стоїть на краї кадру.
  assert.deepEqual(crossings({ placed: [frame],
    edges: [{ from: "x", to: "y", points: [[100, 30], [200, 30]] }] }), []);
  assert.deepEqual(crossings({ placed: [frame],
    edges: [{ from: "x", to: "y", points: [[50, 60], [50, 200]] }] }), [],
    "стояк лейна виходить із нижнього краю — це не перетин");
});

test("на однорядних колонках ні пряме, ні довге ребро в кадри не заходять", () => {
  const { bands } = band(
    [{ id: "a" }, { id: "b" }, { id: "c" }],
    [{ from: "a", to: "b" }, { from: "b", to: "c" }, { from: "a", to: "c" }],
    { a: 0, b: 1, c: 2 });
  assert.deepEqual(crossings(bands[0]), []);
});

test("ребро між вузлами ОДНІЄЇ колонки не креслить кадр навиліт", () => {
  /* Найзвичайніший жест дизайнера: поставити два звʼязані вузли один під одним.
     `pos` перебиває ранг, тож колонки стають РІВНІ — а розвилка розкладки знала
     лише «сусідні» (`b.col - a.col === 1`) проти «всього іншого», і рівність
     падала в гілку лейна: поперечка виходила нульової довжини, а стояк повертався
     в ціль ТИМ САМИМ `x`, тобто крізь усе тіло кадру-джерела.

     Живий прогін ревʼю: кадри n1 x=1376 y=1030..1964, n2 x=1376 y=0..934, ребро
     [[2016,1964],[2016,2060],[2016,2060],[2016,934]] — останній відрізок ішов
     2060 → 934 наскрізь через n1. */
  const { bands } = flowLayout([{ id: "f",
    nodes: [{ id: "n1", pos: { col: 1, row: 1 } }, { id: "n2" }],
    edges: [{ from: "n1", to: "n2" }],
    ranks: new Map([["n1", 0], ["n2", 1]]) }], () => 50, OPTS);
  const [N2, N1] = ["n2", "n1"].map((id) => bands[0].placed.find((p) => p.id === id));
  assert.equal(N1.x, N2.x, "перевірка нічого не варта, якщо колонки не рівні");
  assert.ok(N1.y > N2.y, "ціль мусить стояти ВИЩЕ за джерело — саме цей випадок");
  assert.deepEqual(crossings(bands[0]), []);
});

test("та сама колонка, але ціль НИЖЧЕ джерела — і теж без перетину", () => {
  // Нульова колонка окремо: ліворуч від неї зазору немає, і стояк мусить піти
  // в зазор ПРАВОРУЧ, а не за лівий край світу.
  const { bands } = flowLayout([{ id: "f",
    nodes: [{ id: "a" }, { id: "b", pos: { col: 0, row: 1 } }],
    edges: [{ from: "a", to: "b" }],
    ranks: new Map([["a", 0], ["b", 1]]) }], () => 50, OPTS);
  const [A, B] = ["a", "b"].map((id) => bands[0].placed.find((p) => p.id === id));
  assert.equal(A.x, 0);
  assert.equal(B.x, 0, "обидва в нульовій колонці");
  assert.deepEqual(crossings(bands[0]), []);
  for (const e of bands[0].edges) {
    for (const [x] of e.points) assert.ok(x >= 0, `точка ребра поїхала за лівий край: ${x}`);
  }
});

test("двом ребрам в одній колонці — різні стояки, вони не злипаються в одну лінію", () => {
  /* Та сама причина, що в лейнів під смугою: дві лінії на одному `x` читаються
     як одна, і читач не бачить, скільки насправді переходів. */
  const { bands } = flowLayout([{ id: "f",
    nodes: [{ id: "a" }, { id: "b", pos: { col: 1, row: 0 } },
            { id: "c", pos: { col: 1, row: 1 } }, { id: "d", pos: { col: 1, row: 2 } }],
    edges: [{ from: "b", to: "c" }, { from: "c", to: "d" }],
    ranks: new Map([["a", 0], ["b", 1], ["c", 2], ["d", 3]]) }], () => 50, OPTS);
  const xs = bands[0].edges.map((e) => e.points[1][0]);
  assert.equal(new Set(xs).size, 2, `стояки мусять бути різні: ${xs}`);
  assert.deepEqual(crossings(bands[0]), []);
});

/** `x` кожного стояка смуги: вертикальні відрізки шляхів, тобто ті, де x не змінився. */
function stalks(band) {
  const out = [];
  for (const e of band.edges) {
    for (let i = 1; i < e.points.length; i += 1) {
      const [x1, y1] = e.points[i - 1];
      const [x2, y2] = e.points[i];
      if (x1 === x2 && y1 !== y2) out.push(x1);
    }
  }
  return out;
}

test("стояки двох РІЗНИХ ребер не злипаються в одну лінію — навіть в одному зазорі", () => {
  /* Зазор між колонками 0 і 1 — ОДНЕ місце смуги, хоч для колонки 0 він «правий»,
     а для колонки 1 «лівий». Лічильник стояків, ключений КОЛОНКОЮ (як стояло в
     розкладці), давав обом ребрам k = 0, тобто той самий `x` = 110: дві лінії
     читались як одна, і читач не бачив, скільько насправді переходів. Тому ключ —
     зазор, а не колонка. */
  const { bands } = flowLayout([{ id: "f",
    nodes: [{ id: "a" }, { id: "z", pos: { col: 0, row: 1 } },
            { id: "b", pos: { col: 1, row: 0 } }, { id: "y", pos: { col: 1, row: 1 } }],
    edges: [{ from: "a", to: "z" }, { from: "b", to: "y" }],
    ranks: new Map([["a", 0], ["z", 0], ["b", 1], ["y", 1]]) }], () => 50, OPTS);
  const xs = stalks(bands[0]);
  assert.equal(xs.length, 2, `стояків мусить бути два: ${xs}`);
  assert.equal(new Set(xs).size, 2, `стояки в спільному зазорі злиплись: ${xs}`);
  assert.deepEqual(crossings(bands[0]), []);
});

test("зворотні ребра теж не заходять у кадри, і їхні стояки не злипаються", () => {
  /* Зворотне ребро (`b.col < a.col`) досяжне драгом: досить перетягнути ціль
     ЛІВІШЕ за джерело. Через одну колонку назад обидва стояки такого ребра
     потрапляють в ОДИН зазор, тож перевіряти треба і перетини, і злипання.
     Колонки тут багаторядні — саме на них старий спуск із-під центру і креслив
     сусіда навиліт. */
  const { bands } = flowLayout([{ id: "f",
    nodes: [{ id: "a" }, { id: "z" }, { id: "b" }, { id: "y" }, { id: "c" }],
    edges: [{ from: "a", to: "b" }, { from: "b", to: "c" },
            { from: "c", to: "a" }, { from: "b", to: "a" }],
    ranks: new Map([["a", 0], ["z", 0], ["b", 1], ["y", 1], ["c", 2]]) }], () => 50, OPTS);
  assert.deepEqual(crossings(bands[0]), []);
  const xs = stalks(bands[0]);
  assert.equal(xs.length, 4, `у двох зворотних ребер чотири стояки: ${xs}`);
  assert.equal(new Set(xs).size, 4, `стояки злиплись: ${xs}`);
  for (const [x] of bands[0].edges.flatMap((e) => e.points)) {
    assert.ok(x >= 0, `точка ребра поїхала за лівий край: ${x}`);
  }
});

test("стояк лейна не заходить у кадр, що стоїть НИЖЧЕ в тій самій колонці",
  () => {
    /* Друга — незалежна — половина того самого інваріанта зі спеки. `pos` тут не
       потрібен зовсім: два входи в нульовій колонці (обидва ранг 0) плюс довге
       ребро з першого, і стояк лейна спускався з-під ЦЕНТРУ джерела ПРЯМО
       КРІЗЬ сусіда під ним. Справжні числа старої розкладки:
         кадри a [0..100]×[0..60], z [0..100]×[80..140], c [240..340]×[0..60]
         ребро a→c [[50,60],[50,160],[290,160],[290,60]] — відрізок 60→160 на
         x=50 перетинав z наскрізь.
       Лікування те саме, що в гілці однієї колонки: стояки В ЗАЗОРАХ, тобто 6
       точок замість 4 — край → зазор → лейн → зазор → край. */
    const { bands } = flowLayout([{ id: "f",
      nodes: [{ id: "a" }, { id: "z" }, { id: "b" }, { id: "c" }],
      edges: [{ from: "a", to: "b" }, { from: "b", to: "c" }, { from: "a", to: "c" }],
      ranks: new Map([["a", 0], ["z", 0], ["b", 1], ["c", 2]]) }], () => 50, OPTS);
    assert.deepEqual(crossings(bands[0]), []);
  });

/* ═══ v2: сітка, ранги, зум ═══ */
import { dims, placeCells, ranksOf, gridLayout, zoomT, thresholds, fitBest } from "../app/flow-layout.js";
import { readFlows } from "../app/flow-model.js";

const P2 = ["a", "b", "c", "d"].map((id) => ({ id, name: id.toUpperCase() }));
const flowOf = (nodes, edges) => readFlows({ version: 3, flows: [{ id: "f", nodes, edges }] }, P2).flows[0];

test("v2: пороги зуму залежать від ширини кадру", () => {
  assert.deepEqual(thresholds(1280), { T1: 0.17, T2: 0.17 * 1.38 });
  const m = thresholds(375);
  assert.ok(Math.abs(m.T1 - 130 / 375) < 1e-9 && Math.abs(m.T2 - 1.38 * 130 / 375) < 1e-9);
  assert.equal(zoomT(0.1, 1280), 0);
  assert.equal(zoomT(1, 1280), 1);
  assert.ok(zoomT(0.2, 1280) > 0 && zoomT(0.2, 1280) < 1);
});

test("v2: ранги — найдовший шлях без зворотних ребер; петля не валить", () => {
  const f = flowOf([{ id: "s", kind: "start" }, { id: "a", page: "a" }, { id: "b", page: "b" }, { id: "e", kind: "end" }],
    [{ from: "s", to: "a" }, { from: "a", to: "b" }, { from: "b", to: "a" }, { from: "b", to: "e" }, { from: "s", to: "b" }]);
  assert.deepEqual(Object.fromEntries(ranksOf(f)), { s: 0, a: 1, b: 2, e: 3 });
});

test("v2: kind back не тягне ціль праворуч", () => {
  const f = flowOf([{ id: "a", page: "a" }, { id: "b", page: "b" }], [{ from: "a", to: "b" }, { from: "b", to: "a", kind: "back" }]);
  assert.deepEqual(Object.fromEntries(ranksOf(f)), { a: 0, b: 1 });
});

test("v2: ребра станів рахуються від їхнього екрана", () => {
  const f = flowOf([{ id: "a", page: "a", states: [{ id: "x", state: { e: "1" } }] }, { id: "b", page: "b" }],
    [{ from: "a#x", to: "b" }]);
  assert.deepEqual(Object.fromEntries(ranksOf(f)), { a: 0, b: 1 });
});

test("v2: pos головніший за ранг; зайнята клітинка — наступний вільний ряд у колонці", () => {
  const f = flowOf([{ id: "a", page: "a" }, { id: "b", page: "b", pos: { col: 0, row: 0 } }, { id: "c", page: "c" }],
    [{ from: "a", to: "c" }]);
  const c = placeCells(f);
  assert.deepEqual(c.get("b"), { col: 0, row: 0 });
  assert.deepEqual(c.get("a"), { col: 0, row: 1 });
  assert.deepEqual(c.get("c"), { col: 1, row: 0 });
});

test("v2: частковий pos {row} — колонка з рангу", () => {
  const f = flowOf([{ id: "a", page: "a" }, { id: "b", page: "b", pos: { row: 2 } }], [{ from: "a", to: "b" }]);
  assert.deepEqual(placeCells(f).get("b"), { col: 1, row: 2 });
});

test("v2: частковий pos {col} — перший вільний ряд у колонці", () => {
  const f = flowOf([{ id: "a", page: "a" }, { id: "b", page: "b", pos: { col: 0 } }, { id: "c", page: "c" }], []);
  const c = placeCells(f);
  assert.deepEqual(c.get("a"), { col: 0, row: 0 });
  assert.deepEqual(c.get("b"), { col: 0, row: 1 });
});

test("v2: частковий {col} не витісняє чужу ЯВНУ клітинку, навіть якщо стоїть у файлі раніше", () => {
  const f = flowOf([{ id: "a", page: "a", pos: { col: 3 } }, { id: "b", page: "b", pos: { col: 3, row: 0 } }], []);
  const c = placeCells(f);
  assert.deepEqual(c.get("b"), { col: 3, row: 0 });
  assert.deepEqual(c.get("a"), { col: 3, row: 1 });
});

test("v2: у схемі всі ряди однакової висоти, у кадрах — найвищий вузол ряду", () => {
  const f = flowOf([{ id: "a", page: "a" }, { id: "b", page: "b" }, { id: "c", page: "c" }], [{ from: "a", to: "b" }]);
  const d = dims(1280);
  const L = gridLayout(f, placeCells(f), d, (id) => (id === "a" ? 2000 : d.FOLD));
  const A = L.at.get("a"), C = L.at.get("c");
  assert.equal(A.sm.h, d.kh.screen);
  assert.equal(C.sm.y, d.kh.screen + d.GY_SM);
  assert.equal(C.sc.y, 2000 + d.GY_SC);
  assert.equal(L.at.get("b").sc.x, d.kw.screen + d.GX);
});

test("v2: fitBest не зупиняється в смузі морфу", () => {
  const W = 1280, { T1, T2 } = thresholds(W);
  const small = () => ({ x: 0, y: 0, w: 1000, h: 600 });
  assert.ok(fitBest(small, { W: 1600, H: 900 }, W).s >= T2, "маленький флоу — одразу кадрами");
  const huge = () => ({ x: 0, y: 0, w: 60000, h: 9000 });
  assert.ok(fitBest(huge, { W: 1600, H: 900 }, W).s <= T1, "великий — схемою");
});

test("v2: fitBest, смуга морфу — стає на край T1", () => {
  const W = 1280, { T1 } = thresholds(W);
  // схема вписується на s в (T1, T2), кадри — менше T2: має бути рівно T1
  const b = (t) => (t === 0 ? { x: 0, y: 0, w: 1840 / 0.2, h: 10 } : { x: 0, y: 0, w: 1840 / 0.2 * 1.5, h: 10 });
  assert.equal(fitBest(b, { W: 1900, H: 900 }, W).s, T1);
});

test("v2: cols/rowsSM/rowsSC — зайняті плюс ОДИН віртуальний запис у кінці", () => {
  const f = flowOf([{ id: "a", page: "a" }, { id: "b", page: "b" }, { id: "c", page: "c" }], [{ from: "a", to: "b" }]);
  const d = dims(1280), L = gridLayout(f, placeCells(f), d, () => d.FOLD);
  assert.equal(L.cols.length, 3);
  assert.equal(L.rowsSM.length, 3);
  assert.equal(L.rowsSC.length, 3);
  assert.ok(L.cols[2].x > L.cols[1].x && L.rowsSM[2].y > L.rowsSM[1].y);
});

test("v2: порожні колонки й ряди між зайнятими пропускаються", () => {
  const f = flowOf([{ id: "a", page: "a" }, { id: "b", page: "b", pos: { col: 5, row: 4 } }], []);
  const d = dims(1280), L = gridLayout(f, placeCells(f), d, () => d.FOLD);
  assert.equal(L.cols.length, 3);
  assert.equal(L.rowsSM.length, 3);
});

test("v2: неекран центрується на висоті кадру", () => {
  const f = flowOf([{ id: "s", kind: "start" }], []);
  const d = dims(1280), L = gridLayout(f, placeCells(f), d, () => d.FOLD);
  assert.equal(L.at.get("s").sm.y, (d.kh.screen - d.kh.start) / 2);
});

test("v2: ребро kind back НЕ тягне ціль, навіть коли DFS його не вважає зворотним (джерело поза стеком)", () => {
  const f = flowOf([{ id: "a", page: "a" }, { id: "b", page: "b" }, { id: "c", page: "c" }],
    [{ from: "a", to: "b" }, { from: "c", to: "a", kind: "back" }]);
  assert.deepEqual(Object.fromEntries(ranksOf(f)), { a: 0, b: 1, c: 0 });
});

test("v2: сире ребро `екран#стан` рахується від екрана (для викликачів повз readFlows)", () => {
  const f = { nodes: [{ id: "a" }, { id: "b" }], edges: [{ from: "a#x", to: "b" }, { from: "a", to: "a#x" }] };
  assert.deepEqual(Object.fromEntries(ranksOf(f)), { a: 0, b: 1 });
});

/* ═══ v2: ревʼю 2d6e9ec ═══ */
test("v2: nearH 0/undefined/NaN не прибирає ряд і не кидає", () => {
  for (const bad of [() => 0, () => undefined, () => NaN]) {
    const f = flowOf([{ id: "a", page: "a" }, { id: "b", page: "b" }], []);   // a(0,0) b(0,1)
    const d = dims(1280), L = gridLayout(f, placeCells(f), d, bad);
    assert.equal(L.rowsSC.length, 3);
    assert.equal(L.at.get("b").sc.y, d.kh.screen + d.GY_SC, "висота ряду — не менше кадру");
  }
});

test("v2: величезний pos не крутить цикл по всіх індексах", () => {
  const f = flowOf([{ id: "a", page: "a", pos: { col: 1e9, row: 1e9 } }], []);
  const d = dims(1280), t0 = Date.now(), L = gridLayout(f, placeCells(f), d, () => d.FOLD);
  assert.ok(Date.now() - t0 < 200);
  assert.deepEqual(L.cols.map((c) => c.c), [1e9, 1e9 + 1]);
  assert.deepEqual(L.rowsSM.map((r) => r.r), [1e9, 1e9 + 1]);
});

test("v2: порожній флоу — віртуальні запис c:0 / r:0", () => {
  const f = flowOf([], []);
  const d = dims(1280), L = gridLayout(f, placeCells(f), d, () => d.FOLD);
  assert.deepEqual(L.cols.map((c) => c.c), [0]);
  assert.deepEqual(L.rowsSM.map((r) => r.r), [0]);
  assert.deepEqual(L.rowsSC.map((r) => r.r), [0]);
});

test("v2: kind з прототипу обʼєкта не дає NaN", () => {
  const f = flowOf([{ id: "a", page: "a" }], []);
  f.nodes[0].kind = "constructor";
  const d = dims(1280), L = gridLayout(f, placeCells(f), d, () => d.FOLD);
  assert.equal(L.at.get("a").sm.w, d.kw.screen);
});

test("v2: вузька/нульова ширина лишає числа скінченними", () => {
  assert.ok(Number.isFinite(dims(100).GX) && Number.isFinite(dims(0).F));
  assert.ok(dims(0).kw.screen > 0 && dims(0).W > 0);
  assert.ok(Number.isFinite(thresholds(0).T1) && Number.isFinite(zoomT(0.5, 0)));
});

test("v2: контракт T11 — записи з розривами несуть c/r і virt, позиція віртуального", () => {
  const f = flowOf([{ id: "a", page: "a" }, { id: "b", page: "b", pos: { col: 5, row: 4 } }], []);
  const d = dims(1280), L = gridLayout(f, placeCells(f), d, () => d.FOLD);
  assert.deepEqual(L.cols.map((c) => c.c), [0, 5, 6]);
  assert.deepEqual(L.rowsSM.map((r) => r.r), [0, 4, 5]);
  assert.deepEqual(L.rowsSC.map((r) => r.r), [0, 4, 5]);
  for (const arr of [L.cols, L.rowsSM, L.rowsSC]) {
    assert.deepEqual(arr.map((r) => !!r.virt), [false, false, true]);
  }
  assert.equal(L.cols[2].x, L.cols[1].x + L.cols[1].w + d.GX);
  assert.equal(L.rowsSM[2].y, L.rowsSM[1].y + L.rowsSM[1].h + d.GY_SM);
  assert.equal(L.rowsSC[2].y, L.rowsSC[1].y + L.rowsSC[1].h + d.GY_SC);
});

test("v2: колонка має ширину найширшого вузла, хоч би яким був останній", () => {
  const f = flowOf([{ id: "a", page: "a", pos: { col: 0, row: 0 } }, { id: "s", kind: "start", pos: { col: 0, row: 1 } }], []);
  const d = dims(1280), L = gridLayout(f, placeCells(f), d, () => d.FOLD);
  assert.equal(L.cols[0].w, d.kw.screen);
  const g = flowOf([{ id: "s", kind: "start", pos: { col: 0, row: 0 } }, { id: "a", page: "a", pos: { col: 0, row: 1 } }], []);
  assert.equal(gridLayout(g, placeCells(g), d, () => d.FOLD).cols[0].w, d.kw.screen);
});

test("v2: nearH стосується лише екранів; неекран у кадрах — своя висота", () => {
  const f = flowOf([{ id: "d", kind: "decision" }], []);
  const d = dims(1280), L = gridLayout(f, placeCells(f), d, () => 5000);
  assert.equal(L.at.get("d").sc.h, d.kh.decision);
  assert.equal(L.rowsSC[0].h, d.kh.screen);
});

test("v2: у схемі ряд з неекрана має висоту кадру", () => {
  const f = flowOf([{ id: "s", kind: "start" }, { id: "t", kind: "end", pos: { col: 0, row: 1 } }], []);
  const d = dims(1280), L = gridLayout(f, placeCells(f), d, () => 5000);
  assert.equal(L.rowsSM[0].h, d.kh.screen);
  const g = flowOf([{ id: "a", page: "a" }], []);
  assert.equal(gridLayout(g, placeCells(g), d, () => 5000).rowsSM[0].h, d.kh.screen, "схема: кадр, не nearH");
  assert.equal(L.rowsSM[1].y, d.kh.screen + d.GY_SM);
});

test("v2: ранги — start береться першим, хоч стоїть не першим у файлі, і при циклі", () => {
  const f = flowOf([{ id: "a", page: "a" }, { id: "b", page: "b" }, { id: "s", kind: "start" }],
    [{ from: "a", to: "b" }, { from: "b", to: "a" }, { from: "s", to: "b" }]);
  // від start: s→b→a, ребро a→b зворотне; від першого у файлі вийшло б a→b, b→a зворотне
  assert.deepEqual(Object.fromEntries(ranksOf(f)), { a: 2, b: 1, s: 0 });
});

test("v2: fitBest — кадри вписуються між T1 і T2: беремо край смуги, а не кадри", () => {
  const W = 1280, { T1, T2 } = thresholds(W), mid = (T1 + T2) / 2;
  const b = (t) => (t === 0 ? { x: 0, y: 0, w: 100 / T1, h: 10 } : { x: 0, y: 0, w: 1000 / mid, h: 10 });
  const r = fitBest(b, { W: 1100, H: 900 }, W);
  assert.equal(r.s, T1);
});

test("v2: cols іде за зростанням c, хоч вузол вищої колонки стоїть у файлі раніше", () => {
  const f = flowOf([{ id: "z", page: "c", pos: { col: 5, row: 0 } }, { id: "a", page: "a", pos: { col: 1, row: 0 } },
    { id: "m", page: "b", pos: { col: 3, row: 0 } }], []);
  const d = dims(1280), L = gridLayout(f, placeCells(f), d, () => d.FOLD);
  const cs = L.cols.map((c) => c.c);
  assert.deepEqual(cs, [1, 3, 5, 6], "порядок за номером клітинки, не за порядком у файлі (6 — віртуальна)");
  assert.ok(L.cols.every((c, i, a) => i === 0 || c.x > a[i - 1].x), "x теж зростає");
});
