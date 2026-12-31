import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import {
  GUIDE_CONTEXT, SmartListComponent, UI_TRANSLATIONS,
  type ListQuery, type PageResult, type SmartListConfig, type SmartListLoadPage
} from '@fssrepository/myscoutee-components';

interface Booking { id: string; label: string }
const bookings = [{ id: 'a', label: 'Morning call' }, { id: 'b', label: 'Planning' }];
const start = new Date(2026, 9, 12, 10);
const end = new Date(2026, 9, 12, 12);
const calendar = {
  initialAnchor: start, anchorRadius: 0,
  resolveDateRange: () => ({ start, end }),
  badgeLabel: (item: Booking) => item.label
};
const timeline = {
  anchorRadius: 0, visibleDurationMinutes: 120, stepMinutes: 15,
  resolveRange: () => ({ startOffsetMinutes: 10, endOffsetMinutes: 40 }),
  badgeLabel: (item: Booking) => item.label
};

@Component({
  imports: [SmartListComponent],
  template: `
    <ng-template #meeting let-item let-query="query" let-select="selectItem" let-position="index">
      <button [attr.data-position]="position" (click)="select($event)">{{ item.label }} ({{ query.rangeEnd }})</button>
    </ng-template>
    <app-smart-list [config]="config" [query]="{view:'timeline'}" [loadPage]="load"
      [itemTemplate]="meeting" (itemSelect)="selected($event)" />
  `
})
class MeetingTimeline {
  readonly config: SmartListConfig<Booking> = {
    timeline: { ...timeline, useItemTemplate: true }, selectMode: true
  };
  readonly load = () => of({ items: bookings, total: bookings.length });
  readonly selected = vi.fn();
}

describe('SmartList calendar and timeline pages', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [
      { provide: GUIDE_CONTEXT, useValue: { popupOpen: () => false } },
      { provide: UI_TRANSLATIONS, useValue: { revision: () => 0, translate: (key: string) => key } }
    ] });
    vi.useFakeTimers();
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
  });

  function render(view: 'month' | 'week' | 'timeline', config: SmartListConfig<Booking> = {},
    loader: SmartListLoadPage<Booking> = () => of({ items: bookings, total: bookings.length })) {
    const fixture = TestBed.createComponent(SmartListComponent<Booking>);
    const list = fixture.componentInstance;
    const root: HTMLElement = fixture.nativeElement;
    const select = vi.fn(), state = vi.fn(), changed = vi.fn(), load = vi.fn(loader);
    list.stateChange.subscribe(state);
    list.itemSelect.subscribe(select);
    list.viewChange.subscribe(changed);
    fixture.componentRef.setInput('config', {
      pageSize: { list: 4, week: 15, month: 50, timeline: 20 }, calendar, timeline, ...config
    });
    fixture.componentRef.setInput('query', { view });
    fixture.componentRef.setInput('loadPage', load);
    fixture.detectChanges();
    const surface = list.scrollElement()!;
    const event = (type: string) => surface.dispatchEvent(new Event(type));
    const button = (selector: string) => root.querySelector<HTMLButtonElement>(selector)!;
    const settle = async (ms = 100) => {
      await vi.advanceTimersByTimeAsync(ms);
      fixture.detectChanges();
    };
    return { fixture, list, root, surface, event, button, select, state, changed, load, settle };
  }

  function bufferedWeek(loader: SmartListLoadPage<Booking>) {
    const calendarView = render('week', { calendar: { ...calendar, anchorRadius: 1 } }, loader);
    const { surface } = calendarView;
    Object.defineProperties(surface, { clientWidth: { value: 400 }, scrollWidth: { value: 1200 } });
    surface.querySelectorAll('.smart-list__page').forEach((page, index) =>
      Object.defineProperty(page, 'offsetLeft', { value: index * 400 }));
    surface.scrollLeft = 400;
    const scrollTo = vi.fn(({ left }: ScrollToOptions) => { surface.scrollLeft = left!; });
    Object.assign(surface, { scrollTo });
    return { ...calendarView, scrollTo };
  }

  it.each([
    ['month', '2026-10-01', '2026-09-28', '2026-11-01', 50],
    ['week', '2026-10-12', '2026-10-12', '2026-10-18', 15]
  ] as const)('loads the whole %s interval and forwards the selected booking', async (view, anchorDate, rangeStart, rangeEnd, pageSize) => {
    const { load, list, root, select, button, settle } = render(view, { selectMode: true });
    await settle();
    expect(load).toHaveBeenCalledOnce();
    expect(load.mock.calls[0][0]).toMatchObject({ view, page: 0, pageSize, anchorDate, rangeStart, rangeEnd });
    expect(list.itemsSnapshot()).toEqual(bookings);
    expect(root.querySelector('.smart-list__sticky-label')?.textContent?.trim()).toBeTruthy();
    const badge = button('.smart-list__calendar-badge');
    expect(badge.textContent).toContain(bookings[0].label);
    badge.click();
    expect(select).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      currentView: view, currentViewMode: view, item: bookings[0], query: expect.objectContaining({ anchorDate, rangeStart, rangeEnd }), selectMode: true
    }));
    await list.refreshVisibleItems();
    expect(load).toHaveBeenCalledOnce();
  });

  it('leaves the selected calendar interval intact when updates arrive for the previous list view', async () => {
    const { list, load, root, settle } = render('month');
    await settle();
    const badges = () => [...root.querySelectorAll('.smart-list__calendar-badge')].map(node => node.textContent?.trim());
    const previous = badges();
    expect(previous).toHaveLength(2);
    const late = { id: 'later', label: 'Later meeting' };
    list.replaceVisibleItems([late]);
    expect(list.syncVisibleItems([late])).toBe(false);
    expect(list.adjustVisibleTotal(1)).toBe(false);
    expect(list.removeVisibleItemByIdentity('a')).toBe(false);
    expect(list.patchVisibleItem(row => row.id === 'a', { label: 'Updated' })).toBe(false);
    expect(list.reinsertVisibleItem(late)).toBe(false);
    expect(await list.preloadNextListPage({ force: true })).toBe(false);
    await settle();
    expect(list.itemsSnapshot()).toEqual(bookings);
    expect(list.totalItemCount()).toBe(2);
    expect(load).toHaveBeenCalledOnce();
    expect(badges()).toEqual(previous);
  });

  it('scrolls to the first week counter, selecting the date and retaining a later manual position', async () => {
    const { surface, event, settle, button, select, fixture } = render('week', {
      calendarVariant: 'counter',
      calendar: { ...calendar, counterGranularity: 'hour',
        hourCounter: (day, hour) => day.items.length && hour === 10
          ? { label: '2', ariaLabel: 'Two bookings at ten' } : null }
    });
    await settle(0);
    const counter = button('.smart-list__week-hour-counter');
    expect(counter.getAttribute('aria-label')).toBe('Two bookings at ten');
    Object.defineProperty(counter.closest('.smart-list__week-counter-slot')!, 'offsetTop', { value: 330 });
    await settle();
    expect(surface.scrollTop).toBe(320);
    counter.click();
    expect(select).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      item: bookings[0], calendarDateIso: '2026-10-12', calendarDate: new Date(2026, 9, 12)
    }));
    surface.scrollTop = 73;
    surface.style.scrollSnapType = 'x mandatory';
    event('touchstart');
    fixture.detectChanges();
    expect(surface.classList.contains('smart-list--page-touching')).toBe(true);
    expect(surface.style.scrollSnapType).toBe('none');
    event('scroll');
    event('touchcancel');
    expect(surface.style.scrollSnapType).toBe('x mandatory');
    event('scrollend');
    await settle(500);
    expect(surface.scrollTop).toBe(73);
  });

  it('keeps the active week when a slow month response arrives after the view switch', async () => {
    const pending = new Subject<PageResult<Booking>>();
    const { fixture, load, list, changed, root, settle } = render('month', {}, query =>
      query.view === 'month' ? pending : of({ items: [bookings[1]], total: 1 }));
    fixture.componentRef.setInput('query', { view: 'week' });
    fixture.detectChanges();
    await settle();
    expect(load.mock.calls[0][1]?.signal?.aborted).toBe(true);
    expect(changed).toHaveBeenCalledExactlyOnceWith('week');
    expect(load.mock.calls.map(([query]) => query.view)).toEqual(['month', 'week']);
    pending.next({ items: [bookings[0]], total: 1 });
    await settle();
    expect(list.itemsSnapshot()).toEqual([bookings[1]]);
    expect(root.querySelector('.smart-list__page--month')).toBeNull();
    expect(root.querySelector('.smart-list__week-timed-badge')?.textContent).toContain('Planning');
  });

  it('retries a transport-cancelled current week without caching an empty result', async () => {
    const abort = Object.assign(new Error('request cancelled'), { name: 'AbortError' });
    let first = true;
    const { list, load, state, root, settle } = render('week', {}, () => {
      if (first) {
        first = false;
        return throwError(() => abort);
      }
      return of({ items: bookings, total: bookings.length });
    });
    await settle(200);
    expect(load).toHaveBeenCalledTimes(2);
    expect(load.mock.calls[1][0]).toEqual(load.mock.calls[0][0]);
    expect(list.itemsSnapshot()).toEqual(bookings);
    expect(state.mock.lastCall?.[0]).toMatchObject({ initialLoading: false, loading: false, total: 2 });
    expect(root.querySelectorAll('.smart-list__week-timed-badge')).toHaveLength(2);
  });

  it('drops a cancelled prefetch without poisoning a later swipe toward the same week', async () => {
    const request = new Subject<PageResult<Booking>>();
    const { list, surface, event, load, settle } = bufferedWeek(query =>
      query.anchorDate === '2026-10-12' ? of({ items: bookings, total: 2 }) : request);
    await settle();
    const drag = () => {
      event('touchstart');
      surface.scrollLeft = 460;
      event('scroll');
    };
    drag();
    expect(load).toHaveBeenCalledTimes(2);
    request.error(Object.assign(new Error('cancelled'), { name: 'AbortError' }));
    await settle(20);
    surface.scrollLeft = 400;
    event('scroll');
    event('touchend');
    event('scrollend');
    await settle(400);
    expect(list.itemsSnapshot()).toEqual(bookings);
    drag();
    expect(load).toHaveBeenCalledTimes(3);
    expect(load.mock.calls[2][0].anchorDate).toBe(load.mock.calls[1][0].anchorDate);
    await settle(20);
    expect(list.itemsSnapshot()).toEqual(bookings);
  });

  it('ignores a superseded calendar preload by its week even without AbortController', async () => {
    const right = new Subject<PageResult<Booking>>();
    const left = new Subject<PageResult<Booking>>();
    vi.stubGlobal('AbortController', undefined);
    try {
      const { list, surface, event, load, settle } = bufferedWeek(query =>
        query.anchorDate === '2026-10-12' ? of({ items: bookings, total: 2 })
          : query.anchorDate === '2026-10-26' ? right : left);
      await settle();
      event('touchstart');
      surface.scrollLeft = 480;
      event('scroll');
      surface.scrollLeft = 340;
      event('scroll');
      expect(load.mock.calls.map(([query]) => query.anchorDate)).toEqual(['2026-10-12', '2026-10-26', '2026-09-28']);
      expect(load.mock.calls.every(([, options]) => options?.signal === undefined)).toBe(true);
      right.next({ items: [bookings[1]], total: 1 });
      left.next({ items: [], total: 0 });
      await settle();
      surface.scrollLeft = 400;
      event('scroll');
      event('touchend');
      event('scrollend');
      await settle(400);
      expect(list.itemsSnapshot()).toEqual(bookings);
      expect(list.totalItemCount()).toBe(2);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('normalizes an unknown count to the visible bookings and keeps their calendar identities', async () => {
    const identified = bookings.map(item => ({ ...item, smartListKey: 'meeting-' + item.id }));
    const { list, state, button, select, settle } = render('month', {}, () =>
      of({ items: identified, total: Number.NaN }));
    await settle();
    expect(list.totalItemCount()).toBe(2);
    expect(state.mock.lastCall?.[0]).toMatchObject({ total: 2, items: identified });
    button('.smart-list__calendar-badge').click();
    expect(select.mock.lastCall?.[0].item).toBe(identified[0]);
  });

  it('reports an empty interval after a failed read and accepts a retry at the same anchor', async () => {
    let unavailable = true;
    const { load, list, state, root, settle } = render('week', {}, () => unavailable
      ? throwError(() => new Error('Offline')) : of({ items: bookings, total: 2 }));
    await settle();
    expect(state).toHaveBeenLastCalledWith(expect.objectContaining({
      currentView: 'week', total: 0, items: [], loading: false, initialLoading: false
    }));
    expect(root.querySelector('.smart-list__calendar-badge')).toBeNull();
    unavailable = false;
    list.reload();
    await settle();
    expect(load.mock.calls[1][0]).toEqual(load.mock.calls[0][0]);
    expect(list.itemsSnapshot()).toEqual(bookings);
    expect(root.querySelectorAll('.smart-list__calendar-badge')).toHaveLength(2);
  });

  it('scrolls between date intervals with header controls and requests the selected week', async () => {
    const queries: ListQuery[] = [];
    const { button, surface, event, settle, scrollTo } = bufferedWeek(query => {
      queries.push(query);
      return of({ items: [bookings[0]], total: 1 });
    });
    await settle();
    expect(surface.scrollLeft).toBe(400);
    button('[data-guide-field=pagination-next]').click();
    expect(scrollTo).toHaveBeenCalledWith({ left: 800, behavior: 'smooth' });
    event('scroll');
    event('scrollend');
    await settle(500);
    expect(queries.map(query => query.anchorDate)).toContain('2026-10-19');
    button('[data-guide-field=pagination-prev]').click();
    expect(scrollTo).toHaveBeenLastCalledWith(expect.objectContaining({ left: expect.any(Number), behavior: 'smooth' }));
    expect(scrollTo.mock.calls.at(-1)![0].left).toBeLessThan(800);
  });

  it('cancels a speculative interval on direction reversal and the replacement on destroy', async () => {
    const pending = new Subject<PageResult<Booking>>();
    const { fixture, load, list, surface, event, settle } = bufferedWeek(query =>
      query.anchorDate === '2026-10-12' ? of({ items: [bookings[0]], total: 1 }) : pending);
    await settle();
    const move = (offset: number) => {
      surface.scrollLeft = offset;
      event('scroll');
    };
    event('touchstart');
    move(402);
    expect(load).toHaveBeenCalledOnce();
    move(480);
    move(500);
    expect(load).toHaveBeenCalledTimes(2);
    const ahead = load.mock.calls[1][1]?.signal;
    expect(ahead?.aborted).toBe(false);
    move(340);
    expect(ahead?.aborted).toBe(true);
    expect(load.mock.calls.map(([q]) => q.anchorDate)).toEqual(['2026-10-12', '2026-10-26', '2026-09-28']);
    const behind = load.mock.calls[2][1]?.signal;
    expect(behind?.aborted).toBe(false);
    fixture.destroy();
    expect(behind?.aborted).toBe(true);
    pending.next({ items: [bookings[1]], total: 1 });
    await vi.advanceTimersByTimeAsync(50);
    expect(list.itemsSnapshot()).toEqual([bookings[0]]);
  });

  it.each(['success', 'failure'])('keeps the active week after an offscreen preload ends in %s', async outcome => {
    const pending = new Subject<PageResult<Booking>>();
    const { load, list, surface, event, settle, root } = bufferedWeek(query =>
      query.anchorDate === '2026-10-12' ? of({ items: [bookings[0]], total: 1 }) : pending);
    await settle();
    event('touchstart');
    surface.scrollLeft = 445;
    event('scroll');
    expect(load).toHaveBeenCalledTimes(2);
    if (outcome === 'success') pending.next({ items: [bookings[1]], total: 1 });
    else pending.error(new Error('Offline'));
    await settle();
    surface.scrollLeft = 400;
    event('scroll');
    event('touchend');
    event('scrollend');
    await settle(400);
    expect(list.itemsSnapshot()).toEqual([bookings[0]]);
    expect(root.querySelector('.smart-list__week-timed-badge')?.textContent).toContain('Morning call');
    expect(list.isLoadingActive()).toBe(false);
  });

  it('delegates selection to the provided timeline template with the current range and item position', async () => {
    const fixture = TestBed.createComponent(MeetingTimeline);
    fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(100);
    fixture.detectChanges();
    const host: HTMLElement = fixture.nativeElement;
    const buttons = host.querySelectorAll<HTMLButtonElement>('.smart-list__timeline-span button');
    expect(buttons).toHaveLength(2);
    expect(buttons[1].dataset['position']).toBe('1');
    expect(buttons[1].textContent).toContain('Planning (120)');
    buttons[1].click();
    expect(fixture.componentInstance.selected).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      currentViewMode: 'timeline', item: bookings[1], selectMode: true,
      query: expect.objectContaining({ rangeStart: '0', rangeEnd: '120' })
    }));
  });

  it('keeps the active view when a pending week counter is replaced before its first measurement', async () => {
    const { fixture, list, surface, root, settle } = render('week', {
      calendarVariant: 'counter', calendar: { ...calendar, counterGranularity: 'hour',
        hourCounter: (_day, hour) => hour === 10 ? { label: '2', ariaLabel: 'Ten' } : null }
    });
    await settle(0);
    const slot = root.querySelector('.smart-list__week-hour-counter')!.closest('.smart-list__week-counter-slot')!;
    Object.defineProperty(slot, 'offsetTop', { value: 330 });
    fixture.componentRef.setInput('query', { view: 'month' });
    fixture.detectChanges();
    await settle(200);
    expect(root.querySelector('.smart-list__week-hour-counter')).toBeNull();
    expect(surface.scrollTop).toBe(0);
    expect(list.itemsSnapshot()).toEqual(bookings);
  });

  it('leaves the following week at the top if its predecessor was waiting to reveal a counter', async () => {
    const { fixture, surface, root, settle, state } = render('week', {
      calendarVariant: 'counter', calendar: { ...calendar, counterGranularity: 'hour',
        hourCounter: (day, hour) => day.items.length && hour === 10 ? { label: '2', ariaLabel: 'Ten' } : null }
    });
    await settle(0);
    const slot = root.querySelector('.smart-list__week-hour-counter')!.closest('.smart-list__week-counter-slot')!;
    Object.defineProperty(slot, 'offsetTop', { value: 330 });
    fixture.componentRef.setInput('config', {
      calendarVariant: 'counter', calendar: { ...calendar, initialAnchor: new Date(2026, 9, 19),
        counterGranularity: 'hour', hourCounter: () => null }
    });
    fixture.detectChanges();
    await settle(200);
    expect(root.querySelector('.smart-list__week-hour-counter')).toBeNull();
    expect(surface.scrollTop).toBe(0);
    expect(state.mock.lastCall?.[0].query.anchorDate).toBe('2026-10-19');
  });

  it('keeps an empty week at the top and restores its scroll surface without animation frames', async () => {
    vi.stubGlobal('requestAnimationFrame', undefined);
    try {
      const { list, state, root, surface, settle } = render('week', {
        calendarVariant: 'counter',
        calendar: { ...calendar, counterGranularity: 'hour', hourCounter: () => null }
      }, () => of({ items: [], total: 0 }));
      await settle(200);
      expect(root.querySelector('.smart-list__week-hour-counter')).toBeNull();
      expect(surface.scrollTop).toBe(0);
      expect(surface.style.scrollSnapType).not.toBe('none');
      expect(list.isLoadingActive()).toBe(false);
      expect(state.mock.lastCall?.[0]).toMatchObject({ currentView: 'week', total: 0, loading: false });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('uses independent lanes for overlapping ranges and sends their original offsets on Enter', async () => {
    const { root, load, select, settle } = render('timeline');
    await settle();
    expect(load.mock.calls[0][0]).toMatchObject({ view: 'timeline', pageSize: 20, rangeStart: '0', rangeEnd: '120' });
    const spans = root.querySelectorAll<HTMLElement>('.smart-list__timeline-span');
    expect(spans).toHaveLength(2);
    expect(spans[0].style.top).not.toBe(spans[1].style.top);
    spans[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(select).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      item: bookings[0], currentViewMode: 'timeline', timelineStartOffsetMinutes: 10, timelineEndOffsetMinutes: 40
    }));
  });

  it('uses the viewport width until timeline cells have been measured, preserving mobile snap', async () => {
    vi.stubGlobal('innerWidth', 390);
    try {
      const { surface, event, button, settle } = render('timeline', {
        mobileStepper: true, showStickyHeader: false, pagination: { mode: 'arrows' }
      });
      Object.defineProperties(surface, { clientWidth: { value: 240 }, scrollWidth: { value: 680 } });
      const scrollTo = vi.fn(({ left }: ScrollToOptions) => { surface.scrollLeft = left!; });
      Object.assign(surface, { scrollTo });
      await settle();
      surface.style.scrollSnapType = 'x mandatory';
      event('touchstart');
      expect(surface.style.scrollSnapType).toBe('x mandatory');
      event('touchend');
      button('.smart-list__pagination-arrow--next').click();
      expect(scrollTo).toHaveBeenLastCalledWith({ left: 240, behavior: 'smooth' });
      event('scroll');
      await settle();
      button('.smart-list__pagination-arrow--next').click();
      expect(scrollTo).toHaveBeenLastCalledWith({ left: 440, behavior: 'smooth' });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('pages a buffered timeline by complete intervals even when several time cells fit the viewport', async () => {
    const { surface, button, settle, load, event } = render('timeline', {
      showStickyHeader: false, pagination: { mode: 'arrows' },
      timeline: { ...timeline, anchorRadius: 1, pageStepMinutes: 120 }
    });
    Object.defineProperties(surface, { clientWidth: { value: 360 }, scrollWidth: { value: 1080 } });
    surface.querySelectorAll('.smart-list__page').forEach((page, index) =>
      Object.defineProperty(page, 'offsetLeft', { value: index * 360 }));
    const scrollTo = vi.fn(({ left }: ScrollToOptions) => { surface.scrollLeft = left!; });
    Object.assign(surface, { scrollTo });
    await settle();
    expect(surface.scrollLeft).toBe(360);
    button('.smart-list__pagination-arrow--next').click();
    expect(scrollTo).toHaveBeenLastCalledWith({ left: 720, behavior: 'smooth' });
    event('scroll');
    event('scrollend');
    await settle(400);
    expect(load.mock.calls.map(([query]) => query.rangeStart)).toContain('120');
  });

  it('waits for a late calendar configuration and replaces the temporary empty heading with the week', async () => {
    const { fixture, list, root, settle, state } = render('week', {
      calendar: undefined, emptyStickyLabel: 'Choose a week'
    });
    await settle();
    expect(root.querySelector('.smart-list__sticky-label')?.textContent?.trim()).toBe('Choose a week');
    expect(state.mock.lastCall?.[0]).toMatchObject({ progress: 0, scrollable: false, total: 0 });
    fixture.componentRef.setInput('config', { calendar });
    fixture.detectChanges();
    await settle();
    expect(list.itemsSnapshot()).toEqual(bookings);
    expect(root.querySelector('.smart-list__sticky-label')?.textContent).not.toContain('Choose a week');
    expect(root.querySelectorAll('.smart-list__week-timed-badge')).toHaveLength(2);
  });

  it('defers a failed target week during a smooth move and leaves the prior week usable', async () => {
    const target = new Subject<PageResult<Booking>>();
    const { button, surface, list, event, settle, load } = bufferedWeek(query =>
      query.anchorDate === '2026-10-12' ? of({ items: bookings, total: 2 }) : target);
    await settle();
    button('[data-guide-field=pagination-next]').click();
    await settle(10);
    expect(load.mock.calls.at(-1)?.[0].anchorDate).toBe('2026-10-19');
    target.error(new Error('offline'));
    await settle(10);
    expect(list.itemsSnapshot()).toEqual(bookings);
    surface.scrollLeft = 400;
    event('scroll');
    event('scrollend');
    await settle(400);
    expect(list.itemsSnapshot()).toEqual(bookings);
    expect(list.isLoadingActive()).toBe(false);
  });

  it('moves a single wide timeline by whole visible cells, clamps the end and updates progress', async () => {
    const { surface, event, button, state, load, settle } = render('timeline', { pagination: { mode: 'arrows' } });
    Object.defineProperties(surface, { clientWidth: { value: 210 }, scrollWidth: { value: 560 } });
    const scrollTo = vi.fn(({ left }: ScrollToOptions) => { surface.scrollLeft = left!; });
    Object.assign(surface, { scrollTo });
    await settle();
    const cell = surface.querySelector<HTMLElement>('.smart-list__timeline-header-cell')!;
    vi.spyOn(cell, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 60, 30));
    const next = button('.smart-list__pagination-arrow--next');
    const prev = button('.smart-list__pagination-arrow--prev');
    expect(prev.disabled).toBe(true);
    next.click();
    expect(scrollTo).toHaveBeenLastCalledWith({ left: 180, behavior: 'smooth' });
    event('touchstart');
    event('scroll');
    event('touchend');
    event('scrollend');
    await settle();
    expect(state.mock.calls.at(-1)![0].progress).toBeCloseTo(180 / 350);
    next.click();
    expect(scrollTo).toHaveBeenLastCalledWith({ left: 350, behavior: 'smooth' });
    event('scroll');
    await settle();
    expect(next.disabled).toBe(true);
    prev.click();
    expect(scrollTo).toHaveBeenLastCalledWith({ left: 170, behavior: 'smooth' });
    expect(load).toHaveBeenCalledOnce();
  });

  it('keeps the active interval when a speculative read finishes after the gesture', async () => {
    const ahead = new Subject<PageResult<Booking>>();
    const {list, settle, load, surface, event} = bufferedWeek(query =>
      query.anchorDate === '2026-10-12' ? of({items: [bookings[0]], total: 1}) : ahead);
    await settle();
    event('touchstart');
    surface.scrollLeft = 460;
    event('scroll');
    surface.scrollLeft = 400;
    event('scroll');
    event('touchend');
    event('scrollend');
    await settle(400);
    ahead.next({items: [bookings[1]], total: 1});
    await settle();
    expect(list.itemsSnapshot()).toEqual([bookings[0]]);
    expect(list.isLoadingActive()).toBe(false);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('reuses the loaded week for a second initial request and skips redundant preloads', async () => {
    const {list, load, settle, state} = render('week');
    await settle();
    const [query] = load.mock.calls[0];
    await list['loadPageWindow']();
    await list['preloadAnchorPage'](start, query);
    await settle();
    await settle();
    expect(load).toHaveBeenCalledOnce();
    expect(state).toHaveBeenLastCalledWith(expect.objectContaining({
      initialLoading: false, items: bookings, total: bookings.length
    }));
  });

  it('joins pending week requests and cancels a stale interval only when replacement is requested', async () => {
    const first = new Subject<PageResult<Booking>>();
    const second = new Subject<PageResult<Booking>>();
    const {list, load, settle} = bufferedWeek(query => query.anchorDate === '2026-10-12' ? first : second);
    const [initial, request] = load.mock.calls[0];
    const next = new Date(2026, 9, 19);
    const nextQuery = list['stepper'].queryForAnchor(next);
    await list['preloadAnchorPage'](start, initial);
    await list['loadAnchorPage'](start, initial);
    await list['loadAnchorPage'](next, nextQuery);
    expect(load).toHaveBeenCalledOnce();
    expect(request?.signal?.aborted).toBe(false);
    const replacement = list['loadAnchorPage'](next, nextQuery, false, {replacePending: true});
    expect(request?.signal?.aborted).toBe(true);
    expect(load).toHaveBeenCalledTimes(2);
    first.next({items: [bookings[0]], total: 1});
    await settle();
    expect(list.itemsSnapshot()).toEqual([]);
    second.next({items: [bookings[1]], total: 1});
    await replacement;
    expect(list['stepper'].itemsForAnchor(next)).toEqual([bookings[1]]);
  });

  it('cancels the obsolete speculative interval on a forced reload without accepting its late error', async () => {
    const old = new Subject<PageResult<Booking>>();
    const next = new Subject<PageResult<Booking>>();
    const {list, load, settle} = render('week', {}, query => {
      if (query.anchorDate === '2026-10-19') return old;
      if (query.anchorDate === '2026-10-26') return next;
      return of({items: bookings, total: bookings.length});
    });
    await settle();
    const preload = (day: number) => {
      const anchor = new Date(2026, 9, day);
      return list['preloadAnchorPage'](anchor, list['stepper'].queryForAnchor(anchor));
    };
    const previous = preload(19);
    await preload(19);
    expect(load).toHaveBeenCalledTimes(2);
    const replacement = preload(26);
    expect(load.mock.calls[1][1]?.signal?.aborted).toBe(true);
    old.error(new Error('late failure'));
    await previous;
    expect(load.mock.calls[2][1]?.signal?.aborted).toBe(false);
    const refresh = list['loadAnchorPage'](start, load.mock.calls[0][0], false, {force:true});
    expect(load.mock.calls[2][1]?.signal?.aborted).toBe(true);
    next.next({items: [], total: 0});
    await settle();
    await Promise.all([replacement, refresh]);
    expect(list.itemsSnapshot()).toEqual(bookings);
    expect(load).toHaveBeenCalledTimes(4);
  });

  it('leaves loading idle if a calendar loses its loader before the next request', async () => {
    const {list, fixture, load, settle, state} = render('month');
    await settle();
    fixture.componentRef.setInput('loadPage', null);
    await settle();
    await list['loadPageWindow']();
    await list['loadAnchorPage'](start, load.mock.calls[0][0]);
    await list['preloadAnchorPage'](start, load.mock.calls[0][0]);
    expect(list.isLoadingActive()).toBe(false);
    expect(load).toHaveBeenCalledOnce();
    expect(state).toHaveBeenLastCalledWith(expect.objectContaining({
      initialLoading:false, loading:false, hasMore:false
    }));
  });

  it('aborts the loading delay on a reload and waits only for the replacement deadline', async () => {
    const {list, load, settle, state} = render('week', {loadingDelayMs: 300});
    await settle(50);
    expect(list.isLoadingActive()).toBe(true);
    list.reload();
    expect(load.mock.calls[0][1]?.signal?.aborted).toBe(true);
    await settle(250);
    expect(list.itemsSnapshot()).toEqual([]);
    await settle(50);
    expect(list.itemsSnapshot()).toEqual(bookings);
    expect(list.isLoadingActive()).toBe(true);
    await settle(150);
    expect(state).toHaveBeenLastCalledWith(expect.objectContaining({loading:false}));
  });
  it.each(['page', 'slot'])('leaves the scroll position alone when the counter %s is detached before paint', async missing => {
    const { surface, settle, button } = render('week', {
      calendarVariant: 'counter',
      calendar: { ...calendar, counterGranularity: 'hour',
        hourCounter: (day, hour) => day.items.length && hour === 10
          ? { label: '2', ariaLabel: 'Two bookings at ten' } : null }
    });
    await settle(0);
    const counter = button('.smart-list__week-hour-counter');
    if (missing === 'page') {
      surface.querySelectorAll('.smart-list__page--week').forEach(page => page.remove());
    } else {
      const slot = counter.closest('.smart-list__week-counter-slot')!;
      Object.defineProperty(slot, 'offsetTop', { value: 330 });
      slot.classList.remove('smart-list__week-counter-slot');
    }
    await settle();
    expect(surface.scrollTop).toBe(0);
  });

  it('moves a single timeline by the viewport when the header cells have not rendered yet', async () => {
    const { surface, button, settle } = render('timeline', { showStickyHeader: false, pagination: {mode: 'arrows'} });
    Object.defineProperties(surface, { clientWidth: {value: 240}, scrollWidth: {value: 680} });
    const scrollTo = vi.fn();
    Object.assign(surface, {scrollTo});
    await settle();
    surface.querySelectorAll('.smart-list__timeline-header-cell').forEach(cell => cell.remove());
    button('.smart-list__pagination-arrow--next').click();
    expect(scrollTo).toHaveBeenLastCalledWith({ left: 240, behavior: 'smooth' });
  });
  it('ignores a timeline arrow before the scroll port exists and resolves the first query from its focus', () => {
    const list = TestBed.createComponent(SmartListComponent<Booking>).componentInstance;
    list.config = { timeline };
    list.query = { view: 'timeline' };
    list.ngOnChanges({});
    list['stepper'].clearWindow();
    const first = list['currentQuery']();
    expect(list.scrollElement()).toBeNull();
    list['onPaginationNext'](new Event('click'));
    expect(list['currentQuery']()).toEqual(first);
    expect(first.view).toBe('timeline');
  });

  it('drops pending calendar data when the view changes back to an empty list', async () => {
    const { fixture, list, settle } = render('week');
    await settle();
    const stepper = list['stepper'];
    const previous = stepper.snapshot();
    expect(previous.activeItems).toEqual(bookings);
    fixture.componentRef.setInput('loadPage', null);
    fixture.componentRef.setInput('query', { view: 'list' });
    fixture.detectChanges();
    list['applyPageSnapshot'](previous);
    expect(list.itemsSnapshot()).toEqual([]);
    expect(list.cursorState().total).toBe(0);
  });

  it('only shows remaining load activity for the visible week after the frozen indicator clears', async () => {
    const { list, settle } = render('week');
    await settle(1800);
    const stepper = list['stepper'];
    stepper.beginPendingPage(start, 0);
    stepper.clearPendingVisual();
    expect(list['isVisiblePageLoading']()).toBe(false);
    stepper.beginPendingPage(new Date(2026, 9, 19), 0);
    stepper.clearPendingVisual();
    expect(list['isVisiblePageLoading']()).toBe(false);
  });

  it('defers a week offset when a hidden calendar has neither measured pages nor a viewport width', async () => {
    const { surface, list, settle } = render('week', { calendar: { ...calendar, anchorRadius: 1 } });
    surface.querySelectorAll('.smart-list__page').forEach(element => element.remove());
    surface.scrollLeft = 47;
    await settle(48);
    expect(surface.scrollLeft).toBe(47);
    expect(list['stepper'].suppressSettle).toBe(false);
  });

  it('does not reposition a closed calendar during a queued layout frame', async () => {
    const { surface, fixture, list } = render('week');
    surface.scrollTop = 137;
    fixture.destroy();
    await vi.advanceTimersByTimeAsync(80);
    expect(list.scrollElement()).toBeNull();
    expect(surface.scrollTop).toBe(137);
  });

});
