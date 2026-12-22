import { isMobileViewport } from '@fssrepository/myscoutee-components/foundation';
import { UI_TRANSLATIONS } from '@fssrepository/myscoutee-components/foundation';
import { FORM_FLOW_CONTROLS, FORM_FLOW_BUILTIN_CONTROLS } from '@fssrepository/myscoutee-components/core';
import { type FormFlowControlContext } from '@fssrepository/myscoutee-components/core';
import { FormFlowControlDirective } from '@fssrepository/myscoutee-components/core';
import { TextCardsInputComponent, type TextCardsConfig } from '@fssrepository/myscoutee-components/core';
import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  Injector,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
  ViewChild,
  afterEveryRender,
  forwardRef,
  inject
} from '@angular/core';
import { ControlValueAccessor, FormsModule, NG_VALUE_ACCESSOR } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';

import {
  AppMenuComponent, appMenuItemSelectedByValue, appMenuResolveLiveValue, resolveAppMenu, visitAppMenuItems
} from '@fssrepository/myscoutee-components/core';
import type {
  AppMenuItem,
  AppMenuItemSelectEvent,
  AppMenuTrigger
} from '@fssrepository/myscoutee-components/core';
import { ImageGalleryComponent } from '../../image-gallery/image-gallery.component';
import { ImageCarouselComponent } from '../../image-carousel/image-carousel.component';
import { IndicatorComponent } from '@fssrepository/myscoutee-components/core';
import { ImageCardComponent } from '@fssrepository/myscoutee-components/cards';
import { InfoCardComponent } from '@fssrepository/myscoutee-components/core';
import { UiTaskScheduler } from '@fssrepository/myscoutee-components/core';
import { scheduleAfterPaint } from '@fssrepository/myscoutee-components/core';
import { DateInputComponent, type DateInputModel, type DateInputValue } from '@fssrepository/myscoutee-components/date';
import { LinkInputComponent, type LinkInputConfig } from '@fssrepository/myscoutee-components/core';
import { LocationInputComponent, type LocationInputConfig } from '@fssrepository/myscoutee-components/core';
import type {
  FormFlowActionEvent,
  FormFlowControlModel,
  FormFlowImageCarouselControlConfig,
  FormFlowMenuControlConfig,
  FormFlowModel,
  FormFlowPushEvent,
  FormFlowSaveEvent,
  FormFlowStepModel
} from '@fssrepository/myscoutee-components/core';
import {
  formFlowCompletionPercent,
  formFlowIsControlMissingRequired
} from '@fssrepository/myscoutee-components/core';
import { formFlowControlValue, formFlowCsvStringArrayValue, formFlowNormalizePath, formFlowReadPath } from './form-flow.utils';
import { I18nPipe } from '@fssrepository/myscoutee-components/foundation';
import { LazyBgImageDirective } from '@fssrepository/myscoutee-components/core';

interface FormFlowSelectedMenuItem {
  item: AppMenuItem<string, unknown>;
  groupPalette?: AppMenuItem<string, unknown>['palette'];
}

@Component({
  selector: 'app-form-flow',
  standalone: true,
  imports: [
    CommonModule,
    FormFlowControlDirective,
    TextCardsInputComponent,
    FormsModule,
    MatIconModule,
    AppMenuComponent,
    DateInputComponent,
    LinkInputComponent,
    LocationInputComponent,
    ImageCarouselComponent,
    ImageGalleryComponent,
    IndicatorComponent,
    ImageCardComponent,
    InfoCardComponent,
    LazyBgImageDirective,
    I18nPipe
  ],
  templateUrl: './form-flow.component.html',
  styleUrl: './form-flow.component.scss',
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => FormFlowComponent),
      multi: true
    }
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class FormFlowComponent implements ControlValueAccessor, OnChanges, OnDestroy {
  private readonly i18n = inject(UI_TRANSLATIONS);

  private static readonly HORIZONTAL_SWIPE_THRESHOLD_PX = 8;
  private static nextInstanceId = 0;
  protected readonly controlIdPrefix = `form-flow-${++FormFlowComponent.nextInstanceId}`;

  @ViewChild('flowViewport')
  private flowViewportRef?: ElementRef<HTMLDivElement>;

  private readonly providedControls = inject(FORM_FLOW_CONTROLS);
  protected readonly customControls = {...this.providedControls,
    renderers: {...FORM_FLOW_BUILTIN_CONTROLS, ...this.providedControls.renderers}};
  protected readonly controlInjector = Injector.create({providers: this.customControls.providers ?? [], parent: inject(Injector)});
  private readonly cdr = inject(ChangeDetectorRef);
  private phase: 'loader' | 'controls' | 'ready' = 'loader';
  private cancelPreparation: (() => void) | null = null;

  @Input() model: FormFlowModel | null = null;
  @Input() loading = false;
  @Input() saving = false;
  @Input() disabled = false;

  @Output() readonly save = new EventEmitter<FormFlowSaveEvent>();
  @Output() readonly action = new EventEmitter<FormFlowActionEvent>();
  @Output() readonly percent = new EventEmitter<number>();

  protected fieldSteps: ReturnType<FormFlowComponent['prepareStep']>[] = [];
  protected pageIndex = 0;
  protected isMobileViewport = isMobileViewport();
  private pendingPageIndex: number | null = null;
  private viewportSyncVersion = 0;
  protected controlDisabled = false;
  private formValue: unknown = {};
  private readonly emptyStringArray: readonly string[] = [];
  private readonly stringArrayValueCache = new WeakMap<readonly unknown[], readonly string[]>();
  private readonly csvStringArrayValueCache = new Map<string, readonly string[]>();
  private readonly menuTriggerCache = new WeakMap<FormFlowControlModel, { signature: string; trigger: AppMenuTrigger | null }>();
  private onControlChange: (value: unknown) => void = () => undefined;
  private onControlTouched: () => void = () => undefined;
  private viewportScrollLockTargetIndex: number | null = null;
  private viewportScrollLockTimer: ReturnType<typeof setTimeout> | null = null;
  private touchStartX: number | null = null;
  private touchStartY: number | null = null;
  private lastEmittedPercent: number | null = null;
  private pendingPercent: number | null = null;
  private percentEmitQueued = false;
  private readonly pushScheduler = new UiTaskScheduler<Omit<FormFlowPushEvent, 'signal'>>({
    intervalMs: () => this.resolvedPushIntervalMs(),
    state: () => this.currentPushState(),
    task: ({ state, signal }) => this.runPushTask(state, signal)
  });

  protected view = this.buildView();

  constructor() {
    afterEveryRender(() => {
      if (this.phase === 'ready' || this.loading || !this.model || this.cancelPreparation) return;
      this.cancelPreparation = scheduleAfterPaint(() => {
        this.cancelPreparation = null;
        if (this.phase === 'loader') {
          // Keep the painted loader above the real controls while they render.
          this.phase = 'controls';
        } else {
          this.phase = 'ready';
          this.queueViewportSync('auto');
        }
        this.view = this.buildView();
        this.cdr.markForCheck();
      });
    });
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (this.loading) {
      this.cancelPreparation?.();
      this.cancelPreparation = null;
    }
    if (changes['model']) {
      this.prepareFields();
      if (this.model?.deferPreparation === false) {
        this.cancelPreparation?.(); this.cancelPreparation = null;
        this.phase = 'ready';
      }
      this.pageIndex = this.clampPageIndex(this.pageIndex);
      if (this.pendingPageIndex !== null) this.pendingPageIndex = this.clampPageIndex(this.pendingPageIndex);
      this.queueViewportSync('auto');
      this.queuePercentEmit();
      this.pushScheduler.restart();
    } else if (changes['disabled']) {
      this.prepareFields();
    }
    this.view = this.buildView();
  }

  ngOnDestroy(): void {
    this.controlInjector.destroy();
    this.cancelPreparation?.();
    this.pushScheduler.destroy();
    this.clearViewportScrollLock();
  }

  @HostListener('window:resize')
  protected onViewportResize(): void {
    const wasMobile = this.isMobileViewport;
    this.isMobileViewport = isMobileViewport();
    if (wasMobile !== this.isMobileViewport) {
      this.clearViewportScrollLock();
      this.resetViewportScroll();
    }
    this.queueViewportSync('auto');
    this.view = this.buildView();
    this.cdr.markForCheck();
  }

  writeValue(value: unknown): void {
    this.formValue = value ?? {};
    this.prepareFields();
    this.pageIndex = this.clampPageIndex(this.pageIndex);
    this.queueViewportSync('auto');
    this.queuePercentEmit();
    this.view = this.buildView();
    this.cdr.markForCheck();
  }

  registerOnChange(fn: (value: unknown) => void): void {
    this.onControlChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onControlTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    if (this.controlDisabled === isDisabled) return;
    this.controlDisabled = isDisabled;
    this.prepareFields();
    this.view = this.buildView();
    this.cdr.markForCheck();
  }

  protected isDisabled(): boolean {
    return this.disabled || this.controlDisabled;
  }

  protected pages(): readonly FormFlowStepModel[] {
    return this.model?.steps ?? [];
  }

  protected hasSummaryPage(): boolean {
    if (this.isGroupedLayout()) {
      return false;
    }
    const model = this.model;
    if (!model || model.steps.length === 0) {
      return false;
    }
    return model.summary?.enabled !== false;
  }

  protected isCarouselLayout(): boolean {
    return this.model?.layout === 'carousel';
  }

  protected isGroupedLayout(): boolean {
    return this.model?.layout === 'grouped';
  }

  protected totalPageCount(): number {
    if (this.isGroupedLayout()) {
      return this.pages().length > 0 ? 1 : 0;
    }
    return this.pages().length + (this.hasSummaryPage() ? 1 : 0);
  }

  private buildView() {
    const pages = this.pages();
    const grouped = this.isGroupedLayout();
    const carousel = this.isCarouselLayout();
    const count = this.totalPageCount();
    const index = this.visiblePageIndex();
    const hasSummary = this.hasSummaryPage();
    const summary = hasSummary && index >= pages.length;
    const step = grouped || summary ? null : pages[index];
    const fields = step ? this.fieldSteps[index] : null;
    let totalMissing = 0;
    let totalRequired = 0;
    for (const page of this.fieldSteps) {
      totalMissing += page.missing;
      totalRequired += page.required;
    }
    const missing = fields?.missing ?? totalMissing;
    const blocked = !grouped && missing > 0 && index < count - 1;
    const save = this.model?.save;
    const showSave = !!save && count > 0 && index === count - 1;
    const disabled = this.isDisabled();
    return {
      busy: this.loading || this.phase !== 'ready', ready: this.phase !== 'loader',
      grouped, carousel, disabled, pages, index, count, step, summary, hasSummary,
      tone: `form-flow--tone-${this.model?.tone ?? 'default'}`,
      title: step?.title ?? this.model?.title ?? '',
      subtitle: summary ? this.model?.summary?.subtitle?.trim() || ''
        : step?.subtitle?.trim() || this.model?.subtitle?.trim() || '',
      icon: summary ? this.model?.summary?.icon?.trim() || 'fact_check' : step?.icon?.trim() || 'dynamic_form',
      cardHeader: !!(step?.header?.imageCard || step?.header?.infoCard),
      counter: count ? `${index + 1} / ${count}` : '0 / 0',
      progress: count <= 1 ? 100 : Math.round(((index + 1) / count) * 100),
      missing, totalMissing, blocked, complete: (fields?.required ?? totalRequired) > 0 && !missing,
      swipeBlocked: (carousel || this.isMobileViewport) && blocked,
      transform: grouped || carousel || this.isMobileViewport ? null : `translate3d(-${this.pageIndex * 100}%, 0, 0)`,
      showSave, canSave: showSave && !disabled && !this.saving && !save?.disabled && !totalMissing,
      saveIcon: save?.icon?.trim() || 'check', saveLabel: save?.label?.trim(), saveAria: save?.ariaLabel?.trim(),
      emptyLabel: this.model?.summary?.emptyLabel?.trim(),
      summaryTitle: this.model?.summary?.title?.trim()
    };
  }

  protected goToPage(index: number, sourceEvent?: Event): void {
    sourceEvent?.stopPropagation();
    if (this.isGroupedLayout()) {
      return;
    }
    const nextIndex = this.clampPageIndex(index);
    if ((nextIndex > this.view.index && this.view.blocked) || nextIndex === this.visiblePageIndex()) {
      return;
    }
    if (this.isCarouselLayout()) {
      this.queueViewportSync('smooth', nextIndex);
      this.view = this.buildView();
      return;
    }
    this.setPageIndex(nextIndex);
  }

  protected goPrevious(sourceEvent?: Event): void {
    this.goToPage(this.visiblePageIndex() - 1, sourceEvent);
  }

  protected goNext(sourceEvent?: Event): void {
    this.goToPage(this.visiblePageIndex() + 1, sourceEvent);
  }

  protected emitSave(sourceEvent?: Event): void {
    sourceEvent?.stopPropagation();
    if (!this.view.canSave) {
      return;
    }
    this.onControlTouched();
    this.save.emit({
      value: this.formValue,
      stepId: this.view.step?.id ?? 'summary',
      stepIndex: this.visiblePageIndex(),
      sourceEvent
    });
  }

  protected controlValue(control: FormFlowControlModel): unknown {
    return formFlowControlValue(this.formValue, control, this.csvStringArrayValueCache);
  }

  protected controlTextValue(control: FormFlowControlModel): string {
    const value = this.controlValue(control);
    return typeof value === 'string' ? value : `${value ?? ''}`;
  }

  protected controlNumberValue(control: FormFlowControlModel): number | null {
    const value = this.controlValue(control);
    if (value === null || value === undefined || (typeof value === 'string' && value.trim().length === 0)) {
      return null;
    }
    const numberValue = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(numberValue) ? numberValue : null;
  }

  protected controlBooleanValue(control: FormFlowControlModel): boolean {
    return this.controlValue(control) === true;
  }

  protected controlValidationError(control: FormFlowControlModel, value: unknown): string {
    const validate = control.validationError;
    return typeof validate === 'function' ? validate(value, this.formValue)?.trim() ?? '' : '';
  }

  protected controlStringArrayValue(control: FormFlowControlModel): readonly string[] {
    const value = this.controlValue(control);
    if (!Array.isArray(value)) {
      return this.emptyStringArray;
    }
    if (value.every(item => typeof item === 'string')) {
      return value as readonly string[];
    }
    const cached = this.stringArrayValueCache.get(value);
    if (cached) {
      return cached;
    }
    const normalized = value.map(item => `${item ?? ''}`).filter(item => item.trim().length > 0);
    this.stringArrayValueCache.set(value, normalized);
    return normalized;
  }

  protected updateControlValue(control: FormFlowControlModel, value: unknown): void {
    if (this.isControlDisabled(control)) {
      return;
    }
    // An unbound menu launches an action; its selected item ID is not the form value.
    if (control.kind === 'menu' && control.bind === undefined) return;
    const formattedValue = control.valueFormat === 'csv' ? this.csvStringValue(value) : value;
    const nextValue = control.kind === 'number'
      ? this.normalizeNumberControlValue(formattedValue)
      : formattedValue;
    this.writeControl(control.bind, nextValue);
  }

  private writeControl(bind: FormFlowControlModel['bind'], value: unknown): void {
    this.formValue = this.writePath(this.formValue, bind, value);
    this.refreshBoundFields(bind);
    this.view = this.buildView();
    this.onControlChange(this.formValue);
    this.onControlTouched();
    this.queuePercentEmit();
    this.cdr.markForCheck();
  }

  private normalizeNumberControlValue(value: unknown): unknown {
    if (value === null || value === undefined || (typeof value === 'string' && value.trim().length === 0)) {
      return '';
    }
    const numberValue = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(numberValue) ? numberValue : value;
  }

  protected isControlDisabled(control: FormFlowControlModel): boolean {
    return this.isDisabled() || control.disabled === true;
  }

  protected menuConfig(control: FormFlowControlModel): FormFlowMenuControlConfig {
    return this.isMenuControlConfig(control.config) ? control.config : {};
  }

  private prepareFields(): void {
    this.fieldSteps = this.pages().map(step => this.prepareStep(step));
  }

  private prepareStep(step: FormFlowStepModel) {
    const controls = step.controls.map(control => this.prepareField(control));
    return {
      header: step.headerControl ? this.prepareHeader(step.headerControl) : null,
      controls,
      summaryFields: step.controls.flatMap((control, index) =>
        control.summary?.hidden || control.kind === 'section' ? [] : [{ control, index }]),
      missing: controls.filter(field => field.missing).length,
      required: controls.filter(field => field.required).length
    };
  }

  private prepareHeader(control: FormFlowControlModel) {
    const value = this.controlValue(control);
    return {
      value, path: formFlowNormalizePath(control.bind),
      menu: control.kind === 'toggle' ? null : this.controlMenu(control)
    };
  }

  private prepareField(control: FormFlowControlModel) {
    const kind = control.kind;
    const path = formFlowNormalizePath(control.bind);
    const required = control.required === true && path.length > 0;
    const custom = !!this.customControls.renderers[kind];
    const validate = typeof control.validationError === 'function';
    const showSummary = kind === 'static' || kind === 'review'
      || (this.hasSummaryPage() && kind !== 'section' && !control.summary?.hidden);
    // Formatters and menu labels can read other controls and external signals.
    const liveSummary = showSummary && (kind === 'menu' || !!control.summary?.value);
    const value = kind === 'number' ? this.controlNumberValue(control)
      : kind === 'checkbox' ? this.controlBooleanValue(control)
      : kind === 'menu' ? this.controlValue(control)
      : kind === 'date' || kind === 'image-carousel' || kind === 'section' || kind === 'table'
        || kind === 'text-cards' || kind === 'review' || kind === 'static' || custom ? null
      : this.controlTextValue(control);
    return {
      path, enabledPath: control.enabledBind ? formFlowNormalizePath(control.enabledBind) : null,
      value, length: typeof value === 'string' ? value.length : 0,
      required, missing: required && formFlowIsControlMissingRequired(control, this.formValue),
      validate, validationValue: validate ? this.controlValue(control) : undefined,
      error: typeof control.validationError === 'string' ? control.validationError.trim() : '',
      liveSummary, summary: showSummary && !liveSummary ? this.summaryValue(control, '') : '',
      summaryLabel: showSummary ? control.summary?.label?.trim() || control.label?.trim() || control.id : '',
      menu: kind === 'menu' ? this.controlMenu(control) : null,
      accessory: control.accessory?.menu ? this.accessoryMenu(control) : null,
      date: kind === 'date' ? this.dateInputModel(control) : null,
      dateValue: kind === 'date' ? this.dateControlValue(control) : null,
      image: kind === 'image-carousel' ? this.imageConfig(control) : null,
      images: kind === 'image-carousel' ? this.controlStringArrayValue(control) : this.emptyStringArray,
      link: kind === 'link' ? this.linkConfig(control) : null,
      location: kind === 'location' ? this.locationConfig(control) : null,
      cards: kind === 'text-cards' ? this.textCardsConfig(control) : null,
      rows: kind === 'table' ? this.tableRows(control) : null,
      context: custom ? this.customControlContext(control) : null
    };
  }

  private refreshBoundFields(bind: FormFlowControlModel['bind']): void {
    // A write affects the same path, its ancestors and its descendants, including root bindings.
    const changed = formFlowNormalizePath(bind);
    const affected = (path: readonly (string | number)[]) =>
      path.every((key, index) => index >= changed.length || key === changed[index]);
    this.pages().forEach((step, index) => {
      const fields = this.fieldSteps[index];
      if (!fields) return;
      if (fields.header && step.headerControl && affected(fields.header.path)) {
        fields.header = this.prepareHeader(step.headerControl);
      }
      step.controls.forEach((control, i) => {
        const previous = fields.controls[i];
        if (!affected(previous.path) && !(previous.enabledPath && affected(previous.enabledPath))) return;
        const field = this.prepareField(control);
        fields.missing += Number(field.missing) - Number(previous.missing);
        fields.controls[i] = field;
      });
    });
  }

  protected controlMenu(control: FormFlowControlModel) {
    const config = this.menuConfig(control);
    const menu = resolveAppMenu(config, config.kind ?? 'inline');
    menu.trigger = this.menuTriggerForControl(control, menu.trigger);
    return menu;
  }

  protected accessoryMenu(control: FormFlowControlModel) {
    const config = control.accessory?.menu;
    return this.isMenuControlConfig(config) ? resolveAppMenu(config, config.kind ?? 'inline') : null;
  }

  protected textCardsConfig(control: FormFlowControlModel): TextCardsConfig {
    return control.config as TextCardsConfig;
  }

  protected tableRows(control: FormFlowControlModel): import('./form-flow.types').FormFlowTableControlConfig['rows'] {
    return (control.config as import('./form-flow.types').FormFlowTableControlConfig | null)?.rows ?? [];
  }

  protected emitControlAction(
    control: FormFlowControlModel,
    selectEvent: AppMenuItemSelectEvent<string, unknown>
  ): void {
    this.action.emit({
      control,
      value: this.controlValue(control),
      context: selectEvent.context,
      sourceEvent: selectEvent
    });
  }

  private queuePercentEmit(): void {
    const nextPercent = formFlowCompletionPercent(this.model, this.formValue);
    if (nextPercent === this.lastEmittedPercent && this.pendingPercent === null) {
      return;
    }
    this.pendingPercent = nextPercent;
    if (this.percentEmitQueued) {
      return;
    }
    this.percentEmitQueued = true;
    queueMicrotask(() => {
      this.percentEmitQueued = false;
      const percent = this.pendingPercent;
      this.pendingPercent = null;
      if (percent === null || percent === this.lastEmittedPercent) {
        return;
      }
      this.lastEmittedPercent = percent;
      this.percent.emit(percent);
    });
  }

  protected imageConfig(control: FormFlowControlModel): FormFlowImageCarouselControlConfig {
    return this.isRecord(control.config) ? control.config as FormFlowImageCarouselControlConfig : {};
  }

  private controlModel(control: FormFlowControlModel): Record<string, unknown> {
    const config = control.config;
    const model = this.isRecord(config) ? config['model'] : null;
    return this.isRecord(model) ? model : {};
  }

  protected dateControlValue(control: FormFlowControlModel): DateInputValue {
    const value = this.controlValue(control);
    return typeof value === 'string' || this.isDateRangeValue(value) ? value : null;
  }

  protected dateInputModel(control: FormFlowControlModel): DateInputModel {
    const model: DateInputModel = this.controlModel(control);
    return {
      ...model,
      valueFormat: model.valueFormat ?? 'iso-date',
      field: {
        ...(model.field ?? {}),
        label: model.field?.label ?? control.label ?? '',
        placeholder: model.field?.placeholder ?? control.placeholder ?? 'YYYY/MM/DD',
        required: model.field?.required ?? control.required === true
      },
      disabled: this.isControlDisabled(control) || model.disabled === true
    };
  }

  protected locationConfig(control: FormFlowControlModel): LocationInputConfig {
    return this.controlModel(control);
  }

  protected linkConfig(control: FormFlowControlModel): LinkInputConfig {
    const model: LinkInputConfig = this.controlModel(control);
    return {
      ...model,
      label: model.label ?? control.label ?? null,
      placeholder: model.placeholder ?? control.placeholder ?? null,
      required: model.required ?? control.required === true,
      maxLength: model.maxLength ?? control.maxLength ?? null
    };
  }

  protected customControlContext(control: FormFlowControlModel): FormFlowControlContext {
    return {
      control, value: this.controlValue(control), stringArrayValue: this.controlStringArrayValue(control),
      disabled: this.isControlDisabled(control), enabled: this.controlEnabled(control),
      touch: () => this.onControlTouched(),
      change: value => this.updateControlValue(control, value),
      changeEnabled: enabled => this.updateControlEnabled(control, enabled)
    };
  }

  protected controlEnabled(control: FormFlowControlModel): boolean {
    return control.enabledBind
      ? formFlowReadPath(this.formValue, control.enabledBind) === true
      : true;
  }

  protected updateControlEnabled(control: FormFlowControlModel, enabled: boolean): void {
    if (this.isControlDisabled(control)) {
      return;
    }
    const enabledBind = control.enabledBind;
    if (!enabledBind) {
      return;
    }
    this.writeControl(enabledBind, enabled === true);
  }

  protected summaryValue(control: FormFlowControlModel, empty?: string): string {
    const explicitValue = control.summary?.value?.(this.formValue, control);
    const value = explicitValue === undefined ? this.controlValue(control) : explicitValue;
    const labels = control.kind === 'menu' ? this.menuSelectionLabels(control, value) : [];
    if (labels.length > 0) {
      return labels.join(', ');
    }
    const emptyLabel = control.summary?.emptyLabel?.trim() || (empty ?? (this.view.emptyLabel || this.i18n.translate('not.set')));
    if (Array.isArray(value)) {
      const arrayLabel = value.map(item => `${item ?? ''}`.trim()).filter(Boolean).join(', ');
      return arrayLabel || emptyLabel;
    }
    if (typeof value === 'boolean') {
      return value ? 'Yes' : 'No';
    }
    if (value === null || value === undefined || (typeof value === 'string' && value.trim().length === 0)) {
      return emptyLabel;
    }
    return `${value}`;
  }

  protected visiblePageIndex(): number {
    return this.clampPageIndex(this.pendingPageIndex ?? this.pageIndex);
  }

  protected onFlowViewportScroll(): void {
    if (this.isGroupedLayout()) {
      return;
    }
    if (!this.isCarouselLayout() && !this.isMobileViewport) {
      return;
    }
    const viewport = this.flowViewportRef?.nativeElement;
    if (!viewport) {
      return;
    }
    if (this.viewportScrollLockTargetIndex !== null) {
      this.scheduleViewportScrollLockRelease();
      return;
    }
    const nextIndex = this.currentMobilePageIndex(viewport);
    if (nextIndex === this.pageIndex) {
      return;
    }
    this.pendingPageIndex = null;
    this.setPageIndex(nextIndex);
  }

  protected onFlowViewportTouchStart(event: TouchEvent): void {
    if (!this.view.swipeBlocked) {
      this.clearTouchState();
      return;
    }
    const touch = event.touches.item(0);
    if (!touch) {
      this.clearTouchState();
      return;
    }
    this.touchStartX = touch.clientX;
    this.touchStartY = touch.clientY;
  }

  protected onFlowViewportTouchMove(event: TouchEvent): void {
    if (!this.view.swipeBlocked) {
      this.clearTouchState();
      return;
    }
    const touch = event.touches.item(0);
    if (!touch || this.touchStartX === null || this.touchStartY === null) {
      return;
    }
    const deltaX = touch.clientX - this.touchStartX;
    const deltaY = touch.clientY - this.touchStartY;
    if (!this.isForwardTouchGesture(deltaX, deltaY)) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
  }

  protected onFlowViewportTouchEnd(): void {
    this.clearTouchState();
  }

  protected onFlowViewportWheel(event: WheelEvent): void {
    if (!this.view.swipeBlocked || !this.isForwardWheelGesture(event.deltaX, event.deltaY)) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
  }

  private clampPageIndex(index: number): number {
    const total = this.totalPageCount();
    if (total <= 0) {
      return 0;
    }
    return Math.max(0, Math.min(total - 1, Math.trunc(index)));
  }

  private setPageIndex(index: number): void {
    const nextIndex = this.clampPageIndex(index);
    if (nextIndex === this.pageIndex && this.pendingPageIndex === null) {
      return;
    }
    this.pageIndex = nextIndex;
    this.pendingPageIndex = null;
    this.view = this.buildView();
    this.onControlTouched();
    this.cdr.markForCheck();
  }

  private currentPushState(): Omit<FormFlowPushEvent, 'signal'> {
    return {
      value: this.formValue,
      stepId: this.view.step?.id ?? 'summary',
      stepIndex: this.visiblePageIndex()
    };
  }

  private async runPushTask(
    state: Omit<FormFlowPushEvent, 'signal'>,
    signal?: AbortSignal
  ): Promise<void> {
    const push = this.model?.onPush;
    if (!push || this.resolvedPushIntervalMs() <= 0 || this.loading || this.saving || signal?.aborted) {
      return;
    }
    await push({ ...state, signal });
  }

  private resolvedPushIntervalMs(): number {
    return Math.max(0, Math.trunc(Number(this.model?.pushIntervalMs) || 0));
  }

  private writePath(source: unknown, path: FormFlowControlModel['bind'], value: unknown): unknown {
    const segments = formFlowNormalizePath(path);
    if (segments.length === 0) {
      return value;
    }
    return this.writePathAt(source, segments, value, 0);
  }

  private writePathAt(source: unknown, segments: readonly (string | number)[], value: unknown, index: number): unknown {
    const segment = segments[index];
    const isLast = index === segments.length - 1;
    const clone: Record<string, unknown> | unknown[] = Array.isArray(source)
      ? [...source]
      : this.isRecord(source)
        ? { ...source }
        : typeof segment === 'number'
          ? []
          : {};
    if (isLast) {
      if (Array.isArray(clone) && typeof segment === 'number') {
        clone[segment] = value;
      } else {
        (clone as Record<string, unknown>)[String(segment)] = value;
      }
      return clone;
    }
    const currentChild = Array.isArray(clone) && typeof segment === 'number'
      ? clone[segment]
      : (clone as Record<string, unknown>)[String(segment)];
    const nextChild = this.writePathAt(currentChild, segments, value, index + 1);
    if (Array.isArray(clone) && typeof segment === 'number') {
      clone[segment] = nextChild;
    } else {
      (clone as Record<string, unknown>)[String(segment)] = nextChild;
    }
    return clone;
  }

  private csvStringValue(value: unknown): string {
    return formFlowCsvStringArrayValue(value, this.csvStringArrayValueCache).join(', ');
  }

  private menuTriggerForControl(control: FormFlowControlModel, trigger: AppMenuTrigger | null): AppMenuTrigger | null {
    if (!trigger || trigger.action === 'custom') {
      return trigger;
    }
    const value = this.controlValue(control);
    const selectedItems = this.selectedMenuItems(control, value);
    const baseLabel = this.resolveMenuText(trigger.label);
    const selectedLabels = selectedItems
      .map(selected => this.resolveMenuText(selected.item.label))
      .filter(Boolean);
    const selectedIcon = selectedItems.length === 1 ? this.resolveMenuText(selectedItems[0].item.icon) : '';
    const selectedPalette = selectedItems[0]?.item.palette ?? selectedItems[0]?.groupPalette ?? null;
    const baseLabelIsItemLabel = baseLabel
      ? this.menuItemLabels(control).has(this.normalizeMenuText(baseLabel))
      : false;
    const signature = [
      this.controlValueSignature(value),
      baseLabel,
      selectedLabels.join('|'),
      selectedIcon,
      selectedPalette ?? '',
      baseLabelIsItemLabel ? 'item-label' : 'base-label'
    ].join('\u0001');
    const cached = this.menuTriggerCache.get(control);
    if (cached?.signature === signature) {
      return cached.trigger;
    }
    const nextTrigger: AppMenuTrigger = { ...trigger };
    if (selectedLabels.length > 0 && baseLabel) {
      nextTrigger.label = selectedItems.some(({item}) => typeof item.label === 'function')
        ? () => selectedItems.map(({item}) => this.resolveMenuText(item.label)).filter(Boolean).join(', ')
        : selectedLabels.join(', ');
    } else if (selectedLabels.length === 0 && baseLabelIsItemLabel) {
      nextTrigger.label = undefined;
    }
    if (selectedIcon) {
      nextTrigger.icon = selectedItems[0].item.icon;
    }
    if (selectedPalette) {
      nextTrigger.palette = selectedPalette;
    }
    this.menuTriggerCache.set(control, {
      signature,
      trigger: nextTrigger
    });
    return nextTrigger;
  }

  private selectedMenuItems(control: FormFlowControlModel, value: unknown): FormFlowSelectedMenuItem[] {
    const config = this.menuConfig(control);
    const selected: FormFlowSelectedMenuItem[] = [];
    visitAppMenuItems(config, (item, groupPalette) => {
      if (item.kind !== 'divider' && item.kind !== 'section' && appMenuItemSelectedByValue(item, value, config.model?.valueKey)) {
        selected.push({ item, groupPalette });
      }
    });
    return selected;
  }

  private menuItemLabels(control: FormFlowControlModel): Set<string> {
    const labels = new Set<string>();
    visitAppMenuItems(this.menuConfig(control), item => {
      if (item.kind !== 'divider' && item.kind !== 'section') {
        labels.add(this.normalizeMenuText(this.resolveMenuText(item.label)));
      }
    });
    return labels;
  }

  private resolveMenuText(value: unknown): string {
    const resolved = appMenuResolveLiveValue(value);
    return `${resolved ?? ''}`.trim();
  }

  private normalizeMenuText(value: string): string {
    return value
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
  }

  private controlValueSignature(value: unknown): string {
    if (Array.isArray(value)) {
      return value.map(item => this.controlValueSignature(item)).join('|');
    }
    if (value && typeof value === 'object') {
      return JSON.stringify(value);
    }
    return `${value ?? ''}`;
  }

  private menuSelectionLabels(control: FormFlowControlModel, value: unknown): string[] {
    if (value == null || (typeof value === 'string' && !value.trim())) return [];
    return this.selectedMenuItems(control, value)
      .map(({ item }) => this.resolveMenuText(item.label ?? item.id))
      .filter(Boolean);
  }

  private isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }

  private isMenuControlConfig(config: FormFlowControlModel['config']): config is FormFlowMenuControlConfig {
    return this.isRecord(config) && ('model' in config || 'items' in config || 'trigger' in config || 'filterable' in config);
  }

  private isDateRangeValue(value: unknown): value is Exclude<DateInputValue, string | null> {
    return this.isRecord(value) && ('startAt' in value || 'endAt' in value);
  }

  private queueViewportSync(behavior: ScrollBehavior, targetIndex = this.visiblePageIndex()): void {
    if (this.isGroupedLayout()) {
      this.clearViewportScrollLock();
      this.resetViewportScroll();
      return;
    }
    if (!this.isCarouselLayout() && !this.isMobileViewport) {
      this.clearViewportScrollLock();
      this.resetViewportScroll();
      return;
    }

    const normalizedTargetIndex = this.clampPageIndex(targetIndex);
    // Value/model updates must not replace an in-flight navigation with the old settled page.
    if (behavior === 'auto' && this.pendingPageIndex === normalizedTargetIndex) return;
    const syncVersion = ++this.viewportSyncVersion;
    if (behavior === 'smooth' && normalizedTargetIndex !== this.pageIndex) {
      this.clearViewportScrollLock();
      this.pendingPageIndex = normalizedTargetIndex;
      this.viewportScrollLockTargetIndex = normalizedTargetIndex;
    } else {
      this.pendingPageIndex = null;
      this.clearViewportScrollLock();
    }

    const sync = () => {
      if (syncVersion !== this.viewportSyncVersion) return;
      const viewport = this.flowViewportRef?.nativeElement;
      if (!viewport) {
        return;
      }
      const targetLeft = this.mobilePageOffsetLeft(viewport, normalizedTargetIndex);
      if (targetLeft < 0) {
        return;
      }
      const previousScrollBehavior = viewport.style.scrollBehavior;
      viewport.style.scrollBehavior = behavior;
      viewport.scrollLeft = targetLeft;
      // Start the idle window only after scrolling actually starts, not before delayed paint callbacks.
      if (this.viewportScrollLockTargetIndex === normalizedTargetIndex) this.scheduleViewportScrollLockRelease();
      const restore = () => {
        viewport.style.scrollBehavior = previousScrollBehavior;
      };
      if (typeof globalThis.requestAnimationFrame === 'function') {
        globalThis.requestAnimationFrame(() => restore());
      } else {
        setTimeout(restore, 0);
      }
    };

    if (typeof globalThis.requestAnimationFrame === 'function') {
      globalThis.requestAnimationFrame(() => globalThis.requestAnimationFrame(sync));
      return;
    }
    setTimeout(sync, 0);
  }

  private scheduleViewportScrollLockRelease(): void {
    if (this.viewportScrollLockTimer) {
      clearTimeout(this.viewportScrollLockTimer);
    }
    this.viewportScrollLockTimer = setTimeout(() => {
      this.viewportScrollLockTimer = null;
      const viewport = this.flowViewportRef?.nativeElement;
      const finalIndex = viewport ? this.currentMobilePageIndex(viewport) : this.viewportScrollLockTargetIndex;
      this.viewportScrollLockTargetIndex = null;
      if (finalIndex === null) {
        this.pendingPageIndex = null;
        this.view = this.buildView();
        this.cdr.markForCheck();
        return;
      }
      this.setPageIndex(finalIndex);
    }, 96);
  }

  private clearViewportScrollLock(): void {
    if (this.viewportScrollLockTimer) {
      clearTimeout(this.viewportScrollLockTimer);
      this.viewportScrollLockTimer = null;
    }
    this.viewportScrollLockTargetIndex = null;
    this.pendingPageIndex = null;
  }

  private clearTouchState(): void {
    this.touchStartX = null;
    this.touchStartY = null;
  }

  private isHorizontalGesture(deltaX: number, deltaY: number): boolean {
    const absoluteX = Math.abs(deltaX);
    return absoluteX > FormFlowComponent.HORIZONTAL_SWIPE_THRESHOLD_PX && absoluteX > Math.abs(deltaY);
  }

  private isForwardTouchGesture(deltaX: number, deltaY: number): boolean {
    return deltaX < 0 && this.isHorizontalGesture(deltaX, deltaY);
  }

  private isForwardWheelGesture(deltaX: number, deltaY: number): boolean {
    return deltaX > 0 && this.isHorizontalGesture(deltaX, deltaY);
  }

  private resetViewportScroll(): void {
    const viewport = this.flowViewportRef?.nativeElement;
    if (viewport) {
      viewport.scrollLeft = 0;
    }
  }

  private currentMobilePageIndex(viewport: HTMLDivElement): number {
    const slides = Array.from(viewport.querySelectorAll<HTMLElement>('.form-flow__slide'));
    if (slides.length === 0) {
      return 0;
    }
    const currentLeft = viewport.scrollLeft;
    let closestIndex = 0;
    let closestDistance = Number.POSITIVE_INFINITY;
    slides.forEach((slide, index) => {
      const distance = Math.abs(slide.offsetLeft - currentLeft);
      if (distance < closestDistance) {
        closestDistance = distance;
        closestIndex = index;
      }
    });
    return Math.max(0, Math.min(closestIndex, this.totalPageCount() - 1));
  }

  private mobilePageOffsetLeft(viewport: HTMLDivElement, index: number): number {
    const slides = Array.from(viewport.querySelectorAll<HTMLElement>('.form-flow__slide'));
    return slides[index]?.offsetLeft ?? -1;
  }

}
