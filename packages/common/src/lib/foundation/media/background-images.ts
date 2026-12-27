interface DeferredImage {
  visible: () => boolean;
  resume: (visible: boolean) => void;
}

interface LazyImageScrollState {
  element: Element;
  x: number;
  y: number;
  time: number;
  fast: boolean;
  timer?: ReturnType<typeof setTimeout>;
  deferred: Set<DeferredImage>;
}

// Share the browser request, visibility and fast-scroll policy. Each view
// owns its observer, fallback choice and paint state.
export class BackgroundImages {
  static readonly IMAGE_LOAD_TIMEOUT_MS = 3000;
  private static scrollUsers = 0;
  private static scrollDocument: Document | null = null;
  private static scrollStates = new WeakMap<EventTarget, LazyImageScrollState>();
  private static readonly activeScrollStates = new Set<LazyImageScrollState>();
  static readonly onScroll = (event: Event): void => {
    const target = event.target;
    if (!target) return;
    const element = target instanceof Document ? target.scrollingElement : target as HTMLElement;
    if (!element) return;
    const now = performance.now();
    let state = BackgroundImages.scrollStates.get(target);
    if (!state) {
      state = { element, x: element.scrollLeft, y: element.scrollTop, time: now, fast: true,
        deferred: new Set() };
      BackgroundImages.scrollStates.set(target, state);
    } else {
      const elapsed = now - state.time;
      const distance = Math.hypot(element.scrollLeft - state.x, element.scrollTop - state.y);
      // First movement after idle waits for the next sample. Slow scrolling
      // then resumes; hysteresis avoids flickering photos near the 1px/ms threshold.
      state.fast = elapsed <= 0 || elapsed > 120 || distance / elapsed > (state.fast ? .5 : 1);
      state.x = element.scrollLeft;
      state.y = element.scrollTop;
      state.time = now;
    }
    if (state.element.hasAttribute('data-lazy-image-scroll-fast') !== state.fast) {
      state.element.toggleAttribute('data-lazy-image-scroll-fast', state.fast);
    }
    clearTimeout(state.timer);
    BackgroundImages.activeScrollStates.add(state);
    state.timer = setTimeout(() => BackgroundImages.finishScroll(state!), 120);
    if (!state.fast) BackgroundImages.flushDeferredImages(state);
  };
  static readonly onScrollEnd = (event: Event): void => {
    const state = event.target ? BackgroundImages.scrollStates.get(event.target) : null;
    if (state) BackgroundImages.finishScroll(state);
  };

  private static finishScroll(state: LazyImageScrollState): void {
    clearTimeout(state.timer);
    state.timer = undefined;
    state.fast = false;
    state.element.removeAttribute('data-lazy-image-scroll-fast');
    this.activeScrollStates.delete(state);
    this.flushDeferredImages(state);
  }

  private static flushDeferredImages(state: LazyImageScrollState): void {
    // Read every current rectangle before any view resumes rendering.
    const images = [...state.deferred].map(image => ({ image, visible: image.visible() }));
    state.deferred.clear();
    for (const {image, visible} of images) image.resume(visible);
  }

  static defer(element: HTMLElement, image: DeferredImage): (() => void) | undefined {
    for (let ancestor: Node | null = element; ancestor; ancestor = ancestor.parentNode) {
      const state = this.scrollStates.get(ancestor);
      if (state?.fast) {
        state.deferred.add(image);
        return () => state.deferred.delete(image);
      }
    }
    return undefined;
  }

  static listen(document: Document): void {
    if (BackgroundImages.scrollUsers++ === 0) {
      BackgroundImages.scrollDocument = document;
      document.addEventListener('scroll', BackgroundImages.onScroll, { capture: true, passive: true });
      document.addEventListener('scrollend', BackgroundImages.onScrollEnd, { capture: true, passive: true });
    }
  }

  static release(): void {
    if (--BackgroundImages.scrollUsers === 0) {
      const document = BackgroundImages.scrollDocument;
      document?.removeEventListener('scroll', BackgroundImages.onScroll, true);
      document?.removeEventListener('scrollend', BackgroundImages.onScrollEnd, true);
      for (const state of BackgroundImages.activeScrollStates) {
        clearTimeout(state.timer);
        state.element.removeAttribute('data-lazy-image-scroll-fast');
        state.deferred.clear();
      }
      BackgroundImages.activeScrollStates.clear();
      BackgroundImages.scrollStates = new WeakMap();
      BackgroundImages.scrollDocument = null;
    }
  }

  static readonly loadedUrls = new Set<string>();
  private static readonly loadingPromises = new Map<string, Promise<boolean>>();

  static preloadImageUrl(url: string | null | undefined, options: {
    crossOrigin?: string | null;
    fetchPriority?: 'auto' | 'high' | 'low';
  } = {}): Promise<boolean> {
    const normalizedUrl = `${url ?? ''}`.trim();
    if (!normalizedUrl) {
      return Promise.resolve(false);
    }
    const cacheKey = options.crossOrigin === undefined
      ? normalizedUrl
      : `${options.crossOrigin ?? ''}:${normalizedUrl}`;
    if (BackgroundImages.loadedUrls.has(cacheKey)) {
      return Promise.resolve(true);
    }

    const existingPromise = BackgroundImages.loadingPromises.get(cacheKey);
    if (existingPromise) {
      // The in-flight request already owns its deadline and cache cleanup.
      return existingPromise;
    }

    const loadingPromise = new Promise<boolean>(resolve => {
      const img = new Image();
      let isSettled = false;
      const finish = (loaded: boolean): void => {
        if (isSettled) {
          return;
        }
        isSettled = true;
        window.clearTimeout(timeoutId);
        img.onload = null;
        img.onerror = null;
        if (loaded) {
          BackgroundImages.loadedUrls.add(cacheKey);
        }
        BackgroundImages.loadingPromises.delete(cacheKey);
        resolve(loaded);
      };
      const timeoutId = window.setTimeout(
        () => finish(false),
        BackgroundImages.IMAGE_LOAD_TIMEOUT_MS
      );
      if (options.crossOrigin !== undefined) {
        img.crossOrigin = options.crossOrigin ?? '';
      }
      img.onload = () => {
        const decodePromise = typeof img.decode === 'function'
          ? img.decode().catch(() => undefined)
          : Promise.resolve();
        void decodePromise.then(() => finish(true));
      };
      img.onerror = () => finish(false);
      img.decoding = 'async';
      img.loading = 'eager';
      img.fetchPriority = options.fetchPriority ?? 'auto';
      img.src = normalizedUrl;
    });

    BackgroundImages.loadingPromises.set(cacheKey, loadingPromise);
    return loadingPromise;
  }

  static withImageLoadTimeout<T>(
    promise: Promise<T>,
    fallbackValue: T,
    onTimeout?: () => void
  ): Promise<T> {
    return new Promise<T>(resolve => {
      let isSettled = false;
      const finish = (value: T): void => {
        if (isSettled) {
          return;
        }
        isSettled = true;
        window.clearTimeout(timeoutId);
        resolve(value);
      };
      const timeoutId = window.setTimeout(() => {
        onTimeout?.();
        finish(fallbackValue);
      }, BackgroundImages.IMAGE_LOAD_TIMEOUT_MS);
      promise.then(finish, () => finish(fallbackValue));
    });
  }

  static isVisible(element: HTMLElement): boolean {
    const rect = element.getBoundingClientRect();
    let left = Math.max(0, rect.left);
    let top = Math.max(0, rect.top);
    let right = Math.min(rect.right, window.innerWidth || document.documentElement.clientWidth);
    let bottom = Math.min(rect.bottom, window.innerHeight || document.documentElement.clientHeight);
    if (right <= left || bottom <= top) return false;

    for (let parent = element.parentElement; parent && parent !== document.documentElement; parent = parent.parentElement) {
      const style = window.getComputedStyle(parent);
      const clipX = this.clipsOverflowValue(style.overflowX);
      const clipY = this.clipsOverflowValue(style.overflowY);
      if (!clipX && !clipY) continue;
      const bounds = parent.getBoundingClientRect();
      if (clipX) {
        left = Math.max(left, bounds.left);
        right = Math.min(right, bounds.right);
      }
      if (clipY) {
        top = Math.max(top, bounds.top);
        bottom = Math.min(bottom, bounds.bottom);
      }
      if (right <= left || bottom <= top) return false;
    }
    return true;
  }

  private static clipsOverflowValue(value: string): boolean {
    return value === 'auto' || value === 'scroll' || value === 'hidden' || value === 'clip';
  }
}
