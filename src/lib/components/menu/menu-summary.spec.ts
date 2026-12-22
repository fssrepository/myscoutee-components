import { describe, expect, it } from 'vitest';

import { type AppMenuItem, appMenuAlertCounter } from '../../../public-api';
import { buildTabbedMenuGroups } from './menu-option-groups';
import { appMenuGuideItemIds, appMenuModelSummary, appMenuCounterLabel, appMenuCounterVisible, appMenuVisibleCounterLabel, appMenuTriggerIcon, appMenuTriggerTrailingIcon } from './menu-summary';

describe('shared trigger and panel presentation', () => {
  it('uses the same live value for visibility and the capped counter label', () => {
    const value = vi.fn().mockReturnValueOnce(7).mockReturnValueOnce(0).mockReturnValueOnce(' +3 ');
    const counter = { value, max: 5 };
    expect(appMenuVisibleCounterLabel(counter)).toBe('5+');
    expect(appMenuVisibleCounterLabel(counter)).toBe('');
    expect(appMenuVisibleCounterLabel(counter)).toBe('+3');
    expect(value).toHaveBeenCalledTimes(3);
  });

  it('retains live counters, configured maxima, empty values and nonnumeric badges', () => {
    let value = 101;
    const counter = { value: () => value, max: 50 };
    expect(appMenuCounterLabel(counter)).toBe('50+');
    expect(appMenuCounterVisible(counter)).toBe(true);
    value = 2;
    expect(appMenuCounterLabel(counter)).toBe('2');
    value = 0;
    expect(appMenuCounterVisible(counter)).toBe(false);
    expect(appMenuCounterVisible(Number.NaN)).toBe(false);
    expect(appMenuCounterVisible(null)).toBe(false);
    expect(appMenuCounterLabel(null)).toBe('');
    expect(appMenuCounterLabel(' +3 ')).toBe('+3');
  });

  it('retains select, action and explicitly configured icons in both open states', () => {
    expect(appMenuTriggerIcon(null, false, true, false, 'icon')).toBe('add');
    expect(appMenuTriggerIcon(null, false, false, true, 'pill')).toBe('');
    expect(appMenuTriggerIcon({ icon: 'more_vert' }, true, false, false, 'icon')).toBe('close');
    expect(appMenuTriggerIcon({ icon: 'more_vert' }, true, false, false, 'field')).toBe('more_vert');
    expect(appMenuTriggerIcon({ icon: 'add', closeIcon: () => '' }, true, false, false, 'icon')).toBe('');
    expect(appMenuTriggerTrailingIcon(null, false, false, true, 'pill')).toBe('expand_more');
    expect(appMenuTriggerTrailingIcon({ hideLabel: true }, false, false, true, 'pill')).toBe('');
    expect(appMenuTriggerTrailingIcon({ closeTrailingIcon: () => 'close' }, true, true, true, 'pill')).toBe('close');
  });
});

describe('static menu option identities', () => {
  it('preserves normalized identities and bounds punctuation-only options', () => {
    const groups = buildTabbedMenuGroups({ idPrefix: 'test', context: option => option,
      groups: [{ title: '! Group !', options: ['--Sample--', 'First & second', '-'.repeat(50000)] }] });
    expect(groups[0].id).toBe('test-group-group');
    expect(groups[0].items?.map(item => item.id)).toEqual(['test-sample', 'test-first-second', 'test-item']);
  });
});

describe('appMenuAlertCounter', () => {
  it('aggregates red item counters for the shared three-dot trigger', () => {
    const items: AppMenuItem[] = [
      {
        id: 'view',
        counter: { value: 1, max: 99 },
        counterTone: 'alert'
      },
      {
        id: 'neutral-total',
        counter: 45,
        counterTone: 'default'
      },
      {
        id: 'runtime',
        counter: 2,
        counterTone: 'alert'
      }
    ];

    expect(appMenuAlertCounter(items)).toEqual({ value: 3, max: 99 });
  });
  it('preserves trigger image overrides and reads a live fallback label only when needed', async () => {
    const { appMenuTriggerImageAlt, appMenuTriggerImageFallback, appMenuTriggerImageUrl } = await import('./menu-summary');
    const label = vi.fn(() => ' Anna ');
    const trigger = { imageUrl: () => ' image.webp ', imageAlt: () => ' Photo ', imageFallback: () => ' A ' };
    expect(appMenuTriggerImageUrl(trigger)).toBe('image.webp');
    expect(appMenuTriggerImageAlt(trigger, label)).toBe('Photo');
    expect(appMenuTriggerImageFallback(trigger, label)).toBe('A');
    expect(label).not.toHaveBeenCalled();
    expect(appMenuTriggerImageFallback(null, label)).toBe('');
    expect(label).not.toHaveBeenCalled();
    expect(appMenuTriggerImageFallback({ imageUrl: 'image.webp' }, label)).toBe('A');
    expect(appMenuTriggerImageAlt(null, label)).toBe('Anna');
    expect(label).toHaveBeenCalledTimes(2);
  });

});

describe('menu groups', () => {
  it('uses the same nested choices for summaries, live counters and guides', () => {
    let count = 2;
    const shared = { id: 'one', guideId: 'item', label: 'First', value: { id: 1 },
      counterTone: 'alert' as const, counter: () => count };
    const model = {
      valueKey: 'id', summary: { maxLabels: 2 },
      groups: [{ id: 'root', items: [
        { id: 'branch', model: { groups: [{ id: 'nested', items: [shared] }] } },
        { id: 'other', items: [shared, { id: 'two', label: 'Second', value: { id: 2 } }] }
      ] }]
    };
    expect(appMenuModelSummary(model, { value: [{ id: 1 }, { id: 2 }] }))
      .toEqual({ label: 'First, Second', selectedCount: 2, counter: null });
    expect(appMenuGuideItemIds([], model).split('\n')).toEqual(['branch', 'item', 'other', 'two']);
    expect(appMenuAlertCounter([], model)).toEqual({ value: 2, max: 99 });
    count = 5;
    expect(appMenuAlertCounter([], model)).toEqual({ value: 5, max: 99 });
  });

  it('does not drop the children of distinct branches sharing a guide ID', () => {
    const branches = ['first', 'second'].map(id => ({
      id, guideId: 'parent', items: [{ id: id + '-child' }]
    }));
    expect(appMenuGuideItemIds(branches).split('\n')).toEqual(['parent', 'first-child', 'second-child']);
  });
});
