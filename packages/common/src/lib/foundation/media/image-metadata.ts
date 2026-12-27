export type ImageCarouselPresentation = 'slots' | 'compact' | 'cover' | 'editor' | 'slideshow';
export interface ImageDetails { location: string; caption: string; [key: string]: unknown; }
export interface ImageDetailsConfig { [key: string]: unknown; }
export type ImageDetailsMap = Record<string, ImageDetails>;
export const IMAGE_CAPTION_MAX_LENGTH = 40;

/** Preserve caller-owned metadata while normalizing the common fields. */
export function normalizeImageDetails<T extends ImageDetails>(details: Record<string, T> | null | undefined, urls: readonly string[]): Record<string, T> {
  return Object.fromEntries(urls.filter(url => details?.[url]).map(url => {
    const value = details![url];
    const caption = `${value.caption ?? ''}`.replace(/\s+/g, ' ').trim();
    const location = `${value.location ?? ''}`.trim();
    if (caption.length > IMAGE_CAPTION_MAX_LENGTH || location.length > 240) throw new Error('Image details exceed the allowed length.');
    return [url, { ...value, location, caption }];
  }));
}
