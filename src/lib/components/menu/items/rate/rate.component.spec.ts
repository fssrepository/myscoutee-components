import { TestBed } from '@angular/core/testing';
import { UI_TRANSLATIONS } from '../../../../foundation/i18n/translation';
import { RateComponent } from './rate.component';

describe('shared rating label', () => {
  afterEach(() => TestBed.resetTestingModule());
  it('prepares the main slider and the criteria when the detail panel opens', () => {
    TestBed.configureTestingModule({providers: [
      { provide: UI_TRANSLATIONS, useValue: { revision: () => 0, translate: (key: string) => key } }
    ]});
    const fixture = TestBed.createComponent(RateComponent);
    fixture.componentRef.setInput('config', {
      subjectKey: 'one', scale: [1, 3, 5], value: 3,
      criteriaDefinition: { profileType: 'people', criteria: [{id: 'first', label: 'First'}, {id: 'second', label: 'Second'}] }
    });
    fixture.detectChanges();
    const component = fixture.componentInstance;
    expect(component['mainSlider'].percent).toBe(50);
    const initial = component['mainSlider'];
    fixture.componentRef.changeDetectorRef.markForCheck();
    fixture.detectChanges();
    expect(component['mainSlider']).toBe(initial);
    component['openDetails'](new Event('click'));
    expect(component['criterionSliders'].map(row => row.percent)).toEqual([50, 50]);
    const input = document.createElement('input');
    input.value = '5';
    input.addEventListener('input', event => component['changeCriterion'](0, event));
    input.dispatchEvent(new Event('input'));
    expect(component['criterionSliders'].map(row => row.percent)).toEqual([100, 50]);
    expect(component['mainSlider'].percent).toBe(75);
  });

  it.each([['en', 'Sympathy'], ['hu', 'Szimpátia']])('uses the sympathy label in %s independently of administrative affinity', async (language, expected) => {
    TestBed.configureTestingModule({ imports: [RateComponent], providers: [
      { provide: UI_TRANSLATIONS, useValue: {
        revision: () => 0, currentLanguage: () => language,
        translate: (key: string) => key === 'sympathy' ? expected
          : key === 'Affinity' || key === 'admin.params.group.affinity' ? (language === 'hu' ? 'Affinitás' : 'Affinity') : key
      } }
    ] });
    await TestBed.compileComponents();
    const fixture = TestBed.createComponent(RateComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.rate__label').textContent.trim()).toBe(expected);
    fixture.componentRef.setInput('config', { label: 'admin.params.group.affinity' });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.rate__label').textContent.trim()).toBe(language === 'hu' ? 'Affinitás' : 'Affinity');
  });
});
