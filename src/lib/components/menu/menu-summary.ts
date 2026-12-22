import type {
  AppMenuContent,
  AppMenuCounter,
  AppMenuCounterValue,
  AppMenuGroup,
  AppMenuItem,
  AppMenuLiveValue,
  AppMenuModel,
  AppMenuTrigger,
  AppMenuTriggerLayout,
  AppMenuValueKey
} from './menu.types';

const CLOSE_TRIGGER_ICONS: readonly string[] = ['add', 'add_box', 'add_circle', 'more_horiz', 'more_vert'];

export interface AppMenuModelSummaryResult {
  label: string;
  counter: AppMenuCounter | AppMenuCounterValue | null;
  selectedCount: number;
}

export interface AppMenuModelSummarySelection {
  value: unknown;
}

export function visitAppMenuItems<TId extends string, TContext>(
  menu: AppMenuContent<TId, TContext>,
  visit: (item: AppMenuItem<TId, TContext>, palette?: AppMenuGroup<TId, TContext>['palette']) => void
): void {
  const seen = new Set<AppMenuItem<TId, TContext>>();
  function walk(content: AppMenuContent<TId, TContext>, palette?: AppMenuGroup<TId, TContext>['palette']): void {
    for (const item of content.items ?? []) {
      if (seen.has(item)) continue;
      seen.add(item);
      visit(item, palette);
      walk(item, palette);
    }
    for (const group of content.model?.groups ?? []) {
      walk(group, group.palette);
    }
  }
  walk(menu);
}

export function appMenuModelSummary<TId extends string = string, TContext = unknown>(
  model: AppMenuModel<TId, TContext> | null | undefined,
  selection: AppMenuModelSummarySelection | null = null
): AppMenuModelSummaryResult {
  const summary = model?.summary ?? null;
  if (!model || !summary) {
    return {
      label: '',
      counter: null,
      selectedCount: 0
    };
  }

  const labels = appMenuSelectedLabels(model, selection);
  const maxLabels = Math.max(1, Math.trunc(Number(summary.maxLabels) || 1));
  const visibleLabels = labels.slice(0, maxLabels);
  const label = visibleLabels.length > 0
    ? visibleLabels.join(', ')
    : `${appMenuResolveLiveValue(summary.emptyLabel) ?? ''}`.trim();
  const counter = appMenuSummaryCounter(labels.length, maxLabels, summary.counter ?? 'overflow');

  return {
    label,
    counter,
    selectedCount: labels.length
  };
}

export function appMenuResolveLiveValue<T>(value: AppMenuLiveValue<T> | null | undefined): T | null | undefined {
  if (typeof value === 'function') {
    return (value as () => T)();
  }
  return value;
}

export function appMenuAlertCounter<TId extends string = string, TContext = unknown>(
  items: readonly AppMenuItem<TId, TContext>[] = [],
  model: AppMenuModel<TId, TContext> | null | undefined = null
): AppMenuCounter | AppMenuCounterValue | null {
  let numericTotal = 0;
  let fallbackLabel = '';

  visitAppMenuItems({ items, model }, item => {
    if (item.counterTone === 'alert') {
      const value = appMenuCounterValue(item.counter);
      if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
        numericTotal += Math.trunc(value);
      } else if (!fallbackLabel) {
        fallbackLabel = `${value ?? ''}`.trim();
      }
    }
  });
  if (numericTotal > 0) {
    return { value: numericTotal, max: 99 };
  }
  return fallbackLabel || null;
}

export function appMenuCounterConfig(
  counter: AppMenuCounter | AppMenuCounterValue | null | undefined
): AppMenuCounter | null {
  if (counter === null || counter === undefined) {
    return null;
  }
  if (typeof counter === 'object' && 'value' in counter) {
    return counter;
  }
  return { value: counter };
}

export function appMenuCounterValue(counter: AppMenuCounter | AppMenuCounterValue | null | undefined): number | string | null | undefined {
  return appMenuResolveLiveValue(appMenuCounterConfig(counter)?.value ?? null);
}

function counterVisible(value: number | string | null | undefined): boolean {
  return typeof value === 'number' ? Number.isFinite(value) && value > 0 : !!value?.trim();
}

function counterLabel(value: number | string | null | undefined, limit?: number): string {
  if (typeof value !== 'number') return String(value ?? '').trim();
  const max = Math.max(1, Math.trunc(Number(limit) || 99));
  return value > max ? `${max}+` : String(Math.trunc(value));
}

export function appMenuCounterVisible(counter: AppMenuCounter | AppMenuCounterValue | null | undefined): boolean {
  return counterVisible(appMenuCounterValue(counter));
}

export function appMenuCounterLabel(counter: AppMenuCounter | AppMenuCounterValue | null | undefined): string {
  return counterLabel(appMenuCounterValue(counter), appMenuCounterConfig(counter)?.max);
}

export function appMenuVisibleCounterLabel(counter: AppMenuCounter | AppMenuCounterValue | null | undefined): string {
  const config = appMenuCounterConfig(counter);
  const value = appMenuResolveLiveValue(config?.value);
  return counterVisible(value) ? counterLabel(value, config?.max) : '';
}

export function appMenuTriggerImageUrl(trigger: AppMenuTrigger | null): string {
  return `${appMenuResolveLiveValue(trigger?.imageUrl) ?? ''}`.trim();
}

export function appMenuTriggerImageAlt(trigger: AppMenuTrigger | null, label: () => string): string {
  return `${appMenuResolveLiveValue(trigger?.imageAlt) ?? label()}`.trim();
}

export function appMenuImageLabelFallback(label: string): string {
  return Array.from(label.trim())[0]?.toLocaleUpperCase() ?? '';
}

export function appMenuTriggerImageFallback(
  trigger: AppMenuTrigger | null, label: () => string, imageUrl?: string
): string {
  const configured = `${appMenuResolveLiveValue(trigger?.imageFallback) ?? ''}`.trim();
  return configured || ((imageUrl ?? appMenuTriggerImageUrl(trigger)) ? appMenuImageLabelFallback(label()) : '');
}

export function appMenuTriggerIcon(
  trigger: AppMenuTrigger | null, open: boolean, fab: boolean, selectLike: boolean, layout: AppMenuTriggerLayout
): string {
  if (open) {
    const configuredOpenIcon = appMenuResolveLiveValue(trigger?.closeIcon ?? trigger?.openIcon);
    if (configuredOpenIcon !== null && configuredOpenIcon !== undefined) return `${configuredOpenIcon}`.trim();
    const baseIcon = `${appMenuResolveLiveValue(trigger?.icon) ?? ''}`.trim();
    if ((layout === 'icon' || trigger?.hideLabel === true)
        && CLOSE_TRIGGER_ICONS.includes(baseIcon)) return 'close';
    if (!baseIcon && selectLike) return '';
    return `${baseIcon || 'close'}`.trim();
  }
  const configuredIcon = appMenuResolveLiveValue(trigger?.icon);
  if (!configuredIcon && fab) return 'add';
  if (!configuredIcon && selectLike) return '';
  return `${configuredIcon ?? 'more_vert'}`.trim();
}

export function appMenuTriggerTrailingIcon(
  trigger: AppMenuTrigger | null, open: boolean, customAction: boolean, selectLike: boolean, layout: AppMenuTriggerLayout
): string {
  const configuredIcon = appMenuResolveLiveValue(open
    ? trigger?.closeTrailingIcon ?? trigger?.openTrailingIcon ?? trigger?.trailingIcon
    : trigger?.trailingIcon);
  if (configuredIcon !== null && configuredIcon !== undefined) return `${configuredIcon}`.trim();
  if (trigger?.hideLabel === true || customAction) return '';
  return selectLike && layout !== 'icon' ? 'expand_more' : '';
}

function appMenuSelectedLabels<TId extends string, TContext>(
  model: AppMenuModel<TId, TContext>,
  selection: AppMenuModelSummarySelection | null
): string[] {
  const selectedLabels: string[] = [];
  const seenLabels = new Set<string>();
  visitAppMenuItems({ model }, item => {
    if (item.kind === 'divider' || item.kind === 'section') return;
    if (!appMenuResolveLiveValue(item.active) && !appMenuResolveLiveValue(item.checked)
      && (!selection || !appMenuItemSelectedByValue(item, selection.value, model.valueKey))) return;
    const label = `${appMenuResolveLiveValue(item.label) ?? ''}`.trim();
    const key = label.toLowerCase();
    if (label && !seenLabels.has(key)) {
      selectedLabels.push(label);
      seenLabels.add(key);
    }
  });
  return selectedLabels;
}

export function appMenuItemSelectedByValue<TId extends string, TContext>(
  item: AppMenuItem<TId, TContext>, selectedValue: unknown, valueKey?: AppMenuValueKey | null
): boolean {
  const itemValue = item.value !== undefined ? item.value : item.id;
  if (Array.isArray(selectedValue)) {
    return selectedValue.some(value => appMenuValuesEqual(value, itemValue, valueKey));
  }
  return appMenuValuesEqual(selectedValue, itemValue, valueKey);
}

export function appMenuValuesEqual(first: unknown, second: unknown, valueKey?: AppMenuValueKey | null): boolean {
  if (Array.isArray(first) && Array.isArray(second)) {
    return first.length === second.length
      && first.every((value, index) => appMenuValuesEqual(value, second[index], valueKey));
  }
  if (!valueKey) {
    return Object.is(first, second);
  }
  return Object.is(appMenuValueIdentity(first, valueKey), appMenuValueIdentity(second, valueKey));
}

export function appMenuValueIdentity(value: unknown, valueKey: AppMenuValueKey): unknown {
  if (typeof valueKey === 'function') {
    return valueKey(value);
  }
  if (value && typeof value === 'object' && valueKey in value) {
    return (value as Record<string, unknown>)[valueKey];
  }
  return value;
}

function appMenuSummaryCounter(
  selectedCount: number,
  maxLabels: number,
  mode: 'overflow' | 'count' | 'none'
): AppMenuCounterValue | null {
  if (selectedCount <= 0 || mode === 'none') {
    return null;
  }
  if (mode === 'count') {
    return selectedCount;
  }
  const overflow = selectedCount - maxLabels;
  return overflow > 0 ? `+${overflow}` : null;
}

/** Current menu inventory for the guide, including items in unopened branches. */
export function appMenuGuideItemIds(
  items: readonly AppMenuItem[] = [], model: AppMenuModel | null = null
): string {
  const ids = new Set<string>();
  visitAppMenuItems({ items, model }, item => ids.add(item.guideId ?? item.id));
  return [...ids].join('\n');
}
