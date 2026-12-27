import { TestBed } from '@angular/core/testing';

import { PopupPresenceStore, UiPollCoordinator } from '@fssrepository/myscoutee-components';

describe('UiPollCoordinator', () => {
  let coordinator: UiPollCoordinator;
  let popupPresenceStore: PopupPresenceStore;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    coordinator = TestBed.inject(UiPollCoordinator);
    popupPresenceStore = TestBed.inject(PopupPresenceStore);
  });

  it('runs only one queued poll task at a time', async () => {
    const order: string[] = [];
    let releaseFirst: () => void = () => undefined;
    const firstGate = new Promise<void>(resolve => {
      releaseFirst = resolve;
    });

    const first = coordinator.run('foreground', async () => {
      order.push('first:start');
      await firstGate;
      order.push('first:end');
    });
    const second = coordinator.run('foreground', () => {
      order.push('second');
    });

    await Promise.resolve();
    expect(order).toEqual(['first:start']);
    releaseFirst();
    await Promise.all([first, second]);
    expect(order).toEqual(['first:start', 'first:end', 'second']);
  });

  it('gives an open popup ownership over background polling', async () => {
    const popupToken = popupPresenceStore.register();
    const backgroundTask = vi.fn();
    const foregroundTask = vi.fn();

    await coordinator.run('background', backgroundTask);
    await coordinator.run('foreground', foregroundTask);

    expect(backgroundTask).not.toHaveBeenCalled();
    expect(foregroundTask).toHaveBeenCalledOnce();
    popupPresenceStore.unregister(popupToken);
  });

  it('keeps the notification lane running while a popup owns UI polling', async () => {
    const popupToken = popupPresenceStore.register();
    const backgroundTask = vi.fn();
    const notificationTask = vi.fn();

    await coordinator.run('background', backgroundTask);
    await coordinator.run('notification', notificationTask);

    expect(backgroundTask).not.toHaveBeenCalled();
    expect(notificationTask).toHaveBeenCalledOnce();
    popupPresenceStore.unregister(popupToken);
  });

  it('does not serialize notification polling behind a foreground UI task', async () => {
    const order: string[] = [];
    let releaseForeground: () => void = () => undefined;
    const foregroundGate = new Promise<void>(resolve => {
      releaseForeground = resolve;
    });

    const foreground = coordinator.run('foreground', async () => {
      order.push('foreground:start');
      await foregroundGate;
      order.push('foreground:end');
    });
    const notification = coordinator.run('notification', () => {
      order.push('notification');
    });

    await notification;
    expect(order).toEqual(['foreground:start', 'notification']);
    releaseForeground();
    await foreground;
    expect(order).toEqual(['foreground:start', 'notification', 'foreground:end']);
  });

  it('aborts in-flight background work and drops queued refreshes only when a modal opens', async () => {
    const next = vi.fn();
    const aborted = vi.fn();
    const current = coordinator.run('background', ({ signal }) =>
      new Promise<void>(resolve => signal!.addEventListener('abort', () => { aborted(); resolve(); })));
    const queued = coordinator.run('background', next);
    const toolbar = popupPresenceStore.register(2400, false);
    TestBed.tick();
    expect(aborted).not.toHaveBeenCalled();
    const modal = popupPresenceStore.register();
    TestBed.tick();
    expect(aborted).toHaveBeenCalledOnce();
    await Promise.all([current, queued]);
    expect(next).not.toHaveBeenCalled();
    popupPresenceStore.unregister(modal);
    TestBed.tick();
    await coordinator.run('background', next);
    expect(next).toHaveBeenCalledOnce();
    popupPresenceStore.unregister(toolbar);
  });

  it('isolates a late modal teardown from a newer layer and releases the final nonmodal layer', () => {
    const toolbar = popupPresenceStore.register(2450.8, false);
    const previous = popupPresenceStore.register();
    expect(popupPresenceStore.layer(toolbar)).toBe(2450);
    expect(popupPresenceStore.layer(previous)).toBe(2550);
    popupPresenceStore.unregister(previous);
    expect(popupPresenceStore.visible()).toBe(false);
    const next = popupPresenceStore.register(3200);
    popupPresenceStore.unregister(previous);
    expect(popupPresenceStore.layer(previous)).toBeNull();
    expect(popupPresenceStore.topLayer()).toBe(3200);
    expect(popupPresenceStore.visible()).toBe(true);
    popupPresenceStore.unregister(next);
    expect(popupPresenceStore.topLayer()).toBe(2450);
    expect(popupPresenceStore.visible()).toBe(false);
    popupPresenceStore.unregister(toolbar);
    expect(popupPresenceStore.topLayer()).toBe(0);
  });
});
