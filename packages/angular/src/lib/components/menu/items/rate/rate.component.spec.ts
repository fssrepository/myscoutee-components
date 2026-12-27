import { DeferBlockState, TestBed } from '@angular/core/testing';
import { UI_TRANSLATIONS } from '../../../../foundation/i18n/translation';
import { RateComponent } from './rate.component';

describe('shared rating label', () => {
  afterEach(() => TestBed.resetTestingModule());
  it('prepares the main slider and the criteria when the detail panel opens', async () => {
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
    fixture.nativeElement.querySelector('.rate__details').click();
    fixture.detectChanges();
    const [details] = await fixture.getDeferBlocks();
    await details.render(DeferBlockState.Complete);
    fixture.detectChanges();
    expect(component['criterionSliders'].map(row => row.percent)).toEqual([50, 50]);
    const input = document.querySelector<HTMLInputElement>('.rate__criteria input')!;
    input.value = '5';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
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

describe('rating controls', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
  });

  function render(config: NonNullable<RateComponent['config']>) {
    const fixture = TestBed.createComponent(RateComponent);
    const host: HTMLElement = fixture.nativeElement;
    const commit = vi.fn();
    const change = vi.fn();
    fixture.componentInstance.scoreSelect.subscribe(commit);
    fixture.componentInstance.valueChange.subscribe(change);
    function update(value: typeof config) {
      fixture.componentRef.setInput('config', value);
      fixture.detectChanges();
    }
    update(config);
    const slider = host.querySelector<HTMLInputElement>('.rate__slider')!;
    function move(value: number) {
      slider.value = String(value);
      slider.dispatchEvent(new Event('input', { bubbles: true }));
      fixture.detectChanges();
    }
    function submit() {
      host.querySelector<HTMLButtonElement>('.rate__commit')!.click();
      fixture.detectChanges();
    }
    return { fixture, host, slider, commit, change, update, move, submit };
  }

  it('updates visibility and accessibility throughout a dock transition and clears both on release', () => {
    const { host, update } = render({ dock: { enabled: true } });
    expect(host.getAttribute('aria-hidden')).toBe('true');
    expect(host.dataset['rateDock']).toBe('true');
    for (const state of ['open', 'closing', 'permanent'] as const) {
      update({ dock: { enabled: true, state } });
      expect(host.getAttribute('aria-hidden')).toBe(state === 'closing' ? 'true' : null);
      expect(Array.from(host.classList).filter(name => name.startsWith('rate-host--dock-')))
        .toEqual(['rate-host--dock-' + state]);
    }
    update({});
    expect(host.hasAttribute('data-rate-dock')).toBe(false);
    expect(host.classList.contains('rate-host--dockable')).toBe(false);
  });

  it('stages slider changes without selecting the parent row, then emits one score on commit', () => {
    const { host, slider, change, commit, move, submit } = render({
      scale: [1, 2, 3], value: 1, actionLabel: '  Send  ', animation: 'none',
      guideFields: { slider: 'score', action: 'confirm' }
    });
    const bubble = vi.fn();
    host.addEventListener('click', bubble);
    host.addEventListener('input', bubble);
    expect(slider.dataset['guideField']).toBe('score');
    expect(host.querySelector('[data-guide-field="confirm"]')?.getAttribute('aria-label')).toBe('Send');
    slider.click();
    move(3);
    expect(change).toHaveBeenCalledExactlyOnceWith(3);
    expect(commit).not.toHaveBeenCalled();
    submit();
    expect(commit).toHaveBeenCalledExactlyOnceWith({ score: 3, ratingSnapshot: undefined });
    expect(bubble).not.toHaveBeenCalled();
  });

  it('keeps state labels and colors visible in read-only fullscreen without accepting changes', () => {
    const { host, slider, change, move } = render({
      presentation: 'fullscreen', value: 2, scale: [1, 2], readonly: true, valueLabel: 'Good',
      stateColors: [{ background: 'red', text: 'white' }, { background: 'lime', text: 'black' }]
    });
    const rate = host.querySelector<HTMLElement>('.rate--fullscreen.rate--readonly')!;
    expect(rate.style.getPropertyValue('--rate-slider-accent')).toBe('lime');
    expect(rate.style.getPropertyValue('--rate-slider-accent-text')).toBe('black');
    expect(rate.querySelector('.rate__value')?.textContent?.trim()).toBe('Good');
    expect(slider.getAttribute('aria-valuetext')).toBe('Good');
    expect(slider.disabled).toBe(true);
    expect(rate.querySelector('.rate__commit')).toBeNull();
    move(1);
    expect(change).not.toHaveBeenCalled();
  });

  it('leaves confirmation to a parent editor while continuing to emit score changes', () => {
    const { host, slider, move, change } = render({ showCommit: false, value: 1 });
    expect(host.querySelector('.rate__commit')).toBeNull();
    expect(slider.disabled).toBe(false);
    move(6);
    expect(change).toHaveBeenCalledExactlyOnceWith(6);
  });

  it('updates individual criteria in the details popup and submits their average', async () => {
    const { host, fixture, commit, slider, change, submit } = render({
      value: 5, animation: 'none',
      criteriaDefinition: { profileType: 'people', criteria: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }] }
    });
    host.querySelector<HTMLButtonElement>('.rate__details')!.click();
    fixture.detectChanges();
    const [details] = await fixture.getDeferBlocks();
    await details.render(DeferBlockState.Complete);
    fixture.detectChanges();
    const inputs = document.querySelectorAll<HTMLInputElement>('.rate__criteria input');
    expect(inputs).toHaveLength(2);
    for (const [index, value] of [6, 8].entries()) {
      inputs[index].value = String(value);
      inputs[index].dispatchEvent(new Event('input', { bubbles: true }));
      fixture.detectChanges();
    }
    expect(slider.value).toBe('7');
    expect(change).toHaveBeenLastCalledWith(7);
    expect(commit).not.toHaveBeenCalled();
    submit();
    expect(commit).toHaveBeenCalledExactlyOnceWith({
      score: 7, ratingSnapshot: { version: 1, profileType: 'people', average: 7, criteria: { a: 6, b: 8 } }
    });
    expect(document.querySelector('.rate__criteria')).toBeNull();
  });

  it('keeps an accessible slider name without displaying the heading', () => {
    const { host, slider, move, change } = render({ label: '', value: 3 });
    expect(host.querySelector('.rate__head')).toBeNull();
    expect(slider.getAttribute('aria-label')).toBe('Affinity rating');
    move(8);
    expect(change).toHaveBeenCalledExactlyOnceWith(8);
  });

  it('rejects a pending criterion change when editing permissions are withdrawn', async () => {
    const config = { value: 4, criteriaDefinition: {
      profileType: 'places', criteria: [{ id: 'access', label: 'Access' }]
    } };
    const { host, fixture, change, slider } = render(config);
    host.querySelector<HTMLButtonElement>('.rate__details')!.click();
    fixture.detectChanges();
    const [details] = await fixture.getDeferBlocks();
    await details.render(DeferBlockState.Complete);
    fixture.detectChanges();
    const input = document.querySelector<HTMLInputElement>('.rate__criteria input')!;
    fixture.componentRef.setInput('config', { ...config, readonly: true });
    input.value = '9';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    expect(change).not.toHaveBeenCalled();
    expect(slider.value).toBe('4');
    expect(input.disabled).toBe(true);
  });

  it('uses the default score on commit when a zero-based scale is moved to its unset position', () => {
    const { move, change, submit, commit } = render({ animation: 'none', scale: [0, 10], value: 4 });
    move(0);
    expect(change).toHaveBeenCalledExactlyOnceWith(0);
    submit();
    expect(commit).toHaveBeenCalledExactlyOnceWith({ score: 5, ratingSnapshot: undefined });
  });

  it('uses the bounded criteria snapshot even when details were never opened', () => {
    const { slider, submit, commit } = render({
      value: 3, scale: [1, 5], animation: 'none',
      criteriaDefinition: { profileType: 'people', criteria: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }] },
      ratingSnapshot: { version: 1, profileType: 'people', criteria: { a: -1, b: 7 }, average: 3 }
    });
    expect(slider.step).toBe('0.5');
    submit();
    expect(commit).toHaveBeenCalledExactlyOnceWith({
      score: 3, ratingSnapshot: { version: 1, profileType: 'people', criteria: { a: 1, b: 5 }, average: 3 }
    });
  });

  it('discards an unsaved score when the rated subject changes', () => {
    const { slider, move, update, submit, commit } = render({ subjectKey: 'first', value: 2 });
    move(9);
    update({ subjectKey: 'second', value: 4, animation: 'none' });
    expect(slider.value).toBe('4');
    submit();
    expect(commit).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ score: 4 }));
  });

  it.each([
    { config: {}, blinks: true },
    { config: { animation: 'none' as const }, blinks: false },
    { config: { blinkOnSelect: false }, blinks: false }
  ])('respects commit animation settings $config and returns to idle', ({ config, blinks }) => {
    const { fixture, host, submit, commit } = render(config);
    vi.useFakeTimers();
    submit();
    vi.advanceTimersByTime(35);
    fixture.detectChanges();
    expect(host.querySelector('.rate--blink') !== null).toBe(blinks);
    expect(commit).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(420);
    fixture.detectChanges();
    expect(host.querySelector('.rate--blink')).toBeNull();
  });

  it('can close and reopen details without committing a staged rating', () => {
    const { host, fixture, commit, slider, move, change } = render({
      value: 3, criteriaDefinition: { profileType: 'people', criteria: [{ id: 'helpful', label: 'Helpful' }] }
    });
    const details = host.querySelector<HTMLButtonElement>('.rate__details')!;
    move(7);
    for (const expanded of ['true', 'false', 'true']) {
      details.click();
      fixture.detectChanges();
      expect(details.getAttribute('aria-expanded')).toBe(expanded);
      expect(slider.value).toBe('7');
    }
    expect(change).toHaveBeenCalledExactlyOnceWith(7);
    expect(commit).not.toHaveBeenCalled();
  });

  it('blocks already rendered controls after a new input makes the rating read-only', () => {
    const config = { value: 4, criteriaDefinition: {
      profileType: 'places', criteria: [{ id: 'access', label: 'Access' }]
    } };
    const { host, fixture, commit, change } = render(config);
    const details = host.querySelector<HTMLButtonElement>('.rate__details')!;
    const select = host.querySelector<HTMLButtonElement>('.rate__commit')!;
    fixture.componentRef.setInput('config', { ...config, readonly: true });
    details.click();
    select.click();
    fixture.detectChanges();
    expect(host.querySelector('.rate__details')).toBeNull();
    expect(host.querySelector('.rate__commit')).toBeNull();
    expect(change).not.toHaveBeenCalled();
    expect(commit).not.toHaveBeenCalled();
  });

  it('chooses the middle of the scale for an unusable input and preserves it when committed', () => {
    const { fixture, slider, submit, commit } = render({ animation: 'none', scale: [2, 8] });
    fixture.componentRef.setInput('value', Number.POSITIVE_INFINITY);
    fixture.detectChanges();
    expect(slider.value).toBe('5');
    submit();
    expect(commit).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ score: 5 }));
  });

  it('restarts the blink duration on a second commit when only timers are available', () => {
    const { host, fixture, submit, commit } = render({ value: 6 });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    vi.stubGlobal('requestAnimationFrame', undefined);
    try {
      submit();
      vi.advanceTimersByTime(250);
      fixture.detectChanges();
      expect(host.querySelector('.rate--blink')).not.toBeNull();
      submit();
      vi.advanceTimersByTime(220);
      fixture.detectChanges();
      expect(commit).toHaveBeenCalledTimes(2);
      expect(host.querySelector('.rate--blink')).not.toBeNull();
      vi.advanceTimersByTime(200);
      fixture.detectChanges();
      expect(host.querySelector('.rate--blink')).toBeNull();
    } finally { vi.unstubAllGlobals(); }
  });
});
