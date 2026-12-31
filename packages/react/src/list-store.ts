import { firstValueFrom, fromEvent, isObservable, takeUntil, type Observable } from 'rxjs';
import { UiTaskScheduler, type UiPollCoordinator, type ListQuery, type PageResult } from './foundation';
import {
  compareSmartListLocalSortKeys,
  smartListLocalSortKeyFromItem
} from '@shared/components/smart-list/smart-list-local-sort';
import { smartListItemKeyFromItem } from '@shared/components/smart-list/smart-list-item-key';
import type {
  SmartListConfig as SharedConfig,
  SmartListConfigValue,
  SmartListLoadContext,
  SmartListPollDeltaConfig,
  SmartListPollDeltaResult,
  SmartListPollDeltaSnapshot
} from '@shared/components/smart-list/smart-list.types';

type Read<T> = Promise<T> | Observable<T> | T;
export type SmartListLoadPage<T, F extends object = object> = (
  query: ListQuery<F>,
  context: SmartListLoadContext
) => Read<PageResult<T>>;
export type SmartListConfig<T, F extends object = object> = Omit<SharedConfig<T, F>, 'pollDelta'> & {
  lookupKey?: (item: T) => string | undefined;
  pollDelta?: Omit<SmartListPollDeltaConfig<T, F>, 'load'> & {
    load: (
      query: ListQuery<F>,
      snapshot: SmartListPollDeltaSnapshot,
      context: SmartListLoadContext
    ) => Read<SmartListPollDeltaResult<T>>;
  };
};
type Target<T> = string | number | ((item: T, index: number) => boolean);
type Update<T> = Partial<T> | ((item: T, index: number) => T);
type WindowOptions = { total?: number; hasMore?: boolean; nextCursor?: string | null };
type Options = { totalDelta?: number; loadedRange?: 'any' | 'before-or-within' };
export interface SmartListHandle<T> {
  itemsSnapshot(): readonly T[];
  visibleItemByKey(key: string | number): T | undefined;
  visibleItemByLookupKey(key: string): T | undefined;
  patchVisibleItemByKey(key: string | number, update: Update<T>): boolean;
  patchVisibleItemsByKey(keys: Iterable<string | number>, update: Update<T>): boolean;
  visibleItemCount(): number;
  totalItemCount(): number;
  adjustVisibleTotal(delta: number): boolean;
  findVisibleItem(predicate: (row: T, index: number) => boolean): T | null;
  preloadNextListPage(options?: { force?: boolean }): Promise<boolean>;
  sourceItemSnapshot(identity: string): unknown;
  sourceItemsSnapshot(): unknown[];
  reload(): Promise<void>;
  refreshVisibleItems(): Promise<void>;
  loadMore(): Promise<void>;
  patchVisibleItem(id: Target<T>, update: Update<T>): boolean;
  patchConvertedVisibleItem(source: unknown): boolean;
  upsertConvertedVisibleItem(source: unknown, options?: Options): boolean;
  reinsertVisibleItem(item: T, options?: Options): boolean;
  removeVisibleItemByIdentity(id: string | number, options?: Options): boolean;
  removeVisibleItems(predicate: (item: T, index: number) => boolean, options?: Options): boolean;
  replaceVisibleItems(items: readonly T[], options?: number | WindowOptions): void;
  syncVisibleItems(items: readonly T[], options?: number | WindowOptions): boolean;
}

export function resolve<V, F extends object>(
  value: SmartListConfigValue<V, F> | undefined,
  query: ListQuery<F>
): V | undefined {
  return typeof value === 'function' ? (value as (q: ListQuery<F>) => V)(query) : value;
}

function read<T>(value: Read<T>, signal: AbortSignal): Promise<T> {
  return isObservable(value)
    ? firstValueFrom(value.pipe(takeUntil(fromEvent(signal, 'abort'))))
    : Promise.resolve(value);
}

interface Snapshot<T> {
  items: readonly T[];
  total: number;
  hasMore: boolean;
  loading: boolean;
  error: unknown;
  background: boolean;
}

// One store per mounted query. A cancelled read never writes into a later window.
export class ListStore<T, F extends object> implements SmartListHandle<T> {
  private snapshot: Snapshot<T> = {
    items: [],
    total: 0,
    hasMore: false,
    loading: false,
    error: null,
    background: false
  };
  private listeners = new Set<() => void>();
  private pending?: AbortController;
  beforeAppend?: () => void;
  private page = 0;
  private cursor?: string | null;
  private revision = 0;
  private loaded = false;
  private readonly sources = new WeakMap<object, unknown>();
  // Equal primitive labels can represent different source records. Keep only the
  // current window, indexed by row identity (or position for unkeyed rows).
  private valueSources = new Map<string, { item: T; source: unknown }>();

  private positions: ReturnType<ListStore<T, F>['buildIndex']>;

  constructor(
    public config: SmartListConfig<T, F>,
    readonly query: ListQuery<F>,
    private load?: SmartListLoadPage<T, F>,
    readonly firstSize = query.pageSize
  ) {
    this.positions = this.buildIndex(this.snapshot.items, config);
  }
  subscribe = (notify: () => void) => {
    this.listeners.add(notify);
    return () => {
      this.listeners.delete(notify);
    };
  };
  get mergeStrategy() {
    return this.config.mergeStrategy ?? (this.config.loadTriggerEdge === 'start' ? 'prepend' : 'append');
  }
  current = () => this.snapshot;
  itemsSnapshot = () => this.snapshot.items;
  visibleItemCount = () => this.snapshot.items.length;
  totalItemCount = () => this.snapshot.total;
  findVisibleItem(predicate: (row: T, index: number) => boolean) {
    return this.snapshot.items.find((row, index) => predicate(row, index)) ?? null;
  }
  adjustVisibleTotal(delta: number) {
    if (!Number.isFinite(delta)) return false;
    const { items, total } = this.snapshot;
    const count = Math.max(items.length, total + Math.trunc(delta));
    if (count === total) return false;
    this.commitItems(items, count);
    return true;
  }
  currentQuery = (): ListQuery<F> => ({ ...this.query, page: this.page, cursor: this.cursor });
  sourceFor(item: T, index?: number): unknown {
    if (item && typeof item === 'object') return this.sources.get(item) ?? item;
    if (!this.valueSources.size) return item;
    const entry = this.valueSources.get(this.id(item, index ?? this.snapshot.items.indexOf(item)));
    return entry && entry.item === item ? entry.source : item;
  }
  sourceItemSnapshot(identity: string) {
    const index = this.positions.normalized.get(identity.trim());
    return index === undefined ? undefined : this.sourceFor(this.snapshot.items[index], index);
  }
  sourceItemsSnapshot() {
    return this.snapshot.items.map((item, index) => this.sourceFor(item, index));
  }
  private remember(item: T, source: unknown, index = 0) {
    if (item && typeof item === 'object') this.sources.set(item, source);
    else if (item !== source) this.valueSources.set(this.id(item, index), { item, source });
    return item;
  }
  private reindexValues(items: readonly T[], positions?: readonly number[], offset = 0) {
    if (!this.valueSources.size) return;
    const previous = this.valueSources;
    this.valueSources = new Map();
    items.forEach((item, index) => {
      const entry = previous.get(this.id(item, positions?.[index] ?? index));
      if (entry && entry.item === item) this.valueSources.set(this.id(item, index + offset), entry);
    });
  }
  private publish(changes: Partial<Snapshot<T>>, keepKeys = false) {
    if (changes.items && changes.items !== this.snapshot.items) {
      this.reindexValues(changes.items);
      if (!keepKeys) this.positions = this.buildIndex(changes.items, this.config);
    }
    this.snapshot = { ...this.snapshot, ...changes };
    for (const notify of this.listeners) notify();
  }
  private cacheId(item: T, index: number, config: SmartListConfig<T, F>) {
    const cache = config.cacheable;
    return typeof cache === 'object' ? cache.identity?.(item, index, this.query) : undefined;
  }
  private identity(item: T, index: number, key: unknown) {
    return String(key ?? smartListItemKeyFromItem(item) ?? (item as { id?: string })?.id ?? index);
  }
  id = (item: T, index = 0) => this.identity(item, index,
    this.cacheId(item, index, this.config) ?? this.config.trackBy?.(index, item));

  // An editor can have a different track key from its cached record. Repeated
  // track keys get distinct React anchors but cannot address a single editor.
  private buildIndex(items: readonly T[], config: SmartListConfig<T, F>) {
    const byId = new Map<string, number>();
    let normalized: Map<string, number> | undefined;
    const byKey = new Map<string, number>();
    const lookup = new Map<string, number>();
    const ids: string[] = [];
    const keys: string[] = [];
    items.forEach((item, index) => {
      const track = config.trackBy?.(index, item);
      const id = this.identity(item, index, this.cacheId(item, index, config) ?? track);
      const alternate = config.lookupKey?.(item);
      if (alternate && !lookup.has(alternate)) lookup.set(alternate, index);
      ids.push(id);
      const trimmed = id.trim();
      if (id !== trimmed) normalized ??= new Map(byId);
      if (!byId.has(id)) byId.set(id, index);
      if (normalized && !normalized.has(trimmed)) normalized.set(trimmed, index);
      const key = String(track ?? '').trim();
      keys.push(key);
      if (key) byKey.set(key, byKey.has(key) ? -1 : index);
    });
    const anchors = config.trackBy ? keys.map((key, index) =>
      byKey.get(key) === index ? key : `${key}::${ids[index]}:${index}`) : ids;
    return { byId, normalized: normalized ?? byId, byKey, lookup, ids, keys, anchors };
  }
  indexFor(config: SmartListConfig<T, F>) {
    return config.trackBy === this.config.trackBy && config.cacheable === this.config.cacheable &&
      config.lookupKey === this.config.lookupKey
      ? this.positions : this.buildIndex(this.snapshot.items, config);
  }
  configure(config: SmartListConfig<T, F>, positions = this.indexFor(config)) {
    this.positions = positions;
    this.config = config;
  }
  visibleItemByKey(key: string | number) {
    const index = this.positions.byKey.get(String(key).trim());
    return index === undefined ? undefined : this.snapshot.items[index];
  }
  visibleItemByLookupKey(key: string) {
    const index = this.positions.lookup.get(key);
    return index === undefined ? undefined : this.snapshot.items[index];
  }
  private sortKey(item: T, index: number) {
    const sort = this.config.sortable;
    return typeof sort === 'object' && sort.sortKey
      ? sort.sortKey(item, index, this.query)
      : smartListLocalSortKeyFromItem(item);
  }
  private sorted(items: readonly T[]) {
    const sort = this.config.sortable;
    if (!sort) return items;
    const keyed = items.map((item, i) => ({
      item,
      index: i,
      key: this.sortKey(item, i)
    }));
    keyed.sort((a, b) => compareSmartListLocalSortKeys(a.key, b.key));
    const sorted = keyed.map(row => row.item);
    if (this.valueSources.size) this.reindexValues(sorted, keyed.map(row => row.index));
    return sorted;
  }
  private converter() {
    const c = this.config.converter;
    return typeof c === 'function' ? c(this.query) : c;
  }
  private convert(source: unknown): T {
    const converter = this.converter();
    return converter ? this.remember(converter.convert(source, this.query), source) : (source as T);
  }
  private reconcile(next: readonly T[]) {
    const cache = this.config.cacheable;
    if (!cache) return next;
    const old = new Map(this.snapshot.items.map((row, i) => [this.id(row, i), row]));
    const equal = typeof cache === 'object' ? cache.equals : undefined;
    return next.map((row, i) => {
      const previous = old.get(this.id(row, i));
      return previous !== undefined && (equal ? equal(previous, row, i, this.query) : previous === row)
        ? this.remember(previous, this.sourceFor(row, i), i)
        : row;
    });
  }
  private merge(upserts: readonly T[], removed: readonly string[] = []) {
    // A row without a server identity remains local. Keep it distinct from every string key.
    const rows = new Map(this.snapshot.items.map((item, i) => [this.id(item, i).trim() || i, item]));
    for (const id of removed) {
      const key = id.trim();
      if (key) rows.delete(key);
    }
    for (const [i, item] of upserts.entries()) {
      const key = this.id(item, i).trim();
      if (key) rows.set(key, item);
    }
    return [...rows.values()];
  }
  private async request(kind: 'first' | 'next' | 'poll', external?: AbortSignal, force = false) {
    const background = kind === 'poll';
    const loader = background ? this.config.pollDelta ?? this.load : this.load;
    if (external?.aborted || this.pending || !loader || (kind === 'next' && !force && !this.snapshot.hasMore)) return;
    const controller = (this.pending = new AbortController());
    const { signal } = controller;
    const abort = () => controller.abort();
    external?.addEventListener('abort', abort, { once: true });
    const start = this.revision;
    const query = {
      ...this.query,
      page: kind === 'next' ? this.page + 1 : 0,
      cursor: kind === 'next' ? this.cursor : undefined,
      pageSize:
        kind === 'first'
          ? this.firstSize
          : background && typeof loader === 'function'
            ? this.snapshot.items.length || this.query.pageSize
            : this.query.pageSize
    };
    if (!background || resolve(this.config.showBackgroundLoadingProgress, query))
      this.publish({ loading: true, background, error: null });
    try {
      if (typeof loader !== 'function') {
        const { items } = this.snapshot;
        const tail = items.length - 1;
        const result = await read(
          loader.load(
            query,
            {
              knownItems: items
                .map((item, i) => ({ id: this.id(item, i).trim(), revision: loader.revision(item, i, query) }))
                .filter(row => row.id.length > 0),
              loadedTail:
                tail < 0 ? null : { id: this.id(items[tail], tail).trim(), position: loader.position(items[tail], tail, query) }
            },
            { signal }
          ),
          signal
        );
        if (signal.aborted || start !== this.revision) return;
        this.syncVisibleItems(
          this.merge(
            result.upserts.map((item) => this.convert(item)),
            result.removedIds
          ),
          Number.isFinite(result.total) ? result.total : this.snapshot.total
        );
        return;
      }
      const result = await read(loader(query, { signal }), signal);
      if (signal.aborted || (background && start !== this.revision)) return;
      const converter = this.converter();
      const converted = converter?.convertList(result.items, this.query) ?? result.items;
      if (kind !== 'next') this.valueSources.clear();
      const prepend = this.mergeStrategy === 'prepend';
      if (converter) {
        const offset = kind === 'next' && !prepend ? this.snapshot.items.length : 0;
        if (kind === 'next' && prepend) this.reindexValues(this.snapshot.items, undefined, converted.length);
        converted.forEach((item, index) => this.remember(item, result.items[index], index + offset));
      }
      const items =
        kind !== 'next'
          ? this.reconcile(converted)
          : prepend
            ? [...converted, ...this.snapshot.items]
            : [...this.snapshot.items, ...converted];
      const unique =
        kind === 'next' && (this.config.trackBy || this.config.cacheable)
          ? [...new Map(items.map((item, i) => [this.id(item, i), item])).values()]
          : items;
      this.loaded = true;
      if (!background) this.page = query.page;
      const explicitCursor = 'nextCursor' in result;
      if (!background || explicitCursor) this.cursor = result.nextCursor?.trim() || null;
      const total = this.normalizedTotal(unique, result.total);
      const hasMore = explicitCursor
        ? !!this.cursor
        : converted.length >= query.pageSize && unique.length < total;
      if (kind === 'next' && !prepend) this.beforeAppend?.();
      this.publish({
        items: this.sorted(unique),
        total,
        hasMore: hasMore && converted.length > 0 && (kind !== 'next' || unique.length > this.snapshot.items.length),
        error: null
      });
    } catch (error) {
      if (!signal.aborted && !background) this.publish({ error });
    } finally {
      external?.removeEventListener('abort', abort);
      if (this.pending === controller) {
        this.pending = undefined;
        if (this.snapshot.loading) this.publish({ loading: false, background: false });
      }
    }
  }
  watch(pollCoordinator: UiPollCoordinator) {
    const scheduler = new UiTaskScheduler({
      intervalMs: () => resolve(this.config.pollIntervalMs, this.query) ?? 0,
      state: () => this.query,
      pollCoordinator,
      pollPriority: 'foreground',
      task: ({ signal }) => this.request('poll', signal)
    });
    scheduler.restart();
    return () => scheduler.destroy();
  }
  cancel() {
    this.pending?.abort();
    this.pending = undefined;
  }
  ensureLoaded() {
    if (!this.pending && !this.loaded) void this.reload();
  }
  reload = async () => {
    this.loaded = false;
    this.cancel();
    this.page = 0;
    this.cursor = undefined;
    await this.request('first');
  };
  refreshVisibleItems = () => this.request('poll');
  loadMore = () => this.request('next');
  async preloadNextListPage(options: { force?: boolean } = {}) {
    if (this.pending || (!this.snapshot.hasMore && !options.force)) return false;
    const before = this.visibleItemCount();
    await this.request('next', undefined, options.force);
    return this.visibleItemCount() > before;
  }
  patchVisibleItem(id: Target<T>, update: Update<T>) {
    const index = typeof id === 'function'
      ? this.snapshot.items.findIndex(id) : this.positions.byId.get(String(id));
    return index !== undefined && index >= 0 && this.patchAt([index], update);
  }
  patchVisibleItemByKey(key: string | number, update: Update<T>) {
    return this.patchVisibleItemsByKey([key], update);
  }
  patchVisibleItemsByKey(keys: Iterable<string | number>, update: Update<T>) {
    const indices = new Set<number>();
    for (const key of keys) {
      const index = this.positions.byKey.get(String(key).trim());
      if (index !== undefined && index >= 0) indices.add(index);
    }
    return this.patchAt(indices, update);
  }
  private patchAt(indices: Iterable<number>, update: Update<T>) {
    const { items, total, hasMore } = this.snapshot;
    let changed: T[] | undefined;
    let keepKeys = true;
    let reorder = false;
    for (const index of indices) {
      const current = items[index];
      const next = typeof update === 'function' ? update(current, index) : { ...current, ...update };
      if (next === current) continue;
      changed ??= [...items];
      changed[index] = next;
      const track = this.config.trackBy?.(index, next);
      if (this.config.lookupKey?.(current) !== this.config.lookupKey?.(next) ||
          String(track ?? '').trim() !== this.positions.keys[index] ||
          this.identity(next, index, this.cacheId(next, index, this.config) ?? track) !== this.positions.ids[index]) keepKeys = false;
      if (this.config.sortable && compareSmartListLocalSortKeys(this.sortKey(current, index), this.sortKey(next, index))) {
        reorder = true;
      }
    }
    if (!changed) return false;
    this.commitItems(reorder ? this.sorted(changed) : changed, total, hasMore, keepKeys && !reorder);
    return true;
  }
  patchConvertedVisibleItem(source: unknown) {
    const item = this.convert(source);
    return this.patchVisibleItem(this.id(item), () => item);
  }
  upsertConvertedVisibleItem(source: unknown, options?: Options) {
    const item = this.convert(source);
    const key = this.id(item);
    if (this.positions.byId.has(key)) return this.patchVisibleItem(key, () => item);
    return this.reinsertVisibleItem(item, options);
  }
  reinsertVisibleItem(item: T, options?: Options) {
    const { items, total, hasMore } = this.snapshot;
    const key = this.id(item, items.length);
    if (this.positions.byId.has(key)) return false;
    const sorted = this.sorted([...items, item]);
    if (options?.loadedRange === 'before-or-within' && hasMore && items.length >= this.query.pageSize &&
        sorted.at(-1) === item) {
      const group = this.config.groupBy;
      if (!group || !items.some(row => group(row, this.query) === group(item, this.query))) return false;
    }
    this.commitItems(sorted, total + (options?.totalDelta ?? 1));
    return true;
  }
  removeVisibleItemByIdentity(id: string | number, options?: Options) {
    const key = String(id).trim();
    return this.positions.normalized.has(key) && this.removeVisibleItems((_row, i) => this.positions.ids[i].trim() === key, options);
  }
  removeVisibleItems(predicate: (row: T, i: number) => boolean, options?: Options) {
    const { items, total } = this.snapshot;
    const positions: number[] | undefined = this.valueSources.size ? [] : undefined;
    const next = items.filter((row, i) => {
      if (predicate(row, i)) return false;
      positions?.push(i);
      return true;
    });
    if (next.length === items.length) return false;
    if (positions) this.reindexValues(next, positions);
    this.replaceVisibleItems(next, total + (options?.totalDelta ?? next.length - items.length));
    return true;
  }
  private normalizedTotal(items: readonly T[], total?: number) {
    return total !== undefined && Number.isFinite(total) ? Math.max(items.length, Math.trunc(total)) : items.length;
  }
  private commitItems(items: readonly T[], total: number, hasMore = items.length < total, keepKeys = false) {
    this.revision++;
    this.publish({ items, total: this.normalizedTotal(items, total), hasMore }, keepKeys);
  }
  private updateWindow(items: readonly T[], options: number | WindowOptions, sync: boolean) {
    const settings = typeof options === 'number' ? { total: options } : options;
    const sorted = this.sorted(items);
    const next = sync ? this.reconcile(sorted) : sorted;
    const previous = this.snapshot;
    const count = this.normalizedTotal(next, settings.total);
    const hasMore = settings.hasMore !== false && next.length < count;
    const cursor = 'nextCursor' in settings ? settings.nextCursor?.trim() || null : this.cursor;
    if (sync && cursor === this.cursor && count === previous.total && previous.hasMore === hasMore &&
        next.length === previous.items.length && next.every((row, i) => row === previous.items[i])) return false;
    this.cursor = cursor;
    this.commitItems(next, count, hasMore);
    return true;
  }
  replaceVisibleItems(items: readonly T[], options: number | WindowOptions = this.snapshot.total) {
    this.updateWindow(items, options, false);
  }
  syncVisibleItems(items: readonly T[], options: number | WindowOptions = items.length) {
    return this.updateWindow(items, options, true);
  }
}
