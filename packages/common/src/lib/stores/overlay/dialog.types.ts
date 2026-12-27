import type { AppMenuPalette } from '../../components/menu/menu.types';

export type DialogTone = 'accent' | 'danger' | 'neutral' | 'warning';

export interface DialogOptions {
  cancelLabel?: string | null;
  confirmLabel?: string;
  busyConfirmLabel?: string;
  confirmTone?: DialogTone;
  confirmPalette?: AppMenuPalette | null;
  allowBackdropClose?: boolean;
  allowEscapeClose?: boolean;
  showActions?: boolean;
  showClose?: boolean;
}

export interface DialogConfig extends DialogOptions {
  title: string;
  message?: string | null;
  warningMessage?: string | null;
  failureMessage?: string | null;
  input?: { label: string; maxLength: number; value?: string } | null;
  onConfirm?: ((input: string) => void | Promise<void>) | null;
  onCancel?: (() => void | Promise<void>) | null;
}

export interface DialogState extends Required<DialogOptions> {
  closeLabel: string;
  id: number;
  title: string;
  message: string;
  warningMessage: string;
  busy: boolean;
  errorMessage: string;
  failureMessage: string;
  input: { label: string; maxLength: number; value: string } | null;
  onConfirm: ((input: string) => void | Promise<void>) | null;
  onCancel: (() => void | Promise<void>) | null;
}
