import { appMenuResolveLiveValue } from './menu-summary';
import type { AppMenuAnchorRect, AppMenuItem, AppMenuPanelMode } from './menu.types';

export const APP_MENU_MARGIN_PX = 8;
const MIN_PANEL_WIDTH_PX = 196;

export function appMenuMobileLayout(mode: AppMenuPanelMode, mobile: boolean): boolean {
  return mode === 'sheet' || (mode === 'auto' && mobile);
}

export function appMenuAnchorRect(trigger: HTMLElement | null): AppMenuAnchorRect | null {
  if (typeof trigger?.getBoundingClientRect !== 'function') return null;
  const { left, top, right, bottom, width, height } = trigger.getBoundingClientRect();
  return { left, top, right, bottom, width, height };
}

export interface AppMenuBounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export function appMenuViewport(): AppMenuBounds {
  if (typeof window === 'undefined') {
    return { left: 0, top: 0, right: MIN_PANEL_WIDTH_PX + 2 * APP_MENU_MARGIN_PX, bottom: 720 };
  }
  return {
    left: 0, top: 0,
    right: window.innerWidth || document.documentElement.clientWidth,
    bottom: window.innerHeight || document.documentElement.clientHeight
  };
}

export function appMenuOpensUp(rect: AppMenuBounds, bounds: AppMenuBounds, height: number): boolean {
  const above = Math.max(0, rect.top - bounds.top - APP_MENU_MARGIN_PX);
  const below = Math.max(0, bounds.bottom - rect.bottom - APP_MENU_MARGIN_PX);
  return below < height && above > below;
}

export function appMenuAlignment(rect: AppMenuBounds, bounds: AppMenuBounds, width: number): 'start' | 'end' {
  const right = Math.max(0, bounds.right - rect.left - APP_MENU_MARGIN_PX);
  const left = Math.max(0, rect.right - bounds.left - APP_MENU_MARGIN_PX);
  return right >= width || right >= left ? 'start' : 'end';
}

export function appMenuListWidth<TId extends string, TContext>(items: readonly AppMenuItem<TId, TContext>[]): number {
  let longest = 0;
  for (const item of items) {
    const label = `${appMenuResolveLiveValue(item.label) ?? appMenuResolveLiveValue(item.description) ?? ''}`.trim();
    longest = Math.max(longest, label.length);
  }
  return Math.min(448, Math.max(MIN_PANEL_WIDTH_PX, longest * 7.5 + 86));
}

export function appMenuListHeight(count: number, hasTitle: boolean, hasBranch: boolean): number {
  return Math.min(448, (hasTitle ? 34 : 0) + (hasBranch ? 38 : 0) + Math.max(1, count) * 40 + 18);
}

/** Intersect the first enclosing layout boundary with the visible viewport. */
export function appMenuAncestorBounds(
  parent: HTMLElement | null,
  viewport: AppMenuBounds,
  isBoundary: (element: HTMLElement, style: CSSStyleDeclaration) => boolean
): AppMenuBounds {
  while (parent && parent !== document.body && parent !== document.documentElement) {
    const style = window.getComputedStyle(parent);
    if (isBoundary(parent, style)) {
      const rect = parent.getBoundingClientRect();
      return {
        left: Math.max(viewport.left, rect.left),
        top: Math.max(viewport.top, rect.top),
        right: Math.min(viewport.right, rect.right),
        bottom: Math.min(viewport.bottom, rect.bottom)
      };
    }
    parent = parent.parentElement;
  }
  return viewport;
}

export function appMenuPanelBounds(triggerElement: HTMLElement, viewport: AppMenuBounds): AppMenuBounds {
  // Shared menus render outside the list scroller. A popup constrains their
  // horizontal placement; vertical placement can use the visible screen.
  const popup = triggerElement.closest('.ui-popup__panel');
  if (popup) {
    const rect = popup.getBoundingClientRect();
    return { ...viewport, left: Math.max(viewport.left, rect.left), right: Math.min(viewport.right, rect.right) };
  }
  const { left, right } = appMenuAncestorBounds(triggerElement.parentElement, viewport, isMenuLayoutBoundary);
  return { ...viewport, left, right };
}

function isMenuLayoutBoundary(element: HTMLElement, style: CSSStyleDeclaration): boolean {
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
