import Dexie, { type Table } from "dexie";
// Legacy paper identifiers remain readable and restorable, but new pages use
// the practical everyday and photo layouts.
export const paperChoices = ["Ruled", "Blank", "PhotoRuled", "PhotoBlank"];
export const papers = [...paperChoices, "Dots", "Grid", "Rose", "Botanical"];
export const isPhotoPaper = (paper: string) =>
  paper === "PhotoRuled" || paper === "PhotoBlank";
export const paperLabel = (paper: string) =>
  (
    ({ PhotoRuled: "Photo + Ruled", PhotoBlank: "Photo + Blank" }) as Record<
      string,
      string
    >
  )[paper] || paper;
export const visiblePapers = (current: string) =>
  paperChoices.includes(current) || !papers.includes(current)
    ? paperChoices
    : [...paperChoices, current];
export const themes = [
  "Herbarium",
  "Highlands",
  "Bloom",
  "Celestial",
  "Compass",
  "Postcard",
  "Woodland",
  "Lavender",
  "Minimal",
  "Linen",
];
export const id = () => crypto.randomUUID();
export type Stroke = { path: string; color: string; size: number };
export type MediaSide = "left" | "right" | "full";
export type Photo = {
  id: string;
  x: number;
  y: number;
  w: number;
  angle: number;
  frame: boolean;
  caption: string;
  /** A photo anchored to a reserved template area; on ordinary paper it can be moved. */
  slot?: boolean;
  slotFit?: "contain" | "cover";
  flowAlign?: MediaSide;
  ratio?: number;
};
export type Callout = {
  id: string;
  x: number;
  y: number;
  text: string;
  w?: number;
  h?: number;
  flowAlign?: MediaSide;
};
export type Leaf = {
  id: string;
  paper: string;
  title: string;
  html: string;
  mark: boolean;
  ink: Stroke[];
  photos: Photo[];
  edited: number;
  align: string;
  boxes: Callout[];
};
export type Book = {
  id: string;
  title: string;
  description: string;
  cover: number;
  /** Optional locally stored artwork. Preset cover remains the fallback. */
  coverAsset?: string;
  coverFit?: "cover" | "contain";
  coverPositionX?: number;
  coverPositionY?: number;
  coverTitle?: boolean;
  coverTitleTone?: "light" | "dark";
  color: string;
  paper: string;
  kind: string;
  status: string;
  created: number;
  opened: number;
  last: number;
  pages: Leaf[];
  version: number;
  revision?: string;
  sample: boolean;
  mediaLayoutVersion?: number;
};
export function page(paper: string): Leaf {
  return {
    id: id(),
    paper,
    title: "",
    html: "",
    mark: false,
    ink: [],
    photos: [],
    edited: 0,
    align: "left",
    boxes: [],
  };
}
export function book(title: string, cover: number, paper: string): Book {
  return {
    id: id(),
    title,
    description: "",
    cover,
    color: "#425e52",
    paper,
    kind: "Custom",
    status: "Active",
    created: Date.now(),
    opened: 0,
    last: 0,
    pages: [page(paper), page(paper)],
    version: 0,
    sample: false,
    mediaLayoutVersion: 1,
  };
}
export function samples(stable = false) {
  return [
    "Daily Journal",
    "Travel Notes",
    "Little Things",
    "Midnight Ideas",
    "Field Notes",
    "Collected Memories",
    "Study Notes",
    "Poetry",
  ].map((title, i) => {
    const b = book(
      title,
      i,
      [
        "Ruled",
        "PhotoBlank",
        "Blank",
        "Ruled",
        "Blank",
        "PhotoRuled",
        "Ruled",
        "Blank",
      ][i],
    );
    b.sample = true;
    // Each account gets the same starter identities on every device. An
    // edited starter can replace the untouched template rather than appearing twice.
    if (stable) {
      b.id = `starter-v1-${i}`;
      b.pages.forEach((p, j) => { p.id = `${b.id}-page-${j}`; });
    }
    b.opened = b.created - 3600000 * [0.2, 4, 28, 52, 74, 130, 155, 205][i];
    b.created -= 86400000 * 25;
    b.kind = i === 0 ? "Continuous" : "Custom";
    b.pages[0].title = [
      "A quiet morning",
      "Places to wander",
      "Small joys",
      "What if…",
      "By the river",
      "A day at the coast",
      "Learning by doing",
      "Evening",
    ][i];
    b.pages[0].html = [
      "I opened the window before the rest of the street was awake. For a few minutes there was only birdsong and the sound of the kettle.<br><br>I want to keep a little of that quiet in the rest of my day.",
      "Take the long way up through the hills. Find the path with the view of the valley.",
      "Fresh bread. A letter from an old friend. The way the sun falls across the kitchen table.",
      "A bookshop that opens only at midnight. Each visitor finds a letter hidden inside a book.",
      "The water is low enough to see the stones along the bank.",
      "We stayed until the tide covered our footprints.",
      "Try explaining the idea in one sentence, then draw it from memory.",
      "The sky folds softly<br>over the last strip of light.",
    ][i];
    b.pages[0].edited = b.opened;
    return b;
  });
}
export type CloudBaseline = {
  key: string;
  hash: string;
  remoteRevision: string;
};
type Asset = { id: string; blob: Blob };
type HistoryEntry = { bookId: string; time: number; data: Book; key?: number };
function libraryDatabase(name: string) {
  const instance = new Dexie(name);
  instance.version(1).stores({
    books: "id",
    assets: "id",
    versions: "++key,bookId",
    meta: "key",
  });
  instance.version(2).stores({
    books: "id",
    assets: "id",
    versions: "++key,bookId",
    meta: "key",
    cloud: "key",
  });
  return instance;
}
const guestDatabase = libraryDatabase("folio-library");
let db = guestDatabase;
let account: string | null = null;
export let books: Table<Book, string> = db.table("books"),
  assets: Table<Asset, string> = db.table("assets"),
  history: Table<HistoryEntry, number> = db.table("versions"),
  cloudBaselines: Table<CloudBaseline, string> = db.table("cloud");
export function libraryScope() {
  return account;
}
/** Called only at startup before any writing begins. Separate IndexedDB stores
 * prevent books from another local account ever appearing on this account's shelf. */
export function selectLibrary(userId?: string | null) {
  const next = userId || null;
  if (account === next) return;
  if (db !== guestDatabase) db.close();
  account = next;
  db = account ? libraryDatabase("folio-account-" + account) : guestDatabase;
  books = db.table("books");
  assets = db.table("assets");
  history = db.table("versions");
  cloudBaselines = db.table("cloud");
}
export function preference(key: string) {
  return account ? "folio-account-" + account + ":" + key : key;
}
export async function init() {
  return db.transaction("rw", books, db.table("meta"), async () => {
    const meta = db.table("meta");
    if (!(await meta.get("init"))) {
      if (!account) await books.bulkAdd(samples());
      await meta.put({ key: "init" });
    }
    // v12 initialized account libraries without starters. Upgrade those
    // libraries once, preserving all existing books (even deleted starters).
    if (account && !(await meta.get("account-starters-v1"))) {
      const starters = samples(true);
      const existing = await books.bulkGet(starters.map((b) => b.id));
      await books.bulkAdd(starters.filter((_, i) => !existing[i]));
      await meta.put({ key: "account-starters-v1" });
    }
    return books.toArray();
  });
}
export async function guestBookCount() {
  if (!account) return 0;
  return guestDatabase
    .table<Book>("books")
    .filter((b) => !b.sample)
    .count();
}
/** An explicit copy, not an automatic upload; the guest library remains intact.
 * The import completion marker prevents accidentally duplicating every book. */
export async function copyGuestBooks() {
  if (!account) throw Error("Sign in before importing device-only books.");
  const source = await guestDatabase
    .table<Book>("books")
    .filter((b) => !b.sample)
    .toArray();
  const meta = db.table("meta");
  if (!source.length || (await meta.get("guest-copied"))) return 0;
  const media = await guestDatabase
    .table<Asset>("assets")
    .bulkGet(bookAssetIds(source));
  if (media.some((x) => !x))
    throw Error("A device-only photo is missing. Export a backup first.");
  const copies = source.map((b) => ({
    ...structuredClone(b),
    id: id(),
    version: 1,
    revision: id(),
    sample: false,
  }));
  return db.transaction("rw", books, assets, meta, async () => {
    if (await meta.get("guest-copied")) return 0;
    await assets.bulkPut(media as Asset[]);
    await books.bulkAdd(copies);
    await meta.put({ key: "guest-copied" });
    return copies.length;
  });
}
export async function guestImportAvailable() {
  return account && !(await db.table("meta").get("guest-copied"))
    ? guestBookCount()
    : 0;
}
/** Atomically install a remote record and its image bytes; if a local edit
 * happened during download, do not overwrite it. Conflict copies get a new ID. */
export async function installRemoteBook(
  next: Book,
  media: Asset[],
  baseline: CloudBaseline,
  expectedRevision?: string,
  conflict?: Book,
  expectedSample = false,
) {
  return db.transaction(
    "rw",
    books,
    assets,
    history,
    cloudBaselines,
    async () => {
      const before = await books.get(next.id);
      if (
        before?.revision !== expectedRevision ||
        (expectedSample ? !before?.sample : !!before && !expectedRevision)
      )
        return false;
      if (conflict) await books.add(conflict);
      if (before)
        await history.add({
          bookId: before.id,
          time: Date.now(),
          data: before,
        });
      if (media.length) await assets.bulkPut(media);
      await books.put({
        ...next,
        version: (before?.version || 0) + 1,
        revision: id(),
      });
      await cloudBaselines.put(baseline);
      return true;
    },
  );
}
export async function commit(next: Book, checkpoint: boolean, base?: string) {
  return db.transaction("rw", books, history, async () => {
    const before = await books.get(next.id);
    if (
      (before?.version ?? 0) !== next.version - 1 ||
      before?.revision !== base
    )
      throw Error(
        "Another tab changed this book. Export a backup before reloading.",
      );
    if (before && checkpoint) {
      await history.add({ bookId: before.id, time: Date.now(), data: before });
      const keys = await history
        .where("bookId")
        .equals(before.id)
        .reverse()
        .offset(20)
        .primaryKeys();
      await history.bulkDelete(keys);
    }
    await books.put(next);
  });
}
/** Import in one transaction: any quota, duplicate or write failure rolls back both media and books. */
export async function storeRestoredLibrary(
  copies: Book[],
  media: { id: string; blob: Blob }[],
) {
  return db.transaction("rw", books, assets, async () => {
    if (media.length) await assets.bulkAdd(media);
    if (copies.length) await books.bulkAdd(copies);
  });
}
export async function photoDetails(file: File) {
  const bitmap = await createImageBitmap(file);
  const aspect = bitmap.width / bitmap.height;
  const ratio = Math.min(1, 1500 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width * ratio;
  canvas.height = bitmap.height * ratio;
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject()), "image/webp", 0.86),
  );
  const key = id();
  await assets.add({ id: key, blob });
  return { id: key, ratio: aspect };
}
export async function photo(file: File) {
  return (await photoDetails(file)).id;
}
export function plain(p: Leaf) {
  const el = document.createElement("div");
  el.innerHTML = p.html;
  return [
    p.title,
    el.textContent,
    ...p.boxes.map((x) => x.text),
    ...p.photos.map((x) => x.caption),
  ].join(" ");
}
export const date = (n: number) =>
  new Date(n).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
export function bookAssetIds(data: Book[]): string[] {
  return [
    ...new Set(
      data.flatMap((b) => [
        ...(b.coverAsset ? [b.coverAsset] : []),
        ...b.pages.flatMap((p) => p.photos.map((x) => x.id)),
      ]),
    ),
  ];
}
export async function backup(data: Book[]) {
  const images: Record<string, string> = {};
  for (const key of bookAssetIds(data)) {
    const item = await assets.get(key);
    if (!item) throw Error("An image is missing");
    images[key] = await new Promise<string>((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result));
      r.onerror = reject;
      r.readAsDataURL(item.blob);
    });
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob(
      [
        JSON.stringify({
          folio: 1,
          exportedAt: new Date().toISOString(),
          books: data,
          images,
        }),
      ],
      {
        type: "application/json",
      },
    ),
  );
  a.download = "Folio-" + Date.now() + ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
