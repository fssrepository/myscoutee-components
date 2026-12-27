import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ImageGalleryStore, UI_IMAGE_DETAILS, UI_IMAGE_UPLOAD, UI_TRANSLATIONS } from '@fssrepository/myscoutee-components';
import { ImageCarouselComponent } from '../image-carousel/image-carousel.component';
import { ImageGalleryComponent } from './image-gallery.component';
import { ImageGalleryPopupComponent } from './image-gallery-popup.component';

describe('Angular gallery ownership', () => {
  const request = { title: 'Photos', images: ['one'], slotCount: 3, readOnly: false, uploadOwnerId: 'owner', uploadEntityId: 'event' };
  beforeEach(() => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
    vi.stubGlobal('IntersectionObserver', class { observe() {} unobserve() {} disconnect() {} });
    TestBed.configureTestingModule({ providers: [
      { provide: UI_IMAGE_UPLOAD, useValue: { uploadImage: vi.fn() } },
      { provide: UI_TRANSLATIONS, useValue: { revision: () => 0, translate: (key: string) => key } }
    ] });
  });
  afterEach(() => { TestBed.resetTestingModule(); vi.unstubAllGlobals(); });

  function cover() {
    const fixture = TestBed.createComponent(ImageGalleryComponent);
    const store = TestBed.inject(ImageGalleryStore);
    const images = vi.fn(), details = vi.fn();
    fixture.componentInstance.imagesChange.subscribe(images);
    fixture.componentInstance.imageDetailsChange.subscribe(details);
    for (const [name, value] of Object.entries(request)) fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
    const open = () => fixture.debugElement.query(By.directive(ImageCarouselComponent)).triggerEventHandler('expand');
    open();
    return { fixture, images, details, store, open };
  }

  it.each([['readOnly', true], ['slotCount', 1], ['uploadOwnerId', 'new'], ['uploadEntityId', 'profile']] as const)(
    'closes the old draft if %s changes and rejects its late results', (name, value) => {
      const {fixture, store, images} = cover();
      const prior = store.request()!;
      expect(prior).toMatchObject(request);
      fixture.componentRef.setInput(name, value);
      fixture.detectChanges();
      expect(store.request()).toBeNull();
      store.updateImages(prior.token, ['late']);
      expect(images).not.toHaveBeenCalled();
    });

  it('emits normalized details for the active cover and leaves another owner open on destroy', () => {
    const {fixture, store, images, details} = cover();
    const token = store.request()!.token;
    store.updateImages(token, ['two']);
    store.updateDetails(token, { two: { caption: ' A   photo ', location: ' Here ' } });
    expect(images).toHaveBeenCalledExactlyOnceWith(['two']);
    expect(details).toHaveBeenLastCalledWith({ two: { caption: 'A photo', location: 'Here' } });
    const other = store.open({ ...request, uploadOwnerId: 'other' });
    fixture.destroy();
    expect(store.request()?.token).toBe(other);
  });

  it('rejects callbacks retained after the cover switches to read-only mode', () => {
    const { fixture, store, images, details, open } = cover();
    const prior = store.request()!;
    fixture.componentRef.setInput('readOnly', true);
    fixture.detectChanges();
    prior.onChange?.(['stale']);
    prior.onDetailsChange?.({});
    expect(images).not.toHaveBeenCalled();
    expect(details).not.toHaveBeenCalled();
    open();
    expect(store.request()?.readOnly).toBe(true);
    fixture.destroy();
    expect(store.request()).toBeNull();
  });

  it('updates popup actions for upload, save, failure and read-only presentation', async () => {
    const fixture = TestBed.createComponent(ImageGalleryPopupComponent);
    const store = TestBed.inject(ImageGalleryStore);
    const model = () => fixture.componentInstance['popupModel']();
    expect(model().headerActions).toEqual([]);
    const onSave = vi.fn().mockRejectedValueOnce(new Error('save')).mockResolvedValueOnce(undefined);
    const token = store.open({ ...request, onSave });
    store.setUploading(token, true);
    expect(model().headerActions).toMatchObject([{ id: 'save', disabled: true }]);
    store.setUploading(token, false);
    expect(model().headerActions).toMatchObject([{ id: 'save', disabled: false }]);
    model().onAction!({ action: { id: 'save', icon: 'check' }, sourceEvent: new Event('click') });
    expect(model().showClose).toBe(false);
    await Promise.resolve();
    expect(store.error()).toBe(true);
    expect(model().showClose).toBe(true);
    await store.save(token);
    expect(store.request()).toBeNull();
    store.open({ ...request, onSave, readOnly: true });
    expect(model().headerActions).toEqual([]);
    model().onClose!(new Event('close'));
    expect(store.request()).toBeNull();
  });
  it('connects carousel edits and upload events to the active gallery and displays a save error', async () => {
    const fixture = TestBed.createComponent(ImageGalleryPopupComponent);
    const store = TestBed.inject(ImageGalleryStore);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('app-image-carousel')).toBeNull();
    const onSave = vi.fn().mockRejectedValue(new Error('offline'));
    const token = store.open({ ...request, onSave });
    fixture.detectChanges();
    await fixture.whenStable();
    const child = fixture.debugElement.query(By.directive(ImageCarouselComponent));
    const carousel = child.injector.get(ImageCarouselComponent);
    expect(carousel.presentation).toBe('editor');
    carousel.uploadingChange.emit(true);
    await store.save(token);
    expect(onSave).not.toHaveBeenCalled();
    carousel.uploadingChange.emit(false);
    child.triggerEventHandler('ngModelChange', ['second']);
    carousel.imageDetailsChange.emit({ second: { caption: ' Image ', location: ' City ' } });
    await store.save(token);
    fixture.detectChanges();
    expect(onSave).toHaveBeenCalledWith(['second'], { second: { caption: 'Image', location: 'City' } });
    expect(fixture.nativeElement.querySelector('[role=alert]').textContent).toContain('image.gallery.saveFailed');
    store.close(token);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('app-image-carousel')).toBeNull();
  });

  it.each([undefined, 'editor'] as const)('presents a read-only gallery with the requested layout %s', presentation => {
    const fixture = TestBed.createComponent(ImageGalleryPopupComponent);
    const store = TestBed.inject(ImageGalleryStore);
    store.open({ ...request, readOnly: true, presentation });
    fixture.detectChanges();
    const child = fixture.debugElement.query(By.directive(ImageCarouselComponent)).injector.get(ImageCarouselComponent);
    expect(child.presentation).toBe(presentation ?? 'slideshow');
    expect(child.slotImageVariant).toBe('large');
    expect(child.detailsEditable).toBe(false);
    expect(!!fixture.nativeElement.querySelector('.gallery-content--readonly')).toBe(!presentation);
    child.imageDetailsChange.emit({ one: { caption: 'ignored', location: '' } });
    expect(store.request()!.imageDetails).toEqual({});
  });

  it('blocks saving until the selected photo has the required details', async () => {
    const adapter = TestBed.inject(UI_IMAGE_DETAILS);
    const valid = vi.spyOn(adapter, 'valid').mockImplementation(details => !!details?.caption.trim());
    try {
      const fixture = TestBed.createComponent(ImageGalleryPopupComponent);
      const store = TestBed.inject(ImageGalleryStore);
      const save = vi.fn();
      store.open({ ...request, detailsConfig: {}, onSave: save });
      fixture.detectChanges();
      const button = () => fixture.nativeElement.querySelector('[data-guide-control="save"]') as HTMLButtonElement;
      expect(button().disabled).toBe(true);
      button().click();
      expect(save).not.toHaveBeenCalled();
      const carousel = fixture.debugElement.query(By.directive(ImageCarouselComponent)).injector.get(ImageCarouselComponent);
      carousel.imageDetailsChange.emit({ one: { caption: 'Sunset', location: '' } });
      fixture.detectChanges();
      expect(button().disabled).toBe(false);
      button().click();
      await Promise.resolve();
      expect(save).toHaveBeenCalledWith(['one'], { one: { caption: 'Sunset', location: '' } });
    } finally {
      valid.mockRestore();
    }
  });

  it('enables save only after a new image has finished uploading', async () => {
    const fixture = TestBed.createComponent(ImageGalleryPopupComponent);
    const store = TestBed.inject(ImageGalleryStore);
    const save = vi.fn();
    store.open({ ...request, images: [], onSave: save });
    fixture.detectChanges();
    const button = () => fixture.nativeElement.querySelector('[data-guide-control="save"]') as HTMLButtonElement;
    expect(button().disabled).toBe(true);
    const child = fixture.debugElement.query(By.directive(ImageCarouselComponent));
    const carousel = child.injector.get(ImageCarouselComponent);
    carousel.uploadingChange.emit(true);
    child.triggerEventHandler('ngModelChange', ['new']);
    fixture.detectChanges();
    expect(button().disabled).toBe(true);
    carousel.uploadingChange.emit(false);
    fixture.detectChanges();
    expect(button().disabled).toBe(false);
    button().click();
    await Promise.resolve();
    expect(save).toHaveBeenCalledWith(['new'], {});
    expect(store.request()).toBeNull();
  });
});
