import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { GUIDE_CONTEXT, UI_IMAGE_UPLOAD, UI_TRANSLATIONS, type FormFlowModel } from '@fssrepository/myscoutee-components';
import { FormFlowComponent } from './form-flow.component';

describe('Form flow interactions', () => {
  beforeEach(() => {
    vi.stubGlobal('innerWidth',1080);
    vi.stubGlobal('matchMedia',() => ({matches:false,addEventListener() {},removeEventListener() {},addListener() {},removeListener() {}}));
    vi.stubGlobal('ResizeObserver',class {observe() {} disconnect() {}});
    TestBed.configureTestingModule({providers:[
      {provide:GUIDE_CONTEXT,useValue:{popupOpen:() => false}},
      {provide:UI_IMAGE_UPLOAD,useValue:{uploadImage:vi.fn()}}
    ]});
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  function setup(model:Omit<FormFlowModel,'title'>, value:unknown = {}) {
    const fixture = TestBed.createComponent(FormFlowComponent);
    const form = fixture.componentInstance;
    const change = vi.fn(), touched = vi.fn(), save = vi.fn(), action = vi.fn(), percent = vi.fn();
    form.registerOnChange(change);
    form.registerOnTouched(touched);
    form.save.subscribe(save);
    form.action.subscribe(action);
    form.percent.subscribe(percent);
    fixture.componentRef.setInput('model',{title:'Account',deferPreparation:false,...model});
    form.writeValue(value);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const get = (selector:string) => host.querySelector<HTMLElement>(selector)!;
    const click = (selector:string) => {get(selector).click();fixture.detectChanges();};
    function edit(selector:string, text:string) {
      const field = host.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector)!;
      field.value = text;
      field.dispatchEvent(new Event('input',{bubbles:true}));
      fixture.detectChanges();
    }
    function output(selector:string,event:string,value:unknown) {
      fixture.debugElement.query(By.css(selector)).triggerEventHandler(event,value);
      fixture.detectChanges();
    }
    return {fixture,form,change,touched,save,action,percent,host,get,click,edit,output};
  }

  it('switches between personal details, an empty step and the final summary while saving the edited draft', async () => {
    const {fixture,host,get,click,edit,save,touched} = setup({
      subtitle:'Your profile',summary:{title:'Verify',subtitle:'Before continuing',icon:'preview',emptyLabel:'None'},
      save:{ariaLabel:'Submit changes'},steps:[
        {id:'details',title:'Details',icon:'person',controls:[
          {id:'agree',kind:'checkbox',bind:'agree',required:true,label:'Consent'},
          {id:'notes',kind:'textarea',bind:'notes',label:'Notes',maxLength:40,description:'Optional'},
          {id:'birthday',kind:'static',bind:'days',summary:{emptyLabel:'No dates'}}
        ]},
        {id:'other',title:'Other',controls:[]}
      ]
    },{agree:false,days:[]});
    await fixture.whenStable();
    expect(get('.form-flow__title-block p').textContent).toBe('Your profile');
    expect(get('.form-flow__summary-panel dd').textContent).toBe('No');
    expect(get('.form-flow__static p').textContent).toBe('No dates');
    expect(get('.form-flow__control-description').textContent).toContain('Optional');
    expect(get('.form-flow__summary-empty').textContent).toBe('None');
    expect(get('.form-flow__summary-panel small')).toBeTruthy();
    click('.form-flow__dots [aria-label=Details]');
    expect(touched).not.toHaveBeenCalled();
    click('[type=checkbox]');
    edit('textarea','Local');
    expect(get('.form-flow__summary-panel dd').textContent).toBe('Yes');
    expect(get('[data-control-id=notes] small').textContent).toBe('5/40');
    click('.form-flow__dots [aria-label=Other]');
    expect(get('h2').textContent).toBe('Other');
    click('.form-flow__nav--prev');
    expect(get('h2').textContent).toBe('Details');
    click('.form-flow__dots [aria-label=Verify]');
    expect(get('h2').textContent).toBe('Verify');
    expect(get('.form-flow__title-block p').textContent).toBe('Before continuing');
    expect(host.querySelector('.form-flow__slide--summary.is-active')).not.toBeNull();
    click('[aria-label="Submit changes"]');
    expect(save).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      value:{agree:true,days:[],notes:'Local'},stepId:'summary',stepIndex:2,sourceEvent:expect.any(MouseEvent)
    }));
  });

  it('saves the actual step without a summary, writes nested arrays immutably, and coalesces completion events', async () => {
    const initial = {country:'AT'};
    const {fixture,edit,click,change,save,form,percent,get} = setup({
      summary:{enabled:false},save:{label:'Confirm'},steps:[{id:'home',title:'Home',controls:[
        {id:'street',kind:'text',bind:['addresses',0],required:true},
        {id:'number',kind:'number',bind:'number',min:1,max:4,step:1,validationError:'  Not verified  '}
      ]}]
    },initial);
    await fixture.whenStable();
    expect(get('[role=alert]').textContent?.trim()).toBe('Not verified');
    expect(percent).toHaveBeenLastCalledWith(0);
    edit('[type=text]','West');
    edit('[type=number]','3');
    await Promise.resolve();
    expect(percent.mock.calls).toEqual([[0],[100]]);
    const value = {country:'AT',addresses:['West'],number:3};
    expect(initial).toEqual({country:'AT'});
    expect(change).toHaveBeenLastCalledWith(value);
    click('.form-flow__save');
    expect(save).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({stepId:'home',stepIndex:0,value}));
    form.writeValue(initial);
    form.writeValue(value);
    await Promise.resolve();
    expect(percent).toHaveBeenCalledTimes(2);
  });

  it('round-trips CSV choices, forwards actions from accessories and tables, and preserves unrelated fields', async () => {
    const {fixture,host,get,output,click,action,change} = setup({steps:[{id:'options',title:'Options',controls:[
      {id:'heading',kind:'section',label:'Plans',description:'Select a plan'},
      {id:'plans',kind:'menu',label:'Options',bind:'plans',valueFormat:'csv',required:true,
        config:{kind:'select',trigger:{label:'Basic'},items:[
          {id:'split',kind:'divider'},{id:'a',label:'Basic',value:'a'},{id:'b',label:'Plus',value:'b'}
        ]}},
      {id:'charges',kind:'table',config:{rows:[
        {label:'Price',value:'Paid'},
        {id:'status',label:'Status',value:'Expired',icon:'warning',palette:'danger',badgeTone:'danger',
          actions:[{id:'retry',label:'Retry',context:42}]}
      ]}},
      {id:'email',kind:'text',bind:'email',accessory:{menu:{items:[{id:'send',label:'Send',context:'invite'}]}}},
      {id:'help',kind:'menu',config:{items:[{id:'contact',label:'Contact'}]}}
    ]}]},{plans:'a, b',email:'work'});
    await fixture.whenStable();
    expect(get('.form-flow__section-title p').textContent).toBe('Select a plan');
    expect(get('.form-flow__summary-panel dd').textContent).toBe('Basic, Plus');
    expect(get('.form-flow__table-badge--danger').textContent).toContain('Expired');
    expect(host.querySelectorAll('tr')).toHaveLength(2);
    output('[data-control-id=plans] app-menu','ngModelChange',['b','a',' ']);
    expect(change).toHaveBeenLastCalledWith({plans:'b, a',email:'work'});
    click('[data-guide-item=retry]');
    click('[data-guide-item=send]');
    click('[data-guide-item=contact]');
    expect(action.mock.calls.map(([event]) => [event.control.id,event.sourceEvent.id,event.context])).toEqual([
      ['charges','retry',42],['email','send','invite'],['help','contact',undefined]
    ]);
    expect(change).toHaveBeenCalledOnce();
    output('[data-control-id=plans] app-menu','ngModelChange',[]);
    expect(get('.form-flow__menu').textContent).not.toContain('Basic');
  });

  it('supports independent group menus for a bound setting and an unbound action', async () => {
    const {fixture,output,click,action,change,host} = setup({layout:'grouped',steps:[
      {id:'filters',title:'Rooms',icon:'home',headerControl:{
        id:'type',kind:'menu',bind:'type',guideFieldId:'choice',config:{items:[{id:'suite',label:'Suite'}]}
      },controls:[]},
      {id:'help',title:'Help',headerControl:{
        id:'tools',kind:'menu',guideFieldId:'tools',config:{items:[{id:'guide',label:'Read',context:'guide'}]}
      },controls:[]}
    ]},{type:'single'});
    await fixture.whenStable();
    output('[data-guide-field=choice]','ngModelChange','suite');
    expect(change).toHaveBeenLastCalledWith({type:'suite'});
    click('[data-guide-item=guide]');
    expect(action).toHaveBeenLastCalledWith(expect.objectContaining({context:'guide',value:{type:'suite'}}));
    expect(change).toHaveBeenCalledOnce();
    expect(host.querySelector('footer')).toBeNull();
    fixture.componentRef.setInput('disabled',true);
    fixture.detectChanges();
    expect(host.querySelector<HTMLButtonElement>('[data-guide-item=guide]')?.disabled).toBe(true);
    output('[data-guide-field=choice]','ngModelChange','single');
    expect(change).toHaveBeenCalledOnce();
  });

  it('passes child location, date and link edits through their form bindings', async () => {
    const {fixture,output,change,host} = setup({layout:'grouped',steps:[{id:'dest',title:'Destination',controls:[
      {id:'where',bind:'trip.place',kind:'location',config:{model:{label:'Meeting point'}}},
      {id:'website',bind:'trip.site',kind:'link',config:{model:{label:'Plan',placeholder:'URL',maxLength:256}}},
      {id:'dates',bind:'trip.range',kind:'date',config:{model:{mode:'range'}}}
    ]}]});
    await fixture.whenStable();
    expect(host.querySelector('app-location-input')?.textContent).toContain('Meeting point');
    expect(host.querySelector<HTMLInputElement>('app-link-input input')?.maxLength).toBe(256);
    const range = {startAt:'2026-03-01',endAt:'2026-03-04',precision:'date'};
    output('app-location-input','ngModelChange','Vienna');
    output('app-link-input','ngModelChange','https://example.org/');
    output('app-date-input','ngModelChange',range);
    expect(change).toHaveBeenLastCalledWith({trip:{place:'Vienna',site:'https://example.org/',range}});
  });

  function setupMedia() {
    return setup({layout:'grouped',steps:[{id:'media',title:'Media',controls:[
      {id:'cover',bind:'cover',kind:'image-carousel',label:'Cover',required:true,config:{presentation:'cover'}},
      {id:'photos',bind:'photos',kind:'image-carousel',config:{
        slotCount:3,slotImageVariant:'large',presentation:'editor',uploadEntityId:'album',uploadOwnerId:'5',ariaLabel:'Album'
      }},
      {id:'extras',bind:'extras',kind:'image-carousel'}
    ]}]},{cover:['/a.webp',null,' '],photos:[]});
  }

  it('keeps the normalized cover and editor inputs separate while disabling the form', () => {
    const {fixture,form} = setupMedia();
    const gallery = fixture.debugElement.query(By.css('app-image-gallery')).componentInstance;
    const editor = fixture.debugElement.query(By.css('[data-control-id=photos] app-image-carousel')).componentInstance;
    expect(gallery.images).toEqual(['/a.webp']);
    const first = gallery.images;
    expect(editor.presentation).toBe('editor');
    expect(editor.slotCount).toBe(3);
    form.setDisabledState(true);
    fixture.detectChanges();
    expect(gallery.images).toBe(first);
    expect(gallery.readOnly).toBe(true);
    form.setDisabledState(false);
    fixture.detectChanges();
    expect(gallery.readOnly).toBe(false);
    expect(TestBed.inject(UI_IMAGE_UPLOAD).uploadImage).not.toHaveBeenCalled();
  });

  it('switches the editor to mobile slots and accepts both image arrays without uploading', () => {
    const {fixture,change,output,host} = setupMedia();
    vi.stubGlobal('innerWidth',400);
    window.dispatchEvent(new Event('resize'));
    fixture.detectChanges();
    const editor = fixture.debugElement.query(By.css('[data-control-id=photos] app-image-carousel')).componentInstance;
    expect(editor.presentation).toBe('slots');
    expect(host.querySelectorAll('app-image-carousel')).toHaveLength(3);
    output('app-image-gallery','imagesChange',['/b.webp']);
    output('[data-control-id=photos] app-image-carousel','ngModelChange',['/c.webp']);
    expect(change).toHaveBeenLastCalledWith({cover:['/b.webp'],photos:['/c.webp']});
    expect(TestBed.inject(UI_IMAGE_UPLOAD).uploadImage).not.toHaveBeenCalled();
  });

  it('renders empty grouped forms without a submit control', () => {
    const {host} = setup({layout:'grouped',steps:[],save:{}});
    expect(host.querySelector('.form-flow__empty')).not.toBeNull();
    expect(host.querySelector('.form-flow__save')).toBeNull();
  });

  it('uses the card title for accessibility and keeps progress visible on card-led carousel steps', () => {
    const {host,get,click} = setup({layout:'carousel',steps:[
      {id:'one',title:'Image',header:{imageCard:{id:'pic',title:'Sunset'}},controls:[]},
      {id:'two',title:'Info',header:{title:'Read first',infoCard:{id:'info',title:'Read'}},controls:[]},
      {id:'three',title:'More',header:{icon:'map',subtitle:'The venue',imageUrl:'/place.png'},controls:[]},
      {id:'four',title:'Last',header:{title:'Terms'},controls:[]}
    ]});
    expect(get('#form-flow-step-one').textContent?.trim()).toBe('Image');
    expect(get('#form-flow-step-two').textContent?.trim()).toBe('Read first');
    expect(get('#form-flow-step-three').textContent?.trim()).toBe('More');
    expect(get('[data-step-id=three] .form-flow__step-header p').textContent).toBe('The venue');
    expect(host.querySelectorAll('.form-flow__step-header--card')).toHaveLength(2);
    expect(get('.form-flow__carousel-progress-slot .form-flow__counter').textContent).toContain('1 / 5');
    click('.form-flow__nav--next');
    expect(get('.form-flow__carousel-progress-slot .form-flow__counter').textContent).toContain('2 / 5');
    click('.form-flow__nav--prev');
    expect(get('.form-flow__carousel-progress-slot .form-flow__counter').textContent).toContain('1 / 5');
  });

  it('only blocks a forward horizontal gesture while the active carousel step is incomplete', () => {
    const {get,edit,click} = setup({layout:'carousel',steps:[
      {id:'first',title:'First',controls:[{id:'who',kind:'text',bind:'who',required:true}]}
    ]});
    const body = get('main');
    function touch(type:string,x?:number,y = 100) {
      const event = new Event('touch'+type,{cancelable:true,bubbles:true});
      Object.defineProperty(event,'touches',{value:{item:() => x == null ? null : {clientX:x,clientY:y}}});
      body.dispatchEvent(event);
      return event.defaultPrevented;
    }
    function wheel(deltaX:number,deltaY = 0) {
      return !body.dispatchEvent(new WheelEvent('wheel',{deltaX,deltaY,cancelable:true,bubbles:true}));
    }
    expect(get('.form-flow__step-badge.is-missing').textContent).toContain('priority_high');
    touch('start');
    expect(touch('move',40)).toBe(false);
    touch('start',100);
    expect(touch('move')).toBe(false);
    expect(touch('move',97)).toBe(false);
    expect(touch('move',80,70)).toBe(false);
    expect(touch('move',140)).toBe(false);
    expect(touch('move',50)).toBe(true);
    touch('cancel');
    expect(touch('move',45)).toBe(false);
    expect(wheel(-40)).toBe(false);
    expect(wheel(15,100)).toBe(false);
    expect(wheel(40)).toBe(true);
    edit('input','Alice');
    expect(get('.form-flow__step-badge.is-complete').textContent).toContain('check');
    touch('start',100);
    expect(touch('move',20)).toBe(false);
    touch('end');
    expect(wheel(40)).toBe(false);
    click('.form-flow__nav--next');
    expect(get('.form-flow__slide--summary').classList.contains('is-active')).toBe(true);
  });

  it('tracks the nearest mobile slide and ignores ordinary desktop scrolling after a resize', () => {
    vi.stubGlobal('innerWidth',390);
    const {fixture,get,touched} = setup({steps:[
      {id:'one',title:'One',controls:[]},{id:'two',title:'Two',controls:[]}
    ]});
    const body = get('main');
    body.querySelectorAll('.form-flow__slide').forEach((slide,index) =>
      Object.defineProperty(slide,'offsetLeft',{value:index*320}));
    const scroll = (x:number) => {
      body.scrollLeft = x;
      body.dispatchEvent(new Event('scroll'));
      fixture.detectChanges();
    };
    expect(body.classList.contains('form-flow__body--mobile')).toBe(true);
    scroll(20);
    expect(touched).not.toHaveBeenCalled();
    scroll(298);
    expect(get('h2').textContent).toBe('Two');
    vi.stubGlobal('innerWidth',1100);
    window.dispatchEvent(new Event('resize'));
    fixture.detectChanges();
    expect(body.classList.contains('form-flow__body--mobile')).toBe(false);
    expect(body.scrollLeft).toBe(0);
    scroll(0);
    expect(get('h2').textContent).toBe('Two');
    expect(touched).toHaveBeenCalledOnce();
  });

  it('pushes the current draft and step, skips busy forms and aborts the last pending push on destroy', async () => {
    vi.useFakeTimers({toFake:['setTimeout','clearTimeout']});
    const aborted = vi.fn();
    const onPush = vi.fn().mockResolvedValueOnce(undefined).mockImplementationOnce(({signal}) =>
      new Promise<void>(resolve => signal.addEventListener('abort',() => {aborted();resolve();})));
    const {fixture,click,edit} = setup({pushIntervalMs:100,onPush,steps:[
      {id:'first',title:'First',controls:[{id:'who',kind:'text',bind:'who'}]}
    ]});
    edit('input','Amy');
    await vi.advanceTimersByTimeAsync(100);
    expect(onPush).toHaveBeenCalledWith(expect.objectContaining({stepId:'first',stepIndex:0,value:{who:'Amy'}}));
    for (const busy of ['loading','saving']) {
      fixture.componentRef.setInput(busy,true);
      fixture.detectChanges();
      await vi.advanceTimersByTimeAsync(200);
      fixture.componentRef.setInput(busy,false);
      fixture.detectChanges();
    }
    expect(onPush).toHaveBeenCalledOnce();
    click('.form-flow__nav--next');
    await vi.advanceTimersByTimeAsync(300);
    expect(onPush).toHaveBeenCalledTimes(2);
    expect(onPush).toHaveBeenLastCalledWith(expect.objectContaining({stepId:'summary',stepIndex:1,value:{who:'Amy'}}));
    fixture.destroy();
    expect(aborted).toHaveBeenCalledOnce();
  });

  it('keeps the original source event when a text card opens an action', () => {
    const item = {id:'choose',label:'Choose',context:{role:'annual'}};
    const {action,change,output} = setup({layout:'grouped',steps:[{id:'billing',title:'Billing',controls:[
      {id:'offers',kind:'text-cards',bind:'plan',config:{items:[{id:'annual',title:'Annual',menuItems:[item]}]}}
    ]}]},{plan:'monthly'});
    const event = {id:'choose',item,context:item.context,sourceEvent:new Event('click')};
    output('app-text-cards-input','menuSelect',event);
    expect(action).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({value:'monthly',context:item.context,sourceEvent:event}));
    expect(change).not.toHaveBeenCalled();
  });

  it('edits a scalar draft directly without wrapping it in an invented object property', async () => {
    const {fixture,host,change,touched,edit} = setup({
      layout:'grouped',steps:[{id:'one',title:'One',controls:[
        {id:'label',kind:'text',label:'Name',validationError:value => value === 'Taken' ? '  Duplicate  ' : null}
      ]}]
    },'Initial');
    await fixture.whenStable();
    expect(host.querySelector('input')?.value).toBe('Initial');
    edit('input','Taken');
    expect(host.querySelector('[role=alert]')?.textContent?.trim()).toBe('Duplicate');
    edit('input','Available');
    expect(host.querySelector('[role=alert]')).toBeNull();
    expect(change.mock.calls).toEqual([['Taken'],['Available']]);
    expect(touched).toHaveBeenCalledTimes(2);
  });

  it('prevents a stale save event on an incomplete step and saves the restored numeric field as a number', async () => {
    const {fixture,get,form,save,change,edit,click} = setup({
      save:{label:'Apply'},summary:{enabled:false},steps:[{id:'count',title:'Count',controls:[
        {id:'count',bind:'count',kind:'number',label:'Guests',required:true}
      ]}]
    },{count:''});
    await fixture.whenStable();
    const button = get('.form-flow__save') as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    button.dispatchEvent(new MouseEvent('click',{bubbles:true}));
    expect(save).not.toHaveBeenCalled();
    form.writeValue({count:'12'});
    fixture.detectChanges();
    await fixture.whenStable();
    expect((get('input') as HTMLInputElement).value).toBe('12');
    edit('input','14');
    expect(change).toHaveBeenLastCalledWith({count:14});
    click('.form-flow__save');
    expect(save).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({value:{count:14},stepId:'count'}));
  });

  it('shows missing menu choices, unnamed selections and trimmed review lists in the live summary', () => {
    const {fixture,form,host} = setup({summary:{includeEmpty:true,emptyLabel:'Empty'},steps:[
      {id:'preferences',title:'Preferences',controls:[
        {id:'choice',kind:'menu',bind:'choice',summary:{emptyLabel:'Select an option'},
          config:{kind:'select',trigger:{},items:[{id:'north',icon:'north'}]}},
        {id:'regions',kind:'review',bind:'regions'},
        {id:'empty',kind:'table',summary:{hidden:true}}
      ]}
    ]},{choice:null,regions:['  North ',null,'South',' ']});
    const values = () => [...host.querySelectorAll('.form-flow__summary-panel dd')].map(node => node.textContent?.trim());
    expect(values()).toEqual(['Select an option','North, South']);
    form.writeValue({choice:'north',regions:[]});
    fixture.detectChanges();
    expect(values()).toEqual(['north','Empty']);
    form.writeValue({choice:'   ',regions:['East']});
    fixture.detectChanges();
    expect(values()).toEqual(['Select an option','East']);
  });

  it('supports bare date and link controls and drops an invalid date shape on an external rewrite', async () => {
    const {fixture,form,change,output} = setup({layout:'grouped',steps:[{
      id:'event',title:'Event',controls:[
        {id:'date',kind:'date',bind:'date',label:'When'},
        {id:'link',kind:'link',bind:'website',label:'Site',placeholder:'URL',maxLength:90}
      ]
    }]},{date:{endAt:'2026-03-20'},website:'https://example.test'});
    await fixture.whenStable();
    const element = (selector:string) => fixture.debugElement.query(By.css(selector)).componentInstance;
    expect(element('app-date-input').model).toMatchObject({valueFormat:'iso-date',field:{label:'When'}});
    expect(element('app-link-input').config).toMatchObject({label:'Site',placeholder:'URL',maxLength:90});
    form.writeValue({date:{timezone:'UTC'},website:''});
    fixture.detectChanges();
    await fixture.whenStable();
    expect(change).not.toHaveBeenCalled();
    output('app-date-input','ngModelChange','2026-03-21');
    expect(change).toHaveBeenCalledExactlyOnceWith({date:'2026-03-21',website:''});
  });

  it('restores scrolling without animation frames and cancels pending navigation on a viewport change', () => {
    vi.useFakeTimers({toFake:['setTimeout','clearTimeout']});
    vi.stubGlobal('requestAnimationFrame',undefined);
    const {fixture,get,click,touched} = setup({layout:'carousel',summary:{enabled:false},steps:[
      {id:'one',title:'One',controls:[]},{id:'two',title:'Two',controls:[]}
    ]});
    const body = get('main');
    body.querySelectorAll('.form-flow__slide').forEach((slide,index) =>
      Object.defineProperty(slide,'offsetLeft',{value:index*320}));
    body.style.scrollBehavior = 'auto';
    vi.advanceTimersByTime(3);
    click('.form-flow__nav--next');
    vi.advanceTimersByTime(3);
    expect(body.scrollLeft).toBe(320);
    expect(body.style.scrollBehavior).toBe('auto');
    body.dispatchEvent(new Event('scroll'));
    vi.stubGlobal('innerWidth',390);
    window.dispatchEvent(new Event('resize'));
    vi.advanceTimersByTime(150);
    fixture.detectChanges();
    expect(body.scrollLeft).toBe(0);
    expect(get('.form-flow__step-badge').textContent).toContain('One');
    expect(touched).not.toHaveBeenCalled();
  });

  it('keeps grouped forms stationary when their contents scroll or the window resizes at the same breakpoint', () => {
    const {get,fixture,touched} = setup({layout:'grouped',steps:[
      {id:'a',title:'First',controls:[]},{id:'b',title:'Second',controls:[]}
    ]});
    const body = get('main');
    body.scrollLeft = 300;
    body.dispatchEvent(new Event('scroll'));
    window.dispatchEvent(new Event('resize'));
    fixture.detectChanges();
    expect(body.scrollLeft).toBe(0);
    expect(body.querySelectorAll('.form-flow__slide.is-active')).toHaveLength(2);
    expect(touched).not.toHaveBeenCalled();
  });

  it('clears a withdrawn live validator on the next sibling edit while keeping the entered value', async () => {
    const name = {id:'name',kind:'text' as const,bind:'name',validationError: () => 'Name already used'};
    const {fixture,host,edit,change} = setup({layout:'grouped',steps:[
      {id:'profile',title:'Profile',controls:[name,{id:'city',kind:'text',bind:'city'}]}
    ]},{name:'Ava',city:''});
    await fixture.whenStable();
    expect(host.querySelector('[role=alert]')?.textContent?.trim()).toBe('Name already used');
    Object.assign(name,{validationError:null});
    edit('[data-control-id=city] input','Vienna');
    expect(host.querySelector('[role=alert]')).toBeNull();
    expect(change).toHaveBeenLastCalledWith({name:'Ava',city:'Vienna'});
  });

  it('lets the user correct a non-numeric draft without writing an empty value on load', async () => {
    const {fixture, host, get, edit, change} = setup({
      layout:'grouped', steps:[{id:'one',title:'Guests',controls:[
        {id:'count',kind:'number',label:'Count',bind:'count',
          validationError:value => Number.isFinite(Number(value)) ? null : 'Enter a number'}
      ]}]
    }, {count:'pending'});
    await fixture.whenStable();
    expect((get('input[type=number]') as HTMLInputElement).value).toBe('');
    expect(host.textContent).toContain('Enter a number');
    expect(change).not.toHaveBeenCalled();
    edit('input[type=number]','12');
    expect(change).toHaveBeenLastCalledWith({count:12});
    expect(host.textContent).not.toContain('Enter a number');
  });

  it('preserves intermediate numeric text for validation and emits a number after correction', async () => {
    const {fixture, host, change, output} = setup({
      layout:'grouped', steps:[{id:'one',title:'Cost',controls:[
        {id:'price',kind:'number',label:'Price',bind:'price',
          validationError:value => typeof value === 'number' ? null : 'Complete the price'}
      ]}]
    }, {price:2});
    await fixture.whenStable();
    output('input[type=number]', 'ngModelChange', '2e');
    expect(change).toHaveBeenLastCalledWith({price:'2e'});
    expect(host.querySelector('[role=alert]')?.textContent?.trim()).toBe('Complete the price');
    output('input[type=number]', 'ngModelChange', ' 2.50 ');
    expect(change).toHaveBeenLastCalledWith({price:2.5});
    expect(host.querySelector('[role=alert]')).toBeNull();
  });

  it('updates a live review from a sibling field and restores the configured empty label when cleared', async () => {
    const {fixture, get, edit} = setup({
      summary:{emptyLabel:'No public name'},steps:[{id:'account',title:'Account',controls:[
        {id:'name',kind:'text',bind:'name'},
        {id:'preview',kind:'review',summary:{value:value => (value as {name:string}).name.trim()}}
      ]}]
    }, {name:'Ann'});
    await fixture.whenStable();
    const review = get('.form-flow__static p');
    expect(review.textContent).toBe('Ann');
    edit('input','  ');
    expect(review.textContent).toBe('No public name');
    edit('input','  Lina ');
    expect(review.textContent).toBe('Lina');
  });

  it('keeps an edit and ignores a pending Next click when the owner switches to a longer grouped form', async () => {
    const account: FormFlowModel = {title:'Account',deferPreparation:false,steps:[
      {id:'one',title:'Contact',controls:[{id:'name',kind:'text',bind:'name'}]},
      {id:'two',title:'Preferences',controls:[]}
    ]};
    const {fixture, get, host, touched, change, edit} = setup(account,{name:'Ann'});
    await fixture.whenStable();
    const next = get('.form-flow__nav--next');
    fixture.componentRef.setInput('model', {...account,layout:'grouped',steps:[
      ...account.steps, {id:'three',title:'Terms',controls:[]}
    ]});
    // Both events belong to the still-mounted controls from the previous layout.
    next.click();
    expect(touched).not.toHaveBeenCalled();
    edit('input', 'Ada');
    expect(touched).toHaveBeenCalledOnce();
    expect(change).toHaveBeenCalledExactlyOnceWith({name:'Ada'});
    expect(host.querySelectorAll('.form-flow__slide.is-active')).toHaveLength(3);
    expect(host.querySelector('.form-flow__nav--next')).toBeNull();
    expect((get('input') as HTMLInputElement).value).toBe('Ada');
  });

  it('waits for the carousel viewport when loading delays the first render', () => {
    vi.useFakeTimers({toFake:['setTimeout','clearTimeout']});
    vi.stubGlobal('requestAnimationFrame',undefined);
    const model: FormFlowModel = {title:'Account',layout:'carousel',steps:[
      {id:'one',title:'Contact',controls:[]},{id:'two',title:'Preferences',controls:[]}
    ]};
    const fixture = TestBed.createComponent(FormFlowComponent);
    const host = fixture.nativeElement as HTMLElement;
    const touched = vi.fn();
    fixture.componentInstance.registerOnTouched(touched);
    fixture.componentRef.setInput('model',model);
    fixture.componentRef.setInput('loading',true);
    fixture.detectChanges();
    vi.advanceTimersByTime(3);
    expect(host.querySelector('main')).toBeNull();
    expect(host.querySelector('[role=status]')).not.toBeNull();
    fixture.componentRef.setInput('loading',false);
    fixture.componentRef.setInput('model',{...model,deferPreparation:false});
    fixture.detectChanges();
    vi.advanceTimersByTime(3);
    expect(host.querySelector('.form-flow__slide.is-active')?.getAttribute('data-step-id')).toBe('one');
    expect(host.querySelector('[role=status]')).toBeNull();
    expect(touched).not.toHaveBeenCalled();
  });

  it('does not scroll to a removed slide and can navigate again when the next step returns', () => {
    vi.useFakeTimers({toFake:['setTimeout','clearTimeout']});
    vi.stubGlobal('requestAnimationFrame',undefined);
    const model: FormFlowModel = {title:'Account',deferPreparation:false,layout:'carousel',
      summary:{enabled:false},steps:[
        {id:'one',title:'One',controls:[]},{id:'two',title:'Two',controls:[]}
      ]};
    const {fixture,get,click,touched} = setup(model);
    vi.advanceTimersByTime(3);
    const body = get('main');
    click('.form-flow__nav--next');
    fixture.componentRef.setInput('model',{...model,steps:model.steps.slice(0,1)});
    fixture.detectChanges();
    vi.advanceTimersByTime(120);
    expect(body.scrollLeft).toBe(0);
    expect(get('.form-flow__step-badge').textContent).toContain('One');
    expect(touched).not.toHaveBeenCalled();
    fixture.componentRef.setInput('model',model);
    fixture.detectChanges();
    Object.defineProperty(get('[data-step-id=two]'),'offsetLeft',{value:320});
    click('.form-flow__nav--next');
    vi.advanceTimersByTime(120);
    fixture.detectChanges();
    expect(body.scrollLeft).toBe(320);
    expect(get('.form-flow__step-badge').textContent).toContain('Two');
    expect(touched).toHaveBeenCalledOnce();
  });

  it('settles an interrupted slide at the real scroll position and ignores repeated events there', () => {
    vi.useFakeTimers({toFake:['setTimeout','clearTimeout']});
    vi.stubGlobal('requestAnimationFrame',undefined);
    const {fixture,get,click,touched} = setup({layout:'carousel',summary:{enabled:false},steps:[
      {id:'one',title:'Contact',controls:[]},{id:'two',title:'Preferences',controls:[]}
    ]});
    const viewport = get('main');
    Object.defineProperty(get('[data-step-id=two]'),'offsetLeft',{value:320});
    click('.form-flow__nav--next');
    vi.advanceTimersByTime(3);
    expect(viewport.scrollLeft).toBe(320);
    viewport.scrollLeft = 20;
    viewport.dispatchEvent(new Event('scroll'));
    vi.advanceTimersByTime(100);
    fixture.detectChanges();
    expect(get('.form-flow__step-badge').textContent).toContain('Contact');
    expect(touched).toHaveBeenCalledOnce();
    viewport.dispatchEvent(new Event('scroll'));
    expect(touched).toHaveBeenCalledOnce();
    viewport.scrollLeft = 302;
    viewport.dispatchEvent(new Event('scroll'));
    fixture.detectChanges();
    expect(get('.form-flow__step-badge').textContent).toContain('Preferences');
    expect(touched).toHaveBeenCalledTimes(2);
  });

  it('clamps a settling carousel to the first step if its viewport disappears before scroll settles', () => {
    vi.useFakeTimers({toFake:['setTimeout','clearTimeout']});
    vi.stubGlobal('requestAnimationFrame',undefined);
    const model: FormFlowModel = {title:'Account',deferPreparation:false,layout:'carousel',
      summary:{enabled:false},steps:[
        {id:'one',title:'Contact',controls:[]},{id:'two',title:'Preferences',controls:[]}
      ]};
    const {fixture,host,get,click,change} = setup(model);
    Object.defineProperty(get('[data-step-id=two]'),'offsetLeft',{value:320});
    click('.form-flow__nav--next');
    vi.advanceTimersByTime(3);
    expect(get('main').scrollLeft).toBe(320);
    fixture.componentRef.setInput('model',{...model,steps:[]});
    fixture.detectChanges();
    expect(host.querySelector('main')).toBeNull();
    vi.advanceTimersByTime(120);
    fixture.componentRef.setInput('model',model);
    fixture.detectChanges();
    vi.advanceTimersByTime(3);
    expect(get('main').scrollLeft).toBe(0);
    expect(get('.form-flow__step-badge').textContent).toContain('Contact');
    expect(change).not.toHaveBeenCalled();
  });

  it('shows required markers, the minimum text length and translated defaults in a compact grouped form', async () => {
    const {fixture,host,get,edit,form,change} = setup({layout:'grouped',steps:[
      {id:'profile',title:'Profile',headerControl:{id:'public',kind:'toggle',bind:'public',label:'Public'},controls:[
        {id:'details',kind:'section',label:'Details'},
        {id:'region',kind:'menu',label:'Region',required:true,bind:'region',config:{items:[{id:'one',label:'Old Town'}]}},
        {id:'pictures',kind:'image-carousel',label:'Optional photos',bind:'pictures'},
        {id:'notes',kind:'textarea',label:'About',required:true,bind:'notes',minLength:4},
        {id:'newsletter',kind:'checkbox',label:'News',bind:'newsletter'},
        {id:'preview',kind:'review',summary:{value:() => null}}
      ]}
    ]},{public:true,notes:'Hi'});
    await fixture.whenStable();
    expect(host.querySelector('.form-flow__section-title p')).toBeNull();
    expect(get('[data-control-id=region] .form-flow__label strong').textContent).toBe('*');
    expect(get('[data-control-id=notes] .form-flow__label strong').textContent).toBe('*');
    expect(host.querySelector('[data-control-id=pictures] .form-flow__label strong')).toBeNull();
    expect(host.querySelector('[data-control-id=newsletter] strong')).toBeNull();
    expect(get('[data-control-id=notes] small').textContent).toBe('2/4');
    expect(get('.form-flow__static p').textContent).toBe(TestBed.inject(UI_TRANSLATIONS).translate('not.set'));
    edit('textarea','Hello');
    expect(get('[data-control-id=notes] small').textContent).toBe('5/4');
    form.setDisabledState(true);
    fixture.detectChanges();
    expect((get('.form-flow__group-header-menu button') as HTMLButtonElement).disabled).toBe(true);
    expect(change).toHaveBeenCalledExactlyOnceWith({public:true,notes:'Hello'});
  });

  it('keeps link and choice editors usable before their optional configuration arrives', async () => {
    const {fixture, host, output, change} = setup({
      layout:'grouped', steps:[{id:'one',title:'Contact',controls:[
        {id:'site',kind:'link',bind:'site',accessory:{menu:{}}},
        {id:'plan',kind:'menu',bind:'plan'},
        {id:'filter',kind:'menu',config:{filterable:true}}
      ]}]
    });
    await fixture.whenStable();
    const link = fixture.debugElement.query(By.css('app-link-input')).componentInstance;
    expect(link.config).toMatchObject({label:null,placeholder:null,maxLength:null,required:false});
    expect(host.querySelector('.form-flow__control-accessory')).toBeNull();
    expect(host.querySelector('[data-control-id=plan] app-menu')).not.toBeNull();
    const menu = fixture.debugElement.query(By.css('[data-control-id=filter] app-menu')).componentInstance;
    expect(menu.filterable).toBe(true);
    output('app-link-input','ngModelChange','https://example.org');
    expect(change).toHaveBeenLastCalledWith({site:'https://example.org'});
  });

  it('restores a carousel after its steps temporarily disappear during a pending slide', () => {
    vi.useFakeTimers({toFake:['setTimeout','clearTimeout']});
    vi.stubGlobal('requestAnimationFrame',undefined);
    const model: FormFlowModel = {title:'Account',deferPreparation:false,layout:'carousel',
      summary:{enabled:false},steps:[
        {id:'one',title:'One',controls:[]},{id:'two',title:'Two',controls:[]}
      ]};
    const {fixture,host,get,click,touched,change} = setup(model);
    vi.advanceTimersByTime(3);
    click('.form-flow__nav--next');
    fixture.componentRef.setInput('model',{...model,steps:[]});
    fixture.detectChanges();
    vi.advanceTimersByTime(120);
    expect(host.querySelector('main')).toBeNull();

    fixture.componentRef.setInput('model',model);
    fixture.detectChanges();
    vi.advanceTimersByTime(120);
    expect(get('.form-flow__step-badge').textContent).toContain('One');
    expect((get('.form-flow__nav--prev') as HTMLButtonElement).disabled).toBe(true);
    expect(touched).not.toHaveBeenCalled();
    expect(change).not.toHaveBeenCalled();
  });
});
