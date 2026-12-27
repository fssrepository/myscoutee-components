import { reflectComponentType } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { UI_IMAGE_URLS } from '@fssrepository/myscoutee-components/core';
import type { CardMenuRequestEvent, PairCardData, SingleCardData } from '../../../../../../common/src/lib/components/smart-list/card/card.types';
import { PairCardComponent } from './pair-card/pair-card.component';
import { SingleCardComponent } from './single-card/single-card.component';

type CardKind = 'single' | 'pair';
let rowSequence = 0;

describe('rating card shared interactions', () => {
  const mediaListeners = new Set<(event: MediaQueryListEvent) => void>();
  let compact = false;
  const observers: Array<{ callback: () => void; disconnect: ReturnType<typeof vi.fn> }> = [];

  beforeEach(() => {
    vi.useFakeTimers();
    compact = false;
    observers.length = 0;
    mediaListeners.clear();
    vi.stubGlobal('innerWidth', 1024);
    vi.stubGlobal('matchMedia', () => ({
      matches: compact,
      addEventListener: (_type: string, listener: (event: MediaQueryListEvent) => void) => mediaListeners.add(listener),
      removeEventListener: (_type: string, listener: (event: MediaQueryListEvent) => void) => mediaListeners.delete(listener)
    }));
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => setTimeout(() => callback(0), 0));
    vi.stubGlobal('cancelAnimationFrame', clearTimeout);
    vi.stubGlobal('ResizeObserver', class {
      disconnect = vi.fn();
      observe = vi.fn();
      constructor(readonly callback: () => void) { observers.push(this); }
    });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  function cardData(kind: CardKind, rowId = `rating-${++rowSequence}`): SingleCardData | PairCardData {
    const slides = [{ imageUrl: '', placeholderLabel: 'First' }, { imageUrl: '', placeholderLabel: 'Second' }];
    const common = { rowId, badge: { label: '5', ariaLabel: 'Rating' } };
    return kind === 'single'
      ? { ...common, slides, profileView: { userId: ' user-1 ', label: 'Person' } }
      : { ...common, slots: [
          { key: 'left', label: 'Left', slides, profileView: { userId: ' user-1 ', label: 'Person' } },
          { key: 'right', label: 'Right', slides }
        ] };
  }

  function create(kind: CardKind, card = cardData(kind)) {
    const fixture = kind === 'single'
      ? TestBed.createComponent(SingleCardComponent)
      : TestBed.createComponent(PairCardComponent);
    fixture.componentRef.setInput('imagesEnabled', false);
    fixture.componentRef.setInput('card', card);
    fixture.detectChanges();
    return fixture;
  }

  describe.each<CardKind>(['single', 'pair'])('%s card', kind => {
    it('keeps badge press gestures out of the parent gallery without interfering with score clicks', () => {
      const card = cardData(kind);
      const fixture = create(kind, card);
      const root: HTMLElement = fixture.nativeElement;
      const press = vi.fn(), rating = vi.fn();
      fixture.componentInstance.badgeClick.subscribe(rating);
      const badge = root.querySelector<HTMLButtonElement>('.activities-rate-score-badge')!;
      for (const type of ['pointerdown', 'mousedown', 'touchstart']) {
        root.addEventListener(type, press);
        badge.dispatchEvent(new Event(type, {bubbles: true}));
      }
      expect(press).not.toHaveBeenCalled();
      expect(rating).not.toHaveBeenCalled();
      badge.click();
      expect(rating).toHaveBeenCalledExactlyOnceWith(card.rowId);
    });

    it('restarts the score highlight from the most recent update when animation frames are unavailable', () => {
      vi.stubGlobal('requestAnimationFrame', undefined);
      const card = cardData(kind);
      const fixture = create(kind, card);
      const badge = fixture.nativeElement.querySelector('.activities-rate-score-badge') as HTMLElement;
      const update = (label: string) => {
        fixture.componentRef.setInput('card', {...card, badge: {label}});
        fixture.detectChanges();
        vi.advanceTimersByTime(0);
      };
      update('6');
      vi.advanceTimersByTime(300);
      update('7');
      vi.advanceTimersByTime(130);
      expect(badge.classList).toContain('is-blink');
      expect(badge.textContent).toContain('7');
      vi.advanceTimersByTime(290);
      expect(badge.classList).not.toContain('is-blink');
    });

    it('skips queued fullscreen measurement after destruction', () => {
      const fixture = create(kind, {...cardData(kind), presentation: 'fullscreen', state: 'active'});
      const shell = fixture.nativeElement.querySelector('.activities-rates-fullscreen');
      const measure = vi.fn(() => 360);
      Object.defineProperty(shell, 'clientWidth', {get: measure});
      fixture.destroy();
      vi.advanceTimersByTime(0);
      expect(measure).not.toHaveBeenCalled();
    });

    it('keeps list sizing when a queued fullscreen measurement runs after the transition', () => {
      const card = cardData(kind);
      const fixture = create(kind, {...card, presentation: 'fullscreen', state: 'active'});
      const root: HTMLElement = fixture.nativeElement;
      fixture.componentRef.setInput('card', card);
      fixture.detectChanges();
      vi.advanceTimersByTime(0);
      fixture.detectChanges();
      expect(root.querySelector('.activities-rates-fullscreen')).toBeNull();
      const article = root.querySelector('article')!;
      expect(article.style.width).toBe('');
      expect(article.style.height).toBe('');
      expect(root.style.height).toBe('');
    });

    it('does not lose the selected photo when image loading is switched back on', () => {
      const fixture = create(kind);
      const root: HTMLElement = fixture.nativeElement;
      const hits = root.querySelectorAll<HTMLButtonElement>('.image-stack-hit-segment');
      const parentClick = vi.fn();
      root.addEventListener('click', parentClick);
      hits[1].click();
      fixture.detectChanges();
      fixture.componentRef.setInput('imagesEnabled', true);
      fixture.detectChanges();
      const indicators = root.querySelectorAll('.image-stack-indicators .image-stack-line');
      expect(indicators[1].classList).toContain('active');
      expect(indicators[0].classList).not.toContain('active');
      if (kind === 'pair') expect(indicators[2].classList).toContain('active');
      expect(parentClick).not.toHaveBeenCalled();
    });
    it('updates the visible slide and presentation when the same row is replaced', () => {
      const row = cardData(kind);
      const fixture = create(kind, row);
      const root: HTMLElement = fixture.nativeElement;
      const slides = [{ imageUrl: '', primaryLine: 'Fresh', secondaryLine: 'Details' }];
      const card = 'slots' in row
        ? { ...row, slots: row.slots.map(slot => ({ ...slot, slides })) }
        : { ...row, slides };
      fixture.componentRef.setInput('card', { ...card, presentation: 'fullscreen', state: 'active' });
      fixture.detectChanges();
      expect(root.textContent).toContain('Fresh');
      expect(root.textContent).toContain('Details');
      expect(root.getAttribute('data-card-presentation')).toBe('fullscreen');
    });

    it('preserves its default badge position and inherited outputs', () => {
      const fixture = create(kind);
      const badgeClick = vi.fn(), detailClick = vi.fn();
      fixture.componentInstance.badgeClick.subscribe(badgeClick);
      fixture.componentInstance.detailClick.subscribe(detailClick);
      const root: HTMLElement = fixture.nativeElement;
      const badge = root.querySelector<HTMLButtonElement>('.activities-rate-score-badge')!;
      expect(badge.classList.contains(`activities-rate-score-badge-${kind === 'single' ? 'floating' : 'between'}`)).toBe(true);
      expect(root.getAttribute('data-card-presentation')).toBe('list');
      badge.click();
      expect(badgeClick).toHaveBeenCalledWith(fixture.componentInstance.card!.rowId);
      root.querySelector<HTMLButtonElement>('.shared-card-profile-view-btn')!.click();
      expect(detailClick).toHaveBeenCalledWith({ userId: 'user-1', label: 'Person' });
    });

    it('retains the native article structure and clears fullscreen-only bindings on returning to the list', () => {
      const card = { ...cardData(kind), groupLabel: 'Group' };
      const fixture = create(kind, card);
      const root: HTMLElement = fixture.nativeElement;
      expect(root.children).toHaveLength(1);
      expect(root.firstElementChild!.tagName).toBe('ARTICLE');
      expect(root.firstElementChild!.getAttribute('data-group-label')).toBe('Group');
      fixture.componentRef.setInput('card', { ...card, presentation: 'fullscreen', state: 'leaving' });
      fixture.detectChanges();
      expect(root.children).toHaveLength(1);
      expect(root.firstElementChild!.tagName).toBe('DIV');
      const article = root.querySelector('article')!;
      expect(article.parentElement).toBe(root.firstElementChild);
      expect(article.classList.contains('activities-rates-fullscreen-card-leaving')).toBe(true);
      expect(article.hasAttribute('data-group-label')).toBe(false);
      fixture.componentRef.setInput('card', card); fixture.detectChanges();
      expect(root.children).toHaveLength(1);
      expect(root.firstElementChild!.tagName).toBe('ARTICLE');
      expect(root.querySelector('.activities-rates-fullscreen-card')).toBeNull();
      expect(root.firstElementChild!.getAttribute('data-group-label')).toBe('Group');
      expect((root.firstElementChild as HTMLElement).style.width).toBe('');
      expect((root.firstElementChild as HTMLElement).style.height).toBe('');
    });

    it('sends the original badge button and card to the list menu', () => {
      const card = cardData(kind);
      card.badge = { ...card.badge!, action: 'menu' };
      const fixture = create(kind, card);
      const requests: CardMenuRequestEvent<SingleCardData | PairCardData>[] = [];
      fixture.componentInstance.menuRequest.subscribe(event => requests.push(event));
      const badge = fixture.nativeElement.querySelector('.activities-rate-score-badge') as HTMLButtonElement;
      badge.click(); fixture.detectChanges();
      expect(requests).toHaveLength(1);
      expect(requests[0]).toMatchObject({ id: card.rowId, card, badge: card.badge, actions: [] });
      expect(requests[0].triggerElement).toBe(badge);
    });

    it('keeps a noninteractive badge static and preserves explicit layout and disabled styling', () => {
      const card = cardData(kind);
      card.badge = { label: 'Received', action: 'none', disabled: true, layout: 'pair-overlap' };
      const fixture = create(kind, card);
      const click = vi.fn();
      fixture.componentInstance.badgeClick.subscribe(click);
      const badge = fixture.nativeElement.querySelector('.activities-rate-score-badge') as HTMLElement;
      expect(badge.tagName).toBe('SPAN');
      for (const suffix of ['floating', 'between', 'floating-pair-overlap']) {
        expect(badge.classList.contains('activities-rate-score-badge-' + suffix)).toBe(true);
      }
      expect(badge.classList.contains('is-disabled')).toBe(true);
      badge.click(); expect(click).not.toHaveBeenCalled();
    });

    it('blinks on an updated badge label and clears the pulse after 420ms', () => {
      const card = cardData(kind);
      const fixture = create(kind, card);
      fixture.componentRef.setInput('card', { ...card, badge: { ...card.badge, label: '6' } });
      fixture.detectChanges();
      vi.advanceTimersByTime(0);
      const badge = fixture.nativeElement.querySelector('.activities-rate-score-badge') as HTMLElement;
      expect(badge.classList.contains('is-blink')).toBe(true);
      vi.advanceTimersByTime(420);
      expect(badge.classList.contains('is-blink')).toBe(false);
    });

    it.each([false, true])('preserves fullscreen sizing and observer cleanup, compact=%s', isCompact => {
      compact = isCompact;
      vi.stubGlobal('innerWidth', isCompact ? 400 : 1024);
      const fixture = create(kind, { ...cardData(kind), presentation: 'fullscreen', state: 'active' });
      const root: HTMLElement = fixture.nativeElement;
      const shell = root.querySelector('.activities-rates-fullscreen')!;
      Object.defineProperties(shell, { clientWidth: { value: 360, configurable: true }, clientHeight: { value: 600, configurable: true } });
      vi.advanceTimersByTime(0); fixture.detectChanges();
      const article = root.querySelector('article')!;
      const expectedHeight = kind === 'single' ? (isCompact ? 640 : 480) : (isCompact ? 600 : 270);
      expect(article.style.width).toBe('360px');
      expect(article.style.height).toBe(`${expectedHeight}px`);
      expect(root.style.height).toBe('100%');
      expect(observers).toHaveLength(1);
      Object.defineProperty(shell, 'clientWidth', { value: 180, configurable: true });
      observers[0].callback(); fixture.detectChanges();
      expect(article.style.width).toBe('180px');
      const disconnects = observers[0].disconnect.mock.calls.length;
      fixture.destroy();
      expect(observers[0].disconnect.mock.calls.length).toBe(disconnects + 1);
      expect(mediaListeners.size).toBe(0);
    });

    it('drops the previous slide when cleared, without sharing anonymous selections between cards', () => {
      const fixture = create(kind);
      const root: HTMLElement = fixture.nativeElement;
      const lines = () => root.querySelectorAll<HTMLButtonElement>('.image-stack-indicators button');
      lines()[1].click();
      fixture.detectChanges();
      expect(lines()[1].classList).toContain('active');
      fixture.componentRef.setInput('card', null);
      fixture.detectChanges();
      expect(lines()).toHaveLength(0);
      expect(root.querySelector('.is-pane-loading, .card-image-placeholder')).toBeNull();
      const anonymous = cardData(kind, '');
      fixture.componentRef.setInput('card', anonymous);
      fixture.detectChanges();
      // The score badge starts a new animation when it appears on an unkeyed card.
      vi.advanceTimersByTime(0);
      fixture.detectChanges();
      expect(lines()[0].classList).toContain('active');
      lines()[1].click();
      fixture.detectChanges();
      expect(lines()[1].classList).toContain('active');
      const other = create(kind, anonymous);
      vi.advanceTimersByTime(0);
      other.detectChanges();
      expect(other.nativeElement.querySelector('.image-stack-indicators button').classList).toContain('active');
    });

    it('restores each row image selection after recreation and keeps the loading pulse', () => {
      const card = cardData(kind);
      const fixture = create(kind, card);
      const root: HTMLElement = fixture.nativeElement;
      root.querySelectorAll<HTMLButtonElement>('.image-stack-indicators button')[1].click();
      fixture.detectChanges();
      expect(root.querySelector('.is-pane-loading')).not.toBeNull();
      vi.advanceTimersByTime(500); fixture.detectChanges();
      expect(root.querySelector('.is-pane-loading')).toBeNull();
      fixture.destroy();
      const restored = create(kind, card);
      const lines = restored.nativeElement.querySelectorAll('.image-stack-indicators .image-stack-line') as NodeListOf<HTMLElement>;
      expect(lines[0].classList.contains('active')).toBe(false);
      expect(lines[1].classList.contains('active')).toBe(true);
      if (kind === 'pair') expect(lines[2].classList.contains('active')).toBe(true);
    });
  });

  it('uses the initial left slot when a named pair is replaced by an anonymous draft', () => {
    const fixture = create('pair');
    const draft = {...cardData('pair', ''), initialActiveIndexByKey: {left: 1}};
    fixture.componentRef.setInput('card', draft);
    fixture.detectChanges();
    const buttons = fixture.nativeElement.querySelectorAll('.image-stack-indicators button');
    expect(buttons[1].classList).toContain('active');
  });

  it('renders a clamped image description with an interactive context, then changes to a static category', () => {
    const variantUrl = vi.spyOn(TestBed.inject(UI_IMAGE_URLS), 'variantUrl');
    const card: SingleCardData = {
      rowId: 'context-card', descriptionLines: 2, statusBadgeLabel: 'Matched',
      slides: [{imageUrl: '/photo.webp', primaryLine: 'Park', secondaryLine: 'Sunday afternoon'}],
      contextBadge: {label: 'Walks', icon: 'hiking', title: 'Walking group', counterLabel: '4', accentHue: 123,
        profileView: {userId: 'group', label: 'Walks'}}
    };
    const fixture = create('single', card);
    const root: HTMLElement = fixture.nativeElement;
    const detail = vi.fn();
    fixture.componentInstance.detailClick.subscribe(detail);
    expect(variantUrl).toHaveBeenCalledWith('/photo.webp', 'medium');
    expect(root.querySelector('.activities-rate-image-loader')).not.toBeNull();
    expect(root.querySelector('.shared-card-status-badge')?.textContent?.trim()).toBe('Matched');
    const line = root.querySelector<HTMLElement>('.activities-rate-profile-line-clamped')!;
    expect(line.style.getPropertyValue('--description-lines')).toBe('2');
    expect(line.textContent?.trim()).toBe('Sunday afternoon');
    const group = root.querySelector<HTMLButtonElement>('button.shared-card-context-category')!;
    expect(group.getAttribute('aria-label')).toBe('Walking group');
    expect(group.querySelector('em')?.textContent).toBe('4');
    group.click();
    expect(detail).toHaveBeenCalledExactlyOnceWith({userId: 'group', label: 'Walks'});
    fixture.componentRef.setInput('card', {...card, slides: [], contextBadge: {
      label: 'Walks', icon: 'hiking', ariaLabel: 'Participation', counterLabel: '3'
    }});
    fixture.detectChanges();
    const summary = root.querySelector('span.shared-card-context-category')!;
    expect(summary.getAttribute('title')).toBe('Participation');
    expect(summary.querySelector('em')?.textContent).toBe('3');
    expect(root.querySelector('button.shared-card-context-category')).toBeNull();
    expect(root.querySelector('.activities-rate-profile-overlay, .activities-rate-image-loader')).toBeNull();
  });

  it('uses a monogram for a static group and keeps both profile controls inert without an identity', () => {
    const card = { rowId: 'group-preview', slides: [], contextBadge: { label: ' club ' } };
    const fixture = create('single', card);
    const root: HTMLElement = fixture.nativeElement;
    const detail = vi.fn();
    fixture.componentInstance.detailClick.subscribe(detail);
    const context = root.querySelector('span.shared-card-context-avatar-badge')!;
    expect(context.querySelector('.shared-card-context-monogram')?.textContent).toBe('CLU');
    expect(context.querySelector('em')).toBeNull();
    fixture.componentRef.setInput('card', { ...card, profileView: { label: 'Guest' },
      contextBadge: { label: 'Team', profileView: { label: 'Host' } } });
    fixture.detectChanges();
    root.querySelector<HTMLButtonElement>('button.shared-card-context-avatar-badge')!.click();
    root.querySelector<HTMLButtonElement>('button.shared-card-profile-view-btn')!.click();
    expect(detail).not.toHaveBeenCalled();
  });

  it('keeps both panes visible and the divider fixed when media queries are unavailable', () => {
    vi.stubGlobal('matchMedia', undefined);
    const fixture = create('pair', { ...cardData('pair'), presentation: 'fullscreen', state: 'active', split: { initialPercent: 70 } });
    const root: HTMLElement = fixture.nativeElement;
    const grid = root.querySelector<HTMLElement>('.activities-rate-pair-inline-grid')!;
    expect(grid.style.getPropertyValue('--pair-split-percent')).toBe('50%');
    expect(grid.querySelectorAll('.activities-rate-pair-inline-card')).toHaveLength(2);
    expect(grid.querySelector('[data-guide-field=pair-resize]')).toBeNull();
  });

  it('renders a separate status, image and fallback for each person without requiring a score', () => {
    const variantUrl = vi.spyOn(TestBed.inject(UI_IMAGE_URLS), 'variantUrl');
    const fixture = create('pair', {
      rowId: 'mixed-portraits', presentation: 'fullscreen', state: 'active',
      slots: [
        {key: 'left', label: 'Left', statusBadgeLabel: 'New', slides: [{imageUrl: '/portrait.webp'}]},
        {key: 'right', label: 'Right', slides: [{imageUrl: '', placeholderLabel: 'AB'}]}
      ]
    });
    const root: HTMLElement = fixture.nativeElement;
    expect(variantUrl).toHaveBeenCalledWith('/portrait.webp', 'large');
    expect(root.querySelectorAll('.activities-rate-image-loader')).toHaveLength(1);
    expect(root.querySelector('.shared-card-status-badge')?.textContent?.trim()).toBe('New');
    expect(root.querySelector('.card-image-placeholder')?.textContent?.trim()).toBe('AB');
    expect(root.querySelector('.activities-rate-score-badge')).toBeNull();
    fixture.componentRef.setInput('card', null);
    fixture.detectChanges();
    expect(root.querySelector('.shared-card-status-badge, .card-image-placeholder, .activities-rate-image-loader')).toBeNull();
  });

  it('retains pair-only split dragging and stops it when the handle is hidden', () => {
    compact = true;
    const fixture = create('pair', { ...cardData('pair'), presentation: 'fullscreen', state: 'active' });
    const root: HTMLElement = fixture.nativeElement;
    const split = root.querySelector<HTMLElement>('.activities-rate-pair-inline-grid')!;
    vi.spyOn(split, 'getBoundingClientRect').mockReturnValue({ left: 0, width: 400 } as DOMRect);
    const handle = root.querySelector<HTMLButtonElement>('.activities-rates-pair-fullscreen-resize-handle')!;
    handle.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, cancelable: true, clientX: 200 }));
    const move = new MouseEvent('pointermove', { bubbles: true, cancelable: true, clientX: 300 });
    globalThis.dispatchEvent(move);
    expect(split.style.getPropertyValue('--pair-split-percent')).toBe('50%');
    vi.advanceTimersByTime(0);
    expect(split.style.getPropertyValue('--pair-split-percent')).toBe('75%');
    fixture.componentRef.setInput('showSplitHandle', false); fixture.detectChanges();
    expect(root.querySelector('.activities-rates-pair-fullscreen-resize-handle')).toBeNull();
    expect(root.querySelector('.is-resizing')).toBeNull();
    globalThis.dispatchEvent(new MouseEvent('pointermove', { clientX: 0 }));
    vi.advanceTimersByTime(0);
    fixture.componentRef.setInput('showSplitHandle', true); fixture.detectChanges();
    expect(root.querySelector('.activities-rates-pair-fullscreen-resize-handle')).not.toBeNull();
    expect(split.style.getPropertyValue('--pair-split-percent')).toBe('75%');
  });

  function splitPair() {
    compact = true;
    const pair = cardData('pair') as PairCardData;
    const fixture = create('pair', { ...pair, split: { initialPercent: 50 }, presentation: 'fullscreen', state: 'active' });
    const root: HTMLElement = fixture.nativeElement;
    const grid = root.querySelector<HTMLElement>('.activities-rate-pair-inline-grid')!;
    const handle = root.querySelector<HTMLButtonElement>('[data-guide-field=pair-resize]')!;
    const capture = vi.fn();
    Object.assign(handle, { setPointerCapture: capture });
    grid.getBoundingClientRect = () => new DOMRect(40, 0, 400, 600);
    const pointer = (type: string, clientX: number, pointerId = 12) => {
      const event = Object.assign(new MouseEvent(type, { bubbles: true, cancelable: true, clientX }), {
        pointerId, pointerType: 'touch'
      });
      handle.dispatchEvent(event);
      return event;
    };
    const touch = (type: string, clientX?: number) => {
      const points = clientX === undefined ? [] : [{ clientX }];
      const event = Object.assign(new Event(type, { bubbles: true, cancelable: true }), {
        touches: type === 'touchstart' || type === 'touchmove' ? points : [], changedTouches: points
      });
      handle.dispatchEvent(event);
      return event;
    };
    const split = () => grid.style.getPropertyValue('--pair-split-percent');
    return { fixture, root, handle, split, capture, pointer, touch };
  }

  it('rejects gestures after a viewport change even before the compact handle is removed', () => {
    const { root, fixture, pointer, touch, capture, split } = splitPair();
    for (const listener of mediaListeners) listener({ matches: false } as MediaQueryListEvent);
    expect(pointer('pointerdown', 80).defaultPrevented).toBe(false);
    expect(touch('touchstart', 80).defaultPrevented).toBe(false);
    expect(capture).not.toHaveBeenCalled();
    fixture.detectChanges();
    expect(root.querySelector('[data-guide-field=pair-resize]')).toBeNull();
    expect(split()).toBe('50%');
  });

  it('ignores a hidden divider and honors non-cancelable touches once visible', () => {
    const { root, handle, split, touch } = splitPair();
    const grid = root.querySelector<HTMLElement>('.activities-rate-pair-inline-grid')!;
    const size = grid.getBoundingClientRect;
    grid.getBoundingClientRect = () => new DOMRect();
    expect(touch('touchstart', 100).defaultPrevented).toBe(false);
    expect(touch('touchmove', 200).defaultPrevented).toBe(false);
    grid.getBoundingClientRect = size;
    for (const [type, clientX] of [['touchstart', 100], ['touchmove', 200]] as const) {
      const event = Object.assign(new Event(type, { bubbles: true }), { touches: [{ clientX }] });
      handle.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
    }
    vi.advanceTimersByTime(0);
    expect(split()).toBe('75%');
    touch('touchmove', 100);
    touch('touchend', 100);
    expect(split()).toBe('50%');
  });

  it('switches pointer capture to the new drag without duplicating move listeners', () => {
    const { pointer, split, capture } = splitPair();
    pointer('pointerdown', 100, 1);
    pointer('pointerdown', 150, 2);
    expect(capture).toHaveBeenLastCalledWith(2);
    expect(pointer('pointermove', 50, 1).defaultPrevented).toBe(false);
    pointer('pointermove', 250, 2);
    vi.advanceTimersByTime(0);
    expect(split()).toBe('75%');
    pointer('pointermove', 150, 2);
    pointer('pointerup', 150, 2);
    expect(split()).toBe('50%');
  });

  it('lets only the captured pointer resize the pair and flushes its last move when released', () => {
    const { pointer, touch, split, root, capture } = splitPair();
    expect(pointer('pointerdown', 210).defaultPrevented).toBe(true);
    expect(capture).toHaveBeenCalledWith(12);
    expect(touch('touchstart', 210).defaultPrevented).toBe(false);
    touch('touchmove', 400);
    touch('touchend', 400);
    pointer('pointermove', 0, 13);
    pointer('pointercancel', 0, 13);
    pointer('pointerup', 0, 13);
    vi.advanceTimersByTime(0);
    expect(split()).toBe('50%');
    expect(pointer('pointermove', 240).defaultPrevented).toBe(true);
    pointer('pointermove', 310);
    vi.advanceTimersByTime(0);
    expect(split()).toBe('75%');
    pointer('pointermove', 210);
    pointer('pointerup', 210);
    expect(split()).toBe('50%');
    expect(root.querySelector('.is-resizing')).toBeNull();
    expect(pointer('pointermove', 0).defaultPrevented).toBe(false);
  });

  it.each(['touchend', 'touchcancel'])('supports touch-only resizing and drops duplicate pointer moves until %s', end => {
    const { touch, pointer, split, root } = splitPair();
    expect(touch('touchstart').defaultPrevented).toBe(false);
    expect(touch('touchstart', 200).defaultPrevented).toBe(true);
    expect(touch('touchmove').defaultPrevented).toBe(false);
    expect(touch('touchmove', 100).defaultPrevented).toBe(true);
    pointer('pointermove', 360);
    vi.advanceTimersByTime(0);
    expect(split()).toBe('25%');
    touch(end);
    touch('touchmove', 200);
    touch(end, 200);
    expect(split()).toBe('50%');
    expect(root.querySelector('.is-resizing')).toBeNull();
    expect(touch('touchmove', 120).defaultPrevented).toBe(false);
  });

  it('leaves a touch move already queued by the host alone after the drag ends', () => {
    const {touch, split} = splitPair();
    const listen = vi.spyOn(globalThis, 'addEventListener');
    const parent = document.createElement('section');
    const host = parent.appendChild(document.createElement('div'));
    try {
      touch('touchstart', 100);
      // A host dispatch queue can retain the original listener past its removal.
      const move = listen.mock.calls.find(([type]) => type === 'touchmove')![1];
      host.addEventListener('touchmove', move);
    } finally {
      listen.mockRestore();
    }
    touch('touchend', 100);
    const lateMove = Object.assign(new Event('touchmove', {bubbles: true, cancelable: true}), {
      touches: [{clientX: 250}]
    });
    const bubble = vi.fn();
    parent.addEventListener('touchmove', bubble);
    host.dispatchEvent(lateMove);
    vi.advanceTimersByTime(0);
    expect(lateMove.defaultPrevented).toBe(false);
    expect(bubble).toHaveBeenCalledOnce();
    expect(split()).toBe('50%');
  });

  it('clamps both panes at their limits and removes the drag control in wide layouts', () => {
    const { root, split, pointer, fixture } = splitPair();
    pointer('pointerdown', 200);
    pointer('pointermove', 600);
    pointer('pointerup', 600);
    expect(split()).toBe('100%');
    expect(root.querySelector('.activities-rate-pair-inline-card-end.is-collapsed')).not.toBeNull();
    pointer('pointerdown', 420);
    pointer('pointermove', -10);
    pointer('pointercancel', -10);
    expect(split()).toBe('0%');
    expect(root.querySelector('.activities-rate-pair-inline-card-start.is-collapsed')).not.toBeNull();
    for (const listener of mediaListeners) listener({ matches: false } as MediaQueryListEvent);
    fixture.detectChanges();
    expect(root.querySelector('[data-guide-field=pair-resize]')).toBeNull();
    expect(root.querySelector('.is-collapsed')).toBeNull();
    expect(split()).toBe('50%');
  });
  it.each<CardKind>(['single', 'pair'])('restarts the %s loading pulse and discards it when the row changes', kind => {
    const fixture = create(kind);
    const root: HTMLElement = fixture.nativeElement;
    const select = (index: number) => {
      root.querySelectorAll<HTMLButtonElement>('.image-stack-indicators button')[index].click();
      fixture.detectChanges();
    };
    select(1);
    vi.advanceTimersByTime(320);
    select(0);
    vi.advanceTimersByTime(190);
    fixture.detectChanges();
    expect(root.querySelector('.is-pane-loading')).not.toBeNull();
    fixture.componentRef.setInput('card', cardData(kind));
    fixture.detectChanges();
    expect(root.querySelector('.is-pane-loading')).toBeNull();
    select(1);
    fixture.destroy();
    expect(() => vi.advanceTimersByTime(500)).not.toThrow();
  });

  it('only emits a trimmed, non-empty context profile and does not bubble its click', () => {
    const row = cardData('single') as SingleCardData;
    const fixture = create('single', row);
    const details = vi.fn(), parent = vi.fn();
    fixture.componentInstance.detailClick.subscribe(details);
    fixture.nativeElement.addEventListener('click', parent);
    for (const userId of [' ', ' parent ']) {
      fixture.componentRef.setInput('card', { ...row, contextBadge: {
        label: ' team ', profileView: { userId, label: 'Team' }
      } });
      fixture.detectChanges();
      fixture.nativeElement.querySelector('.shared-card-context-avatar-badge').click();
    }
    expect(details).toHaveBeenCalledExactlyOnceWith({ userId: 'parent', label: 'Team' });
    expect(parent).not.toHaveBeenCalled();
  });

  it.each<CardKind>(['single', 'pair'])('blocks retained %s actions when the fullscreen card is leaving', kind => {
    const fixture = create(kind, { ...cardData(kind), presentation: 'fullscreen', state: 'leaving',
      badge: { label: '0', disabled: true }, guideImageSwitch: true });
    const component = fixture.componentInstance;
    const details = vi.fn(), badges = vi.fn(), event = new MouseEvent('click');
    component.detailClick.subscribe(details);
    component.badgeClick.subscribe(badges);
    component['onProfileClick']({ userId: ' ' }, event);
    component['onBadgeClick'](event);
    if (component instanceof SingleCardComponent) {
      component['onSlideSelect'](1, event);
      expect(component['activeIndex']).toBe(0);
    } else {
      component['onSlotSelect'](component['slots'][0], 1, event);
      expect(component['slots'][0].activeIndex).toBe(0);
    }
    expect(details).not.toHaveBeenCalled();
    expect(badges).not.toHaveBeenCalled();
  });

  it('prevents zero-width split gestures and supports resizing before the next animation frame is available', () => {
    compact = true;
    vi.stubGlobal('requestAnimationFrame', undefined);
    vi.stubGlobal('ResizeObserver', undefined);
    const fixture = create('pair', { ...cardData('pair'), split: { initialPercent: 50 }, presentation: 'fullscreen', state: 'active' });
    const root: HTMLElement = fixture.nativeElement;
    const grid = root.querySelector<HTMLElement>('.activities-rate-pair-inline-grid')!;
    const handle = root.querySelector<HTMLElement>('.activities-rates-pair-fullscreen-resize-handle')!;
    const down = () => handle.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 100 }));
    const move = () => globalThis.dispatchEvent(new MouseEvent('pointermove', { clientX: 150 }));
    down();
    move();
    expect(grid.style.getPropertyValue('--pair-split-percent')).toBe('50%');
    globalThis.dispatchEvent(new MouseEvent('pointerup', { clientX: 150 }));
    vi.spyOn(grid, 'getBoundingClientRect').mockReturnValue({ left: 0, width: 200 } as DOMRect);
    down();
    move();
    expect(grid.style.getPropertyValue('--pair-split-percent')).toBe('75%');
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    handle.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true);
    globalThis.dispatchEvent(new MouseEvent('pointerup', { clientX: 150 }));
    vi.advanceTimersByTime(0);
  });
  for (const component of [SingleCardComponent, PairCardComponent]) {
    it(`exposes the card and interaction bindings on ${component.name} to Angular templates`, () => {
      const mirror = reflectComponentType<unknown>(component)!;
      expect(mirror.inputs.map(input => input.templateName)).toEqual(expect.arrayContaining(['card', 'imagesEnabled']));
      expect(mirror.outputs.map(output => output.templateName)).toEqual(
        expect.arrayContaining(['badgeClick', 'menuRequest', 'detailClick'])
      );
    });
  }
});
