import { OverlayNavigationStore } from '../../stores/overlay/overlay-navigation.store';
import { Component, signal, ChangeDetectionStrategy } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FORM_FLOW_BUILTIN_CONTROLS, PopupComponent, PopupPresenceStore, type PopupDateInputControl, type PopupMenuControl } from '@fssrepository/myscoutee-components';

import { GUIDE_CONTEXT, UI_TRANSLATIONS } from '@fssrepository/myscoutee-components';

@Component({ imports: [PopupComponent], changeDetection: ChangeDetectionStrategy.Eager,
 template: `
  <app-popup [active]="open()" [model]="{title: 'Profile'}"><input value="cached"></app-popup>
` })
class RetainedPopup { open = signal(true); }

@Component({ imports: [PopupComponent], changeDetection: ChangeDetectionStrategy.Eager,
 template: `
  <app-popup [model]="{title: 'Parent'}"><input value="draft"></app-popup>
  @if (childOpen()) {
    <app-popup [model]="{title: 'Child'}" (closeRequested)="childOpen.set(false)">Details</app-popup>
  }
` })
class StackedPopups { childOpen = signal(false); }

describe('popup controls', () => {
  afterEach(() => { TestBed.resetTestingModule(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it('shares action markup and preserves live and zero counters at both positions', () => {
    const fixture = TestBed.createComponent(PopupComponent);
    const value = signal(0);
    const selected = vi.fn();
    const action = { id: 'header', label: 'Inbox', variant: 'badge', counter: { value } };
    fixture.componentRef.setInput('model', { title: 'Test', onAction: selected, headerActions: [action],
      toolbarControls: [{ ...action, id: 'tool', icon: 'mail', counter: value }] });
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const labels = () => Array.from(host.querySelectorAll('.ui-popup__action-counter'), el => el.textContent?.trim());
    expect(labels()).toEqual([]);
    value.set(4);
    fixture.detectChanges();
    expect(labels()).toEqual(['4', '4']);
    const button = host.querySelector<HTMLButtonElement>('[data-guide-control="header"]')!;
    expect(button.classList.contains('ui-popup__action--badge')).toBe(true);
    expect(button.querySelector('mat-icon')).toBeNull();
    button.click();
    expect(selected).toHaveBeenCalledOnce();
    value.set(0);
    fixture.detectChanges();
    expect(labels()).toEqual([]);
  });

  it('preserves host-specific action metadata and counters in a popup', () => {
    const action = { id: 'later', kind: 'reminder', icon: 'alarm', label: 'Later', counter: 2 };
    const selected = vi.fn();
    const fixture = TestBed.createComponent(PopupComponent);
    fixture.componentRef.setInput('model', { headerActions: [action], onAction: selected });
    fixture.detectChanges();
    const button: HTMLButtonElement = fixture.nativeElement.querySelector('[data-guide-control="later"]');
    expect(button.querySelector('.ui-popup__action-counter')?.textContent?.trim()).toBe('2');
    button.click();
    expect(selected).toHaveBeenCalledWith(expect.objectContaining({ action }));
  });

  it('retains the assigned stacking layer when a presence provider cannot report a layer on reactivation', () => {
    const presence = TestBed.inject(PopupPresenceStore);
    const fixture = TestBed.createComponent(RetainedPopup);
    const parent = presence.register(3200);
    fixture.detectChanges();
    const surface: HTMLElement = fixture.nativeElement.querySelector('.ui-popup');
    const layer = presence.topLayer();
    expect(layer).toBeGreaterThan(3200);
    fixture.componentInstance.open.set(false);
    fixture.detectChanges();
    presence.unregister(parent);
    vi.spyOn(presence, 'layer').mockReturnValueOnce(null);
    fixture.componentInstance.open.set(true);
    fixture.detectChanges();
    expect(surface.style.zIndex).toBe(String(layer));
  });

  it('finishes a single exit before the owner can remove the whole popup', async () => {
    const fixture = TestBed.createComponent(PopupComponent);
    const onClose = vi.fn();
    fixture.componentRef.setInput('model', { title: 'Details', onClose });
    fixture.detectChanges();
    const surface = fixture.nativeElement.querySelector('.ui-popup');
    let finish!: () => void;
    const finished = new Promise<void>(resolve => { finish = resolve; });
    surface.querySelector('.ui-popup__panel').getAnimations = () => [{ transitionProperty: 'translate', finished }];
    const close = surface.querySelector('.ui-popup__close');
    close.click();
    close.click();
    expect(onClose).not.toHaveBeenCalled();
    finish();
    await finished;
    expect(onClose).toHaveBeenCalledOnce();
    expect(surface.classList.contains('ui-popup--leaving')).toBe(false);
  });

  it('does not load date controls for an ordinary popup', () => {
    const load = vi.spyOn(FORM_FLOW_BUILTIN_CONTROLS['date-input'], 'load');
    const fixture = TestBed.createComponent(PopupComponent);
    fixture.componentRef.setInput('model', { title: 'Details' });
    fixture.detectChanges();
    expect(load).not.toHaveBeenCalled();
  });

  it.each(['headerControls', 'toolbarControls'])('preserves the group action and its context in %s', position => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {},
      addListener() {}, removeListener() {} }));
    const item = { id: 'preview', label: 'Preview', icon: 'visibility', context: { documentId: 'draft' } };
    const control: PopupMenuControl = {
      kind: 'menu', id: 'documents', menuKind: 'inline', guideFieldId: 'document-menu',
      model: { groups: [{ id: 'actions', items: [item] }] }
    };
    const fixture = TestBed.createComponent(PopupComponent);
    const onMenuSelect = vi.fn();
    fixture.componentRef.setInput('model', { title: 'Details', [position]: [control], onMenuSelect });
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const menu = root.querySelector('[data-guide-control="documents"]');
    expect(menu?.getAttribute('data-guide-field')).toBe('document-menu');
    const button = menu?.querySelector<HTMLButtonElement>('[data-guide-item="preview"]');
    expect(button).toBeTruthy();
    button!.click();
    expect(onMenuSelect).toHaveBeenCalledExactlyOnceWith({
      control, itemSelect: expect.objectContaining({ id: item.id, context: item.context })
    });
  });

  it.each(['header', 'toolbar-start', 'toolbar-end'])('keeps the %s action and its event context in the shared template', location => {
    const control = { id: 'apply', label: 'Apply', icon: 'check', guideFieldId: 'apply-action',
      align: location === 'toolbar-end' ? 'end' : 'start' };
    const key = location === 'header' ? 'headerControls' : 'toolbarControls';
    const fixture = TestBed.createComponent(PopupComponent);
    const action = vi.fn();
    fixture.componentInstance.action.subscribe(action);
    fixture.componentRef.setInput('model', { title: 'Details', [key]: [control] });
    fixture.detectChanges();
    const button = fixture.nativeElement.querySelector('[data-guide-control="apply"]') as HTMLButtonElement;
    expect(button.getAttribute('data-guide-field')).toBe('apply-action');
    button.click();
    expect(action).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ action: control }));
    fixture.destroy();
  });

  it.each(['header', 'toolbar-start', 'toolbar-end'])('retains %s date value, callbacks and guide attributes', async location => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {},
      addListener() {}, removeListener() {} }));
    const control: PopupDateInputControl = {
      id: 'date', kind: 'date-input', guideFieldId: 'filter-date',
      align: location === 'toolbar-end' ? 'end' : 'start',
      model: { valueFormat: 'iso-date', updateOn: 'blur' }, value: '2026-10-04'
    };
    const controls = location === 'header' ? 'headerControls' : 'toolbarControls';
    const fixture = TestBed.createComponent(PopupComponent);
    const changed = vi.fn();
    fixture.componentInstance.dateInputChange.subscribe(changed);
    fixture.componentRef.setInput('model', { title: 'Details', [controls]: [control] });
    fixture.detectChanges();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('app-date-input input')).not.toBeNull();
    });
    const host = fixture.nativeElement.querySelector('app-date-input') as HTMLElement;
    expect(host.classList.contains('ui-popup__date-input')).toBe(true);
    expect(host.getAttribute('data-guide-control')).toBe('date');
    expect(host.getAttribute('data-guide-field')).toBe('filter-date');
    const input = host.querySelector('input')!;
    expect(input.value).toBe('2026/10/04');
    expect(changed).not.toHaveBeenCalled();
    input.value = '2026/11/05';
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new Event('blur'));
    fixture.detectChanges();
    expect(changed).toHaveBeenCalledExactlyOnceWith({ control, value: '2026-11-05' });
    fixture.componentRef.setInput('model', { title: 'Details', [controls]: [
      { ...control, value: '2027-01-01', model: { ...control.model, disabled: true } }
    ] });
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(input.value).toBe('2027/01/01');
    expect(input.disabled).toBe(true);
    expect(host).toBe(fixture.nativeElement.querySelector('app-date-input'));
  });
});

describe('retained popup visibility', () => {
  afterEach(() => TestBed.resetTestingModule());
  it('keeps content while releasing the modal layer and hidden-popup selector on close', () => {
    TestBed.configureTestingModule({ imports: [RetainedPopup], providers: [
      { provide: UI_TRANSLATIONS, useValue: { revision: () => 0, currentLanguage: () => 'en', translate: (text: string) => text } }
    ] });
    const fixture = TestBed.createComponent(RetainedPopup);
    const presence = TestBed.inject(PopupPresenceStore);
    fixture.detectChanges();
    const input = fixture.nativeElement.querySelector('input');
    expect(presence.visible()).toBe(true);
    fixture.componentInstance.open.set(false); fixture.detectChanges();
    expect(presence.visible()).toBe(false);
    expect(fixture.nativeElement.querySelector('.ui-popup')).toBeNull();
    expect(fixture.nativeElement.querySelector('input')).toBe(input);
    expect(input.closest('[style]').style.display).toBe('none');
    expect(input.closest('.ui-popup-surface').hasAttribute('inert')).toBe(true);
    fixture.componentInstance.open.set(true); fixture.detectChanges();
    expect(presence.visible()).toBe(true);
    expect(fixture.nativeElement.querySelector('.ui-popup input')).toBe(input);
    expect(input.closest('.ui-popup-surface').hasAttribute('inert')).toBe(false);
    fixture.destroy(); expect(presence.visible()).toBe(false);
  });
});

describe('stacked popup backdrop', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('keeps the parent and its draft visible beneath the child, then closes only the child', () => {
    TestBed.configureTestingModule({ imports: [StackedPopups], providers: [
      { provide: UI_TRANSLATIONS, useValue: { revision: () => 0, currentLanguage: () => 'en', translate: (text: string) => text } }
    ] });
    const fixture = TestBed.createComponent(StackedPopups);
    const presence = TestBed.inject(PopupPresenceStore);
    fixture.detectChanges();
    const parent = fixture.nativeElement.querySelector('.ui-popup') as HTMLElement;
    const input = parent.querySelector('input')!;
    input.value = 'unsaved edit';
    const parentLayer = presence.topLayer();

    fixture.componentInstance.childOpen.set(true);
    fixture.detectChanges();
    const popups = fixture.nativeElement.querySelectorAll('.ui-popup') as NodeListOf<HTMLElement>;
    expect(popups).toHaveLength(2);
    expect(popups[0]).toBe(parent);
    expect(getComputedStyle(parent).display).not.toBe('none');
    expect(getComputedStyle(parent).visibility).toBe('visible');
    expect(Number(popups[1].style.zIndex)).toBeGreaterThan(parentLayer);
    const backdrop = popups[1].querySelector('.ui-popup__backdrop') as HTMLElement;
    expect(getComputedStyle(backdrop).backgroundColor).toBe('rgba(233, 237, 245, 0.56)');
    backdrop.click();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelectorAll('.ui-popup')).toHaveLength(1);
    expect(fixture.nativeElement.querySelector('input')).toBe(input);
    expect(input.value).toBe('unsaved edit');
    expect(presence.topLayer()).toBe(parentLayer);
    fixture.destroy();
  });
});

describe('Popup surfaces and dismissal', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.unstubAllGlobals();
  });

  it('detaches an anchored panel from clipping ancestors, isolates its pointer presses and closes on resize', () => {
    vi.stubGlobal('innerWidth',390);
    vi.stubGlobal('innerHeight',700);
    const fixture = TestBed.createComponent(PopupComponent);
    const close = vi.fn();
    fixture.componentRef.setInput('model',{backdrop:false,title:'Score',onClose:close,
      anchorRect:{left:300,top:520,width:240},mobilePresentation:'compact'});
    fixture.detectChanges();
    const surface = document.querySelector<HTMLElement>('.ui-popup--anchored.ui-popup--nonmodal')!;
    expect(surface.parentElement).toBe(document.body);
    expect(surface.querySelector('.ui-popup__backdrop')).toBeNull();
    const panel = surface.querySelector<HTMLElement>('[role=dialog]')!;
    expect(panel.style.position).toBe('fixed');
    expect(panel.style.left).toBe('150px');
    expect(panel.style.bottom).toBe('188px');
    expect(panel.style.width).toBe('240px');
    const owner = vi.fn();
    surface.addEventListener('pointerdown',owner);
    const event = new PointerEvent('pointerdown',{bubbles:true,cancelable:true});
    panel.dispatchEvent(event);
    expect(owner).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
    vi.stubGlobal('innerWidth',210);
    window.dispatchEvent(new Event('resize'));
    fixture.detectChanges();
    expect(close).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({type:'resize'}));
    expect(panel.style.width).toBe('210px');
    expect(panel.style.left).toBe('0px');
    fixture.destroy();
    expect(surface.isConnected).toBe(false);
  });

  it('moves the guide registration when an active surface changes context and releases it on hide', () => {
    const first = vi.fn(), second = vi.fn();
    const registerContext = vi.fn().mockReturnValueOnce(first).mockReturnValueOnce(second);
    TestBed.configureTestingModule({providers:[{provide:GUIDE_CONTEXT,useValue:{registerContext}}]});
    const fixture = TestBed.createComponent(PopupComponent);
    fixture.componentRef.setInput('guideContext','profile');
    fixture.detectChanges();
    expect(registerContext).toHaveBeenCalledWith('profile');
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('[data-guide-surface=profile] header')?.getAttribute('data-guide-field')).toBe('overview');
    fixture.componentRef.setInput('guideContext','settings');
    fixture.detectChanges();
    expect(first).toHaveBeenCalledOnce();
    expect(registerContext).toHaveBeenLastCalledWith('settings');
    fixture.componentRef.setInput('active',false);
    fixture.detectChanges();
    expect(second).toHaveBeenCalledOnce();
    expect(root.querySelector('[data-guide-surface]')).toBeNull();
    fixture.destroy();
    expect(second).toHaveBeenCalledOnce();
  });

  it('leaves Back and Forward to the router for an addressable popup', () => {
    const register = vi.fn();
    TestBed.configureTestingModule({providers: [{provide: OverlayNavigationStore, useValue: {register}}]});
    const fixture = TestBed.createComponent(PopupComponent);
    fixture.componentRef.setInput('routeDriven', true);
    fixture.componentRef.setInput('model', {title: 'Article'});
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('header').textContent).toContain('Article');
    expect(register).not.toHaveBeenCalled();
    fixture.destroy();
  });

  it('honors mandatory dialog state on Back and backdrop press, then restores floating close and Back', () => {
    let back!: () => void;
    const token = Symbol('popup');
    const unregister = vi.fn();
    TestBed.configureTestingModule({providers:[{provide:OverlayNavigationStore,useValue:{
      register:(close:() => void) => {back=close;return token;},unregister
    }}]});
    const fixture = TestBed.createComponent(PopupComponent);
    const close = vi.fn();
    fixture.componentInstance.closeRequested.subscribe(close);
    fixture.componentRef.setInput('model',{closeOnBackdrop:false,showClose:false});
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('header')).toBeNull();
    host.querySelector<HTMLElement>('.ui-popup__backdrop')!.click();
    back();
    expect(close).not.toHaveBeenCalled();
    fixture.componentRef.setInput('model',{showHeader:false,size:'fullscreen',closeAriaLabel:'Return'});
    fixture.detectChanges();
    host.querySelector<HTMLButtonElement>('.ui-popup--fullscreen .ui-popup__close--floating[aria-label=Return]')!.click();
    back();
    expect(close.mock.calls.map(([event]) => event.type)).toEqual(['click','back']);
    fixture.destroy();
    expect(unregister).toHaveBeenCalledExactlyOnceWith(token);
  });

  it.each([true,false])('translates header metadata independently and renders the live error (translate=%s)', translate => {
    TestBed.configureTestingModule({providers:[{provide:UI_TRANSLATIONS,useValue:{
      revision:() => 0,translate:(key:string) => key.toUpperCase()
    }}]});
    const fixture = TestBed.createComponent(PopupComponent);
    fixture.componentRef.setInput('model',{
      size:'fullscreen',headerLabel:'trip',headerLabelIcon:'train',headerTitleBadge:'draft',headerBadge:'limited',
      title:'West',subtitle:'Boarding',secondarySubtitle:'Vienna',errorMessage:'expired',
      translateTitle:translate,translateHeaderLabel:translate,translateHeaderTitleBadge:translate,
      translateSubtitle:translate,translateSecondarySubtitle:translate,translateHeaderBadge:translate
    });
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const text = (selector:string) => host.querySelector(selector)?.textContent?.trim();
    for (const [selector,label] of [['.ui-popup__label span','trip'],['h2','West'],
      ['.ui-popup__badge--title','draft'],['.ui-popup__header-actions .ui-popup__badge','limited'],
      ['.ui-popup__subtitle','Boarding'],['.ui-popup__subtitle--secondary','Vienna']]) {
      expect(text(selector)).toBe(translate ? label.toUpperCase() : label);
      expect(host.querySelector(selector)?.closest('[data-i18n-ignore]') != null).toBe(!translate);
    }
    expect(text('.ui-popup__label mat-icon')).toBe('train');
    expect(text('[role=alert]')).toBe('EXPIRED');
  });

  it('preserves any nonempty header field even without a close button and title', () => {
    const fixture = TestBed.createComponent(PopupComponent);
    const host = fixture.nativeElement as HTMLElement;
    const show = (fields:object) => {
      fixture.componentRef.setInput('model',{showClose:false,...fields});
      fixture.detectChanges();
    };
    for (const name of ['title','subtitle','secondarySubtitle','headerLabel','headerBadge','headerTitleBadge']) {
      show({[name]:'Guests'});
      expect(host.querySelector('header')?.textContent?.trim()).toBe('Guests');
    }
    for (const name of ['headerActions','headerControls']) {
      show({[name]:[{id:'list',label:'Guests'}]});
      expect(host.querySelector('header button')?.textContent?.trim()).toBe('Guests');
    }
    show({title:' '});
    expect(host.querySelector('header')).toBeNull();
  });

  it('allows ordinary panel pointer events to reach their owner and ignores resize without an anchor', () => {
    const fixture = TestBed.createComponent(PopupComponent);
    const closed = vi.fn();
    fixture.componentRef.setInput('model', { title: 'Details', onClose: closed });
    fixture.detectChanges();
    const host: HTMLElement = fixture.nativeElement;
    const owner = vi.fn();
    host.addEventListener('pointerdown', owner);
    const event = new PointerEvent('pointerdown', { bubbles: true, cancelable: true });
    host.querySelector('[role=dialog]')!.dispatchEvent(event);
    expect(owner).toHaveBeenCalledExactlyOnceWith(event);
    expect(event.defaultPrevented).toBe(false);
    window.dispatchEvent(new Event('resize'));
    expect(closed).not.toHaveBeenCalled();
  });

  it('rechecks disabled header actions for events already dispatched by a control', () => {
    const fixture = TestBed.createComponent(PopupComponent);
    const callback = vi.fn(), selected = vi.fn();
    fixture.componentInstance.action.subscribe(selected);
    fixture.componentRef.setInput('model', { headerActions: [
      { id: 'apply', icon: 'check', disabled: true, label: 'Apply' }
    ], onAction: callback });
    fixture.detectChanges();
    const button: HTMLButtonElement = fixture.nativeElement.querySelector('[data-guide-control="apply"]');
    expect(button.disabled).toBe(true);
    button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(callback).not.toHaveBeenCalled();
    expect(selected).not.toHaveBeenCalled();
  });
});
