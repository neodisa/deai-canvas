// Мінімальний власний рендерер тексту агента (спека, рішення 11): абзаци, списки, рядковий і блоковий код, посилання ЛИШЕ текстом.
// Вихід агента — ненадійний текст: УСЕ екрануємо до розмітки, жодного HTML із вхідного тексту, жодного `<a>`, жодних `href`/`src`.
// Бібліотек Markdown нема (етап A). Чистий модуль: ні DOM, ні мережі.
import { esc } from "./esc.js";

const FENCE = /^```[^\n`]*\n([\s\S]*?)\n?```$/;

/** Рядкова розмітка вже ЕКРАНОВАНОГО тексту: `код` і посилання `[підпис](адреса)` як «підпис (адреса)» простим текстом. */
function inline(raw) {
  let out = "";
  let i = 0;
  while (i < raw.length) {
    const tick = raw.indexOf("`", i);
    if (tick < 0) { out += links(raw.slice(i)); break; }
    const end = raw.indexOf("`", tick + 1);
    if (end < 0) { out += links(raw.slice(i)); break; }
    out += links(raw.slice(i, tick)) + `<code class="agc-code">${esc(raw.slice(tick + 1, end))}</code>`;
    i = end + 1;
  }
  return out;
}

function links(raw) {
  return esc(raw).replace(/\[([^\]\n]{1,200})\]\(([^)\s]{1,500})\)/g, (_m, label, url) => `${label} (${url})`);
}

/** Текст агента → безпечний HTML. Абзаци розділені порожнім рядком; рядки з `- `, `* ` чи `1. ` — список; блок ``` — код. */
export function renderText(text) {
  const src = String(text ?? "").replace(/\r\n?/g, "\n").trim();
  if (!src) return "";
  // блоки коду вирізаємо першими: їхній вміст не розбирається далі
  const parts = [];
  let rest = src;
  for (;;) {
    const open = rest.indexOf("```");
    if (open < 0) { parts.push({ t: "md", s: rest }); break; }
    const close = rest.indexOf("```", open + 3);
    if (close < 0) { parts.push({ t: "md", s: rest }); break; }
    if (open > 0) parts.push({ t: "md", s: rest.slice(0, open) });
    parts.push({ t: "code", s: rest.slice(open, close + 3) });
    rest = rest.slice(close + 3);
    if (!rest.trim()) break;
  }
  return parts.map((p) => (p.t === "code" ? codeBlock(p.s) : paragraphs(p.s))).join("");
}

function codeBlock(block) {
  const m = FENCE.exec(block);
  return `<pre class="agc-pre"><code>${esc(m ? m[1] : block.replace(/^```|```$/g, ""))}</code></pre>`;
}

function paragraphs(md) {
  return md.split(/\n{2,}/).map((chunk) => {
    const lines = chunk.split("\n").filter((l) => l.trim() !== "");
    if (!lines.length) return "";
    const bullet = lines.every((l) => /^\s*[-*]\s+\S/.test(l));
    const numbered = lines.every((l) => /^\s*\d+[.)]\s+\S/.test(l));
    if (bullet || numbered) {
      const tag = bullet ? "ul" : "ol";
      return `<${tag} class="agc-list">` + lines.map((l) => `<li>${inline(l.replace(/^\s*(?:[-*]|\d+[.)])\s+/, ""))}</li>`).join("") + `</${tag}>`;
    }
    return `<p class="agc-p">${lines.map(inline).join("<br>")}</p>`;
  }).join("");
}
