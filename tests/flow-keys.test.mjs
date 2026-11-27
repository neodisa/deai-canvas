import assert from "node:assert/strict";
import test from "node:test";
import { flowKeyOf } from "../app/flow-view.js";

const ev = (o) => ({ key: "", code: "", shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, isComposing: false, ...o });

test("flowKeyOf: цифри з Shift — за code, а не за key (на інших розкладках key «!» не гарантовано)", () => {
  assert.equal(flowKeyOf(ev({ key: "!", code: "Digit1", shiftKey: true })), "fit");
  assert.equal(flowKeyOf(ev({ key: "1", code: "Digit1", shiftKey: true })), "fit", "key не важить");
  assert.equal(flowKeyOf(ev({ key: "@", code: "Digit2", shiftKey: true })), "sel");
  assert.equal(flowKeyOf(ev({ key: ")", code: "Digit0", shiftKey: true })), "reset");
  assert.equal(flowKeyOf(ev({ key: "!", code: "Digit1" })), null, "без Shift — не наша");
  assert.equal(flowKeyOf(ev({ key: "1", code: "Digit1" })), null);
});

test("flowKeyOf: N / ⇧N — латинь за key, нелатинська розкладка за code, Dvorak не краде фізичну KeyN", () => {
  assert.equal(flowKeyOf(ev({ key: "n", code: "KeyN" })), "next");
  assert.equal(flowKeyOf(ev({ key: "N", code: "KeyN", shiftKey: true })), "prev");
  assert.equal(flowKeyOf(ev({ key: "т", code: "KeyN" })), "next", "кирилиця");
  assert.equal(flowKeyOf(ev({ key: "Т", code: "KeyN", shiftKey: true })), "prev");
  assert.equal(flowKeyOf(ev({ key: "n", code: "KeyL" })), "next", "Dvorak: «n» на фізичній KeyL");
  assert.equal(flowKeyOf(ev({ key: "b", code: "KeyN" })), null, "Dvorak: фізична KeyN дає «b»");
});

test("flowKeyOf: ctrl/meta/alt/композиція глушать усе", () => {
  for (const m of ["ctrlKey", "metaKey", "altKey", "isComposing"]) {
    assert.equal(flowKeyOf(ev({ key: "n", code: "KeyN", [m]: true })), null, `${m}: N`);
    assert.equal(flowKeyOf(ev({ key: "!", code: "Digit1", shiftKey: true, [m]: true })), null, `${m}: ⇧1`);
  }
  assert.equal(flowKeyOf(ev({ key: "x", code: "KeyX" })), null);
});
