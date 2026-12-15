/** Охоронець даних «Що нового» (`app/whats-new.json`): схема, обидві мови, запис поточної версії. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { cmpVer, parseVer } from "../app/offers-model.js";

const read = (rel) => readFileSync(new URL(rel, import.meta.url), "utf8");
const DATA = JSON.parse(read("../app/whats-new.json"));
const VERSION = JSON.parse(read("../package.json")).version;

test("whats-new.json: ключі — версії, записи мають дату, uk і en з lead і непорожніми групами", () => {
  const keys = Object.keys(DATA);
  assert.ok(keys.length >= 1);
  for (const v of keys) {
    assert.ok(parseVer(v), `ключ ${v} — не X.Y.Z`);
    const e = DATA[v];
    assert.match(e.date, /^\d{2}\.\d{2}\.\d{4}$/, `${v}: дата`);
    for (const lang of ["uk", "en"]) {
      const s = e[lang];
      assert.ok(s && typeof s.lead === "string" && s.lead.trim(), `${v}.${lang}: lead`);
      assert.ok(Array.isArray(s.groups) && s.groups.length >= 1, `${v}.${lang}: групи`);
      for (const g of s.groups) {
        assert.ok(["new", "changed", "fixed"].includes(g.kind), `${v}.${lang}: kind ${g.kind}`);
        assert.ok(Array.isArray(g.items) && g.items.length >= 1, `${v}.${lang}: порожня група ${g.kind}`);
        for (const i of g.items) assert.ok(typeof i.t === "string" && i.t.trim() && typeof i.d === "string" && i.d.trim(), `${v}.${lang}: пункт`);
      }
    }
    assert.deepEqual(e.uk.groups.map((g) => g.kind), e.en.groups.map((g) => g.kind), `${v}: групи uk і en парні`);
  }
});

test("whats-new.json: запис цієї партії (0.43.0) є", () => { assert.ok(DATA["0.43.0"], "нема запису 0.43.0"); });

test("whats-new.json: файл — від старих до нових, версії строго зростають (новий запис дописується в КІНЕЦЬ)", () => {
  const keys = Object.keys(DATA);
  for (let i = 1; i < keys.length; i++) assert.ok(cmpVer(keys[i - 1], keys[i]) < 0, `${keys[i - 1]} має стояти перед ${keys[i]}`);
});

test("whats-new.json: є запис поточної версії (до релізного бампу — запис 0.42.0)", () => {
  if (cmpVer(VERSION, "0.42.0") >= 0) assert.ok(DATA[VERSION], `нема запису для версії ${VERSION} з package.json`);
  else assert.ok(DATA["0.42.0"], "нема запису 0.42.0 (поки package.json нижчий за реліз)");
});
