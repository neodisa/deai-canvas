// Місце агента (`app/agent-place.js`): сховане на машині, перший раз — над острівцем, примусова панель не затирає вибір.
import assert from "node:assert/strict";
import test from "node:test";
import { PLACE_KEY, PLACES, isPlaceEvent, placeOf, readPlace, writePlace } from "../app/agent-place.js";

const store = (init = {}) => { const m = new Map(Object.entries(init)); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, map: m }; };
const broken = { getItem() { throw new Error("denied"); }, setItem() { throw new Error("quota"); } };

test("ключ і місця: один ключ на машину, два місця", () => {
  assert.equal(PLACE_KEY, "dc-agent-place");
  assert.deepEqual([...PLACES], ["island", "panel"]);
});

test("читання: збережене місце; нема, чуже значення чи недоступне сховище — `null`, не кидає", () => {
  assert.equal(readPlace(store({ [PLACE_KEY]: "panel" })), "panel");
  assert.equal(readPlace(store({ [PLACE_KEY]: "island" })), "island");
  assert.equal(readPlace(store()), null);
  for (const bad of ["", "left", "PANEL", "constructor", "__proto__"]) assert.equal(readPlace(store({ [PLACE_KEY]: bad })), null, bad);
  assert.equal(readPlace(broken), null);
  assert.equal(readPlace(null), null);
  assert.equal(readPlace(undefined), null);
});

test("запис: лише відомі місця; збій сховища — `false`, не кидає; записане читається назад", () => {
  const s = store();
  assert.equal(writePlace(s, "panel"), true);
  assert.equal(readPlace(s), "panel");
  assert.equal(writePlace(s, "left"), false);
  assert.equal(writePlace(s, undefined), false);
  assert.equal(s.map.get(PLACE_KEY), "panel", "чуже місце сховище не міняє");
  assert.equal(writePlace(broken, "island"), false);
});

test("де відкриється: перший раз — над острівцем; збережене місце береться; «Тут» не пропонується або середовище не готове — панель", () => {
  assert.equal(placeOf({ stored: null, offered: true, usable: true }), "island", "C11: перший раз над острівцем");
  assert.equal(placeOf({ stored: "island", offered: true, usable: true }), "island");
  assert.equal(placeOf({ stored: "panel", offered: true, usable: true }), "panel");
  assert.equal(placeOf({ stored: "island", offered: false, usable: true }), "panel", "Флоу, Огляд, Дім, простір без теки: лише панель (C9)");
  assert.equal(placeOf({ stored: "island", offered: true, usable: false }), "panel", "середовище не готове: його картка — в панелі");
  assert.equal(placeOf({ stored: "zzz", offered: true, usable: true }), "island", "чуже збережене — як нічого");
  assert.equal(placeOf({}), "panel");
  assert.equal(placeOf(), "panel");
});

test("примусова панель не пише в сховище: вибір «над острівцем» переживає збій середовища", () => {
  const s = store({ [PLACE_KEY]: "island" });
  assert.equal(placeOf({ stored: readPlace(s), offered: true, usable: false }), "panel");
  assert.equal(readPlace(s), "island");
  assert.equal(placeOf({ stored: readPlace(s), offered: true, usable: true }), "island");
});

test("подія `storage`: зміна цього ключа чи очищення всього; чужий ключ — ні", () => {
  assert.equal(isPlaceEvent({ key: PLACE_KEY }), true);
  assert.equal(isPlaceEvent({ key: null }), true);
  assert.equal(isPlaceEvent({ key: "dc-other" }), false);
  assert.equal(isPlaceEvent(null), false);
});
