import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { UI_TRANSLATIONS } from '@fssrepository/myscoutee-components/foundation';
import { PaymentCardComponent } from './payment-card.component';

describe('Payment card presentation', () => {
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
});
