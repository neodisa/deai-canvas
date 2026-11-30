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
import { menuHTML, attachMenu } from "./ds-menu.js";
import { tipHTML, mountTooltips } from "./ds-tooltip.js";
import { toastHTML, toastHostHTML, showToast } from "./ds-toast.js";
import { dialogHTML, openDialog } from "./ds-dialog.js";
import { paletteHTML, attachPalette } from "./ds-palette.js";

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

/* ───── Оверлеї (партія 1b) ───── */
const MENU_ITEMS = [
  { type: "header", label: "Page" },
  { label: "Rename", icon: "pencil", kbd: "F2", attrs: 'data-value="rename"' },
  { label: "Duplicate", icon: "copy", kbd: "⌘D", attrs: 'data-value="duplicate"' },
  { type: "check", label: "Show grid", checked: true, attrs: 'data-value="grid"' },
  { type: "sep" },
  { label: "Publish", icon: "up", disabled: true, why: "Nothing changed since last publish" },
  { label: "Delete", icon: "trash", danger: true, attrs: 'data-value="delete"' },
];
const PAL_GROUPS = [
  { label: "Go to", items: [
    { id: "flow", label: "Flow", icon: "flow", kbd: "⌥1" },
    { id: "layout", label: "Layout", icon: "layout", kbd: "⌥2" },
    { id: "overview", label: "Overview", icon: "overview", kbd: "⌥3" },
  ] },
  { label: "Page", items: [
    { id: "rename", label: "Rename page", icon: "pencil" },
    { id: "duplicate", label: "Duplicate page", icon: "copy" },
    { id: "publish", label: "Publish", icon: "up", hint: "to Vercel" },
  ] },
];
const PAL_EMPTY = "No commands found";
/** Фільтр вітрини: підрядок без регістру (у застосунку — `filterActions` з `shell-palette.js`). */
const palFilter = (query, groups) => {
  const q = query.trim().toLowerCase();
  return q ? groups.map((g) => ({ ...g, items: g.items.filter((it) => it.label.toLowerCase().includes(q)) })) : groups;
};
/** Статичний показ у потоці сторінки: меню без `popover` (інакше його не видно), діалог відкритий немодально. */
const inline = (html) => html.replace(' popover="auto"', "");
const opened = (html) => html.replace("<dialog ", "<dialog open ");

function overlayCases() {
  const menu = (n) => inline(menuHTML({ id: `g-case-menu-${n}`, label: "Page actions", items: MENU_ITEMS }));
  const dialog = (n, opts) => opened(dialogHTML({ id: `g-case-dialog-${n}`, closeLabel: "Close", ...opts }));
  const palette = (n, query, groups) => paletteHTML({ id: `g-case-pal-${n}`, label: "Commands", placeholder: "Type a command or search…",
    query, groups, emptyText: PAL_EMPTY });
  const toast = toastHTML({ text: "Page deleted", action: "Undo", closeLabel: "Dismiss" });
  return [
    { component: "menu", variant: "items", state: "rest", html: menu(1) },
    { component: "menu", variant: "items", state: "hover", html: menu(2).replace('tabindex="-1"', 'tabindex="-1" data-ds-force="hover"') },
    { component: "menu", variant: "items", state: "focus", html: menu(3).replace('tabindex="-1"', 'tabindex="-1" data-ds-force="focus"') },
    { component: "tooltip", variant: "plain", state: "rest", html: tipHTML({ text: "Inspect" }) },
    { component: "tooltip", variant: "kbd", state: "rest", html: tipHTML({ text: "Search", kbd: "⌘K" }) },
    { component: "toast", variant: "plain", state: "rest", html: toastHTML({ text: "Page published", closeLabel: "Dismiss" }) },
    { component: "toast", variant: "action", state: "rest", html: toast },
    { component: "toast", variant: "in host", state: "rest", html: toastHostHTML().replace("></div>", `>${toast}</div>`) },
    { component: "dialog", variant: "default", state: "rest", html: dialog(1, { title: "Rename page",
      bodyHTML: fieldHTML({ label: "Page name", value: "Budgets" }),
      actions: [{ label: "Cancel", value: "cancel" }, { label: "Rename", kind: "primary", value: "rename" }] }) },
    { component: "dialog", variant: "danger", state: "rest", html: dialog(2, { title: "Delete page?",
      bodyHTML: "<p>“Budgets” and its 3 iterations will be deleted. This can’t be undone.</p>",
      actions: [{ label: "Cancel", value: "cancel" }, { label: "Delete", kind: "danger", value: "delete" }] }) },
    { component: "dialog", variant: "wide", state: "rest", html: dialog(3, { title: "Publish", width: 560,
      bodyHTML: "<p>The page goes to Vercel with its current iteration. Comments stay private.</p>",
      actions: [{ label: "Cancel", value: "cancel" }, { label: "Publish", kind: "primary", value: "publish" }] }) },
    { component: "palette", variant: "results", state: "rest", html: palette(1, "", PAL_GROUPS) },
    { component: "palette", variant: "query", state: "rest", html: palette(2, "pa", palFilter("pa", PAL_GROUPS)) },
    { component: "palette", variant: "empty", state: "rest", html: palette(3, "zebra", palFilter("zebra", PAL_GROUPS)) },
  ];
}

export const CASES = Object.freeze([...buttonCases(), ...tagCases(), ...fieldCases(), ...segmentCases(), ...overlayCases()]);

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

/** Живий розділ: меню, тултіпи, тости, діалог і палітра з настоящим фокусом і клавіатурою. */
function liveHTML() {
  return `<section id="live"><h2>Live</h2><p class="g-note">Real focus, keyboard and timing. Hover any icon button for a tooltip; ⌘K opens the palette.</p>`
    + `<div class="g-row">`
    + buttonHTML({ label: "Page actions", icon: "dots", kind: "line", attrs: 'id="g-menu-btn"' })
    + menuHTML({ id: "g-menu", label: "Page actions", items: MENU_ITEMS })
    + buttonHTML({ label: "Show toast", kind: "line", attrs: 'id="g-toast-btn"' })
    + buttonHTML({ label: "Toast with action", kind: "line", attrs: 'id="g-toast-act"' })
    + buttonHTML({ label: "Delete page…", kind: "danger", attrs: 'id="g-dialog-btn"' })
    + buttonHTML({ label: "Command palette", icon: "search", kind: "line", kbd: "⌘K", attrs: 'id="g-pal-btn"' })
    + buttonHTML({ label: "Inspect", icon: "inspect", iconOnly: true, kind: "ghost", kbd: "I", attrs: 'id="g-tip-btn"' })
    + `<span class="g-trunc" id="g-trunc" data-tip-overflow>Quarterly budget review — final numbers for the board</span>`
    + `</div><p class="g-out" id="g-out" aria-live="polite"></p>`
    + dialogHTML({ id: "g-dialog", title: "Delete page?", closeLabel: "Close",
      bodyHTML: "<p>“Budgets” and its 3 iterations will be deleted. This can’t be undone.</p>",
      actions: [{ label: "Cancel", value: "cancel" }, { label: "Delete", kind: "danger", value: "delete" }] })
    + dialogHTML({ id: "g-pal-dialog", label: "Command palette", width: 560,
      bodyHTML: paletteHTML({ id: "g-pal", label: "Commands", placeholder: "Type a command or search…", groups: PAL_GROUPS, emptyText: PAL_EMPTY }) })
    + toastHostHTML({ attrs: 'id="g-toasts"' })
    + "</section>";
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

/** Оживити оверлеї вітрини. Що сталося — пише в `#g-out` (його читає живий тест). */
function attachLive(doc, genv) {
  const out = doc.getElementById("g-out");
  const say = (text) => { out.textContent = text; };
  attachMenu(doc.getElementById("g-menu-btn"), doc.getElementById("g-menu"), {
    onSelect: ({ value, checked }) => say(`Menu: ${value}${checked == null ? "" : ` ${checked}`}`),
  });
  const host = doc.getElementById("g-toasts");
  doc.getElementById("g-toast-btn").addEventListener("click", () => showToast(host, { text: "Page published", closeLabel: "Dismiss" }, genv));
  doc.getElementById("g-toast-act").addEventListener("click", () => showToast(host,
    { text: "Page deleted", action: "Undo", closeLabel: "Dismiss", onAction: () => say("Toast: undo") }, genv));
  const dialog = doc.getElementById("g-dialog");
  doc.getElementById("g-dialog-btn").addEventListener("click", async () => say(`Dialog: ${await openDialog(dialog)}`));
  const palDialog = doc.getElementById("g-pal-dialog");
  const pal = attachPalette(palDialog.querySelector(".ds-pal"),
    { groups: PAL_GROUPS, filter: palFilter, emptyText: PAL_EMPTY, onRun: (id) => palDialog.close(id) }, genv);
  const openPal = async () => {
    if (palDialog.open) return;
    palDialog.querySelector(".ds-pal__input").value = "";
    pal.refresh();
    const id = await openDialog(palDialog);
    if (id) say(`Palette: ${id}`);
  };
  doc.getElementById("g-pal-btn").addEventListener("click", openPal);
  doc.addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); openPal(); }
  });
  for (const p of doc.querySelectorAll(".g-main [data-case] .ds-pal")) {
    attachPalette(p, { groups: PAL_GROUPS, filter: palFilter, emptyText: PAL_EMPTY }, genv);
  }
  mountTooltips(doc, genv);
}

/** Намалювати вітрину в `doc` і оживити її. `env` — середовище `motion.js` (`browserEnv()`), його `scale` міняє панель. */
export function renderGallery(doc, env) {
  const root = doc.getElementById("ds-gallery");
  const html = doc.documentElement;
  const state = { still: false };
  const genv = { ...env, matchMedia: (q) => (state.still && q.includes("reduced-motion") ? { matches: true } : env.matchMedia?.(q)) };
  root.innerHTML = SPRITE + toolbarHTML() + `<main class="g-main">${tokensHTML()}${componentsHTML()}${liveHTML()}</main>`;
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
  attachLive(doc, genv);
  ratios();
  return { cases: root.querySelectorAll("[data-case]").length };
}
