import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, EventEmitter, inject, Input, OnChanges, Output } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { I18nPipe } from '@fssrepository/myscoutee-components/foundation';
import {
  AppMenuTriggerComponent,
  IndicatorComponent,
  LazyBgImageDirective,
  UI_IMAGE_URLS,
  resolveCardMenu,
  type CardBadgeConfig,
  type ImageCardData,
  type ImageCardMediaAction,
  type ImageCardMediaActionEvent,
  type ImageCardMediaActionPosition,
  type ImageCardStatusChip
} from '@fssrepository/myscoutee-components/core';

const ACTION_POSITIONS: readonly ImageCardMediaActionPosition[] = [
  'top-left', 'top-right', 'bottom-left', 'bottom-right'
];

@Component({
  selector: 'app-image-card',
  standalone: true,
  imports: [I18nPipe, CommonModule, MatIconModule, LazyBgImageDirective, AppMenuTriggerComponent, IndicatorComponent],
  templateUrl: './image-card.component.html',
  styleUrl: '../../../../../../../common/src/lib/components/smart-list/card/image-card/app-image-card.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ImageCardComponent implements OnChanges {
  private readonly imageUrls = inject(UI_IMAGE_URLS);
  @Input({ required: true }) card!: ImageCardData;
  @Output() readonly mediaAction = new EventEmitter<ImageCardMediaActionEvent>();

  protected imageUrl = '';
  protected controls: ReturnType<ImageCardComponent['mediaControls']> = [];
  protected classes: string[] = [];
  protected data!: ImageCardData;
  protected chipClasses: string[] = [];
  protected badgeClasses: string[] = [];

  ngOnChanges(): void {
    const card = this.card;
    this.imageUrl = this.imageUrls.variantUrl(card.imageUrl?.trim() ?? '', 'medium');
    this.data = {
      ...card,
      title: card.title.trim(),
      subtitle: card.subtitle?.trim(),
      detail: card.detail?.trim(),
      label: card.label?.trim(),
      placeholderLabel: card.placeholderLabel?.trim(),
      placeholderIcon: card.placeholderIcon?.trim() ?? 'image_not_supported',
      aspectRatio: card.aspectRatio?.trim() || null
    };
    this.chipClasses = card.statusChip ? this.statusChipClassList(card.statusChip) : [];
    this.badgeClasses = card.badge ? this.badgeClassList(card.badge) : [];
    this.controls = this.mediaControls(card);
    this.classes = this.rootClassList(card);
  }

  private mediaControls({ mediaActions = [], menu }: ImageCardData) {
    const activeMenu = resolveCardMenu(menu);
    if (!activeMenu && !mediaActions.length) return [];
    return ACTION_POSITIONS.map(position => ({
      position,
      actions: mediaActions.filter(action => (action.position ?? 'top-right') === position)
        .map(action => ({ action, icon: this.mediaActionIcon(action), classes: this.mediaActionClassList(action) })),
      menu: (menu?.position ?? 'top-right') === position ? activeMenu : null
    })).filter(group => group.actions.length || group.menu);
  }

  private rootClassList(card: ImageCardData): string[] {
    const classes = [
      'experience-item-card',
      'ui-image-card',
      `ui-image-card--layout-${card.layout ?? 'stacked'}`,
      `ui-image-card--frame-${card.frame ?? 'fluid'}`,
      `ui-image-card--media-fit-${card.mediaFit ?? 'cover'}`
    ];
    const toneClass = card.toneClass?.trim();
    if (toneClass) classes.push(...toneClass.split(/\s+/));
    for (const { position } of this.controls) {
      if (position === 'top-right' || position === 'bottom-right') {
        classes.push(`ui-image-card--with-${position}-controls`);
      }
    }
    return classes;
  }

  protected mediaActionIcon(action: ImageCardMediaAction): string {
    return `${action.selected && action.selectedIcon ? action.selectedIcon : action.icon}`.trim();
  }

  protected mediaActionClassList(action: ImageCardMediaAction): string[] {
    const classes = [
      'ui-image-card__action',
      `ui-image-card__action--${action.tone ?? 'default'}`
    ];
    if (action.selected) {
      classes.push('is-selected');
    }
    const className = `${action.className ?? ''}`.trim();
    if (className) {
      classes.push(...className.split(/\s+/));
    }
    return classes;
  }

  protected statusChipClassList(chip: ImageCardStatusChip): string[] {
    const classes = [
      'ui-image-card__status-chip',
      `ui-image-card__status-chip--${chip.tone ?? 'default'}`
    ];
    if (chip.label) {
      classes.push('ui-image-card__status-chip--with-label');
    }
    if (chip.palette) {
      classes.push(`ui-image-card__status-chip--palette-${chip.palette}`);
    }
    const className = `${chip.className ?? ''}`.trim();
    if (className) {
      classes.push(...className.split(/\s+/));
    }
    return classes;
  }

  protected badgeClassList(badge: CardBadgeConfig): string[] {
    const classes = ['ui-image-card__badge'];
    if (badge.active) {
      classes.push('ui-image-card__badge--active');
    }
    if (badge.pending) {
      classes.push('ui-image-card__badge--pending');
    }
    if (badge.disabled) {
      classes.push('ui-image-card__badge--disabled');
    }
    const className = `${badge.className ?? ''}`.trim();
    if (className) {
      classes.push(...className.split(/\s+/));
    }
    return classes;
  }

  protected onMediaAction(action: ImageCardMediaAction, event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    if (action.disabled) return;
    const card = this.card;
    this.mediaAction.emit({ id: card.id, action, card, sourceEvent: event });
  }
}
