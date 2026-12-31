import { firstVisibleRow, scrollPadding, stickyGroupLabel, visiblePageLabel } from './smart-list-surface';
import { groupSmartListItems, showSmartListGroupMarker } from '../../../../../common/src/lib/components/smart-list/smart-list-groups';
import { isMobileViewport } from '@fssrepository/myscoutee-components/foundation';
import { UI_TRANSLATIONS } from '@fssrepository/myscoutee-components/foundation';
import { SmartListEmptyStateComponent } from './smart-list-empty-state.component';
import { clampProgress } from '../../../../../common/src/lib/foundation/utils/number-utils';
import { UiDateUtils } from '@fssrepository/myscoutee-components/foundation';
import { UI_LIST_DEFAULTS } from '../../foundation/list/list-defaults';
import type { RatingSnapshot } from '../../../../../common/src/lib/foundation/utils/rating';
import { CommonModule } from '@angular/common';
import {
  AfterViewInit,
  afterNextRender,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  Input,
  Injector,
  NgZone,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
  TemplateRef,
  ViewChild,
  inject
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { firstValueFrom, type Observable } from 'rxjs';

import { IndicatorComponent } from '../indicator/indicator.component';
import type { IndicatorBarConfig, IndicatorPlacement } from '../indicator/index';
import { DetailCardComponent } from './card/detail-card/index';
import { CalendarCardComponent as SmartListPageCardComponent } from './card/calendar-card/calendar-card.component';
import { GUIDE_CONTEXT } from '../dialog/tour/tour-context';
import { AppMenuDispatcher } from '../menu/menu-dispatcher.service';
import { AppMenuOutletComponent } from '../menu/outlet/menu-outlet.component';
import type {
  AppMenuDispatchState,
  AppMenuItem,
  AppMenuItemSelectEvent,
  AppMenuRateConfig
} from '../menu/index';
import {
  type AnySmartListPageAdapter,
  type SmartListPage,
  type SmartListPageCardModel,
  type SmartListPageMode
} from './smart-list-page.adapter';
import { SmartListCalendarAdapter } from '../../../../../common/src/lib/components/smart-list/smart-list-calendar.adapter';
import { SmartListTimelineAdapter } from '../../../../../common/src/lib/components/smart-list/smart-list-timeline.adapter';
import {
  compareSmartListLocalSortKeys,
  smartListLocalSortKeyFromItem
} from '../../../../../common/src/lib/components/smart-list/smart-list-local-sort';
import {
  smartListItemByIdentity,
  smartListItemKeyFromItem
} from '../../../../../common/src/lib/components/smart-list/smart-list-item-key';
import {
  InfiniteStepper as Stepper,
  type InfiniteStepperLoadOptions as StepperLoadOptions,
  type InfiniteStepperSnapshot as StepperSnapshot,
  type InfiniteStepperSurfaceState as StepperSurfaceState
} from '../../../../../common/src/lib/components/smart-list/infinite-stepper';
import { FiniteStepper } from '../../../../../common/src/lib/components/smart-list/finite-stepper';
import { UiPollCoordinator } from '../../scheduler/ui-poll-coordinator';
import { UiTaskScheduler } from '../../../../../common/src/lib/scheduler/ui-task-scheduler';
import { I18nPipe } from '@fssrepository/myscoutee-components/foundation';
import type {
  ListQuery,
  PageResult,
  SmartListCacheableConfig,
  SmartListConverter,
  SmartListCursorState,
  SmartListFilters,
  SmartListClassValue,
  SmartListConfig,
  SmartListGroup,
  SmartListHeaderProgressState,
  SmartListInitialScrollAnchor,
  SmartListItemMenuContext,
  SmartListItemMenuRequest,
  SmartListItemRenderState,
  SmartListItemSelectEvent,
  SmartListItemTemplateContext,
  SmartListLoadTriggerEdge,
  SmartListLoadPage,
  SmartListMergeStrategy,
  SmartListOrientation,
  SmartListPaginationMode,
  SmartListPaginationStep,
  SmartListPresentation,
  SmartListPrependRestoreMode,
  SmartListRefreshEvent,
  SmartListSortableConfig,
  SmartListStateChange,
  SmartListViewMode
} from '../../../../../common/src/lib/components/smart-list/smart-list.types';

interface RowPosition {
  index: number;
  groupIndex: number;
}

interface RowChange<T> extends RowPosition {
  next: T;
}

interface ReverseAppendAnchor {
  element: HTMLElement;
  anchorKey: string;
  offsetTop: number;
}

@Component({
  selector: 'app-smart-list',
  standalone: true,
  imports: [
    CommonModule,
    MatIconModule,
    IndicatorComponent,
    AppMenuOutletComponent,
    SmartListPageCardComponent,
    DetailCardComponent,
    SmartListEmptyStateComponent,
    I18nPipe
  ],
  providers: [AppMenuDispatcher],
  templateUrl: './smart-list.component.html',
  styleUrl: '../../../../../common/src/lib/components/smart-list/app-smart-list.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class SmartListComponent<T, TFilters extends SmartListFilters = SmartListFilters> implements AfterViewInit, OnChanges, OnDestroy {
  private readonly i18n = inject(UI_TRANSLATIONS);

  private static readonly DEFAULT_LOADING_DELAY_MS = 0;
  private readonly defaults = inject(UI_LIST_DEFAULTS);
  private static readonly DEFAULT_MOBILE_PAGE_SIZE_CAP = 6;
  private static readonly QUICK_COMPLETE_THRESHOLD_MS = 120;
  private static readonly HOSTED_FULLSCREEN_STACK_SIZE = 3;
  private static readonly HOSTED_FULLSCREEN_PAGE_CURL_DURATION_MS = 420;
  private static readonly LIST_SNAP_SETTLE_DELAY_MS = 250;
  private static readonly LIST_SNAP_SETTLE_GUARD_MS = 280;
  private static readonly PAGINATION_RATING_MENU_ID = 'smart-list-pagination-rating';
  private static readonly PAGINATION_RATING_ITEM_ID = 'pagination-rating';
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly explanationGuide = inject(GUIDE_CONTEXT);
  protected readonly itemTemplateInjector = inject(Injector);
  private readonly itemMenuDispatcher = inject(AppMenuDispatcher);
  private readonly pollCoordinator = inject(UiPollCoordinator);
  private restoreAnchorSequence = 0;
  private readonly ngZone = inject(NgZone);

  @ViewChild('scrollHost', { read: ElementRef })
  private scrollHostRef?: ElementRef<HTMLDivElement>;

  @ViewChild('paginationMenuOutlet')
  private paginationMenuOutlet?: AppMenuOutletComponent<string, unknown>;

  @Input() config: SmartListConfig<T, TFilters> & {
    /** Optional alternate identity for rows whose track key differs from the server ID. */
    lookupKey?: (item: T) => string | undefined;
  } = {};
  /** Read failure supplied by the owning store; replaces empty content without reloading. */
  @Input() emptyError: string | null = null;
  @Input() loadPage: SmartListLoadPage<T, TFilters> | null = null;
  @Input() itemTemplate: TemplateRef<SmartListItemTemplateContext<T, TFilters>> | null = null;
  @Input() fullscreenItemTemplate: TemplateRef<SmartListItemTemplateContext<T, TFilters>> | null = null;
  @Input() query: Partial<ListQuery<TFilters>> | null = null;
  @Input() presentation: SmartListPresentation = 'list';

  @Output() readonly stateChange = new EventEmitter<SmartListStateChange<T, TFilters>>();
  /** Items intersecting the native scroll viewport, including partially visible pages. */
  @Output() readonly viewportItemsChange = new EventEmitter<readonly T[]>();
  private viewportItems: readonly T[] = [];
  @Output() readonly viewChange = new EventEmitter<string>();
  @Output() readonly itemSelect = new EventEmitter<SmartListItemSelectEvent<T, TFilters>>();
  @Output() readonly menuItemSelect = new EventEmitter<AppMenuItemSelectEvent<string, unknown>>();
  @Output() readonly refresh = new EventEmitter<SmartListRefreshEvent<T, TFilters>>();

  protected items: T[] = [];
  protected groups: SmartListGroup<T>[] = [];
  private renderedGroups?: {
    groups: SmartListGroup<T>[];
    selectMode: boolean;
    imagesEnabled: boolean;
    rows: ReturnType<SmartListComponent<T, TFilters>['prepareRows']>;
  };
  protected prependRestoreSpacerAnchorKey: string | null = null;
  protected prependRestoreSpacerId: string | null = null;
  protected prependRestoreSpacerHeight = 0;
  protected pages: SmartListPage[] = [];
  protected stickyLabel = '';
  protected stickyHeaderHeightPx = 0;
  protected autoFooterSpacerHeightPx = 0;
  protected loading = false;
  private loadFailed = false;
  protected initialLoading = true;
  protected suppressListSnapNearEnd = false;
  protected horizontalListScrollInProgress = false;

  private total = 0;
  private lookupPositions?: Map<string, number>;
  private readonly rowByKey = new Map<string, RowPosition>();
  private resolvedListTrackKeys: Array<string | number> = [];
  private fallbackTrackKeyByObject = new WeakMap<object, string>();
  private sourceItemByIdentity = new Map<string, unknown>();
  private pendingPollReads = 0;
  private readonly pendingConversions = new WeakMap<readonly T[], () => void>();
  private resolvedListTrackKeyByObject = new WeakMap<object, string | number>();
  private fallbackTrackKeySequence = 0;
  private converterContext: unknown = null;

  totalItemCount(): number {
    return this.total;
  }

  protected onDispatchedMenuItemSelect(event: AppMenuItemSelectEvent<string, unknown>): void {
    this.menuItemSelect.emit(event);
  }

  protected onMenuOutletItemSelect(event: AppMenuItemSelectEvent<string, unknown>): void {
    if (this.isPaginationRatingMenuSelect(event)) {
      const score = Number(event.value);
      if (Number.isFinite(score)) {
        this.onPaginationRatingSelect(score, event.ratingSnapshot);
      }
      return;
    }
    this.refreshSurfaceSoon();
    this.onDispatchedMenuItemSelect(event);
  }

  protected dispatchedMenuItems(): readonly AppMenuItem<string, unknown>[] | null {
    const menu = this.itemMenuDispatcher.activeMenu() as AppMenuDispatchState<string, unknown> | null;
    if (!menu) return null;
    if (!this.config.menuItems) return menu.items;
    const itemMenu = this.itemMenuContext(menu.context);
    const query = this.currentQuery();
    const currentItem = itemMenu
      ? smartListItemByIdentity(
          this.items,
          itemMenu.itemId,
          (item, index) => this.cacheTrackKey(item, index, query)
        ) ?? itemMenu.item
      : null;
    return this.config.menuItems?.({
      menu,
      query,
      items: this.items,
      item: currentItem,
      itemId: itemMenu?.itemId ?? null,
      request: itemMenu?.request ?? null
    }) ?? menu.items;
  }

  private itemMenuContext(context: unknown): SmartListItemMenuContext<T> | null {
    if (!context || typeof context !== 'object') {
      return null;
    }
    const candidate = context as Partial<SmartListItemMenuContext<T>>;
    return candidate.menu === 'smart-list-item' && typeof candidate.itemId === 'string'
      ? candidate as SmartListItemMenuContext<T>
      : null;
  }

  protected openItemMenu(item: T, request: SmartListItemMenuRequest): void {
    const itemId = `${request.id ?? ''}`.trim();
    if (!itemId) {
      return;
    }
    const menuId = `smart-list-item:${itemId}`;
    this.itemMenuDispatcher.toggle({
      id: menuId,
      kind: request.kind,
      title: request.title,
      items: request.items,
      context: {
        menu: 'smart-list-item',
        itemId,
        item,
        request
      },
      panelAlign: request.panelAlign,
      panelMode: request.panelMode,
      closeOnSelect: request.closeOnSelect,
      onClose: () => this.refreshSurfaceSoon()
    }, request.triggerElement);
    if (request.panelMode === 'dock' && this.itemMenuDispatcher.isOpen(menuId) && this.presentation !== 'fullscreen') {
      this.revealDockedItemMenuSoon(item);
    }
  }

  menuOpen(): boolean {
    return this.itemMenuDispatcher.activeMenu() !== null;
  }

  isMenuOpen(id: string): boolean {
    return this.itemMenuDispatcher.isOpen(id);
  }

  closeMenu(id?: string): void {
    this.itemMenuDispatcher.close(id);
  }

  @HostListener('window:resize')
  protected onViewportResize(): void {
    this.invalidateRenderedRows();
    this.refreshSurfaceSoon();
    this.syncHorizontalViewportAfterResize();
  }

  private hasMore = true;
  private pageIndex = 0;
  private nextPageCursor: string | null = null;
  private scrollable = false;
  private progress = 0;
  private readonly surfaceProgress = () => this.progress;
  private loadingProgress = 0;
  private loadingOverdue = false;
  private currentViewKey: string | null = null;
  protected currentViewMode: SmartListViewMode = 'list';
  private afterViewInit = false;
  private pendingScrollResetAfterViewInit = false;
  private loadSequence = 0;
  private loadingCounter = 0;
  private pendingRender: { initial: boolean; incoming?: ReadonlySet<T>; finish: () => void } | null = null;
  private loadingStartedAtMs = 0;
  private autoplayTimer: ReturnType<typeof setInterval> | null = null;
  private autoplayPaused = false;
  private loadingInterval: ReturnType<typeof setInterval> | null = null;
  private loadingCompleteTimer: ReturnType<typeof setTimeout> | null = null;
  private suppressVisibleLoadingProgress = false;
  private listSnapSettleTimer: ReturnType<typeof setTimeout> | null = null;
  private listSnapSettleGuardTimer: ReturnType<typeof setTimeout> | null = null;
  private horizontalListScrollEndTimer: ReturnType<typeof setTimeout> | null = null;
  private horizontalCursorScrollLockTargetIndex: number | null = null;
  private horizontalCursorScrollLockTimer: ReturnType<typeof setTimeout> | null = null;
  private suppressListSnapSettle = false;
  private flushScheduled = false;
  private awaitScrollReset = false;
  private awaitScrollResetBaselineTop: number | null = null;
  private awaitScrollResetBaselineReverseDistance: number | null = null;
  private stepperInitialAnchorKey = '';
  private listPageLoadAbortController: AbortController | null = null;
  private stepperPageLoadAbortController: AbortController | null = null;
  private stepperPreloadAbortController: AbortController | null = null;
  private activePageAdapter: AnySmartListPageAdapter<T, TFilters> | null = null;
  private weekCounterViewportPageKey: string | null = null;
  private hostedFullscreenPendingDelta = 0;
  private hostedFullscreenTransitionTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly pollScheduler = new UiTaskScheduler<ListQuery<TFilters>>({
    intervalMs: () => this.resolvedPollIntervalMs(),
    state: () => this.visiblePollQuery(),
    task: ({ state, signal }) => this.pollVisibleItems(state, signal),
    pollCoordinator: this.pollCoordinator,
    pollPriority: 'foreground'
  });

  private suspendSnapReactivation = false;
  private deferSnapReactivationUntilScroll = false;
  private lastResolvedBaseSnapMode: 'none' | 'proximity' | 'mandatory' | null = null;

  private releaseDeferredSnapOnScroll(): void {
    if (!this.suspendSnapReactivation && !this.deferSnapReactivationUntilScroll) {
      return;
    }
    this.suspendSnapReactivation = false;
    this.deferSnapReactivationUntilScroll = false;
    this.cdr.markForCheck();
  }

  protected isTouchingSurface = false;
  private touchStartScrollSnapType: string | null = null;

  protected onSurfaceTouchStart(): void {
    this.isTouchingSurface = true;
    if (this.isHorizontalList()) {
      this.pausePaginationAutoplay();
    }
    this.cdr.markForCheck();

    this.clearListSnapSettleTimers();
    this.stepper.clearSettleTimers();

    const scrollElement = this.scrollHostRef?.nativeElement;
    if (scrollElement) {
      if (this.shouldUseHorizontalMobileStepper() || this.shouldUseTimelineMobileStepper()) {
        return;
      }

      const currentTop = scrollElement.scrollTop;
      const currentLeft = scrollElement.scrollLeft;

      scrollElement.style.scrollBehavior = 'auto';
      if (this.touchStartScrollSnapType === null) {
        this.touchStartScrollSnapType = scrollElement.style.scrollSnapType;
      }
      scrollElement.style.scrollSnapType = 'none';
      scrollElement.scrollTop = currentTop;
      scrollElement.scrollLeft = currentLeft;
      scrollElement.style.scrollBehavior = '';
    }
  }

  protected onSurfaceTouchEnd(): void {
    this.isTouchingSurface = false;
    this.cdr.markForCheck();

    const scrollElement = this.scrollHostRef?.nativeElement;
    if (!scrollElement) {
      this.touchStartScrollSnapType = null;
      return;
    }
    if (!this.shouldUseHorizontalMobileStepper() && !this.shouldUseTimelineMobileStepper()) {
      scrollElement.style.scrollSnapType = this.touchStartScrollSnapType ?? '';
      this.touchStartScrollSnapType = null;
    }

    if (this.currentViewMode === 'list') {
      if (this.isHorizontalList() && !this.shouldUseHorizontalMobileStepper()) {
        this.clearHorizontalListScrollEndTimer();
      }
      if (this.shouldUseHorizontalMobileStepper()) {
        this.touchStartScrollSnapType = null;
        return;
      }
      this.scheduleListSnapSettle(scrollElement);
      return;
    }

    // The remaining modes (month, week and timeline) all use the page surface.
    if (this.usesTimelineViewportScroll(scrollElement)) {
      this.touchStartScrollSnapType = null;
      this.updateTimelineViewportScrollState(scrollElement);
      return;
    }
    this.stepper.scheduleScrollEnd(scrollElement);
  }

  private readonly finiteStepper = new FiniteStepper<T>({
    items: () => this.items,
    total: () => this.total,
    hasMore: () => this.hasMore,
    loading: () => this.loading,
    markDirty: () => {
      this.alignRetainedListToFullscreenCursor();
      this.emitState();
      this.cdr.markForCheck();
    }
  });
  private readonly stepper = new Stepper<
    Date,
    SmartListPage,
    T,
    ListQuery<TFilters>,
    any
  >(
    {
      pageSelector: '.smart-list__page'
    },
    {
      isActive: () => this.isPageMode(),
      isTouchingSurface: () => this.isTouchingSurface,
      scrollElement: () => this.scrollHostRef?.nativeElement ?? null,
      pageAdapter: () => this.activePageAdapter,
      viewConfig: () => this.activePageAdapter?.config(this.config) ?? null,
      baseQuery: () => this.currentBaseQuery(),
      fallbackAnchor: () => UiDateUtils.dateOnly(new Date()),
      trackByKey: item => this.pageTrackKey(0, item),
      cancelPendingPageLoad: () => this.cancelPendingAnchorPageLoad(),
      cancelPendingPreload: () => this.cancelPendingAnchorPreload(),
      loadPage: (anchor, query, options) => {
        void this.loadAnchorPage(anchor, query, false, options);
      },
      preloadPage: (anchor, query) => {
        void this.preloadAnchorPage(anchor, query);
      },
      currentProgress: this.surfaceProgress,
      applySnapshot: snapshot => this.applyPageSnapshot(snapshot),
      applySurfaceState: (state, scrollElement) => this.applyPageSurfaceState(scrollElement, state),
      afterSnapshotApplied: () => this.focusVisibleWeekCounterHourSoon(),
      detectChanges: () => this.cdr.detectChanges(),
      emitState: () => this.emitState(),
      markForCheck: () => this.cdr.markForCheck()
    }
  );

  ngAfterViewInit(): void {
    this.afterViewInit = true;
    this.finishAfterRender();
    if (this.pendingScrollResetAfterViewInit) {
      this.pendingScrollResetAfterViewInit = false;
      this.resetScrollSoon();
    }
    this.refreshSurfaceSoon();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['itemTemplate'] || changes['config']) this.invalidateRenderedRows();
    const nextViewKey = this.resolveViewKey();
    const previousViewKey = this.currentViewKey;
    this.currentViewKey = nextViewKey;
    this.currentViewMode = this.resolveViewMode(nextViewKey);
    this.activePageAdapter = this.isPageMode()
      ? this.pageAdapterForMode(this.currentViewMode as SmartListPageMode)
      : null;

    const pageDataInputsChanged = changes['config'] || changes['loadPage'] || changes['query'];
    if (pageDataInputsChanged) {
      this.clearPageViewCache();
    }

    const nextInitialAnchorKey = this.stepper.initialAnchorKey();
    const initialAnchorChanged = nextInitialAnchorKey !== this.stepperInitialAnchorKey;
    this.stepperInitialAnchorKey = nextInitialAnchorKey;

    if (
      previousViewKey !== this.currentViewKey
      || (initialAnchorChanged && this.isPageMode())
    ) {
      this.stepper.clearSettleTimers();
      this.stepper.suppressSettle = false;
      if (this.isPageMode()) {
        this.stepper.setWindowFocus(this.stepper.initialAnchor(), { useInitialPageIndex: true });
      } else {
        this.stepper.clearWindow();
      }
    }

    if (previousViewKey && previousViewKey !== this.currentViewKey && this.currentViewKey) {
      this.viewChange.emit(this.currentViewKey);
    }

    if (pageDataInputsChanged) {
      this.resetPaginationAutoplay();
      this.resetAndReload();
    }

    if (changes['presentation'] && this.presentation === 'fullscreen') {
      this.syncCursorIndexToVisibleListItem();
    }

    if (!this.shouldUseHostedFullscreenPagination()) {
      if (this.retainsFullscreenView()) this.finishHostedFullscreenTransition();
      else this.resetHostedFullscreenTransition();
    }
  }

  ngOnDestroy(): void {
    // A queued layout frame must not reset a detached port after a view change.
    this.scrollHostRef = undefined;
    this.loadSequence += 1;
    this.listPageLoadAbortController?.abort();
    this.listPageLoadAbortController = null;
    this.pollScheduler.destroy();
    this.stepper.reset();
    this.clearListSnapSettleTimers();
    this.clearHorizontalCursorScrollLock();
    this.clearLoadingAnimation();
    this.clearHostedFullscreenTransitionTimer();
    this.clearPaginationAutoplay();
    this.finiteStepper.destroy();
  }

  public reload(): void {
    this.resetAndReload();
  }

  public refreshVisibleItems(): Promise<void> {
    return this.pollVisibleItems(this.visiblePollQuery());
  }

  public scrollElement(): HTMLDivElement | null {
    return this.scrollHostRef?.nativeElement ?? null;
  }

  public indicatorBarConfig(
    overrides: Partial<IndicatorBarConfig> = {},
    mode: 'surface' | 'cursor' = 'surface'
  ): IndicatorBarConfig {
    const loadingActive = this.isLoadingActive();
    const position = mode === 'cursor'
      ? this.finiteStepper.state().progress
      : this.surfaceProgress();
    return {
      position: loadingActive ? this.loadingProgress : position,
      state: loadingActive
        ? (this.loadingOverdue ? 'loading-overdue' : 'loading')
        : 'scrolling',
      ...overrides
    };
  }

  private hostedIndicator(mode: SmartListPaginationMode) {
    const header = this.config.headerProgress;
    const enabled = header?.enabled !== undefined
      ? this.resolveConfigValue(header.enabled, false)
      : this.resolvedLoadingDelayMs() > 0;
    if (!enabled) return null;
    const kind = this.resolveConfigValue(header?.kind, 'bar');
    if (kind === 'load-ring' && !this.pendingRender?.initial && (!this.initialLoading || this.items.length)) return null;
    const placement = this.resolveConfigValue<IndicatorPlacement>(this.config.headerProgress?.placement, 'inline');
    const state = this.resolveConfigValue<SmartListHeaderProgressState>(this.config.headerProgress?.state, 'active');
    const config = this.indicatorBarConfig({
      tone: this.resolveConfigValue(this.config.headerProgress?.tone, 'default'),
      placement,
      ...(state === 'inactive' ? { state: 'inactive' } : this.loadFailed ? { state: 'error' } : {})
    }, this.presentation === 'fullscreen' && mode !== 'scroll' ? 'cursor' : 'surface');
    if (kind === 'load-ring' || config.state === 'loading' || config.state === 'loading-overdue') {
      config.state = 'loading';
      config.position = undefined;
    }
    return { kind, config, durationMs: this.resolvedLoadingWindowMs() };
  }

  private retainsFullscreenView(mode?: SmartListPaginationMode): boolean {
    return this.currentViewMode === 'list' && this.resolveConfigValue(this.config.pagination?.retainFullscreen, false)
      && (mode ?? this.configuredPaginationMode()) !== 'scroll';
  }

  protected resolvedPaginationMode(mode = this.configuredPaginationMode(), retained = this.retainsFullscreenView(mode)): SmartListPaginationMode {
    return retained && this.presentation !== 'fullscreen' ? 'scroll' : mode;
  }

  private configuredPaginationMode(): SmartListPaginationMode {
    const mode = this.config.pagination?.mode;
    return typeof mode === 'function' ? mode(this.cursorItem(), this.currentQuery()) : mode ?? 'scroll';
  }

  // Config providers can read mutable filters. Resolve them once for the current
  // render so headers, the overlay and both controls see the same cursor state.
  protected listView() {
    const configured = this.configuredPaginationMode();
    const retained = this.retainsFullscreenView(configured);
    const mode = this.resolvedPaginationMode(configured, retained);
    const hosted = this.shouldUseHostedFullscreenPagination(mode);
    const overlay = hosted && this.resolvedFullscreenItemTemplate() !== null;
    const header = this.shouldShowStickyHeader();
    const arrows = mode === 'arrows';
    const sticky = arrows && header && this.resolveConfigValue(this.config.pagination?.headerControls, false);
    const horizontal = this.isHorizontalList();
    const mobileStepper = this.resolvedMobileStepper();
    const list = this.currentViewMode === 'list';
    const stepper = horizontal && mobileStepper && isMobileViewport();
    const columns = list ? this.listColumns() : null;
    const step = arrows && !this.isTimelineMode() ? this.resolvedPaginationStep() : 'item';
    const pageSize = step === 'page' ? this.paginationPageSize(stepper, columns?.desktop) : 1;
    const snap = list ? this.resolvedSnapMode(stepper) : 'none';
    const suspend = !stepper && (this.isTouchingSurface
      || (this.horizontalListScrollInProgress && this.isCompactHorizontalViewport()));
    const renderRows = list && this.groups.length > 0 && !!(this.itemTemplate || this.config.detailCard);
    const renderStack = (overlay || retained) && !!this.resolvedFullscreenItemTemplate();
    const selectMode = (renderRows || renderStack) && this.resolvedSelectMode();
    const stack = renderStack ? this.fullscreenCards(overlay, selectMode) : null;
    const showEmpty = !this.initialLoading && !this.emptyError && this.config.showEmptyState !== false;
    const emptyStack = renderStack && !stack;
    const empty = showEmpty && ((list && !this.groups.length) || emptyStack) ? this.emptyContent(emptyStack) : null;
    const customMarkers = renderRows && this.config.showGroupMarker;
    const markerQuery = customMarkers ? this.currentQuery() : undefined;
    return {
      retained, overlay, header, sticky, horizontal, mobileStepper, stack, empty,
      preparing: this.initialLoading || !!this.pendingRender?.initial,
      incoming: this.pendingRender?.incoming,
      page: list ? null : this.pageCardModel(),
      menuItems: this.dispatchedMenuItems(),
      compact: this.shouldUseCompactHorizontal(horizontal),
      stickyClass: header ? this.resolvedStickyHeaderClass() : null,
      arrows: arrows && !sticky,
      previous: arrows && this.canMovePagination(-1, step, pageSize),
      next: arrows && this.canMovePagination(1, step, pageSize),
      ratingMenu: configured === 'rating-stars' ? this.paginationRatingMenu(hosted, retained) : null,
      indicator: this.hostedIndicator(mode),
      dots: horizontal ? this.horizontalDots() : null,
      columns,
      layout: list ? this.resolvedListLayout() : null,
      reversed: list && this.isReversedListFlow(),
      snap: this.suppressListSnapNearEnd || suspend ? 'none' : snap,
      containerClass: list ? this.resolvedContainerClass() : null,
      scrollPaddingTop: list ? this.resolvedScrollPaddingTop() : null,
      footerHeight: list ? this.resolvedFooterSpacerHeight() : null,
      markerClass: renderRows ? this.resolvedGroupMarkerClass() : null,
      markers: customMarkers ? this.groups.map((group, index) =>
        !!group.label && this.shouldShowGroupMarker(group, index, markerQuery, header)) : null,
      firstMarker: renderRows && !customMarkers && this.shouldShowGroupMarker(this.groups[0], 0, undefined, header),
      rows: renderRows ? this.listRows(!overlay, selectMode) : null
    };
  }

  private canMovePagination(direction: -1 | 1, step: SmartListPaginationStep, pageSize: number): boolean {
    if (this.isTimelineMode()) {
      const scrollElement = this.scrollHostRef?.nativeElement ?? null;
      if (this.pages.length === 1 && scrollElement) {
        return this.canScrollTimelineViewport(direction, scrollElement);
      }
      return this.pages.length > 1 || (this.pages.length > 0 && direction > 0);
    }
    const delta = this.finiteStepper.deltaFor(direction, step, pageSize);
    return delta !== 0 && this.finiteStepper.canMove(delta);
  }

  private dotState?: { indexes: number[]; active: number };

  protected horizontalDots() {
    const { total, index } = this.finiteStepper.state();
    if (total <= 1) return null;
    if (this.dotState?.indexes.length !== total || this.dotState.active !== index) {
      const indexes = this.dotState?.indexes.length === total ? this.dotState.indexes
        : Array.from({ length: total }, (_, offset) => offset);
      this.dotState = { indexes, active: index };
    }
    return this.dotState;
  }

  protected shouldRenderPaginationRatingBar(): boolean {
    return this.resolvedPaginationMode() === 'rating-stars'
      && !!this.config.pagination?.ratingBarConfig?.(this.cursorItem(), this.currentQuery());
  }

  private paginationRatingMenu(hosted: boolean, retained: boolean): AppMenuDispatchState<string, unknown> | null {
    const pagination = this.config.pagination;
    if (!pagination?.ratingBarConfig) return null;
    const item = this.cursorItem();
    const query = this.currentQuery();
    const baseConfig = pagination.ratingBarConfig(item, query);
    if (!baseConfig) return null;
    const value = pagination.ratingBarValue?.(item, query) ?? 0;
    const config: AppMenuRateConfig = hosted || retained ? {
      ...baseConfig,
      label: retained ? null : baseConfig.label,
      presentation: 'fullscreen',
      dock: { enabled: true, state: 'permanent' }
    } : baseConfig;
    return {
      id: SmartListComponent.PAGINATION_RATING_MENU_ID,
      kind: 'select',
      layout: 'row',
      title: null,
      filterable: false,
      items: [{
        id: SmartListComponent.PAGINATION_RATING_ITEM_ID,
        kind: 'rate',
        closeOnSelect: false,
        value: Number.isFinite(value) ? value : 0,
        rateConfig: config,
        context: { menu: SmartListComponent.PAGINATION_RATING_MENU_ID }
      }],
      model: null,
      value: null,
      trigger: null,
      context: { menu: SmartListComponent.PAGINATION_RATING_MENU_ID },
      openUp: false,
      panelAlign: 'auto',
      panelMode: hosted || retained ? 'fixed' : 'dock',
      closeOnSelect: false,
      triggerElement: null,
      triggerRect: null,
      onClose: null
    };
  }

  protected onPaginationPrev(event: Event): void {
    event.stopPropagation();
    this.pausePaginationAutoplay();
    if (this.shouldUseHostedFullscreenPagination()) {
      this.finishHostedFullscreenTransition();
      void this.advanceHostedFullscreenPagination(-1);
      return;
    }
    if (this.isTimelineMode()) {
      this.moveTimelineViewport(-1);
      return;
    }
    void this.moveCursor(this.paginationCursorDelta(-1));
  }

  protected onPaginationNext(event: Event): void {
    event.stopPropagation();
    this.pausePaginationAutoplay();
    if (this.shouldUseHostedFullscreenPagination()) {
      this.finishHostedFullscreenTransition();
      void this.advanceHostedFullscreenPagination(1);
      return;
    }
    if (this.isTimelineMode()) {
      this.moveTimelineViewport(1);
      return;
    }
    void this.moveCursor(this.paginationCursorDelta(1));
  }

  protected onPaginationRatingSelect(score: number, ratingSnapshot?: RatingSnapshot): void {
    if (this.shouldUseHostedFullscreenPagination()) {
      void this.handleHostedFullscreenRatingSelect(score, ratingSnapshot);
      return;
    }
    void this.config.pagination?.onRatingSelect?.(this.cursorItem(), score, this.currentQuery(), ratingSnapshot);
  }

  private isPaginationRatingMenuSelect(event: AppMenuItemSelectEvent<string, unknown>): boolean {
    const context = event.context as { menu?: string } | null | undefined;
    return context?.menu === SmartListComponent.PAGINATION_RATING_MENU_ID
      && event.id === SmartListComponent.PAGINATION_RATING_ITEM_ID;
  }

  public itemsSnapshot(): ReadonlyArray<T> {
    return this.items;
  }

  public visibleItemCount(): number {
    return this.items.length;
  }

  public async preloadNextListPage(options: { force?: boolean } = {}): Promise<boolean> {
    if (
      this.currentViewMode !== 'list'
      || this.loading
      || (!this.hasMore && options.force !== true)
    ) {
      return false;
    }
    const previousItemCount = this.items.length;
    await this.loadNextPage();
    return this.items.length > previousItemCount;
  }

  public findVisibleItem(predicate: (item: T, index: number) => boolean): T | null {
    return this.items.find((item, index) => predicate(item, index)) ?? null;
  }

  public paginationMenuHeightPx(): number {
    return this.shouldRenderPaginationRatingBar()
      ? this.paginationMenuOutlet?.heightPx() ?? 0
      : 0;
  }

  public isPaginationMenuTarget(target: EventTarget | null | undefined): boolean {
    return this.shouldRenderPaginationRatingBar()
      && (this.paginationMenuOutlet?.containsTarget(target) ?? false);
  }

  public cursorState(): SmartListCursorState<T> {
    return this.finiteStepper.state();
  }

  public cursorItem(): T | null {
    return this.finiteStepper.state().item;
  }

  public isLoadingActive(): boolean {
    return !this.suppressVisibleLoadingProgress && (this.loading || this.loadingProgress > 0);
  }

  public isFullscreenPaginationAnimating(): boolean {
    return this.finiteStepper.animating;
  }

  public beginHostedLoading(): void {
    this.startLoadingAnimation();
    this.emitState();
    this.cdr.markForCheck();
  }

  public endHostedLoading(): void {
    this.endLoadingAnimation();
    this.cdr.markForCheck();
  }

  public clearHostedLoading(): void {
    this.clearLoadingAnimation();
    this.emitState();
    this.cdr.markForCheck();
  }

  public replaceVisibleItems(
    items: readonly T[],
    options: { total?: number; hasMore?: boolean; nextCursor?: string | null } = {}
  ): void {
    if (this.currentViewMode !== 'list') {
      return;
    }
    this.acceptConvertedItems(items);
    this.applyVisibleItems(items, options);
  }

  private applyVisibleItems(
    items: readonly T[],
    options: { total?: number; hasMore?: boolean; nextCursor?: string | null },
    retainedPositions?: readonly number[] | number
  ): void {
    this.finiteStepper.setEmptyCursor(false, { notify: false });
    const firstRender = items.length > 0 && (this.initialLoading || this.pendingRender?.initial || !this.items.length);
    this.clearLoadingAnimation();
    this.loading = false;
    this.initialLoading = false;
    this.clearAwaitScrollReset();
    const previousItems = this.items;
    this.items = this.orderSortableItems(items);
    this.syncVisibleSources(previousItems, retainedPositions);
    this.total = Number.isFinite(options.total)
      ? Math.max(this.items.length, Math.trunc(Number(options.total)))
      : this.items.length;
    const computedHasMore = this.items.length < this.total;
    this.hasMore = typeof options.hasMore === 'boolean'
      ? options.hasMore && computedHasMore
      : computedHasMore;
    if (Object.prototype.hasOwnProperty.call(options, 'nextCursor')) {
      this.nextPageCursor = typeof options.nextCursor === 'string' && options.nextCursor.trim()
        ? options.nextCursor.trim()
        : null;
    }
    this.syncGroups();
    this.finiteStepper.syncBounds();
    if (firstRender) {
      this.startLoadingAnimation();
      this.endLoadingAnimation({ initial: true });
    }
    this.emitState();
    this.cdr.markForCheck();
    this.refreshSurfaceSoon();
  }

  public adjustVisibleTotal(delta: number): boolean {
    if (this.currentViewMode !== 'list') {
      return false;
    }
    const numericDelta = Number(delta);
    if (!Number.isFinite(numericDelta)) {
      return false;
    }
    const normalizedDelta = Math.trunc(numericDelta);
    if (normalizedDelta === 0) {
      return false;
    }
    const nextTotal = Math.max(
      this.items.length,
      this.total + normalizedDelta
    );
    if (nextTotal === this.total) {
      return false;
    }
    this.replaceVisibleItems(this.items, {
      total: nextTotal,
      nextCursor: this.nextPageCursor
    });
    return true;
  }

  public syncVisibleItems(
    items: readonly T[],
    options: {
      total?: number;
      hasMore?: boolean;
      nextCursor?: string | null;
      equals?: (current: T, next: T, index: number) => boolean;
      trackBy?: (index: number, item: T) => unknown;
    } = {}
  ): boolean {
    if (this.currentViewMode !== 'list') {
      return false;
    }
    this.acceptConvertedItems(items);
    const nextItems = this.orderSortableItems(items);
    const nextTotal = Number.isFinite(options.total)
      ? Math.max(nextItems.length, Math.trunc(Number(options.total)))
      : nextItems.length;
    const nextComputedHasMore = nextItems.length < nextTotal;
    const nextHasMore = typeof options.hasMore === 'boolean'
      ? options.hasMore && nextComputedHasMore
      : nextComputedHasMore;
    const query = this.currentQuery();
    const adapterEquals = this.cacheableConfig()?.equals;
    const equals = options.equals ?? ((current: T, next: T, index: number) =>
      adapterEquals ? adapterEquals(current, next, index, query) : current === next);
    const sameShape = this.total === nextTotal
      && this.hasMore === nextHasMore
      && this.items.length === nextItems.length
      && this.items.every((item, index) =>
        this.cacheTrackKey(item, index, query, options.trackBy)
          === this.cacheTrackKey(nextItems[index], index, query, options.trackBy)
      );

    if (!sameShape) {
      const currentByKey = new Map(this.items.map((item, index) =>
        [this.cacheTrackKey(item, index, query, options.trackBy), item] as const));
      const reconciledItems = nextItems.map((item, index) => {
        const current = currentByKey.get(this.cacheTrackKey(item, index, query, options.trackBy));
        return current !== undefined && equals(current, item, index) ? current : item;
      });
      this.replaceVisibleItems(reconciledItems, {
        total: nextTotal,
        hasMore: nextHasMore,
        ...(Object.prototype.hasOwnProperty.call(options, 'nextCursor')
          ? { nextCursor: options.nextCursor ?? null }
          : {})
      });
      this.emitRefresh();
      return true;
    }

    let changed = false;
    if (Object.prototype.hasOwnProperty.call(options, 'nextCursor')) {
      const nextCursor = typeof options.nextCursor === 'string' && options.nextCursor.trim()
        ? options.nextCursor.trim()
        : null;
      if (this.nextPageCursor !== nextCursor) {
        this.nextPageCursor = nextCursor;
        changed = true;
      }
    }
    const patchedItems = this.items.map((item, index) => {
      const nextItem = nextItems[index];
      if (nextItem === undefined || equals(item, nextItem, index)) {
        return item;
      }
      changed = true;
      return nextItem;
    });
    if (!changed) {
      return false;
    }
    const previousItems = this.items;
    this.items = patchedItems;
    this.syncVisibleSources(previousItems);
    this.syncGroups();
    this.finiteStepper.syncBounds();
    this.emitState();
    this.emitRefresh();
    this.cdr.markForCheck();
    return true;
  }

  public convertItems<TSource>(sources: readonly TSource[], context?: unknown): T[] {
    const query = this.currentQuery();
    const converter = this.resolvedConverter<TSource>(query);
    if (!converter) {
      return [];
    }
    const items = converter.convertList(sources, this.converterOptions(query, context ?? null));
    // Loaders can convert before their response is accepted. A discarded response
    // must not change the source or context of an already visible card.
    const accept = () => {
      this.converterContext = context ?? null;
      this.invalidateRenderedRows();
      for (const [index, item] of items.entries()) {
        const identity = `${this.cacheTrackKey(item, index, query)}`.trim();
        this.sourceItemByIdentity.set(identity, sources[index]);
      }
    };
    if (this.pendingPollReads > 0) this.pendingConversions.set(items, accept);
    else accept();
    return items;
  }

  private acceptConvertedItems(items: readonly T[]): void {
    const accept = this.pendingConversions.get(items);
    if (accept) {
      this.pendingConversions.delete(items);
      accept();
    }
  }

  public async moveCursor(delta: number): Promise<boolean> {
    if (!Number.isFinite(delta) || delta === 0) {
      return false;
    }
    return this.setCursorIndex(this.finiteStepper.state().index + Math.trunc(delta));
  }

  private resolvedPaginationStep(): SmartListPaginationStep {
    return this.resolveConfigValue(this.config.pagination?.step, 'item');
  }

  private paginationCursorDelta(direction: -1 | 1): number {
    const step = this.resolvedPaginationStep();
    return this.finiteStepper.deltaFor(direction, step, step === 'page' ? this.paginationPageSize() : 1);
  }

  private paginationPageSize(stepper = this.shouldUseHorizontalMobileStepper(), desktop?: string | null): number {
    if (stepper) return 1;
    const columns = Number(desktop === undefined ? this.resolvedDesktopColumns() : desktop);
    if (Number.isFinite(columns) && columns > 0) {
      return Math.max(1, Math.trunc(columns));
    }
    const pageSize = Number(this.currentQuery().pageSize);
    return Number.isFinite(pageSize) && pageSize > 0 ? Math.max(1, Math.trunc(pageSize)) : 1;
  }

  public async setCursorIndex(index: number): Promise<boolean> {
    const normalizedIndex = Math.max(0, Math.trunc(index));
    this.finiteStepper.setIndex(normalizedIndex, { notify: false });
    this.emitState();
    this.cdr.markForCheck();

    while (this.currentViewMode === 'list' && this.items.length <= normalizedIndex && this.hasMore && !this.loading) {
      await this.loadNextPage();
    }

    if (this.currentViewMode === 'list' && this.presentation === 'fullscreen' && this.hasMore && !this.loading) {
      const remaining = this.items.length - (normalizedIndex + 1);
      if (remaining <= SmartListComponent.HOSTED_FULLSCREEN_STACK_SIZE - 1) {
        void this.loadNextPage();
      }
    }

    this.finiteStepper.syncBounds();
    this.scrollHorizontalListItemIntoView(normalizedIndex, 'smooth');
    this.emitState();
    this.cdr.markForCheck();
    return this.finiteStepper.state().index === normalizedIndex;
  }

  protected isPageMode(): boolean {
    return this.currentViewMode === 'month'
      || this.currentViewMode === 'week'
      || this.currentViewMode === 'timeline';
  }

  protected isWeekMode(): boolean {
    return this.currentViewMode === 'week';
  }

  protected isTimelineMode(): boolean {
    return this.currentViewMode === 'timeline';
  }

  protected resolvedContainerClass(): SmartListClassValue {
    return this.resolveConfigValue(this.config.containerClass, null);
  }

  protected resolvedStickyHeaderClass(): SmartListClassValue {
    return this.resolveConfigValue(this.config.stickyHeaderClass, null);
  }

  protected resolvedGroupMarkerClass(): SmartListClassValue {
    return this.resolveConfigValue(this.config.groupMarkerClass, null);
  }

  protected resolvedFooterSpacerHeight(): string | null {
    const configuredHeight = this.resolveConfigValue(this.config.footerSpacerHeight, null);
    if (this.autoFooterSpacerHeightPx <= 0) {
      return configuredHeight;
    }
    const autoHeight = `${this.autoFooterSpacerHeightPx}px`;
    return configuredHeight ? `calc(${configuredHeight} + ${autoHeight})` : autoHeight;
  }

  protected resolvedSelectMode(): boolean {
    return this.resolveConfigValue(this.config.selectMode, false);
  }

  protected resolvedListLayout(): 'stack' | 'card-grid' | 'thread' {
    return this.resolveConfigValue(this.config.listLayout, 'stack');
  }

  protected resolvedOrientation(): SmartListOrientation {
    return this.resolveConfigValue(this.config.orientation, 'vertical');
  }

  protected isHorizontalList(): boolean {
    return this.currentViewMode === 'list' && this.resolvedOrientation() === 'horizontal';
  }

  protected shouldUseCompactHorizontal(horizontal = this.isHorizontalList()): boolean {
    return horizontal && this.resolveConfigValue(this.config.compactHorizontal, false);
  }

  protected resolvedMobileStepper(): boolean {
    return this.resolveConfigValue(this.config.mobileStepper, false);
  }

  protected isReversedListFlow(): boolean {
    return this.resolveConfigValue(this.config.listFlow, 'normal') === 'reverse';
  }

  private resolvedDesktopColumns(value = this.resolveConfigValue(this.config.desktopColumns, null)): string | null {
    if (!Number.isFinite(Number(value))) {
      return null;
    }
    return `${Math.max(1, Math.trunc(Number(value)))}`;
  }

  protected resolvedMobileColumns(): string | null {
    const value = this.resolveConfigValue(this.config.mobileColumns, null);
    if (value == null || `${value}`.trim() === '' || !Number.isFinite(Number(value))) {
      return null;
    }
    return `${Math.max(1, Math.trunc(Number(value)))}`;
  }

  private columns?: { desktop: string | null; mobile: string | null; minWidth: string | null };

  protected listColumns() {
    const desktop = this.resolveConfigValue(this.config.desktopColumns, null);
    const mobile = this.resolvedMobileColumns();
    // Keep deliberate single-column rows and explicit mobile grids. Otherwise
    // use the same container-sized cards everywhere, including narrow popups.
    const defaultWidth = desktop === 1 || mobile !== null ? null : '280px';
    const minWidth = this.config.minColumnWidth === undefined
      ? defaultWidth : this.resolveConfigValue(this.config.minColumnWidth, null);
    const count = this.resolvedDesktopColumns(desktop);
    if (!this.columns || this.columns.desktop !== count || this.columns.mobile !== mobile || this.columns.minWidth !== minWidth) {
      this.columns = { desktop: count, mobile, minWidth };
    }
    return this.columns;
  }

  protected resolvedSnapMode(stepper = this.shouldUseHorizontalMobileStepper()): 'none' | 'proximity' | 'mandatory' {
    const baseSnapMode = this.resolveConfigValue(this.config.snapMode, 'none');
    const snapMode = this.explanationGuide.popupOpen() ? 'none'
      : stepper ? 'mandatory' : baseSnapMode;
    this.trackSnapModeTransition(snapMode);
    return this.deferSnapReactivationUntilScroll ? 'none' : snapMode;
  }

  private trackSnapModeTransition(snapMode: 'none' | 'proximity' | 'mandatory'): void {
    if (this.currentViewMode !== 'list') {
      this.lastResolvedBaseSnapMode = snapMode;
      this.deferSnapReactivationUntilScroll = false;
      return;
    }

    const previousSnapMode = this.lastResolvedBaseSnapMode;
    if (previousSnapMode !== null && previousSnapMode === 'none' && snapMode !== 'none') {
      this.deferSnapReactivationUntilScroll = true;
      this.clearListSnapSettleTimer();
    }
    if (snapMode === 'none') {
      this.deferSnapReactivationUntilScroll = false;
    }
    this.lastResolvedBaseSnapMode = snapMode;
  }

  protected resolvedScrollPaddingTop(): string | null {
    return this.resolveConfigValue(this.config.scrollPaddingTop, null);
  }

  protected shouldShowStickyHeader(): boolean {
    return this.config.showStickyHeader !== false && !(this.emptyError && this.items.length === 0);
  }

  protected onHorizontalWheel(event: WheelEvent): void {
    if (!this.isHorizontalList()) {
      return;
    }
    const target = event.currentTarget as HTMLDivElement | null;
    if (!target) {
      return;
    }
    const maxScrollLeft = Math.max(0, target.scrollWidth - target.clientWidth);
    if (maxScrollLeft <= 1) {
      return;
    }
    if (Math.abs(event.deltaX) <= Math.abs(event.deltaY)) {
      return;
    }
    const rawDelta = event.deltaX;
    const delta = this.normalizedWheelDelta(rawDelta, event.deltaMode, target);
    if (!Number.isFinite(delta) || Math.abs(delta) < 0.5) {
      return;
    }
    const nextScrollLeft = Math.max(0, Math.min(maxScrollLeft, target.scrollLeft + delta));
    if (Math.abs(nextScrollLeft - target.scrollLeft) < 0.5) {
      return;
    }
    this.pausePaginationAutoplay();
    this.beginHorizontalListScroll(target);
    event.preventDefault();
    target.scrollLeft = nextScrollLeft;
    this.syncListScrollState(target, { scheduleSnap: false });
    this.scheduleHorizontalListScrollEnd(target);
  }

  private normalizedWheelDelta(delta: number, deltaMode: number, target: HTMLDivElement): number {
    if (deltaMode === WheelEvent.DOM_DELTA_LINE) {
      return delta * 16;
    }
    if (deltaMode === WheelEvent.DOM_DELTA_PAGE) {
      return delta * target.clientWidth;
    }
    return delta;
  }

  protected onListScroll(event: Event): void {
    const target = event.target as HTMLDivElement;
    const isHorizontal = this.isHorizontalList();
    if (isHorizontal) {
      this.beginHorizontalListScroll(target);
    }
    this.syncListScrollState(target, { scheduleSnap: !isHorizontal });
    if (isHorizontal) {
      this.scheduleHorizontalListScrollEnd(target);
    }
  }

  protected onListScrollEnd(event: Event): void {
    const target = event.target as HTMLDivElement;
    if (this.isHorizontalList()) {
      this.finishHorizontalListScroll(target);
    } else if (this.retainsFullscreenView() && this.presentation === 'list') {
      this.syncCursorIndexToVisibleListItem();
    }
  }

  private syncListScrollState(
    target: HTMLDivElement,
    options: { scheduleSnap?: boolean } = {}
  ): void {
    this.releaseDeferredSnapOnScroll();
    if (this.shouldShowStickyHeader()) {
      this.updateStickyLabel(target.scrollTop);
    } else {
      this.stickyHeaderHeightPx = 0;
    }
    this.updateListSnapNearEndSuppression(target);
    this.updateScrollProgress(target);
    this.syncHorizontalCursorIndexToVisibleListItem(target);
    this.emitState();
    this.maybeLoadMore(target);
    if (options.scheduleSnap !== false) {
      this.scheduleListSnapSettle(target);
    }
  }

  protected onPageScroll(event: Event): void {
    const target = event.target as HTMLDivElement;
    if (this.usesTimelineViewportScroll(target)) {
      this.updateTimelineViewportScrollState(target);
      return;
    }
    this.stepper.onScroll(target);
  }

  protected onPageScrollEnd(event: Event): void {
    const target = event.target as HTMLDivElement;
    if (this.usesTimelineViewportScroll(target)) {
      this.updateTimelineViewportScrollState(target);
      return;
    }
    this.stepper.onScrollEnd(target);
  }

  protected shouldShowGroupMarker(
    group: SmartListGroup<T>, groupIndex: number, query?: ListQuery<TFilters>, header = this.shouldShowStickyHeader()
  ): boolean {
    return showSmartListGroupMarker(this.config, {
      group, groupIndex, scrollable: this.scrollable, totalGroups: this.groups.length
    }, header, () => query ?? this.currentQuery());
  }

  private invalidateRenderedRows(): void {
    this.renderedGroups = undefined;
    this.renderedStack = undefined;
  }

  // Selection may come from a live filter even when the loaded rows stay the same.
  protected listRows(imagesEnabled: boolean, selectMode = this.resolvedSelectMode()) {
    const previous = this.renderedGroups;
    if (previous && previous.groups === this.groups && previous.selectMode === selectMode
      && previous.imagesEnabled === imagesEnabled) return previous.rows;

    const rows = this.prepareRows(selectMode, imagesEnabled);
    this.renderedGroups = { groups: this.groups, selectMode, imagesEnabled, rows };
    return rows;
  }

  private prepareRows(selectMode: boolean, imagesEnabled: boolean) {
    const query = this.currentQuery();
    return this.groups.map(group => group.items.map((item, index) =>
      this.prepareRow(group, item, index, query, selectMode, imagesEnabled)
    ));
  }

  private prepareRow(
    group: SmartListGroup<T>, item: T, index: number, query: ListQuery<TFilters>,
    selectMode: boolean, imagesEnabled: boolean
  ) {
    const detail = this.itemTemplate ? undefined : this.config.detailCard;
    const absoluteIndex = group.startIndex + index;
    const anchor = this.itemAnchorKey(item, absoluteIndex);
    return {
      key: anchor ?? index, anchor,
      detail: detail?.data(item),
      imageAtEnd: detail?.imagePosition === 'end'
        || (detail?.imagePosition === 'alternate' && absoluteIndex % 2 === 1),
      context: this.itemContext(item, index, group.label, query, selectMode, imagesEnabled, absoluteIndex)
    };
  }

  private itemContext(
    item: T, index: number, groupLabel: string, query = this.currentQuery(),
    selectMode = this.resolvedSelectMode(), imagesEnabled = !this.shouldRenderHostedFullscreenOverlay(),
    sourceIndex = index
  ): SmartListItemTemplateContext<T, TFilters> {
    return {
      $implicit: item, index, groupLabel, query, selectMode, imagesEnabled,
      sourceItem: this.sourceItemForItem(item, sourceIndex, query),
      presentation: 'list',
      renderState: 'list',
      selectItem: event => this.selectSmartListItem(item, event, undefined, sourceIndex),
      openMenu: request => this.openItemMenu(item, request)
    };
  }

  protected resolvedFullscreenItemTemplate(): TemplateRef<SmartListItemTemplateContext<T, TFilters>> | null {
    return this.fullscreenItemTemplate ?? this.itemTemplate;
  }

  protected shouldRenderHostedFullscreenOverlay(): boolean {
    return this.shouldUseHostedFullscreenPagination() && this.resolvedFullscreenItemTemplate() !== null;
  }

  private renderedStack?: {
    items: readonly T[];
    current: SmartListItemTemplateContext<T, TFilters>;
    next: SmartListItemTemplateContext<T, TFilters> | null;
    third: SmartListItemTemplateContext<T, TFilters> | null;
    cursor: number;
    delta: number;
    imagesEnabled: boolean;
    curling: boolean;
    backwards: boolean;
  };

  protected fullscreenCards(imagesEnabled: boolean, selectMode = this.resolvedSelectMode()) {
    const cursor = this.finiteStepper.state();
    const index = cursor.item === null && this.items.length && cursor.index < cursor.total
      ? Math.min(cursor.index, this.items.length - 1) : cursor.index;
    const item = this.finiteStepper.leavingItem ?? this.items[index] ?? null;
    if (item === null) return null;
    const delta = this.hostedFullscreenPendingDelta;
    const curling = this.hostedFullscreenIsCurling();
    const state = this.finiteStepper.animating ? 'leaving' : 'active';
    const previous = this.renderedStack;
    if (previous && previous.items === this.items && previous.cursor === cursor.index && previous.delta === delta
        && previous.current.$implicit === item && previous.current.renderState === state
        && previous.current.selectMode === selectMode && previous.imagesEnabled === imagesEnabled) {
      return previous;
    }
    const query = this.currentQuery();
    const context = (row: T, offset: number, renderState: SmartListItemRenderState) => {
      const prepared = this.itemContext(row, offset, '', query, selectMode, imagesEnabled && renderState !== 'default');
      prepared.presentation = 'fullscreen';
      prepared.renderState = renderState;
      return prepared;
    };
    const next = curling ? cursor.index : cursor.index + 1;
    const third = curling ? next + Math.sign(delta) : cursor.index + 2;
    this.renderedStack = {
      items: this.items, cursor: cursor.index, delta, imagesEnabled, curling, backwards: curling && delta < 0,
      current: context(item, index, state),
      next: this.items[next] == null ? null : context(this.items[next], next, curling ? 'active' : 'default'),
      third: this.items[third] == null ? null : context(this.items[third], third, 'default')
    };
    return this.renderedStack;
  }

  protected hostedFullscreenIsCurling(): boolean {
    return this.finiteStepper.animating && this.hostedFullscreenPendingDelta !== 0;
  }

  protected onHostedFullscreenActiveCardAnimationEnd(event: AnimationEvent): void {
    if (event.animationName !== 'smart-list-fullscreen-page-curl') {
      return;
    }
    if (event.currentTarget !== event.target || !this.hostedFullscreenIsCurling()) {
      return;
    }
    this.finishHostedFullscreenTransition();
  }

  private selectSmartListItem(
    item: T,
    event?: Event,
    context?: Pick<
      SmartListItemSelectEvent<T, TFilters>,
      'calendarDate' | 'calendarDateIso' | 'timelineStartOffsetMinutes' | 'timelineEndOffsetMinutes'
    >,
    sourceIndex?: number
  ): void {
    event?.stopPropagation();
    const itemIndex = sourceIndex !== undefined && this.items[sourceIndex] === item
      ? sourceIndex : this.items.indexOf(item);
    const query = this.currentQuery();
    this.itemSelect.emit({
      item,
      sourceItem: this.sourceItemForItem(item, itemIndex, query),
      query,
      currentView: this.currentViewKey,
      currentViewMode: this.currentViewMode,
      selectMode: this.resolvedSelectMode(),
      sourceEvent: event,
      calendarDate: context?.calendarDate,
      calendarDateIso: context?.calendarDateIso,
      timelineStartOffsetMinutes: context?.timelineStartOffsetMinutes,
      timelineEndOffsetMinutes: context?.timelineEndOffsetMinutes
    });
  }

  private filterVisibleItems(remove: (item: T, index: number) => boolean) {
    // The converter may return the same display value for different source rows.
    const positions: number[] | undefined = this.config.converter ? [] : undefined;
    const items = this.items.filter((item, index) => {
      if (remove(item, index)) {
        return false;
      }
      positions?.push(index);
      return true;
    });
    return { items, positions };
  }

  private syncVisibleSources(previousItems: readonly T[], retainedPositions?: readonly number[] | number): void {
    const query = this.currentQuery();
    const converted = this.resolvedConverter(query);
    const next = new Map<string, unknown>();
    let positions: Map<T, number> | undefined;
    for (const [index, item] of this.items.entries()) {
      const identity = `${this.cacheTrackKey(item, index, query)}`.trim();
      if (!converted) {
        next.set(identity, item);
        continue;
      }
      // A retained row can change keys when its identity depends on the list position.
      // A single deletion only needs its old offset, even for identical display objects.
      let oldIndex = typeof retainedPositions === 'number'
        ? index + Number(index >= retainedPositions)
        : retainedPositions?.[index] ?? index;
      if (previousItems.length && previousItems[oldIndex] !== item) {
        positions ??= new Map(previousItems.map((row, i) => [row, i]));
        oldIndex = positions.get(item) ?? index;
      }
      const key = oldIndex === index ? identity : `${this.cacheTrackKey(item, oldIndex, query)}`.trim();
      next.set(identity, this.sourceItemByIdentity.get(key));
    }
    this.sourceItemByIdentity = next;
  }

  private sourceItemForItem(item: T, index: number, query: ListQuery<TFilters>): unknown {
    const identity = `${this.cacheTrackKey(item, Math.max(0, index), query)}`.trim();
    return this.sourceItemByIdentity.get(identity);
  }

  public sourceItemSnapshot(identity: string): unknown | undefined {
    const normalizedIdentity = identity.trim();
    return normalizedIdentity ? this.sourceItemByIdentity.get(normalizedIdentity) : undefined;
  }

  public sourceItemsSnapshot(): unknown[] {
    const query = this.currentQuery();
    return this.items.map((item, index) => this.sourceItemForItem(item, index, query) ?? item);
  }

  private cacheVisibleSourceItem(source: unknown, item: T): void {
    const query = this.currentQuery();
    const itemKey = `${smartListItemKeyFromItem(item) ?? ''}`.trim();
    const position = this.rowByKey.get(itemKey);
    const index = position && this.items[position.index] === item
      ? position.index
      : this.items.findIndex((candidate, candidateIndex) => {
          if (candidate === item) return true;
          const candidateKey = `${smartListItemKeyFromItem(candidate) ?? ''}`.trim();
          return (!!itemKey && candidateKey === itemKey)
            || (!!itemKey && `${this.cacheTrackKey(candidate, candidateIndex, query)}`.trim() === itemKey);
        });
    if (index < 0) {
      return;
    }
    const identity = `${this.cacheTrackKey(this.items[index] as T, index, query)}`.trim();
    this.sourceItemByIdentity.set(identity, source);
    this.invalidateRenderedRows();
  }

  private emitRefresh(): void {
    if (!this.refresh.observed) return;
    this.refresh.emit({
      items: [...this.items],
      sourceItems: this.sourceItemsSnapshot(),
      query: this.currentQuery(),
      currentView: this.currentViewKey,
      currentViewMode: this.currentViewMode
    });
  }

  private emptyContent(fullscreen: boolean) {
    const label = this.resolveText(this.config.emptyLabel, this.i18n.translate('no.items'));
    const description = this.resolveText(this.config.emptyDescription, '');
    if (fullscreen && this.isLoadingActive()) {
      return { label, description, fullscreenLabel: 'Loading more items',
        fullscreenDescription: 'Preloading the next stack in the background.' };
    }
    const exhausted = fullscreen && (this.items.length > 0 || this.total > 0);
    return {
      label, description,
      fullscreenLabel: exhausted && this.config.emptyLabel === undefined ? 'No cards available' : label,
      fullscreenDescription: exhausted && this.config.emptyDescription === undefined
        ? 'Wait for more cards to load or adjust the current filter.' : description
    };
  }

  protected hasPageItems(): boolean {
    return this.pages.length > 0;
  }

  protected isCounterPageVariant(): boolean {
    return this.activePageAdapter?.variant(this.config, this.currentBaseQuery()) === 'counter';
  }

  private readonly pageItemKey = (index: number, item: T) => this.pageTrackKey(index, item);
  private readonly pageItemContext = (item: T, index: number) => this.itemContext(item, index, '');

  protected pageCardModel(): SmartListPageCardModel<T, TFilters> {
    return {
      mode: this.currentViewMode as SmartListPageMode,
      pages: this.pages,
      config: this.activePageAdapter?.config(this.config) ?? null,
      query: this.currentQuery(),
      variant: this.isCounterPageVariant() ? 'counter' : 'default',
      touching: this.isTouchingSurface,
      trackByItem: this.pageItemKey,
      itemTemplate: this.itemTemplate,
      itemTemplateInjector: this.itemTemplateInjector,
      itemContext: this.pageItemContext,
      onItemSelect: this.selectPageCardItem
    };
  }

  private readonly selectPageCardItem = (
    item: T,
    event?: Event,
    context?: Pick<
      SmartListItemSelectEvent<T, TFilters>,
      'calendarDate' | 'calendarDateIso' | 'timelineStartOffsetMinutes' | 'timelineEndOffsetMinutes'
    >
  ): void => {
    this.selectSmartListItem(item, event, context);
  };

  protected readonly navigatePageHeader = (direction: -1 | 1, event?: Event): void => {
    event?.stopPropagation();
    this.stepper.navigateBy(direction);
  };

  private resetAndReload(): void {
    this.loadFailed = false;
    this.listPageLoadAbortController?.abort();
    this.listPageLoadAbortController = null;
    this.resetHostedFullscreenTransition();
    this.clearHorizontalCursorScrollLock();
    this.clearLoadingAnimation();
    this.stepper.reset();
    this.suspendSnapReactivation = false;
    this.deferSnapReactivationUntilScroll = false;
    this.lastResolvedBaseSnapMode = null;
    this.loading = false;
    this.loadSequence += 1;
    this.suppressVisibleLoadingProgress = false;
    this.finiteStepper.reset({ notify: false });
    this.items = [];
    this.sourceItemByIdentity.clear();
    this.pages = [];
    this.total = 0;
    this.pageIndex = 0;
    this.nextPageCursor = null;
    this.hasMore = this.currentViewMode === 'list';
    this.initialLoading = true;
    this.clearAwaitScrollReset();
    this.syncGroups();
    this.progress = 0;
    this.scrollable = false;
    this.weekCounterViewportPageKey = null;
    this.pollScheduler.restart();

    if (this.currentViewMode === 'list') {
      this.stepper.clearWindow();
      this.emitState();
      this.resetScrollSoon();
      void this.loadInitialListPage();
      return;
    }
    this.stepper.ensureWindow();
    this.stepper.applySnapshot();
    this.seedPageProgress();
    this.emitState();
    this.resetScrollSoon();
    void this.loadPageWindow();
  }

  private visiblePollQuery(): ListQuery<TFilters> {
    const pageSize = this.config.pollDelta
      ? Math.max(1, this.resolveEffectivePageSize())
      : Math.max(1, this.items.length || this.resolveEffectivePageSize());
    return {
      ...this.currentQuery(0),
      page: 0,
      pageSize,
      cursor: undefined
    };
  }

  private async readVisiblePoll<R>(load: () => Observable<R>): Promise<R> {
    this.pendingPollReads++;
    try {
      return await firstValueFrom(load());
    } finally {
      this.pendingPollReads--;
    }
  }

  private async pollVisibleItems(query: ListQuery<TFilters>, signal?: AbortSignal): Promise<void> {
    const loader = this.loadPage;
    const pollDelta = this.config.pollDelta;
    if (
      signal?.aborted
      || this.currentViewMode !== 'list'
      || this.initialLoading
      || this.loading
    ) {
      return;
    }

    // Visible edits replace the rows without superseding an initial or next-page load.
    // A delta that only changes the count can retain the same array.
    const sequence = this.loadSequence;
    const visibleItems = this.items;
    const visibleTotal = this.total;
    const visibleHasMore = this.hasMore;
    const isCurrent = () => !signal?.aborted && sequence === this.loadSequence && this.currentViewMode === 'list'
      && this.items === visibleItems && this.total === visibleTotal && this.hasMore === visibleHasMore;
    if (pollDelta) {
      const currentQuery = this.currentQuery();
      const identity = this.cacheableConfig()?.identity;
      if (!identity) {
        return;
      }
      const knownItems = this.items.map((item, index) => ({
        id: `${identity(item, index, currentQuery)}`.trim(),
        revision: pollDelta.revision(item, index, currentQuery)
      })).filter(item => item.id.length > 0);
      const tailIndex = this.items.length - 1;
      const tailItem = tailIndex >= 0 ? this.items[tailIndex] : undefined;
      const result = await this.readVisiblePoll(() => pollDelta.load(query, {
        knownItems,
        loadedTail: tailItem === undefined
          ? null
          : {
              id: `${identity(tailItem, tailIndex, currentQuery)}`.trim(),
              position: pollDelta.position(tailItem, tailIndex, currentQuery)
            }
      }, { signal }));
      if (!isCurrent()) {
        return;
      }
      this.syncVisiblePollDelta(result);
      return;
    }
    if (!loader) {
      return;
    }
    const result = await this.readVisiblePoll(() => loader(query, { signal }));
    if (!isCurrent()) {
      return;
    }

    const items = this.pageItems(result);
    const total = this.pageTotal(result);
    const cursor = this.pageCursor(result);
    const hasMore = cursor === undefined
      ? items.length < (total ?? items.length) && this.loadedFullPage(items, query.pageSize)
      : cursor !== null;
    this.syncVisibleItems(items, { total, hasMore, ...(cursor === undefined ? {} : { nextCursor: cursor }) });
  }

  private syncVisiblePollDelta(
    delta: { upserts: readonly T[]; removedIds: readonly string[]; total: number }
  ): boolean {
    const cacheable = this.cacheableConfig();
    if (!cacheable?.identity) {
      return false;
    }

    const query = this.currentQuery();
    const itemIdentity = (item: T, index: number) => `${cacheable.identity?.(item, index, query) ?? ''}`.trim();
    const upserts = delta.upserts ?? [];
    this.acceptConvertedItems(upserts);
    // A single sorted revision can retain its place, including the tie order.
    if (upserts.length === 1 && !delta.removedIds?.length && this.config.trackBy && this.sortableConfig()) {
      const item = upserts[0];
      const id = itemIdentity(item, 0);
      const position = this.rowByKey.get(id);
      if (position && itemIdentity(this.items[position.index], position.index) === id
        && this.visibleInsertionIndex(item) === position.index + 1
        && this.patchStableRows([{ ...position, next: item }])) {
        if (Number.isFinite(delta.total)) this.total = Math.max(this.items.length, Math.trunc(delta.total));
        this.hasMore = this.items.length < this.total;
        this.emitState();
        this.emitRefresh();
        this.cdr.markForCheck();
        this.refreshSurfaceSoon();
        return true;
      }
    }

    // Compact all removals and replacements together, preserving converter source positions.
    const displaced = new Set((delta.removedIds ?? []).map(id => id.trim()).filter(Boolean));
    const replacements = new Map<string, T>();
    upserts.forEach(item => {
      const id = itemIdentity(item, 0);
      if (!id) return;
      displaced.add(id);
      // The final update wins, including its position among equal sort keys.
      replacements.delete(id);
      replacements.set(id, item);
    });
    const retained = displaced.size === 0 ? undefined : this.filterVisibleItems((item, index) =>
      displaced.has(itemIdentity(item, index))
    );
    const nextItems = retained?.items ?? this.items;
    const itemsChanged = nextItems !== this.items;
    replacements.forEach(item => {
      const position = this.visibleInsertionIndex(item, nextItems);
      nextItems.splice(position, 0, item);
      retained?.positions?.splice(position, 0, position);
    });

    const nextTotal = Number.isFinite(delta.total)
      ? Math.max(nextItems.length, Math.trunc(Number(delta.total)))
      : Math.max(nextItems.length, this.total);
    const nextHasMore = nextItems.length < nextTotal;
    const stateChanged = itemsChanged || nextTotal !== this.total || nextHasMore !== this.hasMore;
    if (!stateChanged) {
      return false;
    }

    const previousItems = this.items;
    this.items = nextItems;
    this.total = nextTotal;
    this.hasMore = nextHasMore;
    if (itemsChanged) {
      this.syncVisibleSources(previousItems, retained?.positions);
    }
    this.syncGroups();
    this.finiteStepper.syncBounds();
    this.emitState();
    this.emitRefresh();
    this.cdr.markForCheck();
    this.refreshSurfaceSoon();
    return true;
  }

  private async loadInitialListPage(): Promise<void> {
    await this.loadNextPage({ isInitial: true });
    this.scheduleFinalInitialListAnchor();
  }

  private async loadNextPage({ isInitial = false }: { isInitial?: boolean } = {}): Promise<void> {
    const loader = this.loadPage;
    if (!loader || this.currentViewMode !== 'list') {
      this.loading = false;
      this.initialLoading = false;
      this.hasMore = false;
      this.emitState();
      this.cdr.markForCheck();
      return;
    }

    const query = this.loadQuery(this.pageIndex, isInitial);
    this.listPageLoadAbortController?.abort();
    const abortController = typeof AbortController === 'undefined' ? null : new AbortController();
    this.listPageLoadAbortController = abortController;
    this.loadFailed = false;
    const sequence = ++this.loadSequence;
    const shouldSuppressVisibleLoadingProgress = !isInitial
      && this.currentViewMode === 'list'
      && this.presentation === 'fullscreen'
      && this.items.length > 0
      && !this.resolveConfigValue(this.config.showBackgroundLoadingProgress, false);
    this.suppressVisibleLoadingProgress = shouldSuppressVisibleLoadingProgress;
    this.loading = true;
    if (!shouldSuppressVisibleLoadingProgress) {
      this.startLoadingAnimation();
    }
    this.emitState();

    const shouldUseManualPrependRestore = !isInitial
      && this.listMergeStrategy() === 'prepend'
      && this.prependRestoreMode() === 'manual';
    const shouldUseReverseAppendAnchorRestore = !isInitial
      && this.listMergeStrategy() === 'append'
      && this.isReversedListFlow()
      && this.listLoadTriggerEdge() === 'end';
    const shouldUseNativePrependReveal = !isInitial
      && this.listMergeStrategy() === 'prepend'
      && this.prependRestoreMode() === 'native';
    const restoreContext = shouldUseManualPrependRestore
      ? this.captureListRestoreContext()
      : null;
    let reverseAppendAnchorContext = shouldUseReverseAppendAnchorRestore
      ? this.captureReverseAppendAnchorContext()
      : null;
    let handledManualPrepend = false;
    let shouldAnimateEmptyAppendCompletion = false;
    let incoming: ReadonlySet<T> | undefined;

    try {
      const [result] = await Promise.all([
        firstValueFrom(loader(query, { signal: abortController?.signal })),
        this.wait(this.resolvedLoadingDelayMs(), abortController?.signal)
      ]);

      if (sequence !== this.loadSequence) {
        return;
      }

      const nextItems = this.pageItems(result);
      if (!isInitial && !shouldSuppressVisibleLoadingProgress && nextItems.length) {
        incoming = new Set(nextItems);
      }
      shouldAnimateEmptyAppendCompletion = !isInitial && nextItems.length === 0;
      if (shouldUseReverseAppendAnchorRestore) {
        reverseAppendAnchorContext = this.captureReverseAppendAnchorContext() ?? reverseAppendAnchorContext;
      }
      this.applyListPageResult(result, nextItems, isInitial, query.pageSize);
      // Only a successful prepend restores the captured position. The finally
      // block checks the sequence before committing any layout work.
      handledManualPrepend = restoreContext !== null;
    } catch (error) {
      if (sequence !== this.loadSequence) {
        return;
      }
      this.loadFailed = !this.isAbortError(error);
      this.initialLoading = false;
      this.hasMore = false;
    } finally {
      if (this.listPageLoadAbortController === abortController) {
        this.listPageLoadAbortController = null;
      }
      if (sequence !== this.loadSequence) {
        return;
      }
      this.loading = false;
      this.suppressVisibleLoadingProgress = false;
      this.awaitScrollReset = true;
      this.awaitScrollResetBaselineTop = null;
      this.awaitScrollResetBaselineReverseDistance = null;
      this.endLoadingAnimation({
        initial: isInitial,
        incoming,
        forceAnimatedCompletion: shouldAnimateEmptyAppendCompletion
      });
      this.syncGroups();
      if (handledManualPrepend && restoreContext) {
        this.cdr.detectChanges();
        this.scheduleManualPrependRestore(restoreContext);
      } else if (reverseAppendAnchorContext) {
        this.cdr.detectChanges();
        this.scheduleReverseAppendAnchorRestore(reverseAppendAnchorContext);
      } else if (shouldUseNativePrependReveal) {
        this.cdr.detectChanges();
        this.scheduleNativePrependReveal();
      } else {
        this.schedulePostListLoadAdjustments(isInitial);
      }
      if (isInitial) {
        this.scheduleInitialListSnap();
      }
      this.emitState();
      this.cdr.markForCheck();
    }
  }

  private afterListLayout(run: () => void): void {
    if (!this.afterViewInit) {
      run();
      return;
    }
    if (typeof globalThis.requestAnimationFrame === 'function') {
      globalThis.requestAnimationFrame(() => globalThis.requestAnimationFrame(run));
      return;
    }
    setTimeout(run, 0);
  }

  private scheduleManualPrependRestore(
    restoreContext: {
      scrollHeight: number;
      scrollTop: number;
      restoreAnchorId: string | null;
      restoreAnchorCreatedId: boolean;
    }
  ): void {
    const run = () => {
      this.applyPrependRestore(restoreContext);
      this.emitState();
      this.cdr.markForCheck();
    };

    this.afterListLayout(run);
  }

  private async loadPageWindow(): Promise<void> {
    const anchor = this.loadPage && this.isPageMode() ? this.currentPageAnchor() : null;
    if (!anchor) {
      this.loading = false;
      this.initialLoading = false;
      this.hasMore = false;
      this.emitState();
      this.cdr.markForCheck();
      return;
    }
    this.stepper.setLastSettledPageKey(this.stepper.pageKey(anchor));
    await this.loadAnchorPage(anchor, this.stepper.queryForAnchor(anchor), true);
  }

  private pageItems(result: PageResult<T> | null | undefined): T[] {
    return Array.isArray(result?.items) ? result.items : [];
  }

  private pageTotal(result: PageResult<T> | null | undefined): number | undefined {
    return Number.isFinite(result?.total) ? Math.max(0, Math.trunc(Number(result?.total))) : undefined;
  }

  // An absent cursor uses page-size pagination. An explicit empty cursor ends the list.
  private pageCursor(result: PageResult<T> | null | undefined): string | null | undefined {
    if (!result || !Object.prototype.hasOwnProperty.call(result, 'nextCursor')) return undefined;
    const cursor = result.nextCursor;
    return typeof cursor === 'string' && cursor.trim() ? cursor : null;
  }

  private loadedFullPage(items: readonly T[], requested: number): boolean {
    const size = Math.max(1, Math.trunc(Number(requested) || this.resolveEffectivePageSize()) || 1);
    return items.length >= size;
  }

  private applyListPageResult(
    result: PageResult<T> | null | undefined,
    nextItems: T[],
    isInitial: boolean,
    requestedPageSize: number
  ): void {
    this.acceptConvertedItems(nextItems);
    // Lock the snap reactivation if we were suppressing it at the bottom
    if (!isInitial && this.listMergeStrategy() !== 'prepend' && this.suppressListSnapNearEnd) {
      this.suspendSnapReactivation = true;
    }

    if (isInitial) {
      this.items = this.orderSortableItems(nextItems);
    } else if (this.listMergeStrategy() === 'prepend') {
      this.items = this.orderSortableItems([...nextItems, ...this.items]);
    } else {
      this.items = this.orderSortableItems([...this.items, ...nextItems]);
    }
    this.total = Math.max(this.items.length, this.pageTotal(result) ?? this.items.length);
    const cursor = this.pageCursor(result);
    this.nextPageCursor = cursor ?? null;
    this.hasMore = nextItems.length > 0 && (cursor === undefined
      ? this.items.length < this.total && this.loadedFullPage(nextItems, requestedPageSize)
      : cursor !== null);
    if (nextItems.length > 0) this.pageIndex += 1;
    this.initialLoading = false;
    this.finiteStepper.syncBounds();
    const initialIndex = this.config.pagination?.initialIndex;
    if (isInitial && this.isHorizontalList() && initialIndex != null && Number.isFinite(initialIndex)) {
      this.finiteStepper.setIndex(Math.max(0, Math.min(this.items.length - 1, Math.trunc(initialIndex))), { notify: false });
    }
  }

  private applyAnchorPageResult(
    anchor: Date,
    result: PageResult<T> | null | undefined,
    options: { deferRender?: boolean } = {}
  ): void {
    const nextItems = this.pageItems(result);
    this.acceptConvertedItems(nextItems);
    const total = this.pageTotal(result) ?? nextItems.length;
    this.stepper.setPageResult(anchor, nextItems, total, options);
    this.initialLoading = false;
    if (options.deferRender === true) {
      return;
    }
    this.items = this.orderSortableItems(nextItems);
    this.total = Math.max(nextItems.length, total);
    this.pageIndex = 0;
    this.hasMore = false;
    this.invalidateRenderedRows();
    this.groups = [];
    this.finiteStepper.syncBounds();
    this.stepper.applySnapshot();
  }

  private maybeLoadMore(scrollElement: HTMLDivElement): void {
    if (this.currentViewMode !== 'list' || this.loading || !this.hasMore) {
      return;
    }
    const triggerEdge = this.listLoadTriggerEdge();
    const threshold = Math.max(0, this.config.preloadOffsetPx ?? (triggerEdge === 'start' ? 48 : 520));
    if (this.isHorizontalList()) {
      this.maybeLoadMoreHorizontal(scrollElement, threshold, triggerEdge);
      return;
    }
    const maxVerticalScroll = Math.max(0, scrollElement.scrollHeight - scrollElement.clientHeight);
    const distanceToVisualTop = this.reverseDistanceToVisualTop(scrollElement, maxVerticalScroll);

    if (this.awaitScrollReset) {
      if (this.isReversedListFlow() && triggerEdge === 'end') {
        const resetThreshold = Math.max(120, threshold * 2);
        const baselineTop = this.awaitScrollResetBaselineTop;
        const baselineDistance = this.awaitScrollResetBaselineReverseDistance;
        const topDelta = baselineTop === null ? 0 : Math.abs(scrollElement.scrollTop - baselineTop);
        const distanceDelta = baselineDistance === null ? 0 : Math.abs(distanceToVisualTop - baselineDistance);
        if (distanceToVisualTop > resetThreshold
          || maxVerticalScroll <= resetThreshold
          || topDelta > 12
          || distanceDelta > 12) {
          this.clearAwaitScrollReset();
        }
      } else {
        const remainingPx = scrollElement.scrollHeight - scrollElement.scrollTop - scrollElement.clientHeight;
        if (triggerEdge === 'start') {
          if (scrollElement.scrollTop > Math.max(120, threshold * 2)) {
            this.clearAwaitScrollReset();
          }
        } else {
          const resetThreshold = Math.max(360, threshold);
          if (remainingPx > resetThreshold || maxVerticalScroll <= resetThreshold) {
            this.clearAwaitScrollReset();
          }
        }
      }
      if (this.awaitScrollReset) {
        return;
      }
    }

    if (this.isReversedListFlow() && triggerEdge === 'end') {
      if (!this.shouldStartReverseAppendPreload(scrollElement, threshold)) {
        return;
      }
      void this.loadNextPage();
      return;
    }

    const remainingPx = scrollElement.scrollHeight - scrollElement.scrollTop - scrollElement.clientHeight;
    if (triggerEdge === 'start') {
      if (scrollElement.scrollTop > threshold) {
        return;
      }
      void this.loadNextPage();
      return;
    }

    if (!this.shouldStartAppendPreload(scrollElement, remainingPx, threshold)) {
      return;
    }
    void this.loadNextPage();
  }

  private maybeLoadMoreHorizontal(
    scrollElement: HTMLDivElement,
    threshold: number,
    triggerEdge: SmartListLoadTriggerEdge
  ): void {
    const maxHorizontalScroll = Math.max(0, scrollElement.scrollWidth - scrollElement.clientWidth);
    if (maxHorizontalScroll <= 1) {
      return;
    }

    if (this.awaitScrollReset) {
      this.clearAwaitScrollReset();
    }

    const scrollLeft = Math.max(0, scrollElement.scrollLeft);
    if (triggerEdge === 'start') {
      if (scrollLeft > threshold) {
        return;
      }
      void this.loadNextPage();
      return;
    }

    const remainingPx = maxHorizontalScroll - scrollLeft;
    if (remainingPx > threshold) {
      return;
    }
    void this.loadNextPage();
  }

  private shouldStartReverseAppendPreload(
    scrollElement: HTMLDivElement,
    threshold: number
  ): boolean {
    const maxVerticalScroll = Math.max(0, scrollElement.scrollHeight - scrollElement.clientHeight);
    if (maxVerticalScroll <= 1) {
      return false;
    }
    const distanceToVisualTop = this.reverseDistanceToVisualTop(scrollElement, maxVerticalScroll);
    return distanceToVisualTop <= Math.max(48, threshold);
  }

  private reverseDistanceToVisualTop(
    scrollElement: HTMLDivElement,
    maxVerticalScroll = Math.max(0, scrollElement.scrollHeight - scrollElement.clientHeight)
  ): number {
    return Math.max(0, maxVerticalScroll - Math.abs(scrollElement.scrollTop));
  }

  private captureAwaitScrollResetBaseline(scrollElement: HTMLDivElement): void {
    if (!this.awaitScrollReset || !this.isReversedListFlow() || this.listLoadTriggerEdge() !== 'end') {
      return;
    }
    this.awaitScrollResetBaselineTop = scrollElement.scrollTop;
    this.awaitScrollResetBaselineReverseDistance = this.reverseDistanceToVisualTop(scrollElement);
  }

  private clearAwaitScrollReset(): void {
    this.awaitScrollReset = false;
    this.awaitScrollResetBaselineTop = null;
    this.awaitScrollResetBaselineReverseDistance = null;
  }

  private shouldStartAppendPreload(
    scrollElement: HTMLDivElement,
    remainingPx: number,
    threshold: number
  ): boolean {
    if (remainingPx <= Math.max(240, threshold)) {
      return true;
    }

    const itemElements = this.ownedListElements<HTMLElement>(scrollElement, '[data-smart-list-index]');
    if (itemElements.length === 0) {
      return false;
    }
    if (itemElements.length <= 3) {
      return true;
    }

    const preloadAnchor = itemElements[Math.max(0, itemElements.length - 3)];
    const viewportBottom = scrollElement.scrollTop + scrollElement.clientHeight;
    return viewportBottom >= preloadAnchor.offsetTop;
  }

  private listLoadTriggerEdge(): SmartListLoadTriggerEdge {
    return this.config.loadTriggerEdge ?? 'end';
  }

  private listMergeStrategy(): SmartListMergeStrategy {
    return this.config.mergeStrategy ?? (this.listLoadTriggerEdge() === 'start' ? 'prepend' : 'append');
  }

  private initialListScrollAnchor(): SmartListInitialScrollAnchor {
    return this.config.initialScrollAnchor ?? (this.listLoadTriggerEdge() === 'start' ? 'end' : 'start');
  }

  private prependRestoreMode(): SmartListPrependRestoreMode {
    return this.config.prependRestoreMode ?? 'manual';
  }

  private prependRevealPx(): number {
    return Math.max(0, Number(this.config.prependRevealPx) || 0);
  }

  private ownedListElements<TElement extends HTMLElement>(
    scrollElement: HTMLElement,
    selector: string
  ): TElement[] {
    return Array.from(scrollElement.querySelectorAll<TElement>(selector))
      .filter(element => element.closest('.smart-list') === scrollElement);
  }

  private ownedListElement<TElement extends HTMLElement>(
    scrollElement: HTMLElement,
    selector: string
  ): TElement | null {
    return this.ownedListElements<TElement>(scrollElement, selector)[0] ?? null;
  }

  private listTopInset(
    scrollElement: HTMLElement,
    options: {
      includeStickyGroupMarker?: boolean;
    } = {}
  ): number {
    const threadRect = scrollElement.getBoundingClientRect();
    const styles = getComputedStyle(scrollElement);
    const scrollPaddingTop = Number.parseFloat(styles.scrollPaddingTop) || 0;
    const stickyHeaderHeight = this.stickyHeaderHeight(scrollElement);
    const includeStickyGroupMarker = options.includeStickyGroupMarker !== false;
    const baseInset = Math.max(stickyHeaderHeight, scrollPaddingTop);

    if (!includeStickyGroupMarker) {
      return baseInset;
    }

    const stickyGroupMarker = this.ownedListElements<HTMLElement>(scrollElement, '.smart-list__group-marker')
      .find(marker => {
      const rect = marker.getBoundingClientRect();
      return rect.top <= threadRect.top + 1 && rect.bottom > threadRect.top + 1;
    }) ?? null;

    if (!stickyGroupMarker) {
      return baseInset;
    }

    const markerStyles = getComputedStyle(stickyGroupMarker);
    const markerMarginBottom = Number.parseFloat(markerStyles.marginBottom) || 0;
    return baseInset + stickyGroupMarker.getBoundingClientRect().height + markerMarginBottom;
  }

  private captureListRestoreContext(): {
    scrollHeight: number;
    scrollTop: number;
    restoreAnchorId: string | null;
    restoreAnchorCreatedId: boolean;
  } | null {
    const scrollElement = this.scrollHostRef?.nativeElement;
    if (!scrollElement) {
      return null;
    }
    const threadRect = scrollElement.getBoundingClientRect();
    const visibleTop = threadRect.top + this.listTopInset(scrollElement, {
      includeStickyGroupMarker: false
    });
    const anchors = this.ownedListElements<HTMLElement>(scrollElement, '.smart-list__item-shell[data-smart-list-anchor]');
    const anchorElement = anchors.find(element => element.getBoundingClientRect().bottom > threadRect.top + 1)
      ?? anchors.find(element => element.getBoundingClientRect().top >= visibleTop - 1)
      ?? anchors.find(element => element.getBoundingClientRect().bottom > visibleTop + 1)
      ?? null;
    let restoreAnchorId: string | null = null;
    let restoreAnchorCreatedId = false;
    if (anchorElement) {
      const anchorKey = anchorElement.getAttribute('data-smart-list-anchor');
      const topInset = this.listTopInset(scrollElement);
      this.clearPrependRestoreSpacerState();
      if (anchorKey && topInset > 0) {
        this.prependRestoreSpacerAnchorKey = anchorKey;
        this.prependRestoreSpacerId = `smart-list-restore-spacer-${++this.restoreAnchorSequence}`;
        this.prependRestoreSpacerHeight = topInset;
        this.cdr.detectChanges();
        scrollElement.scrollTop += topInset;
        restoreAnchorId = this.prependRestoreSpacerId;
      } else {
        restoreAnchorId = anchorElement.id;
        if (!restoreAnchorId) {
          restoreAnchorId = `smart-list-restore-anchor-${++this.restoreAnchorSequence}`;
          anchorElement.id = restoreAnchorId;
          restoreAnchorCreatedId = true;
        }
      }
    }
    return {
      scrollHeight: scrollElement.scrollHeight,
      scrollTop: scrollElement.scrollTop,
      restoreAnchorId,
      restoreAnchorCreatedId
    };
  }

  private captureReverseAppendAnchorContext(): ReverseAppendAnchor | null {
    if (!this.isReversedListFlow() || this.listMergeStrategy() !== 'append' || !this.config.trackBy) {
      return null;
    }
    const scrollElement = this.scrollHostRef?.nativeElement;
    if (!scrollElement) {
      return null;
    }
    const threadRect = scrollElement.getBoundingClientRect();
    const visibleTop = threadRect.top + this.listTopInset(scrollElement, {
      includeStickyGroupMarker: false
    });
    const anchorElement = this.topVisibleItemShell(scrollElement, visibleTop, threadRect.top);
    const anchorKey = anchorElement?.dataset['smartListAnchor']?.trim() ?? '';
    if (!anchorElement || !anchorKey) {
      return null;
    }
    return {
      element: anchorElement, anchorKey,
      offsetTop: anchorElement.getBoundingClientRect().top - visibleTop
    };
  }

  private topVisibleItemShell(scrollElement: HTMLDivElement, visibleTop: number, portTop: number): HTMLElement | null {
    // Reversed thread rows are direct children ordered from bottom to top.
    // Skip sticky date markers and spacers without measuring them or nested lists.
    const children = scrollElement.children;
    const lastMatching = (edge: 'top' | 'bottom', threshold: number): HTMLElement | null => {
      let low = 0;
      let high = children.length;
      let match: HTMLElement | null = null;
      while (low < high) {
        const middle = (low + high) >>> 1;
        let index = middle;
        while (index < high && !children[index].hasAttribute('data-smart-list-anchor')) index++;
        const rect = index < high ? children[index].getBoundingClientRect() : null;
        if (rect && (edge === 'top' ? rect.top >= threshold : rect.bottom > threshold)) {
          match = children[index] as HTMLElement;
          low = index + 1;
        } else {
          high = middle;
        }
      }
      return match;
    };
    return lastMatching('bottom', visibleTop + 1)
      ?? lastMatching('top', visibleTop - 1)
      ?? lastMatching('bottom', portTop + 1);
  }

  private schedulePostListLoadAdjustments(applyInitialAnchor: boolean): void {
    const run = () => {
      const scrollElement = this.scrollHostRef?.nativeElement;
      if (!scrollElement || this.currentViewMode !== 'list') {
        return;
      }
      if (applyInitialAnchor && this.isHorizontalList() && this.config.pagination?.initialIndex != null) {
        this.alignHorizontalItem(scrollElement, this.finiteStepper.state().index, 'instant');
      } else if (applyInitialAnchor && this.initialListScrollAnchor() === 'end') {
        scrollElement.scrollTop = scrollElement.scrollHeight;
      } else if (applyInitialAnchor && this.initialListScrollAnchor() === 'start' && this.isReversedListFlow()) {
        scrollElement.scrollTop = 0;
      } else if (applyInitialAnchor && this.initialListScrollAnchor() === 'first-item' && this.groups.length > 0) {
        const firstBoundary = this.ownedListElement<HTMLElement>(scrollElement, '.smart-list__group-marker, .smart-list__item-shell');
        if (firstBoundary) {
          scrollElement.scrollTop = firstBoundary.offsetTop;
        }
      }
      this.finalizePostListLoad(scrollElement);
    };

    this.afterListLayout(run);
  }

  private scheduleReverseAppendAnchorRestore(
    restoreContext: ReverseAppendAnchor
  ): void {
    const run = () => {
      const scrollElement = this.scrollHostRef?.nativeElement;
      if (!scrollElement || this.currentViewMode !== 'list') {
        return;
      }
      this.applyReverseAppendAnchorRestore(scrollElement, restoreContext);
      this.finalizePostListLoad(scrollElement);
    };

    this.afterListLayout(run);
  }

  private applyReverseAppendAnchorRestore(
    scrollElement: HTMLDivElement,
    restoreContext: ReverseAppendAnchor
  ): void {
    const threadRect = scrollElement.getBoundingClientRect();
    const visibleTop = threadRect.top + this.listTopInset(scrollElement, {
      includeStickyGroupMarker: false
    });
    const { element, anchorKey } = restoreContext;
    let anchorElement = element;
    if (element.parentElement !== scrollElement || element.dataset['smartListAnchor'] !== anchorKey) {
      const position = this.rowByKey.get(anchorKey);
      if (!position) return;
      const replacement = scrollElement.querySelector<HTMLElement>(
        `:scope > .smart-list__item-shell[data-smart-list-index="${position.index}"]`
      );
      if (!replacement || replacement.dataset['smartListAnchor'] !== anchorKey) return;
      anchorElement = replacement;
    }
    const currentOffsetTop = anchorElement.getBoundingClientRect().top - visibleTop;
    const offsetDelta = currentOffsetTop - restoreContext.offsetTop;
    if (Math.abs(offsetDelta) <= 0.5) {
      return;
    }
    scrollElement.scrollTop += offsetDelta;
  }

  private finalizePostListLoad(scrollElement: HTMLDivElement): void {
    this.updateStickyLabel(scrollElement.scrollTop);
    this.captureAwaitScrollResetBaseline(scrollElement);
    this.updateListSnapNearEndSuppression(scrollElement);
    this.updateAutoFooterSpacerHeight(scrollElement);
    this.updateScrollProgress(scrollElement);
    this.emitState();
    this.cdr.markForCheck();
    this.maybeAutoloadToFillViewport(scrollElement);
  }

  private applyPrependRestore(
    restoreContext: {
      scrollHeight: number;
      scrollTop: number;
      restoreAnchorId: string | null;
      restoreAnchorCreatedId: boolean;
    }
  ): void {
    const scrollElement = this.scrollHostRef?.nativeElement;
    if (!scrollElement || this.currentViewMode !== 'list') {
      return;
    }

    // The spacer animation captures scrollTop, so account for the inserted rows first.
    const heightDelta = scrollElement.scrollHeight - restoreContext.scrollHeight;
    scrollElement.scrollTop = Math.max(0, restoreContext.scrollTop + Math.max(0, heightDelta));

    if (restoreContext.restoreAnchorId) {
      const restoredAnchor = document.getElementById(restoreContext.restoreAnchorId);
      if (restoredAnchor instanceof HTMLElement && scrollElement.contains(restoredAnchor)) {
        if (restoredAnchor.classList.contains('smart-list__prepend-restore-spacer')) {
          const revealPx = restoredAnchor.offsetHeight;
          if (revealPx > 0) {
            this.animatePrependRestoreSpacer(restoredAnchor, scrollElement, revealPx);
          } else {
            this.clearPrependRestoreSpacerState(restoredAnchor.id);
          }
        } 
        
        if (restoreContext.restoreAnchorCreatedId && restoredAnchor.id === restoreContext.restoreAnchorId) {
          restoredAnchor.removeAttribute('id');
        }
      }
    }
    
    if (this.shouldShowStickyHeader()) {
      this.updateStickyLabel(scrollElement.scrollTop);
    } else {
      this.stickyLabel = this.resolveEmptyStickyLabel();
    }
    this.updateScrollProgress(scrollElement);
  }

  private clearPrependRestoreSpacerState(expectedSpacerId: string | null = null): void {
    if (expectedSpacerId && this.prependRestoreSpacerId !== expectedSpacerId) {
      return;
    }
    this.prependRestoreSpacerAnchorKey = null;
    this.prependRestoreSpacerId = null;
    this.prependRestoreSpacerHeight = 0;
  }

  private animatePrependRestoreSpacer(spacer: HTMLElement, scrollElement: HTMLElement, revealPx: number): void {
    const remove = () => {
      this.clearPrependRestoreSpacerState(spacer.id);
      this.cdr.markForCheck();
    };

    const collapse = (startedAt: number, startScrollTop: number) => {
      if (!spacer.isConnected) {
        return;
      }
      const durationMs = 180;
      const elapsedMs = Math.max(0, performance.now() - startedAt);
      const progress = Math.min(1, elapsedMs / durationMs);
      const easedProgress = 1 - Math.pow(1 - progress, 3);
      spacer.style.height = `${Math.max(0, revealPx * (1 - easedProgress))}px`;
      scrollElement.scrollTop = Math.max(0, startScrollTop - (revealPx * easedProgress));
      if (progress >= 1) {
        remove();
        return;
      }
      globalThis.requestAnimationFrame(() => collapse(startedAt, startScrollTop));
    };

    if (typeof globalThis.requestAnimationFrame === 'function') {
      const startScrollTop = scrollElement.scrollTop;
      const startedAt = performance.now();
      globalThis.requestAnimationFrame(() => collapse(startedAt, startScrollTop));
      return;
    }
    spacer.style.height = '0px';
    scrollElement.scrollTop = Math.max(0, scrollElement.scrollTop - revealPx);
    remove();
  }

  protected itemAnchorKey(item: T, index: number): string | null {
    if (!this.config.trackBy) {
      return null;
    }
    return String(this.resolvedListTrackKeyForItem(index, item));
  }

  private rebuildResolvedListTrackKeys(): void {
    if (!this.config.trackBy) {
      this.resolvedListTrackKeys = [];
      return;
    }

    const rawKeys = this.items.map((item, index) => this.normalizedConfiguredTrackKey(index, item));
    const seen = new Set<string>();
    const repeated = new Set<string>();
    for (const rawKey of rawKeys) {
      if (!rawKey) continue;
      if (seen.has(rawKey)) repeated.add(rawKey);
      seen.add(rawKey);
    }

    let groupIndex = 0;
    this.resolvedListTrackKeys = rawKeys.map((rawKey, index) => {
      if (this.groups[groupIndex + 1]?.startIndex === index) groupIndex++;
      if (rawKey && !repeated.has(rawKey)) this.rowByKey.set(rawKey, { index, groupIndex });
      const item = this.items[index];
      const lookup = this.config.lookupKey?.(item);
      if (lookup) {
        const positions = this.lookupPositions ??= new Map();
        if (!positions.has(lookup)) positions.set(lookup, index);
      }
      if (!rawKey) {
        const resolvedFallback = this.fallbackResolvedTrackKey(index, item);
        this.rememberResolvedListTrackKey(item, resolvedFallback);
        return resolvedFallback;
      }
      const resolvedKey = repeated.has(rawKey)
        ? `${rawKey}::${this.trackItemInstanceToken(item, index)}`
        : rawKey;
      this.rememberResolvedListTrackKey(item, resolvedKey);
      return resolvedKey;
    });
  }

  private rememberResolvedListTrackKey(item: T, resolvedKey: string | number): void {
    if (!item || (typeof item !== 'object' && typeof item !== 'function')) {
      return;
    }
    const reference = item as object;
    this.resolvedListTrackKeyByObject.set(reference, resolvedKey);
  }

  private resolvedListTrackKeyForItem(index: number, item: T): string | number {
    // A converter may reuse one object in several rows. Prefer its current position
    // and only look up a previous key when reconciling a moved or retired object.
    if (this.items[index] !== item) {
      const previous = this.resolvedListTrackKeyByObject.get(item as object);
      if (previous !== undefined) return previous;
    }
    return this.resolvedListTrackKeys[index] ?? this.fallbackResolvedTrackKey(index, item);
  }

  private normalizedConfiguredTrackKey(index: number, item: T): string | null {
    const key = this.config.trackBy?.(index, item);
    if (key === null || key === undefined) {
      return null;
    }
    const normalized = String(key).trim();
    return normalized.length > 0 ? normalized : null;
  }

  private orderSortableItems(items: readonly T[]): T[] {
    const sortable = this.sortableConfig();
    if (!sortable) {
      return [...items];
    }
    const query = this.currentQuery();
    return items
      .map((item, index) => ({
        item,
        index,
        sortKey: this.localSortKeyForItem(item, query, index)
      }))
      .sort((left, right) =>
        compareSmartListLocalSortKeys(left.sortKey, right.sortKey)
        || left.index - right.index
      )
      .map(entry => entry.item);
  }

  private localSortKeyForItem(item: T, query: ListQuery<TFilters>, index: number): ReturnType<typeof smartListLocalSortKeyFromItem> {
    return this.sortableConfig()?.sortKey?.(item, index, query)
      ?? smartListLocalSortKeyFromItem(item);
  }

  private cacheableConfig(): SmartListCacheableConfig<T, TFilters> | null {
    const cacheable = this.config.cacheable;
    if (cacheable === true) {
      return {};
    }
    return cacheable && typeof cacheable === 'object' ? cacheable : null;
  }

  private sortableConfig(): SmartListSortableConfig<T, TFilters> | null {
    const sortable = this.config.sortable;
    if (sortable === true) {
      return {};
    }
    return sortable && typeof sortable === 'object' ? sortable : null;
  }

  private resolvedConverter<TSource>(
    query: ListQuery<TFilters>
  ): SmartListConverter<TSource, T, TFilters> | null {
    const converter = this.config.converter;
    if (!converter) {
      return null;
    }
    const resolved = typeof converter === 'function' ? converter(query) : converter;
    return resolved as SmartListConverter<TSource, T, TFilters> | null;
  }

  private converterOptions(query: ListQuery<TFilters>, context = this.converterContext): ListQuery<TFilters> {
    return context === null || context === undefined
      ? query
      : {
        ...query,
        context
      } as ListQuery<TFilters>;
  }

  // Every path yields a non-blank key: a normalized identity, the item key or its position.
  private cacheTrackKey(
    item: T | undefined,
    index: number,
    query: ListQuery<TFilters>,
    trackBy?: (index: number, item: T) => unknown
  ): string | number {
    if (item === undefined || trackBy) {
      return this.visibleSyncTrackKey(item, index, trackBy);
    }
    const identity = this.cacheableConfig()?.identity;
    if (!identity) {
      return this.visibleSyncTrackKey(item, index);
    }
    const key = identity(item, index, query);
    if (key === null || key === undefined) {
      return this.visibleSyncTrackKey(item, index);
    }
    const normalized = `${key}`.trim();
    if (normalized.length > 0) {
      return normalized;
    }
    const itemKey = smartListItemKeyFromItem(item);
    return itemKey ?? this.visibleSyncTrackKey(item, index);
  }

  private visibleSyncTrackKey(
    item: T | undefined,
    index: number,
    trackBy?: (index: number, item: T) => unknown
  ): string | number {
    if (item === undefined) {
      return `smart-list-sync:missing:${index}`;
    }
    const key = trackBy?.(index, item) ?? this.config.trackBy?.(index, item);
    if (key === null || key === undefined) {
      return smartListItemKeyFromItem(item) ?? index;
    }
    const normalized = String(key).trim();
    return normalized.length > 0 ? normalized : smartListItemKeyFromItem(item) ?? index;
  }

  private fallbackResolvedTrackKey(index: number, item: T): string {
    return `smart-list-track:${this.trackItemInstanceToken(item, index)}`;
  }

  private pageTrackKey(index: number, item: T): string {
    const itemKey = smartListItemKeyFromItem(item);
    return this.normalizedConfiguredTrackKey(index, item)
      ?? (itemKey === null ? null : `${itemKey}`)
      ?? this.fallbackResolvedTrackKey(index, item);
  }

  private trackItemInstanceToken(item: T, index: number): string {
    if (item && (typeof item === 'object' || typeof item === 'function')) {
      const reference = item as object;
      let token = this.fallbackTrackKeyByObject.get(reference);
      if (!token) {
        token = `obj-${++this.fallbackTrackKeySequence}`;
        this.fallbackTrackKeyByObject.set(reference, token);
      }
      return `${token}:${index}`;
    }
    return `idx-${index}:${String(item)}`;
  }

  private scheduleNativePrependReveal(): void {
    const revealPx = this.prependRevealPx();
    const run = () => {
      const scrollElement = this.scrollHostRef?.nativeElement;
      if (!scrollElement || this.currentViewMode !== 'list') {
        return;
      }
      if (revealPx > 0) {
        scrollElement.scrollTop = Math.max(0, scrollElement.scrollTop - revealPx);
      }
      if (this.shouldShowStickyHeader()) {
        this.updateStickyLabel(scrollElement.scrollTop);
      } else {
        this.stickyLabel = this.resolveEmptyStickyLabel();
      }
      this.updateScrollProgress(scrollElement);
      this.emitState();
      this.cdr.markForCheck();
    };

    this.afterListLayout(run);
  }

  private scheduleFinalInitialListAnchor(): void {
    if (this.initialListScrollAnchor() !== 'end') {
      return;
    }

    const run = () => {
      const scrollElement = this.scrollHostRef?.nativeElement;
      if (!scrollElement || this.currentViewMode !== 'list') {
        return;
      }
      scrollElement.scrollTop = scrollElement.scrollHeight;
      if (this.shouldShowStickyHeader()) {
        this.updateStickyLabel(scrollElement.scrollTop);
      } else {
        this.stickyLabel = this.resolveEmptyStickyLabel();
      }
      this.updateScrollProgress(scrollElement);
      this.emitState();
      this.cdr.markForCheck();
    };

    if (!this.afterViewInit) {
      run();
      return;
    }
    if (typeof globalThis.requestAnimationFrame === 'function') {
      globalThis.requestAnimationFrame(() =>
        globalThis.requestAnimationFrame(() =>
          globalThis.requestAnimationFrame(run)
        )
      );
      return;
    }
    setTimeout(run, 0);
  }

  private syncGroups(): void {
    this.rowByKey.clear();
    this.lookupPositions?.clear();
    this.invalidateRenderedRows();
    if (this.currentViewMode !== 'list' || !this.items.length) {
      this.resolvedListTrackKeys = [];
      this.groups = [];
      this.stickyLabel = this.resolveEmptyStickyLabel();
      return;
    }

    const groupBy = this.config.groupBy;
    if (groupBy) {
      const query = this.currentQuery();
      this.groups = groupSmartListItems(this.items, item => groupBy(item, query));
    } else {
      this.groups = groupSmartListItems(this.items, null);
    }
    this.rebuildResolvedListTrackKeys();
    if (!this.groups.length || !this.shouldShowStickyHeader()) {
      this.stickyLabel = this.resolveEmptyStickyLabel();
    } else if (groupBy && (!this.stickyLabel || this.stickyLabel === this.resolveEmptyStickyLabel())) {
      this.stickyLabel = this.groups[0].label;
    }
  }

  private applyPageSnapshot(snapshot: StepperSnapshot<Date, SmartListPage, T>): void {
    if (!this.isPageMode()) {
      this.pages = [];
      this.items = [];
      this.total = 0;
      this.stickyLabel = this.resolveEmptyStickyLabel();
      return;
    }

    this.pages = [...snapshot.pages];
    this.items = [...snapshot.activeItems];
    this.total = snapshot.activeTotal;
    this.pageIndex = 0;
    this.hasMore = false;
    this.invalidateRenderedRows();
    this.groups = [];
    this.stickyLabel = snapshot.stickyLabel || this.resolveEmptyStickyLabel();
    this.finiteStepper.syncBounds();
    this.finishAfterRender();
  }

  private seedPageProgress(): void {
    if (!this.isPageMode() || !this.hasPageItems()) {
      this.progress = 0;
      this.scrollable = false;
      return;
    }
    const surface = this.stepper.surfaceState(this.scrollHostRef?.nativeElement ?? null);
    this.scrollable = surface.scrollable;
    this.progress = surface.progress;
  }

  private clearPageViewCache(): void {
    this.stepper.reset();
    this.pages = [];
  }

  private updateStickyLabel(scrollTop: number): void {
    if (!this.shouldShowStickyHeader() || this.groups.length === 0) {
      this.stickyHeaderHeightPx = 0;
      this.stickyLabel = this.resolveEmptyStickyLabel();
      return;
    }
    const scrollElement = this.scrollHostRef?.nativeElement;
    if (!scrollElement) {
      this.stickyHeaderHeightPx = 0;
      this.stickyLabel = this.groups[0].label;
      return;
    }
    const stickyHeader = this.ownedListElement<HTMLElement>(scrollElement, '.smart-list__sticky');
    const stickyHeaderHeight = stickyHeader?.offsetHeight ?? 0;
    this.stickyHeaderHeightPx = stickyHeaderHeight;
    const boundaries = this.ownedListElements<HTMLElement>(
      scrollElement,
      '.smart-list__item-shell[data-group-label], .smart-list__group-marker[data-group-label]'
    );
    this.stickyLabel = stickyGroupLabel(boundaries, scrollTop, stickyHeaderHeight, this.groups[0].label);
  }

  private updateScrollProgress(scrollElement?: HTMLDivElement | null): void {
    const target = scrollElement ?? this.scrollHostRef?.nativeElement;
    if (!target) {
      this.scrollable = false;
      this.progress = 0;
      return;
    }
    if (this.isHorizontalList()) {
      const maxHorizontalScroll = Math.max(0, target.scrollWidth - target.clientWidth);
      const scrollOffset = Math.max(0, target.scrollLeft);
      this.scrollable = maxHorizontalScroll > 1;
      this.progress = maxHorizontalScroll > 1
        ? clampProgress(scrollOffset / maxHorizontalScroll)
        : 0;
      return;
    }
    const maxVerticalScroll = Math.max(0, target.scrollHeight - target.clientHeight);
    const scrollOffset = this.isReversedListFlow()
      ? Math.abs(target.scrollTop)
      : target.scrollTop;
    this.scrollable = maxVerticalScroll > 1;
    this.progress = maxVerticalScroll > 1
      ? clampProgress(scrollOffset / maxVerticalScroll)
      : 0;
  }

  private maybeAutoloadToFillViewport(target: HTMLDivElement): void {
    if (this.currentViewMode !== 'list' || this.loading || !this.hasMore) {
      return;
    }
    if (this.shouldRenderHostedFullscreenOverlay()) {
      // Hosted fullscreen pagination preloads from cursor position instead of scroll height.
      // The occluded backing list can be heightless, which would otherwise eagerly drain all pages on mount.
      return;
    }
    const maxScroll = this.isHorizontalList()
      ? Math.max(0, target.scrollWidth - target.clientWidth)
      : Math.max(0, target.scrollHeight - target.clientHeight);
    if (maxScroll > 1) {
      return;
    }
    void this.loadNextPage();
  }

  private applyPageSurfaceState(
    scrollElement?: HTMLDivElement | null,
    state?: StepperSurfaceState
  ): void {
    const target = scrollElement ?? this.scrollElement();
    const surface = state ?? this.stepper.surfaceState(target);

    const measured = !!target && this.pages.length > 0;
    this.stickyLabel = visiblePageLabel(this.pages, measured ? surface.pageIndex : 0, surface.label)
      || this.resolveEmptyStickyLabel();
    if (!measured) {
      this.stickyHeaderHeightPx = 0;
      this.scrollable = false;
      this.progress = 0;
      return;
    }

    this.stickyHeaderHeightPx = this.stickyHeaderHeight(target);
    this.scrollable = surface.scrollable;
    this.progress = surface.progress;
  }

  private refreshSurfaceSoon(): void {
    const refresh = () => {
      if (this.isPageMode()) {
        this.applyPageSurfaceState();
        this.focusVisibleWeekCounterHourSoon();
      } else {
        this.updateStickyLabel(this.scrollHostRef?.nativeElement?.scrollTop ?? 0);
        this.updateListSnapNearEndSuppression();
        this.updateAutoFooterSpacerHeight();
        this.updateScrollProgress();
      }
      this.emitState();
      this.cdr.markForCheck();
    };
    this.afterListLayout(refresh);
  }

  private focusVisibleWeekCounterHourSoon(): void {
    if (!this.isWeekMode() || !this.isCounterPageVariant()) {
      this.weekCounterViewportPageKey = null;
      return;
    }

    const scrollElement = this.scrollHostRef?.nativeElement;
    const pages = this.pages;
    if (!scrollElement || pages.length === 0) {
      return;
    }

    const pageIndex = this.stepper.currentPageIndex(scrollElement, pages.length);
    const visiblePageKey = pages[pageIndex]?.key;
    if (!visiblePageKey || this.weekCounterViewportPageKey === visiblePageKey) {
      return;
    }

    const run = () => {
      const currentScrollElement = this.scrollHostRef?.nativeElement;
      if (!currentScrollElement || !this.isWeekMode() || !this.isCounterPageVariant()) {
        return;
      }
      const pageElements = Array.from(
        currentScrollElement.querySelectorAll<HTMLElement>('.smart-list__page--week')
      );
      const currentPages = this.pages;
      const currentPageIndex = this.stepper.currentPageIndex(currentScrollElement, currentPages.length);
      const currentVisiblePageKey = currentPages[currentPageIndex]?.key;
      if (!currentVisiblePageKey || currentVisiblePageKey !== visiblePageKey) {
        return;
      }
      const pageElement = pageElements[currentPageIndex];
      if (!pageElement) {
        return;
      }
      const firstBadge = pageElement.querySelector<HTMLElement>('.smart-list__week-hour-counter');
      this.weekCounterViewportPageKey = currentVisiblePageKey;
      if (!firstBadge) {
        return;
      }
      const slot = firstBadge.closest<HTMLElement>('.smart-list__week-counter-slot');
      if (!slot) {
        return;
      }
      const targetTop = Math.max(0, slot.offsetTop - 10);
      if (Math.abs(currentScrollElement.scrollTop - targetTop) <= 1) {
        return;
      }
      currentScrollElement.scrollTop = targetTop;
      this.applyPageSurfaceState(currentScrollElement);
      this.emitState();
      this.cdr.markForCheck();
    };

    if (typeof globalThis.requestAnimationFrame === 'function') {
      globalThis.requestAnimationFrame(() => globalThis.requestAnimationFrame(run));
      return;
    }
    setTimeout(run, 0);
  }

  private scheduleInitialListSnap(): void {
    const run = () => {
      const scrollElement = this.scrollHostRef?.nativeElement;
      if (!scrollElement || this.currentViewMode !== 'list') {
        return;
      }
      if (!this.shouldBootstrapInitialListSnap(scrollElement)) {
        return;
      }
      if (this.isHorizontalList() || scrollElement.scrollTop > 1) {
        return;
      }
      const firstSnapTarget = this.listCardSnapTargets(scrollElement)[0] ?? null;
      if (!firstSnapTarget) {
        return;
      }
      const maxVerticalScroll = Math.max(0, scrollElement.scrollHeight - scrollElement.clientHeight);
      if (maxVerticalScroll <= 1) {
        return;
      }
      const finalTop = this.listSnapTargetPosition(scrollElement, firstSnapTarget);
      const overshootTop = Math.min(maxVerticalScroll, finalTop + 28);
      if (overshootTop <= finalTop + 1) {
        return;
      }

      const previousScrollBehavior = scrollElement.style.scrollBehavior;
      scrollElement.style.scrollBehavior = 'auto';
      scrollElement.scrollTop = overshootTop;
      const appliedTop = scrollElement.scrollTop;

      const settle = () => {
        const currentScrollElement = this.scrollHostRef?.nativeElement;
        if (!currentScrollElement || currentScrollElement !== scrollElement) {
          return;
        }
        scrollElement.style.scrollBehavior = previousScrollBehavior;
        if (scrollElement.scrollTop !== appliedTop) {
          return;
        }
        this.guardListSnapSettle();
        scrollElement.scrollTo({ top: finalTop, behavior: 'smooth' });
      };

      if (typeof globalThis.requestAnimationFrame === 'function') {
        globalThis.requestAnimationFrame(() => settle());
        return;
      }
      setTimeout(settle, 0);
    };

    if (!this.afterViewInit) {
      return;
    }
    if (typeof globalThis.requestAnimationFrame === 'function') {
      globalThis.requestAnimationFrame(() => globalThis.requestAnimationFrame(run));
      return;
    }
    setTimeout(run, 0);
  }

  private shouldBootstrapInitialListSnap(_scrollElement: HTMLDivElement): boolean {
    return !this.isHorizontalList()
      && this.resolvedListLayout() === 'card-grid'
      && this.resolvedSnapMode() !== 'none';
  }

  private scheduleListSnapSettle(scrollElement: HTMLDivElement): void {
    if (!this.shouldUseSmoothListSnapSettle(scrollElement)) {
      this.clearListSnapSettleTimer();
      return;
    }

    this.clearListSnapSettleTimer();
    this.listSnapSettleTimer = setTimeout(() => {
      this.listSnapSettleTimer = null;
      this.settleListSnapSmoothly(scrollElement);
    }, SmartListComponent.LIST_SNAP_SETTLE_DELAY_MS);
  }

  private shouldUseSmoothListSnapSettle(scrollElement: HTMLDivElement): boolean {
    return !this.suppressListSnapSettle
      && !this.suppressListSnapNearEnd
      && !this.isTouchingSurface
      && !this.horizontalListScrollInProgress
      && this.currentViewMode === 'list'
      && this.resolvedListLayout() === 'card-grid'
      && (!this.isHorizontalList() || this.isCompactHorizontalViewport())
      && this.resolvedSnapMode() !== 'none'
      && scrollElement === this.scrollHostRef?.nativeElement;
  }

  private isCompactHorizontalViewport(): boolean {
    return isMobileViewport();
  }

  private shouldUseHorizontalMobileStepper(): boolean {
    return this.currentViewMode === 'list'
      && this.isHorizontalList()
      && this.resolvedMobileStepper()
      && isMobileViewport();
  }

  private shouldUseTimelineMobileStepper(): boolean {
    return this.isTimelineMode()
      && this.resolvedMobileStepper()
      && isMobileViewport();
  }

  private usesTimelineViewportScroll(scrollElement: HTMLDivElement | null): boolean {
    return this.isTimelineMode()
      && this.pages.length === 1
      && !!scrollElement
      && scrollElement.scrollWidth > scrollElement.clientWidth + 1;
  }

  private canScrollTimelineViewport(direction: -1 | 1, scrollElement: HTMLDivElement): boolean {
    const maxScrollLeft = Math.max(0, scrollElement.scrollWidth - scrollElement.clientWidth);
    return direction < 0
      ? scrollElement.scrollLeft > 1
      : scrollElement.scrollLeft < maxScrollLeft - 1;
  }

  private moveTimelineViewport(direction: -1 | 1): void {
    const scrollElement = this.scrollHostRef?.nativeElement;
    if (!scrollElement) return;
    if (!this.usesTimelineViewportScroll(scrollElement)) {
      this.stepper.navigateBy(direction);
      return;
    }
    const firstCell = scrollElement.querySelector<HTMLElement>('.smart-list__timeline-header-cell');
    const cellWidth = firstCell?.getBoundingClientRect().width ?? 0;
    const visibleCellCount = cellWidth > 0
      ? Math.max(1, Math.floor((scrollElement.clientWidth + 1) / cellWidth))
      : 1;
    const stepWidth = cellWidth > 0
      ? visibleCellCount * cellWidth
      : Math.max(1, scrollElement.clientWidth);
    const maxScrollLeft = Math.max(0, scrollElement.scrollWidth - scrollElement.clientWidth);
    const targetLeft = Math.max(0, Math.min(maxScrollLeft, scrollElement.scrollLeft + (direction * stepWidth)));
    scrollElement.scrollTo({ left: targetLeft, behavior: 'smooth' });
  }

  private updateTimelineViewportScrollState(scrollElement: HTMLDivElement): void {
    // usesTimelineViewportScroll admits only viewports with a positive range.
    const maxScrollLeft = scrollElement.scrollWidth - scrollElement.clientWidth;
    this.scrollable = true;
    this.progress = clampProgress(scrollElement.scrollLeft / maxScrollLeft);
    this.emitState();
    this.cdr.markForCheck();
  }

  private beginHorizontalListScroll(scrollElement: HTMLDivElement): void {
    if (!this.isHorizontalList() || scrollElement !== this.scrollHostRef?.nativeElement) {
      return;
    }
    this.clearListSnapSettleTimer();
    if (this.horizontalListScrollInProgress) {
      return;
    }
    this.horizontalListScrollInProgress = true;
    this.cdr.markForCheck();
  }

  private scheduleHorizontalListScrollEnd(scrollElement: HTMLDivElement): void {
    if (!this.isHorizontalList() || scrollElement !== this.scrollHostRef?.nativeElement) {
      this.clearHorizontalListScrollEndTimer();
      return;
    }
    if (this.horizontalListScrollEndTimer) {
      clearTimeout(this.horizontalListScrollEndTimer);
    }
    this.horizontalListScrollEndTimer = setTimeout(() => {
      this.horizontalListScrollEndTimer = null;
      this.finishHorizontalListScroll(scrollElement);
    }, SmartListComponent.LIST_SNAP_SETTLE_DELAY_MS);
  }

  private finishHorizontalListScroll(scrollElement: HTMLDivElement): void {
    this.clearHorizontalListScrollEndTimer();
    if (!this.isHorizontalList() || scrollElement !== this.scrollHostRef?.nativeElement) {
      return;
    }
    if (this.shouldUseHorizontalMobileStepper()) {
      return;
    }
    this.settleListSnapSmoothly(scrollElement);
  }

  private settleListSnapSmoothly(scrollElement: HTMLDivElement): void {
    if (!this.shouldUseSmoothListSnapSettle(scrollElement)) {
      return;
    }

    const nearestTarget = this.nearestListSnapTarget(scrollElement);
    if (!nearestTarget) {
      return;
    }

    const targetPosition = this.listSnapTargetPosition(scrollElement, nearestTarget);
    const currentPosition = this.listSnapScrollPosition(scrollElement);
    if (Math.abs(currentPosition - targetPosition) <= 2) {
      return;
    }

    this.guardListSnapSettle();
    this.scrollToListSnapPosition(scrollElement, targetPosition, 'smooth');
  }

  private nearestListSnapTarget(scrollElement: HTMLDivElement): HTMLElement | null {
    const targets = this.listCardSnapTargets(scrollElement);
    if (targets.length === 0) {
      return null;
    }

    const currentPosition = this.listSnapScrollPosition(scrollElement);
    return targets.reduce<HTMLElement>((nearest, candidate) => {
      const nearestDistance = Math.abs(this.listSnapTargetPosition(scrollElement, nearest) - currentPosition);
      const candidateDistance = Math.abs(this.listSnapTargetPosition(scrollElement, candidate) - currentPosition);
      return candidateDistance < nearestDistance ? candidate : nearest;
    }, targets[0]);
  }

  private cancelSnapGuardTimer(): void {
    if (this.listSnapSettleGuardTimer) {
      clearTimeout(this.listSnapSettleGuardTimer);
      this.listSnapSettleGuardTimer = null;
    }
  }

  private guardListSnapSettle(): void {
    this.suppressListSnapSettle = true;
    this.cancelSnapGuardTimer();
    this.listSnapSettleGuardTimer = setTimeout(() => {
      this.listSnapSettleGuardTimer = null;
      this.suppressListSnapSettle = false;
    }, SmartListComponent.LIST_SNAP_SETTLE_GUARD_MS);
  }

  private clearListSnapSettleTimer(): void {
    if (!this.listSnapSettleTimer) {
      return;
    }
    clearTimeout(this.listSnapSettleTimer);
    this.listSnapSettleTimer = null;
  }

  private clearListSnapSettleTimers(): void {
    this.clearListSnapSettleTimer();
    this.clearHorizontalListScrollEndTimer();
    this.cancelSnapGuardTimer();
    this.suppressListSnapSettle = false;
  }

  private clearHorizontalListScrollEndTimer(): void {
    if (this.horizontalListScrollEndTimer) {
      clearTimeout(this.horizontalListScrollEndTimer);
      this.horizontalListScrollEndTimer = null;
    }
    if (this.horizontalListScrollInProgress) {
      this.horizontalListScrollInProgress = false;
      this.cdr.markForCheck();
    }
  }

  private updateAutoFooterSpacerHeight(scrollElement?: HTMLDivElement | null): void {
    void scrollElement;
    if (this.presentation === 'fullscreen') {
      this.autoFooterSpacerHeightPx = 0;
      return;
    }
    this.autoFooterSpacerHeightPx = this.activeDockedMenuHeightPx();
  }

  private revealDockedItemMenuSoon(item: T): void {
    const prepare = () => {
      this.updateAutoFooterSpacerHeight();
      this.cdr.markForCheck();
      const reveal = () => this.revealDockedItemMenu(item);
      if (typeof globalThis.requestAnimationFrame === 'function') {
        globalThis.requestAnimationFrame(reveal);
        return;
      }
      setTimeout(reveal, 0);
    };
    if (typeof globalThis.requestAnimationFrame === 'function') {
      globalThis.requestAnimationFrame(() => globalThis.requestAnimationFrame(prepare));
      return;
    }
    setTimeout(prepare, 0);
  }

  private revealDockedItemMenu(item: T): void {
    const scrollElement = this.scrollHostRef?.nativeElement;
    const dockHeight = this.activeDockedMenuHeightPx();
    if (!scrollElement || dockHeight <= 0) {
      return;
    }
    const itemIndex = this.items.indexOf(item);
    if (itemIndex < 0) {
      return;
    }
    const itemElement = this.ownedListElement<HTMLElement>(
      scrollElement,
      `.smart-list__item-shell[data-smart-list-index="${itemIndex}"]`
    );
    if (!itemElement) {
      return;
    }
    const scrollRect = scrollElement.getBoundingClientRect();
    const itemRect = itemElement.getBoundingClientRect();
    const safeBottom = scrollRect.bottom - dockHeight - 8;
    if (itemRect.bottom <= safeBottom) {
      return;
    }
    scrollElement.scrollTop += itemRect.bottom - safeBottom;
    this.updateScrollProgress(scrollElement);
    this.emitState();
    this.cdr.markForCheck();
  }

  private activeDockedMenuHeightPx(): number {
    const outlet = this.paginationMenuOutlet;
    return outlet?.isDocked() ? outlet.heightPx() : 0;
  }

  private listCardSnapTargets(scrollElement: HTMLDivElement): HTMLElement[] {
    return this.ownedListElements<HTMLElement>(scrollElement, '.smart-list__item-shell[data-smart-list-index]');
  }

private updateListSnapNearEndSuppression(scrollElement?: HTMLDivElement | null): void {
    const target = scrollElement ?? this.scrollHostRef?.nativeElement;
    let nextValue = this.shouldSuppressListSnapNearEnd(target);

    // If locked, force it to stay suppressed even though we are no longer at the end
    if (this.suspendSnapReactivation && this.suppressListSnapNearEnd && !nextValue) {
      nextValue = true;
    }

    if (this.suppressListSnapNearEnd === nextValue) {
      return;
    }
    this.suppressListSnapNearEnd = nextValue;
    if (nextValue) {
      this.clearListSnapSettleTimer();
    }
    this.cdr.markForCheck();
  }

  private shouldSuppressListSnapNearEnd(scrollElement?: HTMLDivElement | null): boolean {
    if (
      !scrollElement
      || this.currentViewMode !== 'list'
      || this.resolvedListLayout() !== 'card-grid'
      || this.resolvedSnapMode() === 'none'
    ) {
      return false;
    }

    const maxScroll = this.listMaxScroll(scrollElement);
    if (maxScroll <= 1) {
      return false;
    }

    const lastReachableSnapPosition = this.lastReachableListSnapTargetPosition(scrollElement, maxScroll);
    if (lastReachableSnapPosition === null || maxScroll <= lastReachableSnapPosition + 1) {
      return false;
    }

    return this.listSnapScrollPosition(scrollElement) > lastReachableSnapPosition + 1;
  }

  private lastReachableListSnapTargetPosition(scrollElement: HTMLDivElement, maxPosition: number): number | null {
    const reachablePositions = this.listCardSnapTargets(scrollElement)
      .map(target => this.listSnapTargetPosition(scrollElement, target))
      .filter(position => position <= maxPosition + 1);
    if (reachablePositions.length === 0) {
      return null;
    }
    return Math.max(...reachablePositions);
  }

  private listMaxScroll(scrollElement: HTMLDivElement): number {
    return this.isHorizontalList()
      ? Math.max(0, scrollElement.scrollWidth - scrollElement.clientWidth)
      : Math.max(0, scrollElement.scrollHeight - scrollElement.clientHeight);
  }

  private listSnapScrollPosition(scrollElement: HTMLDivElement): number {
    return this.isHorizontalList()
      ? Math.max(0, scrollElement.scrollLeft)
      : Math.max(0, scrollElement.scrollTop);
  }

  private listSnapTargetPosition(scrollElement: HTMLDivElement, target: HTMLElement): number {
    const scrollPadding = this.listSnapPaddingStart(scrollElement);
    const targetOffset = this.isHorizontalList() ? target.offsetLeft : target.offsetTop;
    return Math.max(0, targetOffset - scrollPadding);
  }

  private scrollToListSnapPosition(
    scrollElement: HTMLDivElement,
    position: number,
    behavior: ScrollBehavior
  ): void {
    if (this.isHorizontalList()) {
      scrollElement.scrollTo({ left: position, behavior });
      return;
    }
    scrollElement.scrollTo({ top: position, behavior });
  }

  private stickyHeaderHeight(scrollElement: HTMLElement): number {
    return this.shouldShowStickyHeader()
      ? this.ownedListElement<HTMLElement>(scrollElement, '.smart-list__sticky')?.offsetHeight ?? 0
      : 0;
  }

  private listSnapPaddingStart(scrollElement: HTMLDivElement): number {
    const headerHeight = this.stickyHeaderHeight(scrollElement);
    return scrollPadding(globalThis.getComputedStyle?.(scrollElement), this.isHorizontalList(), headerHeight);
  }

  private resetScrollSoon(): void {
    const reset = () => {
      const scrollElement = this.scrollHostRef?.nativeElement;
      if (!scrollElement) {
        return;
      }
      scrollElement.scrollTop = 0;
      if (this.isPageMode()) {
        const initialIndex = this.stepper.initialPageIndex();
        this.stepper.clearInitialPageIndexOverride();
        const pageCount = this.stepper.pages().length || this.pages.length;
        const targetLeft = this.stepper.pageTargetLeft(scrollElement, initialIndex, pageCount);
        if (targetLeft >= 0) {
          this.stepper.suppressSettle = true;
          const previousScrollBehavior = scrollElement.style.scrollBehavior;
          const previousSnapType = scrollElement.style.scrollSnapType;
          scrollElement.style.scrollBehavior = 'auto';
          scrollElement.style.scrollSnapType = 'none';
          scrollElement.scrollLeft = targetLeft;
          scrollElement.style.scrollBehavior = previousScrollBehavior;
          const release = () => {
            scrollElement.style.scrollSnapType = previousSnapType;
            this.stepper.suppressSettle = false;
            this.applyPageSurfaceState(scrollElement);
            this.emitState();
            this.cdr.markForCheck();
          };
          if (typeof globalThis.requestAnimationFrame === 'function') {
            globalThis.requestAnimationFrame(() => release());
          } else {
            setTimeout(release, 0);
          }
        } else {
          this.applyPageSurfaceState(scrollElement);
        }
      } else {
        scrollElement.scrollLeft = 0;
        if (this.shouldShowStickyHeader()) {
          this.updateStickyLabel(0);
        } else {
          this.stickyLabel = this.resolveEmptyStickyLabel();
        }
        this.updateScrollProgress(scrollElement);
      }
      this.emitState();
      this.cdr.markForCheck();
    };
    if (!this.afterViewInit) {
      this.pendingScrollResetAfterViewInit = true;
      return;
    }
    this.pendingScrollResetAfterViewInit = false;
    if (typeof globalThis.requestAnimationFrame === 'function') {
      globalThis.requestAnimationFrame(() => globalThis.requestAnimationFrame(reset));
      return;
    }
    setTimeout(reset, 0);
  }

  private stopLoadingInterval(): void {
    if (this.loadingInterval) {
      clearInterval(this.loadingInterval);
      this.loadingInterval = null;
    }
  }

  private startLoadingAnimation(): void {
    this.pendingRender = null;
    this.loadingCounter += 1;
    if (this.loadingCounter > 1) {
      return;
    }
    this.loadingProgress = 0.02;
    this.loadingOverdue = false;
    this.loadingStartedAtMs = performance.now();
    if (this.loadingCompleteTimer) {
      clearTimeout(this.loadingCompleteTimer);
      this.loadingCompleteTimer = null;
    }
    this.stopLoadingInterval();
    this.updateLoadingWindow();
    this.flushSoon();
    this.loadingInterval = this.ngZone.runOutsideAngular(() =>
      setInterval(() => {
        this.updateLoadingWindow();
        this.flushSoon();
      }, 16)
    );
  }

  private endLoadingAnimation(options: { initial?: boolean; incoming?: ReadonlySet<T>; forceAnimatedCompletion?: boolean } = {}): void {
    if (this.loadingCounter === 0) {
      return;
    }
    this.loadingCounter = Math.max(0, this.loadingCounter - 1);
    if (this.loadingCounter !== 0) {
      return;
    }
    this.stopLoadingInterval();
    const forceAnimatedCompletion = options.forceAnimatedCompletion === true;
    if (this.loadFailed) {
      this.completeLoadingAnimation(forceAnimatedCompletion);
      return;
    }
    // Data is available for rendering. Keep the indicator until the new rows
    // have had a paint, without blocking pagination or starting another load.
    this.pendingRender = {
      initial: options.initial === true,
      incoming: options.incoming,
      finish: () => this.completeLoadingAnimation(forceAnimatedCompletion)
    };
    this.finishAfterRender();
  }

  private finishAfterRender(): void {
    const pending = this.pendingRender;
    if (!pending || !this.afterViewInit || (this.isPageMode() && this.stepper.renderDeferred)) return;
    afterNextRender(() => {
      if (pending !== this.pendingRender) return;
      this.afterListLayout(() => {
        if (pending !== this.pendingRender) return;
        this.pendingRender = null;
        pending.finish();
        this.cdr.markForCheck();
      });
    }, { injector: this.itemTemplateInjector });
  }

  private completeLoadingAnimation(forceAnimatedCompletion: boolean): void {
    const elapsed = Math.max(0, performance.now() - this.loadingStartedAtMs);
    if (!forceAnimatedCompletion && elapsed < SmartListComponent.QUICK_COMPLETE_THRESHOLD_MS) {
      this.loadingProgress = 0;
      this.loadingOverdue = false;
      this.loadingStartedAtMs = 0;
      this.emitState();
      this.flushSoon();
      return;
    }
    this.loadingProgress = 1;
    this.loadingOverdue = false;
    this.emitState();
    this.flushSoon();
    if (this.loadingCompleteTimer) {
      clearTimeout(this.loadingCompleteTimer);
    }
    this.loadingCompleteTimer = this.ngZone.runOutsideAngular(() =>
      setTimeout(() => {
        this.ngZone.run(() => {
          if (this.loadingCounter !== 0) {
            return;
          }
          this.loadingProgress = 0;
          this.loadingOverdue = false;
          this.loadingStartedAtMs = 0;
          this.loadingCompleteTimer = null;
          this.emitState();
          this.flushSoon();
          this.cdr.markForCheck();
        });
      }, 100)
    );
  }

  private clearLoadingAnimation(): void {
    this.pendingRender = null;
    this.stopLoadingInterval();
    if (this.loadingCompleteTimer) {
      clearTimeout(this.loadingCompleteTimer);
      this.loadingCompleteTimer = null;
    }
    this.loadingCounter = 0;
    this.loadingProgress = 0;
    this.loadingOverdue = false;
    this.loadingStartedAtMs = 0;
  }

  private resolvedLoadingDelayMs(): number {
    const configured = Number(this.config.loadingDelayMs);
    if (Number.isFinite(configured) && configured >= 0) {
      return Math.max(0, Math.trunc(configured));
    }
    return SmartListComponent.DEFAULT_LOADING_DELAY_MS;
  }

  protected resolvedLoadingWindowMs(): number {
    return Math.max(600, this.config.loadingWindowMs ?? this.defaults.loadingWindowMs);
  }

  private updateLoadingWindow(): void {
    if (!this.loading) {
      return;
    }
    const elapsed = Math.max(0, performance.now() - this.loadingStartedAtMs);
    const windowMs = this.resolvedLoadingWindowMs();
    const nextProgress = Math.min(1, Math.max(0, elapsed / windowMs));
    this.loadingProgress = Math.max(this.loadingProgress, nextProgress);
    this.loadingOverdue = elapsed >= windowMs && this.loadingCounter > 0;
  }

  private flushSoon(): void {
    if (this.flushScheduled) {
      return;
    }
    this.flushScheduled = true;
    this.ngZone.runOutsideAngular(() => {
      const flush = () => {
        this.ngZone.run(() => {
          this.flushScheduled = false;
          this.cdr.markForCheck();
        });
      };
      if (typeof globalThis.requestAnimationFrame === 'function') {
        globalThis.requestAnimationFrame(() => flush());
        return;
      }
      setTimeout(flush, 0);
    });
  }

  private emitState(): void {
    this.stateChange.emit(this.buildStateChange());
    this.emitViewportItems();
    this.syncPaginationAutoplay();
  }

  private emitViewportItems(): void {
    if (!this.viewportItemsChange.observed || this.currentViewMode !== 'list') return;
    const host = this.scrollHostRef?.nativeElement;
    if (!host) return;
    const bounds = host.getBoundingClientRect();
    if (bounds.width <= 0 || bounds.height <= 0) return;
    const visible = this.ownedListElements<HTMLElement>(host, '[data-smart-list-index]').flatMap(element => {
      const rect = element.getBoundingClientRect();
      if (rect.right <= bounds.left + 1 || rect.left >= bounds.right - 1
        || rect.bottom <= bounds.top + 1 || rect.top >= bounds.bottom - 1) return [];
      const item = this.items[Number(element.dataset['smartListIndex'])];
      return item === undefined ? [] : [item];
    });
    if (visible.length === this.viewportItems.length && visible.every((item, index) => item === this.viewportItems[index])) return;
    this.viewportItems = visible;
    this.viewportItemsChange.emit(visible);
  }

  private resolvedPaginationAutoplayMs(): number | null {
    const value = this.resolveConfigValue(this.config.pagination?.autoplayMs, null);
    const normalized = Math.trunc(Number(value));
    return Number.isFinite(normalized) && normalized >= 1000 ? normalized : null;
  }

  private syncPaginationAutoplay(): void {
    const autoplayMs = this.resolvedPaginationAutoplayMs();
    const canAutoplay = autoplayMs !== null
      && !this.autoplayPaused
      && this.currentViewMode === 'list'
      && this.isHorizontalList()
      && this.items.length > 1;
    if (!canAutoplay) {
      this.clearPaginationAutoplay();
      return;
    }
    if (this.autoplayTimer !== null) {
      return;
    }
    this.ngZone.runOutsideAngular(() => {
      this.autoplayTimer = setInterval(() => this.advancePaginationAutoplay(), autoplayMs);
    });
  }

  private advancePaginationAutoplay(): void {
    // A modal can pause autoplay without causing a list load.
    if (this.resolvedPaginationAutoplayMs() === null) return;
    const cursor = this.finiteStepper.state();
    if (cursor.total <= 1) {
      this.clearPaginationAutoplay();
      return;
    }
    const nextIndex = cursor.index >= cursor.total - 1 ? 0 : cursor.index + 1;
    this.ngZone.run(() => {
      void this.setCursorIndex(nextIndex);
    });
  }

  private pausePaginationAutoplay(): void {
    this.autoplayPaused = true;
    this.clearPaginationAutoplay();
  }

  private resetPaginationAutoplay(): void {
    this.autoplayPaused = false;
    this.clearPaginationAutoplay();
  }

  private clearPaginationAutoplay(): void {
    if (this.autoplayTimer === null) {
      return;
    }
    clearInterval(this.autoplayTimer);
    this.autoplayTimer = null;
  }

  private buildStateChange(): SmartListStateChange<T, TFilters> {
    const loadingVisible = this.isVisiblePageLoading();
    const cursor = this.finiteStepper.state();
    return {
      items: this.items,
      groups: this.groups,
      query: this.currentQuery(),
      total: this.total,
      currentView: this.currentViewKey,
      hasMore: this.hasMore,
      loading: loadingVisible,
      initialLoading: this.initialLoading || !!this.pendingRender?.initial,
      progress: this.progress,
      loadingProgress: loadingVisible ? Math.max(this.loadingProgress, this.stepper.pendingVisualKey ? 0.02 : 0) : 0,
      loadingOverdue: loadingVisible ? this.loadingOverdue : false,
      scrollable: this.scrollable,
      stickyLabel: this.stickyLabel || this.resolveEmptyStickyLabel(),
      cursorIndex: cursor.index,
      cursorTotal: cursor.total,
      cursorProgress: cursor.progress,
      cursorCanPrev: cursor.canPrev,
      cursorCanNext: cursor.canNext
    };
  }

  private shouldUseHostedFullscreenPagination(mode?: SmartListPaginationMode): boolean {
    return this.currentViewMode === 'list' && this.presentation === 'fullscreen'
      && (mode ?? this.resolvedPaginationMode()) !== 'scroll';
  }

  private alignRetainedListToFullscreenCursor(): void {
    if (!this.retainsFullscreenView() || !this.shouldRenderHostedFullscreenOverlay()) return;
    const host = this.scrollHostRef?.nativeElement;
    const index = this.finiteStepper.state().index;
    const row = host?.querySelector<HTMLElement>(`[data-smart-list-index="${index}"]`);
    if (!host || !row) return;
    const bounds = host.getBoundingClientRect();
    const rowBounds = row.getBoundingClientRect();
    // Only move the hidden list when paging has taken the cursor off screen.
    // Closing the overlay itself never scrolls or animates the list.
    if (rowBounds.top >= bounds.top && rowBounds.bottom <= bounds.bottom) return;
    host.scrollTo({ top: Math.max(0, host.scrollTop + rowBounds.top - bounds.top - this.stickyHeaderHeightPx), behavior: 'instant' });
  }

  private syncCursorIndexToVisibleListItem(): void {
    if (!this.shouldUseHostedFullscreenPagination() && !this.retainsFullscreenView()) {
      return;
    }
    const scrollElement = this.scrollHostRef?.nativeElement;
    if (!scrollElement || this.items.length === 0) {
      return;
    }
    const visibleIndex = this.firstVisibleListItemIndex(scrollElement);
    if (visibleIndex === null || visibleIndex === this.finiteStepper.state().index) {
      return;
    }
    void this.setCursorIndex(visibleIndex);
  }

  private syncHorizontalCursorIndexToVisibleListItem(scrollElement: HTMLDivElement): void {
    if (!this.isHorizontalList() || this.items.length === 0) {
      return;
    }
    if (this.horizontalCursorScrollLockTargetIndex !== null) {
      this.scheduleHorizontalCursorScrollLockRelease(scrollElement);
      return;
    }
    const visibleIndex = this.firstVisibleHorizontalListItemIndex(scrollElement);
    if (visibleIndex === null || visibleIndex === this.finiteStepper.state().index) {
      return;
    }
    this.finiteStepper.setIndex(visibleIndex, { notify: false });
    this.cdr.markForCheck();
  }

  private firstVisibleHorizontalListItemIndex(scrollElement: HTMLDivElement): number | null {
    const start = scrollElement.getBoundingClientRect().left;
    const rows = this.ownedListElements<HTMLElement>(scrollElement, '[data-smart-list-index]');
    return firstVisibleRow(rows, start, true);
  }

  private scrollHorizontalListItemIntoView(index: number, behavior: ScrollBehavior): void {
    if (!this.isHorizontalList()) {
      return;
    }
    const run = () => {
      const scrollElement = this.scrollHostRef?.nativeElement;
      if (!scrollElement || !this.isHorizontalList()) {
        return;
      }
      this.alignHorizontalItem(scrollElement, index, behavior);
      this.updateScrollProgress(scrollElement);
    };
    this.afterListLayout(run);
  }

  private alignHorizontalItem(scrollElement: HTMLDivElement, index: number, behavior: ScrollBehavior): void {
    const itemElement = this.ownedListElement<HTMLElement>(
      scrollElement,
      `.smart-list__item-shell[data-smart-list-index="${index}"]`
    );
    if (!itemElement) {
      return;
    }
    if (behavior === 'smooth') {
      this.horizontalCursorScrollLockTargetIndex = index;
      this.scheduleHorizontalCursorScrollLockRelease(scrollElement);
    } else {
      this.clearHorizontalCursorScrollLock();
    }
    this.scrollToListSnapPosition(scrollElement, this.listSnapTargetPosition(scrollElement, itemElement), behavior);
  }

  private syncHorizontalViewportAfterResize(): void {
    if (!this.afterViewInit || !this.isHorizontalList()) {
      return;
    }
    if (!this.shouldUseCompactHorizontal() && !this.shouldUseHorizontalMobileStepper()) {
      return;
    }
    this.scrollHorizontalListItemIntoView(this.finiteStepper.state().index, 'auto');
  }

  private scheduleHorizontalCursorScrollLockRelease(scrollElement: HTMLDivElement): void {
    if (this.horizontalCursorScrollLockTimer) {
      clearTimeout(this.horizontalCursorScrollLockTimer);
    }
    this.horizontalCursorScrollLockTimer = setTimeout(() => {
      this.horizontalCursorScrollLockTimer = null;
      const targetIndex = this.horizontalCursorScrollLockTargetIndex;
      this.horizontalCursorScrollLockTargetIndex = null;
      const currentScrollElement = this.scrollHostRef?.nativeElement;
      if (!currentScrollElement || currentScrollElement !== scrollElement || !this.isHorizontalList()) {
        return;
      }
      const finalIndex = this.firstVisibleHorizontalListItemIndex(currentScrollElement) ?? targetIndex;
      if (finalIndex === null || finalIndex === this.finiteStepper.index) {
        return;
      }
      this.finiteStepper.setIndex(finalIndex, { notify: false });
      this.emitState();
      this.cdr.markForCheck();
    }, 120);
  }

  private clearHorizontalCursorScrollLock(): void {
    if (this.horizontalCursorScrollLockTimer) {
      clearTimeout(this.horizontalCursorScrollLockTimer);
      this.horizontalCursorScrollLockTimer = null;
    }
    this.horizontalCursorScrollLockTargetIndex = null;
  }

  private firstVisibleListItemIndex(scrollElement: HTMLDivElement): number | null {
    const start = scrollElement.getBoundingClientRect().top + this.listTopInset(scrollElement);
    const rows = this.ownedListElements<HTMLElement>(scrollElement, '[data-smart-list-index]');
    return firstVisibleRow(rows, start, false);
  }

  private ratingAdvanceInFlight = false;

  private async handleHostedFullscreenRatingSelect(score: number, ratingSnapshot?: RatingSnapshot): Promise<void> {
    this.finishHostedFullscreenTransition();
    await this.config.pagination?.onRatingSelect?.(this.cursorItem(), score, this.currentQuery(), ratingSnapshot);
    if (!this.shouldUseHostedFullscreenPagination()) {
      return;
    }
    const canMoveToNextItem = this.finiteStepper.canMove(1);
    const canMoveToEmptyState = !canMoveToNextItem
      && this.shouldUseHostedFullscreenPagination()
      && this.finiteStepper.canMoveToEmptyCursor();
    if (!canMoveToNextItem && !canMoveToEmptyState) {
      return;
    }
    if (this.ratingAdvanceInFlight) {
      return;
    }
    this.ratingAdvanceInFlight = true;
    try {
      await this.wait(120);
      if (!this.shouldUseHostedFullscreenPagination() || this.finiteStepper.animating) {
        return;
      }
      await this.advanceHostedFullscreenPagination(1, { allowEmptyTarget: canMoveToEmptyState });
    } finally {
      this.ratingAdvanceInFlight = false;
    }
  }

  private async advanceHostedFullscreenPagination(
    delta: number,
    options: { allowEmptyTarget?: boolean } = {}
  ): Promise<boolean> {
    if (!this.shouldUseHostedFullscreenPagination() || this.finiteStepper.animating) {
      return false;
    }
    const normalizedDelta = Math.trunc(delta);
    const allowEmptyTarget = options.allowEmptyTarget === true
      && normalizedDelta > 0
      && this.shouldUseHostedFullscreenPagination()
      && this.finiteStepper.canMoveToEmptyCursor();
    if (!this.finiteStepper.canMove(normalizedDelta) && !allowEmptyTarget) {
      return false;
    }
    const currentIndex = this.finiteStepper.state().index;
    const targetIndex = currentIndex + normalizedDelta;
    const targetIsEmptyState = allowEmptyTarget && targetIndex === this.finiteStepper.cursorTotal();
    if (!targetIsEmptyState && !await this.ensureHostedFullscreenTargetLoaded(targetIndex)) {
      return false;
    }
    if (normalizedDelta > 0) {
      const previewIndex = currentIndex + (SmartListComponent.HOSTED_FULLSCREEN_STACK_SIZE - 1);
      await this.ensureHostedFullscreenTargetLoaded(previewIndex);
    }
    if (!this.shouldUseHostedFullscreenPagination()) {
      return false;
    }
    const currentItem = this.cursorItem();
    if (!currentItem) {
      return this.moveCursor(normalizedDelta);
    }
    this.finiteStepper.setEmptyCursor(targetIsEmptyState, { notify: false });
    this.finiteStepper.setIndex(targetIndex, { notify: false });
    this.finiteStepper.syncBounds();
    this.emitState();
    this.cdr.markForCheck();
    this.hostedFullscreenPendingDelta = normalizedDelta;
    this.finiteStepper.beginTransition(currentItem);
    if (this.currentViewMode === 'list' && this.presentation === 'fullscreen' && this.hasMore && !this.loading) {
      const remaining = this.items.length - (this.finiteStepper.index + 1);
      if (remaining <= SmartListComponent.HOSTED_FULLSCREEN_STACK_SIZE - 1) {
        void this.loadNextPage();
      }
    }
    this.startHostedFullscreenTransitionTimer();
    return true;
  }

  private async ensureHostedFullscreenTargetLoaded(index: number): Promise<boolean> {
    const normalizedIndex = Math.max(0, Math.trunc(index));
    if (!this.shouldUseHostedFullscreenPagination() || normalizedIndex < this.items.length || normalizedIndex === this.total) {
      return true;
    }
    let waitTicks = 0;
    while (this.items.length <= normalizedIndex) {
      if (!this.hasMore && !this.loading) {
        return false;
      }
      if (!this.loading) {
        await this.loadNextPage();
        waitTicks = 0;
        continue;
      }
      await this.wait(16);
      waitTicks += 1;
      if (waitTicks >= 320 && this.items.length <= normalizedIndex) {
        return false;
      }
    }
    return true;
  }

  private isVisiblePageLoading(): boolean {
    if (!this.isPageMode()) {
      return this.hasLoadingProgress();
    }
    if (this.pendingRender || this.stepper.pendingVisualKey) {
      return true;
    }
    if (this.initialLoading) {
      return this.hasLoadingProgress();
    }
    if (!this.stepper.pendingPageKey) {
      return false;
    }
    return this.stepper.pageKey(this.visiblePageAnchor()) === this.stepper.pendingPageKey
      && this.hasLoadingProgress();
  }

  private hasLoadingProgress(): boolean {
    return this.loading || this.loadingProgress > 0;
  }

  private visiblePageAnchor(): Date {
    return this.stepper.currentAnchor() ?? this.currentPageAnchor();
  }

  private currentQuery(page = this.pageIndex): ListQuery<TFilters> {
    if (!this.isPageMode()) {
      return this.currentBaseQuery(page);
    }
    return this.stepper.queryForAnchor(this.visiblePageAnchor(), this.currentBaseQuery(0));
  }

  private currentBaseQuery(page = this.pageIndex): ListQuery<TFilters> {
    const baseQuery = this.query ?? {};
    const nextFilters = { ...this.config.defaultFilters, ...baseQuery.filters } as TFilters;
    const pageSize = this.resolveEffectivePageSize();
    const query: ListQuery<TFilters> = {
      page: this.currentViewMode === 'list' ? page : 0,
      pageSize,
      cursor: this.currentViewMode === 'list' ? this.nextPageCursor : undefined,
      sort: baseQuery.sort ?? this.config.defaultSort,
      direction: baseQuery.direction ?? this.config.defaultDirection,
      filters: Object.keys(nextFilters as object).length > 0 ? nextFilters : undefined,
      groupBy: this.currentViewMode === 'list'
        ? baseQuery.groupBy ?? this.config.defaultGroupBy
        : undefined,
      view: this.currentViewKey ?? undefined
    };
    return query;
  }

  private loadQuery(page = this.pageIndex, isInitial = false): ListQuery<TFilters> {
    const query = this.currentQuery(page);
    if (!isInitial) {
      return query;
    }
    const initialPageSize = this.config.initialPageSize;
    if (!Number.isFinite(initialPageSize)) {
      return query;
    }
    return {
      ...query,
      pageSize: this.resolveEffectiveInitialPageSize(query.pageSize, Number(initialPageSize))
    };
  }

  private resolveViewKey(): string | null {
    return this.query?.view?.trim() || this.config.defaultView?.trim() || null;
  }

  private resolveViewMode(viewKey: string | null): SmartListViewMode {
    if (viewKey === 'month' || viewKey === 'week' || viewKey === 'timeline') {
      return viewKey;
    }
    return 'list';
  }

  private pageAdapterForMode(mode: SmartListPageMode): AnySmartListPageAdapter<T, TFilters> | null {
    return SmartListCalendarAdapter.getInstance<T, TFilters>(mode)
      ?? SmartListTimelineAdapter.getInstance<T, TFilters>(mode);
  }

  private resolveEmptyStickyLabel(): string {
    return this.resolveText(this.config.emptyStickyLabel, this.i18n.translate('no.items'));
  }

  private resolveText(value: string | ((query: ListQuery<TFilters>) => string) | undefined, fallback: string): string {
    if (typeof value === 'function') {
      const resolved = value(this.currentQuery());
      return typeof resolved === 'string' && resolved.trim() ? resolved : fallback;
    }
    if (typeof value === 'string' && value.trim()) {
      return value;
    }
    return fallback;
  }

  private resolvedPollIntervalMs(): number {
    return Math.max(0, Math.trunc(Number(this.resolveConfigValue(this.config.pollIntervalMs, null)) || 0));
  }

  private resolveConfigValue<TValue>(value: TValue | ((query: ListQuery<TFilters>) => TValue) | undefined, fallback: TValue): TValue {
    if (typeof value === 'function') {
      return (value as (query: ListQuery<TFilters>) => TValue)(this.currentQuery());
    }
    return value ?? fallback;
  }

  private wait(delayMs: number, signal?: AbortSignal): Promise<void> {
    if (delayMs <= 0) {
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      if (signal?.aborted) {
        reject(this.createAbortError());
        return;
      }
      const timer = setTimeout(() => {
        cleanup();
        resolve();
      }, delayMs);
      const onAbort = () => {
        cleanup();
        reject(this.createAbortError());
      };
      const cleanup = () => {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
      };
      signal?.addEventListener('abort', onAbort, { once: true });
    });
  }

  private createAbortError(): Error {
    const error = new Error('Request aborted.');
    error.name = 'AbortError';
    return error;
  }

  private isAbortError(error: unknown): boolean {
    return error instanceof Error && error.name === 'AbortError';
  }

  private startHostedFullscreenTransitionTimer(): void {
    this.clearHostedFullscreenTransitionTimer();
    this.hostedFullscreenTransitionTimer = setTimeout(() => {
      this.hostedFullscreenTransitionTimer = null;
      this.finishHostedFullscreenTransition();
    }, SmartListComponent.HOSTED_FULLSCREEN_PAGE_CURL_DURATION_MS + 48);
  }

  private clearHostedFullscreenTransitionTimer(): void {
    if (!this.hostedFullscreenTransitionTimer) {
      return;
    }
    clearTimeout(this.hostedFullscreenTransitionTimer);
    this.hostedFullscreenTransitionTimer = null;
  }

  private finishHostedFullscreenTransition(): void {
    if (!this.finiteStepper.animating) {
      return;
    }
    this.clearHostedFullscreenTransitionTimer();
    this.hostedFullscreenPendingDelta = 0;
    this.finiteStepper.finishTransition();
  }

  private resetHostedFullscreenTransition(): void {
    this.finishHostedFullscreenTransition();
    this.finiteStepper.reset();
  }

  private currentPageAnchor(): Date {
    // ensureWindow always installs a normalized focus, even before the first page is rendered.
    this.stepper.ensureWindow();
    return this.stepper.focusAnchor!;
  }

  private resolveEffectivePageSize(): number {
    const size = this.config.pageSize ?? 10;
    const value = typeof size === 'number' ? size : size[this.currentViewMode] ?? size.list;
    const configuredPageSize = Math.max(1, Math.trunc(value));
    const mobileCap = this.mobilePageSizeCapForView();
    return mobileCap === null ? configuredPageSize : Math.min(configuredPageSize, mobileCap);
  }

  private resolveEffectiveInitialPageSize(queryPageSize: number, configuredInitialPageSize: number): number {
    const normalizedInitialPageSize = Math.max(1, Math.trunc(configuredInitialPageSize));
    const mobileCap = this.mobilePageSizeCapForView();
    if (mobileCap === null) {
      return normalizedInitialPageSize;
    }
    return Math.max(1, Math.trunc(queryPageSize));
  }

  private mobilePageSizeCapForView(): number | null {
    if (typeof window === 'undefined' || !isMobileViewport()) {
      return null;
    }
    if (this.currentViewMode !== 'list') {
      return null;
    }
    const configuredCap = this.config.mobilePageSizeCap;
    if (configuredCap === null) {
      return null;
    }
    return Math.max(1, Math.trunc(configuredCap ?? SmartListComponent.DEFAULT_MOBILE_PAGE_SIZE_CAP));
  }

  private async loadAnchorPage(
    anchor: Date,
    query: ListQuery<TFilters>,
    isInitial = false,
    options: StepperLoadOptions = {}
  ): Promise<void> {
    const loader = this.loadPage;
    if (!loader || !this.isPageMode()) {
      this.loading = false;
      this.initialLoading = false;
      this.hasMore = false;
      this.emitState();
      this.cdr.markForCheck();
      return;
    }

    const pageKey = this.stepper.pageKey(anchor);
    if (options.force === true && this.stepper.preloadingPageKey) {
      this.cancelPendingAnchorPreload();
    }
    if (this.stepper.hasPageData(pageKey) && options.force !== true) {
      if (isInitial) {
        this.startLoadingAnimation();
        this.initialLoading = false;
        this.items = [...this.stepper.itemsForAnchor(anchor)];
        this.total = this.stepper.totalForAnchor(anchor, this.items.length);
        this.endLoadingAnimation({ initial: true });
        this.emitState();
        this.cdr.markForCheck();
      }
      return;
    }
    const pending = this.stepper.pendingPageKey;
    if (pending && pending !== pageKey && options.replacePending === true) {
      this.cancelPendingAnchorPageLoad();
    }
    // Cancellation emits state. A subscriber can start a different request.
    if (this.stepper.pendingPageKey) return;
    const sequence = ++this.loadSequence;
    const abortController = typeof AbortController === 'undefined' ? null : new AbortController();
    this.stepperPageLoadAbortController = abortController;
    this.loadFailed = false;
    this.stepper.beginPendingPage(this.stepper.normalizeAnchor(anchor), this.progress);
    this.loading = true;
    this.startLoadingAnimation();
    this.emitState();

    try {
      const [result] = await Promise.all([
        firstValueFrom(loader(query, { signal: abortController?.signal })),
        this.wait(this.resolvedLoadingDelayMs(), abortController?.signal)
      ]);

      if (sequence !== this.loadSequence) {
        return;
      }

      this.applyAnchorPageResult(anchor, result, {
        deferRender: !isInitial && this.stepper.scrollInProgress
      });
    } catch (error) {
      if (sequence !== this.loadSequence) {
        return;
      }
      if (this.isAbortError(error)) {
        return;
      }
      this.loadFailed = true;
      this.stepper.setEmptyPage(anchor, {
        deferRender: !isInitial && this.stepper.scrollInProgress
      });
      if (!isInitial && this.stepper.scrollInProgress) {
        this.initialLoading = false;
        return;
      }
      this.items = [];
      this.total = 0;
      this.initialLoading = false;
      this.hasMore = false;
      this.stepper.applySnapshot();
    } finally {
      if (sequence !== this.loadSequence) {
        return;
      }
      // A replacement or cancellation always advances loadSequence.
      this.stepperPageLoadAbortController = null;
      this.stepper.clearPendingPage();
      this.loading = false;
      this.endLoadingAnimation({ initial: isInitial });
      if (!this.stepper.renderDeferred) {
        this.refreshSurfaceSoon();
      }
      this.emitState();
      this.cdr.markForCheck();
      if (!this.stepper.scrollInProgress) {
        this.stepper.maybeLoadCurrentPage();
      }
    }
  }

  private cancelPendingAnchorPageLoad(): void {
    if (!this.stepper.pendingPageKey) {
      return;
    }
    this.loadSequence += 1;
    this.stepperPageLoadAbortController?.abort();
    this.stepperPageLoadAbortController = null;
    this.stepper.clearPendingPage({ clearProgrammaticTarget: true });
    this.loading = false;
    this.clearLoadingAnimation();
    this.emitState();
    this.cdr.markForCheck();
  }

  /** Only unambiguous configured track keys address a row in the active list. */
  public visibleItemByKey(key: string | number): T | undefined {
    const position = this.rowByKey.get(String(key).trim());
    return this.currentViewMode === 'list' && position ? this.items[position.index] : undefined;
  }

  /** Match the first visible row for an alternate identity, in list order. */
  public visibleItemByLookupKey(key: string): T | undefined {
    const index = this.lookupPositions?.get(key);
    return index === undefined ? undefined : this.items[index];
  }

  public patchVisibleItemByKey(
    key: string | number,
    patch: Partial<T> | ((item: T, index: number) => T)
  ): boolean {
    const position = this.rowByKey.get(String(key).trim());
    return this.currentViewMode === 'list' && !!position
      && this.patchItemsAt([position], patch);
  }

  /** Resolve all keys against the same snapshot and emit at most one list update. */
  public patchVisibleItemsByKey(
    keys: Iterable<string | number>,
    patch: Partial<T> | ((item: T, index: number) => T)
  ): boolean {
    if (this.currentViewMode !== 'list') return false;
    const positions = new Set<RowPosition>();
    for (const key of keys) {
      const position = this.rowByKey.get(String(key).trim());
      if (position) positions.add(position);
    }
    return this.patchItemsAt(positions, patch);
  }

  public patchVisibleItem(
    predicate: (item: T, index: number) => boolean,
    patch: Partial<T> | ((item: T, index: number) => T)
  ): boolean {
    if (this.currentViewMode !== 'list') {
      return false;
    }
    const index = this.items.findIndex((item, itemIndex) => predicate(item, itemIndex));
    return index >= 0 && this.patchItemsAt([{ index, groupIndex: -1 }], patch);
  }

  private patchItemsAt(
    positions: Iterable<RowPosition>, patch: Partial<T> | ((item: T, index: number) => T),
    converted?: { source: unknown }
  ): boolean {
    const changes: RowChange<T>[] = [];
    for (const position of positions) {
      const current = this.items[position.index];
      if (current === undefined) continue;
      const next = typeof patch === 'function'
        ? patch(current, position.index)
        : { ...(current as object), ...(patch as object) } as T;
      if (next !== current) changes.push({ ...position, next });
    }
    if (!changes.length) return false;
    if (!this.patchStableRows(changes, converted)) {
      const previousItems = this.items;
      const nextItems = previousItems.slice();
      for (const { index, next } of changes) nextItems[index] = next;
      this.items = this.orderSortableItems(nextItems);
      this.syncVisibleSources(previousItems);
      this.syncGroups();
      if (converted) this.cacheVisibleSourceItem(converted.source, changes[0].next);
      this.finiteStepper.syncBounds();
    }
    this.emitState();
    this.cdr.markForCheck();
    this.refreshSurfaceSoon();
    return true;
  }

  private patchStableRows(changes: RowChange<T>[], converted?: { source: unknown }): boolean {
    const query = this.currentQuery();
    const identities: string[] = [];
    // Check the whole batch before touching any cached sources or rendered rows.
    for (const { index, groupIndex, next } of changes) {
      const current = this.items[index];
      if (groupIndex < 0 || (this.sortableConfig() && compareSmartListLocalSortKeys(
          this.localSortKeyForItem(current, query, index), this.localSortKeyForItem(next, query, index)
        ) !== 0)
        || this.normalizedConfiguredTrackKey(index, next) !== this.resolvedListTrackKeys[index]
        || this.config.lookupKey?.(current) !== this.config.lookupKey?.(next)
        || (this.config.groupBy && this.config.groupBy(next, query) !== this.groups[groupIndex].label)) {
        return false;
      }
      const identity = this.cacheTrackKey(next, index, query);
      if (identity !== this.cacheTrackKey(current, index, query)) return false;
      identities.push(String(identity));
    }

    const items = this.items.slice();
    const groups = this.groups.slice();
    const rendered = this.renderedGroups;
    const rows = rendered?.rows.slice();
    const stack = this.renderedStack;
    let stackChanged = false;
    const updateSource = converted || !this.resolvedConverter(query);
    for (const [i, { index, groupIndex, next }] of changes.entries()) {
      const current = items[index];
      if (stack && (stack.current.$implicit === current || stack.next?.$implicit === current || stack.third?.$implicit === current)) {
        stackChanged = true;
      }
      items[index] = next;
      // A display-only edit must retain the DTO supplied by the converter.
      if (updateSource) this.sourceItemByIdentity.set(identities[i], converted ? converted.source : next);
      this.rememberResolvedListTrackKey(next, this.resolvedListTrackKeys[index]);

      const group = this.groups[groupIndex];
      if (groups[groupIndex] === group) {
        groups[groupIndex] = { ...group, items: groups.length === 1 ? items : group.items.slice() };
        if (rows) rows[groupIndex] = rows[groupIndex].slice();
      }
      const offset = index - group.startIndex;
      groups[groupIndex].items[offset] = next;
      if (rendered && rows) {
        rows[groupIndex][offset] = this.prepareRow(groups[groupIndex], next, offset, query, rendered.selectMode, rendered.imagesEnabled);
      }
    }
    this.items = items;
    this.groups = groups;
    if (stack && !stackChanged) this.renderedStack = { ...stack, items };
    if (rendered && rows) this.renderedGroups = { ...rendered, groups, rows };
    return true;
  }

  private convertedItemPredicate(
    nextItem: T,
    query: ListQuery<TFilters>,
    predicate?: (item: T, index: number) => boolean
  ): ((item: T, index: number) => boolean) | null {
    const normalizedIdentity = `${smartListItemKeyFromItem(nextItem) ?? ''}`.trim();
    return predicate ?? (normalizedIdentity
      ? (item: T, index: number) => `${this.cacheTrackKey(item, index, query)}`.trim() === normalizedIdentity
      : null);
  }

  private patchConvertedRow(
    source: unknown, next: T, query: ListQuery<TFilters>, predicate?: (item: T, index: number) => boolean
  ): boolean {
    // Only the default cache identity is guaranteed to match a unique track key.
    if (!predicate && !this.cacheableConfig()?.identity) {
      const key = smartListItemKeyFromItem(next);
      const position = key == null ? undefined : this.rowByKey.get(String(key).trim());
      if (position) {
        return this.patchItemsAt([position], () => next, { source });
      }
      if (this.rowByKey.size === this.items.length) return false;
    }
    const match = this.convertedItemPredicate(next, query, predicate);
    if (!match || !this.patchVisibleItem(match, () => next)) return false;
    this.cacheVisibleSourceItem(source, next);
    return true;
  }

  public patchConvertedVisibleItem<TSource>(
    source: TSource,
    options: {
      predicate?: (item: T, index: number) => boolean;
    } = {}
  ): boolean {
    const query = this.currentQuery();
    const converter = this.resolvedConverter<TSource>(query);
    if (!converter) {
      return false;
    }
    const nextItem = converter.convert(source, this.converterOptions(query));
    if (!this.patchConvertedRow(source, nextItem, query, options.predicate)) return false;
    this.emitRefresh();
    return true;
  }

  public upsertConvertedVisibleItem<TSource>(
    source: TSource,
    options: {
      predicate?: (item: T, index: number) => boolean;
      totalDelta?: number;
      loadedRange?: 'any' | 'before-or-within';
    } = {}
  ): boolean {
    const query = this.currentQuery();
    const converter = this.resolvedConverter<TSource>(query);
    if (!converter) {
      return false;
    }
    const nextItem = converter.convert(source, this.converterOptions(query));
    if (this.patchConvertedRow(source, nextItem, query, options.predicate)) {
      this.emitRefresh();
      return true;
    }
    if (!this.reinsertVisibleItem(nextItem, {
      totalDelta: options.totalDelta,
      loadedRange: options.loadedRange
    })) {
      return false;
    }
    this.cacheVisibleSourceItem(source, nextItem);
    this.emitRefresh();
    return true;
  }

  public removeVisibleItems(
    predicate: (item: T, index: number) => boolean,
    options: { totalDelta?: number } = {}
  ): boolean {
    if (this.currentViewMode !== 'list') {
      return false;
    }
    const { items, positions } = this.filterVisibleItems(predicate);
    if (items.length === this.items.length) {
      return false;
    }
    this.applyVisibleItems(items, {
      total: Math.max(items.length, this.total + (options.totalDelta ?? items.length - this.items.length))
    }, positions);
    this.emitRefresh();
    return true;
  }

  public removeVisibleItemByIdentity(
    identity: string | number,
    options: { totalDelta?: number } = {}
  ): boolean {
    const normalizedIdentity = `${identity}`.trim();
    const position = this.rowByKey.get(normalizedIdentity);
    if (!position && this.rowByKey.size === this.items.length && !this.cacheableConfig()?.identity) return false;
    if (this.currentViewMode === 'list' && position && !this.cacheableConfig()?.identity) {
      const items = this.items.slice();
      items.splice(position.index, 1);
      this.applyVisibleItems(items, { total: this.total + (options.totalDelta ?? -1) }, position.index);
      this.emitRefresh();
      return true;
    }
    const query = this.currentQuery();
    return this.removeVisibleItems(
      (item, index) => `${this.cacheTrackKey(item, index, query)}`.trim() === normalizedIdentity,
      options
    );
  }

  public reinsertVisibleItem(
    item: T,
    options: {
      totalDelta?: number;
      loadedRange?: 'any' | 'before-or-within';
    } = {}
  ): boolean {
    if (this.currentViewMode !== 'list') {
      return false;
    }
    const query = this.currentQuery();
    const identity = `${this.cacheTrackKey(item, this.items.length, query)}`.trim();
    const exists = this.rowByKey.size === this.items.length && !this.cacheableConfig()?.identity
      ? this.rowByKey.has(identity)
      : this.items.some((currentItem, index) => `${this.cacheTrackKey(currentItem, index, query)}`.trim() === identity);
    if (exists) {
      return false;
    }
    const insertionIndex = this.visibleInsertionIndex(item);
    const insertsAfterLoadedTail = insertionIndex >= this.items.length;
    const loadedShortPage = this.items.length < this.resolveEffectivePageSize();
    if (
      options.loadedRange === 'before-or-within'
      && this.items.length > 0
      && this.hasMore
      && !loadedShortPage
      && insertsAfterLoadedTail
      && !this.visibleGroupAlreadyLoaded(item)
    ) {
      return false;
    }
    const nextItems = [...this.items];
    nextItems.splice(insertionIndex, 0, item);
    this.replaceVisibleItems(nextItems, {
      total: Math.max(this.items.length + 1, this.total + (options.totalDelta ?? 1))
    });
    return true;
  }

  private visibleInsertionIndex(item: T, items: readonly T[] = this.items): number {
    if (!this.sortableConfig()) {
      return items.length;
    }
    const query = this.currentQuery();
    const itemSortKey = this.localSortKeyForItem(item, query, items.length);
    // Upper bound keeps previously loaded rows ahead of equal keys.
    let low = 0;
    let high = items.length;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if (compareSmartListLocalSortKeys(
        itemSortKey, this.localSortKeyForItem(items[middle], query, middle)
      ) < 0) high = middle;
      else low = middle + 1;
    }
    return low;
  }

  private visibleGroupAlreadyLoaded(item: T): boolean {
    const groupBy = this.config.groupBy;
    if (!groupBy || this.items.length === 0) {
      return false;
    }
    const query = this.currentQuery();
    const label = groupBy(item, query);
    return this.items.some(currentItem => groupBy(currentItem, query) === label);
  }

  private cancelPendingAnchorPreload(): void {
    this.stepperPreloadAbortController?.abort();
    this.stepperPreloadAbortController = null;
    this.stepper.clearPreloadingPage();
  }

  private async preloadAnchorPage(anchor: Date, query: ListQuery<TFilters>): Promise<void> {
    const loader = this.loadPage;
    if (!loader || !this.isPageMode()) {
      return;
    }
    const pageKey = this.stepper.pageKey(anchor);
    if (this.stepper.hasPageData(pageKey) || this.stepper.pendingPageKey === pageKey) {
      return;
    }
    if (this.stepper.preloadingPageKey === pageKey) {
      return;
    }
    if (this.stepper.preloadingPageKey) {
      this.stepperPreloadAbortController?.abort();
      this.stepperPreloadAbortController = null;
      this.stepper.clearPreloadingPage();
    }

    const abortController = typeof AbortController === 'undefined' ? null : new AbortController();
    this.stepperPreloadAbortController = abortController;
    this.stepper.beginPreloadingPage(anchor);

    try {
      const result = await firstValueFrom(
        loader(query, { signal: abortController?.signal })
      );
      if (this.stepper.preloadingPageKey !== pageKey || abortController?.signal.aborted) {
        return;
      }
      this.applyAnchorPageResult(anchor, result, { deferRender: true });
    } catch (error) {
      if (this.stepper.preloadingPageKey !== pageKey || abortController?.signal.aborted) {
        return;
      }
      if (!this.isAbortError(error)) {
        this.stepper.setEmptyPage(anchor, { deferRender: true });
      }
    } finally {
      if (this.stepper.preloadingPageKey === pageKey) {
        this.stepperPreloadAbortController = null;
        this.stepper.clearPreloadingPage(pageKey);
      }
      if (!this.stepper.scrollInProgress && this.stepper.renderDeferred) {
        this.stepper.applySnapshot({ flushDeferred: true });
        this.applyPageSurfaceState();
        this.emitState();
        this.cdr.markForCheck();
      }
    }
  }


}
