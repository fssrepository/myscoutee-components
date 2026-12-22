import { isMobileViewport } from '@fssrepository/myscoutee-components/foundation';
import {
  AppMenuComponent,
  IMAGE_CAPTION_MAX_LENGTH,
  IndicatorComponent,
  LazyBgImageDirective,
  LocationInputComponent,
  PopupComponent,
  UI_IMAGE_DETAILS,
  UI_IMAGE_UPLOAD,
  UI_IMAGE_URLS,
  type AppMenuItem,
  type ImageCarouselPresentation,
  type ImageDetails,
  type ImageDetailsConfig,
  type ImageDetailsMap,
  type PopupModel
} from '@fssrepository/myscoutee-components/core';
import { CommonModule } from '@angular/common';
import {
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  forwardRef,
  HostBinding,
  HostListener,
  inject,
  Input,
  OnInit,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
  ViewChild,
  ChangeDetectionStrategy
} from '@angular/core';
import { ControlValueAccessor, FormsModule, NG_VALUE_ACCESSOR } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';

import { I18nPipe } from '@fssrepository/myscoutee-components/foundation';

export type ImageCarouselMediaFit = 'default' | 'cover' | 'contain';
export type ImageCarouselImagePosition = 'default' | 'center-top' | 'center';
export type ImageCarouselSlotImageVariant = 'small' | 'medium' | 'large';

@Component({
  selector: 'app-image-carousel',
  standalone: true,
  imports: [CommonModule, MatIconModule, LazyBgImageDirective, IndicatorComponent, I18nPipe, FormsModule, PopupComponent, LocationInputComponent, AppMenuComponent],
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => ImageCarouselComponent),
      multi: true
    }
  ],
  templateUrl: './image-carousel.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './image-carousel.component.scss'
})
export class ImageCarouselComponent implements ControlValueAccessor, OnInit, OnChanges, OnDestroy {
  @ViewChild('carouselViewport')
  private carouselViewportRef?: ElementRef<HTMLDivElement>;

  private readonly media = inject(UI_IMAGE_UPLOAD);
  protected readonly detailsAdapter = inject(UI_IMAGE_DETAILS);
  private readonly imageUrls = inject(UI_IMAGE_URLS);
  private readonly changeDetectorRef = inject(ChangeDetectorRef);

  @Input() slotCount = 8;
  @Input() disabled = false;
  @Input() readOnly = false;
  @Input() presentation: ImageCarouselPresentation = 'slots';
  @Input() highlightFirst = false;
  @Input() detailsEditable = false;
  @Input() imageDetails: ImageDetailsMap = {};
  @Input() detailsConfig: ImageDetailsConfig = {};
  @Output() readonly uploadingChange = new EventEmitter<boolean>();
  @Output() readonly imageDetailsChange = new EventEmitter<ImageDetailsMap>();
  protected readonly captionMaxLength = IMAGE_CAPTION_MAX_LENGTH;
  protected detailsDraft: (ImageDetails & { url: string }) | null = null;

  protected detailsPopup: PopupModel | null = null;
  protected draftField: ReturnType<typeof this.detailsAdapter.field> = null;
  protected showLocation = false;

  private updateDetailsView(): void {
    this.detailsPopup = this.detailsDraft ? this.detailsPopupModel() : null;
    this.draftField = this.detailsField();
    this.showLocation = !!this.detailsDraft && this.detailsAdapter.showLocation(this.detailsConfig, this.readOnly);
  }

  protected updateLocation(location: string): void {
    if (!this.detailsDraft || this.isDisabled()) return;
    this.detailsDraft.location = location;
    this.updateDetailsView();
  }

  protected openDetails(url: string, event: Event): void {
    event.stopPropagation();
    if (this.disabled || this.controlDisabled || this.isSlideshow || (this.readOnly ? !this.isEditor : !this.detailsEditable)) return;
    this.detailsDraft = { ...this.imageDetails[url], url, location: this.imageDetails[url]?.location ?? '', caption: this.imageDetails[url]?.caption ?? '' };
    this.updateDetailsView();
  }

  protected detailsPopupModel(): PopupModel {
    const valid = this.readOnly || this.detailsAdapter.valid(this.detailsDraft ?? undefined, this.detailsConfig);
    return {
      title: 'image.details.title', size: 'small', mobilePresentation: 'compact',
      backdropTone: 'dim',
      onClose: () => { this.detailsDraft = null; this.updateDetailsView(); },
      headerActions: this.readOnly ? [] : [{ id: 'save', guideFieldId: 'image-details-save', icon: 'check', ariaLabel: 'save', palette: !valid ? 'danger' : 'success',
        disabled: this.isDisabled() || (this.detailsDraft?.location.length ?? 0) > 240
          || !valid }],
      onAction: () => this.saveDetails()
    };
  }

  protected updateCaption(value: string): void {
    if (!this.detailsDraft || this.isDisabled()) return;
    this.detailsDraft.caption = value.replace(/\s+/g, ' ').slice(0, this.captionMaxLength);
    this.updateDetailsView();
  }

  protected saveDetails(): void {
    const draft = this.detailsDraft;
    if (!draft || this.isDisabled() || !this.detailsEditable || !this.localImageUrls.includes(draft.url)) return;
    if (!this.detailsAdapter.valid(draft, this.detailsConfig)) return;
    const { url, ...details } = draft;
    this.imageDetailsChange.emit(this.detailsAdapter.normalize({ ...this.imageDetails, [url]: details }, this.localImageUrls));
    this.detailsDraft = null;
    this.updateDetailsView();
  }

  protected imageDetailsInvalid(url: string | null | undefined): boolean {
    return !!url && this.detailsEditable && !this.detailsAdapter.valid(this.imageDetails[url], this.detailsConfig);
  }

  protected detailsField() {
    return this.detailsDraft ? this.detailsAdapter.field(this.detailsDraft, this.detailsConfig, this.readOnly) : null;
  }

  protected async selectDetailsField(): Promise<void> {
    const draft = this.detailsDraft;
    const field = this.draftField;
    if (!draft || !field?.select || this.isDisabled()) return;
    const details = await field.select();
    if (details && this.detailsDraft === draft && !this.isDisabled()) {
      this.detailsDraft = { ...details, url: draft.url };
      this.updateDetailsView();
      this.changeDetectorRef.markForCheck();
    }
  }

  protected locationUrl(imageUrl: string): string {
    return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(this.imageDetails[imageUrl]?.location ?? '');
  }

  @Output() readonly expand = new EventEmitter<void>();
  @Input() slotImageVariant: ImageCarouselSlotImageVariant = 'small';
  @Input() mediaFit: ImageCarouselMediaFit = 'default';
  @Input() imagePosition: ImageCarouselImagePosition = 'default';
  @Input() ariaLabel = 'image.carousel.images';
  @Input() uploadOwnerId = '';
  @Input() uploadEntityId = 'image';
  @Output() readonly imageRemoved = new EventEmitter<string>();

  protected carouselIndex = 0;
  protected uploadingSlotIndex: number | null = null;
  protected localImageUrls: string[] = [];
  private destroyed = false;
  private controlDisabled = false;
  private onValueChange: (imageUrls: string[]) => void = () => {};
  private onTouched: () => void = () => {};
  private internalSelectedSlotIndex = 0;
  private carouselScrollLockTargetIndex: number | null = null;
  private carouselScrollLockTimer: ReturnType<typeof setTimeout> | null = null;

  @HostBinding('class.image-carousel-host')
  protected readonly hostClass = true;

  @HostBinding('class.image-carousel-host--compact')
  protected get isCompact(): boolean {
    return this.presentation === 'compact' || this.presentation === 'cover';
  }

  @HostBinding('class.image-carousel-host--preview')
  protected get isEditor(): boolean {
    return this.presentation === 'editor';
  }

  @HostBinding('class.image-carousel-host--single-slot')
  protected get singleSlotClass(): boolean {
    return this.normalizedSlotCount() === 1;
  }

  @HostBinding('class.image-carousel-host--media-fit-cover')
  protected get mediaFitCoverClass(): boolean {
    return this.mediaFit === 'cover';
  }

  @HostBinding('class.image-carousel-host--media-fit-contain')
  protected get mediaFitContainClass(): boolean {
    return this.mediaFit === 'contain';
  }

  @HostBinding('class.image-carousel-host--image-position-center-top')
  protected get imagePositionCenterTopClass(): boolean {
    return this.imagePosition === 'center-top';
  }

  @HostBinding('class.image-carousel-host--image-position-center')
  protected get imagePositionCenterClass(): boolean {
    return this.imagePosition === 'center';
  }

  @HostBinding('class.image-carousel-host--slideshow')
  protected get isSlideshow(): boolean { return this.presentation === 'slideshow'; }

  protected slotPages: number[][] = [];
  protected slots: Array<{
    url: string | null;
    image: string | null;
    invalid: boolean;
    locationUrl: string | null;
  }> = [];
  protected perPage = 1;
  protected selectedSlot: number | null = null;
  protected previewUrl: string | null = null;
  protected previewUploading = false;
  protected transform: string | null = null;
  protected locked = false;
  private slotUrls: (string | null)[] = [];

  ngOnInit(): void {
    if (!this.slotUrls.length) this.prepareSlots();
  }

  private prepareSlots(): void {
    this.locked = this.isDisabled();
    this.slotUrls = this.imageSlots();
    this.slots = this.slotUrls.map(url => ({
      url,
      image: this.slotImageUrl(url),
      invalid: this.imageDetailsInvalid(url),
      locationUrl: url && this.isSlideshow && this.imageDetails[url]?.location ? this.locationUrl(url) : null
    }));
    this.preparePages();
  }

  private preparePages(): void {
    this.perPage = this.slotsPerPage();
    this.slotPages = this.pages();
    this.prepareSelection();
  }

  private prepareSelection(): void {
    this.selectedSlot = this.normalizedSelectedSlotIndex();
    this.previewUrl = this.isEditor ? this.selectedPreviewUrl(this.slotUrls) : null;
    this.previewUploading = this.uploadingSlotIndex !== null && this.uploadingSlotIndex === this.previewSlotIndex(this.slotUrls);
    this.transform = this.carouselTransform();
  }

  ngOnDestroy(): void { this.destroyed = true; this.clearScrollLock(); }

  ngOnChanges(changes: SimpleChanges): void {
    if (this.isDisabled()) this.detailsDraft = null;
    this.updateDetailsView();
    if (changes['slotCount'] || changes['presentation'] || changes['readOnly']) {
      this.carouselIndex = this.clampPageIndex(this.carouselIndex);
      this.scheduleViewportSync('auto');
    }
    this.internalSelectedSlotIndex = this.clampSlotIndex(this.internalSelectedSlotIndex);
    this.prepareSlots();
    this.emitVisibleSlotSelection();
  }

  writeValue(imageUrls: readonly string[] | null | undefined): void {
    this.localImageUrls = this.normalizedImageUrls(imageUrls);
    this.carouselIndex = this.clampPageIndex(this.carouselIndex);
    this.scheduleViewportSync('auto');
    this.internalSelectedSlotIndex = this.clampSlotIndex(this.internalSelectedSlotIndex);
    this.prepareSlots();
    this.emitVisibleSlotSelection();
    this.refreshView();
  }

  registerOnChange(fn: (imageUrls: string[]) => void): void {
    this.onValueChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.controlDisabled = isDisabled;
    this.locked = this.isDisabled();
    this.updateDetailsView();
    this.refreshView();
  }

  @HostListener('window:resize')
  protected onResize(): void {
    this.carouselIndex = this.clampPageIndex(this.carouselIndex);
    this.preparePages();
    this.scheduleViewportSync('auto');
    this.emitVisibleSlotSelection();
  }

  protected imageSlots(): Array<string | null> {
    const urls = this.localImageUrls.slice(0, this.normalizedSlotCount());
    return Array.from({ length: this.normalizedSlotCount() }, (_value, index) => urls[index] ?? null);
  }

  protected pages(): number[][] {
    const indexes = Array.from({ length: this.normalizedSlotCount() }, (_value, index) => index);
    const slotsPerPage = this.slotsPerPage();
    const pages: number[][] = [];
    for (let index = 0; index < indexes.length; index += slotsPerPage) {
      pages.push(indexes.slice(index, index + slotsPerPage));
    }
    return pages;
  }

  protected carouselTransform(): string | null {
    if (this.usesNativeSnap()) return null;
    const slotsPerPage = this.slotsPerPage();
    const unusedSlots = Math.max(0, (this.carouselIndex + 1) * slotsPerPage - this.normalizedSlotCount());
    if (this.carouselIndex === 0 || unusedSlots === 0) {
      return `translateX(-${this.carouselIndex * 100}%)`;
    }
    // Keep the final filled slot at the viewport edge instead of exposing empty grid columns.
    return `translateX(calc(-${this.carouselIndex * 100}% + (100% - 2 * var(--image-carousel-edge-padding) + var(--image-slot-gap)) * ${unusedSlots / slotsPerPage}))`;
  }

  protected showPreviousPage(event?: Event): void {
    event?.stopPropagation();
    this.showPage(this.carouselIndex - 1, event);
  }

  protected showNextPage(event?: Event): void {
    event?.stopPropagation();
    this.showPage(this.carouselIndex + 1, event);
  }

  protected showPage(index: number, event?: Event): void {
    event?.stopPropagation();
    if (this.uploadingSlotIndex !== null) return;
    this.carouselIndex = this.clampPageIndex(index);
    this.prepareSelection();
    this.scheduleViewportSync('smooth');
    this.emitVisibleSlotSelection();
  }

  protected onCarouselScroll(): void {
    if (!this.usesNativeSnap()) {
      return;
    }
    const viewport = this.carouselViewportRef?.nativeElement;
    if (!viewport) {
      return;
    }
    if (this.carouselScrollLockTargetIndex !== null) {
      this.scheduleScrollLockRelease();
      return;
    }
    const nextPageIndex = this.currentPageIndex(viewport);
    if (nextPageIndex === this.carouselIndex) {
      return;
    }
    this.carouselIndex = nextPageIndex;
    this.prepareSelection();
    this.emitVisibleSlotSelection();
  }

  protected isSelected(slotIndex: number): boolean {
    return this.normalizedSelectedSlotIndex() === this.clampSlotIndex(slotIndex);
  }

  protected selectReadOnlySlot(slotIndex: number, event: Event): void {
    event.stopPropagation();
    if (this.readOnly && this.isEditor) this.emitSlotSelection(slotIndex);
  }

  protected selectedPreviewUrl(slots: readonly (string | null)[]): string | null {
    const imageUrl = slots[this.previewSlotIndex(slots)] ?? null;
    return this.imageUrls.variantUrl(imageUrl, 'medium') || null;
  }

  protected slotImageUrl(imageUrl: string | null): string | null {
    return this.imageUrls.variantUrl(imageUrl, this.slotImageVariant) || null;
  }

  protected openSlot(input: HTMLInputElement, slotIndex: number, imageUrl: string | null, event?: Event): void {
    event?.stopPropagation();
    this.onTouched();
    if (this.isDisabled() || this.uploadingSlotIndex !== null) {
      return;
    }
    const normalizedSlotIndex = this.clampSlotIndex(slotIndex);
    if (this.isEditor) {
      const shouldOnlySelect = Boolean(imageUrl) && !this.isSelected(normalizedSlotIndex);
      this.emitSlotSelection(normalizedSlotIndex);
      if (shouldOnlySelect) {
        return;
      }
    }
    input.click();
  }

  protected async uploadFromInput(event: Event, slotIndex: number): Promise<void> {
    event.stopPropagation();
    const input = event.target instanceof HTMLInputElement ? event.target : null;
    const file = input?.files?.[0] ?? null;
    const normalizedSlotIndex = this.clampSlotIndex(slotIndex);
    this.onTouched();
    if (!file || this.isDisabled() || this.uploadingSlotIndex !== null) {
      return;
    }
    this.carouselIndex = this.pageForSlot(normalizedSlotIndex);
    this.scheduleViewportSync('auto');
    this.uploadingSlotIndex = normalizedSlotIndex;
    this.prepareSelection();
    this.uploadingChange.emit(true);
    this.refreshView();
    try {
      const { uploadOwnerId, uploadEntityId } = this;
      const result = await this.media.uploadImage(
        (uploadOwnerId ?? '').trim(),
        (uploadEntityId ?? '').trim(),
        file
      );
      if (this.destroyed || this.isDisabled() || !result.uploaded || !result.imageUrl
        || uploadOwnerId !== this.uploadOwnerId || uploadEntityId !== this.uploadEntityId) {
        return;
      }
      const slots = this.imageSlots();
      const replacedImageUrl = slots[normalizedSlotIndex];
      slots[normalizedSlotIndex] = result.imageUrl;
      this.updateUrls(slots);
      if (replacedImageUrl && replacedImageUrl !== result.imageUrl) {
        this.imageRemoved.emit(replacedImageUrl);
      }
      this.focusImageUrl(result.imageUrl, normalizedSlotIndex);
    } finally {
      this.uploadingSlotIndex = null;
      this.prepareSelection();
      this.uploadingChange.emit(false);
      if (input) {
        input.value = '';
      }
      this.refreshView();
    }
  }

  protected async copySlot(imageUrl: string, _slotIndex: number, event?: Event): Promise<void> {
    event?.stopPropagation();
    await this.copyToClipboard(imageUrl);
  }

  protected removeSlot(imageUrl: string, slotIndex: number, event?: Event): void {
    event?.stopPropagation();
    if (this.isDisabled()) {
      return;
    }
    this.onTouched();
    const slots = this.imageSlots();
    slots[this.clampSlotIndex(slotIndex)] = null;
    this.updateUrls(slots);
    this.imageRemoved.emit(imageUrl);
  }

  protected isDisabled(): boolean {
    return this.readOnly || this.isSlideshow || this.disabled || this.controlDisabled;
  }

  private normalizedImageUrls(imageUrls: readonly (string | null)[] | null | undefined): string[] {
    return Array.from(new Set((imageUrls ?? []).map(url => `${url ?? ''}`.trim()).filter(Boolean)));
  }

  private updateUrls(slots: readonly (string | null)[]): void {
    const images = this.presentation === 'cover' ? [...slots, ...this.localImageUrls.slice(1)] : slots;
    this.localImageUrls = this.normalizedImageUrls(images);
    this.prepareSlots();
    this.onValueChange([...this.localImageUrls]);
    this.refreshView();
  }

  private focusImageUrl(imageUrl: string, fallbackSlotIndex: number): void {
    const normalizedImageUrl = imageUrl.trim();
    const storedSlotIndex = this.localImageUrls.indexOf(normalizedImageUrl);
    const targetSlotIndex = storedSlotIndex >= 0
      ? storedSlotIndex
      : this.clampSlotIndex(fallbackSlotIndex);
    this.internalSelectedSlotIndex = targetSlotIndex;
    this.carouselIndex = this.pageForSlot(targetSlotIndex);
    this.scheduleViewportSync('auto');
  }

  private async copyToClipboard(imageUrl: string): Promise<void> {
    const link = await this.copyableImageLink(imageUrl);
    if (!link) {
      return;
    }
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(link);
        return;
      }
    } catch {
      // Fallback below.
    }
    this.copyWithFallback(link);
  }

  private async copyableImageLink(imageUrl: string): Promise<string> {
    const normalized = `${imageUrl ?? ''}`.trim();
    if (!normalized) {
      return normalized;
    }
    if (normalized.startsWith('data:image/')) {
      return this.objectUrlFromDataImage(normalized) ?? normalized;
    }
    if (normalized.startsWith('blob:') || normalized.startsWith('indexeddb:')) {
      return normalized;
    }
    if (/^https?:\/\//i.test(normalized)) {
      return normalized;
    }
    if (typeof window === 'undefined') {
      return normalized;
    }
    return new URL(normalized, window.location.origin).toString();
  }

  private objectUrlFromDataImage(imageUrl: string): string | null {
    if (typeof URL === 'undefined' || !URL.createObjectURL) {
      return null;
    }
    try {
      const parts = imageUrl.split(',', 2);
      if (parts.length !== 2) {
        return null;
      }
      const metadata = parts[0] ?? '';
      const payload = parts[1] ?? '';
      const contentType = /^data:([^;,]+)/i.exec(metadata)?.[1] ?? 'image/png';
      const binary = metadata.includes(';base64')
        ? atob(payload)
        : decodeURIComponent(payload);
      const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
      return URL.createObjectURL(new Blob([bytes], { type: contentType }));
    } catch {
      return null;
    }
  }

  private copyWithFallback(value: string): void {
    if (typeof document === 'undefined') {
      return;
    }
    const textarea = document.createElement('textarea');
    textarea.value = value;
    textarea.setAttribute('readonly', 'true');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand('copy');
    textarea.remove();
  }

  private normalizedSlotCount(): number {
    if (this.presentation === 'cover') return 1;
    if (this.isSlideshow || this.readOnly) return this.localImageUrls.length;
    const parsed = Math.trunc(Number(this.slotCount));
    if (!Number.isFinite(parsed)) {
      return 1;
    }
    return Math.max(1, Math.min(24, parsed));
  }

  private normalizedSelectedSlotIndex(): number | null {
    if (!this.isEditor) {
      return null;
    }
    const parsed = Math.trunc(Number(this.internalSelectedSlotIndex));
    if (!Number.isFinite(parsed) || parsed < 0 || parsed >= this.normalizedSlotCount()) {
      return null;
    }
    return parsed;
  }

  private emitSlotSelection(slotIndex: number): void {
    this.internalSelectedSlotIndex = this.clampSlotIndex(slotIndex);
    this.prepareSelection();
  }

  private previewSlotIndex(slots: readonly (string | null)[]): number {
    const selectedSlotIndex = this.normalizedSelectedSlotIndex();
    if (selectedSlotIndex !== null) {
      return selectedSlotIndex;
    }
    const firstFilledSlotIndex = slots.findIndex(slot => Boolean(slot?.trim()));
    return firstFilledSlotIndex >= 0 ? firstFilledSlotIndex : 0;
  }

  private emitVisibleSlotSelection(): void {
    if (!this.isEditor || this.slotsPerPage() !== 1) {
      return;
    }
    const visibleSlotIndex = this.slotPages[this.carouselIndex]?.[0];
    if (visibleSlotIndex === undefined) {
      return;
    }
    if (this.normalizedSelectedSlotIndex() === this.clampSlotIndex(visibleSlotIndex)) {
      return;
    }
    this.emitSlotSelection(visibleSlotIndex);
  }

  private refreshView(): void {
    this.changeDetectorRef.markForCheck();
    queueMicrotask(() => {
      try {
        this.changeDetectorRef.detectChanges();
      } catch {
        // The carousel may have been destroyed while an upload was completing.
      }
    });
  }

  private clampSlotIndex(slotIndex: number): number {
    const parsed = Math.trunc(Number(slotIndex));
    if (!Number.isFinite(parsed)) {
      return 0;
    }
    return Math.max(0, Math.min(this.normalizedSlotCount() - 1, parsed));
  }

  protected slotsPerPage(): number {
    if (this.isSlideshow || this.normalizedSlotCount() === 1) return 1;
    return isMobileViewport() ? 1 : 4;
  }

  private pageForSlot(slotIndex: number): number {
    return this.clampPageIndex(Math.floor(this.clampSlotIndex(slotIndex) / this.slotsPerPage()));
  }

  private clampPageIndex(pageIndex: number): number {
    const parsed = Math.trunc(Number(pageIndex));
    const maxPageIndex = Math.max(0, Math.ceil(this.normalizedSlotCount() / this.slotsPerPage()) - 1);
    if (!Number.isFinite(parsed)) {
      return 0;
    }
    return Math.max(0, Math.min(maxPageIndex, parsed));
  }

  private usesNativeSnap(): boolean {
    return isMobileViewport();
  }

  private scheduleViewportSync(behavior: ScrollBehavior): void {
    if (!this.usesNativeSnap()) {
      this.clearScrollLock();
      this.resetViewportScroll();
      return;
    }
    const targetPageIndex = this.carouselIndex;
    if (behavior === 'smooth') {
      this.carouselScrollLockTargetIndex = targetPageIndex;
      this.scheduleScrollLockRelease();
    } else {
      this.clearScrollLock();
    }

    const sync = () => {
      const viewport = this.carouselViewportRef?.nativeElement;
      if (!viewport) {
        return;
      }
      const targetLeft = this.pageOffsetLeft(viewport, targetPageIndex);
      if (targetLeft < 0) {
        return;
      }
      const previousScrollBehavior = viewport.style.scrollBehavior;
      viewport.style.scrollBehavior = behavior;
      viewport.scrollLeft = targetLeft;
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

  private scheduleScrollLockRelease(): void {
    if (this.carouselScrollLockTimer) {
      clearTimeout(this.carouselScrollLockTimer);
    }
    this.carouselScrollLockTimer = setTimeout(() => {
      this.carouselScrollLockTimer = null;
      const viewport = this.carouselViewportRef?.nativeElement;
      const finalPageIndex = viewport ? this.currentPageIndex(viewport) : this.carouselScrollLockTargetIndex;
      this.carouselScrollLockTargetIndex = null;
      if (finalPageIndex === null) {
        return;
      }
      if (this.carouselIndex === finalPageIndex) return;
      this.carouselIndex = finalPageIndex;
      this.prepareSelection();
      this.emitVisibleSlotSelection();
      this.changeDetectorRef.markForCheck();
    }, 96);
  }

  private clearScrollLock(): void {
    if (this.carouselScrollLockTimer) {
      clearTimeout(this.carouselScrollLockTimer);
      this.carouselScrollLockTimer = null;
    }
    this.carouselScrollLockTargetIndex = null;
  }

  private currentPageIndex(viewport: HTMLDivElement): number {
    const pages = Array.from(viewport.querySelectorAll<HTMLElement>('.image-carousel__page'));
    if (pages.length === 0) {
      return 0;
    }
    const currentLeft = viewport.scrollLeft;
    const maxLeft = Math.max(0, viewport.scrollWidth - viewport.clientWidth);
    let closestIndex = 0;
    let closestDistance = Number.POSITIVE_INFINITY;
    pages.forEach((page, index) => {
      const distance = Math.abs(Math.min(page.offsetLeft, maxLeft) - currentLeft);
      if (distance < closestDistance) {
        closestDistance = distance;
        closestIndex = index;
      }
    });
    return Math.max(0, Math.min(pages.length - 1, closestIndex));
  }

  private pageOffsetLeft(viewport: HTMLDivElement, pageIndex: number): number {
    const pages = Array.from(viewport.querySelectorAll<HTMLElement>('.image-carousel__page'));
    if (pages.length === 0) {
      return -1;
    }
    const targetIndex = Math.max(0, Math.min(pages.length - 1, pageIndex));
    return Math.max(0, Math.min(pages[targetIndex]?.offsetLeft ?? 0, viewport.scrollWidth - viewport.clientWidth));
  }

  private resetViewportScroll(): void {
    const viewport = this.carouselViewportRef?.nativeElement;
    if (viewport && viewport.scrollLeft !== 0) {
      viewport.scrollLeft = 0;
    }
  }
}
