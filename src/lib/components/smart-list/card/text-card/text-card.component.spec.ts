import { TestBed } from '@angular/core/testing';
import { UI_TRANSLATIONS } from '@fssrepository/myscoutee-components/foundation';
import { TextCardComponent } from './text-card.component';

describe('Text card controls', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('keeps badge actions, status and selection independent', () => {
    TestBed.configureTestingModule({ providers: [
      { provide: UI_TRANSLATIONS, useValue: { translate: (key: string) => key } }
    ] });
    const fixture = TestBed.createComponent(TextCardComponent);
    const root: HTMLElement = fixture.nativeElement;
    const badge = vi.fn(), toggle = vi.fn();
    fixture.componentInstance.badgeClick.subscribe(badge);
    fixture.componentInstance.selectionToggle.subscribe(toggle);
    const set = (name: string, value: unknown) => {
      fixture.componentRef.setInput(name, value);
      fixture.detectChanges();
    };
    set('badge', { label: ' 0 EUR ', tone: 'price', position: 'end', guideField: 'price' });
    set('statusBadge', { label: 'Open', icon: 'event', tone: 'success', guideField: 'state' });
    const price = () => root.querySelector<HTMLElement>('[data-guide-field="price"]')!;
    const select = () => root.querySelector<HTMLButtonElement>('.ui-text-card__select-action');
    expect(price().textContent?.trim()).toBe('0 EUR');
    price().click();
    expect(badge).not.toHaveBeenCalled();
    expect(root.querySelector('.ui-text-card--badge-end [data-guide-field="state"]')).not.toBeNull();
    set('badge', { label: '20 EUR', interactive: true, guideField: 'price' });
    price().click();
    expect(badge).toHaveBeenCalledOnce();
    set('selection', { selected: true, readOnly: true });
    expect(select()).toBeNull();
    expect(root.querySelector('.ui-text-card--selected')).not.toBeNull();
    set('selection', { selected: true, disabled: true });
    expect(select()?.getAttribute('aria-pressed')).toBe('true');
    select()?.click();
    expect(toggle).not.toHaveBeenCalled();
    set('selection', { selected: false, ariaLabel: 'Add' });
    expect(select()?.getAttribute('aria-label')).toBe('Add');
    select()?.click();
    expect(toggle).toHaveBeenCalledOnce();
    set('statusBadge', { label: ' ' });
    expect(root.querySelector('.ui-text-card__status-badge')).toBeNull();
  });

  it('keeps the card styling when a shared option only changes the closed menu', () => {
    const fixture = TestBed.createComponent(TextCardComponent);
    const card = fixture.componentInstance;
    const setMenu = (disabled: boolean) => {
      fixture.componentRef.setInput('menu', { items: [{ id: 'extra', disabled }] });
      fixture.detectChanges();
    };
    setMenu(false);
    const classes = card['classes'];
    expect(fixture.nativeElement.querySelector('.ui-text-card--with-actions')).toBeTruthy();
    setMenu(true);
    expect(card['classes']).toBe(classes);
    expect(card.menu?.items[0].disabled).toBe(true);
    fixture.componentRef.setInput('menu', null);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.ui-text-card--with-actions')).toBeNull();
  });

  it('does not rebuild details and badges during repeated view checks', () => {
    const fixture = TestBed.createComponent(TextCardComponent);
    const card = fixture.componentInstance;
    const root: HTMLElement = fixture.nativeElement;
    const badge = { label: ' 20 EUR ', icon: ' payments ' };
    fixture.componentRef.setInput('badge', badge);
    fixture.componentRef.setInput('detail', [' A ', '', 'B']);
    fixture.detectChanges();
    const details = card['details'], classes = card['classes'], normalized = card.badge;
    for (let i = 0; i < 20; i++) {
      fixture.changeDetectorRef.markForCheck();
      fixture.detectChanges();
      expect(card['details']).toBe(details);
      expect(card['classes']).toBe(classes);
      expect(card.badge).toBe(normalized);
    }
    expect(details).toEqual(['A', 'B']);
    expect(badge.label).toBe(' 20 EUR ');
    fixture.componentRef.setInput('badge', { label: '25 EUR' });
    fixture.detectChanges();
    expect(card['details']).toBe(details);
    expect(root.querySelector('.ui-text-card__badge')?.textContent?.trim()).toBe('25 EUR');
  });
});
