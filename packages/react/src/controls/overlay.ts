import { flushSync } from 'react-dom';
import { createContext, useContext, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';

// The route belongs to the host. A same-URL history entry only marks an open overlay.
const marker = '__myscouteeOverlayDepth';
// A route selected inside a menu can replace its temporary history entry.
export function isOverlayHistoryEntry(): boolean {
  return typeof history !== 'undefined' && Number(history.state?.[marker]) > 0;
}

export const OverlayScope = createContext({path:'', active:true});
interface Surface {
  path: string;
  requested: number;
  history: boolean;
  setLayer: (layer:number) => void;
  close: (event:Event) => void;
}

const surfaces: Surface[] = [];
let route = '';
let depth = 0;
let moving = false;
let scheduled = false;
let forwardDepth = 0;
let staleForwardDepth = 0;

function reconcile() {
  scheduled = false;
  if (moving) return;
  const target = surfaces.filter(item => item.history).length;
  if (route !== location.href || (depth > 0 && history.state?.[marker] !== depth)) {
    route = location.href;
    depth = forwardDepth = staleForwardDepth = 0;
  }
  if (target > depth && forwardDepth >= target) {
    moving = true;
    history.go(target - depth);
  } else if (target > depth) {
    for (; depth < target; depth++) history.pushState({...history.state, [marker]: depth + 1}, '', route);
    forwardDepth = staleForwardDepth = 0;
  } else if (target < depth && history.state?.[marker] === depth) {
    moving = true;
    history.go(target - depth);
  } else {
    staleForwardDepth = Math.max(staleForwardDepth, forwardDepth);
    forwardDepth = 0;
  }
  if (!surfaces.length && !moving) {
    if (!staleForwardDepth) window.removeEventListener('popstate', back, true);
    document.removeEventListener('keydown', escape, true);
  }
}

function schedule() {
  if (!scheduled) {
    scheduled = true;
    queueMicrotask(reconcile);
  }
}

function back(event: PopStateEvent) {
  // A dismissed overlay can still be reached via Forward. Retain the host's
  // route data but do not reopen the surface or dispatch a route transition.
  const nextDepth = Number(event.state?.[marker]) || 0;
  if (!moving && !depth && nextDepth > 0 && nextDepth <= staleForwardDepth && route === location.href) {
    event.stopImmediatePropagation();
    const state = {...event.state};
    delete state[marker];
    history.replaceState(state, '', route);
    if (nextDepth === staleForwardDepth) staleForwardDepth = 0;
    schedule();
    return;
  }
  if (route === location.href && (depth || moving)) {
    event.stopImmediatePropagation();
    const previous = depth;
    depth = nextDepth;
    if (depth < previous) forwardDepth = previous;
    if (!moving && depth < previous) {
      // A refused dismissal must be distinguished from React scheduling the
      // unmount for later before deciding whether to reuse the existing entry.
      const dismissed = surfaces.slice().reverse().filter(item => item.history).slice(0,previous - depth);
      flushSync(() => dismissed.forEach(item => item.close(event)));
    }
    moving = false;
    schedule();
  } else {
    depth = forwardDepth = staleForwardDepth = 0;
    moving = false;
    if (!surfaces.length) window.removeEventListener('popstate',back,true);
  }
}

function escape(event: KeyboardEvent) {
  if (event.defaultPrevented || event.key !== 'Escape') return;
  const top = surfaces.at(-1);
  if (!top) return;
  event.preventDefault();
  event.stopPropagation();
  top.close(event);
}

export function useOverlay(enabled: boolean, close: (event: Event) => void, requested = 2300, manageHistory = true) {
  const parent = useContext(OverlayScope);
  const path = parent.path + useId() + '/';
  const active = enabled && parent.active;
  const [layer, setLayer] = useState(requested);
  const listener = useRef(close);
  listener.current = close;
  useLayoutEffect(() => {
    if (!active) return;
    // React runs child layout effects first. Insert each new parent before
    // any descendants already registered by this same render.
    const child = surfaces.findIndex(surface => surface.path.startsWith(path));
    const surface: Surface = {path, requested, history:manageHistory, setLayer, close:e => listener.current(e)};
    surfaces.splice(child < 0 ? surfaces.length : child, 0, surface);
    let z = 0;
    for (const entry of surfaces) {
      z = Math.max(entry.requested, z + 100);
      entry.setLayer(z);
    }
    window.addEventListener('popstate', back, true);
    document.addEventListener('keydown', escape, true);
    schedule();
    return () => {
      surfaces.splice(surfaces.indexOf(surface),1);
      schedule();
    };
  }, [path, active, requested, manageHistory]);
  const scope = useMemo(() => ({active,path}), [active,path]);
  return {layer,scope};
}
