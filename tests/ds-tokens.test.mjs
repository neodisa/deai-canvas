/* Охоронці `app/tokens.css` (Visual v2, крок 0): простір імен, шкали, звʼязок із кольорами просторів, контраст
   генератора на 6 просторах × 3 рівнях контрасту, гамут, шрифт, reduced motion. Обчислення — `tests/_ds-eval.mjs`. */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { dsTheme, contrast, calcNumber, declarations, stripComments, stripMedia } from "./_ds-eval.mjs";

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "app");
const TOKENS = readFileSync(path.join(APP, "tokens.css"), "utf8");
const STYLES = readFileSync(path.join(APP, "styles.css"), "utf8");
const SPACES = [1, 2, 3, 4, 5, 6];
const LEVELS = [0, 0.5, 1];

test("обчислювач: calc рахує дужки, пріоритет і унарний мінус", () => {
  assert.equal(calcNumber("calc(.162 - .02*.5)"), 0.152);
  assert.equal(calcNumber("calc((1 + 2)*3)"), 9);
  assert.equal(calcNumber("calc(.05*1.4 + .02)").toFixed(3), "0.090");
  assert.equal(calcNumber("-calc(2/4)"), -0.5);
  assert.equal(calcNumber("calc(1 * -2)"), -2);
  assert.throws(() => calcNumber("calc(1 +)"));
});

test("обчислювач: бінарні + і − у calc() лише з пробілами з обох боків — як у CSS (інакше браузер відкине значення)", () => {
  for (const bad of ["calc(.162-.02*.5)", "calc(.162 -.02*.5)", "calc(.162- .02*.5)", "calc(1+2)", "calc(1 -(2))"]) {
    assert.throws(() => calcNumber(bad), undefined, bad);
  }
});

test("простір імен: tokens.css оголошує лише `--ds-*` і нічого не фарбує сам — і всередині `@media` теж", () => {
  const css = stripComments(TOKENS);
  /* at-правила — рівно ці два: нове (`@import`, `@supports`, ще одне `@media`) обчислювач не бачить або бачить
     криво (stripMedia знає лише один рівень вкладення), тож спершу навчіть його, потім додайте сюди */
  const atRules = [...css.matchAll(/@[\w-]+[^{;]*/g)].map((m) => m[0].trim().replace(/\s+/g, " "));
  assert.deepEqual(atRules, ["@font-face", "@media (prefers-reduced-motion:reduce)"]);
  /* заголовок `@media` розгортаємо, а не вирізаємо блок: оголошення всередині теж мусять бути `--ds-*` */
  const clean = css.replace(/@font-face\s*\{[^}]*\}/g, "").replace(/@media[^{]*\{/g, "");
  const decls = [...clean.matchAll(/([^{}]+)\{([^{}]*)\}/g)].flatMap((m) =>
    m[2].split(";").map((d) => d.trim()).filter(Boolean).map((d) => d.split(":")[0].trim()));
  assert.ok(decls.length > 80, `знайдено лише ${decls.length} оголошень — парсер сліпий`);
  const foreign = decls.filter((p) => !p.startsWith("--ds-"));
  assert.deepEqual(foreign, [], "у tokens.css лише власні властивості `--ds-*` (без color-scheme, font, background…)");
});

test("простір імен: styles.css не оголошує `--ds-*` (лише читає)", () => {
  const own = [...stripComments(STYLES).matchAll(/(?<![\w-])(--ds-[\w-]+)\s*:/g)].map((m) => m[1]);
  assert.deepEqual(own, []);
});

test("шкали — ті, що в спеці (зміна шкали — рішення, а не дрейф)", () => {
  const root = declarations(stripMedia(stripComments(TOKENS)), [":root"]);
  const want = {
    "--ds-fs-1": "11px", "--ds-fs-2": "12px", "--ds-fs-3": "13px", "--ds-fs-4": "15px", "--ds-fs-5": "20px",
    "--ds-fw-1": "400", "--ds-fw-2": "500", "--ds-fw-3": "600",
    "--ds-r-1": "4px", "--ds-r-2": "6px", "--ds-r-3": "10px", "--ds-r-full": "999px",
    "--ds-h-1": "24px", "--ds-h-2": "28px", "--ds-h-3": "32px", "--ds-h-4": "36px",
    "--ds-h-tabs": "40px", "--ds-h-head": "52px", "--ds-h-island": "var(--ds-h-4)",
    "--ds-h-island-chips": "calc(var(--ds-h-2) + var(--ds-g-2) + var(--ds-g-4))", "--ds-ctl": "var(--ds-h-3)",
    "--ds-w-top": "560px", "--ds-w-top-min": "320px",
    "--ds-d-1": "calc(100ms*var(--ds-motion))", "--ds-d-2": "calc(160ms*var(--ds-motion))",
    "--ds-d-3": "calc(240ms*var(--ds-motion))", "--ds-d-4": "calc(320ms*var(--ds-motion))",
    "--ds-ease-out": "cubic-bezier(.2,.8,.2,1)", "--ds-ease-in-out": "cubic-bezier(.6,0,.2,1)",
    "--ds-ease-in": "cubic-bezier(.4,0,1,1)", "--ds-motion": "1", "--ds-move": "1",
    "--ds-base-c": "0",
  };
  for (const [k, v] of Object.entries(want)) assert.equal(root.get(k), v, k);
});

test("простори: відтінок і хрома `data-space-color` дорівнюють `--space-N` зі styles.css", () => {
  for (const n of SPACES) {
    const m = STYLES.match(new RegExp(`--space-${n}:oklch\\(\\s*[\\d.]+\\s+([\\d.]+)\\s+([\\d.]+)\\s*\\)`));
    assert.ok(m, `у styles.css немає --space-${n}:oklch(L C H)`);
    const t = dsTheme(TOKENS, { space: n });
    assert.equal(Number(t.value("--ds-space-c")), Number(m[1]), `хрома простору ${n}`);
    assert.equal(Number(t.value("--ds-space-h")), Number(m[2]), `відтінок простору ${n}`);
  }
});

test("генератор справді залежить від простору й контрасту (інакше охоронці нижче нічого не стережуть)", () => {
  assert.notDeepEqual(dsTheme(TOKENS, { space: 1 }).rgb("--ds-marker"), dsTheme(TOKENS, { space: 2 }).rgb("--ds-marker"));
  assert.notDeepEqual(dsTheme(TOKENS, { contrast: 0 }).rgb("--ds-fg-3"), dsTheme(TOKENS, { contrast: 1 }).rgb("--ds-fg-3"));
  assert.notDeepEqual(dsTheme(TOKENS).rgb("--ds-stage"), dsTheme(TOKENS, { scene: "dark" }).rgb("--ds-stage"));
});

test("Neutral + Mono (рішення власника 01.12.2026): сірі, акцент, фокус і сцена без хроми й однакові в кожному просторі; колір простору — лише маркер", () => {
  const GREY = ["--ds-bg-base", "--ds-bg-panel", "--ds-bg-raised", "--ds-bg-overlay", "--ds-bg-sunken",
    "--ds-fg-1", "--ds-fg-2", "--ds-fg-3", "--ds-fg-4",
    "--ds-accent", "--ds-accent-hover", "--ds-on-accent", "--ds-accent-text", "--ds-focus"];
  const STAGE = ["--ds-stage", "--ds-stage-fg-1", "--ds-stage-fg-2", "--ds-stage-raised"];
  const one = dsTheme(TOKENS, { space: 1 });
  const bad = [];
  for (const space of SPACES) for (const c of LEVELS) {
    const t = dsTheme(TOKENS, { space, contrast: c });
    for (const name of GREY) {
      const lch = t.lch(name);
      if (!lch || lch[1] !== 0) bad.push(`простір ${space}, контраст ${c}: ${name} = ${t.value(name)}`);
    }
    if (c === 0.5) for (const name of GREY) {
      if (String(t.rgb(name)) !== String(one.rgb(name))) bad.push(`простір ${space}: ${name} залежить від простору`);
    }
    const marker = t.lch("--ds-marker");
    if (!(marker[1] > 0.05)) bad.push(`простір ${space}: маркер без кольору (хрома ${marker[1]})`);
  }
  for (const scene of ["light", "dark"]) for (const name of STAGE) {
    const lch = dsTheme(TOKENS, { scene }).lch(name);
    if (!lch || lch[1] !== 0) bad.push(`сцена ${scene}: ${name} має хрому`);
  }
  assert.deepEqual(bad, []);
  const root = declarations(stripMedia(stripComments(TOKENS)), [":root"]);
  assert.equal(root.get("--ds-selected"), "color-mix(in oklch,var(--ds-fg-1) 11%,transparent)", "виділення — сіре чорнило, а не колір простору");
});

function pairs(t, fgs, bgs, min) {
  const bad = [];
  for (const fg of fgs) for (const bg of bgs) {
    const r = contrast(t.rgb(fg), t.rgb(bg));
    if (r < min) bad.push(`${fg} на ${bg}: ${r.toFixed(2)}`);
  }
  return bad;
}

test("текст ≥ 4,5:1 на кожній поверхні — 6 просторів × контраст 0 / 0,5 / 1", () => {
  const bad = [];
  for (const space of SPACES) for (const c of LEVELS) {
    const t = dsTheme(TOKENS, { space, contrast: c });
    bad.push(...pairs(t, ["--ds-fg-1", "--ds-fg-2", "--ds-fg-3"],
      ["--ds-bg-base", "--ds-bg-panel", "--ds-bg-raised", "--ds-bg-overlay", "--ds-bg-sunken"], 4.5)
      .map((s) => `простір ${space}, контраст ${c}: ${s}`));
  }
  assert.deepEqual(bad, []);
});

test("акцент: текст на кнопці і текст акцентом ≥ 4,5:1; фокус і маркер ≥ 3:1", () => {
  const bad = [];
  for (const space of SPACES) for (const c of LEVELS) {
    const t = dsTheme(TOKENS, { space, contrast: c });
    const at = `простір ${space}, контраст ${c}: `;
    bad.push(...pairs(t, ["--ds-on-accent"], ["--ds-accent", "--ds-accent-hover"], 4.5).map((s) => at + s));
    bad.push(...pairs(t, ["--ds-accent-text"], ["--ds-bg-panel", "--ds-bg-raised"], 4.5).map((s) => at + s));
    bad.push(...pairs(t, ["--ds-focus", "--ds-marker"], ["--ds-bg-base", "--ds-bg-panel"], 3).map((s) => at + s));
  }
  assert.deepEqual(bad, []);
});

test("сцена: підписи ≥ 4,5:1 на сцені й на плашках сцени — світла (типово) і темна", () => {
  const bad = [];
  for (const scene of ["light", "dark"]) {
    const t = dsTheme(TOKENS, { scene });
    bad.push(...pairs(t, ["--ds-stage-fg-1", "--ds-stage-fg-2"], ["--ds-stage", "--ds-stage-raised"], 4.5)
      .map((s) => `${scene}: ${s}`));
  }
  assert.deepEqual(bad, []);
});

test("гамут: акцент, фокус і маркер кожного простору лишаються в sRGB (канал −1…256 до обрізання)", () => {
  const out = [];
  for (const space of SPACES) {
    const t = dsTheme(TOKENS, { space, contrast: 1 });
    for (const name of ["--ds-accent", "--ds-accent-hover", "--ds-accent-text", "--ds-on-accent", "--ds-focus", "--ds-marker"]) {
      const raw = t.rgbRaw(name);
      if (raw.some((v) => v < -1 || v > 256)) out.push(`простір ${space} ${name}: ${raw.map((v) => v.toFixed(0)).join(",")}`);
    }
  }
  assert.deepEqual(out, []);
});

test("пін: `--ds-pin` дорівнює `LOCAL_PIN_COLOR` з app.js — спільний інваріант із коментатором (спека 4.5)", () => {
  const m = readFileSync(path.join(APP, "app.js"), "utf8").match(/const LOCAL_PIN_COLOR\s*=\s*['"](#[0-9a-fA-F]{6})['"]/);
  assert.ok(m, "у app.js немає const LOCAL_PIN_COLOR = '#rrggbb'");
  const pin = declarations(stripMedia(stripComments(TOKENS)), [":root"]).get("--ds-pin");
  assert.equal(pin?.toLowerCase(), m[1].toLowerCase());
});

test("папір і чорнило піна (спека пінів 2.2): сталі, ахроматичні; чорнило читається на папері й на бурштині «чекає відповіді»", () => {
  const root = declarations(stripMedia(stripComments(TOKENS)), [":root"]);
  assert.equal(root.get("--ds-pin-paper"), "oklch(.995 0 0)");
  assert.equal(root.get("--ds-pin-ink"), "oklch(.21 0 0)");
  for (const space of SPACES) {
    const t = dsTheme(TOKENS, { space, contrast: 1 });
    assert.deepEqual(pairs(t, ["--ds-pin-ink"], ["--ds-pin-paper"], 15), [], `простір ${space}`);
    assert.deepEqual(pairs(t, ["--ds-pin-ink"], ["--ds-warn"], 7), [], `простір ${space}`);
  }
});

test("шрифт: @font-face веде на локальний InterVariable.woff2 (woff2), поруч — ліцензія OFL", () => {
  const url = TOKENS.match(/@font-face\s*\{[^}]*src:\s*url\("([^"]+)"\)\s*format\("woff2"\)/);
  assert.ok(url, "немає @font-face з url(...) format(\"woff2\")");
  const file = path.join(APP, url[1]);
  assert.ok(existsSync(file), `немає файла ${url[1]}`);
  assert.equal(readFileSync(file).subarray(0, 4).toString("latin1"), "wOF2", "файл не woff2");
  const lic = readFileSync(path.join(path.dirname(file), "LICENSE-Inter.txt"), "utf8");
  assert.match(lic, /SIL Open Font License/);
});

test("шрифт: назва гарнітури власна — шар коментарів, що живе в тому ж документі, її не просить і лишається на своєму", () => {
  const faces = [...stripComments(TOKENS).matchAll(/@font-face\s*\{[^}]*font-family:\s*"([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(faces, ["Deai Inter"]);
  assert.match(declarations(stripMedia(stripComments(TOKENS)), [":root"]).get("--ds-font"), /^"Deai Inter",/);
  const layer = readFileSync(path.join(APP, "vendor", "comment-layer.min.js"), "utf8");
  const asked = new Set([...layer.matchAll(/font-family:([^;}]+)/g)]
    .flatMap((m) => m[1].split(",").map((f) => f.trim().replace(/^["']|["']$/g, ""))));
  assert.ok(asked.size > 0, "не знайшов font-family у шарі коментарів — змінився формат бандла?");
  assert.deepEqual(faces.filter((f) => asked.has(f)), [], "шар коментарів підхопив би нашу гарнітуру");
});

test("reduced motion: `--ds-move` стає 0 під prefers-reduced-motion", () => {
  assert.match(stripComments(TOKENS), /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{\s*:root\s*\{\s*--ds-move:\s*0\s*\}\s*\}/);
});

/* ───── Компоненти, партія 2a: маркер простору на елементі ───── */
test("маркер на елементі: таблиця `[data-space-color]:not(:root)` дорівнює таблиці вікна, формула `--ds-marker` — та сама", () => {
  const rule = (sel) => {
    const i = TOKENS.indexOf(`${sel}{`);
    assert.ok(i >= 0, `немає правила ${sel}`);
    return TOKENS.slice(i + sel.length + 1, TOKENS.indexOf("}", i));
  };
  for (const n of SPACES) {
    const root = rule(`:root[data-space-color="space-${n}"]`);
    assert.equal(rule(`[data-space-color="space-${n}"]:not(:root)`), root, `простір ${n}`);
  }
  const formula = (TOKENS.match(/^\s*--ds-marker:([^;]+);/m) || [])[1];
  assert.ok(formula, "немає --ds-marker вікна");
  assert.equal(rule("[data-space-color]:not(:root)"), `--ds-marker:${formula}`);
});
