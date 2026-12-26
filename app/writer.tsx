import React, { useEffect, useLayoutEffect, useState, useRef } from "react";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Bookmark,
  BookOpen,
  Plus,
  Minus,
  ImagePlus,
  PenLine,
  Eraser,
  Undo,
  Redo,
  Type,
  Layers,
  CalendarDays,
  NotebookTabs,
  Bold,
  Italic,
  Underline,
  AlignLeft,
  AlignCenter,
  AlignRight,
  RotateCw,
  Frame,
  Trash2,
  TextCursorInput,
  History,
  Printer,
  X,
  Move,
  Maximize2,
  Minimize2,
  SlidersHorizontal,
  ListChecks,
  List,
  ListOrdered,
  Heading2,
  Heading3,
  Quote,
  ChevronDown,
  Highlighter,
  CheckSquare,
} from "lucide-react";
import {
  assets,
  date,
  id,
  page,
  visiblePapers,
  paperLabel,
  isPhotoPaper,
  photo,
  photoDetails,
  plain,
  type Book,
  type Leaf,
  type Photo,
  type Callout,
  type MediaSide,
  type Stroke,
} from "./model";
import { flow, reflowPaper } from "./flow";
import { EditHistory, insertPage, deletePage } from "./editHistory";
import {
  layoutMedia,
  mediaRect,
  sideFor,
  type MediaLayout,
  type MediaRect,
} from "./mediaLayout";
import { Cover } from "./shelf";
import {
  capturePages,
  createSheet,
  getPreviewPages,
  focusPan,
  type SheetControl,
  moveCover,
  reducedMotion,
  turnSheet,
} from "./bookMotion";
import { commitGesture, dragProgress } from "./gesture";
import {
  checklistItem,
  isTaskBox,
  structuredEnter,
  persistTask,
  placeCaret,
  taskList,
  taskItem,
  selectionElement,
} from "./structured";
export function Modal({
  close,
  children,
}: {
  close: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="panel">
        <button className="close" title="Close" onClick={close}>
          <X />
        </button>
        {children}
      </div>
    </dialog>
  );
}
function WrapSurface({
  layout,
  children,
}: {
  layout: MediaLayout;
  children: React.ReactNode;
}) {
  return (
    <div className="writing-shell">
      {layout.leftShape && (
        <div
          aria-hidden="true"
          className="wrap-shape wrap-left"
          style={{ shapeOutside: layout.leftShape }}
        />
      )}
      {layout.rightShape && (
        <div
          aria-hidden="true"
          className="wrap-shape wrap-right"
          style={{ shapeOutside: layout.rightShape }}
        />
      )}
      {children}
    </div>
  );
}
function Picture({
  item,
  rect,
  update,
  remove,
  active,
  choose,
  settle,
  locked = false,
  sharedSource,
}: {
  item: Photo;
  rect: MediaRect;
  update: (v: Partial<Photo>, reflow?: boolean) => void;
  remove: () => void;
  active: boolean;
  choose: () => void;
  settle?: () => void;
  locked?: boolean;
  sharedSource?: string;
}) {
  const [src, set] = useState("");
  useEffect(() => {
    if (sharedSource !== undefined) { set(sharedSource); return; }
    let url = "",
      live = true;
    assets.get(item.id).then((r) => {
      if (r && live) set((url = URL.createObjectURL(r.blob)));
    });
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [item.id, sharedSource]);
  const align = (side: MediaSide) => update({ flowAlign: side }, true);
  return (
    <figure
      onPointerDown={(e) => e.stopPropagation()}
      className={"wrapped-picture" + (active ? " chosen" : "")}
      style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h }}
    >
      <div className="wrapped-picture-image">
        <img
          alt={item.caption || "Inserted picture"}
          draggable={false}
          className={item.frame ? "frame" : ""}
          src={src || undefined}
          style={{ transform: `rotate(${item.angle}deg)` }}
          onPointerDown={(e) => {
            if (locked) return;
            choose();
            drag(
              e,
              (dx, dy) =>
                update({
                  x: rect.x + dx,
                  y: clamp(rect.y + dy, 74, 594 - rect.h),
                  flowAlign: sideFor(rect.x + dx, rect.w),
                }),
              settle,
            );
          }}
        />
      </div>
      {active && !locked && (
        <div className="photoTools wrap-media-tools">
          <button
            title="Move or resize picture"
            onPointerDown={(e) =>
              drag(
                e,
                (dx) => update({ w: clamp(rect.w + dx, 110, 176) }),
                settle,
              )
            }
          >
            <Maximize2 />
          </button>
          <button
            title="Wrap picture left"
            aria-pressed={rect.side === "left"}
            onClick={() => align("left")}
          >
            <AlignLeft />
          </button>
          <button
            title="Full-width picture"
            aria-pressed={rect.side === "full"}
            onClick={() => align("full")}
          >
            <AlignCenter />
          </button>
          <button
            title="Wrap picture right"
            aria-pressed={rect.side === "right"}
            onClick={() => align("right")}
          >
            <AlignRight />
          </button>
          <button
            title="Rotate"
            onClick={() => update({ angle: item.angle + 15 })}
          >
            <RotateCw />
          </button>
          <button title="Frame" onClick={() => update({ frame: !item.frame })}>
            <Frame />
          </button>
          <button
            title="Remove image"
            onClick={() => {
              if (confirm("Remove image?")) remove();
            }}
          >
            <Trash2 />
          </button>
        </div>
      )}
      {active && !locked ? (
        <input
          placeholder="Caption"
          value={item.caption}
          onChange={(e) => update({ caption: e.target.value })}
        />
      ) : (
        <figcaption>{item.caption}</figcaption>
      )}
    </figure>
  );
}
function WrappedCallout({
  item,
  rect,
  active = false,
  choose,
  update,
  remove,
  settle,
  locked = false,
}: {
  item: Callout;
  rect: MediaRect;
  active?: boolean;
  choose?: () => void;
  update?: (v: Partial<Callout>, reflow?: boolean) => void;
  remove?: () => void;
  settle?: () => void;
  locked?: boolean;
}) {
  return (
    <div
      className={"wrapped-callout" + (active ? " chosen" : "")}
      style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h }}
      onPointerDown={(e) => {
        e.stopPropagation();
        choose?.();
      }}
    >
      <div className="callout-label">NOTE</div>
      {locked ? (
        <div className="callout-content">{item.text}</div>
      ) : (
        <textarea
          aria-label="Callout note"
          placeholder="A note or key idea…"
          value={item.text}
          onChange={(e) => update?.({ text: e.target.value })}
        />
      )}
      {active && !locked && (
        <div className="wrap-media-tools callout-tools">
          <button
            title="Move callout"
            onPointerDown={(e) =>
              drag(
                e,
                (dx, dy) =>
                  update?.({
                    x: rect.x + dx,
                    y: clamp(rect.y + dy, 74, 594 - rect.h),
                    flowAlign: sideFor(rect.x + dx, rect.w),
                  }),
                settle,
              )
            }
          >
            <Move />
          </button>
          <button
            title="Wrap callout left"
            onClick={() => update?.({ flowAlign: "left" }, true)}
          >
            <AlignLeft />
          </button>
          <button
            title="Full-width callout"
            onClick={() => update?.({ flowAlign: "full" }, true)}
          >
            <AlignCenter />
          </button>
          <button
            title="Wrap callout right"
            onClick={() => update?.({ flowAlign: "right" }, true)}
          >
            <AlignRight />
          </button>
          <button
            title="Remove callout"
            onClick={() => {
              if (confirm("Remove this callout?")) remove?.();
            }}
          >
            <Trash2 />
          </button>
        </div>
      )}
    </div>
  );
}
/** A template photo is independent from writing. The CSS float in the text
 * editor reserves this exact space, including its caption and controls. */
function PhotoSlot({
  item,
  index,
  locked = false,
  upload,
  change,
  remove,
  sharedSource,
}: {
  item?: Photo;
  index: number;
  locked?: boolean;
  upload?: () => void;
  change?: (values: Partial<Photo>) => void;
  remove?: () => void;
  sharedSource?: string;
}) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    if (sharedSource !== undefined) { setSrc(sharedSource); return; }
    let alive = true,
      url = "";
    setSrc("");
    if (item)
      assets
        .get(item.id)
        .then((data) => {
          if (data && alive) setSrc((url = URL.createObjectURL(data.blob)));
        })
        .catch(() => {});
    return () => {
      alive = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [item?.id, sharedSource]);
  return (
    <div
      className={"photo-slot" + (item ? " filled" : " empty-slot")}
      aria-label={`Photo slot on page ${index + 1}`}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {!item ? (
        locked ? (
          <div className="slot-placeholder readonly">
            <ImagePlus />
            <span>Photo</span>
          </div>
        ) : (
          <button
            type="button"
            className="slot-placeholder"
            aria-label={`Upload photo on page ${index + 1}`}
            onClick={upload}
          >
            <ImagePlus />
            <strong>Add photo</strong>
            <span>Tap to upload</span>
          </button>
        )
      ) : (
        <>
          <div className="slot-image">
            {src ? (
              <img
                alt={item.caption || "Page photo"}
                src={src}
                draggable={false}
                style={{ objectFit: item.slotFit || "contain" }}
              />
            ) : (
              <span>Loading photo…</span>
            )}
          </div>
          {!locked && (
            <div className="slot-actions">
              <button
                type="button"
                title="Replace slot photo"
                aria-label={`Replace photo on page ${index + 1}`}
                onClick={upload}
              >
                <ImagePlus />
              </button>
              <button
                type="button"
                title="Switch image fit"
                aria-label={`Fit photo on page ${index + 1}`}
                onClick={() =>
                  change?.({
                    slotFit: item.slotFit === "cover" ? "contain" : "cover",
                  })
                }
              >
                <Maximize2 />
              </button>
              <button
                type="button"
                title="Remove slot photo"
                aria-label={`Remove photo on page ${index + 1}`}
                onClick={remove}
              >
                <Trash2 />
              </button>
            </div>
          )}
          {locked ? (
            <div className="slot-caption">{item.caption}</div>
          ) : (
            <input
              className="slot-caption"
              aria-label={`Photo caption on page ${index + 1}`}
              placeholder="Caption (optional)"
              value={item.caption}
              onChange={(e) => change?.({ caption: e.target.value })}
            />
          )}
        </>
      )}
    </div>
  );
}
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
function drag(
  e: React.PointerEvent,
  fn: (dx: number, dy: number) => void,
  onEnd?: () => void,
) {
  e.stopPropagation();
  const t = e.currentTarget as HTMLElement,
    scale = t.closest(".leaf")!.getBoundingClientRect().width / 460;
  t.setPointerCapture(e.pointerId);
  t.onpointermove = (m) =>
    fn((m.clientX - e.clientX) / scale, (m.clientY - e.clientY) / scale);
  t.onlostpointercapture = () => {
    t.onpointermove = null;
    onEnd?.();
  };
}
function Ink({
  p,
  tool,
  color,
  size,
  change,
  remember,
}: {
  p: Leaf;
  tool: string;
  color: string;
  size: number;
  change: (v: Stroke[]) => void;
  remember: () => void;
}) {
  const working = useRef<Stroke | null>(null);
  function draw(e: React.PointerEvent<SVGSVGElement>, first = false) {
    if (!first && !working.current) return;
    const r = e.currentTarget.getBoundingClientRect(),
      x = Math.round(((e.clientX - r.left) * 460) / r.width),
      y = Math.round(((e.clientY - r.top) * 640) / r.height);
    if (first) {
      remember();
      e.currentTarget.setPointerCapture(e.pointerId);
      working.current = { path: "M" + x + " " + y, color, size };
    }
    if (tool === "Erase") {
      const hits = new Set(
        Array.from(e.currentTarget.querySelectorAll("path")).map((path, i) =>
          path.isPointInStroke(new DOMPoint(x, y)) ? i : -1,
        ),
      );
      if (hits.size > 1 || !hits.has(-1))
        change(p.ink.filter((_, i) => !hits.has(i)));
    } else {
      const stroke = {
        ...working.current!,
        path: working.current!.path + "L" + x + " " + y,
      };
      working.current = stroke;
      change([...(first ? p.ink : p.ink.slice(0, -1)), stroke]);
    }
  }
  return (
    <svg
      className="ink"
      style={{
        pointerEvents: ["Pen", "Erase"].includes(tool) ? "auto" : "none",
      }}
      viewBox="0 0 460 640"
      onPointerDown={(e) => draw(e, true)}
      onPointerMove={(e) => draw(e)}
      onLostPointerCapture={() => (working.current = null)}
    >
      {p.ink.map((s, i) => (
        <path
          key={i}
          d={s.path}
          fill="none"
          strokeWidth={s.size}
          stroke={s.color}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
    </svg>
  );
}
/** Render the neighbouring pages offscreen so the drag has the genuine
 * paper, writing and independent media available immediately. */
export function MotionPage({
  leaf,
  paper,
  index,
  mediaSources,
}: {
  leaf?: Leaf;
  paper: string;
  index: number;
  mediaSources?: Record<string,string>;
}) {
  const layout = leaf?.paper || paper;
  const geometry = layoutMedia(
    leaf || { paper: layout, photos: [], boxes: [] },
  );
  const slot = isPhotoPaper(layout)
    ? leaf?.photos.find((x) => x.slot)
    : undefined;
  return (
    <div className={"leaf " + layout}>
      <div className="entry">
        {leaf?.title || <span style={{ color: "#928b7d" }}>Entry title</span>}
      </div>
      {leaf?.mark && (
        <span className="mark">
          <Bookmark fill="currentColor" />
        </span>
      )}
      <WrapSurface layout={geometry}>
        <div
          className="writing"
          style={{
            textAlign: (leaf?.align ||
              "left") as React.CSSProperties["textAlign"],
          }}
          dangerouslySetInnerHTML={{ __html: leaf?.html || "" }}
        />
      </WrapSurface>
      {isPhotoPaper(layout) && <PhotoSlot item={slot} index={index} locked sharedSource={mediaSources ? (slot ? mediaSources[slot.id] || "" : "") : undefined}/>}
      {leaf?.photos
        .filter((item) => item !== slot)
        .map((item) => (
          <Picture
            key={item.id}
            item={item}
            rect={mediaRect(geometry, item.id)!}
            active={false}
            locked
            sharedSource={mediaSources ? mediaSources[item.id] || "" : undefined}
            choose={() => {}}
            update={() => {}}
            remove={() => {}}
          />
        ))}
      {leaf?.boxes.map((box) => (
        <WrappedCallout
          key={box.id}
          item={box}
          rect={mediaRect(geometry, box.id)!}
          locked
        />
      ))}
      {leaf && (
        <Ink
          p={leaf}
          tool=""
          color=""
          size={0}
          change={() => {}}
          remember={() => {}}
        />
      )}
      <small>{index + 1}</small>
    </div>
  );
}
function Index({ b, jump }: { b: Book; jump: (i: number) => void }) {
  const [q, set] = useState(""),
    [kind, choose] = useState("Pages");
  return (
    <>
      <h2>{b.title}</h2>
      <input
        placeholder="Search this book"
        value={q}
        onChange={(e) => set(e.target.value)}
      />
      <div className="tabs">
        {["Pages", "Contents", "Bookmarks"].map((k) => (
          <button key={k} aria-pressed={k === kind} onClick={() => choose(k)}>
            {k}
          </button>
        ))}
      </div>
      <div className="thumbs">
        {b.pages.map(
          (p, i) =>
            plain(p).toLowerCase().includes(q.toLowerCase()) &&
            (kind === "Pages" || (kind === "Bookmarks" ? p.mark : p.title)) && (
              <button key={p.id} onClick={() => jump(i)}>
                <div className={"thumb " + p.paper}>
                  {plain(p).slice(0, 220)}
                  <svg viewBox="0 0 460 640">
                    {p.ink.map((s, j) => (
                      <path
                        key={j}
                        d={s.path}
                        stroke={s.color}
                        fill="none"
                        strokeWidth={s.size}
                      />
                    ))}
                  </svg>
                </div>
                {p.mark ? "★ " : ""}
                {i + 1} {p.title}
              </button>
            ),
        )}
      </div>
    </>
  );
}
type Props = {
  b: Book;
  save: (b: Book, checkpoint?: boolean) => void;
  exit: () => void;
  status: React.ReactNode;
  versions: () => void;
  preferredView?: "spread" | "single";
};
export function Writer({
  b,
  save,
  exit,
  status,
  versions,
  preferredView,
}: Props) {
  const [at, select] = useState(b.last),
    [tool, mode] = useState("Write"),
    [color, tint] = useState("#284c40"),
    [size, width] = useState(3),
    [zoom, scale] = useState(1),
    [fit, setFit] = useState(0.9),
    [popup, show] = useState(""),
    [active, choose] = useState(""),
    [printing, print] = useState(false),
    [motion, setMotion] = useState(false),
    [coverReady, setCoverReady] = useState(!b.coverAsset),
    [focusPage, setFocusPage] = useState(preferredView === "single"),
    [pageFit, setPageFit] = useState(1),
    [quiet, setQuiet] = useState(false),
    [toolsRevealed, setToolsRevealed] = useState(false),
    [toolPanel, setToolPanel] = useState<"" | "format" | "insert">(""),
    [paperTarget, setPaperTarget] = useState(b.last);
  const previousView = useRef<{ single: boolean; zoom: number } | null>(null);
  const controlsVisible = !quiet || toolsRevealed;
  const start = at - (at % 2),
    p = b.pages[at],
    file = useRef<HTMLInputElement>(null);
  const slotFile = useRef<HTMLInputElement>(null),
    slotTarget = useRef<string>("");
  const restore = useRef({ index: -1, marked: "" });
  const history = useRef<EditHistory | null>(null);
  if (!history.current) history.current = new EditHistory(b, at);
  const historyGroup = useRef("");
  const current = useRef(b);
  current.current = b;
  const area = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const pendingZoom = useRef<{
    x: number;
    y: number;
    clientX: number;
    clientY: number;
  } | null>(null);
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const spreadRef = useRef<HTMLDivElement>(null);
  const artworkRef = useRef<HTMLDivElement>(null);
  const motionRef = useRef(false);
  const cancelMotion = useRef<(() => void) | undefined>(undefined);
  const pendingTurn = useRef<{ old: HTMLElement[]; direction: number } | null>(
    null,
  );
  const previewRef = useRef<HTMLDivElement>(null);
  const gesture = useRef<{
    pointerId: number;
    target: number;
    direction: number;
    startX: number;
    startY: number;
    width: number;
    began: number;
    lastX: number;
    lastTime: number;
    velocity: number;
    progress: number;
    maxDistance: number;
    control: SheetControl;
  } | null>(null);
  const didOpen = useRef(false);
  const releaseMotion = () => {
    motionRef.current = false;
    setMotion(false);
  };
  function lockMotion() {
    motionRef.current = true;
    setMotion(true);
  }
  useEffect(() => () => cancelMotion.current?.(), []);
  useLayoutEffect(() => {
    const ro = new ResizeObserver(([e]) => {
      const w = Math.max(100, e.contentRect.width - 22),
        h = Math.max(120, e.contentRect.height - 24);
      setFit(Math.min(w / 920, h / 640, 1.35));
      // In mobile quiet mode, keep the notebook's full readable width even
      // when the on-screen keyboard reduces the available height. Scroll the
      // desk vertically rather than squeezing the paper while the user types.
      const phoneQuiet =
        quiet && window.matchMedia("(max-width: 760px)").matches;
      setPageFit(Math.min(w / 460, phoneQuiet ? 1.35 : h / 640, 1.35));
    });
    ro.observe(area.current!);
    return () => ro.disconnect();
  }, [quiet]);
  useLayoutEffect(() => {
    for (const i of [start, start + 1]) {
      const el = document.getElementById("edit" + i);
      if (!el || !b.pages[i]) continue;
      if (restore.current.index === i) {
        el.innerHTML = restore.current.marked;
        const m = el.querySelector("[data-caret]")!;
        el.focus();
        const r = document.createRange();
        r.setStartBefore(m);
        r.collapse(true);
        m.remove();
        getSelection()!.removeAllRanges();
        getSelection()!.addRange(r);
        restore.current = { index: -1, marked: "" };
      } else if (el.innerHTML !== b.pages[i].html)
        el.innerHTML = b.pages[i].html;
    }
    const spread = spreadRef.current;
    if (spread && pendingTurn.current) {
      const { old, direction } = pendingTurn.current;
      pendingTurn.current = null;
      cancelMotion.current = turnSheet(spread, old, direction, releaseMotion);
    }
    if (
      spread &&
      coverReady &&
      !didOpen.current &&
      artworkRef.current?.firstElementChild
    ) {
      didOpen.current = true;
      if (!reducedMotion()) {
        lockMotion();
        cancelMotion.current = moveCover(
          spread,
          artworkRef.current.firstElementChild as HTMLElement,
          false,
          releaseMotion,
        );
      }
    }
    if (printing) {
      setTimeout(() => {
        window.print();
        print(false);
      }, 550);
    }
  }, [b, start, printing, coverReady]);

  function saveEdit(book: Book, index: number, checkpoint = false, group = "") {
    // Any intentional writing or layout edit turns an example into a real book.
    book.sample = false;
    book.last = index;
    history.current!.record(book, index, group);
    save(book, checkpoint);
  }
  function update(i: number, values: Partial<Leaf>) {
    const book = current.current;
    const key = Object.keys(values).join(",");
    const group =
      key === "title" || key === "ink" ? key + ":" + book.pages[i].id : "";
    Object.assign(book.pages[i], values, { edited: Date.now() });
    saveEdit(book, i, false, group);
  }
  function reflowMedia(i: number) {
    const book = current.current;
    reflowPaper(book, i);
    saveEdit(book, i, true, historyGroup.current);
    history.current!.breakGroup();
    historyGroup.current = "";
  }
  function updateMedia(i: number, values: Partial<Leaf>, reflow = false) {
    const book = current.current;
    const group = reflow ? "" : "media:" + book.pages[i].id;
    historyGroup.current = group;
    Object.assign(book.pages[i], values, { edited: Date.now() });
    if (reflow) reflowPaper(book, i);
    saveEdit(book, i, reflow, group);
  }
  function resetEditor(index: number) {
    restore.current = { index: -1, marked: "" };
    savedSelection.current = null;
    select(index);
    choose("");
    show("");
    document.activeElement instanceof HTMLElement &&
      document.activeElement.blur();
    getSelection()?.removeAllRanges();
  }
  function editStep(direction: "undo" | "redo") {
    if (motionRef.current || document.querySelector("dialog[open]")) return;
    const book = current.current;
    const index = history.current!.step(book, at, direction);
    if (index === undefined) return;
    resetEditor(index);
    save(book);
  }
  function addPage() {
    const book = current.current;
    history.current!.navigate(at);
    const index = insertPage(book, at);
    resetEditor(index);
    saveEdit(book, index, true);
  }
  function removePage() {
    const book = current.current;
    if (book.pages.length <= 1 || motionRef.current) return;
    show("delete-page");
  }
  function confirmDeletePage() {
    const book = current.current;
    history.current!.navigate(at);
    const index = deletePage(book, at);
    if (index === undefined) return;
    resetEditor(index);
    saveEdit(book, index, true);
  }
  useEffect(() => {
    const shortcuts = (e: KeyboardEvent) => {
      if (
        e.isComposing ||
        !(e.ctrlKey || e.metaKey) ||
        e.altKey ||
        document.querySelector("dialog[open]")
      )
        return;
      const key = e.key.toLowerCase();
      if (key === "z" || key === "y") {
        e.preventDefault();
        editStep(key === "y" || e.shiftKey ? "redo" : "undo");
      }
    };
    const nativeHistory = (e: Event) => {
      const event = e as InputEvent;
      if (event.inputType === "insertParagraph" && event.cancelable && !event.isComposing && !manualEdit.current) {
        // Virtual keyboards may send beforeinput without a keydown event.
        const editor = event.target instanceof HTMLElement ? event.target.closest<HTMLElement>(".spread > .leaf .writing[contenteditable=true]") : null;
        if (editor?.id.startsWith("edit") && structuredEnter(editor)) {
          event.preventDefault();
          input(editor, Number(editor.id.slice(4)));
          return;
        }
      }
      if (
        event.inputType === "historyUndo" ||
        event.inputType === "historyRedo"
      ) {
        if (event.cancelable && !document.querySelector("dialog[open]")) {
          event.preventDefault();
          editStep(event.inputType === "historyRedo" ? "redo" : "undo");
        }
      }
    };
    window.addEventListener("keydown", shortcuts, true);
    window.addEventListener("beforeinput", nativeHistory, true);
    return () => {
      window.removeEventListener("keydown", shortcuts, true);
      window.removeEventListener("beforeinput", nativeHistory, true);
    };
  });
  function showPaper() {
    setPaperTarget(at);
    show("paper");
  }
  function changePaper(index: number, paper: string) {
    const book = current.current,
      leaf = book.pages[index];
    if (!leaf || leaf.paper === paper) return;
    const needsReflow = true;
    leaf.paper = paper;
    leaf.edited = Date.now();
    if (needsReflow) reflowPaper(book, index);
    saveEdit(book, index, true);
  }
  function applyPaperToBook(paper: string) {
    if (
      !confirm(
        `Apply ${paperLabel(paper)} to every page? Writing and pictures will be kept.`,
      )
    )
      return;
    const book = current.current;
    const reflow = book.pages
      .map((leaf, i) => (leaf.paper !== paper ? i : -1))
      .filter((i) => i >= 0);
    book.paper = paper;
    book.pages.forEach((leaf) => {
      leaf.paper = paper;
      leaf.edited = Date.now();
    });
    reflow.forEach((i) => reflowPaper(book, i));
    saveEdit(book, at, true);
    show("");
  }
  function pickSlot(index: number) {
    if (motionRef.current) return;
    const leaf = current.current.pages[index];
    slotTarget.current = leaf.id;
    select(index);
    current.current.last = index;
    slotFile.current?.click();
  }
  async function insertSlotPhoto(file: File) {
    const target = slotTarget.current;
    if (!target) return;
    try {
      const key = await photo(file);
      const index = current.current.pages.findIndex((x) => x.id === target);
      if (index < 0) return;
      const leaf = current.current.pages[index],
        previous = leaf.photos.find((x) => x.slot);
      const item: Photo = {
        id: key,
        x: 242,
        y: 74,
        w: 176,
        angle: 0,
        frame: true,
        caption: previous?.caption || "",
        slot: true,
        slotFit: previous?.slotFit || "contain",
      };
      update(index, { photos: [...leaf.photos.filter((x) => !x.slot), item] });
      mode("Write");
    } catch {
      alert(
        "Could not add this photo. Check the file format and available storage.",
      );
    }
  }
  function go(i: number, animate = false) {
    if (i < 0 || motionRef.current) return;
    if (animate && i - (i % 2) !== start && !reducedMotion()) {
      const old = capturePages(spreadRef.current);
      if (old.length === 2) {
        pendingTurn.current = { old, direction: i > start ? 1 : -1 };
        lockMotion();
      }
    }
    const book = current.current;
    const extended = i >= book.pages.length;
    history.current!.navigate(at);
    while (i >= book.pages.length) book.pages.push(page(book.paper));
    select(i);
    book.last = i;
    if (extended) saveEdit(book, i, true);
    else {
      history.current!.navigate(i);
      save(book);
    }
    show("");
    choose("");
    if (!focusPage) area.current?.scrollTo(0, 0);
  }
  function beginTurn(
    e: React.PointerEvent<HTMLButtonElement>,
    direction: number,
  ) {
    e.stopPropagation();
    if (
      motionRef.current ||
      reducedMotion() ||
      (e.pointerType === "mouse" && e.button !== 0)
    )
      return;
    const target =
      direction > 0
        ? focusPage
          ? at + 1
          : Math.min(start + 2, b.pages.length)
        : focusPage
          ? at - 1
          : start - 2;
    if (target < 0 || !spreadRef.current) return;
    const nextStart = target - (target % 2);
    const control =
      nextStart === start && focusPage
        ? focusPan(spreadRef.current, direction)
        : createSheet(
            spreadRef.current,
            capturePages(spreadRef.current),
            getPreviewPages(previewRef.current, nextStart),
            direction,
            true,
          );
    if (!control) return;
    e.preventDefault();
    if (document.activeElement instanceof HTMLElement)
      document.activeElement.blur();
    e.currentTarget.setPointerCapture(e.pointerId);
    const width = focusPage
      ? spreadRef.current.getBoundingClientRect().width / 2
      : spreadRef.current.getBoundingClientRect().width;
    gesture.current = {
      pointerId: e.pointerId,
      target,
      direction,
      startX: e.clientX,
      startY: e.clientY,
      width,
      began: performance.now(),
      lastX: e.clientX,
      lastTime: performance.now(),
      velocity: 0,
      progress: 0,
      maxDistance: 0,
      control,
    };
    cancelMotion.current = control.cancel;
    lockMotion();
  }
  function moveTurn(e: React.PointerEvent<HTMLButtonElement>) {
    const g = gesture.current;
    if (!g || g.pointerId !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    const now = performance.now();
    g.progress = dragProgress(g.startX, e.clientX, g.direction, g.width);
    g.maxDistance = Math.max(
      g.maxDistance,
      Math.hypot(e.clientX - g.startX, e.clientY - g.startY),
    );
    if (now > g.lastTime) {
      g.velocity = ((g.lastX - e.clientX) * g.direction) / (now - g.lastTime);
      g.lastX = e.clientX;
      g.lastTime = now;
    }
    g.control.render(g.progress);
  }
  function endTurn(
    e: React.PointerEvent<HTMLButtonElement>,
    cancelled = false,
  ) {
    const g = gesture.current;
    if (!g || g.pointerId !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    gesture.current = null;
    const now = performance.now();
    const recentVelocity = now - g.lastTime < 120 ? g.velocity : 0;
    const progress = dragProgress(g.startX, e.clientX, g.direction, g.width);
    const distance = Math.max(
      g.maxDistance,
      Math.hypot(e.clientX - g.startX, e.clientY - g.startY),
    );
    const commit =
      !cancelled &&
      commitGesture(progress, distance, recentVelocity, now - g.began);
    g.control.render(cancelled ? g.progress : progress);
    g.control.settle(commit, () => {
      releaseMotion();
      if (commit) go(g.target, false);
    });
  }
  function toggleQuiet() {
    if (motionRef.current) return;
    if (!quiet) {
      previousView.current = { single: focusPage, zoom };
      setToolsRevealed(false);
      if (window.matchMedia("(max-width: 760px)").matches) {
        setFocusPage(true);
        scale(1);
      }
      setQuiet(true);
    } else {
      setQuiet(false);
      setToolsRevealed(false);
      if (previousView.current) {
        setFocusPage(previousView.current.single);
        scale(previousView.current.zoom);
      }
      previousView.current = null;
    }
  }
  useEffect(() => {
    if (!quiet) return;
    const onEscape = (e: KeyboardEvent) => {
      if (
        e.key === "Escape" &&
        !document.querySelector("dialog[open]") &&
        !e.isComposing
      ) {
        e.preventDefault();
        toggleQuiet();
      }
    };
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, [quiet, focusPage, zoom]);
  function closeBook() {
    if (motionRef.current) return;
    const spread = spreadRef.current,
      cover = artworkRef.current?.firstElementChild;
    if (!spread || !cover || reducedMotion()) {
      exit();
      return;
    }
    document.activeElement instanceof HTMLElement &&
      document.activeElement.blur();
    lockMotion();
    cancelMotion.current = moveCover(spread, cover as HTMLElement, true, exit);
  }
  function input(el: HTMLElement, i: number, group = "") {
    const book = current.current;
    book.pages[i].edited = Date.now();
    restore.current = flow(book, i, el);
    const index = restore.current.index >= 0 ? restore.current.index : i;
    if (restore.current.index >= 0) select(index);
    saveEdit(book, index, false, group);
  }
  const savedSelection = useRef<{ page: number; range: Range } | null>(null);
  const manualEdit = useRef(false);
  useEffect(() => {
    const remember = () => {
      const sel = getSelection();
      if (!sel?.rangeCount) return;
      const editing = selectionElement()?.closest<HTMLElement>(
        ".spread > .leaf .writing",
      );
      if (editing?.id.startsWith("edit"))
        savedSelection.current = {
          page: Number(editing.id.slice(4)),
          range: sel.getRangeAt(0).cloneRange(),
        };
    };
    document.addEventListener("selectionchange", remember);
    return () => document.removeEventListener("selectionchange", remember);
  }, []);
  function editorAt() {
    const el = document.getElementById("edit" + at)!;
    if (!el.contains(getSelection()?.anchorNode || null)) {
      el.focus();
      const selected = savedSelection.current;
      if (
        selected?.page === at &&
        el.contains(selected.range.startContainer) &&
        el.contains(selected.range.endContainer)
      ) {
        getSelection()?.removeAllRanges();
        getSelection()?.addRange(selected.range);
      } else placeCaret(el);
    }
    return el;
  }
  function command(cmd: string, value = "") {
    if (motionRef.current) return;
    mode("Write");
    const el = editorAt();
    if (cmd === "insertUnorderedList" || cmd === "insertOrderedList") {
      const item = checklistItem(el);
      if (item) {
        const list = item.parentElement!;
        list
          .querySelectorAll("input.task-check")
          .forEach((box) => box.remove());
        list
          .querySelectorAll("li[data-checked]")
          .forEach((li) => li.removeAttribute("data-checked"));
        list.removeAttribute("data-checklist");
        list.removeAttribute("data-checklist-id");
        if (cmd === "insertOrderedList") {
          const numbered = document.createElement("ol");
          while (list.firstChild) numbered.append(list.firstChild);
          list.replaceWith(numbered);
        }
        placeCaret(item);
        input(el, at);
        return;
      }
    }
    if (cmd === "formatBlock" && ["h2", "h3", "blockquote"].includes(value)) {
      const collapsed = getSelection()?.isCollapsed;
      const before = new Set(el.querySelectorAll(value));
      manualEdit.current = true;
      try { document.execCommand(cmd, false, value); }
      finally { manualEdit.current = false; }
      // Chromium may leave its caret just outside a newly formatted empty
      // line (especially in older notes with soft newlines). Restore it
      // to the block the toolbar actually created, without moving a selection.
      const active = selectionElement()?.closest(value);
      if (collapsed && (!active || !el.contains(active))) {
        const inserted = [...el.querySelectorAll<HTMLElement>(value)].filter(node => !before.has(node));
        if (inserted.length === 1) placeCaret(inserted[0], !!inserted[0].textContent?.trim());
      }
      input(el, at);
      return;
    }
    document.execCommand(cmd, false, value);
  }
  function addChecklist() {
    if (motionRef.current) return;
    mode("Write");
    setToolPanel("");
    const el = editorAt();
    const existing = checklistItem(el);
    if (existing) {
      const next = taskItem();
      existing.after(next);
      placeCaret(next, false);
      input(el, at);
      return;
    }
    const selected = getSelection()?.toString() || "";
    const list = taskList(selected);
    const token = id();
    list.dataset.checklistId = token;
    manualEdit.current = true;
    document.execCommand(
      "insertHTML",
      false,
      list.outerHTML + "<div><br></div>",
    );
    manualEdit.current = false;
    const inserted = el.querySelector<HTMLElement>(
      `ul[data-checklist-id="${token}"]`,
    );
    if (inserted) {
      const first = inserted.querySelector<HTMLElement>("li");
      if (first) placeCaret(first, !!selected);
    }
    input(el, at);
  }
  function addTextBox() {
    mode("Write");
    setToolPanel("");
    const key = id(),
      leaf = current.current.pages[at];
    updateMedia(
      at,
      {
        boxes: [
          ...leaf.boxes,
          {
            id: key,
            x: 242,
            y: 180,
            w: 176,
            h: 130,
            flowAlign: "right",
            text: "",
          },
        ],
      },
      true,
    );
    choose(key);
  }
  function togglePanel(panel: "format" | "insert") {
    mode("Write");
    setToolPanel(toolPanel === panel ? "" : panel);
  }
  function btn(
    label: string,
    icon: React.ReactNode,
    action: () => void,
    on = false,
  ) {
    return (
      <button
        key={label}
        title={label}
        aria-label={label}
        aria-pressed={on}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          if (!motionRef.current) action();
        }}
      >
        {icon}
      </button>
    );
  }
  const z = (focusPage ? pageFit : fit) * zoom;
  function zoomBook(value: number, point?: { x: number; y: number }) {
    if (motionRef.current) return;
    const next = Math.round(clamp(value, 1, 4) * 100) / 100;
    if (next === zoomRef.current) return;
    const desk = area.current,
      stage = stageRef.current;
    if (desk && stage && next > 1) {
      const view = desk.getBoundingClientRect(),
        book = stage.getBoundingClientRect();
      const clientX = point?.x ?? view.left + view.width / 2;
      const clientY = point?.y ?? view.top + view.height / 2;
      pendingZoom.current = {
        x: clamp((clientX - book.left) / book.width, 0, 1),
        y: clamp((clientY - book.top) / book.height, 0, 1),
        clientX,
        clientY,
      };
    } else pendingZoom.current = null;
    zoomRef.current = next;
    scale(next);
  }
  useLayoutEffect(() => {
    const desk = area.current,
      stage = stageRef.current;
    const anchor = pendingZoom.current;
    pendingZoom.current = null;
    if (!desk || !stage) return;
    if (zoom === 1) {
      desk.scrollTo(0, 0);
      return;
    }
    if (anchor) {
      const book = stage.getBoundingClientRect();
      desk.scrollBy(
        book.left + book.width * anchor.x - anchor.clientX,
        book.top + book.height * anchor.y - anchor.clientY,
      );
    }
  }, [zoom]);
  useLayoutEffect(() => {
    if (zoomRef.current === 1) area.current?.scrollTo(0, 0);
  }, [focusPage, at]);
  // Native browser pinch-zoom scales the whole application and can expose
  // blank margins on Android. Handle two-finger zoom only on the book desk.
  // Single-finger scrolling, drawing, editing and page swipes remain unchanged.
  useEffect(() => {
    const desk = area.current;
    if (!desk) return;
    let pinch: { distance: number; zoom: number } | null = null;
    const distance = (a: Touch, b: Touch) =>
      Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    const begin = (e: TouchEvent) => {
      if (e.touches.length !== 2 || motionRef.current || tool !== "Write")
        return;
      const d = distance(e.touches[0], e.touches[1]);
      if (d < 1) return;
      pinch = { distance: d, zoom: zoomRef.current };
      if (e.cancelable) e.preventDefault();
    };
    const move = (e: TouchEvent) => {
      if (!pinch || e.touches.length !== 2) return;
      if (e.cancelable) e.preventDefault();
      const a = e.touches[0],
        b = e.touches[1];
      zoomBook((pinch.zoom * distance(a, b)) / pinch.distance, {
        x: (a.clientX + b.clientX) / 2,
        y: (a.clientY + b.clientY) / 2,
      });
    };
    const end = () => {
      pinch = null;
    };
    desk.addEventListener("touchstart", begin, { passive: false });
    desk.addEventListener("touchmove", move, { passive: false });
    desk.addEventListener("touchend", end);
    desk.addEventListener("touchcancel", end);
    return () => {
      desk.removeEventListener("touchstart", begin);
      desk.removeEventListener("touchmove", move);
      desk.removeEventListener("touchend", end);
      desk.removeEventListener("touchcancel", end);
    };
  }, [tool]);
  const nextPage = () =>
    go(focusPage ? at + 1 : Math.min(start + 2, b.pages.length), true);
  const previousPage = () => go(focusPage ? at - 1 : start - 2, true);
  return (
    <div
      className={"writer" + (quiet ? " quiet-writing" : "")}
      data-moving={motion}
      data-cover-loading={!coverReady}
    >
      <header className="writer-bar">
        {quiet ? (
          <button
            className="quiet-exit"
            title="Exit focus mode"
            aria-label="Exit focus mode"
            onMouseDown={(e) => e.preventDefault()}
            onClick={toggleQuiet}
            disabled={motion}
          >
            <Minimize2 /> <span>Done</span>
          </button>
        ) : (
          <button onClick={closeBook} disabled={motion}>
            <ArrowLeft /> Library
          </button>
        )}
        <h3>{b.title}</h3>
        {status}
        {quiet ? (
          <button
            className="quiet-tools-toggle"
            title={toolsRevealed ? "Hide editing tools" : "Show editing tools"}
            aria-label={
              toolsRevealed ? "Hide editing tools" : "Show editing tools"
            }
            aria-expanded={toolsRevealed}
            aria-controls="writing-tools"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setToolsRevealed(!toolsRevealed)}
            disabled={motion}
          >
            <SlidersHorizontal /> <span>Tools</span>
          </button>
        ) : (
          <>
            <button
              className="quiet-enter"
              title="Distraction-free writing"
              aria-label="Distraction-free writing"
              onMouseDown={(e) => e.preventDefault()}
              onClick={toggleQuiet}
              disabled={motion}
            >
              <Maximize2 /> <span>Focus</span>
            </button>
            <button title="Version history" onClick={versions}>
              <History />
            </button>
            <button title="Print or save PDF" onClick={() => print(true)}>
              <Printer />
            </button>
          </>
        )}
      </header>
      <section
        className={
          "tools editor-tools" + (!controlsVisible ? " quiet-hidden" : "")
        }
        id="writing-tools"
        hidden={!controlsVisible}
        aria-label="Writing tools"
      >
        <div className="tool-primary">
          <div className="mode-switch" role="group" aria-label="Writing mode">
            <button
              className="tool-main"
              aria-pressed={tool === "Write"}
              title="Write"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                mode("Write");
                setToolPanel("");
              }}
            >
              <Type />
              <span>Write</span>
            </button>
            <button
              className="tool-main"
              aria-pressed={tool !== "Write"}
              title="Draw"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                mode("Pen");
                setToolPanel("");
              }}
            >
              <PenLine />
              <span>Draw</span>
            </button>
          </div>
          <span className="toolbar-divider" aria-hidden="true" />
          <button
            className="tool-main"
            aria-label="Text formatting"
            aria-expanded={toolPanel === "format"}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => togglePanel("format")}
          >
            <Bold />
            <span>Format</span>
            <ChevronDown className="tool-chevron" />
          </button>
          <button
            className="tool-main"
            aria-label="Insert items"
            aria-expanded={toolPanel === "insert"}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => togglePanel("insert")}
          >
            <Plus />
            <span>Insert</span>
            <ChevronDown className="tool-chevron" />
          </button>
          <button
            className="tool-main task-quick"
            aria-label="Add checklist"
            onMouseDown={(e) => e.preventDefault()}
            onClick={addChecklist}
          >
            <ListChecks />
            <span>Checklist</span>
          </button>
          <button
            className="tool-main"
            aria-label="Paper style"
            onMouseDown={(e) => e.preventDefault()}
            onClick={showPaper}
          >
            <Layers />
            <span>Paper</span>
          </button>
        </div>
        <input
          hidden
          type="file"
          ref={file}
          accept="image/*"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            try {
              const image = await photoDetails(f);
              mode("Write");
              if (!file.current) return;
              const index = current.current.pages.findIndex(
                (x) => x.id === p.id,
              );
              if (index < 0) return;
              const leaf = current.current.pages[index];
              updateMedia(
                index,
                {
                  photos: [
                    ...leaf.photos,
                    {
                      id: image.id,
                      ratio: image.ratio,
                      x: 242,
                      y: 180,
                      w: 176,
                      flowAlign: "right",
                      angle: 0,
                      caption: "",
                      frame: true,
                    },
                  ],
                },
                true,
              );
              choose(image.id);
            } catch {
              alert(
                "Could not add the image. Check format and available storage.",
              );
            }
          }}
        />
        {tool === "Write" && toolPanel === "format" && (
          <div className="tool-tray" aria-label="Text format options">
            <div className="tool-group">
              {btn("Bold", <Bold />, () => command("bold"))}
              {btn("Italic", <Italic />, () => command("italic"))}
              {btn("Underline", <Underline />, () => command("underline"))}
              {btn("Highlight text", <Highlighter />, () =>
                command("hiliteColor", "#f5e8ac"),
              )}
              <select
                aria-label="Text size"
                value=""
                onChange={(e) => command("fontSize", e.target.value)}
              >
                <option value="">Size</option>
                {[2, 3, 4, 5, 6].map((n, i) => (
                  <option key={n} value={n}>
                    {[14, 16, 18, 24, 32][i]}
                  </option>
                ))}
              </select>
            </div>
            <div className="tool-group">
              {["left", "center", "right"].map((a, i) =>
                btn(
                  "Align " + a,
                  [<AlignLeft />, <AlignCenter />, <AlignRight />][i],
                  () => update(at, { align: a }),
                  p.align === a,
                ),
              )}
            </div>
            <div className="tool-group labeled">
              {btn(
                "Heading",
                <>
                  <Heading2 />
                  <span>Heading</span>
                </>,
                () => command("formatBlock", "h2"),
              )}
              {btn(
                "Subheading",
                <>
                  <Heading3 />
                  <span>Subheading</span>
                </>,
                () => command("formatBlock", "h3"),
              )}
              {btn(
                "Body text",
                <>
                  <Type />
                  <span>Body</span>
                </>,
                () => command("formatBlock", "div"),
              )}
              {btn(
                "Quote",
                <>
                  <Quote />
                  <span>Quote</span>
                </>,
                () => command("formatBlock", "blockquote"),
              )}
            </div>
          </div>
        )}
        {tool === "Write" && toolPanel === "insert" && (
          <div className="tool-tray insert-tray" aria-label="Insert options">
            {btn(
              "Add checklist",
              <>
                <ListChecks />
                <span>Checklist</span>
              </>,
              addChecklist,
            )}
            {btn(
              "Bulleted list",
              <>
                <List />
                <span>Bullets</span>
              </>,
              () => command("insertUnorderedList"),
            )}
            {btn(
              "Numbered list",
              <>
                <ListOrdered />
                <span>Numbered</span>
              </>,
              () => command("insertOrderedList"),
            )}
            {btn(
              "Divider",
              <>
                <Minus />
                <span>Divider</span>
              </>,
              () => command("insertHTML", "<hr><div><br></div>"),
            )}
            {btn(
              "Date stamp",
              <>
                <CalendarDays />
                <span>Date</span>
              </>,
              () => command("insertText", date(Date.now()) + " "),
            )}
            {btn(
              "Insert photo",
              <>
                <ImagePlus />
                <span>Photo</span>
              </>,
              () => file.current?.click(),
            )}
            {btn(
              "Add callout",
              <>
                <TextCursorInput />
                <span>Callout</span>
              </>,
              addTextBox,
            )}
          </div>
        )}
        {tool !== "Write" && (
          <div className="tool-tray drawing-tray" aria-label="Drawing tools">
            <label className="ink-control">
              <input
                aria-label="Ink colour"
                type="color"
                value={color}
                onChange={(e) => tint(e.target.value)}
              />
              <span>Ink</span>
            </label>
            <label className="ink-control thickness">
              <span>Size</span>
              <input
                aria-label="Thickness"
                type="range"
                min="1"
                max="16"
                value={size}
                onChange={(e) => width(+e.target.value)}
              />
            </label>
            {btn(
              "Erase stroke",
              <Eraser />,
              () => mode("Erase"),
              tool === "Erase",
            )}
          </div>
        )}
      </section>
      <input
        hidden
        ref={slotFile}
        type="file"
        accept="image/*"
        aria-label="Choose photo for page layout"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void insertSlotPhoto(f);
        }}
      />
      <div
        className="motion-previews"
        ref={previewRef}
        aria-hidden="true"
        inert
      >
        {[start - 2, start + 2]
          .filter((i) => i >= 0)
          .map((first) => (
            <div key={first} data-motion-start={first}>
              {[first, first + 1].map((i) => (
                <MotionPage
                  key={i}
                  leaf={b.pages[i]}
                  paper={b.paper}
                  index={i}
                />
              ))}
            </div>
          ))}
      </div>
      <div className="cover-source" ref={artworkRef} aria-hidden="true" inert>
        <Cover b={b} onReady={() => setCoverReady(true)} />
      </div>
      <div className={"desk" + (focusPage ? " page-focus" : "")} ref={area}>
        <div
          className="book-stage"
          ref={stageRef}
          style={{
            width: (focusPage ? 460 : 920) * z,
            height: 640 * z,
            margin: "auto",
          }}
        >
          <div
            className="spread"
            ref={spreadRef}
            key={start}
            style={{
              transform: "scale(" + z + ")",
              color: b.color,
              left: focusPage ? -(at % 2) * 460 * z : 0,
            }}
          >
            {[start, start + 1].map((i) => {
              const leaf = b.pages[i];
              if (!leaf)
                return (
                  <div
                    key="empty-leaf"
                    className={"leaf " + b.paper + " empty-leaf"}
                  >
                    <button className="empty-leaf-add" onClick={() => go(i)}>
                      <Plus /> Add a page
                    </button>
                  </div>
                );
              const geometry = layoutMedia(leaf);
              const slot = isPhotoPaper(leaf.paper)
                ? leaf.photos.find((x) => x.slot)
                : undefined;
              return (
                <div
                  key={leaf.id}
                  className={"leaf " + leaf.paper}
                  onPointerDown={() => {
                    if (i !== at) history.current!.navigate(i);
                    select(i);
                    choose("");
                    b.last = i;
                  }}
                >
                  <input
                    className="entry"
                    placeholder="Entry title"
                    aria-label={"Title on page " + (i + 1)}
                    value={leaf.title}
                    onChange={(e) => update(i, { title: e.target.value })}
                  />
                  <button
                    className="mark"
                    title={"Bookmark page " + (i + 1)}
                    onClick={() => update(i, { mark: !leaf.mark })}
                  >
                    <Bookmark fill={leaf.mark ? "currentColor" : "none"} />
                  </button>
                  <WrapSurface layout={geometry}>
                    <div
                      id={"edit" + i}
                      role="textbox"
                      aria-label={"Page " + (i + 1)}
                      className="writing"
                      style={{
                        textAlign:
                          leaf.align as React.CSSProperties["textAlign"],
                      }}
                      contentEditable
                      suppressContentEditableWarning
                      onFocus={() => {
                        if (i !== at) history.current!.navigate(i);
                        select(i);
                      }}
                      onDrop={(e) => e.preventDefault()}
                      onPaste={(e) => {
                        e.preventDefault();
                        history.current!.breakGroup();
                        manualEdit.current = true;
                        try {
                          document.execCommand(
                            "insertText",
                            false,
                            e.clipboardData.getData("text/plain"),
                          );
                        } finally {
                          manualEdit.current = false;
                        }
                        input(e.currentTarget, i);
                      }}
                      onClick={(e) => {
                        if (isTaskBox(e.target)) {
                          persistTask(e.target);
                          input(e.currentTarget, i);
                        }
                      }}
                      onKeyDown={(e) => {
                        if (isTaskBox(e.target) || e.nativeEvent.isComposing) return;
                        if (e.key === "Enter") {
                          if (!e.shiftKey && structuredEnter(e.currentTarget)) {
                            e.preventDefault();
                            input(e.currentTarget, i);
                            return;
                          }
                          // Native paragraphs keep new ordinary lines as distinct blocks.
                          // A deliberate Shift+Enter is the only soft line break.
                          if (!e.shiftKey) return;
                          e.preventDefault();
                          document.execCommand("insertLineBreak");
                        }
                        if (e.key === "Backspace" && i > 0 && !leaf.html) {
                          e.preventDefault();
                          go(i - 1);
                          requestAnimationFrame(() => {
                            const el = document.getElementById(
                              "edit" + (i - 1),
                            )!;
                            el.focus();
                            getSelection()?.selectAllChildren(el);
                            getSelection()?.collapseToEnd();
                          });
                        }
                      }}
                      onInput={(e) => {
                        if (
                          !manualEdit.current &&
                          !isTaskBox(e.target) &&
                          !(e.nativeEvent as InputEvent).isComposing
                        )
                          input(
                            e.currentTarget,
                            i,
                            [
                              "insertText",
                              "deleteContentBackward",
                              "deleteContentForward",
                            ].includes((e.nativeEvent as InputEvent).inputType)
                              ? "typing:" +
                                  leaf.id +
                                  ":" +
                                  (e.nativeEvent as InputEvent).inputType
                              : "",
                          );
                      }}
                      onCompositionEnd={(e) => input(e.currentTarget, i)}
                    />
                  </WrapSurface>
                  {isPhotoPaper(leaf.paper) && (
                    <PhotoSlot
                      item={slot}
                      index={i}
                      upload={() => pickSlot(i)}
                      change={(values) => {
                        if (slot)
                          update(i, {
                            photos: leaf.photos.map((x) =>
                              x.id === slot.id ? { ...x, ...values } : x,
                            ),
                          });
                      }}
                      remove={() => {
                        if (slot && confirm("Remove this photo from the slot?"))
                          update(i, {
                            photos: leaf.photos.filter((x) => x.id !== slot.id),
                          });
                      }}
                    />
                  )}
                  {leaf.photos.map((x) =>
                    x === slot ? null : (
                      <Picture
                        key={x.id}
                        item={x}
                        rect={mediaRect(geometry, x.id)!}
                        active={active === x.id}
                        choose={() => {
                          choose(x.id);
                          select(i);
                        }}
                        update={(values, reflow) =>
                          updateMedia(
                            i,
                            {
                              photos: current.current.pages[i].photos.map(
                                (a) =>
                                  a.id === x.id ? { ...a, ...values } : a,
                              ),
                            },
                            reflow,
                          )
                        }
                        settle={() => reflowMedia(i)}
                        remove={() =>
                          updateMedia(
                            i,
                            {
                              photos: current.current.pages[i].photos.filter(
                                (a) => a.id !== x.id,
                              ),
                            },
                            true,
                          )
                        }
                      />
                    ),
                  )}
                  {leaf.boxes.map((x) => (
                    <WrappedCallout
                      key={x.id}
                      item={x}
                      rect={mediaRect(geometry, x.id)!}
                      active={active === x.id}
                      choose={() => {
                        select(i);
                        choose(x.id);
                      }}
                      update={(values, reflow) =>
                        updateMedia(
                          i,
                          {
                            boxes: current.current.pages[i].boxes.map((a) =>
                              a.id === x.id ? { ...a, ...values } : a,
                            ),
                          },
                          reflow,
                        )
                      }
                      settle={() => reflowMedia(i)}
                      remove={() =>
                        updateMedia(
                          i,
                          {
                            boxes: current.current.pages[i].boxes.filter(
                              (a) => a.id !== x.id,
                            ),
                          },
                          true,
                        )
                      }
                    />
                  ))}
                  <Ink
                    p={leaf}
                    tool={tool}
                    color={color}
                    size={size}
                    remember={() => history.current!.breakGroup()}
                    change={(ink) => update(i, { ink })}
                  />
                  <small className={i === at ? "selected" : ""}>{i + 1}</small>
                  {(focusPage
                    ? i === at
                      ? [-1, 1]
                      : []
                    : [i % 2 ? 1 : -1]
                  ).map((direction) => (
                    <button
                      key={direction}
                      className={
                        "page-corner " +
                        (direction > 0 ? "right-corner" : "left-corner")
                      }
                      aria-label={
                        direction > 0
                          ? "Turn page forward"
                          : "Turn page backward"
                      }
                      title={
                        direction > 0
                          ? "Drag or tap to turn forward"
                          : "Drag or tap to turn backward"
                      }
                      disabled={direction < 0 && !(focusPage ? at : start)}
                      onPointerDown={(e) => beginTurn(e, direction)}
                      onPointerMove={moveTurn}
                      onPointerUp={(e) => endTurn(e)}
                      onPointerCancel={(e) => endTurn(e, true)}
                      onLostPointerCapture={(e) => endTurn(e, true)}
                      onClick={() => {
                        if (!motionRef.current)
                          (direction > 0 ? nextPage : previousPage)();
                      }}
                    />
                  ))}
                </div>
              );
            })}
          </div>
        </div>
      </div>
      <footer
        className={
          "writer-navigation" +
          (quiet ? " quiet-navigation" : "") +
          (controlsVisible ? " full-navigation" : "")
        }
      >
        <div
          className="page-actions"
          role="group"
          aria-label="Page and edit actions"
        >
          {controlsVisible && (
            <>
              {btn("Page index", <NotebookTabs />, () => show("index"))}
              <div
                className="paired-actions"
                role="group"
                aria-label="Manage pages"
              >
                {btn("Insert blank page", <Plus />, addPage)}
                <button
                  aria-label="Delete selected page"
                  title={"Delete page " + (at + 1)}
                  disabled={motion || b.pages.length <= 1}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={removePage}
                >
                  <Minus />
                </button>
              </div>
            </>
          )}
          <div
            className="paired-actions"
            role="group"
            aria-label="Edit history"
          >
            <button
              title="Undo"
              aria-label="Undo"
              disabled={motion || !history.current!.canUndo}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => editStep("undo")}
            >
              <Undo />
            </button>
            <button
              title="Redo"
              aria-label="Redo"
              disabled={motion || !history.current!.canRedo}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => editStep("redo")}
            >
              <Redo />
            </button>
          </div>
        </div>
        <div
          className="page-navigation"
          role="group"
          aria-label="Page navigation"
        >
          <button
            title="Previous spread"
            disabled={motion || !(focusPage ? at : start)}
            onClick={previousPage}
          >
            <ChevronLeft />
          </button>
          <button title="Go to page" onClick={() => show("jump")}>
            {focusPage || start + 1 === b.pages.length
              ? at + 1
              : `${start + 1}–${start + 2}`}{" "}
            / {b.pages.length}
          </button>
          <button title="Next spread" disabled={motion} onClick={nextPage}>
            <ChevronRight />
          </button>
          {btn(
            focusPage ? "Show two-page spread" : "Focus on one page",
            <BookOpen />,
            () => {
              if (!motionRef.current) {
                if (quiet) previousView.current = null;
                setFocusPage(!focusPage);
                scale(1);
              }
            },
            focusPage,
          )}
        </div>
        {controlsVisible && (
          <div className="zoom-actions" role="group" aria-label="Zoom">
            {btn("Zoom out", <Minus />, () => zoomBook(zoom - 0.5))}
            <button title="Fit spread" onClick={() => zoomBook(1)}>
              {zoom * 100}%
            </button>
            {btn("Zoom in", <Plus />, () => zoomBook(zoom + 0.5))}
          </div>
        )}
      </footer>
      {popup && (
        <Modal close={() => show("")}>
          {popup === "delete-page" ? (
            <>
              <h2>Delete page {at + 1}?</h2>
              <p>
                Writing, photos, callouts and drawings on this page will be
                removed. You can undo this while the book is open.
              </p>
              <div className="delete-page-actions">
                <button onClick={() => show("")}>Cancel</button>
                <button className="primary" onClick={confirmDeletePage}>
                  Delete page {at + 1}
                </button>
              </div>
            </>
          ) : popup === "index" ? (
            <Index b={b} jump={go} />
          ) : popup === "jump" ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                go(Number(new FormData(e.currentTarget).get("num")) - 1);
              }}
            >
              <h2>Go to page</h2>
              <input
                type="number"
                name="num"
                min={1}
                max={b.pages.length}
                defaultValue={at + 1}
                required
              />
              <button className="primary mt-4">Go</button>
            </form>
          ) : (
            <>
              <h2>Page paper</h2>
              <p>
                Choose a page first, then its layout. Other pages keep their own
                paper style.
              </p>
              <div
                className="paper-page-selector"
                role="group"
                aria-label="Choose page to customize"
              >
                {[start, start + 1]
                  .filter((i) => i < b.pages.length)
                  .map((i) => (
                    <button
                      type="button"
                      key={i}
                      aria-label={`Customize page ${i + 1}`}
                      aria-pressed={paperTarget === i}
                      onClick={() => {
                        setPaperTarget(i);
                        if (focusPage) {
                          select(i);
                          current.current.last = i;
                        }
                      }}
                    >
                      <span>Page {i + 1}</span>
                      <small>{paperLabel(b.pages[i].paper)}</small>
                    </button>
                  ))}
              </div>
              <div
                className="paper-layout-options"
                role="group"
                aria-label={`Paper styles for page ${paperTarget + 1}`}
              >
                {visiblePapers(b.pages[paperTarget].paper).map((t) => (
                  <button
                    key={t}
                    type="button"
                    aria-label={`${paperLabel(t)} paper for page ${paperTarget + 1}`}
                    aria-pressed={b.pages[paperTarget].paper === t}
                    onClick={() => changePaper(paperTarget, t)}
                  >
                    <div className={"paper-preview thumb " + t}>
                      {isPhotoPaper(t) && (
                        <div className="paper-preview-slot">
                          <ImagePlus />
                        </div>
                      )}
                    </div>
                    <span>{paperLabel(t)}</span>
                    <small>
                      {t === "Ruled"
                        ? "Everyday writing"
                        : t === "Blank"
                          ? "Free writing & drawing"
                          : t === "PhotoRuled"
                            ? "Picture with lined notes"
                            : t === "PhotoBlank"
                              ? "Picture with free text"
                              : "Existing style"}
                    </small>
                  </button>
                ))}
              </div>
              <p className="paper-layout-hint">
                Photo layouts reserve space for an image. Text wraps beside it
                and below. If you change back to ordinary paper, the image stays
                as a movable picture.
              </p>
              <button className="primary w-full" onClick={() => show("")}>
                Done
              </button>
              <button
                className="apply-book-paper"
                onClick={() => applyPaperToBook(b.pages[paperTarget].paper)}
              >
                Apply {paperLabel(b.pages[paperTarget].paper)} to entire book
              </button>
            </>
          )}
        </Modal>
      )}
      {printing && (
        <div className="printout">
          {b.pages.map((x, i) => {
            const geometry = layoutMedia(x);
            const slot = isPhotoPaper(x.paper)
              ? x.photos.find((p) => p.slot)
              : undefined;
            return (
              <div className={"leaf " + x.paper} key={x.id}>
                <div className="entry">{x.title}</div>
                <WrapSurface layout={geometry}>
                  <div
                    className="writing"
                    style={{ textAlign: x.align as "left" }}
                    dangerouslySetInnerHTML={{ __html: x.html }}
                  />
                </WrapSurface>
                {isPhotoPaper(x.paper) && (
                  <PhotoSlot item={slot} index={i} locked />
                )}
                {x.photos
                  .filter((a) => a !== slot)
                  .map((a) => (
                    <Picture
                      key={a.id}
                      item={a}
                      rect={mediaRect(geometry, a.id)!}
                      active={false}
                      locked
                      choose={() => {}}
                      remove={() => {}}
                      update={() => {}}
                    />
                  ))}
                {x.boxes.map((a) => (
                  <WrappedCallout
                    key={a.id}
                    item={a}
                    rect={mediaRect(geometry, a.id)!}
                    locked
                  />
                ))}
                <Ink
                  p={x}
                  tool=""
                  color=""
                  size={0}
                  change={() => {}}
                  remember={() => {}}
                />
                <small>{i + 1}</small>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
