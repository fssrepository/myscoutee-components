import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output, computed, inject, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

import { LazyBgImageDirective } from '@fssrepository/myscoutee-components/core';
import { UI_TRANSLATIONS } from '@fssrepository/myscoutee-components/foundation';
import { I18nPipe } from '@fssrepository/myscoutee-components/foundation';
import { IndicatorComponent } from '@fssrepository/myscoutee-components/core';
import { CardMenuTriggerDirective, type PaymentCardData, type SmartListItemMenuRequest } from '@fssrepository/myscoutee-components/core';

@Component({
  selector: 'app-payment-card',
  standalone: true,
  imports: [CommonModule, MatIconModule, LazyBgImageDirective, IndicatorComponent, I18nPipe, CardMenuTriggerDirective],
  templateUrl: './payment-card.component.html',
  styleUrl: '../../../../../../../common/src/lib/components/smart-list/card/payment-card/app-payment-card.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class PaymentCardComponent {
  private readonly i18n = inject(UI_TRANSLATIONS);
  private readonly cardRef = signal<PaymentCardData | null>(null);
  @Input({ required: true }) set card(value: PaymentCardData) {
    this.cardRef.set(value);
    this.menuGuideItems = value.paymentMenuActions?.map(action => action.id).join('\n') ?? '';
    this.maskedNumber = `••••  ••••  ••••  ${value.last4}`;
    this.expiry = `${String(value.expiryMonth).padStart(2, '0')}/${String(value.expiryYear).slice(-2)}`;
  }
  get card(): PaymentCardData { return this.cardRef()!; }
  @Input() selectable = false;

  @Output() readonly cardSelect = new EventEmitter<Event>();
  @Output() readonly menuRequest = new EventEmitter<SmartListItemMenuRequest>();

  protected menuGuideItems = '';
  protected maskedNumber = '';
  protected expiry = '';
  protected readonly labels = computed(() => {
    this.i18n.revision();
    const card = this.card;
    const brand = this.i18n.translateParams('payment.card.ending', { brand: card.brand, last4: card.last4 });
    const label = card.loading ? this.i18n.translate(card.loadingLabel || 'payment.registration.pending') : brand;
    const status = card.expired ? 'payment.card.expired'
      : card.requiresRetokenization ? 'payment.card.reconnect'
      : card.updateNeeded ? 'payment.card.update.needed' : null;
    return { brand, aria: status ? `${label}. ${this.i18n.translate(status)}.` : label };
  });

  protected onSelect(event: Event): void {
    if (!this.selectable || this.card.disabled) return;
    this.cardSelect.emit(event);
  }

  protected onKeydown(event: KeyboardEvent): void {
    if (!this.selectable || this.card.disabled || (event.key !== 'Enter' && event.key !== ' ')) return;
    event.preventDefault();
    this.cardSelect.emit(event);
  }

  protected requestMenu(triggerElement: HTMLElement): void {
    if (!this.card.paymentMenuActions?.length) return;
    this.menuRequest.emit({
      id: this.card.id,
      title: this.labels().brand,
      items: this.card.paymentMenuActions.map(action => ({
        id: action.id,
        label: action.label,
        icon: action.icon,
        palette: action.tone === 'destructive' ? 'danger' : action.tone === 'warning' ? 'amber' : 'blue'
      })),
      triggerElement,
      panelAlign: 'end'
    });
  }
}
