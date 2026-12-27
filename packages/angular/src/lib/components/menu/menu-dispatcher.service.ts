import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { isMobileViewport } from '@fssrepository/myscoutee-components/foundation';

import { appMenuAnchorRect, appMenuViewport } from '../../../../../common/src/lib/components/menu/menu-layout';
import type {
  AppMenuDispatchConfig,
  AppMenuDispatchState,
  AppMenuKind
} from '../../../../../common/src/lib/components/menu/menu.types';

const EMPTY_ITEMS: readonly never[] = [];

// Popups and dispatched menus default to a selector. Forms default to inline actions.
export function resolveAppMenu<TId extends string = string, TContext = unknown>(
  config: Pick<AppMenuDispatchConfig<TId, TContext>,
    'layout' | 'title' | 'filterable' | 'items' | 'model' | 'trigger'
    | 'panelAlign' | 'panelMode' | 'closeOnSelect'>,
  kind: AppMenuKind = 'select'
) {
  return {
    kind,
    layout: config.layout ?? 'row',
    title: config.title ?? null,
    filterable: config.filterable === true,
    items: config.items ?? EMPTY_ITEMS,
    model: config.model ?? null,
    trigger: config.trigger ?? null,
    panelAlign: config.panelAlign ?? 'auto',
    panelMode: config.panelMode ?? 'auto',
    closeOnSelect: config.closeOnSelect !== false
  };
}

@Injectable({ providedIn: 'root' })
export class AppMenuDispatcher {
  private readonly activeMenuRef = signal<AppMenuDispatchState | null>(null);

  readonly activeMenu = this.activeMenuRef.asReadonly();
  private readonly viewportRef = signal(typeof window === 'undefined' ? null : appMenuViewport());
  readonly viewport = this.viewportRef.asReadonly();
  readonly mobile = computed(() => isMobileViewport(this.viewport()?.right));

  constructor() {
    // All triggers in this scope share a single resize listener.
    if (typeof window === 'undefined') return;
    const onResize = () => {
      this.viewportRef.set(appMenuViewport());
      this.refreshActiveRect();
    };
    window.addEventListener('resize', onResize);
    inject(DestroyRef).onDestroy(() => window.removeEventListener('resize', onResize));
  }

  open(config: AppMenuDispatchConfig, triggerElement: HTMLElement | null): void {
    const activeMenu = this.activeMenuRef();
    if (activeMenu && activeMenu.id !== config.id) {
      activeMenu.onClose?.();
    }
    this.activeMenuRef.set(this.createState(config, triggerElement));
  }

  toggle(config: AppMenuDispatchConfig, triggerElement: HTMLElement | null): void {
    if (this.activeMenuRef()?.id === config.id) {
      this.close(config.id);
      return;
    }
    this.open(config, triggerElement);
  }

  close(id?: string): void {
    const activeMenu = this.activeMenuRef();
    if (!activeMenu || (id && activeMenu.id !== id)) {
      return;
    }
    activeMenu.onClose?.();
    this.activeMenuRef.set(null);
  }

  isOpen(id: string): boolean {
    return this.activeMenuRef()?.id === id;
  }

  refreshActiveRect(): void {
    const activeMenu = this.activeMenuRef();
    if (!activeMenu) {
      return;
    }
    this.activeMenuRef.set({
      ...activeMenu,
      triggerRect: appMenuAnchorRect(activeMenu.triggerElement)
    });
  }

  private createState(config: AppMenuDispatchConfig, triggerElement: HTMLElement | null): AppMenuDispatchState {
    return {
      ...config,
      ...resolveAppMenu(config, config.kind),
      value: config.value ?? null,
      openUp: config.openUp === true,
      triggerElement,
      triggerRect: appMenuAnchorRect(triggerElement),
      onClose: config.onClose ?? null
    };
  }
}
