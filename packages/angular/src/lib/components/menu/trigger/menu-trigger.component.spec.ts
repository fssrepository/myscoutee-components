import { AppMenuComponent } from '../menu.component';
import { TestBed } from '@angular/core/testing';
import { AppMenuTriggerComponent } from './menu-trigger.component';

describe('AppMenuTriggerComponent viewport', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('applies the same mobile boundary on first render and subsequent resizes', () => {
    vi.stubGlobal('innerWidth', 820);
    const fixture = TestBed.createComponent(AppMenuTriggerComponent);
    fixture.detectChanges();
    const mobile = () => fixture.nativeElement.classList.contains('app-menu-host--layout-mobile');
    expect(mobile()).toBe(false);
    for (const width of [760, 760.5, 390, 820]) {
      vi.stubGlobal('innerWidth', width);
      window.dispatchEvent(new Event('resize'));
      fixture.detectChanges();
      expect(mobile()).toBe(width <= 760);
    }
  });

  it('defaults floating actions to an icon while respecting a later explicit layout', () => {
    const fixture = TestBed.createComponent(AppMenuTriggerComponent);
    fixture.componentRef.setInput('kind', 'fab');
    fixture.componentRef.setInput('trigger', { icon: 'add', label: 'New' });
    fixture.detectChanges();
    const host: HTMLElement = fixture.nativeElement;
    const button = host.querySelector('button')!;
    expect(host.classList).toContain('app-menu-host--kind-fab');
    expect(button.classList).toContain('app-menu__trigger--layout-icon');
    expect(button.getAttribute('aria-label')).toBe('Open New');
    fixture.componentRef.setInput('trigger', { icon: 'add', label: 'New', layout: 'pill' });
    fixture.detectChanges();
    expect(button.classList).toContain('app-menu__trigger--layout-pill');
    expect(button.classList).not.toContain('app-menu__trigger--layout-icon');
  });

  it('shows a real image, reveals its fallback on load error and handles subsequent initials-only updates', () => {
    const fixture = TestBed.createComponent(AppMenuTriggerComponent);
    fixture.componentRef.setInput('trigger', {
      imageUrl: '/avatar.png', imageAlt: 'Member portrait', imageFallback: 'AL', label: 'Alice Lee'
    });
    fixture.detectChanges();
    const host: HTMLElement = fixture.nativeElement;
    const image = host.querySelector('img')!;
    const initials = host.querySelector<HTMLElement>('[data-app-menu-image-fallback]')!;
    expect(image.alt).toBe('Member portrait');
    expect(initials.hidden).toBe(true);
    image.dispatchEvent(new Event('error'));
    expect(image.hidden).toBe(true);
    expect(initials.hidden).toBe(false);
    expect(initials.textContent).toBe('AL');
    fixture.componentRef.setInput('trigger', { imageFallback: 'AB', label: 'Alex Brown' });
    fixture.detectChanges();
    expect(host.querySelector('img')).toBeNull();
    expect(host.querySelector('.app-menu__trigger-image')?.textContent?.trim()).toBe('AB');
  });

  it('reveals a replacement avatar after the previous URL failed and hides the initials again', () => {
    const fixture = TestBed.createComponent(AppMenuTriggerComponent);
    const host: HTMLElement = fixture.nativeElement;
    const setAvatar = (imageUrl: string) => {
      fixture.componentRef.setInput('trigger', { label: 'Alice', imageUrl, imageFallback: 'AL' });
      fixture.detectChanges();
    };
    setAvatar('/missing.png');
    host.querySelector('img')!.dispatchEvent(new Event('error'));
    const initials = host.querySelector<HTMLElement>('[data-app-menu-image-fallback]')!;
    expect(initials.hidden).toBe(false);
    expect(host.querySelector('img')!.hidden).toBe(true);
    setAvatar('/replacement.png');
    const replacement = host.querySelector('img')!;
    expect(replacement.getAttribute('src')).toBe('/replacement.png');
    replacement.dispatchEvent(new Event('load'));
    expect(replacement.hidden).toBe(false);
    expect(host.querySelector<HTMLElement>('[data-app-menu-image-fallback]')!.hidden).toBe(true);
    expect(host.querySelector('button')!.getAttribute('aria-label')).toBe('Open Alice');
  });

  it('announces selected labels and overflow, with independent label and count overrides', () => {
    const fixture = TestBed.createComponent(AppMenuTriggerComponent);
    fixture.componentRef.setInput('model', {
      summary: { maxLabels: 1, counter: 'overflow' },
      groups: [{ id: 'events', items: [
        { id: 'one', label: 'Cycling', checked: true }, { id: 'two', label: 'Running', checked: true }
      ] }]
    });
    fixture.detectChanges();
    const button: HTMLButtonElement = fixture.nativeElement.querySelector('button');
    const count = () => button.querySelector('.app-menu__counter')?.textContent?.trim();
    expect(button.getAttribute('aria-label')).toBe('Open Cycling');
    expect(count()).toBe('+1');
    fixture.componentRef.setInput('trigger', { label: 'Events' });
    fixture.detectChanges();
    expect(button.getAttribute('aria-label')).toBe('Open Events');
    expect(count()).toBe('+1');
    fixture.componentRef.setInput('trigger', { label: 'Events', counter: 4 });
    fixture.detectChanges();
    expect(count()).toBe('4');
    button.click();
    fixture.detectChanges();
    expect(button.getAttribute('aria-label')).toBe('Close Events');
    expect(button.getAttribute('aria-expanded')).toBe('true');
  });

  it('makes an icon-only menu accessible and ignores a click after its live access changes', () => {
    const fixture = TestBed.createComponent(AppMenuTriggerComponent);
    let locked = false;
    fixture.componentRef.setInput('trigger', { icon: 'more_vert', layout: 'icon', disabled: () => locked });
    fixture.componentRef.setInput('items', [{ id: 'edit', label: 'Edit' }]);
    fixture.detectChanges();
    const button: HTMLButtonElement = fixture.nativeElement.querySelector('button');
    const closedLabel = button.getAttribute('aria-label');
    expect(closedLabel).toBeTruthy();
    locked = true;
    button.click();
    expect(fixture.componentInstance.open).toBe(false);
    locked = false;
    button.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.open).toBe(true);
    expect(button.getAttribute('aria-label')).toBeTruthy();
    expect(button.getAttribute('aria-label')).not.toBe(closedLabel);
  });

  it('keeps the image-only trigger accessible when the image fails without a text fallback', () => {
    const fixture = TestBed.createComponent(AppMenuTriggerComponent);
    fixture.componentRef.setInput('trigger', {
      layout: 'icon', imageUrl: '/logo.svg', imageAlt: 'Company logo', ariaLabel: 'Company options'
    });
    fixture.componentRef.setInput('items', [{ id: 'about', label: 'About' }]);
    fixture.detectChanges();
    const host: HTMLElement = fixture.nativeElement;
    const image = host.querySelector('img')!;
    expect(image.alt).toBe('Company logo');
    expect(host.querySelector('[data-app-menu-image-fallback]')).toBeNull();
    image.dispatchEvent(new Event('error'));
    expect(image.hidden).toBe(true);
    const button = host.querySelector('button')!;
    expect(button.getAttribute('aria-label')).toContain('Company options');
    button.click();
    fixture.detectChanges();
    expect(button.getAttribute('aria-expanded')).toBe('true');
  });

  it('opens the menu in a prerendered document without scheduling a browser frame', () => {
    const fixture = TestBed.createComponent(AppMenuTriggerComponent);
    fixture.componentRef.setInput('trigger', { label: 'Sort' });
    fixture.componentRef.setInput('items', [{ id: 'earliest', label: 'Earliest' }]);
    fixture.detectChanges();
    const button: HTMLButtonElement = fixture.nativeElement.querySelector('button');
    const previousWindow = window;
    vi.stubGlobal('window', undefined);
    try { button.click(); } finally { vi.stubGlobal('window', previousWindow); }
    fixture.detectChanges();
    expect(button.getAttribute('aria-expanded')).toBe('true');
    button.click();
    fixture.detectChanges();
    expect(button.getAttribute('aria-expanded')).toBe('false');
  });
  for (const component of [AppMenuComponent, AppMenuTriggerComponent]) {
    it(`keeps ${component.name} inline layout classes in sync when the host changes inputs`, () => {
      const fixture = TestBed.createComponent<unknown>(component);
      const classes: DOMTokenList = fixture.nativeElement.classList;
      fixture.componentRef.setInput('kind', 'inline');
      fixture.componentRef.setInput('layout', 'grid');
      fixture.detectChanges();
      expect(classes).toContain('app-menu-host');
      expect(classes).toContain('app-menu-host--layout-grid');
      fixture.componentRef.setInput('layout', 'row');
      fixture.detectChanges();
      expect(classes).toContain('app-menu-host--layout-row');
      expect(classes).not.toContain('app-menu-host--layout-grid');
      fixture.componentRef.setInput('kind', 'select');
      fixture.detectChanges();
      expect(classes).toContain('app-menu-host--kind-select');
      expect(classes).not.toContain('app-menu-host--layout-row');
    });
  }
});
