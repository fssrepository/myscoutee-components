import { UI_TRANSLATIONS } from '@fssrepository/myscoutee-components/foundation';
import { ChangeDetectionStrategy, Component, EventEmitter, Input, OnChanges, Output, inject } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

import type { PromptAction, PromptActionEvent, PromptModel } from '../../../../../common/src/lib/components/prompt/prompt.types';

@Component({
  selector: 'app-prompt',
  standalone: true,
  imports: [MatIconModule],
  templateUrl: './prompt.component.html',
  styleUrl: '../../../../../common/src/lib/components/prompt/app-prompt.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class PromptComponent implements OnChanges {
  private readonly i18n = inject(UI_TRANSLATIONS);

  @Input() model: PromptModel | null = null;

  protected iconAriaLabel: string | null = null;

  protected content: PromptModel | null = null;
  protected busy = false;
  protected ariaLabel = 'Prompt';
  protected actionLabel = '';
  protected actionAriaLabel = '';
  protected actionDisabled = false;

  ngOnChanges(): void {
    const model = this.model;
    const icon = model?.icon;
    const action = model?.action;
    this.content = model && (model.title?.trim() || model.description?.trim() || icon || action) ? model : null;
    this.iconAriaLabel = icon?.kind === 'material' ? icon.ariaLabel?.trim() || null : null;
    this.busy = model?.busy === true;
    this.ariaLabel = model?.ariaLabel?.trim() || model?.title?.trim() || action?.ariaLabel?.trim()
      || action?.label.trim() || 'Prompt';
    this.actionLabel = this.busy && action?.busyLabel?.trim() ? action.busyLabel : action?.label ?? '';
    this.actionAriaLabel = action?.ariaLabel?.trim() || this.actionLabel;
    this.actionDisabled = this.busy || action?.disabled === true;
  }

  @Output() readonly action = new EventEmitter<PromptActionEvent>();
  @Output() readonly dismiss = new EventEmitter<Event>();

  protected get closeAriaLabel(): string {
    return this.model?.closeAriaLabel?.trim() || this.i18n.translate('dismiss');
  }

  protected emitAction(action: PromptAction, event: Event): void {
    if (this.actionDisabled) {
      return;
    }
    this.action.emit({ action, sourceEvent: event });
  }

  protected emitDismiss(event: Event): void {
    if (this.busy) {
      return;
    }
    this.dismiss.emit(event);
  }
}
