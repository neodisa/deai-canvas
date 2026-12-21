// Чернетки композера: один власник (чистий модуль) і таблиця МОМЕНТІВ. Ніде надісланий текст не повертається зі сховища, а пізня невдала відправка не пише поверх новішої чернетки.
import assert from "node:assert/strict";
import test from "node:test";
import { createDrafts, DRAFT_MAX, DRAFT_PREFIX, DRAFT_WAIT_MS, withoutSent } from "../app/agent-drafts.js";

const K = "s1|t1";
const mkStore = (seed = {}) => { const m = new Map(Object.entries(seed)); return { m, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); } }; };
/** Годинник і таймер, якими керує тест. */
const mkClock = () => { const q = []; let id = 0; return { q, setTimer: (f, ms) => { q.push({ id: ++id, f, ms }); return id; }, clearTimer: (h) => { const i = q.findIndex((x) => x.id === h); if (i >= 0) q.splice(i, 1); }, fire: () => { const x = q.shift(); if (x) x.f(); return !!x; } }; };
const make = (store = mkStore(), clock = mkClock()) => ({ store, clock, d: createDrafts({ storage: store, setTimer: clock.setTimer, clearTimer: clock.clearTimer }) });
/** «Перезавантаження»: нова сторінка над тим самим сховищем. */
const reload = (store) => createDrafts({ storage: store });
const inStore = (store, key = K) => store.m.get(DRAFT_PREFIX + key) ?? "";

test("таблиця моментів: надісланий текст не повертається ні з памʼяті, ні зі сховища, ні після перезавантаження", () => {
  const rows = [
    // [назва, сценарій над (drafts, store), що має бути в чернетці після нього]
    ["відправка, далі закриття до наступного кадру", (d) => { d.set(K, "abc"); d.flush(); d.sendStart(K, "abc"); }, ""],
    ["відправка, поле порожніє, скид контролера з порожнім полем", (d) => { d.set(K, "abc"); d.flush(); d.sendStart(K, "abc"); d.set(K, ""); d.flush(); }, ""],
    ["відправка, зміна задачі посеред відправки (контролер скинуто, відповідь іще не прийшла)", (d) => { d.set(K, "abc"); d.sendStart(K, "abc"); d.flush(); }, ""],
    ["відправка вдалась", (d) => { d.set(K, "abc"); d.sendStart(K, "abc"); d.sent(K, "abc"); d.set(K, ""); d.flush(); }, ""],
    ["відправка, поки йшла — дописане лишається, надіслане ні", (d) => { d.set(K, "abc"); d.flush(); d.sendStart(K, "abc"); d.set(K, "abc xyz", "abc"); d.flush(); }, "xyz"],
    ["відправка без відкладеного запису до неї (правка й відправка в межах 300 мс)", (d) => { d.set(K, "abc"); d.sendStart(K, "abc"); }, ""],
  ];
  for (const [name, run, want] of rows) {
    const { d, store } = make();
    run(d);
    assert.equal(d.get(K), want, `${name}: памʼять`);
    assert.equal(inStore(store), want, `${name}: сховище`);
    assert.equal(reload(store).get(K), want, `${name}: після перезавантаження`);
  }
});

test("відправка прибирає чернетку зі сховища ДО запиту, без жодної перемальовки", () => {
  const { d, store } = make();
  d.set(K, "abc"); d.flush();
  assert.equal(inStore(store), "abc");
  d.sendStart(K, "abc");
  assert.equal(store.m.has(DRAFT_PREFIX + K), false, "ключа вже нема, запит ще не пішов");
});

test("невдала відправка: втрачений текст зливається З ПОЧАТКУ, дописане за ним (abc падає, поки набирають xyz)", () => {
  const { d, store } = make();
  d.set(K, "abc"); d.sendStart(K, "abc");
  d.set(K, "abc xyz", "abc");                  // у полі лишалося відправлюване й дописане
  assert.equal(d.get(K), "xyz");
  d.abort(K, "abc");                           // «у дорозі» знімається ДО зливання (F-1), саме зливання не чіпає інших відправок
  assert.equal(d.sendFailed(K, "abc"), "abc\nxyz");
  assert.equal(d.get(K), "abc\nxyz");
  assert.equal(inStore(store), "abc\nxyz", "у сховищі теж, одразу");
  assert.equal(reload(store).get(K), "abc\nxyz");
});

test("невдала відправка без дописаного: чернетка — втрачений текст; з порожнім втраченим — лишається набране", () => {
  const a = make(); a.d.set(K, "abc"); a.d.sendStart(K, "abc");
  assert.equal(a.d.sendFailed(K, "abc"), "abc");
  const b = make(); b.d.set(K, "xyz");
  assert.equal(b.d.sendFailed(K, ""), "xyz");
});

test("пізня невдача не пише поверх новішої чернетки: стара задача збоїть, коли в НОВОМУ контролері вже набрано", () => {
  const { d, store } = make();
  d.set(K, "old"); d.sendStart(K, "old");
  d.set(K, "newer text");                      // новий контролер тієї ж задачі: чернетка зі сховища порожня, набрано нове
  d.sendFailed(K, "old");
  assert.equal(d.get(K), "old\nnewer text", "нове не втрачене");
  assert.equal(inStore(store), "old\nnewer text");
});

test("контролер живий і відправка не вдалась: abort знімає «відправлюване», поле авторитетне", () => {
  const { d } = make();
  d.set(K, "abc"); d.sendStart(K, "abc");
  d.abort(K, "abc");
  d.set(K, "abc", "abc");
  assert.equal(d.get(K), "abc", "відправку знято: поле з її текстом — це вже звичайна чернетка, а не «відправлюване»");
});

test("запис у сховище відкладений на 300 мс; flush пише одразу; перезавантаження до запису губить лише набране в цьому вікні", () => {
  const { d, store, clock } = make();
  d.set(K, "a"); d.set(K, "ab"); d.set(K, "abc");
  assert.equal(inStore(store), "", "ще не записано");
  assert.equal(clock.q.length, 1, "один таймер на всі правки");
  assert.equal(clock.q[0].ms, DRAFT_WAIT_MS);
  assert.equal(reload(store).get(K), "", "перезавантаження в вікні відкладення: сховище порожнє (прийнято, flush на pagehide це закриває)");
  clock.fire();
  assert.equal(inStore(store), "abc");
  d.set(K, "abcd"); d.flush();
  assert.equal(inStore(store), "abcd", "flush (pagehide, скид, відправка) пише одразу");
  assert.equal(clock.q.length, 0, "таймер знято");
});

test("порожній і завеликий текст зі сховища прибираються; завеликий живе в памʼяті; збій сховища мовчки", () => {
  const { d, store } = make();
  d.set(K, "abc"); d.flush();
  d.set(K, "   "); d.flush();
  assert.equal(store.m.has(DRAFT_PREFIX + K), false);
  const big = "x".repeat(DRAFT_MAX + 1);
  d.set(K, big); d.flush();
  assert.equal(store.m.has(DRAFT_PREFIX + K), false);
  assert.equal(d.get(K), big);
  const bad = { getItem() { throw new Error("q"); }, setItem() { throw new Error("q"); }, removeItem() { throw new Error("q"); } };
  const e = createDrafts({ storage: bad });
  e.set(K, "abc"); e.flush(); e.sendStart(K, "abc"); e.drop(K);
  assert.equal(e.get(K), "");
  assert.equal(createDrafts({ storage: null }).get(K), "");
});

test("ключі окремі: задача А не бачить чернетки задачі Б; drop прибирає все", () => {
  const { d, store } = make();
  d.set("s1|a", "A"); d.set("s1|b", "B"); d.flush();
  assert.equal(d.get("s1|a"), "A"); assert.equal(d.get("s1|b"), "B");
  d.drop("s1|a");
  assert.equal(d.get("s1|a"), ""); assert.equal(store.m.has(DRAFT_PREFIX + "s1|a"), false);
  assert.equal(reload(store).get("s1|b"), "B");
});

test("F-1: відправка не вдалась, а контролер тієї ж задачі вже інший і живий — текст, що вертається, не зрізається, коли чернетка ще мала «у дорозі»", () => {
  const { d } = make();
  d.set(K, "old"); d.sendStart(K, "old");                  // відправка знятого контролера
  d.set(K, "new"); d.sendStart(K, "new");                  // новий контролер тієї ж задачі відправляє своє
  d.abort(K, "old");                                       // старе не вдалось: «у дорозі» знімається ДО того, як текст вертається в поле
  d.set(K, "old\nnew more", "new");                        // `prefill` лягає ПЕРЕД відправлюваним: воно не на початку
  assert.equal(d.get(K), "old\nmore", "відправлюване знято де б воно не стояло, втрачене лишилось");
});

test("K-4: дві відправки однієї задачі в дорозі мають кожна свою охорону: відповідь на першу не знімає охорони з другої", () => {
  const { d, store } = make();
  d.set(K, "one"); d.sendStart(K, "one");                  // повільна відправка знятого контролера
  d.set(K, "two"); d.sendStart(K, "two");                  // нова відправка нового
  d.sent(K, "one");                                        // відповідь на першу
  d.set(K, "two more", "two");                             // друга ще в дорозі: її текст у чернетку не потрапляє
  d.flush();
  assert.equal(d.get(K), "more"); assert.equal(inStore(store), "more");
  d.abort(K, "two");
  d.set(K, "two more", "two");                             // охорони нема: поле з її текстом тепер звичайна чернетка
  assert.equal(d.get(K), "two more");
  d.abort(K, "nothing here");                              // чужого й неіснуючого «у дорозі» abort не чіпає
});

test("текст поля без відправленого шматка: де б він не стояв; нема входження чи порожнє — текст як є; кінцеві пробіли не лишаються", () => {
  assert.equal(withoutSent("abc xyz", "abc"), "xyz");
  assert.equal(withoutSent("back\nabc xyz", "abc"), "back\nxyz");
  assert.equal(withoutSent("back\nabc", "abc"), "back");
  assert.equal(withoutSent("abc", "abc"), "");
  assert.equal(withoutSent("other", "abc"), "other");
  assert.equal(withoutSent("abc", ""), "abc");
  assert.equal(withoutSent("  abc \n", ""), "  abc \n", "нічого не відправлялось (торець без тексту): поле не чіпаємо, навіть пробіли");
});

test("F-3: `flush({ keepFlying: true })` пише в сховище й текст, що відправляється: найгірший випадок — видимий дубль, а не втрата; звичайний flush його не пише", () => {
  const { d, store } = make();
  d.set(K, "abc"); d.flush(); d.sendStart(K, "abc");
  d.flush();
  assert.equal(inStore(store), "", "звичайний flush: відправлюваного у сховищі нема (правило `sendStart`)");
  d.flush({ keepFlying: true });
  assert.equal(inStore(store), "abc", "pagehide посеред відправки: текст у сховищі");
  assert.equal(reload(store).get(K), "abc", "перезавантаження посеред відправки, що не дійшла до сервера, текст не губить");
  assert.equal(d.get(K), "", "памʼять живої сторінки чернеткою не стала: відправлюване й далі «у дорозі»");
});
test("F-3: з `keepFlying` відправлюване стоїть ПЕРЕД дописаним (як при зливанні втраченого); кілька відправок в дорозі — усі, у порядку", () => {
  const { d, store } = make();
  d.set(K, "one"); d.sendStart(K, "one");
  d.set(K, "one two", "one");
  d.flush({ keepFlying: true });
  assert.equal(inStore(store), "one\ntwo");
  d.sendStart(K, "two");
  d.flush({ keepFlying: true });
  assert.equal(inStore(store), "one\ntwo", "обидві в дорозі, дописаного нема");
});
test("F-3: відправка вдалась — чернетка у сховищі знову лише те, що дописано (дубля після перезавантаження нема); збій без `keepFlying` нічого не міняє", () => {
  const { d, store, clock } = make();
  d.set(K, "abc"); d.sendStart(K, "abc");
  d.flush({ keepFlying: true });
  assert.equal(inStore(store), "abc");
  d.sent(K, "abc"); clock.fire();
  assert.equal(inStore(store), "", "успіх: сховище очищено наступним відкладеним записом");
  assert.equal(reload(store).get(K), "");
  const x = make();
  x.d.flush({ keepFlying: true });
  assert.equal(inStore(x.store), "", "нічого не в дорозі — нічого й писати");
});
