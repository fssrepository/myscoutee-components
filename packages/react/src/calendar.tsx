import { useMemo, type CSSProperties, type ReactNode } from 'react';
import { CalendarView } from '@shared/components/smart-list/card/calendar-card/calendar-view';
import type { SmartListPageData } from '@shared/components/smart-list/smart-list-page.adapter';
import type {
  SmartListClassValue,
  SmartListCalendarDay,
  SmartListCalendarCounter,
  SmartListTimelinePage,
  SmartListTimelineConfig
} from '@shared/components/smart-list/smart-list.types';

export function cssClasses(value?: SmartListClassValue): string {
  if (!value) return '';
  if (typeof value === 'string') return value;
  if (Array.isArray(value) || value instanceof Set) return Array.from(value).join(' ');
  return Object.keys(value)
    .filter((key) => value[key])
    .join(' ');
}
type Counter = SmartListCalendarCounter & { classes: SmartListClassValue; accentHue?: number | null };
export type CalendarCardModel<T, F extends object = object> = SmartListPageData<T, F>;

export function CalendarCard<T, F extends object = object>({
  model,
  renderItem,
  children
}: {
  model: CalendarCardModel<T, F>;
  renderItem?: (item: T, index: number) => ReactNode;
  children?: ReactNode;
}) {
  const view = useMemo(() => new CalendarView(model), [model]);
  const months = useMemo(() => view.monthPages(), [view]);
  const weeks = useMemo(() => view.weekPages(), [view]);
  const headers = view.calendarWeekdayLabels();
  const hours = view.hourLabels();
  const variant = model.variant === 'counter';
  const timeline = model.mode === 'timeline' ? (model.config as SmartListTimelineConfig<T, F>) : null;
  const template =
    typeof timeline?.useItemTemplate === 'function' ? timeline.useItemTemplate(model.query) : timeline?.useItemTemplate;
  const interactive =
    typeof timeline?.itemInteractive === 'function'
      ? timeline.itemInteractive(model.query)
      : (timeline?.itemInteractive ?? !template);
  function counter(day: SmartListCalendarDay<T>, data: Counter | null, className: string) {
    return (
      data && (
        <button
          type="button"
          className={'smart-list__' + className + ' ' + cssClasses(data.classes)}
          style={{ '--ui-info-card-accent-hue': data.accentHue } as CSSProperties}
          aria-label={data.ariaLabel || data.label}
          onClick={(event) => {
            if (day.items.length)
              model.onItemSelect?.(day.items[0], event.nativeEvent, {
                calendarDate: new Date(day.date),
                calendarDateIso: day.key
              });
          }}
        >
          <span>{data.label}</span>
          {data.alertLabel && <strong aria-label={data.alertAriaLabel || undefined}>{data.alertLabel}</strong>}
        </button>
      )
    );
  }
  return (
    <div data-ui="app-smart-list-page-card" className={'smart-list smart-list--page smart-list--' + model.mode}>
      {children}
      <div className="calendar-card__pages">
        {months.map((page) => (
          <section
            key={page.key}
            className={
              'smart-list__page smart-list__calendar-page smart-list__calendar-page--month' +
              (variant ? ' smart-list__calendar-page--month-counter' : '')
            }
            style={{ '--month-week-count': page.weeks.length } as CSSProperties}
          >
            <div className="smart-list__calendar-weekdays">
              {headers.map((day, i) => (
                <span key={i}>{day}</span>
              ))}
            </div>
            <div className="smart-list__month-grid">
              {page.weeks.map((week) => (
                <div
                  key={week.key}
                  className="smart-list__month-week"
                  style={{ minHeight: view.monthMinimumHeight() ?? undefined }}
                >
                  {week.days.map((day) => (
                    <div
                      key={day.key}
                      className={
                        'smart-list__month-cell' +
                        (!day.inCurrentMonth ? ' smart-list__month-cell--outside' : '') +
                        (day.isToday ? ' smart-list__month-cell--today' : '') +
                        (variant ? ' smart-list__month-cell--counter' : '')
                      }
                    >
                      <div className="smart-list__month-day-num">{day.dayNumber}</div>
                      {counter(day, day.counter, 'month-counter')}
                    </div>
                  ))}
                  <div className="smart-list__month-week-spans">
                    {week.spans.map((span) => (
                      <button
                        type="button"
                        key={span.key}
                        className={
                          'smart-list__calendar-badge smart-list__month-span-badge ' + cssClasses(span.classes)
                        }
                        title={span.label}
                        style={
                          {
                            '--ui-info-card-accent-hue': span.accentHue,
                            gridColumnStart: span.startCol + 1,
                            gridColumnEnd: span.endCol + 2,
                            top: 18 + span.lane * 20
                          } as CSSProperties
                        }
                        onClick={(e) => model.onItemSelect?.(span.item, e.nativeEvent)}
                      >
                        <span>{span.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>
        ))}
        {weeks.map((page) => (
          <section
            key={page.key}
            className="smart-list__page smart-list__calendar-page smart-list__calendar-page--week"
          >
            <div className="smart-list__week-board" style={{ '--week-slot-count': hours.length } as CSSProperties}>
              <div className="smart-list__week-board-corner" />
              {page.days.map((day, i) => (
                <div key={day.key} className="smart-list__week-board-day-head">
                  <span>{headers[i]}</span>
                  <strong>{day.dayNumber}</strong>
                  {counter(day, day.counter, 'week-counter-head')}
                </div>
              ))}
              <div className="smart-list__week-hours-col">
                {hours.map((h) => (
                  <div key={h} className="smart-list__week-hour-label">
                    {h}
                  </div>
                ))}
              </div>
              {page.days.map((day) => (
                <div
                  key={day.key}
                  className={'smart-list__week-day-col' + (day.isToday ? ' smart-list__week-day-col--today' : '')}
                >
                  {day.hours.map((slot) => (
                    <div key={slot.hour} className="smart-list__week-hour-slot smart-list__week-counter-slot">
                      {counter(day, slot.counter, 'week-hour-counter')}
                    </div>
                  ))}
                  {variant && !view.hourCounters() && counter(day, day.counter, 'week-counter')}
                  {day.badges.map((badge, i) => (
                    <button
                      type="button"
                      key={i}
                      title={badge.label}
                      onClick={(e) => model.onItemSelect?.(badge.item, e.nativeEvent)}
                      className={'smart-list__calendar-badge smart-list__week-timed-badge ' + cssClasses(badge.classes)}
                      style={
                        {
                          '--ui-info-card-accent-hue': badge.accentHue,
                          top: badge.topPct + '%',
                          height: badge.heightPct + '%'
                        } as CSSProperties
                      }
                    >
                      <span>{badge.label}</span>
                    </button>
                  ))}
                </div>
              ))}
            </div>
          </section>
        ))}
        {timeline &&
          (model.pages as readonly SmartListTimelinePage<T>[]).map((page) => (
            <section
              key={page.key}
              className="smart-list__page smart-list__page--timeline smart-list__timeline-page"
              style={
                {
                  '--timeline-step-count': page.ticks.length,
                  '--timeline-row-count': page.rowCount,
                  '--timeline-row-h': page.rowHeightPx + 'px'
                } as CSSProperties
              }
            >
              <div className="smart-list__timeline-board">
                <div className="smart-list__timeline-header">
                  {page.ticks.map((tick) => (
                    <div className="smart-list__timeline-header-cell" key={tick.key}>
                      {tick.label}
                    </div>
                  ))}
                </div>
                <div className="smart-list__timeline-grid">
                  {Array.from({ length: Math.max(1, page.rowCount) }, (_, i) => (
                    <div className="smart-list__timeline-row" key={i}>
                      {page.ticks.map((tick) => (
                        <div key={tick.key} className="smart-list__timeline-cell" />
                      ))}
                    </div>
                  ))}
                  {page.spans.map((span, i) => {
                    const select = (e: Event) =>
                      model.onItemSelect?.(span.item, e, {
                        timelineStartOffsetMinutes: span.startOffsetMinutes,
                        timelineEndOffsetMinutes: span.endOffsetMinutes
                      });
                    return (
                      <div
                        key={span.key}
                        className={
                          'smart-list__timeline-span ' +
                          cssClasses(span.toneClass) +
                          (template ? ' smart-list__timeline-span--template' : '') +
                          (span.continuesBefore ? ' smart-list__timeline-span--continues-before' : '') +
                          (span.continuesAfter ? ' smart-list__timeline-span--continues-after' : '') +
                          (interactive ? '' : ' smart-list__timeline-span--static')
                        }
                        style={{
                          left: span.leftPct + '%',
                          width: span.widthPct + '%',
                          top: span.topPx,
                          height: span.heightPx
                        }}
                        aria-label={interactive ? span.ariaLabel : undefined}
                        role={interactive ? 'button' : undefined}
                        tabIndex={interactive ? 0 : undefined}
                        onClick={(e) => interactive && select(e.nativeEvent)}
                        onKeyDown={(e) => {
                          if (interactive && ['Enter', ' '].includes(e.key)) {
                            e.preventDefault();
                            select(e.nativeEvent);
                          }
                        }}
                      >
                        {template && renderItem ? (
                          renderItem(span.item, i)
                        ) : (
                          <>
                            <span>{span.label}</span>
                            {span.meta && <small>{span.meta}</small>}
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>
          ))}
      </div>
    </div>
  );
}
