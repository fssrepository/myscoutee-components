import { normalizeInputRange } from '../../../../../common/src/lib/components/date-input/date-range';
import { bindDateMask } from '../../../../../common/src/lib/components/date-input/date-mask';
import type { DateInputMode, DateInputPrecision, DateInputRangeLayout, DateInputValueFormat, DateInputRangeValue, DateInputValue, DateInputFieldModel, DateInputRangeBoundsModel, DateInputRangeModel, DateInputMetaModel, DateInputMetaValue, DateInputModel } from '../../../../../common/src/lib/components/date-input/date-input.types';
export type * from '../../../../../common/src/lib/components/date-input/date-input.types';
import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, ElementRef, forwardRef, inject, Input, OnChanges } from '@angular/core';
import { ControlValueAccessor, FormsModule, NG_VALUE_ACCESSOR } from '@angular/forms';
import { DateAdapter, MAT_DATE_FORMATS, MatNativeDateModule } from '@angular/material/core';
import { MatDatepicker, MatDatepickerModule, MatDateRangePicker } from '@angular/material/datepicker';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatTimepicker, MatTimepickerModule } from '@angular/material/timepicker';

import { HOROSCOPE_META_BY_SIGN } from '@fssrepository/myscoutee-components/foundation';
import { UiDateUtils } from '@fssrepository/myscoutee-components/foundation';
import { AppCalendarDateAdapter, AppCalendarDateFormats } from '../../foundation/date/calendar-date-adapter';
import type { DateRangeDto } from '@fssrepository/myscoutee-components/foundation';
import { I18nPipe } from '@fssrepository/myscoutee-components/foundation';
type DateInputPickerKey =
  | 'single-date'
  | 'single-time'
  | 'start-date'
  | 'start-time'
  | 'end-date'
  | 'end-time'
  | 'range-date'
  | 'time';

@Component({
  selector: 'app-date-input',
  host: { '[class.date-input-host--range-compact]': 'view.compact' },
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    MatDatepickerModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatNativeDateModule,
    MatTimepickerModule,
    I18nPipe
  ],
  templateUrl: './date-input.component.html',
  styleUrl: '../../../../../common/src/lib/components/date-input/app-date-input.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [
    { provide: DateAdapter, useClass: AppCalendarDateAdapter },
    { provide: MAT_DATE_FORMATS, useValue: AppCalendarDateFormats.dateTime },
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => DateInputComponent),
      multi: true
    }
  ]
})
export class DateInputComponent implements ControlValueAccessor, OnChanges {
  @Input() model: DateInputModel | null = null;

  private static readonly horoscopeMetaBySign: Record<string, DateInputMetaValue> = HOROSCOPE_META_BY_SIGN;

  protected singleDateValue: Date | null = null;
  protected singleTimeValue: Date | null = null;
  protected startDateValue: Date | null = null;
  protected startTimeValue: Date | null = null;
  protected endDateValue: Date | null = null;
  protected endTimeValue: Date | null = null;

  protected readonly openPickers: Partial<Record<DateInputPickerKey, boolean>> = {};
  private controlDisabled = false;
  private currentValue: DateInputValue = null;
  private onValueChange: (value: DateInputValue) => void = () => undefined;
  private onTouched: () => void = () => undefined;

  private readonly cdr = inject(ChangeDetectorRef);

  protected view = this.buildView();

  ngOnChanges(): void {
    this.view = this.buildView();
  }

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef);
    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(bindDateMask(host.nativeElement, input =>
      !!this.model?.formatWhileTyping && input.hasAttribute('data-single-date')));
  }

  writeValue(value: DateInputValue | undefined): void {
    this.currentValue = value ?? null;
    this.syncControlsFromValue();
    this.view = this.buildView();
    this.cdr.markForCheck();
  }

  registerOnChange(fn: (value: DateInputValue) => void): void {
    this.onValueChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.controlDisabled = isDisabled;
    this.view = this.buildView();
    this.cdr.markForCheck();
  }

  private buildView() {
    const field = this.singleField;
    const start = this.startField;
    const end = this.endField;
    const range = this.mode === 'range';
    const withTime = this.precision === 'minute';
    const meta = this.resolvedMetaValue();
    return {
      range, timeOnly: this.mode === 'time', withTime,
      compact: range && this.rangeLayout === 'compact' && !withTime,
      disabled: this.model?.disabled === true || this.model?.readOnly === true || this.controlDisabled,
      timeOpenOnClick: this.model?.timeOpenOnClick !== false,
      label: field.label ?? '', startLabel: start.label ?? 'start', endLabel: end.label ?? 'end',
      placeholder: field.placeholder ?? 'YYYY/MM/DD',
      startPlaceholder: start.placeholder ?? 'YYYY/MM/DD', endPlaceholder: end.placeholder ?? 'YYYY/MM/DD',
      required: field.required === true, startRequired: start.required === true, endRequired: end.required === true,
      singleMin: this.toDatePickerBoundary(field.min), singleMax: this.toDatePickerBoundary(field.max),
      startMin: this.toDatePickerBoundary(this.bounds?.start ?? start.min),
      startMax: this.toDatePickerBoundary(this.bounds?.end ?? start.max),
      endMin: this.toDatePickerBoundary((this.allowEndBeforeStart ? null : this.startDateValue) ?? this.bounds?.start ?? end.min),
      endMax: this.toDatePickerBoundary(this.bounds?.end ?? end.max),
      meta: this.meta ? {
        label: this.meta.label?.trim(),
        icon: meta?.icon?.trim() || this.meta.icon?.trim(),
        value: meta?.label?.trim() || this.meta.emptyLabel?.trim(),
        palette: meta?.palette?.trim() || this.meta.palette?.trim() || 'blue'
      } : null
    };
  }

  private get mode(): DateInputMode {
    return this.model?.mode ?? 'single';
  }

  private get precision(): DateInputPrecision {
    return this.model?.precision ?? 'date';
  }

  private get valueFormat(): DateInputValueFormat {
    return this.model?.valueFormat ?? 'iso-date-time';
  }

  private get singleField(): DateInputFieldModel {
    return this.model?.field ?? {};
  }

  private get range(): DateInputRangeModel {
    return this.model?.range ?? {};
  }

  private get rangeLayout(): DateInputRangeLayout {
    return this.range.layout ?? 'split';
  }

  private get startField(): DateInputFieldModel {
    return this.range.start ?? {};
  }

  private get endField(): DateInputFieldModel {
    return this.range.end ?? {};
  }

  private get bounds(): DateInputRangeBoundsModel | null | undefined {
    return this.range.bounds;
  }

  private get allowEndBeforeStart(): boolean {
    return this.range.allowEndBeforeStart === true;
  }

  private get meta(): DateInputMetaModel | null | undefined {
    return this.model?.meta;
  }

  protected onSingleDateChange(value: Date | null): void {
    let date = value;
    if (date && this.model?.updateOn === 'blur') {
      const min = this.view.singleMin;
      const max = this.view.singleMax;
      if (min && date < min) {
        date = new Date(min);
      }
      if (max && date > max) {
        date = new Date(max);
      }
    }
    this.singleDateValue = date;
    this.emitSingleValue();
  }

  protected onSingleTimeChange(value: Date | null): void {
    this.singleTimeValue = value;
    this.emitSingleValue();
  }

  protected onTimeOnlyChange(value: Date | null): void {
    this.singleTimeValue = value;
    this.emitTimeOnlyValue();
  }

  protected onStartDateChange(value: Date | null): void {
    this.startDateValue = value;
    if (this.view.compact) {
      this.view = this.buildView();
      return;
    }
    this.emitRangeValue();
  }

  protected onStartTimeChange(value: Date | null): void {
    this.startTimeValue = value;
    this.emitRangeValue();
  }

  protected onEndDateChange(value: Date | null): void {
    this.endDateValue = value;
    if (this.view.compact && (!this.startDateValue || !this.endDateValue)) {
      return;
    }
    this.emitRangeValue();
  }

  protected onEndTimeChange(value: Date | null): void {
    this.endTimeValue = value;
    this.emitRangeValue();
  }

  protected markTouched(): void {
    this.onTouched();
  }

  protected setPickerOpen(key: DateInputPickerKey, open: boolean): void {
    this.openPickers[key] = open;
    this.cdr.markForCheck();
  }

  protected togglePicker(
    picker: MatDatepicker<Date> | MatDateRangePicker<Date> | MatTimepicker<Date>,
    key: DateInputPickerKey,
    event: Event
  ): void {
    event.preventDefault();
    event.stopPropagation();
    if (this.view.disabled) return;
    if (this.openPickers[key] || ('opened' in picker && picker.opened === true)) {
      picker.close();
    } else {
      picker.open();
    }
  }

  private emitSingleValue(): void {
    if (this.view.disabled) {
      return;
    }
    const value = this.datePartsToValue(this.singleDateValue, this.singleTimeValue);
    this.currentValue = value;
    this.view = this.buildView();
    this.onValueChange(value);
    this.onTouched();
  }

  private emitTimeOnlyValue(): void {
    if (this.view.disabled) {
      return;
    }
    const value = this.singleTimeValue ? UiDateUtils.toIsoTimeLocal(this.singleTimeValue) : '';
    this.currentValue = value;
    this.view = this.buildView();
    this.onValueChange(value);
    this.onTouched();
  }

  private emitRangeValue(): void {
    if (this.view.disabled) {
      return;
    }
    const value = {
      startAt: this.datePartsToValue(this.startDateValue, this.startTimeValue),
      endAt: this.datePartsToValue(this.endDateValue, this.endTimeValue),
      precision: this.precision
    };
    const normalized = this.normalizedRange(value);
    this.currentValue = normalized;
    this.syncControlsFromValue();
    this.view = this.buildView();
    this.onValueChange(normalized);
    this.onTouched();
  }

  private syncControlsFromValue(): void {
    if (this.mode === 'time') {
      const time = typeof this.currentValue === 'string' ? this.toTimeDate(this.currentValue) : null;
      this.singleDateValue = null;
      this.singleTimeValue = time;
      return;
    }

    if (this.mode === 'range') {
      const range = this.isRangeValue(this.currentValue)
        ? this.currentValue
        : { startAt: '', endAt: '', precision: this.precision };
      const start = this.toDate(range.startAt);
      const end = this.toDate(range.endAt);
      this.startDateValue = start;
      this.startTimeValue = start;
      this.endDateValue = end;
      this.endTimeValue = end;
      return;
    }

    const date = typeof this.currentValue === 'string' ? this.toDate(this.currentValue) : null;
    this.singleDateValue = date;
    this.singleTimeValue = date;
  }

  private toTimeDate(value: string): Date | null {
    const normalized = value.trim();
    const match = normalized.match(/^(\d{1,2}):(\d{2})$/);
    if (!match) {
      return null;
    }
    const hours = Number(match[1]);
    const minutes = Number(match[2]);
    if (!Number.isInteger(hours) || !Number.isInteger(minutes) || hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
      return null;
    }
    const date = new Date();
    date.setHours(hours, minutes, 0, 0);
    return date;
  }

  private datePartsToValue(dateValue: Date | null, timeValue: Date | null = null): string {
    if (!dateValue) {
      return '';
    }
    const next = new Date(dateValue);
    if (this.precision === 'minute') {
      const time = timeValue ?? dateValue;
      next.setHours(time.getHours(), time.getMinutes(), 0, 0);
      return UiDateUtils.toIsoDateTimeLocal(next);
    }

    next.setHours(0, 0, 0, 0);
    return this.valueFormat === 'iso-date' ? UiDateUtils.toIsoDate(next) : UiDateUtils.toIsoDateTimeLocal(next);
  }

  private toDate(value: string | Date | null | undefined): Date | null {
    if (value instanceof Date) {
      return Number.isFinite(value.getTime()) ? new Date(value) : null;
    }
    const normalized = `${value ?? ''}`.trim();
    if (!normalized) {
      return null;
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(normalized)) {
      const [year, month, day] = normalized.split('-').map(item => Number.parseInt(item, 10));
      return new Date(year, month - 1, day, 0, 0, 0, 0);
    }
    return UiDateUtils.isoLocalDateTimeToDate(normalized);
  }

  private toDatePickerBoundary(value: string | Date | null | undefined): Date | null {
    const date = this.toDate(value);
    if (!date) {
      return null;
    }
    return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
  }

  private normalizedRange(value: DateInputRangeValue): DateInputRangeValue {
    const start = this.toDate(value.startAt);
    const end = this.toDate(value.endAt);
    const min = this.toDate(this.bounds?.start ?? this.startField.min);
    const max = this.toDate(this.bounds?.end ?? this.endField.max);
    if (!start) {
      return {
        startAt: '',
        endAt: '',
        precision: this.precision
      };
    }

    const range = normalizeInputRange(start, end, min, max, this.allowEndBeforeStart);
    return {
      startAt: this.datePartsToValue(range.start),
      endAt: this.datePartsToValue(range.end),
      precision: this.precision
    };
  }

  private isRangeValue(value: DateInputValue): value is DateInputRangeValue {
    return !!value
      && typeof value === 'object'
      && 'startAt' in value
      && 'endAt' in value;
  }

  private resolvedMetaValue(): DateInputMetaValue | null {
    if (!this.meta) {
      return null;
    }
    if (this.meta.kind === 'horoscope') {
      return this.horoscopeMetaValue();
    }
    return {
      label: this.meta.emptyLabel ?? '',
      icon: this.meta.icon ?? '',
      palette: this.meta.palette ?? 'blue'
    };
  }

  private horoscopeMetaValue(): DateInputMetaValue | null {
    const date = this.singleDateValue ?? (typeof this.currentValue === 'string' ? this.toDate(this.currentValue) : null);
    if (!date) {
      return null;
    }
    const horoscope = UiDateUtils.horoscopeByDate(date);
    return DateInputComponent.horoscopeMetaBySign[horoscope];
  }
}
