// flow-2g Г1 Т-Г1.6 (P2, поправка 1): панелька проходу рівняється на центр острівця, а не навпаки.
import test from "node:test";
import assert from "node:assert/strict";
import { walkAxisLeft, walkClampLeft } from "../app/flow-walk-view.js";

test("острівець зміщений ліворуч-від-середини: left у px усередині #flow-root", () => assert.equal(walkAxisLeft({ left: 600, width: 300 }, { left: 246 }), 504));
test("корінь на краю вікна: центр острівця = половина його ширини", () => assert.equal(walkAxisLeft({ left: 0, width: 1000 }, { left: 0 }), 500));
test("результат — ціле (півпікселі розмивають текст)", () => assert.equal(walkAxisLeft({ left: 10, width: 101 }, { left: 0 }), 61));

// I-1: панелька не виходить за #flow-root (overflow hidden) — при двох відкритих панелях корінь вузький
test("clamp: посередині — без змін", () => assert.equal(walkClampLeft(500, 560, 1200), 500));
test("clamp: лівий край — центр не ближче за половину ширини + відступ", () => assert.equal(walkClampLeft(100, 560, 1200), 294));
test("clamp: правий край", () => assert.equal(walkClampLeft(1150, 560, 1200), 906));
test("clamp: вузький хост (менший за панельку з відступами) — центр хоста", () => assert.equal(walkClampLeft(100, 560, 500), 250));
