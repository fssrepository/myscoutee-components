export type RouteInputConfigValue<TValue> = TValue | (() => TValue);

export interface RouteInputConfig {
  title?: RouteInputConfigValue<string>;
  stopCountLabel?: (count: number) => string;
  mapAriaLabel?: RouteInputConfigValue<string>;
  subtitle?: RouteInputConfigValue<string>;
  openLabel?: RouteInputConfigValue<string>;
  emptyLabel?: RouteInputConfigValue<string>;
  readOnlyEmptyLabel?: RouteInputConfigValue<string>;
  popupTitle?: RouteInputConfigValue<string>;
  popupSubtitle?: RouteInputConfigValue<string>;
  enabled?: RouteInputConfigValue<boolean | null>;
  editable?: RouteInputConfigValue<boolean | null>;
  parentZIndex?: RouteInputConfigValue<number | null>;
  onEnabledChange?: (enabled: boolean) => void;
}
