import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

/* Тости ДС (`.ds-toasts`) не накривають острівець (0.44, нотатка a675964c): `ds.css` ставить їх на 24px від низу, а острівець
   там живе з 14px. В оболонці їх піднято так само, як `.cv-toast` (64px), з рядком чипів — на його висоту; галерея ДС
   (`ds.html`) styles.css не вантажить, тож лишається на базі. */
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "");
const rulesOf = (f) => [...strip(readFileSync(new URL(f, import.meta.url), "utf8")).matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim(), body: m[2] }));
const shell = rulesOf("../app/styles.css");

test("в оболонці .ds-toasts піднято над острівцем (як .cv-toast), крім чистого перегляду", () => {
  const r = shell.find((x) => x.sel === "html:not(.cv-clean) .ds-toasts");
  assert.ok(r, "правила підйому нема");
  assert.match(r.body, /bottom:64px/);
  const toast = shell.find((x) => x.sel === "html:not(.cv-clean) .cv-toast");
  assert.equal(r.body.match(/bottom:[^;}]+/)[0], toast.body.match(/bottom:[^;}]+/)[0], "тост ДС і .cv-toast — на одній висоті");
});

test("з рядком чипів тост ДС вище на його висоту — як .cv-toast", () => {
  const r = shell.find((x) => /\.ds-toasts$/.test(x.sel) && /:has\(/.test(x.sel));
  assert.ok(r, "правила з чипами нема");
  assert.match(r.body, /bottom:calc\(64px \+ var\(--ds-h-island-chips\)\)/);
  assert.match(r.sel, /:not\(\.cv-clean\)/);
  assert.match(r.sel, /body:not\(\.home-open\)/);
});

test("базу ds.css і галерею не чіпали", () => {
  const base = rulesOf("../app/ds.css").find((x) => x.sel === ".ds-toasts");
  assert.match(base.body, /inset:auto 0 var\(--ds-g-7\) 0/);
  const gallery = readFileSync(new URL("../app/ds.html", import.meta.url), "utf8");
  assert.doesNotMatch(gallery, /styles\.css/);
});
