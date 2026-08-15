// Shared connection-number ordering used by every list/report in the app.
//
// Connection numbers are stored as strings, so a plain string sort would order
// them "1, 11, 2, 22". These helpers sort them the way a human reads them:
// numerically ascending (1, 2, 11, 22). Blank / non-numeric connection values
// sort to the bottom, compared as text among themselves.

/**
 * Compare two connection-number values numerically (ascending).
 * Use directly as an Array.prototype.sort comparator when your rows expose the
 * connection number under a custom key.
 */
export function compareConnection(a: unknown, b: unknown): number {
  const sa = String(a ?? "").trim();
  const sb = String(b ?? "").trim();

  const na = Number(sa);
  const nb = Number(sb);
  const aNum = sa !== "" && sa !== "-" && !Number.isNaN(na);
  const bNum = sb !== "" && sb !== "-" && !Number.isNaN(nb);

  if (aNum && bNum) return na - nb;
  if (aNum) return -1; // numeric values before blanks / dashes
  if (bNum) return 1;
  return sa.localeCompare(sb);
}

/**
 * Return a new array sorted by connection number ascending (1, 2, 11, 22).
 * Does not mutate the input. `key` defaults to `connectionNumber` but can point
 * at any field (e.g. `number`) or be a selector function.
 */
export function sortByConnection<T>(
  rows: T[],
  key: string | ((row: T) => unknown) = "connectionNumber",
): T[] {
  const get =
    typeof key === "function"
      ? key
      : (row: T) => (row as any)?.[key];

  return [...rows].sort((a, b) => compareConnection(get(a), get(b)));
}
