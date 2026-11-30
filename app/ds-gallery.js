/**
 * Вітрина дизайн-системи Visual v2 (спека компонентів, розділ 6): токени й кожен компонент у кожному стані, намальовані
 * справжніми будівниками. `CASES` — опис випадків без побічних ефектів (його читають охоронці в node); сторінку малює
 * `renderGallery(doc, env)`, яку викликає `app/ds.html`. Тексти — англійською: це інструмент розробки, не інтерфейс.
 * Стани показуються примусом `data-ds-force` — він дозволений лише тут (охоронець `tests/ds-vocab.test.mjs`).
 */
import { SPRITE } from "./icons.js";
import { buttonHTML, splitButtonHTML, BUTTON_KINDS } from "./ds-button.js";
import { badgeHTML, kbdHTML, chipHTML, TONES } from "./ds-tag.js";
import { fieldHTML } from "./ds-field.js";
import { segmentHTML, attachSegment } from "./ds-segment.js";

/** Вставити примус стану в перший тег фрагмента. */
export const force = (html, state) => html.replace(/^<([a-z]+)/, `<$1 data-ds-force="${state}"`);

const STATES = ["rest", "hover", "active", "focus"];
const at = (html, state) => (state === "rest" ? html : force(html, state));

const MODES = [
  { value: "flow", label: "Flow", icon: "flow" },
  { value: "layout", label: "Layout", icon: "layout" },
  { value: "overview", label: "Overview", icon: "overview" },
];
const DEVICES = [
  { value: "desktop", icon: "desktop", tip: "Desktop" },
  { value: "tablet", icon: "tablet", tip: "Tablet" },
  { value: "mobile", icon: "mobile", tip: "Mobile" },
];

function buttonCases() {
  const out = [];
  for (const kind of BUTTON_KINDS) {
    const opts = { label: kind === "primary" ? "Publish" : "Button", icon: kind === "primary" ? "up" : null, kind };
    const html = buttonHTML(opts);
    for (const state of STATES) out.push({ component: "button", variant: kind, state, html: at(html, state) });
    out.push({ component: "button", variant: kind, state: "disabled", html: buttonHTML({ ...opts, disabled: true }) });
  }
  out.push({ component: "button", variant: "sm", state: "rest", html: buttonHTML({ label: "Small", size: "sm" }) });
  out.push({ component: "button", variant: "xs", state: "rest", html: buttonHTML({ label: "Tiny", size: "xs", kind: "ghost" }) });
  out.push({ component: "button", variant: "icon", state: "rest", html: buttonHTML({ label: "Search", icon: "search", iconOnly: true, kind: "ghost", kbd: "⌘K" }) });
  out.push({ component: "button", variant: "icon", state: "hover", html: force(buttonHTML({ label: "Search", icon: "search", iconOnly: true, kind: "ghost" }), "hover") });
  out.push({ component: "button", variant: "kbd", state: "rest", html: buttonHTML({ label: "Comment", icon: "comment", kbd: "C", kind: "ghost" }) });
  out.push({ component: "button", variant: "pressed", state: "rest", html: buttonHTML({ label: "Inspect", icon: "inspect", kind: "ghost", pressed: true }) });
  out.push({ component: "button", variant: "expanded", state: "rest", html: buttonHTML({ label: "More", icon: "dots", iconOnly: true, kind: "ghost", expanded: true }) });
  out.push({ component: "split", variant: "primary", state: "rest", html: splitButtonHTML({ main: { label: "Publish", icon: "up", kind: "primary" }, menuLabel: "Publish options" }) });
  out.push({ component: "split", variant: "default", state: "rest", html: splitButtonHTML({ main: { label: "Export" }, menuLabel: "Export options" }) });
  return out;
}

function tagCases() {
  const out = [];
  for (const tone of TONES) {
    out.push({ component: "badge", variant: tone, state: "rest", html: badgeHTML({ text: tone === "neutral" ? "Edited" : tone, tone }) });
    out.push({ component: "badge", variant: tone, state: "sm", html: badgeHTML({ text: "3", tone, size: "sm" }) });
  }
  out.push({ component: "kbd", variant: "single", state: "rest", html: kbdHTML("C") });
  out.push({ component: "kbd", variant: "combo", state: "rest", html: kbdHTML("⌘K") });
  const chip = chipHTML({ label: "Budgets", icon: "page" });
  for (const state of ["rest", "hover", "focus"]) out.push({ component: "chip", variant: "page", state, html: at(chip, state) });
  return out;
}

function fieldCases() {
  const base = { label: "Filter pages", placeholder: "Filter pages", icon: "search" };
  return [
    { component: "field", variant: "empty", state: "rest", html: fieldHTML(base) },
    { component: "field", variant: "empty", state: "hover", html: force(fieldHTML(base), "hover") },
    { component: "field", variant: "empty", state: "focus", html: force(fieldHTML(base), "focus") },
    { component: "field", variant: "filled", state: "rest", html: fieldHTML({ ...base, value: "Budgets" }) },
    { component: "field", variant: "kbd", state: "rest", html: fieldHTML({ ...base, kbd: "⌘F" }) },
    { component: "field", variant: "plain", state: "rest", html: fieldHTML({ label: "Width", value: "1280", type: "number" }) },
    { component: "field", variant: "invalid", state: "rest", html: fieldHTML({ label: "Name", value: "?", invalid: true }) },
    { component: "field", variant: "disabled", state: "rest", html: fieldHTML({ ...base, disabled: true }) },
  ];
}

function segmentCases() {
  return [
    { component: "segment", variant: "text", state: "rest", html: segmentHTML({ label: "Mode", items: MODES, value: "layout" }) },
    { component: "segment", variant: "text", state: "focus", html: segmentHTML({ label: "Mode", items: MODES, value: "layout" }).replace('aria-checked="true"', 'aria-checked="true" data-ds-force="focus"') },
    { component: "segment", variant: "why", state: "rest", html: segmentHTML({ label: "Mode", items: [MODES[0], MODES[1], { ...MODES[2], disabled: true, why: "one page" }], value: "layout" }) },
    { component: "segment", variant: "icons", state: "rest", html: segmentHTML({ label: "Device", items: DEVICES, value: "desktop" }) },
    { component: "segment", variant: "sm", state: "rest", html: segmentHTML({ label: "Panel", size: "sm", items: [{ value: "c", label: "Comments" }, { value: "i", label: "Inspect" }], value: "c" }) },
  ];
}

export const CASES = Object.freeze([...buttonCases(), ...tagCases(), ...fieldCases(), ...segmentCases()]);

/* ───── Токени ───── */
const COLORS = {
  Surfaces: ["bg-base", "bg-panel", "bg-raised", "bg-overlay", "bg-sunken"],
  Text: ["fg-1", "fg-2", "fg-3", "fg-4"],
  "Lines & states": ["line-1", "line-2", "hover", "press", "selected", "focus"],
  Accent: ["accent", "accent-hover", "on-accent", "accent-text", "marker"],
  Fixed: ["ok", "warn", "danger", "pin", "pick"],
  Stage: ["stage", "stage-dot", "stage-fg-1", "stage-fg-2", "stage-raised", "stage-line"],
};
const TEXT_ON_PANEL = ["fg-1", "fg-2", "fg-3", "fg-4", "accent-text"];

function tokensHTML() {
  const swatches = Object.entries(COLORS).map(([group, names]) => `<h3>${group}</h3><div class="g-swatches">${names.map((n) =>
    `<div class="g-sw"><span class="g-chip" style="background:var(--ds-${n})" data-token="${n}"></span><code>--ds-${n}</code>`
    + `${TEXT_ON_PANEL.includes(n) ? `<span class="g-ratio" data-ratio="${n}"></span>` : ""}</div>`).join("")}</div>`).join("");
  const type = [1, 2, 3, 4, 5].map((i) => `<p style="font-size:var(--ds-fs-${i});line-height:var(--ds-lh-${i});letter-spacing:var(--ds-tr-${i});margin:0">`
    + `<code>fs-${i}</code> Sphinx of black quartz, judge my vow 0123</p>`).join("");
  const boxes = (prefix, names, style) => names.map((n) => `<div class="g-box"><span style="${style(`var(--ds-${prefix}${n})`)}"></span><code>${prefix}${n}</code></div>`).join("");
  return `<section id="tokens"><h2>Tokens</h2>${swatches}<h3>Type</h3>${type}`
    + `<h3>Radius</h3><div class="g-row">${boxes("r-", ["1", "2", "3", "full"], (v) => `display:block;width:48px;height:32px;border-radius:${v};background:var(--ds-bg-raised);box-shadow:inset 0 0 0 1px var(--ds-line-2)`)}</div>`
    + `<h3>Spacing</h3><div class="g-row">${boxes("g-", ["1", "2", "3", "4", "5", "6", "7", "8"], (v) => `display:block;width:${v};height:16px;background:var(--ds-accent)`)}</div>`
    + `<h3>Heights</h3><div class="g-row">${boxes("h-", ["1", "2", "3", "4", "tabs", "head"], (v) => `display:block;width:48px;height:${v};background:var(--ds-bg-raised);box-shadow:inset 0 0 0 1px var(--ds-line-2)`)}</div>`
    + `<h3>Elevation</h3><div class="g-row">${boxes("e-", ["1", "2", "3"], (v) => `display:block;width:96px;height:56px;border-radius:var(--ds-r-3);background:var(--ds-bg-raised);box-shadow:${v}`)}</div>`
    + `<h3>Motion</h3><div class="g-motion">${["out", "in-out", "in"].map((c) => `<div class="g-track"><span class="g-dot" style="transition:transform var(--ds-d-4) var(--ds-ease-${c})"></span><code>ease-${c}</code></div>`).join("")}`
    + `${buttonHTML({ label: "Play", kind: "line", attrs: 'id="g-play"' })}</div></section>`;
}

function componentsHTML() {
  const groups = [...new Set(CASES.map((c) => c.component))];
  return groups.map((g) => {
    const rows = [...new Set(CASES.filter((c) => c.component === g).map((c) => c.variant))];
    return `<section id="c-${g}"><h2>${g}</h2><table class="g-grid"><tbody>${rows.map((v) => `<tr><th>${v}</th>${CASES
      .map((c, i) => [c, i]).filter(([c]) => c.component === g && c.variant === v)
      .map(([c, i]) => `<td><div class="g-cell" data-case="${i}">${c.html}</div><small>${c.state}</small></td>`).join("")}</tr>`).join("")}</tbody></table></section>`;
  }).join("");
}

function toolbarHTML() {
  return `<header class="g-bar"><strong>Deai DS</strong>`
    + segmentHTML({ label: "Space", items: [1, 2, 3, 4, 5, 6].map((n) => ({ value: `space-${n}`, label: String(n) })), value: "space-1", size: "sm", attrs: 'id="g-space"' })
    + segmentHTML({ label: "Scene", items: [{ value: "light", label: "Light scene" }, { value: "dark", label: "Dark scene" }], value: "light", size: "sm", attrs: 'id="g-scene"' })
    + `<label class="g-range">Contrast <input type="range" id="g-contrast" min="0" max="1" step="0.1" value="0.5"></label>`
    + segmentHTML({ label: "Motion", items: [{ value: "normal", label: "Normal" }, { value: "slow", label: "Slow ×4" }, { value: "still", label: "No movement" }], value: "normal", size: "sm", attrs: 'id="g-motion"' })
    + `</header>`;
}

/** Контраст двох кольорів CSS через піксель полотна (браузер сам переводить oklch у sRGB). */
function ratio(doc, fg, bg) {
  const c = doc.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const rgb = (col) => { c.clearRect(0, 0, 1, 1); c.fillStyle = col; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3); };
  const lum = ([r, g, b]) => [r, g, b].map((v) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; })
    .reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
  const [x, y] = [lum(rgb(fg)), lum(rgb(bg))].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

/** Намалювати вітрину в `doc` і оживити її. `env` — середовище `motion.js` (`browserEnv()`), його `scale` міняє панель. */
export function renderGallery(doc, env) {
  const root = doc.getElementById("ds-gallery");
  const html = doc.documentElement;
  const state = { still: false };
  const genv = { ...env, matchMedia: (q) => (state.still && q.includes("reduced-motion") ? { matches: true } : env.matchMedia?.(q)) };
  root.innerHTML = SPRITE + toolbarHTML() + `<main class="g-main">${tokensHTML()}${componentsHTML()}</main>`;
  const ratios = () => {
    const panel = doc.querySelector('[data-token="bg-panel"]');
    for (const el of doc.querySelectorAll("[data-ratio]")) {
      const fg = doc.querySelector(`[data-token="${el.dataset.ratio}"]`);
      el.textContent = `${ratio(doc, getComputedStyle(fg).backgroundColor, getComputedStyle(panel).backgroundColor).toFixed(1)}:1 on panel`;
    }
  };
  attachSegment(doc.getElementById("g-space"), { onChange: (v) => { html.dataset.spaceColor = v; ratios(); } }, genv);
  attachSegment(doc.getElementById("g-scene"), { onChange: (v) => { if (v === "dark") html.dataset.scene = "dark"; else delete html.dataset.scene; } }, genv);
  attachSegment(doc.getElementById("g-motion"), { onChange: (v) => {
    state.still = v === "still";
    genv.scale = v === "slow" ? 4 : 1;
    /* Знімаємо, а не ставимо 1: інакше вбудований стиль перебив би системне «менше руху» з tokens.css. */
    if (genv.scale === 4) html.style.setProperty("--ds-motion", "4"); else html.style.removeProperty("--ds-motion");
    if (state.still) html.style.setProperty("--ds-move", "0"); else html.style.removeProperty("--ds-move");
  } }, genv);
  doc.getElementById("g-contrast").addEventListener("input", (e) => { html.style.setProperty("--ds-contrast", e.target.value); ratios(); });
  doc.getElementById("g-play").addEventListener("click", () => { for (const d of doc.querySelectorAll(".g-dot")) d.classList.toggle("g-dot--end"); });
  for (const seg of root.querySelectorAll(".g-main .ds-seg")) attachSegment(seg, {}, genv);
  ratios();
  return { cases: root.querySelectorAll("[data-case]").length };
}
