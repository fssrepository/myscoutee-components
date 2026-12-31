import { Component, Input, ViewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import {
  GUIDE_CONTEXT, SmartListComponent, UI_TRANSLATIONS,
  type ListQuery, type PageResult, type SmartListConfig
} from '@fssrepository/myscoutee-components';

interface Message { id: string }
const messages = Array.from({ length: 10 }, (_, index) => ({ id: 'm' + index }));

@Component({
  imports: [SmartListComponent],
  template: `
    <ng-template #message let-row><article>{{ row.id }}</article></ng-template>
    <app-smart-list [config]="config" [itemTemplate]="message" [loadPage]="load" (stateChange)="state($event)" />
  `
})
class Conversation {
  @ViewChild(SmartListComponent) list!: SmartListComponent<Message>;
  @Input() config: SmartListConfig<Message> = {};
  result = new Subject<PageResult<Message>>();
  load = vi.fn((_query: ListQuery) => this.result);
  state = vi.fn();
}

describe('SmartList message history', () => {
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
    vi.unstubAllGlobals();
  });

  function thread(config: SmartListConfig<Message> = {}) {
    const fixture = TestBed.createComponent(Conversation);
    const host = fixture.componentInstance;
    host.config = {
      listLayout: 'thread', trackBy: (_index, message) => message.id, loadTriggerEdge: 'start',
      preloadOffsetPx: 32, pageSize: 2, initialPageSize: 6, mobilePageSizeCap: null, ...config
    };
    fixture.detectChanges();
    const { list, state, load, result } = host;
    const port = list.scrollElement()!;
    const items = () => Array.from(port.querySelectorAll<HTMLElement>('[data-smart-list-index]'));
    const spacer = () => port.querySelector<HTMLElement>('.smart-list__prepend-restore-spacer');
    // Keep browser layout and its scroll bounds deterministic as Angular inserts more messages.
    const inset = () => parseFloat(spacer()?.style.height || '0');
    const reversed = () => port.classList.contains('smart-list--flow-reverse');
    let position = 0;
    Object.defineProperties(port, {
      clientHeight: { value: 200 },
      scrollHeight: { get: () => items().length * 100 + inset() },
      scrollTop: { get: () => position, set: (value: number) => {
        const extent = Math.max(0, port.scrollHeight - port.clientHeight);
        position = reversed()
          ? Math.max(-extent, Math.min(0, value)) : Math.min(extent, Math.max(0, value));
      } }
    });
    port.getBoundingClientRect = () => new DOMRect(0, 0, 300, 200);
    const tick = async (ms = 0) => {
      await vi.advanceTimersByTimeAsync(ms);
      fixture.detectChanges();
    };
    const scroll = (value: number) => {
      port.scrollTop = value;
      port.dispatchEvent(new Event('scroll'));
    };
    const renderPage = async (page: Message[], nextCursor: string | null, total = 10) => {
      result.next({ items: page, nextCursor, total });
      await tick();
      for (const [index, node] of items().entries()) {
        const offset = reversed() ? 100 - index * 100 : index * 100;
        Object.defineProperty(node, 'offsetTop', { value: offset, configurable: true });
        node.getBoundingClientRect = () => new DOMRect(0, offset - port.scrollTop, 300, 100);
      }
    };
    const showWeek = async () => {
      fixture.componentRef.setInput('config', {
        defaultView: 'week',
        calendar: { initialAnchor: new Date(2026, 9, 12), anchorRadius: 0, resolveDateRange: () => null }
      });
      fixture.detectChanges();
      await tick();
      return list.scrollElement()!;
    };
    return { list, state, load, port, items, spacer, tick, scroll, renderPage, showWeek };
  }

  it('starts at the latest message and preserves the same visible anchor when older messages are inserted', async () => {
    const { port, renderPage, scroll, load, items, list, tick } = thread();
    expect(load).toHaveBeenCalledWith(expect.objectContaining({ pageSize: 6, page: 0 }), expect.anything());
    await renderPage(messages.slice(4), 'earlier');
    await tick(120);
    expect(port.scrollTop).toBe(400);
    scroll(350);
    scroll(45);
    expect(load).toHaveBeenCalledOnce();
    const anchor = items()[0];
    scroll(20);
    const before = anchor.getBoundingClientRect().top;
    expect(load).toHaveBeenLastCalledWith(expect.objectContaining({ pageSize: 2, cursor: 'earlier' }), expect.anything());
    scroll(16);
    expect(load).toHaveBeenCalledTimes(2);
    await renderPage(messages.slice(2, 4), 'oldest');
    await tick(100);
    expect(list.itemsSnapshot()).toEqual(messages.slice(2));
    expect(items()[2]).toBe(anchor);
    expect(anchor.getBoundingClientRect().top).toBe(before);
    expect(anchor.hasAttribute('id')).toBe(false);
    scroll(12);
    expect(load).toHaveBeenCalledTimes(2);
    scroll(205);
    scroll(0);
    expect(load).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: 'oldest' }), expect.anything());
    await renderPage(messages.slice(0, 2), null);
    await tick(100);
    expect(list.itemsSnapshot()).toEqual(messages);
    expect(port.scrollTop).toBe(200);
  });

  it('keeps the previous message at the same offset after a temporary sticky-header spacer collapses', async () => {
    const { port, renderPage, scroll, items, spacer, tick } = thread();
    const header = port.querySelector<HTMLElement>('.smart-list__sticky')!;
    Object.defineProperty(header, 'offsetHeight', { value: 30 });
    await renderPage(messages.slice(4), 'earlier');
    await tick(120);
    scroll(320);
    scroll(20);
    expect(spacer()?.style.height).toBe('30px');
    await renderPage(messages.slice(2, 4), 'oldest');
    const temporary = spacer()!;
    Object.defineProperty(temporary, 'offsetHeight', { get: () => parseFloat(temporary.style.height) });
    await tick(300);
    expect(spacer()).toBeNull();
    expect(items()[2].textContent).toContain('m4');
    expect(items()[2].getBoundingClientRect().top).toBe(-20);
  });

  it('stops collapsing the history inset when the reader opens a calendar during the animation', async () => {
    const { port, renderPage, scroll, tick, spacer, showWeek, list } = thread();
    Object.defineProperty(port.querySelector('.smart-list__sticky')!, 'offsetHeight', { value: 30 });
    await renderPage(messages.slice(4), 'earlier');
    await tick(120);
    scroll(320);
    scroll(20);
    await renderPage(messages.slice(2, 4), null, 8);
    const temporary = spacer()!;
    Object.defineProperty(temporary, 'offsetHeight', { get: () => parseFloat(temporary.style.height) });
    await tick(80);
    expect(temporary.isConnected).toBe(true);
    expect(parseFloat(temporary.style.height)).toBeLessThan(30);
    const week = await showWeek();
    expect(temporary.isConnected).toBe(false);
    const position = port.scrollTop;
    await tick(300);
    expect(port.scrollTop).toBe(position);
    expect(week.scrollTop).toBe(0);
    expect(list.itemsSnapshot()).toEqual([]);
  });

  it.each(['normal', 'reverse'] as const)(
    'preserves the position when preloading a %s history whose rows are temporarily hidden', async listFlow => {
      const reverse = listFlow === 'reverse';
      const { port, list, items, renderPage, scroll, tick, spacer } = thread({
        listFlow, loadTriggerEdge: reverse ? 'end' : 'start'
      });
      await renderPage(messages.slice(2, 8), 'earlier');
      await tick(120);
      scroll(reverse ? -220 : 300);
      // A collapsed conversation has no measurable row rectangles when the owner requests more history.
      port.style.scrollPaddingTop = '20px';
      for (const row of items()) row.getBoundingClientRect = () => new DOMRect();
      const request = list.preloadNextListPage();
      await renderPage(reverse ? messages.slice(8) : messages.slice(0, 2), null, 8);
      expect(await request).toBe(true);
      await tick(120);
      expect(list.itemsSnapshot()).toEqual(reverse ? messages.slice(2) : messages.slice(0, 8));
      expect(spacer()).toBeNull();
      expect(port.scrollTop).toBe(reverse ? -220 : 500);
    }
  );

  it('retains the scroll offset with a pinned date, its margin and top padding when animation frames are unavailable', async () => {
    const { port, renderPage, scroll, spacer, items, tick } = thread({
      groupBy: () => 'Today', showFirstGroupMarker: true, showStickyHeader: false
    });
    port.style.scrollPaddingTop = '12px';
    await renderPage(messages.slice(4), 'earlier');
    await tick(120);
    const marker = port.querySelector<HTMLElement>('.smart-list__group-marker')!;
    marker.style.marginBottom = '6px';
    marker.getBoundingClientRect = () => new DOMRect(0, 0, 300, 22);
    scroll(320);
    scroll(20);
    const temporary = spacer()!;
    expect(temporary.style.height).toBe('40px');
    Object.defineProperty(temporary, 'offsetHeight', { get: () => parseFloat(temporary.style.height) });
    vi.stubGlobal('requestAnimationFrame', undefined);
    try {
      await renderPage(messages.slice(2, 4), null, 8);
      await tick(100);
      expect(spacer()).toBeNull();
      expect(items()[2].textContent).toContain('m4');
      expect(port.scrollTop).toBe(220);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it.each(['prepend', 'reverse'] as const)('uses the scroll extent when a %s history has no stable row keys', async mode => {
    const reverse = mode === 'reverse';
    const { port, renderPage, scroll, spacer, tick, list, items } = thread({
      trackBy: undefined, listFlow: reverse ? 'reverse' : 'normal',
      loadTriggerEdge: reverse ? 'end' : 'start', showStickyHeader: false
    });
    await renderPage(messages.slice(2, 8), 'earlier');
    await tick(120);
    expect(items().every(item => !item.hasAttribute('data-smart-list-anchor'))).toBe(true);
    scroll(reverse ? -200 : 300);
    scroll(reverse ? -390 : 20);
    await renderPage(reverse ? messages.slice(8) : messages.slice(0, 2), null, 8);
    await tick(100);
    expect(list.itemsSnapshot()).toEqual(reverse ? messages.slice(2) : messages.slice(0, 8));
    expect(spacer()).toBeNull();
    expect(port.scrollTop).toBe(reverse ? -390 : 220);
  });

  it('clears a temporary inset that has disappeared while awaiting the older page', async () => {
    const { port, renderPage, scroll, spacer, tick } = thread();
    const header = port.querySelector<HTMLElement>('.smart-list__sticky')!;
    Object.defineProperty(header, 'offsetHeight', { value: 30 });
    await renderPage(messages.slice(4), 'earlier');
    await tick(100);
    scroll(300);
    scroll(20);
    const temporary = spacer()!;
    expect(temporary.style.height).toBe('30px');
    temporary.style.display = 'none';
    await renderPage(messages.slice(2, 4), null, 8);
    await tick(100);
    expect(spacer()).toBeNull();
  });

  it('honors an existing anchor id and uses the added height when no sticky header is present', async () => {
    const { renderPage, port, scroll, items, tick, list } = thread({ showStickyHeader: false });
    await renderPage(messages.slice(4), 'earlier');
    await tick(100);
    items()[0].id = 'unread-marker';
    scroll(300);
    scroll(10);
    await renderPage(messages.slice(2, 4), null, 8);
    await tick(100);
    expect(items()[2].id).toBe('unread-marker');
    expect(port.scrollTop).toBe(210);
    expect(list.indicatorBarConfig().position).toBeCloseTo(210 / 600);
  });

  it.each([0, 25, 300])('only subtracts the configured %i pixel reveal from a native prepend position', async reveal => {
    const { renderPage, scroll, port, spacer, tick } = thread({ prependRestoreMode: 'native', prependRevealPx: reveal });
    await renderPage(messages.slice(4), 'earlier');
    await tick(100);
    scroll(300);
    scroll(20);
    await renderPage(messages.slice(2, 4), null, 8);
    // The browser has already anchored the old first item after inserting two rows.
    port.scrollTop = 220;
    await tick(100);
    expect(port.scrollTop).toBe(Math.max(0, 220 - reveal));
    expect(spacer()).toBeNull();
  });

  it('locates the reverse anchor among 300 rows with date markers in at most nine layout reads', () => {
    const { list } = thread({ listFlow: 'reverse' });
    const port = document.createElement('div');
    let reads = 0;
    const rows = Array.from({ length: 300 }, (_, index) => {
      const row = document.createElement('div');
      row.dataset['smartListAnchor'] = String(index);
      row.getBoundingClientRect = () => {
        reads++;
        return new DOMRect(0, 14950 - index * 100, 300, 100);
      };
      port.append(row);
      if (index % 10 === 9) port.append(document.createElement('div'));
      return row;
    });
    expect(list['topVisibleItemShell'](port, 0, 0)).toBe(rows[150]);
    expect(reads).toBeLessThanOrEqual(9);
    expect(list['topVisibleItemShell'](port, 15051, 0)).toBe(rows[150]);
    expect(list['topVisibleItemShell'](port, 15051, 15051)).toBeNull();
    rows[0].getBoundingClientRect = () => new DOMRect(0, 15050, 300, 0);
    expect(list['topVisibleItemShell'](port, 15051, 0)).toBe(rows[0]);
  });

  it('keeps the visible row as a reversed chat appends history and layout changes during the read', async () => {
    const { renderPage, scroll, port, tick, items, load, list } = thread({
      listFlow: 'reverse', loadTriggerEdge: 'end', mergeStrategy: 'append', showStickyHeader: false
    });
    await renderPage(messages.slice(0, 6), 'older');
    await tick(100);
    expect(port.scrollTop).toBe(0);
    scroll(-235);
    expect(load).toHaveBeenCalledOnce();
    scroll(-390);
    expect(load).toHaveBeenCalledTimes(2);
    scroll(-365);
    const before = items()[5].getBoundingClientRect().top;
    await renderPage(messages.slice(6, 8), 'oldest');
    // A picture above the anchor has expanded by 28px in the reversed column.
    const anchor = items()[5];
    anchor.getBoundingClientRect = () => new DOMRect(0, -428 - port.scrollTop, 300, 100);
    await tick(100);
    expect(anchor.getBoundingClientRect().top).toBe(before);
    expect(list.indicatorBarConfig().position).toBeCloseTo(393 / 600);
    expect(list.itemsSnapshot()).toEqual(messages.slice(0, 8));
    scroll(-590);
    expect(load).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: 'oldest' }), expect.anything());
  });

  it('keeps the same message in view if the conversation changes direction during a read', async () => {
    let flow: 'normal' | 'reverse' = 'reverse';
    const { port, list, items, renderPage, tick } = thread({
      listFlow: () => flow, loadTriggerEdge: 'end', showStickyHeader: false
    });
    await renderPage(messages.slice(0, 6), 'older');
    await tick(120);
    expect(port.classList.contains('smart-list--flow-reverse')).toBe(true);
    const anchor = items()[1];
    const top = anchor.getBoundingClientRect().top;
    const pending = list.preloadNextListPage();
    flow = 'normal';
    await renderPage(messages.slice(6, 8), null, 8);
    expect(await pending).toBe(true);
    await tick(120);
    expect(port.classList.contains('smart-list--flow-reverse')).toBe(false);
    expect(list.itemsSnapshot()).toEqual(messages.slice(0, 8));
    expect(items()[1].textContent).toContain('m1');
    expect(items()[1].getBoundingClientRect().top).toBe(top);
  });

  it('uses the keyed position after a reverse anchor is remounted and ignores an unrelated replacement', async () => {
    const { port, list, items, renderPage, tick } = thread({
      listFlow: 'reverse', loadTriggerEdge: 'end', showStickyHeader: false
    });
    await renderPage(messages.slice(0, 6), 'older');
    await tick(100);
    const anchor = list['captureReverseAppendAnchorContext']()!;
    const node = items()[1];
    const replacement = node.cloneNode(true) as HTMLElement;
    node.remove();
    list['applyReverseAppendAnchorRestore'](port, anchor);
    expect(port.scrollTop).toBe(0);
    replacement.dataset['smartListAnchor'] = 'another';
    replacement.getBoundingClientRect = () => new DOMRect(0, -30, 300, 100);
    port.append(replacement);
    list['applyReverseAppendAnchorRestore'](port, anchor);
    expect(port.scrollTop).toBe(0);
    replacement.dataset['smartListAnchor'] = anchor.anchorKey;
    list['applyReverseAppendAnchorRestore'](port, anchor);
    expect(port.scrollTop).toBe(-30);
  });

  it('ignores a removed reverse anchor when a live deletion lands before layout settles', async () => {
    const { port, list, items, renderPage, scroll, tick } = thread({
      listFlow: 'reverse', loadTriggerEdge: 'end', showStickyHeader: false
    });
    await renderPage(messages.slice(0, 6), 'older');
    await tick(100);
    scroll(-235);
    scroll(-390);
    await renderPage(messages.slice(6, 8), null, 8);
    expect(list.removeVisibleItemByIdentity('m5')).toBe(true);
    await tick();
    await tick(100);
    expect(items().map(item => item.textContent?.trim())).toEqual(['m0', 'm1', 'm2', 'm3', 'm4', 'm6', 'm7']);
    expect(port.scrollTop).toBe(-390);
  });

  it('preserves the reverse offset of an unchanged anchor on hosts without animation frames', async () => {
    const { port, load, renderPage, scroll, tick } = thread({
      listFlow: 'reverse', loadTriggerEdge: 'end', showStickyHeader: false
    });
    await renderPage(messages.slice(0, 6), 'older');
    await tick(100);
    scroll(-235);
    scroll(-390);
    expect(load).toHaveBeenCalledTimes(2);
    vi.stubGlobal('requestAnimationFrame', undefined);
    try {
      await renderPage(messages.slice(6, 8), 'oldest');
      await tick(100);
      expect(port.scrollTop).toBe(-390);
      scroll(-390);
      expect(load).toHaveBeenCalledTimes(2);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('reveals earlier messages without a sticky header when the browser uses timer-based layout', async () => {
    const { port, renderPage, scroll, tick, list } = thread({
      showStickyHeader: false, prependRestoreMode: 'native', prependRevealPx: 20
    });
    await tick(100);
    vi.stubGlobal('requestAnimationFrame', undefined);
    try {
      await renderPage(messages.slice(4), 'earlier');
      await tick(100);
      expect(port.scrollTop).toBe(400);
      scroll(320);
      scroll(30);
      await renderPage(messages.slice(2, 4), null, 8);
      await tick(100);
      expect(port.scrollTop).toBe(10);
      expect(list.itemsSnapshot()).toEqual(messages.slice(2));
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('waits for the append threshold, avoids duplicate reads and completes progress on an empty page', async () => {
    const { renderPage, scroll, tick, list, load, state } = thread({ loadTriggerEdge: 'end' });
    await renderPage(messages.slice(0, 6), 'next');
    await tick(100);
    scroll(0);
    scroll(50);
    expect(load).toHaveBeenCalledOnce();
    scroll(120);
    scroll(150);
    expect(load).toHaveBeenCalledTimes(2);
    await renderPage([], null, 6);
    expect(list.isLoadingActive()).toBe(true);
    await tick(48);
    expect(list.indicatorBarConfig().position).toBe(1);
    await tick(150);
    expect(list.isLoadingActive()).toBe(false);
    expect(state.mock.lastCall?.[0]).toMatchObject({ hasMore: false, total: 6, loading: false });
    scroll(390);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('fills an undersized viewport from the next cursor and leaves the indicator overdue while waiting', async () => {
    const { renderPage, tick, list, load } = thread({ loadTriggerEdge: 'end', loadingWindowMs: 600 });
    await tick(650);
    expect(list.indicatorBarConfig()).toMatchObject({ state: 'loading-overdue', position: 1 });
    await renderPage(messages.slice(0, 1), 'fill', 4);
    await tick(100);
    expect(load).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: 'fill' }), expect.anything());
    await renderPage(messages.slice(1, 4), null, 4);
    await tick(200);
    expect(list.itemsSnapshot()).toEqual(messages.slice(0, 4));
    expect(list.indicatorBarConfig().state).toBe('scrolling');
  });

  it.each([false, true])('aligns the first card with scroll padding only if the reader has not moved (moved=%s)', async moved => {
    const { port, renderPage, tick, items } = thread({
      loadTriggerEdge: 'end', listLayout: 'card-grid', snapMode: 'mandatory', desktopColumns: 1
    });
    const scrollTo = vi.fn();
    Object.assign(port, { scrollTo });
    port.style.scrollPaddingTop = '16px';
    await tick(60);
    await renderPage(messages.slice(0, 6), null, 6);
    Object.defineProperty(items()[0], 'offsetTop', { value: 72 });
    vi.advanceTimersToNextFrame();
    vi.advanceTimersToNextFrame();
    expect(port.scrollTop).toBeGreaterThan(56);
    expect(scrollTo).not.toHaveBeenCalled();
    if (moved) port.scrollTop = 90;
    await tick(100);
    if (moved) {
      expect(port.scrollTop).toBe(90);
      expect(scrollTo).not.toHaveBeenCalled();
    } else {
      expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ top: 56, behavior: 'smooth' });
    }
    expect(port.style.scrollBehavior).not.toBe('auto');
  });

  it.each(['manual', 'native', 'reverse'] as const)(
    'leaves a newly opened week at its own position after a pending %s history restore', async mode => {
      const reverse = mode === 'reverse';
      const { port, list, state, load, renderPage, scroll, tick, showWeek } = thread({
        listFlow: reverse ? 'reverse' : 'normal', loadTriggerEdge: reverse ? 'end' : 'start',
        prependRestoreMode: mode === 'native' ? 'native' : 'manual', prependRevealPx: 40
      });
      await renderPage(messages.slice(2, 8), 'earlier');
      await tick(120);
      scroll(reverse ? -230 : 300);
      scroll(reverse ? -390 : 20);
      expect(load).toHaveBeenCalledTimes(2);
      await renderPage(reverse ? messages.slice(8) : messages.slice(0, 2), null, 8);
      const week = await showWeek();
      expect(week).not.toBe(port);
      await tick(120);
      expect(list.scrollElement()).toBe(week);
      expect(state.mock.lastCall?.[0]).toMatchObject({ currentView: 'week', initialLoading: true });
      expect(week.scrollTop).toBe(0);
      expect(list.itemsSnapshot()).toEqual([]);
      expect(load).toHaveBeenCalledTimes(3);
    }
  );

  it('cancels the final positioning of an initial list when a calendar replaces the conversation', async () => {
    const { port, renderPage, showWeek, state, tick } = thread();
    await tick(60);
    await renderPage(messages.slice(4), null, 6);
    const week = await showWeek();
    await tick(100);
    expect(port.scrollTop).toBe(0);
    expect(week.scrollTop).toBe(0);
    expect(state.mock.lastCall?.[0]).toMatchObject({ currentView: 'week', items: [] });
  });

  it.each(['empty', 'fits', 'last-boundary', 'scrolled'] as const)(
    'does not overshoot a grid without a usable initial snap (%s)', async mode => {
      const { port, renderPage, items, tick } = thread({
        loadTriggerEdge: 'end', listLayout: 'card-grid', snapMode: 'mandatory', desktopColumns: 1
      });
      const scrollTo = vi.fn();
      Object.assign(port, { scrollTo });
      await tick(60);
      const count = mode === 'empty' ? 0 : mode === 'fits' ? 2 : 6;
      await renderPage(messages.slice(0, count), null, count);
      if (mode === 'last-boundary') Object.defineProperty(items()[0], 'offsetTop', { value: 400 });
      if (mode === 'scrolled') port.scrollTop = 90;
      await tick(120);
      expect(scrollTo).not.toHaveBeenCalled();
      expect(port.scrollTop).toBe(mode === 'scrolled' ? 90 : 0);
      expect(port.style.scrollBehavior).not.toBe('auto');
    }
  );

  it('cancels the settling scroll when a new week opens between the initial grid animation frames', async () => {
    const { port, renderPage, tick, showWeek } = thread({
      loadTriggerEdge: 'end', listLayout: 'card-grid', snapMode: 'mandatory'
    });
    const scrollTo = vi.fn();
    Object.assign(port, { scrollTo });
    await tick(60);
    await renderPage(messages.slice(0, 6), null, 6);
    vi.advanceTimersToNextFrame();
    vi.advanceTimersToNextFrame();
    expect(port.scrollTop).toBe(28);
    const week = await showWeek();
    await tick(120);
    expect(scrollTo).not.toHaveBeenCalled();
    expect(week.scrollTop).toBe(0);
    expect(week.style.scrollBehavior).not.toBe('auto');
  });

  it('does not request another short history page until the reader moves beyond the restored reverse offset', async () => {
    const { renderPage, scroll, load, port, tick } = thread({
      listFlow: 'reverse', loadTriggerEdge: 'end', showStickyHeader: false
    });
    await renderPage(messages.slice(0, 6), 'older');
    await tick(100);
    scroll(-235);
    scroll(-390);
    await renderPage(messages.slice(6, 7), 'oldest');
    await tick(100);
    expect(port.scrollTop).toBe(-390);
    scroll(-391);
    scroll(-395);
    expect(load).toHaveBeenCalledTimes(2);
    scroll(-470);
    expect(load).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: 'oldest' }), expect.anything());
  });

  it('does not react to synthetic layout scrolling before reverse messages fill the viewport', async () => {
    const { renderPage, list, load, scroll, tick } = thread({ listFlow: 'reverse', loadTriggerEdge: 'end' });
    await renderPage(messages.slice(0, 2), null, 2);
    await tick(100);
    list.replaceVisibleItems(messages.slice(0, 2), { total: 10, nextCursor: 'earlier' });
    scroll(0);
    expect(load).toHaveBeenCalledOnce();
    expect(list.visibleItemCount()).toBe(2);
  });

  it('places each date after its messages in reverse order and tracks progress against the negative offset', async () => {
    const { port, renderPage, scroll, tick, state } = thread({
      listFlow: 'reverse', loadTriggerEdge: 'end', showStickyHeader: false, groupMarkerClass: 'sent-date',
      groupBy: message => message.id < 'm3' ? 'Today' : 'Yesterday'
    });
    await renderPage(messages.slice(0, 6), null, 6);
    await tick(100);
    const markers = Array.from(port.querySelectorAll<HTMLElement>('.sent-date'));
    expect(markers.map(marker => marker.textContent?.trim())).toEqual(['Today', 'Yesterday']);
    expect(markers.map(marker => marker.previousElementSibling?.textContent?.trim())).toEqual(['m2', 'm5']);
    expect(markers[0].style.zIndex).toBe('5');
    scroll(-200);
    expect(state.mock.lastCall?.[0]).toMatchObject({ progress: 0.5, scrollable: true });
  });

  it('starts on the first rendered message instead of the bottom when the reader requests the first item', async () => {
    const { port, renderPage, items, tick } = thread({ initialScrollAnchor: 'first-item' });
    await renderPage(messages.slice(0, 6), null, 6);
    Object.defineProperty(items()[0], 'offsetTop', { value: 52 });
    await tick(100);
    expect(port.scrollTop).toBe(52);
  });

  it.each([[undefined, 6], [3, 3], [null, 16]] as const)(
    'limits the initial history query according to the mobile cap %s', (mobilePageSizeCap, expected) => {
      vi.stubGlobal('innerWidth', 390);
      const { load } = thread({ mobilePageSizeCap, pageSize: 10, initialPageSize: 16 });
      expect(load).toHaveBeenCalledWith(expect.objectContaining({ pageSize: expected }), expect.anything());
    }
  );

  it('uses the default start threshold when the host omits the preload offset', async () => {
    const { renderPage, scroll, load, tick } = thread({ preloadOffsetPx: undefined });
    await renderPage(messages.slice(4), 'earlier');
    await tick(120);
    scroll(300);
    scroll(49);
    expect(load).toHaveBeenCalledOnce();
    scroll(48);
    expect(load).toHaveBeenCalledTimes(2);
    expect(load).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: 'earlier' }), expect.anything());
  });

  it('waits for the first reverse layout before treating movement near the edge as a new request', async () => {
    const { renderPage, scroll, load, tick } = thread({ listFlow: 'reverse', loadTriggerEdge: 'end' });
    await renderPage(messages.slice(0, 6), 'older');
    scroll(-390);
    expect(load).toHaveBeenCalledOnce();
    await tick(100);
    scroll(-220);
    scroll(-390);
    expect(load).toHaveBeenCalledTimes(2);
    expect(load).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: 'older' }), expect.anything());
  });

  it('requires leaving a long append window before rearming the edge', async () => {
    const { renderPage, scroll, load, tick } = thread({ loadTriggerEdge: 'end' });
    await renderPage(messages.slice(0, 6), 'next');
    await tick(100);
    scroll(390);
    expect(load).toHaveBeenCalledOnce();
    scroll(0);
    scroll(390);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('can rearm an append window shorter than the reset distance', async () => {
    const { renderPage, scroll, load, tick } = thread({ loadTriggerEdge: 'end' });
    await renderPage(messages.slice(0, 4), 'next');
    await tick(100);
    scroll(190);
    expect(load).toHaveBeenCalledTimes(2);
    expect(load).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: 'next' }), expect.anything());
  });

  it('measures a pinned date without a numeric margin when the toolbar is outside the scrolling surface', async () => {
    const { port, renderPage, tick, list, spacer } = thread({
      orientation: 'horizontal', pagination: { mode: 'arrows', headerControls: true },
      groupBy: () => 'Today', showFirstGroupMarker: true
    });
    Object.defineProperties(port, { scrollWidth: { value: 800 }, clientWidth: { value: 300 } });
    await renderPage(messages.slice(4), 'earlier');
    await tick(120);
    expect(port.querySelector('.smart-list__sticky')).toBeNull();
    const marker = port.querySelector<HTMLElement>('.smart-list__group-marker')!;
    marker.style.marginBottom = 'auto';
    marker.getBoundingClientRect = () => new DOMRect(0, 0, 300, 22);
    const read = list.preloadNextListPage();
    expect(spacer()?.style.height).toBe('22px');
    await renderPage(messages.slice(2, 4), null, 8);
    await read;
    await tick(100);
    expect(spacer()).toBeNull();
  });

  it('does not remove an anchor id after the reader moves the anchored message to another panel', async () => {
    const { renderPage, items, port, scroll, tick, list } = thread({ showStickyHeader: false });
    await renderPage(messages.slice(4), 'earlier');
    await tick(120);
    scroll(300);
    scroll(20);
    const original = items()[0];
    const anchorId = original.id;
    expect(anchorId).toBeTruthy();
    await renderPage(messages.slice(2, 4), null, 8);
    const panel = document.createElement('aside');
    document.body.appendChild(panel);
    try {
      panel.appendChild(original);
      await tick(120);
      expect(original.id).toBe(anchorId);
      expect(port.scrollTop).toBe(120);
      expect(list.itemsSnapshot()).toEqual(messages.slice(2));
    } finally {
      panel.remove();
    }
  });

  it('keeps the new history inset when a previous reveal finishes in an outgoing panel', async () => {
    const { port, renderPage, scroll, tick, spacer, list } = thread();
    Object.defineProperty(port.querySelector('.smart-list__sticky')!, 'offsetHeight', { value: 30 });
    await renderPage(messages.slice(4), 'earlier');
    await tick(120);
    scroll(320);
    scroll(20);
    await renderPage(messages.slice(2, 4), 'oldest');
    const previous = spacer()!;
    Object.defineProperty(previous, 'offsetHeight', { get: () => parseFloat(previous.style.height) });
    await tick(80);
    expect(previous.isConnected).toBe(true);
    // The second load anchors a different row. An outgoing panel may keep the
    // old DOM alive for the remainder of its animation.
    port.scrollTop = 20;
    const pending = list.preloadNextListPage();
    const current = spacer()!;
    expect(current).not.toBe(previous);
    expect(current.id).not.toBe(previous.id);
    const outgoing = document.createElement('aside');
    document.body.appendChild(outgoing);
    try {
      outgoing.appendChild(previous);
      await tick(250);
      expect(previous.style.height).toBe('0px');
      expect(spacer()).toBe(current);
      expect(current.style.height).toBe('30px');
    } finally {
      outgoing.remove();
    }
    await renderPage(messages.slice(0, 2), null);
    expect(await pending).toBe(true);
    await tick(100);
    expect(spacer()).toBeNull();
    expect(list.itemsSnapshot()).toEqual(messages);
  });

  it('finishes initial anchoring when data arrives before a row renderer is supplied', async () => {
    const fixture = TestBed.createComponent(SmartListComponent<Message>);
    const list = fixture.componentInstance;
    const result = new Subject<PageResult<Message>>();
    fixture.componentRef.setInput('config', { initialScrollAnchor: 'first-item' });
    fixture.componentRef.setInput('loadPage', () => result);
    fixture.detectChanges();
    result.next({ items: messages, total: messages.length, nextCursor: null });
    await vi.advanceTimersByTimeAsync(120);
    fixture.detectChanges();
    expect(list.itemsSnapshot()).toEqual(messages);
    expect(list.scrollElement()!.querySelector('.smart-list__item-shell')).toBeNull();
    expect(list.scrollElement()!.scrollTop).toBe(0);
    expect(list.isLoadingActive()).toBe(false);
  });
});
