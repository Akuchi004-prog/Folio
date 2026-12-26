import "fake-indexeddb/auto";
import { test } from "node:test";
import assert from "node:assert/strict";
import { book, page, id } from "../app/model.ts";
import { EditHistory, insertPage, deletePage } from "../app/editHistory.ts";
import { prepareRestore } from "../app/recovery.ts";

test("one paste spanning existing and newly created pages is one undo/redo", () => {
  const b = book("Paste QA", 1, "Ruled");
  b.pages[0].html = "Original ";
  b.pages[1].html = "Existing next page";
  const before = structuredClone(b.pages);
  const h = new EditHistory(b, 0);
  b.pages[0].html += "paste part one";
  b.pages[1].html = "paste part two " + b.pages[1].html;
  b.pages.push({ ...page("Ruled"), html: "last part" });
  const after = structuredClone(b.pages);
  h.record(b, 2);
  assert.equal(h.step(b, 2, "undo"), 0);
  assert.deepEqual(b.pages, before);
  assert.equal(h.canUndo, false);
  assert.equal(h.step(b, 0, "redo"), 2);
  assert.deepEqual(b.pages, after);
  assert.equal(h.canRedo, false);
});

test("deletion preserves all neighboring pages and undo restores the exact page", () => {
  const b = book("Delete QA", 1, "Ruled");
  b.pages[0].html = "Keep first";
  b.pages[1].html = "Delete me";
  b.pages[1].paper = "PhotoRuled";
  b.pages[1].photos = [
    {
      id: id(),
      x: 242,
      y: 74,
      w: 176,
      angle: 0,
      frame: true,
      caption: "Photo",
      slot: true,
    },
  ];
  b.pages[1].boxes = [{ id: id(), x: 42, y: 100, text: "Keep on undo" }];
  b.pages[1].ink = [{ path: "M10 10L20 20", color: "#123456", size: 3 }];
  b.pages[1].mark = true;
  b.pages.push({ ...page("Blank"), html: "Keep last" });
  const original = structuredClone(b.pages);
  const h = new EditHistory(b, 1);
  assert.equal(deletePage(b, 1), 1);
  h.record(b, 1);
  assert.deepEqual(b.pages, [original[0], original[2]]);
  assert.equal(h.step(b, 1, "undo"), 1);
  assert.deepEqual(b.pages, original);
  assert.equal(h.step(b, 1, "redo"), 1);
  assert.deepEqual(b.pages, [original[0], original[2]]);
  assert.equal(deletePage(b, 1), 0);
  assert.equal(deletePage(b, 0), undefined);
  assert.equal(b.pages.length, 1);
  assert.equal(insertPage(b, 0), 1);
  assert.equal(b.pages.length, 2);
});

test("typing batches stay separate from paste; branching clears redo", () => {
  const b = book("History QA", 1, "Ruled");
  const h = new EditHistory(b, 0);
  b.pages[0].html = "h";
  h.record(b, 0, "typing", 10);
  b.pages[0].html = "hi";
  h.record(b, 0, "typing", 20);
  b.pages[0].html = "hi pasted";
  h.record(b, 0, "", 30);
  h.step(b, 0, "undo");
  assert.equal(b.pages[0].html, "hi");
  h.step(b, 0, "undo");
  assert.equal(b.pages[0].html, "");
  h.step(b, 0, "redo");
  b.pages[0].html = "hi there";
  h.record(b, 0, "typing", 40);
  assert.equal(h.canRedo, false);
});
test("odd-page books restore without adding or dropping pages", () => {
  const b = book("Odd page book", 1, "Ruled");
  deletePage(b, 1);
  b.pages[0].html = "One page survives";
  const restored = prepareRestore(
    { folio: 1, books: [b], images: {} },
    (h) => h,
  ).copies[0];
  assert.equal(restored.pages.length, 1);
  assert.equal(restored.pages[0].html, "One page survives");
});
