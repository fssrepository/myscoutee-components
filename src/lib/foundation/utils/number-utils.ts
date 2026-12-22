export function clampNumber(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function clampProgress(value: number): number {
  return Number.isFinite(value) ? clampNumber(value, 0, 1) : 0;
}
