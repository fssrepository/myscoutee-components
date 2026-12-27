import type { Injector, TemplateRef } from '@angular/core';
import type { SmartListFilters, SmartListItemTemplateContext } from '../../../../../common/src/lib/components/smart-list/smart-list.types';
import type { SmartListPageData } from '../../../../../common/src/lib/components/smart-list/smart-list-page.adapter';
export * from '../../../../../common/src/lib/components/smart-list/smart-list-page.adapter';

export interface SmartListPageCardModel<T, TFilters extends SmartListFilters = SmartListFilters>
  extends SmartListPageData<T, TFilters> {
  itemTemplate?: TemplateRef<SmartListItemTemplateContext<T, TFilters>> | null;
  itemTemplateInjector?: Injector | null;
  itemContext?: ((item: T, index: number) => SmartListItemTemplateContext<T, TFilters>) | null;
}
