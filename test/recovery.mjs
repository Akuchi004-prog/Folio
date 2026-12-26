import "fake-indexeddb/auto";
import { test } from "node:test";
import assert from "node:assert/strict";
import { prepareRestore } from "../app/recovery.ts";
import {
  assets,
  books,
  book,
  commit,
  id,
  storeRestoredLibrary,
} from "../app/model.ts";
const png =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j+1kAAAAASUVORK5CYII=";
function fixture() {
  const b = book("Backup proof", 3, "Dots"),
    key = id();
  b.version = 1;
  b.revision = id();
  b.coverAsset = key;
  b.coverTitle = false;
  b.coverFit = "contain";
  b.last = 1;
  b.pages[0].html =
    '<h2>Notes</h2><ul data-checklist="true"><li data-checked="true"><input type="checkbox" checked="" class="task-check">Done</li></ul>';
  b.pages[0].mark = true;
  b.pages[0].ink = [{ path: "M10 10L20 20", color: "#123456", size: 3 }];
  b.pages[0].photos = [
    {
      id: key,
      x: 120,
      y: 180,
      w: 210,
      angle: 0,
      frame: true,
      caption: "Photo",
    },
  ];
  b.pages[1].boxes = [{ id: id(), x: 80, y: 160, text: "Separate text box" }];
  return { b, key, bundle: { folio: 1, books: [b], images: { [key]: png } } };
}
test("backup recovery copies every supported element, remaps media, and leaves source unchanged", async () => {
  const { b, key, bundle } = fixture();
  await assets.add({ id: key, blob: new Blob(["original"]) });
  await commit(b, false);
  const staged = prepareRestore(bundle, (h) => h);
  assert.equal(staged.copies.length, 1);
  await storeRestoredLibrary(staged.copies, staged.media);
  const restored = await books.get(staged.copies[0].id);
  assert.notEqual(restored.id, b.id);
  assert.notEqual(restored.coverAsset, key);
  assert.equal(restored.coverAsset, restored.pages[0].photos[0].id);
  assert.equal(restored.coverFit, "contain");
  assert.equal(restored.coverTitle, false);
  assert.equal(restored.last, 1);
  assert.equal(restored.pages[0].html, b.pages[0].html);
  assert.deepEqual(restored.pages[0].ink, b.pages[0].ink);
  assert.equal(restored.pages[0].mark, true);
  assert.equal(restored.pages[1].boxes[0].text, b.pages[1].boxes[0].text);
  assert.equal((await assets.get(restored.coverAsset)).blob.type, "image/png");
  assert.deepEqual(await books.get(b.id), b);
});
test("missing and malformed media are rejected before any writes", () => {
  const { bundle, key } = fixture();
  assert.throws(() => prepareRestore({ ...bundle, images: {} }, (h) => h));
  assert.throws(() =>
    prepareRestore(
      { ...bundle, images: { [key]: "data:image/png;base64,AAAA" } },
      (h) => h,
    ),
  );
});
test("a failed restore transaction rolls back imported assets and books", async () => {
  const { b } = fixture();
  await commit(b, false);
  const asset = id();
  await assert.rejects(
    storeRestoredLibrary([b], [{ id: asset, blob: new Blob(["rollback"]) }]),
  );
  assert.equal(await assets.get(asset), undefined);
  assert.deepEqual(await books.get(b.id), b);
});
test("photo paper layout and anchored slot survive recovery without changing neighboring paper", () => {
  const { b, key, bundle } = fixture();
  b.pages[0].paper = "PhotoRuled";
  b.pages[1].paper = "Blank";
  b.pages[0].photos[0].slot = true;
  b.pages[0].photos[0].slotFit = "contain";
  const restored = prepareRestore(bundle, (h) => h).copies[0];
  assert.equal(restored.pages[0].paper, "PhotoRuled");
  assert.equal(restored.pages[1].paper, "Blank");
  assert.equal(restored.pages[0].photos[0].slot, true);
  assert.equal(restored.pages[0].photos[0].slotFit, "contain");
  assert.notEqual(restored.pages[0].photos[0].id, key);
});
test("wrapped image and callout placement survives backup recovery", () => {
  const { b, bundle } = fixture();
  b.pages[0].photos[0].flowAlign = "right";
  b.pages[0].photos[0].ratio = 1.5;
  b.pages[1].boxes[0].flowAlign = "full";
  b.pages[1].boxes[0].h = 140;
  const r = prepareRestore(bundle, (h) => h).copies[0];
  assert.equal(r.pages[0].photos[0].flowAlign, "right");
  assert.equal(r.pages[0].photos[0].ratio, 1.5);
  assert.equal(r.pages[1].boxes[0].flowAlign, "full");
  assert.equal(r.pages[1].boxes[0].h, 140);
});
