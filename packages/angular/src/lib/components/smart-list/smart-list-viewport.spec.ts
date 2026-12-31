import { Component, ViewChild, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { of, Subject } from 'rxjs';
import {
  AppMenuDispatcher, GUIDE_CONTEXT, SmartListComponent, UI_TRANSLATIONS,
  type PageResult, type SmartListConfig, type SmartListLoadPage
} from '@fssrepository/myscoutee-components';

const rows = ['A', 'B', 'C', 'D', 'E', 'F'].map((id, index) => ({ id, day: index < 3 ? 'Today' : 'Tomorrow' }));
type Row = typeof rows[number];

@Component({
  imports: [SmartListComponent],
  template: `
    <ng-template #row let-item let-mode="presentation" let-state="renderState" let-open="openMenu">
      <span [attr.data-mode]="mode" [attr.data-state]="state">{{ item.id }}</span>
      <button #trigger type="button" [attr.data-menu]="item.id" aria-label="Actions"
        (click)="open({id:item.id,kind:'select',triggerElement:trigger,panelMode:panelMode,items:[{id:'copy',label:'Copy'}]})"></button>
    </ng-template>
    <app-smart-list [config]="config" [presentation]="presentation()" [loadPage]="loader" [emptyError]="error()" [itemTemplate]="row"
      (stateChange)="state($event)" (viewportItemsChange)="visible($event)" />
  `
})
class CardRail {
  @ViewChild(SmartListComponent) list!: SmartListComponent<Row>;
  config: SmartListConfig<Row> = {};
  presentation = signal<'fullscreen' | 'list'>('list');
  error = signal<string | null>(null);
  panelMode: 'auto' | 'dock' = 'auto';
  loader: SmartListLoadPage<Row> | null = null;
  state = vi.fn();
  visible = vi.fn();
}

describe('SmartList scrolling, pagination and retained card views', () => {
  const guideOpen = signal(false);
  beforeEach(() => {
    guideOpen.set(false);
    TestBed.configureTestingModule({ providers: [
      { provide: GUIDE_CONTEXT, useValue: { popupOpen: guideOpen } },
      { provide: UI_TRANSLATIONS, useValue: { revision: () => 0, translate: (key: string) => key } }
    ] });
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    vi.useFakeTimers();
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  async function render(config: SmartListConfig<Row>, options: {
    fullscreen?: boolean; loader?: SmartListLoadPage<Row>; length?: number; docked?: boolean
  } = {}) {
    const fixture = TestBed.createComponent(CardRail);
    const root: HTMLElement = fixture.nativeElement;
    const host = fixture.componentInstance;
    const horizontal = config.orientation === 'horizontal';
    host.config = { trackBy: (_index, item) => item.id, ...config };
    host.presentation.set(options.fullscreen ? 'fullscreen' : 'list');
    host.panelMode = options.docked ? 'dock' : 'auto';
    host.loader = options.loader ?? null;
    fixture.detectChanges();
    const list = host.list;
    const port = list.scrollElement()!;
    const size = options.length ?? 600;
    // jsdom has no layout. Model a two-card viewport with 100px cards in the scrolling direction.
    Object.defineProperties(port, {
      clientWidth: { value: 200 }, clientHeight: { value: 200 },
      scrollWidth: { value: horizontal ? size : 200 }, scrollHeight: { configurable: true, value: horizontal ? 200 : size }
    });
    port.getBoundingClientRect = () => new DOMRect(0, 0, 200, 200);
    const scrollTo = vi.fn(({ left, top }: ScrollToOptions) => {
      if (left !== undefined) port.scrollLeft = left;
      if (top !== undefined) port.scrollTop = top;
    });
    Object.assign(port, { scrollTo });
    if (!host.loader) list.replaceVisibleItems(rows);
    const tick = async (ms = 0) => {
      await vi.advanceTimersByTimeAsync(ms);
      fixture.detectChanges();
    };
    await tick();
    port.querySelectorAll<HTMLElement>('[data-smart-list-index]').forEach((item, index) => {
      const left = horizontal ? index * 100 : 0;
      const top = horizontal ? 0 : index * 100;
      Object.defineProperties(item, { offsetLeft: { value: left }, offsetTop: { value: top }, offsetHeight: { value: 100 } });
      item.getBoundingClientRect = () => new DOMRect(left - port.scrollLeft, top - port.scrollTop, 100, 100);
    });
    const dispatch = (name: string) => port.dispatchEvent(new Event(name));
    const wheel = (deltaX: number, deltaY = 0, deltaMode = 0) => {
      const event = new WheelEvent('wheel', { deltaX, deltaY, deltaMode, cancelable: true });
      port.dispatchEvent(event);
      return event.defaultPrevented;
    };
    const button = (direction: 'next' | 'prev') => root.querySelector<HTMLButtonElement>('[data-guide-field=pagination-' + direction + ']')!;
    const active = () => root.querySelector<HTMLElement>('.smart-list__fullscreen-card--active')!;
    await tick(100);
    scrollTo.mockClear();
    return { fixture, root, port, scrollTo, tick, dispatch, wheel, button, host, list, active };
  }

  it('reports the selected card through the fullscreen indicator and gives offline state priority', async () => {
    const online = signal(true);
    const { list, root, tick } = await render({
      pagination: { mode: 'arrows' },
      headerProgress: { enabled: true, state: () => online() ? 'active' : 'inactive' }
    }, { fullscreen: true });
    await list.setCursorIndex(2);
    await tick();
    const indicator = () => root.querySelector<HTMLElement>('.app-indicator--bar')!;
    const position = list.cursorState().progress;
    expect(position).toBeGreaterThan(0);
    expect(list.indicatorBarConfig({}, 'cursor').position).toBe(position);
    expect(indicator().querySelector<HTMLElement>('.app-indicator__bar-fill')!.style.transform).toBe('scaleX(' + position + ')');
    online.set(false);
    await tick();
    expect(indicator().classList.contains('is-state-inactive')).toBe(true);
    expect(list.cursorItem()).toBe(rows[2]);
  });

  it('clears the failed-page indicator when a retry succeeds', async () => {
    const failed = new Subject<PageResult<Row>>();
    let retry = false;
    const { list, root, tick } = await render({ headerProgress: { enabled: true } }, {
      loader: () => retry ? of({ items: rows, total: rows.length }) : failed
    });
    failed.error(new Error('offline'));
    await tick(200);
    expect(root.querySelector('.app-indicator--bar.is-state-error')).not.toBeNull();
    retry = true;
    list.reload();
    await tick(200);
    expect(root.querySelector('.app-indicator--bar.is-state-error')).toBeNull();
    expect(list.itemsSnapshot()).toEqual(rows);
  });

  it('only takes horizontal wheel movement inside the available range and respects line and page units', async () => {
    const { port, list, wheel, dispatch, host, tick } = await render({ orientation: 'horizontal', snapMode: 'none' });
    expect(wheel(20, 50)).toBe(false);
    expect(wheel(-1)).toBe(false);
    expect(wheel(0.25)).toBe(false);
    expect(port.scrollLeft).toBe(0);
    expect(wheel(5, 0, WheelEvent.DOM_DELTA_LINE)).toBe(true);
    expect(port.scrollLeft).toBe(80);
    expect(wheel(1, 0, WheelEvent.DOM_DELTA_PAGE)).toBe(true);
    expect(port.scrollLeft).toBe(280);
    expect(list.cursorItem()).toBe(rows[2]);
    expect(list.indicatorBarConfig()).toMatchObject({ state: 'scrolling', position: 0.7 });
    expect(host.visible).toHaveBeenLastCalledWith(rows.slice(2, 5));
    const visibleUpdates = host.visible.mock.calls.length;
    dispatch('scroll');
    expect(host.visible).toHaveBeenCalledTimes(visibleUpdates);
    expect(wheel(170)).toBe(true);
    expect(wheel(12)).toBe(false);
    expect(port.scrollLeft).toBe(400);
    await tick(300);
    expect(host.visible).toHaveBeenLastCalledWith(rows.slice(4));
    expect(list.cursorState()).toMatchObject({ index: 4, item: rows[4] });
  });

  it('restores the original snap setting after a second touch and a cancelled gesture', async () => {
    const { port, dispatch, tick } = await render({
      orientation: 'horizontal', listLayout: 'card-grid', snapMode: 'proximity'
    });
    port.style.scrollSnapType = 'x proximity';
    port.scrollLeft = 120;
    dispatch('touchstart');
    dispatch('touchstart');
    expect(port.style.scrollSnapType).toBe('none');
    dispatch('touchcancel');
    await tick(200);
    expect(port.style.scrollSnapType).toBe('x proximity');
    expect(port.scrollLeft).toBe(120);
  });

  it('ignores a queued scroll if the owner switches a rail back to a vertical list', async () => {
    const { host, list, port, scrollTo, tick } = await render({ orientation: 'horizontal', compactHorizontal: true });
    await list.setCursorIndex(3);
    host.config = { ...host.config, orientation: 'vertical' };
    await tick();
    await tick(200);
    expect(port.classList.contains('smart-list--horizontal')).toBe(false);
    expect(scrollTo).not.toHaveBeenCalled();
    expect(list.cursorState().index).toBe(0);
  });

  it('ignores a delayed horizontal scroll end when the rail becomes a vertical feed', async () => {
    const { fixture, host, port, dispatch, tick, scrollTo } = await render({
      orientation: 'horizontal', compactHorizontal: true, snapMode: 'mandatory'
    });
    port.scrollLeft = 145;
    dispatch('scroll');
    host.config = { ...host.config, orientation: 'vertical' };
    fixture.changeDetectorRef.markForCheck();
    fixture.detectChanges();
    await tick(300);
    expect(port.classList).not.toContain('smart-list--horizontal');
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it.each(['horizontal', 'vertical'] as const)(
    'holds the cursor while a replacement %s viewport has no measured rows', async orientation => {
      const { list, port, host, dispatch, tick } = await render({
        orientation, pagination: { mode: 'arrows', retainFullscreen: true }
      });
      list.replaceVisibleItems([]);
      await tick();
      expect(port.querySelector('[data-smart-list-index]')).toBeNull();
      list.replaceVisibleItems(rows);
      await list.setCursorIndex(2);
      dispatch(orientation === 'horizontal' ? 'scroll' : 'scrollend');
      expect(list.cursorItem()).toBe(rows[2]);
      await tick();
      host.visible.mockClear();
      port.getBoundingClientRect = () => new DOMRect(0, 0, 200, 0);
      dispatch('scroll');
      expect(host.visible).not.toHaveBeenCalled();
    }
  );

  it('does not request another page while a long vertical feed is waiting for its rows to render', async () => {
    const { list, port, dispatch, tick } = await render({ preloadOffsetPx: 20 });
    const load = vi.fn(() => of({ items: rows.slice(3), total: rows.length, nextCursor: null }));
    list.replaceVisibleItems([]);
    await tick();
    list.loadPage = load;
    list.replaceVisibleItems(rows.slice(0, 3), { total: rows.length, nextCursor: 'more' });
    port.scrollTop = 50;
    dispatch('scroll');
    expect(load).not.toHaveBeenCalled();
    await tick();
    dispatch('scroll');
    await tick(100);
    expect(load).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ cursor: 'more' }), expect.anything());
    expect(list.itemsSnapshot()).toEqual(rows);
  });

  it('uses the configured page size if an adaptive rail has no usable measured column count', async () => {
    const { list, button, tick, scrollTo, port } = await render({
      orientation: 'horizontal', desktopColumns: () => Number.NaN, pageSize: 2, minColumnWidth: '10rem',
      pagination: { mode: 'arrows', step: 'page' }
    });
    expect(port.style.getPropertyValue('--smart-list-min-column-width')).toBe('10rem');
    button('next').click();
    await tick(200);
    expect(scrollTo).toHaveBeenLastCalledWith({ left: 200, behavior: 'smooth' });
    expect(list.cursorItem()).toBe(rows[2]);
    button('prev').click();
    await tick(200);
    expect(list.cursorItem()).toBe(rows[0]);
  });

  it('starts paging a short stack of tall cards when they occupy more than one viewport', async () => {
    const { port, list, dispatch, tick } = await render({ preloadOffsetPx: 24 });
    const load = vi.fn(() => of({ items: rows.slice(3), total: 6, nextCursor: null }));
    list.loadPage = load;
    list.replaceVisibleItems(rows.slice(0, 3), { total: 6, nextCursor: 'more' });
    await tick();
    port.scrollTop = 20;
    dispatch('scroll');
    expect(load).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ cursor: 'more' }), expect.anything());
    await tick(100);
    expect(list.itemsSnapshot()).toEqual(rows);
  });

  it.each(['horizontal', 'reverse'] as const)('does not drain more pages on a non-scrolling %s surface', async mode => {
    const { list, dispatch, tick } = await render(mode === 'horizontal' ? { orientation: 'horizontal' } : {
      listLayout: 'thread', listFlow: 'reverse', loadTriggerEdge: 'end'
    }, { length: 200 });
    const load = vi.fn(() => of({ items: rows.slice(2), total: 6 }));
    list.loadPage = load;
    list.replaceVisibleItems(rows.slice(0, 2), { total: 6, nextCursor: 'later' });
    await tick();
    dispatch('scroll');
    dispatch('scrollend');
    await tick(300);
    expect(list.visibleItemCount()).toBe(2);
    expect(load).not.toHaveBeenCalled();
  });

  it('leaves normal scrolling to the browser on a vertical list or a rail without overflow', async () => {
    const vertical = await render({});
    window.dispatchEvent(new Event('resize'));
    await vertical.tick(100);
    expect(vertical.scrollTo).not.toHaveBeenCalled();
    expect(vertical.wheel(27)).toBe(false);
    const horizontal = await render({ orientation: 'horizontal' }, { length: 200 });
    expect(horizontal.wheel(27)).toBe(false);
    expect(horizontal.list.indicatorBarConfig().position).toBe(0);
  });

  it('pages by configured columns, ignoring intermediate scroll events until the movement settles', async () => {
    const { host, port, button, dispatch, root, list, scrollTo, tick } = await render({
      orientation: 'horizontal', desktopColumns: 2, compactHorizontal: true,
      pagination: { mode: 'arrows', headerControls: true, step: 'page' }
    });
    expect(button('prev').disabled).toBe(true);
    button('next').click();
    await tick(50);
    expect(scrollTo).toHaveBeenCalledWith({ left: 200, behavior: 'smooth' });
    port.scrollLeft = 120;
    dispatch('scroll');
    expect(list.cursorItem()).toBe(rows[2]);
    port.scrollLeft = 200;
    dispatch('scroll');
    dispatch('scrollend');
    await tick(150);
    expect(Array.from(root.querySelectorAll('.smart-list__horizontal-dot')).findIndex(dot => dot.classList.contains('is-active'))).toBe(2);
    button('next').click();
    await tick(200);
    expect(button('next').disabled).toBe(true);
    expect(host.state).toHaveBeenLastCalledWith(expect.objectContaining({ cursorIndex: 4 }));
    button('prev').click();
    await tick(200);
    expect(list.cursorItem()).toBe(rows[2]);
    port.scrollLeft = 1;
    window.dispatchEvent(new Event('resize'));
    await tick(50);
    expect(scrollTo).toHaveBeenLastCalledWith({ left: 200, behavior: 'auto' });
  });

  it('synchronizes the cursor with the actual card if a swipe interrupts smooth paging', async () => {
    const { button, list, host, port, dispatch, tick } = await render({
      orientation: 'horizontal', compactHorizontal: true, desktopColumns: 2,
      pagination: { mode: 'arrows', step: 'page' }
    });
    button('next').click();
    await tick(50);
    expect(list.cursorItem()).toBe(rows[2]);
    dispatch('touchstart');
    port.scrollLeft = 100;
    dispatch('scroll');
    dispatch('touchend');
    await tick(90);
    expect(list.cursorItem()).toBe(rows[2]);
    await tick(40);
    expect(list.cursorItem()).toBe(rows[1]);
    expect(host.state).toHaveBeenLastCalledWith(expect.objectContaining({ cursorIndex: 1 }));
  });

  it('starts on the configured horizontal item without animating across earlier cards', async () => {
    const { port, list, host, dispatch, tick } = await render({
      orientation: 'horizontal', snapMode: 'mandatory', pagination: { mode: 'arrows', initialIndex: 2 }
    }, { loader: () => of({ items: rows, total: rows.length, nextCursor: null }) });
    expect(port.scrollLeft).toBe(200);
    expect(list.cursorItem()).toEqual(rows[2]);
    expect(host.state.mock.calls.filter(([s]) => s.items.length)[0][0].cursorIndex).toBe(2);
    port.scrollLeft = 100;
    dispatch('scroll');
    await tick(300);
    expect(list.cursorItem()).toEqual(rows[1]);
  });

  it('cancels the pending smooth scroll when a compact rail realigns after a resize', async () => {
    const { list, port, scrollTo, tick, dispatch } = await render({
      orientation: 'horizontal', compactHorizontal: true, pagination: { mode: 'arrows' }
    });
    await list.setCursorIndex(3);
    await tick(45);
    expect(scrollTo).toHaveBeenLastCalledWith({ left: 300, behavior: 'smooth' });
    window.dispatchEvent(new Event('resize'));
    await tick(45);
    expect(scrollTo).toHaveBeenLastCalledWith({ left: 300, behavior: 'auto' });
    port.scrollLeft = 200;
    dispatch('scroll');
    expect(list.cursorItem()).toBe(rows[2]);
    await tick(150);
    expect(list.cursorItem()).toBe(rows[2]);
  });

  it('does not take a stale horizontal position as the cursor after switching the layout during smooth scrolling', async () => {
    const { list, host, port, tick, dispatch, scrollTo } = await render({
      orientation: 'horizontal', pagination: { mode: 'arrows' }
    });
    const direction = signal<'horizontal' | 'vertical'>('horizontal');
    host.config.orientation = direction;
    await list.setCursorIndex(3);
    await tick(50);
    expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ left: 300, behavior: 'smooth' });
    port.scrollLeft = 100;
    dispatch('scroll');
    direction.set('vertical');
    await tick(250);
    expect(port.classList).not.toContain('smart-list--horizontal');
    expect(list.cursorItem()).toBe(rows[3]);
  });

  it('leaves a plain horizontal rail under user control across resizes', async () => {
    const { list, port, scrollTo, tick, dispatch } = await render({ orientation: 'horizontal' });
    port.scrollLeft = 125;
    dispatch('scroll');
    window.dispatchEvent(new Event('resize'));
    await tick(300);
    expect(scrollTo).not.toHaveBeenCalled();
    expect(port.scrollLeft).toBe(125);
    expect(list.cursorItem()).toBe(rows[1]);
  });

  it('respects a dynamically disabled autoplay, wraps after the last card and stops on a user gesture', async () => {
    let allowed = true;
    const { tick, list, dispatch, port } = await render({
      orientation: 'horizontal', pagination: { mode: 'arrows', autoplayMs: () => allowed ? 1000 : null }
    });
    await tick(1000);
    expect(list.cursorItem()).toBe(rows[1]);
    allowed = false;
    await tick(2000);
    expect(list.cursorItem()).toBe(rows[1]);
    allowed = true;
    await list.setCursorIndex(5);
    await tick(200);
    await tick(1000);
    expect(list.cursorItem()).toBe(rows[0]);
    port.style.scrollSnapType = 'x mandatory';
    dispatch('touchstart');
    expect(port.style.scrollSnapType).toBe('none');
    dispatch('touchend');
    expect(port.style.scrollSnapType).toBe('x mandatory');
    await tick(3000);
    expect(list.cursorItem()).toBe(rows[0]);
  });

  it.each(['start', 'end'] as const)('loads the cursor only at the configured horizontal %s edge', async edge => {
    const page = new Subject<PageResult<Row>>();
    const loader = vi.fn(() => page);
    const { port, dispatch, list, tick } = await render({
      orientation: 'horizontal', pageSize: 2, preloadOffsetPx: 20, loadTriggerEdge: edge
    }, { loader });
    page.next({ items: rows.slice(0, 4), total: 6, nextCursor: 'next-pair' });
    await tick(100);
    port.scrollLeft = edge === 'start' ? 350 : 30;
    dispatch('scroll');
    expect(loader).toHaveBeenCalledOnce();
    port.scrollLeft = edge === 'start' ? 10 : 390;
    dispatch('scroll');
    dispatch('scroll');
    dispatch('scrollend');
    expect(loader).toHaveBeenCalledTimes(2);
    expect(loader).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: 'next-pair' }), expect.anything());
    page.next({ items: rows.slice(4), total: 6, nextCursor: null });
    await tick();
    expect(list.itemsSnapshot()).toEqual(edge === 'start' ? [...rows.slice(4), ...rows.slice(0, 4)] : rows);
  });

  it('updates the sticky group for the first visible row and allows selected markers to be hidden', async () => {
    const show = vi.fn(({ groupIndex }: { groupIndex: number }) => groupIndex > 0);
    const { root, port, dispatch, host, tick } = await render({
      groupBy: item => item.day, showGroupMarker: show, groupMarkerClass: 'calendar-section'
    });
    const label = () => root.querySelector('.smart-list__sticky-label')?.textContent?.trim();
    expect(label()).toBe('Today');
    expect(root.querySelectorAll('.calendar-section')).toHaveLength(1);
    expect(root.querySelector('.calendar-section')?.textContent?.trim()).toBe('Tomorrow');
    Object.defineProperty(root.querySelector('.calendar-section')!, 'offsetTop', { value: 300 });
    Object.defineProperty(root.querySelector('.smart-list__sticky')!, 'offsetHeight', { value: 18 });
    port.scrollTop = 288;
    dispatch('scroll');
    await tick();
    expect(label()).toBe('Tomorrow');
    expect(host.visible).toHaveBeenLastCalledWith(rows.slice(2, 5));
    expect(show).toHaveBeenCalledWith(expect.objectContaining({ groupIndex: 1, totalGroups: 2, scrollable: true }));
    port.scrollTop = 0;
    dispatch('scroll');
    await tick();
    expect(label()).toBe('Today');
  });

  it('settles a card grid at the nearest padded row after a drag, leaving the trailing spacer reachable', async () => {
    const { port, scrollTo, dispatch, tick } = await render({
      listLayout: 'card-grid', snapMode: 'mandatory', desktopColumns: 1,
      footerSpacerHeight: '40px', showStickyHeader: false
    }, { length: 640 });
    port.style.scrollPaddingTop = '12px';
    dispatch('touchstart');
    port.scrollTop = 169;
    dispatch('scroll');
    await tick(300);
    expect(scrollTo).not.toHaveBeenCalled();
    dispatch('touchend');
    await tick(300);
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 188, behavior: 'smooth' });
    await tick(300);
    scrollTo.mockClear();
    port.scrollTop = 440;
    dispatch('scroll');
    await tick(300);
    expect(scrollTo).not.toHaveBeenCalled();
    expect(port.scrollTop).toBe(440);
  });

  it('waits for new user input before restoring snap after appending at the footer', async () => {
    const next = new Subject<PageResult<Row>>();
    const loader = vi.fn(() => next);
    const { port, tick, dispatch, list } = await render({
      listLayout: 'card-grid', desktopColumns: 1, snapMode: 'mandatory',
      preloadOffsetPx: 40, footerSpacerHeight: '40px', showStickyHeader: false
    }, { loader, length: 640 });
    next.next({ items: rows, nextCursor: 'more', total: 8 });
    await tick();
    const measure = () => port.querySelectorAll<HTMLElement>('[data-smart-list-index]').forEach((item, index) => {
      Object.defineProperty(item, 'offsetTop', { configurable: true, value: index * 100 });
    });
    measure();
    await tick(500);
    port.scrollTop = 0;
    dispatch('scroll');
    expect(loader).toHaveBeenCalledOnce();
    port.scrollTop = 440;
    dispatch('scroll');
    await tick();
    expect(loader).toHaveBeenCalledTimes(2);
    expect(port.classList.contains('smart-list--snap-none')).toBe(true);
    next.next({ items: [{ id: 'G', day: 'Tomorrow' }, { id: 'H', day: 'Tomorrow' }], total: 8, nextCursor: null });
    await tick();
    measure();
    Object.defineProperty(port, 'scrollHeight', { value: 840 });
    await tick(150);
    expect(list.visibleItemCount()).toBe(8);
    expect(port.scrollTop).toBe(440);
    expect(port.classList.contains('smart-list--snap-none')).toBe(true);
    port.scrollTop = 432;
    dispatch('scroll');
    await tick();
    expect(port.classList.contains('smart-list--snap-mandatory')).toBe(true);
  });

  it('cancels a pending snap for a fresh touch and leaves an already aligned card in place', async () => {
    const { port, dispatch, scrollTo, tick } = await render({
      listLayout: 'card-grid', desktopColumns: 1, snapMode: 'mandatory'
    });
    port.scrollTop = 137;
    dispatch('scroll');
    await tick(50);
    dispatch('touchstart');
    await tick(300);
    expect(scrollTo).not.toHaveBeenCalled();
    port.scrollTop = 199;
    dispatch('touchend');
    await tick(300);
    expect(port.scrollTop).toBe(199);
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('does not reposition a cleared grid while an earlier scroll is settling', async () => {
    const { port, list, dispatch, scrollTo, tick } = await render({
      listLayout: 'card-grid', desktopColumns: 1, snapMode: 'mandatory'
    });
    port.scrollTop = 173;
    dispatch('scroll');
    list.replaceVisibleItems([]);
    await tick();
    await tick(300);
    expect(port.querySelector('[data-smart-list-index]')).toBeNull();
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('hands off the first visible card to the retained stack and restores the list at the new cursor', async () => {
    const { host, port, dispatch, active, tick, root, list, scrollTo, button } = await render({
      pagination: { mode: 'arrows', retainFullscreen: true }
    });
    const overlay = root.querySelector('.smart-list__stage-overlay')!;
    expect(overlay.getAttribute('aria-hidden')).toBe('true');
    port.scrollTop = 200;
    dispatch('scroll');
    dispatch('scrollend');
    expect(list.cursorItem()).toBe(rows[2]);
    host.presentation.set('fullscreen');
    await tick(32);
    expect(overlay.hasAttribute('inert')).toBe(false);
    expect(active().textContent?.trim()).toBe('C');
    button('next').click();
    await tick(500);
    expect(scrollTo).not.toHaveBeenCalled();
    button('next').click();
    await tick(500);
    expect(active().textContent?.trim()).toBe('E');
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 400, behavior: 'instant' });
    scrollTo.mockClear();
    host.presentation.set('list');
    await tick(32);
    expect(list.presentation).toBe('list');
    expect(root.querySelector('.smart-list__stage-overlay')).toBe(overlay);
    expect(overlay.getAttribute('aria-hidden')).toBe('true');
    expect(list.scrollElement()).toBe(port);
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('finishes a fullscreen page turn only for the active page animation and falls back to a timer on return', async () => {
    const { list, active, button, tick, root } = await render({ pagination: { mode: 'arrows' } }, { fullscreen: true });
    const finish = (target: Element, animationName = 'smart-list-fullscreen-page-curl') =>
      target.dispatchEvent(Object.assign(new Event('animationend', { bubbles: true }), { animationName }));
    expect(button('prev').disabled).toBe(true);
    button('next').click();
    await tick();
    expect(list.isFullscreenPaginationAnimating()).toBe(true);
    expect(list.cursorItem()).toBe(rows[1]);
    expect(active().querySelector('[data-state=leaving]')?.textContent).toBe('A');
    expect(root.querySelector('.smart-list__fullscreen-card--slot-1 [data-state=active]')?.textContent).toBe('B');
    finish(active(), 'fade');
    finish(active().firstElementChild!);
    expect(list.isFullscreenPaginationAnimating()).toBe(true);
    finish(active());
    await tick();
    expect(list.isFullscreenPaginationAnimating()).toBe(false);
    expect(active().textContent?.trim()).toBe('B');
    button('prev').click();
    await tick();
    expect(active().classList.contains('smart-list__fullscreen-card--curling-backward')).toBe(true);
    await tick(500);
    expect(active().textContent?.trim()).toBe('A');
    expect(list.isFullscreenPaginationAnimating()).toBe(false);
  });

  it('waits for the next fullscreen card before turning and preloads its preview using the cursor', async () => {
    const pending = new Subject<PageResult<Row>>();
    const loader = vi.fn(() => pending);
    const { list, active, button, tick } = await render({ pagination: { mode: 'arrows' } }, { fullscreen: true, loader });
    pending.next({ items: [rows[0]], total: 3, nextCursor: 'second' });
    await tick(100);
    expect(loader).toHaveBeenCalledOnce();
    button('next').click();
    expect(loader).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: 'second' }), expect.anything());
    expect(list.cursorItem()).toBe(rows[0]);
    expect(list.isFullscreenPaginationAnimating()).toBe(false);
    pending.next({ items: [rows[1]], total: 3, nextCursor: 'third' });
    await tick();
    expect(loader).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: 'third' }), expect.anything());
    pending.next({ items: [rows[2]], total: 3, nextCursor: null });
    await tick(600);
    expect(active().textContent?.trim()).toBe('B');
    expect(list.itemsSnapshot()).toEqual(rows.slice(0, 3));
    expect(loader).toHaveBeenCalledTimes(3);
  });

  it.each([false, true])('preloads the next stack in the background on a turn, progress enabled=%s', async show => {
    const pending = new Subject<PageResult<Row>>();
    const loader = vi.fn(() => pending);
    const { button, list, active, tick } = await render({
      pagination: { mode: 'arrows' }, showBackgroundLoadingProgress: show
    }, { fullscreen: true, loader });
    pending.next({ items: rows.slice(0, 4), total: 6, nextCursor: 'tail' });
    await tick(200);
    expect(loader).toHaveBeenCalledOnce();
    button('next').click();
    await tick(500);
    expect(active().textContent?.trim()).toBe('B');
    expect(loader).toHaveBeenCalledTimes(2);
    expect(loader).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: 'tail' }), expect.anything());
    expect(list.isLoadingActive()).toBe(show);
    pending.next({ items: rows.slice(4), total: 6, nextCursor: null });
    await tick(200);
    expect(list.itemsSnapshot()).toEqual(rows);
    expect(list.cursorItem()).toBe(rows[1]);
    expect(list.isLoadingActive()).toBe(false);
  });

  it.each([false, true])('commits the chosen rating to its own card and only auto-advances in fullscreen (fullscreen=%s)', async fullscreen => {
    const save = vi.fn();
    const { root, list, tick, active } = await render({
      pagination: { mode: 'rating-stars', ratingBarValue: () => 2,
        ratingBarConfig: () => ({ label: 'Rate this card', scale: [1, 2, 3, 4, 5] }), onRatingSelect: save }
    }, { fullscreen });
    const action = vi.fn();
    list.menuItemSelect.subscribe(action);
    const outlet = root.querySelector<HTMLElement>('.smart-list__rating-outlet')!;
    outlet.getBoundingClientRect = () => new DOMRect(0, 0, 200, 39.5);
    const slider = outlet.querySelector<HTMLInputElement>('.rate__slider')!;
    expect(list.isPaginationMenuTarget(slider)).toBe(true);
    expect(list.isPaginationMenuTarget(root)).toBe(false);
    expect(list.paginationMenuHeightPx()).toBe(40);
    slider.value = '4';
    slider.dispatchEvent(new Event('input'));
    expect(save).not.toHaveBeenCalled();
    outlet.querySelector<HTMLButtonElement>('.rate__commit')!.click();
    expect(save).toHaveBeenCalledOnce();
    expect(save.mock.calls[0].slice(0, 2)).toEqual([rows[0], 4]);
    expect(action).not.toHaveBeenCalled();
    expect(list.cursorItem()).toBe(rows[0]);
    await tick(700);
    expect(list.cursorItem()).toBe(fullscreen ? rows[1] : rows[0]);
    if (fullscreen) expect(active().textContent?.trim()).toBe('B');
  });

  it('keeps a fullscreen read error separate from the empty stack and restores the selected card', async () => {
    const { host, root, list, tick, active } = await render({
      pagination: { mode: 'arrows', retainFullscreen: true }, emptyLabel: 'No profiles'
    }, { fullscreen: true });
    const overlay = root.querySelector('.smart-list__stage-overlay')!;
    list.replaceVisibleItems([]);
    host.error.set('Unable to fetch profiles');
    await tick();
    expect(overlay.querySelector('[role=alert] h4')?.textContent).toBe('Unable to fetch profiles');
    expect(overlay.querySelector('.smart-list__fullscreen-empty')).toBeNull();
    host.error.set(null);
    await tick();
    expect(overlay.querySelector('[role=alert]')).toBeNull();
    expect(overlay.querySelector('.smart-list__fullscreen-empty h4')?.textContent).toBe('No profiles');
    list.replaceVisibleItems([rows[1]]);
    await tick();
    expect(active().textContent?.trim()).toBe('B');
    expect(overlay.querySelector('.smart-list__fullscreen-empty')).toBeNull();
  });

  it('shows the default end-of-stack explanation after the last rating and restores a new card', async () => {
    const { root, list, tick, active } = await render({
      pagination: { mode: 'rating-stars', ratingBarConfig: item => item ? { label: 'Rate' } : null }
    }, { fullscreen: true });
    list.replaceVisibleItems([rows[0]]);
    await tick();
    root.querySelector<HTMLButtonElement>('.rate__commit')!.click();
    await tick(700);
    const empty = root.querySelector('.smart-list__fullscreen-empty')!;
    expect(empty.querySelector('h4')?.textContent).toBe('No cards available');
    expect(empty.querySelector('p')?.textContent).toContain('adjust the current filter');
    list.replaceVisibleItems([rows[1]]);
    await tick();
    expect(root.querySelector('.smart-list__fullscreen-empty')).toBeNull();
    expect(active().textContent?.trim()).toBe('B');
  });

  it('does not advance an empty rating stack when the last card disappears during a save', async () => {
    let finish!: () => void;
    const pending = new Promise<void>(resolve => { finish = resolve; });
    const save = vi.fn(() => pending);
    const { root, list, tick } = await render({
      pagination: { mode: 'rating-stars', ratingBarConfig: item => item ? { label: 'Rate' } : null,
        onRatingSelect: save }
    }, { fullscreen: true });
    list.replaceVisibleItems([rows[0]]);
    await tick();
    root.querySelector<HTMLButtonElement>('.rate__commit')!.click();
    expect(save).toHaveBeenCalledOnce();
    list.replaceVisibleItems([]);
    finish();
    await tick(200);
    expect(list.cursorState()).toMatchObject({ item: null, index: 0, total: 0 });
    expect(list.isFullscreenPaginationAnimating()).toBe(false);
    expect(root.querySelector('.smart-list__rating-outlet')).toBeNull();
  });

  it('shows the configured completion message after rating the final fullscreen card', async () => {
    const { root, list, tick } = await render({
      emptyLabel: 'All rated', emptyDescription: 'Every card has a score',
      pagination: { mode: 'rating-stars', ratingBarConfig: item => item ? { label: 'Rate' } : null }
    }, { fullscreen: true });
    list.replaceVisibleItems([rows[0]]);
    await tick();
    root.querySelector<HTMLButtonElement>('.rate__commit')!.click();
    await tick(700);
    expect(list.cursorItem()).toBeNull();
    expect(root.querySelector('.smart-list__fullscreen-empty')?.textContent).toContain('All rated');
    expect(root.querySelector('.smart-list__fullscreen-empty')?.textContent).toContain('Every card has a score');
    expect(list.paginationMenuHeightPx()).toBe(0);
  });

  it('waits for a stable menu id before exposing row actions for an unsaved card', async () => {
    const { port, list, tick } = await render({});
    list.replaceVisibleItems([{ id: ' ', day: 'Today' }]);
    await tick();
    const open = () => port.querySelector<HTMLButtonElement>('button[data-menu]')!.click();
    open();
    await tick();
    expect(list.menuOpen()).toBe(false);
    list.replaceVisibleItems([rows[0]]);
    await tick();
    open();
    await tick();
    expect(list.menuOpen()).toBe(true);
    list.closeMenu();
  });

  it('does not report a rating target or reserve space while the rating outlet is absent', async () => {
    let visible = false;
    const { root, list, tick } = await render({
      pagination: { mode: 'rating-stars', ratingBarValue: () => Number.NaN,
        ratingBarConfig: () => visible ? { label: 'Rate', scale: [1, 2, 3] } : null }
    }, { fullscreen: true });
    expect(root.querySelector('.smart-list__rating-outlet')).toBeNull();
    visible = true;
    expect(list.paginationMenuHeightPx()).toBe(0);
    expect(list.isPaginationMenuTarget(root)).toBe(false);
    list.replaceVisibleItems(rows);
    await tick();
    const slider = root.querySelector<HTMLInputElement>('.rate__slider')!;
    expect(list.isPaginationMenuTarget(slider)).toBe(true);
    expect(Number.isFinite(slider.valueAsNumber)).toBe(true);
  });

  it('leaves the card usable without reserving space when the host has no rating controls', async () => {
    const { list, active, root } = await render({ pagination: { mode: 'rating-stars' } }, { fullscreen: true });
    expect(active().textContent?.trim()).toBe('A');
    expect(root.querySelector('.smart-list__rating-outlet')).toBeNull();
    expect(list.paginationMenuHeightPx()).toBe(0);
    expect(list.isPaginationMenuTarget(active())).toBe(false);
  });

  it.each([undefined, { menu: 'bulk-actions' }])(
    'routes a list-wide dispatch through the scoped outlet without assuming a selected card (%j)', async context => {
      const menuItems = vi.fn(() => [{ id: 'export', label: 'Export visible cards' }]);
      const { fixture, list, root, port, tick } = await render({ menuItems });
      const selected = vi.fn();
      list.menuItemSelect.subscribe(selected);
      const dispatcher = fixture.debugElement.query(By.directive(SmartListComponent)).injector.get(AppMenuDispatcher);
      dispatcher.open({ id: 'bulk', kind: 'select', context, items: [{ id: 'export', label: 'Export' }] }, port);
      await tick();
      expect(list.isMenuOpen('bulk')).toBe(true);
      expect(menuItems).toHaveBeenCalledWith(expect.objectContaining({
        item: null, request: null, itemId: null, items: rows, menu: expect.objectContaining({ id: 'bulk' })
      }));
      const action = Array.from(root.querySelectorAll('button')).find(node => node.textContent?.includes('Export visible cards'));
      expect(action).toBeDefined();
      action!.click();
      await tick();
      expect(selected).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 'export' }));
      expect(list.menuOpen()).toBe(false);
    }
  );

  it('keeps the original menu context when the source row is removed before selection', async () => {
    const menuItems = vi.fn(() => [{ id: 'copy', label: 'Copy link' }]);
    const { port, list, tick } = await render({ menuItems });
    port.querySelector<HTMLButtonElement>('[data-menu=B]')!.click();
    await tick();
    expect(list.removeVisibleItemByIdentity('B')).toBe(true);
    await tick();
    expect(menuItems).toHaveBeenLastCalledWith(expect.objectContaining({
      item: rows[1], itemId: 'B', items: rows.filter(row => row.id !== 'B')
    }));
    list.closeMenu();
  });

  it('keeps a docked row in place if its menu closes before the rating bar is measured', async () => {
    const { port, list, tick, root } = await render({
      pagination: { mode: 'rating-stars', ratingBarConfig: () => ({ label: 'Rate' }) }
    }, { docked: true });
    const dock = root.querySelector<HTMLElement>('.smart-list__rating-outlet')!;
    dock.getBoundingClientRect = () => new DOMRect(0, 0, 0, 0);
    port.querySelector<HTMLButtonElement>('[data-menu=B]')!.click();
    list.closeMenu();
    await tick(100);
    expect(list.menuOpen()).toBe(false);
    expect(port.scrollTop).toBe(0);
  });

  it('uses the latest row for an open menu, emitting the selected action with its original request', async () => {
    const { list, port, tick, root } = await render({
      menuItems: ({ item }) => [{ id: 'save', label: 'Save for ' + item?.day }]
    });
    const selected = vi.fn();
    list.menuItemSelect.subscribe(selected);
    const trigger = port.querySelector<HTMLButtonElement>('[data-menu=A]')!;
    trigger.click();
    await tick();
    expect(list.isMenuOpen('smart-list-item:A')).toBe(true);
    expect(root.textContent).toContain('Save for Today');
    expect(list.patchVisibleItem(item => item.id === 'A', { day: 'Friday' })).toBe(true);
    await tick();
    const save = Array.from(root.querySelectorAll('button')).find(control => control.textContent?.includes('Save for Friday'));
    expect(save).toBeDefined();
    save!.click();
    await tick();
    expect(selected).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      id: 'save', context: expect.objectContaining({ menu: 'smart-list-item', itemId: 'A', request: expect.objectContaining({ triggerElement: trigger }) })
    }));
    expect(list.menuOpen()).toBe(false);
  });

  it('uses supplied actions without a resolver and only closes the matching row menu', async () => {
    const { list, port, root, tick } = await render({});
    const trigger = (id: string) => port.querySelector<HTMLButtonElement>('[data-menu=' + id + ']')!.click();
    trigger('A');
    await tick();
    expect(root.textContent).toContain('Copy');
    expect(list.menuOpen()).toBe(true);
    list.closeMenu('smart-list-item:B');
    expect(list.isMenuOpen('smart-list-item:A')).toBe(true);
    trigger('B');
    expect(list.isMenuOpen('smart-list-item:B')).toBe(true);
    list.closeMenu();
    expect(list.menuOpen()).toBe(false);
  });

  it('lets a mobile stepper turn one card at a time and delays snap reactivation after a guide closes', async () => {
    vi.stubGlobal('innerWidth', 390);
    const { port, dispatch, button, tick, list, scrollTo } = await render({
      orientation: 'horizontal', mobileStepper: true, desktopColumns: 3, mobileColumns: 1,
      pagination: { mode: 'arrows', step: 'page' }
    });
    expect(port.classList.contains('smart-list--snap-mandatory')).toBe(true);
    button('next').click();
    await tick(200);
    expect(list.cursorItem()).toBe(rows[1]);
    port.style.scrollSnapType = 'x mandatory';
    dispatch('touchstart');
    expect(port.style.scrollSnapType).toBe('x mandatory');
    port.scrollLeft = 200;
    dispatch('scroll');
    dispatch('touchend');
    dispatch('scrollend');
    await tick(300);
    expect(list.cursorItem()).toBe(rows[2]);
    guideOpen.set(true);
    await tick();
    expect(port.classList.contains('smart-list--snap-none')).toBe(true);
    guideOpen.set(false);
    await tick();
    expect(port.classList.contains('smart-list--snap-none')).toBe(true);
    dispatch('scroll');
    await tick();
    expect(port.classList.contains('smart-list--snap-mandatory')).toBe(true);
    window.dispatchEvent(new Event('resize'));
    await tick(100);
    expect(scrollTo).toHaveBeenLastCalledWith({ left: 200, behavior: 'auto' });
  });

  it('settles a compact mobile rail on the nearest horizontal card when native scroll end is missing', async () => {
    vi.stubGlobal('innerWidth', 390);
    const { port, dispatch, tick, scrollTo } = await render({
      orientation: 'horizontal', compactHorizontal: true, snapMode: 'proximity', listLayout: 'card-grid'
    });
    port.scrollLeft = 163;
    dispatch('scroll');
    await tick(150);
    expect(port.classList.contains('smart-list--snap-none')).toBe(true);
    expect(scrollTo).not.toHaveBeenCalled();
    await tick(150);
    expect(scrollTo).toHaveBeenLastCalledWith({ left: 200, behavior: 'smooth' });
    expect(port.classList.contains('smart-list--snap-proximity')).toBe(true);
  });

  it('keeps the indicator active when a completed hosted request immediately starts the next one', async () => {
    const { list, tick } = await render({});
    let secondRequest = false;
    list.stateChange.subscribe(({ loadingProgress }) => {
      if (!secondRequest && loadingProgress === 1) {
        secondRequest = true;
        list.beginHostedLoading();
      }
    });
    list.beginHostedLoading();
    await tick(200);
    list.endHostedLoading();
    await tick();
    await tick(48);
    expect(secondRequest).toBe(true);
    // The first completion would normally dismiss the indicator while the second owner is busy.
    await tick(200);
    expect(list.indicatorBarConfig().state).toBe('loading');
    list.endHostedLoading();
    await tick();
    await tick(48);
    expect(list.indicatorBarConfig()).toMatchObject({ state: 'loading', position: 1 });
    await tick(200);
    expect(list.indicatorBarConfig()).toMatchObject({ state: 'scrolling', position: 0 });
  });

  it('hides a nested hosted load only after both owners finish, and can clear an interrupted load', async () => {
    const { list, tick } = await render({});
    list.beginHostedLoading();
    list.beginHostedLoading();
    list.endHostedLoading();
    expect(list.isLoadingActive()).toBe(true);
    expect(list.indicatorBarConfig({ tone: 'bright' })).toMatchObject({ state: 'loading', tone: 'bright' });
    await tick(160);
    list.endHostedLoading();
    expect(list.isLoadingActive()).toBe(true);
    await tick();
    await tick(150);
    expect(list.isLoadingActive()).toBe(false);
    list.beginHostedLoading();
    list.clearHostedLoading();
    list.endHostedLoading();
    expect(list.indicatorBarConfig()).toMatchObject({ state: 'scrolling', position: 0 });
  });

  it('reveals a menu row above the docked rating bar without shifting an already visible row', async () => {
    const { port, list, root, tick } = await render({
      pagination: { mode: 'rating-stars', ratingBarConfig: () => ({ label: 'Rate' }) }
    }, { docked: true });
    const dock = root.querySelector<HTMLElement>('.smart-list__rating-outlet')!;
    dock.getBoundingClientRect = () => new DOMRect(0, 160, 200, 40);
    port.querySelector<HTMLButtonElement>('[data-menu=A]')!.click();
    await tick(100);
    expect(list.menuOpen()).toBe(true);
    expect(port.scrollTop).toBe(0);
    expect(port.querySelector<HTMLElement>('.smart-list__footer-spacer')?.style.height).toBe('40px');
    list.closeMenu();
    port.querySelector<HTMLButtonElement>('[data-menu=B]')!.click();
    await tick(100);
    expect(port.scrollTop).toBe(48);
    expect(list.indicatorBarConfig().position).toBeCloseTo(48 / 400);
  });

  it('adds dock height to the configured footer and reveals a covered control without animation frames', async () => {
    const { port, root, tick } = await render({
      footerSpacerHeight: '12px', pagination: { mode: 'rating-stars', ratingBarConfig: () => ({ label: 'Rate' }) }
    }, { docked: true });
    const dock = root.querySelector<HTMLElement>('.smart-list__rating-outlet')!;
    dock.getBoundingClientRect = () => new DOMRect(0, 160, 200, 40);
    vi.stubGlobal('requestAnimationFrame', undefined);
    try {
      port.querySelector<HTMLButtonElement>('[data-menu=B]')!.click();
      await tick(100);
      expect(port.scrollTop).toBe(48);
      const expected = document.createElement('div').style;
      expected.height = 'calc(12px + 40px)';
      expect(port.querySelector<HTMLElement>('.smart-list__footer-spacer')?.style.height).toBe(expected.height);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('does not scroll to a row removed before its docked menu can be measured', async () => {
    const { port, list, root, tick } = await render({
      pagination: { mode: 'rating-stars', ratingBarConfig: () => ({ label: 'Rate' }) }
    }, { docked: true });
    const dock = root.querySelector<HTMLElement>('.smart-list__rating-outlet')!;
    dock.getBoundingClientRect = () => new DOMRect(0, 160, 200, 40);
    port.querySelector<HTMLButtonElement>('[data-menu=B]')!.click();
    expect(list.removeVisibleItemByIdentity('B')).toBe(true);
    await tick(100);
    expect(port.querySelector('[data-menu=B]')).toBeNull();
    expect(port.scrollTop).toBe(0);
  });

  it('alternates built-in detail cards across group boundaries without a custom renderer', () => {
    const fixture = TestBed.createComponent(SmartListComponent<Row>);
    const config: SmartListConfig<Row> = {
      groupBy: row => row.day, detailCard: {
        imagePosition: 'alternate', data: row => ({ title: row.id, contentHtml: '<strong>' + row.day + '</strong>' })
      }
    };
    fixture.componentRef.setInput('config', config);
    fixture.detectChanges();
    fixture.componentInstance.replaceVisibleItems(rows);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const cards = Array.from(root.querySelectorAll('.ui-detail-card'));
    expect(cards.map(card => card.querySelector('h2')?.textContent)).toEqual(rows.map(row => row.id));
    expect(cards.map(card => card.querySelector('strong')?.textContent)).toEqual(rows.map(row => row.day));
    expect(cards.map(card => card.classList.contains('ui-detail-card--reverse'))).toEqual([false, true, false, true, false, true]);
  });

  it('cancels the old page animation when a retained fullscreen rail collapses', async () => {
    const {host, list, tick, button, root} = await render({
      pagination: {mode: 'arrows', retainFullscreen: true}
    }, {fullscreen: true});
    button('next').click();
    await tick();
    expect(list.isFullscreenPaginationAnimating()).toBe(true);
    expect(list.cursorItem()).toBe(rows[1]);
    host.presentation.set('list');
    await tick();
    expect(list.isFullscreenPaginationAnimating()).toBe(false);
    await tick(700);
    expect(list.cursorItem()).toBe(rows[1]);
    expect(root.querySelector('.smart-list__stage-overlay')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('keeps the previous and next limits while a fullscreen animation is running', async () => {
    const {list, tick, button} = await render({pagination: {mode:'arrows'}}, {fullscreen:true});
    expect(await list['advanceHostedFullscreenPagination'](-1)).toBe(false);
    button('next').click();
    await tick();
    expect(await list['advanceHostedFullscreenPagination'](1)).toBe(false);
    expect(await list['advanceHostedFullscreenPagination'](-1)).toBe(false);
    expect(list.cursorItem()).toBe(rows[1]);
    await tick(500);
    expect(list.isFullscreenPaginationAnimating()).toBe(false);
    expect(list.cursorItem()).toBe(rows[1]);
  });

  it('does not turn a closed fullscreen stack when a pending arrow request completes', async () => {
    const pending = new Subject<PageResult<Row>>();
    const loader = vi.fn(() => pending);
    const { host, list, tick, button } = await render({
      pagination: { mode: 'arrows', retainFullscreen: true }
    }, { fullscreen: true, loader });
    pending.next({ items: [rows[0]], total: 3, nextCursor: 'tail' });
    await tick(100);
    button('next').click();
    expect(loader).toHaveBeenCalledTimes(2);
    expect(list.cursorItem()).toBe(rows[0]);
    host.presentation.set('list');
    await tick();
    pending.next({ items: rows.slice(1, 3), total: 3, nextCursor: null });
    await tick(50);
    expect(list.itemsSnapshot()).toEqual(rows.slice(0, 3));
    expect(list.cursorItem()).toBe(rows[0]);
    expect(list.isFullscreenPaginationAnimating()).toBe(false);
  });

  it.each(['saving', 'delay'])('does not turn a card if the user leaves fullscreen during the rating %s', async stage => {
    let finish!: () => void;
    const pending = new Promise<void>(resolve => { finish = resolve; });
    const save = vi.fn(() => pending);
    const {host, list, tick, root} = await render({
      pagination: { mode: 'rating-stars', retainFullscreen: true,
        ratingBarConfig: () => ({label: 'Rate card'}), onRatingSelect: save }
    }, {fullscreen:true});
    root.querySelector<HTMLButtonElement>('.rate__commit')!.click();
    expect(save).toHaveBeenCalledOnce();
    if (stage === 'delay') {
      finish();
      await tick(50);
    }
    host.presentation.set('list');
    await tick();
    finish();
    await tick(700);
    expect(list.cursorItem()).toBe(rows[0]);
    expect(list.isFullscreenPaginationAnimating()).toBe(false);
  });

  it('keeps two quick rating submissions on one card from skipping the following card', async () => {
    const save = vi.fn();
    const {root, list, tick} = await render({
      pagination: {mode:'rating-stars', ratingBarConfig: () => ({label: 'Rate'}), onRatingSelect:save}
    }, {fullscreen:true});
    const commit = root.querySelector<HTMLButtonElement>('.rate__commit')!;
    commit.click();
    commit.click();
    await tick(700);
    expect(save.mock.calls.map(args => args[0])).toEqual([rows[0], rows[0]]);
    expect(list.cursorItem()).toBe(rows[1]);
    expect(list.isFullscreenPaginationAnimating()).toBe(false);
  });

  it('retains the active card when the requested page turns out to be empty', async () => {
    const pending = new Subject<PageResult<Row>>();
    const loader = vi.fn(() => pending);
    const {list, tick, button, active} = await render({
      pagination: {mode:'arrows'}
    }, {fullscreen:true, loader});
    pending.next({items:[rows[0]], total:3, nextCursor:'next'});
    await tick(50);
    button('next').click();
    await tick();
    pending.next({items:[], total:1, nextCursor:null});
    await tick(600);
    expect(list.cursorItem()).toBe(rows[0]);
    expect(active().textContent?.trim()).toBe('A');
    expect(list.isFullscreenPaginationAnimating()).toBe(false);
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it('waits for the existing fullscreen preload without issuing a second read', async () => {
    const pending = new Subject<PageResult<Row>>();
    const loader = vi.fn(() => pending);
    const {list, tick} = await render({pagination: {mode:'arrows'}}, {fullscreen:true, loader});
    pending.next({items:[rows[0]], total:2, nextCursor:'next'});
    await tick();
    const preloading = list.preloadNextListPage();
    const advance = list['advanceHostedFullscreenPagination'](1);
    await tick(100);
    expect(loader).toHaveBeenCalledTimes(2);
    pending.next({items:[rows[1]], total:2, nextCursor:null});
    await tick(600);
    expect(await preloading).toBe(true);
    expect(await advance).toBe(true);
    expect(list.cursorItem()).toBe(rows[1]);
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it('times out a pending turn without discarding a later page or skipping its first card', async () => {
    const pending = new Subject<PageResult<Row>>();
    const loader = vi.fn(() => pending);
    const {list, tick} = await render({pagination: {mode:'arrows'}}, {fullscreen:true, loader});
    pending.next({items:[rows[0]], total:2, nextCursor:'next'});
    await tick();
    const preloading = list.preloadNextListPage();
    const advance = list['advanceHostedFullscreenPagination'](1);
    await tick(5200);
    expect(await advance).toBe(false);
    pending.next({items:[rows[1]], total:2, nextCursor:null});
    await tick(500);
    expect(await preloading).toBe(true);
    expect(list.itemsSnapshot()).toEqual(rows.slice(0, 2));
    expect(list.cursorItem()).toBe(rows[0]);
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it('allows returning to a cached card while the requested fullscreen cursor is still loading', async () => {
    const pending = new Subject<PageResult<Row>>();
    const loader = vi.fn(() => pending);
    const { list, tick, active, button } = await render({ pagination: { mode: 'arrows' } }, { fullscreen: true, loader });
    pending.next({ items: rows.slice(0, 2), total: 4, nextCursor: 'tail' });
    await tick(100);
    const move = list.setCursorIndex(2);
    await tick();
    expect(list.cursorItem()).toBeNull();
    expect(active().textContent?.trim()).toBe('B');
    button('prev').click();
    await tick();
    expect(list.cursorItem()).toBe(rows[1]);
    expect(list.isFullscreenPaginationAnimating()).toBe(false);
    pending.next({ items: rows.slice(2, 4), total: 4, nextCursor: null });
    await tick(200);
    expect(await move).toBe(false);
    expect(list.cursorItem()).toBe(rows[1]);
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it('keeps the previous and next choices available without fetching a distant fullscreen page', async () => {
    const loader = vi.fn(() => of({ items: rows, nextCursor: 'more', total: 9 }));
    const { list, tick, active, button } = await render({ pagination: { mode: 'arrows' } }, { fullscreen: true, loader });
    expect(await list.setCursorIndex(0)).toBe(true);
    button('next').click();
    await tick(600);
    expect(active().textContent?.trim()).toBe('B');
    expect(button('prev').disabled).toBe(false);
    expect(button('next').disabled).toBe(false);
    expect(loader).toHaveBeenCalledOnce();
  });

  it('ignores a queued horizontal cursor scroll after the selected row is removed', async () => {
    const { list, port, scrollTo, tick } = await render({ orientation: 'horizontal', compactHorizontal: true });
    await list.setCursorIndex(5);
    expect(list.removeVisibleItemByIdentity('F')).toBe(true);
    await tick();
    await tick(200);
    expect(list.cursorItem()).toBe(rows[4]);
    expect(port.scrollLeft).toBe(0);
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('honors horizontal padding and realigns a compact rail on timer-only hosts', async () => {
    const { list, port, scrollTo, tick } = await render({ orientation: 'horizontal', compactHorizontal: true });
    port.style.scrollPaddingLeft = '16px';
    vi.stubGlobal('requestAnimationFrame', undefined);
    try {
      await list.setCursorIndex(2);
      await tick(40);
      expect(scrollTo).toHaveBeenLastCalledWith({ left: 184, behavior: 'smooth' });
      window.dispatchEvent(new Event('resize'));
      await tick(40);
      expect(scrollTo).toHaveBeenLastCalledWith({ left: 184, behavior: 'auto' });
      expect(list.cursorItem()).toBe(rows[2]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('fetches the next fullscreen preview when a programmatic cursor approaches the end', async () => {
    const pending = new Subject<PageResult<Row>>();
    const loader = vi.fn(() => pending);
    const {list, tick} = await render({pagination: {mode:'arrows'}}, {fullscreen:true, loader});
    pending.next({items:rows.slice(0, 4), total:6, nextCursor:'last'});
    await tick();
    expect(await list.setCursorIndex(3)).toBe(true);
    expect(loader).toHaveBeenCalledTimes(2);
    pending.next({items:rows.slice(4), total:6, nextCursor:null});
    await tick();
    expect(list.cursorItem()).toBe(rows[3]);
    expect(list.itemsSnapshot()).toEqual(rows);
  });

  it.each([false, true])('restores scroll behavior after the initial grid snap, user movement %s', async moved => {
    const {list, port, tick, scrollTo} = await render({
      listLayout:'card-grid', snapMode:'mandatory', desktopColumns:1, showStickyHeader:false
    });
    port.style.scrollBehavior = 'smooth';
    port.scrollTop = 0;
    list['scheduleInitialListSnap']();
    await tick(32);
    expect(port.scrollTop).toBe(28);
    expect(port.style.scrollBehavior).toBe('auto');
    if (moved) port.scrollTop = 85;
    await tick(80);
    expect(port.style.scrollBehavior).toBe('smooth');
    if (moved) {
      expect(port.scrollTop).toBe(85);
      expect(scrollTo).not.toHaveBeenCalled();
    } else {
      expect(scrollTo).toHaveBeenCalledWith({top:0, behavior:'smooth'});
    }
  });
  it('leaves the dock in place when the virtualized row has no rendered shell', async () => {
    const { port, root, tick } = await render({
      pagination: { mode: 'rating-stars', ratingBarConfig: () => ({ label: 'Rate' }) }
    }, { docked: true });
    const dock = root.querySelector<HTMLElement>('.smart-list__rating-outlet')!;
    dock.getBoundingClientRect = () => new DOMRect(0, 160, 200, 40);
    const button = port.querySelector<HTMLButtonElement>('[data-menu=B]')!;
    button.click();
    button.closest('.smart-list__item-shell')!.removeAttribute('data-smart-list-index');
    await tick(100);
    expect(port.scrollTop).toBe(0);
  });

  it('does not take over a nested scroller or schedule a parent snap for it', async () => {
    const { port, tick, scrollTo } = await render({ orientation: 'horizontal', snapMode: 'mandatory' });
    const nested = port.querySelector('.smart-list__item-shell')!;
    nested.dispatchEvent(new Event('scroll', { bubbles: true }));
    await tick(500);
    expect(scrollTo).not.toHaveBeenCalled();
    expect(port.scrollLeft).toBe(0);
  });

  it('restores snap behavior through the timer fallback without animation frames', async () => {
    const { list, port, tick, scrollTo } = await render({
      listLayout: 'card-grid', snapMode: 'mandatory', desktopColumns: 1, showStickyHeader: false
    });
    port.style.scrollBehavior = 'smooth';
    vi.stubGlobal('requestAnimationFrame', undefined);
    list['scheduleInitialListSnap']();
    await tick(100);
    expect(port.style.scrollBehavior).toBe('smooth');
    expect(scrollTo).toHaveBeenCalledWith({top: 0, behavior: 'smooth'});
  });
  it('accepts a grouped dataset before the scroll surface is mounted', () => {
    const fixture = TestBed.createComponent(SmartListComponent<Row>);
    const list = fixture.componentInstance;
    const state = vi.fn();
    list.stateChange.subscribe(state);
    list.config = { groupBy: row => row.day, showStickyHeader: true };
    expect(list.scrollElement()).toBeNull();
    list.replaceVisibleItems(rows);
    expect(state).toHaveBeenLastCalledWith(expect.objectContaining({
      stickyLabel: 'Today', progress: 0, scrollable: false, items: rows
    }));
  });
  it('keeps the requested cursor when the rendered cards disappear before a smooth scroll settles', async () => {
    const { list, port, tick, scrollTo } = await render({
      orientation: 'horizontal', pagination: { mode: 'arrows' }
    });
    await list.setCursorIndex(3);
    await tick(50);
    expect(scrollTo).toHaveBeenLastCalledWith({ left: 300, behavior: 'smooth' });
    port.querySelectorAll('[data-smart-list-index]').forEach(item => item.removeAttribute('data-smart-list-index'));
    await tick(140);
    expect(list.cursorItem()).toBe(rows[3]);
  });

  it('leaves a one-card rail idle when the owner removes the other cards during autoplay', async () => {
    const { list, tick, scrollTo } = await render({
      orientation: 'horizontal', pagination: { mode: 'arrows', autoplayMs: 1000 }
    });
    const first = list.cursorItem();
    const next = vi.spyOn(list, 'setCursorIndex');
    list.replaceVisibleItems(rows.slice(0, 1));
    // A tick with no other destination must not restart paging at index 0.
    list['advancePaginationAutoplay']();
    await tick(2200);
    expect(next).not.toHaveBeenCalled();
    expect(list.cursorItem()).toBe(first);
    expect(scrollTo).not.toHaveBeenCalled();
  });

});
