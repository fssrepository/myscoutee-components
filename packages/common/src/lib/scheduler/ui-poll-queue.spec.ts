import { afterEach, describe, expect, it, vi } from 'vitest';
import { UiPollQueue } from './ui-poll-queue';

function hold() {
  let release!: () => void;
  const wait = new Promise<void>(resolve => { release = resolve; });
  return { wait, release };
}

afterEach(() => vi.unstubAllGlobals());

describe('background, foreground and notification polling', () => {
  it('uses independent lanes, prioritizes foreground work and preserves order within a priority', async () => {
    const queue = new UiPollQueue();
    const ui = hold(), alerts = hold();
    const calls: string[] = [];
    const mark = (label: string) => () => { calls.push(label); };
    const pending = [
      queue.run('foreground', () => ui.wait), queue.run('notification', () => alerts.wait),
      queue.run('background', mark('sync')), queue.run('notification', mark('alert')),
      queue.run('foreground', mark('first')), queue.run('background', mark('refresh')),
      queue.run('foreground', mark('second'))
    ];
    expect(calls).toEqual([]);
    alerts.release();
    await pending[3];
    expect(calls).toEqual(['alert']);
    ui.release();
    await Promise.all(pending);
    expect(calls).toEqual(['alert', 'first', 'second', 'sync', 'refresh']);
  });

  it('rechecks popup visibility before starting a delayed sync', async () => {
    let visible = false;
    const queue = new UiPollQueue(() => visible);
    const ui = hold(), sync = vi.fn();
    const pending = queue.run('foreground', () => ui.wait);
    const next = queue.run('background', sync);
    visible = true;
    ui.release();
    await Promise.all([pending, next]);
    expect(sync).not.toHaveBeenCalled();
    visible = false;
    await queue.run('background', sync);
    expect(sync).toHaveBeenCalledOnce();
  });

  it('reserves the UI lane during the final popup check even if a callback queues a foreground refresh', async () => {
    const active = hold();
    const calls: string[] = [];
    let refresh!: Promise<void>;
    const popupVisible = vi.fn().mockReturnValueOnce(false).mockImplementationOnce(() => {
      refresh = queue.run('foreground', () => { calls.push('refresh'); });
      return false;
    });
    const queue = new UiPollQueue(popupVisible);
    const sync = queue.run('background', () => {
      calls.push('sync');
      return active.wait;
    });
    await queue.run('notification', () => { calls.push('notification'); });
    expect(calls).toEqual(['sync', 'notification']);
    active.release();
    await Promise.all([sync, refresh]);
    expect(calls).toEqual(['sync', 'notification', 'refresh']);
    await queue.run('foreground', () => { calls.push('next'); });
    expect(calls.at(-1)).toBe('next');
  });

  it.each(['popup opened', 'visibility unavailable'])(
    'releases the reserved lane and runs waiting foreground work when %s during dispatch', async reason => {
      const skipped = vi.fn(), next = vi.fn();
      const popupVisible = vi.fn().mockReturnValueOnce(false).mockImplementationOnce(() => {
        void queue.run('foreground', next);
        if (reason === 'visibility unavailable') throw new Error('View destroyed');
        queue.onPopupShown();
        return false;
      });
      const queue = new UiPollQueue(popupVisible);
      await queue.run('background', skipped);
      expect(skipped).not.toHaveBeenCalled();
      expect(next).toHaveBeenCalledOnce();
      await queue.run('background', skipped);
      expect(skipped).toHaveBeenCalledOnce();
    }
  );

  it('aborts only background work and leaves an active notification and a queued foreground action intact', async () => {
    const queue = new UiPollQueue();
    const active = hold(), signals: AbortSignal[] = [];
    const run = ({signal}: {signal?: AbortSignal}) => { signals.push(signal!); return active.wait; };
    const skipped = vi.fn(), foreground = vi.fn();
    const work = [queue.run('background', run), queue.run('notification', run),
      queue.run('background', skipped), queue.run('foreground', foreground)];
    queue.onPopupShown();
    expect(signals.map(signal => signal.aborted)).toEqual([true, false]);
    active.release();
    await Promise.all(work);
    expect(skipped).not.toHaveBeenCalled();
    expect(foreground).toHaveBeenCalledOnce();
  });

  it('keeps an aborted active task in its lane until its cleanup finishes', async () => {
    const queue = new UiPollQueue();
    const controller = new AbortController();
    const waiting = hold();
    const cleanup = vi.fn(), next = vi.fn();
    const first = queue.run('foreground', async ({ signal }) => {
      signal!.addEventListener('abort', cleanup);
      await waiting.wait;
    }, controller.signal);
    const second = queue.run('foreground', next);
    controller.abort();
    expect(cleanup).toHaveBeenCalledOnce();
    expect(next).not.toHaveBeenCalled();
    waiting.release();
    await Promise.all([first, second]);
    expect(next).toHaveBeenCalledOnce();
  });

  it('cancels a waiting request even without browser support for creating local controllers', async () => {
    const controller = new AbortController();
    vi.stubGlobal('AbortController', undefined);
    const queue = new UiPollQueue(), ui = hold(), queued = vi.fn();
    const pending = queue.run('background', () => ui.wait);
    const waiting = queue.run('foreground', queued, controller.signal);
    controller.abort();
    await waiting;
    ui.release();
    await pending;
    await queue.run('foreground', queued, controller.signal);
    expect(queued).not.toHaveBeenCalled();
    await queue.run('foreground', queued);
    expect(queued).toHaveBeenCalledExactlyOnceWith({ signal: undefined });
  });
});

it.each([true, false])('honours cancellation during the final popup check with controller support %s', async supported => {
  const controller = new AbortController();
  if (!supported) vi.stubGlobal('AbortController', undefined);
  const check = vi.fn().mockReturnValueOnce(false).mockImplementationOnce(() => {
    controller.abort();
    return false;
  });
  const queue = new UiPollQueue(check);
  const skipped = vi.fn(), next = vi.fn();
  await queue.run('background', skipped, controller.signal);
  await queue.run('foreground', next);
  expect(skipped).not.toHaveBeenCalled();
  expect(next).toHaveBeenCalledOnce();
});
