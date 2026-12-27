import { memo, useCallback, useEffect, useId, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { UiTaskScheduler } from '@shared/scheduler/ui-task-scheduler';
import { scheduleAfterPaint } from '@shared/scheduler/after-paint';
import type { FormFlowActionEvent, FormFlowControlModel as Control, FormFlowMenuControlConfig as Menu,
  FormFlowModel, FormFlowSaveEvent, FormFlowImageCarouselControlConfig, FormFlowTableControlConfig } from '@shared/components/form/flow/form-flow.types';
import { formFlowCompletionPercent, formFlowIsControlMissingRequired, formFlowControlValue,
  formFlowCsvStringArrayValue, formFlowNormalizePath, formFlowReadPath } from '@shared/components/form/flow/form-flow.utils';
import type { TextCardsConfig, TextCardsItem } from '@shared/components/form/inputs/text-cards-input/text-cards-input.types';
import type { FormFlowControlContext } from '@shared/foundation/forms/form-flow-controls.types';
import type { SlotTemplate } from '@shared/foundation/forms/slot-template';
import { DateInput, type DateInputModel, type DateInputValue } from './date';
import { AppMenu, appMenuItemSelectedByValue, appMenuResolveLiveValue as live, visitAppMenuItems,
  type AppMenuItemSelectEvent, type AppMenuTrigger } from './menu';
import { ImageCarousel, ImageGallery } from './gallery';
import { LazyBgImage } from './lazy-image';
import { LinkInput, LocationInput, RouteInput, SlotsInput, type LinkInputConfig, type LocationInputConfig,
  type RouteInputConfig, type SlotsInputConfig } from './inputs';
import { Icon, Indicator, useI18n, type Translate } from './ui';
import { ImageCard, InfoCard, TextCard } from '../cards';
import { SmartList } from '../smart-list';

export type * from '@shared/components/form/flow/form-flow.types';
export * from '@shared/components/form/flow/form-flow.utils';
export type { TextCardsConfig, TextCardsItem, FormFlowControlContext };

export function TextCardsInput({config, onMenuSelect, disabled}: {
  config: TextCardsConfig; onMenuSelect?: (event:AppMenuItemSelectEvent)=>void; disabled?:boolean;
}) {
  return <div data-ui="app-text-cards-input">
    <SmartList items={config.items} config={{pageSize:20, listLayout:'card-grid', desktopColumns:config.columns ?? 3,
      trackBy:(_,row) => row.id, showStickyHeader:false, showGroupMarker:() => false, pagination:{mode:'arrows'}}}
      renderItem={({price, menuItems, ...card}) => <TextCard {...card} disabled={disabled}
        badge={price ? {label:price,tone:'price',position:'end'} : null}
        menu={disabled ? null : {id:'text-card-' + card.id, items:menuItems}}
        onMenuItemSelect={onMenuSelect}/>}/>
  </div>;
}

export interface FormFlowProps<T = unknown> {
  model?: FormFlowModel | null;
  value: T;
  disabled?: boolean;
  loading?: boolean;
  saving?: boolean;
  readOnly?: boolean;
  stepIndex?: number;
  onStepIndexChange?: (index: number) => void;
  onChange?: (value: T) => void;
  onSave?: (event: FormFlowSaveEvent) => void;
  onAction?: (event: FormFlowActionEvent) => void;
  onPercent?: (percent: number) => void;
  onValidChange?: (valid: boolean) => void;
  onTouched?: () => void;
  renderers?: Record<string, (context: FormFlowControlContext) => ReactNode>;
}

function write(source: unknown, path: (string | number)[], value: unknown, index = 0): unknown {
  if (index >= path.length) return value;
  const key = path[index];
  if (typeof key === 'number') {
    const next = Array.isArray(source) ? [...source] : [];
    next[key] = write(next[key], path, value, index + 1);
    return next;
  }
  const record = source && typeof source === 'object' ? source as Record<string,unknown> : {};
  return {...record, [key]:write(record[key], path, value, index + 1)};
}

function menuSelection(config: Menu, value: unknown, t: Translate) {
  const labels: string[] = [];
  let trigger: AppMenuTrigger | null = config.trigger ?? null;
  if (value !== undefined) visitAppMenuItems(config, (item, palette) => {
    if (!appMenuItemSelectedByValue(item, value, config.model?.valueKey)) return;
    const label = live(item.label);
    if (!label) return;
    labels.push(t(label));
    if (trigger && trigger.action !== 'custom' && labels.length === 1) {
      trigger = {...trigger, label, icon:item.icon ?? trigger.icon, palette:item.palette ?? palette ?? trigger.palette};
    }
  });
  return {trigger, labels};
}

function summaryText(control: Control, data: unknown, t: Translate) {
  const supplied = control.summary?.value?.(data, control);
  const value = supplied === undefined ? formFlowControlValue(data, control) : supplied;
  if (control.kind === 'menu') {
    const {labels} = menuSelection((control.config ?? {}) as Menu, value, t);
    if (labels.length) return labels.join(', ');
  }
  if (Array.isArray(value)) return value.map(item => String(item ?? '').trim()).filter(Boolean).join(', ');
  if (typeof value === 'boolean') return t(value ? 'Yes' : 'No');
  if (typeof value === 'object' && value && 'startAt' in value && 'endAt' in value) return [value.startAt, value.endAt].join(' – ');
  return String(value ?? '').trim();
}

type FieldProps = {
  control:Control; value:unknown; enabled:boolean; disabled:boolean; readOnly:boolean; missing:boolean;
  error?:string | null; header?:boolean; summary?:string;
  render?: (context: FormFlowControlContext)=>ReactNode;
  update:(control:Control, value:unknown, enabled?:boolean)=>void;
  action:(control:Control, event:AppMenuItemSelectEvent)=>void;
  touch:()=>void;
};

const Field = memo(function Field({control: c, value, enabled, disabled, readOnly, missing, error, header, render, update, action, touch, summary}: FieldProps) {
  const t = useI18n();
  const id = useId();
  const config = c.config ?? {};
  const model = 'model' in config ? config.model : null;
  const blocked = disabled || readOnly;
  const text = String(value ?? '');
  const strings = Array.isArray(value) ? value.map(String) : [];
  const label = c.label && <>{t(c.label)}{c.required && <strong>*</strong>}</>;
  const change = (next:unknown) => {
    if (!blocked) update(c,next);
  };
  const changeEnabled = (next:boolean) => {
    if (!blocked && c.enabledBind) update(c,next,true);
  };
  const select = (event:AppMenuItemSelectEvent) => action(c,event);
  const attrs = {id, name:c.id, required:c.required, disabled, readOnly, value:text, placeholder:c.placeholder,
    minLength:c.minLength, maxLength:c.maxLength, onBlur:touch, 'aria-invalid':missing || !!error};
  const menuClass = header ? 'form-flow__group-header-menu' : 'form-flow__menu';
  function content() {
    if (render) return render({control:c, value, stringArrayValue:strings, enabled, disabled:blocked, change, changeEnabled, touch});
    switch (c.kind) {
      case 'section': return <div className="form-flow__section-title"><h4>{label}</h4>
        {c.description && <p>{t(c.description)}</p>}</div>;
      case 'checkbox': return <label className="form-flow__checkbox"><input type="checkbox" checked={value === true}
        disabled={blocked} required={c.required} onChange={event => change(event.target.checked)}/>{label}</label>;
      case 'toggle': return <AppMenu className={menuClass} disabled={blocked} items={[{id:c.id,kind:'toggle',
        label:c.label,active:value === true,showToggleIndicator:true}]} onItemSelect={() => change(value !== true)}/>;
      case 'menu': {
        const menu = config as Menu;
        const selected = c.bind === undefined ? undefined : value;
        const {trigger} = menuSelection(menu, selected, t);
        return <>{label && <div className="form-flow__label">{label}</div>}
          <AppMenu className={menuClass} {...menu} trigger={trigger} disabled={blocked}
            controlValue={selected} onChange={c.bind === undefined ? undefined : change} onItemSelect={select}/></>;
      }
      case 'date':
      case 'date-input': {
        const date = model as DateInputModel | undefined;
        return <DateInput model={{valueFormat:'iso-date', ...date,
          field:{label:c.label, required:c.required, placeholder:c.placeholder, ...date?.field}}}
          value={value as DateInputValue} disabled={disabled} readOnly={readOnly} onChange={change} onBlur={touch}/>;
      }
      case 'link': return <LinkInput value={text} config={{label:c.label,required:c.required,placeholder:c.placeholder,
        maxLength:c.maxLength, ...model as LinkInputConfig}} onChange={change} onBlur={touch} disabled={disabled} readOnly={readOnly}/>;
      case 'location': return <LocationInput value={text} config={{label:c.label,required:c.required,
        ...model as LocationInputConfig}} onChange={change} disabled={disabled} readOnly={readOnly} onBlur={touch}/>;
      case 'route': return <RouteInput config={{...model as RouteInputConfig, ...(c.enabledBind ? {enabled,onEnabledChange:changeEnabled} : {})}}
        value={strings} onChange={change} onBlur={touch} disabled={disabled} readOnly={readOnly}/>;
      case 'slots': return <SlotsInput config={{...model as SlotsInputConfig, ...(c.enabledBind ? {enabled,enabledChange:changeEnabled} : {})}}
        value={Array.isArray(value) ? value as SlotTemplate[] : []} onChange={change} onBlur={touch} disabled={disabled} readOnly={readOnly}/>;
      case 'image-carousel': {
        const image = config as FormFlowImageCarouselControlConfig;
        const ImageControl = image.presentation === 'cover' ? ImageGallery : ImageCarousel;
        return <>{label}<ImageControl {...image} images={strings} readOnly={blocked} onImagesChange={change}/></>;
      }
      case 'text-cards': return <TextCardsInput config={config as TextCardsConfig} onMenuSelect={select} disabled={blocked}/>;
      case 'table': return <table className="form-flow__table"><tbody>
        {((config as FormFlowTableControlConfig).rows ?? []).map((row,index) => <tr key={row.id ?? index} data-palette={row.palette}>
          <th scope="row">{t(row.label)}</th>
          <td><span className={row.badgeTone ? 'form-flow__table-badge form-flow__table-badge--' + row.badgeTone : undefined}>
            <Icon name={row.icon}/>{t(row.value)}</span>
            {!!row.actions?.length && <AppMenu kind="inline" className="form-flow__table-actions" disabled={blocked}
              items={row.actions} onItemSelect={select}/>}
          </td>
        </tr>)}
      </tbody></table>;
      case 'review':
      case 'static': return <article className="form-flow__static">{label && <h4>{label}</h4>}<p>{summary}</p></article>;
      default: return <>
        {label && <label className="form-flow__label" htmlFor={id}>{label}</label>}
        {c.kind === 'textarea' ? <textarea {...attrs} rows={c.rows} onChange={event => change(event.target.value)}/> :
          <input {...attrs} type={c.kind === 'number' ? 'number' : 'text'} min={c.min} max={c.max} step={c.step}
            onChange={event => change(event.target.value)}/>}
      </>;
    }
  }
  const accessory = c.accessory?.menu;
  const wide = c.layout === 'wide' || (c.layout !== 'half' && ['textarea','image-carousel','review','section'].includes(c.kind));
  return <div data-control-id={c.id} data-guide-field={c.guideFieldId} style={{'--form-flow-control-row-span':c.rowSpan} as CSSProperties}
    className={'form-flow__control form-flow__control--' + (wide ? 'wide' : c.layout ?? 'default') + (missing ? ' is-required-missing' : '')
      + (error ? ' is-invalid' : '') + (accessory ? ' form-flow__control--with-accessory' : '')
      + (c.align === 'end' ? ' form-flow__control--align-end' : '') + (c.kind === 'image-carousel' ? ' form-flow__control--image' : '')}>
    {content()}
    {accessory && <AppMenu {...accessory} disabled={blocked} className="form-flow__control-accessory" onItemSelect={select}/>}
    {error && <small role="alert" className="form-flow__control-error">{t(error)}</small>}
    {c.kind !== 'section' && c.description && <small className="form-flow__control-description">{t(c.description)}</small>}
  </div>;
});

export function FormFlow<T>(props: FormFlowProps<T>) {
  const {model, value, loading, saving, disabled, readOnly, renderers} = props;
  const t = useI18n();
  const [page, setPage] = useState(0);
  const [phase,setPhase] = useState(model?.deferPreparation === false ? 2 : 0);
  const start = useRef<{x:number;y:number}>(undefined);
  const grouped = model?.layout === 'grouped';
  const pages = model?.steps ?? [];
  const summary = pages.length > 0 && !grouped && model?.summary?.enabled !== false;
  const count = grouped ? Number(!!pages.length) : pages.length + Number(summary);
  const index = Math.max(0, Math.min(props.stepIndex ?? page, count - 1));
  const selected = grouped ? undefined : pages[index];
  const stepId = selected?.id ?? 'summary';
  const ready = phase === 2 || model?.deferPreparation === false;
  const busy = loading || !ready;
  const interval = model?.onPush ? model.pushIntervalMs ?? 0 : 0;
  const latest = useRef({props, index, stepId});
  latest.current = {props,index,stepId};
  const percent = useMemo(() => formFlowCompletionPercent(model, value), [model,value]);
  const missing = new Set(pages.flatMap(step => step.controls.filter(c => formFlowIsControlMissingRequired(c,value))));
  const blocked = selected?.controls.some(c => missing.has(c)) ?? false;
  const valid = !missing.size;
  useEffect(() => {
    if (ready || loading || !model) return;
    return scheduleAfterPaint(() => setPhase(phase+1));
  }, [ready,loading,!!model,phase]);
  useEffect(() => { latest.current.props.onPercent?.(percent); }, [percent]);
  useEffect(() => { latest.current.props.onValidChange?.(valid); }, [valid]);
  useEffect(() => {
    if (!interval || interval <= 0) return;
    const scheduler = new UiTaskScheduler({
      intervalMs: () => interval,
      state: () => latest.current,
      task: ({state, signal}) => {
        if (state.props.loading || state.props.saving || signal?.aborted) return;
        return state.props.model?.onPush?.({value:state.props.value, stepId:state.stepId, stepIndex:state.index, signal});
      }
    });
    scheduler.restart();
    return () => scheduler.destroy();
  }, [interval]);
  const update = useCallback((c: Control, raw: unknown, enabled = false) => {
    const {props:p} = latest.current;
    const bind = enabled ? c.enabledBind : c.bind;
    if (p.disabled || p.readOnly || c.disabled || c.readOnly || (c.kind === 'menu' && bind === undefined)) return;
    const next = enabled ? raw : c.valueFormat === 'csv' ? formFlowCsvStringArrayValue(raw).join(', ')
      : c.kind === 'number' && typeof raw === 'string' && raw.trim() && Number.isFinite(Number(raw)) ? Number(raw) : raw;
    const value = write(p.value, formFlowNormalizePath(bind), next) as T;
    latest.current.props = {...p, value};
    p.onChange?.(value);
    p.onTouched?.();
  }, []);
  const action = useCallback((control:Control, sourceEvent:AppMenuItemSelectEvent) => {
    const {props:p} = latest.current;
    p.onAction?.({control, value:formFlowControlValue(p.value,control), sourceEvent, context:sourceEvent.context});
  }, []);
  const touch = useCallback(() => latest.current.props.onTouched?.(), []);
  function navigate(next: number) {
    if (next < 0 || next >= count || next === index || disabled || busy || (blocked && next > index)) return;
    setPage(next);
    props.onStepIndexChange?.(next);
  }
  function field(c: Control, header = false) {
    const raw = formFlowControlValue(value,c);
    const error = typeof c.validationError === 'function' ? c.validationError(raw,value) : c.validationError;
    return <Field key={c.id} control={c} value={raw} disabled={!!(disabled || c.disabled)} readOnly={!!(readOnly || c.readOnly)}
      enabled={!c.enabledBind || formFlowReadPath(value,c.enabledBind) === true} error={error} missing={missing.has(c)}
      summary={c.kind === 'review' || c.kind === 'static'
        ? summaryText(c,value,t) || t(c.summary?.emptyLabel || model?.summary?.emptyLabel || 'not.set') : undefined}
      header={header} update={update} action={action} touch={touch} render={renderers?.[c.kind]}/>;
  }
  if (!model) return null;
  const save = model.save;
  const reviewing = summary && index === pages.length;
  const summaryTitle = t(model.summary?.title || 'form.summary.title');
  const subtitle = reviewing ? model.summary?.subtitle : selected?.subtitle || model.subtitle;
  const showSave = !!save && index === count-1;
  const incomplete = selected ? blocked : !valid;
  const counter = (index + 1) + ' / ' + count;
  const progress = !!count && (count > 1 || save) && <div className="form-flow__progress" data-guide-field="form-progress" aria-label={counter}>
    {save && showSave ? <button type="button" className={'form-flow__save' + (saving ? ' is-saving' : '') + (!valid ? ' is-missing' : '')}
      data-guide-field="form-save" disabled={busy || saving || disabled || readOnly || save.disabled || !valid}
      aria-label={t(save.ariaLabel || save.label || 'save')}
      onClick={event => props.onSave?.({value, stepId,stepIndex:index,sourceEvent:event.nativeEvent})}>
      {saving && <span className="form-flow__save-ring"><Indicator kind="action-ring" shape="button" state="loading"/></span>}
      <Icon name={save.icon || 'check'}/><span>{t(save.label || 'save')}</span>
    </button> : <span className={'form-flow__counter' + (incomplete ? ' is-missing' : '')}>{counter}</span>}
    <div className={'form-flow__progress-track' + (incomplete ? ' is-missing' : '')}><span style={{width:((index+1)/count*100) + '%'}}/></div>
  </div>;
  return <div data-ui="app-form-flow">
    <section className={'form-flow form-flow--' + (model.layout ?? 'default') + ' form-flow--tone-' + (model.tone ?? 'default')
      + (model.allowMenuOverflow ? ' form-flow--menu-overflow' : '') + (busy ? ' is-loading' : '')} aria-busy={busy}>
      {(model.header !== false || progress) && <header className="form-flow__header" inert={busy}>
        {model.header !== false && <div className="form-flow__title-block">
          {selected && <span className="form-flow__kicker">{t(model.title)}</span>}
          <h2>{reviewing ? summaryTitle : t(selected?.title || model.title)}</h2>
          {subtitle && <p>{t(subtitle)}</p>}
        </div>}
        {progress}
      </header>}
      {busy && <article className="form-flow__loading" role="status"><Indicator kind="load-ring" state="loading"/>{t(model.loadingLabel || 'loading')}</article>}
      {!count && !busy && <article className="form-flow__empty"><Icon name="dynamic_form"/><h3>{t('form.empty.description')}</h3></article>}
      {!!count && (ready || phase > 0) && <div className={'form-flow__stage' + (grouped ? ' form-flow__stage--grouped' : '')} inert={busy} aria-hidden={busy}
        onTouchStart={e => {
          start.current = undefined;
          const control = (e.target as Element).closest('input, textarea, select, [role="dialog"], [data-ui="app-image-carousel"]');
          if (grouped || e.touches.length !== 1 || (control && e.currentTarget.contains(control))) return;
          start.current = {x:e.touches[0].clientX,y:e.touches[0].clientY};
        }}
        onTouchCancel={() => { start.current = undefined; }}
        onTouchEnd={e => {
          if (!start.current || grouped) return;
          const dx = start.current.x - e.changedTouches[0].clientX;
          const dy = start.current.y - e.changedTouches[0].clientY;
          if (Math.abs(dx) > Math.max(45, Math.abs(dy))) navigate(index + Math.sign(dx));
          start.current = undefined;
        }}>
        <div className="form-flow__body"><div className="form-flow__track">
          {pages.map((step,i) => (grouped || i === index) && <section key={step.id} data-step-id={step.id}
            aria-label={t(step.title)} className={'form-flow__slide is-active' + (step.chrome === 'none' ? ' form-flow__slide--plain' : '') +
              (step.presentation === 'media' ? ' form-flow__slide--media' : '')}>
            <div className="form-flow__slide-inner">
              {(grouped || step.headerControl) && <div className="form-flow__group-header">
                {step.chrome !== 'none' && <><Icon name={step.icon}/><h3>{t(step.title)}</h3></>}{step.headerControl && field(step.headerControl,true)}
              </div>}
              {step.header && <div className={'form-flow__step-header' + (step.header.imageCard ? ' form-flow__step-header--card form-flow__step-header--image-card'
                : step.header.infoCard ? ' form-flow__step-header--card form-flow__step-header--info-card' : '')}>
                {step.header.imageCard ? <ImageCard card={step.header.imageCard}/> : step.header.infoCard ?
                  <InfoCard card={step.header.infoCard}/> : <>
                    {step.header.imageUrl && <LazyBgImage className="form-flow__step-image" src={step.header.imageUrl}/>}
                    <Icon name={step.header.icon}/><h3>{t(step.header.title || step.title)}</h3>
                    {step.header.subtitle && <p>{t(step.header.subtitle)}</p>}</>}
              </div>}
              <div className={'form-flow__controls' + (step.wrapControlsOnMobile ? ' form-flow__controls--mobile-wrap' : '')}>
                {step.controls.map(c => field(c))}
              </div>
            </div>
          </section>)}
          {reviewing && <section className={'form-flow__slide is-active form-flow__slide--summary' + (!valid ? ' is-missing' : '')} aria-label={summaryTitle}>
            <div className="form-flow__slide-inner">
              <div className="form-flow__summary-head"><Icon name={model.summary?.icon || 'fact_check'}/>
                <div><h3>{summaryTitle}</h3>{subtitle && <p>{t(subtitle)}</p>}</div>
              </div>
              <div className="form-flow__summary-panels">{pages.map(step => {
                const controls = step.controls.filter(c => !c.summary?.hidden && c.kind !== 'section');
                const empty = t(model.summary?.emptyLabel || 'not.set');
                return <article key={step.id} className={'form-flow__summary-panel' + (step.controls.some(c => missing.has(c)) ? ' is-missing' : '')}>
                  <header><Icon name={step.icon}/><h4>{t(step.title)}</h4></header>
                  {controls.length ? <dl>{controls.map(c => {
                    const text = summaryText(c,value,t);
                    return text || model.summary?.includeEmpty !== false ? <div key={c.id} className={text ? undefined : 'is-empty'}>
                      <dt><span>{t(c.summary?.label || c.label || c.id)}</span>{c.required && <small>{t('required')}</small>}</dt>
                      <dd>{text || (c.summary?.emptyLabel ? t(c.summary.emptyLabel) : empty)}</dd>
                    </div> : null;
                  })}</dl> : <p className="form-flow__summary-empty">{empty}</p>}
                </article>;
              })}</div>
            </div>
          </section>}
        </div></div>
      </div>}
      {count > 1 && <footer className="form-flow__footer" inert={busy}>
        <button type="button" className="form-flow__nav form-flow__nav--prev" aria-label={t('form.step.previous.aria')}
          disabled={busy || disabled || index <= 0} onClick={() => navigate(index-1)}><Icon name="chevron_left"/></button>
        <div className="form-flow__dots" aria-label={t('form.steps.aria')}>
          {Array.from({length:count}, (_,i) => {
            const step = pages[i];
            const required = step ? step.controls.some(c => missing.has(c)) : !valid;
            return <button type="button" key={step?.id ?? 'summary'} aria-current={i === index ? 'step' : undefined}
              aria-label={step ? t(step.title) : summaryTitle} disabled={busy || disabled || (blocked && i > index)}
              className={(i === index ? 'is-active ' : '') + (required ? 'is-missing' : '')} onClick={() => navigate(i)}/>;
          })}
        </div>
        <button type="button" className="form-flow__nav form-flow__nav--next" data-guide-field="form-navigation"
          disabled={busy || disabled || index >= count - 1 || blocked} aria-label={t(blocked ? 'form.step.required.description' : 'next.step')}
          onClick={() => navigate(index+1)}><Icon name="chevron_right"/></button>
      </footer>}
    </section>
  </div>;
}
