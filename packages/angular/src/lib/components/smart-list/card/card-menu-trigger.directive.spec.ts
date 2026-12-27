import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AppMenuDispatcher, AppMenuOutletComponent, InfoCardComponent, PaymentCardComponent, SingleRowComponent, TextCardComponent } from '@fssrepository/myscoutee-components';

@Component({
  imports: [InfoCardComponent, PaymentCardComponent, SingleRowComponent, TextCardComponent, AppMenuOutletComponent],
  providers: [AppMenuDispatcher],
  template: `
    <section class="ui-popup__panel">
      @if (rowsVisible()) {
        @for (card of cards; track card.id) {
          <single-row [row]="card" (menuRequest)="menus.toggle($event, $event.triggerElement)" />
          <app-text-card [menu]="{ items: payment.paymentMenuActions, context: card.id }" />
        }
      } @else {
        @for (card of cards; track card.id) {
          <app-info-card [card]="card" (menuRequest)="menus.toggle($event, $event.triggerElement)" />
        }
        <app-payment-card [card]="payment" [selectable]="true" (cardSelect)="selected = true"
          (menuRequest)="menus.toggle($event, $event.triggerElement)" />
      }
      <app-menu-outlet (itemSelect)="action = $event.id; context = $event.context" />
    </section>
  `
})
class CardMenuHost {
  readonly cards = ['one', 'two'].map(id => ({ id, title: id, menuActions: ['edit', 'delete'] }));
  readonly payment = {
    id: 'payment', provider: 'stripe' as const, artworkUrl: '', brand: 'Card', last4: '1234', expiryMonth: 12, expiryYear: 2034, cardholderName: 'Example',
    paymentMenuActions: [{ id: 'delete', label: 'Delete', icon: 'delete' }]
  };
  readonly rowsVisible = signal(false);
  context: unknown;
  selected = false;
  action = '';
  constructor(readonly menus: AppMenuDispatcher) {}
}

describe('card menu outlet', () => {
  function resize(width: number) {
    vi.stubGlobal('innerWidth', width);
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: width <= Number(query.match(/max-width:\s*([\d.]+)px/)?.[1] ?? 0)
    }));
    window.dispatchEvent(new Event('resize'));
  }

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  function renderRows() {
    resize(820);
    const fixture = TestBed.createComponent(CardMenuHost);
    const host = fixture.componentInstance;
    host.rowsVisible.set(true);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const rows = root.querySelectorAll<HTMLButtonElement>('single-row button[aria-haspopup]');
    const text = root.querySelectorAll<HTMLButtonElement>('app-text-card button[aria-haspopup]');
    return { fixture, host, root, rows, text };
  }

  it('shares the panel across rows and edits the last selected row', () => {
    const { fixture, host, root, rows: [first, second] } = renderRows();
    expect(first.classList.contains('motion-static')).toBe(true);
    first.click();
    fixture.detectChanges();
    second.click();
    fixture.detectChanges();
    expect(root.querySelectorAll('.app-menu__panel')).toHaveLength(1);
    root.querySelector<HTMLButtonElement>('app-menu-outlet [data-guide-item="edit"]')!.click();
    fixture.detectChanges();
    expect(host.context).toMatchObject({ card: { id: 'two' } });
    expect(host.menus.activeMenu()).toBeNull();
  });

  it('dismisses the menu when the active row is replaced by another card type', () => {
    const { fixture, host, rows, root } = renderRows();
    rows[0].click();
    fixture.detectChanges();
    expect(host.menus.activeMenu()?.triggerElement).toBe(rows[0]);
    host.rowsVisible.set(false);
    fixture.detectChanges();
    expect(root.querySelector('single-row')).toBeNull();
    expect(host.menus.activeMenu()).toBeNull();
    expect(root.querySelector('.app-menu__panel')).toBeNull();
  });

  it('switches from a row to a text card and releases the menu with its owner', () => {
    const { fixture, host, root, rows, text } = renderRows();
    rows[1].click();
    fixture.detectChanges();
    text[0].click();
    fixture.detectChanges();
    root.querySelector<HTMLButtonElement>('app-menu-outlet [data-guide-item="delete"]')!.click();
    fixture.detectChanges();
    expect(host.context).toBe('one');
    text[1].click();
    fixture.detectChanges();
    expect(root.querySelectorAll('.app-menu__panel')).toHaveLength(1);
    host.rowsVisible.set(false);
    fixture.detectChanges();
    expect(root.querySelector('app-text-card')).toBeNull();
    expect(host.menus.activeMenu()).toBeNull();
    expect(root.querySelector('.app-menu__panel')).toBeNull();
  });

  it('keeps one panel through 760/761px, switches the owner and selects once', () => {
    resize(760);
    const fixture = TestBed.createComponent(CardMenuHost);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const [one, two] = root.querySelectorAll<HTMLButtonElement>('app-info-card button[aria-haspopup="menu"]');
    one.click();
    fixture.detectChanges();
    expect(root.querySelector('app-menu-outlet .app-menu-host--layout-mobile')).not.toBeNull();
    resize(761);
    fixture.detectChanges();
    expect(root.querySelectorAll('app-menu-outlet .app-menu__panel')).toHaveLength(1);
    expect(root.querySelector('app-menu-outlet .app-menu-host--layout-mobile')).toBeNull();
    two.click();
    fixture.detectChanges();
    expect(one.getAttribute('aria-expanded')).toBe('false');
    expect(two.getAttribute('aria-expanded')).toBe('true');
    expect(root.querySelectorAll('.app-menu__panel')).toHaveLength(1);
    const action = root.querySelector<HTMLButtonElement>('app-menu-outlet [data-guide-item="edit"]')!;
    action.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    fixture.detectChanges();
    action.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.action).toBe('edit');
    expect(two.getAttribute('aria-expanded')).toBe('false');
  });

  it('anchors payment actions to the live button and keeps long menus inside a narrow popup', () => {
    resize(1200);
    const fixture = TestBed.createComponent(CardMenuHost);
    fixture.componentInstance.payment.paymentMenuActions[0].label = 'Payment method '.repeat(6);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const button = root.querySelector<HTMLButtonElement>('.payment-card__menu')!;
    const outlet = root.querySelector<HTMLElement>('app-menu-outlet')!;
    const popup = root.querySelector<HTMLElement>('.ui-popup__panel')!;
    const bounds = vi.spyOn(popup, 'getBoundingClientRect').mockReturnValue(new DOMRect(100, 40, 380, 420));
    const measure = vi.spyOn(button, 'getBoundingClientRect').mockReturnValue(new DOMRect(130, 180, 34, 34));
    button.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.selected).toBe(false);
    expect(fixture.componentInstance.menus.activeMenu()?.triggerElement).toBe(button);
    expect(outlet.style.top).toBe('218px');
    expect(outlet.style.left).toBe('472px');
    expect(outlet.style.getPropertyValue('--app-menu-panel-available-width')).toBe('364px');
    expect(bounds).toHaveBeenCalledOnce();
    bounds.mockClear();
    measure.mockReturnValue(new DOMRect(130, 130, 34, 34));
    popup.dispatchEvent(new Event('scroll'));
    fixture.detectChanges();
    expect(outlet.style.top).toBe('168px');
    expect(bounds).toHaveBeenCalledOnce();
    button.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.menus.activeMenu()).toBeNull();
  });
});
