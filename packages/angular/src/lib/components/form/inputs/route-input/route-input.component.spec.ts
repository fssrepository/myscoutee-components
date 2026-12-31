import { NG_VALUE_ACCESSOR } from '@angular/forms';
import { By } from '@angular/platform-browser';
import type { CdkDragDrop } from '@angular/cdk/drag-drop';
import { RouteInputEditorStore } from './route-input-editor.store';
import { RouteInputPopupComponent } from './route-input-popup/route-input-popup.component';
import { TestBed } from '@angular/core/testing';
import { RouteInputComponent } from './route-input.component';
import { FORM_FLOW_BUILTIN_CONTROLS } from '../../../../foundation/forms/form-flow-controls';

// Exercise the real lazy popup and its CVA boundary without application providers.
describe('RouteInputComponent', () => {
  beforeEach(() => {
    vi.stubGlobal('matchMedia', (media: string) => ({media, matches: false,
      addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}}));
  });
  afterEach(() => { TestBed.resetTestingModule(); vi.unstubAllGlobals(); });

  async function open() {
    const fixture = TestBed.createComponent(RouteInputComponent);
    const changed = vi.fn();
    fixture.componentInstance.registerOnChange(changed);
    fixture.componentInstance.writeValue(['Budapest', 'Vienna']);
    fixture.detectChanges();
    fixture.nativeElement.querySelector('.route-input__open-btn').click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('.route-input-popup__row input')).not.toBeNull();
    });
    return { fixture, changed };
  }

  it('saves edited stops through the built-in FormFlow control', async () => {
    expect(await FORM_FLOW_BUILTIN_CONTROLS['route'].load()).toBe(RouteInputComponent);
    const {fixture, changed} = await open();
    const stop = fixture.nativeElement.querySelector('.route-input-popup__row input') as HTMLInputElement;
    stop.value = ' Bratislava ';
    stop.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(changed).not.toHaveBeenCalled();
    fixture.nativeElement.querySelector('[aria-label="route.save.aria"]').click();
    fixture.detectChanges();
    expect(changed).toHaveBeenCalledExactlyOnceWith(['Bratislava', 'Vienna']);
    expect(fixture.nativeElement.querySelector('app-route-input-popup')).toBeNull();
  });

  it('discards a cancelled draft and reopens the original stops', async () => {
    const {fixture, changed} = await open();
    const stop = fixture.nativeElement.querySelector('.route-input-popup__row input') as HTMLInputElement;
    stop.value = 'Draft'; stop.dispatchEvent(new Event('input')); fixture.detectChanges();
    fixture.nativeElement.querySelector('[aria-label="Close route setup"]').click();
    fixture.detectChanges();
    expect(changed).not.toHaveBeenCalled();
    fixture.nativeElement.querySelector('.route-input__open-btn').click(); fixture.detectChanges();
    await fixture.whenStable(); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.route-input-popup__row input').value).toBe('Budapest');
  });

  it('does not offer an editor when read-only', () => {
    const fixture = TestBed.createComponent(RouteInputComponent);
    fixture.componentRef.setInput('readOnly', true);
    fixture.componentInstance.writeValue(['Budapest']); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.route-input__open-btn')).toBeNull();
    expect(fixture.nativeElement.querySelector('.route-input__toggle button').disabled).toBe(true);
  });
  it('opens the same encoded directions from the host and lazy editor, with stop search kept separate', async () => {
    const map = vi.spyOn(window, 'open').mockImplementation(() => null);
    try {
      const { fixture } = await open();
      fixture.nativeElement.querySelector('.route-input__map-btn').click();
      fixture.nativeElement.querySelector('.route-input-popup__main-map-btn').click();
      const directions = 'https://www.google.com/maps/dir/?api=1&travelmode=driving&origin=Budapest&destination=Vienna';
      expect(map).toHaveBeenNthCalledWith(1, directions, '_blank', 'noopener,noreferrer');
      expect(map).toHaveBeenNthCalledWith(2, directions, '_blank', 'noopener,noreferrer');
      fixture.nativeElement.querySelector('.route-input-popup__map-btn').click();
      expect(map).toHaveBeenLastCalledWith('https://www.google.com/maps/search/?api=1&query=Budapest', '_blank', 'noopener,noreferrer');
    } finally { map.mockRestore(); }
  });

  it('discards a queued save when the editor has already been closed', async () => {
    const {fixture, changed} = await open();
    const store = fixture.debugElement.injector.get(RouteInputEditorStore);
    const editor = store.routeInputEditorRef()!;
    store.requestRouteInputEditorSave(editor.ownerId, ['Discarded'], editor.routeRowIds);
    store.closeRouteInputEditor(editor.ownerId);
    fixture.detectChanges();
    expect(changed).not.toHaveBeenCalled();
    expect(store.routeInputEditorRef()).toBeNull();
  });

  it('does not apply an earlier save to a newly opened draft in the same form', async () => {
    const {fixture, changed} = await open();
    const store = fixture.debugElement.injector.get(RouteInputEditorStore);
    const editor = store.routeInputEditorRef()!;
    store.requestRouteInputEditorSave(editor.ownerId, ['Discarded'], editor.routeRowIds);
    store.closeRouteInputEditor(editor.ownerId);
    fixture.nativeElement.querySelector('.route-input__open-btn').click();
    fixture.detectChanges();
    expect(store.routeInputEditorRef()?.routes).toEqual(['Budapest', 'Vienna']);
    expect(changed).not.toHaveBeenCalled();
  });

  it('honors a pending save lock when processing queued close and save requests', async () => {
    const {fixture, changed} = await open();
    const store = fixture.debugElement.injector.get(RouteInputEditorStore);
    const editor = store.routeInputEditorRef()!;
    store.updateRouteInputEditor({...editor, saving: true});
    store.requestRouteInputEditorClose(editor.ownerId);
    fixture.detectChanges();
    expect(store.routeInputEditorRef()?.saving).toBe(true);
    store.requestRouteInputEditorSave(editor.ownerId, ['Second save'], editor.routeRowIds);
    fixture.detectChanges();
    expect(changed).not.toHaveBeenCalled();
    store.updateRouteInputEditor(editor);
    store.requestRouteInputEditorClose(editor.ownerId);
    fixture.detectChanges();
    expect(store.routeInputEditorRef()).toBeNull();
  });

  it('moves stable row IDs with their stops, saves the new order and ignores the former owner', async () => {
    const {fixture, changed} = await open();
    const store = fixture.debugElement.injector.get(RouteInputEditorStore);
    const editor = store.routeInputEditorRef()!;
    const view = fixture.debugElement.query(By.directive(RouteInputPopupComponent))
      .injector.get(RouteInputPopupComponent);
    const foreign = { ...editor, ownerId: 'other' };
    store.updateRouteInputEditor(foreign);
    store.closeRouteInputEditor(foreign.ownerId);
    store.requestRouteInputEditorSave(foreign.ownerId, ['Other'], []);
    fixture.detectChanges();
    expect(store.routeInputEditorRef()).toBe(editor);
    fixture.nativeElement.querySelector('.route-input-popup__add-btn').click();
    fixture.detectChanges();
    const input = fixture.nativeElement.querySelectorAll('.route-input-popup__row input')[2];
    input.value = '  Prague  ';
    input.dispatchEvent(new Event('input'));
    const added = view['stops'][2].id;
    fixture.debugElement.query(By.css('.route-input-popup__list'))
      .triggerEventHandler('cdkDropListDropped', { previousIndex: 2, currentIndex: 0 });
    fixture.detectChanges();
    fixture.nativeElement.querySelectorAll('.route-input-popup__delete-btn')[1].click();
    expect(view['stops'].map(row => row.id)).toEqual([added, editor.routeRowIds[1]]);
    expect(changed).not.toHaveBeenCalled();
    fixture.detectChanges();
    fixture.nativeElement.querySelector('[aria-label="route.save.aria"]').click();
    fixture.detectChanges();
    expect(changed).toHaveBeenCalledExactlyOnceWith(['Prague', 'Vienna']);
  });

  it('ignores a retired popup action and normalizes missing stops received from storage', async () => {
    const { fixture, changed } = await open();
    const store = fixture.debugElement.injector.get(RouteInputEditorStore);
    const stops = JSON.parse('[null, " Oslo ", "", " Bergen "]');
    fixture.componentInstance.writeValue(stops);
    fixture.detectChanges();
    const pop = fixture.debugElement.query(By.directive(RouteInputPopupComponent)).injector.get(RouteInputPopupComponent);
    const popup = pop['popup'];
    const previousRequest = store.routeInputEditorActionRequest();
    popup.onAction!({ action: { ...popup.headerActions![0], id: 'retired' }, sourceEvent: new MouseEvent('click') });
    fixture.detectChanges();
    expect(store.routeInputEditorActionRequest()).toBe(previousRequest);
    expect(store.routeInputEditorRef()?.routes).toEqual(['Oslo', 'Bergen']);
    expect(changed).not.toHaveBeenCalled();
  });

  it('accepts a new model while editing, ignores equal values and creates missing stop IDs', async () => {
    const { fixture, changed } = await open();
    const component = fixture.componentInstance;
    const store = fixture.debugElement.injector.get(RouteInputEditorStore);
    component.config = { parentZIndex: () => 400.8, stopCountLabel: count => 'Stops: ' + count };
    component.writeValue(null);
    const empty = store.routeInputEditorRef()!;
    expect(empty).toMatchObject({ routes: [''], zIndex: 500, canSave: false });
    store.requestRouteInputEditorSave(empty.ownerId, [], []);
    fixture.detectChanges();
    expect(changed).not.toHaveBeenCalled();
    store.requestRouteInputEditorSave(empty.ownerId, [' Lisbon '], []);
    fixture.detectChanges();
    expect(changed).toHaveBeenCalledExactlyOnceWith(['Lisbon']);
    expect(component['routeView']().stopCount).toBe('Stops: 1');
    expect(store.routeInputEditorRef()).toBeNull();
  });

  it('notifies the parent of a toggle and rejects pending clicks when the control is disabled', () => {
    const fixture = TestBed.createComponent(RouteInputComponent);
    const component = fixture.componentInstance;
    const onEnabledChange = vi.fn(), touched = vi.fn();
    component.config = { onEnabledChange, title: () => 'Route', readOnlyEmptyLabel: 'No route' };
    component.registerOnTouched(touched);
    component.writeValue(undefined);
    fixture.detectChanges();
    fixture.nativeElement.querySelector('.route-input__toggle button').click();
    expect(onEnabledChange).toHaveBeenCalledExactlyOnceWith(true);
    component.setDisabledState(true);
    component['toggleRouteEnabled']();
    component['openRoutePopup']();
    expect(component['routeView']()).toMatchObject({ locked: true, emptyLabel: 'No route', title: 'Route' });
    expect(touched).toHaveBeenCalledOnce();
    expect(fixture.debugElement.injector.get(RouteInputEditorStore).routeInputEditorRef()).toBeNull();
  });

  it.each(['saving', 'readOnly', 'editable'] as const)('protects the last stop and skips blank map targets in %s mode', mode => {
    TestBed.configureTestingModule({ providers: [RouteInputEditorStore] });
    const fixture = TestBed.createComponent(RouteInputPopupComponent);
    const editor = { ownerId: 'local', title: 'Stops', subtitle: '', routes: [' '], routeRowIds: [],
      canSave: false, saving: mode === 'saving', readOnly: mode === 'readOnly', zIndex: 100, error: ' Invalid stop ' };
    fixture.componentRef.setInput('editor', editor);
    fixture.detectChanges();
    const view = fixture.componentInstance;
    const store = TestBed.inject(RouteInputEditorStore);
    const search = vi.spyOn(store, 'openGoogleMapsSearch');
    const directions = vi.spyOn(store, 'openGoogleMapsDirections');
    view['updateStop'](editor, -1, 'Invalid');
    view['updateStop'](editor, 1, 'Invalid');
    view['removeStop'](editor, 0);
    view['dropStop'](editor, { previousIndex: 0, currentIndex: 0 } as CdkDragDrop<string[]>);
    view['openRouteMap'](editor);
    view['openStopMap'](editor, ' ', new Event('click'));
    if (mode !== 'editable') view['addStop'](editor);
    expect(view['routes']).toEqual([' ']);
    expect(view['stops']).toHaveLength(editor.readOnly ? 0 : 1);
    expect(view['error']).toBe('Invalid stop');
    expect(search).not.toHaveBeenCalled();
    expect(directions).not.toHaveBeenCalled();
    fixture.componentRef.setInput('editor', {...editor, routes: [], error: null});
    fixture.detectChanges();
    expect(view['routes']).toEqual(['']);
  });

  it('encodes a single destination and each intermediate stop, skipping empty map requests', () => {
    const store = new RouteInputEditorStore();
    const map = vi.spyOn(window, 'open').mockReturnValue(null);
    try {
      store.openGoogleMapsSearch(' ');
      store.openGoogleMapsDirections([]);
      store.openGoogleMapsDirections(['A & B']);
      store.openGoogleMapsDirections(['A', 'B', 'C D', 'E']);
      expect(map.mock.calls.map(args => args[0])).toEqual([
        'https://www.google.com/maps/search/?api=1&query=A%20%26%20B',
        'https://www.google.com/maps/dir/?api=1&travelmode=driving&origin=A&destination=E&waypoints=B%7CC%20D'
      ]);
    } finally { map.mockRestore(); }
  });

  it.each(['disabled', 'readOnly', 'not editable'])('ignores a queued route save after becoming %s', async mode => {
    const { fixture, changed } = await open();
    const store = fixture.debugElement.injector.get(RouteInputEditorStore);
    const editor = store.routeInputEditorRef()!;
    const setLocked = (locked: boolean) => {
      if (mode === 'disabled') fixture.componentInstance.setDisabledState(locked);
      else if (mode === 'readOnly') fixture.componentRef.setInput('readOnly', locked);
      else fixture.componentRef.setInput('config', { editable: () => !locked });
      fixture.detectChanges();
    };
    setLocked(true);
    store.requestRouteInputEditorSave(editor.ownerId, ['Unexpected stop'], []);
    fixture.detectChanges();
    expect(changed).not.toHaveBeenCalled();
    expect(store.routeInputEditorRef()?.routes).toEqual(['Budapest', 'Vienna']);
    setLocked(false);
    store.requestRouteInputEditorSave(editor.ownerId, ['  Graz ', ' ', 'Vienna'], editor.routeRowIds);
    fixture.detectChanges();
    expect(changed).toHaveBeenCalledExactlyOnceWith(['Graz', 'Vienna']);
    expect(store.routeInputEditorRef()).toBeNull();
  });

  it('unmounts the route popup when its editor is cleared and opens the next route without stale stops', () => {
    TestBed.configureTestingModule({ providers: [RouteInputEditorStore] });
    const fixture = TestBed.createComponent(RouteInputPopupComponent);
    const editor = { ownerId: 'trip', title: 'Stops', subtitle: '', routes: ['Paris'], routeRowIds: ['origin'],
      canSave: false, saving: false, readOnly: false, zIndex: 100, error: null };
    fixture.componentRef.setInput('editor', editor);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('.route-input-popup__row')).toHaveLength(1);
    fixture.componentRef.setInput('editor', null);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('app-popup')).toBeNull();
    fixture.componentRef.setInput('editor', { ...editor, ownerId: 'return', routes: ['Vienna', 'Graz'] });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('.route-input-popup__row')).toHaveLength(2);
  });

  it('uses the registered route accessor and displays its first saved stops without a parent form', async () => {
    const fixture = TestBed.createComponent(RouteInputComponent);
    const [accessor] = fixture.debugElement.injector.get(NG_VALUE_ACCESSOR);
    expect(accessor).toBe(fixture.componentInstance);
    accessor.writeValue(null);
    fixture.detectChanges();
    const host: HTMLElement = fixture.nativeElement;
    host.querySelector<HTMLButtonElement>('.route-input__open-btn')!.click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host.querySelectorAll('.route-input-popup__row input')).toHaveLength(1);
    });
    const field = host.querySelector<HTMLInputElement>('.route-input-popup__row input')!;
    field.value = '  Paris  ';
    field.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    host.querySelector<HTMLButtonElement>('[aria-label="route.save.aria"]')!.click();
    fixture.detectChanges();
    expect(host.querySelector('.route-input__route-stop')?.textContent?.trim()).toBe('Paris');
    expect(host.querySelector('app-route-input-popup')).toBeNull();
  });

  it('normalizes empty editor data and uses a fresh row identifier for the first stop', async () => {
    TestBed.configureTestingModule({ providers: [RouteInputEditorStore] });
    const fixture = TestBed.createComponent(RouteInputPopupComponent);
    const store = TestBed.inject(RouteInputEditorStore);
    fixture.componentRef.setInput('editor', { ownerId: 'trip', title: 'Stops', subtitle: '',
      routes: [], routeRowIds: [], saving: false, error: null, canSave: false, readOnly: false, zIndex: 3000 });
    fixture.detectChanges();
    await fixture.whenStable();
    const host: HTMLElement = fixture.nativeElement;
    const field = host.querySelector<HTMLInputElement>('.route-input-popup__row input')!;
    expect(field.value).toBe('');
    field.value = 'Paris';
    field.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    host.querySelector<HTMLButtonElement>('[aria-label="route.save.aria"]')!.click();
    expect(store.routeInputEditorActionRequest()).toMatchObject({
      kind: 'save', ownerId: 'trip', routes: ['Paris'], routeRowIds: [expect.stringMatching(/.+/)]
    });
  });
});
