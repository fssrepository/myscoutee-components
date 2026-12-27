import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { isOverlayHistoryEntry } from './overlay';
import { Popup } from './popup';
import { UiProvider, usePollCoordinator } from './ui';
import { Dialog, DialogStore } from './dialog';
import { AppMenu } from './menu';

it('protects busy dialogs, allows retry, and ignores completion after replacement', async () => {
  const store = new DialogStore();
  let resolve!: () => void;
  const save = vi.fn().mockRejectedValueOnce(new Error('Failed'))
    .mockImplementationOnce(() => new Promise<void>(done => { resolve = done; }));
  store.open({title:'First', input:{label:'Reason', maxLength:4}, onConfirm:save});
  store.updateInput('abcdef');
  await store.confirm();
  expect(save).toHaveBeenCalledWith('abcd');
  expect(store.read()).toMatchObject({busy:false, errorMessage:'Failed', input:{value:'abcd'}});
  const pending = store.confirm();
  await store.confirm();
  expect(save).toHaveBeenCalledTimes(2);
  store.openNotice('Replacement');
  resolve();
  await pending;
  expect(store.read()).toMatchObject({message:'Replacement', showActions:false, showClose:true});
});

it('preserves a hidden draft while releasing the popup layer and its escape handler', () => {
  const host = document.createElement('div');
  const root = createRoot(host);
  const close = vi.fn();
  const view = (active: boolean) => <Popup active={active} history={false} onClose={close}
    model={{title:'Draft', headerActions:[{id:'one',icon:'check',counter:1}, {id:'zero',icon:'edit',counter:0}]}}>
    <input defaultValue="draft"/>
  </Popup>;
  act(() => root.render(view(true)));
  const input = host.querySelector('input')!;
  expect(host.querySelectorAll('.ui-popup__action-counter')).toHaveLength(1);
  act(() => root.render(view(false)));
  expect(host.querySelector('.ui-popup')).toBeNull();
  document.dispatchEvent(new KeyboardEvent('keydown', {key:'Escape'}));
  expect(close).not.toHaveBeenCalled();
  act(() => root.render(view(true)));
  expect(host.querySelector('input')).toBe(input);
  document.dispatchEvent(new KeyboardEvent('keydown', {key:'Escape'}));
  expect(close).toHaveBeenCalledOnce();
  act(() => root.unmount());
});

it('stacks nested popups opened together and releases all child layers while inactive', () => {
  const host = document.createElement('div');
  const root = createRoot(host);
  const closeOuter = vi.fn(), closeInner = vi.fn();
  const view = (active:boolean) => <Popup active={active} history={false} onClose={closeOuter} zIndex={12500}>
    <Popup history={false} onClose={closeInner}><input defaultValue="draft"/></Popup>
  </Popup>;
  act(() => root.render(view(true)));
  const [outer,inner] = host.querySelectorAll<HTMLElement>('.ui-popup');
  expect(Number(inner.style.zIndex)).toBeGreaterThan(Number(outer.style.zIndex));
  document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));
  expect(closeInner).toHaveBeenCalledOnce();
  expect(closeOuter).not.toHaveBeenCalled();
  act(() => root.render(view(false)));
  document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));
  expect(closeInner).toHaveBeenCalledOnce();
  expect(host.querySelector('.ui-popup')).toBeNull();
  act(() => root.unmount());
});

it('marks only temporary history entries so an application route can replace them', async () => {
  const root = createRoot(document.createElement('div'));
  expect(isOverlayHistoryEntry()).toBe(false);
  await act(async () => root.render(<Popup />));
  expect(isOverlayHistoryEntry()).toBe(true);
  history.replaceState({ page: 'month' }, '', '?view=month');
  await act(async () => root.unmount());
  expect(isOverlayHistoryEntry()).toBe(false);
  expect(history.state.page).toBe('month');
  history.replaceState(null, '', '/');
});

it('pauses background synchronization only for an active modal and leaves notifications available', async () => {
  const host = document.createElement('div');
  const root = createRoot(host);
  let queue!: ReturnType<typeof usePollCoordinator>;
  function Client() {
    queue = usePollCoordinator();
    return null;
  }
  const view = (active: boolean, backdrop = true) => <UiProvider>
    <Client />
    <Popup history={false} active={active} model={{ title: 'Modal', backdrop }} />
  </UiProvider>;
  const background = vi.fn();
  const foreground = vi.fn();
  const notify = vi.fn();
  try {
    await act(async () => root.render(view(false)));
    const running = queue.run('background', ({ signal }) => new Promise<void>(resolve => {
      signal!.addEventListener('abort', () => resolve());
    }));
    const queued = queue.run('background', background);
    const next = queue.run('foreground', foreground);
    await act(async () => root.render(view(true)));
    await Promise.all([running, queued, next, queue.run('notification', notify), queue.run('background', background)]);
    expect(background).not.toHaveBeenCalled();
    expect(foreground).toHaveBeenCalledOnce();
    expect(notify).toHaveBeenCalledOnce();
    await act(async () => root.render(view(true, false)));
    await queue.run('background', background);
    expect(background).toHaveBeenCalledOnce();
  } finally {
    act(() => root.unmount());
  }
});

// Browser traversal is asynchronous. Keep real DOM events, URLs and state while
// controlling when Back/Forward arrive so a rapid replacement can be reproduced.
async function withHistory(run:(browser:{
  host:HTMLElement; root:ReturnType<typeof createRoot>; move:(delta:number) => void;
  route:ReturnType<typeof vi.fn>; index:() => number; count:() => number;
}) => Promise<void>) {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const original = {url:location.href,state:history.state};
  const entries = [
    {url:'/entry',state:{navigationId:1}},
    {url:'/game',state:{navigationId:2,other:'retained'}}
  ];
  let index = 1;
  history.replaceState(entries[index].state,'',entries[index].url);
  const push = vi.spyOn(history,'pushState').mockImplementation((state,_title,url) => {
    entries.splice(++index,entries.length,{state,url:String(url ?? location.href)});
    history.replaceState(state,'',url);
  });
  const move = (delta:number) => {
    if (!entries[index + delta]) return;
    index += delta;
    const {url,state} = entries[index];
    history.replaceState(state,'',url);
    window.dispatchEvent(new PopStateEvent('popstate',{state}));
  };
  const go = vi.spyOn(history,'go').mockImplementation(delta => {queueMicrotask(() => move(delta ?? 0));});
  const route = vi.fn();
  window.addEventListener('popstate',route);
  try {
    await run({host,root,move,route,index:() => index,count:() => entries.length});
  } finally {
    await act(async () => root.unmount());
    window.removeEventListener('popstate',route);
    go.mockRestore();
    push.mockRestore();
    history.replaceState(original.state,'',original.url);
    host.remove();
  }
}

it('dismisses the menu before the popup without dispatching route events or losing the parent draft', async () => {
  await withHistory(async ({root,host,move,route,index,count}) => {
    const closed:string[] = [];
    function Panel() {
      const [open,setOpen] = useState(true);
      return open ? <Popup onClose={() => {closed.push('popup'); setOpen(false);}}>
        <input defaultValue="draft"/>
        <AppMenu kind="select" items={[{id:'one'}]} onClose={() => closed.push('menu')}/>
      </Popup> : null;
    }
    await act(async () => root.render(<Panel/>));
    const input = host.querySelector('input')!;
    input.value = 'unsaved edit';
    await act(async () => host.querySelector<HTMLButtonElement>('.app-menu__trigger')!.click());
    expect(count()).toBe(4);
    expect(history.state.other).toBe('retained');
    await act(async () => move(-1));
    expect(closed).toEqual(['menu']);
    expect(document.querySelector('[role=menu]')).toBeNull();
    expect(host.querySelector('input')).toBe(input);
    expect(input.value).toBe('unsaved edit');
    expect(index()).toBe(2);
    await act(async () => move(-1));
    expect(closed).toEqual(['menu','popup']);
    expect(index()).toBe(1);
    expect(route).not.toHaveBeenCalled();
    expect(location.pathname).toBe('/game');
    move(-1);
    expect(route).toHaveBeenCalledOnce();
    expect(location.pathname).toBe('/entry');
  });
});

it('consumes only the popup boundary on X and clears stale overlay markers on Forward', async () => {
  await withHistory(async ({root,host,move,route,index}) => {
    const close = vi.fn(() => root.render(null));
    await act(async () => root.render(<Popup onClose={close}/>));
    await act(async () => host.querySelector<HTMLButtonElement>('.ui-popup__close')!.click());
    expect(index()).toBe(1);
    expect(history.state).toEqual({navigationId:2,other:'retained'});
    expect(route).not.toHaveBeenCalled();
    await act(async () => move(1));
    expect(isOverlayHistoryEntry()).toBe(false);
    expect(history.state).toEqual({navigationId:2,other:'retained'});
    expect(close).toHaveBeenCalledOnce();
    expect(route).not.toHaveBeenCalled();
    expect(host.querySelector('.ui-popup')).toBeNull();
  });
});

it('restores a required dialog after Back without pushing a new history entry', async () => {
  await withHistory(async ({root,move,route,index,count}) => {
    const cancel = vi.fn();
    await act(async () => root.render(<Dialog dialog={{title:'Saving',busy:true,onCancel:cancel}}/>));
    await act(async () => move(-1));
    expect(cancel).not.toHaveBeenCalled();
    expect(index()).toBe(2);
    expect(count()).toBe(3);
    expect(route).not.toHaveBeenCalled();
    expect(location.pathname).toBe('/game');
    expect(isOverlayHistoryEntry()).toBe(true);
  });
});

it('keeps a replacement open when an earlier dismissal is still traversing history', async () => {
  await withHistory(async ({root,move,index,route}) => {
    const close = vi.fn(() => root.render(null));
    await act(async () => root.render(<Popup model={{title:'First'}}/>));
    act(() => root.render(null));
    await Promise.resolve();
    act(() => root.render(<Popup model={{title:'Next'}} onClose={close}/>));
    await act(async () => {await Promise.resolve();});
    expect(index()).toBe(2);
    expect(close).not.toHaveBeenCalled();
    await act(async () => move(-1));
    expect(close).toHaveBeenCalledOnce();
    expect(index()).toBe(1);
    expect(route).not.toHaveBeenCalled();
  });
});

it('allows a new overlay on the same URL after a host route replaced the old temporary entry', async () => {
  await withHistory(async ({root,index,route}) => {
    await act(async () => root.render(<Popup/>));
    history.replaceState({navigationId:3},'',location.href);
    await act(async () => root.render(null));
    expect(history.state).toEqual({navigationId:3});
    expect(index()).toBe(2);
    await act(async () => root.render(<Popup/>));
    expect(isOverlayHistoryEntry()).toBe(true);
    expect(history.state.navigationId).toBe(3);
    expect(index()).toBe(3);
    expect(route).not.toHaveBeenCalled();
  });
});

it('respects per-field translation, badge tones and mobile actions in a full-height popup', () => {
  const host = document.createElement('div');
  const root = createRoot(host);
  const onAction = vi.fn();
  const badge = {id:'star',icon:'star',variant:'badge' as const,compactOnMobile:true,active:true,label:'Pin'};
  try {
    act(() => root.render(<UiProvider translate={key => key.toUpperCase()}>
      <Popup history={false} guideContext="details" onAction={onAction} model={{
        title:'Vienna',translateTitle:false,height:'full',showClose:false,headerLabel:'trip',headerLabelIcon:'train',
        headerTitleBadge:'draft',headerTitleBadgeTone:'warning',headerBadge:'limited',headerBadgeTone:'danger',
        subtitle:'Schedule',secondarySubtitle:'Westbahnhof',translateSecondarySubtitle:false,headerActions:[badge]
      }}/>
    </UiProvider>));
    expect(host.querySelector('.ui-popup--height-full header')?.getAttribute('data-guide-field')).toBe('overview');
    expect(host.querySelector('.ui-popup__label')?.textContent).toBe('trainTRIP');
    expect(host.querySelector('h2')?.textContent).toBe('Vienna');
    expect(host.querySelector('.ui-popup__badge--title[data-tone=warning]')?.textContent).toBe('DRAFT');
    expect(host.querySelector('.ui-popup__badge[data-tone=danger]')?.textContent).toBe('LIMITED');
    expect(Array.from(host.querySelectorAll('p'),node => node.textContent)).toEqual(['SCHEDULE','Westbahnhof']);
    const button = host.querySelector<HTMLButtonElement>('.ui-popup__action--badge.ui-popup__action--compact-mobile')!;
    expect(button.getAttribute('aria-label')).toBe('PIN');
    act(() => button.click());
    expect(onAction).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({action:badge}));
  } finally {act(() => root.unmount());}
});

it('stays open on Escape when close and backdrop dismissal are both hidden and allows dismissal again when unlocked', () => {
  const host = document.createElement('div');
  const root = createRoot(host);
  const close = vi.fn();
  const render = (locked:boolean) => act(() => root.render(<Popup history={false} model={{
    showClose:false,closeOnBackdrop:!locked,onClose:close
  }}>Pending</Popup>));
  try {
    render(true);
    expect(host.querySelector('header')).toBeNull();
    expect(host.querySelector('[role=dialog]')?.textContent).toBe('Pending');
    host.querySelector<HTMLButtonElement>('.ui-popup__backdrop')!.click();
    document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));
    expect(close).not.toHaveBeenCalled();
    render(false);
    document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));
    expect(close).toHaveBeenCalledOnce();
  } finally {act(() => root.unmount());}
});

it('displays a header for a single optional field even with the title and close button absent', () => {
  const host = document.createElement('div');
  const root = createRoot(host);
  try {
    for (const field of ['title','subtitle','secondarySubtitle','headerLabel','headerTitleBadge'] as const) {
      act(() => root.render(<Popup history={false} model={{showClose:false,[field]:'Info'}}/>));
      expect(host.querySelector('header')?.textContent).toBe('Info');
    }
    act(() => root.render(<Popup history={false} model={{showHeader:false,title:'Hidden'}}/>));
    expect(host.querySelector('header')).toBeNull();
    expect(host.querySelector('.ui-popup__close--floating')).not.toBeNull();
  } finally {act(() => root.unmount());}
});

it('routes an inline header menu selection through both listeners while retaining the owning popup', () => {
  const host = document.createElement('div');
  const root = createRoot(host);
  const handler = vi.fn(), observer = vi.fn();
  const control = {id:'filters',kind:'menu' as const,menuKind:'inline' as const,items:[{id:'show',label:'Show',context:'all'}]};
  try {
    act(() => root.render(<Popup history={false} onMenuSelect={observer}
      model={{showClose:false,headerControls:[control],onMenuSelect:handler}}/>));
    act(() => host.querySelector<HTMLButtonElement>('header [data-guide-item=show]')!.click());
    expect(handler).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      control,itemSelect:expect.objectContaining({id:'show',context:'all'})
    }));
    expect(observer).toHaveBeenCalledExactlyOnceWith(handler.mock.calls[0][0]);
    expect(host.querySelector('[role=dialog]')).not.toBeNull();
  } finally {act(() => root.unmount());}
});

it('stops nonmodal panel pointer events reaching the owner but leaves modal pointer handling to the owner', () => {
  const host = document.createElement('div');
  const root = createRoot(host);
  const pointer = vi.fn();
  const view = (backdrop:boolean) => <div onPointerDown={pointer}>
    <Popup history={false} model={{backdrop,title:'Owner'}}/>
  </div>;
  try {
    act(() => root.render(view(false)));
    document.querySelector('.ui-popup--nonmodal [role=dialog]')!.dispatchEvent(new Event('pointerdown',{bubbles:true}));
    expect(pointer).not.toHaveBeenCalled();
    act(() => root.render(view(true)));
    host.querySelector('[role=dialog]')!.dispatchEvent(new Event('pointerdown',{bubbles:true}));
    expect(pointer).toHaveBeenCalledOnce();
  } finally {act(() => root.unmount());}
});

it('consumes both stale Forward entries after jumping back through two popups at once', async () => {
  await withHistory(async ({root,host,move,route,index}) => {
    const dismissed:string[] = [];
    function Panels() {
      const [outer,setOuter] = useState(true);
      const [inner,setInner] = useState(true);
      return outer ? <Popup onClose={() => {dismissed.push('outer'); setOuter(false);}}>
        {inner && <Popup onClose={() => {dismissed.push('inner'); setInner(false);}}/>}
      </Popup> : null;
    }
    await act(async () => root.render(<Panels/>));
    expect(index()).toBe(3);
    await act(async () => move(-2));
    expect(dismissed).toEqual(['inner','outer']);
    for (const destination of [2,3]) {
      await act(async () => move(1));
      expect(index()).toBe(destination);
      expect(history.state).toEqual({navigationId:2,other:'retained'});
      expect(host.querySelector('.ui-popup')).toBeNull();
    }
    expect(route).not.toHaveBeenCalled();
  });
});

it('leaves navigation to a different route to the host when it skips past the popup entry', async () => {
  await withHistory(async ({root,move,route,index}) => {
    const close = vi.fn();
    await act(async () => root.render(<Popup onClose={close}/>));
    expect(index()).toBe(2);
    await act(async () => move(-2));
    expect(route).toHaveBeenCalledOnce();
    expect(close).not.toHaveBeenCalled();
    await act(async () => root.render(null));
    expect(location.pathname).toBe('/entry');
    expect(history.state).toEqual({navigationId:1});
    expect(index()).toBe(0);
  });
});

it('allows Back on a closable dialog even when Escape is disabled', async () => {
  await withHistory(async ({root, move, route, index}) => {
    const cancel = vi.fn(() => root.render(null));
    await act(async () => root.render(<Dialog dialog={{ title: 'Preview', showClose: true,
      allowEscapeClose: false, onCancel: cancel }}/>));
    act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); });
    expect(cancel).not.toHaveBeenCalled();
    await act(async () => move(-1));
    expect(cancel).toHaveBeenCalledOnce();
    expect(index()).toBe(1);
    expect(route).not.toHaveBeenCalled();
  });
});
