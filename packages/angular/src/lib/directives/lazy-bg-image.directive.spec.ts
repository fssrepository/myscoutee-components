import { BackgroundImages } from '../../../../common/src/lib/foundation/media/background-images';
import { describe, expect, it, vi } from 'vitest';
import { LazyBgImageDirective } from '@fssrepository/myscoutee-components';

function background(enabled: boolean, loaded = false) {
  const element = document.createElement('div');
  if (loaded) {
    element.style.backgroundImage = 'url("/ready.jpg")';
    element.classList.add('lazy-bg-loaded');
  }
  const instance = Object.assign(Object.create(LazyBgImageDirective.prototype), {
    appLazyImageEnabled: enabled, isViewReady: true,
    currentUrl: '/ready.jpg', appliedUrl: loaded ? '/ready.jpg' : null, hasLoaded: loaded,
    elementRef: { nativeElement: element },
    loadingClass: 'lazy-bg-loading', loadedClass: 'lazy-bg-loaded', errorClass: 'lazy-bg-error',
    renderer: {
      addClass: (el: HTMLElement, name: string) => el.classList.add(name),
      removeClass: (el: HTMLElement, name: string) => el.classList.remove(name),
      removeStyle: (el: HTMLElement, name: string) => el.style.removeProperty(name),
      setStyle: (el: HTMLElement, name: string, value: string) => el.style.setProperty(name, value)
    },
    disconnectObserver: vi.fn(), cancelBackgroundVisibilityCheck: vi.fn(),
    renderedImageUrl: (url: string) => url,
    loadRenderableUrl: vi.fn(async () => '/ready.jpg'),
    imageFallbackUrl: () => '/fallback.svg'
  });
  return { instance, element };
}

describe('retained view background images', () => {
  it('does not start an inactive view image request, including a queued observer callback', () => {
    const { instance } = background(false);
    instance.setupObserver();
    instance.loadBackgroundUrl('/ready.jpg');
    expect(instance.loadRenderableUrl).not.toHaveBeenCalled();
    expect(instance.disconnectObserver).toHaveBeenCalledOnce();
    expect(instance.cancelBackgroundVisibilityCheck).toHaveBeenCalledOnce();
  });

  it('retains a loaded image through hide/show without restoring its spinner or requesting it again', () => {
    const { instance, element } = background(false, true);
    const original = element.style.backgroundImage;
    instance.setupObserver();
    expect(element.classList.contains('lazy-bg-suspended')).toBe(true);
    expect(element.style.backgroundImage).toBe(original);
    instance.appLazyImageEnabled = true;
    instance.setupObserver();
    instance.loadBackgroundUrl('/ready.jpg');
    expect(element.classList.contains('lazy-bg-suspended')).toBe(false);
    expect(element.style.backgroundImage).toBe(original);
    expect(element.classList.contains('lazy-bg-loaded')).toBe(true);
    expect(element.classList.contains('lazy-bg-loading')).toBe(false);
    expect(instance.loadRenderableUrl).not.toHaveBeenCalled();
  });

  it('keeps an in-flight photo suspended when its card becomes a hidden preview', async () => {
    const { instance, element } = background(true);
    instance.loadBackgroundUrl('/ready.jpg');
    instance.appLazyImageEnabled = false;
    instance.setupObserver();
    await vi.waitFor(() => expect(element.classList.contains('lazy-bg-loaded')).toBe(true));
    expect(element.classList.contains('lazy-bg-suspended')).toBe(true);
    expect(element.classList.contains('lazy-bg-loading')).toBe(false);
    expect(element.style.backgroundImage).toContain('/ready.jpg');
    instance.appLazyImageEnabled = true;
    instance.setupObserver();
    instance.loadBackgroundUrl('/ready.jpg');
    expect(element.classList.contains('lazy-bg-suspended')).toBe(false);
    expect(instance.loadRenderableUrl).toHaveBeenCalledOnce();
  });

  it('does not show the previous row image when an inactive view receives a different row', () => {
    const { instance, element } = background(false, true);
    instance.currentUrl = '/next.jpg';
    instance.hasLoaded = false;
    instance.setupObserver();
    expect(element.style.backgroundImage).toBe('');
    expect(element.classList.contains('lazy-bg-loaded')).toBe(false);
    expect(instance.loadRenderableUrl).not.toHaveBeenCalled();
  });

  it('finishes the loader when a newly activated image completes', async () => {
    const { instance, element } = background(true);
    element.classList.add('lazy-bg-loading');
    instance.loadBackgroundUrl('/ready.jpg');
    await vi.waitFor(() => expect(element.classList.contains('lazy-bg-loaded')).toBe(true));
    expect(element.classList.contains('lazy-bg-loading')).toBe(false);
  });

  it('finishes the loader with the existing fallback when the request fails', async () => {
    const { instance, element } = background(true);
    instance.loadRenderableUrl = vi.fn(async () => null);
    element.classList.add('lazy-bg-loading');
    instance.loadBackgroundUrl('/ready.jpg');
    await vi.waitFor(() => expect(element.classList.contains('lazy-bg-error')).toBe(true));
    expect(element.classList.contains('lazy-bg-loading')).toBe(false);
    expect(element.style.backgroundImage).toContain('/fallback.svg');
  });
});

describe('background request lifecycle', () => {
  it('paints a retained cached image without observing or measuring it again', () => {
    const observe = vi.fn();
    const url = '/cached-retained-atlas.webp';
    vi.stubGlobal('IntersectionObserver', class { observe = observe; disconnect = vi.fn(); });
    try {
      BackgroundImages.loadedUrls.add(url);
      const { instance, element } = background(true);
      instance.currentUrl = url;
      instance.appLazyImageRetainLoaded = true;
      instance.appLazyImagePriority = 'high';
      instance.isElementWithinPreloadRange = vi.fn(() => true);
      instance.scheduleVisibleBackgroundLoad = vi.fn();
      instance.setupObserver();
      expect(element.style.backgroundImage).toContain(url);
      expect(element.classList.contains('lazy-bg-loaded')).toBe(true);
      expect(observe).not.toHaveBeenCalled();
      expect(instance.isElementWithinPreloadRange).not.toHaveBeenCalled();
      expect(instance.scheduleVisibleBackgroundLoad).not.toHaveBeenCalled();
      expect(instance.loadRenderableUrl).not.toHaveBeenCalled();
    } finally {
      BackgroundImages.loadedUrls.delete(url);
      vi.unstubAllGlobals();
    }
  });

  it('keeps observing a suspended retained image until it becomes visible again', () => {
    const observe = vi.fn();
    vi.stubGlobal('IntersectionObserver', class { observe = observe; disconnect = vi.fn(); });
    try {
      const { instance, element } = background(true, true);
      instance.appLazyImageRetainLoaded = true;
      element.classList.add('lazy-bg-suspended');
      instance.scheduleVisibleBackgroundLoad = vi.fn();
      instance.setupObserver();
      expect(observe).toHaveBeenCalledWith(element);
      expect(element.classList.contains('lazy-bg-suspended')).toBe(true);
      expect(instance.loadRenderableUrl).not.toHaveBeenCalled();
    } finally { vi.unstubAllGlobals(); }
  });

  it('starts a visible priority card before the observer callback, retaining offscreen and inactive deferral', () => {
    vi.stubGlobal('IntersectionObserver', class {
      observe = vi.fn();
      disconnect = vi.fn();
    });
    try {
      for (const [enabled, visible] of [[true, true], [true, false], [false, true]]) {
        const { instance } = background(enabled);
        instance.currentUrl = `/priority-visibility-${enabled}-${visible}.webp`;
        instance.appLazyImagePriority = 'high';
        instance.scheduleVisibleBackgroundLoad = vi.fn();
        instance.isElementWithinPreloadRange = () => visible;
        instance.setupObserver();
        expect(instance.loadRenderableUrl).toHaveBeenCalledTimes(enabled && visible ? 1 : 0);
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('sets request priority before src and shares the same atlas request with ordinary cards', async () => {
    const requests: { url: string; priority: string }[] = [];
    vi.stubGlobal('Image', class {
      fetchPriority = 'auto';
      onload: (() => void) | null = null;
      decode = () => Promise.resolve();
      set src(url: string) {
        requests.push({ url, priority: this.fetchPriority });
        queueMicrotask(() => this.onload?.());
      }
    });
    try {
      const url = '/priority-shared-atlas.webp';
      const priority = LazyBgImageDirective.preloadImageUrl(url, { fetchPriority: 'high' });
      const ordinary = LazyBgImageDirective.preloadImageUrl(url);
      expect(await priority).toBe(true);
      expect(await ordinary).toBe(true);
      expect(await LazyBgImageDirective.preloadImageUrl(url)).toBe(true);
      expect(requests).toEqual([{ url, priority: 'high' }]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('does not restart an in-flight request on repeated observer callbacks', async () => {
    const { instance, element } = background(true);
    instance.loadBackgroundUrl('/ready.jpg');
    instance.loadBackgroundUrl('/ready.jpg');
    expect(instance.loadRenderableUrl).toHaveBeenCalledOnce();
    expect(element.classList.contains('lazy-bg-loading')).toBe(true);
    await vi.waitFor(() => expect(element.classList.contains('lazy-bg-loaded')).toBe(true));
    expect(element.classList.contains('lazy-bg-loading')).toBe(false);
  });

  it('does not measure visibility again after the observer has started the request', async () => {
    vi.useFakeTimers();
    let notify!: IntersectionObserverCallback;
    vi.stubGlobal('IntersectionObserver', class {
      constructor(callback: IntersectionObserverCallback) { notify = callback; }
      observe = vi.fn();
      disconnect = vi.fn();
    });
    try {
      const { instance } = background(true);
      instance.cancelBackgroundVisibilityCheck = LazyBgImageDirective.prototype['cancelBackgroundVisibilityCheck'];
      instance.isElementWithinPreloadRange = vi.fn(() => true);
      instance.observeBackgroundVisibility('/ready.jpg');
      notify([{ isIntersecting: true }] as IntersectionObserverEntry[], {} as IntersectionObserver);
      vi.advanceTimersByTime(0);
      expect(instance.loadRenderableUrl).toHaveBeenCalledOnce();
      expect(instance.isElementWithinPreloadRange).not.toHaveBeenCalled();
      await Promise.resolve();
      await Promise.resolve();
    } finally {
      vi.clearAllTimers();
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });

  it('does not animate a spinner while an offscreen image waits for intersection', () => {
    const observe = vi.fn();
    vi.stubGlobal('IntersectionObserver', class {
      observe = observe;
      disconnect = vi.fn();
    });
    try {
      const { instance, element } = background(true);
      instance.currentUrl = '/not-yet-visible.jpg';
      instance.scheduleVisibleBackgroundLoad = vi.fn();
      instance.setupObserver();
      expect(observe).toHaveBeenCalledWith(element);
      expect(element.classList.contains('lazy-bg-loading')).toBe(false);
      expect(instance.loadRenderableUrl).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('fast-scroll image deferral', () => {
  it('skips requests and spinners during a fling, then loads only images still visible', () => {
    const root = document.createElement('div');
    const passed = background(true);
    const visible = background(true);
    const ready = background(true, true);
    root.append(passed.element, visible.element, ready.element);
    passed.instance.isElementWithinPreloadRange = () => false;
    passed.instance.setupObserver = vi.fn();
    visible.instance.isElementWithinPreloadRange = () => true;
    const readyStyle = ready.element.style.backgroundImage;
    const event = { target: root } as unknown as Event;
    try {
      BackgroundImages.onScroll(event);
      passed.instance.loadBackgroundUrl('/ready.jpg');
      visible.instance.loadBackgroundUrl('/ready.jpg');
      for (const image of [passed, visible]) {
        expect(image.instance.loadRenderableUrl).not.toHaveBeenCalled();
        expect(image.element.classList.contains('lazy-bg-loading')).toBe(false);
      }
      expect(root.hasAttribute('data-lazy-image-scroll-fast')).toBe(true);
      BackgroundImages.onScrollEnd(event);
      expect(passed.instance.loadRenderableUrl).not.toHaveBeenCalled();
      expect(passed.instance.setupObserver).toHaveBeenCalledOnce();
      expect(visible.instance.loadRenderableUrl).toHaveBeenCalledOnce();
      expect(ready.element.style.backgroundImage).toBe(readyStyle);
      expect(ready.element.classList.contains('lazy-bg-loaded')).toBe(true);
      expect(root.hasAttribute('data-lazy-image-scroll-fast')).toBe(false);
    } finally {
      BackgroundImages.onScrollEnd(event);
    }
  });

  it('resumes at slow scroll speed without waiting for scrollend', () => {
    const root = document.createElement('div');
    const image = background(true);
    root.append(image.element);
    image.instance.isElementWithinPreloadRange = () => true;
    const event = { target: root } as unknown as Event;
    const clock = vi.spyOn(performance, 'now').mockReturnValueOnce(100).mockReturnValueOnce(120);
    try {
      BackgroundImages.onScroll(event);
      image.instance.loadBackgroundUrl('/ready.jpg');
      root.scrollTop = 5;
      BackgroundImages.onScroll(event);
      expect(image.instance.loadRenderableUrl).toHaveBeenCalledOnce();
      expect(root.hasAttribute('data-lazy-image-scroll-fast')).toBe(false);
    } finally {
      BackgroundImages.onScrollEnd(event);
      clock.mockRestore();
    }
  });
});

describe('cached image paint visibility', () => {
  it('reuses another atlas slice cache immediately during a fast scroll', () => {
    const root = document.createElement('div');
    const { instance, element } = background(true);
    root.append(element);
    instance.appLazyImageRetainLoaded = true;
    const url = '/cached-atlas.jpg';
    instance.currentUrl = url;
    BackgroundImages.loadedUrls.add(url);
    const event = { target: root } as unknown as Event;
    try {
      element.classList.add('lazy-bg-suspended');
      BackgroundImages.onScroll(event);
      instance.loadBackgroundUrl(url);
      expect(element.classList.contains('lazy-bg-suspended')).toBe(false);
      expect(element.style.backgroundImage).toContain(url);
      expect(instance.loadRenderableUrl).not.toHaveBeenCalled();
    } finally {
      BackgroundImages.loadedUrls.delete(url);
      BackgroundImages.onScrollEnd(event);
    }
  });

  it('keeps a loaded atlas painted when it leaves and reenters during a fast carousel scroll', () => {
    let callback!: IntersectionObserverCallback;
    vi.stubGlobal('IntersectionObserver', class {
      constructor(handler: IntersectionObserverCallback) { callback = handler; }
      observe = vi.fn();
      disconnect = vi.fn();
    });
    const root = document.createElement('div');
    const { instance, element } = background(true);
    const url = '/retained-carousel-inflight.webp';
    instance.currentUrl = url;
    root.append(element);
    instance.appLazyImageRetainLoaded = true;
    instance.scheduleVisibleBackgroundLoad = vi.fn();
    const event = { target: root } as unknown as Event;
    try {
      instance.setupObserver();
      instance.applyBackground(url);
      callback([{ isIntersecting: false } as IntersectionObserverEntry], {} as IntersectionObserver);
      expect(element.classList.contains('lazy-bg-suspended')).toBe(false);
      BackgroundImages.onScroll(event);
      callback([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver);
      expect(element.classList.contains('lazy-bg-suspended')).toBe(false);
      expect(element.classList.contains('lazy-bg-loading')).toBe(false);
      expect(element.style.backgroundImage).toContain(url);
      expect(instance.loadRenderableUrl).not.toHaveBeenCalled();
    } finally {
      BackgroundImages.loadedUrls.delete(url);
      BackgroundImages.onScrollEnd(event);
      vi.unstubAllGlobals();
    }
  });

  it('clears offscreen suspension when the first retained atlas load completes', () => {
    const { instance, element } = background(true);
    instance.appLazyImageRetainLoaded = true;
    element.classList.add('lazy-bg-suspended', 'lazy-bg-loading');
    instance.applyBackground('/ready.jpg');
    expect(element.classList.contains('lazy-bg-suspended')).toBe(false);
    expect(element.classList.contains('lazy-bg-loading')).toBe(false);
    expect(element.style.backgroundImage).toContain('/ready.jpg');
  });

  it('keeps a visible cached image unchanged and reveals an entering cached image only after the fling', () => {
    const root = document.createElement('div');
    const visible = background(true, true);
    const entering = background(true, true);
    root.append(visible.element, entering.element);
    entering.element.classList.add('lazy-bg-suspended');
    entering.instance.isElementWithinPreloadRange = () => true;
    const paint = vi.spyOn(entering.instance.renderer, 'setStyle');
    const event = { target: root } as unknown as Event;
    try {
      BackgroundImages.onScroll(event);
      visible.instance.loadBackgroundUrl('/ready.jpg');
      entering.instance.loadBackgroundUrl('/ready.jpg');
      expect(visible.element.classList.contains('lazy-bg-suspended')).toBe(false);
      expect(entering.element.classList.contains('lazy-bg-suspended')).toBe(true);
      BackgroundImages.onScrollEnd(event);
      entering.instance.loadBackgroundUrl('/ready.jpg');
      expect(entering.element.classList.contains('lazy-bg-suspended')).toBe(false);
      expect(entering.element.classList.contains('lazy-bg-loading')).toBe(false);
      expect(entering.instance.loadRenderableUrl).not.toHaveBeenCalled();
      expect(visible.instance.loadRenderableUrl).not.toHaveBeenCalled();
      expect(paint).not.toHaveBeenCalled();
    } finally {
      BackgroundImages.onScrollEnd(event);
    }
  });

  it('suspends only after leaving the viewport and restores the same cached URL on reentry', () => {
    let callback!: IntersectionObserverCallback;
    vi.stubGlobal('IntersectionObserver', class {
      constructor(handler: IntersectionObserverCallback) { callback = handler; }
      observe = vi.fn();
      disconnect = vi.fn();
    });
    try {
      const { instance, element } = background(true, true);
      instance.scheduleVisibleBackgroundLoad = vi.fn();
      const url = element.style.backgroundImage;
      instance.setupObserver();
      callback([{ isIntersecting: false } as IntersectionObserverEntry], {} as IntersectionObserver);
      expect(element.classList.contains('lazy-bg-suspended')).toBe(true);
      expect(element.style.backgroundImage).toBe(url);
      callback([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver);
      expect(element.classList.contains('lazy-bg-suspended')).toBe(false);
      expect(element.style.backgroundImage).toBe(url);
      expect(instance.loadRenderableUrl).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('recycling an active background view', () => {
  it('clears the previous row immediately even while the next row is waiting for intersection', () => {
    const { instance, element } = background(true, true);
    instance.observeBackgroundVisibility = vi.fn();
    instance.currentUrl = '/other-row.jpg';
    instance.hasLoaded = false;
    instance.setupObserver();
    expect(element.style.backgroundImage).toBe('');
    expect(element.classList.contains('lazy-bg-loaded')).toBe(false);
    expect(instance.observeBackgroundVisibility).toHaveBeenCalledWith('/other-row.jpg');
  });

  it('ignores a queued callback and late network response for a replaced row', async () => {
    const { instance, element } = background(true);
    let resolve!: (url: string) => void;
    instance.loadRenderableUrl = vi.fn(() => new Promise<string>(done => { resolve = done; }));
    instance.loadBackgroundUrl('/ready.jpg');
    instance.currentUrl = '/replacement.jpg';
    instance.observeBackgroundVisibility = vi.fn();
    instance.setupObserver();
    instance.loadBackgroundUrl('/ready.jpg');
    resolve('/ready.jpg');
    await vi.waitFor(() => expect(instance.pendingUrl).toBeNull());
    expect(instance.loadRenderableUrl).toHaveBeenCalledOnce();
    expect(element.style.backgroundImage).toBe('');
    expect(element.classList.contains('lazy-bg-loading')).toBe(false);
  });
});
