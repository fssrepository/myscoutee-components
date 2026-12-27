import type { ListQuery } from '../../foundation/list/list.types';
import type { SmartListConfig, SmartListGroup, SmartListGroupMarkerContext } from './smart-list.types';

/** Only adjacent rows share a heading. Offsets refer to the ungrouped list. */
export function groupSmartListItems<T>(items: readonly T[], label: ((item: T) => string) | null): SmartListGroup<T>[] {
  if (!label) return items.length ? [{ label: '', items: [...items], startIndex: 0 }] : [];
  const groups: SmartListGroup<T>[] = [];
  let index = 0;
  for (const item of items) {
    const text = label(item);
    const last = groups[groups.length - 1];
    if (last && last.label === text) last.items.push(item);
    else groups.push({ label: text, startIndex: index, items: [item] });
    index++;
  }
  return groups;
}

/** A fixed header already names the first group when the list cannot scroll. */
export function showSmartListGroupMarker<T, F extends object>(
  config: Pick<SmartListConfig<T, F>, 'showGroupMarker' | 'showFirstGroupMarker'>,
  context: Omit<SmartListGroupMarkerContext<T, F>, 'query'>,
  stickyHeader: boolean,
  getQuery: () => ListQuery<F>
): boolean {
  if (context.groupIndex === 0 && stickyHeader && !context.scrollable) return false;
  if (config.showGroupMarker) return config.showGroupMarker({ ...context, query: getQuery() });
  return context.groupIndex > 0 || config.showFirstGroupMarker !== false;
}
