import { formFlowCompletionPercent, formFlowMissingRequiredControlIds, formFlowCompletionStats, formFlowControlValue, formFlowIsControlMissingRequired, formFlowReadPath } from './form-flow.utils';
import type { FormFlowControlModel, FormFlowCompletionItemConfig } from './form-flow.types';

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

describe('Shared form progress and required fields', () => {
  const form = (controls: FormFlowControlModel[]) => ({
    title: 'Profile', steps: [{ id: 'my-profile', title: 'Profile details', controls }]
  });
  const metric = (item: FormFlowCompletionItemConfig, value: unknown) =>
    formFlowCompletionStats({ ...form([]), completion: { items: [{ bind: 'field', ...item }] } }, { field: value });

  it('distinguishes empty numeric input from zero and checks both bounds for strings and numbers', () => {
    const score = { id: 'score', bind: 'score', kind: 'number', required: true, min: 0, max: 10 };
    for (const value of ['0', ' 10 ', 0, 5, 10]) {
      expect(formFlowIsControlMissingRequired(score, { score: value })).toBe(false);
    }
    for (const value of [' ', '', 'bad', -1, 11, '10.5', NaN, Infinity, null]) {
      expect(formFlowIsControlMissingRequired(score, { score: value })).toBe(true);
    }
  });

  it('requires an affirmative checkbox, both interval ends and enough non-empty items', () => {
    const model = form([
      { id: 'policy', bind: 'approved', kind: 'checkbox', required: true },
      { id: 'mail', bind: 'marketing', kind: 'toggle', required: true },
      { id: 'stay', bind: 'dates', kind: 'date', required: true },
      { id: 'alias', bind: 'name', kind: 'text', required: true, minLength: 3 },
      { id: 'cities', bind: 'cities', kind: 'menu', required: true, min: 2 },
      { id: 'home', bind: 'location', kind: 'location', required: true }
    ]);
    const partial = { approved: false, marketing: false, dates: { startAt: '2026-03-01' },
      name: ' ab ', cities: ['London', null, '  '], location: {} };
    expect(formFlowMissingRequiredControlIds(model, partial)).toEqual(['policy', 'stay', 'alias', 'cities', 'home']);
    expect(formFlowMissingRequiredControlIds(model, { ...partial, approved: true, name: 'Ali',
      dates: { startAt: '2026-03-01', endAt: '2026-03-07' }, cities: ['London', 'Paris'], location: { lat: 10 } })).toEqual([]);
    expect(formFlowMissingRequiredControlIds(model, { ...partial, dates: { endAt: '2026-03-01' } })).toContain('stay');
    expect(formFlowMissingRequiredControlIds(null, null)).toEqual([]);
  });

  it('does not count empty controls, headings, static or review blocks as work', () => {
    const model = form([
      { id: 'one', kind: 'section', bind: 'heading' }, { id: 'two', kind: 'review', bind: 'review' },
      { id: 'three', kind: 'static', bind: 'description' }, { id: 'four', kind: 'text' },
      { id: 'five', kind: 'text', bind: 'name', required: true },
      { id: 'six', kind: 'menu', bind: 'tags', valueFormat: 'csv' }
    ]);
    expect(formFlowCompletionPercent(undefined, {})).toBe(0);
    expect(formFlowCompletionPercent(model, { name: 'A', tags: ' , ' })).toBe(50);
    expect(formFlowCompletionPercent({ ...model, completion: { controls: 'required' } }, { name: 'A' })).toBe(100);
    expect(formFlowCompletionPercent({ ...model, completion: { controls: 'none' } }, { name: 'A' })).toBe(0);
  });

  it('uses the declared carousel capacity and falls back to the control bounds', () => {
    const gallery = { id: 'photos', kind: 'image-carousel', bind: 'photos' };
    const value = { photos: ['first', null, 'second'] };
    expect(formFlowCompletionStats(form([{ ...gallery, config: { slotCount: 3 }, max: 10 }]), value))
      .toEqual({ completed: 2, total: 3, percent: 67 });
    expect(formFlowCompletionPercent(form([{ ...gallery, config: { slotCount: 0 }, max: 4 }]), value)).toBe(50);
    expect(formFlowCompletionPercent(form([{ ...gallery, min: 5 }]), value)).toBe(40);
    expect(formFlowCompletionPercent(form([gallery]), value)).toBe(100);
  });

  it('counts valid thresholds independently of weights and discards malformed thresholds', () => {
    const item = { metric: 'length' as const, thresholds: [10, 0, NaN, 2, 4], weight: 20 };
    expect(metric(item, ' abcde ')).toEqual({ completed: 2, total: 3, percent: 67 });
    expect(metric(item, undefined).percent).toBe(0);
    expect(metric({ metric: 'filled', weight: 2.8 }, 'valid')).toEqual({ completed: 2, total: 2, percent: 100 });
    expect(metric({ weight: -10 }, null)).toEqual({ completed: 0, total: 1, percent: 0 });
  });

  it('counts field values in lists, text, records, CSV and numeric fields', () => {
    const item = { metric: 'count' as const, thresholds: [1, 2] };
    for (const value of [' ', {}, null, undefined, ['', null]]) expect(metric(item, value).percent).toBe(0);
    for (const value of ['tag', { x: 1 }, ['tag', null], 1]) expect(metric(item, value).percent).toBe(50);
    expect(metric(item, { first: true, second: false }).percent).toBe(100);
    expect(metric({ ...item, valueFormat: 'csv' }, 'blue, , green').percent).toBe(100);
    expect(metric({ ...item, valueFormat: 'csv' }, [null, 'tag']).percent).toBe(50);
    expect(metric({ ...item, valueFormat: 'csv' }, null).percent).toBe(0);
    for (const value of [2, '0.5']) expect(metric({ metric: 'positiveNumber' }, value).percent).toBe(100);
    for (const value of [0, -2, Infinity, 'invalid', null]) expect(metric({ metric: 'positiveNumber' }, value).percent).toBe(0);
  });

  it('counts only real ISO dates as complete', () => {
    expect(metric({ metric: 'isoDate' }, '2024-02-29').percent).toBe(100);
    for (const date of ['2025-02-29', '2024-02-31', '2025/03/01', null]) {
      expect(metric({ metric: 'isoDate' }, date).percent).toBe(0);
    }
  });
});

it('recognizes a big integer identifier in a required custom selection', () => {
  const control = { id: 'key', bind: 'key', kind: 'text', required: true };
  expect(formFlowIsControlMissingRequired(control, { key: BigInt('9007199254740993') })).toBe(false);
  expect(formFlowIsControlMissingRequired(control, { key: undefined })).toBe(true);
});
