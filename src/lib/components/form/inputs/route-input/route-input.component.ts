import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  Input,
  OnDestroy,
  Type,
  computed,
  effect,
  forwardRef,
  inject,
  untracked
} from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';

import { I18nPipe } from '@fssrepository/myscoutee-components/foundation';
import {
  RouteInputEditorStore,
  type RouteInputEditorActionRequest,
  type RouteInputEditorState
} from './route-input-editor.store';

export type RouteInputConfigValue<TValue> = TValue | (() => TValue);

export interface RouteInputConfig {
  title?: RouteInputConfigValue<string>;
  stopCountLabel?: (count: number) => string;
  mapAriaLabel?: RouteInputConfigValue<string>;
  subtitle?: RouteInputConfigValue<string>;
  openLabel?: RouteInputConfigValue<string>;
  emptyLabel?: RouteInputConfigValue<string>;
  readOnlyEmptyLabel?: RouteInputConfigValue<string>;
  popupTitle?: RouteInputConfigValue<string>;
  popupSubtitle?: RouteInputConfigValue<string>;
  enabled?: RouteInputConfigValue<boolean | null>;
  editable?: RouteInputConfigValue<boolean | null>;
  parentZIndex?: RouteInputConfigValue<number | null>;
  onEnabledChange?: (enabled: boolean) => void;
}

@Component({
  selector: 'app-route-input',
  standalone: true,
  imports: [
    CommonModule,
    MatIconModule, I18nPipe
  ],
  templateUrl: './route-input.component.html',
  styleUrl: './route-input.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [
    RouteInputEditorStore,
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => RouteInputComponent),
      multi: true
    }
  ]
})
export class RouteInputComponent implements ControlValueAccessor, OnDestroy {
  private static ownerSequence = 0;

  @Input() readOnly = false;
  @Input() disabled = false;
  @Input() config: RouteInputConfig = {};

  protected routes: string[] = [];
  protected saving = false;
  protected error = '';

  private readonly cdr = inject(ChangeDetectorRef);
  private readonly formFlowPopupStore = inject(RouteInputEditorStore);
  private readonly ownerId = this.nextOwnerId();

  protected readonly routeEditorOutletInputs = computed(() => {
    const editor = this.formFlowPopupStore.routeInputEditorRef();
    return {
      editor: editor?.ownerId === this.ownerId ? editor : null
    };
  });

  private rowIdSequence = 0;
  private controlDisabled = false;
  private workingRoutes: string[] = [];
  private routeRowIds: string[] = [];
  private onModelChange: (value: string[]) => void = () => {};
  private onModelTouched: () => void = () => {};
  private lastRouteEditorActionRequestId = 0;
  private readonly destroyEffects: Array<{ destroy: () => void }> = [];

  constructor() {
    this.destroyEffects.push(
      effect(() => {
        if (this.routeEditorIsOpen()) {
          void this.formFlowPopupStore.ensureRouteInputEditorLoaded();
        }
      }),
      effect(() => {
        const request = this.formFlowPopupStore.routeInputEditorActionRequest();
        if (!request || request.requestId <= this.lastRouteEditorActionRequestId) {
          return;
        }
        this.lastRouteEditorActionRequestId = request.requestId;
        untracked(() => this.handleRouteEditorActionRequest(request));
      })
    );
  }

  ngOnDestroy(): void {
    this.destroyEffects.forEach(item => item.destroy());
    if (this.routeEditorIsOpen()) {
      this.formFlowPopupStore.closeRouteInputEditor(this.ownerId);
    }
  }

  writeValue(value: readonly string[] | null | undefined): void {
    this.routes = this.normalizeRoutes(value);
    if (this.routeEditorIsOpen() && !this.saving) {
      this.resetWorkingRoutes();
      this.updateEditorState();
    }
    this.cdr.markForCheck();
  }

  registerOnChange(fn: (value: string[]) => void): void {
    this.onModelChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onModelTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.controlDisabled = isDisabled;
    this.cdr.markForCheck();
  }

  protected lockedForEdit(): boolean {
    return this.readOnly || this.disabled || this.controlDisabled || this.editable() === false;
  }

  protected routeView() {
    const locked = this.lockedForEdit();
    const enabled = this.routeEnabled();
    const count = this.routes.length;
    const showStops = enabled && count > 0;
    const config = this.config;
    return {
      locked, enabled, showStops,
      title: this.resolveConfigValue(config.title, 'route'),
      subtitle: locked ? '' : this.resolveConfigValue(config.subtitle, 'Set the stops for this route.'),
      openLabel: locked ? '' : this.resolveConfigValue(config.openLabel, 'route.setup.open.action'),
      mapAriaLabel: showStops ? this.resolveConfigValue(config.mapAriaLabel, 'route.map.open.aria') : '',
      stopCount: showStops ? config.stopCountLabel?.(count) ?? `${count} ${count === 1 ? 'stop' : 'stops'}` : '',
      emptyLabel: showStops ? '' : this.resolveConfigValue(
        locked ? config.readOnlyEmptyLabel : config.emptyLabel, 'route.empty.description')
    };
  }

  protected routeEnabled(): boolean {
    return this.resolveConfigValue(this.config.enabled, this.routes.length > 0) === true;
  }

  protected toggleRouteEnabled(event?: Event): void {
    event?.preventDefault();
    event?.stopPropagation();
    if (this.lockedForEdit() || this.saving) {
      return;
    }
    this.config.onEnabledChange?.(!this.routeEnabled());
    this.onModelTouched();
    this.cdr.markForCheck();
  }

  protected openRoutePopup(event?: Event): void {
    event?.preventDefault();
    event?.stopPropagation();
    if (this.lockedForEdit()) {
      return;
    }
    this.resetWorkingRoutes();
    this.error = '';
    this.formFlowPopupStore.openRouteInputEditor(this.buildEditorState());
    this.onModelTouched();
    this.cdr.markForCheck();
  }

  private closeRoutePopup(event?: Event): void {
    event?.preventDefault();
    event?.stopPropagation();
    if (this.saving) {
      return;
    }
    this.formFlowPopupStore.closeRouteInputEditor(this.ownerId);
    this.error = '';
    this.cdr.markForCheck();
  }

  private replaceRouteDraft(routes: readonly string[], routeRowIds: readonly string[], event?: Event): void {
    event?.preventDefault();
    event?.stopPropagation();
    if (this.lockedForEdit() || this.saving) {
      return;
    }
    const nextRoutes = routes.length > 0 ? [...routes] : [''];
    const nextRowIds = nextRoutes.map((_route, index) => routeRowIds[index] ?? this.nextRouteRowId());
    this.workingRoutes = nextRoutes;
    this.routeRowIds = nextRowIds;
    if (this.workingRoutes.length === 0) {
      this.workingRoutes = [''];
      this.routeRowIds = [this.nextRouteRowId()];
    }
    this.error = '';
    this.updateEditorState();
    this.cdr.markForCheck();
  }

  private canSaveRoute(): boolean {
    if (this.lockedForEdit() || this.saving) {
      return false;
    }
    return !this.routesEqual(this.normalizeRoutes(this.workingRoutes), this.routes);
  }

  private saveRoute(routes: readonly string[], routeRowIds: readonly string[], event?: Event): void {
    event?.preventDefault();
    event?.stopPropagation();
    this.replaceRouteDraft(routes, routeRowIds);
    if (!this.canSaveRoute()) {
      return;
    }
    const normalized = this.normalizeRoutes(this.workingRoutes);
    this.routes = normalized;
    this.formFlowPopupStore.closeRouteInputEditor(this.ownerId);
    this.emitRoutes();
    this.cdr.markForCheck();
  }

  protected openRouteMap(event?: Event): void {
    event?.preventDefault();
    event?.stopPropagation();
    this.formFlowPopupStore.openGoogleMapsDirections([...this.routes]);
  }

  private resetWorkingRoutes(): void {
    const routes = this.routes.length > 0 ? [...this.routes] : [''];
    this.workingRoutes = routes;
    this.routeRowIds = routes.map(() => this.nextRouteRowId());
  }

  private emitRoutes(): void {
    const nextRoutes = [...this.routes];
    this.onModelChange(nextRoutes);
    this.onModelTouched();
  }

  private normalizeRoutes(routes: readonly string[] | null | undefined): string[] {
    return (routes ?? [])
      .map(stop => `${stop ?? ''}`.trim())
      .filter(stop => stop.length > 0);
  }

  private routesEqual(left: readonly string[], right: readonly string[]): boolean {
    if (left.length !== right.length) {
      return false;
    }
    return left.every((stop, index) => stop === right[index]);
  }

  private editable(): boolean {
    return this.resolveConfigValue(this.config.editable, true) !== false;
  }

  private nextOwnerId(): string {
    RouteInputComponent.ownerSequence += 1;
    return `route-input-${Date.now()}-${RouteInputComponent.ownerSequence}`;
  }

  private nextRouteRowId(): string {
    this.rowIdSequence += 1;
    return `route-input-stop-${Date.now()}-${this.rowIdSequence}`;
  }

  private routeEditorIsOpen(): boolean {
    return this.formFlowPopupStore.routeInputEditorRef()?.ownerId === this.ownerId;
  }

  private buildEditorState(): RouteInputEditorState {
    return {
      ownerId: this.ownerId,
      title: this.resolveConfigValue(this.config.popupTitle, 'Route Setup'),
      subtitle: this.resolveConfigValue(this.config.popupSubtitle, 'Set the stops for this route.'),
      zIndex: this.routePopupZIndex(),
      routes: [...this.workingRoutes],
      routeRowIds: [...this.routeRowIds],
      saving: this.saving,
      error: this.error || null,
      canSave: this.canSaveRoute(),
      readOnly: this.lockedForEdit()
    };
  }

  private updateEditorState(): void {
    if (!this.routeEditorIsOpen()) {
      return;
    }
    this.formFlowPopupStore.updateRouteInputEditor(this.buildEditorState());
  }

  private routePopupZIndex(): number {
    const parentZIndex = Number(this.resolveConfigValue(this.config.parentZIndex, null));
    return Number.isFinite(parentZIndex) && parentZIndex > 0
      ? Math.trunc(parentZIndex) + 100
      : 12600;
  }

  protected readonly routeEditorComponent = computed<Type<unknown> | null>(() =>
    this.routeEditorOutletInputs().editor ? this.formFlowPopupStore.routeInputEditorComponent() : null
  );

  private handleRouteEditorActionRequest(request: RouteInputEditorActionRequest): void {
    if (request.ownerId !== this.ownerId) {
      return;
    }
    switch (request.kind) {
      case 'close':
        this.closeRoutePopup(request.event);
        return;
      case 'save':
        this.saveRoute(request.routes, request.routeRowIds, request.event);
        return;
    }
  }

  private resolveConfigValue<TValue>(value: RouteInputConfigValue<TValue> | undefined, fallback: TValue): TValue {
    if (typeof value === 'function') {
      return (value as () => TValue)();
    }
    return value ?? fallback;
  }
}
