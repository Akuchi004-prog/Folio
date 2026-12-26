import { useState, useEffect, useRef } from "react";
import {
  Check,
  Ellipsis,
  Plus,
  Grid2X2,
  List,
  ChevronDown,
  BookOpen,
  Search,
  ArrowDownWideNarrow,
  Archive,
  Bookmark,
  Feather,
  ImagePlus,
  X,
} from "lucide-react";
import {
  assets,
  photo,
  book,
  date,
  visiblePapers,
  paperLabel,
  themes,
  plain,
  type Book,
} from "./model";
export function Cover({
  b,
  previewUrl,
  onReady,
}: {
  b: Book;
  previewUrl?: string;
  onReady?: () => void;
}) {
  const i = b.cover;
  const [stored, setStored] = useState<{ id: string; url: string } | null>(
    null,
  );
  const [missing, setMissing] = useState<string | null>(null);
  const ready = useRef(onReady);
  ready.current = onReady;
  const asset = b.coverAsset;
  useEffect(() => {
    if (!asset || previewUrl) {
      if (!previewUrl) ready.current?.();
      return;
    }
    let live = true,
      url = "";
    assets
      .get(asset)
      .then((result) => {
        if (!live) return;
        if (!result) {
          setMissing(asset);
          ready.current?.();
          return;
        }
        url = URL.createObjectURL(result.blob);
        setStored({ id: asset, url });
      })
      .catch(() => {
        if (live) {
          setMissing(asset);
          ready.current?.();
        }
      });
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [asset, previewUrl]);
  const src =
    previewUrl ||
    (stored?.id === asset && missing !== asset ? stored?.url : undefined);
  const custom = !!src;
  const titleShown = b.coverTitle !== false;
  return (
    <div
      className={"cover design" + i + (custom ? " artwork-cover" : "")}
      data-title-tone={b.coverTitleTone || "light"}
      style={{
        backgroundColor: b.color,
        backgroundImage: !custom && i < 8 ? "url(/art.webp)" : undefined,
        backgroundPosition: ((i % 4) * 100) / 3 + "% " + (i < 4 ? "0" : "100%"),
      }}
    >
      {custom && (
        <img
          className="cover-artwork"
          src={src}
          alt=""
          draggable={false}
          style={{
            objectFit: b.coverFit || "cover",
            objectPosition: `${b.coverPositionX ?? 50}% ${b.coverPositionY ?? 50}%`,
          }}
          onLoad={() => ready.current?.()}
          onError={() => {
            if (asset) setMissing(asset);
            ready.current?.();
          }}
        />
      )}
      {(!custom || titleShown) && (
        <span className={custom ? "artwork-title" : undefined}>{b.title}</span>
      )}
      {b.pages.some((p) => p.mark) && <i />}
    </div>
  );
}
export function Customize({
  initial,
  save,
}: {
  initial: Book;
  save: (b: Book) => void;
}) {
  const [b, set] = useState(initial);
  const [uploaded, setUploaded] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const patch = (values: Partial<Book>) =>
    set((current) => ({ ...current, ...values }));
  const custom = !!(uploaded || b.coverAsset);
  useEffect(() => {
    if (!uploaded) {
      setPreviewUrl("");
      return;
    }
    const url = URL.createObjectURL(uploaded);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [uploaded]);
  function preset(i: number) {
    setUploaded(null);
    setError("");
    patch({ cover: i, coverAsset: undefined });
  }
  async function chooseImage(f: File) {
    setError("");
    try {
      if (!["image/jpeg", "image/png", "image/webp"].includes(f.type))
        throw Error("Choose a JPG, PNG or WebP image.");
      if (f.size > 30 * 1024 * 1024)
        throw Error("Choose an image smaller than 30 MB.");
      const bitmap = await createImageBitmap(f);
      bitmap.close();
      setUploaded(f);
      patch({ coverFit: "cover", coverPositionX: 50, coverPositionY: 50 });
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "This picture could not be opened.",
      );
    }
  }
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (!b.title.trim() || busy) return;
        setBusy(true);
        setError("");
        try {
          const coverAsset = uploaded ? await photo(uploaded) : b.coverAsset;
          save({
            ...b,
            coverAsset,
            title: b.title.trim(),
            pages: b.version
              ? b.pages
              : b.pages.map((p) => ({ ...p, paper: b.paper })),
          });
        } catch {
          setError(
            "Could not save your cover. Try a smaller image or check device storage.",
          );
          setBusy(false);
        }
      }}
    >
      <h2>{b.version ? "Edit book" : "New book"}</h2>
      <div className="custom">
        <div>
          <Cover b={b} previewUrl={previewUrl || undefined} />
        </div>
        <section>
          <label>
            Book title
            <input
              required
              autoFocus
              maxLength={75}
              placeholder="Untitled"
              value={b.title}
              onChange={(e) => patch({ title: e.target.value })}
            />
          </label>
          <label>
            Description
            <input
              placeholder="Optional"
              value={b.description}
              onChange={(e) => patch({ description: e.target.value })}
            />
          </label>
          <div className="flex gap-2">
            <label>
              Default paper
              <select
                value={b.paper}
                onChange={(e) => patch({ paper: e.target.value })}
              >
                {visiblePapers(b.paper).map((p) => (
                  <option key={p} value={p}>
                    {paperLabel(p)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Type
              <select
                value={b.kind}
                onChange={(e) => patch({ kind: e.target.value })}
              >
                {["Custom", "Continuous", "Monthly"].map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </select>
            </label>
          </div>
        </section>
      </div>
      <div className="cover-options">
        <div className="cover-option-heading">
          <p>Cover design · {custom ? "Your artwork" : themes[b.cover]}</p>
          <button
            className="upload-cover"
            type="button"
            onClick={() => file.current?.click()}
            disabled={busy}
          >
            <ImagePlus />
            <span>{custom ? "Change image" : "Upload image"}</span>
          </button>
        </div>
        <input
          ref={file}
          type="file"
          hidden
          accept="image/jpeg,image/png,image/webp"
          aria-label="Upload cover image"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void chooseImage(f);
          }}
        />
        {custom && (
          <div className="cover-customization">
            <div className="cover-custom-row">
              <span>Image fit</span>
              <div
                className="cover-segment"
                role="group"
                aria-label="Image fit"
              >
                <button
                  type="button"
                  aria-pressed={(b.coverFit || "cover") === "cover"}
                  onClick={() => patch({ coverFit: "cover" })}
                >
                  Fill
                </button>
                <button
                  type="button"
                  aria-pressed={b.coverFit === "contain"}
                  onClick={() => patch({ coverFit: "contain" })}
                >
                  Fit
                </button>
              </div>
            </div>
            {(b.coverFit || "cover") === "cover" && (
              <div className="cover-position">
                <label>
                  Horizontal crop
                  <input
                    aria-label="Horizontal crop"
                    type="range"
                    min={0}
                    max={100}
                    value={b.coverPositionX ?? 50}
                    onChange={(e) => patch({ coverPositionX: +e.target.value })}
                  />
                </label>
                <label>
                  Vertical crop
                  <input
                    aria-label="Vertical crop"
                    type="range"
                    min={0}
                    max={100}
                    value={b.coverPositionY ?? 50}
                    onChange={(e) => patch({ coverPositionY: +e.target.value })}
                  />
                </label>
              </div>
            )}
            <div className="cover-custom-row">
              <label className="title-toggle">
                <input
                  type="checkbox"
                  checked={b.coverTitle !== false}
                  onChange={(e) => patch({ coverTitle: e.target.checked })}
                />{" "}
                Show book title
              </label>
              {b.coverTitle !== false && (
                <div
                  className="cover-segment"
                  role="group"
                  aria-label="Title colour"
                >
                  <button
                    type="button"
                    aria-label="Light title"
                    aria-pressed={(b.coverTitleTone || "light") === "light"}
                    onClick={() => patch({ coverTitleTone: "light" })}
                  >
                    Light
                  </button>
                  <button
                    type="button"
                    aria-label="Dark title"
                    aria-pressed={b.coverTitleTone === "dark"}
                    onClick={() => patch({ coverTitleTone: "dark" })}
                  >
                    Dark
                  </button>
                </div>
              )}
            </div>
            <button
              className="remove-cover"
              type="button"
              onClick={() => preset(b.cover)}
            >
              <X /> Remove artwork
            </button>
            <p className="cover-note">
              Your image is stored locally and included in library backups.
            </p>
          </div>
        )}
        {error && (
          <p role="alert" className="cover-error">
            {error}
          </p>
        )}
      </div>
      <div className="swatches">
        {themes.map((t, i) => (
          <button
            key={t}
            type="button"
            title={t}
            aria-label={t + " cover"}
            aria-pressed={!custom && i === b.cover}
            onClick={() => preset(i)}
            disabled={busy}
          >
            <Cover
              b={{
                ...b,
                cover: i,
                coverAsset: undefined,
                title: "",
                pages: [],
              }}
            />
          </button>
        ))}
      </div>
      <label className="flex items-center gap-2">
        <input
          type="color"
          value={b.color}
          onChange={(e) =>
            patch({
              color: e.target.value,
              cover: custom ? b.cover : b.cover < 8 ? 9 : b.cover,
            })
          }
        />
        {custom
          ? "Cover backing colour"
          : "Custom colour for linen or minimal covers"}
      </label>
      <button
        className="primary w-full mt-4"
        disabled={!b.title.trim() || busy}
      >
        {busy ? "Saving cover…" : b.version ? "Save changes" : "Create book"}
      </button>
    </form>
  );
}
export type Open = (b: Book, i?: number) => void;
type Props = {
  data: Book[];
  view: string;
  open: Open;
  edit: (b: Book) => void;
  menu: (b: Book) => void;
  paper: string;
};
export function Shelf({ data, view, open, edit, menu, paper }: Props) {
  const [filter, set] = useState(view === "Archive" ? "Archived" : "All books"),
    [sort, order] = useState("Last opened"),
    [list, toggle] = useState(false),
    [q, query] = useState("");
  const archive = view === "Archive";
  const shown = data
    .filter(
      (b) =>
        (archive
          ? b.status === filter
          : b.status === "Active" || b.status === "Completed") &&
        (archive ||
          filter === "All books" ||
          (filter === "Recent"
            ? b.opened
            : filter === "Completed"
              ? b.status === filter
              : b.kind === filter)) &&
        b.title.toLowerCase().includes(q.toLowerCase()),
    )
    .sort((a, b) =>
      sort === "Last opened"
        ? (b.opened || b.created) - (a.opened || a.created)
        : sort === "Newest"
          ? b.created - a.created
          : a.title.localeCompare(b.title),
    )
    .slice(0, filter === "Recent" ? 6 : undefined);
  return (
    <main>
      <div className="headline">
        <h1>{archive ? "Archive" : "My Library"}</h1>
        {!archive && (
          <button className="primary" onClick={() => edit(book("", 0, paper))}>
            <Plus size={20} />
            New book
          </button>
        )}
      </div>
      <div className="filters">
        <div className="tabs">
          {(archive
            ? ["Archived", "Deleted"]
            : ["All books", "Recent", "Monthly", "Completed"]
          ).map((t) => (
            <button aria-pressed={filter === t} key={t} onClick={() => set(t)}>
              {t}
              {t === "All books" && (
                <small>
                  {
                    data.filter((b) =>
                      ["Active", "Completed"].includes(b.status),
                    ).length
                  }
                </small>
              )}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <label className="sort">
            <ArrowDownWideNarrow />
            {sort}
            <ChevronDown size={14} />
            <select
              aria-label="Sort books"
              value={sort}
              onChange={(e) => order(e.target.value)}
            >
              <option>Last opened</option>
              <option>Newest</option>
              <option>Title</option>
            </select>
          </label>
          <div className="switch">
            <button
              title="Grid view"
              aria-pressed={!list}
              onClick={() => toggle(false)}
            >
              <Grid2X2 />
            </button>
            <button
              title="List view"
              aria-pressed={list}
              onClick={() => toggle(true)}
            >
              <List />
            </button>
          </div>
        </div>
      </div>
      {archive && (
        <input
          className="mt-5"
          placeholder="Filter books"
          value={q}
          onChange={(e) => query(e.target.value)}
        />
      )}
      <div className={list ? "rows" : "shelf"}>
        {shown.map((b) => (
          <article key={b.id}>
            <button
              className="front"
              aria-label={b.title}
              onClick={() => open(b)}
            >
              <Cover b={b} />
            </button>
            <div className="caption">
              <button className="name" onClick={() => open(b)}>
                {b.title}
                {b.status === "Completed" && <Check size={16} />}
              </button>
              <div>
                {b.pages.length} pages <span>·</span> {relative(b.opened)}
              </div>
              {list && <p>{b.description}</p>}
            </div>
            <button
              className="more"
              title={"Options for " + b.title}
              onClick={() => menu(b)}
            >
              <Ellipsis size={21} />
            </button>
          </article>
        ))}
      </div>
      {!shown.length && (
        <div className="empty">
          {archive ? <Archive /> : <BookOpen />}
          <h2>
            {archive
              ? "No books here"
              : filter === "Monthly"
                ? "No monthly books yet"
                : "No books here yet"}
          </h2>
          {filter === "Monthly"
            ? "Turn on monthly books in Settings to start a collection."
            : filter === "Completed"
              ? "Mark a book complete from its options menu."
              : ""}
        </div>
      )}
    </main>
  );
}
function relative(n: number) {
  const h = (Date.now() - n) / 3600000;
  return !n
    ? "Unopened"
    : h < 1
      ? "Just now"
      : h < 24
        ? Math.floor(h) + "h ago"
        : h < 48
          ? "Yesterday"
          : h < 168
            ? Math.floor(h / 24) + " days ago"
            : date(n);
}
export function Explore({ data, open }: { data: Book[]; open: Open }) {
  const [q, set] = useState(""),
    [kind, filter] = useState("Recently edited"),
    [key, select] = useState("");
  const found = data
    .filter((b) => b.status !== "Deleted" && (!key || key === b.id))
    .flatMap((b) => b.pages.map((p, i) => ({ b, p, i, s: plain(p) })))
    .filter(
      ({ p, s, b, i }) =>
        (kind === "Bookmarks"
          ? p.mark
          : kind === "Titled pages"
            ? p.title
            : kind === "Recently opened"
              ? i === b.last
              : p.edited || q) &&
        [s, b.title, date(p.edited)]
          .join(" ")
          .toLowerCase()
          .includes(q.toLowerCase()),
    )
    .sort((a, b) =>
      kind === "Recently opened"
        ? b.b.opened - a.b.opened
        : b.p.edited - a.p.edited,
    );
  return (
    <main>
      <h1>Explore my writing</h1>
      <div className="find">
        <Search />
        <input
          autoFocus
          placeholder="Search titles, entries and dates"
          value={q}
          onChange={(e) => set(e.target.value)}
        />
        <select
          aria-label="Filter by book"
          value={key}
          onChange={(e) => select(e.target.value)}
        >
          <option value="">All books</option>
          {data
            .filter((b) => b.status !== "Deleted")
            .map((b) => (
              <option key={b.id} value={b.id}>
                {b.title}
              </option>
            ))}
        </select>
      </div>
      <div className="tabs">
        {[
          "Recently edited",
          "Bookmarks",
          "Titled pages",
          "Recently opened",
        ].map((t) => (
          <button key={t} aria-pressed={kind === t} onClick={() => filter(t)}>
            {t}
          </button>
        ))}
      </div>
      {found.map(({ b, p, s, i }) => (
        <button key={b.id + p.id} className="result" onClick={() => open(b, i)}>
          {p.mark ? <Bookmark /> : <Feather />}
          <div>
            <b>{p.title || b.title}</b> · {b.title} / {i + 1}
            <p>{s.slice(p.title.length, 140)}</p>
          </div>
          {p.edited ? date(p.edited) : ""}
        </button>
      ))}
      {!found.length && <p className="empty">No matching pages</p>}
    </main>
  );
}
