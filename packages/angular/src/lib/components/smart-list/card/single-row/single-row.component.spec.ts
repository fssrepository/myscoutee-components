import { TestBed } from '@angular/core/testing';
import { SingleRowComponent } from './single-row.component';

it('renders an optional timestamp separately from the counter and row actions', () => {
  const fixture = TestBed.createComponent(SingleRowComponent);
  const root: HTMLElement = fixture.nativeElement;
  const row = { id: 'a', title: 'Row', dateIso: '2026-03-07T08:30:00Z', unread: 2, menuActions: ['remove'] };
  fixture.componentRef.setInput('row', { ...row, timestampLabel: '07/03/26 08:30' });
  fixture.detectChanges();
  const time = root.querySelector('article > time');
  expect(time?.getAttribute('datetime')).toBe(row.dateIso);
  expect(time?.textContent).toBe('07/03/26 08:30');
  expect(root.querySelector('.ui-single-row__corner-counter')?.textContent).toContain('2');
  fixture.componentRef.setInput('row', row);
  fixture.detectChanges();
  expect(root.querySelector('time')).toBeNull();
});

it('uses the card identity for row actions', () => {
  const fixture = TestBed.createComponent(SingleRowComponent);
  const row = { id: 'row', title: 'Row', menuActions: ['edit', 'delete', 'addOrganizerNote'] };
  fixture.componentRef.setInput('row', row);
  fixture.componentRef.setInput('sharedMenuContext', { list: 'notes', card: 'old' });
  const request = vi.fn();
  fixture.componentInstance.menuRequest.subscribe(request);
  fixture.detectChanges();
  const button = fixture.nativeElement.querySelector('.ui-single-row__menu-trigger');
  button.click();
  expect(request).toHaveBeenCalledOnce();
  const menu = request.mock.calls[0][0];
  expect(menu.items.map((item: { palette: string }) => item.palette)).toEqual(['brown', 'danger', 'default']);
  for (const item of menu.items) {
    expect(item.context).not.toHaveProperty('row');
    expect(item.context.card).toBe(row);
    expect(item.context).toMatchObject({ list: 'notes', action: { id: item.id } });
    expect(item.surface).toBe('tinted');
  }
  expect(menu.triggerElement).toBe(button);
  fixture.detectChanges();
  expect(button.getAttribute('aria-expanded')).toBe('false');
});

it('groups row badges once per input and gives unread messages counter priority', () => {
  const fixture = TestBed.createComponent(SingleRowComponent);
  const root: HTMLElement = fixture.nativeElement;
  const row = {
    id: 'r', title: 'Row', sideLabel: 'Info', unread: 11, badgeCount: 2, menuActions: ['edit'],
    badges: [{ label: 'A', position: 'inline' }, { label: 'B', position: 'top-right' }, { label: 'C' }]
  };
  fixture.componentRef.setInput('row', row);
  fixture.detectChanges();
  const groups = fixture.componentInstance['badgeGroups'];
  expect(groups.side.map(badge => badge.label)).toEqual(['Info', 'C']);
  expect(groups.inline[0].label).toBe('A');
  expect(groups['top-right'][0].label).toBe('B');
  for (let i = 0; i < 20; i++) {
    fixture.changeDetectorRef.markForCheck();
    fixture.detectChanges();
    expect(fixture.componentInstance['badgeGroups']).toBe(groups);
  }
  expect(root.querySelector('.ui-single-row__corner-counter')?.textContent?.trim()).toBe('9+');
  expect(root.querySelector('.ui-single-row__menu-badge')).toBeNull();
  fixture.componentRef.setInput('row', { ...row, unread: 0, badges: [] });
  fixture.detectChanges();
  expect(root.querySelector('.ui-single-row__corner-counter')).toBeNull();
  expect(root.querySelector('.ui-single-row__menu-badge')?.textContent?.trim()).toBe('2');
});

it('applies and clears the purple palette when a list row is reused', () => {
  const fixture = TestBed.createComponent(SingleRowComponent);
  fixture.componentRef.setInput('row', { id: 'one', title: 'One', palette: 'purple' });
  fixture.detectChanges();
  const purple = () => fixture.nativeElement.querySelector('.ui-single-row--palette-purple');
  expect(purple()).not.toBeNull();
  fixture.componentRef.setInput('row', { id: 'two', title: 'Two' });
  fixture.detectChanges();
  expect(purple()).toBeNull();
});

it('renders a leading avatar and badges and only activates a clickable row', () => {
  const fixture = TestBed.createComponent(SingleRowComponent);
  const clicks = vi.fn(), menu = vi.fn();
  fixture.componentInstance.rowClick.subscribe(clicks);
  fixture.componentInstance.menuRequest.subscribe(menu);
  fixture.componentRef.setInput('row', {
    id: 'guest', title: ' Guest ', avatarInitials: 'G', avatarShape: 'square', avatarToneClass: 'guest',
    accentHue: 395, surfaceTone: 'neutral', toneClass: 'member', palette: 'blue',
    badges: [{ label: 'Online', palette: 'green', className: 'available' }],
    clickable: true, progressRing: true, menuActions: ['view'], menuPosition: 'top-right'
  });
  fixture.detectChanges();
  const root = fixture.nativeElement.querySelector('article') as HTMLElement;
  expect(root.getAttribute('role')).toBe('button');
  expect(root.style.getPropertyValue('--ui-single-row-accent-hue')).toBe('360');
  expect(root.matches('.member.ui-single-row--tone-neutral.ui-single-row--palette-blue.ui-single-row--menu-top-right')).toBe(true);
  expect(root.querySelector('.guest.ui-single-row__avatar--square')).not.toBeNull();
  expect(root.querySelector('.available.ui-single-row__badge-palette--green')).not.toBeNull();
  root.querySelector<HTMLButtonElement>('.ui-single-row__menu-trigger')?.click();
  expect(menu).not.toHaveBeenCalled();
  clicks.mockClear();
  const press = (key: string) => root.dispatchEvent(new KeyboardEvent('keydown', { key, cancelable: true }));
  root.click();
  expect(press(' ')).toBe(false);
  expect(press('Enter')).toBe(false);
  expect(press('Tab')).toBe(true);
  expect(clicks).toHaveBeenCalledTimes(3);
  fixture.componentRef.setInput('row', { id: 'new', avatarInitials: 'N', title: ' ' });
  fixture.detectChanges();
  expect(root.querySelector('.ui-single-row__avatar--circle')).not.toBeNull();
  expect(root.hasAttribute('role')).toBe(false);
  expect(press('Enter')).toBe(true);
  root.click();
  expect(clicks).toHaveBeenCalledTimes(3);
});

it('shows icon badges without counters and clears metadata when the row is recycled', () => {
  const fixture = TestBed.createComponent(SingleRowComponent);
  const show = (row: object) => {
    fixture.componentRef.setInput('row', row);
    fixture.detectChanges();
  };
  show({
    id: 'attendee', title: 'Ada', subtitle: 'Speaker', detail: 'Morning session', metaRows: ['10:00', 'Hall B'],
    avatarUrl: '/ada.webp', icon: 'person', sideLabel: 'Paid', sideLabelIcon: 'payments',
    badges: [{ label: 'Host', position: 'inline', icon: 'star' }, { label: 'Online', position: 'top-right', icon: 'check' }]
  });
  const root = fixture.nativeElement.querySelector('article') as HTMLElement;
  const text = (part: string) => root.querySelector('.ui-single-row__' + part)?.textContent?.trim();
  expect(root.querySelector('.ui-single-row__avatar img')?.getAttribute('src')).toBe('/ada.webp');
  expect(text('subtitle')).toBe('Speaker');
  expect(text('detail')).toBe('Morning session');
  expect(Array.from(root.querySelectorAll('.ui-single-row__meta span'), cell => cell.textContent)).toEqual(['10:00', 'Hall B']);
  expect(text('top-right mat-icon')).toBe('check');
  expect(text('inline-badges mat-icon')).toBe('star');
  expect(text('side-badges mat-icon')).toBe('payments');
  expect(root.querySelector('.ui-single-row__corner-counter, button')).toBeNull();
  show({ id: 'reminder', title: 'Reminder', icon: 'alarm', metaRows: [] });
  expect(text('avatar mat-icon')).toBe('alarm');
  expect(root.querySelector('img, .ui-single-row__meta, .ui-single-row__detail, .ui-single-row__subtitle, [data-guide-field="row-status"]')).toBeNull();
});

it('opens an untitled menu without selecting the row and ignores a pending action while busy', () => {
  const fixture = TestBed.createComponent(SingleRowComponent);
  const request = vi.fn(), select = vi.fn();
  fixture.componentInstance.menuRequest.subscribe(request);
  fixture.componentInstance.rowClick.subscribe(select);
  const row = { id: 'draft', title: ' ', menuActions: ['edit'] };
  fixture.componentRef.setInput('clickable', true);
  fixture.componentRef.setInput('row', row);
  fixture.detectChanges();
  const button = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
  button.click();
  expect(request).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ title: null, card: row }));
  fixture.componentRef.setInput('row', { ...row, progressRing: true });
  fixture.detectChanges();
  expect(button.disabled).toBe(true);
  button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  expect(request).toHaveBeenCalledOnce();
  expect(select).not.toHaveBeenCalled();
});

it('keeps actions available while the row title is still missing', () => {
  const fixture = TestBed.createComponent(SingleRowComponent);
  const request = vi.fn();
  fixture.componentInstance.menuRequest.subscribe(request);
  fixture.componentRef.setInput('row', {id: 'pending', menuActions: ['edit'], avatarInitials: 'J'});
  fixture.detectChanges();
  fixture.nativeElement.querySelector('.ui-single-row__menu-trigger').click();
  expect(request).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({title: null}));
});

it('keeps the action column when a request row is reused as a private chat', () => {
  const fixture = TestBed.createComponent(SingleRowComponent);
  const root: HTMLElement = fixture.nativeElement;
  const row = { id: 'alice', title: 'Alice', menuActions: ['accept', 'remove'], timestampLabel: 'Today' };
  fixture.componentRef.setInput('row', row);
  fixture.detectChanges();
  expect(root.querySelector('.ui-single-row--with-menu-actions.ui-single-row--no-leading .ui-single-row__menu-trigger')).toBeTruthy();
  expect(root.querySelector('.ui-single-row__top-right')).toBeNull();
  fixture.componentRef.setInput('row', { ...row, avatarInitials: 'A', unread: 2, menuActions: ['blockUser'] });
  fixture.detectChanges();
  expect(root.querySelector('.ui-single-row--with-menu-actions.ui-single-row--with-top-right .ui-single-row__corner-counter')?.textContent).toBe('2');
  expect(root.querySelector('.ui-single-row--no-leading')).toBeNull();
});
