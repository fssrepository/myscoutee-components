import type { AppMenuPanelMode } from '../../../menu/menu.types';

export interface LinkInputConfig {
  label?: string | null;
  placeholder?: string | null;
  required?: boolean | null;
  maxLength?: number | null;
  panelMode?: AppMenuPanelMode | null;
  availableUrls?: readonly (string | LinkInputAvailableUrl)[] | null;
  availableUrlsAriaLabel?: string | null;
  pasteAriaLabel?: string | null;
  openAriaLabel?: string | null;
  deleteAriaLabel?: string | null;
}

export interface LinkInputAvailableUrl {
  url: string;
  label?: string | null;
  description?: string | null;
  disabled?: boolean | null;
}
