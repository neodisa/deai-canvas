// Мінімальний власний рендерер тексту агента (спека, рішення 11): абзаци, заголовки жирним рядком, вкладені списки, таблиці, жирне й курсив,
// рядковий і блоковий код, посилання ЛИШЕ текстом. Правила — як у Markdown, яким пише `claude`: список може йти одразу за рядком тексту.
// Вихід агента — ненадійний текст: УСЕ екрануємо до розмітки, жодного HTML із вхідного тексту, жодного `<a>`, жодних `href`/`src`.
// Бібліотек Markdown нема. Чистий модуль: ні DOM, ні мережі.
import { esc, unesc } from "./esc.js";

const DEEP = 6;                       // глибші списки лишаються на цьому рівні: панель вузька
const FENCE = /^\s*(`{3,})[^`]*$/, HR = /^ {0,3}-{3,}\s*$/, HEAD = /^ {0,3}#{1,6}\s+(\S.*)$/, ITEM = /^(\s*)([-*+]|\d{1,9}[.)])\s+(\S.*)$/;
const DELIM = /^\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?$/;      // рядок уже обрізано: два `\s*` поспіль роблять перевірку квадратичною

/** Рядковий код ховаємо за службові знаки (у вхідному тексті їх стираємо): решта розмітки його не бачить і може стояти довкола. */
function hideCode(raw) {
  const src = raw.replace(/[\uE000\uE001]/g, ""), runs = [...src.matchAll(/`+/g)], codes = [];
  let out = "", at = 0;
  for (let i = 0; i < runs.length; i++) {
    const len = runs[i][0].length;
    let j = i + 1;
    while (j < runs.length && runs[j][0].length !== len) j++;
    if (j === runs.length) continue;                                // пари нема: бектіки лишаються текстом
    out += `${src.slice(at, runs[i].index)}\uE000${codes.length}\uE001`;
    codes.push(`<code class="agc-code">${esc(src.slice(runs[i].index + len, runs[j].index))}</code>`);
    at = runs[j].index + len;
    i = j;
  }
  return { text: out + src.slice(at), show: (html) => html.replace(/\uE000(\d+)\uE001/g, (_m, n) => codes[n]) };
}

/** Посилання `[підпис](адреса)` — «підпис (адреса)» простим текстом; `**жирне**` і `*курсив*` — лише впритул до слова й не шаблон шляху (`src/*.js`, `lib/**`). Вхід екрануємо ТУТ, до розмітки. */
function marks(raw) {
  return esc(raw)
    .replace(/\[([^\]\n]{1,200})\]\(([^)\s]{1,500})\)/g, (_m, label, url) => `${label} (${url})`)
    .replace(/(?<!\/)\*\*(?=\S)(?!\/\*)([^\n]{0,400}?\S)\*\*(?!\*)/g, (m, t) => (/^\*+$/.test(t) ? m : `<strong>${t}</strong>`))
    .replace(/(^|[^\p{L}\p{N}*/])\*(?=[^\s*./])([^\n*<]{0,300}?[^\s*</])\*(?![\p{L}\p{N}*])/gu, "$1<em>$2</em>");
}

function inline(raw) {
  const { text, show } = hideCode(raw);
  return show(marks(text));
}

const cells = (text) => text.trim().replace(/^\|/, "").replace(/\|$/, "").split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, "|"));
const cols = (line) => cells(hideCode(line).text).length;

function row(line, n, tag) {
  const { text, show } = hideCode(line);
  const all = cells(text);
  const fit = all.length > n ? [...all.slice(0, n - 1), all.slice(n - 1).join(" | ")] : all.concat(Array(n - all.length).fill(""));
  return `<tr>${fit.map((c) => `<${tag}>${show(marks(c))}</${tag}>`).join("")}</tr>`;
}

const listHTML = (l) => `<${l.tag} class="agc-list"${l.start > 1 ? ` start="${l.start}"` : ""}>${l.items.map((parts) =>
  `<li>${parts.map((p) => (Array.isArray(p) ? p.map(inline).join("<br>") : listHTML(p))).join("")}</li>`).join("")}</${l.tag}>`;
const widthOf = (space) => space.replace(/\t/g, "    ").length;

/** Текст агента → безпечний HTML. Рядок за рядком: блок коду (і незакритий теж: відповідь ще друкується), риска, заголовок, таблиця, список, абзац. */
export function renderText(text) {
  const lines = String(text ?? "").replace(/\r\n?/g, "\n").trim().split("\n");
  let out = "", para = [], lists = [], gap = false;                 // `lists` — відкриті списки від зовнішнього до найглибшого
  const flush = () => {
    if (para.length) out += `<p class="agc-p">${para.map(inline).join("<br>")}</p>`;
    if (lists.length) out += listHTML(lists[0]);
    para = []; lists = [];
  };
  const item = () => lists.at(-1).items.at(-1);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) { gap = true; if (!lists.length) flush(); continue; }
    const far = gap;
    gap = false;
    let m;
    if ((m = FENCE.exec(line))) {
      flush();
      const code = [], pad = line.search(/\S/), end = (x) => /^`+$/.test(x) && x.length >= m[1].length;
      for (i++; i < lines.length && !end(lines[i].trim()); i++) code.push(lines[i].slice(Math.min(pad, lines[i].search(/\S|$/))));     // відступ самої огорожі (код у пункті) — не частина коду
      out += `<pre class="agc-pre"><code>${esc(code.join("\n"))}</code></pre>`;
      continue;
    }
    if (HR.test(line)) { flush(); out += '<hr class="agc-hr">'; continue; }
    if ((m = HEAD.exec(line))) { flush(); out += `<p class="agc-p agc-h">${inline(m[1].trimEnd().replace(/\s#+$/, ""))}</p>`; continue; }
    if (line.includes("|") && i + 1 < lines.length && lines[i + 1].includes("|") && DELIM.test(lines[i + 1].trim()) && cols(line) === cells(lines[i + 1]).length) {
      flush();
      const n = cols(line), body = [];
      for (i += 2; i < lines.length && lines[i].includes("|"); i++) body.push(row(lines[i], n, "td"));
      i--;
      out += `<div class="agc-tbl"><table><thead>${row(line, n, "th")}</thead>${body.length ? `<tbody>${body.join("")}</tbody>` : ""}</table></div>`;
      continue;
    }
    m = ITEM.exec(line);
    if (m && !lists.length && para.length && /\d/.test(m[2]) && parseInt(m[2], 10) !== 1) m = null;     // «2026. Далі» посеред абзацу — не список
    if (m) {
      const indent = widthOf(m[1]), num = parseInt(m[2], 10), tag = Number.isNaN(num) ? "ul" : "ol", next = { tag, start: num || 1, indent, items: [[[m[3]]]] };
      if (!lists.length) { flush(); lists = [next]; continue; }
      if (indent >= lists.at(-1).indent + 2 && lists.length < DEEP) { item().push(next); lists.push(next); continue; }
      while (lists.length > 1 && indent < lists.at(-1).indent && indent < lists.at(-2).indent + 2) lists.pop();
      if (lists.at(-1).tag === tag) { lists.at(-1).items.push([[m[3]]]); continue; }
      if (lists.length === 1) { flush(); lists = [next]; continue; }
      lists.pop();
      item().push(next);
      lists.push(next);
      continue;
    }
    if (lists.length && (!far || /^\s{2,}/.test(line))) {           // продовження пункту: без порожнього рядка або з відступом
      if (Array.isArray(item().at(-1))) item().at(-1).push(line.trim()); else item().push([line.trim()]);
      continue;
    }
    if (lists.length) flush();
    para.push(line.trim());
  }
  flush();
  return out;
}

/** Той самий розбір, що й `renderText`, без розмітки й в один рядок: для рядка розмови в переліку. Правила Markdown тут другий раз не пишуться — лише знімаються наші ж теги
 *  (вхідний текст у них не потрапляє: він екранований). Обрізає той, хто показує, ПІСЛЯ цього. */
export function plainText(text) {
  return unesc(renderText(text)
    .replace(/<\/?(?:p|ul|ol|li|table|thead|tbody|tr|th|td|div|pre|br|hr)\b[^>]*>/g, " ")
    .replace(/<[^>]*>/g, ""))
    .replace(/\s+/g, " ").trim();
}
