/* Водій прихованого кадру (C2): одна картинка — два погляди на живих елементах; назовні лише прості дані, відповідь лише оболонці. */
import assert from "node:assert/strict";
import test from "node:test";

import { AGAIN_MS, RECHECK_MS, browserEnv, keepAwake, remark, shoot, startDriver } from "../app/shot-driver.js";
import { chainOf, tagPath } from "../app/turn-picture.js";
import { el, fingerprint, page } from "./turn-picture-dom.mjs";

const WANT = { width: 1000, height: 700, dpr: 2, theme: "|light" };

/** Документ кадру з кнопкою. `w.time` — справжній годинник, його рухає лише `sleep`. */
function world() {
  const w = { time: 1_000_000, shots: [], ink: () => "", loads: true, capture: null, changes: () => 0 };
  const button = el("button", { rect: [100, 100, 200, 40] }, "Buy");
  w.button = button;
  w.win = page(el("body", {}, button));
  w.win.devicePixelRatio = 2;
  Object.defineProperty(w.win, "__dcChanged", { get: () => w.changes() });
  w.env = {
    win: w.win,
    now: () => w.time,
    sleep: async (ms) => { w.time += ms; },
    loads: async () => w.loads,
    changed: async (a, b) => a !== b,
    capture: async (box) => {
      w.shots.push({ at: w.time, box });
      return w.capture ? w.capture(box) : { full: `pic:${button.text}${w.ink()}` };
    },
  };
  return w;
}
const before = (w, more = {}) => ({ side: "before", chains: [chainOf(w.button, w.win, fingerprint(tagPath))], text: [], want: WANT, ms: 20000, ...more });
const run = (w, job) => shoot(job || before(w), w.env);
const after = async (w, more = {}) => {
  const got = await run(w);
  const spec = { side: "after", before: { box: got.box, rel: got.rel, chain: got.chain, inside: got.inside }, prior: got.full, resources: got.resources, want: WANT, ms: 20000, ...more };
  w.shots.length = 0;
  return spec;
};

test("два погляди: щойно сторінка стала і наприкінці 8 с, хоч DOM і не мінявся; назовні — картинка, ділянка і якір", async () => {
  const w = world();
  const started = w.time;
  const got = await run(w);
  assert.deepEqual([got.dc, got.full, got.inside, got.selector, got.chain.length, got.resources], ["shot", "pic:Buy", 1, "body > button:nth-of-type(1)", 1, {}]);
  assert.equal(w.shots.length, 2);
  assert.ok(w.shots[0].at - started < 2000);
  assert.ok(w.shots[1].at - started >= RECHECK_MS);
  assert.ok(got.box.w > 0 && got.rel.length === 1);
  assert.deepEqual(got, JSON.parse(JSON.stringify(got)), "лише прості дані");
});

test("погляди різні — ще один через мить: збіглись два останні — пишеться він, ні — картки нема", async () => {
  const late = world();
  const t0 = late.time;
  late.ink = () => (late.time - t0 > 3000 ? "+data" : "");
  assert.equal((await run(late)).full, "pic:Buy+data");
  assert.equal(late.shots.length, 3);
  assert.ok(late.shots[2].at - late.shots[1].at >= AGAIN_MS);
  const clock = world();
  clock.ink = () => ` ${clock.time}`;
  assert.deepEqual(await run(clock), { dc: "miss", code: "unstable" });
  assert.equal(clock.shots.length, 3);
});

test("«стало»: та сама ділянка; однакова з «було» — `same`; адреса, що впала лише раз, — `flaky`", async () => {
  const w = world();
  const spec = await after(w);
  assert.deepEqual(await run(w, spec), { dc: "miss", code: "same" });
  w.button.text = "Order";
  const got = await run(w, spec);
  assert.deepEqual([got.dc, got.full, got.selector, got.rel], ["shot", "pic:Order", "body > button:nth-of-type(1)", undefined]);
  assert.deepEqual(w.shots.at(-1).box, spec.before.box);
  w.win.__dcResources = () => ({ "http://c/a.png": false });
  assert.deepEqual(await run(w, { ...spec, resources: { "http://c/a.png": true } }), { dc: "miss", code: "flaky" });
});

test("невдалий виклик на `localhost` — картки нема, хоч картинки й збіглись", async () => {
  const w = world();
  w.win.__dcForeign = true;
  assert.deepEqual(await run(w), { dc: "miss", code: "localhost" });
});

test("інші DPR, тема чи розмір кадру — жодного знімка", async () => {
  for (const spoil of [{ dpr: 1 }, { theme: "|dark" }, { width: 375 }, { height: 500 }]) {
    const w = world();
    assert.deepEqual(await run(w, before(w, { want: { ...WANT, ...spoil } })), { dc: "miss", code: "look" });
    assert.equal(w.shots.length, 0);
  }
});

test("якоря нема, сховано, чого знімок не малює, порожній знімок — кожне своїм кодом", async () => {
  const gone = world();
  const spec = await after(gone);
  gone.win.document.body.children.length = 0;
  assert.deepEqual(await run(gone, spec), { dc: "miss", code: "anchor" });
  const hidden = world();
  const job = before(hidden);
  hidden.button.style.visibility = "hidden";
  assert.deepEqual(await run(hidden, job), { dc: "miss", code: "hidden" });
  const webgl = world();
  const canvas = el("canvas", { context: "webgl", rect: [100, 100, 50, 50] });
  canvas.parentElement = webgl.win.document.body;
  webgl.win.document.body.children.push(canvas);
  assert.deepEqual(await run(webgl), { dc: "miss", code: "blocked" });
  const foreign = world();
  foreign.loads = false;
  const img = el("img", { rect: [100, 100, 50, 50], src: "https://cdn.example/a.png" });
  img.parentElement = foreign.win.document.body;
  foreign.win.document.body.children.push(img);
  assert.deepEqual(await run(foreign), { dc: "miss", code: "blocked" });
  const failed = world();
  failed.capture = () => ({ miss: "render" });
  assert.deepEqual(await run(failed), { dc: "miss", code: "capture" });
  const thrown = world();
  thrown.capture = () => { throw new Error("boom"); };
  assert.deepEqual(await run(thrown), { dc: "miss", code: "capture" });
});

test("одна межа на все: сторінка, що не затихає, і завислий знімок — `time`", async () => {
  const busy = world();
  busy.changes = () => busy.time;
  assert.deepEqual(await run(busy), { dc: "miss", code: "time" });
  assert.equal(busy.shots.length, 0);
  const hung = world();
  hung.capture = () => new Promise(() => {});
  assert.deepEqual(await run(hung, before(hung, { ms: 700 })), { dc: "miss", code: "time" });
  assert.equal(hung.shots.length, 1, "межа настала саме на знімку");
});

test("тиша міряється справжнім годинником охоронця, а не зсунутим `Date` сторінки", () => {
  assert.equal(browserEnv({ __dcNow: () => 4242, setTimeout }).now(), 4242);
});

test("поки йде знімок, кадр має свій цикл кадрів і таймер; потім — ні", () => {
  const frames = [], timers = new Set();
  const stop = keepAwake({ requestAnimationFrame: (f) => frames.push(f), setInterval: () => { timers.add(7); return 7; }, clearInterval: (id) => timers.delete(id) });
  frames.shift()();
  assert.deepEqual([frames.length, timers.size], [1, 1]);
  stop();
  frames.shift()();
  assert.deepEqual([frames.length, timers.size], [0, 0]);
});

/** Кадр для звʼязку з оболонкою. */
function talk({ top = false } = {}) {
  const listeners = [], sent = [];
  const parent = { postMessage: (data, origin) => sent.push([data, origin]) };
  const win = { location: { port: "8766" }, addEventListener: (t, f) => listeners.push([t, f]), requestAnimationFrame: () => 1, setInterval: () => 1, clearInterval() {} };
  win.parent = top ? win : parent;
  const say = async (data, { source = parent, origin = "http://localhost:8766", isTrusted = true } = {}) => { for (const [t, f] of listeners) if (t === "message") await f({ data, source, origin, isTrusted }); };
  return { win, sent, say, listeners };
}

test("водій відповідає лише батьківській сторінці з точного походження оболонки, один раз, зі своїм nonce", async () => {
  const x = talk(), jobs = [];
  await startDriver(x.win, { ready: async () => {}, run: async (job) => { jobs.push(job); return { dc: "shot", full: "p" }; } });
  assert.deepEqual(x.sent, [[{ dc: "ready" }, "http://localhost:8766"]]);
  await x.say({ dc: "shoot", nonce: "n", job: 1 }, { source: {} });
  await x.say({ dc: "shoot", nonce: "n", job: 2 }, { origin: "http://127.0.0.1:8766" });
  await x.say({ dc: "other", nonce: "n" });
  await x.say({ dc: "shoot", nonce: "n", job: 5 }, { isTrusted: false });      // подію, яку зробив скрипт самої сторінки, водій не слухає
  assert.deepEqual(jobs, []);
  await x.say({ dc: "shoot", nonce: "n", job: 3 });
  await x.say({ dc: "shoot", nonce: "m", job: 4 });
  assert.deepEqual([jobs, x.sent.length, x.sent[1]], [[3], 2, [{ dc: "shot", full: "p", nonce: "n" }, "http://localhost:8766"]]);
});

test("збій водія — відповідь `capture`; шар не завантажився — мовчить; верхня сторінка — нічого не слухає", async () => {
  const x = talk();
  await startDriver(x.win, { ready: async () => {}, run: async () => { throw new Error("x"); } });
  await x.say({ dc: "shoot", nonce: "n", job: {} });
  assert.deepEqual(x.sent[1][0], { dc: "miss", code: "capture", nonce: "n" });
  const silent = talk();
  await startDriver(silent.win, { ready: async () => { throw new Error("layer"); }, run: async () => ({}) });
  assert.deepEqual(silent.sent, []);
  const top = talk({ top: true });
  await startDriver(top.win, { ready: async () => {}, run: async () => ({}) });
  assert.deepEqual([top.listeners, top.sent], [[], []]);
});

test("мітки «було» — з елемента, знайденого в прихованому документі, рівні — від нього; без відбитка чи елемента — як були", async () => {
  const w = world();
  const got = await run(w);
  const stale = [{ mark: { ...got.chain[0].mark, ctx: "видима сторінка" } }];
  const asked = [];
  w.win.document.querySelector = (sel) => { asked.push(sel); return sel === got.selector ? w.button : null; };
  const fp = fingerprint(tagPath);
  const fresh = remark(w.win, { ...got, chain: stale, rel: [{ level: 2, dx: 1, dy: 2 }, { level: 3, dx: 3, dy: 4 }] }, fp);
  assert.deepEqual([fresh.chain, fresh.rel, asked], [chainOf(w.button, w.win, fp), [{ level: 0, dx: 1, dy: 2 }, { level: 1, dx: 3, dy: 4 }], [got.selector]]);
  assert.equal(remark(w.win, got, undefined), got);
  assert.equal(remark(w.win, { ...got, selector: "body > i" }, fp).chain, got.chain);
});

test("знімок «було» віддає мітки заново, «стало» — ні", async () => {
  const w = world();
  w.env.marks = (got) => ({ ...got, chain: ["fresh"] });
  assert.deepEqual((await run(w)).chain, ["fresh"]);
});

test("якоря ще нема — водій чекає до 8-ї секунди: пізні дані ще можуть його повернути", async () => {
  const w = world();
  const spec = await after(w);
  const t0 = w.time;
  const list = w.win.document.body.children;
  const button = list.pop();
  const sleep = w.env.sleep;
  w.env.sleep = async (ms) => { await sleep(ms); if (w.time - t0 > 3000 && !list.length) { list.push(button); button.text = "Order"; } };
  assert.equal((await run(w, spec)).full, "pic:Order");
  list.length = 0;
  w.env.sleep = sleep;
  const t1 = w.time;
  assert.deepEqual(await run(w, spec), { dc: "miss", code: "anchor" });
  assert.ok(w.time - t1 >= RECHECK_MS);
});

test("сторінка змінилась під час знімка — це не погляд: водій чекає тиші й знімає знову", async () => {
  const w = world();
  const capture = w.env.capture;
  let shots = 0, changed = 0;
  w.changes = () => changed;
  w.env.capture = async (box) => { shots += 1; if (shots === 2) changed = w.time; return capture(box); };
  assert.equal((await run(w)).dc, "shot");
  assert.equal(shots, 3);
});

test("після першого погляду — один раз `looked`, ще до другого; без жодного погляду — ні разу", async () => {
  const w = world();
  const said = [];
  w.env.looked = () => said.push(w.shots.length);
  await run(w);
  assert.deepEqual(said, [1]);
  w.button.text = "";
  w.win.document.body.children.length = 0;
  said.length = 0;
  assert.equal((await run(w, { ...before(w), chains: [], text: [] })).dc, "miss");
  assert.deepEqual(said, []);
});

test("`looked` — після кожного погляду, що відрізняється від попереднього: відбиток належить тому, що збережуть", async () => {
  const w = world();
  const said = [];
  let shots = 0;
  w.env.looked = () => said.push(w.shots.length);
  const capture = w.env.capture;
  w.env.capture = async (box) => { const out = await capture(box); shots += 1; return shots === 1 ? { full: `${out.full}x` } : out; };
  assert.equal((await run(w)).dc, "shot");
  assert.deepEqual([said, w.shots.length], [[1, 2], 3]);
});

test("`looked` доходить до оболонки тим самим nonce ще перед відповіддю", async () => {
  const x = talk();
  await startDriver(x.win, { ready: async () => {}, run: async (job, looked) => { looked(); return { dc: "shot", full: "p" }; } });
  await x.say({ dc: "shoot", nonce: "n", job: 1 });
  assert.deepEqual(x.sent.slice(1), [[{ dc: "looked", nonce: "n" }, "http://localhost:8766"], [{ dc: "shot", full: "p", nonce: "n" }, "http://localhost:8766"]]);
});

test("водій не дає кадру дрімати, поки йде знімок, і спиняє це після — і після збою теж", async () => {
  for (const fails of [false, true]) {
    const x = talk(), timers = new Set(), frames = [];
    x.win.requestAnimationFrame = (f) => frames.push(f);
    x.win.setInterval = (f, ms) => { timers.add(ms); return ms; };
    x.win.clearInterval = (id) => timers.delete(id);
    let during;
    await startDriver(x.win, { ready: async () => {}, run: async () => { during = [[...timers], frames.length]; if (fails) throw new Error("x"); return { dc: "shot" }; } });
    assert.equal(timers.size, 0, "до команди — нічого");
    await x.say({ dc: "shoot", nonce: "n", job: 1 });
    frames.shift()?.();
    assert.deepEqual([during, [...timers], frames.length], [[[50], 1], [], 0]);
  }
});
