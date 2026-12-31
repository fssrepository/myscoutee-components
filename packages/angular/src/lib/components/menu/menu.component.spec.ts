import { TestBed } from '@angular/core/testing';

import { UI_TRANSLATIONS } from '@fssrepository/myscoutee-components';
import { AppMenuComponent, type AppMenuDragEvent } from '@fssrepository/myscoutee-components';

describe('AppMenuComponent delayed drag', () => {
  beforeEach(() => {
    // JSDOM has no matchMedia; preserve the component's configured viewport boundary.
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: window.innerWidth <= Number(query.match(/max-width: (\d+)px/)?.[1] ?? 0),
      media: query, addEventListener() {}, removeEventListener() {}
    }));
    vi.useFakeTimers();
    TestBed.configureTestingModule({
      imports: [AppMenuComponent],
      providers: [
        {
          provide: UI_TRANSLATIONS,
          useValue: {
            revision: () => 0,
            translate: (value: string | null | undefined) => value ?? '',
            translateParams: (_key: string, values: { count: number }) => `(max. ${values.count} db)`
          }
        }
      ]
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllTimers();
    vi.useRealTimers();
    TestBed.resetTestingModule();
  });

  it('initializes a directly configured menu and refreshes the palette and guide IDs on later bindings', () => {
    const fixture = TestBed.createComponent(AppMenuComponent);
    const menu = fixture.componentInstance;
    menu.kind = 'select';
    menu.trigger = { label: 'First', palette: 'violet' };
    menu.items = [{ id: 'one', label: 'One' }];
    fixture.detectChanges();
    const button: HTMLElement = fixture.nativeElement.querySelector('.app-menu__trigger');
    expect(button.classList.contains('app-menu__palette--violet')).toBe(true);
    expect(button.getAttribute('data-guide-items')).toBe('one');
    fixture.componentRef.setInput('trigger', { label: 'Second', palette: 'blue' });
    fixture.componentRef.setInput('items', [{ id: 'two', label: 'Two' }]);
    fixture.detectChanges();
    expect(button.classList.contains('app-menu__palette--violet')).toBe(false);
    expect(button.classList.contains('app-menu__palette--blue')).toBe(true);
    expect(button.getAttribute('data-guide-items')).toBe('two');
  });

  it.each(['button', 'link', 'removable'])('keeps %s menu content and selection in the common item template', mode => {
    const fixture = TestBed.createComponent(AppMenuComponent);
    fixture.componentRef.setInput('kind', 'select');
    fixture.componentRef.setInput('items', [{ id: 'one', label: 'One', icon: 'check', description: 'Description',
      counter: 2, ...(mode === 'link' ? { href: '#target' } : {}), removable: mode === 'removable' }]);
    const select = vi.fn();
    fixture.componentInstance.itemSelect.subscribe(select);
    fixture.componentInstance.open = true;
    fixture.detectChanges();
    const item = fixture.nativeElement.querySelector('.app-menu__item') as HTMLElement;
    expect(item.querySelector('.app-menu__item-label')?.textContent?.trim()).toBe('One');
    expect(item.querySelector('.app-menu__item-description')?.textContent?.trim()).toBe('Description');
    expect(item.querySelector('.app-menu__counter')?.textContent?.trim()).toBe('2');
    expect(item.tagName).toBe(mode === 'link' ? 'A' : 'BUTTON');
    expect(item.getAttribute('data-guide-item')).toBe(mode === 'removable' ? null : 'one');
    expect(item.classList.contains('app-menu__item--row-primary')).toBe(mode === 'removable');
    item.addEventListener('click', event => event.preventDefault());
    item.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(select).toHaveBeenCalledOnce();
    fixture.destroy();
  });

  it('keeps tab counts, roles and matching label spans current while filtering an open menu', () => {
    const fixture = TestBed.createComponent(AppMenuComponent);
    let selected = false;
    const items = [
      { id: 'a', label: 'Banana', kind: 'checkbox', checked: () => selected },
      { id: 'b', label: 'Pear', kind: 'radio', checked: true },
      { id: 'c', label: 'Plum' }
    ];
    fixture.componentRef.setInput('kind', 'select');
    fixture.componentRef.setInput('filterable', true);
    fixture.componentRef.setInput('model', { layout: 'tabs', groups: [
      { id: 'fruit', label: 'Fruit', items },
      { id: 'other', label: 'Other', items: [{ id: 'd', label: 'Beans' }] }
    ] });
    fixture.componentInstance.open = true;
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const count = () => host.querySelector('.app-menu__counter--tabs-tab')?.textContent?.trim();
    const checkbox = host.querySelector('[data-guide-item="a"]')!;
    expect(checkbox.getAttribute('role')).toBe('menuitemcheckbox');
    expect(checkbox.getAttribute('aria-checked')).toBe('false');
    expect(host.querySelector('[data-guide-item="b"]')?.getAttribute('role')).toBe('menuitemradio');
    expect(host.querySelector('[data-guide-item="c"]')?.hasAttribute('aria-checked')).toBe(false);
    expect(count()).toBe('1');
    const filter = host.querySelector<HTMLInputElement>('.app-menu__tabs-filter-input')!;
    const search = (value: string) => {
      filter.value = value;
      filter.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    selected = true;
    search('AN');
    expect(count()).toBe('2');
    expect(checkbox.getAttribute('aria-checked')).toBe('true');
    expect(Array.from(checkbox.querySelectorAll('strong'), node => node.textContent)).toEqual(['an', 'an']);
    search('pear');
    expect(host.querySelector('[role="tablist"]')).toBeNull();
    expect(host.querySelector('strong')?.textContent).toBe('Pear');
    search('');
    expect(count()).toBe('2');
    expect(host.querySelector('strong')).toBeNull();
  });

  it('checks a live multi-selection limit once for all 150 options and releases them on deselection', () => {
    const fixture = TestBed.createComponent(AppMenuComponent);
    const chosen = new Set([0, 1]);
    const items = Array.from({ length: 150 }, (_, index) => ({
      id: String(index), kind: 'checkbox', label: String(index), checked: () => chosen.has(index)
    }));
    fixture.componentRef.setInput('kind', 'select');
    fixture.componentRef.setInput('model', { maxSelected: 2 });
    fixture.componentRef.setInput('items', items);
    fixture.componentInstance.open = true;
    const readLimit = vi.spyOn(fixture.componentInstance as unknown as {selectionLimitReached(): boolean}, 'selectionLimitReached');
    fixture.detectChanges(false);
    const buttons = fixture.nativeElement.querySelectorAll('.app-menu__item') as NodeListOf<HTMLButtonElement>;
    expect(buttons.length).toBe(150);
    expect(readLimit).toHaveBeenCalledOnce();
    expect(buttons[0].disabled).toBe(false);
    expect(buttons[149].disabled).toBe(true);
    chosen.delete(1);
    fixture.componentRef.setInput('title', 'Choose another');
    fixture.detectChanges(false);
    expect(readLimit).toHaveBeenCalledTimes(2);
    expect(buttons[1].getAttribute('aria-checked')).toBe('false');
    expect(buttons[149].disabled).toBe(false);
  });

  it('restarts and clears the trigger and option pulse together when a live counter changes', () => {
    const fixture = TestBed.createComponent(AppMenuComponent);
    let count = 1;
    const counter = () => count;
    fixture.componentRef.setInput('kind', 'select');
    fixture.componentRef.setInput('trigger', { label: 'Inbox', counter });
    fixture.componentRef.setInput('items', [{ id: 'a', label: 'Unread', counter }]);
    fixture.componentInstance.open = true;
    const pulses = () => fixture.nativeElement.querySelectorAll('.app-menu__counter--pulse').length;
    fixture.detectChanges();
    expect(pulses()).toBe(0);
    for (const n of [2, 3]) {
      count = n;
      fixture.componentRef.setInput('title', String(n));
      fixture.detectChanges();
      expect(pulses()).toBe(2);
      vi.advanceTimersByTime(900);
    }
    fixture.detectChanges();
    expect(pulses()).toBe(2);
    vi.advanceTimersByTime(800);
    fixture.detectChanges();
    expect(pulses()).toBe(0);
  });

  it('closes a mobile titled menu through the shared X without changing a selection', () => {
    vi.stubGlobal('innerWidth', 360);
    const fixture = TestBed.createComponent(AppMenuComponent);
    fixture.componentRef.setInput('kind', 'select');
    fixture.componentRef.setInput('panelMode', 'sheet');
    fixture.componentRef.setInput('title', 'Téma');
    fixture.componentRef.setInput('items', [{ id: 'a', label: 'A', kind: 'toggle', closeOnSelect: false }]);
    fixture.componentInstance.open = true;
    const selected = vi.fn();
    fixture.componentInstance.itemSelect.subscribe(selected);
    fixture.detectChanges();
    const close = fixture.nativeElement.querySelector('.app-menu__heading .popup-close') as HTMLButtonElement;
    expect(close).not.toBeNull();
    close.click();
    expect(fixture.componentInstance.open).toBe(false);
    expect(selected).not.toHaveBeenCalled();
  });

  it.each(['anchored', 'sheet'] as const)('keeps the title on desktop without an X for %s menus', panelMode => {
    vi.stubGlobal('innerWidth', 1100);
    const fixture = TestBed.createComponent(AppMenuComponent);
    fixture.componentRef.setInput('kind', 'select');
    fixture.componentRef.setInput('panelMode', panelMode);
    fixture.componentRef.setInput('title', 'Categories');
    fixture.componentRef.setInput('closeOnSelect', false);
    fixture.componentRef.setInput('items', [{ id: 'a', label: 'A', kind: 'checkbox' }]);
    fixture.componentInstance.open = true;
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.app-menu__title').textContent.trim()).toBe('Categories');
    expect(fixture.nativeElement.querySelector('.popup-close')).toBeNull();
  });

  it('uses the accessible basket name as the mobile heading without widening its icon button', () => {
    vi.stubGlobal('innerWidth', 360);
    const fixture = TestBed.createComponent(AppMenuComponent);
    fixture.componentRef.setInput('kind', 'inline');
    fixture.componentRef.setInput('panelMode', 'sheet');
    fixture.componentRef.setInput('items', [{ id: 'basket', kind: 'branch', icon: 'shopping_basket',
      ariaLabel: 'Open selected members', items: [{ id: 'one', label: 'One', closeOnSelect: false }] }]);
    fixture.detectChanges();
    (fixture.nativeElement.querySelector('.app-menu__button-row-item') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.app-menu__title').textContent.trim()).toBe('Open selected members');
    expect(fixture.nativeElement.querySelector('.app-menu__heading .popup-close')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('.app-menu__button-row-item--labelled')).toBeNull();
  });

  it('provides an X for an untitled persistent mobile menu but leaves special anchored menus alone', () => {
    vi.stubGlobal('innerWidth', 360);
    const fixture = TestBed.createComponent(AppMenuComponent);
    fixture.componentRef.setInput('kind', 'select');
    fixture.componentRef.setInput('panelMode', 'sheet');
    fixture.componentRef.setInput('closeOnSelect', false);
    fixture.componentRef.setInput('items', [{ id: 'a', label: 'A', kind: 'toggle' }]);
    fixture.componentInstance.open = true;
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.popup-close')).not.toBeNull();
    fixture.componentRef.setInput('panelMode', 'anchored');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.popup-close')).toBeNull();
    fixture.componentRef.setInput('panelMode', 'sheet');
    fixture.componentRef.setInput('items', [{ id: 'rate', kind: 'rate' }]);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.popup-close')).toBeNull();
  });

  it('adds only the configured selection maximum to the common menu heading', () => {
    const fixture = TestBed.createComponent(AppMenuComponent);
    fixture.componentRef.setInput('kind', 'select');
    fixture.componentRef.setInput('title', 'Téma');
    fixture.componentRef.setInput('items', [{ id: 'a', label: 'A', kind: 'toggle' }]);
    fixture.componentRef.setInput('model', { maxSelected: 3 });
    fixture.componentInstance.open = true;
    fixture.detectChanges();
    const heading = () => (fixture.nativeElement as HTMLElement).querySelector('.app-menu__title')?.textContent?.replace(/\s+/g, ' ').trim();
    expect(heading()).toBe('Téma (max. 3 db)');
    fixture.componentRef.setInput('model', { maxSelected: 1 });
    fixture.detectChanges();
    expect(heading()).toBe('Téma (max. 1 db)');
    fixture.componentRef.setInput('model', { maxSelected: null });
    fixture.detectChanges();
    expect(heading()).toBe('Téma');
  });

  it('fits labelled action buttons to content by default and fills only when configured', () => {
    const fixture = TestBed.createComponent(AppMenuComponent);
    fixture.componentRef.setInput('kind', 'inline');
    fixture.componentRef.setInput('layout', 'row');
    fixture.componentRef.setInput('items', [
      { id: 'cancel', label: 'Cancel', layout: 'action' },
      { id: 'join', label: 'Join', layout: 'action' }
    ]);
    fixture.detectChanges();
    expect(fixture.nativeElement.classList.contains('app-menu-host--content-actions')).toBe(true);
    fixture.componentRef.setInput('model', { actionSizing: 'fill' });
    fixture.detectChanges();
    expect(fixture.nativeElement.classList.contains('app-menu-host--content-actions')).toBe(false);
    fixture.componentRef.setInput('model', { actionSizing: 'content' });
    fixture.detectChanges();
    expect(fixture.nativeElement.classList.contains('app-menu-host--content-actions')).toBe(true);
  });

  it('reveals a successfully replaced image after an earlier request failed', () => {
    const fixture = TestBed.createComponent(AppMenuComponent);
    fixture.componentRef.setInput('kind', 'inline');
    fixture.componentRef.setInput('layout', 'row');
    fixture.componentRef.setInput('items', [{ id: 'avatar', kind: 'action', layout: 'image',
      imageUrl: '/private-photo.webp', imageFallback: 'U', disabled: true,
      progress: { state: 'loading', shape: 'circle' } }]);
    fixture.detectChanges();
    const image = fixture.nativeElement.querySelector('img') as HTMLImageElement;
    image.dispatchEvent(new Event('error'));
    expect(image.hidden).toBe(true);
    image.src = 'data:image/webp;base64,UklGRg==';
    image.dispatchEvent(new Event('load'));
    expect(image.hidden).toBe(false);
    expect(fixture.nativeElement.querySelector('[data-app-menu-image-fallback]').hidden).toBe(true);
    expect(fixture.nativeElement.querySelector('button').disabled).toBe(true);
    expect(fixture.nativeElement.querySelector('.app-menu__button-row-ring')).not.toBeNull();
  });

  it('keeps a short press as a custom trigger action without starting a drag', () => {
    const { dragEvents, itemSelections, trigger } = createMenu();

    trigger.dispatchEvent(pointerEvent('pointerdown', 120, 120));
    vi.advanceTimersByTime(349);
    window.dispatchEvent(pointerEvent('pointerup', 120, 120));
    trigger.click();

    expect(dragEvents).toEqual([]);
    expect(itemSelections).toHaveLength(1);
  });

  it('ignores a queued hold callback after the pointer has already been released', () => {
    const { dragEvents, itemSelections, trigger } = createMenu();
    trigger.dispatchEvent(pointerEvent('pointerdown', 120, 120));
    // Simulate cancellation arriving too late to remove the already queued task.
    const cancel = vi.spyOn(globalThis, 'clearTimeout').mockImplementationOnce(() => {});
    try {
      window.dispatchEvent(pointerEvent('pointerup', 120, 120));
      expect(cancel).toHaveBeenCalled();
      vi.advanceTimersByTime(350);
      trigger.click();
      expect(dragEvents).toEqual([]);
      expect(itemSelections).toHaveLength(1);
    } finally { cancel.mockRestore(); }
  });

  it('keeps the pointer offset when a drag loses the browser viewport', () => {
    const { dragEvents, dragPositions, trigger } = createMenu();
    trigger.dispatchEvent(pointerEvent('pointerdown', 120, 120));
    vi.advanceTimersByTime(350);
    const browser = window;
    vi.stubGlobal('window', undefined);
    try {
      browser.dispatchEvent(pointerEvent('pointermove', 10, 5));
    } finally { vi.stubGlobal('window', browser); }
    browser.dispatchEvent(pointerEvent('pointerup', 10, 5));
    expect(dragPositions).toEqual([{ x: -110, y: -115 }]);
    expect(dragEvents.at(-1)).toMatchObject({ phase: 'end', centerX: 10, centerY: 5 });
  });

  it('emits start, move, and end after activation and suppresses the ensuing trigger click', () => {
    const {
      component,
      dragEvents,
      dragPositions,
      itemSelections,
      trigger
    } = createMenu();

    trigger.dispatchEvent(pointerEvent('pointerdown', 120, 120));
    vi.advanceTimersByTime(350);

    expect(dragEvents.map(event => event.phase)).toEqual(['start']);
    expect(dragEvents[0]).toMatchObject({
      position: { x: 0, y: 0 },
      centerX: 120,
      centerY: 120,
      moved: false
    });

    window.dispatchEvent(pointerEvent('pointermove', 135, 140));

    expect(dragPositions).toEqual([{ x: 15, y: 20 }]);
    expect(dragEvents.map(event => event.phase)).toEqual(['start', 'move']);
    expect(dragEvents[1]).toMatchObject({
      position: { x: 15, y: 20 },
      centerX: 135,
      centerY: 140,
      moved: true
    });
    expect(component.dragPosition).toEqual({ x: 15, y: 20 });

    window.dispatchEvent(pointerEvent('pointerup', 135, 140));
    trigger.click();

    expect(dragEvents.map(event => event.phase)).toEqual(['start', 'move', 'end']);
    expect(itemSelections).toEqual([]);

    trigger.click();
    expect(itemSelections).toHaveLength(1);
  });

  it('suppresses clicks across consecutive cancelled gestures and accepts the next intentional press', () => {
    const { dragEvents, itemSelections, trigger } = createMenu();
    for (const x of [140, 160]) {
      trigger.dispatchEvent(pointerEvent('pointerdown', 120, 120));
      window.dispatchEvent(pointerEvent('pointermove', x, 120));
      window.dispatchEvent(pointerEvent('pointercancel', x, 120));
      trigger.click();
    }
    expect(itemSelections).toEqual([]);
    vi.advanceTimersByTime(350);
    expect(dragEvents).toEqual([]);
    trigger.click();
    expect(itemSelections).toHaveLength(1);
  });

  it('emits cancel when an activated drag receives pointercancel', () => {
    const { dragEvents, trigger } = createMenu();

    trigger.dispatchEvent(pointerEvent('pointerdown', 120, 120));
    vi.advanceTimersByTime(350);
    window.dispatchEvent(pointerEvent('pointercancel', 120, 120));

    expect(dragEvents.map(event => event.phase)).toEqual(['start', 'cancel']);
  });

  it('cancels pending activation when movement exceeds the tolerance before the delay', () => {
    const { dragEvents, dragPositions, itemSelections, trigger } = createMenu();

    trigger.dispatchEvent(pointerEvent('pointerdown', 120, 120));
    window.dispatchEvent(pointerEvent('pointermove', 127, 120));
    vi.advanceTimersByTime(350);
    window.dispatchEvent(pointerEvent('pointerup', 127, 120));
    trigger.click();

    expect(dragEvents).toEqual([]);
    expect(dragPositions).toEqual([]);
    expect(itemSelections).toEqual([]);
  });

  it('ignores a secondary pointer and a right click while keeping the primary drag alive', () => {
    const { dragEvents, dragPositions, trigger } = createMenu();
    trigger.dispatchEvent(new PointerEvent('pointerdown', { isPrimary: true, pointerType: 'mouse', button: 2 }));
    trigger.dispatchEvent(new PointerEvent('pointerdown', { isPrimary: false, pointerType: 'touch' }));
    vi.advanceTimersByTime(350);
    expect(dragEvents).toEqual([]);

    trigger.dispatchEvent(pointerEvent('pointerdown', 120, 120));
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 9, clientX: 1000, clientY: 500 }));
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 9 }));
    window.dispatchEvent(pointerEvent('pointermove', 121, 121));
    vi.advanceTimersByTime(350);
    window.dispatchEvent(pointerEvent('pointermove', 123, 121));
    window.dispatchEvent(pointerEvent('pointerup', 123, 121));
    expect(dragEvents.map(event => event.phase)).toEqual(['start', 'move', 'end']);
    expect(dragPositions).toEqual([{ x: 3, y: 1 }]);
    expect(dragEvents[2].moved).toBe(false);
  });

  it('keeps the entire floating button inside the viewport and emits no duplicate position at the edge', () => {
    vi.stubGlobal('innerWidth', 360);
    vi.stubGlobal('innerHeight', 640);
    const { dragEvents, dragPositions, itemSelections, trigger } = createMenu();
    trigger.dispatchEvent(pointerEvent('pointerdown', 120, 120));
    vi.advanceTimersByTime(350);
    window.dispatchEvent(pointerEvent('pointermove', -50, -20));
    window.dispatchEvent(pointerEvent('pointermove', -100, -90));
    window.dispatchEvent(pointerEvent('pointermove', 550, 900));
    window.dispatchEvent(pointerEvent('pointerup', 550, 900));
    expect(dragPositions).toEqual([{ x: -92, y: -92 }, { x: 212, y: 492 }]);
    expect(dragEvents.at(-1)).toMatchObject({ phase: 'end', centerX: 332, centerY: 612 });
    vi.advanceTimersByTime(1);
    trigger.click();
    expect(itemSelections).toHaveLength(1);
  });

  it('repositions an offscreen floating trigger after a viewport resize and leaves a static trigger alone', () => {
    const { component, dragPositions } = createMenu();
    component.dragPosition = { x: 0.4, y: Number.NaN };
    expect(component.dragPosition).toEqual({ x: 0, y: 0 });
    window.dispatchEvent(new Event('resize'));
    expect(dragPositions).toHaveLength(0);
    vi.stubGlobal('innerWidth', 140);
    vi.stubGlobal('innerHeight', 132);
    window.dispatchEvent(new Event('resize'));
    expect(component.dragPosition).toEqual({ x: -8, y: -16 });
    component.dragPosition = null;
    window.dispatchEvent(new Event('resize'));
    expect(dragPositions).toEqual([{ x: -8, y: -16 }]);
  });

  it('suppresses the native context menu only for a draggable trigger', () => {
    const { component, trigger } = createMenu();
    const draggableContextMenu = new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true
    });

    trigger.dispatchEvent(draggableContextMenu);
    expect(draggableContextMenu.defaultPrevented).toBe(true);

    component.dragPosition = null;
    const staticContextMenu = new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true
    });
    trigger.dispatchEvent(staticContextMenu);

    expect(staticContextMenu.defaultPrevented).toBe(false);
  });

  it('does not trap an overflow-enabled popup menu inside the popup boundary', () => {
    const fixture = TestBed.createComponent(AppMenuComponent);
    const componentView = fixture.componentInstance as unknown as {
      isMenuLayoutBoundary: (element: HTMLElement, style: CSSStyleDeclaration) => boolean;
    };
    const panel = document.createElement('section');
    panel.className = 'ui-popup__panel ui-popup__panel--overflow-visible';
    const body = document.createElement('div');
    body.className = 'ui-popup__body ui-popup__body--overflow';
    const visibleStyle = {
      overflow: 'visible',
      overflowX: 'visible',
      overflowY: 'visible'
    } as CSSStyleDeclaration;

    expect(componentView.isMenuLayoutBoundary(panel, visibleStyle)).toBe(false);
    expect(componentView.isMenuLayoutBoundary(body, visibleStyle)).toBe(false);

    const scrollingStyle = {
      overflow: 'auto',
      overflowX: 'hidden',
      overflowY: 'auto'
    } as CSSStyleDeclaration;
    expect(componentView.isMenuLayoutBoundary(body, scrollingStyle)).toBe(true);
  });

  it('renders generic images in the selected trigger and normal list with a load fallback', () => {
    const fixture = TestBed.createComponent(AppMenuComponent);
    const component = fixture.componentInstance;
    component.kind = 'select';
    component.trigger = {
      label: 'Stripe',
      imageUrl: 'assets/payment-providers/stripe.svg',
      imageAlt: 'Stripe',
      layout: 'field'
    };
    component.items = [{
      id: 'barion',
      label: 'Barion',
      imageUrl: 'assets/payment-providers/barion.svg',
      imageAlt: 'Barion',
      kind: 'radio',
      palette: 'blue'
    }];
    component.open = true;

    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const triggerImage = host.querySelector<HTMLImageElement>(
      '.app-menu__trigger-image img'
    );
    const itemImage = host.querySelector<HTMLImageElement>(
      '.app-menu__item-image img'
    );
    expect(triggerImage?.getAttribute('src')).toBe(
      'assets/payment-providers/stripe.svg'
    );
    expect(triggerImage?.alt).toBe('Stripe');
    expect(itemImage?.getAttribute('src')).toBe(
      'assets/payment-providers/barion.svg'
    );
    expect(itemImage?.alt).toBe('Barion');

    itemImage?.dispatchEvent(new Event('error'));

    const fallback = host.querySelector<HTMLElement>(
      '.app-menu__item-image [data-app-menu-image-fallback]'
    );
    expect(itemImage?.hidden).toBe(true);
    expect(fallback?.hidden).toBe(false);
    expect(fallback?.textContent?.trim()).toBe('B');
  });

  it('renders a labelled inline toggle as a button by default', () => {
    const fixture = TestBed.createComponent(AppMenuComponent);
    const component = fixture.componentInstance;
    component.kind = 'inline';
    component.layout = 'row';
    component.items = [{
      id: 'https-enabled',
      label: 'On',
      kind: 'toggle',
      layout: 'pill',
      active: true,
      checked: true
    }];

    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('.app-menu__button-row-label')?.textContent?.trim())
      .toBe('On');
    expect(
      host.querySelector(
        '.app-menu__button-row-toggle.app-menu__tabs-toggle--active'
      )
    ).toBeNull();
  });

  it('renders the switch indicator when a labelled inline toggle config enables it', () => {
    const fixture = TestBed.createComponent(AppMenuComponent);
    const component = fixture.componentInstance;
    component.kind = 'inline';
    component.layout = 'row';
    component.items = [{
      id: 'https-enabled',
      surface: 'tinted',
      label: 'On',
      kind: 'toggle',
      layout: 'pill',
      active: true,
      checked: true,
      showToggleIndicator: true
    }];

    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    expect(
      host.querySelector(
        '.app-menu__button-row-item--surface-tinted .app-menu__button-row-toggle.app-menu__tabs-toggle--active'
      )
    ).not.toBeNull();
  });

  it('reopens a hierarchical select at the branch containing its active item', () => {
    const fixture = TestBed.createComponent(AppMenuComponent);
    const component = fixture.componentInstance;
    component.kind = 'select';
    component.trigger = {
      label: 'Transport',
      layout: 'pill'
    };
    component.items = [{
      id: 'transport',
      label: 'Transport',
      kind: 'branch',
      items: [{
        id: 'all-transport',
        label: 'All Transport',
        kind: 'radio',
        active: true,
        checked: true,
        showCheck: true
      }, {
        id: 'suv',
        label: 'SUV',
        kind: 'radio'
      }]
    }];
    component.open = true;

    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('.app-menu__branch-title')?.textContent?.trim()).toBe('Transport');
    expect(host.querySelector('.app-menu__item--active .app-menu__item-label')?.textContent?.trim())
      .toBe('All Transport');
    expect(host.querySelector('.app-menu__item--active .app-menu__item-check')).not.toBeNull();
  });
  function renderMenu(config:Record<string,unknown>) {
    const fixture = TestBed.createComponent(AppMenuComponent);
    const menu = fixture.componentInstance;
    const selected = vi.fn();
    menu.itemSelect.subscribe(selected);
    function apply(inputs:Record<string,unknown>) {
      for (const [name,value] of Object.entries(inputs)) fixture.componentRef.setInput(name,value);
      fixture.detectChanges();
    }
    apply(config);
    const host = fixture.nativeElement as HTMLElement;
    const get = (selector:string) => host.querySelector<HTMLElement>(selector)!;
    const click = (selector:string) => {get(selector).click();fixture.detectChanges();};
    return {fixture,host,menu,apply,get,click,selected};
  }

  it('opens a select from its trigger, ignores pointer presses inside, and closes when its last choice disappears', () => {
    const {apply,get,click,menu,host,selected} = renderMenu({kind:'select',trigger:{imageFallback:'MB',label:'Member'},
      items:[{id:'one',label:'One',imageFallback:'O',detail:'4 spaces'}]});
    expect(get('.app-menu__trigger').textContent).toContain('MB');
    click('.app-menu__trigger');
    expect(get('.app-menu__item-image').textContent?.trim()).toBe('O');
    expect(get('.app-menu__item-detail').textContent).toBe('4 spaces');
    get('.app-menu__item').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));
    expect(menu.open).toBe(true);
    apply({items:[{id:'heading',kind:'section',label:'Empty'}]});
    expect(host.querySelector('[role=menu]')).toBeNull();
    expect(selected).not.toHaveBeenCalled();
  });

  it('dismisses the mobile list through its backdrop and keeps fixed panels under host control', () => {
    vi.stubGlobal('innerWidth',370);
    const {apply,click,menu,selected} = renderMenu({kind:'inline',layout:'list',panelMode:'sheet',
      trigger:{label:'More'},items:[{id:'one',label:'One'}]});
    click('.app-menu__trigger');
    document.body.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));
    expect(menu.open).toBe(true);
    click('.app-menu__backdrop');
    expect(menu.open).toBe(false);
    apply({panelMode:'fixed',open:true});
    window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));
    document.body.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));
    expect(menu.open).toBe(true);
    expect(selected).not.toHaveBeenCalled();
  });

  it('uses the deepest branch heading and limit and closes the mobile branch without choosing an item', () => {
    vi.stubGlobal('innerWidth',370);
    const {click,get,menu,selected} = renderMenu({kind:'select',panelMode:'sheet',closeOnSelect:false,model:{maxSelected:5},
      items:[{id:'regions',kind:'branch',label:'Regions',items:[
        {id:'cities',kind:'branch',label:'Cities',model:{maxSelected:3},items:[{id:'vienna',label:'Vienna'}]}
      ]}],open:true});
    expect(get('.app-menu__selection-limit').textContent).toContain('5');
    click('[data-guide-item=regions]');
    click('[data-guide-item=cities]');
    expect(get('.app-menu__branch-title').textContent).toContain('Cities');
    expect(get('.app-menu__selection-limit').textContent).toContain('3');
    click('.app-menu__branch-back');
    expect(get('.app-menu__branch-title').textContent).toContain('Regions');
    click('.app-menu__branch-close');
    expect(menu.open).toBe(false);
    expect(selected).not.toHaveBeenCalled();
  });

  it('renders independent status and group actions without closing on a persistent selection', () => {
    const {click,get,menu,selected} = renderMenu({kind:'select',open:true,items:[
      {id:'section',kind:'section',label:'People',icon:'group',headerActions:[
        {id:'show',kind:'toggle',label:'All',icon:'done_all',checked:true,closeOnSelect:false},
        {id:'clear',ariaLabel:'Clear',icon:'delete'}
      ]},
      {id:'one',label:'One',removable:true,removeIcon:' '},
      {id:'two',icon:'person',removable:true}
    ]});
    expect(get('.app-menu__section-label mat-icon').textContent).toBe('group');
    expect(get('[aria-label="Remove item"] mat-icon').textContent).toBe('close');
    expect(get('[aria-label="Remove One"] mat-icon').textContent).toBe('close');
    click('.app-menu__section-action');
    expect(menu.open).toBe(true);
    expect(selected).toHaveBeenLastCalledWith(expect.objectContaining({id:'show',action:'select'}));
    click('[aria-label=Clear]');
    expect(menu.open).toBe(false);
  });

  it('keeps the icon and label at the start and the arrow at the end of a wide pill', () => {
    const {get} = renderMenu({kind:'inline',items:[
      {id:'schedule',label:'Once',icon:'event_repeat',layout:'pill',kind:'action',trailingIcon:'chevron_right'},
      {id:'plain',label:'Save',layout:'pill',kind:'action'}
    ]});
    const button = get('[data-guide-item=schedule]');
    button.style.width = '152px';
    const main = get('[data-guide-item=schedule] .app-menu__button-row-main');
    expect(main.querySelector('mat-icon')?.textContent).toBe('event_repeat');
    expect(main.querySelector('.app-menu__button-row-label')?.textContent).toBe('Once');
    expect(button.lastElementChild?.textContent?.trim()).toBe('chevron_right');
    expect(getComputedStyle(main).flexGrow).toBe('1');
    expect(getComputedStyle(main).justifyContent).toBe('flex-start');
    expect(getComputedStyle(get('[data-guide-item=plain] .app-menu__button-row-main')).justifyContent).toBe('center');
  });

  it('renders an image stack, image-only buttons and compact avatar labels with load fallback', () => {
    const {get,host} = renderMenu({kind:'inline',items:[
      {id:'stack',layout:'image-stack',imageStack:[
        {id:'one',imageUrl:'/one.jpg',imageAlt:'First'},{id:'two',imageFallback:'JW'},{id:'three'}
      ]},
      {id:'empty',layout:'image',imageFallback:'AB'},
      {id:'placeholder',layout:'image',icon:'person'},
      {id:'user',label:'Jane',layout:'pill',imageUrl:'/jane.jpg',imageShape:'circle',imageFallback:'J',trailingIcon:'edit'},
      {id:'label',label:'Guest',layout:'action',imageFallback:'G'}
    ]});
    expect(host.querySelectorAll('.app-menu__button-row-stack-image')).toHaveLength(3);
    expect(get('.app-menu__button-row-stack-image img').getAttribute('alt')).toBe('First');
    expect(get('[data-guide-item=stack]').textContent).toContain('JW');
    expect(get('[data-guide-item=empty]').textContent).toContain('AB');
    expect(get('[data-guide-item=placeholder]').textContent).toContain('person');
    expect(get('[data-guide-item=label] .app-menu__item-image').textContent).toBe('G');
    expect(get('.app-menu__button-row-caret').textContent).toBe('edit');
    const avatar = get('.app-menu__item-image--circle img');
    const fallback = get('.app-menu__item-image--circle [data-app-menu-image-fallback]');
    avatar.dispatchEvent(new Event('error'));
    expect(avatar.hidden).toBe(true);
    expect(fallback.hidden).toBe(false);
    avatar.dispatchEvent(new Event('load'));
    expect(avatar.hidden).toBe(false);
    expect(fallback.hidden).toBe(true);
  });

  it('updates big action counters from external values, pulses live changes and clears stale pulses', () => {
    const items = [{id:'inbox',layout:'big',label:'Inbox',description:'New messages',counter:1,
      counterPalette:'green',counterTone:'success',trailingIcon:'mail'},
      {id:'archive',layout:'big',detail:'All messages',counter:2}];
    const {apply,get} = renderMenu({kind:'inline',items,value:{inbox:4}});
    const counter = () => get('[data-guide-item=inbox] .app-menu__counter');
    expect(counter().textContent?.trim()).toBe('4');
    expect(counter().classList.contains('app-menu__counter--success')).toBe(true);
    expect(get('[data-guide-item=inbox] .app-menu__button-row-detail').textContent).toContain('New messages');
    expect(get('[data-guide-item=archive] .app-menu__button-row-detail').textContent).toContain('All messages');
    apply({value:{inbox:'New'}});
    expect(counter().textContent?.trim()).toBe('New');
    expect(counter().classList.contains('app-menu__counter--pulse')).toBe(true);
    apply({value:null});
    expect(counter().textContent?.trim()).toBe('1');
    expect(counter().classList.contains('app-menu__counter--pulse')).toBe(false);
  });

  it('keeps the selection limit across tabs and displays text icons, descriptions and palette counters', () => {
    const {host,get} = renderMenu({kind:'select',model:{layout:'tabs',maxSelected:2,groups:[
      {id:'team',icon:'group',label:'Team',items:[
        {id:'mine',label:'Mine',kind:'checkbox',checked:true,description:'Assigned to me',counter:3,counterPalette:'blue'},
        {id:'other',label:'Other',kind:'checkbox',counter:2},
        {id:'currency',layout:'icon',iconKind:'text',icon:'€'}
      ]},
      {id:'members',icon:'person',items:[{id:'everyone',kind:'checkbox',checked:true}]}
    ]}});
    expect(get('[role=tab] mat-icon').textContent).toBe('group');
    expect(get('.app-menu__tabs-item-icon--text').textContent).toBe('€');
    expect(get('.app-menu__tabs-item-description').textContent).toBe('Assigned to me');
    expect(get('.app-menu__tabs-item .app-menu__counter--palette').textContent?.trim()).toBe('3');
    const checks = host.querySelectorAll<HTMLButtonElement>('[role=menuitemcheckbox]');
    expect(checks[0].disabled).toBe(false);
    expect(checks[1].disabled).toBe(true);
  });

  it('keeps the limit on inline actions, preserving selected choices when compact mode hides labels', () => {
    vi.stubGlobal('innerWidth',380);
    const {get,host} = renderMenu({kind:'inline',model:{maxSelected:2},items:[
      {id:'first',kind:'checkbox',checked:true},
      {id:'second',kind:'checkbox',checked:true},
      {id:'last',kind:'checkbox'},
      {id:'compact',kind:'select-trigger',compactOnMobile:true,label:'Choose',icon:'menu'},
      {id:'normal',kind:'select-trigger',label:'Choose',icon:'menu'}
    ]});
    expect(get('[data-guide-item=first]').hasAttribute('disabled')).toBe(false);
    expect(get('[data-guide-item=last]').hasAttribute('disabled')).toBe(true);
    expect(host.querySelector('[data-guide-item=compact] .app-menu__button-row-label')).toBeNull();
    expect(get('[data-guide-item=normal] .app-menu__button-row-label').textContent).toBe('Choose');
  });

});

function createMenu(): {
  component: AppMenuComponent;
  dragEvents: AppMenuDragEvent[];
  dragPositions: Array<{ x: number; y: number }>;
  itemSelections: unknown[];
  trigger: HTMLButtonElement;
} {
  const fixture = TestBed.createComponent(AppMenuComponent);
  const component = fixture.componentInstance;
  const dragEvents: AppMenuDragEvent[] = [];
  const dragPositions: Array<{ x: number; y: number }> = [];
  const itemSelections: unknown[] = [];

  component.kind = 'fab';
  component.dragPosition = { x: 0, y: 0 };
  component.trigger = {
    id: 'notifications',
    label: 'Notifications',
    icon: 'notifications',
    layout: 'icon',
    action: 'custom'
  };
  component.dragStateChange.subscribe(event => dragEvents.push(event));
  component.dragPositionChange.subscribe(position => dragPositions.push(position));
  component.itemSelect.subscribe(event => itemSelections.push(event));
  fixture.detectChanges();

  const host = fixture.nativeElement as HTMLElement;
  Object.defineProperty(host, 'getBoundingClientRect', {
    configurable: true,
    value: () => new DOMRect(100, 100, 40, 40)
  });
  const trigger = host.querySelector<HTMLButtonElement>('.app-menu__trigger');
  if (!trigger) {
    throw new Error('Expected AppMenu trigger button.');
  }

  return {
    component,
    dragEvents,
    dragPositions,
    itemSelections,
    trigger
  };
}

function pointerEvent(
  type: 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel',
  clientX: number,
  clientY: number
): PointerEvent {
  return new PointerEvent(type, {
    bubbles: true,
    button: 0,
    clientX,
    clientY,
    isPrimary: true,
    pointerId: 7,
    pointerType: 'mouse'
  });
}
