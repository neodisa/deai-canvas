import assert from "node:assert/strict";
import test from "node:test";
import { addPressed, startAudience } from "../app/aim-model.js";

test("startAudience: без команди — завжди агент; явний — він; інакше за панеллю", () => {
  assert.equal(startAudience({ explicit: "project", noTeam: true, panelOpen: true }), "local");
  assert.equal(startAudience({ explicit: "project" }), "project");
  assert.equal(startAudience({ explicit: "local", panelOpen: true }), "local");
  assert.equal(startAudience({ panelOpen: true }), "project");
  assert.equal(startAudience({ panelOpen: false }), "local");
  assert.equal(startAudience({}), "local");
  assert.equal(startAudience({ explicit: "zzz", panelOpen: true }), "project", "сміття ігнорується");
  assert.equal(startAudience(), "local");
});
test("addPressed: лише приціл команди", () => {
  assert.equal(addPressed({ aim: true, aud: "project" }), true);
  assert.equal(addPressed({ aim: true, aud: "local" }), false);
  assert.equal(addPressed({ aim: false, aud: "project" }), false);
  assert.equal(addPressed(), false);
});
