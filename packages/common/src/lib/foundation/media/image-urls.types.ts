export interface UiImageUrls {
  resolveSourceUrl(url: string): string;
  variantUrl(url: string | null | undefined, variant: 'small' | 'medium' | 'large'): string;
  cardFallbackUrl: string;
}
