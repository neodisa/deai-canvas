/** Охоронці Т-В5: `host.enterSends` — на формі полотна й (0.42, живий хост) у композері «Макета»; `openCompose` — лише в режимі полотна. Стережемо текстом джерела. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const src = readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "src", "comment-layer.js"), "utf8");
assert.equal((src.match(/this\._enterSends\(\)/g) || []).length, 2, "Enter-надсилає — на формі полотна й у композері «Макета», і ЛИШЕ з `host.enterSends`");
assert.match(src, /openCompose\(t\) \{[^}]*this\.anchors/, "openCompose працює лише в режимі полотна");

/* ⌘/Ctrl+Enter надсилає з УСІХ форм коментаря (композер «Макета» і форма полотна), навіть без `enterSends`: стереже одна й та сама перевірка
   `isCmdEnter(e)` у кожній формі, що клікає `.save`. */
const body = (from, to) => { const a = src.indexOf(from), b = src.indexOf(to, a); assert.ok(a > 0 && b > a, from); return src.slice(a, b); };
for (const [name, from, to] of [["форма полотна", "_openCanvasCompose(", "_addCanvasComment("], ["композер «Макета»", "_openCompose(el, sel, extra) {", "_withoutOwnClasses("]]) {
  assert.match(body(from, to), /isCmdEnter\(e\)[^\n]*\n?[^\n]*\.save'\)\.click\(\)/, `${name}: ⌘/Ctrl+Enter має клікати .save`);
}
assert.match(src, /const isCmdEnter = \(e\) => [^;]*metaKey \|\| e\.ctrlKey[^;]*isComposing/, "isCmdEnter: Enter із ⌘/Ctrl, не під IME");
console.log("canvas-compose: ok");
