import { BackgroundImages } from '@shared/foundation/media/background-images';
import { useContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { UiContext } from './ui';

export function useViewportSeen(ref: RefObject<HTMLElement | null>, onSeen?: () => void, enabled = true) {
  const reported = useRef(false);
  const callback = useRef(onSeen);
  callback.current = onSeen;
  const observe = enabled && !!onSeen;
  useEffect(() => {
    const element = ref.current;
    if (!element || !observe || !globalThis.IntersectionObserver) return;
    let observer: IntersectionObserver | undefined;
    function stop() {
      observer?.disconnect();
      observer = undefined;
    }
    function start() {
      stop();
      if (document.visibilityState !== 'visible' || reported.current) return;
      observer = new IntersectionObserver((entries, owner) => {
        if (observer !== owner || document.visibilityState !== 'visible') return;
        for (const entry of entries) {
          const rect = entry.intersectionRect;
          if (!entry.isIntersecting || !rect.width || !rect.height) continue;
          const top = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
          if (!top || !element!.contains(top)) continue;
          reported.current = true;
          stop();
          callback.current?.();
          break;
        }
      }, {threshold:[0, .01, .25, .5, .75, 1]});
      observer.observe(element!);
    }
    start();
    document.addEventListener('visibilitychange', start);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', start);
    };
  }, [ref, observe]);
}

export interface LazyImageProps {
  src?: string | null;
  alt?: string;
  enabled?: boolean;
  priority?: 'auto' | 'high' | 'low';
  fallback?: string;
  className?: string;
  style?: CSSProperties;
  onSeen?: () => void;
  'data-guide-field'?: string;
}

export function LazyImage({src, alt = '', enabled = true, priority = 'auto', fallback, onSeen, ...attributes}: LazyImageProps) {
  const {imageUrls} = useContext(UiContext);
  const ref = useRef<HTMLImageElement>(null);
  const url = src?.trim() && (imageUrls?.resolveSourceUrl(src.trim()) ?? src.trim());
  const [failed, setFailed] = useState('');
  const [loaded, setLoaded] = useState('');
  useViewportSeen(ref, onSeen, enabled);
  const source = url && failed !== url ? url : fallback ?? imageUrls?.cardFallbackUrl;
  return <img {...attributes} alt={alt} ref={ref} fetchPriority={priority}
    loading={priority === 'high' ? 'eager' : 'lazy'} decoding="async"
    src={source && (enabled || loaded === source) ? source : undefined}
    onError={() => setFailed(url || '')} onLoad={() => setLoaded(source || '')}/>;
}

export function LazyBgImage({src, alt, enabled = true, priority, fallback, onSeen, style, className, loadedClassName, children, 'data-guide-field':guideField}:
  LazyImageProps & {children?: ReactNode; loadedClassName?: string}) {
  const ref = useRef<HTMLDivElement>(null);
  const {imageUrls} = useContext(UiContext);
  const url = src?.trim() && (imageUrls?.resolveSourceUrl(src.trim()) ?? src.trim());
  const backup = fallback ?? imageUrls?.cardFallbackUrl;
  const [paint, setPaint] = useState<{url:string; source:string; backup?:string}>();
  const loaded = !!url && paint?.url === url && (paint.source === url || paint.backup === backup);
  const [loading, setLoading] = useState('');
  useViewportSeen(ref, onSeen, enabled);
  useLayoutEffect(() => {
    BackgroundImages.listen(ref.current!.ownerDocument);
    return () => BackgroundImages.release();
  }, []);
  useEffect(() => {
    if (!url || !enabled || loaded || !ref.current) {
      setLoading('');
      return;
    }
    const element = ref.current;
    if (BackgroundImages.loadedUrls.has(url)) {
      setPaint({url, source:url});
      setLoading('');
      return;
    }
    let disposed = false;
    let started = false;
    let cancelDeferred: (() => void) | undefined;
    const load = async () => {
      if (disposed || started || cancelDeferred) return;
      cancelDeferred = BackgroundImages.defer(element, {
        visible: () => BackgroundImages.isVisible(element),
        resume: visible => {
          cancelDeferred = undefined;
          if (visible) void load();
        }
      });
      if (cancelDeferred) return;
      started = true;
      setLoading(url);
      observer?.disconnect();
      const options = {fetchPriority:priority};
      let source = await BackgroundImages.preloadImageUrl(url, options) ? url : '';
      if (!source && !disposed && backup && backup !== url) {
        source = await BackgroundImages.preloadImageUrl(backup, options) ? backup : '';
      }
      if (!disposed) {
        setPaint({url, source, backup});
        setLoading('');
      }
    };
    const observer = globalThis.IntersectionObserver ?
      new IntersectionObserver(entries => { if (entries.some(e => e.isIntersecting)) void load(); }) : null;
    observer?.observe(element);
    if (!observer || (priority === 'high' && BackgroundImages.isVisible(element))) void load();
    return () => {
      disposed = true;
      cancelDeferred?.();
      observer?.disconnect();
    };
  }, [url, backup, priority, enabled, loaded]);
  const image = loaded && paint.source;
  return <div ref={ref} aria-label={alt} data-guide-field={guideField} aria-busy={enabled && !loaded && !!url && loading === url}
    className={[className, image && loadedClassName, enabled && url && !loaded && loading === url && 'lazy-bg-loading']
      .filter(Boolean).join(' ') || undefined} style={{...style, backgroundImage:image ? 'url(' + JSON.stringify(image) + ')' : undefined}}>
    {children}
  </div>;
}
