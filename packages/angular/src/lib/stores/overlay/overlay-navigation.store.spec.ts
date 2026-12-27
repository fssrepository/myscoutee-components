import { DOCUMENT } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { NavigationCancel, NavigationEnd, NavigationError, NavigationStart, Router, RouteConfigLoadStart } from '@angular/router';
import { Subject } from 'rxjs';
import { OverlayNavigationStore } from '@fssrepository/myscoutee-components';

class Browser extends EventTarget {
  location = { href: 'https://app.test/game' };
  entries: Array<{ state: Record<string, unknown>; url: string }> = [
    { state: { navigationId: 1 }, url: 'https://app.test/entry' },
    { state: { navigationId: 2, other: 'retained' }, url: this.location.href }
  ];
  index = 1;
  history = {
    get state(): Record<string, unknown> { return browser.entries[browser.index]!.state; },
    pushState: (state: Record<string, unknown>, _title: string, url: string) => {
      this.entries.splice(this.index + 1);
      this.entries.push({ state, url }); this.index++; this.location.href = url;
    },
    replaceState: (state: Record<string, unknown>, _title: string, url: string) => {
      this.entries[this.index] = { state, url }; this.location.href = url;
    },
    back: () => queueMicrotask(() => this.go(-1)),
    go: (delta: number) => queueMicrotask(() => this.go(delta))
  };
  go(delta: number): void {
    this.index = Math.max(0, Math.min(this.entries.length - 1, this.index + delta));
    this.location.href = this.entries[this.index]!.url;
    this.dispatchEvent(new PopStateEvent('popstate', { state: this.history.state }));
  }
}
let browser: Browser;
const settle = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };

describe('overlay navigation without a browser', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('maintains the overlay lifecycle on a document with no browsing context', async () => {
    const events = new Subject<unknown>();
    TestBed.configureTestingModule({ providers: [
      { provide: DOCUMENT, useValue: document.implementation.createHTMLDocument() },
      { provide: Router, useValue: { events } }
    ] });
    const store = TestBed.inject(OverlayNavigationStore);
    const close = vi.fn();
    const token = store.register(close);
    events.next(new NavigationStart(1, '/entry'));
    store.unregister(token);
    events.next(new NavigationEnd(1, '/entry', '/entry'));
    await settle();
    expect(close).not.toHaveBeenCalled();
    expect(events.observed).toBe(true);
    TestBed.resetTestingModule();
    expect(events.observed).toBe(false);
  });
});

describe('overlay Back history', () => {
  let store: OverlayNavigationStore;
  let routeEvents: Subject<unknown>;
  beforeEach(() => {
    browser = new Browser();
    routeEvents = new Subject();
    TestBed.configureTestingModule({ providers: [
      { provide: DOCUMENT, useValue: { defaultView: browser } },
      { provide: Router, useValue: { events: routeEvents } }
    ] });
    store = TestBed.inject(OverlayNavigationStore);
  });
  afterEach(() => TestBed.resetTestingModule());

  it('dismisses top menu then parent popup without route/consent navigation', async () => {
    const route = vi.fn(); browser.addEventListener('popstate', route);
    const closed: string[] = [];
    const parent = store.register(() => { closed.push('popup'); store.unregister(parent); });
    const child = store.register(() => { closed.push('menu'); store.unregister(child); });
    expect(browser.entries).toHaveLength(4);
    const push = vi.spyOn(browser.history, 'pushState');
    expect(browser.history.state['other']).toBe('retained');
    browser.go(-1); await settle();
    expect(closed).toEqual(['menu']); expect(route).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
    expect(browser.location.href).toBe('https://app.test/game');
    browser.go(-1); await settle();
    expect(closed).toEqual(['menu', 'popup']); expect(browser.index).toBe(1);
    expect(push).not.toHaveBeenCalled();
    expect(route).not.toHaveBeenCalled();
    browser.go(-1); expect(route).toHaveBeenCalledOnce();
    expect(browser.location.href).toBe('https://app.test/entry');
  });

  it('dismisses a guide before its auto-opened menu without adding history entries', async () => {
    const closed: string[] = [];
    const parent = store.register(() => { closed.push('popup'); store.unregister(parent); });
    const guide = store.register(() => { closed.push('guide'); store.unregister(guide); });
    const menu = store.register(() => { closed.push('menu'); store.unregister(menu); });
    const push = vi.spyOn(browser.history, 'pushState');
    store.bringToFront(guide);
    store.bringToFront(guide);
    expect(push).not.toHaveBeenCalled();
    browser.go(-1); await settle();
    expect(closed).toEqual(['guide']);
    browser.go(-1); await settle();
    expect(closed).toEqual(['guide', 'menu']);
    browser.go(-1); await settle();
    expect(closed).toEqual(['guide', 'menu', 'popup']);
  });

  it('X consumes only the overlay boundary, so the next Back navigates normally', async () => {
    const token = store.register(vi.fn());
    store.unregister(token); await settle();
    expect(browser.index).toBe(1);
    expect(browser.history.state).toEqual({ navigationId: 2, other: 'retained' });
    browser.go(-1); expect(browser.location.href).toBe('https://app.test/entry');
  });

  it('keeps a busy/required dialog on its route when closure is declined', async () => {
    const close = vi.fn(); const token = store.register(close);
    const push = vi.spyOn(browser.history, 'pushState');
    browser.go(-1); await settle();
    expect(close).toHaveBeenCalledOnce(); expect(browser.index).toBe(2);
    expect(push).not.toHaveBeenCalled();
    expect(browser.location.href).toBe('https://app.test/game');
    store.unregister(token); await settle();
  });

  it('handles X followed immediately by opening another popup', async () => {
    const old = store.register(vi.fn()); store.unregister(old);
    await Promise.resolve(); // cleanup has requested an asynchronous history.back
    const close = vi.fn(); const next = store.register(close);
    await settle(); expect(close).not.toHaveBeenCalled(); expect(browser.index).toBe(2);
    browser.go(-1); await settle(); expect(close).toHaveBeenCalledOnce();
    store.unregister(next); await settle();
  });

  it('does not reopen a popup on Forward', async () => {
    const token = store.register(() => store.unregister(token));
    browser.go(-1); await settle();
    browser.go(1);
    expect(browser.history.state['__myscouteeOverlay']).toBeUndefined();
  });

  it('does not intercept real route changes or pop the newly navigated route', async () => {
    const close = vi.fn(); const route = vi.fn(); browser.addEventListener('popstate', route);
    const token = store.register(close);
    browser.history.pushState({ navigationId: 3 }, '', 'https://app.test/profile');
    store.unregister(token); await settle();
    expect(browser.location.href).toBe('https://app.test/profile');
    expect(close).not.toHaveBeenCalled();
  });

  it('does not send logout back to the old route while its lazy destination loads', async () => {
    const old = store.register(vi.fn());
    routeEvents.next(new NavigationStart(3, '/entry'));
    store.unregister(old);
    await settle();
    expect(browser.location.href).toBe('https://app.test/game');
    expect(browser.index).toBe(2);
    expect(browser.history.state['__myscouteeOverlay']).toBeUndefined();
    browser.history.pushState({ navigationId: 3 }, '', 'https://app.test/entry');
    routeEvents.next(new NavigationEnd(3, '/entry', '/entry'));
    await settle();
    expect(browser.location.href).toBe('https://app.test/entry');
    expect(browser.index).toBe(3);
  });

  it('anchors destination overlays only after the destination route commits', async () => {
    const old = store.register(vi.fn());
    routeEvents.next(new NavigationStart(3, '/entry'));
    store.unregister(old);
    const close = vi.fn();
    const next = store.register(close);
    await settle();
    expect(browser.index).toBe(2);
    browser.history.pushState({ navigationId: 3 }, '', 'https://app.test/entry');
    routeEvents.next(new NavigationEnd(3, '/entry', '/entry'));
    await settle();
    store.unregister(next);
    await settle();
    expect(browser.location.href).toBe('https://app.test/entry');
    expect(browser.index).toBe(3);
    expect(close).not.toHaveBeenCalled();
  });
  it.each([
    new NavigationCancel(3, '/entry', 'Guard rejected the transition'),
    new NavigationError(3, '/entry', new Error('Lazy import failed'))
  ])('restores a Back boundary after navigation stops ($type)', async event => {
    const close = vi.fn();
    routeEvents.next(new NavigationStart(3, '/entry'));
    const token = store.register(() => { close(); store.unregister(token); });
    routeEvents.next(new RouteConfigLoadStart({ path: 'entry' }));
    await settle();
    expect(browser.index).toBe(1);
    routeEvents.next(event);
    await settle();
    expect(browser.index).toBe(2);
    expect(browser.location.href).toBe('https://app.test/game');
    browser.go(-1);
    await settle();
    expect(close).toHaveBeenCalledOnce();
    expect(browser.index).toBe(1);
  });

  it('treats a restored marker with no depth as the route boundary', async () => {
    const closed: string[] = [];
    const parent = store.register(() => { closed.push('parent'); store.unregister(parent); });
    const child = store.register(() => { closed.push('child'); store.unregister(child); });
    delete browser.entries[2].state['__myscouteeOverlayDepth'];
    browser.go(-1);
    await settle();
    expect(closed).toEqual(['child', 'parent']);
    expect(browser.location.href).toBe('https://app.test/game');
    expect(browser.index).toBe(2);
  });
});
