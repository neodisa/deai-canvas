import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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

import {
  NAME_MAX, NEW_ID, activeTemplateId, defaultTemplates, emptyStore, newTemplateId, parseTemplates,
  removeOwn, resetBuiltin, resolveTemplates, saveTemplate, serializeTemplates, validateDraft,
} from "../app/viewport.js";

test("порожнє, зіпсоване й чуже сховище — порожній набір (зерна нема)", () => {
  for (const raw of [null, "", "не json", "null", "[]", "42", '{"b":1,"own":"x"}']) {
    assert.deepEqual(parseTemplates(raw), emptyStore(), String(raw));
  }
});

test("розбір відкидає непридатне: чужі id (зокрема зарезервований `new`), межі, порожня назва, дублі, відсутні w/h", () => {
  const raw = JSON.stringify({
    b: { tablet: { w: 800, bogus: 1 }, foo: { w: 400 }, mobile: { w: 99999, name: "" } },
    own: [
      { id: "t1", name: "Вузький", w: 320, h: null },
      { id: "t1", name: "Дубль", w: 500, h: 500 },
      { id: "tablet", name: "Чужий id", w: 500, h: 500 },
      { id: "t2", name: "", w: 500, h: 500 },
      { id: "t3", name: "Без h", w: 500 },
      { id: "t4", name: "Завеликий", w: 5000, h: null },
      { id: "t5", name: "x".repeat(25), w: 500, h: 500 },
      { id: "new", name: "Зарезервований id", w: 500, h: 500 },
    ],
  });
  assert.deepEqual(parseTemplates(raw), {
    b: { tablet: { w: 800 } },
    own: [{ id: "t1", name: "Вузький", w: 320, h: null }],
  });
});

test("збереження: круг без втрат, у `b` лише відмінне від типового", () => {
  const store = { b: { tablet: { name: "iPad", w: 820 } }, own: [{ id: "t1", name: "Мій", w: 640, h: null }] };
  assert.equal(serializeTemplates(store), '{"b":{"tablet":{"name":"iPad","w":820}},"own":[{"id":"t1","name":"Мій","w":640,"h":null}]}');
  assert.deepEqual(parseTemplates(serializeTemplates(store)), store);
  // значення, що збігаються з типовими, у файл не потрапляють
  const noise = { b: { tablet: { name: "Планшет", w: 768, h: 1024 } }, own: [] };
  assert.equal(serializeTemplates(noise), '{"b":{},"own":[]}');
});

test("повний перелік: вбудовані з правками, потім власні; edited — відмінність від типового", () => {
  const list = resolveTemplates({ b: { tablet: { name: "iPad", w: 820 } }, own: [{ id: "t1", name: "Мій", w: 640, h: null }] });
  assert.deepEqual(list.map((f) => [f.id, f.name, f.w, f.h, f.builtin, f.edited]), [
    ["desktop", "Десктоп", null, null, true, false],
    ["tablet", "iPad", 820, 1024, true, true],
    ["mobile", "Мобайл", 375, 812, true, false],
    ["t1", "Мій", 640, null, false, false],
  ]);
  assert.deepEqual(defaultTemplates().map((f) => f.id), ["desktop", "tablet", "mobile"]);
});

test("активний шаблон — перший зі збігом розміру; власний двійник вбудованого його не краде", () => {
  const list = resolveTemplates({ b: {}, own: [{ id: "t1", name: "Двійник", w: 768, h: 1024 }] });
  assert.equal(activeTemplateId(list, 768, 1024), "tablet");
  assert.equal(activeTemplateId(list, 768, null), null);
  assert.equal(activeTemplateId(list, null, null), "desktop");
});

test("перевірка чернетки: межі, затиск, порожнє = авто, не число = помилка поля", () => {
  const ok = validateDraft({ name: "  Планшет Pro ", w: "820", h: "1180" });
  assert.deepEqual(ok, { ok: true, value: { name: "Планшет Pro", w: 820, h: 1180 }, clamped: false });
  assert.deepEqual(validateDraft({ name: "A", w: "", h: "  " }).value, { name: "A", w: null, h: null });
  const c = validateDraft({ name: "A", w: "10", h: "9999" });
  assert.deepEqual([c.value.w, c.value.h, c.clamped], [240, 4000, true]);
  assert.deepEqual(validateDraft({ name: "A", w: "abc", h: "100" }), { ok: false, errors: { w: "nan" } });
  assert.deepEqual(validateDraft({ name: "A", w: 375, h: 812 }).value, { name: "A", w: 375, h: 812 }, "числа з префілу теж проходять");
});

test("назва: порожня — помилка для власного, для вбудованого — «типова»; до 24 символів", () => {
  assert.deepEqual(validateDraft({ name: " ", w: "", h: "" }), { ok: false, errors: { name: "empty" } });
  assert.equal(validateDraft({ name: "", w: "", h: "" }, { builtin: true }).ok, true);
  assert.equal(NAME_MAX, 24);
  assert.equal(validateDraft({ name: "a".repeat(24), w: "", h: "" }).ok, true);
  assert.deepEqual(validateDraft({ name: "a".repeat(25), w: "", h: "" }), { ok: false, errors: { name: "long" } });
  assert.equal(validateDraft({ name: "😀".repeat(24), w: "", h: "" }).ok, true, "межа — у символах, не в UTF-16");
});

test("збереження шаблону: новий, вбудований (лише відмінне), власний; вхід не мутує", () => {
  const e = emptyStore();
  const a = saveTemplate(e, NEW_ID, { name: "Мій", w: 640, h: null });
  assert.equal(a.id, "t1");
  assert.deepEqual(a.store.own, [{ id: "t1", name: "Мій", w: 640, h: null }]);
  assert.deepEqual(e, emptyStore());
  const b = saveTemplate(a.store, "tablet", { name: "Планшет", w: 800, h: 1024 });
  assert.deepEqual(b.store.b, { tablet: { w: 800 } }, "назва й висота збігаються з типовими — не зберігаємо");
  const c = saveTemplate(b.store, "tablet", { name: "Планшет", w: 768, h: 1024 });
  assert.deepEqual(c.store.b, {}, "повернув типове — запис зник");
  const d = saveTemplate(c.store, "tablet", { name: "iPad", w: 768, h: 1024 });
  assert.deepEqual(d.store.b, { tablet: { name: "iPad" } });
  assert.deepEqual(saveTemplate(d.store, "tablet", { name: "", w: 768, h: 1024 }).store.b, {}, "порожня назва вбудованого = типова");
  const f = saveTemplate(a.store, "t1", { name: "Новий", w: 700, h: 900 });
  assert.deepEqual(f.store.own, [{ id: "t1", name: "Новий", w: 700, h: 900 }]);
  assert.equal(saveTemplate(a.store, "нема", { name: "x", w: 1, h: 1 }).id, null);
});

test("скинути вбудований, видалити власний, нові id не повторюють наявні", () => {
  const s = { b: { tablet: { w: 800 }, mobile: { name: "M" } }, own: [{ id: "t1", name: "a", w: null, h: null }, { id: "t5", name: "b", w: null, h: null }, { id: "custom", name: "c", w: null, h: null }] };
  assert.deepEqual(resetBuiltin(s, "tablet").b, { mobile: { name: "M" } });
  assert.deepEqual(removeOwn(s, "t1").own.map((f) => f.id), ["t5", "custom"]);
  assert.equal(newTemplateId(s), "t6");
  assert.equal(newTemplateId(emptyStore()), "t1");
});

import { CANVAS_W, activeCanvasId, canvasFollow, canvasTemplates, readActiveSize, storeHeight } from "../app/viewport.js";

const L0 = resolveTemplates(emptyStore());

test("міграція dc-viewport: ширина вбудованого бере його висоту, своя ширина лишає авто, ‘desktop’ — авто×авто", () => {
  assert.deepEqual(readActiveSize("375", null, L0), { w: 375, h: 812 });
  assert.deepEqual(readActiveSize("768", null, L0), { w: 768, h: 1024 });
  assert.deepEqual(readActiveSize("desktop", null, L0), { w: null, h: null });
  assert.deepEqual(readActiveSize(null, null, L0), { w: null, h: null });
  assert.deepEqual(readActiveSize("640", null, L0), { w: 640, h: null });
  assert.deepEqual(readActiveSize("сміття", null, L0), { w: null, h: null });
});

test("міграція бачить ВІДРЕДАГОВАНИЙ вбудований, а наявна висота (навіть порожня) мігрувати не дає", () => {
  const edited = resolveTemplates({ b: { mobile: { w: 390, h: 844 } }, own: [] });
  assert.deepEqual(readActiveSize("390", null, edited), { w: 390, h: 844 });
  assert.deepEqual(readActiveSize("375", "", L0), { w: 375, h: null }, "порожній рядок — явне «авто»");
  assert.deepEqual(readActiveSize("375", "900", L0), { w: 375, h: 900 });
  assert.deepEqual(readActiveSize("375", "50", L0), { w: 375, h: 240 }, "висота проходить той самий затиск");
  assert.deepEqual(readActiveSize("375", "x", L0), { w: 375, h: null });
  assert.equal(storeHeight(null), "");
  assert.equal(storeHeight(812), "812");
});

test("шаблони полотна: ширини, десктоп = 1280, дублі ширин зливаються (перший виграє), висоти нема", () => {
  const list = resolveTemplates({ b: {}, own: [
    { id: "t1", name: "Двійник мобайла", w: 375, h: 700 },
    { id: "t2", name: "iPhone", w: 390, h: 844 },
    { id: "t3", name: "Ширший за десктоп", w: 1280, h: null },
  ] });
  const c = canvasTemplates(list);
  assert.deepEqual(c.map((f) => [f.id, f.w, f.h]), [["desktop", CANVAS_W, null], ["tablet", 768, null], ["mobile", 375, null], ["t2", 390, null]]);
  assert.equal(canvasTemplates(resolveTemplates({ b: { desktop: { w: 1440 } }, own: [] }))[0].w, 1440);
  assert.equal(activeCanvasId(c, 1280), "desktop");
  assert.equal(activeCanvasId(c, 390), "t2");
  assert.equal(activeCanvasId(c, 999), null);
});

import { FRAME_GUTTER, LABEL_H, frameGeometry, innerInset } from "../app/viewport.js";

test("геометрія: десктоп авто×авто не «зафіксований»", () => {
  assert.deepEqual(frameGeometry({ w: null, h: null, stageW: 1000, stageH: 800 }), { fixed: false });
});

test("геометрія: точний W×H, що влазить, — без масштабу й без зсуву (центрує CSS)", () => {
  assert.deepEqual(frameGeometry({ w: 375, h: 812, stageW: 1000, stageH: 800 }),
    { fixed: true, width: 375, height: 812, scale: 1, left: null, marginBottom: 0, pct: null });
});

test("геометрія: H = авто — вся висота сцени мінус підпис; W = авто — вся ширина", () => {
  assert.equal(frameGeometry({ w: 375, h: null, stageW: 1000, stageH: 800 }).height, 800 - LABEL_H);
  const full = frameGeometry({ w: null, h: 600, stageW: 1000, stageH: 800 });
  assert.deepEqual([full.width, full.scale, full.left], [null, 1, null]);
});

test("геометрія: ширший за сцену — масштаб «вписати» з відступом по краях, розкладка стискається", () => {
  const g = frameGeometry({ w: 2000, h: null, stageW: 1000, stageH: 800 });
  assert.equal(g.scale, 0.488);                                   // (1000 − 2·12) / 2000
  assert.ok(2000 * g.scale <= 1000 - 2 * FRAME_GUTTER, "візуальна ширина не виходить за відступи");
  assert.equal(g.left, 12);
  assert.equal(g.pct, 49);
  assert.equal(g.height, Math.round((800 - LABEL_H) / 0.488), "авто-висота ділиться на масштаб, щоб заповнити сцену візуально");
  assert.equal(g.marginBottom, Math.round(g.height * g.scale) - g.height, "негативне нижнє поле збирає розкладку");
  assert.ok(Math.abs(g.height * g.scale - (800 - LABEL_H)) < 1);
});

test("геометрія: фіксована висота при масштабі; масштаб округлюється ВНИЗ (не вилазить за відступи); сцена прихована — масштабу нема", () => {
  const g = frameGeometry({ w: 1500, h: 900, stageW: 1000, stageH: 700 });
  assert.equal(g.height, 900);
  assert.equal(g.scale, 0.650);
  assert.ok(1500 * g.scale <= 976);
  const hidden = frameGeometry({ w: 2000, h: 900, stageW: 0, stageH: 0 });
  assert.deepEqual([hidden.scale, hidden.left, hidden.marginBottom, hidden.pct], [1, null, 0, null]);
});

test("відступ під острівець для коду всередині рамки ділиться на масштаб", () => {
  assert.equal(innerInset(58, 1), 58);
  assert.equal(innerInset(58, 0.5), 116);
  assert.equal(innerInset(0, 0.5), 0);
  assert.equal(innerInset(58, 0), 58, "нульовий/зламаний масштаб не ділить");
  assert.equal(innerInset(58, 1.5), 58);
});

test("збережена ширина полотна приймається, якщо збігається з шириною будь-якого шаблону (власні теж)", () => {
  const list = canvasTemplates(resolveTemplates({ b: {}, own: [{ id: "t1", name: "iPhone", w: 390, h: 844 }] }));
  const accepts = (stored) => list.some((f) => f.w === stored);
  assert.equal(accepts(390), true);
  assert.equal(accepts(375), true);
  assert.equal(accepts(391), false, "випадкове число не стає шириною полотна");
});

test("«Огляд» іде за правкою ширини: лише коли її більше не має жоден шаблон; видалення — до типової 1280", () => {
  const cl = (list) => canvasTemplates(resolveTemplates({ b: {}, own: list }));
  // спільна ширина: власний t1 768 + «Планшет» 768, Огляд на 768, t1 → 900: Огляд лишається
  const shared = cl([{ id: "t1", name: "А", w: 900, h: null }]);
  assert.equal(canvasFollow(768, 900, 768, shared), null);
  // звичайна: єдиний 768 (планшет) змінено на 900 — іде за ним
  const only = canvasTemplates(resolveTemplates({ b: { tablet: { w: 900 } }, own: [] }));
  assert.equal(canvasFollow(768, 900, 768, only), 900);
  // правка шаблону, на ширині якого Огляд не стоїть — нічого
  assert.equal(canvasFollow(375, 400, 768, only), null);
  // видалення єдиного шаблону на цій ширині (nextW = null) — типова ширина
  const gone = cl([]);
  assert.equal(canvasFollow(640, null, 640, gone), CANVAS_W);
  // видалення, коли ширину ще має інший — лишаємось
  assert.equal(canvasFollow(768, null, 768, canvasTemplates(resolveTemplates({ b: {}, own: [] }))), null);
});

/* Прихована сцена («Огляд», «Флоу») дає 0×0; `applyViewport()` на ній писав би `--cv-vph:0px` / `--cv-vps:1`. Перевірка — за текстом
   спостерігача (живий варіант потребував би зміни розміру сцени, що прихована саме тоді, коли її не видно). */
test("спостерігач розміру сцени не викликає applyViewport на прихованій сцені (0×0)", () => {
  const src = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");
  const m = src.match(/new ResizeObserver\(\(\) => \{([\s\S]*?)\}\)\.observe\(stage\);/);
  assert.ok(m, "спостерігач сцени знайдено");
  const body = m[1];
  assert.match(body, /stage\.clientWidth\s*===\s*0/, "є вихід на нульовій ширині");
  assert.ok(body.indexOf("clientWidth === 0") < body.indexOf("applyViewport()"), "вихід раніше за applyViewport");
});
