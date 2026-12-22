/* Рядок про ліміт плану в композері (B3a, T5): модель, розмітка в обох місцях, проводка події `usage` у примітку. */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { setLang, t } from "../app/i18n.js";
import { limitNote } from "../app/limit-note.js";
import { composerParts } from "../app/agent-views.js";
import { newChat, applyEvent, partsFor } from "../app/agent-chat-model.js";

const NOW = new Date(2026, 11, 20, 10, 0, 0).getTime();
const at = (d, h, m = 0) => new Date(2026, 11, d, h, m, 0).getTime() / 1000;
const note = (rate, lang = "uk") => { setLang(lang); return limitNote({ rate, now: NOW, t }); };

test("лише стани, що щось міняють: `allowed` і порожнє — рядка нема; `allowed_warning` — тихий; `rejected` і `exceeded` — застереження", () => {
  for (const r of [null, undefined, {}, { status: "allowed", resetsAt: at(20, 14), type: "five_hour" }, { status: "weird", resetsAt: at(20, 14) }, "x", 5]) assert.equal(note(r), null, JSON.stringify(r));
  assert.equal(note({ status: "allowed_warning", resetsAt: at(20, 14), type: "five_hour" }).tone, "quiet");
  for (const s of ["rejected", "exceeded"]) assert.equal(note({ status: s, resetsAt: at(20, 14), type: "five_hour" }).tone, "warn");
});

test("рядок називає вікно й час: сьогодні — година, пізніше — день і місяць; uk і en", () => {
  assert.equal(note({ status: "rejected", resetsAt: at(20, 14), type: "five_hour" }).text, "Ліміт плану вичерпано · скидання о 14:00");
  assert.equal(note({ status: "allowed_warning", resetsAt: at(25, 9, 5), type: "seven_day" }).text, "Тижневий ліміт майже вичерпано · скидання 25.12");
  assert.equal(note({ status: "rejected", resetsAt: at(20, 14), type: "five_hour" }, "en").text, "Plan limit reached · resets at 14:00");
  assert.equal(note({ status: "allowed_warning", resetsAt: at(25, 9, 5), type: "seven_day" }, "en").text, "Weekly limit almost reached · resets 25.12");
  assert.equal(note({ status: "rejected", resetsAt: at(20, 16, 5), type: "five_hour" }, "en").text, "Plan limit reached · resets at 16:05", "хвилини з нулем");
  assert.equal(note({ status: "rejected", resetsAt: at(21, 9, 5), type: "five_hour" }).text, "Ліміт плану вичерпано · скидання 21.12");
});

test("час скидання в мілісекундах (> 1e11) читається як мілісекунди; в секундах — як секунди; нуль і від'ємний — без часу", () => {
  const sec = at(20, 14);
  assert.equal(note({ status: "rejected", resetsAt: sec * 1000, type: "five_hour" }).text, "Ліміт плану вичерпано · скидання о 14:00");
  assert.equal(note({ status: "rejected", resetsAt: sec, type: "five_hour" }).text, "Ліміт плану вичерпано · скидання о 14:00");
  assert.equal(note({ status: "rejected", resetsAt: 0, type: "five_hour" }).text, "Ліміт плану вичерпано");
  assert.equal(note({ status: "rejected", resetsAt: -5, type: "five_hour" }).text, "Ліміт плану вичерпано");
});

test("невідомий тип — «Ліміт плану»; без часу — без частини про скидання; минулий час скидання — рядка нема; відсотка нема ніколи", () => {
  assert.equal(note({ status: "rejected", resetsAt: at(20, 14), type: "opus_only" }).text.startsWith("Ліміт плану"), true);
  assert.equal(note({ status: "rejected", type: "five_hour" }).text, "Ліміт плану вичерпано");
  assert.equal(note({ status: "rejected", resetsAt: "soon", type: "five_hour" }).text, "Ліміт плану вичерпано");
  assert.equal(note({ status: "rejected", resetsAt: at(20, 9, 59), type: "five_hour" }), null);
  assert.equal(note({ status: "rejected", resetsAt: NOW / 1000, type: "five_hour" }), null, "сама мить скидання: ліміт уже знято");
  assert.ok(note({ status: "rejected", resetsAt: NOW / 1000 + 1, type: "five_hour" }), "за секунду до неї — ще стоїть");
  for (const r of [{ status: "allowed_warning", resetsAt: at(20, 14), type: "five_hour", utilization: 0.93 }, { status: "rejected", resetsAt: at(20, 14), type: "seven_day" }])
    for (const l of ["uk", "en"]) assert.doesNotMatch(note(r, l).text, /%|\d+\s?відсотк|percent/i);
  assert.equal(limitNote({ rate: { status: "rejected" }, now: NOW }), null, "без перекладача — нічого");
});

const NEAR = { status: "allowed_warning", resetsAt: at(20, 14), type: "five_hour" };
const parts = (o) => composerParts({ ready: true, now: NOW, ...o });
test("композер: рядок у примітці в обох місцях; тихий не тривога (`role=alert` нема), застереження про ліміт теж; збій відправки лишається тривогою", () => {
  setLang("uk");
  for (const place of ["panel", "island"]) {
    const p = parts({ place, rate: NEAR });
    assert.match(p.note, /data-tone="quiet"/);
    assert.match(p.note, /Ліміт плану майже вичерпано · скидання о 14:00/);
    assert.doesNotMatch(p.note, /role="alert"/);
  }
  assert.equal(parts({ rate: { status: "allowed", resetsAt: at(20, 14) } }).note, "", "ліміт не заважає — рядка нема");
  const both = parts({ error: "auth", rate: NEAR }).note;
  assert.match(both, /role="alert"/);
  assert.match(both, /майже вичерпано/);
});
test("композер: збій «ліміт» + вичерпаний ліміт — один рядок (з вікном і часом), а не два про те саме; збій «ліміт» без відомостей про ліміт — як було", () => {
  setLang("uk");
  const p = parts({ error: "limit", rate: { status: "rejected", resetsAt: at(20, 14), type: "five_hour" } }).note;
  assert.equal((p.match(/ds-composer__note/g) || []).length, 1);
  assert.match(p, /скидання о 14:00/);
  assert.match(p, /role="alert"/, "рядок несе свіжий збій відправки: тривога лишається");
  const only = parts({ rate: { status: "rejected", resetsAt: at(20, 14), type: "five_hour" } }).note;
  assert.doesNotMatch(only, /role="alert"/, "той самий рядок без збою відправки — не тривога");
  const quiet = parts({ error: "limit", rate: NEAR }).note;
  assert.match(quiet, /role="alert"/);
  assert.match(quiet, /майже вичерпано/, "тихий рядок не заступає збій: обидва");
  assert.equal((quiet.match(/ds-composer__note/g) || []).length, 2, "збій відправки й тихий рядок — два рядки");
  const plain = parts({ error: "limit", rate: null }).note;
  assert.match(plain, /role="alert"/);
  assert.doesNotMatch(plain, /скидання/, "без відомостей про ліміт — лише текст збою");
});
test("відправка не вимикається самим лімітом: кнопка «Відправити» така сама з рядком і без нього", () => {
  const a = parts({ rate: { status: "rejected", resetsAt: at(20, 14), type: "five_hour" }, pins: [{ id: "a", n: 1, text: "x" }] }).right;
  const b = parts({ rate: null, pins: [{ id: "a", n: 1, text: "x" }] }).right;
  assert.equal(a, b);
});

test("подія `usage` дійшла до примітки: чат зберігає `rate`, а `usage` перемальовує композер", () => {
  const chat = newChat();
  applyEvent(chat, { type: "usage", used: 1, size: 2, rate: NEAR });
  assert.deepEqual(chat.usage.rate, NEAR);
  assert.deepEqual(partsFor("usage"), ["composer"]);
  const mode = readFileSync(new URL("../app/agent-mode.js", import.meta.url), "utf8");
  assert.match(mode, /rate: st\.chat\.usage \? st\.chat\.usage\.rate : null/);
});
