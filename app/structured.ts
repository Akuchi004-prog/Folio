/** Checklist items use real, keyboard-accessible checkboxes. The checked
 * attribute is persisted in page HTML, not just in the live DOM property. */
export function selectionElement(): HTMLElement | null {
  const node = window.getSelection()?.anchorNode;
  return node instanceof HTMLElement ? node : node?.parentElement || null;
}
export function taskBox(checked = false): HTMLInputElement {
  const box = document.createElement("input");
  box.type = "checkbox";
  box.className = "task-check";
  box.setAttribute("contenteditable", "false");
  box.setAttribute("aria-label", "Task complete");
  box.checked = checked;
  if (checked) box.setAttribute("checked", "");
  return box;
}
export function taskItem(text = ""): HTMLLIElement {
  const item = document.createElement("li");
  item.dataset.checked = "false";
  item.append(
    taskBox(),
    text ? document.createTextNode(text) : document.createElement("br"),
  );
  return item;
}
export function taskList(text: string): HTMLUListElement {
  const list = document.createElement("ul");
  list.dataset.checklist = "true";
  const lines = text ? text.split(/\r?\n/) : [""];
  for (const line of lines) list.append(taskItem(line));
  return list;
}
export function placeCaret(item: HTMLElement, end = true) {
  const selection = getSelection();
  if (!selection) return;
  const range = document.createRange();
  if (end) {
    range.selectNodeContents(item);
    range.collapse(false);
  } else {
    range.setStart(
      item,
      item.firstElementChild?.matches("input.task-check") ? 1 : 0,
    );
    range.collapse(true);
  }
  selection.removeAllRanges();
  selection.addRange(range);
}
export function persistTask(box: HTMLInputElement) {
  if (box.checked) box.setAttribute("checked", "");
  else box.removeAttribute("checked");
  const item = box.closest("li");
  if (item) item.dataset.checked = String(box.checked);
}
export function isTaskBox(
  element: EventTarget | null,
): element is HTMLInputElement {
  return (
    element instanceof HTMLInputElement &&
    element.type === "checkbox" &&
    element.classList.contains("task-check") &&
    !!element.closest("ul[data-checklist]")
  );
}
export function checklistItem(editor: HTMLElement): HTMLLIElement | null {
  const item = selectionElement()?.closest<HTMLLIElement>(
    "ul[data-checklist] > li",
  );
  return item && editor.contains(item) ? item : null;
}
/** Enter creates a new task after splitting only the current item's tail.
 * Enter on the final empty item exits the checklist into ordinary writing. */
export function newTaskLine(editor: HTMLElement, item: HTMLLIElement) {
  const list = item.parentElement!;
  const selection = getSelection();
  if (!selection?.rangeCount) return;
  if (!(item.textContent || "").trim() && !item.nextElementSibling) {
    const line = document.createElement("div");
    line.append(document.createElement("br"));
    list.after(line);
    item.remove();
    if (!list.children.length) list.remove();
    placeCaret(line, false);
    return;
  }
  if (!selection.isCollapsed) selection.deleteFromDocument();
  const range = selection.getRangeAt(0).cloneRange();
  if (!item.contains(range.startContainer) && range.startContainer !== item) {
    range.selectNodeContents(item);
    range.collapse(false);
  }
  range.setEnd(item, item.childNodes.length);
  const tail = range.extractContents();
  tail.querySelectorAll("input.task-check").forEach((box) => box.remove());
  const next = taskItem();
  next.lastChild?.remove();
  next.append(tail);
  if (!next.textContent?.trim() && !next.querySelector("br"))
    next.append(document.createElement("br"));
  if (!item.textContent?.trim() && !item.querySelector("br"))
    item.append(document.createElement("br"));
  item.after(next);
  placeCaret(next, false);
}
/** A structured block must not trap the writer. Preserve the preceding block
 * and its formatting, split at the caret, and put the caret in an ordinary
 * line. Shift+Enter remains available for intentional multiline quotes. */
export function newPlainLine(editor: HTMLElement, block: HTMLElement): boolean {
  const selection = getSelection();
  if (!selection?.rangeCount || !editor.contains(block)) return false;
  const active = selection.getRangeAt(0);
  if (!block.contains(active.startContainer) || !block.contains(active.endContainer)) return false;
  if (!selection.isCollapsed) selection.deleteFromDocument();
  const tailRange = selection.getRangeAt(0).cloneRange();
  tailRange.setEnd(block, block.childNodes.length);
  const line = document.createElement("div");
  line.append(tailRange.extractContents());
  if (!(line.textContent || "").trim() && !line.querySelector("hr,input,ul,ol")) line.replaceChildren(document.createElement("br"));
  block.after(line);
  if (!(block.textContent || "").trim() && !block.querySelector("hr,input,ul,ol")) block.remove();
  placeCaret(line, false);
  return true;
}

/** Shared desktop and virtual-keyboard Enter handling. Nonempty ordinary
 * bullet/number items still use the browser's native split/continue behavior. */
export function structuredEnter(editor: HTMLElement): boolean {
  const element = selectionElement();
  if (!element || !editor.contains(element)) return false;
  const special = element.closest<HTMLElement>("blockquote,h2,h3");
  if (special && editor.contains(special)) return newPlainLine(editor, special);
  const task = checklistItem(editor);
  if (task) { newTaskLine(editor, task); return true; }
  const item = element.closest<HTMLLIElement>("ul > li,ol > li");
  if (item && editor.contains(item) && !item.nextElementSibling && !(item.textContent || "").trim()) {
    const list = item.parentElement!;
    const line = document.createElement("div");
    line.append(document.createElement("br"));
    list.after(line);
    item.remove();
    if (!list.children.length) list.remove();
    placeCaret(line, false);
    return true;
  }
  return false;
}
/** Restrict restored checkbox markup to the editor's safe task control. */
export function normalizeRestoredTasks(html: string): string {
  const wrapper = document.createElement("div");
  wrapper.innerHTML = html;
  // Only retain the editor's fixed highlight colour; never retain arbitrary
  // style declarations or CSS URLs from imported backups.
  wrapper.querySelectorAll<HTMLElement>("[style]").forEach((el) => {
    const colour = el.style.backgroundColor;
    el.removeAttribute("style");
    if (colour === "rgb(245, 232, 172)" || colour === "#f5e8ac")
      el.style.backgroundColor = "#f5e8ac";
  });
  wrapper.querySelectorAll("input").forEach((box) => {
    if (
      box.type !== "checkbox" ||
      !box.classList.contains("task-check") ||
      !box.closest("ul[data-checklist]")
    ) {
      box.remove();
      return;
    }
    const checked = box.hasAttribute("checked");
    box.replaceWith(taskBox(checked));
  });
  wrapper
    .querySelectorAll<HTMLLIElement>("ul[data-checklist] > li")
    .forEach((li) => {
      const box = li.querySelector<HTMLInputElement>("input.task-check");
      if (box) persistTask(box);
    });
  return wrapper.innerHTML;
}
