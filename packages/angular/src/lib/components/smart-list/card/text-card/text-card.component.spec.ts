import { TestBed } from '@angular/core/testing';
import { UI_TRANSLATIONS } from '@fssrepository/myscoutee-components/foundation';
import { TextCardComponent } from './text-card.component';

describe('Text card controls', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('updates the visible text, disabled styling and accent as a recycled row changes', () => {
    const fixture = TestBed.createComponent(TextCardComponent);
    const root: HTMLElement = fixture.nativeElement;
    const render = (inputs: Record<string, unknown>) => {
      for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
      fixture.detectChanges();
    };
    render({title: '   Yoga ', subtitle: ' Hall B ', meta: ' 12:45 ', icon: ' fitness_center ',
      detail: ' Bring water ', accentHue: 413, disabled: true, tone: 'muted', statusBadge: {label: 'Closed'}});
    const article = root.querySelector('article')!;
    const text = (name: string) => root.querySelector('.ui-text-card__' + name)?.textContent;
    expect(text('title')).toBe('Yoga');
    expect(text('subtitle')).toBe('Hall B');
    expect(text('meta')).toBe('12:45');
    expect(text('icon')).toBe('fitness_center');
    expect(text('detail')).toBe('Bring water');
    expect(article.classList).toContain('ui-text-card--disabled');
    expect(article.classList).toContain('ui-text-card--status-default');
    expect(article.style.getPropertyValue('--ui-text-card-accent-hue')).toBe('360');
    render({title: 'Garden', subtitle: '  ', meta: '', icon: '', detail: ['  ', 'Outdoors'],
      accentHue: 33.9, disabled: false, statusBadge: null});
    expect(article.style.getPropertyValue('--ui-text-card-accent-hue')).toBe('33');
    expect(article.classList).not.toContain('ui-text-card--disabled');
    expect(text('subtitle')).toBeUndefined();
    expect(text('meta')).toBeUndefined();
    expect(text('icon')).toBeUndefined();
    expect(text('status-badge')).toBeUndefined();
    expect(text('detail')).toBe('Outdoors');
    render({accentHue: Number.NaN});
    expect(article.style.getPropertyValue('--ui-text-card-accent-hue')).toBe('');
  });

  it('stops price actions and selection changes at their own buttons and gives each a distinct accessible label', () => {
    const fixture = TestBed.createComponent(TextCardComponent);
    const root: HTMLElement = fixture.nativeElement;
    const parentClick = vi.fn(), price = vi.fn(), change = vi.fn();
    root.addEventListener('click', parentClick);
    fixture.componentInstance.badgeClick.subscribe(price);
    fixture.componentInstance.selectionToggle.subscribe(change);
    fixture.componentRef.setInput('badge', {interactive: true, icon: '  payments ', label: '€12', ariaLabel: ' View pricing '});
    fixture.componentRef.setInput('selection', {selected: true});
    fixture.detectChanges();
    const badge = root.querySelector<HTMLButtonElement>('.ui-text-card__badge')!;
    const selection = root.querySelector<HTMLButtonElement>('.ui-text-card__select-action')!;
    expect(badge.getAttribute('aria-label')).toBe('View pricing');
    expect(badge.querySelector('mat-icon')?.textContent).toBe('payments');
    expect(selection.getAttribute('aria-label')).toBe('Remove selection');
    badge.click();
    expect(price).toHaveBeenCalledOnce();
    expect(change).not.toHaveBeenCalled();
    selection.click();
    expect(change).toHaveBeenCalledOnce();
    expect(parentClick).not.toHaveBeenCalled();
  });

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

  it('renders partial data while an unselected card waits for content and ignores a locked selection', () => {
    const fixture = TestBed.createComponent(TextCardComponent);
    const root: HTMLElement = fixture.nativeElement;
    const toggle = vi.fn();
    fixture.componentInstance.selectionToggle.subscribe(toggle);
    for (const name of ['title', 'subtitle', 'meta', 'icon', 'tone']) fixture.componentRef.setInput(name, null);
    fixture.componentRef.setInput('detail', [null, ' Confirmed ']);
    fixture.componentRef.setInput('selection', { selected: false, disabled: true });
    fixture.detectChanges();
    expect(root.querySelector('.ui-text-card--tone-neutral .ui-text-card__title')?.textContent).toBe('');
    expect(root.querySelector('.ui-text-card__subtitle, .ui-text-card__icon, .ui-text-card__meta')).toBeNull();
    expect(root.querySelectorAll('.ui-text-card__detail')).toHaveLength(1);
    expect(root.querySelector('.ui-text-card__detail')?.textContent).toBe('Confirmed');
    const button = root.querySelector<HTMLButtonElement>('.ui-text-card__select-action')!;
    expect(button.getAttribute('aria-label')).toBeTruthy();
    expect(button.disabled).toBe(true);
    button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(toggle).not.toHaveBeenCalled();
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
