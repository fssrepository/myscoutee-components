import { NgComponentOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, ErrorHandler, InjectionToken, Input, OnChanges, inject, signal, type Type } from '@angular/core';
import { ConfirmationDialogComponent, type DialogLocalConfig } from './confirmation/confirmation-dialog.component';
import type { TourDialogConfig } from '../../../../../common/src/lib/components/dialog/tour/tour-dialog.types';
import type { ExplanationDialogConfig } from '../../../../../common/src/lib/components/dialog/explanation/explanation-dialog.types';
export type { DialogLocalConfig } from './confirmation/confirmation-dialog.component';
export type DialogViewConfig = DialogLocalConfig | TourDialogConfig | ExplanationDialogConfig;

type DialogRenderers = Record<'tour' | 'explanation', () => Promise<Type<unknown>>>;

export const DIALOG_RENDERERS = new InjectionToken<DialogRenderers>('Dialog renderers', {
  providedIn: 'root',
  factory: () => ({
    tour: () => import('./tour/tour-dialog.component').then(module => module.TourDialogComponent),
    explanation: () => import('./explanation/explanation-dialog.component').then(module => module.ExplanationDialogComponent)
  })
});

/** Selects the UI mode. Content loading, localization and persistence belong to the host/store. */
@Component({
  selector: 'app-dialog', standalone: true,
  imports: [NgComponentOutlet, ConfirmationDialogComponent],
  templateUrl: './dialog.component.html', styles: [':host { display: contents; }'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class DialogComponent implements OnChanges {
  /** Omit the input for the global store. A local host can pass null while closed. */
  @Input() dialog?: DialogViewConfig | null;
  @Input() zIndex: number | null = null;
  protected readonly renderer = signal<Type<unknown> | null>(null);
  private rendererMode: string | undefined;
  private loadSerial = 0;
  private readonly destroyRef = inject(DestroyRef);
  private readonly errors = inject(ErrorHandler);
  private readonly loaders = inject(DIALOG_RENDERERS);

  protected contentInputs: Record<string, unknown> | null = null;
  protected confirmationConfig?: DialogLocalConfig;

  ngOnChanges(): void {
    const config = this.dialog;
    this.contentInputs = config?.mode === 'tour'
      ? { model: config.model, options: config.options ?? {}, actions: config.actions }
      : config?.mode === 'explanation' ? { model: config.model, actions: config.actions } : null;
    this.confirmationConfig = config && (!config.mode || config.mode === 'confirmation') ? config : undefined;
    const mode = config?.mode;
    if (mode === this.rendererMode) return;
    this.rendererMode = mode;
    this.renderer.set(null);
    const serial = ++this.loadSerial;
    if (mode !== 'tour' && mode !== 'explanation') return;
    void this.loaders[mode]().then(component => {
      if (!this.destroyRef.destroyed && serial === this.loadSerial) this.renderer.set(component);
    }).catch(error => this.errors.handleError(error));
  }
}
