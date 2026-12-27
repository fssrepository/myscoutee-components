import { afterEach, expect, it, vi } from 'vitest';
import { scheduleAfterPaint } from './after-paint';

afterEach(() => vi.unstubAllGlobals());

it.each([false, true])('waits for two frames and respects late cancellation (%s)', cancelled => {
  const frames: FrameRequestCallback[] = [];
  const cancel = vi.fn();
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb));
  vi.stubGlobal('cancelAnimationFrame', cancel);
  const work = vi.fn();
  const stop = scheduleAfterPaint(work);
  frames[0](10);
  expect(work).not.toHaveBeenCalled();
  if (cancelled) {
    stop();
    expect(cancel).toHaveBeenCalledWith(2);
  }
  // An already dispatched callback can still arrive after teardown.
  frames[1](26);
  expect(work).toHaveBeenCalledTimes(cancelled ? 0 : 1);
});
