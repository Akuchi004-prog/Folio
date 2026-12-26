import { page, type Book, type Leaf } from "./model.ts";

/** Keep edit snapshots, not storage revisions. A paste and its pagination are
 * one edit; consecutive keystrokes can share a step. Media lives separately
 * in IndexedDB, so snapshots retain references rather than copy image bytes. */
type Snapshot = { pages: Leaf[]; paper: string; at: number };
const capture = (b: Book, at: number): Snapshot => ({
  pages: structuredClone(b.pages),
  paper: b.paper,
  at,
});
export class EditHistory {
  private past: Snapshot[] = [];
  private future: Snapshot[] = [];
  private baseline: Snapshot;
  private lastGroup = "";
  private lastTime = 0;
  constructor(b: Book, at: number) {
    this.baseline = capture(b, at);
  }
  get canUndo() {
    return this.past.length > 0;
  }
  get canRedo() {
    return this.future.length > 0;
  }
  breakGroup() {
    this.lastGroup = "";
  }
  navigate(at: number) {
    this.baseline.at = at;
    this.breakGroup();
  }
  record(b: Book, at: number, group = "", now = Date.now()) {
    const next = capture(b, at);
    if (
      this.baseline.paper === next.paper &&
      JSON.stringify(this.baseline.pages) === JSON.stringify(next.pages)
    ) {
      this.baseline.at = at;
      return;
    }
    if (!group || group !== this.lastGroup || now - this.lastTime > 850) {
      this.past.push(this.baseline);
      if (this.past.length > 60) this.past.shift();
    }
    this.future = [];
    this.baseline = next;
    this.lastGroup = group;
    this.lastTime = now;
  }
  step(b: Book, at: number, direction: "undo" | "redo"): number | undefined {
    const from = direction === "undo" ? this.past : this.future;
    const to = direction === "undo" ? this.future : this.past;
    const target = from.pop();
    if (!target) return;
    to.push(capture(b, at));
    b.pages = structuredClone(target.pages);
    b.paper = target.paper;
    const selected = Math.max(0, Math.min(target.at, b.pages.length - 1));
    b.last = selected;
    this.baseline = capture(b, selected);
    this.breakGroup();
    return selected;
  }
}
export function insertPage(b: Book, after: number) {
  const index = Math.max(0, Math.min(after + 1, b.pages.length));
  b.pages.splice(index, 0, page(b.paper));
  b.last = index;
  return index;
}
export function deletePage(b: Book, index: number) {
  if (b.pages.length <= 1 || index < 0 || index >= b.pages.length) return;
  b.pages.splice(index, 1);
  b.last = Math.min(index, b.pages.length - 1);
  return b.last;
}
