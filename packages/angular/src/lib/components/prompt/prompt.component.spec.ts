import { TestBed } from '@angular/core/testing';
import { UI_TRANSLATIONS } from '@fssrepository/myscoutee-components/foundation';
import { PromptComponent } from './prompt.component';

describe('Prompt', () => {
  afterEach(() => TestBed.resetTestingModule());

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [
      { provide: UI_TRANSLATIONS, useValue: { translate: (key: string) => 'localized ' + key } }
    ] });
  });

  it('uses the supplied icon, activity and dismissal settings until the model is cleared', () => {
    const fixture = TestBed.createComponent(PromptComponent);
    const root: HTMLElement = fixture.nativeElement;
    const action = { label: 'Install', busyLabel: 'Working' };
    const accepted = vi.fn(), dismissed = vi.fn();
    fixture.componentInstance.action.subscribe(accepted);
    fixture.componentInstance.dismiss.subscribe(dismissed);
    const show = (model: PromptComponent['model']) => {
      fixture.componentRef.setInput('model', model);
      fixture.detectChanges();
    };
    show({ title: '   ' });
    expect(root.querySelector('section')).toBeNull();
    show({ action, busy: true, icon: { kind: 'image', src: 'logo.svg', alt: 'Logo' } });
    expect(root.querySelector('img')?.alt).toBe('Logo');
    const button = () => root.querySelector<HTMLButtonElement>('.ui-prompt__primary')!;
    const close = () => root.querySelector<HTMLButtonElement>('.ui-prompt__close')!;
    expect(button().getAttribute('aria-label')).toBe('Working');
    expect(close().getAttribute('aria-label')).toBe('localized dismiss');
    button().click();
    close().click();
    expect(accepted).not.toHaveBeenCalled();
    expect(dismissed).not.toHaveBeenCalled();
    show({ action, icon: { kind: 'material', name: 'info', ariaLabel: 'Information' } });
    expect(root.querySelector('.ui-prompt__material-icon')?.getAttribute('aria-label')).toBe('Information');
    button().click();
    close().click();
    expect(accepted).toHaveBeenCalledWith(expect.objectContaining({ action }));
    expect(dismissed).toHaveBeenCalledOnce();
    show({ action, dismissible: false });
    expect(close()).toBeNull();
    show(null);
    expect(root.querySelector('section')).toBeNull();
  });

  it('blocks queued action and dismiss events while busy and hides an unlabelled decorative icon', () => {
    const fixture = TestBed.createComponent(PromptComponent);
    const root: HTMLElement = fixture.nativeElement;
    const action = { label: 'Save' };
    const accepted = vi.fn(), dismissed = vi.fn();
    fixture.componentInstance.action.subscribe(accepted);
    fixture.componentInstance.dismiss.subscribe(dismissed);
    fixture.componentRef.setInput('model', {
      busy: true, action, icon: { kind: 'material', name: 'save', ariaLabel: '  ' }, closeAriaLabel: 'Cancel'
    });
    fixture.detectChanges();
    const icon = root.querySelector('.ui-prompt__material-icon')!;
    expect(icon.hasAttribute('aria-label')).toBe(false);
    expect(icon.getAttribute('aria-hidden')).toBe('true');
    const confirm = root.querySelector<HTMLButtonElement>('.ui-prompt__primary')!;
    const close = root.querySelector<HTMLButtonElement>('.ui-prompt__close')!;
    expect(confirm.disabled).toBe(true);
    expect(close.disabled).toBe(true);
    confirm.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    close.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(accepted).not.toHaveBeenCalled();
    expect(dismissed).not.toHaveBeenCalled();
    fixture.componentRef.setInput('model', { action: { ...action, disabled: true }, closeAriaLabel: 'Cancel' });
    fixture.detectChanges();
    expect(confirm.disabled).toBe(true);
    close.click();
    expect(dismissed).toHaveBeenCalledOnce();
  });
});
