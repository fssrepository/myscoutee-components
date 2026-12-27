import { describe, expect, it } from 'vitest';
import { normalizeInputRange } from './date-range';

describe('date input range limits', () => {
  const time = (hour: number, minute = 0) => new Date(2026, 3, 4, hour, minute);

  it('uses the bounded start when adding an hour to an empty end', () => {
    expect(normalizeInputRange(time(8), null, time(10), null, false))
      .toEqual({start: time(10), end: time(11)});
  });

  it('shortens the interval before moving a valid start back', () => {
    expect(normalizeInputRange(time(16, 45), time(16), null, time(17), false))
      .toEqual({start: time(16, 45), end: time(17)});
  });

  it('moves a start at closing time back by at most one hour', () => {
    expect(normalizeInputRange(time(17), null, null, time(17), false))
      .toEqual({start: time(16), end: time(17)});
    expect(normalizeInputRange(time(18), null, time(16, 40), time(17), false))
      .toEqual({start: time(16, 40), end: time(17)});
  });

  it('respects intentional backwards intervals', () => {
    expect(normalizeInputRange(time(14), time(12), null, null, true))
      .toEqual({start: time(14), end: time(12)});
  });
});
