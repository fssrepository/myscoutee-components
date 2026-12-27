import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { DialogStore } from '../../../stores/overlay/dialog.store';
import { OverlayNavigationStore } from '../../../stores/overlay/overlay-navigation.store';
import { AppMenuComponent } from '../../menu';
import { ConfirmationDialogComponent, type DialogLocalConfig } from './confirmation-dialog.component';

describe('confirmation actions and dismissal', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  function setup(local?: DialogLocalConfig) {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
    const register = vi.fn((_back: () => void) => Symbol());
    const unregister = vi.fn();
    TestBed.configureTestingModule({ providers: [
      { provide: OverlayNavigationStore, useValue: { register, unregister, bringToFront() {} } }
    ] });
    const store = TestBed.inject(DialogStore);
    const fixture = TestBed.createComponent(ConfirmationDialogComponent);
    const root: HTMLElement = fixture.nativeElement;
    const update = (dialog?: DialogLocalConfig) => {
      fixture.componentRef.setInput('dialog', dialog);
      fixture.detectChanges();
    };
    update(local);
    const menu = () => fixture.debugElement.query(By.directive(AppMenuComponent)).componentInstance as AppMenuComponent;
    const click = (id: string) => root.querySelector<HTMLElement>('[data-guide-item="' + id + '"]')!.click();
    const escape = (prevented = false) => {
      const event = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });
      if (prevented) event.preventDefault();
      window.dispatchEvent(event);
      return event;
    };
    return { fixture, root, store, update, register, unregister, menu, click, escape };
  }

  it.each([
    ['danger','danger'], ['neutral','slate'], ['warning','warning'], ['accent','blue']
  ] as const)('shows a %s confirmation, preserving the original callbacks', (confirmTone, palette) => {
    const onConfirm = vi.fn(), onCancel = vi.fn();
    const { click, menu, root } = setup({ title: ' Remove ', message: 'File', warningMessage: 'Permanent',
      confirmTone, confirmLabel: ' Delete ', onCancel, onConfirm });
    expect(root.querySelector('h3')?.textContent).toBe('Remove');
    expect(root.querySelector('.dialog-warning')?.textContent).toBe('Permanent');
    expect(menu().items).toMatchObject([{ id: 'cancel' }, { id: 'confirm', label: 'Delete', palette }]);
    click('confirm');
    expect(onConfirm).toHaveBeenCalledOnce();
    click('cancel');
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it('prevents dismissal during a pending action and exposes failure before an explicit retry', () => {
    const onCancel = vi.fn(), onConfirm = vi.fn();
    const local = { cancelLabel: null, confirmLabel: 'Send', busyConfirmLabel: 'Sending', onCancel, onConfirm,
      confirmPalette: 'teal' as const };
    const f = setup({ ...local, busy: true });
    const back = f.register.mock.calls[0][0];
    expect(f.menu().items).toMatchObject([{ id: 'confirm', label: 'Sending', disabled: true, progress: { state: 'loading' } }]);
    f.click('confirm');
    f.escape();
    back();
    f.root.querySelector<HTMLElement>('.dialog-backdrop')!.click();
    expect(onConfirm).not.toHaveBeenCalled();
    expect(onCancel).not.toHaveBeenCalled();
    f.update({ ...local, errorMessage: ' Retry ' });
    expect(f.root.querySelector('.dialog-error')?.textContent).toBe('Retry');
    expect(f.menu().items).toMatchObject([{ palette: 'danger', progress: {state: 'error'} }]);
    f.update(local);
    expect(f.menu().items).toMatchObject([{ palette: 'teal', disabled: false }]);
    f.click('confirm');
    expect(onConfirm).toHaveBeenCalledOnce();
    f.fixture.destroy();
    expect(f.unregister).toHaveBeenCalledExactlyOnceWith(f.register.mock.results[0].value);
  });

  it('respects cancelled keyboard events, navigation permissions and backdrop options independently', () => {
    const onCancel = vi.fn();
    const f = setup({ onCancel, allowEscapeClose: false, allowBackdropClose: false });
    expect(f.escape().defaultPrevented).toBe(false);
    f.register.mock.calls[0][0]();
    f.root.querySelector<HTMLElement>('.dialog-backdrop')!.click();
    expect(onCancel).not.toHaveBeenCalled();
    f.update({ onCancel, allowEscapeClose: false, showClose: true });
    f.register.mock.calls[0][0]();
    f.root.querySelector<HTMLElement>('.dialog-backdrop')!.click();
    f.update({ onCancel });
    f.escape(true);
    expect(onCancel).toHaveBeenCalledTimes(2);
    expect(f.escape().defaultPrevented).toBe(true);
    expect(onCancel).toHaveBeenCalledTimes(3);
  });

  it('submits the bounded textarea value and unregisters a dismissed store dialog', async () => {
    const f = setup(), onConfirm = vi.fn(), onCancel = vi.fn();
    f.store.open({ title: 'Name', input: { label: 'Text', maxLength: 4 }, onConfirm });
    f.fixture.changeDetectorRef.markForCheck();
    f.fixture.detectChanges();
    expect(f.register).toHaveBeenCalledOnce();
    const input = f.root.querySelector('textarea')!;
    input.value = 'abcdef';
    input.dispatchEvent(new Event('input'));
    f.click('confirm');
    await f.fixture.whenStable();
    f.fixture.changeDetectorRef.markForCheck();
    f.fixture.detectChanges();
    expect(onConfirm).toHaveBeenCalledExactlyOnceWith('abcd');
    expect(f.root.querySelector('.dialog-panel')).toBeNull();
    expect(f.unregister).toHaveBeenCalledOnce();
    f.store.open({ title: 'Leave?', onCancel });
    f.fixture.detectChanges();
    f.click('cancel');
    expect(onCancel).toHaveBeenCalledOnce();
    expect(f.store.dialog()).toBeNull();
  });

  it('deduplicates confirm selections before the menu has rendered its busy state and ignores the detached control', async () => {
    const f = setup();
    let finish!: () => void;
    const onConfirm = vi.fn(() => new Promise<void>(resolve => { finish = resolve; }));
    f.store.open({ title: 'Send', onConfirm });
    f.fixture.changeDetectorRef.markForCheck();
    f.fixture.detectChanges();
    const menu = f.menu();
    function select(id: string) {
      const sourceEvent = new MouseEvent('click', { bubbles: true });
      const stop = vi.spyOn(sourceEvent, 'stopPropagation');
      menu.itemSelect.emit({ id, item: { id }, sourceEvent });
      return stop;
    }
    expect(select('other')).not.toHaveBeenCalled();
    expect(onConfirm).not.toHaveBeenCalled();
    expect(select('confirm')).toHaveBeenCalled();
    expect(select('confirm')).toHaveBeenCalled();
    expect(onConfirm).toHaveBeenCalledOnce();
    expect(f.store.dialog()?.busy).toBe(true);
    finish();
    await Promise.resolve();
    expect(f.store.dialog()).toBeNull();
    select('confirm');
    expect(onConfirm).toHaveBeenCalledOnce();
  });
});
