import { NG_VALUE_ACCESSOR } from '@angular/forms';
import { By } from '@angular/platform-browser';
import { TestBed } from '@angular/core/testing';
import { SlotsInputComponent, type SlotsInputConfig } from './slots-input.component';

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
    expect(fixture.nativeElement.querySelector('.event-slots-enable-btn button')).toBeNull();
    expect(input['showSchedulePopup']).toBe(false);
    fixture.componentRef.setInput('readOnly', false);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.event-slots-enable-btn button')).not.toBeNull();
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

  function setup(overrides: SlotsInputConfig = {}) {
    const fixture = TestBed.createComponent(SlotsInputComponent);
    const input = fixture.componentInstance;
    const change = vi.fn(), touched = vi.fn();
    let enabled = true, frequency = 'Daily';
    const frequencyChange = vi.fn((value: string) => { frequency = value; });
    const enabledChange = vi.fn((value: boolean) => { enabled = value; });
    const config: SlotsInputConfig = {
      startAtIso: '2026-03-20T08:30', endAtIso: '2028-07-01T10:00',
      enabled: () => enabled, enabledChange, frequency: () => frequency, frequencyChange, ...overrides
    };
    fixture.componentRef.setInput('config', config);
    fixture.detectChanges();
    input.registerOnChange(change);
    input.registerOnTouched(touched);
    const controls = () => input['flow']!.steps[0].controls;
    return { input, fixture, change, touched, config, controls, frequencyChange, enabledChange };
  }

  function menu(id: string, context?: string) {
    return { id, item: { id }, context, sourceEvent: new MouseEvent('click', { bubbles: true, cancelable: true }) };
  }

  it.each([
    { frequency: 'Weekly', draft: { weekday: '1' }, expected: '2026-03-23T12:15', tone: 'cyan',
      summary: 'Every Monday', fields: ['weekday', 'time'] },
    { frequency: 'Bi-weekly', draft: { weekday: '1' }, expected: '2026-03-23T12:15', tone: 'violet',
      summary: 'Every second Monday', fields: ['weekday', 'time'] },
    { frequency: 'Monthly', draft: { day: 4 }, expected: '2026-04-04T12:15', tone: 'amber',
      summary: 'Every month on day 4', fields: ['day', 'time'] },
    { frequency: 'Yearly', draft: { month: '3', day: 4 }, expected: '2027-03-04T12:15', tone: 'gold',
      summary: 'Every year on Mar 4', fields: ['month', 'day', 'time'] },
    { frequency: 'Daily', draft: {}, expected: '2026-03-20T12:15', tone: 'green',
      summary: 'Every day', fields: ['time'] },
    { frequency: 'Custom', draft: { startAt: '2026-04-01T12:15' }, expected: '2026-04-01T12:15', tone: 'blue',
      summary: 'Starts Apr 1', fields: ['startAt'] }
  ])('adds the first $frequency event occurrence from a local anchor and notifies the form', ({
    frequency, draft, expected, tone, summary, fields
  }) => {
    const { input, controls, change, touched, frequencyChange } = setup({ frequencyLabel: value => 'Every ' + value });
    input['onSlotSummaryAddSelect'](menu('unknown'));
    expect(input['showSchedulePopup']).toBe(false);
    const add = menu('add');
    input['onSlotSummaryAddSelect'](add);
    expect(add.sourceEvent.defaultPrevented).toBe(true);
    expect(input['popup']?.headerActions).toMatchObject([{ id: 'add-schedule', disabled: false }]);
    expect(controls()[0]).toMatchObject({ id: 'frequency', disabled: false });
    input['onScheduleFlowValueChange']({ ...input['scheduleFlowValue'], frequency, ...draft, time: '12:15' });
    expect(controls().map(control => control.id)).toEqual(['frequency', ...fields]);
    const confirm = menu('add-schedule');
    input['confirmSchedulePopup'](confirm);
    expect(confirm.sourceEvent.defaultPrevented).toBe(true);
    expect(frequencyChange).toHaveBeenCalledExactlyOnceWith(frequency);
    expect(change).toHaveBeenCalledExactlyOnceWith([{ id: 'slot-1', startAt: expected, closed: false, overrideDate: null }]);
    expect(touched).toHaveBeenCalled();
    expect(input['summaryRows'][0]).toMatchObject({ title: 'Slot 1', tone, meta: expect.stringContaining(summary) });
    expect(input['showSchedulePopup']).toBe(false);
    expect(input['popup']).toBeNull();
    expect(input['flow']).toBeNull();
  });

  it('updates the selectable date limits for month changes and clamps the day before computing a yearly occurrence', () => {
    const { input, controls, change } = setup({ frequency: 'Yearly' });
    input.openScheduleEditor();
    expect(controls()[1]).toMatchObject({ id: 'month', config: { items: expect.arrayContaining([
      expect.objectContaining({ id: '2', label: 'February', palette: 'aquarius' }),
      expect.objectContaining({ id: '12', label: 'December', palette: 'sagittarius' })
    ]) } });
    input['onScheduleFlowValueChange']({ frequency: 'Yearly', month: '2', day: 31, time: '13:45' });
    expect(input['scheduleFlowValue'].day).toBe(28);
    expect(controls()[2]).toMatchObject({ id: 'day', min: 1, max: 28 });
    input['onScheduleFlowValueChange']({ ...input['scheduleFlowValue'], month: '4', day: 31 });
    expect(controls()[2]).toMatchObject({ max: 30 });
    input['confirmSchedulePopup']();
    expect(change).toHaveBeenCalledWith([expect.objectContaining({ startAt: '2026-04-30T13:45' })]);
  });

  it('retains the selected frequency when editing a base slot, preserves overrides and isolates emitted objects', () => {
    const { input, change, controls, frequencyChange } = setup({ frequency: 'Weekly',
      labels: { scheduleEdit: 'Change the time', scheduleEditDescription: 'For the entire series' } });
    const original = { id: 'base', startAt: '2026-03-23T10:00', room: 'Main hall' };
    const closures = [24, 25].map(day => ({
      id: 'base-override-' + day, startAt: '', closed: true, overrideDate: '2026-03-' + day
    }));
    input.writeValue([original, ...closures]);
    expect(change).not.toHaveBeenCalled();
    const [row] = input['summaryRows'];
    expect(row.meta).toContain('2 overrides');
    expect(row.menu?.trigger?.counter).toBe(2);
    const override = vi.fn();
    input.overrideSelect.subscribe(override);
    input['onBaseSlotSummaryMenuSelect'](menu('override', row.key));
    expect(override).toHaveBeenCalledWith({ slotIndex: 0, slot: expect.objectContaining(original) });
    override.mock.calls[0][0].slot.startAt = 'stale';
    input['onBaseSlotSummaryMenuSelect'](menu('edit', row.key));
    expect(input['popup']).toMatchObject({ title: 'Change the time', subtitle: 'For the entire series',
      headerActions: [{ id: 'save-schedule', disabled: false }] });
    expect(controls()[0].disabled).toBe(true);
    expect(input['scheduleFlowValue'].time).toBe('10:00');
    input['onScheduleFlowValueChange']({ ...input['scheduleFlowValue'], frequency: 'Daily', time: '11:45' });
    expect(input['scheduleFlowValue'].frequency).toBe('Weekly');
    input['confirmSchedulePopup']();
    expect(frequencyChange).not.toHaveBeenCalled();
    expect(change).toHaveBeenCalledWith([
      expect.objectContaining({ ...original, startAt: '2026-03-23T11:45' }), ...closures
    ]);
    change.mock.calls[0][0][0].startAt = 'stale';
    expect(input['slotTemplates'][0].startAt).toBe('2026-03-23T11:45');
    expect(original.startAt).toBe('2026-03-23T10:00');
  });

  it('allocates a free slot ID after deleting an earlier row and does not steal the remaining overrides', () => {
    const { input, change } = setup({ frequency: 'Custom' });
    const retained = { id: 'slot-2', startAt: '2026-05-01T10:00' };
    const closure = { id: 'slot-2-override-a', startAt: '', closed: true, overrideDate: '2026-05-03' };
    input.writeValue([{ id: 'slot-1', startAt: '2026-04-01T08:00' }, retained, closure]);
    const stale = input['summaryRows'][0].key;
    input['onBaseSlotSummaryMenuSelect'](menu('delete', stale));
    expect(change).toHaveBeenCalledWith([expect.objectContaining(retained), closure]);
    input['onBaseSlotSummaryMenuSelect'](menu('delete', stale));
    expect(change).toHaveBeenCalledOnce();
    input.openScheduleEditor();
    expect(input['scheduleFlowValue'].startAt).toBe('2026-05-01T11:00');
    input['onScheduleFlowValueChange']({ frequency: 'Custom', startAt: '2026-05-02T14:00' });
    input['confirmSchedulePopup']();
    expect(change).toHaveBeenLastCalledWith([
      expect.objectContaining(retained), expect.objectContaining({ id: 'slot-3', startAt: '2026-05-02T14:00' }), closure
    ]);
    expect(input['summaryRows'].map(row => row.menu?.trigger?.counter)).toEqual([1, null]);
  });

  it('uses the rendered toggle, closes on Escape without emitting edits, and clears slots only when switched off', () => {
    const { fixture, input, change, enabledChange } = setup();
    input.writeValue([{ id: 'a', startAt: '2026-03-20T11:00' }]);
    fixture.detectChanges();
    const toggle: HTMLButtonElement = fixture.nativeElement.querySelector('.event-slots-enable-btn button');
    input.openScheduleEditor();
    const event = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });
    document.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(input['showSchedulePopup']).toBe(false);
    expect(change).not.toHaveBeenCalled();
    input.openScheduleEditor();
    toggle.click();
    fixture.detectChanges();
    expect(enabledChange).toHaveBeenCalledWith(false);
    expect(change).toHaveBeenCalledExactlyOnceWith([]);
    expect(input['showSchedulePopup']).toBe(false);
    expect(fixture.nativeElement.querySelector('.event-slots-panel-body')).toBeNull();
    toggle.click();
    fixture.detectChanges();
    expect(enabledChange).toHaveBeenLastCalledWith(true);
    expect(fixture.nativeElement.querySelector('.event-slots-summary-empty')).not.toBeNull();
    expect(change).toHaveBeenCalledOnce();
  });

  it('reacts to getter-driven window changes, trimming starts and blocking confirmation after the form is disabled', () => {
    let end = '2026-03-20T18:00';
    const { input, fixture, change, enabledChange } = setup({ endAtIso: () => end });
    input.writeValue([{ id: 'early', startAt: '2026-03-19T13:00' }, { id: 'late', startAt: '2026-03-20T16:30' }]);
    expect(input['slotTemplates'][0].startAt).toBe('2026-03-20T08:30');
    expect(change).not.toHaveBeenCalled();
    end = '2026-03-20T15:00';
    fixture.detectChanges();
    expect(change).toHaveBeenCalledWith([
      expect.objectContaining({ id: 'early', startAt: '2026-03-20T08:30' }),
      expect.objectContaining({ id: 'late', startAt: '2026-03-20T14:59' })
    ]);
    change.mockClear();
    input.openScheduleEditor();
    input.setDisabledState(true);
    input.setDisabledState(true);
    expect(input['popup']?.headerActions).toMatchObject([{ disabled: true }]);
    input['confirmSchedulePopup']();
    input['removeBaseSlotFromPanel'](0);
    input['toggleSlotsEnabled']();
    expect(enabledChange).not.toHaveBeenCalled();
    expect(change).not.toHaveBeenCalled();
    expect(input['summaryRows'].every(row => !row.menu)).toBe(true);
  });

  it.each([
    ['Daily', '2026-03-25T23:58'], ['Weekly', '2026-03-29T23:58'], ['Bi-weekly', '2026-04-05T23:58'],
    ['Monthly', '2026-03-31T23:58'], ['Yearly', '2026-12-31T23:58'], ['Custom', '2028-07-01T09:59']
  ])('clamps a %s override within its interval while leaving a closed exception alone', (frequency, last) => {
    const { input, change } = setup({ frequency });
    const closed = { id: 'a-override-2', startAt: '', closed: true, overrideDate: '2026-03-26' };
    input.writeValue([
      { id: 'a', startAt: '2026-03-20T12:00' },
      { id: 'a-override-1', startAt: '2030-01-01T12:00', overrideDate: '2026-03-25' }, closed
    ]);
    expect(input['slotTemplates'][1]).toMatchObject({ startAt: last, overrideDate: '2026-03-25' });
    expect(input['slotTemplates'][2]).toEqual(closed);
    expect(input['summaryRows']).toHaveLength(1);
    expect(change).not.toHaveBeenCalled();
  });

  it('supports consumer frequency choices, generated rows and an incomplete standalone draft', () => {
    const scheduleChange = vi.fn();
    const { fixture, input, config, controls } = setup({ frequency: 'One-time', enabled: true,
      frequencyOptions: () => ['One-time', 'weekly', 'Weekly', 'Annual'] });
    input.openScheduleEditor();
    expect(input['scheduleFlowValue'].frequency).toBe('Weekly');
    expect(controls()[0].config).toMatchObject({ items: [{ id: 'Weekly' }, { id: 'Yearly' }] });
    input['closeSchedulePopup']();
    fixture.componentRef.setInput('config', { ...config, scheduleOnly: true, scheduleChange });
    fixture.detectChanges();
    input.openScheduleEditor();
    input['onScheduleFlowValueChange']({ startAt: 'invalid', frequency: 'One-time' });
    input['confirmSchedulePopup']();
    expect(scheduleChange).not.toHaveBeenCalled();
    expect(input['showSchedulePopup']).toBe(true);
    input['closeSchedulePopup']();
    fixture.componentRef.setInput('config', { ...config, generated: true });
    fixture.detectChanges();
    input.openScheduleEditor();
    input['addBaseSlotFromPanel']();
    expect(input['showSchedulePopup']).toBe(false);
  });

  async function editor(fixture: ReturnType<typeof setup>['fixture']) {
    fixture.detectChanges();
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host.querySelector('app-popup .ui-popup__close')).not.toBeNull();
    });
    function update(value: unknown) {
      fixture.debugElement.query(By.css('app-form-flow')).triggerEventHandler('ngModelChange', value);
      fixture.detectChanges();
    }
    function click(selector: string) {
      host.querySelector<HTMLButtonElement>(selector)!.click();
      fixture.detectChanges();
    }
    return { host, update, click };
  }

  it('cancels the schedule through the popup close action and leaves Escape available to the parent', async () => {
    const { fixture, input, change, frequencyChange } = setup({ frequency: 'Monthly' });
    input.openScheduleEditor();
    const { host, click, update } = await editor(fixture);
    update({ frequency: 'Monthly', day: 26, time: '10:00' });
    click('app-popup .ui-popup__close');
    expect(host.querySelector('app-popup')).toBeNull();
    const escape = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });
    document.dispatchEvent(escape);
    expect(escape.defaultPrevented).toBe(false);
    expect(change).not.toHaveBeenCalled();
    expect(frequencyChange).not.toHaveBeenCalled();
  });

  it('edits the second occurrence in the current month and keeps the remaining rows unchanged', async () => {
    const { fixture, input, change } = setup({ frequency: 'Monthly' });
    const first = { id: 'first', startAt: '2026-03-22T11:00' };
    const second = { id: 'second', startAt: '2026-03-24T11:00' };
    input.writeValue([first, second]);
    fixture.detectChanges();
    const row = fixture.debugElement.queryAll(By.css('app-text-card'))[1];
    const outlet = fixture.debugElement.query(By.css('app-menu-outlet'));
    outlet.triggerEventHandler('itemSelect', menu('edit', row.componentInstance.menu.context));
    const { click, update } = await editor(fixture);
    update({ frequency: 'Monthly', day: 26, time: '17:15' });
    click('[aria-label="schedule.save.aria"]');
    expect(change).toHaveBeenCalledExactlyOnceWith([
      expect.objectContaining(first), expect.objectContaining({ id: 'second', startAt: '2026-03-26T17:15' })
    ]);
    expect(second.startAt).toBe('2026-03-24T11:00');
  });

  it('saves an edit by slot identity after a parent refresh moves that row and updates its metadata', async () => {
    const { fixture, input, change, frequencyChange } = setup({ frequency: 'Monthly' });
    const first = { id: 'one', startAt: '2026-03-22T11:00' };
    const selected = { id: 'two', startAt: '2026-03-24T11:00', room: 'Main hall' };
    const closed = { id: 'two-override-1', startAt: '', closed: true, overrideDate: '2026-04-24' };
    input.writeValue([first, selected, closed]);
    fixture.detectChanges();
    const card = fixture.debugElement.queryAll(By.css('app-text-card'))[1];
    fixture.debugElement.query(By.css('app-menu-outlet')).triggerEventHandler('itemSelect',
      menu('edit', card.componentInstance.menu.context));
    const { update, click } = await editor(fixture);
    update({ frequency: 'Monthly', day: 26, time: '17:15' });
    const moved = { ...selected, room: 'Library' };
    input.writeValue([moved, first, closed]);
    fixture.detectChanges();
    click('[aria-label="schedule.save.aria"]');
    expect(change).toHaveBeenCalledExactlyOnceWith([
      expect.objectContaining({ ...moved, startAt: '2026-03-26T17:15' }), expect.objectContaining(first), closed
    ]);
    expect(frequencyChange).not.toHaveBeenCalled();
    expect(moved.startAt).toBe(selected.startAt);
  });

  it.each(['removed', 'replaced', 'cleared'])('does not save a stale edit when the host has %s the selected slot', async mode => {
    const { fixture, input, change, frequencyChange } = setup({ frequency: 'Daily' });
    const first = { id: 'one', startAt: '2026-03-20T10:00' };
    const selected = { id: 'two', startAt: '2026-03-20T11:00' };
    input.writeValue([first, selected]);
    fixture.detectChanges();
    const card = fixture.debugElement.queryAll(By.css('app-text-card'))[1];
    fixture.debugElement.query(By.css('app-menu-outlet')).triggerEventHandler('itemSelect',
      menu('edit', card.componentInstance.menu.context));
    const { host, update, click } = await editor(fixture);
    update({ frequency: 'Daily', time: '16:00' });
    const current = mode === 'replaced' ? [first, { ...selected, id: 'three' }] : mode === 'removed' ? [first] : [];
    input.writeValue(current);
    fixture.detectChanges();
    if (host.querySelector('[aria-label="schedule.save.aria"]')) click('[aria-label="schedule.save.aria"]');
    expect(change).not.toHaveBeenCalled();
    expect(frequencyChange).not.toHaveBeenCalled();
    expect(host.querySelectorAll('app-text-card')).toHaveLength(current.length);
  });

  it('rejects stale override requests when the form becomes read-only and accepts a fresh one afterwards', () => {
    const { fixture, input, change } = setup();
    input.writeValue([{ id: 'base', startAt: '2026-03-20T14:00' }]);
    fixture.detectChanges();
    const override = vi.fn();
    input.overrideSelect.subscribe(override);
    const context = fixture.debugElement.query(By.css('app-text-card')).componentInstance.menu.context;
    const outlet = fixture.debugElement.query(By.css('app-menu-outlet'));
    fixture.componentRef.setInput('disabled', true);
    fixture.detectChanges();
    outlet.triggerEventHandler('itemSelect', menu('override', context));
    expect(override).not.toHaveBeenCalled();
    fixture.componentRef.setInput('disabled', false);
    fixture.detectChanges();
    outlet.triggerEventHandler('itemSelect', menu('override', context));
    expect(override).toHaveBeenCalledExactlyOnceWith({
      slot: expect.objectContaining({ id: 'base', startAt: '2026-03-20T14:00' }), slotIndex: 0
    });
    expect(change).not.toHaveBeenCalled();
  });

  it('uses the current local time without an event window and lets the user choose a specific time', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 2, 20, 10, 0));
    try {
      const { fixture, input, change, frequencyChange } = setup({
        startAtIso: () => null, endAtIso: () => undefined, frequency: 'One-time', frequencyOptions: ['One-time']
      });
      input.writeValue(null);
      input.openScheduleEditor();
      const { click, update } = await editor(fixture);
      update({ frequency: 'One-time', startAt: '2026-03-20T10:35', time: '10:35' });
      click('[aria-label="schedule.add.aria"]');
      expect(frequencyChange).toHaveBeenCalledExactlyOnceWith('Custom');
      expect(change).toHaveBeenCalledExactlyOnceWith([
        expect.objectContaining({ id: 'slot-1', startAt: '2026-03-20T10:35' })
      ]);
    } finally { vi.useRealTimers(); }
  });

  it('preserves a consumer’s closed date and allocates an ID for an unsaved slot after deleting its neighbour', () => {
    const { fixture, input, change } = setup({ normalizeTemplates: items => items.map(item => ({ ...item })) });
    const closed = { id: 'closed', closed: true, overrideDate: '2026-03-24', startAt: '' };
    input.writeValue([{ id: 'old', startAt: '2026-03-20T12:00' }, { id: '', startAt: '' }, closed]);
    fixture.detectChanges();
    const rows = fixture.debugElement.queryAll(By.css('app-text-card'));
    expect(rows).toHaveLength(2);
    fixture.debugElement.query(By.css('app-menu-outlet')).triggerEventHandler('itemSelect',
      menu('delete', rows[0].componentInstance.menu.context));
    expect(change).toHaveBeenCalledExactlyOnceWith([
      expect.objectContaining({ id: 'slot-1', startAt: '2026-03-20T08:30' }), closed
    ]);
  });

  it.each([
    { frequency: 'Weekly', endAt: '2026-03-25T10:00', expected: '2026-03-25T09:59' },
    { frequency: 'Custom', endAt: '2026-03-25T12:15', expected: '2026-03-25T12:14' }
  ])('moves only the $frequency override inside a shortened event window', ({ frequency, endAt, expected }) => {
    const { fixture, input, change, touched, config } = setup({ frequency, endAtIso: '2026-03-29T15:00' });
    const base = { id: 'a', startAt: '2026-03-20T11:00' };
    const override = { id: 'a-override-1', startAt: '2026-03-25T14:00', overrideDate: '2026-03-25' };
    input.writeValue([base, override]);
    fixture.detectChanges();
    expect(change).not.toHaveBeenCalled();
    fixture.componentRef.setInput('config', { ...config, endAtIso: endAt });
    fixture.detectChanges();
    fixture.detectChanges();
    expect(change).toHaveBeenCalledExactlyOnceWith([
      expect.objectContaining(base), expect.objectContaining({ ...override, startAt: expected })
    ]);
    expect(touched).toHaveBeenCalledTimes(1);
    expect(override.startAt).toBe('2026-03-25T14:00');
  });

  it('keeps the final minute available for a daily override when the event start moves to 23:59', () => {
    const { fixture, input, config, change, touched } = setup({
      frequency: 'Daily', startAtIso: '2026-03-20T08:30', endAtIso: '2026-03-26T18:00'
    });
    const base = { id: 'evening', startAt: '2026-03-20T23:59' };
    const override = { id: 'evening-override-1', startAt: '2026-03-24T23:00', overrideDate: '2026-03-24' };
    const closed = { id: 'evening-override-2', startAt: '', overrideDate: '2026-03-25', closed: true };
    input.writeValue([base, override, closed]);
    fixture.detectChanges();
    expect(change).not.toHaveBeenCalled();
    fixture.componentRef.setInput('config', { ...config, startAtIso: '2026-03-20T23:59' });
    fixture.detectChanges();
    expect(change).toHaveBeenCalledExactlyOnceWith([
      expect.objectContaining(base), expect.objectContaining({ ...override, startAt: '2026-03-24T23:59' }), closed
    ]);
    expect(touched).toHaveBeenCalledOnce();
    expect(fixture.debugElement.query(By.css('app-text-card')).componentInstance.meta).toContain('2 overrides');
    expect(override.startAt).toBe('2026-03-24T23:00');
  });

  it('does not count unassigned overrides against incomplete imported base slots', () => {
    const {fixture, input} = setup({normalizeTemplates: items => items.map(item => ({...item}))});
    input.writeValue(JSON.parse(`[
      {"startAt":"2026-03-20T10:00"},
      {"id":"base","startAt":"2026-03-20T11:00"},
      {"overrideDate":"2026-03-22","startAt":"2026-03-22T11:00"},
      {"id":"base-override-sun","overrideDate":"2026-03-29","startAt":"2026-03-29T11:00"}
    ]`));
    fixture.detectChanges();
    const rows = fixture.debugElement.queryAll(By.css('app-text-card'));
    expect(rows.map(row => row.componentInstance.menu.trigger.counter)).toEqual([null, 1]);
  });

  it('uses the event window for a draft whose custom normalizer preserves an incomplete override date', () => {
    const { fixture, input, config, change } = setup({
      frequency: 'Custom', normalizeTemplates: items => items.map(item => ({ ...item }))
    });
    const draft = { id: 'draft', startAt: '2026-03-20T09:00', overrideDate: '2026-03-__' };
    input.writeValue([draft]);
    fixture.detectChanges();
    expect(change).not.toHaveBeenCalled();
    fixture.componentRef.setInput('config', { ...config, startAtIso: '2026-03-20T12:30' });
    fixture.detectChanges();
    expect(change).toHaveBeenCalledExactlyOnceWith([{ ...draft, startAt: '2026-03-20T12:30' }]);
    const card = fixture.debugElement.query(By.css('app-text-card')).componentInstance;
    expect(card.menu.trigger.counter).toBeNull();
    expect(card.meta).not.toContain('override');
  });

  it.each([
    { label: 'cleared form', value: null, startAt: '2026-03-20T08:30' },
    { label: 'incomplete date', value: { frequency: 'Custom', startAt: '2026-__-__', time: '13:15' }, startAt: '2026-03-20T13:15' }
  ])('uses the event date for a $label and preserves a valid time', async ({ value, startAt }) => {
    const { fixture, input, change } = setup({ frequency: 'Custom', frequencyOptions: ['Custom'] });
    input.openScheduleEditor();
    const { click, update } = await editor(fixture);
    update(value);
    click('[aria-label="schedule.add.aria"]');
    expect(change).toHaveBeenCalledExactlyOnceWith([expect.objectContaining({ startAt })]);
  });

  it('ignores a stale delete action after the parent replaces the slot at the same row', () => {
    const { fixture, input, change, touched } = setup();
    input.writeValue([{ id: 'first', startAt: '2026-03-20T10:00' }]);
    fixture.detectChanges();
    const context = () => fixture.debugElement.query(By.css('app-text-card')).componentInstance.menu.context;
    const previous = context();
    input.writeValue([{ id: 'replacement', startAt: '2026-03-20T11:00' }]);
    fixture.detectChanges();
    const current = context();
    expect(current).not.toBe(previous);
    const outlet = fixture.debugElement.query(By.css('app-menu-outlet'));
    const stale = menu('delete', previous);
    outlet.triggerEventHandler('itemSelect', stale);
    expect(stale.sourceEvent.defaultPrevented).toBe(false);
    expect(change).not.toHaveBeenCalled();
    expect(touched).not.toHaveBeenCalled();
    const fresh = menu('delete', current);
    outlet.triggerEventHandler('itemSelect', fresh);
    expect(fresh.sourceEvent.defaultPrevented).toBe(true);
    expect(change).toHaveBeenCalledExactlyOnceWith([]);
  });

  it('lets a standalone schedule use the registered accessor and clear all rows through its toggle', () => {
    const fixture = TestBed.createComponent(SlotsInputComponent);
    const [accessor] = fixture.debugElement.injector.get(NG_VALUE_ACCESSOR);
    expect(accessor).toBe(fixture.componentInstance);
    let enabled = true;
    const enabledChange = vi.fn((value: boolean) => { enabled = value; });
    fixture.componentRef.setInput('config', { frequency: 'Weekly', enabled: () => enabled, enabledChange });
    fixture.detectChanges();
    accessor.writeValue([{ id: 'one', startAt: '2026-03-20T13:00' }]);
    fixture.detectChanges();
    const host: HTMLElement = fixture.nativeElement;
    expect(host.querySelectorAll('app-text-card')).toHaveLength(1);
    host.querySelector<HTMLButtonElement>('.event-slots-enable-btn button')!.click();
    fixture.detectChanges();
    expect(enabledChange).toHaveBeenCalledExactlyOnceWith(false);
    expect(host.querySelector('.event-slots-panel-body')).toBeNull();
    host.querySelector<HTMLButtonElement>('.event-slots-enable-btn button')!.click();
    fixture.detectChanges();
    expect(host.querySelector('.event-slots-summary-empty')).not.toBeNull();
  });

  it('shows the seven weekday choices for the first supported recurrence and uses their calendar values', async () => {
    const { input, fixture, change, frequencyChange } = setup({
      frequency: 'One-time', frequencyOptions: ['One-time', 'Weekly', 'Custom']
    });
    input.openScheduleEditor();
    const { click, update } = await editor(fixture);
    const flow = fixture.debugElement.query(By.css('app-form-flow')).componentInstance;
    const items = flow.model.steps[0].controls[1].config.items;
    expect(items.map((item: { value: string; label: string; icon: string; palette: string }) =>
      [item.value, item.label, item.icon, item.palette])).toEqual([
      ['0', 'Sunday', 'wb_sunny', 'gold'], ['1', 'Monday', 'work_history', 'blue'],
      ['2', 'Tuesday', 'bolt', 'orange'], ['3', 'Wednesday', 'calendar_view_week', 'cyan'],
      ['4', 'Thursday', 'explore', 'violet'], ['5', 'Friday', 'celebration', 'pink'],
      ['6', 'Saturday', 'weekend', 'teal']
    ]);
    update({ frequency: 'Weekly', weekday: items[0].value, time: '10:30' });
    click('[aria-label="schedule.add.aria"]');
    expect(frequencyChange).toHaveBeenCalledExactlyOnceWith('Weekly');
    expect(change).toHaveBeenCalledExactlyOnceWith([expect.objectContaining({ startAt: '2026-03-22T10:30' })]);
  });

  it('keeps an unresolved slot pending until the host supplies a time, ignoring unrelated menu actions', () => {
    let pending = true;
    const { fixture, input, change, touched } = setup({
      normalizeTemplates: items => items.map(item => pending ? { ...item, startAt: '' } : { ...item }),
      labels: { slotsTimePending: 'Not scheduled' }
    });
    input.writeValue([{ id: 'pending', startAt: '' }]);
    fixture.componentRef.setInput('popupZIndex', 3600);
    fixture.detectChanges();
    const outlet = fixture.debugElement.query(By.css('app-menu-outlet'));
    const row = () => fixture.debugElement.query(By.css('app-text-card')).componentInstance;
    expect(row().meta).toBe('Not scheduled');
    const event = menu('help', row().menu.context);
    outlet.triggerEventHandler('itemSelect', event);
    expect(event.sourceEvent.defaultPrevented).toBe(true);
    expect(change).not.toHaveBeenCalled();
    expect(touched).not.toHaveBeenCalled();
    pending = false;
    input.writeValue([{ id: 'pending', startAt: '2026-03-20T11:00' }]);
    fixture.detectChanges();
    expect(row().meta).toContain('Every day');
  });
});
