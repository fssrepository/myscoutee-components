import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { UI_BRANDING } from '@fssrepository/myscoutee-components';
import { type UiBranding as DeploymentBrandingDto, DeploymentBrandComponent } from '@fssrepository/myscoutee-components';

describe('DeploymentBrandComponent', () => {
  const branding = signal<DeploymentBrandingDto>(brand(0));

  beforeEach(() => {
    branding.set(brand(0));
    TestBed.configureTestingModule({
      imports: [DeploymentBrandComponent],
      providers: [{
        provide: UI_BRANDING,
        useValue: branding.asReadonly()
      }]
    });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('updates both the visible name and accessible label from the live deployment', () => {
    const fixture = TestBed.createComponent(DeploymentBrandComponent);
    fixture.detectChanges();
    branding.set({ ...brand(-1), productName: 'Another workspace', logoUrl: '' });
    fixture.detectChanges();
    const rendered = fixture.nativeElement.querySelector('.deployment-brand');
    expect(rendered.textContent.trim()).toBe('Another workspace');
    expect(rendered.getAttribute('aria-label')).toBe('Another workspace');
    expect(rendered.querySelector('img')).toBeNull();
    fixture.componentRef.setInput('ariaLabel', 'Workspace home');
    fixture.detectChanges();
    expect(rendered.getAttribute('aria-label')).toBe('Workspace home');
  });

  it('replaces index zero by default while retaining the full accessible name', () => {
    const fixture = TestBed.createComponent(DeploymentBrandComponent);
    fixture.detectChanges();
    const rendered = fixture.nativeElement.querySelector(
      '.deployment-brand'
    ) as HTMLElement;

    expect(rendered.textContent?.trim()).toBe('yScoutee');
    expect(rendered.getAttribute('aria-label')).toBe('MyScoutee');
    expect(rendered.getAttribute('role')).toBe('img');
    expect(rendered.classList.contains('deployment-brand--inline-logo')).toBe(true);
  });

  it('treats a legacy null index as the default first-character replacement', () => {
    branding.set(brand(null));
    const fixture = TestBed.createComponent(DeploymentBrandComponent);
    fixture.detectChanges();
    const rendered = fixture.nativeElement.querySelector(
      '.deployment-brand'
    ) as HTMLElement;

    expect(rendered.textContent?.trim()).toBe('yScoutee');
    expect(rendered.getAttribute('aria-label')).toBe('MyScoutee');
    expect(rendered.classList.contains('deployment-brand--inline-logo')).toBe(true);
  });

  it('uses Unicode code-point positions for a middle replacement', () => {
    branding.set({
      ...brand(1),
      productName: 'A😀BC'
    });
    const fixture = TestBed.createComponent(DeploymentBrandComponent);
    fixture.detectChanges();
    const rendered = fixture.nativeElement.querySelector(
      '.deployment-brand'
    ) as HTMLElement;

    expect(rendered.textContent?.trim()).toBe('ABC');
    expect(rendered.getAttribute('aria-label')).toBe('A😀BC');
  });

  it('renders the full name without a wordmark logo at index minus one', () => {
    branding.set(brand(-1));
    const fixture = TestBed.createComponent(DeploymentBrandComponent);
    fixture.detectChanges();
    const rendered = fixture.nativeElement.querySelector(
      '.deployment-brand'
    ) as HTMLElement;

    expect(rendered.textContent?.trim()).toBe('MyScoutee');
    expect(rendered.querySelector('img')).toBeNull();
    expect(rendered.classList.contains('deployment-brand--inline-logo')).toBe(false);
  });

  it('renders the full name when no logo is configured', () => {
    branding.set({
      ...brand(0),
      logoUrl: ''
    });
    const fixture = TestBed.createComponent(DeploymentBrandComponent);
    fixture.detectChanges();
    const rendered = fixture.nativeElement.querySelector(
      '.deployment-brand'
    ) as HTMLElement;

    expect(rendered.textContent?.trim()).toBe('MyScoutee');
    expect(rendered.querySelector('img')).toBeNull();
  });
});

function brand(logoCharacterIndex: number | null): DeploymentBrandingDto {
  return {
    productName: 'MyScoutee',
    homeLabel: 'Community',
    logoUrl: 'assets/logo/heart.webp',
    logoCharacterIndex,

    revision: 1
  };
}
