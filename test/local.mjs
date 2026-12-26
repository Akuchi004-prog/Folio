import "fake-indexeddb/auto";
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  init,
  book,
  books,
  commit,
  history,
  id,
  assets,
} from "../app/model.ts";
test("reopening keeps page content, marks and media independent", async () => {
  const originals = await init();
  const b = book("Notebook", 1, "Ruled");
  b.version = 1;
  b.revision = id();
  const asset = id();
  await assets.add({ id: asset, blob: new Blob(["picture"]) });
  Object.assign(b.pages[1], {
    mark: true,
    html: "<b>original</b>",
    photos: [{ id: asset, x: 50 }],
    ink: [{ path: "M10 10L11 11" }],
  });
  b.last = 1;
  await commit(b, false);
  const change = structuredClone(b);
  change.version++;
  change.revision = id();
  change.pages[1].photos[0].x = 89;
  change.pages[1].paper = "Dots";
  await commit(change, true, b.revision);
  const all = await init();
  assert.equal(all.length, originals.length + 1);
  assert.deepEqual(
    all.find((x) => x.id === b.id),
    change,
  );
  assert.deepEqual(
    (await history.where("bookId").equals(b.id).first()).data,
    b,
  );
  assert.equal(await (await assets.get(asset)).blob.text(), "picture");
});
test("a stale tab cannot overwrite a newer edit even if it keeps typing", async () => {
  const b = book("Concurrent", 2, "Grid");
  b.version = 1;
  b.revision = id();
  await commit(b, false);
  const a = { ...b, title: "first", revision: id(), version: 2 };
  const other = { ...b, title: "second", revision: id(), version: 2 };
  const results = await Promise.allSettled([
    commit(a, true, b.revision),
    commit(other, true, b.revision),
  ]);
  assert.deepEqual(
    results.map((r) => r.status),
    ["fulfilled", "rejected"],
  );
  await assert.rejects(
    commit({ ...other, version: 3, revision: id() }, true, other.revision),
    /Another tab/,
  );
  assert.deepEqual(await books.get(b.id), a);
});
test("custom cover is stored independently and included in backup asset inventory", async () => {
  const { bookAssetIds } = await import("../app/model.ts");
  const b = book("Personal cover", 1, "Ruled");
  const key = id();
  await assets.add({ id: key, blob: new Blob(["artwork"]) });
  b.coverAsset = key;
  b.coverFit = "contain";
  b.coverPositionX = 20;
  b.coverTitle = false;
  b.pages[0].photos = [{ id: key, x: 20 }];
  b.version = 1;
  b.revision = id();
  await commit(b, false);
  const reopened = await books.get(b.id);
  assert.equal(reopened.coverAsset, key);
  assert.equal(reopened.coverTitle, false);
  assert.equal(reopened.coverFit, "contain");
  assert.deepEqual(bookAssetIds([reopened]), [key]);
  assert.equal(await (await assets.get(key)).blob.text(), "artwork");
});
