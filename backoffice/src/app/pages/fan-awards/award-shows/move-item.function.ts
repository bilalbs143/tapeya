/** Copy of `items` with the entry at `index` moved by `delta`; null when the move would leave the list. */
export function moveItem<T>(items: readonly T[], index: number, delta: number): T[] | null {
  const target = index + delta;
  if (target < 0 || target >= items.length) return null;
  const next = [...items];
  const [row] = next.splice(index, 1);
  next.splice(target, 0, row);
  return next;
}
