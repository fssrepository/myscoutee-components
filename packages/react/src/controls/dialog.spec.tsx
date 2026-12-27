import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Dialog, DialogStore } from './dialog';
import { Popup, type PopupModel, type PopupDateInputControl, type PopupMenuControl } from './popup';
import { UiProvider } from './ui';

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

function click(selector: string) {
  act(() => document.querySelector<HTMLButtonElement>(selector)!.click());
}
function write(field: HTMLTextAreaElement | HTMLInputElement, text:string) {
  act(() => {
    const prototype = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype,'value')!.set!.call(field,text);
    field.dispatchEvent(new Event('input',{bubbles:true}));
  });
}

it('keeps focusable cancel and close controls separate from the backdrop, including during save', async () => {
  let complete!: () => void;
  const onCancel = vi.fn();
  const onConfirm = vi.fn(() => new Promise<void>(resolve => { complete = resolve; }));
  const store = new DialogStore();
  act(() => root.render(<Dialog store={store}/>));
  expect(host.querySelector('[role=dialog]')).toBeNull();
  act(() => store.open({title:'Sign out',warningMessage:'Changes pending', input:{label:'Reason',maxLength:4},
    onCancel,onConfirm,showClose:true,confirmLabel:'Leave',busyConfirmLabel:'Leaving'}));
  expect(host.querySelector('.dialog-warning')?.textContent).toBe('Changes pending');
  act(() => store.clearWarningMessage());
  expect(host.querySelector('.dialog-warning')).toBeNull();
  write(host.querySelector('textarea')!,'abcdef');
  expect(host.querySelector('textarea')!.value).toBe('abcd');
  click('.dialog-actions button:last-child');
  expect(onConfirm).toHaveBeenCalledWith('abcd');
  expect(host.querySelector('.dialog-actions button:last-child')?.textContent).toBe('Leaving');
  click('button.dialog-backdrop');
  click('.popup-close');
  act(() => {document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));});
  expect(onCancel).not.toHaveBeenCalled();
  await act(async () => complete());
  expect(host.querySelector('[role=dialog]')).toBeNull();
});

it('supports explicit dismissal restrictions and local input changes independently of a store', () => {
  const close = vi.fn(), confirm = vi.fn();
  const view = (locked:boolean) => <Dialog dialog={{title:'Remove',allowBackdropClose:!locked,allowEscapeClose:!locked,
    input:{label:'Why',value:'a',maxLength:3},onConfirm:confirm,onCancel:close}}/>;
  act(() => root.render(view(true)));
  click('button.dialog-backdrop');
  document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));
  expect(close).not.toHaveBeenCalled();
  write(host.querySelector('textarea')!,'xyz123');
  click('.dialog-actions button:last-child');
  expect(confirm).toHaveBeenCalledWith('xyz');
  act(() => root.render(view(false)));
  click('button.dialog-backdrop');
  expect(close).toHaveBeenCalledOnce();
});

it('distinguishes single-action information from a close-only notice', () => {
  const store = new DialogStore();
  const onCancel = vi.fn();
  store.openInfo('Updated');
  act(() => root.render(<Dialog store={store}/>));
  expect(host.querySelector('h3')?.textContent).toBe('Notice');
  expect(host.querySelectorAll('.dialog-actions button')).toHaveLength(1);
  click('.dialog-actions button');
  expect(store.read()).toBeNull();
  act(() => store.openNotice('A message',{title:'System',onCancel}));
  expect(host.querySelector('.dialog-actions')).toBeNull();
  click('.popup-close');
  expect(onCancel).toHaveBeenCalledOnce();
  expect(store.read()).toBeNull();
});

it('routes menu, calendar and toolbar events through both popup callback channels', async () => {
  const onAction = vi.fn(), onMenuSelect = vi.fn(), onDateInputChange = vi.fn();
  const model:PopupModel = {
    title:'Tools', headerControls:[{id:'choice',kind:'menu',menuKind:'inline',items:[{id:'members',icon:'groups'}]}],
    toolbarControls:[{id:'day',kind:'date-input',value:'2026-07-14',model:{valueFormat:'iso-date'}},
      {id:'call',align:'end',icon:'call',iconSize:'large',mirrorIcon:true,label:'Call'}],
    onAction:vi.fn(),onMenuSelect:vi.fn(),onDateInputChange:vi.fn()
  };
  await act(async () => {root.render(<Popup history={false} model={model}
    onAction={onAction} onMenuSelect={onMenuSelect} onDateInputChange={onDateInputChange}/>);});
  await act(async () => { await vi.dynamicImportSettled(); });
  const calendar = host.querySelector<HTMLInputElement>('input[type=date]')!;
  expect(calendar?.value).toBe('2026-07-14');
  click('[data-guide-item="members"]');
  expect(onMenuSelect).toHaveBeenCalledWith(expect.objectContaining({itemSelect:expect.objectContaining({id:'members'})}));
  expect(model.onMenuSelect).toHaveBeenCalledWith(onMenuSelect.mock.calls[0][0]);
  click('.ui-popup__toolbar-group--end [data-guide-control="call"]');
  expect(onAction).toHaveBeenCalledWith(expect.objectContaining({action:model.toolbarControls![1]}));
  expect(model.onAction).toHaveBeenCalledWith(onAction.mock.calls[0][0]);
  write(calendar,'2026-07-16');
  expect(onDateInputChange).toHaveBeenCalledWith({control:model.toolbarControls![0],value:'2026-07-16'});
  expect(model.onDateInputChange).toHaveBeenCalledWith(onDateInputChange.mock.calls[0][0]);
});

it('clamps a nonmodal anchor to the screen and drops its resize listener on close', () => {
  const onClose = vi.fn();
  act(() => root.render(<Popup history={false} onClose={onClose} model={{
    backdrop:false,showHeader:false,anchorRect:{left:-50,top:200,width:innerWidth+100}
  }}/>));
  const panel = document.querySelector<HTMLElement>('.ui-popup__panel')!;
  expect(host.contains(panel)).toBe(false);
  expect(panel.getAttribute('aria-modal')).toBe('false');
  expect(panel.style.width).toBe(innerWidth + 'px');
  expect(panel.style.left).toBe('0px');
  expect(panel.querySelector('.ui-popup__close--floating')).not.toBeNull();
  window.dispatchEvent(new Event('resize'));
  expect(onClose).toHaveBeenCalledOnce();
  act(() => root.render(null));
  window.dispatchEvent(new Event('resize'));
  expect(onClose).toHaveBeenCalledOnce();
});

it('guards backdrop dismissal and leaves the explicit close button available', () => {
  const close = vi.fn();
  const view = (locked:boolean) => <Popup history={false} onClose={close}
    model={{closeOnBackdrop:!locked,backdropTone:'dim',errorMessage:'Cannot save'}}/>;
  act(() => root.render(view(true)));
  click('button.ui-popup__backdrop--dim');
  expect(close).not.toHaveBeenCalled();
  expect(host.querySelector('[role=alert]')?.textContent).toBe('Cannot save');
  click('.ui-popup__close');
  act(() => root.render(view(false)));
  click('button.ui-popup__backdrop--dim');
  expect(close).toHaveBeenCalledTimes(2);
});

it('keeps global dialog state independent of local overrides and refreshes translated text in place', () => {
  const store = new DialogStore(), cancel = vi.fn(), localCancel = vi.fn();
  store.openNotice('message', {title:'title', onCancel:cancel});
  const view = (locale:string, local?:null | {title:string; onCancel:() => void}) =>
    <UiProvider translate={key => locale + '-' + key}><Dialog store={store} dialog={local}/></UiProvider>;
  act(() => root.render(view('en', {title:'draft',onCancel:localCancel})));
  click('button.dialog-backdrop');
  expect(localCancel).toHaveBeenCalledOnce();
  act(() => root.render(view('en', null)));
  expect(host.querySelector('[role=dialog]')).toBeNull();
  expect(store.read()?.message).toBe('message');
  act(() => root.render(view('en')));
  const title = host.querySelector('h3')!;
  expect(title.textContent).toBe('en-title');
  act(() => root.render(view('hu')));
  expect(title.textContent).toBe('hu-title');
  expect(host.querySelector('p')?.textContent).toBe('hu-message');
  expect(cancel).not.toHaveBeenCalled();
  click('.popup-close');
  expect(cancel).toHaveBeenCalledOnce();
  expect(store.read()).toBeNull();
});

it('shows live header and toolbar action counters only while nonzero', () => {
  let total = 0;
  const count = () => total;
  const action = {id:'inbox',label:'Inbox',icon:'',variant:'badge' as const,counter:{value:count}};
  const onAction = vi.fn();
  const model:PopupModel = {headerActions:[action], toolbarControls:[{...action,id:'mail',icon:'mail',counter:count}],onAction};
  const render = () => act(() => root.render(<Popup history={false} model={model}/>));
  const labels = () => Array.from(host.querySelectorAll('.ui-popup__action-counter'),node => node.textContent);
  render();
  expect(labels()).toEqual([]);
  total = 4;
  render();
  expect(labels()).toEqual(['4','4']);
  const button = host.querySelector('[data-guide-control=inbox]')!;
  expect(button.classList.contains('ui-popup__action--badge')).toBe(true);
  expect(button.querySelector('[aria-hidden]')).toBeNull();
  click('[data-guide-control=inbox]');
  expect(onAction).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({action}));
  total = 0;
  render();
  expect(labels()).toEqual([]);
});

it.each(['headerControls','toolbarControls'] as const)('dispatches grouped inline menu context from %s', position => {
  const context = {documentId:'draft'};
  const control:PopupMenuControl = {kind:'menu', id:'documents', menuKind:'inline', guideFieldId:'document-menu',
    model:{groups:[{id:'actions',items:[{id:'preview',label:'Preview',icon:'visibility',context}]}]}};
  const select = vi.fn();
  act(() => root.render(<Popup history={false} model={{[position]:[control]}} onMenuSelect={select}/>));
  expect(host.querySelector('[data-guide-control=documents]')?.getAttribute('data-guide-field')).toBe('document-menu');
  click('[data-guide-item=preview]');
  expect(select).toHaveBeenCalledExactlyOnceWith({control,itemSelect:expect.objectContaining({id:'preview',context})});
});

it.each(['header','toolbar-start','toolbar-end'])('keeps the %s date field and action connected across updates', async place => {
  const align = place === 'toolbar-end' ? 'end' as const : 'start' as const;
  const selector = place === 'header' ? '.ui-popup__header-controls' : '.ui-popup__toolbar-group--' + align;
  const key = place === 'header' ? 'headerControls' : 'toolbarControls';
  const date:PopupDateInputControl = {id:'date',kind:'date-input',guideFieldId:'filter-date',align,value:'2026-10-04',
    model:{valueFormat:'iso-date',updateOn:'blur',formatWhileTyping:true}};
  const action = {id:'apply',label:'Apply',icon:'check',guideFieldId:'apply-action',align};
  const change = vi.fn(), apply = vi.fn();
  const view = (control:PopupDateInputControl) => <Popup history={false} model={{[key]:[control,action]}}
    onDateInputChange={change} onAction={apply}/>;
  await act(async () => root.render(view(date)));
  await act(async () => {await vi.dynamicImportSettled();});
  const inputSelector = selector + ' .ui-popup__date-input[data-guide-control=date][data-guide-field=filter-date] input';
  const input = host.querySelector<HTMLInputElement>(inputSelector)!;
  expect(input.value).toBe('2026/10/04');
  write(input,'2026/11/05');
  expect(change).not.toHaveBeenCalled();
  act(() => {input.dispatchEvent(new FocusEvent('focusout',{bubbles:true}));});
  expect(change).toHaveBeenCalledExactlyOnceWith({control:date,value:'2026-11-05'});
  click(selector + ' [data-guide-control=apply][data-guide-field=apply-action]');
  expect(apply).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({action}));
  act(() => root.render(view({...date,value:'2027-01-01',model:{...date.model,disabled:true}})));
  expect(host.querySelector(inputSelector)).toBe(input);
  expect(input.value).toBe('2027/01/01');
  expect(input.disabled).toBe(true);
  expect(change).toHaveBeenCalledOnce();
});

it.each([
  {error:'  Retry later ',message:'Retry later'},
  {error:new Error('   '),failureMessage:'Connection lost',message:'Connection lost'},
  {error:{status:500},message:'Unable to complete this action.'}
])('displays the correct confirmation error "$message" and clears it on a successful retry', async ({error,failureMessage,message}) => {
  const store = new DialogStore();
  const onConfirm = vi.fn().mockRejectedValueOnce(error).mockResolvedValueOnce(undefined);
  store.open({title:'Upload',failureMessage,onConfirm});
  act(() => root.render(<Dialog store={store}/>));
  const confirm = () => act(async () => host.querySelector<HTMLButtonElement>('.dialog-actions button:last-child')!.click());
  await confirm();
  expect(host.querySelector('[role=alert]')?.textContent).toBe(message);
  expect(onConfirm).toHaveBeenCalledExactlyOnceWith('');
  await confirm();
  expect(onConfirm).toHaveBeenCalledTimes(2);
  expect(host.querySelector('[role=dialog]')).toBeNull();
});

it('ignores cancellation, edits and duplicate confirmation while busy, then drops a late failure after replacement', async () => {
  let reject!: (e:Error) => void;
  const store = new DialogStore(), cancel = vi.fn();
  const onConfirm = vi.fn(() => new Promise<void>((_,fail) => {reject=fail;}));
  store.open({title:'Delete',onConfirm,onCancel:cancel,input:{label:'Reason',value:'First',maxLength:20}});
  act(() => root.render(<Dialog store={store}/>));
  click('.dialog-actions button:last-child');
  expect(host.querySelector('.dialog-actions button:last-child')?.textContent).toBe('working');
  store.cancel();
  store.updateInput('Later');
  await store.confirm();
  expect(cancel).not.toHaveBeenCalled();
  expect(onConfirm).toHaveBeenCalledExactlyOnceWith('First');
  expect(host.querySelector('textarea')?.value).toBe('First');
  act(() => store.openNotice('Ready'));
  await act(async () => reject(new Error('Old failure')));
  expect(host.querySelector('[role=alert]')).toBeNull();
  expect(host.querySelector('.dialog-panel p')?.textContent).toBe('Ready');
  click('.popup-close');
  store.clearWarningMessage();
  store.cancel();
  expect(store.read()).toBeNull();
});

it.each([undefined,'Send'])('retains the local label while busy when no pending label is supplied (%s)', confirmLabel => {
  const onConfirm = vi.fn();
  act(() => root.render(<Dialog dialog={{busy:true,confirmLabel,onConfirm}}/>));
  expect(host.querySelector('[role=dialog]')?.getAttribute('aria-label')).toBe('Confirmation');
  expect(host.querySelector('.dialog-actions button:last-child')?.textContent).toBe(confirmLabel || 'OK');
  click('.dialog-actions button:last-child');
  expect(onConfirm).not.toHaveBeenCalled();
});

it('opens a fullscreen popup with a selectable toolbar menu when no menu kind is specified', () => {
  const select = vi.fn();
  const control: PopupMenuControl = { kind: 'menu', id: 'filters',
    items: [{ id: 'available', label: 'Available' }, { id: 'all', label: 'All' }] };
  act(() => root.render(<Popup history={false} model={{ size: 'fullscreen', toolbarControls: [control] }}
    onMenuSelect={select}/>));
  expect(host.querySelector('.ui-popup--fullscreen')).not.toBeNull();
  click('[data-guide-control=filters] button[aria-haspopup]');
  click('[data-guide-item=available]');
  expect(select).toHaveBeenCalledExactlyOnceWith({control, itemSelect: expect.objectContaining({ id: 'available' })});
});
