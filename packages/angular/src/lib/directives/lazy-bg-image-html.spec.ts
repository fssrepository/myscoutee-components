import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { UI_TRANSLATIONS } from '@fssrepository/myscoutee-components/foundation';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BackgroundImages } from '../../../../common/src/lib/foundation/media/background-images';
import { UI_IMAGE_URLS } from '../foundation/media/image-urls';
import { LazyBgImageDirective } from './lazy-bg-image.directive';

@Component({
  standalone: true,
  imports: [LazyBgImageDirective],
  template: `<article [appLazyBgImage]="url()" [appLazyHtmlImages]="html()"
    [appLazyImagePriority]="priority()" [appLazyImageFallback]="fallback()"></article>`
})
class Article {
  readonly html = signal<string | boolean | null>(true);
  readonly url = signal<string | null>(null);
  readonly fallback = signal<string | null>('/no-image.png');
  readonly priority = signal<'auto' | 'high' | 'low'>('auto');
}

describe('LazyBgImageDirective in rendered article content', () => {
  const placeholder = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==';
  const revision = signal(0);
  const resolveSourceUrl = vi.fn();
  const fetchImage = vi.fn();

  beforeEach(() => {
    revision.set(0);
    resolveSourceUrl.mockReset().mockImplementation((url: string) => url.replace(/^asset:/, '/catalog/'));
    fetchImage.mockReset();
    vi.stubGlobal('fetch', fetchImage);
    TestBed.configureTestingModule({ providers: [
      { provide: UI_IMAGE_URLS, useValue: { resolveSourceUrl } },
      { provide: UI_TRANSLATIONS, useValue: { revision, currentLanguage: () => 'hu',
        translate: (key: string, fallback: string) => {
          if (key === 'heading') return revision() === 0 ? 'Első cím' : 'Második cím';
          if (key === 'details') return 'Részletek';
          return fallback;
        }
      } }
    ] });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  function setup() {
    const fixture = TestBed.createComponent(Article);
    const article = fixture.nativeElement.querySelector('article') as HTMLElement;
    return { fixture, host: fixture.componentInstance, article };
  }

  function append(article: HTMLElement, src: string, framed = true) {
    const frame = document.createElement(framed ? 'figure' : 'div');
    const image = document.createElement('img');
    if (src) image.setAttribute('src', src);
    const state = { complete: false, width: 0 };
    Object.defineProperties(image, {
      complete: { get: () => state.complete },
      naturalWidth: { get: () => state.width }
    });
    frame.appendChild(image);
    article.appendChild(frame);
    return { image, frame, state };
  }

  it('resolves lazy sources, shows one indicator per loading frame and removes it on native completion', async () => {
    const { fixture, article } = setup();
    const { frame, image, state } = append(article, placeholder);
    image.dataset['lazySrc'] = ' asset:photo.png ';
    fixture.detectChanges();
    await Promise.resolve();
    expect(image.getAttribute('src')).toBe('/catalog/photo.png');
    expect(image.loading).toBe('lazy');
    expect(image.decoding).toBe('async');
    expect(image.classList.contains('lazy-image-loading')).toBe(true);
    expect(frame.classList.contains('lazy-image-frame-loading')).toBe(true);
    expect(frame.querySelectorAll('.lazy-image-frame-spinner')).toHaveLength(1);
    state.complete = true;
    state.width = 120;
    image.dispatchEvent(new Event('load'));
    await Promise.resolve();
    expect(frame.querySelector('.lazy-image-frame-spinner')).toBeNull();
    expect(frame.classList.contains('lazy-image-frame-loaded')).toBe(true);
    expect(image.classList.contains('lazy-image-loaded')).toBe(true);
    expect(image.classList.contains('lazy-image-loading')).toBe(false);
    expect(fetchImage).not.toHaveBeenCalled();
  });

  it.each(['load', 'error'])('handles native %s events from a photo adopted from an editor document', event => {
    vi.stubGlobal('MutationObserver', undefined);
    const { fixture, article } = setup();
    const editor = document.createElement('iframe');
    article.append(editor);
    const image = editor.contentDocument!.createElement('img');
    image.src = '/editor-photo.png';
    image.alt = 'Portrait';
    const frame = document.createElement('figure');
    frame.append(image);
    article.append(frame);
    fixture.detectChanges();
    expect(frame.querySelector('.lazy-image-frame-spinner')).not.toBeNull();
    image.dispatchEvent(new Event(event));
    expect(frame.querySelector('.lazy-image-frame-spinner')).toBeNull();
    expect(image.getAttribute('src')).toBe(event === 'error' ? '/no-image.png' : '/editor-photo.png');
    expect(image.alt).toBe('Portrait');
    expect(image.classList).toContain('lazy-image-loaded');
  });

  it('wires images inserted after view creation, reuses their rendered source and releases detached frames', async () => {
    const { fixture, article } = setup();
    fixture.detectChanges();
    const { frame, image } = append(article, '/old.jpg', false);
    await vi.waitFor(() => expect(image.dataset['lazyImageWired']).toBe('true'));
    const spinner = frame.querySelector('.lazy-image-frame-spinner');
    expect(spinner).not.toBeNull();
    image.setAttribute('data-lazy-src', 'asset:new.jpg');
    await vi.waitFor(() => expect(image.getAttribute('src')).toBe('/catalog/new.jpg'));
    expect(frame.querySelectorAll('.lazy-image-frame-spinner')).toHaveLength(1);
    frame.remove();
    await vi.waitFor(() => expect(frame.querySelector('.lazy-image-frame-spinner')).toBeNull());
  });

  it('preserves explicit loading and decoding on cached images and decodes the editor placeholder source', async () => {
    const { fixture, article } = setup();
    const { image, state, frame } = append(article, placeholder + '#lazy-src=' + encodeURIComponent('asset:cover 1.png'));
    image.setAttribute('loading', 'eager');
    image.setAttribute('decoding', 'sync');
    state.complete = true;
    state.width = 24;
    fixture.detectChanges();
    expect(image.getAttribute('src')).toBe('/catalog/cover 1.png');
    expect(image.getAttribute('loading')).toBe('eager');
    expect(image.getAttribute('decoding')).toBe('sync');
    expect(image.classList.contains('lazy-image-loaded')).toBe(true);
    expect(frame.querySelector('.lazy-image-frame-spinner')).toBeNull();
    image.src = '/replacement.png';
    await vi.waitFor(() => expect(image.dataset['lazyImageSourceUrl']).toBe('/replacement.png'));
  });

  it('keeps a failed photo on the fallback across article edits until the author supplies another source', async () => {
    const { fixture, article } = setup();
    const { image, frame } = append(article, '/missing.png');
    image.alt = 'Portrait';
    fixture.detectChanges();
    image.dispatchEvent(new Event('error'));
    expect(image.getAttribute('src')).toBe('/no-image.png');
    expect(image.alt).toBe('Portrait');
    expect(image.dataset['lazyImageOriginalSrc']).toBe('/missing.png');
    expect(frame.classList.contains('lazy-image-frame-fallback-active')).toBe(true);
    image.dispatchEvent(new Event('error'));
    const inserted = append(article, '/second.png');
    await vi.waitFor(() => expect(inserted.image.dataset['lazyImageWired']).toBe('true'));
    expect(image.getAttribute('src')).toBe('/no-image.png');
    expect(image.classList.contains('lazy-image-fallback-active')).toBe(true);
    image.setAttribute('src', '/replacement.png');
    await vi.waitFor(() => expect(image.dataset['lazyImageManagedSrc']).toBe('/replacement.png'));
    expect(image.getAttribute('src')).toBe('/replacement.png');
    expect(image.classList.contains('lazy-image-fallback-active')).toBe(false);
    expect(image.classList.contains('lazy-image-loading')).toBe(true);
  });

  it('uses the existing default artwork and alt text for a missing or empty placeholder', () => {
    vi.stubGlobal('MutationObserver', undefined);
    const { fixture, host, article } = setup();
    host.fallback.set(null);
    const empty = append(article, '');
    const unfilled = append(article, placeholder);
    fixture.detectChanges();
    for (const { image } of [empty, unfilled]) {
      expect(image.getAttribute('src')).toMatch(/^data:image\/svg\+xml/);
      expect(image.alt).toBe('No image');
      expect(image.classList.contains('lazy-image-fallback-active')).toBe(true);
    }
  });

  it('stops stalled images at the deadline, accepts completed images and leaves detached content untouched', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('MutationObserver', undefined);
    const { fixture, article } = setup();
    const slow = append(article, '/slow.jpg');
    const ready = append(article, '/complete.jpg');
    const gone = append(article, '/gone.jpg');
    fixture.detectChanges();
    gone.frame.remove();
    ready.state.complete = true;
    ready.state.width = 80;
    await vi.advanceTimersByTimeAsync(BackgroundImages.IMAGE_LOAD_TIMEOUT_MS);
    expect(slow.image.getAttribute('src')).toBe('/no-image.png');
    expect(slow.frame.querySelector('.lazy-image-frame-spinner')).toBeNull();
    expect(ready.image.getAttribute('src')).toBe('/complete.jpg');
    expect(ready.image.classList.contains('lazy-image-loaded')).toBe(true);
    expect(gone.image.getAttribute('src')).toBe('/gone.jpg');
  });

  it('gives a replacement photo its own deadline when an illustration is still being prepared without mutation events', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('MutationObserver', undefined);
    fetchImage.mockResolvedValue({ ok: false, status: 404 });
    const { fixture, article } = setup();
    const { image, frame } = append(article, '/pending-illustration.svg');
    image.dataset['i18nSvg'] = 'true';
    fixture.detectChanges();
    expect(frame.querySelector('.lazy-image-frame-spinner')).not.toBeNull();
    const deadline = BackgroundImages.IMAGE_LOAD_TIMEOUT_MS;
    await vi.advanceTimersByTimeAsync(deadline - 1);
    image.src = '/new-illustration.jpg';
    await vi.advanceTimersByTimeAsync(1);
    expect(image.getAttribute('src')).toBe('/new-illustration.jpg');
    expect(image.classList).toContain('lazy-image-loading');
    await vi.advanceTimersByTimeAsync(deadline);
    expect(image.getAttribute('src')).toBe('/no-image.png');
    expect(frame.querySelector('.lazy-image-frame-spinner')).toBeNull();
  });

  it('does not replace a cleared illustration with fallback art when the original deadline expires', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('MutationObserver', undefined);
    fetchImage.mockResolvedValue({ ok: false, status: 404 });
    const { fixture, article } = setup();
    const { image } = append(article, '/removable-illustration.svg');
    fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(1);
    image.removeAttribute('src');
    await vi.advanceTimersByTimeAsync(BackgroundImages.IMAGE_LOAD_TIMEOUT_MS);
    expect(image.hasAttribute('src')).toBe(false);
    image.src = '/updated-illustration.png';
    image.dispatchEvent(new Event('load'));
    expect(image.classList).toContain('lazy-image-loaded');
    expect(image.classList.contains('lazy-image-fallback-active')).toBe(false);
  });

  it('disposes of a preview before its first render without releasing another article’s image listeners', () => {
    const { fixture } = setup();
    fixture.detectChanges();
    const release = vi.spyOn(BackgroundImages, 'release');
    const preview = setup();
    preview.fixture.destroy();
    expect(release).not.toHaveBeenCalled();
    fixture.destroy();
    expect(release).toHaveBeenCalledOnce();
  });

  it.each([false, 'false', ' 0 ', '', null])('detaches handlers and clears timers when HTML mode changes to %s', async mode => {
    vi.useFakeTimers();
    const { fixture, host, article } = setup();
    const { image, frame } = append(article, '/deferred.jpg');
    fixture.detectChanges();
    expect(frame.querySelector('.lazy-image-frame-spinner')).not.toBeNull();
    host.html.set(mode);
    fixture.detectChanges();
    image.dispatchEvent(new Event('error'));
    await vi.advanceTimersByTimeAsync(BackgroundImages.IMAGE_LOAD_TIMEOUT_MS);
    expect(image.getAttribute('src')).toBe('/deferred.jpg');
    expect(image.dataset['lazyImageWired']).toBeUndefined();
    expect(image.classList.contains('lazy-image-loading')).toBe(false);
    expect(frame.querySelector('.lazy-image-frame-spinner')).toBeNull();
  });

  it('does not apply a late error or deadline to images in a destroyed view', async () => {
    vi.useFakeTimers();
    const { fixture, article } = setup();
    const { image } = append(article, '/removed.jpg');
    fixture.detectChanges();
    fixture.destroy();
    image.dispatchEvent(new Event('error'));
    await vi.advanceTimersByTimeAsync(BackgroundImages.IMAGE_LOAD_TIMEOUT_MS);
    expect(image.dataset['lazyImageWired']).toBeUndefined();
    expect(image.getAttribute('src')).toBe('/removed.jpg');
  });

  describe('SVG captions', () => {
    const source = '<svg xmlns="http://www.w3.org/2000/svg"><text data-i18n-key="heading">Title</text>' +
      '<text data-i18n-key="unknown">Original</text><text data-i18n-key="">Label</text>' +
      '<g data-i18n-title-key="details" title="More"/><g data-i18n-title-key=""/></svg>';
    const blobs = new Map<string, Blob>();
    let serial = 0;

    function response(text: string, type = 'image/svg+xml') {
      return { ok: true, headers: new Headers({ 'Content-Type': type }), text: async () => text };
    }

    async function readSvg(url: string) {
      const file = blobs.get(url);
      expect(file?.type).toBe('image/svg+xml');
      const text = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('Cannot read image'));
        reader.readAsText(file!);
      });
      return new DOMParser().parseFromString(text, 'image/svg+xml');
    }

    beforeEach(() => {
      blobs.clear();
      vi.stubGlobal('URL', class extends URL {
        static override createObjectURL(blob: Blob): string {
          const id = 'blob:article-' + ++serial;
          blobs.set(id, blob);
          return id;
        }
      });
      fetchImage.mockResolvedValue(response(source));
    });

    it('removes active attributes from a localized SVG while preserving ordinary fragment references', async () => {
      const markup = '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">' +
        '<g id="art" onclick="ignored" data-i18n-title-key="details"/>' +
        '<a href=" JavaScript:unused" data-i18n-title-key="unknown"/>' +
        '<use xlink:href="javascript:unused"/><use href="#art"/></svg>';
      fetchImage.mockResolvedValue({ ok: true, headers: new Headers(), text: async () => markup });
      const { fixture, article } = setup();
      const { image } = append(article, '/attributes.svg');
      fixture.detectChanges();
      await vi.waitFor(() => expect(image.src).toMatch(/^blob:article-/));
      const svg = await readSvg(image.src);
      expect(svg.getElementById('art')?.getAttribute('title')).toBe('Részletek');
      expect(svg.querySelector('[onclick]')).toBeNull();
      expect(svg.querySelector('a')?.hasAttribute('href')).toBe(false);
      expect(svg.querySelector('a')?.hasAttribute('title')).toBe(false);
      expect(svg.querySelector('use')?.hasAttribute('xlink:href')).toBe(false);
      expect(svg.querySelector('use[href]')?.getAttribute('href')).toBe('#art');
    });

    it('keeps a copied illustration in sync with the original after a language change', async () => {
      const { fixture, article } = setup();
      const sourceImage = append(article, '/copied-illustration.svg').image;
      fixture.detectChanges();
      await vi.waitFor(() => expect(sourceImage.src).toMatch(/^blob:article-/));
      const previous = sourceImage.src;
      const copy = append(article, previous).image;
      copy.dataset['lazyImageSvgOriginalSrc'] = '/copied-illustration.svg';
      copy.dataset['lazyImageSvgRevision'] = '0';
      await vi.waitFor(() => expect(copy.dataset['lazyImageManagedSrc']).toBe(previous));
      expect(fetchImage).toHaveBeenCalledOnce();
      revision.set(1);
      fixture.detectChanges();
      await vi.waitFor(() => expect(copy.src).not.toBe(previous));
      expect(copy.src).toBe(sourceImage.src);
      expect(copy.dataset['lazyImageSourceUrl']).toBe('/copied-illustration.svg');
      expect(fetchImage).toHaveBeenCalledTimes(2);
      expect((await readSvg(copy.src)).querySelector('text')?.textContent).toBe('Második cím');
    });

    it('can read a copied illustration when the editor only preserves its generated URL', async () => {
      const { fixture, article } = setup();
      const original = append(article, '/copy-without-metadata.svg').image;
      fixture.detectChanges();
      await vi.waitFor(() => expect(original.src).toMatch(/^blob:article-/));
      const url = original.src;
      const copy = append(article, url).image;
      await vi.waitFor(() => expect(copy.src).not.toBe(url));
      expect(fetchImage).toHaveBeenCalledWith(url);
      expect(copy.dataset['lazyImageSvgOriginalSrc']).toBe(url);
      expect((await readSvg(copy.src)).querySelector('text')?.textContent).toBe('Első cím');
      expect(original.src).toBe(url);
    });

    it('can localize an author-marked image from a lazy source without an initial src attribute', async () => {
      const { fixture, article } = setup();
      const { image } = append(article, '');
      image.dataset['lazySrc'] = '/raw-illustration';
      image.dataset['i18nSvg'] = 'true';
      fixture.detectChanges();
      await vi.waitFor(() => expect(image.src).toMatch(/^blob:article-/));
      expect(fetchImage).toHaveBeenCalledWith('/raw-illustration');
      expect((await readSvg(image.src)).querySelector('text')?.textContent).toBe('Első cím');
    });

    it('keeps the image source available after unsuccessful forced translation', async () => {
      fetchImage.mockResolvedValue(response('plain content', 'text/plain'));
      const { fixture, article } = setup();
      const { image } = append(article, '/forced-illustration');
      image.dataset['i18nSvg'] = 'true';
      fixture.detectChanges();
      await vi.waitFor(() => expect(fetchImage).toHaveBeenCalledWith('/forced-illustration'));
      await fixture.whenStable();
      expect(image.getAttribute('src')).toBe('/forced-illustration');
      expect(blobs.size).toBe(0);
    });

    it('keeps the filtered SVG even when all captions use the original wording', async () => {
      fetchImage.mockResolvedValue(response('<svg xmlns="http://www.w3.org/2000/svg"><foreignObject/>' +
        '<text data-i18n-key="unknown">Original</text></svg>'));
      const { fixture, article } = setup();
      const { image } = append(article, '/fallback-caption.svg');
      fixture.detectChanges();
      await vi.waitFor(() => expect(image.src).toMatch(/^blob:article-/));
      const svg = await readSvg(image.src);
      expect(svg.querySelector('foreignObject')).toBeNull();
      expect(svg.querySelector('text')?.textContent).toBe('Original');
    });

    it('updates the displayed background caption when the language changes', async () => {
      vi.stubGlobal('IntersectionObserver', undefined);
      vi.spyOn(LazyBgImageDirective, 'preloadImageUrl').mockResolvedValue(true);
      const { fixture, host, article } = setup();
      host.url.set('/localized-background.svg');
      fixture.detectChanges();
      await vi.waitFor(() => expect(article.style.backgroundImage).toContain('blob:article-'));
      const original = article.style.backgroundImage;
      revision.set(1);
      fixture.detectChanges();
      await vi.waitFor(() => {
        expect(article.style.backgroundImage).toContain('blob:article-');
        expect(article.style.backgroundImage).not.toEqual(original);
      });
      const url = Array.from(blobs.keys()).find(key => article.style.backgroundImage.includes(key));
      const svg = await readSvg(url!);
      expect(svg.querySelector('text')?.textContent).toBe('Második cím');
      expect(fetchImage).toHaveBeenCalledTimes(2);
    });

    it('shares an in-flight SVG translation and refreshes the rendered captions after a locale change', async () => {
      const { fixture, article } = setup();
      const first = append(article, '/headings.svg?size=lg');
      const second = append(article, '/headings.svg?size=lg');
      fixture.detectChanges();
      await vi.waitFor(() => expect(first.image.src).toMatch(/^blob:article-/));
      expect(second.image.src).toBe(first.image.src);
      expect(fetchImage).toHaveBeenCalledExactlyOnceWith('/headings.svg?size=lg');
      const url = first.image.src;
      const svg = await readSvg(url);
      expect(svg.querySelector('text')?.textContent).toBe('Első cím');
      expect(svg.querySelector('g')?.getAttribute('title')).toBe('Részletek');
      expect(svg.documentElement.textContent).toContain('Original');
      expect(svg.documentElement.textContent).toContain('Label');
      const cached = append(article, '/headings.svg?size=lg');
      await vi.waitFor(() => expect(cached.image.src).toBe(url));
      expect(fetchImage).toHaveBeenCalledOnce();
      revision.set(1);
      fixture.detectChanges();
      await vi.waitFor(() => expect(first.image.src).not.toBe(url));
      expect(second.image.src).toBe(first.image.src);
      expect(fetchImage).toHaveBeenCalledTimes(2);
      expect((await readSvg(first.image.src)).querySelector('text')?.textContent).toBe('Második cím');
    });

    it('supports an extensionless captioned illustration when marked by the author', async () => {
      vi.stubGlobal('MutationObserver', undefined);
      const { fixture, article } = setup();
      fetchImage.mockResolvedValue(response(source, 'application/octet-stream'));
      const { image } = append(article, '/pictures/item');
      image.dataset['i18nSvg'] = 'true';
      fixture.detectChanges();
      await vi.waitFor(() => expect(image.src).toMatch(/^blob:article-/));
      expect((await readSvg(image.src)).querySelector('text')?.textContent).toBe('Első cím');
    });

    it('uses the replacement SVG when an older caption request resolves later', async () => {
      let release!: () => void;
      fetchImage.mockReturnValueOnce(new Promise(resolve => { release = () => resolve(response(source)); }));
      const { fixture, article } = setup();
      const { image } = append(article, '/previous.svg');
      fixture.detectChanges();
      image.src = '/replacement.svg';
      await vi.waitFor(() => expect(image.src).toMatch(/^blob:article-/));
      const replacement = image.src;
      release();
      await vi.waitFor(() => expect(blobs.size).toBe(2));
      expect(image.src).toBe(replacement);
      expect(image.dataset['lazyImageSvgOriginalSrc']).toBe('/replacement.svg');
    });

    it.each(['offline', 'missing', 'raster', 'invalid', 'no parser', 'no serializer', 'failed serialization', 'unavailable'])(
      'keeps the original source after SVG processing fails (%s) and avoids repeated fetches', async reason => {
        vi.stubGlobal('MutationObserver', undefined);
        if (reason === 'offline') fetchImage.mockRejectedValue(new Error('Offline'));
        if (reason === 'missing') fetchImage.mockResolvedValue({ ok: false, status: 404 });
        if (reason === 'raster') fetchImage.mockResolvedValue(response('bitmap', 'image/png'));
        if (reason === 'invalid') fetchImage.mockResolvedValue(response('<svg><text>'));
        if (reason === 'no parser') vi.stubGlobal('DOMParser', undefined);
        if (reason === 'no serializer') vi.stubGlobal('XMLSerializer', undefined);
        if (reason === 'failed serialization') {
          vi.spyOn(XMLSerializer.prototype, 'serializeToString').mockImplementation(() => { throw new Error('Invalid XML'); });
        }
        if (reason === 'unavailable') vi.stubGlobal('fetch', undefined);
        const { fixture, host, article } = setup();
        const path = '/article-' + reason + '.svg';
        const { image } = append(article, path);
        fixture.detectChanges();
        await fixture.whenStable();
        await new Promise(resolve => setTimeout(resolve, 0));
        host.html.set('true');
        fixture.detectChanges();
        expect(image.getAttribute('src')).toBe(path);
        expect(fetchImage).toHaveBeenCalledTimes(reason === 'unavailable' ? 0 : 1);
        expect(blobs.size).toBe(0);
      });
  });

  it('loads a visible background at the requested priority and clears it when switching to HTML-only content', async () => {
    vi.stubGlobal('IntersectionObserver', undefined);
    const preload = vi.spyOn(LazyBgImageDirective, 'preloadImageUrl').mockResolvedValue(true);
    const { fixture, host, article } = setup();
    host.url.set(' asset:cover-priority.jpg ');
    host.priority.set('high');
    fixture.detectChanges();
    await vi.waitFor(() => expect(article.style.backgroundImage).toContain('/catalog/cover-priority.jpg'));
    expect(preload).toHaveBeenCalledWith('/catalog/cover-priority.jpg', { fetchPriority: 'high' });
    expect(article.classList.contains('lazy-bg-loaded')).toBe(true);
    host.url.set(null);
    fixture.detectChanges();
    expect(article.style.backgroundImage).toBe('');
    expect(article.classList.contains('lazy-bg-loaded')).toBe(false);
    expect(article.classList.contains('lazy-bg-error')).toBe(false);
  });

  it('renders the configured background fallback when preloading fails and recovers on a later update', async () => {
    vi.stubGlobal('IntersectionObserver', undefined);
    const preload = vi.spyOn(LazyBgImageDirective, 'preloadImageUrl').mockResolvedValueOnce(false).mockResolvedValue(true);
    const { fixture, host, article } = setup();
    host.url.set('/unavailable-photo.jpg');
    fixture.detectChanges();
    await vi.waitFor(() => expect(article.classList.contains('lazy-bg-error')).toBe(true));
    expect(article.style.backgroundImage).toContain('/no-image.png');
    host.url.set('/replacement-photo.jpg');
    fixture.detectChanges();
    await vi.waitFor(() => expect(article.style.backgroundImage).toContain('/replacement-photo.jpg'));
    expect(article.classList.contains('lazy-bg-error')).toBe(false);
    expect(preload).toHaveBeenCalledTimes(2);
  });

  it('discards a cover cleared during a fling and starts only the next visible photo after scrollend', async () => {
    vi.stubGlobal('IntersectionObserver', undefined);
    const preload = vi.spyOn(LazyBgImageDirective, 'preloadImageUrl').mockResolvedValue(true);
    const { fixture, host, article } = setup();
    vi.spyOn(article, 'getBoundingClientRect').mockReturnValue(new DOMRect(5, 5, 60, 30));
    fixture.detectChanges();
    article.dispatchEvent(new Event('scroll'));
    expect(article.hasAttribute('data-lazy-image-scroll-fast')).toBe(true);
    host.url.set('/passed-cover.jpg');
    fixture.detectChanges();
    host.url.set(null);
    fixture.detectChanges();
    article.dispatchEvent(new Event('scrollend'));
    await Promise.resolve();
    expect(preload).not.toHaveBeenCalled();
    expect(article.style.backgroundImage).toBe('');
    expect(article.classList.contains('lazy-bg-loading')).toBe(false);
    host.url.set('/landed-cover.jpg');
    fixture.detectChanges();
    await vi.waitFor(() => expect(article.style.backgroundImage).toContain('/landed-cover.jpg'));
    expect(preload).toHaveBeenCalledExactlyOnceWith('/landed-cover.jpg', { fetchPriority: 'auto' });
  });

  it('does not repaint a cover when a recycled card returns to the first photo before both requests settle', async () => {
    vi.stubGlobal('IntersectionObserver', undefined);
    const pending: Array<(success: boolean) => void> = [];
    const preload = vi.spyOn(LazyBgImageDirective, 'preloadImageUrl').mockImplementation(() =>
      new Promise(resolve => pending.push(resolve)));
    const { fixture, host, article } = setup();
    const first = '/return-to-original.jpg';
    for (const url of [first, '/intermediate-photo.jpg', first]) {
      host.url.set(url);
      fixture.detectChanges();
      await Promise.resolve();
    }
    expect(preload.mock.calls.map(([url]) => url)).toEqual([first, '/intermediate-photo.jpg', first]);
    pending[2](true);
    await vi.waitFor(() => expect(article.style.backgroundImage).toContain(first));
    const changed = vi.fn();
    const observer = new MutationObserver(changed);
    observer.observe(article, { attributes: true, attributeFilter: ['class', 'style'] });
    try {
      pending[0](true);
      pending[1](false);
      await new Promise(resolve => setTimeout(resolve, 0));
      expect(changed).not.toHaveBeenCalled();
      expect(article.classList).toContain('lazy-bg-loaded');
      expect(article.style.backgroundImage).toContain(first);
    } finally {
      observer.disconnect();
      BackgroundImages.loadedUrls.delete(first);
    }
  });

  it('starts a visible image on the deferred layout check and cancels that check when its view is removed', async () => {
    vi.useFakeTimers();
    const disconnect = vi.fn();
    vi.stubGlobal('IntersectionObserver', class {
      observe = vi.fn();
      disconnect = disconnect;
    });
    const preload = vi.spyOn(LazyBgImageDirective, 'preloadImageUrl').mockResolvedValue(true);
    const { fixture, host, article } = setup();
    vi.spyOn(article, 'getBoundingClientRect').mockReturnValue(new DOMRect(5, 5, 60, 30));
    host.url.set('/deferred-layout.jpg');
    fixture.detectChanges();
    expect(preload).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(preload).toHaveBeenCalledExactlyOnceWith('/deferred-layout.jpg', { fetchPriority: 'auto' });
    expect(article.style.backgroundImage).toContain('/deferred-layout.jpg');
    host.url.set('/cancelled-layout.jpg');
    fixture.detectChanges();
    fixture.destroy();
    await vi.advanceTimersByTimeAsync(1);
    expect(disconnect).toHaveBeenCalled();
    expect(preload).toHaveBeenCalledOnce();
  });
  it('uses the fallback when the native image already failed before the article mounted', () => {
    const { fixture, article } = setup();
    const { frame, image, state } = append(article, '/broken-before-mount.jpg');
    state.complete = true;
    fixture.detectChanges();
    expect(image.getAttribute('src')).toBe('/no-image.png');
    expect(frame.classList.contains('lazy-image-frame-fallback-active')).toBe(true);
    expect(frame.querySelector('.lazy-image-frame-spinner')).toBeNull();
  });

  it('uses the fallback when the image resolver loses access before intersection', async () => {
    let visible!: () => void;
    vi.stubGlobal('IntersectionObserver', class {
      constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
        visible = () => callback([{isIntersecting:true}]);
      }
      observe() {}
      disconnect() {}
    });
    const { fixture, host, article } = setup();
    host.url.set('/private-cover.jpg');
    fixture.detectChanges();
    resolveSourceUrl.mockReturnValue('');
    visible();
    await vi.waitFor(() => expect(article.style.backgroundImage).toContain('/no-image.png'));
    expect(article.classList).toContain('lazy-bg-error');
    expect(article.classList.contains('lazy-bg-loading')).toBe(false);
  });

  it('leaves offscreen covers idle if layout moves before the deferred visibility check', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('IntersectionObserver', class {
      observe() {}
      disconnect() {}
    });
    const preload = vi.spyOn(LazyBgImageDirective, 'preloadImageUrl').mockResolvedValue(true);
    const { fixture, host, article } = setup();
    const bounds = vi.spyOn(article, 'getBoundingClientRect').mockReturnValue(new DOMRect(5, 5, 60, 30));
    host.url.set('/below-fold.jpg');
    fixture.detectChanges();
    bounds.mockReturnValue(new DOMRect(5, 30000, 60, 30));
    await vi.advanceTimersByTimeAsync(1);
    expect(preload).not.toHaveBeenCalled();
    expect(article.style.backgroundImage).toBe('');
    expect(article.classList.contains('lazy-bg-loading')).toBe(false);
  });

  it('leaves a malformed lazy placeholder intact until a fresh article source is provided', async () => {
    const { fixture, article } = setup();
    const incomplete = placeholder + '#lazy-src=%E0%A4%A';
    const { image } = append(article, incomplete);
    fixture.detectChanges();
    expect(image.getAttribute('src')).toBe(incomplete);
    expect(fetchImage).not.toHaveBeenCalled();
    image.dataset['lazySrc'] = 'asset:new-photo.jpg';
    await vi.waitFor(() => expect(image.getAttribute('src')).toBe('/catalog/new-photo.jpg'));
  });

  it('resolves a framework-prefixed asset before applying the normal image lifecycle', () => {
    const { fixture, article } = setup();
    const { image } = append(article, 'unsafe:asset:portrait.jpg');
    fixture.detectChanges();
    expect(resolveSourceUrl).toHaveBeenCalledWith('asset:portrait.jpg');
    expect(image.getAttribute('src')).toBe('/catalog/portrait.jpg');
    image.dispatchEvent(new Event('load'));
    expect(image.classList).toContain('lazy-image-loaded');
  });

  it('lets a detached photo finish while its article reuses the frame for a new photo', async () => {
    const { fixture, article } = setup();
    const { frame, image } = append(article, '/old-photo.jpg');
    fixture.detectChanges();
    const replacement = document.createElement('img');
    replacement.src = '/new-photo.jpg';
    image.replaceWith(replacement);
    await vi.waitFor(() => expect(replacement.classList.contains('lazy-image-loading')).toBe(true));
    image.dispatchEvent(new Event('load'));
    expect(frame.querySelectorAll('.lazy-image-frame-spinner')).toHaveLength(1);
    expect(replacement.getAttribute('src')).toBe('/new-photo.jpg');
    replacement.dispatchEvent(new Event('load'));
    expect(frame.querySelector('.lazy-image-frame-spinner')).toBeNull();
    expect(frame.classList.contains('lazy-image-frame-loaded')).toBe(true);
  });

  it('loads explicitly supplied fallback artwork as ordinary content with its author caption', () => {
    const { fixture, article } = setup();
    const { image, frame } = append(article, '/no-image.png');
    image.alt = 'Pending portrait';
    fixture.detectChanges();
    expect(frame.querySelector('.lazy-image-frame-spinner')).not.toBeNull();
    image.dispatchEvent(new Event('load'));
    expect(image.alt).toBe('Pending portrait');
    expect(image.classList.contains('lazy-image-loaded')).toBe(true);
    expect(frame.querySelector('.lazy-image-frame-spinner')).toBeNull();
  });
});
