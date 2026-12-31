import { groupSmartListItems, showSmartListGroupMarker } from '@shared/components/smart-list/smart-list-groups';
import {
  Fragment,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
  type Ref
} from 'react';
import { Icon, Indicator, useI18n, useMobileViewport, usePollCoordinator } from './controls/ui';
import { Rate } from './controls/menu';
import { DetailCard } from './cards';
import { CalendarCard, cssClasses, type CalendarCardModel } from './calendar';
import { ListStore, resolve, type SmartListConfig, type SmartListHandle, type SmartListLoadPage } from './list-store';
import { SmartListCalendarAdapter } from '@shared/components/smart-list/smart-list-calendar.adapter';
import { SmartListTimelineAdapter } from '@shared/components/smart-list/smart-list-timeline.adapter';
import { stepperAnchorWindow } from '@shared/components/smart-list/infinite-stepper';
import { FiniteStepper } from '@shared/components/smart-list/finite-stepper';
import type { RatingSnapshot } from '@shared/foundation/utils/rating';
import type {
  ListQuery,
  SmartListItemSelectEvent,
  SmartListItemTemplateContext,
  SmartListPresentation,
  SmartListStateChange,
  SmartListViewMode
} from '@shared/components/smart-list/smart-list.types';

export type { SmartListConfig, SmartListHandle, SmartListLoadPage, CalendarCardModel };
export type * from '@shared/components/smart-list/smart-list.types';
export * from '@shared/components/smart-list/smart-list-calendar.adapter';
export * from '@shared/components/smart-list/smart-list-timeline.adapter';
export * from '@shared/components/smart-list/smart-list-local-sort';
export * from '@shared/components/smart-list/smart-list-item-key';
export * from '@shared/components/smart-list/finite-stepper';
export * from '@shared/components/smart-list/infinite-stepper';

export type SmartListRowContext<T, F extends object = object> = Pick<SmartListItemTemplateContext<T, F>,
  'query' | 'sourceItem' | 'selectMode' | 'selectItem' | 'groupLabel' | 'presentation' | 'renderState' | 'imagesEnabled'>;

interface RatingRequest {
  timer?: ReturnType<typeof setTimeout>;
}

export interface SmartListProps<T, F extends object = object> {
  ref?: Ref<SmartListHandle<T>>;
  config?: SmartListConfig<T, F>;
  query?: Partial<ListQuery<F>>;
  items?: readonly T[];
  loadPage?: SmartListLoadPage<T, F>;
  renderItem?: (item: T, index: number, context: SmartListRowContext<T, F>) => ReactNode;
  emptyError?: string | null;
  onViewChange?: (view: string) => void;
  presentation?: SmartListPresentation;
  onItemSelect?: (selection: SmartListItemSelectEvent<T, F>) => void;
  onStateChange?: (state: SmartListStateChange<T, F>) => void;
  onViewportItemsChange?: (items: readonly T[]) => void;
  onError?: (error: unknown) => void;
  className?: string;
}

export function SmartListEmptyState({
  label = 'no.items',
  description,
  placement = 'center',
  tone = 'empty'
}: {
  label?: string;
  description?: string;
  placement?: 'start' | 'center';
  tone?: 'empty' | 'error';
}) {
  const t = useI18n();
  return (
    <div
      data-ui="app-smart-list-empty-state"
      className={'smart-list__empty smart-list__empty--' + placement + ' smart-list__empty--' + tone}
      role={tone === 'error' ? 'alert' : 'status'}
    >
      {tone === 'error' && <Icon name="error_outline" />}
      <h4>{t(label)}</h4>
      {description && <p>{t(description)}</p>}
    </div>
  );
}

function threadTop(port: HTMLElement) {
  const sticky = port.querySelector<HTMLElement>(':scope > .smart-list__sticky');
  const padding = Number.parseFloat(getComputedStyle(port).scrollPaddingTop) || 0;
  return port.getBoundingClientRect().top + Math.max(padding, sticky?.offsetHeight ?? 0);
}

// A reversed thread lays out its direct children from bottom to top. Date
// markers are siblings of the rows and must never become the scroll anchor.
function captureThreadRow(port: HTMLElement) {
  const top = threadTop(port);
  const children = port.children;
  let low = 0, high = children.length;
  let anchor;
  while (low < high) {
    const middle = (low + high) >>> 1;
    let index = middle;
    while (index < high && !children[index].hasAttribute('data-smart-list-anchor')) index++;
    const row = children[index] as HTMLElement;
    if (index < high && row.getBoundingClientRect().bottom > top + 1) {
      anchor = row;
      low = index + 1;
    } else high = middle;
  }
  if (!anchor) return;
  return { element: anchor, key: anchor.dataset.smartListAnchor!, offset: anchor.getBoundingClientRect().top - top };
}

export function SmartList<T, F extends object = object>(props: SmartListProps<T, F>) {
  const { config = {}, query: input, items, loadPage, renderItem, presentation = 'list' } = props;
  const t = useI18n();
  const mobile = useMobileViewport();
  const polling = usePollCoordinator();
  const host = useRef<HTMLDivElement>(null);
  const latest = useRef(props);
  latest.current = props;
  const view = input?.view ?? config.defaultView ?? 'list';
  const previousView = useRef(view);
  useEffect(() => {
    if (previousView.current !== view) {
      previousView.current = view;
      latest.current.onViewChange?.(view);
    }
  }, [view]);
  const sizeMode = view === 'week' || view === 'month' || view === 'timeline' ? view : 'list';
  const mode: SmartListViewMode =
    (view === 'month' || view === 'week') && config.calendar
      ? view
      : view === 'timeline' && config.timeline
        ? view
        : 'list';
  const size = config.pageSize ?? input?.pageSize ?? 10;
  const cap =
    mobile && sizeMode === 'list' ? (config.mobilePageSizeCap === undefined ? 6 : config.mobilePageSizeCap) : null;
  const pageSize = Math.max(1, Math.min(cap ?? Infinity, typeof size === 'number' ? size : (size[sizeMode] ?? size.list)));
  const firstSize = sizeMode === 'list' && cap === null ? (config.initialPageSize ?? pageSize) : pageSize;
  const filters = { ...config.defaultFilters, ...input?.filters };
  const base: ListQuery<F> = {
    ...input,
    sort: input?.sort ?? config.defaultSort,
    direction: input?.direction ?? config.defaultDirection,
    filters: Object.keys(filters).length ? filters as F : undefined,
    groupBy: mode === 'list' ? input?.groupBy ?? config.defaultGroupBy : undefined,
    page: 0,
    pageSize,
    view
  };
  const adapter =
    mode === 'list'
      ? null
      : (SmartListCalendarAdapter.getInstance<T, F>(mode) ?? SmartListTimelineAdapter.getInstance<T, F>(mode));
  const pageConfig = mode === 'timeline' ? config.timeline : config.calendar;
  const initial = adapter?.initialAnchor(pageConfig, base);
  const radius = adapter?.anchorRadius(pageConfig) ?? 0;
  const scope = JSON.stringify([base, adapter?.initialAnchorKey(pageConfig, base)]);
  const [offset, setOffset] = useState<{ scope: string; anchor: Date }>();
  const anchor = adapter?.normalizeAnchor(
    offset?.scope === scope ? offset.anchor : (initial ?? new Date()),
    pageConfig,
    base
  );
  const query = adapter && anchor ? adapter.queryForAnchor(base, anchor, pageConfig) : base;
  const key = JSON.stringify(query);
  function shifted(date: Date, direction: -1 | 1) {
    return adapter!.normalizeAnchor(adapter!.shiftAnchor(date, direction, pageConfig, base), pageConfig, base);
  }
  // An anchor has one request owner. Moving into a preloaded page reuses its
  // result or in-flight read. Leaving the window cancels any outstanding read.
  const cache = useMemo(() => new Map<string, ListStore<T, F>>(), [scope, loadPage, firstSize]);
  const pages = useMemo(() => {
    const queries =
      adapter && anchor
        ? stepperAnchorWindow(anchor, radius, shifted, (date) => adapter.keyForAnchor(date, pageConfig, base)).map(
            (date) => adapter.queryForAnchor(base, date, pageConfig)
          )
        : [query];
    return new Map(
      queries.map((q) => {
        const id = JSON.stringify(q);
        return [id, cache.get(id) ?? new ListStore(config, q, loadPage, firstSize)];
      })
    );
  }, [cache, key, radius]);
  const store = pages.get(key)!;
  const data = useSyncExternalStore(store.subscribe, store.current);
  const positions = useMemo(() => store.indexFor(config), [store, data.items, config.trackBy, config.cacheable, config.lookupKey]);
  const rowKeys = positions.anchors;
  function preload(direction: -1 | 1) {
    if (!adapter || !anchor || !loadPage) return;
    const target = adapter.queryForAnchor(base, shifted(anchor, direction), pageConfig);
    pages.get(JSON.stringify(target))?.ensureLoaded();
  }
  useLayoutEffect(() => {
    for (const [id, page] of cache) {
      if (!pages.has(id)) {
        page.cancel();
        cache.delete(id);
      }
    }
    for (const [id, page] of pages) {
      page.configure(config, page === store ? positions : undefined);
      cache.set(id, page);
    }
  }, [cache, pages, config, store, positions]);
  useEffect(
    () => () => {
      for (const page of cache.values()) page.cancel();
    },
    [cache]
  );
  const { loading, error, total, hasMore } = data;
  const [progress, setProgress] = useState(0);
  const [delayed, setDelayed] = useState(false);
  const busy = loading && (!config.loadingDelayMs || delayed);
  const [overdue, setOverdue] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const threadAnchor = useRef<ReturnType<typeof captureThreadRow>>(undefined);
  const scrollAnchor = useRef<{ height: number; top: number } | null>(null);
  useImperativeHandle(props.ref, () => store, [store]);
  useLayoutEffect(() => {
    if (items) store.syncVisibleItems(items);
  }, [store, items]);
  useEffect(() => {
    setProgress(0);
    setSelected(null);
    if (loadPage) store.ensureLoaded();
  }, [store]);
  const interval = resolve(config.pollIntervalMs, query) ?? 0;
  useEffect(() => (interval > 0 ? store.watch(polling) : undefined), [store, polling, interval > 0]);
  useEffect(() => {
    if (!loading) {
      setDelayed(false);
      setOverdue(false);
      return;
    }
    const show = config.loadingDelayMs ? setTimeout(() => setDelayed(true), config.loadingDelayMs) : undefined;
    const late = setTimeout(() => setOverdue(true), Math.max(600, config.loadingWindowMs ?? 3000));
    return () => {
      clearTimeout(show);
      clearTimeout(late);
    };
  }, [loading, config.loadingDelayMs, config.loadingWindowMs]);
  useEffect(() => {
    if (error) latest.current.onError?.(error);
  }, [error]);
  const groups = useMemo(
    () => {
      const groupBy = config.groupBy;
      return groupSmartListItems(data.items, groupBy ? item => groupBy.call(config, item, query) : null);
    },
    [data.items, config.groupBy, key]
  );
  const horizontal = resolve(config.orientation, query) === 'horizontal';
  const reversed = resolve(config.listFlow, query) === 'reverse';
  const fullscreen = presentation === 'fullscreen';
  const stepper = useMemo(
    () =>
      new FiniteStepper({
        items: store.itemsSnapshot,
        total: () => store.current().total,
        hasMore: () => store.current().hasMore,
        loading: () => store.current().loading,
        markDirty: () => {}
      }),
    [store]
  );
  if (!fullscreen) stepper.setEmptyCursor(false, { notify: false });
  const initialIndex = config.pagination?.initialIndex;
  const startAtItem = selected === null && horizontal && !adapter && data.items.length > 0
    && initialIndex != null && Number.isFinite(initialIndex);
  // The server total can exceed the first loaded page.
  stepper.setIndex(startAtItem ? Math.min(initialIndex, data.items.length - 1) : selected ?? 0, { notify: false });
  const cursor = stepper.state();
  const completed = stepper.canUseEmptyCursor();
  const pagination = config.pagination;
  const configured = typeof pagination?.mode === 'function' ? pagination.mode(cursor.item, query) : pagination?.mode;
  const retained = !adapter && !!resolve(pagination?.retainFullscreen, query) && !!configured && configured !== 'scroll';
  const paging = retained && !fullscreen ? 'scroll' : configured;
  const rating = !completed && paging === 'rating-stars' ? pagination?.ratingBarConfig?.(cursor.item, query) : null;
  const ratingValue = rating && pagination?.ratingBarValue?.(cursor.item, query);
  const ratingId = rating && cursor.item != null ? store.id(cursor.item, cursor.index) : null;
  const pendingRating = useRef<RatingRequest | null>(null);
  useLayoutEffect(() => () => {
    clearTimeout(pendingRating.current?.timer);
    pendingRating.current = null;
  }, [store, fullscreen, paging, cursor.index, ratingId, rating?.subjectKey, rating?.readonly, rating?.showCommit]);
  const label =
    groups.find((group) => group.startIndex <= cursor.index && group.startIndex + group.items.length > cursor.index)
      ?.label ||
    resolve(config.emptyStickyLabel, query) ||
    '';
  const [scrollable, setScrollable] = useState(false);
  const initialLoading = loading && !data.items.length;
  const emptyError = !initialLoading && !data.items.length && props.emptyError !== undefined
    ? props.emptyError
    : error ? 'content.load.error.title' : null;
  const currentQuery = store.currentQuery();
  const selectMode = !!resolve(config.selectMode, currentQuery);
  useEffect(() => {
    latest.current.onStateChange?.({
      items: data.items,
      groups,
      total,
      query: currentQuery,
      currentView: view,
      loading,
      hasMore,
      progress,
      initialLoading,
      loadingProgress: overdue ? 1 : 0,
      loadingOverdue: overdue,
      scrollable,
      stickyLabel: label,
      cursorIndex: cursor.index,
      cursorTotal: cursor.total,
      cursorProgress: cursor.progress,
      cursorCanPrev: cursor.canPrev,
      cursorCanNext: cursor.canNext
    });
  }, [data, store, progress, selected, overdue, scrollable, label]);
  function select(item: T, sourceEvent?: Event, context?: Partial<SmartListItemSelectEvent<T, F>>, index?: number) {
    latest.current.onItemSelect?.({
      item,
      sourceItem: store.sourceFor(item, index),
      query: currentQuery,
      currentView: view,
      currentViewMode: mode,
      selectMode,
      sourceEvent,
      ...context
    });
  }
  const calendar = useMemo<CalendarCardModel<T, F> | null>(() => {
    if (!adapter || !anchor || !pageConfig || mode === 'list') return null;
    const page = adapter.buildPage({ anchor, query, items: data.items, viewConfig: pageConfig, trackByKey: store.id });
    return {
      mode,
      pages: [page],
      config: pageConfig,
      query,
      variant: resolve(config.calendarVariant, query) ?? 'default',
      touching: false,
      onItemSelect: select
    };
  }, [store, data.items, pageConfig, config.calendarVariant, selectMode]);
  async function advance(direction: -1 | 1, rated?: RatingRequest) {
    if (adapter && anchor) {
      setOffset({ scope, anchor: shifted(anchor, direction) });
      return;
    }
    const next = cursor.index + (rated ? 1 : stepper.deltaFor(direction, resolve(pagination?.step, query) ?? 'item', pageSize));
    if (next >= store.visibleItemCount() && store.current().hasMore) await store.loadMore();
    if (fullscreen && latest.current.presentation !== 'fullscreen') return;
    if (rated && pendingRating.current !== rated) return;
    if (completed) stepper.setEmptyCursor(false, { notify: false });
    const target = Math.max(0, Math.min(next, store.itemsSnapshot().length - 1));
    setSelected(target);
    if (!fullscreen)
      host.current
        ?.querySelector('[data-smart-list-index="' + target + '"]')
        ?.scrollIntoView?.({ block: 'nearest', inline: 'start' });
  }
  async function commitRating({ score, ratingSnapshot }: { score: number; ratingSnapshot?: RatingSnapshot }) {
    if (cursor.item == null) return;
    const request: RatingRequest = {};
    clearTimeout(pendingRating.current?.timer);
    pendingRating.current = request;
    try {
      await pagination?.onRatingSelect?.(cursor.item, score, query, ratingSnapshot);
    } catch (error) {
      if (pendingRating.current === request) latest.current.onError?.(error);
      return;
    }
    if (pendingRating.current !== request || !fullscreen || adapter) return;
    // Keep the submitted score visible briefly, matching the fullscreen card transition.
    request.timer = setTimeout(() => {
      if (stepper.canMoveToEmptyCursor()) {
        stepper.setEmptyCursor(true, { notify: false });
        setSelected(stepper.cursorTotal());
      } else {
        void advance(1, request);
      }
    }, 120);
  }
  const autoplay = resolve(pagination?.autoplayMs, query);
  useEffect(() => {
    if (!autoplay || autoplay <= 0 || loading || !cursor.canNext) return;
    const timer = setTimeout(() => void advance(1), autoplay);
    return () => clearTimeout(timer);
  }, [autoplay, loading, cursor.canNext, selected, store]);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const previous = !!adapter || cursor.canPrev;
  const next = !!adapter || cursor.canNext;
  const actions = (
    <span className="smart-list__sticky-actions">
      {([-1, 1] as const).map((direction) => (
        <button
          key={direction}
          className="smart-list__sticky-action-btn"
          type="button"
          disabled={direction < 0 ? !previous : !next}
          aria-label={t(direction < 0 ? 'calendar.period.previous.aria' : 'calendar.period.next.aria')}
          data-guide-field={direction < 0 ? 'pagination-prev' : 'pagination-next'}
          onPointerEnter={() => preload(direction)}
          onFocus={() => preload(direction)}
          onClick={() => void advance(direction)}
        >
          <Icon name={direction < 0 ? 'chevron_left' : 'chevron_right'} />
        </button>
      ))}
    </span>
  );

  useLayoutEffect(() => {
    const port = host.current;
    if (!port || !reversed || !config.trackBy || config.loadTriggerEdge === 'start') return;
    // Capture at page completion so scrolling during a slow read is respected.
    store.beforeAppend = () => { threadAnchor.current = captureThreadRow(port); };
    return () => { store.beforeAppend = undefined; };
  }, [store, reversed, config.trackBy, config.loadTriggerEdge]);

  function measure(node: HTMLDivElement, allowLoad: boolean) {
    const range = horizontal ? node.scrollWidth - node.clientWidth : node.scrollHeight - node.clientHeight;
    const position = horizontal ? Math.abs(node.scrollLeft) : Math.abs(node.scrollTop);
    setScrollable(range > 0);
    setProgress(range > 0 ? Math.min(1, position / range) : 0);
    const distance = config.loadTriggerEdge === 'start' ? position : range - position;
    if (allowLoad && hasMore && !loading && !error && distance <= (config.preloadOffsetPx ?? 80)) {
      if (store.mergeStrategy === 'prepend') scrollAnchor.current = { height: node.scrollHeight, top: node.scrollTop };
      void store.loadMore();
    }
  }
  useLayoutEffect(() => {
    const node = host.current;
    if (!node) return;
    let frame: number | undefined;
    const cancelReveal = () => {
      if (frame !== undefined) cancelAnimationFrame(frame);
    };
    const thread = threadAnchor.current;
    threadAnchor.current = undefined;
    if (thread) {
      const restore = () => {
        let row: HTMLElement | null = thread.element;
        if (row.parentElement !== node || row.dataset.smartListAnchor !== thread.key) {
          const index = positions.byKey.get(thread.key);
          row = node.querySelector<HTMLElement>(`:scope > [data-smart-list-index="${index}"]`);
          if (row?.dataset.smartListAnchor !== thread.key) return;
        }
        const delta = row.getBoundingClientRect().top - threadTop(node) - thread.offset;
        if (Math.abs(delta) > 0.5) node.scrollTop += delta;
        measure(node, false);
      };
      if (typeof requestAnimationFrame === 'function') {
        frame = requestAnimationFrame(() => { frame = requestAnimationFrame(restore); });
      } else restore();
    } else if (startAtItem) {
      setSelected(cursor.index);
      if (!fullscreen) {
        node.querySelector('[data-smart-list-index="' + cursor.index + '"]')
          ?.scrollIntoView?.({ block: 'nearest', inline: 'start', behavior: 'instant' });
      }
    } else if (scrollAnchor.current) {
      const anchor = scrollAnchor.current;
      scrollAnchor.current = null;
      const reveal = Math.max(0, Number(config.prependRevealPx) || 0);
      if (config.prependRestoreMode === 'native') {
        // Let the browser anchor the old row before revealing any new content.
        const apply = () => {
          if (host.current !== node) return;
          if (reveal) node.scrollTop = Math.max(0, node.scrollTop - reveal);
          measure(node, false);
        };
        if (typeof requestAnimationFrame === 'function') {
          frame = requestAnimationFrame(() => { frame = requestAnimationFrame(apply); });
        } else apply();
      } else {
        node.scrollTop = Math.max(0, anchor.top + node.scrollHeight - anchor.height - reveal);
      }
    } else if ((config.initialScrollAnchor ?? (config.loadTriggerEdge === 'start' ? 'end' : 'start')) === 'end'
      && data.items.length <= firstSize) node.scrollTop = node.scrollHeight;
    measure(node, false);
    if (!globalThis.IntersectionObserver) return cancelReveal;
    const visible = new Set<number>();
    let active = true;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!active) return;
        for (const entry of entries) {
          const index = Number((entry.target as HTMLElement).dataset.smartListIndex);
          if (entry.isIntersecting) visible.add(index);
          else visible.delete(index);
        }
        const indices = [...visible].sort((a, b) => a - b);
        if (indices.length && !fullscreen) setSelected(indices[0]);
        latest.current.onViewportItemsChange?.(indices.map((i) => data.items[i]));
      },
      { root: node }
    );
    node.querySelectorAll('[data-smart-list-index]').forEach((row) => observer.observe(row));
    return () => {
      active = false;
      cancelReveal();
      observer.disconnect();
    };
  }, [data.items, horizontal, fullscreen]);
  const layout = resolve(config.listLayout, query) ?? 'stack';
  const desktop = resolve(config.desktopColumns, query);
  const phone = resolve(config.mobileColumns, query);
  const min = config.minColumnWidth === undefined ? '280px' : resolve(config.minColumnWidth, query);
  const compact = horizontal && resolve(config.compactHorizontal, query);
  const listClass = [
    'smart-list smart-list--list',
    'smart-list--' + layout,
    'smart-list--presentation-' + presentation,
    'smart-list--snap-' + (resolve(config.snapMode, query) ?? 'none'),
    horizontal && 'smart-list--horizontal',
    compact && 'smart-list--compact-horizontal',
    resolve(config.mobileStepper, query) && 'smart-list--mobile-stepper',
    reversed && 'smart-list--flow-reverse',
    desktop && 'smart-list--desktop-columns-' + desktop,
    phone && 'smart-list--mobile-columns',
    min && desktop !== 1 && !horizontal && 'smart-list--adaptive-columns',
    cssClasses(resolve(config.containerClass, query))
  ]
    .filter(Boolean)
    .join(' ');
  function content(item: T, index: number, groupLabel: string, preview = false) {
    return renderItem?.(item, index, {
      groupLabel,
      sourceItem: store.sourceFor(item, index),
      query: currentQuery,
      presentation,
      renderState: fullscreen ? preview ? 'default' : 'active' : 'list',
      imagesEnabled: !preview,
      selectMode,
      selectItem: event => { if (!preview) select(item, event, undefined, index); }
    });
  }
  function row(item: T, index: number, group: string, preview = false) {
    const detail = config.detailCard;
    return (
      <div
        key={rowKeys[index]}
        data-smart-list-index={index}
        data-group-label={group || undefined}
        data-smart-list-anchor={rowKeys[index]}
        className="smart-list__item-shell"
        role={!preview && props.onItemSelect ? 'button' : undefined}
        tabIndex={!preview && props.onItemSelect ? 0 : undefined}
        onKeyDown={!preview && props.onItemSelect ? (event) => {
          if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) {
            event.preventDefault();
            select(item, event.nativeEvent, undefined, index);
          }
        } : undefined}
        onClick={
          !preview && props.onItemSelect
            ? (event) => {
                const control = (event.target as Element).closest('button,a,input,select,textarea,[role=button],[data-ui=app-menu]');
                if (control === event.currentTarget) select(item, event.nativeEvent, undefined, index);
              }
            : undefined
        }
      >
        {renderItem ? (
          content(item, index, group, preview)
        ) : detail ? (
          <DetailCard
            card={detail.data(item)}
            imagePosition={
              detail.imagePosition === 'end' || (detail.imagePosition === 'alternate' && index % 2 === 1)
                ? 'end'
                : 'start'
            }
          />
        ) : null}
      </div>
    );
  }
  const outsideHeader = horizontal && paging === 'arrows' && resolve(pagination?.headerControls, query);
  const header = config.showStickyHeader !== false && !(emptyError && !data.items.length);
  const sticky = header && (label || paging === 'arrows' || fullscreen) ? (
    <div className={'smart-list__sticky smart-list__sticky--list-header ' + cssClasses(resolve(config.stickyHeaderClass, query))}>
      <span className="smart-list__sticky-label">{label}</span>
      {(paging === 'arrows' || fullscreen) && actions}
    </div>
  ) : null;
  const readError = emptyError && (
    <>
      <SmartListEmptyState label={emptyError} tone="error" />
      {!!error && loadPage && <button type="button" onClick={() => void (data.items.length ? store.loadMore() : store.reload())}>
        {t('try.again')}
      </button>}
    </>
  );
  const footerHeight = resolve(config.footerSpacerHeight, query);
  const bar = config.headerProgress;
  const ring = resolve(bar?.kind, query) === 'load-ring';
  return (
    <div data-ui="app-smart-list" className={props.className} aria-busy={loading}>
      <div className={'smart-list__surface smart-list__surface--' + presentation
        + (retained ? ' smart-list__surface--retained-fullscreen' : '')
        + (horizontal ? ' smart-list__surface--horizontal' : '')
        + (compact ? ' smart-list__surface--compact-horizontal' : '')}>
        <div className="smart-list__stage">
          <div className="smart-list__stage-list-shell">
            {!calendar && outsideHeader && sticky}
            {calendar ? (
              <div
                className="smart-list__page-shell"
                onTouchStart={(e) => {
                  const touch = e.touches[0];
                  swipe.current = e.touches.length === 1 ? { x: touch.clientX, y: touch.clientY } : null;
                }}
                onTouchMove={(e) => {
                  const start = swipe.current;
                  if (!start || e.touches.length !== 1 || mode === 'timeline') return;
                  const dx = e.touches[0].clientX - start.x;
                  if (Math.abs(dx) > Math.max(8, Math.abs(e.touches[0].clientY - start.y))) preload(dx < 0 ? 1 : -1);
                }}
                onTouchCancel={() => {
                  swipe.current = null;
                }}
                onTouchEnd={(e) => {
                  const start = swipe.current;
                  swipe.current = null;
                  if (!start || mode === 'timeline') return;
                  const touch = e.changedTouches[0];
                  const dx = touch.clientX - start.x;
                  if (Math.abs(dx) > Math.max(32, Math.abs(touch.clientY - start.y) * 1.5))
                    void advance(dx < 0 ? 1 : -1);
                }}
              >
                <CalendarCard<T, F> model={calendar} renderItem={renderItem && ((item, index) => content(item, index, ''))}>
                  {config.showStickyHeader !== false && (
                    <div className="smart-list__sticky smart-list__sticky--page">
                      <span className="smart-list__sticky-label">{calendar.pages[0].label}</span>
                      {actions}
                    </div>
                  )}
                </CalendarCard>
              </div>
            ) : (
              <div
                className={listClass}
                ref={host}
                onScroll={event => measure(event.currentTarget, true)}
                style={
                  {
                    '--smart-list-desktop-columns': desktop,
                    '--smart-list-mobile-columns': phone,
                    '--smart-list-min-column-width': min,
                    '--smart-list-scroll-padding-top': resolve(config.scrollPaddingTop, query)
                  } as CSSProperties
                }
              >
                {!outsideHeader && sticky}
                {completed ? (
                  <div className="smart-list__fullscreen-empty">
                    <h4>{t(resolve(config.emptyLabel, query) ?? 'No cards available')}</h4>
                    <p>{t(resolve(config.emptyDescription, query) ?? 'Wait for more cards to load or adjust the current filter.')}</p>
                  </div>
                ) : fullscreen
                  ? cursor.item != null && (
                    <div className="smart-list__fullscreen-surface">
                      {[2, 1, 0].map(offset => {
                        const index = cursor.index + offset;
                        const item = data.items[index];
                        if (item == null) return null;
                        const preview = offset > 0;
                        return <div key={rowKeys[index]} inert={preview} aria-hidden={preview || undefined}
                          className={'smart-list__fullscreen-card ' + (preview
                            ? 'smart-list__fullscreen-card--preview smart-list__fullscreen-card--slot-' + offset
                            : 'smart-list__fullscreen-card--active')}>
                          <div className="smart-list__fullscreen-card-content">{row(item, index, label, preview)}</div>
                        </div>;
                      })}
                    </div>
                  )
                  : groups.map((group, i) => {
                      const marker =
                        group.label &&
                        showSmartListGroupMarker(config, {
                          group, groupIndex: i, scrollable, totalGroups: groups.length
                        }, header, () => query) ? (
                          <div
                            className={
                              'smart-list__group-marker ' + cssClasses(resolve(config.groupMarkerClass, query))
                            }
                          >
                            {group.label}
                          </div>
                        ) : null;
                      return (
                        <Fragment key={group.label + ':' + i}>
                          {!reversed && marker}
                          {group.items.map((item, k) => row(item, group.startIndex + k, group.label))}
                          {reversed && marker}
                        </Fragment>
                      );
                    })}
                {hasMore && !loading && !fullscreen && (
                  <button type="button" className="smart-list__more" onClick={() => void store.loadMore()}>
                    {t('next')}
                  </button>
                )}
                {readError}
                {!loading && !emptyError && !data.items.length && config.showEmptyState !== false && (
                  <SmartListEmptyState
                    label={resolve(config.emptyLabel, query)}
                    description={resolve(config.emptyDescription, query)}
                    placement={config.emptyPlacement}
                  />
                )}
                {footerHeight != null && <div className="smart-list__footer-spacer" aria-hidden style={{height:footerHeight}}/>}
              </div>
            )}
            {calendar && readError}
            {rating && (
              <Rate
                key={ratingId}
                config={ratingValue == null ? rating : {...rating, value:ratingValue}}
                onScoreSelect={commitRating}
              />
            )}
          </div>
        </div>
        {horizontal && cursor.total > 1 && <div className="smart-list__horizontal-dots" aria-hidden>
          {Array.from({ length: cursor.total }, (_, index) =>
            <span key={index} className={'smart-list__horizontal-dot' + (index === cursor.index ? ' is-active' : '')} />)}
        </div>}
        {(resolve(bar?.enabled, query) ?? !!config.loadingDelayMs) && (!ring || initialLoading) && (
          <div
            className={
              'smart-list__header-progress-shell' + (ring ? ' smart-list__header-progress-shell--centered' : '')
            }
          >
            <Indicator
              kind={ring ? 'load-ring' : 'bar'}
              tone={resolve(bar?.tone, query)}
              placement={resolve(bar?.placement, query) ?? 'inline'}
              state={resolve(bar?.state, query) === 'inactive' ? 'inactive' : busy || ring ? 'loading' : error ? 'error' : 'scrolling'}
              durationMs={config.loadingWindowMs}
              position={busy || ring ? undefined : fullscreen ? cursor.progress : progress}
            />
          </div>
        )}
      </div>
    </div>
  );
}
