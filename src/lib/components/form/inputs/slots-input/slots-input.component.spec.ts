import { TestBed } from '@angular/core/testing';
import { SlotsInputComponent } from './slots-input.component';

describe('SlotsInputComponent standalone schedules', () => {
  beforeEach(() => {
    vi.stubGlobal('matchMedia', (media: string) => ({media, matches: false,
      addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}}));
  });
  afterEach(() => { TestBed.resetTestingModule(); vi.unstubAllGlobals(); });

  it('keeps the summary menu stable until slots, access or schedule change', () => {
    const fixture = TestBed.createComponent(SlotsInputComponent);
    const input = fixture.componentInstance;
    fixture.componentRef.setInput('config', { frequency: 'Weekly', startAtIso: '2027-01-03T10:00:00Z' });
    fixture.detectChanges();
    const base = { id: 'a', startAt: '2027-01-03T10:00:00Z' };
    input.writeValue([base, { id: 'a-override-1', startAt: '2027-01-10T11:00:00Z', overrideDate: '2027-01-10' }]);
    fixture.detectChanges();
    const [row] = input['summaryRows'];
    expect(row.meta).toContain('1 override');
    expect(row.menu?.trigger).toMatchObject({ palette: 'cyan', counter: 1 });
    expect(row.menu?.items.find(item => item.id === 'override')?.counter).toMatchObject({ value: 1 });
    fixture.detectChanges();
    expect(input['summaryRows'][0]).toBe(row);
    input.setDisabledState(true);
    expect(input['summaryRows'][0].menu).toBeNull();
    input.setDisabledState(false);
    input.writeValue([base]);
    expect(input['summaryRows'][0].menu?.trigger).toMatchObject({ counter: null });
    fixture.componentRef.setInput('config', { frequency: 'Daily', startAtIso: base.startAt });
    fixture.detectChanges();
    expect(input['summaryRows'][0].tone).toBe('green');
  });

  it('keeps explicit read-only access when Angular re-enables the form', () => {
    const fixture = TestBed.createComponent(SlotsInputComponent);
    const input = fixture.componentInstance;
    fixture.componentRef.setInput('config', { frequency: 'Weekly' });
    fixture.componentRef.setInput('readOnly', true);
    fixture.detectChanges();
    input.setDisabledState(true);
    input.setDisabledState(false);
    input.openScheduleEditor();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.event-slots-enable-btn')).toBeNull();
    expect(input['showSchedulePopup']).toBe(false);
    fixture.componentRef.setInput('readOnly', false);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.event-slots-enable-btn')).not.toBeNull();
  });

  it.each(['Monthly', 'Quarterly', 'Yearly'])('saves a %s task schedule without event slot rows', async frequency => {
    const fixture = TestBed.createComponent(SlotsInputComponent);
    const scheduleChange = vi.fn();
    fixture.componentRef.setInput('config', {scheduleOnly: true, frequency,
      frequencyOptions: ['One-time', 'Monthly', 'Quarterly', 'Yearly'],
      startAtIso: '2026-10-12T10:00:00Z', scheduleChange});
    fixture.detectChanges();
    fixture.componentInstance.openScheduleEditor(); fixture.detectChanges();
    await fixture.whenStable(); fixture.detectChanges();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('[aria-label="schedule.add.aria"]')).not.toBeNull();
    });
    const save = fixture.nativeElement.querySelector('[aria-label="schedule.add.aria"]') as HTMLButtonElement;
    expect(save).not.toBeNull(); save.click(); fixture.detectChanges();
    expect(scheduleChange).toHaveBeenCalledExactlyOnceWith({frequency, startAtIso:'2026-10-12T10:00:00.000Z'});
    expect(fixture.nativeElement.querySelector('app-popup')).toBeNull();
  });
  it('retains all month zodiac choices and the unknown-month default', () => {
    const fixture = TestBed.createComponent(SlotsInputComponent);
    const view = fixture.componentInstance as unknown as { scheduleMonthZodiac(value: string): { icon: string; palette: string } };
    const palettes = ['capricorn', 'aquarius', 'pisces', 'aries', 'taurus', 'gemini', 'cancer', 'leo', 'virgo', 'libra', 'scorpio', 'sagittarius'];
    const icons = ['♑', '♒', '♓', '♈', '♉', '♊', '♋', '♌', '♍', '♎', '♏', '♐'];
    palettes.forEach((palette, index) => expect(view.scheduleMonthZodiac(String(index + 1))).toMatchObject({ palette, icon: icons[index] }));
    for (const value of ['', '0', '13', '01', 'constructor']) {
      expect(view.scheduleMonthZodiac(value)).toEqual({ icon: 'calendar_month', palette: 'amber' });
    }
  });

});
