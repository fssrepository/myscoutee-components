import { scheduleFrequencyPalette } from '@shared/components/form/inputs/slots-input/schedule-frequency';
export { scheduleFrequencyPalette };
import { Fragment, useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { UiLinkUtils } from '@shared/foundation/utils/link-utils';
import { UiDateUtils as Dates } from '@shared/foundation/date/date-utils';
import { nextSlotTemplateId, updateSlotStart, normalizeScheduleFrequency, normalizeSlotTemplates, normalizeSlotOverrideDate, type SlotTemplate } from '@shared/foundation/forms/slot-template';
import type { RouteInputConfig } from '@shared/components/form/inputs/route-input/route-input.types';
import type { LinkInputConfig } from '@shared/components/form/inputs/link-input/link-input.types';
import type { LocationInputConfig } from '@shared/components/form/inputs/location-input/location-input.types';
import type { SlotOverrideRequest, SlotsInputConfig, SlotsInputLabels } from '@shared/components/form/inputs/slots-input/slots-input.types';
import { AppMenu, appMenuResolveLiveValue as live, type AppMenuItem } from './menu';
import { Popup } from './popup';
import { DateInput } from './date';
import { HOROSCOPE_META_BY_SIGN as signs } from '@shared/foundation/date/horoscope-data';
import { Icon, useI18n } from './ui';
import { TextCard } from '../cards';

export type { RouteInputConfig, LinkInputConfig, LocationInputConfig, SlotsInputConfig, SlotsInputLabels, SlotOverrideRequest };
export type { LinkInputAvailableUrl } from '@shared/components/form/inputs/link-input/link-input.types';
export type { LocationInputMapMode, LocationInputLiveValue } from '@shared/components/form/inputs/location-input/location-input.types';

interface Input<T, C> {
  config?: C;
  value: T;
  onChange?: (value: T) => void;
  disabled?: boolean;
  readOnly?: boolean;
  onBlur?: () => void;
}

export function LinkInput({value, onChange, disabled, readOnly, textReadOnly, config = {}, onBlur}:
  Input<string, LinkInputConfig> & {textReadOnly?:boolean}) {
  const t = useI18n();
  const [error, setError] = useState(false);
  const sequence = useRef(0);
  useEffect(() => () => { sequence.current++; }, [value, disabled, readOnly]);
  const max = config.maxLength && config.maxLength > 0 ? config.maxLength : undefined;
  const normalized = UiLinkUtils.normalizeHttpUrl(value);
  const write = (raw: string) => {
    if (readOnly || disabled) return;
    setError(false);
    onChange?.(raw.slice(0,max));
  };
  const seen = new Set<string>();
  const items: AppMenuItem[] = [];
  for (const option of config.availableUrls ?? []) {
    const source = typeof option === 'string' ? {url:option} : option;
    const url = UiLinkUtils.normalizeHttpUrl(source.url);
    if (!url || seen.has(url)) continue;
    seen.add(url);
    items.push({id:url, label:source.label || url, description:source.description || url,
      disabled:!!source.disabled, kind:'radio', active:normalized === url});
  }
  const actions: AppMenuItem[] = [{id:'open', icon:'link', palette:'teal',
    ariaLabel:config.openAriaLabel || 'Open link', disabled:!normalized}];
  if (!readOnly) {
    actions.unshift({id:'paste', icon:'content_paste', palette:'blue', ariaLabel:config.pasteAriaLabel || 'Paste link'});
    if (items.length) actions.unshift({id:'select', icon:'list_alt', kind:'branch', items, ariaLabel:config.availableUrlsAriaLabel || 'Select an available URL'});
    actions.push({id:'delete', icon:'delete', palette:'danger', ariaLabel:config.deleteAriaLabel || 'Remove link', disabled:!value});
  }
  return <div data-ui="app-link-input"><label className="link-input">
    <span className="link-input__label">{t(config.label || 'source.link')}{config.required && <span className="link-input__required">*</span>}</span>
    <span className="link-input__row">
      <input type="url" value={value} inputMode="url" disabled={disabled} readOnly={readOnly || textReadOnly}
        placeholder={config.placeholder ?? ''} required={!!config.required} maxLength={max} spellCheck={false}
        onChange={event => write(event.target.value)} onBlur={() => {
          if (!textReadOnly && value !== (normalized || value.trim())) write(normalized || value.trim());
          onBlur?.();
        }}
        onPaste={event => {
          if (disabled || readOnly || textReadOnly) return;
          const pasted = event.clipboardData?.getData('text')?.trim();
          if (!pasted) return;
          event.preventDefault();
          write(UiLinkUtils.normalizeHttpUrl(pasted));
        }}/>
      <AppMenu className="link-input__actions" panelMode={config.panelMode ?? 'auto'} items={actions} disabled={disabled}
        onItemSelect={async ({id}) => {
          onBlur?.();
          if (id === 'open') return UiLinkUtils.openExternalUrl(normalized);
          if (id === 'delete') return write('');
          // Only normalized URL options remain after the three fixed actions.
          if (id !== 'paste') return write(id);
          const token = ++sequence.current;
          try {
            const url = await navigator.clipboard.readText();
            if (sequence.current === token) write(UiLinkUtils.normalizeHttpUrl(url));
          } catch {
            if (sequence.current === token) setError(true);
          }
        }}/>
    </span>
    {error && <span role="alert" className="link-input__error">{t('clipboard.paste.permission.help')}</span>}
  </label></div>;
}

function mapUrl(stops: string[]) {
  const encode = encodeURIComponent;
  if (!stops.length) return undefined;
  if (stops.length === 1) return 'https://www.google.com/maps/search/?api=1&query=' + encode(stops[0]);
  return 'https://www.google.com/maps/dir/?api=1&travelmode=driving&origin=' + encode(stops[0]) +
    '&destination=' + encode(stops.at(-1)!) + (stops.length > 2 ? '&waypoints=' + encode(stops.slice(1,-1).join('|')) : '');
}

export function LocationInput({value, onChange, onBlur, config = {}, disabled, readOnly}: Input<string, LocationInputConfig>) {
  const t = useI18n();
  const configured = [...new Set((live(config.routeStops) ?? []).map(stop => stop.trim()).filter(Boolean))];
  const stops = configured.length ? configured : [value.trim()].filter(Boolean);
  return <div data-ui="app-location-input"><label className="location-input">
    <span className="location-input__label">{t(live(config.label) || 'location')}{live(config.required) && '*'}</span>
    <span className="location-input__row">
      <input value={value} disabled={disabled || readOnly} readOnly={readOnly} placeholder={live(config.placeholder) ?? ''}
        required={!!live(config.required)} onBlur={onBlur} onChange={event => onChange?.(event.target.value)}/>
      <AppMenu className="location-input__map-menu" items={[{id:'location-map', icon:stops.length > 1 ? 'route' : 'location_on',
        ariaLabel:live(config.mapAriaLabel) || 'Open location on map', disabled:disabled || !stops.length, palette:'orange',
        href:mapUrl(live(config.mapMode) === 'search' ? stops.slice(0,1) : stops)}]}/>
    </span>
  </label></div>;
}

export function RouteInput({value, onChange, onBlur, disabled, readOnly, config = {}}: Input<readonly string[], RouteInputConfig>) {
  const t = useI18n();
  const sequence = useRef(0);
  const dragging = useRef<number | null>(null);
  const pointer = useRef<number | null>(null);
  const [target, setTarget] = useState<number>();
  const [draft, setDraft] = useState<{id:number; stop:string}[]>();
  const locked = disabled || readOnly || live(config.editable) === false;
  const stops = value.map(stop => stop.trim()).filter(Boolean);
  const enabled = live(config.enabled) ?? stops.length > 0;
  const showStops = enabled && stops.length > 0;
  const next = draft?.map(row => row.stop.trim()).filter(Boolean) ?? [];
  const changed = next.length !== stops.length || next.some((stop,i) => stop !== stops[i]);
  const mapLabel = t(live(config.mapAriaLabel) || 'route.map.open.aria');
  const subtitle = 'Set the stops for this route.';
  const open = () => {
    setDraft((stops.length ? stops : ['']).map(stop => ({id:++sequence.current, stop})));
    onBlur?.();
  };
  function reorder(from:number, to:number) {
    if (!draft || from === to || to < 0 || to >= draft.length) return;
    const reordered = draft.slice();
    reordered.splice(to, 0, ...reordered.splice(from,1));
    setDraft(reordered);
  }
  function resetDrag() {
    dragging.current = pointer.current = null;
    setTarget(undefined);
  }
  function hitRow(handle:HTMLElement, x:number, y:number) {
    const row = document.elementFromPoint?.(x,y)?.closest<HTMLElement>('[data-route-index]');
    return row && handle.closest('.route-input-popup__list')?.contains(row) ? Number(row.dataset.routeIndex) : undefined;
  }
  useEffect(() => {
    if (locked) setDraft(undefined);
    if (!draft || locked) resetDrag();
  }, [locked,!!draft]);
  return <div data-ui="app-route-input">
    <section className={'route-input' + (locked ? ' route-input--readonly' : '') + (stops.length ? ' route-input--has-route' : '')}>
      <header className="route-input__head">
        <div className="route-input__title">
          <span className="route-input__title-text"><Icon name="route"/>{t(live(config.title) || 'route')}</span>
          {!locked && <span className="route-input__subtitle">{t(live(config.subtitle) || subtitle)}</span>}
        </div>
        <button type="button" className={'route-input__toggle' + (enabled ? ' is-on' : '')} aria-pressed={enabled} disabled={locked}
          onClick={() => { config.onEnabledChange?.(!enabled); onBlur?.(); }}>
          <Icon name={enabled ? 'toggle_on' : 'toggle_off'}/><span>{t(enabled ? 'on' : 'off')}</span>
        </button>
      </header>
      <div className="route-input__body">
        {!locked && <div className="route-input__summary-actions">
          <button type="button" className="route-input__open-btn" onClick={open}>
            <Icon name="tune"/><span>{t(live(config.openLabel) || 'route.setup.open.action')}</span>
          </button>
        </div>}
        <div className="route-input__summary">
          <section className="route-input__summary-block">
            <div className="route-input__summary-head">
              <span className="route-input__summary-label">{t('summary')}</span>
              {showStops && <button type="button" className="route-input__map-btn" aria-label={mapLabel}
                onClick={() => UiLinkUtils.openExternalUrl(mapUrl(stops)!)}><Icon name="map"/><span>{t('map')}</span></button>}
            </div>
            {showStops ? <div className="route-input__route-strip" aria-label={config.stopCountLabel?.(stops.length) ??
              stops.length + (stops.length === 1 ? ' stop' : ' stops')}>
              {stops.map((stop,index) => <Fragment key={index}>
                {index > 0 && <Icon className="route-input__route-arrow" name="arrow_forward"/>}
                <span className="route-input__route-stop">{stop}</span>
              </Fragment>)}
            </div> : <p className="route-input__summary-note">
              {t(live(locked ? config.readOnlyEmptyLabel : config.emptyLabel) || 'route.empty.description')}
            </p>}
          </section>
        </div>
      </div>
    </section>
    {draft && !locked && <div data-ui="app-route-input-popup"><Popup zIndex={(live(config.parentZIndex) || 12500) + 100}
      model={{title:live(config.popupTitle) || 'Route Setup', subtitle:live(config.popupSubtitle) || subtitle,
        ariaLabel:'Route setup', headerTone:'accent', bodyLayout:'fill', backdropTone:'dim',
        closeAriaLabel:'Close route setup', headerActions:[{id:'route-save', icon:'done', ariaLabel:'route.save.aria',
          disabled:!changed || !next.length, palette:changed && next.length ? 'success' : 'danger'}],
        onClose:() => setDraft(undefined), onAction:() => { onChange?.(next); onBlur?.(); setDraft(undefined); }}}>
      <div className="route-input-popup__body">
        <div className="route-input-popup__toolbar">
          <span>{t('route.stops.title')}</span>
          <div className="route-input-popup__toolbar-actions">
            <button type="button" className="route-input-popup__icon-btn route-input-popup__main-map-btn" aria-label={mapLabel}
              disabled={!next.length} onClick={() => UiLinkUtils.openExternalUrl(mapUrl(next)!)}><Icon name="location_on"/></button>
            <button type="button" className="route-input-popup__icon-btn route-input-popup__add-btn" aria-label={t('route.stop.add.aria')}
              onClick={() => setDraft([...draft,{id:++sequence.current,stop:''}])}><Icon name="add"/></button>
          </div>
        </div>
        <div className="route-input-popup__toolbar-separator"/>
        <div className="route-input-popup__list">
          {draft.map(({id,stop}, index) => <div key={id} className="route-input-popup__row" data-route-index={index}
            style={target === index ? {outline:'2px solid currentColor'} : undefined}
            onDragOver={event => { if (dragging.current != null) event.preventDefault(); }}
            onDrop={event => {
              if (dragging.current == null) return;
              event.preventDefault();
              reorder(dragging.current,index);
              dragging.current = null;
            }}>
            <button type="button" className="route-input-popup__icon-btn route-input-popup__drag-btn" draggable
              aria-label={t('route.stop.drag.aria')} aria-keyshortcuts="ArrowUp ArrowDown"
              style={{touchAction:'none'}}
              onPointerDown={event => {
                if (event.pointerType === 'mouse' || pointer.current !== null) return;
                event.currentTarget.setPointerCapture?.(event.pointerId);
                pointer.current = event.pointerId;
              }}
              onPointerMove={event => {
                if (pointer.current === event.pointerId) setTarget(hitRow(event.currentTarget,event.clientX,event.clientY));
              }}
              onPointerUp={event => {
                if (pointer.current !== event.pointerId) return;
                const to = hitRow(event.currentTarget,event.clientX,event.clientY);
                if (to !== undefined) reorder(index,to);
                resetDrag();
              }}
              onLostPointerCapture={resetDrag}
              onPointerCancel={resetDrag}
              onDragStart={event => {
                if (pointer.current !== null) return event.preventDefault();
                dragging.current = index;
                event.dataTransfer.effectAllowed = 'move';
              }}
              onDragEnd={resetDrag}
              onKeyDown={event => {
                if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
                event.preventDefault();
                reorder(index,index + (event.key === 'ArrowUp' ? -1 : 1));
              }}><Icon name="drag_indicator"/></button>
            <input type="text" value={stop} aria-label={t('route.stops.title') + ' ' + (index + 1)}
              placeholder={'Route stop ' + (index + 1)}
              onChange={event => setDraft(draft.map(row => row.id === id ? {...row,stop:event.target.value} : row))}/>
            <button type="button" className="route-input-popup__icon-btn route-input-popup__map-btn" aria-label={t('route.stop.map.aria')}
              disabled={!stop.trim()} onClick={() => UiLinkUtils.openExternalUrl(mapUrl([stop.trim()])!)}><Icon name="location_on"/></button>
            {draft.length > 1 && <button type="button" className="route-input-popup__icon-btn route-input-popup__delete-btn"
              aria-label={t('route.stop.delete.aria')} onClick={() => setDraft(draft.filter(row => row.id !== id))}><Icon name="delete"/></button>}
          </div>)}
        </div>
      </div>
    </Popup></div>}
  </div>;
}

const months = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const monthSigns = [signs.Capricorn, signs.Aquarius, signs.Pisces, signs.Aries, signs.Taurus, signs.Gemini,
  signs.Cancer, signs.Leo, signs.Virgo, signs.Libra, signs.Scorpio, signs.Sagittarius];
const weekdays = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const frequencies = ['One-time','Custom','Daily','Weekly','Bi-weekly','Monthly','Yearly'];

interface ScheduleDraft {
  id?:string;
  start:string;
  time:string;
  weekday:number;
  month:number;
  day:string;
  frequency:string;
}

function scheduleDraft(date: Date, frequency: string, id?: string): ScheduleDraft {
  return {id, frequency, start:Dates.toIsoDateTimeLocal(date), time:Dates.toIsoTimeLocal(date),
    weekday:date.getDay(), month:date.getMonth(), day:String(date.getDate())};
}

function occurrence(draft: ScheduleDraft, eventStart: Date, standalone: boolean) {
  const {frequency, time, weekday, month, day} = draft;
  if (standalone || frequency === 'Custom') return Dates.parseDate(draft.start);
  if (!time) return null;
  const start = Dates.dateOnly(eventStart);
  let result = new Date(start);
  if (frequency === 'Weekly' || frequency === 'Bi-weekly') {
    result = Dates.addDays(start, (weekday - start.getDay() + 7) % 7);
  } else if (frequency === 'Monthly' || frequency === 'Yearly') {
    const number = Number(day);
    if (!Number.isInteger(number) || number < 1 || number > 31) return null;
    const yearly = frequency === 'Yearly';
    const inMonth = (index:number) => new Date(start.getFullYear(), index,
      Math.min(number, new Date(start.getFullYear(), index + 1, 0).getDate()));
    const index = yearly ? month : start.getMonth();
    result = inMonth(index);
    if (result < start) result = inMonth(index + (yearly ? 12 : 1));
  }
  const [hours,minutes] = time.split(':').map(Number);
  result.setHours(hours,minutes,0,0);
  return result;
}

const DEFAULT_SLOTS_LABELS: SlotsInputLabels = {
  'slotsDisabledDescription': 'slots.disabled.description',
  'slotsTimePending': 'slots.time.pending',
  'slotsAddBaseAria': 'slots.base.add.aria',
  'scheduleEdit': 'schedule.edit.title',
  'scheduleAdd': 'schedule.add.title',
  'scheduleEditDescription': 'schedule.edit.description',
  'scheduleAddDescription': 'schedule.add.description',
  'scheduleCloseAria': 'schedule.close.aria',
  'scheduleSaveAria': 'schedule.save.aria',
  'scheduleAddAria': 'schedule.add.aria',
  'slotsTitle': 'slots.title',
  'slotsSubtitle': 'slots.subtitle',
  'startFrom': 'schedule.start.from',
  'scheduleStartTime': 'schedule.start.time',
  'slotsToggleAria': 'slots.toggle.aria',
  'slotsEmpty': 'slots.empty.description'
};

export interface SlotsInputHandle {
  openScheduleEditor():void;
}

export function SlotsInput({ref, value, onChange, onBlur, config = {}, disabled, readOnly, popupZIndex = 2600, onOverrideSelect}:
  Input<readonly SlotTemplate[], SlotsInputConfig> & {
    ref?:Ref<SlotsInputHandle>; popupZIndex?:number; onOverrideSelect?:(event:SlotOverrideRequest)=>void
  }) {
  const t = useI18n();
  const [draft, setDraft] = useState<ScheduleDraft>();
  const editable = !disabled && !readOnly && !live(config.generated);
  const standalone = !!config.scheduleOnly;
  const normalize = (raw?:string | null) => standalone && raw?.trim().toLowerCase() === 'quarterly' ?
    'Quarterly' : normalizeScheduleFrequency(raw);
  const frequency = normalize(live(config.frequency));
  const enabled = standalone || (live(config.enabled) ?? frequency !== 'One-time');
  const label = (name: keyof SlotsInputLabels) => t(config.labels?.[name] || DEFAULT_SLOTS_LABELS[name]);
  const frequencyLabel = (name:string) => config.frequencyLabel?.(name) || t(name);
  const title = live(config.title) || label('slotsTitle');
  const base: SlotTemplate[] = [];
  const overrides: SlotTemplate[] = [];
  const counts = new Map<string, number>();
  for (const slot of value) {
    if (normalizeSlotOverrideDate(slot.overrideDate)) {
      overrides.push(slot);
      const parent = slot.id.split('-override-')[0];
      counts.set(parent, (counts.get(parent) ?? 0) + 1);
    } else if (!slot.closed) base.push(slot);
  }
  const choices = live(config.frequencyOptions);
  const options = [...new Set((choices?.length ? choices : frequencies).map(normalize))]
    .filter(option => standalone || option !== 'One-time');
  const start = Dates.parseDate(live(config.startAtIso));
  const end = Dates.parseDate(live(config.endAtIso));
  const editing = draft?.id !== undefined;
  const locked = !standalone && !!base.length;
  const exact = standalone || draft?.frequency === 'Custom';
  const date = draft ? occurrence(draft, start ?? Dates.parseDate(draft.start) ?? new Date(), standalone) : null;

  function edit(item?: SlotTemplate) {
    if (!editable || !enabled) return;
    const previous = !standalone && Dates.parseDate(base.at(-1)?.startAt);
    const seed = Dates.parseDate(item?.startAt) ?? (previous ? new Date(+previous + 3600000) : start ?? new Date());
    const selected = options.includes(frequency) || locked || standalone ? frequency : options[0] ?? 'Custom';
    setDraft(scheduleDraft(seed, selected, item?.id));
    onBlur?.();
  }
  useImperativeHandle(ref, () => ({openScheduleEditor: () => edit()}));
  useEffect(() => { if (!editable || !enabled) setDraft(undefined); }, [editable,enabled]);
  function emit(items: SlotTemplate[]) {
    onChange?.((config.normalizeTemplates ?? normalizeSlotTemplates)([...items,...overrides]));
    onBlur?.();
  }
  function save(draft: ScheduleDraft, date: Date) {
    if (standalone) {
      config.scheduleChange?.({frequency:draft.frequency, startAtIso:date.toISOString()});
    } else {
      if (!editing && !locked) config.frequencyChange?.(draft.frequency);
      const startAt = Dates.toIsoDateTimeLocal(new Date(Math.max(start?.getTime() ?? -Infinity,
        Math.min(+date, (end?.getTime() ?? Infinity) - 60000))));
      if (draft.id !== undefined) {
        const updated = updateSlotStart(base, draft.id, startAt);
        if (updated) emit(updated);
      } else {
        emit([...base, {id:nextSlotTemplateId(value, base.length), startAt, overrideDate:null, closed:false}]);
      }
    }
    setDraft(undefined);
  }
  function summary(slot:SlotTemplate, index:number) {
    const count = counts.get(slot.id) ?? 0;
    const when = Dates.parseDate(slot.startAt);
    const tone = scheduleFrequencyPalette(frequency);
    const meta = [frequencyLabel(frequency)];
    if (when) {
      switch (frequency) {
        case 'Weekly': case 'Bi-weekly': meta.push(t(weekdays[when.getDay()])); break;
        case 'Monthly': meta.push(t('day') + ' ' + when.getDate()); break;
        case 'Yearly': meta.push(t(months[when.getMonth()]) + ' ' + when.getDate()); break;
        case 'Daily': break;
        default: meta.push(Dates.toIsoDate(when));
      }
      meta.push(Dates.toIsoTimeLocal(when));
    } else meta.push(label('slotsTimePending'));
    if (count) meta.push(count + ' ' + t(count === 1 ? 'override' : 'overrides'));
    const items:AppMenuItem[] = [{id:'edit', label:'edit', icon:'edit', palette:'blue'}];
    if (onOverrideSelect) items.push({id:'override', label:'override', icon:'published_with_changes', palette:'violet',
      counter:count ? {value:count,max:9} : null});
    items.push({id:'delete',label:'delete',icon:'delete',palette:'danger'});
    return <TextCard key={slot.id} icon="schedule" title={t('Slot') + ' ' + (index + 1)} tone={tone}
      meta={meta.join(' · ')} menu={editable ? {items,trigger:{palette:tone,counter:count || null}} : null}
      onMenuSelect={id => {
        if (id === 'edit') edit(slot);
        if (id === 'delete') emit(base.filter(item => item !== slot));
        if (id === 'override') onOverrideSelect?.({slot:{...slot},slotIndex:index});
      }}/>;
  }
  return <div data-ui="app-slots-input">
    {(!standalone || !ref) && (enabled || editable) && <section className="event-slots-panel">
      <div className="event-slots-panel-head">
        <div className="event-slots-panel-title-wrap">
          <strong className="event-slots-panel-title"><Icon name="schedule"/>{title}</strong>
          {editable && !standalone && <p className="event-slots-panel-subtitle">
            {enabled ? live(config.subtitle) || label('slotsSubtitle') : label('slotsDisabledDescription')}
          </p>}
        </div>
        {editable && !standalone && <button type="button" className={'event-slots-enable-btn event-slots-enable-btn-' + (enabled ? 'on' : 'off')}
          aria-pressed={enabled} aria-label={label('slotsToggleAria')} onClick={() => {
            config.enabledChange?.(!enabled);
            if (enabled) { setDraft(undefined); onChange?.([]); }
            onBlur?.();
          }}><Icon name={enabled ? 'toggle_on' : 'toggle_off'}/>{t(enabled ? 'on' : 'off')}</button>}
        {editable && enabled && <button type="button" aria-label={label('slotsAddBaseAria')} onClick={() => edit()}>
          <Icon name={standalone ? 'edit' : 'add'}/></button>}
      </div>
      {enabled && !standalone && <div className="event-slots-summary-list">
        {base.length ? base.map((slot,index) => summary(slot,index)) : label('slotsEmpty')}
      </div>}
    </section>}
    {draft && editable && enabled && <Popup zIndex={popupZIndex} model={{
      title:standalone ? title : label(editing ? 'scheduleEdit' : 'scheduleAdd'),
      subtitle:standalone ? '' : label(editing ? 'scheduleEditDescription' : 'scheduleAddDescription'),
      headerTone:'accent', bodyLayout:'overflow', closeAriaLabel:label('scheduleCloseAria'),
      onClose:() => setDraft(undefined), headerActions:[{id:'save',icon:'check',disabled:!date,
        ariaLabel:label(editing ? 'scheduleSaveAria' : 'scheduleAddAria')}], onAction:date ? () => save(draft,date) : undefined}}>
      <label data-guide-field="frequency">{t('frequency')}<select value={draft.frequency} disabled={locked}
        onChange={event => {
          const selected = event.target.value;
          const seed = date ?? start ?? new Date();
          setDraft(scheduleDraft(seed, selected, draft.id));
        }}>
        {(options.includes(draft.frequency) ? options : [draft.frequency,...options]).map(option =>
          <option key={option} value={option}>{frequencyLabel(option)}</option>)}
      </select></label>
      {exact ? <div data-guide-field="startAt"><DateInput model={{precision:'minute',field:{
        label:standalone ? label('startFrom') : 'start',required:true,min:standalone ? undefined : start,max:standalone ? undefined : end
      }}} value={draft.start} onChange={value => setDraft({...draft,start:String(value)})}/></div> : <>
        {(draft.frequency === 'Weekly' || draft.frequency === 'Bi-weekly') &&
          <label>{t('day')}<select name="weekday" value={draft.weekday}
            onChange={event => setDraft({...draft,weekday:Number(event.target.value)})}>
            {weekdays.map((day,index) => <option value={index} key={day}>{t(day)}</option>)}
          </select></label>}
        {draft.frequency === 'Yearly' && <label>{t('month')}<select name="month" value={draft.month}
          onChange={event => setDraft({...draft,month:Number(event.target.value)})}>
          {months.map((month,index) => <option value={index} key={month}>{monthSigns[index].icon} {t(month)}</option>)}
        </select></label>}
        {(draft.frequency === 'Monthly' || draft.frequency === 'Yearly') &&
          <label>{t('day')}<input type="number" min={1} max={31} required name="day" value={draft.day}
            onChange={event => setDraft({...draft,day:event.target.value})}/></label>}
        <DateInput model={{mode:'time',field:{label:label('scheduleStartTime'),required:true}}} value={draft.time}
          onChange={value => setDraft({...draft,time:String(value)})}/>
      </>}
    </Popup>}
  </div>;
}
