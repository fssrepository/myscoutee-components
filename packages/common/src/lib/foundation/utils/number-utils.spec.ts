import { expect, it } from 'vitest';
import { clampProgress } from './number-utils';

it('keeps progress fractional, saturates the limits and resets non-finite updates', () => {
  expect([-1, 0, 0.25, 1, 2, NaN, Infinity, -Infinity].map(clampProgress))
    .toEqual([0, 0, 0.25, 1, 1, 0, 0, 0]);
});
