/** Keep the edited start and shorten the default hour when only part of it fits. */
export function normalizeInputRange(
  start: Date, end: Date | null, min: Date | null, max: Date | null, allowEndBeforeStart: boolean
): { start: Date; end: Date } {
  const hour = 60 * 60 * 1000;
  const lower = min?.getTime() ?? -Infinity;
  const upper = max?.getTime() ?? Infinity;
  let from = Math.min(upper, Math.max(lower, start.getTime()));
  let to = end?.getTime() ?? from + hour;
  if (!allowEndBeforeStart && to <= from) {
    to = from + hour;
  }
  to = Math.min(upper, to);
  if (!allowEndBeforeStart && to <= from) {
    from = Math.min(upper, Math.max(lower, upper - hour));
  }
  return { start: new Date(from), end: new Date(to) };
}
