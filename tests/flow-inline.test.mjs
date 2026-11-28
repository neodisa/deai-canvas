import assert from "node:assert/strict";
import test from "node:test";
import { normalize } from "../app/flow-inline.js";

test("normalize: trim; \\n→пробіл в однорядковому, лишається в багаторядковому; керівні символи викинуто; обрізання до maxLen (200)", () => {
  assert.equal(normalize("  а\nб  ", { maxLen: 200, multiline: false }), "а б");
  assert.equal(normalize("а\nб", { maxLen: 200, multiline: true }), "а\nб");
  assert.equal(normalize("а\u0007б\u001b", { maxLen: 200, multiline: false }), "аб");
  assert.equal(normalize("x".repeat(300), { maxLen: 200, multiline: false }).length, 200);
  assert.equal(normalize("", { maxLen: 200, multiline: false }), "");
});

test("normalize: \\r\\n — один перенос (не два пробіли); таб — пробіл; керівні символи викинуто й у багаторядковому, а \\n лишається", () => {
  assert.equal(normalize("а\r\nб", { maxLen: 200, multiline: false }), "а б");
  assert.equal(normalize("а\r\nб", { maxLen: 200, multiline: true }), "а\nб");
  assert.equal(normalize("а\tб", { maxLen: 200, multiline: false }), "а б");
  assert.equal(normalize("а\u0000\u007fб\nв", { maxLen: 200, multiline: true }), "аб\nв");
});

test("normalize: обрізання рахує кодові точки, а не одиниці UTF-16 (емодзі не рветься навпіл); значення не рядок — порожньо; maxLen типово 200", () => {
  const cut = normalize("😀".repeat(300), { maxLen: 200, multiline: false });
  assert.equal([...cut].length, 200);
  assert.ok(!/[\ud800-\udbff]$/.test(cut), "не лишилась висяча половина сурогатної пари");
  assert.equal(normalize(null, { maxLen: 200 }), "");
  assert.equal(normalize(undefined, { maxLen: 200 }), "");
  assert.equal(normalize("y".repeat(300)).length, 200, "без opts — стеля 200");
  assert.equal(normalize("abcdef", { maxLen: 3 }), "abc");
});
