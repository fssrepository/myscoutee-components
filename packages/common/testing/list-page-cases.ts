// Identical server responses for the Angular and React list integration tests.
export const listPageCases = [
  { name: 'short page', count: 1, total: 4, extra: {}, hasMore: false },
  { name: 'full page', count: 2, total: 4, extra: {}, hasMore: true },
  { name: 'explicit continuation', count: 1, total: 4, extra: { nextCursor: 'next' }, hasMore: true },
  { name: 'empty continuation', count: 0, total: 4, extra: { nextCursor: 'next' }, hasMore: false },
  { name: 'whitespace cursor', count: 2, total: 4, extra: { nextCursor: '   ' }, hasMore: false },
  { name: 'overlapping count', count: 2, total: 1, extra: {}, hasMore: false }
];
