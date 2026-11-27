#!/usr/bin/env node
/**
 * Перевірка флоу для агента: ті самі перевірки, що канвас малює на полотні (`app/flow-check.js`), але з командного рядка.
 *
 *   node bin/flow-check.mjs --it it6 [--url http://127.0.0.1:8765] [--task <id>] [--json]
 *
 * Читає ЖИВИЙ канвас: `/api/iteration-pages` (перелік відкривних сторінок — той самий обхід, що в `bin/shoot.mjs`),
 * `/api/flow` і `/shot-geo` кожного кадру з `framesOf` (кадру немає — геометрії немає, `null`). Геометрію бере лише
 * ТИПОВОЇ ширини (ключ кадру без `@`) — як канвас: на вужчих кадрах елементи можуть бути сховані, і перевірка
 * брехала б `el-missing`/`el-nowhere`.
 *
 * Вивід: `FLOW.JSON: <проблема читання>` і `CHECK <code> <flow>: <text>` по рядку; `--json` — `{"problems","checks"}`.
 * Код виходу: 0 — чисто, 1 — є проблеми чи перевірки, 2 — канвас не відповідає (чи не вистачає аргументів).
 * Немає `flow.json` — флоу ще не описували: мовчимо, код 0 (інакше кожна сторінка була б `page-outside`).
 */
import path from "node:path";
import { fileURLToPath } from "node:url";

import { checkFlows } from "../app/flow-check.js";
import { framesOf, readFlows } from "../app/flow-model.js";
import { kindOf } from "../app/tree-model.js";

/** Відкривні сторінки ітерації в порядку дерева (теки — організатори, не сторінки). Єдине місце правила: `bin/shoot.mjs` бере його звідси. */
export function openablePages(tree) {
  const out = [];
  const walk = (list, parentKind = null) => {
    for (const page of list ?? []) {
      const kind = kindOf(page, parentKind);
      if (kind !== "folder") out.push({ id: page.id, name: page.name });
      walk(page.children, kind);
    }
  };
  walk(tree);
  return out;
}

/** `null`, коли перевіряти нічого. Рядок-підказка для затвора зйомки. */
export function summaryLine(checks, it) {
  return checks.length ? `FLOW CHECK: ${checks.length} — node bin/flow-check.mjs --it ${it}` : null;
}

/* Текст перевірок і назви вузлів — з ФАЙЛА, який пише хто завгодно (макет, інший агент). Керівні символи в ньому — спосіб
   керувати терміналом того, хто запустив команду (ESC-послідовності, повернення каретки, нові рядки, що підробляють
   рядки `CHECK`). Тому: C0 (крім табуляції), DEL і C1 прибираємо, переведення рядка — у пробіл. */
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g;
const clean = (s) => String(s ?? "").replace(/[\n\r\u2028\u2029]/g, " ").replace(CONTROL, "");

export function formatChecks(problems, checks) {
  return [
    ...problems.map((p) => `FLOW.JSON: ${clean(p)}`),
    ...checks.map((c) => `CHECK ${clean(c.code)} ${clean(c.flow ?? "-")}: ${clean(c.text)}`),
  ];
}

/** Канвас не відповів як слід: причина — в повідомленні, код виходу 2. */
export class CanvasError extends Error {}

/** `get(pathAndQuery, { optional })` → JSON; `optional` — 404 це `null`, а не відмова. */
export function makeGet(url, task) {
  const headers = task ? { "X-Canvas-Task": task } : {};
  return async (rel, { optional = false } = {}) => {
    let res;
    try {
      res = await fetch(`${url}${rel}`, { headers });
    } catch (err) {
      const why = err?.cause?.code ?? err?.cause?.message ?? err.message;
      throw new CanvasError(`канвас не відповідає (${url}): ${why}`);
    }
    if (optional && res.status === 404) return null;
    if (!res.ok) throw new CanvasError(`канвас віддав ${res.status} на ${rel.split("?")[0]} (${url})`);
    try {
      return await res.json();
    } catch {
      throw new CanvasError(`канвас віддав не JSON на ${rel.split("?")[0]} (${url})`);
    }
  };
}

/** Читає канвас і рахує перевірки. Кидає `CanvasError`, коли канвас не відповідає. */
export async function runFlowCheck({ url, it, task = null, get = makeGet(url, task) }) {
  const q = encodeURIComponent(it);
  const { pages } = await get(`/api/iteration-pages?it=${q}`);
  const { flow, error } = await get(`/api/flow?it=${q}`);
  // Файл Є, але не читається: це скарга на файл (код 1), а не «канвас мовчить» (код 2).
  if (error) return { problems: [error], checks: [] };
  if (flow === null || flow === undefined) return { problems: [], checks: [] };
  const parsed = readFlows(flow, openablePages(pages));
  const geo = new Map();
  for (const fr of framesOf(parsed)) {
    let g = null;
    try {
      g = await get(`/shot-geo?it=${q}&node=${encodeURIComponent(fr.key)}`, { optional: true });
    } catch (err) {
      // не JSON у файлі геометрії — це «геометрії немає» (як у затворі), решта відмов — канвас
      if (!/не JSON/.test(err.message)) throw err;
    }
    geo.set(fr.key, g);
  }
  return { problems: parsed.problems, checks: checkFlows(parsed, (key) => geo.get(key) ?? null) };
}

/* Чи запустили ЦЕЙ файл як команду — той самий захист, що в `bin/shoot.mjs` (там пояснено, чому наївне порівняння
   `import.meta.url` мовчки не працює: пробіл у шляху й відносний `argv[1]`). */
const invokedDirectly = process.argv[1]
  && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);

if (invokedDirectly) {
  const argOf = (name) => {
    const at = process.argv.indexOf(`--${name}`);
    return at >= 0 ? process.argv[at + 1] : undefined;
  };
  const it = argOf("it");
  const url = (argOf("url") ?? "http://127.0.0.1:8765").replace(/\/+$/, "");
  if (!it) {
    console.error("треба --it <itN>  (node bin/flow-check.mjs --it it6 [--url …] [--task <id>] [--json])");
    process.exit(2);
  }
  try {
    const { problems, checks } = await runFlowCheck({ url, it, task: argOf("task") });
    if (process.argv.includes("--json")) console.log(JSON.stringify({ problems, checks }));
    else for (const line of formatChecks(problems, checks)) console.log(line);
    process.exit(problems.length || checks.length ? 1 : 0);
  } catch (err) {
    console.error(`flow-check: ${clean(err.message)}`);
    process.exit(2);
  }
}
