import { I18nPipe } from '@fssrepository/myscoutee-components/foundation';
import { inject as injectImageUrls } from '@angular/core';
import { UI_IMAGE_URLS } from '@fssrepository/myscoutee-components/core';
import { clampNumber } from '@fssrepository/myscoutee-components/core';
import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, EventEmitter, Input, OnChanges, Output } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

import { CounterBadgePipe } from '@fssrepository/myscoutee-components/core';
import { IndicatorComponent } from '@fssrepository/myscoutee-components/core';
import {
  buildCardMenuItems,
  CardMenuTriggerDirective,
  type CardMenuRequestEvent,
  type SingleRowBadge,
  type SingleRowBadgePosition,
  type SingleRowData
} from '@fssrepository/myscoutee-components/core';

interface BadgeView extends SingleRowBadge {
  key: string;
  classes: string[];
}

@Component({
  selector: 'single-row',
  standalone: true,
  imports: [
    CommonModule,
    MatIconModule,
    CounterBadgePipe,
    CardMenuTriggerDirective,
    IndicatorComponent, I18nPipe
  ],
  templateUrl: './single-row.component.html',
  styleUrl: '../../../../../../../common/src/lib/components/smart-list/card/single-row/single-row.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class SingleRowComponent implements OnChanges {
  private readonly imageUrls = injectImageUrls(UI_IMAGE_URLS);

  @Input() row: SingleRowData | null = null;
  @Input() clickable = false;
  @Input() ariaLabel: string | null = null;
  @Input() sharedMenuContext: Record<string, unknown> | null = null;

  @Output() readonly rowClick = new EventEmitter<Event>();
  @Output() readonly menuRequest = new EventEmitter<CardMenuRequestEvent<SingleRowData>>();


  protected isClickable = false;
  protected hasLeadingVisual = false;
  protected hasTopRightContent = false;
  protected hasMenuActions = false;
  protected rowCounterValue = 0;
  protected menuBadgeValue = 0;
  protected badgeGroups: Record<SingleRowBadgePosition, BadgeView[]> = { side: [], inline: [], 'top-right': [] };
  protected avatarUrl = '';
  protected avatarClasses: string[] = [];
  protected classes: string[] = [];
  protected hue: string | null = null;
  protected guideItems = '';

  ngOnChanges(): void {
    const row = this.row;
    this.isClickable = this.clickable || row?.clickable === true;
    this.hasLeadingVisual = !!(row?.avatarUrl || row?.icon || row?.avatarInitials);
    this.hasMenuActions = !!row?.menuActions?.length;
    this.guideItems = row?.menuActions?.join('\n') ?? '';
    this.avatarUrl = this.hasLeadingVisual ? this.imageUrls.variantUrl(row?.avatarUrl, 'small') : '';
    this.avatarClasses = this.hasLeadingVisual ? this.avatarClassList() : [];
    const hue = Math.trunc(Number(row?.accentHue));
    this.hue = Number.isFinite(hue) ? String(clampNumber(hue, 0, 360)) : null;
    this.rowCounterValue = this.nonNegativeInteger(row?.unread);
    this.menuBadgeValue = this.rowCounterValue ? 0 : this.nonNegativeInteger(row?.badgeCount);
    this.badgeGroups = { side: [], inline: [], 'top-right': [] };
    const label = row?.sideLabel?.trim();
    if (label) this.addBadge({ label, icon: row?.sideLabelIcon, tone: row?.sideLabelTone ?? 'inverse', position: 'side' });
    for (const badge of row?.badges ?? []) this.addBadge(badge);
    this.hasTopRightContent = !!this.badgeGroups['top-right'].length || this.rowCounterValue > 0;
    this.classes = this.rootClassList();
  }

  private addBadge(badge: SingleRowBadge): void {
    const position = badge.position ?? 'side';
    const group = this.badgeGroups[position];
    group.push({
      ...badge,
      key: `${position}:${badge.label}:${badge.icon ?? ''}:${badge.tone ?? ''}:${group.length}`,
      classes: this.badgeClassList(badge)
    });
  }

  protected rootClassList(): string[] {
    const classes = ['ui-single-row'];
    const toneClass = `${this.row?.toneClass ?? ''}`.trim();
    if (toneClass) {
      classes.push(toneClass);
    }
    const surfaceTone = this.row?.surfaceTone ?? 'default';
    if (surfaceTone !== 'default') {
      classes.push(`ui-single-row--tone-${surfaceTone}`);
    }
    if (this.row?.palette) classes.push(`ui-single-row--palette-${this.row.palette}`);
    if (this.isClickable) {
      classes.push('ui-single-row--clickable');
    }
    if (this.row?.progressRing === true) {
      classes.push('ui-single-row--progress-ring');
    }
    if (!this.hasLeadingVisual) {
      classes.push('ui-single-row--no-leading');
    }
    if (this.hasTopRightContent) {
      classes.push('ui-single-row--with-top-right');
    }
    if (this.hasMenuActions) {
      classes.push('ui-single-row--with-menu-actions');
      if (this.row?.menuPosition === 'top-right') classes.push('ui-single-row--menu-top-right');
    }
    return classes;
  }

  protected avatarClassList(): string[] {
    const classes = ['ui-single-row__avatar'];
    const avatarToneClass = `${this.row?.avatarToneClass ?? ''}`.trim();
    if (avatarToneClass) {
      classes.push(avatarToneClass);
    }
    classes.push(`ui-single-row__avatar--${this.row?.avatarShape ?? 'circle'}`);
    return classes;
  }

  protected badgeClassList(badge: SingleRowBadge): string[] {
    const classes = [
      'ui-single-row__badge-pill',
      `ui-single-row__badge-pill--${badge.tone ?? 'default'}`
    ];
    if (badge.palette) classes.push(`ui-single-row__badge-palette--${badge.palette}`);
    const className = `${badge.className ?? ''}`.trim();
    if (className) {
      classes.push(className);
    }
    return classes;
  }

  protected rowMenuTitle(): string | null {
    const title = `${this.row?.title ?? ''}`.trim();
    return title || null;
  }

  protected onRowClick(event: Event): void {
    if (!this.isClickable) {
      return;
    }
    this.rowClick.emit(event);
  }

  protected onRowKeydown(event: KeyboardEvent): void {
    if (!this.isClickable || (event.key !== 'Enter' && event.key !== ' ')) {
      return;
    }
    event.preventDefault();
    this.rowClick.emit(event);
  }

  protected requestMenu(triggerElement: HTMLElement): void {
    const row = this.row;
    if (!row || row.progressRing || !this.hasMenuActions) return;
    this.menuRequest.emit({
      id: row.id,
      card: row,
      actions: row.menuActions,
      title: this.rowMenuTitle(),
      items: buildCardMenuItems(row, this.sharedMenuContext, 'tinted', 'default'),
      triggerElement,
      panelAlign: 'end'
    });
  }

  private nonNegativeInteger(value: number | null | undefined): number {
    return Math.max(0, Math.trunc(Number(value ?? 0) || 0));
  }
}
