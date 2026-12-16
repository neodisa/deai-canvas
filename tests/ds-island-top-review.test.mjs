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
test("повторне відкриття посеред руху веде від поточної вирізки (computed), а не від малої рамки; без поточної — від малої", async () => {
  const f = fakeIsland();
  const a = setIslandTop(f.island, "one", f.env);
  f.island.computed.clipPath = "inset(40px 30px 0px 30px round 18px)";
  const b = setIslandTop(f.island, "two", f.env);
  assert.equal(b.animations[0].frames[0].clipPath, "inset(40px 30px 0px 30px round 18px)", "від того, що видно зараз");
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
