import { Component, computed, input, linkedSignal, ChangeDetectionStrategy } from '@angular/core';
import { AppMenuComponent, type AppMenuItem } from '../menu/index';
import { I18nPipe } from '@fssrepository/myscoutee-components/foundation';

@Component({
  selector: 'app-copy-link', standalone: true, imports: [AppMenuComponent, I18nPipe],
  template: `
    <input readonly [value]="value()" [attr.aria-label]="label() | i18n" />
    <app-menu kind="inline" layout="row" [model]="{actionSizing: 'content'}"
      [items]="actions()" (itemSelect)="copy()"></app-menu>
    @if (status() === 'failed') { <span role="alert">{{ 'invite.external.copy.failed' | i18n }}</span> }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [`
    :host { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center;
      gap: .42rem; margin-top: .28rem; }
    input { min-width: 0; width: 100%; box-sizing: border-box; padding: .42rem .5rem;
      border: 1px solid #c3d2e5; border-radius: 8px; background: #f5f8fc; color: #315d91;
      font-size: .7rem; overflow-wrap: anywhere; user-select: all; }
    [role=alert] { grid-column: 1 / -1; }
  `]
})
export class CopyLinkComponent {
  readonly value = input.required<string>();
  readonly label = input('affiliate.personal.link');
  readonly copyLabel = input('affiliate.copy');
  readonly disabled = input(false);
  private readonly copyValue = computed(() => this.disabled() ? '' : this.value());
  protected readonly status = linkedSignal<string, 'ready' | 'copied' | 'failed'>({
    source: this.copyValue,
    computation: () => 'ready'
  });
  protected readonly actions = computed<AppMenuItem[]>(() => [{
    id: 'copy', kind: 'action', hideLabel: true, layout: 'icon', ariaLabel: this.copyLabel(),
    icon: this.status() === 'copied' ? 'done' : 'content_copy',
    palette: this.status() === 'copied' ? 'green' : 'blue',
    disabled: !this.copyValue()
  }]);

  protected async copy(): Promise<void> {
    const value = this.copyValue();
    if (!value) return;
    this.status.set('ready');
    try {
      await navigator.clipboard.writeText(value);
      if (value === this.copyValue()) this.status.set('copied');
    } catch {
      if (value === this.copyValue()) this.status.set('failed');
    }
  }
}
