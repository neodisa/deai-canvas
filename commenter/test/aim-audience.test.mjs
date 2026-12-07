/** Доводка 0.42: стартовий адресат прицілу (`_aimAud`), `host.startAudience`, курсор прицілу. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const src = readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "src", "comment-layer.js"), "utf8");
const method = (name, args) => {
  const m = src.match(new RegExp(` {4}${name}\\(${args}\\) \\{[\\s\\S]*?\\n {4}\\},`));
  assert.ok(m, `нема методу ${name}`);
  return m[0].replace(/,\s*$/, "");
};
const AUDS = [{ id: "local" }, { id: "project" }];
const mkThis = (o = {}) => Object.assign({ _live: () => true, _formAuds: () => AUDS, _hostOpts: {}, _aimAud: null, _aimCssNow: "" }, o);
const bind = (name, args, deps = "") => new Function("aimCursorCss", `${deps}return { ${method(name, args)} }.${name};`);

// _resolveAim
const resolve = bind("_resolveAim", "explicit")(null);
assert.equal(resolve.call(mkThis({ _live: () => false }), "project"), null, "не живий");
assert.equal(resolve.call(mkThis({ _formAuds: () => [] }), "project"), null, "нема аудиторій");
assert.equal(resolve.call(mkThis(), "project"), "project", "явний");
assert.equal(resolve.call(mkThis({ _hostOpts: { startAudience: () => "project" } }), "x"), "project", "нечинний явний → хост");
assert.equal(resolve.call(mkThis({ _hostOpts: { startAudience: "local" } })), "local", "рядок");
assert.equal(resolve.call(mkThis({ _hostOpts: { startAudience: () => "zzz" } })), null);
assert.equal(resolve.call(mkThis({ _hostOpts: { startAudience: () => { throw new Error("x"); } } })), null, "виняток → null");

// _defaultAud
const def = bind("_defaultAud", "auds")(null);
assert.equal(def.call({ _aimAud: "project", _hostOpts: { defaultAudience: "local" } }, AUDS), "project");
assert.equal(def.call({ _aimAud: null, _hostOpts: { defaultAudience: "project" } }, AUDS), "project");
assert.equal(def.call({ _aimAud: null, _hostOpts: {} }, AUDS), "local");

// _setAimCursor
const mkDoc = () => {
  const els = [];
  return { els, head: { appendChild: (e) => els.push(e) },
    createElement: () => ({ attrs: {}, textContent: "", setAttribute(k, v) { this.attrs[k] = v; } }) };
};
const setCur = (doc) => new Function("aimCursorCss", "document", `return { ${method("_setAimCursor", "aud")} }._setAimCursor;`)((a) => `CUR-${a}`, doc);
{
  const doc = mkDoc(); const f = setCur(doc);
  f.call(mkThis({ _live: () => false }), "local"); assert.equal(doc.els.length, 0);
  const t = mkThis(); f.call(t, "local");
  assert.equal(doc.els.length, 1); assert.equal(doc.els[0].attrs["data-cl-aim"], "");
  assert.equal(doc.els[0].textContent, "html,html *:not([data-comment-layer]){cursor:CUR-local !important}");
  f.call(t, "local"); assert.equal(doc.els.length, 1, "той самий css — без запису");
  f.call(t, null); assert.equal(doc.els[0].textContent, "");
  const calls = []; const c = mkThis({ anchors: { aim: (css) => calls.push(css) } });
  f.call(c, "project"); f.call(c, null);
  assert.deepEqual(calls, ["CUR-project", ""], "полотно — гачок anchors.aim");
  assert.equal(doc.els.length, 1);
}

// проводка (рядки джерела)
assert.match(src, /import \{ aimCursorCss \} from '\.\/aim-cursor\.js';/);
assert.match(src, /_armComment\(on, aud\) \{\n {6}this\.commentMode = on;\n {6}this\._aimAud = on \? this\._resolveAim\(aud\) : null;/);
assert.match(src, /setCommentMode\(on, aud\) \{\n {6}if \(this\._inited\) this\._armComment\(!!on, aud\);/);
assert.match(method("_aimDone", ""), /this\._aimAud = null;/);
assert.match(src, /if \(alt\) this\._aimAud = this\._resolveAim\(\);/, "⌥-клік несе адресата");
assert.match(src, /if \(alt && !this\.commentMode\) this\._setAimCursor\(/, "⌥ над ціллю — курсор");
assert.match(src, /if \(!on\) \{ this\._altHl = false; this\._setAimCursor\(null\); \}/);
assert.match(src, /if \(this\._aimStyle\) \{ this\._aimStyle\.remove\(\)/, "destroy прибирає стиль");
