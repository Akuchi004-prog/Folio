import { id, papers, bookAssetIds, type Book, type Leaf } from "./model.ts";
export type StagedBackup = {
  copies: Book[];
  media: { id: string; blob: Blob }[];
};
const finite = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v);
const str = (v: unknown): v is string => typeof v === "string";
const object = (v: unknown): v is Record<string, any> =>
  !!v && typeof v === "object" && !Array.isArray(v);
const fail = () => {
  throw Error("This backup is incomplete or invalid. No books were changed.");
};
function validPage(p: any): p is Leaf {
  return (
    object(p) &&
    str(p.id) &&
    papers.includes(p.paper) &&
    str(p.title) &&
    str(p.html) &&
    typeof p.mark === "boolean" &&
    finite(p.edited) &&
    ["left", "center", "right"].includes(p.align) &&
    Array.isArray(p.ink) &&
    Array.isArray(p.photos) &&
    Array.isArray(p.boxes) &&
    p.ink.every(
      (s: any) =>
        object(s) &&
        str(s.path) &&
        str(s.color) &&
        /^#[a-f0-9]{6}$/i.test(s.color) &&
        finite(s.size),
    ) &&
    p.photos.every(
      (x: any) =>
        object(x) &&
        str(x.id) &&
        [x.x, x.y, x.w, x.angle].every(finite) &&
        str(x.caption) &&
        typeof x.frame === "boolean",
    ) &&
    p.boxes.every(
      (x: any) =>
        object(x) && str(x.id) && finite(x.x) && finite(x.y) && str(x.text),
    )
  );
}
export function validBook(b: any): b is Book {
  return (
    object(b) &&
    str(b.id) &&
    str(b.title) &&
    str(b.description) &&
    Number.isInteger(b.cover) &&
    b.cover >= 0 &&
    b.cover < 10 &&
    str(b.color) &&
    /^#[a-f0-9]{6}$/i.test(b.color) &&
    papers.includes(b.paper) &&
    ["Custom", "Continuous", "Monthly"].includes(b.kind) &&
    ["Active", "Completed", "Archived", "Deleted"].includes(b.status) &&
    finite(b.created) &&
    finite(b.opened) &&
    Array.isArray(b.pages) &&
    b.pages.length > 0 &&
    b.pages.every(validPage) &&
    (!b.coverAsset || str(b.coverAsset))
  );
}
function decodeImage(value: unknown): Blob {
  if (!str(value)) return fail();
  const match = /^data:image\/(webp|png|jpeg);base64,([A-Za-z0-9+/=\s]+)$/.exec(
    value,
  );
  if (!match) return fail();
  const binary = atob(match[2]),
    bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  const starts = (s: string, at = 0) =>
    [...s].every((c, i) => bytes[at + i] === c.charCodeAt(0));
  const valid =
    match[1] === "webp"
      ? starts("RIFF") && starts("WEBP", 8)
      : match[1] === "png"
        ? bytes[0] === 137 && starts("PNG", 1)
        : bytes[0] === 255 && bytes[1] === 216;
  if (!valid) return fail();
  return new Blob([bytes], { type: `image/${match[1]}` });
}
/** Validate and stage everything before any database write. Copies have fresh
 * identities and immutable media references; source records never change. */
export function prepareRestore(
  bundle: unknown,
  sanitizeHtml: (html: string) => string,
): StagedBackup {
  if (
    !object(bundle) ||
    bundle.folio !== 1 ||
    !Array.isArray(bundle.books) ||
    !object(bundle.images) ||
    !bundle.books.every(validBook)
  )
    return fail();
  const source: Book[] = bundle.books;
  const media: { id: string; blob: Blob }[] = [];
  const map = new Map<string, string>();
  for (const key of bookAssetIds(source)) {
    if (!Object.prototype.hasOwnProperty.call(bundle.images, key))
      return fail();
    const uid = id();
    const blob = decodeImage(bundle.images[key]);
    map.set(key, uid);
    media.push({ id: uid, blob });
  }
  const safePosition = (value: unknown) =>
    finite(value) ? Math.max(0, Math.min(100, value)) : 50;
  const mediaSide = (v: unknown): "left" | "right" | "full" | undefined =>
    v === "left" || v === "right" || v === "full" ? v : undefined;
  const copies = source.map((original) => {
    const item = structuredClone(original);
    const pages = item.pages.map((p) => ({
      ...p,
      id: id(),
      html: sanitizeHtml(p.html),
      photos: p.photos.map((x) => ({
        ...x,
        id: map.get(x.id)!,
        flowAlign: mediaSide(x.flowAlign),
        ratio: finite(x.ratio) && x.ratio > 0 ? x.ratio : undefined,
      })),
      boxes: p.boxes.map((x) => ({
        ...x,
        id: id(),
        flowAlign: mediaSide(x.flowAlign),
        w: finite(x.w) ? x.w : undefined,
        h: finite(x.h) ? x.h : undefined,
      })),
    }));
    return {
      ...item,
      id: id(),
      title: item.title + " (restored)",
      version: 1,
      revision: id(),
      sample: false,
      status: "Active",
      last: Number.isInteger(item.last)
        ? Math.max(0, Math.min(pages.length - 1, item.last))
        : 0,
      pages,
      coverAsset: item.coverAsset ? map.get(item.coverAsset) : undefined,
      coverFit:
        item.coverFit === "contain" ? ("contain" as const) : ("cover" as const),
      coverTitleTone:
        item.coverTitleTone === "dark" ? ("dark" as const) : ("light" as const),
      coverTitle: item.coverTitle !== false,
      coverPositionX: safePosition(item.coverPositionX),
      coverPositionY: safePosition(item.coverPositionY),
    };
  });
  return { copies, media };
}
