import { TestBed } from '@angular/core/testing';
import { HeaderCardComponent } from './header-card.component';

it('keeps edits on the active header and blocks a pending edit after the model is locked', () => {
  const fixture = TestBed.createComponent(HeaderCardComponent);
  const edit = vi.fn(), parent = vi.fn();
  fixture.componentInstance.edit.subscribe(edit);
  fixture.nativeElement.addEventListener('click', parent);
  fixture.componentRef.setInput('editGuideField', 'edit-profile');
  fixture.componentRef.setInput('model', { initials: 'AC', showEdit: true });
  fixture.detectChanges();
  const button = fixture.nativeElement.querySelector('[data-guide-field="edit-profile"]');
  button.click();
  expect(edit).toHaveBeenCalledOnce();
  expect(parent).not.toHaveBeenCalled();
  fixture.componentRef.setInput('model', { showEdit: true, editDisabled: true });
  fixture.detectChanges();
  expect(button.disabled).toBe(true);
  button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  expect(edit).toHaveBeenCalledOnce();
  expect(parent).not.toHaveBeenCalled();
});

it('refreshes the profile photo, status, badge, location and progress for a different account', () => {
  const fixture = TestBed.createComponent(HeaderCardComponent);
  const root: HTMLElement = fixture.nativeElement;
  const show = (model: object | null) => {
    fixture.componentRef.setInput('model', model);
    fixture.detectChanges();
  };
  show({
    title: 'Ana', gender: 'female', imageUrl: '/ana.png', initials: 'AC', statusClass: 'online',
    showRing: true, ringTitle: 'Uploading', admin: true, badgeLabel: 'Staff',
    badgeStyle: { color: 'blue' }, meta: 'Berlin'
  });
  const avatar = root.querySelector<HTMLElement>('.header-card__avatar')!;
  expect(root.querySelector('.header-card--admin.online h3')?.textContent).toBe('Ana');
  expect(avatar.matches('.user-color-female.has-photo')).toBe(true);
  expect(avatar.style.backgroundImage).toContain('ana.png');
  expect(avatar.textContent?.trim()).toBe('');
  expect(root.querySelector('.header-card__avatar-stack')?.getAttribute('title')).toBe('Uploading');
  expect(root.querySelector('.header-card__ring .app-indicator__action-ring-progress.is-loading')).not.toBeNull();
  const badge = root.querySelector<HTMLElement>('.header-card__badge')!;
  expect(badge.textContent?.trim()).toBe('Staff');
  expect(badge.style.color).toBe('blue');
  const icon = root.querySelector('.header-card__meta mat-icon')!;
  expect(icon.textContent).toBe('location_on');
  show({ initials: 'BK', meta: 'Team B', metaIcon: 'groups', showRing: true, ringState: 'error', badgeLabel: 'Guest' });
  expect(avatar.style.backgroundImage).toBe('');
  expect(avatar.textContent?.trim()).toBe('BK');
  expect(root.querySelector('.header-card--admin, .online, .has-photo, .user-color-female, .is-loading')).toBeNull();
  expect(badge.textContent?.trim()).toBe('Guest');
  expect(badge.style.color).toBe('');
  expect(icon.textContent).toBe('groups');
  show(null);
  expect(root.querySelector('.header-card__badge, .header-card__meta, .header-card__ring')).toBeNull();
  expect(root.querySelector('.header-card.status-inactive')).not.toBeNull();
});
