import { I18nPipe } from '@fssrepository/myscoutee-components/foundation';
import { ChangeDetectionStrategy, Component, EventEmitter, Input, OnChanges, Output, SimpleChanges } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

import { AppMenuTriggerComponent } from '../../../menu/index';
import { resolveCardMenu } from '../card-menu.helpers';
import type { SingleRowBadge } from '../card.types';

export type TextCardTone =
  | 'neutral'
  | 'draft'
  | 'stage'
  | 'subevent-light'
  | 'subevent-strong'
  | 'slot'
  | 'blue'
  | 'cyan'
  | 'teal'
  | 'green'
  | 'violet'
  | 'pink'
  | 'orange'
  | 'amber'
  | 'gold'
  | 'danger'
  | 'muted';
export type TextCardStatusTone =
  | 'default'
  | 'stage'
  | 'public'
  | 'blocked'
  | 'success'
  | 'warning'
  | 'danger'
  | 'muted';
export type TextCardBadgeTone =
  | 'default'
  | 'price'
  | 'muted'
  | 'success'
  | 'warning'
  | 'danger';
export interface TextCardBadge<TTone = TextCardBadgeTone> extends Pick<SingleRowBadge, 'label' | 'icon' | 'ariaLabel'> {
  tone?: TTone;
  guideField?: string;
}

export interface TextCardSelection {
  selected: boolean;
  readOnly?: boolean;
  disabled?: boolean;
  ariaLabel?: string;
}

@Component({
  selector: 'app-text-card',
  standalone: true,
  imports: [
    I18nPipe,
    MatIconModule,
    AppMenuTriggerComponent
  ],
  templateUrl: './text-card.component.html',
  styleUrl: './text-card.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class TextCardComponent implements OnChanges {


  @Input() title = '';
  @Input() subtitle = '';
  @Input() meta = '';
  @Input() detail: string | readonly string[] = '';
  @Input() icon = '';
  @Input() tone: TextCardTone = 'neutral';
  @Input() accentHue: number | null = null;
  @Input() disabled = false;
  @Input() badge: (TextCardBadge & { position?: 'start' | 'end'; interactive?: boolean }) | null = null;
  @Input() statusBadge: TextCardBadge<TextCardStatusTone> | null = null;
  @Input() selection: TextCardSelection | null = null;
  @Input({ transform: resolveCardMenu }) menu: ReturnType<typeof resolveCardMenu> = null;

  protected details: string[] = [];
  protected hue: string | null = '0';
  protected hasActions = false;
  protected classes = this.rootClassList();
  protected selectionLabel = '';

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['title']) this.title = (this.title ?? '').trim();
    if (changes['subtitle']) this.subtitle = (this.subtitle ?? '').trim();
    if (changes['meta']) this.meta = (this.meta ?? '').trim();
    if (changes['icon']) this.icon = (this.icon ?? '').trim();
    if (changes['detail']) {
      const values = Array.isArray(this.detail) ? this.detail : [this.detail];
      this.details = values.map(value => String(value ?? '').trim()).filter(Boolean);
    }
    if (changes['accentHue']) {
      const hue = Math.trunc(Number(this.accentHue));
      this.hue = Number.isFinite(hue) ? String(Math.max(0, Math.min(360, hue))) : null;
    }
    if (changes['selection']) {
      this.selectionLabel = this.selection?.ariaLabel?.trim() || (this.selection?.selected ? 'Remove selection' : '');
    }
    if (changes['badge']) this.badge = this.normalizeBadge(this.badge);
    if (changes['statusBadge']) this.statusBadge = this.normalizeBadge(this.statusBadge);
    const hasActions = (!!this.selection && !this.selection.readOnly) || !!this.menu;
    if (hasActions !== this.hasActions || changes['tone'] || changes['disabled'] || changes['selection']
      || changes['badge'] || changes['statusBadge']) {
      this.hasActions = hasActions;
      this.classes = this.rootClassList();
    }
  }

  private normalizeBadge<T extends TextCardBadge<string>>(badge: T | null): T | null {
    const label = badge?.label?.trim();
    if (!badge || !label) return null;
    return { ...badge, label, icon: badge.icon?.trim(), ariaLabel: badge.ariaLabel?.trim() };
  }

  @Output() selectionToggle = new EventEmitter<Event>();
  @Output() badgeClick = new EventEmitter<Event>();

  private rootClassList(): string[] {
    const badge = this.badge?.label;
    const status = this.statusBadge?.label;
    return [
      'ui-text-card',
      `ui-text-card--tone-${this.tone || 'neutral'}`,
      this.disabled ? 'ui-text-card--disabled' : '',
      this.selection?.selected ? 'ui-text-card--selected' : '',
      this.hasActions ? 'ui-text-card--with-actions' : '',
      badge ? 'ui-text-card--with-badge' : '',
      badge && this.badge?.position === 'end' ? 'ui-text-card--badge-end' : '',
      badge ? `ui-text-card--badge-${this.badge?.tone || 'default'}` : '',
      status ? 'ui-text-card--with-status-badge' : '',
      status ? `ui-text-card--status-${this.statusBadge?.tone || 'default'}` : ''
    ].filter(Boolean);
  }

  protected toggleSelection(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    if (!this.selection || this.selection.readOnly || this.selection.disabled) {
      return;
    }
    this.selectionToggle.emit(event);
  }

  protected emitBadgeClick(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.badgeClick.emit(event);
  }
}
