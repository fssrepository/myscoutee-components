import { describe, expect, it } from 'vitest';
import { SmartListTimelineAdapter } from './smart-list-timeline.adapter';
import type { SmartListTimelineConfig, SmartListTimelinePage, SmartListTimelineRange } from './smart-list.types';

const query = { view: 'timeline', page: 2, cursor: 'next', pageSize: 30 };
type Entry = { title: string; range: SmartListTimelineRange | null };
const adapter = SmartListTimelineAdapter.getInstance<Entry>('timeline')!;
const config: SmartListTimelineConfig<Entry> = {
  startOffsetMinutes: q => -q.pageSize,
  initialOffsetMinutes: () => undefined,
  stepMinutes: q => q.pageSize,
  visibleDurationMinutes: 90,
  offsetLabel: offset => offset === 0 ? 'Start' : ' ',
  resolveRange: item => item.range
};

function build(items: Entry[], options = config): SmartListTimelinePage<Entry> {
  const anchor = adapter.initialAnchor(options, query)!;
  return adapter.buildPage({ anchor, query, viewConfig: options, items, trackByKey: item => item.title });
}

describe('timeline page boundaries', () => {
  it('uses the timeline settings independently of calendar variants and exposes the calculated interval label', () => {
    const options = { timeline: config, calendarVariant: 'counter' as const };
    expect(adapter.config({})).toBeNull();
    expect(adapter.config(options)).toBe(config);
    expect(adapter.variant(options, query)).toBe('default');
    const page = build([], adapter.config(options));
    expect(adapter.labelForPage(page)).toBe('-30m - 1h');
  });

  it('derives signed offsets from the query and resets list pagination for each page', () => {
    expect(SmartListTimelineAdapter.getInstance('week')).toBeNull();
    expect(adapter.initialAnchorKey(config, query)).toBe('timeline:-30');
    const page = build([]);
    expect(page.label).toBe('-30m - 1h');
    expect(page.ticks.map(tick => tick.label)).toEqual(['-30m', 'Start', '30m']);
    const next = adapter.shiftAnchor(page.anchor, 1, config, query);
    expect(adapter.queryForAnchor(query, next, config)).toMatchObject({
      page: 0, cursor: undefined, anchorDate: '60', rangeStart: '60', rangeEnd: '150'
    });
  });

  it('clips intersecting intervals and reuses a lane at the exact end of a badge', () => {
    const interval = (title: string, startOffsetMinutes: number, endOffsetMinutes: number, row?: number) =>
      ({ title, range: { startOffsetMinutes, endOffsetMinutes, row } });
    const page = build([
      { title: 'Undated', range: null }, interval('Bad start', NaN, 30), interval('Bad end', 1, Infinity),
      interval('Past', -90, -30), interval('Future', 60, 90), interval('Left', -60, 0, -1),
      interval('Overlap', -10, 5), interval('Right', 0, 100)
    ], { ...config, minimumLaneDurationMinutes: 1 });
    expect(page.rowCount).toBe(2);
    expect(page.spans).toMatchObject([
      { label: 'Left', row: 0, continuesBefore: true, continuesAfter: false },
      { label: 'Overlap', row: 1, continuesBefore: false, continuesAfter: false },
      { label: 'Right', row: 0, continuesBefore: false, continuesAfter: true }
    ]);
  });

  it('uses default layout dimensions for non-finite sizes and a stable key for invalid dates', () => {
    const page = build([], { ...config, rowCount: -1, stepMinutes: NaN, rowHeightPx: Infinity });
    expect(page).toMatchObject({ rowCount: 1, rowHeightPx: 64, stepMinutes: 30 });
    expect(adapter.keyForAnchor(new Date(NaN), config, query)).toBe('timeline:0');
  });

  it('keeps the query and page key aligned when a serialized page is read before its anchor is restored', () => {
    const cached = JSON.stringify(build([]));
    const anchor = adapter.anchorForPage(JSON.parse(cached));
    expect(adapter.keyForAnchor(anchor, config, query)).toBe('timeline:0');
    expect(adapter.queryForAnchor(query, anchor, config)).toMatchObject({
      anchorDate: '0', rangeStart: '0', rangeEnd: '90'
    });
    const restored = JSON.parse(cached, (key, value) => key === 'anchor' ? new Date(value) : value);
    expect(adapter.keyForAnchor(adapter.anchorForPage(restored), config, query)).toBe('timeline:-30');
  });
});

it('uses empty lanes below a pinned timeline item for automatic placement', () => {
  const page = build([
    { title: 'Pinned', range: { startOffsetMinutes: 0, endOffsetMinutes: 30, row: 2 } },
    { title: 'First', range: { startOffsetMinutes: 1, endOffsetMinutes: 10 } },
    { title: 'Second', range: { startOffsetMinutes: 2, endOffsetMinutes: 12, row: null } }
  ], { ...config, rowCount: q => q.page + 3.8 });
  expect(page.rowCount).toBe(5);
  expect(page.spans).toMatchObject([
    { label: 'Pinned', row: 2, topPx: 134 },
    { label: 'First', row: 0, topPx: 6 },
    { label: 'Second', row: 1, topPx: 70 }
  ]);
});
