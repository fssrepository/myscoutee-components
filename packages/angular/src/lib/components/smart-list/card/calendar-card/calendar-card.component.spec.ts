import { TestBed } from '@angular/core/testing';
import { Component, TemplateRef, ViewChild, signal } from '@angular/core';
import { CalendarCardComponent } from './calendar-card.component';

@Component({ template: '<ng-template #label let-row><strong>{{ row.name }}</strong></ng-template>' })
class TimelineLabel {
  @ViewChild('label') label!: TemplateRef<unknown>;
}

describe('Calendar timeline bindings', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('switches between a static custom slot and a selectable timeline with keyboard offsets', () => {
    const fixture = TestBed.createComponent(CalendarCardComponent);
    const root: HTMLElement = fixture.nativeElement;
    const item = {id: 'walk'};
    const query = {page: 0, pageSize: 1};
    const onItemSelect = vi.fn();
    const useItemTemplate = vi.fn(() => true);
    const model = {mode: 'timeline', query, onItemSelect, touching: true, config: {useItemTemplate},
      pages: [{key: 'today', ticks: [{key: 'time', label: '09:00'}], rowCount: 2, rowHeightPx: 40,
        spans: [{key: 'slot', item, label: 'Walk', ariaLabel: 'Morning walk', meta: 'Park',
          startOffsetMinutes: 45, endOffsetMinutes: 90, leftPct: 25, topPx: 40, widthPct: 25, heightPx: 40}]}]};
    fixture.detectChanges();
    expect(root.querySelector('.smart-list__timeline-page')).toBeNull();
    fixture.componentRef.setInput('model', model);
    fixture.detectChanges();
    expect(root.classList).toContain('is-touching');
    expect(useItemTemplate).toHaveBeenCalledWith(query);
    expect(root.querySelectorAll('.smart-list__timeline-row')).toHaveLength(2);
    const span = root.querySelector<HTMLElement>('.smart-list__timeline-span')!;
    expect(span.querySelector('small')?.textContent).toBe('Park');
    expect(span.hasAttribute('tabindex')).toBe(false);
    span.click();
    expect(onItemSelect).not.toHaveBeenCalled();
    fixture.componentRef.setInput('model', {...model, touching: false, config: {useItemTemplate: false}});
    fixture.detectChanges();
    expect(root.classList).not.toContain('is-touching');
    expect(span.getAttribute('role')).toBe('button');
    const press = (key: string) => new KeyboardEvent('keydown', {key, bubbles: true, cancelable: true});
    expect(span.dispatchEvent(press('ArrowRight'))).toBe(true);
    expect(onItemSelect).not.toHaveBeenCalled();
    const space = press(' ');
    expect(span.dispatchEvent(space)).toBe(false);
    expect(onItemSelect).toHaveBeenCalledExactlyOnceWith(item, space, {
      timelineStartOffsetMinutes: 45, timelineEndOffsetMinutes: 90
    });
  });

  it('only instantiates the custom timeline template once the owner supplies an item context', () => {
    const owner = TestBed.createComponent(TimelineLabel);
    owner.detectChanges();
    const fixture = TestBed.createComponent(CalendarCardComponent);
    const root: HTMLElement = fixture.nativeElement;
    const item = { name: 'Museum visit' };
    const model = {
      mode: 'timeline', query: { page: 0, pageSize: 1 }, config: { useItemTemplate: true },
      itemTemplate: owner.componentInstance.label,
      pages: [{ key: 'today', ticks: [], rowCount: 1, rowHeightPx: 40,
        spans: [{ key: 'slot', item, label: 'Default', startOffsetMinutes: 0, endOffsetMinutes: 30,
          leftPct: 0, topPx: 0, widthPct: 100, heightPx: 40 }] }]
    };
    fixture.componentRef.setInput('model', model);
    fixture.detectChanges();
    const slot = root.querySelector('.smart-list__timeline-span--template')!;
    expect(slot.textContent?.trim()).toBe('');
    const itemContext = vi.fn((row: typeof item, _index: number) => ({ $implicit: row }));
    fixture.componentRef.setInput('model', { ...model, itemContext });
    fixture.detectChanges();
    expect(itemContext).toHaveBeenCalledExactlyOnceWith(item, 0);
    expect(slot.querySelector('strong')?.textContent).toBe(item.name);
    fixture.componentRef.setInput('model', { ...model, config: { useItemTemplate: false } });
    fixture.detectChanges();
    expect(slot.querySelector('strong')).toBeNull();
    expect(slot.textContent?.trim()).toBe('Default');
  });

  it.each(['month', 'week', 'hour', 'dense'])('keeps %s counters associated with their date and ignores empty days', mode => {
    const fixture = TestBed.createComponent(CalendarCardComponent);
    const root: HTMLElement = fixture.nativeElement;
    const item = {id: 'meeting'};
    const day = {date: new Date(2026, 6, 6), dayNumber: 6, key: '2026-07-06', items: [item], inCurrentMonth: true};
    const empty = {...day, date: new Date(2026, 6, 7), dayNumber: 7, key: '2026-07-07', items: []};
    const days = [day, empty];
    const counter = {label: '1', ariaLabel: 'One meeting', alertLabel: '!', alertAriaLabel: 'Pending approval'};
    const onItemSelect = vi.fn(), parentClick = vi.fn();
    root.addEventListener('click', parentClick);
    const config = {
      weekStartHour: 9, weekEndHour: 10, counterGranularity: mode === 'week' ? 'day' : 'hour',
      dayCounter: (date: typeof day) => date.items.length ? counter : {label: 'No meetings'},
      hourCounter: (date: typeof day, hour: number) => date.items.length && hour === 9 ? counter : null,
      resolveDateRange: () => ({start: new Date(2026, 6, 6, 9), end: new Date(2026, 6, 6, 10)}),
      density: {weekMaxBadgesPerHour: 1}
    };
    const page = mode === 'month' ? {key: 'july', weeks: [{start: day.date, end: empty.date, days, spans: []}]}
      : {key: 'monday', days};
    fixture.componentRef.setInput('model', {mode: mode === 'month' ? 'month' : 'week',
      variant: mode === 'dense' ? 'default' : 'counter', pages: [page], config, query: {page: 0, pageSize: 10}, onItemSelect});
    fixture.detectChanges();
    const selector = mode === 'month' ? '.smart-list__month-counter'
      : mode === 'week' ? '.smart-list__week-counter' : '.smart-list__week-hour-counter';
    const button = root.querySelector<HTMLButtonElement>(selector)!;
    expect(button.getAttribute('aria-label')).toBe('One meeting');
    if (mode !== 'dense') expect(button.querySelector('strong')?.getAttribute('aria-label')).toBe('Pending approval');
    const click = new MouseEvent('click', {bubbles: true, cancelable: true});
    expect(button.dispatchEvent(click)).toBe(false);
    expect(onItemSelect).toHaveBeenCalledExactlyOnceWith(item, click, {calendarDate: day.date, calendarDateIso: day.key});
    expect(parentClick).not.toHaveBeenCalled();
    if (mode === 'week' || mode === 'hour') {
      const heading = root.querySelector<HTMLButtonElement>('.smart-list__week-counter-head')!;
      expect(heading.querySelector('strong')?.getAttribute('aria-label')).toBe('Pending approval');
      heading.click();
      expect(onItemSelect).toHaveBeenCalledTimes(2);
    }
    if (mode !== 'dense') {
      const previous = onItemSelect.mock.calls.length;
      root.querySelector<HTMLButtonElement>('[aria-label="No meetings"]')!.click();
      expect(onItemSelect).toHaveBeenCalledTimes(previous);
    }
  });

  it('resolves interactivity once per change for all spans and shares it with pointer and keyboard selection', () => {
    const fixture = TestBed.createComponent(CalendarCardComponent);
    const enabled = signal(true);
    const itemInteractive = vi.fn(() => enabled());
    const onItemSelect = vi.fn();
    const spans = ['First', 'Second'].map((label, index) => ({
      key: label, item: { label }, label, ariaLabel: label,
      startOffsetMinutes: index * 30, endOffsetMinutes: (index + 1) * 30,
      leftPct: index * 50, topPx: 0, widthPct: 50, heightPx: 30
    }));
    fixture.componentRef.setInput('model', {
      mode: 'timeline', query: { page: 0, pageSize: 10 }, config: { itemInteractive },
      pages: [{ key: 'today', ticks: [], spans, rowCount: 0, rowHeightPx: 30 }], onItemSelect
    });
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const span = root.querySelector<HTMLElement>('.smart-list__timeline-span')!;
    const row = root.querySelector('.smart-list__timeline-row');
    expect(row).toBeTruthy();
    expect(span.getAttribute('aria-label')).toBe('First');
    for (let i = 0; i < 10; i++) {
      fixture.componentRef.changeDetectorRef.markForCheck();
      fixture.detectChanges();
    }
    span.click();
    span.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(onItemSelect).toHaveBeenCalledTimes(2);
    expect(itemInteractive).toHaveBeenCalledOnce();
    enabled.set(false);
    fixture.detectChanges();
    expect(root.querySelector('.smart-list__timeline-row')).toBe(row);
    expect(root.querySelector('.smart-list__timeline-span')).toBe(span);
    expect(span.hasAttribute('role')).toBe(false);
    expect(span.hasAttribute('tabindex')).toBe(false);
    span.click();
    span.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }));
    expect(onItemSelect).toHaveBeenCalledTimes(2);
    expect(itemInteractive).toHaveBeenCalledTimes(2);
  });
});
