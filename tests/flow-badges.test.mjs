// Т-Б16: бейджі об'єктів на полотні — чиста частина (`badgeSpecs`) і охорона контракту модуля; живу проводку (клік, позиція, шар у `kit.ports`) перевіряє tests/live/flow-badges.test.mjs.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { badgeSpecs, badgesHTML } from "../app/flow-badges.js";

const BY = { "f1:n1": { n: 2, awaiting: false }, "f1:n2": { n: 1, awaiting: true }, "f2:n1": { n: 4, awaiting: true }, "f1:": { n: 3, awaiting: false } };

test("панель відкрита: бейдж на кожному вузлі поточного флоу з `byNode`; чужий флоу й порожній вузол — ні", () => {
  const s = badgeSpecs({ byNode: BY, flowId: "f1", open: true });
  assert.deepEqual(s.map((x) => [x.node, x.n, x.awaiting]), [["n1", 2, false], ["n2", 1, true]]);
  assert.equal(s.length, Object.keys(BY).filter((k) => k.startsWith("f1:") && k !== "f1:").length, "кількість бейджів = кількість вузлів поточного флоу в byNode");
});

test("панель закрита: лише вузли, де щось чекає відповіді", () => {
  assert.deepEqual(badgeSpecs({ byNode: BY, flowId: "f1", open: false }).map((x) => x.node), ["n2"]);
  assert.deepEqual(badgeSpecs({ byNode: { "f1:a": { n: 3, awaiting: false } }, flowId: "f1", open: false }), []);
});

test("вузол, чий id починається як інший флоу, не плутається: префікс — повний `<флоу>:`", () => {
  assert.deepEqual(badgeSpecs({ byNode: { "f10:n1": { n: 1, awaiting: true } }, flowId: "f1", open: true }), []);
  assert.deepEqual(badgeSpecs({ byNode: { "f1:a:b": { n: 1, awaiting: false } }, flowId: "f1", open: true }).map((x) => x.node), ["a:b"], "двокрапка в id вузла лишається в id");
});

test("сміття на вході не кидає: нема флоу, byNode не обʼєкт, число не додатне", () => {
  assert.deepEqual(badgeSpecs({ byNode: BY, flowId: null, open: true }), []);
  assert.deepEqual(badgeSpecs({ byNode: null, flowId: "f1", open: true }), []);
  assert.deepEqual(badgeSpecs({ byNode: { "f1:a": { n: 0, awaiting: true }, "f1:b": null, "f1:c": { n: "x" } }, flowId: "f1", open: true }), []);
  assert.deepEqual(badgeSpecs({}), []);
});

test("модуль чистий на імпорті й не торкається коментатора; рядків UI у ньому — лише через t()", () => {
  const src = readFileSync(new URL("../app/flow-badges.js", import.meta.url), "utf8");
  assert.equal(/commenter|comment-layer/.test(src.replace(/\/\/.*$/gm, "")), false);
  assert.match(src, /t\("agObjAsk"/);
  assert.match(src, /t\("agObj"/);
});

test("розмітка бейджа: `data-node`, `data-flow` й підпис екрануються (вузол з файла)", () => {
  const evil = '"><img src=x onerror="window.__xss=1"><b id=pwn>';
  const html = badgesHTML([{ flow: evil, node: evil, n: 2, awaiting: true }], () => evil, (k, ...a) => `${k} ${a.join(" ")}`);
  assert.doesNotMatch(html, /<img|<b id=pwn/, "жодної живої розмітки");
  assert.match(html, /data-node="&quot;&gt;&lt;img/);
  assert.match(html, /data-flow="&quot;&gt;&lt;img/);
  assert.equal((html.match(/<button/g) ?? []).length, 1, "рівно один бейдж");
});
