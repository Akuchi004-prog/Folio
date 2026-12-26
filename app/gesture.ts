/** Signed drag distance in the direction of a page turn, clamped to the sheet. */
export function dragProgress(
  x0: number,
  x: number,
  direction: number,
  width: number,
) {
  return Math.max(0, Math.min(1, ((x0 - x) * direction) / Math.max(1, width)));
}
/** Taps turn, short deliberate drags spring back, long or quick swipes turn. */
export function commitGesture(
  progress: number,
  totalDistance: number,
  velocity: number,
  elapsed: number,
) {
  const tap = totalDistance < 7 && elapsed < 350;
  return (
    tap ||
    progress >= 0.44 ||
    (totalDistance > 35 && progress > 0.1 && velocity > 0.45)
  );
}
