import type { ImageDetailsConfig, ImageDetailsMap } from '../../foundation/media/image-metadata';

export interface ImageGalleryRequest {
  images: readonly string[];
  imageDetails?: ImageDetailsMap;
  detailsConfig?: ImageDetailsConfig;
  onDetailsChange?: (details: ImageDetailsMap) => void;
  slotCount: number;
  readOnly: boolean;
  presentation?: 'editor' | 'slideshow';
  title: string;
  uploadOwnerId: string;
  uploadEntityId: string;
  onSave?: (images: string[], details: ImageDetailsMap) => Promise<void>;
  onChange?: (images: string[]) => void;
}
