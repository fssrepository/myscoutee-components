import type { DialogOptions, DialogConfig, DialogState } from '../../../../../common/src/lib/stores/overlay/dialog.types';
export type * from '../../../../../common/src/lib/stores/overlay/dialog.types';
import { Inject, Injectable, InjectionToken, computed, signal } from '@angular/core';

import type { AppMenuPalette } from '../../components/menu/index';

export function resolveDialogOptions(config: DialogOptions) {
  return {
    confirmTone: config.confirmTone ?? 'accent',
    confirmPalette: config.confirmPalette ?? null,
    allowBackdropClose: config.allowBackdropClose !== false,
    allowEscapeClose: config.allowEscapeClose !== false,
    showActions: config.showActions !== false,
    showClose: config.showClose === true
  };
}

export const DIALOG_TEXT = new InjectionToken<(value: string) => string>('Dialog text', {
  providedIn: 'root', factory: () => value => value
});

const DEFAULT_NOTICE_OPTIONS = { title: 'Notice' } as const;

@Injectable({
  providedIn: 'root'
})
export class DialogStore {
  private readonly stateRef = signal<DialogState | null>(null);
  private nextId = 0;

  constructor(@Inject(DIALOG_TEXT) private readonly text: (value: string) => string = value => value) {}

  readonly labels = computed(() => ({ close: this.text('close'), cancel: this.text('cancel'),
    confirmation: this.text('Confirmation'), ok: this.text('OK') }));
  readonly dialog = computed(() => {
    const state = this.stateRef();
    if (!state) return null;
    return { ...state, closeLabel: this.text('close'), title: this.text(state.title),
      message: this.text(state.message), warningMessage: this.text(state.warningMessage),
      cancelLabel: state.cancelLabel === null ? null : this.text(state.cancelLabel),
      confirmLabel: this.text(state.confirmLabel), busyConfirmLabel: this.text(state.busyConfirmLabel),
      errorMessage: this.text(state.errorMessage),
      input: state.input ? { ...state.input, label: this.text(state.input.label) } : null };
  });

  open(config: DialogConfig): void {
    this.stateRef.set({
      id: ++this.nextId,
      closeLabel: 'close',
      title: config.title.trim() || 'Confirmation',
      message: config.message?.trim() ?? '',
      warningMessage: config.warningMessage?.trim() ?? '',
      cancelLabel: config.cancelLabel === undefined ? 'cancel' : config.cancelLabel,
      confirmLabel: config.confirmLabel?.trim() || 'OK',
      busyConfirmLabel: config.busyConfirmLabel?.trim() || 'working',
      ...resolveDialogOptions(config),
      busy: false,
      errorMessage: '',
      failureMessage: config.failureMessage?.trim() || 'Unable to complete this action.',
      input: config.input ? { ...config.input, value: (config.input.value ?? '').slice(0, config.input.maxLength) } : null,
      onConfirm: config.onConfirm ?? null,
      onCancel: config.onCancel ?? null
    });
  }

  openInfo(
    message: string,
    options: Omit<DialogConfig, 'message' | 'cancelLabel'> = DEFAULT_NOTICE_OPTIONS
  ): void {
    this.open({
      ...options,
      message,
      cancelLabel: null,
      confirmLabel: options.confirmLabel?.trim() || 'OK'
    });
  }

  openNotice(
    message: string,
    options: Omit<DialogConfig, 'message' | 'cancelLabel' | 'confirmLabel' | 'onConfirm'> = DEFAULT_NOTICE_OPTIONS
  ): void {
    this.open({
      ...options,
      message,
      cancelLabel: null,
      showActions: false,
      showClose: true,
      onConfirm: null
    });
  }

  cancel(): void {
    const state = this.stateRef();
    if (!state) {
      return;
    }
    this.stateRef.set(null);
    void state.onCancel?.();
  }

  async confirm(): Promise<void> {
    const state = this.stateRef();
    if (!state || state.busy) {
      return;
    }
    if (!state.onConfirm) {
      this.stateRef.set(null);
      return;
    }
    const dialogId = state.id;
    this.stateRef.set({ ...state, busy: true, errorMessage: '' });
    try {
      await Promise.resolve(state.onConfirm(state.input?.value ?? ''));
      if (this.stateRef()?.id === dialogId) {
        this.stateRef.set(null);
      }
    } catch (error) {
      const current = this.stateRef();
      if (current?.id !== dialogId) return;
      this.stateRef.set({
        ...current,
        busy: false,
        errorMessage: this.resolveErrorMessage(error, current.failureMessage)
      });
    }
  }

  updateInput(value: string): void {
    this.stateRef.update(current => current?.input && !current.busy
      ? { ...current, input: { ...current.input, value: value.slice(0, current.input.maxLength) } } : current);
  }

  close(): void {
    this.stateRef.set(null);
  }

  clearWarningMessage(): void {
    this.stateRef.update(current => current
      ? { ...current, warningMessage: '' }
      : current);
  }

  private resolveErrorMessage(error: unknown, fallback: string): string {
    if (typeof error === 'string' && error.trim().length > 0) {
      return error.trim();
    }
    if (error instanceof Error && error.message.trim().length > 0) {
      return error.message.trim();
    }
    return fallback;
  }
}
