import { act, useState, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import Guide from './guide';
import { AppMenu } from './menu';
import { FloatingLauncher } from './actions';
import { Dialog, type TourDialogConfig, type TourDialogOptions } from './dialog';

let host: HTMLDivElement;
let root: Root;
const actions = {close:vi.fn(), empty:vi.fn(), stepChange:vi.fn(), visibleChange:vi.fn()};

beforeEach(() => {
  vi.clearAllMocks();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  vi.stubGlobal('requestAnimationFrame',undefined);
  vi.spyOn(HTMLElement.prototype,'getBoundingClientRect').mockImplementation(function (this:HTMLElement) {
    return new DOMRect(Number(this.dataset.x ?? 10),100,100,40);
  });
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function tour(ids:string[],options?:TourDialogOptions):TourDialogConfig {
  return {mode:'tour',actions,options,model:{
    open:true,loading:false,noGuide:false,loadError:false,contextKey:'test',content:null,stepIndex:0,
    fields:ids.map((id,order) => ({id,order,group:'menus',label:id,description:id})),
    labels:{heading:'Help',close:'Close',back:'Back',next:'Next',done:'Done',empty:'Empty',errorTitle:'Error',errorBody:'Failed'}
  }};
}

function Surface({children,dialog}: {children:ReactNode;dialog?:TourDialogConfig}) {
  return <>
    <div data-guide-surface="test">{children}</div>
    {dialog && <Guide dialog={dialog}/>}
  </>;
}

const title = () => host.querySelector('.explanation-guide-overlay__card h3')?.textContent;
async function click(selector:string) {
  await act(async () => { document.querySelector<HTMLElement>(selector)!.click(); });
}

it('opens the correct repeated menu, reveals nested items, and restores the original open branch', async () => {
  const change = vi.fn();
  const view = (show:boolean) => <Surface dialog={show ? tour(['actions:edit','actions:more-details','actions:remove']) : undefined}>
    <AppMenu id="actions" kind="select" items={[
      {id:'edit',label:'Edit'},
      {id:'more',label:'More',items:[{id:'more-details',label:'Details'}]}
    ]} onItemSelect={change}/>
    <AppMenu id="actions" kind="select" items={[{id:'remove',label:'Remove'}]} onItemSelect={change}/>
  </Surface>;
  await act(async () => root.render(view(false)));
  await click('.app-menu__trigger');
  await act(async () => root.render(view(true)));
  expect(title()).toBe('actions:edit');
  await click('.explanation-guide-overlay__next button');
  expect(document.querySelector('[data-guide-item="more-details"]')).not.toBeNull();
  expect(title()).toBe('actions:more-details');
  await click('.explanation-guide-overlay__next button');
  expect(document.querySelector('[data-guide-item="remove"]')).not.toBeNull();
  expect(title()).toBe('actions:remove');
  await act(async () => root.render(view(false)));
  expect(document.querySelector('[data-guide-item="remove"]')).toBeNull();
  expect(document.querySelector('[data-guide-item="edit"]')).not.toBeNull();
  expect(document.querySelector('[data-guide-item="more-details"]')).toBeNull();
  expect(change).not.toHaveBeenCalled();
});

it('previews detached menu items without modifying the selection or invoking a business action', async () => {
  const choose = vi.fn();
  const view = (show:boolean) => <Surface dialog={show ? tour(['status:trigger','status:private']) : undefined}>
    <AppMenu kind="select" guideField="status:trigger" model={{layout:'tabs',groups:[
      {id:'one',items:[{id:'public',active:true}]},{id:'two',items:[{id:'private'}]}
    ]}} onItemSelect={choose}/>
  </Surface>;
  await act(async () => root.render(view(true)));
  expect(document.querySelector('[data-guide-item="public"]')).not.toBeNull();
  await click('.explanation-guide-overlay__next button');
  expect(document.querySelector('[data-guide-item="private"]')).not.toBeNull();
  expect(host.querySelector('.explanation-guide-overlay__focus')).not.toBeNull();
  await act(async () => root.render(view(false)));
  expect(document.querySelector('[role=menu]')).toBeNull();
  expect(choose).not.toHaveBeenCalled();
});

it('retains the requested external step after document ordering and configured trailing fields', async () => {
  let requested:string|null = 'launcher';
  const selected = vi.fn(() => { requested = null; });
  const external = document.createElement('button');
  external.dataset.x = '205';
  host.before(external);
  try {
    const dialog = tour(['launcher','close','missing','content'],{
      trailingStepIds:['close','launcher'],requestedStepId:() => requested,onRequestedStepSelected:selected,
      resolveField:field => field.id === 'launcher' ? external : undefined
    });
    await act(async () => root.render(<Surface dialog={dialog}>
      <button data-guide-control="close"/><button data-guide-field="content"/>
    </Surface>));
    expect(title()).toBe('launcher');
    expect(selected).toHaveBeenCalledExactlyOnceWith('launcher');
    expect(actions.stepChange).toHaveBeenCalledWith(2);
    expect(host.querySelector<HTMLElement>('.explanation-guide-overlay__focus')?.style.left).toBe('200px');
    await click('.explanation-guide-overlay__previous button');
    expect(title()).toBe('close');
    await click('.explanation-guide-overlay__previous button');
    expect(title()).toBe('content');
  } finally { await act(async () => external.remove()); }
});

it('expands opted-in disclosures, highlights repeated targets, and restores the disclosure on close', async () => {
  function Disclosure() {
    const [open,setOpen] = useState(false);
    return <>
      <button data-guide-activate-on-step="true" aria-expanded={open} onClick={() => setOpen(!open)}/>
      {open && <div data-guide-repeat-scope="">
        <span data-guide-field="name"/><span data-guide-field="name" data-x={200}/>
      </div>}
    </>;
  }
  const view = (show:boolean) => <Surface dialog={show ? tour(['name']) : undefined}><Disclosure/></Surface>;
  await act(async () => root.render(view(true)));
  expect(host.querySelectorAll('.explanation-guide-overlay__focus')).toHaveLength(2);
  expect(actions.empty).not.toHaveBeenCalled();
  await act(async () => root.render(view(false)));
  expect(host.querySelector('[data-guide-field="name"]')).toBeNull();
});

it('keeps the tour through ignored clicks and a new popup, then dismisses it on a normal action', async () => {
  vi.useFakeTimers({toFake:['setTimeout','clearTimeout']});
  const dialog = tour(['open','child'],{ignoreClickSelector:'.rail'});
  function Page() {
    const [popup,setPopup] = useState(false);
    return <Surface dialog={dialog}>
      <button className="rail"/>
      <button data-guide-field="open" onClick={() => setPopup(true)}/>
      {popup && <section className="ui-popup"><button data-guide-field="child"/></section>}
    </Surface>;
  }
  await act(async () => root.render(<Page/>));
  await click('.rail');
  await act(async () => { vi.advanceTimersByTime(65); });
  expect(actions.close).not.toHaveBeenCalled();
  await click('[data-guide-field="open"]');
  await act(async () => { vi.advanceTimersByTime(65); });
  expect(title()).toBe('child');
  expect(actions.close).not.toHaveBeenCalled();
  await click('[data-guide-field="child"]');
  await act(async () => { vi.advanceTimersByTime(65); });
  expect(actions.close).toHaveBeenCalledOnce();
});

it('uses no-guide feedback when only closing is available', async () => {
  await act(async () => root.render(<Surface dialog={tour(['missing','close'])}><button data-guide-control="close"/></Surface>));
  expect(actions.empty).toHaveBeenCalledOnce();
  expect(title()).toBeUndefined();
});

it('coalesces launcher geometry work, finds space below a peer at the top edge and cancels pending frames', async () => {
  const pending = new Map<number,FrameRequestCallback>();
  let frame = 0;
  vi.stubGlobal('requestAnimationFrame',(fn:FrameRequestCallback) => { pending.set(++frame,fn); return frame; });
  vi.stubGlobal('cancelAnimationFrame',(id:number) => pending.delete(id));
  await act(async () => root.render(<>
    <FloatingLauncher trigger={{icon:'help',action:'custom'}}/>
    <FloatingLauncher trigger={{icon:'notifications',action:'custom'}}/>
  </>));
  const [first,second] = host.querySelectorAll<HTMLElement>('[data-ui="app-floating-launcher"] > [data-ui="app-menu"]');
  expect(first.querySelector('.app-menu__trigger--layout-icon')).not.toBeNull();
  const box = () => new DOMRect(12,10,40,40);
  const firstRect = vi.fn(box);
  first.getBoundingClientRect = firstRect;
  second.getBoundingClientRect = vi.fn(box);
  document.dispatchEvent(new Event('scroll'));
  window.dispatchEvent(new Event('resize'));
  document.dispatchEvent(new Event('transitionend'));
  expect(pending.size).toBe(2);
  await act(async () => {
    const jobs = Array.from(pending.values());
    pending.clear();
    jobs.forEach(fn => fn(0));
  });
  expect(firstRect).toHaveBeenCalledOnce();
  expect(first.style.transform).toBe('translate(0px, 48px)');
  expect(second.style.transform).toBe('translate(0px, 0px)');
  await act(async () => root.render(null));
  window.dispatchEvent(new Event('resize'));
  expect(pending.size).toBe(0);
});

it('renders sanitized explanation content after the loading state and closes from its popup', async () => {
  const view = (loading:boolean) => <Dialog dialog={{mode:'explanation',actions,model:{
    open:true,popup:{title:'Intro'},zIndex:24300,loading,loadingLabel:'Please wait',sections:[
      {id:'topic',title:'Account',blurb:'A guide',icon:'help',showIcon:true,layout:'span-2',
        html:'<strong>Details</strong><script>hidden</script>'}
    ]
  }}}/>;
  await act(async () => root.render(view(true)));
  await act(async () => {await vi.dynamicImportSettled();});
  expect(host.querySelector('.explanation-popup__loading-body')?.textContent).toContain('Please wait');
  await act(async () => root.render(view(false)));
  expect(host.querySelector('.explanation-popup__item--span-2 h3')?.textContent).toBe('Account');
  expect(host.querySelector('.explanation-popup__html strong')?.textContent).toBe('Details');
  expect(host.querySelector('script')).toBeNull();
  await click('.ui-popup__close');
  expect(actions.close).toHaveBeenCalledOnce();
});

it('navigates through the guide picker, displays custom step content and completes the tour', async () => {
  const dialog = tour(['one','two']);
  dialog.model.content = {title:'Tools',sections:[{
    id:'details',guideStepId:'two',title:'Second',contentHtml:'<em>More</em>'
  }]};
  await act(async () => root.render(<Surface dialog={dialog}>
    <button data-guide-field="one"/><button data-guide-field="two"/>
  </Surface>));
  await click('.explanation-guide-overlay__step-picker button');
  await click('[data-tour-picker] [data-guide-item="two"]');
  expect(title()).toBe('Second');
  expect(host.querySelector('.explanation-guide-overlay__body em')?.textContent).toBe('More');
  expect(actions.stepChange).toHaveBeenLastCalledWith(1);
  expect(actions.close).not.toHaveBeenCalled();
  await click('.explanation-guide-overlay__next button');
  expect(actions.close).toHaveBeenCalledOnce();
});

it('waits for the target to settle before exposing it, coalesces scrolls and cancels work when closed', async () => {
  const pending = new Map<number,FrameRequestCallback>();
  let frame = 0;
  vi.stubGlobal('requestAnimationFrame',(fn:FrameRequestCallback) => { pending.set(++frame,fn); return frame; });
  vi.stubGlobal('cancelAnimationFrame',(id:number) => pending.delete(id));
  async function paint() {
    await act(async () => {
      const jobs = Array.from(pending.values());
      pending.clear();
      jobs.forEach(fn => fn(0));
    });
  }
  const dialog = tour(['one','two']);
  const view = () => <Surface dialog={dialog}><button data-guide-field="one"/><button data-guide-field="two"/></Surface>;
  await act(async () => root.render(view()));
  const target = host.querySelector<HTMLElement>('[data-guide-field="one"]')!;
  const focus = () => host.querySelector<HTMLElement>('.explanation-guide-overlay__focus');
  expect(focus()).toBeNull();
  target.dataset.x = '42';
  await paint();
  expect(focus()).toBeNull();
  await paint();
  expect(focus()?.style.left).toBe('37px');
  document.dispatchEvent(new Event('scroll'));
  document.dispatchEvent(new Event('scroll'));
  expect(pending.size).toBe(1);
  dialog.model.stepIndex = 1;
  await act(async () => root.render(view()));
  expect(title()).toBe('two');
  expect(pending.size).toBe(1);
  await act(async () => root.render(null));
  expect(pending.size).toBe(0);
  expect(actions.visibleChange).toHaveBeenLastCalledWith(false);
});

it('shows load errors independently of the tour surface and dismisses from the native shade', async () => {
  const dialog = tour([]);
  dialog.model.loadError = true;
  await act(async () => root.render(<Guide dialog={dialog}/>));
  expect(title()).toBe('Error');
  expect(host.querySelector('.explanation-guide-overlay__card p')?.textContent).toBe('Failed');
  await click('button.explanation-guide-overlay__shade');
  expect(actions.close).toHaveBeenCalledOnce();
});

it('targets the highest visible popup even when it precedes the lower popup in the DOM', async () => {
  await act(async () => root.render(<Surface dialog={tour(['back','front','hidden'])}>
    <section className="ui-popup" hidden style={{zIndex:300}}><button data-guide-field="hidden"/></section>
    <section className="ui-popup" style={{zIndex:200}}><button data-guide-field="front"/></section>
    <section className="ui-popup" style={{zIndex:100}}><button data-guide-field="back"/></section>
  </Surface>));
  expect(title()).toBe('front');
});

it('keeps the configured order for fields within a single guide group', async () => {
  await act(async () => root.render(<Surface dialog={tour(['first','second'])}>
    <div data-guide-order-group=""><button data-guide-field="second"/><button data-guide-field="first"/></div>
  </Surface>));
  expect(title()).toBe('first');
  await click('.explanation-guide-overlay__next button');
  expect(title()).toBe('second');
});

function NativeMenu({initial = false}: {initial?:boolean}) {
  const [open,setOpen] = useState(initial);
  return <>
    <button data-guide-field="tools" aria-haspopup="menu" aria-expanded={open}
      aria-controls="native-tools" onClick={() => setOpen(!open)}/>
    {open && <div id="native-tools" role="menu"><button data-guide-item="edit"/></div>}
  </>;
}

it.each([false,true])('restores a native menu trigger after preview (initially open=%s)', async initial => {
  const view = (show:boolean) => <Surface dialog={show ? tour(['tools:edit']) : undefined}><NativeMenu initial={initial}/></Surface>;
  await act(async () => root.render(view(true)));
  expect(title()).toBe('tools:edit');
  expect(host.querySelector('#native-tools')).not.toBeNull();
  await act(async () => root.render(view(false)));
  expect(!!host.querySelector('#native-tools')).toBe(initial);
});

it('activates a step once and remeasures its focus when the viewport changes', async () => {
  const activate = vi.fn();
  await act(async () => root.render(<Surface dialog={tour(['tab'])}>
    <button data-guide-field="tab" data-guide-activate-on-step="true" onClick={activate}/>
  </Surface>));
  expect(activate).toHaveBeenCalledOnce();
  const focus = () => host.querySelector<HTMLElement>('.explanation-guide-overlay__focus')!.style.left;
  expect(focus()).toBe('5px');
  host.querySelector<HTMLElement>('[data-guide-field=tab]')!.dataset.x = '160';
  await act(async () => { window.dispatchEvent(new Event('resize')); });
  expect(focus()).toBe('155px');
  expect(activate).toHaveBeenCalledOnce();
});

it('restores a previewed native menu before advancing to the next control', async () => {
  await act(async () => root.render(<Surface dialog={tour(['tools:edit','done'])}>
    <NativeMenu/><button data-guide-field="done"/>
  </Surface>));
  expect(title()).toBe('tools:edit');
  expect(host.querySelector('#native-tools')).not.toBeNull();
  await click('.explanation-guide-overlay__next button');
  expect(title()).toBe('done');
  expect(host.querySelector('#native-tools')).toBeNull();
  expect(actions.close).not.toHaveBeenCalled();
});

it('stays dormant while closed and reports missing surfaces separately from the no-guide message', async () => {
  const dialog = tour(['missing']);
  dialog.model.open = false;
  await act(async () => root.render(<Guide dialog={dialog}/>));
  expect(host.childElementCount).toBe(0);
  expect(actions.empty).not.toHaveBeenCalled();
  dialog.model.open = true;
  await act(async () => root.render(<Guide dialog={dialog}/>));
  expect(actions.empty).toHaveBeenCalledOnce();
  expect(actions.visibleChange).not.toHaveBeenCalled();
  dialog.model.noGuide = true;
  await act(async () => root.render(<Guide dialog={dialog}/>));
  expect(title()).toBe('Help');
  expect(host.querySelector('.explanation-guide-overlay__card--message p')?.textContent).toBe('Empty');
  expect(host.querySelector('.explanation-guide-overlay__controls')).toBeNull();
  await click('.explanation-guide-overlay__close');
  expect(actions.close).toHaveBeenCalledOnce();
});

it('limits discovery to the requested surface and excludes hidden custom fields and the guide’s own controls', async () => {
  const dialog = tour(['wrong','hidden','skip','own','missing','end','start'],{
    resolveSurface:(key,visible) => Array.from(host.querySelectorAll<HTMLElement>('[data-page]'))
      .find(node => node.dataset.page === key && visible(node)) ?? null,
    resolveField:(field,surface) => {
      if (field.id === 'skip') return null;
      if (field.id === 'hidden') return surface.querySelector<HTMLElement>('[hidden]');
      return undefined;
    }
  });
  const view = (show:boolean) => <>
    <section className="ui-popup"><button data-guide-field="wrong"/></section>
    <div data-page="test" hidden><button data-guide-field="missing"/></div>
    <div data-page="test">
      <button data-guide-field="skip"/><button hidden/>
      <div data-tour-picker=""><button data-guide-field="own"/></div>
      {show && <><button data-guide-field="start"/><button data-guide-field="end"/></>}
    </div>
    <Guide dialog={dialog}/>
  </>;
  await act(async () => root.render(view(true)));
  expect(title()).toBe('start');
  expect(host.querySelector('.explanation-guide-overlay__progress')?.textContent).toBe('1 / 2');
  await click('.explanation-guide-overlay__next button');
  expect(title()).toBe('end');
  await act(async () => root.render(view(false)));
  expect(title()).toBeUndefined();
  expect(actions.empty).toHaveBeenCalled();
  expect(actions.visibleChange).toHaveBeenLastCalledWith(false);
});

it('uses an available host surface when the requested context has not yet been assigned', async () => {
  await act(async () => root.render(<>
    <div data-guide-surface=""><button data-control-id="first"/></div>
    <Guide dialog={tour(['first'])}/>
  </>));
  expect(title()).toBe('first');
  expect(actions.visibleChange).toHaveBeenLastCalledWith(true);
});

it('orders items by the trigger’s declared guide ids and resolves a native panel without aria-controls', async () => {
  const dialog = tour(['tools-remove','tools-edit']);
  const view = (hidden:boolean) => <Surface dialog={dialog}>
    <div data-guide-control="tools" data-guide-menu-items={'tools-edit\ntools-remove'}>
      <button aria-haspopup="menu" aria-expanded="true"/>
      <section role="menu" className="app-menu__panel" hidden={hidden}>
        <button data-guide-item="tools-remove" data-x="280"/>
        <button data-guide-item="tools-edit" data-x="150"/>
      </section>
    </div>
  </Surface>;
  await act(async () => root.render(view(true)));
  expect(host.querySelector('.explanation-guide-overlay__focus')).toBeNull();
  await act(async () => root.render(view(false)));
  expect(title()).toBe('tools-edit');
  expect(host.querySelector<HTMLElement>('.explanation-guide-overlay__focus')?.style.left).toBe('145px');
  await click('.explanation-guide-overlay__next button');
  expect(title()).toBe('tools-remove');
  expect(host.querySelector<HTMLElement>('.explanation-guide-overlay__focus')?.style.left).toBe('275px');
});

it('previews the owning toolbar branch without editing the data, even when it disappears while selected', async () => {
  const choose = vi.fn();
  const dialog = tour(['tools','tools:copy']);
  const view = (show:boolean) => <Surface dialog={dialog}>
    {show && <AppMenu items={[{id:'tools',label:'Tools',model:{groups:[
      {id:'empty'},{id:'sharing',items:[{id:'copy',label:'Copy'}]}
    ]}}]} onItemSelect={choose}/>}
  </Surface>;
  await act(async () => root.render(view(true)));
  expect(title()).toBe('tools');
  expect(document.querySelector('[data-guide-item=copy]')).not.toBeNull();
  await click('.explanation-guide-overlay__next button');
  expect(title()).toBe('tools:copy');
  expect(document.querySelector('[role=menu]')?.getAttribute('aria-label')).toBe('Tools');
  await act(async () => root.render(view(false)));
  expect(actions.empty).toHaveBeenCalled();
  expect(document.querySelector('[role=menu]')).toBeNull();
  expect(choose).not.toHaveBeenCalled();
});

it('keeps the original native item order without a declared list and ignores detached panels on close', async () => {
  await act(async () => root.render(<Surface dialog={tour(['tools:delete','tools:edit'])}>
    <div data-guide-control="tools">
      <button aria-haspopup="menu" aria-expanded="true" aria-controls="external"/>
      <div id="external" role="menu"><button data-guide-item="edit"/><button data-guide-item="delete"/></div>
    </div>
  </Surface>));
  expect(title()).toBe('tools:delete');
  await click('.explanation-guide-overlay__next button');
  expect(title()).toBe('tools:edit');
  await act(async () => root.render(null));
  expect(actions.close).not.toHaveBeenCalled();
});

it.each([[360,540,true],[1080,780,false]] as const)('waits for clipping to clear and measures a zero-height card at %s by %s', async (width,height,compact) => {
  vi.stubGlobal('innerWidth',width);
  vi.stubGlobal('innerHeight',height);
  vi.mocked(HTMLElement.prototype.getBoundingClientRect).mockImplementation(function(this:HTMLElement) {
    return new DOMRect(Number(this.dataset.x ?? 10),100,100,this.classList.contains('explanation-guide-overlay__card') ? 0 : 40);
  });
  let resize!: () => void;
  const observe = vi.fn(), disconnect = vi.fn();
  vi.stubGlobal('ResizeObserver',class {
    constructor(callback:() => void) {resize=callback;}
    observe=observe;
    disconnect=disconnect;
  });
  await act(async () => root.render(<Surface dialog={tour(['target'])}><button data-guide-field="target" data-x="-250"/></Surface>));
  const target = host.querySelector<HTMLElement>('[data-guide-field=target]')!;
  expect(observe).toHaveBeenCalledWith(target);
  expect(host.querySelector('.explanation-guide-overlay__focus')).toBeNull();
  target.dataset.x='45';
  await act(async () => resize());
  const card = host.querySelector<HTMLElement>('.explanation-guide-overlay__card')!;
  expect(card.classList.contains('explanation-guide-overlay__card--compact')).toBe(compact);
  expect(card.style.visibility).toBe('visible');
  expect(host.querySelector<HTMLElement>('.explanation-guide-overlay__focus')?.style.left).toBe('40px');
  await act(async () => {
    window.dispatchEvent(new Event('resize'));
    root.render(null);
  });
  expect(disconnect).toHaveBeenCalled();
  expect(actions.visibleChange).toHaveBeenLastCalledWith(false);
});

it('discards queued work after a resize is followed immediately by closing the guide', async () => {
  const resolveSurface = vi.fn(() => host.querySelector<HTMLElement>('[data-guide-surface]'));
  const dialog = tour(['target'],{resolveSurface});
  await act(async () => root.render(<Surface dialog={dialog}><button data-guide-field="target"/></Surface>));
  expect(title()).toBe('target');
  resolveSurface.mockClear();
  act(() => {
    window.dispatchEvent(new Event('resize'));
    root.render(null);
  });
  await act(async () => {});
  expect(resolveSurface).not.toHaveBeenCalled();
  expect(actions.empty).not.toHaveBeenCalled();
  expect(actions.visibleChange).toHaveBeenLastCalledWith(false);
});

it('does not remeasure a detached external field during a scroll before rediscovering the surface', async () => {
  const external = document.createElement('button');
  host.before(external);
  const dialog = tour(['external'],{resolveField:() => external.isConnected ? external : null});
  try {
    await act(async () => root.render(<Surface dialog={dialog}><span/></Surface>));
    expect(title()).toBe('external');
    const measure = vi.fn(() => new DOMRect(10,100,100,40));
    external.getBoundingClientRect = measure;
    await act(async () => {
      external.remove();
      document.dispatchEvent(new Event('scroll'));
    });
    expect(measure).not.toHaveBeenCalled();
    expect(actions.empty).toHaveBeenCalled();
  } finally {external.remove();}
});

it.each([[9,'two',1],[Number.NaN,'one',0]] as const)(
  'restores an invalid saved step %s to a visible guide field', async (stepIndex,expected,index) => {
    const dialog = tour(['one','two','missing']);
    dialog.model.stepIndex = stepIndex;
    await act(async () => root.render(<Surface dialog={dialog}>
      <button data-guide-field="one"/><button data-guide-field="two"/>
    </Surface>));
    expect(title()).toBe(expected);
    expect(actions.stepChange).toHaveBeenLastCalledWith(index);
  }
);
