import { computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { UI_TRANSLATIONS } from '../foundation/i18n/translation';
import { CounterBadgePipe } from './counter-badge.pipe';
import { I18nPipe } from './i18n.pipe';

describe('Display pipes', () => {
  it('uses the default counter limit for missing limits and accepts a custom cap', () => {
    const badge = new CounterBadgePipe();
    expect(badge.transform(-1)).toBe('0');
    expect(badge.transform('missing')).toBe('0');
    expect(badge.transform(10, 0)).toBe('9+');
    expect(badge.transform('9.9')).toBe('9');
    expect(badge.transform(10)).toBe('9+');
    expect(badge.transform(10, 20)).toBe('10');
    expect(badge.transform(21, 20)).toBe('20+');
  });

  it('refreshes an unchanged key when the consumer loads its translations', () => {
    const revision = signal(0);
    const labels = new Map<string, string>();
    TestBed.configureTestingModule({ providers: [
      { provide: UI_TRANSLATIONS, useValue: {
        revision, translate: (key: string, fallback: string) => labels.get(key) ?? fallback
      } }
    ] });
    const pipe = TestBed.runInInjectionContext(() => new I18nPipe());
    const label = computed(() => pipe.transform('save', 'Save'));
    expect(label()).toBe('Save');
    labels.set('save', 'Mentés');
    revision.set(1);
    expect(label()).toBe('Mentés');
  });
});
