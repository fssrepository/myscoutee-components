import { Component, ViewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { GUIDE_CONTEXT, SmartListComponent, type SmartListConfig, UI_TRANSLATIONS } from '../../../public-api';

interface Row { id: string; label: string }

@Component({
  imports: [SmartListComponent],
  template: `
    <ng-template #row let-item let-select="selectItem" let-mode="presentation" let-source="sourceItem">
      <button [attr.data-mode]="mode" [attr.data-id]="item.id" [attr.data-source]="source.label"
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
});
