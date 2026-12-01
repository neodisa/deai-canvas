/* Agent mark. Port of the flow-v6 prototype agent-live.js, version 4: the logo frame, one eye, and the tab at the
 * bottom as a hand, moved by keyframe tracks. In 'hybrid' the hand is a capsule on a rail round the outline.
 *
 * Differences from the prototype:
 *   - ES module with no work at import time (importable in node --test); the DOM is touched only inside functions.
 *   - Lazy animator: nothing is subscribed or scheduled until mountMarks() meets a mark. The loop stops by itself
 *     after a few empty ticks and unsubscribes (detach); disposeAgentMarks() does it at once when no marks are left.
 *   - Test hooks (__setNow, __setStill, __clocks, __animState, __reset).
 *
 * API
 *   agentMark(state, size, key)      -> SVG markup (variant MARK_VARIANT). Unknown state throws.
 *   agentMarkConcept(variant, ...)   -> the same for 'hybrid' | 'gaze' | 'roll' | 'frame'.
 *   agentMarkSlot(state, size, key)  -> a stable empty slot; put it in a template and call mountMarks(root) after
 *                                       every innerHTML write: the slot string never changes, so re-renders are cheap.
 *   mountMarks(root), disposeAgentMarks(root)
 *
 * States: appear, idle, scan, note, work, think, write, search, fix, draw, ask, done, error, off. MARK_STATES lists
 * the four the panel uses; every state above is accepted. work takes turns: think, write, search, fix, draw; each of
 * the five also loops on its own. 'hammer' was removed: it is an alias of idle (the root says idle).
 *
 * Clock: a mark rendered again with the same key and state keeps its animation clock, so innerHTML re-renders do not
 * restart it. A new state on the same key blends from the pose on screen. Marks without a key restart on insertion.
 * Reduced motion (prefers-reduced-motion: reduce, or <html data-am-still>) shows each state's static pose.
 *
 * Colour: everything follows currentColor.
 *   --am-eye             eye paint                        default currentColor
 *   --am-frame           frame and hand paint             default currentColor
 *   --am-frame-opacity   frame and hand opacity           default .6
 *   --am-off-opacity     opacity of the whole mark, off   default .5
 */
import { esc } from './esc.js';

export const MARK_STATES = ['idle', 'ask', 'work', 'done'];
export const MARK_VARIANT = 'hybrid';
export function agentMarkVariant() { return MARK_VARIANT; }

var SVGNS = 'http://www.w3.org/2000/svg';

// Logo.svg geometry, 283 x 283 viewBox. Outline + aperture make the frame (even-odd); INSET is the white eye.
var OUTLINE = 'M223.395 0C232.28 0 239.552 6.84629 245.835 13.1289L274.506 41.8C279.945 47.2386 283 54.6149 283 62.3061V226.607C283 242.624 270.016 255.607 254 255.607H138.696C131.132 255.607 125 261.739 125 269.304C125 276.868 118.868 283 111.304 283H76.98C69.2887 283 61.9124 279.945 56.4739 274.506L8.49389 226.526C3.05534 221.088 0 213.711 0 206.02V59.7876C0 52.0963 3.05535 44.72 8.4939 39.2815L39.2815 8.4939C44.72 3.05535 52.0963 0 59.7876 0H223.395Z';
var APERTURE = 'M71.0156 58C63.8359 58 58.0156 63.8203 58.0156 71V185C58.0156 192.18 63.8359 198 71.0156 198H212.108C219.288 198 225.108 192.18 225.108 185V71C225.108 63.8203 219.288 58 212.108 58H71.0156Z';
var INSET = 'M114.988 110.201C114.988 107.959 116.806 106.142 119.048 106.142H163.106C165.348 106.142 167.166 107.959 167.166 110.201V145.799C167.166 148.041 165.348 149.859 163.106 149.859H119.048C116.806 149.859 114.988 148.041 114.988 145.799V110.201Z';
// The tab under the frame is the hand. The body loses the tab: its bottom runs straight to the chamfer.
var TAB = 'H138.696C131.132 255.607 125 261.739 125 269.304C125 276.868 118.868 283 111.304 283H76.98C69.2887 283 61.9124 279.945 56.4739 274.506L8.49389 226.526';
var BODY = OUTLINE.replace(TAB, 'H37.575L8.49389 226.526') + APERTURE;

// The hand, as 8 cubic segments in two forms so one morphs into the other (pose field hm, 0..1).
// DOCK: the tab plus a root hidden in the bottom bar, so body + hand at rest is the logo, pixel for pixel.
// FREE: a whole capsule of the same size, for when the hand leaves its slot.
function seg(a, b) { return [a[0] + (b[0] - a[0]) / 3, a[1] + (b[1] - a[1]) / 3, a[0] + (b[0] - a[0]) * 2 / 3, a[1] + (b[1] - a[1]) * 2 / 3, b[0], b[1]]; }
var DOCK = { p0: [46, 236], s: [
  seg([46, 236], [37.575, 255.607]), seg([37.575, 255.607], [56.4739, 274.506]),
  [61.9124, 279.945, 69.2887, 283, 76.98, 283], seg([76.98, 283], [111.304, 283]),
  [118.868, 283, 125, 276.868, 125, 269.304], [125, 261.739, 131.132, 255.607, 138.696, 255.607],
  seg([138.696, 255.607], [138.696, 236]), seg([138.696, 236], [46, 236])
] };
// 84 x 34, about the tab's own area, so the hand keeps its weight when it leaves the slot.
var K = 9.39;                      // 0.552 x the capsule radius 17
var FREE = { p0: [65, 245], s: [
  [65 - K, 245, 48, 262 - K, 48, 262], [48, 262 + K, 65 - K, 279, 65, 279],
  seg([65, 279], [90, 279]), seg([90, 279], [115, 279]),
  [115 + K, 279, 132, 262 + K, 132, 262], [132, 262 - K, 115 + K, 245, 115, 245],
  seg([115, 245], [90, 245]), seg([90, 245], [65, 245])
] };
var CAP = 25;                      // half the distance between the capsule's cap centres
// PALM: the lifted hand opens into a mitten at its far end (it waves with it, or strikes with it as a fist);
// the same 8 segments, the back cap where the capsule has it, so the shoulder does not move.
var PALM = { p0: [57, 228], s: [
  [36.5, 228, 24, 240.9, 24, 262], [24, 283.1, 36.5, 296, 57, 296],
  [80, 296, 88, 279, 98, 279], seg([98, 279], [115, 279]),
  [124.39, 279, 132, 271.39, 132, 262], [132, 252.61, 124.39, 245, 115, 245],
  seg([115, 245], [98, 245]), [88, 245, 80, 228, 57, 228]
] };
// THUMB: a short thick capsule out of the palm's top edge, leaning forward, grown from its base A (pose field ht).
var THUMB = (function () {
  var A = [78, 236], B = [66, 212], r = 12, k = .552 * r, len = Math.sqrt(144 + 576);
  var d = [(B[0] - A[0]) / len, (B[1] - A[1]) / len], n = [-d[1], d[0]];
  var P = function (c, a, b) { return [c[0] + n[0] * a + d[0] * b, c[1] + n[1] * a + d[1] * b]; };
  var l = function (p, q, t) { return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]; };
  var p0 = P(A, r, 0), q1 = P(B, r, 0), q2 = P(B, -r, 0), p3 = P(A, -r, 0);
  return { A: A, p0: p0, s: [[l(p0, q1, 1 / 3), l(p0, q1, 2 / 3), q1], [P(B, r, k), P(B, k, r), P(B, 0, r)],
    [P(B, -k, r), P(B, -r, k), q2], [l(q2, p3, 1 / 3), l(q2, p3, 2 / 3), p3],
    [P(A, -r, -k), P(A, -k, -r), P(A, 0, -r)], [P(A, k, -r), P(A, r, -k), p0]] };
})();
// The rail: the line the free hand's cap centres run on, round the outside of the frame at the depth the hand
// has under its slot (6.4 out from the edge, so the capsule is always 7 units tucked into the body).
// Bottom edge leftwards, bottom-left chamfer, left side up, top-left chamfer, top edge.
var RAIL = [[140, 262], [34.927, 262], [-6.393, 220.68], [-6.393, 45.127], [45.127, -6.393], [240, -6.393]];
var EC = [141.08, 128];            // eye centre = centre of the logo inset
var BC = [141.5, 141.5];           // body centre for the 'frame' variant
var HB = [141.5, 210];             // 'hybrid' body anchor: low, so squash sits on the base
var BR = [283, 283];               // 'hybrid' leans away from the hand towards this corner (pose field bs)
var LAG = 70;                      // ms the 'hybrid' body trails the eye
var HC = [90, 262];                // hand pivot, middle of the tab
var WRIST = [115, 262];            // the hand lifts and waves around its back cap (hand coordinates)
// Eye boxes in logo units. 'gaze' and 'hybrid' use a larger soft eye; 'roll' and 'frame' keep the logo inset.
var EYE = { hybrid: [64, 42], gaze: [64, 42], roll: [52.18, 43.72], frame: [52.18, 43.72] };
var GAZE_EYE = '<rect class="aml-eye" x="109.08" y="107" width="64" height="42" rx="16"';
var MIN_EYE_PX = 1.15;             // an eye never gets thinner than this on screen (blinks, closed lids)
var BLEND = 140;                   // ms to blend from the pose on screen into a new state

var STATES = {
  appear: { loop: false },
  idle: { loop: true },
  scan: { loop: true },
  note: { loop: true },
  work: { loop: true },
  think: { loop: true },
  search: { loop: true },
  fix: { loop: true },
  draw: { loop: true },
  write: { loop: true },
  ask: { loop: false },   // holds, then re-nudges from its loop frame
  done: { loop: false },
  error: { loop: false },
  off: { loop: false }
};

// Pose: x, y (logo units), sx, sy, angle (deg), flex (frame bend), insertY (eye inside the frame), close (0..1 lid),
// hand: hx, hy, ha, hs (offset, tilt, scale around HC), hw (lift/wave around the back cap), hm (0 docked tab .. 1 capsule),
// hp (how far the free hand has slid along the rail, logo units), hd (how deep it is tucked in from the rail),
// hf (0 capsule .. 1 open palm at the far end), ht (0 .. 1 thumb out; a palm without the thumb is a fist),
// bs ('hybrid' body scale towards BR).
// gaze/roll/hybrid move the eye; frame moves the body; hybrid's body follows the eye on its own.
// Row: [ms, pose, arc, loopFromHere]; arc lifts the move into that pose, in logo units.
var L = 1;
function ext(a, b) { var o = {}, k; for (k in a) o[k] = a[k]; for (k in b) o[k] = b[k]; return o; }
function amp(p, f) { var o = {}; for (var k in p) o[k] = k === 'sx' || k === 'sy' ? 1 + (p[k] - 1) * f : p[k] * f; return o; }

var TRACKS = {
  gaze: {
    appear: [
      [0, { sx: .72, sy: .49, y: 11, hy: -10 }],
      [125, { sx: .96, sy: .48, y: 12, hy: -10 }],
      [320, { sx: .92, sy: 1.38, y: -15, hy: 3 }],
      [485, { sx: 1.14, sy: .85, y: 5, hy: -1 }],
      [685, {}]
    ],
    idle: [
      [0, {}], [580, {}], [660, { sx: 1.04, sy: .43 }], [805, { sy: 1.06, y: -3 }], [980, {}],
      [3600, {}], [3920, { x: 15, y: -2 }], [5200, { x: 15, y: -2 }], [5520, {}],
      [6500, {}], [6580, { hy: 3, ha: -3 }], [6680, {}], [6760, { hy: 3, ha: -3 }], [6880, {}],
      [8300, {}], [8380, { sx: 1.04, sy: .43 }], [8520, { sy: 1.05, y: -2 }], [8700, {}], [9700, {}]
    ],
    scan: [
      [0, { x: -38, y: -4, sx: .96, sy: 1.07 }],
      [610, { x: -38, y: -4, sx: .96, sy: 1.07 }],
      [760, { x: 39, y: -9, sx: .92, sy: 1.12 }, 12],
      [910, { x: 35, y: -5 }],
      [1490, { x: 35, y: -5 }],
      [1700, { x: 5, y: 19, sx: 1.16, sy: .68 }],
      [2270, { x: 5, y: 19, sx: 1.16, sy: .68 }],
      [2540, { x: -38, y: -4, sx: .96, sy: 1.07 }, 7]
    ],
    press: [
      [0, {}],
      [110, { y: 20, sx: 1.24, sy: .53, hy: 3 }],
      [205, { y: -23, sx: .89, sy: 1.22, hy: -3 }],
      [300, { y: 17, sx: 1.2, sy: .57, hy: 3 }],
      [405, { y: -13, sx: .94, sy: 1.14 }],
      [585, {}]
    ],
    ask: [
      [0, {}], [100, { sy: .71, y: 8 }],
      [290, { x: 17, y: -31, sx: .83, sy: 1.33, angle: -8 }],
      [490, { x: 14, y: -25, sx: .91, sy: 1.16, angle: -4 }, 0, L],
      [2900, { x: 14, y: -25, sx: .91, sy: 1.16, angle: -4 }],
      [3010, { x: 14, y: -18, sx: .98, sy: .96, angle: -3, hy: 3, ha: -3 }],
      [3170, { x: 15, y: -32, sx: .86, sy: 1.28, angle: -7 }],
      [3380, { x: 14, y: -25, sx: .91, sy: 1.16, angle: -4 }]
    ],
    done: [
      [0, {}], [110, { y: 14, sx: 1.15, sy: .68, hy: 2 }],
      [300, { y: -30, sx: .94, sy: 1.22, angle: -8, hy: -8, ha: -6 }],
      [465, { y: 3, sx: 1.29, sy: .5, hy: 4, ha: 2 }],
      [690, { y: -6, sx: 1.22, sy: .58 }]
    ],
    error: [
      [0, {}], [70, { x: -10, hx: -4 }], [140, { x: 9, hx: 4 }], [210, { x: -6, hx: -2 }],
      [290, { x: 1, y: -6, sx: .88, sy: 1.05 }],
      [470, { y: 27, sx: .92, sy: .5, angle: 8, hy: 4, ha: 8 }],
      [800, { y: 23, sx: .96, sy: .64, angle: 7, hy: 3, ha: 7 }]
    ],
    off: [[0, { y: 4, close: .82 }]]
  },
  roll: {
    appear: [
      [0, { sx: .53, sy: .53, angle: -35, y: 13, hy: -10 }],
      [340, { sx: 1.16, sy: 1.09, angle: 11, y: -7, hy: 3 }, 19],
      [515, { sx: 1.02, sy: .9, angle: -4, y: 4, hy: -1 }], [730, {}]
    ],
    idle: [
      [0, {}], [780, {}], [1020, { y: -5, angle: 14 }], [1250, {}],
      [3300, {}], [3380, { hy: 3, ha: -3 }], [3480, {}], [3560, { hy: 3, ha: -3 }], [3680, {}], [5720, {}]
    ],
    scan: [
      [0, { x: -31, y: -6, angle: -12 }],
      [680, { x: -31, y: -6, angle: -12 }],
      [1030, { x: 33, y: -7, angle: 12 }, 5],
      [1690, { x: 33, y: -7, angle: 12 }],
      [1960, { y: 15, sx: 1.1, sy: .8 }],
      [2320, { y: 15, sx: 1.1, sy: .8 }],
      [2720, { x: -31, y: -6, angle: -12 }]
    ],
    press: [
      [0, {}],
      [200, { x: -30, y: 10, angle: -8, sx: 1.1, sy: .87 }],
      [585, { x: 30, y: 10, angle: 91, sx: .88, sy: 1.1, hx: 6, ha: 4 }, 36],
      [735, { x: 27, y: 7, angle: 84 }],
      [1000, { x: 27, y: 7, angle: 84 }],
      [1375, { x: -31, y: 12, angle: -11, sx: 1.14, sy: .84, hx: -4, ha: -4 }, 35],
      [1560, { x: -30, y: 10, angle: -8, sx: 1.1, sy: .87 }],
      [1760, {}]
    ],
    ask: [
      [0, {}], [140, { y: 5, angle: -10 }],
      [325, { x: 10, y: -26, angle: 35, sx: 1.08, sy: 1.08 }],
      [535, { x: 8, y: -20, angle: 24 }, 0, L],
      [2900, { x: 8, y: -20, angle: 24 }],
      [3030, { x: 8, y: -13, angle: 16, hy: 3, ha: -3 }],
      [3200, { x: 9, y: -28, angle: 33, sx: 1.05, sy: 1.05 }],
      [3400, { x: 8, y: -20, angle: 24 }]
    ],
    done: [
      [0, {}], [120, { y: 10, sx: 1.14, sy: .68, hy: 2 }],
      [410, { y: 5, angle: 90, sx: .84, sy: 1.17, hy: -8, ha: -6 }, 36],
      [550, { y: 2, angle: 79, hy: 4, ha: 2 }], [745, { y: -4, angle: 90 }]
    ],
    error: [
      [0, {}], [70, { x: -9, angle: -6, hx: -4 }], [140, { x: 8, angle: 6, hx: 4 }], [210, { x: -5, angle: -3, hx: -2 }],
      [290, { y: -7, angle: 15 }],
      [440, { y: 21, angle: -24, sx: .79, sy: .7, hy: 4, ha: 8 }],
      [790, { y: 14, angle: -12, sx: .88, sy: .88, hy: 3, ha: 7 }]
    ],
    off: [[0, { y: 4, close: .82 }]]
  },
  frame: {
    appear: [
      [0, { sx: .77, sy: .71, y: 16, flex: -10, insertY: -10, hy: -10 }],
      [130, { sx: .88, sy: .7, y: 22, flex: -16, insertY: 2, hy: -10 }],
      [360, { sx: 1.06, sy: 1.12, y: -11, angle: -4, flex: 12, insertY: 11, hy: 3 }],
      [535, { sx: 1.05, sy: .94, y: 7, angle: 2, flex: -6, insertY: -6, hy: -1 }],
      [780, {}]
    ],
    idle: [
      [0, {}], [680, {}],
      [940, { sx: 1.026, sy: .954, y: 5, flex: -4, insertY: -4 }],
      [1220, {}],
      [3500, {}], [3580, { hy: 3, ha: -3 }], [3680, {}], [3760, { hy: 3, ha: -3 }], [3880, {}], [6120, {}]
    ],
    scan: [
      [0, { angle: -9, x: -10, y: 5, flex: -5, insertY: -4 }],
      [590, { angle: -9, x: -10, y: 5, flex: -5, insertY: -4 }],
      [850, { angle: 10, x: 11, y: 4, flex: 6, insertY: -4 }, 8],
      [1440, { angle: 10, x: 11, y: 4, flex: 6, insertY: -4 }],
      [1710, { sx: 1.07, sy: .9, y: 11, flex: -6, insertY: 13 }],
      [2280, { sx: 1.07, sy: .9, y: 11, flex: -6, insertY: 13 }],
      [2590, { angle: -9, x: -10, y: 5, flex: -5, insertY: -4 }]
    ],
    press: [
      [0, {}],
      [190, { sx: 1.14, sy: .8, y: 19, flex: -14, insertY: 12, hy: 3 }],
      [335, { sx: .93, sy: 1.13, y: -13, flex: 12, insertY: 9, hy: -3 }],
      [490, { sx: 1.08, sy: .9, y: 12, flex: -8, insertY: -10, hy: 2 }],
      [635, { sx: .98, sy: 1.03, y: -3, flex: 4, insertY: 3 }],
      [780, {}]
    ],
    ask: [
      [0, {}], [120, { sx: 1.04, sy: .92, y: 7, flex: -5 }],
      [315, { sx: .98, sy: 1.08, y: -8, angle: 10, flex: 5, insertY: -18 }],
      [560, { sx: .99, sy: 1.03, y: -4, angle: 7, flex: 3, insertY: -13 }, 0, L],
      [2900, { sx: .99, sy: 1.03, y: -4, angle: 7, flex: 3, insertY: -13 }],
      [3030, { sx: 1.03, sy: .95, y: 3, angle: 5, flex: -3, insertY: -9, hy: 3, ha: -3 }],
      [3200, { sx: .98, sy: 1.06, y: -8, angle: 9, flex: 4, insertY: -17 }],
      [3380, { sx: .99, sy: 1.03, y: -4, angle: 7, flex: 3, insertY: -13 }]
    ],
    done: [
      [0, {}], [150, { sx: 1.1, sy: .82, y: 17, flex: -12, insertY: 5, hy: 2 }],
      [345, { sx: .97, sy: 1.08, y: -38, angle: -8, flex: 10, insertY: 13, hy: -8, ha: -6 }],
      [505, { sx: 1.08, sy: .88, y: 13, angle: 4, flex: -8, insertY: -12, hy: 4, ha: 2 }],
      [700, { y: -4, angle: -1, insertY: -3 }],
      [865, { insertY: -5, close: .3 }]
    ],
    error: [
      [0, {}], [70, { x: -9, angle: -3, hx: -4 }], [140, { x: 8, angle: 3, hx: 4 }], [210, { x: -5, angle: -2, hx: -2 }],
      [290, { sx: 1.02, sy: 1.04, y: -7, angle: -4, flex: 6, insertY: 8 }],
      [480, { sx: .89, sy: .81, y: 18, angle: 7, flex: -10, insertY: 6, hy: 4, ha: 8 }],
      [820, { sx: .95, sy: .94, y: 8, angle: 4, flex: -5, insertY: 8, hy: 3, ha: 7 }]
    ],
    off: [[0, { insertY: 4, close: .82 }]]
  }
};

// ---- generated hand states ------------------------------------------------------------------------------
var LOOK = {
  gaze: {
    hand: { x: -18, y: 16, sx: 1.06, sy: .8 }, up: { x: 6, y: -17, sx: .92, sy: 1.14 }, follow: 2.4
  },
  roll: {
    hand: { x: -14, y: 14, angle: -16 }, up: { x: 6, y: -14, angle: 12 }, follow: 2
  },
  frame: {
    hand: { angle: -4, x: -3, insertY: 10 }, up: { angle: 3, y: -3, insertY: -14 }, follow: 0
  }
};
LOOK.hybrid = LOOK.gaze;

// The free hand is a whole capsule that slides along the rail (hp) and is always tucked into the body; at a
// station it lifts around its back cap (hw), like a limb from a shoulder. bs leans the body away a little so a
// lifted hand stays in the box. The cap centres are 50 apart; hp 0 is the capsule right under its slot.
// While it slides it sits 2 units further out than in the slot (hd -2): 9 units in the body, 25 out.
var OUT = { hm: 1, bs: .985 };                    // out of the slot, already whole, still under it
var TOP = { hp: 326, hd: -2, hm: 1, bs: .95 };    // back cap on the top-left chamfer, the hand along it
var CROWN = { hp: 394, hd: -2, hm: 1, bs: .94 };   // lying on the top edge by the corner
var BROW = { hp: 458, hd: -2, hm: 1, bs: .94 };    // lying on the top edge over the eye
var SIDE_LO = { hp: 140, hd: -2, hm: 1, bs: .96 }, SIDE_HI = { hp: 300, hd: -2, hm: 1, bs: .95 };
// TOP with the hand lifted: an open palm, a little smaller; the body leans back to make room for it.
var TOPL = ext(TOP, { bs: .84, hf: 1, ht: 1 });
var UP = -90;                                     // hw at TOP: the hand straight out of the chamfer, up and left
// A lifted hand: turned round its back cap by hw, the shoulder tucked deeper into the body.
function lift(st, hw, more) { return ext(ext(st, { hw: hw, hd: 9 }), more || {}); }

// Slide from the slot to the top corner and lift the hand, from t0. eyes: at the slot, on the way, up top.
function walkUp(t0, e1, e2, e3) {
  return [[t0 + 80, ext(e1, OUT)], [t0 + 400, ext(e2, TOP)], [t0 + 560, ext(e3, lift(TOPL, UP + 6))]];
}
function walkDown(t0, e) {
  return [[t0 + 120, ext(e, TOP)], [t0 + 440, ext(e, OUT)], [t0 + 540, ext(e, {})]];
}
function waves(t0, e, list, step) {
  return list.map(function (w, i) { return [t0 + i * step, ext(e, lift(TOPL, UP + w))]; });
}
var E_DOWN = { x: -16, y: 12, sx: 1.04, sy: .9 }, E_LEFT = { x: -26, y: -2 }, E_UPL = { x: -20, y: -16, sx: .92, sy: 1.14 };
var E_YOU = { x: 6, y: -14, sx: .92, sy: 1.14 }, E_JOY = { x: 4, y: -6, sx: 1.22, sy: .58 };

// hybrid ask: the hand slides up, waves at you, stays raised and waves again now and then.
function askWalk() {
  return [[0, {}]].concat(walkUp(0, E_DOWN, E_LEFT, E_UPL), waves(660, E_YOU, [11, -10, 10, -4], 140),
    [[1220, ext(E_YOU, lift(TOPL, UP)), 0, L], [3000, ext(E_YOU, lift(TOPL, UP))]], waves(3140, E_YOU, [11, -10, 9, 0], 150));
}
// hybrid appear: the pop-in, then a hello wave over the corner, then back to the slot.
function appearWalk(base) {
  return base.concat(walkUp(685, E_DOWN, E_LEFT, E_YOU), waves(1340, E_YOU, [11, -10, 10, 0], 140), walkDown(1900, E_YOU));
}
// hybrid done: the hop, a happy wave with a squint, then the hand goes home and the squint stays.
function doneWalk() {
  return [[0, {}], [110, { y: 14, sx: 1.15, sy: .68, hy: 2 }], [300, ext({ y: -30, sx: .94, sy: 1.22, angle: -8 }, OUT)],
    [420, ext({ y: 3, sx: 1.29, sy: .5 }, OUT)], [700, ext(E_JOY, TOP)], [810, ext(E_JOY, lift(TOPL, UP + 11))]]
    .concat(waves(930, E_JOY, [-10, 10, 0], 140), walkDown(1220, E_JOY));
}
// ---- work bouts (owner, 30.11: more kinds of work; the hammer is gone) ----
var E_UP = { x: 16, y: -20, sx: .96, sy: 1.1 }, E_TOPL = { x: -12, y: -22, sx: .9, sy: 1.12 };
// think: the hand goes up and scratches the top of the head, the eye looks up and away, blinks slowly.
function thinkBout() {
  var rows = [[0, {}], [80, ext(E_DOWN, OUT)], [560, ext(E_TOPL, CROWN)]], t = 640;
  for (var i = 0; i < 8; i++, t += 85) {
    rows.push([t, ext(ext(E_TOPL, { sy: i % 2 ? 1.02 : 1.12 }), ext(CROWN, { hp: CROWN.hp + (i % 2 ? 10 : -8), hd: i % 2 ? -1 : -3 }))]);
  }
  rows.push([t + 120, ext(E_UP, CROWN)], [t + 900, ext(E_UP, CROWN)], [t + 980, ext(E_UP, ext(CROWN, { close: .92 }))],
    [t + 1100, ext(E_UP, CROWN)], [t + 1500, ext(E_UP, CROWN)], [t + 1980, ext(E_DOWN, OUT)], [t + 2080, {}]);
  return rows;
}
// search: the hand lies over the eye like a visor, the eye squints far to one side, then the other.
function searchBout() {
  var V = ext(BROW, { hw: 7 }), FAR_L = { x: -38, y: -4, sx: 1.04, sy: .74 }, FAR_R = { x: 38, y: -4, sx: 1.04, sy: .74 };
  return [[0, {}], [80, ext(E_DOWN, OUT)], [640, ext(E_UP, BROW)], [780, ext({ y: -4, sy: .78 }, V)],
    [1020, ext(FAR_L, V)], [1700, ext(FAR_L, V)], [1960, ext(FAR_R, V)], [2640, ext(FAR_R, V)],
    [2860, ext({ y: -4, sy: .78 }, V)], [3000, ext({ y: -4 }, BROW)], [3560, ext(E_DOWN, OUT)], [3660, {}]];
}
// fix: the hand rubs fast back and forth under the frame like an eraser, the eye squints at it; a small hop when done.
function fixBout() {
  var LOOKD = { x: -6, y: 18, sx: 1.08, sy: .68 }, rows = [[0, {}], [80, ext(E_DOWN, OUT)], [200, ext(LOOKD, ext(OUT, { hp: 22, hd: -1 }))]], t = 280;
  for (var i = 0; i < 10; i++, t += 70) {
    rows.push([t, ext(ext(LOOKD, { x: i % 2 ? -2 : -10 }), ext(OUT, { hp: i % 2 ? 2 : 44, hd: -1, ha: i % 2 ? 3 : -3 }))]);
  }
  rows.push([t + 140, ext({ x: -4, y: 14, sx: 1.04, sy: .8 }, ext(OUT, { hp: 22 }))], [t + 620, ext({ x: 6, y: 12, sx: 1.04, sy: .8 }, ext(OUT, { hp: 22 }))],
    [t + 780, ext({ y: -12, sx: .9, sy: 1.16 }, OUT)], [t + 940, { y: 4, sx: 1.1, sy: .8 }], [t + 1080, {}]);
  return rows;
}
// draw: the hand draws a long line up the left side and back down, the eye follows the stroke.
function drawBout() {
  return [[0, {}], [80, ext(E_DOWN, OUT)], [380, ext({ x: -28, y: 14 }, SIDE_LO)],
    [1100, ext({ x: -28, y: -16 }, SIDE_HI)], [1250, ext({ x: -24, y: -14, sy: .9 }, SIDE_HI)],
    [1950, ext({ x: -28, y: 12 }, SIDE_LO)], [2100, ext({ x: -24, y: 10, sy: .9 }, SIDE_LO)],
    [2260, ext({ x: -12, y: 6 }, lift(SIDE_LO, -18))], [2560, ext(E_DOWN, OUT)], [2660, {}]];
}
// Variants other than hybrid keep the hand in its slot: same bout, walking fields dropped.
function slotOnly(rows) {
  return rows.map(function (r) {
    var p = {}, k;
    for (k in r[1]) if (!/^(hp|hd|hw|hm|hs|hf|ht|bs)$/.test(k)) p[k] = r[1][k];
    return [r[0], p, r[2], r[3]];
  });
}

// Write: the eye drops to the hand and follows it; each letter is a small up-down stroke, then a carriage return.
function write(v, lines) {
  var k = LOOK[v], rows = [[0, {}], [180, ext(k.hand, {})]], t = 300;
  for (var l = 0; l < lines.length; l++) {
    for (var i = 0; i < lines[l]; i++, t += 110) {
      var up = i % 2;
      rows.push([t, ext(k.hand, { x: (k.hand.x || 0) + i * k.follow, hx: i * 4.6, hy: up ? -5 : 4, ha: up ? 8 : -6 })]);
    }
    rows.push([t + 130, ext(k.hand, { hx: 0, hy: -2, ha: 0 })]);
    t += 270;
  }
  rows.push([t, {}]);
  return rows;
}
// Note: you are writing; the agent looks up at you, nods, then writes it down.
function note(v) {
  var k = LOOK[v], rows = [[0, {}], [220, ext(k.up, {})], [1250, ext(k.up, {})], [1400, amp(k.up, .5)], [1560, ext(k.up, {})]];
  return rows.concat(write(v, [6]).slice(1).map(function (r) { return [r[0] + 1700, r[1]]; }));
}
// Join bouts with a beat between them; the joined track ends neutral so it loops cleanly.
function seq(bouts, gap, tail) {
  var out = [], off = 0;
  bouts.forEach(function (rows, i) {
    if (i) off += gap;
    rows.forEach(function (r) { out.push([r[0] + off, r[1], r[2], r[3]]); });
    off = out[out.length - 1][0];
  });
  out.push([off + tail, {}]);
  return out;
}

// hybrid: the gaze rows, with the walking hand for appear, ask and done.
TRACKS.hybrid = JSON.parse(JSON.stringify(TRACKS.gaze));
TRACKS.hybrid.appear = appearWalk(TRACKS.hybrid.appear);
TRACKS.hybrid.ask = askWalk();
TRACKS.hybrid.done = doneWalk();
var WORK_GAP = 170, WORK_STILL = {};
Object.keys(TRACKS).forEach(function (v) {
  var T = TRACKS[v], own = v === 'hybrid' ? function (rows) { return rows; } : slotOnly, th = own(thinkBout());
  T.write = write(v, [7, 5]);
  T.note = note(v);
  T.think = seq([th], 0, 300);
  T.search = seq([own(searchBout())], 0, 300);
  T.fix = seq([own(fixBout())], 0, 300);
  T.draw = seq([own(drawBout())], 0, 300);
  // work takes turns: thinks, writes, searches, fixes, draws
  T.work = seq([th, write(v, [6]), own(searchBout()), own(fixBout()), own(drawBout())], WORK_GAP, 520);
  WORK_STILL[v] = th[th.length - 1][0] + WORK_GAP + 630;   // the fourth letter of the write bout
  delete T.press;
});

// Static pose per state (reduced motion): a time on the track, 'end', 'loop' (the hold of ask) or 'work'.
var STILL = {
  appear: 685, idle: 0, scan: 1130, note: 600, work: 'work', think: 1800, search: 1300, fix: 280, draw: 1100, write: 630,
  ask: 'loop', done: 'end', error: 'end', off: 0
};
// Fit per size class (<=16, <=20, larger): viewBox x, y, side, then the gain of body motion and of flex.
// hybrid keeps room on the left and on top for the walking hand, so its logo sits a little right in its box.
// Paddings are measured to hold the widest pose of every track.
var FIT = {
  gaze: [[-10, -8, 303, 1, 1], [-10, -8, 303, 1, 1], [-10, -8, 303, 1, 1]],
  roll: [[-10, -8, 303, 1, 1], [-10, -8, 303, 1, 1], [-10, -8, 303, 1, 1]],
  hybrid: [[-23, -17, 318, .6, 0], [-23, -17, 318, .8, .5], [-23, -17, 318, 1, 1]],
  frame: [[-33, -31, 349, .5, 0], [-46, -44, 375, .66, .5], [-56, -54, 395, .8, .8]]
};

var NEUTRAL = { x: 0, y: 0, sx: 1, sy: 1, angle: 0, flex: 0, insertY: 0, close: 0, hx: 0, hy: 0, ha: 0, hs: 1, hw: 0, hm: 0, hp: 0, hd: 0, hf: 0, ht: 0, bs: 1 };
var KEYS = Object.keys(NEUTRAL);
var has = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); };

function norm(rows, loops) {
  var f = [], loopAt = loops ? 0 : -1;
  for (var i = 0; i < rows.length; i++) {
    var src = rows[i][1] || {}, p = {};
    for (var k = 0; k < KEYS.length; k++) p[KEYS[k]] = has(src, KEYS[k]) ? src[KEYS[k]] : NEUTRAL[KEYS[k]];
    f.push([rows[i][0], p, rows[i][2] || 0]);
    if (rows[i][3]) loopAt = rows[i][0];
  }
  return { f: f, loop: loopAt, end: f[f.length - 1][0] };
}
Object.keys(TRACKS).forEach(function (v) {
  Object.keys(TRACKS[v]).forEach(function (s) { TRACKS[v][s] = norm(TRACKS[v][s], STATES[s].loop); });
});

function ease(t) { return t * t * (3 - 2 * t); }
function mix(a, b, t) {
  var o = {};
  for (var k = 0; k < KEYS.length; k++) o[KEYS[k]] = a[KEYS[k]] + (b[KEYS[k]] - a[KEYS[k]]) * t;
  return o;
}
function sample(tr, t, once) {
  var f = tr.f, n = f.length;
  if (t < 0) t = 0;
  if (t >= tr.end) {
    if (once || tr.loop < 0 || tr.end <= tr.loop) return f[n - 1][1];
    t = tr.loop + (t - tr.loop) % (tr.end - tr.loop);
  }
  var i = 1;
  while (i < n && t >= f[i][0]) i++;
  if (i >= n) return f[n - 1][1];
  var a = f[i - 1], b = f[i], p = ease((t - a[0]) / (b[0] - a[0])), out = mix(a[1], b[1], p);
  if (b[2]) out.y -= b[2] * 4 * p * (1 - p);
  return out;
}
function stillPose(v, s) {
  var tr = TRACKS[v][s], at = STILL[s];
  at = at === 'end' ? tr.end : at === 'loop' ? Math.max(0, tr.loop) : at === 'work' ? WORK_STILL[v] : at;
  return sample(tr, at, true);
}

// ---- geometry -------------------------------------------------------------------------------------------
var fits = {};
function fitFor(v, size) {
  var id = v + size;
  if (fits[id]) return fits[id];
  var r = FIT[v][size <= 16 ? 0 : size <= 20 ? 1 : 2];
  return (fits[id] = { vb: r[0] + ' ' + r[1] + ' ' + r[2] + ' ' + r[2], upp: r[2] / size, body: r[3], flex: r[4] });
}
function mat(cx, cy, x, y, angle, sx, sy) {
  var r = angle * Math.PI / 180, cs = Math.cos(r), sn = Math.sin(r);
  var a = cs * sx, b = sn * sx, c = -sn * sy, d = cs * sy;
  return [a, b, c, d, cx + x - a * cx - c * cy, cy + y - b * cx - d * cy];
}
function mul(r, b) {   // apply b, then r
  return [r[0] * b[0] + r[2] * b[1], r[1] * b[0] + r[3] * b[1], r[0] * b[2] + r[2] * b[3], r[1] * b[2] + r[3] * b[3],
    r[0] * b[4] + r[2] * b[5] + r[4], r[1] * b[4] + r[3] * b[5] + r[5]];
}
function fmt(m) {
  var s = 'matrix(';
  for (var i = 0; i < 6; i++) s += (i ? ' ' : '') + (Math.round(m[i] * (i < 4 ? 10000 : 100)) / (i < 4 ? 10000 : 100));
  return s + ')';
}
function floor(s, len, upp) { var min = MIN_EYE_PX * upp / len; return s < min ? min : s; }

// Bend a point the way the frame flexes (study: agent-cyclops-motion).
function bendPt(x, y, q) {
  if (!q) return [x, y];
  var h = (x - 141.5) / 141.5, v = (y - 138) / 145;
  return [x + q * h * v * .55, y - q * (1 - h * h)];
}
function parse(d) {
  var x = 0, y = 0, out = [], re = /([A-Z])([^A-Z]*)/g, m;
  while ((m = re.exec(d))) {
    var cmd = m[1], vals = m[2].trim().split(/\s+/).filter(Boolean).map(Number);
    if (cmd === 'Z') { out.push(['Z', []]); continue; }
    if (cmd === 'H') { x = vals[0]; out.push(['L', [x, y]]); continue; }
    if (cmd === 'V') { y = vals[0]; out.push(['L', [x, y]]); continue; }
    x = vals[vals.length - 2]; y = vals[vals.length - 1];
    out.push([cmd, vals]);
  }
  return out;
}
var BODY_C = parse(BODY), bodies = {}, hands = {};
function bodyD(flex) {
  var q = Math.round(flex * 2) / 2;
  if (!q) return BODY;
  if (bodies[q]) return bodies[q];
  var s = '';
  for (var i = 0; i < BODY_C.length; i++) {
    var vals = BODY_C[i][1];
    s += BODY_C[i][0];
    for (var j = 0; j < vals.length; j += 2) { var p = bendPt(vals[j], vals[j + 1], q); s += (j ? ' ' : '') + p[0].toFixed(2) + ' ' + p[1].toFixed(2); }
  }
  return (bodies[q] = s);
}
function handD(hm, flex, hf, ht) {
  // the docked tab bends with the frame; the free capsule moves round it and stays straight
  var r20 = function (v) { return Math.round(Math.max(0, Math.min(1, v || 0)) * 20) / 20; };
  var m = r20(hm), f = r20(hf), tz = r20((hf || 0) * (ht || 0)), q = Math.round(flex * (1 - m) * 2) / 2;
  var id = m + '|' + q + '|' + f + '|' + tz;
  if (hands[id]) return hands[id];
  var pt = function (a, b, c, j) {   // tab -> capsule by m, then -> palm by f
    var x = a[j] + (b[j] - a[j]) * m, y = a[j + 1] + (b[j + 1] - a[j + 1]) * m;
    var p = bendPt(x + (c[j] - x) * f, y + (c[j + 1] - y) * f, q);
    return p[0].toFixed(2) + ' ' + p[1].toFixed(2);
  };
  var s = 'M' + pt(DOCK.p0, FREE.p0, PALM.p0, 0);
  for (var i = 0; i < 8; i++) {
    var a = DOCK.s[i], b = FREE.s[i], c = PALM.s[i];
    s += 'C' + pt(a, b, c, 0) + ' ' + pt(a, b, c, 2) + ' ' + pt(a, b, c, 4);
  }
  s += 'Z';
  if (tz) {
    var A = THUMB.A, tp = function (p) { return (A[0] + (p[0] - A[0]) * tz).toFixed(2) + ' ' + (A[1] + (p[1] - A[1]) * tz).toFixed(2); };
    s += 'M' + tp(THUMB.p0);
    for (var k = 0; k < THUMB.s.length; k++) s += 'C' + tp(THUMB.s[k][0]) + ' ' + tp(THUMB.s[k][1]) + ' ' + tp(THUMB.s[k][2]);
    s += 'Z';
  }
  return (hands[id] = s);
}
// A point s logo units along the rail (straight on past either end).
function rail(s) {
  for (var i = 1; i < RAIL.length; i++) {
    var a = RAIL[i - 1], b = RAIL[i], len = Math.sqrt((b[0] - a[0]) * (b[0] - a[0]) + (b[1] - a[1]) * (b[1] - a[1]));
    if (s <= len || i === RAIL.length - 1) return [a[0] + (b[0] - a[0]) * s / len, a[1] + (b[1] - a[1]) * s / len];
    s -= len;
  }
}
// The hand: offset, tilt and scale around HC, then a lift/wave around its back cap (WRIST).
// With hp the capsule sits on the rail: back cap and front cap both on it, so it hugs the edge round corners too.
function handMat(p) {
  var hx = p.hx, hy = p.hy, ha = p.ha;
  if (p.hp || p.hd) {
    var s = RAIL[0][0] - HC[0] - CAP * p.hs + p.hp, t = rail(s), f = rail(s + 2 * CAP * p.hs);
    var th = Math.atan2(f[1] - t[1], f[0] - t[0]) * 180 / Math.PI;
    if (th < 90) th += 360;
    var r = th * Math.PI / 180, d = p.hd;   // hd: tuck the capsule that deep into the body (< 0: further out)
    hx += (t[0] + f[0]) / 2 - HC[0] - Math.sin(r) * d; hy += (t[1] + f[1]) / 2 - HC[1] + Math.cos(r) * d; ha += th - 180;
  }
  var b = mat(HC[0], HC[1], hx, hy, ha, p.hs, p.hs);
  if (!p.hw) return b;
  return mul(mat(b[0] * WRIST[0] + b[2] * WRIST[1] + b[4], b[1] * WRIST[0] + b[3] * WRIST[1] + b[5], 0, 0, p.hw, 1, 1), b);
}

// Raw geometry of a pose at a fit: body, eye and hand matrices (numbers) and the frame and hand paths.
// q is the pose LAG ms earlier: the 'hybrid' body follows the eye with it, much smaller.
function geom(v, p, fit, q) {
  var open = 1 - p.close, hand = handMat(p);
  if (v === 'hybrid') {
    var k = fit.body;
    q = q || p;
    var follow = mat(HB[0], HB[1], q.x * .05 * k, q.y * .2 * k, (q.angle * .3 + q.x * .025) * k,
      1 + (q.sx - 1) * .07 * k, 1 + (q.sy - 1) * .07 * k);
    var flex = (q.sy - 1) * 9 * fit.flex;
    return {
      body: p.bs === 1 ? follow : mul(follow, mat(BR[0], BR[1], 0, 0, 0, p.bs, p.bs)),
      eye: mat(EC[0], EC[1], p.x, p.y, p.angle, floor(p.sx, EYE.gaze[0], fit.upp), floor(p.sy * open, EYE.gaze[1], fit.upp)),
      hand: hand, d: bodyD(flex), hd: handD(p.hm, flex, p.hf, p.ht)
    };
  }
  if (v === 'frame') {
    var g = fit.body;
    return {
      body: mat(BC[0], BC[1], p.x * g, p.y * g, p.angle * g, 1 + (p.sx - 1) * g, 1 + (p.sy - 1) * g),
      eye: mat(EC[0], EC[1], 0, p.insertY, 0, 1, floor(open, EYE.frame[1], fit.upp)),
      hand: hand, d: bodyD(p.flex * fit.flex), hd: handD(p.hm, p.flex * fit.flex, p.hf, p.ht)
    };
  }
  return {
    body: null,
    eye: mat(EC[0], EC[1], p.x, p.y, p.angle, floor(p.sx, EYE[v][0], fit.upp), floor(p.sy * open, EYE[v][1], fit.upp)),
    hand: hand, d: BODY, hd: handD(p.hm, 0, p.hf, p.ht)
  };
}

// ---- clocks ---------------------------------------------------------------------------------------------
var clocks = Object.create(null);
var mq = null, forcedStill = null, stillMode = false;
var now = function () { return typeof performance !== 'undefined' ? performance.now() : Date.now(); };
function syncStill() {
  if (forcedStill !== null) { stillMode = forcedStill; return; }
  if (!mq && typeof matchMedia === 'function') mq = matchMedia('(prefers-reduced-motion: reduce)');   // read-only until attach() subscribes
  stillMode = !!(mq && mq.matches) ||
    (typeof document !== 'undefined' && !!document.documentElement && document.documentElement.hasAttribute('data-am-still'));
}
function Clock(v, s, t, from, phase) {
  this.v = v; this.s = s; this.start = t; this.from = from; this.phase = phase; this.touched = t; this.seen = t;
}
function poseAt(c, t) {
  if (stillMode) return stillPose(c.v, c.s);
  var dt = t - c.start, p = sample(TRACKS[c.v][c.s], dt + c.phase);
  if (c.from && dt < BLEND) p = mix(c.from, p, ease(Math.max(0, dt) / BLEND));
  return p;
}
// Idle marks in a list should not blink in unison: a fresh keyed idle clock starts at a phase set by its key.
function phaseFor(key, v, s) {
  if (s !== 'idle') return 0;
  var h = 7;
  for (var i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) | 0;
  return (Math.abs(h) % 1000) / 1000 * TRACKS[v].idle.end;
}
// Removed states that old callers may still pass.
var ALIAS = { hammer: 'idle' };
function canon(s) { return has(ALIAS, s) ? ALIAS[s] : s; }

function render(v, s, size, key) {
  v = has(TRACKS, v) ? v : MARK_VARIANT;
  s = canon(s);
  if (!has(STATES, s)) throw new Error('agentMark: unknown state ' + s);
  size = Number(size) > 0 ? Number(size) : 20;
  var t = now(), pose, lag;
  syncStill();
  if (key != null && key !== '') {
    key = String(key);
    var c = clocks[key];
    if (!c || c.s !== s || c.v !== v) {
      var from = c && s !== 'appear' && !stillMode ? poseAt(c, t) : null;
      c = clocks[key] = new Clock(v, s, t, from, c ? 0 : phaseFor(key, v, s));
    }
    c.touched = t;
    pose = poseAt(c, t);
    lag = v === 'hybrid' ? poseAt(c, t - LAG) : pose;
  } else {
    key = null;
    pose = lag = stillMode ? stillPose(v, s) : sample(TRACKS[v][s], 0);
  }
  wake();
  var fit = fitFor(v, size), g = geom(v, pose, fit, lag), paint = 'fill:var(--am-frame,currentColor)';
  return '<svg class="am am-' + s + '" data-am="' + v + '" data-am-state="' + s + '" data-am-size="' + size + '"' +
    (key != null ? ' data-am-key="' + esc(key) + '"' : '') +
    ' width="' + size + '" height="' + size + '" viewBox="' + fit.vb + '" fill="none" aria-hidden="true" focusable="false" xmlns="' + SVGNS + '">' +
    '<g class="aml-body"' + (g.body ? ' transform="' + fmt(g.body) + '"' : '') +
    (s === 'off' ? ' style="opacity:var(--am-off-opacity,.5)"' : '') + '>' +
    '<g class="aml-fr" style="opacity:var(--am-frame-opacity,.6)">' +
    '<path class="aml-frame" fill-rule="evenodd" fill="currentColor" style="' + paint + '" d="' + g.d + '"/>' +
    '<path class="aml-hand" fill="currentColor" style="' + paint + '" transform="' + fmt(g.hand) + '" d="' + g.hd + '"/></g>' +
    (v === 'gaze' || v === 'hybrid' ? GAZE_EYE : '<path class="aml-eye" d="' + INSET + '"') +
    ' fill="currentColor" style="fill:var(--am-eye,currentColor)" transform="' + fmt(g.eye) + '"/></g></svg>';
}


// ---- public markup ----------------------------------------------------------------------------------------------
export function agentMark(state, size, key) { return render(MARK_VARIANT, state, size, key); }
export function agentMarkConcept(variant, state, size, key) { return render(variant, state, size, key); }
export function agentMarkSlot(state, size, key) {
  state = canon(state);
  if (!has(STATES, state)) throw new Error('agentMark: unknown state ' + state);
  size = Number(size) > 0 ? Number(size) : 20;
  return '<span class="am-slot" data-am-slot data-am-state="' + esc(state) + '" data-am-size="' + size + '"' +
    (key != null && key !== '' ? ' data-am-key="' + esc(key) + '"' : '') + '></span>';
}

// ---- the shared animator ----------------------------------------------------------------------------------------
// One rAF loop drives every svg.am in the document and sleeps while the tab is hidden. It exists only while marks do:
// attach() on the first mount, detach() after IDLE_TICKS empty ticks or from disposeAgentMarks().
var IDLE_TICKS = 3;
var anim = { raf: 0, timer: 0, idle: 0, attached: false, listeners: 0, legacy: false };
var live = null, refs = null, lastPrune = 0;

function hasDoc() { return typeof document !== 'undefined' && typeof requestAnimationFrame === 'function' && typeof WeakMap === 'function'; }
function onVisibility() { if (document.hidden) sleep(); else wake(); }
function onMotion() { wake(); }

function attach() {
  if (anim.attached || !hasDoc()) return;
  live = document.getElementsByClassName('am');
  refs = new WeakMap();
  document.addEventListener('visibilitychange', onVisibility); anim.listeners++;
  if (!mq && typeof matchMedia === 'function') mq = matchMedia('(prefers-reduced-motion: reduce)');
  if (mq) {
    if (mq.addEventListener) { mq.addEventListener('change', onMotion); anim.listeners++; }
    else if (mq.addListener) { mq.addListener(onMotion); anim.listeners++; anim.legacy = true; }
  }
  anim.attached = true; anim.idle = 0;
  wake();
}
function detach() {
  sleep();
  if (anim.attached) {
    document.removeEventListener('visibilitychange', onVisibility); anim.listeners--;
    if (mq) {
      if (anim.legacy) { mq.removeListener(onMotion); anim.listeners--; }
      else if (mq.removeEventListener) { mq.removeEventListener('change', onMotion); anim.listeners--; }
    }
  }
  mq = null; live = null; refs = null; anim.attached = false; anim.legacy = false; anim.idle = 0;
}
function wake() {
  if (!anim.attached || anim.raf || document.hidden) return;
  if (anim.timer) { clearTimeout(anim.timer); anim.timer = 0; }
  anim.raf = requestAnimationFrame(tick);
}
function sleep() {
  if (anim.raf) cancelAnimationFrame(anim.raf);
  if (anim.timer) clearTimeout(anim.timer);
  anim.raf = anim.timer = 0;
}
function bind(el, t) {
  var v = el.getAttribute('data-am'), s = el.getAttribute('data-am-state');
  if (!has(TRACKS, v) || !has(STATES, s)) return null;
  var body = el.querySelector('.aml-body'), frame = el.querySelector('.aml-frame'),
    hand = el.querySelector('.aml-hand'), eye = el.querySelector('.aml-eye');
  if (!body || !frame || !hand || !eye) return null;
  var key = el.getAttribute('data-am-key'), c = key != null ? clocks[key] : null;
  if (!c || c.v !== v || c.s !== s) c = new Clock(v, s, t, null, 0);   // keyless or stale: its own clock
  var r = {
    c: c, v: v, fit: fitFor(v, Number(el.getAttribute('data-am-size')) || 20),
    body: body, frame: frame, hand: hand, eye: eye,
    b: body.getAttribute('transform'), e: eye.getAttribute('transform'), h: hand.getAttribute('transform'),
    d: frame.getAttribute('d'), hd: hand.getAttribute('d')
  };
  refs.set(el, r);
  return r;
}
function draw(r, pose, lag) {
  var g = geom(r.v, pose, r.fit, lag), e = fmt(g.eye), h = fmt(g.hand);
  if (e !== r.e) { r.eye.setAttribute('transform', e); r.e = e; }
  if (h !== r.h) { r.hand.setAttribute('transform', h); r.h = h; }
  if (g.hd !== r.hd) { r.hand.setAttribute('d', g.hd); r.hd = g.hd; }
  if (g.body) {
    var b = fmt(g.body);
    if (b !== r.b) { r.body.setAttribute('transform', b); r.b = b; }
    if (g.d !== r.d) { r.frame.setAttribute('d', g.d); r.d = g.d; }
  }
}
function prune(t) {
  lastPrune = t;
  for (var k in clocks) if (t - Math.max(clocks[k].touched, clocks[k].seen) > 30000) delete clocks[k];
}
function tick() {
  anim.raf = anim.timer = 0;
  if (!anim.attached || document.hidden) return;
  var t = now(), count = 0;
  syncStill();
  for (var i = 0; i < live.length; i++) {
    var el = live[i];
    if (!el.hasAttribute('data-am')) continue;
    var r = refs.get(el) || bind(el, t);
    if (!r) continue;
    count++;
    r.c.seen = t;
    draw(r, poseAt(r.c, t), r.v === 'hybrid' ? poseAt(r.c, t - LAG) : null);
  }
  if (t - lastPrune > 5000) prune(t);
  if (count) anim.idle = 0;
  else if (++anim.idle >= IDLE_TICKS) { detach(); return; }
  // Moving marks run every frame; with no marks, or static poses only, check back a few times a second.
  if (count && !stillMode) anim.raf = requestAnimationFrame(tick);
  else anim.timer = setTimeout(tick, count ? 250 : 400);
}

// ---- mount / dispose --------------------------------------------------------------------------------------------
/** Fills every [data-am-slot] under root with its mark. Idempotent: a slot already mounted with the same
 *  state/size/key is left untouched. Subscribes the animator only when there is a mark to animate. */
export function mountMarks(root) {
  if (typeof document === 'undefined') return;
  root = root || document;
  var slots = root.querySelectorAll('[data-am-slot]');
  for (var i = 0; i < slots.length; i++) {
    var sl = slots[i], s = sl.getAttribute('data-am-state'), size = sl.getAttribute('data-am-size'), key = sl.getAttribute('data-am-key');
    s = canon(s);
    if (!has(STATES, s)) s = 'idle';
    var sig = s + '|' + size + '|' + (key || '');
    if (sl.getAttribute('data-am-mounted') === sig) continue;
    sl.innerHTML = render(MARK_VARIANT, s, size, key);
    sl.setAttribute('data-am-mounted', sig);
  }
  if (slots.length || root.querySelector('.am')) {
    if (anim.attached) { anim.idle = 0; wake(); } else attach();
  }
}
/** Removes the marks under root: empties their slots, forgets clocks nobody else uses, and detaches the animator when
 *  no mark is left in the document. Call before the root leaves the DOM or is dropped. */
export function disposeAgentMarks(root) {
  if (typeof document === 'undefined') return;
  root = root || document;
  var mine = [], i, k;
  var inRoot = function (el) { return root === document || (root.contains ? root.contains(el) : false); };
  var all = document.querySelectorAll('.am');
  var keep = Object.create(null), left = 0;
  for (i = 0; i < all.length; i++) {
    k = all[i].getAttribute('data-am-key');
    if (inRoot(all[i])) { if (k != null) mine.push(k); }
    else { left++; if (k != null) keep[k] = 1; }
  }
  var slots = root.querySelectorAll('[data-am-slot]');
  for (i = 0; i < slots.length; i++) { slots[i].innerHTML = ''; slots[i].removeAttribute('data-am-mounted'); }
  for (i = 0; i < mine.length; i++) if (!keep[mine[i]]) delete clocks[mine[i]];
  if (!left) detach();
}

// ---- test hooks -------------------------------------------------------------------------------------------------
export function __setNow(fn) { now = fn || function () { return typeof performance !== 'undefined' ? performance.now() : Date.now(); }; }
export function __setStill(v) { forcedStill = v == null ? null : !!v; }
export function __clocks() {
  var o = {};
  for (var k in clocks) o[k] = { v: clocks[k].v, s: clocks[k].s, start: clocks[k].start, phase: clocks[k].phase };
  return o;
}
/** Geometry of a track at time t (ms) at a size; s === null is the neutral pose. For bounds tests. */
export function __geomAt(v, s, t, size) {
  var fit = fitFor(v, size), p = s === null ? NEUTRAL : sample(TRACKS[v][s], t);
  var q = s === null ? NEUTRAL : sample(TRACKS[v][s], t - LAG);
  return { fit: fit, g: geom(v, p, fit, q), p: p, end: s === null ? 0 : TRACKS[v][s].end };
}
export function __tracks() {
  var o = {};
  for (var v in TRACKS) { o[v] = {}; for (var s in TRACKS[v]) o[v][s] = { end: TRACKS[v][s].end, loop: TRACKS[v][s].loop }; }
  return o;
}
export function __animState() {
  return { attached: anim.attached, idle: anim.idle, listeners: anim.listeners, raf: !!anim.raf, timer: !!anim.timer };
}
export function __reset() {
  detach();
  for (var k in clocks) delete clocks[k];
  __setNow(null); forcedStill = null; stillMode = false; lastPrune = 0;
}
