import { MenuTriggerBase } from './trigger/menu-trigger.base';
import {
  APP_MENU_MARGIN_PX, appMenuMobileLayout, appMenuAlignment, appMenuAncestorBounds,
  appMenuListHeight, appMenuListWidth, appMenuOpensUp, appMenuViewport, type AppMenuBounds
} from './menu-layout';
import { appMenuImageLabelFallback, appMenuVisibleCounterLabel } from './menu-summary';
import { appMenuCounterConfig } from './menu-summary';
import { AppMenuDispatcher } from './menu-dispatcher.service';
import { OverlayNavigationStore } from '../../stores/overlay/overlay-navigation.store';
import { CommonModule } from '@angular/common';
import {
  ChangeDetectorRef,
  ChangeDetectionStrategy,
  Component,
  DoCheck,
  ElementRef,
  EventEmitter,
  forwardRef,
  HostBinding,
  HostListener,
  Input,
  OnDestroy,
  Output,
  Pipe,
  inject
} from '@angular/core';
import {
  ControlValueAccessor,
  NG_VALUE_ACCESSOR
} from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';

import { I18nPipe } from '@fssrepository/myscoutee-components/foundation';
import { RateComponent } from './items/rate/rate.component';
import { MenuPalettePipe, MenuPalettesComponent } from './menu-palettes.component';
import { IndicatorComponent } from '../indicator/indicator.component';
import type { IndicatorShape, IndicatorState, IndicatorTone } from '../indicator/index';
import type { AppMenuCounter, AppMenuCounterValue, AppMenuDragEvent, AppMenuDragPhase, AppMenuDragPosition, AppMenuGroup, AppMenuImageStackItem, AppMenuItemLayout, AppMenuItem, AppMenuItemSelectEvent, AppMenuKind, AppMenuModel, AppMenuPanelAlign, AppMenuPanelMode, AppMenuRateConfig, AppMenuSegment } from './menu.types';
import { appMenuItemSelectedByValue, appMenuValuesEqual, appMenuModelSummary, type AppMenuModelSummaryResult } from './menu-summary';

const CHECKED_ROLES: Readonly<Record<string, string | undefined>> = {
  radio: 'menuitemradio',
  checkbox: 'menuitemcheckbox',
  toggle: 'menuitemcheckbox'
};

type AppMenuResolvedLayout = 'desktop' | 'mobile';
type AppMenuFilterTextPart = {
  text: string;
  match: boolean;
};

function normalizedText(value: unknown): string {
  return `${value ?? ''}`.trim().toLowerCase();
}

@Pipe({ name: 'menuHighlight', standalone: true })
class MenuHighlightPipe {
  transform(text: string, filter: string): readonly AppMenuFilterTextPart[] {
    const query = normalizedText(filter);
    if (!query) {
      return [{ text, match: false }];
    }
    const normalized = normalizedText(text);
    const parts: AppMenuFilterTextPart[] = [];
    let offset = 0;
    let index = normalized.indexOf(query, offset);
    while (index >= 0) {
      if (index > offset) {
        parts.push({ text: text.slice(offset, index), match: false });
      }
      const nextOffset = index + query.length;
      parts.push({ text: text.slice(index, nextOffset), match: true });
      offset = nextOffset;
      index = normalized.indexOf(query, offset);
    }
    if (offset < text.length) {
      parts.push({ text: text.slice(offset), match: false });
    }
    return parts.length > 0 ? parts : [{ text, match: false }];
  }
}

@Component({
  selector: 'app-menu',
  standalone: true,
  imports: [CommonModule, MatIconModule, I18nPipe, RateComponent, IndicatorComponent, MenuPalettePipe, MenuPalettesComponent, MenuHighlightPipe],
  templateUrl: './menu.component.html',
  styleUrl: './menu.component.scss',
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => AppMenuComponent),
      multi: true
    }
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AppMenuComponent<TId extends string = string, TContext = unknown>
  extends MenuTriggerBase<TId, TContext> implements ControlValueAccessor, DoCheck, OnDestroy {
  private static readonly COUNTER_PULSE_DURATION_MS = 1600;
  private static readonly DRAG_ACTIVATION_MOVE_TOLERANCE_PX = 6;

  private readonly overlayNavigation = inject(OverlayNavigationStore);
  private navigationToken: symbol | null = null;
  private readonly hostRef = inject(ElementRef<HTMLElement>);
  private readonly changeDetectorRef = inject(ChangeDetectorRef);

  @Input() kind: AppMenuKind = 'inline';
  @Input() disabled = false;
  @Input() panelAlign: AppMenuPanelAlign = 'auto';
  @Input() panelMode: AppMenuPanelMode = 'auto';
  @Input() panelGapPx: number | null = null;
  @Input() panelDockToHost = false;

  @Output() readonly openChange = new EventEmitter<boolean>();
  @Output() readonly itemSelect = new EventEmitter<AppMenuItemSelectEvent<TId, TContext>>();
  @Output() readonly dragPositionChange = new EventEmitter<AppMenuDragPosition>();
  @Output() readonly dragStateChange = new EventEmitter<AppMenuDragEvent>();

  private internalOpen = false;
  private activeBranchPath: AppMenuItem<TId, TContext>[] = [];
  private activeTabsGroupId: string | null = null;
  protected tabsFilterText = '';
  private readonly counterValueByKey = new Map<string, string>();
  protected readonly counterPulseTimers: Record<string, ReturnType<typeof setTimeout>> = Object.create(null);
  private controlAttached = false;
  private controlDisabled = false;
  private controlValue: unknown = null;
  private onControlChange: (value: unknown) => void = () => undefined;
  private onControlTouched: () => void = () => undefined;
  private readonly dispatcher = inject(AppMenuDispatcher);
  private dragEnabled = false;
  private internalDragPosition: AppMenuDragPosition = { x: 0, y: 0 };
  private activeDrag: {
    pointerId: number;
    pointerType: string;
    startClientX: number;
    startClientY: number;
    startPosition: AppMenuDragPosition;
    baseRect: DOMRect;
    activated: boolean;
    activationCancelled: boolean;
    moved: boolean;
    sourceEvent: PointerEvent;
  } | null = null;
  private dragActivationTimer: ReturnType<typeof setTimeout> | null = null;
  private suppressNextTriggerClick = false;
  private suppressClickTimer: ReturnType<typeof setTimeout> | null = null;

  @Input()
  get open(): boolean {
    return this.internalOpen;
  }

  set open(value: boolean | null | undefined) {
    const nextOpen = value === true;
    const opened = nextOpen && !this.internalOpen;
    this.internalOpen = nextOpen;
    if (!this.internalOpen) {
      this.activeBranchPath = [];
      this.tabsFilterText = '';
    } else if (opened) {
      this.restoreSelectedBranchPath();
      this.syncActiveTabsGroup();
    }
  }

  @Input()
  get dragPosition(): AppMenuDragPosition {
    return this.internalDragPosition;
  }

  set dragPosition(value: AppMenuDragPosition | null | undefined) {
    this.dragEnabled = value != null;
    this.internalDragPosition = this.normalizedDragPosition(value);
  }

  protected get isMobileViewport(): boolean {
    return this.dispatcher.mobile();
  }

  ngDoCheck(): void {
    this.syncNavigation();
    this.syncCounterPulseState();
    this.syncOpenPanelState();
  }

  ngOnDestroy(): void {
    this.clearNavigation();
    for (const key of Object.keys(this.counterPulseTimers)) this.clearCounterPulse(key);
    if (this.suppressClickTimer) {
      clearTimeout(this.suppressClickTimer);
      this.suppressClickTimer = null;
    }
    this.clearDragActivationTimer();
  }

  writeValue(value: unknown): void {
    this.controlAttached = true;
    if (this.controlValuesEqual(this.controlValue, value)) {
      return;
    }
    this.controlValue = value;
    this.changeDetectorRef.markForCheck();
  }

  registerOnChange(fn: (value: unknown) => void): void {
    this.controlAttached = true;
    this.onControlChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.controlAttached = true;
    this.onControlTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.controlAttached = true;
    if (this.controlDisabled === isDisabled) {
      return;
    }
    this.controlDisabled = isDisabled;
    this.changeDetectorRef.markForCheck();
  }

  @HostBinding('class.app-menu-host--inline-row-big')
  protected get hostInlineRowBigClass(): boolean {
    return this.isInlineRowBig;
  }

  @HostBinding('class.app-menu-host--inline-row-labelled-action')
  protected get hostInlineRowLabelledActionClass(): boolean {
    return this.isInlineRowLayout
      && this.actionRowItems.some(item => this.itemVisualLayout(item) === 'action' && !!this.actionRowItemLabel(item));
  }

  @HostBinding('class.app-menu-host--draggable')
  protected get hostDraggableClass(): boolean {
    return this.canDrag;
  }

  @HostBinding('class.app-menu-host--dragging')
  protected get hostDraggingClass(): boolean {
    return this.activeDrag?.activated === true;
  }

  @HostBinding('style.transform')
  protected get hostDragTransform(): string | null {
    if (!this.canDrag) {
      return null;
    }
    return `translate3d(${this.internalDragPosition.x}px, ${this.internalDragPosition.y}px, 0)`;
  }

  @HostBinding('class.app-menu-host--model-layout-tabs')
  protected get hostTabbedModelLayoutClass(): boolean {
    return this.isTabbedModelLayout || this.activeBranchTabbedModelLayout;
  }

  @HostBinding('class.app-menu-host--layout-mobile')
  protected get hostMobileLayoutClass(): boolean {
    return this.resolvedLayout === 'mobile';
  }

  @HostBinding('class.app-menu-host--open')
  protected get hostOpenClass(): boolean {
    return this.panelVisible;
  }

  @HostBinding('class.app-menu-host--content-actions')
  protected get hostContentActionsClass(): boolean {
    return this.model?.actionSizing !== 'fill';
  }

  @HostBinding('class.app-menu-host--compact')
  protected get hostCompactClass(): boolean {
    return this.hasCompactDensity(this.model) || this.hasCompactDensity(this.currentMenuModel());
  }

  @HostBinding('class.app-menu-host--inline-panel')
  protected get hostInlinePanelClass(): boolean {
    return this.usesInlinePanel;
  }

  @HostBinding('class.app-menu-host--panel-docked')
  protected get hostPanelDockedClass(): boolean {
    return this.panelDockToHost;
  }

  @HostBinding('class.app-menu-host--panel-bottom-docked')
  protected get hostPanelBottomDockedClass(): boolean {
    return this.isBottomPanelMode;
  }

  @HostBinding('class.app-menu-host--panel-fixed')
  protected get hostPanelFixedClass(): boolean {
    return this.isFixedPanelMode;
  }

  @HostBinding('style.--app-menu-panel-gap')
  protected get hostPanelGapStyle(): string | null {
    if (this.panelGapPx === null || this.panelGapPx === undefined) {
      return null;
    }
    return `${Math.max(0, Number(this.panelGapPx) || 0)}px`;
  }

  @HostBinding('style.--app-menu-panel-available-height')
  protected get hostPanelAvailableHeightStyle(): string | null {
    if (
      this.resolvedLayout === 'mobile'
      || !this.panelVisible
      || this.usesInlinePanel
      || this.panelDockToHost
      || this.isBottomPanelMode
    ) {
      return null;
    }
    const rect = this.hostRect();
    if (!rect) {
      return null;
    }
    const bounds = this.layoutBounds();
    const availableHeight = this.resolvedOpenUp
      ? rect.top - bounds.top
      : bounds.bottom - rect.bottom;
    const configuredGap = Number(this.panelGapPx);
    const boundaryInset = Math.max(
      APP_MENU_MARGIN_PX,
      Number.isFinite(configuredGap) ? Math.max(0, configuredGap) : 0
    );
    return `${Math.max(0, Math.floor(availableHeight - boundaryInset))}px`;
  }

  @HostListener('window:resize')
  protected onViewportResize(): void {
    this.clampDragPositionToViewport();
  }

  @HostListener('window:pointermove', ['$event'])
  protected onWindowPointerMove(event: PointerEvent): void {
    const drag = this.activeDrag;
    if (!drag || event.pointerId !== drag.pointerId) {
      return;
    }
    const deltaX = event.clientX - drag.startClientX;
    const deltaY = event.clientY - drag.startClientY;
    if (!drag.moved && Math.hypot(deltaX, deltaY) >= AppMenuComponent.DRAG_ACTIVATION_MOVE_TOLERANCE_PX) {
      drag.moved = true;
    }
    if (!drag.activated) {
      if (drag.moved) {
        drag.activationCancelled = true;
        this.clearDragActivationTimer();
      }
      return;
    }
    const nextPosition = this.clampDragPosition(
      {
        x: drag.startPosition.x + deltaX,
        y: drag.startPosition.y + deltaY
      },
      drag.baseRect
    );
    event.preventDefault();
    if (
      nextPosition.x !== this.internalDragPosition.x
      || nextPosition.y !== this.internalDragPosition.y
    ) {
      this.internalDragPosition = nextPosition;
      this.dragPositionChange.emit(nextPosition);
    }
    this.emitDragState('move', event, drag, nextPosition);
    this.changeDetectorRef.markForCheck();
  }

  @HostListener('window:pointerup', ['$event'])
  @HostListener('window:pointercancel', ['$event'])
  protected onWindowPointerEnd(event: PointerEvent): void {
    const drag = this.activeDrag;
    if (!drag || event.pointerId !== drag.pointerId) {
      return;
    }
    this.clearDragActivationTimer();
    this.activeDrag = null;
    if (drag.activated || drag.activationCancelled) {
      this.suppressNextTriggerAction();
    }
    if (drag.activated) {
      this.emitDragState(
        event.type === 'pointercancel' ? 'cancel' : 'end',
        event,
        drag,
        this.internalDragPosition
      );
    }
    this.changeDetectorRef.markForCheck();
  }

  @HostListener('window:keydown.escape', ['$event'])
  protected onEscapePressed(event: Event): void {
    if (!this.open || this.isFixedPanelMode) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    this.setOpen(false);
  }

  @HostListener('document:pointerdown', ['$event'])
  protected onDocumentPointerDown(event: PointerEvent): void {
    if (
      !this.open
      || this.usesInlinePanel
      || this.isFixedPanelMode
      || (this.resolvedLayout === 'mobile' && !this.isAnchoredOverlayKind)
    ) {
      return;
    }
    const target = event.target as Node | null;
    if (target && this.hostRef.nativeElement.contains(target)) {
      return;
    }
    this.setOpen(false);
  }

  protected get resolvedLayout(): AppMenuResolvedLayout {
    return appMenuMobileLayout(this.panelMode, this.isMobileViewport) ? 'mobile' : 'desktop';
  }

  protected get usesInlinePanel(): boolean {
    return this.isInlineGridLayout || (this.isTabbedModelLayout && !this.hasTrigger);
  }

  protected get isInlineRowBig(): boolean {
    return this.isInlineRowLayout && this.actionRowItems.some(item => this.itemVisualLayout(item) === 'big');
  }

  private get canDrag(): boolean {
    return this.dragEnabled && this.isFabKind && !this.triggerDisabled();
  }

  protected get activeBranchTabbedModelLayout(): boolean {
    return this.activeBranch !== null && this.currentTabbedModelLayout;
  }

  protected get currentTabbedModelLayout(): boolean {
    return this.currentMenuModel()?.layout === 'tabs';
  }

  protected get isDropdownListKind(): boolean {
    return this.isSelectKind || this.isFabKind;
  }

  protected get isAnchoredOverlayKind(): boolean {
    return this.isDropdownListKind || this.isInlineRowLayout || this.isTabbedModelLayout;
  }

  private get isBottomPanelMode(): boolean {
    return this.panelMode === 'dock' || this.panelMode === 'fixed';
  }

  private get isFixedPanelMode(): boolean {
    return this.panelMode === 'fixed';
  }

  protected get panelVisible(): boolean {
    if (this.isCustomTriggerAction) {
      return false;
    }
    return this.usesInlinePanel || this.open;
  }

  protected get showMobileBackdrop(): boolean {
    return this.open && !this.usesInlinePanel && !this.isAnchoredOverlayKind && this.resolvedLayout === 'mobile';
  }

  protected get resolvedOpenUp(): boolean {
    // The outlet already chose a direction using the real trigger and viewport.
    if (this.panelDockToHost || this.resolvedLayout === 'mobile' || !this.panelVisible
        || this.usesInlinePanel || this.isBottomPanelMode || this.openUp) {
      return this.openUp;
    }
    const rect = this.hostRect();
    if (!rect) {
      return false;
    }
    const bounds = this.layoutBounds();
    return appMenuOpensUp(rect, bounds, this.estimatedPanelHeight());
  }

  protected get resolvedPanelAlign(): 'start' | 'end' {
    if (this.panelAlign !== 'auto' || this.resolvedLayout === 'mobile' || !this.panelVisible || this.usesInlinePanel || this.isBottomPanelMode) {
      return this.panelAlign === 'start' ? 'start' : 'end';
    }
    const rect = this.hostRect();
    if (!rect) {
      return 'end';
    }
    const bounds = this.layoutBounds();
    const estimatedWidth = this.estimatedPanelWidth();
    const startOverflow = this.panelHorizontalOverflow('start', rect, bounds, estimatedWidth);
    const endOverflow = this.panelHorizontalOverflow('end', rect, bounds, estimatedWidth);
    if (startOverflow !== endOverflow) {
      return startOverflow < endOverflow ? 'start' : 'end';
    }
    return appMenuAlignment(rect, bounds, estimatedWidth);
  }

  protected get menuGroups(): readonly AppMenuGroup<TId, TContext>[] {
    return this.model?.groups ?? [];
  }

  protected get hasMenuGroups(): boolean {
    return this.menuGroups.length > 0;
  }

  protected get tabsGroups(): readonly AppMenuGroup<TId, TContext>[] {
    const model = this.currentMenuModel();
    if (model?.layout === 'tabs') {
      return model.groups ?? [];
    }
    return this.menuGroups;
  }

  protected get hasTabsGroups(): boolean {
    return this.tabsGroups.length > 0;
  }

  protected get visibleTabsGroups(): readonly AppMenuGroup<TId, TContext>[] {
    const query = this.normalizedFilterText();
    if (!query) {
      return this.tabsGroups;
    }
    return this.tabsGroups
      .map(group => ({
        ...group,
        items: this.groupItems(group).filter(item => this.itemMatchesFilter(item, query))
      }))
      .filter(group => this.groupItems(group).length > 0);
  }

  protected get actionRowItems(): readonly AppMenuItem<TId, TContext>[] {
    if (this.items.length > 0) {
      return this.items;
    }
    const items: AppMenuItem<TId, TContext>[] = [];
    for (const node of this.menuGroups) {
      items.push(...this.groupItems(node));
    }
    return items;
  }

  protected get hasTrigger(): boolean {
    return this.trigger !== null;
  }

  protected get activeBranch(): AppMenuItem<TId, TContext> | null {
    const branch = this.activeBranchPath[this.activeBranchPath.length - 1] ?? null;
    return branch ? this.currentItemById(branch.id) : null;
  }

  protected get visibleListItems(): readonly AppMenuItem<TId, TContext>[] {
    if (this.activeBranch) {
      return this.branchListItems(this.activeBranch);
    }
    if (this.items.length > 0) {
      return this.items;
    }
    return this.groupedDropdownItems();
  }

  protected get showBranchBack(): boolean {
    if (!this.activeBranch) {
      return false;
    }
    return this.isInlineRowLayout ? this.activeBranchPath.length > 1 : true;
  }

  protected get showMobileClose(): boolean {
    if (!this.isMobileViewport || this.resolvedLayout !== 'mobile' || this.usesInlinePanel || this.isBottomPanelMode
      || this.panelMode === 'anchored') return false;
    const items = this.visibleListItems;
    if (items.some(item => item.kind === 'rate')) return false;
    return !!this.resolvedTitle || this.showBranchBack || this.currentTabbedModelLayout
      || !this.closeOnSelect || items.some(item => item.closeOnSelect === false || item.kind === 'toggle');
  }

  protected get resolvedTitle(): string {
    const title = `${this.resolveLiveValue(this.title) ?? ''}`.trim();
    if (title || this.resolvedLayout !== 'mobile' || this.showBranchBack || !this.activeBranch) return title;
    // Reuse the branch label or accessible name inside the sheet, without widening its trigger.
    return this.itemLabel(this.activeBranch) || this.itemAriaLabel(this.activeBranch) || '';
  }

  protected get selectionLimitLabel(): string {
    const max = this.currentModelMaxSelected();
    if (max === null) return '';
    this.i18n.revision();
    return this.i18n.translateParams('menu.selection.maximum', { count: max });
  }

  protected override triggerDisabled(): boolean {
    return this.disabled || this.controlDisabled || super.triggerDisabled();
  }

  protected readonly triggerCounterKey = 'trigger';

  protected toggleMenu(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    if (this.suppressNextTriggerClick) {
      this.suppressNextTriggerClick = false;
      return;
    }
    if (this.triggerDisabled()) {
      return;
    }
    if (this.isCustomTriggerAction) {
      const item: AppMenuItem<TId, TContext> = {
        id: `${this.trigger?.id ?? 'trigger'}` as TId,
        label: this.trigger?.label,
        icon: this.trigger?.icon,
        kind: 'action',
        palette: this.trigger?.palette,
        context: this.trigger?.context as TContext
      };
      this.itemSelect.emit({
        id: item.id,
        item,
        context: item.context,
        sourceEvent: event,
        controlValue: this.currentControlEventValue(),
        action: 'select'
      });
      return;
    }
    this.setOpen(!this.open);
  }

  protected startTriggerDrag(event: PointerEvent): void {
    if (!this.canDrag || !event.isPrimary || (event.pointerType === 'mouse' && event.button !== 0)) {
      return;
    }
    this.clearDragActivationTimer();
    const currentPosition = this.internalDragPosition;
    const rect = this.hostRef.nativeElement.getBoundingClientRect();
    const drag = {
      pointerId: event.pointerId,
      pointerType: event.pointerType,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startPosition: currentPosition,
      baseRect: new DOMRect(
        rect.left - currentPosition.x,
        rect.top - currentPosition.y,
        rect.width,
        rect.height
      ),
      activated: false,
      activationCancelled: false,
      moved: false,
      sourceEvent: event
    };
    this.activeDrag = drag;
    this.dragActivationTimer = setTimeout(() => {
      this.dragActivationTimer = null;
      this.activateDrag(drag);
    }, 350);
    event.preventDefault();
    this.changeDetectorRef.markForCheck();
  }

  protected preventTriggerContextMenu(event: Event): void {
    if (!this.canDrag) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
  }

  private activateDrag(drag: NonNullable<AppMenuComponent<TId, TContext>['activeDrag']>): void {
    if (this.activeDrag !== drag || drag.activationCancelled || drag.activated) {
      return;
    }
    drag.activated = true;
    this.emitDragState('start', drag.sourceEvent, drag, this.internalDragPosition);
    this.changeDetectorRef.markForCheck();
  }

  private emitDragState(
    phase: AppMenuDragPhase,
    event: PointerEvent,
    drag: NonNullable<AppMenuComponent<TId, TContext>['activeDrag']>,
    position: AppMenuDragPosition
  ): void {
    this.dragStateChange.emit({
      phase,
      position,
      clientX: event.clientX,
      clientY: event.clientY,
      centerX: drag.baseRect.left + position.x + (drag.baseRect.width / 2),
      centerY: drag.baseRect.top + position.y + (drag.baseRect.height / 2),
      pointerId: drag.pointerId,
      pointerType: drag.pointerType,
      moved: drag.moved,
      sourceEvent: event
    });
  }

  private clearDragActivationTimer(): void {
    if (!this.dragActivationTimer) {
      return;
    }
    clearTimeout(this.dragActivationTimer);
    this.dragActivationTimer = null;
  }

  private suppressNextTriggerAction(): void {
    this.suppressNextTriggerClick = true;
    if (this.suppressClickTimer) {
      clearTimeout(this.suppressClickTimer);
    }
    this.suppressClickTimer = setTimeout(() => {
      this.suppressNextTriggerClick = false;
      this.suppressClickTimer = null;
    });
  }

  private clampDragPositionToViewport(): void {
    if (!this.canDrag || typeof window === 'undefined') {
      return;
    }
    const currentPosition = this.internalDragPosition;
    const rect = this.hostRef.nativeElement.getBoundingClientRect();
    const baseRect = new DOMRect(
      rect.left - currentPosition.x,
      rect.top - currentPosition.y,
      rect.width,
      rect.height
    );
    const nextPosition = this.clampDragPosition(currentPosition, baseRect);
    if (nextPosition.x === currentPosition.x && nextPosition.y === currentPosition.y) {
      return;
    }
    this.internalDragPosition = nextPosition;
    this.dragPositionChange.emit(nextPosition);
    this.changeDetectorRef.markForCheck();
  }

  private clampDragPosition(
    position: AppMenuDragPosition,
    baseRect: DOMRect
  ): AppMenuDragPosition {
    if (typeof window === 'undefined') {
      return position;
    }
    const margin = APP_MENU_MARGIN_PX;
    return {
      x: Math.round(Math.min(
        window.innerWidth - margin - baseRect.right,
        Math.max(margin - baseRect.left, position.x)
      )),
      y: Math.round(Math.min(
        window.innerHeight - margin - baseRect.bottom,
        Math.max(margin - baseRect.top, position.y)
      ))
    };
  }

  private normalizedDragPosition(
    value: AppMenuDragPosition | null | undefined
  ): AppMenuDragPosition {
    const x = Number(value?.x);
    const y = Number(value?.y);
    return {
      x: Number.isFinite(x) ? Math.round(x) : 0,
      y: Number.isFinite(y) ? Math.round(y) : 0
    };
  }

  protected closeFromBackdrop(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.setOpen(false);
  }

  protected selectActionRowItem(item: AppMenuItem<TId, TContext>, event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    if (this.isItemDisabled(item) || this.isPassiveItem(item)) {
      return;
    }
    if (this.hasNestedItems(item)) {
      if (this.open && this.activeBranchPath[0]?.id === item.id) {
        this.setOpen(false);
        return;
      }
      this.activeBranchPath = [item];
      this.syncActiveTabsGroup();
      this.setOpen(true);
      return;
    }
    if (this.openActionRowHref(item, event)) {
      return;
    }
    const controlValue = this.selectControlItem(item);
    this.itemSelect.emit({
      id: item.id,
      item,
      context: item.context,
      sourceEvent: event,
      value: item.value,
      controlValue,
      action: 'select'
    });
    this.setOpen(false);
  }

  private openActionRowHref(item: AppMenuItem<TId, TContext>, event: Event): boolean {
    const href = this.itemHref(item);
    if (!href) {
      return false;
    }
    this.itemSelect.emit({
      id: item.id,
      item,
      context: item.context,
      sourceEvent: event,
      value: item.value,
      controlValue: this.currentControlEventValue(),
      action: 'select'
    });
    this.openHref(href, this.itemTarget(item), this.itemRel(item));
    if (this.shouldCloseOnSelect(item)) {
      this.setOpen(false);
    }
    return true;
  }

  private openHref(href: string, target: string | null, rel: string | null): void {
    if (typeof window === 'undefined') {
      return;
    }
    if (!target || target === '_self') {
      window.location.href = href;
      return;
    }
    window.open(href, target, rel || 'noopener,noreferrer');
  }

  protected selectBranchHeaderAction(item: AppMenuItem<TId, TContext>, event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    if (this.isItemDisabled(item) || this.isPassiveItem(item)) {
      return;
    }
    const controlValue = this.selectControlItem(item);
    this.itemSelect.emit({
      id: item.id,
      item,
      context: item.context,
      sourceEvent: event,
      value: item.value,
      controlValue,
      action: 'select'
    });
    if (item.closeOnSelect ?? this.closeOnSelect) {
      this.setOpen(false);
    }
  }

  protected selectItem(item: AppMenuItem<TId, TContext>, event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    if (this.isItemDisabled(item) || this.isPassiveItem(item)) {
      return;
    }
    if (this.shouldOpenItemBranch(item)) {
      this.activeBranchPath = [...this.activeBranchPath, item];
      this.tabsFilterText = '';
      this.syncActiveTabsGroup();
      return;
    }
    const controlValue = this.selectControlItem(item);
    const selectEvent: AppMenuItemSelectEvent<TId, TContext> = {
      id: item.id,
      item,
      context: item.context,
      sourceEvent: event,
      value: item.value,
      controlValue,
      action: 'select'
    };
    this.itemSelect.emit(selectEvent);
    if (this.shouldCloseOnSelect(item)) {
      this.setOpen(false);
    }
  }

  protected removeItem(item: AppMenuItem<TId, TContext>, event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    if (this.isItemDisabled(item) || this.isPassiveItem(item) || !this.isItemRemovable(item)) {
      return;
    }
    const closesEmptyBranch = this.activeBranchPath.length > 0
      && this.visibleSelectableListItems().length <= 1;
    const controlValue = this.removeControlItem(item);
    this.itemSelect.emit({
      id: item.id,
      item,
      context: item.context,
      sourceEvent: event,
      value: item.value,
      controlValue,
      action: 'remove'
    });
    if (closesEmptyBranch) {
      this.setOpen(false);
    }
  }

  protected updateRateItemValue(item: AppMenuItem<TId, TContext>, value: unknown): void {
    if (!this.isRateItem(item)) {
      return;
    }
    item.value = value;
  }

  protected selectRateItem(item: AppMenuItem<TId, TContext>, selection: number | { score: number; ratingSnapshot?: import('../../foundation/utils/rating').RatingSnapshot }): void {
    if (this.isItemDisabled(item) || this.isPassiveItem(item)) {
      return;
    }
    this.updateRateItemValue(item, typeof selection === 'number' ? selection : selection.score);
    const controlValue = this.selectControlItem(item);
    this.itemSelect.emit({
      id: item.id,
      item,
      context: item.context,
      sourceEvent: new Event('ratingScoreSelect'),
      ratingSnapshot: typeof selection === 'number' ? undefined : selection.ratingSnapshot,
      value: item.value,
      controlValue,
      action: 'select'
    });
    if (this.shouldCloseOnSelect(item)) {
      this.setOpen(false);
    }
  }

  protected selectLinkItem(item: AppMenuItem<TId, TContext>, event: Event): void {
    event.stopPropagation();
    if (this.isItemDisabled(item) || this.isPassiveItem(item) || this.shouldOpenItemBranch(item)) {
      event.preventDefault();
      return;
    }
    this.itemSelect.emit({
      id: item.id,
      item,
      context: item.context,
      sourceEvent: event,
      value: item.value,
      controlValue: this.currentControlEventValue(),
      action: 'select'
    });
    if (this.shouldCloseOnSelect(item)) {
      this.setOpen(false);
    }
  }

  protected closeActiveBranch(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.activeBranchPath = this.activeBranchPath.slice(0, -1);
    this.tabsFilterText = '';
    this.syncActiveTabsGroup();
  }

  protected isActionRowItemOpen(item: AppMenuItem<TId, TContext>): boolean {
    return this.open && this.activeBranchPath[0]?.id === item.id;
  }

  protected isSelectTriggerItem(item: AppMenuItem<TId, TContext>): boolean {
    return item.kind === 'select-trigger';
  }

  protected isLabeledActionRowItem(item: AppMenuItem<TId, TContext>, layout: AppMenuItemLayout, label: string): boolean {
    return this.isOnOffToggle(item)
      || layout === 'big'
      || (this.isSelectTriggerItem(item) && !(this.kind === 'inline' && item.compactOnMobile && this.isMobileViewport))
      || layout === 'pill'
      || (layout === 'action' && !!label);
  }

  protected isIconLayoutItem(item: AppMenuItem<TId, TContext>): boolean {
    return this.itemVisualLayout(item) === 'icon';
  }

  protected actionRowItemIcon(item: AppMenuItem<TId, TContext>, open: boolean, labelled: boolean, nested: boolean, active: boolean): string {
    if (open) {
      const openIcon = `${this.resolveLiveValue(item.closeIcon ?? item.openIcon) ?? ''}`.trim();
      if (openIcon) {
        return openIcon;
      }
      if (!labelled && nested) {
        return 'close';
      }
    }
    return this.itemIcon(item) || (this.isOnOffToggle(item)
      ? (active ? 'toggle_on' : 'toggle_off') : '');
  }

  private actionRowItemImageStack(item: AppMenuItem<TId, TContext>) {
    const stack = this.resolveLiveValue(item.imageStack);
    if (!Array.isArray(stack)) return [];
    const limit = Math.max(1, Math.trunc(Number(this.resolveLiveValue(item.imageStackMaxVisible)) || stack.length));
    return stack.slice(0, limit).map((image: AppMenuImageStackItem) => {
      const url = `${this.resolveLiveValue(image.imageUrl) ?? ''}`.trim();
      return {
        id: image.id, url,
        alt: url ? `${this.resolveLiveValue(image.imageAlt) ?? ''}`.trim() : '',
        fallback: url ? '' : `${this.resolveLiveValue(image.imageFallback) ?? ''}`.trim()
      };
    });
  }

  protected actionRowItemLabel(item: AppMenuItem<TId, TContext>, active?: boolean): string {
    return this.itemLabel(item) || (this.isOnOffToggle(item)
      ? ((active ?? this.isItemActive(item)) ? 'on' : 'off') : '');
  }

  protected actionView(item: AppMenuItem<TId, TContext>, atLimit: boolean, big: boolean) {
    const layout = this.itemVisualLayout(item);
    const active = this.isItemActive(item);
    const label = this.actionRowItemLabel(item, active);
    const labelled = this.isLabeledActionRowItem(item, layout, label);
    const open = this.isActionRowItemOpen(item);
    const nested = this.hasNestedItems(item);
    const progress = this.itemProgressState(item);
    const summary = big ? this.actionRowItemModelSummary(item) : null;
    const summaryCount = summary ? appMenuVisibleCounterLabel(summary.counter) : '';
    const count = this.itemCounterLabel(item);
    const key = count || summaryCount ? this.itemCounterKey(item) : '';
    const showImage = layout === 'image' || (!big && labelled && !!label);
    const image = showImage ? this.itemImageUrl(item) : '';
    return {
      layout, active, label, labelled, open, nested, progress, summaryCount, count, image,
      alt: image ? this.itemImageAlt(item, label) : '',
      fallback: showImage ? this.itemImageFallback(item, image, label) : '',
      stack: layout === 'image-stack' ? this.actionRowItemImageStack(item) : null,
      icon: this.actionRowItemIcon(item, open, labelled, nested, active),
      aria: this.itemAriaLabel(item) ?? (label || null),
      disabled: this.isItemDisabled(item, atLimit, active),
      detail: big ? summary?.label || this.itemDetail(item) || this.itemDescription(item) : '',
      onOff: this.isOnOffToggle(item),
      toggle: labelled && !big && this.showActionRowToggleIndicator(item),
      shape: progress ? this.itemProgressShape(item, labelled) : 'circle' as const,
      tone: progress ? this.itemProgressTone(item) : 'default' as const,
      durationMs: progress ? this.itemProgressDurationMs(item) : 0,
      pulse: !!count && this.isCounterPulsing(key),
      summaryPulse: !!summaryCount && this.isCounterPulsing(`${key}:summary`)
    };
  }

  protected itemProgressState(item: AppMenuItem<TId, TContext>): IndicatorState | null {
    const state = this.resolveLiveValue(item.progress?.state) ?? null;
    return state === 'idle' || state === 'inactive' ? null : state;
  }

  protected itemProgressTone(item: AppMenuItem<TId, TContext>): IndicatorTone {
    return this.resolveLiveValue(item.progress?.tone) ?? 'default';
  }

  protected itemProgressShape(item: AppMenuItem<TId, TContext>, labelled: boolean): IndicatorShape {
    return item.progress?.shape ?? (labelled ? 'button' : 'circle');
  }

  protected itemProgressDurationMs(item: AppMenuItem<TId, TContext>): number {
    const durationMs = Number(this.resolveLiveValue(item.progress?.durationMs));
    return Number.isFinite(durationMs) && durationMs > 0 ? durationMs : 3000;
  }

  protected get menuHeaderActions(): readonly AppMenuItem<TId, TContext>[] {
    return this.currentMenuModel()?.headerActions ?? [];
  }

  protected optionView(item: AppMenuItem<TId, TContext>, atLimit: boolean, group?: AppMenuGroup<TId, TContext>) {
    const selected = this.isItemActive(item);
    const checkedRole = CHECKED_ROLES[item.kind ?? 'action'];
    const label = this.itemLabel(item);
    const layout = this.itemVisualLayout(item);
    const count = this.itemCounterLabel(item);
    const list = !group;
    const tile = group && this.isInlineGridLayout;
    const image = list ? this.itemImageUrl(item) : '';
    const fallback = list ? this.itemImageFallback(item, image, label) : '';
    const nested = list && this.hasNestedItems(item);
    const href = list ? this.itemHref(item) : '';
    const removable = list && !href && this.isItemRemovable(item);
    const badge = list ? this.itemHeaderBadgeLabel(item) : '';
    return {
      item, selected, label, layout, count,
      gridColumn: tile ? this.itemGridColumn(item) : null,
      toggle: !list && !tile && this.showTabsItemToggle(item),
      role: checkedRole ?? 'menuitem', checked: checkedRole ? selected : null,
      disabled: this.isItemDisabled(item, atLimit, selected),
      description: this.itemDescription(item),
      aria: this.itemAriaLabel(item),
      pulse: !!count && this.isCounterPulsing(this.itemCounterKey(item, group)),
      image, fallback, nested, href, removable, badge,
      badgePulse: !!badge && this.isCounterPulsing(this.itemHeaderBadgeKey(item)),
      alt: image ? this.itemImageAlt(item, label) : '',
      icon: image || fallback || (tile && item.segments?.length) ? '' : this.itemIcon(item),
      detail: list ? this.itemDetail(item) : '',
      check: list && selected && !nested && this.showItemCheck(item),
      target: href ? this.itemTarget(item) : null,
      rel: href ? this.itemRel(item) : null,
      removeLabel: removable ? this.itemRemoveAriaLabel(item, label) : '',
      removeIcon: removable ? this.itemRemoveIcon(item) : ''
    };
  }

  protected groupLabel(group: AppMenuGroup<TId, TContext>): string {
    return `${this.resolveLiveValue(group.label) ?? ''}`.trim();
  }

  protected groupIcon(group: AppMenuGroup<TId, TContext>): string {
    return `${this.resolveLiveValue(group.icon) ?? ''}`.trim();
  }

  protected gridHeading(group: AppMenuGroup<TId, TContext>) {
    const label = this.groupLabel(group);
    const aria = `${this.resolveLiveValue(group.ariaLabel) ?? label}`.trim();
    return { label, aria: aria || null, icon: this.groupIcon(group) };
  }

  protected headerActionView(item: AppMenuItem<TId, TContext>, atLimit: boolean) {
    const label = this.itemLabel(item);
    const active = this.isItemActive(item);
    const aria = this.itemAriaLabel(item);
    return { label, active, aria, title: aria || label, icon: this.itemIcon(item),
      disabled: this.isItemDisabled(item, atLimit, active) };
  }

  protected groupItems(group: AppMenuGroup<TId, TContext>): readonly AppMenuItem<TId, TContext>[] {
    return group.items ?? [];
  }

  protected isTabsFilterable(): boolean {
    if (this.activeBranch) {
      return this.activeBranch?.filterable === true;
    }
    return this.currentTabbedModelLayout && this.filterable === true;
  }

  protected activeTabsGroup(groups = this.visibleTabsGroups): AppMenuGroup<TId, TContext> | null {
    if (groups.length === 0) {
      return null;
    }
    return groups.find(group => group.id === this.activeTabsGroupId)
      ?? this.defaultTabsGroup(groups);
  }

  protected selectTabsGroup(group: AppMenuGroup<TId, TContext>, event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.activeTabsGroupId = group.id;
  }

  protected updateTabsFilter(event: Event): void {
    const target = event.target as HTMLInputElement | null;
    this.tabsFilterText = `${target?.value ?? ''}`;
    this.syncActiveTabsGroup();
  }

  protected clearTabsFilter(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.tabsFilterText = '';
    this.syncActiveTabsGroup();
  }

  protected isTabsIconList(group: AppMenuGroup<TId, TContext> | null): boolean {
    if (!group) {
      return false;
    }
    const items = this.groupItems(group).filter(item => !this.isDivider(item) && !this.isSection(item));
    return items.length > 0 && items.every(item => this.isIconLayoutItem(item));
  }

  protected tabsView() {
    const groups = this.visibleTabsGroups;
    const active = this.activeTabsGroup(groups);
    const iconList = this.isTabsIconList(active);
    const id = active ? this.safeDomId(active.id) : '';
    // Counts include filtered-out choices. Index the source once for all tabs.
    const sources = groups.length > 1 && this.tabsFilterText
      ? new Map(this.tabsGroups.map(group => [group.id, group])) : null;
    const tabs = groups.length > 1 ? groups.map(group => {
      const key = group === active ? id : this.safeDomId(group.id);
      let count = 0;
      for (const item of this.groupItems(sources?.get(group.id) ?? group)) {
        if (this.isItemActive(item)) count++;
      }
      return { group, count, id: `app-menu-tab-${key}`, panel: `app-menu-tab-panel-${key}`,
        icon: this.groupIcon(group), label: this.groupLabel(group) };
    }) : [];
    return {
      active, headers: tabs, iconList,
      panel: `app-menu-tab-panel-${id}`, labelledBy: tabs.length ? `app-menu-tab-${id}` : null,
      columns: active && !iconList ? this.autoTabsColumnCount(active) : null,
      filterable: this.isTabsFilterable()
    };
  }

  private groupedDropdownItems(): readonly AppMenuItem<TId, TContext>[] {
    if (this.isInlineGridLayout || !this.hasMenuGroups) {
      return [];
    }
    return this.groupedMenuItems(this.menuGroups);
  }

  private groupedMenuItems(groups: readonly AppMenuGroup<TId, TContext>[]): readonly AppMenuItem<TId, TContext>[] {
    const items: AppMenuItem<TId, TContext>[] = [];
    for (const group of groups) {
      const groupItems = this.groupItems(group);
      if (groupItems.length === 0) {
        continue;
      }
      if (items.length > 0) {
        items.push({
          id: `${group.id}__divider` as TId,
          kind: 'divider'
        });
      }
      if (this.groupLabel(group) || this.groupIcon(group)) {
        items.push({
          id: `${group.id}__section` as TId,
          kind: 'section',
          label: group.label,
          icon: group.icon,
          palette: group.palette,
          headerActions: group.headerActions,
          ariaLabel: group.ariaLabel
        });
      }
      items.push(...groupItems);
    }
    return items;
  }

  protected itemVisualLayout(item: AppMenuItem<TId, TContext>): AppMenuItemLayout {
    if (this.kind === 'inline' && item.compactOnMobile && this.isMobileViewport) {
      return 'default';
    }
    return item.layout ?? 'default';
  }

  protected itemLabel(item: AppMenuItem<TId, TContext>): string {
    return `${this.resolveLiveValue(item.label) ?? ''}`.trim();
  }

  protected itemDescription(item: AppMenuItem<TId, TContext>): string {
    return `${this.resolveLiveValue(item.description) ?? ''}`.trim();
  }

  protected itemDetail(item: AppMenuItem<TId, TContext>): string {
    return `${this.resolveLiveValue(item.detail) ?? ''}`.trim();
  }

  protected itemIcon(item: AppMenuItem<TId, TContext>): string {
    return `${this.resolveLiveValue(item.icon) ?? ''}`.trim();
  }

  protected itemImageUrl(item: AppMenuItem<TId, TContext>): string {
    return `${this.resolveLiveValue(item.imageUrl) ?? ''}`.trim();
  }

  protected itemImageAlt(item: AppMenuItem<TId, TContext>, label: string): string {
    return `${this.resolveLiveValue(item.imageAlt) ?? label}`.trim();
  }

  private itemImageFallback(item: AppMenuItem<TId, TContext>, image: string, label: string): string {
    const configured = `${this.resolveLiveValue(item.imageFallback) ?? ''}`.trim();
    return configured || (image ? appMenuImageLabelFallback(label) : '');
  }

  protected hideImageFallback(event: Event): void {
    const image = event.currentTarget;
    if (!(image instanceof HTMLImageElement)) {
      return;
    }
    image.hidden = false;
    image.parentElement
      ?.querySelector<HTMLElement>('[data-app-menu-image-fallback]')
      ?.setAttribute('hidden', '');
  }

  protected itemGridColumn(item: AppMenuItem<TId, TContext>): string | null {
    const span = Math.max(1, Math.min(5, Math.trunc(Number(this.resolveLiveValue(item.span)) || 1)));
    return span > 1 ? `span ${span}` : null;
  }

  protected itemAriaLabel(item: AppMenuItem<TId, TContext>): string | null {
    const ariaLabel = `${this.resolveLiveValue(item.ariaLabel) ?? ''}`.trim();
    return ariaLabel ? this.translatedFilterText(ariaLabel) : null;
  }

  protected isItemActive(item: AppMenuItem<TId, TContext>): boolean {
    return this.resolveBoolean(item.active)
      || this.resolveBoolean(item.checked)
      || this.isControlItemSelected(item);
  }

  protected showItemCheck(item: AppMenuItem<TId, TContext>): boolean {
    const configured = this.resolveLiveValue(item.showCheck);
    return configured ?? !(item.kind === 'radio' && !this.currentTabbedModelLayout
      && (this.isDropdownListKind || this.isInlineRowLayout));
  }

  protected isToggleItem(item: AppMenuItem<TId, TContext>): boolean {
    return item.kind === 'toggle';
  }

  protected isOnOffToggle(item: AppMenuItem<TId, TContext>): boolean {
    return this.isToggleItem(item) && item.toggleStyle === 'on-off';
  }

  protected showActionRowToggleIndicator(item: AppMenuItem<TId, TContext>): boolean {
    return this.isToggleItem(item) && !this.isOnOffToggle(item) && this.resolveBoolean(item.showToggleIndicator);
  }

  protected showTabsItemToggle(item: AppMenuItem<TId, TContext>): boolean {
    return this.currentModelMaxSelected() !== 1 && (item.kind === 'checkbox' || item.kind === 'toggle');
  }

  protected isItemDisabled(item: AppMenuItem<TId, TContext>, atLimit?: boolean, active?: boolean): boolean {
    if (this.disabled || this.controlDisabled || this.resolveBoolean(item.disabled)) return true;
    return this.isMultiSelectItem(item) && (atLimit ?? this.selectionLimitReached()) && !(active ?? this.isItemActive(item));
  }

  protected isItemRemovable(item: AppMenuItem<TId, TContext>): boolean {
    return this.resolveBoolean(item.removable) && !this.isPassiveItem(item);
  }

  protected itemRemoveIcon(item: AppMenuItem<TId, TContext>): string {
    return `${this.resolveLiveValue(item.removeIcon) ?? 'close'}`.trim() || 'close';
  }

  protected itemRemoveAriaLabel(item: AppMenuItem<TId, TContext>, label: string): string {
    const configured = `${this.resolveLiveValue(item.removeAriaLabel) ?? ''}`.trim();
    if (configured) {
      return configured;
    }
    return label ? `Remove ${label}` : 'Remove item';
  }

  protected isPassiveItem(item: AppMenuItem<TId, TContext>): boolean {
    const kind = item.kind ?? 'action';
    return kind === 'divider' || kind === 'section';
  }

  protected isDivider(item: AppMenuItem<TId, TContext>): boolean {
    return item.kind === 'divider';
  }

  protected isSection(item: AppMenuItem<TId, TContext>): boolean {
    return item.kind === 'section';
  }

  protected isRateItem(item: AppMenuItem<TId, TContext>): boolean {
    return item.kind === 'rate';
  }

  protected rateView(item: AppMenuItem<TId, TContext>) {
    const disabled = this.isItemDisabled(item);
    const config: AppMenuRateConfig = {
      ...(item.rateConfig ?? {}),
      value: this.rateItemValue(item),
      readonly: disabled || (item.rateConfig?.readonly ?? false),
      dock: null
    };
    return { disabled, config };
  }

  private rateItemValue(item: AppMenuItem<TId, TContext>): number | null {
    const itemValue = Number(item.value);
    if (Number.isFinite(itemValue)) {
      return itemValue;
    }
    const configuredValue = Number(item.rateConfig?.value);
    return Number.isFinite(configuredValue) ? configuredValue : null;
  }

  protected isBranch(item: AppMenuItem<TId, TContext>): boolean {
    return item.kind === 'branch';
  }

  protected hasNestedItems(item: AppMenuItem<TId, TContext>): boolean {
    return this.itemChildItems(item).length > 0 || this.itemMenuGroups(item).length > 0;
  }

  protected shouldOpenItemBranch(item: AppMenuItem<TId, TContext>): boolean {
    return !this.isInlineGridLayout && this.hasNestedItems(item);
  }

  private shouldCloseOnSelect(item: AppMenuItem<TId, TContext>): boolean {
    if (item.closeOnSelect !== null && item.closeOnSelect !== undefined) {
      return item.closeOnSelect;
    }
    if (this.currentTabbedModelLayout && this.isIconLayoutItem(item)) {
      return this.closeOnSelect;
    }
    return this.currentTabbedModelLayout ? false : this.closeOnSelect;
  }

  private syncActiveTabsGroup(): void {
    if (!this.currentTabbedModelLayout || this.tabsGroups.length === 0) {
      return;
    }
    const groups = this.visibleTabsGroups;
    if (groups.length === 0) {
      this.activeTabsGroupId = null;
      return;
    }
    const currentGroup = groups.find(group => group.id === this.activeTabsGroupId);
    const activeGroup = this.activeTabsSelectedGroup(groups);
    this.activeTabsGroupId = (currentGroup ?? activeGroup ?? groups[0] ?? null)?.id ?? null;
  }

  private syncOpenPanelState(): void {
    if (!this.open || this.usesInlinePanel || this.isCustomTriggerAction) {
      return;
    }
    if (this.activeBranchPath.length > 0) {
      if (!this.activeBranch) {
        this.setOpen(false);
        return;
      }
      if (this.currentTabbedModelLayout) {
        if (this.tabsGroups.length === 0) {
          this.setOpen(false);
        }
        return;
      }
      if (this.visibleSelectableListItems().length === 0) {
        this.setOpen(false);
      }
      return;
    }
    if (this.isInlineRowLayout) {
      this.setOpen(false);
      return;
    }
    if (this.isDropdownListKind && !this.isTabbedModelLayout && this.visibleSelectableListItems().length === 0) {
      this.setOpen(false);
    }
  }

  private visibleSelectableListItems(): readonly AppMenuItem<TId, TContext>[] {
    return this.visibleListItems.filter(item => !this.isPassiveItem(item));
  }

  private defaultTabsGroup(groups: readonly AppMenuGroup<TId, TContext>[] = this.visibleTabsGroups): AppMenuGroup<TId, TContext> | null {
    return this.activeTabsSelectedGroup(groups) ?? groups[0] ?? null;
  }

  private activeTabsSelectedGroup(groups: readonly AppMenuGroup<TId, TContext>[] = this.tabsGroups): AppMenuGroup<TId, TContext> | null {
    return groups.find(group =>
      this.groupItems(group).some(item => this.isItemActive(item))
    ) ?? null;
  }

  private currentItemById(id: TId): AppMenuItem<TId, TContext> | null {
    return this.findItemById(this.actionRowItems, id);
  }

  private findItemById(items: readonly AppMenuItem<TId, TContext>[], id: TId): AppMenuItem<TId, TContext> | null {
    for (const item of items) {
      if (item.id === id) {
        return item;
      }
      const childMatch = this.findItemById(this.itemChildItems(item), id);
      if (childMatch) {
        return childMatch;
      }
      for (const group of this.itemMenuGroups(item)) {
        const modelMatch = this.findItemById(this.groupItems(group), id);
        if (modelMatch) {
          return modelMatch;
        }
      }
    }
    return null;
  }

  private itemMatchesFilter(item: AppMenuItem<TId, TContext>, query: string): boolean {
    return normalizedText(this.translatedFilterText(this.itemLabel(item))).includes(query)
      || normalizedText(this.translatedFilterText(this.itemIcon(item))).includes(query)
      || normalizedText(this.translatedFilterText(this.itemDescription(item))).includes(query)
      || normalizedText(this.translatedFilterText(this.itemDetail(item))).includes(query);
  }

  private translatedFilterText(value: string): string {
    this.i18n.revision();
    return this.i18n.translate(value);
  }

  private normalizedFilterText(): string {
    return normalizedText(this.tabsFilterText);
  }

  protected itemHref(item: AppMenuItem<TId, TContext>): string {
    return `${this.resolveLiveValue(item.href) ?? ''}`.trim();
  }

  protected itemTarget(item: AppMenuItem<TId, TContext>): string | null {
    const target = `${this.resolveLiveValue(item.target) ?? ''}`.trim();
    return target || null;
  }

  protected itemRel(item: AppMenuItem<TId, TContext>): string | null {
    const rel = `${this.resolveLiveValue(item.rel) ?? ''}`.trim();
    return rel || null;
  }

  protected segmentView(segment: AppMenuSegment) {
    return {
      label: `${this.resolveLiveValue(segment.label) ?? ''}`.trim(),
      description: `${this.resolveLiveValue(segment.description) ?? ''}`.trim(),
      icon: `${this.resolveLiveValue(segment.icon) ?? ''}`.trim()
    };
  }

  protected itemCounterLabel(item: AppMenuItem<TId, TContext>): string {
    return appMenuVisibleCounterLabel(this.itemCounter(item));
  }

  protected itemHeaderBadgeLabel(item: AppMenuItem<TId, TContext>): string {
    return appMenuVisibleCounterLabel(item.headerBadge);
  }

  protected itemCounterKey(item: AppMenuItem<TId, TContext>, group?: AppMenuGroup<TId, TContext>): string {
    const itemKey = `${item.kind ?? 'action'}:${item.id}`;
    return group ? `node:${group.id}:${itemKey}` : `item:${itemKey}`;
  }

  protected itemHeaderBadgeKey(item: AppMenuItem<TId, TContext>, group?: AppMenuGroup<TId, TContext>): string {
    return `${this.itemCounterKey(item, group)}:header-badge`;
  }

  private isCounterPulsing(key: string): boolean {
    return this.counterPulseTimers[key] !== undefined;
  }

  private setOpen(open: boolean): void {
    if (this.internalOpen === open) {
      return;
    }
    const opened = open && !this.internalOpen;
    this.internalOpen = open;
    if (!open) {
      this.activeBranchPath = [];
      this.tabsFilterText = '';
    } else if (opened) {
      this.restoreSelectedBranchPath();
      this.syncActiveTabsGroup();
    }
    this.syncNavigation();
    this.openChange.emit(open);
  }

  private syncNavigation(): void {
    const transient = this.open && !this.usesInlinePanel && !this.isBottomPanelMode;
    if (transient && !this.navigationToken) {
      this.navigationToken = this.overlayNavigation.register(() => {
        this.setOpen(false);
        this.changeDetectorRef.markForCheck();
      });
    } else if (!transient) {
      this.clearNavigation();
    }
  }

  private clearNavigation(): void {
    if (!this.navigationToken) return;
    this.overlayNavigation.unregister(this.navigationToken);
    this.navigationToken = null;
  }

  private restoreSelectedBranchPath(): void {
    if (!this.isSelectKind || this.currentTabbedModelLayout) {
      return;
    }
    this.activeBranchPath = this.selectedBranchPath(this.actionRowItems);
  }

  private selectedBranchPath(
    items: readonly AppMenuItem<TId, TContext>[]
  ): AppMenuItem<TId, TContext>[] {
    for (const item of items) {
      const children = this.branchListItems(item);
      if (children.length === 0) {
        continue;
      }
      const nestedPath = this.selectedBranchPath(children);
      if (nestedPath.length > 0 || children.some(child => this.isItemActive(child))) {
        return [item, ...nestedPath];
      }
    }
    return [];
  }

  private safeDomId(value: string): string {
    return `${value || 'group'}`.replace(/[^a-zA-Z0-9_-]+/g, '-');
  }

  private hostRect(): DOMRect | null {
    if (typeof window === 'undefined' || typeof this.hostRef.nativeElement.getBoundingClientRect !== 'function') {
      return null;
    }
    return this.hostRef.nativeElement.getBoundingClientRect();
  }

  private layoutBounds(): AppMenuBounds {
    const viewport = this.dispatcher.viewport() ?? appMenuViewport();
    if (typeof window === 'undefined') {
      return viewport;
    }
    return appMenuAncestorBounds(this.hostRef.nativeElement.parentElement, viewport,
      (element, style) => this.isMenuLayoutBoundary(element, style));
  }

  private isMenuLayoutBoundary(element: HTMLElement, style: CSSStyleDeclaration): boolean {
    const overflow = `${style.overflow} ${style.overflowX} ${style.overflowY}`;
    if (/(auto|scroll)/.test(overflow)) {
      return true;
    }
    if (
      element.classList.contains('ui-popup__panel--overflow-visible')
      || element.classList.contains('ui-popup__body--overflow')
    ) {
      return false;
    }
    const className = element.className.toString();
    if (/(ui-popup__panel|ui-popup__body|popup-body|scroll-area|popup-panel|app-popup-panel)/.test(className)) {
      return true;
    }
    if (/(hidden|clip)/.test(overflow)) {
      return element.scrollHeight > element.clientHeight || element.scrollWidth > element.clientWidth;
    }
    return false;
  }

  private panelHorizontalOverflow(
    align: 'start' | 'end',
    rect: DOMRect,
    bounds: { left: number; right: number },
    width: number
  ): number {
    const left = align === 'start' ? rect.left : rect.right - width;
    const right = left + width;
    return Math.max(0, bounds.left - left) + Math.max(0, right - bounds.right);
  }

  private estimatedPanelWidth(): number {
    if (this.currentTabbedModelLayout) {
      return this.tabsGroups.some(group => this.isTabsIconList(group))
        ? 360
        : 480;
    }
    return appMenuListWidth(this.visibleListItems);
  }

  private estimatedPanelHeight(): number {
    if (this.currentTabbedModelLayout) {
      const groups = this.visibleTabsGroups;
      const group = this.activeTabsGroup(groups);
      const itemCount = group
        ? this.groupItems(group).filter(item => !this.isDivider(item) && !this.isSection(item)).length
        : 0;
      const iconList = this.isTabsIconList(group);
      const filterHeight = this.isTabsFilterable() ? 46 : 0;
      const tabsHeight = groups.length > 1 ? 42 : 0;
      const rows = iconList
        ? Math.max(1, Math.ceil(Math.max(1, itemCount) / 8))
        : Math.max(1, Math.ceil(Math.max(1, itemCount) / 3));
      return Math.min(520, filterHeight + tabsHeight + rows * (iconList ? 42 : 46) + 36);
    }
    const hasTitle = Boolean(this.resolvedTitle);
    const items = this.visibleListItems;
    return appMenuListHeight(items.length, hasTitle, items.some(item => this.hasNestedItems(item)));
  }

  private syncCounterPulseState(): void {
    const visibleCounterKeys = new Set<string>();
    this.observeCounterPulse(this.triggerCounterKey, this.triggerCounter(), visibleCounterKeys);
    for (const action of this.menuHeaderActions) {
      this.observeItemCounterPulse(action, visibleCounterKeys);
    }
    for (const item of this.items) {
      this.observeItemCounterPulse(item, visibleCounterKeys);
    }
    for (const group of this.menuGroups) {
      for (const action of group.headerActions ?? []) {
        this.observeItemCounterPulse(action, visibleCounterKeys, group);
      }
      for (const item of this.groupItems(group)) {
        this.observeItemCounterPulse(item, visibleCounterKeys, group);
      }
    }
    for (const key of this.counterValueByKey.keys()) {
      if (!visibleCounterKeys.has(key)) {
        this.counterValueByKey.delete(key);
        this.clearCounterPulse(key);
      }
    }
  }

  private observeItemCounterPulse(
    item: AppMenuItem<TId, TContext>,
    visibleCounterKeys: Set<string>,
    group?: AppMenuGroup<TId, TContext>
  ): void {
    const fromValue = this.hasValueCounter(item.id);
    const counter = fromValue ? this.value?.[item.id] : item.counter;
    if (counter != null) {
      this.observeCounterPulse(this.itemCounterKey(item, group), counter, visibleCounterKeys, fromValue);
    }
    if (item.headerBadge != null) {
      this.observeCounterPulse(this.itemHeaderBadgeKey(item, group), item.headerBadge, visibleCounterKeys);
    }
    for (const action of item.headerActions ?? []) {
      this.observeItemCounterPulse(action, visibleCounterKeys, group);
    }
    for (const child of this.itemChildItems(item)) {
      this.observeItemCounterPulse(child, visibleCounterKeys, group);
    }
    for (const childGroup of this.itemMenuGroups(item)) {
      for (const action of childGroup.headerActions ?? []) {
        this.observeItemCounterPulse(action, visibleCounterKeys, childGroup);
      }
      for (const child of this.groupItems(childGroup)) {
        this.observeItemCounterPulse(child, visibleCounterKeys, childGroup);
      }
    }
  }

  private observeCounterPulse(
    key: string,
    counter: AppMenuCounter | AppMenuCounterValue | null | undefined,
    visibleCounterKeys: Set<string>,
    fromValue = false
  ): void {
    const config = appMenuCounterConfig(counter);
    if (!config) return;
    visibleCounterKeys.add(key);
    const value = this.resolveLiveValue(config.value);
    const nextSignature = typeof value === 'number' ? `number:${value}` : `text:${value ?? ''}`;
    const previousSignature = this.counterValueByKey.get(key);
    this.counterValueByKey.set(key, nextSignature);
    if (previousSignature === undefined || previousSignature === nextSignature) {
      return;
    }
    if (fromValue || typeof config.value === 'function') {
      this.pulseCounter(key);
    } else {
      this.clearCounterPulse(key);
    }
  }

  private pulseCounter(key: string): void {
    this.clearCounterPulse(key);
    this.counterPulseTimers[key] = setTimeout(() => {
      delete this.counterPulseTimers[key];
      this.changeDetectorRef.markForCheck();
    }, AppMenuComponent.COUNTER_PULSE_DURATION_MS);
  }

  private clearCounterPulse(key: string): void {
    const timerId = this.counterPulseTimers[key];
    if (timerId === undefined) return;
    clearTimeout(timerId);
    delete this.counterPulseTimers[key];
  }

  protected override modelSummary(): AppMenuModelSummaryResult {
    return appMenuModelSummary(this.model, this.controlAttached ? { value: this.controlValue } : null);
  }

  private actionRowItemModelSummary(item: AppMenuItem<TId, TContext>): AppMenuModelSummaryResult {
    return appMenuModelSummary(item.model);
  }

  private currentControlEventValue(): unknown {
    return this.controlAttached ? this.controlValue : undefined;
  }

  // Check once per rendered menu. Event handlers independently recheck the
  // current selection before committing an action.
  protected selectionLimitReached(): boolean {
    const max = this.currentModelMaxSelected();
    if (max === null || max === 1) return false;
    if (this.controlAttached) {
      const value = this.controlValue;
      const count = Array.isArray(value) ? value.length : value == null || value === '' ? 0 : 1;
      return count >= max;
    }
    if (max === 0) return true;
    let count = 0;
    for (const item of this.currentRenderedItems()) {
      if (this.isMultiSelectItem(item) && this.isItemActive(item) && ++count >= max) return true;
    }
    return false;
  }

  private currentModelMaxSelected(): number | null {
    const rawMaxSelected = this.currentMenuModel()?.maxSelected;
    if (rawMaxSelected === null || rawMaxSelected === undefined) {
      return null;
    }
    return Math.max(0, Math.trunc(Number(rawMaxSelected)) || 0);
  }

  protected autoTabsColumnCount(group: AppMenuGroup<TId, TContext>): number | null {
    const items = this.groupItems(group).filter(item => !this.isDivider(item) && !this.isSection(item));
    if (items.length <= 1) {
      return null;
    }
    const candidates = this.tabsColumnCandidates(items.length);
    if (candidates.length === 0) {
      return null;
    }
    const width = this.tabsItemsWidth();
    if (width <= 0) {
      return null;
    }
    if (this.isMobileViewport && candidates.includes(2)) {
      return 2;
    }
    if (items.length <= 4 && width >= 420) {
      return items.length;
    }
    const totalLabelChars = items.reduce((total, item) => total + this.itemLabel(item).length, 0);
    const averageLabelChars = totalLabelChars / items.length;
    const hasIcons = items.some(item => this.itemIcon(item).length > 0);
    const hasToggles = items.some(item => this.showTabsItemToggle(item));
    const estimatedItemWidth = 38
      + (averageLabelChars * 4.1)
      + (hasIcons ? 20 : 0)
      + (hasToggles ? 34 : 0);
    const gap = 6;
    for (const columns of candidates) {
      const availableItemWidth = (width - (gap * Math.max(0, columns - 1))) / columns;
      if (availableItemWidth >= estimatedItemWidth) {
        return columns;
      }
    }
    return null;
  }

  private tabsColumnCandidates(itemCount: number): number[] {
    if (itemCount === 2) {
      return [2];
    }
    if (itemCount === 3) {
      return [3];
    }
    if (itemCount === 4) {
      return [4, 2];
    }
    if (itemCount === 6) {
      return [3, 2];
    }
    if (itemCount % 4 === 0) {
      return [4, 2];
    }
    if (itemCount % 3 === 0) {
      return [3];
    }
    return [];
  }

  private tabsItemsWidth(): number {
    const host = this.hostRef.nativeElement;
    const panel = host.querySelector('.app-menu__tabs-panel') as HTMLElement | null;
    const width = panel?.getBoundingClientRect().width ?? host.getBoundingClientRect().width;
    return Number.isFinite(width) ? width : 0;
  }

  private currentMenuModel(): AppMenuModel<TId, TContext> | null {
    if (this.activeBranch) {
      return this.activeBranch.model ?? null;
    }
    return this.model;
  }

  private hasCompactDensity(model: AppMenuModel<TId, TContext> | null | undefined): boolean {
    return model?.density === 'compact';
  }

  private currentRenderedItems(): readonly AppMenuItem<TId, TContext>[] {
    if (this.currentTabbedModelLayout && this.tabsGroups.length > 0) {
      return this.tabsGroups.flatMap(group => this.groupItems(group));
    }
    if (this.isInlineRowLayout) {
      return this.actionRowItems;
    }
    return this.visibleListItems;
  }

  private isMultiSelectItem(item: AppMenuItem<TId, TContext>): boolean {
    return item.kind === 'checkbox' || item.kind === 'toggle';
  }

  private branchListItems(item: AppMenuItem<TId, TContext>): readonly AppMenuItem<TId, TContext>[] {
    const childItems = this.itemChildItems(item);
    if (childItems.length > 0) {
      return childItems;
    }
    return this.groupedMenuItems(this.itemMenuGroups(item));
  }

  private itemChildItems(item: AppMenuItem<TId, TContext>): readonly AppMenuItem<TId, TContext>[] {
    return item.items ?? [];
  }

  private itemMenuGroups(item: AppMenuItem<TId, TContext>): readonly AppMenuGroup<TId, TContext>[] {
    return item.model?.groups ?? [];
  }

  private selectControlItem(item: AppMenuItem<TId, TContext>): unknown {
    if (!this.controlAttached || this.disabled || this.controlDisabled || this.isPassiveItem(item)) {
      return undefined;
    }
    this.markControlTouched();
    const nextValue = this.nextControlValueForItem(item);
    this.setControlValue(nextValue);
    return this.controlValue;
  }

  private removeControlItem(item: AppMenuItem<TId, TContext>): unknown {
    if (!this.controlAttached || this.disabled || this.controlDisabled || this.isPassiveItem(item)) {
      return this.currentControlEventValue();
    }
    this.markControlTouched();
    const itemValue = this.itemControlValue(item);
    if (Array.isArray(this.controlValue)) {
      this.setControlValue(this.controlValue.filter(value => !this.controlValuesEqual(value, itemValue)));
      return this.controlValue;
    }
    if (this.controlValuesEqual(this.controlValue, itemValue)) {
      this.setControlValue(null);
    }
    return this.controlValue;
  }

  private nextControlValueForItem(item: AppMenuItem<TId, TContext>): unknown {
    const itemValue = this.itemControlValue(item);
    switch (item.kind ?? 'action') {
      case 'checkbox':
      case 'toggle':
        if (this.currentModelMaxSelected() === 1) {
          return this.isControlItemSelected(item) ? [] : [itemValue];
        }
        return this.toggleControlArrayValue(itemValue);
      default:
        return itemValue;
    }
  }

  private itemControlValue(item: AppMenuItem<TId, TContext>): unknown {
    return item.value !== undefined ? item.value : item.id;
  }

  private toggleControlArrayValue(itemValue: unknown): unknown[] {
    const values = Array.isArray(this.controlValue)
      ? [...this.controlValue]
      : this.controlValue === null || this.controlValue === undefined
        ? []
        : [this.controlValue];
    const existingIndex = values.findIndex(value => this.controlValuesEqual(value, itemValue));
    if (existingIndex >= 0) {
      values.splice(existingIndex, 1);
      return values;
    }
    return [...values, itemValue];
  }

  private setControlValue(value: unknown): void {
    if (this.controlValuesEqual(this.controlValue, value)) {
      return;
    }
    this.controlValue = value;
    this.onControlChange(value);
    this.changeDetectorRef.markForCheck();
  }

  private markControlTouched(): void {
    this.onControlTouched();
  }

  private isControlItemSelected(item: AppMenuItem<TId, TContext>): boolean {
    return this.controlAttached && !this.isPassiveItem(item)
      && appMenuItemSelectedByValue(item, this.controlValue, this.model?.valueKey);
  }

  private controlValuesEqual(first: unknown, second: unknown): boolean {
    return appMenuValuesEqual(first, second, this.model?.valueKey);
  }

  private itemCounter(item: AppMenuItem<TId, TContext>): AppMenuCounter | AppMenuCounterValue | null | undefined {
    if (this.hasValueCounter(item.id)) {
      return this.value?.[item.id];
    }
    return item.counter ?? null;
  }

  private hasValueCounter(id: TId): boolean {
    return !!this.value && Object.prototype.hasOwnProperty.call(this.value, id);
  }
}
