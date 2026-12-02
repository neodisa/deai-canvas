import assert from "node:assert/strict";
import test from "node:test";

import { setLang } from "../app/i18n.js";
import {
  MAX_H, MIN_H, PRESETS, frameDevice, labelText, parseHeight, sizeText,
} from "../app/viewport.js";

setLang("uk");

test("вбудовані шаблони: десктоп авто×авто, планшет 768×1024, мобайл 375×812", () => {
  assert.deepEqual(PRESETS.map((p) => [p.id, p.w, p.h]),
    [["desktop", null, null], ["tablet", 768, 1024], ["mobile", 375, 812]]);
});

test("висота: межі 240–4000, затиск, порожнє, не число, хвіст px", () => {
  assert.equal(MIN_H, 240);
  assert.equal(MAX_H, 4000);
  assert.deepEqual(parseHeight("812"), { ok: true, h: 812, clamped: false });
  assert.deepEqual(parseHeight(" 812 px "), { ok: true, h: 812, clamped: false });
  assert.deepEqual(parseHeight("239"), { ok: true, h: 240, clamped: true });
  assert.deepEqual(parseHeight("4001"), { ok: true, h: 4000, clamped: true });
  assert.deepEqual(parseHeight(""), { ok: false, reason: "empty" });
  assert.deepEqual(parseHeight("висока"), { ok: false, reason: "nan" });
});

test("пристрій за шириною: ≤480 мобайл, ≤1024 планшет, інакше й авто — десктоп", () => {
  const got = [null, undefined, 240, 375, 480, 481, 768, 1024, 1025, 3840].map(frameDevice);
  assert.deepEqual(got, ["desktop", "desktop", "mobile", "mobile", "mobile", "tablet", "tablet", "tablet", "desktop", "desktop"]);
});

test("розмір текстом: авто, лише ширина (полотно)", () => {
  assert.equal(sizeText(375, 812, "авто"), "375 × 812");
  assert.equal(sizeText(null, null, "авто"), "авто × авто");
  assert.equal(sizeText(null, 600, "авто"), "авто × 600");
  assert.equal(sizeText(375, 812, "авто", true), "375");
  assert.equal(sizeText(null, null, "авто", true), "авто");
});

test("підпис кадру: «назва · W × H», відсоток лише коли менше 100", () => {
  const o = { name: "Мобайл", w: 375, h: 812, auto: "авто" };
  assert.equal(labelText(o), "Мобайл · 375 × 812");
  assert.equal(labelText({ ...o, pct: 49 }), "Мобайл · 375 × 812 · 49%");
  assert.equal(labelText({ ...o, pct: 100 }), "Мобайл · 375 × 812");
  assert.equal(labelText({ ...o, name: "" }), "375 × 812");
  assert.equal(labelText({ ...o, widthOnly: true }), "Мобайл · 375");
});
