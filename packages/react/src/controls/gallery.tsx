import { useContext, useEffect, useId, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { normalizeImageDetails, IMAGE_CAPTION_MAX_LENGTH, type ImageDetails, type ImageDetailsConfig,
  type ImageDetailsMap, type ImageCarouselPresentation } from '@shared/foundation/media/image-metadata';
import type { ImageGalleryRequest } from '@shared/stores/media/image-gallery.types';
import { UiContext, Icon, Indicator, useI18n, useMobileViewport, type ImageDetailsAdapter } from './ui';
import { Popup } from './popup';
import { AppMenu } from './menu';
import { LazyBgImage } from './lazy-image';
import { LocationInput } from './inputs';

export type { ImageGalleryRequest };
export interface ImageCarouselProps {
  images: readonly string[];
  onImagesChange?: (images: string[]) => void;
  onImageDetailsChange?: (details: ImageDetailsMap) => void;
  onImageRemoved?: (url: string) => void;
  onUploadingChange?: (busy: boolean) => void;
  onExpand?: () => void;
  upload?: (file: File) => Promise<string>;
  uploadOwnerId?: string;
  uploadEntityId?: string;
  imageDetails?: ImageDetailsMap;
  detailsConfig?: ImageDetailsConfig;
  detailsEditable?: boolean;
  slotCount?: number;
  disabled?: boolean;
  readOnly?: boolean;
  presentation?: ImageCarouselPresentation;
  highlightFirst?: boolean;
  slotImageVariant?: 'small' | 'medium' | 'large';
  mediaFit?: 'default' | 'contain' | 'cover';
  imagePosition?: 'default' | 'center-top' | 'center';
  ariaLabel?: string;
}

function normalizedImages(images: readonly string[]) {
  return [...new Set(images.map(url => url.trim()).filter(Boolean))];
}

export function ImageCarousel(props: ImageCarouselProps) {
  const {images, onImagesChange, onImageDetailsChange, onImageRemoved, onUploadingChange, onExpand,
    uploadOwnerId = '', uploadEntityId = 'image', imageDetails = {}, detailsConfig = {}, detailsEditable, upload,
    slotCount = 8, disabled, readOnly, presentation = 'slots', highlightFirst, slotImageVariant = 'small',
    mediaFit = 'default', imagePosition = 'default', ariaLabel = 'image.carousel.images'} = props;
  const {imageDetails: adapter, imageUrls, imageUpload} = useContext(UiContext);
  const mobile = useMobileViewport();
  const t = useI18n();
  const urls = normalizedImages(images);
  const captionId = useId();
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState(0);
  const [uploading, setUploading] = useState<number>();
  const [error, setError] = useState('');
  const [draft, setDraft] = useState<{url:string; value:ImageDetails}>();
  const [startX, setStartX] = useState<number>();
  const sequence = useRef(0);
  const current = useRef(props);
  current.current = props;
  const editor = presentation === 'editor';
  const cover = presentation === 'cover';
  const slideshow = presentation === 'slideshow';
  const locked = disabled || readOnly || slideshow;
  const busy = uploading !== undefined;
  const capacity = Number.isFinite(slotCount) ? Math.max(1, Math.min(24, Math.trunc(slotCount))) : 1;
  const count = cover ? 1 : slideshow || readOnly ? urls.length : capacity;
  const perPage = mobile || cover || slideshow || count === 1 ? 1 : 4;
  const pages = Math.ceil(count / perPage);
  const active = Math.max(0, Math.min(page, pages - 1));
  const size = Math.min(perPage, count - active * perPage);
  const preview = urls[Math.min(selected, urls.length - 1)];
  const variant = (url: string, size: 'small'|'medium'|'large') => url && (imageUrls?.variantUrl(url, size) ?? url);
  const field = draft && adapter?.field(draft.value, detailsConfig, !!readOnly);
  const normalize = (details: ImageDetailsMap, next: string[]) => adapter?.normalize(details, next) ?? normalizeImageDetails(details, next);
  useEffect(() => {
    setDraft(undefined);
    setError('');
    setPage(0);
    setSelected(0);
    setUploading(undefined);
    return () => { sequence.current++; };
  }, [uploadOwnerId, uploadEntityId, presentation, readOnly]);
  useEffect(() => {
    if (disabled) setDraft(undefined);
  }, [disabled]);
  useEffect(() => {
    if (!busy) return;
    onUploadingChange?.(true);
    return () => onUploadingChange?.(false);
  }, [busy]);

  async function pick(file: File | undefined, index: number) {
    if (!file || locked || busy) return;
    const token = ++sequence.current;
    setUploading(index);
    setError('');
    try {
      const result = upload ? await upload(file) : await imageUpload?.uploadImage(uploadOwnerId, uploadEntityId, file);
      const url = typeof result === 'string' ? result : result?.uploaded && result.imageUrl;
      if (sequence.current !== token || current.current.disabled || current.current.readOnly) return;
      if (!url || !url.trim()) throw new Error(t('image.gallery.saveFailed'));
      const next = normalizedImages(current.current.images);
      const replaced = next[index];
      // A newer change to this slot wins. Keep independent edits made during the upload.
      if (replaced !== urls[index]) return;
      next[Math.min(index, next.length)] = url;
      const updated = normalizedImages(next);
      const slot = updated.indexOf(url.trim());
      setSelected(slot);
      setPage(Math.floor(slot / perPage));
      current.current.onImagesChange?.(updated);
      if (replaced && replaced !== url.trim()) current.current.onImageRemoved?.(replaced);
    } catch {
      if (sequence.current === token) setError(t('image.gallery.saveFailed'));
    } finally {
      if (sequence.current === token) setUploading(undefined);
    }
  }
  function navigate(index: number) {
    if (index < 0 || index >= pages || busy) return;
    setPage(index);
    setSelected(index * perPage);
  }
  function arrow(forward: boolean) {
    return <button type="button" className={'image-carousel__arrow image-carousel__arrow--' + (forward ? 'next' : 'prev')}
      aria-label={t(forward ? 'image.carousel.next' : 'image.carousel.previous')} disabled={busy}
      onClick={() => navigate(active + (forward ? 1 : -1))}><Icon name={forward ? 'chevron_right' : 'chevron_left'}/></button>;
  }
  function slot(index: number) {
    const url = urls[index];
    const details = imageDetails[url];
    const invalid = detailsEditable && url && adapter && !adapter.valid(details, detailsConfig);
    const label = t(url ? 'replace.image.slot' : 'upload.image.slot') + ' ' + (index + 1);
    return <LazyBgImage key={index} className={'image-carousel__slot' + (url ? ' is-filled' : '') + (index === selected ? ' is-selected' : '')
      + (uploading === index ? ' is-uploading' : '') + (highlightFirst && !index ? ' is-primary' : '') + (invalid ? ' has-details-error' : '')}
      src={variant(url, slideshow ? 'large' : slotImageVariant)}>
      {slideshow && details?.location && <a className="image-carousel__location" target="_blank" rel="noopener noreferrer"
        href={'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(details.location)}
        aria-label={details.location}><Icon name="location_on"/></a>}
      {slideshow && details?.caption && <p className="image-carousel__caption">{details.caption}</p>}
      {!cover && <span className="image-carousel__slot-index">{index + 1}</span>}
      {uploading === index ? <span className="image-carousel__upload-ring" aria-label={t('uploading.image')}><Indicator kind="spinner-ring"/></span>
        : url ? <>
          {((readOnly && editor) || (!locked && detailsEditable)) && <button type="button" disabled={busy || disabled}
            className="image-carousel__slot-action image-carousel__slot-action--details" data-guide-field="image-details"
            aria-label={t('image.details.title')} onClick={() => setDraft({url,value:{...(imageDetails[url] ?? {location:'', caption:''})}})}>
            <Icon name={readOnly ? 'info' : 'edit_note'}/></button>}
          {!locked && !detailsEditable && <button type="button" className="image-carousel__slot-action image-carousel__slot-action--copy" data-guide-field="image-copy"
            aria-label={t('copy.image.link')} onClick={async () => {
              const token = sequence.current;
              try {
                const source = imageUrls?.resolveSourceUrl(url) ?? url;
                await navigator.clipboard.writeText(new URL(source, window.location.origin).href);
                if (sequence.current === token) setError('');
              } catch {
                if (sequence.current === token) setError(t('invite.external.copy.failed'));
              }
            }}><Icon name="content_copy"/></button>}
          {!locked && !cover && <button type="button" className={'image-carousel__slot-action image-carousel__slot-action--remove' +
            (detailsEditable ? ' image-carousel__slot-action--left' : '')}
            data-guide-field="image-remove" aria-label={t('remove.image')} disabled={busy}
            onClick={() => { onImagesChange?.(urls.filter(item => item !== url)); onImageRemoved?.(url); }}><Icon name="close"/></button>}
        </> : !locked && <span className="image-carousel__slot-add">+</span>}
      {!locked ? <>
        <input type="file" className="image-carousel__slot-input" accept="image/*" disabled={busy} aria-label={label}
          onChange={event => {
            void pick(event.target.files?.[0], index);
            event.target.value = '';
          }}/>
        <button type="button" className="image-carousel__slot-hit" disabled={busy} aria-label={label}
          data-guide-field={url ? 'image-replace' : 'image-upload'} onClick={event => {
            setSelected(index);
            if (!editor || !url || selected === index) (event.currentTarget.previousElementSibling as HTMLInputElement).click();
          }}/>
      </> : readOnly && editor && url && <button type="button" className="image-carousel__slot-hit" aria-pressed={selected === index}
        aria-label={t('image.carousel.images') + ' ' + (index + 1)} onClick={() => setSelected(index)}/>}
    </LazyBgImage>;
  }
  const modifiers = [presentation, cover && 'compact', editor && 'preview', count === 1 && 'single-slot', 'media-fit-' + mediaFit, 'image-position-' + imagePosition];
  return <div data-ui="app-image-carousel" className={'image-carousel-host ' +
    modifiers.filter(Boolean).map(value => 'image-carousel-host--' + value).join(' ')}>
    <div className="image-carousel" style={{'--image-slots-per-page':perPage} as CSSProperties}
      role="region" aria-label={t(ariaLabel)} aria-roledescription="carousel">
      {editor && <LazyBgImage data-guide-field="image-preview" className={'image-carousel__preview' + (preview ? '' : ' is-empty')} src={variant(preview, 'large')}>
        {!preview && <span>{t('select.a.slot.to.upload.an.image')}</span>}
        {busy && <span className="image-carousel__preview-ring"><Indicator kind="spinner-ring"/></span>}
      </LazyBgImage>}
      <div className="image-carousel__carousel">
        {cover && <button type="button" className="image-carousel__expand" aria-label={t('image.carousel.expand')}
          data-guide-field="image-gallery-expand" disabled={disabled || busy} onClick={onExpand}><span>{urls.length} / {capacity}</span><Icon name="chevron_right"/></button>}
        {!count && <div className="image-carousel__empty">{t('no.image')}</div>}
        {active > 0 && arrow(false)}
        <div className="image-carousel__window" onTouchStart={e => setStartX(e.touches[0]?.clientX)}
          onTouchEnd={e => {
            const delta = (startX ?? 0) - e.changedTouches[0].clientX;
            if (startX != null && Math.abs(delta) > 40) navigate(active + Math.sign(delta));
            setStartX(undefined);
          }}>
          <div className="image-carousel__strip"><div className="image-carousel__page"
            style={{'--image-page-slots':size, '--image-page-share':size / perPage} as CSSProperties}>
            {Array.from({length:size}, (_, i) => slot(active * perPage + i))}
          </div></div>
        </div>
        {active + 1 < pages && arrow(true)}
        {pages > 1 && <div className="image-carousel__dots" data-guide-field="image-pages">
          {Array.from({length:pages}, (_, i) => <button key={i} type="button" className={'image-carousel__dot' + (active === i ? ' is-active' : '')}
            aria-label={t('show.image.slot.page') + ' ' + (i + 1)} aria-current={active === i} onClick={() => navigate(i)}/>)}
        </div>}
      </div>
    </div>
    {error && <p role="alert">{error}</p>}
    {draft && urls.includes(draft.url) && <Popup model={{title:'image.details.title', size:'small', mobilePresentation:'compact',
      headerActions:readOnly ? [] : [{id:'save', guideFieldId:'image-details-save', icon:'check', disabled:locked ||
        draft.value.location.length > 240 || draft.value.caption.length > IMAGE_CAPTION_MAX_LENGTH ||
        (adapter && !adapter.valid(draft.value, detailsConfig))}], onClose:() => setDraft(undefined),
      onAction:() => {
        if (locked || !detailsEditable) return;
        onImageDetailsChange?.(normalize({...imageDetails, [draft.url]: draft.value}, urls));
        setDraft(undefined);
      }}}>
      <div className="image-carousel__details-form">
        {field && <div className="image-carousel__event-field" data-guide-field={field.guideFieldId}>
          <span>{t(field.label)}{field.required && <span className="required-star">*</span>}</span>
          <AppMenu items={field.items} disabled={locked} onItemSelect={async () => {
            const value = await field.select?.();
            if (value) setDraft(old => old === draft ? {...draft, value} : old);
          }}/>{field.description && <p>{t(field.descriptionLabel || '')} {field.description}</p>}</div>}
        {(!adapter || adapter.showLocation(detailsConfig, !!readOnly)) && <div data-guide-field="image-location">
          <LocationInput value={draft.value.location} readOnly={locked}
            onChange={location => setDraft({...draft, value:{...draft.value, location:location.slice(0,240)}})}/></div>}
        <label className="image-carousel__caption-label" htmlFor={captionId}>{t('image.details.caption')}
          {!readOnly && <small>{IMAGE_CAPTION_MAX_LENGTH - draft.value.caption.length}</small>}
        </label>
        <textarea id={captionId} rows={2} maxLength={IMAGE_CAPTION_MAX_LENGTH}
          value={draft.value.caption} readOnly={locked} data-guide-field="image-caption"
          onChange={e => setDraft({...draft, value:{...draft.value, caption:e.target.value.replace(/\s+/g,' ').slice(0,IMAGE_CAPTION_MAX_LENGTH)}})}/>
      </div>
    </Popup>}
  </div>;
}

interface Gallery extends ImageGalleryRequest {token: object; id: number; saving: boolean; uploading: boolean; error: boolean}

export class ImageGalleryStore {
  private sequence = 0;
  private gallery: Gallery | null = null;
  private listeners = new Set<() => void>();
  constructor(private readonly adapter?: ImageDetailsAdapter) {}
  read = () => this.gallery;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };
  private set(value: Gallery | null) {
    this.gallery = value;
    this.listeners.forEach(callback => callback());
  }
  private normalized(details: ImageDetailsMap | undefined, images: readonly string[]) {
    return this.adapter?.normalize(details, images) ?? normalizeImageDetails(details, images);
  }
  open(request: ImageGalleryRequest) {
    const token = {};
    this.set({...request, token, id:++this.sequence, images:[...request.images],
      imageDetails:this.normalized(request.imageDetails, request.images), saving:false, uploading:false, error:false});
    return token;
  }
  close(token?: object) {
    if (!token || token === this.gallery?.token) this.set(null);
  }
  invalid() {
    const current = this.gallery;
    return !!this.adapter && !!current?.images.some(url => !this.adapter!.valid(current.imageDetails?.[url], current.detailsConfig ?? {}));
  }
  setUploading(token: object, uploading: boolean) {
    if (token === this.gallery?.token) this.set({...this.gallery, uploading});
  }
  updateImages(token: object, images: string[]) {
    const current = this.gallery;
    if (!current || current.token !== token || current.readOnly || current.saving || images.length > current.slotCount) return;
    const imageDetails = this.normalized(current.imageDetails, images);
    this.set({...current, images, imageDetails});
    current.onDetailsChange?.(imageDetails);
    current.onChange?.(images);
  }
  updateDetails(token: object, details: ImageDetailsMap) {
    const current = this.gallery;
    if (!current || current.token !== token || current.readOnly || current.saving) return;
    const imageDetails = this.normalized(details, current.images);
    this.set({...current, imageDetails});
    current.onDetailsChange?.(imageDetails);
  }
  async save(token: object) {
    const current = this.gallery;
    if (!current || current.token !== token || !current.onSave || current.readOnly || current.saving ||
        current.uploading || this.invalid() || !current.images.length) return;
    this.set({...current, saving:true, error:false});
    try {
      await current.onSave([...current.images], this.normalized(current.imageDetails, current.images));
      this.close(token);
    } catch {
      if (token === this.gallery?.token) this.set({...current, saving:false, error:true});
    }
  }
}

export function ImageGalleryPopup({store, upload}: {store: ImageGalleryStore; upload?:ImageCarouselProps['upload']}) {
  const gallery = useSyncExternalStore(store.subscribe, store.read, store.read);
  if (!gallery) return null;
  const {token, saving, uploading, readOnly, images, onSave, title, presentation, error} = gallery;
  return <Popup key={gallery.id} model={{title, size:'wide', height:'full', bodyLayout:'fill', backdropTone:'dim',
    showClose:!saving, closeOnBackdrop:!saving, onClose:() => store.close(token), errorMessage:error ? 'image.gallery.saveFailed' : '',
    headerActions:!readOnly && onSave ? [{id:'save',icon:'check', disabled:saving || uploading || store.invalid() || !images.length}] : [],
    onAction:() => void store.save(token)}}>
    <ImageCarousel {...gallery} disabled={saving} upload={upload} onUploadingChange={value => store.setUploading(token, value)}
      detailsEditable={!readOnly} onImagesChange={images => store.updateImages(token, images)}
      onImageDetailsChange={details => store.updateDetails(token, details)}
      presentation={readOnly ? presentation ?? 'slideshow' : 'editor'} highlightFirst={!readOnly}
      slotImageVariant={readOnly ? 'large' : 'small'} mediaFit="contain" imagePosition="center" ariaLabel={title}/>
  </Popup>;
}

export function ImageGallery({title = 'image.carousel.images', ...props}: ImageCarouselProps & {title?: string}) {
  const {imageDetails} = useContext(UiContext);
  const [store] = useState(() => new ImageGalleryStore(imageDetails));
  const {readOnly = false, images, slotCount = 8, uploadOwnerId = '', uploadEntityId = 'image'} = props;
  useEffect(() => () => store.close(), [store, uploadOwnerId, uploadEntityId, slotCount, readOnly]);
  return <>
    <ImageCarousel {...props} presentation="cover" onExpand={() =>
      store.open({images, title, readOnly, slotCount, uploadOwnerId, uploadEntityId,
        detailsConfig:props.detailsConfig, imageDetails:props.imageDetails, onChange:props.onImagesChange,
        onDetailsChange:props.onImageDetailsChange})}/>
    <ImageGalleryPopup store={store} upload={props.upload}/>
  </>;
}
