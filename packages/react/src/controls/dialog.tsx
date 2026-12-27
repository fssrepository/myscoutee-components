import { lazy, Suspense, useState, useSyncExternalStore } from 'react';
import { Icon, useI18n } from './ui';
import { useOverlay } from './overlay';
import type { DialogOptions, DialogConfig } from '@shared/stores/overlay/dialog.types';
import type { TourDialogConfig } from '@shared/components/dialog/tour/tour-dialog.types';
import type { ExplanationDialogConfig } from '@shared/components/dialog/explanation/explanation-dialog.types';

export type { DialogOptions, DialogConfig, DialogTone } from '@shared/stores/overlay/dialog.types';
export type * from '@shared/components/dialog/tour/tour-dialog.types';
export type * from '@shared/components/dialog/explanation/explanation-dialog.types';

export interface DialogLocalConfig extends DialogOptions {
  mode?: 'confirmation';
  closeLabel?: string;
  title?: string;
  message?: string | null;
  warningMessage?: string | null;
  busy?: boolean;
  errorMessage?: string;
  input?: DialogConfig['input'];
  onCancel?: DialogConfig['onCancel'];
  onConfirm?: DialogConfig['onConfirm'];
}

export type DialogViewConfig = DialogLocalConfig | TourDialogConfig | ExplanationDialogConfig;

class Store<T> {
  private snapshot: T | null = null;
  private observers = new Set<() => void>();
  read = () => this.snapshot;
  subscribe = (listener: () => void) => {
    this.observers.add(listener);
    return () => { this.observers.delete(listener); };
  };
  protected update(value: T | null) {
    this.snapshot = value;
    this.observers.forEach(listener => listener());
  }
}

interface Confirmation extends DialogConfig {
  id: number;
  busy: boolean;
  errorMessage: string;
}

const DEFAULT_NOTICE_OPTIONS = {title:'Notice'} as const;

export class DialogStore extends Store<Confirmation> {
  private sequence = 0;
  open(config: DialogConfig) {
    const input = config.input;
    this.update({...config, id: ++this.sequence, busy:false, errorMessage:'',
      input: input && {...input, value:(input.value ?? '').slice(0, input.maxLength)}});
  }
  openInfo(message: string, options: Omit<DialogConfig, 'message' | 'cancelLabel'> = DEFAULT_NOTICE_OPTIONS) {
    this.open({...options, message, cancelLabel:null, confirmLabel:options.confirmLabel?.trim() || 'OK'});
  }
  openNotice(message: string, options: Omit<DialogConfig, 'message' | 'cancelLabel' | 'confirmLabel' | 'onConfirm'> = DEFAULT_NOTICE_OPTIONS) {
    this.open({...options, message, cancelLabel:null, showActions:false, showClose:true, onConfirm:null});
  }
  close = () => this.update(null);
  cancel = () => {
    const state = this.read();
    if (!state || state.busy) return;
    this.close();
    void state.onCancel?.();
  };
  clearWarningMessage() {
    const state = this.read();
    if (state) this.update({...state, warningMessage:''});
  }
  updateInput(value: string) {
    const state = this.read();
    if (state?.input && !state.busy) this.update({...state, input:{...state.input, value:value.slice(0, state.input.maxLength)}});
  }
  confirm = async () => {
    const state = this.read();
    if (!state || state.busy) return;
    if (!state.onConfirm) return this.close();
    this.update({...state, busy:true, errorMessage:''});
    try {
      await state.onConfirm(state.input?.value ?? '');
      if (state.id === this.read()?.id) this.close();
    } catch (error) {
      const current = this.read();
      if (current?.id !== state.id) return;
      const message = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
      this.update({...current, busy:false, errorMessage:message.trim() || state.failureMessage || 'Unable to complete this action.'});
    }
  };
}

const Guide = lazy(() => import('./guide'));
export const dialogStore = new DialogStore();

export function Dialog({dialog, store = dialogStore, zIndex}: {
  dialog?: DialogViewConfig | null;
  store?: DialogStore;
  zIndex?: number;
}) {
  const state = useSyncExternalStore(store.subscribe, store.read, store.read);
  if (dialog === null) return null;
  if (dialog?.mode === 'explanation' || dialog?.mode === 'tour') {
    return <Suspense fallback={null}><Guide dialog={dialog} zIndex={zIndex}/></Suspense>;
  }
  if (dialog) return <ConfirmationDialog dialog={dialog} zIndex={zIndex}/>;
  if (!state) return null;
  return <ConfirmationDialog key={state.id} dialog={{...state, onCancel:store.cancel, onConfirm:store.confirm}}
    store={store} zIndex={zIndex}/>;
}

function ConfirmationDialog({dialog: d, store, zIndex = 20000}: {
  dialog: DialogLocalConfig; store?: DialogStore; zIndex?: number;
}) {
  const t = useI18n();
  const [draft, setDraft] = useState((d.input?.value ?? '').slice(0, d.input?.maxLength));
  const value = store ? d.input?.value ?? '' : draft;
  const cancel = () => { if (!d.busy) void d.onCancel?.(); };
  const {layer} = useOverlay(true, e => {
    if (d.allowEscapeClose !== false || (e.type === 'popstate' && d.showClose)) cancel();
  }, zIndex);
  const title = t(d.title || 'Confirmation');
  return <div data-ui="app-confirmation-dialog">
    <section className="dialog" style={{zIndex:layer}} role="dialog" aria-modal aria-label={title}
      onClick={event => event.stopPropagation()}>
      <button type="button" className="dialog-backdrop" aria-label={t('dismiss')} tabIndex={-1}
        style={{width:'100%',height:'100%',padding:0,border:0,borderRadius:0,opacity:1}}
        disabled={d.busy || d.allowBackdropClose === false} onClick={cancel}/>
      <div className="dialog-panel">
        <div className="dialog-header"><h3>{title}</h3>
          {d.showClose && <button type="button" className="popup-close" disabled={d.busy}
            aria-label={t(d.closeLabel || 'close')} onClick={cancel}><Icon name="close"/></button>}
        </div>
        {d.input && <label className="dialog-input"><span>{t(d.input.label)} <small>{d.input.maxLength - value.length}</small></span>
          <textarea rows={3} maxLength={d.input.maxLength} disabled={d.busy} value={value}
            onChange={event => store ? store.updateInput(event.target.value) : setDraft(event.target.value.slice(0,d.input!.maxLength))}/>
        </label>}
        {d.message && <p>{t(d.message)}</p>}
        {d.warningMessage && <p className="dialog-warning">{t(d.warningMessage)}</p>}
        {d.errorMessage && <p role="alert" className="dialog-error">{t(d.errorMessage)}</p>}
        {d.showActions !== false && <div className={'dialog-actions' + (d.cancelLabel === null ? ' dialog-actions-single' : '')}>
          {d.cancelLabel !== null && <button type="button" disabled={d.busy} onClick={cancel}>{t(d.cancelLabel ?? 'cancel')}</button>}
          <button type="button" disabled={d.busy} data-palette={d.confirmPalette ?? d.confirmTone ?? 'accent'}
            onClick={() => void d.onConfirm?.(value)}>
            {t(d.busy ? d.busyConfirmLabel || (store ? 'working' : d.confirmLabel || 'OK') : d.confirmLabel || 'OK')}
          </button>
        </div>}
      </div>
    </section>
  </div>;
}
