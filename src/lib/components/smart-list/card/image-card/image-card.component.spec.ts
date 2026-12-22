import { TestBed } from '@angular/core/testing';
import { ImageCardComponent, UI_IMAGE_URLS, type ImageCardData } from '../../../../../public-api';

describe('ImageCardComponent', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('resolves the image once per card and renders the label and text from that card', () => {
    const variantUrl = vi.fn(() => '');
    TestBed.configureTestingModule({ providers: [{ provide: UI_IMAGE_URLS, useValue: { variantUrl } }] });
    const fixture = TestBed.createComponent(ImageCardComponent);
    fixture.componentRef.setInput('card', {
      id: 'id', imageUrl: ' portrait.webp ', title: ' Title ', subtitle: 'Place', label: 'New', placeholderLabel: 'AB'
    } satisfies ImageCardData);
    fixture.detectChanges();
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    expect(variantUrl).toHaveBeenCalledExactlyOnceWith('portrait.webp', 'medium');
    expect(root.querySelector('.ui-image-card__title')?.textContent).toBe('Title');
    expect(root.querySelector('.ui-image-card__placeholder')?.textContent).toBe('AB');
    expect(root.querySelector('.ui-image-card__label')?.textContent).toBe('New');
  });

  it('keeps the menu and media controls in their selected corners when the card changes', () => {
    const fixture = TestBed.createComponent(ImageCardComponent);
    const card: ImageCardData = {
      id: 'one', title: 'A', layout: 'overlay',
      menu: { id: 'first', position: 'bottom-right', items: [{ id: 'edit', label: 'Edit' }] },
      mediaActions: [{ id: 'view', icon: 'visibility' }]
    };
    const selected = vi.fn();
    fixture.componentInstance.mediaAction.subscribe(selected);
    fixture.componentRef.setInput('card', card);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('.ui-image-card__actions--bottom-right app-menu-trigger')).not.toBeNull();
    root.querySelector<HTMLButtonElement>('.ui-image-card__actions--top-right button')!.click();
    expect(selected).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 'one', card, action: card.mediaActions![0] }));
    fixture.componentRef.setInput('card', {
      ...card, id: 'two', menu: { items: [] }, mediaActions: [{ id: 'view', icon: 'visibility', disabled: true }]
    });
    fixture.detectChanges();
    expect(root.querySelector('.ui-image-card__actions--bottom-right')).toBeNull();
    expect(root.querySelector('app-menu-trigger')).toBeNull();
    root.querySelector<HTMLButtonElement>('.ui-image-card__actions--top-right button')!.click();
    expect(selected).toHaveBeenCalledTimes(1);
  });
});
