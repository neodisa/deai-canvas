/* Тост (спека компонентів, 3.1 і 4): пігулка з дією й хрестиком, жива область, годинник із паузою — чиста модель. */
import assert from "node:assert/strict";
import test from "node:test";
import { toastHTML, toastHostHTML, toastClock, TOAST_MS } from "../app/ds-toast.js";
import { textOf } from "./_ds-html.mjs";

test("тост: текст екранований, дія — кнопка, хрестик з aria-label; closeLabel обовʼязковий", () => {
  const html = toastHTML({ text: "<b>Published</b>", action: "Open", closeLabel: "Dismiss" });
  assert.match(html, /^<div class="ds-toast"><span class="ds-toast__text">&lt;b&gt;Published&lt;\/b&gt;<\/span>/);
  assert.match(html, /<button type="button" class="ds-btn ds-btn--ghost ds-btn--sm" data-ds-toast="action">/);
  assert.match(html, /aria-label="Dismiss" data-tip="Dismiss" data-ds-toast="close">/);
  assert.equal(textOf(html), "&lt;b&gt;Published&lt;/b&gt;Open");
  assert.doesNotMatch(toastHTML({ text: "Saved", closeLabel: "Dismiss" }), /data-ds-toast="action"/);
  assert.throws(() => toastHTML({ text: "Saved" }));
});

test("ведучий — постійна жива область role=status", () => {
  assert.equal(toastHostHTML({ attrs: 'id="toasts"' }), '<div class="ds-toasts" role="status" aria-live="polite" id="toasts"></div>');
});

test("годинник: живе TOAST_MS, пауза зберігає залишок, повтор паузи чи відновлення — той самий стан", () => {
  assert.equal(TOAST_MS, 4000);
  let c = toastClock(null, { type: "show", now: 1000 });
  assert.deepEqual(c, { left: 4000, since: 1000, paused: false });
  c = toastClock(c, { type: "pause", now: 2500 });
  assert.deepEqual(c, { left: 2500, since: 2500, paused: true });
  assert.equal(toastClock(c, { type: "pause", now: 9000 }), c);
  c = toastClock(c, { type: "resume", now: 7000 });
  assert.deepEqual(c, { left: 2500, since: 7000, paused: false });
  assert.equal(toastClock(c, { type: "resume", now: 8000 }), c);
  assert.deepEqual(toastClock(null, { type: "show", now: 0, ms: 100 }), { left: 100, since: 0, paused: false });
  assert.equal(toastClock({ left: 100, since: 0, paused: false }, { type: "pause", now: 500 }).left, 0, "не менше нуля");
  assert.throws(() => toastClock(c, { type: "tick", now: 1 }), RangeError);
});
