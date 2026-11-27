import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import http from "node:http";
import test from "node:test";

import { formatChecks, summaryLine } from "../bin/flow-check.mjs";

const PAGES = [{ id: "a", name: "A" }, { id: "b", name: "B" }];
// у `a` лише старт→екран: Фініша немає, а елемент `save` без стрілки
const FLOW = { version: 3, flows: [{ id: "f", nodes: [{ id: "s", kind: "start" }, { id: "n", page: "a" }, { id: "m", page: "b" }],
  edges: [{ from: "s", to: "n" }, { from: "n", to: "m" }, { from: "m", to: "n" }] }] };
const GEO = { v: 3, els: [], flow: { save: { r: [0, 0, 1, 1], role: "" } }, links: [] };

/** Сервер-заглушка. `o.seen` збирає [шлях, node, заголовок задачі]; `o.status` перекриває відповідь шляху. */
const stub = (o = {}) => new Promise((resolve) => {
  const seen = [];
  const srv = http.createServer((req, res) => {
    const u = new URL(req.url, "http://x");
    seen.push({ path: u.pathname, node: u.searchParams.get("node"), it: u.searchParams.get("it"), task: req.headers["x-canvas-task"] ?? null });
    const send = (obj) => { res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify(obj)); };
    if (o.status?.[u.pathname]) { res.statusCode = o.status[u.pathname]; return res.end(o.body ?? "x"); }
    if (u.pathname === "/api/iteration-pages") return send({ pages: o.pages ?? PAGES });
    if (u.pathname === "/api/flow") return send(o.flowResp ?? { flow: o.flow ?? FLOW, rev: "r1" });
    if (u.pathname === "/shot-geo") {
      // кадри вужчих ширин (`@375`) мають іншу геометрію: брехня, якщо їх узяти
      if (u.searchParams.get("node").includes("@")) { res.statusCode = 404; return res.end(); }
      if (o.geo === null) { res.statusCode = 404; return res.end(); }
      return send(o.geo ?? GEO);
    }
    res.statusCode = 404; res.end();
  }).listen(0, "127.0.0.1", () => { srv.seen = seen; resolve(srv); });
});
const run = (args) => new Promise((resolve) => {
  const p = spawn(process.execPath, ["bin/flow-check.mjs", ...args]);
  let out = "", err = "";
  p.stdout.on("data", (d) => { out += d; }); p.stderr.on("data", (d) => { err += d; });
  p.on("close", (code) => resolve({ code, out, err, all: out + err }));
});
const urlOf = (srv) => `http://127.0.0.1:${srv.address().port}`;

test("summaryLine: чисто — null, інакше рядок із командою", () => {
  assert.equal(summaryLine([], "it2"), null);
  assert.equal(summaryLine([{ code: "a" }, { code: "b" }], "it2"), "FLOW CHECK: 2 — node bin/flow-check.mjs --it it2");
});

test("formatChecks: FLOW.JSON і CHECK по рядку; керівні символи з тексту сторінки зникають", () => {
  const lines = formatChecks(["погано"], [{ code: "no-end", flow: "f", text: "Немає фініша" },
    { code: "page-outside", flow: null, text: "поза флоу" },
    { code: "unreachable", flow: "f", text: "Екран \u001b[31mчервоний\u001b[0m\u0007\nCHECK fake x: y\r" }]);
  assert.deepEqual(lines.slice(0, 3), ["FLOW.JSON: погано", "CHECK no-end f: Немає фініша", "CHECK page-outside -: поза флоу"]);
  assert.equal(lines.length, 4, "переведення рядка в тексті не робить нового рядка");
  for (const l of lines) assert.doesNotMatch(l, /[\u0000-\u0008\u000a-\u001f\u007f-\u009f]/);
  assert.match(lines[3], /Екран \[31mчервоний\[0m/);
});

test("flow-check: код 1, рядки CHECK no-end і el-nowhere; --json має обидва коди й рівно два ключі", async () => {
  const srv = await stub(), url = urlOf(srv);
  try {
    const r = await run(["--it", "it1", "--url", url]);
    assert.equal(r.code, 1);
    assert.match(r.out, /CHECK no-end f:/);
    assert.match(r.out, /CHECK el-nowhere f:/);
    const j = JSON.parse((await run(["--it", "it1", "--url", url, "--json"])).out);
    assert.deepEqual(Object.keys(j).sort(), ["checks", "problems"]);
    assert.ok(["no-end", "el-nowhere"].every((c) => j.checks.some((x) => x.code === c)));
  } finally { srv.close(); }
});

test("flow-check: геометрія — лише типової ширини (ключ кадру без @), заголовок задачі — на кожному запиті", async () => {
  const srv = await stub(), url = urlOf(srv);
  try {
    await run(["--it", "it1", "--url", url, "--task", "t-42"]);
    const geo = srv.seen.filter((s) => s.path === "/shot-geo");
    assert.deepEqual(geo.map((s) => s.node).sort(), ["a", "b"]);
    assert.ok(srv.seen.length >= 4 && srv.seen.every((s) => s.task === "t-42"), JSON.stringify(srv.seen));
    assert.ok(srv.seen.every((s) => s.it === "it1" || s.path === "/shot-geo"));
    srv.seen.length = 0;
    await run(["--it", "it1", "--url", url]);
    assert.ok(srv.seen.every((s) => s.task === null), "без --task заголовка немає");
  } finally { srv.close(); }
});

test("flow-check: кадру немає (404) — геометрії немає, елементів не судимо, код однаково 1 через no-end", async () => {
  const srv = await stub({ geo: null }), url = urlOf(srv);
  try {
    const r = await run(["--it", "it1", "--url", url]);
    assert.equal(r.code, 1);
    assert.match(r.out, /CHECK no-end/);
    assert.doesNotMatch(r.out, /el-nowhere|el-missing/);
  } finally { srv.close(); }
});

test("flow-check: чистий флоу — код 0 і порожній вивід", async () => {
  const flow = { version: 3, flows: [{ id: "f", nodes: [{ id: "s", kind: "start" }, { id: "n", page: "a" }, { id: "e", kind: "end" }],
    edges: [{ from: "s", to: "n" }, { from: "n", to: "e" }] }] };
  const srv = await stub({ flow, pages: [{ id: "a", name: "A" }], geo: { v: 3, els: [], flow: {}, links: [] } }), url = urlOf(srv);
  try {
    const r = await run(["--it", "it1", "--url", url]);
    assert.equal(r.code, 0);
    assert.equal(r.all, "");
  } finally { srv.close(); }
});

test("flow-check: flow.json немає — код 0 і мовчання (а не page-outside на кожну сторінку)", async () => {
  const srv = await stub({ flowResp: { flow: null, rev: "" } }), url = urlOf(srv);
  try {
    const r = await run(["--it", "it1", "--url", url]);
    assert.equal(r.code, 0);
    assert.equal(r.all, "");
  } finally { srv.close(); }
});

test("flow-check: flow.json не читається — рядок FLOW.JSON і код 1, не 2", async () => {
  const srv = await stub({ flowResp: { flow: null, rev: "r", error: "flow.json не читається: oops" } }), url = urlOf(srv);
  try {
    const r = await run(["--it", "it1", "--url", url]);
    assert.equal(r.code, 1);
    assert.match(r.out, /^FLOW\.JSON: flow\.json не читається: oops$/m);
  } finally { srv.close(); }
});

test("flow-check: керівні символи з назви вузла не доходять до термінала", async () => {
  const flow = { version: 3, flows: [{ id: "f", nodes: [{ id: "s", kind: "start" }, { id: "n", page: "a", label: "Екран \u001b[31mчервоний\u001b[0m" }],
    edges: [{ from: "s", to: "n" }] }] };
  const srv = await stub({ flow, pages: [{ id: "a", name: "A" }] }), url = urlOf(srv);
  try {
    const r = await run(["--it", "it1", "--url", url]);
    assert.equal(r.code, 1);
    assert.match(r.out, /чер/, "назва дійшла");
    assert.equal(r.out.includes("\u001b"), false, JSON.stringify(r.out));
  } finally { srv.close(); }
});

test("flow-check: канвас не відповідає — код 2 і адреса в повідомленні (закритий порт)", async () => {
  const srv = await stub(), url = urlOf(srv);
  await new Promise((r) => srv.close(r));
  const r = await run(["--it", "it1", "--url", url]);
  assert.equal(r.code, 2);
  assert.ok(r.all.includes(url.replace("http://", "")), r.all);
});

for (const route of ["/api/iteration-pages", "/api/flow"]) {
  test(`flow-check: ${route} віддає 500 — код 2`, async () => {
    const srv = await stub({ status: { [route]: 500 } }), url = urlOf(srv);
    try {
      const r = await run(["--it", "it1", "--url", url]);
      assert.equal(r.code, 2);
      assert.match(r.all, /500/);
    } finally { srv.close(); }
  });
}

test("flow-check: не JSON у відповіді — код 2", async () => {
  const srv = await stub({ status: {} });
  srv.close();
  const bad = await new Promise((resolve) => {
    const s = http.createServer((_q, res) => res.end("<html>")).listen(0, "127.0.0.1", () => resolve(s));
  });
  try {
    const r = await run(["--it", "it1", "--url", urlOf(bad)]);
    assert.equal(r.code, 2);
  } finally { bad.close(); }
});

test("flow-check: без --it — код 2 і підказка", async () => {
  const r = await run(["--url", "http://127.0.0.1:9"]);
  assert.equal(r.code, 2);
  assert.match(r.all, /--it/);
});
