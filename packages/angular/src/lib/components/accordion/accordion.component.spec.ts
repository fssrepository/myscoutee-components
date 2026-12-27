import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AccordionComponent, AppMenuDispatcher, AppMenuOutletComponent, type UiAccordionModel } from '@fssrepository/myscoutee-components';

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

@Component({
  imports:[AccordionComponent],
  template:`
    <ng-template #body let-item let-record="item"><p>{{item.title}} · {{record.context}}</p></ng-template>
    <app-accordion [model]="model" [itemTemplate]="body" (itemToggle)="toggle($event)"
      (itemSelectionToggle)="select($event)"/>
  `
})
class SelectableAccordionHost {
  toggle = vi.fn();
  select = vi.fn();
  model:UiAccordionModel | null = null;
}

describe('Accordion selection and projected content', () => {
  it('shows the default empty message and the customized empty state', () => {
    const fixture = TestBed.createComponent(AccordionComponent);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('.ui-accordion__empty strong')?.textContent?.trim()).toBeTruthy();
    fixture.componentRef.setInput('model',{items:[],emptyTitle:'No bookings',emptyDescription:'Pick another date'});
    fixture.detectChanges();
    expect(host.querySelector('strong')?.textContent).toBe('No bookings');
    expect(host.querySelector('.ui-accordion__empty span')?.textContent).toBe('Pick another date');
  });

  it('exposes row data to the open body and keeps clears independent of keyboard expansion', () => {
    const fixture = TestBed.createComponent(SelectableAccordionHost);
    const client = fixture.componentInstance;
    const item = {id:'route',title:'Trip',subtitle:'Vienna',icon:'train',open:true,selectable:true,selected:true,
      context:'Central',guideFieldId:'details',guideActivateOnStep:true,selectionAriaLabel:'Remove trip',
      badges:[{id:'one',label:2,icon:'person',title:'Guests',ariaLabel:'Two guests',palette:'green' as const}]};
    client.model = {items:[item]};
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('.ui-accordion__body p')?.textContent).toBe('Trip · Central');
    expect(host.querySelector('small')?.textContent).toBe('Vienna');
    expect(host.querySelector('.ui-accordion__icon')?.textContent).toContain('train');
    expect(host.querySelector('[aria-label="Two guests"]')?.getAttribute('title')).toBe('Guests');
    const header = host.querySelector('header')!;
    expect(header.getAttribute('data-guide-active')).toBe('true');
    const button = host.querySelector('button')!;
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(button.getAttribute('aria-label')).toBe('Remove trip');
    button.click();
    expect(client.select).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({id:'route',item,selected:false}));
    expect(client.toggle).not.toHaveBeenCalled();
    header.dispatchEvent(new KeyboardEvent('keydown',{key:' ',bubbles:true,cancelable:true}));
    expect(client.toggle).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({item,open:false}));
  });

  it('allows selection on collapsed rows and ignores selection and expansion on disabled rows', () => {
    const fixture = TestBed.createComponent(SelectableAccordionHost);
    const client = fixture.componentInstance;
    client.model = {items:[
      {id:'yes',title:'Available',selectable:true,guideActivateOnStep:true},
      {id:'no',title:'Locked',selectable:true,selected:true,disabled:true}
    ]};
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const [available,locked] = host.querySelectorAll('header');
    expect(available.getAttribute('data-guide-active')).toBe('false');
    expect(host.querySelector('section')).toBeNull();
    locked.click();
    locked.querySelector('button')!.click();
    expect(client.toggle).not.toHaveBeenCalled();
    expect(client.select).not.toHaveBeenCalled();
    available.querySelector('button')!.click();
    expect(client.select).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({id:'yes',selected:true}));
    expect(client.toggle).not.toHaveBeenCalled();
  });
  it('clears rows and badges while the next accordion model is unavailable', () => {
    const fixture = TestBed.createComponent(AccordionComponent);
    fixture.componentRef.setInput('model', {
      items: [{ id: 'notice', title: 'Notice', badges: [{ label: null }, { label: 'New' }] }]
    });
    fixture.detectChanges();
    const host = fixture.nativeElement;
    expect(host.querySelectorAll('.ui-accordion__badge')).toHaveLength(1);
    expect(host.textContent).toContain('New');
    fixture.componentRef.setInput('model', null);
    fixture.detectChanges();
    expect(host.querySelector('.ui-accordion__badge')).toBeNull();
    expect(host.textContent).not.toContain('Notice');
  });
});
