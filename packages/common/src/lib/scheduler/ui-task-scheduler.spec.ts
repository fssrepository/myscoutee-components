import { afterEach, describe, expect, it, vi } from 'vitest';
import { UiPollQueue } from './ui-poll-queue';
import { UiTaskScheduler } from './ui-task-scheduler';

describe('initial realtime hydration scheduling', () => {
  afterEach(() => vi.useRealTimers());

  it('loads immediately when requested, then uses the normal polling interval', async () => {
    vi.useFakeTimers();
    const task = vi.fn();
    const scheduler = new UiTaskScheduler({ intervalMs: () => 30_000, state: () => 'viewer', task });
    scheduler.restart({ immediate: true });
    await vi.advanceTimersByTimeAsync(0);
    expect(task).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(29_999);
    expect(task).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(task).toHaveBeenCalledTimes(2);
    scheduler.destroy();
  });

  it('keeps delayed startup as the default and cancels pending immediate work on destroy', async () => {
    vi.useFakeTimers();
    const task = vi.fn();
    const scheduler = new UiTaskScheduler({ intervalMs: () => 30_000, state: () => 'viewer', task });
    scheduler.restart();
    await vi.advanceTimersByTimeAsync(0);
    expect(task).not.toHaveBeenCalled();
    scheduler.restart({ immediate: true });
    scheduler.destroy();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(task).not.toHaveBeenCalled();
  });
});

describe('scheduler lifecycle', () => {
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it.each([true, false])('keeps a stopped scheduler idle after a request settles (abort=%s)', async abort => {
    vi.useFakeTimers();
    let release!: () => void;
    const task = vi.fn(() => new Promise<void>(resolve => { release = resolve; }));
    const scheduler = new UiTaskScheduler({ intervalMs: () => 100, state: () => 'member', task });
    scheduler.restart({ immediate: true });
    await vi.advanceTimersByTimeAsync(0);
    scheduler.stop({ abort });
    release();
    await vi.advanceTimersByTimeAsync(300);
    expect(task).toHaveBeenCalledOnce();
    scheduler.restart({ immediate: true });
    await vi.advanceTimersByTimeAsync(0);
    expect(task).toHaveBeenCalledTimes(2);
    scheduler.destroy();
    release();
  });

  it('keeps polling without concurrent requests when a controller is unavailable, then honors destroy', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('AbortController', undefined);
    let release!: () => void;
    const task = vi.fn(() => new Promise<void>(resolve => { release = resolve; }));
    const scheduler = new UiTaskScheduler({ intervalMs: () => 50, state: () => 'member', task });
    scheduler.restart({ immediate: true });
    await vi.advanceTimersByTimeAsync(0);
    scheduler.restart();
    await vi.advanceTimersByTimeAsync(50);
    expect(task).toHaveBeenCalledExactlyOnceWith({ state: 'member', signal: undefined });
    release();
    scheduler.stop();
    scheduler.destroy();
    scheduler.restart({ immediate: true });
    await vi.advanceTimersByTimeAsync(200);
    expect(task).toHaveBeenCalledOnce();
  });
});

describe('scheduler and host callbacks', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('does not resume when an already dispatched timer arrives after stop', () => {
    vi.useFakeTimers();
    const timers = vi.spyOn(globalThis, 'setTimeout');
    const task = vi.fn();
    const scheduler = new UiTaskScheduler({ intervalMs: () => 100, state: () => 'page', task });
    scheduler.restart();
    const dispatched = timers.mock.calls.at(-1)![0] as () => void;
    scheduler.stop();
    dispatched();
    expect(task).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('defers unprioritized refreshes while a popup is visible and resumes them on the next tick', async () => {
    vi.useFakeTimers();
    let open = true;
    const task = vi.fn();
    const scheduler = new UiTaskScheduler({
      intervalMs: () => 100, state: () => 'page', task, pollCoordinator: new UiPollQueue(() => open)
    });
    scheduler.restart({ immediate: true });
    await vi.advanceTimersByTimeAsync(0);
    expect(task).not.toHaveBeenCalled();
    open = false;
    await vi.advanceTimersByTimeAsync(100);
    expect(task).toHaveBeenCalledExactlyOnceWith({ state: 'page', signal: expect.any(AbortSignal) });
    scheduler.destroy();
  });
});
