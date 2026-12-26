import { isPhotoPaper, type Leaf, type MediaSide } from "./model.ts";
export const WRITING = { x: 42, y: 74, width: 376, height: 520 };
const half = WRITING.width / 2,
  gap = 8;
export type MediaRect = {
  id: string;
  kind: "photo" | "callout" | "slot";
  side: MediaSide;
  x: number;
  y: number;
  w: number;
  h: number;
};
export type MediaLayout = {
  rects: MediaRect[];
  leftShape: string | null;
  rightShape: string | null;
  scale: number;
};
const clamp = (n: number, min: number, max: number) =>
  Math.max(min, Math.min(max, Number.isFinite(n) ? n : min));
export function sideFor(x: number, w: number): MediaSide {
  return x + w / 2 < 230 ? "left" : "right";
}
function intersect(a: MediaRect, b: MediaRect, pad: number) {
  return (
    a.x < b.x + b.w + pad &&
    a.x + a.w + pad > b.x &&
    a.y < b.y + b.h + pad &&
    a.y + a.h + pad > b.y
  );
}
function contour(rects: MediaRect[], side: "left" | "right") {
  const active = rects.filter((r) => r.side === side || r.side === "full");
  if (!active.length) return null;
  const boundaries = new Set([0, WRITING.height]);
  for (const r of rects) {
    boundaries.add(clamp(r.y - WRITING.y - 4, 0, WRITING.height));
    boundaries.add(clamp(r.y + r.h - WRITING.y + gap, 0, WRITING.height));
  }
  const ys = [...boundaries].sort((a, b) => a - b);
  const outer = side === "left" ? 0 : half;
  let points: [number, number][] = [[outer, 0]];
  for (let i = 0; i < ys.length - 1; i++) {
    const y = ys[i],
      end = ys[i + 1],
      mid = (y + end) / 2 + WRITING.y;
    const intersects = rects.filter(
      (r) => mid >= r.y - 4 && mid < r.y + r.h + gap,
    );
    let left = 0,
      right = 0;
    for (const r of intersects) {
      if (r.side === "full") {
        left = half;
        right = half;
      } else if (r.side === "left")
        left = Math.max(left, Math.min(half, r.w + 12));
      else right = Math.max(right, Math.min(half, r.w + 12));
    }
    if (left && right && WRITING.width - left - right < 100) {
      left = half;
      right = half;
    }
    const inset = side === "left" ? left : right;
    const inner =
      side === "left" ? Math.max(0.03, inset) : half - Math.max(0.03, inset);
    points.push([inner, y], [inner, end]);
  }
  points.push([outer, WRITING.height]);
  return `polygon(${points.map(([x, y]) => `${x.toFixed(3)}px ${y.toFixed(3)}px`).join(",")})`;
}
export function layoutMedia(
  leaf: Pick<Leaf, "paper" | "photos" | "boxes">,
): MediaLayout {
  const slot = isPhotoPaper(leaf.paper)
    ? leaf.photos.find((x) => x.slot)
    : undefined;
  const fixed: MediaRect[] = isPhotoPaper(leaf.paper)
    ? [
        {
          id: slot?.id || "__photo_slot__",
          kind: "slot",
          side: "right",
          x: 242,
          y: 74,
          w: 176,
          h: 218,
        },
      ]
    : [];
  const input = [
    ...leaf.photos
      .filter((x) => x !== slot)
      .map((item) => ({ item, kind: "photo" as const })),
    ...leaf.boxes.map((item) => ({ item, kind: "callout" as const })),
  ].sort((a, b) => a.item.y - b.item.y);
  function pack(scale: number): MediaRect[] | null {
    const result = [...fixed];
    for (const { item, kind } of input) {
      const side =
        (item.flowAlign === "left" ||
        item.flowAlign === "right" ||
        item.flowAlign === "full"
          ? item.flowAlign
          : undefined) || sideFor(item.x, "w" in item && item.w ? item.w : 174);
      const width =
        side === "full"
          ? WRITING.width
          : clamp(("w" in item ? item.w : 174) || 174, 110, 176);
      const x =
        side === "left"
          ? WRITING.x
          : side === "right"
            ? WRITING.x + WRITING.width - width
            : WRITING.x;
      const rawHeight =
        kind === "photo"
          ? clamp(
              width / ("ratio" in item && item.ratio ? item.ratio : 1) + 26,
              105,
              260,
            )
          : clamp(("h" in item ? item.h : 130) || 130, 95, 190);
      const h = Math.max(1, rawHeight * scale),
        pad = Math.max(0.1, gap * scale);
      const desired = clamp(item.y, WRITING.y, WRITING.y + WRITING.height - h);
      const starts = [
        desired,
        WRITING.y,
        WRITING.y + WRITING.height - h,
        ...result.flatMap((r) => [r.y + r.h + pad, r.y - h - pad]),
      ]
        .filter(
          (y) =>
            y >= WRITING.y - 0.001 &&
            y + h <= WRITING.y + WRITING.height + 0.001,
        )
        .sort((a, b) => Math.abs(a - desired) - Math.abs(b - desired));
      const rect = { id: item.id, kind, side, x, y: desired, w: width, h };
      const y = starts.find(
        (at) =>
          !result.some((r) => intersect({ ...rect, y: at }, r, pad - 0.001)),
      );
      if (y === undefined) return null;
      result.push({ ...rect, y });
    }
    return result;
  }
  let rects: MediaRect[] | null = null,
    scale = 1;
  while (!rects && scale >= 0.002) {
    rects = pack(scale);
    if (!rects) scale *= 0.78;
  }
  // Existing books may contain many formerly overlapping objects. The final
  // fallback keeps every object recoverable inside the writing area.
  if (!rects) {
    rects = [...fixed];
    const h =
      (WRITING.height - (fixed.length ? 226 : 0)) / Math.max(1, input.length);
    input.forEach(({ item, kind }, i) =>
      rects!.push({
        id: item.id,
        kind,
        side: "full",
        x: 42,
        y: 74 + (fixed.length ? 226 : 0) + i * h,
        w: 376,
        h: Math.max(0.1, h - 0.1),
      }),
    );
    scale = 0.001;
  }
  return {
    rects,
    leftShape: contour(rects, "left"),
    rightShape: contour(rects, "right"),
    scale,
  };
}
export function mediaRect(layout: MediaLayout, id: string) {
  return layout.rects.find((r) => r.id === id);
}
