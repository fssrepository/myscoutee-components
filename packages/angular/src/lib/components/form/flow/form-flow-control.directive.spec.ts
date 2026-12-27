import { Component, ErrorHandler, inject, Injector, Input, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { ControlValueAccessor } from '@angular/forms';
import { FORM_FLOW_CONTROLS, type FormFlowControlContext, type FormFlowControlDefinition } from '../../../foundation/forms/form-flow-controls';
import { FormFlowControlDirective } from './form-flow-control.directive';

@Component({
  selector: 'app-test-choice',
  standalone: true,
  template: '<button [disabled]="disabled()" (click)="select()">{{ value() }}</button>'
})
class ChoiceComponent implements ControlValueAccessor {
  readonly value = signal('');
  readonly disabled = signal(false);
  private update!: (value: string) => void;
  private touch!: () => void;
  writeValue(value: string) { this.value.set(value); }
  setDisabledState(disabled: boolean) { this.disabled.set(disabled); }
  registerOnChange(update: (value: string) => void) { this.update = update; }
  registerOnTouched(touch: () => void) { this.touch = touch; }
  select() { this.update('selected'); this.touch(); }
}

@Component({
  standalone: true, imports: [FormFlowControlDirective],
  template: '<ng-container [formFlowControl]="context" [controlInjector]="injector" [controlAttributes]="attrs" />'
})
class Consumer {
  readonly injector = inject(Injector);
  @Input() attrs: Record<string, string | null> = { class: 'wide active', 'data-guide-field': 'initial' };
  @Input() context: FormFlowControlContext = {
    control: { id: 'choice', kind: 'choice' }, value: 'initial',
    enabled: true, disabled: false, stringArrayValue: [],
    change: vi.fn(), touch: vi.fn(), changeEnabled: vi.fn()
  };
}

describe('Consumer form control loading', () => {
  function setup(choice: FormFlowControlDefinition) {
    const errors = vi.fn();
    TestBed.configureTestingModule({ providers: [
      { provide: FORM_FLOW_CONTROLS, useValue: { renderers: {
        choice, alternative: { load: async () => ChoiceComponent }
      } } },
      { provide: ErrorHandler, useValue: { handleError: errors } }
    ] });
    const fixture = TestBed.createComponent(Consumer);
    fixture.detectChanges();
    return { fixture, host: fixture.nativeElement as HTMLElement, consumer: fixture.componentInstance, errors };
  }

  it('updates guide attributes and forwards changes to the current binding without remounting', async () => {
    const { fixture, host, consumer } = setup({ load: async () => ChoiceComponent });
    await fixture.whenStable();
    await Promise.resolve();
    const control = host.querySelector('app-test-choice')!;
    const button = control.querySelector('button')!;
    const original = consumer.context;
    expect(control.classList.contains('wide')).toBe(true);
    expect(control.getAttribute('data-guide-field')).toBe('initial');
    expect(button.textContent).toBe('initial');
    fixture.componentRef.setInput('attrs', { class: 'compact' });
    fixture.componentRef.setInput('context', { ...original, value: 'replaced', disabled: true, change: vi.fn(), touch: vi.fn() });
    fixture.detectChanges();
    expect(control.classList.contains('wide')).toBe(false);
    expect(control.classList.contains('compact')).toBe(true);
    expect(control.hasAttribute('data-guide-field')).toBe(false);
    expect(button.disabled).toBe(true);
    expect(button.textContent).toBe('replaced');
    fixture.componentRef.setInput('attrs', {});
    fixture.componentRef.setInput('context', { ...consumer.context, disabled: false });
    fixture.detectChanges();
    expect(control.classList.contains('compact')).toBe(false);
    expect(button.disabled).toBe(false);
    button.click();
    expect(consumer.context.change).toHaveBeenCalledExactlyOnceWith('selected');
    expect(consumer.context.touch).toHaveBeenCalledOnce();
    expect(original.change).not.toHaveBeenCalled();
  });

  it('ignores a late component import after the form switches to another control', async () => {
    let finish!: (component: typeof ChoiceComponent) => void;
    const pending = new Promise<typeof ChoiceComponent>(resolve => { finish = resolve; });
    const { fixture, host, consumer } = setup({ load: () => pending });
    fixture.componentRef.setInput('context', { ...consumer.context, value: 'current' });
    fixture.detectChanges();
    expect(host.querySelector('button')).toBeNull();
    fixture.componentRef.setInput('context', { ...consumer.context, control: { id: 'other', kind: 'alternative' } });
    fixture.detectChanges();
    await Promise.resolve();
    const replacement = host.querySelector('button')!;
    expect(replacement.textContent).toBe('current');
    finish(ChoiceComponent);
    await fixture.whenStable();
    await Promise.resolve();
    expect(host.querySelectorAll('button')).toHaveLength(1);
    expect(host.querySelector('button')).toBe(replacement);
  });

  it('reports the original lazy renderer error and can still load a replacement', async () => {
    const reason = new Error('Control import unavailable');
    const { fixture, host, consumer, errors } = setup({ load: async () => { throw reason; } });
    await fixture.whenStable();
    await Promise.resolve();
    expect(errors).toHaveBeenCalledExactlyOnceWith(reason);
    expect(host.querySelector('button')).toBeNull();
    fixture.componentRef.setInput('context', { ...consumer.context, control: { id: 'other', kind: 'alternative' } });
    fixture.detectChanges();
    await fixture.whenStable();
    await Promise.resolve();
    expect(host.querySelector('button')?.textContent).toBe('initial');
  });
});
