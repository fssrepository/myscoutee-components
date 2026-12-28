import { createComponent, EnvironmentInjector } from '@angular/core';
import { By } from '@angular/platform-browser';
import { AppMenuComponent } from '../menu.component';
import { TestBed } from '@angular/core/testing';
import { AppMenuDispatcher } from '../menu-dispatcher.service';
import { AppMenuTriggerComponent } from '../trigger/menu-trigger.component';
import { AppMenuOutletComponent } from './menu-outlet.component';

function outlet() {
  const fixture = TestBed.createComponent(AppMenuOutletComponent);
  const component = fixture.componentInstance;
  const host = fixture.nativeElement as HTMLElement;
  const dispatch = TestBed.inject(AppMenuDispatcher);
  const selected = vi.fn();
  component.itemSelect.subscribe(selected);
  fixture.detectChanges();
  function choose(selector: string) {
    host.querySelector<HTMLButtonElement>(selector)!.click();
    fixture.detectChanges();
  }
  return { fixture, component, host, dispatch, selected, choose };
}

function trigger(menuId = '') {
  const fixture = TestBed.createComponent(AppMenuTriggerComponent);
  fixture.componentRef.setInput('menuId', menuId);
  fixture.componentRef.setInput('trigger', { label: 'Choices' });
  fixture.componentRef.setInput('context', { row: 3 });
  fixture.componentRef.setInput('guideField', 'choices');
  fixture.componentRef.setInput('items', [
    { id: 'keep', label: 'Keep', closeOnSelect: false },
    { id: 'final', label: 'Done', context: { row: 4 } }
  ]);
  fixture.detectChanges();
  const button = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
  return { fixture, button };
}

describe('Shared menu outlet', () => {
  beforeEach(() => {
    vi.stubGlobal('innerWidth', 1200);
    vi.stubGlobal('innerHeight', 800);
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('supports a detached document with no window to observe for scrolling', () => {
    const detached = document.implementation.createHTMLDocument();
    const hostElement = detached.createElement('app-menu-outlet');
    const component = createComponent(AppMenuOutletComponent, {
      hostElement, environmentInjector: TestBed.inject(EnvironmentInjector)
    });
    try {
      component.changeDetectorRef.detectChanges();
      expect(component.instance.containsTarget(hostElement)).toBe(true);
      expect(component.instance.heightPx()).toBe(0);
      expect(component.instance.isDocked()).toBe(false);
    } finally { component.destroy(); }
  });

  it('keeps the dispatched menu on an open notification and releases it on close', () => {
    const menu = outlet();
    menu.dispatch.open({ id: 'sort', items: [{ id: 'date', label: 'Date' }] }, null);
    menu.fixture.detectChanges();
    const child = menu.fixture.debugElement.query(By.directive(AppMenuComponent)).injector.get(AppMenuComponent);
    child.openChange.emit(true);
    expect(menu.dispatch.isOpen('sort')).toBe(true);
    child.openChange.emit(false);
    expect(menu.dispatch.activeMenu()).toBeNull();
  });

  it('propagates the invoking row context unless the chosen action supplies its own', () => {
    const menu = outlet();
    const source = trigger('row');
    const onPress = vi.fn();
    source.fixture.nativeElement.addEventListener('pointerdown', onPress);
    source.button.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(onPress).not.toHaveBeenCalled();
    expect(source.button.getAttribute('data-guide-field')).toBe('choices');
    source.button.click();
    source.fixture.detectChanges();
    menu.fixture.detectChanges();
    expect(source.button.getAttribute('aria-expanded')).toBe('true');
    expect(menu.dispatch.activeMenu()?.triggerElement).toBe(source.button);
    menu.choose('[data-guide-item="keep"]');
    expect(menu.selected).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'keep', context: { row: 3 } }));
    expect(menu.dispatch.isOpen('row')).toBe(true);
    menu.choose('[data-guide-item="final"]');
    expect(menu.selected).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'final', context: { row: 4 } }));
    expect(menu.dispatch.activeMenu()).toBeNull();
    source.fixture.detectChanges();
    expect(source.button.getAttribute('aria-expanded')).toBe('false');
  });

  it('assigns independent generated trigger identities and closes only the destroyed owner', () => {
    const menu = outlet();
    const first = trigger(), second = trigger();
    first.button.click();
    const original = menu.dispatch.activeMenu()?.id;
    expect(original).toBeTruthy();
    first.button.click();
    expect(menu.dispatch.activeMenu()).toBeNull();
    second.button.click();
    expect(menu.dispatch.activeMenu()?.id).not.toBe(original);
    first.fixture.destroy();
    expect(menu.dispatch.activeMenu()?.triggerElement).toBe(second.button);
    second.fixture.destroy();
    expect(menu.dispatch.activeMenu()).toBeNull();
  });

  it('treats a controlled outlet as independent of the currently dispatched menu', () => {
    const menu = outlet();
    menu.dispatch.open({ id: 'separate', items: [{ id: 'one', label: 'One' }] }, null);
    const controlled = menu.dispatch.activeMenu();
    menu.fixture.componentRef.setInput('menu', controlled);
    menu.fixture.componentRef.setInput('items', [{ id: 'override', label: 'Override' }]);
    menu.fixture.detectChanges();
    const refresh = vi.spyOn(menu.dispatch, 'refreshActiveRect');
    window.dispatchEvent(new Event('scroll'));
    expect(refresh).not.toHaveBeenCalled();
    expect(menu.host.querySelector('[data-guide-item="one"]')).toBeNull();
    menu.choose('[data-guide-item="override"]');
    expect(menu.selected).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 'override' }));
    expect(menu.dispatch.activeMenu()).toBe(controlled);
  });

  it('keeps removals and tab choices open, then closes on the explicit final action', () => {
    const menu = outlet();
    const onClose = vi.fn();
    menu.dispatch.open({ id: 'saved', items: [{ id: 'old', label: 'Old', removable: true }], onClose }, null);
    menu.fixture.detectChanges();
    menu.choose('.app-menu__item-remove');
    expect(menu.selected).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'old', action: 'remove' }));
    expect(onClose).not.toHaveBeenCalled();
    menu.dispatch.open({ id: 'tabs', trigger: { label: 'Choices' }, model: { layout: 'tabs', groups: [
      { id: 'group', items: [{ id: 'edit', label: 'Edit' }, { id: 'done', label: 'Done', closeOnSelect: true }] }
    ] } }, null);
    menu.fixture.detectChanges();
    expect(onClose).toHaveBeenCalledOnce();
    menu.choose('[data-guide-item="edit"]');
    expect(menu.dispatch.isOpen('tabs')).toBe(true);
    menu.choose('[data-guide-item="done"]');
    expect(menu.dispatch.activeMenu()).toBeNull();
  });

  it('follows a scrolling ancestor but ignores scrolling inside the menu and stops observing on destruction', () => {
    const menu = outlet();
    const anchor = document.createElement('button');
    const wrapper = document.createElement('div');
    wrapper.append(anchor);
    wrapper.className = 'scroll-area';
    wrapper.getBoundingClientRect = () => new DOMRect(100, 50, 500, 300);
    let top = 80;
    anchor.getBoundingClientRect = () => new DOMRect(120, top, 30, 20);
    document.body.append(wrapper);
    try {
      menu.dispatch.open({ id: 'scroll', items: [{ id: 'item', label: 'Item' }] }, anchor);
      menu.fixture.detectChanges();
      expect(menu.host.style.top).toBe('104px');
      expect(menu.host.style.left).toBe('120px');
      const refresh = vi.spyOn(menu.dispatch, 'refreshActiveRect');
      top = 310;
      const panel = menu.host.querySelector<HTMLElement>('.app-menu__panel')!;
      panel.dispatchEvent(new Event('scroll'));
      expect(refresh).not.toHaveBeenCalled();
      expect(menu.component.containsTarget(panel)).toBe(true);
      expect(menu.component.containsTarget(anchor)).toBe(false);
      wrapper.dispatchEvent(new Event('scroll'));
      menu.fixture.detectChanges();
      expect(refresh).toHaveBeenCalledOnce();
      expect(menu.host.style.top).toBe('334px');
      expect(panel.classList).not.toContain('app-menu__panel--open-up');
      expect(Number.parseInt(menu.host.style.getPropertyValue('--app-menu-panel-available-height'))).toBeGreaterThan(400);
      top = 750;
      wrapper.getBoundingClientRect = () => new DOMRect(100, 470, 500, 300);
      wrapper.dispatchEvent(new Event('scroll'));
      menu.fixture.detectChanges();
      expect(menu.host.style.top).toBe('746px');
      expect(panel.classList).toContain('app-menu__panel--open-up');
      menu.fixture.destroy();
      wrapper.dispatchEvent(new Event('scroll'));
      expect(refresh).toHaveBeenCalledTimes(2);
    } finally {
      wrapper.remove();
    }
  });

  it('uses the popup horizontal bounds while allowing the panel to extend below the popup', () => {
    const menu = outlet();
    const panel = document.createElement('div');
    const anchor = document.createElement('button');
    panel.className = 'ui-popup__panel';
    panel.append(anchor);
    panel.getBoundingClientRect = () => new DOMRect(140, 80, 320, 160);
    anchor.getBoundingClientRect = () => new DOMRect(412, 192, 34, 24);
    menu.dispatch.open({ id: 'nested', title: 'Actions', model: { groups: [
      { id: 'items', items: [{ id: 'branch', label: 'More', items: [{ id: 'one', label: 'Child' }] }] }
    ] } }, anchor);
    menu.fixture.detectChanges();
    expect(menu.host.style.top).toBe('220px');
    expect(menu.host.style.left).toBe('446px');
    expect(menu.host.querySelector('.app-menu__panel--open-up')).toBeNull();
    expect(Number.parseInt(menu.host.style.getPropertyValue('--app-menu-panel-available-width'))).toBeLessThan(320);
    expect(Number.parseInt(menu.host.style.getPropertyValue('--app-menu-panel-available-height'))).toBeGreaterThan(160);
  });

  it.each(['sheet', 'dock', 'fixed'] as const)('leaves %s panels unanchored, ignores scroll and exposes the measured height', panelMode => {
    const menu = outlet();
    const refresh = vi.spyOn(menu.dispatch, 'refreshActiveRect');
    const anchor = document.createElement('button');
    menu.dispatch.open({ id: 'panel', panelMode, items: [{ id: 'one', label: 'One' }] }, anchor);
    menu.fixture.detectChanges();
    window.dispatchEvent(new Event('scroll'));
    expect(refresh).not.toHaveBeenCalled();
    expect(menu.component.isDocked()).toBe(panelMode === 'dock');
    expect(menu.host.style.left).toBe('');
    expect(menu.host.style.top).toBe('');
    menu.host.getBoundingClientRect = () => new DOMRect(0, 0, 200, 74.4);
    expect(menu.component.heightPx()).toBe(75);
    menu.host.getBoundingClientRect = () => new DOMRect(0, 0, 200, Number.NaN);
    expect(menu.component.heightPx()).toBe(0);
  });

  it('dispatches and dismisses a menu outside a browser without requesting layout measurements', () => {
    const previousWindow = window;
    vi.stubGlobal('window', undefined);
    try {
      const dispatcher = new AppMenuDispatcher();
      const close = vi.fn();
      expect(dispatcher.viewport()).toBeNull();
      dispatcher.open({ id: 'server', items: [{ id: 'open', label: 'Open' }], onClose: close }, null);
      expect(dispatcher.activeMenu()).toMatchObject({ id: 'server', triggerRect: null });
      dispatcher.close();
      expect(close).toHaveBeenCalledOnce();
      expect(dispatcher.activeMenu()).toBeNull();
    } finally { vi.stubGlobal('window', previousWindow); }
  });

  it('keeps a tabbed menu open while its groups are loading and dispatches the resulting choice', () => {
    const menu = outlet();
    const anchor = document.createElement('button');
    anchor.getBoundingClientRect = () => new DOMRect(210, 100, 70, 30);
    const onClose = vi.fn();
    const owner = { id: 'locations', context: { row: 7 }, onClose };
    menu.dispatch.open({ ...owner, model: { layout: 'tabs' } }, anchor);
    menu.fixture.detectChanges();
    expect(menu.dispatch.isOpen(owner.id)).toBe(true);
    expect(menu.host.style.top).toBe('134px');
    expect(menu.host.querySelector('[data-guide-item]')).toBeNull();
    menu.dispatch.open({ ...owner, model: { layout: 'tabs', groups: [
      { id: 'cities', items: [{ id: 'bratislava', label: 'Bratislava', closeOnSelect: true }] }
    ] } }, anchor);
    menu.fixture.detectChanges();
    expect(onClose).not.toHaveBeenCalled();
    menu.choose('[data-guide-item="bratislava"]');
    expect(menu.selected).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      id: 'bratislava', context: { row: 7 }
    }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('places an anchored menu using the available viewport when the dispatcher started without a browser', () => {
    const browser = window;
    vi.stubGlobal('window', undefined);
    try {
      TestBed.overrideProvider(AppMenuDispatcher, { useValue: new AppMenuDispatcher() });
    } finally { vi.stubGlobal('window', browser); }
    const menu = outlet();
    const anchor = document.createElement('button');
    anchor.getBoundingClientRect = () => new DOMRect(20, 630, 80, 30);
    menu.dispatch.open({ id: 'options', panelMode: 'anchored', items: [
      { id: 'copy', label: 'Copy' }, { id: 'move', label: 'Move' }
    ] }, anchor);
    menu.fixture.detectChanges();
    expect(menu.dispatch.viewport()).toBeNull();
    expect(menu.host.style.top).toBe('664px');
    expect(menu.host.querySelector('.app-menu__panel--open-up')).toBeNull();
    vi.stubGlobal('window', undefined);
    try {
      menu.dispatch.refreshActiveRect();
      menu.fixture.detectChanges();
      expect(menu.host.style.top).toBe('626px');
      expect(menu.host.querySelector('.app-menu__panel--open-up')).not.toBeNull();
    } finally { vi.stubGlobal('window', browser); }
    menu.choose('[data-guide-item="copy"]');
    expect(menu.selected).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 'copy' }));
  });

  it('reuses the trigger context when a host supplies live items for a previously empty menu', () => {
    const menu = outlet();
    const onClose = vi.fn();
    menu.dispatch.open({ id: 'async', context: { owner: 'operator' }, onClose }, null);
    menu.fixture.componentRef.setInput('items', [{ id: 'save', label: 'Save' }]);
    menu.fixture.detectChanges();
    menu.choose('[data-guide-item="save"]');
    expect(menu.selected).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 'save', context: { owner: 'operator' } }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('measures a menu with a heading-only group using the actionable rows of the other groups', () => {
    const menu = outlet();
    const anchor = document.createElement('button');
    anchor.getBoundingClientRect = () => new DOMRect(200, 190, 60, 25);
    menu.dispatch.open({ id: 'grouped', model: { layout: 'list', groups: [
      { id: 'inactive', label: 'Archived' },
      { id: 'present', label: 'Available', items: [{ id: 'local', label: 'Local' }] }
    ] } }, anchor);
    menu.fixture.detectChanges();
    expect(menu.host.style.top).toBe('219px');
    menu.choose('[data-guide-item="local"]');
    expect(menu.selected).toHaveBeenCalledWith(expect.objectContaining({ id: 'local' }));
    expect(menu.dispatch.activeMenu()).toBeNull();
  });
});
