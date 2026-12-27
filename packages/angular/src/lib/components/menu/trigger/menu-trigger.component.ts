import { MENU_TRIGGER_HOST, MenuTriggerBase } from './menu-trigger.base';
import {
  ChangeDetectionStrategy,
  Component,
  HostBinding,
  ElementRef,
  OnChanges,
  OnDestroy,
  OnInit,
  SimpleChanges,
  Input,
  inject
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

import { I18nPipe } from '@fssrepository/myscoutee-components/foundation';
import { AppMenuDispatcher } from '../menu-dispatcher.service';
import { MenuPalettePipe, MenuPalettesComponent } from '../menu-palettes.component';
import type {
  AppMenuDispatchConfig, AppMenuItem, AppMenuKind, AppMenuLayout, AppMenuLiveValue, AppMenuModel,
  AppMenuPanelAlign, AppMenuPanelMode, AppMenuTrigger, AppMenuValueMap
} from '../../../../../../common/src/lib/components/menu/menu.types';

@Component({
  selector: 'app-menu-trigger',
  host: MENU_TRIGGER_HOST,
  standalone: true,
  imports: [MatIconModule, I18nPipe, MenuPalettePipe, MenuPalettesComponent],
  template: `
    <app-menu-palettes></app-menu-palettes>
    <div class="app-menu" [class.app-menu--open]="open">
      @let button = triggerView();
      @let image = button.image;
      @let fallback = button.fallback;
      <button
        type="button"
        class="app-menu__trigger motion-static"
        [class]="trigger?.palette | menuPalette"
        [class.app-menu__trigger--open]="open"
        [class.app-menu__trigger--static-icon]="trigger?.rotateIcon === false"
        [class.app-menu__trigger--label-hidden]="trigger?.hideLabel"
        [class.app-menu__trigger--collapsible]="trigger?.collapsible"
        [class.app-menu__trigger--placeholder]="button.placeholder"
        [class.app-menu__trigger--layout-field]="triggerLayout === 'field'"
        [class.app-menu__trigger--layout-pill]="triggerLayout === 'pill'"
        [class.app-menu__trigger--layout-icon]="triggerLayout === 'icon'"
        [disabled]="button.disabled"
        [attr.data-guide-field]="guideField"
        [attr.data-guide-items]="guideItemIds"
        [attr.aria-expanded]="open"
        [attr.aria-haspopup]="triggerAriaHasPopup"
        [attr.aria-label]="button.aria"
        (pointerdown)="onTriggerPointerDown($event)"
        (click)="toggleMenu($event)"
        >
        @if (image || fallback) {
          <span class="app-menu__trigger-image">
            @if (image; as imageUrl) {
              <img
                #menuImage [src]="imageUrl"
                [alt]="button.alt"
                (error)="showImageFallback(menuImage, true)"
                (load)="showImageFallback(menuImage, false)"
              />
              @if (fallback; as imageFallback) {
                <span data-app-menu-image-fallback hidden>{{ imageFallback }}</span>
              }
            } @else {
              <span>{{ fallback }}</span>
            }
          </span>
        } @else if (button.icon; as icon) {
          <mat-icon>{{ icon }}</mat-icon>
        }
        @if (!trigger?.hideLabel && button.label) {
          <span class="app-menu__trigger-label" data-i18n-ignore>{{ button.label | i18n }}</span>
        }
        @if (button.trailing; as trailingIcon) {
          <mat-icon
            class="app-menu__trigger-caret"
            [class.app-menu__trigger-caret--static]="!triggerCaretRotates"
            >
            {{ trailingIcon }}
          </mat-icon>
        }
        @if (button.counter; as triggerCount) {
          <span class="app-menu__counter app-menu__counter--trigger">
            {{ triggerCount }}
          </span>
        }
      </button>
    </div>
  `,
  styleUrl: '../../../../../../common/src/lib/components/menu/trigger/app-menu-trigger.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AppMenuTriggerComponent<TId extends string = string, TContext = unknown> extends MenuTriggerBase<TId, TContext> implements OnInit, OnChanges, OnDestroy {

  private static nextGeneratedId = 0;

  private readonly dispatcher = inject(AppMenuDispatcher);
  private readonly generatedId = `app-menu-trigger-${++AppMenuTriggerComponent.nextGeneratedId}`;
  private readonly host = inject(ElementRef<HTMLElement>);

  @Input() menuId = '';
  @Input() layout: AppMenuLayout = 'row';
  @Input() title: AppMenuLiveValue<string | null | undefined> = null;
  @Input() filterable = false;
  @Input() items: readonly AppMenuItem<TId, TContext>[] = [];
  @Input() model: AppMenuModel<TId, TContext> | null = null;
  @Input() value: AppMenuValueMap<TId> | null = null;
  @Input() trigger: AppMenuTrigger | null = null;
  @Input() openUp = false;
  @Input() closeOnSelect = true;
  @Input() kind: AppMenuKind = 'select';
  @Input() context: TContext | null = null;
  @Input() guideField: string | null = null;
  @Input() panelAlign: AppMenuPanelAlign | null = null;
  @Input() panelMode: AppMenuPanelMode | null = null;

  protected get isMobileViewport(): boolean {
    return this.dispatcher.mobile();
  }

  @HostBinding('class.app-menu-host--model-layout-tabs')
  protected get hostTabbedModelLayoutClass(): boolean {
    return this.isTabbedModelLayout;
  }

  @HostBinding('class.app-menu-host--layout-mobile')
  protected get hostMobileLayoutClass(): boolean {
    return this.isMobileViewport;
  }

  @HostBinding('class.app-menu-host--open')
  protected get hostOpenClass(): boolean {
    return this.open;
  }

  ngOnInit(): void {
    this.initializeTrigger();
  }

  ngOnChanges(changes: SimpleChanges): void {
    this.updateTriggerInputs(changes);
  }

  ngOnDestroy(): void {
    const menu = this.dispatcher.activeMenu();
    if (menu?.triggerElement && this.host.nativeElement.contains(menu.triggerElement)) {
      this.dispatcher.close(menu.id);
    }
  }

  protected get hasTrigger(): boolean {
    return true;
  }

  get open(): boolean {
    return this.dispatcher.isOpen(this.resolvedMenuId());
  }

  protected onTriggerPointerDown(event: Event): void {
    event.stopPropagation();
  }

  protected toggleMenu(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    if (this.triggerDisabled()) {
      return;
    }
    const wasOpen = this.open;
    this.dispatcher.toggle(this.dispatchConfig(), event.currentTarget as HTMLElement | null);
    if (!wasOpen) {
      this.refreshDispatchedRectAfterRender();
    }
  }

  private refreshDispatchedRectAfterRender(): void {
    if (typeof window === 'undefined') {
      return;
    }
    window.requestAnimationFrame(() => this.dispatcher.refreshActiveRect());
  }

  private dispatchConfig(): AppMenuDispatchConfig<TId, TContext> {
    return {
      id: this.resolvedMenuId(),
      kind: this.kind,
      layout: this.layout,
      title: this.title,
      filterable: this.filterable,
      items: this.items,
      model: this.model,
      value: this.value,
      trigger: this.trigger,
      context: this.context ?? undefined,
      openUp: this.openUp,
      panelAlign: this.panelAlign ?? undefined,
      panelMode: this.panelMode ?? undefined,
      closeOnSelect: this.closeOnSelect
    };
  }

  private resolvedMenuId(): string {
    return this.menuId || this.generatedId;
  }
}
