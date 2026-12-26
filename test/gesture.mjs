import { test } from "node:test";
import assert from "node:assert/strict";
import { dragProgress, commitGesture } from "../app/gesture.ts";
test("turn follows direction and clamps to the book bounds", () => {
  assert.equal(dragProgress(400, 200, 1, 400), 0.5);
  assert.equal(dragProgress(50, 250, -1, 400), 0.5);
  assert.equal(dragProgress(400, 450, 1, 400), 0);
  assert.equal(dragProgress(400, -100, 1, 400), 1);
});
test("tap and decisive swipes commit; short held drags return to original page", () => {
  assert.equal(commitGesture(0, 2, 0, 100), true);
  assert.equal(commitGesture(0.12, 30, 0.02, 600), false);
  assert.equal(commitGesture(0.48, 100, 0, 800), true);
  assert.equal(commitGesture(0.15, 50, 0.9, 250), true);
  assert.equal(commitGesture(0, 0, 0, 800), false);
});
