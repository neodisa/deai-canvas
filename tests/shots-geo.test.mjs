/**
 * Геометрія кадру (T-45): які кадри треба перезняти, бо в них немає
 * прямокутників елементів для пінів «Огляду».
 *
 * Мапа «перевірка → запобіжник» (мутаційно):
 *   «без геометрії → перезйомка»  — `!s.geo`. Мутація «прибрати» червонить A.
 *   «стара версія → перезйомка»   — `s.geo.v !== GEO_VERSION`. Мутація червонить A.
 *   «geoProblem не зациклює»      — `!s.geoProblem`. Мутація червонить A.
 *   «немає кадру — не наша справа» — `Boolean(s)`. Мутація червонить B.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { GEO_VERSION, geoMissingIds, itAssetsPath, makeLinkTo } from "../bin/shots-geo.mjs";

test("A: кадр без геометрії чи зі старою — у перезйомку; з поточною чи з geoProblem — ні", () => {
  const m = { shots: {
    a: { stamp: "s" },
    b: { stamp: "s", geo: { v: GEO_VERSION, n: 3 } },
    c: { stamp: "s", geo: { v: GEO_VERSION - 1, n: 3 } },
    // пробували на цьому штампі — і не вийшло; без цього кадр перезнімався б
    // на кожному вході в «Огляд» вічно
    d: { stamp: "s", geoProblem: "впала" },
  } };
  assert.deepEqual(geoMissingIds(m, ["a", "b", "c", "d", "e"]).sort(), ["a", "c"]);
});

test("B: кадру немає взагалі — це звичайна перезйомка (`staleIds`), не «без геометрії»", () => {
  assert.deepEqual(geoMissingIds({ shots: {} }, ["x"]), []);
  assert.deepEqual(geoMissingIds({}, ["x"]), []);
});

test("v3: GEO_VERSION піднято — кадри v2 тихо йдуть у перезйомку", () => {
  assert.equal(GEO_VERSION, 3);
  assert.deepEqual(geoMissingIds({ shots: { a: { stamp: "s", geo: { v: 2, n: 1 } } } }, ["a"]), ["a"]);
});

test("itAssetsPath: шлях посилання від `/it-assets/`, без префікса задачі", () => {
  assert.equal(itAssetsPath("/it-assets/it3/signup/index.html"), "/it-assets/it3/signup/index.html");
  assert.equal(itAssetsPath("/t/abc123/it-assets/it3/home/"), "/it-assets/it3/home/");
  assert.equal(itAssetsPath("/elsewhere/x.html"), null);
});

test("makeLinkTo: сторінка своєї ітерації → id; тека, файл, чужа ітерація, сторонній шлях → null", () => {
  const tree = [{ id: "main", name: "Main" },
    { id: "signup", name: "Signup", children: [{ id: "signup-taken", name: "Taken", kind: "state" }] },
    { id: "grp", name: "G", kind: "folder", children: [{ id: "inner", name: "I" }] }];
  const to = makeLinkTo("it3", tree);
  assert.equal(to("/it-assets/it3/signup/index.html"), "signup");
  assert.equal(to("/it-assets/it3/signup-taken/index.html"), "signup-taken", "стан — відкривний вузол, як і сторінка (захист від відкату Step 0)");
  assert.equal(to("/t/abc123/it-assets/it3/signup/"), "signup");
  assert.equal(to("/it-assets/it3/"), "main");
  assert.equal(to("/it-assets/it3/grp/index.html"), null, "тека-організатор не відкривається");
  assert.equal(to("/it-assets/it2/signup/index.html"), null, "чужа ітерація");
  assert.equal(to("/it-assets/it3/signup/app.js"), null, "файл, не сторінка");
  assert.equal(to("/elsewhere/x.html"), null);
});
