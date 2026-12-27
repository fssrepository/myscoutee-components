import type { AppMenuItem } from '../../components/menu/menu.types';
import type { ImageDetails, ImageDetailsConfig, ImageDetailsMap } from './image-metadata';

export interface ImageDetailsField {
  label: string;
  required?: boolean;
  guideFieldId?: string;
  items: readonly AppMenuItem[];
  description?: string;
  descriptionLabel?: string;
  select?: () => Promise<ImageDetails | null>;
}

export interface ImageDetailsAdapter {
  normalize: (details: ImageDetailsMap | null | undefined, urls: readonly string[]) => ImageDetailsMap;
  valid: (details: ImageDetails | undefined, config: ImageDetailsConfig) => boolean;
  showLocation: (config: ImageDetailsConfig, readOnly: boolean) => boolean;
  field: (details: ImageDetails, config: ImageDetailsConfig, readOnly: boolean) => ImageDetailsField | null;
}

export interface ImageUploadService {
  uploadImage(ownerId: string, entityId: string, file: File): Promise<{uploaded: boolean; imageUrl?: string | null}>;
}
