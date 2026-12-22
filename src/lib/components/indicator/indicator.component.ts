import { AfterViewInit, ChangeDetectionStrategy, Component, ElementRef, HostBinding, Input, OnChanges, OnDestroy, SimpleChanges, inject, ChangeDetectorRef } from '@angular/core';

export type IndicatorKind = 'bar' | 'pill-bar' | 'load-ring' | 'action-ring' | 'spinner-ring';
export type IndicatorPlacement = 'edge' | 'inline';
export type IndicatorShape = 'circle' | 'button' | 'surface';
export type IndicatorSize = 'sm' | 'md';
export type IndicatorState = 'idle' | 'scrolling' | 'loading' | 'loading-overdue' | 'error' | 'success' | 'inactive';
export type IndicatorTone = 'default' | 'chat' | 'accent' | 'danger' | 'success' | 'bright';

export interface IndicatorBarConfig {
  position?: number;
  state?: IndicatorState;
  tone?: IndicatorTone;
  placement?: IndicatorPlacement;
}

let indicatorId = 0;

@Component({
  selector: 'app-indicator',
  standalone: true,
  host: {
    class: 'app-indicator-host',
    'aria-hidden': 'true',
    '[class.app-indicator-host--kind-bar]': "kind === 'bar'",
    '[class.app-indicator-host--kind-pill-bar]': "kind === 'pill-bar'",
    '[class.app-indicator-host--kind-load-ring]': "kind === 'load-ring'",
    '[class.app-indicator-host--kind-action-ring]': "kind === 'action-ring'",
    '[class.app-indicator-host--kind-spinner-ring]': "kind === 'spinner-ring'",
    '[class.app-indicator-host--placement-edge]': "placement === 'edge'",
    '[class.app-indicator-host--placement-inline]': "placement === 'inline'",
    '[class.app-indicator-host--shape-circle]': "shape === 'circle'",
    '[class.app-indicator-host--shape-button]': "shape === 'button'",
    '[class.app-indicator-host--shape-surface]': "shape === 'surface'",
    '[class.app-indicator-host--size-sm]': "size === 'sm'",
    '[class.app-indicator-host--size-md]': "size === 'md'",
    '[class.app-indicator-host--tone-chat]': "tone === 'chat'",
    '[class.app-indicator-host--tone-bright]': "tone === 'bright'"
  },
  templateUrl: './indicator.component.html',
  styleUrl: './indicator.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class IndicatorComponent implements AfterViewInit, OnChanges, OnDestroy {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  @Input() kind: IndicatorKind = 'bar';
  @Input() placement: IndicatorPlacement = 'edge';
  @Input() shape: IndicatorShape = 'circle';
  @Input() size: IndicatorSize = 'md';
  @Input() state: IndicatorState = 'scrolling';
  @Input() tone: IndicatorTone = 'default';
  @Input() position: number | undefined;
  @Input() durationMs = 3000;

  protected readonly actionGradientId = `app-indicator-action-gradient-${++indicatorId}`;
  protected readonly actionErrorGradientId = `app-indicator-action-error-gradient-${indicatorId}`;
  protected readonly actionAccentGradientId = `app-indicator-action-accent-gradient-${indicatorId}`;
  private readonly cdr = inject(ChangeDetectorRef);
  protected actionSizeReady = false;
  protected geometry = this.actionGeometry(104, 48);
  protected isTimed = false;
  protected progressTransform = 'scaleX(0)';
  protected loadRingDashOffset = 100;
  protected actionRingDashOffset = 100;
  protected actionProgressStroke = this.resolveActionStroke();
  private actionButtonResizeObserver: ResizeObserver | null = null;
  private actionButtonMeasureFrameId: number | null = null;

  @HostBinding('style.--app-indicator-duration')
  protected durationStyle = `${this.durationMs}ms`;

  ngAfterViewInit(): void {
    this.syncActionButtonSizeObserver();
  }

  ngOnChanges(changes: SimpleChanges): void {
    this.durationStyle = `${Math.max(0, Math.trunc(Number(this.durationMs) || 0))}ms`;
    this.isTimed = this.state === 'loading' && this.position === undefined;
    const position = this.clampUnit(this.position ?? 0);
    this.progressTransform = `scaleX(${this.state === 'inactive' ? 1 : position})`;
    this.loadRingDashOffset = this.state === 'success' ? 0 : 100 * (1 - position);
    this.actionRingDashOffset = this.state === 'error' || this.state === 'success' ? 0 : 100;
    this.actionProgressStroke = this.resolveActionStroke();
    if (changes['shape']) this.geometry = this.actionGeometry(this.geometry.width, this.geometry.height);
    if (changes['kind'] || changes['shape']) this.syncActionButtonSizeObserver();
  }

  ngOnDestroy(): void {
    this.clearActionButtonSizeObserver();
  }

  private resolveActionStroke(): string {
    if (this.state === 'error') {
      return `url(#${this.actionErrorGradientId})`;
    }
    if (this.state === 'success' || this.tone === 'success') {
      return '#2f8f5b';
    }
    if (this.tone === 'accent') {
      return `url(#${this.actionAccentGradientId})`;
    }
    if (this.tone === 'danger') {
      return `url(#${this.actionErrorGradientId})`;
    }
    return `url(#${this.actionGradientId})`;
  }

  private actionGeometry(width: number, height: number) {
    const size = Math.min(width, height);
    const path = this.shape === 'circle' ? null : this.actionButtonPath(width, height);
    return {
      width, height, path, center: size / 2, radius: size * 15 / 34,
      viewBox: path ? `0 0 ${width} ${height}` : `0 0 ${size} ${size}`
    };
  }

  private actionButtonPath(width: number, height: number): string {
    const inset = 2;
    const left = inset;
    const right = Math.max(left + 1, width - inset);
    const top = inset;
    const bottom = Math.max(top + 1, height - inset);
    const maxRadius = Math.max(0, Math.min(right - left, bottom - top) / 2);
    const radius = this.shape === 'surface' ? Math.min(8, maxRadius) : maxRadius;
    const startX = width / 2;
    const rightArcX = Math.max(left, right - radius);
    const leftArcX = Math.min(right, left + radius);
    const topArcY = Math.min(bottom, top + radius);
    const bottomArcY = Math.max(top, bottom - radius);

    return [
      `M${startX} ${top}`,
      `H${rightArcX}`,
      `A${radius} ${radius} 0 0 1 ${right} ${topArcY}`,
      `V${bottomArcY}`,
      `A${radius} ${radius} 0 0 1 ${rightArcX} ${bottom}`,
      `H${leftArcX}`,
      `A${radius} ${radius} 0 0 1 ${left} ${bottomArcY}`,
      `V${topArcY}`,
      `A${radius} ${radius} 0 0 1 ${leftArcX} ${top}`,
      `H${startX}`
    ].join(' ');
  }

  private clampUnit(value: number): number {
    const numericValue = Number(value);
    if (!Number.isFinite(numericValue)) {
      return 0;
    }
    return Math.max(0, Math.min(1, numericValue));
  }

  private syncActionButtonSizeObserver(): void {
    if (this.kind !== 'action-ring') {
      this.clearActionButtonSizeObserver();
      return;
    }
    this.measureActionButtonSize();
    if (this.actionButtonResizeObserver || typeof ResizeObserver !== 'function') {
      return;
    }
    this.actionButtonResizeObserver = new ResizeObserver(entries =>
      this.measureActionButtonSize(entries[0]?.contentRect));
    this.actionButtonResizeObserver.observe(this.host.nativeElement);
  }

  private measureActionButtonSize(size?: Pick<DOMRectReadOnly, 'width' | 'height'>): void {
    this.clearActionButtonMeasureFrame();
    const measure = (): void => {
      this.actionButtonMeasureFrameId = null;
      // SVG coordinates must use layout pixels, not a transformed screen rect.
      // Keep fractional sizes so flex sizing and zoom do not stretch the arcs.
      const style = size ? null : getComputedStyle(this.host.nativeElement);
      const width = size?.width ?? Number.parseFloat(style?.width ?? '0');
      const height = size?.height ?? Number.parseFloat(style?.height ?? '0');
      if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
        return;
      }
      if (this.actionSizeReady && this.geometry.width === width && this.geometry.height === height) return;
      this.actionSizeReady = true;
      this.geometry = this.actionGeometry(width, height);
      this.cdr.markForCheck();
    };
    if (typeof requestAnimationFrame === 'function') {
      this.actionButtonMeasureFrameId = requestAnimationFrame(measure);
      return;
    }
    measure();
  }

  private clearActionButtonSizeObserver(): void {
    this.actionButtonResizeObserver?.disconnect();
    this.actionButtonResizeObserver = null;
    this.clearActionButtonMeasureFrame();
  }

  private clearActionButtonMeasureFrame(): void {
    if (this.actionButtonMeasureFrameId === null) {
      return;
    }
    if (typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.actionButtonMeasureFrameId);
    }
    this.actionButtonMeasureFrameId = null;
  }
}
