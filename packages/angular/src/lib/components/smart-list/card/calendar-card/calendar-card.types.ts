import type { SmartListFilters } from '../../../../../../../common/src/lib/components/smart-list/smart-list.types';
import type {
  SmartListPageCardModel,
  SmartListPageMode
} from '../../smart-list-page.adapter';

export type CalendarCardMode = SmartListPageMode;

export type CalendarCardModel<T, TFilters extends SmartListFilters = SmartListFilters>
  = SmartListPageCardModel<T, TFilters>;
