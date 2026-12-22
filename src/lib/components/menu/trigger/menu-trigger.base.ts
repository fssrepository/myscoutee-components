import { Directive, Input, OnChanges, OnInit, SimpleChanges, inject } from '@angular/core';
import { UI_TRANSLATIONS } from '@fssrepository/myscoutee-components/foundation';
import {
  appMenuAlertCounter, appMenuVisibleCounterLabel, appMenuGuideItemIds, appMenuModelSummary,
  appMenuResolveLiveValue, appMenuTriggerIcon, appMenuTriggerImageAlt, appMenuTriggerImageFallback,
  appMenuTriggerImageUrl, appMenuTriggerTrailingIcon, type AppMenuModelSummaryResult
} from '../menu-summary';
import type {
  AppMenuCounter, AppMenuCounterValue, AppMenuItem, AppMenuKind, AppMenuLayout, AppMenuLiveValue,
  AppMenuModel, AppMenuTrigger, AppMenuTriggerLayout, AppMenuValueMap
} from '../menu.types';

/** Shared inputs and presentation for a menu button, whether its panel is local or in an outlet. */
@Directive({
  host: {
    class: 'app-menu-host',
    '[class.app-menu-host--kind-inline]': "kind === 'inline'",
    '[class.app-menu-host--layout-row]': "kind === 'inline' && layout === 'row'",
    '[class.app-menu-host--layout-grid]': "kind === 'inline' && layout === 'grid'",
    '[class.app-menu-host--kind-fab]': "kind === 'fab'",
    '[class.app-menu-host--kind-select]': "kind === 'select'",
    '[class.app-menu-host--trigger-field]': "triggerLayout === 'field'",
    '[class.app-menu-host--trigger-pill]': "triggerLayout === 'pill'",
    '[class.app-menu-host--trigger-icon]': "triggerLayout === 'icon'"
  }
})
export abstract class MenuTriggerBase<TId extends string, TContext> implements OnChanges, OnInit {
  protected readonly i18n = inject(UI_TRANSLATIONS);
  abstract kind: AppMenuKind;
  abstract get open(): boolean;
  protected abstract get hasTrigger(): boolean;

  @Input() layout: AppMenuLayout = 'row';
  @Input() title: AppMenuLiveValue<string | null | undefined> = null;
  @Input() filterable = false;
  @Input() items: readonly AppMenuItem<TId, TContext>[] = [];
  @Input() model: AppMenuModel<TId, TContext> | null = null;
  @Input() value: AppMenuValueMap<TId> | null = null;
  @Input() trigger: AppMenuTrigger | null = null;
  @Input() openUp = false;
  @Input() closeOnSelect = true;

  protected triggerLayout?: AppMenuTriggerLayout;
  protected placeholderLabel = '';
  protected triggerCaretRotates = false;
  protected triggerAriaHasPopup = 'menu';
  protected guideItemIds = '';

  ngOnInit(): void {
    this.updateTrigger();
    this.guideItemIds = appMenuGuideItemIds(this.items, this.model);
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (!this.triggerLayout) return; // ngOnInit reads all initial inputs together.
    if (changes['kind'] || changes['trigger'] || changes['model']) this.updateTrigger();
    if (changes['items'] || changes['model']) this.guideItemIds = appMenuGuideItemIds(this.items, this.model);
  }

  protected get isInlineMenuKind(): boolean {
    return this.kind === 'inline';
  }

  protected get isInlineGridLayout(): boolean {
    return this.isInlineMenuKind && this.layout === 'grid';
  }

  protected get isInlineRowLayout(): boolean {
    return this.isInlineMenuKind && this.layout === 'row';
  }

  protected get isSelectKind(): boolean {
    return this.kind === 'select';
  }

  protected get isFabKind(): boolean {
    return this.kind === 'fab';
  }

  protected get isTabbedModelLayout(): boolean {
    return this.model?.layout === 'tabs';
  }

  protected get isCustomTriggerAction(): boolean {
    return this.trigger?.action === 'custom';
  }

  // Plain callbacks may update without replacing the trigger. Read the label,
  // summary and image once and share them between both button renderers.
  protected triggerView() {
    const trigger = this.trigger;
    const configuredLabel = `${this.resolveLiveValue(trigger?.label) ?? ''}`.trim();
    const summary = this.model?.summary && (!configuredLabel || trigger?.counter == null)
      ? this.modelSummary() : null;
    const explicit = configuredLabel || summary?.label || '';
    const label = explicit || this.placeholderLabel;
    const image = appMenuTriggerImageUrl(trigger);
    const readLabel = () => label;
    const fallback = appMenuTriggerImageFallback(trigger, readLabel, image);
    const open = this.open;
    const selectLike = this.isSelectLikeTrigger();
    const layout = this.triggerLayout ?? 'default';
    return {
      label, image, fallback,
      placeholder: !explicit && !!this.placeholderLabel,
      alt: image ? appMenuTriggerImageAlt(trigger, readLabel) : '',
      icon: image || fallback ? '' : appMenuTriggerIcon(trigger, open, this.isFabKind, selectLike, layout),
      trailing: appMenuTriggerTrailingIcon(trigger, open, this.isCustomTriggerAction, selectLike, layout),
      disabled: this.triggerDisabled(),
      aria: this.triggerAriaLabel(label, open),
      counter: appMenuVisibleCounterLabel(this.triggerCounter(summary))
    };
  }

  private updateTrigger(): void {
    this.triggerLayout = this.resolveTriggerLayout();
    this.triggerAriaHasPopup = this.isCustomTriggerAction ? 'dialog' : 'menu';
    this.triggerCaretRotates = !this.isCustomTriggerAction && this.isSelectLikeTrigger();
    this.placeholderLabel = this.isSelectLikeTrigger() && this.triggerLayout !== 'icon' && this.trigger?.hideLabel !== true
      ? 'select.option'
      : '';
  }

  protected revealImageFallback(event: Event): void {
    const image = event.currentTarget;
    if (!(image instanceof HTMLImageElement)) {
      return;
    }
    image.hidden = true;
    image.parentElement
      ?.querySelector<HTMLElement>('[data-app-menu-image-fallback]')
      ?.removeAttribute('hidden');
  }

  private triggerAriaLabel(label: string, open: boolean): string {
    const configured = `${this.resolveLiveValue(this.trigger?.ariaLabel) ?? ''}`.trim();
    if (configured) {
      return configured;
    }
    if (label) {
      return open ? `Close ${label}` : `Open ${label}`;
    }
    return open ? this.i18n.translate('close.menu') : this.i18n.translate('menu.open.aria');
  }

  protected triggerDisabled(): boolean {
    return this.resolveBoolean(this.trigger?.disabled);
  }

  private resolveTriggerLayout(): AppMenuTriggerLayout {
    if (this.trigger?.layout) {
      return this.trigger.layout;
    }
    if (!this.hasTrigger) {
      return 'default';
    }
    if (this.isFabKind) {
      return 'icon';
    }
    return this.isSelectLikeTrigger() ? 'pill' : 'default';
  }

  private isSelectLikeTrigger(): boolean {
    return this.isSelectKind || this.isTabbedModelLayout;
  }

  protected triggerCounter(summary?: AppMenuModelSummaryResult | null): AppMenuCounter | AppMenuCounterValue | null {
    const configuredCounter = this.trigger?.counter;
    if (configuredCounter !== null && configuredCounter !== undefined) {
      return configuredCounter;
    }
    return (this.model?.summary ? (summary ?? this.modelSummary()).counter : null)
      ?? appMenuAlertCounter(this.items, this.model);
  }

  protected resolveBoolean(value: AppMenuLiveValue<boolean | null | undefined> | null | undefined): boolean {
    return this.resolveLiveValue(value) === true;
  }

  protected resolveLiveValue<T>(value: AppMenuLiveValue<T> | null | undefined): T | null | undefined {
    return appMenuResolveLiveValue(value);
  }

  protected modelSummary(): AppMenuModelSummaryResult {
    return appMenuModelSummary(this.model);
  }
}
