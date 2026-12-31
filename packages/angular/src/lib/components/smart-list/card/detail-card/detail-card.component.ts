import type { DetailCardData } from '../../../../../../../common/src/lib/components/smart-list/card/detail-card/detail-card.types';
export type * from '../../../../../../../common/src/lib/components/smart-list/card/detail-card/detail-card.types';
import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { LazyBgImageDirective } from '../../../../directives/lazy-bg-image.directive';
import { IndicatorComponent } from '../../../indicator/index';

@Component({
  selector: 'app-detail-card',
  standalone: true,
  imports: [LazyBgImageDirective, IndicatorComponent],
  templateUrl: './detail-card.component.html',
  styleUrl: '../../../../../../../common/src/lib/components/smart-list/card/detail-card/app-detail-card.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class DetailCardComponent {
  @Input({ required: true }) card!: DetailCardData;
  @Input() imagePosition: 'start' | 'end' = 'start';
}
