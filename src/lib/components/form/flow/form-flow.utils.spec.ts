import { formFlowCompletionStats, formFlowControlValue, formFlowIsControlMissingRequired, formFlowReadPath } from './form-flow.utils';
import type { FormFlowControlModel } from './form-flow.types';

describe('form bindings', () => {
  const value = { cards: [{ answer: 'yes' }], details: null };
  it('resolves bracket, dotted and segmented paths to the same field', () => {
    for (const bind of ['cards[0].answer', 'cards.0.answer', ['cards', 0, 'answer']]) {
      expect(formFlowReadPath(value, bind)).toBe('yes');
    }
    expect(formFlowReadPath(value, [])).toBe(value);
    expect(formFlowReadPath(value, 'details.city')).toBeUndefined();
  });

  it.each(['cards.length', 'cards[1].answer', 'cards.map'])('does not count an unreadable field %s', bind => {
    const control: FormFlowControlModel = { id: 'answer', kind: 'text', bind, required: true };
    expect(formFlowControlValue(value, control)).toBeUndefined();
    expect(formFlowIsControlMissingRequired(control, value)).toBe(true);
    expect(formFlowCompletionStats({ title: 'Test', steps: [{ id: 'cards', title: 'Cards', controls: [control] }] }, value))
      .toEqual({ completed: 0, total: 1, percent: 0 });
  });

  it('keeps normalized CSV selections stable within one form', () => {
    const cache = new Map<string, readonly string[]>();
    const config = { bind: 'tags', valueFormat: 'csv' as const };
    const data = { tags: ' a, , b ' };
    const tags = formFlowControlValue(data, config, cache);
    expect(tags).toEqual(['a', 'b']);
    expect(formFlowControlValue(data, config, cache)).toBe(tags);
    expect(formFlowControlValue({ tags: [' a', 'b '] }, config)).toEqual(tags);
  });
});
