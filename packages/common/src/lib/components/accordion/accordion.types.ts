import type { AppMenuDispatchConfig, AppMenuPalette } from '../menu/menu.types';

/** The surrounding list or menu outlet handles the selection. */
export interface UiAccordionActionMenu<TContext = unknown>
  extends Pick<AppMenuDispatchConfig<string, TContext>, 'items' | 'model' | 'trigger'> {
  guideControlId?: string;
}

export interface UiAccordionBadge {
  id?: string;
  label: string | number;
  icon?: string | null;
  palette?: AppMenuPalette | null;
  ariaLabel?: string | null;
  title?: string | null;
}

export type UiAccordionLabelSize = 'default' | 'large';

export interface UiAccordionItem<TId extends string = string, TContext = unknown, TMenuContext = unknown> {
  id: TId;
  title: string;
  subtitle?: string | null;
  icon?: string | null;
  badges?: readonly UiAccordionBadge[] | null;
  palette?: AppMenuPalette;
  disabled?: boolean;
  guideFieldId?: string;
  guideActivateOnStep?: boolean;
  open?: boolean;
  selectable?: boolean;
  selected?: boolean;
  selectionAriaLabel?: string | null;
  actionMenu?: UiAccordionActionMenu<TMenuContext> | null;
  context?: TContext;
}

export interface UiAccordionModel<TId extends string = string, TContext = unknown, TMenuContext = unknown> {
  items: readonly UiAccordionItem<TId, TContext, TMenuContext>[];
  labelSize?: UiAccordionLabelSize | null;
  emptyTitle?: string | null;
  emptyDescription?: string | null;
}

export interface UiAccordionToggleEvent<TId extends string = string, TContext = unknown, TMenuContext = unknown> {
  id: TId;
  item: UiAccordionItem<TId, TContext, TMenuContext>;
  open: boolean;
  sourceEvent: Event;
}

export interface UiAccordionSelectionToggleEvent<TId extends string = string, TContext = unknown, TMenuContext = unknown> {
  id: TId;
  item: UiAccordionItem<TId, TContext, TMenuContext>;
  selected: boolean;
  sourceEvent: Event;
}
