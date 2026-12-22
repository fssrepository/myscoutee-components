import { TestBed } from '@angular/core/testing';
import { UI_TRANSLATIONS } from '@fssrepository/myscoutee-components/foundation';
import { DateInputComponent } from './date-input.component';

describe('Date input view', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [
      { provide: UI_TRANSLATIONS, useValue: { revision: () => 0, translate: (key: string) => key } }
    ] });
  });

  it('updates the compact range bounds on a partial edit and commits only a complete range', () => {
    const fixture = TestBed.createComponent(DateInputComponent);
    const input = fixture.componentInstance;
    const change = vi.fn();
    input.registerOnChange(change);
    fixture.componentRef.setInput('model', {
      mode: 'range', range: { layout: 'compact', bounds: { start: '2026-03-01', end: '2026-03-31' } }
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.classList.contains('date-input-host--range-compact')).toBe(true);
    const initial = input['view'];
    for (let i = 0; i < 10; i++) {
      fixture.componentRef.changeDetectorRef.markForCheck();
      fixture.detectChanges();
    }
    expect(input['view']).toBe(initial);
    expect(initial.endMin?.getDate()).toBe(1);
    input['onStartDateChange'](new Date(2026, 2, 12));
    expect(input['view'].endMin?.getDate()).toBe(12);
    expect(input['view'].endMax?.getDate()).toBe(31);
    expect(change).not.toHaveBeenCalled();
    input['onEndDateChange'](new Date(2026, 2, 14));
    expect(change).toHaveBeenCalledOnce();
    fixture.componentRef.setInput('model', { mode: 'range', precision: 'minute', range: { layout: 'compact' } });
    fixture.detectChanges();
    expect(fixture.nativeElement.classList.contains('date-input-host--range-compact')).toBe(false);
    expect(fixture.nativeElement.querySelector('.date-input--with-time')).toBeTruthy();
  });

  it('keeps the time toggle, its accessible state and the form disabled state in sync', () => {
    const fixture = TestBed.createComponent(DateInputComponent);
    fixture.componentRef.setInput('model', { mode: 'time' });
    fixture.detectChanges();
    const button: HTMLButtonElement = fixture.nativeElement.querySelector('.date-input__toggle');
    expect(button.getAttribute('aria-pressed')).toBe('false');
    fixture.componentInstance['setPickerOpen']('time', true);
    fixture.detectChanges();
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(button.textContent).toContain('close');
    fixture.componentInstance.setDisabledState(true);
    fixture.detectChanges();
    expect(button.disabled).toBe(true);
    fixture.componentInstance.setDisabledState(false);
    fixture.detectChanges();
    expect(button.disabled).toBe(false);
  });
});
