import { act, useLayoutEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DateInput, type DateInputProps } from './date';

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

function birthday(props:DateInputProps = {}) {
  const change = vi.fn();
  act(() => root.render(<DateInput model={{formatWhileTyping:true, updateOn:'blur', valueFormat:'iso-date',
    meta:{kind:'horoscope'}}} onChange={change} {...props}/>));
  const field = host.querySelector('input')!;
  act(() => field.focus());
  function edit(data:string|null, inputType='insertText') {
    act(() => {
      field.dispatchEvent(new InputEvent('beforeinput', {bubbles:true, data, inputType}));
      let start = field.selectionStart!, end = field.selectionEnd!;
      if (start === end && inputType === 'deleteContentBackward') start = Math.max(0, start - 1);
      if (start === end && inputType === 'deleteContentForward') end = Math.min(field.value.length, end + 1);
      field.setRangeText(data ?? '', start, end, 'end');
      field.dispatchEvent(new InputEvent('input', {bubbles:true, data, inputType}));
    });
  }
  return {field, change, edit, blur:() => act(() => field.blur())};
}

it.each(['1974/10/04','1974-10-04','1974.10.04.'])('displays the local day, sign and ISO value for a %s paste', value => {
  const { field, change, edit, blur } = birthday();
  field.select();
  edit(value, 'insertFromPaste');
  expect(field.value).toBe('1974/10/04');
  expect(host.textContent).toMatch(/libra/i);
  expect(change).not.toHaveBeenCalled();
  blur();
  expect(change).toHaveBeenCalledExactlyOnceWith('1974-10-04');
});

it.each(['04/10/1974','1974/02/30','2025/02/29','1974/13/04','1974/10','1974'])(
  'rejects %s without replacing an existing birthday', value => {
    const { field, change, edit, blur } = birthday({value:'2024-02-29'});
    field.select();
    edit(value, 'insertFromPaste');
    blur();
    expect(change).not.toHaveBeenCalled();
    expect(field.value).toBe('2024/02/29');
  });

it('keeps separators fixed and the cursor after the last typed digit', () => {
  const { field, edit, blur, change } = birthday();
  expect(field.value).toBe('____/__/__');
  for (const digit of '19741004') edit(digit);
  expect(field.value).toBe('1974/10/04');
  expect(field.selectionStart).toBe(10);
  expect(change).not.toHaveBeenCalled();
  blur();
  expect(change).toHaveBeenCalledExactlyOnceWith('1974-10-04');
});

it('allows entering the day first and backspacing across a separator without shifting the day', () => {
  const { field, edit, blur, change } = birthday();
  field.setSelectionRange(8, 8);
  edit('04');
  expect(field.value).toBe('____/__/04');
  field.setSelectionRange(0, 4);
  edit('1974');
  field.setSelectionRange(5, 5);
  edit('10');
  field.setSelectionRange(8, 8);
  edit(null,'deleteContentBackward');
  expect(field.value).toBe('1974/1_/04');
  expect(field.selectionStart).toBe(6);
  edit('1');
  blur();
  expect(change).toHaveBeenCalledExactlyOnceWith('1974-11-04');
});

it('pads a pasted leap day and replaces just the month across separators', () => {
  const { field, edit, blur, change } = birthday();
  field.select();
  edit('2024-2-29','insertFromPaste');
  expect(field.value).toBe('2024/02/29');
  field.setSelectionRange(4,8);
  edit('03');
  expect(field.value).toBe('2024/03/29');
  blur();
  expect(change).toHaveBeenCalledExactlyOnceWith('2024-03-29');
});

it('skips the slash on forward delete and preserves the other date parts', () => {
  const { field, edit, blur, change } = birthday({value:'2024-02-29'});
  field.setSelectionRange(4,4);
  edit(null, 'deleteContentForward');
  expect(field.value).toBe('2024/_2/29');
  expect(field.selectionStart).toBe(5);
  edit('1');
  blur();
  expect(change).toHaveBeenCalledExactlyOnceWith('2024-12-29');
});

it('commits an explicit clear while leaving untouched fields alone', () => {
  const { field, edit, blur, change } = birthday({value:'2024-02-29'});
  blur();
  expect(change).not.toHaveBeenCalled();
  act(() => field.focus());
  field.select();
  edit(null,'deleteContentBackward');
  blur();
  expect(change).toHaveBeenCalledExactlyOnceWith('');
});

it.each(['date','minute'] as const)('clamps both %s range inputs to the configured upper bound', precision => {
  const change = vi.fn();
  act(() => root.render(<DateInput model={{mode:'range', precision, valueFormat:'iso-date',
    range:{bounds:{end:'2026-05-02T12:30'}}}} value={{startAt:'2026-05-01T08:05', endAt:'2026-05-02T09:30', precision}}
    onChange={change}/>));
  const [start, end] = host.querySelectorAll('input');
  const minute = precision === 'minute';
  expect(start.type).toBe(minute ? 'datetime-local' : 'date');
  expect(end.type).toBe(start.type);
  expect(end.max).toBe(minute ? '2026-05-02T12:30' : '2026-05-02');
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(end,minute ? '2026-05-03T08:00' : '2026-05-03');
    end.dispatchEvent(new Event('input',{bubbles:true}));
  });
  expect(change).toHaveBeenCalledExactlyOnceWith({startAt:minute ? '2026-05-01T08:05' : '2026-05-01',
    endAt:minute ? '2026-05-02T12:30' : '2026-05-02',precision});
});

it.each([
  ['16:45', '16:45'],
  ['17:00', '16:00']
])('keeps a corrected range within the closing time when the start moves to %s', (entered, expected) => {
  const change = vi.fn();
  const day = '2026-04-04T';
  act(() => root.render(<DateInput model={{mode:'range', precision:'minute', range:{bounds:{end:day+'17:00'}}}}
    value={{startAt:day+'15:00', endAt:day+'16:30', precision:'minute'}} onChange={change}/>));
  const start = host.querySelector('input')!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(start, day+entered);
    start.dispatchEvent(new Event('input',{bubbles:true}));
  });
  expect(change).toHaveBeenCalledExactlyOnceWith({startAt:day+expected, endAt:day+'17:00', precision:'minute'});
});

it('does not submit or retain a placeholder after an untouched field loses focus', () => {
  const { field, change, blur } = birthday();
  blur();
  expect(field.value).toBe('');
  expect(change).not.toHaveBeenCalled();
});

it('does not activate the editing mask or show a picker on a read-only birthday', () => {
  const { field, change, blur } = birthday({readOnly:true});
  expect(field.readOnly).toBe(true);
  expect(field.value).toBe('');
  expect(host.querySelector('button')).toBeNull();
  blur();
  expect(change).not.toHaveBeenCalled();
});

it('leaves keyboard entry usable when a browser refuses the picker', () => {
  const change = vi.fn();
  act(() => root.render(<DateInput model={{valueFormat:'iso-date'}} onChange={change}/>));
  const field = host.querySelector('input')!;
  const toggle = host.querySelector('button')!;
  field.showPicker = vi.fn(() => { throw new DOMException('Unavailable'); });
  act(() => toggle.click());
  expect(toggle.getAttribute('aria-pressed')).toBe('false');
  expect(document.activeElement).toBe(field);
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(field,'2026-03-10');
    field.dispatchEvent(new Event('change',{bubbles:true}));
  });
  expect(change).toHaveBeenCalledExactlyOnceWith('2026-03-10');
});

it('keeps focus for keyboard entry on browsers with no native picker API and ignores other keys', () => {
  act(() => root.render(<DateInput value="2026-03-10"/>));
  const input = host.querySelector('input')!;
  Object.defineProperty(input,'showPicker',{value:undefined});
  act(() => host.querySelector('button')!.click());
  expect(document.activeElement).toBe(input);
  expect(host.querySelector('button')?.getAttribute('aria-pressed')).toBe('false');
  act(() => {input.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));});
  expect(input.type).toBe('date');
  expect(input.value).toBe('2026-03-10');
});

it('ignores a pending change and deferred blur after the field is locked', () => {
  const change = vi.fn();
  const view = (readOnly:boolean) => <DateInput model={{updateOn:'blur',valueFormat:'iso-date'}}
    value="2026-01-01" readOnly={readOnly} onChange={change}/>;
  act(() => root.render(view(false)));
  const input = host.querySelector('input')!;
  function edit(value:string) {
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(input,value);
      input.dispatchEvent(new Event('input',{bubbles:true}));
    });
  }
  act(() => input.focus());
  edit('2026-02-01');
  act(() => root.render(view(true)));
  edit('2026-03-01');
  act(() => input.blur());
  expect(input.value).toBe('2026-01-01');
  expect(change).not.toHaveBeenCalled();
});

it('keeps partially edited compact endpoints on blur without committing them until both are complete', () => {
  const change = vi.fn();
  act(() => root.render(<DateInput model={{mode:'range',range:{layout:'compact'},valueFormat:'iso-date'}} onChange={change}/>));
  const [start,end] = host.querySelectorAll('input');
  function fill(input:HTMLInputElement,value:string) {
    act(() => input.focus());
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(input,value);
      input.dispatchEvent(new Event('input',{bubbles:true}));
    });
    act(() => input.blur());
  }
  fill(end,'2026-10-12');
  expect(end.value).toBe('2026-10-12');
  fill(start,'2026-10-13');
  expect(end.value).toBe('');
  expect(start.value).toBe('2026-10-13');
  expect(change).not.toHaveBeenCalled();
  fill(end,'2026-10-14');
  expect(change).toHaveBeenCalledExactlyOnceWith({startAt:'2026-10-13',endAt:'2026-10-14',precision:'date'});
});

it('keeps the time picker closed when a read-only time field is clicked directly', () => {
  act(() => root.render(<DateInput model={{mode:'time',readOnly:true}} value="09:30"/>));
  const field = host.querySelector('input')!;
  field.showPicker = vi.fn();
  act(() => field.click());
  expect(field.showPicker).not.toHaveBeenCalled();
  expect(field.value).toBe('09:30');
  expect(host.querySelector('button')!.disabled).toBe(true);
});

it('does not publish an unfinished date when locking the form also moves focus', () => {
  const change = vi.fn();
  function Editor({locked}:{locked:boolean}) {
    useLayoutEffect(() => {
      if (locked) host.querySelector<HTMLButtonElement>('.close')!.focus();
    }, [locked]);
    return <>
      <DateInput model={{updateOn:'blur',valueFormat:'iso-date'}} value="2026-03-01"
        readOnly={locked} onChange={change}/>
      <button className="close" type="button">Close</button>
    </>;
  }
  act(() => root.render(<Editor locked={false}/>));
  const field = host.querySelector('input')!;
  act(() => {
    field.focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(field,'2026-03-02');
    field.dispatchEvent(new Event('input',{bubbles:true}));
  });
  expect(field.value).toBe('2026-03-02');
  act(() => root.render(<Editor locked/>));
  expect(document.activeElement).toBe(host.querySelector('.close'));
  expect(field.value).toBe('2026-03-01');
  expect(change).not.toHaveBeenCalled();
});
