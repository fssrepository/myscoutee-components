import { By } from '@angular/platform-browser';
import { signal } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { OverlayNavigationStore } from '../../../stores/overlay/overlay-navigation.store';
import { UI_TRANSLATIONS } from '@fssrepository/myscoutee-components/foundation';
import { TourDialogComponent } from './tour-dialog.component';
import type { TourDialogModel, TourDialogOptions } from '../../../../../../common/src/lib/components/dialog/tour/tour-dialog.types';

describe('Guide first visible frame', () => {
  let fixture: ComponentFixture<TourDialogComponent>;
  let resizeCard: () => void;
  let surface: HTMLElement;
  let target: HTMLElement;
  let position: () => void;
  let options: TourDialogOptions;
  let model: TourDialogModel;
  let guide: { setStepIndex(index: number): void; stepIndex(): number; setTourVisible: ReturnType<typeof vi.fn>;
    showNoGuide: ReturnType<typeof vi.fn>; closePopup: ReturnType<typeof vi.fn> };
  function setModel(patch: Partial<TourDialogModel>): void {
    model = { ...model, ...patch }; fixture.componentRef.setInput('model', model);
  }
  function setFields(fields: { id: string; group: string; order: number; i18nKey?: string; screenKey?: string }[]): void {
    setModel({ fields: fields.map(field => ({ id: field.id, group: field.group, order: field.order,
      label: field.i18nKey ?? field.id, description: field.id })) });
  }

  beforeEach(async () => {
    vi.spyOn(window, 'requestAnimationFrame').mockClear().mockReturnValue(1);
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});
    vi.stubGlobal('ResizeObserver', class {
      constructor(private readonly callback: () => void) {}
      observe(element:Element) {
        if (element.classList.contains('explanation-guide-overlay__card')) resizeCard = this.callback;
      }
      disconnect() {}
    });
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    options = {};
    model = { open: true, loading: false, loadError: false, noGuide: false,
      contextKey: 'test', stepIndex: 0, content: null,
      fields: [{ id: 'target', group: 'card', label: 'Target', description: 'Description', order: 0 }],
      labels: { heading: 'Guide', close: 'Close', back: 'Back', next: 'Next', done: 'Done',
        empty: 'No guide', errorTitle: 'Error', errorBody: 'Retry' } };
    guide = { setStepIndex: (index: number) => setModel({ stepIndex: index }), stepIndex: () => model.stepIndex,
      setTourVisible: vi.fn(), showNoGuide: vi.fn(), closePopup: vi.fn() };
    TestBed.configureTestingModule({ imports: [TourDialogComponent], providers: [
      { provide: OverlayNavigationStore, useValue: { register: () => Symbol(), unregister: vi.fn(), bringToFront: vi.fn() } },
      { provide: UI_TRANSLATIONS, useValue: { translate: (key: string) => key, currentLanguage: signal('en'), revision: signal(0) } }
    ] });
    surface = document.createElement('section');
    surface.dataset['guideSurface'] = 'test';
    target = document.createElement('button');
    target.dataset['guideField'] = 'target';
    target.getBoundingClientRect = () => new DOMRect(20, window.innerHeight - 64, 80, 40);
    target.scrollIntoView = vi.fn();
    surface.append(target);
    document.body.append(surface);
    await TestBed.compileComponents();
    fixture = TestBed.createComponent(TourDialogComponent);
    fixture.componentRef.setInput('model', model);
    fixture.componentRef.setInput('options', options);
    fixture.componentRef.setInput('actions', { stepChange: guide.setStepIndex,
      visibleChange: guide.setTourVisible, empty: guide.showNoGuide, close: guide.closePopup });
    fixture.detectChanges();
    position = () => {
      (fixture.componentInstance as unknown as { position(): void }).position();
      fixture.detectChanges();
    };
  });

  afterEach(() => {
    fixture?.destroy();
    surface?.remove();
    TestBed.resetTestingModule();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  let frameIndex: number;
  beforeEach(() => { frameIndex = 0; });

  function paint() {
    const callbacks = vi.mocked(window.requestAnimationFrame).mock.calls.slice(frameIndex);
    frameIndex += callbacks.length;
    for (const [callback] of callbacks) callback(performance.now());
    fixture.detectChanges();
  }

  function presentGuide() {
    fixture.detectChanges();
    paint(); paint();
    const card = fixture.nativeElement.querySelector('.explanation-guide-overlay__card') as HTMLElement;
    card.getBoundingClientRect = () => new DOMRect(parseFloat(card.style.left), parseFloat(card.style.top), 332, 240);
    paint(); paint();
    expect(guide.setTourVisible).toHaveBeenCalledWith(true);
    return card;
  }

  function mountMeasuredCard() {
    position(); // Prepare/scroll the actual target.
    position(); // Mount the card invisibly with its provisional placement.
    const card = fixture.nativeElement.querySelector('.explanation-guide-overlay__card') as HTMLElement;
    card.getBoundingClientRect = () => new DOMRect(parseFloat(card.style.left), parseFloat(card.style.top), 332, 300);
    return fixture.nativeElement.querySelector('.explanation-guide-overlay') as HTMLElement;
  }

  it('keeps the card and focus hidden until the actual card size has a stable placement', () => {
    const overlay = mountMeasuredCard();
    expect(overlay.style.visibility).toBe('hidden');
    expect(overlay.querySelector('.explanation-guide-overlay__focus')).not.toBeNull();
    position(); // Correct the provisional 248px placement using the real 300px card.
    expect(overlay.style.visibility).toBe('hidden');
    position();
    expect(overlay.style.visibility).toBe('');
    const before = overlay.querySelector<HTMLElement>('section')!.style.top;
    position();
    expect(overlay.querySelector<HTMLElement>('section')!.style.top).toBe(before);
  });

  it('handles Escape only once the card has been placed, without a visibility input', () => {
    const press = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    mountMeasuredCard();
    press();
    expect(guide.closePopup).not.toHaveBeenCalled();
    position();
    position();
    expect(guide.setTourVisible).toHaveBeenLastCalledWith(true);
    press();
    expect(guide.closePopup).toHaveBeenCalledOnce();
    setModel({ open: false });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.explanation-guide-overlay')).toBeNull();
    expect(guide.setTourVisible).toHaveBeenLastCalledWith(false);
    press();
    expect(guide.closePopup).toHaveBeenCalledOnce();
  });

  it('shows only the shade during target animation, then reveals the stable focus and card together', () => {
    class PositionEffect {
      getComputedTiming() { return { endTime: 180 }; }
      getKeyframes() { return [{ transform: 'translateY(20px)' }, { transform: 'none' }]; }
    }
    vi.stubGlobal('KeyframeEffect', PositionEffect);
    const animation = { playState: 'running', pending: false, effect: new PositionEffect() };
    target.getAnimations = () => [animation as unknown as Animation];
    const overlay = mountMeasuredCard();
    position();
    position();
    expect(overlay.style.visibility).toBe('');
    expect(overlay.querySelector<HTMLElement>('.explanation-guide-overlay__shade')!.style.visibility).toBe('');
    expect(overlay.querySelector<HTMLElement>('.explanation-guide-overlay__focus')!.style.visibility).toBe('hidden');
    expect(overlay.querySelector<HTMLElement>('.explanation-guide-overlay__card')!.style.visibility).toBe('hidden');
    animation.playState = 'finished';
    position();
    expect(overlay.style.visibility).toBe('');
    expect(overlay.querySelector<HTMLElement>('.explanation-guide-overlay__focus')!.style.visibility).toBe('');
    expect(overlay.querySelector<HTMLElement>('.explanation-guide-overlay__card')!.style.visibility).toBe('');
  });

  it('does not hide or replace the established shade when a later step animates', () => {
    const overlay = mountMeasuredCard();
    position(); position();
    const existingShades = Array.from(overlay.querySelectorAll<HTMLElement>('.explanation-guide-overlay__shade'));
    class PositionEffect {
      getComputedTiming() { return { endTime: 180 }; }
      getKeyframes() { return [{ transform: 'translateY(20px)' }, { transform: 'none' }]; }
    }
    vi.stubGlobal('KeyframeEffect', PositionEffect);
    target.getAnimations = () => [{ playState: 'running', pending: false, effect: new PositionEffect() } as unknown as Animation];
    guide.setStepIndex(1);
    fixture.detectChanges();
    position();
    expect(overlay.style.visibility).toBe('');
    expect(Array.from(overlay.querySelectorAll('.explanation-guide-overlay__shade'))).toEqual(existingShades);
    expect(existingShades.every(shade => shade.style.visibility === '')).toBe(true);
    expect(overlay.querySelector<HTMLElement>('.explanation-guide-overlay__card')!.style.visibility).toBe('');
    expect(guide.setTourVisible).toHaveBeenLastCalledWith(true);
  });

  it('keeps the shade visible while recomputing the focus and card after viewport resize', () => {
    const overlay = mountMeasuredCard();
    position(); position();
    expect(overlay.style.visibility).toBe('');
    (fixture.componentInstance as unknown as { onResize(): void }).onResize();
    fixture.detectChanges();
    expect(overlay.style.visibility).toBe('');
    expect(overlay.querySelector<HTMLElement>('.explanation-guide-overlay__shade')!.style.visibility).toBe('');
    expect(overlay.querySelector<HTMLElement>('.explanation-guide-overlay__card')!.style.visibility).toBe('');
    position();
    expect(overlay.querySelector<HTMLElement>('.explanation-guide-overlay__card')!.style.visibility).toBe('');
  });

  it('keeps the established highlight visible while an unrelated carousel scrolls', () => {
    const overlay = mountMeasuredCard();
    position(); position();
    const focus = overlay.querySelector<HTMLElement>('.explanation-guide-overlay__focus')!;
    const carousel = document.createElement('div');
    surface.append(carousel);
    for (let frame = 0; frame < 3; frame++) {
      carousel.dispatchEvent(new Event('scroll'));
      fixture.detectChanges();
      expect(focus.style.visibility).toBe('');
      position();
      expect(overlay.querySelector('.explanation-guide-overlay__focus')).toBe(focus);
      expect(focus.style.visibility).toBe('');
    }
  });

  it('waits for stable placement when scrolling actually moves the highlighted target', () => {
    const overlay = mountMeasuredCard();
    position(); position();
    const focus = overlay.querySelector<HTMLElement>('.explanation-guide-overlay__focus')!;
    target.getBoundingClientRect = () => new DOMRect(20, window.innerHeight - 104, 80, 40);
    surface.dispatchEvent(new Event('scroll'));
    position();
    expect(focus.style.visibility).toBe('hidden');
    position();
    expect(focus.style.visibility).toBe('');
    expect(parseFloat(focus.style.top)).toBe(window.innerHeight - 109);
  });
  it('uses no-guide feedback when the only available step is Close', () => {
    setFields([
      { id: 'close', group: 'menus', screenKey: 'test', i18nKey: 'close', order: 0 }
    ]);
    target.dataset['guideField'] = 'close';
    position();
    expect(guide.showNoGuide).toHaveBeenCalledOnce();
    expect(fixture.nativeElement.querySelector('.explanation-guide-overlay__card')).toBeNull();
  });

  it('retains conditional actions from repeated card owners and only toggles when the owner changes', () => {
    const fields = ['member-grantVote', 'member-profile', 'member-revokeVote'].map((id, order) => ({
      id: 'card-actions:' + id, group: 'menus', screenKey: 'test', i18nKey: id, order
    }));
    setFields(fields);
    const makeOwner = (ids: string[], top: number) => {
      const owner = document.createElement('app-menu');
      owner.dataset['guideControl'] = 'card-actions';
      const trigger = document.createElement('button');
      trigger.className = 'app-menu__trigger';
      trigger.setAttribute('aria-haspopup', 'menu');
      trigger.setAttribute('aria-expanded', 'false');
      trigger.dataset['guideItems'] = ids.join('\n');
      trigger.getBoundingClientRect = () => new DOMRect(20, top, 40, 40);
      trigger.scrollIntoView = vi.fn();
      const click = vi.fn(() => {
        const open = trigger.getAttribute('aria-expanded') !== 'true';
        trigger.setAttribute('aria-expanded', String(open));
        owner.querySelector('[role="menu"]')?.remove();
        if (open) {
          const panel = document.createElement('div');
          panel.className = 'app-menu__panel';
          panel.setAttribute('role', 'menu');
          panel.getBoundingClientRect = () => new DOMRect(20, top, 160, 120);
          for (const id of ids) {
            const item = document.createElement('button');
            item.dataset['guideItem'] = id;
            item.getBoundingClientRect = () => new DOMRect(20, top, 160, 40);
            item.scrollIntoView = vi.fn();
            panel.append(item);
          }
          owner.append(panel);
        }
      });
      trigger.addEventListener('click', click);
      owner.append(trigger);
      surface.append(owner);
      return { owner, trigger, click };
    };
    const maya = makeOwner(['member-grantVote', 'member-profile'], 80);
    const evan = makeOwner(['member-revokeVote', 'member-profile'], 180);
    const component = fixture.componentInstance as unknown as {
      fieldsDirty: boolean; indexFields(root: HTMLElement): void; syncAvailableSteps(root: HTMLElement): void;
      steps(): typeof fields; goToStep(index: number): void; settlePosition(): void;
      resolveTarget(field: typeof fields[number], root: HTMLElement): { element: HTMLElement } | null;
    };
    vi.spyOn(component, 'settlePosition').mockImplementation(() => {});
    component.fieldsDirty = true;
    component.indexFields(surface);
    component.syncAvailableSteps(surface);
    expect(component.steps().map(field => field.id)).toContain('card-actions:member-revokeVote');
    const visit = (id: string) => component.goToStep(component.steps().findIndex(field => field.id === 'card-actions:' + id));
    visit('member-grantVote');
    expect(maya.click).toHaveBeenCalledTimes(1);
    expect(evan.click).not.toHaveBeenCalled();
    expect(component.resolveTarget(fields[0], surface)?.element.closest('app-menu')).toBe(maya.owner);
    visit('member-profile');
    expect(maya.click).toHaveBeenCalledTimes(1);
    visit('member-revokeVote');
    expect(maya.click).toHaveBeenCalledTimes(2);
    expect(evan.click).toHaveBeenCalledTimes(1);
    expect(component.resolveTarget(fields[2], surface)?.element.closest('app-menu')).toBe(evan.owner);
    const orderBefore = component.steps().map(field => field.id);
    component.fieldsDirty = true;
    component.indexFields(surface);
    component.syncAvailableSteps(surface);
    expect(component.steps().map(field => field.id)).toEqual(orderBefore);
    visit('member-revokeVote');
    expect(evan.click).toHaveBeenCalledTimes(1);
  });

  it('continues on a newly opened popup but closes after an ordinary surface action', () => {
    vi.useFakeTimers();
    mountMeasuredCard();
    position();
    position();
    const popup = document.createElement('section');
    popup.className = 'ui-popup';
    popup.getBoundingClientRect = () => new DOMRect(10, 10, 300, 400);
    const childTarget = target.cloneNode() as HTMLElement;
    childTarget.dataset['guideField'] = 'child-target';
    childTarget.getBoundingClientRect = () => new DOMRect(30, 40, 80, 40);
    childTarget.scrollIntoView = vi.fn();
    popup.append(childTarget);
    target.addEventListener('click', () => document.body.append(popup), { once: true });
    const component = fixture.componentInstance as unknown as { fieldsDirty: boolean; steps(): { id: string }[] };
    try {
      target.click();
      vi.advanceTimersByTime(60);
      expect(guide.closePopup).not.toHaveBeenCalled();
      setFields([
        { id: 'child-target', group: 'popup', screenKey: 'child', i18nKey: 'child', order: 0 }
      ]);
      component.fieldsDirty = true;
      position();
      expect(component.steps().map(field => field.id)).toEqual(['child-target']);
      childTarget.click();
      vi.advanceTimersByTime(60);
      expect(guide.closePopup).toHaveBeenCalledOnce();
    } finally {
      popup.remove();
    }
  });

  it('uses application bindings for an external requested step without knowing its screen or service', () => {
    const external = document.createElement('button');
    external.getBoundingClientRect = () => new DOMRect(100, 50, 60, 30);
    external.scrollIntoView = vi.fn();
    document.body.append(external);
    const selected = vi.fn();
    const request = signal<string | null>('external-action');
    options.requestedStepId = request;
    options.onRequestedStepSelected = id => { selected(id); request.set(null); };
    options.resolveSurface = () => surface;
    options.resolveField = field => field.id === 'external-action' ? external : undefined;
    options.trailingStepIds = ['external-action'];
    setFields([
      { id: 'external-action', group: 'custom', screenKey: 'custom', i18nKey: 'external', order: 0 },
      { id: 'target', group: 'custom', screenKey: 'custom', i18nKey: 'target', order: 1 }
    ]);
    try {
      position();
      expect(guide.stepIndex()).toBe(1);
      expect(selected).toHaveBeenCalledExactlyOnceWith('external-action');
      expect(external.scrollIntoView).toHaveBeenCalled();
      position();
      expect(selected).toHaveBeenCalledTimes(1);
    } finally {
      external.remove();
    }
  });

  function field(id:string,top:number,owner = surface) {
    const button = document.createElement('button');
    button.dataset['guideField'] = id;
    button.getBoundingClientRect = () => new DOMRect(30,top,70,30);
    button.scrollIntoView = vi.fn();
    owner.append(button);
    return button;
  }

  function navigate(id:'next'|'previous'|'step-picker',stepId?:string) {
    const menu = fixture.debugElement.query(By.css('.explanation-guide-overlay__'+id));
    menu.triggerEventHandler('itemSelect',{id,context:stepId ? {stepId} : undefined});
    fixture.detectChanges();
  }

  it.each(['loadError','noGuide'] as const)('shows stable %s feedback and closes once from its shade', state => {
    setModel({[state]:true});
    position();
    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('h3')?.textContent).toBe(state === 'noGuide' ? 'Guide' : 'Error');
    expect(host.querySelector('p')?.textContent).toBe(state === 'noGuide' ? 'No guide' : 'Retry');
    expect(host.querySelector('.explanation-guide-overlay__controls')).toBeNull();
    const event = new MouseEvent('click',{bubbles:true});
    const stop = vi.spyOn(event,'stopPropagation');
    fixture.debugElement.query(By.css('.explanation-guide-overlay__shade')).triggerEventHandler('click',event);
    expect(stop).toHaveBeenCalledOnce();
    expect(guide.closePopup).toHaveBeenCalledOnce();
  });

  it('uses the rendered order and section body, navigates both ways and completes only on the last step', () => {
    field('options',80);
    field('help',140);
    setFields([{id:'help',group:'details',order:0},{id:'target',group:'card',order:1},{id:'options',group:'details',order:2}]);
    setModel({content:{title:'Profile guide',sections:[
      {id:'custom',guideStepId:'options',title:'Preferences',contentHtml:'<strong>Set the language</strong>'}
    ]},groups:{details:{label:'Details',icon:'info'}}});
    const overlay = mountMeasuredCard();
    position(); position();
    const progress = () => overlay.querySelector('.explanation-guide-overlay__progress')?.textContent;
    expect(progress()).toBe('1 / 3');
    expect(overlay.querySelector<HTMLButtonElement>('.explanation-guide-overlay__previous button')?.disabled).toBe(true);
    navigate('next');
    expect(guide.stepIndex()).toBe(1);
    expect(overlay.querySelector('h3')?.textContent).toBe('Preferences');
    expect(overlay.querySelector('.explanation-guide-overlay__body strong')?.textContent).toBe('Set the language');
    expect(progress()).toBe('2 / 3');
    navigate('previous');
    expect(progress()).toBe('1 / 3');
    navigate('step-picker','removed-field');
    expect(progress()).toBe('1 / 3');
    navigate('step-picker','help');
    expect(progress()).toBe('3 / 3');
    expect(overlay.querySelector('.explanation-guide-overlay__next button')?.getAttribute('aria-label')).toBe('Done');
    expect(guide.closePopup).not.toHaveBeenCalled();
    navigate('next');
    expect(guide.closePopup).toHaveBeenCalledOnce();
    expect(fixture.nativeElement.querySelector('[role=dialog]')).toBeNull();
  });

  it('opens a presentation-only disclosure once and activates the next opt-in field without ending the guide', () => {
    target.dataset['guideActivateOnStep'] = 'true';
    target.setAttribute('aria-expanded','false');
    const expand = vi.fn(() => {
      target.setAttribute('aria-expanded','true');
      target.dataset['guideActive'] = 'true';
    });
    target.addEventListener('click',expand);
    const second = field('options',110);
    second.dataset['guideActivateOnStep'] = 'true';
    const activate = vi.fn(() => {second.dataset['guideActive'] = 'true';});
    second.addEventListener('click',activate);
    setFields([{id:'target',group:'card',order:0},{id:'options',group:'card',order:1}]);
    position();
    expect(expand).toHaveBeenCalledOnce();
    mountMeasuredCard(); position(); position();
    navigate('next');
    expect(activate).toHaveBeenCalledOnce();
    navigate('previous');
    navigate('next');
    expect(expand).toHaveBeenCalledOnce();
    expect(activate).toHaveBeenCalledOnce();
    expect(guide.closePopup).not.toHaveBeenCalled();
  });

  it('uses only visible repetitions inside the active target scope on a short mobile screen', () => {
    vi.stubGlobal('innerWidth',390);
    vi.stubGlobal('innerHeight',550);
    const scope = document.createElement('div');
    scope.dataset['guideRepeatScope'] = 'current';
    surface.append(scope);
    scope.append(target);
    field('target',100,scope);
    field('target',150,scope).setAttribute('inert','');
    field('target',210,scope).setAttribute('aria-hidden','true');
    field('target',300,surface);
    const overlay = mountMeasuredCard();
    position(); position();
    const highlights = overlay.querySelectorAll<HTMLElement>('.explanation-guide-overlay__focus');
    expect(highlights).toHaveLength(2);
    expect(highlights[1].style.top).toBe('95px');
    expect(overlay.querySelector('.explanation-guide-overlay__card--compact')).not.toBeNull();
  });

  it('follows the topmost popup, retains its selected field after a reorder and ignores absent requests', () => {
    const popup = (z:number) => {
      const node = document.createElement('div');
      node.className = 'ui-popup';
      node.style.zIndex = String(z);
      node.getBoundingClientRect = () => new DOMRect(0,0,350,400);
      surface.append(node);
      return node;
    };
    const front = popup(4000);
    const current = field('target',40,front);
    const next = field('second',80,front);
    const behind = field('target',60,popup(2000));
    options.requestedStepId = () => 'missing';
    options.onRequestedStepSelected = vi.fn();
    setFields([{id:'second',group:'card',order:0},{id:'target',group:'card',order:1}]);
    mountMeasuredCard();
    expect(current.scrollIntoView).toHaveBeenCalled();
    expect(behind.scrollIntoView).not.toHaveBeenCalled();
    front.prepend(next);
    position();
    expect(guide.stepIndex()).toBe(1);
    expect(options.onRequestedStepSelected).not.toHaveBeenCalled();
  });

  it('opens a menu-trigger step just once, highlights its shared outlet, and closes it on departure', () => {
    const owner = document.createElement('app-menu-trigger');
    owner.dataset['guideControl'] = 'profile';
    const trigger = document.createElement('button');
    trigger.className = 'app-menu__trigger';
    trigger.setAttribute('aria-haspopup','menu');
    trigger.setAttribute('aria-expanded','false');
    trigger.dataset['guideItems'] = 'edit';
    trigger.getBoundingClientRect = () => new DOMRect(20,50,60,30);
    trigger.scrollIntoView = vi.fn();
    owner.append(trigger);
    surface.prepend(owner);
    const outlet = document.createElement('app-menu-outlet');
    surface.append(outlet);
    const panel = document.createElement('div');
    panel.className = 'app-menu__panel';
    panel.setAttribute('role','menu');
    panel.getBoundingClientRect = () => new DOMRect(20,100,180,120);
    panel.scrollIntoView = vi.fn();
    const edit = field('name',120,panel);
    edit.dataset['guideItem'] = 'edit';
    const toggle = vi.fn(() => {
      const open = trigger.getAttribute('aria-expanded') !== 'true';
      trigger.setAttribute('aria-expanded',String(open));
      if (open) outlet.append(panel); else panel.remove();
    });
    trigger.addEventListener('click',toggle);
    setFields([{id:'profile:edit',group:'menus',order:0},{id:'profile:trigger',group:'menus',order:1},
      {id:'target',group:'card',order:2}]);
    position();
    expect(toggle).toHaveBeenCalledOnce();
    const overlay = mountMeasuredCard();
    position(); position();
    expect(panel.scrollIntoView).toHaveBeenCalled();
    expect(overlay.querySelector('.explanation-guide-overlay__card--compact')).not.toBeNull();
    expect(toggle).toHaveBeenCalledOnce();
    navigate('next');
    expect(edit.scrollIntoView).toHaveBeenCalled();
    expect(toggle).toHaveBeenCalledOnce();
    navigate('next');
    expect(toggle).toHaveBeenCalledTimes(2);
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(guide.closePopup).not.toHaveBeenCalled();
  });

  it('returns to empty feedback when a surface disappears during navigation', () => {
    field('second',60);
    setFields([{id:'target',group:'card',order:0},{id:'second',group:'card',order:1}]);
    mountMeasuredCard();
    surface.remove();
    navigate('next');
    expect(guide.stepIndex()).toBe(1);
    expect(fixture.nativeElement.querySelector('[role=dialog]')).toBeNull();
    position();
    expect(guide.showNoGuide).toHaveBeenCalledOnce();
  });

  it('re-measures a resized guide card on its next frame and retains the established shade', () => {
    const overlay = mountMeasuredCard();
    position(); position();
    const card = overlay.querySelector<HTMLElement>('.explanation-guide-overlay__card')!;
    const before = parseFloat(card.style.top);
    resizeCard();
    fixture.detectChanges();
    expect(overlay.querySelector<HTMLElement>('.explanation-guide-overlay__focus')?.style.visibility).toBe('');
    card.getBoundingClientRect = () => new DOMRect(0,0,332,340);
    resizeCard();
    fixture.detectChanges();
    expect(overlay.querySelector<HTMLElement>('.explanation-guide-overlay__focus')?.style.visibility).toBe('hidden');
    const pending = vi.mocked(window.requestAnimationFrame).mock.calls.slice();
    for (const [callback] of pending) callback(0);
    fixture.detectChanges();
    position(); position();
    expect(parseFloat(card.style.top)).toBeLessThan(before);
    expect(overlay.querySelector<HTMLElement>('.explanation-guide-overlay__focus')?.style.visibility).toBe('');
  });

  it('ignores host-exempt clicks and postpones new placements while a real action is settling', () => {
    vi.useFakeTimers();
    options.ignoreClickSelector = '.exempt';
    const ignored = field('other',50);
    ignored.className = 'exempt';
    mountMeasuredCard();
    position(); position();
    ignored.click();
    vi.advanceTimersByTime(65);
    expect(guide.closePopup).not.toHaveBeenCalled();
    target.click();
    position();
    expect(fixture.nativeElement.querySelector('[role=dialog]')).toBeNull();
    vi.advanceTimersByTime(60);
    expect(guide.closePopup).toHaveBeenCalledOnce();
  });

  it('uses the declared order inside a shared card while retaining menu steps in their trigger order', () => {
    surface.dataset['guideOrderGroup'] = 'card';
    const owner = document.createElement('app-menu');
    owner.dataset['guideControl'] = 'profile';
    surface.append(owner);
    const trigger = field('options', 70, owner);
    trigger.className = 'app-menu__trigger';
    trigger.setAttribute('aria-haspopup', 'menu');
    trigger.setAttribute('aria-expanded', 'false');
    trigger.dataset['guideItems'] = 'profile-save\nedit\nshare';
    field('notes', 150);
    field('address', 200);
    setFields(['notes', 'profile:share', 'target', 'profile:edit', 'address', 'profile:trigger', 'profile-save']
      .map((id, index) => ({ id, group: 'card', order: [6, 3, 0, 4, 1, 2, 5][index] })));
    const overlay = mountMeasuredCard();
    position(); position();
    expect(overlay.querySelector('.explanation-guide-overlay__progress')?.textContent).toBe('1 / 7');
    const picker = fixture.debugElement.query(By.css('.explanation-guide-overlay__step-picker')).componentInstance;
    const ids = picker.model.groups[0].items.map((item: { id: string }) => item.id);
    expect(ids).toEqual(['target', 'address', 'profile:trigger', 'profile-save', 'profile:edit', 'profile:share', 'notes']);
    navigate('next');
    expect(overlay.querySelector('h3')?.textContent).toBe('address');
  });

  it('keeps undisclosed menu items in the guide only until the open panel can prove which items exist', () => {
    const owner = document.createElement('app-menu');
    owner.dataset['guideControl'] = 'profile';
    surface.append(owner);
    const trigger = field('options', 70, owner);
    trigger.className = 'app-menu__trigger';
    trigger.setAttribute('aria-haspopup', 'menu');
    trigger.setAttribute('aria-expanded', 'false');
    setFields(['target', 'profile:edit'].map((id, order) => ({ id, order, group: 'card' })));
    const overlay = mountMeasuredCard();
    position(); position();
    const progress = () => overlay.querySelector('.explanation-guide-overlay__progress')?.textContent;
    expect(progress()).toBe('1 / 2');
    trigger.setAttribute('aria-expanded', 'true');
    position();
    expect(progress()).toBe('1 / 1');
    expect(guide.showNoGuide).not.toHaveBeenCalled();
  });

  it('keeps a guide-owned menu open if the trigger is already expanded and ignores a hidden host target', () => {
    const owner = document.createElement('app-menu');
    owner.dataset['guideControl'] = 'options';
    surface.prepend(owner);
    const trigger = field('options', 70, owner);
    trigger.className = 'app-menu__trigger';
    trigger.setAttribute('aria-haspopup', 'menu');
    trigger.setAttribute('aria-expanded', 'true');
    const toggle = vi.fn();
    trigger.addEventListener('click', toggle);
    options.resolveField = step => step.id === 'target' ? null : undefined;
    setModel({ contextKey: null });
    setFields(['options', 'target'].map((id, order) => ({ id, order, group: 'menus' })));
    const overlay = mountMeasuredCard();
    position(); position();
    expect(toggle).not.toHaveBeenCalled();
    expect(trigger.scrollIntoView).toHaveBeenCalled();
    expect(overlay.querySelector('.explanation-guide-overlay__progress')?.textContent).toBe('1 / 1');
    expect(overlay.querySelector('h3')?.textContent).toBe('options');
  });

  it.each(['loading', 'loadError'] as const)('rejects queued navigation while a new model is in %s state', state => {
    field('next-field', 70);
    setFields(['target', 'next-field'].map((id, order) => ({ id, order, group: 'card' })));
    mountMeasuredCard();
    position(); position();
    const next = fixture.debugElement.query(By.css('.explanation-guide-overlay__next'));
    const previous = fixture.debugElement.query(By.css('.explanation-guide-overlay__previous'));
    previous.triggerEventHandler('itemSelect', { id: 'previous' });
    next.triggerEventHandler('itemSelect', { id: 'unknown' });
    expect(guide.stepIndex()).toBe(0);
    setModel({ [state]: true });
    next.triggerEventHandler('itemSelect', { id: 'next' });
    previous.triggerEventHandler('itemSelect', { id: 'previous' });
    expect(guide.stepIndex()).toBe(0);
    expect(guide.closePopup).not.toHaveBeenCalled();
  });

  it('clears an outstanding surface-action timeout when a host tears down the guide', () => {
    vi.useFakeTimers();
    mountMeasuredCard();
    position(); position();
    target.click();
    fixture.destroy();
    vi.advanceTimersByTime(100);
    expect(guide.closePopup).not.toHaveBeenCalled();
    expect(guide.setTourVisible).toHaveBeenLastCalledWith(false);
  });

  it('opens a menu identified by the FormFlow field around its trigger', () => {
    const control = document.createElement('div');
    control.dataset['guideField'] = 'visibility:trigger';
    const menu = document.createElement('app-menu');
    control.append(menu);
    surface.append(control);
    const trigger = field('options', 70, menu);
    trigger.className = 'app-menu__trigger';
    trigger.setAttribute('aria-haspopup', 'menu');
    trigger.setAttribute('aria-expanded', 'false');
    const open = vi.fn(() => trigger.setAttribute('aria-expanded', 'true'));
    trigger.addEventListener('click', open);
    setFields([{ id: 'visibility:trigger', group: 'menus', order: 0 }]);
    fixture.detectChanges();
    paint();
    expect(presentGuide().querySelector('h3')?.textContent).toBe('visibility:trigger');
    expect(open).toHaveBeenCalledOnce();
    expect(trigger.scrollIntoView).toHaveBeenCalled();
  });

  it('recognizes a standalone menu trigger by its advertised items and skips unrelated popup buttons', () => {
    const unrelated = field('tools', 40);
    unrelated.setAttribute('aria-haspopup', 'menu');
    const trigger = field('tools', 90);
    trigger.setAttribute('aria-haspopup', 'menu');
    trigger.setAttribute('aria-expanded', 'false');
    trigger.dataset['guideItems'] = 'edit';
    const open = vi.fn(() => trigger.setAttribute('aria-expanded', 'true'));
    const other = vi.fn();
    trigger.addEventListener('click', open);
    unrelated.addEventListener('click', other);
    setFields([{ id: 'tools:trigger', group: 'menus', order: 0 }]);
    fixture.detectChanges();
    paint();
    expect(open).toHaveBeenCalledOnce();
    expect(other).not.toHaveBeenCalled();
    const card = presentGuide();
    expect(card.querySelector('h3')?.textContent).toBe('tools:trigger');
    expect(trigger.scrollIntoView).toHaveBeenCalled();
    expect(open).toHaveBeenCalledOnce();
    expect(guide.closePopup).not.toHaveBeenCalled();
  });

  it('omits unavailable menus and ignores clicks dispatched by the document itself', () => {
    const owner = document.createElement('app-menu');
    owner.dataset['guideControl'] = 'locked';
    surface.append(owner);
    const button = field('tools', 40, owner);
    button.className = 'app-menu__trigger';
    button.setAttribute('aria-haspopup', 'menu');
    button.disabled = true;
    const toggle = vi.fn();
    button.addEventListener('click', toggle);
    setFields(['missing:trigger', 'locked:trigger', 'locked:edit', 'target']
      .map((id, order) => ({ id, order, group: 'menus' })));
    const card = presentGuide();
    expect(card.querySelector('.explanation-guide-overlay__progress')?.textContent).toBe('1 / 1');
    expect(card.querySelector('h3')?.textContent).toBe('target');
    document.dispatchEvent(new MouseEvent('click'));
    fixture.detectChanges();
    expect(card.isConnected).toBe(true);
    expect(toggle).not.toHaveBeenCalled();
    expect(guide.closePopup).not.toHaveBeenCalled();
  });

  it('recovers from a stale host index without scrolling to a newly hidden step', () => {
    const other = field('other', 130);
    setFields(['target', 'other'].map((id, order) => ({ id, order, group: 'card' })));
    const card = presentGuide();
    setModel({ stepIndex: 5 });
    fixture.detectChanges();
    navigate('previous');
    expect(guide.stepIndex()).toBe(5);
    other.setAttribute('aria-hidden', 'true');
    navigate('step-picker', 'other');
    expect(guide.stepIndex()).toBe(1);
    expect(other.scrollIntoView).not.toHaveBeenCalled();
    paint();
    expect(guide.stepIndex()).toBe(0);
    expect(card.querySelector('h3')?.textContent).toBe('target');
    expect(guide.closePopup).not.toHaveBeenCalled();
    setFields([]);
    fixture.detectChanges();
    paint();
    expect(guide.showNoGuide).toHaveBeenCalled();
    expect(card.querySelector('.explanation-guide-overlay__progress')?.textContent).toBe('');
  });

  it('waits for the last surface action before dismissing no-guide feedback', () => {
    vi.useFakeTimers();
    setModel({ noGuide: true });
    fixture.detectChanges();
    target.click();
    vi.advanceTimersByTime(35);
    target.click();
    vi.advanceTimersByTime(35);
    expect(guide.closePopup).not.toHaveBeenCalled();
    vi.advanceTimersByTime(25);
    expect(guide.closePopup).toHaveBeenCalledOnce();
  });

  it('recreates and observes a fresh guide card when the same host reopens', () => {
    const card = presentGuide();
    setModel({ open: false });
    fixture.detectChanges();
    paint();
    expect(card.isConnected).toBe(false);
    expect(guide.setTourVisible).toHaveBeenLastCalledWith(false);
    setModel({ open: true });
    fixture.detectChanges();
    paint();
    const reopened = fixture.nativeElement.querySelector('.explanation-guide-overlay__card') as HTMLElement;
    expect(reopened).not.toBe(card);
    reopened.getBoundingClientRect = () => new DOMRect(20, 20, 332, 210);
    window.dispatchEvent(new Event('resize'));
    paint(); paint();
    expect(guide.setTourVisible).toHaveBeenLastCalledWith(true);
    expect(reopened.style.visibility).toBe('');
  });

  it('drops stale focus when animation sampling moves the target fully outside the viewport', () => {
    const card = presentGuide();
    const visibleRect = target.getBoundingClientRect;
    // The animation sample can flush style and update geometry before the frame is painted.
    target.getAnimations = () => {
      target.getBoundingClientRect = () => new DOMRect(-200, 30, 80, 40);
      return [];
    };
    window.dispatchEvent(new Event('scroll'));
    paint();
    expect(card.isConnected).toBe(false);
    expect(guide.setTourVisible).toHaveBeenLastCalledWith(false);
    expect(guide.closePopup).not.toHaveBeenCalled();
    target.getAnimations = () => [];
    target.getBoundingClientRect = visibleRect;
    window.dispatchEvent(new Event('scroll'));
    paint();
    expect(fixture.nativeElement.querySelector('.explanation-guide-overlay__focus')).not.toBeNull();
  });

  it('keeps an expanded menu open between ordinary fields in its panel and closes it when leaving', () => {
    const owner = document.createElement('app-menu');
    owner.dataset['guideControl'] = 'profile';
    surface.prepend(owner);
    const trigger = field('options', 70, owner);
    trigger.className = 'app-menu__trigger';
    trigger.setAttribute('aria-haspopup', 'menu');
    trigger.setAttribute('aria-expanded', 'true');
    const panel = document.createElement('section');
    owner.append(panel);
    panel.className = 'app-menu__panel';
    panel.setAttribute('role','menu');
    panel.getBoundingClientRect = () => new DOMRect(10,100,200,140);
    panel.scrollIntoView = vi.fn();
    const first = field('city',110,panel);
    const second = field('postal-code',150,panel);
    const toggle = vi.fn(() => {
      trigger.setAttribute('aria-expanded', 'false');
      panel.remove();
    });
    trigger.addEventListener('click',toggle);
    setFields(['city','postal-code','target'].map((id,order) => ({id,order,group:'card'})));
    presentGuide();
    expect(first.scrollIntoView).toHaveBeenCalled();
    navigate('next');
    paint(); paint();
    expect(second.scrollIntoView).toHaveBeenCalled();
    expect(toggle).not.toHaveBeenCalled();
    navigate('next');
    expect(toggle).toHaveBeenCalledOnce();
    expect(target.scrollIntoView).toHaveBeenCalled();
    expect(guide.closePopup).not.toHaveBeenCalled();
  });
});
