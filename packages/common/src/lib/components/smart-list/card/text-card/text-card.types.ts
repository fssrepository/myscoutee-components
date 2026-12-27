import type { SingleRowBadge } from '../card.types';

export type TextCardTone =
  | 'neutral'
  | 'draft'
  | 'stage'
  | 'subevent-light'
  | 'subevent-strong'
  | 'slot'
  | 'blue'
  | 'cyan'
  | 'teal'
  | 'green'
  | 'violet'
  | 'pink'
  | 'orange'
  | 'amber'
  | 'gold'
  | 'danger'
  | 'muted';

export type TextCardStatusTone =
  | 'default'
  | 'stage'
  | 'public'
  | 'blocked'
  | 'success'
  | 'warning'
  | 'danger'
  | 'muted';

export type TextCardBadgeTone =
  | 'default'
  | 'price'
  | 'muted'
  | 'success'
  | 'warning'
  | 'danger';

export interface TextCardBadge<TTone = TextCardBadgeTone> extends Pick<SingleRowBadge, 'label' | 'icon' | 'ariaLabel'> {
  tone?: TTone;
  guideField?: string;
}

export interface TextCardSelection {
  selected: boolean;
  readOnly?: boolean;
  disabled?: boolean;
  ariaLabel?: string;
}
