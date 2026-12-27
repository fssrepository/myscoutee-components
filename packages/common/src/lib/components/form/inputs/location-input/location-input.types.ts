export type LocationInputLiveValue<T> = T | (() => T);

export type LocationInputMapMode = 'auto' | 'search' | 'directions';

export interface LocationInputConfig {
  label?: LocationInputLiveValue<string | null | undefined>;
  placeholder?: LocationInputLiveValue<string | null | undefined>;
  required?: LocationInputLiveValue<boolean | null | undefined>;
  routeStops?: LocationInputLiveValue<readonly string[] | null | undefined>;
  mapMode?: LocationInputLiveValue<LocationInputMapMode | null | undefined>;
  mapAriaLabel?: LocationInputLiveValue<string | null | undefined>;
}
