import type { IndicatorState } from '../../../indicator/indicator.types';

export interface HeaderCardModel {
  title?: string | null;
  meta?: string | null;
  metaIcon?: string | null;
  imageUrl?: string | null;
  initials?: string | null;
  gender?: string | null;
  statusClass?: string | null;
  badgeLabel?: string | null;
  badgeStyle?: Record<string, string> | null;
  editAriaLabel?: string | null;
  showEdit?: boolean | null;
  editDisabled?: boolean | null;
  showRing?: boolean | null;
  ringState?: IndicatorState | null;
  ringTitle?: string | null;
  admin?: boolean | null;
}
