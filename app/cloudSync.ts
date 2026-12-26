import type { SupabaseClient } from "@supabase/supabase-js";
import {
  assets,
  books,
  cloudBaselines,
  bookAssetIds,
  id,
  installRemoteBook,
  libraryScope,
  type Book,
} from "./model.ts";
import { validBook } from "./recovery.ts";
import { bookHash, reconcile } from "./syncPlan.ts";

type Row = { book_id: string; revision: string; payload: Book };
const keyPattern = /^[a-zA-Z0-9_-]{1,100}$/;
const validMime = ["image/webp", "image/png", "image/jpeg"];
const table = "folio_books",
  bucket = "folio-media";

export class LibrarySync {
  private client: SupabaseClient;
  private owner: string;
  private sanitize: (v: string) => string;
  constructor(
    client: SupabaseClient,
    owner: string,
    sanitize: (v: string) => string,
  ) {
    this.client = client;
    this.owner = owner;
    this.sanitize = sanitize;
  }
  check() {
    if (libraryScope() !== this.owner)
      throw Error("Account changed. Reopen Folio.");
  }
  async uploadImages(book: Book) {
    for (const key of bookAssetIds([book])) {
      this.check();
      if (!keyPattern.test(key)) throw Error("Invalid image reference.");
      const photo = await assets.get(key);
      if (!photo) throw Error("A local picture is missing. Book not uploaded.");
      if (!validMime.includes(photo.blob.type))
        throw Error("Unsupported picture type.");
      const path = this.owner + "/" + key;
      // Immutable IDs: probe only our own path, then upload if not present.
      const existing = await this.client.storage.from(bucket).info(path);
      if (!existing.error && existing.data) continue;
      const uploaded = await this.client.storage
        .from(bucket)
        .upload(path, photo.blob, {
          contentType: photo.blob.type,
          upsert: false,
        });
      if (uploaded.error) {
        const again = await this.client.storage.from(bucket).info(path);
        if (again.error || !again.data) throw uploaded.error;
      }
    }
  }
  async downloadImages(book: Book) {
    const media: { id: string; blob: Blob }[] = [];
    for (const key of bookAssetIds([book])) {
      this.check();
      if (!keyPattern.test(key)) throw Error("Invalid cloud image reference.");
      if (await assets.get(key)) continue;
      const { data, error } = await this.client.storage
        .from(bucket)
        .download(this.owner + "/" + key);
      if (error || !data)
        throw Error("A cloud picture could not be downloaded. Try again.");
      if (!validMime.includes(data.type))
        throw Error("Cloud picture has an invalid format.");
      media.push({ id: key, blob: data });
    }
    return media;
  }
  async listRemote() {
    const rows: Row[] = [];
    for (let from = 0; ; from += 100) {
      this.check();
      const { data, error } = await this.client
        .from(table)
        .select("book_id,revision,payload")
        .eq("owner_id", this.owner)
        .order("book_id")
        .range(from, from + 99);
      if (error) throw error;
      rows.push(...(data as Row[]));
      if (data.length < 100) return rows;
    }
  }
  validate(row: Row) {
    if (
      !validBook(row.payload) ||
      row.book_id !== row.payload.id ||
      !keyPattern.test(row.book_id)
    )
      throw Error("Invalid cloud book. No local copy was overwritten.");
    const b = structuredClone(row.payload);
    b.pages = b.pages.map((p) => ({ ...p, html: this.sanitize(p.html) }));
    b.last = Number.isInteger(b.last)
      ? Math.max(0, Math.min(b.pages.length - 1, b.last))
      : 0;
    return b;
  }
  async push(book: Book, hash: string, remote?: Row) {
    await this.uploadImages(book);
    this.check();
    const revision = id();
    const payload = structuredClone(book);
    const result = remote
      ? await this.client
          .from(table)
          .update({ revision, payload, updated_at: new Date().toISOString() })
          .eq("owner_id", this.owner)
          .eq("book_id", book.id)
          .eq("revision", remote.revision)
          .select("revision")
      : await this.client
          .from(table)
          .insert({ owner_id: this.owner, book_id: book.id, revision, payload })
          .select("revision");
    if (result.error) throw result.error;
    if (!result.data?.length)
      throw Error(
        "Another device updated a book. Sync again to preserve both versions.",
      );
    this.check();
    await cloudBaselines.put({ key: book.id, hash, remoteRevision: revision });
  }
  async run(allowPull: boolean | (() => boolean) = true) {
    this.check();
    const [remote, local, baselines] = await Promise.all([
      this.listRemote(),
      books.toArray(),
      cloudBaselines.toArray(),
    ]);
    const byId = new Map(remote.map((row) => [row.book_id, row]));
    const allLocal = new Map(local.map((b) => [b.id, b]));
    const localMap = new Map(
      local.filter((b) => !b.sample).map((b) => [b.id, b]),
    );
    const baseMap = new Map(baselines.map((b) => [b.key, b]));
    let pulled = 0,
      pushed = 0,
      conflicts = 0,
      pending = false;
    for (const key of new Set([...localMap.keys(), ...byId.keys()])) {
      this.check();
      const local = localMap.get(key),
        row = byId.get(key);
      const safeLocal = local
        ? {
            ...local,
            pages: local.pages.map((p) => ({
              ...p,
              html: this.sanitize(p.html),
            })),
          }
        : undefined;
      const remote = row ? this.validate(row) : undefined;
      const [localHash, remoteHash] = await Promise.all([
        safeLocal ? bookHash(safeLocal) : undefined,
        remote ? bookHash(remote) : undefined,
      ]);
      const plan = reconcile(
        localHash,
        remoteHash,
        row?.revision,
        baseMap.get(key),
      );
      if (plan === "adopt" && row) {
        await cloudBaselines.put({
          key,
          hash: localHash!,
          remoteRevision: row.revision,
        });
      } else if (plan === "push" && local) {
        await this.push(safeLocal!, localHash!, row);
        pushed++;
      } else if ((plan === "pull" || plan === "conflict") && row && remote) {
        const canPull = () =>
          typeof allowPull === "function" ? allowPull() : allowPull;
        if (!canPull()) {
          pending = true;
          continue;
        }
        const media = await this.downloadImages(remote);
        if (!canPull()) {
          pending = true;
          continue;
        }
        const copy =
          plan === "conflict" && local
            ? {
                ...local,
                id: id(),
                title: local.title + " (conflict copy)",
                version: 1,
                revision: id(),
                sample: false,
              }
            : undefined;
        const starter = allLocal.get(key)?.sample ? allLocal.get(key) : undefined;
        const success = await installRemoteBook(
          remote,
          media,
          { key, hash: remoteHash!, remoteRevision: row.revision },
          local?.revision ?? starter?.revision,
          copy,
          !!starter,
        );
        if (!success) {
          pending = true;
          continue;
        }
        pulled++;
        if (copy) conflicts++;
      }
    }
    return { pulled, pushed, conflicts, pending };
  }
}
