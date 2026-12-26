import assert from "node:assert/strict";
import test from "node:test";

import { LIFE_MS, MAX_AGE_MS, SNAPSHOT_MAX, TRIES, createTurnShot, pictureAddress, pictureState, takeSnapshot } from "../app/turn-shot.js";
import { shoot } from "../app/shot-driver.js";
import { cleanShot } from "../app/shot-wire.js";
import { tagPath } from "../app/turn-picture.js";
import { el, fingerprint, page } from "./turn-picture-dom.mjs";

const TURN = "t-000000000001";
/** Картинка тут — рядок із написом кнопки, у вигляді, який пропускає `cleanShot`. */
const pic = (text) => `data:image/jpeg;base64,${text}`;

/** Сторінка на сервері: відбиток `w.stamp`, кнопка з піном. `load` щоразу віддає НОВИЙ документ із тим, що на диску. */
function world({ life, far: withFar = false, call } = {}) {
  const w = { time: 1_000_000, stamp: 1000, label: "Buy", posted: [], shots: [], pairs: [], loaded: [], closed: 0, loads: true, seen: true, space: "s", task: "a", said: { start: null, end: null }, asked: [] };
  w.life = life;
  w.call = call;
  w.local = new Map([["todo", "open"]]);
  w.pairsLeft = 0;
  w.far = withFar;
  const make = (opts = {}) => {
    const button = el("button", { rect: [100, 100, 200, 40] }, w.label);
    button.scrollIntoView = () => {};
    button.isConnected = true;
    const far = el("button", { rect: [100, 2000, 200, 40] }, "Far");
    far.isConnected = true;
    far.scrollIntoView = () => {};
    const win = page(el("body", {}, button, ...(w.far ? [far] : [])), opts);
    win.devicePixelRatio = 2;
    win.scrollTo = (x, y) => { win.scrollX = x; win.scrollY = y; };
    win.location = { origin: "http://canvas.test", pathname: "/commented", search: "?it=v1&page=main&host=1&tab=2", hash: "#x" };
    const keys = () => [...w.local.keys()];
    win.localStorage = { get length() { return w.local.size; }, key: (i) => keys()[i], getItem: (k) => w.local.get(k) };
    win.document.cookie = "sid=1";
    win.CommentLayer = { comments: [{ id: "c-1", _el: button }, ...(w.far ? [{ id: "c-2", _el: far }] : [])], _algo: { fingerprint: fingerprint(tagPath) } };
    return win;
  };
  w.visible = make();
  w.changes = () => 0;                      // час останньої зміни DOM прихованого кадру: (frame) => ms
  w.resources = () => ({});
  w.paint = () => ({});                     // що інакше в прихованому кадрі
  w.ink = () => "";                         // що на картинці, крім тексту кнопки: тікає, малюється пізніше
  w.capture = async (win, box) => { const label = win.document.body.children[0]?.textContent; w.shots.push({ box, label, at: w.time }); return { full: pic(`${label}${w.ink()}`) }; };
  /* Приховані кадри — справжній водій на новому документі: те, що в браузері роблять `turn-shot-frames.js` і `shot-driver.js`. */
  w.local_ = true;
  const frames = {
    can: () => w.local_,
    take: async ({ path, width, height, boot, snapshot, job, looked }, ms) => {
      w.pairs.push({ seed: boot.seed, at: boot.at, snapshot: { ...snapshot, cookie: boot.cookie }, ms });
      const at = w.time, win = make(w.paint());
      w.loaded.push([path, width, height]);
      if (w.miss) return { miss: w.miss };
      win.__dcResources = () => w.resources(at);
      Object.defineProperty(win, "__dcChanged", { get: () => w.changes({ win, loaded: at }) });
      if (w.gone) win.document.body.children.length = 0;
      const reply = await shoot({ ...job, ms }, { win, now: () => w.time, sleep: async (step) => { w.time += step; }, loads: async () => w.loads,
        changed: async (a, b) => a !== b, capture: (box) => w.capture(win, box), looked: () => { looked?.(); w.onLooked?.(); } });
      w.closed += 1;
      return cleanShot(reply, job.side);
    },
  };
  w.shot = createTurnShot({
    page: () => ({ space: "s", task: w.task, it: "v1", page: "main", win: w.visible }),
    space: () => w.space,
    seed: () => 7,
    life: w.life,
    call: w.call,
    stamp: () => (w.hang ? new Promise(() => {}) : w.down === "stamp" ? Promise.reject(Object.assign(new Error("away"), { status: w.status })) : Promise.resolve(w.stamp)),
    frames,
    turnStamps: async (e) => { w.asked.push([e.task, e.chat, e.turn]); if (w.down === "said") throw Object.assign(new Error("no"), { code: w.code }); return w.saidBy?.[e.turn] || w.said; },
    post: async (entry, body) => { if (w.gate && body.side === "before") await w.gate; if (w.hangPost) await new Promise(() => {}); if (w.refuse) throw Object.assign(new Error("no"), { code: w.refuse }); w.posted.push(body); },
    pictureData: async (e) => { if (w.down === "data" && (!w.downTurn || w.downTurn === e.turn)) throw Object.assign(new Error("away"), { code: w.dataCode }); w.onPicture?.(); if (w.data) return w.data(); return w.posted.find((p) => p.side === "before")?.dataUrl ?? pic("Buy"); },
    visible: () => w.seen,
    report: (n) => { w.pairsLeft = n; },
    now: () => w.time,
  });
  return w;
}
const send = async (w, ids = ["c-1"]) => { await w.shot.sending(ids).sent({ id: TURN }, "a-1"); };
const sides = (w) => w.posted.map((b) => b.side);
/** Хід відбувся: сторінку змінено, журнал знає обидва відбитки. */
const turned = (w, from = 1000, to = 2000) => { w.stamp = to; w.label = "Order"; w.said = { start: { v1: from }, end: { v1: to } }; };
const left = (w) => w.pairsLeft;

test("адреса чистої копії: той самий запит і хеш, без host, із bare і shot, із задачею; чужий шлях — нема", () => {
  const loc = { pathname: "/commented", search: "?it=v1&page=main&host=1&tab=2", hash: "#x" };
  assert.equal(pictureAddress(loc, "a b"), "/t/a%20b/commented?it=v1&page=main&tab=2&bare=1&shot=1#x");
  assert.equal(pictureAddress({ pathname: "/it-assets/v1/index.html", search: "", hash: "" }, "a"), null);
});

test("обидві картинки — з чистого кадру того ж розміру; рамка на екрані на них не впливає", async () => {
  const w = world();
  await send(w);
  w.visible.document.body.children[0].text = "OPEN MENU";
  w.visible.scrollY = 900;
  turned(w);
  await w.shot.tick();
  assert.deepEqual(sides(w), ["before", "after"]);
  assert.deepEqual(w.shots.map((s) => s.label), ["Buy", "Buy", "Order", "Order"]);
  assert.deepEqual(w.loaded[0], ["/t/a/commented?it=v1&page=main&tab=2&bare=1&shot=1#x", 1000, 700]);
  assert.equal(w.closed, 2, "кадр прибрано після кожної картинки");
  const { meta } = w.posted[1];
  assert.deepEqual([meta.before, meta.after, meta.it, meta.page, meta.width, meta.pins, "total" in meta, meta.selector], [1000, 2000, "v1", "main", 1000, 1, false, "body > button:nth-of-type(1)"]);
  assert.deepEqual([meta.state, meta.hash], ["tab=2", "#x"]);
  assert.equal(left(w), 0);
});

test("сторінка, що не затихає, не дає «було»: пару забуто, другої спроби нема", async () => {
  const w = world();
  w.changes = () => w.time;
  await send(w);
  w.said = { start: { v1: 1000 }, end: null };
  for (let i = 0; i < 3; i++) await w.shot.tick();
  assert.deepEqual([w.posted, left(w), w.loaded.length, w.closed], [[], 0, 1, 1]);
});

test("одна межа на все життя кадру: завислий знімок чи картинка з чужого сайту кадр не тримають", async () => {
  const w = world({ life: 3000 });
  let hung = 0;
  w.capture = () => { hung += 1; return new Promise(() => {}); };
  await send(w);
  assert.deepEqual([hung, w.posted, w.closed, left(w), w.pairs[0].ms], [1, [], 1, 0, 3000]);
});

test("обидва кадри пари дістають те саме зерно й той самий час — час відправки", async () => {
  const w = world();
  w.time += 1234;
  const sentAt = w.time;
  await send(w);
  turned(w);
  w.time += 100000;
  await w.shot.tick();
  assert.deepEqual(w.pairs.map((p) => [p.seed, p.at, p.ms]), [[7, Math.floor(sentAt / 1000) * 1000, LIFE_MS], [7, Math.floor(sentAt / 1000) * 1000, LIFE_MS]]);
});

test("стан флоу й хеш тієї адреси, без наших параметрів", () => {
  assert.deepEqual(pictureState({ search: "?it=v1&page=main&host=1&step=2&q=a%20b&ch=local", hash: "#x" }), { state: "step=2&q=a%20b", hash: "#x" });
  assert.deepEqual(pictureState({ search: "?it=v1&page=main", hash: "" }), { state: "", hash: "" });
});

test("один знімок сховищ і cookie на пару: зміни дизайнера під час ходу другий кадр не бачить", async () => {
  const w = world();
  await send(w);
  w.local.set("todo", "done");
  w.visible.document.cookie = "sid=2";
  turned(w);
  await w.shot.tick();
  const [a, b] = w.pairs.map((p) => p.snapshot);
  assert.deepEqual(a, b);
  assert.deepEqual(a, { local: [["todo", "open"]], session: [], cookie: "sid=1" });
});

test("знімок понад 2 МБ — картки нема; заборонене сховище — порожній", () => {
  const big = { localStorage: { length: 1, key: () => "k", getItem: () => "x".repeat(SNAPSHOT_MAX) }, document: { cookie: "" } };
  assert.equal(takeSnapshot(big), null);
  const w = world();
  w.local.set("k", "x".repeat(SNAPSHOT_MAX));
  w.shot.sending(["c-1"]).sent({ id: TURN }, "a-1");
  assert.deepEqual([w.loaded.length, left(w)], [0, 0]);
  assert.deepEqual(takeSnapshot({ get localStorage() { throw new Error("no"); }, document: { cookie: "a=1" } }), { local: [], session: [], cookie: "a=1" });
});

test("та сама адреса впала лише в одному з двох завантажень — картки нема", async () => {
  const w = world();
  w.resources = () => ({ "http://c/a.png": w.stamp === 1000 });
  await send(w);
  turned(w);
  await w.shot.tick();
  assert.deepEqual([sides(w), left(w)], [["before"], 0]);
});

test("запит відбитка, що завис, не тримає чергу кадрів довше за життя кадру", async () => {
  const w = world({ life: 30 });
  w.hang = true;
  await send(w);
  assert.deepEqual([w.loaded.length, left(w)], [0, 0]);
});

test("пара з іншого простору забувається", async () => {
  const w = world();
  await send(w);
  w.space = "other";
  turned(w);
  await w.shot.tick();
  assert.deepEqual([left(w), w.loaded.length], [0, 1]);
});

test("повідомлення, злите в хід іншої розмови, переносить пару туди", async () => {
  const w = world();
  await send(w);
  await w.shot.sending([]).sent({ id: TURN }, "a-2");
  turned(w);
  await w.shot.tick();
  assert.deepEqual([w.asked[0][1], w.posted[1].chat, w.posted.length], ["a-2", "a-2", 2]);
});

test("агент записав раніше, ніж «було» готове, — картки нема", async () => {
  const w = world();
  w.capture = async () => { w.stamp = 1500; return { full: pic("x") }; };
  await send(w);
  w.said = { start: { v1: 1000 }, end: { v1: 2000 } };
  w.stamp = 2000;
  await w.shot.tick();
  await w.shot.tick();
  assert.deepEqual([w.posted, left(w)], [[], 0]);
});

test("поки хід іде чи в черзі, «стало» не знімається", async () => {
  const w = world();
  await send(w);
  await w.shot.tick();
  w.said = { start: { v1: 1000 }, end: null };
  await w.shot.tick();
  assert.equal(w.loaded.length, 1);
});

test("хід не змінив ітерацію — пару забуто без жодного кадру", async () => {
  const w = world();
  await send(w);
  turned(w, 1000, 1000);
  await w.shot.tick();
  assert.deepEqual([w.loaded.length, left(w)], [1, 0]);
});

test("відбитки питаються в розмови ХОДУ й задачі запису, хоч на екрані вже інша задача", async () => {
  const w = world();
  await send(w);
  w.task = "b";
  turned(w);
  await w.shot.tick();
  assert.deepEqual(w.asked[0], ["a", "a-1", TURN]);
  assert.deepEqual(sides(w), ["before", "after"]);
});

test("прихована вкладка чекає: жодного кадру, пара лишається", async () => {
  const w = world();
  await send(w);
  turned(w);
  w.seen = false;
  await w.shot.tick();
  assert.deepEqual([sides(w), w.loaded.length, left(w)], [["before"], 1, 1]);
  w.seen = true;
  await w.shot.tick();
  assert.deepEqual(sides(w), ["before", "after"]);
});

test("однакові картинки — картки нема", async () => {
  const w = world();
  await send(w);
  turned(w);
  w.label = "Buy";
  await w.shot.tick();
  assert.deepEqual([sides(w), left(w)], [["before"], 0]);
});

test("після перезавантаження оболонки пари нема: знімок сховищ жив лише в памʼяті", async () => {
  const w = world();
  await send(w);
  const again = world();
  turned(again);
  await again.shot.tick();
  assert.deepEqual([again.posted, again.loaded.length], [[], 0]);
});

test("відмова сервера прибирає пару одразу, обрив мережі — після трьох разів", async () => {
  for (const [code, loads] of [["stale", 2], ["too-large", 2], ["net", 1 + TRIES]]) {
    const w = world();
    await send(w);
    turned(w);
    w.refuse = code;
    for (let i = 0; i < TRIES + 2; i++) await w.shot.tick();
    assert.deepEqual([w.loaded.length, left(w)], [loads, 0], code);
  }
});

test("друга відправка в той самий хід черги пари не заводить удруге", async () => {
  const w = world();
  await send(w);
  await send(w, []);
  assert.deepEqual([sides(w), left(w)], [["before"], 1]);
});

test("без шару чи з чужою адресою відправка йде без картинки; злите повідомлення без сторінки пару все одно переносить", async () => {
  const w = world();
  w.visible.CommentLayer = null;
  await send(w);
  assert.deepEqual([w.loaded.length, left(w)], [0, 0]);
  const v = world();
  v.visible.location.pathname = "/it-assets/v1/index.html";
  await send(v);
  assert.equal(v.loaded.length, 0);
  const merged = world();
  await send(merged);
  merged.visible.CommentLayer = null;                         // «Огляд»: сторінки нема
  await merged.shot.sending([]).sent({ id: TURN }, "a-2");
  turned(merged);
  await merged.shot.tick();
  assert.equal(merged.asked[0][1], "a-2");
});

test("файл змінився ще раз після ходу — кадр «стало» навіть не вантажиться, пару забуто", async () => {
  const w = world();
  await send(w);
  turned(w);
  w.stamp = 3000;
  await w.shot.tick();
  assert.deepEqual([sides(w), w.loaded.length, left(w)], [["before"], 1, 0]);
});

test("у «стало» якоря нема — пару забуто одразу, без повторів", async () => {
  const w = world();
  await send(w);
  turned(w);
  w.gone = true;
  for (let i = 0; i < 3; i++) await w.shot.tick();
  assert.deepEqual([w.loaded.length, left(w)], [2, 0]);
});

test("у картку йде число пінів, що в кадрі; число пінів ходу знає сервер", async () => {
  const w = world({ far: true });
  await send(w, ["c-1", "c-2"]);
  turned(w);
  await w.shot.tick();
  assert.equal(w.posted[1].meta.pins, 1);
});

test("оболонка не під `localhost` — пари не заводяться, сховища не читаються", async () => {
  const w = world();
  w.local_ = false;
  await send(w);
  assert.deepEqual([w.loaded.length, left(w)], [0, 0]);
});

test("відправка не платить за мітки: у самому виклику жодна не знімається", async () => {
  const w = world();
  const algo = w.visible.CommentLayer._algo, real = algo.fingerprint;
  let read = 0;
  algo.fingerprint = (...a) => { read += 1; return real(...a); };
  const pending = w.shot.sending(["c-1"]);
  assert.equal(read, 0);
  await pending.sent({ id: TURN }, "a-1");
  assert.ok(read > 0);
  assert.deepEqual(sides(w), ["before"]);
});

test("завелика сторінка для міток — картки нема, жодного кадру, відправка йде своїм шляхом", async () => {
  const w = world();
  const body = w.visible.document.body;
  const many = Array.from({ length: 4001 }, () => el("i"));
  body.querySelectorAll = ((real) => (sel) => (sel === "*" ? many : real.call(body, sel)))(body.querySelectorAll);
  await send(w);
  assert.deepEqual([w.posted, w.loaded, left(w)], [[], [], 0]);
});

test("відбиток беруть одразу після першого погляду: агент, що пише під час другого, картку не відбирає", async () => {
  const w = world();
  w.onLooked = () => { w.onLooked = null; queueMicrotask(() => { w.stamp = 1500; }); };
  await send(w);
  assert.deepEqual([sides(w), left(w)], [["before"], 1]);
  const late = world();
  late.capture = async () => { late.stamp = 1500; return { full: pic("x") }; };       // записав ще до погляду: на картинці вже інше
  await send(late);
  assert.deepEqual([late.posted, left(late)], [[], 0]);
});

test("дані, прочитані через 3 с після завантаження, а записані на 2-й: відбиток — останнього погляду, «було» нема", async () => {
  const w = world();
  const t0 = w.time;
  Object.defineProperty(w, "stamp", { get: () => (w.time - t0 >= 2000 ? 2000 : 1000) });
  w.ink = () => (w.time - t0 >= 3000 ? "-new" : "");
  await send(w);
  assert.deepEqual([w.shots.length, w.posted, left(w)], [3, [], 0]);
});

test("кадр «стало», що забрав набір, губить картку одразу: друга спроба не знімає її", async () => {
  const w = world();
  await send(w);
  turned(w);
  w.miss = "focus";
  await w.shot.tick();
  w.miss = "";
  await w.shot.tick();
  assert.deepEqual([sides(w), w.loaded.length, left(w)], [["before"], 2, 0]);
});

test("хід із черги, чию сторінку змінили до його старту, картки не має й кадрів не бере", async () => {
  const w = world();
  await send(w);
  w.stamp = 1500;
  w.said = { start: { v1: 1500 }, end: null };
  await w.shot.tick();
  assert.deepEqual([sides(w), w.loaded.length, left(w)], [["before"], 1, 0]);
});

test("«було» нової відправки йде перед «стало», яке ще не почалось", async () => {
  const w = world();
  await send(w);
  turned(w);
  let second;
  w.onPicture = () => { w.onPicture = null; second = w.shot.sending(["c-1"]); };
  await w.shot.tick();
  assert.deepEqual([w.loaded.length, left(w)], [1, 1], "«стало» відкладене");
  await second.sent({ id: "t-000000000002" }, "a-1");
  assert.equal(w.loaded.length, 2);
});

test("десять відправок у той самий хід черги беруть одне «було»", async () => {
  const w = world();
  for (let i = 0; i < 10; i++) await send(w);
  assert.deepEqual([w.loaded.length, sides(w), left(w)], [1, ["before"], 1]);
});

test("відправка, що не вдалась, «було» не бере й «стало» інших пар не тримає", async () => {
  const w = world();
  await send(w);
  await w.shot.sending(["c-1"]).sent(undefined, "a-1");
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(w.loaded.length, 1);
  turned(w);
  await w.shot.tick();
  assert.deepEqual(sides(w), ["before", "after"]);
});

test("відповідь відправки, що не прийшла за межу, «було» не тримає: його беруть і без неї", async () => {
  const w = world({ call: 20 });
  const pending = w.shot.sending(["c-1"]);
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(w.loaded.length, 1);
  await pending.sent({ id: TURN }, "a-1");
  assert.deepEqual(sides(w), ["before"]);
});

test("невдале запитання про відбитки — не промах: сервера нема кілька секунд, а картка все одно є", async () => {
  for (const what of ["said", "data", "stamp", "look"]) {
    const w = world();
    await send(w);
    turned(w);
    const capture = w.capture;                                 // «look»: відбиток перестають віддавати вже під час кадру
    if (what === "look") w.capture = (win, box) => { w.down = "stamp"; return capture(win, box); }; else w.down = what;
    for (let i = 0; i < TRIES + 2; i++) await w.shot.tick();
    assert.deepEqual([sides(w), left(w)], [["before"], 1], what);
    w.down = ""; w.capture = capture;
    await w.shot.tick();
    assert.deepEqual([sides(w), left(w)], [["before", "after"], 0], what);
  }
});

test("відповідь «нема такого» про відбитки кінчає пару одразу; шість годин кінчають її й без відповіді", async () => {
  for (const code of ["no-chat", "not-found"]) {
    const w = world();
    await send(w);
    Object.assign(w, { down: "said", code });
    await w.shot.tick();
    assert.equal(left(w), 0, code);
  }
  for (const down of ["said", ""]) {
    const w = world();
    await send(w);
    w.down = down;
    w.time = 1_000_000 + MAX_AGE_MS - 5000;                     // пара заведена о 1 000 000
    await w.shot.tick();
    assert.equal(left(w), 1, `ще не час ${down}`);
    w.time += 10000;
    await w.shot.tick();
    assert.equal(left(w), 0, `шість годин ${down}`);
  }
});

test("пара, чиє «було» не віддають, не тримає наступні", async () => {
  const w = world();
  await send(w);
  await w.shot.sending(["c-1"]).sent({ id: "t-000000000002" }, "a-1");
  turned(w);
  Object.assign(w, { down: "data", downTurn: TURN });
  await w.shot.tick();
  await w.shot.tick();
  assert.deepEqual([w.posted.filter((b) => b.side === "after").map((b) => b.turn), left(w)], [["t-000000000002"], 1]);
});

test("знятий із черги хід забуває пару разом зі знімком одразу; чужий id нічого не чіпає", async () => {
  const w = world();
  await send(w);
  w.shot.cancelled("t-000000000009");
  assert.equal(left(w), 1);
  w.shot.cancelled(TURN);
  assert.equal(left(w), 0);
});

test("завислий журнал ходу, «було» з сервера чи запис не тримають наступні пари", async () => {
  for (const what of ["said", "data", "post"]) {
    const w = world({ call: 20 });
    if (what !== "post") await send(w); 
    turned(w);
    const hang = new Promise(() => {});
    if (what === "said") w.saidBy = { [TURN]: hang };
    if (what === "data") w.data = () => hang;
    if (what === "post") { w.stamp = 1000; w.label = "Buy"; w.hangPost = true; await send(w); assert.equal(left(w), 0); continue; }
    await w.shot.tick();
    w.saidBy = null; w.data = null;
    await w.shot.tick();
    assert.deepEqual(sides(w), ["before", "after"], what);
  }
});

test("хід скінчився, а «було» ще зберігається: тік чекає на нього, потім віддає «стало»", async () => {
  const w = world();
  let open;
  w.gate = new Promise((r) => { open = r; });
  const sent = send(w);
  await new Promise((r) => setTimeout(r, 20));
  turned(w);
  await w.shot.tick();
  assert.deepEqual([sides(w), left(w), w.asked.length], [[], 1, 0]);
  open();
  await sent;
  await w.shot.tick();
  assert.deepEqual(sides(w), ["before", "after"]);
});

test("на відбиток ітерації відповіли 4xx — пара скінчена одразу; 5xx і мовчання — ні, хоч би під час якого кроку", async () => {
  for (const what of ["stamp", "look"]) {
    for (const [status, stays] of [[400, 0], [404, 0], [499, 0], [500, 1], [503, 1], [undefined, 1]]) {
      const w = world();
      await send(w);
      turned(w);
      const capture = w.capture;
      w.status = status;
      if (what === "look") w.capture = (win, box) => { w.down = "stamp"; return capture(win, box); }; else w.down = what;
      await w.shot.tick();
      assert.deepEqual([left(w), sides(w)], [stays, ["before"]], `${what} ${status}`);
    }
  }
  const early = world();                                       // і на першому знімку, «було»
  Object.assign(early, { down: "stamp", status: 400 });
  await send(early);
  assert.deepEqual([left(early), sides(early)], [0, []]);
});

test("«було» на сервері вже нема (404) — пара скінчена; інша відмова — ні", async () => {
  for (const [dataCode, stays] of [["not-found", 0], ["away", 1]]) {
    const w = world();
    await send(w);
    turned(w);
    Object.assign(w, { down: "data", dataCode });
    await w.shot.tick();
    assert.equal(left(w), stays, dataCode);
  }
});

test("«стало», що не вийшло, — удар по парі, а не відправка", async () => {
  const w = world();
  await send(w);
  turned(w);
  w.miss = "time";
  await w.shot.tick();
  assert.deepEqual([sides(w), left(w)], [["before"], 1]);
  for (let i = 1; i < TRIES; i++) await w.shot.tick();
  assert.deepEqual([sides(w), left(w)], [["before"], 0]);
});

test("друге повідомлення в той самий хід другої пари не заводить, і на мить теж", async () => {
  const w = world();
  await send(w);
  const again = w.shot.sending(["c-1"]).sent({ id: TURN }, "a-1");
  assert.equal(left(w), 1);
  await again;
});

test("картка з піном на відкритій сторінці — те саме, що `sending([id])`, і «було» лягає в розмову картки", async () => {
  const w = world(), plain = world();
  await w.shot.sendingCard("c-1").sent({ id: TURN }, "a-card");
  await plain.shot.sending(["c-1"]).sent({ id: TURN }, "a-card");
  assert.deepEqual([w.loaded, w.shots, w.posted], [plain.loaded, plain.shots, plain.posted]);
  assert.deepEqual(w.posted.map((p) => [p.side, p.chat, p.turn]), [["before", "a-card", TURN]]);
});

test("піна на сторінці нема, чи самої сторінки нема, — жодного кадру, а `sent` однаково відповідає", async () => {
  const none = world(), elsewhere = world(), gone = world();
  gone.visible.CommentLayer.comments[0]._el.isConnected = false;
  none.visible = null;
  for (const [w, id] of [[none, "c-1"], [elsewhere, "c-9"], [gone, "c-1"]]) {
    await w.shot.sendingCard(id).sent({ id: TURN }, "a-card");
    assert.deepEqual([w.loaded, w.posted, w.pairsLeft], [[], [], 0]);
  }
});

test("`sent(null)` після віддачі картки пари не лишає", async () => {
  const w = world();
  await w.shot.sendingCard("c-1").sent(null);
  await w.shot.tick();
  assert.deepEqual([w.loaded, w.posted, w.pairsLeft], [[], [], 0]);
});
