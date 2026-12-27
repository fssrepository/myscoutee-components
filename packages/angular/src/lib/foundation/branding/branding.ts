import type { UiBranding } from '../../../../../common/src/lib/foundation/branding/branding.types';
export type * from '../../../../../common/src/lib/foundation/branding/branding.types';
import { InjectionToken } from '@angular/core';
export const UI_BRANDING = new InjectionToken<() => UiBranding>('UI_BRANDING');
