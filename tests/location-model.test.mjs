import assert from "node:assert/strict";
import test from "node:test";
import { EMPTY_LOC, classifyTask, formatLocation, hasPlace, parseLocation, sameLocation } from "../app/location-model.js";

const L = (o) => ({ ...EMPTY_LOC, ...o });

test("порожній hash → порожнє місце; hasPlace false", () => {
  for (const h of ["", "#", undefined, null]) {
    assert.deepEqual(parseLocation(h), EMPTY_LOC);
  }
  assert.equal(hasPlace(EMPTY_LOC), false);
  assert.equal(formatLocation(EMPTY_LOC), "");
});

test("туди й назад: усі ключі в канонічному порядку", () => {
  const loc = L({ sp: "studio", t: "fb-01102026-7f7b6d", it: "it2", p: "holovna", st: "open", m: "f", fl: "first-run", h: "settings" });
  const hash = formatLocation(loc);
  assert.equal(hash, "#sp=studio&t=fb-01102026-7f7b6d&it=it2&p=holovna&st=open&m=f&fl=first-run&h=settings");
  assert.deepEqual(parseLocation(hash), loc);
});

test("кодування: id з `--`, пробілами, кирилицею, `&`, `=`, `#`", () => {
  const loc = L({ t: "my--task one", p: "Головна & Пошук=1#x", it: "it1" });
  const hash = formatLocation(loc);
  assert.ok(!hash.slice(1).includes(" "), "пробіл закодовано");
  assert.equal(hash.split("&").length, 3, "`&` у значенні не створив зайвого ключа");
  assert.deepEqual(parseLocation(hash), loc);
});

test("невідомі ключі, порожні значення й сміття ігноруються; останній дубль перемагає", () => {
  const loc = parseLocation("#zzz=1&t=a&=b&it=&p=x&p=y&k=gate");
  assert.deepEqual(loc, L({ t: "a", p: "y" }));
});

test("зіпсований відсоток не кидає: значення лишається як є (як у ext-shell)", () => {
  assert.equal(parseLocation("#p=%E0%A4%A").p, "%E0%A4%A");
});

test("m: лише відомі значення; st без p не пишеться; v більше не пишеться", () => {
  assert.equal(parseLocation("#m=x&v=y&h=z").m, null);
  assert.equal(parseLocation("#m=x&v=y&h=z").v, undefined);
  assert.equal(parseLocation("#m=x&v=y&h=z").h, null);
  assert.equal(formatLocation(L({ t: "a", v: "flow" })), "#t=a");
  assert.equal(formatLocation(L({ t: "a", v: "flow", m: "o" })), "#t=a&m=o", "v у адресу не потрапляє");
  assert.equal(formatLocation(L({ t: "a", st: "s1" })), "#t=a");
  assert.equal(formatLocation(L({ t: "a", m: "o" })), "#t=a&m=o");
});

test("m=f — режим «Флоу», fl — відкритий флоу; старі m=o&v=flow — теж «Флоу»; v читається лише для сумісності", () => {
  assert.equal(parseLocation("#it=it2&m=f&fl=first-run").m, "f");
  assert.equal(parseLocation("#it=it2&m=f&fl=first-run").fl, "first-run");
  const old = parseLocation("#it=it2&m=o&v=flow");
  assert.equal(old.m, "f");
  assert.equal(old.v ?? null, null, "v більше не віддається — лише перекладається в m");
  assert.equal(parseLocation("#it=it2&v=flow&m=o").m, "f", "порядок ключів не важливий");
  assert.equal(parseLocation("#it=it2&v=flow").m, null, "v=flow без m=o нічого не значить");
  assert.equal(parseLocation("#fl=a&m=f").fl, "a", "fl до m: порядок ключів не важливий");
  assert.equal(parseLocation("#v=flow&m=o").m, "f", "v до m: порядок ключів не важливий");
  assert.equal(parseLocation("#m=o&v=flow").m, "f");
  assert.equal(parseLocation("#it=it2&m=o").m, "o");
  assert.equal(parseLocation("#it=it2&m=o&fl=x").fl, null, "fl лише при m=f");
  assert.equal(parseLocation("#it=it2&fl=x").fl, null, "fl без m=f не живе");
  assert.equal(parseLocation("#m=z").m, null);
  assert.equal(formatLocation({ it: "it2", m: "f", fl: "a b" }), "#it=it2&m=f&fl=a%20b");
  assert.equal(formatLocation({ it: "it2", m: "f" }), "#it=it2&m=f", "без fl — чернетка чи перший флоу");
  assert.equal(formatLocation({ it: "it2", m: "o", fl: "x" }), "#it=it2&m=o", "fl лише в режимі «Флоу»");
  assert.equal(hasPlace(parseLocation("#m=f")), true);
});

test("sameLocation: порівнює канонічно, а не за порядком ключів у рядку", () => {
  assert.equal(sameLocation(parseLocation("#p=a&t=b"), parseLocation("#t=b&p=a")), true);
  assert.equal(sameLocation(L({ t: "a" }), L({ t: "b" })), false);
  assert.equal(sameLocation(L({ t: "a", v: "flow" }), L({ t: "a" })), true, "v не значущий");
  assert.equal(sameLocation(parseLocation("#t=a&m=o&v=flow"), parseLocation("#t=a&m=f")), true, "старе посилання = m=f");
});

test("classifyTask: поточна/без задачі → current; одна жива → switch; нема, missing чи двозначна → unknown; збій запиту → error, не unknown", () => {
  const rows = [{ id: "a" }, { id: "gone", missing: true }, { id: "dup", space: "s1" }, { id: "dup", space: "s2" }];
  assert.equal(classifyTask(L({}), "cur", rows), "current");
  assert.equal(classifyTask(L({ t: "cur" }), "cur", null), "current", "поточна не потребує запиту");
  assert.equal(classifyTask(L({ t: "a" }), "cur", rows), "switch");
  assert.equal(classifyTask(L({ t: "nope" }), "cur", rows), "unknown");
  assert.equal(classifyTask(L({ t: "gone" }), "cur", rows), "unknown");
  assert.equal(classifyTask(L({ t: "dup", sp: "s1" }), "cur", rows), "unknown", "двозначний id: sp його не розвʼязує");
  assert.equal(classifyTask(L({ t: "a" }), "cur", null), "error", "збій запиту — не «нема»");
});

test("`p=` сумісний із превʼю: той самий ключ і той самий регексп читають однаково", () => {
  const h = formatLocation(L({ t: "a", p: "holovna" }));
  assert.match(h, /(?:^#|&)p=holovna(?:&|$)/);
});

test("classifyTask: простір пропущено сервером (skipped) → error, а не unknown: за sp, або без sp коли задачі в прочитаних нема", () => {
  const rows = [{ id: "a", space: "s1" }];
  assert.equal(classifyTask(L({ t: "x", sp: "s2" }), "cur", rows, ["s2"]), "error", "sp у пропущених");
  assert.equal(classifyTask(L({ t: "x" }), "cur", rows, ["s2"]), "error", "sp нема, якийсь простір пропущено, задачі не знайдено");
  assert.equal(classifyTask(L({ t: "x", sp: "s1" }), "cur", rows, ["s2"]), "unknown", "sp прочитаний: справді нема");
  assert.equal(classifyTask(L({ t: "x" }), "cur", rows, []), "unknown", "нічого не пропущено: справді нема");
  assert.equal(classifyTask(L({ t: "a" }), "cur", rows, ["s2"]), "switch", "знайдену в прочитаному не гальмуємо");
});
