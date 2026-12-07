import assert from "node:assert/strict";
import test from "node:test";
import { agentsOfferKey, agentsOfferWanted, cmpVer, entryFor, localizeEntry, parseVer, pickOffer, whatsNewPlan } from "../app/offers-model.js";

const E = (n) => ({ date: "01.01.2026", uk: { lead: `uk${n}`, groups: [{ kind: "new", items: [{ t: "a", d: "b" }] }] }, en: { lead: `en${n}`, groups: [{ kind: "new", items: [{ t: "a", d: "b" }] }] } });
const DATA = { "0.42.0": E(42), "0.43.0": E(43) };

test("parseVer / cmpVer / ключі", () => {
  assert.deepEqual(parseVer("0.42.0"), [0, 42, 0]);
  assert.equal(parseVer("0.42"), null);
  assert.equal(parseVer(undefined), null);
  assert.ok(cmpVer("0.43.0", "0.42.9") > 0);
  assert.ok(cmpVer("1.0.0", "0.99.99") > 0);
  assert.equal(cmpVer("0.42.0", "0.42.0"), 0);
  assert.equal(agentsOfferKey("studio"), "dc-agents-offer:studio");
  assert.ok(entryFor(DATA, "0.42.0"));
  assert.equal(entryFor(DATA, "0.41.0"), null);
  assert.equal(entryFor({ "0.1.0": { uk: {} } }, "0.1.0"), null, "без en — запису нема");
});

test("whatsNewPlan: оновили кнопкою, оновили вручну, свіжа установка, вже бачили", () => {
  let p = whatsNewPlan({ data: DATA, current: "0.42.0", lastUpdate: { from: "0.41.0", to: "0.42.0", at: 1 }, seenVer: null, seenWn: null });
  assert.equal(p.show, true); assert.equal(p.from, "0.41.0"); assert.deepEqual(p.entries.map((e) => e.version), ["0.42.0"]); assert.equal(p.nextSeenVer, "0.42.0");
  p = whatsNewPlan({ data: DATA, current: "0.42.0", lastUpdate: null, seenVer: "0.41.0", seenWn: null });
  assert.equal(p.show, true, "оновили вручну: збережена версія ≠ поточної");
  p = whatsNewPlan({ data: DATA, current: "0.42.0", lastUpdate: null, seenVer: null, seenWn: null });
  assert.equal(p.show, false, "свіжа установка"); assert.equal(p.nextSeenVer, "0.42.0");
  p = whatsNewPlan({ data: DATA, current: "0.42.0", lastUpdate: { from: "0.41.0", to: "0.42.0" }, seenVer: "0.42.0", seenWn: "0.42.0" });
  assert.equal(p.show, false, "уже закривали");
  p = whatsNewPlan({ data: DATA, current: "0.42.0", lastUpdate: { from: "0.41.0", to: "0.41.5" }, seenVer: "0.42.0", seenWn: null });
  assert.equal(p.show, false, "last_update чужої версії, збережена = поточна");
});

test("whatsNewPlan: діапазон, пропущені версії, порожньо, зниження", () => {
  let p = whatsNewPlan({ data: DATA, current: "0.43.0", lastUpdate: { from: "0.41.0", to: "0.43.0" }, seenWn: null });
  assert.deepEqual(p.entries.map((e) => e.version), ["0.43.0", "0.42.0"], "новіші вище");
  p = whatsNewPlan({ data: DATA, current: "0.43.0", lastUpdate: { from: "0.42.0", to: "0.43.0" }, seenWn: null });
  assert.deepEqual(p.entries.map((e) => e.version), ["0.43.0"], "from не включається");
  p = whatsNewPlan({ data: DATA, current: "0.44.0", lastUpdate: { from: "0.43.0", to: "0.44.0" }, seenWn: null });
  assert.equal(p.show, false, "у діапазоні записів нема");
  p = whatsNewPlan({ data: DATA, current: "0.42.0", lastUpdate: null, seenVer: "0.50.0", seenWn: null });
  assert.equal(p.show, false, "зниження версії");
  assert.equal(whatsNewPlan({}).show, false);
  assert.equal(whatsNewPlan({ data: null, current: "0.42.0", seenVer: "0.41.0" }).show, false);
});

test("localizeEntry: мова, запасна uk, без мутації, порожні групи відкидаються", () => {
  const e = { version: "0.42.0", ...E(42) };
  const snap = JSON.stringify(e);
  assert.equal(localizeEntry(e, "en").lead, "en42");
  assert.equal(localizeEntry(e, "de").lead, "uk42");
  assert.equal(JSON.stringify(e), snap);
  const x = localizeEntry({ uk: { lead: "l", groups: [{ kind: "new", items: [] }, { kind: "fixed", items: [{ t: "t", d: "d" }] }] }, en: {} }, "uk");
  assert.deepEqual(x.groups.map((g) => g.kind), ["fixed"]);
  assert.equal(localizeEntry(null, "uk"), null);
});

test("agentsOfferWanted: усі стани", () => {
  const A = (...s) => s.map((state, i) => ({ id: `a${i}`, name: `A${i}`, state }));
  const w = (agents, stored = null) => agentsOfferWanted(agents, { stored, current: "0.42.0" });
  assert.equal(w(A("missing")), true);
  assert.equal(w(A("stale")), true);
  assert.equal(w(A("missing", "stale")), true);
  assert.equal(w(A("missing", "unreadable", "elsewhere")), true);
  assert.equal(w([]), false, "нікого не знайдено");
  assert.equal(w(null), false);
  assert.equal(w(A("unreadable", "elsewhere")), false);
  assert.equal(w(A("ok", "missing")), false, "хтось уже підключений");
  assert.equal(w(A("old", "missing")), false);
  assert.equal(w(A("shared", "missing")), false);
  assert.equal(w(A("missing"), "0.42.0"), false, "на цій версії вже закривали");
  assert.equal(w(A("missing"), "0.41.0"), true, "на попередній версії — пропонуємо знову");
  assert.equal(agentsOfferWanted(A("missing"), {}), false, "версії нема");
});

test("пропущені версії: бачили 0.41, кнопка оновила 0.42→0.43 — записи 0.43 і 0.42", () => {
  let p = whatsNewPlan({ data: DATA, current: "0.43.0", lastUpdate: { from: "0.42.0", to: "0.43.0", at: 1 }, seenVer: "0.41.0", seenWn: null });
  assert.deepEqual(p.entries.map((e) => e.version), ["0.43.0", "0.42.0"]);
  assert.equal(p.from, "0.41.0");
  p = whatsNewPlan({ data: DATA, current: "0.43.0", lastUpdate: { from: "0.42.0", to: "0.43.0", at: 1 }, seenVer: "0.42.0", seenWn: null });
  assert.deepEqual(p.entries.map((e) => e.version), ["0.43.0"], "бачили 0.42 — лише 0.43");
  p = whatsNewPlan({ data: DATA, current: "0.43.0", lastUpdate: { from: "0.42.0", to: "0.43.0", at: 1 }, seenVer: "0.50.0", seenWn: null });
  assert.deepEqual(p.entries.map((e) => e.version), ["0.43.0"], "новіша збережена версія не розширює діапазон");
  p = whatsNewPlan({ data: DATA, current: "0.43.0", lastUpdate: { from: "0.42.0", to: "0.43.0", at: 1 }, seenVer: null, seenWn: null });
  assert.deepEqual(p.entries.map((e) => e.version), ["0.43.0"], "без збереженої версії — як було");
});

test("pickOffer: спершу «Що нового», потім «Підключити»; не поверх діалогу — чекаємо; нічого — null", () => {
  assert.equal(pickOffer({}), null);
  assert.equal(pickOffer({ blocked: true }), null, "нема що показувати — не чекаємо");
  assert.equal(pickOffer({ hasWhatsNew: true }), "whatsnew");
  assert.equal(pickOffer({ hasAgents: true }), "agents");
  assert.equal(pickOffer({ hasWhatsNew: true, hasAgents: true }), "whatsnew", "«Що нового» раніше");
  assert.equal(pickOffer({ hasWhatsNew: true, blocked: true }), "wait");
  assert.equal(pickOffer({ hasAgents: true, blocked: true }), "wait");
});
