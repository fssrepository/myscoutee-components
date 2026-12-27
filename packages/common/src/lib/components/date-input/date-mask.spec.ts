import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { bindDateMask } from './date-mask';

describe('native date mask edits', () => {
  let input: HTMLInputElement;
  let unbind: () => void;

  beforeEach(() => {
    input = document.createElement('input');
    input.value = '2026/10/31';
    unbind = bindDateMask(input, () => true);
  });
  afterEach(() => unbind());

  it('starts at the first editable slot when the browser omits the selection', () => {
    Object.defineProperties(input, {selectionStart: {value: null}, selectionEnd: {value: null}});
    edit(0, 'insertText', '1');
    expect(input.value).toBe('1026/10/31');
  });

  function edit(position: number, inputType: string, data: string | null, end = position) {
    input.setSelectionRange(position, end);
    input.dispatchEvent(new InputEvent('beforeinput', { inputType, data }));
    input.setRangeText(data ?? '', position, end, 'end');
    input.dispatchEvent(new InputEvent('input', { inputType, data }));
  }

  it('can skip a separator and stops accepting digits at the final day slot', () => {
    edit(4, 'insertText', '-');
    expect(input.selectionStart).toBe(5);
    edit(8, 'insertFromPaste', '17899', 10);
    expect(input.value).toBe('2026/10/17');
    edit(10, 'insertText', '.');
    expect(input.selectionStart).toBe(10);
    expect(input.value).toBe('2026/10/17');
  });

  it('keeps the first and last digits when deleting outwards at a boundary', () => {
    edit(0, 'deleteContentBackward', null);
    expect(input.selectionStart).toBe(0);
    edit(10, 'deleteContentForward', null);
    expect(input.selectionStart).toBe(10);
    expect(input.value).toBe('2026/10/31');
  });

  it('infers a pasted date from the native value when the browser omits the input data', () => {
    input.select();
    input.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertFromPaste' }));
    input.value = '2028-2-9';
    input.dispatchEvent(new InputEvent('input', { inputType: 'insertFromPaste' }));
    expect(input.value).toBe('2028/02/09');
    expect(input.selectionStart).toBe(10);
  });

  it('does not reuse a selection when the field becomes read-only before its next edit', () => {
    input.select();
    input.dispatchEvent(new InputEvent('beforeinput'));
    input.readOnly = true;
    input.dispatchEvent(new InputEvent('beforeinput'));
    input.readOnly = false;
    input.value = '202708';
    input.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: '8' }));
    expect(input.value).toBe('2027/08/__');
  });
});
