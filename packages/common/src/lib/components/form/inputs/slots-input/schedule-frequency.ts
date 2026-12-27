import type { AppMenuPalette } from '../../../menu/menu.types';
import { normalizeScheduleFrequency } from '../../../../foundation/forms/slot-template';

/** Shared by schedule choices and read-only frequency badges. */
export function scheduleFrequencyPalette(frequency: string): Extract<AppMenuPalette, 'blue' | 'green' | 'cyan' | 'violet' | 'amber' | 'gold'> {
  if (frequency.trim().toLowerCase() === 'quarterly') return 'violet';
  switch (normalizeScheduleFrequency(frequency)) {
    case 'Daily': return 'green';
    case 'Weekly': return 'cyan';
    case 'Bi-weekly': return 'violet';
    case 'Monthly': return 'amber';
    case 'Yearly': return 'gold';
    default: return 'blue';
  }
}
