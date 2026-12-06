/** Охоронці «живого прототипу» (0.42, `host.live`): коментар — жест (⌥-клік) або приціл на ОДИН коментар, адресат — у полі.
 *  Без `host.live` (сторінка без хоста, превʼю) нічого з цього не діє — стережемо текстом джерела, як решта охоронців тут. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const src = readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "src", "comment-layer.js"), "utf8");
const body = (from, to) => { const a = src.indexOf(from), b = src.indexOf(to, a); assert.ok(a > 0 && b > a, from); return src.slice(a, b); };

assert.match(src, /_live\(\) \{ return !!\(this\._hostOpts && this\._hostOpts\.live\); \}/, "живий режим — лише з хостом і лише з `host.live`");
const gesture = body("_gestureOk() {", "_altAim(e) {");
assert.match(gesture, /if \(!this\._live\(\)\) return false;/, "⌥ — лише живий хост");
assert.match(gesture, /if \(this\.anchors && typeof this\.anchors\.active === 'function' && !this\.anchors\.active\(\)\) return false;/, "полотно — лише на екрані");
const aim = body("_altAim(e) {", "_aimDone() {");
assert.match(aim, /e\.altKey && !this\.commentMode && this\._gestureOk\(\)\s+&& e\.target/,
  "⌥-приціл: утримано ⌥, прицілу нема, хост дозволяє");
assert.doesNotMatch(aim, /querySelector\('\.compose'\)/,
  "відкрита форма не вимикає ⌥-жест: ⌥-клік переносить форму на нову ціль (`_openCompose` сам закриває стару)");
assert.match(aim, /if \(this\.anchors\) return !!\(typeof this\.anchors\.hit === 'function' && this\.anchors\.hit\(e\.clientX, e\.clientY\)\);/,
  "⌥ всюди (власник 04.12): на полотні — кадр під курсором");
assert.match(body("_aimDone() {", "_liveAud() {"), /if \(!this\._live\(\)\) return;/, "приціл на один коментар — лише в живому хості");
assert.equal((src.match(/this\._aimDone\(\);/g) || []).length, 3, "приціл знімають: форма «Макета», форма полотна, «Кілька»");
assert.match(body("_tabFlip(e, box) {", "_paintDraft(aud) {"), /!this\._live\(\)\) return false;/, "Tab міняє адресата лише в живому хості");
assert.match(body("_paintDraft(aud) {", "_dropDraft() {"), /if \(!this\._live\(\) \|\| !this\._draftAt\) return;/, "чернетка піна — лише в живому хості");

/* Клік: ⌥ — завжди «Елемент»; без ⌥ і без прицілу — нічого (прототип живий). */
const click = body("this._clickHandler = (e) => {", "document.addEventListener('click', this._clickHandler, true);");
assert.match(click, /if \(!this\.commentMode && !alt\) return;/);
assert.match(click, /const mode = alt \? 'element' : this\._mode;/);

/* ⌥-охорона натискань — з хостом (сторінка й полотно); на полотні пише точку натискання для `_canvasClick`; знімається в destroy. */
assert.match(src, /if \(this\._hostOpts\) \{\s*this\._altGuard = /, "охорона ⌥ — лише з хостом");
assert.match(body("this._altGuard = (e) => {", "this._altOff = "), /if \(e\.type === 'pointerdown'\) this\._downAt = \{ x: e\.clientX, y: e\.clientY \};/,
  "полотно: ⌥-натискання не доходить до `_downHandler` — точку пише охорона");
const destroy = body("CommentLayer.destroy = function () {", "CommentLayer._algo");
assert.match(destroy, /window\.removeEventListener\(t, this\._altGuard, true\)/, "destroy знімає охорону ⌥");

/* Пін у точці кліку — лише живий хост; інакше кут елемента + 10, як було. */
assert.match(body("_placePins() {", "_placeCanvasPins() {"), /const a = this\._live\(\) && c\.meta && c\.meta\.anchor;/);

/* Форма закривається лише через `_closeCompose` — разом із чернеткою піна. */
for (const [name, from, to] of [["форма полотна", "_openCanvasCompose(t) {", "_addCanvasComment("], ["композер «Макета»", "_openCompose(el, sel, extra) {", "_withoutOwnClasses("]]) {
  const b = body(from, to);
  assert.ok(!/\bbox\.remove\(\)|existing\.remove\(\)/.test(b), `${name}: без голого remove() — лише _closeCompose`);
}
console.log("live-host: ok");
