import { TestBed } from '@angular/core/testing';
import { UI_TRANSLATIONS } from '@fssrepository/myscoutee-components/foundation';
import { MatDatepicker } from '@angular/material/datepicker';
import { By } from '@angular/platform-browser';
import { DateInputComponent, type DateInputModel } from './date-input.component';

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

  function setup(model: DateInputModel) {
    const fixture = TestBed.createComponent(DateInputComponent);
    const input = fixture.componentInstance;
    const change = vi.fn(), touched = vi.fn();
    input.registerOnChange(change);
    input.registerOnTouched(touched);
    fixture.componentRef.setInput('model', model);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const edit = (index:number, value: Date | null) => {
      fixture.debugElement.queryAll(By.css('input'))[index].triggerEventHandler('ngModelChange', value);
      fixture.detectChanges();
    };
    return {fixture, input, host, change, touched, edit};
  }

  it('combines the two controls in local time and clears the value when the date is removed', () => {
    const {input,fixture,host,change,edit,touched} = setup({
      precision:'minute',field:{label:'Arrival',required:true},timeOpenOnClick:false,
      meta:{label:'Status',emptyLabel:'Tentative',icon:'?',palette:'teal'}
    });
    input.writeValue('2026-03-04T10:12');
    fixture.detectChanges();
    expect(host.querySelector('.date-input__label')?.textContent).toContain('Arrival*');
    expect(host.querySelector('.date-input__meta-label')?.textContent).toBe('Status');
    expect(host.querySelector('.date-input__meta-badge--teal')?.textContent).toContain('Tentative');
    expect(change).not.toHaveBeenCalled();
    edit(1,new Date(2026,1,1,17,25));
    edit(0,new Date(2026,3,7));
    edit(0,null);
    expect(change.mock.calls.map(([value]) => value)).toEqual(['2026-03-04T17:25','2026-04-07T17:25','']);
    expect(touched).toHaveBeenCalledTimes(3);
  });

  it('holds a typed date until blur and keeps the resulting ISO day between the inclusive boundaries', async () => {
    const {fixture,host,change,touched} = setup({updateOn:'blur',valueFormat:'iso-date',
      field:{label:'Arrival',min:new Date(2026,2,1,12),max:'2026-03-31'}});
    await fixture.whenStable();
    const field = host.querySelector('input')!;
    for (const [typed,expected] of [['2026/02/25','2026-03-01'],['2026/03/06','2026-03-06'],['2026/04/12','2026-03-31']]) {
      change.mockClear();
      field.value = typed;
      field.dispatchEvent(new Event('input',{bubbles:true}));
      expect(change).not.toHaveBeenCalled();
      field.dispatchEvent(new Event('blur'));
      fixture.detectChanges();
      await fixture.whenStable();
      expect(change).toHaveBeenCalledExactlyOnceWith(expected);
    }
    expect(touched).toHaveBeenCalled();
  });

  it('changes the horoscope badge as the model is loaded and cleared without emitting a form edit', () => {
    const {fixture,input,host,change} = setup({formatWhileTyping:true,meta:{kind:'horoscope',emptyLabel:'Not set'}});
    expect(host.querySelector('input')?.getAttribute('inputmode')).toBe('numeric');
    expect(host.querySelector('.date-input__meta-badge--blue')?.textContent).toContain('Not set');
    input.writeValue('1990-08-03');
    fixture.detectChanges();
    expect(host.querySelector('.date-input__meta-badge--leo')?.textContent).toContain('♌');
    input.writeValue(undefined);
    fixture.detectChanges();
    expect(host.querySelector('.date-input__meta-badge--blue')?.textContent).toContain('Not set');
    expect(change).not.toHaveBeenCalled();
  });

  it('parses valid local times, discards invalid hours and minutes, and emits empty when cleared', () => {
    const {input,host,edit,change,touched} = setup({mode:'time',field:{label:'Opening',required:true}});
    expect(host.querySelector('.date-input__label strong')?.textContent).toBe('*');
    input.writeValue(' 8:09 ');
    expect(input['singleTimeValue']?.getHours()).toBe(8);
    expect(input['singleTimeValue']?.getMinutes()).toBe(9);
    for (const invalid of ['24:00','23:60','8:3','',null]) {
      input.writeValue(invalid);
      expect(input['singleTimeValue']).toBeNull();
    }
    expect(change).not.toHaveBeenCalled();
    edit(0,new Date(2026,1,2,0,5));
    edit(0,null);
    expect(change.mock.calls).toEqual([['00:05'],['']]);
    expect(touched).toHaveBeenCalledTimes(2);
  });

  it('preserves a usable hour inside minute bounds and clears both ends when the start is removed', () => {
    const {input,host,edit,change} = setup({mode:'range',precision:'minute',range:{
      start:{required:true},end:{required:true},bounds:{start:'2026-04-04T09:00',end:'2026-04-04T17:00'}
    }});
    input.writeValue(null);
    expect(host.querySelectorAll('.date-input__label strong')).toHaveLength(2);
    edit(0,new Date(2026,3,3));
    expect(change).toHaveBeenLastCalledWith({startAt:'2026-04-04T09:00',endAt:'2026-04-04T10:00',precision:'minute'});
    edit(1,new Date(2026,3,4,11,45));
    expect(change).toHaveBeenLastCalledWith({startAt:'2026-04-04T11:45',endAt:'2026-04-04T12:45',precision:'minute'});
    edit(3,new Date(2026,3,4,18,30));
    expect(change).toHaveBeenLastCalledWith({startAt:'2026-04-04T11:45',endAt:'2026-04-04T17:00',precision:'minute'});
    edit(0,new Date(2026,3,6));
    expect(change).toHaveBeenLastCalledWith({startAt:'2026-04-04T16:00',endAt:'2026-04-04T17:00',precision:'minute'});
    edit(0,null);
    expect(change).toHaveBeenLastCalledWith({startAt:'',endAt:'',precision:'minute'});
  });

  it('keeps a minute range inside an upper bound even without a lower bound', () => {
    const {edit,change} = setup({mode:'range',precision:'minute',range:{end:{max:'2026-04-04T17:00'}}});
    edit(0,new Date(2026,3,4,16,45));
    expect(change).toHaveBeenLastCalledWith({startAt:'2026-04-04T16:45',endAt:'2026-04-04T17:00',precision:'minute'});
    edit(1,new Date(2026,3,4,17));
    expect(change).toHaveBeenLastCalledWith({startAt:'2026-04-04T16:00',endAt:'2026-04-04T17:00',precision:'minute'});
  });

  it('supports reverse ranges and allows the end picker to use its own minimum', () => {
    const {input,change,edit} = setup({mode:'range',valueFormat:'iso-date',range:{
      allowEndBeforeStart:true,end:{min:'2026-05-01',max:new Date(Number.NaN)}
    }});
    input.writeValue({startAt:'2026-05-10',endAt:'2026-05-12',precision:'date'});
    edit(1,new Date(2026,4,7));
    expect(change).toHaveBeenLastCalledWith({startAt:'2026-05-10',endAt:'2026-05-07',precision:'date'});
    expect(input['view'].endMin).toEqual(new Date(2026,4,1));
    expect(input['view'].endMax).toBeNull();
  });

  it('does not publish an incomplete compact selection in either order', () => {
    const {edit,change} = setup({mode:'range',range:{layout:'compact'}});
    edit(1,new Date(2026,4,7));
    edit(0,new Date(2026,4,2));
    edit(1,null);
    expect(change).not.toHaveBeenCalled();
  });

  it.each(['single','range','time'] as const)('ignores late %s edits while disabled by the form', mode => {
    const {input,change,edit,touched,host} = setup({mode});
    input.setDisabledState(true);
    edit(0,new Date(2026,4,3));
    expect(host.querySelector('button')!.disabled).toBe(true);
    expect(change).not.toHaveBeenCalled();
    expect(touched).not.toHaveBeenCalled();
  });

  it.each([
    {model:{precision:'minute'},keys:['single-date','single-time']},
    {model:{mode:'range',precision:'minute'},keys:['start-date','start-time','end-date','end-time']},
    {model:{mode:'range',range:{layout:'compact'}},keys:['range-date']},
    {model:{mode:'time'},keys:['time']}
  ] as const)('tracks the active date or time toggle for $keys', ({model,keys}) => {
    const {fixture,input,host} = setup(model);
    const buttons = host.querySelectorAll<HTMLButtonElement>('.date-input__toggle');
    keys.forEach((key,i) => {
      input['setPickerOpen'](key,true);
      fixture.detectChanges();
      expect(buttons[i].getAttribute('aria-pressed')).toBe('true');
      expect(buttons[i].textContent).toContain('close');
      input['setPickerOpen'](key,false);
      fixture.detectChanges();
      expect(buttons[i].getAttribute('aria-pressed')).toBe('false');
    });
  });

  it('uses the material picker toggle without submitting or bubbling to the owner', () => {
    const {fixture,host} = setup({});
    const picker:MatDatepicker<Date> = fixture.debugElement.query(By.directive(MatDatepicker)).componentInstance;
    const open = vi.spyOn(picker,'open').mockImplementation(() => undefined);
    const close = vi.spyOn(picker,'close').mockImplementation(() => undefined);
    const parentClick = vi.fn();
    host.addEventListener('click',parentClick);
    const button = host.querySelector('button')!;
    const event = new MouseEvent('click',{bubbles:true,cancelable:true});
    button.dispatchEvent(event);
    expect(open).toHaveBeenCalledOnce();
    expect(event.defaultPrevented).toBe(true);
    expect(parentClick).not.toHaveBeenCalled();
    picker.openedStream.emit();
    fixture.detectChanges();
    button.click();
    expect(close).toHaveBeenCalledOnce();
    expect(open).toHaveBeenCalledOnce();
  });

  it('switches between configured and unlabelled metadata without altering the selected date', () => {
    const { fixture, input, host, change } = setup({
      meta: { label: 'Zone', emptyLabel: 'Local', icon: '⌚', palette: 'teal' }
    });
    input.writeValue('2026-03-16');
    fixture.detectChanges();
    expect(host.querySelector('.date-input__meta-label')?.textContent).toBe('Zone');
    expect(host.querySelector('.date-input__meta-icon')?.textContent).toBe('⌚');
    expect(host.querySelector('.date-input__meta-badge--teal')?.textContent).toContain('Local');
    fixture.componentRef.setInput('model', { meta: {} });
    fixture.detectChanges();
    expect(host.querySelector('.date-input__meta-label')).toBeNull();
    expect(host.querySelector('.date-input__meta-icon')).toBeNull();
    expect(host.querySelector('.date-input__meta-badge--blue')?.textContent?.trim()).toBe('');
    fixture.componentRef.setInput('model', { meta: { kind: 'horoscope' } });
    fixture.detectChanges();
    expect(host.querySelector('.date-input__meta-badge--pisces')).not.toBeNull();
    expect(change).not.toHaveBeenCalled();
  });

  it('ignores a pending picker click when the parent disables the field after rendering', () => {
    const { fixture, input, host, change, touched } = setup({});
    const picker: MatDatepicker<Date> = fixture.debugElement.query(By.directive(MatDatepicker)).componentInstance;
    const open = vi.spyOn(picker, 'open').mockImplementation(() => undefined);
    const button = host.querySelector('button')!;
    input.setDisabledState(true);
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    button.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true);
    expect(open).not.toHaveBeenCalled();
    expect(change).not.toHaveBeenCalled();
    expect(touched).not.toHaveBeenCalled();
  });

  it('masks pasted calendar dates and supports replacing only the month before committing on blur', async () => {
    const { fixture, host, change } = setup({ formatWhileTyping: true, updateOn: 'blur', valueFormat: 'iso-date' });
    await fixture.whenStable();
    const field = host.querySelector('input')!;
    field.dispatchEvent(new FocusEvent('focus'));
    expect(field.value).toBe('____/__/__');
    field.setSelectionRange(0, 10);
    field.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertFromPaste', bubbles: true }));
    field.value = '2026-3-7';
    field.dispatchEvent(new InputEvent('input', { inputType: 'insertFromPaste', data: '2026-3-7', bubbles: true }));
    expect(field.value).toBe('2026/03/07');
    field.setSelectionRange(5, 7);
    field.dispatchEvent(new InputEvent('beforeinput', { inputType: 'deleteContentBackward', bubbles: true }));
    field.value = '2026//07';
    field.dispatchEvent(new InputEvent('input', { inputType: 'deleteContentBackward', bubbles: true }));
    expect(field.value).toBe('2026/__/07');
    expect(field.selectionStart).toBe(5);
    field.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText', bubbles: true }));
    field.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: '11', bubbles: true }));
    expect(field.value).toBe('2026/11/07');
    expect(change).not.toHaveBeenCalled();
    field.dispatchEvent(new Event('blur'));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(change).toHaveBeenCalledExactlyOnceWith('2026-11-07');
  });

  it('preserves an existing date when focused and formats raw input from autofill without a beforeinput event', async () => {
    const { fixture, host, change } = setup({ formatWhileTyping: true, updateOn: 'blur', valueFormat: 'iso-date' });
    await fixture.whenStable();
    const field = host.querySelector('input')!;
    field.value = '20260421';
    field.dispatchEvent(new Event('input', { bubbles: true }));
    expect(field.value).toBe('2026/04/21');
    field.dispatchEvent(new FocusEvent('focus'));
    expect(field.value).toBe('2026/04/21');
    field.dispatchEvent(new Event('blur'));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(change).toHaveBeenCalledExactlyOnceWith('2026-04-21');
  });

  it('updates all date metadata in standalone use and clears it on a partial date', () => {
    const fixture = TestBed.createComponent(DateInputComponent);
    fixture.componentRef.setInput('model', { valueFormat: 'iso-date', meta: { kind: 'horoscope', emptyLabel: 'Unset' } });
    fixture.detectChanges();
    const host: HTMLElement = fixture.nativeElement;
    const field = fixture.debugElement.query(By.css('input'));
    const signs = ['capricorn', 'aquarius', 'pisces', 'aries', 'taurus', 'gemini', 'cancer', 'leo',
      'virgo', 'libra', 'scorpio', 'sagittarius'];
    for (const [month, sign] of signs.entries()) {
      field.triggerEventHandler('ngModelChange', new Date(2026, month, 5));
      fixture.detectChanges();
      expect(host.querySelector('.date-input__meta-badge--' + sign)).not.toBeNull();
    }
    field.triggerEventHandler('ngModelChange', null);
    fixture.detectChanges();
    expect(host.querySelector('.date-input__meta-badge--blue')?.textContent).toContain('Unset');
  });
});
