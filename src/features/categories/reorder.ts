/** `ids` with `id` moved to `toIndex`; the same array when nothing changes. */
export function moveItem(ids: string[], id: string, toIndex: number): string[] {
  const from = ids.indexOf(id);
  const to = Math.max(0, Math.min(ids.length - 1, toIndex));
  if (from < 0 || from === to) return ids;
  const next = ids.filter((item) => item !== id);
  next.splice(to, 0, id);
  return next;
}

/**
 * Where a row lands when its handle is dragged by `offset`: after every other
 * row whose middle the handle has passed. `handleY` is the handle's place in the row.
 */
export function dropIndex(heights: number[], index: number, offset: number, handleY: number): number {
  const pointer = heights.slice(0, index).reduce((sum, height) => sum + height, 0) + handleY + offset;
  let top = 0;
  let target = 0;
  heights.forEach((height, i) => {
    if (i !== index && top + height / 2 < pointer) target += 1;
    top += height;
  });
  return target;
}
