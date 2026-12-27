import { compareSmartListLocalSortKeys as compare, smartListLocalSortKeyFromItem as key } from './smart-list-local-sort';

describe('Local smart-list ordering', () => {
  it('preserves false, zero and composite keys while handling missing item data', () => {
    for (const item of [null, undefined, 'label', 5, {}, { localSortKey: undefined }]) expect(key(item)).toBeNull();
    for (const value of [false, 0, '', [0, true, 'first']]) expect(key({ localSortKey: value })).toBe(value);
  });

  it('compares by the next field on ties and leaves missing fields last', () => {
    expect(compare([1, 'blue', true], [1, 'blue', false])).toBeGreaterThan(0);
    expect(compare([1, 'alpha'], [1, 'beta'])).toBeLessThan(0);
    expect(compare([2, '10'], [2, 3])).toBeGreaterThan(0);
    expect(compare([2], [2, 'more'])).toBeGreaterThan(0);
    expect(compare([2, null], [2])).toBe(0);
    expect(compare([null, 'A'], [undefined, 'B'])).toBeLessThan(0);
    expect(compare([3, 'A'], [2, 'B'])).toBeGreaterThan(0);
  });

  it('keeps scalar and single-column keys equivalent and handles mixed numeric and text data', () => {
    expect(compare(null, undefined)).toBe(0);
    expect(compare(null, 0)).toBeGreaterThan(0);
    expect(compare(0, undefined)).toBeLessThan(0);
    expect(compare(false, [false])).toBe(0);
    expect(compare('1', true)).toBe(0);
    expect(compare(2, '10')).toBeLessThan(0);
    expect(compare('text', 2)).toBe('text'.localeCompare('2'));
    expect(compare(2, 'text')).toBe('2'.localeCompare('text'));
    expect(compare('A', 'A')).toBe(0);
  });
});
