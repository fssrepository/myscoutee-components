import type { SlotTemplate } from '../../../../foundation/forms/slot-template';

export type SlotsInputConfigValue<TValue> = TValue | (() => TValue);

export type SlotsInputEditorMode = 'base' | 'date';

export interface SlotsInputLabels {
  slotsDisabledDescription: string;
  slotsTimePending: string;
  slotsAddBaseAria: string;
  scheduleEdit: string;
  scheduleAdd: string;
  scheduleEditDescription: string;
  scheduleAddDescription: string;
  scheduleCloseAria: string;
  scheduleSaveAria: string;
  scheduleAddAria: string;
  slotsTitle: string;
  slotsSubtitle: string;
  startFrom: string;
  scheduleStartTime: string;
  slotsToggleAria: string;
  slotsEmpty: string;
}

export interface SlotsInputConfig {
  labels?: Partial<SlotsInputLabels>;
  frequencyLabel?: (frequency: string) => string;
  /** Consumer normalization for additional slot metadata. */
  normalizeTemplates?: (items: readonly SlotTemplate[]) => SlotTemplate[];
  /** Reuse the schedule popup for one recurring task, without slot rows. */
  scheduleOnly?: boolean;
  scheduleChange?: (value: { frequency: string; startAtIso: string }) => void;
  enabled?: SlotsInputConfigValue<boolean | null | undefined>;
  enabledChange?: (enabled: boolean) => void;
  startAtIso?: SlotsInputConfigValue<string | null | undefined>;
  endAtIso?: SlotsInputConfigValue<string | null | undefined>;
  frequency?: SlotsInputConfigValue<string | null | undefined>;
  frequencyOptions?: SlotsInputConfigValue<readonly string[] | null | undefined>;
  frequencyChange?: (frequency: string) => void;
  generated?: SlotsInputConfigValue<boolean | null | undefined>;
  title?: SlotsInputConfigValue<string>;
  subtitle?: SlotsInputConfigValue<string>;
}

export interface SlotOverrideRequest {
  slot: SlotTemplate;
  slotIndex: number;
}
