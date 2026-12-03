/**
 * Охоронець «Deai без змін» (0.32.0, Task 3): `commentsPanelHTML` отримав опції для превʼю (`isOwn`, `actions`), і без них
 * його вихід мусить лишитись БАЙТ У БАЙТ таким, яким був до них. Знято ДО правки: хеші sha256 повного рядка розмітки для
 * шести сценаріїв (відкриті/попередні/закриті × dual × питання «Видалити» × редагування). Змінилась розмітка свідомо —
 * перезніми хеші разом із причиною в коміті; змінилась мовчки — тест червоний.
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";

import { commentsPanelHTML } from "../app/comments-view.js";
import { setLang } from "../app/i18n.js";

setLang("uk");
const C = (o) => ({ id: o.id, n: o.n, text: o.text || "т", author: o.author || "Автор А", ts: "13.11.2026 10:00",
  status: o.status || "open", scope: o.scope || "current", where: o.where || "here", iter: o.iter || "3",
  resolvedV: o.resolvedV ?? null, resolveReason: o.resolveReason ?? null, meta: o.meta || {}, _aud: o._aud });
const COMMENTS = [
  C({ id: "a", n: 5, text: "відкритий" }),
  C({ id: "b", n: 4, _aud: "project", meta: { assignee: "claude", sel: "цитата" } }),
  C({ id: "c", n: 3, scope: "earlier", iter: "2" }),
  C({ id: "d", n: 2, status: "resolved", resolvedV: 2, resolveReason: "Зробив" }),
  C({ id: "e", n: 1, status: "resolved", resolveReason: "resolved manually" }),
];
const base = (over = {}) => ({ snapshot: { version: "3", iteration: "3", comments: COMMENTS }, query: "", selectedId: null,
  editingId: null, delAsk: null, expanded: { earlier: true, closed: true }, filter: "all", dual: false, teamDown: null, fresh: null, down: null, ...over });
const sha = (s) => createHash("sha256").update(s).digest("hex");

const CASES = {
  "dual:false, усе розгорнуто": base(),
  "dual:true, усе розгорнуто": base({ dual: true }),
  "dual:true, фільтр project": base({ dual: true, filter: "project" }),
  "питання «Видалити» на відкритому": base({ delAsk: "a" }),
  "редагування відкритого": base({ editingId: "a" }),
  "згорнуті розділи": base({ expanded: { earlier: false, closed: false } }),
};

const GOLDEN = {
  "dual:false, усе розгорнуто": "4443ed66b5243595d50477977c36c022a73eef4116f5609e120da8c0f836af93",
  "dual:true, усе розгорнуто": "364703fba32e1cbc0b9dbd1ce03907d37e6116c08cabc8cb0945a04487a38ce6",
  "dual:true, фільтр project": "ba48cd5c75830b77a20781d2a64a16948fa1d3b2bb2d092838d54c80810c402f",
  "питання «Видалити» на відкритому": "7fe73cdc45040abc66c643414a9579d5d29c53269498217a767d7a684a9c8c36",
  "редагування відкритого": "4f58890c03ecd25eae9a4fcf2b889404dce0a247103831811339e2fff065bbf1",
  "згорнуті розділи": "94dd71341ce4aa88113b13eab8379b73b0c8e911786306aa040e01fd20327d50",
};

for (const [name, st] of Object.entries(CASES)) {
  test(`типова розмітка не змінилась: ${name}`, () => {
    assert.equal(sha(commentsPanelHTML(st)), GOLDEN[name]);
  });
}
