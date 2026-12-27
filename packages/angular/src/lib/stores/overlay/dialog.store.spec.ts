import { describe, expect, it, vi } from 'vitest';

import { DialogStore } from '@fssrepository/myscoutee-components';

describe('DialogStore optional confirmation message', () => {
  it('keeps confirmation busy until saving succeeds and prevents duplicate submission', async () => {
    let resolve!: () => void;
    const onConfirm = vi.fn(() => new Promise<void>(done => resolve = done));
    const store = new DialogStore();
    store.open({ title: 'Accept?', onConfirm });
    const saving = store.confirm();
    expect(store.dialog()?.busy).toBe(true);
    await store.confirm();
    expect(onConfirm).toHaveBeenCalledOnce();
    expect(store.dialog()).not.toBeNull();
    resolve();
    await saving;
    expect(store.dialog()).toBeNull();
  });
  it('retains the dialog and draft after a failed save and allows retry', async () => {
    const onConfirm = vi.fn().mockRejectedValueOnce(new Error('Save failed')).mockResolvedValueOnce(undefined);
    const store = new DialogStore();
    store.open({ title: 'Reject?', input: { label: 'Message', maxLength: 100 }, onConfirm });
    store.updateInput('Reason');
    await store.confirm();
    expect(store.dialog()).toMatchObject({ busy: false, errorMessage: 'Save failed', input: { value: 'Reason' } });
    await store.confirm();
    expect(onConfirm.mock.calls).toEqual([['Reason'], ['Reason']]);
    expect(store.dialog()).toBeNull();
  });
  it('bounds the draft and passes it only on confirmation', async () => {
    const onConfirm = vi.fn(); const store = new DialogStore();
    store.open({ title: 'Reject', input: { label: 'Message', maxLength: 5 }, onConfirm });
    store.updateInput('abcdef'); expect(store.dialog()?.input?.value).toBe('abcde'); expect(onConfirm).not.toHaveBeenCalled();
    await store.confirm(); expect(onConfirm).toHaveBeenCalledWith('abcde'); expect(store.dialog()).toBeNull();
  });
  it('cancellation does not deliver a message', () => {
    const onConfirm = vi.fn(); const store = new DialogStore();
    store.open({ title: 'Block', input: { label: 'Message', maxLength: 100 }, onConfirm });
    store.updateInput('Draft'); store.cancel(); expect(onConfirm).not.toHaveBeenCalled();
  });
});

describe('DialogStore actionless notices', () => {
  it('opens without confirmation actions and closes through the normal dismiss path', () => {
    const onCancel = vi.fn();
    const store = new DialogStore();

    store.openNotice('event.members.invite.capacity.full.message', {
      title: 'event.members.invite.capacity.full.title',
      onCancel
    });

    expect(store.dialog()).toMatchObject({
      title: 'event.members.invite.capacity.full.title',
      message: 'event.members.invite.capacity.full.message',
      showActions: false,
      showClose: true,
      allowBackdropClose: true,
      allowEscapeClose: true
    });

    store.cancel();

    expect(store.dialog()).toBeNull();
    expect(onCancel).toHaveBeenCalledOnce();
  });
  it('handles information dialogs, absent actions, explicit labels and clearing a warning', async () => {
    const store = new DialogStore();
    store.cancel();
    store.clearWarningMessage();
    await store.confirm();
    store.openInfo('Message');
    expect(store.dialog()).toMatchObject({ message: 'Message', cancelLabel: null, confirmLabel: 'OK' });
    await store.confirm();
    expect(store.dialog()).toBeNull();
    store.openInfo('Next', { title: '  ', confirmLabel: ' Continue ', warningMessage: 'Warning' });
    store.clearWarningMessage();
    expect(store.dialog()).toMatchObject({ title: 'Confirmation', warningMessage: '', confirmLabel: 'Continue' });
    store.close();
    expect(store.dialog()).toBeNull();
  });

  it.each([true, false])('does not close a replacement when the old confirmation resolves (failure %s)', async failure => {
    const store = new DialogStore();
    let finish!: () => void;
    const pending = new Promise<void>((resolve, reject) => {
      finish = () => failure ? reject(new Error('older')) : resolve();
    });
    store.open({ title: 'First', input: { label: 'Reason', maxLength: 10, value: 'Initial' }, onConfirm: () => pending });
    const confirming = store.confirm();
    store.updateInput('Ignored');
    expect(store.dialog()?.input?.value).toBe('Initial');
    store.openInfo('Replacement');
    finish();
    await confirming;
    expect(store.dialog()).toMatchObject({ message: 'Replacement', busy: false, errorMessage: '' });
  });

  it.each([[' Reason ', 'Reason'], ['  ', 'Try again'], [null, 'Try again'], [new Error(''), 'Try again']] as const)(
    'uses a usable rejection message or the configured fallback for %s', async (error, expected) => {
      const store = new DialogStore();
      store.open({ title: 'Update', failureMessage: 'Try again', onConfirm: () => Promise.reject(error) });
      await store.confirm();
      expect(store.dialog()).toMatchObject({ errorMessage: expected, busy: false });
    }
  );
});
