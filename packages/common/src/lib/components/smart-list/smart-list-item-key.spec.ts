import { describe, expect, it } from 'vitest';

import { smartListItemByIdentity, smartListItemKeyFromItem } from './smart-list-item-key';

describe('smartListItemByIdentity', () => {
  it('resolves the current cached item instead of a stale menu item', () => {
    const currentItems = [{ id: 'sub-event-1', pending: 1 }];

    expect(smartListItemByIdentity(
      currentItems,
      'sub-event-1',
      item => item.id
    )).toBe(currentItems[0]);
  });
});

describe('numeric and text row keys', () => {
  it('distinguishes zero from absent or blank keys', () => {
    expect(smartListItemKeyFromItem({ smartListKey: 0 })).toBe(0);
    expect(smartListItemKeyFromItem({ smartListKey: ' 0 ' })).toBe('0');
    for (const smartListKey of [null, undefined, '   ']) {
      expect(smartListItemKeyFromItem({ smartListKey })).toBeNull();
    }
  });

  it('matches trimmed numeric identities but never resolves a blank or stale menu target', () => {
    const rows = [{ key: 0 }, { key: 1 }];
    const lookup = (id: string) => smartListItemByIdentity(rows, id, row => row.key);
    expect(lookup(' 0 ')).toBe(rows[0]);
    expect(lookup(' ')).toBeNull();
    expect(lookup('2')).toBeNull();
  });
});
