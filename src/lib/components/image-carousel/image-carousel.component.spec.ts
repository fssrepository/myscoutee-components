import { Directive, Input } from '@angular/core';
import { LazyBgImageDirective, ImageCarouselComponent } from '../../../public-api';

@Directive({selector: '[appLazyBgImage]', standalone: true})
class TestImageDirective { @Input() appLazyBgImage: string | null = null; }
import { TestBed } from '@angular/core/testing';

import { UI_TRANSLATIONS, UI_IMAGE_UPLOAD } from '../../../public-api';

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

  it('read-only editor selects every stored image and exposes details without mutation controls', () => {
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
    expect(c.detailsPopupModel().headerActions).toEqual([]);
    c.updateCaption('Changed');
    expect(c.detailsDraft.caption).toBe('Second photo');
    const changed = vi.fn(); c.imageDetailsChange.subscribe(changed);
    c.saveDetails();
    expect(changed).not.toHaveBeenCalled();
  });

  it('edits details in a draft, cancels without change, and emits only on the tick action', () => {
    const fixture = TestBed.createComponent(ImageCarouselComponent);
    const c = fixture.componentInstance as any;
    c.detailsEditable = true; c.writeValue(['a.jpg']);
    c.imageDetails = { 'a.jpg': { location: 'Budapest', caption: 'Old caption' } };
    const changed = vi.fn(); c.imageDetailsChange.subscribe(changed);
    c.openDetails('a.jpg', new Event('click'));
    c.updateCaption('x'.repeat(50));
    expect(c.detailsDraft.caption.length).toBe(40);
    c.detailsPopupModel().onClose(); expect(changed).not.toHaveBeenCalled();
    c.openDetails('a.jpg', new Event('click')); c.updateCaption('New caption');
    c.detailsPopupModel().onAction();
    expect(changed).toHaveBeenCalledWith({ 'a.jpg': {location: 'Budapest', caption: 'New caption'} });
    c.readOnly = true; c.openDetails('a.jpg', new Event('click'));
    expect(c.detailsDraft).toBeNull();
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

});

interface ImageCarouselTestView {
  imageSlots: () => Array<string | null>;
  selectedPreviewUrl: (slots: readonly (string | null)[]) => string | null;
  slotImageUrl: (imageUrl: string | null) => string | null;
  removeSlot: (imageUrl: string, slotIndex: number) => void;
}

function managedImageUrl(variant: 'small' | 'medium' | 'large'): string {
  return `/api/media/public?key=${encodeURIComponent(`images/owner/article/upload-1/${variant}.webp`)}`;
}
