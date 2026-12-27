import { isMobileViewport } from '@fssrepository/myscoutee-components/foundation';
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
  CardContextBadgeConfig,
  CardImageSlide,
  CardMenuRequestEvent,
  CardProfileViewData,
  SingleCardData
} from '@fssrepository/myscoutee-components/core';

import { RATE_CARD_HOST, RateCardBase } from '../rate-card-base';
import { RateCardFrameDirective } from '../rate-card-frame.directive';

@Component({
  selector: 'app-single-card',
  host: RATE_CARD_HOST,
  queries: { fullscreenShellRef: new ViewChild('fullscreenShell', { read: ElementRef }) },
  standalone: true,
  imports: [CommonModule, RateCardFrameDirective, MatIconModule, LazyBgImageDirective, IndicatorComponent, I18nPipe],
  templateUrl: './single-card.component.html',
  styleUrl: '../../../../../../../common/src/lib/components/smart-list/card/single-card/app-single-card.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class SingleCardComponent extends RateCardBase<SingleCardData> implements OnChanges, AfterViewInit, OnDestroy {
  @Input() card: SingleCardData | null = null;
  @Input() imagesEnabled = true;
  @Output() readonly badgeClick = new EventEmitter<string>();
  @Output() readonly menuRequest = new EventEmitter<CardMenuRequestEvent<SingleCardData>>();
  @Output() readonly detailClick = new EventEmitter<CardProfileViewData>();

  protected readonly defaultBadgeLayout = 'floating';
  private static readonly IMAGE_PULSE_DURATION_MS = 500;
  private static readonly MOBILE_FULLSCREEN_ASPECT_RATIO = 9 / 16;
  private static readonly DESKTOP_FULLSCREEN_ASPECT_RATIO = 3 / 4;
  private static readonly activeIndexByRowId: Record<string, number> = {};

  private loadingTimer: ReturnType<typeof setTimeout> | null = null;

  protected activeIndex = 0;
  protected loading = false;

  ngAfterViewInit(): void {
    this.initializeCardView();
  }

  ngOnChanges(changes: SimpleChanges): void {
    this.updateCardInputs(changes);
  }

  ngOnDestroy(): void {
    if (this.loadingTimer) {
      clearTimeout(this.loadingTimer);
      this.loadingTimer = null;
    }
    this.disposeCardView();
  }

  protected slides: readonly CardImageSlide[] = [];
  protected slide: CardImageSlide | null = null;
  protected imageUrl = '';
  protected contextMonogram = '';

  protected override prepareCardView(): void {
    this.slides = this.card?.slides ?? [];
    this.contextMonogram = this.card?.contextBadge?.label.trim().slice(0, 3).toUpperCase() ?? '';
    this.showSlide(this.activeIndex);
  }

  private showSlide(index: number): void {
    const view = this.prepareSlide(this.slides, index);
    this.activeIndex = view.activeIndex;
    this.slide = view.slide;
    this.imageUrl = view.imageUrl;
  }

  protected onSlideSelect(index: number, event: Event): void {
    event.stopPropagation();
    if (!this.interactive) {
      return;
    }
    this.showSlide(index);
    if (this.card?.rowId) {
      SingleCardComponent.activeIndexByRowId[this.card.rowId] = this.activeIndex;
    }
    this.startLoadingPulse();
  }

  protected onContextBadgeClick(badge: CardContextBadgeConfig, event: MouseEvent): void {
    event.stopPropagation();
    const profileView = badge.profileView;
    const userId = `${profileView?.userId ?? ''}`.trim();
    if (!profileView || !userId) {
      return;
    }
    this.emitDetailClick({
      ...profileView,
      userId
    });
  }

  protected override syncStateFromCard(): void {
    if (this.loadingTimer) {
      clearTimeout(this.loadingTimer);
      this.loadingTimer = null;
    }
    this.clearBadgeBlinkTimer();
    const rowId = this.card?.rowId ?? '';
    const storedIndex = rowId ? SingleCardComponent.activeIndexByRowId[rowId] : undefined;
    const initialIndex = storedIndex ?? this.card?.initialActiveIndex ?? 0;
    this.activeIndex = initialIndex;
    this.loading = false;
    this.transientBadgeBlink = false;
    this.cdr.markForCheck();
  }

  private startLoadingPulse(): void {
    if (this.loadingTimer) {
      clearTimeout(this.loadingTimer);
      this.loadingTimer = null;
    }
    this.loading = true;
    this.cdr.markForCheck();
    this.loadingTimer = setTimeout(() => {
      this.loading = false;
      this.loadingTimer = null;
      this.cdr.markForCheck();
    }, SingleCardComponent.IMAGE_PULSE_DURATION_MS);
  }

  protected override fullscreenDimensions(availableWidth: number, availableHeight: number): readonly [number, number] {
    if (isMobileViewport()) {
      return [availableWidth, availableWidth / SingleCardComponent.MOBILE_FULLSCREEN_ASPECT_RATIO];
    }
    const width = Math.min(availableWidth, availableHeight * SingleCardComponent.DESKTOP_FULLSCREEN_ASPECT_RATIO);
    return [width, width / SingleCardComponent.DESKTOP_FULLSCREEN_ASPECT_RATIO];
  }
}
