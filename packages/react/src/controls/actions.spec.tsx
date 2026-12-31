import { act, createElement, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { Accordion, CopyLink, FloatingLauncher } from './actions';
import { AppMenu, AppMenuOutlet, Rate } from './menu';
import { OverlayScope } from './overlay';
import { Indicator, DeploymentBrand, Prompt, UiProvider } from './ui';
import { DateInput } from './date';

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
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function click(selector: string) {
  act(() => document.querySelector<HTMLElement>(selector)!.click());
}

it('keeps zero controlled and renders a busy prompt without interactive actions', () => {
  const action = vi.fn();
  act(() => root.render(<UiProvider branding={{homeLabel:'Home', logoUrl:'a.png', productName:'✨Home', revision:1, logoCharacterIndex:0}}>
    <DeploymentBrand/>
    <Indicator state="loading" position={0}/>
    <Indicator kind="load-ring" state="loading"/>
    <Prompt model={{busy:true, action:{label:'Save', busyLabel:'Busy'}}} onAction={action}/>
  </UiProvider>));
  expect(host.querySelector('.deployment-brand')!.textContent).toBe('Home');
  expect(host.querySelector('.app-indicator__bar-loading')!.classList.contains('is-timed')).toBe(false);
  expect(host.querySelector('circle.is-timed')!.getAttribute('pathLength')).toBe('100');
  click('[aria-label="Busy"]');
  expect(action).not.toHaveBeenCalled();
});

it('keeps selection independent of accordion expansion and routes menus through the nearest outlet', () => {
  const toggle = vi.fn(), selected = vi.fn(), action = vi.fn();
  act(() => root.render(<AppMenuOutlet onItemSelect={action}><Accordion
    model={{items:[{id:'one', title:'Title', selectable:true, badges:[{label:0}],
      actionMenu:{items:[{id:'edit', label:'Edit', context:42}]}}]}}
    onItemSelectionToggle={selected} onItemToggle={toggle}/></AppMenuOutlet>));
  click('.ui-accordion__select');
  click('.app-menu__trigger');
  click('[data-guide-item="edit"]');
  expect(selected).toHaveBeenCalledWith(expect.objectContaining({selected:true}));
  expect(toggle).not.toHaveBeenCalled();
  expect(action).toHaveBeenCalledWith(expect.objectContaining({context:42, id:'edit'}));
  expect(host.querySelector('.ui-accordion__badge')!.textContent).toBe('0');
});

it('enforces menu limits and emits the changed selection using value keys', () => {
  const change = vi.fn();
  const items = ['one','two','three'].map(id => ({id, label:id, kind:'checkbox' as const, value:{id}}));
  act(() => root.render(<AppMenu kind="select" items={items} model={{valueKey:'id', maxSelected:2}}
    controlValue={[{id:'one'}, {id:'two'}]} onChange={change}/>));
  click('.app-menu__trigger');
  click('[data-guide-item="three"]');
  expect(change).not.toHaveBeenCalled();
  click('[data-guide-item="one"]');
  expect(change).toHaveBeenCalledWith([{id:'two'}]);
  expect(document.querySelector('[role=menu]')).toBeNull();
});

it.each([false, true])('counts an empty scalar only for an explicit empty option (%s)', includeBlank => {
  const change = vi.fn();
  const view = (value: unknown) => <AppMenu layout="list" model={{maxSelected:2}} controlValue={value}
    onChange={change} items={[
      { id:'all', kind:'toggle', label:'General', value:includeBlank ? '' : 'general' },
      { id:'work', kind:'checkbox', label:'Work' },
      { id:'home', kind:'checkbox', label:'Home' }
    ]}/>;
  act(() => root.render(view('')));
  click('[data-guide-item="work"]');
  expect(change).toHaveBeenCalledExactlyOnceWith(includeBlank ? ['', 'work'] : ['work']);
  act(() => root.render(view(change.mock.calls[0][0])));
  expect(host.querySelector<HTMLButtonElement>('[data-guide-item="home"]')!.disabled).toBe(includeBlank);
  click(includeBlank ? '[data-guide-item="all"]' : '[data-guide-item="home"]');
  expect(change).toHaveBeenLastCalledWith(includeBlank ? ['work'] : ['work', 'home']);
});

it('ignores a stale clipboard resolution after the displayed value changes', async () => {
  let complete!: () => void;
  vi.stubGlobal('navigator', {clipboard:{writeText: () => new Promise<void>(resolve => { complete = resolve; })}});
  act(() => root.render(<CopyLink value="first"/>));
  click('button');
  act(() => root.render(<CopyLink value="second"/>));
  await act(async () => complete());
  expect(host.textContent).toContain('content_copy');
});

it('preserves criterion scores on rating confirmation', () => {
  const commit = vi.fn();
  const snapshot = {version:1 as const, profileType:'music', criteria:{a:4,b:6}, average:5};
  act(() => root.render(<Rate config={{criteriaDefinition:{profileType:'music',
    criteria:[{id:'a',label:'A'},{id:'b',label:'B'}]},ratingSnapshot:snapshot}} onScoreSelect={commit}/>));
  click('.rate__commit');
  expect(commit).toHaveBeenCalledWith({score:5, ratingSnapshot:snapshot}, expect.any(Event));
});

it('updates compact date bounds before committing a complete range', () => {
  const change = vi.fn();
  act(() => root.render(<DateInput model={{mode:'range', range:{layout:'compact'}, valueFormat:'iso-date'}} onChange={change}/>));
  const [start, end] = host.querySelectorAll('input');
  setInput(start, '2026-07-14');
  expect(end.min).toBe('2026-07-14');
  expect(change).not.toHaveBeenCalled();
  setInput(end, '2026-07-15');
  expect(change).toHaveBeenCalledWith({startAt:'2026-07-14', endAt:'2026-07-15', precision:'date'});
});

it('switches inline root branches directly and returns keyboard focus to the correct opener', () => {
  act(() => root.render(<AppMenu items={[
    {id:'a',label:'A',items:[{id:'one',label:'One'}]},
    {id:'b',label:'B',items:[{id:'two',label:'Two'},{id:'blocked',disabled:true},{id:'three',label:'Three'}]}
  ]}/>));
  click('[data-guide-item="a"]');
  click('[data-guide-item="b"]');
  expect(document.querySelector('[data-guide-item="one"]')).toBeNull();
  expect(document.activeElement?.getAttribute('data-guide-item')).toBe('two');
  act(() => document.activeElement?.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true})));
  expect(document.activeElement?.getAttribute('data-guide-item')).toBe('three');
  act(() => document.activeElement?.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})));
  expect(document.activeElement?.getAttribute('data-guide-item')).toBe('b');
  expect(document.querySelector('[role=menu]')).toBeNull();
});

it('maps rating scale endpoints to the configured palette and accessible value', () => {
  const states = [{background:'red', text:'white'},{background:'green',text:'black'}];
  act(() => root.render(<Rate config={{scale:[0,1],value:1,valueLabel:'Yes',stateColors:states}}/>));
  expect(host.querySelector<HTMLElement>('.rate--states')!.style.getPropertyValue('--rate-slider-accent')).toBe('green');
  expect(host.querySelector('input')?.getAttribute('aria-valuetext')).toBe('Yes');
});

it('uses a disabled-aware native toggle and connects the expanded content without enclosing secondary buttons', () => {
  const change = vi.fn();
  const view = (open:boolean, disabled:boolean) => <Accordion model={{
    items:[{id:'one',title:'Title',icon:'help',subtitle:'Subtitle',open,disabled,selectable:true}]
  }} onItemToggle={change} renderItem={item => item.title}/>;
  act(() => root.render(view(false,true)));
  const toggle = host.querySelector<HTMLButtonElement>('button.ui-accordion__toggle')!;
  expect(toggle.querySelector('button')).toBeNull();
  expect(toggle.hasAttribute('aria-controls')).toBe(false);
  click('.ui-accordion__toggle');
  expect(change).not.toHaveBeenCalled();
  act(() => root.render(view(false,false)));
  click('.ui-accordion__toggle');
  expect(change).toHaveBeenCalledWith(expect.objectContaining({id:'one',open:true}));
  act(() => root.render(view(true,false)));
  expect(document.getElementById(toggle.getAttribute('aria-controls')!)?.textContent).toBe('Title');
  expect(toggle.getAttribute('aria-expanded')).toBe('true');
});

it('shows clipboard success, announces a rejected retry and disables empty copies', async () => {
  const writeText = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('Unavailable'));
  vi.stubGlobal('navigator',{clipboard:{writeText}});
  act(() => root.render(<CopyLink value="contact"/>));
  const copy = host.querySelector('button')!;
  await act(async () => copy.click());
  expect(writeText).toHaveBeenCalledWith('contact');
  expect(copy.textContent).toContain('done');
  await act(async () => copy.click());
  expect(host.querySelector('[role=alert]')).not.toBeNull();
  expect(copy.textContent).toContain('content_copy');
  act(() => root.render(<CopyLink value=""/>));
  expect(copy.disabled).toBe(true);
  expect(host.querySelector('[role=alert]')).toBeNull();
});

function pointer(target:EventTarget,type:string,point:number,pointerId=1) {
  const event = new MouseEvent(type,{bubbles:true,clientX:point,clientY:point,button:0});
  Object.assign(event,{pointerId,isPrimary:true,pointerType:'touch'});
  act(() => { target.dispatchEvent(event); });
}

it('dismisses the launcher when a held pointer drops onto the target and suppresses only the synthetic click', () => {
  vi.useFakeTimers({toFake:['setTimeout','clearTimeout']});
  vi.stubGlobal('requestAnimationFrame',undefined);
  const position = vi.fn(), dismissed = vi.fn(), selected = vi.fn();
  act(() => root.render(<FloatingLauncher trigger={{id:'help',icon:'help',action:'custom'}}
    onPositionChange={position} onDismissed={dismissed} onItemSelect={selected}/>));
  const button = host.querySelector('button')!;
  button.getBoundingClientRect = () => new DOMRect(10,10,40,40);
  pointer(button,'pointerdown',30);
  pointer(window,'pointermove',60);
  act(() => {vi.advanceTimersByTime(355);});
  expect(host.querySelector('.floating-launcher-dismiss-target')).toBeNull();
  pointer(button,'pointerdown',30);
  act(() => {vi.advanceTimersByTime(355);});
  const target = host.querySelector<HTMLElement>('.floating-launcher-dismiss-target')!;
  target.getBoundingClientRect = () => new DOMRect(80,80,40,40);
  pointer(window,'pointermove',100,2);
  pointer(window,'pointerup',100,2);
  expect(position).not.toHaveBeenCalled();
  pointer(window,'pointermove',100);
  expect(position).toHaveBeenCalledWith({x:70,y:70});
  expect(target.classList.contains('is-over')).toBe(true);
  pointer(window,'pointerup',100);
  expect(position).toHaveBeenLastCalledWith({x:0,y:0});
  expect(dismissed).toHaveBeenCalledOnce();
  expect(host.contains(target)).toBe(false);
  act(() => {button.dispatchEvent(new MouseEvent('click',{bubbles:true,detail:1}));});
  expect(selected).not.toHaveBeenCalled();
  click('.app-menu__trigger');
  expect(selected).toHaveBeenCalledWith(expect.objectContaining({id:'help'}));
});

it('supports keyboard entry from the trigger and the menu panel, then dismisses on outside input', () => {
  const close = vi.fn();
  act(() => root.render(<AppMenu kind="select" title="Options" trigger={{imageUrl:'avatar.png',imageAlt:'Ada'}}
    items={[{id:'blocked',disabled:true},{id:'a',label:'A'},{id:'b',label:'B'}]} onClose={close}/>));
  act(() => {host.querySelector('img')!.dispatchEvent(new Event('error'));});
  expect(host.querySelector('[data-app-menu-image-fallback]')?.textContent).toBe('A');
  function key(node:HTMLElement,key:string) {
    act(() => {node.dispatchEvent(new KeyboardEvent('keydown',{bubbles:true,key}));});
  }
  key(host.querySelector('button')!,'ArrowDown');
  const panel = document.querySelector<HTMLElement>('[role=menu]')!;
  expect(panel.tabIndex).toBe(0);
  expect(panel.getAttribute('aria-label')).toBe('Options');
  expect(document.activeElement?.getAttribute('data-guide-item')).toBe('a');
  panel.focus();
  key(panel,'ArrowUp');
  expect(document.activeElement?.getAttribute('data-guide-item')).toBe('b');
  key(panel,'Home');
  expect(document.activeElement?.getAttribute('data-guide-item')).toBe('a');
  key(panel,'End');
  expect(document.activeElement?.getAttribute('data-guide-item')).toBe('b');
  pointer(document.body,'pointerdown',30);
  expect(close).toHaveBeenCalledOnce();
  expect(panel.isConnected).toBe(false);
});

function setInput(field:HTMLInputElement,value:string) {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(field,value);
    field.dispatchEvent(new Event('input',{bubbles:true}));
  });
}

it('filters tabbed menus by description, handles empty results and removes just the requested option', () => {
  const selected = vi.fn();
  const visit = vi.spyOn(window,'open').mockReturnValue(null);
  act(() => root.render(<AppMenu kind="select" filterable model={{layout:'tabs',groups:[
    {id:'one',label:'First',items:[{id:'a',label:'Alpha',description:'Orchard'}]},
    {id:'two',label:'Second',items:[{id:'b',label:'Beta',removable:true,href:'/beta'}]}
  ]}} controlValue={['a','b']} onItemSelect={selected}/>));
  click('.app-menu__trigger');
  const search = document.querySelector<HTMLInputElement>('input[type=search]')!;
  setInput(search,'none');
  expect(document.querySelector('.app-menu__tabs-empty')).not.toBeNull();
  setInput(search,'ORCHARD');
  expect(document.querySelector('[data-guide-item="a"]')).not.toBeNull();
  expect(document.querySelector('[role=tablist]')).toBeNull();
  setInput(search,'');
  act(() => document.querySelectorAll<HTMLButtonElement>('[role=tab]')[1].click());
  click('.app-menu__item-remove');
  expect(selected).toHaveBeenCalledWith(expect.objectContaining({id:'b',action:'remove',controlValue:['a']}));
  expect(visit).not.toHaveBeenCalled();
  click('[data-guide-item="b"]');
  expect(visit).toHaveBeenCalledWith('/beta','_blank','noopener,noreferrer');
});

it('reopens the selected nested branch, supports back navigation and dispatches its header action', () => {
  const selected = vi.fn();
  act(() => root.render(<AppMenu kind="select" items={[
    {id:'branch',label:'Details',items:[{id:'child',label:'Child'}],headerActions:[{id:'edit',label:'Edit'}]}
  ]} controlValue="child" onItemSelect={selected}/>));
  click('.app-menu__trigger');
  expect(document.querySelector('[data-guide-item="child"]')).not.toBeNull();
  click('.app-menu__branch-back');
  click('[data-guide-item="branch"]');
  click('[data-guide-item="edit"]');
  expect(selected).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({id:'edit'}));
});

it('distributes a menu score, allows editing a criterion and dispatches the resulting average', () => {
  const selected = vi.fn();
  act(() => root.render(<AppMenu kind="inline" layout="list" onItemSelect={selected} items={[
    {id:'rate',kind:'rate',rateConfig:{value:5,criteriaDefinition:{profileType:'music',
      criteria:[{id:'a',label:'A'},{id:'b',label:'B'}]}}}
  ]}/>));
  click('.rate__details');
  const main = host.querySelector('input')!;
  const [a,b] = document.querySelectorAll<HTMLInputElement>('.ui-popup__panel .rate__criteria input');
  expect(document.querySelector('[data-guide-field="rating-details"]')?.getAttribute('aria-expanded')).toBe('true');
  setInput(main,'6');
  expect([a.value,b.value]).toEqual(['6','6']);
  setInput(b,'8');
  expect(main.value).toBe('7');
  click('.rate__commit');
  expect(document.querySelector('.rate__criteria')).toBeNull();
  expect(selected).toHaveBeenCalledWith(expect.objectContaining({id:'rate',value:7,
    ratingSnapshot:{version:1,profileType:'music',criteria:{a:6,b:8},average:7}}));
});

it('highlights every matching label segment and retains counts for checked choices outside the filter', () => {
  const menu = <AppMenu kind="select" filterable model={{layout:'tabs',groups:[
    {id:'fruit',items:[{id:'a',label:'Banana',kind:'checkbox',checked:true},{id:'b',label:'Apple',kind:'radio',checked:true}]},
    {id:'other',items:[{id:'c',label:'Beans'}]}
  ]}}/>;
  act(() => root.render(menu));
  click('.app-menu__trigger');
  const search = document.querySelector<HTMLInputElement>('input[type=search]')!;
  setInput(search,'AN');
  expect(document.querySelector('.app-menu__counter--tabs-tab')?.textContent).toBe('2');
  expect([...document.querySelectorAll('[data-guide-item="a"] strong')].map(node => node.textContent)).toEqual(['an','an']);
  expect(document.querySelector('[data-guide-item="b"]')).toBeNull();
  setInput(search,'apple');
  expect(document.querySelector('[role=tablist]')).toBeNull();
  expect(document.querySelector('[role=menuitemradio] strong')?.textContent).toBe('Apple');
  setInput(search,'');
  expect(document.querySelector('strong')).toBeNull();
});

it('pulses live menu and trigger counters in sync and extends the timeout on a second update', () => {
  vi.useFakeTimers({toFake:['setTimeout','clearTimeout']});
  let value = 0;
  const counter = {value:() => value,max:9};
  const render = () => act(() => root.render(<AppMenu kind="select" trigger={{label:'Inbox',counter}}
    items={[{id:'unread',label:'Unread',counter,counterPalette:'violet'}]}/>));
  const pulses = () => document.querySelectorAll('.app-menu__counter--pulse');
  render();
  click('.app-menu__trigger');
  expect(pulses()).toHaveLength(0);
  for (value of [11,12]) {
    render();
    expect(pulses()).toHaveLength(2);
    expect(document.querySelector('.app-menu__counter--palette.app-menu__palette--violet')?.textContent).toBe('9+');
    act(() => {vi.advanceTimersByTime(900);});
  }
  expect(pulses()).toHaveLength(2);
  act(() => {vi.advanceTimersByTime(700);});
  expect(pulses()).toHaveLength(0);
});

it('keeps a mobile icon branch compact, uses its accessible name as the sheet title and closes independently', () => {
  vi.stubGlobal('innerWidth',360);
  const selected = vi.fn();
  act(() => root.render(<AppMenu panelMode="sheet" onItemSelect={selected} items={[{
    id:'basket',icon:'shopping_basket',ariaLabel:'Selected members',items:[{id:'one',label:'One'}]
  }]}/>));
  click('[data-guide-item="basket"]');
  expect(host.querySelector('.app-menu__button-row-item--labelled')).toBeNull();
  expect(document.querySelector('.app-menu__title')?.textContent).toBe('Selected members');
  click('.app-menu__heading .popup-close');
  expect(document.querySelector('[role=menu]')).toBeNull();
  expect(selected).not.toHaveBeenCalled();
});

it('translates selection limits and fills action rows only when explicitly configured', () => {
  const view = (fill:boolean) => <UiProvider translate={key => key === 'menu.selection.maximum' ? '(max. {count} db)' : key}>
    <AppMenu kind="select" title="Téma" model={{maxSelected:3}} items={[{id:'a',kind:'toggle'}]}/>
    <AppMenu model={{actionSizing:fill ? 'fill':'content'}} items={[{id:'join',layout:'action',label:'Join'}]}/>
  </UiProvider>;
  act(() => root.render(view(false)));
  click('.app-menu__trigger');
  expect(document.querySelector('.app-menu__title')?.textContent).toBe('Téma (max. 3 db)');
  expect(host.querySelector('.app-menu-host--content-actions [data-guide-item="join"]')).not.toBeNull();
  act(() => root.render(view(true)));
  expect(host.querySelector('.app-menu-host--content-actions [data-guide-item="join"]')).toBeNull();
});

it('refreshes trigger palette, guide IDs and disabled state without replacing the button', () => {
  const view = (updated:boolean) => <AppMenu kind="select" trigger={updated ?
    {label:'Second',palette:'blue',disabled:true} : {label:'First',palette:'violet'}}
    items={[{id:updated ? 'two' : 'one'}]}/>;
  act(() => root.render(view(false)));
  const trigger = host.querySelector('button')!;
  expect(trigger.classList.contains('app-menu__palette--violet')).toBe(true);
  expect(trigger.dataset.guideItems).toBe('one');
  act(() => root.render(view(true)));
  expect(host.querySelector('button')).toBe(trigger);
  expect(trigger.classList.contains('app-menu__palette--blue')).toBe(true);
  expect(trigger.classList.contains('app-menu__palette--violet')).toBe(false);
  expect(trigger.dataset.guideItems).toBe('two');
  expect(trigger.disabled).toBe(true);
  click('.app-menu__trigger');
  expect(document.querySelector('[role=menu]')).toBeNull();
});

it('restores a grouped inline branch and sends only the leaf action', () => {
  const selected = vi.fn();
  act(() => root.render(<AppMenu onItemSelect={selected} model={{groups:[{id:'tools',items:[
    {id:'files',label:'Files',model:{groups:[{id:'files-group',items:[{id:'open',label:'Open'}]}]}}
  ]}]}}/>));
  click('[data-guide-item=files]');
  expect(selected).not.toHaveBeenCalled();
  expect(host.querySelector('button')?.getAttribute('aria-expanded')).toBe('true');
  click('[data-guide-item=open]');
  expect(selected).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({id:'open'}));
  expect(document.querySelector('[role=menu]')).toBeNull();
});

it.each(['button','link','removable'])('preserves the label, description and selection of a %s menu item', kind => {
  const select = vi.fn(), open = vi.spyOn(window,'open').mockReturnValue(null);
  const item = {id:'one',label:'One',icon:'check',description:'Description',counter:2,
    href:kind === 'link' ? '#target' : undefined, removable:kind === 'removable'};
  act(() => root.render(<AppMenu kind="select" items={[item]} onItemSelect={select}/>));
  click('.app-menu__trigger');
  const control = document.querySelector<HTMLElement>('.app-menu__item')!;
  expect(control.tagName).toBe(kind === 'link' ? 'A' : 'BUTTON');
  expect(control.querySelector('.app-menu__item-label')?.textContent).toBe('One');
  expect(control.querySelector('.app-menu__item-description')?.textContent).toBe('Description');
  expect(control.querySelector('.app-menu__counter')?.textContent).toBe('2');
  expect(control.classList.contains('app-menu__item--row-primary')).toBe(kind === 'removable');
  if (kind === 'link') {
    expect(control.getAttribute('href')).toBe('#target');
    expect(control.getAttribute('rel')).toBe('noopener noreferrer');
    control.addEventListener('click',event => event.preventDefault());
  }
  act(() => control.click());
  expect(open).not.toHaveBeenCalled();
  expect(select).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({item,action:'select'}));
});

it('updates on/off labels and pressed state via the controlled value in both directions', () => {
  const change = vi.fn();
  const view = (value:string[],disabled = false) => <AppMenu controlValue={value} onChange={change} disabled={disabled}
    items={[{id:'enabled',kind:'toggle',toggleStyle:'on-off',ariaLabel:'Availability'}]}/>;
  act(() => root.render(view([])));
  const button = host.querySelector('button')!;
  expect(button.getAttribute('aria-label')).toBe('Availability');
  expect(button.getAttribute('aria-pressed')).toBe('false');
  expect(button.textContent).toContain('toggle_off');
  click('[data-guide-item=enabled]');
  expect(change).toHaveBeenLastCalledWith(['enabled']);
  act(() => root.render(view(['enabled'])));
  expect(button.getAttribute('aria-pressed')).toBe('true');
  expect(button.textContent).toContain('toggle_on');
  click('[data-guide-item=enabled]');
  expect(change).toHaveBeenLastCalledWith([]);
  act(() => root.render(view([],true)));
  expect(button.disabled).toBe(true);
  click('[data-guide-item=enabled]');
  expect(change).toHaveBeenCalledTimes(2);
});

it('retains explicit toggle labels and icons without mutating caller state', () => {
  const selected = vi.fn();
  const item = {id:'available',kind:'toggle' as const,toggleStyle:'on-off' as const,checked:false,label:'Ready',icon:'done'};
  act(() => root.render(<AppMenu items={[item]} onItemSelect={selected}/>));
  click('[data-guide-item=available]');
  expect(item.checked).toBe(false);
  expect(selected).toHaveBeenCalledOnce();
  act(() => root.render(<AppMenu items={[{...item,checked:true}]} disabled onItemSelect={selected}/>));
  const button = host.querySelector('button')!;
  expect(button.getAttribute('aria-pressed')).toBe('true');
  expect(button.textContent).toContain('Ready');
  expect(button.textContent).toContain('done');
  click('[data-guide-item=available]');
  expect(selected).toHaveBeenCalledOnce();
});

it.each([true,false])('renders a labelled toggle with switch indicator enabled = %s', visible => {
  act(() => root.render(<AppMenu items={[{kind:'toggle',id:'active',label:'Filter',checked:true,
    showToggleIndicator:visible || undefined}]}/>));
  const button = host.querySelector('button')!;
  expect(button.getAttribute('aria-pressed')).toBe('true');
  expect(button.textContent).toContain('Filter');
  expect(!!button.querySelector('.app-menu__button-row-toggle.app-menu__tabs-toggle--active')).toBe(visible);
});

it('replaces a failed image without enabling a disabled action or losing its progress', () => {
  const view = (imageUrl:string) => <AppMenu items={[{id:'avatar',layout:'image',imageUrl,imageFallback:'U',
    disabled:true,progress:{state:'loading',shape:'circle'}}]}/>;
  act(() => root.render(view('/broken.webp')));
  act(() => {host.querySelector('img')!.dispatchEvent(new Event('error'));});
  expect(host.querySelector('[data-app-menu-image-fallback]')?.textContent).toBe('U');
  act(() => root.render(view('/replaced.webp')));
  expect(host.querySelector('img')?.getAttribute('src')).toBe('/replaced.webp');
  expect(host.querySelector('[data-app-menu-image-fallback]')).toBeNull();
  expect(host.querySelector('button')?.disabled).toBe(true);
  expect(host.querySelector('.app-menu__button-row-ring')).not.toBeNull();
});

it.each(['short','move','cancel','drag'])('distinguishes a %s pointer sequence on a draggable menu trigger', kind => {
  vi.useFakeTimers({toFake:['setTimeout','clearTimeout']});
  const select = vi.fn(), phase = vi.fn(), move = vi.fn();
  const view = (draggable:boolean) => <AppMenu kind="fab" trigger={{id:'help',icon:'help',action:'custom'}}
    onItemSelect={select} onDragPositionChange={move} onDragStateChange={phase}
    dragPosition={draggable ? {x:0,y:0} : undefined}/>;
  act(() => root.render(view(true)));
  const button = host.querySelector('button')!;
  button.getBoundingClientRect = () => new DOMRect(100,100,40,40);
  const context = () => button.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}));
  expect(context()).toBe(false);
  pointer(button,'pointerdown',120);
  if (kind === 'move') pointer(window,'pointermove',127);
  act(() => {vi.advanceTimersByTime(kind === 'short' ? 349 : 350);});
  if (kind === 'drag') pointer(window,'pointermove',140);
  pointer(window,kind === 'cancel' ? 'pointercancel' : 'pointerup',kind === 'drag' ? 140 : 120);
  act(() => {button.dispatchEvent(new MouseEvent('click',{bubbles:true,detail:1}));});
  expect(select).toHaveBeenCalledTimes(kind === 'short' ? 1 : 0);
  expect(phase.mock.calls.map(([event]) => event.phase)).toEqual(kind === 'cancel' ? ['start','cancel']
    : kind === 'drag' ? ['start','move','end'] : []);
  if (kind === 'drag') {
    expect(move).toHaveBeenCalledExactlyOnceWith({x:20,y:20});
    expect(phase.mock.calls[1][0]).toMatchObject({centerX:140,centerY:140,moved:true});
  } else expect(move).not.toHaveBeenCalled();
  act(() => root.render(view(false)));
  expect(context()).toBe(true);
});

function mobileLauncher(content:ReactNode, onPositionChange = vi.fn()) {
  vi.stubGlobal('innerWidth',390);
  vi.stubGlobal('innerHeight',800);
  let frame: FrameRequestCallback;
  vi.stubGlobal('requestAnimationFrame',(fn:FrameRequestCallback) => { frame = fn; return 1; });
  vi.stubGlobal('cancelAnimationFrame',vi.fn());
  act(() => root.render(<>
    {content}
    <div className="floating-launcher-rail">
      <FloatingLauncher trigger={{icon:'help',action:'custom'}} onPositionChange={onPositionChange}/>
    </div>
  </>));
  const menu = host.querySelector<HTMLElement>('[data-ui="app-menu"]')!;
  const rail = host.querySelector<HTMLElement>('.floating-launcher-rail')!;
  rail.getBoundingClientRect = () => new DOMRect(320,0,60,800);
  menu.getBoundingClientRect = () => new DOMRect(328,720,40,40);
  return {menu, rail, measure:() => act(() => frame(0))};
}

it('anchors the launcher above the active home card using its offset inside the deck', () => {
  const {menu,measure} = mobileLauncher(<div className="home-smart-list">
    <article className="smart-list__fullscreen-card--active"/>
  </div>);
  const card = host.querySelector('article')!;
  card.parentElement!.getBoundingClientRect = () => new DOMRect(0,100,390,700);
  Object.defineProperties(card,{offsetTop:{value:40},offsetHeight:{value:500}});
  measure();
  expect(menu.style.transform).toBe('translate(0px, -216px)');
});

it('does not follow a home card behind an open popup', () => {
  const {menu,measure} = mobileLauncher(<>
    <div className="home-smart-list"><article className="smart-list__fullscreen-card--active"/></div>
    <div className="ui-popup"/>
  </>);
  measure();
  expect(menu.style.transform).toBe('translate(0px, 0px)');
});

it.each([[false,-156],[true,-196]] as const)('keeps clear of the rating controls with fullscreen=%s', (fullscreen,offset) => {
  const {menu,measure} = mobileLauncher(<div className={fullscreen ? 'activities-popup-rates-fullscreen' : ''}>
    {createElement('app-activities-popup', null, <section className="smart-list__surface--retained-fullscreen"/>)}
  </div>);
  const section = host.querySelector('section')!;
  section.getBoundingClientRect = () => new DOMRect(0,0,390,700);
  measure();
  expect(menu.style.transform).toBe('translate(0px, ' + offset + 'px)');
});

it('does not lift the launcher while the explanation guide is open', () => {
  const {menu,measure} = mobileLauncher(<>
    <div className="explanation-guide-overlay"/>
    <button className="form-flow__save"/>
  </>);
  host.querySelector('button')!.getBoundingClientRect = () => new DOMRect(328,720,40,40);
  measure();
  expect(menu.style.transform).toBe('translate(0px, 0px)');
});

it('keeps the launcher above both overlapping mobile action bars', () => {
  const {menu,measure} = mobileLauncher(<>
    <div className="form-flow__save"/>
    <div className="document-viewer-actions"/>
  </>);
  host.querySelector('.form-flow__save')!.getBoundingClientRect = () => new DOMRect(310,720,70,40);
  host.querySelector('.document-viewer-actions')!.getBoundingClientRect = () => new DOMRect(310,670,70,40);
  measure();
  expect(menu.style.transform).toBe('translate(0px, -98px)');
});

it('ignores inactive preview actions and controls on the opposite side of the screen', () => {
  const {menu,measure} = mobileLauncher(<>
    <article className="smart-list__fullscreen-card"><div className="rate__commit"/></article>
    <div className="form-flow__save"/>
  </>);
  host.querySelector('.rate__commit')!.getBoundingClientRect = () => new DOMRect(310,720,70,40);
  host.querySelector('.form-flow__save')!.getBoundingClientRect = () => new DOMRect(0,720,70,40);
  measure();
  expect(menu.style.transform).toBe('translate(0px, 0px)');
});

it.each([true,false])('checks the actual front surface before clearing a profile action (covered=%s)', covered => {
  const {menu,measure} = mobileLauncher(<article className="smart-list__fullscreen-card smart-list__fullscreen-card--active">
    <button className="shared-card-profile-view-btn"/>
  </article>);
  const card = host.querySelector('article')!;
  const action = card.querySelector('button')!;
  card.getBoundingClientRect = () => new DOMRect(0,10,390,640);
  action.getBoundingClientRect = () => new DOMRect(310,600,70,40);
  const hits = vi.fn(() => [menu, covered ? host : action]);
  const original = Object.getOwnPropertyDescriptor(document,'elementsFromPoint');
  try {
    Object.defineProperty(document,'elementsFromPoint',{configurable:true,value:hits});
    measure();
    expect(hits).toHaveBeenCalledWith(195,330);
    expect(menu.style.transform).toBe(covered ? 'translate(0px, 0px)' : 'translate(0px, -168px)');
  } finally {
    if (original) Object.defineProperty(document,'elementsFromPoint',original);
    else Reflect.deleteProperty(document,'elementsFromPoint');
  }
});

it('persists the actual drop position after dragging a launcher clear of an obstruction', () => {
  vi.useFakeTimers({toFake:['setTimeout','clearTimeout']});
  const position = vi.fn();
  const {menu,measure} = mobileLauncher(<div className="rate__commit"/>,position);
  host.querySelector('.rate__commit')!.getBoundingClientRect = () => new DOMRect(310,720,70,40);
  measure();
  const button = menu.querySelector('button')!;
  button.getBoundingClientRect = () => new DOMRect(328,672,40,40);
  pointer(button,'pointerdown',300);
  act(() => {vi.advanceTimersByTime(355);});
  pointer(window,'pointermove',200);
  pointer(window,'pointerup',200);
  expect(position).toHaveBeenLastCalledWith({x:-100,y:-148});
  expect(host.querySelector('.floating-launcher-dismiss-target')).toBeNull();
});

it('offers a close action for a mobile sheet with a persistent untitled option', () => {
  vi.stubGlobal('innerWidth',360);
  const selected = vi.fn();
  act(() => root.render(<AppMenu kind="select" panelMode="sheet" onItemSelect={selected}
    items={[{id:'filter',label:'Filter',closeOnSelect:false}]}/>));
  click('.app-menu__trigger');
  click('[data-guide-item="filter"]');
  expect(selected).toHaveBeenCalledOnce();
  click('.app-menu__heading .popup-close');
  expect(document.querySelector('[role=menu]')).toBeNull();
  expect(selected).toHaveBeenCalledOnce();
});

it('dispatches the section header action with its own context', () => {
  const selected = vi.fn();
  act(() => root.render(<AppMenu layout="list" onItemSelect={selected} items={[{
    id:'group',kind:'section',label:'People',headerActions:[{id:'add',label:'Add',context:42}]
  }]}/>));
  click('.app-menu__section-label [data-guide-item=add]');
  expect(selected).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({id:'add',context:42}));
});

it('honours the visible avatar limit and keeps a fallback for a failed stack image', () => {
  act(() => root.render(<AppMenu items={[{id:'team',label:'Members',imageStackMaxVisible:2,
    imageStack:['a','b','c'].map(id => ({id,imageUrl:'/' + id + '.png',imageAlt:id,imageFallback:id.toUpperCase()}))
  }]}/>));
  const images = host.querySelectorAll('img');
  expect(Array.from(images, image => image.alt)).toEqual(['a','b']);
  act(() => { images[1].dispatchEvent(new Event('error')); });
  expect(host.querySelector('[data-app-menu-image-fallback]')?.textContent).toBe('B');
  expect(images[0].isConnected).toBe(true);
});

it('translates live segment labels and keeps their order and icons', () => {
  act(() => root.render(<UiProvider translate={key => key.toUpperCase()}>
    <AppMenu items={[{id:'plan',segments:[
      {id:'start',label:() => 'first',icon:'today'}, {id:'end',label:'last'}
    ]}]}/>
  </UiProvider>));
  const labels = host.querySelectorAll('.app-menu__segment');
  expect(Array.from(labels, node => node.textContent)).toEqual(['todayFIRST','LAST']);
});

it('uses a translated empty accordion label until the caller supplies empty content', () => {
  act(() => root.render(<UiProvider translate={key => key === 'accordion.empty.description' ? 'No entries' : key}>
    <Accordion/>
  </UiProvider>));
  expect(host.querySelector('.ui-accordion__empty strong')?.textContent).toBe('No entries');
  act(() => root.render(<Accordion model={{items:[],emptyTitle:'No messages',emptyDescription:'Try later'}}/>));
  expect(host.querySelector('.ui-accordion__empty')?.textContent).toBe('No messagesTry later');
  expect(host.querySelector('button')).toBeNull();
});

it('preserves the portrait, alternate text and trailing action of a large menu row', () => {
  const choose = vi.fn();
  act(() => root.render(<AppMenu onItemSelect={choose} items={[{id:'profile',layout:'big',label:'Profile',
    imageUrl:'/portrait.png',imageShape:'circle',imageAlt:'Portrait',trailingIcon:'open_in_new'}]}/>));
  expect(host.querySelector('.app-menu__item-image--circle img')?.getAttribute('alt')).toBe('Portrait');
  expect(host.querySelector('.app-menu__button-row-trailing')?.textContent).toBe('open_in_new');
  click('[data-guide-item=profile]');
  expect(choose).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({id:'profile'}));
});

it('tracks dock visibility across open, closing, permanent and disabled states', () => {
  for (const state of ['hidden','open','closing','permanent'] as const) {
    act(() => root.render(<Rate config={{dock:{enabled:true,state}}}/>));
    const dock = host.querySelector('[data-rate-dock="true"]')!;
    expect(dock.classList.contains('rate-host--dockable')).toBe(true);
    expect(dock.getAttribute('aria-hidden')).toBe(['closing','hidden'].includes(state) ? 'true' : null);
    expect(dock.classList.contains('rate-host--dock-' + state)).toBe(state !== 'hidden');
  }
  act(() => root.render(<Rate config={{dock:{enabled:false,state:'closing'}}}/>));
  expect(host.querySelector('[data-rate-dock]')).toBeNull();
  expect(host.querySelector('.rate-host')!.hasAttribute('aria-hidden')).toBe(false);
});

it.each([{}, {blinkOnSelect:false}, {animation:'none' as const}])('honors rating feedback settings %o', config => {
  vi.useFakeTimers();
  const parent = vi.fn(), commit = vi.fn();
  act(() => root.render(<div onClick={parent}><Rate config={config} onScoreSelect={commit}/></div>));
  click('.rate__slider');
  expect(commit).not.toHaveBeenCalled();
  click('.rate__commit');
  act(() => vi.advanceTimersByTime(35));
  expect(commit).toHaveBeenCalledOnce();
  expect(parent).not.toHaveBeenCalled();
  expect(!!host.querySelector('.rate--blink')).toBe(!Object.keys(config).length);
  act(() => vi.advanceTimersByTime(420));
  expect(host.querySelector('.rate--blink')).toBeNull();
});

it('bounds imported rating criteria and closes the previous subject’s dialog', () => {
  const criteriaDefinition={profileType:'music',criteria:[{id:'a',label:'A'},{id:'b',label:'B'}]};
  const config={subjectKey:'one',criteriaDefinition,scale:[1,5], value:3,
    ratingSnapshot:{version:1 as const,profileType:'music',average:3,criteria:{a:0,b:99}}};
  act(() => root.render(<Rate config={config}/>));
  click('.rate__details');
  const scores = Array.from(document.querySelectorAll<HTMLInputElement>('.rate__criteria input'), input => input.value);
  expect(scores).toEqual(['1','5']);
  act(() => { window.dispatchEvent(new Event('resize')); });
  expect(document.querySelector('.rate__criteria')).toBeNull();
  expect(host.querySelector('.rate__details')?.getAttribute('aria-expanded')).toBe('false');
  click('.rate__details');
  expect(document.querySelector('.rate__criteria')).not.toBeNull();
  act(() => root.render(<Rate config={{...config, subjectKey:'two', ratingSnapshot:undefined}}/>));
  expect(document.querySelector('.rate__criteria')).toBeNull();
  expect(host.querySelector('input')!.value).toBe('3');
});

it('positions a menu within the popup width and uses the screen height outside a nested scroller', () => {
  act(() => root.render(<div className="ui-popup__panel"><div style={{overflow:'auto'}}>
    <AppMenu kind="select" items={[{id:'one'}]}/>
  </div></div>));
  const popup = host.firstElementChild!;
  popup.getBoundingClientRect = () => new DOMRect(140,80,320,160);
  popup.firstElementChild!.getBoundingClientRect = () => new DOMRect(200,150,240,70);
  const trigger = host.querySelector('button')!;
  trigger.getBoundingClientRect = () => new DOMRect(412,192,34,24);
  click('.app-menu__trigger');
  const panel = document.querySelector<HTMLElement>('[role=menu]')!;
  expect(panel.style.maxWidth).toBe('304px');
  expect(panel.style.left).toBe('250px');
  expect(panel.style.top).toBe('222px');
  popup.getBoundingClientRect = () => new DOMRect(150,80,160,160);
  trigger.getBoundingClientRect = () => new DOMRect(151,192,34,24);
  act(() => window.dispatchEvent(new Event('resize')));
  expect(panel.style.maxWidth).toBe('144px');
  expect(panel.style.left).toBe('158px');
});

it('positions a field menu above its trigger, remeasures the visible panel and releases the observer when closed', () => {
  vi.stubGlobal('innerWidth',1050);
  vi.stubGlobal('innerHeight',700);
  let measure!: () => void;
  const observe = vi.fn(), disconnect = vi.fn();
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: () => void) { measure = callback; }
    observe = observe;
    disconnect = disconnect;
  });
  act(() => root.render(<AppMenu kind="select" trigger={{layout:'field'}} panelAlign="end" items={[{id:'one'}]}/>));
  const trigger = host.querySelector('button')!;
  trigger.getBoundingClientRect = () => new DOMRect(700,650,220,40);
  click('.app-menu__trigger');
  const panel = document.querySelector<HTMLElement>('[role=menu]')!;
  expect(observe).toHaveBeenCalledWith(panel);
  expect(panel.classList.contains('app-menu__panel--open-up')).toBe(true);
  expect(panel.style.width).toBe('220px');
  Object.defineProperties(panel,{offsetWidth:{value:240},offsetHeight:{value:100}});
  act(() => measure());
  expect(panel.style.left).toBe('680px');
  expect(panel.style.top).toBe('544px');
  trigger.getBoundingClientRect = () => new DOMRect(1,20,200,40);
  act(() => {document.dispatchEvent(new Event('scroll'));});
  expect(panel.classList.contains('app-menu__panel--open-up')).toBe(false);
  expect(panel.style.left).toBe('8px');
  expect(panel.style.top).toBe('66px');
  pointer(panel,'pointerdown',30);
  pointer(trigger,'pointerdown',40);
  expect(panel.isConnected).toBe(true);
  pointer(document.body,'pointerdown',400);
  expect(disconnect).toHaveBeenCalledOnce();
  expect(panel.isConnected).toBe(false);
});

it('closes a child menu when the containing overlay becomes inactive and does not reopen it on return', () => {
  const close = vi.fn();
  const render = (active:boolean) => act(() => root.render(<OverlayScope.Provider value={{path:'root/',active}}>
    <AppMenu kind="fab" openUp onClose={close} items={[{id:'edit'}]}/>
  </OverlayScope.Provider>));
  render(true);
  click('.app-menu__trigger');
  expect(document.querySelector('.app-menu__panel--fab.app-menu__panel--open-up')).not.toBeNull();
  render(false);
  render(true);
  expect(document.querySelector('[role=menu]')).toBeNull();
  expect(close).toHaveBeenCalledOnce();
  expect(host.querySelector('button')?.getAttribute('aria-expanded')).toBe('false');
});

it('allows exactly one checkbox value in a grid, with active selection and a plain separator', () => {
  const changed = vi.fn();
  act(() => root.render(<AppMenu layout="grid" model={{maxSelected:1}} controlValue="old" onChange={changed} items={[
    {id:'old',label:'Old',kind:'checkbox',layout:'pill',icon:'A',iconKind:'text',span:1},
    {id:'divider',kind:'divider'},
    {id:'new',label:'New',description:'Replaces old',detail:'2026',span:() => 2.5,kind:'checkbox'}
  ]}/>));
  const grid = host.querySelector('.app-menu__tile-grid')!;
  expect(grid.querySelector('[role=separator]')).not.toBeNull();
  expect(grid.querySelector('.app-menu__tile-item--layout-pill .app-menu__tile-icon--text')?.textContent).toBe('A');
  expect(grid.querySelector('[aria-checked=true]')?.getAttribute('data-guide-item')).toBe('old');
  const next = grid.querySelector<HTMLButtonElement>('[data-guide-item=new]')!;
  expect(next.style.gridColumn).toBe('span 2');
  expect(next.querySelector('.app-menu__tile-detail')?.textContent).toBe('2026');
  click('[data-guide-item=new]');
  expect(changed).toHaveBeenCalledExactlyOnceWith(['new']);
});

it('renders a selected value in the trigger and independently labels list badges, counters and details', () => {
  act(() => root.render(<AppMenu kind="select" controlValue="chat" model={{summary:{counter:'none'},groups:[
    {id:'empty'}, {id:'pages',items:[
      {id:'chat',label:'Chat',headerBadge:9,description:'Unread',detail:'Today',counter:2},
      {id:'history',label:'History',detail:'Yesterday',imageUrl:'/older.png'}
    ]}
  ]}}/>));
  expect(host.querySelector('.app-menu__trigger-label')?.textContent).toBe('Chat');
  click('.app-menu__trigger');
  const chat = document.querySelector('[data-guide-item=chat]')!;
  expect(chat.querySelector('.app-menu__counter--header-badge')?.textContent).toBe('9');
  expect(chat.querySelector('.app-menu__counter--default')?.textContent).toBe('2');
  expect(chat.querySelector('.app-menu__item-detail--badge')?.textContent).toBe('Today');
  const history = document.querySelector('[data-guide-item=history]')!;
  expect(history.querySelector('.app-menu__item-detail')?.textContent).toBe('Yesterday');
  expect(history.querySelector('img')?.alt).toBe('History');
  expect(document.querySelectorAll('.app-menu__group')).toHaveLength(1);
});

it('shows a nested selection count, toggles the root branch and recovers when its options are replaced', () => {
  const onOpenChange = vi.fn();
  const tree = (loaded:boolean) => <AppMenu onOpenChange={onOpenChange} model={{groups:[{id:'loading'}, {id:'views',items:loaded ? [
    {id:'tags',label:'Tags',layout:'big',model:{summary:{counter:'count'},groups:[{id:'values',items:[
      {id:'art',label:'Art',checked:true},{id:'music',label:'Music',checked:true}
    ]}]}}
  ] : [{id:'updated',label:'Latest'}]}]}}/>;
  act(() => root.render(tree(true)));
  expect(host.querySelector('.app-menu__button-row-detail')?.textContent).toBe('Art');
  expect(host.querySelector('.app-menu__counter--value-corner')?.textContent).toBe('2');
  expect(host.querySelector('.app-menu__button-row-caret')?.textContent).toBe('chevron_right');
  click('[data-guide-item=tags]');
  click('[data-guide-item=tags]');
  expect(document.querySelector('[role=menu]')).toBeNull();
  click('[data-guide-item=tags]');
  click('.app-menu__branch-back');
  expect(onOpenChange.mock.calls).toEqual([[true],[false],[true],[false]]);
  click('[data-guide-item=tags]');
  act(() => root.render(tree(false)));
  expect(document.querySelector('[data-guide-item=art]')).toBeNull();
  expect(host.querySelector('[data-guide-item=updated]')).not.toBeNull();
});

it('ignores a button that became disabled before dispatch and updates live progress only for busy items', () => {
  let locked = false;
  const selected = vi.fn();
  act(() => root.render(<AppMenu onItemSelect={selected} items={[
    {id:'send',kind:'select-trigger',active:true,label:'Send',icon:'send',disabled:() => locked,
      progress:{state:'loading',tone:'accent',durationMs:() => 1200},counter:5},
    {id:'retry',icon:'refresh',progress:{state:'loading'}},
    {id:'rest',progress:{state:'inactive'}},
    {id:'update',kind:'toggle',togglePalette:'violet',showToggleIndicator:true,progress:{state:'idle'}}
  ]}/>));
  const send = host.querySelector('.app-menu__button-row-item--selected-value')!;
  const indicator = send.querySelector<HTMLElement>('.app-indicator-host--shape-button.app-indicator-host--tone-accent')!;
  expect(indicator.style.getPropertyValue('--app-indicator-duration')).toBe('1200ms');
  expect(send.querySelector('.app-menu__counter--trigger')?.textContent).toBe('5');
  expect(host.querySelector('[data-guide-item=retry] .app-indicator-host--shape-circle')).not.toBeNull();
  expect(host.querySelectorAll('.app-menu__button-row-ring')).toHaveLength(2);
  expect(host.querySelector('.app-menu__tabs-toggle.app-menu__palette--violet')).not.toBeNull();
  locked = true;
  click('[data-guide-item=send]');
  expect(selected).not.toHaveBeenCalled();
});

it('limits anonymous image stacks to four and leaves missing alternative text empty on failure', () => {
  act(() => root.render(<AppMenu items={[{id:'group',segments:[{id:'friends',icon:'people'}],
    imageStack:['a','b','c','d','e'].map(id => ({id,imageUrl:'/' + id + '.png'}))}]}/>));
  const images = host.querySelectorAll('img');
  expect(images).toHaveLength(4);
  expect(images[0].alt).toBe('');
  act(() => {images[0].dispatchEvent(new Event('error'));});
  expect(host.querySelector('[data-app-menu-image-fallback]')?.textContent).toBe('');
  expect(host.querySelector('.app-menu__segment')?.textContent).toBe('people');
});

it.each(['account',undefined])('uses the parent id or default for a custom portrait trigger (%s)', id => {
  const select = vi.fn();
  act(() => root.render(<AppMenu id={id} kind="select" onItemSelect={select} trigger={{
    action:'custom',label:'Ada',imageUrl:'/ada.webp',imageShape:'circle',collapsible:true,rotateIcon:false
  }}/>));
  const trigger = host.querySelector('.app-menu__trigger--static-icon.app-menu__trigger--collapsible')!;
  expect(trigger.querySelector('.app-menu__trigger-image--circle img')?.getAttribute('alt')).toBe('Ada');
  act(() => { trigger.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true})); });
  expect(document.querySelector('[role=menu]')).toBeNull();
  click('.app-menu__trigger');
  expect(select).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({id:id ?? 'trigger'}));
});

it('ignores other pointers and treats small jitter as a stationary long press', () => {
  vi.useFakeTimers({toFake:['setTimeout','clearTimeout']});
  const phase = vi.fn();
  act(() => root.render(<AppMenu kind="fab" dragPosition={{x:8,y:4}} onDragStateChange={phase}/>));
  const trigger = host.querySelector('button')!;
  for (const [button,isPrimary] of [[0,false],[2,true]] as const) {
    const event = Object.assign(new MouseEvent('pointerdown',{button,bubbles:true}),{isPrimary});
    act(() => {trigger.dispatchEvent(event);vi.advanceTimersByTime(355);});
  }
  expect(phase).not.toHaveBeenCalled();
  pointer(trigger,'pointerdown',20);
  pointer(window,'pointermove',22);
  act(() => vi.advanceTimersByTime(355));
  pointer(window,'pointermove',20);
  pointer(window,'pointerup',20);
  expect(phase.mock.calls.map(([event]) => [event.phase,event.moved])).toEqual([['start',false],['move',false],['end',false]]);
});

it('supports fixed-score feedback and cancels pending timer feedback on a subject change without animation frames', () => {
  vi.useFakeTimers({toFake:['setTimeout','clearTimeout']});
  vi.stubGlobal('requestAnimationFrame',undefined);
  const commit = vi.fn();
  const view = (subjectKey:string) => <Rate config={{subjectKey,scale:[3],dock:{enabled:true}}} onScoreSelect={commit}/>;
  act(() => root.render(view('one')));
  expect(host.querySelector('[data-rate-dock]')?.getAttribute('aria-hidden')).toBe('true');
  expect(host.querySelector<HTMLElement>('.rate__track-fill')?.style.width).toBe('0%');
  click('.rate__commit');
  act(() => vi.advanceTimersByTime(1));
  expect(host.querySelector('.rate--blink')).not.toBeNull();
  expect(commit).toHaveBeenCalledWith(expect.objectContaining({score:3}),expect.any(Event));
  click('.rate__commit');
  act(() => root.render(view('two')));
  act(() => vi.advanceTimersByTime(20));
  expect(host.querySelector('.rate--blink')).toBeNull();
});

it('toggles a criteria editor anchored to the rate menu without committing or closing the menu', () => {
  const changed = vi.fn();
  act(() => root.render(<AppMenu layout="list" onChange={changed} items={[{id:'score',kind:'rate',
    rateConfig:{criteriaDefinition:{profileType:'music',criteria:[{id:'a',label:'A'}]}}
  }]}/>));
  const menu = host.querySelector<HTMLElement>('[role=menu]')!;
  menu.getBoundingClientRect = () => new DOMRect(42,600,310,40);
  click('.rate__details');
  expect(document.querySelector<HTMLElement>('.ui-popup__panel')?.style.width).toBe('310px');
  click('.rate__details');
  expect(document.querySelector('.rate__criteria')).toBeNull();
  expect(changed).not.toHaveBeenCalled();
});

it('offers a clear-selection action on selected accordion rows independently of expansion', () => {
  const toggled = vi.fn(), selected = vi.fn();
  const item = {id:'office',title:'Office',selectable:true,selected:true,open:true};
  act(() => root.render(<UiProvider translate={key => key === 'accordion.selection.clear.aria' ? 'Clear {title}' : key}>
    <Accordion model={{items:[item]}} renderItem={({title}) => title + ' details'}
      onItemToggle={toggled} onItemSelectionToggle={selected}/>
  </UiProvider>));
  const select = host.querySelector<HTMLButtonElement>('.ui-accordion__item.is-selected .ui-accordion__select.is-selected')!;
  expect(select.getAttribute('aria-label')).toBe('Clear Office');
  expect(select.getAttribute('aria-pressed')).toBe('true');
  expect(select.textContent).toBe('check');
  click('.ui-accordion__select');
  expect(toggled).not.toHaveBeenCalled();
  expect(selected).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({selected:false,item}));
  click('.ui-accordion__toggle');
  expect(toggled).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({open:false,item}));
});

it('does not replace a successful copy with an earlier rejected request', async () => {
  let fail!: (e:Error) => void;
  const writeText = vi.fn().mockReturnValueOnce(new Promise((_,reject) => {fail=reject;})).mockResolvedValue(undefined);
  vi.stubGlobal('navigator',{clipboard:{writeText}});
  act(() => root.render(<CopyLink value="https://example.org/"/>));
  click('button');
  await act(async () => host.querySelector('button')!.click());
  await act(async () => fail(new Error('Previous permission denied')));
  expect(host.querySelector('[role=alert]')).toBeNull();
  expect(host.querySelector('button')?.textContent).toBe('done');
});

it('leaves a hidden or unmeasured launcher in place and retains its origin when neither side has room', () => {
  const {menu,measure} = mobileLauncher(<>
    <div className="form-flow__save"/>
    <div className="rate__commit"/>
  </>);
  host.querySelector('.form-flow__save')!.getBoundingClientRect = () => new DOMRect(320,0,66,780);
  host.querySelector('.rate__commit')!.getBoundingClientRect = () => new DOMRect(320,30,66,40);
  menu.style.visibility='hidden';
  measure();
  expect(menu.style.transform).toBe('translate(0px, 0px)');
  menu.style.visibility='visible';
  for (const [width,height] of [[0,40],[40,0],[40,40]]) {
    menu.getBoundingClientRect = () => new DOMRect(328,720,width,height);
    measure();
    expect(menu.style.transform).toBe('translate(0px, 0px)');
  }
});

it('anchors above a visible card profile button when its containing card wins hit testing', () => {
  const {menu,measure} = mobileLauncher(<article className="smart-list__fullscreen-card--active">
    <button className="shared-card-profile-view-btn"/>
    <span>Profile</span>
  </article>);
  const profile = host.querySelector('article')!;
  profile.getBoundingClientRect = () => new DOMRect(0,100,390,630);
  profile.querySelector('button')!.getBoundingClientRect = () => new DOMRect(328,680,40,40);
  const original = Object.getOwnPropertyDescriptor(document,'elementsFromPoint');
  const hits = vi.fn(() => [menu,profile.querySelector('span')!]);
  Object.defineProperty(document,'elementsFromPoint',{configurable:true,value:hits});
  try {
    measure();
    expect(hits).toHaveBeenCalledWith(195,415);
    expect(menu.style.transform).toBe('translate(0px, -88px)');
  } finally {
    if (original) Object.defineProperty(document,'elementsFromPoint',original);
    else Reflect.deleteProperty(document,'elementsFromPoint');
  }
});

it('keeps focus in the search field and skips keyboard navigation for an empty menu', () => {
  act(() => root.render(<AppMenu kind="select" filterable items={[{id:'one',label:'First'}]}/>));
  click('.app-menu__trigger');
  const input = document.querySelector<HTMLInputElement>('[role=menu] input')!;
  const panel = document.querySelector<HTMLElement>('[role=menu]')!;
  const key = (node:Element,key:string) => {
    const event = new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true});
    act(() => {node.dispatchEvent(event);});
    return event.defaultPrevented;
  };
  expect(document.activeElement).toBe(input);
  expect(key(input,'ArrowUp')).toBe(false);
  expect(key(panel,'ArrowLeft')).toBe(false);
  setInput(input,'Missing');
  expect(key(panel,'ArrowDown')).toBe(false);
  expect(document.activeElement).toBe(input);
  setInput(input,'');
  pointer(input,'pointerdown',1);
  expect(document.querySelector('[role=menu]')).toBe(panel);
});

it.each(['toggle','stay','plain'])('chooses mobile close affordances for untitled %s menus', mode => {
  vi.stubGlobal('innerWidth',390);
  act(() => root.render(<AppMenu kind="select" closeOnSelect={mode !== 'stay'} items={[
    {id:'available',kind:mode === 'toggle' ? 'toggle' : 'action'}
  ]}/>));
  click('.app-menu__trigger');
  expect(!!document.querySelector('[role=menu] .popup-close')).toBe(mode !== 'plain');
});

it('does not let a picker press dismiss an underlying menu and ignores previews sent to disabled controls', () => {
  act(() => root.render(<>
    <AppMenu kind="select" items={[{id:'one'}]}/>
    <AppMenu kind="select" disabled items={[{id:'locked'}]}/>
    <div data-tour-picker=""><button type="button">Picker</button></div>
  </>));
  click('.app-menu__trigger');
  pointer(host.querySelector('[data-tour-picker] button')!,'pointerdown',20);
  expect(document.querySelector('[data-guide-item=one]')).not.toBeNull();
  const disabled = host.querySelector<HTMLButtonElement>('.app-menu__trigger:disabled')!;
  const request = new CustomEvent('myscoutee:tour-menu',{bubbles:true,cancelable:true,detail:{item:'locked',layer:100}});
  act(() => {disabled.dispatchEvent(request);});
  expect(request.defaultPrevented).toBe(false);
  expect(document.querySelector('[data-guide-item=locked]')).toBeNull();
});

it('uses a read-only fullscreen rating as a display and ignores a late slider event', () => {
  const change = vi.fn();
  act(() => root.render(<Rate config={{presentation:'fullscreen',value:4,readonly:true}} onValueChange={change}/>));
  expect(host.querySelector('.rate--fullscreen.rate--readonly .rate__value')?.textContent).toBe('4');
  const slider = host.querySelector('input')!;
  expect(slider.disabled).toBe(true);
  setInput(slider,'7');
  expect(change).not.toHaveBeenCalled();
  expect(host.querySelector('.rate__commit')).toBeNull();
});

it('uses the save button itself to check whether the mobile launcher would cover its active surface', () => {
  const {menu,measure} = mobileLauncher(<button className="form-flow__save"><span>Save</span></button>);
  const button = host.querySelector<HTMLButtonElement>('.form-flow__save')!;
  button.getBoundingClientRect = () => new DOMRect(310,720,70,40);
  const hits = vi.fn(() => [menu,button.firstElementChild!]);
  const original = Object.getOwnPropertyDescriptor(document,'elementsFromPoint');
  try {
    Object.defineProperty(document,'elementsFromPoint',{configurable:true,value:hits});
    measure();
    expect(hits).toHaveBeenCalledWith(345,740);
    expect(menu.style.transform).toBe('translate(0px, -48px)');
  } finally {
    if (original) Object.defineProperty(document,'elementsFromPoint',original);
    else Reflect.deleteProperty(document,'elementsFromPoint');
  }
});

it('uses the menu host for positioning when an action refresh removes the original trigger', () => {
  vi.stubGlobal('innerWidth',1050);
  vi.stubGlobal('innerHeight',700);
  const view = (showTools:boolean) => <AppMenu panelAlign="start" items={
    showTools ? [{id:'tools',label:'Tools',items:[{id:'copy',label:'Copy'}]}] : [{id:'profile',label:'Profile'}]
  }/>;
  act(() => root.render(view(true)));
  const menu = host.querySelector<HTMLElement>('[data-ui=app-menu]')!;
  const trigger = host.querySelector('button')!;
  menu.getBoundingClientRect = () => new DOMRect(100,50,360,40);
  trigger.getBoundingClientRect = () => new DOMRect(300,50,60,40);
  click('[data-guide-item=tools]');
  const panel = document.querySelector<HTMLElement>('[role=menu]')!;
  expect(panel.style.left).toBe('300px');
  act(() => root.render(view(false)));
  expect(trigger.isConnected).toBe(false);
  act(() => {window.dispatchEvent(new Event('resize'));});
  expect(panel.style.left).toBe('100px');
});

it('does not access the clipboard while a nonempty copy action is disabled', () => {
  const writeText = vi.fn();
  vi.stubGlobal('navigator',{clipboard:{writeText}});
  act(() => root.render(<CopyLink value="contact" disabled/>));
  click('[data-guide-item=copy]');
  expect(writeText).not.toHaveBeenCalled();
});
