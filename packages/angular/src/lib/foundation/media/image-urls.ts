import type { UiImageUrls } from '../../../../../common/src/lib/foundation/media/image-urls.types';
export type * from '../../../../../common/src/lib/foundation/media/image-urls.types';
import { InjectionToken } from '@angular/core';

/** URL conventions and branding belong to the consumer, not the renderer. */
export const UI_IMAGE_URLS = new InjectionToken<UiImageUrls>('UI image URLs', {
  providedIn: 'root',
  factory: () => ({
    resolveSourceUrl: url => url,
    variantUrl: url => `${url ?? ''}`.trim(),
    cardFallbackUrl: ''
  })
});
