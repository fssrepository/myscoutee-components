import { UiDateUtils } from './date-utils';
describe('UiDateUtils date-time range text', () => {
  it('formats an embedded raw ISO interval', () => {
    const start = '2026-09-06T06:23:33.087Z';
    const end = '2026-09-06T08:23:33.087Z';

    expect(UiDateUtils.normalizeDateTimeRangeText(`${start} – ${end}`))
      .toBe(UiDateUtils.dateTimeRangeLabel(start, end));
  });

  it('preserves an already formatted label', () => {
    expect(UiDateUtils.normalizeDateTimeRangeText('Sep 6, 8:23 AM - 10:23 AM'))
      .toBe('Sep 6, 8:23 AM - 10:23 AM');
  });
});


describe('UiDateUtils calendar values and parsing', () => {
  const d = UiDateUtils;
  const local = new Date(2024, 1, 29, 9, 8, 7, 632);
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('copies a date, preserves numeric zero and understands slash-separated input', () => {
    expect(d.parseDate(local)).toEqual(local);
    expect(d.parseDate(local)).not.toBe(local);
    expect(d.dateTimeMs(0)).toBe(0);
    expect(d.parseDate(' 2024/02/29T09:08:07.632 ')).toEqual(local);
    expect(d.dateTimeMs('2024-02-29T10:00:00+01:00')).toBe(Date.UTC(2024, 1, 29, 9));
    expect(d.parseDateOnly(local)).toEqual(new Date(2024, 1, 29));
    expect(d.parseDateOnlyLocal(local.getTime())).toEqual(new Date(2024, 1, 29));
  });

  it.each([undefined, null, '', '  ', 'not a date', NaN, Infinity, new Date(NaN)])(
    'does not use today for a missing or invalid event time (%s)', value => {
      expect(d.parseDate(value)).toBeNull();
      expect(d.dateTimeMs(value)).toBeNull();
      expect(d.parseDateOnly(value)).toBeNull();
      expect(d.parseDateOnlyLocal(value)).toBeNull();
    }
  );

  it('validates exact ISO calendar days at local midnight without UTC conversion', () => {
    expect(d.fromIsoDate('2024-02-29')).toEqual(new Date(2024, 1, 29));
    expect(d.isIsoDate(' 2024-02-29 ')).toBe(true);
    expect(d.parseDateOnlyLocal('2024-02-29')).toEqual(new Date(2024, 1, 29));
    for (const invalid of ['2025-02-29', '2024-04-31', '2020-13-01', '2020-01-00']) {
      expect(d.parseDateOnlyLocal(invalid)).toBeNull();
      expect(d.isIsoDate(invalid)).toBe(false);
      expect(d.fromIsoDate(invalid)).toBeNull();
      expect(d.fromYearMonth(invalid)).toBeNull();
    }
    expect(d.isIsoDate('2024-2-29')).toBe(false);
    expect(d.isIsoDate(null)).toBe(false);
    expect(d.fromIsoDate('')).toBeNull();
  });

  it('accepts year and month with an optional day and sorts undated items last', () => {
    expect(d.fromYearMonth(' 2024/2 ')).toEqual(new Date(2024, 1, 1));
    expect(d.fromYearMonth('2024-2-29')).toEqual(new Date(2024, 1, 29));
    for (const invalid of ['', 'Present', '2024', '2024/0', '2024/13', '2024/3/0', '2024/3/32']) {
      expect(d.fromYearMonth(invalid)).toBeNull();
    }
    expect(d.toYearMonth(local)).toBe('2024/02/29');
    expect(d.toYearMonth(null)).toBe('');
    expect(d.toSortableDate('2024/02/29T09:08:07.632')).toBe(local.getTime());
    expect(d.toSortableDate('2024-02')).toBeLessThan(d.toSortableDate('2024-02-29'));
    for (const invalid of ['', 'Present', '2025-02-29', '2025-13', '2025-13-01']) {
      expect(d.toSortableDate(invalid)).toBe(Infinity);
    }
  });

  it('limits implicit durations and rejects an invalid or overflowing range', () => {
    const start = local.getTime();
    expect(d.parseDateRange(start, null)).toEqual({ start: local, end: new Date(start + 7200000) });
    expect(d.parseDateRange(start, start + 1)?.end.getTime()).toBe(start + 1);
    expect(d.parseDateRange(start, start - 1, 51.9)?.end.getTime()).toBe(start + 51);
    expect(d.parseDateRange(start, ' ', -2)?.end).toEqual(local);
    expect(d.parseDateRange(start, '', NaN)?.end).toEqual(local);
    expect(d.parseDateRange(start, 'invalid')).toBeNull();
    expect(d.parseDateRange(null, start)).toBeNull();
    expect(d.parseDateRange(8640000000000000, undefined)).toBeNull();
  });

  it('includes overnight events touching either end of a one-day filter', () => {
    const items = [
      { start: '2024-02-28T23:15' }, { start: '2024-02-29T22:15', end: '2024-03-01T04:00' },
      { start: '2024-02-28T18:00' }, { start: '2024-03-01T00:00' }, { start: 'unknown' }
    ];
    const filter = (start: string, end: string) => d.filterItemsByDateOnlyRange(items, start, end, x => x.start, x => x.end);
    expect(filter('2024-02-29', '2024-02-29')).toEqual(items.slice(0, 2));
    expect(filter('2024-03-01', '2024-03-01')).toEqual([items[1], items[3]]);
    expect(filter('', '2024-02-29')).toEqual(items);
    expect(filter('2024-02-29', '')).not.toBe(items);
    expect(d.dateRangeValuesOverlap(local, null, new Date(2024, 1, 28), new Date(2024, 1, 29))).toBe(true);
  });

  it('shifts relative times across the year boundary without modifying the inputs', () => {
    const now = new Date(2025, 11, 31, 6, 14);
    vi.useFakeTimers();
    vi.setSystemTime(now);
    expect(d.anchorDate()).toEqual(new Date(2025, 11, 31));
    expect(d.anchorDate(1.9, new Date(NaN))).toEqual(new Date(2026, 0, 1));
    expect(d.rebaseDateTime(5400000, 0, 1, now)).toBe('2026-01-01T01:30');
    expect(d.rebaseDateTime(60000, 0)).toBe('2025-12-31T00:01');
    expect(d.shiftDate(0, 60000)).toEqual(new Date(2025, 11, 30, 23, 59));
    expect(d.rebaseDateTime(null, now)).toBeUndefined();
    expect(d.rebaseDateTime(now, 'unknown')).toBeUndefined();
    expect(now.getHours()).toBe(6);
  });

  it('edits only the requested part of a local date-time, using the current date for an empty field', () => {
    vi.useFakeTimers();
    vi.setSystemTime(local);
    const value = '2024-01-31T03:02';
    expect(d.pad2(3)).toBe('03');
    expect(d.toIsoDateTime(local)).toBe('2024-02-29T09:08:07');
    expect(d.isoLocalTimePart(value)).toBe('03:02');
    expect(d.isoLocalTimePart('invalid')).toBe('12:00');
    expect(d.applyDatePartToIsoLocal(value, local)).toBe('2024-02-29T03:02');
    expect(d.applyDatePartToIsoLocal(value, null)).toBe(value);
    expect(d.applyDatePartToIsoLocal('', new Date(2026, 5, 7))).toBe('2026-06-07T09:08');
    expect(d.applyTimePartToIsoLocal('', '14:03')).toBe('2024-02-29T14:03');
    expect(d.applyTimePartFromDateToIsoLocal(value, local)).toBe('2024-01-31T09:08');
    expect(d.applyTimePartFromDateToIsoLocal(value, null)).toBe(value);
    for (const time of ['', ':05', 'x:5', '12', '12:xx']) expect(d.applyTimePartToIsoLocal(value, time)).toBe(value);
  });

  it('keeps focus windows aligned with months, weekdays, leap days and ISO week years', () => {
    const sunday = new Date(2021, 0, 3, 17);
    expect(d.buildMonthAnchorWindow(sunday, 1).map(date => d.monthKey(date))).toEqual(['2020-12', '2021-01', '2021-02']);
    expect(d.endOfMonth(local)).toEqual(new Date(2024, 1, 29));
    expect(d.startOfWeekMonday(sunday)).toEqual(new Date(2020, 11, 28));
    expect(d.endOfWeekSunday(new Date(2020, 11, 30))).toEqual(new Date(2021, 0, 3));
    const weeks = d.buildWeekAnchorWindow(sunday, 1);
    expect(weeks.map(date => d.dateKey(date))).toEqual(['2020-12-27', '2021-01-03', '2021-01-10']);
    expect(weeks.map(date => d.isoWeekNumber(date))).toEqual([52, 53, 1]);
    expect(d.isoWeekNumber(new Date(2024, 11, 30))).toBe(1);
    expect(sunday.getHours()).toBe(17);
  });

  it('formats calendar labels and distinguishes overnight intervals from same-day ranges', () => {
    const label = (start: string, end: string) => d.dateTimeRangeLabel(start, end).replace(/\s/g, ' ');
    expect(d.weekdayMonthDayLabel(local)).toBe('Thu, Feb 29');
    expect(d.weekdayMonthDayYearLabel(local)).toBe('Thu, Feb 29, 2024');
    expect(label('2024-02-29T09:00', '2024-02-29T10:30')).toBe('Feb 29, 9:00 AM - 10:30 AM');
    expect(label('2024-02-29T23:00', '')).toBe('Feb 29, 11:00 PM - Mar 1, 1:00 AM');
    expect(d.dateTimeRangeLabel('', null, 'Unknown')).toBe('Unknown');
    expect(d.normalizeDateTimeRangeText(null)).toBe('Date unavailable');
    expect(d.normalizeDateTimeRangeText('  ', 'Unknown')).toBe('Unknown');
  });

  it('reuses calendar formatters across slots while formatting each timestamp separately', () => {
    const dates = [local, new Date(2027, 0, 3, 0, 5), new Date(2027, 4, 17, 18, 30), new Date(NaN)];
    const expected = dates.map(date => [
      date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
      date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }),
      date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }),
      date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
    ]);
    const labels = (date: Date) => [
      d.shortMonthDayLabel(date), d.weekdayMonthDayLabel(date), d.weekdayMonthDayYearLabel(date), d.clockTimeLabel(date)
    ];
    expect(dates.map(labels)).toEqual(expected);
    const formatters = vi.spyOn(Intl, 'DateTimeFormat');
    const dateLabels = vi.spyOn(Date.prototype, 'toLocaleDateString');
    const timeLabels = vi.spyOn(Date.prototype, 'toLocaleTimeString');
    try {
      for (let i = 0; i < 12; i++) labels(dates[i % 3]);
      expect(formatters).not.toHaveBeenCalled();
      expect(dateLabels).not.toHaveBeenCalled();
      expect(timeLabels).not.toHaveBeenCalled();
    } finally {
      formatters.mockRestore();
      dateLabels.mockRestore();
      timeLabels.mockRestore();
    }
  });

  it('respects preferred browser locales and supports a non-browser process', () => {
    vi.stubGlobal('navigator', { languages: ['en-US', 'de'], language: 'es' });
    expect(d.smartListDayLabel(local)).toBe('Thu, Feb 29, 2024');
    vi.stubGlobal('navigator', { languages: [], language: 'hu' });
    expect(d.browserLocale()).toBe('hu');
    vi.stubGlobal('navigator', {});
    expect(d.browserLocale()).toBeUndefined();
    vi.stubGlobal('navigator', undefined);
    expect(d.browserLocale()).toBeUndefined();
  });

  it('increments age only on the birthday and falls back for missing dates', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 5, 8, 15));
    expect(d.ageFromIsoDate('2000-06-08', 40)).toBe(26);
    expect(d.ageFromIsoDate('2000-06-09', 40)).toBe(25);
    expect(d.ageFromIsoDate('2000-07-01', 40)).toBe(25);
    expect(d.ageFromIsoDate('2000-05-01', 40)).toBe(26);
    expect(d.ageFromIsoDate('invalid', 40)).toBe(40);
  });

  it.each([
    [1, 20, 'Aquarius'], [2, 19, 'Pisces'], [3, 21, 'Aries'], [4, 20, 'Taurus'],
    [5, 21, 'Gemini'], [6, 21, 'Cancer'], [7, 23, 'Leo'], [8, 23, 'Virgo'],
    [9, 23, 'Libra'], [10, 23, 'Scorpio'], [11, 22, 'Sagittarius'], [12, 22, 'Capricorn']
  ] as const)('switches the horoscope on %i/%i to %s', (month, day, sign) => {
    expect(d.horoscopeByDate(new Date(2025, month - 1, day - 1))).not.toBe(sign);
    expect(d.horoscopeByDate(new Date(2025, month - 1, day))).toBe(sign);
    expect(d.horoscopeByDate(new Date(2025, month, 1))).toBe(sign);
  });
});
