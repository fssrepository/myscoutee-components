import { TestBed } from '@angular/core/testing';
import { UI_IMAGE_URLS, type InfoCardData } from '@fssrepository/myscoutee-components/core';
import { InfoCardComponent } from './info-card.component';

describe('InfoCard shared overlay presentation', () => {
  beforeEach(() => vi.stubGlobal('matchMedia', () => ({ matches: false })));
  afterEach(() => { TestBed.resetTestingModule(); vi.unstubAllGlobals(); });

  function interactiveCard(options: Partial<InfoCardData> = {}, resolveVariant = false) {
    const variantUrl = vi.fn((url?: string | null) => resolveVariant ? url ?? '' : '');
    TestBed.configureTestingModule({ providers: [{ provide: UI_IMAGE_URLS, useValue: {
      variantUrl, resolveSourceUrl: (url: string) => url, cardFallbackUrl: ''
    } }] });
    const fixture = TestBed.createComponent(InfoCardComponent);
    const root: HTMLElement = fixture.nativeElement;
    const card: InfoCardData = { id: 'booking', title: 'Booking', clickable: true, imageUrls: ['one', 'two'], ...options };
    const events = {
      cardClick: vi.fn(), menuRequest: vi.fn(), menuAction: vi.fn(), selectionChange: vi.fn(),
      mediaStartClick: vi.fn(), mediaEndClick: vi.fn()
    };
    for (const key of Object.keys(events) as (keyof typeof events)[]) {
      fixture.componentInstance[key].subscribe(events[key]);
    }
    fixture.componentRef.setInput('card', card);
    fixture.detectChanges();
    const control = (selector: string) => root.querySelector<HTMLButtonElement>(selector)!;
    return { fixture, card, root, control, variantUrl, ...events };
  }

  it('omits the menu title when an imported draft has only a description', () => {
    const {fixture, control, menuRequest} = interactiveCard();
    fixture.componentRef.setInput('card', {id: 'draft', menuActions: ['edit'], description: 'Draft'});
    fixture.detectChanges();
    control('.ui-info-card__menu-trigger').click();
    expect(menuRequest).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({title: null}));
  });

  it('uses the active gallery image for the loader and placeholder without a separate cover URL', () => {
    const {fixture, card, control, root, variantUrl} = interactiveCard({imageUrls: ['/first.webp', '/second.webp']}, true);
    const media = control('.ui-info-card__media');
    const checkPhoto = (url: string) => {
      expect(variantUrl).toHaveBeenLastCalledWith(url, 'medium');
      expect(media.classList).not.toContain('ui-info-card__media--placeholder');
      expect(root.querySelector('.ui-info-card__placeholder-icon')).toBeNull();
      expect(root.querySelector('.ui-info-card__image-loader')).not.toBeNull();
    };
    checkPhoto('/first.webp');
    control('article').click();
    fixture.detectChanges();
    checkPhoto('/second.webp');
    fixture.componentRef.setInput('card', {...card, imageUrls: []});
    fixture.detectChanges();
    expect(media.classList).toContain('ui-info-card__media--placeholder');
    expect(control('.ui-info-card__placeholder-icon').textContent).toBe('image_not_supported');
    expect(root.querySelector('.ui-info-card__image-loader')).toBeNull();
  });

  it('activates the gallery on Enter and offers the current image and configured actions to the menu', () => {
    const { card, control, menuRequest, cardClick, variantUrl } = interactiveCard({
      menuTitle: '  Options  ', menuActions: ['edit', 'delete'], menuBadgeCount: 3
    });
    const article = control('article');
    article.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(variantUrl).toHaveBeenLastCalledWith('two', 'medium');
    expect(cardClick).toHaveBeenCalledExactlyOnceWith({ id: card.id, card });
    const trigger = control('.ui-info-card__menu-trigger');
    expect(trigger.getAttribute('aria-haspopup')).toBe('menu');
    expect(control('.ui-info-card__menu-counter').textContent?.trim()).toBe('3');
    trigger.click();
    expect(menuRequest).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      id: card.id, card, triggerElement: trigger, title: 'Options', actions: ['edit', 'delete'], imageUrl: 'two'
    }));
    expect(cardClick).toHaveBeenCalledOnce();
    article.click();
    expect(variantUrl).toHaveBeenLastCalledWith('one', 'medium');
  });

  it('renders a title cover instead of fetching the asset photo and clears stale secondary labels when reused', () => {
    const {fixture, card, control, root, variantUrl} = interactiveCard({
      id: 'asset:42', title: 'Boardroom', mediaMode: 'title', mediaTone: 'neutral',
      mediaTitle: ' 12 seats ', mediaSubtitle: ' Available ', mediaIcon: ' meeting_room ',
      imageUrl: '/room.webp', imageUrls: undefined, surfaceTone: 'published', state: 'active',
      accentHue: 395, groupLabel: 'Rooms'
    });
    const article = control('article');
    expect(article.classList).toContain('ui-info-card--owned-asset');
    expect(article.classList).toContain('ui-info-card--tone-published');
    expect(article.classList).toContain('ui-info-card--state-active');
    expect(article.getAttribute('data-group-label')).toBe('Rooms');
    expect(article.style.getPropertyValue('--ui-info-card-accent-hue')).toBe('360');
    const title = control('.ui-info-card__media-title-content');
    expect(title.querySelector('mat-icon')?.textContent).toBe('meeting_room');
    expect(title.querySelector('strong')?.textContent).toBe('12 seats');
    expect(title.querySelector('small')?.textContent).toBe('Available');
    expect(root.querySelector('.ui-info-card__image-loader, .ui-info-card__placeholder-icon')).toBeNull();
    fixture.componentRef.setInput('card', {...card, id: 'summary', mediaIcon: null, mediaTitle: null,
      mediaSubtitle: ' ', surfaceTone: 'default', state: 'default', accentHue: -10});
    fixture.detectChanges();
    expect(title.querySelector('strong')?.textContent).toBe('Boardroom');
    expect(title.querySelector('small, mat-icon')).toBeNull();
    expect(article.classList).not.toContain('ui-info-card--owned-asset');
    expect(article.classList).not.toContain('ui-info-card--tone-published');
    expect(article.classList).not.toContain('ui-info-card--state-active');
    expect(article.style.getPropertyValue('--ui-info-card-accent-hue')).toBe('0');
    expect(variantUrl).not.toHaveBeenCalled();
  });

  it('limits only metadata, preserves literal detail rows and still shows a full read-only occupancy count', () => {
    const {fixture, card, control, root} = interactiveCard({
      metaRows: ['Floor 2', 'East', 'Building A'], metaRowsLimit: 2,
      detailRows: ['ID-43', 'A-12'], detailStyle: 'mono', i18nIgnoreContent: true,
      mediaEnd: {interactive: false, pendingCount: 4, tone: 'full', label: '8/8'}
    });
    const rows = (selector: string) => Array.from(root.querySelectorAll(selector), row => row.textContent?.trim());
    expect(rows('.ui-info-card__meta-row')).toEqual(['Floor 2', 'East']);
    expect(rows('.ui-info-card__detail-row--mono[data-i18n-ignore]')).toEqual(['ID-43', 'A-12']);
    const status = control('[data-guide-field="card-static-state"]');
    expect(status.classList).toContain('asset-occupancy-badge-full');
    expect(status.querySelector('[data-guide-field="card-pending-count"]')?.textContent?.trim()).toBe('4');
    fixture.componentRef.setInput('card', {...card, metaRowsLimit: 0, detailStyle: null, i18nIgnoreContent: false});
    fixture.detectChanges();
    expect(rows('.ui-info-card__meta-row')).toEqual(card.metaRows);
    expect(rows('.ui-info-card__detail-row')).toEqual(card.detailRows);
    expect(root.querySelector('.ui-info-card__detail-row--mono, .ui-info-card__detail-row[data-i18n-ignore]')).toBeNull();
  });

  it('resets the gallery on image replacement and keeps an explicitly untitled menu on a standalone photo', () => {
    const {fixture, card, control, menuRequest, root} = interactiveCard({hasMenuOptions: true}, true);
    control('article').click();
    fixture.detectChanges();
    control('.ui-info-card__menu-trigger').click();
    expect(menuRequest).toHaveBeenLastCalledWith(expect.objectContaining({imageUrl: 'two', title: 'Booking', actions: []}));
    fixture.componentRef.setInput('card', {...card, imageUrls: ['third', 'fourth']});
    fixture.detectChanges();
    expect(control('.ui-info-card__image-progress span').classList).toContain('is-current');
    control('.ui-info-card__menu-trigger').click();
    expect(menuRequest).toHaveBeenLastCalledWith(expect.objectContaining({imageUrl: 'third'}));
    fixture.componentRef.setInput('card', {...card, clickable: false, imageUrls: undefined,
      imageUrl: 'fallback.webp', menuTitle: null});
    fixture.detectChanges();
    expect(root.querySelector('.ui-info-card__image-progress')).toBeNull();
    expect(control('.ui-info-card__image-loader').getAttribute('aria-hidden')).toBe('true');
    expect(control('article').hasAttribute('tabindex')).toBe(false);
    control('.ui-info-card__menu-trigger').click();
    expect(menuRequest).toHaveBeenLastCalledWith(expect.objectContaining({imageUrl: 'fallback.webp', title: null}));
  });

  it('uses the small avatar version and resolves a custom image-only action from its accessible label', () => {
    const {fixture, card, control, variantUrl, menuAction} = interactiveCard();
    variantUrl.mockReturnValue('data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==');
    fixture.componentRef.setInput('card', {...card, mediaMode: 'title',
      mediaStart: {imageUrl: '/owner.png', actionId: 'owner-details', ariaLabel: 'Show owner'}});
    fixture.detectChanges();
    expect(variantUrl).toHaveBeenLastCalledWith('/owner.png', 'small');
    const owner = control('[data-guide-field="card-badge-start"]');
    expect(owner.querySelector('.ui-info-card__overlay-avatar-image')?.getAttribute('aria-hidden')).toBe('true');
    expect(owner.getAttribute('aria-label')).toBe('Show owner');
    owner.click();
    expect(menuAction).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      action: expect.objectContaining({id: 'owner-details', label: 'Show owner', icon: 'touch_app'})
    }));
  });

  it.each(['positive', 'negative'] as const)('uses the %s accessory tone only on badge layouts', tone => {
    const {control} = interactiveCard({
      mediaStart: {layout: 'badge-with-leading-accessory', leadingAccessory: {label: '3', tone}, ariaLabel: 'Replies'},
      mediaEnd: {layout: 'avatar-metric', leadingAccessory: {icon: 'person', tone}, detailIcon: 'favorite', ariaLabel: 'Favorites'}
    });
    const toneClass = 'ui-info-card__overlay-leading-accessory--tone-' + tone;
    expect(control('.ui-info-card__overlay-action--start .ui-info-card__overlay-leading-accessory').classList).toContain(toneClass);
    expect(control('.ui-info-card__overlay-action--end .ui-info-card__overlay-leading-accessory').classList).not.toContain(toneClass);
    expect(control('.ui-info-card__overlay-detail mat-icon').textContent).toBe('favorite');
  });

  it.each([
    ['selection', '.ui-info-card__selection'],
    ['media', '.ui-info-card__overlay-action--end'],
    ['footer', '.ui-info-card__footer-chip']
  ])('does not open the card or rotate the gallery when Enter targets its %s button', (_kind, selector) => {
    const { control, cardClick, variantUrl } = interactiveCard({
      selection: { selected: false, ariaLabel: 'Choose' }, mediaEnd: { label: 'Details' },
      footerChips: [{ label: 'Edit', actionId: 'edit' }]
    });
    const button = control(selector);
    expect(button.tagName).toBe('BUTTON');
    const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    button.dispatchEvent(enter);
    expect(enter.defaultPrevented).toBe(false);
    button.click();
    expect(cardClick).not.toHaveBeenCalled();
    expect(variantUrl).toHaveBeenCalledExactlyOnceWith('one', 'medium');
  });

  it('keeps selection, media details and profile metrics independent of the gallery', () => {
    const { card, control, selectionChange, cardClick, mediaStartClick, mediaEndClick, menuAction, variantUrl } = interactiveCard({
      selection: { selected: true, ariaLabel: 'Choose this booking' },
      mediaStart: { layout: 'avatar-metric', label: 'Profile', leadingAccessory: { label: 'AL', tone: 'woman' },
        detailLabel: '4.9', detailIcon: 'star' },
      mediaEnd: { layout: 'badge-with-leading-accessory', label: 'Seats', leadingAccessory: { icon: 'groups', tone: 'man' },
        pendingCount: 2, progressRing: true }
    });
    const selection = control('.ui-info-card__selection');
    expect(selection.getAttribute('aria-pressed')).toBe('true');
    selection.click();
    expect(selectionChange).toHaveBeenCalledOnce();
    const start = control('[data-guide-field=card-badge-start]');
    expect(start.textContent).toContain('AL');
    expect(start.querySelector('.ui-info-card__overlay-detail')?.textContent).toContain('4.9');
    start.click();
    const end = control('[data-guide-field=card-badge-end]');
    expect(end.querySelector('.ui-info-card__pending-badge')?.textContent).toContain('2');
    expect(end.querySelector('.ui-info-card__overlay-action-ring')).not.toBeNull();
    end.click();
    expect(mediaStartClick).toHaveBeenCalledExactlyOnceWith({ id: card.id, card });
    expect(mediaEndClick).toHaveBeenCalledExactlyOnceWith({ id: card.id, card });
    expect(menuAction).not.toHaveBeenCalled();
    expect(cardClick).not.toHaveBeenCalled();
    expect(variantUrl).toHaveBeenCalledOnce();
  });

  it('dispatches both registered and custom media actions and resolves the selected label and icon', () => {
    const { card, control, mediaStartClick, mediaEndClick, menuAction, cardClick } = interactiveCard({
      mediaStart: { label: 'Edit', actionId: 'edit' },
      mediaEnd: { label: 'Pin', icon: 'pin', selected: true, selectedLabel: 'Unpin', selectedIcon: 'close', actionId: ' unpin ' }
    });
    control('[data-guide-field=card-badge-start]').click();
    expect(menuAction).toHaveBeenLastCalledWith({
      id: card.id, card, actionId: 'edit', action: { id: 'edit', label: 'edit', icon: 'edit', tone: 'accent' }
    });
    const end = control('[data-guide-field=card-badge-end]');
    expect(end.getAttribute('aria-label')).toBe('Unpin');
    end.click();
    expect(menuAction).toHaveBeenLastCalledWith({
      id: card.id, card, actionId: 'unpin', action: { id: 'unpin', label: 'Unpin', icon: 'close' }
    });
    expect(mediaStartClick).not.toHaveBeenCalled();
    expect(mediaEndClick).not.toHaveBeenCalled();
    expect(cardClick).not.toHaveBeenCalled();
  });

  it('uses the default style and configured icon for the route footer action', () => {
    const {control, menuAction} = interactiveCard({footerChips: [{label: 'Directions', actionId: 'route'}]});
    const route = control('button.ui-info-card__footer-chip');
    expect(route.classList).toContain('ui-info-card__footer-chip--action-default');
    expect(route.querySelector('mat-icon')?.textContent?.trim()).toBe('route');
    route.click();
    expect(menuAction).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      actionId: 'route', action: {id: 'route', label: 'Directions', icon: 'route'}
    }));
  });

  it('makes only known footer actions interactive and keeps disabled overlays out of keyboard navigation', () => {
    const { control, root, selectionChange, menuAction, cardClick } = interactiveCard({
      mediaStart: { disabled: true, label: 'Private' }, mediaEnd: { interactive: false, label: 'Closed' },
      selection: { selected: false, disabled: true, ariaLabel: 'Unavailable' },
      footerChips: [
        { label: 'Read only', actionId: 'unknown' },
        { label: 'Saved', toneClass: 'saved' },
        { label: 'Discard booking', actionId: 'delete', icon: 'cancel', ariaLabel: 'Remove booking' }
      ]
    });
    expect(root.querySelector('button.ui-info-card__overlay-action')).toBeNull();
    expect(root.querySelectorAll('span.ui-info-card__overlay-action[aria-hidden=true]')).toHaveLength(2);
    control('.ui-info-card__selection').click();
    expect(selectionChange).not.toHaveBeenCalled();
    expect(root.querySelectorAll('button.ui-info-card__footer-chip')).toHaveLength(1);
    expect(root.querySelector('span.saved')?.textContent?.trim()).toBe('Saved');
    const remove = control('button.ui-info-card__footer-chip');
    expect(remove.getAttribute('aria-label')).toBe('Remove booking');
    remove.click();
    expect(menuAction).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      actionId: 'delete', action: { id: 'delete', label: 'Discard booking', icon: 'cancel', tone: 'destructive' }
    }));
    expect(cardClick).not.toHaveBeenCalled();
  });

  it('activates a single photo without advancing and distinguishes custom actions from menu defaults', () => {
    const { card, control, cardClick, menuAction, menuRequest, variantUrl, root } = interactiveCard({
      title: '  ', menuActions: ['edit'], imageUrl: '/single.webp', imageUrls: undefined,
      mediaStart: { layout: 'avatar-metric', detailLabel: '7', actionId: 'rating-history' },
      mediaEnd: { layout: 'badge-with-leading-accessory', label: 'Guest', actionId: 'visitor' },
      footerChips: [{ label: '', ariaLabel: 'Edit record', actionId: 'edit' }]
    });
    variantUrl.mockClear();
    control('article').click();
    expect(cardClick).toHaveBeenCalledExactlyOnceWith({ id: card.id, card });
    expect(variantUrl).not.toHaveBeenCalled();
    control('.ui-info-card__menu-trigger').click();
    expect(menuRequest).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ title: null, imageUrl: '/single.webp' }));
    expect(control('.ui-info-card__overlay-detail').textContent?.trim()).toBe('7');
    expect(root.querySelector('.ui-info-card__overlay-leading-accessory')).toBeNull();
    control('[data-guide-field=card-badge-start]').click();
    expect(menuAction).toHaveBeenLastCalledWith(expect.objectContaining({
      action: expect.objectContaining({ id: 'rating-history', label: 'rating-history', icon: 'touch_app' })
    }));
    control('button.ui-info-card__footer-chip').click();
    expect(menuAction).toHaveBeenLastCalledWith(expect.objectContaining({
      action: { id: 'edit', label: 'edit', icon: 'edit', tone: 'accent' }
    }));
    expect(cardClick).toHaveBeenCalledOnce();
  });

  it('drops queued control events when the backing card has been cleared before rendering', () => {
    const { fixture, root, cardClick, menuAction, menuRequest, mediaStartClick, mediaEndClick, control } = interactiveCard({
      menuActions: ['edit'], mediaStart: { label: 'Start' }, mediaEnd: { label: 'End' },
      footerChips: [{ label: 'Edit', actionId: 'edit' }]
    });
    const buttons = root.querySelectorAll('button');
    expect(buttons).toHaveLength(4);
    fixture.componentRef.setInput('card', null);
    buttons.forEach(button => button.click());
    fixture.detectChanges();
    expect(root.querySelector('button, .ui-info-card__image-progress')).toBeNull();
    expect(control('article').hasAttribute('tabindex')).toBe(false);
    expect(cardClick).not.toHaveBeenCalled();
    expect(menuRequest).not.toHaveBeenCalled();
    expect(menuAction).not.toHaveBeenCalled();
    expect(mediaStartClick).not.toHaveBeenCalled();
    expect(mediaEndClick).not.toHaveBeenCalled();
  });

  it('uses the space of missing header rows for the description as the card changes', () => {
    const fixture = TestBed.createComponent(InfoCardComponent);
    const root: HTMLElement = fixture.nativeElement;
    const card = { id: 'preview', title: '', titleLines: 2, description: 'Body', descriptionLines: 3 };
    const update = (changes: object, lines: number) => {
      fixture.componentRef.setInput('card', { ...card, ...changes });
      fixture.detectChanges();
      const body = root.querySelector<HTMLElement>('.ui-info-card__description')!;
      expect(body.style.getPropertyValue('--ui-info-card-description-lines')).toBe(String(lines));
      return body;
    };

    const body = update({}, 6);
    expect(root.querySelector('.ui-info-card__head')).toBeNull();
    expect(body.previousElementSibling?.classList.contains('ui-info-card__media')).toBe(true);
    fixture.changeDetectorRef.markForCheck();
    fixture.detectChanges();
    expect(root.querySelector('.ui-info-card__description')).toBe(body);
    update({ title: '  ', metaRows: ['Date'] }, 5);
    expect(root.querySelector('.ui-info-card__title')).toBeNull();
    expect(root.querySelector('.ui-info-card__meta-row')?.textContent).toBe('Date');
    update({ hasMenuOptions: true }, 5);
    expect(root.querySelector('.ui-info-card__menu-trigger')).not.toBeNull();
    update({ leadingIcon: { icon: 'event' } }, 5);
    expect(root.querySelector('.ui-info-card__leading')).not.toBeNull();
    update({ title: 'Details' }, 3);
    expect(root.querySelector('.ui-info-card__title')?.textContent).toBe('Details');
    update({ titleLines: 1 }, 5);
    update({ titleLines: undefined, descriptionLines: undefined }, 2);
  });

  it('only limits the title or enlarges text on cards configured to do so', () => {
    const fixture = TestBed.createComponent(InfoCardComponent);
    const root: HTMLElement = fixture.nativeElement;
    const card = { id: 'sample', title: 'A title that may wrap', description: 'Body' };
    for (const settings of [{ titleLines: 1, textSize: 'large' }, { titleLines: 2 }, {}]) {
      fixture.componentRef.setInput('card', { ...card, ...settings });
      fixture.detectChanges();
      const title = root.querySelector<HTMLElement>('.ui-info-card__title')!;
      expect(title.textContent).toBe(card.title);
      expect(title.classList.contains('ui-info-card__title--limited')).toBe(!!settings.titleLines);
      expect(title.style.getPropertyValue('--ui-info-card-title-lines')).toBe(String(settings.titleLines ?? ''));
      expect(root.querySelector('.ui-info-card--large-text') !== null).toBe(settings.textSize === 'large');
    }
  });

  it.each([true, false])('preserves badge classes and independent actions when interactive=%s', interactive => {
    const fixture = TestBed.createComponent(InfoCardComponent);
    const card = { id: 'card', title: 'Details', clickable: true,
      mediaStart: { label: 'Start', variant: 'avatar', shape: 'circle', layout: 'avatar-metric', tone: 'stage-active', interactive },
      mediaEnd: { label: 'End', tone: 'full', interactive } };
    fixture.componentRef.setInput('card', card);
    const startClick = vi.fn(), endClick = vi.fn(), cardClick = vi.fn();
    fixture.componentInstance.mediaStartClick.subscribe(startClick);
    fixture.componentInstance.mediaEndClick.subscribe(endClick);
    fixture.componentInstance.cardClick.subscribe(cardClick);
    fixture.detectChanges();
    const start = fixture.nativeElement.querySelector('.ui-info-card__overlay-action--start') as HTMLElement;
    const end = fixture.nativeElement.querySelector('.ui-info-card__overlay-action--end') as HTMLElement;
    for (const suffix of ['avatar', 'shape-circle', 'layout-avatar-metric', 'tone-stage-active']) {
      expect(start.classList.contains('ui-info-card__overlay-action--' + suffix)).toBe(true);
    }
    expect(end.classList.contains('ui-info-card__overlay-action--badge')).toBe(true);
    expect(end.classList.contains('ui-info-card__overlay-action--tone-full')).toBe(true);
    expect(end.classList.contains('asset-occupancy-badge-full')).toBe(true);
    expect(start.tagName).toBe(interactive ? 'BUTTON' : 'SPAN');
    expect(end.tagName).toBe(interactive ? 'BUTTON' : 'SPAN');
    if (interactive) {
      start.click(); end.click();
      expect(startClick).toHaveBeenCalledOnce();
      expect(endClick).toHaveBeenCalledOnce();
      expect(cardClick).not.toHaveBeenCalled();
    } else {
      expect(start.getAttribute('aria-hidden')).toBe('true');
      expect(end.getAttribute('aria-hidden')).toBe('true');
    }
    fixture.componentRef.setInput('card', { ...card, mediaStart: { ...card.mediaStart, tone: 'green' } });
    fixture.detectChanges();
    expect(start.classList.contains('ui-info-card__overlay-action--tone-stage-active')).toBe(false);
    expect(start.classList.contains('ui-info-card__overlay-action--tone-green')).toBe(true);
    fixture.destroy();
  });
  it.each(['avatar-metric', 'badge-with-leading-accessory'] as const)('keeps %s accessory tones and translation boundaries', layout => {
    const fixture = TestBed.createComponent(InfoCardComponent);
    const label = 'Person';
    fixture.componentRef.setInput('card', { id: 'accessory', title: 'Card', mediaStart: {
      label: 'Metric', layout, leadingAccessory: { label, icon: 'person', tone: 'tone-3' }, interactive: false
    } });
    fixture.detectChanges();
    const accessory = fixture.nativeElement.querySelector('.ui-info-card__overlay-leading-accessory') as HTMLElement;
    expect(accessory.classList.contains('ui-info-card__overlay-leading-accessory--tone-tone-3')).toBe(true);
    expect(accessory.classList.contains('ui-info-card__overlay-leading-accessory--' + (layout === 'avatar-metric' ? layout : 'badge'))).toBe(true);
    expect(accessory.querySelector('[data-i18n-ignore]') !== null).toBe(layout === 'avatar-metric');
    expect(accessory.textContent).toContain(label);
    fixture.destroy();
  });


  it('keeps badge work out of view checks and changes the image independently', () => {
    const variantUrl = vi.fn(() => '');
    TestBed.configureTestingModule({ providers: [{ provide: UI_IMAGE_URLS, useValue: { variantUrl } }] });
    const fixture = TestBed.createComponent(InfoCardComponent);
    const root: HTMLElement = fixture.nativeElement;
    const input = {
      id: 'list-item', title: 'Preview', imageUrls: ['one', 'two'],
      mediaBottomEnd: { tone: 'stage-active', label: 'Active' }
    };
    fixture.componentRef.setInput('card', input);
    fixture.detectChanges();
    const bottom = fixture.componentInstance['bottom'];
    const badge = root.querySelector('[data-guide-field="card-state-end"]')!;
    expect(badge.classList.contains('ui-info-card__overlay-action--tone-stage-active')).toBe(true);
    for (let i = 0; i < 20; i++) {
      fixture.changeDetectorRef.markForCheck();
      fixture.detectChanges();
      expect(fixture.componentInstance['bottom']).toBe(bottom);
    }
    expect(variantUrl).toHaveBeenCalledExactlyOnceWith('one', 'medium');
    root.querySelector('article')!.click();
    fixture.detectChanges();
    expect(variantUrl).toHaveBeenCalledTimes(2);
    expect(variantUrl).toHaveBeenLastCalledWith('two', 'medium');
    expect(fixture.componentInstance['bottom']).toBe(bottom);
    fixture.componentRef.setInput('card', { ...input, mediaBottomEnd: { tone: 'green', label: 'Done' } });
    fixture.detectChanges();
    expect(variantUrl).toHaveBeenLastCalledWith('two', 'medium');
    expect(badge.classList.contains('ui-info-card__overlay-action--tone-stage-active')).toBe(false);
    expect(badge.textContent).toContain('Done');
  });
});
