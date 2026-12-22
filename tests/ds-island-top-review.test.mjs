/* Верхня секція острівця, етап B1, після ревʼю: однаковий вміст не вставляється вдруге (I3), створення анімацій, що кидає, не лишає острівець на півдорозі (S1),
   порядок у кадрі «спершу `setIslandAgent`, потім `setIslandTop`» (S2). Підробний острівець — `_fake-island.mjs` (лічильник `puts` рахує `innerHTML` і `replaceChildren`). */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { setIslandTop } from "../app/ds-island.js";
import { fakeIsland } from "./_fake-island.mjs";

const topOf = (f) => f.island.children.find((c) => c.className === "ds-island__top");
const settled = async (f, ...runs) => { for (const r of runs) r.animations.forEach((x) => x.finish()); await Promise.all(runs.map((r) => r.done)); };

/* ---- I3 ---- */
test("той самий рядок, що й востаннє: нічого не вставляється (жодного `innerHTML`), вузол секції той самий", async () => {
  const f = fakeIsland();
  await settled(f, setIslandTop(f.island, "<input>", f.env));
  const t = topOf(f), puts = t.puts;
  assert.equal(puts, 1);
  const again = setIslandTop(f.island, "<input>", f.env);
  assert.equal(t.puts, puts, "рядок той самий — без вставки");
  assert.equal(topOf(f), t);
  await again.done;
  const next = setIslandTop(f.island, "<b>other</b>", f.env);
  assert.equal(t.puts, puts + 1, "інший рядок — вставлено");
  assert.equal(t.html, "<b>other</b>");
  await next.done;
});

test("той самий вузол уже стоїть у секції: нічого (жодного `replaceChildren`), фокус усередині вузла лишається", async () => {
  const f = fakeIsland();
  const node = { name: "composer" };
  await settled(f, setIslandTop(f.island, node, f.env));
  const t = topOf(f), puts = t.puts;
  f.doc.activeElement = node;                       // фокус у полі, що живе всередині вузла
  const again = setIslandTop(f.island, node, f.env);
  assert.equal(t.puts, puts, "вузол той самий — без `replaceChildren`");
  assert.equal(f.doc.activeElement, node, "фокус не втрачено");
  await again.done;
  const other = { name: "other" };
  await setIslandTop(f.island, other, f.env).done;
  assert.deepEqual(t.nodes, [other]);
  assert.equal(t.puts, puts + 1);
});

test("рядок, потім вузол, потім той самий рядок знову: кожна зміна вставляється, повтор — ні (памʼять «останнього рядка» скидається вузлом)", async () => {
  const f = fakeIsland();
  await settled(f, setIslandTop(f.island, "s", f.env));
  const t = topOf(f);
  const node = { name: "n" };
  await setIslandTop(f.island, node, f.env).done;
  assert.deepEqual(t.nodes, [node]);
  const p = t.puts;
  await setIslandTop(f.island, "s", f.env).done;
  assert.equal(t.puts, p + 1, "після вузла той самий рядок — це вже зміна");
  assert.equal(t.html, "s");
});

test("закрили й відкрили знову тим самим рядком: нова секція отримує вміст (памʼять не переживає знятої секції)", async () => {
  const f = fakeIsland();
  await settled(f, setIslandTop(f.island, "same", f.env));
  await settled(f, setIslandTop(f.island, null, f.env));
  assert.equal(topOf(f), undefined);
  await settled(f, setIslandTop(f.island, "same", f.env));
  assert.equal(topOf(f).html, "same");
});

test("відкрито й спокійно, той самий рядок: жодних анімацій, `done` виконано", async () => {
  const f = fakeIsland();
  await settled(f, setIslandTop(f.island, "x", f.env));
  const r = setIslandTop(f.island, "x", f.env);
  assert.deepEqual(r.animations, []);
  await r.done;
});

test("повернення фокуса в острівець після закриття — справа B2 (`B2 must do` у плані): сам `setIslandTop` фокус не повертає, а лише не відбирає його в активного елемента поза секцією", async () => {
  const f = fakeIsland();
  await settled(f, setIslandTop(f.island, "x", f.env));
  const outside = { name: "outside" }; f.doc.activeElement = outside;
  await settled(f, setIslandTop(f.island, null, f.env));
  assert.equal(f.doc.activeElement, outside);
});

/* ---- S1 ---- */
test("`animate` кидає при кожному з викликів (острівець, секція, діти): без винятку назовні, створене скасовано, кінцевий стан поставлено одразу", async () => {
  for (const mode of ["open", "close"]) {
    for (let at = 0; at < 4; at += 1) {
      const f = fakeIsland();
      let r0;
      if (mode === "close") { r0 = setIslandTop(f.island, "x", f.env); await settled(f, r0); }
      f.doc.calls = 0; f.doc.throwAt = at;
      let r;
      assert.doesNotThrow(() => { r = setIslandTop(f.island, mode === "open" ? "x" : null, f.env); }, `${mode} #${at}`);
      await r.done;
      assert.ok(f.anims().every((x) => x.playState === "idle"), `${mode} #${at}: жодної живої анімації`);
      assert.equal(r.animations.length, 0, `${mode} #${at}: список порожній`);
      if (mode === "open") { assert.equal(f.island.getAttribute("data-top"), "open"); assert.equal(topOf(f).html, "x"); }
      else { assert.equal(f.island.getAttribute("data-top"), null); assert.equal(topOf(f), undefined); }
      f.doc.throwAt = undefined;
      await settled(f, setIslandTop(f.island, mode === "open" ? null : "again", f.env));   // і далі працює
    }
  }
});

/* ---- S2 ---- */
test("порядок у кадрі описано в коді: «спершу `setIslandAgent`, потім `setIslandTop`»; `setIslandAgent` секції не торкається", () => {
  const src = readFileSync(new URL("../app/ds-island.js", import.meta.url), "utf8");
  assert.match(src, /СПОЧАТКУ `setIslandAgent`, ПОТІМ `setIslandTop`/);
  const from = src.indexOf("export function setIslandAgent(");
  const body = src.slice(from, src.indexOf("\n}\n", from));
  assert.ok(body.length > 200);
  assert.doesNotMatch(body, /data-top|ds-island__top|setIslandTop/);
});

/* ---- відкриття, що перенацілюється посеред руху (ревʼю: мутація лишалась живою) ---- */
test("відкриття посеред закриття веде від поточної вирізки й прозорості (computed), а не від малої рамки; перше відкриття — від малої", async () => {
  const f = fakeIsland();
  await settled(f, setIslandTop(f.island, "one", f.env));
  const a = setIslandTop(f.island, null, f.env);
  f.island.computed.clipPath = "inset(40px 30px 0px 30px round 18px)";
  topOf(f).computed.opacity = "0.4";
  const b = setIslandTop(f.island, "two", f.env);
  assert.notEqual(b.animations, a.animations, "інший напрямок — нові анімації");
  assert.equal(b.animations[0].frames[0].clipPath, "inset(40px 30px 0px 30px round 18px)", "від того, що видно зараз");
  assert.deepEqual(b.animations.at(-1).frames[0], { opacity: "0.4" });
  await settled(f, a, b);
  const g = fakeIsland();
  const c = setIslandTop(g.island, "one", g.env);
  assert.match(c.animations[0].frames[0].clipPath, /^inset\(100px 90px 0px 90px round 18px\)$/, "без поточної — від малої рамки");
  await settled(g, c);
});

test("помилка, що не з `animate`, не ховається: її бачить викликач (не втрачається під виглядом «анімація не вдалась»)", () => {
  const f = fakeIsland();
  const measure = f.island.getBoundingClientRect.bind(f.island);
  let calls = 0;
  f.island.getBoundingClientRect = () => { if (++calls > 1) throw new RangeError("не з animate"); return measure(); };   // перший вимір — до анімацій, другий — усередині створення
  assert.throws(() => setIslandTop(f.island, "x", f.env), /не з animate/);
});

test("збій `animate` не мовчить: причина йде в `env.reportError`, стан усе одно доведено до кінця; збій самого звіту стан не ламає", async () => {
  const f = fakeIsland();
  const reported = [];
  f.doc.throwAt = 0; f.doc.calls = 0;
  const r = setIslandTop(f.island, "x", { ...f.env, reportError: (e) => reported.push(e) });
  await r.done;
  assert.equal(reported.length, 1);
  assert.ok(reported[0] instanceof TypeError && /bad keyframes/.test(reported[0].message), "причина — справжня помилка animate");
  assert.equal(f.island.getAttribute("data-top"), "open");
  const g = fakeIsland();
  g.doc.throwAt = 0; g.doc.calls = 0;
  const q = setIslandTop(g.island, "y", { ...g.env, reportError: () => { throw new Error("звіт зламався"); } });
  await q.done;
  assert.equal(g.island.getAttribute("data-top"), "open");
});

test("рівний рядок лишає ручні зміни поля, тож стан, що живе в полях, передають вузлом, а не рядком (правило викликача; тест показує, що рядок справді не вставляється вдруге)", async () => {
  const f = fakeIsland();
  await settled(f, setIslandTop(f.island, "<input>", f.env));
  const t = topOf(f), p = t.puts;
  await setIslandTop(f.island, "<input>", f.env).done;
  assert.equal(t.puts, p);
});

/* ---- R-2: повторний виклик у тому ж напрямку (план B2 кличе `setIslandTop` на кожному кадрі) ---- */
test("відкриття, що вже йде: ще два виклики «відкрити» — ті самі анімації, той самий `done`, один таймер; вміст — найновіший", async () => {
  const f = fakeIsland();
  const a = setIslandTop(f.island, "one", f.env);
  const made = f.anims().length, timers = f.timers.length;
  const b = setIslandTop(f.island, "two", f.env);
  const c = setIslandTop(f.island, "three", f.env);
  assert.equal(f.anims().length, made, "нових анімацій нема");
  assert.equal(f.timers.length, timers, "нового запасного таймера нема");
  assert.equal(b.animations, a.animations);
  assert.equal(c.animations, a.animations);
  assert.equal(b.done, a.done);
  assert.equal(c.done, a.done);
  assert.ok(a.animations.length > 0 && a.animations.every((x) => x.playState === "running"), "рух не перезапущено й не знято");
  assert.equal(topOf(f).html, "three");
  assert.equal(f.island.getAttribute("data-top"), "open");
  await settled(f, a);
  assert.equal(f.island.getAttribute("data-top"), "open");
  assert.equal(topOf(f).html, "three");
  assert.equal(f.anims().length, made);
  assert.ok(f.anims().every((x) => x.playState !== "running"));
});

test("закриття, що вже йде: ще два виклики «закрити» — ті самі анімації, той самий `done`, фокус не міряється знову; кінець — закрито", async () => {
  const f = fakeIsland();
  await settled(f, setIslandTop(f.island, "x", f.env));
  const a = setIslandTop(f.island, null, f.env);
  const made = f.anims().length, timers = f.timers.length;
  const b = setIslandTop(f.island, null, f.env);
  const c = setIslandTop(f.island, null, f.env);
  assert.equal(f.anims().length, made);
  assert.equal(f.timers.length, timers);
  assert.equal(b.animations, a.animations);
  assert.equal(c.done, a.done);
  assert.ok(a.animations.every((x) => x.playState === "running"));
  assert.equal(f.island.getAttribute("data-top"), "closing");
  assert.equal(topOf(f).style.display, "", "секцію не ховали вдруге");
  await settled(f, a);
  assert.equal(topOf(f), undefined);
  assert.equal(f.island.getAttribute("data-top"), null);
});

test("новий вміст посеред відкриття: показано одразу, рух не рушить і закінчується правильно (рядок, потім вузол)", async () => {
  const f = fakeIsland();
  const a = setIslandTop(f.island, "<i>1</i>", f.env);
  const node = { name: "composer" };
  const b = setIslandTop(f.island, node, f.env);
  assert.deepEqual(topOf(f).childNodes, [node]);
  assert.equal(b.animations, a.animations);
  await settled(f, a);
  assert.equal(f.island.getAttribute("data-top"), "open");
  assert.deepEqual(topOf(f).childNodes, [node]);
  const calm = setIslandTop(f.island, node, f.env);
  assert.deepEqual(calm.animations, []);
});

test("зміна напрямку під час руху працює як було: відкриття → закриття → відкриття, потім ті самі повтори", async () => {
  const f = fakeIsland();
  const o = setIslandTop(f.island, "a", f.env);
  const c = setIslandTop(f.island, null, f.env);
  assert.notEqual(c.animations, o.animations);
  assert.ok(o.animations.every((x) => x.playState === "idle"), "відкриття знято");
  const c2 = setIslandTop(f.island, null, f.env);
  assert.equal(c2.animations, c.animations, "повтор закриття — ті самі");
  const o2 = setIslandTop(f.island, "b", f.env);
  assert.notEqual(o2.animations, c.animations);
  assert.ok(c.animations.every((x) => x.playState === "idle"));
  const o3 = setIslandTop(f.island, "c", f.env);
  assert.equal(o3.animations, o2.animations);
  await settled(f, o2);
  assert.equal(f.island.getAttribute("data-top"), "open");
  assert.equal(topOf(f).html, "c");
  assert.equal(f.island.children.filter((x) => x.className === "ds-island__top").length, 1);
});

test("повтор не зсуває кінцевий стан: запасний таймер першого виклику й далі ставить кінець, а запізніле `finished` нічого не ламає", async () => {
  const f = fakeIsland();
  const a = setIslandTop(f.island, "x", f.env);
  setIslandTop(f.island, "y", f.env);
  f.tick();
  await a.done;
  assert.equal(f.island.getAttribute("data-top"), "open");
  assert.equal(topOf(f).html, "y");
  assert.ok(f.anims().every((x) => x.playState === "idle"));
});

test("секція, зібрана `topHTML` (не через `setIslandTop`), про рядок не знає: той самий рядок вставляється в неї один раз, далі — ні (стан у полях передають вузлом)", async () => {
  const f = fakeIsland();
  const top = f.doc.createElement(); top.className = "ds-island__top"; f.island.prepend(top); f.island.setAttribute("data-top", "open");
  await setIslandTop(f.island, "<input>", f.env).done;
  assert.equal(top.puts, 1, "перший виклик вставив");
  await setIslandTop(f.island, "<input>", f.env).done;
  assert.equal(top.puts, 1, "другий — ні");
});

/* ---- R-11: міряємо лише тоді, коли рух справді почнеться (план B2 кличе `setIslandTop` на кожному кадрі: кожне читання розмірів чи стилю — примусова розкладка) ---- */
function metered(f) {
  const reads = { rect: 0, style: 0 };
  for (const el of [f.island, f.row, f.agent, f.tools]) { const g = el.getBoundingClientRect.bind(el); el.getBoundingClientRect = () => { reads.rect += 1; return g(); }; }
  const cs = f.doc.defaultView.getComputedStyle; f.doc.defaultView.getComputedStyle = (el) => { reads.style += 1; return cs(el); };
  return reads;
}
const reset = (r) => { r.rect = 0; r.style = 0; };
test("жодного читання розмірів чи стилю там, де руху не буде: відкрито й спокійно; повтор у тому ж напрямку (відкриття, закриття); закрити те, чого нема", async () => {
  const f = fakeIsland(), r = metered(f);
  const a = setIslandTop(f.island, "x", f.env);
  assert.ok(r.rect > 0 && r.style > 0, "початок руху міряє");
  reset(r);
  setIslandTop(f.island, "y", f.env);
  assert.deepEqual(r, { rect: 0, style: 0 }, "відкриття, що йде, і ще «відкрити»");
  await settled(f, a);
  reset(r);
  setIslandTop(f.island, "z", f.env);
  assert.deepEqual(r, { rect: 0, style: 0 }, "відкрито й спокійно");
  const c = setIslandTop(f.island, null, f.env);
  assert.ok(r.rect > 0 && r.style > 0, "початок закриття міряє");
  reset(r);
  setIslandTop(f.island, null, f.env);
  assert.deepEqual(r, { rect: 0, style: 0 }, "закриття, що йде, і ще «закрити»");
  await settled(f, c);
  reset(r);
  setIslandTop(f.island, null, f.env);
  assert.deepEqual(r, { rect: 0, style: 0 }, "закрити те, чого нема");
  const g = fakeIsland({ hidden: true }), rg = metered(g);
  setIslandTop(g.island, "x", g.env);
  assert.deepEqual(rg, { rect: 0, style: 0 }, "сховане вікно: руху нема, міряти нічого");
});

test("зміна напрямку міряє (до зняття анімацій) і веде з видимого місця", () => {
  const f = fakeIsland(), r = metered(f);
  const o = setIslandTop(f.island, "x", f.env);
  f.island.computed.clipPath = "inset(30px 20px 0px 20px round 18px)"; topOf(f).computed.opacity = "0.3";
  reset(r);
  const c = setIslandTop(f.island, null, f.env);
  assert.ok(r.rect > 0 && r.style >= 2, `міряє: ${JSON.stringify(r)}`);
  assert.deepEqual(c.animations[0].frames[0], { clipPath: "inset(30px 20px 0px 20px round 18px)" });
  assert.deepEqual(c.animations.at(-1).frames[0], { opacity: "0.3" });
  assert.ok(o.animations.every((x) => x.playState === "idle"));
});

/* ---- R-3: тінь не стрибає. `clip-path` на острівці зрізає його зовнішню тінь на весь рух; поки маска йде, тінь малює обгортка (`filter` зі стилю ДС) ---- */
const CAST = "var(--ds-e-2-cast)";
const wrapOf = (f) => f.island.parentElement;
test("тінь на час маски: `filter` обгортки ставиться з відкриттям і закриттям і знімається в кінці; власний фільтр обгортки повертається", async () => {
  const f = fakeIsland();
  wrapOf(f).style.filter = "none";
  const o = setIslandTop(f.island, "x", f.env);
  assert.equal(wrapOf(f).style.filter, CAST, "відкриття: тінь малює обгортка");
  await settled(f, o);
  assert.equal(wrapOf(f).style.filter, "none", "кінець відкриття: власний фільтр повернуто");
  const c = setIslandTop(f.island, null, f.env);
  assert.equal(wrapOf(f).style.filter, CAST, "закриття");
  await settled(f, c);
  assert.equal(wrapOf(f).style.filter, "none");
});

test("тінь: перерване відкриття→закриття лишає фільтр до кінця і повертає ВЛАСНИЙ, а не збережений проміжний; скасована ззовні анімація й запасний таймер теж знімають", async () => {
  const f = fakeIsland();
  wrapOf(f).style.filter = "grayscale(0)";
  const o = setIslandTop(f.island, "x", f.env);
  const c = setIslandTop(f.island, null, f.env);
  assert.equal(wrapOf(f).style.filter, CAST, "ще в русі");
  await settled(f, c);
  assert.equal(wrapOf(f).style.filter, "grayscale(0)");
  const g = fakeIsland();
  const r = setIslandTop(g.island, "x", g.env);
  g.anims().forEach((a) => a.cancel());
  await r.done;
  assert.equal(wrapOf(g).style.filter, "", "скасовано ззовні — кінець ставить settle");
  const h = fakeIsland();
  setIslandTop(h.island, "x", h.env);
  h.tick();
  assert.equal(wrapOf(h).style.filter, "", "запасний таймер");
});

test("тінь: повтор у тому ж напрямку фільтра не чіпає; без маски (менше руху, сховане вікно, відкрито й спокійно) фільтр не ставиться ніколи", async () => {
  const f = fakeIsland();
  const a = setIslandTop(f.island, "x", f.env);
  wrapOf(f).style.filter = CAST;
  setIslandTop(f.island, "y", f.env);
  assert.equal(wrapOf(f).style.filter, CAST);
  await settled(f, a);
  const r = fakeIsland({ move: 0 }), seen = [];
  const o = setIslandTop(r.island, "x", r.env); seen.push(wrapOf(r).style.filter); await settled(r, o);
  const c = setIslandTop(r.island, null, r.env); seen.push(wrapOf(r).style.filter); await settled(r, c);
  const h = fakeIsland({ hidden: true });
  const q = setIslandTop(h.island, "x", h.env); seen.push(wrapOf(h).style.filter); await q.done;
  const k = fakeIsland(); await settled(k, setIslandTop(k.island, "x", k.env));
  setIslandTop(k.island, "again", k.env); seen.push(wrapOf(k).style.filter);
  assert.deepEqual(seen, ["", "", "", ""]);
  const lone = fakeIsland(); lone.island.parentElement = null;
  await settled(lone, setIslandTop(lone.island, "x", lone.env));
  assert.equal(topOf(lone) !== undefined, true, "острівець без обгортки не ламається");
});
