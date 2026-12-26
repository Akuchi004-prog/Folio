import { page, type Book, type Leaf } from "./model";
import { layoutMedia } from "./mediaLayout";
// Measure using the same float contours and writing surface as the live page.
function measureSurface() {
  const shell = document.createElement("div");
  shell.className = "writing-shell flow-measure";
  const left = document.createElement("div");
  left.className = "wrap-shape wrap-left";
  const right = document.createElement("div");
  right.className = "wrap-shape wrap-right";
  const editor = document.createElement("div");
  editor.className = "writing";
  shell.append(left, right, editor);
  document.body.append(shell);
  const configure = (leaf: Leaf) => {
    const layout = layoutMedia(leaf);
    left.style.display = layout.leftShape ? "block" : "none";
    left.style.shapeOutside = layout.leftShape || "none";
    right.style.display = layout.rightShape ? "block" : "none";
    right.style.shapeOutside = layout.rightShape || "none";
    editor.style.textAlign = leaf.align;
  };
  return { shell, editor, configure };
}
function stops(el: HTMLElement) {
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_ALL),
    result: [Node, number][] = [];
  const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
  while (walk.nextNode()) {
    const n = walk.currentNode;
    if (n.nodeType === 3) {
      for (const part of segmenter.segment(n.textContent!))
        result.push([n, part.index + part.segment.length]);
    } else if (n.nodeName === "BR" || n.nodeName === "HR")
      result.push([
        n.parentNode!,
        Array.prototype.indexOf.call(n.parentNode!.childNodes, n) + 1,
      ]);
    if (result.length > 12000) break;
  }
  return result;
}
export function flow(b: Book, start: number, editor: HTMLElement) {
  const measurement = measureSurface(),
    test = measureSurface(),
    el = measurement.editor;
  const selection = getSelection();
  let target = { index: -1, marked: "" };
  try {
    measurement.configure(b.pages[start]);
    el.innerHTML = editor.innerHTML;
    if (el.scrollHeight <= 520) {
      b.pages[start].html = editor.innerHTML;
      return target;
    }
    if (selection?.rangeCount && editor.contains(selection.focusNode)) {
      const range = selection.getRangeAt(0).cloneRange();
      range.collapse(false);
      const marker = document.createElement("i");
      marker.dataset.caret = "1";
      range.insertNode(marker);
    }
    let rest = editor.innerHTML;
    for (let i = start; rest; i++) {
      const p = b.pages[i] ?? (b.pages[i] = page(b.paper));
      measurement.configure(p);
      test.configure(p);
      el.innerHTML = rest + (i === start ? "" : p.html);
      p.edited = Date.now();
      rest = "";
      if (el.scrollHeight > 520) {
        const positions = stops(el);
        const fits = (count: number) => {
          const prefix = document.createRange();
          prefix.selectNodeContents(el);
          prefix.setEnd(...positions[count - 1]);
          test.editor.replaceChildren(prefix.cloneContents());
          return test.editor.scrollHeight <= 520;
        };
        if (positions.length && !fits(1)) {
          rest = el.innerHTML;
          el.innerHTML = "";
        } else if (positions.length) {
          let low = 1,
            high = positions.length;
          while (low < high) {
            const mid = Math.ceil((low + high) / 2);
            if (fits(mid)) low = mid;
            else high = mid - 1;
          }
          for (let k = low; k > Math.max(1, low - 24); k--) {
            const [n, j] = positions[k - 1];
            if (n.nodeType !== 3 || /\s/.test(n.textContent![j - 1])) {
              low = k;
              break;
            }
          }
          const cut = document.createRange();
          cut.setStart(...positions[low - 1]);
          cut.setEnd(el, el.childNodes.length);
          const tail = document.createElement("div");
          tail.append(cut.extractContents());
          rest = tail.innerHTML;
        }
      }
      const caret = el.querySelector("[data-caret]");
      if (caret) {
        target = { index: i, marked: el.innerHTML };
        caret.remove();
      }
      p.html = el.innerHTML;
    }
    return target;
  } finally {
    measurement.shell.remove();
    test.shell.remove();
  }
}
export function reflowPaper(b: Book, index: number) {
  const target = b.pages[index];
  if (!target) return;
  const editor = document.createElement("div");
  editor.innerHTML = target.html;
  return flow(b, index, editor);
}
/** Upgrade old overlapping media in place while preserving every page's writing. */
export function upgradeMediaLayout(b: Book) {
  if (b.mediaLayoutVersion === 1) return false;
  b.mediaLayoutVersion = 1;
  for (let i = 0; i < b.pages.length; i++) {
    const p = b.pages[i];
    if (p.photos.length || p.boxes.length) reflowPaper(b, i);
  }
  return true;
}
