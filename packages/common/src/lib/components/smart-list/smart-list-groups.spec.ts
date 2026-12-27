import { groupSmartListItems, showSmartListGroupMarker } from './smart-list-groups';

describe('Smart list headings', () => {
  const values = ['a', 'a', 'b', 'a'];
  const groups = groupSmartListItems(values, item => item);
  const query = { page: 1, pageSize: 10, view: 'thread' };

  it('only merges consecutive equal labels and preserves original row offsets', () => {
    expect(groups).toEqual([
      { label: 'a', startIndex: 0, items: ['a', 'a'] },
      { label: 'b', startIndex: 2, items: ['b'] },
      { label: 'a', startIndex: 3, items: ['a'] }
    ]);
    expect(groupSmartListItems([], null)).toEqual([]);
    const plain = groupSmartListItems(values, null);
    expect(plain).toEqual([{ label: '', startIndex: 0, items: values }]);
    expect(plain[0].items).not.toBe(values);
  });

  it('keeps later labels and only builds the query for a visible custom decision', () => {
    const first = { groupIndex: 0, group: groups[0], scrollable: false, totalGroups: 3 };
    const getQuery = vi.fn(() => query);
    const showGroupMarker = vi.fn(() => true);
    expect(showSmartListGroupMarker({showGroupMarker}, first, true, getQuery)).toBe(false);
    expect(showSmartListGroupMarker({}, first, false, getQuery)).toBe(true);
    expect(showSmartListGroupMarker({showFirstGroupMarker: false}, first, false, getQuery)).toBe(false);
    expect(showSmartListGroupMarker({}, {...first, group: groups[1], groupIndex: 1}, true, getQuery)).toBe(true);
    expect(getQuery).not.toHaveBeenCalled();
    const moving = {...first, scrollable: true};
    expect(showSmartListGroupMarker({showGroupMarker, showFirstGroupMarker: false}, moving, true, getQuery)).toBe(true);
    expect(showGroupMarker).toHaveBeenCalledExactlyOnceWith({...moving, query});
  });
});
