import { CardMenuTriggerDirective } from '../card-menu-trigger.directive';
import { buildCardMenuItems } from '../card-menu.helpers';
import { UI_IMAGE_URLS } from '../../../../foundation/media/image-urls';
import { clampNumber } from '../../../../foundation/utils/number-utils';
import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  inject
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

import { LazyBgImageDirective } from '../../../../directives/lazy-bg-image.directive';
import { I18nPipe } from '@fssrepository/myscoutee-components/foundation';
import { IndicatorComponent } from '../../../indicator/index';
import { CounterBadgePipe } from '../../../../pipes/counter-badge.pipe';
import type {
  CardClickEvent,
  InfoCardData,
  InfoCardFooterChip,
  CardMenuAction,
  CardMenuActionEvent,
  CardMenuRequestEvent,
  InfoCardOverlayAccessory,
  InfoCardOverlayAction,
  InfoCardOverlayTone,
} from '../card.types';
import { CARD_MENU_ACTIONS } from '../card.types';

// Static bottom badges support a subset of the interactive overlay tones.
const BOTTOM_TONES = new Set<InfoCardOverlayTone>([
  'stage-scheduled', 'stage-active', 'stage-finalized', 'stage-suspended', 'deleted',
  'public', 'stage-review', 'neutral', 'orange', 'teal',
  'purple', 'green', 'amber', 'slate', 'violet',
  'danger', 'stage', 'blocked'
]);

@Component({
  selector: 'app-info-card',
  standalone: true,
  imports: [
    CommonModule,
    MatIconModule,
    LazyBgImageDirective,
    IndicatorComponent,
    CounterBadgePipe,
    I18nPipe,
    CardMenuTriggerDirective
  ],
  templateUrl: './info-card.component.html',
  styleUrl: './info-card.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class InfoCardComponent implements OnChanges {
  private readonly imageUrls = inject(UI_IMAGE_URLS);
  protected imageIndex = 0;
  private imageSequence = '';
  protected classes: string[] = [];
  protected accentHue: string | null = null;
  protected imageUrl: string | null = null;
  protected titleMedia = false;
  protected mediaIcon = '';
  protected mediaTitle = '';
  protected mediaSubtitle = '';
  protected start: ReturnType<InfoCardComponent['prepareOverlay']> = null;
  protected end: ReturnType<InfoCardComponent['prepareOverlay']> = null;
  protected bottom: Array<ReturnType<InfoCardComponent['prepareOverlay']>> = [];
  protected showTitle = true;
  protected showHeader = true;
  protected metaRows: readonly string[] = [];
  protected lines = 2;
  protected menuVisible = false;
  protected guideItems = '';
  protected chips: Array<InfoCardFooterChip & { key: string; classes: string[]; interactive: boolean }> = [];
  protected footerActions = false;

  ngOnChanges(): void {
    const sequence = JSON.stringify([this.card?.id, this.card?.imageUrls]);
    if (sequence !== this.imageSequence) { this.imageIndex = 0; this.imageSequence = sequence; }
    const card = this.card;
    this.classes = this.rootClassList();
    this.accentHue = this.cardAccentHue();
    this.titleMedia = card?.mediaMode === 'title';
    this.imageUrl = this.cardImageUrl();
    this.mediaTitle = (card?.mediaTitle ?? card?.title ?? '').trim();
    this.mediaSubtitle = (card?.mediaSubtitle ?? '').trim();
    this.mediaIcon = (card?.mediaIcon ?? card?.leadingIcon?.icon ?? '').trim();
    this.start = this.prepareOverlay(card?.mediaStart);
    this.end = this.prepareOverlay(card?.mediaEnd);
    this.bottom = [this.prepareOverlay(card?.mediaBottomStart, true), this.prepareOverlay(card?.mediaBottomEnd, true)];
    this.metaRows = this.visibleMetaRows();
    this.menuVisible = card?.hasMenuOptions === true || !!card?.menuActions?.length;
    this.showTitle = !card?.titleLines || !!card.title?.trim();
    this.showHeader = Boolean(this.showTitle || this.metaRows.length || card?.leadingIcon || this.menuVisible);
    this.lines = this.descriptionLines();
    this.guideItems = card?.menuActions?.join('\n') ?? '';
    this.chips = (card?.footerChips ?? []).map((chip, index) => {
      const icon = this.footerChipIcon(chip);
      const interactive = this.isFooterChipInteractive(chip);
      return {
        ...chip, icon, interactive,
        key: `${chip.label}:${chip.toneClass ?? ''}:${chip.actionId ?? ''}:${icon}:${index}`,
        classes: this.footerChipClassList(chip, interactive)
      };
    });
    this.footerActions = this.chips.some(chip => chip.interactive);
  }
  @Input() card: InfoCardData | null = null;
  @Input() headingLevel: 1 | 2 | 3 | 4 | 5 | 6 = 4;
  @Input() sharedMenuContext: Record<string, unknown> | null = null;
  @Input() sharedMenuGuideField: string | null = 'card-actions';

  @Output() readonly selectionChange = new EventEmitter<void>();
  @Output() readonly cardClick = new EventEmitter<CardClickEvent<InfoCardData>>();
  @Output() readonly mediaStartClick = new EventEmitter<CardClickEvent<InfoCardData>>();
  @Output() readonly mediaEndClick = new EventEmitter<CardClickEvent<InfoCardData>>();
  @Output() readonly menuAction = new EventEmitter<CardMenuActionEvent<InfoCardData>>();
  @Output() readonly menuRequest = new EventEmitter<CardMenuRequestEvent<InfoCardData>>();

  protected onCardActivated(event?: Event): void {
    if ((this.card?.imageUrls?.length ?? 0) > 1) {
      event?.stopPropagation();
      this.imageIndex = (this.imageIndex + 1) % this.card!.imageUrls!.length;
      this.imageUrl = this.cardImageUrl();
    }
    if (!this.card?.clickable) {
      return;
    }
    event?.stopPropagation();
    this.cardClick.emit({
      id: this.card.id,
      card: this.card
    });
  }

  protected cardImageUrl(): string | null {
    if (this.titleMedia) {
      return null;
    }
    const imageUrl = this.imageUrls.variantUrl(this.card?.imageUrls?.[this.imageIndex] ?? this.card?.imageUrl, 'medium');
    return imageUrl || null;
  }

  protected onMediaStartActivated(event: Event): void {
    if (!this.card || !this.isOverlayInteractive(this.card.mediaStart)) {
      return;
    }
    event.stopPropagation();
    if (this.emitOverlayMenuAction(this.card.mediaStart, event)) {
      return;
    }
    this.mediaStartClick.emit({
      id: this.card.id,
      card: this.card
    });
  }

  protected onMediaEndActivated(event: Event): void {
    if (!this.card || !this.isOverlayInteractive(this.card.mediaEnd)) {
      return;
    }
    event.stopPropagation();
    if (this.emitOverlayMenuAction(this.card.mediaEnd, event)) {
      return;
    }
    this.mediaEndClick.emit({
      id: this.card.id,
      card: this.card
    });
  }

  private emitOverlayMenuAction(action: InfoCardOverlayAction | null | undefined, event: Event): boolean {
    if (!this.card) {
      return false;
    }
    const resolvedAction = this.resolveOverlayMenuAction(action);
    if (!resolvedAction) {
      return false;
    }
    event.preventDefault();
    this.menuAction.emit({
      id: this.card.id,
      actionId: resolvedAction.id,
      action: resolvedAction,
      card: this.card
    });
    return true;
  }

  protected requestMenu(triggerElement: HTMLElement): void {
    const card = this.card;
    if (!card) return;
    this.menuRequest.emit({
      id: card.id,
      card,
      imageUrl: card.imageUrls?.[this.imageIndex] ?? card.imageUrl,
      title: card.menuTitle === null ? null : (card.menuTitle ?? card.title ?? '').trim() || null,
      actions: card.menuActions ?? [],
      items: buildCardMenuItems(card, this.sharedMenuContext, 'action', 'blue'),
      triggerElement
    });
  }

  protected isOverlayInteractive(action: InfoCardOverlayAction | null | undefined): boolean {
    return !!action && action.interactive !== false && !action.disabled;
  }

  private prepareOverlay(action?: InfoCardOverlayAction | null, bottom = false) {
    if (!action) return null;
    const prefix = 'ui-info-card__overlay-action--';
    const variant = action.variant ?? 'badge';
    const tone = action.tone ?? 'default';
    const layout = action.layout ?? 'default';
    const classes = [prefix + variant];
    if (!bottom || BOTTOM_TONES.has(tone)) classes.push(prefix + 'tone-' + tone);
    if (action.shape === 'circle') classes.push(prefix + 'shape-circle');
    if (layout !== 'default') classes.push(prefix + 'layout-' + layout);
    return {
      ...action, variant, classes, layout,
      interactive: !bottom && this.isOverlayInteractive(action),
      icon: this.overlayIcon(action),
      label: this.overlayLabel(action),
      imageUrl: layout === 'default' && action.imageUrl ? this.imageUrls.variantUrl(action.imageUrl, 'small') : '',
      accessoryClasses: action.leadingAccessory
        ? this.overlayAccessoryClassList(action.leadingAccessory, layout === 'avatar-metric' ? layout : 'badge') : []
    };
  }

  protected overlayLabel(action: InfoCardOverlayAction | null | undefined): string {
    if (!action) {
      return '';
    }
    if (action.selected && action.selectedLabel) {
      return action.selectedLabel;
    }
    return action.label ?? '';
  }

  protected overlayIcon(action: InfoCardOverlayAction | null | undefined): string | null {
    if (!action) {
      return null;
    }
    if (action.selected && action.selectedIcon) {
      return action.selectedIcon;
    }
    return action.icon ?? null;
  }

  private resolveOverlayMenuAction(action: InfoCardOverlayAction | null | undefined): CardMenuAction | null {
    const actionId = `${action?.actionId ?? ''}`.trim();
    if (!actionId) {
      return null;
    }
    const config = CARD_MENU_ACTIONS[actionId];
    if (config) {
      return {
        id: actionId,
        ...config
      };
    }
    return {
      id: actionId,
      label: action?.ariaLabel || this.overlayLabel(action) || actionId,
      icon: this.overlayIcon(action) ?? 'touch_app',
      tone: action?.actionTone ?? undefined
    };
  }

  protected visibleMetaRows(): readonly string[] {
    const rows = this.card?.metaRows ?? [];
    const limit = this.card?.metaRowsLimit;
    if (!Number.isFinite(limit as number) || (limit as number) <= 0) {
      return rows;
    }
    return rows.slice(0, Math.trunc(limit as number));
  }

  protected descriptionLines(): number {
    const value = Math.trunc(Number(this.card?.descriptionLines));
    const baseLines = Number.isFinite(value) && value > 0 ? value : 2;
    if (this.showTitle) return baseLines;
    return baseLines + (this.card?.titleLines ?? 0) + (this.showHeader ? 0 : 1);
  }

  protected isFooterChipInteractive(chip: InfoCardFooterChip): boolean {
    const actionId = chip.actionId;
    return !!actionId && !!CARD_MENU_ACTIONS[actionId];
  }

  private footerChipClassList(chip: InfoCardFooterChip, interactive: boolean): string[] {
    const classes = ['values-selected-chip'];
    const toneClass = `${chip.toneClass ?? ''}`.trim();
    if (toneClass) {
      classes.push(toneClass);
    }
    const actionId = chip.actionId;
    const actionTone = actionId ? CARD_MENU_ACTIONS[actionId]?.tone ?? 'default' : '';
    if (interactive) {
      classes.push('ui-info-card__footer-chip--button');
      classes.push(`ui-info-card__footer-chip--action-${actionTone}`);
    }
    return classes;
  }

  protected footerChipIcon(chip: InfoCardFooterChip): string {
    const icon = `${chip.icon ?? ''}`.trim();
    if (icon) {
      return icon;
    }
    const actionId = chip.actionId;
    return actionId ? `${CARD_MENU_ACTIONS[actionId]?.icon ?? ''}`.trim() : '';
  }

  protected onFooterChipActivated(chip: InfoCardFooterChip, event: Event): void {
    if (!this.card || !chip.actionId) {
      return;
    }
    const actionConfig = CARD_MENU_ACTIONS[chip.actionId];
    if (!actionConfig) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    this.menuAction.emit({
      id: this.card.id,
      actionId: chip.actionId,
      action: {
        id: chip.actionId,
        ...actionConfig,
        label: chip.label || actionConfig.label,
        icon: chip.icon || actionConfig.icon
      },
      card: this.card
    });
  }

  protected overlayAccessoryClassList(accessory: InfoCardOverlayAccessory, layout: 'avatar-metric' | 'badge'): string[] {
    const classes = [`ui-info-card__overlay-leading-accessory--${layout}`];
    const tone = accessory.tone;
    if (tone && (tone === 'default' || tone === 'woman' || tone === 'man'
        || /^tone-[1-8]$/.test(tone)
        || (layout === 'badge' && (tone === 'positive' || tone === 'negative')))) {
      classes.push(`ui-info-card__overlay-leading-accessory--tone-${tone}`);
    }
    return classes;
  }

  protected rootClassList(): string[] {
    const classes = ['ui-info-card'];
    if (this.card?.textSize === 'large') {
      classes.push('ui-info-card--large-text');
    }
    if ((this.card?.id ?? '').startsWith('asset:')) {
      classes.push('ui-info-card--owned-asset');
    }
    if (this.card?.surfaceTone && this.card.surfaceTone !== 'default') {
      classes.push(`ui-info-card--tone-${this.card.surfaceTone}`);
    }
    if (this.card?.state && this.card.state !== 'default') {
      classes.push(`ui-info-card--state-${this.card.state}`);
    }
    if (this.card?.clickable) {
      classes.push('ui-info-card--clickable');
    }
    return classes;
  }

  protected cardAccentHue(): string | null {
    const hue = Math.trunc(Number(this.card?.accentHue));
    return Number.isFinite(hue) ? `${clampNumber(hue, 0, 360)}` : null;
  }
}
