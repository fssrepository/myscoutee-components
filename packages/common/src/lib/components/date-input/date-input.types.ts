import type { DateRangeDto } from '../../foundation/date/date.types';

export type DateInputMode = 'single' | 'range' | 'time';

export type DateInputPrecision = 'date' | 'minute';

export type DateInputRangeLayout = 'split' | 'compact';

export type DateInputValueFormat = 'iso-date' | 'iso-date-time';

export type DateInputRangeValue = DateRangeDto;

export type DateInputMetaKind = 'horoscope';

export type DateInputMetaPalette =
  | 'aquarius'
  | 'aries'
  | 'blue'
  | 'brown'
  | 'cancer'
  | 'capricorn'
  | 'gemini'
  | 'green'
  | 'leo'
  | 'libra'
  | 'muted'
  | 'orange'
  | 'pink'
  | 'pisces'
  | 'purple'
  | 'sagittarius'
  | 'scorpio'
  | 'taurus'
  | 'teal'
  | 'violet'
  | 'virgo';

export type DateInputValue = string | DateInputRangeValue | null;

export type DateInputBoundary = string | Date | null | undefined;

export interface DateInputFieldModel {
  label?: string;
  placeholder?: string;
  required?: boolean;
  min?: DateInputBoundary;
  max?: DateInputBoundary;
}

export interface DateInputRangeBoundsModel {
  start?: DateInputBoundary;
  end?: DateInputBoundary;
}

export interface DateInputRangeModel {
  layout?: DateInputRangeLayout;
  start?: DateInputFieldModel;
  end?: DateInputFieldModel;
  bounds?: DateInputRangeBoundsModel | null;
  allowEndBeforeStart?: boolean;
}

export interface DateInputMetaModel {
  kind?: DateInputMetaKind;
  label?: string;
  icon?: string;
  palette?: DateInputMetaPalette;
  emptyLabel?: string;
}

export interface DateInputMetaValue {
  label?: string | null;
  icon?: string | null;
  palette?: DateInputMetaPalette;
}

export interface DateInputModel {
  mode?: DateInputMode;
  /** Commit single-date edits on blur instead of while typing. */
  updateOn?: 'change' | 'blur';
  /** Insert YYYY/MM/DD separators while editing the single date field. */
  formatWhileTyping?: boolean;
  precision?: DateInputPrecision;
  valueFormat?: DateInputValueFormat;
  /** Set to false to open the picker only with the toggle. */
  timeOpenOnClick?: boolean;
  field?: DateInputFieldModel;
  range?: DateInputRangeModel;
  meta?: DateInputMetaModel | null;
  readOnly?: boolean;
  disabled?: boolean;
}
