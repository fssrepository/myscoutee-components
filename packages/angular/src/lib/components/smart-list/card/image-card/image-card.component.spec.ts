import { TestBed } from '@angular/core/testing';
import { AppMenuDispatcher, ImageCardComponent, UI_IMAGE_URLS, type ImageCardData } from '@fssrepository/myscoutee-components';

describe('ImageCardComponent', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('moves the photo loader, label and trimmed caption into the overlay and restores the fallback on a missing photo', () => {
    const fixture = TestBed.createComponent(ImageCardComponent);
    const root: HTMLElement = fixture.nativeElement;
    const card: ImageCardData = {
      id: 'sunrise', imageUrl: '/view.webp', title: 'Sunrise', subtitle: ' East ', detail: ' At dawn ',
      label: ' New ', placeholderLabel: ' View unavailable ', placeholderIcon: ' landscape '
    };
    const show = (data: ImageCardData) => {
      fixture.componentRef.setInput('card', data);
      fixture.detectChanges();
    };
    show(card);
    expect(root.querySelector('.ui-image-card__media .ui-image-card__image-loader')).not.toBeNull();
    expect(root.querySelector('.ui-image-card__placeholder')).toBeNull();
    expect(root.querySelector('.ui-image-card__body .ui-image-card__detail')?.textContent).toBe('At dawn');
    show({...card, layout: 'overlay'});
    expect(root.querySelector('.ui-image-card__media')).toBeNull();
    expect(root.querySelector('.ui-image-card__image-loader--overlay')).not.toBeNull();
    expect(root.querySelector('.ui-image-card__overlay-placeholder--has-image')).not.toBeNull();
    expect(root.querySelector('.ui-image-card__label--overlay')?.textContent).toBe('New');
    expect(root.querySelector('.ui-image-card__overlay-meta .ui-image-card__subtitle')?.textContent).toBe('East');
    expect(root.querySelector('.ui-image-card__overlay-meta .ui-image-card__detail')?.textContent).toBe('At dawn');
    show({...card, layout: 'overlay', imageUrl: ''});
    expect(root.querySelector('.ui-image-card__image-loader, .ui-image-card__overlay-placeholder--has-image')).toBeNull();
    expect(root.querySelector('.ui-image-card__overlay-placeholder mat-icon')?.textContent).toBe('landscape');
    expect(root.querySelector('.ui-image-card__overlay-placeholder span')?.textContent).toBe('View unavailable');
  });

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

  it('uses the image identity for an unnamed menu and rejects a pending disabled action', () => {
    const fixture = TestBed.createComponent(ImageCardComponent);
    const root: HTMLElement = fixture.nativeElement;
    const action = vi.fn();
    fixture.componentInstance.mediaAction.subscribe(action);
    fixture.componentRef.setInput('card', {
      id: 'portrait', title: 'Guest', layout: 'overlay', menu: { items: [{ id: 'edit', label: 'Edit' }] },
      mediaActions: [{ id: 'view', icon: 'visibility', position: 'bottom-left', disabled: true }]
    });
    fixture.detectChanges();
    const button = root.querySelector<HTMLButtonElement>('.ui-image-card__actions--bottom-left button')!;
    expect(button.disabled).toBe(true);
    button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(action).not.toHaveBeenCalled();
    root.querySelector<HTMLButtonElement>('app-menu-trigger button')!.click();
    expect(TestBed.inject(AppMenuDispatcher).activeMenu()?.id).toBe('image-card-actions-portrait');
  });

  it('updates selected icons, status, badge flags and custom classes on a reused card', () => {
    const fixture = TestBed.createComponent(ImageCardComponent);
    const media = { id: 'like', icon: 'favorite_border', selected: true, position: 'top-left' };
    const show = (card: object) => {
      fixture.componentRef.setInput('card', { id: 'p', title: 'Picture', layout: 'overlay', ...card });
      fixture.detectChanges();
    };
    show({ toneClass: 'first second', statusChip: { label: 'New', tone: 'success', palette: 'green', className: 'custom chip' },
      badge: { label: 'Draft', active: true, pending: true, disabled: true, className: 'custom draft' },
      mediaActions: [{ ...media, selectedIcon: 'favorite', className: 'custom heart' }] });
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.first.second')).not.toBeNull();
    expect(root.querySelector('.chip.custom.ui-image-card__status-chip--with-label.ui-image-card__status-chip--palette-green')?.textContent).toContain('New');
    expect(root.querySelector('.draft.custom.ui-image-card__badge--active.ui-image-card__badge--pending.ui-image-card__badge--disabled')?.textContent).toContain('Draft');
    expect(root.querySelector('.is-selected.heart.custom')?.textContent?.trim()).toBe('favorite');
    show({ statusChip: { icon: 'star' }, badge: { label: 'Ok' }, mediaActions: [media] });
    expect(root.querySelector('.custom')).toBeNull();
    expect(root.querySelector('.ui-image-card__status-chip--default')?.textContent).toContain('star');
    expect(root.querySelector('.is-selected')?.textContent?.trim()).toBe('favorite_border');
  });
});
