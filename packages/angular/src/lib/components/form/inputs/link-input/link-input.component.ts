import type { LinkInputConfig, LinkInputAvailableUrl } from '../../../../../../../common/src/lib/components/form/inputs/link-input/link-input.types';
export type * from '../../../../../../../common/src/lib/components/form/inputs/link-input/link-input.types';
import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, ChangeDetectorRef, forwardRef, inject, Input, OnChanges, signal } from '@angular/core';
import { ControlValueAccessor, FormsModule, NG_VALUE_ACCESSOR } from '@angular/forms';

import { UiLinkUtils } from '../../../../../../../common/src/lib/foundation/utils/link-utils';
import { I18nPipe, UI_TRANSLATIONS } from '@fssrepository/myscoutee-components/foundation';
import {
  AppMenuComponent,
  type AppMenuItem,
  type AppMenuItemSelectEvent,
  type AppMenuPanelMode
} from '../../../menu/index';

type LinkInputAction = 'select' | 'paste' | 'open' | 'delete';

interface LinkInputActionContext {
  action: LinkInputAction;
  url?: string;
}

// Only the Android host injects this origin-scoped WebMessageListener.
interface ClipboardBridge extends EventTarget {
  postMessage(id: string): void;
}

let pasteRequestId = 0;

function readClipboardLink(): Promise<string | null> {
  const bridge = (globalThis as typeof globalThis & { MyScouteeClipboard?: ClipboardBridge }).MyScouteeClipboard;
  if (!bridge) return navigator.clipboard.readText();

  const id = String(++pasteRequestId);
  return new Promise<string | null>((resolve, reject) => {
    const cleanup = () => {
      clearTimeout(timeout);
      bridge.removeEventListener('message', receive);
    };
    const receive = (event: Event) => {
      const { data } = event as MessageEvent<string>;
      if (data !== id && !data.startsWith(id + ':')) return;
      cleanup();
      // A cancelled dialog must leave the existing field intact.
      resolve(data === id ? null : data.slice(id.length + 1));
    };
    const timeout = setTimeout(() => { cleanup(); reject(); }, 60000);
    bridge.addEventListener('message', receive);
    try {
      bridge.postMessage(id);
    } catch (error) {
      cleanup();
      reject(error);
    }
  });
}

@Component({
  selector: 'app-link-input',
  standalone: true,
  imports: [CommonModule, FormsModule, AppMenuComponent, I18nPipe],
  templateUrl: './link-input.component.html',
  styleUrl: '../../../../../../../common/src/lib/components/form/inputs/link-input/app-link-input.scss',
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => LinkInputComponent),
      multi: true
    }
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class LinkInputComponent implements ControlValueAccessor, OnChanges {
  @Input() config: LinkInputConfig = {};
  @Input() readOnly = false;
  @Input() textReadOnly = false;
  @Input() disabled = false;

  protected value = '';
  protected readonly clipboardError = signal('');
  private readonly i18n = inject(UI_TRANSLATIONS);

  private controlDisabled = false;
  private pasteRevision = 0;
  private onValueChange: (value: string) => void = () => undefined;
  private onTouched: () => void = () => undefined;

  private readonly cdr = inject(ChangeDetectorRef);
  protected view = this.buildView();

  ngOnChanges(): void {
    this.view = this.buildView();
  }

  writeValue(value: unknown): void {
    this.pasteRevision++;
    this.value = this.toText(value).trim();
    this.view = this.buildView();
    this.cdr.markForCheck();
  }

  registerOnChange(fn: (value: string) => void): void {
    this.onValueChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    if (this.controlDisabled === isDisabled) return;
    this.pasteRevision++;
    this.controlDisabled = isDisabled;
    this.view = this.buildView();
    this.cdr.markForCheck();
  }

  private buildView() {
    const maxLength = Math.trunc(Number(this.config.maxLength));
    const disabled = this.disabled || this.controlDisabled;
    return {
      label: this.toText(this.config.label).trim(),
      placeholder: this.toText(this.config.placeholder).trim() || 'https://...',
      maxLength: Number.isFinite(maxLength) && maxLength > 0 ? maxLength : null,
      readOnly: this.readOnly || this.textReadOnly,
      disabled, items: this.actionItems(disabled)
    };
  }

  protected normalizedUrl(): string {
    return UiLinkUtils.normalizeHttpUrl(this.value);
  }

  private actionItems(disabled: boolean): readonly AppMenuItem<string, LinkInputActionContext>[] {
    const normalizedUrl = this.normalizedUrl();
    const items: AppMenuItem<string, LinkInputActionContext>[] = [];
    const availableUrlItems = this.availableUrlItems(normalizedUrl);
    if (availableUrlItems.length > 0) {
      items.push({
        id: 'link-input-select',
        icon: 'list_alt',
        openIcon: 'list_alt',
        layout: 'action',
        kind: 'branch',
        palette: 'violet',
        ariaLabel: this.toText(this.config.availableUrlsAriaLabel).trim() || 'Select an available URL',
        disabled: disabled || this.readOnly,
        items: availableUrlItems
      });
    }
    items.push(
      {
        id: 'link-input-paste',
        icon: 'content_paste',
        layout: 'action',
        palette: 'blue',
        ariaLabel: this.toText(this.config.pasteAriaLabel).trim() || 'Paste link',
        disabled: disabled || this.readOnly,
        context: { action: 'paste' }
      },
      {
        id: 'link-input-open',
        icon: 'link',
        layout: 'action',
        palette: 'teal',
        ariaLabel: this.toText(this.config.openAriaLabel).trim() || 'Open link',
        disabled: disabled || !normalizedUrl,
        context: { action: 'open' }
      },
      {
        id: 'link-input-delete',
        icon: 'delete',
        layout: 'action',
        palette: 'danger',
        ariaLabel: this.toText(this.config.deleteAriaLabel).trim() || 'Remove link',
        disabled: disabled || this.readOnly || !this.value.trim(),
        context: { action: 'delete' }
      }
    );
    return this.readOnly
      ? items.filter(item => item.context?.action === 'open')
      : items;
  }

  protected onInput(value: unknown): void {
    if (this.view.disabled || this.view.readOnly) {
      return;
    }
    this.setValue(this.toText(value), false);
  }

  protected onPaste(event: ClipboardEvent): void {
    if (this.view.disabled || this.view.readOnly) {
      return;
    }
    const text = event.clipboardData?.getData('text') ?? '';
    if (!text.trim()) {
      return;
    }
    event.preventDefault();
    this.setValue(text, true);
  }

  protected onBlur(): void {
    if (!this.view.disabled && !this.view.readOnly) {
      const trimmed = this.value.trim();
      const normalized = UiLinkUtils.normalizeHttpUrl(trimmed);
      this.setValue(normalized || trimmed, false);
    }
    this.onTouched();
  }

  protected onAction(event: AppMenuItemSelectEvent<string, LinkInputActionContext>): void {
    this.onTouched();
    const action = event.context?.action;
    if (action === 'select') {
      this.setValue(event.context?.url, true);
      return;
    }
    if (action === 'paste') {
      void this.pasteFromClipboard();
      return;
    }
    if (action === 'open') {
      this.openLink();
      return;
    }
    if (action === 'delete') {
      this.setValue('', false);
    }
  }

  private async pasteFromClipboard(): Promise<void> {
    if (this.view.disabled || this.readOnly) {
      return;
    }
    const revision = ++this.pasteRevision;
    this.clipboardError.set('');
    try {
      const text = await readClipboardLink();
      if (text !== null && revision === this.pasteRevision) this.setValue(text, true);
    } catch {
      if (revision === this.pasteRevision && !this.view.disabled && !this.readOnly) {
        this.clipboardError.set(this.i18n.translate('clipboard.paste.permission.help'));
      }
    }
  }

  private openLink(): void {
    const normalizedUrl = this.normalizedUrl();
    if (!normalizedUrl) {
      return;
    }
    UiLinkUtils.openExternalUrl(normalizedUrl);
  }

  private availableUrlItems(currentUrl: string): readonly AppMenuItem<string, LinkInputActionContext>[] {
    const seen = new Set<string>();
    return (this.config.availableUrls ?? [])
      .map(option => this.availableUrl(option))
      .filter((option): option is LinkInputAvailableUrl & { normalizedUrl: string } => {
        if (!option.normalizedUrl || seen.has(option.normalizedUrl)) {
          return false;
        }
        seen.add(option.normalizedUrl);
        return true;
      })
      .map((option, index) => ({
        id: `link-input-url-${index}`,
        label: this.toText(option.label).trim() || option.normalizedUrl,
        description: this.toText(option.description).trim() || option.normalizedUrl,
        icon: 'link',
        kind: 'radio',
        palette: 'violet',
        surface: 'tinted',
        active: currentUrl === option.normalizedUrl,
        checked: currentUrl === option.normalizedUrl,
        disabled: option.disabled === true,
        context: {
          action: 'select',
          url: option.normalizedUrl
        }
      }));
  }

  private availableUrl(
    option: string | LinkInputAvailableUrl
  ): LinkInputAvailableUrl & { normalizedUrl: string } {
    const source = typeof option === 'string' ? { url: option } : option;
    return {
      ...source,
      normalizedUrl: UiLinkUtils.normalizeHttpUrl(source.url)
    };
  }

  private setValue(value: string | undefined, normalize: boolean): void {
    if (this.view.disabled || this.readOnly) {
      return;
    }
    const source = this.toText(value);
    const raw = normalize ? source.trim() : source;
    const nextValue = normalize && raw ? UiLinkUtils.normalizeHttpUrl(raw) : raw;
    this.pasteRevision++;
    this.value = nextValue;
    this.view = this.buildView();
    this.cdr.markForCheck();
    this.onValueChange(nextValue);
  }

  private toText(value: unknown): string {
    return `${value ?? ''}`;
  }
}
