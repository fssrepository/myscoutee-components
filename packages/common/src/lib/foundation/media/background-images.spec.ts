import { afterEach, describe, expect, it, vi } from 'vitest';
import { BackgroundImages } from './background-images';
import { normalizeImageDetails } from './image-metadata';

describe('shared background image loading', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    BackgroundImages.loadedUrls.clear();
  });

  it('groups matching cross-origin requests while keeping distinct credential modes separate', async () => {
    const requests: HTMLImageElement[] = [];
    vi.stubGlobal('Image', class {
      constructor() { requests.push(this as unknown as HTMLImageElement); }
    });
    const url = '/photo';
    expect(await BackgroundImages.preloadImageUrl(null)).toBe(false);
    expect(await BackgroundImages.preloadImageUrl('   ')).toBe(false);
    const first = BackgroundImages.preloadImageUrl(url, { crossOrigin: 'anonymous', fetchPriority: 'high' });
    const duplicate = BackgroundImages.preloadImageUrl(' ' + url, { crossOrigin: 'anonymous' });
    const second = BackgroundImages.preloadImageUrl(url, { crossOrigin: null });
    expect(requests).toMatchObject([{ crossOrigin: 'anonymous', fetchPriority: 'high' }, { crossOrigin: '' }]);
    requests[0].onload!(new Event('load'));
    requests[1].onerror!(new Event('error'));
    expect(await Promise.all([first, duplicate, second])).toEqual([true, true, false]);
    expect(await BackgroundImages.preloadImageUrl(url, { crossOrigin: 'anonymous' })).toBe(true);
    expect(requests).toHaveLength(2);
  });

  it('shares one load deadline and allows an independent retry after it expires', async () => {
    vi.useFakeTimers();
    const requests: HTMLImageElement[] = [];
    vi.stubGlobal('Image', class {
      constructor() { requests.push(this as unknown as HTMLImageElement); }
    });
    const schedule = vi.spyOn(window, 'setTimeout');
    const cancel = vi.spyOn(window, 'clearTimeout');
    const first = BackgroundImages.preloadImageUrl('/retry');
    const duplicate = BackgroundImages.preloadImageUrl('/retry');
    expect(duplicate).toBe(first);
    expect(schedule).toHaveBeenCalledExactlyOnceWith(expect.any(Function), BackgroundImages.IMAGE_LOAD_TIMEOUT_MS);
    const deadline = schedule.mock.results[0].value;
    await vi.advanceTimersByTimeAsync(BackgroundImages.IMAGE_LOAD_TIMEOUT_MS);
    expect(await Promise.all([first, duplicate])).toEqual([false, false]);
    expect(cancel).toHaveBeenCalledWith(deadline);
    expect(requests[0]).toMatchObject({ onload: null, onerror: null });
    schedule.mockClear();
    const next = BackgroundImages.preloadImageUrl('/retry');
    expect(schedule).toHaveBeenCalledExactlyOnceWith(expect.any(Function), BackgroundImages.IMAGE_LOAD_TIMEOUT_MS);
    const retryDeadline = schedule.mock.results[0].value;
    expect(retryDeadline).not.toBe(deadline);
    expect(requests).toHaveLength(2);
    requests[1].onload!(new Event('load'));
    expect(await next).toBe(true);
    expect(cancel).toHaveBeenCalledWith(retryDeadline);
    expect(requests[1]).toMatchObject({ onload: null, onerror: null });
  });

  it('returns the fallback once and ignores an image that finishes after the deadline', async () => {
    vi.useFakeTimers();
    let finish!: (value: string) => void;
    const timeout = vi.fn();
    const result = BackgroundImages.withImageLoadTimeout(new Promise<string>(resolve => { finish = resolve; }), 'fallback', timeout);
    await vi.advanceTimersByTimeAsync(BackgroundImages.IMAGE_LOAD_TIMEOUT_MS);
    expect(await result).toBe('fallback');
    finish('late');
    await Promise.resolve();
    expect(await result).toBe('fallback');
    expect(timeout).toHaveBeenCalledOnce();
    const schedule = vi.spyOn(window, 'setTimeout');
    const cancel = vi.spyOn(window, 'clearTimeout');
    const failed = BackgroundImages.withImageLoadTimeout(Promise.reject(new Error('offline')), false, timeout);
    expect(schedule).toHaveBeenCalledExactlyOnceWith(expect.any(Function), BackgroundImages.IMAGE_LOAD_TIMEOUT_MS);
    expect(await failed).toBe(false);
    expect(cancel).toHaveBeenCalledWith(schedule.mock.results[0].value);
    await vi.advanceTimersByTimeAsync(BackgroundImages.IMAGE_LOAD_TIMEOUT_MS);
    expect(timeout).toHaveBeenCalledOnce();
  });

  it('rechecks visibility after slow movement and drops detached requests on final release', () => {
    vi.useFakeTimers();
    const doc = document.implementation.createHTMLDocument();
    const container = doc.createElement('div'), cover = doc.createElement('div');
    doc.body.append(container);
    container.append(cover);
    const resume = vi.fn();
    const image = { resume, visible: () => false };
    let time = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => time);
    BackgroundImages.listen(doc);
    try {
      BackgroundImages.onScroll(new Event('scroll'));
      BackgroundImages.onScrollEnd(new Event('scrollend'));
      doc.dispatchEvent(new Event('scroll'));
      container.dispatchEvent(new Event('scrollend'));
      container.dispatchEvent(new Event('scroll'));
      BackgroundImages.defer(cover, image);
      time += 20;
      container.scrollTop = 9;
      container.dispatchEvent(new Event('scroll'));
      expect(resume).toHaveBeenCalledExactlyOnceWith(false);
      time += 20;
      container.scrollTop += 15;
      container.dispatchEvent(new Event('scroll'));
      expect(BackgroundImages.defer(cover, image)).toBeUndefined();
      time += 150;
      container.dispatchEvent(new Event('scroll'));
      expect(BackgroundImages.defer(cover, image)).toBeTypeOf('function');
    } finally { BackgroundImages.release(); }
    vi.runAllTimers();
    expect(resume).toHaveBeenCalledOnce();
    expect(container.hasAttribute('data-lazy-image-scroll-fast')).toBe(false);
  });

  it('keeps waiting images alive for the remaining view and cancels other containers on last release', async () => {
    vi.useFakeTimers();
    const doc = document.implementation.createHTMLDocument();
    const first = doc.createElement('section'), second = doc.createElement('section');
    doc.body.append(first, second);
    const shown = vi.fn(), detached = vi.fn();
    BackgroundImages.listen(doc);
    BackgroundImages.listen(doc);
    try {
      try {
        first.dispatchEvent(new Event('scroll'));
        second.dispatchEvent(new Event('scroll'));
        BackgroundImages.defer(first, { visible: () => true, resume: shown });
        BackgroundImages.defer(second, { visible: () => true, resume: detached });
      } finally { BackgroundImages.release(); }
      first.dispatchEvent(new Event('scrollend'));
      expect(shown).toHaveBeenCalledExactlyOnceWith(true);
      expect(second.hasAttribute('data-lazy-image-scroll-fast')).toBe(true);
    } finally { BackgroundImages.release(); }
    await vi.advanceTimersByTimeAsync(200);
    expect(second.hasAttribute('data-lazy-image-scroll-fast')).toBe(false);
    expect(detached).not.toHaveBeenCalled();
    expect(shown).toHaveBeenCalledOnce();
  });

  it('accepts absent metadata and validates location length separately from captions', () => {
    const details = JSON.parse('{"one":{"id":"image"}}');
    expect(normalizeImageDetails(details, ['one'])).toEqual({ one: { id: 'image', caption: '', location: '' } });
    const location = 'x'.repeat(240);
    const valid = { one: { caption: '', location } };
    expect(normalizeImageDetails(valid, ['one'])).toEqual(valid);
    expect(() => normalizeImageDetails({ one: { caption: '', location: location + 'x' } }, ['one'])).toThrow('allowed length');
  });
});

describe('visible image bounds', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it.each(['X', 'Y'] as const)('keeps content on the visible axis when only overflow%s clips', axis => {
    const panel = document.createElement('section');
    const image = document.createElement('div');
    panel.append(image);
    panel.style.overflowX = axis === 'X' ? 'clip' : 'visible';
    panel.style.overflowY = axis === 'Y' ? 'clip' : 'visible';
    panel.getBoundingClientRect = () => new DOMRect(10, 10, 30, 30);
    image.getBoundingClientRect = () => axis === 'X' ? new DOMRect(20, 70, 10, 10) : new DOMRect(70, 20, 10, 10);
    expect(BackgroundImages.isVisible(image)).toBe(true);
    image.getBoundingClientRect = () => new DOMRect(70, 70, 10, 10);
    expect(BackgroundImages.isVisible(image)).toBe(false);
  });

  it('uses the document size when the window is not yet measured and rejects a collapsed viewport', () => {
    vi.stubGlobal('innerWidth', 0);
    vi.stubGlobal('innerHeight', 0);
    const image = document.createElement('div');
    image.getBoundingClientRect = () => new DOMRect(10, 10, 15, 15);
    const width = vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(50);
    const height = vi.spyOn(document.documentElement, 'clientHeight', 'get').mockReturnValue(50);
    expect(BackgroundImages.isVisible(image)).toBe(true);
    width.mockReturnValue(0);
    height.mockReturnValue(0);
    expect(BackgroundImages.isVisible(image)).toBe(false);
  });
});
