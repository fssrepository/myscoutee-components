import { Component, Input } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ViewportSeenDirective } from './viewport-seen.directive';

@Component({
  imports: [ViewportSeenDirective],
  template: '<div [appViewportSeen]="enabled" (viewportSeen)="count = count + 1"><span></span></div>'
})
class SeenHost {
  @Input() enabled = true;
  count = 0;
}

describe('Viewport exposure', () => {
  let deliver: () => void;
  const hit = vi.fn();
  const original = Object.getOwnPropertyDescriptor(document, 'elementFromPoint');

  beforeEach(() => {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: hit });
    vi.stubGlobal('IntersectionObserver', class {
      constructor(callback: IntersectionObserverCallback) {
        deliver = () => callback([{
          isIntersecting: true, intersectionRect: new DOMRect(10, 20, 40, 60)
        } as IntersectionObserverEntry], this as unknown as IntersectionObserver);
      }
      observe() {}
      disconnect() {}
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    if (original) Object.defineProperty(document, 'elementFromPoint', original);
    else Reflect.deleteProperty(document, 'elementFromPoint');
  });

  it('counts an unobscured child once and ignores queued entries from a previous observation', () => {
    const fixture = TestBed.createComponent(SeenHost);
    fixture.detectChanges();
    hit.mockReturnValue(document.body);
    deliver();
    expect(hit).toHaveBeenCalledWith(30, 50);
    expect(fixture.componentInstance.count).toBe(0);
    const previous = deliver;
    fixture.componentRef.setInput('enabled', false);
    fixture.detectChanges();
    hit.mockReturnValue(fixture.nativeElement.querySelector('span'));
    previous();
    expect(fixture.componentInstance.count).toBe(0);
    fixture.componentRef.setInput('enabled', true);
    fixture.detectChanges();
    previous();
    expect(fixture.componentInstance.count).toBe(0);
    deliver();
    deliver();
    expect(fixture.componentInstance.count).toBe(1);
  });
});
