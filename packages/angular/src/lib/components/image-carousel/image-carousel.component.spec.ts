import { By } from '@angular/platform-browser';
import { Directive, Input } from '@angular/core';
import { LazyBgImageDirective, ImageCarouselComponent } from '@fssrepository/myscoutee-components';

@Directive({selector: '[appLazyBgImage]', standalone: true})
class TestImageDirective { @Input() appLazyBgImage: string | null = null; }
import { TestBed } from '@angular/core/testing';

import { UI_TRANSLATIONS, UI_IMAGE_UPLOAD, UI_IMAGE_URLS, UI_IMAGE_DETAILS } from '@fssrepository/myscoutee-components';

describe('Image carousel with the standard image loader', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.unstubAllGlobals();
  });

  it('updates the visible slots and clears the lazy image when the form is reset', () => {
    vi.stubGlobal('IntersectionObserver', class { observe() {} unobserve() {} disconnect() {} });
    TestBed.configureTestingModule({ providers: [
      { provide: UI_IMAGE_UPLOAD, useValue: { uploadImage: vi.fn() } },
      { provide: UI_TRANSLATIONS, useValue: { revision: () => 0, translate: (key: string) => key } }
    ] });
    const fixture = TestBed.createComponent(ImageCarouselComponent);
    fixture.componentRef.setInput('slotCount', 2);
    fixture.componentInstance.writeValue(['profile.jpg']);
    fixture.detectChanges();
    const slot = fixture.debugElement.query(By.css('.image-carousel__slot.is-filled'));
    const loader = slot.injector.get(LazyBgImageDirective);
    expect(loader.appLazyBgImage).toBe('profile.jpg');
    fixture.componentInstance.writeValue(null);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.image-carousel__slot.is-filled')).toBeNull();
    expect(loader.appLazyBgImage).toBeFalsy();
  });
});

describe('ImageCarouselComponent media variants', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [ImageCarouselComponent],
      providers: [
        { provide: UI_TRANSLATIONS, useValue: { revision: () => 0, translate: (key: string) => key } },
        {
          provide: UI_IMAGE_UPLOAD,
          useValue: { uploadImage: vi.fn() }
        }
      ]
    });
    TestBed.overrideComponent(ImageCarouselComponent, { remove: { imports: [LazyBgImageDirective] }, add: { imports: [TestImageDirective] } });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('switches between one and four slots per page at the mobile boundary', () => {
    vi.stubGlobal('innerWidth', 820);
    const fixture = TestBed.createComponent(ImageCarouselComponent);
    fixture.componentRef.setInput('slotCount', 8);
    fixture.detectChanges();
    const pages = () => fixture.nativeElement.querySelectorAll('.image-carousel__page').length;
    expect(pages()).toBe(2);
    for (const width of [760, 390, 761]) {
      vi.stubGlobal('innerWidth', width);
      window.dispatchEvent(new Event('resize'));
      fixture.detectChanges();
      expect(pages()).toBe(width <= 760 ? 8 : 2);
    }
    fixture.componentRef.setInput('presentation', 'slideshow');
    fixture.componentInstance.writeValue(['first.webp', 'second.webp']);
    fixture.detectChanges();
    expect(pages()).toBe(2);
  });

  it('switches between a compact logo, compact pages and the editor on the same control', () => {
    const fixture = TestBed.createComponent(ImageCarouselComponent);
    const host = fixture.nativeElement;
    fixture.componentRef.setInput('presentation', 'compact');
    fixture.componentRef.setInput('slotCount', 1);
    fixture.detectChanges();
    expect(host.classList.contains('image-carousel-host--compact')).toBe(true);
    expect(host.classList.contains('image-carousel-host--single-slot')).toBe(true);
    expect(host.querySelectorAll('input[type="file"]')).toHaveLength(1);
    expect(host.querySelector('.image-carousel__expand')).toBeNull();

    fixture.componentRef.setInput('slotCount', 8);
    fixture.detectChanges();
    expect(host.classList.contains('image-carousel-host--single-slot')).toBe(false);
    expect(host.querySelectorAll('input[type="file"]')).toHaveLength(8);
    expect(host.querySelector('.image-carousel__arrow--next')).not.toBeNull();

    fixture.componentRef.setInput('presentation', 'editor');
    fixture.detectChanges();
    expect(host.classList.contains('image-carousel-host--compact')).toBe(false);
    expect(host.querySelector('.image-carousel__preview')).not.toBeNull();
  });

  it('names each upload input through the same translated action as its visible button', () => {
    const fixture = TestBed.createComponent(ImageCarouselComponent);
    fixture.componentRef.setInput('slotCount', 2);
    fixture.componentInstance.writeValue(['first.webp']);
    fixture.detectChanges();
    const slots = [...fixture.nativeElement.querySelectorAll('.image-carousel__slot')] as HTMLElement[];
    expect(slots).toHaveLength(2);
    for (const slot of slots) {
      const input = slot.querySelector('input[type="file"]');
      const button = slot.querySelector('.image-carousel__slot-hit');
      expect(input?.getAttribute('aria-label')).toBeTruthy();
      expect(input?.getAttribute('aria-label')).toBe(button?.getAttribute('aria-label'));
    }
    fixture.destroy();
  });

  it('reports a removed slot while retaining the other image without replacement', () => {
    const component = TestBed.createComponent(ImageCarouselComponent).componentInstance;
    const view = component as unknown as ImageCarouselTestView;
    const largeUrl = managedImageUrl('large');
    const remainingUrl = largeUrl.replace('upload-1', 'upload-2');
    const removed = vi.fn();
    component.imageRemoved.subscribe(removed);

    component.writeValue([largeUrl, remainingUrl]);
    view.removeSlot(largeUrl, 0);

    expect(removed).toHaveBeenCalledWith(largeUrl);
    expect(view.imageSlots().slice(0, 2)).toEqual([remainingUrl, null]);
  });
  it('read-only slideshow renders existing images, permits navigation and offers no upload/remove', () => {
    const fixture = TestBed.createComponent(ImageCarouselComponent);
    fixture.componentRef.setInput('readOnly', true);
    fixture.componentRef.setInput('presentation', 'slideshow');
    fixture.componentInstance.writeValue(['a.jpg', 'b.jpg']);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('.image-carousel__slot').length).toBe(2);
    expect(fixture.nativeElement.querySelector('input[type="file"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('.image-carousel__slot-action--remove')).toBeNull();
    const next = fixture.nativeElement.querySelector('.image-carousel__arrow--next');
    expect(next.disabled).toBe(false);
    next.click(); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.image-carousel__arrow--prev')).not.toBeNull();
  });
  it('shows a single cover with the gallery count and keeps expansion available while disabled', () => {
    const fixture = TestBed.createComponent(ImageCarouselComponent);
    fixture.componentRef.setInput('slotCount', 5);
    fixture.componentRef.setInput('presentation', 'cover');
    fixture.componentRef.setInput('disabled', true);
    const expand = vi.fn();
    fixture.componentInstance.expand.subscribe(expand);
    for (const count of [0, 3, 5]) {
      fixture.componentInstance.writeValue(Array.from({ length: count }, (_, i) => i + '.jpg'));
      fixture.detectChanges();
      const host = fixture.nativeElement;
      expect(host.querySelectorAll('.image-carousel__slot')).toHaveLength(1);
      expect(host.querySelector('.image-carousel__arrow, .image-carousel__slot-index, .image-carousel__slot-action--remove')).toBeNull();
      const button = host.querySelector('.image-carousel__expand');
      expect(button.querySelector('span').textContent.trim()).toBe(count + ' / 5');
      button.click();
    }
    expect(expand).toHaveBeenCalledTimes(3);
  });

  it.each(['cover', 'uploadOwnerId', 'uploadEntityId'])('resolves a cover upload against its original identity (%s)', async scenario => {
    const fixture = TestBed.createComponent(ImageCarouselComponent);
    fixture.componentRef.setInput('presentation', 'cover');
    fixture.componentRef.setInput('uploadOwnerId', 'owner');
    fixture.componentRef.setInput('uploadEntityId', 'post');
    const changed = vi.fn();
    const removed = vi.fn();
    fixture.componentInstance.registerOnChange(changed);
    fixture.componentInstance.imageRemoved.subscribe(removed);
    fixture.componentInstance.writeValue(['a.jpg', 'b.jpg', 'c.jpg']);
    fixture.detectChanges();
    const upload = vi.mocked(TestBed.inject(UI_IMAGE_UPLOAD).uploadImage);
    upload.mockResolvedValueOnce({ uploaded: true, imageUrl: 'new.jpg' });
    const input = fixture.nativeElement.querySelector('input[type="file"]');
    const file = new File(['abc'], 'new.jpg', { type: 'image/jpeg' });
    Object.defineProperty(input, 'files', { value: [file] });
    input.dispatchEvent(new Event('change'));
    if (scenario !== 'cover') fixture.componentRef.setInput(scenario, 'changed');
    await fixture.whenStable();
    expect(upload).toHaveBeenCalledWith('owner', 'post', file);
    if (scenario === 'cover') {
      expect(changed).toHaveBeenCalledExactlyOnceWith(['new.jpg', 'b.jpg', 'c.jpg']);
      expect(removed).toHaveBeenCalledExactlyOnceWith('a.jpg');
    } else {
      expect(changed).not.toHaveBeenCalled();
      expect(removed).not.toHaveBeenCalled();
    }
  });

  it('read-only editor selects every stored image and exposes details without mutation controls', async () => {
    const fixture = TestBed.createComponent(ImageCarouselComponent);
    fixture.componentRef.setInput('readOnly', true);
    fixture.componentRef.setInput('presentation', 'editor');
    fixture.componentRef.setInput('imageDetails', {
      'a.jpg': { location: 'Park', caption: 'First photo' },
      'b.jpg': { location: 'Hall', caption: 'Second photo' }
    });
    fixture.componentInstance.writeValue(['a.jpg', 'b.jpg']);
    fixture.detectChanges();
    const slots = fixture.nativeElement.querySelectorAll('.image-carousel__slot');
    expect(slots.length).toBe(2);
    slots[1].querySelector('.image-carousel__slot-hit').click();
    fixture.detectChanges();
    expect(slots[1].classList.contains('is-selected')).toBe(true);
    expect(fixture.nativeElement.querySelector('input[type="file"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('.image-carousel__slot-action--remove')).toBeNull();
    const c = fixture.componentInstance as any;
    slots[1].querySelector('.image-carousel__slot-action--details').click();
    expect(c.detailsDraft.caption).toBe('Second photo');
    fixture.detectChanges();
    await fixture.whenStable();
    const host: HTMLElement = fixture.nativeElement;
    const caption = host.querySelector<HTMLTextAreaElement>('#gallery-caption')!;
    expect(caption.readOnly).toBe(true);
    expect(caption.value).toBe('Second photo');
    expect(host.querySelector('.ui-popup__action')).toBeNull();
    c.updateCaption('Changed');
    expect(c.detailsDraft.caption).toBe('Second photo');
    const changed = vi.fn(); c.imageDetailsChange.subscribe(changed);
    c.saveDetails();
    expect(changed).not.toHaveBeenCalled();
  });

  it('edits details in a draft, cancels without change, and emits only on the tick action', async () => {
    const fixture = TestBed.createComponent(ImageCarouselComponent);
    const host: HTMLElement = fixture.nativeElement;
    const changed = vi.fn();
    fixture.componentInstance.imageDetailsChange.subscribe(changed);
    fixture.componentRef.setInput('detailsEditable', true);
    fixture.componentRef.setInput('imageDetails', { 'a.jpg': { location: 'Budapest', caption: 'Old caption' } });
    fixture.componentInstance.writeValue(['a.jpg']);
    fixture.detectChanges();
    const edit = async (value: string) => {
      host.querySelector<HTMLButtonElement>('[data-guide-field="image-details"]')!.click();
      fixture.detectChanges();
      await fixture.whenStable();
      const caption = host.querySelector<HTMLTextAreaElement>('#gallery-caption')!;
      expect(caption.value).toBe('Old caption');
      caption.value = value;
      caption.dispatchEvent(new Event('input', { bubbles: true }));
      fixture.detectChanges();
    };
    await edit('x'.repeat(50));
    expect(host.querySelector('.image-carousel__caption-label small')?.textContent?.trim()).toBe('0');
    host.querySelector<HTMLButtonElement>('.ui-popup__close')!.click();
    fixture.detectChanges();
    expect(changed).not.toHaveBeenCalled();
    expect(host.querySelector('#gallery-caption')).toBeNull();
    await edit('New caption');
    host.querySelector<HTMLButtonElement>('[data-guide-field="image-details-save"]')!.click();
    fixture.detectChanges();
    expect(changed).toHaveBeenCalledExactlyOnceWith({ 'a.jpg': { location: 'Budapest', caption: 'New caption' } });
    expect(host.querySelector('#gallery-caption')).toBeNull();
    fixture.componentRef.setInput('readOnly', true);
    fixture.detectChanges();
    expect(host.querySelector('[data-guide-field="image-details"]')).toBeNull();
  });

  it('only links slides that have a location and encodes the whole place as one search term', () => {
    const { fixture, all } = editor(['a.jpg', 'b.jpg', 'c.jpg']);
    fixture.componentRef.setInput('presentation', 'slideshow');
    fixture.componentRef.setInput('imageDetails', {
      'a.jpg': { location: 'A & B #2, Győr', caption: '' },
      'b.jpg': { location: '', caption: 'Indoors' }
    });
    fixture.detectChanges();
    expect(all('location')).toHaveLength(1);
    const link = all('location')[0] as HTMLAnchorElement;
    expect(link.getAttribute('aria-label')).toBe('A & B #2, Győr');
    expect(new URL(link.href).searchParams.get('query')).toBe('A & B #2, Győr');
    expect(all('caption')).toHaveLength(1);
    expect(all('caption')[0].textContent).toBe('Indoors');
  });

  it('replaces copy with the panel button and displays location/caption only in gallery view', () => {
    const fixture = TestBed.createComponent(ImageCarouselComponent);
    fixture.componentRef.setInput('detailsEditable', true);
    fixture.componentRef.setInput('imageDetails', {'a.jpg':{location:'Budapest',caption:'Short caption'}});
    fixture.componentInstance.writeValue(['a.jpg']); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.image-carousel__slot-action--copy')).toBeNull();
    expect(fixture.nativeElement.querySelector('.image-carousel__slot-action--details')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('.image-carousel__caption')).toBeNull();
    fixture.componentRef.setInput('readOnly', true); fixture.componentRef.setInput('presentation', 'slideshow'); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.image-carousel__caption').textContent).toBe('Short caption');
    expect(fixture.nativeElement.querySelector('.image-carousel__location').href).toContain('Budapest');
    expect(fixture.nativeElement.querySelector('.image-carousel__slot-action--details')).toBeNull();
  });

  function editor(urls: string[] = ['a.jpg', 'b.jpg'], count = 5) {
    const fixture = TestBed.createComponent(ImageCarouselComponent);
    const component = fixture.componentInstance;
    const host = fixture.nativeElement as HTMLElement;
    const touched = vi.fn(), changed = vi.fn(), removed = vi.fn(), busy = vi.fn();
    const upload = vi.mocked(TestBed.inject(UI_IMAGE_UPLOAD).uploadImage);
    fixture.componentRef.setInput('presentation', 'editor');
    fixture.componentRef.setInput('slotCount', count);
    fixture.componentRef.setInput('uploadOwnerId', ' owner ');
    fixture.componentRef.setInput('uploadEntityId', ' post ');
    component.registerOnChange(changed);
    component.registerOnTouched(touched);
    component.imageRemoved.subscribe(removed);
    component.uploadingChange.subscribe(busy);
    component.writeValue(urls);
    fixture.detectChanges();
    const all = (selector: string) => Array.from(host.querySelectorAll<HTMLElement>('.image-carousel__' + selector));
    const input = (slot: number) => all('slot-input')[slot] as HTMLInputElement;
    const pick = (slot: number, file: File | null = new File(['abc'], 'new.jpg', { type: 'image/jpeg' })) => {
      const field = input(slot);
      Object.defineProperty(field, 'files', { configurable: true, value: file ? [file] : [] });
      field.dispatchEvent(new Event('change', { bubbles: true }));
      return file;
    };
    return { fixture, host, component, all, input, pick, upload, busy, changed, touched, removed };
  }

  it('uses the thumbnail adapter for slots and the medium variant for the selected preview before opening the picker', () => {
    const urls = TestBed.inject(UI_IMAGE_URLS);
    vi.spyOn(urls, 'variantUrl').mockImplementation((url, size) => url ? size + '/' + url : '');
    const { fixture, all, touched, changed, input } = editor([' a.jpg ', 'a.jpg', ' ', 'b.jpg']);
    fixture.componentRef.setInput('highlightFirst', true);
    fixture.componentRef.setInput('slotImageVariant', 'large');
    fixture.componentRef.setInput('mediaFit', 'contain');
    fixture.componentRef.setInput('imagePosition', 'center-top');
    fixture.detectChanges();
    const rendered = () => fixture.debugElement.queryAll(By.directive(TestImageDirective))
      .map(node => node.injector.get(TestImageDirective).appLazyBgImage);
    expect(rendered().slice(0, 4)).toEqual(['medium/a.jpg', 'large/a.jpg', 'large/b.jpg', null]);
    expect(all('slot.is-primary')).toEqual([all('slot')[0]]);
    expect(fixture.nativeElement.classList.contains('image-carousel-host--media-fit-contain')).toBe(true);
    expect(fixture.nativeElement.classList.contains('image-carousel-host--image-position-center-top')).toBe(true);
    const replace = vi.spyOn(input(1), 'click').mockImplementation(() => {});
    const add = vi.spyOn(input(2), 'click').mockImplementation(() => {});
    all('slot-hit')[1].click();
    fixture.detectChanges();
    expect(replace).not.toHaveBeenCalled();
    expect(rendered()[0]).toBe('medium/b.jpg');
    expect(all('slot.is-selected')).toEqual([all('slot')[1]]);
    all('slot-hit')[1].click();
    expect(replace).toHaveBeenCalledOnce();
    all('slot-hit')[2].click();
    expect(add).toHaveBeenCalledOnce();
    expect(touched).toHaveBeenCalledTimes(3);
    expect(changed).not.toHaveBeenCalled();
  });

  it.each([[Number.NaN, 1], [0, 1], [3.7, 3], [26, 24]])('bounds a requested capacity of %s to %s slots', (count, slots) => {
    const { all } = editor([], count);
    expect(all('slot')).toHaveLength(slots);
    expect(all('slot-input')).toHaveLength(slots);
    expect(all('preview.is-empty')).toHaveLength(1);
  });

  it('makes a read-only editor empty on model reset and restores its preview when images arrive', () => {
    const { fixture, component, all, changed } = editor();
    fixture.componentRef.setInput('readOnly', true);
    component.writeValue(null);
    fixture.detectChanges();
    expect(all('empty')[0].textContent).toBe('no.image');
    expect(all('slot')).toHaveLength(0);
    component.writeValue(['again.jpg']);
    fixture.detectChanges();
    expect(all('slot-hit')[0].getAttribute('aria-pressed')).toBe('true');
    expect(all('preview.is-empty')).toHaveLength(0);
    expect(changed).not.toHaveBeenCalled();
  });

  it('honors form and input disablement independently and removes just one image after re-enabling', () => {
    const { fixture, component, all, pick, changed, removed, touched, upload } = editor();
    pick(0, null);
    expect(upload).not.toHaveBeenCalled();
    component.setDisabledState(true);
    pick(0);
    all('slot-action--remove')[0].click();
    fixture.detectChanges();
    expect(all('slot-input')).toHaveLength(0);
    expect(upload).not.toHaveBeenCalled();
    expect(changed).not.toHaveBeenCalled();
    fixture.componentRef.setInput('disabled', true);
    component.setDisabledState(false);
    fixture.detectChanges();
    expect(all('slot-hit')).toHaveLength(0);
    fixture.componentRef.setInput('disabled', false);
    fixture.detectChanges();
    touched.mockClear();
    all('slot-action--remove')[0].click();
    expect(changed).toHaveBeenCalledExactlyOnceWith(['b.jpg']);
    expect(removed).toHaveBeenCalledExactlyOnceWith('a.jpg');
    expect(touched).toHaveBeenCalledOnce();
  });

  it('opens the compact picker immediately and accepts a local upload without owner or entity metadata', async () => {
    const { fixture, all, input, pick, upload, busy, changed, touched } = editor([], 1);
    fixture.componentRef.setInput('presentation', 'compact');
    fixture.componentRef.setInput('uploadOwnerId', null);
    fixture.componentRef.setInput('uploadEntityId', null);
    fixture.detectChanges();
    const picker = vi.spyOn(input(0), 'click').mockImplementation(() => {});
    all('slot-hit')[0].click();
    expect(picker).toHaveBeenCalledOnce();
    expect(touched).toHaveBeenCalledOnce();
    upload.mockResolvedValueOnce({ uploaded: true, imageUrl: ' local.jpg ' });
    const file = pick(0);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(upload).toHaveBeenCalledExactlyOnceWith('', '', file);
    expect(changed).toHaveBeenCalledExactlyOnceWith(['local.jpg']);
    expect(all('slot.is-filled')).toHaveLength(1);
    expect(all('slot.is-selected')).toHaveLength(0);
    expect(busy.mock.calls).toEqual([[true], [false]]);
  });

  it.each(['disabled', 'uploading'])('ignores a queued picker click when the editor becomes %s', async mode => {
    const { fixture, component, all, input, pick, touched, changed, upload } = editor();
    const button = all('slot-hit')[2];
    const picker = vi.spyOn(input(2), 'click').mockImplementation(() => {});
    if (mode === 'disabled') component.setDisabledState(true);
    else {
      upload.mockResolvedValueOnce({ uploaded: false, imageUrl: null });
      pick(0);
    }
    touched.mockClear();
    button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(touched).toHaveBeenCalledOnce();
    expect(picker).not.toHaveBeenCalled();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(changed).not.toHaveBeenCalled();
    expect(all('slot.is-selected')).toEqual([all('slot')[0]]);
  });

  it('keeps focus on a replaced image when the form writes a permanent URL during the upload notification', async () => {
    const { fixture, component, all, pick, upload, removed } = editor();
    const stored = vi.fn((urls: string[]) => component.writeValue(urls.map(url =>
      url === 'blob:temporary' ? '/photos/stored.webp' : url)));
    component.registerOnChange(stored);
    upload.mockResolvedValueOnce({ uploaded: true, imageUrl: 'blob:temporary' });
    pick(1);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(stored).toHaveBeenCalledExactlyOnceWith(['a.jpg', 'blob:temporary']);
    expect(removed).toHaveBeenCalledExactlyOnceWith('b.jpg');
    expect(all('slot.is-selected')).toEqual([all('slot')[1]]);
    const preview = fixture.debugElement.query(By.css('.image-carousel__preview'));
    expect(preview.injector.get(TestImageDirective).appLazyBgImage).toBe('/photos/stored.webp');
  });

  it('does not select a stale read-only slot after the parent has switched to a slideshow', () => {
    const { fixture, all, changed, touched } = editor();
    fixture.componentRef.setInput('readOnly', true);
    fixture.detectChanges();
    const second = all('slot-hit')[1];
    fixture.componentRef.setInput('presentation', 'slideshow');
    second.click();
    fixture.detectChanges();
    expect(all('slot-hit')).toHaveLength(0);
    fixture.componentRef.setInput('presentation', 'editor');
    fixture.detectChanges();
    expect(all('slot.is-selected')).toEqual([all('slot')[0]]);
    expect(changed).not.toHaveBeenCalled();
    expect(touched).not.toHaveBeenCalled();
  });

  it('prevents a second upload and page changes until completion, then selects the newly filled compacted slot', async () => {
    const { fixture, all, pick, upload, input, changed, removed, busy } = editor();
    upload.mockResolvedValueOnce({ uploaded: true, imageUrl: 'new.jpg' });
    all('slot-hit')[4].click();
    const file = pick(4);
    fixture.detectChanges();
    expect(upload).toHaveBeenCalledExactlyOnceWith('owner', 'post', file);
    expect(all('slot.is-uploading')).toEqual([all('slot')[4]]);
    expect(all('preview-ring')).toHaveLength(1);
    expect(input(0).disabled).toBe(true);
    expect(all('arrow--prev')[0].hasAttribute('disabled')).toBe(true);
    pick(1);
    all('dot')[0].click();
    fixture.detectChanges();
    expect(all('dot')[1].getAttribute('aria-current')).toBe('true');
    expect(upload).toHaveBeenCalledOnce();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(changed).toHaveBeenCalledExactlyOnceWith(['a.jpg', 'b.jpg', 'new.jpg']);
    expect(removed).not.toHaveBeenCalled();
    expect(all('preview-ring')).toHaveLength(0);
    expect(all('slot.is-selected')).toEqual([all('slot')[2]]);
    expect(all('dot')[0].getAttribute('aria-current')).toBe('true');
    expect(input(0).disabled).toBe(false);
    expect(busy.mock.calls).toEqual([[true], [false]]);
  });

  it.each(['target', 'neighbor', 'disabled', 'destroyed'])('settles an upload after a change to the %s without losing newer work', async scenario => {
    const { fixture, component, pick, upload, changed, removed } = editor();
    upload.mockResolvedValueOnce({ uploaded: true, imageUrl: 'uploaded.jpg' });
    pick(0);
    if (scenario === 'target') component.writeValue(['latest.jpg', 'b.jpg']);
    if (scenario === 'neighbor') component.writeValue(['a.jpg', 'latest.jpg']);
    if (scenario === 'disabled') component.setDisabledState(true);
    if (scenario === 'destroyed') fixture.destroy();
    await Promise.resolve();
    if (scenario === 'neighbor') {
      expect(changed).toHaveBeenCalledExactlyOnceWith(['uploaded.jpg', 'latest.jpg']);
      expect(removed).toHaveBeenCalledExactlyOnceWith('a.jpg');
    } else {
      expect(changed).not.toHaveBeenCalled();
      expect(removed).not.toHaveBeenCalled();
    }
  });

  it.each([
    { uploaded: false, imageUrl: 'rejected.jpg' },
    { uploaded: true, imageUrl: null },
    { uploaded: true, imageUrl: '  ' },
    { uploaded: true, imageUrl: ' a.jpg ' }
  ])('does not remove the original on failed or equivalent uploads ($uploaded, "$imageUrl")', async result => {
    const { fixture, all, pick, upload, changed, removed, busy } = editor();
    upload.mockResolvedValueOnce(result);
    pick(0);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(removed).not.toHaveBeenCalled();
    if (!result.uploaded || !result.imageUrl?.trim()) expect(changed).not.toHaveBeenCalled();
    expect(all('slot.is-filled')).toHaveLength(2);
    expect(busy.mock.calls).toEqual([[true], [false]]);
  });

  it('aligns the last partial page with the trailing edge on desktop and ignores incidental scroll events', () => {
    vi.stubGlobal('innerWidth', 1080);
    const { fixture, all } = editor(['a.jpg'], 6);
    all('arrow--next')[0].click();
    fixture.detectChanges();
    expect(all('strip')[0].style.transform).toContain('calc(-100%');
    expect(all('strip')[0].style.transform).toContain('* 0.5');
    all('window')[0].dispatchEvent(new Event('scroll'));
    fixture.detectChanges();
    expect(all('dot')[1].getAttribute('aria-current')).toBe('true');
    all('arrow--prev')[0].click();
    fixture.detectChanges();
    expect(all('strip')[0].style.transform).toBe('translateX(-0%)');
    expect(all('arrow--prev')).toHaveLength(0);
  });

  function mobileEditor() {
    vi.stubGlobal('innerWidth', 1024);
    const view = editor(['a.jpg', 'b.jpg', 'c.jpg'], 3);
    const { all, fixture } = view;
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    vi.stubGlobal('requestAnimationFrame', undefined);
    vi.stubGlobal('innerWidth', 400);
    window.dispatchEvent(new Event('resize'));
    fixture.detectChanges();
    const viewport = all('window')[0];
    Object.defineProperties(viewport, { clientWidth: { value: 300 }, scrollWidth: { value: 880 } });
    all('page').forEach((page, index) => Object.defineProperty(page, 'offsetLeft', { value: index * 300 }));
    const scroll = (left: number) => {
      viewport.scrollLeft = left;
      viewport.dispatchEvent(new Event('scroll'));
      fixture.detectChanges();
    };
    vi.advanceTimersByTime(3);
    return { ...view, viewport, scroll };
  }

  it('accepts a mobile form value before the viewport exists and renders its first image once mounted', () => {
    vi.stubGlobal('innerWidth', 390);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    vi.stubGlobal('requestAnimationFrame', undefined);
    const fixture = TestBed.createComponent(ImageCarouselComponent);
    fixture.componentRef.setInput('presentation', 'editor');
    fixture.componentRef.setInput('readOnly', true);
    fixture.componentInstance.writeValue(['one.jpg', 'two.jpg']);
    fixture.componentInstance['onCarouselScroll']();
    vi.advanceTimersByTime(5);
    fixture.detectChanges();
    vi.advanceTimersByTime(5);
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelectorAll('.image-carousel__page')).toHaveLength(2);
    expect(root.querySelector('.image-carousel__slot.is-selected .image-carousel__slot-index')?.textContent).toBe('1');
    expect(root.querySelector('.image-carousel__dot[aria-current="true"]')).toBe(root.querySelector('.image-carousel__dot'));
  });

  it('selects the nearest native page on a swipe, then resets the scroll offset when leaving mobile layout', () => {
    const { fixture, all, viewport, scroll } = mobileEditor();
    expect(all('strip')[0].style.transform).toBe('');
    scroll(112);
    expect(all('slot.is-selected')).toEqual([all('slot')[0]]);
    scroll(445);
    expect(all('slot.is-selected')).toEqual([all('slot')[2]]);
    expect(all('dot')[2].getAttribute('aria-current')).toBe('true');
    scroll(395);
    expect(all('slot.is-selected')).toEqual([all('slot')[1]]);
    vi.stubGlobal('innerWidth', 1024);
    window.dispatchEvent(new Event('resize'));
    fixture.detectChanges();
    expect(viewport.scrollLeft).toBe(0);
    expect(all('page')).toHaveLength(1);
    expect(all('dot')).toHaveLength(0);
  });

  it('restores the host scroll behavior in the next animation frame after paging', () => {
    const { fixture, all, viewport } = mobileEditor();
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => setTimeout(() => callback(0), 16));
    viewport.style.scrollBehavior = 'auto';
    all('dot')[1].click();
    fixture.detectChanges();
    vi.advanceTimersByTime(32);
    expect(viewport.scrollLeft).toBe(300);
    expect(viewport.style.scrollBehavior).toBe('smooth');
    vi.advanceTimersByTime(16);
    expect(viewport.style.scrollBehavior).toBe('auto');
  });

  it('caps smooth scroll at the available width and lets the actual resting page win after the final scroll event', () => {
    const { fixture, all, viewport, scroll } = mobileEditor();
    all('dot')[2].click();
    fixture.detectChanges();
    vi.advanceTimersByTime(3);
    expect(viewport.scrollLeft).toBe(580);
    expect(viewport.style.scrollBehavior).toBe('');
    scroll(50);
    vi.advanceTimersByTime(75);
    scroll(270);
    vi.advanceTimersByTime(70);
    fixture.detectChanges();
    expect(all('slot.is-selected')).toEqual([all('slot')[2]]);
    vi.advanceTimersByTime(30);
    fixture.detectChanges();
    expect(all('dot')[1].getAttribute('aria-current')).toBe('true');
    expect(all('slot.is-selected')).toEqual([all('slot')[1]]);
    all('arrow--prev')[0].click();
    vi.advanceTimersByTime(120);
    fixture.detectChanges();
    expect(all('slot.is-selected')).toEqual([all('slot')[0]]);
  });

  it('does not open a stale details action after the form becomes read-only', () => {
    const {fixture,component,host} = editor();
    fixture.componentRef.setInput('detailsEditable', true);
    fixture.detectChanges();
    const button = host.querySelector<HTMLButtonElement>('[data-guide-field="image-details"]')!;
    component.setDisabledState(true);
    button.click();
    fixture.detectChanges();
    component.setDisabledState(false);
    fixture.detectChanges();
    expect(host.querySelector('app-popup')).toBeNull();
    host.querySelector<HTMLButtonElement>('[data-guide-field="image-details"]')!.click();
    fixture.detectChanges();
    expect(host.querySelector('app-popup')).not.toBeNull();
  });

  it('leaves a detached viewport alone if it closes before smooth scrolling starts', () => {
    const {fixture, all, viewport} = mobileEditor();
    all('dot')[2].click();
    fixture.destroy();
    vi.advanceTimersByTime(150);
    expect(viewport.scrollLeft).toBe(0);
    expect(viewport.style.scrollBehavior).toBe('');
  });

  it('cancels the pending smooth scroll when all slides disappear', () => {
    const { fixture, component, all, scroll } = mobileEditor();
    all('arrow--next')[0].click();
    fixture.componentRef.setInput('readOnly', true);
    component.writeValue([]);
    fixture.detectChanges();
    vi.advanceTimersByTime(150);
    scroll(0);
    expect(all('empty')).toHaveLength(1);
    expect(all('dot')).toHaveLength(0);
    expect(all('slot.is-selected')).toHaveLength(0);
  });

  it.each([
    '/images/photo with spaces.jpg', 'https://remote.test/photo.jpg',
    'blob:https://example.org/1', 'indexeddb:images/1'
  ])('copies a usable link for %s without changing or selecting the image', async url => {
    const { all, changed, touched } = editor(['a.jpg', url]);
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    all('slot-action--copy')[1].click();
    await Promise.resolve();
    expect(writeText).toHaveBeenCalledExactlyOnceWith(url.startsWith('/') ? new URL(url, location.origin).href : url);
    expect(changed).not.toHaveBeenCalled();
    expect(touched).not.toHaveBeenCalled();
    expect(all('slot.is-selected')).toEqual([all('slot')[0]]);
  });

  it.each([
    ['data:image/jpeg;base64,YWJj', 'image/jpeg'],
    ['data:image/svg+xml;charset=utf-8,%61bc', 'image/svg+xml'],
    ['data:image/png,%61bc', 'image/png']
  ])('creates a temporary local link for %s with the original content type', async (url, type) => {
    const { all } = editor([url]);
    const writeText = vi.fn();
    const createObjectURL = vi.fn(() => 'blob:local');
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    vi.stubGlobal('URL', Object.defineProperty(class extends URL {}, 'createObjectURL', { value: createObjectURL }));
    all('slot-action--copy')[0].click();
    await Promise.resolve();
    expect(createObjectURL).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ type, size: 3 }));
    expect(writeText).toHaveBeenCalledExactlyOnceWith('blob:local');
  });

  it.each(['data:image/png', 'data:image/png;base64,%%%', 'data:image/png,abc'])('keeps the original %s if no object URL can be created', async url => {
    const { all } = editor([url]);
    const writeText = vi.fn();
    const createObjectURL = url.endsWith(',abc') ? undefined : vi.fn();
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    vi.stubGlobal('URL', Object.defineProperty(class extends URL {}, 'createObjectURL', { value: createObjectURL }));
    all('slot-action--copy')[0].click();
    await Promise.resolve();
    if (createObjectURL) expect(createObjectURL).not.toHaveBeenCalled();
    expect(writeText).toHaveBeenCalledExactlyOnceWith(url);
  });

  it.each(['denied', 'missing'])('uses a temporary read-only selection if clipboard access is %s', async mode => {
    const { all } = editor(['https://images.test/photo']);
    const clipboard = mode === 'missing' ? undefined : { writeText: vi.fn().mockRejectedValue(new Error('Denied')) };
    vi.stubGlobal('navigator', { clipboard });
    const descriptor = Object.getOwnPropertyDescriptor(document, 'execCommand');
    const selector = 'textarea[readonly]';
    const copy = vi.fn(() => document.body.querySelector<HTMLTextAreaElement>(selector)?.value);
    Object.defineProperty(document, 'execCommand', { configurable: true, value: copy });
    try {
      all('slot-action--copy')[0].click();
      await Promise.resolve();
      await Promise.resolve();
      expect(copy).toHaveBeenCalledExactlyOnceWith('copy');
      expect(copy).toHaveReturnedWith('https://images.test/photo');
      expect(document.body.querySelector(selector)).toBeNull();
    } finally {
      if (descriptor) Object.defineProperty(document, 'execCommand', descriptor);
      else Reflect.deleteProperty(document, 'execCommand');
    }
  });

  it('ignores a detached file input event without starting or clearing an upload', async () => {
    const { component, upload, busy, changed, all } = editor(['first.jpg']);
    await component['uploadFromInput'](new Event('change'), 0);
    expect(upload).not.toHaveBeenCalled();
    expect(busy).not.toHaveBeenCalled();
    expect(changed).not.toHaveBeenCalled();
    expect(all('slot.is-selected')).toEqual([all('slot')[0]]);
  });

  it('keeps the clipboard untouched for an empty slot and supports copying in a host without a DOM', async () => {
    const { component, changed } = editor();
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    await component['copySlot']('   ', 0);
    expect(writeText).not.toHaveBeenCalled();
    try {
      vi.stubGlobal('window', undefined);
      vi.stubGlobal('document', undefined);
      await component['copySlot'](' relative.jpg ', 0);
      expect(writeText).toHaveBeenCalledExactlyOnceWith('relative.jpg');
      writeText.mockRejectedValueOnce(new Error('Clipboard unavailable'));
      await component['copySlot']('retry.jpg', 1);
      expect(writeText).toHaveBeenLastCalledWith('retry.jpg');
    } finally {
      vi.unstubAllGlobals();
    }
    expect(changed).not.toHaveBeenCalled();
  });

  function detailsEditor() {
    const { fixture, component } = editor();
    fixture.componentRef.setInput('detailsEditable', true);
    fixture.componentRef.setInput('imageDetails', {
      'b.jpg': { caption: 'Other', location: 'Prague', eventId: 7 },
      'removed.jpg': { caption: 'Removed', location: 'Oslo' }
    });
    fixture.detectChanges();
    const view = component as unknown as ImageCarouselTestView;
    const saved = vi.fn();
    component.imageDetailsChange.subscribe(saved);
    const open = (url: string) => view.openDetails(url, new MouseEvent('click'));
    return { view, component, saved, open };
  }

  it('updates details validation as the location and caption change and retains metadata only for existing images', () => {
    const adapter = TestBed.inject(UI_IMAGE_DETAILS);
    vi.spyOn(adapter, 'valid').mockImplementation(details => Boolean(details?.location.trim()));
    const { view, open, saved } = detailsEditor();
    open('a.jpg');
    expect(view.detailsPopup?.headerActions[0]).toMatchObject({ disabled: true, palette: 'danger' });
    view.saveDetails();
    expect(saved).not.toHaveBeenCalled();
    view.updateLocation('a'.repeat(241));
    expect(view.detailsPopup?.headerActions[0].disabled).toBe(true);
    view.updateLocation('  Vienna ');
    view.updateCaption(' Fine   art   ');
    expect(view.detailsPopup?.headerActions[0]).toMatchObject({ disabled: false, palette: 'success' });
    view.saveDetails();
    expect(saved).toHaveBeenCalledExactlyOnceWith({
      'a.jpg': { location: 'Vienna', caption: 'Fine art' },
      'b.jpg': { location: 'Prague', caption: 'Other', eventId: 7 }
    });
    expect(view.detailsPopup).toBeNull();
  });

  it('merges the selected event into the correct image and lets the user amend the resulting draft', async () => {
    const adapter = TestBed.inject(UI_IMAGE_DETAILS);
    const select = vi.fn().mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ caption: 'At the park', location: 'Linz', eventId: 42 });
    vi.spyOn(adapter, 'field').mockReturnValue({ label: 'Event', items: [], select });
    const { view, open, saved } = detailsEditor();
    await view.selectDetailsField();
    expect(select).not.toHaveBeenCalled();
    open('b.jpg');
    await view.selectDetailsField();
    expect(view.detailsDraft?.caption).toBe('Other');
    await view.selectDetailsField();
    expect(view.detailsDraft).toMatchObject({ url: 'b.jpg', caption: 'At the park', location: 'Linz' });
    view.updateLocation('Graz');
    view.saveDetails();
    expect(saved).toHaveBeenCalledExactlyOnceWith({
      'b.jpg': { caption: 'At the park', location: 'Graz', eventId: 42 }
    });
  });

  it.each(['disabled', 'different image', 'canceled'])('ignores a late event selection after the draft is %s', async mode => {
    const adapter = TestBed.inject(UI_IMAGE_DETAILS);
    const select = vi.fn().mockResolvedValue({ caption: 'Stale', location: 'Old town' });
    vi.spyOn(adapter, 'field').mockReturnValue({ label: 'Event', items: [], select });
    const { view, open, component, saved } = detailsEditor();
    open('a.jpg');
    const pending = view.selectDetailsField();
    if (mode === 'disabled') component.setDisabledState(true);
    if (mode === 'different image') open('b.jpg');
    if (mode === 'canceled') view.detailsPopup?.onClose();
    await pending;
    if (mode === 'different image') {
      expect(view.detailsDraft).toMatchObject({ url: 'b.jpg', caption: 'Other' });
    } else {
      view.updateLocation('Unexpected');
      view.saveDetails();
      expect(view.detailsDraft?.location ?? '').toBe('');
    }
    expect(saved).not.toHaveBeenCalled();
  });

  it('does not save a draft if its image has disappeared from the model', () => {
    const { view, open, component, saved } = detailsEditor();
    open('a.jpg');
    view.updateCaption('Removed');
    component.writeValue(['b.jpg']);
    view.saveDetails();
    expect(saved).not.toHaveBeenCalled();
  });

});

interface ImageCarouselTestView {
  detailsDraft: { url: string; caption: string; location: string } | null;
  detailsPopup: { headerActions: { disabled: boolean; palette: string }[]; onClose(): void } | null;
  openDetails(url: string, event: Event): void;
  saveDetails(): void;
  updateLocation(value: string): void;
  updateCaption(value: string): void;
  selectDetailsField(): Promise<void>;
  imageSlots: () => Array<string | null>;
  selectedPreviewUrl: (slots: readonly (string | null)[]) => string | null;
  slotImageUrl: (imageUrl: string | null) => string | null;
  removeSlot: (imageUrl: string, slotIndex: number) => void;
}

function managedImageUrl(variant: 'small' | 'medium' | 'large'): string {
  return `/api/media/public?key=${encodeURIComponent(`images/owner/article/upload-1/${variant}.webp`)}`;
}
