import { nextSlotTemplateId, updateSlotStart, normalizeScheduleFrequency, normalizeSlotOverrideDate, normalizeSlotTemplates } from './slot-template';

describe('shared slot normalization', () => {
  it('normalizes common fields while retaining consumer metadata without mutating input', () => {
    const metadata = [{ id: 'consumer-specific' }];
    const input = { id: ' s1 ', startAt: '2026-10-12T10:00', overrideDate: '2026-10-13', closed: true, metadata };
    expect(normalizeSlotTemplates([input])).toEqual([{ ...input, id: 's1', startAt: '', metadata }]);
    expect(input.startAt).toBe('2026-10-12T10:00');
    expect(normalizeSlotOverrideDate('not a date')).toBeNull();
  });
  it('keeps the local calendar day across repeated override saves and rejects impossible dates', () => {
    const day = normalizeSlotOverrideDate('2028-02-29T00:15');
    expect(day).toBe('2028-02-29');
    expect(normalizeSlotOverrideDate(day)).toBe(day);
    expect(normalizeSlotOverrideDate('2027-02-29')).toBeNull();
  });

  it('uses the latest slot metadata and never recreates a removed slot on save', () => {
    const slots = [{ id: 'B', startAt: '08:00', room: '2' }, { id: 'A', startAt: '09:00', room: '1' }];
    const updated = updateSlotStart(slots, 'A', '10:00')!;
    expect(updated[0]).toBe(slots[0]);
    expect(updated[1]).toEqual({ id: 'A', startAt: '10:00', room: '1' });
    expect(slots[1].startAt).toBe('09:00');
    expect(updateSlotStart(slots, 'missing', '10:00')).toBeNull();
  });

  it('reserves the next free identifier without counting date overrides as new schedules', () => {
    const slots = ['slot-3', 'slot-4', 'slot-4-override-1'].map(id => ({ id, startAt: '' }));
    expect(nextSlotTemplateId([], 0)).toBe('slot-1');
    expect(nextSlotTemplateId(slots, 2)).toBe('slot-5');
    expect(nextSlotTemplateId(slots.slice(1), 1)).toBe('slot-2');
  });

  it.each([['daily', 'Daily'], ['custom', 'Custom'], ['weekly', 'Weekly'], ['bi weekly', 'Bi-weekly'], ['annually', 'Yearly'], ['MONTHLY', 'Monthly'], ['once', 'One-time']])
  ('normalizes %s to %s', (input, expected) => expect(normalizeScheduleFrequency(input)).toBe(expected));
});

it('fills absent fields on imported schedules and preserves explicit closed days', () => {
  vi.useFakeTimers();
  try {
    vi.setSystemTime(new Date(2026, 1, 10, 12, 15));
    const slots = normalizeSlotTemplates(JSON.parse('[{},{"id":" ","startAt":"invalid","closed":true}]'));
    expect(slots).toMatchObject([{ id: 'slot-1', startAt: '2026-02-10T12:15' }, { id: 'slot-2', startAt: '' }]);
    expect(normalizeScheduleFrequency(null)).toBe('One-time');
  } finally { vi.useRealTimers(); }
});
