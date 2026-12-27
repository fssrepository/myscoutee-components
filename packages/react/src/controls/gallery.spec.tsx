import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { ImageCarousel, ImageGallery, ImageGalleryPopup, ImageGalleryStore } from './gallery';
import { UiProvider, type ImageDetailsAdapter } from './ui';
import { normalizeImageDetails } from '@shared/foundation/media/image-metadata';

it('keeps keyed details only for remaining images and does not change read-only galleries', () => {
  const store = new ImageGalleryStore();
  const request = {images:['a','b'], imageDetails:{a:{caption:' A ',location:''},b:{caption:'B',location:'town'}},
    title:'Photos', uploadOwnerId:'1', uploadEntityId:'2', slotCount:2};
  const first = store.open({...request, readOnly:false});
  store.updateImages(first,['a']);
  expect(store.read()?.imageDetails).toEqual({a:{caption:'A',location:''}});
  const second = store.open({...request, readOnly:true});
  store.close(first);
  store.updateImages(second,[]);
  expect(store.read()?.images).toEqual(['a','b']);
});

it('does not close a replacement gallery when an earlier save finishes', async () => {
  const store = new ImageGalleryStore();
  let resolve!: () => void;
  const onSave = vi.fn(() => new Promise<void>(done => { resolve = done; }));
  const request = {images:['a'], title:'Photos', uploadOwnerId:'1', uploadEntityId:'2', slotCount:2, readOnly:false, onSave};
  const first = store.open(request);
  const pending = store.save(first);
  await store.save(first);
  expect(onSave).toHaveBeenCalledOnce();
  const second = store.open(request);
  resolve();
  await pending;
  expect(store.read()?.token).toBe(second);
});

it('suppresses an upload completed after the profile changed and disables slideshow edits', async () => {
  const host = document.createElement('div');
  const root = createRoot(host);
  const change = vi.fn();
  let resolve!: (url: string) => void;
  const upload = () => new Promise<string>(done => { resolve = done; });
  const editor = (id: string) => <ImageCarousel images={[]} upload={upload} uploadOwnerId={id} onImagesChange={change}/>;
  act(() => root.render(editor('alice')));
  const input = host.querySelector('input')!;
  Object.defineProperty(input, 'files', {value:[new File([], 'photo.png')]});
  act(() => { input.dispatchEvent(new Event('change', {bubbles:true})); });
  act(() => root.render(editor('bob')));
  await act(async () => resolve('photo.png'));
  expect(change).not.toHaveBeenCalled();
  act(() => root.render(<ImageCarousel presentation="slideshow" images={['a','b']}/>));
  expect(host.querySelector('input')).toBeNull();
  act(() => host.querySelector<HTMLButtonElement>('.image-carousel__arrow--next')!.click());
  expect(host.querySelector('.image-carousel__slot-index')?.textContent).toBe('2');
  act(() => root.unmount());
});

it('retains concurrent changes to other slots and reports the replaced image once', async () => {
  const host = document.createElement('div');
  const root = createRoot(host);
  const changed = vi.fn(), removed = vi.fn(), details = vi.fn();
  let resolve!: (url: string) => void;
  const upload = () => new Promise<string>(done => { resolve = done; });
  const view = (second:string) => <ImageCarousel images={['first',second]} upload={upload} presentation="editor"
    onImagesChange={changed} onImageRemoved={removed} onImageDetailsChange={details}/>;
  act(() => root.render(view('second')));
  expect(host.querySelector('[data-guide-field="image-preview"]')).not.toBeNull();
  expect(host.querySelector('[data-guide-field="image-copy"]')).not.toBeNull();
  const input = host.querySelector('input')!;
  Object.defineProperty(input, 'files', {value:[new File([], 'photo.png')]});
  act(() => { input.dispatchEvent(new Event('change', {bubbles:true})); });
  act(() => root.render(view('new-second')));
  await act(async () => resolve('photo.png'));
  expect(removed).toHaveBeenCalledExactlyOnceWith('first');
  expect(changed).toHaveBeenCalledExactlyOnceWith(['photo.png','new-second']);
  expect(details).not.toHaveBeenCalled();
  act(() => root.unmount());
});

let cleanup: (() => void) | undefined;
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
});

function mount(view: ReactNode) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  cleanup = () => { act(() => root.unmount()); host.remove(); };
  const render = (node:ReactNode) => act(() => root.render(node));
  const click = (selector:string) => act(() => host.querySelector<HTMLElement>(selector)!.click());
  const edit = (selector:string,value:string) => {
    const field = host.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector)!;
    act(() => {
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field),'value')!.set!.call(field,value);
      field.dispatchEvent(new Event('input',{bubbles:true}));
    });
  };
  render(view);
  return {host,render,click,edit};
}

it('edits normalized per-image details through a cover gallery and closes on owner change', () => {
  const details = vi.fn(), images = vi.fn();
  const view = (owner:string) => <ImageGallery images={['a','b']} uploadOwnerId={owner} slotCount={3}
    imageDetails={{a:{location:'Town',caption:'Town',externalId:7}}}
    onImagesChange={images} onImageDetailsChange={details}/>;
  const {host,render,click,edit} = mount(view('alice'));
  click('.image-carousel__expand');
  click('[data-guide-field="image-details"]');
  edit('[data-guide-field="image-location"] input',' Warsaw ');
  edit('textarea',' City   centre ');
  click('[data-guide-field="image-details-save"]');
  expect(details).toHaveBeenLastCalledWith({a:{location:'Warsaw',caption:'City centre',externalId:7}});
  expect(images).not.toHaveBeenCalled();
  click('[data-guide-field="image-remove"]');
  expect(images).toHaveBeenCalledWith(['b']);
  expect(details).toHaveBeenLastCalledWith({});
  render(view('bob'));
  expect(host.querySelector('[role=dialog]')).toBeNull();
});

it('gates details and gallery saving on consumer validation and lets a failed save be retried', async () => {
  const storeDetails = {location:'Berlin',caption:'Meetup',eventId:'123'};
  const adapter: ImageDetailsAdapter = {
    normalize:normalizeImageDetails, valid:details => !!details?.eventId, showLocation:() => false,
    field:() => ({guideFieldId:'venue',label:'Venue',required:true,description:'Choose venue',
      items:[{id:'attach',label:'Attach'}],select:async () => storeDetails})
  };
  const store = new ImageGalleryStore(adapter);
  const onSave = vi.fn<() => Promise<void>>().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(undefined);
  const token = store.open({images:['a'],slotCount:1,title:'Venue',uploadOwnerId:'1',uploadEntityId:'2',readOnly:false,onSave});
  const {host,click} = mount(<UiProvider imageDetails={adapter}><ImageGalleryPopup store={store}/></UiProvider>);
  const save = '[data-guide-control="save"]';
  expect(host.querySelector<HTMLButtonElement>(save)!.disabled).toBe(true);
  click('[data-guide-field="image-details"]');
  expect(host.querySelector('[data-guide-field="image-location"]')).toBeNull();
  const detailsSave = '[data-guide-field="image-details-save"]';
  expect(host.querySelector<HTMLButtonElement>(detailsSave)!.disabled).toBe(true);
  await act(async () => { host.querySelector<HTMLButtonElement>('[data-guide-item="attach"]')!.click(); });
  click(detailsSave);
  expect(store.invalid()).toBe(false);
  act(() => store.setUploading(token,true));
  expect(host.querySelector<HTMLButtonElement>(save)!.disabled).toBe(true);
  act(() => store.setUploading(token,false));
  await act(async () => { host.querySelector<HTMLButtonElement>(save)!.click(); });
  expect(host.querySelector('[role=alert]')?.textContent).toBe('image.gallery.saveFailed');
  await act(async () => { host.querySelector<HTMLButtonElement>(save)!.click(); });
  expect(onSave).toHaveBeenCalledWith(['a'],{a:storeDetails});
  expect(store.read()).toBeNull();
  expect(host.querySelector('[role=dialog]')).toBeNull();
});

it('keeps captions and encoded map links with the current slide after swipes, arrows and page selection', () => {
  const {host,click,render} = mount(<ImageCarousel presentation="slideshow" images={['a','b','b','c']}
    imageDetails={{b:{location:'A & B',caption:'Second'}}}/>);
  const touch = (name:string,x:number) => act(() => {
    host.querySelector('.image-carousel__window')!.dispatchEvent(Object.assign(new Event(name,{bubbles:true}),
      {touches:[{clientX:x}],changedTouches:[{clientX:x}]}));
  });
  touch('touchstart',100);
  touch('touchend',85);
  expect(host.querySelector('.image-carousel__slot-index')?.textContent).toBe('1');
  touch('touchstart',100);
  touch('touchend',10);
  expect(host.querySelector('.image-carousel__location')?.getAttribute('href')).toContain('query=A%20%26%20B');
  expect(host.querySelector('.image-carousel__caption')?.textContent).toBe('Second');
  click('.image-carousel__arrow--prev');
  click('.image-carousel__dot:last-child');
  expect(host.querySelector('.image-carousel__slot-index')?.textContent).toBe('3');
  touch('touchstart',100);
  touch('touchend',0);
  expect(host.querySelector('.image-carousel__slot-index')?.textContent).toBe('3');
  render(<ImageCarousel images={[]} readOnly/>);
  expect(host.querySelector('.image-carousel__empty')).not.toBeNull();
});

it('keeps read-only details and image navigation available without editing actions', () => {
  const store = new ImageGalleryStore();
  const token = store.open({images:['a','b'],slotCount:2,title:'Photos',readOnly:true,presentation:'editor',
    imageDetails:{a:{caption:'View',location:'A'}},uploadEntityId:'1',uploadOwnerId:'alice'});
  const {host,click} = mount(<ImageGalleryPopup store={store}/>);
  click('.image-carousel__slot-hit');
  click('[data-guide-field="image-details"]');
  expect(host.querySelector('textarea')!.readOnly).toBe(true);
  expect(host.querySelector('textarea')!.value).toBe('View');
  expect(host.querySelector('[data-guide-control="save"]')).toBeNull();
  store.updateDetails(token,{});
  expect(store.read()?.imageDetails?.a.caption).toBe('View');
  const controls = host.querySelectorAll<HTMLButtonElement>('[data-guide-control="close"]');
  act(() => controls[controls.length-1].click());
  click('.ui-popup__close');
  expect(store.read()).toBeNull();
});

it('reports failed adapter uploads and accepts a successful retry for the current user', async () => {
  const uploadImage = vi.fn().mockResolvedValueOnce({uploaded:false}).mockResolvedValueOnce({uploaded:true,imageUrl:'new.png'});
  const changed = vi.fn();
  const {host,click} = mount(<UiProvider imageUpload={{uploadImage}}><ImageCarousel images={[]} slotCount={1} presentation="editor"
    uploadOwnerId="alice" uploadEntityId="profile" onImagesChange={changed}/></UiProvider>);
  const input = host.querySelector('input')!;
  const file = new File([], 'photo.png');
  Object.defineProperty(input, 'files', {value:[file]});
  const choose = () => act(async () => { input.dispatchEvent(new Event('change', {bubbles:true})); });
  const spy = vi.spyOn(input,'click').mockImplementation(() => {});
  click('[data-guide-field="image-upload"]');
  expect(spy).toHaveBeenCalledOnce();
  await choose();
  expect(host.querySelector('[role=alert]')?.textContent).toBe('image.gallery.saveFailed');
  expect(changed).not.toHaveBeenCalled();
  await choose();
  expect(uploadImage).toHaveBeenCalledWith('alice','profile',file);
  expect(changed).toHaveBeenCalledWith(['new.png']);
  expect(host.querySelector('[role=alert]')).toBeNull();
});

it('copies a shareable absolute URL for a relative image and clears a previous clipboard failure', async () => {
  const original = Object.getOwnPropertyDescriptor(navigator,'clipboard');
  const writeText = vi.fn().mockRejectedValueOnce(new Error('Unavailable')).mockResolvedValueOnce(undefined);
  Object.defineProperty(navigator,'clipboard',{value:{writeText},configurable:true});
  try {
    const {host} = mount(<ImageCarousel images={['/photo.png']}/>);
    const copy = () => act(async () => { host.querySelector<HTMLButtonElement>('[data-guide-field="image-copy"]')!.click(); });
    await copy();
    expect(host.querySelector('[role=alert]')).not.toBeNull();
    await copy();
    expect(writeText).toHaveBeenCalledWith(window.location.origin + '/photo.png');
    expect(host.querySelector('[role=alert]')).toBeNull();
  } finally {
    if (original) Object.defineProperty(navigator,'clipboard',original);
    else Reflect.deleteProperty(navigator,'clipboard');
  }
});

it('prevents a gallery save while the popup is uploading and saves only the finished replacement', async () => {
  const store = new ImageGalleryStore();
  const onSave = vi.fn();
  let resolve!: (url:string) => void;
  const upload = () => new Promise<string>(done => { resolve = done; });
  const token = store.open({title:'Profile',images:['old.png'],uploadOwnerId:'alice',uploadEntityId:'profile',
    slotCount:1,readOnly:false,onSave});
  const {host} = mount(<ImageGalleryPopup store={store} upload={upload}/>);
  const input = host.querySelector('input[type="file"]')!;
  Object.defineProperty(input,'files',{value:[new File([], 'photo.png')]});
  act(() => { input.dispatchEvent(new Event('change', {bubbles:true})); });
  expect(store.read()?.uploading).toBe(true);
  await act(async () => store.save(token));
  expect(onSave).not.toHaveBeenCalled();
  await act(async () => resolve('photo.png'));
  expect(store.read()?.uploading).toBe(false);
  await act(async () => store.save(token));
  expect(onSave).toHaveBeenCalledExactlyOnceWith(['photo.png'],{});
  expect(store.read()).toBeNull();
});

it('selects a different filled slot before opening its picker and preserves the latest same-slot update', async () => {
  const change = vi.fn(), removed = vi.fn(), busy = vi.fn();
  let resolve!: (url:string) => void;
  const upload = vi.fn(() => new Promise<string>(done => {resolve=done;}));
  const view = (second:string) => <ImageCarousel presentation="editor" slotCount={2} images={['a',second]}
    onImagesChange={change} onImageRemoved={removed} onUploadingChange={busy} upload={upload}/>;
  const {host,render} = mount(view('b'));
  const button = host.querySelectorAll<HTMLButtonElement>('.image-carousel__slot-hit')[1];
  const input = host.querySelectorAll('input')[1];
  const picker = vi.spyOn(input,'click').mockImplementation(() => {});
  act(() => button.click());
  expect(picker).not.toHaveBeenCalled();
  expect(button.closest('.is-selected')).not.toBeNull();
  act(() => button.click());
  expect(picker).toHaveBeenCalledOnce();
  Object.defineProperty(input,'files',{value:[new File([],'new.png')]});
  const pick = () => act(() => {input.dispatchEvent(new Event('change',{bubbles:true}));});
  pick();
  pick();
  expect(upload).toHaveBeenCalledOnce();
  render(view('newer'));
  await act(async () => resolve('stale'));
  expect(removed).not.toHaveBeenCalled();
  expect(change).not.toHaveBeenCalled();
  expect(busy.mock.calls).toEqual([[true],[false]]);
});

it('treats a nonfinite capacity as one slot and ignores a failed upload from a previous owner', async () => {
  let fail!: (e:Error) => void;
  const upload = () => new Promise<string>((_,reject) => {fail=reject;});
  const view = (id:string) => <ImageCarousel uploadOwnerId={id} images={[]} slotCount={NaN} upload={upload}/>;
  const {host,render} = mount(view('first'));
  expect(host.querySelectorAll('.image-carousel__slot')).toHaveLength(1);
  const input = host.querySelector('input')!;
  Object.defineProperty(input,'files',{value:[new File([],'photo.jpg')]});
  act(() => {input.dispatchEvent(new Event('change',{bubbles:true}));});
  expect(host.querySelector('.image-carousel__upload-ring')).not.toBeNull();
  render(view('second'));
  await act(async () => fail(new Error('Offline')));
  expect(host.querySelector('.image-carousel__upload-ring')).toBeNull();
  expect(host.querySelector('[role=alert]')).toBeNull();
});

it('does not attach a prior gallery’s failed save or upload state to the current read-only slideshow', async () => {
  const store = new ImageGalleryStore();
  const request = {images:['a','b'],slotCount:2,title:'Photos',uploadOwnerId:'1',uploadEntityId:'profile'};
  const old = store.open({...request,readOnly:false,onSave:vi.fn().mockRejectedValue(new Error('Failed'))});
  const pending = store.save(old);
  const current = store.open({...request,readOnly:true});
  store.setUploading(old,true);
  await pending;
  expect(store.read()).toMatchObject({token:current,error:false,saving:false,uploading:false});
  const {host} = mount(<ImageGalleryPopup store={store}/>);
  expect(host.querySelector('.image-carousel-host--slideshow')).not.toBeNull();
  expect(host.querySelector('[role=alert],input[type=file],[data-guide-control=save]')).toBeNull();
  const viewport = host.querySelector('.image-carousel__window')!;
  act(() => {
    viewport.dispatchEvent(Object.assign(new Event('touchend',{bubbles:true}),{changedTouches:[{clientX:220}]}));
  });
  expect(host.querySelector('.image-carousel__arrow--prev')).toBeNull();
});

it('discards a late event choice after another caption edit and treats a cancelled event selection as unchanged', async () => {
  let resolve!: (value:{location:string;caption:string}) => void;
  const select = vi.fn().mockReturnValueOnce(new Promise(done => {resolve=done;})).mockResolvedValue(null);
  const adapter:ImageDetailsAdapter = {normalize:normalizeImageDetails,valid:() => true,showLocation:() => false,
    field:() => ({label:'Event',items:[{id:'attach',label:'Attach'}],select})};
  const change = vi.fn();
  const {host,click,edit} = mount(<UiProvider imageDetails={adapter}>
    <ImageCarousel images={['a']} detailsEditable onImageDetailsChange={change}/>
  </UiProvider>);
  click('[data-guide-field=image-details]');
  click('[data-guide-item=attach]');
  edit('textarea','Manual caption');
  await act(async () => resolve({location:'Linz',caption:'Late'}));
  await act(async () => host.querySelector<HTMLButtonElement>('[data-guide-item=attach]')!.click());
  expect(host.querySelector('textarea')?.value).toBe('Manual caption');
  click('[data-guide-field=image-details-save]');
  expect(change).toHaveBeenCalledExactlyOnceWith({a:{location:'',caption:'Manual caption'}});
});

it.each(['resolved','rejected'])('ignores a %s copy from an earlier gallery when the current gallery has its own status', async outcome => {
  let finish!: () => void;
  const first = new Promise<void>((resolve,reject) => {
    finish = () => outcome === 'resolved' ? resolve() : reject(new Error('Old failure'));
  });
  const writeText = vi.fn().mockReturnValueOnce(first);
  if (outcome === 'resolved') writeText.mockRejectedValueOnce(new Error('Current failure'));
  else writeText.mockResolvedValueOnce(undefined);
  const original = Object.getOwnPropertyDescriptor(navigator,'clipboard');
  Object.defineProperty(navigator,'clipboard',{value:{writeText},configurable:true});
  try {
    const view = (owner:string) => <ImageCarousel images={[owner + '.jpg']} uploadOwnerId={owner}/>;
    const {host,click,render} = mount(view('a'));
    click('[data-guide-field=image-copy]');
    render(view('b'));
    await act(async () => host.querySelector<HTMLButtonElement>('[data-guide-field=image-copy]')!.click());
    await act(async () => finish());
    expect(!!host.querySelector('[role=alert]')).toBe(outcome === 'resolved');
    expect(writeText).toHaveBeenCalledTimes(2);
  } finally {
    if (original) Object.defineProperty(navigator,'clipboard',original);
    else Reflect.deleteProperty(navigator,'clipboard');
  }
});

it('keeps a caption draft private if the host revokes detail editing before save', () => {
  const change = vi.fn();
  const view = (editable:boolean) => <ImageCarousel images={['a']} detailsEditable={editable}
    onImageDetailsChange={change}/>;
  const {host,click,edit,render} = mount(view(true));
  click('[data-guide-field=image-details]');
  edit('textarea','Draft');
  render(view(false));
  click('[data-guide-field=image-details-save]');
  expect(change).not.toHaveBeenCalled();
  expect(host.querySelector('textarea')?.value).toBe('Draft');
  render(view(true));
  click('[data-guide-field=image-details-save]');
  expect(change).toHaveBeenCalledExactlyOnceWith({a:{location:'',caption:'Draft'}});
});
