/**
 * Адаптер `memo-comments` (дубль командного каналу для живих тестів): відповідь опитування, що вилетіла ДО власного запису, а повернулась ПІСЛЯ нього,
 * застаріла — кеш і підписники її не бачать. Дзеркалить захист виробничого `app/modules/supabase-comments/adapter.js` (покоління `seq`:
 * `fetchAll` бере `mine = ++seq` і відкидає відповідь, коли `mine !== seq`; `save`/`remove` роблять `seq++`).
 * Без цього «Доручити» в живому тесті `agent-sources` (6) на ~1 с знімало `meta.assignee` з кешу: лічильник `team` блимав у 0.
 * Адаптер вантажиться у `vm` зі справжніми проміс-чергами й керованим `fetch`: порядок відповідей задає тест, а не мережа.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const SRC = readFileSync(new URL("./fixtures/modules/memo-comments/adapter.js", import.meta.url), "utf8");
const tick = () => new Promise((r) => setImmediate(r));
const deferred = () => { let res; const p = new Promise((r) => { res = r; }); return { p, res }; };
const body = (rows) => ({ ok: true, json: async () => rows });

/** Адаптер з керованими `fetch` і таймером опитування: `poll()` — один тик, `gets`/`posts` — черги відповідей, що чекають тесту. */
async function boot(initial) {
  const gets = [], posts = [];
  let tickCb = null;
  const fetchStub = (_url, init) => { const d = deferred(); (init && init.method === "POST" ? posts : gets).push(d); return d.p; };
  const win = {};
  vm.runInNewContext(SRC, { window: win, fetch: fetchStub, setInterval: (f) => { tickCb = f; return 1; }, clearInterval() {}, JSON, Promise, Array, encodeURIComponent, String, Error });
  const store = win.DeaiComments.create({ endpoint: "http://memo.local", channel: "c" });
  gets.shift().res(body(initial));
  await store.ready;
  const seen = [];
  store.subscribe((rows) => seen.push(JSON.stringify(rows)));
  return { store, gets, posts, seen, poll: () => tickCb() };
}
const ROW = (assignee) => [{ id: "a", meta: assignee ? { assignee } : {} }];

test("save: застаріла відповідь опитування (вилетіла до запису, повернулась після) не відкочує кеш", async () => {
  const { store, gets, posts, seen, poll } = await boot(ROW());
  poll();
  const stale = gets.shift();                                           // GET уже в дорозі зі старим знімком
  const saving = store.save(ROW("claude"));
  posts.shift().res({ ok: true });                                      // запис прийнято РАНІШЕ за відповідь опитування
  await saving; await tick();
  stale.res(body(ROW()));
  await tick(); await tick();
  assert.equal(store.load()[0].meta.assignee, "claude", "кеш не відкотився до знімка до запису");
  assert.deepEqual(seen.filter((s) => !s.includes("assignee")), [], "підписники не бачили списку без assignee");
});

test("remove: застаріла відповідь опитування не воскрешає видалене", async () => {
  const { store, gets, posts, poll } = await boot(ROW("claude"));
  poll();
  const stale = gets.shift();
  const removing = store.remove(["a"]);
  posts.shift().res({ ok: true });
  await removing; await tick();
  stale.res(body(ROW("claude")));
  await tick(); await tick();
  assert.deepEqual(store.load(), [], "видалений коментар не повернувся зі застарілої відповіді");
});

test("опитування без власних записів між відправкою і відповіддю, як і раніше, оновлює кеш (захист не глушить живих оновлень)", async () => {
  const { store, gets, seen, poll } = await boot(ROW());
  poll();
  gets.shift().res(body(ROW("colleague")));
  await tick(); await tick();
  assert.equal(store.load()[0].meta.assignee, "colleague");
  assert.equal(seen.length, 1);
});

test("опитування, що вилетіло ПІСЛЯ запису, бачить його наслідки й оновлює кеш", async () => {
  const { store, gets, posts, poll } = await boot(ROW());
  const saving = store.save(ROW("claude"));
  posts.shift().res({ ok: true });
  await saving; await tick();
  poll();                                                               // новий GET після запису: сервер уже має зміну, ще й колега дописав
  gets.shift().res(body([{ id: "a", meta: { assignee: "claude" } }, { id: "b", meta: {} }]));
  await tick(); await tick();
  assert.deepEqual(store.load().map((c) => c.id), ["a", "b"]);
});
