import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LazyImage, LazyBgImage } from './lazy-image';
import { UiProvider } from './ui';

let host: HTMLDivElement;
let root: Root;

const loaders: Load[] = [];
class Load {
  src = '';
  onload!: () => void;
  onerror!: (error:Error) => void;
  constructor() { loaders.push(this); }
}
const observers: Observer[] = [];
class Observer {
  disconnect = vi.fn();
  observe = vi.fn();
  constructor(private readonly callback:IntersectionObserverCallback) { observers.push(this); }
  send(isIntersecting = true,width = 10) {
    const entry = {isIntersecting,intersectionRect:new DOMRect(5,10,width,20)};
    this.callback([entry as IntersectionObserverEntry],this as unknown as IntersectionObserver);
  }
}

beforeEach(() => {
  loaders.length = observers.length = 0;
  vi.stubGlobal('Image',Load);
  vi.stubGlobal('IntersectionObserver',Observer);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it('shares a pending background load, retries a fallback only for live subscribers and never repaints a replaced URL', async () => {
  const view = (first:string) => <>
    <LazyBgImage className="card" loadedClassName="ready" src={first} fallback="first-fallback.png"/>
    <LazyBgImage className="card" loadedClassName="ready" src="original.png" fallback="second-fallback.png"/>
  </>;
  act(() => root.render(view('original.png')));
  act(() => observers[0].send(false));
  expect(loaders).toHaveLength(0);
  act(() => {observers[0].send(); observers[1].send(); observers[1].send();});
  expect(loaders.map(load => load.src)).toEqual(['original.png']);
  const [first,second] = host.querySelectorAll<HTMLElement>('.card');
  expect(first.getAttribute('aria-busy')).toBe('true');
  act(() => root.render(view('new.png')));
  act(() => observers.at(-1)!.send());
  await act(async () => loaders[1].onload());
  await act(async () => loaders[0].onerror(new Error('Unavailable')));
  expect(loaders.map(load => load.src)).toEqual(['original.png','new.png','second-fallback.png']);
  expect(first.style.backgroundImage).toContain('new.png');
  await act(async () => loaders[2].onload());
  expect(second.style.backgroundImage).toContain('second-fallback.png');
  expect(second.classList.contains('ready')).toBe(true);
  expect(second.getAttribute('aria-busy')).toBe('false');
});

it('settles loading after both URLs fail, without marking a missing background as loaded', async () => {
  vi.stubGlobal('IntersectionObserver',undefined);
  act(() => root.render(<LazyBgImage src="broken.png" fallback="missing.png" loadedClassName="ready"/>));
  await act(async () => loaders[0].onerror(new Error('Gone')));
  await act(async () => loaders[1].onerror(new Error('Gone')));
  expect(host.firstElementChild?.getAttribute('aria-busy')).toBe('false');
  expect(host.querySelector('.ready')).toBeNull();
});

it('keeps a loaded fallback across pauses and defers the replacement until enabled', () => {
  const view = (src:string,enabled=true) => <LazyImage src={src} enabled={enabled} fallback="fallback.png" priority="high"/>;
  act(() => root.render(view('first.png')));
  const image = host.querySelector('img')!;
  expect(image.getAttribute('loading')).toBe('eager');
  act(() => {image.dispatchEvent(new Event('error'));});
  expect(image.getAttribute('src')).toBe('fallback.png');
  act(() => {image.dispatchEvent(new Event('load'));});
  act(() => root.render(view('first.png',false)));
  expect(image.getAttribute('src')).toBe('fallback.png');
  act(() => root.render(view('second.png',false)));
  expect(image.hasAttribute('src')).toBe(false);
  act(() => root.render(view('second.png')));
  expect(image.getAttribute('src')).toBe('second.png');
});

it('reports viewport exposure only once for a visible, unobstructed image and rejects stale observer callbacks', () => {
  const seen = vi.fn();
  const visibility = vi.spyOn(document,'visibilityState','get').mockReturnValue('visible');
  const hit = vi.fn().mockReturnValue(document.body);
  const original = Object.getOwnPropertyDescriptor(document,'elementFromPoint');
  Object.defineProperty(document,'elementFromPoint',{configurable:true,value:hit});
  try {
    act(() => root.render(<LazyImage src="picture.png" onSeen={seen}/>));
    const first = observers[0];
    first.send(false);
    first.send(true,0);
    first.send();
    expect(hit).toHaveBeenCalledExactlyOnceWith(10,20);
    expect(seen).not.toHaveBeenCalled();
    visibility.mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(first.disconnect).toHaveBeenCalledOnce();
    visibility.mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    hit.mockReturnValue(host.querySelector('img'));
    first.send();
    expect(seen).not.toHaveBeenCalled();
    observers[1].send();
    observers[1].send();
    document.dispatchEvent(new Event('visibilitychange'));
    expect(seen).toHaveBeenCalledOnce();
    expect(observers).toHaveLength(2);
  } finally {
    if (original) Object.defineProperty(document,'elementFromPoint',original);
    else Reflect.deleteProperty(document,'elementFromPoint');
  }
});

const photo = () => host.firstElementChild as HTMLElement;
const position = (top = 10) => new DOMRect(10, top, 40, 40);

it('delays requests and spinners during a fling, skipping cards already past the viewport', async () => {
  act(() => root.render(<><LazyBgImage src="passed.png"/><LazyBgImage src="visible.png"/></>));
  const [passed, visible] = [...host.children];
  vi.spyOn(passed, 'getBoundingClientRect').mockReturnValue(position(-100));
  vi.spyOn(visible, 'getBoundingClientRect').mockReturnValue(position());
  host.dispatchEvent(new Event('scroll'));
  act(() => observers.forEach(observer => observer.send()));
  expect(loaders).toHaveLength(0);
  expect(host.querySelector('[aria-busy="true"]')).toBeNull();
  act(() => { host.dispatchEvent(new Event('scrollend')); });
  expect(loaders.map(load => load.src)).toEqual(['visible.png']);
  await act(async () => loaders[0].onload());
  expect((visible as HTMLElement).style.backgroundImage).toContain('visible.png');
  expect((passed as HTMLElement).style.backgroundImage).toBe('');
});

it('stops a hanging request, shows the fallback and ignores late success', async () => {
  vi.useFakeTimers();
  act(() => root.render(<LazyBgImage src="stuck.png" fallback="offline.png"/>));
  act(() => observers[0].send());
  const late = loaders[0].onload;
  await act(async () => vi.advanceTimersByTimeAsync(3000).then(() => {}));
  expect(loaders.map(load => load.src)).toEqual(['stuck.png', 'offline.png']);
  await act(async () => loaders[1].onload());
  await act(async () => late());
  expect(photo().getAttribute('aria-busy')).toBe('false');
  expect(photo().style.backgroundImage).toContain('offline.png');
});

it('starts a visible priority request before observer delivery', async () => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(position());
  act(() => root.render(<LazyBgImage src="cover.png" priority="high"/>));
  expect(loaders).toHaveLength(1);
  expect(loaders[0]).toMatchObject({src:'cover.png',fetchPriority:'high'});
  act(() => observers[0].send());
  expect(loaders).toHaveLength(1);
  await act(async () => loaders[0].onload());
});

it('clears a stale spinner when an in-flight image is disabled and then reobserved', async () => {
  const view = (enabled:boolean) => <LazyBgImage src="paused.png" enabled={enabled}/>;
  act(() => root.render(view(true)));
  act(() => observers[0].send());
  act(() => root.render(view(false)));
  await act(async () => loaders[0].onload());
  act(() => root.render(view(true)));
  expect(photo().getAttribute('aria-busy')).toBe('false');
  expect(photo().style.backgroundImage).toContain('paused.png');
  expect(loaders).toHaveLength(1);
});

it('ignores a queued intersection after the view was hidden', () => {
  act(() => root.render(<LazyBgImage src="hidden.png"/>));
  act(() => root.render(<LazyBgImage src="hidden.png" enabled={false}/>));
  act(() => observers[0].send());
  expect(loaders).toHaveLength(0);
  expect(photo().getAttribute('aria-busy')).toBe('false');
});

it('does not request or animate an offscreen priority photo', () => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(position(-100));
  act(() => root.render(<LazyBgImage src="offscreen.png" priority="high"/>));
  act(() => observers[0].send(false));
  expect(loaders).toHaveLength(0);
  expect(photo().getAttribute('aria-busy')).toBe('false');
});

it('keeps a loaded photo through hide/show and clears it as soon as the active row changes', async () => {
  const view = (src:string, enabled=true) => <LazyBgImage src={src} loadedClassName="ready" enabled={enabled}/>;
  act(() => root.render(view('loaded.png')));
  act(() => observers[0].send());
  await act(async () => loaders[0].onload());
  act(() => root.render(view('loaded.png',false)));
  act(() => root.render(view('loaded.png')));
  expect(photo().style.backgroundImage).toContain('loaded.png');
  expect(photo().getAttribute('aria-busy')).toBe('false');
  act(() => root.render(view('replacement.png')));
  expect(photo().style.backgroundImage).toBe('');
  expect(photo().classList.contains('ready')).toBe(false);
  expect(loaders).toHaveLength(1);
});

it('does not reuse a previous row image for a new inactive row', async () => {
  act(() => root.render(<LazyBgImage src="old-row.png"/>));
  act(() => observers[0].send());
  await act(async () => loaders[0].onload());
  act(() => root.render(<LazyBgImage src="next-row.png" enabled={false}/>));
  expect(photo().style.backgroundImage).toBe('');
  expect(loaders).toHaveLength(1);
});

it('cancels the queued image when the card changes during a fling', async () => {
  act(() => root.render(<LazyBgImage src="discard.png"/>));
  vi.spyOn(photo(), 'getBoundingClientRect').mockReturnValue(position());
  host.dispatchEvent(new Event('scroll'));
  act(() => observers[0].send());
  act(() => root.render(<LazyBgImage src="actual.png"/>));
  act(() => observers[1].send());
  act(() => { host.dispatchEvent(new Event('scrollend')); });
  expect(loaders.map(load => load.src)).toEqual(['actual.png']);
  await act(async () => loaders[0].onload());
  expect(photo().style.backgroundImage).toContain('actual.png');
});

it('releases pending listeners and the scroll marker on unmount', () => {
  act(() => root.render(<LazyBgImage src="gone.png"/>));
  host.dispatchEvent(new Event('scroll'));
  act(() => observers[0].send());
  expect(host.hasAttribute('data-lazy-image-scroll-fast')).toBe(true);
  act(() => root.render(null));
  expect(observers[0].disconnect).toHaveBeenCalled();
  expect(host.hasAttribute('data-lazy-image-scroll-fast')).toBe(false);
  host.dispatchEvent(new Event('scrollend'));
  expect(loaders).toHaveLength(0);
});

it('reuses a previously decoded atlas without a second request or observer', async () => {
  act(() => root.render(<LazyBgImage src="atlas.png"/>));
  act(() => observers[0].send());
  await act(async () => loaders[0].onload());
  act(() => root.render(null));
  act(() => root.render(<LazyBgImage src="atlas.png"/>));
  expect(loaders).toHaveLength(1);
  expect(observers).toHaveLength(1);
  expect(photo().style.backgroundImage).toContain('atlas.png');
});

it('does not retry the same URL as its own fallback', async () => {
  act(() => root.render(<LazyBgImage src="invalid.png" fallback="invalid.png"/>));
  act(() => observers[0].send());
  await act(async () => loaders[0].onerror(new Error('Removed')));
  expect(loaders).toHaveLength(1);
  expect(photo().getAttribute('aria-busy')).toBe('false');
  expect(photo().style.backgroundImage).toBe('');
});

function delayDecoding(image: Load) {
  let finish!: () => void;
  const decoded = new Promise<void>(resolve => { finish = resolve; });
  Object.assign(image, {decode: () => decoded});
  return finish;
}

it('waits for decoding before revealing a background and hiding its busy state', async () => {
  act(() => root.render(<LazyBgImage src="large.png" loadedClassName="decoded"/>));
  act(() => observers[0].send());
  const finishDecoding = delayDecoding(loaders[0]);
  await act(async () => loaders[0].onload());
  expect(photo().getAttribute('aria-busy')).toBe('true');
  expect(photo().style.backgroundImage).toBe('');
  await act(async () => finishDecoding());
  expect(photo().getAttribute('aria-busy')).toBe('false');
  expect(photo().classList.contains('decoded')).toBe(true);
  expect(photo().style.backgroundImage).toContain('large.png');
});

it('keeps a successfully downloaded image if the browser rejects the optional decode step', async () => {
  act(() => root.render(<LazyBgImage src="vector.svg" fallback="raster.png"/>));
  act(() => observers[0].send());
  Object.assign(loaders[0], {decode: async () => { throw new Error('Unsupported'); }});
  await act(async () => loaders[0].onload());
  expect(loaders).toHaveLength(1);
  expect(photo().style.backgroundImage).toContain('vector.svg');
});

it('allows a new request after a decode timeout and ignores the earlier decoder finishing late', async () => {
  vi.useFakeTimers();
  const view = <LazyBgImage src="retry.png"/>;
  act(() => root.render(view));
  act(() => observers[0].send());
  const finishDecoding = delayDecoding(loaders[0]);
  act(() => loaders[0].onload());
  await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
  expect(photo().getAttribute('aria-busy')).toBe('false');
  act(() => root.render(null));
  act(() => root.render(view));
  act(() => observers[1].send());
  await act(async () => finishDecoding());
  expect(loaders).toHaveLength(2);
  expect(photo().getAttribute('aria-busy')).toBe('true');
  expect(photo().style.backgroundImage).toBe('');
  await act(async () => loaders[1].onload());
  expect(photo().style.backgroundImage).toContain('retry.png');
});

it('resumes when scrolling has been idle on browsers without scrollend', async () => {
  vi.useFakeTimers();
  act(() => root.render(<LazyBgImage src="idle.png"/>));
  vi.spyOn(photo(), 'getBoundingClientRect').mockReturnValue(position());
  host.dispatchEvent(new Event('scroll'));
  act(() => observers[0].send());
  act(() => { vi.advanceTimersByTime(119); });
  expect(loaders).toHaveLength(0);
  act(() => { vi.advanceTimersByTime(1); });
  expect(host.hasAttribute('data-lazy-image-scroll-fast')).toBe(false);
  expect(loaders[0].src).toBe('idle.png');
  await act(async () => loaders[0].onload());
});

it('resumes a visible photo as soon as horizontal scrolling slows down', async () => {
  vi.useFakeTimers();
  act(() => root.render(<LazyBgImage src="slow.png"/>));
  vi.spyOn(photo(), 'getBoundingClientRect').mockReturnValue(position());
  function scroll(left:number) {
    act(() => {
      vi.advanceTimersByTime(20);
      host.scrollLeft = left;
      host.dispatchEvent(new Event('scroll'));
    });
  }
  scroll(0);
  act(() => observers[0].send());
  scroll(40);
  expect(loaders).toHaveLength(0);
  scroll(42);
  expect(loaders[0].src).toBe('slow.png');
  expect(host.hasAttribute('data-lazy-image-scroll-fast')).toBe(false);
  await act(async () => loaders[0].onload());
});

it('waits until both scrolling ancestors have stopped before starting the same photo once', async () => {
  act(() => root.render(<section><LazyBgImage src="nested.png"/></section>));
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(position());
  host.dispatchEvent(new Event('scroll'));
  photo().dispatchEvent(new Event('scroll'));
  act(() => observers[0].send());
  act(() => { photo().dispatchEvent(new Event('scrollend')); });
  expect(loaders).toHaveLength(0);
  act(() => { host.dispatchEvent(new Event('scrollend')); });
  expect(loaders.map(load => load.src)).toEqual(['nested.png']);
  await act(async () => loaders[0].onload());
});

it('does not eagerly request a priority photo clipped by its parent until revealed', async () => {
  host.style.overflowY = 'hidden';
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(position());
  host.getBoundingClientRect = () => position(200);
  act(() => root.render(<LazyBgImage src="clipped.png" priority="high"/>));
  expect(loaders).toHaveLength(0);
  host.getBoundingClientRect = () => position();
  act(() => observers[0].send());
  expect(loaders[0].src).toBe('clipped.png');
  await act(async () => loaders[0].onload());
});

it('immediately loads the visible slice of a partially clipped priority image', async () => {
  host.style.overflowY = 'auto';
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(position());
  host.getBoundingClientRect = () => position(45);
  act(() => root.render(<LazyBgImage src="peek.png" priority="high"/>));
  expect(loaders[0].src).toBe('peek.png');
  await act(async () => loaders[0].onload());
  expect(photo().style.backgroundImage).toContain('peek.png');
});

it('uses the consumer fallback when a photo is missing, then restores a new resolved source after an error', () => {
  const images = {resolveSourceUrl:(url:string) => '/files/' + url,variantUrl:() => '',cardFallbackUrl:'/anonymous.png'};
  const view = (src?:string) => <UiProvider imageUrls={images}><LazyImage src={src} alt="Avatar"/></UiProvider>;
  act(() => root.render(view()));
  const img = host.querySelector('img')!;
  expect(img.getAttribute('src')).toBe('/anonymous.png');
  act(() => {img.dispatchEvent(new Event('error'));});
  expect(img.getAttribute('src')).toBe('/anonymous.png');
  act(() => root.render(view('person.png')));
  expect(img.getAttribute('src')).toBe('/files/person.png');
  act(() => {img.dispatchEvent(new Event('error'));});
  expect(img.getAttribute('src')).toBe('/anonymous.png');
  act(() => root.render(view('next.png')));
  expect(img.getAttribute('src')).toBe('/files/next.png');
});

it('does not reattach an image when the source was cleared before an earlier load event arrived', () => {
  act(() => root.render(<LazyImage src="previous.jpg"/>));
  const img = host.querySelector('img')!;
  act(() => root.render(<LazyImage/>));
  act(() => {img.dispatchEvent(new Event('load'));});
  expect(img.hasAttribute('src')).toBe(false);
  act(() => root.render(<LazyImage src="previous.jpg" enabled={false}/>));
  expect(img.hasAttribute('src')).toBe(false);
});
