import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AccordionComponent, AppMenuDispatcher, AppMenuOutletComponent, type UiAccordionModel } from '../../../public-api';

@Component({
  imports: [AccordionComponent, AppMenuOutletComponent],
  providers: [AppMenuDispatcher],
  template: `
    <app-accordion [model]="model" (itemToggle)="toggled = $event.id" />
    <app-menu-outlet (itemSelect)="selected = $event.context" />
  `
})
class AccordionHost {
  toggled = '';
  selected: unknown;
  readonly model: UiAccordionModel = {
    labelSize: 'large',
    items: ['first', 'second'].map(id => ({
      id, title: id, badges: [{ label: '' }, { label: 0 }],
      actionMenu: {
        guideControlId: 'actions',
        trigger: { layout: 'icon', icon: 'more_vert', ariaLabel: id },
        model: { groups: [{ id: 'group', items: [{ id: 'edit', label: 'Edit', context: id }] }] }
      }
    }))
  };
}

describe('Accordion actions', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('keeps zero badges, omits blanks and uses the model label size', () => {
    const fixture = TestBed.createComponent(AccordionHost);
    fixture.detectChanges();
    const host = fixture.nativeElement;
    expect(host.querySelectorAll('[data-label-size="large"]')).toHaveLength(2);
    expect(host.querySelectorAll('.ui-accordion__badge')).toHaveLength(2);
    expect(host.querySelector('.ui-accordion__badge').textContent.trim()).toBe('0');
  });

  it('lets Escape close the menu and restricts row activation to the header', () => {
    const fixture = TestBed.createComponent(AccordionHost);
    fixture.detectChanges();
    const host = fixture.nativeElement;
    const trigger = host.querySelector('.app-menu__trigger');
    const press = (key: string) => new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
    trigger.dispatchEvent(press('Enter'));
    trigger.dispatchEvent(press(' '));
    expect(fixture.componentInstance.toggled).toBe('');
    trigger.click();
    fixture.detectChanges();
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    trigger.dispatchEvent(press('Escape'));
    fixture.detectChanges();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(fixture.componentInstance.toggled).toBe('');
    host.querySelector('.ui-accordion__header').dispatchEvent(press('Enter'));
    expect(fixture.componentInstance.toggled).toBe('first');
  });

  it('shares an outlet and sends the selected action without toggling the row', () => {
    const fixture = TestBed.createComponent(AccordionHost);
    fixture.detectChanges();
    const host = fixture.nativeElement;
    const buttons = host.querySelectorAll('[data-guide-control="actions"] .app-menu__trigger');
    expect(buttons).toHaveLength(2);
    expect(host.querySelector('app-accordion app-menu')).toBeNull();
    buttons[1].click();
    fixture.detectChanges();
    expect(host.querySelectorAll('app-menu-outlet [role="menu"]')).toHaveLength(1);
    expect(buttons[1].getAttribute('aria-expanded')).toBe('true');
    host.querySelector('app-menu-outlet [data-guide-item="edit"]').click();
    fixture.detectChanges();
    expect(fixture.componentInstance.selected).toBe('second');
    expect(fixture.componentInstance.toggled).toBe('');
    host.querySelector('.ui-accordion__header').click();
    expect(fixture.componentInstance.toggled).toBe('first');
  });
});
