import { TestBed } from '@angular/core/testing';
import { SingleRowComponent } from './single-row.component';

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
