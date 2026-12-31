import { GUIDE_CONTEXT } from '../dialog/tour/tour-context';
import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  AfterViewInit,
  ElementRef,
  ViewChild,
  HostListener,
  EventEmitter,
  Input,
  Injector,
  OnDestroy,
  OnChanges,
  SimpleChanges,
  OnInit,
  Output,
  ViewEncapsulation,
  inject
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { I18nPipe } from '@fssrepository/myscoutee-components/foundation';
import { PopupPresenceStore } from '../../stores/overlay/popup-presence.store';
import { OverlayNavigationStore } from '../../stores/overlay/overlay-navigation.store';
import type { DateInputValue } from '@fssrepository/myscoutee-components/date';
import type { FormFlowControlContext } from '../../foundation/forms/form-flow-controls';
import { FormFlowControlDirective } from '../form/flow/form-flow-control.directive';
import { AppMenuComponent, appMenuCounterConfig, resolveAppMenu, type AppMenuItemSelectEvent } from '../menu/index';
import type {
  PopupAction,
  PopupActionEvent,
  PopupControl,
  PopupDateInputChangeEvent,
  PopupDateInputControl,
  PopupMenuControl,
  PopupMenuSelectEvent,
  PopupModel
} from '../../../../../common/src/lib/components/popup/popup.types';

interface PopupControlView<TContext> {
  control: PopupControl<TContext>;
  counter?: string;
  liveCounter?: () => number | string | null | undefined;
  menu?: ReturnType<typeof resolveAppMenu<string, TContext>> & {
    select: (event: AppMenuItemSelectEvent<string, TContext>) => void;
  };
  date?: FormFlowControlContext;
}

@Component({
  selector: 'app-popup',
  standalone: true,
  imports: [CommonModule, MatIconModule, AppMenuComponent, FormFlowControlDirective, I18nPipe],
  templateUrl: './popup.component.html',
  styleUrl: '../../../../../common/src/lib/components/popup/app-popup.scss',
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class PopupComponent<TContext = unknown> implements OnInit, OnChanges, OnDestroy, AfterViewInit {
  protected headerControls: PopupControlView<TContext>[] = [];
  protected toolbarStartControls: PopupControlView<TContext>[] = [];
  protected toolbarEndControls: PopupControlView<TContext>[] = [];
  protected readonly dateControlInjector = inject(Injector);
  private readonly changeDetector = inject(ChangeDetectorRef);

  @ViewChild('surface') private surface?: ElementRef<HTMLElement>;
  private detachedSurface: HTMLElement | null = null;
  private retained = false;
  private dismissing = false;

  private readonly popupPresenceStore = inject(PopupPresenceStore);
  private readonly overlayNavigation = inject(OverlayNavigationStore);
  private readonly explanationGuide = inject(GUIDE_CONTEXT);
  private registeredGuideContext: string | undefined;
  private releaseGuideContext: (() => void) | null = null;
  @Input() guideContext: string | undefined;

  private navigationToken: symbol | null = null;
  private presenceToken: symbol | null = null;
  private registeredZIndex = 2300;

  @Input() model: PopupModel<TContext> | null = null;
  @Input() zIndex: number | null = null;
  /** Keep expensive content mounted without retaining an invisible modal layer. */
  @Input() active = true;
  /** A router-owned popup already has a browser history entry. */
  @Input() routeDriven = false;

  @Output() readonly closeRequested = new EventEmitter<Event>();
  @Output() readonly menuSelect = new EventEmitter<PopupMenuSelectEvent<TContext>>();
  @Output() readonly action = new EventEmitter<PopupActionEvent>();
  @Output() readonly dateInputChange = new EventEmitter<PopupDateInputChangeEvent<TContext>>();

  protected popupModel: PopupModel<TContext> = {};
  protected anchorStyle: Record<string, string> | null = null;
  protected panelClasses = '';
  protected headerClasses = '';
  protected bodyClass = '';
  protected backdropClass = '';
  protected headerActions: PopupControlView<TContext>[] = [];
  protected hasHeaderBadge = false;
  protected hasHeader = false;
  protected ariaLabel = '';
  protected closeLabel = '';
  protected closeOnBackdrop = true;
  protected showClose = true;
  protected effectiveZIndex = 2300;

  ngOnInit(): void {
    this.preparePopup();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['active']) this.retained = true;
    if (!this.panelClasses) return;
    if (changes['model']) this.preparePopup();
    else this.syncPresence();
  }

  private preparePopup(): void {
    const model = this.popupModel = this.model ?? {};
    this.panelClasses = `ui-popup__panel--${model.size ?? 'default'} ui-popup__panel--height-${model.height ?? 'auto'}`;
    this.headerClasses = [
      `ui-popup__header--${model.headerTone ?? 'default'}`,
      `ui-popup__header--layout-${model.headerLayout ?? 'default'}`,
      `ui-popup__header--palette-${model.headerPalette ?? 'default'}`,
      `ui-popup__header--title-${model.headerTitleTone ?? 'palette'}`
    ].join(' ');
    this.bodyClass = `ui-popup__body--${model.bodyLayout ?? 'default'}`;
    this.backdropClass = `ui-popup__backdrop--${model.backdropTone ?? 'default'}`;
    this.anchorStyle = this.resolveAnchorStyle();
    this.ariaLabel = model.ariaLabel?.trim() || model.title?.trim() || 'Popup';
    this.closeLabel = model.closeAriaLabel?.trim() || 'close';
    this.showClose = model.showClose !== false;
    this.closeOnBackdrop = model.closeOnBackdrop !== false;
    this.headerActions = model.headerActions?.map(action => this.prepareControl(action)) ?? [];
    this.headerControls = model.headerControls?.map(control => this.prepareControl(control)) ?? [];
    this.hasHeaderBadge = !!model.headerBadge?.trim();
    this.hasHeader = model.showHeader !== false && (
      this.showClose || this.hasHeaderBadge || !!this.headerControls.length || !!this.headerActions.length
      || !!model.title?.trim() || !!model.subtitle?.trim() || !!model.secondarySubtitle?.trim()
      || !!model.headerLabel?.trim() || !!model.headerTitleBadge?.trim()
    );
    this.toolbarStartControls = [];
    this.toolbarEndControls = [];
    for (const control of model.toolbarControls ?? []) {
      const target = control.align === 'end' ? this.toolbarEndControls : this.toolbarStartControls;
      target.push(this.prepareControl(control));
    }
    this.syncPresence();
  }

  private prepareControl(control: PopupControl<TContext>): PopupControlView<TContext> {
    if ('kind' in control) {
      if (control.kind === 'menu') {
        return { control, menu: {
          ...resolveAppMenu(control, control.menuKind),
          select: event => this.selectMenuItem(control, event)
        } };
      }
      if (control.kind === 'date-input') return { control, date: this.dateControlContext(control) };
    }
    const counter = appMenuCounterConfig(control.counter)?.value;
    return typeof counter === 'function'
      ? { control, liveCounter: counter }
      : { control, counter: this.counterText(counter) };
  }

  private syncPresence(): void {
    const context = this.active ? this.guideContext : undefined;
    if (context !== this.registeredGuideContext) {
      this.releaseGuideContext?.();
      this.registeredGuideContext = context;
      this.releaseGuideContext = context === undefined ? null : this.explanationGuide.registerContext(context);
    }
    if (this.active && !this.presenceToken) {
      this.presenceToken = this.popupPresenceStore.register(this.zIndex, this.popupModel.backdrop !== false);
      this.registeredZIndex = this.popupPresenceStore.layer(this.presenceToken) ?? this.registeredZIndex;
      if (!this.routeDriven) {
        this.navigationToken = this.overlayNavigation.register(() => {
          if (this.showClose || this.closeOnBackdrop) this.emitClose(new Event('back'));
        });
      }
    } else if (!this.active) {
      this.clearPresence();
    }
    const zIndex = Number(this.zIndex);
    this.effectiveZIndex = Number.isFinite(zIndex) && zIndex > 0
      ? Math.max(Math.trunc(zIndex), this.registeredZIndex) : this.registeredZIndex;
  }

  ngAfterViewInit(): void {
    // Anchored non-modal panels must escape clipping and transformed menu ancestors.
    if (this.popupModel.backdrop === false && this.surface) {
      this.detachedSurface = this.surface.nativeElement;
      this.detachedSurface.ownerDocument.body.appendChild(this.detachedSurface);
    }
  }

  @HostListener('window:resize')
  protected onResize(): void {
    if (this.popupModel.anchorRect) {
      this.anchorStyle = this.resolveAnchorStyle();
      this.emitClose(new Event('resize'));
    }
  }

  private resolveAnchorStyle(): Record<string, string> | null {
    const anchor = this.popupModel.anchorRect;
    if (!anchor || typeof window === 'undefined') return null;
    const width = Math.min(anchor.width, window.innerWidth);
    const left = Math.max(0, Math.min(anchor.left + anchor.width - width, window.innerWidth - width));
    const bottom = Math.max(8, window.innerHeight - anchor.top + 8);
    return { position: 'fixed', left: `${left}px`, bottom: `${bottom}px`, width: `${width}px`,
      '--app-popup-anchor-width': `${width}px`,
      '--app-popup-anchor-max-height': `${Math.max(80, window.innerHeight - bottom - 8)}px`,
      'max-height': `${Math.max(80, window.innerHeight - bottom - 8)}px` };
  }

  ngOnDestroy(): void {
    this.releaseGuideContext?.();
    this.releaseGuideContext = null;
    this.detachedSurface?.remove();
    this.clearPresence();
  }

  private clearPresence(): void {
    if (this.navigationToken) {
      this.overlayNavigation.unregister(this.navigationToken);
      this.navigationToken = null;
    }
    if (this.presenceToken) {
      this.popupPresenceStore.unregister(this.presenceToken);
      this.presenceToken = null;
    }
  }

  protected onBackdropClick(event: MouseEvent): void {
    if (!this.closeOnBackdrop) {
      return;
    }
    this.emitClose(event);
  }

  protected onPanelClick(event: MouseEvent): void {
    event.stopPropagation();
  }

  protected onPanelPointerDown(event: PointerEvent): void {
    // A false template-listener result cancels native input focus in Angular.
    if (this.popupModel.backdrop === false) {
      event.stopPropagation();
    }
  }

  protected counterText(value: PopupControlView<TContext>['liveCounter'] | number | string | null): string {
    const resolved = typeof value === 'function' ? value() : value;
    const normalized = String(resolved ?? '').trim();
    return normalized === '0' ? '' : normalized;
  }

  protected emitClose(event: Event): void {
    if (this.dismissing) return;
    const surface = this.surface?.nativeElement;
    // Closing can destroy the entire parent view. Finish the exit before
    // notifying the owner. Retained editors already transition via [active].
    const panel = surface?.querySelector(':scope > .ui-popup__panel');
    if (surface && !this.retained && panel?.getAnimations) {
      surface.classList.add('ui-popup--leaving');
      const exit = panel.getAnimations().find(animation =>
        'transitionProperty' in animation && animation.transitionProperty === 'translate');
      if (exit) {
        this.dismissing = true;
        const finish = () => {
          surface.classList.remove('ui-popup--leaving');
          this.dismissing = false;
          if (!surface.isConnected) return;
          // Model callbacks run after the click's render pass in zoneless apps.
          this.changeDetector.markForCheck();
          this.notifyClose(event);
        };
        void exit.finished.then(finish, finish);
        return;
      }
      surface.classList.remove('ui-popup--leaving');
    }
    this.notifyClose(event);
  }

  private notifyClose(event: Event): void {
    this.popupModel.onClose?.(event);
    this.closeRequested.emit(event);
  }

  protected selectMenuItem(
    control: PopupMenuControl<TContext>,
    itemSelect: AppMenuItemSelectEvent<string, TContext>
  ): void {
    const event = { control, itemSelect };
    this.popupModel.onMenuSelect?.(event);
    this.menuSelect.emit(event);
  }

  protected changeDateInput(control: PopupDateInputControl<TContext>, value: DateInputValue): void {
    const event = { control, value };
    this.popupModel.onDateInputChange?.(event);
    this.dateInputChange.emit(event);
  }

  private dateControlContext(control: PopupDateInputControl<TContext>): FormFlowControlContext {
    return {
      control: { id: control.id, kind: 'date-input', config: { model: control.model } },
      value: control.value,
      disabled: control.model.disabled === true,
      enabled: true,
      stringArrayValue: [],
      change: value => this.changeDateInput(control, value as DateInputValue),
      touch: () => {},
      changeEnabled: () => {}
    };
  }

  protected selectAction(action: PopupAction, sourceEvent: Event): void {
    if (action.disabled) {
      return;
    }
    const event = { action, sourceEvent };
    this.popupModel.onAction?.(event);
    this.action.emit(event);
  }
}
