import { lazy, Suspense, useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AppMenu, appMenuCounterValue } from './menu';
import { Icon, useI18n, useModalPolling } from './ui';
import { OverlayScope, useOverlay } from './overlay';
import type { PopupModel, PopupControl } from '@shared/components/popup/popup.types';

export type * from '@shared/components/popup/popup.types';
const DateControl = lazy(() => import('./date').then(module => ({default: module.DateInput})));

interface PopupProps extends Pick<PopupModel, 'onClose' | 'onMenuSelect' | 'onDateInputChange' | 'onAction'> {
  model?: PopupModel | null;
  active?: boolean;
  zIndex?: number;
  history?: boolean;
  guideContext?: string;
  children?: ReactNode;
}

export function Popup({model: input, children, active: enabled = true, zIndex, history = true, guideContext, ...events}: PopupProps) {
  const m = input ?? {};
  const t = useI18n();
  const close = (e: Event) => {
    m.onClose?.(e);
    events.onClose?.(e);
  };
  const {layer,scope} = useOverlay(enabled, e => {
    if (m.showClose !== false || m.closeOnBackdrop !== false) close(e);
  }, zIndex, history);
  const {active} = scope;
  useModalPolling(active && m.backdrop !== false);
  const anchor = typeof window === 'undefined' ? undefined : m.anchorRect;
  useEffect(() => {
    if (!active || !anchor) return;
    window.addEventListener('resize', close);
    return () => window.removeEventListener('resize', close);
  }, [active, anchor, m.onClose, events.onClose]);
  const width = anchor && Math.min(anchor.width, innerWidth);
  const bottom = anchor && Math.max(8, innerHeight - anchor.top + 8);
  const full = m.size === 'fullscreen';
  const display = (text?: string | null, translate = true) => text && (translate ? t(text) : text);
  const closeButton = m.showClose !== false && <button className={'ui-popup__close' + (m.showHeader === false ? ' ui-popup__close--floating' : '')}
    type="button" aria-label={t(m.closeAriaLabel || 'close')} data-guide-control="close" onClick={event => close(event.nativeEvent)}><Icon name="close"/></button>;
  function render(control: PopupControl) {
    if ('kind' in control) {
      return <div key={control.id} className={'ui-popup__control' + (control.kind === 'date-input' ? ' ui-popup__date-input' : '')} data-guide-field={control.guideFieldId} data-guide-control={control.id}>
        {control.kind === 'menu' ? <AppMenu {...control} kind={control.menuKind ?? 'select'} onItemSelect={itemSelect => {
          const event = {control, itemSelect};
          m.onMenuSelect?.(event);
          events.onMenuSelect?.(event);
        }}/> : <Suspense fallback={null}><DateControl model={control.model} value={control.value} onChange={value => {
          const event = {control, value};
          m.onDateInputChange?.(event);
          events.onDateInputChange?.(event);
        }}/></Suspense>}
      </div>;
    }
    const counter = String(appMenuCounterValue(control.counter) ?? '').trim();
    return <button type="button" key={control.id} className={'ui-popup__action ui-popup__action--' + (control.palette ?? 'default')
      + (control.variant === 'badge' ? ' ui-popup__action--badge' : '') + (control.active ? ' ui-popup__action--active' : '')
      + (control.iconSize === 'large' ? ' ui-popup__action--large-icon' : '') + (!control.label ? ' ui-popup__action--icon-only' : '')
      + (control.compactOnMobile ? ' ui-popup__action--compact-mobile' : '')}
      data-guide-field={control.guideFieldId} data-guide-control={control.id} data-guide-activate-on-step={control.guideActivateOnStep}
      data-guide-active={control.active} aria-pressed={control.active} aria-label={t(control.ariaLabel || control.label || control.id)} disabled={control.disabled}
      onClick={e => {
        const event = {action:control, sourceEvent:e.nativeEvent};
        m.onAction?.(event);
        events.onAction?.(event);
      }}>
      <Icon name={control.icon} className={control.mirrorIcon ? 'ui-popup__icon--mirrored' : ''}/>
      {control.label && <span className="ui-popup__action-label">{t(control.label)}</span>}
      {counter && counter !== '0' && <span className="ui-popup__action-counter">{counter}</span>}
    </button>;
  }
  const header = m.showHeader !== false && (closeButton || m.headerBadge || m.headerControls?.length ||
    m.headerActions?.length || m.title || m.subtitle || m.secondarySubtitle || m.headerLabel || m.headerTitleBadge);
  const content = <OverlayScope.Provider value={scope}><div data-ui="app-popup">
    <div data-guide-surface={active ? guideContext : undefined} style={{display:active ? undefined : 'none', zIndex:layer}}
      className={active ? 'ui-popup' + (m.backdrop === false ? ' ui-popup--nonmodal' : '')
        + (anchor ? ' ui-popup--anchored' : '') + (m.hideFloatingControls ? ' ui-popup--hides-floating-controls' : '')
        + (full ? ' ui-popup--fullscreen' : m.height === 'full' ? ' ui-popup--height-full' : ' ui-popup--auto-height')
        + (m.mobilePresentation === 'compact' ? ' ui-popup--mobile-compact' : '') : undefined}>
      {m.backdrop !== false && <button type="button" aria-label={t('dismiss')} tabIndex={-1}
        className={'ui-popup__backdrop ui-popup__backdrop--' + (m.backdropTone ?? 'default')}
        style={{width:'100%',height:'100%',padding:0,border:0,borderRadius:0,opacity:1}}
        disabled={m.closeOnBackdrop === false} onClick={e => close(e.nativeEvent)}/>}
      <section role="dialog" aria-modal={m.backdrop !== false} aria-label={t(m.ariaLabel || m.title || 'Popup')}
        onClick={e => e.stopPropagation()} onPointerDown={e => { if (m.backdrop === false) e.stopPropagation(); }}
        style={anchor ? {position:'fixed', width, bottom, maxHeight: Math.max(80, innerHeight - bottom! - 8),
          left:Math.max(0, Math.min(anchor.left + anchor.width - width!, innerWidth - width!))} : undefined}
        className={`ui-popup__panel ui-popup__panel--${m.size ?? 'default'} ui-popup__panel--height-${m.height ?? 'auto'}`
          + (m.bodyLayout === 'overflow' ? ' ui-popup__panel--overflow-visible' : '')}>
        {header ? <header data-guide-field={guideContext && 'overview'}
          className={`ui-popup__header ui-popup__header--${m.headerTone ?? 'default'} ui-popup__header--layout-${m.headerLayout ?? 'default'} ui-popup__header--palette-${m.headerPalette ?? 'default'} ui-popup__header--title-${m.headerTitleTone ?? 'palette'}`}>
          <div className="ui-popup__title">
            {m.headerLabel && <span className="ui-popup__label"><Icon name={m.headerLabelIcon}/>{display(m.headerLabel, m.translateHeaderLabel)}</span>}
            <span className="ui-popup__title-line">
              {m.title && <h2>{display(m.title, m.translateTitle)}</h2>}
              {m.headerTitleBadge && <span className="ui-popup__badge ui-popup__badge--title" data-tone={m.headerTitleBadgeTone}>{display(m.headerTitleBadge, m.translateHeaderTitleBadge)}</span>}
            </span>
            {m.subtitle && <p className="ui-popup__subtitle">{display(m.subtitle, m.translateSubtitle)}</p>}
            {m.secondarySubtitle && <p className="ui-popup__subtitle ui-popup__subtitle--secondary">{display(m.secondarySubtitle, m.translateSecondarySubtitle)}</p>}
          </div>
          {!!m.headerControls?.length && <div className="ui-popup__header-controls">{m.headerControls.map(render)}</div>}
          <div className="ui-popup__header-actions">
            {m.headerBadge && <span className="ui-popup__badge" data-tone={m.headerBadgeTone}>{display(m.headerBadge, m.translateHeaderBadge)}</span>}
            {m.headerActions?.map(render)}{closeButton}
          </div>
        </header> : closeButton}
        {!!m.toolbarControls?.length && <div className={'ui-popup__toolbar ui-popup__toolbar--mobile-' + (m.toolbarMobileAlign ?? 'start')}>
          {['start','end'].map(align => <div key={align} className={'ui-popup__toolbar-group ui-popup__toolbar-group--' + align}>
            {m.toolbarControls?.filter(item => (item.align ?? 'start') === align).map(render)}
          </div>)}
        </div>}
        {m.errorMessage && <p role="alert" className="ui-popup__error">{t(m.errorMessage)}</p>}
        <div className={'ui-popup__body ui-popup__body--' + (m.bodyLayout ?? 'default')}>{children}</div>
      </section>
    </div>
  </div></OverlayScope.Provider>;
  return m.backdrop === false && typeof document !== 'undefined' ? createPortal(content, document.body) : content;
}
