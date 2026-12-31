import { listPageCases } from '../../../../../common/testing/list-page-cases';
import { Component, ViewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { of, Subject, throwError, type Observable } from 'rxjs';
import { GUIDE_CONTEXT, SmartListComponent, type SmartListConfig, type PageResult, type ListQuery, UI_TRANSLATIONS } from '@fssrepository/myscoutee-components';

interface Row { id: string; label: string }

@Component({
  imports: [SmartListComponent],
  template: `
    <ng-template #row let-item let-select="selectItem" let-mode="presentation" let-source="sourceItem" let-open="openMenu">
      <button #trigger [attr.data-mode]="mode" [attr.data-id]="item.id" [attr.data-source]="source?.label"
        (contextmenu)="open({id:item.id,kind:'select',triggerElement:trigger,items:[{id:'copy',label:'Copy pending record'}]})"
        (click)="select($event)">{{ item.label }}</button>
    </ng-template>
    <app-smart-list [config]="config" [itemTemplate]="row" [presentation]="presentation"
      (itemSelect)="selected($event)" />
  `
})
class LiveListHost {
  @ViewChild(SmartListComponent) list!: SmartListComponent<Row>;
  readonly selected = vi.fn();
  readonly config: SmartListConfig<Row> = {
    trackBy: (_index, item) => item.id,
    pagination: { mode: 'arrows', retainFullscreen: true }
  };
  presentation: 'list' | 'fullscreen' = 'list';
}

@Component({
  imports: [SmartListComponent],
  template: `
    <ng-template #tag let-label let-select="selectItem">
      <button class="tag" (click)="select($event)">{{ label }}</button>
    </ng-template>
    <app-smart-list [config]="config" [itemTemplate]="tag" (itemSelect)="selected($event)" />
  `
})
class TagList {
  @ViewChild(SmartListComponent) list!: SmartListComponent<string>;
  readonly selected = vi.fn();
  readonly config: SmartListConfig<string> = { trackBy: (_index, label) => label };
}

describe('SmartList live updates', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [
      { provide: GUIDE_CONTEXT, useValue: { popupOpen: () => false } },
      { provide: UI_TRANSLATIONS, useValue: { revision: () => 0, translate: (key: string) => key } }
    ] });
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.unstubAllGlobals();
  });

  it('resolves one live pagination mode and one rating config for the whole view', () => {
    const fixture = TestBed.createComponent(LiveListHost);
    fixture.detectChanges();
    const list = fixture.componentInstance.list;
    let mode: 'rating-stars' | 'arrows' = 'rating-stars';
    const ratingBarConfig = vi.fn(() => ({ label: 'Rate' }));
    const ratingBarValue = vi.fn(() => 3);
    const readMode = vi.fn(() => mode);
    const step = vi.fn(() => 'page' as const);
    const columns = vi.fn(() => 3);
    list.config = { desktopColumns: columns, pagination: {
      mode: readMode, step, ratingBarConfig, ratingBarValue, headerControls: true
    } };
    const rating = list['listView']();
    expect(readMode).toHaveBeenCalledOnce();
    expect(ratingBarConfig).toHaveBeenCalledOnce();
    expect(ratingBarValue).toHaveBeenCalledOnce();
    expect(rating.ratingMenu?.items[0]).toMatchObject({ kind: 'rate', value: 3, rateConfig: { label: 'Rate' } });
    mode = 'arrows';
    const arrows = list['listView']();
    expect(arrows.sticky).toBe(true);
    expect(arrows.ratingMenu).toBeNull();
    expect(readMode).toHaveBeenCalledTimes(2);
    expect(step).toHaveBeenCalledOnce();
    expect(columns).toHaveBeenCalledTimes(2);
    expect(ratingBarConfig).toHaveBeenCalledOnce();
  });

  it('counts multiple removals on a partially loaded page and respects an explicit total adjustment', () => {
    const fixture = TestBed.createComponent(LiveListHost);
    fixture.detectChanges();
    const list = fixture.componentInstance.list;
    const items = ['1', '2', '3', '4'].map(id => ({ id, label: id }));
    list.replaceVisibleItems(items, { total: 14, hasMore: true, nextCursor: 'page-2' });
    expect(list.removeVisibleItems(item => item.id === '1' || item.id === '3')).toBe(true);
    expect(list.cursorState().total).toBe(12);
    expect(list.itemsSnapshot().map(item => item.id)).toEqual(['2', '4']);
    expect(list.removeVisibleItems(() => true, { totalDelta: 0 })).toBe(true);
    expect(list.cursorState().total).toBe(12);
    expect(list.visibleItemCount()).toBe(0);
    expect(list.removeVisibleItems(() => true)).toBe(false);
    expect(list.cursorState().total).toBe(12);
  });

  it.each(['list', 'fullscreen'] as const)('updates the displayed row, sources and events in %s mode', mode => {
    const fixture = TestBed.createComponent(LiveListHost);
    const host = fixture.componentInstance;
    host.presentation = mode;
    fixture.detectChanges();
    const list = host.list;
    const root: HTMLElement = fixture.nativeElement;
    const first = { id: 'a', label: 'Original' };
    const second = { id: 'b', label: 'Second' };
    const third = { id: 'c', label: 'Third' };
    const row = (id: string) => root.querySelector<HTMLButtonElement>(`[data-mode="${mode}"][data-id="${id}"]`);
    const check = (expected: Row[]) => {
      fixture.detectChanges();
      expect(list.visibleItemCount()).toBe(expected.length);
      expect(list.itemsSnapshot()).toEqual(expected);
      expect(list.cursorState().total).toBe(expected.length);
      for (const item of expected) {
        expect(row(item.id)?.textContent?.trim()).toBe(item.label);
        expect(row(item.id)?.dataset['source']).toBe(item.label);
      }
      if (mode === 'list') {
        expect(Array.from(root.querySelectorAll<HTMLElement>('[data-mode="list"]'), el => el.dataset['id']))
          .toEqual(expected.map(item => item.id));
      } else {
        expect(root.querySelector('.smart-list__fullscreen-card--active [data-id]')?.getAttribute('data-id'))
          .toBe(expected[0]?.id);
      }
    };
    list.replaceVisibleItems([first, second]);
    check([first, second]);
    const button = row('a');
    const changed = { ...first, label: 'Patched' };
    expect(list.patchVisibleItem(item => item.id === first.id, { label: changed.label })).toBe(true);
    check([changed, second]);
    expect(row('a')).toBe(button);
    row('a')!.click();
    expect(host.selected).toHaveBeenLastCalledWith(expect.objectContaining({ item: changed, sourceItem: changed }));
    expect(list.reinsertVisibleItem(third)).toBe(true);
    expect(list.reinsertVisibleItem(third)).toBe(false);
    check([changed, second, third]);
    expect(list.removeVisibleItemByIdentity('a')).toBe(true);
    expect(list.removeVisibleItemByIdentity('a')).toBe(false);
    check([second, third]);
    expect(row('a')).toBeNull();
    expect(list.sourceItemSnapshot('a')).toBeUndefined();
    const restored = { ...first, label: 'Restored' };
    expect(list.reinsertVisibleItem(restored)).toBe(true);
    check([second, third, restored]);
    const replacement = { ...third, label: 'Refreshed' };
    expect(list.syncVisibleItems([replacement, restored])).toBe(true);
    check([replacement, restored]);
    expect(row('b')).toBeNull();
    const refreshed = { ...replacement, label: 'Synced in place' };
    expect(list.syncVisibleItems([refreshed, restored])).toBe(true);
    check([refreshed, restored]);
    expect(list.syncVisibleItems([refreshed, restored])).toBe(false);
    row('c')!.click();
    expect(host.selected).toHaveBeenLastCalledWith(expect.objectContaining({ item: refreshed, sourceItem: refreshed }));
    expect(list.removeVisibleItems(() => true)).toBe(true);
    check([]);
    expect(row('c')).toBeNull();
    expect(list.reinsertVisibleItem(first)).toBe(true);
    check([first]);
  });

  const rows = ['A', 'B', 'C', 'D'].map(label => ({ id: label.toLowerCase(), label }));
  function render(config: SmartListComponent<Row>['config'] = {}) {
    const fixture = TestBed.createComponent(LiveListHost);
    Object.assign(fixture.componentInstance.config, { pageSize: 2, mobilePageSizeCap: null }, config);
    fixture.detectChanges();
    const list = fixture.componentInstance.list;
    const state = vi.fn();
    list.stateChange.subscribe(state);
    return { fixture, list, state };
  }

  it('indexes alternate IDs during grouping and resolves the first match after changes', () => {
    const lookupKey = vi.fn((row: Row) => row.label || undefined);
    const { list } = render({ trackBy: (_, row) => row.id, lookupKey });
    expect(list.visibleItemByLookupKey('last')).toBeUndefined();
    const data = Array.from({ length: 300 }, (_, i) => ({ id: String(i), label: String(i) }));
    data[0].label = '';
    data[299].label = 'last';
    list.replaceVisibleItems(data);
    lookupKey.mockClear();
    expect(list.visibleItemByLookupKey('last')).toBe(data[299]);
    expect(list.visibleItemByLookupKey('absent')).toBeUndefined();
    expect(lookupKey).not.toHaveBeenCalled();
    list.patchVisibleItemByKey('299', { label: 'last' });
    expect(list.visibleItemByLookupKey('last')).toBe(list.itemsSnapshot()[299]);
    expect(lookupKey.mock.calls.every(([row]) => row.id === '299')).toBe(true);
    list.patchVisibleItemByKey('0', { label: 'last' });
    expect(list.visibleItemByLookupKey('last')?.id).toBe('0');
    list.removeVisibleItemByIdentity('0');
    expect(list.visibleItemByLookupKey('last')?.id).toBe('299');
    list.replaceVisibleItems([]);
    expect(list.visibleItemByLookupKey('last')).toBeUndefined();
  });

  it('updates one keyed row without re-reading other identities or group labels', () => {
    const trackBy = vi.fn((_index: number, item: Row) => item.id);
    const groupBy = vi.fn((item: Row) => item.label[0]);
    const { fixture, list, state } = render({ trackBy, groupBy });
    const data = Array.from({ length: 300 }, (_, i) => ({ id: String(i), label: (i < 150 ? 'A' : 'B') + i }));
    list.replaceVisibleItems(data, { total: 345, nextCursor: 'next' });
    fixture.detectChanges();
    const previous = list.itemsSnapshot();
    const oldGroups = state.mock.lastCall![0].groups;
    const before = list['listRows'](true);
    const other = fixture.nativeElement.querySelector('[data-id="2"]');
    other.focus();
    trackBy.mockClear();
    groupBy.mockClear();
    state.mockClear();
    expect(list.visibleItemByKey(299)).toBe(previous[299]);
    expect(list.visibleItemByKey('missing')).toBeUndefined();
    expect(list.patchVisibleItemByKey('299', { label: 'B updated' })).toBe(true);
    fixture.detectChanges();
    expect(groupBy.mock.calls.map(([row]) => row.id)).toEqual(['299']);
    expect(new Set(trackBy.mock.calls.map(([, row]) => row.id))).toEqual(new Set(['299']));
    expect(list['listRows'](true)[0]).toBe(before[0]);
    expect(list['listRows'](true)[1][148]).toBe(before[1][148]);
    expect(previous[299].label).toBe('B299');
    expect(oldGroups[1].items[149].label).toBe('B299');
    expect(state).toHaveBeenCalledOnce();
    expect(state.mock.lastCall![0]).toMatchObject({ total: 345, hasMore: true });
    expect(document.activeElement).toBe(other);
    const updated = fixture.nativeElement.querySelector('[data-id="299"]');
    expect(updated.textContent).toBe('B updated');
    expect(updated.dataset.source).toBe('B updated');
    expect(list.sourceItemSnapshot('299')).toBe(list.itemsSnapshot()[299]);
    expect(list.patchVisibleItemByKey('missing', {})).toBe(false);
    expect(list.patchVisibleItemByKey('299', row => row)).toBe(false);
    expect(list.patchVisibleItemByKey('299', { label: 'C moved' })).toBe(true);
    expect(state.mock.lastCall![0].groups[2]).toMatchObject({ label: 'C', startIndex: 299 });
    expect(list.patchVisibleItemByKey('299', { id: 'moved' })).toBe(true);
    expect(list.patchVisibleItemByKey('299', {})).toBe(false);
    expect(list.patchVisibleItemByKey('moved', { label: 'C done' })).toBe(true);
    expect(list.visibleItemByKey('299')).toBeUndefined();
    expect(list.visibleItemByKey('moved')?.label).toBe('C done');
    expect(list.removeVisibleItemByIdentity('moved', { totalDelta: -2 })).toBe(true);
    expect(list.visibleItemByKey('moved')).toBeUndefined();
    expect(list.totalItemCount()).toBe(343);
    expect(list.reinsertVisibleItem(data[0])).toBe(false);
    list.replaceVisibleItems([]);
    expect(list.patchVisibleItemByKey('moved', {})).toBe(false);
  });

  it('patches a receipt across groups once and keeps unrelated rows and prior snapshots intact', () => {
    const groupBy = vi.fn((row: Row) => row.label[0]);
    const { fixture, list, state } = render({ groupBy });
    const data = Array.from({ length: 300 }, (_, i) => ({ id: String(i), label: (i < 150 ? 'A' : 'B') + i }));
    list.replaceVisibleItems(data, { total: 345, nextCursor: 'next' });
    fixture.detectChanges();
    const before = list['listRows'](true);
    const previous = state.mock.lastCall![0];
    const sibling = fixture.nativeElement.querySelector('[data-id="2"]');
    sibling.focus();
    groupBy.mockClear();
    state.mockClear();
    const patch = vi.fn((row: Row) => row.id === '1' ? row : { ...row, label: row.label + ' read' });
    expect(list.patchVisibleItemsByKey(['missing', 299, '1', '149', '299', '298'], patch)).toBe(true);
    fixture.detectChanges();
    fixture.detectChanges();
    expect(patch.mock.calls.map(([row]) => row.id)).toEqual(['299', '1', '149', '298']);
    expect(groupBy.mock.calls.map(([row]) => row.id)).toEqual(['299', '149', '298']);
    expect(previous.groups[1].items[149].label).toBe('B299');
    expect(list['listRows'](true)[0][2]).toBe(before[0][2]);
    expect(document.activeElement).toBe(sibling);
    expect(list.visibleItemByKey(1)).toBe(data[1]);
    for (const id of [149, 298, 299]) {
      const row = list.visibleItemByKey(id);
      expect(row?.label).toBe(data[id].label + ' read');
      expect(list.sourceItemSnapshot(String(id))).toBe(row);
      expect(fixture.nativeElement.querySelector('[data-id="' + id + '"]').textContent).toBe(row?.label);
    }
    expect(list.patchVisibleItemsByKey(['1', 'missing'], patch)).toBe(false);
    expect(state).toHaveBeenCalledOnce();
    expect(state.mock.lastCall![0]).toMatchObject({ total: 345, hasMore: true });
  });

  it('resolves a batch before changing keys and regroups all affected rows together', () => {
    const { list, state } = render({ groupBy: row => row.label });
    list.replaceVisibleItems(rows);
    state.mockClear();
    expect(list.patchVisibleItemsByKey(['a', 'b', 'new'], row =>
      row.id === 'a' ? { ...row } : { id: 'new', label: 'A' })).toBe(true);
    expect(state).toHaveBeenCalledOnce();
    expect(state.mock.lastCall![0].groups[0].items).toHaveLength(2);
    expect(list.visibleItemByKey('new')).toEqual({ id: 'new', label: 'A' });
    expect(list.visibleItemByKey('b')).toBeUndefined();
  });

  it('keeps the original source for a display edit and rejects missing keys without a predicate scan', () => {
    const trackBy = vi.fn((_index: number, row: Row) => row.id);
    const convert = (source: Row) => ({ ...source, smartListKey: source.id });
    const { list } = render({
      trackBy, converter: { convert, convertList: (input: readonly Row[]) => input.map(convert) }
    });
    const data = Array.from({ length: 300 }, (_, i) => ({ id: String(i), label: 'Card ' + i }));
    list.replaceVisibleItems(list.convertItems(data));
    trackBy.mockClear();
    const search = vi.spyOn(list, 'patchVisibleItem');
    const remove = vi.spyOn(list, 'removeVisibleItems');
    expect(list.patchConvertedVisibleItem({ id: 'gone', label: 'Late' })).toBe(false);
    expect(list.removeVisibleItemByIdentity('gone')).toBe(false);
    expect(search).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
    expect(trackBy).not.toHaveBeenCalled();
    expect(list.patchVisibleItemByKey('299', { label: 'Published' })).toBe(true);
    expect(list.visibleItemByKey('299')?.label).toBe('Published');
    expect(list.sourceItemSnapshot('299')).toBe(data[299]);
    expect(new Set(trackBy.mock.calls.map(([, row]) => row.id))).toEqual(new Set(['299']));
  });

  it('resolves converter identities on lists without a configured track index', () => {
    const convert = (source: Row) => ({ ...source, smartListKey: source.id });
    const { list } = render({
      trackBy: undefined, converter: { convert, convertList: (input: readonly Row[]) => input.map(convert) }
    });
    list.replaceVisibleItems(list.convertItems(rows));
    const edited = { ...rows[1], label: 'Updated' };
    expect(list.patchConvertedVisibleItem(edited)).toBe(true);
    expect(list.sourceItemSnapshot(edited.id)).toBe(edited);
    expect(list.itemsSnapshot()[1].label).toBe('Updated');
  });

  it('removes a converted row by position without filtering and keeps both adjacent sources', () => {
    const shared = { id: 'same', label: 'Same' };
    const { list } = render({
      trackBy: index => index,
      converter: { convert: () => shared, convertList: (input: readonly Row[]) => input.map(() => shared) }
    });
    list.replaceVisibleItems(list.convertItems(rows), { total: 15 });
    const filter = vi.spyOn(list, 'removeVisibleItems');
    expect(list.removeVisibleItemByIdentity('1', { totalDelta: 0 })).toBe(true);
    expect(filter).not.toHaveBeenCalled();
    expect(list.sourceItemsSnapshot()).toEqual([rows[0], rows[2], rows[3]]);
    expect(list.totalItemCount()).toBe(15);
  });

  it('updates the last sorted card and its source without visiting unrelated cards', () => {
    const trackBy = vi.fn((_index: number, row: Row) => row.id);
    const groupBy = vi.fn((row: Row) => row.id[0]);
    const sortKey = vi.fn((row: Row) => Number(row.id));
    const convert = (source: Row) => ({ ...source, smartListKey: source.id, label: source.label.toLowerCase() });
    const { fixture, list } = render({
      trackBy, groupBy, sortable: { sortKey }, cacheable: true,
      converter: { convert, convertList: (input: readonly Row[]) => input.map(convert) }
    });
    const data = Array.from({ length: 300 }, (_, i) => ({ id: String(i), label: 'Card ' + i }));
    list.replaceVisibleItems(list.convertItems(data));
    fixture.detectChanges();
    const snapshots = vi.spyOn(list, 'sourceItemsSnapshot');
    trackBy.mockClear();
    groupBy.mockClear();
    sortKey.mockClear();
    const changed = { id: '299', label: 'Updated' };
    expect(list.patchConvertedVisibleItem(changed)).toBe(true);
    fixture.detectChanges();
    expect(snapshots).not.toHaveBeenCalled();
    expect(new Set(trackBy.mock.calls.map(([, row]) => row.id))).toEqual(new Set(['299']));
    expect(groupBy.mock.calls.map(([row]) => row.id)).toEqual(['299']);
    expect(sortKey.mock.calls.map(([row]) => row.id)).toEqual(['299', '299']);
    expect(list.sourceItemSnapshot('299')).toBe(changed);
    const button = fixture.nativeElement.querySelector('[data-id="299"]');
    expect(button.textContent).toBe('updated');
    expect(button.dataset.source).toBe('Updated');
    const refresh = vi.fn();
    list.refresh.subscribe(refresh);
    expect(list.upsertConvertedVisibleItem(data[299])).toBe(true);
    expect(refresh.mock.lastCall![0].sourceItems[299]).toBe(data[299]);
    expect(refresh).toHaveBeenCalledOnce();
    list.config.sortable = { sortKey: row => row.label };
    const moved = { id: '299', label: 'A new first' };
    expect(list.patchConvertedVisibleItem(moved)).toBe(true);
    expect(list.itemsSnapshot()[0].id).toBe('299');
    expect(refresh.mock.lastCall![0].sourceItems[0]).toBe(moved);
    expect(list.sourceItemSnapshot('298')).toBe(data[298]);
  });

  it('addresses direct rows loaded through the pager, including appended pages', async () => {
    const { list } = render();
    list.loadPage = query => of({ items: rows.slice(query.page * 2, query.page * 2 + 2), total: 4 });
    await list.preloadNextListPage({ force: true });
    await list.preloadNextListPage({ force: true });
    expect(list.patchVisibleItemByKey('d', row => ({ ...row, label: 'Updated' }))).toBe(true);
    expect(list.sourceItemSnapshot('d')).toEqual({ id: 'd', label: 'Updated' });
    expect(list.itemsSnapshot().map(row => row.label)).toEqual(['A', 'B', 'C', 'Updated']);
  });

  it('rejects ambiguous track keys and keeps sorting, cache keys and fullscreen cards current', () => {
    const { fixture, list } = render({ cacheable: { identity: item => item.label } });
    list.replaceVisibleItems([rows[0], rows[0]]);
    expect(list.patchVisibleItemByKey('a', { label: 'duplicate' })).toBe(false);
    list.replaceVisibleItems(rows);
    expect(list.patchVisibleItemByKey('a', { label: 'Z' })).toBe(true);
    expect(list.sourceItemSnapshot('A')).toBeUndefined();
    expect(list.sourceItemSnapshot('Z')).toEqual({ id: 'a', label: 'Z' });
    list.config.sortable = { sortKey: row => row.label };
    expect(list.patchVisibleItemByKey('d', { label: '0' })).toBe(true);
    expect(list.itemsSnapshot()[0].id).toBe('d');
    list.config.sortable = false;
    list.config.cacheable = false;
    list.replaceVisibleItems(rows);
    fixture.detectChanges();
    for (const row of rows.slice(0, 3)) {
      expect(list.patchVisibleItemByKey(row.id, { label: row.id })).toBe(true);
      fixture.detectChanges();
    }
    const stack = list['fullscreenCards'](false)!;
    expect([stack.current, stack.next, stack.third].map(card => card?.$implicit.label)).toEqual(['a', 'b', 'c']);
  });

  it('treats a malformed page as empty and allows an explicit reload to recover', async () => {
    const { list, state } = render();
    list.loadPage = () => of(JSON.parse('{"items":null,"total":"?"}'));
    expect(await list.preloadNextListPage({ force: true })).toBe(false);
    await vi.waitFor(() => expect(state.mock.lastCall?.[0]).toMatchObject({
      total: 0, hasMore: false, loading: false
    }));
    list.loadPage = () => of({items: rows.slice(0, 2), total: 4, nextCursor: 'next'});
    await list.refreshVisibleItems();
    expect(state.mock.lastCall?.[0]).toMatchObject({items: rows.slice(0, 2), total: 4, hasMore: true});
  });

  it.each(listPageCases)('resolves paging for $name', async ({ count, total, extra, hasMore }) => {
    const { list, state } = render();
    // Give the rendered page a scrollbar so viewport autofill cannot fetch another page.
    Object.defineProperties(list.scrollElement()!, { clientHeight: { value: 100 }, scrollHeight: { value: 200 } });
    const loadPage = vi.fn(() => of({ items: rows.slice(0, count), total, ...extra }));
    list.loadPage = loadPage;
    expect(await list.preloadNextListPage({ force: true })).toBe(count > 0);
    // An empty append still finishes the progress animation.
    await vi.waitFor(() => expect(state.mock.lastCall?.[0]).toMatchObject({
      total: Math.max(total, count), hasMore, loading: false
    }));
    expect(list.itemsSnapshot()).toEqual(rows.slice(0, count));
    expect(loadPage).toHaveBeenCalledOnce();
  });

  it.each([
    { order: 'append', config: { loadTriggerEdge: 'end' } },
    { order: 'reverse', config: { loadTriggerEdge: 'end', listFlow: 'reverse' } },
    { order: 'prepend', config: { loadTriggerEdge: 'start', prependRestoreMode: 'manual' } },
    { order: 'native', config: { loadTriggerEdge: 'start', prependRestoreMode: 'native' } }
  ] as const)('can populate a dynamically created $order list before its first render', async ({ config }) => {
    const fixture = TestBed.createComponent(SmartListComponent<Row>);
    const list = fixture.componentInstance;
    list.config = { ...config, trackBy: (_index, item) => item.id, pageSize: 2,
      detailCard: { data: item => ({ title: item.label, contentHtml: '<p>Message</p>' }) } };
    list.loadPage = () => of({ items: rows.slice(0, 2), total: 2 });
    expect(list.scrollElement()).toBeNull();
    expect(await list.preloadNextListPage({ force: true })).toBe(true);
    fixture.detectChanges();
    const host: HTMLElement = fixture.nativeElement;
    expect(Array.from(host.querySelectorAll('.ui-detail-card h2'), title => title.textContent)).toEqual(['A', 'B']);
    expect(list.isLoadingActive()).toBe(true);
    await vi.waitFor(() => expect(list.isLoadingActive()).toBe(false));
    expect(list.scrollElement()?.scrollTop).toBe(0);
  });

  it('keeps the initial history loaded before a dynamically created list is attached to its view', async () => {
    const fixture = TestBed.createComponent(SmartListComponent<Row>);
    const list = fixture.componentInstance;
    const load = vi.fn((_query: ListQuery) => of({ items: rows, total: rows.length, nextCursor: null }));
    list.config = {
      listLayout: 'thread', loadTriggerEdge: 'start', initialScrollAnchor: 'end',
      detailCard: { data: row => ({ title: row.label, contentHtml: '<p>History</p>' }) }
    };
    list.loadPage = load;
    expect(list.scrollElement()).toBeNull();
    list.reload();
    await vi.waitFor(() => expect(list.itemsSnapshot()).toEqual(rows));
    fixture.detectChanges();
    expect(load).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ page: 0 }), expect.anything());
    const titles = list.scrollElement()!.querySelectorAll('.ui-detail-card h2');
    expect(Array.from(titles, title => title.textContent)).toEqual(['A', 'B', 'C', 'D']);
    expect(await list.preloadNextListPage()).toBe(false);
  });

  it('ignores a late response without native request cancellation support', async () => {
    const { list } = render();
    const first = new Subject<PageResult<Row>>();
    const second = new Subject<PageResult<Row>>();
    const signals: Array<AbortSignal | undefined> = [];
    list.loadPage = (_query, context) => {
      signals.push(context?.signal);
      return signals.length === 1 ? first : second;
    };
    vi.stubGlobal('AbortController', undefined);
    try {
      const old = list.preloadNextListPage({ force: true });
      list.reload();
      expect(signals).toEqual([undefined, undefined]);
      first.next({ items: [rows[0]], total: 1 });
      expect(await old).toBe(false);
      expect(list.itemsSnapshot()).toEqual([]);
      expect(list.isLoadingActive()).toBe(true);
      second.next({ items: [rows[1]], total: 1 });
      await vi.waitFor(() => expect(list.itemsSnapshot()).toEqual([rows[1]]));
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('keeps unresolved placeholder slots distinct until they are replaced by actual rows', () => {
    const fixture = TestBed.createComponent(SmartListComponent<Row | undefined>);
    const list = fixture.componentInstance;
    fixture.componentRef.setInput('config', { pageSize: 3 });
    fixture.detectChanges();
    list.replaceVisibleItems([rows[0], undefined, undefined]);
    expect(list.patchVisibleItem((_row, index) => index === 1, () => rows[1])).toBe(false);
    expect(list.itemsSnapshot()).toEqual([rows[0], undefined, undefined]);
    expect(list.syncVisibleItems([rows[0], rows[1], undefined])).toBe(true);
    expect(list.sourceItemsSnapshot()).toEqual([rows[0], rows[1], undefined]);
    expect(list.syncVisibleItems(rows.slice(0, 3))).toBe(true);
    expect(list.sourceItemsSnapshot()).toEqual(rows.slice(0, 3));
  });

  it('loads the cursor target once and ignores another preload until the response resolves', async () => {
    const { list } = render();
    const next = new Subject<PageResult<Row>>();
    const load = vi.fn((_query: ListQuery) => next);
    list.loadPage = load;
    list.replaceVisibleItems(rows.slice(0, 2), { total: 4, nextCursor: '  next  ' });
    const moved = list.setCursorIndex(3);
    expect(await list.preloadNextListPage({ force: true })).toBe(false);
    expect(load).toHaveBeenCalledOnce();
    expect(load.mock.calls[0][0]).toMatchObject({ pageSize: 2, cursor: 'next' });
    next.next({ items: rows.slice(2), total: 4, nextCursor: null });
    expect(await moved).toBe(true);
    expect(list.cursorItem()).toBe(rows[3]);
    expect(await list.preloadNextListPage()).toBe(false);
    expect(load).toHaveBeenCalledOnce();
  });

  it('preserves rows after failure and retries the same cursor only on demand', async () => {
    const { list } = render();
    list.replaceVisibleItems(rows.slice(0, 2), { total: 4, nextCursor: 'next' });
    const load = vi.fn((_query: ListQuery) => of({ items: rows.slice(2), total: 4 }))
      .mockReturnValueOnce(throwError(() => new Error('offline')));
    list.loadPage = load;
    expect(await list.preloadNextListPage()).toBe(false);
    expect(list.itemsSnapshot()).toEqual(rows.slice(0, 2));
    expect(await list.preloadNextListPage()).toBe(false);
    expect(load).toHaveBeenCalledOnce();
    expect(await list.preloadNextListPage({ force: true })).toBe(true);
    expect(load.mock.calls.map(([q]) => q.cursor)).toEqual(['next', 'next']);
    expect(list.itemsSnapshot()).toEqual(rows);
  });

  it('aborts a superseded request and ignores a late page after reload', async () => {
    const { list } = render();
    const old = new Subject<PageResult<Row>>();
    const fresh = new Subject<PageResult<Row>>();
    const signals: Array<AbortSignal | undefined> = [];
    list.loadPage = (_query, context) => {
      signals.push(context?.signal);
      return signals.length === 1 ? old : fresh;
    };
    const pending = list.preloadNextListPage({ force: true });
    list.reload();
    expect(signals[0]?.aborted).toBe(true);
    expect(signals[1]?.aborted).toBe(false);
    fresh.next({ items: [rows[1]], total: 1 });
    old.next({ items: [rows[0]], total: 1 });
    await pending;
    await vi.waitFor(() => expect(list.itemsSnapshot()).toEqual([rows[1]]));
    expect(list.totalItemCount()).toBe(1);
  });

  it('preserves the replacement query and its progress when an old page rejects after a sort change', async () => {
    const { fixture, list, state } = render();
    const previous = new Subject<PageResult<Row>>();
    const replacement = new Subject<PageResult<Row>>();
    list.query = { sort: 'latest' };
    list.loadPage = query => query.sort === 'latest' ? previous : replacement;
    const pending = list.preloadNextListPage({ force: true });
    list.query = { sort: 'distance' };
    list.reload();
    previous.error(new Error('old page failed'));
    expect(await pending).toBe(false);
    expect(list.isLoadingActive()).toBe(true);
    expect(state.mock.lastCall?.[0]).toMatchObject({ query: { sort: 'distance' }, initialLoading: true, loading: true });
    replacement.next({ items: [rows[1]], total: 1 });
    await vi.waitFor(() => expect(list.itemsSnapshot()).toEqual([rows[1]]));
    expect(state.mock.lastCall?.[0]).toMatchObject({ initialLoading: false, total: 1 });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-mode=list][data-id=b]')?.textContent).toBe('B');
  });

  it('discards the original page if the loader immediately redirects to a new query before its delay starts', async () => {
    const { list, state } = render({ loadingDelayMs: 120 });
    const first = new Subject<PageResult<Row>>();
    const replacement = new Subject<PageResult<Row>>();
    let originalSignal: AbortSignal | undefined;
    list.loadPage = (query, context) => {
      if (query.sort === 'recent') return replacement;
      originalSignal = context?.signal;
      list.query = { sort: 'recent' };
      list.reload();
      return first;
    };
    vi.useFakeTimers();
    try {
      const initial = list.preloadNextListPage({ force: true });
      expect(originalSignal?.aborted).toBe(true);
      expect(await initial).toBe(false);
      first.next({ items: [rows[0]], total: 1 });
      replacement.next({ items: rows.slice(1, 3), total: Number.NaN });
      await vi.advanceTimersByTimeAsync(119);
      expect(list.itemsSnapshot()).toEqual([]);
      expect(list.isLoadingActive()).toBe(true);
      await vi.advanceTimersByTimeAsync(200);
      expect(state.mock.lastCall?.[0]).toMatchObject({
        items: rows.slice(1, 3), total: 2, hasMore: false, loading: false, query: { sort: 'recent' }
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it('cancels the outstanding request when the host is destroyed', async () => {
    const { list, fixture } = render();
    const result = new Subject<PageResult<Row>>();
    let signal: AbortSignal | undefined;
    list.loadPage = (_query, context) => {
      signal = context?.signal;
      return result;
    };
    const pending = list.preloadNextListPage({ force: true });
    fixture.destroy();
    expect(signal?.aborted).toBe(true);
    result.next({ items: rows, total: 4 });
    await pending;
    expect(list.itemsSnapshot()).toEqual([]);
  });

  it('keeps row identity when a sync updates only the continuation token', async () => {
    const { list, state } = render();
    const page = rows.slice(0, 2);
    list.replaceVisibleItems(page, { total: 4, nextCursor: 'first' });
    expect(list.syncVisibleItems(page, { total: 4, nextCursor: ' updated ' })).toBe(true);
    expect(list.syncVisibleItems(page, { total: 4, nextCursor: 'updated' })).toBe(false);
    expect(list.itemsSnapshot()[0]).toBe(rows[0]);
    expect(state.mock.lastCall?.[0].query.cursor).toBe('updated');
    expect(list.syncVisibleItems(page, { total: 4, nextCursor: '   ' })).toBe(true);
    expect(state.mock.lastCall?.[0].query.cursor).toBeNull();
    expect(list.syncVisibleItems(page, { total: 4, nextCursor: null })).toBe(false);
    expect(list.syncVisibleItems(page, { total: 4, hasMore: false, nextCursor: null })).toBe(true);
    expect(await list.preloadNextListPage()).toBe(false);
    expect(state.mock.lastCall?.[0]).toMatchObject({ hasMore: false, query: { cursor: null } });
  });

  it('adjusts remote totals without going below the visible window or losing the cursor', () => {
    const { list, state } = render();
    list.replaceVisibleItems(rows, { total: 10, nextCursor: 'after' });
    for (const delta of [NaN, Infinity, 0, 0.9]) expect(list.adjustVisibleTotal(delta)).toBe(false);
    expect(list.adjustVisibleTotal(-2.8)).toBe(true);
    expect(state.mock.lastCall?.[0]).toMatchObject({ total: 8, query: { cursor: 'after' } });
    expect(list.adjustVisibleTotal(-50)).toBe(true);
    expect(list.adjustVisibleTotal(-1)).toBe(false);
    expect(list.totalItemCount()).toBe(4);
    expect(list.visibleItemCount()).toBe(4);
  });

  it('skips unchanged patches and reorders a changed sort key without editing the original row', () => {
    const { list, state } = render({ sortable: { sortKey: row => row.label } });
    list.replaceVisibleItems(rows);
    state.mockClear();
    expect(list.patchVisibleItem(row => row.id === 'missing', {})).toBe(false);
    expect(list.patchVisibleItem(row => row.id === 'a', row => row)).toBe(false);
    expect(state).not.toHaveBeenCalled();
    expect(list.patchVisibleItem(row => row.id === 'a', row => ({ ...row, label: 'Z' }))).toBe(true);
    expect(list.sourceItemsSnapshot()).toEqual([...rows.slice(1), { id: 'a', label: 'Z' }]);
    expect(list.findVisibleItem(row => row.id === 'missing')).toBeNull();
    expect(list.findVisibleItem(row => row.id === 'b')).toBe(rows[1]);
    expect(rows[0].label).toBe('A');
  });

  it('skips items beyond a full loaded range but inserts items inside its sort order', () => {
    const { list } = render({ sortable: { sortKey: row => row.label } });
    list.replaceVisibleItems([rows[0], rows[2]], { total: 5 });
    const options = { loadedRange: 'before-or-within' as const };
    expect(list.reinsertVisibleItem(rows[3], options)).toBe(false);
    expect(list.reinsertVisibleItem(rows[1], options)).toBe(true);
    expect(list.itemsSnapshot()).toEqual(rows.slice(0, 3));
    expect(list.totalItemCount()).toBe(6);
    expect(list.removeVisibleItemByIdentity(' b ')).toBe(true);
    expect(list.sourceItemSnapshot('b')).toBeUndefined();
  });

  it('accepts a later event in a loaded group but defers a new group beyond the loaded page', () => {
    const convert = (source: Row) => ({ ...source, smartListKey: source.id, localSortKey: source.id });
    const { list, fixture } = render({
      cacheable: true, sortable: true, groupBy: row => row.id === 'd' ? 'Tomorrow' : 'Today',
      converter: () => ({ convert, convertList: (input: readonly Row[]) => input.map(convert) })
    });
    const options = { loadedRange: 'before-or-within' as const };
    list.replaceVisibleItems(list.convertItems([rows[1], rows[0]]), { total: 8, nextCursor: 'tomorrow' });
    expect(list.sourceItemsSnapshot()).toEqual(rows.slice(0, 2));
    expect(list.upsertConvertedVisibleItem(rows[3], options)).toBe(false);
    expect(list.sourceItemSnapshot('d')).toBeUndefined();
    expect(list.upsertConvertedVisibleItem(rows[2], options)).toBe(true);
    expect(list.sourceItemsSnapshot()).toEqual(rows.slice(0, 3));
    expect(list.totalItemCount()).toBe(9);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-id=c]')?.textContent).toBe('C');
    expect(fixture.nativeElement.querySelector('[data-id=d]')).toBeNull();
  });

  it('matches reordered rows by the caller’s stable key when the server replaces temporary IDs', () => {
    const { list } = render();
    list.replaceVisibleItems(rows.slice(0, 2));
    const replacements = [{ id: 'new-b', label: 'B' }, { id: 'new-a', label: 'A' }];
    const equals = vi.fn((previous: Row, next: Row) => previous.id === next.id);
    expect(list.syncVisibleItems(replacements, { trackBy: (_index, item) => item.label, equals })).toBe(true);
    expect(equals).toHaveBeenCalledWith(rows[1], replacements[0], 0);
    expect(equals).toHaveBeenCalledWith(rows[0], replacements[1], 1);
    expect(list.itemsSnapshot()).toEqual(replacements);
    expect(list.sourceItemSnapshot('new-b')).toBe(replacements[0]);
    expect(list.sourceItemSnapshot('b')).toBeUndefined();
  });

  it('polls the displayed window, resumes after a failure and cancels an outstanding refresh on teardown', async () => {
    vi.useFakeTimers();
    try {
      const { list, fixture } = render({ pollIntervalMs: 1000 });
      Object.defineProperties(list.scrollElement()!, {
        clientHeight: { value: 100 }, scrollHeight: { value: 300 }
      });
      const late = new Subject<PageResult<Row>>();
      const load = vi.fn((_query: ListQuery, _context?: { signal?: AbortSignal }): Observable<PageResult<Row>> => of({ items: rows, total: 4 }))
        .mockReturnValueOnce(throwError(() => new Error('offline')))
        .mockReturnValueOnce(of({ items: rows, total: 4 }))
        .mockReturnValueOnce(late);
      list.loadPage = load;
      list.replaceVisibleItems(rows.slice(0, 3), { total: 4, nextCursor: 'pending' });
      await vi.advanceTimersByTimeAsync(1000);
      expect(load).toHaveBeenCalledOnce();
      expect(load.mock.calls[0][0]).toMatchObject({ pageSize: 3, page: 0, cursor: undefined });
      expect(list.itemsSnapshot()).toEqual(rows.slice(0, 3));
      await vi.advanceTimersByTimeAsync(1000);
      expect(list.itemsSnapshot()).toEqual(rows);
      await vi.advanceTimersByTimeAsync(3000);
      expect(load).toHaveBeenCalledTimes(3);
      const [query, context] = load.mock.calls[2];
      expect(query.pageSize).toBe(4);
      expect(context?.signal?.aborted).toBe(false);
      fixture.destroy();
      expect(context?.signal?.aborted).toBe(true);
      late.next({ items: [], total: 0 });
      await vi.advanceTimersByTimeAsync(2000);
      expect(load).toHaveBeenCalledTimes(3);
      expect(list.itemsSnapshot()).toEqual(rows);
    } finally {
      vi.useRealTimers();
    }
  });

  it('moves through available items and bounds the cursor after the last item is removed', async () => {
    const { list } = render();
    list.replaceVisibleItems(rows);
    expect(await list.moveCursor(0)).toBe(false);
    expect(await list.moveCursor(NaN)).toBe(false);
    expect(await list.moveCursor(3)).toBe(true);
    expect(list.cursorItem()).toBe(rows[3]);
    expect(await list.moveCursor(1)).toBe(false);
    list.removeVisibleItemByIdentity('d');
    expect(list.cursorState()).toMatchObject({ index: 2, total: 3, canNext: false, item: rows[2] });
    expect(await list.moveCursor(-1)).toBe(true);
    expect(list.cursorItem()).toBe(rows[1]);
  });

  it('refreshes an empty window at the configured page size and tolerates an unavailable count', async () => {
    const { list, state } = render({ pageSize: 8 });
    const load = vi.fn((_query: ListQuery) => of({ items: rows, total: Number.NaN }));
    list.loadPage = load;
    await list.refreshVisibleItems();
    expect(load).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ page: 0, pageSize: 8 }), expect.anything());
    expect(list.itemsSnapshot()).toEqual(rows);
    expect(state.mock.lastCall?.[0]).toMatchObject({ total: rows.length, hasMore: false });
    expect(await list.preloadNextListPage()).toBe(false);
  });

  it('keeps equal sort keys stable and binds directly configured converters to the source records', () => {
    const convert = (source: unknown): Row => ({ id: String(source), label: 'Same day' });
    const { list, fixture } = render({
      converter: { convert, convertList: input => input.map(convert) },
      sortable: { sortKey: item => item.label }
    });
    const ids = ['C', 'A', 'B'];
    list.replaceVisibleItems(list.convertItems(ids));
    expect(list.sourceItemSnapshot('   ')).toBeUndefined();
    expect(list.sourceItemsSnapshot()).toEqual(ids);
    fixture.detectChanges();
    const host: HTMLElement = fixture.nativeElement;
    expect(Array.from(host.querySelectorAll<HTMLElement>('[data-mode=list]'), row => row.dataset['id'])).toEqual(ids);
    host.querySelector<HTMLButtonElement>('[data-mode=list][data-id=A]')!.click();
    expect(fixture.componentInstance.selected).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      sourceItem: 'A', item: { id: 'A', label: 'Same day' }
    }));
  });

  it('polls the whole loaded window without its old cursor and publishes a normalized continuation', async () => {
    const { list, state } = render({ cacheable: { identity: row => row.id, equals: (a, b) => a.label === b.label } });
    const refresh = vi.fn();
    list.refresh.subscribe(refresh);
    list.replaceVisibleItems(rows.slice(0, 3), { total: 5, nextCursor: 'old' });
    const updated = { id: 'b', label: 'Updated' };
    const page = { items: [{ ...rows[0] }, updated, rows[2]], total: 5, nextCursor: ' new ' };
    const load = vi.fn((_query: ListQuery) => of(page));
    list.loadPage = load;
    await list.refreshVisibleItems();
    expect(load.mock.calls[0][0]).toMatchObject({ page: 0, pageSize: 3, cursor: undefined });
    expect(list.itemsSnapshot()[0]).toBe(rows[0]);
    expect(list.sourceItemSnapshot('b')).toBe(updated);
    expect(state.mock.lastCall?.[0]).toMatchObject({ total: 5, hasMore: true, query: { cursor: 'new' } });
    await list.refreshVisibleItems();
    expect(refresh).toHaveBeenCalledOnce();
    page.nextCursor = '   ';
    await list.refreshVisibleItems();
    expect(state.mock.lastCall?.[0]).toMatchObject({ hasMore: false, query: { cursor: null } });
  });

  it('leaves a locally populated window untouched when an owner refreshes without a loader', async () => {
    const { list, fixture } = render();
    const refreshed = vi.fn();
    list.refresh.subscribe(refreshed);
    list.replaceVisibleItems(rows.slice(0, 2), { total: 4, nextCursor: 'later' });
    fixture.detectChanges();
    const first = fixture.nativeElement.querySelector('[data-id=a]');
    await list.refreshVisibleItems();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-id=a]')).toBe(first);
    expect(list.itemsSnapshot()).toEqual(rows.slice(0, 2));
    expect(list.totalItemCount()).toBe(4);
    await vi.waitFor(() => expect(list.isLoadingActive()).toBe(false));
    expect(refreshed).not.toHaveBeenCalled();
  });

  it('uses the fetched window length to detect a short final page without an explicit cursor', async () => {
    const { list, state } = render();
    list.replaceVisibleItems(rows.slice(0, 3), { total: 6 });
    list.loadPage = () => of({ items: rows.slice(0, 2), total: 6 });
    await list.refreshVisibleItems();
    expect(state.mock.lastCall?.[0]).toMatchObject({ items: rows.slice(0, 2), hasMore: false });
    expect(await list.preloadNextListPage()).toBe(false);
    list.loadPage = () => of({ items: [rows[1], rows[2]], total: 6 });
    await list.refreshVisibleItems();
    expect(state.mock.lastCall?.[0]).toMatchObject({ items: [rows[1], rows[2]], hasMore: true });
  });

  it('keeps a single server revision in place but moves a changed sort key', async () => {
    const identity = vi.fn((row: Row) => row.id);
    const data = Array.from({ length: 300 }, (_, id) => ({ id: String(id), label: String(id).padStart(3, '0') }));
    const revised = { ...data[200] };
    const load = vi.fn(() => of({ removedIds: [], upserts: [revised], total: 345 }));
    const { list } = render({
      cacheable: { identity }, trackBy: (_index, row) => row.id, sortable: { sortKey: row => row.label },
      pollDelta: { revision: () => 1, position: row => row.id, load }
    });
    list.replaceVisibleItems(data);
    const previous = list.itemsSnapshot();
    identity.mockClear();
    await list.refreshVisibleItems();
    expect(identity.mock.calls.length).toBeLessThan(310);
    expect(list.visibleItemByKey('200')).toBe(revised);
    expect(previous[200]).toBe(data[200]);
    load.mockReturnValueOnce(of({ removedIds: [], upserts: [{ ...revised }], total: Number.NaN }));
    await list.refreshVisibleItems();
    expect(list.totalItemCount()).toBe(345);
    load.mockReturnValueOnce(of({ removedIds: [], upserts: [{ ...revised, label: 'Z' }], total: 345 }));
    await list.refreshVisibleItems();
    expect(list.itemsSnapshot().at(-1)?.id).toBe('200');
    load.mockReturnValueOnce(of({ removedIds: [], upserts: [{ ...revised, id: 'new' }], total: 345 }));
    await list.refreshVisibleItems();
    expect(list.itemsSnapshot()[200].id).toBe('new');
  });

  it('merges a delta once and orders repeated updates after earlier ties', async () => {
    const identity = vi.fn((row: Row) => row.id);
    const sortKey = vi.fn((row: Row) => row.label);
    const data = Array.from({ length: 300 }, (_, id) => ({ id: String(id), label: 'A' }));
    const changed = data.slice(-10).map(row => ({ ...row, label: 'B' }));
    const last = { ...changed[0] };
    const { list } = render({
      cacheable: { identity }, sortable: { sortKey },
      pollDelta: { revision: row => row.label, position: row => row.id,
        load: () => of({ removedIds: ['290'], upserts: [...changed, last], total: 300 }) }
    });
    list.replaceVisibleItems(data);
    identity.mockClear();
    sortKey.mockClear();
    await list.refreshVisibleItems();
    expect(list.itemsSnapshot().slice(-10)).toEqual([...changed.slice(1), last]);
    expect(list.itemsSnapshot().at(-1)).toBe(last);
    expect(identity.mock.calls.length).toBeLessThan(4 * data.length);
    expect(sortKey.mock.calls.length).toBeLessThan(110);
  });

  it('polls revisions and the loaded tail, merges only changed rows, and honors an unchanged reply', async () => {
    const updated = { id: 'a', label: 'Z' };
    const load = vi.fn(() => of({ removedIds: [' b ', ''], upserts: [updated, rows[3], { id: '', label: '?' }], total: 7 }));
    const { list, state } = render({
      cacheable: { identity: row => row.id }, sortable: { sortKey: row => row.label },
      pollDelta: { revision: row => row.label, position: (_row, index) => index, load }
    });
    const refresh = vi.fn();
    list.refresh.subscribe(refresh);
    list.replaceVisibleItems(rows.slice(0, 3), { total: 8, nextCursor: 'second' });
    await list.refreshVisibleItems();
    expect(load).toHaveBeenCalledWith(
      expect.objectContaining({ page: 0, pageSize: 2, cursor: undefined }),
      { knownItems: rows.slice(0, 3).map(row => ({ id: row.id, revision: row.label })), loadedTail: { id: 'c', position: 2 } },
      expect.anything()
    );
    expect(list.itemsSnapshot()).toEqual([rows[2], rows[3], updated]);
    expect(list.itemsSnapshot()[0]).toBe(rows[2]);
    expect(state.mock.lastCall?.[0]).toMatchObject({ total: 7, hasMore: true });
    load.mockReturnValueOnce(of({ removedIds: [], upserts: [], total: 7 }));
    await list.refreshVisibleItems();
    expect(refresh).toHaveBeenCalledOnce();
    load.mockReturnValueOnce(of({ removedIds: [], upserts: [rows[0]], total: 3 }));
    await list.refreshVisibleItems();
    expect(list.sourceItemsSnapshot()).toEqual([rows[0], rows[2], rows[3]]);
    expect(state.mock.lastCall?.[0]).toMatchObject({ total: 3, hasMore: false });
  });

  it('retains the known count if a live update has no finite count and stops merging after identity tracking is removed', async () => {
    const pending = new Subject<{ upserts: Row[]; removedIds: string[]; total: number }>();
    const { list, state } = render({
      cacheable: { identity: row => row.id },
      pollDelta: { revision: row => row.label, position: row => row.id, load: () => pending }
    });
    const refresh = vi.fn();
    list.refresh.subscribe(refresh);
    list.replaceVisibleItems(rows.slice(0, 2), { total: 6, nextCursor: 'next' });
    const initial = list.refreshVisibleItems();
    pending.next({ upserts: [rows[2]], removedIds: ['a'], total: Number.NaN });
    await initial;
    expect(state.mock.lastCall?.[0]).toMatchObject({ items: rows.slice(1, 3), total: 6, hasMore: true });
    const late = list.refreshVisibleItems();
    list.config = { ...list.config, cacheable: false };
    pending.next({ upserts: [rows[3]], removedIds: ['b'], total: 2 });
    await late;
    expect(list.itemsSnapshot()).toEqual(rows.slice(1, 3));
    expect(refresh).toHaveBeenCalledOnce();
  });

  it('can populate an empty list with deltas, but skips requests when no stable identity exists', async () => {
    const load = vi.fn(() => of({ removedIds: [], upserts: rows, total: rows.length }));
    const pollDelta = { revision: (row: Row) => row.label, position: (row: Row) => row.id, load };
    const { list } = render({ pollDelta });
    list.replaceVisibleItems([]);
    await list.refreshVisibleItems();
    expect(load).not.toHaveBeenCalled();
    list.config = { ...list.config, cacheable: { identity: row => row.id } };
    await list.refreshVisibleItems();
    expect(load).toHaveBeenCalledWith(expect.anything(), { knownItems: [], loadedTail: null }, expect.anything());
    expect(list.itemsSnapshot()).toEqual(rows);
  });

  it.each([
    ['window', 'delete'], ['window', 'patch'], ['delta', 'delete'], ['delta', 'patch']
  ])('ignores a late %s reply after a local %s, then accepts the next refresh', async (mode, edit) => {
    const snapshot = new Subject<PageResult<Row>>();
    const delta = new Subject<{ upserts: Row[]; removedIds: string[]; total: number }>();
    const { fixture, list } = render({
      cacheable: { identity: row => row.id },
      pollDelta: mode === 'delta' ? { revision: row => row.label, position: row => row.id, load: () => delta } : undefined
    });
    const initial = rows.slice(0, 2);
    list.replaceVisibleItems(initial);
    list.loadPage = () => snapshot;
    const pending = list.refreshVisibleItems();
    const edited = { ...rows[0], label: 'Edited' };
    const expected = edit === 'delete' ? [rows[1]] : [edited, rows[1]];
    const changed = edit === 'delete'
      ? list.removeVisibleItemByIdentity('a')
      : list.patchVisibleItem(row => row.id === 'a', edited);
    expect(changed).toBe(true);
    const refresh = vi.fn();
    list.refresh.subscribe(refresh);
    snapshot.next({ items: initial, total: 2 });
    delta.next({ upserts: [rows[0]], removedIds: [], total: 2 });
    await pending;
    fixture.detectChanges();
    expect(list.itemsSnapshot()).toEqual(expected);
    expect(list.sourceItemsSnapshot()).toEqual(expected);
    expect(list.sourceItemSnapshot('a')).toEqual(edit === 'delete' ? undefined : edited);
    expect(list.totalItemCount()).toBe(expected.length);
    expect(fixture.nativeElement.querySelector('[data-id=a]')?.textContent).toBe(edit === 'delete' ? undefined : 'Edited');
    expect(refresh).not.toHaveBeenCalled();

    const current = list.refreshVisibleItems();
    snapshot.next({ items: [...expected, rows[2]], total: expected.length + 1 });
    delta.next({ upserts: [rows[2]], removedIds: [], total: expected.length + 1 });
    await current;
    expect(list.itemsSnapshot()).toEqual([...expected, rows[2]]);
    expect(refresh).toHaveBeenCalledOnce();
  });

  it.each([
    { change: 'total', total: 2 },
    { change: 'pagination availability', total: 4 }
  ])('keeps a newer delta that only changed $change when an older reply arrives', async ({ total }) => {
    const older = new Subject<{ upserts: Row[]; removedIds: string[]; total: number }>();
    const load = vi.fn((): Observable<{ upserts: Row[]; removedIds: string[]; total: number }> =>
      of({ upserts: [], removedIds: [], total: 4 })).mockReturnValueOnce(older);
    const { list, state } = render({
      cacheable: { identity: row => row.id },
      pollDelta: { revision: row => row.label, position: row => row.id, load }
    });
    list.replaceVisibleItems(rows.slice(0, 2), { total, hasMore: false });
    const initial = list.itemsSnapshot();
    const pending = list.refreshVisibleItems();
    await list.refreshVisibleItems();
    expect(list.itemsSnapshot()).toBe(initial);
    expect(state.mock.lastCall?.[0]).toMatchObject({ total: 4, hasMore: true });
    older.next({ upserts: [], removedIds: ['a'], total: 1 });
    await pending;
    expect(list.itemsSnapshot()).toBe(initial);
    expect(state.mock.lastCall?.[0]).toMatchObject({ total: 4, hasMore: true });
  });

  it('keeps the edited source when a loader converts a stale window after a local deletion', async () => {
    const snapshot = new Subject<PageResult<Row>>();
    const convert = vi.fn((source: Row) => ({ ...source, smartListKey: source.id, label: source.label.toLowerCase() }));
    const { fixture, list } = render({
      cacheable: { identity: row => row.id },
      converter: () => ({ convert, convertList: (input: readonly Row[]) => input.map(convert) })
    });
    const initial = rows.slice(0, 2);
    const current = list.convertItems(initial, { language: 'en' });
    expect(list.sourceItemSnapshot('b')).toBe(rows[1]);
    list.replaceVisibleItems(current);
    list.loadPage = () => snapshot;
    const pending = list.refreshVisibleItems();
    expect(list.removeVisibleItemByIdentity('a')).toBe(true);
    const edited = { ...rows[1], label: 'Edited' };
    expect(list.patchConvertedVisibleItem(edited)).toBe(true);
    snapshot.next({ items: list.convertItems(initial, { language: 'de' }), total: 2 });
    await pending;
    fixture.detectChanges();
    expect(list.sourceItemSnapshot('a')).toBeUndefined();
    expect(list.sourceItemSnapshot('b')).toBe(edited);
    expect(list.itemsSnapshot()).toEqual([convert(edited)]);
    fixture.nativeElement.querySelector('[data-id=b]').click();
    expect(fixture.componentInstance.selected).toHaveBeenLastCalledWith(expect.objectContaining({ sourceItem: edited }));
    const replacement = { ...edited, label: 'New' };
    expect(list.patchConvertedVisibleItem(replacement)).toBe(true);
    expect(convert).toHaveBeenLastCalledWith(replacement, expect.objectContaining({ context: { language: 'en' } }));
  });

  it('accepts a converted next page while a superseded window is still loading', async () => {
    const snapshot = new Subject<PageResult<Row>>();
    const next = new Subject<PageResult<Row>>();
    const convert = (source: Row) => ({ ...source, smartListKey: source.id, label: source.label.toLowerCase() });
    const { list } = render({
      cacheable: { identity: row => row.id },
      converter: () => ({ convert, convertList: (input: readonly Row[]) => input.map(convert) })
    });
    list.replaceVisibleItems(list.convertItems(rows.slice(0, 2)), { total: 4, nextCursor: 'second' });
    list.loadPage = query => query.cursor === 'second' ? next : snapshot;
    const poll = list.refreshVisibleItems();
    const page = list.preloadNextListPage();
    next.next({ items: list.convertItems(rows.slice(2)), total: 4, nextCursor: null });
    expect(await page).toBe(true);
    snapshot.next({ items: list.convertItems([{ ...rows[2], label: 'Obsolete' }]), total: 1 });
    await poll;
    expect(list.itemsSnapshot()).toEqual(rows.map(convert));
    expect(list.sourceItemsSnapshot()).toEqual(rows);
    expect(list.sourceItemSnapshot('c')).toBe(rows[2]);
  });

  it('still appends the requested next page after a local edit to a loaded row', async () => {
    const { list } = render({ cacheable: { identity: row => row.id } });
    const next = new Subject<PageResult<Row>>();
    list.replaceVisibleItems(rows.slice(0, 2), { total: 4, nextCursor: 'second' });
    list.loadPage = () => next;
    const pending = list.preloadNextListPage();
    const edited = { ...rows[0], label: 'Edited' };
    expect(list.patchVisibleItem(row => row.id === 'a', edited)).toBe(true);
    next.next({ items: rows.slice(2), total: 4, nextCursor: null });
    expect(await pending).toBe(true);
    expect(list.itemsSnapshot()).toEqual([edited, ...rows.slice(1)]);
    await vi.waitFor(() => expect(list.isLoadingActive()).toBe(false));
  });

  it.each(['window', 'delta'])('ignores a late %s refresh after the host was destroyed', async mode => {
    const snapshot = new Subject<PageResult<Row>>();
    const patch = new Subject<{ upserts: Row[]; removedIds: string[]; total: number }>();
    const { fixture, list } = render({
      cacheable: { identity: row => row.id },
      pollDelta: mode === 'delta' ? { revision: row => row.label, position: row => row.id, load: () => patch } : undefined
    });
    list.replaceVisibleItems([rows[0]]);
    list.loadPage = () => snapshot;
    const refresh = vi.fn();
    list.refresh.subscribe(refresh);
    const pending = list.refreshVisibleItems();
    fixture.destroy();
    patch.next({ upserts: rows, removedIds: [], total: 4 });
    snapshot.next({ items: rows, total: 4 });
    await pending;
    expect(list.itemsSnapshot()).toEqual([rows[0]]);
    expect(refresh).not.toHaveBeenCalled();
  });

  it('retains the original source for converted rows, patches and insertions across sorting and selection', () => {
    const map = (source: Row) => ({ id: source.id, smartListKey: source.id, label: source.label.toLowerCase() });
    const converter = { convertList: vi.fn((sources: readonly Row[]) => sources.map(map)), convert: vi.fn(map) };
    const { list, fixture } = render({
      converter: () => converter, sortable: { sortKey: row => row.label }, cacheable: { identity: row => row.id }
    });
    const refresh = vi.fn();
    list.refresh.subscribe(refresh);
    const context = { language: 'en' };
    list.replaceVisibleItems(list.convertItems([rows[0], rows[2]], context));
    expect(converter.convertList).toHaveBeenCalledWith([rows[0], rows[2]], expect.objectContaining({ context }));
    expect(list.sourceItemSnapshot(' a ')).toBe(rows[0]);
    expect(list.patchConvertedVisibleItem(rows[1])).toBe(false);
    expect(list.upsertConvertedVisibleItem(rows[1])).toBe(true);
    const updated = { id: 'a', label: 'Updated' };
    expect(list.patchConvertedVisibleItem(updated)).toBe(true);
    expect(list.upsertConvertedVisibleItem({ id: 'c', label: 'Another' })).toBe(true);
    expect(converter.convert).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ context }));
    expect(list.itemsSnapshot().map(item => item.label)).toEqual(['another', 'b', 'updated']);
    expect(refresh.mock.lastCall?.[0].sourceItems).toEqual([{ id: 'c', label: 'Another' }, rows[1], updated]);
    fixture.detectChanges();
    const button: HTMLButtonElement = fixture.nativeElement.querySelector('[data-id="a"][data-mode="list"]');
    expect(button.textContent).toBe('updated');
    expect(button.dataset['source']).toBe('Updated');
    button.click();
    expect(fixture.componentInstance.selected).toHaveBeenCalledWith(expect.objectContaining({
      item: expect.objectContaining({ label: 'updated' }), sourceItem: updated
    }));
    list.removeVisibleItemByIdentity('a');
    expect(list.sourceItemSnapshot('a')).toBeUndefined();
  });

  it('does not restore the source of a converted record filtered out by its owner during the update', () => {
    const convert = (source: Row) => ({ ...source, smartListKey: source.id });
    const { list, fixture } = render({
      cacheable: { identity: row => row.id },
      converter: () => ({ convert, convertList: (input: readonly Row[]) => input.map(convert) })
    });
    list.replaceVisibleItems(list.convertItems(rows.slice(0, 2)));
    fixture.detectChanges();
    const refresh = vi.fn();
    list.refresh.subscribe(refresh);
    list.stateChange.subscribe(({ items }) => {
      if (items.some(row => row.label === 'Archived')) list.removeVisibleItems(row => row.label === 'Archived');
    });
    expect(list.patchConvertedVisibleItem({ id: 'a', label: 'Archived' })).toBe(true);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-id=a]')).toBeNull();
    expect(list.sourceItemSnapshot('a')).toBeUndefined();
    expect(list.sourceItemSnapshot('b')).toBe(rows[1]);
    expect(refresh.mock.lastCall?.[0].sourceItems).toEqual([rows[1]]);
  });

  it('does not silently treat an unconverted event as a display item without a converter', () => {
    const { list } = render();
    list.replaceVisibleItems([rows[0]]);
    expect(list.convertItems(rows)).toEqual([]);
    expect(list.patchConvertedVisibleItem(rows[1])).toBe(false);
    expect(list.upsertConvertedVisibleItem(rows[2])).toBe(false);
    expect(list.itemsSnapshot()).toEqual([rows[0]]);
  });

  it('retains independently clickable tags when identical or blank strings occur in the same list', () => {
    const fixture = TestBed.createComponent(TagList);
    fixture.detectChanges();
    const { list, selected } = fixture.componentInstance;
    const root: HTMLElement = fixture.nativeElement;
    const buttons = () => root.querySelectorAll<HTMLButtonElement>('button.tag');
    list.replaceVisibleItems(['', 'urgent', 'urgent', 'today']);
    fixture.detectChanges();
    const anchors = Array.from(root.querySelectorAll('[data-smart-list-anchor]'), row => row.getAttribute('data-smart-list-anchor'));
    expect(new Set(anchors).size).toBe(4);
    expect(buttons()).toHaveLength(4);
    buttons()[2].click();
    expect(selected).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ item: 'urgent' }));
    expect(list.removeVisibleItems((_item, index) => index === 1)).toBe(true);
    fixture.detectChanges();
    expect(Array.from(buttons(), button => button.textContent)).toEqual(['', 'urgent', 'today']);
    buttons()[2].click();
    expect(selected).toHaveBeenLastCalledWith(expect.objectContaining({ item: 'today' }));
  });

  it('requires an explicit match before patching a converted row without a smart list key', () => {
    const { list } = render({
      converter: () => ({ convert: (row: Row) => ({ ...row }), convertList: (input: readonly Row[]) => [...input] })
    });
    list.replaceVisibleItems(list.convertItems(rows.slice(0, 2)));
    const next = { ...rows[1], label: 'Revised' };
    expect(list.patchConvertedVisibleItem(next)).toBe(false);
    expect(list.sourceItemSnapshot('b')).toBe(rows[1]);
    expect(list.patchConvertedVisibleItem(next, { predicate: row => row.id === 'b' })).toBe(true);
    expect(list.sourceItemSnapshot('b')).toBe(next);
    expect(list.itemsSnapshot()[1].label).toBe('Revised');
  });

  it('updates only the remote count when a delta has no edits in the visible window', async () => {
    const { list, state } = render({
      cacheable: { identity: row => row.id },
      pollDelta: { revision: row => row.label, position: row => row.id,
        load: () => of({ removedIds: [], upserts: [], total: 8 }) }
    });
    list.replaceVisibleItems(rows.slice(0, 2), { total: 2 });
    const window = list.itemsSnapshot();
    await list.refreshVisibleItems();
    expect(list.itemsSnapshot()).toBe(window);
    expect(list.sourceItemsSnapshot()).toEqual(rows.slice(0, 2));
    expect(state.mock.lastCall?.[0]).toMatchObject({ total: 8, hasMore: true });
  });

  it.each(['', '  ', 'same'])('keeps individual rows selectable across groups for track key "%s"', key => {
    const {fixture, list} = render({
      trackBy: () => key,
      cacheable: {identity: row => row.id},
      groupBy: row => row.id === 'b' ? 'Other' : 'Today'
    });
    const root: HTMLElement = fixture.nativeElement;
    const shells = () => Array.from(root.querySelectorAll<HTMLElement>('[data-smart-list-index]'));
    const anchors = () => shells().map(el => el.dataset['smartListAnchor']);
    list.replaceVisibleItems(rows.slice(0, 3));
    fixture.detectChanges();
    const before = anchors();
    expect(before).toHaveLength(3);
    expect(before.every(Boolean)).toBe(true);
    expect(new Set(before).size).toBe(3);
    expect(shells().map(el => el.dataset['groupLabel'])).toEqual(['Today','Other','Today']);
    const first = shells()[0];
    const updated = {...rows[1], label: 'Updated'};
    list.replaceVisibleItems([rows[0], updated, rows[2]]);
    fixture.detectChanges();
    expect(shells()[0]).toBe(first);
    expect(anchors()[2]).toBe(before[2]);
    const button = shells()[1].querySelector<HTMLButtonElement>('[data-mode=list]')!;
    expect(button.textContent).toBe('Updated');
    button.click();
    expect(fixture.componentInstance.selected).toHaveBeenLastCalledWith(
      expect.objectContaining({item:updated, sourceItem:updated})
    );
  });

  it('updates the displayed source by record id when the cache identity is blank', () => {
    const {fixture, list} = render({cacheable: {identity: () => '  '}});
    list.replaceVisibleItems(rows);
    expect(list.sourceItemSnapshot('b')).toEqual(rows[1]);
    const replacement = {...rows[1], label:'Changed'};
    list.replaceVisibleItems([rows[0], replacement]);
    fixture.detectChanges();
    expect(list.sourceItemSnapshot('b')).toEqual(replacement);
    expect(list.sourceItemsSnapshot()).toEqual([rows[0], replacement]);
    expect(fixture.nativeElement.querySelector('[data-id=b][data-mode=list]').dataset.source).toBe('Changed');
    expect(list.removeVisibleItemByIdentity('b')).toBe(true);
    expect(list.sourceItemSnapshot('b')).toBeUndefined();
  });

  it('recomputes group boundaries and absolute row positions after deletion', () => {
    const {fixture, list} = render({
      groupBy: row => row.id === 'b' ? 'Later' : 'Now',
      showStickyHeader:false
    });
    const root: HTMLElement = fixture.nativeElement;
    list.replaceVisibleItems(rows);
    fixture.detectChanges();
    expect(list.removeVisibleItemByIdentity('b')).toBe(true);
    fixture.detectChanges();
    const shells = Array.from(root.querySelectorAll<HTMLElement>('[data-smart-list-index]'));
    expect(shells.map(el => el.dataset['smartListIndex'])).toEqual(['0','1','2']);
    expect(shells.map(el => el.dataset['smartListAnchor'])).toEqual(['a','c','d']);
    expect(shells.every(el => el.dataset['groupLabel'] === 'Now')).toBe(true);
    expect(root.querySelector('.smart-list__sticky-label')).toBeNull();
    list.replaceVisibleItems([]);
    fixture.detectChanges();
    expect(root.querySelector('[data-smart-list-index]')).toBeNull();
  });

  it.each([false, true])('evicts sources when a list is replaced, shortened or cleared (converted=%s)', converted => {
    const convert = (source: Row) => ({...source, smartListKey: source.id, label: source.label.toLowerCase()});
    const {list, fixture} = render({
      cacheable: {identity: row => row.id},
      converter: converted ? () => ({convert, convertList: (input: readonly Row[]) => input.map(convert)}) : undefined
    });
    const display = (input: Row[]) => converted ? list.convertItems(input) : input;
    list.replaceVisibleItems(display(rows.slice(0, 3)));
    fixture.detectChanges();
    const first = fixture.nativeElement.querySelector('[data-id=a][data-mode=list]');
    const retained = list.itemsSnapshot()[0];
    expect(list.sourceItemSnapshot('b')).toBe(rows[1]);
    list.replaceVisibleItems([retained, ...display([rows[3]])]);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-id=a][data-mode=list]')).toBe(first);
    expect(list.sourceItemSnapshot(' b ')).toBeUndefined();
    expect(list.sourceItemSnapshot('c')).toBeUndefined();
    expect(list.sourceItemSnapshot('a')).toBe(rows[0]);
    expect(list.sourceItemSnapshot('d')).toBe(rows[3]);
    expect(list.syncVisibleItems([retained])).toBe(true);
    expect(list.sourceItemSnapshot('d')).toBeUndefined();
    expect(list.sourceItemsSnapshot()).toEqual([rows[0]]);
    list.replaceVisibleItems([]);
    expect(list.sourceItemSnapshot('a')).toBeUndefined();
  });

  it.each([false, true])('removes a dropped source before notifying delta subscribers (converted=%s)', async converted => {
    const convert = (source: Row) => ({...source, smartListKey: source.id, label: source.label.toLowerCase()});
    const load = vi.fn(() => of({removedIds:[' b ', 'unknown'], upserts:[], total:2}));
    const { list } = render({
      converter: converted ? () => ({convert, convertList: (input: readonly Row[]) => input.map(convert)}) : undefined,
      cacheable: {identity: row => row.id},
      pollDelta: { revision: row => row.label, position: (_, index) => index, load }
    });
    const initial = rows.slice(0,3);
    list.replaceVisibleItems(converted ? list.convertItems(initial) : initial);
    const refresh = vi.fn();
    list.refresh.subscribe(() => refresh(list.sourceItemSnapshot('b'), list.sourceItemsSnapshot()));
    await list.refreshVisibleItems();
    expect(load).toHaveBeenCalledOnce();
    expect(refresh).toHaveBeenCalledExactlyOnceWith(undefined, [rows[0], rows[2]]);
    expect(list.sourceItemSnapshot('a')).toBe(rows[0]);
    expect(list.sourceItemSnapshot('c')).toBe(rows[2]);
    expect(list.totalItemCount()).toBe(2);
  });

  it('releases the old sources while the next query loads', () => {
    const {list} = render();
    list.replaceVisibleItems(rows);
    expect(list.sourceItemSnapshot('a')).toBe(rows[0]);
    list.loadPage = () => new Subject<PageResult<Row>>();
    list.reload();
    expect(list.itemsSnapshot()).toEqual([]);
    expect(list.sourceItemSnapshot('a')).toBeUndefined();
  });

  it('uses the same query for every identity in one source snapshot', () => {
    const identity = vi.fn((row: Row, _index: number, _query: ListQuery) => row.id);
    const {list} = render({cacheable: {identity}});
    list.replaceVisibleItems(rows);
    identity.mockClear();
    expect(list.sourceItemsSnapshot()).toEqual(rows);
    expect(identity).toHaveBeenCalledTimes(rows.length);
    expect(new Set(identity.mock.calls.map(([, , query]) => query)).size).toBe(1);
  });

  it('uses the absolute cache position for each source across group boundaries', () => {
    const {fixture, list} = render({
      cacheable: {identity: (_, index) => 'row-' + index},
      groupBy: row => row.id === 'a' ? 'First' : 'Rest'
    });
    list.replaceVisibleItems(rows);
    fixture.detectChanges();
    const button = fixture.nativeElement.querySelector('[data-id=c][data-mode=list]');
    expect(button.dataset.source).toBe('C');
    button.click();
    expect(fixture.componentInstance.selected).toHaveBeenLastCalledWith(
      expect.objectContaining({item: rows[2], sourceItem: rows[2]})
    );
  });

  it.each(['remove', 'poll', 'replace'])('keeps the original source when a converted row moves to a vacated position on %s', async mode => {
    const convert = (source: Row) => ({...source, label: source.label.toLowerCase()});
    const {fixture, list} = render({
      cacheable: {identity: (_, index) => 'row-' + index},
      converter: () => ({convert, convertList: (input: readonly Row[]) => input.map(convert)}),
      pollDelta: {revision: row => row.label, position: (_, index) => index,
        load: () => of({removedIds: ['row-0'], upserts: [], total: 3})}
    });
    list.replaceVisibleItems(list.convertItems(rows));
    if (mode === 'remove') {
      expect(list.removeVisibleItemByIdentity('row-0')).toBe(true);
    } else if (mode === 'poll') {
      await list.refreshVisibleItems();
    } else {
      list.replaceVisibleItems(list.itemsSnapshot().slice(1));
    }
    fixture.detectChanges();
    expect(list.sourceItemsSnapshot()).toEqual(rows.slice(1));
    expect(list.sourceItemSnapshot('row-0')).toBe(rows[1]);
    expect(list.sourceItemSnapshot('row-3')).toBeUndefined();
    expect(fixture.nativeElement.querySelector('[data-id=b][data-mode=list]').dataset.source).toBe('B');
  });

  it.each(['remove', 'poll'])('distinguishes identical display values when selecting and deleting by position on %s', async mode => {
    const shared = {id: 'same', label: 'Same'};
    const {fixture, list} = render({
      cacheable: {identity: (_, index) => 'row-' + index},
      trackBy: index => index,
      converter: () => ({convert: () => shared, convertList: (input: readonly Row[]) => input.map(() => shared)}),
      pollDelta: {revision: row => row.label, position: (_, index) => index,
        load: () => of({removedIds: ['row-0'], upserts: [], total: 2})}
    });
    list.replaceVisibleItems(list.convertItems(rows.slice(0, 3)));
    fixture.detectChanges();
    const buttons = () => fixture.nativeElement.querySelectorAll('[data-id=same][data-mode=list]');
    const anchors = () => Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('[data-smart-list-anchor]'),
      el => el.getAttribute('data-smart-list-anchor')
    );
    expect(anchors()).toEqual(['0', '1', '2']);
    const retainedNode = buttons()[0];
    buttons()[1].click();
    expect(fixture.componentInstance.selected).toHaveBeenLastCalledWith(
      expect.objectContaining({item: shared, sourceItem: rows[1]})
    );
    if (mode === 'remove') {
      list.removeVisibleItemByIdentity('row-0');
    } else {
      await list.refreshVisibleItems();
    }
    fixture.detectChanges();
    expect(list.sourceItemsSnapshot()).toEqual([rows[1], rows[2]]);
    expect(anchors()).toEqual(['0', '1']);
    expect(buttons()[0]).toBe(retainedNode);
    expect(buttons()[0].dataset.source).toBe('B');
  });

  it('uses the new source when a delta deletes and restores the same identity', async () => {
    const convert = (source: Row) => ({...source, label: source.label.toLowerCase()});
    const updated = {...rows[1], label: 'Replacement'};
    const {fixture, list} = render({
      cacheable: {identity: row => row.id},
      sortable: {sortKey: row => row.id},
      converter: () => ({convert, convertList: (input: readonly Row[]) => input.map(convert)}),
      pollDelta: {revision: row => row.label, position: row => row.id,
        load: () => of({removedIds: ['a', 'b'], upserts: list.convertItems([updated]), total: 3})}
    });
    list.replaceVisibleItems(list.convertItems(rows));
    await list.refreshVisibleItems();
    fixture.detectChanges();
    expect(list.sourceItemSnapshot('a')).toBeUndefined();
    expect(list.sourceItemSnapshot('b')).toBe(updated);
    expect(list.sourceItemsSnapshot()).toEqual([updated, rows[2], rows[3]]);
    expect(fixture.nativeElement.querySelector('[data-id=b][data-mode=list]').dataset.source).toBe('Replacement');
  });

  it('handles a count-only wire reply followed by a deletion and an upsert with no server identity', async () => {
    const replies = [
      '{"total":5}',
      '{"total":4,"removedIds":["a"]}',
      '{"total":4,"upserts":[{"label":"pending"},{"id":"d","label":"D"}]}'
    ];
    const { list } = render({
      cacheable: { identity: row => row.id },
      pollDelta: { revision: row => row.label, position: row => row.id,
        load: () => of(JSON.parse(replies.shift()!)) }
    });
    list.replaceVisibleItems(rows.slice(0, 2));
    await list.refreshVisibleItems();
    expect(list.totalItemCount()).toBe(5);
    expect(list.itemsSnapshot()).toEqual(rows.slice(0, 2));
    await list.refreshVisibleItems();
    expect(list.itemsSnapshot()).toEqual([rows[1]]);
    await list.refreshVisibleItems();
    expect(list.itemsSnapshot()).toEqual([rows[1], rows[3]]);
    expect(list.totalItemCount()).toBe(4);
  });

  it('uses the row key until a new record has a server identity, and ignores a missing menu id', () => {
    const { list, fixture } = render({
      trackBy: (_index, row) => row.label,
      cacheable: { identity: row => row.id }
    });
    const pending: Row[] = JSON.parse('[{"id":null,"label":"draft"},{"label":"offline"}]');
    list.replaceVisibleItems(pending);
    fixture.detectChanges();
    const buttons = list.scrollElement()!.querySelectorAll('button[data-mode="list"]');
    buttons[1].dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }));
    expect(list.menuOpen()).toBe(false);
    expect(list.removeVisibleItemByIdentity('draft')).toBe(true);
    expect(list.itemsSnapshot()).toEqual([pending[1]]);
    expect(list.removeVisibleItemByIdentity('offline')).toBe(true);
    expect(list.itemsSnapshot()).toEqual([]);
  });

  it('ignores a non-numeric rating from the menu outlet without forwarding it as a row action', () => {
    const onRatingSelect = vi.fn();
    const { list, fixture } = render({ pagination: { mode: 'rating-stars', ratingBarConfig: () => ({ label: 'Rate' }), onRatingSelect } });
    list.replaceVisibleItems(rows);
    fixture.detectChanges();
    const action = vi.fn();
    list.menuItemSelect.subscribe(action);
    const outlet = fixture.debugElement.query(By.css('.smart-list__rating-outlet'));
    const rating = outlet.componentInstance.menu().items[0];
    outlet.triggerEventHandler('itemSelect', { ...rating, value: 'unavailable' });
    expect(onRatingSelect).not.toHaveBeenCalled();
    expect(action).not.toHaveBeenCalled();
    outlet.triggerEventHandler('itemSelect', { ...rating, value: '3' });
    expect(onRatingSelect).toHaveBeenCalledWith(rows[0], 3, expect.anything(), undefined);
  });

  it.each([
    { step: 'item', pageSize: 2, expected: 1 },
    { step: 'page', pageSize: 2, expected: 2 },
    { step: 'page', pageSize: Number.NaN, expected: 1 }
  ] as const)('uses $step arrow navigation with page size $pageSize when no grid count is available', ({ step, pageSize, expected }) => {
    const { fixture, list } = render({
      pageSize, desktopColumns: Number.NaN, pagination: { mode: 'arrows', step }
    });
    list.replaceVisibleItems(rows);
    fixture.detectChanges();
    fixture.nativeElement.querySelector('[data-guide-field="pagination-next"]').click();
    expect(list.cursorItem()).toBe(rows[expected]);
    fixture.detectChanges();
    fixture.nativeElement.querySelector('[data-guide-field="pagination-prev"]').click();
    expect(list.cursorItem()).toBe(rows[0]);
  });

  it('continues a cursorless single-row page when a numeric page-size setting failed to parse', async () => {
    const { list, state } = render({ pageSize: Number.NaN });
    list.loadPage = () => of({ items: [rows[0]], total: 3 });
    expect(await list.preloadNextListPage({ force: true })).toBe(true);
    expect(state.mock.lastCall?.[0]).toMatchObject({ items: [rows[0]], total: 3, hasMore: true });
  });

  it('passes the current query to a standalone group-marker check after a live sort change', () => {
    const showGroupMarker = vi.fn(({ query }: { query: ListQuery }) => query.sort === 'label');
    const { list, state } = render({ groupBy: row => row.label, showGroupMarker, showStickyHeader: false });
    list.replaceVisibleItems(rows);
    const second = state.mock.lastCall![0].groups[1];
    list.query = { sort: 'label' };
    expect(list['shouldShowGroupMarker'](second, 1)).toBe(true);
    expect(showGroupMarker).toHaveBeenLastCalledWith(expect.objectContaining({
      group: second, groupIndex: 1, totalGroups: 4, query: expect.objectContaining({ sort: 'label' })
    }));
  });

  it('provides configured track keys to a calendar adapter and leaves no list snap delay behind', () => {
    const { fixture, list } = render({ defaultView: 'week', snapMode: 'mandatory',
      calendar: { initialAnchor: new Date(2026, 9, 12), anchorRadius: 0, resolveDateRange: () => null },
      trackBy: (index, row) => row.id + '-' + index });
    const calendar = fixture.debugElement.query(By.css('app-smart-list-page-card'));
    const { trackByItem } = calendar.componentInstance.model;
    expect(trackByItem(1, rows[1])).toBe('b-1');
    expect(list.patchVisibleItemsByKey(['b-1'], { label: 'unused' })).toBe(false);
    list.config = { ...list.config, snapMode: 'none' };
    expect(list['resolvedSnapMode']()).toBe('none');
    list.config = { ...list.config, snapMode: 'mandatory' };
    expect(list['resolvedSnapMode']()).toBe('mandatory');
  });

  it('keeps touch state balanced before the first render and accepts cancellation after mounting', () => {
    const fixture = TestBed.createComponent(SmartListComponent<Row>);
    const list = fixture.componentInstance;
    list.config = { snapMode: 'mandatory' };
    expect(list.scrollElement()).toBeNull();
    list['onSurfaceTouchStart']();
    expect(list['isTouchingSurface']).toBe(true);
    list['onSurfaceTouchEnd']();
    expect(list['isTouchingSurface']).toBe(false);
    fixture.detectChanges();
    const surface = list.scrollElement()!;
    surface.dispatchEvent(new Event('touchcancel'));
    fixture.detectChanges();
    expect(surface.classList.contains('smart-list--snap-mandatory')).toBe(true);
    expect(surface.style.scrollSnapType).toBe('');
  });

  it('leaves a detached wheel event unconsumed on a horizontal list', () => {
    const { fixture, list } = render({ orientation: 'horizontal' });
    const event = new WheelEvent('wheel', { deltaX: 120, cancelable: true });
    fixture.debugElement.query(By.css('.smart-list--horizontal')).triggerEventHandler('wheel', event);
    expect(event.defaultPrevented).toBe(false);
    expect(list.scrollElement()!.scrollLeft).toBe(0);
  });

  it('keeps distinct anchors for pending rows before a key has been registered in the visible window', () => {
    const { fixture, list } = render({ trackBy: (_index, row) => row.id });
    const first = { id: '', label: 'Saving' };
    const second = { id: '', label: 'Saving' };
    const pending = list['itemAnchorKey'](first, 0);
    expect(pending).toBeTruthy();
    expect(list['itemAnchorKey'](first, 0)).toBe(pending);
    expect(list['itemAnchorKey'](second, 0)).not.toBe(pending);
    list.replaceVisibleItems([first, second]);
    fixture.detectChanges();
    const anchors = list.scrollElement()!.querySelectorAll<HTMLElement>('[data-smart-list-anchor]');
    expect(anchors).toHaveLength(2);
    expect(anchors[0].dataset['smartListAnchor']).toBe(pending);
    expect(anchors[1].dataset['smartListAnchor']).not.toBe(pending);
  });

  it('retains the original row actions if the live menu lookup has not loaded this record', () => {
    const loaded: Record<string, { id: string; label: string }[]> = { a: [{ id: 'edit', label: 'Edit loaded record' }] };
    const { fixture, list } = render({ menuItems: ({ itemId }) => loaded[itemId!] });
    list.replaceVisibleItems(rows);
    fixture.detectChanges();
    const selected = vi.fn();
    list.menuItemSelect.subscribe(selected);
    const triggerElement = fixture.nativeElement.querySelector('[data-id="b"]');
    triggerElement.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }));
    fixture.detectChanges();
    const buttons = Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('button'));
    const copy = buttons.find(button => button.textContent?.includes('Copy pending record'));
    expect(copy).toBeDefined();
    copy!.click();
    expect(selected).toHaveBeenCalledWith(expect.objectContaining({
      id: 'copy', context: expect.objectContaining({ itemId: 'b' })
    }));
  });
});
