/** Read-only copies of the actual page surfaces. Editing DOM is never moved,
 * so the pagination engine, selection and IndexedDB records remain independent. */
function snapshot(leaf: HTMLElement): HTMLElement {
  const copy = leaf.cloneNode(true) as HTMLElement;
  copy
    .querySelectorAll<HTMLElement>("[id]")
    .forEach((e) => e.removeAttribute("id"));
  copy
    .querySelectorAll<HTMLElement>("[contenteditable]")
    .forEach((e) => e.setAttribute("contenteditable", "false"));
  copy
    .querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea")
    .forEach((el, i) => {
      const source = leaf.querySelectorAll<
        HTMLInputElement | HTMLTextAreaElement
      >("input, textarea")[i];
      if (source) el.value = source.value;
      el.tabIndex = -1;
    });
  copy
    .querySelectorAll<HTMLElement>("button, [tabindex]")
    .forEach((e) => (e.tabIndex = -1));
  copy.classList.add("motion-page");
  return copy;
}
export function capturePages(spread: HTMLElement | null): HTMLElement[] {
  return spread
    ? Array.from(spread.querySelectorAll<HTMLElement>(":scope > .leaf")).map(
        snapshot,
      )
    : [];
}
export function reducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
function surface(className: string, child?: HTMLElement) {
  const el = document.createElement("div");
  el.className = className;
  if (child) el.appendChild(child);
  return el;
}
export type SheetControl = {
  render: (progress: number) => void;
  settle: (commit: boolean, done: () => void) => void;
  cancel: () => void;
};
/** The same two-sided page mesh supports timed turns and direct gestures. */
export function createSheet(
  spread: HTMLElement,
  oldPages: HTMLElement[],
  next: HTMLElement[],
  direction: number,
  preview = false,
): SheetControl | null {
  if (oldPages.length !== 2 || next.length !== 2 || reducedMotion())
    return null;
  const right = direction > 0;
  const overlay = surface(
    "book-motion sheet-motion " + (right ? "forward" : "backward"),
  );
  overlay.setAttribute("aria-hidden", "true");
  overlay.inert = true;
  const stationary = surface("motion-stationary", oldPages[right ? 0 : 1]);
  const sheet = surface("curled-sheet");
  const front = oldPages[right ? 1 : 0],
    back = next[right ? 0 : 1];
  // Narrow hinged strips approximate the continuous curvature of paper. Each
  // strip carries its own portion of both actual page faces, never a mirror.
  const n = 16,
    width = 460 / n;
  const strips: HTMLElement[] = [];
  for (let k = 0; k < n; k++) {
    const strip = surface("curl-strip");
    strip.style.width = width + 0.45 + "px";
    strip.style.left = (right ? 0 : -width) + "px";
    strip.style.transformOrigin = right ? "left center" : "right center";
    for (const [face, original, offset] of [
      ["curl-front", front, right ? k * width : 460 - (k + 1) * width],
      ["curl-back", back, right ? 460 - (k + 1) * width : k * width],
    ] as const) {
      const part = surface(face, snapshot(original));
      (part.firstElementChild as HTMLElement).style.left = -offset + "px";
      strip.append(part);
    }
    sheet.append(strip);
    strips.push(strip);
  }
  if (preview) {
    const revealed = surface("motion-revealed", next[right ? 1 : 0]);
    overlay.append(revealed);
  }
  const shadow = surface("sheet-cast-shadow");
  overlay.append(stationary, sheet, shadow);
  spread.append(overlay);
  let raf = 0,
    timer = 0,
    progress = 0,
    stopped = false;
  function render(value: number) {
    if (stopped) return;
    progress = Math.max(0, Math.min(1, value));
    // Match the horizontal projection of the free edge to the finger. The
    // nonlinear angle makes a physical hinge track a linear swipe.
    const hinge = Math.acos(1 - 2 * progress);
    const bend = (Math.sin(Math.PI * progress) * Math.PI) / 5;
    let x = 0,
      depth = 0;
    strips.forEach((strip, k) => {
      const angle = (right ? -1 : 1) * (hinge + bend * (k / (n - 1) - 0.5));
      strip.style.transform = `translate3d(${x}px,0,${depth}px) rotateY(${angle}rad)`;
      strip.style.setProperty(
        "--shade",
        String(0.016 + Math.abs(Math.sin(angle)) * 0.13),
      );
      x += (right ? 1 : -1) * width * Math.cos(angle);
      depth += (right ? -1 : 1) * width * Math.sin(angle);
    });
    shadow.style.animation = "none";
    shadow.style.opacity = String(Math.sin(Math.PI * progress) * 0.72);
  }
  const cancel = () => {
    if (stopped) return;
    stopped = true;
    cancelAnimationFrame(raf);
    clearTimeout(timer);
    overlay.remove();
  };
  function settle(commit: boolean, done: () => void) {
    const from = progress,
      to = commit ? 1 : 0;
    const duration = Math.max(170, 700 * Math.abs(to - from));
    let started = 0;
    const finish = () => {
      if (stopped) return;
      cancel();
      done();
    };
    const tick = (now: number) => {
      if (!started) started = now;
      const t = Math.min(1, (now - started) / duration);
      const eased = 0.5 - 0.5 * Math.cos(Math.PI * t);
      render(from + (to - from) * eased);
      if (t < 1) raf = requestAnimationFrame(tick);
      else finish();
    };
    raf = requestAnimationFrame(tick);
    timer = window.setTimeout(finish, duration + 300);
  }
  render(0);
  return { render, settle, cancel };
}
export function turnSheet(
  spread: HTMLElement,
  oldPages: HTMLElement[],
  direction: number,
  done: () => void,
) {
  const control = createSheet(
    spread,
    oldPages,
    capturePages(spread),
    direction,
  );
  if (!control) {
    done();
    return () => {};
  }
  control.settle(true, done);
  return control.cancel;
}
export function getPreviewPages(
  root: HTMLElement | null,
  start: number,
): HTMLElement[] {
  const group = root?.querySelector(`[data-motion-start="${start}"]`);
  return group
    ? Array.from(group.querySelectorAll<HTMLElement>(":scope > .leaf")).map(
        snapshot,
      )
    : [];
}

export function moveCover(
  spread: HTMLElement,
  artwork: HTMLElement,
  closing: boolean,
  done: () => void,
) {
  if (reducedMotion()) {
    done();
    return () => {};
  }
  const overlay = surface(
    "book-motion cover-motion " + (closing ? "closing" : "opening"),
  );
  overlay.setAttribute("aria-hidden", "true");
  overlay.inert = true;
  const cover = artwork.cloneNode(true) as HTMLElement;
  const inside = surface("inside-cover");
  const sheet = surface("hinged-sheet");
  sheet.append(surface("sheet-front", cover), surface("sheet-back", inside));
  overlay.append(surface("cover-mask"), sheet, surface("sheet-cast-shadow"));
  spread.append(overlay);
  return finishMotion(overlay, sheet, 1100, done);
}
function finishMotion(
  overlay: HTMLElement,
  sheet: HTMLElement,
  ms: number,
  done: () => void,
) {
  let finished = false;
  const clean = () => {
    clearTimeout(timer);
    overlay.remove();
    sheet.removeEventListener("animationend", end);
  };
  const finish = () => {
    if (finished) return;
    finished = true;
    clean();
    done();
  };
  const end = (e: AnimationEvent) => {
    if (e.target === sheet) finish();
  };
  const timer = window.setTimeout(finish, ms);
  sheet.addEventListener("animationend", end);
  return () => {
    if (!finished) {
      finished = true;
      clean();
    }
  };
}

/** Adjacent pages already lie open on opposite sides of the spine. In the
 * focused view, slide the viewport across the existing spread instead of
 * pretending a sheet was turned. */
export function focusPan(spread: HTMLElement, direction: number): SheetControl {
  const from = parseFloat(spread.style.left) || 0;
  const width = spread.getBoundingClientRect().width / 2;
  let progress = 0,
    stopped = false,
    raf = 0,
    timer = 0;
  const transition = spread.style.transition;
  spread.style.transition = "none";
  function render(value: number) {
    if (stopped) return;
    progress = Math.max(0, Math.min(1, value));
    spread.style.left = `${from - direction * width * progress}px`;
  }
  const clean = () => {
    stopped = true;
    cancelAnimationFrame(raf);
    clearTimeout(timer);
    spread.style.transition = transition;
  };
  function cancel() {
    if (!stopped) {
      render(0);
      clean();
    }
  }
  function settle(commit: boolean, done: () => void) {
    const initial = progress,
      target = commit ? 1 : 0;
    let start = 0;
    const duration = Math.max(130, Math.abs(target - initial) * 310);
    const finish = () => {
      if (stopped) return;
      render(target);
      clean();
      done();
    };
    const tick = (now: number) => {
      if (!start) start = now;
      const t = Math.min(1, (now - start) / duration);
      render(initial + (target - initial) * (1 - (1 - t) ** 3));
      if (t < 1) raf = requestAnimationFrame(tick);
      else finish();
    };
    raf = requestAnimationFrame(tick);
    timer = window.setTimeout(finish, duration + 240);
  }
  return { render, settle, cancel };
}
