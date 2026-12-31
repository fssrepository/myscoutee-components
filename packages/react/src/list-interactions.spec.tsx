import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SmartList } from './smart-list';
import type { ListQuery } from './foundation';

let host: HTMLDivElement;
let root: Root;
const items = Array.from({length:6}, (_, i) => ({id:String(i + 1)}));
type Row = typeof items[number];
const row = ({id}:Row) => <span>{id}</span>;
const element = (selector:string) => host.querySelector<HTMLElement>(selector)!;
const state = vi.fn();

beforeEach(() => {
  state.mockClear();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function touch(type:string, x:number, y=50, count=1) {
  const event = new Event(type, {bubbles:true});
  const points = Array.from({length:count}, () => ({clientX:x, clientY:y}));
  Object.assign(event, {touches:type === 'touchend' ? [] : points, changedTouches:points});
  element('.smart-list__page-shell').dispatchEvent(event);
}

async function calendar(view:'week'|'month') {
  const load = vi.fn((_query:ListQuery) => Promise.resolve({items:[],total:0}));
  await act(async () => root.render(<SmartList<Row> query={{view}} loadPage={load} onStateChange={state}
    config={{calendar:{initialAnchor:new Date(2026,9,12),anchorRadius:1,resolveDateRange:() => null}}}/>));
  return load;
}

it.each([
  ['week',20,'2026-10-19'], ['week',180,'2026-10-05'],
  ['month',20,'2026-11-01'], ['month',180,'2026-09-01']
] as const)('preloads once and reuses the %s page on a horizontal swipe to x=%s', async (view,x,expected) => {
  const load = await calendar(view);
  const original = state.mock.lastCall![0].query.anchorDate;
  await act(async () => { touch('touchstart',100); touch('touchmove',x); touch('touchmove',x); });
  expect(load).toHaveBeenCalledTimes(2);
  expect(state.mock.lastCall![0].query.anchorDate).toBe(original);
  await act(async () => touch('touchend',x));
  expect(state.mock.lastCall![0].query.anchorDate).toBe(expected);
  expect(load).toHaveBeenCalledTimes(2);
});

it.each([
  ['short drag',95,50,1], ['vertical scroll',30,170,1], ['multi touch',10,55,2]
] as const)('does not request a calendar page during a %s', async (_,x,y,count) => {
  const load = await calendar('week');
  await act(async () => {
    touch('touchstart',100,50,count);
    touch('touchmove',x,y,count);
    touch('touchend',x,y,count);
  });
  expect(load).toHaveBeenCalledOnce();
  expect(state.mock.lastCall![0].query.anchorDate).toBe('2026-10-12');
});

it('cancels a swipe without discarding the prefetched page', async () => {
  const load = await calendar('month');
  await act(async () => { touch('touchstart',100); touch('touchmove',20); touch('touchcancel',20); touch('touchend',20); });
  expect(state.mock.lastCall![0].query.anchorDate).toBe('2026-10-01');
  await act(async () => element('[data-guide-field=pagination-next]').click());
  expect(load).toHaveBeenCalledTimes(2);
  expect(state.mock.lastCall![0].query.anchorDate).toBe('2026-11-01');
});

it('leaves horizontal timeline gestures to the timeline instead of changing the period', async () => {
  const load = vi.fn(() => ({items:[],total:0}));
  await act(async () => root.render(<SmartList<Row> query={{view:'timeline'}} loadPage={load}
    config={{timeline:{resolveRange:() => ({startOffsetMinutes:1,endOffsetMinutes:2})}}}/>));
  await act(async () => {touch('touchstart',100); touch('touchmove',10); touch('touchend',10);});
  expect(load).toHaveBeenCalledOnce();
});

it('shares a pending adjacent request between pointer hover, focus and explicit navigation', async () => {
  const load = await calendar('month');
  const next = element('[data-guide-field=pagination-next]');
  await act(async () => {
    next.dispatchEvent(new MouseEvent('pointerover',{bubbles:true}));
    next.focus();
    next.click();
  });
  expect(load.mock.calls.map(([q]) => q.anchorDate)).toEqual(['2026-10-01','2026-11-01']);
});

it('evicts old pages after leaving the configured calendar window', async () => {
  const load = await calendar('week');
  for (const direction of ['next','next','prev','prev']) {
    await act(async () => element('[data-guide-field=pagination-' + direction + ']').click());
  }
  expect(load.mock.calls.map(([q]) => q.anchorDate)).toEqual(['2026-10-12','2026-10-19','2026-10-26','2026-10-12']);
});

it.each(['horizontal','vertical'] as const)('reports bounded %s scroll progress and loads only near the end', async orientation => {
  const load = vi.fn(({page}:ListQuery) => ({items:items.slice(2*page,2*page+2),total:6}));
  await act(async () => root.render(<SmartList loadPage={load} renderItem={row} onStateChange={state}
    config={{orientation, pageSize:2, preloadOffsetPx:20}}/>));
  const viewport = element('.smart-list--list');
  const horizontal = orientation === 'horizontal';
  Object.defineProperties(viewport,horizontal ?
    {scrollWidth:{value:300},clientWidth:{value:100}} : {scrollHeight:{value:300},clientHeight:{value:100}});
  async function scroll(position:number) {
    await act(async () => {
      if (horizontal) viewport.scrollLeft = -position;
      else viewport.scrollTop = position;
      viewport.dispatchEvent(new Event('scroll'));
    });
  }
  await scroll(50);
  expect(state.mock.lastCall![0]).toMatchObject({progress:0.25,scrollable:true});
  expect(load).toHaveBeenCalledOnce();
  await scroll(181);
  expect(load).toHaveBeenCalledTimes(2);
  expect(state.mock.lastCall![0].items).toEqual(items.slice(0,4));
  await scroll(225);
  expect(state.mock.lastCall![0]).toMatchObject({progress:1,hasMore:false});
  expect(load).toHaveBeenCalledTimes(3);
});

it('preserves the visual anchor after prepending an older page at the top', async () => {
  const load = vi.fn(({page}:ListQuery) => ({items:page ? items.slice(0,3) : items.slice(3),total:6}));
  await act(async () => root.render(<SmartList loadPage={load} renderItem={row} onStateChange={state}
    config={{pageSize:3,loadTriggerEdge:'start',mergeStrategy:'prepend',prependRevealPx:10}}/>));
  const viewport = element('.smart-list--list');
  Object.defineProperties(viewport,{
    clientHeight:{value:80}, scrollHeight:{get:() => viewport.querySelectorAll('[data-smart-list-index]').length * 40}
  });
  viewport.scrollTop = 5;
  await act(async () => {viewport.dispatchEvent(new Event('scroll'));});
  expect(viewport.scrollTop).toBe(115);
  expect(state.mock.lastCall![0].items).toEqual(items);
});

it.each([
  { mergeStrategy: undefined, expected: items, position: 125 },
  { mergeStrategy: 'append' as const, expected: [...items.slice(3), ...items.slice(0, 3)], position: 5 }
])('uses the top edge default unless paging is explicitly set to $mergeStrategy', async ({ mergeStrategy, expected, position }) => {
  const load = vi.fn(({ cursor }: ListQuery) => cursor
    ? { items: items.slice(0, 3), total: 6, nextCursor: null }
    : { items: items.slice(3), total: 6, nextCursor: 'earlier' });
  await act(async () => root.render(<SmartList loadPage={load} renderItem={row} onStateChange={state}
    config={{ listLayout: 'thread', pageSize: 3, loadTriggerEdge: 'start', mergeStrategy }}/>));
  const port = element('.smart-list--thread');
  Object.defineProperties(port, {
    clientHeight: { value: 80 },
    scrollHeight: { get: () => port.querySelectorAll('[data-smart-list-index]').length * 40 }
  });
  const first = element('[data-smart-list-index="0"]');
  port.scrollTop = 5;
  await act(async () => { port.dispatchEvent(new Event('scroll')); });
  expect(load.mock.lastCall?.[0]).toMatchObject({ page: 1, cursor: 'earlier' });
  expect(state.mock.lastCall?.[0]).toMatchObject({ items: expected, hasMore: false });
  expect(first).toBe(element('[data-smart-list-index="' + expected.indexOf(items[3]) + '"]'));
  expect(port.scrollTop).toBe(position);
});

it('opens an end-anchored conversation at its newest item', async () => {
  vi.spyOn(Element.prototype,'scrollHeight','get').mockReturnValue(320);
  await act(async () => root.render(<SmartList items={items} renderItem={row} config={{initialScrollAnchor:'end'}}/>));
  expect(element('.smart-list--list').scrollTop).toBe(320);
});

it('deduplicates overlapping pages and stops if the next cursor would only repeat existing rows', async () => {
  const load = vi.fn(({page}:ListQuery) => ({items:page ? items.slice(1,3) : items.slice(0,2), total:6,nextCursor:'2'}));
  await act(async () => root.render(<SmartList loadPage={load} renderItem={row} onStateChange={state}
    config={{cacheable:true,pageSize:2}}/>));
  await act(async () => element('.smart-list__more').click());
  expect(state.mock.lastCall![0].items).toEqual(items.slice(0,3));
  await act(async () => element('.smart-list__more').click());
  expect(state.mock.lastCall![0]).toMatchObject({items:items.slice(0,3),hasMore:false});
  expect(element('.smart-list__more')).toBeNull();
});

it('autoplays one slide at a time and cancels the timer on unmount', async () => {
  vi.useFakeTimers();
  act(() => root.render(<SmartList items={items} config={{pagination:{mode:'arrows',autoplayMs:100}}}
    renderItem={row} onStateChange={state}/>));
  await act(async () => vi.advanceTimersByTimeAsync(100).then(() => {}));
  expect(state.mock.lastCall![0].cursorIndex).toBe(1);
  act(() => root.render(null));
  expect(vi.getTimerCount()).toBe(0);
});

function observeRows() {
  const observers: {notify: (at:number, visible:boolean) => void; disconnect:ReturnType<typeof vi.fn>}[] = [];
  vi.stubGlobal('IntersectionObserver',class {
    observed: Element[] = [];
    disconnect = vi.fn();
    observe = (item:Element) => this.observed.push(item);
    constructor(callback:IntersectionObserverCallback) {
      observers.push({disconnect:this.disconnect,notify:(index,isIntersecting) =>
        callback([{target:this.observed[index],isIntersecting} as IntersectionObserverEntry],this as unknown as IntersectionObserver)});
    }
  });
  return observers;
}

it('reports visible items in list order and moves the cursor when the first row leaves', () => {
  const observers = observeRows();
  const visible = vi.fn();
  act(() => root.render(<SmartList items={items} onViewportItemsChange={visible} onStateChange={state} renderItem={row}/>));
  const observer = observers.at(-1)!;
  act(() => {observer.notify(3,true); observer.notify(1,true);});
  expect(visible).toHaveBeenLastCalledWith([items[1],items[3]]);
  expect(state.mock.lastCall![0].cursorIndex).toBe(1);
  act(() => observer.notify(1,false));
  expect(state.mock.lastCall![0].cursorIndex).toBe(3);
  act(() => observer.notify(3,false));
  expect(visible).toHaveBeenLastCalledWith([]);
});

it('ignores a queued viewport callback after replacing the rows', () => {
  const observers = observeRows();
  const visible = vi.fn();
  act(() => root.render(<SmartList items={items.slice(0,2)} onViewportItemsChange={visible} renderItem={row}/>));
  const previous = observers.at(-1)!;
  act(() => root.render(<SmartList items={items.slice(2)} onViewportItemsChange={visible} renderItem={row}/>));
  expect(previous.disconnect).toHaveBeenCalledOnce();
  act(() => previous.notify(1,true));
  expect(visible).not.toHaveBeenCalled();
  act(() => observers.at(-1)!.notify(1,true));
  expect(visible).toHaveBeenCalledExactlyOnceWith([items[3]]);
});

it('stops reporting visible rows after leaving the list', () => {
  const observers = observeRows();
  const visible = vi.fn();
  act(() => root.render(<SmartList items={items} onViewportItemsChange={visible} renderItem={row}/>));
  const observer = observers.at(-1)!;
  act(() => root.render(null));
  act(() => observer.notify(0,true));
  expect(visible).not.toHaveBeenCalled();
  expect(observer.disconnect).toHaveBeenCalledOnce();
});

it('keeps the active fullscreen item selected when a preview enters the viewport', () => {
  const observers = observeRows();
  const visible = vi.fn();
  act(() => root.render(<SmartList items={items} presentation="fullscreen" onStateChange={state}
    onViewportItemsChange={visible} renderItem={row}/>));
  act(() => observers.at(-1)!.notify(0,true));
  expect(visible).toHaveBeenCalledWith([items[2]]);
  expect(state.mock.lastCall![0].cursorIndex).toBe(0);
  expect(element('.smart-list__fullscreen-card--active').textContent).toBe('1');
});

it.each(['first','next'])('retries a failed %s page without duplicating or discarding rows', async failed => {
  const request = vi.fn(({page}:ListQuery) => Promise.resolve({items:[items[page]],total:2}));
  if (failed === 'next') request.mockResolvedValueOnce({items:[items[0]],total:2});
  request.mockRejectedValueOnce(new Error('Offline'));
  await act(async () => root.render(<SmartList config={{pageSize:1}} loadPage={request}
    renderItem={row} onStateChange={state}/>));
  if (failed === 'next') await act(async () => element('.smart-list__more').click());
  expect(element('[role=alert]')).toBeTruthy();
  expect(state.mock.lastCall![0].items).toEqual(failed === 'first' ? [] : [items[0]]);
  const retry = Array.from(host.querySelectorAll('button')).find(button => button.textContent === 'try.again')!;
  await act(async () => retry.click());
  expect(element('[role=alert]')).toBeNull();
  expect(request.mock.calls.map(([q]) => q.page)).toEqual(failed === 'first' ? [0,0] : [0,1,1]);
  expect(state.mock.lastCall![0].items).toEqual(items.slice(0,failed === 'first' ? 1 : 2));
});

it('passes the source row and view to the custom timeline renderer and leaves item actions to it', async () => {
  const chosen = vi.fn();
  await act(async () => root.render(<SmartList items={items.slice(0,1)} query={{view:'timeline'}}
    config={{timeline:{useItemTemplate:true,resolveRange:() => ({startOffsetMinutes:10,endOffsetMinutes:60})}}}
    renderItem={(item,index,context) =>
      <button onClick={event => context.selectItem(event.nativeEvent)}>
        {context.query.view}/{context.sourceItem === item ? item.id : 'missing'}/{index}
      </button>}
    onItemSelect={chosen}/>));
  const button = element('.smart-list__timeline-span button');
  expect(button.textContent).toBe('timeline/1/0');
  act(() => button.click());
  expect(chosen).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({item:items[0]}));
});

it('alternates detail images in list order when no item renderer is supplied', async () => {
  await act(async () => root.render(<SmartList items={items.slice(0,3)}
    config={{detailCard:{imagePosition:'alternate', data:item => ({
      title:item.id, imageUrl:'/image-' + item.id, contentHtml:'<em>Text</em>'
    })}}}/>));
  const cards = Array.from(host.querySelectorAll('.ui-detail-card'));
  expect(cards.map(card => card.querySelector('h2')?.textContent)).toEqual(['1','2','3']);
  expect(cards.map(card => card.classList.contains('ui-detail-card--reverse'))).toEqual([false,true,false]);
});

it.each([[10,115], [0,125], [-5,125], [200,0]])('respects native row anchoring before revealing %i pixels', async (reveal, expected) => {
  const load = vi.fn(({page}:ListQuery) => ({items:page ? items.slice(0,3) : items.slice(3),total:6}));
  await act(async () => root.render(<SmartList loadPage={load} renderItem={row}
    config={{pageSize:3,loadTriggerEdge:'start',mergeStrategy:'prepend',prependRestoreMode:'native',prependRevealPx:reveal}}/>));
  const viewport = element('.smart-list--list');
  const frames: FrameRequestCallback[]=[];
  vi.stubGlobal('requestAnimationFrame',(fn:FrameRequestCallback) => frames.push(fn));
  vi.stubGlobal('cancelAnimationFrame',vi.fn());
  Object.defineProperties(viewport,{clientHeight:{value:80},scrollHeight:{get:() => viewport.querySelectorAll('[data-smart-list-index]').length * 40}});
  viewport.scrollTop = 5;
  await act(async () => {viewport.dispatchEvent(new Event('scroll'));});
  expect(viewport.scrollTop).toBe(5);
  viewport.scrollTop=125;
  act(() => { frames.shift()!(10); frames.shift()!(20); });
  expect(viewport.scrollTop).toBe(expected);
});

it('applies the native prepend reveal immediately if the host has no animation frame API', async () => {
  const load = vi.fn(({ page }: ListQuery) => ({ items: page ? items.slice(0, 3) : items.slice(3), total: 6 }));
  await act(async () => root.render(<SmartList loadPage={load} renderItem={row} onStateChange={state}
    config={{ pageSize: 3, loadTriggerEdge: 'start', mergeStrategy: 'prepend', prependRestoreMode: 'native', prependRevealPx: 15 }} />));
  vi.stubGlobal('requestAnimationFrame', undefined);
  const viewport = element('.smart-list--list');
  Object.defineProperties(viewport, { clientHeight: { value: 80 }, scrollHeight: { value: 240 } });
  viewport.scrollTop = 35;
  await act(async () => { viewport.dispatchEvent(new Event('scroll')); });
  expect(viewport.scrollTop).toBe(20);
  expect(state.mock.lastCall![0]).toMatchObject({ items, progress: 0.125, hasMore: false });
});

it('places each reversed group marker after its messages and preserves space for the composer', async () => {
  const [first, second, third] = items;
  await act(async () => root.render(<SmartList items={[first, second, third]} renderItem={row}
    config={{ listLayout: 'thread', listFlow: 'reverse', showStickyHeader: false, showFirstGroupMarker: true,
      groupBy: message => message === third ? 'Yesterday' : 'Today', footerSpacerHeight: '44px' }} />));
  const port = element('.smart-list--thread.smart-list--flow-reverse');
  const content = port.querySelectorAll('.smart-list__item-shell, .smart-list__group-marker');
  expect(Array.from(content, node => node.textContent)).toEqual(['1', '2', 'Today', '3', 'Yesterday']);
  expect(port.lastElementChild).toBe(element('.smart-list__footer-spacer'));
  expect(element('.smart-list__footer-spacer').style.height).toBe('44px');
});

it('uses the configured mobile page cap for the first read and loads the next cursor from the arrow', async () => {
  vi.stubGlobal('innerWidth', 390);
  const load = vi.fn(({ cursor }: ListQuery) => ({
    items: cursor ? items.slice(2, 4) : items.slice(0, 2), total: 4, nextCursor: cursor ? null : 'more'
  }));
  await act(async () => root.render(<SmartList loadPage={load} renderItem={row} onStateChange={state}
    config={{ pageSize: 6, initialPageSize: 8, mobilePageSizeCap: 2, orientation: 'horizontal',
      mobileStepper: true, minColumnWidth: null, mobileColumns: 1, pagination: { mode: 'arrows', step: 'page' } }} />));
  expect(load.mock.calls[0][0].pageSize).toBe(2);
  const port = element('.smart-list--mobile-stepper.smart-list--mobile-columns');
  expect(port.style.getPropertyValue('--smart-list-mobile-columns')).toBe('1');
  expect(port.classList.contains('smart-list--adaptive-columns')).toBe(false);
  await act(async () => element('[data-guide-field=pagination-next]').click());
  expect(load.mock.calls.map(([query]) => query.cursor)).toEqual([undefined, 'more']);
  expect(state.mock.lastCall![0]).toMatchObject({ items: items.slice(0, 4), cursorIndex: 2, hasMore: false });
});

it('ignores a preview renderer requesting activation and forwards the active card event', async () => {
  const selected = vi.fn();
  await act(async () => root.render(<SmartList items={items} presentation="fullscreen" onItemSelect={selected}
    config={{ pagination: { mode: 'arrows' }, headerProgress: { enabled: true } }}
    renderItem={(item, _, context) =>
      <button onClick={event => context.selectItem(event.nativeEvent)}>{item.id}</button>} />));
  const preview = element('.smart-list__fullscreen-card--preview button');
  expect(preview.closest('[inert]')).toBeTruthy();
  act(() => { preview.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
  expect(selected).not.toHaveBeenCalled();
  act(() => element('.smart-list__fullscreen-card--active button').click());
  expect(selected).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ item: items[0] }));
});

function ratingList(onRatingSelect: (item: Row | null, score: number) => void | Promise<void>, options: {
  rows?: Row[]; readonly?: boolean; list?: boolean; onError?: (error: unknown) => void
} = {}) {
  return <SmartList items={options.rows ?? items.slice(0, 2)} presentation={options.list ? 'list' : 'fullscreen'}
    renderItem={row} onStateChange={state} onError={options.onError} config={{
      emptyLabel: 'All rated', emptyDescription: 'Every card has a score',
      pagination: {
        mode: 'rating-stars', onRatingSelect,
        ratingBarConfig: item => item ? {
          label: 'Rate ' + item.id, value: Number(item.id) + 2, readonly: options.readonly, blinkOnSelect: false
        } : null
      }
    }} />;
}

it('waits for the fullscreen rating to save, advances after 120ms and finishes on the last card', async () => {
  vi.useFakeTimers();
  let resolve!: () => void;
  const pending = new Promise<void>(done => { resolve = done; });
  const save = vi.fn().mockReturnValueOnce(pending);
  await act(async () => root.render(ratingList(save)));
  await act(async () => element('.rate__commit').click());
  expect(save).toHaveBeenCalledWith(items[0], 3, expect.objectContaining({ page: 0 }), undefined);
  await act(async () => vi.advanceTimersByTimeAsync(500));
  expect(state.mock.lastCall![0].cursorIndex).toBe(0);
  await act(async () => resolve());
  await act(async () => vi.advanceTimersByTimeAsync(119));
  expect(state.mock.lastCall![0].cursorIndex).toBe(0);
  await act(async () => vi.advanceTimersByTimeAsync(1));
  expect(state.mock.lastCall![0].cursorIndex).toBe(1);
  expect(element('.smart-list__fullscreen-card--active').textContent).toBe('2');
  await act(async () => element('.rate__commit').click());
  expect(save).toHaveBeenLastCalledWith(items[1], 4, expect.anything(), undefined);
  await act(async () => vi.advanceTimersByTimeAsync(120));
  expect(element('.smart-list__fullscreen-card--active')).toBeNull();
  expect(element('.smart-list__fullscreen-empty').textContent).toContain('All rated');
  expect(element('.smart-list__fullscreen-empty').textContent).toContain('Every card has a score');
  expect(element('.rate__commit')).toBeNull();
  await act(async () => element('[data-guide-field=pagination-prev]').click());
  expect(element('.smart-list__fullscreen-card--active').textContent).toBe('2');
});

it('reports a rejected rating without advancing and allows a successful retry', async () => {
  vi.useFakeTimers();
  const denied = new Error('Permission denied');
  const save = vi.fn().mockRejectedValueOnce(denied);
  const onError = vi.fn();
  await act(async () => root.render(ratingList(save, { onError })));
  await act(async () => element('.rate__commit').click());
  await act(async () => vi.advanceTimersByTimeAsync(300));
  expect(onError).toHaveBeenCalledExactlyOnceWith(denied);
  expect(state.mock.lastCall![0].cursorIndex).toBe(0);
  await act(async () => element('.rate__commit').click());
  await act(async () => vi.advanceTimersByTimeAsync(120));
  expect(state.mock.lastCall![0].cursorIndex).toBe(1);
});

it.each(['list', 'readonly', 'replace', 'unmount'] as const)('cancels a pending fullscreen advance on %s', async mode => {
  vi.useFakeTimers();
  const save = vi.fn();
  await act(async () => root.render(ratingList(save)));
  await act(async () => element('.rate__commit').click());
  await act(async () => root.render(mode === 'unmount' ? null : ratingList(save, {
    list: mode === 'list', readonly: mode === 'readonly', rows: mode === 'replace' ? items.slice(3) : undefined
  })));
  if (mode === 'readonly') {
    expect(element('.rate__commit')).toBeNull();
    expect((element('.rate__slider') as HTMLInputElement).disabled).toBe(true);
  }
  expect(vi.getTimerCount()).toBe(0);
  await act(async () => vi.advanceTimersByTimeAsync(500));
  expect(state.mock.lastCall![0].cursorIndex).toBe(0);
  expect(save).toHaveBeenCalledOnce();
});

it('fetches the next page instead of finishing the rating stack at the end of the current window', async () => {
  vi.useFakeTimers();
  const load = vi.fn(({ page }: ListQuery) => ({ items: [items[page]], total: 2, nextCursor: page ? null : 'more' }));
  const save = vi.fn();
  await act(async () => root.render(<SmartList presentation="fullscreen" renderItem={row} loadPage={load}
    config={{ pageSize: 1, pagination: {
      mode: 'rating-stars', ratingBarConfig: () => ({ label: 'Rate', blinkOnSelect: false }), onRatingSelect: save
    } }} />));
  await act(async () => element('.rate__commit').click());
  await act(async () => vi.advanceTimersByTimeAsync(120));
  expect(load.mock.calls[1][0]).toMatchObject({ page: 1, cursor: 'more' });
  expect(element('.smart-list__fullscreen-card--active').textContent).toBe('2');
});

it.each(['accepted', 'rejected'])('ignores a late %s rating once a different card is active', async result => {
  vi.useFakeTimers();
  let resolve!: () => void, reject!: (error: Error) => void;
  const save = vi.fn(() => new Promise<void>((done, fail) => { resolve = done; reject = fail; }));
  const onError = vi.fn();
  await act(async () => root.render(ratingList(save, { rows: items, onError })));
  await act(async () => element('.rate__commit').click());
  await act(async () => element('[data-guide-field=pagination-next]').click());
  await act(async () => {
    if (result === 'accepted') resolve();
    else reject(new Error('Previous card no longer available'));
  });
  await act(async () => vi.advanceTimersByTimeAsync(200));
  expect(onError).not.toHaveBeenCalled();
  expect(element('.smart-list__fullscreen-card--active').textContent).toBe('2');
  expect(state.mock.lastCall![0].cursorIndex).toBe(1);
});

it('cancels the advance during a pending page load if the rating becomes read-only', async () => {
  vi.useFakeTimers();
  let next!: (page: { items: Row[]; total: number }) => void;
  const load = ({ page }: ListQuery) => page
    ? new Promise<{ items: Row[]; total: number }>(resolve => { next = resolve; })
    : { items: [items[0]], total: 2, nextCursor: 'more' };
  const save = vi.fn();
  const view = (readonly: boolean) => <SmartList presentation="fullscreen" renderItem={row} loadPage={load}
    config={{ pageSize: 1, pagination: {
      mode: 'rating-stars', ratingBarConfig: () => ({ label: 'Rate', readonly, blinkOnSelect: false }), onRatingSelect: save
    } }} />;
  await act(async () => root.render(view(false)));
  await act(async () => element('.rate__commit').click());
  await act(async () => vi.advanceTimersByTimeAsync(120));
  await act(async () => root.render(view(true)));
  await act(async () => next({ items: [items[1]], total: 2 }));
  expect(element('.smart-list__fullscreen-card--active').textContent).toBe('1');
  expect(element('.rate__commit')).toBeNull();
});

it('respects disabled and delayed loading bars and exposes a failed read after the delay', async () => {
  vi.useFakeTimers();
  let fail!: (error: Error) => void;
  const load = () => new Promise<{ items: Row[]; total: number }>((_resolve, reject) => { fail = reject; });
  const view = (progress: 'inactive' | 'active') => <SmartList renderItem={row} loadPage={load}
    config={{ loadingDelayMs: 120, loadingWindowMs: 700, headerProgress: { state: progress } }} onStateChange={state} />;
  await act(async () => root.render(view('inactive')));
  expect(element('.is-state-inactive')).toBeTruthy();
  await act(async () => root.render(view('active')));
  expect(element('.is-state-loading')).toBeNull();
  await act(async () => vi.advanceTimersByTimeAsync(120));
  expect(element('.is-state-loading')).toBeTruthy();
  await act(async () => vi.advanceTimersByTimeAsync(600));
  expect(state.mock.lastCall![0].loadingOverdue).toBe(true);
  await act(async () => fail(new Error('Offline')));
  expect(element('.is-state-error')).toBeTruthy();
  expect(element('[role=alert]')).toBeTruthy();
});

it('shows default guidance after rating the final fullscreen card without custom labels', async () => {
  vi.useFakeTimers();
  const save = vi.fn();
  await act(async () => root.render(<SmartList items={items.slice(0, 1)} presentation="fullscreen" renderItem={row}
    config={{ pagination: { mode: 'rating-stars', onRatingSelect: save,
      ratingBarConfig: () => ({ value: 4, blinkOnSelect: false }) } }}/>));
  await act(async () => element('.rate__commit').click());
  await act(async () => vi.advanceTimersByTimeAsync(120));
  expect(save).toHaveBeenCalledOnce();
  expect(element('.smart-list__fullscreen-empty h4').textContent).toBe('No cards available');
  expect(element('.smart-list__fullscreen-empty p').textContent).toContain('adjust the current filter');
});

it('ignores a queued native reveal after the viewport has been unmounted', async () => {
  const load = ({page}:ListQuery) => ({items:page ? items.slice(0,3) : items.slice(3),total:6});
  await act(async () => root.render(<SmartList loadPage={load} renderItem={row}
    config={{pageSize:3,loadTriggerEdge:'start',mergeStrategy:'prepend',prependRestoreMode:'native',prependRevealPx:10}}/>));
  const viewport = element('.smart-list--list');
  const frames: FrameRequestCallback[] = [];
  const cancel = vi.fn();
  vi.stubGlobal('requestAnimationFrame',(fn:FrameRequestCallback) => frames.push(fn));
  vi.stubGlobal('cancelAnimationFrame',cancel);
  Object.defineProperties(viewport,{clientHeight:{value:80},scrollHeight:{value:240}});
  viewport.scrollTop = 5;
  await act(async () => {viewport.dispatchEvent(new Event('scroll'));});
  act(() => frames[0](10));
  viewport.scrollTop = 125;
  act(() => root.render(null));
  expect(cancel).toHaveBeenCalledWith(2);
  act(() => frames[1](20));
  expect(viewport.scrollTop).toBe(125);
});

it('never sends a rating without a current row even if a fixed rating bar is supplied', async () => {
  const save = vi.fn();
  await act(async () => root.render(<SmartList<Row> items={[]} renderItem={row}
    config={{pagination:{mode:'rating-stars',onRatingSelect:save,
      ratingBarConfig:() => ({label:'Rate',blinkOnSelect:false})}}}/>));
  act(() => element('.rate__commit').click());
  expect(save).not.toHaveBeenCalled();
});

it('cancels a pending advance when the host hides the rating commit button', async () => {
  vi.useFakeTimers();
  const save = vi.fn();
  const view = (showCommit:boolean) => <SmartList items={items} renderItem={row} presentation="fullscreen"
    onStateChange={state} config={{pagination:{mode:'rating-stars',onRatingSelect:save,
      ratingBarConfig:() => ({showCommit,blinkOnSelect:false})}}}/>;
  await act(async () => root.render(view(true)));
  await act(async () => element('.rate__commit').click());
  expect(save).toHaveBeenCalledOnce();
  await act(async () => root.render(view(false)));
  expect(host.querySelector('.rate__commit')).toBeNull();
  await act(async () => vi.advanceTimersByTimeAsync(500));
  expect(state.mock.lastCall![0].cursorIndex).toBe(0);
});

it('shows the first group by default without a sticky header and retains subsequent markers', async () => {
  const groupBy = (item: Row) => item === items[0] ? 'Today' : 'Tomorrow';
  const labels = () => Array.from(host.querySelectorAll('.smart-list__group-marker'), node => node.textContent);
  await act(async () => root.render(<SmartList items={items} renderItem={row}
    config={{ groupBy, showStickyHeader: false }} />));
  expect(labels()).toEqual(['Today', 'Tomorrow']);
  await act(async () => root.render(<SmartList items={items} renderItem={row}
    config={{ groupBy, showStickyHeader: false, showFirstGroupMarker: false }} />));
  expect(labels()).toEqual(['Tomorrow']);
});

it('does not repeat a fixed first heading, even when a custom marker is requested', async () => {
  const showGroupMarker = vi.fn(() => true);
  await act(async () => root.render(<SmartList items={items} renderItem={row}
    config={{ groupBy: () => 'Today', showGroupMarker }} />));
  expect(element('.smart-list__sticky-label').textContent).toBe('Today');
  expect(host.querySelector('.smart-list__group-marker')).toBeNull();
  expect(showGroupMarker).not.toHaveBeenCalled();
  const port = element('.smart-list__item-shell').closest('.smart-list')!;
  Object.defineProperties(port, { clientHeight: {value: 50}, scrollHeight: {value: 200} });
  await act(async () => { port.dispatchEvent(new Event('scroll')); });
  expect(element('.smart-list__group-marker').textContent).toBe('Today');
  expect(showGroupMarker).toHaveBeenCalledWith(expect.objectContaining({ groupIndex: 0, scrollable: true }));
});

it.each(['retained','remounted','unrelated','missing','unchanged','hidden'])(
  'anchors a reversed history read to the last visible message (%s)', async mode => {
    const data = Array.from({length:302}, (_,i) => ({id:String(i)}));
    let finish!: () => void;
    const load = ({page}:ListQuery) => page
      ? new Promise<{items:Row[],total:number}>(resolve => { finish = () => resolve({items:data.slice(300),total:302}); })
      : {items:data.slice(0,300),total:302,nextCursor:'older'};
    await act(async () => root.render(<SmartList loadPage={load} renderItem={row}
      config={{pageSize:300, initialPageSize:300, mobilePageSizeCap:null, listFlow:'reverse', listLayout:'thread',
        trackBy:(_,row) => row.id, loadTriggerEdge:'end', mergeStrategy:'append', showStickyHeader:false,
        showFirstGroupMarker:true, groupBy:row => String(Math.floor(Number(row.id)/10))}}/>));
    const port = element('.smart-list--thread');
    Object.defineProperties(port,{clientHeight:{value:200},scrollHeight:{value:30200}});
    const frames: FrameRequestCallback[]=[];
    vi.stubGlobal('requestAnimationFrame',mode === 'unchanged' ? undefined : (fn:FrameRequestCallback) => frames.push(fn));
    vi.stubGlobal('cancelAnimationFrame',vi.fn());
    const measure = vi.fn((index:number) => new DOMRect(0,
      mode === 'hidden' ? -200 : 100 - index*100 - port.scrollTop, 300,100));
    port.querySelectorAll<HTMLElement>('[data-smart-list-index]').forEach((item,index) => {
      item.getBoundingClientRect = () => measure(index);
    });
    port.scrollTop = -29950;
    await act(async () => {port.dispatchEvent(new Event('scroll'));});
    port.scrollTop = -29765;
    await act(async () => { finish(); });
    expect(measure.mock.calls.length).toBeLessThanOrEqual(11);
    if (mode === 'unchanged' || mode === 'hidden') {
      expect(frames).toHaveLength(0);
      expect(port.scrollTop).toBe(-29765);
      return;
    }
    const anchor = element('[data-smart-list-index="299"]');
    const before = anchor.getBoundingClientRect().top;
    const current = mode === 'retained' ? anchor : anchor.cloneNode(true) as HTMLElement;
    if (current !== anchor) anchor.replaceWith(current);
    if (mode === 'unrelated') current.dataset.smartListAnchor = 'different';
    if (mode === 'missing') current.remove();
    current.getBoundingClientRect = () => new DOMRect(0, -29800 - port.scrollTop - 28, 300,100);
    act(() => { frames.shift()!(10); frames.shift()!(20); });
    if (mode === 'retained' || mode === 'remounted') {
      expect(port.scrollTop).toBe(-29793);
      expect(current.getBoundingClientRect().top).toBe(before);
    } else expect(port.scrollTop).toBe(-29765);
    if (current !== anchor && current.isConnected) current.replaceWith(anchor);
    if (mode === 'missing') port.append(anchor);
  });
