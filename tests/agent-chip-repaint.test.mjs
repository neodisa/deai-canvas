// Чип пачки після перезавантаження сторінки: номер і текст піна беруться зі знімка коментарів, а він приходить пізніше за пачку. Без домалювання чип лишається «…», доки щось інше не поміняє композер.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const SRC = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");
const fn = (name) => { const i = SRC.indexOf(`function ${name}(`); assert.ok(i >= 0, name); return SRC.slice(i, SRC.indexOf("\n}\n", i) + 3); };
const run = (agm) => { const painted = []; new Function("agm", "agmSchedule", "paintIslandAgent", `${fn("agmReconcile")}\nagmReconcile();`)(agm, (parts) => painted.push(parts), () => {}); return painted; };

test("новий знімок коментарів домальовує композер: чипи беруть із нього номер і текст", () => {
  let reconciled = 0;
  const agm = (way) => ({ reconcile: () => { reconciled += 1; }, way: () => way });
  assert.deepEqual(run(agm("inside")), [["composer"]]);
  assert.deepEqual(run(agm("outside")), [], "у «Зовні» композера нема");
  assert.equal(reconciled, 2);
  assert.deepEqual(run(null), []);
});
