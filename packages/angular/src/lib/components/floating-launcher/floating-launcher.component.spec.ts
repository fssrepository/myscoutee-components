import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { AppMenuComponent, type AppMenuDragEvent } from '../menu/index';
import { FloatingLauncherRegistry } from '../../stores/overlay/floating-launcher-registry.service';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FloatingLauncherComponent } from './floating-launcher.component';

interface GeometryPass { avoidActions(): void; }

describe('FloatingLauncherComponent geometry scheduling', () => {
  beforeEach(() => {
    vi.stubGlobal('matchMedia', vi.fn(query => ({ matches: false, media: query, onchange: null,
      addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(),
      removeEventListener: vi.fn(), dispatchEvent: vi.fn() })));
  });
  afterEach(() => { TestBed.resetTestingModule(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  function launcher() {
    const callbacks = new Map<number, FrameRequestCallback>();
    let frame = 0;
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => {
      callbacks.set(++frame, callback);
      return frame;
    });
    const cancel = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(id => { callbacks.delete(id); });
    const fixture = TestBed.createComponent(FloatingLauncherComponent);
    fixture.componentRef.setInput('trigger', { id: 'test', icon: 'help', ariaLabel: 'help' });
    const geometry = vi.spyOn(fixture.componentInstance as unknown as GeometryPass, 'avoidActions');
    fixture.detectChanges();
    const flush = () => {
      const pending = [...callbacks];
      callbacks.clear();
      for (const [, callback] of pending) callback(0);
    };
    return { fixture, geometry, callbacks, cancel, flush };
  }

  it('combines initial rendering, scrolling and resize into one geometry pass', () => {
    const { fixture, geometry, flush } = launcher();
    fixture.detectChanges();
    document.dispatchEvent(new Event('scroll'));
    document.dispatchEvent(new Event('transitionend'));
    window.dispatchEvent(new Event('resize'));
    expect(geometry).not.toHaveBeenCalled();
    flush();
    expect(geometry).toHaveBeenCalledTimes(1);
  });

  it('continues checking later geometry changes without polling between events', () => {
    const { geometry, flush } = launcher();
    flush();
    expect(geometry).toHaveBeenCalledTimes(1);
    flush();
    expect(geometry).toHaveBeenCalledTimes(1);
    document.dispatchEvent(new Event('scroll'));
    document.dispatchEvent(new Event('scroll'));
    flush();
    expect(geometry).toHaveBeenCalledTimes(2);
  });

  it('cancels pending geometry work and removes event listeners when destroyed', () => {
    const { fixture, geometry, callbacks, cancel, flush } = launcher();
    fixture.destroy();
    expect(cancel).toHaveBeenCalled();
    document.dispatchEvent(new Event('scroll'));
    window.dispatchEvent(new Event('resize'));
    flush();
    expect(geometry).not.toHaveBeenCalled();
    expect(callbacks.size).toBe(0);
  });

  describe('visible action clearance and dragging', () => {
    let area: HTMLElement;
    const elementFromPoint = vi.fn();
    const elementsFromPoint = vi.fn();
    const originalHit = Object.getOwnPropertyDescriptor(document, 'elementFromPoint');
    const originalStack = Object.getOwnPropertyDescriptor(document, 'elementsFromPoint');

    beforeEach(() => {
      vi.stubGlobal('innerWidth', 390);
      vi.stubGlobal('innerHeight', 800);
      area = document.createElement('main');
      document.body.append(area);
      elementFromPoint.mockReset().mockReturnValue(null);
      elementsFromPoint.mockReset().mockReturnValue([]);
      Object.defineProperties(document, {
        elementFromPoint: { configurable: true, value: elementFromPoint },
        elementsFromPoint: { configurable: true, value: elementsFromPoint }
      });
    });

    afterEach(() => {
      area.remove();
      if (originalHit) Object.defineProperty(document, 'elementFromPoint', originalHit);
      else Reflect.deleteProperty(document, 'elementFromPoint');
      if (originalStack) Object.defineProperty(document, 'elementsFromPoint', originalStack);
      else Reflect.deleteProperty(document, 'elementsFromPoint');
    });

    function box(className: string, rect: DOMRect, parent = area, tag = 'div') {
      const element = document.createElement(tag);
      element.className = className;
      element.getBoundingClientRect = vi.fn(() => rect);
      parent.append(element);
      return element;
    }

    function mobile(top = 720) {
      const { fixture, flush } = launcher();
      const rail = box('floating-launcher-rail', new DOMRect(320, 0, 60, 800));
      rail.append(fixture.nativeElement);
      const child = fixture.debugElement.query(By.directive(AppMenuComponent));
      const menu = child.componentInstance as AppMenuComponent;
      const element: HTMLElement = child.nativeElement;
      element.getBoundingClientRect = vi.fn(() => new DOMRect(328 + menu.dragPosition.x, top + menu.dragPosition.y, 40, 40));
      const moved = vi.fn(), dismissed = vi.fn();
      fixture.componentInstance.positionChange.subscribe(moved);
      fixture.componentInstance.dismissed.subscribe(dismissed);
      const measure = () => {
        document.dispatchEvent(new Event('scroll'));
        flush();
        fixture.detectChanges();
        return menu.dragPosition;
      };
      function drag(phase: AppMenuDragEvent['phase'], x = 340, y = 735, changed = true) {
        menu.dragStateChange.emit({
          phase, centerX: x, centerY: y, clientX: x, clientY: y,
          moved: changed, pointerType: 'touch', pointerId: 1, position: menu.dragPosition,
          sourceEvent: new MouseEvent('pointermove') as PointerEvent
        });
        fixture.detectChanges();
      }
      return { fixture, rail, menu, element, measure, moved, dismissed, drag };
    }

    it('forwards menu actions and dismisses only on a completed drop inside the target', () => {
      const { fixture, menu, drag, moved, dismissed } = mobile();
      const selected = vi.fn();
      fixture.componentInstance.itemSelect.subscribe(selected);
      const action = { id: 'help', item: { id: 'help' }, sourceEvent: new MouseEvent('click') };
      menu.itemSelect.emit(action);
      expect(selected).toHaveBeenCalledExactlyOnceWith(action);
      fixture.componentRef.setInput('layer', 35000);
      for (const phase of ['cancel', 'end'] as const) {
        drag('start');
        const target = fixture.nativeElement.querySelector('.floating-launcher-dismiss-target') as HTMLElement;
        target.getBoundingClientRect = () => new DOMRect(160, 680, 60, 60);
        expect(target.style.zIndex).toBe('35000');
        drag('move', 231, 710);
        expect(target.classList.contains('is-over')).toBe(false);
        drag('move', 230, 710);
        expect(target.classList.contains('is-over')).toBe(true);
        drag(phase, 190, 710);
        expect(fixture.nativeElement.querySelector('.floating-launcher-dismiss-target')).toBeNull();
        if (phase === 'cancel') expect(dismissed).not.toHaveBeenCalled();
      }
      expect(moved).toHaveBeenCalledExactlyOnceWith({ x: 0, y: 0 });
      expect(dismissed).toHaveBeenCalledOnce();
    });

    it('moves above both visible mobile actions and restores the original position after they close', () => {
      const { measure } = mobile();
      const save = box('form-flow__save', new DOMRect(310, 720, 70, 40));
      const actions = box('document-viewer-actions', new DOMRect(310, 670, 70, 40));
      elementFromPoint.mockImplementation((_x: number, y: number) => y > 700 ? save : actions);
      expect(measure()).toEqual({ x: 0, y: -98 });
      expect(measure()).toEqual({ x: 0, y: -98 });
      actions.remove();
      expect(measure()).toEqual({ x: 0, y: -48 });
      save.remove();
      expect(measure()).toEqual({ x: 0, y: 0 });
    });

    it('persists the visible drop point without adding the old automatic clearance twice', () => {
      const { fixture, menu, measure, drag, moved, dismissed } = mobile();
      const action = box('rate__commit', new DOMRect(310, 720, 70, 40));
      elementFromPoint.mockReturnValue(action);
      expect(measure().y).toBe(-48);
      drag('start');
      menu.dragPositionChange.emit({ x: -110, y: -148 });
      expect(moved).toHaveBeenCalledWith({ x: -110, y: -100 });
      fixture.componentRef.setInput('position', { x: -110, y: -100 });
      fixture.detectChanges();
      expect(measure()).toEqual({ x: -110, y: -148 });
      drag('end', 220, 550);
      expect(moved).toHaveBeenLastCalledWith({ x: -110, y: -148 });
      expect(dismissed).not.toHaveBeenCalled();
    });

    it('tries below if there is no space above, and stays bounded if the viewport is entirely blocked', () => {
      const { measure } = mobile(20);
      const banner = box('form-flow__group-header-menu', new DOMRect(320, 0, 70, 80));
      elementFromPoint.mockReturnValue(banner);
      expect(measure().y).toBe(68);
      banner.getBoundingClientRect = () => new DOMRect(320, 0, 70, 800);
      expect(measure().y).toBe(0);
    });

    it('moves below the top banner without treating the covered action or the footer as extra blockers', () => {
      const { measure, rail } = mobile(20);
      const banner = box('form-flow__group-header-menu', new DOMRect(320, 0, 70, 80));
      const covered = box('rate__commit', new DOMRect(320, 100, 70, 30));
      const footer = box('document-viewer-actions', new DOMRect(320, 650, 70, 44));
      const registry = TestBed.inject(FloatingLauncherRegistry);
      const host = box('', new DOMRect(), rail);
      let peer: HTMLElement | undefined;
      registry.register(host, () => peer);
      elementFromPoint.mockReturnValue(banner);
      expect(measure().y).toBe(68);
      expect(covered.getBoundingClientRect).toHaveBeenCalled();
      expect(footer.getBoundingClientRect).toHaveBeenCalled();
      peer = box('', new DOMRect(320, 100, 70, 30), host);
      expect(measure().y).toBe(118);
      peer.remove();
      peer = undefined;
      expect(measure().y).toBe(68);
    });

    it('does not measure inactive surfaces or hit-test non-overlapping and offscreen controls', () => {
      const { measure } = mobile();
      const inert = box('', new DOMRect());
      inert.setAttribute('inert', '');
      const retained = box('smart-list__stage-list-shell is-occluded', new DOMRect());
      const preview = box('smart-list__fullscreen-card', new DOMRect());
      const hidden = [inert, retained, preview].map(parent => box('rate__commit', new DOMRect(310, 720, 70, 40), parent));
      for (const rect of [new DOMRect(), new DOMRect(0, 720, 70, 40), new DOMRect(390, 720, 30, 40),
        new DOMRect(320, -50, 70, 40), new DOMRect(320, 800, 70, 40), new DOMRect(320, 100, 70, 40)]) {
        box('form-flow__table-actions', rect);
      }
      expect(measure().y).toBe(0);
      for (const action of hidden) expect(action.getBoundingClientRect).not.toHaveBeenCalled();
      expect(elementFromPoint).not.toHaveBeenCalled();
    });

    it.each([true, false])('hit-tests the active card once behind the floating menu (covered=%s)', covered => {
      const { measure } = mobile();
      const card = box('smart-list__fullscreen-card smart-list__fullscreen-card--active', new DOMRect(0, 10, 390, 640));
      const eye = box('shared-card-profile-view-btn', new DOMRect(310, 600, 70, 40), card);
      box('shared-card-profile-view-btn', new DOMRect(310, 610, 70, 30), card);
      const overlay = box('', new DOMRect(), area, 'app-floating-launcher');
      elementFromPoint.mockReturnValue(overlay);
      elementsFromPoint.mockReturnValue([overlay, covered ? area : eye]);
      expect(measure().y).toBe(covered ? 0 : -168);
      expect(elementFromPoint).toHaveBeenCalledExactlyOnceWith(195, 330);
      expect(elementsFromPoint).toHaveBeenCalledExactlyOnceWith(195, 330);
    });

    it('anchors to the active card layout slot instead of following a transformed card', () => {
      const { measure, rail } = mobile();
      const list = box('home-smart-list', new DOMRect(0, 100, 390, 700));
      const card = box('smart-list__fullscreen-card--active', new DOMRect(40, -900, 200, 300), list);
      Object.defineProperties(card, { offsetTop: { value: 40 }, offsetHeight: { value: 500 } });
      expect(measure().y).toBe(-216);
      expect(card.getBoundingClientRect).not.toHaveBeenCalled();
      const popup = box('ui-popup', new DOMRect());
      expect(measure().y).toBe(0);
      popup.remove();
      rail.classList.add('is-embedded');
      expect(measure().y).toBe(0);
    });

    it.each([false, true])('keeps the rating panel anchored during and after a drag (fullscreen=%s)', fullscreen => {
      const { measure, moved, drag } = mobile();
      const panel = box(fullscreen ? 'activities-popup-rates-fullscreen' : '', new DOMRect(), area, 'app-activities-popup');
      box('smart-list__surface--retained-fullscreen', new DOMRect(0, 0, 390, 700), panel);
      const action = box('rate__commit', new DOMRect(310, 720, 70, 40));
      expect(measure().y).toBe(fullscreen ? -196 : -156);
      drag('start');
      drag('end', 300, 240);
      expect(moved).not.toHaveBeenCalled();
      expect(action.getBoundingClientRect).not.toHaveBeenCalled();
    });

    it.each(['explanation-guide-overlay', 'activities-rate-profile-stack is-resizing'])(
      'freezes the current clearance during %s and recalculates afterwards', name => {
        const { measure } = mobile();
        const action = box('rate__commit', new DOMRect(310, 720, 70, 40));
        elementFromPoint.mockReturnValue(action);
        expect(measure().y).toBe(-48);
        const temporary = box(name, new DOMRect());
        action.remove();
        expect(measure().y).toBe(-48);
        temporary.remove();
        expect(measure().y).toBe(0);
      });

    it('respects peer order even on desktop, excluding earlier, hidden and removed launchers', () => {
      const { measure, fixture, rail } = mobile();
      vi.stubGlobal('innerWidth', 1200);
      const registry = TestBed.inject(FloatingLauncherRegistry);
      const later = box('', new DOMRect(325, 710, 50, 45), rail);
      const earlier = box('', new DOMRect(325, 672, 50, 45), rail);
      rail.insertBefore(earlier, fixture.nativeElement);
      const removeLater = registry.register(later, () => later);
      registry.register(earlier, () => earlier);
      const inactive = box('', new DOMRect(325, 670, 50, 45), rail);
      inactive.style.visibility = 'hidden';
      registry.register(inactive, () => inactive);
      const save = box('form-flow__save', new DOMRect(310, 720, 70, 40));
      expect(measure().y).toBe(-58);
      expect(save.getBoundingClientRect).not.toHaveBeenCalled();
      expect(earlier.getBoundingClientRect).not.toHaveBeenCalled();
      removeLater();
      expect(measure().y).toBe(0);
    });
  });
});
