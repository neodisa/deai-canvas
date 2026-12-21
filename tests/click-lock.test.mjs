// Замок повторного натискання торця й пілюлі (`app/click-lock.js`): 500 мс після дії, на подвійний клік.
import assert from "node:assert/strict";
import test from "node:test";
import { CLICK_LOCK_MS, createClickLock } from "../app/click-lock.js";

test("до першої дії замка нема; після `hold` діє рівно CLICK_LOCK_MS (500 мс), далі знімається сам", () => {
  let t = 1000;
  const l = createClickLock(CLICK_LOCK_MS, () => t);
  assert.equal(CLICK_LOCK_MS, 500);
  assert.equal(l.held(), false);
  l.hold();
  t += 499; assert.equal(l.held(), true, "другий клік подвійного натискання (200–400 мс) відсікається");
  t += 1; assert.equal(l.held(), false, "500 мс минуло");
});

test("новий `hold` подовжує замок від нового моменту", () => {
  let t = 0;
  const l = createClickLock(500, () => t);
  l.hold(); t = 400; l.hold(); t = 800;
  assert.equal(l.held(), true); t = 901; assert.equal(l.held(), false);
});
