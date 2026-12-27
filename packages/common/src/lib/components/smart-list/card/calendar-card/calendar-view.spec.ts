import { describe, expect, it, vi } from 'vitest';
import { SmartListCalendarAdapter } from '../../smart-list-calendar.adapter';
import type { SmartListCalendarConfig } from '../../smart-list.types';
import { CalendarView } from './calendar-view';

const date = (day: number, hour: number) => new Date(2026, 9, day, hour);
const event = (title: string, start: Date, end: Date) => ({ title, start, end });
type Entry = ReturnType<typeof event>;
function view(mode: 'week' | 'month', items: Entry[], options: Partial<SmartListCalendarConfig<Entry>> = {}, variant = 'default') {
  const config: SmartListCalendarConfig<Entry> = {
    weekStartHour: 8, weekEndHour: 11, resolveDateRange: item => item, ...options
  };
  const query = { view: mode, page: 0, pageSize: 50 };
  const adapter = SmartListCalendarAdapter.getInstance<Entry>(mode)!;
  const anchor = adapter.normalizeAnchor(date(12, 0), config, query);
  const page = adapter.buildPage({ anchor, items, query, viewConfig: config, trackByKey: item => item.title });
  return new CalendarView<Entry>({ mode, variant, query, pages: [page], config, touching: false });
}

describe('weekly and monthly calendar projections', () => {
  const trip = event('Trip', date(12, 7), date(12, 14));
  const stop = event('Stop', date(12, 9), date(12, 10));

  it('clips timed events to the visible window and discards those outside it', () => {
    const calendar = view('week', [trip, event('Earlier', date(12, 6), date(12, 8))], {
      badgeLabel: item => item.title.toUpperCase(), badgeToneClass: () => 'custom'
    });
    expect(calendar.hourLabels()).toEqual(['08:00', '09:00', '10:00', '11:00']);
    expect(calendar.weekPages()[0].days[0].badges).toMatchObject([
      { label: 'TRIP', classes: 'custom', topPct: 0, heightPct: 100 }
    ]);
    expect(calendar.monthPages()).toEqual([]);
  });

  it('splits a long badge only around the dense hour, keeping palette accents', () => {
    const day = view('week', [trip, stop], {
      density: { weekMaxBadgesPerHour: 1 },
      badgeColors: {
        palette: { scheduled: { badgeTone: 'stage-scheduled', accentHue: 54 }, count: { surfaceTone: 'default' } },
        resolveKey: () => 'scheduled', counterKey: 'count'
      }
    }).weekPages()[0].days[0];
    expect(day.hours.map(h => h.counter?.label)).toEqual([undefined, '2', undefined, undefined]);
    expect(day.hours[1].counter?.classes).toBe('ui-info-card--tone-default');
    expect(day.badges).toMatchObject([
      { label: 'Trip', classes: 'calendar-badge-color-stage-scheduled', accentHue: 54, topPct: 0, heightPct: 25 },
      { label: 'Trip', topPct: 50, heightPct: 50 }
    ]);
  });

  it('keeps the free parts of a multi-day span on either side of a dense day', () => {
    const calendar = view('month', [event('Journey', date(12, 7), date(15, 14)), event('Visit', date(13, 9), date(13, 10))],
      { density: { monthMaxBadges: 1 } });
    const week = calendar.monthPages()[0].weeks.find(w => w.start.getDate() === 12)!;
    expect(week.spans).toMatchObject([
      { label: 'Journey', startCol: 0, endCol: 0, lane: 0 },
      { label: 'Journey', startCol: 2, endCol: 3, lane: 0 }
    ]);
    expect(week.days[1].counter).toMatchObject({ label: '2', classes: 'calendar-counter-heat-1' });
    expect(calendar.monthMinimumHeight()).toBe(42);
    expect(calendar.weekPages()).toEqual([]);
  });

  it('retains independent lanes up to the configured monthly capacity', () => {
    const weeks = view('month', [trip, stop], { density: { monthMaxBadges: 2 } }).monthPages()[0].weeks;
    expect(weeks.flatMap(week => week.spans.map(span => span.lane))).toEqual([0, 1]);
    expect(weeks.flatMap(week => week.days).some(day => day.counter)).toBe(false);
  });

  it('uses the month query for custom density counters and hides only the corresponding badges', () => {
    const later = event('Later', date(13, 8), date(13, 9));
    const dayCounter = vi.fn<NonNullable<SmartListCalendarConfig<Entry>['dayCounter']>>((day, query) =>
      day.items.includes(trip) && query.view === 'month' ? { label: 'Reserved', ariaLabel: 'Booked for this month' } : null
    );
    const calendar = view('month', [trip, later], { density: { monthMaxBadges: 3 }, dayCounter });
    const { weeks } = calendar.monthPages()[0];
    expect(dayCounter).toHaveBeenCalledTimes(weeks.flatMap(week => week.days).length);
    const week = weeks.find(w => w.start.getDate() === 12)!;
    expect(week.days[0].counter?.label).toBe('Reserved');
    expect(week.days[1].counter).toBeNull();
    expect(week.spans.map(span => span.label)).toEqual(['Later']);
  });

  it('uses server day and hour counts without inventing badge items for them', () => {
    const config: Partial<SmartListCalendarConfig<Entry>> = {
      dayCounter: day => day.date.getDate() === 12 ? { label: '16', ariaLabel: '16 bookings' } : null,
      hourCounter: (_, hour) => hour === 11 ? { label: 'Booked', toneClass: 'busy' } : null
    };
    const day = view('week', [stop], config, 'counter').weekPages()[0].days[0];
    expect(day.counter?.ariaLabel).toBe('16 bookings');
    expect(day.hours[1].counter?.label).toBe('1');
    expect(day.hours[2].counter).toBeNull();
    expect(day.hours[3].counter).toMatchObject({ label: 'Booked', classes: 'busy' });
    expect(day.badges).toEqual([]);
    const weeks = view('month', [stop], config, 'counter').monthPages()[0].weeks;
    expect(weeks.flatMap(w => w.spans)).toEqual([]);
    expect(weeks.flatMap(w => w.days).find(d => d.date.getDate() === 12)?.counter?.label).toBe('16');
  });

  it.each([[1, 1], [20, 2], [40, 3], [60, 4], [80, 5], [100, 6]])('scales daily heat and labels for %i events', (count, level) => {
    const events = Array.from({ length: count }, (_, n) => ({ ...trip, title: String(n) }));
    const day = view('week', events, { counterGranularity: 'day' }, 'counter').weekPages()[0].days[0];
    expect(day.hours.every(slot => slot.counter === null)).toBe(true);
    expect(day.counter).toMatchObject({ label: count > 99 ? '99+' : String(count), classes: 'calendar-counter-heat-' + level });
  });

  it('keeps default weekday headings and clamps reversed hour bounds', () => {
    const empty = new CalendarView(null);
    expect(empty.monthMinimumHeight()).toBeNull();
    expect(empty.calendarWeekdayLabels()).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
    expect(view('week', [], { weekStartHour: 25, weekEndHour: -1 }).hourLabels()).toEqual(['23:00']);
  });
});

describe('calendar range and density boundaries', () => {
  const trip = event('Trip', date(11, 6), date(20, 12));
  const stop = event('Stop', date(12, 9), date(12, 10));

  it('clips multi-week spans, ignores unresolved dates and reuses a lane for disjoint visits', () => {
    const calendar = view('month', [trip, stop, event('Later', date(16, 8), date(16, 10)), { ...stop, title: 'Unknown' }], {
      resolveDateRange: entry => entry.title === 'Unknown' ? null : entry
    });
    const week = calendar.monthPages()[0].weeks.find(w => w.start.getDate() === 12)!;
    expect(week.spans).toMatchObject([
      { label: 'Trip', lane: 0, startCol: 0, endCol: 6 },
      { label: 'Stop', lane: 1, startCol: 0, endCol: 0 },
      { label: 'Later', lane: 1, startCol: 4, endCol: 4 }
    ]);
    expect(week.days[0].items).toEqual([trip, stop]);
  });

  it('resolves the selected day and variant from the current page query', () => {
    const adapter = SmartListCalendarAdapter.getInstance<Entry>('month')!;
    const query = { view: 'month', pageSize: 12, page: 0 };
    const config: SmartListCalendarConfig<Entry> = {
      initialAnchor: q => date(q.pageSize, 12), resolveDateRange: entry => entry
    };
    expect(adapter.initialAnchor(config, query)).toEqual(date(12, 0));
    expect(adapter.variant({ calendarVariant: q => q.view === 'month' ? 'counter' : 'default' }, query)).toBe('counter');
  });

  it('keeps an isolated badge between two server-owned counter slots', () => {
    const calendar = view('week', [stop], {
      density: { weekMaxBadgesPerHour: 1 },
      hourCounter: (_, hour) => hour === 8 || hour === 10 ? { label: 'Reserved' } : null,
      badgeColors: { palette: { fallback: { accentHue: 42 } }, resolveKey: () => 'fallback' }
    });
    const day = calendar.weekPages()[0].days[0];
    expect(day.hours.map(h => h.counter?.label)).toEqual(['Reserved', undefined, 'Reserved', undefined]);
    expect(day.badges).toMatchObject([{ topPct: 25, heightPct: 25, classes: 'ui-info-card--tone-default', accentHue: 42 }]);
  });

  it('uses the supplied class when a palette entry is missing', () => {
    const day = view('week', [stop], {
      badgeColors: { palette: {}, resolveKey: () => 'unknown' }, badgeToneClass: () => 'special'
    }).weekPages()[0].days[0];
    expect(day.badges[0].classes).toBe('special');
  });
});

describe('calendar rendering during data changes', () => {
  const item = event('Visit', date(12, 9), date(12, 10));

  it('drops stale badges and counts if a date range is withdrawn after loading', () => {
    let scheduled = true;
    const week = view('week', [item], {
      resolveDateRange: entry => scheduled ? entry : null, density: { weekMaxBadgesPerHour: 1 }
    });
    expect(week.weekPages()[0].days[0].badges).toHaveLength(1);
    scheduled = false;
    const day = week.weekPages()[0].days[0];
    expect(day.badges).toEqual([]);
    expect(day.hours.every(hour => !hour.counter)).toBe(true);
  });

  it('supports empty counters and fallback labels for custom views before model attachment', () => {
    class Preview extends CalendarView<Entry> {
      preview() {
        const day = { key: 'visit', date: date(12, 0), dayNumber: 12, inCurrentMonth: true, isToday: false, items: [item] };
        return {
          day: this.calendarDayCounter(day), hour: this.calendarHourCounter(day, 9),
          badges: this.weekDayTimedBadges(day), label: this.calendarBadgeLabel(item), tone: this.calendarBadgeToneClass(item),
          empty: this.counterLabel(0), missing: this.counterLabel(NaN), heat: this.counterHeatClassByCount(0)
        };
      }
    }
    expect(new Preview(null).preview()).toEqual({
      day: null, hour: null, badges: [], label: 'Visit', tone: null, empty: '0', missing: '0', heat: 'calendar-counter-heat-0'
    });
  });
});
