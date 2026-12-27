import { MOBILE_VIEWPORT_QUERY } from '@fssrepository/myscoutee-components/foundation';
import { I18nPipe } from '@fssrepository/myscoutee-components/foundation';
import { CommonModule } from '@angular/common';
import {
  AfterViewInit, ChangeDetectionStrategy, Component, ElementRef, EventEmitter, Input, OnChanges, OnDestroy, Output,
  SimpleChanges, ViewChild
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

import { LazyBgImageDirective } from '@fssrepository/myscoutee-components/core';
import { IndicatorComponent } from '@fssrepository/myscoutee-components/core';
import type {
  CardImageSlide,
  CardMenuRequestEvent,
  CardProfileViewData,
  PairCardData,
  PairCardSlot
} from '@fssrepository/myscoutee-components/core';

import { RATE_CARD_HOST, RateCardBase } from '../rate-card-base';
import { RateCardFrameDirective } from '../rate-card-frame.directive';

@Component({
  selector: 'app-pair-card',
  host: RATE_CARD_HOST,
  queries: { fullscreenShellRef: new ViewChild('fullscreenShell', { read: ElementRef }) },
  standalone: true,
  imports: [CommonModule, RateCardFrameDirective, MatIconModule, LazyBgImageDirective, IndicatorComponent, I18nPipe],
  templateUrl: './pair-card.component.html',
  styleUrl: '../../../../../../../common/src/lib/components/smart-list/card/pair-card/app-pair-card.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class PairCardComponent extends RateCardBase<PairCardData> implements OnChanges, AfterViewInit, OnDestroy {
  @Input() card: PairCardData | null = null;
  @Input() imagesEnabled = true;
  @Output() readonly badgeClick = new EventEmitter<string>();
  @Output() readonly menuRequest = new EventEmitter<CardMenuRequestEvent<PairCardData>>();
  @Output() readonly detailClick = new EventEmitter<CardProfileViewData>();

  protected readonly defaultBadgeLayout = 'between';
  private static readonly IMAGE_PULSE_DURATION_MS = 500;
  private static readonly FULLSCREEN_ASPECT_RATIO = 4 / 3;
  private static readonly SPLIT_DEFAULT_PERCENT = 50;
  private static readonly SPLIT_MIN_PERCENT = 0;
  private static readonly SPLIT_MAX_PERCENT = 100;
  private static readonly activeIndexByRowSlotKey: Record<string, number> = {};
  private static lastCompactSplitPercent = PairCardComponent.SPLIT_DEFAULT_PERCENT;

  private readonly compactMedia = typeof globalThis.matchMedia === 'function'
    ? globalThis.matchMedia(MOBILE_VIEWPORT_QUERY) : null;
  private compactViewport = this.compactMedia?.matches ?? false;
  private readonly onCompactViewportChange = (event: MediaQueryListEvent): void => {
    this.compactViewport = event.matches;
    this.updateSplitState();
    this.scheduleFullscreenLayoutSync();
    this.cdr.markForCheck();
  };
  private readonly loadingTimersByKey: Record<string, ReturnType<typeof setTimeout>> = {};
  private splitPointerId: number | null = null;
  private splitDrag: { container: HTMLElement; width: number; startX: number; startPercent: number } | null = null;
  private pendingSplitClientX: number | null = null;
  private pendingSplitPercent: number | null = null;
  private splitFrameHandle: number | null = null;
  private dragListenersBound = false;
  private readonly onWindowMove = (event: PointerEvent | TouchEvent): void => {
    if (!this.isResizing) return;
    const pointer = 'clientX' in event;
    // Touch browsers also send pointer moves. The touch handler owns this drag;
    // keep its duplicate pointer stream away from page-wide menu listeners.
    if (pointer && this.splitPointerId === -1 && event.pointerType === 'touch') {
      event.stopPropagation();
      return;
    }
    if (pointer && this.splitPointerId !== event.pointerId) return;
    event.stopPropagation();
    if (!pointer && this.splitPointerId !== -1) return;
    const point = pointer ? event : event.touches?.[0] ?? event.changedTouches?.[0];
    if (!point) return;
    if (event.cancelable) event.preventDefault();
    this.scheduleSplitFromDragDelta(point.clientX);
  };
  private readonly onWindowPointerUp = (event: PointerEvent): void => {
    if (this.splitPointerId !== event.pointerId) {
      return;
    }
    this.stopSplitDrag();
  };
  private readonly onWindowPointerCancel = (event: PointerEvent): void => {
    if (this.splitPointerId !== event.pointerId) {
      return;
    }
    this.stopSplitDrag();
  };
  private readonly onWindowTouchEnd = (event: TouchEvent): void => {
    if (this.splitPointerId !== -1 || !event.changedTouches?.length) {
      return;
    }
    this.stopSplitDrag();
  };
  private readonly onWindowTouchCancel = (event: TouchEvent): void => {
    if (this.splitPointerId !== -1 || !event.changedTouches?.length) {
      return;
    }
    this.stopSplitDrag();
  };

  @Input() showSplitHandle = true;

  protected readonly activeIndexByKey: Record<string, number> = {};
  protected readonly loadingByKey: Record<string, boolean> = {};
  protected splitPercent = PairCardComponent.SPLIT_DEFAULT_PERCENT;
  protected isResizing = false;

  ngAfterViewInit(): void {
    this.compactMedia?.addEventListener('change', this.onCompactViewportChange);
    this.initializeCardView();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['showSplitHandle'] && !this.showSplitHandle) {
      this.stopSplitDrag();
    }
    this.updateCardInputs(changes);
  }

  ngOnDestroy(): void {
    this.compactMedia?.removeEventListener('change', this.onCompactViewportChange);
    Object.values(this.loadingTimersByKey).forEach(timer => clearTimeout(timer));
    this.disposeCardView();
    this.stopSplitDrag();
  }

  protected slots: Array<PairCardSlot & {
    imageLabel: string;
    imageUrl: string;
    activeIndex: number;
    slide: CardImageSlide | null;
  }> = [];
  protected splitEnabled = false;
  protected splitCss = '50%';

  protected override prepareCardView(): void {
    this.slots = (this.card?.slots ?? []).map(slot => ({
      ...slot, imageLabel: `Select ${slot.label.toLowerCase()} profile image`,
      ...this.prepareSlide(slot.slides, this.activeIndexByKey[slot.key] ?? 0)
    }));
    this.updateSplitState();
  }

  private updateSplitState(): void {
    this.splitEnabled = this.presentation === 'fullscreen' && this.interactive && this.compactViewport;
    this.splitCss = `${this.compactViewport ? this.splitPercent : PairCardComponent.SPLIT_DEFAULT_PERCENT}%`;
  }

  protected onSlotSelect(slot: typeof this.slots[number], index: number, event: Event): void {
    event.stopPropagation();
    if (!this.interactive) {
      return;
    }
    const slide = this.prepareSlide(slot.slides, index);
    Object.assign(slot, slide);
    const nextIndex = slide.activeIndex;
    this.activeIndexByKey[slot.key] = nextIndex;
    if (this.card?.rowId) {
      PairCardComponent.activeIndexByRowSlotKey[this.rowSlotKey(this.card.rowId, slot.key)] = nextIndex;
    }
    this.startLoadingPulse(slot.key);
  }

  protected consumeClick(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
  }

  private startSplitDrag(container: HTMLElement, pointerId: number, startX: number, event: Event): boolean {
    const { width } = container.getBoundingClientRect();
    if (width <= 0) return false;
    this.splitDrag = { container, width, startX, startPercent: this.splitPercent };
    this.splitPointerId = pointerId;
    this.isResizing = true;
    this.bindDragListeners();
    if (event.cancelable) event.preventDefault();
    event.stopPropagation();
    return true;
  }

  protected onSplitHandlePointerDown(event: PointerEvent, splitContainerElement: HTMLElement): void {
    if (!this.splitEnabled || !splitContainerElement) return;
    if (!this.startSplitDrag(splitContainerElement, event.pointerId, event.clientX, event)) return;
    const target = event.currentTarget as HTMLElement | null;
    if (target?.setPointerCapture) {
      target.setPointerCapture(event.pointerId);
    }
    this.cdr.markForCheck();
  }

  protected onSplitHandleTouchStart(event: TouchEvent, splitContainerElement: HTMLElement): void {
    // Modern touch browsers already started a captured pointer drag. Do not
    // replace it with the duplicate, scroll-blocking touch event stream.
    if (this.isResizing && this.splitPointerId !== null) {
      event.stopPropagation();
      return;
    }
    if (!this.splitEnabled || !splitContainerElement) {
      return;
    }
    const touch = event.touches?.[0] ?? event.changedTouches?.[0];
    if (!touch || !this.startSplitDrag(splitContainerElement, -1, touch.clientX, event)) return;
    this.cdr.markForCheck();
  }

  protected override syncStateFromCard(): void {
    const rowId = this.card?.rowId ?? '';
    Object.values(this.loadingTimersByKey).forEach(timer => clearTimeout(timer));
    Object.keys(this.loadingTimersByKey).forEach(key => delete this.loadingTimersByKey[key]);
    Object.keys(this.activeIndexByKey).forEach(key => delete this.activeIndexByKey[key]);
    Object.keys(this.loadingByKey).forEach(key => delete this.loadingByKey[key]);
    this.clearBadgeBlinkTimer();

    this.card?.slots.forEach(slot => {
      const storedIndex = rowId ? PairCardComponent.activeIndexByRowSlotKey[this.rowSlotKey(rowId, slot.key)] : undefined;
      const initialIndex = storedIndex ?? this.card?.initialActiveIndexByKey?.[slot.key] ?? 0;
      this.activeIndexByKey[slot.key] = this.clampIndex(initialIndex, slot.slides.length);
    });

    this.splitPercent = this.card?.split?.initialPercent ?? PairCardComponent.lastCompactSplitPercent;
    this.isResizing = false;
    this.transientBadgeBlink = false;
    this.stopSplitDrag();
    this.cdr.markForCheck();
  }

  private startLoadingPulse(slotKey: string): void {
    const timer = this.loadingTimersByKey[slotKey];
    if (timer) {
      clearTimeout(timer);
    }
    this.loadingByKey[slotKey] = true;
    this.cdr.markForCheck();
    this.loadingTimersByKey[slotKey] = setTimeout(() => {
      this.loadingByKey[slotKey] = false;
      delete this.loadingTimersByKey[slotKey];
      this.cdr.markForCheck();
    }, PairCardComponent.IMAGE_PULSE_DURATION_MS);
  }

  private rowSlotKey(rowId: string, slotKey: string): string {
    return `${rowId}:${slotKey}`;
  }

  private scheduleSplitFromDragDelta(clientX: number): void {
    this.pendingSplitClientX = clientX;
    if (this.splitFrameHandle !== null) return;
    if (typeof globalThis.requestAnimationFrame !== 'function') {
      this.applyPendingSplitFromDrag();
      return;
    }
    this.splitFrameHandle = globalThis.requestAnimationFrame(() => {
      this.splitFrameHandle = null;
      this.applyPendingSplitFromDrag();
    });
  }

  private applyPendingSplitFromDrag(): void {
    if (!this.splitDrag) return;
    const clientX = this.pendingSplitClientX;
    if (clientX === null) return;
    this.pendingSplitClientX = null;
    const { container, width, startX, startPercent } = this.splitDrag;
    const deltaPercent = ((clientX - startX) / width) * 100;
    const nextPercent = Math.max(
      PairCardComponent.SPLIT_MIN_PERCENT,
      Math.min(startPercent + deltaPercent, PairCardComponent.SPLIT_MAX_PERCENT)
    );
    container.style.setProperty('--pair-split-percent', `${nextPercent}%`);
    this.pendingSplitPercent = nextPercent;
  }

  private stopSplitDrag(): void {
    if (this.splitFrameHandle !== null && typeof globalThis.cancelAnimationFrame === 'function') {
      globalThis.cancelAnimationFrame(this.splitFrameHandle);
      this.splitFrameHandle = null;
    }
    this.applyPendingSplitFromDrag();
    if (this.pendingSplitPercent !== null) {
      this.splitPercent = this.pendingSplitPercent;
      this.updateSplitState();
      PairCardComponent.lastCompactSplitPercent = this.splitPercent;
    }
    this.pendingSplitClientX = null;
    this.pendingSplitPercent = null;
    this.unbindDragListeners();
    this.isResizing = false;
    this.splitPointerId = null;
    this.splitDrag = null;
    this.cdr.detectChanges();
  }

  private bindDragListeners(): void {
    if (this.dragListenersBound || typeof globalThis.addEventListener !== 'function') {
      return;
    }
    // A divider drag belongs to this card, not the list's scroll/swipe handlers.
    // Consume moves before Angular's ancestor listeners schedule a page render.
    globalThis.addEventListener('pointermove', this.onWindowMove, true);
    globalThis.addEventListener('pointerup', this.onWindowPointerUp);
    globalThis.addEventListener('pointercancel', this.onWindowPointerCancel);
    globalThis.addEventListener('touchmove', this.onWindowMove, { passive: false, capture: true });
    globalThis.addEventListener('touchend', this.onWindowTouchEnd);
    globalThis.addEventListener('touchcancel', this.onWindowTouchCancel);
    this.dragListenersBound = true;
  }

  private unbindDragListeners(): void {
    if (!this.dragListenersBound || typeof globalThis.removeEventListener !== 'function') {
      return;
    }
    globalThis.removeEventListener('pointermove', this.onWindowMove, true);
    globalThis.removeEventListener('pointerup', this.onWindowPointerUp);
    globalThis.removeEventListener('pointercancel', this.onWindowPointerCancel);
    globalThis.removeEventListener('touchmove', this.onWindowMove, true);
    globalThis.removeEventListener('touchend', this.onWindowTouchEnd);
    globalThis.removeEventListener('touchcancel', this.onWindowTouchCancel);
    this.dragListenersBound = false;
  }

  protected override fullscreenDimensions(availableWidth: number, availableHeight: number): readonly [number, number] {
    if (this.compactViewport) {
      return [availableWidth, availableHeight];
    }
    const width = Math.min(availableWidth, availableHeight * PairCardComponent.FULLSCREEN_ASPECT_RATIO);
    return [width, width / PairCardComponent.FULLSCREEN_ASPECT_RATIO];
  }
}
