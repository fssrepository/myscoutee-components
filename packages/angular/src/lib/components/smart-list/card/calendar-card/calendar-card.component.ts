import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, HostBinding, Input, computed, signal } from '@angular/core';
import type { SmartListCalendarDay, SmartListFilters, SmartListTimelineConfig, SmartListTimelinePage, SmartListTimelineSpan } from '../../../../../../../common/src/lib/components/smart-list/smart-list.types';
import type { CalendarCardModel } from './calendar-card.types';
import { CalendarView } from '../../../../../../../common/src/lib/components/smart-list/card/calendar-card/calendar-view';

@Component({
  selector: 'app-smart-list-page-card',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './calendar-card.component.html',
  styleUrl: '../../../../../../../common/src/lib/components/smart-list/card/calendar-card/app-smart-list-page-card.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CalendarCardComponent<T, TFilters extends SmartListFilters = SmartListFilters> {
  private readonly modelRef = signal<CalendarCardModel<T, TFilters> | null>(null);
  @Input() set model(value: CalendarCardModel<T, TFilters> | null) { this.modelRef.set(value); }
  get model(): CalendarCardModel<T, TFilters> | null { return this.modelRef(); }

  @HostBinding('class.is-touching')
  protected get isTouching(): boolean {
    return this.model?.touching === true;
  }

  private readonly calendarView = computed(() => new CalendarView(this.modelRef()));
  protected readonly monthPages = computed(() => this.calendarView().monthPages());
  protected readonly weekPages = computed(() => this.calendarView().weekPages());
  protected readonly calendarWeekdayLabels = computed(() => this.calendarView().calendarWeekdayLabels());
  protected readonly calendarWeekHours = computed(() => this.calendarView().calendarWeekHours());
  protected readonly hourLabels = computed(() => this.calendarView().hourLabels());
  protected readonly hourCounters = computed(() => this.calendarView().hourCounters());
  protected readonly monthMinimumHeight = computed(() => this.calendarView().monthMinimumHeight());

  protected readonly timelineView = computed(() => {
    const model = this.modelRef();
    if (model?.mode !== 'timeline') return null;
    const config = model.config as SmartListTimelineConfig<T, TFilters> | null;
    const useTemplate = config?.useItemTemplate;
    const use = typeof useTemplate === 'function' ? useTemplate(model.query) === true : useTemplate === true;
    const template = use ? model.itemTemplate ?? null : null;
    const interactive = config?.itemInteractive;
    return {
      template,
      interactive: typeof interactive === 'function' ? interactive(model.query) === true : interactive ?? !use,
      pages: (model.pages as readonly SmartListTimelinePage<T>[]).map(page => ({
        ...page,
        rows: Array.from({ length: Math.max(1, page.rowCount) }, (_, index) => index),
        spans: page.spans.map((span, index) => ({
          ...span, context: template ? model.itemContext?.(span.item, index) ?? null : null
        }))
      }))
    };
  });

  protected selectCalendarDay(day: SmartListCalendarDay<T>, sourceEvent?: Event): void {
    sourceEvent?.preventDefault();
    sourceEvent?.stopPropagation();
    const item = day.items[0] ?? null;
    if (!item) {
      return;
    }
    this.selectItem(item, sourceEvent, {
      calendarDate: new Date(day.date),
      calendarDateIso: day.key
    });
  }

  protected selectItem(
    item: T,
    sourceEvent?: Event,
    context?: {
      calendarDate?: Date;
      calendarDateIso?: string;
      timelineStartOffsetMinutes?: number;
      timelineEndOffsetMinutes?: number;
    }
  ): void {
    this.model?.onItemSelect?.(item, sourceEvent, context);
  }

  protected selectTimelineSpan(span: SmartListTimelineSpan<T>, sourceEvent?: Event): void {
    if (!this.timelineView()?.interactive) {
      return;
    }
    sourceEvent?.preventDefault();
    sourceEvent?.stopPropagation();
    this.selectItem(span.item, sourceEvent, {
      timelineStartOffsetMinutes: span.startOffsetMinutes,
      timelineEndOffsetMinutes: span.endOffsetMinutes
    });
  }

  protected onTimelineSpanKeydown(span: SmartListTimelineSpan<T>, event: KeyboardEvent): void {
    if (event.key !== 'Enter' && event.key !== ' ') {
      return;
    }
    this.selectTimelineSpan(span, event);
  }
}
