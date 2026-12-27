import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { firstValueFrom } from 'rxjs';
import { GUIDE_CONTEXT, SmartListComponent, UI_TRANSLATIONS } from '@fssrepository/myscoutee-components';
import { TextCardsInputComponent } from './text-cards-input.component';

describe('Angular text card input', () => {
  const items = Array.from({ length: 23 }, (_, index) => ({
    id: 'item-' + index, title: 'Option ' + index, price: index === 1 ? '12 EUR' : '',
    menuItems: [{ id: 'choose', label: 'Choose', context: { index } }]
  }));

  function render() {
    TestBed.configureTestingModule({ providers: [
      { provide: GUIDE_CONTEXT, useValue: { popupOpen: () => false } },
      { provide: UI_TRANSLATIONS, useValue: { revision: () => 0, translate: (key: string) => key } }
    ] });
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
    const fixture = TestBed.createComponent(TextCardsInputComponent);
    fixture.componentRef.setInput('config', { items });
    fixture.detectChanges();
    const list: SmartListComponent<{ id: string }> = fixture.debugElement.query(By.directive(SmartListComponent)).componentInstance;
    return { fixture, list };
  }

  afterEach(() => { TestBed.resetTestingModule(); vi.unstubAllGlobals(); });

  it('paginates without repeating cards and preserves prices and menu identity', async () => {
    const { list } = render();
    const first = await firstValueFrom(list.loadPage!({ page: 0, pageSize: 20 }));
    expect(first).toMatchObject({ total: 23, nextCursor: '20' });
    expect(first.items).toHaveLength(20);
    expect(first.items[0]).toMatchObject({ badge: null, menu: { id: 'text-card-item-0' } });
    expect(first.items[1]).toMatchObject({ badge: { label: '12 EUR', tone: 'price' } });
    const last = await firstValueFrom(list.loadPage!({ page: 1, pageSize: 20, cursor: first.nextCursor }));
    expect(last.items.map(row => row.id)).toEqual(['item-20','item-21','item-22']);
    expect(last.nextCursor).toBeNull();
  });

  it('refreshes cards and forwards the selected child event intact', async () => {
    const { fixture, list } = render();
    expect(list.config.desktopColumns).toBe(3);
    fixture.componentRef.setInput('config', { columns: 2, items: items.slice(3, 5) });
    fixture.detectChanges();
    expect(list.config.desktopColumns).toBe(2);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(list.itemsSnapshot().map(item => item.id)).toEqual(['item-3','item-4']);
    });
    const onSelect = vi.fn();
    fixture.componentInstance.menuSelect.subscribe(onSelect);
    const item = items[3].menuItems[0];
    const event = { id: item.id, item, context: item.context, sourceEvent: new Event('click') };
    list.menuItemSelect.emit(event);
    expect(onSelect).toHaveBeenCalledExactlyOnceWith(event);
  });
});
