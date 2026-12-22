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
});
