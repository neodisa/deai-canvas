// flow-2g1u Т-Г1u.4: чиста частина UI панелі дій «Флоу».
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { COMPACT_BELOW, isCompact } from "../app/flow-edit-ui.js";

test("isCompact: екранна ширина вузла < 300 px — компактна панель; невідома ширина — ні", () => {
  assert.equal(COMPACT_BELOW, 300);
  assert.equal(isCompact(120), true);
  assert.equal(isCompact(299.9), true);
  assert.equal(isCompact(300), false);
  assert.equal(isCompact(null), false);
  assert.equal(isCompact(undefined), false);
});

test("flow-edit.js справді викликає isCompact у refreshPanel (вихідний гейт)", () => {
  const src = readFileSync(new URL("../app/flow-edit.js", import.meta.url), "utf8");
  assert.ok(src.includes('classList.toggle("compact", isCompact('));
  assert.ok(src.includes('import { isCompact } from "./flow-edit-ui.js";'));
});
