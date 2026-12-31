import { listPageCases } from '../../common/testing/list-page-cases';
import { act, createRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Observable, of, Subject } from 'rxjs';
import { SmartList, type SmartListHandle } from './smart-list';
import { DetailCard, HeaderCard, InfoCard, ImageCard, PairCard, PaymentCard, SingleRow, TextCard } from './cards';
import type { ListQuery, PageResult } from './foundation';

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

type Item = { id: string; title: string; revision: number };
const rows = Array.from({ length: 35 }, (_, i) => ({ id: String(i + 1), title: 'Title ' + (i + 1), revision: 1 }));
const render = (item: Item) => <SingleRow card={item} />;
const select = (css: string) => host.querySelector<HTMLElement>(css)!;
const selector = '[data-single-row-id="2"]';

it('loads 20 then 10 then 5, retains keyed siblings through edits and updates totals without refetching', async () => {
  const ref = createRef<SmartListHandle<Item>>();
  const load = vi.fn(({ pageSize, cursor }: ListQuery) => {
    const start = Number(cursor || 0);
    return of({
      items: rows.slice(start, start + pageSize),
      total: 35,
      nextCursor: start + pageSize < 35 ? String(start + pageSize) : null
    });
  });
  const state = vi.fn();
  await act(async () =>
    root.render(
      <SmartList
        ref={ref}
        loadPage={load}
        config={{ initialPageSize: 20, pageSize: 10 }}
        renderItem={render}
        onStateChange={state}
      />
    )
  );
  const sibling = select(selector);
  expect(sibling).toBeTruthy();
  await act(() => ref.current!.loadMore());
  await act(() => ref.current!.loadMore());
  expect(load.mock.calls.map(([q]) => [q.pageSize, q.cursor])).toEqual([
    [20, undefined],
    [10, '20'],
    [10, '30']
  ]);
  expect(ref.current!.itemsSnapshot()).toEqual(rows);
  act(() => {
    ref.current!.patchVisibleItem('1', { title: 'Updated' });
    ref.current!.removeVisibleItemByIdentity('35');
  });
  expect(select(selector)).toBe(sibling);
  expect(host.textContent).toContain('Updated');
  expect(state.mock.lastCall?.[0]).toMatchObject({ total: 34, hasMore: false });
  expect(load).toHaveBeenCalledTimes(3);
});

it('refreshes the whole loaded window on reconnect and continues from its tail', async () => {
  const ref = createRef<SmartListHandle<Item>>();
  const load = vi.fn(({ pageSize, cursor }: ListQuery) => {
    const start = Number(cursor || 0);
    return { items: rows.slice(start, start + pageSize), total: 35, nextCursor: String(start + pageSize) };
  });
  await act(async () =>
    root.render(
      <SmartList ref={ref} loadPage={load} config={{ pageSize: 5, initialPageSize: 5 }} renderItem={render} />
    )
  );
  await act(() => ref.current!.loadMore());
  await act(() => ref.current!.refreshVisibleItems());
  expect(load.mock.lastCall?.[0]).toMatchObject({ pageSize: 10, page: 0 });
  await act(() => ref.current!.loadMore());
  expect(load.mock.lastCall?.[0]).toMatchObject({ cursor: '10', page: 2 });
  expect(ref.current!.itemsSnapshot()).toEqual(rows.slice(0, 15));
});

it('cancels the old query, unsubscribes and ignores late replies while switching pages', async () => {
  let original!: AbortSignal;
  const dispose = vi.fn();
  const load = vi.fn((q: ListQuery, { signal }: { signal?: AbortSignal }) => {
    if (q.view === 'day') {
      original = signal!;
      return new Observable<PageResult<Item>>(() => dispose);
    }
    return Promise.resolve({ items: [rows[1]], total: 1 });
  });
  await act(async () => root.render(<SmartList query={{ view: 'day' }} loadPage={load} renderItem={render} />));
  await act(async () => root.render(<SmartList query={{ view: 'list' }} loadPage={load} renderItem={render} />));
  expect(original.aborted).toBe(true);
  expect(dispose).toHaveBeenCalledOnce();
  expect(select(selector).textContent).toContain('Title 2');
});

it('polls the visible window once, merges revisions, preserves ordering and aborts on unmount', async () => {
  vi.useFakeTimers();
  const stop = vi.fn();
  const load = vi
    .fn()
    .mockResolvedValueOnce({ upserts: [{ ...rows[2], revision: 2 }, rows[3]], removedIds: ['1'], total: 3 })
    .mockImplementation(
      (_q, _snapshot, ctx) =>
        new Promise((resolve) =>
          ctx.signal.addEventListener('abort', () => {
            stop();
            resolve(null);
          })
        )
    );
  const ref = createRef<SmartListHandle<Item>>();
  await act(async () =>
    root.render(
      <SmartList
        ref={ref}
        loadPage={() => of({ items: rows.slice(0, 3), total: 3 })}
        config={{
          cacheable: true,
          pollIntervalMs: 100,
          sortable: { sortKey: (item) => -Number(item.id) },
          pollDelta: { revision: (item) => item.revision, position: (item) => item.id, load }
        }}
        renderItem={render}
      />
    )
  );
  const sibling = select(selector);
  await act(() => vi.advanceTimersByTimeAsync(100));
  expect(load.mock.calls[0][1].loadedTail).toEqual({ id: '1', position: '1' });
  expect(ref.current!.itemsSnapshot().map((item) => [item.id, item.revision])).toEqual([
    ['4', 1],
    ['3', 2],
    ['2', 1]
  ]);
  expect(select(selector)).toBe(sibling);
  await act(() => vi.advanceTimersByTimeAsync(400));
  expect(load).toHaveBeenCalledTimes(2);
  act(() => root.render(null));
  expect(stop).toHaveBeenCalledOnce();
});

it('polls local rows without a page loader and ignores blank delta keys', async () => {
  vi.useFakeTimers();
  const ref = createRef<SmartListHandle<Item>>();
  const state = vi.fn();
  const updated = { ...rows[2], title: 'Edited', revision: 2 };
  const blank = { ...rows[3], id: ' ', title: 'Local note' };
  const draft = { ...rows[5], id: '', title: 'Draft' };
  const load = vi.fn(() => of({
    removedIds: [' 1 ', ' '],
    upserts: [updated, { ...blank, title: 'No key' }, rows[4]],
    total: 6
  }));
  await act(async () => root.render(<SmartList ref={ref} items={[rows[0], blank, draft, rows[1], rows[2]]}
    config={{ pageSize: 2, pollIntervalMs: 100, cacheable: { identity: item => ' ' + item.id + ' ' },
      pollDelta: { revision: item => item.revision, position: (_item, index) => index, load } }}
    renderItem={render} onStateChange={state}/>));
  const retained = select(selector);
  expect(load).not.toHaveBeenCalled();
  await act(() => vi.advanceTimersByTimeAsync(100));
  expect(load).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ page: 0, pageSize: 2, cursor: undefined }),
    { knownItems: rows.slice(0, 3).map(({ id, revision }) => ({ id, revision })), loadedTail: { id: '3', position: 4 } },
    expect.objectContaining({ signal: expect.anything() })
  );
  expect(ref.current!.itemsSnapshot()).toEqual([blank, draft, rows[1], updated, rows[4]]);
  expect(state.mock.lastCall?.[0]).toMatchObject({ total: 6, hasMore: true, loading: false });
  expect(select(selector)).toBe(retained);
  expect(host.textContent).toContain('Edited');
  expect(await ref.current!.preloadNextListPage()).toBe(false);
  expect(load).toHaveBeenCalledOnce();
});

it('keeps a local deletion when an earlier standalone delta arrives and accepts the next refresh', async () => {
  const ref = createRef<SmartListHandle<Item>>();
  const pending = new Subject<{ upserts: Item[]; removedIds: string[]; total: number }>();
  const load = vi.fn(() => pending);
  await act(async () => root.render(<SmartList ref={ref} items={rows.slice(0, 3)} renderItem={render}
    config={{ cacheable: { identity: item => item.id },
      pollDelta: { revision: item => item.revision, position: item => item.id, load } }}/>));
  const list = ref.current!;
  act(() => { list.adjustVisibleTotal(5); });
  await act(async () => {
    const stale = list.refreshVisibleItems();
    expect(list.removeVisibleItemByIdentity('2')).toBe(true);
    pending.next({ upserts: [rows[1]], removedIds: ['3'], total: 8 });
    await stale;
  });
  expect(list.itemsSnapshot()).toEqual([rows[0], rows[2]]);
  expect(list.totalItemCount()).toBe(7);
  expect(select(selector)).toBeNull();
  await act(async () => {
    const fresh = list.refreshVisibleItems();
    pending.next({ upserts: [rows[3]], removedIds: ['3'], total: Number.NaN });
    await fresh;
  });
  expect(load).toHaveBeenCalledTimes(2);
  expect(list.itemsSnapshot()).toEqual([rows[0], rows[3]]);
  expect(list.totalItemCount()).toBe(7);
});

it('honours mobile caps, retains useful data on background failure and exposes a failed initial read', async () => {
  vi.stubGlobal('innerWidth', 390);
  vi.useFakeTimers();
  const load = vi
    .fn()
    .mockResolvedValueOnce({ items: rows.slice(0, 6), total: 6 })
    .mockRejectedValue(new Error('offline'));
  const config = { initialPageSize: 20, pageSize: 10, pollIntervalMs: 50 };
  await act(async () => root.render(<SmartList config={config} loadPage={load} renderItem={render} />));
  expect(load.mock.calls[0][0].pageSize).toBe(6);
  await act(() => vi.advanceTimersByTimeAsync(50));
  expect(select(selector)).toBeTruthy();
  expect(select('[role=alert]')).toBeNull();
  await act(async () =>
    root.render(<SmartList query={{ view: 'day' }} config={config} loadPage={load} renderItem={render} />)
  );
  expect(select('[role=alert]')).toBeTruthy();
});

it.each(['month', 'week'] as const)(
  'uses the %s adapter and navigates to a different requested interval',
  async (view) => {
    const load = vi.fn(() => of({ items: [rows[0]], total: 1 }));
    const chosen = vi.fn();
    const start = new Date(2026, 9, 12, 10);
    const end = new Date(2026, 9, 12, 12);
    await act(async () =>
      root.render(
        <SmartList<Item>
          config={{
            pageSize: { list: 10, week: 50, month: 50 },
            initialPageSize: 20,
            calendar: {
              initialAnchor: start,
              resolveDateRange: () => ({ start, end }),
              badgeLabel: (item) => item.title
            }
          }}
          query={{ view }}
          loadPage={load}
          onItemSelect={chosen}
        />
      )
    );
    act(() => select('.smart-list__calendar-badge').click());
    expect(chosen.mock.calls[0][0].item).toBe(rows[0]);
    const next = select('[data-guide-field=pagination-next]');
    await act(async () => next.focus());
    expect(load).toHaveBeenCalledTimes(2);
    await act(async () => next.click());
    await act(async () => select('[data-guide-field=pagination-prev]').click());
    expect(load).toHaveBeenCalledTimes(2);
    expect(select('.smart-list__calendar-badge')).toBeTruthy();
    const queries = load.mock.calls as unknown as [ListQuery][];
    expect(queries[0][0].pageSize).toBe(50);
    expect(queries[0][0].rangeStart).not.toBe(queries[1][0].rangeStart);
  }
);

it('renders overlapping timeline spans on independent lanes and selects a keyboard-focused range', async () => {
  const chosen = vi.fn();
  await act(async () =>
    root.render(
      <SmartList<Item>
        config={{
          timeline: {
            resolveRange: () => ({ startOffsetMinutes: 10, endOffsetMinutes: 40 }),
            badgeLabel: (item) => item.title
          }
        }}
        query={{ view: 'timeline' }}
        items={rows.slice(0, 2)}
        onItemSelect={chosen}
      />
    )
  );
  const spans = host.querySelectorAll<HTMLElement>('.smart-list__timeline-span');
  expect(spans).toHaveLength(2);
  expect(spans[0].style.top).not.toBe(spans[1].style.top);
  act(() => spans[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
  expect(chosen.mock.calls[0][0]).toMatchObject({ timelineStartOffsetMinutes: 10, timelineEndOffsetMinutes: 40 });
});

it('isolates overlay and selection events from gallery activation and sanitizes article markup', () => {
  const onAction = vi.fn(),
    onSelect = vi.fn(),
    onSelectionChange = vi.fn();
  act(() =>
    root.render(
      <>
        <InfoCard
          card={{
            id: 'a',
            title: 'A',
            clickable: true,
            imageUrls: ['1', '2'],
            mediaStart: { actionId: 'edit', label: 'Edit' },
            selection: { selected: false, ariaLabel: 'Choose' }
          }}
          {...{ onAction, onSelect, onSelectionChange }}
        />
        <DetailCard
          card={{ title: 'Detail', contentHtml: '<p>Text</p><img src="x" onerror="bad()"><script>bad()</script>' }}
        />
      </>
    )
  );
  act(() => select('[data-guide-field=card-badge-start]').click());
  act(() => select('[data-guide-field=card-selection]').click());
  expect(onSelect).not.toHaveBeenCalled();
  expect(onAction.mock.calls[0][0]).toBe('edit');
  expect(onSelectionChange).toHaveBeenCalledOnce();
  act(() => select('[data-info-card-id]').click());
  expect(select('.ui-info-card__image-progress span:last-child').classList.contains('is-current')).toBe(true);
  expect(onSelect).toHaveBeenCalledOnce();
  expect(select('.ui-detail-card__body').textContent).toBe('Text');
  expect(select('script,[onerror]')).toBeNull();
});

it('keeps disabled media, payment and read-only selection inert and handles independent pair slides', () => {
  const clicked = vi.fn();
  act(() =>
    root.render(
      <>
        <PaymentCard
          selectable
          onSelect={clicked}
          card={{
            id: 'p',
            brand: 'Card',
            provider: 'stripe',
            last4: '1234',
            expiryMonth: 3,
            expiryYear: 2030,
            artworkUrl: '',
            disabled: true,
            cardholderName: 'Holder'
          }}
        />
        <TextCard title="Select" selection={{ selected: true, readOnly: true }} onSelectionToggle={clicked} />
        <ImageCard
          card={{
            id: 'pic',
            title: 'Image',
            layout: 'overlay',
            mediaActions: [{ id: 'go', icon: 'add', disabled: true }]
          }}
          onAction={clicked}
        />
        <PairCard
          card={{
            rowId: 'pair',
            slots: ['a', 'b'].map((key) => ({
              key,
              label: key,
              slides: [1, 2].map((n) => ({ imageUrl: key + n, primaryLine: key + n }))
            }))
          }}
        />
      </>
    )
  );
  act(() => {
    select('.payment-card').click();
    select('.ui-image-card__action').click();
    select('.activities-rate-pair-inline-card-start button:last-child').click();
  });
  expect(clicked).not.toHaveBeenCalled();
  expect(select('.ui-text-card__selection')).toBeNull();
  expect(host.textContent).toContain('03/30');
  expect(host.textContent).toContain('a2');
  expect(host.textContent).toContain('b1');
});

it('keeps initials visible when the profile image cannot load', async () => {
  vi.stubGlobal(
    'Image',
    class {
      onerror?: () => void;
      set src(_url: string) {
        this.onerror?.();
      }
    }
  );
  await act(async () => root.render(<HeaderCard model={{ imageUrl: '/missing.png', initials: 'AM' }} />));
  const avatar = select('.header-card__avatar');
  expect(avatar.textContent).toBe('AM');
  expect(avatar.classList.contains('has-photo')).toBe(false);
});

it('routes row selection from keyboard and content clicks without hijacking nested controls', async () => {
  const chosen = vi.fn();
  const action = vi.fn();
  await act(async () => root.render(
    <SmartList items={rows.slice(0, 1)} onItemSelect={chosen}
      renderItem={row => <><span>{row.title}</span><button onClick={action}>Manage</button></>} />
  ));
  const row = select('[data-smart-list-index="0"]');
  const key = (element: HTMLElement, value: string) => element.dispatchEvent(
    new KeyboardEvent('keydown', { key: value, bubbles: true, cancelable: true })
  );
  expect(row.tabIndex).toBe(0);
  expect(key(row, 'Enter')).toBe(false);
  expect(key(row, ' ')).toBe(false);
  expect(key(row, 'Escape')).toBe(true);
  row.querySelector('span')!.click();
  const button = row.querySelector('button')!;
  expect(key(button, 'Enter')).toBe(true);
  button.click();
  expect(action).toHaveBeenCalledOnce();
  expect(chosen).toHaveBeenCalledTimes(3);
  expect(chosen.mock.lastCall?.[0].item).toBe(rows[0]);
});

it('preserves selected objects across reordered updates and skips unchanged snapshots', async () => {
  const ref = createRef<SmartListHandle<Item>>();
  const state = vi.fn();
  await act(async () => root.render(
    <SmartList ref={ref} items={rows.slice(0, 2)} onStateChange={state} renderItem={render}
      config={{ cacheable: { identity: row => row.id, equals: (a, b) => a.revision === b.revision } }} />
  ));
  const list = ref.current!;
  const changed = { ...rows[1], revision: 2, title: 'Revised' };
  const sibling = select('[data-single-row-id="1"]');
  act(() => { expect(list.syncVisibleItems([changed, { ...rows[0] }])).toBe(true); });
  expect(list.itemsSnapshot()[1]).toBe(rows[0]);
  expect(select('[data-single-row-id="1"]')).toBe(sibling);
  const window = list.itemsSnapshot();
  state.mockClear();
  act(() => { expect(list.syncVisibleItems([{ ...changed }, { ...rows[0] }])).toBe(false); });
  expect(list.itemsSnapshot()).toBe(window);
  expect(state).not.toHaveBeenCalled();
});

it('rejects duplicate reinsertion and limits new tail rows to already loaded groups', async () => {
  const ref = createRef<SmartListHandle<Item>>();
  await act(async () => root.render(
    <SmartList ref={ref} items={rows.slice(0, 2)} renderItem={render}
      config={{ pageSize: 2, groupBy: row => Number(row.id) < 4 ? 'Current' : 'Next' }} />
  ));
  const list = ref.current!;
  act(() => {
    list.syncVisibleItems(rows.slice(0, 2), 8);
    expect(list.reinsertVisibleItem({ ...rows[1] })).toBe(false);
    expect(list.reinsertVisibleItem(rows[3], { loadedRange: 'before-or-within' })).toBe(false);
    expect(list.reinsertVisibleItem(rows[2], { loadedRange: 'before-or-within' })).toBe(true);
  });
  expect(list.itemsSnapshot()).toEqual(rows.slice(0, 3));
  act(() => {
    expect(list.removeVisibleItems(row => row.id !== '1')).toBe(true);
    expect(list.reinsertVisibleItem(rows[3], { loadedRange: 'before-or-within' })).toBe(true);
  });
  expect(list.itemsSnapshot()).toEqual([rows[0], rows[3]]);
});

it('identifies converted rows for patch, insert and removal without fetching another page', async () => {
  const ref = createRef<SmartListHandle<Item>>();
  const convert = (source: unknown): Item => ({ ...rows[0], ...(source as Partial<Item>) });
  await act(async () => root.render(
    <SmartList ref={ref} items={[rows[0]]} renderItem={render}
      config={{ converter: { convert, convertList: items => items.map(convert) } }} />
  ));
  const list = ref.current!;
  act(() => {
    expect(list.patchConvertedVisibleItem({ id: 'missing' })).toBe(false);
    expect(list.patchConvertedVisibleItem({ id: '1', title: 'Edited' })).toBe(true);
    expect(list.upsertConvertedVisibleItem({ id: '2', title: 'Added' })).toBe(true);
    expect(list.upsertConvertedVisibleItem({ id: '2', title: 'Updated' })).toBe(true);
    expect(list.removeVisibleItemByIdentity('missing')).toBe(false);
  });
  expect(list.itemsSnapshot().map(item => item.title)).toEqual(['Edited', 'Updated']);
});

it('serializes competing list refreshes and cancels work queued by an unmounted list', async () => {
  vi.useFakeTimers();
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  const result = { items: rows.slice(0, 1), total: 1 };
  const first = vi.fn().mockReturnValueOnce(result).mockImplementation(() => pending.then(() => result));
  const second = vi.fn().mockReturnValue(result);
  const config = { pollIntervalMs: 100 };
  const firstList = <SmartList config={config} loadPage={first} renderItem={render} />;
  await act(async () => root.render(<>{firstList}<SmartList config={config} loadPage={second} renderItem={render} /></>));
  await act(() => vi.advanceTimersByTimeAsync(100));
  expect(first).toHaveBeenCalledTimes(2);
  expect(second).toHaveBeenCalledOnce();
  await act(async () => root.render(<>{firstList}</>));
  await act(async () => release());
  expect(second).toHaveBeenCalledOnce();
  await act(() => vi.advanceTimersByTimeAsync(100));
  expect(first).toHaveBeenCalledTimes(3);
});

it('merges default filters and resets only the changed query while preserving a pending presentation switch', async () => {
  const page = new Subject<PageResult<Item>>();
  const load = vi.fn((_query: ListQuery) => page);
  const changed = vi.fn();
  const config = {
    defaultView: 'day', defaultSort: 'time', defaultDirection: 'desc' as const,
    defaultFilters: { scope: 'all', available: true }
  };
  const display = (presentation: 'list' | 'fullscreen') => <SmartList config={config} loadPage={load}
    presentation={presentation} renderItem={render} onViewChange={changed} />;
  await act(async () => root.render(display('list')));
  expect(load.mock.calls[0][0]).toMatchObject({
    page: 0, view: 'day', sort: 'time', direction: 'desc', filters: config.defaultFilters
  });
  const surface = select('.smart-list__surface');
  await act(async () => root.render(display('fullscreen')));
  expect(select('.smart-list__surface--fullscreen')).toBe(surface);
  await act(async () => root.render(display('list')));
  expect(load).toHaveBeenCalledOnce();
  expect(changed).not.toHaveBeenCalled();
  await act(async () => root.render(<SmartList<Item, { scope: string; available?: boolean }> config={config}
    loadPage={load} renderItem={render} onViewChange={changed}
    query={{ page: 9, view: 'distance', sort: 'meters', direction: 'asc', groupBy: 'city', filters: { scope: 'mine' } }} />));
  expect(load).toHaveBeenCalledTimes(2);
  expect(load.mock.calls[1][0]).toMatchObject({
    page: 0, view: 'distance', sort: 'meters', direction: 'asc', groupBy: 'city',
    filters: { scope: 'mine', available: true }
  });
  expect(changed).toHaveBeenCalledExactlyOnceWith('distance');
});

it('resolves the page size by requested view even without a custom calendar renderer', async () => {
  const load = vi.fn((_query: ListQuery) => ({ items: rows.slice(0,1), total: 1 }));
  const config = { pageSize: { list: 20, week: 14, month: 42 }, mobilePageSizeCap: null };
  for (const [view,pageSize] of [['day',20],['week',14],['month',42],['timeline',20],['distance',20]] as const) {
    await act(async () => root.render(<SmartList config={config} loadPage={load} query={{ view }} />));
    expect(load.mock.lastCall?.[0]).toMatchObject({ view, page: 0, pageSize });
  }
});

it('replaces an empty list and sticky header with an accessible external error and recovers without reading again', async () => {
  const load = vi.fn().mockRejectedValue(new Error('Unavailable'));
  const config = { emptyPlacement: 'start' as const, emptyLabel: 'No tasks', emptyStickyLabel: 'Tasks' };
  const view = (emptyError:string | null) => <SmartList config={config} loadPage={load} emptyError={emptyError}/>;
  await act(async () => root.render(view('Could not load tasks')));
  expect(select('.smart-list__empty--error[role=alert]').textContent).toContain('Could not load tasks');
  expect(select('.smart-list__empty--start,.smart-list__sticky')).toBeNull();
  expect(host.textContent).not.toContain('No tasks');
  await act(async () => root.render(view(null)));
  expect(select('[role=alert]')).toBeNull();
  expect(select('.smart-list__empty--start[role=status]').textContent).toContain('No tasks');
  expect(select('.smart-list__sticky').textContent).toBe('Tasks');
  expect(load).toHaveBeenCalledOnce();
});

it.each(['vertical','horizontal'] as const)('renders configured empty copy inside the %s card grid', async orientation => {
  await act(async () => root.render(<SmartList items={[]} config={{
    listLayout:'card-grid', orientation, desktopColumns:3, emptyLabel:'No notifications', emptyDescription:'Check again later'
  }}/>));
  const content = select('.smart-list--desktop-columns-3 .smart-list__empty');
  expect(content.textContent).toContain('No notifications');
  expect(content.textContent).toContain('Check again later');
});

it.each([true,false])('keeps a slow carousel load on its CSS timer independently of showEmptyState=%s', async showEmptyState => {
  vi.useFakeTimers();
  const pending = new Subject<PageResult<Item>>();
  const load = vi.fn(() => pending);
  const state = vi.fn();
  await act(async () => root.render(<SmartList config={{
    listLayout:'card-grid', orientation:'horizontal', compactHorizontal:true, desktopColumns:1,
    headerProgress:{enabled:true}, showEmptyState
  }} loadPage={load} onStateChange={state} renderItem={render}/>));
  const list = select('.smart-list--horizontal.smart-list--compact-horizontal');
  expect(list.querySelector('.smart-list__empty')).toBeNull();
  expect(select('.app-indicator--bar.is-state-loading')).not.toBeNull();
  await act(() => vi.advanceTimersByTimeAsync(3500));
  expect(state.mock.lastCall?.[0].loadingOverdue).toBe(true);
  expect(select('.app-indicator__bar-loading.is-timed')).not.toBeNull();
  expect(select('.is-state-loading-overdue,.is-state-error')).toBeNull();
  await act(async () => pending.next({items:[],total:0}));
  expect(select('.smart-list--horizontal')).toBe(list);
  expect(list.querySelector('.smart-list__empty')?.textContent).toBe(showEmptyState ? 'no.items' : undefined);
  expect(load).toHaveBeenCalledOnce();
});

it('removes the timed loading ring when a compact carousel receives its first card', async () => {
  const pending = new Subject<PageResult<Item>>();
  await act(async () => root.render(<SmartList config={{
    orientation:'horizontal', compactHorizontal:true, showEmptyState:false,
    headerProgress:{enabled:true,kind:'load-ring',tone:'bright'}
  }} loadPage={() => pending} renderItem={render}/>));
  const ring = select('.smart-list__header-progress-shell--centered .app-indicator-host--tone-bright');
  expect(ring.style.getPropertyValue('--app-indicator-duration')).toBe('3000ms');
  expect(ring.querySelector('.app-indicator__load-ring-progress.is-timed')).not.toBeNull();
  expect(select('.app-indicator--bar')).toBeNull();
  await act(async () => pending.next({items:[rows[0]],total:1}));
  expect(select('.smart-list__header-progress-shell,.smart-list__empty')).toBeNull();
  expect(select('.smart-list--horizontal').textContent).toContain('Title 1');
});

it('starts on the requested horizontal row once and preserves navigation when more rows load', async () => {
  const state = vi.fn();
  const ref = createRef<SmartListHandle<Item>>();
  const scroll = vi.fn();
  const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollIntoView');
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: scroll });
  try {
    const loadPage = ({page}: ListQuery) => ({
      items: rows.slice(page * 3, page * 3 + 3), total: 6, nextCursor: page ? null : '3'
    });
    await act(async () => root.render(<SmartList ref={ref} loadPage={loadPage} renderItem={render}
      config={{orientation: 'horizontal', pageSize: 3, pagination: {mode: 'arrows', initialIndex: 5}}}
      onStateChange={state} />));
    expect(state.mock.calls.find(([s]) => s.items.length)?.[0].cursorIndex).toBe(2);
    expect(scroll.mock.instances[0]).toBe(select('[data-smart-list-index="2"]'));
    expect(scroll).toHaveBeenCalledExactlyOnceWith({ block: 'nearest', inline: 'start', behavior: 'instant' });
    await act(async () => select('[data-guide-field="pagination-prev"]').click());
    await act(() => ref.current!.loadMore());
    expect(ref.current!.visibleItemCount()).toBe(6);
    expect(state.mock.lastCall?.[0].cursorIndex).toBe(1);
    expect(scroll).toHaveBeenCalledTimes(2);
  } finally {
    if (original) Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', original);
    else Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView');
  }
});

it('opens the first fullscreen stack on the configured horizontal card and keeps the next selection', async () => {
  const items = rows.slice(0, 3);
  const view = (initialIndex: number) => <SmartList items={items} renderItem={render} presentation="fullscreen"
    config={{orientation: 'horizontal', pagination: {mode: 'arrows', initialIndex}}} />;
  await act(async () => root.render(view(1)));
  expect(select('.smart-list__fullscreen-card--active [data-single-row-id="2"]')).not.toBeNull();
  await act(async () => select('[data-guide-field="pagination-next"]').click());
  await act(async () => root.render(view(0)));
  expect(select('.smart-list__fullscreen-card--active [data-single-row-id="3"]')).not.toBeNull();
});

it.each([['horizontal', 1.5, 1], ['horizontal', -1, 0], ['horizontal', NaN, 0], ['vertical', 2, 0]] as const)(
  'normalizes the initial %s index %s', async (orientation, initialIndex, expected) => {
    const state = vi.fn();
    await act(async () => root.render(<SmartList items={rows.slice(0, 3)} renderItem={render}
      config={{orientation, pagination: {mode: 'arrows', initialIndex}}} onStateChange={state} />));
    expect(state.mock.lastCall?.[0].cursorIndex).toBe(expected);
  }
);

it.each(['vertical','horizontal'] as const)('keeps arrows attached to the %s viewport and updates the active dot', async orientation => {
  const state = vi.fn();
  await act(async () => root.render(<SmartList items={rows.slice(0,3)} config={{
    orientation, pagination:{mode:'arrows', headerControls:true}, stickyHeaderClass:'controls', groupBy:() => 'Page'
  }} renderItem={render} onStateChange={state}/>));
  const header = select('.smart-list__sticky.controls');
  expect(header.closest('.smart-list') !== null).toBe(orientation === 'vertical');
  expect(header.textContent).toContain('Page');
  const previous = header.querySelector<HTMLButtonElement>('[data-guide-field="pagination-prev"]')!;
  const next = header.querySelector<HTMLButtonElement>('[data-guide-field="pagination-next"]')!;
  expect(previous.disabled).toBe(true);
  expect(next.disabled).toBe(false);
  await act(async () => next.click());
  expect(previous.disabled).toBe(false);
  expect(state.mock.lastCall?.[0]).toMatchObject({cursorIndex:1,cursorTotal:3,cursorProgress:0.5});
  if (orientation === 'horizontal') {
    expect(host.querySelectorAll('.smart-list__horizontal-dot')).toHaveLength(3);
    expect(select('.smart-list__horizontal-dot:nth-child(2).is-active')).not.toBeNull();
  } else expect(select('.smart-list__horizontal-dots')).toBeNull();
});

it('tracks total adjustments on a partially loaded page and keeps one request pending on repeated preload', async () => {
  const ref = createRef<SmartListHandle<Item>>();
  const state = vi.fn();
  const pending = new Subject<PageResult<Item>>();
  const load = vi.fn().mockReturnValueOnce({items:rows.slice(0,4),total:14,nextCursor:'4'}).mockReturnValue(pending);
  await act(async () => root.render(<SmartList ref={ref} loadPage={load} config={{pageSize:4}} renderItem={render} onStateChange={state}/>));
  const list = ref.current!;
  act(() => { expect(list.removeVisibleItems(item => item.id === '1' || item.id === '3')).toBe(true); });
  expect(state.mock.lastCall?.[0]).toMatchObject({total:12,hasMore:true});
  expect(list.itemsSnapshot()).toEqual([rows[1],rows[3]]);
  act(() => { expect(list.removeVisibleItems(() => true,{totalDelta:0})).toBe(true); });
  expect(state.mock.lastCall?.[0]).toMatchObject({total:12,hasMore:true});
  expect(list.removeVisibleItems(() => true)).toBe(false);
  expect(list.visibleItemCount()).toBe(0);
  let request!: Promise<void>;
  act(() => { request = list.loadMore(); });
  await act(() => list.loadMore());
  expect(load).toHaveBeenCalledTimes(2);
  expect(load.mock.lastCall?.[0]).toMatchObject({page:1,cursor:'4'});
  await act(async () => {
    pending.next({items:rows.slice(4,8),total:12,nextCursor:'8'});
    await request;
  });
  expect(list.itemsSnapshot()).toEqual(rows.slice(4,8));
});

it.each(['list','fullscreen'] as const)('keeps keyed %s rows bound to current sources and selection callbacks', async presentation => {
  const ref = createRef<SmartListHandle<Item>>();
  const chosen = vi.fn();
  const source = rows.slice(0,3);
  const load = vi.fn(() => ({items:source,total:4,nextCursor:'three'}));
  const convert = (item:unknown) => ({...item as Item, title:'View ' + (item as Item).title});
  const view = (selectMode:boolean) => <SmartList ref={ref} loadPage={load} presentation={presentation} onItemSelect={chosen}
    config={{selectMode, pagination:{mode:'arrows',retainFullscreen:true},
      converter:{convert, convertList:items => items.map(convert)}}}
    renderItem={(item, _index, context) =>
      <button data-card={item.id} data-source={(context.sourceItem as Item).title}
        data-select={context.selectMode} data-enabled={context.imagesEnabled} data-mode={context.presentation}
        data-cursor={context.query.cursor} onClick={event => context.selectItem(event.nativeEvent)}>{item.title}</button>}/>;
  await act(async () => root.render(view(false)));
  const list = ref.current!;
  const first = select('[data-card="1"]');
  expect(first.dataset).toMatchObject({source:'Title 1',mode:presentation,select:'false',cursor:'three',enabled:'true'});
  expect(list.sourceItemsSnapshot()).toEqual(source);
  if (presentation === 'fullscreen') {
    expect(select('.smart-list__fullscreen-card--active [data-card="1"]')).toBe(first);
    expect(host.querySelectorAll('.smart-list__fullscreen-card--preview[inert] [data-enabled="false"]')).toHaveLength(2);
  }
  await act(async () => root.render(view(true)));
  const updated = {...rows[0],title:'Edited'};
  act(() => {expect(list.patchConvertedVisibleItem(updated)).toBe(true);});
  expect(select('[data-card="1"]')).toBe(first);
  expect(first.dataset.source).toBe('Edited');
  expect(list.sourceItemSnapshot('1')).toBe(updated);
  first.click();
  expect(chosen).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
    item:convert(updated),sourceItem:updated,selectMode:true,sourceEvent:expect.any(Event)
  }));
  act(() => {expect(list.removeVisibleItemByIdentity('1')).toBe(true);});
  expect(list.sourceItemSnapshot('1')).toBeUndefined();
  expect(host.contains(first)).toBe(false);
  if (presentation === 'fullscreen') expect(select('.smart-list__fullscreen-card--active [data-card="2"]')).not.toBeNull();
  act(() => {expect(list.upsertConvertedVisibleItem(updated)).toBe(true);});
  expect(list.sourceItemsSnapshot()).toEqual([rows[1],rows[2],updated]);
  expect(load).toHaveBeenCalledOnce();
});

it('does not turn a closed fullscreen stack when a pending arrow request completes', async () => {
  const page = new Subject<PageResult<Item>>();
  const load = vi.fn((query: ListQuery) => query.cursor === 'tail'
    ? page : of({ items: [rows[0]], total: 3, nextCursor: 'tail' }));
  const state = vi.fn();
  const config = { pagination: { mode: 'arrows' as const, retainFullscreen: true } };
  const display = (presentation: 'fullscreen' | 'list') =>
    <SmartList<Item> config={config} presentation={presentation} loadPage={load}
      renderItem={render} onStateChange={state} />;
  await act(async () => root.render(display('fullscreen')));
  await act(async () => select('[data-guide-field=pagination-next]').click());
  expect(load).toHaveBeenCalledTimes(2);
  expect(state.mock.lastCall?.[0]).toMatchObject({ loading: true, cursorIndex: 0 });
  await act(async () => root.render(display('list')));
  await act(async () => page.next({ items: rows.slice(1, 3), total: 3, nextCursor: null }));
  expect(state.mock.lastCall?.[0]).toMatchObject({ items: rows.slice(0, 3), loading: false, cursorIndex: 0 });
  await act(async () => root.render(display('fullscreen')));
  expect(select('.smart-list__fullscreen-card--active [data-single-row-id="1"]')).not.toBeNull();
  expect(load).toHaveBeenCalledTimes(2);
});

it('switches between a live rating and arrow pagination without losing the selected score', async () => {
  const rate = vi.fn(), score = vi.fn((_row:Item | null) => 6);
  const view = (mode:'arrows'|'rating-stars') => <SmartList items={rows.slice(0,2)} renderItem={render}
    config={{pagination:{mode:() => mode,ratingBarConfig:() => ({label:'Rate'}),ratingBarValue:score,onRatingSelect:rate}}}/>;
  await act(async () => root.render(view('rating-stars')));
  expect((select('.rate__slider') as HTMLInputElement).value).toBe('6');
  expect(score.mock.lastCall?.[0]).toBe(rows[0]);
  select('.rate__commit').click();
  expect(rate).toHaveBeenCalledWith(rows[0],6,expect.objectContaining({page:0}),undefined);
  score.mockClear();
  await act(async () => root.render(view('arrows')));
  expect(select('.rate')).toBeNull();
  expect(select('[data-guide-field="pagination-next"]')).not.toBeNull();
  expect(score).not.toHaveBeenCalled();
});

it('refreshes source metadata even when an equivalent converted row is reused', async () => {
  const ref = createRef<SmartListHandle<Item>>();
  const selectItem = vi.fn();
  const convert = (source: unknown): Item => {
    const {id, title} = source as Item;
    return {...rows[0], id, title};
  };
  let source = {...rows[0], revision:1};
  const load = () => ({items:[source], total:1});
  await act(async () => root.render(<SmartList ref={ref} loadPage={load} onItemSelect={selectItem}
    config={{cacheable:{identity:item => item.id, equals:(a,b) => a.title === b.title},
      converter:{convert, convertList:items => items.map(convert)}}}
    renderItem={(item, index, context) =>
      <button onClick={e => context.selectItem(e.nativeEvent)}>{item.title}</button>}/>));
  const list = ref.current!;
  const first = list.itemsSnapshot()[0];
  source = {...source, revision:2};
  await act(async () => {await list.refreshVisibleItems();});
  expect(list.itemsSnapshot()[0]).toBe(first);
  expect(list.sourceItemSnapshot('1')).toBe(source);
  select('button').click();
  expect(selectItem).toHaveBeenCalledWith(expect.objectContaining({item:first,sourceItem:source}));
});

it('selects a timeline span on click and space but ignores unrelated keys', async () => {
  const select = vi.fn();
  await act(async () => root.render(<SmartList<Item> config={{timeline:{
    resolveRange:() => ({startOffsetMinutes:10, endOffsetMinutes:40}), badgeLabel:item => item.title,
    itemInteractive:() => true, useItemTemplate:() => false
  }}} query={{view:'timeline'}} items={rows.slice(0,1)} onItemSelect={select}/>));
  const span = host.querySelector<HTMLElement>('.smart-list__timeline-span')!;
  act(() => { span.dispatchEvent(new KeyboardEvent('keydown',{key:'Tab',bubbles:true})); });
  expect(select).not.toHaveBeenCalled();
  act(() => span.click());
  expect(select.mock.calls[0][0]).toMatchObject({timelineStartOffsetMinutes:10, timelineEndOffsetMinutes:40});
  const space = new KeyboardEvent('keydown',{key:' ',bubbles:true,cancelable:true});
  act(() => { span.dispatchEvent(space); });
  expect(space.defaultPrevented).toBe(true);
  expect(select).toHaveBeenCalledTimes(2);
});

it.each(listPageCases)('resolves paging for $name', async ({ count, total, extra, hasMore }) => {
  const state = vi.fn();
  const load = vi.fn(() => ({ items: rows.slice(0, count), total, ...extra }));
  const ref = createRef<SmartListHandle<Item>>();
  await act(async () => root.render(<SmartList ref={ref} loadPage={load} config={{ pageSize: 2 }}
    renderItem={render} onStateChange={state} />));
  expect(state.mock.lastCall?.[0]).toMatchObject({ total: Math.max(total, count), hasMore, loading: false });
  if (!hasMore) {
    await act(() => ref.current!.loadMore());
    expect(load).toHaveBeenCalledOnce();
  }
});

it('does not reopen an exhausted window when a visible row changes', async () => {
  const state = vi.fn();
  const load = vi.fn(() => ({ items: rows.slice(0, 2), total: 6, nextCursor: null }));
  const ref = createRef<SmartListHandle<Item>>();
  await act(async () => root.render(<SmartList ref={ref} loadPage={load} config={{ pageSize: 2 }}
    renderItem={render} onStateChange={state} />));
  expect(state.mock.lastCall?.[0]).toMatchObject({ hasMore: false });
  act(() => { ref.current!.patchVisibleItem('2', { title: 'Edited' }); });
  expect(state.mock.lastCall?.[0]).toMatchObject({ hasMore: false, total: 6 });
  await act(() => ref.current!.loadMore());
  expect(load).toHaveBeenCalledOnce();
  expect(host.textContent).toContain('Edited');
});

it('retains the page token through total adjustments and updates it when a sync only changes the token', async () => {
  const ref = createRef<SmartListHandle<Item>>();
  const state = vi.fn();
  const load = vi.fn((_q: ListQuery) => ({ items: rows.slice(0, 2), total: 10, nextCursor: 'first' }));
  await act(async () => root.render(<SmartList ref={ref} loadPage={load} config={{ pageSize: 2 }}
    renderItem={render} onStateChange={state} />));
  const list = ref.current!;
  const page = list.itemsSnapshot();
  act(() => {
    for (const delta of [NaN, Infinity, 0, 0.9]) expect(list.adjustVisibleTotal(delta)).toBe(false);
    expect(list.adjustVisibleTotal(-2.8)).toBe(true);
  });
  expect(state.mock.lastCall?.[0]).toMatchObject({ total: 8, query: { cursor: 'first' } });
  act(() => {
    expect(list.syncVisibleItems(page, { total: 8, nextCursor: ' updated ' })).toBe(true);
    expect(list.syncVisibleItems(page, { total: 8, nextCursor: 'updated' })).toBe(false);
  });
  expect(state.mock.lastCall?.[0].query.cursor).toBe('updated');
  const match = vi.fn((item: Item, index: number) => index === 0 && item.id === '1');
  expect(list.findVisibleItem(match)).toBe(rows[0]);
  expect(match).toHaveBeenCalledExactlyOnceWith(rows[0], 0);
  expect(list.findVisibleItem(item => item.id === 'missing')).toBeNull();
  act(() => {
    expect(list.adjustVisibleTotal(-50)).toBe(true);
    expect(list.adjustVisibleTotal(-1)).toBe(false);
  });
  expect(list.totalItemCount()).toBe(2);
  expect(await list.preloadNextListPage()).toBe(false);
  act(() => { list.replaceVisibleItems(page, { total: 8, hasMore: false, nextCursor: null }); });
  expect(state.mock.lastCall?.[0]).toMatchObject({ hasMore: false, query: { cursor: null } });
  expect(load).toHaveBeenCalledOnce();
});

it('allows a single forced preload after exhaustion and merges results using the updated cursor', async () => {
  const ref = createRef<SmartListHandle<Item>>();
  const next = new Subject<PageResult<Item>>();
  const load = vi.fn(({ page }: ListQuery) => page ? next : of({ items: rows.slice(0, 2), total: 2 }));
  await act(async () => root.render(<SmartList ref={ref} loadPage={load} config={{ pageSize: 2 }}
    renderItem={render} />));
  const list = ref.current!;
  act(() => { list.replaceVisibleItems(list.itemsSnapshot(), { total: 2, nextCursor: ' next ' }); });
  expect(await list.preloadNextListPage()).toBe(false);
  await act(async () => {
    const pending = list.preloadNextListPage({ force: true });
    expect(await list.preloadNextListPage({ force: true })).toBe(false);
    expect(load).toHaveBeenCalledTimes(2);
    expect(load.mock.lastCall?.[0]).toMatchObject({ cursor: 'next', page: 1 });
    next.next({ items: rows.slice(2, 4), total: 4, nextCursor: null });
    expect(await pending).toBe(true);
  });
  expect(list.itemsSnapshot()).toEqual(rows.slice(0, 4));
  act(() => { expect(list.removeVisibleItemByIdentity(' 2 ')).toBe(true); });
  expect(list.totalItemCount()).toBe(3);
  expect(list.sourceItemSnapshot('2')).toBeUndefined();
});

it('clips a timeline item spanning both sides of the visible window without losing its label or metadata', async () => {
  const chosen = vi.fn();
  await act(async () => root.render(<SmartList<Item> config={{timeline:{
    startOffsetMinutes:60,initialOffsetMinutes:60,stepMinutes:15,visibleDurationMinutes:60,
    resolveRange:() => ({startOffsetMinutes:30,endOffsetMinutes:150}),
    badgeLabel:item => item.title,badgeMeta:() => '  2 hours  ',useItemTemplate:false
  }}} query={{view:'timeline'}} items={[rows[0]]} onItemSelect={chosen}/>));
  const span = select('.smart-list__timeline-span--continues-before.smart-list__timeline-span--continues-after');
  expect(span.querySelector('small')?.textContent).toBe('2 hours');
  expect(span.querySelector('span')?.textContent).toBe(rows[0].title);
  expect(span.style.left).toBe('0%');
  expect(span.style.width).toBe('100%');
  act(() => span.click());
  expect(chosen).toHaveBeenCalledWith(expect.objectContaining({timelineStartOffsetMinutes:30,timelineEndOffsetMinutes:150}));
});

it('defaults to the current month and allows keyboard focus on navigation in a locally populated calendar', async () => {
  vi.useFakeTimers({toFake:['Date']});
  vi.setSystemTime(new Date(2026,7,10,9));
  const state = vi.fn();
  await act(async () => root.render(<SmartList<Item> onStateChange={state} items={rows.slice(0,1)} query={{view:'month'}}
    config={{calendar:{resolveDateRange:() => ({start:new Date(2026,7,10,9),end:new Date(2026,7,10,10)})}}}/>));
  const current = state.mock.lastCall?.[0].query;
  expect(current.anchorDate).toContain('2026-08');
  const next = select('[data-guide-field=pagination-next]');
  act(() => next.focus());
  expect(state.mock.lastCall?.[0].query.anchorDate).toBe(current.anchorDate);
  act(() => next.click());
  expect(state.mock.lastCall?.[0].query.anchorDate).toContain('2026-09');
});

it('shows default guidance for an empty list and uses normal page size for the first background refresh', async () => {
  const ref = createRef<SmartListHandle<Item>>();
  const load = vi.fn().mockResolvedValueOnce({items:[],total:0}).mockResolvedValueOnce({items:[rows[0]],total:Number.NaN});
  await act(async () => root.render(<SmartList ref={ref} loadPage={load} renderItem={render}
    config={{pageSize:3,initialPageSize:7,showBackgroundLoadingProgress:q => q.page === 0}}/>));
  expect(select('.smart-list__empty h4').textContent).toBe('no.items');
  await act(async () => ref.current!.refreshVisibleItems());
  expect(load.mock.calls.map(([q]) => q.pageSize)).toEqual([7,3]);
  expect(ref.current!.totalItemCount()).toBe(1);
  expect(select('.smart-list__empty')).toBeNull();
});

it('receives the first row from a delta update without manufacturing an initial loaded tail', async () => {
  const ref = createRef<SmartListHandle<Item>>();
  const load = vi.fn(() => of({upserts:[rows[1]],removedIds:[],total:1}));
  await act(async () => root.render(<SmartList ref={ref} renderItem={render} loadPage={() => ({items:[],total:0})}
    config={{pollDelta:{revision:item => item.revision,position:item => item.id,load}}}/>));
  await act(async () => ref.current!.refreshVisibleItems());
  expect(load).toHaveBeenCalledWith(expect.anything(),{knownItems:[],loadedTail:null},expect.anything());
  expect(ref.current!.itemsSnapshot()).toEqual([rows[1]]);
  expect(select(selector)).not.toBeNull();
});

it('ignores a stale background response after a predicate update and does not publish an unchanged row', async () => {
  const ref = createRef<SmartListHandle<Item>>();
  let resolve!: (result:PageResult<Item>) => void;
  const load = vi.fn().mockResolvedValueOnce({items:[rows[0]],total:1})
    .mockReturnValueOnce(new Promise<PageResult<Item>>(done => {resolve=done;}));
  await act(async () => root.render(<SmartList ref={ref} loadPage={load} renderItem={render}/>));
  const list = ref.current!;
  const pending = list.refreshVisibleItems();
  const before = list.itemsSnapshot();
  expect(list.patchVisibleItem(item => item.id === '1',item => item)).toBe(false);
  expect(list.itemsSnapshot()).toBe(before);
  act(() => {expect(list.patchVisibleItem(item => item.id === '1',{title:'Local'})).toBe(true);});
  await act(async () => {
    resolve({items:[rows[0]],total:1});
    await pending;
  });
  expect(list.itemsSnapshot()[0].title).toBe('Local');
  expect(host.textContent).toContain('Local');
});

it('tracks primitive rows by their position and uses the converter selected from the current query', async () => {
  const ref = createRef<SmartListHandle<string>>();
  const convert = (source:unknown) => String(source).toUpperCase();
  const converter = vi.fn((_query:ListQuery) => ({convert,convertList:(items:readonly unknown[]) => items.map(convert)}));
  await act(async () => root.render(<SmartList<string> ref={ref} query={{sort:'name'}} config={{converter,cacheable:true}}
    loadPage={() => ({items:['hello','world'],total:2})} renderItem={item => <span>{item}</span>}/>));
  expect(converter).toHaveBeenCalledWith(expect.objectContaining({sort:'name'}));
  expect(ref.current!.itemsSnapshot()).toEqual(['HELLO','WORLD']);
  expect(ref.current!.sourceItemsSnapshot()).toEqual(['hello','world']);
  expect(ref.current!.sourceItemSnapshot('1')).toBe('world');
  await act(async () => root.render(<SmartList<string> ref={ref} items={['a','b']}
    renderItem={item => <span>{item}</span>}/>));
  expect(ref.current!.sourceItemsSnapshot()).toEqual(['a','b']);
  expect(ref.current!.sourceItemSnapshot('1')).toBe('b');
});

it('repositions rows with local sort keys after a partial update without loading another page', async () => {
  const ref = createRef<SmartListHandle<Item & {localSortKey:number}>>();
  const items = rows.slice(0,2).map((item,i) => ({...item,localSortKey:10-i}));
  await act(async () => root.render(<SmartList ref={ref} items={items} config={{sortable:true}}
    renderItem={item => <span>{item.title}</span>}/>));
  const list = ref.current!;
  expect(list.itemsSnapshot().map(item => item.id)).toEqual(['2','1']);
  act(() => {list.patchVisibleItem('1',{localSortKey:1});});
  expect(list.itemsSnapshot().map(item => item.id)).toEqual(['1','2']);
});

it('keeps distinct sources for identical primitive labels in templates, snapshots and both selection paths', async () => {
  const ref = createRef<SmartListHandle<string>>();
  const selectItem = vi.fn();
  const sources = ['source-a','source-b'];
  const convert = () => 'Same label';
  await act(async () => root.render(<SmartList<string> ref={ref} config={{
    cacheable:{identity:(_,index) => 'row-' + index},converter:{convert,convertList:list => list.map(convert)}
  }} loadPage={() => ({items:sources,total:2})} onItemSelect={selectItem}
    renderItem={(item,index,context) => <button data-source={String(context.sourceItem)}
      onClick={event => context.selectItem(event.nativeEvent)}>{item}</button>}/>));
  expect(ref.current!.sourceItemsSnapshot()).toEqual(sources);
  expect(ref.current!.sourceItemSnapshot(' row-1 ')).toBe('source-b');
  const second = select('[data-smart-list-index="1"]');
  expect(second.querySelector('button')?.dataset.source).toBe('source-b');
  act(() => second.querySelector('button')!.click());
  act(() => second.click());
  expect(selectItem.mock.calls.map(([event]) => [event.item,event.sourceItem])).toEqual([
    ['Same label','source-b'],['Same label','source-b']
  ]);
  act(() => {expect(ref.current!.removeVisibleItemByIdentity('row-0')).toBe(true);});
  expect(ref.current!.sourceItemsSnapshot()).toEqual(['source-b']);
  expect(ref.current!.sourceItemSnapshot('row-0')).toBe('source-b');
  expect(ref.current!.sourceItemSnapshot('row-1')).toBeUndefined();
  expect(select('[data-smart-list-index="0"] button').dataset.source).toBe('source-b');
});

it.each(['append','prepend'] as const)('pairs primitive labels with their source across %s and a refresh', async mergeStrategy => {
  const ref = createRef<SmartListHandle<string>>();
  const convert = () => 'Booked';
  const loadPage = vi.fn()
    .mockReturnValueOnce({items:['first'],total:2})
    .mockReturnValueOnce({items:['second'],total:2})
    .mockReturnValueOnce({items:['reloaded'],total:1});
  await act(async () => root.render(<SmartList<string> ref={ref} loadPage={loadPage}
    config={{cacheable:true,pageSize:1,mergeStrategy,converter:{convert,convertList:items => items.map(convert)}}}
    renderItem={(item,_,ctx) => <span>{item} by {String(ctx.sourceItem)}</span>}/>));
  const list = ref.current!;
  await act(async () => list.loadMore());
  const expected = mergeStrategy === 'append' ? ['first','second'] : ['second','first'];
  expect(list.sourceItemsSnapshot()).toEqual(expected);
  expect(select('[data-smart-list-index="1"]').textContent).toBe('Booked by ' + expected[1]);
  await act(async () => list.refreshVisibleItems());
  expect(list.sourceItemsSnapshot()).toEqual(['reloaded']);
  expect(list.sourceItemSnapshot('1')).toBeUndefined();
  expect(select('[data-smart-list-index="0"]').textContent).toBe('Booked by reloaded');
});

it('retains the source of each converted message when older history loads at the start by default', async () => {
  const ref = createRef<SmartListHandle<string>>();
  const convert = () => 'Booking';
  const loadPage = vi.fn(({ page }: ListQuery) => ({ items: page ? ['earlier'] : ['latest'], total: 2 }));
  await act(async () => root.render(<SmartList<string> ref={ref} loadPage={loadPage}
    config={{ pageSize: 1, loadTriggerEdge: 'start', converter: { convert, convertList: items => items.map(convert) } }}
    renderItem={(item, _, context) => <span>{item} by {String(context.sourceItem)}</span>}/>));
  await act(async () => { expect(await ref.current!.preloadNextListPage()).toBe(true); });
  expect(ref.current!.sourceItemsSnapshot()).toEqual(['earlier', 'latest']);
  expect(select('[data-smart-list-index="1"]').textContent).toBe('Booking by latest');
});

it('sorts primitive display labels together with their original data before rendering and selection', async () => {
  const ref = createRef<SmartListHandle<string>>();
  const chosen = vi.fn();
  const convert = (source:unknown) => String(source).toUpperCase();
  await act(async () => root.render(<SmartList<string> ref={ref} onItemSelect={chosen}
    loadPage={() => ({items:['zulu','alpha'],total:2})} config={{
      sortable:{sortKey:label => label},converter:{convert,convertList:items => items.map(convert)}
    }} renderItem={label => <span>{label}</span>}/>));
  expect(ref.current!.itemsSnapshot()).toEqual(['ALPHA','ZULU']);
  expect(ref.current!.sourceItemsSnapshot()).toEqual(['alpha','zulu']);
  act(() => select('[data-smart-list-index="0"]').click());
  expect(chosen).toHaveBeenCalledWith(expect.objectContaining({item:'ALPHA',sourceItem:'alpha'}));
});

it('matches a mix of converted and unchanged primitive rows after local sorting', async () => {
  const ref = createRef<SmartListHandle<string>>();
  const convert = (source: unknown) => String(source).toUpperCase();
  await act(async () => root.render(<SmartList<string> ref={ref}
    config={{ sortable: { sortKey: label => label }, converter: { convert, convertList: rows => rows.map(convert) } }}
    loadPage={() => ({ items: ['zulu', 'ALPHA', 'bravo'], total: 3 })}
    renderItem={(item, _, context) => <span>{item} from {String(context.sourceItem)}</span>}/>));
  expect(ref.current!.sourceItemsSnapshot()).toEqual(['ALPHA', 'bravo', 'zulu']);
  expect(select('[data-smart-list-index="0"]').textContent).toBe('ALPHA from ALPHA');
  expect(select('[data-smart-list-index="1"]').textContent).toBe('BRAVO from bravo');
});

it.each(['list', 'fullscreen'] as const)('uses the %s track key for the editor and the cache key for data updates', async presentation => {
  const ref = createRef<SmartListHandle<Item>>();
  await act(async () => root.render(<SmartList ref={ref} items={rows.slice(0, 2)} presentation={presentation}
    config={{ cacheable: { identity: item => item.id }, trackBy: (_index, item) => ' editor-' + item.id + '-' + item.revision + ' ' }}
    renderItem={item => <input defaultValue={item.title}/>}/>));
  const field = () => select('[data-smart-list-index="0"] input') as HTMLInputElement;
  const first = field();
  first.value = 'Draft';
  act(() => { expect(ref.current!.patchVisibleItem('1', { title: 'Edited' })).toBe(true); });
  expect(field()).toBe(first);
  expect(field().value).toBe('Draft');
  act(() => { expect(ref.current!.patchVisibleItem('1', { revision: 2, title: 'New record' })).toBe(true); });
  expect(field()).not.toBe(first);
  expect(field().value).toBe('New record');
  expect(field().closest('[data-smart-list-anchor]')?.getAttribute('data-smart-list-anchor')).toBe('editor-1-2');
  expect(ref.current!.sourceItemSnapshot('1')).toMatchObject({ title: 'New record' });
});

it('keeps duplicate and empty track labels addressable without conflating cached records', async () => {
  const ref = createRef<SmartListHandle<Item>>();
  await act(async () => root.render(<SmartList ref={ref} items={rows.slice(0, 4)} renderItem={render}
    config={{ cacheable: { identity: item => item.id }, trackBy: index => ['same', ' same ', ' ', null][index] }}/>));
  const anchors = [...host.querySelectorAll<HTMLElement>('[data-smart-list-anchor]')].map(node => node.dataset.smartListAnchor);
  expect(new Set(anchors).size).toBe(4);
  expect(anchors.every(Boolean)).toBe(true);
  act(() => { expect(ref.current!.removeVisibleItemByIdentity('2')).toBe(true); });
  expect(ref.current!.sourceItemsSnapshot()).toEqual([rows[0], rows[2], rows[3]]);
});

it('pauses and resumes polling when the live interval is temporarily unset', async () => {
  vi.useFakeTimers();
  let interval:number | null = 100;
  const loadPage = vi.fn(() => ({items:rows.slice(0,2),total:2}));
  await act(async () => root.render(<SmartList<Item> loadPage={loadPage} renderItem={render}
    config={{pollIntervalMs:() => interval}}/>));
  interval = null;
  await act(() => vi.advanceTimersByTimeAsync(400));
  expect(loadPage).toHaveBeenCalledOnce();
  interval = 100;
  await act(() => vi.advanceTimersByTimeAsync(100));
  expect(loadPage).toHaveBeenCalledTimes(2);
  expect(select(selector).textContent).toContain('Title 2');
});

it('selects the converted source of a timeline badge even when the board supplies no row index', async () => {
  const chosen = vi.fn();
  const convert = (source:unknown) => String(source).toUpperCase();
  await act(async () => root.render(<SmartList<string> config={{
    converter:{convert,convertList:items => items.map(convert)},
    timeline:{resolveRange:label => label === 'FIRST' ? {startOffsetMinutes:10,endOffsetMinutes:20} :
      {startOffsetMinutes:30,endOffsetMinutes:40},badgeLabel:item => item,useItemTemplate:false}
  }} query={{view:'timeline'}} loadPage={() => ({items:['first','second'],total:2})} onItemSelect={chosen}/>));
  const span = [...host.querySelectorAll<HTMLElement>('.smart-list__timeline-span')].find(el => el.textContent === 'SECOND')!;
  act(() => span.click());
  expect(chosen).toHaveBeenCalledWith(expect.objectContaining({item:'SECOND',sourceItem:'second',
    timelineStartOffsetMinutes:30,timelineEndOffsetMinutes:40}));
});

it('addresses the last row in a 300-row list and batches receipts without reading sibling keys or sorting again', async () => {
  const ref = createRef<SmartListHandle<Item>>();
  const items = Array.from({length:300}, (_, i) => ({id:String(i), title:'Message', revision:1}));
  const trackBy = vi.fn((_index: number, item: Item) => item.id);
  const sortKey = vi.fn((item: Item) => Number(item.id));
  const state = vi.fn();
  await act(async () => root.render(<SmartList ref={ref} items={items} config={{trackBy, sortable:{sortKey}}}
    renderItem={item => <input defaultValue={item.title}/>} onStateChange={state}/>));
  const list = ref.current!;
  const field = select('[data-smart-list-index="2"] input');
  const previous = list.itemsSnapshot();
  trackBy.mockClear();
  sortKey.mockClear();
  state.mockClear();
  expect(list.visibleItemByKey(299)).toBe(previous[299]);
  expect(list.visibleItemByKey('missing')).toBeUndefined();
  expect(list.sourceItemSnapshot(' 299 ')).toBe(previous[299]);
  expect(list.patchVisibleItem('absent', {})).toBe(false);
  expect(list.removeVisibleItemByIdentity('absent')).toBe(false);
  expect(trackBy).not.toHaveBeenCalled();
  act(() => { expect(list.patchVisibleItemsByKey(['299',299,'missing',201], item =>
    ({...item,revision:item.revision+1}))).toBe(true); });
  expect(trackBy.mock.calls.map(([,row]) => row.id)).toEqual(['299','201']);
  expect(sortKey.mock.calls.every(([row]) => ['201','299'].includes(row.id))).toBe(true);
  expect(state).toHaveBeenCalledOnce();
  expect(list.visibleItemByKey(299)?.revision).toBe(2);
  expect(list.visibleItemByKey(201)?.revision).toBe(2);
  expect(previous[299].revision).toBe(1);
  expect(list.visibleItemByKey(2)).toBe(previous[2]);
  expect(select('[data-smart-list-index="2"] input')).toBe(field);
  expect(list.patchVisibleItemsByKey([299], row => row)).toBe(false);
  trackBy.mockClear();
  act(() => { expect(list.upsertConvertedVisibleItem({...items[299],title:'Latest'})).toBe(true); });
  expect(trackBy.mock.calls.map(([,row]) => row.id)).toEqual(['299','299']);
  expect(list.visibleItemByKey(299)?.title).toBe('Latest');
  expect(list.totalItemCount()).toBe(300);
});

it('keeps identity and track indexes distinct across key changes, duplicate editors and removal', async () => {
  const ref = createRef<SmartListHandle<Item>>();
  const items = rows.slice(0,3);
  const cacheable = {identity:(item: Item) => item.id};
  const view = (trackBy: (index:number, item:Item) => string) => act(async () => root.render(
    <SmartList ref={ref} config={{cacheable,trackBy}} items={items} renderItem={render}/>));
  await view((_,item) => item.title);
  const list = ref.current!;
  act(() => { expect(list.patchVisibleItemsByKey(['Title 3'], {id:'moved'})).toBe(true); });
  expect(list.sourceItemSnapshot('3')).toBeUndefined();
  expect(list.sourceItemSnapshot('moved')).toBe(list.visibleItemByKey(' Title 3 '));
  await view(index => ['same',' same ',''][index]);
  expect(list.visibleItemByKey('same')).toBeUndefined();
  expect(list.patchVisibleItemsByKey(['same',''], {title:'ambiguous'})).toBe(false);
  expect(list.visibleItemByKey('Title 3')).toBeUndefined();
  act(() => { list.removeVisibleItemByIdentity(' 2 '); });
  await view((_,item) => 'editor-'+item.id);
  expect(list.visibleItemByKey('editor-moved')).toBe(list.itemsSnapshot()[1]);
  expect(list.visibleItemByKey('editor-2')).toBeUndefined();
});

it('retains first-match updates and removes all matching sources when cache identities repeat', async () => {
  const ref = createRef<SmartListHandle<Item>>();
  const items = rows.slice(0,4);
  await act(async () => root.render(<SmartList ref={ref} items={items} renderItem={render}
    config={{trackBy: (_,row) => row.id, cacheable:{identity:row => row.id === '1' ? 'first' : ' shared '}}}/>));
  const list = ref.current!;
  expect(list.sourceItemSnapshot('shared')).toBe(items[1]);
  expect(list.sourceItemSnapshot('first')).toBe(items[0]);
  act(() => { expect(list.patchVisibleItem(' shared ', {title:'First match'})).toBe(true); });
  expect(list.visibleItemByKey('2')?.title).toBe('First match');
  expect(list.visibleItemByKey('3')).toBe(items[2]);
  act(() => { expect(list.removeVisibleItemByIdentity('shared')).toBe(true); });
  expect(list.itemsSnapshot()).toEqual([items[0]]);
});

it('resolves alternate keys in display order after edits, removals and a changed lookup function', async () => {
  const ref = createRef<SmartListHandle<Item>>();
  const items = rows.slice(0,3);
  const trackBy = (_index:number, row:Item) => row.id;
  const lookup = vi.fn((row:Item) => row.title);
  const view = (lookupKey:(row:Item) => string) => act(async () => root.render(
    <SmartList ref={ref} items={items} renderItem={render} config={{trackBy, lookupKey}}/>));
  await view(lookup);
  const list = ref.current!;
  lookup.mockClear();
  expect(list.visibleItemByLookupKey('Title 3')).toBe(items[2]);
  expect(list.visibleItemByLookupKey('absent')).toBeUndefined();
  expect(lookup).not.toHaveBeenCalled();
  act(() => { list.patchVisibleItemByKey(3, {revision:2}); });
  expect(lookup.mock.calls.every(([row]) => row.id === '3')).toBe(true);
  expect(list.visibleItemByLookupKey('Title 3')?.revision).toBe(2);
  act(() => { list.patchVisibleItemByKey(1, {title:'Title 3'}); });
  expect(list.visibleItemByLookupKey('Title 3')?.id).toBe('1');
  act(() => { list.removeVisibleItemByIdentity('1'); });
  expect(list.visibleItemByLookupKey('Title 3')?.id).toBe('3');
  await view(row => 'alias-'+row.id);
  expect(list.visibleItemByLookupKey('Title 3')).toBeUndefined();
  expect(list.visibleItemByLookupKey('alias-2')).toBe(items[1]);
});
