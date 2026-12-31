import { CommonModule } from '@angular/common';
import { NO_ERRORS_SCHEMA, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import {
  GUIDE_CONTEXT,
  I18nPipe,
  SmartListComponent,
  SmartListEmptyStateComponent,
  IndicatorComponent,
  type PageResult,
  type SmartListConfig
} from '@fssrepository/myscoutee-components';
import { UI_TRANSLATIONS } from '@fssrepository/myscoutee-components';

describe('SmartList existing empty states', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [SmartListComponent],
      providers: [
        { provide: GUIDE_CONTEXT, useValue: { popupOpen: () => false } },
        { provide: UI_TRANSLATIONS, useValue: { revision: signal(0), translate: (key: string) => key } }
      ]
    }).overrideComponent(SmartListComponent, {
      set: { imports: [CommonModule, I18nPipe, IndicatorComponent, SmartListEmptyStateComponent], schemas: [NO_ERRORS_SCHEMA] }
    });
  });

  afterEach(() => TestBed.resetTestingModule());

  function render(config: SmartListConfig<unknown>, initialLoading = false) {
    const fixture = TestBed.createComponent(SmartListComponent);
    Object.assign(fixture.componentInstance, { config, initialLoading, loading: initialLoading, currentViewMode: 'list' });
    fixture.detectChanges();
    return fixture;
  }

  it('reuses the fullscreen stack and pagination dots between cursor, image and source changes', () => {
    const selectMode = signal(false);
    const list = render({selectMode}).componentInstance;
    const items = ['one', 'two', 'three', 'four'];
    list.replaceVisibleItems(items, { total: 4 });
    const first = list['fullscreenCards'](true)!;
    const dots = list['horizontalDots']()!;
    for (let i = 0; i < 10; i++) {
      expect(list['fullscreenCards'](true)).toBe(first);
      expect(list['horizontalDots']()).toBe(dots);
    }
    expect(first.current).toMatchObject({ $implicit: 'one', presentation: 'fullscreen', imagesEnabled: true });
    expect(first.next).toMatchObject({ $implicit: 'two', renderState: 'default', imagesEnabled: false });
    expect(first.third?.$implicit).toBe('three');
    expect(list['fullscreenCards'](false)?.current.imagesEnabled).toBe(false);
    selectMode.set(true);
    expect(list['fullscreenCards'](true)?.current.selectMode).toBe(true);
    list.replaceVisibleItems(['new'], { total: 1 });
    expect(list['fullscreenCards'](true)?.current.$implicit).toBe('new');
    expect(list['fullscreenCards'](true)?.next).toBeNull();
    expect(list['horizontalDots']()).toBeNull();
  });

  it('prepares list contexts once and refreshes the live mode, cursor, selection callback and source row', () => {
    const selectMode = signal(false);
    const fixture = render({selectMode, trackBy: (_index, row) => (row as { id: string }).id});
    const list = fixture.componentInstance;
    const items = Array.from({length: 150}, (_, i) => ({ id: 'key-' + i, value: i }));
    list.replaceVisibleItems(items, { nextCursor: 'second', total: 240 });
    const first = list['listRows'](true);
    expect(first[0]).toHaveLength(150);
    const row = first[0][42];
    expect(row.context.query.cursor).toBe('second');
    expect(row.context.sourceItem).toBe(items[42]);
    expect(row.context.selectMode).toBe(false);
    expect(row.anchor).toBe('key-42');
    for (let i = 0; i < 20; i++) expect(list['listRows'](true)).toBe(first);
    selectMode.set(true);
    expect(list['listRows'](true)[0][42].context.selectMode).toBe(true);
    expect(list['listRows'](false)[0][42].context.imagesEnabled).toBe(false);
    const next = { id: 'key-42', value: 123 };
    list.replaceVisibleItems([next], { nextCursor: null });
    const current = list['listRows'](true)[0][0];
    expect(current.key).toBe(row.key);
    expect(current.context.query.cursor).toBeNull();
    expect(current.context.sourceItem).toBe(next);
    const selected = vi.fn();
    list.itemSelect.subscribe(selected);
    current.context.selectItem();
    expect(selected).toHaveBeenCalledWith(expect.objectContaining({ item: next, selectMode: true }));
  });

  it('passes one resolved query to the loader and restarts at page zero on view changes', () => {
    const fixture = TestBed.createComponent(SmartListComponent);
    const loadPage = vi.fn((_query: unknown) => new Subject<PageResult<unknown>>());
    const changed = vi.fn();
    fixture.componentInstance.viewChange.subscribe(changed);
    fixture.componentRef.setInput('config', {
      defaultView: 'day', defaultSort: 'time', defaultDirection: 'desc',
      defaultFilters: { scope: 'all', available: true }
    });
    fixture.componentRef.setInput('loadPage', loadPage);
    fixture.detectChanges();
    expect(loadPage.mock.calls[0][0]).toMatchObject({
      view: 'day', page: 0, sort: 'time', direction: 'desc', filters: { scope: 'all', available: true }
    });
    fixture.componentRef.setInput('query', {
      view: 'distance', sort: 'meters', direction: 'asc', groupBy: 'city', filters: { scope: 'mine' }
    });
    fixture.detectChanges();
    expect(loadPage).toHaveBeenCalledTimes(2);
    expect(loadPage.mock.calls[1][0]).toMatchObject({
      view: 'distance', page: 0, sort: 'meters', direction: 'asc', groupBy: 'city',
      filters: { scope: 'mine', available: true }
    });
    expect(changed).toHaveBeenCalledExactlyOnceWith('distance');
    fixture.destroy();
  });

  it('switches presentation without restarting the current request', () => {
    const fixture = TestBed.createComponent(SmartListComponent);
    const loadPage = vi.fn(() => new Subject<PageResult<unknown>>());
    fixture.componentRef.setInput('config', { defaultView: 'day' });
    fixture.componentRef.setInput('loadPage', loadPage);
    fixture.detectChanges();
    const surface = fixture.nativeElement.querySelector('.smart-list__surface');
    expect(surface.classList.contains('smart-list__surface--fullscreen')).toBe(false);
    for (const presentation of ['fullscreen', 'list']) {
      fixture.componentRef.setInput('presentation', presentation);
      fixture.detectChanges();
      expect(surface.classList.contains('smart-list__surface--fullscreen')).toBe(presentation === 'fullscreen');
    }
    expect(loadPage).toHaveBeenCalledTimes(1);
    fixture.destroy();
  });

  it('uses the active mode for page size and falls back to the list size', () => {
    const fixture = TestBed.createComponent(SmartListComponent);
    const loadPage = vi.fn((_query: unknown) => new Subject<PageResult<unknown>>());
    fixture.componentRef.setInput('config', {
      pageSize: { list: 20, week: 14, month: 42 }, mobilePageSizeCap: null
    });
    fixture.componentRef.setInput('loadPage', loadPage);
    for (const [view, pageSize] of [['day', 20], ['week', 14], ['month', 42], ['timeline', 20], ['distance', 20]]) {
      fixture.componentRef.setInput('query', { view });
      fixture.detectChanges();
      expect(loadPage.mock.calls.at(-1)?.[0]).toMatchObject({ view, page: 0, pageSize });
    }
    fixture.destroy();
  });

  it('renders read errors as an accessible shared card without claiming the list is empty', () => {
    const fixture = TestBed.createComponent(SmartListEmptyStateComponent);
    fixture.componentRef.setInput('tone', 'error');
    fixture.componentRef.setInput('label', 'Could not load the case');
    fixture.detectChanges();
    expect(fixture.nativeElement.getAttribute('role')).toBe('alert');
    expect(fixture.nativeElement.classList.contains('smart-list__empty--error')).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('Could not load the case');
    expect(fixture.nativeElement.textContent).not.toContain('no.items');
    fixture.destroy();
  });

  it('replaces empty content and its header with the store error, then recovers without reloading on input changes', async () => {
    const result = new Subject<PageResult<unknown>>();
    const fixture = TestBed.createComponent(SmartListComponent);
    const loadPage = vi.fn(() => result.asObservable());
    fixture.componentRef.setInput('config', { emptyLabel: 'No tasks', emptyPlacement: 'start' });
    fixture.componentRef.setInput('loadPage', loadPage);
    fixture.detectChanges();
    result.error(new Error('temporary failure'));
    await vi.waitFor(() => expect(fixture.componentInstance['initialLoading']).toBe(false));
    fixture.componentRef.setInput('emptyError', 'Could not load scheduled tasks');
    fixture.detectChanges();
    const error = fixture.nativeElement.querySelector('app-smart-list-empty-state');
    expect(error.getAttribute('role')).toBe('alert');
    expect(error.textContent).toContain('Could not load scheduled tasks');
    expect(error.classList.contains('smart-list__empty--start')).toBe(false);
    expect(fixture.nativeElement.querySelector('.smart-list__sticky')).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('No tasks');
    expect(loadPage).toHaveBeenCalledTimes(1);
    fixture.componentRef.setInput('emptyError', null);
    fixture.detectChanges();
    expect(loadPage).toHaveBeenCalledTimes(1);
    expect(fixture.nativeElement.querySelector('app-smart-list-empty-state').getAttribute('role')).toBe('status');
    expect(fixture.nativeElement.textContent).toContain('No tasks');
    fixture.destroy();
  });

  it.each(['vertical', 'horizontal'] as const)('retains configured empty content in a three-column %s list', orientation => {
    const fixture = render({ listLayout: 'card-grid', desktopColumns: 3, orientation,
      emptyLabel: 'No notifications', emptyDescription: 'Your notifications will appear here.' });
    expect(fixture.nativeElement.querySelector('.smart-list--desktop-columns-3')).not.toBeNull();
    const empty = fixture.nativeElement.querySelector('.smart-list__empty');
    expect(empty?.textContent).toContain('No notifications');
    expect(empty?.textContent).toContain('Your notifications will appear here.');
    fixture.destroy();
  });

  it('resolves empty content from the active query and falls back when a new view returns blank labels', () => {
    const fixture = TestBed.createComponent(SmartListComponent);
    const config: SmartListConfig<unknown> = {
      emptyLabel: query => query.view === 'today' ? 'Nothing today' : '   ',
      emptyDescription: query => query.view === 'today' ? 'Try another day' : '',
      emptyStickyLabel: query => query.view === 'today' ? 'Today' : ''
    };
    fixture.componentRef.setInput('config', config);
    fixture.componentRef.setInput('query', { view: 'today' });
    fixture.detectChanges();
    const text = () => fixture.nativeElement.querySelector('.smart-list__empty').textContent;
    expect(text()).toContain('Nothing today');
    expect(text()).toContain('Try another day');
    fixture.componentRef.setInput('query', { view: 'distance' });
    fixture.detectChanges();
    expect(text()).toContain('no.items');
    expect(text()).not.toContain('Try another day');
  });

  it('keeps the default empty message inside an empty carousel', () => {
    const fixture = render({ listLayout: 'card-grid', orientation: 'horizontal', compactHorizontal: true, desktopColumns: 1 });
    const list = fixture.nativeElement.querySelector('.smart-list--horizontal');
    expect(list).not.toBeNull();
    expect(list.querySelector('.smart-list__empty')?.textContent).toContain('no.items');
    fixture.destroy();
  });

  it('keeps the carousel mounted while its initial load is pending', () => {
    const fixture = render({ listLayout: 'card-grid', orientation: 'horizontal', compactHorizontal: true, desktopColumns: 1 }, true);
    const list = fixture.nativeElement.querySelector('.smart-list--horizontal');
    expect(list).not.toBeNull();
    expect(list.querySelector('.smart-list__empty')).toBeNull();
    fixture.destroy();
  });

  it('preserves the bar for lists using the existing default indicator', () => {
    const fixture = render({ headerProgress: { enabled: true } }, true);
    expect(fixture.nativeElement.querySelector('.app-indicator--bar')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('.app-indicator--load-ring')).toBeNull();
    fixture.destroy();
  });

  it.each([true, false])('keeps loading visible independently of showEmptyState=%s', async showEmptyState => {
    const result = new Subject<PageResult<unknown>>();
    const fixture = TestBed.createComponent(SmartListComponent);
    const loadPage = vi.fn(() => result.asObservable());
    fixture.componentRef.setInput('config', {
      listLayout: 'card-grid', orientation: 'horizontal', compactHorizontal: true,
      headerProgress: { enabled: true }, showEmptyState
    });
    fixture.componentRef.setInput('loadPage', loadPage);
    fixture.detectChanges();
    expect(loadPage).toHaveBeenCalledTimes(1);
    expect(fixture.nativeElement.querySelector('.smart-list--horizontal')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('.app-indicator--bar.is-state-loading')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('.smart-list__empty')).toBeNull();

    result.next({ items: [], total: 0, nextCursor: null });
    await vi.waitFor(() => expect(fixture.componentInstance['initialLoading']).toBe(false));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.smart-list--horizontal')).not.toBeNull();
    const empty = fixture.nativeElement.querySelector('.smart-list__empty');
    if (showEmptyState) {
      expect(empty?.textContent).toContain('no.items');
    } else {
      expect(empty).toBeNull();
    }
    fixture.destroy();
  });

  it('keeps article loading on its CSS timer through a slow response', () => {
    const fixture = TestBed.createComponent(SmartListComponent);
    const component = fixture.componentInstance as any;
    fixture.componentRef.setInput('config', { headerProgress: { enabled: true } });
    fixture.componentRef.setInput('loadPage', () => new Subject<PageResult<unknown>>());
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.app-indicator__bar-loading.is-timed')).not.toBeNull();
    component.loadingOverdue = true;
    fixture.changeDetectorRef.markForCheck();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.app-indicator__bar-loading.is-timed')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('.is-state-loading-overdue,.is-state-error')).toBeNull();
    fixture.destroy();
  });

  it('removes the carousel load ring after rendering the cards, without leaving a progress bar', async ({ onTestFinished }) => {
    vi.useFakeTimers();
    onTestFinished(() => { vi.useRealTimers(); });
    const result = new Subject<PageResult<unknown>>();
    const fixture = TestBed.createComponent(SmartListComponent);
    fixture.componentRef.setInput('config', {
      listLayout: 'card-grid', orientation: 'horizontal', compactHorizontal: true,
      showEmptyState: false,
      headerProgress: { enabled: true, kind: 'load-ring', tone: 'bright' }
    });
    fixture.componentRef.setInput('loadPage', () => result.asObservable());
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.smart-list--horizontal')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('.smart-list__header-progress-shell--centered .app-indicator--load-ring')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('.app-indicator-host--tone-bright')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('.app-indicator__load-ring-progress.is-timed')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('app-indicator').style.getPropertyValue('--app-indicator-duration')).toBe('3000ms');
    expect(fixture.nativeElement.querySelector('.app-indicator--bar')).toBeNull();

    result.next({ items: [{ id: 'slide' }], total: 1, nextCursor: null });
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    expect(fixture.componentInstance.itemsSnapshot()).toHaveLength(1);
    expect(fixture.nativeElement.querySelector('.app-indicator--load-ring')).not.toBeNull();
    await vi.advanceTimersByTimeAsync(48);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.smart-list--horizontal')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('.smart-list__header-progress-shell')).toBeNull();
    expect(fixture.nativeElement.querySelector('.smart-list__empty')).toBeNull();
    fixture.destroy();
  });
  it.each([true, false])('retains sticky pagination controls outside-scroll=%s', outside => {
    const fixture = TestBed.createComponent(SmartListComponent);
    const component = fixture.componentInstance;
    const view = component as unknown as {
      canMovePagination(direction: number): boolean;
      onPaginationNext(event: Event): void;
    };
    component.config = {
      orientation: outside ? 'horizontal' : 'vertical',
      pagination: { mode: 'arrows', headerControls: true }
    };
    Object.assign(component, { initialLoading: false, currentViewMode: 'list', stickyLabel: 'Page' });
    vi.spyOn(view, 'canMovePagination').mockImplementation(direction => direction === 1);
    const next = vi.spyOn(view, 'onPaginationNext').mockImplementation(() => {});
    fixture.detectChanges();
    const header = fixture.nativeElement.querySelector('.smart-list__sticky') as HTMLElement;
    expect(header.textContent).toContain('Page');
    expect(header.querySelector<HTMLButtonElement>('[data-guide-field="pagination-prev"]')!.disabled).toBe(true);
    const nextButton = header.querySelector<HTMLButtonElement>('[data-guide-field="pagination-next"]')!;
    expect(nextButton.disabled).toBe(false);
    nextButton.click(); expect(next).toHaveBeenCalledOnce();
    expect(header.closest('.smart-list') !== null).toBe(!outside);
    fixture.destroy();
  });

});
