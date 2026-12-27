import type { HeaderCardModel } from '../../../../../../../common/src/lib/components/smart-list/card/header-card/header-card.types';
export type * from '../../../../../../../common/src/lib/components/smart-list/card/header-card/header-card.types';
import { I18nPipe } from '@fssrepository/myscoutee-components/foundation';
import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output, ChangeDetectionStrategy } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { IndicatorComponent, type IndicatorState } from '@fssrepository/myscoutee-components/core';

@Component({
  selector: 'app-header-card',
  standalone: true,
  imports: [CommonModule, MatIconModule, IndicatorComponent, I18nPipe],
  templateUrl: './header-card.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: '../../../../../../../common/src/lib/components/smart-list/card/header-card/app-header-card.scss'
})
export class HeaderCardComponent {
  @Input() editGuideField: string | null = null;
  @Input() model: HeaderCardModel | null = null;

  @Output() edit = new EventEmitter<Event>();

  protected onEdit(event: Event): void {
    event.stopPropagation();
    if (this.model?.editDisabled === true) {
      return;
    }
    this.edit.emit(event);
  }
}
