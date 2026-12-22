// «Хуки» і «Скіли» в «Режимі агента» (A5, спека A3a): чиста розмітка двох частин, порядок і пошук скілів, екранування даних з машини, стани «читаю» і «збій»
// та місце частин у розділі. Проводку в `app.js` стережуть `agent-behaviour-wiring.test.mjs` і жива сюїта.
import assert from "node:assert/strict";
import test from "node:test";
import { DICT, setLang } from "../app/i18n.js";
import { esc } from "../app/esc.js";
import { buttonHTML } from "../app/ds-button.js";
import { AGENT_SECTION_PARTS, agentSectionHTML, errorText } from "../app/agent-views.js";
import { behaviourSig, hookRowsHTML, hooksPartHTML, orderedSkills, phase, skillListHTML, skillRowsHTML, skillsPartHTML, toggleSkill } from "../app/agent-behaviour-view.js";

const EVIL = '<img src=x onerror=alert(1)>"\'';
const found = {
  hooks: [
    { source: "user", event: "Stop", matcher: "", command: 'python3 "$HOME/hook.py"', canvas: true },
    { source: "project", event: "PreToolUse", matcher: "Bash", command: "echo project", canvas: false },
    { source: "local", event: "SessionStart", matcher: "", command: "echo local", canvas: false },
  ],
  plugins: [{ id: "p1@mk", events: ["Stop", "PreToolUse"] }],
  skills: [
    { name: "zeta", source: "user", desc: "Last one" },
    { name: "p1:alpha", source: "plugin:p1", desc: "Plugin skill about Figma" },
    { name: "beta", source: "user", desc: "Does BETA things" },
    { name: "alpha", source: "user", desc: "First one" },
  ],
};
const ready = (o = {}) => ({ data: { hooks: "off", skills: [], found, ...o.data }, q: "", ...o, ...(o.data ? { data: { hooks: "off", skills: [], found, ...o.data } } : {}) });
const names = (h) => [...h.matchAll(/data-agb-skill="([^"]+)"/g)].map((m) => m[1]);

test.beforeEach(() => setLang("uk"));

test("фаза: є відповідь — ready, перше читання не вдалось — failed, інакше loading; сміття не валить", () => {
  assert.equal(phase(null), "loading");
  assert.equal(phase({ data: null, failed: false }), "loading");
  assert.equal(phase({ data: null, failed: true }), "failed");
  assert.equal(phase({ data: { hooks: "off" } }), "ready");
  for (const bad of [undefined, 3, "x", [], { data: 5 }]) assert.doesNotThrow(() => phase(bad));
});

test("поки відповіді нема — заголовок «Хуки» і рядок «Читаю…», без сегмента й кнопок; частина «Скіли» порожня", () => {
  const h = hooksPartHTML(null);
  assert.match(h, /data-agb="hooks"/);
  assert.ok(h.includes(DICT.uk.agbHooks) && h.includes(DICT.uk.agbLoading));
  assert.match(h, /data-agb-state="loading"/);
  assert.doesNotMatch(h, /data-state=|class="set-row"/, "не плутається з рядком середовища: його `.set-row[data-state]` знаходять тести й налаштування");
  assert.doesNotMatch(h, /ds-seg|<button/);
  assert.equal(skillsPartHTML(null), '<section class="agb-part" data-agb="skills"></section>');
});

test("збій читання — не порожньо: «Не вдалося прочитати» і «Повторити»", () => {
  const h = hooksPartHTML({ data: null, failed: true });
  assert.match(h, /data-agb-state="failed"/);
  assert.ok(h.includes(DICT.uk.agbFailed));
  assert.match(h, /data-th="agb" data-v="retry"[^>]*><span class="ds-btn__label">Повторити</);
  assert.equal(skillsPartHTML({ data: null, failed: true }), '<section class="agb-part" data-agb="skills"></section>');
});

test("«Хуки»: нерозпізнане чи відсутнє значення читається як «Вимкнені»", () => {
  for (const hooks of [undefined, null, "", "sometimes", 5]) {
    const h = hooksPartHTML(ready({ data: { hooks } }));
    assert.match(h, /aria-checked="true"[^>]*data-value="off"/, String(hooks));
    assert.doesNotMatch(h, /set-row/);
  }
});

test("«Хуки»: сегмент «Вимкнені | Усі» в голові, типово обрано «Вимкнені», списку нема", () => {
  const h = hooksPartHTML(ready());
  assert.match(h, /<h2 class="sub">Хуки<\/h2>/);
  assert.match(h, /data-agb-seg="hooks"/);
  assert.match(h, /aria-checked="true"[^>]*data-value="off"[^>]*><span>Вимкнені</);
  assert.match(h, /aria-checked="false"[^>]*data-value="all"[^>]*><span>Усі</);
  assert.doesNotMatch(h, /set-row/);
});

test("«Усі»: що запуститься — подія, команда, звідки; «Канвас» лише в хука, що звертається до канваса, з підказкою", () => {
  const h = hooksPartHTML(ready({ data: { hooks: "all" } }));
  assert.match(h, /aria-checked="true"[^>]*data-value="all"/);
  for (const e of ["Stop", "PreToolUse", "SessionStart"]) assert.ok(h.includes(`>${e}<`), e);
  assert.ok(h.includes("Ваші налаштування") && h.includes("Цей простір") && h.includes("p1@mk") && h.includes(">Плагін<"));
  assert.equal(h.match(/>Канвас</g).length, 1);
  assert.ok(h.includes(`data-tip="${DICT.uk.agbCanvasTip}"`));
  assert.ok(h.indexOf("hook.py") < h.indexOf("echo project") && h.indexOf("echo local") < h.indexOf("p1@mk"), "хуки по порядку, плагіни нижче");
  assert.doesNotMatch(hookRowsHTML(found), /<button|<input/, "список лише для читання");
});

test("дані з машини екрануються скрізь, а сміття не валить розмітку", () => {
  const evil = { hooks: [{ source: EVIL, event: EVIL, command: EVIL, canvas: true }], plugins: [{ id: EVIL, events: [EVIL, 5, null] }], skills: [{ name: "a", source: "plugin:" + EVIL, desc: EVIL }, { name: EVIL, source: "user", desc: "x" }] };
  const all = ready({ data: { hooks: "all", skills: [], found: evil } });
  for (const h of [hooksPartHTML(all), skillsPartHTML(all)]) assert.doesNotMatch(h, /<img/i);
  for (const source of ["constructor", "__proto__", "toString", 5, null]) {                     // джерело — з диска: ключ словника не береться з прототипа
    const f = { hooks: [{ source, event: "Stop", command: "x", canvas: false }], plugins: [], skills: [] };
    assert.doesNotThrow(() => hooksPartHTML(ready({ data: { hooks: "all", found: f } })), String(source));
    assert.ok(hooksPartHTML(ready({ data: { hooks: "all", found: f } })).includes(DICT.uk.agbSrcSpace), String(source));
  }
  const junk = { hooks: [null, 3, "x", { event: 4 }], plugins: [null, { id: 7, events: "no" }], skills: [null, 5, { name: 3 }, { source: "user" }] };
  for (const f of [junk, null, 7, { hooks: "x", plugins: {}, skills: "y" }]) {
    const b = ready({ data: { hooks: "all", skills: ["zz", 3], found: f } });
    assert.doesNotThrow(() => { hooksPartHTML(b); skillsPartHTML(b); });
  }
  assert.doesNotThrow(() => hookRowsHTML(undefined));
});

test("«Скіли»: заголовок із числом увімкнених, поле пошуку в голові, по рядку на скіл", () => {
  const h = skillsPartHTML(ready({ data: { skills: ["beta", "p1:alpha"] } }));
  assert.match(h, /<h2 class="sub">Скіли <span class="ds-badge ds-badge--accent ds-badge--sm">2<\/span><\/h2>/);
  assert.match(h, /class="ds-field"[\s\S]*id="agb-q" data-agb-q/);
  assert.match(h, /aria-label="Пошук скілів"/);
  assert.equal(names(h).length, 4);
  assert.doesNotMatch(skillsPartHTML(ready()), /ds-badge/, "нічого не ввімкнено — числа нема");
});

test("увімкнені — нагорі, далі ваші перед плагінами, далі за назвою", () => {
  assert.deepEqual(orderedSkills(found.skills, []).map((s) => s.name), ["alpha", "beta", "zeta", "p1:alpha"]);
  assert.deepEqual(orderedSkills(found.skills, ["zeta", "p1:alpha"]).map((s) => s.name), ["zeta", "p1:alpha", "alpha", "beta"]);
  const before = JSON.stringify(found.skills);
  orderedSkills(found.skills, ["zeta"]);
  assert.equal(JSON.stringify(found.skills), before, "вхід не змінюється");
});

test("пошук — за назвою й описом, без регістру, з обрізаними пробілами", () => {
  assert.deepEqual(orderedSkills(found.skills, [], " BETA ").map((s) => s.name), ["beta"]);
  assert.deepEqual(orderedSkills(found.skills, [], "figma").map((s) => s.name), ["p1:alpha"]);
  assert.deepEqual(orderedSkills([{ name: "Zeta-Skill", source: "user", desc: "" }], [], "zeta").map((s) => s.name), ["Zeta-Skill"], "назва теж без регістру");
  assert.deepEqual(orderedSkills(found.skills, [], "nothing like this"), []);
  assert.equal(orderedSkills(found.skills, [], "   ").length, 4);
  const none = skillListHTML(ready({ q: "nothing like this" }));
  assert.match(none, /<div class="set-rows"><div class="agb-state" data-agb-state="empty"><span class="agb-state-t">Нічого не знайдено<\/span><\/div><\/div>/, "нічого не знайдено — один рядок словами канваса, а не тиша");
  assert.doesNotMatch(none, /role="status"/, "сам рядок не оголошується: розмітка, що приходить разом з ролью, мовчить у VoiceOver");
});

test("порожній список каже про це: «Усі» без хуків і плагінів, нічого не встановлено, пошук без збігу; «Вимкнені» мовчить; слова вже є в словнику", () => {
  const empty = { hooks: [], plugins: [], skills: [] };
  const hooks = hooksPartHTML(ready({ data: { hooks: "all", found: empty } }));
  assert.match(hooks, /data-agb-state="empty"[^>]*><span class="agb-state-t">Нічого не знайдено<\/span>/);
  assert.doesNotMatch(hooks, /role="status"|aria-live/, "стан без пошуку не оголошується");
  assert.doesNotMatch(hooksPartHTML(ready({ data: { hooks: "off", found: empty } })), /agb-state|set-rows|set-row/, "«Вимкнені» — без жодного рядка");
  assert.doesNotMatch(hooksPartHTML(ready({ data: { hooks: "all" } })), /data-agb-state="empty"/, "є що показати — стану «порожньо» нема");
  const skills = skillsPartHTML(ready({ data: { found: empty } }));
  assert.match(skills, /<div id="agb-skills"><div class="set-rows"><div class="agb-state" data-agb-state="empty"><span class="agb-state-t">Нічого не знайдено<\/span>/);
  assert.doesNotMatch(skills, /data-agb-skill=/);
  const part = skillsPartHTML(ready({ q: "zzz" }));
  assert.match(part, /<span id="agb-live" class="agb-live" aria-live="polite"><\/span>/, "одна стала прихована область оголошень у частині «Скіли»");
  assert.ok(part.indexOf('id="agb-live"') < part.indexOf('id="agb-skills"') || part.indexOf('id="agb-live"') > part.indexOf('</div></section>') - 400, "область поза списком");
  assert.doesNotMatch(part.slice(part.indexOf('id="agb-skills"')), /id="agb-live"|aria-live/, "область не всередині `#agb-skills`: її не замінює перемальовка списку");
  assert.doesNotMatch(skillListHTML(ready()), /data-agb-state/, "є скіли — стану нема");
  assert.equal(DICT.uk.filterNone, "Нічого не знайдено");
  assert.equal(Object.keys(DICT.uk).filter((k) => k.startsWith("agb")).length, 16, "нових рядків нема");
  setLang("en");
  assert.ok(skillsPartHTML(ready({ data: { found: empty } })).includes(">Nothing found<"));
  assert.ok(hooksPartHTML(ready({ data: { hooks: "all", found: empty } })).includes(">Nothing found<"));
});

test("позначка «Канвас» доступна з клавіатури і зчитувачу: tabindex, role=note, aria-label із підказкою (обидві мови)", () => {
  for (const lang of ["uk", "en"]) {
    setLang(lang);
    const h = hooksPartHTML(ready({ data: { hooks: "all" } }));
    const d = DICT[lang];
    assert.ok(h.includes(`<span data-tip="${d.agbCanvasTip}" tabindex="0" role="note" aria-label="${d.agbCanvas}. ${d.agbCanvasTip}">`), lang);
    assert.equal(h.match(/role="note"/g).length, 1, "лише в хука, що звертається до канваса");
  }
});

test("підказка називає задачу агента (uk)", () => {
  assert.equal(DICT.uk.agbCanvasTip, "Хук звертається до канваса. Канвас упізнає свого агента й застосує виклик до його задачі.");
});

test("лапки й апострофи з диска не виривають значення з атрибута: імʼя, опис, подія, команда, id плагіна", () => {
  const nasty = ['x" onmouseover="y', "a'b"];
  const attrsOnly = (h) => h.replace(/"[^"]*"/g, '""');
  for (const v of nasty) {
    const f = { hooks: [{ source: "user", event: v, command: v, canvas: true }], plugins: [{ id: v, events: [v] }], skills: [{ name: v, source: "user", desc: v }] };
    const b = ready({ data: { hooks: "all", skills: [v], found: f } });
    const skills = skillsPartHTML(b);
    assert.ok(skills.includes(`data-agb-skill="${esc(v)}"`) && skills.includes(`aria-label="${esc(v)}"`), `${v}: екрановане значення стоїть у атрибутах дослівно`);
    for (const h of [skills, hooksPartHTML(b)]) {
      assert.doesNotMatch(attrsOnly(h), /<[^>]*\sonmouseover\s*=/, `${v}: у жодному тегу поза значеннями атрибутів обробника нема`);
      assert.doesNotMatch(h, /onmouseover="y/, v);
    }
  }
});

test("прапорець: кнопка `role=checkbox` у кнопці-іконці DS із позначкою `.chk`; стан у `aria-checked`", () => {
  const h = skillRowsHTML(ready({ data: { skills: ["beta"] } }));
  assert.match(h, /role="checkbox" aria-checked="true" aria-label="beta" data-th="agb" data-v="skill" data-agb-skill="beta"/);
  assert.match(h, /aria-checked="false" aria-label="alpha"/);
  assert.equal(h.match(/class="chk chk--on"/g).length, 1);
  const ds = /class="([^"]+)"/.exec(buttonHTML({ label: "x", icon: "check", iconOnly: true, kind: "ghost", size: "sm" }))[1];
  assert.ok(h.includes(`class="${ds}"`), "ті самі класи, що в `buttonHTML` (ghost, іконка, sm)");
  assert.match(h, /<svg[^>]*>|<use /);
});

test("джерело скіла: «Ваш» чи «Плагін …»", () => {
  const h = skillRowsHTML(ready());
  assert.ok(h.includes(">Ваш<") && h.includes(">Плагін p1<"));
  setLang("en");
  const e = skillRowsHTML(ready());
  assert.ok(e.includes(">Yours<") && e.includes(">Plugin p1<"));
});

test("клік по скілу: є — прибрати, нема — дописати; вхід не мутує", () => {
  const on = ["a"];
  assert.deepEqual(toggleSkill(on, "b"), ["a", "b"]);
  assert.deepEqual(toggleSkill(on, "a"), []);
  assert.deepEqual(on, ["a"]);
  assert.deepEqual(toggleSkill(undefined, "a"), ["a"]);
});

test("підпис змін: те саме — той самий підпис (без перемальовки), інше — інший", () => {
  const a = ready({ data: { skills: ["a"] } });
  assert.equal(behaviourSig(a), behaviourSig(ready({ data: { skills: ["a"] } })));
  assert.notEqual(behaviourSig(a), behaviourSig(ready({ data: { skills: [] } })));
  assert.notEqual(behaviourSig(a), behaviourSig(ready({ data: { hooks: "all", skills: ["a"] } })));
  assert.notEqual(behaviourSig(null), behaviourSig({ data: null, failed: true }));
  assert.notEqual(behaviourSig(a), behaviourSig(null));
  assert.equal(behaviourSig(ready({ q: "x" })), behaviourSig(ready({ q: "y" })), "пошук підпису не міняє: він перемальовує лише список");
  const other = { ...found, skills: found.skills.slice(1) };
  assert.notEqual(behaviourSig(ready()), behaviourSig(ready({ data: { found: other } })), "знайдене теж міняє підпис: скіл зник чи зʼявився");
});

test("розділ: рядок середовища, потім «Хуки», потім «Скіли»; частини додані до списку розділу", () => {
  assert.equal(AGENT_SECTION_PARTS.length, 3);
  const h = agentSectionHTML({ runtime: { state: "ready", ready: true, claude: { found: true }, auth: { state: "logged-in" } }, behaviour: ready() });
  assert.ok(h.indexOf('data-state="ready"') < h.indexOf('data-agb="hooks"') && h.indexOf('data-agb="hooks"') < h.indexOf('data-agb="skills"'));
  assert.doesNotThrow(() => agentSectionHTML({ runtime: null }));
});

test("англійська: заголовки, сегмент і стани з англійського словника", () => {
  setLang("en");
  const h = hooksPartHTML(ready());
  assert.ok(h.includes("Hooks") && h.includes(">Off<") && h.includes(">All<"));
  assert.ok(hooksPartHTML(null).includes(DICT.en.agbLoading));
  assert.ok(skillsPartHTML(ready()).includes("Skills") && skillsPartHTML(ready()).includes('aria-label="Search skills"'));
});

test("відмови запису — короткий людський текст, а не сирий код; `not-found` лишається текстом A4 (його перечитують, а не показують)", () => {
  assert.equal(errorText("bad-hooks"), DICT.uk.agbSaveFailed);
  assert.equal(errorText("bad-skill"), DICT.uk.agbSaveFailed);
  assert.equal(errorText("skills-full"), DICT.uk.agbSkillsFull);
  assert.notEqual(errorText("skills-full"), DICT.uk.agmErrGeneric);
  assert.equal(errorText("not-found"), DICT.uk.agmErrNoChat);
  setLang("en");
  assert.equal(errorText("skills-full"), DICT.en.agbSkillsFull);
});

test("кожен ключ є в обох мовах; підписи не порожні", () => {
  const keys = Object.keys(DICT.uk).filter((k) => k.startsWith("agb"));
  assert.equal(keys.length, 16);
  for (const k of keys) { assert.ok(k in DICT.en, k); assert.notEqual(DICT.uk[k], DICT.en[k], `${k}: переклад відрізняється`); }
});
