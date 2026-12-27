import type { TextCardTone } from '../../../smart-list/card/text-card/text-card.types';
import type { AppMenuItem } from '../../../menu/menu.types';

export interface TextCardsItem {
  id: string;
  title: string;
  subtitle?: string;
  detail?: string;
  icon?: string;
  tone?: TextCardTone;
  price?: string;
  menuItems: readonly AppMenuItem[];
}

export interface TextCardsConfig {
  items: readonly TextCardsItem[];
  columns?: number;
}
