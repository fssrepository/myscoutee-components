import { afterEach, describe, expect, it, vi } from 'vitest';
import { InfiniteStepper, type InfiniteStepperPageAdapter } from './infinite-stepper';
import { FiniteStepper } from './finite-stepper';

interface Page { day: number; rows: readonly string[] }
interface Query { day: number; filter: string }
type Adapter = InfiniteStepperPageAdapter<number, Page, string, Query, { radius: number }>;

function calendar(radius = 1) {
  const view = document.createElement('div');
  Object.defineProperties(view, { clientWidth: { value: 100 }, scrollWidth: { value: 300 } });
  view.scrollLeft = radius * 100;
  view.scrollTo = vi.fn((options: ScrollToOptions) => { view.scrollLeft = options.left ?? 0; }) as typeof view.scrollTo;
  const adapter: Adapter = {
    anchorRadius: config => config!.radius,
    initialAnchor: (_, query) => query.day,
    initialAnchorKey: (_, query) => 'day-' + query.day,
    normalizeAnchor: day => Math.trunc(day),
    keyForAnchor: day => 'day-' + day,
    shiftAnchor: (day, direction) => day + direction,
    queryForAnchor: (query, day) => ({ ...query, day }),
    buildPage: ({ anchor, items }) => ({ day: anchor, rows: items }),
    anchorForPage: page => page.day,
    labelForPage: page => 'Jan ' + page.day
  };
  const callbacks = {
    isActive: vi.fn(() => true), isTouchingSurface: vi.fn(() => false),
    scrollElement: vi.fn((): HTMLDivElement | null => view),
    pageAdapter: vi.fn((): Adapter | null => adapter),
    viewConfig: () => ({ radius }), baseQuery: () => ({ day: 10, filter: 'mine' }),
    fallbackAnchor: () => 1, trackByKey: (id: string) => id,
    cancelPendingPageLoad: vi.fn(), cancelPendingPreload: vi.fn(),
    loadPage: vi.fn(), preloadPage: vi.fn(), currentProgress: () => 0.5,
    applySnapshot: vi.fn(), applySurfaceState: vi.fn(), afterSnapshotApplied: vi.fn(),
    detectChanges: vi.fn(), emitState: vi.fn(), markForCheck: vi.fn()
  };
  const pages = new InfiniteStepper<number, Page, string, Query, {radius: number}>({ pageSelector: 'article' }, callbacks);
  pages.ensureWindow();
  pages.applySnapshot();
  return { pages, view, callbacks };
}

describe('Calendar page windows', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('keeps normalized query filters and separates pending rows from published snapshots', () => {
    const { pages, callbacks } = calendar();
    const rows = ['a', 'b'];
    pages.setPageResult(10.2, rows, 1, { deferRender: true });
    rows.push('late');
    expect(pages.initialAnchorKey()).toBe('day-10');
    expect(pages.queryForAnchor(10.2)).toEqual({ day: 10, filter: 'mine' });
    expect(pages.snapshot().activeItems).toEqual([]);
    expect(pages.renderDeferred).toBe(true);
    const snapshot = pages.applySnapshot({ flushDeferred: true });
    expect(snapshot).toMatchObject({ activeAnchor: 10, activeItems: ['a','b'], activeTotal: 2, stickyLabel: 'Jan 10' });
    expect(callbacks.applySnapshot).toHaveBeenLastCalledWith(snapshot);
    expect(callbacks.afterSnapshotApplied).toHaveBeenCalledTimes(2);
    expect(pages.renderDeferred).toBe(false);
    pages.setEmptyPage(10);
    expect(pages.snapshot()).toMatchObject({ activeTotal: 0, activeItems: [] });
  });

  it('ignores late preload completion and never loads an already owned page twice', () => {
    const { pages, callbacks } = calendar();
    const old = pages.beginPreloadingPage(9);
    const active = pages.beginPreloadingPage(10);
    pages.clearPreloadingPage(old);
    expect(pages.preloadingPageKey).toBe(active);
    pages.maybeLoadCurrentPage();
    pages.clearPreloadingPage(active);
    pages.beginPendingPage(10, .35);
    pages.maybeLoadCurrentPage();
    expect(pages.pendingPageAnchor).toBe(10);
    pages.clearPendingPage();
    expect(callbacks.loadPage).not.toHaveBeenCalled();
    pages.maybeLoadCurrentPage(undefined, { force: true });
    expect(callbacks.loadPage).toHaveBeenCalledExactlyOnceWith(10, { day:10, filter:'mine' }, { force:true });
    pages.setEmptyPage(10);
    pages.maybeLoadCurrentPage();
    expect(callbacks.loadPage).toHaveBeenCalledTimes(1);
  });

  it('freezes progress only for the owner of the pending visual', () => {
    const { pages, view } = calendar();
    pages.beginPendingPage(11, .33);
    pages.showPendingVisual(11, .75);
    expect(pages.pendingVisualKey).toBe('day-11');
    expect(pages.surfaceState().progress).toBe(.33);
    pages.showPendingVisual(9, .7);
    expect(pages.frozenProgress).toBe(.7);
    pages.clearPendingPage({ clearProgrammaticTarget:true });
    view.scrollLeft = 300;
    expect(pages.surfaceState()).toEqual({ progress:1, pageIndex:2, scrollable:true, label:'Jan 11' });
  });

  it('uses the actual page offsets for variable widths and clamps to the last page', () => {
    const { pages, view } = calendar();
    for (const left of [0, 60, 170]) {
      const row = document.createElement('article');
      Object.defineProperty(row, 'offsetLeft', { value:left });
      view.append(row);
    }
    view.scrollLeft = 46;
    expect(pages.currentPage(view)?.day).toBe(10);
    expect(pages.pageIndexForLeft(view, 3, 135)).toBe(2);
    expect(pages.currentPageIndex(null)).toBe(0);
    for (const [left, expected] of [[-5, 0], [30, 0], [31, 1], [115, 1], [116, 2], [200, 2]]) {
      view.scrollLeft = left;
      expect(pages.currentPageIndex(view)).toBe(expected);
      expect(pages.pageIndexForLeft(view, 3, left)).toBe(expected);
    }
    view.scrollLeft = 46;
    expect(pages.pageTargetLeft(view, 8)).toBe(170);
    expect(pages.pageTargetLeft(view, -3)).toBe(0);
    expect(pages.currentPageOffsetLeft(view)).toBe(60);
    pages.normalizePageAlignment(view);
    expect(view.scrollLeft).toBe(46);
    view.scrollLeft = 59.6;
    pages.normalizePageAlignment(view);
    expect(view.scrollLeft).toBe(60);
  });

  it('loads the destination of a button move without also loading intermediate pages', () => {
    vi.useFakeTimers();
    const { pages, view, callbacks } = calendar();
    pages.navigateBy(1);
    expect(view.scrollTo).toHaveBeenCalledWith({ left:200, behavior:'smooth' });
    expect(pages.programmaticTargetKey).toBe('day-11');
    view.scrollLeft = 100;
    pages.maybeLoadCurrentPage();
    expect(callbacks.loadPage).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(callbacks.loadPage).toHaveBeenCalledExactlyOnceWith(11, { day:11, filter:'mine' }, { replacePending:true });
    view.scrollLeft = 200;
    pages.beginPendingPage(11, .5);
    pages.maybeLoadCurrentPage();
    expect(pages.programmaticTargetKey).toBeNull();
    expect(callbacks.loadPage).toHaveBeenCalledTimes(1);
  });

  it.each([-1, 1])('recenters after a swipe toward %i while retaining the visible day and snap style', direction => {
    vi.useFakeTimers();
    const { pages, view, callbacks } = calendar();
    view.style.scrollSnapType = 'x mandatory';
    view.style.scrollBehavior = 'smooth';
    callbacks.isTouchingSurface.mockReturnValue(true);
    pages.onScroll(view);
    view.scrollLeft += direction * 75;
    pages.onScroll(view);
    pages.onScroll(view);
    expect(callbacks.preloadPage).toHaveBeenCalledTimes(1);
    expect(callbacks.preloadPage).toHaveBeenCalledWith(10+direction, {day:10+direction,filter:'mine'});
    pages.onScrollEnd(view);
    expect(callbacks.loadPage).not.toHaveBeenCalled();
    callbacks.isTouchingSurface.mockReturnValue(false);
    view.scrollLeft = 100 + direction * 100;
    pages.onScrollEnd(view);
    expect(pages.focusAnchor).toBe(10 + direction);
    expect(pages.anchorWindow()).toEqual([9+direction,10+direction,11+direction]);
    vi.runAllTimers();
    expect(view.scrollLeft).toBe(100);
    expect(view.style.scrollSnapType).toBe('x mandatory');
    expect(view.style.scrollBehavior).toBe('smooth');
    expect(pages.suppressSettle).toBe(false);
    expect(callbacks.loadPage).toHaveBeenCalledExactlyOnceWith(10+direction, expect.anything(), {replacePending:true,force:true});
  });

  it('settles a partial scroll once and publishes deferred rows only after the gesture', () => {
    vi.useFakeTimers();
    const { pages, view, callbacks } = calendar();
    pages.setPageResult(10, ['visible'], 1, { deferRender:true });
    view.scrollLeft = 102;
    pages.onScroll(view);
    pages.scheduleScrollEnd(view);
    vi.runAllTimers();
    expect(view.scrollLeft).toBe(100);
    expect(pages.scrollInProgress).toBe(false);
    expect(pages.snapshot().activeItems).toEqual(['visible']);
    expect(callbacks.loadPage).toHaveBeenCalledTimes(1);
  });

  it('cancels stale work and releases a deferred window on reset', () => {
    vi.useFakeTimers();
    const { pages, view, callbacks } = calendar();
    pages.setEmptyPage(9,{deferRender:true});
    pages.beginPendingPage(9,.4);
    pages.beginPreloadingPage(11);
    pages.onScroll(view);
    pages.reset();
    vi.runAllTimers();
    expect(callbacks.loadPage).not.toHaveBeenCalled();
    expect(callbacks.cancelPendingPreload).toHaveBeenCalledOnce();
    expect(pages.hasPageData('day-9')).toBe(false);
    expect(pages.pendingPageKey).toBeNull();
    expect(pages.preloadingPageKey).toBeNull();
    expect(pages.renderDeferred).toBe(false);
    expect(pages.pages()).toEqual([]);
  });

  it('can change focus before a viewport mounts and keeps inactive views idle', () => {
    const { pages, callbacks } = calendar();
    callbacks.scrollElement.mockReturnValue(null);
    pages.navigateBy(-2);
    expect(pages.focusAnchor).toBe(8);
    expect(pages.anchorWindow()).toEqual([7,8,9]);
    pages.shiftWindow(1);
    expect(pages.anchorWindow()).toEqual([8,9,10]);
    pages.shiftWindow(-1);
    expect(pages.anchorWindow()).toEqual([7,8,9]);
    callbacks.isActive.mockReturnValue(false);
    pages.navigateBy(1);
    pages.maybeLoadCurrentPage();
    expect(pages.snapshot().pages).toEqual([]);
    expect(callbacks.loadPage).not.toHaveBeenCalled();
    callbacks.pageAdapter.mockReturnValue(null);
    pages.clearWindow();
    expect(pages.initialAnchor()).toBe(1);
    expect(pages.initialAnchorKey()).toBe('');
    expect(pages.pageKey(4)).toBe('4');
    expect(pages.surfaceState()).toEqual({scrollable:false,progress:0,pageIndex:0,label:''});
  });

  it.each([-1, 1])('moves past the outer page in direction %i without skipping a day', direction => {
    vi.useFakeTimers();
    vi.stubGlobal('requestAnimationFrame', undefined);
    const { pages, view, callbacks } = calendar();
    view.scrollLeft = direction > 0 ? 200 : 0;
    view.style.scrollSnapType = 'x mandatory';
    view.style.scrollBehavior = 'smooth';
    pages.navigateBy(direction, 'auto');
    expect(pages.anchorWindow()).toEqual([9 + direction, 10 + direction, 11 + direction]);
    expect(pages.suppressSettle).toBe(true);
    vi.advanceTimersByTime(0);
    expect(view.scrollLeft).toBe(100);
    expect(view.style.scrollSnapType).toBe('none');
    vi.runAllTimers();
    expect(pages.suppressSettle).toBe(false);
    expect(view.style.scrollSnapType).toBe('x mandatory');
    expect(view.style.scrollBehavior).toBe('smooth');
    const target = 10 + direction * 2;
    expect(pages.currentAnchor()).toBe(target);
    expect(callbacks.loadPage).toHaveBeenCalledExactlyOnceWith(target, { day: target, filter: 'mine' }, { replacePending: true });
  });

  it('releases the transition lock if the viewport disappears while shifting the window', () => {
    vi.useFakeTimers();
    const { pages, view, callbacks } = calendar();
    view.scrollLeft = 200;
    pages.navigateBy(1);
    callbacks.scrollElement.mockReturnValue(null);
    vi.runAllTimers();
    expect(pages.suppressSettle).toBe(false);
    expect(view.scrollTo).not.toHaveBeenCalled();
    expect(callbacks.loadPage).not.toHaveBeenCalled();
  });

  it('selects the focus page after removing the initial index override', () => {
    const { pages, callbacks } = calendar();
    expect(pages.initialAnchorKey()).toBe('day-10');
    expect(pages.initialPageIndex()).toBe(1);
    pages.shiftWindow(1);
    pages.applySnapshot();
    pages.clearInitialPageIndexOverride();
    expect(pages.initialPageIndex()).toBe(0);
    pages.shiftWindow(1);
    pages.applySnapshot();
    expect(pages.initialPageIndex()).toBe(1);
    pages.clearWindow();
    expect(pages.initialPageIndex()).toBe(0);
    pages.shiftWindow(1);
    expect(pages.anchorWindow()).toEqual([]);
    callbacks.pageAdapter.mockReturnValue(null);
    expect(pages.anchorForPage({ day: 12, rows: [] })).toBe(1);
    expect(pages.initialAnchor()).toBe(1);
    expect(pages.initialAnchorKey()).toBe('');
    expect(pages.shiftAnchor(12, 1)).toBe(12);
    expect(pages.queryForAnchor(12)).toEqual({ day: 10, filter: 'mine' });
    expect(pages.pageKey(12)).toBe('12');
  });

  it('cancels a pending navigation target after a user scroll settles on a different day', () => {
    vi.useFakeTimers();
    const { pages, view, callbacks } = calendar();
    pages.scrollToPage(2, 'smooth');
    pages.beginPendingPage(11, 0.3);
    view.scrollLeft = 100;
    pages.onScroll(view);
    expect(pages.programmaticTargetKey).toBe('day-11');
    pages.onScrollEnd(view);
    expect(callbacks.cancelPendingPageLoad).toHaveBeenCalled();
    expect(pages.programmaticTargetKey).toBeNull();
    expect(callbacks.loadPage).toHaveBeenCalledWith(10, { day: 10, filter: 'mine' }, { replacePending: true, force: true });
    pages.clearProgrammaticTarget();
    pages.clearSettleTimers();
  });

  it('prevents a deferred settle from firing on an inactive or suppressed surface', () => {
    vi.useFakeTimers();
    const { pages, view, callbacks } = calendar();
    view.scrollLeft = 113;
    pages.onScrollEnd(view);
    pages.onScrollEnd(view);
    pages.scheduleScrollEnd(view);
    callbacks.isActive.mockReturnValue(false);
    pages.scheduleScrollEnd(view);
    vi.runAllTimers();
    expect(callbacks.loadPage).not.toHaveBeenCalled();
    callbacks.isActive.mockReturnValue(true);
    pages.suppressSettle = true;
    pages.scrollInProgress = true;
    pages.scheduleScrollEnd(view);
    expect(pages.scrollInProgress).toBe(false);
    expect(callbacks.loadPage).not.toHaveBeenCalled();
  });

  it('loads a settled day again only if it is missing from the cache', () => {
    const { pages, view, callbacks } = calendar();
    pages.setLastSettledPageKey('day-10');
    pages.onScrollEnd(view);
    expect(callbacks.loadPage).toHaveBeenCalledExactlyOnceWith(10, { day: 10, filter: 'mine' }, { replacePending: true });
    pages.setEmptyPage(10);
    pages.onScrollEnd(view);
    expect(callbacks.loadPage).toHaveBeenCalledOnce();
    pages.clearWindow();
    pages.scrollToPage(1, 'auto');
    pages.onScrollEnd(view);
    pages.normalizePageAlignment(view);
    expect(pages.currentPageOffsetLeft(view)).toBe(view.scrollLeft);
    expect(view.scrollTo).not.toHaveBeenCalled();
  });

  it('preserves rows, totals and position when the anchor is numeric zero', () => {
    const { pages, callbacks } = calendar();
    callbacks.scrollElement.mockReturnValue(null);
    pages.setWindowFocus(0);
    pages.setPageResult(0, ['first'], 5);
    expect(pages.snapshot()).toMatchObject({
      activeAnchor: 0, activeItems: ['first'], activeTotal: 5, stickyLabel: 'Jan 0'
    });
    pages.shiftWindow(1);
    pages.applySnapshot();
    pages.clearInitialPageIndexOverride();
    expect(pages.initialPageIndex()).toBe(0);
  });

  it('keeps the focused rows while the detached window moves past them', () => {
    const { pages, callbacks } = calendar();
    callbacks.scrollElement.mockReturnValue(null);
    pages.setPageResult(10, ['visit'], 3);
    expect(pages.totalForAnchor(10, 0)).toBe(3);
    expect(pages.totalForAnchor(11, 2)).toBe(2);
    pages.shiftWindow(1);
    pages.shiftWindow(1);
    expect(pages.snapshot()).toMatchObject({
      activeAnchor: 10, activeItems: ['visit'], activeTotal: 3, stickyLabel: 'Jan 12'
    });
    expect(pages.surfaceState()).toEqual({scrollable: false, pageIndex: 0, progress: 0, label: 'Jan 11'});
  });

  it('keeps the measured index without a label while the adapter detaches before the pages', () => {
    const { pages, callbacks } = calendar();
    callbacks.pageAdapter.mockReturnValue(null);
    expect(pages.surfaceState()).toEqual({scrollable: true, pageIndex: 1, progress: .5, label: ''});
    expect(pages.snapshot().pages).toEqual([]);
  });

  it('uses the visible page for both its rows and sticky label without scanning other days', () => {
    const { pages, callbacks, view } = calendar();
    const lookup = vi.spyOn(callbacks.pageAdapter()!, 'anchorForPage');
    view.scrollLeft = 200;
    pages.setPageResult(11, ['last'], 7);
    const snapshot = pages.snapshot();
    expect(snapshot).toMatchObject({
      activeAnchor: 11, activeItems: ['last'], activeTotal: 7, stickyLabel: 'Jan 11'
    });
    expect(lookup).toHaveBeenCalledExactlyOnceWith(snapshot.pages[2]);
    lookup.mockRestore();
  });

  it('never sends a non-finite target to the viewport and aligns a fractional index to one page', () => {
    vi.useFakeTimers();
    const { pages, callbacks, view } = calendar();
    pages.scrollToPage(Number.NaN, 'auto');
    expect(view.scrollTo).not.toHaveBeenCalled();
    pages.scrollToPage(1.7, 'smooth');
    expect(view.scrollTo).toHaveBeenCalledExactlyOnceWith({ left: 200, behavior: 'smooth' });
    expect(pages.programmaticTargetKey).toBe('day-11');
    vi.runAllTimers();
    expect(callbacks.loadPage).toHaveBeenCalledExactlyOnceWith(11, {day: 11, filter: 'mine'}, {replacePending: true});
  });

  it.each([-1, 1])('preloads beyond the cached edge during a short drag toward %i without changing days', direction => {
    const { pages, view, callbacks } = calendar();
    callbacks.isTouchingSurface.mockReturnValue(true);
    pages.setPageResult(10, ['current'], 1);
    pages.onScroll(view);
    view.scrollLeft += direction * 10;
    pages.onScroll(view);
    pages.onScroll(view);
    const day = 10 + direction * 2;
    expect(callbacks.preloadPage).toHaveBeenCalledExactlyOnceWith(day, {day, filter: 'mine'});
    expect(pages.settledPageIndex(view, 3)).toBe(1);
    expect(pages.currentAnchor()).toBe(10);
    expect(callbacks.loadPage).not.toHaveBeenCalled();
  });

  it('holds a cached navigation target until its scroll event arrives without reloading it', () => {
    vi.useFakeTimers();
    const { pages, view, callbacks } = calendar();
    pages.setPageResult(11, ['last'], 1);
    pages.scrollToPage(2, 'smooth');
    view.scrollLeft = 120;
    pages.onScroll(view);
    expect(pages.programmaticTargetKey).toBe('day-11');
    view.scrollLeft = 200;
    pages.onScroll(view);
    expect(pages.programmaticTargetKey).toBeNull();
    vi.advanceTimersByTime(1);
    expect(callbacks.loadPage).not.toHaveBeenCalled();
    pages.reset();
  });

  it('moves forwards from the initial anchor even after clearing an unmounted window', () => {
    const { pages, callbacks } = calendar();
    pages.clearWindow();
    expect(pages.currentAnchor()).toBeNull();
    pages.maybeLoadCurrentPage();
    callbacks.scrollElement.mockReturnValue(null);
    pages.navigateBy(3);
    expect(pages.anchorWindow()).toEqual([12, 13, 14]);
    expect(pages.focusAnchor).toBe(13);
    expect(callbacks.loadPage).not.toHaveBeenCalled();
  });

  it('uses the scroll extent until child offsets are measured and prefers fractional viewport widths', () => {
    const { pages, view } = calendar();
    view.append(document.createElement('article'), document.createElement('article'));
    expect(pages.pageTargetLeft(view, 1)).toBe(100);
    view.replaceChildren();
    view.getBoundingClientRect = () => new DOMRect(0, 0, 98.25, 50);
    expect(pages.pageOffsetLeft(view, 2)).toBe(196.5);
    pages.scrollToPage(1, 'auto');
    expect(pages.programmaticTargetKey).toBeNull();
    expect(view.scrollTo).toHaveBeenCalledWith({ left: 98.25, behavior: 'auto' });
  });

  it('does not send a negative scroll position when the next viewport is hidden', () => {
    vi.useFakeTimers();
    const { pages, callbacks, view } = calendar();
    const hidden = document.createElement('div');
    hidden.scrollTo = vi.fn();
    view.scrollLeft = 200;
    pages.navigateBy(1);
    callbacks.scrollElement.mockReturnValue(hidden);
    vi.runAllTimers();
    expect(pages.suppressSettle).toBe(false);
    expect(pages.pageTargetLeft(hidden, 2)).toBe(-1);
    expect(pages.currentPageOffsetLeft(hidden)).toBe(0);
    expect(pages.surfaceState(hidden).progress).toBe(0);
    pages.normalizePageAlignment(hidden);
    pages.scrollToPage(2, 'smooth');
    expect(pages.programmaticTargetKey).toBeNull();
    expect(hidden.scrollTo).not.toHaveBeenCalled();
  });

  it('releases snap suppression when an edge page becomes hidden during recentering', () => {
    const { pages, view, callbacks } = calendar();
    view.scrollLeft = 200;
    const hidden = document.createElement('div');
    hidden.style.scrollSnapType = 'x mandatory';
    hidden.style.scrollBehavior = 'smooth';
    callbacks.scrollElement.mockReturnValueOnce(view).mockReturnValue(hidden);
    pages.beginPendingPage(11, 0.6);
    pages.onScrollEnd(view);
    expect(callbacks.loadPage).not.toHaveBeenCalled();
    expect(pages.suppressSettle).toBe(false);
    expect(hidden.style.scrollSnapType).toBe('x mandatory');
    expect(hidden.style.scrollBehavior).toBe('smooth');
  });

  it('waits for movement to stop and ignores a replaced viewport while settling', () => {
    vi.useFakeTimers();
    const { pages, view, callbacks } = calendar();
    view.scrollLeft = 110;
    pages.onScrollEnd(view);
    view.scrollLeft = 120;
    vi.advanceTimersByTime(65);
    expect(callbacks.loadPage).not.toHaveBeenCalled();
    expect(view.scrollLeft).toBe(120);
    vi.runAllTimers();
    expect(callbacks.loadPage).toHaveBeenCalledOnce();
    view.scrollLeft = 90;
    pages.onScrollEnd(view);
    callbacks.scrollElement.mockReturnValue(null);
    vi.runAllTimers();
    expect(view.scrollLeft).toBe(90);
    expect(callbacks.loadPage).toHaveBeenCalledOnce();
  });

  it('cancels the alignment timer on reset and commits a short directional swipe past the threshold', () => {
    vi.useFakeTimers();
    const { pages, view, callbacks } = calendar();
    callbacks.isTouchingSurface.mockReturnValue(true);
    pages.onScroll(view);
    view.scrollLeft = 140;
    pages.onScroll(view);
    expect(pages.settledPageIndex(view, 3)).toBe(2);
    callbacks.isTouchingSurface.mockReturnValue(false);
    pages.onScrollEnd(view);
    pages.reset();
    vi.runAllTimers();
    expect(callbacks.loadPage).not.toHaveBeenCalled();
    expect(view.scrollLeft).toBe(140);
  });

  it('loads the edge page once while shifting the window under the current day', () => {
    vi.useFakeTimers();
    const { pages, view, callbacks } = calendar();
    view.scrollLeft = 200;
    pages.onScrollEnd(view);
    vi.runAllTimers();
    expect(pages.anchorWindow()).toEqual([10, 11, 12]);
    expect(pages.snapshot().activeAnchor).toBe(11);
    expect(callbacks.loadPage).toHaveBeenCalledExactlyOnceWith(
      11, {day: 11, filter: 'mine'}, {replacePending: true, force: true}
    );
  });

  it('finishes settling without a second scroll when native snapping finishes first', () => {
    vi.useFakeTimers();
    const { pages, view, callbacks } = calendar();
    view.scrollLeft = 100.6;
    pages.onScroll(view);
    view.scrollLeft = 101.4;
    pages.handleScrollEnd(view);
    view.scrollLeft = 100.5;
    vi.runAllTimers();
    expect(view.scrollTo).not.toHaveBeenCalled();
    expect(pages.scrollInProgress).toBe(false);
    expect(callbacks.loadPage).toHaveBeenCalledOnce();
  });

  it('settles a temporarily hidden surface without guessing a negative page position', () => {
    const { pages, callbacks } = calendar();
    const hidden = document.createElement('div');
    hidden.scrollTo = vi.fn();
    callbacks.scrollElement.mockReturnValue(hidden);
    pages.onScroll(hidden);
    pages.handleScrollEnd(hidden);
    expect(hidden.scrollTo).not.toHaveBeenCalled();
    expect(pages.scrollInProgress).toBe(false);
    expect(pages.focusAnchor).toBe(9);
  });

  it('reports the middle of a single, non-scrollable page', () => {
    const { pages, view } = calendar(0);
    expect(pages.surfaceState()).toEqual({ progress:.5, pageIndex:0, scrollable:false, label:'Jan 10' });
    expect(pages.pageIndexForLeft(view,1,100)).toBe(0);
    expect(pages.pageTargetLeft(view,1)).toBe(0);
  });
});

describe('Finite list cursor', () => {
  function list() {
    const callbacks = { items: () => ['a','b','c','d','e'], total: () => 5,
      hasMore: vi.fn(() => false), loading: vi.fn(() => false), markDirty: vi.fn() };
    return { cursor:new FiniteStepper(callbacks), callbacks };
  }

  it('uses the loaded window for a non-finite total while retaining empty item positions', () => {
    const cursor = new FiniteStepper({ items: () => ['first', null], total: () => NaN,
      hasMore: () => false, loading: () => false, markDirty: vi.fn() });
    expect(cursor.state(1)).toMatchObject({ total: 2, item: null, index: 1, canNext: false });
  });

  it('clamps a full page to the last available window and navigates back', () => {
    const { cursor } = list();
    expect(cursor.deltaFor(1,'page',3)).toBe(2);
    cursor.setIndex(2);
    expect(cursor.deltaFor(-1,'page',3)).toBe(-2);
    expect(cursor.deltaFor(1,'item',3)).toBe(1);
    expect(cursor.canMove(Number.NaN)).toBe(false);
    expect(cursor.canMove(-3)).toBe(false);
    expect(cursor.canMove(0)).toBe(false);
    expect(cursor.setIndex(10)).toBe(false);
    expect(cursor.state()).toMatchObject({item:'e',progress:1,canNext:false});
  });

  it('permits an empty final cursor only after the last page has finished', () => {
    const { cursor, callbacks } = list();
    cursor.setIndex(4);
    callbacks.hasMore.mockReturnValue(true);
    expect(cursor.canMoveToEmptyCursor()).toBe(false);
    callbacks.hasMore.mockReturnValue(false);
    callbacks.loading.mockReturnValue(true);
    expect(cursor.canMoveToEmptyCursor()).toBe(false);
    callbacks.loading.mockReturnValue(false);
    expect(cursor.canMoveToEmptyCursor()).toBe(true);
    cursor.setEmptyCursor(true);
    expect(cursor.setIndex(5)).toBe(true);
    expect(cursor.state().item).toBeNull();
    cursor.setEmptyCursor(false);
    expect(cursor.state().item).toBe('e');
  });

  it('releases the leaving item without a duplicate notification', () => {
    const { cursor, callbacks } = list();
    cursor.beginTransition('a');
    expect(cursor.leavingItem).toBe('a');
    expect(cursor.animating).toBe(true);
    cursor.finishTransition({notify:false});
    cursor.finishTransition();
    expect(callbacks.markDirty).toHaveBeenCalledOnce();
    cursor.beginTransition('b');
    cursor.reset();
    expect(cursor.index).toBe(0);
    cursor.destroy();
    expect(cursor.leavingItem).toBeNull();
    expect(cursor.animating).toBe(false);
  });
});

describe('calendar viewport detachment', () => {
  it('finishes centering a loaded day even when its viewport disappears at the edge', () => {
    const { pages, view, callbacks } = calendar();
    pages.setPageResult(11, ['visit'], 1);
    view.scrollLeft = 200;
    callbacks.scrollElement.mockReturnValueOnce(view).mockReturnValue(null);
    pages.onScrollEnd(view);
    expect(pages.suppressSettle).toBe(false);
    expect(pages.snapshot()).toMatchObject({ activeAnchor: 11, activeItems: ['visit'], stickyLabel: 'Jan 11' });
    expect(callbacks.loadPage).toHaveBeenCalledExactlyOnceWith(11, { day: 11, filter: 'mine' },
      { replacePending: true, force: true });
    expect(callbacks.markForCheck).toHaveBeenCalled();
    expect(view.scrollTo).not.toHaveBeenCalled();
  });

  it('ignores a final scroll after a cleared calendar loses its adapter', () => {
    const { pages, view, callbacks } = calendar();
    pages.clearWindow();
    callbacks.pageAdapter.mockReturnValue(null);
    callbacks.isTouchingSurface.mockReturnValue(true);
    pages.onScroll(view);
    expect(pages.initialPageIndex(3)).toBe(0);
    expect(pages.surfaceState(view)).toEqual({ scrollable: false, pageIndex: 0, progress: 0, label: '' });
    expect(callbacks.loadPage).not.toHaveBeenCalled();
    expect(callbacks.preloadPage).not.toHaveBeenCalled();
    pages.reset();
  });
});
