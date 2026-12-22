import { inject as injectImageUrls } from '@angular/core';
import { UI_IMAGE_URLS } from '../../../../foundation/media/image-urls';
import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, Input, OnChanges } from '@angular/core';

import { I18nPipe } from '@fssrepository/myscoutee-components/foundation';
import { LazyBgImageDirective } from '../../../../directives/lazy-bg-image.directive';
import { IndicatorComponent } from '../../../indicator/index';

export type WarpImageCardTone = 'blue' | 'purple' | 'pink' | 'orange';

export interface WarpImageCardData {
  readonly id: string;
  readonly imageUrl?: string;
  readonly index: string;
  readonly titleKey: string;
  readonly title: string;
  readonly messageKey: string;
  readonly message: string;
  readonly tone?: WarpImageCardTone | null;
  readonly sliceX?: string | null;
  readonly sliceY?: string | null;
}

@Component({
  selector: 'app-warp-image-card',
  standalone: true,
  imports: [
    CommonModule,
    I18nPipe,
    LazyBgImageDirective,
    IndicatorComponent
  ],
  templateUrl: './warp-image-card.component.html',
  styleUrl: './warp-image-card.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class WarpImageCardComponent implements OnChanges {
  protected readonly fallbackImageUrl = injectImageUrls(UI_IMAGE_URLS).cardFallbackUrl;
  @Input() card: WarpImageCardData | null = null;
  @Input() headingLevel: 1 | 2 | 3 | 4 | 5 | 6 = 3;
  @Input() imagePriority: 'auto' | 'high' | 'low' = 'auto';

  protected toneClass = '';

  ngOnChanges(): void {
    const tone = this.card?.tone;
    const resolved = tone === 'purple' || tone === 'pink' || tone === 'orange' ? tone : 'blue';
    this.toneClass = `ui-warp-image-card--${resolved}`;
  }
}
