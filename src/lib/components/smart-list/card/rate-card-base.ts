import {
  AfterViewInit, ChangeDetectorRef, Directive, ElementRef, EventEmitter, HostBinding,
  Input, OnChanges, OnDestroy, Output, SimpleChanges, ViewChild, inject
} from '@angular/core';
import { AppMenuDispatcher, UI_IMAGE_URLS } from '@fssrepository/myscoutee-components/core';
import type {
  CardBadgeLayout, CardImageSlide, CardMenuRequestEvent,
  CardProfileViewData, PairCardData, SingleCardData
} from '@fssrepository/myscoutee-components/core';

/** Shared interaction and fullscreen lifecycle for the two rating card layouts. */
@Directive()
export abstract class RateCardBase<TCard extends SingleCardData | PairCardData>
  implements AfterViewInit, OnChanges, OnDestroy {
  private static readonly BADGE_BLINK_DURATION_MS = 420;
  protected readonly cdr = inject(ChangeDetectorRef);
  private badgeBlinkTimer: ReturnType<typeof setTimeout> | null = null;
  private fullscreenResizeObserver: ResizeObserver | null = null;
  private previousRowId = '';
  private previousBadgeLabel = '';
  private fullscreenShellElementRef?: ElementRef<HTMLElement>;

  @Input() card: TCard | null = null;
  @Input() imagesEnabled = true;
  @Output() readonly badgeClick = new EventEmitter<string>();
  @Output() readonly menuRequest = new EventEmitter<CardMenuRequestEvent<TCard>>();
  @Output() readonly detailClick = new EventEmitter<CardProfileViewData>();

  protected transientBadgeBlink = false;
  protected readonly activeMenu = inject(AppMenuDispatcher).activeMenu;
  private readonly imageUrls = inject(UI_IMAGE_URLS);
  protected interactive = true;
  protected badgeInteractive = true;
  protected badgeClasses: Record<string, boolean> = {};
  protected guideImageSwitch = true;
  protected abstract prepareCardView(): void;
  protected fullscreenCardWidth: string | null = null;
  protected fullscreenCardHeight: string | null = null;
  protected abstract readonly defaultBadgeLayout: CardBadgeLayout;
  protected abstract syncStateFromCard(): void;
  protected abstract fullscreenDimensions(width: number, height: number): readonly [number, number];

  @ViewChild('fullscreenShell', { read: ElementRef })
  protected set fullscreenShellRef(value: ElementRef<HTMLElement> | undefined) {
    this.fullscreenShellElementRef = value;
    this.bindFullscreenObserver();
    this.scheduleFullscreenLayoutSync();
  }

  @HostBinding('attr.data-card-presentation')
  protected presentation: 'list' | 'fullscreen' = 'list';

  @HostBinding('style.height')
  protected hostHeight: string | null = null;

  ngAfterViewInit(): void {
    this.bindFullscreenObserver();
    this.scheduleFullscreenLayoutSync();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (!changes['card']) {
      return;
    }

    const card = this.card;
    this.presentation = card?.presentation ?? 'list';
    this.hostHeight = this.presentation === 'fullscreen' ? '100%' : null;
    this.interactive = this.presentation === 'list' || card?.state === 'active';
    this.guideImageSwitch = card?.guideImageSwitch !== true || card.state === 'active';
    const badge = card?.badge;
    this.badgeInteractive = badge?.action !== 'none';
    const layout = badge?.layout ?? this.defaultBadgeLayout;
    this.badgeClasses = {
      'activities-rate-score-badge-floating': layout === 'floating' || layout === 'pair-overlap',
      'activities-rate-score-badge-between': layout === 'between' || layout === 'pair-overlap',
      'activities-rate-score-badge-floating-pair-overlap': layout === 'pair-overlap',
      'is-pending': !!badge?.pending,
      'is-disabled': !!badge?.disabled
    };
    const rowId = card?.rowId ?? '';
    const badgeLabel = this.card?.badge?.label ?? '';

    if (rowId !== this.previousRowId) {
      this.syncStateFromCard();
    }

    if (rowId === this.previousRowId && badgeLabel !== this.previousBadgeLabel && this.card?.badge?.blink !== true) {
      this.startTransientBadgeBlink();
    }

    this.prepareCardView();
    this.previousRowId = rowId;
    this.previousBadgeLabel = badgeLabel;
    this.scheduleFullscreenLayoutSync();
  }

  protected clampIndex(index: number, slideCount: number): number {
    return slideCount <= 1 ? 0 : Math.max(0, Math.min(index, slideCount - 1));
  }

  protected prepareSlide(slides: readonly CardImageSlide[], index: number) {
    const activeIndex = this.clampIndex(index, slides.length);
    const slide = slides[activeIndex] ?? slides[0] ?? null;
    const imageUrl = this.imageUrls.variantUrl(slide?.imageUrl, this.presentation === 'fullscreen' ? 'large' : 'medium');
    return { activeIndex, slide, imageUrl };
  }

  protected onBadgePointerDown(event: Event): void {
    event.stopPropagation();
  }

  protected onBadgeClick(event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    const card = this.card;
    const badge = card?.badge;
    if (!this.badgeInteractive || badge?.disabled || !card?.rowId || !badge) {
      return;
    }
    if (badge.action === 'menu') {
      this.menuRequest.emit({
        id: card.rowId,
        card,
        actions: [],
        badge,
        triggerElement: event.currentTarget as HTMLElement
      });
      return;
    }
    this.badgeClick.emit(card.rowId);
  }

  protected onProfileClick(profileView: CardProfileViewData | null | undefined, event: MouseEvent): void {
    event.stopPropagation();
    const userId = `${profileView?.userId ?? ''}`.trim();
    if (!userId) {
      return;
    }
    this.emitDetailClick({
      ...profileView,
      userId
    });
  }

  protected emitDetailClick(event: CardProfileViewData): void {
    this.detailClick.emit(event);
  }

  private startTransientBadgeBlink(): void {
    this.clearBadgeBlinkTimer();
    this.transientBadgeBlink = false;
    this.cdr.detectChanges();

    const startBlink = () => {
      this.transientBadgeBlink = true;
      this.cdr.detectChanges();
      this.badgeBlinkTimer = setTimeout(() => {
        this.badgeBlinkTimer = null;
        this.transientBadgeBlink = false;
        this.cdr.detectChanges();
      }, RateCardBase.BADGE_BLINK_DURATION_MS);
    };

    if (typeof globalThis.requestAnimationFrame === 'function') {
      globalThis.requestAnimationFrame(() => startBlink());
      return;
    }
    setTimeout(() => startBlink(), 0);
  }

  private bindFullscreenObserver(): void {
    if (typeof ResizeObserver === 'undefined') {
      return;
    }
    const shell = this.fullscreenShellElementRef?.nativeElement;
    if (!shell) {
      this.disconnectFullscreenObserver();
      return;
    }
    if (!this.fullscreenResizeObserver) {
      this.fullscreenResizeObserver = new ResizeObserver(() => this.updateFullscreenCardSize());
    }
    this.fullscreenResizeObserver.disconnect();
    this.fullscreenResizeObserver.observe(shell);
  }

  private disconnectFullscreenObserver(): void {
    if (!this.fullscreenResizeObserver) {
      return;
    }
    this.fullscreenResizeObserver.disconnect();
    this.fullscreenResizeObserver = null;
  }

  protected scheduleFullscreenLayoutSync(): void {
    if (this.presentation !== 'fullscreen') {
      this.setFullscreenCardSize(null, null);
      return;
    }
    const sync = () => this.updateFullscreenCardSize();
    if (typeof globalThis.requestAnimationFrame === 'function') {
      globalThis.requestAnimationFrame(() => sync());
      return;
    }
    setTimeout(sync, 0);
  }

  private updateFullscreenCardSize(): void {
    if (this.presentation !== 'fullscreen') {
      this.setFullscreenCardSize(null, null);
      return;
    }
    const shell = this.fullscreenShellElementRef?.nativeElement;
    if (!shell) {
      return;
    }
    const availableWidth = shell.clientWidth;
    const availableHeight = shell.clientHeight;
    if (availableWidth <= 0 || availableHeight <= 0) {
      return;
    }
    const [width, height] = this.fullscreenDimensions(availableWidth, availableHeight);
    this.setFullscreenCardSize(`${width}px`, `${height}px`);
  }

  private setFullscreenCardSize(width: string | null, height: string | null): void {
    if (this.fullscreenCardWidth === width && this.fullscreenCardHeight === height) {
      return;
    }
    this.fullscreenCardWidth = width;
    this.fullscreenCardHeight = height;
    this.cdr.markForCheck();
  }

  ngOnDestroy(): void {
    this.clearBadgeBlinkTimer();
    this.disconnectFullscreenObserver();
  }

  protected clearBadgeBlinkTimer(): void {
    if (this.badgeBlinkTimer) {
      clearTimeout(this.badgeBlinkTimer);
      this.badgeBlinkTimer = null;
    }
  }
}
