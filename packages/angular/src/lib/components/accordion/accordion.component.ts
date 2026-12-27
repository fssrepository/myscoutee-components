import { I18nPipe } from '@fssrepository/myscoutee-components/foundation';
import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output, TemplateRef, computed, inject, type Signal, type OnChanges } from '@angular/core';
import { UI_TRANSLATIONS } from '@fssrepository/myscoutee-components/foundation';
import { MatIconModule } from '@angular/material/icon';

import { AppMenuTriggerComponent } from '../menu/index';
import type {
  UiAccordionBadge,
  UiAccordionItem,
  UiAccordionModel,
  UiAccordionSelectionToggleEvent,
  UiAccordionToggleEvent
} from '../../../../../common/src/lib/components/accordion/accordion.types';

@Component({
  selector: 'app-accordion',
  standalone: true,
  imports: [CommonModule, MatIconModule, AppMenuTriggerComponent, I18nPipe],
  templateUrl: './accordion.component.html',
  styleUrl: '../../../../../common/src/lib/components/accordion/app-accordion.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AccordionComponent<TId extends string = string, TContext = unknown, TMenuContext = unknown> implements OnChanges {
  private readonly i18n = inject(UI_TRANSLATIONS);
  @Input() model: UiAccordionModel<TId, TContext, TMenuContext> | null = null;
  @Input() itemTemplate: TemplateRef<unknown> | null = null;

  @Output() readonly itemToggle = new EventEmitter<UiAccordionToggleEvent<TId, TContext, TMenuContext>>();
  @Output() readonly itemSelectionToggle = new EventEmitter<UiAccordionSelectionToggleEvent<TId, TContext, TMenuContext>>();

  protected rows: {
    item: UiAccordionItem<TId, TContext, TMenuContext>;
    selection: Signal<{ set: string; clear: string }>;
    badges: { id: string; badge: UiAccordionBadge }[];
  }[] = [];

  ngOnChanges(): void {
    this.rows = (this.model?.items ?? []).map(item => ({
      item,
      selection: computed(() => {
        this.i18n.revision();
        if (item.selectionAriaLabel?.trim()) {
          const label = this.i18n.translate(item.selectionAriaLabel);
          return { set: label, clear: label };
        }
        const params = { title: this.i18n.translate(item.title) };
        return {
          set: this.i18n.translateParams('accordion.selection.set.aria', params),
          clear: this.i18n.translateParams('accordion.selection.clear.aria', params)
        };
      }),
      badges: (item.badges ?? []).filter(badge => String(badge.label ?? '').trim()).map((badge, index) => ({
        id: badge.id ?? `${badge.icon ?? ''}:${badge.label}:${badge.palette ?? ''}:${index}`, badge
      }))
    }));
  }

  protected toggle(item: UiAccordionItem<TId, TContext, TMenuContext>, event: Event): void {
    if (event.type === 'keydown') {
      if (event.target !== event.currentTarget) return;
      event.preventDefault();
    }
    event.stopPropagation();
    if (item.disabled) {
      return;
    }
    this.itemToggle.emit({
      id: item.id,
      item,
      open: item.open !== true,
      sourceEvent: event
    });
  }

  protected toggleSelection(item: UiAccordionItem<TId, TContext, TMenuContext>, event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    if (item.disabled || item.selectable !== true) {
      return;
    }
    this.itemSelectionToggle.emit({
      id: item.id,
      item,
      selected: item.selected !== true,
      sourceEvent: event
    });
  }
}
