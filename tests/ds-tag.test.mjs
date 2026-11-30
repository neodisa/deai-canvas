/* Бейдж, клавіша, чип (спека компонентів, 3.1): тон і розмір — модифікатори, текст екранується, `attrs` — на корінь. */
import assert from "node:assert/strict";
import test from "node:test";
import { badgeHTML, kbdHTML, chipHTML, TONES } from "../app/ds-tag.js";
import { textOf } from "./_ds-html.mjs";

test("бейдж, клавіша, чип", () => {
  for (const tone of TONES) assert.match(badgeHTML({ text: "x", tone }), tone === "neutral" ? /class="ds-badge"/ : new RegExp(`ds-badge--${tone}`));
  assert.match(badgeHTML({ text: "3", size: "sm" }), /ds-badge--sm/);
  assert.throws(() => badgeHTML({ text: "x", tone: "pink" }), RangeError);
  assert.equal(textOf(badgeHTML({ text: "<i>" })), "&lt;i&gt;");
  assert.equal(kbdHTML("<⌘>"), '<kbd class="ds-kbd">&lt;⌘&gt;</kbd>');
  const chip = chipHTML({ label: "Budgets", icon: "page", attrs: 'data-page="b"' });
  assert.match(chip, /^<button type="button" class="ds-chip" data-page="b">/);
  assert.equal(textOf(chip), "Budgets");
});
