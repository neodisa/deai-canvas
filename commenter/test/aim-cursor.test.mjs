import assert from "node:assert/strict";
import { AIM_HOT, AIM_TEAM_SVG, aimCursorCss, aimCursorSvg } from "../src/aim-cursor.js";
import { LOGO_OUTLINE, LOGO_WINDOW } from "../src/logo-pin.js";

const TEAM = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path d="M1.75 22.25V12A10.25 10.25 0 1 1 12 22.25Z" fill="#181818" stroke="#FDFDFD" stroke-width="1.5" stroke-linejoin="round"/><path d="M12 8.25v7.5M8.25 12h7.5" stroke="#FDFDFD" stroke-width="1.6" stroke-linecap="round"/></svg>';
assert.equal(AIM_TEAM_SVG, TEAM, "бульбашка команди — дослівно зі спеки, розд. 4");
assert.equal(aimCursorSvg("project"), TEAM);
const a = aimCursorSvg("local");
assert.ok(a.startsWith('<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><g transform="translate(1.25 1.25) scale(0.07597)">'));
assert.ok(a.includes(`d="${LOGO_OUTLINE}"`) && a.includes(`d="${LOGO_WINDOW}"`), "марка агента — зі сталих");
assert.ok(a.includes('fill="#181818" stroke="#FDFDFD" stroke-width="19.74" stroke-linejoin="round" paint-order="stroke"'));
assert.ok(a.includes(`<path d="${LOGO_WINDOW}" fill="#FDFDFD"/>`));
assert.deepEqual(AIM_HOT, { project: [2, 22], local: [7, 23] });
assert.equal(aimCursorSvg("x"), "", "невідомий адресат — нічого");
assert.equal(aimCursorCss("x"), "crosshair");
assert.match(aimCursorCss("local"), /^url\("data:image\/svg\+xml,[^"]+"\) 7 23, crosshair$/);
assert.match(aimCursorCss("project"), /\) 2 22, crosshair$/);
assert.ok(!aimCursorCss("project").includes("<"), "SVG у URL закодовано");
