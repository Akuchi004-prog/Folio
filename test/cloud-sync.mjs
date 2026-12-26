import "fake-indexeddb/auto";
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  selectLibrary,
  init,
  books,
  assets,
  cloudBaselines,
  book,
  id,
  installRemoteBook,
  guestImportAvailable,
  copyGuestBooks,
} from "../app/model.ts";
import { bookHash, reconcile } from "../app/syncPlan.ts";
import { LibrarySync } from "../app/cloudSync.ts";

test("reconciliation distinguishes push, pull, conflict and same content", () => {
  const base = { hash: "old", remoteRevision: "rev1" };
  assert.equal(reconcile("new", "old", "rev1", base), "push");
  assert.equal(reconcile("old", "theirs", "rev2", base), "pull");
  assert.equal(reconcile("mine", "theirs", "rev2", base), "conflict");
  assert.equal(reconcile("mine", "mine", "rev2", base), "adopt");
  assert.equal(reconcile("new", undefined, undefined), "push");
  assert.equal(reconcile(undefined, "remote", "rev1"), "pull");
});
test("opening a book on another device does not create a content conflict", async () => {
  const b = book("Notebook", 1, "Blank");
  const a = await bookHash(b);
  b.version++;
  b.revision = id();
  b.opened = Date.now();
  b.last = 1;
  assert.equal(await bookHash(b), a);
  b.pages[1].html = "New writing";
  assert.notEqual(await bookHash(b), a);
});
test("account libraries are independent and guest import is explicit and one-time", async () => {
  selectLibrary(null);
  await init();
  const guest = book("Private guest writing", 1, "Ruled");
  guest.version = 1;
  guest.revision = id();
  guest.pages[0].html = "my guest note";
  const photo = {
    id: id(),
    blob: new Blob(["mock photo"], { type: "image/png" }),
  };
  guest.coverAsset = photo.id;
  await books.put(guest);
  await assets.put(photo);
  const a = id(),
    b = id();
  selectLibrary(a);
  assert.equal((await init()).filter(x => x.sample).length, 8);
  assert.equal(await books.get(guest.id), undefined);
  assert.equal(await guestImportAvailable(), 1);
  assert.equal(await copyGuestBooks(), 1);
  assert.equal(await copyGuestBooks(), 0);
  const copied = (await books.toArray()).find(x => !x.sample);
  assert.equal(copied.pages[0].html, guest.pages[0].html);
  assert.notEqual(copied.id, guest.id);
  assert.equal(await (await assets.get(photo.id)).blob.text(), "mock photo");
  selectLibrary(b);
  assert.equal((await init()).filter(x => x.sample).length, 8);
  assert.equal(await assets.get(photo.id), undefined);
  selectLibrary(a);
  assert.equal((await books.toArray()).filter(x => !x.sample).length, 1);
  selectLibrary(null);
  assert.equal((await books.get(guest.id)).pages[0].html, "my guest note");
});
test("remote install will not overwrite a newer local edit, and can keep both drafts", async () => {
  selectLibrary(id());
  await init();
  const b = book("Conflict QA", 1, "Ruled");
  b.version = 1;
  b.revision = id();
  b.pages[0].html = "mine";
  await books.put(b);
  const remote = structuredClone(b);
  remote.pages[0].html = "theirs";
  const base = {
    key: b.id,
    hash: await bookHash(remote),
    remoteRevision: id(),
  };
  assert.equal(await installRemoteBook(remote, [], base, "older"), false);
  assert.equal((await books.get(b.id)).pages[0].html, "mine");
  const copy = {
    ...structuredClone(b),
    id: id(),
    title: "Conflict QA (conflict copy)",
    revision: id(),
  };
  assert.equal(
    await installRemoteBook(remote, [], base, b.revision, copy),
    true,
  );
  assert.equal((await books.get(b.id)).pages[0].html, "theirs");
  assert.equal((await books.get(copy.id)).pages[0].html, "mine");
  assert.deepEqual(await cloudBaselines.get(b.id), base);
});

function mockCloud(owner) {
  const rows = new Map(),
    objects = new Map();
  return {
    rows,
    objects,
    client: {
      from() {
        const chain = {
          filters: {},
          query: null,
          op: null,
          eq(k, v) {
            this.filters[k] = v;
            return this;
          },
          order() {
            return this;
          },
          range(from, to) {
            return Promise.resolve({
              data: [...rows.values()]
                .filter((r) => r.owner_id === this.filters.owner_id)
                .slice(from, to + 1),
              error: null,
            });
          },
          update(v) {
            this.query = v;
            this.op = "update";
            return this;
          },
          insert(v) {
            this.query = v;
            this.op = "insert";
            return this;
          },
          select() {
            if (this.op === "insert") {
              const q = this.query;
              const k = q.owner_id + "/" + q.book_id;
              if (rows.has(k))
                return Promise.resolve({ error: Error("duplicate") });
              rows.set(k, structuredClone(q));
              return Promise.resolve({
                data: [{ revision: q.revision }],
                error: null,
              });
            }
            if (this.op === "update") {
              const k = this.filters.owner_id + "/" + this.filters.book_id;
              const r = rows.get(k);
              if (!r || r.revision !== this.filters.revision)
                return Promise.resolve({ data: [], error: null });
              Object.assign(r, structuredClone(this.query));
              return Promise.resolve({
                data: [{ revision: r.revision }],
                error: null,
              });
            }
            return this;
          },
        };
        return chain;
      },
      storage: {
        from() {
          return {
            async info(path) {
              return objects.has(path)
                ? { data: { name: path }, error: null }
                : { data: null, error: Error("not found") };
            },
            async upload(path, blob) {
              objects.set(path, blob);
              return { data: { path }, error: null };
            },
            async download(path) {
              return objects.has(path)
                ? { data: objects.get(path), error: null }
                : { data: null, error: Error("not found") };
            },
          };
        },
      },
    },
  };
}

test("cloud sync pushes images and books, pulls remote changes and preserves a simultaneous edit", async () => {
  const owner = id();
  selectLibrary(owner);
  await init();
  const { client, rows, objects } = mockCloud(owner);
  const syncer = new LibrarySync(client, owner, (h) => h);
  const b = book("Sync QA", 1, "Ruled");
  b.pages[0].html = "initial";
  b.version = 1;
  b.revision = id();
  const key = id();
  b.coverAsset = key;
  await assets.put({
    id: key,
    blob: new Blob(["image"], { type: "image/png" }),
  });
  await books.put(b);
  let r = await syncer.run();
  assert.equal(r.pushed, 1);
  assert.equal(rows.get(owner + "/" + b.id).payload.pages[0].html, "initial");
  assert.equal(await objects.get(owner + "/" + key).text(), "image");
  const row = rows.get(owner + "/" + b.id);
  row.payload.pages[0].html = "remote-only edit";
  row.revision = id();
  const pending = await syncer.run(false);
  assert.equal(pending.pending, true);
  assert.equal((await books.get(b.id)).pages[0].html, "initial");
  r = await syncer.run();
  assert.equal(r.pulled, 1);
  assert.equal((await books.get(b.id)).pages[0].html, "remote-only edit");
  const local = await books.get(b.id);
  local.pages[0].html = "my offline edit";
  local.revision = id();
  await books.put(local);
  row.payload.pages[0].html = "their newer edit";
  row.revision = id();
  r = await syncer.run();
  assert.equal(r.conflicts, 1);
  const all = await books.toArray();
  assert.equal(
    all.find((x) => x.id === b.id).pages[0].html,
    "their newer edit",
  );
  assert.equal(all.find((x) => !x.sample && x.id !== b.id).pages[0].html, "my offline edit");
  r = await syncer.run();
  assert.equal(r.pushed, 1);
  assert.equal(rows.size, 2);
});

test("account starters are local templates, and a cloud edit replaces a matching untouched starter rather than duplicating it", async () => {
  const owner = id();
  selectLibrary(owner);
  const first = await init();
  assert.equal(first.length, 8);
  assert.ok(first.every(b => b.sample));
  const { client, rows } = mockCloud(owner);
  const syncer = new LibrarySync(client, owner, h => h);
  assert.equal((await syncer.run()).pushed, 0);
  const starter = first[0];
  const edited = { ...structuredClone(starter), sample: false, version: 1, revision: id() };
  edited.pages[0].html = "Written on another device";
  rows.set(owner + "/" + starter.id, { owner_id: owner, book_id: starter.id, revision: id(), payload: edited });
  const result = await syncer.run();
  assert.equal(result.pulled, 1);
  assert.equal(result.conflicts, 0);
  const after = await books.toArray();
  assert.equal(after.length, 8);
  assert.equal(after.find(b => b.id === starter.id).pages[0].html, "Written on another device");
  assert.equal(after.find(b => b.id === starter.id).sample, false);
  assert.equal((await init()).length, 8);
  selectLibrary(id());
  const other = await init();
  assert.deepEqual(other.map(b => b.id), first.map(b => b.id));
  assert.ok(other.every(b => b.sample));
});
test("a v12 existing account gains starters once, preserving existing personal books", async () => {
  const owner = id();
  const { default: Dexie } = await import("dexie");
  const old = new Dexie("folio-account-" + owner);
  old.version(2).stores({ books: "id", assets: "id", versions: "++key,bookId", meta: "key", cloud: "key" });
  await old.table("meta").put({key:"init"});
  const personal = book("Already created", 0, "Blank");
  await old.table("books").put(personal);
  old.close();
  selectLibrary(owner);
  const initial = await init();
  assert.equal(initial.length, 9);
  assert.equal(initial.find(x => x.id === personal.id).title, "Already created");
  const template = initial.find(x => x.sample);
  await books.put({...template, status:"Deleted", sample:false});
  assert.equal((await init()).length, 9);
  assert.equal((await books.get(template.id)).status, "Deleted");
});
