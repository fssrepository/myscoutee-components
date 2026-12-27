import { describe, expect, it } from 'vitest';
import { ratingAverage, shiftRatingCriteria } from './rating';

describe('mean-preserving rating edits', () => {
  it('has a neutral value for missing criteria', () => {
    expect(ratingAverage([])).toBe(0);
    expect(shiftRatingCriteria([], 5)).toEqual([]);
  });

  it('distributes residual ticks without overflowing a criterion at its maximum', () => {
    const values = [10, 4, 4];
    const shifted = shiftRatingCriteria(values, 7);
    expect(shifted).toEqual([10, 6, 5]);
    expect(ratingAverage(shifted)).toBe(7);
    expect(values).toEqual([10, 4, 4]);
  });
});
