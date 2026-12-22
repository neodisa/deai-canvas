/* Бульбашка ДС, етап B1: зелена крапка «у роботі» (`live`) і галочка «зроблено» замість номера (`check`) — для рядків агента в панелі. */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { bubbleHTML } from "../app/ds-bubble.js";
import { CASES } from "../app/ds-gallery.js";
import { textOf } from "./_ds-html.mjs";

const CSS = readFileSync(new URL("../app/ds.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

test("`live`: модифікатор на корені, номер лишається, крапку малює CSS (`::after`) — розмітка без зайвих вузлів", () => {
  assert.equal(bubbleHTML({ n: 2, tone: "ink", live: true }), '<span class="ds-bubble ds-bubble--ink ds-bubble--live"><span class="ds-bubble__n">2</span></span>');
  assert.equal(bubbleHTML({ n: 2, tone: "ink" }), '<span class="ds-bubble ds-bubble--ink"><span class="ds-bubble__n">2</span></span>', "без live — як було");
});

test("`check`: замість номера — галочка 12 px; номер усе одно перевіряється (ціле ≥ 1); текстового вмісту нема", () => {
  const html = bubbleHTML({ n: 2, tone: "done", check: true });
  assert.match(html, /^<span class="ds-bubble ds-bubble--done"><span class="ds-bubble__check"><svg class="ico" width="12" height="12"[^>]*><use href="#i-check"\/><\/svg><\/span><\/span>$/);
  assert.equal(textOf(html), "");
  assert.throws(() => bubbleHTML({ n: 0, tone: "done", check: true }), /number/);
  assert.throws(() => bubbleHTML({ n: 1, agent: true, check: true }), /agent shape/);
});

test("CSS: крапка — токен `--ds-ok` на кільці паперу пінів, у куті; галочка успадковує колір бульбашки", () => {
  const r = CSS.match(/\.ds-bubble--live::after\{([^}]*)\}/)[1];
  assert.match(r, /background:var\(--ds-ok\)/);
  assert.match(r, /box-shadow:0 0 0 var\(--_halo\) var\(--ds-pin-paper\)/);
  assert.match(r, /position:absolute;top:var\(--_off\);right:var\(--_off\)/);
  assert.match(CSS, /\.ds-bubble--live\{--_dot:6px;--_off:-2px\}/);
  assert.match(CSS, /\.ds-bubble__check\{position:relative;display:inline-flex\}/);
});

test("вітрина: у роботі — чорнило із зеленою крапкою; зроблено — приглушена з галочкою", () => {
  assert.match(CASES.find((c) => c.component === "bubble" && c.variant === "live").html, /ds-bubble--ink ds-bubble--live/);
  assert.match(CASES.find((c) => c.component === "bubble" && c.variant === "check").html, /ds-bubble--done[^"]*"><span class="ds-bubble__check">/);
});
