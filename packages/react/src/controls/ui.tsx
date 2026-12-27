import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import { UiPollQueue } from '@shared/scheduler/ui-poll-queue';
import { isMobileViewport, MOBILE_VIEWPORT_QUERY } from '@shared/foundation/viewport';
import type { UiBranding } from '@shared/foundation/branding/branding.types';
import type { UiImageUrls } from '@shared/foundation/media/image-urls.types';
import type { ImageDetailsAdapter, ImageUploadService } from '@shared/foundation/media/image-details.types';
import type { PromptActionEvent, PromptModel } from '@shared/components/prompt/prompt.types';
import type { IndicatorKind, IndicatorPlacement, IndicatorShape, IndicatorSize, IndicatorState, IndicatorTone } from '@shared/components/indicator/indicator.types';

export type * from '@shared/components/prompt/prompt.types';
export type { IndicatorKind, IndicatorPlacement, IndicatorShape, IndicatorSize, IndicatorState, IndicatorTone, IndicatorBarConfig } from '@shared/components/indicator/indicator.types';
export type { UiBranding, UiImageUrls, ImageDetailsAdapter, ImageUploadService };

export type Translate = (key: string, fallback?: string) => string;

interface UiOptions {
  translate?: Translate;
  branding?: UiBranding;
  imageUrls?: UiImageUrls;
  imageUpload?: ImageUploadService;
  imageDetails?: ImageDetailsAdapter;
}

function createPolling() {
  let modals = 0;
  const coordinator = new UiPollQueue(() => modals > 0);
  return {
    coordinator,
    registerModal() {
      if (++modals === 1) coordinator.onPopupShown();
      return () => { modals--; };
    }
  };
}

const fallbackPolling = createPolling();
export const UiContext = createContext<UiOptions & { polling?: ReturnType<typeof createPolling> }>({});

export function usePollCoordinator() {
  return (useContext(UiContext).polling ?? fallbackPolling).coordinator;
}

export function useModalPolling(visible: boolean) {
  const polling = useContext(UiContext).polling ?? fallbackPolling;
  useEffect(() => visible ? polling.registerModal() : undefined, [polling, visible]);
}

const identity: Translate = (key, fallback) => fallback ?? key;

export function UiProvider({children, ...options}: UiOptions & {children: ReactNode}) {
  const parent = useContext(UiContext);
  const [polling] = useState(() => parent.polling ?? createPolling());
  return <UiContext.Provider value={{...parent, ...options, polling}}>{children}</UiContext.Provider>;
}

export function useI18n(): Translate {
  return useContext(UiContext).translate ?? identity;
}

// Menus in card lists share a single browser listener, regardless of row count.
const viewportSubscribers = new Set<() => void>();
let media: MediaQueryList | undefined;
function onViewportChange() {
  viewportSubscribers.forEach(notify => notify());
}
function watchViewport(notify: () => void) {
  if (!viewportSubscribers.size) {
    media = window.matchMedia?.(MOBILE_VIEWPORT_QUERY);
    if (media) media.addEventListener('change', onViewportChange);
    else window.addEventListener('resize', onViewportChange);
  }
  viewportSubscribers.add(notify);
  return () => {
    viewportSubscribers.delete(notify);
    if (!viewportSubscribers.size) {
      if (media) media.removeEventListener('change', onViewportChange);
      else window.removeEventListener('resize', onViewportChange);
      media = undefined;
    }
  };
}
const viewport = () => media?.matches ?? isMobileViewport();
export function useMobileViewport() {
  return useSyncExternalStore(watchViewport, viewport, () => false);
}

export function Icon({name, label, className = ''}: {name?: string | null; label?: string | null; className?: string}) {
  return name ? <span className={'mat-icon material-icons ' + className} aria-label={label || undefined} aria-hidden={!label}>{name}</span> : null;
}

export function counterBadge(value: unknown, max = 9): string {
  const limit = Math.max(1, Math.trunc(Number(max) || 9));
  const count = Math.max(0, Math.trunc(Number(value) || 0));
  return count > limit ? limit + '+' : String(count);
}

export function DeploymentBrand({ariaLabel}: {ariaLabel?: string}) {
  const {branding} = useContext(UiContext);
  if (!branding) return null;
  const chars = Array.from(branding.productName);
  const index = branding.logoCharacterIndex ?? 0;
  const inline = branding.logoUrl.trim() && index >= 0;
  return <span data-ui="app-deployment-brand">
    <span role="img" aria-label={ariaLabel || branding.productName} className={'deployment-brand' + (inline ? ' deployment-brand--inline-logo' : '')}>
      {inline && <>
        <span className="deployment-brand__text" aria-hidden>{chars.slice(0, index).join('')}</span>
        <img className="deployment-brand__logo" src={branding.logoUrl} alt=""/>
      </>}
      <span className="deployment-brand__text" aria-hidden>{inline ? chars.slice(index + 1).join('') : branding.productName}</span>
    </span>
  </span>;
}

export interface IndicatorProps {
  state?: IndicatorState;
  position?: number;
  kind?: IndicatorKind;
  placement?: IndicatorPlacement;
  shape?: IndicatorShape;
  size?: IndicatorSize;
  tone?: IndicatorTone;
  durationMs?: number;
  className?: string;
}

export function Indicator({state = 'scrolling', position, kind = 'bar', placement = 'edge',
  shape = 'circle', size = 'md', tone = 'default', durationMs = 3000, className = ''}: IndicatorProps) {
  const host = useRef<HTMLSpanElement>(null);
  const [[width, height], setSize] = useState([104, 48]);
  const shaped = kind === 'action-ring' && shape !== 'circle';
  useEffect(() => {
    if (!shaped || !host.current || !globalThis.ResizeObserver) return;
    const observer = new ResizeObserver(([entry]) => {
      const {width, height} = entry.contentRect;
      if (width > 4 && height > 4) setSize([width, height]);
    });
    observer.observe(host.current);
    return () => observer.disconnect();
  }, [shaped]);
  const timed = state === 'loading' && position === undefined;
  const fraction = Number.isFinite(position) ? Math.min(1, Math.max(0, position!)) : 0;
  const transform = 'scaleX(' + (state === 'inactive' ? 1 : fraction) + ')';
  const base = 'app-indicator';
  const modifiers = {kind, placement, shape, size, tone};
  const classes = Object.entries(modifiers).map(([k, v]) => base + '-host--' + k + '-' + v).join(' ');
  const spinner = kind === 'spinner-ring';
  const center = spinner ? 22 : 29;
  const ring = base + '__' + kind;
  const radius = Math.min((Math.min(width, height) - 4) / 2, shape === 'surface' ? 8 : Infinity);
  const stroke = state === 'error' || tone === 'danger' ? '#d53644'
    : state === 'success' || tone === 'success' ? '#2f8f5b' : tone === 'accent' ? '#2f6fd6' : '#eb9321';
  const progress = {
    className: ring + '-progress' + (timed ? ' is-timed is-loading' : ''),
    pathLength: 100, strokeDasharray: 100,
    strokeDashoffset: state === 'success' || (kind === 'action-ring' && state === 'error') ? 0 : 100 * (1 - fraction),
    stroke: kind === 'action-ring' ? stroke : undefined
  };
  return <span ref={host} data-ui="app-indicator" aria-hidden className={'app-indicator-host ' + classes + ' ' + className}
    style={{'--app-indicator-duration': Math.max(0, Math.trunc(durationMs || 0)) + 'ms'} as CSSProperties}>
    <span className={base + ' ' + base + '--' + kind + ' is-state-' + state}>
      {kind === 'bar' ? <>
        <span className="app-indicator__bar-fill" style={{transform}}/>
        <span className={'app-indicator__bar-loading' + (timed ? ' is-timed' : '')} style={{transform}}/>
      </> : kind === 'pill-bar' ? <>
        <span className="app-indicator__pill-bar-track"/><span className="app-indicator__pill-bar-segments"/>
        <span className="app-indicator__pill-bar-fill" style={{transform}}/>
      </> : shaped ? <svg viewBox={`0 0 ${width} ${height}`} className={ring + '-svg'} preserveAspectRatio="none">
        <rect x={2} y={2} width={width - 4} height={height - 4} rx={radius} className={ring + '-track'}/>
        <rect x={2} y={2} width={width - 4} height={height - 4} rx={radius} {...progress}/>
      </svg> : <>
        <svg viewBox={spinner ? '0 0 44 44' : '0 0 58 58'} className={ring + '-svg'}>
          <circle cx={center} cy={center} r={spinner ? 17 : 25} className={ring + '-track'}/>
          {spinner ? <circle cx={center} cy={center} r={17} className={ring + '-progress'}/> :
            <circle cx={center} cy={center} r={25} {...progress}/>}
        </svg>
        {timed && kind === 'load-ring' && <>
          <span className={ring + '-half'}><span/></span>
          <span className={ring + '-half ' + ring + '-half--second'}><span/></span>
          <span className={ring + '-cap ' + ring + '-cap--start'}/><span className={ring + '-cap'}/>
        </>}
      </>}
    </span>
  </span>;
}

export function Prompt({model, onAction, onDismiss}: {
  model: PromptModel | null; onAction?: (event: PromptActionEvent) => void; onDismiss?: (event: Event) => void;
}) {
  const t = useI18n();
  if (!model || !(model.title?.trim() || model.description?.trim() || model.icon || model.action)) return null;
  const {icon, action, busy, title, description} = model;
  const label = busy && action?.busyLabel?.trim() ? action.busyLabel : action?.label;
  return <div data-ui="app-prompt">
    <section className={`ui-prompt ui-prompt--${model.position ?? 'top'} ui-prompt--${model.tone ?? 'default'}`}
      aria-live="polite" aria-label={model.ariaLabel || title || action?.ariaLabel || label || t('Prompt')}>
      <div className="ui-prompt__panel">
        {icon && <span className="ui-prompt__icon">{icon.kind === 'image' ?
          <img className="ui-prompt__image" src={icon.src} alt={icon.alt ?? ''} width={40} height={40}/> :
          <Icon className="ui-prompt__material-icon" name={icon.name} label={icon.ariaLabel}/>}</span>}
        <div className="ui-prompt__copy">{title && <h2>{title}</h2>}{description && <p>{description}</p>}</div>
        <div className="ui-prompt__actions">
          {action && <button type="button" className={'ui-prompt__primary' + (action.icon ? ' ui-prompt__primary--compact-mobile' : '')}
            disabled={busy || action.disabled} aria-label={action.ariaLabel || label}
            onClick={e => onAction?.({action, sourceEvent: e.nativeEvent})}>
            <Icon name={action.icon}/><span className="ui-prompt__primary-label">{label}</span>
          </button>}
          {model.dismissible !== false && <button type="button" className="ui-prompt__close" disabled={busy}
            aria-label={model.closeAriaLabel || t('dismiss')} onClick={e => onDismiss?.(e.nativeEvent)}><Icon name="close"/></button>}
        </div>
      </div>
    </section>
  </div>;
}
