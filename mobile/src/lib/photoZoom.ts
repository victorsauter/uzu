/**
 * The arithmetic of the photo viewer's zoom (charter 4.22). The photo is shown « contain » in a
 * box (the page); it is scaled about the centre of the box, then moved by `offset`. These are
 * worklets: they run on the UI thread while a finger moves.
 */

/** The size the photo takes inside the box, once it is fitted, along each axis. */
export function fittedSize(
  box: { width: number; height: number },
  photo: { width: number; height: number },
): { width: number; height: number } {
  'worklet';
  const ratio = photo.width > 0 && photo.height > 0 ? photo.width / photo.height : 1;
  return {
    width: Math.min(box.width, box.height * ratio),
    height: Math.min(box.height, box.width / ratio),
  };
}

/** How far the photo may be moved along an axis at `scale`: its edge stops at the edge of the box. */
export function offsetLimit(scale: number, box: number, shown: number): number {
  'worklet';
  return Math.max(0, (shown * scale - box) / 2);
}

/** `offset` kept inside what `offsetLimit` allows. */
export function clampOffset(offset: number, limit: number): number {
  'worklet';
  return Math.min(limit, Math.max(-limit, offset));
}

/**
 * The offset along an axis that keeps the point under `focal` (measured from the centre of the box)
 * where it is while the scale goes from `from` to `to`.
 */
export function offsetAround(focal: number, offset: number, from: number, to: number): number {
  'worklet';
  return focal - ((focal - offset) * to) / from;
}

/** Keeps a scale within `1` (the fitted photo) and `max`. */
export function clampScale(scale: number, max: number): number {
  'worklet';
  return Math.min(max, Math.max(1, scale));
}
