import { UI_TRANSLATIONS } from '@fssrepository/myscoutee-components/foundation';
import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, forwardRef, Input, inject } from '@angular/core';
import { ControlValueAccessor, FormsModule, NG_VALUE_ACCESSOR } from '@angular/forms';

import { AppMenuComponent, type AppMenuItem } from '../../../menu/index';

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

@Component({
  selector: 'app-location-input',
  standalone: true,
  imports: [CommonModule, FormsModule, AppMenuComponent],
  templateUrl: './location-input.component.html',
  styleUrl: './location-input.component.scss',
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => LocationInputComponent),
      multi: true
    }
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class LocationInputComponent implements ControlValueAccessor {
  private readonly i18n = inject(UI_TRANSLATIONS);

  @Input() config: LocationInputConfig = {};
  @Input() readOnly = false;
  @Input() disabled = false;

  private mapAction?: {
    stops: string[];
    mode: LocationInputMapMode;
    ariaLabel: string;
    disabled: boolean;
    items: readonly AppMenuItem<string>[];
  };

  protected value = '';

  private readonly cdr = inject(ChangeDetectorRef);
  protected controlDisabled = false;
  private onValueChange: (value: string) => void = () => undefined;
  private onTouched: () => void = () => undefined;

  writeValue(value: unknown): void {
    this.value = this.toText(value);
    this.cdr.markForCheck();
  }

  registerOnChange(fn: (value: string) => void): void {
    this.onValueChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.controlDisabled = isDisabled;
    this.cdr.markForCheck();
  }

  protected locationView() {
    return {
      label: this.toText(this.resolveConfigValue(this.config.label)) || this.i18n.translate('location'),
      required: this.resolveConfigValue(this.config.required) === true,
      placeholder: this.toText(this.resolveConfigValue(this.config.placeholder)),
      items: this.mapMenuItems()
    };
  }

  protected inputDisabled(): boolean {
    return this.readOnly || this.disabled || this.controlDisabled;
  }

  protected updateValue(value: unknown): void {
    if (this.inputDisabled()) {
      return;
    }
    const nextValue = this.toText(value);
    this.value = nextValue;
    this.onValueChange(nextValue);
  }

  protected markTouched(): void {
    this.onTouched();
  }

  private mapMenuItems(): readonly AppMenuItem<string>[] {
    const stops = this.mapStops();
    const mode = stops.length ? this.resolveMapMode() : 'auto';
    const ariaLabel = this.toText(this.resolveConfigValue(this.config.mapAriaLabel)) || 'Open location on map';
    const disabled = this.disabled || this.controlDisabled || !stops.length;
    const previous = this.mapAction;
    // Live providers may change their stops in place or return a new array on each read.
    if (previous && previous.mode === mode && previous.ariaLabel === ariaLabel && previous.disabled === disabled
      && previous.stops.length === stops.length && stops.every((stop, index) => stop === previous.stops[index])) {
      return previous.items;
    }
    const items: readonly AppMenuItem<string>[] = [{
      id: 'location-map',
      icon: stops.length > 1 ? 'route' : 'location_on',
      layout: 'action',
      palette: 'orange',
      ariaLabel,
      href: stops.length ? this.mapsUrl(stops, mode) : undefined,
      target: '_blank',
      rel: 'noopener,noreferrer',
      disabled
    }];
    this.mapAction = { stops, mode, ariaLabel, disabled, items };
    return items;
  }

  private mapsUrl(stops: string[], requestedMode: LocationInputMapMode): string {
    const mode = requestedMode === 'auto'
      ? (stops.length > 1 ? 'directions' : 'search')
      : requestedMode;
    if (mode === 'directions' && stops.length > 1) {
      const [origin, ...rest] = stops;
      const destination = rest[rest.length - 1] ?? origin;
      const waypoints = rest.slice(0, -1);
      let url = `https://www.google.com/maps/dir/?api=1&travelmode=driving&origin=${encodeURIComponent(origin)}&destination=${encodeURIComponent(destination)}`;
      if (waypoints.length > 0) {
        url += `&waypoints=${encodeURIComponent(waypoints.join('|'))}`;
      }
      return url;
    }
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(stops[0])}`;
  }

  private mapStops(): string[] {
    const configured = this.resolveConfigValue(this.config.routeStops);
    if (Array.isArray(configured) && configured.length) {
      const stops = new Set<string>();
      for (const value of configured) {
        const stop = this.toText(value).trim();
        if (stop) stops.add(stop);
      }
      if (stops.size) return Array.from(stops);
    }
    const value = this.value.trim();
    return value ? [value] : [];
  }

  private resolveMapMode(): LocationInputMapMode {
    const mode = this.resolveConfigValue(this.config.mapMode);
    return mode === 'search' || mode === 'directions' ? mode : 'auto';
  }

  private resolveConfigValue<T>(value: LocationInputLiveValue<T> | undefined): T | undefined {
    return typeof value === 'function' ? (value as () => T)() : value;
  }

  private toText(value: unknown): string {
    return `${value ?? ''}`;
  }
}
