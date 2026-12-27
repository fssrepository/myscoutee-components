import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { UI_TRANSLATIONS } from '@fssrepository/myscoutee-components/foundation';
import { PaymentCardComponent } from './payment-card.component';

describe('Payment card presentation', () => {
  it('hides payment details and menus during registration then exposes the selected card with its renewal action', () => {
    TestBed.configureTestingModule({providers: [
      {provide: UI_TRANSLATIONS, useValue: {
        revision: signal(1), translate: (key: string) => key,
        translateParams: (_key: string, values: {last4: string}) => 'Ending ' + values.last4
      }}
    ]});
    const fixture = TestBed.createComponent(PaymentCardComponent);
    const root: HTMLElement = fixture.nativeElement;
    const menu = vi.fn(), select = vi.fn();
    fixture.componentInstance.cardSelect.subscribe(select);
    fixture.componentInstance.menuRequest.subscribe(menu);
    const card = {id: 'p', brand: 'Card', last4: '1234', expiryMonth: 7, expiryYear: 2028,
      paymentMenuActions: [{id: 'repair', label: 'Update', icon: 'refresh'}]};
    const render = (flags: object) => {
      fixture.componentRef.setInput('card', {...card, ...flags});
      fixture.detectChanges();
    };
    fixture.componentRef.setInput('selectable', true);
    render({loading: true, disabled: true});
    const article = root.querySelector('article')!;
    expect(article.getAttribute('aria-label')).toBe('payment.registration.pending');
    expect(article.hasAttribute('tabindex')).toBe(false);
    render({loading: true, loadingLabel: 'Verifying', disabled: true});
    expect(root.querySelector('.payment-card__loader strong')?.textContent).toBe('Verifying');
    expect(root.querySelector('.payment-card__content, button')).toBeNull();
    render({requiresRetokenization: true, selected: true});
    expect(article.getAttribute('aria-pressed')).toBe('true');
    expect(article.getAttribute('aria-label')).toBe('Ending 1234. payment.card.reconnect.');
    expect(root.querySelector('.payment-card__selected')?.getAttribute('aria-label')).toBe('payment.card.selected');
    const trigger = root.querySelector<HTMLButtonElement>('button.payment-card__status--retokenize')!;
    expect(trigger.querySelector('mat-icon')?.textContent).toBe('published_with_changes');
    trigger.click();
    expect(menu).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({id: 'p', triggerElement: trigger, title: 'Ending 1234'}));
    expect(select).not.toHaveBeenCalled();
    render({expired: true, requiresRetokenization: true});
    expect(root.querySelector('button.payment-card__status--expired mat-icon')?.textContent).toBe('event_busy');
    expect(root.querySelector('.payment-card__status--retokenize')).toBeNull();
    render({updateNeeded: true});
    expect(root.querySelector('button')).toBeNull();
    expect(root.querySelector('span.payment-card__status--update-needed')?.textContent).toContain('payment.card.update.needed');
    expect(article.getAttribute('aria-label')).toBe('Ending 1234. payment.card.update.needed.');
  });

  it('keeps the visible and accessible brand synchronized on card and language changes', () => {
    const revision = signal(0);
    const translateParams = vi.fn((_key: string, params: { last4: string }) =>
      (revision() ? 'Végződés ' : 'Ending ') + params.last4);
    TestBed.configureTestingModule({ providers: [
      { provide: UI_TRANSLATIONS, useValue: { revision, translateParams, translate: (key: string) => key } }
    ] });
    const fixture = TestBed.createComponent(PaymentCardComponent);
    const card = { id: 'one', brand: 'Card', last4: '1234', expiryMonth: 3, expiryYear: 2028 };
    fixture.componentRef.setInput('card', card);
    fixture.detectChanges();
    const element = fixture.nativeElement.querySelector('article') as HTMLElement;
    expect(element.getAttribute('aria-label')).toBe('Ending 1234');
    expect(element.textContent).toContain('03/28');
    for (let i = 0; i < 10; i++) {
      fixture.componentRef.changeDetectorRef.markForCheck();
      fixture.detectChanges();
    }
    expect(translateParams).toHaveBeenCalledOnce();
    revision.set(1);
    fixture.detectChanges();
    expect(element.getAttribute('aria-label')).toBe('Végződés 1234');
    fixture.componentRef.setInput('card', { ...card, last4: '4321', expired: true });
    fixture.detectChanges();
    expect(element.textContent).toContain('Végződés 4321');
    expect(element.getAttribute('aria-label')).toContain('payment.card.expired');
    expect(translateParams).toHaveBeenCalledTimes(3);
  });
  it('supports keyboard selection and maps destructive, warning and ordinary menu actions', () => {
    const fixture = TestBed.createComponent(PaymentCardComponent);
    const card = { id: 'p', brand: 'Card', last4: '1234', expiryMonth: 3, expiryYear: 2028,
      paymentMenuActions: ['destructive', 'warning', 'normal'].map(tone => ({ id: tone, tone, label: tone, icon: 'edit' })) };
    const select = vi.fn(), menu = vi.fn();
    fixture.componentInstance.cardSelect.subscribe(select);
    fixture.componentInstance.menuRequest.subscribe(menu);
    fixture.componentRef.setInput('card', card);
    fixture.componentRef.setInput('selectable', true);
    fixture.detectChanges();
    const root = fixture.nativeElement.querySelector('article') as HTMLElement;
    const press = (key: string) => root.dispatchEvent(new KeyboardEvent('keydown', { key, cancelable: true }));
    expect(press('Tab')).toBe(true);
    expect(press('Enter')).toBe(false);
    expect(press(' ')).toBe(false);
    root.click();
    const trigger = root.querySelector('button')!;
    trigger.click();
    expect(select).toHaveBeenCalledTimes(3);
    expect(menu).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      triggerElement: trigger, id: 'p', items: ['danger', 'amber', 'blue'].map(palette => expect.objectContaining({ palette }))
    }));
    fixture.componentRef.setInput('card', { ...card, disabled: true, paymentMenuActions: [] });
    fixture.detectChanges();
    root.click();
    expect(press('Enter')).toBe(true);
    fixture.componentInstance['requestMenu'](trigger);
    expect(menu).toHaveBeenCalledOnce();
    fixture.componentRef.setInput('selectable', false);
    fixture.detectChanges();
    root.click();
    expect(press(' ')).toBe(true);
    expect(select).toHaveBeenCalledTimes(3);
  });
});
