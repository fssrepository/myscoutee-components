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
  let deliver: (isIntersecting?: boolean, width?: number, height?: number) => void;
  const hit = vi.fn();
  const original = Object.getOwnPropertyDescriptor(document, 'elementFromPoint');

  beforeEach(() => {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: hit });
    vi.stubGlobal('IntersectionObserver', class {
      constructor(callback: IntersectionObserverCallback) {
        deliver = (isIntersecting = true, width = 40, height = 60) => callback([{
          isIntersecting, intersectionRect: new DOMRect(10, 20, width, height)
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
  it('requires a new visible observation after a tab switch and ignores clipped intersections', () => {
    const visibility = vi.spyOn(document, 'visibilityState', 'get');
    const fixture = TestBed.createComponent(SeenHost);
    fixture.detectChanges();
    hit.mockReturnValue(fixture.nativeElement.querySelector('span'));
    const previous = deliver;
    visibility.mockReturnValue('hidden');
    previous();
    document.dispatchEvent(new Event('visibilitychange'));
    visibility.mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    previous();
    deliver(false);
    deliver(true, 0, 40);
    deliver(true, 40, 0);
    expect(fixture.componentInstance.count).toBe(0);
    deliver();
    expect(fixture.componentInstance.count).toBe(1);
    fixture.destroy();
    document.dispatchEvent(new Event('visibilitychange'));
    expect(fixture.componentInstance.count).toBe(1);
  });
});
