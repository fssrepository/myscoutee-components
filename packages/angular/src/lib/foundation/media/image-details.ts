import type { ImageDetailsAdapter, ImageUploadService } from '../../../../../common/src/lib/foundation/media/image-details.types';
export type * from '../../../../../common/src/lib/foundation/media/image-details.types';
import { InjectionToken } from '@angular/core';
import type { AppMenuItem } from '../../../../../common/src/lib/components/menu/menu.types';

import { normalizeImageDetails, type ImageDetails, type ImageDetailsConfig, type ImageDetailsMap } from '../../../../../common/src/lib/foundation/media/image-metadata';
export * from '../../../../../common/src/lib/foundation/media/image-metadata';
export const UI_IMAGE_DETAILS = new InjectionToken<ImageDetailsAdapter>('UI_IMAGE_DETAILS', {
  providedIn: 'root', factory: () => ({ normalize: normalizeImageDetails, valid: () => true, showLocation: () => true, field: () => null })
});
export const UI_IMAGE_UPLOAD = new InjectionToken<ImageUploadService>('UI_IMAGE_UPLOAD');
