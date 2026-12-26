import { test } from "node:test";
import assert from "node:assert/strict";
import { layoutMedia, WRITING } from "../app/mediaLayout.ts";
const photo = (id, x, y, flowAlign) => ({
  id,
  x,
  y,
  w: 176,
  angle: 0,
  caption: "",
  frame: true,
  flowAlign,
});
test("photo slot and independently inserted media reserve non-overlapping space", () => {
  const leaf = {
    paper: "PhotoRuled",
    photos: [photo("p1", 200, 80, "right"), photo("p2", 20, 100, "left")],
    boxes: [{ id: "note", x: 230, y: 80, text: "note", flowAlign: "right" }],
  };
  const m = layoutMedia(leaf);
  assert.equal(m.rects.length, 4);
  assert.ok(m.leftShape && m.rightShape);
  for (const r of m.rects) {
    assert.ok(
      r.x >= WRITING.x &&
        r.y >= WRITING.y &&
        r.y + r.h <= WRITING.y + WRITING.height + 0.01,
    );
    for (const o of m.rects)
      if (o !== r)
        assert.ok(
          r.x + r.w <= o.x + 0.01 ||
            o.x + o.w <= r.x + 0.01 ||
            r.y + r.h <= o.y + 0.01 ||
            o.y + o.h <= r.y + 0.01,
        );
  }
});
test("full-width media reserves both edges; empty page leaves all writing space free", () => {
  const full = layoutMedia({
    paper: "Blank",
    photos: [photo("p", 100, 120, "full")],
    boxes: [],
  });
  assert.equal(full.rects[0].w, 376);
  assert.ok(full.leftShape && full.rightShape);
  const empty = layoutMedia({ paper: "Ruled", photos: [], boxes: [] });
  assert.equal(empty.leftShape, null);
  assert.equal(empty.rightShape, null);
});
