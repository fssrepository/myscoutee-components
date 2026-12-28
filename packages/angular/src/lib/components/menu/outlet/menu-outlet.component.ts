import {
  APP_MENU_MARGIN_PX, appMenuMobileLayout, appMenuAlignment, appMenuAncestorBounds,
  appMenuListHeight, appMenuListWidth, appMenuOpensUp, appMenuViewport, type AppMenuBounds
} from '../../../../../../common/src/lib/components/menu/menu-layout';
import { appMenuResolveLiveValue } from '../../../../../../common/src/lib/components/menu/menu-summary';
import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  EventEmitter,
  Output,
  computed,
  inject,
  input
} from '@angular/core';

import { AppMenuComponent } from '../menu.component';
import { AppMenuDispatcher } from '../menu-dispatcher.service';
import type {
  AppMenuDispatchState,
  AppMenuItem,
  AppMenuItemSelectEvent
} from '../../../../../../common/src/lib/components/menu/menu.types';

@Component({
  selector: 'app-menu-outlet',
  standalone: true,
  imports: [CommonModule, AppMenuComponent],
  host: {
    '[class.app-menu-outlet--open]': 'activeMenu() !== null',
    '[class.app-menu-outlet--dock]': 'isDocked()',
    '[class.app-menu-outlet--fixed]': "activeMenu()?.panelMode === 'fixed'",
    '[style.left.px]': 'placement()?.left',
    '[style.top.px]': 'placement()?.top',
    '[style.--app-menu-panel-available-width]': 'placement()?.width',
    '[style.--app-menu-panel-available-height]': 'placement()?.height'
  },
  template: `
    @if (placement(); as layout) {
      @let menu = layout.menu;
      <app-menu
        [kind]="menu.kind"
        [layout]="menu.layout"
        [title]="menu.title"
        [filterable]="menu.filterable"
        [items]="layout.items"
        [model]="menu.model"
        [value]="menu.value"
        [open]="true"
        [openUp]="layout.openUp"
        [panelAlign]="layout.align"
        [panelMode]="menu.panelMode"
        [panelDockToHost]="layout.anchored"
        [closeOnSelect]="menu.closeOnSelect"
        (openChange)="onOpenChange($event, menu)"
        (itemSelect)="onItemSelect($event, menu)"
      ></app-menu>
    }
  `,
  styleUrl: '../../../../../../common/src/lib/components/menu/outlet/app-menu-outlet.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AppMenuOutletComponent<TId extends string = string, TContext = unknown> {
  private static readonly DESKTOP_PANEL_GAP_PX = 4;

  private readonly dispatcher = inject(AppMenuDispatcher);
  private readonly hostRef = inject(ElementRef<HTMLElement>);
  readonly menu = input<AppMenuDispatchState<TId, TContext> | null>(null);
  readonly items = input<readonly AppMenuItem<TId, TContext>[] | null>(null);

  @Output() readonly itemSelect = new EventEmitter<AppMenuItemSelectEvent<TId, TContext>>();

  protected readonly activeMenu = computed(() =>
    this.menu() ?? (this.dispatcher.activeMenu() as AppMenuDispatchState<TId, TContext> | null)
  );

  // The host and the panel must use the same measurement for a given anchor.
  protected readonly placement = computed(() => {
    const menu = this.activeMenu();
    if (!menu) return null;
    const items = this.items() ?? menu.items;
    const mobile = this.isMobileMenu(menu);
    const anchored = !mobile && !this.isBottomMenu(menu);
    const rect = menu.triggerRect;
    const align = menu.panelAlign === 'auto' ? 'end' : menu.panelAlign;
    if (mobile || (!anchored && !rect)) {
      return { menu, items, anchored, align, openUp: !mobile && menu.openUp, left: null, top: null, width: null, height: null };
    }

    const bounds = this.layoutBounds(menu);
    const margin = APP_MENU_MARGIN_PX;
    const gap = AppMenuOutletComponent.DESKTOP_PANEL_GAP_PX;
    const visible = this.visibleItems(menu, items);
    const width = Math.min(Math.max(0, bounds.right - bounds.left - 2 * margin), appMenuListWidth(visible));
    const panelAlign = rect && menu.panelAlign === 'auto' ? appMenuAlignment(rect, bounds, width) : align;
    const openUp = menu.openUp || (!!rect && appMenuOpensUp(rect, bounds, this.estimatedPanelHeight(menu, visible)));
    if (!anchored) {
      return { menu, items, anchored, align: panelAlign, openUp, left: null, top: null, width: null, height: null };
    }

    const start = panelAlign === 'start';
    const min = bounds.left + margin + (start ? 0 : width);
    const max = Math.max(min, bounds.right - margin - (start ? width : 0));
    const left = rect ? Math.min(Math.max(start ? rect.left : rect.right, min), max) : margin;
    const space = start ? bounds.right - left : left - bounds.left;
    const vertical = rect ? (openUp ? rect.top - bounds.top : bounds.bottom - rect.bottom) : 0;
    return {
      menu, items, anchored, align: panelAlign, openUp, left,
      top: rect ? (openUp ? rect.top - gap : rect.bottom + gap) : margin,
      width: `${Math.max(0, Math.floor(space - margin))}px`,
      height: rect ? `${Math.max(0, Math.floor(vertical - gap - margin))}px` : null
    };
  });

  constructor() {
    // Element scroll events do not bubble to window. Capture them so a menu
    // follows its trigger inside popup and SmartList scroll containers too.
    const windowRef = this.hostRef.nativeElement.ownerDocument.defaultView;
    if (!windowRef) return;
    const onScroll = (event: Event): void => {
      const menu = this.activeMenu();
      if (!menu || this.isControlledMenu(menu) || this.isBottomMenu(menu)
          || this.isMobileMenu(menu) || this.containsTarget(event.target)) return;
      this.dispatcher.refreshActiveRect();
    };
    windowRef.addEventListener('scroll', onScroll, { capture: true, passive: true });
    inject(DestroyRef).onDestroy(() => windowRef.removeEventListener('scroll', onScroll, true));
  }

  public containsTarget(target: EventTarget | null | undefined): boolean {
    return target instanceof Node && this.hostRef.nativeElement.contains(target);
  }

  public heightPx(): number {
    const height = this.hostRef.nativeElement.getBoundingClientRect().height;
    return Number.isFinite(height) ? Math.max(0, Math.ceil(height)) : 0;
  }

  public isDocked(): boolean {
    return this.activeMenu()?.panelMode === 'dock';
  }

  protected onOpenChange(open: boolean, menu: AppMenuDispatchState<TId, TContext>): void {
    if (this.isControlledMenu(menu)) {
      return;
    }
    if (!open) {
      this.dispatcher.close(menu.id);
    }
  }

  protected onItemSelect(
    event: AppMenuItemSelectEvent<string, unknown>,
    menu: AppMenuDispatchState<TId, TContext>
  ): void {
    const selectEvent: AppMenuItemSelectEvent<TId, TContext> = {
      ...(event as AppMenuItemSelectEvent<TId, TContext>),
      context: (event.context ?? menu.context) as TContext | undefined
    };
    if (!this.isControlledMenu(menu) && this.shouldCloseOnItemSelect(event, menu)) {
      this.dispatcher.close(menu.id);
    }
    this.itemSelect.emit(selectEvent);
  }

  private isControlledMenu(menu: AppMenuDispatchState<TId, TContext>): boolean {
    return this.menu()?.id === menu.id;
  }

  private shouldCloseOnItemSelect(
    event: AppMenuItemSelectEvent<string, unknown>,
    menu: AppMenuDispatchState<TId, TContext>
  ): boolean {
    if (event.action === 'remove') {
      return false;
    }
    return event.item.closeOnSelect ?? (menu.model?.layout === 'tabs' ? false : menu.closeOnSelect);
  }

  private isMobileMenu(menu: AppMenuDispatchState<TId, TContext>): boolean {
    return appMenuMobileLayout(menu.panelMode, this.dispatcher.mobile());
  }

  private isBottomMenu(menu: AppMenuDispatchState<TId, TContext>): boolean {
    return menu.panelMode === 'dock' || menu.panelMode === 'fixed';
  }

  private layoutBounds(menu: AppMenuDispatchState<TId, TContext>): AppMenuBounds {
    const viewport = this.dispatcher.viewport() ?? appMenuViewport();
    if (typeof window === 'undefined') {
      return viewport;
    }
    const triggerElement = menu.triggerElement ?? this.hostRef.nativeElement;
    // Shared menus render outside the list scroller. A popup constrains their
    // horizontal placement; vertical placement can use the visible screen.
    const popup = triggerElement.closest('.ui-popup__panel');
    if (popup) {
      const rect = popup.getBoundingClientRect();
      return { ...viewport, left: Math.max(viewport.left, rect.left), right: Math.min(viewport.right, rect.right) };
    }
    const { left, right } = appMenuAncestorBounds(triggerElement.parentElement, viewport,
      (element, style) => this.isMenuLayoutBoundary(element, style));
    return { ...viewport, left, right };
  }

  private isMenuLayoutBoundary(element: HTMLElement, style: CSSStyleDeclaration): boolean {
    const overflow = `${style.overflow} ${style.overflowX} ${style.overflowY}`;
    if (/(auto|scroll)/.test(overflow)) {
      return true;
    }
    const className = element.className.toString();
    if (/(popup-body|scroll-area|popup-panel|app-popup-panel)/.test(className)) {
      return true;
    }
    if (/(hidden|clip)/.test(overflow)) {
      return element.scrollHeight > element.clientHeight || element.scrollWidth > element.clientWidth;
    }
    return false;
  }

  private estimatedPanelHeight(
    menu: AppMenuDispatchState<TId, TContext>,
    items: readonly AppMenuItem<TId, TContext>[]
  ): number {
    const hasTitle = Boolean(`${appMenuResolveLiveValue(menu.title) ?? ''}`.trim());
    return appMenuListHeight(items.length, hasTitle, items.some(item => this.hasNestedItems(item)));
  }

  private hasNestedItems(item: AppMenuItem<TId, TContext>): boolean {
    return (item.items?.length ?? 0) > 0 || (item.model?.groups?.length ?? 0) > 0;
  }

  private visibleItems(
    menu: AppMenuDispatchState<TId, TContext>, items: readonly AppMenuItem<TId, TContext>[]
  ): readonly AppMenuItem<TId, TContext>[] {
    if (items.length > 0) {
      return items;
    }
    const fallbackItems: AppMenuItem<TId, TContext>[] = [];
    for (const group of menu.model?.groups ?? []) {
      fallbackItems.push(...(group.items ?? []));
    }
    return fallbackItems;
  }
}
