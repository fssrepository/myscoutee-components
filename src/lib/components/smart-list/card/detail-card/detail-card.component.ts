import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { LazyBgImageDirective } from '../../../../directives/lazy-bg-image.directive';

export interface DetailCardData {
  readonly title: string;
  readonly contentHtml: string;
  readonly imageUrl?: string | null;
  readonly imageAlt?: string;
}

@Component({
  selector: 'app-detail-card',
  standalone: true,
  imports: [LazyBgImageDirective],
  templateUrl: './detail-card.component.html',
  styleUrl: './detail-card.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class DetailCardComponent {
  @Input({ required: true }) card!: DetailCardData;
  @Input() imagePosition: 'start' | 'end' = 'start';
}
