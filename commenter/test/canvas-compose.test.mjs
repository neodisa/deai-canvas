/** Охоронці Т-В5: `host.enterSends` — лише на формі полотна; `openCompose` — лише в режимі полотна. Стережемо текстом джерела. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const src = readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "src", "comment-layer.js"), "utf8");
assert.equal((src.match(/this\._enterSends\(\)/g) || []).length, 1, "Enter-надсилає — ЛИШЕ на формі полотна");
assert.match(src, /openCompose\(t\) \{[^}]*this\.anchors/, "openCompose працює лише в режимі полотна");
console.log("canvas-compose: ok");
