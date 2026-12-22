import { I18nPipe } from '@fssrepository/myscoutee-components/foundation';
import { Component, computed, inject, ChangeDetectionStrategy } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ImageCarouselComponent } from '../image-carousel/image-carousel.component';
import { PopupComponent, PopupModel } from '@fssrepository/myscoutee-components/core';
import { ImageGalleryStore } from '@fssrepository/myscoutee-components/core';

@Component({
  selector: 'app-image-gallery-popup',
  standalone: true,
  imports: [I18nPipe, FormsModule, ImageCarouselComponent, PopupComponent],
  template: `
    @let request = store.request();
    @for (gallery of request ? [request] : []; track gallery.token) {
      <app-popup [model]="popupModel()">
        @if (store.error()) { <p class="gallery-error" role="alert">{{ 'image.gallery.saveFailed' | i18n }}</p> }
        @let presentation = gallery.readOnly ? (gallery.presentation ?? 'slideshow') : 'editor';
        <div class="gallery-content" [class.gallery-content--readonly]="presentation === 'slideshow'">
          <app-image-carousel
            [disabled]="store.saving()" (uploadingChange)="store.setUploading(gallery.token, $event)"
            [imageDetails]="gallery.imageDetails ?? {}" [detailsEditable]="!gallery.readOnly"
            [detailsConfig]="gallery.detailsConfig ?? {}"
            (imageDetailsChange)="store.updateDetails(gallery.token, $event)"
            [slotCount]="gallery.slotCount" [highlightFirst]="!gallery.readOnly"
            [presentation]="presentation" [readOnly]="gallery.readOnly"
            [slotImageVariant]="gallery.readOnly ? 'large' : 'small'" mediaFit="contain" imagePosition="center"
            [ariaLabel]="gallery.title" [uploadOwnerId]="gallery.uploadOwnerId" [uploadEntityId]="gallery.uploadEntityId"
            [ngModel]="gallery.images" (ngModelChange)="store.updateImages(gallery.token, $event)"
          ></app-image-carousel>
        </div>
      </app-popup>
    }
  `,
  changeDetection: ChangeDetectionStrategy.Eager,
  styles: [`
    .gallery-error { margin: .5rem 1rem; color: #b42318; }
    .gallery-content { display: flex; flex: 1; min-height: 0; padding: .9rem; }
    .gallery-content--readonly { padding: 0; }
  `]
})
export class ImageGalleryPopupComponent {
  protected readonly store = inject(ImageGalleryStore);
  protected readonly popupModel = computed<PopupModel>(() => {
    const gallery = this.store.request();
    return {
      title: gallery?.title,
      size: 'wide',
      height: 'full',
      bodyLayout: 'fill',
      backdropTone: 'dim',
      headerLayout: 'document',
      headerPalette: 'slate',
      mobilePresentation: 'fullscreen',
      showClose: !this.store.saving(),
      headerActions: !gallery?.readOnly && gallery?.onSave ? [{ id: 'save', guideFieldId: 'image-gallery-save', icon: 'check', ariaLabel: 'save', palette: this.store.invalid() ? 'danger' : 'success',
        disabled: this.store.saving() || this.store.uploading() || this.store.invalid() || !gallery.images.length }] : [],
      onAction: () => { if (gallery) void this.store.save(gallery.token); },
      onClose: () => this.store.close(gallery?.token)
    };
  });
}
