import type { SmartListPage } from './smart-list-page.adapter';

/** The first boundary is also the fallback before any row has crossed the header. */
export function stickyGroupLabel(
  boundaries: readonly HTMLElement[], scrollTop: number, headerHeight: number, firstLabel: string
): string {
  let index = 0;
  if (scrollTop > 1) {
    for (let i = boundaries.length - 1; i > 0; i--) {
      if (boundaries[i].offsetTop <= scrollTop + headerHeight + 1) {
        index = i;
        break;
      }
    }
  }
  return boundaries[index]?.dataset['groupLabel'] ?? firstLabel;
}

export function visiblePageLabel(
  pages: readonly Pick<SmartListPage, 'label'>[], index: number, label: string
): string | undefined {
  return label || pages[index]?.label || pages[0]?.label;
}

/** Use the same one-pixel tolerance for horizontal cards and vertical threads. */
export function firstVisibleRow(
  rows: readonly HTMLElement[], start: number, horizontal: boolean
): number | null {
  const endEdge = horizontal ? 'right' : 'bottom';
  const startEdge = horizontal ? 'left' : 'top';
  const row = rows.find(element => element.getBoundingClientRect()[endEdge] > start + 1)
    ?? rows.find(element => element.getBoundingClientRect()[startEdge] >= start - 1)
    ?? rows[0];
  const index = Number.parseInt(row?.dataset['smartListIndex'] ?? '', 10);
  return Number.isFinite(index) ? Math.max(0, index) : null;
}

export function scrollPadding(
  style: CSSStyleDeclaration | undefined, horizontal: boolean, stickyHeaderHeight: number
): number {
  const side = horizontal ? 'left' : 'top';
  const value = style && (style[horizontal ? 'scrollPaddingLeft' : 'scrollPaddingTop']
    || style.getPropertyValue('scroll-padding-' + side));
  const padding = Number.parseFloat(value ?? '');
  return Number.isFinite(padding) ? padding : horizontal ? 0 : stickyHeaderHeight;
}
