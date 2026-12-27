import { OverlayNavigationStore } from '../../../stores/overlay/overlay-navigation.store';

import { Component, DoCheck, computed, input, HostListener, OnDestroy, inject, ChangeDetectionStrategy } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';

import { DialogStore, resolveDialogOptions, type DialogOptions, type DialogState } from '../../../stores/overlay/dialog.store';
import { PopupPresenceStore } from '../../../stores/overlay/popup-presence.store';
import {
  AppMenuComponent,
  type AppMenuItem,
  type AppMenuItemSelectEvent,
  type AppMenuPalette
} from '../../menu/index';

export interface DialogLocalConfig extends DialogOptions {
  mode?: 'confirmation';
  closeLabel?: string;
  title?: string;
  message?: string;
  warningMessage?: string;
  busy?: boolean;
  errorMessage?: string;
  onCancel?: (() => void | Promise<void>) | null;
  onConfirm?: (() => void | Promise<void>) | null;
}

type RenderedDialogState = Omit<DialogState, 'id' | 'onConfirm' | 'onCancel' | 'failureMessage'>;

@Component({
  selector: 'app-confirmation-dialog',
  standalone: true,
  imports: [ FormsModule, MatIconModule, AppMenuComponent],
  templateUrl: './confirmation-dialog.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: '../../../../../../common/src/lib/components/dialog/confirmation/app-confirmation-dialog.scss'
})
export class ConfirmationDialogComponent implements DoCheck, OnDestroy {
  private readonly overlayNavigation = inject(OverlayNavigationStore);
  private navigationToken: symbol | null = null;

  ngDoCheck(): void {
    const state = this.dialogState();
    if (state && !this.navigationToken) {
      this.navigationToken = this.overlayNavigation.register(() => {
        const dialog = this.dialogState();
        if (dialog && !dialog.busy && (dialog.showClose || dialog.allowEscapeClose)) this.cancel();
      });
    } else if (!state) {
      this.clearNavigation();
    }
  }

  ngOnDestroy(): void { this.clearNavigation(); }

  private clearNavigation(): void {
    if (!this.navigationToken) return;
    this.overlayNavigation.unregister(this.navigationToken);
    this.navigationToken = null;
  }

  readonly dialog = input<DialogLocalConfig>();
  readonly zIndex = input<number | null>(null);

  protected readonly dialogStore = inject(DialogStore);
  private readonly popupPresenceStore = inject(PopupPresenceStore);

  protected readonly effectiveZIndex = computed(() =>
    Math.max(this.zIndex() ?? 20000, this.popupPresenceStore.topLayer() + 1)
  );

  @HostListener('window:keydown.escape', ['$event'])
  protected onEscapePressed(event: Event): void {
    const keyboardEvent = event as KeyboardEvent;
    const dialog = this.dialogState();
    if (!dialog || keyboardEvent.defaultPrevented || !dialog.allowEscapeClose) {
      return;
    }
    keyboardEvent.preventDefault();
    keyboardEvent.stopPropagation();
    this.cancel();
  }

  protected readonly dialogState = computed<RenderedDialogState | null>(() => {
    const dialog = this.dialog();
    if (dialog) {
      const labels = this.dialogStore.labels();
      const confirmLabel = dialog.confirmLabel?.trim() || labels.ok;
      return {
        closeLabel: dialog.closeLabel ?? labels.close,
        title: dialog.title?.trim() || labels.confirmation,
        message: dialog.message?.trim() ?? '',
        warningMessage: dialog.warningMessage?.trim() ?? '',
        cancelLabel: dialog.cancelLabel === undefined ? labels.cancel : dialog.cancelLabel,
        confirmLabel,
        busyConfirmLabel: dialog.busyConfirmLabel?.trim() || confirmLabel,
        ...resolveDialogOptions(dialog),
        input: null,
        busy: dialog.busy === true,
        errorMessage: dialog.errorMessage?.trim() ?? ''
      };
    }

    return this.dialogStore.dialog();
  });

  protected readonly view = computed(() => {
    const state = this.dialogState();
    return state && { state, items: this.actionItems(state) };
  });

  private actionItems(state: RenderedDialogState): readonly AppMenuItem<string>[] {
    const confirmText = state.busy ? state.busyConfirmLabel : state.confirmLabel;
    const items: AppMenuItem<string>[] = [];
    if (state.cancelLabel) {
      items.push({
        id: 'cancel',
        label: state.cancelLabel,
        layout: 'action',
        palette: 'slate',
        disabled: state.busy,
        ariaLabel: state.cancelLabel
      });
    }
    items.push({
      id: 'confirm',
      label: confirmText,
      icon: state.busy ? 'hourglass_empty' : undefined,
      layout: 'action',
      palette: this.confirmPalette(state),
      disabled: state.busy,
      ariaLabel: confirmText,
      progress: state.busy || state.errorMessage
        ? {
            state: state.busy ? 'loading' : 'error',
            shape: 'button'
          }
        : null
    });
    return items;
  }

  protected onDialogActionSelect(event: AppMenuItemSelectEvent<string>): void {
    if (event.id === 'cancel') {
      this.cancel(event.sourceEvent);
    } else if (event.id === 'confirm') {
      this.confirm(event.sourceEvent);
    }
  }

  protected closeFromBackdrop(event: Event): void {
    event.stopPropagation();
    const dialog = this.dialogState();
    if (!dialog || dialog.busy || !dialog.allowBackdropClose) {
      return;
    }
    this.cancel();
  }

  protected cancel(event?: Event): void {
    event?.stopPropagation();
    const dialog = this.dialogState();
    if (!dialog || dialog.busy) {
      return;
    }
    const local = this.dialog();
    if (local) {
      void local.onCancel?.();
      return;
    }
    this.dialogStore.cancel();
  }

  protected confirm(event?: Event): void {
    event?.stopPropagation();
    const dialog = this.dialogState();
    if (!dialog || dialog.busy) {
      return;
    }
    const local = this.dialog();
    if (local) {
      void local.onConfirm?.();
      return;
    }
    void this.dialogStore.confirm();
  }

  private confirmPalette(state: RenderedDialogState): AppMenuPalette {
    if (state.errorMessage) {
      return 'danger';
    }
    if (state.confirmPalette) {
      return state.confirmPalette;
    }
    if (state.confirmTone === 'danger') {
      return 'danger';
    }
    if (state.confirmTone === 'neutral') {
      return 'slate';
    }
    if (state.confirmTone === 'warning') {
      return 'warning';
    }
    return 'blue';
  }
}
