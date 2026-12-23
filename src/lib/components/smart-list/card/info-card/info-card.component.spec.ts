import { TestBed } from '@angular/core/testing';
import { UI_IMAGE_URLS } from '@fssrepository/myscoutee-components/core';
import { InfoCardComponent } from './info-card.component';

describe('InfoCard shared overlay presentation', () => {
  beforeEach(() => vi.stubGlobal('matchMedia', () => ({ matches: false })));
  afterEach(() => { TestBed.resetTestingModule(); vi.unstubAllGlobals(); });

  it('uses the space of missing header rows for the description as the card changes', () => {
    const fixture = TestBed.createComponent(InfoCardComponent);
    const root: HTMLElement = fixture.nativeElement;
    const card = { id: 'preview', title: '', titleLines: 2, description: 'Body', descriptionLines: 3 };
    const update = (changes: object, lines: number) => {
      fixture.componentRef.setInput('card', { ...card, ...changes });
      fixture.detectChanges();
      const body = root.querySelector<HTMLElement>('.ui-info-card__description')!;
      expect(body.style.getPropertyValue('--ui-info-card-description-lines')).toBe(String(lines));
      return body;
    };

    const body = update({}, 6);
    expect(root.querySelector('.ui-info-card__head')).toBeNull();
    expect(body.previousElementSibling?.classList.contains('ui-info-card__media')).toBe(true);
    fixture.changeDetectorRef.markForCheck();
    fixture.detectChanges();
    expect(root.querySelector('.ui-info-card__description')).toBe(body);
    update({ title: '  ', metaRows: ['Date'] }, 5);
    expect(root.querySelector('.ui-info-card__title')).toBeNull();
    expect(root.querySelector('.ui-info-card__meta-row')?.textContent).toBe('Date');
    update({ hasMenuOptions: true }, 5);
    expect(root.querySelector('.ui-info-card__menu-trigger')).not.toBeNull();
    update({ leadingIcon: { icon: 'event' } }, 5);
    expect(root.querySelector('.ui-info-card__leading')).not.toBeNull();
    update({ title: 'Details' }, 3);
    expect(root.querySelector('.ui-info-card__title')?.textContent).toBe('Details');
    update({ titleLines: 1 }, 5);
    update({ titleLines: undefined, descriptionLines: undefined }, 2);
  });

  it('only limits the title or enlarges text on cards configured to do so', () => {
    const fixture = TestBed.createComponent(InfoCardComponent);
    const root: HTMLElement = fixture.nativeElement;
    const card = { id: 'sample', title: 'A title that may wrap', description: 'Body' };
    for (const settings of [{ titleLines: 1, textSize: 'large' }, { titleLines: 2 }, {}]) {
      fixture.componentRef.setInput('card', { ...card, ...settings });
      fixture.detectChanges();
      const title = root.querySelector<HTMLElement>('.ui-info-card__title')!;
      expect(title.textContent).toBe(card.title);
      expect(title.classList.contains('ui-info-card__title--limited')).toBe(!!settings.titleLines);
      expect(title.style.getPropertyValue('--ui-info-card-title-lines')).toBe(String(settings.titleLines ?? ''));
      expect(root.querySelector('.ui-info-card--large-text') !== null).toBe(settings.textSize === 'large');
    }
  });

  it.each([true, false])('preserves badge classes and independent actions when interactive=%s', interactive => {
    const fixture = TestBed.createComponent(InfoCardComponent);
    const card = { id: 'card', title: 'Details', clickable: true,
      mediaStart: { label: 'Start', variant: 'avatar', shape: 'circle', layout: 'avatar-metric', tone: 'stage-active', interactive },
      mediaEnd: { label: 'End', tone: 'full', interactive } };
    fixture.componentRef.setInput('card', card);
    const startClick = vi.fn(), endClick = vi.fn(), cardClick = vi.fn();
    fixture.componentInstance.mediaStartClick.subscribe(startClick);
    fixture.componentInstance.mediaEndClick.subscribe(endClick);
    fixture.componentInstance.cardClick.subscribe(cardClick);
    fixture.detectChanges();
    const start = fixture.nativeElement.querySelector('.ui-info-card__overlay-action--start') as HTMLElement;
    const end = fixture.nativeElement.querySelector('.ui-info-card__overlay-action--end') as HTMLElement;
    for (const suffix of ['avatar', 'shape-circle', 'layout-avatar-metric', 'tone-stage-active']) {
      expect(start.classList.contains('ui-info-card__overlay-action--' + suffix)).toBe(true);
    }
    expect(end.classList.contains('ui-info-card__overlay-action--badge')).toBe(true);
    expect(end.classList.contains('ui-info-card__overlay-action--tone-full')).toBe(true);
    expect(end.classList.contains('asset-occupancy-badge-full')).toBe(true);
    expect(start.tagName).toBe(interactive ? 'BUTTON' : 'SPAN');
    expect(end.tagName).toBe(interactive ? 'BUTTON' : 'SPAN');
    if (interactive) {
      start.click(); end.click();
      expect(startClick).toHaveBeenCalledOnce();
      expect(endClick).toHaveBeenCalledOnce();
      expect(cardClick).not.toHaveBeenCalled();
    } else {
      expect(start.getAttribute('aria-hidden')).toBe('true');
      expect(end.getAttribute('aria-hidden')).toBe('true');
    }
    fixture.componentRef.setInput('card', { ...card, mediaStart: { ...card.mediaStart, tone: 'green' } });
    fixture.detectChanges();
    expect(start.classList.contains('ui-info-card__overlay-action--tone-stage-active')).toBe(false);
    expect(start.classList.contains('ui-info-card__overlay-action--tone-green')).toBe(true);
    fixture.destroy();
  });
  it.each(['avatar-metric', 'badge-with-leading-accessory'] as const)('keeps %s accessory tones and translation boundaries', layout => {
    const fixture = TestBed.createComponent(InfoCardComponent);
    const label = 'Person';
    fixture.componentRef.setInput('card', { id: 'accessory', title: 'Card', mediaStart: {
      label: 'Metric', layout, leadingAccessory: { label, icon: 'person', tone: 'tone-3' }, interactive: false
    } });
    fixture.detectChanges();
    const accessory = fixture.nativeElement.querySelector('.ui-info-card__overlay-leading-accessory') as HTMLElement;
    expect(accessory.classList.contains('ui-info-card__overlay-leading-accessory--tone-tone-3')).toBe(true);
    expect(accessory.classList.contains('ui-info-card__overlay-leading-accessory--' + (layout === 'avatar-metric' ? layout : 'badge'))).toBe(true);
    expect(accessory.querySelector('[data-i18n-ignore]') !== null).toBe(layout === 'avatar-metric');
    expect(accessory.textContent).toContain(label);
    fixture.destroy();
  });


  it('keeps badge work out of view checks and changes the image independently', () => {
    const variantUrl = vi.fn(() => '');
    TestBed.configureTestingModule({ providers: [{ provide: UI_IMAGE_URLS, useValue: { variantUrl } }] });
    const fixture = TestBed.createComponent(InfoCardComponent);
    const root: HTMLElement = fixture.nativeElement;
    const input = {
      id: 'list-item', title: 'Preview', imageUrls: ['one', 'two'],
      mediaBottomEnd: { tone: 'stage-active', label: 'Active' }
    };
    fixture.componentRef.setInput('card', input);
    fixture.detectChanges();
    const bottom = fixture.componentInstance['bottom'];
    const badge = root.querySelector('[data-guide-field="card-state-end"]')!;
    expect(badge.classList.contains('ui-info-card__overlay-action--tone-stage-active')).toBe(true);
    for (let i = 0; i < 20; i++) {
      fixture.changeDetectorRef.markForCheck();
      fixture.detectChanges();
      expect(fixture.componentInstance['bottom']).toBe(bottom);
    }
    expect(variantUrl).toHaveBeenCalledExactlyOnceWith('one', 'medium');
    root.querySelector('article')!.click();
    fixture.detectChanges();
    expect(variantUrl).toHaveBeenCalledTimes(2);
    expect(variantUrl).toHaveBeenLastCalledWith('two', 'medium');
    expect(fixture.componentInstance['bottom']).toBe(bottom);
    fixture.componentRef.setInput('card', { ...input, mediaBottomEnd: { tone: 'green', label: 'Done' } });
    fixture.detectChanges();
    expect(variantUrl).toHaveBeenLastCalledWith('two', 'medium');
    expect(badge.classList.contains('ui-info-card__overlay-action--tone-stage-active')).toBe(false);
    expect(badge.textContent).toContain('Done');
  });
});
