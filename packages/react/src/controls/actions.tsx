import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { AppMenu, AppMenuTrigger, type AppMenuProps, type AppMenuDragPosition, type AppMenuDragEvent } from './menu';
import { Icon, useI18n, useMobileViewport } from './ui';
import type { UiAccordionModel, UiAccordionItem, UiAccordionToggleEvent, UiAccordionSelectionToggleEvent } from '@shared/components/accordion/accordion.types';

export type * from '@shared/components/accordion/accordion.types';

export function Accordion({model, renderItem, onItemToggle, onItemSelectionToggle}: {
  model?: UiAccordionModel | null;
  renderItem?: (item: UiAccordionItem) => ReactNode;
  onItemToggle?: (event: UiAccordionToggleEvent) => void;
  onItemSelectionToggle?: (event: UiAccordionSelectionToggleEvent) => void;
}) {
  const t = useI18n();
  const region = useId();
  if (!model?.items.length) return <div className="ui-accordion__empty">
    <strong>{model?.emptyTitle || t('accordion.empty.description')}</strong>{model?.emptyDescription}
  </div>;
  return <div data-ui="app-accordion"><div className="ui-accordion">{model.items.map(item => {
    const {id, open, selected, title, actionMenu} = item;
    return <article key={id} className={'ui-accordion__item' + (open ? ' is-open' : '') + (selected ? ' is-selected' : '')}
      data-palette={item.palette ?? 'default'} data-label-size={model.labelSize ?? 'default'}>
      <header className="ui-accordion__header">
        <button type="button" className="ui-accordion__toggle" data-guide-field={item.guideFieldId} data-guide-active={open}
          data-guide-activate-on-step={item.guideActivateOnStep} aria-expanded={!!open} disabled={item.disabled}
          aria-controls={open ? region + id : undefined}
          onClick={event => onItemToggle?.({id, item, open: !open, sourceEvent: event.nativeEvent})}
          style={{display:'flex', alignItems:'center',flex:'1 1 0',minWidth:0,gap:'inherit',font:'inherit',
            textAlign:'start',padding:0,border:0,background:'transparent',cursor:'inherit'}}>
          {item.icon && <span className="ui-accordion__icon"><Icon name={item.icon}/></span>}
          <span className="ui-accordion__copy"><strong>{title}</strong>{item.subtitle && <small>{item.subtitle}</small>}</span>
          {!!item.badges?.length && <span className="ui-accordion__badges">
            {item.badges.filter(badge => String(badge.label).trim()).map((badge, index) =>
              <span className="ui-accordion__badge" key={badge.id ?? index} title={badge.title ?? undefined}
                data-palette={badge.palette} aria-label={badge.ariaLabel ?? undefined}><Icon name={badge.icon}/>{badge.label}</span>)}
          </span>}
          <span className="ui-accordion__caret-btn"><Icon name="expand_more" className="ui-accordion__arrow"/></span>
        </button>
        {item.selectable && <button type="button" className={'ui-accordion__select' + (selected ? ' is-selected' : '')}
          disabled={item.disabled} aria-pressed={!!selected}
          aria-label={t(item.selectionAriaLabel || (selected ? 'accordion.selection.clear.aria' : 'accordion.selection.set.aria')).replace('{title}', title)}
          onClick={e => {
            e.stopPropagation();
            onItemSelectionToggle?.({id, item, selected: !selected, sourceEvent: e.nativeEvent});
          }}>{selected ? <Icon name="check"/> : <span className="ui-accordion__select-glyph"/>}</button>}
        {actionMenu && <div className="ui-accordion__model-actions">
          <AppMenuTrigger {...actionMenu} guideField={actionMenu.guideControlId} disabled={item.disabled}/>
        </div>}
      </header>
      {open && <section className="ui-accordion__body" id={region + id}>{renderItem?.(item)}</section>}
    </article>;
  })}</div></div>;
}

export function CopyLink({value, label = 'affiliate.personal.link', copyLabel = 'affiliate.copy', disabled}: {
  value: string; label?: string; copyLabel?: string; disabled?: boolean;
}) {
  const t = useI18n();
  const [status, setStatus] = useState<'ready' | 'copied' | 'failed'>('ready');
  const current = useRef(0);
  useEffect(() => {
    setStatus('ready');
    return () => { current.current++; };
  }, [value, disabled]);
  async function copy() {
    const request = ++current.current;
    setStatus('ready');
    try {
      await navigator.clipboard.writeText(value);
      if (request === current.current) setStatus('copied');
    } catch {
      if (request === current.current) setStatus('failed');
    }
  }
  return <div data-ui="app-copy-link" style={{display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', gap: '.42rem'}}>
    <input readOnly aria-label={t(label)} value={value}/>
    <AppMenu items={[{id: 'copy', layout: 'icon', icon: status === 'copied' ? 'done' : 'content_copy',
      ariaLabel: copyLabel, palette: status === 'copied' ? 'green' : 'blue', disabled: disabled || !value}]} onItemSelect={copy}/>
    {status === 'failed' && <span role="alert">{t('invite.external.copy.failed')}</span>}
  </div>;
}

export function FloatingLauncher({trigger, position = {x: 0, y: 0}, layer = 24060, onPositionChange, onDismissed, onItemSelect}: {
  trigger: AppMenuTrigger;
  position?: AppMenuDragPosition;
  layer?: number;
  onPositionChange?: (position: AppMenuDragPosition) => void;
  onDismissed?: () => void;
  onItemSelect?: AppMenuProps['onItemSelect'];
}) {
  const host = useRef<HTMLDivElement>(null);
  const target = useRef<HTMLDivElement>(null);
  const mobile = useMobileViewport();
  const [lift, setLift] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [hit, setHit] = useState(false);
  const anchored = useRef(false);
  useEffect(() => {
    if (dragging || typeof window.requestAnimationFrame !== 'function') return;
    let frame = 0;
    function measure() {
      frame = 0;
      const element = host.current;
      const menu = element?.firstElementChild;
      if (!element || !menu || getComputedStyle(menu).visibility === 'hidden') return;
      const rect = menu.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const frozen = mobile && !!document.querySelector('.explanation-guide-overlay,.activities-rate-profile-stack.is-resizing');
      const rail = mobile && !frozen && element.closest<HTMLElement>('.floating-launcher-rail:not(.is-embedded)');
      const rates = rail && document.querySelector<HTMLElement>('app-activities-popup .smart-list__surface--retained-fullscreen');
      const home = rail && !rates && !document.querySelector('.ui-popup') &&
        document.querySelector<HTMLElement>('.home-smart-list .smart-list__fullscreen-card--active');
      if (!frozen) anchored.current = !!(rates || home);
      const base = rect.top + lift;
      let top = frozen ? rect.top : base;
      if (rail && (rates || home)) {
        const bottom = home ? home.parentElement!.getBoundingClientRect().top + home.offsetTop + home.offsetHeight :
          (rates as HTMLElement).getBoundingClientRect().bottom;
        top -= rail.getBoundingClientRect().bottom - bottom +
          (rates && rates.closest('.activities-popup-rates-fullscreen') ? 96 : 56);
      }
      const controls = '.document-viewer-actions,.rate__commit,.form-flow__save,.form-flow__group-header-menu,' +
        '.form-flow__table-actions,.shared-card-profile-view-btn';
      const launcher = '[data-ui="app-floating-launcher"]';
      const selector = launcher + ' > [data-ui="app-menu"]' +
        (mobile && !frozen && !anchored.current ? ',' + controls : '');
      const boxes:DOMRect[] = [];
      const gap = 8;
      let maximum = window.innerHeight - rect.height - gap;
      for (const node of document.querySelectorAll<HTMLElement>(selector)) {
        if (element.contains(node) || node.closest('[inert],[hidden],.is-occluded,.smart-list__fullscreen-card:not(.smart-list__fullscreen-card--active)')) continue;
        const peer = node.closest(launcher);
        if (peer && !(element.compareDocumentPosition(peer) & Node.DOCUMENT_POSITION_FOLLOWING)) continue;
        const box = node.getBoundingClientRect();
        if (!box.width || !box.height || box.bottom <= 0 || box.top >= innerHeight ||
            rect.right + gap <= box.left || rect.left - gap >= box.right || getComputedStyle(node).visibility === 'hidden') continue;
        const activeCard = node.matches('.shared-card-profile-view-btn') && node.closest('.smart-list__fullscreen-card--active');
        if (!peer && typeof document.elementsFromPoint === 'function') {
          const surface = activeCard || node;
          const bounds = surface.getBoundingClientRect();
          const x = Math.max(0, Math.min(innerWidth-1,(bounds.left+bounds.right)/2));
          const y = Math.max(0, Math.min(innerHeight-1,(bounds.top+bounds.bottom)/2));
          const front = document.elementsFromPoint(x,y).find(item => !item.closest(launcher));
          if (!front || !surface.contains(front)) continue;
        }
        boxes.push(box);
        if (activeCard && !position.x) maximum = Math.min(maximum,box.top-gap-rect.height);
      }
      const start = Math.max(gap,Math.min(top,maximum));
      const collides = (box:DOMRect) => top + rect.height + gap > box.top && top - gap < box.bottom;
      top = start;
      for (const box of boxes.sort((a,b) => b.top-a.top)) {
        if (collides(box)) top = box.top-gap-rect.height;
      }
      // A launcher near the upper edge may only have room below the obstacle.
      if (top < gap) {
        top = start;
        for (const box of boxes.sort((a,b) => a.bottom-b.bottom)) {
          if (collides(box)) top = box.bottom+gap;
        }
        if (top > maximum) top = start;
      }
      if (Math.abs(base-top-lift) > 0.5) setLift(base-top);
    }
    const schedule = () => { if (!frame) frame = requestAnimationFrame(measure); };
    const observer = new MutationObserver(records => {
      if (records.some(record => !host.current?.contains(record.target))) schedule();
    });
    observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['class','inert','hidden','style']});
    schedule();
    document.addEventListener('scroll', schedule, true);
    document.addEventListener('transitionend', schedule, true);
    window.addEventListener('resize', schedule);
    return () => {
      observer.disconnect();
      if (frame) cancelAnimationFrame(frame);
      document.removeEventListener('scroll', schedule, true);
      document.removeEventListener('transitionend', schedule, true);
      window.removeEventListener('resize', schedule);
    };
  }, [mobile, position.x, position.y, dragging, lift]);
  function drag(event: AppMenuDragEvent) {
    const rect = target.current?.getBoundingClientRect();
    const over = !!rect && Math.hypot(event.centerX - rect.left - rect.width / 2,
      event.centerY - rect.top - rect.height / 2) <= Math.max(rect.width, rect.height) / 2 + 10;
    setHit(over);
    setDragging(event.phase === 'start' || event.phase === 'move');
    if (event.phase === 'end' && over) {
      onPositionChange?.({x: 0, y: 0});
      onDismissed?.();
    } else if (event.phase === 'end' && event.moved && lift && !anchored.current) {
      // Preserve the drop location after leaving an obstacle that lifted the menu.
      setLift(0);
      onPositionChange?.(event.position);
    }
  }
  return <div data-ui="app-floating-launcher" ref={host}>
    <AppMenu kind="fab" trigger={trigger} dragPosition={{...position, y: position.y - lift}}
      onDragPositionChange={({x, y}) => onPositionChange?.({x, y: y + lift})} onDragStateChange={drag} onItemSelect={onItemSelect}/>
    {dragging && <div ref={target} className={'floating-launcher-dismiss-target' + (hit ? ' is-over' : '')}
      style={{zIndex: layer}} aria-hidden><Icon name="close"/></div>}
  </div>;
}
