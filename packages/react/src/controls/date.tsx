import { normalizeInputRange } from '@shared/components/date-input/date-range';
import { bindDateMask } from '@shared/components/date-input/date-mask';
import { useEffect, useRef, useState } from 'react';
import { UiDateUtils as Dates } from '@shared/foundation/date/date-utils';
import { HOROSCOPE_META_BY_SIGN as signs } from '@shared/foundation/date/horoscope-data';
import type { DateInputModel, DateInputValue, DateInputBoundary, DateInputFieldModel } from '@shared/components/date-input/date-input.types';
import { Icon, useI18n } from './ui';

export type { DateInputModel, DateInputValue, DateInputBoundary, DateInputFieldModel, DateInputMode, DateInputPrecision, DateInputRangeLayout, DateInputValueFormat, DateInputRangeValue, DateInputMetaKind, DateInputMetaPalette, DateInputRangeBoundsModel, DateInputRangeModel, DateInputMetaModel, DateInputMetaValue } from '@shared/components/date-input/date-input.types';

function localDate(value: DateInputBoundary) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ?
    Dates.parseDateOnlyLocal(value) : Dates.parseDate(value);
}

function fieldText(value: DateInputBoundary, minute: boolean) {
  const date = localDate(value);
  return !date ? '' : minute ? Dates.toIsoDateTimeLocal(date) : Dates.toIsoDate(date);
}

function timeText(value: DateInputBoundary) {
  if (value instanceof Date && Number.isFinite(+value)) return Dates.toIsoTimeLocal(value);
  const match = String(value ?? '').trim().match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
  return match ? match[1].padStart(2, '0') + ':' + match[2] : '';
}

export interface DateInputProps {
  model?: DateInputModel | null;
  value?: DateInputValue;
  disabled?: boolean;
  readOnly?: boolean;
  onChange?: (value: DateInputValue) => void;
  onBlur?: () => void;
}

export function DateInput({model: input, value, disabled, readOnly, onChange, onBlur}: DateInputProps) {
  const model = input ?? {};
  const t = useI18n();
  const precision = model.precision ?? 'date';
  const minute = precision === 'minute';
  const time = model.mode === 'time';
  const range = model.mode === 'range' ? model.range ?? {} : null;
  const compact = !!range && range.layout === 'compact' && !minute;
  const mask = model.formatWhileTyping && !range && !time && !minute;
  const locked = disabled || readOnly || model.disabled || model.readOnly;
  const [draft, setDraft] = useState<{value: DateInputProps['value']; start: string; end: string}>();
  const [picker, setPicker] = useState<number>();
  const firstRef = useRef<HTMLInputElement>(null);
  const lastRef = useRef<HTMLInputElement>(null);
  const defer = model.updateOn === 'blur' && !range && !time;
  useEffect(() => {
    setPicker(undefined);
    setDraft(undefined);
  }, [locked, model.mode, precision, mask]);
  useEffect(() => {
    const field = firstRef.current;
    if (mask && field && !locked) return bindDateMask(field, input => input === field);
  }, [locked, mask]);
  const editing = draft && draft.value === value ? draft : null;
  const pair = typeof value === 'object' && value ? value : null;
  const text = pair ? pair.startAt : typeof value === 'string' ? value : '';
  const start = editing?.start ?? (time ? timeText(text) : fieldText(text, minute));
  const end = editing?.end ?? fieldText(pair?.endAt, minute);
  const format = (date: Date) => {
    if (minute) return Dates.toIsoDateTimeLocal(date);
    const day = Dates.toIsoDate(date);
    return model.valueFormat === 'iso-date' ? day : day + 'T00:00';
  };

  function commit(first: string, last: string) {
    if (locked) return;
    if (time) {
      onChange?.(timeText(first));
      return;
    }
    const a = mask && first.length !== 10 ? null : localDate(first);
    if (!range) {
      if (!first) onChange?.('');
      else if (a) {
        const lower = localDate(model.field?.min);
        const upper = localDate(model.field?.max);
        const bounded = lower && a < lower ? lower : upper && a > upper ? upper : a;
        onChange?.(format(bounded));
      }
      return;
    }
    if (compact && (!first || !last)) return;
    if (!a) {
      onChange?.({startAt: '', endAt: '', precision});
      return;
    }
    const min = localDate(range.bounds?.start ?? range.start?.min);
    const max = localDate(range.bounds?.end ?? range.end?.max);
    const {start, end} = normalizeInputRange(a, localDate(last), min, max, range.allowEndBeforeStart === true);
    onChange?.({startAt: format(start), endAt: format(end), precision});
  }

  function field(config: DateInputFieldModel, second = false) {
    const ref = second ? lastRef : firstRef;
    const open = picker === Number(second);
    const toggle = () => {
      const field = ref.current;
      if (!field || locked) return;
      if (open) {
        field.blur();
        setPicker(undefined);
        return;
      }
      field.focus();
      if (!field.showPicker) return;
      try {
        field.showPicker();
        setPicker(Number(second));
      } catch {
        // Embedded documents can restrict picker access. Keyboard input still works.
      }
    };
    function update(event: React.SyntheticEvent<HTMLInputElement>) {
      if (locked) return;
      const raw = event.currentTarget.value;
      const next = mask ? (raw === '____/__/__' ? '' : raw.replaceAll('/', '-')) : raw;
      const a = second ? start : next;
      const b = second ? next : compact ? '' : end;
      setDraft({value, start: a, end: b});
      setPicker(undefined);
      if (!defer && (!compact || second)) commit(a, b);
    }
    const label = config.label || (range ? second ? 'end' : 'start' : '');
    const current = second ? end : start;
    const min = second && !range?.allowEndBeforeStart && start ? start : range?.bounds?.start ?? config.min;
    const max = range?.bounds?.end ?? config.max;
    return <label className="date-input__field">{label && <span className="date-input__label">{t(label)}{config.required && <strong>*</strong>}</span>}
      <span className="date-input__row">
      <input ref={ref} type={time ? 'time' : mask ? 'text' : minute ? 'datetime-local' : 'date'}
        placeholder={config.placeholder || (mask ? 'YYYY/MM/DD' : '')} required={config.required}
        aria-label={t(label || (time ? 'time' : 'date'))} disabled={disabled || model.disabled}
        readOnly={readOnly || model.readOnly} min={time ? timeText(min) : fieldText(min, minute)}
        max={time ? timeText(max) : fieldText(max, minute)} inputMode={mask ? 'numeric' : undefined}
        aria-invalid={!!(mask && current.length === 10 && !current.includes('_') && !localDate(current))}
        value={mask ? current.replaceAll('-', '/') : current}
        onClick={() => { if (time && model.timeOpenOnClick !== false && !open) toggle(); }}
        onKeyDown={event => { if (event.key === 'Escape') setPicker(undefined); }}
        onInput={mask ? update : undefined}
        onChange={mask ? undefined : update}
        onBlur={event => {
          if (mask && !editing && !current) event.currentTarget.value = '';
          if (defer && editing) commit(start, end);
          setPicker(undefined);
          if (!compact || (start && end)) setDraft(undefined);
          onBlur?.();
        }}/>
      {!mask && <button type="button" className={'date-input__toggle' + (open ? ' date-input__toggle--open' : '')}
        disabled={locked} aria-pressed={open}
        aria-label={t(time ? 'date.input.toggle.time.aria' : compact ? 'date.input.toggle.range.aria'
          : range ? second ? 'date.input.toggle.end.date.aria' : 'date.input.toggle.start.date.aria' : 'date.input.toggle.date.aria')}
        onMouseDown={event => event.preventDefault()} onClick={event => { event.preventDefault(); toggle(); }}>
        <Icon name={open ? 'close' : time ? 'schedule' : 'calendar_month'}/>
      </button>}
      </span>
    </label>;
  }
  const date = model.meta?.kind === 'horoscope' && (!mask || start.length === 10) ? localDate(start) : null;
  const sign = date ? signs[Dates.horoscopeByDate(date) as keyof typeof signs] : null;
  return <div data-ui="app-date-input" className={compact ? 'date-input-host--range-compact' : undefined}>
    <div className={'date-input' + (time ? ' date-input--time' : minute ? ' date-input--with-time' : '') + (model.meta ? ' date-input--with-meta' : '') + (compact ? ' date-input--range-compact' : '')}>
      {field(range?.start ?? model.field ?? {})}{range && field(range.end ?? {}, true)}
      {model.meta && <span className="date-input__meta" data-palette={sign?.palette ?? model.meta.palette}>
        {t(model.meta.label ?? '')} {sign?.icon ?? model.meta.icon} {t(sign?.label ?? model.meta.emptyLabel ?? '')}
      </span>}
    </div>
  </div>;
}
