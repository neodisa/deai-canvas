/* Фраза для агента у власному вікні (B3a, Task 3; C10): текст спеки лишається, а ЗВ'ЯЗОК із тим, що справді бачить зовнішній агент, закріплено тут.
   Що бачить агент (Claude Code з підключеним сервером `deai`): `instructions` сервера (системний промпт), `state` і `guide` завжди завантажені, решта
   інструментів (`comments`, `comment_resolve` …) знаходиться за назвою й описом. Фраза веде до них словами «Deai Canvas» (перші слова інструкції) і «comments»
   (назва й перше слово опису інструмента). Чи справді справжній агент іде цим шляхом, показує ручний прогін (чек-лист), не цей тест. */
import assert from "node:assert/strict";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { DICT } from "../app/i18n.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const r = spawnSync("python3", ["-B", "-c", "import json,sys; sys.path.insert(0,'app'); import mcp_tools as m; print(json.dumps(m.tool_list()))"],
  { cwd: ROOT, encoding: "utf8", env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" } });
assert.equal(r.status, 0, r.stderr);
const TOOLS = Object.fromEntries(JSON.parse(r.stdout).map((t) => [t.name, t]));
const INSTRUCTIONS = readFileSync(new URL("../app/templates/mcp-instructions.md", import.meta.url), "utf8");

test("слова спеки (екран карток): uk і en просять ВІДДАНІ коментарі й стежити далі", () => {
  assert.equal(DICT.uk.agOwnPrompt, "Візьми віддані коментарі з Deai Canvas, відпрацюй їх і далі стеж за новими.");
  assert.equal(DICT.en.agOwnPrompt, "Take the comments handed over in Deai Canvas, work through them and keep watching for new ones.");
});

test("фраза називає місце тими самими словами, що інструкція сервера: «Deai Canvas» — її перші слова; «comments» — назва інструмента й початок його опису", () => {
  assert.match(INSTRUCTIONS, /^Deai Canvas: /);
  assert.match(DICT.en.agOwnPrompt, /\bDeai Canvas\b/);
  assert.match(DICT.en.agOwnPrompt, /\bcomments\b/);
  assert.ok(TOOLS.comments, "інструмент `comments` є");
  assert.match(TOOLS.comments.description, /^Open comments\b/);
});

test("шлях після фрази: інструкція велить викликати `state`, потім `comments`, а закривати — `comment_resolve` із причиною, яку читає дизайнер", () => {
  assert.match(INSTRUCTIONS, /Call `state` at the start of a session and before you act/);
  assert.match(INSTRUCTIONS, /`comments` \/ `flow_edits`/);
  assert.match(INSTRUCTIONS, /`comment_resolve` \/ `flow_edit` with a\s+reason the designer reads/);
  assert.ok(TOOLS.comment_resolve && TOOLS.state && TOOLS.guide);
  assert.deepEqual(TOOLS.state._meta, { "anthropic/alwaysLoad": true }, "`state` завжди в контексті агента: першою без пошуку");
  assert.equal(TOOLS.comments._meta, undefined, "`comments` шукається за назвою: тому слово «comments» у фразі важливе");
});

test("фраза не веде в обхід: ні команди оболонки, ні адреси, ні шляху, ні назви файла", () => {
  for (const lang of ["uk", "en"]) assert.doesNotMatch(DICT[lang].agOwnPrompt, /https?:|curl|inbox|\.py|\/api|\$|`/, lang);
});
