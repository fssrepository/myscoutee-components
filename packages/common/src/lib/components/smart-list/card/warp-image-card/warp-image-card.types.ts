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
