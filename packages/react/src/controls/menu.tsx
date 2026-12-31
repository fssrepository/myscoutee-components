import { createContext, useContext, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ratingAverage, shiftRatingCriteria, type RatingSnapshot } from '@shared/foundation/utils/rating';
import type { AppMenuDispatchConfig, AppMenuDragEvent, AppMenuDragPosition, AppMenuItem, AppMenuItemSelectEvent,
  AppMenuRateConfig, AppMenuTrigger as Trigger } from '@shared/components/menu/menu.types';
import { appMenuCounterConfig, appMenuGuideItemIds, appMenuItemSelectedByValue, appMenuModelSummary, appMenuResolveLiveValue as live,
  appMenuTriggerIcon, appMenuTriggerTrailingIcon, appMenuValuesEqual, appMenuVisibleCounterLabel as count,
  appMenuAlertCounter, visitAppMenuItems } from '@shared/components/menu/menu-summary';
import { APP_MENU_MARGIN_PX, appMenuPanelBounds, appMenuAlignment, appMenuListHeight, appMenuListWidth, appMenuMobileLayout, appMenuOpensUp, appMenuViewport } from '@shared/components/menu/menu-layout';
import { useOverlay } from './overlay';
import { Popup } from './popup';
import type { PopupModel } from '@shared/components/popup/popup.types';
import { Icon, Indicator, useI18n, useMobileViewport } from './ui';

export type * from '@shared/components/menu/menu.types';
export * from '@shared/components/menu/menu-summary';
export * from '@shared/components/menu/menu-option-groups';

type Item = AppMenuItem;
type Selection = AppMenuItemSelectEvent;
type Select = (event: Selection) => void;

export interface AppMenuProps extends Partial<AppMenuDispatchConfig> {
  disabled?: boolean;
  onItemSelect?: Select;
  guideField?: string;
  onOpenChange?: (open: boolean) => void;
  controlValue?: unknown;
  onChange?: (value: unknown) => void;
  className?: string;
  dragPosition?: AppMenuDragPosition;
  onDragPositionChange?: (position: AppMenuDragPosition) => void;
  onDragStateChange?: (event: AppMenuDragEvent) => void;
}

const Outlet = createContext<Select | undefined>(undefined);

export function AppMenuOutlet({children, onItemSelect}: {children?: ReactNode; onItemSelect?: Select}) {
  return <Outlet.Provider value={onItemSelect}>{children}</Outlet.Provider>;
}

export type AppMenuTrigger = Trigger;
export function AppMenuTrigger({menu, ...props}: AppMenuProps & {menu?: Partial<AppMenuDispatchConfig>}) {
  return <AppMenu kind="select" {...menu} {...props}/>;
}

function MenuImage({src, alt, fallback}: {src?: string | null; alt?: string | null; fallback?: string | null}) {
  const [failed, setFailed] = useState('');
  return src && failed !== src ? <img src={src} alt={alt ?? ''} onError={() => setFailed(src)}/> :
    <span data-app-menu-image-fallback="">{fallback || Array.from(alt ?? '')[0]?.toLocaleUpperCase()}</span>;
}

function highlightedLabel(text:string, filter:string) {
  if (!filter) return text;
  const lower = text.toLocaleLowerCase();
  const parts:ReactNode[] = [];
  let start = 0;
  for (let index = lower.indexOf(filter); index >= 0; index = lower.indexOf(filter,start)) {
    if (index > start) parts.push(text.slice(start,index));
    start = index + filter.length;
    parts.push(<strong key={index}>{text.slice(index,start)}</strong>);
  }
  parts.push(text.slice(start));
  return parts;
}

function Counter({source,className,fromValue}: {
  source:Parameters<typeof count>[0]; className:string; fromValue?:boolean
}) {
  const config = appMenuCounterConfig(source);
  const value = live(config?.value);
  const dynamic = fromValue || typeof config?.value === 'function';
  const previous = useRef(value);
  const [pulsing,setPulsing] = useState(false);
  useEffect(() => {
    const changed = value !== previous.current;
    previous.current = value;
    if (!changed || !dynamic) {
      setPulsing(false);
      return;
    }
    setPulsing(true);
    const timer = setTimeout(() => setPulsing(false),1600);
    return () => clearTimeout(timer);
  },[value,dynamic]);
  const label = count({value,max:config?.max});
  return label ? <span className={'app-menu__counter ' + className + (pulsing ? ' app-menu__counter--pulse' : '')}>{label}</span> : null;
}

function useDrag({dragPosition, onDragPositionChange, onDragStateChange}: AppMenuProps) {
  const dispose = useRef<() => void>(() => {});
  const suppressed = useRef(false);
  useEffect(() => () => dispose.current(), []);
  function start(e: React.PointerEvent<HTMLButtonElement>) {
    if (!dragPosition || e.button !== 0 || e.isPrimary === false) return;
    dispose.current();
    const button = e.currentTarget;
    const rect = button.getBoundingClientRect();
    const {clientX: x, clientY: y, pointerId, nativeEvent} = e;
    let active = false;
    let moved = false;
    suppressed.current = false;
    function report(event: PointerEvent, phase: AppMenuDragEvent['phase']) {
      const dx = Math.max(-rect.left, Math.min(window.innerWidth - rect.right, event.clientX - x));
      const dy = Math.max(-rect.top, Math.min(window.innerHeight - rect.bottom, event.clientY - y));
      const position = {x: dragPosition!.x + dx, y: dragPosition!.y + dy};
      if (phase === 'move') {
        moved ||= !!(dx || dy);
        onDragPositionChange?.(position);
      }
      onDragStateChange?.({phase, position, clientX: event.clientX, clientY: event.clientY,
        centerX: rect.left + rect.width / 2 + dx, centerY: rect.top + rect.height / 2 + dy,
        pointerId, pointerType: event.pointerType, moved, sourceEvent: event});
    }
    const timer = setTimeout(() => {
      active = suppressed.current = true;
      button.setPointerCapture?.(pointerId);
      report(nativeEvent, 'start');
    }, 350);
    const move = (event: PointerEvent) => {
      if (pointerId !== event.pointerId) return;
      if (active) report(event, 'move');
      else if (Math.hypot(event.clientX - x, event.clientY - y) > 6) {
        suppressed.current = true;
        dispose.current();
      }
    };
    const stop = (event: PointerEvent) => {
      if (pointerId !== event.pointerId) return;
      dispose.current();
      if (active) report(event, event.type === 'pointerup' ? 'end' : 'cancel');
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
    dispose.current = () => {
      clearTimeout(timer);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
    };
  }
  return {start, suppressed};
}

const palette = (name?: string) => ' app-menu__palette--' + (name ?? 'default');
const actionItems = (items:readonly Item[] | null | undefined, model:AppMenuProps['model']) =>
  items?.length ? items : model?.groups?.flatMap(group => group.items ?? []) ?? [];
const safeLink = (item:Item) => {
  const href = live(item.href);
  return href && /^(?:https?:\/\/|mailto:|tel:|\/|#)/i.test(href) ? href : undefined;
};
const nested = (item: Item) => !!(item.items?.length || item.model?.groups?.length);

interface Preview {
  owner: HTMLButtonElement;
  layer: number;
  path: string[];
  tab: string;
}

function guidePath(id:string, items:readonly Item[], model:AppMenuProps['model'], path:string[] = [], tab = ''):
  Pick<Preview,'path'|'tab'> | undefined {
  for (const item of items) {
    if ((item.guideId ?? item.id) === id) return {path,tab};
    if (!nested(item) || live(item.disabled)) continue;
    const match = guidePath(id, item.items ?? [], item.model, [...path,item.id]);
    if (match) return match;
  }
  for (const group of model?.groups ?? []) {
    const match = guidePath(id, group.items ?? [], null, path, group.id);
    if (match) return match;
  }
}

export function AppMenu(props: AppMenuProps) {
  const {kind = 'inline', trigger = null, model, items = [], disabled, controlValue,
    panelMode = 'auto', panelAlign = 'auto', closeOnSelect = true} = props;
  const t = useI18n();
  const outlet = useContext(Outlet);
  const notify = props.onItemSelect ?? outlet;
  const drag = useDrag(props);
  const mobile = useMobileViewport();
  const sheet = appMenuMobileLayout(panelMode, mobile);
  const inline = kind === 'inline';
  const [expanded, setOpen] = useState(false);
  const [trail, setPath] = useState<string[]>([]);
  const [selectedTab, setTab] = useState('');
  const [search, setQuery] = useState('');
  // The tour temporarily reveals a branch without dispatching a selection or
  // changing a user's open menu, search, selected tab, focus or Back history.
  const [preview,setPreview] = useState<Preview>();
  const open = expanded || !!preview;
  const path = preview?.path ?? trail;
  const tab = preview?.tab ?? selectedTab;
  const query = preview ? '' : search;
  const panel = useRef<HTMLDivElement>(null);
  const anchor = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const selected = (item: Item) => !!(live(item.active) || live(item.checked) ||
    (controlValue !== undefined && appMenuItemSelectedByValue(item, controlValue, model?.valueKey)));
  let branch: Item | undefined;
  let options = items;
  let current = model;
  for (const id of path) {
    branch = options.find(item => item.id === id) ?? current?.groups?.flatMap(group => group.items ?? []).find(item => item.id === id);
    if (!branch) break;
    current = branch.model;
    options = branch.items ?? [];
  }
  const layout = current?.layout ?? (branch ? 'list' : props.layout ?? (inline ? 'row' : 'list'));
  const tabs = layout === 'tabs';
  const rootLayout = model?.layout ?? props.layout ?? (inline ? 'row' : 'list');
  const rowItems = actionItems(items, model);
  const rootRow = inline && rootLayout === 'row';
  const shouldShow = (inline && !rootRow) || open;
  const title = live(branch?.label) || live(props.title) || (sheet ? live(branch?.ariaLabel ?? trigger?.ariaLabel) : '');
  const mobileClose = mobile && open && sheet && !options.some(item => item.kind === 'rate') &&
    (!!title || !!branch || tabs || !closeOnSelect || options.some(item => item.closeOnSelect === false || item.kind === 'toggle'));
  const summary = appMenuModelSummary(model, controlValue === undefined ? null : {value: controlValue});
  const triggerLayout = trigger?.layout ?? (kind === 'fab' ? 'icon' : kind === 'select' ? 'pill' : 'default');
  const placeholder = kind === 'select' && triggerLayout !== 'icon' && !trigger?.hideLabel ? 'select.option' : '';
  const explicit = live(trigger?.label)?.trim() || (model?.summary ? summary.label : '');
  const label = explicit || placeholder;
  const triggerCounter = trigger?.counter ?? summary.counter ?? appMenuAlertCounter(items, model);
  const sizeLimit = current?.maxSelected ?? 0;
  let selectedCount = 0;
  if (sizeLimit > 0) visitAppMenuItems({items: options, model: current}, option => { if (selected(option)) selectedCount++; });
  const valueKey = current?.valueKey ?? model?.valueKey;
  // Empty form fields can start at ''. It counts only if it represents an option.
  const blankSelection = controlValue === '' && !actionItems(options, current).some(option =>
    (option.kind === 'checkbox' || option.kind === 'toggle') && appMenuItemSelectedByValue(option, controlValue, valueKey));
  function changePath(ids: string[]) {
    setPath(ids);
    setTab('');
    setQuery('');
  }
  function toggle(next: boolean) {
    if (next === open) return;
    setOpen(next);
    if (!next) props.onClose?.();
    props.onOpenChange?.(next);
    let initial: string[] = [];
    if (next && kind === 'select' && rootLayout !== 'tabs') {
      const find = (list: readonly Item[], trail: string[]): boolean => list.some(item => {
        if (nested(item)) return find(actionItems(item.items, item.model), [...trail, item.id]);
        if (!selected(item)) return false;
        initial = trail;
        return true;
      });
      find(rowItems, []);
    }
    changePath(initial);
  }
  const opener = useRef<HTMLButtonElement | null>(null);
  const {layer,scope} = useOverlay(expanded, () => { toggle(false); opener.current?.focus(); }, 29000);
  const overlayLayer = preview?.layer ?? layer;
  useLayoutEffect(() => {
    const host = anchor.current!;
    function reveal(event:Event) {
      if (!(event.target instanceof HTMLButtonElement) || event.target.disabled) return;
      const {detail} = event as CustomEvent<{item:string; layer:number} | null>;
      event.stopPropagation();
      event.preventDefault();
      if (!detail) return setPreview(undefined);
      const owner = event.target;
      const match = detail.item && guidePath(detail.item,items,model);
      const root = rootRow ? rowItems.find(item => (item.guideId ?? item.id) === owner.dataset.guideItem) : null;
      setPreview({owner, layer:detail.layer, ...(match || {path:root ? [root.id] : [],tab:''})});
    }
    host.addEventListener('myscoutee:tour-menu',reveal);
    return () => host.removeEventListener('myscoutee:tour-menu',reveal);
  }, [items,model,rootRow,rowItems]);
  const focusOnOpen = useRef(false);
  useLayoutEffect(() => {
    if (!open || !focusOnOpen.current) return;
    focusOnOpen.current = false;
    panel.current?.querySelector<HTMLElement>('input[type=search], [data-guide-item]:not(:disabled)')?.focus();
  }, [open, path]);
  useLayoutEffect(() => {
    if (expanded && !scope.active) toggle(false);
  }, [expanded, scope.active]);
  const close = useRef(() => toggle(false));
  close.current = () => toggle(false);
  useLayoutEffect(() => {
    if (!open || !panel.current || !anchor.current) return;
    const menu = panel.current;
    const button = anchor.current;
    function place() {
      // A refreshed action row may have replaced the button that opened the panel.
      const owner = preview?.owner ?? opener.current;
      const triggerElement = button.contains(owner) ? owner! : button;
      const rect = triggerElement.getBoundingClientRect();
      const viewport = appMenuViewport();
      const bounds = sheet ? viewport : appMenuPanelBounds(triggerElement, viewport);
      const margin = APP_MENU_MARGIN_PX;
      const availableWidth = Math.max(0, bounds.right - bounds.left - 2 * margin);
      const fullWidth = !tabs && trigger?.layout === 'field';
      menu.style.minWidth = sheet ? '0' : Math.min(availableWidth, rect.width) + 'px';
      menu.style.width = sheet ? availableWidth + 'px' : fullWidth ? Math.min(availableWidth, rect.width) + 'px' : 'max-content';
      menu.style.maxWidth = Math.min(availableWidth, sheet || fullWidth ? Infinity : tabs ? 480 : 448) + 'px';
      const width = Math.min(availableWidth, menu.offsetWidth || appMenuListWidth(options));
      const height = menu.offsetHeight || appMenuListHeight(options.length, !!title, !!branch);
      const above = props.openUp || appMenuOpensUp(rect, bounds, height);
      const align = panelAlign === 'auto' ? appMenuAlignment(rect, bounds, width) : panelAlign;
      const left = align === 'start' ? rect.left : rect.right - width;
      const top = above ? rect.top - height - 6 : rect.bottom + 6;
      menu.classList.toggle('app-menu__panel--open-up', above && !sheet);
      menu.classList.toggle('app-menu__panel--align-start', align === 'start');
      Object.assign(menu.style, {position: 'fixed', right: 'auto', zIndex: String(overlayLayer),
        bottom: sheet ? margin + 'px' : 'auto',
        top: sheet ? 'auto' : Math.max(margin, Math.min(top, bounds.bottom - height - margin)) + 'px',
        left: (sheet ? margin : Math.max(bounds.left + margin, Math.min(left, bounds.right - width - margin))) + 'px'});
    }
    function outside(e: Event) {
      if (preview || (e.target instanceof Element && e.target.closest('[data-ui="app-tour-dialog"],[data-tour-picker]'))) return;
      if (e.target instanceof Node && !menu.contains(e.target) && !button.contains(e.target)) close.current();
    }
    place();
    const observer = globalThis.ResizeObserver ? new ResizeObserver(place) : null;
    observer?.observe(menu);
    document.addEventListener('pointerdown', outside, true);
    window.addEventListener('resize', place);
    document.addEventListener('scroll', place, true);
    return () => {
      observer?.disconnect();
      document.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('resize', place);
      document.removeEventListener('scroll', place, true);
    };
  }, [overlayLayer, preview, open, sheet, panelAlign, props.openUp, options.length, title, branch, tabs, trigger?.layout]);

  function choose(item: Item, event: Event, options?: {
    remove?: boolean; score?: number; ratingSnapshot?: RatingSnapshot; nativeLink?: boolean
  }) {
    const {remove,score,ratingSnapshot,nativeLink} = options ?? {};
    if (disabled || live(item.disabled)) return;
    if (!remove && nested(item)) {
      if (rootRow && rowItems.includes(item)) {
        if (open && path[0] === item.id) return toggle(false);
        if (!open) toggle(true);
        changePath([item.id]);
      } else {
        changePath([...path, item.id]);
      }
      return;
    }
    const value = score ?? (item.value === undefined ? item.id : item.value);
    const multi = item.kind === 'checkbox' || item.kind === 'toggle';
    const previous = Array.isArray(controlValue) ? controlValue : controlValue == null || (multi && blankSelection) ? [] : [controlValue];
    const next = remove || (multi && selected(item))
      ? previous.filter(entry => !appMenuValuesEqual(entry, value, valueKey))
      : multi ? sizeLimit === 1 ? [value] : [...previous, value] : value;
    props.onChange?.(next);
    notify?.({id: item.id, item, context: item.context ?? props.context, sourceEvent: event,
      action: remove ? 'remove' : 'select', value, controlValue: next, ratingSnapshot});
    const href = safeLink(item);
    if (!remove && href && !nativeLink) {
      window.open(href, live(item.target) || '_blank', 'noopener,noreferrer');
    }
    if (item.closeOnSelect ?? (tabs && item.layout !== 'icon' ? false : closeOnSelect)) toggle(false);
  }

  function option(item: Item, row = false): ReactNode {
    const active = selected(item);
    const onOff = item.kind === 'toggle' && item.toggleStyle === 'on-off';
    const text = t(live(item.label) || (onOff ? active ? 'on' : 'off' : ''));
    if (item.kind === 'divider') return <div key={item.id} role="separator" className="app-menu__divider"/>;
    if (item.kind === 'section') return <div key={item.id} className={'app-menu__section-label' + palette(item.palette)}>{text}
      {item.headerActions?.map(action => option(action, true))}</div>;
    if (item.kind === 'rate') return <Rate key={item.id} config={{...item.rateConfig,
      readonly:disabled || live(item.disabled) || item.rateConfig?.readonly}}
      onScoreSelect={({score, ratingSnapshot}, event) => choose(item, event, {score, ratingSnapshot})}/>;
    const checked = item.kind === 'checkbox' || item.kind === 'toggle' || item.kind === 'radio';
    const limit = sizeLimit > 1 && selectedCount >= sizeLimit && !active && checked;
    const blocked = !!(disabled || live(item.disabled) || limit);
    const hasChildren = nested(item);
    const role = item.kind === 'radio' ? 'menuitemradio' : checked ? 'menuitemcheckbox' : 'menuitem';
    const big = row && item.layout === 'big';
    const nestedSummary = big && item.model?.summary ? appMenuModelSummary(item.model) : undefined;
    const description = big ? undefined : live(item.description);
    const detail = nestedSummary?.label || live(item.detail) || (big ? live(item.description) : undefined);
    const image = live(item.imageUrl);
    const stack = live(item.imageStack);
    const isOpen = row && open && item.id === path[0];
    const icon = (isOpen && live(item.closeIcon ?? item.openIcon)) || live(item.icon) || (onOff ? active ? 'toggle_on' : 'toggle_off' : '');
    const aria = live(item.ariaLabel);
    const badge = props.value?.[item.id] ?? item.counter;
    const state = live(item.progress?.state);
    const progress = state === 'idle' || state === 'inactive' ? null : state;
    const cls = row ? 'app-menu__button-row-item' : tabs ? 'app-menu__tabs-item' : layout === 'grid' ? 'app-menu__tile-item' : 'app-menu__item';
    const labelled = !row || !icon || onOff || big || item.kind === 'select-trigger' ||
      item.layout === 'action' || item.layout === 'pill';
    const showLabel = text && labelled && item.layout !== 'icon' && !(mobile && item.compactOnMobile);
    const prefix = row ? 'app-menu__button-row' : layout === 'grid' ? 'app-menu__tile' : cls;
    const variants = [active && 'active', blocked && 'disabled', showLabel && 'labelled', isOpen && 'open',
      item.layout && (row ? item.layout : 'layout-' + item.layout), item.surface && 'surface-' + item.surface,
      description && 'with-description', item.kind === 'toggle' && 'toggle', onOff && 'on-off',
      progress && 'progress', progress && 'progress-' + progress, item.segments?.length && 'segmented',
      item.kind === 'select-trigger' && active && 'selected-value'].filter(Boolean).map(name => cls + '--' + name);
    const headerBadge = item.headerBadge;
    const counter = badge != null && <Counter source={badge} fromValue={props.value?.[item.id] != null} className={'app-menu__counter--' + (item.counterTone ?? 'default')
      + (row ? ' app-menu__counter--trigger' : '')
      + (item.counterPalette ? ' app-menu__counter--palette' + palette(item.counterPalette) : '')}/>;
    const itemLabel = showLabel && <span className={prefix + '-label'}>{highlightedLabel(text,filter)}</span>;
    const main = cls === 'app-menu__item' ? <span className={'app-menu__item-main' + (description ? ' app-menu__item-main--with-body' : '')}>
      <span className="app-menu__item-header">{itemLabel}
        {headerBadge != null && <Counter source={headerBadge} className="app-menu__counter--header-badge"/>}
        {counter}
      </span>
      {description && <span className="app-menu__item-body">
        <span className="app-menu__item-description">{t(description)}</span>
        {detail && <span className="app-menu__item-detail app-menu__item-detail--badge">{t(detail)}</span>}
      </span>}
    </span> : <>
      {itemLabel}
      {description && <span className={prefix + '-description'}>{t(description)}</span>}
      {detail && <span className={prefix + '-detail'}>{t(detail)}</span>}
    </>;
    const span = live(item.span);
    const leading = stack ? <>
      <span className="app-menu__button-row-image-stack" aria-hidden>{stack.slice(0,live(item.imageStackMaxVisible) ?? 4).map(image =>
        <span key={image.id} className="app-menu__button-row-stack-image"><MenuImage src={live(image.imageUrl)}
          alt={live(image.imageAlt)} fallback={live(image.imageFallback)}/></span>)}</span>
      <Icon name="chevron_right" className="app-menu__image-stack-chevron"/>
    </> : image || item.imageFallback ? <span className={row && !showLabel ? 'app-menu__button-row-image' :
      'app-menu__item-image' + (item.imageShape === 'circle' ? ' app-menu__item-image--circle' : '')}>
      <MenuImage src={image} alt={live(item.imageAlt) ?? text} fallback={live(item.imageFallback)}/></span>
      : item.iconKind === 'text' ? <span className={prefix + '-icon ' + prefix + '-icon--text'}>{icon}</span>
      : <Icon name={isOpen && !showLabel ? live(item.closeIcon ?? item.openIcon) || 'close' : icon} className={prefix + '-icon'}/>;
    const toggleVisible = !onOff && (row ? item.kind === 'toggle' && live(item.showToggleIndicator) :
      tabs && sizeLimit !== 1 && (item.kind === 'toggle' || item.kind === 'checkbox'));
    const removable = !!live(item.removable);
    const link = cls === 'app-menu__item' && !hasChildren && !blocked && !removable ? safeLink(item) : undefined;
    const Control = link ? 'a' : 'button';
    const button = <Control {...(link ? {href:link, target:live(item.target) || '_blank', rel:'noopener noreferrer'} :
      {type:'button' as const, disabled:blocked})}
      key={item.id} data-guide-item={item.guideId ?? item.id}
      className={cls + palette(item.palette) + ' ' + variants.join(' ') + (removable && cls === 'app-menu__item' ? ' app-menu__item--row-primary' : '')}
      style={span && span > 1 ? {gridColumn:'span ' + Math.trunc(span)} : undefined}
      role={row ? undefined : role} aria-label={aria ? t(aria) : text || undefined}
      title={!blocked && row ? (aria ? t(aria) : text || undefined) : undefined} data-toggle-palette={item.togglePalette}
      aria-checked={!row && checked ? active : undefined} aria-pressed={row && checked ? active : undefined}
      aria-haspopup={hasChildren ? 'menu' : undefined} aria-expanded={hasChildren && row ? isOpen : undefined}
      data-guide-items={hasChildren && row ? appMenuGuideItemIds(item.items,item.model) : undefined}
      aria-controls={isOpen ? panelId : undefined} onClick={(e: React.MouseEvent<HTMLButtonElement | HTMLAnchorElement>) => {
        if (hasChildren) {
          if (rootRow && rowItems.includes(item) && e.currentTarget instanceof HTMLButtonElement) opener.current = e.currentTarget;
          focusOnOpen.current = e.detail === 0;
        }
        choose(item,e.nativeEvent,{nativeLink:!!link});
      }}>
      {progress && <span className="app-menu__button-row-ring"><Indicator kind="action-ring" state={progress}
        shape={item.progress?.shape ?? (showLabel ? 'button' : 'circle')} tone={live(item.progress?.tone) ?? undefined} durationMs={live(item.progress?.durationMs) ?? undefined}/></span>}
      {row && showLabel && !big ? <span className="app-menu__button-row-main">{leading}{main}</span> : <>
        {leading}
        {big ? <span className="app-menu__button-row-copy">{main}</span> :
          tabs && !row ? <span className={prefix + '-main'}>{main}</span> : main}
      </>}
      {nestedSummary && count(nestedSummary.counter) && <span className="app-menu__counter app-menu__counter--value-corner">{count(nestedSummary.counter)}</span>}
      {cls === 'app-menu__item' && !description && detail && <span className="app-menu__item-detail">{t(detail)}</span>}
      {item.segments?.map(segment => <span key={segment.id} className={'app-menu__segment' + palette(segment.palette)}>
        <Icon name={live(segment.icon)}/>{t(live(segment.label) || '')}</span>)}
      {cls !== 'app-menu__item' && counter}
      {big && (hasChildren || item.trailingIcon) ? <span className="app-menu__button-row-trailing">
        <Icon className="app-menu__button-row-caret" name={item.trailingIcon || 'chevron_right'}/>
      </span> : (hasChildren || item.trailingIcon) && (!row || showLabel) ?
        <Icon className={row ? 'app-menu__button-row-caret' : 'app-menu__item-branch'} name={item.trailingIcon || (row ? 'expand_more' : 'chevron_right')}/> :
        toggleVisible ? <span aria-hidden data-toggle-palette={item.togglePalette} className={'app-menu__tabs-toggle' +
          (row ? ' app-menu__button-row-toggle' : '') + (active ? ' app-menu__tabs-toggle--active' : '') +
          (item.togglePalette ? palette(item.togglePalette) : '')}><span/></span> :
        active && !row && live(item.showCheck) !== false && <Icon name="done" className="app-menu__item-check"/>}
    </Control>;
    return removable ? <div key={item.id} className="app-menu__item-row">{button}<button type="button"
      className="app-menu__item-remove" disabled={disabled || !!live(item.disabled)}
      aria-label={t(live(item.removeAriaLabel) || 'remove')} onClick={e => choose(item, e.nativeEvent, {remove:true})}>
      <Icon name={live(item.removeIcon) || 'close'}/></button></div> : button;
  }
  const filter = query.trim().toLocaleLowerCase();
  const matches = (item: Item) => !filter || [item.label,item.icon,item.description,item.detail]
    .some(field => t(live(field) ?? '').toLocaleLowerCase().includes(filter));
  const groups = shouldShow ? current?.groups?.map(group => ({...group, source:group.items, items: group.items?.filter(matches) ?? []}))
    .filter(group => group.items.length) ?? [] : [];
  const visible = groups.find(group => group.id === tab) ?? groups.find(group => group.items.some(selected)) ?? groups[0];
  const custom = trigger?.action === 'custom';
  const image = live(trigger?.imageUrl);
  const hostClass = ['kind-' + kind, 'layout-' + rootLayout, 'trigger-' + triggerLayout, open && 'open', sheet && 'layout-mobile',
    model?.actionSizing !== 'fill' && 'content-actions', model?.layout && 'model-layout-' + model.layout, model?.density === 'compact' && 'compact', inline && !rootRow && 'inline-panel',
    props.dragPosition && 'draggable', rootRow && rowItems.some(item => item.layout === 'action' && live(item.label)) && 'inline-row-labelled-action',
    rootRow && rowItems.some(item => item.layout === 'big') && 'inline-row-big'].filter(Boolean).map(name => 'app-menu-host--' + name).join(' ');
  const content = shouldShow && <div ref={panel} id={panelId} role="menu" tabIndex={0} aria-label={t(title || label || 'menu')}
    onKeyDown={e => {
      if (e.target instanceof HTMLInputElement || !['ArrowUp','ArrowDown','Home','End'].includes(e.key)) return;
      const nodes = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('button[data-guide-item]:not(:disabled)')];
      const index = nodes.indexOf(e.target as HTMLButtonElement);
      if (!nodes.length || (index < 0 && e.target !== e.currentTarget)) return;
      e.preventDefault();
      const direction = e.key === 'ArrowUp' ? -1 : 1;
      const start = index < 0 && direction < 0 ? 0 : index;
      nodes[e.key === 'Home' ? 0 : e.key === 'End' ? nodes.length-1 : (start + direction + nodes.length) % nodes.length].focus();
    }}
    className={'app-menu__panel app-menu__panel--' + layout + (sheet && open ? ' app-menu__panel--mobile' : '')
      + (inline && !rootRow ? ' app-menu__panel--inline' : '') + (kind === 'fab' ? ' app-menu__panel--fab' : '')
      + (!tabs && (rootRow || branch || kind === 'select') ? ' app-menu__panel--dropdown-list' : '')
      + (branch ? ' app-menu__panel--has-branch-header' : '')}>
    {(title || branch || mobileClose || current?.headerActions?.length) ? <div className="app-menu__heading">
      {branch && <button type="button" className="app-menu__branch-back" aria-label={t('back')}
        onClick={() => path.length === 1 && rootRow ? toggle(false) : changePath(path.slice(0, -1))}><Icon name="arrow_back"/></button>}
      <span className="app-menu__title">{t(title || '')}
        {!branch && sizeLimit > 0 && <span className="app-menu__selection-limit">
          {' ' + t('menu.selection.maximum','(max. {count})').replace('{count}',String(sizeLimit))}
        </span>}
      </span>
      {(branch?.headerActions ?? current?.headerActions)?.map(item => option(item, true))}
      {mobileClose && <button type="button" className="popup-close" aria-label={t('close')} onClick={() => toggle(false)}><Icon name="close"/></button>}
    </div> : null}
    {(branch?.filterable ?? props.filterable) && <input type="search" className="app-menu__tabs-filter-input"
      aria-label={t('menu.search')} value={query} onChange={event => setQuery(event.target.value)}/>}
    {tabs && groups.length > 1 && <div className="app-menu__tabs-tabs" role="tablist">{groups.map(group =>
      <button key={group.id} type="button" role="tab" className={'app-menu__tabs-tab' + palette(group.palette) + (visible?.id === group.id ? ' app-menu__tabs-tab--active' : '')}
        aria-selected={visible?.id === group.id} onClick={() => setTab(group.id)}>
        <Icon name={live(group.icon)}/>{t(live(group.label) || '')}
        <span className="app-menu__counter app-menu__counter--tabs-tab">{group.source?.filter(selected).length}</span>
      </button>)}</div>}
    <div className={tabs ? 'app-menu__tabs-items' : layout === 'grid' ? 'app-menu__tile-grid' : 'app-menu__items'}>
      {options.filter(matches).map(item => option(item))}
      {tabs ? visible?.items.map(item => option(item)) : groups.map(group => <section key={group.id} className="app-menu__group">
        <div className="app-menu__group-header">{t(live(group.label) || '')}</div>
        {group.headerActions?.map(item => option(item, true))}{group.items.map(item => option(item))}
      </section>)}
      {filter && !groups.length && !options.some(matches) && <div className="app-menu__tabs-empty">{t('menu.search.empty')}</div>}
    </div>
  </div>;
  const style: CSSProperties = props.dragPosition ? {transform: `translate(${props.dragPosition.x}px, ${props.dragPosition.y}px)`} : {};
  return <div data-ui="app-menu" data-guide-control={props.id} ref={anchor} className={hostClass + ' ' + (props.className ?? '')} style={style}>
    <div className={'app-menu' + (open ? ' app-menu--open' : '')}>
      {rootRow ? <div className="app-menu__button-row" role="toolbar">{rowItems.map(item => option(item, true))}</div> :
        !inline && <button type="button" className={'app-menu__trigger motion-static app-menu__trigger--layout-' + triggerLayout +
          palette(trigger?.palette) + (trigger?.hideLabel ? ' app-menu__trigger--label-hidden' : '') +
          (trigger?.rotateIcon === false ? ' app-menu__trigger--static-icon' : '') +
          (!explicit && placeholder ? ' app-menu__trigger--placeholder' : '') + (open ? ' app-menu__trigger--open' : '') + (trigger?.collapsible ? ' app-menu__trigger--collapsible' : '')}
          disabled={disabled || !!live(trigger?.disabled)} aria-expanded={custom ? undefined : open} aria-controls={open ? panelId : undefined}
          aria-haspopup={custom ? 'dialog' : 'menu'} aria-label={t(live(trigger?.ariaLabel) || label || 'menu')}
          data-guide-field={props.guideField} data-guide-items={appMenuGuideItemIds(items, model)}
          onPointerDown={drag.start} onContextMenu={e => { if (props.dragPosition) e.preventDefault(); }}
          style={props.dragPosition ? {touchAction: 'none'} : undefined}
          onKeyDown={event => {
            if (custom || event.key !== 'ArrowDown') return;
            event.preventDefault();
            opener.current = event.currentTarget;
            focusOnOpen.current = true;
            toggle(true);
          }}
          onClick={event => {
            opener.current = event.currentTarget;
            focusOnOpen.current = event.detail === 0;
            if (drag.suppressed.current && event.detail !== 0) { drag.suppressed.current = false; return; }
            if (custom) choose({id: trigger?.id ?? props.id ?? 'trigger', context: trigger?.context}, event.nativeEvent);
            else toggle(!open);
          }}>
          {image || trigger?.imageFallback ? <span className={'app-menu__trigger-image' + (trigger?.imageShape === 'circle' ? ' app-menu__trigger-image--circle' : '')}>
            <MenuImage src={image} alt={live(trigger?.imageAlt) ?? label} fallback={live(trigger?.imageFallback)}/></span>
            : <Icon name={appMenuTriggerIcon(trigger, open, kind === 'fab', kind === 'select', triggerLayout)}/>}
          {!trigger?.hideLabel && label && <span className="app-menu__trigger-label">{t(label)}</span>}
          <Icon className="app-menu__trigger-caret" name={appMenuTriggerTrailingIcon(trigger, open, custom, kind === 'select', triggerLayout)}/>
          {triggerCounter != null && <Counter source={triggerCounter} className="app-menu__counter--trigger"/>}
        </button>}
      {open && (scope.active || preview) ? createPortal(<div data-ui="app-menu"
        data-tour-picker={anchor.current?.closest('[data-ui="app-tour-dialog"]') ? '' : undefined} className={hostClass} style={{display:'contents'}}>
        <div className="app-menu app-menu--open" style={{display:'contents'}}>{content}</div>
      </div>, document.body) : content}
    </div>
  </div>;
}

export function Rate({config, onScoreSelect, onValueChange}: {
  config: AppMenuRateConfig;
  onScoreSelect?: (selection: {score: number; ratingSnapshot?: RatingSnapshot}, event: Event) => void;
  onValueChange?: (score: number) => void;
}) {
  const t = useI18n();
  const {criteriaDefinition, ratingSnapshot, scale, readonly} = config;
  const criteria = criteriaDefinition?.criteria ?? [];
  const min = scale?.length ? Math.min(...scale) : 1;
  const max = scale?.length ? Math.max(...scale) : 10;
  const [details, setDetails] = useState<PopupModel['anchorRect']>();
  const [blink, setBlink] = useState(false);
  const cancelBlink = useRef<(() => void) | undefined>(undefined);
  const dock = config.dock?.enabled ? config.dock.state ?? 'hidden' : undefined;
  const action = t(config.actionLabel?.trim() || 'go');
  const [edited, setEdited] = useState<number[]>();
  const origin = useRef<number[]>(undefined);
  useEffect(() => {
    setEdited(undefined);
    setDetails(undefined);
    setBlink(false);
    origin.current = undefined;
    return () => cancelBlink.current?.();
  }, [config.subjectKey, criteriaDefinition?.profileType]);
  function confirm(event: React.MouseEvent<HTMLButtonElement>) {
    event.stopPropagation();
    if (config.blinkOnSelect !== false && config.animation !== 'none') {
      cancelBlink.current?.();
      setBlink(false);
      let end: ReturnType<typeof setTimeout> | undefined;
      const start = () => {
        setBlink(true);
        end = setTimeout(() => setBlink(false), 420);
      };
      const frame = typeof requestAnimationFrame === 'function' ? requestAnimationFrame(start) : undefined;
      const timer = frame === undefined ? setTimeout(start, 0) : undefined;
      cancelBlink.current = () => {
        if (frame !== undefined) cancelAnimationFrame(frame);
        clearTimeout(timer);
        clearTimeout(end);
      };
    }
    setDetails(undefined);
    onScoreSelect?.({score, ratingSnapshot: criteriaDefinition && criteria.length ? {
      version: 1, profileType: criteriaDefinition.profileType, average: score,
      criteria: Object.fromEntries(criteria.map((c, i) => [c.id, values[i]]))
    } : undefined}, event.nativeEvent);
  }
  const initial = Math.min(max, Math.max(min, config.value ?? min));
  const values = edited ?? (criteria.length ? criteria.map(c => {
    const saved = ratingSnapshot?.profileType === criteriaDefinition?.profileType ? ratingSnapshot?.criteria[c.id] : undefined;
    return Number.isFinite(saved) ? Math.min(max, Math.max(min, saved!)) : initial;
  }) : [initial]);
  const score = ratingAverage(values);
  const label = t(config.label ?? 'sympathy');
  const percentage = (value: number) => max > min ? Math.max(0, Math.min(100, (value - min) / (max - min) * 100)) : 0;
  function sliderStyle(value: number) {
    const percent = percentage(value);
    const states = config.stateColors;
    if (states?.length) {
      const intervals = states.length - 1;
      const selected = states[Math.round(percent * intervals / 100)];
      const stops = states.flatMap(({background}, i) => [
        background + ' ' + (i === 0 ? 0 : (i - .5) * 100 / intervals) + '%',
        background + ' ' + (i === intervals ? 100 : (i + .5) * 100 / intervals) + '%'
      ]);
      return {'--rate-slider-accent':selected.background,'--rate-slider-accent-shadow':'rgba(12, 24, 40, .2)',
        '--rate-slider-accent-text':selected.text,'--rate-slider-accent-text-shadow':'none',
        '--rate-state-track':'linear-gradient(90deg, ' + stops.join(', ') + ')'} as CSSProperties;
    }
    const hue = Math.round(210 - percent * 2.3);
    const dark = percent >= 38 && percent <= 82;
    return {
      '--rate-slider-accent':'hsl(' + hue + ' 82% 48%)',
      '--rate-slider-accent-shadow':'hsla(' + hue + ', 82%, 42%, 0.28)',
      '--rate-slider-accent-text':dark ? '#172033' : '#ffffff',
      '--rate-slider-accent-text-shadow':dark ? '0 1px 1px rgba(255,255,255,.42)' : '0 1px 1px rgba(0,0,0,.34)'
    } as CSSProperties;
  }
  function slider(value: number, name: string, index?: number) {
    const percent = percentage(value);
    return <div className="rate__slider-shell">
      <div className="rate__track" aria-hidden><span className="rate__track-fill" style={{width: percent + '%'}}/></div>
      <input type="range" className="rate__slider" min={min} max={max} aria-label={name} disabled={readonly}
        aria-valuetext={index === undefined && config.valueLabel ? t(config.valueLabel) : undefined}
        data-guide-field={index === undefined ? config.guideFields?.slider : undefined} step={index === undefined ? 1 / values.length : 1}
        value={value} onClick={event => event.stopPropagation()} onChange={event => {
          event.stopPropagation();
          if (readonly) return;
          const value = Number(event.target.value);
          if (index !== undefined) origin.current = undefined;
          const next = index === undefined ? shiftRatingCriteria(origin.current ??= values, value, min, max)
            : values.map((v, i) => i === index ? value : v);
          setEdited(next);
          onValueChange?.(ratingAverage(next));
        }}/>
    </div>;
  }
  const display = config.valueLabel ? t(config.valueLabel) : Number(score.toFixed(2));
  return <div data-ui="app-menu-rate" className={'rate-host' + (dock ? ' rate-host--dockable' : '') +
    (dock && dock !== 'hidden' ? ' rate-host--dock-' + dock : '')}
    data-rate-dock={dock ? 'true' : undefined} aria-hidden={dock === 'hidden' || dock === 'closing' || undefined}>
    <div data-guide-order-group="" className={'rate rate--' + (config.presentation ?? 'list') + (readonly ? ' rate--readonly' : '') +
      (blink || config.animation === 'blink' ? ' rate--blink' : '') + (config.stateColors?.length ? ' rate--states' : '')}
      style={sliderStyle(score)}>
      <div className="rate__head"><span className="rate__label">{label}</span>
        <div className="rate__actions">
          {criteria.length > 0 && !readonly ? <button type="button" aria-label={t('rating.details')} className="rate__details"
            aria-haspopup="dialog" aria-expanded={!!details} data-guide-field="rating-details" onClick={event => {
              event.stopPropagation();
              const rect = event.currentTarget.closest('.app-menu__panel, [data-ui="app-menu-rate"]')!;
              setDetails(details ? undefined : (rect.closest('.app-menu__panel') ?? rect).getBoundingClientRect());
            }}><span className="rate__value" aria-live="polite">{display}</span><Icon name="chevron_right"/></button> :
            <span className={'rate__value' + (config.valueLabel ? ' rate__value--label' : '')} aria-live="polite">{display}</span>}
          {!readonly && config.showCommit !== false && <button type="button" className="rate__commit" data-guide-field={config.guideFields?.action}
            aria-label={action} onClick={confirm}>{action}<Icon name="arrow_forward"/></button>}
        </div>
      </div>
      {slider(score, label)}
    </div>
    {details && !readonly && <Popup model={{title:'rating.details', ariaLabel:'rating.details', size:'default',
      backdrop:false, hideFloatingControls:true, closeOnBackdrop:false, mobilePresentation:'compact', anchorRect:details}}
      onClose={() => setDetails(undefined)}>
      <div className="rate__criteria" data-guide-field="rating-criteria">{criteria.map((criterion, index) =>
        <div className="rate" key={criterion.id} style={sliderStyle(values[index])}>
          <div className="rate__head"><span className="rate__label">{t(criterion.label)}</span>
            <span className="rate__value">{values[index]}</span></div>
          {slider(values[index], t(criterion.label), index)}</div>)}</div>
    </Popup>}
  </div>;
}
