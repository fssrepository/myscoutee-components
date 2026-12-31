import { TestBed } from '@angular/core/testing';
import { AppMenuComponent } from './menu.component';
import { AppMenuTriggerComponent } from './trigger/menu-trigger.component';

describe('shared menu palette styles', () => {
  beforeEach(() => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    TestBed.configureTestingModule({ imports: [AppMenuComponent, AppMenuTriggerComponent] });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.unstubAllGlobals();
  });

  it('keeps palettes available to both renderers when either menu is destroyed', () => {
    const menu = TestBed.createComponent(AppMenuComponent);
    menu.componentRef.setInput('items', [{ id: 'save', label: 'Save', palette: 'green', layout: 'action' }]);
    menu.detectChanges();
    const trigger = TestBed.createComponent(AppMenuTriggerComponent);
    trigger.componentRef.setInput('trigger', { label: 'Select', palette: 'green' });
    trigger.detectChanges();

    const foreground = (element: Element) => getComputedStyle(element).getPropertyValue('--app-menu-fg').trim();
    expect(foreground(menu.nativeElement.querySelector('button'))).toBe('#236d51');
    expect(foreground(trigger.nativeElement.querySelector('button'))).toBe('#236d51');

    menu.destroy();
    expect(foreground(trigger.nativeElement.querySelector('button'))).toBe('#236d51');
    trigger.componentRef.setInput('trigger', { label: 'Select', palette: 'blue' });
    trigger.detectChanges();
    expect(foreground(trigger.nativeElement.querySelector('button'))).toBe('#2b5d98');
    trigger.destroy();
  });

  it('keeps the counter palette independent of the inline button', () => {
    const menu = TestBed.createComponent(AppMenuComponent);
    menu.componentRef.setInput('kind', 'inline');
    const item = { id: 'policy', label: 'Policy', layout: 'pill', palette: 'green', counter: 'v1' };
    menu.componentRef.setInput('items', [{ ...item, counterPalette: 'violet' }]);
    menu.detectChanges();
    const button = menu.nativeElement.querySelector('button');
    const counter = button.querySelector('.app-menu__counter');
    expect(button.classList).toContain('app-menu__palette--green');
    expect(counter.classList).toContain('app-menu__palette--violet');
    expect(counter.classList).toContain('app-menu__counter--palette');
    expect(counter.textContent.trim()).toBe('v1');
    menu.componentRef.setInput('items', [item]);
    menu.detectChanges();
    const updated = menu.nativeElement.querySelector('.app-menu__counter');
    expect(updated.classList).not.toContain('app-menu__counter--palette');
    expect(updated.classList).not.toContain('app-menu__palette--violet');
  });

  it('keeps menu palette values inside menu surfaces', () => {
    const menu = TestBed.createComponent(AppMenuComponent);
    menu.componentRef.setInput('items', [{ id: 'one', label: 'One', palette: 'blue' }]);
    menu.detectChanges();
    const outside = document.createElement('div');
    outside.className = 'app-menu__palette--blue';
    document.body.append(outside);
    try {
      expect(getComputedStyle(outside).getPropertyValue('--app-menu-fg')).toBe('');
    } finally {
      outside.remove();
      menu.destroy();
    }
  });

  it('uses a light counter on ink rows without replacing alert or success colours', () => {
    const menu = TestBed.createComponent(AppMenuComponent);
    const item = { label: 'Count', palette: 'ink', surface: 'tinted', counter: 4 };
    menu.componentRef.setInput('kind', 'select');
    menu.componentRef.setInput('items', [
      { ...item, id: 'plain' },
      { ...item, id: 'alert', counterTone: 'alert' },
      { ...item, id: 'success', counterTone: 'success' },
      { ...item, id: 'light', palette: 'neutral' }
    ]);
    menu.componentRef.setInput('open', true);
    menu.detectChanges();
    const counter = (id: string) => getComputedStyle(menu.nativeElement.querySelector(
      `[data-guide-item="${id}"] .app-menu__counter`
    ));
    expect(counter('plain').backgroundColor).toBe('rgb(255, 255, 255)');
    expect(counter('plain').color).toBe('rgb(23, 26, 33)');
    expect(counter('alert').color).toBe('rgb(255, 255, 255)');
    expect(counter('success').color).toBe('rgb(255, 255, 255)');
    expect(counter('light').color).toBe('rgb(49, 93, 148)');
  });
});
