/**
 * Статус Claude поза смугою (12.10.2026): острівець унизу і бейдж на іконці
 * застосунку. Модуль — чисті функції; проводка в `app.js`.
 */
import assert from "node:assert/strict";
import test from "node:test";

import { applyBadge, badgeFor } from "../app/claude-status.js";

test("badgeFor: працює — крапка; чекає чи заблоковано — «1»; готово й тиша — нічого", () => {
  assert.equal(badgeFor({ state: "working" }), "dot");
  assert.equal(badgeFor({ state: "waiting" }), "one");
  assert.equal(badgeFor({ state: "blocked" }), "one");
  assert.equal(badgeFor({ state: "done" }), "none");
  assert.equal(badgeFor({ state: null }), "none");
  assert.equal(badgeFor(null), "none");
  assert.equal(badgeFor({ state: "щось-нове" }), "dot",
    "невідомий стан острівець показує як «працює» — бейдж мусить казати те саме");
});

function fakeNav() {
  const calls = [];
  return {
    calls,
    setAppBadge: (...a) => { calls.push(["set", ...a]); return Promise.resolve(); },
    clearAppBadge: () => { calls.push(["clear"]); return Promise.resolve(); },
  };
}

test("applyBadge: крапка — setAppBadge БЕЗ аргументу (0 бейдж знімає), «1» — setAppBadge(1), нічого — clearAppBadge", () => {
  const n = fakeNav();
  applyBadge(n, "dot");
  applyBadge(n, "one");
  applyBadge(n, "none");
  assert.deepEqual(n.calls, [["set"], ["set", 1], ["clear"]]);
});

test("applyBadge: без clearAppBadge «нічого» — setAppBadge(0), бо 0 за специфікацією знімає бейдж", () => {
  const calls = [];
  applyBadge({ setAppBadge: (...a) => { calls.push(["set", ...a]); return Promise.resolve(); } }, "none");
  assert.deepEqual(calls, [["set", 0]]);
});

test("applyBadge: немає API (вкладка, Firefox, Linux) чи API впав — тихо", async () => {
  assert.doesNotThrow(() => applyBadge({}, "dot"));
  assert.doesNotThrow(() => applyBadge(undefined, "dot"));
  assert.doesNotThrow(() => applyBadge({ setAppBadge() { throw new Error("sync"); } }, "one"));
  /* Справжній охоронець тут — сам `node:test`: відхилений проміс без обробника, що
     вилетів, поки тест чекає, валить ЦЕЙ тест (ревʼю 12.10.2026). Тому всі три
     шляхи й `await` до кінця тіку — «нічого» б'є найчастіше (кожен опит без удару). */
  const rejecting = { setAppBadge: () => Promise.reject(new Error("NotAllowed")),
    clearAppBadge: () => Promise.reject(new Error("NotAllowed")) };
  for (const k of ["dot", "one", "none"]) applyBadge(rejecting, k);
  await new Promise((r) => setTimeout(r, 20));
});
