import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { AppMenuComponent } from '../../../menu/index';
import { LocationInputComponent, type LocationInputMapMode } from './location-input.component';

describe('LocationInputComponent map action', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.unstubAllGlobals();
  });

  it('reuses unchanged directions and reacts to live edits, modes, labels and disabled state', () => {
    vi.stubGlobal('matchMedia', (media: string) => ({
      media, matches: false, addEventListener() {}, removeEventListener() {}
    }));
    const fixture = TestBed.createComponent(LocationInputComponent);
    const stops = [' A ', '', 'B', 'B', 'C'];
    const routeStops = signal(stops, { equal: () => false });
    const mapMode = signal<LocationInputMapMode>('auto');
    const mapAriaLabel = signal('Route');
    fixture.componentRef.setInput('config', {
      routeStops, mapMode, mapAriaLabel
    });
    const read = () => {
      fixture.detectChanges();
      return fixture.debugElement.query(By.directive(AppMenuComponent)).injector.get(AppMenuComponent).items;
    };
    const directions = read();
    expect(directions[0].href).toContain('origin=A&destination=C&waypoints=B');
    routeStops.set([...stops]);
    expect(read()).toBe(directions);
    routeStops.update(rows => { rows[2] = 'D'; return rows; });
    expect(read()[0].href).toContain('waypoints=D%7CB');
    mapMode.set('search');
    expect(read()[0].href).toContain('/search/?api=1&query=A');
    mapAriaLabel.set('Search');
    expect(read()[0].ariaLabel).toBe('Search');
    routeStops.set([]);
    expect(read()[0].disabled).toBe(true);
    fixture.componentInstance.writeValue('New York');
    expect(read()[0].href).toContain('query=New%20York');
    expect(read()[0].disabled).toBe(false);
    fixture.componentInstance.setDisabledState(true);
    expect(read()[0].disabled).toBe(true);
  });
});
