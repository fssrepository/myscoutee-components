import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { CalendarCardComponent } from './calendar-card.component';

describe('Calendar timeline bindings', () => {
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
