import { act, createRef, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { FormFlow, type FormFlowModel, type FormFlowPushEvent } from './forms';
import { LinkInput, LocationInput, RouteInput, SlotsInput, scheduleFrequencyPalette, type SlotsInputHandle } from './inputs';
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
});

function click(selector:string) {
  act(() => host.querySelector<HTMLElement>(selector)!.click());
}
function edit(selector:string, text:string) {
  const field = host.querySelector<HTMLInputElement>(selector)!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field,text);
    field.dispatchEvent(new Event('input',{bubbles:true}));
  });
}

it('keeps required state consistent across navigation, summary and save after nested writes', () => {
  const save = vi.fn();
  const original = {people:[{name:''}], note:'Unchanged'};
  const model:FormFlowModel = {title:'Profile', deferPreparation:false, save:{label:'Save'}, steps:[
    {id:'name', title:'Profile',controls:[{id:'one',label:'Name',kind:'text',required:true,bind:'people[0].name'}]}
  ]};
  function Editor() {
    const [value,setValue] = useState(original);
    return <FormFlow model={model} value={value} onChange={setValue} onSave={save}/>;
  }
  act(() => root.render(<Editor/>));
  click('.form-flow__nav--next');
  expect(host.querySelector('.form-flow__save')).toBeNull();
  const field = host.querySelector<HTMLInputElement>('input')!;
  expect(host.querySelector('label')!.control).toBe(field);
  edit('input','Ada');
  expect(host.querySelector('input')).toBe(field);
  expect(original.people[0].name).toBe('');
  click('.form-flow__nav--next');
  expect(host.querySelector('dd')?.textContent).toBe('Ada');
  click('.form-flow__save');
  expect(save).toHaveBeenCalledWith(expect.objectContaining({stepId:'summary',value:{people:[{name:'Ada'}],note:'Unchanged'}}));
});

it('does not replace the form with an action id, and preserves booleans and numeric empty values', () => {
  const change = vi.fn(), action = vi.fn();
  const model:FormFlowModel = {title:'Settings', layout:'grouped', deferPreparation:false,steps:[
    {id:'one',title:'Settings',headerControl:{id:'enabled',kind:'toggle',label:'Enable',bind:'enabled'},controls:[
      {id:'do',kind:'menu',config:{items:[{id:'open',label:'Open'}]}},
      {id:'n',kind:'number',label:'Number',bind:'n'}
    ]}
  ]};
  act(() => root.render(<FormFlow model={model} value={{enabled:false,n:1}} onChange={change} onAction={action}/>));
  click('[data-guide-item="open"]');
  expect(change).not.toHaveBeenCalled();
  expect(action).toHaveBeenCalledOnce();
  click('.form-flow__group-header-menu button');
  expect(change).toHaveBeenCalledWith({enabled:true,n:1});
  edit('input','');
  expect(change).toHaveBeenLastCalledWith({enabled:true,n:''});
});

it('refreshes cross-field validation and preserves independent native controls after external changes', () => {
  const model:FormFlowModel = {title:'Values',layout:'grouped',deferPreparation:false,steps:[{id:'group',title:'Data',controls:[
    {id:'one',kind:'link',label:'Website',bind:'site',maxLength:90},
    {id:'two',kind:'text',label:'Details',bind:'details',validationError:(_,value) => (value as {site:string}).site ? null : 'Missing site'},
    {id:'date',kind:'date',label:'Date',bind:'date',config:{model:{meta:{kind:'horoscope'}}}}
  ]}]};
  const form = (site:string) => <FormFlow model={model} value={{site,details:'text',date:'1974-10-04'}}/>;
  act(() => root.render(form('')));
  const link = host.querySelector<HTMLInputElement>('[type=url]')!;
  expect(link.maxLength).toBe(90);
  expect(host.querySelector('[role=alert]')?.textContent).toBe('Missing site');
  expect(host.querySelector('.date-input__meta')?.textContent).toContain('libra');
  act(() => root.render(form('https://example.com/')));
  expect(host.querySelector('[type=url]')).toBe(link);
  expect(host.querySelector('[role=alert]')).toBeNull();
});

it('discards route edits on close and emits trimmed stops only on save', () => {
  const change = vi.fn();
  act(() => root.render(<RouteInput value={['Budapest','Vienna']} onChange={change}/>));
  click('.route-input__open-btn');
  edit('input','Draft');
  click('.ui-popup__close');
  expect(change).not.toHaveBeenCalled();
  click('.route-input__open-btn');
  expect(host.querySelector('input')!.value).toBe('Budapest');
  edit('input',' Bratislava ');
  click('[aria-label="route.save.aria"]');
  expect(change).toHaveBeenCalledExactlyOnceWith(['Bratislava','Vienna']);
});

it('keeps schedule overrides and custom slot metadata when editing and removes editing for read-only mode', () => {
  const change = vi.fn();
  const slots = [{id:'A',startAt:'2026-03-20T08:30',metadata:'kept'}, {id:'B',startAt:'',closed:true,overrideDate:'2026-03-21'}];
  const view = (readOnly:boolean) => <SlotsInput value={slots} readOnly={readOnly} onChange={change}
    config={{enabled:true, frequency:'Daily', startAtIso:'2026-03-20T00:00', endAtIso:'2026-03-23T00:00'}}/>;
  act(() => root.render(view(false)));
  click('.app-menu__trigger');
  act(() => document.querySelector<HTMLElement>('[data-guide-item="edit"]')!.click());
  edit('input[type="time"]','09:30');
  click('[data-guide-control="save"]');
  expect(change).toHaveBeenCalledWith([expect.objectContaining({id:'A',startAt:'2026-03-20T09:30',metadata:'kept'}),slots[1]]);
  act(() => root.render(view(true)));
  expect(host.querySelector('button')).toBeNull();
});

it.each(['reorder', 'replace', 'remove'] as const)('saves only the original slot after a parent update (%s)', operation => {
  const change = vi.fn(), frequencyChange = vi.fn();
  const a = {id:'A',startAt:'2026-03-20T08:30'};
  const b = {id:'B',startAt:'2026-03-20T10:30'};
  const view = (slots: typeof a[]) => <SlotsInput value={slots} onChange={change}
    config={{enabled:true, frequency:'Daily', frequencyChange, startAtIso:'2026-03-20T00:00', endAtIso:'2026-03-23T00:00'}}/>;
  act(() => root.render(view([a, b])));
  click('.app-menu__trigger');
  act(() => document.querySelector<HTMLElement>('[data-guide-item="edit"]')!.click());
  edit('input[type="time"]','09:30');
  act(() => root.render(view(operation === 'reorder' ? [b, a] : operation === 'replace' ? [b] : [])));
  click('[data-guide-control="save"]');
  expect(frequencyChange).not.toHaveBeenCalled();
  expect(document.querySelector('input[type="time"]')).toBeNull();
  if (operation === 'reorder') {
    expect(change).toHaveBeenCalledExactlyOnceWith([
      expect.objectContaining(b), expect.objectContaining({id: 'A', startAt: '2026-03-20T09:30'})
    ]);
  } else {
    expect(change).not.toHaveBeenCalled();
  }
});

it('allows editing disabled routes and keyboard reordering without enabling the route', () => {
  const change = vi.fn(), toggle = vi.fn();
  const view = (readOnly:boolean) => <RouteInput value={['Budapest','Vienna']} readOnly={readOnly}
    onChange={change} config={{enabled:false,onEnabledChange:toggle}}/>;
  act(() => root.render(view(false)));
  expect(host.querySelector('.route-input__route-strip')).toBeNull();
  click('.route-input__open-btn');
  act(() => {
    host.querySelector('.route-input-popup__drag-btn')!.dispatchEvent(new KeyboardEvent('keydown',{bubbles:true,key:'ArrowDown'}));
  });
  click('[aria-label="route.save.aria"]');
  expect(change).toHaveBeenCalledExactlyOnceWith(['Vienna','Budapest']);
  expect(toggle).not.toHaveBeenCalled();
  click('.route-input__toggle');
  expect(toggle).toHaveBeenCalledExactlyOnceWith(true);
  act(() => root.render(view(true)));
  expect(host.querySelector('.route-input__open-btn')).toBeNull();
  expect(host.querySelector<HTMLButtonElement>('.route-input__toggle')!.disabled).toBe(true);
});

it('normalizes pasted dates and clamps blur commits without accepting impossible dates', () => {
  const change = vi.fn();
  const model = {title:'Dates', layout:'grouped', deferPreparation:false, steps:[{
    id:'group',title:'Dates', controls:[{id:'date', kind:'date', bind:'day', config:{model:{
      updateOn:'blur', formatWhileTyping:true, field:{min:'2026-03-05',max:'2026-03-31'}
    }}}]
  }]} satisfies FormFlowModel;
  act(() => root.render(<FormFlow model={model} value={{day:''}} onChange={change}/>));
  const field = host.querySelector('input')!;
  act(() => field.focus());
  edit('input','2026.2.31');
  expect(field.getAttribute('aria-invalid')).toBe('true');
  act(() => field.blur());
  expect(change).not.toHaveBeenCalled();
  act(() => field.focus());
  edit('input','2026.3.2');
  expect(field.value).toBe('2026/03/02');
  expect(change).not.toHaveBeenCalled();
  act(() => field.blur());
  expect(change).toHaveBeenCalledExactlyOnceWith({day:'2026-03-05'});
});

it('waits for both compact endpoints when replacing an existing date range', () => {
  const change = vi.fn();
  act(() => root.render(<DateInput model={{mode:'range', range:{layout:'compact'}, valueFormat:'iso-date'}}
    value={{startAt:'2026-03-01', endAt:'2026-03-05', precision:'date'}} onChange={change}/>));
  const [start, end] = host.querySelectorAll('input');
  edit('[aria-label="start"]','2026-03-11');
  expect(start.value).toBe('2026-03-11');
  expect(end.min).toBe('2026-03-11');
  expect(change).not.toHaveBeenCalled();
  edit('[aria-label="end"]','2026-03-16');
  expect(change).toHaveBeenCalledExactlyOnceWith({startAt:'2026-03-11',endAt:'2026-03-16',precision:'date'});
});

it('supports explicit native time picking and respects the disabled state', () => {
  const view = (disabled:boolean) => <DateInput model={{mode:'time', timeOpenOnClick:false}} value="9:05" disabled={disabled}/>;
  act(() => root.render(view(false)));
  const field = host.querySelector('input')!;
  const toggle = host.querySelector('button')!;
  field.showPicker = vi.fn();
  expect(field.value).toBe('09:05');
  click('input');
  expect(field.showPicker).not.toHaveBeenCalled();
  click('.date-input__toggle');
  expect(field.showPicker).toHaveBeenCalledOnce();
  expect(toggle.getAttribute('aria-pressed')).toBe('true');
  act(() => root.render(view(true)));
  expect(toggle.disabled).toBe(true);
  expect(toggle.getAttribute('aria-pressed')).toBe('false');
});

it.each(['Monthly','Quarterly','Yearly'])('edits a standalone %s schedule without replacing the slots', frequency => {
  const ref = createRef<SlotsInputHandle>();
  const save = vi.fn(), change = vi.fn();
  act(() => root.render(<SlotsInput ref={ref} value={[]} onChange={change}
    config={{scheduleOnly:true,frequency,frequencyOptions:['One-time','Monthly','Quarterly','Yearly'],
      startAtIso:'2026-10-12T10:00:00Z',scheduleChange:save}}/>));
  expect(host.querySelector('.event-slots-panel')).toBeNull();
  act(() => ref.current!.openScheduleEditor());
  click('[aria-label="schedule.add.aria"]');
  expect(save).toHaveBeenCalledExactlyOnceWith({frequency,startAtIso:'2026-10-12T10:00:00.000Z'});
  expect(change).not.toHaveBeenCalled();
});

it('limits a recurring yearly day to the selected month', () => {
  const change = vi.fn();
  act(() => root.render(<SlotsInput value={[]} onChange={change}
    config={{frequency:'Yearly',startAtIso:'2026-01-31T08:00',endAtIso:'2026-12-31T23:59'}}/>));
  click('[aria-label="slots.base.add.aria"]');
  const month = host.querySelector<HTMLSelectElement>('[name=month]')!;
  act(() => {
    month.value = '1';
    month.dispatchEvent(new Event('change',{bubbles:true}));
  });
  edit('input[type="time"]','09:30');
  click('[data-guide-control="save"]');
  expect(change).toHaveBeenCalledWith([expect.objectContaining({startAt:'2026-02-28T09:30'})]);
});

it('shows override counts and opens the override editor on the selected base slot', () => {
  const slots = [{id:'slot-1',startAt:'2026-03-20T08:30'},
    {id:'slot-1-override-1',overrideDate:'2026-03-21',closed:true,startAt:''}];
  const select = vi.fn();
  act(() => root.render(<SlotsInput value={slots} onOverrideSelect={select} config={{frequency:'Weekly'}}/>));
  expect(host.textContent).toContain('1 override');
  click('.app-menu__trigger');
  act(() => document.querySelector<HTMLElement>('[data-guide-item="override"]')!.click());
  expect(select).toHaveBeenCalledExactlyOnceWith({slot:slots[0],slotIndex:0});
});

it('prevents saving an empty route and keeps stop searches separate from full directions', () => {
  const change = vi.fn();
  const map = vi.spyOn(window, 'open').mockImplementation(() => null);
  try {
    act(() => root.render(<RouteInput value={['A B','München','C&D']} onChange={change}/>));
    click('.route-input__map-btn');
    click('.route-input__open-btn');
    click('.route-input-popup__main-map-btn');
    const directions = 'https://www.google.com/maps/dir/?api=1&travelmode=driving&origin=A%20B&destination=C%26D&waypoints=M%C3%BCnchen';
    expect(map).toHaveBeenNthCalledWith(1,directions,'_blank','noopener,noreferrer');
    expect(map).toHaveBeenNthCalledWith(2,directions,'_blank','noopener,noreferrer');
    click('.route-input-popup__map-btn');
    expect(map).toHaveBeenLastCalledWith('https://www.google.com/maps/search/?api=1&query=A%20B','_blank','noopener,noreferrer');
    click('.route-input-popup__delete-btn');
    click('.route-input-popup__delete-btn');
    edit('input','  ');
    click('[aria-label="route.save.aria"]');
    expect(change).not.toHaveBeenCalled();
    expect(host.querySelector<HTMLInputElement>('input')!.value).toBe('  ');
  } finally { map.mockRestore(); }
});

it('reorders route stops by touch and discards cancelled drags', () => {
  const change = vi.fn();
  act(() => root.render(<RouteInput value={['A','B','C']} onChange={change}/>));
  click('.route-input__open-btn');
  const handle = host.querySelector('.route-input-popup__drag-btn')!;
  const dispatch = (name:string) => act(() => {
    handle.dispatchEvent(Object.assign(new MouseEvent(name,{bubbles:true}), {pointerId:1,pointerType:'touch'}));
  });
  const original = Object.getOwnPropertyDescriptor(document,'elementFromPoint');
  const destination = host.querySelector('[data-route-index="2"] input')!;
  Object.defineProperty(document,'elementFromPoint',{configurable:true,value:() => destination});
  try {
    dispatch('pointerdown');
    dispatch('pointermove');
    dispatch('pointercancel');
    dispatch('pointerup');
    expect(host.querySelector<HTMLInputElement>('input')!.value).toBe('A');
    dispatch('pointerdown');
    dispatch('pointerup');
    click('[aria-label="route.save.aria"]');
    expect(change).toHaveBeenCalledExactlyOnceWith(['B','C','A']);
  } finally {
    if (original) Object.defineProperty(document,'elementFromPoint',original);
    else Reflect.deleteProperty(document,'elementFromPoint');
  }
});

it('supports direct navigation, missing indicators, and custom review details', () => {
  const change = vi.fn();
  const model:FormFlowModel = {title:'Profile',layout:'carousel',deferPreparation:false,save:{},steps:[
    {id:'one',title:'Profile',controls:[{id:'one',kind:'text',required:true,bind:'name',label:'Name'}]},
    {id:'two',title:'Other',controls:[{id:'two',kind:'text',bind:'two',summary:{hidden:true}}]}
  ],summary:{title:'Check',subtitle:'Before you save',emptyLabel:'None'}};
  const form = (name:string) => <FormFlow model={model} value={{name}} onStepIndexChange={change}/>;
  act(() => root.render(form('')));
  const review = '.form-flow__dots [aria-label="Check"]';
  click(review);
  expect(change).not.toHaveBeenCalled();
  expect(host.querySelector('.form-flow__dots .is-missing')?.getAttribute('aria-current')).toBe('step');
  act(() => root.render(form('Ada')));
  click(review);
  expect(change).toHaveBeenLastCalledWith(2);
  expect(host.querySelector('.form-flow__summary-head p')?.textContent).toBe('Before you save');
  expect(host.querySelector('.form-flow__summary-empty')?.textContent).toBe('None');
  expect(host.querySelector('.form-flow__summary-panel dd')?.textContent).toBe('Ada');
  click('.form-flow__dots [aria-label="Other"]');
  expect(change).toHaveBeenLastCalledWith(1);
  expect(host.querySelector('.form-flow__save')).toBeNull();
});

it('does not present a synthetic review page or save action when steps are empty', () => {
  act(() => root.render(<FormFlow model={{title:'Empty',steps:[],save:{},deferPreparation:false}} value={{}}/>));
  expect(host.querySelector('.form-flow__empty')).not.toBeNull();
  expect(host.querySelector('.form-flow__slide--summary, .form-flow__save')).toBeNull();
});

it('retains row palettes, warning badges and inline table actions alongside review fallbacks', () => {
  const action = vi.fn();
  const model:FormFlowModel = {title:'Review',layout:'grouped',deferPreparation:false,steps:[
    {id:'one',title:'Profile',controls:[
      {id:'review',kind:'review',bind:'notes',summary:{emptyLabel:'No notes'}},
      {id:'table',kind:'table',config:{rows:[{label:'Email',value:'Unverified',badgeTone:'danger',palette:'blue',
        actions:[{id:'verify',label:'Verify'}]}]}}
    ]}
  ]};
  act(() => root.render(<FormFlow model={model} value={{notes:[' ',null]}} onAction={action}/>));
  expect(host.querySelector('.form-flow__static p')?.textContent).toBe('No notes');
  expect(host.querySelector('tr[data-palette="blue"] th[scope="row"]')?.textContent).toBe('Email');
  expect(host.querySelector('.form-flow__table-badge--danger')?.textContent).toBe('Unverified');
  click('[data-guide-item="verify"]');
  expect(action).toHaveBeenCalledWith(expect.objectContaining({sourceEvent:expect.objectContaining({id:'verify'})}));
});

it('normalizes links on blur and paste while preserving the previous link on an empty paste', () => {
  const change = vi.fn(), touched = vi.fn();
  const view = (value:string, textReadOnly = false) => <LinkInput value={value} onChange={change}
    onBlur={touched} textReadOnly={textReadOnly} config={{required:true,placeholder:'Site',maxLength:24}}/>;
  act(() => root.render(view('example.org')));
  const field = host.querySelector('input')!;
  const paste = (text:string) => act(() => {
    field.dispatchEvent(Object.assign(new Event('paste',{bubbles:true,cancelable:true}),
      {clipboardData:{getData:() => text}}));
  });
  act(() => { field.focus(); field.blur(); });
  expect(touched).toHaveBeenCalledOnce();
  expect(change).toHaveBeenLastCalledWith('https://example.org/');
  paste('  ');
  expect(change).toHaveBeenCalledOnce();
  paste(' other.org ');
  expect(change).toHaveBeenLastCalledWith('https://other.org/');
  edit('input','abcdefghijklmnopqrstuvwxyz');
  expect(change).toHaveBeenLastCalledWith('abcdefghijklmnopqrstuvwx');
  act(() => root.render(view('fixed.org',true)));
  paste('other.org');
  expect(change).toHaveBeenCalledTimes(3);
});

it('deduplicates selectable links and preserves external navigation for read-only access', () => {
  const change = vi.fn();
  const open = vi.spyOn(window, 'open').mockImplementation(() => null);
  const view = (readOnly:boolean) => <LinkInput readOnly={readOnly} value="example.org" onChange={change}
    config={{availableUrls:['example.org','https://example.org/','ftp://a.test',
      {url:'next.org',label:'Next',description:'Go there'},{url:'locked.org',disabled:true}]}}/>;
  try {
    act(() => root.render(view(false)));
    click('[data-guide-item="select"]');
    expect(document.querySelectorAll('[data-guide-item="https://example.org/"]')).toHaveLength(1);
    expect(document.querySelector('[data-guide-item="ftp://a.test/"]')).toBeNull();
    expect(document.querySelector<HTMLButtonElement>('[data-guide-item="https://locked.org/"]')!.disabled).toBe(true);
    act(() => document.querySelector<HTMLElement>('[data-guide-item="https://next.org/"]')!.click());
    expect(change).toHaveBeenCalledWith('https://next.org/');
    click('[data-guide-item="delete"]');
    expect(change).toHaveBeenLastCalledWith('');
    act(() => root.render(view(true)));
    expect(host.querySelector('[data-guide-item="delete"]')).toBeNull();
    click('[data-guide-item="open"]');
    expect(open).toHaveBeenCalledWith('https://example.org/','_blank','noopener,noreferrer');
  } finally { open.mockRestore(); }
});

it('reports clipboard failures, clears the error after retry and ignores a late clipboard response', async () => {
  const change = vi.fn();
  const readText = vi.fn<() => Promise<string>>().mockRejectedValueOnce(new Error('Permission'))
    .mockResolvedValueOnce('new.org');
  const original = Object.getOwnPropertyDescriptor(navigator,'clipboard');
  Object.defineProperty(navigator,'clipboard',{value:{readText},configurable:true});
  const paste = () => act(async () => { host.querySelector<HTMLButtonElement>('[data-guide-item="paste"]')!.click(); });
  try {
    act(() => root.render(<LinkInput value="" onChange={change}/>));
    await paste();
    expect(host.querySelector('[role=alert]')?.textContent).toBe('clipboard.paste.permission.help');
    await paste();
    expect(host.querySelector('[role=alert]')).toBeNull();
    expect(change).toHaveBeenCalledWith('https://new.org/');
    let finish!: (value:string) => void;
    readText.mockImplementationOnce(() => new Promise(resolve => {finish = resolve;}));
    await paste();
    act(() => root.render(<LinkInput value="manual.org" onChange={change}/>));
    await act(async () => finish('stale.org'));
    expect(change).toHaveBeenCalledOnce();
  } finally {
    if (original) Object.defineProperty(navigator,'clipboard',original);
    else Reflect.deleteProperty(navigator,'clipboard');
  }
});

it('uses live unique route stops for directions and falls back to the typed location for a search', () => {
  const change = vi.fn();
  const map = vi.spyOn(window,'open').mockImplementation(() => null);
  const stops = [' A ','','B','B','C'];
  const render = (search:boolean, readOnly = false) => act(() => root.render(<LocationInput value="New York" readOnly={readOnly}
    config={{required:true,label:'Address',placeholder:'Town',routeStops:() => stops,
      mapAriaLabel:'Map',mapMode:search ? 'search' : 'auto'}} onChange={change}/>));
  try {
    act(() => root.render(<LocationInput value="" onChange={change}/>));
    const button = '[data-guide-item="location-map"]';
    expect(host.querySelector<HTMLButtonElement>(button)!.disabled).toBe(true);
    edit('input','Town');
    expect(change).toHaveBeenLastCalledWith('Town');
    render(false);
    click(button);
    expect(map.mock.calls.at(-1)?.[0]).toContain('origin=A&destination=C&waypoints=B');
    stops[2] = 'D';
    render(false);
    click(button);
    expect(map.mock.calls.at(-1)?.[0]).toContain('waypoints=D%7CB');
    render(true);
    click(button);
    expect(map.mock.calls.at(-1)?.[0]).toContain('/search/?api=1&query=A');
    stops.length = 0;
    render(false,true);
    click(button);
    expect(map.mock.calls.at(-1)?.[0]).toContain('query=New%20York');
    expect(host.querySelector('input')!.readOnly).toBe(true);
  } finally { map.mockRestore(); }
});

it('starts an empty route, reorders the draft by desktop drag, and discards it when editing is revoked', () => {
  const change = vi.fn();
  const view = (editable:boolean) => <RouteInput config={{editable,enabled:true}} value={[]} onChange={change}/>;
  act(() => root.render(view(true)));
  click('.route-input__open-btn');
  edit('input','First');
  click('.route-input-popup__add-btn');
  edit('[data-route-index="1"] input','Second');
  const handle = host.querySelector('.route-input-popup__drag-btn')!;
  const destination = host.querySelector('[data-route-index="1"]')!;
  const dataTransfer = {effectAllowed:'none'};
  const drag = (target:Element,name:string) => act(() => {
    target.dispatchEvent(Object.assign(new Event(name,{bubbles:true,cancelable:true}),{dataTransfer}));
  });
  drag(destination,'drop');
  expect(host.querySelector('input')!.value).toBe('First');
  drag(handle,'dragstart');
  expect(dataTransfer.effectAllowed).toBe('move');
  drag(destination,'dragover');
  drag(destination,'drop');
  drag(handle,'dragend');
  expect(host.querySelector('input')!.value).toBe('Second');
  act(() => root.render(view(false)));
  expect(host.querySelector('.route-input-popup__list')).toBeNull();
  expect(change).not.toHaveBeenCalled();
});

function selectOption(selector:string,value:string) {
  const select = host.querySelector<HTMLSelectElement>(selector)!;
  act(() => {
    select.value = value;
    select.dispatchEvent(new Event('change',{bubbles:true}));
  });
}

it.each([
  ['Weekly','2026-03-23T12:15','cyan'],
  ['Bi-weekly','2026-03-23T12:15','violet'],
  ['Monthly','2026-04-04T12:15','amber'],
  ['Yearly','2027-03-04T12:15','gold']
])('computes the first %s occurrence from the anchor day and start time', (frequency,startAt,palette) => {
  const change = vi.fn(), frequencyChange = vi.fn();
  act(() => root.render(<SlotsInput value={[]} onChange={change} config={{frequency:'Daily',frequencyChange,
    startAtIso:'2026-03-20T08:30',frequencyOptions:['Daily',frequency]}}/>));
  click('[aria-label="slots.base.add.aria"]');
  selectOption('[data-guide-field="frequency"] select',frequency);
  if (frequency.includes('eekly')) selectOption('[name=weekday]','1');
  else {
    edit('[name=day]','32');
    expect(host.querySelector<HTMLButtonElement>('[data-guide-control="save"]')!.disabled).toBe(true);
    edit('[name=day]','4');
  }
  edit('[type=time]','12:15');
  click('[data-guide-control="save"]');
  expect(change).toHaveBeenCalledWith([expect.objectContaining({startAt})]);
  expect(frequencyChange).toHaveBeenCalledWith(frequency);
  expect(scheduleFrequencyPalette(frequency)).toBe(palette);
  act(() => root.render(<SlotsInput value={[{id:'slot-1',startAt}]} config={{frequency}}/>));
  expect(host.textContent).toContain('12:15');
});

it('cancels custom slot edits and allocates an unused id while preserving override rows', () => {
  const change = vi.fn(), enable = vi.fn();
  const slots = [{id:'slot-2',startAt:'2026-05-01T10:00'},
    {id:'slot-2-override-a',startAt:'',closed:true,overrideDate:'2026-05-03'},
    {id:'slot-2-override-b',startAt:'',closed:true,overrideDate:'2026-05-04'}];
  const view = (enabled:boolean) => <SlotsInput value={slots} onChange={change}
    config={{enabled,enabledChange:enable,frequency:'Custom',subtitle:'Exact times',normalizeTemplates:items => [...items]}}/>;
  act(() => root.render(view(false)));
  click('.event-slots-enable-btn');
  expect(enable).toHaveBeenCalledWith(true);
  expect(change).not.toHaveBeenCalled();
  act(() => root.render(view(true)));
  expect(host.textContent).toContain('2 overrides');
  click('[aria-label="slots.base.add.aria"]');
  expect(host.querySelector<HTMLInputElement>('[type=datetime-local]')!.value).toBe('2026-05-01T11:00');
  edit('[type=datetime-local]','2026-05-02T13:00');
  click('.ui-popup__close');
  expect(change).not.toHaveBeenCalled();
  click('[aria-label="slots.base.add.aria"]');
  edit('[type=datetime-local]','2026-05-02T14:00');
  click('[data-guide-control="save"]');
  expect(change).toHaveBeenCalledWith([slots[0],expect.objectContaining({id:'slot-3',startAt:'2026-05-02T14:00'}),...slots.slice(1)]);
  click('.app-menu__trigger');
  act(() => document.querySelector<HTMLElement>('[data-guide-item="delete"]')!.click());
  expect(change).toHaveBeenLastCalledWith(slots.slice(1));
  click('.event-slots-enable-btn');
  expect(enable).toHaveBeenLastCalledWith(false);
  expect(change).toHaveBeenLastCalledWith([]);
});

it('keeps generated schedules non-editable even through the imperative editor', () => {
  const ref = createRef<SlotsInputHandle>();
  act(() => root.render(<SlotsInput ref={ref} value={[{id:'slot-1',startAt:''}]}
    config={{frequency:'Daily',generated:true,labels:{slotsTimePending:'Pending'}}}/>));
  act(() => ref.current!.openScheduleEditor());
  expect(host.textContent).toContain('Pending');
  expect(host.querySelector('button')).toBeNull();
  expect(scheduleFrequencyPalette('Quarterly')).toBe('violet');
  expect(scheduleFrequencyPalette('One-time')).toBe('blue');
});

it('normalizes reversed minute ranges at the upper bound, handles clearing, and permits explicit reverse ranges', () => {
  const change = vi.fn();
  const value = {startAt:'2026-06-01T10:00',endAt:'2026-06-01T12:00',precision:'minute' as const};
  const view = (allowEndBeforeStart:boolean) => <DateInput model={{mode:'range',precision:'minute',
    range:{allowEndBeforeStart,bounds:{start:'2026-06-01T08:00',end:'2026-06-01T17:00'}}}}
    value={value} onChange={change}/>;
  act(() => root.render(view(false)));
  edit('[aria-label=start]','2026-06-01T18:00');
  expect(change).toHaveBeenCalledWith({...value,startAt:'2026-06-01T16:00',endAt:'2026-06-01T17:00'});
  edit('[aria-label=start]','');
  expect(change).toHaveBeenLastCalledWith({startAt:'',endAt:'',precision:'minute'});
  act(() => root.render(<DateInput model={{mode:'range',precision:'minute',range:{allowEndBeforeStart:true}}}
    value={{...value}} onChange={change}/>));
  edit('[aria-label=end]','2026-06-01T09:00');
  expect(change).toHaveBeenLastCalledWith({...value,endAt:'2026-06-01T09:00'});
  edit('[aria-label=end]','');
  expect(change).toHaveBeenLastCalledWith({...value,endAt:'2026-06-01T11:00'});
});

it('handles incremental masked dates and rejects partial changes before applying the maximum', () => {
  const change = vi.fn();
  act(() => root.render(<DateInput model={{formatWhileTyping:true,field:{max:'2026-04-30'},
    meta:{kind:'horoscope',emptyLabel:'Unknown'}}} value="" onChange={change}/>));
  edit('input','202605');
  expect(host.querySelector('input')!.value).toBe('2026/05/__');
  expect(host.textContent).toContain('Unknown');
  expect(change).not.toHaveBeenCalled();
  edit('input','20260502');
  expect(change).toHaveBeenLastCalledWith('2026-04-30T00:00');
  edit('input','');
  expect(change).toHaveBeenLastCalledWith('');
});

it('synchronizes time picker toggling, keyboard dismissal and local time boundaries', () => {
  act(() => root.render(<DateInput model={{mode:'time',field:{min:new Date(2026,1,1,9,15),max:'21:30'}}} value="10:00"/>));
  const field = host.querySelector('input')!;
  const toggle = host.querySelector('button')!;
  expect(field.min).toBe('09:15');
  field.showPicker = vi.fn();
  click('input');
  expect(toggle.getAttribute('aria-pressed')).toBe('true');
  click('button');
  expect(toggle.getAttribute('aria-pressed')).toBe('false');
  click('button');
  act(() => { field.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})); });
  expect(toggle.getAttribute('aria-pressed')).toBe('false');
});

it('includes the latest step and values in scheduled pushes, skips busy forms and aborts in-flight work on teardown', async () => {
  vi.useFakeTimers();
  try {
    let finish!: () => void;
    const push = vi.fn<(_event:FormFlowPushEvent) => Promise<void>>(() => new Promise<void>(resolve => {finish = resolve;}));
    const model:FormFlowModel = {title:'Form',pushIntervalMs:200,onPush:push,loadingLabel:'Preparing',save:{},
      steps:[{id:'one',title:'Form',controls:[{id:'field',kind:'text',bind:'name'}]}]};
    const view = (name:string,loading = false,saving = false) => <FormFlow model={model} value={{name}} loading={loading} saving={saving}/>;
    const advance = (ms:number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
    act(() => root.render(view('first',true)));
    expect(host.querySelector('[role=status]')?.textContent).toContain('Preparing');
    await advance(200);
    expect(push).not.toHaveBeenCalled();
    act(() => root.render(view('first',false,true)));
    await advance(100);
    await advance(100);
    expect(host.querySelector('.form-flow__loading')).toBeNull();
    expect(push).not.toHaveBeenCalled();
    click('.form-flow__nav--next');
    expect(host.querySelector<HTMLButtonElement>('.form-flow__save')!.disabled).toBe(true);
    act(() => root.render(view('latest')));
    await advance(200);
    expect(push).toHaveBeenCalledWith(expect.objectContaining({stepId:'summary',stepIndex:1,value:{name:'latest'}}));
    const signal = push.mock.calls[0][0].signal!;
    expect(signal.aborted).toBe(false);
    await advance(400);
    expect(push).toHaveBeenCalledOnce();
    act(() => root.render(<FormFlow model={null} value={{}}/>));
    expect(signal.aborted).toBe(true);
    finish();
    await advance(400);
    expect(push).toHaveBeenCalledOnce();
  } finally { vi.useRealTimers(); }
});

it('binds selected menu labels and renders computed, boolean, range and empty summary values', () => {
  const change = vi.fn();
  const model:FormFlowModel = {title:'Review',deferPreparation:false,summary:{includeEmpty:false},steps:[
    {id:'one',title:'Profile',controls:[
      {id:'section',kind:'section',label:'Preferences',description:'Choice'},
      {id:'city',kind:'menu',label:'City',bind:'city',config:{kind:'select',trigger:{label:'Choose'},items:[
        {id:'a',kind:'radio',label:'Vienna'},{id:'b',kind:'radio',label:'Berlin',palette:'green',icon:'place'}]}},
      {id:'yes',kind:'checkbox',label:'Enabled',bind:'enabled'},
      {id:'no',kind:'static',summary:{value:() => false}},
      {id:'date',kind:'date',bind:'range',config:{model:{mode:'range'}}},
      {id:'empty',kind:'text',bind:'empty',label:'Unused'}
    ]}
  ]};
  const value = {city:'a',enabled:false,range:{startAt:'2026-03-01',endAt:'2026-03-05'}};
  function Editor() {
    const [current,update] = useState(value);
    return <FormFlow model={model} value={current} onChange={next => {update(next);change(next);}}/>;
  }
  act(() => root.render(<Editor/>));
  expect(host.querySelector('.form-flow__section-title p')?.textContent).toBe('Choice');
  click('.app-menu__trigger');
  act(() => document.querySelector<HTMLElement>('[data-guide-item="b"]')!.click());
  click('[type=checkbox]');
  expect(change).toHaveBeenLastCalledWith({...value,city:'b',enabled:true});
  click('.form-flow__nav--next');
  expect([...host.querySelectorAll('dd')].map(node => node.textContent)).toEqual(['Berlin','Yes','No','2026-03-01 – 2026-03-05']);
  click('.form-flow__nav--prev');
  expect(host.querySelector<HTMLInputElement>('[type=checkbox]')!.checked).toBe(true);
});

it('coordinates bound route and slots toggles with CSV fields without losing sibling values', () => {
  const change = vi.fn(), touch = vi.fn();
  const model:FormFlowModel = {title:'Route',layout:'grouped',deferPreparation:false,steps:[
    {id:'route',title:'Route',controls:[
      {id:'place',kind:'location',bind:'place',required:true,label:'Place'},
      {id:'stops',kind:'route',bind:'stops',enabledBind:'routeOn',valueFormat:'csv'},
      {id:'times',kind:'slots',bind:'times',enabledBind:'slotsOn',config:{model:{frequency:'Daily'}}}
    ]}
  ]};
  const initial = {routeOn:false,stops:'A, B',slotsOn:true,times:[{id:'slot-1',startAt:'2026-03-01T10:00'}]};
  act(() => root.render(<FormFlow model={model} value={initial} onChange={change} onTouched={touch}/>));
  edit('.location-input input','Dublin');
  click('.route-input__toggle');
  click('.route-input__open-btn');
  edit('.route-input-popup__row input',' C ');
  click('[aria-label="route.save.aria"]');
  click('.event-slots-enable-btn');
  expect(change).toHaveBeenLastCalledWith({place:'Dublin',routeOn:true,stops:'C, B',slotsOn:false,times:[]});
  expect(touch).toHaveBeenCalled();
  expect(initial.times).toHaveLength(1);
});

it('creates nested paths in custom fields, tracks disabled state and preserves accessory menu context', () => {
  const change = vi.fn(), action = vi.fn();
  const model:FormFlowModel = {title:'Profile',layout:'grouped',deferPreparation:false,header:false,allowMenuOverflow:true,steps:[
    {id:'one',title:'Profile',controls:[
      {id:'custom',kind:'tags',bind:'person.items[0].tags',valueFormat:'csv',description:'Tags',align:'end',
        accessory:{menu:{items:[{id:'help',context:'tags',label:'Help'}]}}},
      {id:'age',kind:'number',bind:'age',layout:'half'},
      {id:'bio',kind:'textarea',bind:'bio',rows:5}
    ]}
  ]};
  const view = (readOnly:boolean) => <FormFlow model={model} value={{}} readOnly={readOnly} onChange={change} onAction={action}
    renderers={{tags:({change,changeEnabled,disabled}) => <button type="button" className="tags" aria-disabled={disabled}
      onClick={() => {changeEnabled(false);change([' red ','blue','']);}}>Tags</button>}}/>;
  act(() => root.render(view(false)));
  click('.tags');
  edit('[type=number]','27');
  const textarea = host.querySelector('textarea')!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value')!.set!.call(textarea,'Notes');
    textarea.dispatchEvent(new Event('input',{bubbles:true}));
  });
  expect(change).toHaveBeenLastCalledWith({person:{items:[{tags:'red, blue'}]},age:27,bio:'Notes'});
  click('[data-guide-item="help"]');
  expect(action).toHaveBeenCalledWith(expect.objectContaining({context:'tags',value:['red','blue']}));
  act(() => root.render(view(true)));
  click('.tags');
  expect(change).toHaveBeenCalledTimes(3);
  expect(textarea.readOnly).toBe(true);
});

it('distinguishes horizontal page swipes from scrolls, cancelled gestures and media interaction', () => {
  const changed = vi.fn();
  const model:FormFlowModel = {title:'Media',layout:'carousel',deferPreparation:false,steps:[
    {id:'cover',title:'Cover',presentation:'media',chrome:'none',header:{imageCard:{id:'photo',title:'Profile'}},
      controls:[{id:'a',kind:'image-carousel',bind:'a',config:{presentation:'cover'}}]},
    {id:'slots',title:'Slots',wrapControlsOnMobile:true,header:{infoCard:{id:'tip',title:'Information'}},
      controls:[{id:'b',kind:'image-carousel',bind:'b',config:{slotCount:2}}]},
    {id:'last',title:'Last',header:{icon:'star',title:'Stars',imageUrl:'photo.png',subtitle:'Finish'},controls:[]}
  ]};
  act(() => root.render(<FormFlow model={model} value={{a:['a.jpg'],b:['b.jpg']}} onStepIndexChange={changed}/>));
  const touch = (type:string,x:number,y:number,selector = '.form-flow__stage') => act(() => {
    const point = {clientX:x,clientY:y};
    host.querySelector(selector)!.dispatchEvent(Object.assign(new Event(type,{bubbles:true}),{touches:[point],changedTouches:[point]}));
  });
  touch('touchstart',100,0,'.image-carousel__window');
  touch('touchend',0,0,'.image-carousel__window');
  touch('touchstart',100,0);
  touch('touchcancel',60,0);
  touch('touchend',0,0);
  touch('touchstart',100,0);
  touch('touchend',10,100);
  expect(changed).not.toHaveBeenCalled();
  touch('touchstart',100,0);
  touch('touchend',20,0);
  expect(changed).toHaveBeenLastCalledWith(1);
  expect(host.querySelector('.form-flow__step-header--info-card')).not.toBeNull();
  click('.form-flow__nav--next');
  expect(host.querySelector('.form-flow__step-header p')?.textContent).toBe('Finish');
});

it('forwards text-card menu selections through form actions without replacing the bound value', async () => {
  const action = vi.fn(), change = vi.fn();
  const model:FormFlowModel = {title:'Rates',layout:'grouped',deferPreparation:false,steps:[
    {id:'tiers',title:'Rates',controls:[{id:'choice',kind:'text-cards',bind:'plan',config:{items:[
      {id:'plus',title:'Plus',price:'12 EUR',menuItems:[{id:'choose',label:'Choose',context:'plus'}]},
      {id:'basic',title:'Basic',menuItems:[]}
    ]}}]}
  ]};
  const view = (disabled:boolean) => <FormFlow model={model} value={{plan:'basic'}} disabled={disabled} onAction={action} onChange={change}/>;
  await act(async () => root.render(view(false)));
  expect(host.textContent).toContain('12 EUR');
  click('.app-menu__trigger');
  act(() => document.querySelector<HTMLElement>('[data-guide-item="choose"]')!.click());
  expect(action).toHaveBeenCalledWith(expect.objectContaining({value:'basic',context:'plus'}));
  expect(change).not.toHaveBeenCalled();
  await act(async () => root.render(view(true)));
  expect(host.querySelector('.app-menu__trigger')).toBeNull();
});

it('ignores a stale clipboard denial after a newer paste succeeds', async () => {
  let reject!: (reason:Error) => void;
  const readText = vi.fn().mockReturnValueOnce(new Promise<string>((_,fail) => {reject = fail;})).mockResolvedValue('latest.org');
  const change = vi.fn();
  vi.stubGlobal('navigator',{clipboard:{readText}});
  try {
    act(() => root.render(<LinkInput value="" onChange={change}/>));
    click('[data-guide-item=paste]');
    await act(async () => {host.querySelector<HTMLButtonElement>('[data-guide-item=paste]')!.click();});
    await act(async () => reject(new Error('Denied')));
    expect(change).toHaveBeenCalledExactlyOnceWith('https://latest.org/');
    expect(host.querySelector('[role=alert]')).toBeNull();
  } finally {vi.unstubAllGlobals();}
});

it('does not re-emit normalized, text-locked, invalid or read-only links on blur', () => {
  const change = vi.fn(), touch = vi.fn();
  for (const props of [{value:'https://example.org/'},{value:'example.org',textReadOnly:true},
    {value:'ftp://example.org'},{value:'example.org',readOnly:true}]) {
    act(() => root.render(<LinkInput {...props} onChange={change} onBlur={touch}/>));
    const input = host.querySelector('input')!;
    act(() => {input.focus();input.blur();});
  }
  expect(touch).toHaveBeenCalledTimes(4);
  expect(change).not.toHaveBeenCalled();
});

it('opens a one-stop search and a direct two-stop route without any intermediate waypoints', () => {
  const open = vi.spyOn(window,'open').mockReturnValue(null);
  try {
    act(() => root.render(<RouteInput value={['Main square']}/>));
    expect(host.querySelector('.route-input__route-strip')?.getAttribute('aria-label')).toBe('1 stop');
    click('.route-input__map-btn');
    expect(open.mock.calls[0][0]).toBe('https://www.google.com/maps/search/?api=1&query=Main%20square');
    click('.route-input__open-btn');
    click('.route-input-popup__add-btn');
    edit('[data-route-index="1"] input','Zürich');
    click('.route-input-popup__main-map-btn');
    expect(open.mock.calls[1][0]).toBe('https://www.google.com/maps/dir/?api=1&travelmode=driving&origin=Main%20square&destination=Z%C3%BCrich');
  } finally {open.mockRestore();}
});

it('keeps focus on the moved route handle and ignores boundary and non-navigation key presses', () => {
  const change = vi.fn();
  act(() => root.render(<RouteInput value={['A','B']} onChange={change}/>));
  click('.route-input__open-btn');
  const handle = host.querySelectorAll<HTMLButtonElement>('.route-input-popup__drag-btn')[1];
  handle.focus();
  function key(key:string) {
    const event = new KeyboardEvent('keydown',{bubbles:true,cancelable:true,key});
    act(() => {handle.dispatchEvent(event);});
    return event.defaultPrevented;
  }
  expect(key('ArrowRight')).toBe(false);
  expect(key('ArrowDown')).toBe(true);
  expect(host.querySelector('input')?.value).toBe('A');
  expect(key('ArrowUp')).toBe(true);
  expect(key('ArrowUp')).toBe(true);
  expect(document.activeElement).toBe(handle);
  click('[data-guide-control=route-save]');
  expect(change).toHaveBeenCalledExactlyOnceWith(['B','A']);
});

it('does not mix native and touch reordering or accept targets outside the route list', () => {
  const change = vi.fn();
  act(() => root.render(<RouteInput value={['A','B']} onChange={change}/>));
  click('.route-input__open-btn');
  const handle = host.querySelector<HTMLButtonElement>('.route-input-popup__drag-btn')!;
  const capture = vi.fn();
  handle.setPointerCapture = capture;
  const original = Object.getOwnPropertyDescriptor(document,'elementFromPoint');
  const outside = document.createElement('div');
  outside.dataset.routeIndex = '1';
  const hit = vi.fn(() => outside);
  Object.defineProperty(document,'elementFromPoint',{configurable:true,value:hit});
  const send = (type:string,pointerId:number,pointerType='touch') => {
    const event = Object.assign(new Event(type,{bubbles:true,cancelable:true}),{pointerId,pointerType,dataTransfer:{}});
    act(() => {handle.dispatchEvent(event);});
    return event.defaultPrevented;
  };
  try {
    expect(send('dragover',1)).toBe(false);
    send('pointerdown',1,'mouse');
    expect(capture).not.toHaveBeenCalled();
    send('pointerdown',2);
    send('pointerdown',3);
    send('pointermove',3);
    expect(hit).not.toHaveBeenCalled();
    expect(capture).toHaveBeenCalledExactlyOnceWith(2);
    expect(send('dragstart',2)).toBe(true);
    send('pointermove',2);
    send('pointerup',2);
    expect(hit).toHaveBeenCalledTimes(2);
    expect(host.querySelector('input')?.value).toBe('A');
    expect(host.querySelector<HTMLButtonElement>('[data-guide-control=route-save]')?.disabled).toBe(true);
    expect(change).not.toHaveBeenCalled();
  } finally {
    if (original) Object.defineProperty(document,'elementFromPoint',original);
    else Reflect.deleteProperty(document,'elementFromPoint');
  }
});

it('starts a new schedule at the first offered frequency and requires a time before saving', () => {
  const change = vi.fn(), frequencyChange = vi.fn();
  act(() => root.render(<SlotsInput value={[]} onChange={change} config={{frequency:'Monthly',
    frequencyOptions:['One-time','Daily','Weekly'],startAtIso:'2026-03-20T08:30',frequencyChange}}/>));
  click('[aria-label="slots.base.add.aria"]');
  expect(host.querySelector('select')?.value).toBe('Daily');
  const time = host.querySelector<HTMLInputElement>('[type=time]')!;
  act(() => time.focus());
  edit('[type=time]','');
  act(() => time.blur());
  expect(host.querySelector<HTMLButtonElement>('[data-guide-control=save]')?.disabled).toBe(true);
  click('[data-guide-control=save]');
  expect(change).not.toHaveBeenCalled();
  selectOption('select','Weekly');
  expect(host.querySelector('input')?.value).toBe('08:30');
  click('[data-guide-control=save]');
  expect(frequencyChange).toHaveBeenCalledExactlyOnceWith('Weekly');
  expect(change).toHaveBeenCalledExactlyOnceWith([expect.objectContaining({startAt:'2026-03-20T08:30'})]);
});

it('offers a custom date if all supplied recurring options are filtered out', () => {
  vi.useFakeTimers({toFake:['Date']});
  vi.setSystemTime(new Date(2026,4,12,8,45));
  try {
    act(() => root.render(<SlotsInput value={[]} config={{frequency:'Daily',frequencyOptions:['One-time']}}/>));
    click('[aria-label="slots.base.add.aria"]');
    expect(host.querySelector('select')?.value).toBe('Custom');
    expect(host.querySelector('input')?.value).toBe('2026-05-12T08:45');
  } finally {vi.useRealTimers();}
});

it('preserves a standalone frequency missing from the current choices and opens it from the visible editor', () => {
  const scheduleChange = vi.fn();
  act(() => root.render(<SlotsInput value={[]} config={{frequency:'Quarterly',scheduleOnly:true,
    startAtIso:'2026-01-03T08:45',frequencyOptions:['Daily'],scheduleChange}}/>));
  click('[aria-label="slots.base.add.aria"]');
  expect(Array.from(host.querySelectorAll('option'),option => option.value)).toEqual(['Quarterly','Daily']);
  expect(host.querySelector('select')?.disabled).toBe(false);
  click('[data-guide-control=save]');
  expect(scheduleChange).toHaveBeenCalledExactlyOnceWith({frequency:'Quarterly',startAtIso:new Date(2026,0,3,8,45).toISOString()});
});

it('keeps the existing frequency locked, skips closed slots, and updates only the selected open slot', () => {
  const other = {id:'slot-1',startAt:'2026-03-20T08:30'};
  const slots = [{id:'old',closed:true,startAt:''},other,{id:'slot-2',startAt:'2026-03-20T10:00'}];
  const change = vi.fn(), override = vi.fn();
  act(() => root.render(<SlotsInput value={slots} onChange={change} onOverrideSelect={override}
    config={{frequency:'Daily',frequencyOptions:['Weekly'],normalizeTemplates:items => [...items]}}/>));
  const buttons = host.querySelectorAll<HTMLButtonElement>('.app-menu__trigger');
  expect(buttons).toHaveLength(2);
  act(() => buttons[1].click());
  expect(document.querySelector('[data-guide-item=override] .app-menu__counter')).toBeNull();
  act(() => document.querySelector<HTMLElement>('[data-guide-item=edit]')!.click());
  expect(host.querySelector('select')?.disabled).toBe(true);
  expect(host.querySelector('select')?.value).toBe('Daily');
  edit('[type=time]','11:30');
  click('[data-guide-control=save]');
  expect(change).toHaveBeenCalledExactlyOnceWith([other,{id:'slot-2',startAt:'2026-03-20T11:30'}]);
  expect(override).not.toHaveBeenCalled();
});

it('renders individual empty labels, missing markers and the original value of an unknown menu entry on direct review', () => {
  const save = vi.fn();
  const model:FormFlowModel = {title:'Account',deferPreparation:false,save:{label:'Submit'},summary:{emptyLabel:'No value'},steps:[
    {id:'details',title:'Details',controls:[
      {id:'username',kind:'text',required:true,bind:'name',summary:{emptyLabel:'Enter a name'}},
      {id:'custom',kind:'menu',bind:'previous'},
      {id:'extra',kind:'text',bind:'extra'},
      {id:'none',kind:'static',summary:{hidden:true}}
    ]}
  ]};
  act(() => root.render(<FormFlow model={model} value={{previous:'Former choice'}} stepIndex={1} onSave={save}/>));
  expect(host.querySelector('.form-flow__slide--summary.is-missing .form-flow__summary-panel.is-missing')).not.toBeNull();
  expect(Array.from(host.querySelectorAll('dd'),node => node.textContent)).toEqual(['Enter a name','Former choice','No value']);
  expect(host.querySelectorAll('.is-empty')).toHaveLength(2);
  expect(host.querySelector<HTMLButtonElement>('.form-flow__save.is-missing')?.disabled).toBe(true);
  click('.form-flow__save');
  expect(save).not.toHaveBeenCalled();
});

it('uses the first labelled menu selection for its trigger and all labelled selections on review', () => {
  const model:FormFlowModel = {title:'Options',deferPreparation:false,steps:[
    {id:'step',title:'Languages',header:{icon:'language'},controls:[
      {id:'languages',kind:'menu',bind:'codes',config:{kind:'select',trigger:{label:'Choose'},items:[
        {id:'legacy',kind:'checkbox'},{id:'en',kind:'checkbox',label:'English'},{id:'hu',kind:'checkbox',label:'Hungarian'}
      ]}},
      {id:'note',kind:'static',label:'Notes',bind:'note',summary:{emptyLabel:'Add notes'}},
      {id:'review',kind:'review',bind:'review'}
    ]}
  ]};
  act(() => root.render(<FormFlow model={model} value={{codes:['legacy','en','hu']}}/>));
  expect(host.querySelector('.app-menu__trigger-label')?.textContent).toBe('English');
  expect(host.querySelector('.form-flow__step-header h3')?.textContent).toBe('Languages');
  expect(host.querySelector('.form-flow__static h4')?.textContent).toBe('Notes');
  expect(Array.from(host.querySelectorAll('.form-flow__static p'),node => node.textContent)).toEqual(['Add notes','not.set']);
  click('.form-flow__nav--next');
  expect(host.querySelector('dd')?.textContent).toBe('English, Hungarian');
});

it('retains the configured enablement handlers for independent route and slot fields and renders unbadged tables', () => {
  const onEnabledChange = vi.fn(), enabledChange = vi.fn();
  const model:FormFlowModel = {title:'Options',layout:'grouped',deferPreparation:false,steps:[
    {id:'route',title:'Route',controls:[
      {id:'route',kind:'route',bind:'route',config:{model:{enabled:false,onEnabledChange}}},
      {id:'slots',kind:'slots',bind:'slots',config:{model:{enabled:false,enabledChange}}},
      {id:'price',kind:'table',config:{rows:[{label:'Total',value:'Free'}]}},
      {id:'pending',kind:'table'}
    ]}
  ]};
  act(() => root.render(<FormFlow model={model} value={{}}/>));
  click('.route-input__toggle');
  click('.event-slots-enable-btn');
  expect(onEnabledChange).toHaveBeenCalledExactlyOnceWith(true);
  expect(enabledChange).toHaveBeenCalledExactlyOnceWith(true);
  expect(host.querySelector('td')?.textContent).toBe('Free');
  expect(host.querySelector('.form-flow__table-badge')).toBeNull();
  expect(host.querySelectorAll('table')).toHaveLength(2);
});

it('keeps the active page on duplicate, invalid, busy and disabled swipe requests, but still allows backward navigation', () => {
  const changed = vi.fn(), push = vi.fn();
  const model:FormFlowModel = {title:'Checkout',deferPreparation:false,loadingLabel:'Please wait',onPush:push,steps:[
    {id:'basket',title:'Items',controls:[]},
    {id:'pay',title:'Billing',controls:[{id:'payment',kind:'text',bind:'payment',required:true}]}
  ]};
  function render(stepIndex:number,loading=false,disabled=false) {
    act(() => root.render(<FormFlow model={model} value={{}} loading={loading} disabled={disabled}
      stepIndex={stepIndex} onStepIndexChange={changed}/>));
  }
  function swipe(from:number,to:number) {
    const stage = host.querySelector('.form-flow__stage')!;
    for (const [type,x] of [['touchstart',from],['touchend',to]] as const) {
      const touch = {clientX:x,clientY:20};
      act(() => {stage.dispatchEvent(Object.assign(new Event(type,{bubbles:true}),{touches:[touch],changedTouches:[touch]}));});
    }
  }
  render(0);
  click('.form-flow__dots [aria-current=step]');
  swipe(0,120);
  render(0,true);
  expect(host.querySelector('[role=status]')?.textContent).toBe('Please wait');
  swipe(120,0);
  render(0,false,true);
  swipe(120,0);
  render(2);
  swipe(120,0);
  render(1);
  swipe(120,0);
  expect(changed).not.toHaveBeenCalled();
  swipe(0,120);
  expect(changed).toHaveBeenCalledExactlyOnceWith(0);
  expect(push).not.toHaveBeenCalled();
});

it('does not apply pending custom edits after the form is locked or let an unbound menu replace form data', () => {
  const changed = vi.fn();
  const model:FormFlowModel = {title:'Edit',deferPreparation:false,steps:[{id:'one',title:'Details',controls:[
    {id:'name',kind:'custom',bind:'name'}, {id:'actions',kind:'menu'}
  ]}]};
  let edit!: (value:string) => void;
  const render = (readOnly:boolean) => act(() => root.render(<FormFlow model={model} value={{name:'Initial'}}
    readOnly={readOnly} onChange={changed} renderers={{
      custom:({change,disabled}) => {if (!disabled) edit = change; return null;},
      menu:({change}) => <button type="button" className="more" onClick={() => change('details')}>More</button>
    }}/>));
  render(false);
  click('.more');
  render(true);
  act(() => edit('Stale'));
  expect(changed).not.toHaveBeenCalled();
});

it('forwards a nested text-card menu action with the selected child context', async () => {
  const action = vi.fn();
  const model:FormFlowModel = {title:'Pricing',deferPreparation:false,steps:[{id:'tiers',title:'Tiers',controls:[
    {id:'plan',kind:'text-cards',bind:'plan',config:{items:[{id:'pro',title:'Pro',menuItems:[
      {id:'subscribe',label:'Subscribe',items:[{id:'monthly',label:'Monthly',context:{plan:'pro',months:1}}]}
    ]}]}}
  ]}]};
  await act(async () => root.render(<FormFlow model={model} value={{plan:'basic'}} onAction={action}/>));
  click('.app-menu__trigger');
  act(() => document.querySelector<HTMLElement>('[data-guide-item=subscribe]')!.click());
  expect(action).not.toHaveBeenCalled();
  act(() => document.querySelector<HTMLElement>('[data-guide-item=monthly]')!.click());
  expect(action).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
    value:'basic',context:{plan:'pro',months:1},sourceEvent:expect.objectContaining({id:'monthly'})
  }));
});

it('uses the default loading message when the host has not customized it', () => {
  const model:FormFlowModel = {title:'Settings',steps:[]};
  act(() => root.render(<FormFlow loading model={model} value={{}}/>));
  expect(host.querySelector('[aria-busy=true] [role=status]')?.textContent).toBe('loading');
  expect(host.querySelector('.form-flow__empty')).toBeNull();
});

it('trims unsupported manually entered URLs on blur without adding a second scheme', () => {
  const change = vi.fn();
  act(() => root.render(<LinkInput value="  ftp://files.org  " onChange={change}/>));
  const field = host.querySelector('input')!;
  act(() => {field.focus();field.blur();});
  expect(change).toHaveBeenCalledExactlyOnceWith('ftp://files.org');
});

it('recovers the current local time after clearing a custom date and switching to a recurring schedule without an anchor', () => {
  vi.useFakeTimers({toFake:['Date']});
  vi.setSystemTime(new Date(2026,6,16,10,35));
  try {
    const changed = vi.fn();
    act(() => root.render(<SlotsInput value={[]} onChange={changed} config={{frequency:'Custom',frequencyOptions:['Custom','Daily']}}/>));
    click('[aria-label="slots.base.add.aria"]');
    edit('[type=datetime-local]','');
    expect(host.querySelector<HTMLButtonElement>('[data-guide-control=save]')?.disabled).toBe(true);
    selectOption('[data-guide-field=frequency] select','Daily');
    expect(host.querySelector('input')?.value).toBe('10:35');
    click('[data-guide-control=save]');
    expect(changed).toHaveBeenCalledExactlyOnceWith([expect.objectContaining({startAt:'2026-07-16T10:35'})]);
  } finally {vi.useRealTimers();}
});
