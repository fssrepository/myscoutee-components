import { UiDateUtils } from '../date/date-utils';

export interface SlotTemplate {
  id: string;
  startAt: string;
  overrideDate?: string | null;
  closed?: boolean;
}

export function nextSlotTemplateId(items: readonly SlotTemplate[], baseCount: number): string {
  const ids = new Set(items.map(item => item.id));
  let index = baseCount + 1;
  while (ids.has(`slot-${index}`)) index++;
  return `slot-${index}`;
}

// A parent form can replace or reorder slots while the editor is open.
export function updateSlotStart<T extends SlotTemplate>(slots: readonly T[], id: string, startAt: string): T[] | null {
  const index = slots.findIndex(slot => slot.id === id);
  if (index < 0) return null;
  const updated = [...slots];
  updated[index] = { ...slots[index], startAt };
  return updated;
}

export function normalizeSlotOverrideDate(value: unknown): string | null {
  const parsed = UiDateUtils.parseDateOnlyLocal(value);
  return parsed ? UiDateUtils.toIsoDate(parsed) : null;
}

export function normalizeScheduleFrequency(value: unknown): string {
  const normalized = `${value ?? ''}`.trim().toLowerCase();
  if (normalized === 'custom') {
    return 'Custom';
  }
  if (normalized === 'daily') {
    return 'Daily';
  }
  if (normalized === 'weekly') {
    return 'Weekly';
  }
  if (normalized.includes('bi-week') || normalized.includes('bi week')) {
    return 'Bi-weekly';
  }
  if (normalized === 'monthly') {
    return 'Monthly';
  }
  if (normalized === 'yearly' || normalized === 'annual' || normalized === 'annually') {
    return 'Yearly';
  }
  return 'One-time';
}

/** Normalize schedule fields while retaining consumer-owned metadata. */
export function normalizeSlotTemplates<T extends SlotTemplate>(items: readonly T[]): T[] {
  return items.map((item, index) => {
    const startAt = String(item.startAt ?? '').trim();
    const parsed = UiDateUtils.parseDate(startAt);
    return {
      ...item,
      id: String(item.id ?? `slot-${index + 1}`).trim() || `slot-${index + 1}`,
      startAt: item.closed === true ? '' : parsed ? startAt : UiDateUtils.toIsoDateTimeLocal(new Date()),
      overrideDate: normalizeSlotOverrideDate(item.overrideDate),
      closed: item.closed === true
    };
  });
}
